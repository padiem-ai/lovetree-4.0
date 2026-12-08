import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ApiError } from './errors.js';
import { logServerError } from './error-log.js';
import { parsePrincipal } from './principal.js';
import { ROLE_ADMIN, ROLE_AI_CUSTOMER } from './admin-roles.js';
import { retryAfterHeaders, trustedClientIp } from './rate-limit.js';

/**
 * AI 고객 페르소나 키 로그인 (#2010). 다른 사이트가 그대로 옮겨 쓰는 기준 구현이다 — docs/PERSONA_KEY_LOGIN.md.
 *
 * - AI 고객 역할 계정 전용 로그인 키다. 일반 API 키가 아니다: 키로 할 수 있는 일은 '그 계정의 로그인 세션 받기' 하나다.
 * - 키 원문은 발급 응답(또는 운영 도구가 쓰는 파일)에 한 번만 나온다. 저장하는 것은 SHA-256 해시와 구분용 앞 글자뿐이다.
 * - 키에는 만료가 없다. 운영자가 끊으면 그 키와 그 키로 만든 세션이 다음 요청부터 거절된다.
 * - 키 세션에서 막는 것은 PERSONA_SESSION_BLOCKED 의 셋뿐이다. 그 밖의 기능은 일반 회원과 같고, 쓰는 양에 상한을 두지 않는다.
 */

export const PERSONA_KEY_LOGIN_PATH = '/api/auth/persona-key';
// #2247: 키 로그인 도구가 키를 보내기 전에 지금 상태를 묻는 읽기 경로. 로그인 없이도 200 이다.
export const PERSONA_STATUS_PATH = '/api/auth/status';
export const PERSONA_KEY_ADMIN_PATH = '/api/admin/persona-keys';
// 세션 쿠키 이름은 사이트마다 정한다. 러브트리는 일반 로그인 쿠키와 같은 __Host- 머리를 쓴다.
export const PERSONA_SESSION_COOKIE = '__Host-lovetree-persona';
// 화면이 '로그인한 상태'로 시작하는 데 쓰는 비밀 아닌 표식(일반 로그인 콜백이 심는 것과 같은 쿠키).
const MEMBER_MARKER_COOKIE = '__Host-lovetree-shared';
// 세션 만료는 일반 회원의 로그인 유지 기간과 같다(Pages 로그인 콜백의 새로 고침 쿠키 Max-Age, 30일).
// 키 세션에는 새로 고침이 없다 — 만료되면 같은 키로 다시 받는다.
export const PERSONA_SESSION_TTL_SECONDS = 2_592_000;
// 틀린 키 반복 막기: 같은 곳에서 10분 안에 5번 틀리면 그 창이 지날 때까지 막는다. 성공한 로그인은 세지 않는다.
export const PERSONA_KEY_FAILURE_LIMIT = 5;
export const PERSONA_KEY_FAILURE_WINDOW_MS = 10 * 60_000;

