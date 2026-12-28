// #3021: 러브트리 5(/v5/) 계정별 동의 — 나라 공개 동의(5번 세계 첫눈)와 닮은 러비 매칭 참여 동의(7번).
// 값 목록(고정):
//   · 나라 공개 동의: 켬(true)·끔(false), 기본 끔. 켜야만 반응한 사람의 나라를 발견 반응에 저장한다.
//   · 매칭 참여 동의: 켬(true)·끔(false), 기본 끔. 끄면 매칭 대상 목록에서 빠진다.
//   · 매칭에 쓸 트리: 내 트리 번호(1~80자 영문·숫자·밑줄·빼기) 목록, 최대 50개. 공개한 내 트리만 남는다 —
//     비공개 트리와 메모는 매칭에 쓰지 않는다(메모 내용은 저장하지도 않는다).
// · 쓰기는 로그인+Origin+한도. 읽기·쓰기 모두 본인 것만이며 남의 동의를 읽거나 바꾸는 길은 없다.
// · 계산은 server/v5-kin-service.js 가 한다(#3213). 결과는 저장하지 않는다.
// · 표가 아직 없는 구간에는 읽기는 기본값, 쓰기는 503으로 알린다.
import { ApiError } from './errors.js';
import { firstSaveError } from './first-save.js';
import { readStoredDocument } from './workspace-service.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';

export const V5_COUNTRY_CONSENTS_TABLE = 'lovetree_v5_country_consents';
export const V5_MATCH_PREFS_TABLE = 'lovetree_v5_match_prefs';
export const V5_MATCH_DECISIONS = Object.freeze(['off', 'on']);
export const V5_MATCH_LIMITS = Object.freeze({ trees: 50, treeId: 80, bodyBytes: 8 * 1024 });
const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

const invalid = (message = '동의 설정을 확인해 주세요.') => new ApiError(400, 'invalid_consent', message);
const unavailable = () => new ApiError(503, 'v5_consent_unavailable', '잠시 저장할 수 없어요.');
const authRequired = () => new ApiError(401, 'auth_required', '로그인이 필요해요.');

function storedState(stored) {
  if (!stored) return null;
  try { return readStoredDocument(stored.doc)?.state || null; } catch { return null; }
}

