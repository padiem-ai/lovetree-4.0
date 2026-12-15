import test from 'node:test';
import { fakeDocument, fakeEl, fakeFind } from './helpers/fake-dom.mjs';
import { createCommunityApi } from '../public/v41/community-api.mjs';
import { mountMoments } from '../public/v41/community-moments.mjs';
import { readRememberedScope } from '../public/v41/community-moment-preferences.mjs';
import { createShareApi } from '../public/v41/share-api.mjs';
import assert from 'node:assert/strict';
import { screenForView } from '../public/v41/shell/navigation.mjs';

const screens = ['home', 'explore', 'shelf', 'tree', 'board', 'book', 'map'];
import { openTools, runOpen } from '../public/v41/assist/tool-open.mjs';

test('서버에서도 선언을 읽고, 화면 키 일곱 개만 기존 셸로 보낸다', () => {
  assert.deepEqual(openTools.find(t => t.name === 'open_screen').choices, { screen: screens });
  const calls = [];
  const doc = { querySelector: s => s === '.brand' && { click: () => calls.push('home') } };
  const ctx = {
    $: id => id === 'view' ? { ownerDocument: doc } : id === 'community-menu' && { click: () => calls.push('explore') },
    show: (...args) => calls.push(args)
  };
  for (const screen of screens) assert.equal(runOpen(ctx, 'open_screen', { screen }, {}), true);
  assert.deepEqual(calls, ['home', 'explore', ...['shelf', 'tree', 'board', 'book', 'network']
    .map(view => [screenForView(view)[1], true, '', true])]);
  for (const screen of ['graph', 'network', 'settings', '__proto__', 'https://example.invalid/', undefined]) {
    assert.equal(runOpen(ctx, 'open_screen', { screen }, {}), false);
  }
  assert.equal(calls.length, screens.length);
  assert.equal(runOpen({}, 'open_screen', { screen: 'tree' }, {}), false);
  assert.equal(runOpen({ show: () => false }, 'open_screen', { screen: 'book' }, {}), false);
  assert.equal(runOpen(ctx, 'constructor', {}, {}), false);
});

function scene() {
  const calls = [], elements = new Map();
  const state = { owned: true, writable: true, subject: 'local', dirty: false };
  const $ = id => elements.get(id);
  const doc = { getElementById: $, querySelector: $, defaultView: { LT41: { tree: { id: 'old' } } } };
  const add = (id, props = {}) => {
    const node = { id, ownerDocument: doc, click: () => calls.push(id), focus: () => calls.push('focus:' + id), ...props };
    elements.set(id, node);
    return node;
  };
  add('view', { contentDocument: doc });
  const ctx = { $, source: 'server', current: screenForView('tree')[1], member: { snapshot: () => state },
    model: { trees: [{ id: 'old' }, { id: 'new' }] } };
  return { ctx, state, add, calls, doc };
}

test('일반 메뉴와 설정: 지정한 입구만 열고 내 소식은 서버 읽음 처리 직전에 멈춘다', () => {
  const { ctx, add, calls } = scene();
  for (const [name, id] of [['open_guide', 'account-guide'], ['open_feedback', 'account-feedback'],
    ['open_my_journal', 'account-journal'], ['open_notices', 'notices-link'], ['open_assets', 'settings-assets-open']]) {
    const button = add(id);
    assert.equal(runOpen(ctx, name), true, name);
    assert.equal(calls.pop(), id);
    button.disabled = true;
    assert.equal(runOpen(ctx, name), false);
  }
  ctx.openAccountSettings = options => calls.push(options);
  ctx.openAssistPanel = () => calls.push('assist');
  assert.equal(runOpen(ctx, 'open_assist'), true);
  assert.equal(runOpen(ctx, 'open_settings'), true);
  assert.equal(runOpen(ctx, 'open_settings_section', { section: 'records' }), true);
  assert.equal(runOpen(ctx, 'open_settings_section', { section: 'withdraw' }), false);
  assert.deepEqual(calls.splice(0), ['assist', {}, { section: 'records' }]);
  add('account-my-news');
  const menu = add('account-popover', { hidden: true });
  ctx.openAccountMenu = () => { calls.push('menu'); menu.hidden = false; };
  ctx.shellSettings = { openMyNews: () => assert.fail('읽음 기록 금지') };
  assert.equal(runOpen(ctx, 'open_my_news'), true);
  assert.deepEqual(calls, ['menu', 'focus:account-my-news']);
});

