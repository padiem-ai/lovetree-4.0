import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy, layoutTree } from '../public/v41/views/tree/tree-layout.mjs';
import { VIEWS } from '../public/v41/views/shelf/shelf-views.mjs';
import { fakeEl } from './helpers/fake-dom.mjs';
import { checkCall, definitions } from '../public/v41/assist/tool-policy.mjs';
import { frameTools, runFrame } from '../public/v41/assist/tool-frames.mjs';

function scene(current) {
  const elements = new Map();
  const calls = [];
  const win = { LTDEMO: { treeId: 'tree-local', moments: [{ id: 'a' }, { id: 'b' }] } };
  const doc = {
    readyState: 'complete', location: { origin: 'https://frame.test', pathname: `/v41/views/${current}` }, defaultView: win,
    getElementById: id => elements.get(id) ?? null,
    querySelector: selector => elements.get(selector) ?? null,
    querySelectorAll: selector => elements.get(selector) ?? []
  };
  const frame = fakeEl({ contentDocument: doc });
  const ctx = { current, $: id => id === 'view' ? frame : null };
  function add(id, props = {}) {
    const el = fakeEl({
      id, ownerDocument: doc, closest: () => null,
      focus() { doc.activeElement = this; },
      click() { calls.push(id); this.onclick?.(); }, ...props
    });
    elements.set(id, el);
    return el;
  }
  return { ctx, frame, doc, win, add, calls, elements };
}

const book = 'track59-sketchbook.html';
test('서버에서 DOM 없이 선언을 읽고 지금 열린 책의 실제 앞뒤 단추만 누른다', () => {
  assert.equal(typeof runFrame, 'function');
  const { ctx, doc, frame, add, calls } = scene(book);
  const spec = frameTools.find(tool => tool.name === 'turn_book_page');
  assert.deepEqual(spec.choices, { direction: ['previous', 'next'] });
  assert.deepEqual(spec.screens, ['book']);
  const prev = add('prevBtn', { disabled: true });
  const next = add('nextBtn');
  const turn = direction => runFrame(ctx, 'turn_book_page', { direction }, {});
  assert.equal(turn('previous'), false);
  assert.equal(turn('next'), true);
  prev.disabled = false;
  assert.equal(turn('previous'), true);
  assert.equal(turn('prevBtn'), false);
  assert.equal(runFrame(ctx, 'turn_book_page', { direction: 'next', id: 'x' }, {}), false);
  assert.equal(runFrame(ctx, 'constructor', {}, {}), false);
  next.hidden = true;
  assert.equal(turn('next'), false);
  next.hidden = false;
  frame.hidden = true;
  assert.equal(turn('next'), false);
  frame.hidden = false;
  doc.readyState = 'loading';
  assert.equal(turn('next'), false);
  doc.readyState = 'complete';
  doc.location.pathname = '/v41/views/track32-bookshelf.html';
  assert.equal(turn('next'), false);
  ctx.current = 'track32-bookshelf.html';
  assert.equal(turn('next'), false);
  assert.deepEqual(calls, ['nextBtn', 'prevBtn']);
});

test('목차와 갈림길에서는 목록까지만 열고 현지 단추에 초점을 준다', () => {
  const { ctx, win, doc, add, calls, elements } = scene(book);
  const archive = add('archivePanel');
  const branch = add('branchModal');
  const tab = add('branchTab', { hidden: true, onclick: () => branch.classList.add('open') });
  const chapter = add('private-chapter');
  const path = add('private-branch');
  elements.set('#archivePanel button[data-jump]', [chapter]);
  elements.set('#branchChoices button[data-branch-target]', [path]);
  win.__TRACK59__ = { openArchive() { archive.classList.add('open'); } };
  assert.equal(runFrame(ctx, 'open_book_branch'), false);
  assert.equal(runFrame(ctx, 'open_book_index'), true);
  assert.equal(runFrame(ctx, 'select_book_chapter'), true);
  assert.equal(doc.activeElement, chapter);
  add('nextBtn');
  assert.equal(runFrame(ctx, 'turn_book_page', { direction: 'next' }), false);
  archive.classList.remove('open');
  tab.hidden = false;
  assert.equal(runFrame(ctx, 'open_book_branch'), true);
  assert.equal(runFrame(ctx, 'select_book_branch'), true);
  assert.equal(doc.activeElement, path);
  assert.deepEqual(calls, ['branchTab']);
});

test('책 재생은 실제 재생 판이 열린 뒤에만 제어하며 영상이 없는 경우를 구별한다', () => {
  const { ctx, add, calls, elements } = scene(book);
  const control = action => runFrame(ctx, 'control_book_playback', { action });
  const panel = add('playback');
  const launch = add('playAllBtn');
  const retry = add('pbRetry', { hidden: true });
  add('pbNext', { disabled: true });
  add('pbToggle');
  add('pbClose', { onclick: () => panel.classList.remove('open') });
  assert.equal(control('toggle'), false);
  assert.equal(control('open'), false);
  launch.onclick = () => panel.classList.add('open');
  assert.equal(control('open'), true);
  assert.equal(control('open'), false);
  assert.equal(control('toggle'), true);
  assert.equal(control('next'), false);
  assert.equal(control('retry'), false);
  retry.hidden = false;
  assert.equal(control('retry'), true);
  elements.set('#pbChips button[data-playback-index]', [add('local-chip')]);
  assert.equal(control('select'), true);
  assert.equal(control('close'), true);
  add('bookReelOpen', { onclick: launch.onclick });
  assert.equal(control('reel'), true);
  assert.deepEqual(calls, ['playAllBtn', 'playAllBtn', 'pbToggle', 'pbRetry', 'pbClose', 'bookReelOpen']);
});

