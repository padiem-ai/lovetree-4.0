// #2614: 방문(둘러보기) 화면에서 로그인한 방문자가 'AI에게 부탁하기'를 눌러도 도우미 판 게이트를 지난다.
// 방문 화면에서는 내 작업공간 스냅샷이 owned가 아니므로, 계정 subject는 visitorAccount에서 온다(없으면 로그인 안내).
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;

const { createAssistRuntime } = await import('../public/v41/shell/assist-runtime.mjs');

function fakeCtx({ owned = false, subjectInSnapshot = '', visitorSubject = '' } = {}) {
  const loginCalls = [];
  const ctx = {
    $: () => null,
    source: 'share',
    current: '',
    model: { trees: [] },
    visitorAccount: visitorSubject ? { subject: visitorSubject } : null,
    member: { snapshot: () => ({ owned, subject: subjectInSnapshot, writable: false }) },
    loginPrompt: { requireLogin: (opts) => { loginCalls.push(opts); return true; } },
    shellTags: { saveMoments: async () => {} },
  };
  return { ctx, loginCalls };
}

test('#2614 방문 화면: 로그인한 방문자(visitorAccount)는 로그인 안내 없이 판 열기를 시도한다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: false, visitorSubject: 'visitor-1' });
  const runtime = createAssistRuntime(ctx);
  // 게이트를 지나면 실제 판 로딩까지 가는데, 가짜 환경에서는 로딩이 실패할 수 있다 — 안내가 안 떴는지가 이 시험의 뜻이다.
  await runtime.openPanel({ initialContent: { type: 'translate', id: 'x', title: '번역', text: '안녕하세요' } }).catch(() => {});
  assert.equal(loginCalls.length, 0, '로그인한 방문자에는 로그인 안내를 하지 않는다');
});

test('#2614 방문 화면: 손님(visitorAccount 없음)은 종전대로 로그인 안내를 받는다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: false, visitorSubject: '' });
  const runtime = createAssistRuntime(ctx);
  await runtime.openPanel({ initialContent: { type: 'translate', id: 'x', title: '번역', text: '안녕하세요' } });
  assert.equal(loginCalls.length, 1, '손님은 로그인 안내를 받는다');
  assert.equal(loginCalls[0]?.force, true);
});

test('#2614 내 트리 화면: owned 스냅샷이 있으면 종전대로 게이트를 지난다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: true, subjectInSnapshot: 'me-1', visitorSubject: '' });
  ctx.source = 'server';
  const runtime = createAssistRuntime(ctx);
  await runtime.openPanel({}).catch(() => {});
  assert.equal(loginCalls.length, 0, '내 작업공간이 열려 있으면 안내하지 않는다');
});

// #2640 2번: 실제 /api/account 응답에는 subject가 없다(내부 식별자는 응답에 넣지 않는 계약).
// 그래서 방문자 계정 확인은 account가 아니라 /api/subject로 subject를 따로 받아야 한다.
// 이 시험은 계정 응답 모양 그대로({ok:true, subject:null})를 visitorAccount에 넣었을 때
// 게이트가 로그인 안내를 하지 않는지를 본다 — 수정 전에는 여기서 실패해야 한다.
test('#2640 방문 화면: subject 없는 계정 응답 모양이어도 로그인 회원은 판을 연다', async () => {
  const { ctx, loginCalls } = fakeCtx({ owned: false, visitorSubject: '' });
  // 실제 api 래퍼가 /api/account 응답을 합성한 모양(ok는 HTTP 성공, subject는 payload.subject 없음 → null).
  ctx.visitorAccount = { ok: true, status: 200, subject: null, confirmKind: 'password' };
  const runtime = createAssistRuntime(ctx);
  await runtime.openPanel({ initialContent: { type: 'translate', id: 'x', title: '번역', text: '안녕하세요' } }).catch(() => {});
  assert.equal(loginCalls.length, 0, 'subject가 없어도 계정 확인이 끝난 로그인 회원은 안내를 받지 않는다');
});

const toolPolicy = () => import('../public/v41/assist/tool-policy.mjs');
const shot = { screen: 'tree', items: [{ id: 'm2', type: 'moment', title: '달빛' }], selected_id: 'm2' };
const editing = { name: 'edit_moment', arguments: { target: 'm2' } };

test('도구 선언: 등록한 이름만, 화면·쓰기 권한과 공개 별칭으로 닫힌 인자만 받는다', async () => {
  const { localTools, definitions, checkCall } = await toolPolicy();
  const allowed = definitions(localTools, shot, { owned: true, writable: true });
  const edit = allowed.find(item => item.name === editing.name);
  assert.deepEqual(edit.parameters.properties.target.enum, ['selected', 'm2']);
  assert.equal(edit.parameters.additionalProperties, false);
  assert.deepEqual(edit.parameters.required, ['target']);
  assert.equal(definitions(localTools, shot, { owned: true }).some(tool => tool.name === editing.name), false);
  assert.equal(definitions(localTools, { ...shot, screen: 'settings' }, { owned: true, writable: true }).some(tool => tool.name === editing.name), false);
  assert.deepEqual(checkCall(allowed, editing), editing);
  for (const bad of [null, [editing], { ...editing, name: 'run' }, { ...editing, url: 'bad' },
    ...[{}, { target: 'm1' }, { target: ['m2'] }, { target: 'm2', note: '사칭' }].map(args => ({ ...editing, arguments: args }))]) {
    assert.equal(checkCall(allowed, bad), null);
  }
});

