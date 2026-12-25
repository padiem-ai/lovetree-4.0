import { logServerError } from './error-log.js';
import { MAX_MEDIA_BYTES } from './private-media.js';
import { ApiError } from './errors.js';
import { WORKSPACE_RESPONSE_LIMIT_BYTES } from './response-limits.js';
import { ROLE_ADMIN } from './admin-roles.js';
import { parsePrincipal } from './principal.js';
import { OPS_INGEST_PATH } from './proxy-proof.js';
import { SERVER_REQUEST_TIMEOUT_MS, SERVER_MEDIA_TIMEOUT_MS, SERVER_ASSIST_TIMEOUT_MS, SERVER_ASSIST_JSON_TIMEOUT_MS } from './request-timeouts.js';
import { rateRequest, REQUEST_RATE_LIMITS, retryAfterHeaders, trustedClientIp } from './rate-limit.js';

export const DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024;
// #1870: 작업공간 문서만 따로 큰 한도를 쓴다. 허용 범위 최대 계정(트리 50 × 순간 300,
// 순간마다 연결 20, 긴 메모·꼬리표·보드 자리)의 측정값 79,951,321바이트에 2배 이상 여유를 둔 값이다.
// 측정은 tools/lovetree-1815-measure.mjs --worst-case 로 다시 낼 수 있다.
// 사진·영상, 그 밖의 API 경로는 지금처럼 DEFAULT_MAX_BODY_BYTES(또는 자기 한도)를 쓴다.
export const WORKSPACE_MAX_BODY_BYTES = WORKSPACE_RESPONSE_LIMIT_BYTES;
export const DEFAULT_BODY_READ_TIMEOUT_MS = SERVER_REQUEST_TIMEOUT_MS;

const PAYLOAD_TOO_LARGE_MESSAGE = '보내는 기록이 너무 커요. 서버에 저장하지 못했어요. 이 화면을 닫지 말고 현재 기록을 백업해 주세요.';
const workspacePath = path => path === '/api/workspace';
const WORKSPACE_TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;

function errorBody(error) {
  const { code, message, details } = error;
  return { error: { code, message, ...(details ? details : {}) } };
}

const ACCOUNT_NO_STORE = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

// PostgreSQL 기본 풀 10개보다 작게 유지해 로그인·저장이 쓸 연결을 남긴다.
export const DEFAULT_AFTER_RESPONSE_CONCURRENCY = 2;
// #3135: 답한 뒤에 할 일이 이만큼 밀리면 그때부터는 일을 마친 뒤에 답한다. 버리지 않으면서 줄이 끝없이 늘지 않게 한다.
export const DEFAULT_AFTER_RESPONSE_QUEUE_LIMIT = 200;
export const DEFAULT_AFTER_RESPONSE_TIMEOUT_MS = 5_000;
// 서버를 내릴 때 남은 일을 마저 하는 시간. DB 가 멈춰 있어도 끝없이 기다리지 않는다.
export const DEFAULT_AFTER_RESPONSE_CLOSE_MS = 8_000;