const shelf = 'track32-bookshelf.html';
test('서재 회전 보기의 실제 이동과 양끝, 여러 줄 선반 구별', () => {
  const { ctx, add, elements } = scene(shelf);
  const viewport = add('shelfViewport', { dataset: { shelfView: 'carousel' } });
  const rail = fakeEl({ clientWidth: 800 });
  const cards = [0, 1].map(i => add('card' + i, { style: { setProperty() {} } }));
  const view = VIEWS.create('carousel');
  let center = 0;
  const deps = {
    rail: () => rail, railWidth: () => rail.clientWidth, cards: () => cards, books: () => cards,
    center: () => center, setCenter: i => { center = i; }, save() {}, arrows() {}, atmosphere() {},
    reported: i => elements.set('#shelfRail .book-card.is-center', cards[i]), relayout: () => view.layout(deps)
  };
  view.layout(deps);
  add('shelfNext', { onclick: () => view.move(1) });
  add('shelfPrev', { onclick: () => view.move(-1) });
  const move = direction => runFrame(ctx, 'move_shelf', { direction });
  assert.equal(move('next'), true);
  assert.equal(center, 1);
  assert.equal(move('next'), false);
  assert.equal(move('previous'), true);
  viewport.dataset.shelfView = 'shelf';
  assert.equal(move('next'), false);
  assert.equal(center, 0);
});

test('서재 안에서 이미 고른 책만 열고 닫는다. 읽음 표시를 남기는 표지는 건드리지 않는다', () => {
  const { ctx, doc, add, elements, calls } = scene(shelf);
  const reader = add('readerScreen');
  const cover = add('book3d');
  const sheet = add('turnSheet');
  const chapter = add('chapter');
  elements.set('#chapterList button[data-index]', [chapter]);
  add('shelfJump');
  add('openBookButton');
  add('closeBookButton');
  add('backToShelf');
  add('prevPage', { disabled: true });
  add('nextPage');
  const open = action => runFrame(ctx, 'open_shelf_book', { action });
  const turn = direction => runFrame(ctx, 'turn_shelf_page', { direction });
  assert.equal(open('open'), false);
  reader.classList.add('active');
  assert.equal(runFrame(ctx, 'select_book_chapter'), true);
  assert.equal(doc.activeElement, chapter);
  assert.equal(turn('next'), false);
  assert.equal(open('open'), true);
  cover.classList.add('open');
  assert.equal(turn('previous'), false);
  assert.equal(turn('next'), true);
  sheet.classList.add('turn-next');
  assert.equal(turn('next'), false);
  sheet.classList.remove('turn-next');
  assert.equal(open('close'), true);
  assert.equal(open('back'), true);
  assert.deepEqual(calls, ['openBookButton', 'nextPage', 'closeBookButton', 'backToShelf']);
});

const tree = 'track61-tree.html';
const target = { treeId: 'tree-local', momentId: 'a' };
function keys({ win, add }, onKey = () => {}) {
  win.KeyboardEvent = class extends Event {
    constructor(type, options) { super(type, options); this.key = options.key; }
  };
  const stage = new EventTarget();
  stage.addEventListener('keydown', event => { onKey(event.key); event.preventDefault(); });
  add('stage', { dispatchEvent: event => stage.dispatchEvent(event) });
}

test('트리 방향키와 확대·축소·뿌리·맞춤은 현재 무대에만 전달한다', () => {
  const frame = scene(tree);
  const { ctx, add, calls, win } = frame;
  keys(frame, key => calls.push(key));
  const state = { scale: 1 };
  win.__LT_TREE_VIEW__ = { state };
  add('zoomIn', { onclick: () => { state.scale = 3; } });
  add('zoomOut', { onclick: () => { state.scale = 1; } });
  add('goRoot');
  add('goFit');
  const move = action => runFrame(ctx, 'move_tree_view', { action });
  for (const key of ['left', 'right', 'up', 'down', 'zoom_in']) assert.equal(move(key), true);
  assert.equal(move('zoom_in'), false);
  for (const key of ['zoom_out', 'home', 'fit']) assert.equal(move(key), true);
  assert.deepEqual(calls, ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'zoomIn', 'zoomIn', 'zoomOut', 'goRoot', 'goFit']);
});

test('실제 트리 배치의 부모와 펼침 상태가 맞는 단추만 누르고 순간 상세를 연다', () => {
  const { ctx, add, win, elements, calls } = scene(tree);
  const root = buildHierarchy([{ id: 'a' }, ...Array.from({ length: 8 }, (_, i) => ({ id: 'leaf' + i, parentId: 'a' }))]);
  const state = { expanded: new Set() };
  win.__LT_TREE_VIEW__ = { state };
  const detail = add('treeDetail', { hidden: true });
  const draw = () => {
    const { cards } = layoutTree(root, { expanded: state.expanded });
    elements.set('#cards [data-kind][data-id]', cards.map(({ kind, id }) => add(id, {
      dataset: { kind, id }, onclick() {
        if (kind === 'moment') { state.pick = id; detail.hidden = false; return; }
        if (kind === 'bundle') state.expanded.add('a'); else state.expanded.delete('a');
        draw();
      }
    })));
  };
  draw();
  const toggle = action => runFrame(ctx, 'toggle_tree_branch', { action }, target);
  assert.equal(toggle('collapse'), false);
  assert.equal(toggle('expand'), true);
  assert.equal(toggle('expand'), false);
  assert.equal(toggle('collapse'), true);
  const open = at => runFrame(ctx, 'open_selected_moment', {}, at);
  assert.equal(open({}), false);
  assert.equal(open({ ...target, treeId: 'other' }), false);
  assert.equal(open({ ...target, momentId: 'b' }), false);
  assert.equal(open(target), true);
  assert.deepEqual(calls, ['a:bundle', 'a:fold', 'a']);
});

