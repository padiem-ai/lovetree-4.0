// #2861: 도우미 부분 답(delta)은 러브트리 구간(서버 중계 → Node HTTP → Pages 프록시 → 화면 읽기)에서 모이지 않아야 한다.
// 가짜 일반 창구는 첫 조각을 보낸 뒤, 화면이 그 조각을 받았다는 신호가 올 때까지 다음 조각을 보내지 않는다.
// 어느 구간이든 조각을 모았다가 끝에 한 번에 넘기면 신호가 오지 않아 감시 시간이 지나고 시험이 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const { createAiAssistHandler, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
const { createNodeHandler } = await import('../server/http.js');
const { createProxy } = await import('../functions/_lib/proxy.js');
const { streamAiAssist } = await import('../public/v41/ai-assist.mjs');
const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');

const productId = 'lovetree-4-0';
const shareId = 'public-test-000000000001';
const cards = ['하나', '둘'].map((title, i) => ({ type: 'moment', title, shareId, momentId: 'source' + i, selected: i === 1 }));
const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const WATCHDOG_MS = 5_000;

function gate() {
  let open;
  const opened = new Promise(resolve => { open = resolve; });
  return { opened, open };
}

// 가짜 창구: 진행 알림 → 첫 조각 → (gates[0]) → 둘째 조각 → (gates[1]) → 완료.
function gatedUpstream(gates, sent) {
  const encoder = new TextEncoder();
  return async (_, init) => {
    sent.push(JSON.parse(init.body));
    const body = new ReadableStream({
      async start(controller) {
        // #2880: 일반 창구 스트림 — start·first_content 뒤에 답 JSON 조각이 delta 로 온다.
        controller.enqueue(encoder.encode(event('start', { rank: 1 })));
        controller.enqueue(encoder.encode(event('first_content', { rank: 1, elapsed_ms: 5 })));
        controller.enqueue(encoder.encode(event('delta', { delta: '{"text":"첫 조각 ' })));
        await gates[0].opened;
        controller.enqueue(encoder.encode(event('delta', { delta: '둘째 조각","proposals":{},"next_action":null}' })));
        await gates[1].opened;
        controller.enqueue(encoder.encode(event('complete', {
          status: 'ok', profile_version: 'lovetree.assist.v1', tools_supported: true, tool_call: null
        })));
        controller.close();
      }
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  };
}

// 실제 소켓 위의 Node 서버와 Pages 프록시를 잇는다. 화면 쪽 fetch는 프록시를 부른다.
async function chain(t, upstream) {
  const handler = createAiAssistHandler({
    enabled: true, productId, screenContextEnabled: true, toolExecutionEnabled: true,
    askGenericUrl: 'https://generic.test', askGenericKey: 'fixture', authenticate: async () => ({ productId, subjectId: 'fixture' }),
    readPublicTree: async () => ({ tree: { moments: cards.map(m => ({ id: m.momentId, title: m.title })) } }),
    fetchImpl: upstream
  });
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

test('#2861 화면 질문(도구 선언·확인값 붙이기 포함): 창구가 다음 조각을 보내기 전에 화면이 앞 조각을 받는다', async (t) => {
  const gates = [gate(), gate()];
  const sent = [];
  const fetchImpl = await chain(t, gatedUpstream(gates, sent));
  const dog = watchdog(gates);
  const order = [];
  const wire = buildScreen({ screen: 'tree', cards });
  const payload = { question: '여기서 뭘 할 수 있어?', ...wire, tool_names: ['edit_moment'] };
  const result = await streamAiAssist({
    payload, ask: true,
    onProgress: stage => order.push('progress:' + stage),
    onText: (fragment) => {
      order.push('text:' + fragment);
      // 화면이 조각을 받은 뒤에야 창구가 다음 조각을 보낸다.
      if (fragment === '첫 조각 ') gates[0].open();
      if (fragment === '둘째 조각') gates[1].open();
    }
  }, fetchImpl);
  dog.stop();
  assert.equal(dog.fired, false, '조각이 중간에 모여 화면이 창구 완료 전에 첫 조각을 받지 못했다');
  assert.equal(sent.length, 1);
  assert.match(sent[0].system, /도구 선언의 이름은 edit_moment/, '화면 문맥·도구 지시문을 거쳤다');
  assert.ok(Array.isArray(sent[0].tools) && sent[0].tools.length > 0, '도구 선언 경로를 거쳤다');
  assert.deepEqual(order, ['progress:accepted', 'progress:model_started', 'text:첫 조각 ', 'text:둘째 조각']);
  assert.equal(result.status, 'ok');
  assert.equal(result.text, '첫 조각 둘째 조각');
  assert.match(result.historyProof || '', /^[a-f0-9]{64}$/, '정상 완료 뒤 확인값은 끝에 한 번 붙는다');
});

test('#2861 도우미 말풍선: 창구가 끝나기 전에 받은 조각까지 대기 말풍선에 보인다', async (t) => {
  const gates = [gate(), gate()];
  const sent = [];
  const fetchImpl = await chain(t, gatedUpstream(gates, sent));
  const dog = watchdog(gates);
  const store = createAssistStore({ subject: 'fixture' });
  const ctx = { subject: 'fixture', revision: 2, treeId: 't1', owned: true, writable: true };
  const engine = createAssistEngine({ getContext: () => ctx, store, t: id => id, fetchImpl, now: () => 1000 });
  const seen = [];
  // 대기 말풍선 글을 지켜보다가 앞 조각이 보이면 창구가 다음 조각을 보낸다.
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
});