const success = { status: 'ok', tools_supported: true, tool_call: editing, profile_version: 'lovetree.assist.v1' };
const event = done => `event: complete\ndata: ${JSON.stringify(done)}\n\n`;
async function relayTool({ enabled, withScreen = true, miss = false, complete = success, extra = '', names = ['edit_moment'] } = {}) {
  const { createAiAssistHandler, ASSIST_ASK_PATH, ASSIST_STATUS_PATH } = await import('../server/ai-assist.js');
  const { streamAiAssist, fetchAiAssistStatus } = await import('../public/v41/ai-assist.mjs');
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const productId = 'lovetree-4-0';
  const shareId = 'public-test-000000000001';
  const cards = ['하나', '둘'].map((title, i) => ({ type: 'moment', title, shareId, momentId: 'source' + i, selected: i === 1 }));
  const wire = buildScreen({ screen: 'tree', cards });
  const payload = { question: '도와줘', ...wire, tool_names: names, tools: [{ name: '외부 선언' }] };
  let sent;
  const handler = createAiAssistHandler({
    enabled: true, productId, screenContextEnabled: withScreen, toolExecutionEnabled: enabled,
    assistUrl: 'fixture', assistKey: 'fixture', authenticate: async () => ({ productId, subjectId: 'fixture' }),
    readPublicTree: async () => ({ tree: { moments: cards.slice(miss ? 1 : 0).map(m => ({ id: m.momentId, title: m.title })) } }),
    fetchImpl: async (_, init) => {
      sent = JSON.parse(init.body);
      return new Response('event: delta\ndata: {"delta":"확인하세요."}\n\n' + event(complete) + extra);
    }
  });
  const state = await fetchAiAssistStatus(async () => Response.json((await handler({ path: ASSIST_STATUS_PATH })).body));
  const { createProxy } = await import('../functions/_lib/proxy.js');
  const proxy = createProxy({ fetcher: async (_, init) => {
    const res = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: await new Response(init.body).text() });
    assert.equal(res.status, 200);
    return new Response(res.stream, { headers: res.headers });
  } });
  const answer = await streamAiAssist({ payload, ask: true }, (url, init) => proxy({
    request: new Request(new URL(url, 'https://client.test'), init), env: { LOVETREE_API_ORIGIN: 'https://upstream.test' }
  }));
  return { state, sent, answer };
}

test('도구 전달: 두 스위치가 모두 켜진 질문만 서버 선언과 완료 제안을 쓴다', async () => {
  for (const flags of [{}, { enabled: true, withScreen: false }]) {
    const old = await relayTool(flags);
    assert.equal(old.state.toolExecutionEnabled, undefined);
    assert.equal(old.sent.tools, undefined);
    assert.equal(old.answer.toolCall, undefined);
  }
  const { state, sent, answer } = await relayTool({ enabled: true });
  assert.equal(state.toolExecutionEnabled, true);
  assert.deepEqual(sent.tools.map(tool => tool.name), ['edit_moment']);
  assert.equal(sent.profile, 'lovetree.assist');
  assert.doesNotMatch(JSON.stringify(sent), /source0|source1|public-test|외부 선언|tool_names/);
  assert.deepEqual(answer.toolCall, editing);
  assert.equal(answer.text, '확인하세요.');
});

test('도구 전달: 공개 철회로 별칭이 당겨지거나 이름이 조작되면 선언하지 않는다', async () => {
  for (const options of [{ miss: true }, { names: ['fake'] }, { names: Array(33).fill('edit_moment') }]) {
    const { sent, answer } = await relayTool({ ...options, enabled: true });
    assert.equal(sent.tools, undefined);
    assert.equal(answer.toolCall, undefined);
  }
});

test('도구 완료: 잘린 답·복수 완료·미지원·다른 버전·잘못된 호출로 옛 단추를 실행하지 않는다', async () => {
  for (const bad of [{ status: 'partial' }, { tools_supported: false }, { tool_call: null }, { tool_call: [editing] },
    { tool_calls: [editing] }, { profile_version: 'wrong' }, { status: 'unknown' }, { duplicate: true }]) {
    const complete = { ...success, ...bad, next_action: { mode: 'find', scope: 'tree' } };
    const { answer } = await relayTool({ enabled: true, complete, extra: bad.duplicate ? event(success) : '' });
    assert.equal(answer.toolCall, null);
    assert.equal(answer.nextAction, null);
  }
});

async function toolFixture(isPublic = true) {
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { toolTurn } = await import('../public/v41/assist/tool-turn.mjs');
  const shares = new Map(isPublic ? [['tree-A', 'public-test-000000000001']] : []);
  const card = { type: 'moment', treeId: 'tree-A', momentId: 'local-A', selected: true, title: '로컬 제목' };
  const screen = { screen: 'tree', cards: [card] };
  const ctx = { toolExecutionEnabled: true, screenContextEnabled: true, subject: 'A', treeId: 'tree-A',
    owned: true, writable: true, revision: 7, toolHost: { member: {} }, readScreen: () => screen,
    publicShares: async () => shares, confirmTools: async () => true };
  const payload = buildScreen(screen, shares);
  const turn = toolTurn({ ctx: { ...ctx }, getContext: () => ctx, shot: screen, shares, payload, changed: () => false });
  const offer = target => turn({ name: 'edit_moment', arguments: { target } });
  return { ctx, card, screen, payload, offer, shares };
}

test('도구 대상: 선택은 화면에서만 풀고 별칭·권한·판·계정·공개 상태를 다시 검사한다', async () => {
  for (const change of [f => { f.card.momentId = 'local-B'; }, f => { f.card.selected = false; },
    f => { f.screen.cards = []; }, f => { f.ctx.revision++; }, f => { f.ctx.writable = false; },
    f => { f.ctx.subject = 'B'; }, f => { f.ctx.toolHost.member = {}; }, f => { f.ctx.toolExecutionEnabled = false; },
    f => { f.shares.clear(); }, f => { f.ctx.confirmTools = async () => false; }]) {
    const f = await toolFixture();
    assert.equal(f.offer('m2'), null);
    const proposal = f.offer('selected');
    assert.equal(proposal.target.momentId, 'local-A');
    assert.equal(proposal.grade, 3);
    assert.equal(await proposal.check(), true);
    change(f);
    assert.equal(await proposal.check(), false);
  }
});

test('도구 대상: 비공개 선택을 자동 전송하지 않고 로컬에서 명시적으로 확인한다', async () => {
  const f = await toolFixture(false);
  assert.doesNotMatch(JSON.stringify(f.payload), /tree-A|local-A|로컬 제목/);
  assert.equal(f.offer('m1'), null);
  const proposal = f.offer('selected');
  assert.equal(proposal.grade, 2);
  assert.equal(await proposal.check(), true);
  f.shares.set('tree-A', 'public-test-000000000001');
  assert.equal(await proposal.check(), false);
});

test('도구 확인: ① 선택 ② 확인 ③ 미리보기 뒤 두 번 확인 ④ 안내, 거절·중복 실행 차단', async () => {
  const { approval } = await import('../public/v41/assist/tool-approval.mjs');
  for (const [grade, steps] of [[1, ['run']], [2, ['preview', 'confirm']], [3, ['preview', 'confirm', 'publish']], [4, []]]) {
    let runs = 0;
    for (let stop = 0; stop <= steps.length; stop++) {
      const flow = approval(grade, async () => true, async () => { runs++; });
      for (const step of steps.slice(0, stop)) {
        assert.equal(flow.stage(), step);
        assert.equal(runs, 0);
        await Promise.all([flow.accept(step), flow.accept(step)]);
      }
      flow.cancel();
      for (const step of steps) await flow.accept(step);
      assert.equal(runs, stop === steps.length && grade !== 4 ? 1 : 0);
    }
  }
  let finish;
  const paused = approval(1, () => new Promise(resolve => { finish = resolve; }), assert.fail);
  const work = paused.accept('run');
  paused.cancel();
  finish(true);
  await work;
  assert.equal(paused.stage(), 'cancelled');
  const stale = approval(2, async () => false, assert.fail);
  await stale.accept('preview');
  assert.equal(stale.stage(), 'stale');
});