test('길 선택은 목록에만 초점을 주고 재생은 고정한 길에서만, 저장·삭제 확인 중에는 거절한다', () => {
  const { ctx, add, win, doc, elements, calls } = scene(tree);
  const paths = { pinned: false, playing: false, isPinned() { return this.pinned; }, isPlaying() { return this.playing; } };
  win.__LT_TREE_VIEW__ = { state: {}, paths };
  const bar = add('treePathBar', { dataset: { view: 'list' } });
  const chip = add('private-path');
  elements.set('#treePathChips button[data-path-id]', [add('invalid', { disabled: true }), chip]);
  add('treePathPlay', { onclick: () => { paths.playing = true; } });
  add('treePathClose', { onclick: () => { paths.pinned = false; } });
  add('treePlayNext');
  add('treePlayRetry', { hidden: true });
  add('treePlayClose', { onclick: () => { paths.playing = false; } });
  const select = action => runFrame(ctx, 'select_path', { action });
  const play = action => runFrame(ctx, 'control_path_playback', { action });
  assert.equal(select('select'), true);
  assert.equal(doc.activeElement, chip);
  assert.equal(runFrame(ctx, 'play_path'), false);
  assert.equal(play('next'), false);
  paths.pinned = true;
  bar.dataset.view = 'form';
  assert.equal(select('unpin'), false);
  assert.equal(runFrame(ctx, 'play_path'), false);
  bar.dataset.view = 'view';
  const confirm = add('treePathConfirm');
  assert.equal(select('select'), false);
  confirm.hidden = true;
  assert.equal(runFrame(ctx, 'play_path'), true);
  assert.equal(play('next'), true);
  assert.equal(play('retry'), false);
  assert.equal(play('close'), true);
  assert.equal(select('unpin'), true);
  assert.deepEqual(calls, ['treePathPlay', 'treePlayNext', 'treePlayClose', 'treePathClose']);
});

const board = 'track58-pinboard.html';
test('보드 카드는 순서와 무관하게 확인된 대상의 기존 상세 함수로 열고 걸러진 카드는 거절한다', () => {
  const { ctx, win, elements, add, calls } = scene(board);
  const detail = add('detail');
  const card = add('local', { dataset: { id: 'a' } });
  elements.set('#cardLayer .card[data-id]', [add('other', { dataset: { id: 'b' } }), card]);
  win.__LT58 = { state: { selected: 'b', view: { z: 1 } } };
  win.LT58Board = { selection: { selectMoment(id, open, opener) {
    calls.push([id, open, opener.id]);
    win.__LT58.state.selected = id;
    detail.classList.add('open');
  } } };
  add('plusBtn', { onclick: () => { win.__LT58.state.view.z += 0.1; } });
  add('minusBtn', { onclick: () => { win.__LT58.state.view.z -= 0.1; } });
  add('fitBtn');
  for (const action of ['zoom_in', 'zoom_out', 'fit']) assert.equal(runFrame(ctx, 'move_board_view', { action }), true);
  card.closest = () => card;
  assert.equal(runFrame(ctx, 'open_selected_moment', {}, target), false);
  card.closest = () => null;
  assert.equal(runFrame(ctx, 'open_selected_moment', {}, target), true);
  assert.deepEqual(calls, ['plusBtn', 'minusBtn', 'fitBtn', ['a', true, 'local']]);
});

test('보드 재생의 처음과 끝, 현재 장면 열기, 닫힌 재생기 제어 거부', () => {
  const { ctx, win, add, calls } = scene(board);
  const state = win.cinemaV11 = { active: false, beats: [1, 2], index: 0 };
  const start = () => { state.active = true; };
  const close = () => { state.active = false; };
  add('cinemaBtn', { onclick: start });
  add('cinemaFromMoment', { onclick: start });
  add('cinNext', { onclick: () => { state.index++; } });
  add('cinPrev', { onclick: () => { state.index--; } });
  add('cinPlay');
  add('cinRestart');
  add('cinExit', { onclick: close });
  add('enterBeat', { onclick: close });
  const play = action => runFrame(ctx, 'control_board_playback', { action });
  assert.equal(play('toggle'), false);
  assert.equal(play('from_selected'), false);
  assert.equal(play('start'), true);
  assert.equal(play('previous'), false);
  assert.equal(play('next'), true);
  assert.equal(play('next'), false);
  for (const action of ['previous', 'toggle', 'restart', 'close']) assert.equal(play(action), true);
  add('detail').classList.add('open');
  assert.equal(play('from_selected'), true);
  assert.equal(play('open'), false);
  state.focused = 'a';
  assert.equal(play('open'), true);
  assert.deepEqual(calls, ['cinemaBtn', 'cinNext', 'cinPrev', 'cinPlay', 'cinRestart', 'cinExit', 'cinemaFromMoment', 'enterBeat']);
});

test('카드가 전달한 검증된 별칭이 있어도 실행 대상은 셸이 푼 로컬 순간뿐이다', () => {
  const { ctx, add, win, elements, calls } = scene(tree);
  const state = {};
  win.__LT_TREE_VIEW__ = { state };
  add('treeDetail');
  const card = add('a', { dataset: { kind: 'moment', id: 'a' }, onclick() { state.pick = 'a'; } });
  elements.set('#cards [data-kind][data-id]', [card]);
  const tools = definitions(frameTools, { screen: 'tree', items: [{ type: 'moment', id: 'm1' }] }, {});
  const name = 'open_selected_moment';
  for (const alias of ['selected', 'm1']) {
    const call = checkCall(tools, { name, arguments: { target: alias } });
    assert.equal(runFrame(ctx, name, call.arguments, {}), false);
    assert.equal(runFrame(ctx, name, call.arguments, target), true);
  }
  assert.equal(checkCall(tools, { name, arguments: { target: 'a' } }), null);
  assert.deepEqual(calls, ['a', 'a']);
});

const map = 'track56-network.html';

