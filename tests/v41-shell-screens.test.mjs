import test from 'node:test';
import assert from 'node:assert/strict';
// #231 1-B②: 화면 전환은 셸 글자 대신 함수를 직접 불러 결과를 본다(DOM은 최소 가짜 객체).
import { createScreens } from '../public/v41/shell/screens.mjs';
import { sameScreenUrl } from '../public/v41/shell/navigation.mjs';
import { observeNavigation, isCurrentViewMessage } from '../public/v41/shell/view-ready.mjs';
import { metricForScreenFile, recordView, flushUsageViews } from '../public/v41/shell/usage-views.mjs';
import { docTitleKeyFor, docTitleText, applyDocumentTitle } from '../public/v41/shell/document-title.mjs';
import { setLang as setI18nLang } from '../public/v41/i18n/index.mjs';

test('show()는 화면 파일 이름을 받아 그 화면의 iframe 경로로 넘긴다', () => {
  const replaced = [];
  const fakeEl = extra => ({
    hidden: false,
    title: '',
    dataset: {},
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    contentWindow: { location: { href: 'about:blank', replace: url => replaced.push(url) } },
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    inert: false,
    ...extra
  });
  const elements = {
    view: fakeEl(),
    'view-next': fakeEl(),
    empty: fakeEl(),
    'community-panel': { open: false, close() {} }
  };
  const closed = [];
  const saved = { document: globalThis.document, location: globalThis.location };
  globalThis.location = { origin: 'https://lovetree-4-0.pages.dev' };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), 
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    querySelectorAll: () => []
  };
  try {
    let current = 'src064-orbit.html';
    const screens = createScreens({
      $: id => elements[id] ?? null,
      screens: [['home', 'src064-orbit.html', '첫 화면'], ['shelf', 'track32-bookshelf.html', '내 책장']],
      getCurrent: () => current,
      setCurrent: file => { current = file; },
      getSource: () => 'example',
      hasTree: () => true,
      flowNavigation() {},
      applyTheme() {},
      writeLocation() {},
      links() {},
      onFrameReady() {},
      closePanels: () => closed.push('panels')
    });

    // #231 1.5단계 ⑥: 예시 모드도 실제 기록과 같은 /v41/views/ 한 벌을 연다.
    screens.show('track32-bookshelf.html');
    assert.equal(current, 'track32-bookshelf.html', '화면 이름을 그대로 받는다');
    assert.equal(replaced.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/track32-bookshelf.html');

    // 의견 #26: 트리를 바꾸면 같은 화면이어도 주소에 tree=를 붙여 새 문서로 띄운다(옛 트리 내용이 남지 않게).
    screens.show('track32-bookshelf.html', false, 'tree-b');
    assert.match(replaced.at(-1), /[?&]tree=tree-b$/, '트리 값이 프레임 주소에 남는다');

    // 목록에 없는 파일은 화면을 바꾸지 않는다.
    const before = replaced.length;
    screens.show('nope.html');
    assert.equal(replaced.length, before);
    assert.equal(current, 'track32-bookshelf.html');

    // #933: 화면을 옮기면 열려 있던 창(트리 관리·순간 추가·설정)을 닫는다 — 창이 새 화면 위에 남지 않게.
    assert.ok(closed.length >= 1, '화면을 옮길 때 closePanels를 부른다');
  } finally {
    globalThis.document = saved.document;
    if (saved.location === undefined) delete globalThis.location;
    else globalThis.location = saved.location;
  }
});

