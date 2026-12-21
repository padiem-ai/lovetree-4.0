// #790 틀 시험: ko·en 키 일치, 기준선(옮긴 파일은 한국어 0개), t() 동작·대체·복수형.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HANGUL = /[\uAC00-\uD7A3]/;

import ko from '../public/v41/i18n/ko.mjs';
import en from '../public/v41/i18n/en.mjs';
import ja from '../public/v41/i18n/ja.mjs';
import es from '../public/v41/i18n/es.mjs';
import pt from '../public/v41/i18n/pt.mjs';
import th from '../public/v41/i18n/th.mjs';
import '../public/v41/i18n/core.js';
import {accountPresentation, treePickerText, themeButtonLabel} from '../public/v41/header-state.mjs';
import {STATE_TEXT, failedText, emptyText} from '../public/v41/state-notice.mjs';
import {JOURNEY_STEPS, journeyStepProblem, journeyRestoreQuestion, journeyPreviewTitle} from '../public/v41/first-journey.mjs';
import {loginPromptText, loginPromptButton} from '../public/v41/shell/login-prompt.mjs';
import {loginNoticeText, loginNoticeButton} from '../public/v41/shell/login-notice.mjs';
import {shareCopyFailure} from '../public/v41/share-link.mjs';
import {maskAccountEmail} from '../public/v41/account-email-format.mjs';
import {momentLimitMessage} from '../public/v41/tree-open-view.mjs';
import {workspaceModel} from '../public/v41/workspace-model.mjs';
import {videoDuplicateBody} from '../public/v41/panel-templates/video-dup.mjs';

const core = globalThis.LT41_I18N;

function countKoreanLiterals(source) {
  // 주석 속 인용('트리:' 같은 말)은 세지 않는다. 문자열 리터럴만 센다.
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  let n = 0;
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  let m;
  while ((m = re.exec(text)) !== null) { if (HANGUL.test(m[0])) n++; }
  return n;
}

test('ko·en 키 집합: en에만 있는 키는 실패, en에 없는 키는 목록으로 보고', () => {
  const koKeys = Object.keys(ko);
  const enKeys = Object.keys(en);
  const extra = enKeys.filter(k => !Object.prototype.hasOwnProperty.call(ko, k));
  assert.deepEqual(extra, [], `en에만 있는 키: ${extra.join(', ')}`);
  const missing = koKeys.filter(k => !Object.prototype.hasOwnProperty.call(en, k));
  if (missing.length) console.log(`[i18n] en에 번역이 없는 ko 키 ${missing.length}개: ${missing.join(', ')}`);
});

test('#2624 숫자 줄 이름은 로그인 여부와 무관하고 안내 띠 문장에 보드가 들어간다', () => {
  assert.equal(ko['home.countAllTrees'], '모두의 트리');
  assert.equal(en['home.countAllTrees'], 'All trees');
  assert.equal(Object.hasOwn(ko, 'home.countAllTreesExample'), false, '예시 키는 ko에서 지운다');
  assert.equal(Object.hasOwn(en, 'home.countAllTreesExample'), false, '예시 키는 en에서 지운다');
  assert.ok(ko['home.firstGuideCopy'].includes('책·보드·지도로'), ko['home.firstGuideCopy']);
  assert.ok(en['home.firstGuideCopy'].includes('books, boards and maps'), en['home.firstGuideCopy']);
});

test('기준선: 이미 옮긴 파일은 한국어 리터럴 0개여야 한다', () => {
  const baseline = JSON.parse(readFileSync(join(ROOT, 'tests/i18n-baseline.json'), 'utf8'));
  const migrated = Array.isArray(baseline.migrated) ? baseline.migrated : [];
  for (const file of migrated) {
    const full = join(ROOT, file);
    assert.ok(existsSync(full), `기준선 파일이 없다: ${file}`);
    const text = readFileSync(full, 'utf8');
    const n = countKoreanLiterals(text);
    assert.equal(n, 0, `${file}에 한국어 문장이 ${n}개 남았다. 옮긴 화면은 t()로만 쓴다.`);
  }
});

test('t() 기본·변수 치환·없는 키 대체·복수형', () => {
  core.register('ko', {
    'test.plain': '안녕',
    'test.hello': '{name} 님, 안녕하세요',
    'test.count.other': '{count}개 순간',
    'test.onlyKo': '한국어만 있어요',
  });
  core.register('en', {
    'test.plain': 'Hello',
    'test.hello': 'Hello, {name}',
    'test.count.one': '{count} moment',
    'test.count.other': '{count} moments',
  });
  core.setLang('ko');
  assert.equal(core.t('test.plain'), '안녕');
  assert.equal(core.t('test.hello', { name: '민수' }), '민수 님, 안녕하세요');
  assert.equal(core.t('test.count', { count: 1 }), '1개 순간', 'ko는 Intl이 항상 other만 고른다');
  assert.equal(core.t('test.count', { count: 3 }), '3개 순간', 'ko는 count=3이면 .other');
  assert.equal(core.t('test.missing.key'), 'test.missing.key', '없는 키는 키 자체를 돌려준다');

  core.setLang('en');
  assert.equal(core.t('test.plain'), 'Hello');
  assert.equal(core.t('test.hello', { name: 'Min' }), 'Hello, Min');
  assert.equal(core.t('test.count', { count: 1 }), '1 moment', 'en은 Intl.PluralRules one');
  assert.equal(core.t('test.count', { count: 3 }), '3 moments', 'en은 Intl.PluralRules other');
  assert.equal(core.t('test.onlyKo'), '한국어만 있어요', 'en에 없으면 ko로 대체한다');
  core.setLang('ko');
});