test('실제 지도 비행 제어기: 첫 장면, 멈춤과 계속, 앞뒤, 도착한 순간 열기, 복귀 중 거부', () => {
  const { ctx, doc, win, add } = scene(map);
  const state = { scale: 1, tx: 0, ty: 0 };
  const nodes = win.LTDEMO.moments.map(({ id }, i) => ({ id, x: i * 20, y: 5, kind: 'moment' }));
  win.__lt = { state, nodes };
  win.LTDEMO.edges = [{ from: 'a', to: 'b', kind: 'parent' }];
  const panel = add('mapFlight', { hidden: true, style: { setProperty() {} }, contains: () => false });
  const viewer = add('ltViewer');
  add('mapFlyThumb', { replaceChildren() {} });
  const runtime = {
    // 시작과 도착을 같은 정수 시계로 잰다. 실제 시각의 소수부가 경계에서 820ms 미만으로 반올림될 수 있다.
    document: doc, performance: { now: () => 1000 }, LTDEMO: win.LTDEMO, clearTimeout, setTimeout: () => 1,
    addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} })
  };
  runtime.window = runtime;
  for (const file of ['network-model.js', 'network-flight.js']) {
    const url = new URL(`../public/v41/views/network/${file}`, import.meta.url);
    runInNewContext(readFileSync(url, 'utf8'), runtime);
  }
  const fly = runtime.createLT56Flight({
    $: id => doc.getElementById(id) || add(id), state, byId: Object.fromEntries(nodes.map(n => [n.id, n])), edges: [],
    readBounds: () => ({ BOX: { x: 0, y: 0, w: 800, h: 600 }, vw: 800, vh: 600 }),
    fitTransform: () => ({ scale: 1, tx: 0, ty: 0 }), prepare() {}, scheduleDraw() {},
    autoTitleOf: n => ({ clean: n.id }), openViewer: () => viewer.classList.add('open')
  });
  fly.sync();
  const control = action => runFrame(ctx, 'control_map_flight', { action });
  assert.equal(control('next'), false);
  assert.equal(control('start'), true);
  assert.equal(panel.hidden, false);
  assert.equal(control('previous'), false);
  assert.equal(control('pause'), true);
  assert.equal(state.flight.paused, true);
  assert.equal(control('pause'), true);
  assert.equal(state.flight.paused, false);
  assert.equal(control('next'), true);
  assert.equal(state.flight.index, 1);
  assert.equal(control('previous'), true);
  assert.equal(control('open'), false);
  fly.tick(state.flight.leg.start + fly.timing.moveMs);
  assert.equal(state.flight.arrived.id, 'a');
  assert.equal(control('open'), true);
  assert.equal(state.flight.paused, true);
  viewer.classList.remove('open');
  assert.equal(control('finish'), true);
  assert.equal(state.flight.returning, true);
  assert.equal(control('finish'), false);
});

test('지도에서는 살아 있는 점만 열고 연결 편집 중에는 이동·선택도 하지 않는다', () => {
  const frame = scene(map);
  const { add, win, ctx, calls } = frame;
  const nodes = [{ kind: 'moment', id: 'a' }];
  const state = { scale: 1 };
  const detail = add('detail');
  const connect = { on: false };
  const view = win.__lt = { state, nodes, connect: () => connect, selectMoment(node, center) {
    state.selected = node;
    if (center) detail.classList.add('open');
  } };
  const open = at => runFrame(ctx, 'open_selected_moment', {}, at);
  assert.equal(open({ ...target, momentId: 'b' }), false);
  assert.equal(open(target), true);
  assert.equal(state.selected, nodes[0]);
  keys(frame, key => calls.push(key));
  add('focusFirst', { onclick: () => view.selectMoment(nodes[0], true) });
  add('zoomIn', { onclick: () => { state.scale++; } });
  add('zoomOut', { onclick: () => { state.scale--; } });
  add('overviewBtn');
  assert.equal(runFrame(ctx, 'focus_map_first'), true);
  for (const action of ['zoom_in', 'zoom_out', 'overview', 'previous', 'next', 'last']) {
    assert.equal(runFrame(ctx, 'move_map_view', { action }), true);
  }
  connect.on = true;
  assert.equal(open(target), false);
  assert.equal(runFrame(ctx, 'move_map_view', { action: 'next' }), false);
  connect.on = false;
  nodes.length = 0;
  assert.equal(runFrame(ctx, 'focus_map_first'), false);
  assert.deepEqual(calls, ['focusFirst', 'zoomIn', 'zoomOut', 'overviewBtn', 'ArrowLeft', 'ArrowRight', 'End']);
});

test('지도 묶음은 단추 줄 또는 넘침 목록으로, 갈림길은 재생 중 열린 판으로만 초점을 옮긴다', () => {
  const { ctx, win, doc, add, calls, elements } = scene(map);
  const state = { view: 'network' };
  win.__lt = { state, nodes: [{ id: 'a', kind: 'moment' }] };
  const group = add('group');
  const branch = add('local-branch');
  const more = add('#mobileRibbon .ribbon-more', { hidden: true });
  const groups = add('ribbonGroups');
  more.onclick = () => groups.classList.add('is-open');
  const choose = () => runFrame(ctx, 'select_map_group');
  assert.equal(choose(), false);
  elements.set('#mobileRibbon > button[data-i]', [group]);
  assert.equal(choose(), true);
  assert.equal(doc.activeElement, group);
  more.hidden = false;
  const extra = add('extra');
  elements.set('#ribbonGroups button[data-i]', [extra]);
  assert.equal(choose(), true);
  assert.equal(doc.activeElement, extra);
  elements.set('#branchOptions button', [branch]);
  assert.equal(runFrame(ctx, 'choose_map_play_branch'), false);
  state.branchPause = true;
  state.play = { active: true };
  add('branchChooser').classList.add('open');
  assert.equal(runFrame(ctx, 'choose_map_play_branch'), true);
  assert.equal(doc.activeElement, branch);
  assert.deepEqual(calls, ['#mobileRibbon .ribbon-more']);
});

test('프레임 안 이동 보완: 트리 상세의 이전·다음, 책 끝의 첫 장 단추만 사용한다', () => {
  const { ctx, win, add, calls } = scene(tree);
  const state = { pick: 'a' };
  win.__LT_TREE_VIEW__ = { state };
  const detail = add('treeDetail', { hidden: true });
  const next = add('#treeDetailNext .ts-path-btn', { dataset: { go: 'b' }, onclick: () => { state.pick = 'b'; } });
  const step = direction => runFrame(ctx, 'step_tree_moment', { direction });
  assert.equal(step('next'), false);
  detail.hidden = false;
  assert.equal(step('previous'), false);
  assert.equal(step('next'), true);
  assert.deepEqual(calls, [next.id]);
  const reader = scene(book);
  const jump = () => runFrame(reader.ctx, 'open_book_first');
  assert.equal(jump(), false);
  reader.add('[data-story-end-first]');
  assert.equal(jump(), true);
  assert.deepEqual(reader.calls, ['[data-story-end-first]']);
});