export function createAfterResponseQueue({
  concurrency = DEFAULT_AFTER_RESPONSE_CONCURRENCY,
  maxQueue = DEFAULT_AFTER_RESPONSE_QUEUE_LIMIT,
  timeoutMs = DEFAULT_AFTER_RESPONSE_TIMEOUT_MS,
  closeMs = DEFAULT_AFTER_RESPONSE_CLOSE_MS,
  log = console.warn
} = {}) {
  const runningLimit = Math.max(1, Math.floor(Number(concurrency)) || DEFAULT_AFTER_RESPONSE_CONCURRENCY);
  const waitingLimit = Number.isFinite(Number(maxQueue)) ? Math.max(0, Math.floor(Number(maxQueue))) : DEFAULT_AFTER_RESPONSE_QUEUE_LIMIT;
  const timeLimit = Math.max(1, Math.floor(Number(timeoutMs)) || DEFAULT_AFTER_RESPONSE_TIMEOUT_MS);
  const queue = [], timers = new Map(), idle = [];
  let active = 0, reserved = 0, dropped = 0, closed = false, closing = null;

  function schedule() {
    while (active < runningLimit && queue.length) {
      const {task, finish} = queue.shift();
      active += 1;
      const controller = new AbortController();
      let deadline;
      const timeout = new Promise(resolve => {
        const timer = setTimeout(() => {
          controller.abort();
          log('[lovetree-http] 응답 뒤 작업이 시간 상한을 넘었습니다.');
          resolve();
        }, timeLimit);
        timer.unref?.();
        deadline = {timer, finish: resolve};
        timers.set(controller, deadline);
      });
      const work = Promise.resolve().then(() => task({signal: controller.signal})).catch(() => {
        if (!controller.signal.aborted) log('[lovetree-http] 응답 뒤 작업 실패');
      });
      void Promise.race([work, timeout]).finally(() => {
        clearTimeout(deadline.timer);
        timers.delete(controller);
        active -= 1;
        finish();
        schedule();
        if (!active && !queue.length) for (const resolve of idle.splice(0)) resolve();
      });
    }
  }
  // 일이 끝나면 풀리는 약속을 돌려준다. 닫은 뒤에 온 것만 받지 않는다.
  function enqueue(task) {
    if (closed) { dropped += 1; return Promise.resolve(); }
    const done = new Promise(finish => { queue.push({task, finish}); });
    schedule();
    return done;
  }
  // 답한 뒤에 할 자리를 답하기 전에 맡는다. 자리가 없으면 null 이고, 부른 쪽은 enqueue 를 기다린 뒤에 답한다.
  function reserve() {
    if (active + queue.length + reserved >= runningLimit + waitingLimit) return null;
    reserved += 1;
    let held = true;
    const release = () => { if (held) { held = false; reserved -= 1; return true; } return false; };
    return { release, start: task => { if (release()) void enqueue(task); } };
  }
  async function finishAll() {
    if (active || queue.length) {
      let timer;
      const late = new Promise(resolve => { timer = setTimeout(resolve, Math.max(0, closeMs), true); });
      const expired = await Promise.race([new Promise(resolve => { idle.push(resolve); }), late]);
      clearTimeout(timer);
      if (expired) {
        const left = queue.splice(0);
        dropped += left.length + active;
        log(`[lovetree-http] 서버를 내리는 동안 응답 뒤 작업 ${left.length + active}개를 마치지 못했습니다.`);
        for (const {finish} of left) finish();
        const stopped = active ? new Promise(resolve => { idle.push(resolve); }) : null;
        for (const [controller, deadline] of timers) { controller.abort(); deadline.finish(); }
        await stopped;
      }
    }
    closed = true;
  }
  return {
    enqueue, reserve, close: () => (closing ??= finishAll()),
    stats: () => ({ runningLimit, waitingLimit, timeoutMs: timeLimit, active, queued: queue.length, reserved, dropped, closed })
  };
}