test('가져오기·순간 추가·새 트리·최근 삭제는 판만 연다. 방문·쓰기 불가·저장 중에는 실행하지 않는다', () => {
  const { ctx, state, add, calls } = scene();
  const entries = { bookmark_import: 'bookmark-import-open', open_playlist_import: 'playlist-import-open',
    open_write: 'write-menu', open_trash: 'trash-open' };
  for (const id of Object.values(entries)) add(id, { onclick: () => {} });
  ctx.openFirstJourney = () => calls.push('journey');
  for (const name of [...Object.keys(entries), 'open_first_journey']) {
    assert.equal(openTools.find(t => t.name === name)?.owned, true, name);
    assert.equal(runOpen(ctx, name, {}, {}), true, name);
    assert.equal(calls.pop(), entries[name] || 'journey');
    state.writable = false;
    assert.equal(runOpen(ctx, name), false);
    state.writable = true;
    state.dirty = true;
    assert.equal(runOpen(ctx, name), false);
    state.dirty = false;
    ctx.source = 'share';
    assert.equal(runOpen(ctx, name), false);
    ctx.source = 'server';
  }
  assert.deepEqual(calls, []);
});

test('서재에서는 실제 탭의 가운데 책 선택을 보존하고 내 순간 검색창을 다시 닫지 않는다', () => {
  const { ctx, add, calls, doc } = scene();
  ctx.current = screenForView('shelf')[1];
  const board = screenForView('board')[1];
  add('tree-views', { querySelector: s => s === `[data-view="${board}"]` && add('board') });
  assert.equal(runOpen(ctx, 'open_screen', { screen: 'board' }), true);
  const search = add('shelfMomentSearch', { hidden: true });
  add('shelfMomentLaunch', { click() { calls.push('launch'); search.hidden = false; } });
  const input = add('shelfMomentQuery', { value: '로컬 입력' });
  assert.equal(runOpen(ctx, 'search_my_moments', { query: '원격 입력' }), true);
  assert.equal(runOpen(ctx, 'search_my_moments'), true);
  assert.equal(input.value, '로컬 입력');
  assert.deepEqual(calls, ['board', 'launch', 'focus:shelfMomentQuery', 'focus:shelfMomentQuery']);
  doc.readyState = 'loading';
  assert.equal(runOpen(ctx, 'search_my_moments'), false);
});

test('내 트리는 새로 그린 메뉴에서 해결된 대상만 선택하고, 관리·정리·태그·전체 순간 입구와 연결 목록을 연다', () => {
  const { ctx, add, calls, state, doc } = scene();
  ctx.renderTreeMenu = () => calls.push('render');
  const rows = ['old', 'new'].map(treeId => add('pick:' + treeId, { dataset: { treeId } }));
  add('tree-popover', { querySelectorAll: () => rows, querySelector: s => add(s) });
  assert.equal(openTools.find(t => t.name === 'select_tree')?.target, 'tree');
  assert.equal(runOpen(ctx, 'select_tree', { treeId: 'new' }), false);
  assert.equal(runOpen(ctx, 'select_tree', {}, { treeId: 'gone' }), false);
  assert.equal(runOpen(ctx, 'select_tree', {}, { treeId: 'new' }), true);
  assert.deepEqual(calls.splice(0), ['render', 'pick:new']);
  for (const action of ['manage', 'tags', 'cleanup', 'moments']) {
    assert.equal(runOpen(ctx, 'open_tree_panel', { action }), true);
    assert.deepEqual(calls.splice(0), ['render', `[data-tree-action="${action}"]`]);
  }
  assert.equal(runOpen(ctx, 'open_tree_panel', { action: 'share' }), false);
  add('button.lt-toolbar-tree-choice');
  assert.equal(runOpen(ctx, 'open_tree_panel', { action: 'picker' }), true);
  state.writable = false;
  assert.equal(runOpen(ctx, 'select_tree', {}, { treeId: 'new' }), false);
  ctx.links = () => calls.push('links');
  ctx.panel = id => calls.push(id);
  assert.equal(runOpen(ctx, 'open_connections'), true);
  assert.deepEqual(calls, ['button.lt-toolbar-tree-choice', 'links', 'connection-panel']);
  doc.defaultView.LT41 = null;
  assert.equal(runOpen(ctx, 'open_connections'), false);
});

function exploreScene(view = 'trees.shelf') {
  const state = scene();
  const { add, doc } = state;
  const list = add('community-panel', { open: true, assistView: () => ({ view }), querySelector: doc.querySelector,
    querySelectorAll: selector => doc.querySelector(selector) || [] });
  const moments = add('#community-moments-panel', { hidden: view !== 'moments', querySelector: doc.querySelector,
    querySelectorAll: list.querySelectorAll, assistView: () => ({ selection: ['shared', 'now'] }) });
  return { ...state, list, moments };
}