test('서재의 표지·최근 순간은 사용자가 고르게 하고, 회전 보기에서 화살표가 접히면 자판 경로로 옮긴다', () => {
  const frame = scene(shelf);
  const { ctx, doc, add, calls, elements } = frame;
  add('shelfViewport', { dataset: { shelfView: 'carousel' } });
  const cover = add('cover');
  const recent = add('recent');
  elements.set('#shelfRail .book-card.is-center button[data-book-id]', [cover]);
  elements.set('#shelfRecentRow button[data-moment-id]', [recent]);
  assert.equal(runFrame(ctx, 'open_shelf_book', { action: 'focus' }), true);
  assert.equal(doc.activeElement, cover);
  assert.equal(runFrame(ctx, 'select_shelf_recent'), true);
  assert.equal(doc.activeElement, recent);
  const center = '#shelfRail .book-card.is-center';
  elements.set(center, cover);
  add('shelfNext', { hidden: true });
  keys(frame);
  doc.dispatchEvent = event => { if (event.key === 'ArrowRight') elements.set(center, add('next-cover')); };
  assert.equal(runFrame(ctx, 'move_shelf', { direction: 'next' }), true);
  assert.deepEqual(calls, []);
});

test('선택한 길의 재생 전용 입구와 길 만들기 입구를 구별한다', () => {
  const { ctx, win, add, calls } = scene(tree);
  let playing = false;
  win.__LT_TREE_VIEW__ = { state: { pick: 'a' }, paths: { isPlaying: () => playing, isPinned: () => false } };
  add('treeDetail');
  const pin = add('treeDetailPin', { dataset: { mode: 'pin' }, onclick() { playing = true; } });
  assert.equal(runFrame(ctx, 'play_path'), false);
  pin.dataset.mode = 'play';
  win.LTDEMO.readOnly = true;
  assert.equal(runFrame(ctx, 'play_path'), true);
  assert.equal(runFrame(ctx, 'play_path'), false);
  assert.deepEqual(calls, ['treeDetailPin']);
});

test('배포 주소에서 확장자가 생략돼도 같은 화면만 허용하고 다른 경로와 덮개 뒤는 거절한다', () => {
  const { ctx, doc, add, calls, elements } = scene(book);
  const first = () => runFrame(ctx, 'open_book_first');
  add('[data-story-end-first]');
  doc.location.pathname = `/other/${book}`;
  assert.equal(first(), false);
  doc.location.pathname = '/v41/views/track59-sketchbook';
  assert.equal(first(), true);
  elements.set('.lt-lightbox, dialog[open], #viewer.open, #addModal.open, #editModal.open, #nextChooser.open', add('cover'));
  assert.equal(first(), false);
  assert.deepEqual(calls, ['[data-story-end-first]']);
});

test('예시 지도에서만 고른 순간의 실제 경로를 재생하고 갈림길에서는 직접 선택을 기다린다', () => {
  const { ctx, win, doc, add, calls, elements } = scene(map);
  const nodes = win.LTDEMO.moments.map(({ id }) => ({ id, kind: 'moment' }));
  const state = { selected: nodes[0], trail: new Set(), preview: new Set() };
  win.__lt = { state, nodes };
  const path = { id: 'example', nodes: ['a', 'b'], branchAt: 1, children: ['child'] };
  const edges = [{ a: 'a', b: 'b', pathId: path.id, id: 'ab' }];
  const runtime = { document: doc, LTDEMO: { example: true } };
  runtime.window = runtime;
  for (const file of ['network-model.js', 'network-playback.js']) {
    const url = new URL(`../public/v41/views/network/${file}`, import.meta.url);
    runInNewContext(readFileSync(url, 'utf8'), runtime);
  }
  const choices = [];
  doc.createElement = () => add('local-option-' + choices.length);
  add('branchOptions', { appendChild: item => choices.push(item) });
  elements.set('#branchOptions button', choices);
  add('branchChooser');
  const detail = add('detail');
  const playback = runtime.createLT56Playback({
    $: id => doc.getElementById(id), state, nodes, edges, byId: { a: nodes[0], b: nodes[1] },
    pathById: { example: path, child: { label: 'local' } }, pathSequenceForNode: () => path,
    setMode() {}, showRouteStatus() {}, scheduleDraw() {}, toast() {}, rememberMapOpener() {}, recordMapOverlay() {}
  });
  add('cinemaFromMoment', { onclick: playback.startPlayback });
  add('mapPlayBtn', { onclick: playback.startPlayback });
  add('overviewBtn');
  const play = () => runFrame(ctx, 'play_map_path');
  assert.equal(play(), false);
  win.LTDEMO.example = true;
  state.selected = null;
  assert.equal(play(), false);
  state.selected = nodes[0];
  detail.classList.add('open');
  assert.equal(play(), true);
  assert.equal(state.animEdge, edges[0]);
  assert.equal(play(), false);
  playback.playbackArrive();
  assert.equal(state.branchPause, true);
  assert.equal(runFrame(ctx, 'move_map_view', { action: 'overview' }), false);
  assert.equal(runFrame(ctx, 'choose_map_play_branch'), true);
  assert.equal(doc.activeElement, choices[0]);
  assert.equal(state.branchPause, true);
  assert.deepEqual(calls, ['cinemaFromMoment']);
});

test('보드·지도는 화면에 있는 최근 순간이나 휴대폰 순간 고르기로만 초점을 보낸다', () => {
  for (const screen of [board, map]) {
    const { ctx, doc, win, elements, calls, add } = scene(screen);
    win.__lt = { state: {} };
    const focus = () => runFrame(ctx, 'focus_frame_moments');
    assert.equal(focus(), false);
    const recent = add('recent');
    elements.set('.lt1359-info button[data-moment-id]', [recent]);
    assert.equal(focus(), true);
    assert.equal(doc.activeElement, recent);
    recent.hidden = true;
    const picker = add('picker', { options: [] });
    elements.set('.lt-moment-picker select', [picker]);
    assert.equal(focus(), false);
    picker.options.push({ value: 'local' });
    assert.equal(focus(), true);
    assert.equal(doc.activeElement, picker);
    assert.deepEqual(calls, []);
    win.cinemaV11 = { active: true };
    win.__lt.state.flight = {};
    assert.equal(focus(), false);
  }
});

