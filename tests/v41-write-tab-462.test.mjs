// #462 순간 추가 창: 기본 탭은 설정에서만 바뀐다 · 탭을 오가도 입력 유지 · ＋는 늘 새 순간 · 키보드 · 끌어다 놓기 안내.
// 셸(shell.mjs)이 엮는 순서 그대로 실제 모듈 셋(write-panel·panels·quick-add)을 가짜 DOM에 띄워 흐름으로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {serve} from './helpers/screen-audit.mjs';
import {createTree, addMoment} from '../public/v41/domain.mjs';
// 이름공간으로 가져온다 — 예전 코드(viewportBox 없음)로 되돌려도 시험마다 따로 빨강이 되게.
import * as writePanelModule from '../public/v41/shell/write-panel.mjs';
import {createPanels} from '../public/v41/shell/panels.mjs';
import {createQuickAdd} from '../public/v41/shell/quick-add.mjs';
import {fakeEl, fakeRadioGroup} from './helpers/fake-dom.mjs';

const TREE = {id: 'tree-1', title: '리센느', moments: [
  {id: 'm1', title: '첫 순간', note: '', emotion: '설렘', date: '2026-11-01', url: '', relation: '', parentId: null},
  {id: 'm2', title: '두 번째', note: '기억', emotion: '위로', date: '2026-11-02', url: '', relation: 'next', parentId: 'm1'}
]};
const URL_OK = 'https://www.youtube.com/watch?v=abc12345678';
const {createWritePanel, readWriteTab, writeWriteTab, WRITE_TAB_KEY} = writePanelModule;
const viewportBox = (...args) => {
  assert.equal(typeof writePanelModule.viewportBox, 'function', 'viewportBox가 있다');
  return writePanelModule.viewportBox(...args);
};

class FakeFormData {
  constructor(form) { this.form = form; }
  * [Symbol.iterator]() { for (const [name, control] of Object.entries(this.form.elements || {})) yield [name, String(control?.value ?? '')]; }
}

function fakeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const writes = [];
  return {writes, getItem: key => (store.has(key) ? store.get(key) : null), setItem: (key, value) => { writes.push([key, String(value)]); store.set(key, String(value)); }};
}

function fakeViewport(height = 844) {
  const listeners = {};
  return {height, offsetTop: 0, listeners, addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }, fire(type) { for (const fn of listeners[type] || []) fn(); }};
}

// 셸과 같은 배선: createWritePanel → createPanels(writePanel) → setTabHook → createQuickAdd(resetEditorBaseline).
function shell({storage = fakeStorage(), finePointer = true, viewport = null} = {}) {
  const calls = {apply: [], notify: [], login: []};
  const els = {};
  const $ = id => (els[id] ||= fakeEl({value: '', children: [], style: fakeStyle(), replaceChildren() { this.children = []; }, append(...kids) { this.children.push(...kids); }}));
  function fakeStyle() { const vars = {}; return {vars, setProperty(name, value) { vars[name] = value; }}; }
  const dialog = $('write-panel');
  dialog.open = false;
  dialog.close = () => { dialog.open = false; };
  const form = fakeEl({elements: {}});
  for (const name of ['title', 'note', 'url', 'emotion', 'date', 'relation']) form.elements[name] = fakeEl({value: ''});
  form.reset = () => { for (const control of Object.values(form.elements)) control.value = ''; };
  els['moment-form'] = form;
  // 마크업 기본값(index.html): 수정 전용 묶음은 숨긴 채 시작한다.
  $('moment-management').hidden = true;
  $('parent-management').hidden = true;
  const coverParts = {'[data-media-file]': fakeEl(), '[data-upload-status]': fakeEl(), '[data-stop]': fakeEl()};
  const coverSlot = fakeEl({innerHTML: ''});
  coverSlot.querySelector = sel => coverParts[sel] || null;
  els['tree-form'] = fakeEl({elements: {title: fakeEl({value: ''}), subject: fakeEl({value: ''}), coverMode: fakeRadioGroup(['basic', 'moment', 'design', 'photo']), coverDesign: fakeRadioGroup(['', 'texture-1'])}});
  els['tree-form'].querySelector = sel => (sel === '[data-media-slot]' ? coverSlot : null);

  const saved = {window: globalThis.window, LT41: globalThis.LT41, LTMedia: globalThis.LTMedia, FormData: globalThis.FormData, confirm: globalThis.confirm, LT41Confirm: globalThis.LT41Confirm, document: globalThis.document, queueMicrotask: globalThis.queueMicrotask};
  globalThis.window = globalThis;
  globalThis.LT41 = {tree: TREE, momentId: 'm1'};
  globalThis.LTMedia = {
    describe: url => {
      const value = String(url ?? '');
      const yt = value.match(/youtube\.com\/watch\?v=([\w-]+)/);
      if (yt) return {kind: 'youtube', videoId: yt[1], label: 'YouTube 영상', openUrl: value, loadUrl: `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg`};
      try { const u = new URL(value); return {kind: 'link', label: u.hostname, openUrl: u.href}; } catch { return {kind: value ? 'invalid' : 'none', openUrl: ''}; }
    },
    markup: () => ''
  };
  globalThis.FormData = FakeFormData;
  globalThis.confirm = () => true;
  globalThis.LT41Confirm = {ask: async () => true};
  globalThis.queueMicrotask = fn => fn();
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), querySelectorAll: () => [], addEventListener() {}, createElement: tag => fakeEl({tagName: tag, value: '', children: [], append(...kids) { this.children.push(...kids); }})};

  const member = {status: () => ({phase: 'synced', dirty: false}), snapshot: () => ({owned: true, writable: true, subject: 's1'}), apply: (mode, payload, sel) => { calls.apply.push({mode, payload, sel}); return {treeId: 'tree-1', momentId: 'm9'}; }, state: () => null};
  const write = createWritePanel({$, storage, visualViewport: viewport});
  const panels = createPanels({$, getMember: () => member, getCurrent: () => 'track59-sketchbook.html', getSource: () => 'server', getUploads: () => ({busy: false, reset() {}}), notify: text => calls.notify.push(text), panel: id => $(id).showModal(), openSettingsData() {}, requestClose: id => { $(id).close(); return true; }, show() {}, selection: () => ({treeId: 'tree-1', momentId: globalThis.LT41.momentId}), openFirstJourney() {}, openLoginStart: intent => calls.login.push(intent), writePanel: write});
  write.setTabHook(tab => panels.onWriteTab(tab));
  const quick = createQuickAdd({$, document: globalThis.document, getMember: () => member, getSource: () => 'server', getCurrent: () => 'track59-sketchbook.html', notify: text => calls.notify.push(text), panel: id => $(id).showModal(), openSettingsData() {}, choose() {}, openEditor: (mode, parentId) => panels.openEditor(mode, parentId), resumeMember() {}, resetEditorBaseline: () => panels.startQuickSession(), openLoginStart: intent => calls.login.push(intent), writePanel: write, requestClose: id => { $(id).close(); return true; }, isFinePointer: () => finePointer, fetchImpl: async () => ({ok: false})});
  const restore = () => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } };
  const shown = () => (els['write-easy'].hidden ? 'detailed' : 'easy');
  const submitDetailed = () => els['moment-form'].onsubmit({preventDefault() {}, target: form});
  return {els, $, calls, storage, write, panels, quick, form, dialog, shown, submitDetailed, restore};
}