test('공개 카드의 공유 별칭으로만 방문하고 고른 공개자만 연다. 검색어는 현지 칸의 값만 쓴다', () => {
  const { ctx, add, calls, list } = exploreScene();
  const selector = '#community-list .community-card[data-share-id]';
  const card = add('card', { dataset: { shareId: 'shared' }, querySelector: s => add(s) });
  list.querySelectorAll = s => s === selector ? [card] : [];
  assert.equal(runOpen(ctx, 'open_public_visit', { shareId: 'shared' }), false);
  assert.equal(runOpen(ctx, 'open_public_visit', {}, { shareId: 'wrong' }), false);
  assert.equal(runOpen(ctx, 'open_public_visit', {}, { shareId: 'shared' }), true);
  assert.equal(runOpen(ctx, 'open_public_owner', {}, { shareId: 'shared' }), true);
  assert.deepEqual(calls.splice(0), ['.community-card-open', 'a.community-card-handle-link']);
  card.hidden = true;
  assert.equal(runOpen(ctx, 'open_public_visit', {}, { shareId: 'shared' }), false);
  add('.community-favorites-toggle');
  add('.community-search-toggle');
  add('#community-query', { value: '기기에 적은 말' });
  add('#community-search-form', {
    requestSubmit() { this.onsubmit(); },
    onsubmit: () => calls.push('submit:' + ctx.$('#community-query').value)
  });
  assert.equal(runOpen(ctx, 'open_favorites'), true);
  assert.equal(runOpen(ctx, 'open_search'), true);
  assert.equal(runOpen(ctx, 'search_explore', { query: '모델 임의 검색어' }), true);
  assert.deepEqual(calls.splice(0), ['.community-favorites-toggle', '.community-search-toggle', 'submit:기기에 적은 말']);
  ctx.$('#community-query').value = '';
  assert.equal(runOpen(ctx, 'search_explore'), true);
  assert.deepEqual(calls, ['.community-search-toggle']);
  list.open = false;
  assert.equal(runOpen(ctx, 'open_search'), false);
});

test('탭과 정렬은 정해진 단추로 이동하고 저장되는 보기와 지역 설정은 입구만 연다', () => {
  const { ctx, add, calls } = exploreScene();
  add('#community-tab-moments');
  add('#community-sort-popular');
  add('#community-more');
  add('.community-region-trigger');
  add('.community-discover-view-button');
  assert.equal(runOpen(ctx, 'set_explore_sort', { sort: 'popular' }), true);
  assert.equal(runOpen(ctx, 'set_explore_sort', { sort: 'all' }), false);
  for (const action of ['more', 'region', 'display']) assert.equal(runOpen(ctx, 'open_explore_panel', { action }), true);
  assert.equal(runOpen(ctx, 'select_explore_tab', { tab: 'moments' }), true);
  assert.deepEqual(calls, ['#community-sort-popular', '#community-more', '.community-region-trigger',
    'focus:.community-discover-view-button', '#community-tab-moments']);
});

test('둘러보기 순간: 자동 넘김은 저장하지 않고 소리만 조절하며 댓글이 열리면 넘기지 않는다', () => {
  const { ctx, add, calls, moments } = exploreScene('moments');
  const arrows = [add('prev'), add('next')];
  moments.querySelectorAll = s => s === '.moments-step' ? arrows : [];
  add('.moments-stage');
  add('.moments-frame:not(.moments-next)');
  const comments = add('.moments-comments-dialog', { hidden: true });
  add('.moments-end-toggle');
  add('.moments-rail-button.is-sound');
  add('.moments-scope-trigger');
  for (const direction of ['previous', 'next']) assert.equal(runOpen(ctx, 'step_explore_moment', { direction }), true);
  for (const action of ['auto_next', 'sound']) assert.equal(runOpen(ctx, 'set_explore_moment_playback', { action }), true);
  assert.equal(runOpen(ctx, 'open_explore_panel', { action: 'scope' }), true);
  comments.hidden = false;
  assert.equal(runOpen(ctx, 'step_explore_moment', { direction: 'next' }), false);
  assert.equal(runOpen(ctx, 'step_explore_moment', { direction: 'last' }), false);
  assert.equal(runOpen(ctx, 'search_explore'), false);
  assert.deepEqual(calls, ['prev', 'next', 'focus:.moments-end-toggle', '.moments-rail-button.is-sound', '.moments-scope-trigger']);
});

