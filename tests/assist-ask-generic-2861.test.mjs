// #2861 (Chat #9938): 도우미 대화(ask)를 B14 lovetree_assistant 대신 일반 창구 스트리밍(POST /v1/tasks/generic, stream:true)으로 보낸다.
// - 스위치(askGenericEnabled)를 켜면 지시문·화면 문맥·도구 선언은 러브트리 서버가 만들고, 모델 호출만 일반 창구로 간다.
// - 가짜 일반 창구가 조각을 하나씩 보내면 화면까지 하나씩 닿아야 한다(서버 → Node HTTP → Pages 프록시 → 화면 읽기).
// - 글 없이 tool_call만 온 답은 예전처럼 확인 카드(#2862)로 이어진다.
// - 스위치를 끄면 예전 길(B14 창구, 같은 요청 모양) 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

globalThis.window = globalThis;

const { createAiAssistHandler, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
const {
  askInstruction, buildGenericAskBody, createAskTextReader, genericAskStream,
  ASK_LIMITED_TEXT, ASK_UNAVAILABLE_TEXT, ASK_PROFILE_VERSION
} = await import('../server/ai-assist-ask-generic.js');
const { createNodeHandler } = await import('../server/http.js');
const { createProxy } = await import('../functions/_lib/proxy.js');
const { streamAiAssist } = await import('../public/v41/ai-assist.mjs');
const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
const { toolsFor } = await import('../public/v41/assist/tool-catalog.mjs');

const productId = 'lovetree-4-0';
const shareId = 'public-test-000000000001';
const cards = ['하나', '둘'].map((title, i) => ({ type: 'moment', title, shareId, momentId: 'source' + i, selected: i === 1 }));
const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const GENERIC_URL = 'https://generic.test';
const B14_URL = 'https://b14.test/assist';
const WATCHDOG_MS = 5_000;
// 일반 창구가 요청 키 이름으로 막는 개인정보 이름(Chat 쪽 목록과 같은 말).
const PRIVATE_KEYS = ['email', 'e_mail', 'phone', 'address', 'birth', 'birthdate', 'password', 'secret', 'credential',
  'contact', 'profile', 'recipient', 'other_person', 'other_user', 'friend', 'friends', 'family', 'owner_name', 'real_name'];

function gate() {
  let open;
  const opened = new Promise(resolve => { open = resolve; });
  return { opened, open };
}

function keysOf(value, out = []) {
  if (Array.isArray(value)) value.forEach(item => keysOf(item, out));
  else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) { out.push(key); keysOf(child, out); }
  return out;
}

// 가짜 일반 창구: start → first_content → 조각마다 delta(조각 뒤 문이 있으면 열릴 때까지 기다림) → complete.
function genericWindow({ pieces = [], gates = [], end = {}, calls }) {
  const encoder = new TextEncoder();
  return async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    const body = new ReadableStream({
      async start(controller) {
        controller.enqueue(encoder.encode(event('start', { rank: 1 })));
        controller.enqueue(encoder.encode(event('first_content', { rank: 1, elapsed_ms: 5 })));
        for (const [i, piece] of pieces.entries()) {
          controller.enqueue(encoder.encode(event('delta', { delta: piece })));
          if (gates[i]) await gates[i].opened;
        }
        controller.enqueue(encoder.encode(event('complete', {
          status: 'ok', rank: 1, elapsed_ms: 9, attempt_id: 'fixture', tool_call: null, tools_supported: true, ...end
        })));
        controller.close();
      }
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  };
}

function handlerOptions(upstream, patch = {}) {
  return {
    enabled: true, productId, screenContextEnabled: true, toolExecutionEnabled: true,
    assistUrl: B14_URL, assistKey: 'fixture', authenticate: async () => ({ productId, subjectId: 'fixture' }),
    readPublicTree: async () => ({ tree: { moments: cards.map(m => ({ id: m.momentId, title: m.title })) } }),
    askGenericEnabled: true, askGenericUrl: GENERIC_URL, askGenericKey: 'fixture',
    fetchImpl: upstream,
    ...patch
  };
}

// 실제 소켓 위의 Node 서버와 Pages 프록시를 잇는다. 화면 쪽 fetch는 프록시를 부른다.
async function chain(t, upstream, patch) {
  const handler = createAiAssistHandler(handlerOptions(upstream, patch));
  const nodeHandler = createNodeHandler(handler);
  const server = createServer(nodeHandler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await nodeHandler.closeAfterResponse();
  });
  const env = { LOVETREE_API_ORIGIN: `http://127.0.0.1:${server.address().port}` };
  const proxy = createProxy();
  return (url, init) => proxy({ request: new Request(new URL(url, 'https://client.test'), init), env });
}

function watchdog(gates) {
  const state = { fired: false };
  const timer = setTimeout(() => { state.fired = true; for (const g of gates) g.open(); }, WATCHDOG_MS);
  state.stop = () => clearTimeout(timer);
  return state;
}

async function callHandler(upstream, body, patch) {
  const handler = createAiAssistHandler(handlerOptions(upstream, patch));
  const response = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: JSON.stringify(body) });
  const text = response.stream ? await new Response(response.stream).text() : '';
  return { response, text };
}

function sseEvents(text) {
  // 확인값(history_proof)은 JSON이 아닌 글 한 줄이라 그대로 둔다.
  return text.split('\n\n').filter(block => block.startsWith('event:')).map(block => {
    const [head, data] = block.split('\n');
    const name = head.slice(7);
    return { event: name, data: name === 'history_proof' ? data.slice(6) : JSON.parse(data.slice(6)) };
  }).filter(e => e.event !== 'history_proof');
}

test('#2861 일반 창구 스트리밍: 창구가 다음 조각을 보내기 전에 화면이 앞 조각을 받는다(화면 문맥·도구 선언·확인값 포함)', async (t) => {
  const gates = [gate(), gate()];
  const calls = [];
  const fetchImpl = await chain(t, genericWindow({
    pieces: ['{"text":"첫 조각 ', '둘째 조각","proposals":{},"next_action":null}'], gates, calls
  }));
  const dog = watchdog(gates);
  const order = [];
  const wire = buildScreen({ screen: 'tree', cards });
  const payload = { question: '여기서 뭘 할 수 있어?', ...wire, tool_names: ['edit_moment'] };
  const result = await streamAiAssist({
    payload, ask: true,
    onProgress: stage => order.push('progress:' + stage),
    onText: (fragment) => {
      order.push('text:' + fragment);
      if (fragment === '첫 조각 ') gates[0].open();
      if (fragment === '둘째 조각') gates[1].open();
    }
  }, fetchImpl);
  dog.stop();
  assert.equal(dog.fired, false, '조각이 중간에 모여 화면이 창구 완료 전에 첫 조각을 받지 못했다');
  assert.deepEqual(order, ['progress:accepted', 'progress:model_started', 'text:첫 조각 ', 'text:둘째 조각']);
  assert.equal(result.status, 'ok');
  assert.equal(result.text, '첫 조각 둘째 조각');
  assert.match(result.historyProof || '', /^[a-f0-9]{64}$/, '정상 완료 뒤 확인값은 끝에 한 번 붙는다');

  // 요청은 일반 창구 하나로만 갔고, 창구가 받는 모양을 지킨다.
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, GENERIC_URL + '/v1/tasks/generic');
  assert.equal(call.headers['x-padiem-app-id'], 'lovetree');
  assert.equal(call.headers.accept, 'text/event-stream');
  assert.deepEqual(Object.keys(call.body).sort(),
    ['first_content_ms', 'messages', 'reasoning_effort', 'stream', 'system', 'tools', 'user_hash']);
  assert.equal(call.body.stream, true);
  assert.match(call.body.user_hash, /^[0-9a-f]{32,128}$/);
  assert.equal(call.body.reasoning_effort, 'low');
  assert.equal(call.body.first_content_ms, 10_000);
  assert.ok(!keysOf(call.body).some(key => PRIVATE_KEYS.includes(key) || PRIVATE_KEYS.some(p => key.endsWith('_' + p))),
    '창구가 막는 키 이름(profile 등)이 요청에 없다');
  assert.match(call.body.system, /화면 자료\(screen_context\)/);
  assert.match(call.body.system, /지금은 트리 화면입니다/);
  assert.match(call.body.system, /도구 선언의 이름은 edit_moment/);
  assert.ok(call.body.tools.every(tool => tool.type === 'function' && typeof tool.function.name === 'string' && tool.function.parameters));
  assert.deepEqual(call.body.tools.map(tool => tool.function.name), ['edit_moment']);
  assert.equal(call.body.messages.length, 1);
  assert.equal(call.body.messages[0].role, 'user');
  const context = JSON.parse(call.body.messages[0].content);
  assert.equal(context.mode, 'ask');
  assert.equal(context.question, '여기서 뭘 할 수 있어?');
  assert.equal(context.screen_context.screen, 'tree');
  assert.equal(context.user_hash, undefined, '사용자 표시값은 모델 자료에 싣지 않는다');
});

