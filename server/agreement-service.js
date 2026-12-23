// #3182: 약관·개인정보 처리방침·새 소식 받기 동의와 '만 14세 이상' 확인 기록.
// · 처음 값은 꺼짐이다. LT_AGREEMENT_ENABLED=1 이고 지금 약관 판·처리방침 판이 모두 정해져 있을 때만 켜진다.
// · 읽기·쓰기 모두 로그인한 본인 것만이다. 남의 동의를 읽거나 바꾸는 길은 없다.
// · 기록은 더하기만 한다. 판이 바뀌거나 새 소식 받기를 바꾸면 줄을 하나 더 쌓는다.
// · 나이와 생년월일은 받지 않는다. '만 14세 이상' 이라는 확인만 남기고, 아니라고 하면 아무것도 남기지 않는다.
// · 표가 아직 없으면 꺼진 것과 같이 답한다. 그래서 화면은 묻지 않고 지금처럼 돈다.
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';

export const AGREEMENT_PATH = '/api/agreement';
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
const FIELDS = new Set(['terms', 'privacy', 'news', 'age14']);
const BODY_BYTES = 1024;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };

const invalid = () => new ApiError(400, 'invalid_agreement', '동의 내용을 확인해 주세요.');
const unavailable = () => new ApiError(503, 'agreement_unavailable', '잠시 저장할 수 없어요.');
const authRequired = () => new ApiError(401, 'auth_required', '로그인이 필요해요.');

// 켜려면 스위치와 두 판이 모두 있어야 한다. 판이 비거나 모양이 틀리면 켜지 않는다 — 어느 글에 동의했는지 모르는 기록을 만들지 않는다.
export function agreementSettingsFromEnv(env = {}) {
  const wanted = env.LT_AGREEMENT_ENABLED === '1';
  const terms = String(env.LT_AGREEMENT_TERMS_VERSION || '').trim();
  const privacy = String(env.LT_AGREEMENT_PRIVACY_VERSION || '').trim();
  const ready = VERSION.test(terms) && VERSION.test(privacy);
  return { enabled: wanted && ready, terms, privacy, misconfigured: wanted && !ready };
}

export function createAgreementService({ repo, productId, enabled = false, terms = '', privacy = '' } = {}) {
  if (!repo) throw new Error('agreement repo is required');
  const current = row => !!row && row.terms === terms && row.privacy === privacy;
  const stateOf = row => ({
    on: true,
    needed: !current(row),
    terms,
    privacy,
    mine: row ? { terms: row.terms, privacy: row.privacy, news: row.news, age14: true, at: row.at } : null
  });
  const latest = async subjectId => {
    const got = await repo.latest({ productId, subjectId });
    return got.missing ? undefined : got.row;
  };

  return {
    enabled,
    async read({ subjectId }) {
      if (!subjectId) throw authRequired();
      if (!enabled) return { on: false };
      const row = await latest(subjectId);
      return row === undefined ? { on: false } : stateOf(row);
    },
    // 이미 동의한 사람이 새 판에 다시 동의할 때는 나이와 새 소식 받기를 다시 묻지 않는다. 비우면 앞 기록의 값을 잇는다.
    async agree({ subjectId, body }) {
      if (!subjectId) throw authRequired();
      if (!enabled) throw unavailable();
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !FIELDS.has(key))) throw invalid();
      if (typeof body.terms !== 'string' || typeof body.privacy !== 'string') throw invalid();
      if (body.age14 !== undefined && typeof body.age14 !== 'boolean') throw invalid();
      if (body.news !== undefined && typeof body.news !== 'boolean') throw invalid();
      if (body.age14 === false) throw new ApiError(403, 'age_under_14', '만 14세 이상만 가입할 수 있어요.');
      if (body.terms !== terms || body.privacy !== privacy) {
        throw new ApiError(409, 'agreement_version_changed', '약관이 바뀌었어요. 지금 약관을 확인해 주세요.');
      }
      const before = await latest(subjectId);
      if (before === undefined) throw unavailable();
      if (!before && (body.age14 !== true || body.news === undefined)) throw invalid();
      const news = body.news ?? before.news;
      if (current(before) && before.news === news) return stateOf(before);
      const saved = await repo.add({ productId, subjectId, terms, privacy, news });
      if (saved.missing) throw unavailable();
      return stateOf(saved.row);
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > BODY_BYTES) throw new ApiError(413, 'agreement_too_large', '보내는 값이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

export function createAgreementHandler({
  authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false
}) {
  async function principal(request) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function' ? allowedOrigins(origin) === true : allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  async function handle(request) {
    if (request?.path !== AGREEMENT_PATH) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    const method = String(request.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    const { subjectId } = await principal(request);
    const scope = method === 'GET' ? 'agreementRead' : 'agreementWrite';
    if (method === 'POST') requireOrigin(request);
    await rateRequest(rateLimiter, { productId, scope, subjectId, clientIp: trustedClientIp(request, clientIpTrusted), ...REQUEST_RATE_LIMITS[scope] });
    return method === 'GET' ? service.read({ subjectId }) : service.agree({ subjectId, body: jsonBody(request) });
  }

  return async (request) => {
    try { return { status: 200, body: await handle(request), headers: NO_STORE }; }
    catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-agreement] request failed', { method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
