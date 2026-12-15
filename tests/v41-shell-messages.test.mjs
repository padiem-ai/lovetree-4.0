import test from 'node:test';
import assert from 'node:assert/strict';
// #231 1-B③-3: 옮긴 첫 여정 연결·공유 패널·lt41-* 수신을 직접 불러 결과를 본다(최소 가짜 DOM).
import { createJourney } from '../public/v41/shell/journey.mjs';
import { createMessages } from '../public/v41/shell/messages.mjs';

function fakeElement(extra = {}) {
  const node = {
    value: '', textContent: '', innerHTML: '', hidden: false, open: false, disabled: false,
    children: [], attrs: {}, dataset: {}, style: {},
    addEventListener(type, fn) { this.listeners = this.listeners || {}; this.listeners[type] = fn; },
    setAttribute(name, value) { this.attrs[name] = value; },
    removeAttribute(name) { delete this.attrs[name]; },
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

function globals() {
  return {window: globalThis.window, document: globalThis.document, location: globalThis.location, history: globalThis.history, addEventListener: globalThis.addEventListener};
}
function restore(saved) {
  for (const key of Object.keys(saved)) {
    if (saved[key] === undefined) delete globalThis[key];
    else globalThis[key] = saved[key];
  }
}

function journeyHarness({ owned = true, writable = true, source = 'server', current = 'src064-orbit.html', depth = 0 } = {}) {
  const saved = globals();
  const els = {};
  const posted = [], replacedUrls = [], shown = [], notices = [], panels = [];
  const modal = [];
  let handled = '';
  globalThis.location = {origin: 'https://lovetree-4-0.pages.dev', hash: '#home'};
  globalThis.history = {
    state: depth ? {lt41Journey: depth} : null,
    pushState: (_s, _t, url) => { globalThis.location.hash = url; },
    replaceState: (_s, _t, url) => { globalThis.location.hash = url; },
    go: delta => { modal.push(delta); }
  };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), body: {classList: {remove() {}, add() {}}}};
  els['view'] = fakeElement({contentWindow: {postMessage: (message, origin) => posted.push([message, origin]), location: {replace: url => replacedUrls.push(url)}}});
  els['empty'] = fakeElement();
  els['community-panel'] = fakeElement();
  const member = {snapshot: () => ({owned, writable, dirty: false}), state: () => ({trees: [{id: 'tree1', moments: [{id: 'm1', title: '첫 순간'}]}]}), apply: (...args) => { posted.push(['apply', ...args]); return {treeId: 't9', momentId: 'm9'}; }};
  const journey = createJourney({
    $: id => (els[id] ||= fakeElement()),
    getCurrent: () => current,
    setCurrent: file => { current = file; },
    getMember: () => member,
    getSource: () => source,
    notify: text => notices.push(text),
    panel: id => panels.push(id),
    show: (file, write) => shown.push([file, write]),
    screens: [['home', 'src064-orbit.html'], ['book', 'track59-sketchbook.html']],
    choose: (treeId, momentId) => shown.push(['choose', treeId, momentId]),
    writeLocation: mode => shown.push(['writeLocation', mode]),
    openLoginStart: intent => notices.push('login:' + intent),
    flowNavigation: () => shown.push(['flow']),
    setHandled: hash => { handled = hash; }
  });
  return {journey, els, posted, replacedUrls, shown, notices, panels, modal, state: () => ({current, handled}), restore: () => restore(saved)};
}