test('#2902 자유 질문 문맥: 일반 창구와 옛 길 요청 모두 트리의 순간 수·제목·태그를 싣는다', async () => {
  const tree = {
    id: 'source', title: '달빛 트리',
    moments: Array.from({ length: 12 }, (_, i) => ({
      id: 'src' + i, title: '무대 ' + (i + 1), emotion: '설렘',
      keywords: i < 3 ? ['가수:에이', '노래:봄날'] : []
    }))
  };
  const cards = [
    { type: 'tree', shareId, title: tree.title, count: 12 },
    ...tree.moments.map((m, i) => ({ type: 'moment', shareId, momentId: m.id, title: m.title, selected: i === 0, tags: m.keywords }))
  ];
  const wire = buildScreen({ screen: 'tree', cards });
  const body = { question: '이 트리 순간 몇 개야?', ...wire };
  const readPublicTree = async () => ({ tree });

  const genericCalls = [];
  const generic = await callHandler(
    genericWindow({ pieces: ['{"text":"순간은 12개예요.","proposals":{},"next_action":null}'], calls: genericCalls }),
    body, { readPublicTree }
  );
  assert.equal(generic.response.status, 200);
  const genericContext = JSON.parse(genericCalls[0].body.messages[0].content);
  assert.equal(genericContext.screen_context.screen, 'tree');
  assert.equal(genericContext.screen_context.items[0].type, 'tree');
  assert.equal(genericContext.screen_context.items[0].count, 12, '트리 항목에 공개 순간 수');
  assert.equal(genericContext.screen_context.items.filter(i => i.type === 'moment').length, 12, '접힌 가지까지 공개 순간 전체');
  assert.ok(genericContext.screen_context.items.some(i => i.title === '무대 12'));
  assert.ok(genericContext.screen_context.items.some(i => i.type === 'moment' && i.tags.includes('가수:에이') && i.tags.includes('노래:봄날')));
  assert.match(genericCalls[0].body.system, /트리 항목의 count는 공개된 순간 수/);

  const legacyCalls = [];
  const legacy = await callHandler(async (url, init) => {
    legacyCalls.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response('event: delta\ndata: {"delta":"옛 길 답"}\n\nevent: complete\ndata: {"status":"ok"}\n\n',
      { headers: { 'content-type': 'text/event-stream' } });
  }, body, { readPublicTree, askGenericEnabled: false });
  assert.equal(legacy.response.status, 200);
  assert.equal(legacyCalls[0].url, B14_URL);
  assert.deepEqual(legacyCalls[0].body.screen_context, genericContext.screen_context, '옛 길과 새 길이 같은 화면 문맥을 받는다');
});

test('#2912 첫 화면 문맥: 일반 창구와 옛 길 요청 모두 내 트리 목록(이름·순간 수·공개 여부)을 싣고 비공개 내용은 뺀다', async () => {
  const publicTree = {
    id: 'tree-open-000000000001', title: '달빛 트리',
    moments: [1, 2, 3].map((n) => ({ id: 'open-m' + n, title: '공개 무대 ' + n, emotion: '설렘', keywords: ['가수:에이'] }))
  };
  const privateTree = {
    id: 'tree-secret-000000000001', title: '비밀 정원',
    moments: [{ id: 'secret-m1', title: '숨긴 순간 제목', emotion: '그리움', keywords: ['비밀:태그'], note: '비밀 메모 원문' }]
  };
  const cards = [
    { type: 'entry', code: 'trees', title: '서재' },
    { type: 'tree', treeId: publicTree.id, title: publicTree.title, count: 3 },
    { type: 'tree', treeId: privateTree.id, title: privateTree.title, count: 1 }
  ];
  const wire = buildScreen({ screen: 'home', cards }, new Map([[publicTree.id, shareId]]));
  assert.deepEqual(wire.screen_context.items, [
    { type: 'entry', id: 'e1', title: '서재', tags: [] },
    { type: 'tree', id: 't1', title: '달빛 트리', tags: [], count: 3, public: true },
    { type: 'tree', id: 't2', title: '비밀 정원', tags: [], count: 1, public: false }
  ]);
  assert.doesNotMatch(JSON.stringify(wire.screen_context), /숨긴 순간|비밀:태그|비밀 메모/);
  const body = { question: '내 트리 공개로 되어 있어?', ...wire };
  const loadTrees = async ({ subjectId }) => subjectId === 'fixture' ? [publicTree, privateTree] : [];
  const readPublicTree = async (id, viewer) => {
    if (id !== shareId) return null;
    return { share: { shareId: id, treeId: publicTree.id, subjectId: viewer }, tree: publicTree };
  };
  const expected = [
    { type: 'entry', id: 'e1', title: '서재', tags: [] },
    { type: 'tree', id: 't1', title: '달빛 트리', tags: [], count: 3, public: true },
    { type: 'tree', id: 't2', title: '비밀 정원', tags: [], count: 1, public: false }
  ];

  const genericCalls = [];
  const generic = await callHandler(
    genericWindow({ pieces: ['{"text":"두 트리 모두 공개로 되어 있어요.","proposals":{},"next_action":null}'], calls: genericCalls }),
    body, { readPublicTree, loadTrees }
  );
  assert.equal(generic.response.status, 200);
  const genericContext = JSON.parse(genericCalls[0].body.messages[0].content).screen_context;
  assert.deepEqual(genericContext.items, expected, '일반 창구 문맥: 이름·순간 수·공개 여부');
  assert.doesNotMatch(JSON.stringify(genericCalls[0].body), /숨긴 순간|비밀:태그|비밀 메모|secret-m1/);
  assert.match(genericCalls[0].body.system, /트리를 열면 더 자세히 볼 수 있어요/);
  assert.match(genericCalls[0].body.system, /첫 화면에서 확인할 수 없는 내용은 한두 줄/);
  assert.doesNotMatch(genericCalls[0].body.system, /비공개 트리/);

  const legacyCalls = [];
  const legacy = await callHandler(async (url, init) => {
    legacyCalls.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response('event: delta\ndata: {"delta":"옛 길 답"}\n\nevent: complete\ndata: {"status":"ok"}\n\n',
      { headers: { 'content-type': 'text/event-stream' } });
  }, body, { readPublicTree, loadTrees, askGenericEnabled: false });
  assert.equal(legacy.response.status, 200);
  assert.equal(legacyCalls[0].url, B14_URL);
  assert.equal(legacyCalls[0].body.profile, 'lovetree.assist');
  assert.deepEqual(legacyCalls[0].body.screen_context.items, expected, '옛 길 문맥도 같은 트리 목록');
  assert.doesNotMatch(JSON.stringify(legacyCalls[0].body), /숨긴 순간|비밀:태그|비밀 메모|secret-m1/);

  // 공개 여부는 클라이언트 주장이 아니라 서버의 현재 공개 사본으로 다시 정한다.
  const stale = buildScreen({ screen: 'home', cards: [{ type: 'tree', treeId: publicTree.id, title: publicTree.title, count: 3 }] });
  assert.equal(stale.screen_context.items[0].public, false, '공개 목록을 모르면 일단 공개 아님으로 표시');
  const correctedCalls = [];
  await callHandler(
    genericWindow({ pieces: ['{"text":"공개예요.","proposals":{},"next_action":null}'], calls: correctedCalls }),
    { question: '공개야?', ...stale },
    { readPublicTree: async (id, viewer) => id === publicTree.id ? { share: { treeId: publicTree.id, subjectId: viewer }, tree: publicTree } : null, loadTrees }
  );
  const corrected = JSON.parse(correctedCalls[0].body.messages[0].content).screen_context;
  assert.equal(corrected.items[0].public, true, '서버가 현재 공개 상태를 확인해 정확히 고친다');
});