test('공통 머리글·로그인 안내 en 문구(ko 기본은 기존 글자 그대로)', () => {
  // 앞 시험이 시험용 사전으로 갈아끼웠으므로 실제 사전을 되돌린다.
  core.register('ko', ko);
  core.register('en', en);
  core.setLang('ko');
  assert.equal(accountPresentation({owned: false}).label, '로그인');
  assert.equal(treePickerText({owned: false}), '트리 고르기');
  assert.equal(loginPromptText(), '로그인하면 이 기능을 사용할 수 있어요.');
  assert.equal(loginPromptButton(), '로그인');
  assert.equal(loginNoticeText(), '로그인이 끊겼어요. 다시 로그인해 주세요.');
  assert.equal(loginNoticeButton(), '다시 로그인');
  assert.equal(shareCopyFailure(), '복사하지 못했어요. 열어 보기로 주소를 확인해 주세요.');
  assert.equal(maskAccountEmail('not-an-email'), '가림');
  assert.equal(maskAccountEmail('bob@example.com'), 'b…@example.com');
  assert.equal(maskAccountEmail(''), '');
  assert.equal(momentLimitMessage(100000), '한 트리에는 100000개의 순간까지 담을 수 있어요.');
  assert.throws(() => workspaceModel(null), {message: '저장 번호를 확인할 수 없어요.'});
  assert.equal(core.t('settings.themeSessionOnly'), '저장할 수 없어 이번 접속에서만 적용해요.');
  assert.equal(videoDuplicateBody(), '<p id="video-dup-text" class="panel-note"></p><div class="button-row"><button id="video-dup-view" type="button">그 순간 보기</button><button id="video-dup-skip" type="button">건너뛰기</button><button id="video-dup-continue" class="primary" type="button">그래도 넣기</button></div>');
  assert.equal(core.t('board.moreHintScroll'), '아래에도 순간이 있어요. 스크롤해 보세요.');
  assert.equal(core.t('board.moreHintDrag'), '아래에도 순간이 있어요. 빈 판을 끌어 보세요.');
  assert.equal(core.t('board.exitFullscreenText'), '창으로');
  assert.equal(core.t('board.enterFullscreenText'), '전체 화면');
  assert.equal(core.t('board.exitFullscreenAria'), '창으로 — 머리줄을 다시 보입니다');
  assert.equal(core.t('board.enterFullscreenAria'), '전체 화면 — 머리줄을 숨기고 보드를 크게 봅니다');
  assert.equal(core.t('board.readOnlyConnection'), '읽기 전용에서는 연결을 변경할 수 없어요.');
  assert.equal(core.t('board.noNextConnected'), '다음으로 연결된 순간이 없어요');
  assert.equal(core.t('board.firstMoment'), '첫 순간');
  assert.equal(core.t('board.selectedMoment'), '고른 순간');
  assert.equal(core.t('board.nextMoment'), '다음 순간');
  assert.equal(core.t('board.connectionReason'), '연결 이유');
  assert.equal(core.t('board.branchOpened'), '여기서 다른 경로도 열렸어요.');
  assert.equal(core.t('board.pause'), '일시정지');
  assert.equal(core.t('board.resume'), '계속 보기');
  assert.equal(core.t('board.enteredFromCinema'), '이 장면에서 기억 보드로 들어왔어요.');
  assert.equal(core.t('tree.firstMoment'), '첫 순간');
  assert.equal(core.t('tree.untitled'), '제목 없음');
  assert.equal(core.t('tree.selectedPrefix'), '선택한 순간 · ');
  assert.equal(core.t('tree.firstPrefix'), '첫 순간 · ');
  assert.equal(core.t('tree.momentCount', { done: 3, total: 3 }), '순간 3/3개');
  assert.equal(core.t('board.untitledMoment'), '이름 없는 순간');
  assert.equal(core.t('board.dropHereHint'), '순간을 끌어 여기에 놓아 보세요');
  assert.equal(core.t('board.dragToMove'), '끌어서 자리 옮기기');
  assert.equal(core.t('board.enterValidYoutubeUrl'), '유효한 YouTube URL을 입력하세요');
  assert.equal(core.t('board.youtubePreview'), 'YouTube 미리보기');
  assert.equal(core.t('board.watchVideoLarge'), '영상 크게 보기');
  core.setLang('en');
  assert.equal(accountPresentation({owned: false}).label, 'Log in');
  assert.equal(treePickerText({owned: false}), 'Choose a tree');
  assert.equal(loginPromptText(), 'Log in to use this feature.');
  assert.equal(loginPromptButton(), 'Log in');
  assert.equal(loginNoticeText(), "You've been logged out. Please log in again.");
  assert.equal(loginNoticeButton(), 'Log in again');
  assert.equal(shareCopyFailure(), "Couldn't copy. Please check the address with Open preview.");
  assert.equal(maskAccountEmail('not-an-email'), 'Hidden');
  assert.equal(maskAccountEmail('bob@example.com'), 'b…@example.com');
  assert.equal(maskAccountEmail(''), '');
  assert.equal(momentLimitMessage(100000), 'A tree can hold up to 100000 moments.');
  assert.throws(() => workspaceModel(null), {message: "Couldn't check the save number."});
  assert.equal(core.t('settings.themeSessionOnly'), "Couldn't save, so this will only apply for this session.");
  assert.equal(videoDuplicateBody(), '<p id="video-dup-text" class="panel-note"></p><div class="button-row"><button id="video-dup-view" type="button">View that moment</button><button id="video-dup-skip" type="button">Skip</button><button id="video-dup-continue" class="primary" type="button">Add anyway</button></div>');
  assert.equal(core.t('board.moreHintScroll'), 'There are moments below too. Scroll to see them.');
  assert.equal(core.t('board.moreHintDrag'), 'There are moments below too. Drag the empty board to see them.');
  assert.equal(core.t('board.exitFullscreenText'), 'Window');
  assert.equal(core.t('board.enterFullscreenText'), 'Full screen');
  assert.equal(core.t('board.exitFullscreenAria'), 'Window — show the header again');
  assert.equal(core.t('board.enterFullscreenAria'), 'Full screen — hide the header and enlarge the board');
  assert.equal(core.t('board.readOnlyConnection'), "Read-only: connections can't be changed.");
  assert.equal(core.t('board.noNextConnected'), 'No moment is connected next');
  assert.equal(core.t('board.firstMoment'), 'First moment');
  assert.equal(core.t('board.selectedMoment'), 'Selected moment');
  assert.equal(core.t('board.nextMoment'), 'Next moment');
  assert.equal(core.t('board.connectionReason'), 'Connection reason');
  assert.equal(core.t('board.branchOpened'), 'Another path opened here too.');
  assert.equal(core.t('board.pause'), 'Pause');
  assert.equal(core.t('board.resume'), 'Continue');
  assert.equal(core.t('board.enteredFromCinema'), 'Entered the memory board from this scene.');
  assert.equal(core.t('tree.firstMoment'), 'First moment');
  assert.equal(core.t('tree.untitled'), 'Untitled');
  assert.equal(core.t('tree.selectedPrefix'), 'Selected moment · ');
  assert.equal(core.t('tree.firstPrefix'), 'First moment · ');
  assert.equal(core.t('tree.momentCount', { done: 3, total: 3 }), 'Moment 3/3');
  assert.equal(core.t('board.untitledMoment'), 'Untitled moment');
  assert.equal(core.t('board.dropHereHint'), 'Drag a moment here to place it');
  assert.equal(core.t('board.dragToMove'), 'Drag to move');
  assert.equal(core.t('board.enterValidYoutubeUrl'), 'Enter a valid YouTube URL');
  assert.equal(core.t('board.youtubePreview'), 'YouTube preview');
  assert.equal(core.t('board.watchVideoLarge'), 'Watch video large');
  core.setLang('ko');
});