export function createApiHandler({ authenticate, service, productId, admin = null, adminStats = null, getAdminStats = null, adminUsage = null, getAdminUsage = null, account = null, handleService = null, accountDeleteAuthenticate = null, accountDeleteWorkflow = null, allowedOrigins = [], maxBodyBytes = DEFAULT_MAX_BODY_BYTES, workspaceMaxBodyBytes = WORKSPACE_MAX_BODY_BYTES, proxyProofTrusted = () => false, usageCounter = null, rateLimiter = null }) {
  // #2407: 통계 서비스는 클라이언트 선언 뒤에 생기므로 핸들러 생성 시점에는 없을 수 있다 — 필요할 때 게터로 읽는다.
  const currentAdminStats = () => (typeof getAdminStats === 'function' ? (getAdminStats() ?? adminStats) : adminStats);
  const currentAdminUsage = () => (typeof getAdminUsage === 'function' ? (getAdminUsage() ?? adminUsage) : adminUsage);
  async function handle(request) {
    const { method = 'GET', path = '', body = '' } = request ?? {};
    const text = typeof body === 'string' ? body : String(body);
    const limit = workspacePath(path) ? workspaceMaxBodyBytes : maxBodyBytes;
    if (Buffer.byteLength(text, 'utf8') > limit) throw new ApiError(413, 'payload_too_large', PAYLOAD_TOO_LARGE_MESSAGE);

    let verified;
    const deleteEndpoint = path === '/api/account/delete' && method === 'POST';
    const restoreEndpoint = path === '/api/account/restore' && method === 'POST';
    // #1977: 설정 창을 다시 열 때의 GET은 탈퇴 기록이 있어도 읽어야 '이어서 하기'를 알려 줄 수 있다. 옛 세션 가드 대신 아래에서 판정한다.
    // #2382: 되살리기 길도 같은 탈퇴 전용 인증을 쓴다(대기 중 403 가드를 우회하지 않는다).
    const accountReadEndpoint = path === '/api/account' && method === 'GET' && !!accountDeleteWorkflow;
    const authForRequest = (deleteEndpoint || restoreEndpoint || accountReadEndpoint) && typeof accountDeleteAuthenticate === 'function'
      ? accountDeleteAuthenticate
      : authenticate;
    try { verified = await authForRequest(request ?? {}); }
    catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제를 만났어요.'); }
    const principal = parsePrincipal(verified, productId);

    // #2001: 화면이 기기 저장본을 그리기 전에 "지금 세션이 어느 계정인지"만 묻는다. 계정 식별자 하나만 답하고
    // 이름·이메일·기록은 싣지 않는다. 위 인증(탈퇴 기록 대조 포함)이 이미 끝난 뒤라 이 길은 DB 를 더 읽지 않는다.
    if (path === '/api/subject') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      return { status: 200, body: { subject: principal.subjectId }, headers: ACCOUNT_NO_STORE };
    }

    // 공개 아이디 — 로그인한 자기 것만 읽고 바꾼다(#1768).
    if (path === '/api/account/handle') {
      if (!handleService) throw new ApiError(503, 'handle_unavailable', '공개 아이디를 아직 켜지 않았어요.');
      if (method === 'GET') {
        const row = await handleService.get(principal.subjectId);
        // #3213: 캐릭터를 고른 회원에게만 그 칸을 더한다(같은 줄에서 읽어 물음이 늘지 않는다).
        return { status: 200, body: { handle: row?.handle ?? null, source: row?.source ?? null, changedAt: row?.changedAt ?? null, ...(row?.characterId ? { characterId: row.characterId } : {}) }, headers: ACCOUNT_NO_STORE };
      }
      if (method !== 'PUT') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      let payload;
      try { payload = JSON.parse(text); } catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
      const row = await handleService.chooseHandle(principal.subjectId, payload?.handle);
      return { status: 200, body: { handle: row.handle, source: row.source, changedAt: row.changedAt ?? null }, headers: ACCOUNT_NO_STORE };
    }

    // #2382: 되살리기 — 대기 행을 풉니다. 출처 확인을 먼저 합니다.
    if (path === '/api/account/restore') {
      if (!account) throw new ApiError(503, 'account_unavailable', '계정 설정을 아직 켜지 않았어요.');
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!allowedOrigins.includes(String(request?.headers?.origin ?? ''))) {
        throw new ApiError(403, 'account_origin', '이 화면에서 다시 요청해 주세요.');
      }
      const restored = typeof account.restorePending === 'function' ? await account.restorePending(verified) : false;
      return { status: 200, body: { restored: restored === true }, headers: ACCOUNT_NO_STORE };
    }

    // 계정 설정·탈퇴 (2026-11-03). 탈퇴는 되돌릴 수 없으므로 출처 확인을 먼저 한다.
    if (path === '/api/account' || path === '/api/account/delete') {
      if (!account) throw new ApiError(503, 'account_unavailable', '계정 설정을 아직 켜지 않았어요.');
      if (path === '/api/account') {
        if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
        if (await account.isDeleted(verified)) {
          // 자료가 지워진 계정: 이 제품 연결이 남아 있으면 이어서 끝낼 탈퇴다(#1977). 연결이 하나도 남지 않았으면
          // 공통 계정 마지막 정리만 남았을 수 있다(#1977 두 번째 항목). 다른 제품 연결만 남았으면 끝난 탈퇴라 옛 세션은 막는다.
          const step = accountDeleteWorkflow ? await accountDeleteWorkflow.resumeStep(verified) : null;
          if (!step) throw new ApiError(401, 'account_deleted', '탈퇴한 계정이라 이 서비스에 접근할 수 없어요.');
          const resume = step === 'unlink' ? { pendingUnlink: true } : { pendingFinal: true };
          return { status: 200, body: { ...(await account.describe(verified)), ...resume }, headers: ACCOUNT_NO_STORE };
        }
        return { status: 200, body: await account.describe(verified), headers: ACCOUNT_NO_STORE };
      }
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!allowedOrigins.includes(String(request?.headers?.origin ?? ''))) {
        throw new ApiError(403, 'account_origin', '이 화면에서 다시 요청해 주세요.');
      }
      let accountBody;
      try { accountBody = JSON.parse(text); } catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
      let unlinkPlan = null;
      if (accountDeleteWorkflow) {
        const alreadyDeleted = await account.isDeleted(verified);
        // #2382: 처음 누른 일반 탈퇴는 대기 행만 남깁니다. 연결 준비는 실제 삭제 뒤 재시도 때만 합니다.
        if (alreadyDeleted) unlinkPlan = await accountDeleteWorkflow.prepare(verified, { alreadyDeleted });
      }
      const deletion = await account.deleteAccount(verified, { confirm: accountBody?.confirm });
      // #2382: 일반 탈퇴는 대기 행만 남깁니다. 연결 해제는 30일 뒤 실제 삭제 때 합니다.
      if (deletion?.pendingDeletion === true) {
        return { status: 200, body: { ...deletion, commonAccountDeleted: false }, headers: ACCOUNT_NO_STORE };
      }
      if (accountDeleteWorkflow) {
        // #1915 32번: 여기부터의 실패는 자료를 이미 지운 뒤다. 같은 단추를 다시 누르면 이미 지운 것은 건너뛰고 이어서 끝낸다.
        if (deletion.mediaCleaned === false) {
          throw new ApiError(503, 'account_delete_media_failed', '올린 사진·영상 파일을 다 지우지 못했어요. 기록은 이미 지웠어요. 잠시 뒤 같은 단추를 눌러 다시 시도해 주세요.');
        }
        let linkage;
        try { linkage = await accountDeleteWorkflow.complete(verified, unlinkPlan); }
        catch (error) {
          if (error instanceof ApiError && error.code === 'shared_account_unavailable') {
            throw new ApiError(error.status, error.code, '러브트리 기록은 이미 지웠어요. 공통 로그인 계정 연결을 끊는 마지막 단계가 아직 안 됐어요. 잠시 뒤 같은 단추를 눌러 다시 시도해 주세요.');
          }
          throw error;
        }
        return { status: 200, body: { ...deletion, ...linkage }, headers: ACCOUNT_NO_STORE };
      }
      return { status: 200, body: deletion, headers: ACCOUNT_NO_STORE };
    }

    // 관리자 경계 (#67). 신원은 위와 같은 경로로만 정해지고, 역할은 그 주체에 견주어 다시 확인한다.
    if (path === '/api/admin/session' || path === '/api/admin/roles') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!admin) throw new ApiError(503, 'admin_roles_unavailable', '역할 확인을 아직 켜지 않았어요.');
      const role = await admin.roleFor(principal);
      if (path === '/api/admin/session') {
        return {
          status: 200,
          body: {
            // #1917 46: 운영센터 입구·역할 읽기는 관리자에게만 연다. 시험 계정(tester)·AI 고객은 역할이 있어도 admin 이 아니다.
            ok: true, authenticated: true, admin: role === ROLE_ADMIN, role,
            capabilities: { admin_entry: role === ROLE_ADMIN, product_roles_read: role === ROLE_ADMIN },
            checkedAt: new Date().toISOString()
          },
          headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' }
        };
      }
      if (role !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 볼 수 있어요.');
      return {
        status: 200,
        body: { ok: true, role, registry: await admin.list(), history: await admin.history({ limit: 20 }) },
        headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' }
      };
    }

    // 운영센터 '한눈에' 전체 숫자 (#655 2차). 권한 판정은 위 관리자 경계와 같은 자리를 쓴다 —
    // 서버가 확인한 신원에 역할을 다시 견주고, 관리자가 아니면 403으로 닫는다.
    if (path === '/api/admin/stats') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!admin) throw new ApiError(503, 'admin_roles_unavailable', '역할 확인을 아직 켜지 않았어요.');
      const role = await admin.roleFor(principal);
      if (role !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 볼 수 있어요.');
      const statsService = currentAdminStats();
      if (!statsService) throw new ApiError(503, 'admin_stats_unavailable', '숫자를 아직 켜지 않았어요.');
      return { status: 200, body: { ok: true, stats: await statsService.stats() }, headers: ACCOUNT_NO_STORE };
    }

    // 운영센터 사용량 (#2407). 권한 판정은 위와 같은 자리를 쓴다 — 읽기 전용이라 GET만 연다.
    // 2단계의 days=7|30도 같은 게이트다: 키 세션도 위 인증 사슬을 지난 뒤 이 역할 확인을 받는다(별도 키·헤더 없음).
    if (path === '/api/admin/usage') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!admin) throw new ApiError(503, 'admin_roles_unavailable', '역할 확인을 아직 켜지 않았어요.');
      const role = await admin.roleFor(principal);
      if (role !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 볼 수 있어요.');
      const usageService = currentAdminUsage();
      if (!usageService) throw new ApiError(503, 'admin_usage_unavailable', '숫자를 아직 켜지 않았어요.');
      const daysParam = request?.query?.get('days');
      const days = daysParam === '7' || daysParam === '30' ? Number(daysParam) : null;
      return { status: 200, body: { ok: true, usage: await usageService.usage({ days }) }, headers: ACCOUNT_NO_STORE };
    }

    // #2407 2단계: 화면 열기 묶음 받기. 실패해도 화면 흐름에 영향이 없도록 세기만 하고 마친다.
    if (path === '/api/usage/views') {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      await rateRequest(rateLimiter, { productId, scope: 'self-write', subjectId: principal.subjectId, ...REQUEST_RATE_LIMITS.selfWrite });
      if (!usageCounter) throw new ApiError(503, 'usage_unavailable', '사용량을 아직 세지 않아요.');
      let payload;
      try { payload = JSON.parse(text); } catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
      const recorded = usageCounter.recordViews(payload?.views);
      return { status: 200, body: { ok: true, recorded }, headers: ACCOUNT_NO_STORE };
    }

    if (path !== '/api/workspace') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    if (method === 'GET') {
      // #1871: 읽기는 네 모양이다 — 전체(기본), 트리 요약(view=summary), 트리 하나(tree=<id>),
      // 첫 열기(view=open, tree=<id>는 골라 둔 트리가 있을 때만). 전체 읽기는 그대로다.
      const view = request?.query?.get('view') ?? null;
      const treeId = request?.query?.get('tree') ?? null;
      let document;
      if (view !== null || treeId !== null) {
        const open = view === 'open';
        if ((view !== null && view !== 'summary' && !open) || (view === 'summary' && treeId !== null) || (treeId !== null && !WORKSPACE_TREE_ID.test(treeId)) || !service.readSummary || !service.readTree || (open && !service.readOpen)) {
          throw new ApiError(400, 'invalid_request', '요청 형식을 알 수 없어요.');
        }
        document = open ? await service.readOpen(principal, treeId)
          : view === 'summary' ? await service.readSummary(principal) : await service.readTree(principal, treeId);
      } else document = await service.read(principal);
      const wanted = new Set(String(request?.query?.get('features') ?? '').split(',').map(value => value.trim()).filter(Boolean));
      // #1815: 보유 저장은 features=delta-writes로 알린다. 요청한 기능만 되돌리고 그 밖은 그대로 둔다.
      return { status: 200, body: { ...document,
        ...(wanted.has('bound-writes') ? { writeSubjectBound: true } : {}),
        ...(wanted.has('delta-writes') ? { deltaWrites: true } : {}) } };
    }
    if (method === 'PUT' || method === 'PATCH') {
      const handler = method === 'PATCH'
        ? service.patch?.bind(service)
        : service.write?.bind(service);
      if (!handler) throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const contentType = String(request?.headers?.['content-type'] ?? '');
      if (!contentType.split(';')[0].toLowerCase().endsWith('application/json')) {
        throw new ApiError(415, 'unsupported_media_type', 'JSON으로만 저장할 수 있어요.');
      }
      let payload;
      try { payload = JSON.parse(text); }
      catch { throw new ApiError(400, 'invalid_json', '기록 형식을 읽을 수 없어요.'); }
      // Every workspace write is bound to the account that loaded its state.
      if (!payload || typeof payload.expectedSubject !== 'string' || payload.expectedSubject !== principal.subjectId)
        throw new ApiError(401, 'account_changed', '로그인한 계정이 바뀌었어요. 다시 기록을 불러와 주세요.');
      const { expectedSubject, ...write } = payload;
      payload = write;
      return { status: 200, body: await handler(principal, payload, { clientIp: trustedClientIp(request, proxyProofTrusted(request)) }) };
    }
    throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
  }

  return async function requestHandler(request) {
    try {
      const { status, body, headers } = await handle(request);
      // 저장·휴지통 응답은 서비스가 정한 본문을 그대로 전달한다. 헤더는 붙인 자리만 지나간다.
      return headers ? { status, body, headers } : { status, body };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: errorBody(error), ...(error.code === 'rate_limited' ? { headers: retryAfterHeaders({}, error) } : {}) };
      logServerError(error, 'lovetree-storage');
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } } };
    }
  };
}