function momentDocument(t) {
  const doc = fakeDocument();
  const create = doc.createElement;
  doc.createElement = tag => {
    const node = create(tag);
    node.querySelectorAll = selector => fakeFind(node, el => el.className?.split(' ').some(name => '.' + name === selector));
    node.querySelector = selector => node.querySelectorAll(selector)[0] || null;
    node.contains = target => fakeFind(node, el => el === target).length > 0;
    node.closest = () => null;
    node.prepend = (...items) => node.children.unshift(...items);
    node.remove = () => {
      const siblings = node.parentNode?.children;
      if (siblings?.includes(node)) siblings.splice(siblings.indexOf(node), 1);
      node.parentNode = null;
    };
    node.focus = () => { doc.activeElement = node; };
    node.addEventListener('click', event => node.onclick?.(event));
    return node;
  };
  doc.createElementNS = (_, tag) => doc.createElement(tag);
  doc.createTextNode = text => ({ textContent: text });
  const store = new Map();
  const globals = { document: doc, location: { origin: 'https://example.invalid' }, matchMedia: () => ({ matches: false }),
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  return doc;
}

test('둘러보기 트리의 마지막 순간에서 돌아가기로 이동하면 클릭 없이 초점만 옮기고 선택과 기억을 유지한다', async t => {
  const { runEntry } = await import('../public/v41/assist/tool-entry.mjs');
  const doc = momentDocument(t);
  const panel = doc.createElement('section');
  doc.querySelector = panel.querySelector;
  doc.querySelectorAll = panel.querySelectorAll;
  const item = { id: 'last', shareId: 'shared', videoId: 'abcdefghijk', treeTitle: '고른 트리' };
  const feed = mountMoments({ panel, api: {
    publicMoments: async ({ exclude }) => ({ ok: true, items: exclude ? [] : [item] }),
    publicShare: async () => ({ ok: true, tree: { moments: [item] } })
  } });
  try {
    feed.activate();
    await settled();
    doc.querySelector('.moments-tree-name').click();
    doc.querySelector('.moments-owner-only').click();
    await settled();
    assert.equal(feed.state().id, item.videoId);
    feed.step(1);
    await settled();

    const end = doc.querySelector('.moments-owner-end');
    const back = end.querySelector('.moments-owner-return');
    let clicks = 0;
    back.addEventListener('click', () => clicks++);
    const state = () => {
      const { scope, scopeShareId } = feed.state();
      return { current: { scope, shareId: scopeShareId }, remembered: readRememberedScope(), clicks, ended: !end.hidden };
    };
    const tree = { scope: 'tree', shareId: item.shareId };
    const before = state();
    assert.deepEqual(before, { current: tree, remembered: tree, clicks: 0, ended: true });
    assert.notEqual(doc.activeElement, back);
    const ctx = { $: id => id === 'view' && { ownerDocument: doc } };
    assert.equal(runEntry(ctx, 'open_panel_entry', { action: 'owner_back' }), true);
    await settled();
    assert.deepEqual(state(), before);
    assert.equal(doc.activeElement, back);

    back.click();
    await settled();
    const all = { scope: 'all', shareId: '' };
    assert.deepEqual(state(), { current: all, remembered: all, clicks: 1, ended: false });
  } finally {
    feed.deactivate();
  }
});

test('같은 순간은 실제 재생 항목과 단추가 일치할 때만, 옆 카드는 공유·순간 둘 다 맞을 때만 연다', () => {
  const { ctx, add, moments, calls } = exploreScene('moments');
  const now = { shareId: 'shared', momentId: 'now' };
  add('.moments-stage');
  const same = add('.lt-same-moment-trigger', { dataset: { sameMoment: 'shared:old' } });
  assert.equal(runOpen(ctx, 'open_same_moment', {}, now), false);
  same.dataset.sameMoment = 'shared:now';
  assert.equal(runOpen(ctx, 'open_same_moment', {}, { ...now, shareId: 'wrong' }), false);
  assert.equal(runOpen(ctx, 'open_same_moment', {}, now), true);
  const target = { shareId: 'shared', momentId: 'next' };
  const preview = add('preview', { assistMoment: target });
  moments.querySelectorAll = s => s === '.moments-preview-card' ? [preview] : [];
  assert.equal(runOpen(ctx, 'open_explore_moment', {}, { ...target, shareId: 'wrong' }), false);
  assert.equal(runOpen(ctx, 'open_explore_moment', {}, target), true);
  assert.deepEqual(calls, ['.lt-same-moment-trigger', 'preview']);
});

test('인기 무대는 보이는 목록으로 스크롤하고 투표는 하지 않는다', () => {
  const { ctx, add, calls } = exploreScene();
  const stages = add('#community-popular-stages', { scrollIntoView: () => calls.push('scroll') });
  assert.equal(runOpen(ctx, 'open_explore_panel', { action: 'stages' }), true);
  stages.hidden = true;
  assert.equal(runOpen(ctx, 'open_explore_panel', { action: 'stages' }), false);
  assert.deepEqual(calls, ['scroll']);
});

const settled = () => new Promise(resolve => setImmediate(resolve));
function readScene(data, view) {
  const fixture = exploreScene(view);
  const { ctx, doc, calls, list, add } = fixture;
  const win = doc.defaultView;
  win.location = { origin: 'https://example.invalid' };
  const nodes = [];
  doc.createElement = tag => {
    const node = fakeEl({ tag, ownerDocument: doc, children: [],
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; this.textContent = ''; },
      remove() { this.isConnected = false; },
      close() { this.open = false; this.dispatch('close'); }
    });
    nodes.push(node);
    return node;
  };
  doc.body = doc.createElement('body');
  list.querySelectorAll = () => [add('card', { dataset: { shareId: 'shared' } })];
  const fetchImpl = async (url, init) => {
    calls.push([url, init.method || 'GET']);
    return Response.json(await data(url));
  };
  win.fetch = fetchImpl;
  ctx.shareApi = createShareApi({ fetchImpl });
  ctx.myNewsApi = createCommunityApi({ fetchImpl });
  return { ...fixture, nodes, text: () => nodes.map(node => node.textContent).join(' ') };
}