test('실제 기록(source=server)이면 views/ 판본, 트리가 없으면 빈 화면을 보여 준다', () => {
  const replaced = [];
  const blank = { hidden: false, title: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: {}, contentWindow: { location: { href: 'about:blank', replace: url => replaced.push(url) } }, addEventListener() {}, setAttribute() {}, removeAttribute() {}, inert: false };
  const elements = { view: blank, 'view-next': null, empty: { ...blank, hidden: true }, 'community-panel': { open: false, close() {} } };
  const saved = { document: globalThis.document, location: globalThis.location };
  globalThis.location = { origin: 'https://lovetree-4-0.pages.dev' };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }),  body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }, querySelectorAll: () => [] };
  try {
    let source = 'server', hasTree = true, linksCalled = 0, framesHidden = 0;
    const screens = createScreens({
      $: id => elements[id] ?? null,
      screens: [['home', 'src064-orbit.html', '첫 화면'], ['board', 'track58-pinboard.html', '기억 보드']],
      getCurrent: () => 'src064-orbit.html',
      setCurrent() {},
      getSource: () => source,
      hasTree: () => hasTree,
      flowNavigation() {},
      applyTheme() {},
      writeLocation() {},
      links() { linksCalled += 1; },
      onFrameReady() {}
    });
    screens.show('track58-pinboard.html');
    assert.equal(replaced.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/track58-pinboard.html');

    // 트리가 없으면 화면을 열지 않고 빈 화면 안내를 보여 준다.
    hasTree = false;
    elements.empty.hidden = true;
    const opened = replaced.filter(u => u !== 'about:blank').length;
    screens.show('track58-pinboard.html');
    assert.equal(replaced.filter(u => u !== 'about:blank').length, opened, 'iframe에 새 화면을 열지 않는다');
    assert.ok(replaced.includes('about:blank'), '보이던 화면은 비운다');
    assert.equal(elements.empty.hidden, false, '빈 화면을 보여 준다');
    assert.ok(linksCalled >= 2);
    assert.equal(framesHidden, 0);
  } finally {
    globalThis.document = saved.document;
    if (saved.location === undefined) delete globalThis.location;
    else globalThis.location = saved.location;
  }
});

// #453 D1 + 맨 위 메뉴 눌린 표시: show()가 [data-view] 단추에 aria-current를 넣는다 —
// 지금 보는 화면만 'true', 나머지는 'false'다. 2026-11-17 결정으로 트리 0개여도 눌린 탭은 그대로 표시한다.
test("show()는 [data-view] 단추에 지금 보는 화면만 aria-current=true로 남긴다", () => {
  const replaced = [];
  const fakeEl = extra => ({
    hidden: false, title: '', dataset: {}, style: {}, attrs: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    contentWindow: { location: { href: 'about:blank', replace: url => replaced.push(url) } },
    addEventListener() {}, inert: false,
    setAttribute(name, value) { this.attrs[name] = String(value); },
    removeAttribute(name) { delete this.attrs[name]; },
    getAttribute(name) { return this.attrs[name] ?? null; },
    ...extra
  });
  const tabs = ['track59-sketchbook.html', 'track58-pinboard.html', 'track56-network.html']
    .map(view => fakeEl({ dataset: { view } }));
  const elements = { view: fakeEl(), 'view-next': fakeEl(), empty: fakeEl(), 'community-panel': { open: false, close() {} } };
  const saved = { document: globalThis.document, location: globalThis.location };
  globalThis.location = { origin: 'https://lovetree-4-0.pages.dev' };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), 
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    querySelectorAll: sel => (sel === '[data-view]' ? tabs : [])
  };
  try {
    let hasTree = true;
    const screens = createScreens({
      $: id => elements[id] ?? null,
      screens: [['book', 'track59-sketchbook.html', '책'], ['board', 'track58-pinboard.html', '보드'], ['network', 'track56-network.html', '지도']],
      getCurrent: () => 'src064-orbit.html',
      setCurrent() {},
      getSource: () => 'example',
      hasTree: () => hasTree,
      flowNavigation() {},
      applyTheme() {},
      writeLocation() {},
      links() {},
      onFrameReady() {}
    });
    screens.show('track59-sketchbook.html');
    assert.deepEqual(tabs.map(b => b.attrs['aria-current']), ['true', 'false', 'false'], '지금 보는 화면만 눌린 상태다');

    screens.show('track58-pinboard.html');
    assert.deepEqual(tabs.map(b => b.attrs['aria-current']), ['false', 'true', 'false'], '화면을 옮기면 눌린 표시도 옮겨간다');

    // 2026-11-17 대표 결정: 트리 0개 계정도 탭이 보이고, 눌린 탭은 "지금 보는 곳"으로 남는다.
    hasTree = false;
    screens.show('track56-network.html');
    assert.deepEqual(tabs.map(b => b.attrs['aria-current']), ['false', 'false', 'true'], '빈 화면에서도 눌린 탭 표시가 남는다');
  } finally {
    globalThis.document = saved.document;
    if (saved.location === undefined) delete globalThis.location;
    else globalThis.location = saved.location;
  }
});

