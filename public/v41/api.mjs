import {workspaceSkeletonOk} from './workspace-guard.mjs';
import {isVisitMode} from './visit-mode.mjs';
import { setUnlimited } from './unlimited-state.mjs';
import { t } from './i18n/index.mjs';
// #1924: 서버(30초)·프록시(35초)보다 늦게 끊는다. 미디어는 70초.
export const DEFAULT_REQUEST_TIMEOUT_MS = 40_000;
export const DEFAULT_LONG_REQUEST_TIMEOUT_MS = 70_000;
// #2001: 계정 확인 요청의 시간 제한. 이 안에 답이 없으면 확인하지 못한 것으로 보고 지금처럼 표식 계정의 저장본을 그린다.
export const SUBJECT_TIMEOUT_MS = 1_500;
// 화면 모듈이 뜨기 전에 index.html 의 작은 스크립트가 미리 보낸 계정 확인 요청의 답(window.__lt41EarlySubject). 한 번만, 15초 안에 쓴다.
const EARLY_SUBJECT_MAX_AGE_MS = 15_000;
function takeEarlySubject() {
  try {
    const early = globalThis.__lt41EarlySubject;
    delete globalThis.__lt41EarlySubject;
    if (!early || typeof early.done?.then !== 'function' || !(Date.now() - early.at <= EARLY_SUBJECT_MAX_AGE_MS)) return null;
    return early.done;
  } catch { return null; }
}