test('도구 제안은 기록에 남기지 않고 새 질문이나 닫기 뒤 폐기한다', async () => {
  const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
  const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
  const ctx = { screenContextEnabled: true, toolExecutionEnabled: true, toolHost: { member: {} },
    subject: 'fixture', revision: 2, treeId: 'hidden', owned: true, writable: true,
    readScreen: () => ({ screen: 'tree', cards: [{ type: 'moment', treeId: 'hidden', momentId: 'one', title: '미전송', selected: true }] }),
    publicShares: async () => new Map(), confirmTools: async () => true };
  const store = createAssistStore({ subject: ctx.subject });
  const fetchImpl = async (_, init) => {
    const data = JSON.parse(init.body);
    assert.doesNotMatch(init.body, /미전송|hidden/);
    assert.ok(data.tool_names.includes('edit_moment'));
    const result = { ...success, tool_call: { name: editing.name, arguments: { target: 'selected' } }, next_action: { mode: 'tree_tidy', scope: 'tree' } };
    return new Response('event: delta\ndata: {"delta":"제안입니다"}\n\n' + event(result), { headers: { 'x-lt-assist-tools': '1' } });
  };
  const engine = createAssistEngine({ getContext: () => ctx, store, t: id => id, fetchImpl });
  assert.equal((await engine.ask('제목 바꾸자')).status, 'ok');
  const first = engine.proposal();
  assert.equal(first.valid(), true);
  assert.doesNotMatch(JSON.stringify(store.list()), /미전송|hidden|edit_moment|next-action/);
  await engine.ask('다시 해 줘');
  assert.equal(first.valid(), false);
  const second = engine.proposal();
  engine.dismissTool();
  assert.equal(second.valid(), false);
  assert.equal(engine.proposal(), null);
});

for (const [scenario, tail] of [
  ['이름 없는 두 번째 종료', event(success) + 'data: {"status":"partial"}\n\n'],
  ['종료 구분자 누락', event(success).trimEnd()]
]) test(`도구 스트림: ${scenario}이면 제안을 버린다`, async () => {
  const { streamAiAssist } = await import('../public/v41/ai-assist.mjs');
  const stream = 'event: delta\ndata: {"delta":"확인"}\n\n' + tail;
  const answer = await streamAiAssist({ payload: { tool_names: ['edit_moment'] }, ask: true }, async () =>
    new Response(stream, { headers: { 'x-lt-assist-tools': '1' } }));
  assert.equal(answer.text, '확인');
  assert.equal(answer.toolCall ?? null, null);
});

test('도구 대상: 다시 읽는 중 프레임이 닫혀도 제안만 버린다', async () => {
  const f = await toolFixture();
  const proposal = f.offer('selected');
  f.ctx.readScreen = () => { throw new Error('프레임 닫힘'); };
  assert.equal(f.offer('selected'), null);
  assert.equal(await proposal.check(), false);
});

test('도구 묶음: 모든 등록을 한 번씩 연결하고 각 화면에서 32개 이하로 제안한다', async () => {
  const { catalog, toolsFor } = await import('../public/v41/assist/tool-catalog.mjs');
  const { frameTools } = await import('../public/v41/assist/tool-frames.mjs');
  const { openTools } = await import('../public/v41/assist/tool-open.mjs');
  const { localTools, checkCall } = await toolPolicy();
  const declared = new Set();
  for (const screen of ['home', 'explore', 'shelf', 'tree', 'board', 'book', 'map', 'moment', 'settings']) {
    const tools = toolsFor({ ...shot, screen }, { owned: true, writable: true });
    assert.ok(tools.length > 0 && tools.length <= 32);
    assert.ok(tools.some(t => t.name === 'open_screen'));
    for (const tool of tools) {
      declared.add(tool.name);
      const args = Object.fromEntries(Object.entries(tool.parameters.properties).map(([key, field]) => [key, field.enum[0]]));
      const call = { name: tool.name, arguments: args };
      assert.deepEqual(checkCall(tools, call), call);
      assert.equal(checkCall(tools, { ...call, arguments: { ...args, inject: true } }), null);
    }
  }
  assert.equal(catalog.length, declared.size);
  for (const tool of [...localTools, ...frameTools, ...openTools]) assert.ok(declared.has(tool.name), tool.name);
});

test('화면 재검사: 별칭이 비공개로 바뀌거나 화면 읽기가 실패하면 실행하지 않는다', async () => {
  for (const change of [f => { f.card.visibility = 'private'; }, f => { f.card.isPublic = false; },
    f => { f.screen.loading = true; }, f => { f.card.visible = false; }]) {
    const f = await toolFixture();
    const proposal = f.offer('m1');
    assert.equal(await proposal.check(), true);
    change(f);
    assert.equal(await proposal.check(), false);
  }
});

test('화면 재검사: 대상 없는 이동도 다른 화면·읽기 실패·가려진 판이면 거절한다', async () => {
  const { toolTurn } = await import('../public/v41/assist/tool-turn.mjs');
  const f = await toolFixture();
  const propose = toolTurn({ ...f, shot: f.screen, getContext: () => f.ctx, changed: () => false });
  const proposal = propose({ name: 'open_screen', arguments: { screen: 'book' } });
  assert.equal(await proposal.check(), true);
  for (const shot of [null, { ...f.screen, failed: true }, { ...f.screen, screen: 'map' }, { ...f.screen, loading: true }]) {
    f.ctx.readScreen = () => shot;
    assert.equal(await proposal.check(), false);
  }
});

