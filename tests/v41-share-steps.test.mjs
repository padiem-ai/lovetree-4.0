import test from 'node:test';
import assert from 'node:assert/strict';
// #369 1~4: 공유 창의 단계 표시·링크 만들기 이유·복사 안내·둘러보기 스위치·공개 범위 접기.
import fs from 'node:fs';
import { createMessages } from '../public/v41/shell/messages.mjs';

const html = fs.readFileSync(new URL('../public/v41/index.html', import.meta.url), 'utf8');
const shareHtml = html.slice(html.indexOf('<dialog id="share-panel"'), html.indexOf('</dialog>', html.indexOf('<dialog id="share-panel"')));

function fakeElement(extra = {}) {
  const node = {
    value: '', textContent: '', hidden: false, open: false, disabled: false, checked: false,
    children: [], attrs: {}, dataset: {},
    addEventListener(type, fn) { this.listeners = this.listeners || {}; this.listeners[type] = fn; },
    setAttribute(name, value) { this.attrs[name] = value; },
    getAttribute(name) { return this.attrs[name] ?? null; },
    replaceChildren() { this.children = []; },
    append(...kids) { this.children.push(...kids); },
    select() { this.selected = true; },
    focus() { this.focused = true; },
    click() { this.clicked = (this.clicked || 0) + 1; },
    close() { this.open = false; },
    showModal() { this.open = true; },
    querySelector: () => fakeElement(),
    querySelectorAll: () => []
  };
  return Object.assign(node, extra);
}