// #583 '이 순간 열기': 지도를 특정 순간을 가운데 두고 열 요청이 있으면 show()가 프레임 주소에
// ?open=<순간>을 붙이고, 요청은 한 번 쓰면 지운다. 다른 화면에는 붙이지 않는다.
test("show()는 '이 순간 열기' 요청을 지도 프레임 주소 ?open=으로 옮기고 한 번만 쓴다", () => {
  const replaced = [];
  const fakeEl = () => ({
    hidden: false, title: '', dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    contentWindow: { location: { href: 'about:blank', replace: url => replaced.push(url) } },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, inert: false
  });
  const elements = { view: fakeEl(), 'view-next': fakeEl(), empty: fakeEl(), 'community-panel': { open: false, close() {} } };
  const saved = { document: globalThis.document, location: globalThis.location };
  globalThis.location = { origin: 'https://lovetree-4-0.pages.dev' };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), 
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    querySelectorAll: () => []
  };
  try {
    let pending = 'm9';
    const screens = createScreens({
      $: id => elements[id] ?? null,
      screens: [['network', 'track56-network.html', '관계 지도'], ['book', 'track59-sketchbook.html', '책']],
      getCurrent: () => 'src064-orbit.html',
      setCurrent() {},
      getSource: () => 'example',
      hasTree: () => true,
      flowNavigation() {},
      applyTheme() {},
      writeLocation() {},
      links() {},
      takeNetworkOpen: () => { const v = pending; pending = null; return v; },
      onFrameReady() {}
    });
    screens.show('track56-network.html');
    assert.equal(replaced.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/track56-network.html?open=m9', '지도 프레임 주소에 ?open=을 붙인다');
    // 요청은 한 번 소비된다 — 다음 지도 화면(탭으로 다시 열기)에는 붙지 않는다.
    screens.show('track59-sketchbook.html');
    assert.equal(replaced.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook.html', '다른 화면 주소에는 붙지 않는다');
    screens.show('track56-network.html');
    assert.equal(replaced.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/track56-network.html', '쓴 요청은 두 번 붙지 않는다');
  } finally {
    globalThis.document = saved.document;
    if (saved.location === undefined) delete globalThis.location;
    else globalThis.location = saved.location;
  }
});

// #713 후속(2026-11-16 보고): 그래프 화면만 views/graph/ 아래에 있다 — screenUrl이 하위 폴더를 빠뜨려
// #my/graph가 4.0 첫 화면으로 열렸다. show()가 만드는 iframe 주소와 화면 파일 실재를 고정한다.
test('show()는 그래프 화면 주소에 views/graph/ 하위 폴더를 붙인다', () => {
  const replaced = [];
  const fakeEl = () => ({
    hidden: false, title: '', dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    contentWindow: { location: { href: 'about:blank', replace: url => replaced.push(url) } },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, inert: false
  });
  const elements = { view: fakeEl(), 'view-next': fakeEl(), empty: fakeEl(), 'community-panel': { open: false, close() {} } };
  const saved = { document: globalThis.document, location: globalThis.location };
  globalThis.location = { origin: 'https://lovetree-4-0.pages.dev' };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), 
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    querySelectorAll: () => []
  };
  try {
    const screens = createScreens({
      $: id => elements[id] ?? null,
      screens: [['graph', 'track60-graph.html', '그래프 보기'], ['network', 'track56-network.html', '지도']],
      getCurrent: () => 'src064-orbit.html',
      setCurrent() {},
      getSource: () => 'server',
      hasTree: () => true,
      flowNavigation() {},
      applyTheme() {},
      writeLocation() {},
      links() {},
      onFrameReady() {}
    });
    screens.show('track60-graph.html');
    assert.equal(replaced.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/graph/track60-graph.html', '그래프 프레임 주소에 하위 폴더가 있다');
    screens.show('track56-network.html');
    assert.equal(replaced.at(-1), 'https://lovetree-4-0.pages.dev/v41/views/track56-network.html', '다른 화면 주소는 그대로다');
  } finally {
    globalThis.document = saved.document;
    if (saved.location === undefined) delete globalThis.location;
    else globalThis.location = saved.location;
  }
});