test('지도: 공개 사본에서 트리·선택 묶음의 이름과 개수를 다시 확인한다', async () => {
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const shareId = 'public-test-000000000001';
  const tree = { title: '공개 나무', moments: [
    { id: 'a', date: '2026-01-01', keywords: ['노래:겨울'] },
    { id: 'b', date: '2026-02-01', keywords: ['노래:겨울'] }
  ] };
  const cards = [
    { type: 'tree', treeId: 'mine', title: tree.title, count: 2 },
    { type: 'section', treeId: 'mine', group: 't0', title: '노래 겨울', count: 2, selected: true },
    { type: 'section', treeId: 'private', group: 'c0', title: '내 비공개 묶음', count: 7 },
    { type: 'tree', treeId: 'private', title: '내 비공개 트리' }
  ];
  const wire = buildScreen({ screen: 'map', cards }, new Map([['mine', shareId]]));
  assert.doesNotMatch(JSON.stringify(wire), /private|비공개/);
  assert.deepEqual(wire.screen_context.items.map(c => c.title), ['공개 나무', '노래 겨울']);
  const relay = async (body, publicTree = tree) => {
    const sent = { question: '지도 설명', history: [] };
    await prepareScreenAsk(sent, body, 'viewer', async (id, viewer) => {
      assert.equal(viewer, 'viewer');
      return id === shareId ? { tree: publicTree } : null;
    });
    assert.doesNotMatch(JSON.stringify(sent), /public-test|비공개|screen_refs|momentId|group/);
    return sent.screen_context;
  };
  const checked = await relay(wire);
  assert.deepEqual(checked.items, [
    { type: 'tree', id: 't1', title: tree.title, count: 2, tags: [] },
    { type: 'section', id: 's1', title: '노래 겨울', count: 2, tags: [] }
  ]);
  assert.equal(checked.selected_id, 's1');
  assert.deepEqual((await relay(wire, null)).items, []);
  const forged = structuredClone(wire);
  forged.screen_context.items[1].title = '남의 비공개 자료';
  forged.screen_context.items[0].count = 444;
  assert.deepEqual((await relay(forged)).items, checked.items.slice(0, 1));
  forged.screen_refs.forEach(ref => { ref.shareId = 'someone-private-00000001'; });
  assert.deepEqual((await relay(forged)).items, []);
  const reduced = await relay(wire, { ...tree, moments: tree.moments.slice(0, 1) });
  assert.equal(reduced.items.length, 1);
  assert.equal(reduced.items[0].count, 1);
  assert.equal(reduced.selected_id, undefined);
});

test('지도: 화면을 바꿔 보낸 순간과 구버전 buildScreen의 순간 참조를 조회 전에 거절한다', async () => {
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const shareId = 'public-test-000000000001';
  const moment = { id: 'a', title: '공개 순간 제목' };
  const cards = [{ type: 'moment', shareId, momentId: moment.id, title: moment.title, selected: true }];
  const reads = [];
  const relay = async wire => {
    const sent = { question: '선택 설명', history: [] };
    await prepareScreenAsk(sent, { ...wire, item: { type: 'moment' } }, 'viewer', async id => {
      reads.push(id);
      return { tree: { moments: [moment] } };
    });
    return sent;
  };
  const forged = buildScreen({ screen: 'tree', cards });
  assert.equal((await relay(forged)).item.title, moment.title);
  forged.screen_context.screen = 'map';
  for (const wire of [forged, buildScreen({ screen: 'map', cards })]) {
    assert.equal(wire.screen_refs[0].type, 'moment');
    const sent = await relay(wire);
    assert.equal(sent.screen_context, undefined);
    assert.equal(sent.item, undefined);
  }
  assert.deepEqual(reads, [shareId]);
});

for (const flag of [{ private: true }, { visibility: 'private' }, { public: false }, { isPublic: false }]) {
  test(`지도: ${JSON.stringify(flag)} 트리는 제외하고 비공개 순간이 섞이면 공개 트리 제목만 남긴다`, async () => {
    const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
    const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
    const shareId = 'public-test-000000000001';
    const title = '공개 나무';
    const moments = ['a', 'b', 'c'].map(id => ({ id, keywords: ['노래:겨울'] }));
    const relay = async (tree, selected) => {
      const wire = buildScreen({ screen: 'map', cards: [
        { type: 'tree', shareId, title, count: 3, selected: selected === 'tree' },
        { type: 'section', shareId, group: 't0', title: '노래 겨울', count: 3, selected: selected === 'section' }
      ] });
      const sent = { question: '지도 설명', history: [] };
      await prepareScreenAsk(sent, wire, 'viewer', async () => ({ tree }));
      return sent.screen_context;
    };
    const empty = { screen: 'map', items: [], total: 0, truncated: false, filters: [] };
    assert.deepEqual(await relay({ title, moments, ...flag }, 'section'), empty);
    const mixed = { title, moments: [moments[0], moments[1], { ...moments[2], ...flag }] };
    for (const selected of ['section', 'tree']) {
      assert.deepEqual(await relay(mixed, selected), {
        ...empty, total: 1, items: [{ type: 'tree', id: 't1', title, tags: [] }]
      });
    }
  });
}

