// #400 2번: 마지막으로 받은 내 기록을 계정별로 localStorage에 저장해 다음 접속에 서버 응답 전 먼저 그린다.
// 서버본이 항상 이긴다(읽기는 시작 화면용일 뿐). 저장본을 보는 동안 편집은 셸의 checking 단계가 잠근다.
// 로그아웃하면 지운다(공용 컴퓨터). 1MB가 넘으면 저장하지 않는다. 읽기·쓰기는 전부 try/catch.
// A-18: 서버가 계정을 확인한 뒤 로그인 표식을 남긴다. 저장본을 먼저 그릴 때는 표식의 계정과
// 저장본 계정이 같을 때만 그린다 — 다르거나 모르면 그리지 않고 서버 응답을 기다린다.
import { validateState } from './domain.mjs';
import { guardWorkspaceState } from './workspace-guard.mjs';

const KEY_PREFIX = 'lovetree.v41.workspace-cache:';
const LAST_KEY = 'lovetree.v41.workspace-cache:last';
const LOGIN_KEY = 'lovetree.v41.login-subject';
// 이 기기(localStorage)에 보관하는 기록의 한도. 넘으면 보관하지 않고 서버 응답을 기다린다.
export const WORKSPACE_CACHE_MAX_BYTES = 1024 * 1024;
const MAX_BYTES = WORKSPACE_CACHE_MAX_BYTES;
const subjectValid = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);

// #2001: 저장본이 있는지만 본다(문서를 풀지 않는다). 없으면 계정 확인 요청도 보내지 않는다.
export function hasCachedWorkspace(storage, subject = null) {
  if (!storage || !subjectValid(subject)) return false;
  try { return !!storage.getItem(KEY_PREFIX + subject); } catch { return false; }
}

// #2001: 계정 확인 요청(GET /api/subject)의 답을 저장본 쪽에서 쓰는 네 갈래로 가른다.
//   same    — 지금 세션이 표식의 계정이다. 저장본을 바로 그린다.
//   other   — 지금 세션이 다른 계정이다. 저장본을 그리지 않는다. 저장본과 서버에 못 보낸 기록은 그 계정 몫으로 그대로 둔다.
//   out     — 로그인이 풀려 있다(401). 저장본을 그리지 않는다.
//   unknown — 확인하지 못했다(끊김·시간 초과·서버 오류·계정 식별자가 없는 답). 확인할 길이 없으므로 지금처럼 표식 계정의 저장본을 그린다.
export function classifySubject(answer, marker) {
  if (answer?.ok === true && subjectValid(answer.subject)) return answer.subject === marker ? 'same' : 'other';
  if (answer?.status === 401) return 'out';
  return 'unknown';
}

export function readCachedWorkspace(storage, subject = null) {
  if (!storage) return null;
  // A-18: 로그인 표식의 계정을 알고 그 계정의 저장본일 때만 읽는다. 표식을 모르면 읽지 않는다.
  if (!subjectValid(subject)) return null;
  try {
    const raw = storage.getItem(KEY_PREFIX + subject);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (entry?.version !== 1 || entry.subject !== subject) throw new Error('invalid_cache_entry');
    // #986: 옛 저장본에는 어긋난 트리가 섞여 있을 수 있다. 저장본 통째를 버리지 않고
    // 어긋난 트리만 빼서 읽는다(안내는 서버 응답의 quarantined 개수가 알려 준다).
    // 뼈대 자체가 어긋난 저장본은 여전히 깨진 저장본이다 — 지운다.
    let state;
    try { state = validateState(entry.state); }
    catch {
      const guarded = guardWorkspaceState(entry.state);
      if (guarded.unreadable) throw new Error('invalid_cache_entry');
      state = guarded.state;
    }
    return { subject, state };
  } catch {
    // 깨진 저장본은 남기지 않는다(다음 접속에 다시 실패하지 않게).
    try { storage.removeItem(KEY_PREFIX + subject); } catch { /* 저장소 접근 불가 */ }
    return null;
  }
}