// 배포 주소(Cloudflare Pages)는 .html 요청을 .html 없는 주소로 308 되돌린다. 운영 화면에서는 안쪽 문서 주소가
// 우리가 연 주소와 글자가 달라, 첫 그림 준비 신호가 한 번도 기록되지 않고 공유 방문의 '펼치는 중' 안내가 남았다.
test('sameScreenUrl은 .html 을 뗀 주소를 같은 화면으로 보되 쿼리·화면·출처가 다르면 다르다고 본다', () => {
  const opened = 'https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook.html?tree=t1';
  assert.equal(sameScreenUrl(opened, opened), true);
  assert.equal(sameScreenUrl('https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook?tree=t1', opened), true);
  assert.equal(sameScreenUrl('https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook?tree=t2', opened), false);
  assert.equal(sameScreenUrl('https://lovetree-4-0.pages.dev/v41/views/track58-pinboard?tree=t1', opened), false);
  assert.equal(sameScreenUrl('https://example.test/v41/views/track59-sketchbook?tree=t1', opened), false);
  assert.equal(sameScreenUrl('about:blank', opened), false);
});

test('주소가 .html 없이 되돌려진 문서도 첫 그림 준비 표를 받는다', () => {
  const opened = 'https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook.html?tree=t1';
  const blank = { URL: 'about:blank' };
  const frame = { ownerDocument: { defaultView: { location: { hash: '#book' }, addEventListener() {}, LT41: {} } }, contentDocument: blank };
  observeNavigation(frame, opened, 'book');
  const redirected = { URL: 'https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook?tree=t1', defaultView: {} };
  frame.contentDocument = redirected;
  const ticket = frame.lt41ReadyTicket(redirected, 'doc-1', 'book');
  assert.ok(ticket, '되돌려진 주소여도 같은 화면이면 표를 준다');
  assert.equal(ticket.view, 'book');
  const other = { URL: 'https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook?tree=t2', defaultView: {} };
  frame.contentDocument = other;
  assert.equal(frame.lt41ReadyTicket(other, 'doc-2', 'book'), undefined, '다른 트리의 문서에는 표를 주지 않는다');
});

test('주소가 .html 없이 되돌려진 책·보드 문서의 상태 메시지를 현재 화면의 것으로 받아들인다', () => {
  const files = { book: 'track59-sketchbook', board: 'track58-pinboard' };
  for (const view of ['book', 'board']) {
    const opened = `https://lovetree-4-0.pages.dev/v41/views/${files[view]}.html?tree=t1`;
    const frame = { id: 'view', hidden: false, ownerDocument: { defaultView: { location: { hash: '#' + view }, addEventListener() {}, LT41: {} } }, contentDocument: { URL: 'about:blank' } };
    observeNavigation(frame, opened, view);
    frame.contentDocument = { URL: opened.replace('.html', ''), defaultView: {} };
    assert.equal(isCurrentViewMessage(frame, undefined), true, view + ': 되돌려진 주소의 문서가 보내는 선택·이동 메시지를 버리지 않는다');
    frame.contentDocument = { URL: `https://lovetree-4-0.pages.dev/v41/views/${files[view]}?tree=t2`, defaultView: {} };
    assert.equal(isCurrentViewMessage(frame, undefined), false, view + ': 다른 트리의 옛 문서가 보내는 메시지는 여전히 버린다');
  }
});

test('공유 방문의 첫 진입은 주소가 .html 없이 되돌려져도 불러온 뒤 로딩 안내를 숨긴다', () => {
  const loads = [];
  const fakeEl = () => ({
    hidden: false, title: '', dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    contentWindow: { location: { href: 'about:blank', replace() {} } },
    addEventListener: (type, handler) => { if (type === 'load') loads.push(handler); },
    setAttribute() {}, removeAttribute() {}, inert: false
  });
  const elements = { view: fakeEl(), 'view-next': fakeEl(), empty: fakeEl(), 'community-panel': { open: false, close() {} } };
  const saved = { document: globalThis.document, location: globalThis.location };
  globalThis.location = { origin: 'https://lovetree-4-0.pages.dev', hash: '#share/s1/book' };
  globalThis.document = {
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    querySelectorAll: () => []
  };
  try {
    const screens = createScreens({
      $: id => elements[id] ?? null,
      screens: [['book', 'track59-sketchbook.html', '책']],
      getCurrent: () => 'track59-sketchbook.html',
      setCurrent() {},
      getSource: () => 'share',
      hasTree: () => true,
      flowNavigation() {},
      applyTheme() {},
      writeLocation() {},
      links() {},
      onFrameReady() {}
    });
    screens.show('track59-sketchbook.html');
    assert.equal(elements.empty.hidden, false, '불러오는 동안은 안내를 보인다');
    // 배포 주소는 .html 없는 주소로 되돌려 보낸다.
    elements.view.contentWindow.location.href = 'https://lovetree-4-0.pages.dev/v41/views/track59-sketchbook';
    loads.splice(0).forEach(handler => handler());
    assert.equal(elements.empty.hidden, true, '되돌려진 주소여도 불러온 뒤에는 안내를 숨긴다');
  } finally {
    globalThis.document = saved.document;
    if (saved.location === undefined) delete globalThis.location;
    else globalThis.location = saved.location;
  }
});