test('목록의 숨긴 항목은 건너뛰고 이미 선택한 장·길로 이동한다', () => {
  const { ctx, add, elements, doc } = scene(book);
  add('archivePanel').classList.add('open');
  const hidden = add('in-other-tab', { checkVisibility: () => false });
  const current = add('chosen');
  current.classList.add('current');
  elements.set('#archivePanel button[data-jump]', [hidden, add('first'), current]);
  assert.equal(runFrame(ctx, 'select_book_chapter'), true);
  assert.equal(doc.activeElement, current);
  const path = scene(tree);
  path.win.__LT_TREE_VIEW__ = { state: {}, paths: { isPlaying: () => true } };
  const playing = path.add('now');
  playing.setAttribute('aria-current', 'step');
  path.elements.set('#treePlayList button[data-index]', [path.add('first'), playing]);
  assert.equal(runFrame(path.ctx, 'control_path_playback', { action: 'select' }), true);
  assert.equal(path.doc.activeElement, playing);
});

test('다른 트리의 이전 프레임이나 책 넘김·서재 펼침 도중에는 추가 조작을 예약하지 않는다', () => {
  const { ctx, win, frame, add, calls } = scene(book);
  add('nextBtn');
  const turn = () => runFrame(ctx, 'turn_book_page', { direction: 'next' });
  const currentTree = { id: 'changed' };
  frame.ownerDocument = { defaultView: { LT41: { tree: currentTree } } };
  assert.equal(turn(), false);
  currentTree.id = win.LTDEMO.treeId;
  for (const machineState of ['PAGE_DRAGGING', 'PAGE_COMMITTING', 'LANDING']) {
    win.__TRACK59__ = { getState: () => ({ machineState }) };
    assert.equal(turn(), false);
  }
  assert.deepEqual(calls, []);
  const library = scene(shelf);
  library.add('readerScreen').classList.add('active');
  library.add('book3d').classList.add('dragging');
  library.add('openBookButton');
  assert.equal(runFrame(library.ctx, 'open_shelf_book', { action: 'open' }), false);
  assert.deepEqual(library.calls, []);
});

test('표시되지 않거나 중복된 대상은 임의로 고르지 않고, 접힌 도구 줄의 실제 단추는 허용한다', () => {
  const { ctx, add, win, elements, calls } = scene(board);
  const state = { selected: null };
  win.__LT58 = { state };
  const detail = add('detail');
  win.LT58Board = { selection: { selectMoment(id) { state.selected = id; detail.classList.add('open'); } } };
  const card = add('a', { dataset: { id: 'a' }, checkVisibility: () => false });
  const match = '#cardLayer .card[data-id]';
  elements.set(match, [card]);
  const open = () => runFrame(ctx, 'open_selected_moment', {}, target);
  assert.equal(open(), false);
  card.checkVisibility = () => true;
  elements.set(match, [card, add('duplicate', { dataset: { id: 'a' } })]);
  assert.equal(open(), false);
  assert.equal(state.selected, null);
  const menu = add('menu', { hidden: true });
  menu.classList.add('lt-toolbar-menu');
  add('fitBtn', { closest: query => query === '[hidden]' ? menu : null, checkVisibility: () => false });
  assert.equal(runFrame(ctx, 'move_board_view', { action: 'fit' }), true);
  assert.deepEqual(calls, ['fitBtn']);
});

test('도구 이동: 보이는 판의 등록된 단추 하나만 연다. 같은 후보가 여럿이면 임의로 누르지 않는다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const { ctx, add, calls, elements } = scene('track58-pinboard.html');
  const open = action => runNavigation(ctx, 'open_board_control', { action });
  const button = add('detailMapBtn');
  elements.set('#detailMapBtn', [button]);
  assert.equal(open('map'), true);
  assert.deepEqual(calls, ['detailMapBtn']);
  button.hidden = true;
  assert.equal(open('map'), false);
  button.hidden = false;
  assert.equal(open('delete'), false);
  assert.equal(open('constructor'), false);
  elements.set('#detailMapBtn', [button, add('other')]);
  assert.equal(open('map'), false);
  ctx.current = book;
  assert.equal(open('map'), false);
  assert.deepEqual(calls, ['detailMapBtn']);
});

test('도구 문맥: 배포판의 확장자 없는 주소도 같은 화면, 다른 프레임이면 제외', async () => {
  const { readScreen } = await import('../public/v41/assist/screen-reader.mjs');
  const { ctx, doc, frame } = scene('track58-pinboard.html');
  const shell = { querySelector: () => null, getElementById: ctx.$, body: { classList: { contains: () => false } },
    defaultView: { innerWidth: 1440, innerHeight: 900 } };
  Object.assign(frame, { isConnected: true, ownerDocument: shell, closest: () => null,
    getBoundingClientRect: () => ({ top: 0, left: 0, right: 100, bottom: 100 }) });
  ctx.treeId = 'tree-local';
  doc.location.pathname = '/v41/views/track58-pinboard';
  assert.equal(readScreen(ctx, null, shell)?.screen, 'board');
  doc.location.pathname = '/v41/views/track61-tree';
  assert.equal(readScreen(ctx, null, shell), null);
});

test('화면 도구: 트리·입력 판이 바뀌면 입구를 누르지 않고, 여러 카드 중 첫 건도 누르지 않는다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const { ctx, frame, doc, add, calls, elements } = scene('track61-tree.html');
  const click = action => runNavigation(ctx, 'open_tree_control', { action });
  frame.ownerDocument = { defaultView: { LT41: { tree: { id: 'other' } } } };
  elements.set('#treeDetailBoard', [add('board')]);
  assert.equal(click('board'), false);
  frame.ownerDocument.defaultView.LT41.tree.id = 'tree-local';
  elements.set('#treeDetailWhy .ts-why-add', [add('why')]);
  assert.equal(click('story'), true);
  elements.set('#treePathChips button[data-path-id]', [add('one'), add('two')]);
  assert.equal(click('paths'), true);
  assert.equal(doc.activeElement.id, 'one');
  assert.deepEqual(calls, ['why']);
});