export function guardVisitWrite(path, init = {}) {
  const method = String(init.method || 'GET').toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method) || (!isVisitMode() && globalThis.LT41_VISIT_READ_ONLY !== true)) return null;
  const social = /^\/api\/community\/shares\/([A-Za-z0-9_-]{20,64})\/(?:moments\/([A-Za-z0-9_-]{1,80})\/)?(reaction|favorite|comments|report|block)(?:\/([A-Za-z0-9_-]{1,80}))?(?:\/restore)?(\?kind=[a-z]+)?$/.exec(path);
  // 안쪽 화면(책의 무대 한 표)은 같은 출처의 셸 창이 방문 상태와 주소를 가진다.
  let host = globalThis;
  try { if (globalThis.parent && globalThis.parent !== globalThis && globalThis.parent.LT41) host = globalThis.parent; } catch { /* 다른 출처면 자기 창 */ }
  const visiting = !!host.LT41?.visitReadOnly && /^(?:#visit\/[A-Za-z0-9_-]{20,64}\/|#u\/)/.test(host.location?.hash||'');
  // #2347: 공유 번호(사회 경로의 id)는 트리 번호가 아니라 셸이 보관한 공유 번호와 비교한다. 셸이 없을 때만 트리 번호로 본다.
  const lt41 = host.LT41 || {};
  const shareId = typeof lt41.shareId === 'string' && lt41.shareId ? lt41.shareId : lt41.tree?.id;
  const shareMatches = social ? shareId === social[1] : false;
  if (social && visiting && shareMatches) {
    const [, , moment, action, comment, query] = social;
    if (action === 'comments' && !query && (comment ? ['PATCH','DELETE'].includes(method) : method === 'POST')) return null;
    // 지운 내 댓글 되살리기(POST .../restore)도 댓글 쓰기와 같은 방문 허용이다.
    if (action === 'comments' && comment && !query && method === 'POST' && /\/restore$/.test(path)) return null;
    if (action === 'reaction' && !comment && ['PUT','DELETE'].includes(method) && (!query || method === 'DELETE')) return null;
    if (action === 'favorite' && !moment && !comment && !query && ['PUT','DELETE'].includes(method)) return null;
    // #1443 3단계: 옛 미리보기 창의 ⋯(신고·이 공개자 숨기기)가 방문 화면 창으로 왔다 — 방문한 그 트리에만, 방문자 자신의 행동으로.
    if (['report','block'].includes(action) && !moment && !comment && !query && method === 'POST') return null;
  }
  // 무대 한 표(11-27 결정 8)와 '이 기록자 안 보기'는 방문자 자신의 표·목록이다. 방문한 트리의 기록은 바꾸지 않는다.
  if (visiting && ['PUT','DELETE'].includes(method)
      && (/^\/api\/community\/stages\/[A-Za-z0-9_-]{1,128}\/vote$/.test(path) || /^\/api\/community\/me\/viewer-hides\/(?:tree|moment|owner)\/[^/?#]{1,256}$/.test(path))) return null;
  if (method === 'POST' && /^\/api\/visits\/[A-Za-z0-9_-]{20,64}\/(?:tree|moments\/[A-Za-z0-9_-]{1,80})\/save$/.test(path)) return null;
  // #2441: 번역은 방문한 트리의 기록을 바꾸지 않고 공개 글을 읽는 도구이므로 방문 중에도 보낸다.
  if (method === 'POST' && path === '/api/text-translations') return null;
  if (['PUT','DELETE'].includes(method)&&/^\/api\/community\/follows\/[A-Za-z0-9_-]{3,20}$/.test(path)
      &&globalThis.LT41?.visitReadOnly&&/^(?:#visit\/[A-Za-z0-9_-]{20,64}\/|#u\/)/.test(globalThis.location?.hash||'')) return null;
  try { console.warn('[LT41] 방문은 읽기 전용이에요. 저장 요청을 보내지 않았어요.', {method, path}); } catch {}
  return {ok:false, status:403, code:'visit_read_only', message:t('visit.readOnly')};
}

// 회원 셸 startMember() 전에는 갱신 쿠키가 없어 401을 그대로 돌려준다.
// 셸을 거치지 않는 단독 클라이언트·시험은 기본값(true)으로 기존 동작을 유지한다.
let memberRefreshStarted = true;
export function setMemberRefreshStarted(started) { memberRefreshStarted = !!started; }
export function memberRefreshAllowed() { return memberRefreshStarted; }

// Serialize cookie rotation across tabs and retry only responses rejected with 401.
export async function refreshUnauthorized({fetchImpl, request, response, refreshUrl='/auth/refresh', signal, canRefresh = true}) {
  if (response.status !== 401) return response;
  if (guardVisitWrite('/auth/refresh', {method:'POST'})) return response;
  if (!(typeof canRefresh === 'function' ? canRefresh() : canRefresh)) return response;
  const refreshAndRetry = async () => {
    const retry = await request();
    if (retry.status !== 401) return retry;
    const refreshed = await fetchImpl(refreshUrl, {method:'POST', credentials:'same-origin', ...(signal ? {signal} : {})});
    return refreshed.ok ? request() : retry;
  };
  return globalThis.navigator?.locks?.request
    ? globalThis.navigator.locks.request('lovetree-shared-auth-refresh', signal ? {signal} : {}, refreshAndRetry)
    : refreshAndRetry();
}

export function createWorkspaceApi({ fetchImpl = (...args) => globalThis.fetch(...args), base = '', timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, longTimeoutMs = DEFAULT_LONG_REQUEST_TIMEOUT_MS } = {}) {
  async function call(path, init, { requiresRevision = false, requiresState = false, binary = false, requestTimeout = timeoutMs, signal = null, keepalive = false } = {}) {
    const blocked = guardVisitWrite(path, init);
    if (blocked) return blocked;
    // 타이머는 응답 본문까지 읽고 나서 해제한다. 본문을 다 읽지 못한 채 끝나면 아직 성공이 아니다.
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let expired = false;
    const cancel = () => controller?.abort();
    signal?.addEventListener('abort', cancel, {once:true});
    if (signal?.aborted) cancel();
    const timer = controller ? setTimeout(() => { expired = true; controller.abort(); }, Math.max(0, requestTimeout)) : null;
    try {
      // keepalive: 창이 닫히는 순간에도 요청이 끝까지 나간다(브라우저가 페이지 뒤에서 보낸다).
      const request = () => fetchImpl(`${base}${path}`, { credentials: 'same-origin', ...init, ...(controller ? { signal: controller.signal } : {}), ...(keepalive ? { keepalive: true } : {}) });
      let response = await request();
      if (response.status === 401 && path.startsWith('/api/')) {
        response = await refreshUnauthorized({fetchImpl, request, response, refreshUrl:`${base}/auth/refresh`, signal:controller?.signal, canRefresh:memberRefreshAllowed});
      }
      if (response.status === 401 && path.startsWith('/api/') && globalThis.dispatchEvent && typeof Event === 'function') globalThis.dispatchEvent(new Event('lovetree-auth-required'));
      if (binary && response.ok) return {ok:true,status:response.status,blob:await response.blob()};
      // #1871: 작업공간 읽기는 본문 받기와 JSON 풀기 시간을 구간 기록으로 남긴다.
      // (이 파일은 책 화면도 불러 쓰므로 구간 기록 모듈을 들이지 않고 여기서 바로 적는다.)
      const clock = globalThis.performance;
      const measured = typeof clock?.measure === 'function' && path.startsWith('/api/workspace') && String(init?.method || 'GET').toUpperCase() === 'GET';
      const bodyStart = measured ? clock.now() : 0;
      const text = await response.text();
      const parseStart = measured ? clock.now() : 0;
      let payload = null;
      try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
      if (measured) {
        try {
          clock.measure('lt41:ws-body', { start: bodyStart, end: parseStart });
          clock.measure('lt41:ws-parse', { start: parseStart, end: clock.now() });
        } catch { /* 측정 실패는 동작에 영향을 주지 않는다 */ }
      }
      // 모양뿐 아니라 문서 검증까지 통과해야 서버 기록으로 다룬다.
      // #977: 트리 하나가 어긋났다고 응답 전체를 '서버 없음'으로 버리지 않는다 — 읽을 수 있는
      // 트리는 셸이 열고, 어긋난 트리는 workspace-guard가 빼 둔 뒤 저장 때 그대로 다시 붙인다.
      // #1871: 트리 내용 검사는 동기화가 읽어 들일 때 한 번만 한다 — 여기서는 문서 뼈대만 본다.
      const documentOk = (state) => workspaceSkeletonOk(state);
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
        suggestions: Array.isArray(payload?.error?.suggestions) ? payload.error.suggestions.filter(value => typeof value === 'string') : [],
        nextChangeAt: typeof payload?.error?.nextChangeAt === 'string' ? payload.error.nextChangeAt : null,
        handle: typeof payload?.handle === 'string' ? payload.handle : null,
        handleSource: typeof payload?.source === 'string' ? payload.source : null,
        changedAt: typeof payload?.changedAt === 'string' ? payload.changedAt : null,
        revision: Number.isSafeInteger(payload?.revision) ? payload.revision : undefined,
        // #1871: 서버가 트리 요약으로 답했는지. 요약을 모르는 옛 서버는 전체 문서를 돌려주므로 거짓이다.
        summary: payload?.summary === true,
        // #1871: 첫 열기 읽기의 미리보기 본문(트리 요약 목록·고른 트리·설정). 전체 문서로 답하면 없다.
        open: payload?.open === true,
        trees: Array.isArray(payload?.trees) ? payload.trees : null,
        tree: payload?.tree ?? null,
        prefs: payload?.prefs ?? null,
        writeSubjectBound: payload?.writeSubjectBound === true,
        deltaWrites: payload?.deltaWrites === true,
        themeMissing: payload?.themeMissing === true,
        subject: typeof payload?.subject === 'string' && payload.subject ? payload.subject : null,
        confirmKind: typeof payload?.confirmKind === 'string' ? payload.confirmKind : null,
        email: typeof payload?.email === 'string' ? payload.email : null,
        aiCustomer: payload?.aiCustomer === true,
        admin: payload?.admin === true,
        tier: typeof payload?.tier === 'string' ? payload.tier : null,
        // #2528: 서버가 정한 무제한 여부. 화면은 이 값만 따른다(unlimited-state.mjs).
        unlimited: payload?.unlimited === true,
        deleted: payload?.deleted === true,
        // #1977: 탈퇴 기록은 있지만 공통 로그인 연결이 남아 이어서 끝낼 탈퇴인지(설정 창이 '이어서 하기'를 보인다).
        pendingUnlink: payload?.pendingUnlink === true,
        pendingDeletion: payload?.pendingDeletion === true,
        pendingRequestedAt: typeof payload?.pendingRequestedAt === 'string' ? payload.pendingRequestedAt : null,
        restored: payload?.restored === true,
        // #1977 두 번째 항목: 자료·연결은 지웠고 공통 계정 마지막 정리만 남은 탈퇴인지(설정 창이 '마지막 정리 다시 하기'를 보인다).
        pendingFinal: payload?.pendingFinal === true,
        commonAccountDeleted: payload?.commonAccountDeleted === true,
        savedAt: payload?.savedAt ?? null,
        ...(typeof payload?.restoreNotice === 'string' ? {restoreNotice:payload.restoreNotice} : {}),
        // #986: 서버가 읽지 못해 빼 둔 트리는 개수만 응답에 온다(원본 내용은 보내지 않는다).
        quarantined: Number.isSafeInteger(payload?.quarantined) ? payload.quarantined : 0,
        ...(path.startsWith('/api/media') ? {media:payload} : {}),
        state: payload?.state ?? null
      };
    } catch (error) {
      // AbortError는 우리가 시간을 넘긴 자리다. 저장(PUT)에서 이 경로를 타면 요청 키를
      // 유지한 채 다시 보내므로, 서버가 이미 커밋한 경우는 복제 회신으로 끝난다.
      const timedOut = expired || error?.name === 'AbortError';
      return { ok: false, status: 0, code: signal?.aborted ? 'cancelled' : timedOut ? 'timeout' : 'network',
        message: !signal?.aborted && timedOut ? '서버 응답 시간이 초과됐어요. 다시 시도해 주세요.' : null };
    } finally {
      if (timer !== null) clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  return {
    uploadMedia: (file, subject, id, signal, label) => { const headers={'content-type':file.type,'x-lovetree-subject':subject,'x-lovetree-upload-id':id}; if(label)headers['x-lovetree-file-name']=encodeURIComponent(String(label).slice(0,100)); return call('/api/media', {method:'POST', headers, body:file}, {requestTimeout:longTimeoutMs,signal}); },
    listMedia: () => call('/api/media', {method:'GET'}, {requestTimeout:longTimeoutMs}),
    listMediaTrash: () => call('/api/media/trash', {method:'GET'}, {requestTimeout:longTimeoutMs}),
    changeMediaTrash: (id, subject, purge) => call('/api/media/trash/'+encodeURIComponent(id), {
      method:purge?'DELETE':'PATCH',headers:{'x-lovetree-subject':subject}
    }, {requestTimeout:longTimeoutMs}),
    removeMedia: (name, subject) => call('/api/media/'+encodeURIComponent(name), {method:'DELETE',headers:{'x-lovetree-subject':subject}}, {requestTimeout:longTimeoutMs}),
    fetchMedia: name => call('/api/media/'+encodeURIComponent(name), {method:'GET'}, {binary:true,requestTimeout:longTimeoutMs}),
    get: () => call('/api/workspace', { method: 'GET', headers: { accept: 'application/json' } }, { requiresRevision: true, requiresState: true }),
    // #1871: 첫 열기 읽기. 큰 계정은 트리 요약과 고른 트리 하나가 먼저 오고, 그 밖에는 전체 문서가 온다.
    // 이 읽기를 모르는 옛 서버는 400으로 답한다 — 부른 쪽이 전체 읽기(get)로 돌아간다.
    open: (treeId = null) => call('/api/workspace?view=open' + (treeId ? '&tree=' + encodeURIComponent(treeId) : ''), { method: 'GET', headers: { accept: 'application/json' } }, { requiresRevision: true }),
    // #1871: 개정만 확인하는 가벼운 읽기. 트리 요약(순간 없음)만 받는다.
    peekRevision: () => call('/api/workspace?view=summary', { method: 'GET', headers: { accept: 'application/json' } }, { requiresRevision: true }),
    // keepalive(창이 닫혀도 요청이 나간다)는 페이지가 숨거나 닫히는 순간의 마지막 저장 몫이다.
    put: (body, options = {}) => call('/api/workspace', {
      method: 'PUT', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body)
    }, { requiresRevision: true, keepalive: options?.keepalive === true }),
    // #1815 보유 저장 1차: 전체 문서가 아니라 바뀐 트리만 보낸다. 서버가 PATCH를 모르면 405가 온다.
    patch: (delta, options = {}) => call('/api/workspace', {
      method: 'PATCH', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(delta)
    }, { requiresRevision: true, keepalive: options?.keepalive === true }),
    logout: () => call('/auth/logout', { method: 'POST', headers: { accept: 'application/json' } }),
    account: () => call('/api/account', { method: 'GET', headers: { accept: 'application/json' } }).then((answer) => { setUnlimited(answer?.ok === true && answer.unlimited === true); return answer; }),
    // #2001: 저장본을 그리기 전에 "지금 세션이 어느 계정인지"만 묻는다(작업공간을 읽지 않는다). 시간 제한은 부르는 쪽이 정한다.
    subject: async (requestTimeout = SUBJECT_TIMEOUT_MS) => {
      // 미리 보낸 요청의 답이 있으면 그것을 쓴다. 401 만 로그인 갱신 길을 거치는 보통 요청으로 한 번 더 묻는다(접근 쿠키가 만료됐어도 갱신하면 살아난다).
      const early = takeEarlySubject();
      if (early) { const answer = await early.catch(() => null); if (answer && answer.status !== 401) return answer; }
      return call('/api/subject', { method: 'GET', headers: { accept: 'application/json' } }, { requestTimeout });
    },
    handle: () => call('/api/account/handle', { method: 'GET', headers: { accept: 'application/json' } }),
    setHandle: value => call('/api/account/handle', {
      method: 'PUT', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ handle: value })
    }),
    deleteAccount: (confirm) => call('/api/account/delete', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ confirm })
    }),
    restoreAccount: () => call('/api/account/restore', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({})
    })
  };
}
