// #3135 공유로 온 흐름. 날짜·판·단계·손님/회원·공유 번호의 개수만 더한다.
// 회원 번호, 이메일, IP, 브라우저 정보, 그것을 바꾼 값은 요청에도 표에도 남기지 않는다.
// 브라우저를 삭제하거나 바꾸면 다시 세고, 일부러 보내면 커질 수 있다. 사람 수가 아니라 흐름이다.
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { loadPublicShare } from './public-share-access.js';
import { ROLE_ADMIN, ROLE_AI_CUSTOMER, ROLE_TESTER } from './admin-roles.js';
import { REQUEST_RATE_LIMITS, createRateLimiter, rateRequest, retryAfterHeaders, trustedClientIp } from './rate-limit.js';

const SURFACES = new Set(['v41', 'v5', 'v51']);
const STEPS = new Set(['open', 'play_done', 'signup', 'return_7d']);
const AUDIENCES = new Set(['guest', 'member']);
const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;
const BODY_KEYS = new Set(['surface', 'step', 'audience', 'shareId']);
const BODY_LIMIT = 512;
const SIGNUP_FRESH_MS = 24 * 60 * 60 * 1000;
// 답한 뒤에 세는 일이 이만큼 밀리면 그때부터는 다 센 뒤에 답한다. 버리지 않으려는 것이다.
const LATER_LIMIT = 200;
const NO_STORE = { 'cache-control': 'no-store' };
const DAY_MS = 24 * 60 * 60 * 1000;

export function koreaDay(at) {
  const when = at instanceof Date ? at : new Date(at);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(when);
}

function shiftDay(day, delta) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);
}

function warnQuiet() {
  try { console.warn('[lovetree-share-flow] 흐름을 세지 못했어요.'); } catch { /* 화면 흐름과 무관 */ }
}

export function createShareFlowService({
  repo, shareRepo, communityRepo, visibilityRepo, workspaceRepo, admin,
  firstSeenAtFor, productId, now = () => Date.now()
} = {}) {
  async function skippedRole(principal) {
    if (!principal || typeof admin?.roleFor !== 'function') return false;
    try {
      const role = await admin.roleFor(principal);
      return role === ROLE_ADMIN || role === ROLE_AI_CUSTOMER || role === ROLE_TESTER;
    } catch {
      return true;
    }
  }

  async function countableShare(shareId) {
    try {
      return await loadPublicShare({ shareRepo, communityRepo, visibilityRepo, productId }, shareId);
    } catch {
      return null;
    }
  }

  async function signupFresh(principal) {
    if (typeof firstSeenAtFor !== 'function') return false;
    let stamp;
    try { stamp = await firstSeenAtFor({ productId, subjectId: principal.subjectId }); }
    catch { return false; }
    const seen = Date.parse(stamp);
    if (!Number.isFinite(seen)) return false;
    const at = now();
    if (seen > at + 60_000) return false;
    return at - seen <= SIGNUP_FRESH_MS;
  }

  return {
    async record({ principal = null, surface, step, shareId = '' } = {}) {
      try {
        if (await skippedRole(principal)) return false;
        const audience = principal ? 'member' : 'guest';
        const id = typeof shareId === 'string' ? shareId : '';
        if (!id) return false;
        const share = await countableShare(id);
        if (!share) return false;
        if (principal && principal.subjectId === share.subjectId) return false;
        if (step === 'signup' && !(principal && await signupFresh(principal))) return false;
        const wrote = await repo.add({
          productId, day: koreaDay(now()), surface, step, audience, shareId: id
        });
        return wrote === true;
      } catch {
        warnQuiet();
        return false;
      }
    },

    async overview() {
      const until = koreaDay(now());
      const since = shiftDay(until, -29);
      const totals = await repo.totals({ productId, since, until });
      const surfaces = ['v41', 'v5', 'v51'].map((surface) => {
        const steps = { open: 0, play_done: 0, signup: 0, return_7d: 0 };
        for (const row of totals) {
          if (row.surface === surface && Object.prototype.hasOwnProperty.call(steps, row.step)) steps[row.step] = row.count;
        }
        return { surface, steps };
      });
      const top = [];
      for (const row of await repo.topOpens({ productId, since, until, limit: 10 })) {
        let title = '지금은 공개되지 않은 공유';
        try {
          const share = await countableShare(row.shareId);
          if (share && workspaceRepo?.load) {
            const stored = await workspaceRepo.load({ productId, subjectId: share.subjectId });
            const tree = stored?.doc?.trees?.find((item) => item && item.id === share.treeId);
            title = typeof tree?.title === 'string' && tree.title.trim() ? tree.title : '이름 없음';
          }
        } catch { title = '지금은 공개되지 않은 공유'; }
        top.push({ title, count: row.count });
      }
      return { since, until, surfaces, top };
    }
  };
}