export function createNodeHandler(requestHandler, {
  maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
  workspaceMaxBodyBytes = WORKSPACE_MAX_BODY_BYTES,
  bodyReadTimeoutMs = DEFAULT_BODY_READ_TIMEOUT_MS,
  requestTimeoutMs = SERVER_REQUEST_TIMEOUT_MS,
  mediaRequestTimeoutMs = SERVER_MEDIA_TIMEOUT_MS,
  assistRequestTimeoutMs = SERVER_ASSIST_TIMEOUT_MS,
  assistJsonRequestTimeoutMs = SERVER_ASSIST_JSON_TIMEOUT_MS,
  afterResponse = null,
  afterResponseConcurrency = DEFAULT_AFTER_RESPONSE_CONCURRENCY,
  afterResponseQueueLimit = DEFAULT_AFTER_RESPONSE_QUEUE_LIMIT,
  afterResponseTimeoutMs = DEFAULT_AFTER_RESPONSE_TIMEOUT_MS,
  afterResponseCloseMs = DEFAULT_AFTER_RESPONSE_CLOSE_MS,
  afterResponseLog = console.warn
} = {}) {
  const afterResponseQueue = createAfterResponseQueue({
    concurrency: afterResponseConcurrency,
    maxQueue: afterResponseQueueLimit,
    timeoutMs: afterResponseTimeoutMs,
    closeMs: afterResponseCloseMs,
    log: afterResponseLog
  });
  async function nodeHandler(req, res) {
    const startedAt = Date.now();
    const requestPath = String(req.url).split('?')[0];
    const media = /^\/api\/media(?:\/|$)/.test(requestPath);
    const ingest = requestPath === OPS_INGEST_PATH;
    const limit = media ? MAX_MEDIA_BYTES : ingest ? 8192 : workspacePath(requestPath) ? workspaceMaxBodyBytes : maxBodyBytes;
    const chunks = [];
    let size = 0;
    let aborted = false;
    let bodyTimedOut = false;
    req.on('aborted', () => { aborted = true; });
    // 읽기 시간을 절대 시간으로 제한한다. 드문드문 전송해도 무한히 기다리지 않는다.
    const readDeadline = setTimeout(() => {
      bodyTimedOut = true;
      if (res.destroyed || res.writableEnded) return;
      req.pause();
      res.once('finish', () => { if (!req.destroyed) req.destroy(); });
      res.writeHead(408, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'connection': 'close' });
      res.end(JSON.stringify({ error: { code: 'request_timeout', message: '요청 본문을 읽는 시간이 초과됐어요.' } }));
    }, bodyReadTimeoutMs);
    readDeadline.unref?.();
    try {
      // 한도를 넘겨도 읽기를 멈추지 않고 확보만 멈춘다. 반복자를 중간에 끊으면
      // 스트림이 파괴되어 클라이언트가 413 응답 대신 연결 절단을 보게 된다.
      for await (const chunk of req) {
        if (size <= limit) chunks.push(chunk.subarray(0, limit + 1 - Math.min(size, limit + 1)));
        size += chunk.length;
      }
    } catch {
      aborted = true;
    } finally {
      clearTimeout(readDeadline);
    }
    if (bodyTimedOut) return;
    if (aborted || res.destroyed) { res.destroy(); return; }

    let path;
    let query;
    try { const url = new URL(req.url, 'http://localhost'); path = url.pathname; query = url.searchParams; }
    catch {
      res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: { code: 'invalid_path', message: '요청 경로를 읽을 수 없어요.' } }));
      return;
    }
    if (size > limit) {
      res.writeHead(413, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ error: { code: 'payload_too_large', message: PAYLOAD_TOO_LARGE_MESSAGE } }));
      return;
    }
    const bytes = Buffer.concat(chunks);
    // 본문 읽기를 포함한 전체 요청 기한. 일반 요청은 30초, 미디어는 최대 60초로
    // 프록시(35/65초)가 먼저 끊지 않게 서버가 JSON 오류를 확정한다.
    // #2441: 번역 요청도 창구 대기(최대 45초)가 있어 상담과 같은 기한을 쓴다.
    const assist = requestPath === '/api/ai-assist' || requestPath === '/api/ai-assist/status' || requestPath === '/api/text-translations' || requestPath === '/api/text-translations/status';
    // #2501: 판의 질문·트리 정리·소개글은 창구 예산 60초를 기다린다.
    const assistPanel = requestPath === '/api/ai-assist/ask' || requestPath === '/api/ai-assist/tree-tidy' || requestPath === '/api/ai-assist/intro' || requestPath === '/api/ai-assist/import-sort' || requestPath === '/api/ai-assist/find' || requestPath === '/api/ai-assist/more-videos';
    const budgetMs = assistPanel ? assistJsonRequestTimeoutMs : assist ? assistRequestTimeoutMs : media ? mediaRequestTimeoutMs : requestTimeoutMs;
    const remainingMs = Math.max(0, budgetMs - (Date.now() - startedAt));
    let deadline;
    const expired = new Promise(resolve => {
      deadline = setTimeout(() => resolve({ status: 504, body: {
        error: { code: 'request_timeout', message: '서버 응답 시간이 초과됐어요. 다시 시도해 주세요.' }
      } }), remainingMs);
      deadline.unref?.();
    });
    let result;
    try {
      result = await Promise.race([
        requestHandler({ method: req.method, path, query, headers: req.headers, remoteAddress: req.socket?.remoteAddress ?? null, body: media ? '' : bytes.toString('utf8'), ...(media || path === OPS_INGEST_PATH ? { rawBody: bytes, bodyTooLarge: false } : {}) }),
        expired
      ]);
    } finally { clearTimeout(deadline); }
    if (res.destroyed || res.writableEnded) return;
    // 요청별 뒤처리는 200과 304 모두 응답을 내보낸 뒤 실행한다. 많이 밀렸으면 마친 뒤에 답한다(버리지 않는다).
    if (!result.stream && typeof result.afterResponse === 'function') {
      const place = afterResponseQueue.reserve();
      if (place) {
        res.once('finish', () => { place.start(result.afterResponse); });
        res.once('close', place.release); // 답을 다 받지 못하고 끊긴 요청은 세지 않는다.
      } else {
        let late;
        await Promise.race([
          afterResponseQueue.enqueue(result.afterResponse),
          new Promise(resolve => { late = setTimeout(resolve, Math.max(0, budgetMs - (Date.now() - startedAt))); late.unref?.(); })
        ]);
        clearTimeout(late);
        if (res.destroyed || res.writableEnded) return;
      }
    }
    res.writeHead(result.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(result.headers ?? {}) });
    // #2380: SSE 스트림은 다 모으지 않고 조각이 오는 대로 흘려보낸다. 받는 쪽이 끊기면 업스트림도 함께 끊는다.
    if (result.stream) {
      const reader = result.stream.getReader();
      const cancelReader = () => { reader.cancel().catch(() => {}); };
      res.on('close', cancelReader);
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (res.destroyed || res.writableEnded) { cancelReader(); break; }
          if (!res.write(value)) await new Promise((resolve) => { res.once('drain', resolve); res.once('close', resolve); });
        }
      } catch {
        // 업스트림이 중간에 끊겼다 — 받은 데까지만 내보내고 조용히 닫는다.
      } finally {
        res.off('close', cancelReader);
        if (!res.writableEnded && !res.destroyed) res.end();
      }
      return;
    }
    res.end(result.binary ?? result.serializedJson ?? JSON.stringify(result.body));
    // 응답은 이미 나갔다 — 뒤처리는 요청을 막지 않는다.
    if (path !== '/healthz' && typeof afterResponse === 'function') void Promise.resolve().then(afterResponse).catch(() => {});
  }
  nodeHandler.closeAfterResponse = afterResponseQueue.close;
  nodeHandler.afterResponseStats = afterResponseQueue.stats;
  return nodeHandler;
}