// 키 모양: ppk_<키 id 16자(hex)>_<무작위 32바이트(base64url 43자)>. 앞 20자는 비밀이 아니고(키 id), 뒤 43자가 비밀이다(256비트).
const KEY_PATTERN = /^ppk_([0-9a-f]{16})_([A-Za-z0-9_-]{43})$/;
const KEY_ID_PATTERN = /^pk_[0-9a-f]{16}$/;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_LOGIN_BODY_BYTES = 512;
const NO_STORE = Object.freeze({ 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' });
const DUMMY_HASH = Buffer.alloc(32);

const sha256 = (text) => createHash('sha256').update(String(text), 'utf8').digest('hex');

/**
 * 키 세션에서 막는 일. 여기 한 곳에만 둔다 — 새 경로가 생기면 해당 줄에 경로를 더하면 된다.
 * 러브트리 서버에는 지금 탈퇴 경로만 있다. 비밀번호 바꾸기(공통 로그인이 맡는다)와 결제는 아직 경로가 없어
 * 이름과 자리만 잡아 둔다(시험이 이 목록으로 막힘을 확인한다).
 */
export const PERSONA_SESSION_BLOCKED = Object.freeze([
  Object.freeze({ name: 'password_change', label: '비밀번호 바꾸기', paths: Object.freeze(['/api/account/password']) }),
  Object.freeze({ name: 'account_delete', label: '탈퇴', paths: Object.freeze(['/api/account/delete', '/api/account/restore']) }),
  Object.freeze({ name: 'payment', label: '결제', paths: Object.freeze(['/api/payments', '/api/billing']) })
]);

/** 이 경로가 키 세션에서 막는 일이면 그 항목을, 아니면 null 을 돌려준다(경로 자신과 그 아래 경로 모두). */
export function personaBlockedAction(path) {
  const value = String(path ?? '');
  return PERSONA_SESSION_BLOCKED.find((entry) => entry.paths.some((base) => value === base || value.startsWith(base + '/'))) ?? null;
}

/**
 * 인증 함수를 감싸는 가드. 모든 핸들러가 이 인증을 지나므로, 키 세션이 막힌 경로를 부르면 핸들러에 닿기 전에 403 이다.
 * 일반 회원 세션(personaKeyId 없음)은 그대로 지나간다.
 */
export function withPersonaGuard(authenticate) {
  if (typeof authenticate !== 'function') throw new Error('authenticate가 필요합니다.');
  return async (request) => {
    const verified = await authenticate(request);
    if (verified?.personaKeyId) {
      const blocked = personaBlockedAction(request?.path);
      if (blocked) throw new ApiError(403, 'persona_session_forbidden', 'AI 고객 키로 들어온 세션에서는 ' + blocked.label + '를 할 수 없어요.', { action: blocked.name });
    }
    return verified;
  };
}

/** 쿠키 머리말에서 키 세션 토큰을 꺼낸다. 없으면 null, 둘 이상이거나 모양이 틀리면 false. */
export function personaSessionToken(cookieHeader) {
  const entries = String(cookieHeader ?? '').split(';').map((part) => part.trim()).filter((part) => part.startsWith(PERSONA_SESSION_COOKIE + '='));
  if (entries.length === 0) return null;
  if (entries.length !== 1) return false;
  const token = entries[0].slice(PERSONA_SESSION_COOKIE.length + 1);
  return SESSION_TOKEN_PATTERN.test(token) ? token : false;
}

/** 요청이 키 세션 쿠키를 들고 왔는지(공개 읽기에서 '로그인한 방문자'로 볼지 정할 때 쓴다). */
export const hasPersonaSessionCookie = (cookieHeader) => personaSessionToken(cookieHeader) !== null;

function sessionCookies(token, maxAge) {
  return [
    PERSONA_SESSION_COOKIE + '=' + token + '; Path=/; Max-Age=' + maxAge + '; HttpOnly; Secure; SameSite=Lax',
    MEMBER_MARKER_COOKIE + '=1; Path=/; Max-Age=' + maxAge + '; Secure; SameSite=Lax'
  ];
}

export function createPersonaKeyService({ repo, admin, productId, now = () => new Date(), random = randomBytes, sessionTtlSeconds = PERSONA_SESSION_TTL_SECONDS } = {}) {
  if (!repo || typeof repo.insertKey !== 'function' || typeof repo.findSession !== 'function') throw new Error('persona key repo가 필요합니다.');
  if (!admin || typeof admin.roleFor !== 'function') throw new Error('admin roles가 필요합니다.');
  if (typeof productId !== 'string' || !productId) throw new Error('productId가 필요합니다.');

  const publicKey = (row) => ({ id: row.keyId, account: row.subjectId, prefix: row.keyPrefix, createdAt: row.createdAt ?? null, revokedAt: row.revokedAt ?? null, lastUsedAt: row.lastUsedAt ?? null });
  const actor = (value) => (typeof value === 'string' && ACTOR_PATTERN.test(value) ? value : null);
  // 역할은 요청마다 다시 확인한다. 저장소가 망가지면 roleFor 가 null 로 닫으므로 키 로그인도 닫힌다.
  const isAiCustomer = async (subjectId) => typeof subjectId === 'string' && (await admin.roleFor({ productId, subjectId })) === ROLE_AI_CUSTOMER;

  return {
    productId,
    sessionTtlSeconds,

    /** 발급. AI 고객 역할 계정에만 만든다. 키 원문(plainKey)은 이 반환값에만 있고 다시 얻을 수 없다. */
    async issue({ subjectId, createdBy = null } = {}) {
      if (!(await isAiCustomer(subjectId))) throw new ApiError(400, 'persona_key_account_not_allowed', 'AI 고객 계정에만 키를 만들 수 있어요.');
      const idPart = random(8).toString('hex');
      const plainKey = 'ppk_' + idPart + '_' + random(32).toString('base64url');
      const row = await repo.insertKey({ keyId: 'pk_' + idPart, productId, subjectId, keyHash: sha256(plainKey), keyPrefix: plainKey.slice(0, 12), createdBy: actor(createdBy), at: now().toISOString() });
      return { key: publicKey(row), plainKey };
    },

    /** 목록. 원문도 해시도 없다. */
    async list({ subjectId = null } = {}) {
      return (await repo.listKeys({ productId, subjectId: typeof subjectId === 'string' && subjectId ? subjectId : null })).map(publicKey);
    },

    /** 끊기. 그 키로 만든 세션도 함께 끝낸다. 이미 끊은 키를 다시 끊어도 처음 끊은 때가 그대로다. */
    async revoke({ keyId, revokedBy = null } = {}) {
      const result = typeof keyId === 'string' && KEY_ID_PATTERN.test(keyId)
        ? await repo.revokeKey({ productId, keyId, revokedBy: actor(revokedBy), at: now().toISOString() }) : null;
      if (!result) throw new ApiError(404, 'persona_key_not_found', '키를 찾을 수 없어요.');
      return { key: publicKey(result.row), sessionsEnded: result.sessionsEnded };
    },

    /**
     * 키로 로그인. 키가 맞고, 끊기지 않았고, 계정이 AI 고객일 때만 세션 토큰을 준다.
     * 실패 이유(모양 틀림·없는 키·틀린 키·끊은 키·AI 고객 아님)는 기록에만 남기고 응답은 한 가지다.
     */
    async login({ key, clientIp = null } = {}) {
      const at = now();
      const stamp = at.toISOString();
      const sourceHash = clientIp ? sha256(productId + '\u0000' + clientIp) : 'unknown';
      const failures = await repo.recentFailureTimes({ productId, sourceHash, since: new Date(at.getTime() - PERSONA_KEY_FAILURE_WINDOW_MS).toISOString(), limit: PERSONA_KEY_FAILURE_LIMIT });
      if (failures.length >= PERSONA_KEY_FAILURE_LIMIT) {
        const until = Date.parse(failures[PERSONA_KEY_FAILURE_LIMIT - 1]) + PERSONA_KEY_FAILURE_WINDOW_MS;
        throw new ApiError(429, 'persona_key_blocked', '키가 여러 번 맞지 않아 잠시 막았어요. 조금 뒤 다시 시도해 주세요.', { retryAfterSeconds: Math.max(1, Math.ceil((until - at.getTime()) / 1000)) });
      }
      const refuse = async (reason, keyId = null, subjectId = null) => {
        await repo.recordLogin({ productId, keyId, subjectId, outcome: 'failure', reason, sourceHash, at: stamp });
        throw new ApiError(401, 'persona_key_invalid', '키를 확인할 수 없어요.');
      };
      const match = typeof key === 'string' ? KEY_PATTERN.exec(key) : null;
      if (!match) return refuse('malformed');
      const keyId = 'pk_' + match[1];
      const row = await repo.findKey({ productId, keyId });
      // 시간 차가 나지 않게 견준다: 없는 키도 같은 길이의 값과 한 번 견준다.
      const presented = Buffer.from(sha256(key), 'hex');
      const stored = row && /^[0-9a-f]{64}$/.test(row.keyHash ?? '') ? Buffer.from(row.keyHash, 'hex') : DUMMY_HASH;
      const same = timingSafeEqual(presented, stored);
      if (!row) return refuse('unknown_key', keyId);
      if (!same) return refuse('wrong_key', keyId, row.subjectId);
      if (row.revokedAt) return refuse('revoked', keyId, row.subjectId);
      if (!(await isAiCustomer(row.subjectId))) return refuse('not_ai_customer', keyId, row.subjectId);
      const token = random(32).toString('base64url');
      const expiresAt = new Date(at.getTime() + sessionTtlSeconds * 1000).toISOString();
      await repo.createSession({ sessionHash: sha256(token), productId, subjectId: row.subjectId, keyId, expiresAt, at: stamp });
      await repo.touchKey({ productId, keyId, at: stamp });
      await repo.recordLogin({ productId, keyId, subjectId: row.subjectId, outcome: 'success', reason: 'ok', sourceHash, at: stamp });
      return { token, expiresAt, key: { id: keyId, prefix: row.keyPrefix } };
    },

    /** 세션 토큰 → 계정. 만료됐거나, 키가 끊겼거나, 계정이 더는 AI 고객이 아니면 null. */
    async sessionFor(token) {
      if (typeof token !== 'string' || !SESSION_TOKEN_PATTERN.test(token)) return null;
      const session = await repo.findSession({ productId, sessionHash: sha256(token), at: now().toISOString() });
      if (!session || !(await isAiCustomer(session.subjectId))) return null;
      return { subjectId: session.subjectId, keyId: session.keyId, expiresAt: session.expiresAt };
    }
  };
}

/**
 * 키 세션 인증. 공용 접근 쿠키가 없는 요청이 여기로 온다(createSharedAccessAuth 의 legacy 자리).
 * 키 세션 쿠키가 없으면 예전처럼 '로그인 필요'로 닫는다. 돌려주는 신원에는 어느 키로 들어왔는지(personaKeyId)가 실린다.
 */
export function createPersonaSessionAuth({ service, productId }) {
  if (!service || typeof service.sessionFor !== 'function') throw new Error('persona key service가 필요합니다.');
  return async (request) => {
    const token = personaSessionToken(request?.headers?.cookie);
    if (!token) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    let session;
    try { session = await service.sessionFor(token); }
    catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, 'auth_unavailable', '로그인 확인을 하지 못했어요.'); }
    if (!session) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return Object.freeze({ productId, subjectId: session.subjectId, personaKeyId: session.keyId });
  };
}

