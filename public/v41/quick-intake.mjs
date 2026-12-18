// 빠른 담기 입구(붙여넣기·공유 시트)의 순수 계산 (2026-11-10; 2026-11-11 파라미터 3종 보완).
// 판정은 기존 빠른 추가 한 벌(./quick-add.mjs)을 재사용한다 — 새 판정 함수를 만들지 않는다.
// 화면 배선(붙여넣기 리스너·진입 소비·로그인 라운드트립)은 shell/quick-intake.mjs가 맡는다(docs/TESTING.md).
// 데이터 규칙(quickAdd·inbox)은 로컬1 계약을 쓴다 — 화면은 이름만 부른다.
import { parseQuickUrl } from './quick-add.mjs';
import { rangeFields } from './domain.mjs';
import { videoKey } from './same-stage.mjs';
import { fetchVideoTitle, fetchTiktokMetadata, tiktokSaveFields, fetchVimeoMetadata, vimeoSaveFields } from './video-title.mjs';

// share_target params 가 싣고 오는 쿼리 이름(매니페스트와 한 벌).
export const INTAKE_URL_PARAM = 'quickadd';
export const INTAKE_TEXT_PARAM = 'qtext';
export const INTAKE_TITLE_PARAM = 'qtitle';

// 주소 앞뒤 문구는 버리고, 이 길이를 넘는 주소는 담지 않는다(safeUrl 상한과 같다).
export const INTAKE_MAX_URL_LENGTH = 2048;
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/;

// #788 3단계: 받은 원문 값 자체를 막는 검사 — 너무 긴 값, 스크립트·꺾쇠·스크립트 주소 글자가 섞인 값.
// 여기서 걸리면 값 하나도 담지 않고 안내만 한다(주소만 골라 살리지 않는다).
export const INTAKE_MAX_VALUE_LENGTH = 4096;
const SCRIPT_PATTERN = /[<>\u0000-\u001f]|javascript:|vbscript:|data:/i;
export function intakeValueProblem(...values) {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    if (value.length > INTAKE_MAX_VALUE_LENGTH) return 'long';
    if (SCRIPT_PATTERN.test(value)) return 'script';
  }
  return '';
}

// 값들에서 첫 http(s) 주소만 뽑는다(앞뒤 문구·문장부호 제거). 상한 초과 주소는 건너뛴다.
export function firstHttpUrl(...values) {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    for (const raw of value.match(URL_PATTERN) ?? []) {
      const url = raw.replace(/[.,;:!?…]+$/, '');
      if (!url || url.length > INTAKE_MAX_URL_LENGTH) continue;
      try { if (['http:', 'https:'].includes(new URL(url).protocol)) return url; } catch { /* 다음 후보 */ }
    }
  }
  return '';
}

// url → text → title 순으로 첫 주소를 고른다.
export function resolveIntakeCandidate({ url = '', text = '', title = '' } = {}) {
  return firstHttpUrl(url, text, title);
}

// 저장 전 영상 제목 확보(#344 계약): 빠른 추가 창과 같은 fetchVideoTitle(서버 oEmbed 프록시)을 쓴다.
// 제목을 기다리는 시간에는 상한을 둔다 — 넘거나 실패하면 빈 값이라 저장은 주소만으로 계속된다(막지 않는다).
export const INTAKE_TITLE_WAIT_MS = 4000;