test('내 의견·새 소식은 읽음 저장 없는 목록만, 공유는 현재 트리의 기존 수동 링크만 표시한다', async () => {
  const cases = [
    ['open_my_posts', '/api/board/mine', { posts: [{ body: '내 의견 본문', replies: [{ body: '답변 원문' }] }] }, '답변 원문'],
    ['open_updates', '/v41/updates.json', [{ version: '4.1.21', items: [{ text: '변경 내용' }] }], '변경 내용'],
    ['list_shares', '/api/shares', { shares: [
      { id: 'my-share', status: 'active', treeId: 'old' }, { id: 'omit1', treeId: 'new', status: 'active' },
      { id: 'omit2', treeId: 'old', origin: 'auto', status: 'active' }, { id: 'omit3', treeId: 'old', status: 'revoked' }
    ] }, 'https://example.invalid/t/my-share']
  ];
  for (const [name, path, body, expected] of cases) {
    const { ctx, calls, nodes, text } = readScene(() => body);
    assert.equal(runOpen(ctx, name), true, name);
    await settled();
    assert.deepEqual(calls, [[path, 'GET']]);
    assert.ok(nodes.some(node => node.tag === 'dialog' && node.open));
    assert.ok(text().includes(expected), name);
    assert.doesNotMatch(text(), /omit/);
  }
});

test('지연된 내 의견은 계정 변경 또는 판 닫기 뒤에 그리지 않는다', async () => {
  for (const change of ['account', 'close']) {
    const { promise, resolve } = Promise.withResolvers();
    const { ctx, nodes, text, state } = readScene(() => promise);
    assert.equal(runOpen(ctx, 'open_my_posts'), true);
    if (change === 'account') state.subject = 'other';
    else nodes.find(node => node.tag === 'dialog').close();
    resolve({ posts: [{ body: '이전 계정 의견' }] });
    await settled();
    assert.doesNotMatch(text(), /이전 계정 의견/);
  }
});

test('공개 트리와 순간 댓글은 카드 종류와 대상이 맞을 때만 해당 조회 API로 읽는다', async () => {
  for (const [name, view, target, path] of [
    ['read_comments', 'trees.tree', { shareId: 'shared' }, 'shared/comments'],
    ['read_moment_comments', 'moments', { shareId: 'shared', momentId: 'now' }, 'shared/moments/now/comments']
  ]) {
    const { ctx, calls, text, add } = readScene(() => ({ comments: [{ body: '<img> 댓글' }] }), view);
    add('.moments-stage');
    assert.equal(runOpen(ctx, name, {}, { ...target, shareId: 'gone' }), false);
    assert.equal(runOpen(ctx, name, {}, target), true);
    await settled();
    assert.deepEqual(calls, [['/api/community/shares/' + path, 'GET']]);
    assert.match(text(), /<img> 댓글/);
  }
});

