// #3213 회원이 고른 캐릭터(리모네 친구 일곱 가운데 하나). 계정마다 하나이고 공개 아이디 줄(lovetree_account_handles.character_id)에 둔다.
// · 쓰기는 본인만: 로그인 · Origin 확인 · 횟수 한도. 프로필 한마디와 같이 글쓰기 제한 · 정지 중에는 바꾸지 못한다.
// · 받는 값은 일곱 가운데 하나뿐이다(handles.js 의 CHARACTER_IDS). 고른 것을 없애는 길은 없다.
// · 남에게는 별명을 주는 공개 응답에만 별명과 나란히 나간다. 아직 고르지 않은 회원은 값이 없다(null 을 지어내지 않는다).
// · 칸이 아직 없는 구간(마이그레이션 전)에는 읽기는 고르지 않음, 쓰기는 503 으로 알린다.
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { CHARACTER_IDS, characterOf } from './handles.js';
import { assertCanWrite } from './member-sanctions.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';

const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const BODY_BYTES = 1024;
const invalid = () => new ApiError(400, 'invalid_character', '캐릭터를 확인해 주세요.');
const unavailable = () => new ApiError(503, 'v5_character_unavailable', '잠시 저장할 수 없어요.');

export function createV5CharacterService({ handleRepo, handleService = null, communityRepo = null, productId, now = () => Date.now() } = {}) {
  if (!handleRepo || typeof handleRepo.get !== 'function') throw new Error('handle repo is required');
  return {
    // 내가 고른 캐릭터. 고르지 않았으면 null.
    async mine({ subjectId }) {
      if (!subjectId) throw new ApiError(401, 'auth_required', '로그인이 필요해요.');
      return { characterId: characterOf((await handleRepo.get({ productId, subjectId }))?.characterId) };
    },
    async choose({ subjectId, body }) {
      if (!subjectId) throw new ApiError(401, 'auth_required', '로그인이 필요해요.');
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => key !== 'characterId')) throw invalid();
      if (typeof body.characterId !== 'string' || !CHARACTER_IDS.includes(body.characterId)) throw invalid();
      if (typeof handleRepo.setCharacter !== 'function') throw unavailable();
      await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
      let saved = await handleRepo.setCharacter({ productId, subjectId, characterId: body.characterId });
      // 공개 아이디 줄은 로그인할 때 생긴다. 아직 없으면 만들고 한 번 더 적는다.
      if (!saved.missing && !saved.found && handleService?.ensureHandle) {
        await handleService.ensureHandle(subjectId);
        saved = await handleRepo.setCharacter({ productId, subjectId, characterId: body.characterId });
      }
      if (saved.missing || !saved.found) throw unavailable();
      return { characterId: characterOf(saved.characterId) };
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > BODY_BYTES) throw new ApiError(413, 'character_too_large', '보내는 값이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/character 만 맡는 핸들러.
export function createV5CharacterHandler({ authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false }) {
  async function principal(request) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function' ? allowedOrigins(origin) === true : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  async function handle(request) {
    if (String(request?.path || '') !== '/api/v5/character') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    const method = String(request?.method || 'GET').toUpperCase();
    const limit = name => ({ productId, scope: name, clientIp: trustedClientIp(request, clientIpTrusted), ...REQUEST_RATE_LIMITS[name] });
    if (method === 'GET') {
      const who = await principal(request);
      await rateRequest(rateLimiter, { ...limit('v5CharacterRead'), subjectId: who.subjectId });
      return { status: 200, body: await service.mine({ subjectId: who.subjectId }), headers: NO_STORE };
    }
    if (method !== 'PUT') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    const who = await principal(request);
    requireOrigin(request);
    await rateRequest(rateLimiter, { ...limit('v5CharacterWrite'), subjectId: who.subjectId });
    return { status: 200, body: await service.choose({ subjectId: who.subjectId, body: jsonBody(request) }), headers: NO_STORE };
  }
  return async (request) => {
    try { return await handle(request); }
    catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-character] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
