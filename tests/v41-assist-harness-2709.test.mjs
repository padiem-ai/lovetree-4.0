// #2709 2단계: 도우미 자유 질문의 도구 호출·부분 답 계약과 진행 알림 수신.
import test from 'node:test';
import assert from 'node:assert/strict';

const { streamAiAssist } = await import('../public/v41/ai-assist.mjs');
const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');

const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const askStream = (text, complete) => event('delta', { delta: text }) + event('complete', complete);
const toolsHeaders = { 'x-lt-assist-tools': '1' };

function engineFixture(fetchImpl, ctxExtra = {}) {
  const ctx = { subject: 'fixture', revision: 2, treeId: 't1', owned: true, writable: true, ...ctxExtra };
  const store = createAssistStore({ subject: ctx.subject });
  const engine = createAssistEngine({ getContext: () => ctx, store, t: id => id, fetchImpl, now: () => 1000 });
  return { ctx, store, engine };
}

test('#2709 진행 알림: 실제 단계만 한 번씩 전하고 깨진 알림·중복·종료 뒤 알림은 버린다', async () => {
  const seen = [];
  const stream = [
    event('progress', { stage: 'accepted' }),
    'event: progress\ndata: {broken}\n\n',
    event('progress', { stage: 'unknown_stage' }),
    event('progress', { stage: 'accepted' }),
    event('progress', { stage: 'model_started' }),
    event('progress', { stage: 'rank_fallback' }),
    event('progress', { stage: 'model_started' }),
    event('progress', { stage: 'tool_selected' }),
    event('delta', { delta: '답' }),
    event('progress', { stage: 'accepted' }),
    event('complete', { status: 'ok' }),
    event('progress', { stage: 'model_started' })
  ].join('');
  const result = await streamAiAssist({ payload: { tool_names: ['edit_moment'] }, ask: true, onProgress: stage => seen.push(stage) },
    async () => new Response(stream, { headers: { 'content-type': 'text/event-stream' } }));
  assert.deepEqual(seen, ['accepted', 'model_started', 'rank_fallback', 'model_started', 'tool_selected']);
  assert.equal(result.status, 'ok');
  assert.equal(result.text, '답');
});

test('#2709 도구 호출 왕복: 서버가 선언을 다시 만들고 완료의 tool_call·tools_supported를 돌려준다', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH, ASSIST_STATUS_PATH } = await import('../server/ai-assist.js');
  const { fetchAiAssistStatus } = await import('../public/v41/ai-assist.mjs');
  const { createProxy } = await import('../functions/_lib/proxy.js');
  const productId = 'lovetree-4-0';
  const shareId = 'public-test-000000000001';
  const cards = ['하나', '둘'].map((title, i) => ({ type: 'moment', title, shareId, momentId: 'source' + i, selected: i === 1 }));
  const wire = buildScreen({ screen: 'tree', cards });
  const payload = { question: '고쳐 줘', ...wire, tool_names: ['edit_moment'], tools: [{ name: '외부 선언' }] };
  let sent;
  const handler = createAiAssistHandler({
    enabled: true, productId, screenContextEnabled: true, toolExecutionEnabled: true,
    assistUrl: 'fixture', assistKey: 'fixture', authenticate: async () => ({ productId, subjectId: 'fixture' }),
    readPublicTree: async () => ({ tree: { moments: cards.map(m => ({ id: m.momentId, title: m.title })) } }),
    fetchImpl: async (_, init) => {
      sent = JSON.parse(init.body);
      return new Response(askStream('제안이에요.', {
        status: 'ok', profile_version: 'lovetree.assist.v1', tools_supported: true,
        tool_call: { name: 'edit_moment', arguments: { target: 'selected' } },
        next_action: { mode: 'find', scope: 'tree' }
      }), { headers: { 'content-type': 'text/event-stream' } });
    }
  });
  const state = await fetchAiAssistStatus(async () => Response.json((await handler({ path: ASSIST_STATUS_PATH })).body));
  const proxy = createProxy({ fetcher: async (_, init) => {
    const res = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: await new Response(init.body).text() });
    assert.equal(res.status, 200);
    return new Response(res.stream, { headers: res.headers });
  } });
  const answer = await streamAiAssist({ payload, ask: true }, (url, init) => proxy({
    request: new Request(new URL(url, 'https://client.test'), init), env: { LOVETREE_API_ORIGIN: 'https://upstream.test' }
  }));
  assert.equal(state.toolExecutionEnabled, true);
  assert.equal(sent.profile, 'lovetree.assist');
  assert.deepEqual(sent.tools.map(tool => tool.name), ['edit_moment']);
  assert.doesNotMatch(JSON.stringify(sent), /source0|source1|public-test|외부 선언|tool_names/);
  assert.deepEqual(answer.toolCall, { name: 'edit_moment', arguments: { target: 'selected' } });
  assert.equal(answer.toolsSupported, true);
  assert.equal(answer.nextAction, null, '새 도구 완료에서는 옛 next_action을 쓰지 않는다');
  assert.equal(answer.text, '제안이에요.');
});