test('순간 상단 도구는 무대 밖 머리줄에 있다. 범위 저장 없이 트리 고르기·즐겨찾기 목록만 연다', () => {
  const { ctx, add, list, calls, moments, doc } = exploreScene('moments');
  const top = ['.moments-scope-trigger', '.moments-end-toggle', '.moments-info-button', '.moments-size-toggle',
    '.moments-scope-chip[data-scope="tree"]', '.moments-artist-chip:not([data-artist])', '.community-region-trigger'];
  for (const key of top) add(key);
  moments.querySelector = key => top.includes(key) ? null : doc.querySelector(key);
  list.querySelector = key => top.includes(key) || key === '#community-moments-panel' ? doc.querySelector(key) : null;
  add('.moments-stage');
  add('.community-favorites-toggle');
  assert.equal(runOpen(ctx, 'open_explore_panel', { action: 'region' }), false); // 지역은 트리 탭 전용
  for (const action of ['scope', 'size', 'info', 'tree_picker']) {
    assert.equal(runOpen(ctx, 'open_explore_panel', { action }), true, action);
  }
  assert.equal(runOpen(ctx, 'set_explore_moment_playback', { action: 'auto_next' }), true);
  assert.equal(runOpen(ctx, 'open_favorites'), true);
  assert.deepEqual(calls, [top[0], top[3], 'focus:' + top[2], top[4], 'focus:' + top[1], top[5]]);
});

test('담기·댓글 창 위로 탭을 바꾸거나 다른 순간으로 넘어가지 않는다', () => {
  const { ctx, add, moments, calls } = exploreScene('moments');
  add('#community-tab-trees');
  add('.moments-stage');
  const modal = add('.moments-add-dialog', { hidden: false });
  const buttons = [add('up'), add('down')];
  moments.querySelectorAll = () => buttons;
  assert.equal(runOpen(ctx, 'step_explore_moment', { direction: 'next' }), false);
  modal.hidden = true;
  add('.moments-comments-dialog', { hidden: false });
  assert.equal(runOpen(ctx, 'select_explore_tab', { tab: 'trees' }), false);
  assert.deepEqual(calls, []);
});

test('둘러보기: 숨은 범위와 가려진 카드, 준비 중인 순간은 열지 않는다', () => {
  const { ctx, add, list, calls } = exploreScene();
  add('.community-tree-scope-trigger', { parentElement: { hidden: true } });
  assert.equal(runOpen(ctx, 'open_explore_panel', { action: 'scope' }), false);
  const card = add('card', { dataset: { shareId: 'shared' }, querySelector: () => null, checkVisibility: () => false });
  list.querySelectorAll = () => [card];
  assert.equal(runOpen(ctx, 'open_public_visit', {}, { shareId: 'shared' }), false);
  const loading = exploreScene('moments');
  loading.moments.assistView = () => ({ loading: true, selection: ['shared', 'now'] });
  loading.add('.moments-stage');
  loading.moments.querySelectorAll = () => [add('up'), add('down')];
  assert.equal(runOpen(loading.ctx, 'step_explore_moment', { direction: 'next' }), false);
  assert.deepEqual(calls, []);
});

test('계정 메뉴와 더보기는 이미 열렸으면 닫지 않는다. 순간 추가는 해당 탭만 열고 직접 입력을 기다린다', () => {
  const { ctx, add, calls, state } = scene();
  const account = add('account-popover', { hidden: true });
  const more = add('header-overflow', { hidden: true });
  ctx.openAccountMenu = () => { calls.push('account'); account.hidden = false; };
  add('mobile-more', { click() { calls.push('more'); more.hidden = false; } });
  for (const menu of ['account', 'more']) {
    for (let n = 0; n < 2; n++) assert.equal(runOpen(ctx, 'open_shell_menu', { menu }), true);
  }
  assert.deepEqual(calls.splice(0), ['account', 'more']);
  const panel = add('write-panel', { open: false });
  add('write-menu', { click() { calls.push('write'); panel.open = true; } });
  for (const tab of ['easy', 'find', 'detailed']) {
    add('write-tab-' + tab);
    assert.equal(runOpen(ctx, 'open_write_tab', { tab }), true);
    assert.deepEqual(calls.splice(0), ['write', 'write-tab-' + tab]);
    assert.equal(runOpen(ctx, 'open_write_tab', { tab }), false);
    panel.open = false;
  }
  state.dirty = true;
  assert.equal(runOpen(ctx, 'open_write_tab', { tab: 'find' }), false);
  assert.deepEqual(calls, []);
});