function shareHarness({ confirmAnswer = true, clipboard = null, visibilityAnswer = null, discoverAnswer = false, visibility = 'public', activeShare = false, shareRows = null, listWait = null, revokeAnswer = null } = {}) {
  const saved = {window: globalThis.window, document: globalThis.document, location: globalThis.location, addEventListener: globalThis.addEventListener, confirm: globalThis.confirm, LT41Confirm: globalThis.LT41Confirm};
  for (const key of ['window', 'document', 'location', 'addEventListener', 'confirm']) delete globalThis[key];
  const els = {};
  const events = {};
  const calls = {notify: [], panels: [], confirm: []};
  const requests = [];
  const remembered = [];
  globalThis.addEventListener = (type, fn) => { events[type] = fn; };
  globalThis.location = {origin: 'https://lovetree-4-0.pages.dev', hostname: 'lovetree-4-0.pages.dev', hash: ''};
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), createElement: () => fakeElement(), querySelectorAll: () => []};
  globalThis.confirm = () => confirmAnswer;
  globalThis.LT41Confirm = {ask: async (message, options) => { calls.confirm.push([message, options]); return confirmAnswer; }};
  if (clipboard) Object.defineProperty(globalThis, 'navigator', {value: {clipboard}, configurable: true});
  globalThis.window = {LT41: {tree: {id: 'tree1', title: '윤슬', moments: [{id: 'm1', title: '첫 순간'}]}, momentId: 'm1', trees: [{id: 'tree1', moments: [{id: 'm1'}]}]}};
  els['community-panel'] = fakeElement();
  els['community-menu'] = fakeElement();
  els['account-entry'] = fakeElement();
  els['view'] = fakeElement();
  const shareSteps = [1, 2, 3].map(step => fakeElement({dataset: {step: String(step)}}));
  els['share-steps'] = fakeElement({children: shareSteps});
  els['share-create-reason'] = fakeElement({textContent: '먼저 미리보기를 확인해 주세요.'});
  const member = {snapshot: () => ({owned: true, writable: true, dirty: false})};
  const discoverNow = {discover: discoverAnswer, has: false}; // has=false = 아직 서버 값을 못 본 상태(null)
  let visibilityReads = 0, discoverReads = 0;
  const shareApi = {
    preview: async payload => { requests.push(['preview', payload]); return {ok: true, preview: {previewToken: 'tok-1', tree: {title: '윤슬', moments: [{title: '첫 순간', emotion: '설렘', date: '2026-11-01'}]}}}; },
    create: async payload => { requests.push(['create', payload]); return {ok: true, share: {id: 'share-1', view: 'book'}, treeId: 'tree1', visibility: 'private', discover: discoverAnswer}; },
    list: async () => { if(listWait)await listWait; return {ok: true, shares: shareRows ?? (activeShare ? [{id: 'share-1', treeId: 'tree1', status: 'active', view: 'book', createdAt: '2026-11-12T09:00:00Z', discoverable: false}] : [])}; },
    setDiscoverable: async (id, next) => { requests.push(['discoverable', id, next]); return {ok: true}; },
    setTreeVisibility: async (treeId, nextVisibility) => { requests.push(['visibility', treeId, nextVisibility]); return visibilityAnswer ?? {ok: true}; },
    getTreeVisibility: async () => { visibilityReads += 1; return {ok: true, visibility}; },
    getTreeDiscover: async () => { discoverReads += 1; return {ok: true, discover: discoverNow.discover}; },
    setTreeDiscover: async (treeId, next) => { requests.push(['discover', treeId, next]); discoverNow.discover = next === true; return {ok: true}; }, // 261116 결정 — 스위치가 쓰는 discover 한 벌
    revoke: async id => { requests.push(['revoke', id]); const answer = revokeAnswer ?? {ok: true}; if (answer.discoverStopped === true) discoverNow.discover = false; return answer; }
  };
  const messages = createMessages({
    $: id => (els[id] ||= fakeElement()),
    getCurrent: () => 'track59-sketchbook.html',
    setCurrent: () => {},
    getModel: () => globalThis.window.LT41,
    getSource: () => 'server',
    getMember: () => member,
    shareApi,
    discoverOf: treeId => discoverNow.has ? discoverNow.discover : null,
    rememberDiscover: (treeId, value, listed, pending) => { discoverNow.has = true; discoverNow.discover = value === true; remembered.push([treeId, value, listed, pending]); },
    notify: text => calls.notify.push(text),
    panel: id => { calls.panels.push(id); (els[id] ||= fakeElement()).open = true; },
    show: () => {},
    links: () => {},
    writeLocation: () => {},
    choose: () => {},
    openEditor: () => {},
    openLoginStart: () => {},
    openAccountMenu: () => {},
    sample: () => {},
    applyTheme: () => {},
    paintThemeControls: () => {},
    viewForFile: file => (file === 'track59-sketchbook.html' ? 'book' : 'home'),
    exampleTree: {id: 'example', moments: []},
    journey: {}
  });
  return {
    messages, els, calls, requests, remembered, shareSteps,
    readCounts: () => ({visibilityReads, discoverReads}),
    stage: () => shareSteps.map(li => li.dataset.state).join(','),
    next: () => els['share-next'].textContent,
    reason: () => ({hidden: els['share-create-reason'].hidden, text: els['share-create-reason'].textContent}),
    restore: () => {
      for (const key of Object.keys(saved)) { if (saved[key] === undefined) delete globalThis[key]; else globalThis[key] = saved[key]; }
      if (clipboard) delete globalThis.navigator;
    }
  };
}

test('공유 창을 열면 1단계(고르기)가 현재이고, 링크 만들기가 막힌 이유를 버튼 옆에 보여 준다', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    assert.equal(h.calls.panels.at(-1), 'share-panel');
    assert.equal(h.stage(), 'current,todo,todo', '① 고르기가 현재');
    assert.match(h.next(), /고른 뒤/);
    assert.equal(h.reason().hidden, false, '이유 문구가 보인다');
    assert.equal(h.reason().text, '먼저 미리보기를 확인해 주세요.');
  } finally { h.restore(); }
});

