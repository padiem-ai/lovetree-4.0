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