test('#2709 tools_supported=false: 글은 남기고 카드·스텁 안내·옛 next_action은 만들지 않는다', async () => {
  const complete = {
    status: 'ok', profile_version: 'lovetree.assist.v1', tools_supported: false, tool_call: null,
    next_action: { mode: 'find', scope: 'tree' }
  };
  const streamed = await streamAiAssist({ payload: { tool_names: ['edit_moment'] }, ask: true },
    async () => new Response(askStream('글로만 안내할게요.', complete), { headers: toolsHeaders }));
  assert.equal(streamed.status, 'ok');
  assert.equal(streamed.text, '글로만 안내할게요.');
  assert.equal(streamed.toolCall, null);
  assert.equal(streamed.toolsSupported, false);
  assert.equal(streamed.nextAction, null);
  assert.equal(streamed.invalidTool, false);

  const { store, engine } = engineFixture(
    async () => new Response(askStream('글로만 안내할게요.', complete), { headers: toolsHeaders }),
    { screenContextEnabled: true, toolExecutionEnabled: true, readScreen: () => ({ screen: 'tree', cards: [] }),
      publicShares: async () => new Map(), toolHost: { member: {} }, confirmTools: async () => true }
  );
  assert.equal((await engine.ask('고쳐 줘')).status, 'ok');
  assert.equal(engine.proposal(), null);
  assert.deepEqual(store.list().map(m => [m.kind, m.state || '', m.text || '']), [
    ['text', '', '고쳐 줘'],
    ['text', '', '글로만 안내할게요.']
  ]);
  assert.equal(store.list().some(m => /stale/.test(String(m.text || ''))), false, '미지원은 잘못된 호출이 아니다');
});

test('#2709 partial·end_reason: 받은 글을 남기고 제안·이력을 버리며 다시 보내기를 붙인다', async () => {
  const complete = {
    status: 'partial', end_reason: 'timeout', timeout_kind: 'first_content',
    profile_version: 'lovetree.assist.v1', tools_supported: true,
    tool_call: { name: 'edit_moment', arguments: { target: 'selected' } },
    next_action: { mode: 'find', scope: 'tree' }
  };
  const streamed = await streamAiAssist({ payload: { tool_names: ['edit_moment'] }, ask: true },
    async () => new Response(askStream('받은 데까지예요.', complete), { headers: toolsHeaders }));
  assert.equal(streamed.status, 'partial');
  assert.equal(streamed.endReason, 'timeout');
  assert.equal(streamed.timeoutKind, 'first_content');
  assert.equal(streamed.toolCall, null);
  assert.equal(streamed.nextAction, null);

  const calls = [];
  const { store, engine } = engineFixture(async (_, init) => {
    calls.push(JSON.parse(init.body));
    return new Response(askStream('받은 데까지예요.', complete), { headers: toolsHeaders });
  });
  const result = await engine.ask('고쳐 줘');
  assert.equal(result.status, 'partial');
  assert.equal(result.partial, true);
  assert.equal(result.endReason, 'timeout');
  assert.equal(engine.proposal(), null);
  const last = store.list().at(-1);
  assert.deepEqual([last.kind, last.state, last.text, last.doneSec, last.retryQuestion, last.endReason, last.timeoutKind],
    ['text', 'partial', '받은 데까지예요.', 0, '고쳐 줘', 'timeout', 'first_content']);
  assert.equal(store.list().some(m => m.kind === 'next-action'), false);
  assert.equal(store.list().some(m => m.role === 'user'), false, '부분 답은 성공 문답으로 남기지 않는다');
  await engine.ask('다음 질문');
  assert.deepEqual(calls.at(-1).history, [], '부분 답은 다음 질문의 이력에 넣지 않는다');
});