function messagesHarness({ owned = true, source = 'server', current = 'track59-sketchbook.html', model = {trees: [{id: 'tree1', moments: [{id: 'm1'}]}]}, applyImpl = null } = {}) {
  const saved = globals();
  const els = {};
  const events = {};
  const calls = {notify: [], panels: [], shown: [], editors: [], writeEntries: [], logins: [], links: 0, writes: 0, chooses: [], samples: [], journeys: [], menus: [], moves: [], cleanups: [], applies: [], replies: []};
  const requests = [];
  globalThis.addEventListener = (type, fn) => { events[type] = fn; };
  globalThis.location = {origin: 'https://lovetree-4-0.pages.dev', hostname: 'lovetree-4-0.pages.dev', hash: ''};
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), createElement: () => fakeElement(), querySelectorAll: () => []};
  globalThis.window = {LT41: {tree: {id: 'tree1', title: '윤슬', moments: [{id: 'm1', title: '첫 순간'}]}, momentId: 'm1', trees: model.trees}};
  const dialog = fakeElement({querySelector: () => fakeElement()});
  const button = fakeElement();
  els['community-panel'] = dialog;
  els['community-menu'] = button;
  els['account-entry'] = fakeElement();
  els['view'] = fakeElement({contentWindow: {postMessage: (message, origin) => calls.replies.push([message, origin])}});

  let ownedNow = owned;
  // #1072 A-16: 저장이 실제로 실패하는 상황을 재현하기 위해 apply를 갈아 낄 수 있다.
  const member = {snapshot: () => ({owned: ownedNow, writable: true, dirty: false}), apply: applyImpl ? applyImpl : (...args) => calls.applies.push(args)};
  const shareApi = {
    preview: async payload => { requests.push(['preview', payload]); return {ok: true, preview: {previewToken: 'tok-1', tree: {title: '윤슬', moments: [{title: '첫 순간', emotion: '설렘', date: '2026-11-01'}]}}}; },
    create: async payload => { requests.push(['create', payload]); return {ok: true, share: {id: 'share-1', view: 'book'}}; },
    list: async () => ({ok: true, shares: []}),
    setDiscoverable: async (id, next) => { requests.push(['discoverable', id, next]); return {ok: true}; },
    revoke: async id => { requests.push(['revoke', id]); return {ok: true}; },
    getTreeDiscover: async () => ({ok: true, discover: false}),
    setTreeDiscover: async (treeId, next) => { requests.push(['discover', treeId, next]); return {ok: true}; } // 261116 결정 — 스위치가 쓰는 discover 한 벌
  };
  const journey = {
    openFirstJourney: options => calls.journeys.push(['open', options]),
    saveFirstJourney: draft => calls.journeys.push(['save', draft]),
    noteJourneyStep: step => calls.journeys.push(['step', step]),
    openJourneyBook: args => calls.journeys.push(['book', args]),
    closeFirstJourney: () => calls.journeys.push(['close'])
  };
  const messages = createMessages({
    $: id => (els[id] ||= fakeElement()),
    getCurrent: () => current,
    setCurrent: file => { current = file; },
    getModel: () => model,
    getSource: () => source,
    getMember: () => member,
    shareApi,
    notify: text => calls.notify.push(text),
    panel: id => calls.panels.push(id),
    show: (file, write) => calls.shown.push([file, write]),
    links: () => { calls.links += 1; },
    writeLocation: () => { calls.writes += 1; },
    choose: (treeId, momentId) => calls.chooses.push([treeId, momentId]),
    openEditor: (mode, parentId) => calls.editors.push([mode, parentId]),
    openWriteEntry: target => calls.writeEntries.push(target ?? null),
    openLoginStart: intent => calls.logins.push(intent),
    openAccountMenu: () => calls.menus.push('account'),
    openMovePicker: options => calls.moves.push(options),
    openCleanup: options => calls.cleanups.push(options ?? null),
    sample: (selection, view) => calls.samples.push([selection, view]),
    applyTheme: () => {},
    paintThemeControls: () => {},
    viewForFile: file => (file === 'track59-sketchbook.html' ? 'book' : 'home'),
    exampleTree: {id: 'example', moments: [{id: 'e1'}]},
    // #1026 E: 둘러보기 창 모듈은 동적 import로 바뀌었다 — 단위 시험에서는 실제 브라우저 모듈을 받지 않도록 주입한다.
    mountCommunity: () => () => {},
    journey
  });
  return {
    messages, els, events, calls, requests, dialog, button,
    state: () => ({current}),
    receive: data => events.message({origin: 'https://lovetree-4-0.pages.dev', source: els['view'].contentWindow, data}),
    setOwned: value => { ownedNow = value; },
    restore: () => restore(saved)
  };
}

