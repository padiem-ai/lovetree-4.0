import { EMPTY_STATE, validateState } from '../src/domain.js';

const LABELS = {
  checking: '서버 확인 중', login: '저장하려면 로그인해 주세요',
  synced: '서버와 동기화됨', syncing: '서버에 저장 중',
  offline: '서버 연결을 확인할 수 없어요', conflict: '서버 기록이 먼저 바뀌었어요',
  throttled: '저장 대기', rejected: '서버가 이 저장을 받지 않았어요'
};
function status({ phase, detail = null, actions = [] }) {
  return { phase, label: LABELS[phase], detail, actions };
}

const PENDING_DRAFT_PREFIX = 'lovetree.v4.pending-write:';
const SUBJECT_VALID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const CLIENT_KEY_VALID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
function pendingDraftKey(subject) {
  return typeof subject === 'string' && SUBJECT_VALID.test(subject) ? `${PENDING_DRAFT_PREFIX}${subject}` : null;
}

// 실패한 인증 저장은 같은 탭의 계정별 보관본으로 새로고침을 넘어 복구한다.
export function createSyncController({getState, replaceState, api, draftStorage = null,
  makeClientKey = () => `front-${crypto.randomUUID()}`,
  delay = ms => new Promise(resolve => setTimeout(resolve, ms)),
  schedule = (fn, ms) => setTimeout(fn, ms), cancelSchedule = handle => clearTimeout(handle),
  onChange = () => {}, navigate = url => globalThis.location.assign(url)}) {
  let current = status({phase:'checking'}), listener = () => {};
  let owned = false, revision = null, dirty = false, generation = 0, activeSubject = null;
  let queued = 0, inflight = false, attempt = null, seenRevision = null;
  let rateRetryCount = 0, rateTimer = null;
  const emit = value => { current = value; onChange(value); listener(value); return value; };
  const actions = { login: [{name:'login',label:'로그인'}], logout: [{name:'logout',label:'로그아웃'}],
    retry: [{name:'retry',label:'다시 시도'}], backup: [{name:'backup',label:'백업 내려받기'}] };

  function cancelRateRetry() {
    if (rateTimer) cancelSchedule(rateTimer);
    rateTimer = null;
  }
  function resetRateRetry() {
    cancelRateRetry();
    rateRetryCount = 0;
  }
  function scheduleRateRetry(answer) {
    cancelRateRetry();
    if (rateRetryCount >= 4) return emit(status({
      phase:'throttled', detail:'저장 요청이 잠시 많아요. 다시 시도하거나 기록을 백업해 주세요.',
      actions:[...actions.retry,...actions.backup]
    }));
    const wait = rateRetryCount === 0
      ? Math.max(2, Math.min(60, answer.retryAfterSeconds || 2))
      : [2, 4, 8][rateRetryCount - 1];
    emit(status({phase:'throttled',detail:`저장 대기 중이에요. ${wait}초 뒤 다시 저장합니다.`,actions:[]}));
    rateTimer = schedule(() => {
      rateTimer = null;
      rateRetryCount += 1;
      void push({rateRetry:true});
    }, wait * 1000);
    rateTimer?.unref?.();
    return current;
  }

  function clearPendingDraft(subject = activeSubject) {
    const key = pendingDraftKey(subject);
    if (!draftStorage || !key) return;
    try { draftStorage.removeItem(key); } catch { /* session storage may be unavailable */ }
  }

  function savePendingDraft() {
    const key = pendingDraftKey(activeSubject);
    if (!draftStorage || !key || !owned || revision === null) return;
    const serial = JSON.stringify(getState());
    if (!attempt || attempt.serial !== serial || attempt.expected !== revision)
      attempt = {serial, expected:revision, key:makeClientKey()};
    try {
      draftStorage.setItem(key, JSON.stringify({
        version: 1, subject: activeSubject, expectedRevision: revision,
        clientKey: attempt.key, state: JSON.parse(serial)
      }));
    } catch { /* quota or browser policy: keep the in-page retry state */ }
  }

  function restorePendingDraft(subject, serverRevision, serverState) {
    const key = pendingDraftKey(subject);
    if (!draftStorage || !key) return false;
    let draft;
    try {
      const raw = draftStorage.getItem(key);
      if (!raw) return false;
      draft = JSON.parse(raw);
      if (draft?.version !== 1 || draft.subject !== subject ||
          !Number.isSafeInteger(draft.expectedRevision) || draft.expectedRevision < 0 ||
          typeof draft.clientKey !== 'string' || !CLIENT_KEY_VALID.test(draft.clientKey)) throw new Error('invalid_pending_draft');
      draft.state = validateState(draft.state);
    } catch {
      clearPendingDraft(subject);
      return false;
    }
    // 응답만 유실되고 서버 저장은 성공했을 수 있다. 내용이 이미 같다면 재전송·거짓 충돌을 만들지 않는다.
    if (JSON.stringify(draft.state) === JSON.stringify(serverState)) {
      clearPendingDraft(subject);
      return false;
    }
    replaceState(draft.state);
    dirty = true;
    seenRevision = serverRevision;
    attempt = {serial:JSON.stringify(draft.state), expected:draft.expectedRevision, key:draft.clientKey};
    if (draft.expectedRevision === serverRevision)
      return emit(status({phase:'rejected',detail:'저장하지 못한 내용을 복원했어요. 다시 저장해 주세요.',actions:actions.retry}));
    return emit(status({phase:'conflict',detail:'서버 기록이 바뀌었어요. 서버 기록을 열거나 현재 입력으로 덮어쓰기를 선택해 주세요.',
      actions:[{name:'pull',label:'서버 기록 열기'},{name:'force',label:'현재 입력으로 덮어쓰기'}]}));
  }

  async function start() {
    const gen = generation;
    resetRateRetry();
    emit(status({phase:'checking'}));
    const result = await api.get();
    if (gen !== generation) return current;
    if (!result.ok) {
      owned = false; revision = null; dirty = false; attempt = null; activeSubject = null;
      replaceState(EMPTY_STATE());
      if (result.status === 401 || result.code === 'unauthenticated')
        return emit(status({phase:'login',actions:actions.login}));
      return emit(status({phase:'offline',detail:'서버를 확인하지 못했어요. 다시 시도해 주세요.',actions:[...actions.retry,...actions.login]}));
    }
    owned = true; revision = result.revision; dirty = false; attempt = null; seenRevision = null; activeSubject = result.subject || null;
    const serverState = validateState(result.state);
    replaceState(serverState);
    if (restorePendingDraft(activeSubject, revision, serverState)) return current;
    return emit(status({phase:'synced',actions:actions.logout}));
  }

  async function push() {
    if (!owned || revision === null || inflight || !dirty || current.phase === 'conflict') return current;
    inflight = true;
    const gen = generation;
    const serial = JSON.stringify(getState());
    if (!attempt || attempt.serial !== serial || attempt.expected !== revision)
      attempt = {serial, expected:revision, key:makeClientKey()};
    const sent = attempt;
    savePendingDraft();
    emit(status({phase:'syncing'}));
    let answer;
    try { answer = await api.put({state:JSON.parse(sent.serial),expectedRevision:sent.expected,clientKey:sent.key}); }
    catch { answer = {ok:false,status:0}; }
    inflight = false;
    if (gen !== generation) return current;
    if (answer.ok) {
      resetRateRetry();
      revision = answer.revision; attempt = null;
      dirty = JSON.stringify(getState()) !== sent.serial;
      if (dirty) return push();
      clearPendingDraft();
      return emit(status({phase:'synced',actions:actions.logout}));
    }
    if (answer.status === 401 || answer.code === 'unauthenticated') {
      resetRateRetry();
      savePendingDraft();
      owned = false; revision = null; attempt = null;
      return emit(status({phase:'login',detail:'로그인이 만료되어 서버에 저장하지 못했어요.',actions:actions.login}));
    }
    if (answer.status === 409 && answer.code === 'revision_conflict') {
      resetRateRetry();
      savePendingDraft();
      seenRevision = answer.currentRevision;
      return emit(status({phase:'conflict',detail:'서버 기록이 바뀌었어요. 서버 기록을 열거나 현재 입력으로 덮어쓰기를 선택해 주세요.',
        actions:[{name:'pull',label:'서버 기록 열기'},{name:'force',label:'현재 입력으로 덮어쓰기'}]}));
    }
    if (answer.status === 429) return scheduleRateRetry(answer);
    if (answer.status === 409 && answer.code === 'client_key_conflict') attempt = null;
    savePendingDraft();
    return emit(status({phase:answer.status === 0 ? 'offline' : 'rejected',
      detail:'서버에 저장되지 않았어요. 이 화면을 닫기 전에 다시 시도해 주세요.',actions:actions.retry}));
  }

  function markLocalSave() {
    if (!owned || revision === null) return emit(status({phase:'login',actions:actions.login}));
    if (current.phase === 'conflict' || current.phase === 'throttled') {
      dirty = true; savePendingDraft(); return emit(current);
    }
    dirty = true; savePendingDraft(); const gen = generation, ticket = ++queued;
    emit(status({phase:'syncing'}));
    void (async () => { await delay(900); if(gen === generation && ticket === queued) await push(); })();
    return current;
  }

  async function act(name) {
    if (name === 'login') { resetRateRetry(); generation++; navigate('/auth/login?next=/'); return current; }
    if (name === 'retry') {
      if (current.phase === 'throttled') resetRateRetry();
      return dirty ? push() : start();
    }
    if (name === 'pull') {
      const gen = generation, result = await api.get();
      if (gen !== generation) return current;
      if (!result.ok) return emit(status({phase:'offline',detail:'서버 기록을 불러오지 못했어요.',actions:actions.retry}));
      revision = result.revision; dirty = false; attempt = null; seenRevision = null;
      clearPendingDraft();
      replaceState(validateState(result.state));
      return emit(status({phase:'synced',actions:actions.logout}));
    }
    if (name === 'force') {
      const gen = generation, result = await api.get();
      if (gen !== generation) return current;
      if (!result.ok) return emit(status({phase:'conflict',detail:'서버 기록을 다시 확인하지 못했어요.',actions:[{name:'force',label:'다시 확인'}]}));
      if (Number.isSafeInteger(seenRevision) && result.revision !== seenRevision) {
        seenRevision = result.revision;
        return emit(status({phase:'conflict',detail:'확인하는 동안 서버가 다시 바뀌었어요.',actions:[{name:'pull',label:'서버 기록 열기'},{name:'force',label:'현재 입력으로 덮어쓰기'}]}));
      }
      revision = result.revision; attempt = null;
      emit(status({phase:'rejected'}));
      return push();
    }
    if (name === 'logout') {
      resetRateRetry();
      if (dirty || inflight) return emit(status({phase:'rejected',detail:'저장되지 않은 변경이 있어요. 먼저 다시 저장해 주세요.',actions:actions.retry}));
      const gen = ++generation, answer = await api.logout();
      if (gen !== generation) return current;
      if (!answer.ok) return emit(status({phase:'rejected',detail:'로그아웃하지 못했어요.',actions:actions.logout}));
      clearPendingDraft();
      owned = false; revision = null; replaceState(EMPTY_STATE()); navigate('#start');
      return emit(status({phase:'login',actions:actions.login}));
    }
    return current;
  }
  return {start, act, markLocalSave, status:() => current,
    subscribe:fn => {listener=fn}, snapshot:() => ({owned,revision,dirty})};
}