test('책 유튜브 안내(book.*) ko·en 문구', () => {
  core.setLang('ko');
  assert.equal(core.t('book.youtubeUnavailable'), '이 영상은 여기서 재생할 수 없습니다.');
  assert.equal(core.t('book.watchOnYoutube'), 'YouTube에서 보기');
  core.setLang('en');
  assert.equal(core.t('book.youtubeUnavailable'), "This video can't be played here.");
  assert.equal(core.t('book.watchOnYoutube'), 'Watch on YouTube');
  core.setLang('ko');
});

test('언어 저장·읽기(기기 storage 가역, 접근 막힘 폴백)', () => {
  const store = new Map();
  const storage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };
  assert.equal(core.readStored(storage), 'ko', '저장 없음: 기본 ko');
  assert.equal(core.writeStored(storage, 'en'), true);
  assert.equal(core.readStored(storage), 'en');
  assert.equal(core.normalize('EN-us'), 'en');
  assert.equal(core.normalize('fr'), 'ko', '지원하지 않는 언어는 ko로');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(core.readStored(blocked), 'ko', '막힌 저장소는 ko로 본다');
  assert.equal(core.writeStored(blocked, 'en'), false);
});

// #790: navigation-runtime 업로드 차단 안내(shell.navigationRuntime.uploadBlocked)는 ko에서 기존 글자 그대로, en에서는 영어로 나온다.
test('셸 navigation-runtime 업로드 차단 안내는 en에서 영어로 나온다', () => {
  core.register('ko', ko);
  core.register('en', en);
  core.setLang('ko');
  assert.equal(core.t('shell.navigationRuntime.uploadBlocked'), '파일 전송을 마치거나 취소해 주세요.');
  core.setLang('en');
  try {
    assert.equal(core.t('shell.navigationRuntime.uploadBlocked'), 'Finish or cancel the file transfer first.');
  } finally {
    core.setLang('ko');
  }
});

test('#2535 A3: 주소 언어가 세션에만 남아 저장 언어보다 먼저 읽히고 저장 언어는 그대로다', () => {
  const makeStore = (init) => {
    const map = new Map(Object.entries(init));
    return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  };
  const local = makeStore({ 'lt41.lang': 'ko' });
  const session = makeStore({});
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  globalThis.localStorage = local;
  globalThis.sessionStorage = session;
  try {
    session.setItem(core.QUERY_KEY, 'en');
    assert.equal(core.readStored(), 'en', '세션 주소 언어가 저장 언어보다 먼저 읽힌다');
    assert.equal(local.getItem('lt41.lang'), 'ko', '저장 언어는 바뀌지 않는다');
    assert.equal(core.readStored(local), 'ko', '명시 저장소를 넘기면 세션 언어를 보지 않는다');
    session.removeItem(core.QUERY_KEY);
    assert.equal(core.readStored(), 'ko', '세션 언어가 없으면 저장 언어로 돌아간다');
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
    core.setLang('ko');
  }
});

