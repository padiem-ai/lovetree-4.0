import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { rateRequest, retryAfterHeaders, trustedClientIp, REQUEST_RATE_LIMITS } from './rate-limit.js';
import { sanitizeVideoAutoTags } from './db/video-auto-tags-postgres.js';

// #2369: 영상별 자동 태그 읽기 — 로그인 필요, 영상 id 최대 50개, 끝난 행만 돌려준다.
// 11자 영상 id 형식이 아닌 것은 버린다. 표가 비었거나 읽을 수 없으면 빈 목록을 돌려주고 오류를 내지 않는다.
export const VIDEO_AUTO_TAGS_MAX_IDS = 50;
const VIDEO_ID_11 = /^[A-Za-z0-9_-]{11}$/;

export function validVideoIds(input) {
  const list = Array.isArray(input) ? input : [];
  const out = [];
  for (const item of list) {
    const id = typeof item === 'string' ? item.trim() : '';
    if (VIDEO_ID_11.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= VIDEO_AUTO_TAGS_MAX_IDS) break;
  }
  return out;
}

function readBody(request) {
  const raw = typeof request?.body === 'string' ? request.body : '';
  try { return JSON.parse(raw || '{}'); } catch { throw new ApiError(400, 'invalid_body', '요청 형식을 확인해 주세요.'); }
}

export function createVideoAutoTagsReadHandler({ authenticate, productId, repo = null, rateLimiter = null, clientIpTrusted = false } = {}) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  return async function request(req) {
    try {
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      if (String(req?.path ?? '') !== '/api/video-auto-tags') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      await rateRequest(rateLimiter, {
        productId,
        scope: 'video-auto-tags-read',
        subjectId: principal.subjectId,
        clientIp: trustedClientIp(req, clientIpTrusted),
        ...REQUEST_RATE_LIMITS.videoAutoTagsRead
      });
      const body = readBody(req);
      const ids = validVideoIds(body?.video_ids ?? body?.videoIds);
      const tags = {};
      if (repo && ids.length) {
        try {
          const rows = await repo.getMany(ids);
          for (const id of ids) {
            const row = rows?.get?.(id);
            if (row?.status !== 'done') continue;
            const clean = sanitizeVideoAutoTags(row.tags);
            if (clean.length) tags[id] = clean;
          }
        } catch (error) {
          logServerError(error, 'lovetree-video-auto-tags');
        }
      }
      return { status: 200, body: { tags }, headers };
    } catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(headers, error) };
      }
      logServerError(error, 'lovetree-video-auto-tags');
      return { status: 502, body: { error: { code: 'video_auto_tags_unavailable', message: '자동 태그를 불러오지 못했어요.' } }, headers };
    }
  };
}