test('lt41-select는 화면이 보낸 순간으로 선택을 옮기고 주소를 다시 쓴다', () => {
  const h = messagesHarness();
  try {
    h.receive({type: 'lt41-select', id: 'm1'});
    assert.equal(window.LT41.momentId, 'm1');
    assert.equal(h.calls.links, 1);
    assert.equal(h.calls.writes, 1);
    // 모르는 순간이면 아무것도 하지 않는다.
    h.receive({type: 'lt41-select', id: 'nope'});
    assert.equal(h.calls.links, 1);
  } finally { h.restore(); }
});

test('#1737 선택 알림은 가짜 DOM에 body가 없어도 안전하고 둘러보기 주소·열린 상태를 유지한다', () => {
  const missing = messagesHarness();
  try {
    assert.equal(document.body, undefined);
    missing.receive({type:'lt41-select',id:'m1'});
    assert.equal(missing.calls.writes, 1, '둘러보기가 아니면 주소 기록을 유지');
  } finally { missing.restore(); }
  const hashOpen = messagesHarness();
  try {
    location.hash = '#explore/moments';
    hashOpen.receive({type:'lt41-select',id:'m1'});
    assert.equal(hashOpen.calls.links, 1, '선택 갱신은 허용');
    assert.equal(hashOpen.calls.writes, 0, '둘러보기 주소를 선택 알림이 덮지 않음');
    assert.equal(location.hash, '#explore/moments');
  } finally { hashOpen.restore(); }
  const classOpen = messagesHarness();
  try {
    document.body = {classList:{contains: name => name === 'community-screen'}};
    classOpen.receive({type:'lt41-select',id:'m1'});
    assert.equal(classOpen.calls.links, 1);
    assert.equal(classOpen.calls.writes, 0, '둘러보기 대화상자가 열려 있으면 주소 불변');
  } finally { classOpen.restore(); }
});

test('책의 두 순간 사이 한마디는 서버 편집 경로로 이어진 다음 순간에 저장한다', () => {
  const child = {id: 'm2', parentId: 'm1', title: '두 번째', note: '기억', emotion: '그리움', date: '2026-11-17', relation: '', url: '', links: []};
  const model = {trees: [{id: 'tree1', moments: [{id: 'm1', parentId: null}, child]}]};
  const h = messagesHarness({model});
  try {
    h.receive({type: 'lt41-story-save', treeId: 'tree1', fromMomentId: 'm1', momentId: 'm2', relation: ' 무대 뒤에서 다시 떠올랐어요 '});
    assert.equal(h.calls.applies.length, 1);
    assert.equal(h.calls.applies[0][0], 'edit');
    assert.equal(h.calls.applies[0][1].relation, '무대 뒤에서 다시 떠올랐어요');
    assert.deepEqual(h.calls.applies[0][2], {treeId: 'tree1', momentId: 'm2'});
    assert.deepEqual(h.calls.replies[0][0], {type: 'lt41-story-saved', ok: true, treeId: 'tree1', fromMomentId: 'm1', momentId: 'm2', relation: '무대 뒤에서 다시 떠올랐어요', error: ''});
  } finally { h.restore(); }
});

test('책 한마디 저장은 공유 화면·다른 부모 연결·100자 초과를 거부한다', () => {
  const model = {trees: [{id: 'tree1', moments: [{id: 'm1', parentId: null}, {id: 'm2', parentId: 'm1', title: '둘째'}]}]};
  const shared = messagesHarness({source: 'share', model});
  try {
    shared.receive({type: 'lt41-story-save', treeId: 'tree1', fromMomentId: 'm1', momentId: 'm2', relation: '한마디'});
    assert.equal(shared.calls.applies.length, 0);
    assert.equal(shared.calls.replies[0][0].ok, false);
  } finally { shared.restore(); }

  const writable = messagesHarness({model});
  try {
    writable.receive({type: 'lt41-story-save', treeId: 'tree1', fromMomentId: 'other', momentId: 'm2', relation: '한마디'});
    writable.receive({type: 'lt41-story-save', treeId: 'tree1', fromMomentId: 'm1', momentId: 'm2', relation: '가'.repeat(101)});
    assert.equal(writable.calls.applies.length, 0);
    assert.equal(writable.calls.replies.every(([reply]) => reply.ok === false), true);
  } finally { writable.restore(); }
});