test('#2962 이미 공유 주소가 있는 트리도 공개 여부·둘러보기 소개 칸을 첫 화면에 바로 보여 준다', async () => {
  const h = shareHarness({ activeShare: true });
  try {
    await h.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.els['share-current'].hidden, false, '지금 주소가 보인다');
    assert.equal(h.els['share-visibility'].hidden, false, '공개 여부·둘러보기 소개 칸이 보인다');
    assert.equal(h.els['share-intro'].hidden, false, '공유 안내 줄도 보인다');
    assert.equal(h.els['share-steps'].hidden, true, '새 주소 단계는 새 주소를 만들 때만');
    assert.equal(h.els['share-form'].hidden, true, '새 주소 폼도 숨김');
    assert.equal(h.els['share-start-new'].hidden, false, '새 주소 만들기는 따로');
    await h.els['share-start-new'].onclick();
    assert.equal(h.els['share-visibility'].hidden, false, '새 주소 만들기로 가도 공개·소개 칸은 그대로');
    assert.equal(h.els['share-steps'].hidden, false, '새 주소를 만들 때 단계가 나타난다');
    assert.equal(h.els['share-form'].hidden, false);
    assert.equal(h.els['share-start-new'].hidden, true, '새 주소를 만드는 동안 새 주소 단추는 숨는다');
  } finally { h.restore(); }
});

test('미리보기를 확인하면 3단계(링크 만들기)가 현재가 되고 이유 문구가 숨는다', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    assert.equal(h.stage(), 'done,done,current', '①②는 끝, ③이 현재');
    assert.match(h.next(), /링크를 만들어 주세요/);
    assert.equal(h.reason().hidden, true, '누를 수 있으면 이유 문구는 숨는다');
  } finally { h.restore(); }
});

test('선택을 바꾸면 단계가 고르기로 돌아가고 이유 문구가 다시 보인다', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    h.els['share-view'].onchange();
    assert.equal(h.stage(), 'current,todo,todo');
    assert.equal(h.reason().hidden, false);
  } finally { h.restore(); }
});

test('링크를 만들면 열어 보기 주소가 채워진다(#538: 둘러보기 스위치는 자동 소개로 정리됐다)', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    const readsBeforeCreate = h.readCounts();
    await h.els['share-create'].onclick();
    assert.deepEqual(h.readCounts(), readsBeforeCreate, '생성 응답의 상태를 쓰고 같은 값을 다시 조회하지 않는다');
    assert.equal(h.els['share-vis-private'].getAttribute('aria-checked'), 'true', '응답의 나만 보기 상태를 그린다');
    assert.equal(h.els['share-vis-public'].getAttribute('aria-checked'), 'false');
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'true', '응답의 둘러보기 꺼짐을 유지한다');
    assert.match(h.els['share-feedback'].textContent, /공개 상태와 둘러보기 설정은 그대로/);
    assert.equal(h.els['share-open'].href, 'https://lovetree-4-0.pages.dev/t/share-1');
    assert.equal(h.els['share-open'].hidden, false);
    assert.equal(h.els['share-reel-open'].href, 'https://lovetree-4-0.pages.dev/t/share-1?reel=1', '#2251: 만든 공유의 릴 주소를 채운다');
    assert.equal(h.els['share-reel-copy'].dataset.url, 'https://lovetree-4-0.pages.dev/t/share-1?reel=1');
    assert.equal(h.stage(), 'done,done,done', '세 단계 모두 끝');
    assert.match(h.next(), /복사하거나 열어 보세요/);
  } finally { h.restore(); }
});

test('복사하면 복사했어요 안내를 role=status 자리에 띄운다', async () => {
  const h = shareHarness({clipboard: {writeText: async () => {}}});
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    await h.els['share-create'].onclick();
    await h.els['share-copy'].onclick();
    assert.equal(h.els['share-copy-note'].textContent, '복사했어요.');
  } finally { h.restore(); }
});

test('#2251 만든 공유의 릴 주소를 복사할 수 있다', async () => {
  const copied = [];
  const h = shareHarness({clipboard: {writeText: async text => { copied.push(text); }}});
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    await h.els['share-create'].onclick();
    await h.els['share-reel-copy'].onclick();
    assert.deepEqual(copied, ['https://lovetree-4-0.pages.dev/t/share-1?reel=1']);
    assert.match(h.els['share-copy-note'].textContent, /릴 주소를 복사했어요/);
  } finally { h.restore(); }
});