/** 서버 저장 API의 fetch 경계. 응답 형상은 `server/http.js`가 주는 닫힌 JSON 그대로 다룬다. */
// 확인·저장을 기다리는 상한. Pages 프록시 자체 상한(15초, `functions/_lib/proxy.js`)보다 짧게 두어
// 서버가 자기 문구를 먼저 닫고, 화면은 그 전에 실패 안내와 재시도·로그인 진입을 되찾는다.
export const DEFAULT_REQUEST_TIMEOUT_MS = 8_000;

export function createWorkspaceApi({ fetchImpl = (...args) => globalThis.fetch(...args), base = '', timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = {}) {
  async function call(path, init, { requiresRevision = false, requiresState = false } = {}) {
    // 타이머는 응답 본문까지 읽고 나서 해제한다. 본문을 다 읽지 못한 채 끝나면 아직 성공이 아니다.
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let expired = false;
    const timer = controller ? setTimeout(() => { expired = true; controller.abort(); }, Math.max(0, timeoutMs)) : null;
    try {
      const request = () => fetchImpl(`${base}${path}`, { credentials: 'same-origin', ...init, ...(controller ? { signal: controller.signal } : {}) });
      let response = await request();
      // Web Locks serializes refresh across tabs: retry after acquiring the lock
      // first, since another tab might already have rotated the credential.
      // Cancel the queued lock too: aborting fetch alone cannot end a lock wait.
      const sharedSession = /(?:^|;\s*)__Host-lovetree-shared=1(?:;|$)/.test(globalThis.document?.cookie || '');
      if (response.status === 401 && path.startsWith('/api/') && sharedSession) {
        const refreshAndRetry = async () => {
          const retry = await request();
          if (retry.status !== 401) return retry;
          const refreshed = await fetchImpl(`${base}/auth/refresh`, { method: 'POST', credentials: 'same-origin', ...(controller ? { signal: controller.signal } : {}) });
          return refreshed.ok ? request() : retry;
        };
        response = globalThis.navigator?.locks?.request
          ? await globalThis.navigator.locks.request('lovetree-shared-auth-refresh', controller ? { signal: controller.signal } : {}, refreshAndRetry)
          : await refreshAndRetry(); // Server grace covers overlapping tabs without Web Locks.
      }
      const text = await response.text();
      let payload = null;
      try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
      // 모양뿐 아니라 문서 검증까지 통과해야 서버 기록으로 다룬다.
      const documentOk = (state) => { try { validateState(state); return true; } catch { return false; } };
      const shaped = Number.isSafeInteger(payload?.revision) && (!requiresState || documentOk(payload.state));
      if (response.ok && requiresRevision && !shaped) {
        // 정적 프리뷰는 없는 API 경로에 index.html을 200으로 돌려준다. 문서가 아닌 응답을
        // 성공으로 읽으면 없는 서버 기록을 들이밀게 되므로 미설정으로 다룬다.
        return { ok: false, status: 503, code: 'storage_unavailable', message: null, currentRevision: undefined, revision: undefined, subject: null, savedAt: null, state: null };
      }
      return {
        ok: response.ok,
        status: response.status,
        code: payload?.error?.code ?? null,
        message: payload?.error?.message ?? null,
        currentRevision: payload?.error?.currentRevision ?? undefined,
        retryAfterSeconds: Number.isSafeInteger(payload?.error?.retryAfterSeconds) ? payload.error.retryAfterSeconds : Number(response.headers?.get?.('retry-after')) || null,
        revision: Number.isSafeInteger(payload?.revision) ? payload.revision : undefined,
        subject: typeof payload?.subject === 'string' && payload.subject ? payload.subject : null,
        savedAt: payload?.savedAt ?? null,
        state: payload?.state ?? null
      };
    } catch (error) {
      // AbortError는 우리가 시간을 넘긴 자리다. 저장(PUT)에서 이 경로를 타면 요청 키를
      // 유지한 채 다시 보내므로, 서버가 이미 커밋한 경우는 복제 회신으로 끝난다.
      const timedOut = expired || error?.name === 'AbortError';
      return { ok: false, status: 0, code: timedOut ? 'timeout' : 'network', message: null };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  return {
    get: () => call('/api/workspace', { method: 'GET', headers: { accept: 'application/json' } }, { requiresRevision: true, requiresState: true }),
    put: (body) => call('/api/workspace', {
      method: 'PUT', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body)
    }, { requiresRevision: true }),
    logout: () => call('/auth/logout', { method: 'POST', headers: { accept: 'application/json' } })
  };
}

// Save failures are temporary notices; normal sync states do not occupy the page.
export function mountSync({ controller, notify = () => {}, backup = () => {} }) {
  controller.subscribe(state => {
    if (!controller.snapshot().dirty || !['offline', 'rejected', 'conflict', 'login', 'throttled'].includes(state.phase)) return;
    const message = state.phase === 'login'
      ? '저장하지 못했어요. 오른쪽 위 로그인 버튼을 눌러 주세요.'
      : state.detail || '저장하지 못했어요. 다시 시도해 주세요.';
    const actions = state.actions.filter(action => ['retry', 'pull', 'force', 'backup'].includes(action.name));
    notify(message, actions, name => name === 'backup' ? backup() : controller.act(name));
  });
}