export async function resolveMediaMetadata(url, { describe, timeoutMs = INTAKE_TITLE_WAIT_MS, fetchImpl, attempts, retryMs, wait } = {}) {
  const parsed = parseQuickUrl(url, describe);
  // #791: 틱톡은 제목·번호·썸네일을 한 번에 받아 platform·videoId·영상 정보로 돌려준다. 짧은 주소(번호 없음)만 정식 주소로 바꿔 담는다.
  if (parsed.status === 'ok' && parsed.kind === 'tiktok') {
    let tiktokTimer = null;
    const tiktokTimedOut = new Promise((resolve) => { tiktokTimer = setTimeout(() => resolve(null), Math.max(0, timeoutMs)); });
    try {
      const fields = tiktokSaveFields(await Promise.race([fetchTiktokMetadata(parsed.value, fetchImpl), tiktokTimedOut]));
      if (parsed.videoId) delete fields.url;
      return fields;
    } finally {
      clearTimeout(tiktokTimer);
    }
  }
  // #791 2단계: 비메오도 같은 길로 받는다. 비공개면 vimeoBlocked를 딸려 돌려줘 부르는 쪽이 담지 않고 안내한다.
  if (parsed.status === 'ok' && parsed.kind === 'vimeo') {
    let vimeoTimer = null;
    const vimeoTimedOut = new Promise((resolve) => { vimeoTimer = setTimeout(() => resolve(null), Math.max(0, timeoutMs)); });
    try {
      const metadata = await Promise.race([fetchVimeoMetadata(parsed.value, fetchImpl), vimeoTimedOut]);
      if (metadata?.blocked) return { vimeoBlocked: true };
      return vimeoSaveFields(metadata);
    } finally {
      clearTimeout(vimeoTimer);
    }
  }
  if (parsed.status !== 'ok' || parsed.kind !== 'youtube' || !parsed.videoId) return {};
  let timer = null;
  const timedOut = new Promise((resolve) => { timer = setTimeout(() => resolve(''), Math.max(0, timeoutMs)); });
  try {
    const title = await Promise.race([fetchVideoTitle(parsed.videoId, fetchImpl, { attempts, retryMs, wait }), timedOut]);
    return title ? { mediaMetadata: { title } } : {};
  } finally {
    clearTimeout(timer);
  }
}

// 파라미터를 읽고 지운다 — 한 번만 통하는 값이라 부팅 때 한 번 읽고, 나머지는 그대로 둔다.
export function readIntakeParams(search) {
  const params = new URLSearchParams(String(search ?? ''));
  const found = [INTAKE_URL_PARAM, INTAKE_TEXT_PARAM, INTAKE_TITLE_PARAM].some((name) => params.has(name));
  if (!found) return { found: false, url: '', text: '', title: '', rest: params.toString() };
  const read = (name) => String(params.get(name) ?? '').trim();
  const url = read(INTAKE_URL_PARAM);
  const text = read(INTAKE_TEXT_PARAM);
  const title = read(INTAKE_TITLE_PARAM);
  params.delete(INTAKE_URL_PARAM);
  params.delete(INTAKE_TEXT_PARAM);
  params.delete(INTAKE_TITLE_PARAM);
  return { found, url, text, title, rest: params.toString() };
}

// 붙여넣기/공유로 들어온 글자를 기존 판정 한 벌로 분류한다.
export function classifyIntake(text, describe) {
  const parsed = parseQuickUrl(text, describe);
  return { status: parsed.status, url: parsed.status === 'ok' ? parsed.value : '' };
}

// 비교용 정규화 — 저장은 URL.href 규칙(safeUrl)이라 새 URL이 실패할 때만 원문을 쓴다.
export function canonicalUrl(value) {
  const text = String(value ?? '').trim();
  try { return new URL(text).href; } catch { return text; }
}

// #876: 같은 영상 판정(대표 결정 2026-11-18) — 같은 영상을 다시 담을 때 막지 말고 담기 전에 한 번 알려 준다.
// '같은 영상'은 유튜브 영상 id가 같은 것(youtube-id·same-stage 한 벌을 쓴다 — 주소 모양이 달라도 id가 같으면
// 같다: youtu.be·shorts·watch?v=). 유튜브가 아니면 주소가 같을 때만 같은 것으로 본다(기존 '같은 주소' 규칙 유지).
// '같은 장면'은 구간까지 같거나 둘 다 없을 때다 — 구간이 다르면 다른 장면이라 다시 담는다(규칙 2).
// 구간 비교는 저장될 값끼리 한다 — rangeFields 한 벌(domain.mjs)로 새 입력과 이미 담은 순간을 같은 모양으로
// 정규화한다. 저장값이 없으면 주소의 t=·start=에서 읽는다(#792 규칙 — 쉬운 추가는 구간 칸이 없어 주소에만
// 구간이 남는다). 빈 칸·주소 자동 채움 처리를 포함한 기존 규칙을 그대로 쓴다.
function rangeKeyOf(url, stored = {}) {
  const range = rangeFields({ startSeconds: stored?.startSeconds, endSeconds: stored?.endSeconds }, url);
  return JSON.stringify([range.startSeconds ?? null, range.endSeconds ?? null]);
}
export function isSameVideoMoment(moment, url) {
  if (!moment?.url || !url) return false;
  const a = videoKey(moment.url);
  const b = videoKey(url);
  if (a && b) return a === b && rangeKeyOf(moment.url, moment) === rangeKeyOf(url);
  return canonicalUrl(moment.url) === canonicalUrl(url);
}