test('#462 탭만 눌렀다 닫으면 다음에 열 때 기본 탭 그대로다(눌러 본 탭을 기억하지 않는다)', () => {
  for (const setting of [null, 'detailed']) {
    const expected = setting || 'easy';
    const other = expected === 'easy' ? 'detailed' : 'easy';
    const h = shell({storage: fakeStorage(setting ? {[WRITE_TAB_KEY]: setting} : {})});
    try {
      h.quick.openWrite();
      assert.equal(h.shown(), expected, `설정 ${setting}: 처음 열면 설정값 탭`);
      h.els[`write-tab-${other}`].onclick();
      assert.equal(h.shown(), other, '누른 탭은 이번 열림에 바로 보인다');
      // 탭 줄 키보드(→·Home·End)로 옮겨 봐도 마찬가지다.
      h.els['write-tabs'].listeners.keydown.forEach(fn => fn({key: 'End', preventDefault() {}}));
      h.els['write-tabs'].listeners.keydown.forEach(fn => fn({key: 'ArrowLeft', preventDefault() {}}));
      h.els[`write-tab-${other}`].onclick();
      h.dialog.close();
      assert.deepEqual(h.storage.writes, [], '탭을 눌러도 lt41.writeTab을 쓰지 않는다');
      h.quick.openWrite();
      assert.equal(h.shown(), expected, '다시 열면 설정값 탭 그대로');
    } finally { h.restore(); }
  }
});

test('#462 저장까지 해도 기본 탭은 그대로다(자세한 추가 저장·쉬운 추가 담기 모두)', () => {
  const h = shell();
  try {
    h.quick.openWrite();
    h.els['write-tab-detailed'].onclick();
    h.form.elements.note.value = '오늘 무대 마음';
    h.submitDetailed();
    assert.equal(h.calls.apply.at(-1).mode, 'add', '자세한 추가로 저장했다');
    assert.equal(h.dialog.open, false, '저장하면 창이 닫힌다');
    h.quick.openWrite();
    assert.equal(h.shown(), 'easy', '자세한 추가로 저장한 뒤에도 기본 탭(쉬운 추가) 그대로');

    h.els['quick-url'].value = URL_OK;
    h.quick.submitQuick({preventDefault() {}});
    assert.equal(h.calls.apply.at(-1).mode, 'quickAdd', '쉬운 추가로 담았다');
    h.dialog.close();
    h.quick.openWrite();
    assert.equal(h.shown(), 'easy');
    assert.deepEqual(h.storage.writes, [], '저장해도 lt41.writeTab을 쓰지 않는다');
    assert.equal(readWriteTab(h.storage), 'easy');
  } finally { h.restore(); }

  const set = shell({storage: fakeStorage({[WRITE_TAB_KEY]: 'detailed'})});
  try {
    set.quick.openWrite();
    set.els['write-tab-easy'].onclick();
    set.els['quick-url'].value = URL_OK;
    set.quick.submitQuick({preventDefault() {}});
    set.dialog.close();
    set.quick.openWrite();
    assert.equal(set.shown(), 'detailed', '설정이 자세한 추가면 쉬운 추가로 담은 뒤에도 자세한 추가로 연다');
    assert.deepEqual(set.storage.writes, []);
  } finally { set.restore(); }
});