test('#2902 트리 전체 문맥: 일반 창구·옛 길 요청 모두 공개 순간 15·태그 붙은 순간 5·제목 5개를 다 싣는다', async () => {
  const share = 'public-test-000000000001';
  const tagged = ['BTS 피 땀 눈물 MV', 'BTS @인기가요 20161016', 'BTS 직캠 ∣ 인기가요', 'BTS 봄날 MV', "BTS '2.0' @ iHeartRadio 2026"];
  const titles = [...tagged, 'youtube.com에서 간직한 순간', ...Array.from({ length: 9 }, (_, i) => '공개 순간 ' + (i + 1))];
  const tree = {
    id: 'tree-bts', title: 'BTS',
    moments: titles.map((title, i) => ({
      id: 'm' + (i + 1), title, emotion: '설렘',
      keywords: i < tagged.length ? ['가수:BTS', ...(i === 1 ? ['무대:인기가요'] : [])] : []
    }))
  };
  const cards = [
    { type: 'tree', shareId: share, title: tree.title, count: 15 },
    ...tree.moments.map((m, i) => ({ type: 'moment', shareId: share, momentId: m.id, title: m.title, tags: m.keywords, selected: i === 0 }))
  ];
  const body = { question: '트리 순간과 태그 통계 알려 줘', ...buildScreen({ screen: 'tree', cards }) };
  const readPublicTree = async () => ({ tree });

  const genericCalls = [];
  const generic = await callHandler(
    genericWindow({ pieces: ['{"text":"공개 순간은 15개이고 가수:BTS 태그 순간은 5개예요.","proposals":{},"next_action":null}'], calls: genericCalls }),
    body, { readPublicTree }
  );
  assert.equal(generic.response.status, 200);
  const genericContext = JSON.parse(genericCalls[0].body.messages[0].content).screen_context;
  const legacyCalls = [];
  const legacy = await callHandler(async (url, init) => {
    legacyCalls.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response('event: delta\ndata: {"delta":"옛 길 답"}\n\nevent: complete\ndata: {"status":"ok"}\n\n',
      { headers: { 'content-type': 'text/event-stream' } });
  }, body, { readPublicTree, askGenericEnabled: false });
  assert.equal(legacy.response.status, 200);
  assert.equal(legacyCalls[0].url, B14_URL);
  for (const [label, context] of [['일반 창구', genericContext], ['옛 길', legacyCalls[0].body.screen_context]]) {
    const treeItem = context.items.find((item) => item.type === 'tree');
    const moments = context.items.filter((item) => item.type === 'moment');
    assert.equal(treeItem.count, 15, label + ' 전체 공개 순간 15');
    assert.equal(moments.length, 15, label + ' 순간 항목 15');
    assert.equal(moments.filter((item) => item.tags.includes('가수:BTS')).length, 5, label + ' 가수:BTS 태그 5');
    for (const title of tagged) assert.ok(moments.some((item) => item.title === title), label + ' 제목 포함: ' + title);
    assert.equal(context.truncated, false, label + ' 잘림 없음');
  }
  assert.match(genericCalls[0].body.system, /공개 순간 항목 전부/);
  assert.match(genericCalls[0].body.system, /태그/);
  assert.doesNotMatch(genericCalls[0].body.system, /꼬리표|보이는 카드/);
  const en = askInstruction({ screen_context: { screen: 'tree' }, locale: 'en' });
  assert.match(en, /every public moment item/);
  assert.match(en, /\btags\b/i);
  assert.doesNotMatch(en, /꼬리표|visible cards/);
});