// 규칙 1: 같은 트리 안의 같은 영상·같은 장면 순간을 찾는다. 없으면 null.
export function findSameVideoInTree(tree, url) {
  if (!tree || !Array.isArray(tree.moments)) return null;
  return tree.moments.find(moment => isSameVideoMoment(moment, url)) || null;
}

// #1439: 같은 순간 판정(순간 정리의 '이미 있음'·쉬운 추가 한 벌). 위 #876 규칙(같은 영상 id + 같은 구간,
// 영상이 아니면 같은 주소 — 올린 사진은 파일 주소가 같으면 같은 사진)을 순간끼리 비교하도록 넓히고,
// 복사 원본(copiedFrom)이 같으면 내용을 고쳤어도 같은 순간으로 본다. 시작 초가 다르면 다른 순간이다.
export function momentOrigin(moment) {
  return String(moment?.copiedFrom || moment?.id || '');
}
export function isSameMoment(a, b) {
  if (!a || !b) return false;
  const originA = momentOrigin(a);
  if (originA && originA === momentOrigin(b)) return true;
  if (!a.url || !b.url) return false;
  const keyA = videoKey(a.url);
  const keyB = videoKey(b.url);
  if (keyA && keyB) return keyA === keyB && rangeKeyOf(a.url, a) === rangeKeyOf(b.url, b);
  return canonicalUrl(a.url) === canonicalUrl(b.url);
}

// 고른 순간들이 대상 트리마다 이미 있는지: [{ treeId, momentIds: [이미 있는 고른 순간 id…] }] (없는 트리는 뺀다).
export function duplicatesByTree(trees, moments, targetIds) {
  const list = Array.isArray(trees) ? trees : [];
  const picked = Array.isArray(moments) ? moments.filter(Boolean) : [];
  const out = [];
  for (const treeId of Array.isArray(targetIds) ? targetIds : []) {
    const tree = list.find(t => t && t.id === treeId);
    if (!tree || !Array.isArray(tree.moments)) continue;
    const momentIds = picked.filter(moment => tree.moments.some(existing => isSameMoment(existing, moment))).map(moment => moment.id);
    if (momentIds.length) out.push({ treeId, momentIds });
  }
  return out;
}