test('세부 설정은 기존 탭 안에서만 찾아가고, 확인 전에는 공개·숨김·번역·기본 탭 값을 바꾸지 않는다', async () => {
  const { ctx, add, calls, state } = scene();
  const dialog = add('account-settings', { open: false });
  ctx.openAccountSettings = async ({ section }) => { calls.push(section); dialog.open = true; };
  for (const [section, tab, id] of [
    ['write', 'records', 'account-settings-write'], ['share', 'records', 'account-settings-share'],
    ['blocked', 'records', 'account-settings-blocked'], ['hidden', 'records', 'account-settings-viewer-hide'],
    ['follows', 'records', 'account-settings-follows'], ['translation', 'data', 'account-settings-translation-lang'],
    ['usage', 'data', 'settings-usage'], ['advanced', 'data', 'account-settings-advanced'],
    ['reactions', 'account', 'account-settings-ai-reactions'], ['policy', 'account', 'account-settings-policy']
  ]) {
    add(id, { scrollIntoView: () => calls.push(id) });
    assert.equal(runOpen(ctx, 'open_settings_section', { section }), true, section);
    await settled();
    assert.deepEqual(calls.splice(0), [tab, id]);
    dialog.open = false;
  }
  assert.equal(runOpen(ctx, 'open_settings_section', { section: 'delete' }), false);
  assert.equal(runOpen(ctx, 'open_settings_section', { section: 'share' }), true);
  state.subject = 'another';
  await settled();
  assert.deepEqual(calls, ['records']);
});

test('순간 댓글은 해결된 대상만 사용한다. 트리 댓글의 다음 쪽도 응답에 든 커서만 쓴다', async () => {
  const now = { shareId: 'shared', momentId: 'now' };
  const moment = readScene(() => ({ comments: [{ body: '지금 순간 댓글' }] }), 'moments');
  moment.add('.moments-stage');
  assert.equal(runOpen(moment.ctx, 'read_comments', { target: now }, {}), false);
  assert.equal(runOpen(moment.ctx, 'read_comments', {}, now), true);
  await settled();
  assert.match(moment.text(), /지금 순간 댓글/);
  assert.deepEqual(moment.calls, [['/api/community/shares/shared/moments/now/comments', 'GET']]);
  const tree = readScene(url => url.includes('?') ? { comments: [{ body: '다음 쪽' }] }
    : { comments: [{ body: '처음 쪽' }], nextBefore: 'at|id' });
  assert.equal(runOpen(tree.ctx, 'read_comments', { cursor: 'model' }, { shareId: 'shared' }), true);
  await settled();
  const more = tree.nodes.find(node => node.tag === 'button' && node.textContent === '더 보기');
  assert.equal(more.hidden, false);
  more.onclick();
  more.onclick();
  await settled();
  assert.equal(more.hidden, true);
  assert.match(tree.text(), /처음 쪽.*다음 쪽/);
  assert.deepEqual(tree.calls, [['/api/community/shares/shared/comments', 'GET'], ['/api/community/shares/shared/comments?before=at%7Cid', 'GET']]);
});

test('목록이 늦게 왔을 때 본인 권한이 사라졌으면 개인정보를 그리지 않는다', async () => {
  const { promise, resolve } = Promise.withResolvers();
  const { ctx, text, state, nodes } = readScene(() => promise);
  assert.equal(runOpen(ctx, 'open_my_posts'), true);
  state.owned = false;
  resolve({ posts: [{ body: '유효했던 의견' }] });
  await settled();
  assert.doesNotMatch(text(), /유효했던 의견/);
  assert.equal(nodes.find(node => node.tag === 'dialog').open, false);
});

test('둘러보기 범위·즐겨찾기 세부 목록: 팔로우 신청·가수 별표 저장·트리 선택은 하지 않는다', () => {
  const { ctx, add, calls } = exploreScene();
  const scope = add('.community-tree-scope');
  add('.community-tree-scope-trigger', { parentElement: scope });
  const options = [add('all'), add('following')];
  scope.querySelectorAll = key => key === '.community-tree-scope-option' ? options : [];
  const favorites = add('#community-favorites', { open: false });
  add('.community-favorites-toggle', { click() { favorites.open = true; calls.push('favorites'); } });
  const artists = add('.community-favorites-add');
  const tabs = [add('artists', { click() { calls.push('artists'); artists.hidden = false; } }),
    add('trees', { click() { calls.push('trees'); artists.hidden = true; } })];
  favorites.querySelectorAll = key => key === '.community-favorites-tab' ? tabs : [];
  for (const action of ['all_trees', 'following', 'favorite_trees', 'artist_list']) {
    assert.equal(runOpen(ctx, 'open_explore_panel', { action }), true, action);
  }
  scope.hidden = true;
  assert.equal(runOpen(ctx, 'open_explore_panel', { action: 'following' }), false);
  assert.deepEqual(calls, ['all', 'following', 'favorites', 'trees', 'artists', '.community-favorites-add']);
  const moments = exploreScene('moments');
  moments.add('.moments-scope-chip[data-scope="follow"]');
  moments.add('.moments-menu-button');
  for (const action of ['following', 'menu']) assert.equal(runOpen(moments.ctx, 'open_explore_panel', { action }), true);
  assert.deepEqual(moments.calls, ['.moments-scope-chip[data-scope="follow"]', '.moments-menu-button']);
});

