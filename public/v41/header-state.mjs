// 4.1 상단 메뉴 배치(대표 결정 2026-11-07)의 표시 규칙만 담는 순수 모듈.
// DOM·인증·저장을 건드리지 않는다. 셸(shell.mjs)과 첫 화면(v41/home.js)이 같은 규칙을 쓰고,
// 시험은 이 함수들만 호출한다.
// #790: 화면 문구는 ko 사전(public/v41/i18n/ko.mjs)에서 온다. ko가 기본이라 한국어 화면은 그대로다.

import './theme-registry.js';
import {t} from './i18n/index.mjs';

const themeRegistry = () => globalThis.LT41_THEME_REGISTRY;
export const THEMES = themeRegistry().themes;
export const DEFAULT_THEME = themeRegistry().defaultTheme.id;
export function themeDefinition(value) { return themeRegistry().find(value); }
export function themeTone(value) { return themeRegistry().tone(value); }

const clean = value => (typeof value === 'string' ? value.trim() : '');

// '으로/로' 조사 선택. 한글은 받침, 라틴 문자는 흔한 발음(모음 끝)만 구분한다.
// 로그인 라벨은 이메일 또는 '내 계정'이라 이 정도면 충분하다. 조사 글자는 ko 사전의 grammar.* 에 있다.
function roParticle(value) {
  const last = Array.from(clean(value)).pop() || '';
  const code = last.codePointAt(0) || 0;
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 0 ? t('grammar.ro') : t('grammar.euro');
  return /[aeiouyAEIOUY]$/.test(last) ? t('grammar.ro') : t('grammar.euro');
}

// 로그인 상태의 계정 표시: 글자 알약 대신 첫 글자 동그라미.
// 동그라미 글자는 표시 이름 → 이메일 첫 글자 순서로 고르고(#368), subject(usr_…) 첫 글자는 쓰지 않는다.
// 이메일 표시 규칙(#1435): 계정 메뉴에는 앞부분만 짧게 보여 주고, 전체 주소는 이름표·제목과
// 화면 읽기 프로그램에만 전달한다. 긴 아이디가 한 줄을 넘지 않게 하는 것이 목적이다.
// 로그아웃 상태는 기존 "로그인" 알약을 그대로 쓴다(모양이 확실히 달라야 한다).
// #2542: 머리 이름은 판 폭만큼 보인다 — 아주 긴 이름만 메뉴 CSS의 말줄임으로 끝을 줄인다(첫 네 글자에서 자르지 않는다).
function shortAccountLabel(address, name) {
  const shown = clean(name);
  if (shown) return shown;
  if (!address || address === t('common.myAccount')) return t('common.myAccount');
  return address;
}
export function accountPresentation({ owned = false, email = '', name = '' } = {}) {
  if (!owned) return { mode: 'login', label: t('common.login'), initial: '', ariaLabel: null, title: t('common.login') };
  const address = clean(email);
  // 이름·이메일이 아직 없으면(공통 로그인이 이메일을 주기 전) 점 대신 초기 글자를 보여 준다.
  const letter = firstLetter(clean(name) || address);
  const initial = letter === '·' ? t('header.emptyInitial') : letter;
  const who = address || t('common.myAccount');
  return {
    mode: 'avatar',
    label: shortAccountLabel(who, name),
    initial,
    ariaLabel: t('header.accountMenuAria', { who, particle: roParticle(who) }),
    title: who
  };
}

// 이메일 앞부분의 첫 글자. 한글·영문 모두 한 글자로 줄인다.
export function firstLetter(value) {
  const text = clean(value);
  const match = text.match(/[0-9A-Za-z가-힣]/);
  return match ? match[0].toUpperCase() : '·';
}

// 트리 선택 버튼 문구: 트리가 열려 있으면 그 이름, 없으면 "트리 고르기".
export function treePickerLabel(treeTitle) {
  const title = clean(treeTitle);
  return title || t('header.treePicker');
}

