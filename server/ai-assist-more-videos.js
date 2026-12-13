// #2521 2단계 B: 추가할 만한 영상 찾기 — AI 창구를 부르지 않고 서버 공개 자료 규칙으로만 고른다.
// 브라우저는 tree_id만 보낸다. 후보 고르기는 커뮤니티 서비스(moreVideoCandidates)가 맡고, 이 핸들러는
// 로그인과 공용 카운터(분당 한도 키는 도우미 판과 같게, 호출 한 번에 1회)만 지킨다.
// 웹 검색(#2502 말로 찾기)은 여기서 만들지 않는다 — 켜져 있을 때만 카드 안내에 이름을 남기고, 꺼져 있으면 숨긴다(핸들러가 findEnabled를 실어 준다).
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { ASSIST_PANEL_RATE_PER_MINUTE, assistPanelRateKey } from './ai-assist.js';

export const MORE_VIDEOS_PATH = '/api/ai-assist/more-videos';
export const MORE_VIDEOS_LIMIT = 8;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
const NO_STORE = Object.freeze({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });

export function createMoreVideosHandler({
  authenticate, productId, service, rateLimiter = null, findEnabled = false, onUsage = null,
  log = (record) => console.warn('[lovetree-more-videos]', JSON.stringify(record)), now = () => Date.now()
} = {}) {
  const reply = (status, body) => ({ status, body, headers: NO_STORE });
  return async function request(req) {
    const started = now();
    try {
      if (String(req?.path ?? '') !== MORE_VIDEOS_PATH) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      let body;
      try { body = JSON.parse(typeof req?.body === 'string' && req.body ? req.body : '{}'); } catch { throw new ApiError(400, 'invalid_body', '요청 형식을 확인해 주세요.'); }
      const treeId = typeof body?.tree_id === 'string' ? body.tree_id : '';
      if (!ID_RE.test(treeId)) throw new ApiError(400, 'tree_id_invalid', '트리를 확인해 주세요.');
      // 공용 카운터: 도우미 판(JSON 모드)과 같은 키에 한 번만 센다(1회=1). 한도를 넘으면 429로 닫는다.
      await rateLimiter?.rate(assistPanelRateKey(productId, principal.subjectId), ASSIST_PANEL_RATE_PER_MINUTE);
      const answer = await service.moreVideoCandidates({ subjectId: principal.subjectId, treeId });
      if (!answer) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      const candidates = (Array.isArray(answer.candidates) ? answer.candidates : []).slice(0, MORE_VIDEOS_LIMIT);
      try { onUsage?.('assist_more_videos'); } catch { /* 무시 */ }
      log({ lane: 'more_videos', result: candidates.length ? 'ok' : 'nothing', candidates: candidates.length, ms: now() - started });
      return reply(200, { status: candidates.length ? 'ok' : 'nothing', candidates, findEnabled: findEnabled === true });
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: NO_STORE };
      logServerError(error, 'lovetree-more-videos');
      try { onUsage?.('assist_more_videos_failed'); } catch { /* 무시 */ }
      return reply(502, { error: { code: 'more_videos_unavailable', message: '지금은 추천을 만들 수 없어요.' } });
    }
  };
}