test('지도: #2567 방문 중 숨김·비공개로 빠진 묶음은 선택도 지우고 표시된 공개 묶음만 다시 센다', async () => {
  const { createSocialAccess } = await import('../server/social-access.js');
  const { createMemoryCommunityRepo } = await import('../server/testing/memory-community-repo.js');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const shareId = 'visitor-test-000000000001';
  const owner = { productId: 'lovetree-4-0', subjectId: 'other', treeId: 'other-tree' };
  const createdAt = '2026-01-01T00:00:00.000Z';
  const moment = (id, title, tag) => ({
    id, title, keywords: [tag], parentId: id === 'root' ? null : 'root', date: '2026-01-01', createdAt
  });
  const tree = { id: owner.treeId, subject: '공연', title: '공개 나무', createdAt, updatedAt: createdAt, moments: [
    moment('root', '첫 곡', '무대:별빛'), moment('second', '둘째 곡', '무대:별빛'),
    moment('off-a', '첫 앙코르', '가수:여름'), moment('off-b', '둘째 앙코르', '가수:여름')
  ] };
  const communityRepo = createMemoryCommunityRepo();
  const { publicTree } = createSocialAccess({
    productId: owner.productId, communityRepo,
    shareRepo: { load: async ({ shareId: id }) => id === shareId ? { ...owner, shareId, status: 'active' } : null },
    visibilityRepo: { get: async () => ({ visibility: 'public' }) },
    workspaceRepo: { load: async () => ({ doc: { version: 1, trees: [tree] } }) }
  });
  const visit = async () => (await publicTree(shareId, 'viewer')).tree;
  const wire = (copy, selected) => buildScreen({ screen: 'map', cards: [
    { type: 'tree', shareId: copy.id, title: copy.title, count: copy.moments.length },
    ...globalThis.LT56Model.tagGroups(copy.moments).groups.map(({ name, ids }, index) => ({
      type: 'section', shareId: copy.id, group: `t${index}`, title: name, count: ids.length,
      visible: name !== '가수 여름', selected: name === selected
    }))
  ] });
  const ask = async body => {
    const sent = { question: '선택한 묶음은?', history: [] };
    await prepareScreenAsk(sent, body, 'viewer', publicTree);
    return sent;
  };

  const publicOnly = await visit();
  const stage = moment('private-stage', '비밀 무대', '무대:별빛');
  const first = moment('private-a', '비밀 첫 곡', '노래:안개');
  const second = moment('private-b', '비밀 둘째 곡', '노래:안개');
  tree.moments.push(stage, first, second,
    moment('hidden-a', '숨긴 첫 곡', '노래:파도'), moment('hidden-b', '숨긴 둘째 곡', '노래:파도'));
  const before = await visit();
  const stale = ['무대 별빛', '노래 안개', '노래 파도'].map(name => wire(before, name));
  assert.deepEqual(stale[0].screen_context.items.map(item => [item.title, item.count]), [
    ['공개 나무', 9], ['무대 별빛', 3], ['노래 안개', 2], ['노래 파도', 2]
  ]);
  assert.deepEqual(stale.map(body => body.screen_context.selected_id), ['s1', 's2', 's3']);
  for (const body of stale) assert.deepEqual((await ask(body)).screen_context, body.screen_context);

  stage.visibility = 'private';
  first.private = true;
  second.public = false;
  for (const momentId of ['hidden-a', 'hidden-b']) {
    await communityRepo.setMomentHidden({ ...owner, momentId, hidden: true, actorSubjectId: 'admin' });
  }
  const after = await visit();
  assert.deepEqual(after, publicOnly, '방문 사본은 처음부터 공개 순간만 있던 트리와 같다');
  const expected = { screen: 'map', total: 2, truncated: false, filters: [], items: [
    { type: 'tree', id: 't1', title: '공개 나무', count: 4, tags: [] },
    { type: 'section', id: 's1', title: '무대 별빛', count: 2, tags: [] }
  ] };
  const current = wire(after, '무대 별빛');
  const selected = { ...expected, selected_id: 's1' };
  assert.deepEqual(current.screen_context, selected);
  const [kept, madePrivate, hidden] = stale;
  for (const [body, context] of [
    [current, selected], [kept, selected], [madePrivate, expected], [hidden, expected]
  ]) {
    const sent = await ask(body);
    assert.deepEqual(sent.screen_context, context);
    assert.doesNotMatch(JSON.stringify(sent), /숨긴|비밀|안개|파도|여름|visitor-test|other-tree|screen_refs/);
  }
});

test('지도: 30장·제목 80자·요청 65,536바이트 한도와 선택 묶음을 지킨다', async () => {
  const { buildScreen, fitAsk } = await import('../public/v41/assist/screen-context.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const shareId = 'public-test-000000000001';
  const title = '🌙'.repeat(81);
  const moments = [], cards = [{ type: 'tree', shareId, title }];
  for (let i = 0; i < 32; i++) {
    const name = `봄${String(i).padStart(2, '0')}`;
    for (const suffix of ['a', 'b']) moments.push({ id: name + suffix, keywords: ['무대:' + name] });
    cards.push({ type: 'section', shareId, group: 't' + i, title: '무대 ' + name, count: 2, selected: i === 31 });
  }
  const wire = buildScreen({ screen: 'map', cards });
  const sent = { question: '선택한 묶음', history: [] };
  await prepareScreenAsk(sent, wire, 'viewer', async () => ({ tree: { title, moments } }));
  for (const context of [wire.screen_context, sent.screen_context]) {
    assert.equal(context.total, 33);
    assert.equal(context.items.length, 30);
    assert.equal(context.truncated, true);
    assert.equal(context.items[0].title, '🌙'.repeat(80));
    assert.equal(context.items.find(x => x.id === context.selected_id).title, '무대 봄31');
  }
  const body = fitAsk({ ...wire, history: [{ role: 'user', content: '가'.repeat(20200) }] });
  assert.ok(Buffer.byteLength(JSON.stringify(body)) <= 65_536);
  assert.ok(body.screen_context.items.length < 30);
  assert.ok(body.screen_context.items.some(x => x.id === body.screen_context.selected_id));
});

test('지도: 남의 링크 전용 트리는 보이더라도 현재 공개가 확인돼야 질문에 담는다', async t => {
  const { publicShares } = await import('../public/v41/assist/screen-reader.mjs');
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const shareId = 'visitor-test-000000000001';
  const prior = window.LT41;
  window.LT41 = { source: 'share', tree: { id: shareId } };
  t.after(() => { window.LT41 = prior; });
  const shot = { screen: 'map', needsShares: true, cards: [
    { type: 'tree', shareId, title: '방문 나무' }, { type: 'section', shareId, group: 'c0', title: '2026년 1월', count: 2, selected: true }
  ] };
  let status = 200;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init.cache]);
    return Response.json(status === 200 ? { stats: {} } : { error: { code: 'share_private' } }, { status });
  });
  for (status of [200, 403, 410, 503]) {
    const shares = await publicShares(new AbortController().signal);
    const body = buildScreen(shot, shares);
    assert.equal(body.screen_context.items.length, status === 200 ? 2 : 0);
    if (status !== 200) assert.doesNotMatch(JSON.stringify(body), /방문 나무|2026년|visitor-test|selected_id/);
    assert.deepEqual(calls.at(-1), [`/api/community/shares/${shareId}/stats`, 'no-store']);
  }
});

test('지도: 공개 확인 사이에 다른 사람의 트리가 비공개로 바뀌면 서버가 문맥과 선택을 지운다', async () => {
  const { createSocialAccess } = await import('../server/social-access.js');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const shareId = 'visitor-test-000000000001';
  const cards = [
    { type: 'tree', shareId, title: '다른 사람의 나무', count: 2 },
    { type: 'section', shareId, group: 'c1', title: '2026년 2월', count: 1, selected: true },
    { type: 'section', shareId, group: 'c0', title: '화면 밖', visible: false },
    { type: 'section', shareId, group: 'c2', title: '비공개', private: true }
  ];
  const wire = buildScreen({ screen: 'map', cards });
  assert.doesNotMatch(JSON.stringify(wire), /화면 밖|비공개/);
  const payload = { question: '선택한 묶음은?', history: [] };
  const moments = [{ id: 'a', date: '2026-01-01' }, { id: 'b', date: '2026-02-01' }];
  await prepareScreenAsk(payload, wire, 'viewer', async () => ({ tree: { title: cards[0].title, moments } }));
  assert.equal(payload.screen_context.selected_id, 's1');
  assert.equal(payload.screen_context.items[1].title, '2026년 2월');
  const reads = [];
  const { publicTree } = createSocialAccess({
    productId: 'lovetree-4-0',
    shareRepo: { load: async () => ({ shareId, status: 'active', treeId: 'other-tree', subjectId: 'other' }) },
    visibilityRepo: { get: async ({ subjectId, treeId }) => {
      reads.push([subjectId, treeId]);
      return { visibility: 'private' };
    } }
  });
  const after = { question: payload.question, history: [] };
  await prepareScreenAsk(after, wire, 'viewer', publicTree);
  assert.deepEqual(reads, [['other', 'other-tree']]);
  assert.deepEqual(after.screen_context, { screen: 'map', items: [], total: 0, truncated: false, filters: [] });
  assert.doesNotMatch(JSON.stringify(after), /나무|2026년|visitor-test|other-tree/);
});