// 트리 선택 버튼의 전체 글자(스크린리더·안내용). 로그인 상태에서 "트리: <이름>"이다.
// 로그아웃이면 예시 트리가 열려 있어도 "트리 고르기"다(내 트리가 아니다).
// 브라우저에만 남은 미저장 기록이 있으면 "저장 안 된 기록"으로 구분해 보여 준다.
export function treePickerText({ owned = false, treeTitle = '', pendingDraft = false, treeCount = 1 } = {}) {
  if (!owned) return pendingDraft ? t('header.unsavedDraft') : t('header.treePicker');
  if (!pendingDraft && Number(treeCount) === 0) return t('header.treeNone');
  const title = clean(treeTitle);
  return title ? t('header.treePrefix', { title }) : t('header.treePicker');
}

// 단추 안에 보이는 글자 — 접두('트리:'/'Tree:')는 단추 밖 고정 글자이므로 이름만 남긴다(#1090).
export function treePickerVisible(options = {}) {
  const text = treePickerText(options);
  const prefix = t('header.treePrefix', { title: '' });
  return text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

// 스크린리더가 읽는 이름 — 밖의 '트리'와 단추의 동작을 함께 적는다.
export function treePickerAriaLabel(options = {}) {
  return t('header.treePickerAria', { text: treePickerText(options) });
}

// #1231 + #1236: 서재·책·보드·지도 화면 이동은 계정 권한과 무관한 탐색이다.
// 로그아웃·확인 중·오프라인에도 유지하고, 방문자는 같은 책·보드·지도 탭을 쓴다.
export function treeViewsVisible({ owned = false, phase = '', publicReading = false } = {}) {
  return true;
}

// #213(2026-11-08)의 권한별 메뉴 숨김은 트리 선택·순간 추가·공유에 적용한다.
// 대표 결정(2026-11-23): 서재·책·보드·지도 탭은 로그인·로그아웃·트리 0개 모두 표시한다.
// 공유 읽기는 개인 화면 탐색이 아니므로 별도 예외다.
export function headerState({ owned = false, treeCount = 0, publicReading = false } = {}) {
  if (publicReading) return 'share';
  if (!owned) return 'out';
  return Number(treeCount) > 0 ? 'in-trees' : 'in-empty';
}

const HEADER_PARTS = Object.freeze({
  out: { account: 'login', browse: true, treePicker: false, treeViews: true, write: false, share: false },
  'in-empty': { account: 'avatar', browse: true, treePicker: true, treeViews: true, write: true, share: false },
  'in-trees': { account: 'avatar', browse: true, treePicker: true, treeViews: true, write: true, share: true },
  share: { account: 'login', browse: true, treePicker: false, treeViews: true, write: false, share: false }
});

export function headerParts(state) {
  const key = Object.prototype.hasOwnProperty.call(HEADER_PARTS, state) ? state : 'out';
  return { ...HEADER_PARTS[key], state: key };
}

export function headerPartsFor(input = {}) {
  return headerParts(headerState(input));
}

// 첫 트리를 만든 직후 한 번만 보여 주는 말풍선(#213 3번).
// 닫으면 저장소에 남겨 다시 보여 주지 않는다. 저장소가 막히면 그냥 다시 보여 준다.
// #619-5: '알겠어요'를 누르지 않은 상태라면 트리 26개짜리 계정에서도 보드를 열 때마다 안내가
// 다시 뜬다. 조건을 '계정 트리가 정확히 1개고 그 트리의 순간이 1개 이하'로 좁혀, 그밖의
// 계정은 띄우지 않는다. '봤음'은 localStorage 에 남긴다(서버 저장 경로는 없다).
export const TIPS_KEY = 'lt41.tips.firstTree';
// #571(#549-2 대표 결정 '나'): 첫 항목을 '트리 이름은 지금 바꿀 수 있어요'로 바꾸고 안내에
// [이름 바꾸기] 단추를 둔다 — 자동 이름('모아둔 순간')이 마음에 안 들면 만든 직후 바로 바꾸게.
// '여기서 순간을 더 남겨요' 항목은 그림(549-mock-na-390.png)에서 뺐다 — ＋ 순간 추가는 머리에 늘 보인다.
export const FIRST_TREE_TIPS = Object.freeze([
  { id: 'rename', anchor: 'tree-manager', title: t('header.tipRenameTitle'), body: t('header.tipRenameBody') },
  { id: 'views', anchor: 'tree-views', title: t('header.tipViewsTitle'), body: t('header.tipViewsBody') }
]);

export function readTipsSeen(storage) {
  try {
    return storage?.getItem(TIPS_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeTipsSeen(storage) {
  try {
    storage?.setItem(TIPS_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

// #457 2번: 예시 둘러보기·공유(읽기 전용)는 source가 'server'가 아니다 — pauseMember()가 로그인한
// member 참조를 그대로 두고 dispose만 해서(owned가 예시 모드에서도 true로 남는다), model.trees가
// 예시 트리로 바뀌어도 "내 첫 트리"로 잘못 보지 않게 source로 한 번 더 막는다.
// #619-5: '첫 트리를 막 만든 직후'만 — 트리 1개 & 순간 1개일 때 띄운다.
// 순간 0개 트리도 정식 기록이므로 첫 트리 안내를 덧씌우지 않는다.
export function tipsWanted({ owned = false, treeCount = 0, seen = false, source = 'server', momentCount = 0 } = {}) {
  return source === 'server' && !!owned && Number(treeCount) === 1 && Number(momentCount) === 1 && !seen;
}

// 이슈 644 3번: 머리줄의 '저장 안 됨' 표시를 누르면 같은 설명을 연다. 저장 실패 떠는 이미 떠 있으므로
// 띠가 숨어 있는 동안(저장 중)에만 이 문구를 쓴다.
export function unsavedNoticeText(phase = '') {
  return phase === 'syncing'
    ? t('header.unsavedSyncing')
    : phase === 'throttled'
      ? t('header.unsavedThrottled')
      : t('header.unsavedFailed');
}

// 헤더 주 버튼(#write-menu) 문구. 첫 화면 가운데 첫 버튼과 어긋나지 않게 같은 규칙을 쓴다.
// 이슈 644 3번: '미저장 기록'은 '저장 안 됨'으로 부른다 — 누르면 같은 설명을 연다.
export function writeMenuLabel({ owned = false, dirty = false, reading = false, hasTree = false } = {}) {
  if (!owned) return t('header.writeStart');
  if (dirty) return t('header.unsavedShort');
  if (!hasTree) return t('header.writeNewTree');
  if (reading) return t('header.writeAddMoment');
  return t('header.writeAddMoment');
}

// #942: 내 순간 0개와 기록이 있는 사람의 첫 화면을 구분한다.
export function homeCenterState({ member = 'out', treeCount = 0, momentCount = treeCount } = {}) {
  const signedIn = member === 'in';
  const hasMoments = signedIn && Number(momentCount) > 0;
  const labels = hasMoments
    ? [['moments', t('header.homeMoments')], ['community', t('header.homeBrowse')], ['trees', t('header.homeShelf')]]
    : [['start', t('header.homeFirstMoment')], ['community', t('header.homeBrowse')], ['guide', t('header.homeGuide')]];
  return {
    state: !signedIn ? 'out' : hasMoments ? 'in-trees' : 'in-empty',
    buttons: labels.map(([key,label],i)=>({key,label,emphasis:!hasMoments&&i===0,disabled:false}))
  };
}

// 로그아웃 상태의 첫 버튼은 로그인/가입으로 가고, 돌아올 곳은 4.1 첫 화면이다.
export const HOME_LOGIN_NEXT = '/v41/';

// 4.1 첫 화면 테마 A/B(대표 지시 2026-11-07). A=밤(지금 운영), B=정원.
// 셸과 첫 화면이 같은 키·같은 규칙을 쓰고, 시험은 이 함수들만 호출한다. 저장소는 인자로 받는다.
export const THEME_KEY = 'lt41.theme';

// #368 2차: 페이지 넘김 — '종이처럼'은 기억책 종이 넘김(#411), '부드럽게'는 움직임 줄이기와 같은 0.35초 교차 페이드.
// 기기에 저장한다(localStorage). 기본은 종이처럼이고, 시스템 움직임 줄이기가 켜져 있으면 기억책이 고른 값과
// 상관없이 부드럽게로 읽는다(기억책 쪽 판정). 저장소는 인자로 받는다(테마와 같은 규칙).
export const PAGE_TURN_KEY = 'lt41.pageTurn';
export const PAGE_TURNS = ['paper', 'smooth'];
export const DEFAULT_PAGE_TURN = 'paper';

export function normalizePageTurn(value) {
  return PAGE_TURNS.includes(value) ? value : DEFAULT_PAGE_TURN;
}

export function readPageTurn(storage) {
  try {
    return normalizePageTurn(storage?.getItem(PAGE_TURN_KEY));
  } catch {
    return DEFAULT_PAGE_TURN;
  }
}

export function writePageTurn(storage, value) {
  const next = normalizePageTurn(value);
  try {
    storage?.setItem(PAGE_TURN_KEY, next);
  } catch {}
  return next;
}

export function normalizeTheme(value) {
  return themeRegistry().normalize(value);
}

// 저장값을 읽는다. 저장소가 없거나 접근이 막히면 A로 본다.
export function readTheme(storage) {
  try {
    return normalizeTheme(storage?.getItem(THEME_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

// 저장에 성공하면 그 값을, 실패하면 A를 돌려준다(실패하면 A 규칙).
export function writeTheme(storage, theme) {
  const next = normalizeTheme(theme);
  try {
    storage?.setItem(THEME_KEY, next);
  } catch {
    return DEFAULT_THEME;
  }
  return next;
}

function followingTheme(theme) {
  const current = normalizeTheme(theme);
  const index = THEMES.findIndex(entry => entry.id === current);
  return THEMES[(index + 1) % THEMES.length];
}

export function nextTheme(theme) {
  return followingTheme(theme).id;
}

// 테마 이름은 사전에서 읽는다(등록부 글자는 한국어 기본값으로 남는다).
const THEME_NAME_KEYS = { night: 'header.themeNight', garden: 'header.themeGarden' };
export function themeNameLabel(theme) {
  const entry = themeDefinition(normalizeTheme(typeof theme === 'string' ? theme : theme?.id)) || THEMES[0];
  const key = THEME_NAME_KEYS[entry.id];
  const text = key ? t(key) : '';
  return text && text !== key ? text : entry.label;
}

// 버튼 글자는 지금이 아니라 '누르면 갈 곳'을 쓴다.
export function themeButtonLabel(theme) {
  return themeNameLabel(followingTheme(theme));
}

export function themeButtonAriaLabel(theme) {
  return t('header.themeSwitchAria', { label: themeNameLabel(followingTheme(theme)) });
}

// 머리줄 원형 단추는 '누르면 갈 곳'을 그림으로 보여 준다(밤이면 ☀, 정원이면 ☾).
export function themeIconGlyph(theme) {
  return followingTheme(theme).icon;
}

export function themePressed(theme) {
  return normalizeTheme(theme) !== DEFAULT_THEME;
}

// #1094: 책/목록 보기 선택. 머리줄 전환 묶음(.view-toggle)과 설정 창이 같은 값·같은 키를 쓴다.
// 다음 이슈(#1093)의 선반/회전 전환도 같은 묶음 모양(두 칸 중 하나 고르기)을 쓴다 — 값·키만 다르다.
// 저장 루트는 날짜 표기·제목 보기와 같다: 계정 설정(state.prefs.bookDisplay) + 기기 미러(아래 키).
export const BOOK_DISPLAY_KEY = 'lt41.bookDisplay';
export const BOOK_DISPLAY_BOOK = 'book';
export const BOOK_DISPLAY_LIST = 'list';
export const BOOK_DISPLAYS = [BOOK_DISPLAY_BOOK, BOOK_DISPLAY_LIST];
export const DEFAULT_BOOK_DISPLAY = BOOK_DISPLAY_BOOK;

export function normalizeBookDisplay(value) {
  return BOOK_DISPLAYS.includes(value) ? value : DEFAULT_BOOK_DISPLAY;
}

// 기기 미러를 읽는다. 저장소가 없거나 접근이 막히면 기본(책)으로 본다.
export function readBookDisplay(storage) {
  try {
    return normalizeBookDisplay(storage?.getItem(BOOK_DISPLAY_KEY));
  } catch {
    return DEFAULT_BOOK_DISPLAY;
  }
}

// 기기 미러에 쓴다. 저장에 성공하면 그 값을, 실패하면 기본을 돌려준다.
export function writeBookDisplay(storage, value) {
  const next = normalizeBookDisplay(value);
  try {
    storage?.setItem(BOOK_DISPLAY_KEY, next);
  } catch {
    return DEFAULT_BOOK_DISPLAY;
  }
  return next;
}

// 전환 묶음은 서재·책 화면에서만 보인다(보드·지도·첫 화면에는 해당 없음).
export function bookDisplayVisible({ current = '' } = {}) {
  return current === 'track32-bookshelf.html' || current === 'track59-sketchbook.html';
}

// 버튼 글자는 지금 고른 보기를 쓴다(책/목록 두 칸을 함께 거느른다).
export function bookDisplayLabel(value) {
  return normalizeBookDisplay(value) === BOOK_DISPLAY_LIST ? t('header.bookList') : t('header.book');
}

export function bookDisplayAriaLabel(value) {
  return normalizeBookDisplay(value) === BOOK_DISPLAY_LIST ? t('header.bookListAria') : t('header.bookAria');
}

export function bookDisplayPressed(value) {
  return normalizeBookDisplay(value) === BOOK_DISPLAY_LIST;
}

// #1093: 서재 진열 방식(선반/회전)도 책 보기 방식과 같은 길 — 계정 설정 + 기기 미러.
export const SHELF_VIEW_KEY = 'lt41.shelfView';
export const SHELF_VIEW_SHELF = 'shelf';
export const SHELF_VIEW_CAROUSEL = 'carousel';
export const SHELF_VIEWS = [SHELF_VIEW_SHELF, SHELF_VIEW_CAROUSEL];
export const DEFAULT_SHELF_VIEW = SHELF_VIEW_CAROUSEL;

export function normalizeShelfView(value) {
  return SHELF_VIEWS.includes(value) ? value : DEFAULT_SHELF_VIEW;
}
export function readShelfView(storage) {
  try { return normalizeShelfView(storage?.getItem(SHELF_VIEW_KEY)); } catch { return DEFAULT_SHELF_VIEW; }
}
export function writeShelfView(storage, value) {
  const next = normalizeShelfView(value);
  try { storage?.setItem(SHELF_VIEW_KEY, next); } catch { return DEFAULT_SHELF_VIEW; }
  return next;
}
// 전환 묶음은 서재 화면에서만 보인다(책·보드·지도·첫 화면에는 해당 없음).
export function shelfViewVisible({ current = '' } = {}) {
  return current === 'track32-bookshelf.html';
}
export function shelfViewLabel(value) {
  return normalizeShelfView(value) === SHELF_VIEW_CAROUSEL ? t('header.shelfCarousel') : t('header.shelf');
}
export function shelfViewAriaLabel(value) {
  return normalizeShelfView(value) === SHELF_VIEW_CAROUSEL ? t('header.shelfCarouselAria') : t('header.shelfAria');
}
export function shelfViewPressed(value) {
  return normalizeShelfView(value) === SHELF_VIEW_CAROUSEL;
}

// 2단계 범위: 공통 헤더·첫 화면·첫 여정은 B를 쓴다. 내 트리는 #212, 책은 2026-11-08 대표 확인으로 B를 받는다.
// 기억 보드·관계 지도는 계속 A다(대표 결정: 책만 테마를 따라간다).
// #1598: 로그인된 계정은 저장한 테마가 최우선이다. 계정 테마가 없을 때만 기기 미러를 승계한다.
export function memberPreferredTheme({ owned = false, accountTheme = null, deviceTheme = null } = {}) {
  if (owned && themeDefinition(accountTheme)) return normalizeTheme(accountTheme);
  return normalizeTheme(deviceTheme);
}

export function appliedTheme(theme, view) {
  return view === 'home' || view === 'journey' || view === 'shelf' || view === 'tree' || view === 'book' || view === 'board' || view === 'network' || view === 'graph' ? normalizeTheme(theme) : DEFAULT_THEME;
}

// 속성 없음 = A. B일 때만 data-lt-theme=garden 을 붙인다.
export function applyThemeAttribute(root, theme) {
  if (!root) return DEFAULT_THEME;
  return themeRegistry().apply(root, normalizeTheme(theme));
}
export const LOGIN_INTENTS = Object.freeze(['new-tree', 'shelf']);
export function readLoginIntent(search = '') {
  const intent = new URLSearchParams(search).get('intent');
  return LOGIN_INTENTS.includes(intent) ? intent : '';
}
export function loginUrlWithTheme(url, theme, intent = '') {
  const parsed = new URL(url, 'https://lovetree-4-0.pages.dev');
  const next = parsed.searchParams.get('next');
  if (next) {
    const target = new URL(next, 'https://lovetree-4-0.pages.dev');
    if (LOGIN_INTENTS.includes(intent)) target.searchParams.set('intent', intent);
    else target.searchParams.delete('intent');
    parsed.searchParams.set('next', `${target.pathname}${target.search}${target.hash}`);
  }
  if (themeDefinition(theme)) parsed.searchParams.set('lt_theme', theme);
  else parsed.searchParams.delete('lt_theme');
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
// #1592: 공용 로그인에서 게시하는 두 정책 문서만 현재 테마를 받는다.
// 다른 주소·쿼리의 원래 표기와 해시를 보존하고 기존 theme 값만 바꾼다.
export function policyUrlWithTheme(href, theme) {
  if (typeof href !== 'string' || !['night', 'garden'].includes(theme)) return href;
  const match = /^(https:\/\/auth\.padiem\.net\/(?:privacy|terms))(\?[^#]*)?(#[\s\S]*)?$/.exec(href);
  if (!match) return href;
  const [, base, query = '', hash = ''] = match;
  const fields = query.length > 1 ? query.slice(1).split('&') : [];
  const preserved = fields.filter(field => !new URLSearchParams(field).has('theme'));
  preserved.push('theme=' + theme);
  return base + '?' + preserved.join('&') + hash;
}

// 문서·그림자 루트·안내 창 모두 같은 주소 생성기를 쓴다.
export function paintPolicyLinks(root, theme) {
  if (!root) return;
  for (const link of root.querySelectorAll('a[href^="https://auth.padiem.net/"]')) {
    const href = link.getAttribute('href');
    const next = policyUrlWithTheme(href, theme);
    if (next !== href) link.setAttribute('href', next);
  }
}
export function homeStartLoginUrl(theme, intent) {
  return loginUrlWithTheme(`/auth/login?next=${encodeURIComponent(HOME_LOGIN_NEXT)}`, theme, intent);
}