test('#462 설정 "먼저 보일 탭"에서 바꾸면 다음에 열 때 그 탭이다', () => {
  const h = shell();
  try {
    h.quick.openWrite();
    assert.equal(h.shown(), 'easy');
    h.dialog.close();
    // 설정 행(shell.mjs의 data-write-tab 단추)이 부르는 것과 같은 함수다.
    writeWriteTab(h.storage, 'detailed');
    h.quick.openWrite();
    assert.equal(h.shown(), 'detailed', '설정을 바꾸면 그 탭으로 연다');
    h.dialog.close();
    writeWriteTab(h.storage, 'easy');
    h.quick.openWrite();
    assert.equal(h.shown(), 'easy', '되돌리면 다시 쉬운 추가');
  } finally { h.restore(); }

});

test('#462 탭을 오가도 적어 둔 입력은 그대로이고, 쓴 뒤 닫으면 한 번 묻는 판정도 그대로다', () => {
  const h = shell();
  try {
    h.quick.openWrite();
    h.els['quick-url'].value = URL_OK;
    h.els['write-tab-detailed'].onclick();
    assert.equal(h.panels.detailedDirty(), false, '자세한 추가를 보기만 하면 더러움 아님(#453 B)');
    h.form.elements.note.value = '쓰다 만 마음';
    h.els['write-tab-easy'].onclick();
    assert.equal(h.els['quick-url'].value, URL_OK, '쉬운 추가 주소 유지');
    h.els['write-tab-detailed'].onclick();
    assert.equal(h.form.elements.note.value, '쓰다 만 마음', '자세한 추가 마음 유지');
    assert.equal(h.panels.detailedDirty(), true, '쓴 뒤에는 닫을 때 묻는다');
  } finally { h.restore(); }
});

test('#462 ＋ 순간 추가는 늘 새 순간이다 — 직전에 연 "이 순간 수정" 상태로 저장하지 않는다', () => {
  const h = shell();
  try {
    globalThis.LT41.momentId = 'm2';
    h.panels.openEditor('edit');
    assert.equal(h.els['write-panel-title'].textContent, '순간 수정');
    assert.equal(h.els['moment-management'].hidden, false, '수정에는 수정 전용 묶음이 있다');
    h.dialog.close();

    h.quick.openWrite();
    assert.equal(h.els['write-panel-title'].textContent, '순간 추가', '제목은 순간 추가');
    assert.equal(h.els['moment-management'].hidden, true, '수정 전용 묶음(이전 순간 변경·삭제)은 숨는다');
    h.els['write-tab-detailed'].onclick();
    assert.equal(h.form.elements.note.value, '', '수정하던 순간의 마음이 남지 않는다');
    assert.equal(h.form.elements.title.value, '', '수정하던 순간의 제목이 남지 않는다');
    assert.equal(h.panels.detailedDirty(), false, '열기만 하면 더러움 아님');
    h.form.elements.note.value = '새 마음';
    h.submitDetailed();
    assert.equal(h.calls.apply.at(-1).mode, 'add', '수정이 아니라 새 순간으로 저장한다');
  } finally { h.restore(); }
});

test('#2647 후보를 고른 뒤에는 어떤 순서로 열어도 순간 추가에서 삭제 단추를 숨긴다', () => {
  const bus = new EventTarget();
  const prevAdd = globalThis.addEventListener;
  const prevDispatch = globalThis.dispatchEvent;
  globalThis.addEventListener = bus.addEventListener.bind(bus);
  globalThis.dispatchEvent = bus.dispatchEvent.bind(bus);
  const h = shell();
  try {
    const pick = () => globalThis.dispatchEvent(new CustomEvent('lt41-quickadd-pick', {detail: {url: URL_OK}}));
    // 처음 열 때(아직 수정 모드를 연 적이 없음 — 마크업 기본값 그대로)
    pick();
    assert.equal(h.shown(), 'easy', '후보를 고르면 쉬운 추가로 열린다');
    assert.equal(h.els['quick-url'].value, URL_OK, '고른 주소가 칸에 들어 있다');
    h.els['write-tab-detailed'].onclick();
    assert.equal(h.els['delete-moment'].hidden, true, '처음 연 순간 추가에서도 삭제 단추는 숨는다');
    assert.equal(h.panels.editorMode(), 'add');
    // 수정 → 닫고 → 후보 고르기
    h.panels.openEditor('edit');
    assert.equal(h.els['delete-moment'].hidden, false, '수정 모드에서는 삭제 단추가 보인다');
    h.dialog.close();
    pick();
    h.els['write-tab-detailed'].onclick();
    assert.equal(h.els['delete-moment'].hidden, true, '수정을 닫고 후보로 열어도 삭제 단추는 숨는다');
    assert.equal(h.els['write-panel-title'].textContent, '순간 추가', '제목도 순간 추가로 돌아온다');
    // 수정 → 닫지 않고 → 후보 고르기
    h.panels.openEditor('edit');
    assert.equal(h.els['delete-moment'].hidden, false, '수정 모드에서는 삭제 단추가 보인다');
    pick();
    h.els['write-tab-detailed'].onclick();
    assert.equal(h.els['delete-moment'].hidden, true, '수정을 닫지 않고 후보로 열어도 삭제 단추는 숨는다');
    assert.equal(h.els['write-panel-title'].textContent, '순간 추가', '제목도 순간 추가로 돌아온다');
    assert.equal(h.panels.editorMode(), 'add');
  } finally {
    h.restore();
    if (prevAdd === undefined) delete globalThis.addEventListener; else globalThis.addEventListener = prevAdd;
    if (prevDispatch === undefined) delete globalThis.dispatchEvent; else globalThis.dispatchEvent = prevDispatch;
  }
});

