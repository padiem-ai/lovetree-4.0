import { EMPTY_STATE, validateState } from './domain.mjs';
import { guardWorkspaceState, workspaceSkeletonOk } from './workspace-guard.mjs';
import { phase, phaseMark, phaseNow, phaseEnd } from './perf-phase.mjs';
import { readCachedWorkspace, hasCachedWorkspace, classifySubject, readLoginSubject, rememberLoginSubject, forgetLoginSubject, forgetMemberChoices, writeCachedWorkspace, clearCachedWorkspace, WORKSPACE_CACHE_MAX_BYTES } from './workspace-cache.mjs';

const LABELS = {
  checking: '서버 확인 중', login: '저장하려면 로그인해 주세요',
  synced: '서버와 동기화됨', syncing: '서버에 저장 중',
  offline: '서버 연결을 확인할 수 없어요', conflict: '서버 기록이 먼저 바뀌었어요',
  throttled: '저장 대기', rejected: '서버가 이 저장을 받지 않았어요'
};
function status({ phase, detail = null, actions = [], changes = 0, note = null, code = null }) {
  // code 는 셸이 따로 갈 길을 정해야 하는 경우에만 싣는다(#1977: 탈퇴가 끝나지 않은 계정의 401 account_deleted).
  return { phase, label: LABELS[phase], detail, actions, changes, note, ...(code ? { code } : {}) };
}

const PENDING_DRAFT_PREFIX = 'lovetree.v41.pending-write:';
const withTrash = (state, source) => {
  const {trash: _ignored, ...records} = state;
  return source?.trash === undefined ? records : {...records, trash:source.trash};
};
let nextDraftSessionEpoch = 0;
function pendingDraftKey(subject) {
  return typeof subject === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(subject)
    ? `${PENDING_DRAFT_PREFIX}${subject}` : null;
}

// 브라우저(sessionStorage)에만 남은 미저장 기록이 있는지 본다. 지우지 않고 표시만 한다.
// 계정을 모르면(로그아웃 401) 남아 있는 키 중 하나라도 있으면 참이다.
export function hasPendingDraft(storage, subject = null) {
  if (!storage) return false;
  try {
    if (subject) {
      const key = pendingDraftKey(subject);
      return !!key && storage.getItem(key) !== null;
    }
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (typeof key === 'string' && key.startsWith(PENDING_DRAFT_PREFIX)) return true;
    }
    return false;
  } catch { return false; }
}

// #2373: 확인본 트리가 마지막 승인 뒤 제자리에서 바뀌어(낡은 사본이 먼저 든 태그 등) 그 글자가 낡아 있으면
// 견줌이 어긋난다. 승인 뒤에는 확인본 글자를 버리고(다음 push가 전체 PUT으로 다시 기준을 세운다) — 단, 낡은
// 글자로 '바뀜 없음'이라 단정한 뒤의 판정은 되돌릴 수 없으므로, 승인 시점의 글자는 그때의 모습 그대로 굳힌다.
// (treeJson 캐시는 WeakMap이라 승인본 객체를 그대로 들고 있으면 글자가 굳는다 — 승인본은 세션 문서와
//  객체를 나누므로 굳은 글자가 곧 승인본 모습이다.)
// 마지막 서버 승인 본문과 지금 본문을 트리 단위로 견줘 바뀐 것만 낸다.
// 단일 트리 편집은 그 트리만, 옮기기처럼 여러 트리가 바뀌면 바뀐 트리만 들어간다.
// 순서가 바꾸지 않은 순서와 다르면 treeOrder를 함께 보내고, 설정만 바뀌면 prefs만 보낸다.
export function diffWorkspaceDelta(baseState, nextState) {
  if (!baseState || !nextState || !Array.isArray(baseState.trees) || !Array.isArray(nextState.trees)) return null;
  if (JSON.stringify(baseState.trash) !== JSON.stringify(nextState.trash)) return null;
  const baseById = new Map(baseState.trees.map(tree => [tree.id, tree]));
  const nextIds = new Set(nextState.trees.map(tree => tree.id));
  const upsert = nextState.trees.filter(tree => !baseById.has(tree.id) || JSON.stringify(tree) !== JSON.stringify(baseById.get(tree.id)));
  const remove = baseState.trees.map(tree => tree.id).filter(id => !nextIds.has(id));
  const oldOrder = baseState.trees.map(tree => tree.id).filter(id => nextIds.has(id));
  for (const tree of nextState.trees) if (!baseById.has(tree.id)) oldOrder.push(tree.id);
  const nextOrder = nextState.trees.map(tree => tree.id);
  const treeOrder = oldOrder.length === nextOrder.length && oldOrder.every((id, index) => id === nextOrder[index]) ? null : nextOrder;
  const prefs = JSON.stringify(baseState.prefs ?? null) === JSON.stringify(nextState.prefs ?? null) ? null : (nextState.prefs ?? null);
  return { trees: { upsert, remove }, treeOrder, prefs };
}