// (261116 결정) 비공개 전환 단추는 공유 판에서 정리됐다 — 링크까지 막는 완전 비공개는 무료 안내만 남는다(#830).
// 대신 둘러보기 소개 스위치가 고른 값을 discover PUT으로 저장하고 상태 줄·단추가 같은 값을 따른다.
test('둘러보기 소개 스위치: 고른 값은 discover PUT으로 저장되고 상태 줄이 따라 바뀐다', async () => {
  const h = shareHarness({});
  try {
    await h.messages.openSharePanel();
    await new Promise(r => setImmediate(r)); // paintShareDiscover의 가짜 GET 응답 한 바퀴
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'true', '기본 꺼짐(#739)은 안 함이 선택');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'false');
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'true');
    await h.els['share-disc-on'].onclick();
    await new Promise(r => setImmediate(r)); // 다시 그리기(paintShareDiscover)의 가짜 GET 한 바퀴
    assert.deepEqual(h.requests.filter(r => r[0] === 'discover'), [['discover', 'tree1', true]], '판단은 서버에 맡긴다');
    // 스위치 뒤 상자 안 문장들(순간 수 힌트·상태 줄)이 같은 상태를 말한다(261116 2차 지적).
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true', '켜짐은 소개가 선택');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true');
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'false');
    assert.match(h.els['share-feedback'].textContent, /둘러보기에 소개했어요/);
  } finally { h.restore(); }
});

function buttonsNamed(node, name, found = []) {
  if (!node || typeof node !== 'object') return found;
  if (node.textContent === name && typeof node.onclick === 'function') found.push(node);
  for (const child of node.children || []) buttonsNamed(child, name, found);
  return found;
}

test('#3063 4.1 공유창은 영상만 링크를 지금 주소로 다시 쓰지 않는다', async () => {
  const video = { id: 'video-link-0001', treeId: 'tree1', status: 'active', view: 'book', mode: 'video', createdAt: '2026-12-23T09:00:00Z' };
  const memo = { id: 'memo-link-0001', treeId: 'tree1', status: 'active', view: 'book', createdAt: '2026-11-01T00:00:00Z' };
  const only = shareHarness({ shareRows: [video] });
  try {
    await only.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(only.els['share-current'].hidden, true, '영상만 링크는 지금 주소가 아니다');
    assert.equal((only.els['share-current-url'] && only.els['share-current-url'].textContent) || '', '');
    assert.equal(only.els['share-steps'].hidden, false, '메모 링크를 새로 만드는 단계가 나온다');
    assert.equal(only.els['share-form'].hidden, false);
    const revoke = buttonsNamed(only.els['share-list'], '공유 취소');
    assert.equal(revoke.length, 1, '영상만 링크는 목록에 남아 그 주소만 취소한다');
    await revoke[0].onclick();
    assert.deepEqual(only.requests.filter(row => row[0] === 'revoke'), [['revoke', video.id]]);
  } finally { only.restore(); }

  const both = shareHarness({ shareRows: [video, memo] });
  try {
    await both.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(both.els['share-current'].hidden, false);
    assert.equal(both.els['share-current-url'].textContent, 'https://lovetree-4-0.pages.dev/t/memo-link-0001', '더 최근의 영상만 링크가 있어도 지금 주소는 메모 링크다');
    assert.equal(both.els['share-steps'].hidden, true);
  } finally { both.restore(); }
});

test('#3063 4.1 비공개 트리를 공개할 때 영상만 링크를 메모 링크로 복사하지 않는다', async () => {
  const copied = [];
  const video = { id: 'video-link-0001', treeId: 'tree1', status: 'active', view: 'book', mode: 'video', createdAt: '2026-12-23T09:00:00Z' };
  const h = shareHarness({ visibility: 'private', shareRows: [video], clipboard: { writeText: async text => { copied.push(text); } } });
  try {
    await h.messages.openSharePanel();
    assert.deepEqual(h.requests.filter(row => row[0] === 'visibility'), [['visibility', 'tree1', 'public']]);
    assert.deepEqual(copied, [], '영상만 링크를 복사하지 않는다');
    assert.match(h.els['share-feedback'].textContent, /미리보고 링크를 만들면/);
  } finally { h.restore(); }
});