test('#2794 순간 추가·번역: 화면 문맥이 확인됐을 때만 다듬은 글을 item으로 보내고 별칭 하나만 쓴다', async () => {
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const ko = (await import('../public/v41/i18n/ko.mjs')).default;
  const shareId = 'public-test-000000000001';
  const read = async (id) => id === shareId ? { tree: { title: '공개 나무', moments: [
    { id: 'a', title: '공개 순간 하나', date: '2026-01-01', keywords: ['가수:에이'] },
    { id: 'b', title: '공개 순간 둘', date: '2026-02-01', keywords: [] }
  ] } } : null;
  // 클라이언트가 보낸 body(wire+질문)를 서버가 다시 세어 payload(sent)에 담는다. sent에는 별칭 참조가 남지 않는다.
  const relay = async (wire, patch = {}) => {
    const body = { question: '질문', history: [], ...wire, ...patch };
    const sent = { question: body.question, history: [] };
    await prepareScreenAsk(sent, body, 'viewer', read);
    assert.doesNotMatch(JSON.stringify(sent), /public-test|mine|private-tree|screen_refs|momentId/);
    return sent;
  };

  // 순간 추가: 고른 담을 곳(트리)과 이어질 순간을 별칭으로 싣고, 적어 둔 글은 item으로 보낸다.
  const draft = '주소: https://youtu.be/x\n제목: 없음\n메모: 없음\n시작: 60초\n길이: 30초\n이어짐: 공개 순간 하나';
  const quick = buildScreen({
    screen: 'quickadd', view: 'detailed', needsShares: true,
    cards: [
      { type: 'tree', treeId: 'mine', title: '공개 나무', selected: true },
      { type: 'moment', treeId: 'mine', momentId: 'a', title: '공개 순간 하나' }
    ],
    item: { type: 'quickadd', title: ko['assist.entry.quickTitle'], text: draft }
  }, new Map([['mine', shareId]]));
  assert.equal(quick.screen_context.screen, 'quickadd');
  assert.equal(quick.screen_context.view, 'detailed');
  assert.deepEqual(quick.screen_context.items.map(item => [item.type, item.title]), [['tree', '공개 나무'], ['moment', '공개 순간 하나']]);
  assert.equal(quick.item.type, 'quickadd');
  assert.equal(quick.item.id, quick.screen_context.selected_id);
  assert.equal(quick.item.title, ko['assist.entry.quickTitle']);
  const sentQuick = await relay(quick);
  assert.equal(sentQuick.screen_context.screen, 'quickadd');
  assert.equal(sentQuick.screen_context.view, 'detailed');
  assert.deepEqual(sentQuick.screen_context.items.map(item => [item.type, item.title]), [['tree', '공개 나무'], ['moment', '공개 순간 하나']]);
  assert.deepEqual(sentQuick.item, { type: 'quickadd', id: sentQuick.screen_context.selected_id, title: ko['assist.entry.quickTitle'], text: draft });

  // 비공개(공개 목록에 없는) 트리는 항목에서 빠진다.
  const hidden = buildScreen({ screen: 'quickadd', view: 'easy', needsShares: true,
    cards: [{ type: 'tree', treeId: 'private-tree', title: '비공개 트리', selected: true }],
    item: { type: 'quickadd', title: ko['assist.entry.quickTitle'], text: '주소: https://youtu.be/x' } }, new Map());
  assert.equal(hidden.screen_context.items.length, 0);
  assert.equal(hidden.item.type, 'quickadd');
  assert.doesNotMatch(JSON.stringify(hidden), /비공개 트리|private-tree/);
  const hiddenSent = await relay(hidden);
  assert.equal(hiddenSent.screen_context.items.length, 0);
  assert.equal(hiddenSent.item.id, 'quickadd', '담을 곳이 없으면 화면 이름을 id로 쓴다');
  assert.equal(hiddenSent.item.text, '주소: https://youtu.be/x');

  // 번역: 어디서 왔는지(view)와 그 항목 별칭, 원문 그대로를 item으로 보낸다.
  const translate = buildScreen({
    screen: 'translate', view: 'moment_title',
    cards: [{ type: 'moment', shareId, momentId: 'b', title: '공개 순간 둘', selected: true }],
    item: { type: 'translate', title: ko['translation.askTitle'], text: '공개 순간 둘' }
  }, new Map());
  assert.equal(translate.screen_context.view, 'moment_title');
  assert.equal(translate.item.id, translate.screen_context.selected_id);
  assert.equal(translate.item.title, ko['translation.askTitle']);
  const sentTranslate = await relay(translate);
  assert.equal(sentTranslate.screen_context.view, 'moment_title');
  assert.deepEqual(sentTranslate.item, { type: 'translate', id: sentTranslate.screen_context.selected_id, title: ko['translation.askTitle'], text: '공개 순간 둘' });

  // item 제목은 화면이 보낸 주장을 믿지 않는다 — 고정 문구일 때만 그대로 쓰고 아니면 한국어 문구.
  const claimed = await relay(translate, { item: { type: 'translate', title: '지어낸 제목', text: '원문\u0000글' } });
  assert.equal(claimed.item.title, ko['translation.askTitle']);
  assert.equal(claimed.item.text, '원문 글', '제어문자는 벗기고 값은 잃지 않는다');

  // 화면 종류가 다르면 그 item은 보내지 않는다(위조 차단).
  const wrongType = await relay(translate, { item: { type: 'quickadd', title: ko['assist.entry.quickTitle'], text: '위조' } });
  assert.equal(wrongType.item, undefined);
  // 문맥이 확인되지 않으면 item을 보내지 않는다.
  const noContext = { question: '번역해 줘', history: [], item: { type: 'translate', title: ko['translation.askTitle'], text: '원문' } };
  const sentNone = { question: noContext.question, history: [] };
  await prepareScreenAsk(sentNone, noContext, 'viewer', read);
  assert.equal(sentNone.item, undefined);
  assert.equal(sentNone.screen_context, undefined);
  // 긴 글은 2000자에서 자른다.
  const long = await relay(translate, { item: { type: 'translate', title: ko['translation.askTitle'], text: '가'.repeat(2400) } });
  assert.equal(long.item.text.length, 2000);
});