test('#462 키보드: 보이는 화면 높이·위치를 창에 넘긴다(모바일 CSS가 쓴다)', async () => {
  assert.equal(viewportBox(null), null);
  assert.equal(viewportBox({height: 0}), null);
  assert.deepEqual(viewportBox({height: 507.6, offsetTop: -3}), {top: 0, height: 508});
  assert.deepEqual(viewportBox({height: 480, offsetTop: 41.2}), {top: 41, height: 480});
  const viewport = fakeViewport(844);
  const h = shell({viewport});
  try {
    const vars = h.dialog.style.vars;
    assert.equal(vars['--lt-vv-h'], '844px', '처음에는 화면 전체');
    viewport.height = 508;
    viewport.fire('resize');
    assert.equal(vars['--lt-vv-h'], '508px', '키보드가 올라오면 보이는 높이로 줄어든다');
    viewport.offsetTop = 30;
    viewport.fire('scroll');
    assert.equal(vars['--lt-vv-top'], '30px', '보이는 화면이 밀리면 창도 따라간다');
    // 사건 없이 보이는 화면만 바뀐 채로 열어도(주소창·키보드) 창 위끝이 옛 값으로 남지 않는다.
    viewport.height = 500;
    viewport.offsetTop = 44;
    h.write.open('detailed');
    assert.equal(vars['--lt-vv-h'], '500px', '패널 열기 때 다시 읽는다');
    assert.equal(vars['--lt-vv-top'], '44px', '패널 열기 때 위끝도 다시 읽는다');
    h.dialog.close();
    viewport.height = 620;
    viewport.offsetTop = 12;
    await h.panels.openEditor('edit', 'm1');
    assert.equal(vars['--lt-vv-h'], '620px', '수정 창 열기 때도 다시 읽는다');
    assert.equal(vars['--lt-vv-top'], '12px', '수정 창 열기 때도 위끝을 다시 읽는다');
  } finally { h.restore(); }
  const css = readFileSync(new URL('../public/v41/shell.css', import.meta.url), 'utf8');
  const mobile = css.slice(css.indexOf('@media(max-width:780px){\n /* 이슈 462'));
  assert.match(mobile, /#write-panel\{inset:var\(--lt-vv-top,0px\) 0 auto 0;[^}]*height:var\(--lt-vv-h,100dvh\)/, '창 높이는 보이는 화면을 따른다');
  assert.match(mobile, /\.quick-submit\{position:sticky;bottom:/, '담기 단추는 창 아래에 붙는다');
  assert.match(mobile, /#moment-form>\.button-row\{position:sticky;bottom:0;/, '저장하기·취소는 창 아래에 붙는다');
  assert.match(mobile, /\.write-tabs \[role=tab\]\{min-height:44px\}/, '탭 누름 영역 44px');
  assert.match(mobile, /\.quick-preview\[data-state=empty\]\{display:flex;height:120px\}/, '주소를 넣기 전 빈 미리보기 칸은 120px로 낮게 보여 준다');
  assert.match(css, /#write-panel>\.panel-heading\{padding-top:env\(safe-area-inset-top,0px\)\}/, '노치 기기에서 제목 줄이 안전 영역 아래로 내려간다');
});

test('#462 끌어다 놓기를 못 하는 기기에서는 끌어다 놓기 안내를 보이지도 읽지도 않는다', () => {
  const touch = shell({finePointer: false});
  try {
    assert.equal(touch.els['quick-hint'].hidden, true, '휴대폰·터치에서는 숨긴다');
    assert.equal(touch.els['quick-url'].getAttribute('aria-describedby'), null, '설명 연결도 뗀다');
  } finally { touch.restore(); }
  const mouse = shell({finePointer: true});
  try {
    assert.equal(mouse.$('quick-hint').hidden, false, '마우스 컴퓨터는 그대로 보인다');
  } finally { mouse.restore(); }
});

test('#462 문구: 입력 칸 안내·용량 한 줄·중복 안내 하나·수정 전용 묶음 기본 숨김', () => {
  const html = readFileSync(new URL('../public/v41/index.html', import.meta.url), 'utf8');
  const upload = readFileSync(new URL('../public/v41/private-upload.mjs', import.meta.url), 'utf8');
  const panelsSource = readFileSync(new URL('../public/v41/shell/panels.mjs', import.meta.url), 'utf8');
  // #1960: 용량·권리 안내 한 줄은 화면 정본 모듈로 옮겼다 — 그 모듈까지 함께 세어 한 번만 보이는지 본다.
  const limitsSource = readFileSync(new URL('../public/v41/media-limits.mjs', import.meta.url), 'utf8');
  const writePanel = html.slice(html.indexOf('<dialog id="write-panel"'), html.indexOf('</dialog>', html.indexOf('<dialog id="write-panel"')));
  const momentSlot = upload.slice(upload.indexOf(':`<span class="file-pick">'));
  assert.equal((writePanel + momentSlot + limitsSource).split('사진은 나만 볼 수 있어요').length - 1, 1, '순간 추가 창에서 "사진은 나만 볼 수 있어요"는 한 번만');
});

// ─── 이슈 970: 쓰기 창 탭을 실제 브라우저에서 잰다(390·1440) ───
// 탭을 오가도 입력값 유지, 방향키·Home·End로 탭과 초점이 함께 이동, aria-selected·tabindex·
// 패널 보임이 서로 맞는지를 실제 화면에서 본다. 위 가짜 DOM 흐름은 모듈 수준에서 같은 약속을 확인한다.
// LT_970_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패). 운영 API·운영 계정 없이 가짜 작업장만 쓴다.
const REQUIRE970 = process.env.LT_970_REQUIRE === '1';
let chromium970, skip970 = false;
try {
  ({chromium: chromium970} = await import('playwright'));
  if (!existsSync(chromium970.executablePath())) skip970 = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip970 = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }

function tree970() {
  let t = createTree({subject: '시험', title: '시험 트리', note: '', emotion: '설렘', date: '2026-11-18', url: ''}, '2026-11-18T00:00:00Z');
  t = addMoment(t, {title: '둘째 순간', note: '', emotion: '설렘', date: '2026-11-18', url: ''}, t.moments[0].id, '2026-11-18T00:01:00Z');
  return t;
}

test('970 실행: 쓰기 창 탭 — 입력 유지·방향키 이동·aria-selected (390·1440)', {skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 180000}, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium970.launch({headless: true});
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width, height: width === 390 ? 844 : 900}, reducedMotion: 'reduce'});
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>'}));
      await ctx.route('**/api/**', (r) => r.fulfill({status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}'}));
      const state = {version: 1, trees: [tree970()], prefs: {}};
      await ctx.route('**/api/workspace**', (r) => r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z'})}));
      const page = await ctx.newPage();
      await page.goto(`${origin}/v41/?account=1`, {waitUntil: 'load', timeout: 60000});
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, {timeout: 20000});
      // 첫 화면에서는 ＋가 가운데만 남으므로(#1084) 쓰기 창은 다른 화면 입구로 연다.
      await page.evaluate(() => { location.hash = '#shelf'; });
      const entry = await page.evaluate(() => {
        const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
        if (vis(document.getElementById('write-menu'))) return '#write-menu';
        if (vis(document.getElementById('mobile-add'))) return '#mobile-add';
        return null;
      });
      assert.ok(entry, `${width}: 순간 추가 입구가 보인다`);
      await page.click(entry);
      await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, {timeout: 10000});

      const tabState = () => page.evaluate(() => ({
        easySel: document.getElementById('write-tab-easy').getAttribute('aria-selected'),
        findSel: document.getElementById('write-tab-find').getAttribute('aria-selected'),
        detSel: document.getElementById('write-tab-detailed').getAttribute('aria-selected'),
        easyHidden: document.getElementById('write-easy').hidden,
        findHidden: document.getElementById('write-find').hidden,
        detHidden: document.getElementById('write-detailed').hidden,
        easyTab: document.getElementById('write-tab-easy').tabIndex,
        findTab: document.getElementById('write-tab-find').tabIndex,
        detTab: document.getElementById('write-tab-detailed').tabIndex,
        focus: document.activeElement?.id || ''
      }));
      const assertTab = async (want, label) => {
        const s = await tabState();
        assert.equal(s.easySel, String(want === 'easy'), `${width}: ${label} — 쉬운 추가 aria-selected`);
        assert.equal(s.findSel, String(want === 'find'), `${width}: ${label} — 찾아서 추가 aria-selected`);
        assert.equal(s.detSel, String(want === 'detailed'), `${width}: ${label} — 자세한 추가 aria-selected`);
        assert.equal(s.easyHidden, want !== 'easy', `${width}: ${label} — 쉬운 추가 패널 보임`);
        assert.equal(s.findHidden, want !== 'find', `${width}: ${label} — 찾아서 추가 패널 보임`);
        assert.equal(s.detHidden, want !== 'detailed', `${width}: ${label} — 자세한 추가 패널 보임`);
        assert.equal(s.easyTab, want === 'easy' ? 0 : -1, `${width}: ${label} — 쉬운 추가 tabindex`);
        assert.equal(s.findTab, want === 'find' ? 0 : -1, `${width}: ${label} — 찾아서 추가 tabindex`);
        assert.equal(s.detTab, want === 'detailed' ? 0 : -1, `${width}: ${label} — 자세한 추가 tabindex`);
        return s;
      };

      // 처음 열면 쉬운 추가(설정값 없음).
      await assertTab('easy', '처음 열림');
      // 값을 적고 탭을 오간다 — 적은 값이 따라온다.
      await page.fill('#quick-url', URL_OK);
      await page.click('#write-tab-detailed');
      await assertTab('detailed', '자세한 추가 누름');
      // #1097: 제목은 접히지 않아 바로 적는다.
      await page.fill('#moment-form [name="title"]', '쓰기 창 제목');
      await page.fill('#moment-form [name="note"]', '쓰기 창 마음');
      await page.click('#write-tab-easy');
      await assertTab('easy', '쉬운 추가 되돌아옴');
      assert.equal(await page.inputValue('#quick-url'), URL_OK, `${width}: 탭을 다녀와도 쉬운 추가 주소 유지`);
      await page.click('#write-tab-detailed');
      assert.equal(await page.inputValue('#moment-form [name="title"]'), '쓰기 창 제목', `${width}: 탭을 다녀와도 제목 유지`);
      assert.equal(await page.inputValue('#moment-form [name="note"]'), '쓰기 창 마음', `${width}: 탭을 다녀와도 마음 유지`);

      // 방향키·Home·End: 탭과 초점이 함께 움직인다.
      await page.click('#write-tab-easy');
      await page.focus('#write-tab-easy');
      await page.keyboard.press('ArrowRight');
      let s = await assertTab('find', 'ArrowRight');
      assert.equal(s.focus, 'write-tab-find', `${width}: ArrowRight는 초점도 옮긴다`);
      await page.keyboard.press('ArrowRight');
      s = await assertTab('detailed', '두 번 ArrowRight');
      assert.equal(s.focus, 'write-tab-detailed', `${width}: 찾아서 추가 다음은 자세한 추가`);
      await page.keyboard.press('ArrowLeft');
      s = await assertTab('find', 'ArrowLeft');
      assert.equal(s.focus, 'write-tab-find', `${width}: 자세한 추가에서 찾아서 추가로 돌아간다`);
      await page.keyboard.press('ArrowLeft');
      s = await assertTab('easy', '두 번 ArrowLeft');
      assert.equal(s.focus, 'write-tab-easy', `${width}: 찾아서 추가에서 쉬운 추가로 돌아간다`);
      await page.keyboard.press('End');
      s = await assertTab('detailed', 'End');
      assert.equal(s.focus, 'write-tab-detailed', `${width}: End는 자세한 추가`);
      await page.keyboard.press('Home');
      s = await assertTab('easy', 'Home');
      assert.equal(s.focus, 'write-tab-easy', `${width}: Home은 쉬운 추가`);
      // 키보드로 오간 뒤에도 값은 그대로다.
      assert.equal(await page.inputValue('#quick-url'), URL_OK, `${width}: 키보드 이동 뒤에도 주소 유지`);
      await page.click('#write-tab-detailed');
      assert.equal(await page.inputValue('#moment-form [name="note"]'), '쓰기 창 마음', `${width}: 키보드 이동 뒤에도 마음 유지`);
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// #1852 browser regression: one browser; four viewport/theme combinations; no production writes.
test('#1852 draft matrix: add, edit, discard, logout, pagehide, layout', {skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1' : false, timeout: 180000}, async () => {
  const {mkdirSync,writeFileSync} = await import('node:fs');
  const {join} = await import('node:path');
  const outDir = process.env.LT_1852_CAPTURE_DIR || '';
  if (outDir) mkdirSync(outDir, {recursive:true});
  const server = await serve();
  let browser = null;
  const rows = [];
  try {
    browser = await chromium970.launch({headless:true});
    const origin = 'http://127.0.0.1:' + server.address().port;
    for (const width of [390,1440]) for (const theme of ['night','garden']) {
      const height = width === 390 ? 844 : 900;
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
      try {
        await ctx.addInitScript(value => {try{localStorage.setItem('lt41.theme',value)}catch{}},theme);
        let subject = 'test-account-a';
        const state = {version:1,trees:[tree970()],prefs:{}};
        await ctx.route('**/api/**',route => route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
        // 실제 서버 모양: 계정별 보관, 적은 대로 개정 증가, 옛 개정 저장은 409, 성공 답은 본문 없이 개정만.
        const workspaceBySubject = new Map();
        await ctx.route('**/api/workspace**', async route => {
          if (!subject) return route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:{code:'login_required'}})});
          let entry = workspaceBySubject.get(subject);
          if (!entry) { entry = {revision:1,state:JSON.parse(JSON.stringify(state))}; workspaceBySubject.set(subject,entry); }
          const req = route.request();
          if (req.method() === 'PUT') {
            let body = {}; try { body = req.postDataJSON() || {}; } catch { body = {}; }
            if (Number.isSafeInteger(body.expectedRevision) && body.expectedRevision !== entry.revision) {
              return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:{code:'revision_conflict',message:'다른 곳에서 먼저 저장했어요.',currentRevision:entry.revision}})});
            }
            if (body.state && typeof body.state === 'object') entry.state = body.state;
            entry.revision += 1;
            return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({revision:entry.revision,savedAt:'2026-11-18T09:00:00.000Z'})});
          }
          return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({revision:entry.revision,state:entry.state,subject,writeSubjectBound:true,savedAt:'2026-11-18T09:00:00.000Z'})});
        });
        await ctx.route('**://i.ytimg.com/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'}));
        const page = await ctx.newPage();
        const field = name=>page.locator('#moment-form [name="' + name + '"]');
        const draftKeys=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('lt41.momentDraft.')));
        async function visit(reload=false) {
          if (reload) await page.reload({waitUntil:'load'});
          else await page.goto(origin+'/v41/?account=1#shelf',{waitUntil:'load'});
          await page.waitForFunction(()=>!!window.LT41?.trees?.length);
          assert.equal(await page.evaluate(()=>localStorage.getItem('lt41.theme')),theme);
        }
        async function openAdd(reload=false) {
          await visit(reload);
          await page.locator('#write-menu:visible, #mobile-add:visible').first().click();
          await page.locator('#write-panel[open]').waitFor();
          await page.locator('#write-tab-detailed').click();
        }
        async function openEdit(reload=false) {
          await visit(reload);
          // Actual same-origin frame message accepted by the shell, without assuming the shelf has finished painting.
          const frameElement = await page.locator('#view').elementHandle();
          assert.ok(frameElement, 'frame entry exists');
          const frame = await frameElement.contentFrame();
          assert.ok(frame, 'frame is attached');
          await frame.evaluate(({treeId,momentId})=>parent.postMessage({type:'lt41-write',mode:'edit',treeId,momentId},parent.location.origin),{
            treeId:state.trees[0].id,momentId:state.trees[0].moments[0].id
          });
          await page.locator('#write-panel[open]').waitFor();
          assert.equal(await page.locator('#write-panel-title').textContent(),'순간 수정');
        }
        async function assertPrompt(label) {
          const question=page.getByText('쓰던 내용을 이어서 쓸까요?',{exact:true});
          await question.waitFor();
          const boxes=await page.locator('#moment-draft-prompt button').evaluateAll(items=>items.map(item=>{
            const r=item.getBoundingClientRect();
            return {text:item.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height};
          }));
          assert.equal(boxes.length,2,label+': two buttons');
          for(const b of boxes){
            assert.ok(b.w>=44&&b.h>=44,JSON.stringify({label,problem:'44px',box:b}));
            assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=innerWidthSafe()+0&&b.y+b.h<=height+1,JSON.stringify({label,problem:'viewport',box:b,width,height}));
          }
          const [a,b]=boxes;
          const intersection=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
          assert.equal(intersection,0,label+': no button overlap');
          return boxes;
        }
        function innerWidthSafe(){return width;}
        async function screenshot(label) {
          if (!outDir) return;
          await page.screenshot({path:join(outDir,theme+'-'+width+'x'+height+'-'+label+'.png')});
        }
        async function fill() {
          await field('title').fill('saved title');
          await field('note').fill('saved note');
          // #2629: 감정은 드롭메뉴로 고른다(기본 select는 값 운송용으로 숨긴다).
          await page.locator('#emotion-select-trigger').click();
          await page.getByRole('option', { name: '위로', exact: true }).click();
          await page.locator('#media-change-toggle').click();
          await field('url').fill(URL_OK);
          await field('startSeconds').fill('00:12');
          await field('endSeconds').fill('00:23');
        }
        async function verifyRestored(label) {
          const want={title:'saved title',note:'saved note',emotion:'위로',url:URL_OK,startSeconds:'00:12',endSeconds:'00:23'};
          for(const [name,value] of Object.entries(want)) assert.equal(await field(name).inputValue(),value,label+': '+name);
        }
        async function assertDraftCount(value,label) { assert.equal((await draftKeys()).length,value,label); }
        async function cancel() {
          await page.locator('#editor-cancel').click();
          const yes=page.locator('#lt-close-confirm-yes');
          if (await yes.isVisible()) await yes.click();
          await page.locator('#write-panel[open]').waitFor({state:'hidden'});
        }
        await openAdd();
        await fill();
        await page.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));dispatchEvent(new Event('pagehide'));});
        await assertDraftCount(1,'add pagehide persists');
        await openAdd(true);
        await assertPrompt('add');
        await screenshot('add-prompt');
        await page.getByRole('button',{name:'이어 쓰기',exact:true}).click();
        await verifyRestored('add');
        await page.locator('#moment-form button[type=submit]').click();
        await page.locator('#write-panel[open]').waitFor({state:'hidden'});
        await assertDraftCount(0,'add saved clears');

        await openAdd(true);
        await field('note').fill('cancel this');
        await cancel();
        await assertDraftCount(0,'add cancel clears');

        await openAdd(true);
        await field('note').fill('discard this');
        await openAdd(true);
        await assertPrompt('add discard');
        await page.getByRole('button',{name:'버리기',exact:true}).click();
        assert.equal(await field('note').inputValue(),'','add discarded note');
        await assertDraftCount(0,'add discard clears');
        await cancel();

        await openAdd(true);
        await field('note').fill('account A private');
        await assertDraftCount(1,'account A draft exists');
        subject='test-account-b';
        await openAdd(true);
        assert.equal(await page.getByText('쓰던 내용을 이어서 쓸까요?',{exact:true}).count(),0,'account B no prompt');
        assert.equal(await field('note').inputValue(),'','account B no private text');
        await cancel();
        subject=null;
        await page.reload({waitUntil:'load'});
        await page.evaluate(()=>{
          const e=[...document.querySelectorAll('#write-menu,#mobile-add,#home-add')].find(el=>el.getClientRects().length&&getComputedStyle(el).display!=='none');
          e?.click();
        });
        assert.equal(await page.locator('#write-panel[open]').count(),0,'guest cannot edit');
        assert.equal(await page.getByText('쓰던 내용을 이어서 쓸까요?',{exact:true}).count(),0,'guest no draft prompt');
        await assertDraftCount(1,'guest cannot erase account A draft');

        subject='test-account-b';
        await openEdit(true);
        await fill();
        await page.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));dispatchEvent(new Event('pagehide'));});
        await assertDraftCount(2,'edit visibility/pagehide persists');
        await openEdit(true);
        await assertPrompt('edit');
        await screenshot('edit-prompt');
        await page.getByRole('button',{name:'이어 쓰기',exact:true}).click();
        await verifyRestored('edit');
        await page.locator('#moment-form button[type=submit]').click();
        await page.locator('#write-panel[open]').waitFor({state:'hidden'});
        await assertDraftCount(1,'edit save only removes B edit');

        await openEdit(true);
        await field('note').fill('edit cancel');
        await cancel();
        await assertDraftCount(1,'edit cancel clears');

        await openEdit(true);
        await field('note').fill('edit discard');
        await openEdit(true);
        await assertPrompt('edit discard');
        await page.getByRole('button',{name:'버리기',exact:true}).click();
        // 저장→편집→버림 순서: 버린 뒤 원문은 마지막으로 저장한 메모다(처음 비품 메모가 아니다).
        assert.equal(await field('note').inputValue(),'saved note','edit discard original note');
        await assertDraftCount(1,'edit discard clears');
        await cancel();

        // Two tabs on one browser profile must not overwrite a newer draft.
        if (width===390 && theme==='night') {
          await openAdd(true);
          await field('note').fill('first tab');
          const second=await ctx.newPage();
          try {
            async function openInSecond(reload=false) {
              if (reload) await second.reload({waitUntil:'load'});
              else await second.goto(origin+'/v41/?account=1#shelf',{waitUntil:'load'});
              await second.waitForFunction(()=>!!window.LT41?.trees?.length);
              await second.locator('#write-menu:visible, #mobile-add:visible').first().click();
              await second.locator('#write-panel[open]').waitFor();
              await second.locator('#write-tab-detailed').click();
            }
            await openInSecond();
            await second.getByRole('button',{name:'이어 쓰기',exact:true}).click();
            await second.locator('#moment-form [name="note"]').fill('second tab');
            await field('note').fill('stale first tab');
            await openInSecond(true);
            await second.getByRole('button',{name:'이어 쓰기',exact:true}).click();
            assert.equal(await second.locator('#moment-form [name="note"]').inputValue(),'second tab','stale tab cannot overwrite');
            await second.locator('#editor-cancel').click();
            await second.locator('#lt-close-confirm-yes').click();
          } finally {await second.close();}
        }
        if (width===390 && theme==='night') {
          await page.evaluate(()=>{
            for(const k of Object.keys(localStorage).filter(k=>k.startsWith('lt41.momentDraft.')))localStorage.removeItem(k);
            for(let i=0;i<30;i++)localStorage.setItem('lt41.momentDraft.cap'+i,JSON.stringify({owner:'other',fields:{note:'other draft'}}));
          });
          await openAdd(true);
          await field('note').fill('overflow content');
          await page.getByText('임시 보관 공간이 가득 찼어요.',{exact:false}).waitFor();
          await assertDraftCount(30,'cap preserved');
          await screenshot('draft-cap-notice');
          await cancel();
        }
        const row={width,height,theme,add:'PASS',edit:'PASS',discard:'PASS',cancel:'PASS',range:'PASS',guest:'PASS',switchAccount:'PASS',pagehide:'PASS',prompt:'PASS',cap:width===390&&theme==='night'?'PASS':'covered separately'};
        rows.push(row);
        console.log('MATRIX_1852 '+JSON.stringify(row));
      } finally {await ctx.close();}
    }
    if (outDir) writeFileSync(join(outDir,'results.json'),JSON.stringify(rows,null,2),'utf8');
  } finally {
    if (browser) await browser.close();
    await new Promise(done=>server.close(done));
  }
});