function jsonBody(request, limit) {
  const text = typeof request?.body === 'string' ? request.body : String(request?.body ?? '');
  if (Buffer.byteLength(text, 'utf8') > limit) throw new ApiError(413, 'payload_too_large', '요청이 너무 커요.');
  if (!String(request?.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase().endsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON으로만 보낼 수 있어요.');
  }
  let payload;
  try { payload = JSON.parse(text); } catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.');
  return payload;
}

/**
 * 경로: POST /api/auth/persona-key (로그인, 인증 없음) · GET·POST /api/admin/persona-keys (목록·발급, 운영자) ·
 * POST /api/admin/persona-keys/<키 id>/revoke (끊기, 운영자).
 */
export function createPersonaKeyHandler({ authenticate, service, admin, productId, clientIpTrusted = () => false }) {
  if (typeof authenticate !== 'function') throw new Error('authenticate가 필요합니다.');
  if (!service || typeof service.login !== 'function') throw new Error('persona key service가 필요합니다.');
  if (!admin || typeof admin.roleFor !== 'function') throw new Error('admin roles가 필요합니다.');

  async function operator(request) {
    let verified;
    try { verified = await authenticate(request ?? {}); }
    catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제를 만났어요.'); }
    const principal = parsePrincipal(verified, productId);
    // 키 세션은 운영자 일을 하지 못한다(AI 고객은 운영자가 아니지만, 역할을 읽기 전에 먼저 닫는다).
    if (verified.personaKeyId || (await admin.roleFor(principal)) !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 할 수 있어요.');
    return principal;
  }

  async function handle(request) {
    const method = request?.method || 'GET';
    const path = String(request?.path || '');
    // #2247: 로그아웃·로그인 모두 200 이다. 키 세션이면 그 세션을 만든 키 id(personaKeyId)만 싣는다 —
    // 키 원문·해시·이메일·계정 식별자는 넣지 않는다. 인증을 확인하지 못한 경우도 '로그아웃' 모양으로 답한다
    // (Chat 의 상태 응답과 같은 태도 — 도구는 이 답을 보고 키를 보낼지만 정한다).
    if (path === PERSONA_STATUS_PATH) {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      let verified = null;
      try { verified = await authenticate(request ?? {}); } catch { verified = null; }
      const personaKeyId = verified?.personaKeyId;
      return {
        status: 200,
        body: { authenticated: Boolean(verified), ...(personaKeyId ? { persona_key_id: personaKeyId } : {}) },
        headers: NO_STORE
      };
    }
    if (path === PERSONA_KEY_LOGIN_PATH) {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const payload = jsonBody(request, MAX_LOGIN_BODY_BYTES);
      const outcome = await service.login({ key: payload.key, clientIp: trustedClientIp(request, clientIpTrusted(request)) });
      return {
        status: 200,
        body: { ok: true, key: outcome.key, session: { expiresAt: outcome.expiresAt } },
        headers: { ...NO_STORE, 'set-cookie': sessionCookies(outcome.token, service.sessionTtlSeconds) }
      };
    }
    if (path === PERSONA_KEY_ADMIN_PATH) {
      if (method === 'GET') {
        await operator(request);
        return { status: 200, body: { ok: true, keys: await service.list({ subjectId: request?.query?.get?.('account') ?? null }) }, headers: NO_STORE };
      }
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const principal = await operator(request);
      const payload = jsonBody(request, MAX_LOGIN_BODY_BYTES);
      const issued = await service.issue({ subjectId: payload.account, createdBy: principal.subjectId });
      // 키 원문은 이 응답에서만 한 번 나간다.
      return { status: 201, body: { ok: true, key: issued.key, plainKey: issued.plainKey }, headers: NO_STORE };
    }
    const item = path.match(/^\/api\/admin\/persona-keys\/(pk_[0-9a-f]{16})\/revoke$/);
    if (item) {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const principal = await operator(request);
      const revoked = await service.revoke({ keyId: item[1], revokedBy: principal.subjectId });
      return { status: 200, body: { ok: true, key: revoked.key, sessionsEnded: revoked.sessionsEnded }, headers: NO_STORE };
    }
    throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
  }

  return async function personaKeyHandler(request) {
    try {
      return await handle(request);
    } catch (error) {
      if (error instanceof ApiError) {
        const { code, message, details } = error;
        return { status: error.status, body: { error: { code, message, ...(details ? details : {}) } }, headers: retryAfterHeaders({ ...NO_STORE }, error) };
      }
      // 오류 기록에는 원인만 남는다(요청 본문·키는 싣지 않는다 — error-log.js).
      logServerError(error, 'persona-key');
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: { ...NO_STORE } };
    }
  };
}