// #2407 2단계: 화면 파일 이름이 세는 이름으로 바뀌고, 열기는 묶어서 보내며 1초 안 중복은 무시한다.
test('#2407 화면 열기 세기: 파일 이름 매핑과 묶음 보내기, 1초 중복 무시', async () => {
  assert.equal(metricForScreenFile('track61-tree.html'), 'view_tree');
  assert.equal(metricForScreenFile('track58-pinboard.html'), 'view_board');
  assert.equal(metricForScreenFile('track59-sketchbook.html'), 'view_book');
  assert.equal(metricForScreenFile('track56-network.html'), 'view_map');
  assert.equal(metricForScreenFile('track60-graph.html'), 'view_map');
  assert.equal(metricForScreenFile('track32-bookshelf.html'), 'view_shelf');
  assert.equal(metricForScreenFile('src064-orbit.html'), null);

  const sent = [];
  const savedFetch = globalThis.fetch;
  const savedDocument = globalThis.document;
  globalThis.document = { body: { dataset: { member: 'in' } } };
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200 }; };
  try {
    const t0 = 1_000_000;
    assert.equal(recordView('view_tree', t0), true);
    assert.equal(recordView('view_tree', t0 + 500), false, '1초 안 같은 화면 중복은 무시한다');
    assert.equal(recordView('view_tree', t0 + 1500), true, '1초가 지나면 다시 센다');
    assert.equal(recordView('view_explore', t0 + 1600), true);
    assert.equal(recordView('bogus', t0 + 1700), false);
    assert.equal(await flushUsageViews(), 3);
    assert.equal(sent.length, 1, '묶어서 한 번에 보낸다');
    assert.equal(sent[0].url, '/api/usage/views');
    assert.deepEqual(JSON.parse(sent[0].init.body), { views: { view_tree: 2, view_explore: 1 } });
    // 보내기 실패는 던지지 않는다(화면 흐름에 영향 없음).
    globalThis.fetch = async () => { throw new Error('연결 실패'); };
    recordView('view_book', t0 + 10000);
    assert.equal(await flushUsageViews(), 1);
  } finally {
    globalThis.fetch = savedFetch;
    await flushUsageViews();
    if (savedDocument === undefined) delete globalThis.document;
    else globalThis.document = savedDocument;
  }
});

test('#2407 화면 열기 세기: 로그인하지 않았으면 보내지 않고 로그인하면 보낸다', async () => {
  const sent = [];
  const savedFetch = globalThis.fetch;
  const savedDocument = globalThis.document;
  const body = { dataset: { member: 'out' } };
  globalThis.document = { body };
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200 }; };
  try {
    const t0 = 2_000_000;
    assert.equal(recordView('view_tree', t0), false, '로그아웃 방문자의 열기는 세지 않는다');
    assert.equal(await flushUsageViews(), 0);
    assert.equal(sent.length, 0, '로그아웃이면 요청을 보내지 않는다');
    body.dataset.member = 'in';
    assert.equal(recordView('view_tree', t0 + 5000), true, '로그인하면 센다');
    assert.equal(await flushUsageViews(), 1);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, '/api/usage/views');
    assert.deepEqual(JSON.parse(sent[0].init.body), { views: { view_tree: 1 } });
    assert.equal(recordView('view_board', t0 + 10000), true);
    body.dataset.member = 'out';
    assert.equal(await flushUsageViews(), 0, '보내기 전에 로그아웃이면 보내지 않는다');
    assert.equal(sent.length, 1);
  } finally {
    globalThis.fetch = savedFetch;
    await flushUsageViews();
    if (savedDocument === undefined) delete globalThis.document;
    else globalThis.document = savedDocument;
  }
});