test('#1852 30 item cap warns without replacing stored drafts', async () => {
  const {createMomentDraft,MOMENT_DRAFT_PREFIX,MOMENT_DRAFT_LIMIT} = await import('../public/v41/shell/moment-draft.mjs');
  const saved=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const storage=Object.fromEntries(Array.from({length:MOMENT_DRAFT_LIMIT},(_,i)=>[MOMENT_DRAFT_PREFIX+'other'+i,JSON.stringify({owner:'other',fields:{note:'private'}})]));
  Object.defineProperties(storage,{
    getItem:{value:key=>Object.hasOwn(storage,key)?storage[key]:null},
    setItem:{value:(key,value)=>{storage[key]=String(value);}},
    removeItem:{value:key=>{delete storage[key];}},
    length:{get:()=>Object.keys(storage).length}
  });
  const messages=[],listeners={};
  const form={elements:{title:{value:''},note:{value:''}},addEventListener:(name,fn)=>listeners[name]=fn};
  const dialog={open:true,addEventListener(){}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  try{
    const draft=createMomentDraft({form,dialog,subject:()=> 'account',sync() {},notify:m=>messages.push(m)});
    draft.begin('account','tree','add','');
    form.elements.note.value='extra draft';
    listeners.input();
    assert.equal(Object.keys(storage).length,MOMENT_DRAFT_LIMIT);
    assert.ok(messages.some(m=>m.includes('임시 보관 공간이 가득 찼어요.')),'limit notice presented');
    draft.end();
  } finally {
    if(saved)Object.defineProperty(globalThis,'localStorage',saved);
    else delete globalThis.localStorage;
  }
});
