// #2566 1번 길: 쉬운 추가에서 앱 안 검색 — 회원만, 낱말로 영상 후보를 돌려준다.
//
// - 읽기는 공용 호출부(server/youtube-data.js)의 searchVideos만 거친다(search.list 100단위 + videos.list 길이).
//   같은 낱말 캐시·하루 단위 상한은 호출부가 맡고, 여기서는 회원 하루 횟수만 센다.
// - 회원 하루 횟수 상한은 등급 표(SEARCH_TIER_LIMITS)를 entitlementFor 한 곳으로 읽는다.
//   관리자·베타·AI 고객·시험 계정·Max는 무제한이다(member-tier.js의 isUnlimited 한 곳).
// - 키 없음·구글 한도·전송 실패는 모두 같은 안내로 끝낸다(503 youtube_search_unavailable) — 앱이 멈추지 않는다.
//   키 값은 로그·응답에 넣지 않는다(사유 낱말 reason만 details에 둔다).
import { ApiError } from './errors.js';
import { logServerError } from './error-log.js';
import { parsePrincipal } from './principal.js';
import { REQUEST_RATE_LIMITS, rateRequest, retryAfterHeaders } from './rate-limit.js';
import { SEARCH_TIER_LIMITS } from './member-tier.js';
import { kstDay } from './usage-daily.js';

export const YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE = '지금은 검색할 수 없어요. 주소를 붙여 넣어 주세요.';
export const YOUTUBE_SEARCH_LIMIT_MESSAGE = '오늘의 검색 횟수를 다 썼어요. 주소를 붙여 넣어 주세요.';
export const YOUTUBE_SEARCH_QUERY_MESSAGE = '검색할 낱말을 넣어 주세요.';
const MAX_QUERY = 200;

export function createYoutubeSearchHandler({
  authenticate,
  productId,
  client = null,
  limiter = null,
  now = () => Date.now(),
  unlimited = null,
  recordUsage = null,
  tierLimits = SEARCH_TIER_LIMITS
} = {}) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  const memberCounts = new Map(); // `${kstDay}\0${subjectId}` -> 오늘 검색 횟수(무제한 등급은 세지 않는다)

  const emitUsage = (metric) => { try { recordUsage?.(metric); } catch { /* 세기 실패가 검색을 막지 않는다 */ } };

  async function entitlementOf(subjectId) {
    const fallback = { tier: 'free', limit: tierLimits.free, unlimited: false };
    if (unlimited && typeof unlimited.entitlement === 'function') {
      try { return await unlimited.entitlement(subjectId, { limits: tierLimits }); } catch { return fallback; }
    }
    if (unlimited && typeof unlimited.isUnlimited === 'function') {
      try {
        return await unlimited.isUnlimited(subjectId).catch(() => false)
          ? { tier: 'max', limit: null, unlimited: true }
          : fallback;
      } catch { return fallback; }
    }
    return fallback;
  }

  return async function request(request) {
    try {
      const principal = parsePrincipal(await authenticate(request ?? {}), productId);
      if (String(request?.path ?? '') !== '/api/youtube/search') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((request?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const query = String(request?.query?.get?.('q') ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY);
      if (!query) throw new ApiError(400, 'youtube_search_query', YOUTUBE_SEARCH_QUERY_MESSAGE);
      await rateRequest(limiter, {
        productId,
        scope: 'youtubeSearch',
        subjectId: principal.subjectId,
        account: REQUEST_RATE_LIMITS.youtubeSearch.account,
        ip: []
      });
      if (!client || typeof client.searchVideos !== 'function') {
        throw new ApiError(503, 'youtube_search_unavailable', YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE, { reason: 'no_client' });
      }

      const entitlement = await entitlementOf(principal.subjectId);
      if (!entitlement.unlimited) {
        const limit = Number.isSafeInteger(entitlement.limit) && entitlement.limit >= 0 ? entitlement.limit : tierLimits.free;
        const day = kstDay(new Date(now()));
        const key = `${day}\0${principal.subjectId}`;
        const used = memberCounts.get(key) || 0;
        if (used >= limit) throw new ApiError(429, 'youtube_search_limit', YOUTUBE_SEARCH_LIMIT_MESSAGE);
        memberCounts.set(key, used + 1);
      }
      emitUsage('youtube_search');

      let items;
      try {
        items = await client.searchVideos(query);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'youtube_unavailable') {
          throw new ApiError(503, 'youtube_search_unavailable', YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE, { reason: error.details?.reason || 'upstream' });
        }
        if (error instanceof ApiError && error.code === 'youtube_search_query') {
          throw new ApiError(400, 'youtube_search_query', YOUTUBE_SEARCH_QUERY_MESSAGE);
        }
        logServerError(error, 'lovetree-youtube-search');
        throw new ApiError(503, 'youtube_search_unavailable', YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE, { reason: 'upstream' });
      }
      return { status: 200, body: { query, items: Array.isArray(items) ? items : [] }, headers };
    } catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(headers, error) };
      }
      logServerError(error, 'lovetree-youtube-search');
      return { status: 503, body: { error: { code: 'youtube_search_unavailable', message: YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE } }, headers };
    }
  };
}