// #3039 4번: 설정에서 고른 언어는 주소 ?lang=·세션 언어를 지우고 lt41.lang·lt72.lang 을 함께 저장한다.
test('#3039 4번 setDisplayLang: 주소 ?lang=·세션 언어를 지우고 lt41.lang·lt72.lang 을 함께 저장한다', async () => {
  const { setDisplayLang } = await import('../public/v41/i18n/index.mjs');
  const makeStore = (init) => {
    const map = new Map(Object.entries(init));
    return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  };
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  const prevLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const prevHistory = Object.getOwnPropertyDescriptor(globalThis, 'history');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const local = makeStore({ 'lt41.lang': 'ko' });
  const session = makeStore({ 'lt41.lang.query': 'ko', 'lt72.lang': 'ko' });
  const history = { state: null, last: '', replaceState(_state, _title, url) { history.last = url; } };
  const docEl = { lang: 'ko' };
  globalThis.localStorage = local;
  globalThis.sessionStorage = session;
  Object.defineProperty(globalThis, 'location', { value: { href: 'https://lovetree.test/v41/?account=1&lang=ko#shelf', search: '?account=1&lang=ko' }, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'history', { value: history, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'document', { value: { documentElement: docEl }, configurable: true, writable: true });
  try {
    assert.equal(setDisplayLang('en'), 'en');
    assert.deepEqual([local.getItem('lt41.lang'), local.getItem('lt72.lang')], ['en', 'en'], '두 저장값이 함께 en이 된다');
    assert.equal(session.getItem('lt41.lang.query'), null, '세션 주소 언어를 지운다');
    assert.equal(session.getItem('lt72.lang'), null, 'v5 세션 언어도 지운다');
    assert.equal(history.last, '/v41/?account=1#shelf', '주소에서 lang만 빼고 다른 값·해시는 유지한다');
    assert.equal(docEl.lang, 'en', '문서 lang도 바로 바뀐다');
    assert.equal(globalThis.LT41_I18N.getLang(), 'en', '런타임 언어도 en이다');
    assert.equal(setDisplayLang('ko'), 'ko');
    assert.deepEqual([local.getItem('lt41.lang'), local.getItem('lt72.lang')], ['ko', 'ko'], '한국어로 되돌리면 둘 다 ko다');
    assert.equal(globalThis.LT41_I18N.getLang(), 'ko');
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
    if (prevLocation) Object.defineProperty(globalThis, 'location', prevLocation); else delete globalThis.location;
    if (prevHistory) Object.defineProperty(globalThis, 'history', prevHistory); else delete globalThis.history;
    if (prevDocument) Object.defineProperty(globalThis, 'document', prevDocument); else delete globalThis.document;
    core.setLang('ko');
  }
});

test('공용 파일 문구: 상태 화면·첫 여정·테마 이름이 언어를 따르고 한국어는 그대로다', () => {
  core.register('ko', ko);
  core.register('en', en);
  try {
    core.setLang('ko');
    assert.equal(STATE_TEXT.retry, '다시 시도');
    assert.equal(failedText('공지').title, '공지를 불러오지 못했어요');
    assert.equal(failedText('내 서재').title, '내 서재를 불러오지 못했어요');
    assert.equal(emptyText('공지').title, '공지가 아직 없어요');
    assert.equal(emptyText('내 책').title, '내 책이 아직 없어요');
    assert.equal(JOURNEY_STEPS[0].label, '좋아하는 대상');
    assert.equal(journeyStepProblem(0, {}), '좋아하는 대상을 적어 주세요.');
    assert.equal(journeyRestoreQuestion({subject: '윤슬'}), '작성 중이던 첫 순간이 있어요. “윤슬”에서 이어서 쓸까요?');
    assert.equal(journeyPreviewTitle({}), '아직 비어 있는 첫 순간');
    assert.equal(themeButtonLabel('night'), '정원', '한국어 테마 이름은 그대로다');
    assert.equal(core.t('header.treeMetaCount', {count: 1}), '순간 1개');
    assert.equal(core.t('header.treeMetaLast', {count: 40, last: '8.22'}), '순간 40개 · 마지막 8.22');
    assert.equal(core.t('label.type.photo'), '사진');
    assert.equal(core.t('board.mobileSelectedCaption'), '선택한 순간');
    assert.equal(core.t('board.selectedMoment'), '고른 순간', '기존 키는 그대로다');

    core.setLang('en');
    assert.equal(STATE_TEXT.retry, 'Try again');
    assert.equal(failedText('공지').title, 'Couldn’t load Notices.');
    assert.equal(failedText('내 서재').title, 'Couldn’t load your library.');
    assert.equal(emptyText('공지').title, 'No Notices yet.');
    assert.equal(emptyText('내 책').title, 'No your book yet.');
    assert.equal(JOURNEY_STEPS[0].label, 'What you love');
    assert.equal(JOURNEY_STEPS[4].label, 'Growth');
    assert.equal(journeyStepProblem(0, {}), 'Please write what you love.');
    assert.equal(journeyRestoreQuestion({subject: 'Yoonseul'}), 'You have a first moment in progress. Continue from “Yoonseul”?');
    assert.equal(journeyPreviewTitle({}), 'A first moment, still empty');
    assert.equal(themeButtonLabel('night'), 'Garden');
    assert.equal(core.t('header.treeMetaCount', {count: 1}), '1 moment', 'en 단수');
    assert.equal(core.t('header.treeMetaCount', {count: 40}), '40 moments', 'en 복수');
    assert.equal(core.t('header.treeMetaLast', {count: 1, last: '8.22'}), '1 moment · last 8.22');
    assert.equal(core.t('treeTitle.momentCount', {count: 1}), '1 moment');
    assert.equal(core.t('treeTitle.momentCount', {count: 2}), '2 moments');
    assert.equal(core.t('label.type.photo'), 'Photo');
    assert.equal(core.t('board.mobileSelectedCaption'), 'Selected moment');
    assert.equal(core.t('board.widePanelCount', {count: 1}), '1 moment saved');
    assert.equal(core.t('board.widePanelCount', {count: 12}), '12 moments saved');
  } finally {
    core.setLang('ko');
  }
});

test('트리 화면 문구: 도구 줄·상태 줄·접힌 알약이 언어를 따르고 한국어는 그대로다', () => {
  core.register('ko', ko);
  core.register('en', en);
  try {
    core.setLang('ko');
    assert.equal(core.t('tree.goRoot'), '뿌리로');
    assert.equal(core.t('tree.statusCount', {visible: 4, total: 40, count: 40}), '순간 4/40개');
    assert.equal(core.t('tree.statusFolded', {count: 36}), '접힌 순간 36개');
    assert.equal(core.t('tree.foldedCount', {count: 36}), '+36개');
    assert.equal(core.t('tree.unfoldBranchAria', {count: 3, size: 36}), '접힌 갈림 3개 펼치기 (순간 36개)');
    assert.equal(core.t('tree.fold'), '접기');
    assert.equal(core.t('tree.refoldAria', {count: 2}), '갈림 2개를 다시 접기');
    assert.equal(core.t('tree.fromRoot', {n: 3}), '뿌리에서 3번째');
    assert.equal(core.t('tree.enterFullscreenAria'), '전체 화면 — 머리줄을 숨기고 나무를 크게 봅니다');
    assert.equal(core.t('tree.statusEmpty'), '순간 0개');

    core.setLang('en');
    assert.equal(core.t('tree.goRoot'), 'To the root');
    assert.equal(core.t('tree.fitAria'), 'Fit');
    assert.equal(core.t('tree.zoomOutAria'), 'Zoom out');
    assert.equal(core.t('tree.statusCount', {visible: 1, total: 1, count: 1}), '1/1 moment', 'en 단수');
    assert.equal(core.t('tree.statusCount', {visible: 4, total: 40, count: 40}), '4/40 moments', 'en 복수');
    assert.equal(core.t('tree.statusFolded', {count: 1}), '1 folded moment');
    assert.equal(core.t('tree.statusFolded', {count: 36}), '36 folded moments');
    assert.equal(core.t('tree.foldedCount', {count: 36}), '+36');
    assert.equal(core.t('tree.unfoldBranchAria', {count: 1, size: 36}), 'Expand 1 folded branch (36 moments)');
    assert.equal(core.t('tree.unfoldBranchAria', {count: 3, size: 36}), 'Expand 3 folded branches (36 moments)');
    assert.equal(core.t('tree.fold'), 'Collapse');
    assert.equal(core.t('tree.refoldAria', {count: 1}), 'Collapse the branch again');
    assert.equal(core.t('tree.refoldAria', {count: 2}), 'Collapse 2 branches again');
    assert.equal(core.t('tree.fromRoot', {n: 3}), 'Moment 3 from the root');
    assert.equal(core.t('tree.enterFullscreenAria'), 'Fullscreen — hide the header and enlarge the tree');
    assert.equal(core.t('tree.statusGifted', {count: 36}), '36 bundled moments');
    assert.equal(core.t('tree.ornamentUnfoldAria', {count: 1}), 'Unfold 1 bundled moment');
    assert.equal(core.t('tree.xmasShape'), 'Tree shape');
  } finally {
    core.setLang('ko');
  }
});

test('책 화면 문구(book.*): 도구 줄·넘김·빈 안내·이어 보기가 언어를 따르고 한국어는 그대로다', () => {
  core.register('ko', ko);
  core.register('en', en);
  try {
    core.setLang('ko');
    assert.equal(core.t('book.emptyTree'), '이 트리에 아직 순간이 없어요.');
    assert.equal(core.t('book.onePage'), '1장');
    assert.equal(core.t('book.twoPage'), '2장');
    assert.equal(core.t('book.singleViewAria'), '1장 — 한 쪽씩 크게 보기');
    assert.equal(core.t('book.doubleViewAria'), '2장 — 펼친 책처럼 두 쪽 보기');
    assert.equal(core.t('book.lensAria'), '확대 — 마우스 근처를 크게 보기');
    assert.equal(core.t('book.lensOn'), '켜짐');
    assert.equal(core.t('book.lensOff'), '꺼짐');
    assert.equal(core.t('book.lensLabel'), '확대');
    assert.equal(core.t('book.playAll'), '▶ 이어 보기');
    assert.equal(core.t('book.docTitle'), '러브트리 4.1 · 책');
    assert.equal(core.t('book.whyPrefix', {why: '이유'}), '연결 이유 · 이유');
    assert.equal(core.t('book.branchPathsView', {count: 2}), '이어지는 길 2개 보기');
    assert.equal(core.t('book.branchPointsView', {count: 2}), '갈림길 2곳 보기');
    assert.equal(core.t('book.branchTitle', {title: '봄', count: 2}), '봄에서 이어진 길 2개');
    assert.equal(core.t('book.branchMomentCount', {count: 3}), '순간 3개가 이어짐');
    assert.equal(core.t('book.playbackSkippedCount', {count: 1}), '볼 수 없는 순간 1개를 건너뛰었어요.');
    assert.equal(core.t('book.playbackSkippedCount', {count: 3}), '볼 수 없는 순간 3개를 건너뛰었어요.');
    assert.equal(core.t('book.journeySteps', {count: 1}), '1단계');
    assert.equal(core.t('book.journeyDayN', {days: 3}), '3일째');
    assert.equal(core.t('book.tocSpreadsCount', {count: 2}), '2장');
    assert.equal(core.t('book.treeMomentCount', {count: 2}), '2개의 순간');
    assert.equal(core.t('book.playbackRange', {range: '0:10 ~ 0:20', duration: 10}), '0:10 ~ 0:20 · 10초');
    assert.equal(core.t('book.momentOrdinalPrefix', {n: 3}), '순간 3 · ');
    assert.equal(core.t('book.tocDesc'), '순간을 이어진 순서나 장별 전체로 보고, 누르면 그 자리로 넘어가요.');
    assert.equal(core.t('book.fromBookmark'), '북마크에서 가져옴');
    assert.equal(core.t('book.branchEmpty'), '제목이 일치하는 길이 없어요.');

    core.setLang('en');
    assert.equal(core.t('book.emptyTree'), 'This tree has no moments yet.');
    assert.equal(core.t('book.onePage'), '1 page');
    assert.equal(core.t('book.twoPage'), '2 pages');
    assert.equal(core.t('book.singleViewAria'), 'Single page — view one page large');
    assert.equal(core.t('book.doubleViewAria'), 'Two pages — view like an open book');
    assert.equal(core.t('book.lensAria'), 'Zoom — enlarge near the mouse');
    assert.equal(core.t('book.lensOn'), 'On');
    assert.equal(core.t('book.lensOff'), 'Off');
    assert.equal(core.t('book.lensLabel'), 'Zoom');
    assert.equal(core.t('book.playAll'), '▶ Continue');
    assert.equal(core.t('book.docTitle'), 'LoveTree 4.1 · Book');
    assert.equal(core.t('book.whyPrefix', {why: 'the reason'}), 'Why it connects · the reason');
    assert.equal(core.t('book.branchPathsView', {count: 1}), 'View the branching path (1 moment)', 'en 단수');
    assert.equal(core.t('book.branchPathsView', {count: 3}), 'View branching paths (3 moments)', 'en 복수');
    assert.equal(core.t('book.branchPointsView', {count: 1}), 'View 1 branch point');
    assert.equal(core.t('book.branchPointsView', {count: 2}), 'View 2 branch points');
    assert.equal(core.t('book.branchTitle', {title: 'Spring', count: 1}), 'Spring branches into 1 path');
    assert.equal(core.t('book.branchTitle', {title: 'Spring', count: 2}), 'Spring branches into 2 paths');
    assert.equal(core.t('book.branchMomentCount', {count: 1}), '1 moment continues here');
    assert.equal(core.t('book.branchMomentCount', {count: 3}), '3 moments continue here');
    assert.equal(core.t('book.playbackSkippedCount', {count: 1}), 'Skipped 1 moment you can’t watch.', 'en 단수');
    assert.equal(core.t('book.playbackSkippedCount', {count: 3}), 'Skipped 3 moments you can’t watch.', 'en 복수');
    assert.equal(core.t('book.journeySteps', {count: 1}), '1 step');
    assert.equal(core.t('book.journeySteps', {count: 3}), '3 steps');
    assert.equal(core.t('book.journeyDayN', {days: 3}), 'Day 3');
    assert.equal(core.t('book.tocSpreadsCount', {count: 1}), '1 spread');
    assert.equal(core.t('book.tocSpreadsCount', {count: 2}), '2 spreads');
    assert.equal(core.t('book.treeMomentCount', {count: 1}), '1 moment');
    assert.equal(core.t('book.treeMomentCount', {count: 2}), '2 moments');
    assert.equal(core.t('book.playbackRange', {range: '0:10 ~ 0:20', duration: 10}), '0:10 ~ 0:20 · 10 seconds');
    assert.equal(core.t('book.momentOrdinalPrefix', {n: 3}), 'Moment 3 · ');
    assert.equal(core.t('book.tocDesc'), 'View moments in connected order or by spread. Tap to jump there.');
    assert.equal(core.t('book.fromBookmark'), 'Imported from bookmarks');
    assert.equal(core.t('book.branchEmpty'), 'No paths match that title.');
  } finally {
    core.setLang('ko');
  }
});

test('#790 화면 탭 제목 사전: 주요 화면 docTitle이 ko·en에 있고 영어에는 한글이 없다', () => {
  const screens = ['home', 'shelf', 'tree', 'board', 'book', 'map', 'graph', 'explore', 'visit', 'settings'];
  for (const screen of screens) {
    const key = screen + '.docTitle';
    assert.equal(typeof ko[key], 'string', `ko ${key}`);
    assert.equal(typeof en[key], 'string', `en ${key}`);
    assert.match(ko[key], /[\uAC00-\uD7A3]/, `ko ${key}는 한국어 제목`);
    assert.doesNotMatch(en[key], /[\uAC00-\uD7A3]/, `en ${key}에 한글이 없다: ${en[key]}`);
    assert.notEqual(ko[key], en[key], `${key} ko·en 제목이 다르다`);
  }
  assert.match(ko['journey.pageTitle'], /[\uAC00-\uD7A3]/);
  assert.doesNotMatch(en['journey.pageTitle'], /[\uAC00-\uD7A3]/);
});

// #790 대표 결정(12-20): 새 문구는 한국어(ko)에만 먼저 들어오고 다른 말은 번역 담당이 채운다.
// 그래서 ko에 있는데 다른 말에 없는 키는 번역 대기 목록으로 보고만 하고, 실패는 세 가지만 본다:
//   ① ko에 없는데 다른 말에만 있는 키 ② 빈 값 ③ 자리표시자 불일치.
// 자리표시자: 값이 쓰는 {x}는 모두 ko에도 있어야 하고, ko가 쓰는 {x}도 값에 있어야 한다.
//   단 하나일 때 문장(.one)은 수를 글로 쓰고, 한국어 조사 자리(particle 계열)는 그 말에서 쓰지 않는다.
const DICT_LANGS = { en, ja, es, pt, th };
const KO_PARTICLE_PLACEHOLDERS = ['particle', 'directionParticle', 'objectParticle'];
const EMPTY_OK_KEYS = ['grammar.ro', 'grammar.euro', 'settings.deleteConfirmBefore'];
const placeholdersOf = (value) => [...new Set([...String(value).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))];

test('#790 en·ja·es·pt·th 사전: 빠진 키는 번역 대기로 보고만, ko에 없는 키·빈 값·자리표시자 불일치만 실패', () => {
  const koKeys = Object.keys(ko);
  const waiting = {};
  for (const [lang, dict] of Object.entries(DICT_LANGS)) {
    const keys = Object.keys(dict);
    waiting[lang] = koKeys.filter((k) => !Object.prototype.hasOwnProperty.call(dict, k));
    const extra = keys.filter((k) => !Object.prototype.hasOwnProperty.call(ko, k));
    assert.deepEqual(extra, [], `${lang}에만 있고 ko에 없는 키: ${extra.slice(0, 20).join(', ')}`);
    const empty = keys.filter((k) => !EMPTY_OK_KEYS.includes(k) && (typeof dict[k] !== 'string' || !dict[k].trim()));
    assert.deepEqual(empty, [], `${lang} 빈 값: ${empty.slice(0, 20).join(', ')}`);
    const mismatch = [];
    for (const k of koKeys) {
      if (!Object.prototype.hasOwnProperty.call(dict, k)) continue;
      const koPh = placeholdersOf(ko[k]);
      const got = placeholdersOf(dict[k]);
      const invented = got.filter((p) => !koPh.includes(p));
      if (invented.length) { mismatch.push(`${k}: ko에 없는 자리표시자 {${invented.join('},{')}}`); continue; }
      if (/.one$/.test(k)) continue;
      const wanted = koPh.filter((p) => !KO_PARTICLE_PLACEHOLDERS.includes(p));
      const missing = wanted.filter((p) => !got.includes(p));
      if (missing.length) mismatch.push(`${k}: ko의 {${missing.join('},{')}}가 없다`);
    }
    assert.deepEqual(mismatch, [], `${lang} 자리표시자 불일치: ${mismatch.slice(0, 20).join(' | ')}`);
  }
  for (const [lang, list] of Object.entries(waiting)) {
    if (list.length) console.log(`[i18n] ${lang}에 아직 번역이 없는 ko 키 ${list.length}개: ${list.join(', ')}`);
  }
});
// #790 ja 값에는 한글이 남지 않는다(언어 이름 자기 글자 표기인 translation.langKo만 예외).
test('#790 ja 사전 값에 한글이 없다(translation.langKo만 자기 글자 표기로 남는다)', () => {
  const HANGUL = /[\uAC00-\uD7A3]/;
  const hangul = Object.keys(ja).filter(k => k !== 'translation.langKo' && HANGUL.test(String(ja[k])));
  assert.deepEqual(hangul, [], `ja에 한글이 남은 키: ${hangul.slice(0, 20).join(', ')}`);
  assert.equal(ja['translation.langKo'], '한국어', '언어 이름은 각 나라 글자로 그대로 둔다');
});

test('#790 ja 화면 탭 제목·자리표시·복수형: 주요 화면 docTitle이 있고 한글이 없다', () => {
  const screens = ['home', 'shelf', 'tree', 'board', 'book', 'map', 'graph', 'explore', 'visit', 'settings'];
  for (const screen of screens) {
    const key = screen + '.docTitle';
    assert.equal(typeof ja[key], 'string', `ja ${key}`);
    assert.doesNotMatch(ja[key], /[\uAC00-\uD7A3]/, `ja ${key}에 한글이 없다: ${ja[key]}`);
    assert.notEqual(ja[key], ko[key], `${key} ja·ko 제목이 다르다`);
  }
  assert.doesNotMatch(ja['journey.pageTitle'], /[\uAC00-\uD7A3]/);
});

test('ja t() 동작: 일본어 문구·변수 치환·복수형(other)·없는 키는 ko 대체', () => {
  core.register('ko', ko);
  core.register('en', en);
  core.register('ja', ja);
  core.setLang('ja');
  try {
    assert.equal(core.t('home.docTitle'), 'LoveTree 4.1 · ホーム');
    assert.equal(core.t('tag.kindArtist'), 'アーティスト');
    assert.equal(core.t('book.docTitle'), 'LoveTree 4.1 · 本');
    assert.equal(core.t('tag.kindSong'), '曲');
    assert.equal(core.t('journey.stepSubject'), '好きな対象');
    assert.equal(core.t('header.treeMetaCount', { count: 1 }), '瞬間 1個');
    assert.equal(core.t('header.treeMetaCount', { count: 40 }), '瞬間 40個');
    assert.equal(core.t('trash.treeConfirm', { title: '春', count: 3 }), '「春」とその 3個の瞬間を最近削除した項目へ移しますか？');
    assert.equal(core.t('tree.path.untitled', { n: 2 }), '無題の道 2');
    assert.equal(core.t('없는.키.xyz'), '없는.키.xyz', '사전에 없는 키는 키 자체를 돌려준다');
    assert.equal(core.normalize('JA'), 'ja');
    assert.equal(core.normalize('ja-JP'), 'ja');
    assert.equal(core.SUPPORTED.includes('ja'), true, '지원 언어 목록에 ja가 있다');
  } finally {
    core.setLang('ko');
  }
});

test('#790 ?lang=ja·저장 ja 유지, 브라우저 첫 언어 자동 선택(ko*만 ko, 그 밖은 en)', () => {
  core.register('ko', ko);
  core.register('en', en);
  core.register('ja', ja);
  const makeStore = (init) => {
    const map = new Map(Object.entries(init));
    return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  };
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const local = makeStore({});
  const session = makeStore({});
  globalThis.localStorage = local;
  globalThis.sessionStorage = session;
  try {
    // 주소 언어는 세션에만 남고 저장 언어는 그대로다(?lang=ja).
    session.setItem(core.QUERY_KEY, 'ja');
    assert.equal(core.readStored(), 'ja', '세션 주소 언어 ja가 저장 언어보다 먼저 읽힌다');
    assert.equal(local.getItem('lt41.lang'), null, '주소 언어는 기기에 저장하지 않는다');
    session.removeItem(core.QUERY_KEY);
    // 고른 언어는 기기에 저장되고 다시 읽힌다.
    assert.equal(core.writeStored(local, 'ja'), true);
    assert.equal(core.readStored(local), 'ja', '저장한 ja가 유지된다');
    assert.equal(core.readStored(), 'ja');
    // 저장이 없고 ?lang=도 없으면 브라우저 첫 언어를 본다 — ko* 면 ko, 그 밖(en·ja·th)은 en(#3031).
    local.removeItem('lt41.lang');
    globalThis.window = globalThis;
    globalThis.document = { defaultView: globalThis };
    const auto = (languages) => {
      Object.defineProperty(globalThis, 'navigator', { value: { language: languages[0], languages }, configurable: true, writable: true });
      return core.readStored();
    };
    assert.equal(auto(['ko-KR', 'en-US']), 'ko', 'ko-KR 브라우저는 ko');
    assert.equal(auto(['ko']), 'ko', 'ko 브라우저는 ko');
    assert.equal(auto(['en-US']), 'en', 'en-US 브라우저는 en');
    assert.equal(auto(['ja-JP', 'en-US']), 'en', 'ja-JP 브라우저는 en');
    assert.equal(auto(['th-TH']), 'en', 'th-TH 브라우저는 en');
    // 고른 언어(저장 ja·ko)는 브라우저 언어보다 우선한다.
    local.setItem('lt41.lang', 'ja');
    assert.equal(auto(['en-US']), 'ja', '저장한 ja가 브라우저 언어보다 우선한다');
    local.setItem('lt41.lang', 'ko');
    assert.equal(auto(['ja-JP']), 'ko', '저장한 ko가 브라우저 언어보다 우선한다');
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
    if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav); else delete globalThis.navigator;
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow); else delete globalThis.window;
    if (prevDocument) Object.defineProperty(globalThis, 'document', prevDocument); else delete globalThis.document;
    core.setLang('ko');
    core.register('ko', ko);
    core.register('en', en);
    core.register('ja', ja);
  }
});

