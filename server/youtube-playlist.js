import { ApiError } from './errors.js';
import { logServerError } from './error-log.js';
import { parsePrincipal } from './principal.js';
import { youtubePlaylistId } from './youtube-data.js';
import { REQUEST_RATE_LIMITS, rateRequest, retryAfterHeaders } from './rate-limit.js';

// 공개 재생목록 미리보기 — 주소 하나를 받아 담을 수 있는 영상 목록만 돌려준다(#822 1단계).
// - 읽기는 공통 호출부(server/youtube-data.js)만 거친다: playlistItems로 목록을 받고 videos로
//   업로드 날짜를 채운다. 키 없음·한도 초과 같은 실패는 공통 안내로 끝낸다.
// - 실패 응답에는 이유 코드(error.details.reason)만 싣는다 — 구글 응답 본문·키는 넣지 않는다. 화면은 이 코드로
//   안내를 고른다: mix(믹스 목록)·not_found(공개로 읽을 수 없는 목록)·그 밖(quota·upstream 등)은 공통 안내(#822).
// - 업로드 날짜를 못 받은 영상(지워짐·비공개 등)은 목록에 넣지 않고 missing으로 센다.
//   날짜가 있어야 순간으로 저장할 수 있다(날짜를 오늘로 지어내지 않는다).
// - 클라이언트는 만들지 않는다. 서버가 만든 인스턴스 하나를 넘겨받아야 하루 상한과 캐시를 함께 센다(시험은 가짜 클라이언트를 넘긴다).
const ERROR_HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
const REASON_CODE = /^[a-z_]{1,32}$/;

function errorBody(error) {
  const reason = typeof error.details?.reason === 'string' && REASON_CODE.test(error.details.reason) ? error.details.reason : '';
  return reason ? { code: error.code, message: error.message, details: { reason } } : { code: error.code, message: error.message };
}

export function createYoutubePlaylistHandler({ authenticate, productId, client, onUsage = null, rateLimiter = null } = {}) {
  if (!client) throw new Error('youtube client가 필요합니다.');
  const resolved = client;
  // #2407 3단계: 가져오기 성공·실패 개수만 넘긴다(목록 주소·제목은 넘기지 않는다). 실패해도 흐름을 막지 않는다.
  const emitUsage = (metric) => { try { onUsage?.(metric); } catch { /* 무시 */ } };

  return async function request(request) {
    let attempted = false;
    try {
      const principal = parsePrincipal(await authenticate(request ?? {}), productId);
      if (String(request?.path ?? '') !== '/api/youtube/playlist') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((request?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const value = String(request?.query?.get?.('url') ?? '').trim() || String(request?.query?.get?.('list') ?? '').trim();
      const playlistId = youtubePlaylistId(value);
      if (!playlistId) throw new ApiError(400, 'youtube_playlist', '재생목록 주소를 확인해 주세요.');
      await rateRequest(rateLimiter, { productId, scope: 'youtubePlaylist', subjectId: principal.subjectId, ...REQUEST_RATE_LIMITS.youtubePlaylist });
      attempted = true;

      const listed = await resolved.playlistItems({ playlistId });
      const metas = listed.items.length ? await resolved.videos(listed.items.map((item) => item.videoId)) : [];
      const byId = new Map(metas.map((meta) => [meta.videoId, meta]));
      const items = [];
      let missing = 0;
      for (const item of listed.items) {
        const meta = byId.get(item.videoId);
        if (!meta?.uploadDate) { missing += 1; continue; }
        items.push({
          videoId: item.videoId,
          title: meta.title || item.title,
          channelTitle: meta.channelTitle || '',
          thumbnailUrl: meta.thumbnailUrl || item.thumbnailUrl || '',
          uploadDate: meta.uploadDate
        });
      }
      emitUsage('playlist_import');
      return {
        status: 200,
        body: {
          playlistId,
          totalResults: listed.totalResults,
          skipped: listed.skipped,
          missing,
          truncated: listed.truncated === true,
          items
        },
        headers: ERROR_HEADERS
      };
    } catch (error) {
      if (attempted) emitUsage('playlist_import_failed');
      if (error instanceof ApiError) return { status: error.status, body: { error: errorBody(error) }, headers: retryAfterHeaders(ERROR_HEADERS, error) };
      logServerError(error, 'lovetree-youtube');
      return { status: 503, body: { error: { code: 'youtube_unavailable', message: '지금은 불러올 수 없어요.' } }, headers: ERROR_HEADERS };
    }
  };
}