test('lt41-cleanup(첫 화면 모아둔 순간 숫자)은 모아둔 정리 창을 연다', () => {
  const h = messagesHarness();
  try {
    h.receive({type: 'lt41-cleanup'});
    assert.deepEqual(h.calls.cleanups, [{}], '셸 cleanup 모듈의 openCleanup을 연다');
    // 공유·예시 기록에서는 열지 않는다(#327 — 공유 감상은 쓰기 도구가 없다).
    const shared = messagesHarness({source: 'share'});
    try {
      shared.receive({type: 'lt41-cleanup'});
      assert.deepEqual(shared.calls.cleanups, []);
    } finally { shared.restore(); }
  } finally { h.restore(); }
});

test('lt41-move(상세의 다른 트리로 옮기기)는 내 기록에서만 트리 목록 입구를 연다', () => {
  const h = messagesHarness();
  try {
    h.receive({type: 'lt41-move', momentId: 'm1'});
    assert.deepEqual(h.calls.moves, [{momentId: 'm1'}], '셸 cleanup 모듈의 openMove를 momentId로 연다');
    // 공유·예시 기록에서는 옮기지 않는다(#327 — 공유 감상은 쓰기 도구가 없다).
    const shared = messagesHarness({source: 'share'});
    try {
      shared.receive({type: 'lt41-move', momentId: 'm1'});
      assert.deepEqual(shared.calls.moves, []);
    } finally { shared.restore(); }
  } finally { h.restore(); }
});

test('다른 출처·다른 iframe이 보낸 메시지는 무시한다', () => {
  const h = messagesHarness();
  try {
    h.events.message({origin: 'https://evil.test', source: h.els['view'].contentWindow, data: {type: 'lt41-write', mode: 'add'}});
    h.events.message({origin: 'https://lovetree-4-0.pages.dev', source: {}, data: {type: 'lt41-write', mode: 'add'}});
    assert.deepEqual(h.calls.editors, []);
  } finally { h.restore(); }
});

test('lt41-write·lt41-start·lt41-community·lt41-journey-save는 정해진 곳으로 넘긴다', () => {
  const h = messagesHarness();
  try {
    // 이슈 671: 새로 추가(new·add)는 같은 쓰기 창(openWriteEntry)으로 — 목적지(parentId)를 그대로 넘긴다.
    h.receive({type: 'lt41-write', mode: 'add', parentId: 'm1'});
    assert.deepEqual(h.calls.writeEntries, [{treeId: '', parentId: 'm1'}]);
    assert.deepEqual(h.calls.editors, [], '자세한 편집기를 바로 열지 않는다');
    h.receive({type: 'lt41-write', mode: 'new'});
    assert.deepEqual(h.calls.writeEntries[1], {treeId: '', parentId: ''});
    h.receive({type: 'lt41-write', mode: 'new'});
    assert.deepEqual(h.calls.writeEntries[1], {treeId: '', parentId: ''});
    h.receive({type: 'lt41-start'});
    assert.deepEqual(h.calls.logins, ['first']);
    h.receive({type: 'lt41-community'});
    assert.equal(h.button.clicked, 1, '둘러보기는 그 메뉴 버튼 클릭으로 넘긴다');
    h.receive({type: 'lt41-journey-save', draft: {subject: '윤슬'}});
    assert.deepEqual(h.calls.journeys, [['save', {subject: '윤슬'}]]);
    h.receive({type: 'lt41-open-book', treeId: 'tree1', id: 'm1'});
    assert.deepEqual(h.calls.chooses, [['tree1', 'm1']]);
    assert.equal(h.calls.writes, 1, '기억책으로 옮기며 주소를 쓴다');
    // 고치기(edit)는 지금처럼 편집기로 — 이어 담기(new·add)와 갈린다(이슈 671).
    h.receive({type: 'lt41-write', mode: 'edit', momentId: 'm1'});
    assert.deepEqual(h.calls.editors, [['edit', undefined]]);
  } finally { h.restore(); }
});