// ---------- #790 스페인어·포르투갈어·태국어(es·pt·th) ----------
const OTHER_LANGS = { es, pt, th };
// 언어 이름은 각 나라 글자로 그대로 두는 자리다.
const LANG_NAME_KEYS = ['translation.langKo', 'translation.langEn', 'translation.langJa', 'translation.langTh', 'translation.langZh', 'translation.langEs', 'translation.langPt'];

test('#790 es·pt·th 값에는 한글·가나·한자가 남지 않는다(언어 이름 자기 표기만 예외)', () => {
  const NON_LATIN = /[\uAC00-\uD7A3\u3040-\u30ff\u4e00-\u9fff]/;
  for (const [lang, dict] of Object.entries(OTHER_LANGS)) {
    const bad = Object.keys(dict).filter((k) => !LANG_NAME_KEYS.includes(k) && NON_LATIN.test(String(dict[k])));
    assert.deepEqual(bad, [], `${lang}에 다른 글자: ${bad.slice(0, 20).join(', ')}`);
  }
  assert.match(th['common.login'], /[\u0e00-\u0e7f]/, '태국어 값에는 태국 글자가 있다');
  assert.match(es['common.login'], /[A-Za-z\u00c0-\u024f]/, '스페인어 값에는 라틴 글자가 있다');
  assert.match(pt['common.login'], /[A-Za-z\u00c0-\u024f]/, '포르투갈어 값에는 라틴 글자가 있다');
  assert.equal(es['translation.langPt'], 'Português', '번역 대상 언어 이름이 있다');
});