// knownChars: 호출한 쪽이 이미 아는 본문 글자 수(상태를 문자열로 만든 길이). 글자 수만으로 한도를 넘으면 큰 기록을 다시
// 문자열로 만들고 바이트로 세지 않고 곧바로 '너무 큼'으로 처리한다(UTF-8 바이트 수는 글자 수 이상이다).
// knownStateJson: 호출한 쪽이 이미 만들어 둔 상태의 JSON 글자(JSON.stringify(state)와 같은 것). 주면 상태를 다시
// 문자열로 만들지 않는다 — 저장이 성공할 때마다 적으므로(#1914) 문서 전체를 한 번 더 만드는 일을 피한다.
export function writeCachedWorkspace(storage, subject, state, knownChars = null, knownStateJson = null) {
  if (!storage || !subjectValid(subject)) return false;
  const tooLong = Number.isSafeInteger(knownChars) && knownChars > MAX_BYTES;
  const json = tooLong ? ''
    : typeof knownStateJson === 'string' && knownStateJson
      ? '{"version":1,"subject":' + JSON.stringify(subject) + ',"state":' + knownStateJson + '}'
      : JSON.stringify({ version: 1, subject, state });
  try {
    if (tooLong || new TextEncoder().encode(json).length > MAX_BYTES) {
      // 너무 크면 저장하지 않는다. 옛 저장본이 남으면 계정 표시가 어긋나므로 함께 지운다.
      storage.removeItem(KEY_PREFIX + subject);
      storage.setItem(LAST_KEY, subject);
      return false;
    }
    storage.setItem(KEY_PREFIX + subject, json);
    storage.setItem(LAST_KEY, subject);
    return true;
  } catch {
    try { storage.removeItem(KEY_PREFIX + subject); } catch { /* 저장소 접근 불가 */ }
    return false;
  }
}

export function clearCachedWorkspace(storage, subject = null) {
  if (!storage) return;
  try {
    const target = subjectValid(subject) ? subject : storage.getItem(LAST_KEY);
    if (!subjectValid(target)) return;
    storage.removeItem(KEY_PREFIX + target);
    if (storage.getItem(LAST_KEY) === target) storage.removeItem(LAST_KEY);
  } catch { /* 저장소 접근 불가 */ }
}

// 로그인 표식: 서버가 계정을 확인해 준 뒤에만 남긴다. 로그아웃·인증 만료 때 함께 비운다.
export function readLoginSubject(storage) {
  if (!storage) return null;
  try {
    const subject = storage.getItem(LOGIN_KEY);
    return subjectValid(subject) ? subject : null;
  } catch { return null; }
}

export function rememberLoginSubject(storage, subject) {
  if (!storage || !subjectValid(subject)) return false;
  try { storage.setItem(LOGIN_KEY, subject); return true; } catch { return false; }
}

export function forgetLoginSubject(storage) {
  if (!storage) return;
  try { storage.removeItem(LOGIN_KEY); } catch { /* 저장소 접근 불가 */ }
}

// 로그아웃하면 그 회원이 이 기기에 적어 둔 선택도 비운다: 관심 아티스트, 마지막으로 고른 아티스트, 쉬운 추가의 '늘 열릴 트리',
// 순간에서 마지막으로 고른 보기 범위, 마지막으로 담은 자리(담을 때 보던 트리와 예전 이름까지).
// 5 · 5.1 의 나가기도 같은 목록을 비운다(/v51/keep.js).
export const MEMBER_CHOICE_KEYS = Object.freeze(['lt41.myArtists', 'lt41.momentArtist', 'lt41.quickAddTarget', 'lt41.quickAddTreeId',
  'lt41.momentScope', 'lt41.lastAddPlace', 'lt41.lastAddPlaceOrigin', 'lt41.detailedAddTreeId']);
export function forgetMemberChoices(storage) {
  if (!storage) return;
  for (const key of MEMBER_CHOICE_KEYS) try { storage.removeItem(key); } catch { /* 저장소 접근 불가 */ }
}