test('lt41-open-view는 보드·지도에서 다른 트리를 같은 보기로 열고, 모르는 보기·없는 트리는 무시한다', () => {
  const h = messagesHarness({current: 'track58-pinboard.html'});
  try {
    h.receive({type: 'lt41-open-view', treeId: 'tree1', view: 'board'});
    assert.deepEqual(h.calls.chooses, [['tree1', undefined]], '트리를 고른다');
    assert.equal(h.state().current, 'track58-pinboard.html', '보드는 보드로 연다');
    assert.equal(h.calls.writes, 1, '주소를 쓴다');
    h.receive({type: 'lt41-open-view', treeId: 'tree1', view: 'network'});
    assert.equal(h.state().current, 'track56-network.html', '지도는 지도로 연다');
    const after = h.calls.chooses.length;
    h.receive({type: 'lt41-open-view', treeId: 'tree1', view: 'book'});
    h.receive({type: 'lt41-open-view', treeId: 'nope', view: 'board'});
    h.receive({type: 'lt41-open-view', view: 'board'});
    assert.equal(h.calls.chooses.length, after, '허용하지 않는 보기·없는 트리는 무시한다');
  } finally { h.restore(); }
});

test('lt41-open-tree는 트리가 정한 열 화면으로 가고 lt41-share는 그 순간을 골라 공유 판을 연다', async () => {
  const h = messagesHarness({model:{trees:[
    {id:'tree1',openView:'board',moments:[{id:'m1'}]},
    {id:'tree2',openView:'network',moments:[{id:'m2'}]}
  ]}});
  try {
    h.receive({type:'lt41-open-tree',treeId:'tree2',id:'m2'});
    assert.deepEqual(h.calls.chooses,[['tree2','m2']]);
    assert.equal(h.state().current,'track56-network.html','트리의 열 화면을 따른다');
    const before=h.calls.chooses.length;
    h.receive({type:'lt41-open-tree',treeId:'nope',id:'m1'});
    h.receive({type:'lt41-open-tree',treeId:'tree1',id:'nope'});
    assert.equal(h.calls.chooses.length,before,'없는 트리·순간은 무시한다');
    h.receive({type:'lt41-share',treeId:'tree1',id:'m1'});
    assert.equal(globalThis.window.LT41.momentId,'m1','공유할 순간을 고른다');
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(h.calls.panels.at(-1),'share-panel','공개 상태를 확인한 뒤 기존 공유 판을 연다');
  } finally { h.restore(); }
});

test('로그아웃 상태의 lt41-navigate(내 책장)는 화면을 열지 않고 로그인으로 보낸다', () => {
  const h = messagesHarness({owned: false});
  try {
    h.receive({type: 'lt41-navigate', view: 'track32-bookshelf.html'});
    assert.deepEqual(h.calls.logins, ['shelf']);
    assert.deepEqual(h.calls.shown, []);
    h.receive({type: 'lt41-navigate', view: 'track59-sketchbook.html'});
    assert.deepEqual(h.calls.shown, [['track59-sketchbook.html', undefined]]);
  } finally { h.restore(); }
});

test('공유는 미리보기 없이는 만들지 않고, 미리보기 뒤에만 주소를 만든다', async () => {
  const h = messagesHarness();
  try {
    await h.messages.openSharePanel();
    assert.equal(h.calls.panels.at(-1), 'share-panel', '공유 패널을 연다');
    assert.equal(h.els['share-view'].value, 'book', '지금 화면을 기본값으로 쓴다');

    await h.els['share-create'].onclick();
    assert.deepEqual(h.requests, [], '미리보기 전에는 서버에 만들지 않는다');
    assert.equal(h.els['share-feedback'].textContent, '선택이 바뀌었어요. 공개 내용을 다시 미리 봐 주세요.');

    await h.els['share-preview'].onclick();
    assert.equal(h.requests[0][0], 'preview');
    assert.equal(h.els['share-preview-result'].hidden, false);
    assert.match(h.els['share-preview-summary'].textContent, /“윤슬”의 1개 순간을 공개합니다\./);

    await h.els['share-create'].onclick();
    assert.equal(h.requests[1][0], 'create');
    assert.equal(h.requests[1][1].previewToken, 'tok-1', '미리보기 토큰을 그대로 넘긴다');
    assert.equal(h.els['share-url'].value, 'https://lovetree-4-0.pages.dev/t/share-1');
    assert.equal(h.els['share-created'].hidden, false);
  } finally { h.restore(); }
});