test('#790 es·pt·th t() 동작·언어 정규화·지원 언어 목록·화면 탭 제목', () => {
  core.register('ko', ko);
  core.register('en', en);
  core.register('ja', ja);
  core.register('es', es);
  core.register('pt', pt);
  core.register('th', th);
  try {
    assert.deepEqual([...core.SUPPORTED].sort(), ['en', 'es', 'ja', 'ko', 'pt', 'th'], '지원 언어 목록에 여섯 언어');
    for (const [lang, dict] of Object.entries(OTHER_LANGS)) {
      core.setLang(lang);
      assert.equal(core.t('common.login'), dict['common.login'], `${lang} 문구`);
      assert.equal(core.t('tree.momentCount', { done: 1, total: 3 }), dict['tree.momentCount'].replace('{done}', '1').replace('{total}', '3'), `${lang} 변수 치환`);
      for (const screen of ['home', 'shelf', 'tree', 'board', 'book', 'map', 'graph', 'explore', 'visit', 'settings']) {
        const key = screen + '.docTitle';
        assert.equal(typeof dict[key], 'string', `${lang} ${key}`);
        assert.doesNotMatch(dict[key], /[\uAC00-\uD7A3]/, `${lang} ${key}에 한글이 없다`);
        assert.notEqual(dict[key], ko[key], `${lang} ${key}가 ko와 다르다`);
      }
    }
    assert.equal(core.normalize('ES'), 'es');
    assert.equal(core.normalize('pt-BR'), 'pt');
    assert.equal(core.normalize('th-TH'), 'th');
  } finally {
    core.setLang('ko');
  }
});