test('도구 이동은 트리의 보기 위치 저장을 예약하지 않으며 처리 후에는 수동 저장을 막지 않는다', () => {
  const { ctx, win, add } = scene(tree);
  const state = { scale: 1 };
  let saves = 0;
  win.__LT_TREE_VIEW__ = { state };
  const zoom = add('zoomIn', { onclick() {
    state.scale++;
    if (!state.transientNavigation) saves++;
  } });
  assert.equal(runFrame(ctx, 'move_tree_view', { action: 'zoom_in' }), true);
  assert.equal(saves, 0);
  zoom.click();
  assert.equal(saves, 1);
});

test('그래프는 태그 제안 열기만, 여정의 제출 겸용 단추는 초점만 허용한다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const graph = scene('track60-graph.html');
  graph.doc.location.pathname = '/v41/views/graph/track60-graph';
  graph.elements.set('#shelfHint', [graph.add('shelfHint')]);
  assert.equal(runNavigation(graph.ctx, 'open_graph_tag_suggestions', {}), true);
  assert.deepEqual(graph.calls, ['shelfHint']);
  const journey = scene('first-journey.html');
  journey.elements.set('#primary', [journey.add('primary')]);
  assert.equal(runNavigation(journey.ctx, 'open_journey_book', {}), true);
  assert.equal(journey.doc.activeElement.id, 'primary');
  assert.deepEqual(journey.calls, []);
});

test('보조 입구는 원본 링크를 따라가지 않고, 점검 결과도 현재 소유한 순간만 연다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const { ctx, add, elements, doc, calls } = scene(tree);
  elements.set('[data-lt-title-edit]', [add('title')]);
  assert.equal(runNavigation(ctx, 'open_frame_entry', { action: 'title' }), true);
  elements.set('#treeDetailSource', [add('source')]);
  assert.equal(runNavigation(ctx, 'open_tree_control', { action: 'source' }), true);
  assert.equal(doc.activeElement.id, 'source');
  assert.deepEqual(calls, ['title']);
  ctx.source = 'server';
  ctx.member = { snapshot: () => ({ owned: true, writable: true }), hasMoment: (id, m) => id === 't' && m === 'a' };
  ctx.stateSelection = () => ({ treeId: 't' });
  ctx.shellCleanup = { open: ({momentId}) => calls.push(momentId) };
  const open = momentId => runNavigation(ctx, 'open_check_finding', { action: 'cleanup' }, { treeId: 't', momentId });
  assert.equal(open('missing'), false);
  assert.equal(open('a'), true);
  assert.deepEqual(calls, ['title', 'a']);
});

test('부속 보기: 다른 화면으로 보내지 않고 그래프 걷기와 여정 입력 초점만 허용한다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const graph = scene('track60-graph.html');
  graph.doc.location.pathname = '/v41/views/graph/track60-graph';
  graph.elements.set('#walkBtn', [graph.add('walk')]);
  const walk = ctx => runNavigation(ctx, 'navigate_graph', { action: 'walk' });
  assert.equal(walk(graph.ctx), true);
  assert.deepEqual(graph.calls, ['walk']);
  const journey = scene('first-journey.html');
  assert.equal(walk(journey.ctx), false);
  journey.elements.set('#skip', [journey.add('skip')]);
  const step = action => runNavigation(journey.ctx, 'step_journey', { action });
  assert.equal(step('skip'), true);
  assert.equal(journey.doc.activeElement.id, 'skip');
  assert.equal(step('submit'), false);
  assert.deepEqual(journey.calls, []);
});

test('트리 감상 펼치기와 접근성 목록: 임의로 대상이나 전체 화면을 누르지 않는다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const { ctx, doc, elements, calls, add } = scene(tree);
  const run = (name, action) => runNavigation(ctx, name, { action });
  elements.set('#treePathReflection', [add('reflection')]);
  assert.equal(run('open_tree_control', 'reflection'), true);
  elements.set('.lt-a11y-focusable', [add('first'), add('second')]);
  assert.equal(run('open_frame_entry', 'cards'), true);
  assert.equal(doc.activeElement.id, 'first');
  elements.set('#fullscreenBtn', [add('wide')]);
  assert.equal(run('open_frame_entry', 'fullscreen'), true);
  assert.equal(doc.activeElement.id, 'wide');
  assert.deepEqual(calls, ['reflection']);
});

test('바깥 확인 판이 열린 동안에는 뒤쪽 프레임도 조작하지 않는다', () => {
  const sceneMap = scene(map);
  const node = { kind: 'moment', id: 'a' };
  const detail = sceneMap.add('detail');
  const state = { scale: 1 };
  sceneMap.win.__lt = { state, nodes: [node] };
  const first = sceneMap.add('focusFirst', { onclick() {
    state.selected = node;
    detail.classList.add('open');
  } });
  const run = () => runFrame(sceneMap.ctx, 'focus_map_first');
  sceneMap.frame.ownerDocument = { querySelector: key => key === 'dialog:modal' ? {} : null };
  assert.equal(run(), false);
  assert.deepEqual(sceneMap.calls, []);
  sceneMap.frame.ownerDocument = { querySelector: () => null };
  assert.equal(run(), true);
  assert.deepEqual(sceneMap.calls, [first.id]);
});