test('#790 탭 제목: 화면 파일·둘러보기·방문·설정 창이 언어별 사전 제목을 따르고 우선순위가 맞다', () => {
  const faces = {
    'src064-orbit.html': ['home.docTitle', '러브트리 4.1 · 첫 화면', 'Lovetree 4.1 · Home'],
    'track32-bookshelf.html': ['shelf.docTitle', '러브트리 4.1 · 서재', 'LoveTree 4.1 · Library'],
    'track61-tree.html': ['tree.docTitle', '러브트리 4.1 · 트리 보기', 'LoveTree 4.1 · Tree view'],
    'track58-pinboard.html': ['board.docTitle', '러브트리 4.1 · 기억 보드', 'LoveTree 4.1 · Memory board'],
    'track59-sketchbook.html': ['book.docTitle', '러브트리 4.1 · 책', 'LoveTree 4.1 · Book'],
    'track56-network.html': ['map.docTitle', '러브트리 4.1 · 관계 지도', 'LoveTree 4.1 · Relationship map'],
    'track60-graph.html': ['graph.docTitle', '러브트리 4.1 · 그래프 보기', 'LoveTree 4.1 · Graph view'],
    'first-journey.html': ['journey.pageTitle', '러브트리 · 첫 여정', 'LoveTree · First journey'],
  };
  try {
    for (const [lang, index] of [['ko', 1], ['en', 2]]) {
      setI18nLang(lang);
      for (const [file, [key, koText, enText]] of Object.entries(faces)) {
        assert.equal(docTitleKeyFor({ file }), key, `${lang} ${file} key`);
        assert.equal(docTitleText({ file }), lang === 'ko' ? koText : enText, `${lang} ${file}`);
      }
      // 창/화면이 겹쳤을 때의 우선순위: 설정 창 > 둘러보기 > 방문 > 지금 화면.
      assert.equal(docTitleKeyFor({ file: 'track59-sketchbook.html', visiting: true, exploring: true, settingsOpen: true }), 'settings.docTitle');
      assert.equal(docTitleKeyFor({ file: 'track59-sketchbook.html', visiting: true, exploring: true }), 'explore.docTitle');
      assert.equal(docTitleKeyFor({ file: 'track59-sketchbook.html', visiting: true }), 'visit.docTitle');
      assert.equal(docTitleKeyFor({ file: 'track59-sketchbook.html' }), 'book.docTitle');
      const titleFor = (lang === 'ko' ? { explore: '러브트리 4.1 · 둘러보기', visit: '러브트리 4.1 · 방문', settings: '러브트리 4.1 · 설정', person: '@tree_keeper · 러브트리' } : { explore: 'LoveTree 4.1 · Explore', visit: 'LoveTree 4.1 · Visit', settings: 'LoveTree 4.1 · Settings', person: '@tree_keeper · LoveTree' });
      assert.equal(docTitleText({ exploring: true }), titleFor.explore);
      assert.equal(docTitleText({ visiting: true }), titleFor.visit);
      assert.equal(docTitleText({ settingsOpen: true }), titleFor.settings);
      // #2921: 사람 페이지 제목은 공개 아이디를 쓰고, 설정 창 > 사람 페이지 > 둘러보기 > 방문 > 지금 화면 순이다.
      assert.equal(docTitleKeyFor({ file: 'track58-pinboard.html', personHandle: 'tree_keeper' }), 'person.docTitle');
      assert.equal(docTitleText({ personHandle: 'tree_keeper' }), titleFor.person);
      assert.equal(docTitleKeyFor({ personHandle: 'tree_keeper', settingsOpen: true }), 'settings.docTitle');
    }
    const doc = { title: '' };
    setI18nLang('en');
    assert.equal(applyDocumentTitle(doc, { file: 'track58-pinboard.html' }), 'LoveTree 4.1 · Memory board');
    assert.equal(doc.title, 'LoveTree 4.1 · Memory board');
    assert.equal(applyDocumentTitle(doc, { file: 'track58-pinboard.html', exploring: true }), 'LoveTree 4.1 · Explore');
    assert.equal(doc.title, 'LoveTree 4.1 · Explore');
    // #2921: 사람 페이지에 들어가면 '@아이디 · LoveTree', 떠나면 원래 화면 제목으로 돌아온다.
    assert.equal(applyDocumentTitle(doc, { file: 'track58-pinboard.html', personHandle: 'tree_keeper' }), '@tree_keeper · LoveTree');
    assert.equal(doc.title, '@tree_keeper · LoveTree');
    assert.equal(applyDocumentTitle(doc, { file: 'track58-pinboard.html', personHandle: '' }), 'LoveTree 4.1 · Memory board');
    assert.equal(doc.title, 'LoveTree 4.1 · Memory board');
  } finally {
    setI18nLang('ko');
  }
});