test('#790 ?lang=es·pt·th 선택 유지·기기 저장(브라우저 자동 선택은 ko*만 ko, 그 밖은 en)', () => {
  core.register('ko', ko);
  core.register('en', en);
  core.register('ja', ja);
  core.register('es', es);
  core.register('pt', pt);
  core.register('th', th);
  const makeStore = (init) => {
    const map = new Map(Object.entries(init));
    return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  };
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const local = makeStore({});
  const session = makeStore({});
  globalThis.localStorage = local;
  globalThis.sessionStorage = session;
  try {
    // #3031: 브라우저 첫 언어 자동 선택은 ko*면 ko, 그 밖(en·ja·es·pt·th)은 en — 실제 브라우저 문맥 모양에서 잰다.
    globalThis.window = globalThis;
    globalThis.document = { defaultView: globalThis };
    for (const [lang, nav] of [['es', 'es-ES'], ['pt', 'pt-BR'], ['th', 'th-TH']]) {
      session.setItem(core.QUERY_KEY, lang);
      assert.equal(core.readStored(), lang, `세션 주소 언어 ${lang}가 저장 언어보다 먼저 읽힌다`);
      assert.equal(local.getItem('lt41.lang'), null, '주소 언어는 기기에 저장하지 않는다');
      session.removeItem(core.QUERY_KEY);
      assert.equal(core.writeStored(local, lang), true);
      assert.equal(core.readStored(local), lang, `저장한 ${lang}가 유지된다`);
      // 저장이 없으면 그 나라 브라우저 언어에서 자동으로 고르는 것이 아니라 en을 고른다(#3031).
      local.removeItem('lt41.lang');
      Object.defineProperty(globalThis, 'navigator', { value: { language: nav, languages: [nav, 'en-US'] }, configurable: true, writable: true });
      assert.equal(core.readStored(), 'en', `${nav} 브라우저는 자동으로 en을 고른다`);
      // 고른 언어(저장값)는 브라우저 언어보다 우선한다.
      local.setItem('lt41.lang', 'ko');
      assert.equal(core.readStored(), 'ko', '저장한 언어가 브라우저 언어보다 우선한다');
      local.setItem('lt41.lang', lang);
      assert.equal(core.readStored(), lang, `저장한 ${lang}가 브라우저 언어보다 우선한다`);
      local.removeItem('lt41.lang');
    }
    // 영어 브라우저도 기본 en이다(그 밖의 언어와 같다).
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US', languages: ['en-US'] }, configurable: true, writable: true });
    assert.equal(core.readStored(), 'en', '영어 브라우저는 기본 en을 고른다');
    // ko-KR 브라우저만 ko다.
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'ko-KR', languages: ['ko-KR', 'en-US'] }, configurable: true, writable: true });
    assert.equal(core.readStored(), 'ko', '한국어 브라우저는 기본 ko를 고른다');
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
    if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav); else delete globalThis.navigator;
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow); else delete globalThis.window;
    if (prevDocument) Object.defineProperty(globalThis, 'document', prevDocument); else delete globalThis.document;
    core.setLang('ko');
  }
});