function parseFlow(request) {
  const text = typeof request?.body === 'string' ? request.body : '';
  if (text.length > BODY_LIMIT) throw new ApiError(400, 'invalid_request', '요청을 확인할 수 없어요.');
  let payload;
  try { payload = JSON.parse(text); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ApiError(400, 'invalid_request', '요청을 확인할 수 없어요.');
  for (const key of Object.keys(payload)) {
    if (!BODY_KEYS.has(key)) throw new ApiError(400, 'invalid_request', '요청을 확인할 수 없어요.');
  }
  if (!SURFACES.has(payload.surface) || !STEPS.has(payload.step) || !AUDIENCES.has(payload.audience)) {
    throw new ApiError(400, 'invalid_request', '요청을 확인할 수 없어요.');
  }
  const shareId = payload.shareId == null ? '' : payload.shareId;
  if (typeof shareId !== 'string' || (shareId !== '' && !SHARE_ID.test(shareId))) {
    throw new ApiError(400, 'invalid_request', '요청을 확인할 수 없어요.');
  }
  return { surface: payload.surface, step: payload.step, shareId };
}

function ok() {
  return { status: 200, body: { ok: true }, headers: NO_STORE };
}

function fail(error) {
  const headers = error.code === 'rate_limited' ? retryAfterHeaders(NO_STORE, error) : NO_STORE;
  return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers };
}

export function createShareFlowHandler({
  authenticate, service, productId, admin = null, clientIpTrusted = () => false, now = () => Date.now(), rateLimiter = null, answerFirst = false
} = {}) {
  const limiter = rateLimiter || createRateLimiter({ now });
  const counting = new Set();

  // 답에는 세었는지가 들어가지 않으므로 기다리지 않는다.
  async function count(input) {
    const work = (async () => service.record(input))().catch(warnQuiet).finally(() => counting.delete(work));
    counting.add(work);
    if (!answerFirst || counting.size > LATER_LIMIT) await work;
  }

  async function optionalPrincipal(request) {
    try {
      const verified = await authenticate(request);
      if (!verified) return { principal: null, broken: false };
      return { principal: parsePrincipal(verified, productId), broken: false };
    } catch (error) {
      if (error?.status === 401) return { principal: null, broken: false };
      if (error instanceof ApiError && error.status === 403) throw error;
      return { principal: null, broken: true };
    }
  }

  async function adminRead(request, method) {
    if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    let who;
    try { who = parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    }
    if (!admin || typeof admin.roleFor !== 'function') throw new ApiError(503, 'admin_roles_unavailable', '역할 확인을 아직 켜지 않았어요.');
    const role = await admin.roleFor(who);
    if (role !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 볼 수 있어요.');
    return { status: 200, body: { ok: true, flow: await service.overview() }, headers: NO_STORE };
  }

  async function shareFlow(request) {
    const path = String(request?.path || '');
    const method = String(request?.method || 'GET').toUpperCase();
    try {
      if (path === '/api/admin/share-flow') return await adminRead(request, method);
      if (path !== '/api/share-flow') {
        return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
      }
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await optionalPrincipal(request);
      if (who.broken) return ok();
      const trusted = typeof clientIpTrusted === 'function' ? clientIpTrusted(request) === true : clientIpTrusted === true;
      await rateRequest(limiter, {
        productId,
        scope: 'share-flow',
        clientIp: trustedClientIp(request, trusted),
        accountWindows: [],
        ipWindows: REQUEST_RATE_LIMITS.publicRead.ip
      });
      const input = parseFlow(request);
      await count({ principal: who.principal, ...input });
      return ok();
    } catch (error) {
      if (error instanceof ApiError) return fail(error);
      if (path === '/api/share-flow' && method === 'POST') {
        warnQuiet();
        return ok();
      }
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  }
  // 서버를 내릴 때 남은 것을 마저 센다.
  shareFlow.waitForIdle = () => Promise.allSettled([...counting]);
  return shareFlow;
}