test('공유는 다른 사람 기록·미저장 상태에서는 열지 않는다', async () => {
  const other = messagesHarness({source: 'example'});
  try {
    await other.messages.openSharePanel();
    assert.deepEqual(other.calls.panels, []);
    assert.deepEqual(other.calls.notify, ['내 서버 기록에서 공유할 트리를 먼저 열어 주세요.']);
  } finally { other.restore(); }
});

test('공유 목록은 이 트리에 만든 공유만 보여 주고, 없으면 안내 한 줄을 남긴다', async () => {
  const h = messagesHarness();
  try {
    await h.messages.openSharePanel();
    assert.equal(h.els['share-list'].children.length, 1, '공유가 없으면 안내 한 줄');
    assert.equal(h.els['share-list'].children[0].textContent, '아직 만든 공유 주소가 없어요. 둘러보기 소개는 기본 꺼짐이에요.');
  } finally { h.restore(); }
});

test('첫 여정 저장은 member.apply(new→add)를 그대로 쓰고 결과를 iframe에 돌려준다', () => {
  const h = journeyHarness();
  try {
    h.journey.saveFirstJourney({subject: '윤슬', url: 'https://example.test/a.jpg', emotion: '설렘', date: '2026-11-01', skipped: true});
    const apply = h.posted.find(entry => entry[0] === 'apply');
    assert.equal(apply[1], 'new');
    assert.equal(apply[2].subject, '윤슬');
    const reply = h.posted.find(entry => entry[0]?.type === 'lt41-journey-result');
    assert.equal(reply[0].ok, true);
    assert.equal(reply[0].treeId, 't9');
    assert.equal(reply[0].connected, false);
  } finally { h.restore(); }
});

test('로그아웃이면 첫 여정 저장 대신 안내를 돌려주고, 진입은 로그인으로 보낸다', () => {
  const h = journeyHarness({owned: false});
  try {
    h.journey.saveFirstJourney({subject: '윤슬'});
    const reply = h.posted.find(entry => entry[0]?.type === 'lt41-journey-result');
    assert.equal(reply[0].ok, false);
    assert.equal(reply[0].message, '로그인한 뒤 내 기록에 저장할 수 있어요.');
    h.journey.openFirstJourney();
    assert.deepEqual(h.notices, ['login:new-tree']);
    assert.equal(h.replacedUrls.length, 0);
  } finally { h.restore(); }
});