test('#2932 첫 화면 합계·추천 문맥: 가짜 계정(트리 4·순간 27)으로 일반 창구·옛 길 요청 본문에 합계와 추천 근거가 정확히 들어간다', async () => {
  const { treeSignals } = await import('../public/v41/assist/screen-context.mjs');
  const moment = (treeId, i, extra = {}) => ({
    id: `${treeId}-m${i}`, title: `${treeId} 순간 ${i}`, emotion: '설렘',
    date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, createdAt: `2026-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
    keywords: i === 0 ? [`가수:${extra.artist}`] : (i === 1 && extra.song ? [`노래:${extra.song}`] : []), ...extra
  });
  const trees = [
    { id: 'tree-a', title: '아일릿', moments: Array.from({ length: 13 }, (_, i) => moment('tree-a', i, { artist: '아일릿', song: 'Magnetic' })) },
    { id: 'tree-b', title: '하츠투하츠', moments: Array.from({ length: 7 }, (_, i) => moment('tree-b', i, { artist: '하츠투하츠' })) },
    { id: 'tree-c', title: '리센느', moments: Array.from({ length: 5 }, (_, i) => moment('tree-c', i, { artist: '리센느' })) },
    { id: 'tree-d', title: '비밀 정원', moments: Array.from({ length: 2 }, (_, i) => moment('tree-d', i, { artist: '비밀가수' })) }
  ];
  assert.equal(trees.reduce((sum, tree) => sum + tree.moments.length, 0), 27);
  const shareA = 'public-test-000000000001', shareB = 'public-test-000000000002';
  const shares = new Map([['tree-a', shareA], ['tree-b', shareB]]);
  const cards = [
    { type: 'entry', code: 'trees', title: '서재' },
    { type: 'entry', code: 'moments', title: '순간' },
    ...trees.map((tree) => ({ type: 'tree', treeId: tree.id, title: tree.title, count: tree.moments.length, signals: treeSignals(tree.moments) }))
  ];
  const wire = buildScreen({ screen: 'home', cards }, shares);
  assert.deepEqual(wire.screen_context.totals, { treeCount: 4, momentCount: 27, publicTreeCount: 2 });
  assert.equal(wire.screen_context.treeCount, 4);
  assert.equal(wire.screen_context.momentCount, 27);
  assert.equal(wire.screen_context.publicTreeCount, 2);
  assert.equal(wire.screen_context.entryCount, 2, '메뉴 입구 수는 따로 이름 붙인다');
  assert.equal(wire.screen_context.totalScope, 'entry_and_tree_items', 'total은 입구와 트리를 합친 수임을 밝힌다');
  assert.ok(wire.screen_context.recommendation.artists.includes('아일릿'), '공개 트리의 가수를 추천 근거로 싣는다');
  assert.ok(wire.screen_context.recommendation.tags.includes('가수:아일릿'));
  assert.ok(!JSON.stringify(wire).includes('가수:비밀가수'), '비공개 트리 태그는 추천 근거에 넣지 않는다');
  assert.ok(wire.screen_context.recommendation.recent.length > 0, '최근 담은 것 요약을 싣는다');
  // 이전 시험의 비공개 문자열 보호도 그대로다(순간 제목·메모·비공개 태그 없음).
  assert.doesNotMatch(JSON.stringify(wire), /비밀 정원 순간|비밀가수/);

  const byShare = new Map([[shareA, trees[0]], [shareB, trees[1]]]);
  const readPublicTree = async (id, viewer) => {
    const tree = byShare.get(id);
    return tree ? { share: { shareId: id, treeId: tree.id, subjectId: viewer }, tree } : null;
  };
  const loadTrees = async ({ subjectId }) => subjectId === 'fixture' ? trees : [];
  const body = { question: '오늘 뭐 담으면 좋을까?', ...wire, tool_names: ['open_write'] };

  const genericCalls = [];
  const generic = await callHandler(
    genericWindow({ pieces: ['{"text":"아일릿의 Magnetic 무대를 담아 보세요.","proposals":{},"next_action":null}'], calls: genericCalls }),
    body, { readPublicTree, loadTrees }
  );
  assert.equal(generic.response.status, 200);
  const genericContext = JSON.parse(genericCalls[0].body.messages[0].content).screen_context;
  assert.deepEqual(genericContext.totals, { treeCount: 4, momentCount: 27, publicTreeCount: 2 }, '일반 창구 문맥 합계');
  assert.deepEqual(genericContext.recommendation.artists.includes('아일릿'), true);
  assert.ok(genericContext.recommendation.tags.includes('노래:Magnetic'));
  assert.ok(genericContext.recommendation.recent.length > 0);
  assert.ok(!JSON.stringify(genericCalls[0].body).includes('가수:비밀가수'), '비공개 트리 추천 근거 없음');
  const genericSystem = genericCalls[0].body.system;
  assert.match(genericSystem, /트리 4개, 순간 27개, 공개 트리 2개/, '합계를 지시문에도 그대로 적는다');
  assert.match(genericSystem, /totals\.treeCount/);
  assert.match(genericSystem, /total은 메뉴 입구와 트리 항목을 합친 수/);
  assert.match(genericSystem, /추천해 달라는 질문/);
  assert.match(genericSystem, /recommendation\.artists/);
  assert.match(genericSystem, /recommendation\.tags/);
  assert.match(genericSystem, /recommendation\.recent/);
  assert.match(genericSystem, /open_write 도구를 부르지 말고/);
  assert.match(genericSystem, /먼저 .*글로 쓰세요/);
  assert.match(genericSystem, /화면이 그 답 아래에 '순간 추가' 단추를 붙입니다/);
  assert.equal((genericCalls[0].body.tools || []).some((tool) => tool.function?.name === 'open_write'), false, '추천 질문에는 열기 도구를 선언하지 않는다');

  const legacyCalls = [];
  const legacy = await callHandler(async (url, init) => {
    legacyCalls.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response('event: delta\ndata: {"delta":"옛 길 답"}\n\nevent: complete\ndata: {"status":"ok"}\n\n',
      { headers: { 'content-type': 'text/event-stream' } });
  }, body, { readPublicTree, loadTrees, askGenericEnabled: false });
  assert.equal(legacy.response.status, 200);
  assert.equal(legacyCalls[0].url, B14_URL);
  assert.deepEqual(legacyCalls[0].body.screen_context.totals, { treeCount: 4, momentCount: 27, publicTreeCount: 2 }, '옛 길 문맥도 같은 합계');
  assert.deepEqual(legacyCalls[0].body.screen_context.recommendation, genericContext.recommendation, '옛 길도 같은 추천 근거');
  assert.equal((legacyCalls[0].body.tools || []).some((tool) => tool.name === 'open_write'), false, '옛 길도 추천 질문에는 열기 도구를 선언하지 않는다');
  assert.ok(!JSON.stringify(legacyCalls[0].body).includes('가수:비밀가수'));

  const en = askInstruction({ screen_context: { screen: 'home', totals: { treeCount: 4, momentCount: 27, publicTreeCount: 2 } }, locale: 'en' });
  assert.match(en, /Home totals: 4 trees, 27 moments, 2 public trees\./);
  assert.match(en, /totals\.treeCount/);
  assert.match(en, /recommendation\.artists/);
  assert.match(en, /recommendation\.tags/);
  assert.match(en, /recommendation\.recent/);
  assert.match(en, /do not call the open_write tool or any other tool/);
  assert.match(en, /First write one or two concrete suggestions in text/);
  assert.match(en, /Add a moment" button below your text/);
  assert.match(en, /What should I add today/);
  const ko = askInstruction({ screen_context: { screen: 'home', totals: { treeCount: 4, momentCount: 27, publicTreeCount: 2 } }, locale: 'ko' });
  assert.match(ko, /추천해 달라는 질문/);
  assert.match(ko, /open_write 도구를 부르지 말고/);
  assert.match(ko, /'순간 추가' 단추/);
});


test('#2861 일반 창구 스트리밍: 대기 말풍선에 창구가 끝나기 전에 받은 조각까지 보인다', async (t) => {
  const gates = [gate(), gate()];
  const calls = [];
  const fetchImpl = await chain(t, genericWindow({
    pieces: ['{"text": "첫 조각 ', '둘째 조각", "proposals": {}, "next_action": null}'], gates, calls
  }));
  const dog = watchdog(gates);
  const store = createAssistStore({ subject: 'fixture' });
  const ctx = { subject: 'fixture', revision: 2, treeId: 't1', owned: true, writable: true };
  const engine = createAssistEngine({ getContext: () => ctx, store, t: id => id, fetchImpl, now: () => 1000 });
  const seen = [];
  const poll = setInterval(() => {
    const pending = store.list().find(m => m.role === 'assistant' && m.kind === 'pending');
    const text = pending?.text || '';
    if (text && seen.at(-1) !== text) seen.push(text);
    if (text === '첫 조각 ') gates[0].open();
    if (text === '첫 조각 둘째 조각') gates[1].open();
  }, 5);
  try {
    assert.equal((await engine.ask('여기서 뭘 할 수 있어?')).status, 'ok');
  } finally {
    clearInterval(poll);
    dog.stop();
  }
  assert.equal(dog.fired, false, '대기 말풍선이 창구 완료 전에 앞 조각을 보여 주지 못했다');
  assert.deepEqual(seen, ['첫 조각 ', '첫 조각 둘째 조각']);
  const last = store.list().filter(m => m.role === 'assistant').at(-1);
  assert.equal(last.kind, 'text');
  assert.equal(last.text, '첫 조각 둘째 조각');
  assert.equal(calls.length, 1);
});

test('#2861 일반 창구: 글 없이 tool_call만 온 답은 화면에서 확인 카드 제안으로 이어진다(#2862 유지)', async (t) => {
  const calls = [];
  const addCall = { name: 'add_moment', arguments: { target: 'current_tree' } };
  const fetchImpl = await chain(t, genericWindow({ pieces: [], end: { tool_call: addCall }, calls }));
  const ctx = { screenContextEnabled: true, toolExecutionEnabled: true, toolHost: { member: {} },
    subject: 'fixture', revision: 2, treeId: 'tree-A', treeTitle: '내 트리', owned: true, writable: true,
    readScreen: () => ({ screen: 'tree', cards: [{ type: 'moment', treeId: 'tree-A', momentId: 'one', title: '달빛', selected: false }] }),
    publicShares: async () => new Map(), confirmTools: async () => true };
  const store = createAssistStore({ subject: ctx.subject });
  const engine = createAssistEngine({ getContext: () => ctx, store, t: id => id, fetchImpl });
  const result = await engine.ask('순간을 링크로 담아 주게 도와줘.');
  assert.equal(result.status, 'ok');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].body.tools.some(tool => tool.function.name === 'add_moment'), '쓰기 도구가 일반 창구 선언에 실렸다');
  assert.deepEqual(store.list().map(m => m.text), ['순간을 링크로 담아 주게 도와줘.', 'assist.tool.offer']);
  const offer = engine.proposal();
  assert.equal(offer.tool.name, 'add_moment');
  assert.equal(offer.grade, 2, '미리보기·확인 두 단계를 거친다');
  assert.equal(offer.valid(), true);
});

test('#2861 스위치 끔: 일반 창구 설정이 있어도 예전 길(B14 창구, 같은 요청 모양) 그대로', async () => {
  const calls = [];
  const b14 = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(event('delta', { delta: '예전 길' }) + event('complete', { status: 'ok', profile_version: ASK_PROFILE_VERSION }),
      { headers: { 'content-type': 'text/event-stream' } });
  };
  const wire = buildScreen({ screen: 'tree', cards });
  const body = { question: '여기서 뭘 할 수 있어?', ...wire, tool_names: ['edit_moment'] };
  for (const patch of [{ askGenericEnabled: false }, { askGenericUrl: 'http://example.com' }, { askGenericKey: '' }]) {
    calls.length = 0;
    const { response, text } = await callHandler(b14, body, patch);
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, B14_URL);
    assert.equal(calls[0].body.mode, 'ask');
    assert.equal(calls[0].body.profile, 'lovetree.assist');
    assert.equal(calls[0].body.stream, undefined);
    assert.equal(calls[0].body.system, undefined);
    assert.match(text, /예전 길/);
  }
});

test('#2861 일반 창구: 화면 문맥 없는 질문은 예전 지시문, 진행 알림 없이 글·완료만', async () => {
  const calls = [];
  const { response, text } = await callHandler(genericWindow({ pieces: ['{"text":"안녕하세요","proposals":{},"next_action":{"mode":"find","scope":"tree"}}'], calls }),
    { question: '안녕', locale: 'ko' }, { screenContextEnabled: false });
  assert.equal(response.status, 200);
  assert.equal(response.headers['content-type'], 'text/event-stream; charset=utf-8');
  assert.equal(response.headers['x-lt-assist-tools'], undefined);
  const events = sseEvents(text);
  assert.deepEqual(events.map(e => e.event), ['delta', 'complete']);
  assert.equal(events[0].data.delta, '안녕하세요');
  assert.deepEqual(events[1].data.next_action, { mode: 'find', scope: 'tree' });
  assert.equal(events[1].data.status, 'ok');
  assert.equal(events[1].data.profile_version, undefined);
  assert.equal(events[1].data.tool_call, undefined);
  assert.equal(calls[0].body.tools, undefined);
  assert.match(calls[0].body.system, /^러브트리 도우미로 사용자의 질문에 답하세요\. item은/);
  assert.doesNotMatch(calls[0].body.system, /screen_context/);
});

test('#2861 일반 창구: 한도(limited)·첫 글자 전 실패·중간 끊김을 화면이 알던 모양으로 바꾼다', async () => {
  const wire = buildScreen({ screen: 'tree', cards });
  const body = { question: '여기서 뭘 할 수 있어?', ...wire };
  const json = (status, value) => async () => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

  let { response, text } = await callHandler(json(200, { status: 'limited', attempt_id: 'x' }), body);
  assert.equal(response.status, 200);
  let events = sseEvents(text);
  assert.deepEqual(events.map(e => e.event), ['progress', 'delta', 'complete']);
  assert.equal(events[1].data.delta, ASK_LIMITED_TEXT);
  assert.equal(events[2].data.status, 'limited');

  ({ response, text } = await callHandler(json(200, { status: 'ok', text: '{"text":"짧은 답","proposals":{},"next_action":null}', rank: 2 }), body));
  events = sseEvents(text);
  assert.equal(events.filter(e => e.event === 'delta').map(e => e.data.delta).join(''), '짧은 답');
  assert.equal(events.at(-1).data.status, 'ok');
  assert.equal(events.at(-1).data.rank, 2);

  ({ response } = await callHandler(json(400, { error: { code: 'generic_request_invalid' } }), body));
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'assist_bad_request');
  ({ response } = await callHandler(json(429, { error: { code: 'rate_limited' } }), body));
  assert.equal(response.status, 429);
  assert.equal(response.body.error.code, 'assist_limited');
  ({ response } = await callHandler(json(502, { error: { code: 'generic_model_unavailable' } }), body));
  assert.equal(response.status, 502);
  ({ response } = await callHandler(json(200, { status: 'weird' }), body));
  assert.equal(response.status, 502, '알 수 없는 봉투는 창구 실패');
  ({ response } = await callHandler(async () => { throw new Error('down'); }, body));
  assert.equal(response.status, 502);

  // 글이 나온 뒤 창구가 실패로 닫으면 받은 데까지를 partial로 닫는다.
  ({ text } = await callHandler(genericWindow({ pieces: ['{"text":"절반까지'], end: { status: 'unavailable', rank: null, error: { code: 'generic_model_unavailable' } }, calls: [] }), body));
  events = sseEvents(text);
  assert.equal(events.filter(e => e.event === 'delta').map(e => e.data.delta).join(''), '절반까지');
  assert.equal(events.at(-1).data.status, 'partial');
  assert.equal(events.at(-1).data.end_reason, 'error');
  assert.equal(events.at(-1).data.next_action, null);

  // 아무 글 없이 실패로 닫히면 예전과 같은 안내 글과 unavailable.
  ({ text } = await callHandler(genericWindow({ pieces: [], end: { status: 'unavailable', error: { code: 'generic_model_unavailable' } }, calls: [] }), body));
  events = sseEvents(text);
  assert.equal(events.filter(e => e.event === 'delta').map(e => e.data.delta).join(''), ASK_UNAVAILABLE_TEXT);
  assert.equal(events.at(-1).data.status, 'unavailable');
  assert.equal(events.at(-1).data.rank, null);
});

test('#2861 일반 창구: 등급을 모르는 창구면 user_tier만 빼고 한 번 다시 보낸다', async () => {
  const calls = [];
  const window = genericWindow({ pieces: ['{"text":"답"}'], calls });
  let first = true;
  const upstream = async (url, init) => {
    if (first) {
      first = false;
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ error: { code: 'generic_request_invalid', details: [{ field: 'user_tier', reason: 'unknown_field' }] } }),
        { status: 400, headers: { 'content-type': 'application/json' } });
    }
    return window(url, init);
  };
  const { response, text } = await callHandler(upstream, { question: '안녕' }, {
    screenContextEnabled: false, unlimited: { userTier: async () => 'plus' }
  });
  assert.equal(response.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.user_tier, 'plus');
  assert.equal(calls[1].body.user_tier, undefined);
  assert.match(text, /"delta":"답"/);
});

test('#2861 답 글 꺼내기: JSON 문자열 이스케이프가 조각 사이에서 잘려도 한 글자씩 바르게 이어진다', () => {
  const reader = createAskTextReader();
  const out = ['{"te', 'xt": "a\\', 'nb', '\\u00', '41 \\ud83d', '\\ude00"', ', "proposals": {}}'].map(piece => reader.push(piece));
  assert.deepEqual(out, ['', 'a', '\nb', '', 'A ', '😀', '']);
  const done = reader.finish();
  assert.equal(done.parsed.text, 'a\nbA 😀');
  assert.equal(done.closed, true);

  const fenced = createAskTextReader();
  assert.equal(['```json\n{"text":"', '코드 묶음 안"}\n```'].map(p => fenced.push(p)).join(''), '코드 묶음 안');

  const plain = createAskTextReader();
  assert.deepEqual(['  안녕', '하세요'].map(p => plain.push(p)), ['안녕', '하세요']);
  assert.equal(plain.finish().parsed, null);

  const capped = createAskTextReader(5);
  assert.equal(['{"text":"123', '4567890"}'].map(p => capped.push(p)).join(''), '12345');
});

test('#2861 완료 모양: 1,200자 넘는 답과 제안(proposals)은 partial, 모르는 next_action은 null, 기한 넘김은 budget', async () => {
  const run = async (pieces, end = {}, options = {}) => {
    const body = genericWindow({ pieces, end, calls: [] });
    const upstream = await body('x', { body: '{}', headers: {} });
    return sseEvents(await new Response(genericAskStream(upstream.body, { tools: true, profile: true, progress: true, ...options })).text());
  };
  let events = await run([JSON.stringify({ text: 'ㄱ'.repeat(1300), proposals: {}, next_action: { mode: 'delete', scope: 'tree' } })]);
  assert.equal(events.at(-1).data.status, 'partial');
  assert.equal(events.at(-1).data.next_action, null);
  assert.equal(events.filter(e => e.event === 'delta').map(e => e.data.delta).join('').length, 1200);
  assert.equal(events.at(-1).data.profile_version, ASK_PROFILE_VERSION);
  assert.equal(events.at(-1).data.tools_supported, true);

  events = await run(['{"text":"답","proposals":{"x":1},"next_action":null}']);
  assert.equal(events.at(-1).data.status, 'partial');

  events = await run(['{"text":"고를게요","proposals":{},"next_action":null}'], { tool_call: { name: 'edit_moment', arguments: {} } });
  assert.deepEqual(events.map(e => e.event === 'progress' ? 'progress:' + e.data.stage : e.event),
    ['progress:accepted', 'progress:model_started', 'delta', 'progress:tool_selected', 'complete']);
  assert.deepEqual(events.at(-1).data.tool_call, { name: 'edit_moment', arguments: {} });

  // 기한을 넘기면 받은 데까지 partial(budget).
  const encoder = new TextEncoder();
  const slow = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(event('start', { rank: 1 }) + event('delta', { delta: '{"text":"느린' })));
    }
  });
  const aborted = new AbortController();
  // 서버에서는 소켓이 이벤트 루프를 붙잡는다. 시험에는 소켓이 없으니 잠깐 붙잡아 둔다.
  const hold = setTimeout(() => {}, 5_000);
  try {
    events = sseEvents(await new Response(genericAskStream(slow, { timeoutMs: 30, signal: aborted })).text());
  } finally {
    clearTimeout(hold);
  }
  assert.equal(events.at(-1).data.status, 'partial');
  assert.equal(events.at(-1).data.end_reason, 'timeout');
  assert.equal(events.at(-1).data.timeout_kind, 'budget');
  assert.equal(aborted.signal.aborted, true);
});

test('#2861 지시문: 언어·화면 안내·도구 안내는 B14 도우미와 같은 줄을 쓴다', () => {
  const screen = askInstruction({ screen_context: { screen: 'settings' }, locale: 'en', tools: [{ name: 'a' }, { name: 'b' }, { name: 'a' }] });
  assert.match(screen, /지금은 설정 화면입니다/);
  assert.match(screen, /도구 선언의 이름은 a, b 입니다/);
  assert.match(screen, /열어 드릴까요라고 묻지 말고 반드시 그 도구를 tool_call로 호출하세요/, '#2872 실행 요청은 물음말 대신 도구 호출' );
  assert.match(screen, /text는 영어로 작성하세요\.$/);
  assert.match(askInstruction({ screen_context: { screen: 'nowhere' } }), /text는 질문과 같은 언어로 작성하세요\.$/);
  assert.match(askInstruction({ question: 'x', locale: 'ja' }), /^러브트리 도우미로 사용자의 질문에 답하세요\. item은 .* text는 일본어로 작성하세요\.$/);
  const body = buildGenericAskBody({ user_hash: 'a'.repeat(64), question: 'q', history: [], tools: [{ name: 'a', parameters: { type: 'object', properties: {} } }] },
    { reasoningEffort: 'HIGH', firstContentMs: '99999' });
  assert.equal(body.reasoning_effort, 'high');
  assert.equal(body.first_content_ms, 30_000);
  assert.deepEqual(body.tools, [{ type: 'function', function: { name: 'a', parameters: { type: 'object', properties: {} } } }]);
  assert.equal(body.response_schema, undefined, '스키마를 실으면 창구가 조각을 바로 흘리지 않는다');
});

// #2961: 새 트리 요청을 화면에 없다는 이유로 거절하지 말고 도구를 먼저 제안하라는 지시문(ko·en, 옛 지시·화면 지시 모두).
test('#2961 지시문: 화면에 없다고 거절하지 말고 create_tree 도구를 먼저 제안한다(ko·en, 옛 길·일반 창구)', () => {
  const tools = [{ name: 'create_tree' }];
  for (const [payload, pattern, treePattern] of [
    [{ screen_context: { screen: 'home' }, locale: 'ko', tools }, /화면에 보이지 않는다는 이유로.*거절하지 말고/, /create_tree 도구를 호출하세요/],
    [{ screen_context: { screen: 'home' }, locale: 'en', tools }, /Do not refuse something you can do just because it is not visible on the current screen/, /call the create_tree tool/],
    [{ question: '트리 만들고 싶어', locale: 'ko', tools }, /화면에 없다는 이유로.*거절하지 말고/, /create_tree 도구를 호출하세요/],
    [{ question: 'I want to create a tree', locale: 'en', tools }, /Do not refuse something you can do just because it is not visible on the current screen/, /call the create_tree tool/]
  ]) {
    const text = askInstruction(payload);
    assert.match(text, pattern, JSON.stringify(payload));
    assert.match(text, treePattern, JSON.stringify(payload));
  }
  const koNoTools = askInstruction({ question: '트리 만들고 싶어', locale: 'ko' });
  assert.match(koNoTools, /화면에 없다는 이유로 할 수 있는 일을 거절하지 말고/);
  const enNoTools = askInstruction({ question: 'I want to create a tree', locale: 'en' });
  assert.match(enNoTools, /Do not refuse something you can do just because it is not visible on the current screen/);
});

// #2961: 일반 창구 스트림은 도구 호출을 아는 즉시 tool_selected에 도구 이름을 실어 보낸다.
test('#2961 일반 창구 스트림: tool_call 이벤트 시점에 tool_selected(도구 이름)를 한 번 보낸다', async () => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(encoder.encode(event('start', { rank: 1 }) + event('tool_call', { name: 'create_tree', arguments: {} }) + event('complete', { status: 'ok', tool_call: { name: 'create_tree', arguments: {} } })));
    controller.close();
  } });
  const events = sseEvents(await new Response(genericAskStream(stream, { tools: true, profile: true, progress: true })).text());
  const selected = events.filter(e => e.event === 'progress' && e.data.stage === 'tool_selected');
  assert.equal(selected.length, 1, '도구 선택 알림은 한 번');
  assert.equal(selected[0].data.tool, 'create_tree', '도구 이름을 함께 보낸다');
  assert.ok(events.findIndex(e => e.event === 'progress' && e.data.stage === 'tool_selected') < events.findIndex(e => e.event === 'complete'), '완료 전에 보낸다');
});

// #2977: 첫 글자 전 일반 창구의 start·tool_call 진행 이벤트가 붙잡히지 않고 화면에 먼저 닿는다.
test('#2977 일반 창구 중간 이벤트: 첫 글자 전에도 progress(accepted·model_started·tool_selected)가 먼저 닿는다', async (t) => {
  const ready = gate();
  const encoder = new TextEncoder();
  const calls = [];
  const upstream = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    const body = new ReadableStream({
      async start(controller) {
        controller.enqueue(encoder.encode(event('start', { rank: 1 })));
        controller.enqueue(encoder.encode(event('first_content', { rank: 1, elapsed_ms: 5 })));
        controller.enqueue(encoder.encode(event('tool_call', { name: 'create_tree', arguments: {} })));
        await ready.opened;
        controller.enqueue(encoder.encode(event('delta', { delta: '{"text":"만들까요?","proposals":{},"next_action":null}' })));
        controller.enqueue(encoder.encode(event('complete', { status: 'ok', tools_supported: true, tool_call: { name: 'create_tree', arguments: {} } })));
        controller.close();
      }
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  };
  const fetchImpl = await chain(t, upstream);
  const dog = watchdog([ready]);
  const order = [];
  const wire = buildScreen({ screen: 'tree', cards });
  try {
    const result = await streamAiAssist({
      payload: { question: '트리 만들고 싶어', ...wire, tool_names: ['create_tree'] }, ask: true,
      onProgress: (stage, meta) => {
        order.push('progress:' + stage + (meta?.tool ? ':' + meta.tool : ''));
        if (stage === 'tool_selected' && meta?.tool === 'create_tree') ready.open();
      },
      onText: (fragment) => order.push('text:' + fragment)
    }, fetchImpl);
    assert.equal(result.status, 'ok');
    assert.deepEqual(order, ['progress:accepted', 'progress:model_started', 'progress:tool_selected:create_tree', 'text:만들까요?']);
  } finally {
    dog.stop();
  }
  assert.equal(dog.fired, false, '첫 글자 전에 진행 이벤트가 먼저 닿지 못했다');
  assert.equal(calls.length, 1);
});

// #2895: 대화 스트리밍은 첫 글자 전 5xx·연결 실패·시간 초과만 옛 길로 한 번 되돌린다.
test('#2895 도우미 대화: 첫 글자 전 5xx·시간 초과는 옛 길로 한 번, 4xx·옛 길 없음·첫 글자 뒤 실패는 되돌리지 않는다', async () => {
  const genericEndpoint = GENERIC_URL + '/v1/tasks/generic';
  const oldAnswer = () => new Response(event('delta', { delta: '예전 길 답' }) + event('complete', { status: 'ok', profile_version: ASK_PROFILE_VERSION }),
    { headers: { 'content-type': 'text/event-stream' } });
  const run = async (mode, patch = {}) => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push(String(url));
      if (String(url) === genericEndpoint) {
        if (mode === 'timeout') {
          // ask 타이머는 unref 라서 시험 이벤트 고리가 살아 있게 잠깐 붙잡아 둔다.
          setTimeout(() => {}, 300);
          return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
        }
        if (mode === 'stream-after-text') {
          const encoder = new TextEncoder();
          const body = new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(event('delta', { delta: '{"text":"부분 답"}' })));
              controller.close();
            }
          });
          return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
        }
        if (mode === 'stream-before-text') {
          const encoder = new TextEncoder();
          const body = new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(event('start', { rank: 1 })));
              controller.close();
            }
          });
          return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
        }
        return new Response(JSON.stringify({ error: { code: 'test' } }), { status: Number(mode), headers: { 'content-type': 'application/json' } });
      }
      return oldAnswer();
    };
    const { response, text } = await callHandler(fetchImpl, { question: '안녕' }, { screenContextEnabled: false, askTimeoutMs: 30, ...patch });
    return { response, text, calls };
  };
  for (const [mode, fallsBack] of [['500', true], ['502', true], ['timeout', true], ['stream-before-text', true], ['400', false], ['422', false]]) {
    const { response, text, calls } = await run(mode);
    assert.equal(calls.filter((url) => url === genericEndpoint).length, 1, mode + ': 일반 창구 한 번');
    assert.equal(calls.filter((url) => url === B14_URL).length, fallsBack ? 1 : 0, mode + ': 되돌림 여부');
    if (fallsBack) {
      assert.equal(response.status, 200, mode);
      assert.match(text, /예전 길 답/, mode);
    } else {
      assert.equal(response.status, mode === '400' ? 400 : 502, mode);
    }
  }
  // 첫 글자가 나간 뒤에는 옛 길로 되돌리지 않고 받은 데까지 partial로 닫는다.
  const afterText = await run('stream-after-text');
  assert.equal(afterText.calls.filter((url) => url === B14_URL).length, 0, '첫 글자 뒤 실패는 되돌리지 않는다');
  assert.equal(afterText.calls.length, 1);
  assert.equal(afterText.response.status, 200);
  assert.match(afterText.text, /부분 답/);
  // 옛 길 설정이 없으면 일반 창구 실패를 그대로 돌려준다.
  const noOld = await run('502', { assistUrl: '', assistKey: '' });
  assert.equal(noOld.calls.length, 1, '옛 길 설정이 없으면 일반 창구만 부른다');
  assert.equal(noOld.response.status, 502);
});

// #2983: JSON 길(정리·제안)이 창구의 진행 이벤트를 버리고 내용만 모으게 바뀌어도,
// 대화(ask)는 진행 이벤트가 섞인 스트림에서 진행 단계를 그대로 먼저 보낸다.
test('#2983 진행 이벤트가 섞인 스트림에서 도우미 대화는 진행 단계(accepted·model_started·tool_selected)를 그대로 보낸다', async (t) => {
  const encoder = new TextEncoder();
  const calls = [];
  const upstream = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    const body = new ReadableStream({ start(controller) {
      controller.enqueue(encoder.encode(event('start', { rank: 1 })));
      controller.enqueue(encoder.encode(event('first_content', { rank: 1, elapsed_ms: 5 })));
      controller.enqueue(encoder.encode(event('tool_call', { name: 'create_tree', arguments: {} })));
      controller.enqueue(encoder.encode(event('delta', { delta: '{"text":"좋아요.","proposals":{},"next_action":null}' })));
      controller.enqueue(encoder.encode(event('complete', { status: 'ok', tool_call: { name: 'create_tree', arguments: {} } })));
      controller.close();
    } });
    return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  };
  const fetchImpl = await chain(t, upstream);
  const wire = buildScreen({ screen: 'tree', cards });
  const stages = [];
  const result = await streamAiAssist({
    payload: { question: '트리 만들어 줄래?', ...wire, tool_names: ['create_tree'] }, ask: true,
    onProgress: (stage, meta) => stages.push(stage + (meta?.tool ? ':' + meta.tool : ''))
  }, fetchImpl);
  assert.equal(result.status, 'ok');
  assert.equal(result.text, '좋아요.');
  assert.deepEqual(stages, ['accepted', 'model_started', 'tool_selected:create_tree']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.stream, true, '대화 요청은 지금처럼 stream:true 로 보낸다');
});

// #2989: 자유 입력의 정리·태그 요청은 tree_tidy 도구 설명과 지시문(ko·en, 일반 창구·옛 길)으로 잇는다.
test('#2989 지시문·도구 설명: 정리·태그 요청은 tree_tidy 도구를 바로 부르게 한다(ko·en, 일반 창구·옛 길)', () => {
  const declared = toolsFor({ screen: 'tree', items: [] }, { owned: true, writable: true });
  const tidy = declared.find(tool => tool.name === 'tree_tidy');
  assert.ok(tidy, 'tree 화면에서 tree_tidy 도구가 선언된다');
  assert.match(tidy.description, /태그 없는 순간/);
  assert.deepEqual(tidy.parameters, { type: 'object', properties: {}, required: [], additionalProperties: false });
  assert.equal(toolsFor({ screen: 'tree', items: [] }, { owned: true, writable: false }).some(tool => tool.name === 'tree_tidy'), false, '읽기 전용에는 선언하지 않는다');
  const tools = [{ name: 'tree_tidy' }];
  const ko = askInstruction({ screen_context: { screen: 'tree' }, locale: 'ko', tools });
  assert.match(ko, /"이 트리 정리해 줘".*tree_tidy 도구를 바로 호출하세요/);
  assert.match(ko, /약속 문장만 남기지 말고/);
  const en = askInstruction({ screen_context: { screen: 'tree' }, locale: 'en', tools });
  assert.match(en, /tidy this tree/);
  assert.match(en, /call the tree_tidy tool right away/);
  assert.match(en, /instead of writing only a promise/);
  const oldKo = askInstruction({ question: '이 트리 정리해 줘', locale: 'ko', tools });
  assert.match(oldKo, /tree_tidy 도구를 바로 호출하세요/);
  assert.match(oldKo, /약속 문장만 남기지 말고/);
  const oldEn = askInstruction({ question: 'tidy this tree', locale: 'en', tools });
  assert.match(oldEn, /call the tree_tidy tool right away/);
  assert.match(oldEn, /instead of replying with only a promise/);
  assert.match(askInstruction({ screen_context: { screen: 'tree' }, locale: 'ko' }), /약속 문장만 남기지 말고/);
  assert.match(askInstruction({ question: 'hello', locale: 'en' }), /instead of replying with only a promise/);
});

test('#2989 일반 창구: tree_tidy 도구 선언이 요청에 실리고 지시문에 정리 규칙이 들어간다', async () => {
  const calls = [];
  const wire = buildScreen({ screen: 'tree', cards });
  const body = { question: '이 트리 정리해 줘', ...wire, tool_names: ['tree_tidy'] };
  const { response } = await callHandler(genericWindow({ pieces: ['{"text":"정리해 드릴게요.","proposals":{},"next_action":null}'], calls }), body);
  assert.equal(response.status, 200);
  const declared = calls[0].body.tools.find(tool => tool.function.name === 'tree_tidy');
  assert.ok(declared, 'tree_tidy 도구가 선언된다');
  assert.match(declared.function.description, /태그 없는 순간/);
  assert.deepEqual(declared.function.parameters, { type: 'object', properties: {}, required: [], additionalProperties: false });
  assert.match(calls[0].body.system, /tree_tidy 도구를 바로 호출하세요/);
});

// #2989: 트리 화면 문맥과 도구 선언을 함께 보내도 창구 상한(32개) 안이라 ask 요청이 400으로 거절되지 않는다.
test('#2989 트리·지도 화면: 도구 선언이 32개 이하라 문맥을 붙인 ask가 400이 아니다', async () => {
  const tree = {
    id: 'tree-source', title: '달빛 트리',
    moments: Array.from({ length: 8 }, (_, i) => ({
      id: 'm' + i, title: '무대 ' + (i + 1), emotion: '설렘',
      keywords: i < 3 ? ['가수:BLACKPINK', '노래:Dynamite'] : []
    }))
  };
  const treeCards = [
    { type: 'tree', treeId: tree.id, title: tree.title, count: tree.moments.length },
    ...tree.moments.map((m, i) => ({ type: 'moment', treeId: tree.id, momentId: m.id, title: m.title, selected: i === 0, tags: m.keywords }))
  ];
  const wire = buildScreen({ screen: 'tree', cards: treeCards }, new Map([[tree.id, shareId]]));
  assert.equal(wire.screen_context.screen, 'tree');
  assert.ok(wire.screen_context.items.some(item => item.tags.includes('가수:BLACKPINK')));
  const declared = toolsFor(wire.screen_context, { owned: true, writable: true });
  assert.ok(declared.length > 0 && declared.length <= 32, '선언은 창구 상한 32개 이하: ' + declared.length);
  assert.deepEqual(declared.map(tool => tool.name).slice(0, 2), ['edit_moment', 'move_moment']);
  assert.ok(declared.some(tool => tool.name === 'tree_tidy'), '정리 도구가 남아 있다');
  assert.ok(declared.some(tool => tool.name === 'create_tree'), '새 트리 도구가 남아 있다');
  assert.ok(toolsFor({ screen: 'map', items: [] }, { owned: true, writable: true }).length <= 32, '지도 화면도 32개 이하');
  const toolNames = declared.map(tool => tool.name);

  for (const question of ['tidy this tree', 'make a new tree']) {
    const calls = [];
    const stream = genericWindow({ pieces: ['{"text":"알겠어요.","proposals":{},"next_action":null}'], calls });
    const upstream = async (url, init) => {
      const sent = JSON.parse(init.body);
      // 실제 창구 계약과 같은 검사: 도구 선언이 32개를 넘으면 400.
      if (Array.isArray(sent.tools) && sent.tools.length > 32) {
        return Response.json({ error: { code: 'generic_request_invalid', details: [{ field: 'tools', reason: 'too_many' }] } }, { status: 400 });
      }
      return stream(url, init);
    };
    const { response, text } = await callHandler(upstream, { question, ...wire, tool_names: toolNames }, { readPublicTree: async () => ({ tree }) });
    assert.equal(response.status, 200, question + ': ' + text);
    assert.equal(calls.length, 1);
    const sentTools = calls[0].body.tools || [];
    assert.ok(sentTools.length > 0 && sentTools.length <= 32, question + ': 창구로 간 도구 ' + sentTools.length);
    assert.ok(sentTools.some(tool => tool.function.name === 'tree_tidy'));
    assert.ok(sentTools.some(tool => tool.function.name === 'create_tree'));
    const context = JSON.parse(calls[0].body.messages[0].content);
    assert.equal(context.screen_context.screen, 'tree');
  }
});