// 알림 문구의 이름: 영상·사진·순간. 판정은 위 규칙과 같은 주소 모양만 본다.
export function sameMomentNoun(moment) {
  const url = String(moment?.url || '');
  if (!url) return '순간';
  if (videoKey(url) || /vimeo\.com\//i.test(url) || /\.(?:mp4|webm)(?:[?#]|$)/i.test(url)) return '영상';
  if (/\.(?:png|jpe?g|gif|webp)(?:[?#]|$)/i.test(url)) return '사진';
  return '순간';
}

// 규칙 3: 다른 트리에 같은 영상이 있는 트리들 — 막지 않고 담은 뒤 한 줄 알린다. 구간은 보지 않는다.
export function treesWithSameVideo(trees, { excludeTreeId = '', url = '' } = {}) {
  const target = String(url || '');
  if (!target) return [];
  return (Array.isArray(trees) ? trees : []).filter(tree =>
    tree && tree.id !== excludeTreeId && Array.isArray(tree.moments)
    && tree.moments.some(moment => {
      const a = videoKey(moment?.url);
      const b = videoKey(target);
      if (a && b) return a === b;
      return !!moment?.url && canonicalUrl(moment.url) === canonicalUrl(target);
    }));
}
export const INTAKE_LOGIN_RETRY_TEXT = '로그인한 뒤 다시 공유해 주세요.';   // 두 번째 로그아웃 안내 — 로그인 고리를 끊는 자리(문구 계약, #342 후속).

// 세션 상태에 따른 한 걸음 판정(#342 후속: 공유 진입 로그인 고리 차단).
// session = {source, owned, phase} — 셸의 기록 출처, 서버 기록을 읽은 내 계정인지, 동기화 단계(phase).
// attempt = {attempted} — 보관한 같은 주소로 이미 로그인을 시작했는지.
// 세션이 확정되기 전(checking·offline 등)에는 '기다림'이라 아무것도 하지 않는다 — 이 한 줄이 고리를 끊는다.
export const INTAKE_STEP_WAIT = 'wait';       // 아직 모름: 담지도, 로그인으로 보내지도 않는다
export const INTAKE_STEP_SAVE = 'save';       // 서버 기록 load 완료(source==='server' && owned): 담는다
export const INTAKE_STEP_LOGIN = 'login';     // 로그인 필요가 확정: 한 번만 로그인으로 보낸다
export const INTAKE_STEP_NOTICE = 'notice';   // 이미 한 번 보냈다: 다시 보내지 않고 안내로 멈춘다
export const INTAKE_STEP_SKIP = 'skip';       // 공유 감상 화면: 담지 않는다

export function intakeStep(session = {}, attempt = {}) {
  const source = String(session?.source ?? '');
  const phase = String(session?.phase ?? '');
  if (source === 'share') return INTAKE_STEP_SKIP;
  if (source === 'server' && session?.owned === true) return INTAKE_STEP_SAVE;
  if (source === 'server' && phase === 'login') return attempt?.attempted === true ? INTAKE_STEP_NOTICE : INTAKE_STEP_LOGIN;
  return INTAKE_STEP_WAIT;
}

const PENDING_KEY = 'lovetree.v41.pending-share';
const LOGIN_ATTEMPT_KEY = 'lovetree.v41.pending-share-login';

function defaultPendingStorage() {
  try { return globalThis.sessionStorage || null; } catch { return null; }   // 저장소를 못 읽는 환경(프라이버시 모드 등)
}

// 로그인 라운드트립 동안 주소 하나를 맡는 탭 단위 보관소 — 쓰면 지우고, 남기지 않는다.
// sessionStorage를 못 쓰면 조용히 아무것도 않는다(막지 않는다).
export function createPendingSlot(storage = defaultPendingStorage()) {
  const read = () => { try { const raw = storage?.getItem(PENDING_KEY); return raw ? { url: String(raw) } : null; } catch { return null; } };
  const write = (url) => { try { storage?.setItem(PENDING_KEY, String(url)); } catch { /* 보관 못 해도 로그인 흐름은 간다 */ } };
  const clear = () => { try { storage?.removeItem(PENDING_KEY); } catch { /* 지울 수 없으면 세션 수명에 맡긴다 */ } };
  // #788: 주소 없는 공유 — 빈 값 하나를 맡겨 세션 확정 뒤 빈 창과 안내를 연다.
  const writeShareNotFound = () => { try { storage?.setItem(PENDING_KEY, ''); } catch { /* 보관 못 해도 흐름은 간다 */ } };
  const readShareNotFound = () => { try { return storage?.getItem(PENDING_KEY) === ''; } catch { return false; } };
  return { read, write, clear, writeShareNotFound, readShareNotFound };
}

// 이 주소로 이미 로그인을 시작했는지 — 같은 값이면 로그인 화면으로 두 번 보내지 않는다(고리 차단, #342 후속).
export function loginAttempted(markedUrl, url) {
  const marked = canonicalUrl(markedUrl);
  return !!marked && marked === canonicalUrl(url);
}

// 로그인 시도 표시 보관소 — 보관한 주소와 같은 수명(탭 단위)을 쓴다. 저장소가 막히면 조용히 아무것도 않는다.
export function createLoginAttemptSlot(storage = defaultPendingStorage()) {
  const read = () => { try { return String(storage?.getItem(LOGIN_ATTEMPT_KEY) ?? ''); } catch { return ''; } };
  const mark = (url) => { try { storage?.setItem(LOGIN_ATTEMPT_KEY, String(url)); } catch { /* 표시 못 해도 담기 흐름은 간다 */ } };
  const clear = () => { try { storage?.removeItem(LOGIN_ATTEMPT_KEY); } catch { /* 표시 지우기 실패는 세션 수명에 맡긴다 */ } };
  return { read, mark, clear };
}