export function createV5ConsentService({ repo, workspaceRepo = null, visibilityRepo = null, productId } = {}) {
  if (!repo) throw new Error('v5 consent repo is required');

  // 내 워크스페이스의 트리 번호 → 트리. 없으면 빈 맵.
  async function ownTrees(subjectId) {
    if (!workspaceRepo?.load) return new Map();
    const stored = await workspaceRepo.load({ productId, subjectId });
    const state = storedState(stored);
    const list = Array.isArray(state?.trees) ? state.trees : [];
    return new Map(list.filter(tree => tree && typeof tree.id === 'string' && TREE_ID.test(tree.id)).map(tree => [tree.id, tree]));
  }
  // 공개한 내 트리 번호만 — 비공개 트리는 매칭에 쓰지 않는다.
  async function publicOwnTreeIds(subjectId) {
    const trees = await ownTrees(subjectId);
    if (!visibilityRepo?.get) return new Set();
    const out = new Set();
    for (const treeId of trees.keys()) {
      let row = null;
      try { row = await visibilityRepo.get({ productId, subjectId, treeId }); } catch { row = null; }
      if (row?.visibility === 'public') out.add(treeId);
    }
    return out;
  }
  // 매칭에 쓸 트리 번호를 다듬는다: 형식이 틀리면 400, 내 것이 아니거나 비공개면 조용히 뺀다(저장하지 않는다). 최대 50개.
  async function cleanTreeIds(subjectId, value) {
    if (!Array.isArray(value)) throw invalid('매칭에 쓸 트리 목록을 확인해 주세요.');
    const trees = await ownTrees(subjectId);
    const open = await publicOwnTreeIds(subjectId);
    const out = [];
    for (const item of value) {
      if (typeof item !== 'string' || !TREE_ID.test(item)) throw invalid('매칭에 쓸 트리 번호를 확인해 주세요.');
      if (!trees.has(item) || !open.has(item)) continue;
      if (!out.includes(item)) out.push(item);
      if (out.length >= V5_MATCH_LIMITS.trees) break;
    }
    return out;
  }

  return {
    // 나라 공개 동의 읽기: 본인 것만(로그인 필수). 줄이 없으면 꺼짐.
    async countryConsent({ subjectId }) {
      if (!subjectId) throw authRequired();
      const on = (await repo.countryPublicFor({ productId, subjectId })) === true;
      return { on };
    },
    // 나라 공개 동의 켜기·끄기: 켜야만 반응한 사람의 나라가 발견 반응에 저장된다.
    async setCountryConsent({ subjectId, body }) {
      if (!subjectId) throw authRequired();
      if (!isPlainObject(body)) throw invalid();
      if (typeof body.on !== 'boolean') throw invalid('나라 공개 동의 값을 확인해 주세요.');
      const saved = await repo.setCountryConsent({ productId, subjectId, on: body.on });
      if (saved.missing) throw unavailable();
      return { on: saved.on === true };
    },
    // 매칭 참여 동의·고른 트리 읽기: 본인 것만(로그인 필수). 공개가 아니게 된 트리는 빼고 준다.
    async matchPrefs({ subjectId }) {
      if (!subjectId) throw authRequired();
      const prefs = await repo.getMatchPrefs({ productId, subjectId });
      const open = await publicOwnTreeIds(subjectId);
      const treeIds = (Array.isArray(prefs.treeIds) ? prefs.treeIds : []).filter(id => typeof id === 'string' && open.has(id));
      return { matchOn: prefs.matchOn === true, treeIds };
    },
    // 매칭 참여 동의 켜기·끄기와 트리 고르기: 보낸 칸만 바뀐다. 끄면 매칭 대상에서 빠진다.
    async setMatchPrefs({ subjectId, body }) {
      if (!subjectId) throw authRequired();
      if (!isPlainObject(body)) throw invalid();
      for (const key of Object.keys(body)) if (key !== 'matchOn' && key !== 'treeIds') throw invalid();
      const current = await repo.getMatchPrefs({ productId, subjectId });
      let matchOn = current.matchOn === true;
      if (has(body, 'matchOn')) {
        if (typeof body.matchOn !== 'boolean') throw invalid('매칭 참여 동의 값을 확인해 주세요.');
        matchOn = body.matchOn;
      }
      let treeIds;
      if (has(body, 'treeIds')) treeIds = await cleanTreeIds(subjectId, body.treeIds);
      else treeIds = await cleanTreeIds(subjectId, Array.isArray(current.treeIds) ? current.treeIds : []);
      const saved = await repo.saveMatchPrefs({ productId, subjectId, matchOn, treeIds });
      if (saved.missing) throw unavailable();
      return { matchOn: saved.matchOn === true, treeIds: Array.isArray(saved.treeIds) ? saved.treeIds : [] };
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > V5_MATCH_LIMITS.bodyBytes) throw new ApiError(413, 'consent_too_large', '보내는 값이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

const PATHS = new Set(['/api/v5/country-consent', '/api/v5/match-prefs', '/api/v5/kin']);

// /api/v5/country-consent · /api/v5/match-prefs · /api/v5/kin 만 맡는 핸들러. 다른 경로는 null 을 돌려 준다.
export function createV5ConsentHandler({
  authenticate, service, kinService = null, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false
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
    const allowed = typeof allowedOrigins === 'function'
      ? allowedOrigins(origin) === true
      : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  const ipOf = request => trustedClientIp(request, clientIpTrusted);

  async function handle(request) {
    const path = String(request?.path || '');
    const method = String(request?.method || 'GET').toUpperCase();
    if (!PATHS.has(path)) return null;

    // #3213: 닮은 러비 찾기 — 참여를 켠 본인만 읽는다.
    if (path === '/api/v5/kin') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request);
      if (!kinService) throw unavailable();
      await rateRequest(rateLimiter, { productId, scope: 'v5KinRead', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5KinRead });
      return { status: 200, body: await kinService.kin({ subjectId: who.subjectId }), headers: NO_STORE };
    }
    if (path === '/api/v5/country-consent') {
      if (method === 'GET') {
        const who = await principal(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5ConsentRead', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ConsentRead });
        return { status: 200, body: await service.countryConsent({ subjectId: who.subjectId }), headers: NO_STORE };
      }
      if (method === 'PUT' || method === 'POST') {
        const who = await principal(request);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5ConsentWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ConsentWrite });
        return { status: 200, body: await service.setCountryConsent({ subjectId: who.subjectId, body: jsonBody(request) }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }

    if (method === 'GET') {
      const who = await principal(request);
      await rateRequest(rateLimiter, { productId, scope: 'v5ConsentRead', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ConsentRead });
      return { status: 200, body: await service.matchPrefs({ subjectId: who.subjectId }), headers: NO_STORE };
    }
    if (method === 'PUT' || method === 'POST') {
      const who = await principal(request);
      requireOrigin(request);
      await rateRequest(rateLimiter, { productId, scope: 'v5ConsentWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ConsentWrite });
      return { status: 200, body: await service.setMatchPrefs({ subjectId: who.subjectId, body: jsonBody(request) }), headers: NO_STORE };
    }
    throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (caught) {
      const error = firstSaveError(caught);
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-consent] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