test('#2711 비공개 트리 공유 창: 공개 확인을 한 번 묻고, 확인하면 공개로 바꾸고 링크를 복사한다', async () => {
  const copied = [];
  const h = shareHarness({ visibility: 'private', activeShare: true, clipboard: { writeText: async text => { copied.push(text); } } });
  try {
    await h.messages.openSharePanel();
    assert.equal(h.calls.confirm.length, 1, '열자마자 한 번만 묻는다');
    assert.match(h.calls.confirm[0][0], /공개해야 링크로 볼 수 있어요/, '확인 문구에 이유가 있다');
    assert.equal(h.calls.confirm[0][1].okLabel, '공개하고 링크 복사', '확인 단추 이름');
    assert.deepEqual(h.requests.filter(r => r[0] === 'visibility'), [['visibility', 'tree1', 'public']], '확인하면 공개로 바꾼다');
    assert.deepEqual(copied, ['https://lovetree-4-0.pages.dev/t/share-1'], '바꾼 뒤 기존 링크를 복사한다');
  } finally { h.restore(); }
});

test('#2711 비공개 트리 공유 창: 확인을 취소하면 공개로 바꾸지 않고 복사하지 않는다', async () => {
  const copied = [];
  const h = shareHarness({ visibility: 'private', activeShare: true, confirmAnswer: false, clipboard: { writeText: async text => { copied.push(text); } } });
  try {
    await h.messages.openSharePanel();
    assert.equal(h.calls.confirm.length, 1, '한 번 묻는다');
    assert.deepEqual(h.requests.filter(r => r[0] === 'visibility'), [], '취소하면 공개로 바꾸지 않는다');
    assert.deepEqual(copied, [], '취소하면 링크를 복사하지 않는다');
  } finally { h.restore(); }
});

test('#2711 공유 창을 닫으면 늦은 목록이나 확인 응답이 트리를 공개하지 않는다', async () => {
  let releaseList;
  const listWait=new Promise(resolve=>{releaseList=resolve;});
  const h=shareHarness({visibility:'private',activeShare:true,listWait});
  try {
    const opening=h.messages.openSharePanel();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(h.els['share-panel'].open,true,'공유 창이 열린다');
    h.els['share-panel'].close();
    releaseList();
    await opening;
    assert.deepEqual(h.calls.confirm,[],'닫은 창에 공개 확인을 띄우지 않는다');
    assert.deepEqual(h.requests.filter(r=>r[0]==='visibility'),[],'공개 설정을 바꾸지 않는다');
  } finally { releaseList(); h.restore(); }

  let releaseConfirm;
  const answer=new Promise(resolve=>{releaseConfirm=resolve;});
  const next=shareHarness({visibility:'private',activeShare:true,confirmAnswer:answer});
  try {
    const opening=next.messages.openSharePanel();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(next.calls.confirm.length,1,'확인 창을 띄운다');
    next.els['share-panel'].close();
    releaseConfirm(true);
    await opening;
    assert.deepEqual(next.requests.filter(r=>r[0]==='visibility'),[],'닫은 뒤 늦게 확인해도 공개하지 않는다');
  } finally { releaseConfirm(false); next.restore(); }
});