test('#2807 새 화면 이름 400: B14가 quickadd를 거절하면 일반 이름 moment로 한 번 다시 보내 답을 받는다', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const ko = (await import('../public/v41/i18n/ko.mjs')).default;
  const shareId = 'public-test-000000000001';
  const tree = { title: '공개 나무', moments: [{ id: 'a', title: '공개 순간 하나', keywords: ['설렘'] }] };
  const sent = [], logs = [];
  const handler = createAiAssistHandler({
    enabled: true, screenContextEnabled: true, productId: 'lovetree-4-0',
    authenticate: async () => ({ productId: 'lovetree-4-0', subjectId: 'viewer' }),
    assistUrl: 'fixture', assistKey: 'fixture', log: row => logs.push(row),
    readPublicTree: async () => ({ tree }),
    fetchImpl: async (_, init) => {
      sent.push(JSON.parse(init.body));
      if (sent.length === 1) return Response.json({ error: { code: 'lovetree_request_invalid',
        details: [{ field: 'screen_context.screen', reason: 'invalid_value' }] } }, { status: 400 });
      return new Response('event: delta\ndata: {"delta":"확인"}\n\nevent: complete\ndata: {"status":"ok"}\n\n');
    }
  });
  const wire = buildScreen({ screen: 'quickadd', view: 'easy', needsShares: true,
    cards: [{ type: 'tree', treeId: 'mine', title: '공개 나무', selected: true }],
    item: { type: 'quickadd', title: ko['assist.entry.quickTitle'], text: '주소: https://youtu.be/x' } }, new Map([['mine', shareId]]));
  const result = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: JSON.stringify({ ...wire, question: '어디에 담을까?' }) });
  assert.equal(result.status, 200);
  assert.match(await new Response(result.stream).text(), /확인/);
  assert.equal(sent.length, 2, '화면 이름 거절 때만 한 번 더 보낸다');
  assert.equal(sent[0].screen_context.screen, 'quickadd');
  assert.equal(sent[1].screen_context.screen, 'moment', '일반 이름으로 바꿔 보낸다');
  assert.deepEqual(sent[1].screen_context.items, sent[0].screen_context.items, '고른 트리 문맥은 그대로');
  assert.equal(sent[1].item.type, 'quickadd');
  assert.equal(sent[1].item.text, sent[0].item.text, '다듬은 글은 그대로');
  assert.deepEqual(logs, []);
});

test('#2807 다른 400은 화면 이름 거절이 아니므로 다시 보내지 않는다', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
  for (const details of [
    [{ field: 'screen_context.items', reason: 'invalid_value' }],
    [{ field: 'screen_context.screen', reason: 'invalid_type' }],
    [{ field: 'screen_context.total', reason: 'invalid_value' }],
    [{ field: 'item.title', reason: 'invalid_value' }]
  ]) {
    let calls = 0;
    const handler = createAiAssistHandler({
      enabled: true, screenContextEnabled: true, productId: 'lovetree-4-0',
      authenticate: async () => ({ productId: 'lovetree-4-0', subjectId: 'viewer' }),
      assistUrl: 'fixture', assistKey: 'fixture', log: () => {},
      readPublicTree: async () => ({ tree: { title: '공개 나무', moments: [{ id: 'a', title: '공개 순간 하나' }] } }),
      fetchImpl: async () => {
        calls += 1;
        return Response.json({ error: { code: 'lovetree_request_invalid', details } }, { status: 400 });
      }
    });
    const result = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: JSON.stringify({
      question: '질문', screen_context: { screen: 'quickadd', view: 'easy', filters: [], total: 0, truncated: false, items: [] },
      screen_refs: [], item: { type: 'quickadd', title: '쉬운 추가', text: '주소: https://youtu.be/x' }
    }) });
    assert.equal(result.status, 400);
    assert.equal(result.body.error.code, 'assist_bad_request');
    assert.equal(calls, 1, JSON.stringify(details) + ' 는 재시도하지 않는다');
  }
});

test('#2810 책 문맥: 보이는 두 순간만 보내되 전체 순간 수와 현재 펼침면 자리를 싣는다', async () => {
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const shareId = 'public-test-000000000001';
  const moments = Array.from({ length: 5 }, (_, i) => ({ id: 'mm' + (i + 1), title: '공개 순간 ' + (i + 1), keywords: ['설렘'] }));
  const cards = moments.slice(0, 2).map((m) => ({ type: 'moment', shareId, momentId: m.id, title: m.title }));
  const wire = buildScreen({ screen: 'book', view: '1-2/5', total: 5, cards });
  assert.equal(wire.screen_context.total, 5, '브라우저 문맥 total은 전체 순간 수');
  assert.equal(wire.screen_context.truncated, true, '보이는 두 개만 실려 잘린 상태');
  assert.equal(wire.screen_context.view, '1-2/5', '현재 펼침면 자리');
  assert.equal(wire.screen_context.items.length, 2);
  assert.equal(wire.screen_refs.length, 2, '참조도 보이는 카드만');
  assert.doesNotMatch(JSON.stringify(wire), /공개 순간 [345]|mm[345]/);

  const sent = { question: '지금 책에서 보고 있는 순간이 뭐야?', history: [] };
  await prepareScreenAsk(sent, wire, 'viewer', async (id) => { assert.equal(id, shareId); return { tree: { title: '책 나무', moments } }; });
  assert.equal(sent.screen_context.screen, 'book');
  assert.equal(sent.screen_context.total, 5, '서버 재구성도 전체 5 유지');
  assert.equal(sent.screen_context.truncated, true);
  assert.equal(sent.screen_context.view, '1-2/5');
  assert.equal(sent.screen_context.items.length, 2);
  assert.doesNotMatch(JSON.stringify(sent), /공개 순간 [345]|mm[345]|screen_refs/);

  const forged = structuredClone(wire);
  forged.screen_context.total = 999;
  forged.screen_context.view = 'https://a.invalid/x';
  const checked = { question: '지금 책?', history: [] };
  await prepareScreenAsk(checked, forged, 'viewer', async () => ({ tree: { title: '책 나무', moments } }));
  assert.equal(checked.screen_context.total, 5, '서버가 공개 사본에서 다시 센다');
  assert.equal(checked.screen_context.view, undefined, '형식이 틀린 view는 버린다');
});

