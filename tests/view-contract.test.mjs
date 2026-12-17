import test from 'node:test';
import assert from 'node:assert/strict';
import { createView } from '../src/views/lifecycle.js';

function fakeHost() {
  const roots = [];
  return {
    roots,
    shadowRoot: null,
    attachShadow(init) {
      // 실제 DOM과 같다: 한 host에는 shadow root가 하나뿐이다.
      if (this.shadowRoot) throw new Error('Shadow root cannot be created on a host which already hosts a shadow tree.');
      const root = { mode: init?.mode, mounted: true };
      this.shadowRoot = root;
      roots.push(root);
      return root;
    }
  };
}

test('host에 shadow root를 한 번 붙이고 root·signal을 그대로 준다', () => {
  const host = fakeHost();
  const view = createView(host);
  assert.equal(host.roots.length, 1);
  assert.equal(host.roots[0].mode, 'open');
  assert.equal(view.root, host.roots[0]);
  assert.equal(view.signal.aborted, false);
});

test('dispose는 등록의 역순으로 정리하고 이벤트 signal을 끊는다', () => {
  const view = createView(fakeHost());
  const order = [];
  view.track(() => order.push('first'));
  view.track(() => order.push('second'));
  view.dispose();
  assert.deepEqual(order, ['second', 'first']);
  assert.equal(view.signal.aborted, true, 'signal 로 붙은 이벤트가 함께 해제된다');
});

test('dispose는 여러 번 불러도 실제 정리는 한 번만 한다', () => {
  const view = createView(fakeHost());
  let count = 0;
  view.track(() => { count += 1; });
  view.dispose();
  view.dispose();
  view.dispose();
  assert.equal(count, 1);
});

test('정리 중 하나가 던져도 나머지 정리는 계속된다', () => {
  const view = createView(fakeHost());
  const done = [];
  view.track(() => done.push('a'));
  view.track(() => { throw new Error('boom'); });
  view.track(() => done.push('c'));
  view.dispose();
  assert.deepEqual(done, ['c', 'a']);
  assert.equal(view.signal.aborted, true);
});

test('이미 dispose된 뒤 등록한 정리는 즉시 실행된다', () => {
  const view = createView(fakeHost());
  view.dispose();
  let ran = false;
  view.track(() => { ran = true; });
  assert.equal(ran, true, '정리되지 않는 자원이 남지 않는다');
});

test('host가 없으면 조용히 넘어가지 않고 거부한다', () => {
  assert.throws(() => createView(null), /host/);
  assert.throws(() => createView({}), /host/);
});

test('같은 host에 다시 mount하지 않는다 — 계약은 "새 host에 mount, 기존 화면 dispose는 호출자"', () => {
  const host = fakeHost();
  const first = createView(host);
  first.dispose();
  assert.throws(() => createView(host), /새 host/,
    'shadow root가 남은 host에는 다시 붙이지 않는다(플랫폼도 거부한다)');
  const second = createView(fakeHost());
  assert.notEqual(second.root, first.root, '새 host에는 새 shadow root가 붙는다');
  second.dispose();
});

test('signal은 track 정리보다 먼저 끊긴다 — dispose가 닫는 dialog의 close 콜백이 남지 않는 이유', () => {
  const view = createView(fakeHost());
  let abortedWhenCleanupRan = null;
  view.track(() => { abortedWhenCleanupRan = view.signal.aborted; });
  view.dispose();
  assert.equal(abortedWhenCleanupRan, true, 'track(() => modal.close()) 실행 시점에 이미 이벤트 리스너는 해제되어 있다');
});

// #1375 1단계: 화면별 보기 등록·선택 한 곳(public/v41/views/view-registry). 서재·첫 화면·트리·보드·책이 같은 약속을 쓴다.
const { registerView, viewNames, defaultViewName, chooseView, selectView, createView: createScreenView, createViewScope, frameContext, startFrameView } =
  await import('../public/v41/views/view-registry.mjs');

function recordingView(log, label) {
  return () => ({
    mount(ctx, scope) { log.push(label + ':mount'); scope.track(() => log.push(label + ':released')); ctx.actions.open(ctx.data.moments[0]); },
    layout(ctx) { log.push(label + ':layout:' + ctx.data.moments.length); },
    move(ctx, direction) { log.push(label + ':move:' + direction); ctx.actions.back(); },
    destroy() { log.push(label + ':destroy'); }
  });
}