// #538: '둘러보기에도 올리기' 스위치와 확인창 흐름은 공개 기본으로 바뀌면서 정리됐다.
// 둘러보기 소개는 서버가 조건(공개 && 순간 3개 이상)으로 자동 판단한다.
test('공유 창 화면에는 발견이라는 말이 없고, 단계·이유·공개 상태 틀이 있다', () => {
  assert.equal(shareHtml.includes('발견'), false, '발견 글자 0건');
  assert.match(shareHtml, /<ol id="share-steps"[^>]*aria-label="공유 단계"/);
  assert.match(shareHtml, /<li data-step="1" data-state="current"[^>]*>보여 줄 것 고르기<\/li>/);
  assert.match(shareHtml, /<li data-step="2" data-state="todo"[^>]*>미리보기<\/li>/);
  assert.match(shareHtml, /<li data-step="3" data-state="todo"[^>]*>링크 만들기<\/li>/);
  assert.match(shareHtml, /<p id="share-create-reason"[^>]*hidden[^>]*>먼저 미리보기를 확인해 주세요\.<\/p>/);
  assert.match(shareHtml, /<a id="share-open" class="share-open" target="_blank" rel="noopener" hidden[^>]*>열어 보기<\/a>/);
  assert.match(shareHtml, /<p id="share-copy-note" role="status"><\/p>/);
  assert.match(shareHtml, /공개 여부/);
  assert.match(shareHtml, /둘러보기 소개/);
  assert.match(shareHtml, /id="share-disc-off"/);
  assert.equal(shareHtml.includes('share-disc-on') && shareHtml.includes('id="share-disc-on"'), true, '소개 칸이 있다');
  assert.match(shareHtml, /id="share-disc-on"[^>]*>/);
  assert.match(shareHtml, /둘러보기 소개는 기본 꺼짐/);
  assert.equal(shareHtml.includes('링크 공유와 완전 비공개도'), false, '뜻 불명 문장은 삭제');
  assert.equal(shareHtml.includes('둘러보기에도 올리기'), false, '스위치 문구는 정리됐다');
  assert.match(shareHtml, /<details class="share-scope-more"><summary[^>]*>자세히<\/summary>/);
  // 공개되는 범위(261117 고객 의견): 공개 응답(서버 projectSharedTree)에 트리 제목·순간(메모·날짜·감정·링크)이
  // 그대로 담기고 /api/media/ 업로드 파일의 url은 빈 값으로 빠진다 — 그 사실대로 적었는지 글자로 고정한다.
  assert.match(shareHtml, /지금 트리 하나의 제목과 순간\(메모·날짜·감정·링크\)이 그대로 보여요/);
  assert.match(shareHtml, /사진·영상 파일과 다른 트리는 공개되지 않아요/);
  assert.equal(shareHtml.includes('올린 사진은 나만 볼 수 있어요'), false, '사진을 올린 적 없는 사람도 이해하게 짧게 고쳤다');
});

// #2990: 공개 트리의 마지막 공유 주소를 취소하면 서버가 둘러보기 소개도 끈다 — 한 줄로 알리고 스위치·서재 표시를 맞춘다.
test('#2990 마지막 공유 주소를 취소하면 둘러보기에서도 빠진다고 알리고 소개 스위치를 끈다', async () => {
  const h = shareHarness({ activeShare: true, discoverAnswer: true, revokeAnswer: { ok: true, share: { id: 'share-1', status: 'revoked' }, discoverStopped: true } });
  try {
    await h.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true', '처음엔 소개 켜짐');
    const actions = h.els['share-list'].children[0].children[1];
    const revoke = actions.children[1];
    assert.equal(revoke.textContent, '공유 취소');
    await revoke.onclick();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(h.requests.filter(r => r[0] === 'revoke'), [['revoke', 'share-1']]);
    assert.equal(h.els['share-feedback'].textContent, '공유를 취소했어요. 둘러보기에서도 빠져요.', '안내 한 줄');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'false', '소개 스위치도 꺼진다');
    assert.deepEqual(h.remembered.at(-1), ['tree1', false, false, false], '서재 표시에 꺼진 상태를 알린다');
  } finally { h.restore(); }
});

test('#2990 남은 공유 주소가 있으면 취소해도 소개는 켜진 채 남는다', async () => {
  const h = shareHarness({ activeShare: true, discoverAnswer: true, revokeAnswer: { ok: true, share: { id: 'share-1', status: 'revoked' } } });
  try {
    await h.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    const revoke = h.els['share-list'].children[0].children[1].children[1];
    await revoke.onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.els['share-feedback'].textContent, '공유를 취소했어요. 새 요청은 즉시 차단됩니다.', '기존 안내 그대로');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true', '소개는 그대로');
  } finally { h.restore(); }
});