test('#790 사전 대체 표시: 고른 말에 없어 ko로 대신 낸 글은 LT41_I18N_FALLBACK_USED 에 남는다', () => {
  const prev = globalThis.LT41_I18N_FALLBACK_USED;
  globalThis.LT41_I18N_FALLBACK_USED = [];
  try {
    core.register('ko', { 'test.fb': '한국어만 {name}' });
    core.register('es', {});
    core.setLang('es');
    assert.equal(core.t('test.fb', { name: '민수' }), '한국어만 민수', '없는 키는 ko 문구로 대신한다');
    assert.deepEqual(globalThis.LT41_I18N_FALLBACK_USED, ['한국어만 민수'], '값을 넣은 최종 글이 기록된다');
    assert.equal(core.t('test.no.such.key'), 'test.no.such.key', '사전에 없는 키는 키 자체를 돌려준다');
    assert.deepEqual(globalThis.LT41_I18N_FALLBACK_USED, ['한국어만 민수'], '없는 키는 기록하지 않는다');
  } finally {
    if (prev === undefined) delete globalThis.LT41_I18N_FALLBACK_USED; else globalThis.LT41_I18N_FALLBACK_USED = prev;
    core.register('ko', ko);
    core.register('en', en);
    core.register('ja', ja);
    core.register('es', es);
    core.register('pt', pt);
    core.register('th', th);
    core.setLang('ko');
  }
});