test('앞에 다른 모달이 남았거나 대상 단추가 폐기·비활성 상태라면 가로채지 않는다', () => {
  const { ctx, add, calls } = scene();
  const input = add('account-journal');
  const modal = add('dialog:modal', { open: true });
  add('community-menu');
  assert.equal(runOpen(ctx, 'open_my_journal'), false);
  assert.equal(runOpen(ctx, 'open_screen', { screen: 'explore' }), false);
  modal.open = false;
  const query = input.ownerDocument.querySelector;
  input.ownerDocument.querySelector = key => key === 'dialog:modal' ? null : query(key);
  input.isConnected = false;
  assert.equal(runOpen(ctx, 'open_my_journal'), false);
  input.isConnected = true;
  input.inert = true;
  assert.equal(runOpen(ctx, 'open_my_journal'), false);
  assert.deepEqual(calls, []);
});

test('열린 판: 보이는 로컬 단추만 사용하고 읽음·공유·외부 링크는 초점만 보낸다', async () => {
  const { runEntry } = await import('../public/v41/assist/tool-entry.mjs');
  const map = new Map(), clicks = [];
  const doc = { querySelector: () => null, querySelectorAll: sel => map.get(sel) || [] };
  const ctx = { $: id => id === 'view' ? { ownerDocument: doc } : null };
  function button(id) {
    return fakeEl({ id, closest: () => null, ownerDocument: doc, focus() { doc.activeElement = this; }, click() { clicks.push(id); } });
  }
  const share = button('share');
  map.set('#share-menu', [share]);
  const invoke = action => runEntry(ctx, 'open_panel_entry', { action });
  assert.equal(invoke('share'), true);
  assert.equal(doc.activeElement, share);
  assert.equal(invoke('constructor'), false);
  share.hidden = true;
  assert.equal(invoke('share'), false);
  const asset = button('asset');
  map.set('.asset-card-open', [asset, button('asset2')]);
  assert.equal(invoke('asset'), true);
  assert.equal(doc.activeElement, asset);
  assert.deepEqual(clicks, []);
  map.set('.asset-card-open', [asset]);
  assert.equal(invoke('asset'), true);
  assert.deepEqual(clicks, ['asset']);
});

test('열린 판의 목록 복귀·읽음·입력 폐기 구분과 단일 더 보기', async () => {
  const { runEntry } = await import('../public/v41/assist/tool-entry.mjs');
  const calls = [];
  const doc = { querySelector: () => null };
  const node = fakeEl({ closest: () => null, focus() { doc.activeElement = this; }, click() { calls.push('more'); } });
  const ctx = { $: () => ({ ownerDocument: doc }) };
  const run = (action, selector) => {
    doc.querySelectorAll = query => query === selector ? [node] : [];
    return runEntry(ctx, 'open_panel_entry', { action });
  };
  assert.equal(run('results', '.find-other-results'), true);
  assert.equal(doc.activeElement, node);
  assert.deepEqual(calls, []);
  assert.equal(run('person_more', '.person-more'), true);
  assert.deepEqual(calls, ['more']);
  node.hidden = true;
  assert.equal(run('person_more', '.person-more'), false);
});

test('열린 판의 장면 목록과 새 기록 입구, 현재 판이 바뀌면 옛 이동 제안은 무효', async () => {
  const { runEntry } = await import('../public/v41/assist/tool-entry.mjs');
  const { toolTurn } = await import('../public/v41/assist/tool-turn.mjs');
  const calls = [];
  const button = fakeEl({ closest: () => null, click() { calls.push('list'); } });
  const panel = { querySelectorAll: key => key === '.scene-picks-toggle' ? [button] : [] };
  let top = panel;
  const doc = { querySelector: () => top };
  const host = { $: () => ({ ownerDocument: doc }) };
  assert.equal(runEntry(host, 'open_panel_entry', { action: 'scenes' }), true);
  assert.deepEqual(calls, ['list']);
  const shot = { screen: 'home', cards: [] };
  const ctx = { toolHost: host, subject: 'a', toolExecutionEnabled: true, screenContextEnabled: true,
    readScreen: () => shot, confirmTools: async () => true };
  const payload = { screen_context: { screen: 'home', items: [] }, screen_refs: [] };
  const propose = toolTurn({ ctx, getContext: () => ctx, shot, payload, changed: () => false });
  const offer = propose({ name: 'open_panel_entry', arguments: { action: 'record' } });
  assert.equal(await offer.check(), true);
  top = { ...panel };
  assert.equal(await offer.check(), false);
});