test('첫 여정 열기는 첫 여정 화면으로 iframe을 바꾸고 history에 단계를 남긴다', () => {
  const h = journeyHarness({owned: true});
  try {
    h.journey.openFirstJourney({subject: '윤슬', step: 0, route: true});
    assert.equal(h.state().current, 'first-journey.html');
    assert.equal(h.replacedUrls.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/first-journey.html?subject=%EC%9C%A4%EC%8A%AC&step=0');
    assert.equal(globalThis.location.hash, '#journey/00', '주소에 단계를 남긴다');
    assert.equal(h.els['empty'].hidden, true);
  } finally { h.restore(); }
});

test('여정 닫기는 연 기록 수만큼 뒤로 가고, 저장 뒤 뒤로가기는 첫 화면으로 나간다', () => {
  const h = journeyHarness({current: 'first-journey.html', depth: 2});
  try {
    h.journey.closeFirstJourney();
    assert.deepEqual(h.modal, [-2], '기록을 되감는다');
    h.journey.finishJourney();
    assert.deepEqual(h.shown.at(-1), ['src064-orbit.html', false]);
    assert.equal(globalThis.location.hash, '#home');
    assert.equal(h.journey.saved(), false);
  } finally { h.restore(); }
});

test('여정 단계 이동은 열린 여정이면 화면에 단계만 알린다', () => {
  const h = journeyHarness({current: 'first-journey.html'});
  try {
    h.journey.gotoJourneyStep(3);
    const message = h.posted.find(entry => entry[0]?.type === 'lt41-journey-goto');
    assert.equal(message[0].step, 3);
    assert.equal(message[1], 'https://lovetree-4-0.pages.dev');
  } finally { h.restore(); }
});

// ---- #1072 A-16: 보드 저장 실패가 오류 기록(report)에 남는다 — 의견 보내기로 실리는 기록의 원천 ----
import {reportEntries} from '../public/v41/report.mjs';

test('보드 저장(lt41-board-sync)이 실패하면 오류 기록에 남고 화면에는 실패를 알린다', () => {
  const h = messagesHarness({applyImpl: () => { throw new Error('서버가 저장을 거절했어요'); }});
  try {
    h.receive({type: 'lt41-board-sync', treeId: 'tree1', moments: [{id: 'm1', y: -10000}]});
    assert.equal(h.calls.replies.length, 1, '화면으로 답을 보낸다');
    assert.equal(h.calls.replies[0][0].ok, false, '답은 실패다');
    const entries = reportEntries();
    assert.ok(entries.length >= 1, '오류 기록이 남는다');
    const last = entries.at(-1);
    assert.equal(last.where, '보드 저장');
    assert.equal(last.message, '서버가 저장을 거절했어요');
    assert.ok(last.at, '시각이 기록된다');
    assert.deepEqual(Object.keys(last).sort(), ['at', 'message', 'where'], '기록 한 건은 메시지·위치·시각뿐이다');
  } finally { h.restore(); }
});

// #1924: messages.mjs를 기능별 파일로 나눈 뒤, 예전 셸 메시지의 바깥 이름과 메시지 표 키가 그대로 남는지 본다.
test('나눈 셸 메시지 파일은 예전 messages.mjs의 이름과 메시지 표 키를 그대로 유지한다', async () => {
  const [frames, share, community, messages] = await Promise.all([
    import('../public/v41/shell/message-frames.mjs'),
    import('../public/v41/shell/message-share.mjs'),
    import('../public/v41/shell/message-community.mjs'),
    import('../public/v41/shell/messages.mjs')
  ]);
  assert.equal(typeof frames.watchFrameMessages, 'function', 'message-frames는 lt41-* 수신을 내보낸다');
  assert.equal(typeof frames.lastShelfTreeId, 'function', 'message-frames는 마지막 서재 트리를 내보낸다');
  assert.equal(typeof share.createSharePanel, 'function', 'message-share는 공유 창을 내보낸다');
  assert.equal(typeof community.createCommunityMount, 'function', 'message-community는 둘러보기 연결을 내보낸다');
  assert.equal(typeof messages.createMessages, 'function', 'messages는 연결을 모아 내보낸다');
  assert.equal(typeof messages.lastShelfTreeId, 'function', 'messages는 마지막 서재 트리를 다시 내보낸다');

  // 네 파일이 쓰는 MSG.키는 frame-messages 표에 모두 있는 이름이어야 한다(나누면서 사라진 키·술자리 오타 방지).
  const { readFile } = await import('node:fs/promises');
  const table = await readFile(new URL('../public/v41/frame-messages.js', import.meta.url), 'utf8');
  const defined = new Set([...table.matchAll(/^    ([A-Za-z0-9_]+):\s*(?:from(?:Shell|View)|Object\.freeze)/gm)].map(m => m[1]));
  assert.ok(defined.size >= 40, '메시지 표를 읽었다: ' + defined.size);
  const used = new Set();
  for (const name of ['shell/messages.mjs', 'shell/message-frames.mjs', 'shell/message-share.mjs', 'shell/message-community.mjs']) {
    const source = await readFile(new URL('../public/v41/' + name, import.meta.url), 'utf8');
    for (const m of source.matchAll(/\bMSG\.([A-Za-z0-9_]+)/g)) used.add(m[1]);
  }
  const unknown = [...used].filter(key => !defined.has(key));
  assert.deepEqual(unknown, [], '모르는 메시지 키가 없다: ' + unknown.join(', '));
  assert.ok(used.size >= 40, '나눈 파일이 메시지 키를 계속 쓴다: ' + used.size);
});