test('#2832 지도 문맥: 내 공개 목록은 도우미 머리말로 공유 주소 없는 공개 트리까지 받는다', async t => {
  const { publicShares } = await import('../public/v41/assist/screen-reader.mjs');
  const treeId = '11111111-1111-4111-8111-111111111111';
  const prior = window.LT41;
  window.LT41 = { source: 'server', tree: { id: treeId } };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init.headers]);
    return Response.json({ ok: true, trees: [{ treeId, shareId: treeId }] });
  });
  t.after(() => { window.LT41 = prior; });
  const shares = await publicShares(new AbortController().signal);
  assert.equal(shares.get(treeId), treeId);
  assert.equal(calls.at(-1)[0], '/api/community/me/public-trees');
  assert.equal(calls.at(-1)[1]['x-lt-assist'], '1');
});

test('#2831 보드·책 문맥: 보이는 카드만 items, 전체 수 total과 자리 view, 비공개 제외를 서버가 다시 검증한다', async () => {
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const shareId = 'public-test-000000000001';
  const makeMoments = (count, extra = {}) => Array.from({ length: count }, (_, i) => ({
    id: 'mm' + (i + 1), title: '공개 순간 ' + (i + 1), keywords: ['설렘'], ...(extra[i + 1] || {})
  }));
  const claim = (i) => ({ type: 'moment', shareId, momentId: 'mm' + i, title: '공개 순간 ' + i });

  // 보드: 화면 밖 카드(1)는 items에 없어도 전체 수 5와 보이는 자리 2-5/5를 싣는다.
  const boardCards = [2, 3, 4, 5].map(claim);
  const boardWire = buildScreen({ screen: 'board', view: '2-5/5', total: 5, cards: boardCards });
  assert.equal(boardWire.screen_context.total, 5);
  assert.equal(boardWire.screen_context.view, '2-5/5');
  assert.equal(boardWire.screen_context.truncated, true);
  assert.equal(boardWire.screen_context.items.length, 4);
  assert.equal(boardWire.screen_refs.length, 4);
  assert.doesNotMatch(JSON.stringify(boardWire), /공개 순간 1\b|mm1\b/);

  const boardSent = { question: '보드 설명해 줘', history: [] };
  const moments5 = makeMoments(5);
  await prepareScreenAsk(boardSent, boardWire, 'viewer', async () => ({ tree: { title: '보드 나무', moments: moments5 } }));
  assert.equal(boardSent.screen_context.screen, 'board');
  assert.equal(boardSent.screen_context.total, 5, '서버가 공개 사본에서 전체 5를 다시 센다');
  assert.equal(boardSent.screen_context.view, '2-5/5');
  assert.equal(boardSent.screen_context.truncated, true);
  assert.equal(boardSent.screen_context.items.length, 4);

  const forgedBoard = structuredClone(boardWire);
  forgedBoard.screen_context.total = 999;
  forgedBoard.screen_context.view = '1-2/4';
  const checkedBoard = { question: '보드?', history: [] };
  await prepareScreenAsk(checkedBoard, forgedBoard, 'viewer', async () => ({ tree: { title: '보드 나무', moments: moments5 } }));
  assert.equal(checkedBoard.screen_context.total, 5, '브라우저가 주장한 total은 쓰지 않는다');
  assert.equal(checkedBoard.screen_context.view, undefined, '전체 수와 맞지 않는 view는 버린다');

  // 책 한 장(390): 보이는 한 순간만 items, 전체 5와 자리 1/5.
  const singleWire = buildScreen({ screen: 'book', view: '1/5', total: 5, cards: [claim(1)] });
  assert.equal(singleWire.screen_context.total, 5);
  assert.equal(singleWire.screen_context.view, '1/5');
  assert.equal(singleWire.screen_context.truncated, true);
  assert.equal(singleWire.screen_context.items.length, 1);
  assert.equal(singleWire.screen_refs.length, 1);
  const singleSent = { question: '책?', history: [] };
  await prepareScreenAsk(singleSent, singleWire, 'viewer', async () => ({ tree: { title: '책 나무', moments: moments5 } }));
  assert.equal(singleSent.screen_context.total, 5);
  assert.equal(singleSent.screen_context.view, '1/5');
  assert.equal(singleSent.screen_context.items.length, 1);

  // 비공개 순간은 서버 검증에서 빠지고 전체 수에도 들지 않는다.
  const mixedWire = buildScreen({ screen: 'board', view: '4-5/5', total: 5, cards: [claim(4), claim(5)] });
  const mixed = { question: '보드?', history: [] };
  await prepareScreenAsk(mixed, mixedWire, 'viewer', async () => ({ tree: { title: '보드 나무', moments: makeMoments(5, { 5: { visibility: 'private' } }) } }));
  assert.equal(mixed.screen_context.total, 4, '비공개 순간은 전체 수에서 뺀다');
  assert.deepEqual(mixed.screen_context.items.map(item => item.title), ['공개 순간 4']);
  assert.equal(mixed.screen_context.view, undefined, '비공개를 뺀 전체 수와 맞지 않는 자리는 버린다');
  assert.doesNotMatch(JSON.stringify(mixed), /공개 순간 5|mm5/);

  // 공개 목록에 없는 비공개 트리는 항목·전체 수·자리를 싣지 않는다.
  const hiddenWire = buildScreen({ screen: 'board', view: '1-2/5', total: 5, cards: [{ type: 'moment', treeId: 'private-tree', momentId: 'mm1', title: '공개 순간 1' }] }, new Map());
  assert.equal(hiddenWire.screen_context.total, 0, '공개 참조가 없으면 전체 수를 주장하지 않는다');
  assert.equal(hiddenWire.screen_context.view, undefined);
  assert.deepEqual(hiddenWire.screen_context.items, []);
  const hiddenSent = { question: '비공개?', history: [] };
  await prepareScreenAsk(hiddenSent, hiddenWire, 'viewer', async () => ({ tree: { private: true, title: '비공개 나무', moments: moments5 } }));
  assert.equal(hiddenSent.screen_context.total, 0);
  assert.equal(hiddenSent.screen_context.view, undefined);
  assert.deepEqual(hiddenSent.screen_context.items, []);
  assert.doesNotMatch(JSON.stringify(hiddenSent), /공개 순간|private-tree|비공개 나무/);
});