test('#1375 보기 등록: 처음 등록한 보기가 기본이고, 모르는 이름은 기본 보기로 돌아간다', () => {
  const log = [];
  registerView('contract-a', 'first', recordingView(log, 'first'));
  registerView('contract-a', 'second', recordingView(log, 'second'));
  assert.deepEqual(viewNames('contract-a'), ['first', 'second']);
  assert.equal(defaultViewName('contract-a'), 'first');
  assert.equal(chooseView('contract-a', 'second'), 'second');
  assert.equal(chooseView('contract-a', 'ghost'), 'first');
  assert.equal(chooseView('contract-a'), 'first');
  assert.equal(createScreenView('contract-a', 'ghost').name, 'first');
  assert.notEqual(createScreenView('contract-a'), createScreenView('contract-a'), '만들 때마다 새 인스턴스');
  assert.throws(() => registerView('contract-a', 'Not Kebab', () => ({})), /kebab-case/);
  assert.throws(() => registerView('contract-a', 'no-factory', null), /함수/);
});

test('#1375 보기 선택: 이 문서에서 고른 보기는 저장 없이 문서 안에서만 통하고, 화면이 넘긴 이름이 먼저다', () => {
  const log = [];
  registerView('contract-b', 'base', recordingView(log, 'base'));
  registerView('contract-b', 'draft', recordingView(log, 'draft'));
  registerView('contract-b', 'third', recordingView(log, 'third'));
  assert.equal(selectView('contract-b', 'draft'), 'draft');
  assert.equal(createScreenView('contract-b').name, 'draft');
  assert.equal(createScreenView('contract-b', 'third').name, 'third', '화면이 넘긴 이름(이미 있는 설정값)이 먼저');
  assert.equal(selectView('contract-b', 'ghost'), 'base', '모르는 이름을 고르면 기본 보기');
  assert.equal(selectView('contract-b', ''), 'base');
  assert.equal(globalThis.localStorage, undefined, '등록·선택은 저장소 없이 돈다');
});

test('#1375 보기 묶음(scope): 리스너·타이머·관찰자를 건 역순으로 풀고, 다시 mount하면 앞의 것을 먼저 푼다', () => {
  const calls = [];
  const target = { addEventListener: (type) => calls.push('add:' + type), removeEventListener: (type) => calls.push('remove:' + type) };
  const observer = { observe: (...args) => calls.push('observe:' + args.length), disconnect: () => calls.push('disconnect') };
  const scope = createViewScope();
  scope.on(target, 'resize', () => {});
  scope.observe(observer, {}, { childList: true });
  let fired = false;
  scope.timeout(() => { fired = true; }, 5);
  scope.interval(() => { fired = true; }, 5);
  scope.track(() => calls.push('custom'));
  assert.equal(scope.signal.aborted, false);
  scope.destroy();
  scope.destroy();
  assert.deepEqual(calls, ['add:resize', 'observe:2', 'custom', 'disconnect', 'remove:resize']);
  assert.equal(scope.signal.aborted, true);
  assert.equal(scope.destroyed, true);
  let late = false;
  scope.track(() => { late = true; });
  assert.equal(late, true, '끝난 묶음에 맡긴 정리는 곧바로 실행된다');
  return new Promise((resolve) => setTimeout(() => { assert.equal(fired, false, '풀린 타이머는 울리지 않는다'); resolve(); }, 30));
});

test('#1375 공용 약속 시험은 기본 보기에도, 끼워 넣은 가짜 보기에도 똑같이 돈다', () => {
  const log = [];
  registerView('contract-c', 'base', recordingView(log, 'base'));
  registerView('contract-c', 'probe', recordingView(log, 'probe'));
  for (const name of viewNames('contract-c')) {
    log.length = 0;
    const done = [];
    const ctx = { data: { moments: [{ id: 'm1' }, { id: 'm2' }] }, actions: { open: (moment) => done.push('open:' + moment.id), back: () => done.push('back') } };
    const view = createScreenView('contract-c', name);
    assert.equal(view.name, name);
    assert.equal(view.mounted, false);
    view.mount(ctx);
    assert.equal(view.mounted, true);
    view.layout();
    view.layout({ ...ctx, data: { moments: [{ id: 'm1' }] } });
    view.move('next');
    assert.equal(view.request('nothing-here'), undefined, '보기에 없는 부탁은 아무 일도 없다');
    view.mount(ctx);
    view.destroy();
    view.destroy();
    assert.equal(view.mounted, false);
    assert.deepEqual(log, [
      name + ':mount', name + ':layout:2', name + ':layout:1', name + ':move:next',
      name + ':destroy', name + ':released', name + ':mount', name + ':destroy', name + ':released'
    ]);
    assert.deepEqual(done, ['open:m1', 'back', 'open:m1'], '동작은 ctx의 공용 동작으로만 나간다');
  }
});

test('#1375 서재 보기는 공용 등록을 쓴다(기본 보기와 이름은 그대로)', async () => {
  const { VIEWS, SHELF_SCREEN, SHELF_VIEW_NAMES } = await import('../public/v41/views/shelf/shelf-views.mjs');
  assert.deepEqual(viewNames(SHELF_SCREEN), [...SHELF_VIEW_NAMES]);
  assert.equal(defaultViewName(SHELF_SCREEN), 'shelf');
  assert.equal(VIEWS.create('carousel').name, 'carousel');
  assert.equal(VIEWS.create('ghost').name, 'shelf');
});