test('보드 실제 배치: 도구 확대·축소·맞춤은 수동 저장 예약과 기존 보기를 건드리지 않는다', () => {
  const { ctx, win, add } = scene(board);
  const writes = [], timers = [], cleared = [];
  const view = { x: 0, y: 0, z: 1 };
  Object.assign(win, {
    window: win, parent: { LT41: { tree: { id: 't' } } },
    __LT58: { state: { view } }, innerWidth: 1440, cinema: false, view,
    viewport: { clientWidth: 1400, clientHeight: 900 }, BOARD_VIEW_KEY: 'test',
    localStorage: { getItem: () => '{"t":{"z":1}}', setItem: (_, value) => writes.push(JSON.parse(value)) },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout(id) { cleared.push(id); }, viewSaveTimer: 0, userMoved: false, userView: null
  });
  for (const file of ['board-model.js', 'board-layout.js']) {
    runInNewContext(readFileSync(new URL(`../public/v41/views/board/${file}`, import.meta.url), 'utf8'), win);
  }
  win.applyView = () => {};
  win.fitAll = () => { view.z = 0.7; };
  const plus = add('plusBtn', { onclick: () => win.zoomAtCenter(view.z + 0.1) });
  add('minusBtn', { onclick: () => win.zoomAtCenter(view.z - 0.1) });
  const fit = add('fitBtn', { onclick: win.fitAllByUser });
  plus.click();
  assert.equal(timers.length, 1);
  const manual = win.userView;
  const previous = [...cleared];
  for (const action of ['zoom_in', 'zoom_out', 'fit']) assert.equal(runFrame(ctx, 'move_board_view', { action }), true);
  assert.equal(view.z, 0.7);
  assert.equal(timers.length, 1);
  assert.deepEqual(cleared, previous);
  assert.equal(win.userView, manual);
  assert.deepEqual(writes, []);
  timers[0].fn();
  assert.equal(writes[0].t.z, manual.z);
  fit.click();
  assert.deepEqual(writes[1], {});
  plus.click();
  assert.equal(timers.length, 2);
});

test('보드 상세: 마음 초안 보호, 보이는 실제 방향과 연결 식별자를 확인한 뒤 한 번만 이동', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const { ctx, doc, win, add, elements, calls } = scene(board);
  const detail = add('detail');
  detail.classList.add('open');
  const input = add('dHeartInput', { value: '남겨 둘 마음' });
  const api = win.__LT58 = { state: { selected: 'a' }, connections: [{ id: 'key', kind: 'parent', a: 'a', b: 'b' }] };
  const changes = [];
  win.focusBoardMoment = id => {
    changes.push([id, api.transientNavigation]);
    input.value = '';
    api.state.selected = id;
  };
  const connection = add('link', { dataset: { cid: 'key', dir: 'next' }, onclick() { input.value = ''; } });
  elements.set('button[data-dir]', [connection]);
  elements.set('#dConn .connCard[data-cid][data-dir]', [connection]);
  const move = action => runNavigation(ctx, 'open_board_control', { action });
  assert.equal(move('connections'), false);
  assert.equal(input.value, '남겨 둘 마음');
  assert.deepEqual(calls, []);
  input.value = '';
  assert.equal(move('previous'), false);
  assert.equal(move('next'), true);
  connection.dataset.dir = 'prev';
  assert.equal(move('previous'), true);
  assert.deepEqual(changes, [['b', true], ['a', true]]);
  assert.equal(api.transientNavigation, undefined);
  assert.equal(move('previous'), false);
  connection.dataset.dir = 'next';
  connection.dataset.cid = 'missing';
  assert.equal(move('connections'), false);
  connection.dataset.cid = 'key';
  elements.get('#dConn .connCard[data-cid][data-dir]').push(add('second', { dataset: { dir: 'next', cid: 'other' } }));
  assert.equal(move('next'), true);
  assert.equal(doc.activeElement, connection);
  assert.equal(changes.length, 2);
  assert.deepEqual(calls, []);
});

test('트리 상세: 한마디·길 작성 중에는 단일 길 선택과 앞뒤 이동 모두 초안을 보존한다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const { ctx, win, add, elements, calls } = scene(tree);
  const state = { pick: 'b' };
  win.__LT_TREE_VIEW__ = { state };
  add('treeDetail');
  const why = add('treeDetailWhy', { dataset: { state: 'edit' } });
  const bar = add('treePathBar', { dataset: { view: 'list' } });
  const input = add('relation', { value: '작성 중' });
  add('#treeDetailPrev .ts-path-btn', { dataset: { go: 'a' }, onclick() {
    state.pick = 'a';
    input.value = '';
  } });
  elements.set('#treePathChips button[data-path-id]', [add('path', { onclick() { bar.dataset.view = 'view'; } })]);
  const step = () => runFrame(ctx, 'step_tree_moment', { direction: 'previous' });
  const paths = () => runNavigation(ctx, 'open_tree_control', { action: 'paths' });
  assert.equal(step(), false);
  assert.equal(paths(), false);
  assert.equal(input.value, '작성 중');
  why.dataset.state = 'text';
  bar.dataset.view = 'form';
  assert.equal(paths(), false);
  assert.equal(step(), false);
  assert.equal(bar.dataset.view, 'form');
  assert.deepEqual(calls, []);
  bar.dataset.view = 'list';
  assert.equal(step(), true);
});

test('트리 연결 한마디: 빈 공간 클릭으로 선택을 풀지 않고 말풍선을 연다', async () => {
  const { runNavigation } = await import('../public/v41/assist/tool-navigation.mjs');
  const { ctx, add, elements, calls } = scene(tree);
  const why = add('why');
  elements.set('.ts-why-dot', [why]);
  const open = () => runNavigation(ctx, 'open_tree_control', { action: 'why' });
  assert.equal(open(), true);
  assert.equal(why.classList.contains('is-open'), true);
  assert.equal(open(), true);
  assert.equal(why.classList.contains('is-open'), true);
  assert.deepEqual(calls, []);
});

test('프레임 입력 보호: 다른 화면으로 나가는 제안도 실행 직전에 다시 검사한다', async () => {
  const { toolTurn } = await import('../public/v41/assist/tool-turn.mjs');
  const { ctx: host, add } = scene(board);
  const input = add('dHeartInput', { value: '' });
  const shot = { screen: 'board', cards: [] };
  const ctx = { toolHost: host, subject: 'me', screenContextEnabled: true, toolExecutionEnabled: true,
    readScreen: () => shot, confirmTools: async () => true };
  const payload = { screen_context: { screen: 'board', items: [] }, screen_refs: [] };
  const turn = toolTurn({ ctx, getContext: () => ctx, shot, payload, changed: () => false });
  const offer = turn({ name: 'open_screen', arguments: { screen: 'book' } });
  assert.equal(await offer.check(), true);
  input.value = '아직 저장하기 전';
  assert.equal(await offer.check(), false);
});