test('#2709 옛 응답 호환: tool_call 필드 없는 응답과 next_action만 있는 응답을 그대로 읽는다', async () => {
  const oldNext = { mode: 'tree_tidy', scope: 'collected' };
  const legacy = await streamAiAssist({ payload: { tool_names: ['edit_moment'] }, ask: true },
    async () => new Response(askStream('예전 답이에요.', { status: 'ok', next_action: oldNext }), { headers: toolsHeaders }));
  assert.equal(legacy.status, 'ok');
  assert.equal(legacy.text, '예전 답이에요.');
  assert.equal(legacy.toolCall ?? null, null);
  assert.deepEqual(legacy.nextAction, oldNext);

  const noHeader = await streamAiAssist({ payload: {}, ask: true },
    async () => new Response(askStream('옛 답이에요.', { status: 'ok', next_action: oldNext })));
  assert.equal(noHeader.text, '옛 답이에요.');
  assert.deepEqual(noHeader.nextAction, oldNext);

  const invalidPartial = await streamAiAssist({ payload: {}, ask: true },
    async () => new Response(askStream('일부', { status: 'partial', next_action: oldNext })));
  assert.equal(invalidPartial.status, 'partial');
  assert.equal(invalidPartial.nextAction, null, '부분 답의 옛 제안은 실행하지 않는다');
});

test('#2709 ask 답 언어: 클라이언트가 화면 언어를 싣고 서버는 ko|en만 넘긴다', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH, assistAskLocale } = await import('../server/ai-assist.js');
  assert.equal(assistAskLocale('ko'), 'ko');
  assert.equal(assistAskLocale('en'), 'en');
  assert.equal(assistAskLocale(' EN '), 'en');
  assert.equal(assistAskLocale('ja'), '');
  assert.equal(assistAskLocale(''), '');
  assert.equal(assistAskLocale(undefined), '');
  const sent = [];
  const handler = createAiAssistHandler({
    enabled: true, productId: 'lovetree-4-0',
    assistUrl: 'fixture', assistKey: 'fixture',
    authenticate: async () => ({ productId: 'lovetree-4-0', subjectId: 'locale-visitor' }),
    fetchImpl: async (_, init) => {
      sent.push(JSON.parse(init.body));
      return new Response('event: complete\ndata: {"status":"ok"}\n\n');
    }
  });
  const ask = async (body) => {
    const res = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: JSON.stringify(body) });
    assert.equal(res.status, 200);
    await new Response(res.stream).text();
    return sent.at(-1);
  };
  assert.equal((await ask({ question: '이 화면 뭐야?', locale: 'ko' })).locale, 'ko');
  assert.equal((await ask({ question: '이 화면 뭐야?', locale: 'en' })).locale, 'en');
  const missing = await ask({ question: 'What is on this screen?', locale: 'fr' });
  assert.equal('locale' in missing, false, 'ko|en이 아니면 보내지 않고 창구가 질문 언어로 답한다');
  const absent = await ask({ question: 'What is on this screen?' });
  assert.equal('locale' in absent, false, '화면 언어 값이 없으면 비워 둔다');
});