// A failed, authenticated write may cross a full-page re-login. Keep its
// one-tab retry buffer in sessionStorage, scoped to the same account only.
export function createSyncController({getState, replaceState, api, draftStorage = null, cacheStorage = null,
  resolveRevisionConflict = null, makeClientKey = () => `front-${crypto.randomUUID()}`,
  delay = (ms, signal) => new Promise(resolve => {
    if (signal?.aborted) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', finish, {once:true});
  }),
  schedule = (fn, ms) => setTimeout(fn, ms), cancelSchedule = handle => clearTimeout(handle),
  onGuard = () => {}, onChange = () => {}, navigate = url => globalThis.location.assign(url),
  // #1871: 첫 열기 미리보기를 그린 뒤 그 화면이 보일 때까지 기다리는 자리. 전체 문서 적용이 첫 그림을 막지 않게 한다.
  afterPreview = async () => {},
  // #1871: 큰 기록에서 저장 한 번이 문서 전체를 몇 번씩 문자열로 만들고 풀지 않게 한다. 기본값은 기존 방식 그대로다.
  // serialize: 상태 → 비교용 문자열. diffState: (확인된 상태, 지금 상태) → 델타 — 지정하면 JSON을 풀지 않고 트리 객체끼리 견준다.
  serialize = state => JSON.stringify(state), diffState = null}) {
  let current = status({phase:'checking'}), listener = () => {};
  let owned = false, revision = null, dirty = false, generation = 0, activeSubject = null;
  let queued = 0, inflight = false, attempt = null, seenRevision = null;
  // #1815: PATCH 거부(405)를 한 번 받으면 이 세션에서는 전체 PUT으로 돌아간다.
  let deltaUnusable = false;
  // #1871: 개정 확인을 요약으로 하는 길. 서버가 요약으로 답하지 않으면(옛 서버) 이 세션에서는 전체 읽기로 돌아간다.
  let peekUnusable = false;
  // #1871: 첫 열기 읽기(view=open)를 모르는 서버(400)면 이 세션에서는 전체 읽기만 쓴다.
  let openUnusable = false;
  // #1871: 미리보기(트리 요약 + 고른 트리)만 그려 둔 동안 참이다. 이 동안은 서버가 문서를 확인하기 전이라 쓰기·보관·되받기 길을 모두 막는다.
  let previewing = false;
  let closed = false;
  const pendingSaveWaits = new Set();
  // #977: 형식이 어긋난 트리는 읽을 때 트리 하나씩 검사해 빼고 연다(#986에서 원본 보존은
  // 서버 몫이 됐다 — 서버가 저장할 때 격리 원본을 다시 붙이고, 응답에는 빠진 개수만 온다).
  const adoptState = (raw, quarantined = 0) => {
    const read = phase('guard', () => guardWorkspaceState(raw));
    // 서버가 읽지 못해 빼 둔 트리는 개수만 응답에 온다. 화면에서도 그 개수로 안내한다.
    if (Number.isSafeInteger(quarantined) && quarantined > 0) read.quarantined = quarantined;
    if (read.skipped.length || read.repaired.length || read.quarantined) onGuard(read);
    phase('adopt', () => replaceState(read.state));
    return read;
  };
  // 이슈 644 3번: 마지막으로 서버에 저장된 뒤 이 화면에서 고친 횟수. 충돌 띠가 "고친 N개"로 알릴 때 쓴다.
  let editCount = 0;
  // 보관본 세대는 로컬 편집마다 증가한다. 늦게 끝난 전송은 뒤 편집의 보관본을 덮지 않는다.
  let draftGeneration = 0;
  let draftSessionEpoch = 0;
  let lastAcknowledgedSerial = null, lastAcknowledgedState = null;
  // #2385: 화면의 제자리 변경을 없애고 얼린 객체 시험으로 막았으므로 승인본은 세션 문서 참조 그대로 둔다.
  // (큰 기록에서 승인마다 전체를 JSON.parse로 복사하면 저장 때마다 긴 작업이 생겨 두지 않는다.)
  const setAck = (serial, state) => { lastAcknowledgedSerial = serial; lastAcknowledgedState = serial === null ? null : state; };
  const deltaBetween = (ackSerial, ackState, nextSerial, nextState) => diffState && ackState
    ? diffState(ackState, nextState) : diffWorkspaceDelta(JSON.parse(ackSerial), JSON.parse(nextSerial));
  // #1914(28): 덮어쓰기의 기준 본문. 화면이 읽을 때와 같은 가드를 거쳐야 바뀌지 않은 트리가 같은 글자로 견줘진다.
  // 화면이 읽지 못하는 트리는 기준에 없으므로 덮어쓰기가 건드리지 않는다(서버 원본 그대로).
  const overwriteBaseOf = raw => {
    try { const read = guardWorkspaceState(raw); return read.unreadable ? null : read.state; }
    catch { return null; }
  };
  // #1914(29): 보낸 뒤 답을 받지 못한 요청(uncertain)은 서버가 저장했는지 알 수 없다. 그 요청과 본문이 달라졌어도
  // 버리고 새 키로 보내면 서버에 이미 저장된 자기 요청과 개정이 어긋나 혼자서 충돌한다. 같은 개정을 기준으로 한
  // 미확인 요청이 남아 있는 동안에는 그것을 지켰다가 같은 키·같은 본문으로 먼저 되묻는다.
  const holdsUnanswered = serial => !!attempt && attempt.uncertain === true && attempt.expected === revision && attempt.serial !== serial;
  const newAttempt = (serial, state, expected = revision) => ({serial, state, expected, key:makeClientKey()});
  let lastHideFailureGeneration = null;
  // #2028: 실패·답을 확인하지 못한 저장 뒤에 한 번 더 보낸 편집 묶음(draftGeneration). 묶음마다 한 번만 더 보낸다.
  let followUpGeneration = null;
  // 요청이 나가 있는 동안 고친 내용(되묻느라 싣지 못한 최신 본문 포함)은 그 요청이 끝난 뒤 '더러움'을 다시 본다.
  // 성공하면 아래 성공 갈래가 이어 보낸다. 실패하거나 답을 확인하지 못해도 고친 묶음마다 한 번은 더 보낸다 —
  // 예전에는 그 예약 저장이 '날아가는 중'이라 건너뛰어진 뒤 다시 잡히지 않아, 다음 편집이나 다시 시도 전까지 서버에 가지 않았다.
  // 서버가 계속 실패할 때 요청이 꼬리를 물지 않게 묶음마다 한 번이고, 보낸 본문과 같아졌으면 보내지 않는다.
  function sendAgainAfterFailure(sent) {
    if (closed || !owned || revision === null || !dirty || followUpGeneration === draftGeneration) return false;
    if (serialize(getState()) === sent.serial) return false;
    followUpGeneration = draftGeneration;
    return true;
  }
  // #1966: 다시 연 탭이 답을 못 받은 요청을 되묻는 중이면 그 기록. 답이 오기 전에는 서버가 받았는지 모른다.
  let reasking = null;
  let draftBackupFailed = false;
  let rateRetryCount = 0, rateTimer = null, rateWaitSeconds = null;
  // 이슈 644 3번: 충돌 띠 문구는 쉬운 말 한 벌만 쓴다 — 고친 개수가 있으면 개수를, 없으면 내용만 말한다.
  const conflictDetail = () => editCount > 0
    ? `다른 곳에서 기록이 바뀌었어요. 이 화면에서 고친 ${editCount}개는 따로 보관해 둘게요.`
    : '다른 곳에서 기록이 바뀌었어요. 이 화면에서 고친 내용은 따로 보관해 둘게요.';
  // 저장본 먼저 그리기는 이 컨트롤러의 첫 start()에서만 한다(재시도가 화면을 옛 기록으로 되돌리지 않게).
  let cachePainted = false;
  const emit = value => { current = value; onChange(value); listener(value); if (value.phase === 'synced') phaseMark('synced'); return value; };
  const actions = { login: [{name:'login',label:'로그인'}], logout: [{name:'logout',label:'로그아웃'}],
    retry: [{name:'retry',label:'다시 시도'}], backup: [{name:'backup',label:'백업 내려받기'}] };

  function cancelRateRetry() {
    if (rateTimer) cancelSchedule(rateTimer);
    rateTimer = null;
  }
  function resetRateRetry() {
    cancelRateRetry();
    rateRetryCount = 0;
    rateWaitSeconds = null;
  }
  // 저장 대기·기기 보관 실패를 한 안내로 표현한다. 예약 재시도 시간은 바꾸지 않는다.
  function showRateStatus() {
    const finished = rateRetryCount >= 4;
    const detail = finished
      ? '저장 요청이 잠시 많아요. 다시 시도하거나 기록을 백업해 주세요.'
      : `저장 대기 중이에요. ${rateWaitSeconds}초 뒤 다시 저장합니다.`;
    const warning = draftBackupFailed ? '기기에 기록을 보관하지 못했어요. 이 화면을 닫지 말고 백업해 주세요. ' : '';
    return emit(status({phase:'throttled',detail:warning + detail,
      actions:finished ? [...actions.retry,...actions.backup] : draftBackupFailed ? actions.backup : []}));
  }
  function scheduleRateRetry(answer) {
    cancelRateRetry();
    if (rateRetryCount >= 4) {
      rateWaitSeconds = null;
      return showRateStatus();
    }
    const wait = rateRetryCount === 0
      ? Math.max(2, Math.min(60, answer.retryAfterSeconds || 2))
      : [2, 4, 8][rateRetryCount - 1];
    rateWaitSeconds = wait;
    showRateStatus();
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
    try {
      let previous = null;
      try { previous = JSON.parse(draftStorage.getItem(key) || 'null'); } catch {}
      if (draftSessionEpoch && Number.isSafeInteger(previous?.sessionEpoch) &&
          previous.sessionEpoch > draftSessionEpoch) return;
      draftStorage.removeItem(key);
    } catch { /* session storage may be unavailable */ }
  }

  // #1966: 답을 못 받은 요청(키·기준 개정·실제로 보낸 본문)을 보관본에 함께 적는다. 다시 열 때 그것부터 같은 키로 되묻는다.
  // 보관본에서 읽어 되묻는 중인 기록(clientKey가 있는 모양)은 그대로 다시 적는다.
  const unansweredRecord = held => typeof held?.clientKey === 'string' ? held : !held?.asked ? null
    : {clientKey:held.key, expectedRevision:held.expected, ...(held.delta ? {delta:held.delta} : {state:JSON.parse(held.serial)})};
  function savePendingDraft(sent, reason = 'auth', savedGeneration = draftGeneration, unanswered = null) {
    const key = pendingDraftKey(activeSubject);
    if (!draftStorage || !key) return false;
    // 숨김으로 이미 쓴 최신 세대는 앞 요청의 늦은 401로 교체하지 않는다.
    const previous = readPendingDraft(activeSubject);
    // 이전 세션의 늦은 응답은 더 최근 세션이 만든 보관본을 바꾸지 않는다.
    if (previous && previous.sessionEpoch > draftSessionEpoch) return true;
    if (previous && previous.draftGeneration > savedGeneration) return true;
    // 같은 본문이라도 숨김 보관으로 승격은 허용한다. 앞 요청의 늦은 응답은 역으로 낮추지 못한다.
    if (previous && previous.draftGeneration === savedGeneration &&
        previous.serial === sent.serial && previous.expectedRevision === sent.expected &&
        (previous.reason === 'hide' || reason !== 'hide')) return true;
    const record = {
      version: 1, subject: activeSubject, expectedRevision: sent.expected,
      clientKey: sent.key, state: JSON.parse(sent.serial), reason, editCount,
      draftGeneration: savedGeneration, sessionEpoch: draftSessionEpoch
    };
    const asked = unansweredRecord(unanswered);
    try {
      draftStorage.setItem(key, JSON.stringify(asked ? {...record, unanswered:asked} : record));
      return true;
    } catch {
      // 되물을 요청까지 적지 못하면 고친 내용만이라도 남긴다(다시 열 때는 지금처럼 충돌로 묻는다).
      if (!asked) return false;
      try { draftStorage.setItem(key, JSON.stringify(record)); return true; } catch { return false; }
    }
  }

  function clearAcknowledgedDraft(serial, sentGeneration) {
    // 같은 본문이거나 성공한 PUT가 담은 세대 이하인 보관본만 지운다.
    // 응답 대기 중 생긴 더 최신 세대의 다른 본문은 지우지 않는다.
    const pending = readPendingDraft(activeSubject);
    if (pending && (pending.serial === serial || pending.draftGeneration <= sentGeneration))
      clearPendingDraft();
  }

  function readPendingDraft(subject) {
    const key = pendingDraftKey(subject);
    if (!draftStorage || !key) return null;
    let raw;
    try { raw = draftStorage.getItem(key); } catch { return null; }
    if (!raw) return null;
    try {
      const draft = JSON.parse(raw);
      if (draft?.version !== 1 || draft.subject !== subject ||
          !Number.isSafeInteger(draft.expectedRevision) || draft.expectedRevision < 0 ||
          typeof draft.clientKey !== 'string' || !draft.clientKey || draft.clientKey.length > 200) throw new Error('invalid_pending_draft');
      const state = validateState(draft.state);
      const asked = draft.unanswered;
      const unanswered = asked && typeof asked === 'object' && typeof asked.clientKey === 'string' && asked.clientKey &&
        asked.clientKey.length <= 200 && Number.isSafeInteger(asked.expectedRevision) && asked.expectedRevision >= 0 &&
        (asked.delta ? Array.isArray(asked.delta.trees?.upsert) && Array.isArray(asked.delta.trees?.remove)
          : !!asked.state && typeof asked.state === 'object')
        ? {clientKey:asked.clientKey, expectedRevision:asked.expectedRevision, delta:asked.delta || null, state:asked.delta ? null : asked.state}
        : null;
      return { key, state, serial: serialize(state), expectedRevision: draft.expectedRevision, clientKey: draft.clientKey, unanswered,
        reason: draft.reason === 'hide' ? 'hide' : draft.reason === 'failed' ? 'failed' : 'auth', editCount: Number.isSafeInteger(draft.editCount) ? draft.editCount : 0,
        draftGeneration: Number.isSafeInteger(draft.draftGeneration) && draft.draftGeneration >= 0 ? draft.draftGeneration : 0,
        sessionEpoch: Number.isSafeInteger(draft.sessionEpoch) && draft.sessionEpoch >= 0 ? draft.sessionEpoch : 0 };
    } catch {
      clearPendingDraft(subject);
      return null;
    }
  }

  function restorePendingDraft(subject, serverRevision) {
    const draft = readPendingDraft(subject);
    if (!draft) return false;
    const restored = withTrash(draft.state, getState()), restoredSerial = serialize(restored);
    // 재로그인 시 서버가 이미 동일한 본문을 승인했다면 개정 차이만으로 충돌시키지 않는다.
    // 서버의 확인된 본문만 비교하며, 다른 본문과 미확인 서버 상태는 기존 보호 경로를 따른다.
    if (lastAcknowledgedSerial !== null && restoredSerial === lastAcknowledgedSerial) {
      attempt = null;
      dirty = false;
      editCount = 0;
      seenRevision = null;
      clearPendingDraft(subject);
      draftBackupFailed = false;
      return emit(status({phase:'synced',actions:actions.logout}));
    }
    replaceState(restored);
    dirty = true;
    editCount = draft.editCount;
    draftGeneration = Math.max(draftGeneration, draft.draftGeneration);
    attempt = { serial: restoredSerial, state: restored, expected: draft.expectedRevision, key: draft.clientKey };
    // #1045: 창을 닫을 때 기기에 적어 둔 분은 같은 개정이면 곧바로 이어 보낸다.
    // 서버가 이미 앞서면 일반 저장 충돌과 같은 띠·선택지를 보여 준다(자동 덮어쓰기 없음).
    if (draft.reason === 'hide') {
      seenRevision = serverRevision;
      if (draft.expectedRevision === serverRevision) {
        void push();
        return true;
      }
      if (draft.unanswered) {
        void askUnansweredAgain(draft.unanswered, serverRevision);
        return true;
      }
      return emit(status({phase:'conflict',detail:conflictDetail(),changes:editCount,
        actions:[{name:'pull',label:'최신 기록 불러오기'},{name:'force',label:'이 화면 것으로 덮어쓰기'}]}));
    }
    // 복원 문구는 실제로 있었던 일에 맞춘다: 로그인 만료로 남긴 내용만 "로그인 전"이라고 말한다.
    const beforeLogin = draft.reason !== 'failed';
    if (draft.expectedRevision === serverRevision) {
      return emit(status({phase:'rejected',detail:beforeLogin ? '로그인 전에 저장하지 못한 내용을 복원했어요. 다시 저장해 주세요.' : '저장하지 못한 내용을 되살렸어요. 다시 저장해 주세요.',actions:actions.retry}));
    }
    seenRevision = serverRevision;
    return emit(status({phase:'conflict',detail:beforeLogin ? '로그인 전에 저장하지 못한 내용을 복원했어요. 서버 기록을 확인한 뒤 선택해 주세요.' : '저장하지 못한 내용을 되살렸어요. 서버 기록을 확인한 뒤 선택해 주세요.',changes:editCount,
      actions:[{name:'pull',label:'최신 기록 불러오기'},{name:'force',label:'복원한 내용으로 덮어쓰기'}]}));
  }

  // #1966: 답을 못 받은 요청이 남은 채 탭이 닫혔다가 다시 열렸다. 서버 개정이 앞선 것은 그 요청이 저장됐기 때문일 수 있다.
  // 충돌로 단정하기 전에 같은 키·같은 본문으로 먼저 되묻는다. 서버가 이미 받은 요청이고 그 뒤로 바뀐 것이 없으면
  // 고친 내용을 지금 개정 위에서 이어 보낸다. 서버가 받지 않았거나(409) 그 뒤에 다른 곳이 바꿨거나 답을 받지 못하면
  // 지금처럼 충돌 띠로 묻는다. 되묻는 동안은 저장 중이다(보관본의 기준 개정은 답이 올 때까지 옮기지 않는다).
  async function askUnansweredAgain(asked, serverRevision) {
    const gen = generation;
    let answer = null;
    inflight = true; reasking = asked;
    emit(status({phase:'syncing'}));
    try {
      if (asked.delta) {
        if (typeof api.patch === 'function') answer = await api.patch({expectedRevision:asked.expectedRevision,clientKey:asked.clientKey,
          trees:asked.delta.trees, ...(asked.delta.treeOrder != null ? {treeOrder:asked.delta.treeOrder} : {}),
          ...(asked.delta.prefs != null ? {prefs:asked.delta.prefs} : {})});
      } else answer = await api.put({state:asked.state,expectedRevision:asked.expectedRevision,clientKey:asked.clientKey});
    } catch { answer = null; }
    finally { inflight = false; reasking = null; }
    if (gen !== generation) return current;
    if (answer?.ok && answer.revision === serverRevision) {
      // 서버의 지금 기록이 그 요청이다. 고친 내용(되묻는 동안 고친 것까지)을 지금 개정 위에서 보낸다.
      seenRevision = null;
      attempt = newAttempt(serialize(getState()), getState(), serverRevision);
      savePendingDraft(attempt, 'hide');
      void push();
      return current;
    }
    return emit(status({phase:'conflict',detail:conflictDetail(),changes:editCount,
      actions:[{name:'pull',label:'최신 기록 불러오기'},{name:'force',label:'이 화면 것으로 덮어쓰기'}]}));
  }

  async function start() {
    if (closed) return current;
    const gen = generation;
    resetRateRetry();
    emit(status({phase:'checking'}));
    let paintedFromCache = false;
    if (!cachePainted) {
      cachePainted = true;
      // A-18: 로그인 표식의 계정과 저장본 계정이 같을 때만 먼저 그린다. 다르거나 모르면 그리지 않고
      // 서버 응답을 기다린다(빈 틀 그대로) — 같은 브라우저를 다른 계정이 쓰면 옛 기록이 잠깐 보였다.
      // #2001: 표식은 지난번 계정일 뿐이다. 다른 창에서 다른 계정으로 로그인했거나 로그인이 풀렸어도 표식은 남아 있어
      // 서버 답 전에 지난 계정의 기록이 보였다. 저장본은 "지금 세션이 그 계정이다"가 확인된 뒤에만 그린다.
      // 저장본이 있을 때만 계정 식별만 답하는 가벼운 요청 하나를 먼저 보내고, 저장본을 푸는 동안 요청이 가게 먼저 보낸다.
      const marker = readLoginSubject(cacheStorage);
      const ask = marker && typeof api.subject === 'function' && hasCachedWorkspace(cacheStorage, marker)
        ? Promise.resolve().then(() => api.subject()).catch(() => null) : null;
      let cached = phase('cache-read', () => readCachedWorkspace(cacheStorage, marker));
      if (cached && ask) {
        const waitStart = phaseNow();
        const answer = await ask;
        phaseEnd('subject-wait', waitStart);
        if (gen !== generation) return current;
        const kind = classifySubject(answer, marker);
        // 확인하지 못했을 때(unknown)만 지금처럼 그린다. 다른 계정·로그인 풀림은 그리지 않는다(저장본은 그대로 둔다).
        if (kind === 'other' || kind === 'out') cached = null;
      }
      // 저장본은 서버 응답 전 첫 화면용일 뿐이다. phase은 checking 그대로 → 편집 잠금·서버본 우선.
      if (cached) { phase('cache-paint', () => replaceState(cached.state)); paintedFromCache = true; }
    }
    // #1871 첫 열기: 기기 저장본으로 그리지 못했으면 서버에 '열기' 읽기를 먼저 청한다.
    //   - 작은 계정은 전체 문서가 그대로 온다 → 아래 일반 읽기와 똑같이 이어 간다(요청 한 번, 예전과 같다).
    //   - 큰 계정은 트리 요약과 고른 트리 하나가 먼저 온다 → 그것으로 화면을 먼저 그리고(편집은 잠긴 채),
    //     전체 문서를 받아 평소대로 확인한다. 전체 문서 적용은 미리보기 화면이 그려진 뒤로 미룬다.
    let result = null, previewed = false;
    if (!paintedFromCache && !openUnusable && typeof api.open === 'function') {
      const opened = await api.open();
      if (gen !== generation) return current;
      if (opened.ok && opened.preview === true) {
        // 표지를 먼저 세운 뒤 그린다 — 그리기가 부르는 쪽(셸)이 snapshot().preview를 읽는다.
        previewing = true;
        phase('preview-paint', () => replaceState(opened.state));
        previewed = true;
      } else if ((opened.ok && workspaceSkeletonOk(opened.state)) || opened.status === 401 || opened.code === 'unauthenticated') result = opened;
      else if (!opened.skipped) openUnusable = true;
    }
    if (!result) {
      const [full] = await Promise.all([api.get(), previewed ? Promise.resolve().then(afterPreview).catch(() => {}) : null]);
      result = full;
    }
    if (gen !== generation) return current;
    // 서버가 답했다 — 문서가 오든(아래에서 통째로 바뀐다) 실패하든 미리보기 상태는 여기서 끝난다.
    previewing = false;
    if (!result.ok) {
      owned = false; revision = null; dirty = false; attempt = null;
      replaceState(EMPTY_STATE());
      if (result.status === 401 || result.code === 'unauthenticated') {
        // 인증이 없으면 저장본과 로그인 표식도 남기지 않는다(공용 컴퓨터).
        clearCachedWorkspace(cacheStorage);
        forgetLoginSubject(cacheStorage);
        return emit(status({phase:'login',actions:actions.login,code:result.code==='account_deleted'?'account_deleted':null}));
      }
      if (result.code === 'account_delete_pending') {
        return emit(status({phase:'login',actions:actions.login,code:'account_delete_pending'}));
      }
      // #2351 3단계: 강제 탈퇴(90일 보관 중) 계정 — '서버를 확인하지 못했어요' 대신 제재 안내 화면이 맡는다.
      if (result.code === 'account_suspended') {
        return emit(status({phase:'login',actions:actions.login,code:'account_suspended'}));
      }
      return emit(status({phase:'offline',detail:'서버를 확인하지 못했어요. 다시 시도해 주세요.',actions:[...actions.retry,...actions.login]}));
    }
    owned = true; revision = result.revision; dirty = false; attempt = null; seenRevision = null; editCount = 0; activeSubject = result.subject || null;
    deltaUnusable = false;
    // 새 세션은 기존 보관본보다 큰 소유 세대를 얻고, 뒤늦은 이전 응답을 막는다.
    const previousDraft = readPendingDraft(activeSubject);
    nextDraftSessionEpoch = Math.max(nextDraftSessionEpoch, previousDraft?.sessionEpoch || 0) + 1;
    draftSessionEpoch = nextDraftSessionEpoch;
    if (previousDraft) {
      try {
        const raw = JSON.parse(draftStorage.getItem(previousDraft.key));
        draftStorage.setItem(previousDraft.key, JSON.stringify({...raw, sessionEpoch:draftSessionEpoch}));
      } catch { /* 보관본 복원은 아래 기존 경로가 맡는다. */ }
    }
    // 서버가 확인한 계정을 로그인 표식으로 남긴다 — 다음 접속에서 같은 계정일 때만 저장본을 먼저 그린다.
    rememberLoginSubject(cacheStorage, activeSubject);
    adoptState(result.state, result.quarantined);
    { const adopted = getState(); setAck(result.serverStateSerial === null ? null : phase('serialize', () => serialize(adopted)), adopted); }
    phase('cache-write', () => writeCachedWorkspace(cacheStorage, activeSubject, getState(), serialize(getState()).length));
    if (restorePendingDraft(activeSubject, revision)) return current;
    return emit(status({phase:'synced',actions:actions.logout}));
  }

  let pendingPush = null, activeTrashCommand = false, lastTrashAttempt = null;
  function push(options = {}) {
    if (pendingPush) return pendingPush;
    if (inflight) return Promise.resolve(current);
    const running = pushNow(options);
    pendingPush = running.finally(() => { pendingPush = null; });
    return pendingPush;
  }

  async function pushNow(options = {}) {
    if (closed || !owned || revision === null || inflight || !dirty || current.phase === 'conflict') return current;
    const pushStart = phaseNow();
    const stateNow = getState();
    const serial = serialize(stateNow);
    // 확인된 서버 본문과 같고 미확인 요청도 없으면 새 개정·키를 만들지 않는다.
    if (!attempt && lastAcknowledgedSerial !== null && serial === lastAcknowledgedSerial) {
      dirty = false; editCount = 0;
      clearAcknowledgedDraft(serial, draftGeneration);
      draftBackupFailed = false;
      return emit(status({phase:'synced',actions:actions.logout}));
    }
    inflight = true;
    const gen = generation;
    // #1914(29): 답을 못 받은 앞 요청이 있으면 그것부터 같은 키로 되묻는다. 서버가 이미 저장했다면 복제 회신으로
    // 개정만 맞춰 받고, 못 받았다면 이번에 저장된다. 그 뒤 이어서 고친 내용을 새 요청으로 보낸다(아래 성공 갈래).
    const asking = holdsUnanswered(serial);
    if (!asking && (!attempt || attempt.serial !== serial || attempt.expected !== revision))
      attempt = newAttempt(serial, stateNow);
    const sent = attempt;
    const sentState = sent.state ?? (sent.serial === serial ? stateNow : JSON.parse(sent.serial));
    const sentGeneration = draftGeneration;
    emit(status({phase:'syncing'}));
    // #1815 보유 저장: 서버 승인 본문을 기준으로 한 델타를 보낸다. 기준 본문이 없으면 전체 PUT이다.
    let usePatch = false, delta = null;
    if (!deltaUnusable && typeof api.patch === 'function' && lastAcknowledgedSerial !== null) {
      try {
        delta = deltaBetween(lastAcknowledgedSerial, lastAcknowledgedState, sent.serial, sentState);
        usePatch = !!delta && (delta.trees.upsert.length > 0 || delta.trees.remove.length > 0 || delta.treeOrder !== null || delta.prefs !== null);
      } catch { delta = null; usePatch = false; }
    }
    phaseEnd('push-prepare', pushStart);
    // #1966: 나간 요청의 모양을 기억한다. 답을 못 받은 채 탭이 닫히면 다시 열 때 같은 본문으로 되물어야 한다.
    sent.delta = usePatch ? delta : null; sent.asked = true;
    let answer;
    try {
      answer = usePatch
        ? await api.patch({expectedRevision:sent.expected,clientKey:sent.key,trees:delta.trees,
            ...(delta.treeOrder !== null ? {treeOrder:delta.treeOrder} : {}), ...(delta.prefs !== null ? {prefs:delta.prefs} : {})},
            {keepalive:options.keepalive === true})
        : await api.put({state:JSON.parse(sent.serial),expectedRevision:sent.expected,clientKey:sent.key}, {keepalive:options.keepalive === true});
    }
    catch { answer = {ok:false,status:0}; }
    inflight = false;
    if (gen !== generation) return current;
    // #1914(29): 답이 오지 않았거나(연결 끊김·시간 초과) 중간에서 난 오류(5xx)면 이 요청이 저장됐는지 알 수 없다.
    // 표시해 두고 다음에 같은 키로 되묻는다. 서버가 본문을 받아 판정한 답(400·404·409·413 등)이면 표시를 거둔다.
    // 401·408·429는 이번 전송이 처리되지 않았다는 뜻일 뿐, 먼저 보낸 것이 저장됐는지는 여전히 모른다.
    // 되묻기까지 서버 오류(5xx)로 돌아오면 더 붙잡지 않는다 — 그 본문 자체가 서버에서 매번 실패하는 경우,
    // 고친 내용을 영영 보내지 못하게 된다. 답이 아예 없는 동안(0)에는 계속 지킨다.
    if (!answer.ok) {
      if (answer.status === 0) sent.uncertain = true;
      else if (answer.status >= 500) sent.uncertain = !asking;
      else if (![401, 408, 429].includes(answer.status)) sent.uncertain = false;
    }
    // PATCH를 모르는 서버(405)는 같은 번호·키로 전체 PUT으로 한 번 다시 보낸다.
    if (!answer.ok && answer.status === 405 && usePatch) {
      deltaUnusable = true;
      return pushNow(options);
    }
    let authority = null;
    if (answer.ok && answer.state != null) {
      try { authority = guardWorkspaceState(answer.state); if (authority.unreadable) throw new Error('invalid_workspace'); }
      catch { answer = {ok:false,status:0}; sent.uncertain = true; }
    }
    if (answer.ok) {
      resetRateRetry();
      // 낡은 성공 응답 가드: 답의 개정이 보낸 기준보다 크지 않으면(시험 서버·복제 회신이 옛 본문을 실어 왔을 때)
      // 그 본문과 개정으로 덮지 않는다. 서버가 받았다는 뜻이므로 보낸 본문을 확인본으로 삼고 개정은 올리지 않는다.
      const staleAnswer = Number.isSafeInteger(answer.revision) && Number.isSafeInteger(revision) && answer.revision <= revision;
      if (!staleAnswer) revision = answer.revision;
      attempt = null; editCount = 0;
      let acknowledged = sentState;
      if (authority && !staleAnswer) {
        acknowledged = authority.state;
        const before = getState();
        const next = serialize(before) === sent.serial ? acknowledged : withTrash(before, acknowledged);
        const trashOnly = serialize(withTrash(before, null)) === serialize(withTrash(next, null));
        if (authority.skipped.length || authority.repaired.length || answer.quarantined) onGuard({...authority,quarantined:answer.quarantined});
        replaceState(next, undefined, trashOnly ? {trashOnly:true} : undefined);
      }
      const ackSerial = authority && !staleAnswer ? serialize(acknowledged) : sent.serial;
      setAck(ackSerial, acknowledged);
      // #1914(50): 서버가 받은 기록을 이 기기 저장본에도 적는다. 읽을 때만 적으면 새로고침 직후 옛 기록이 먼저 그려진다.
      writeCachedWorkspace(cacheStorage, activeSubject, acknowledged, ackSerial.length, ackSerial);
      const latestSerial = serialize(getState());
      dirty = latestSerial !== ackSerial;
      if (dirty) {
        // 앞 요청만 성공했다. 숨김 보관본의 뒷편집은 새 서버 개정으로 이어 보내되
        // 그 응답까지 보관본을 유지한다(먼저 온 성공 응답은 뒤 내용을 지우지 못한다).
        const pending = readPendingDraft(activeSubject);
        if (pending?.reason === 'hide') {
          attempt = newAttempt(latestSerial, getState());
          if (!savePendingDraft(attempt, 'hide')) draftBackupFailed = true;
        }
        return pushNow();
      }
      clearAcknowledgedDraft(sent.serial, sentGeneration);
      draftBackupFailed = false;
      return emit(status({phase:'synced',actions:actions.logout}));
    }
    if (answer.status === 401 || answer.code === 'unauthenticated') {
      resetRateRetry();
      // 응답 대기 중 새 편집이 생겼다면 오래된 sent가 아니라 화면의 현재 본문을 보관한다.
      const serialNow = serialize(getState());
      const pending = readPendingDraft(activeSubject);
      const key = pending?.serial === serialNow && pending.expectedRevision === sent.expected
        ? pending.clientKey : serialNow === sent.serial ? sent.key : makeClientKey();
      const kept = savePendingDraft({serial:serialNow,expected:sent.expected,key});
      draftBackupFailed = !kept;
      owned = false; revision = null; attempt = null;
      // 기기 보관이 실제로 됐을 때만 "새로고침하면 복원"이라고 한다. 보관에 실패하면 백업을 함께 권한다.
      return emit(status({phase:'login',
        detail:kept
          ? '로그인이 만료되어 서버에 저장하지 못했어요. 새 창에서 로그인한 뒤 이 탭을 새로고침하면 입력을 복원합니다.'
          : '로그인이 만료되어 서버에 저장하지 못했어요. 이 기기에도 잠시 담아 두지 못했어요. 이 화면을 닫지 말고 백업을 내려받아 주세요.',
        actions:kept ? actions.login : [...actions.login, ...actions.backup]}));
    }
    if (answer.status === 409 && answer.code === 'revision_conflict') {
      resetRateRetry();
      // 회원 테마의 충돌만 별도로 해결한다. 콜백 없는 기존 동기화는 그대로 유지한다.
      // 해결 중 추가 편집이 생기면 예전 본문으로 새 편집을 지우지 않는다.
      if (resolveRevisionConflict && !options.themeRebased && serialize(getState()) === sent.serial) {
        let fixed = null;
        inflight = true;
        try {
          fixed = await resolveRevisionConflict({
            state: JSON.parse(sent.serial), expectedRevision: sent.expected,
            currentRevision: answer.currentRevision
          });
        } catch { /* 안전하게 기존 충돌 처리로 돌아간다. */ }
        finally { inflight = false; }
        if (gen !== generation) return current;
        if (fixed && Number.isSafeInteger(fixed.revision) && fixed.revision >= 0 &&
            serialize(getState()) === sent.serial) {
          fixed.accepted?.();
          revision = fixed.revision; attempt = null; seenRevision = null;
          adoptState(fixed.state, fixed.quarantined);
          writeCachedWorkspace(cacheStorage, activeSubject, getState(), serialize(getState()).length);
          dirty = fixed.retry === true;
          { const adopted = getState(); setAck(dirty ? null : serialize(adopted), adopted); }
          if (dirty) return pushNow({themeRebased:true});
          editCount = 0;
          clearPendingDraft();
          return emit(status({phase:'synced',actions:actions.logout}));
        }
      }
      // 테마 병합 뒤 서버가 다시 바뀌어도 전체 기록 덮어쓰기를 권하지 않는다.
      // 다음 명시적인 재시도에서 최신 번호와 다시 견준다.
      if (options.themeRebased) return emit(status({
        phase:'rejected',detail:'서버가 다시 바뀌어 테마를 저장하지 못했어요. 다시 시도해 주세요.',
        actions:actions.retry
      }));
      seenRevision = answer.currentRevision;
      // 이슈 644 3번: 띠는 쉬운 말로, 고친 개수를 함께 알린다. 주 단추는 하나(최신 기록 불러오기)이고
      // 덮어쓰기는 셸이 '자세히' 안에 넣는다 — 저장 규칙(개정 번호·충돌 판정)은 그대로다.
      return emit(status({phase:'conflict',detail:conflictDetail(),changes:editCount,
        actions:[{name:'pull',label:'최신 기록 불러오기'},{name:'force',label:'이 화면 것으로 덮어쓰기'}]}));
    }
    if (answer.status === 429) {
      // 서버가 받지 않은 기록은 대기를 시작하기 전에 현재 편집본으로 기기에 남긴다.
      const serialNow = serialize(getState());
      let keep = attempt;
      if (holdsUnanswered(serialNow)) keep = newAttempt(serialNow, getState());
      else if (!attempt || attempt.serial !== serialNow || attempt.expected !== revision)
        keep = attempt = newAttempt(serialNow, getState());
      const previous = readPendingDraft(activeSubject);
      draftBackupFailed = !savePendingDraft(keep, previous?.reason === 'hide' ? 'hide' : 'failed', draftGeneration, keep !== attempt ? attempt : null);
      return scheduleRateRetry(answer);
    }
     if (answer.status === 409 && answer.code === 'client_key_conflict') attempt = null;
     // #1056: 400·413은 다시 보내도 달라지지 않는다 — 서버가 준 문구와 백업 내려받기를 보여 준다.
     // 연결 문제(status 0)와 그 밖의 일시적 오류만 다시 시도로 안내한다.
     // #1870: 거부된 기록이 기기에 남았는지도 함께 알린다. 기기 보관 한도보다 큰 기록은
     // JSON을 다시 풀지 않고(큰 문서에서 화면이 멈추지 않게) 보관하지 못한 것으로 본다.
     if (answer.status === 400 || answer.status === 413) {
       const serialNow = serialize(getState());
       const kept = serialNow.length <= WORKSPACE_CACHE_MAX_BYTES &&
         savePendingDraft({serial:serialNow,expected:revision,key:makeClientKey()},'failed');
       draftBackupFailed = !kept;
       return emit(status({
         phase:'rejected', detail:answer.message || LABELS.rejected, actions:actions.backup,
         note: kept
           ? '쓰던 내용은 이 탭에 남겨 두었어요. 새로고침해도 이어서 저장할 수 있지만, 탭을 닫으면 사라져요.'
           : '쓰던 내용은 이 기기에도 보관하지 못했어요. 화면을 닫기 전에 백업을 내려받아 주세요.'
       }));
     }
     if (sendAgainAfterFailure(sent)) return pushNow();
     return emit(status({phase:answer.status === 0 ? 'offline' : 'rejected',
       detail:draftBackupFailed
         ? '서버 저장과 기기 보관 모두 실패했어요. 이 화면을 닫지 말고 백업해 주세요.'
         : '서버에 저장되지 않았어요. 이 화면을 닫기 전에 다시 시도해 주세요.',
       actions:draftBackupFailed ? [...actions.retry,...actions.backup] : actions.retry}));
  }

  async function flushPending() {
    if (closed || !owned || current.phase === 'conflict' || activeTrashCommand) return false;
    if (pendingPush) await pendingPush;
    else if (dirty && !inflight && current.phase !== 'throttled') await push();
    return !closed && owned && !dirty && !inflight && current.phase === 'synced';
  }

  async function runTrashCommand(kind, resolveEntry, selectionFor) {
    if (!(await flushPending())) return {ok:false,code:'trash_save_pending'};
    if (closed || !owned || dirty || inflight || current.phase !== 'synced' || typeof api.trashCommand !== 'function') {
      return {ok:false,code:'trash_unavailable'};
    }
    let entry = resolveEntry(getState());
    if (!entry) {
      // A duplicate acknowledgement can omit the original deletion document.
      await check({full:true});
      if (closed || !owned || dirty || inflight || current.phase !== 'synced') return {ok:false,code:'trash_unavailable'};
      entry = resolveEntry(getState());
    }
    if (!entry) return {ok:false,code:'trash_not_found'};
    const expectedRevision = revision, gen = generation;
    const previous = lastTrashAttempt;
    const clientKey = previous?.expectedRevision === expectedRevision && previous.kind === kind && previous.id === entry.id
      ? previous.clientKey : makeClientKey();
    lastTrashAttempt = {expectedRevision, kind, id:entry.id, clientKey};
    activeTrashCommand = inflight = true;
    emit(status({phase:'syncing'}));
    let result, read;
    try {
      result = await api.trashCommand({expectedRevision,clientKey,trashAction:{kind,id:entry.id}});
      if (result.ok) {
        if (result.state == null) {
          // A duplicate reply can confirm the commit without including its document.
          const latest = await api.get();
          if (!latest.ok || latest.revision < result.revision) throw new Error('missing_workspace');
          result = {...result,revision:latest.revision,state:latest.state,quarantined:latest.quarantined};
        }
        read = guardWorkspaceState(result.state);
        if (read.unreadable || !Number.isSafeInteger(result.revision) || result.revision < expectedRevision) throw new Error('invalid_workspace');
      }
    } catch { result = {ok:false,status:0,code:'network'}; }
    activeTrashCommand = inflight = false;
    if (gen !== generation) return {ok:false,code:'trash_unavailable'};
    if (result.ok) {
      revision = result.revision;
      const selection = selectionFor(read.state, entry);
      if (read.skipped.length || read.repaired.length || result.quarantined) onGuard({...read,quarantined:result.quarantined});
      const trashOnly = kind === 'purge' && serialize(withTrash(getState(), null)) === serialize(withTrash(read.state, null));
      replaceState(read.state, selection, trashOnly ? {trashOnly:true} : kind === 'restore' && entry.kind === 'moment' ? {trashMomentRestored:true} : undefined);
      const adopted = getState(), serial = serialize(adopted);
      setAck(serial, adopted);
      writeCachedWorkspace(cacheStorage, activeSubject, adopted, serial.length, serial);
      lastTrashAttempt = null;
      emit(status({phase:'synced',actions:actions.logout}));
      return {...result,selection};
    }
    if (result.status === 401) {
      owned = false; revision = null;
      clearCachedWorkspace(cacheStorage, activeSubject);
      forgetLoginSubject(cacheStorage);
      replaceState(EMPTY_STATE());
      emit(status({phase:'login',actions:actions.login}));
    } else {
      emit(status({phase:'synced',actions:actions.logout}));
      if (result.code === 'revision_conflict' || result.status === 404) await check({full:true});
    }
    return result;
  }

  // 숨김·닫힘 때의 마지막 저장(창 닫힘 유실 막음): 900ms 저장 대기 중에 창이 닫히면(탭 닫기·앱 전환·휴대폰 화면 꺼짐)
  // 아직 서버에 못 보낸 바뀜이 영영 사라진다 — 담은 직후 꼬리표 칩을 확정하고 곧장 창을 닫으면 칩은 '확정'으로 보였지만
  // 서버에는 꼬리표가 없었다(운영센터 의견 #35). 페이지가 숨거나 닫히는 순간 keepalive로 즉시 보낸다 — 같은 요청 키로
  // 같은 내용을 보내면 서버가 같은 요청으로 묶으니(되묻기 안전) 눌러 보내도 어긋나지 않고, 창이 살아 돌아오면 이 push가
  // 답을 받아 상태를 맞춘다. keepalive 몸통 한도(64KB)를 넘는 큰 기록이나 요청이 이미 나간 중이면
  // 보내지 않는 대신 미전송분을 기기 보관함에 동기로 적는다(#1045) — 다음 접속이 개정을 견줘 이어 보낸다.
  function flushOnHide() {
    if (closed || !owned || revision === null || !dirty) return false;
    const stateNow = getState();
    const serial = serialize(stateNow);
    if (reasking && attempt) {
      // #1966: 되묻는 중에 숨으면 기준 개정을 옮기지 않고 되물을 요청과 함께 보관만 한다(충돌 중 보관과 같은 규칙).
      const kept = attempt.serial === serial ? attempt : newAttempt(serial, stateNow, attempt.expected);
      draftBackupFailed = !savePendingDraft(kept, 'hide', draftGeneration, reasking);
      if (!draftBackupFailed) lastHideFailureGeneration = null;
      return false;
    }
    if (current.phase === 'conflict') {
      // #1914(30): 충돌 중에도 이 화면에서 고친 내용은 기기에 남긴다 — 띠가 "따로 보관해 둘게요"라고 알리는데
      // 숨김 보관을 건너뛰어, 탭이 숨었다 다시 열리면 고친 내용이 사라졌다. 보내지는 않는다(덮어쓸지는 사용자가 고른다).
      // 보관본의 개정은 충돌한 요청이 기준 삼았던 옛 개정 그대로 둔다. 지금 서버 개정을 적으면 다시 열 때
      // 충돌 없이 이어 보내져 다른 곳의 기록을 묻지 않고 덮어쓴다.
      if (!attempt) return false;
      const kept = attempt.serial === serial ? attempt : newAttempt(serial, stateNow, attempt.expected);
      draftBackupFailed = !savePendingDraft(kept, 'hide');
      if (!draftBackupFailed) lastHideFailureGeneration = null;
      return false;
    }
    if (!inflight && !attempt && lastAcknowledgedSerial !== null && serial === lastAcknowledgedSerial) {
      dirty = false; editCount = 0;
      clearAcknowledgedDraft(serial, draftGeneration);
      draftBackupFailed = false;
      return false;
    }
    // 답을 못 받은 앞 요청(#1914 29)은 버리지 않는다 — 보관본만 지금 본문으로 새 키를 달아 남긴다.
    // 아직 답을 기다리는 중인 요청도 마찬가지다. 여기서 새 요청으로 갈아 두면, 그 답이 끝내 오지 않았을 때
    // 무엇을 되물어야 하는지 잊는다.
    const unanswered = holdsUnanswered(serial) || (inflight && !!attempt && attempt.serial !== serial && attempt.expected === revision);
    if (!unanswered && (!attempt || attempt.serial !== serial || attempt.expected !== revision))
      attempt = newAttempt(serial, stateNow);
    const kept = unanswered ? newAttempt(serial, stateNow) : attempt;
    // 숨기기 전에 먼저 동기 보관한다. 작은 keepalive도 네트워크가 끊기면 도달하지 않는다.
    // #1966: 답을 못 받은 앞 요청도 함께 적는다 — 되묻기 전에 탭이 닫히면 다시 열 때 그것부터 되묻는다.
    const saved = savePendingDraft(kept, 'hide', draftGeneration, unanswered ? attempt : null);
    const previousFailure = draftBackupFailed;
    draftBackupFailed = !saved;
    if (saved) lastHideFailureGeneration = null;
    if (current.phase === 'throttled') {
      // 예약 재시도는 그대로 두고 보관 실패·백업 단추만 안내한다.
      if (!saved || previousFailure) showRateStatus();
      return false;
    }
    if (!saved && lastHideFailureGeneration !== draftGeneration) {
      // visibilitychange와 pagehide가 연속 와도 같은 편집의 보관 실패는 한 번만 알린다.
      lastHideFailureGeneration = draftGeneration;
      emit(status({phase:'rejected',
        detail:'기기에 기록을 보관하지 못했어요. 이 화면을 닫지 말고 백업해 주세요.',actions:actions.backup}));
    }
    // keepalive는 글자 수가 아니라 실제 요청 본문의 UTF-8 바이트로 판단한다.
    // 64KiB 한도에 헤더·부가 필드를 위한 여유를 둔다. 보유 저장은 델타 본문으로 잰다.
    // 크기는 실제로 먼저 나갈 요청으로 잰다(답을 못 받은 앞 요청이 있으면 push가 그것부터 되묻는다).
    const going = attempt, goingState = going.state ?? stateNow;
    let requestBody;
    if (!deltaUnusable && typeof api.patch === 'function' && lastAcknowledgedSerial !== null) {
      let delta = null;
      try { delta = deltaBetween(lastAcknowledgedSerial, lastAcknowledgedState, going.serial, goingState); } catch {}
      const hasDelta = !!delta && (delta.trees.upsert.length > 0 || delta.trees.remove.length > 0 || delta.treeOrder !== null || delta.prefs !== null);
      requestBody = hasDelta
        ? {expectedRevision:going.expected,clientKey:going.key,expectedSubject:activeSubject,trees:delta.trees,
            ...(delta.treeOrder !== null ? {treeOrder:delta.treeOrder} : {}), ...(delta.prefs !== null ? {prefs:delta.prefs} : {})}
        : {state:withTrash(goingState,null),expectedRevision:going.expected,clientKey:going.key,expectedSubject:activeSubject};
    } else {
      requestBody = {state:withTrash(goingState,null),expectedRevision:going.expected,clientKey:going.key,expectedSubject:activeSubject};
    }
    if (inflight || ('state' in requestBody && serialize(requestBody.state).length > 60000)) return false;
    const bytes = new TextEncoder().encode(JSON.stringify(requestBody)).byteLength;
    if (bytes > 60000) return false;
    void push({ keepalive: true });
    return true;
  }

  // 이슈 644 3번: 다른 곳에서 기록이 바뀌었는지 조용히 확인한다. 이 화면에서 고친 게 없을 때만 서버 기록을
  // 그대로 받아 온다(띠·확인 없음). 고친 게 있으면 아무것도 하지 않는다 — 충돌 판정은 저장(push) 때 그대로 한다.
  async function check({full = false} = {}) {
    if (closed || !owned || revision === null || dirty || inflight || current.phase === 'conflict') return current;
    const gen = generation;
    if (!full && !peekUnusable && typeof api.peekRevision === 'function') {
      const peek = await api.peekRevision();
      if (gen !== generation || dirty || inflight) return current;
      if (peek.ok && peek.summary === true && peek.revision === revision) return current;
      // #1914(50): 요약을 모르는 서버로 확인됐을 때만 이 세션에서 요약을 그만 묻는다. 연결이 잠깐 끊기거나 서버가
      // 잠깐 답하지 못한 실패(0·408·429·5xx)까지 그렇게 보면, 그 뒤로는 확인할 때마다 문서 전체를 받는다.
      const briefFailure = !peek.ok && (peek.status === 0 || peek.status === 408 || peek.status === 429 || peek.status >= 500);
      if (!(peek.ok && peek.summary === true) && !briefFailure) peekUnusable = true;
    }
    const result = await api.get();
    if (gen !== generation || dirty || inflight) return current;
    if (!result.ok || (result.revision === revision && (!full || JSON.stringify(result.state?.trash) === JSON.stringify(getState().trash)))) return current;
    // #2329: 늦게 도착한 확인 응답이 더 새 개정을 덮지 않는다 — 담기 저장이 먼저 끝난 뒤 옛 개정이 오면 표시본·세션 문서를 그대로 둔다.
    if (Number.isSafeInteger(result.revision) && Number.isSafeInteger(revision) && result.revision < revision) return current;
    revision = result.revision; seenRevision = null;
    adoptState(result.state, result.quarantined);
    { const adopted = getState(); setAck(serialize(adopted), adopted); }
    writeCachedWorkspace(cacheStorage, activeSubject, getState(), serialize(getState()).length);
    return emit(status({phase:'synced',actions:actions.logout}));
  }

  function markLocalSave() {
    if (closed) return current;
    if (!owned || revision === null) return emit(status({phase:'login',actions:actions.login}));
    if (current.phase === 'conflict') { dirty = true; editCount += 1; return emit(current); }
    if (!inflight && lastAcknowledgedSerial !== null &&
        serialize(getState()) === lastAcknowledgedSerial &&
        // #1914(29): 답을 못 받은 요청이 남아 있으면 서버가 그것을 저장했을 수 있다 — 같다고 단정하지 않고 되묻는 길로 보낸다.
        (!attempt || (current.phase === 'throttled' && attempt.uncertain !== true))) {
      // 마지막 서버 승인 본문으로 돌아왔으면 429 예약도 해제하고 새 PUT를 만들지 않는다.
      if (current.phase === 'throttled') resetRateRetry();
      attempt = null;
      dirty = false; editCount = 0; queued += 1;
      for (const pending of pendingSaveWaits) pending.abort();
      pendingSaveWaits.clear();
      clearAcknowledgedDraft(lastAcknowledgedSerial, draftGeneration);
      draftBackupFailed = false;
      return emit(status({phase:'synced',actions:actions.logout}));
    }
    if (current.phase === 'throttled') {
      dirty = true; editCount += 1; draftGeneration += 1;
      // 429 대기 중 고친 본문은 기존 세대 보호 규칙으로 즉시 보관한다. PUT는 예약 재시도만 보낸다.
      const serial = serialize(getState());
      let keep = attempt;
      if (holdsUnanswered(serial)) keep = newAttempt(serial, getState());
      else if (!attempt || attempt.serial !== serial || attempt.expected !== revision)
        keep = attempt = newAttempt(serial, getState());
      const previous = readPendingDraft(activeSubject);
      draftBackupFailed = !savePendingDraft(keep, previous?.reason === 'hide' ? 'hide' : 'failed', draftGeneration, keep !== attempt ? attempt : null);
      return showRateStatus();
    }
    dirty = true; editCount += 1; draftGeneration += 1; const gen = generation, ticket = ++queued;
    const pending = new AbortController();
    pendingSaveWaits.add(pending);
    emit(status({phase:'syncing'}));
    void (async () => {
      try {
        await delay(900, pending.signal);
        if (!closed && !pending.signal.aborted && gen === generation && ticket === queued && current.phase !== 'throttled') await push();
      } finally { pendingSaveWaits.delete(pending); }
    })();
    return current;
  }

  async function act(name) {
    if (closed) return current;
    if (activeTrashCommand) return current;
    // 미리보기 동안에는 로그아웃·로그인 말고는 아무것도 하지 않는다(받아 오기·덮어쓰기·다시 시도 모두 서버 확인 뒤에만 뜻이 있다).
    if (previewing && name !== 'logout' && name !== 'login') return current;
    if (name === 'login') {
      previewing = false;
      resetRateRetry();
      // A-18: 새 로그인은 지금 확인된 계정이 없다는 뜻 — 표식을 비우고 로그인 화면으로 보낸다.
      generation++;
      forgetLoginSubject(cacheStorage);
      navigate('/auth/login?next=/');
      return current;
    }
    if (name === 'check') return check();
    if (name === 'retry') {
      if (current.phase === 'throttled') resetRateRetry();
      return dirty ? push() : start();
    }
    if (name === 'pull') {
      resetRateRetry();
      const gen = generation, result = await api.get();
      if (gen !== generation) return current;
      if (!result.ok) return emit(status({phase:'offline',detail:'서버 기록을 불러오지 못했어요.',actions:actions.retry}));
      revision = result.revision; dirty = false; attempt = null; seenRevision = null; editCount = 0;
      clearPendingDraft();
      adoptState(result.state, result.quarantined);
      { const adopted = getState(); setAck(serialize(adopted), adopted); }
      writeCachedWorkspace(cacheStorage, activeSubject, getState(), serialize(getState()).length);
      return emit(status({phase:'synced',actions:actions.logout}));
    }
    if (name === 'force') {
      resetRateRetry();
      const gen = generation, result = await api.get();
      if (gen !== generation) return current;
      if (!result.ok) return emit(status({phase:'conflict',detail:'서버 기록을 다시 확인하지 못했어요.',actions:[{name:'force',label:'다시 확인'}]}));
      if (Number.isSafeInteger(seenRevision) && result.revision !== seenRevision) {
        seenRevision = result.revision;
        return emit(status({phase:'conflict',detail:'확인하는 동안 서버가 다시 바뀌었어요. 이 화면에서 고친 내용은 따로 보관해 둘게요.',changes:editCount,
          actions:[{name:'pull',label:'최신 기록 불러오기'},{name:'force',label:'이 화면 것으로 덮어쓰기'}]}));
      }
      revision = result.revision; attempt = null; editCount = 0;
      // #1914(28): 덮어쓰기는 방금 읽은 서버 기록을 기준으로 삼는다. 충돌 전의 옛 확인본과 견주면 이 화면에서 고친
      // 트리만 올라가 다른 곳에서 바뀐 트리가 서버에 남고(화면과 서버가 어긋난 채 '동기화됨'), 서버에서 이미 지워진
      // 트리를 또 지우라고 보내 404가 되풀이됐다. 기준을 세울 수 없으면 확인본을 비워 전체 저장으로 보낸다.
      { const base = overwriteBaseOf(result.state);
        if (base && JSON.stringify(base.trash) !== JSON.stringify(getState().trash)) {
          replaceState(withTrash(getState(),base),undefined,{trashOnly:true});
        }
        setAck(base && result.serverStateSerial !== null ? serialize(base) : null, base); }
      emit(status({phase:'rejected'}));
      return push();
    }
    if (name === 'logout') {
      resetRateRetry();
      if (dirty || inflight) return emit(status({phase:'rejected',detail:'저장되지 않은 변경이 있어요. 먼저 다시 저장해 주세요.',actions:actions.retry}));
      const gen = ++generation;
      previewing = false;
      const answer = await api.logout();
      if (gen !== generation) return current;
      if (!answer.ok) return emit(status({phase:'rejected',detail:'로그아웃하지 못했어요.',actions:actions.logout}));
      clearCachedWorkspace(cacheStorage, activeSubject);
      forgetLoginSubject(cacheStorage);
      forgetMemberChoices(cacheStorage);
      owned = false; revision = null; editCount = 0; replaceState(EMPTY_STATE()); navigate('#start');
      // 4.0의 act('logout')과 같은 알림 — 빠지면 셸이 로그인 상태로 남아 계정 동그라미가 지워지지 않는다.
      return emit(status({phase:'login',actions:actions.login}));
    }
    return current;
  }
  function dispose() {
    if (closed) return;
    closed = true;
    previewing = false;
    generation += 1;
    resetRateRetry();
    queued += 1;
    for (const pending of pendingSaveWaits) pending.abort();
    pendingSaveWaits.clear();
    owned = false;
    revision = null;
  }
  return {start, act, check, markLocalSave, flushPending, runTrashCommand, flushOnHide, dispose, status:() => current,
    subscribe:fn => {listener=fn}, snapshot:() => ({owned,revision,dirty,preview:previewing,...(activeTrashCommand ? {trashPending:true} : {})})};
}