test('#1375 프레임 화면(트리·보드·책)의 ctx: 화면 데이터를 그대로 가리키고 공용 동작은 셸의 기존 길로 나간다', () => {
  const sent = [];
  let backs = 0;
  const source = { treeId: 't1', title: '여름', moments: [{ id: 'm1' }, { id: 'm2', treeId: 't9' }], edges: [], paths: [], source: 'server', readOnly: false, get: () => 'm2' };
  const ctx = frameContext({ screen: 'tree', host: null, source, types: { openBook: 'open-book', write: 'write' }, send: (message) => sent.push(message), back: () => { backs += 1; }, display: { theme: 'night' } });
  assert.equal(ctx.screen, 'tree');
  assert.equal(ctx.data.moments, source.moments, '순간 배열은 복사하지 않는다(다시 읽으면 같은 배열이 바뀐다)');
  assert.deepEqual(Object.keys(ctx.data), ['moments', 'trees', 'tree', 'selected', 'readOnly', 'source']);
  assert.equal(ctx.data.trees[0], ctx.data.tree);
  assert.equal(ctx.data.tree.id, 't1');
  source.title = '가을';
  assert.equal(ctx.data.tree.title, '가을', '트리 값은 지금 값을 읽는다');
  assert.equal(ctx.data.selected, 'm2');
  assert.equal(ctx.data.readOnly, false);
  assert.deepEqual(ctx.display, { theme: 'night' });
  ctx.actions.open(source.moments[0]);
  ctx.actions.open(source.moments[1]);
  ctx.actions.open(null);
  ctx.actions.collect();
  ctx.actions.add(source.moments[0]);
  ctx.actions.add();
  ctx.actions.back();
  assert.deepEqual(sent, [
    { type: 'open-book', treeId: 't1', id: 'm1' },
    { type: 'open-book', treeId: 't9', id: 'm2' },
    { type: 'write', mode: 'new' },
    { type: 'write', mode: 'add', treeId: 't1', parentId: 'm1' },
    { type: 'write', mode: 'add', treeId: 't1' }
  ]);
  assert.equal(backs, 1);
});

test('#1375 스스로 그리는 화면(보드·책): 기본 보기를 고른 문서는 그대로, 다른 보기를 고른 문서만 기본을 정리하고 자리를 넘긴다', () => {
  const log = [];
  const element = (tagName) => ({ tagName, children: [], hidden: false, attrs: {}, setAttribute(key, value) { this.attrs[key] = value; }, append(...nodes) { for (const node of nodes) { const from = node.parent?.children; if (from) from.splice(from.indexOf(node), 1); node.parent = this; this.children.push(node); } } });
  const page = () => {
    const body = element('BODY');
    const doc = { body, createElement: (tag) => Object.assign(element(tag.toUpperCase()), { ownerDocument: doc }) };
    const drawn = doc.createElement('main'), script = doc.createElement('script');
    body.append(drawn, script);
    return { doc, body, drawn, script };
  };
  const source = { treeId: 't1', title: '트리', moments: [{ id: 'm1' }], edges: [], paths: [] };
  const types = { openBook: 'open-book', write: 'write' };
  registerView('contract-frame', 'drawn', () => ({ mount() { log.push('drawn:mount'); }, destroy() { log.push('drawn:destroy'); } }), { default: true });
  registerView('contract-frame', 'draft', () => ({ mount(ctx) { log.push('draft:mount:' + ctx.data.moments.length + ':' + ctx.host.attrs['data-view-host']); } }));

  const plain = page();
  const base = startFrameView({ screen: 'contract-frame', host: plain.drawn, source, types });
  assert.equal(base.name, 'drawn');
  assert.deepEqual(log, ['drawn:mount']);
  assert.deepEqual(plain.body.children, [plain.drawn, plain.script], '기본 보기를 고른 문서는 손대지 않는다');

  log.length = 0;
  selectView('contract-frame', 'draft');
  const swapped = page();
  const view = startFrameView({ screen: 'contract-frame', host: swapped.drawn, source, types });
  selectView('contract-frame', '');
  assert.equal(view.name, 'draft');
  assert.deepEqual(log, ['drawn:mount', 'drawn:destroy', 'draft:mount:1:contract-frame'], '기본 보기를 정리한 뒤 고른 보기를 붙인다');
  const [script, off, host] = swapped.body.children;
  assert.equal(script, swapped.script, '공용 스크립트는 그대로 둔다');
  assert.equal(off.hidden, true);
  assert.equal(off.attrs['data-view-off'], 'drawn');
  assert.deepEqual(off.children, [swapped.drawn], '기본 보기가 그린 것은 화면에서 치운다');
  assert.equal(host.attrs['data-view-host'], 'contract-frame');
});