test('#2709 ask 화면 언어: 클라이언트 ask 요청이 현재 화면 언어를 싣는다', async () => {
  const { askConversation } = await import('../public/v41/assist/ask-conversation.mjs');
  const { setLang } = await import('../public/v41/i18n/index.mjs');
  const ctx = { screenContextEnabled: true, readScreen: () => ({ screen: 'shelf', cards: [] }), publicShares: async () => new Map() };
  try {
    setLang('en', false);
    const wireEn = await askConversation(() => ctx).start(ctx, null, 'Which tree?').request();
    assert.equal(wireEn.locale, 'en');
    setLang('ko', false);
    const wireKo = await askConversation(() => ctx).start(ctx, null, '어떤 나무?').request();
    assert.equal(wireKo.locale, 'ko');
  } finally { setLang('ko', false); }
});

test('보안 점검 2026-12-18: 도우미 대화(캡처)도 한 계정 분당 한도를 함께 쓴다', async () => {
  const { createAiAssistHandler, ASSIST_PATH, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
  const { createRateLimiter } = await import('../server/rate-limit.js');
  const productId = 'lovetree-4-0';
  const limiter = createRateLimiter({ now: () => 1000 });
  let upstream = 0;
  const handler = createAiAssistHandler({
    enabled: true, productId, assistUrl: 'fixture', assistKey: 'fixture',
    authenticate: async () => ({ productId, subjectId: 'chat-limit' }),
    userHashSecret: 'x'.repeat(32), rateLimiter: limiter,
    fetchImpl: async () => { upstream += 1; return new Response(event('complete', { status: 'ok' }), { headers: { 'content-type': 'text/event-stream' } }); }
  });
  const post = (path) => handler({ path, method: 'POST', body: JSON.stringify({ video: { channel: 'ch', id: 'dQw4w9WgXcQ' }, messages: [{ role: 'user', content: '안녕' }], question: '질문' }) });
  const statuses = [];
  for (let i = 0; i < 11; i += 1) statuses.push((await post(ASSIST_PATH)).status);
  assert.deepEqual([statuses.filter(s => s === 200).length, statuses.filter(s => s === 429).length, upstream], [10, 1, 10], '대화 11번째는 429이고 창구를 부르지 않는다');
  assert.equal((await post(ASSIST_ASK_PATH)).status, 429, '질문도 같은 한 계정 한도를 함께 쓴다');
});

// 보안 점검 2026-12-18: 도우미 상태 읽기(GET /api/ai-assist/status)도 계정별 분당 한도를 건다.
test('보안 점검 2026-12-18: 도우미 상태 읽기에 계정별 한도를 걸고 다른 계정과 섞지 않는다', async () => {
  const { createAiAssistHandler, ASSIST_STATUS_PATH } = await import('../server/ai-assist.js');
  const { createRateLimiter, REQUEST_RATE_LIMITS } = await import('../server/rate-limit.js');
  const { ApiError } = await import('../server/errors.js');
  const productId = 'lovetree-4-0';
  const limit = REQUEST_RATE_LIMITS.aiAssistStatus.account[0].limit;
  const handler = createAiAssistHandler({
    enabled: true, productId, assistUrl: 'fixture', assistKey: 'fixture',
    rateLimiter: createRateLimiter({now: () => 1000}),
    authenticate: async request => {
      const subjectId = request.headers?.account;
      if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
      return {productId, subjectId};
    }
  });
  const status = (account) => handler({path: ASSIST_STATUS_PATH, method: 'GET', headers: {account}});
  for (let i = 0; i < limit; i += 1) {
    const res = await status('status-member');
    assert.equal(res.status, 200, `status ${i}`);
  }
  const blocked = await status('status-member');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) >= 1);
  assert.equal((await status('status-other')).status, 200, '다른 계정은 섞이지 않는다');
});
