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
    askGenericUrl: 'https://generic.test', askGenericKey: 'fixture', authenticate: async () => ({ productId, subjectId: 'fixture' }),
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
  // #2880: 일반 창구 대화 본문은 system·messages·tools 로 나뉜다(옛 최상위 profile·tools[].name 자리는 없다).
  assert.match(sent.system, /도구 선언의 이름은 edit_moment/);
  assert.deepEqual(sent.tools.map(tool => tool.function.name), ['edit_moment']);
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

test('#2709 ask 답 언어: 클라이언트가 화면 언어를 싣고 서버는 ko|en|ja만 넘긴다', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH, assistAskLocale } = await import('../server/ai-assist.js');
  assert.equal(assistAskLocale('ko'), 'ko');
  assert.equal(assistAskLocale('en'), 'en');
  assert.equal(assistAskLocale(' EN '), 'en');
  assert.equal(assistAskLocale('ja'), 'ja');
  assert.equal(assistAskLocale(' JA '), 'ja');
  assert.equal(assistAskLocale(''), '');
  assert.equal(assistAskLocale(undefined), '');
  const sent = [];
  const handler = createAiAssistHandler({
    enabled: true, productId: 'lovetree-4-0',
    askGenericUrl: 'https://generic.test', askGenericKey: 'fixture',
    authenticate: async () => ({ productId: 'lovetree-4-0', subjectId: 'locale-visitor' }),
    fetchImpl: async (_, init) => {
      sent.push(JSON.parse(init.body));
      return new Response('event: complete\ndata: {"status":"ok"}\n\n', { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
    }
  });
  // #2880: 일반 창구 대화에서는 질문·화면 언어가 창구 본문(messages[0].content) 안에 실린다.
  const ask = async (body) => {
    const res = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: JSON.stringify(body) });
    assert.equal(res.status, 200);
    await new Response(res.stream).text();
    return JSON.parse(sent.at(-1).messages[0].content);
  };
  assert.equal((await ask({ question: '이 화면 뭐야?', locale: 'ko' })).locale, 'ko');
  assert.equal((await ask({ question: '이 화면 뭐야?', locale: 'en' })).locale, 'en');
  assert.equal((await ask({ question: 'この画面は？', locale: 'ja' })).locale, 'ja');
  const missing = await ask({ question: 'What is on this screen?', locale: 'fr' });
  assert.equal('locale' in missing, false, 'ko|en|ja가 아니면 보내지 않고 창구가 질문 언어로 답한다');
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

test('보안 점검 2026-12-18: 도우미 대화(질문)는 한 계정 분당 한도를 쓴다(#2880: 옛 /api/ai-assist 길은 걷어 냄)', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
  const { createRateLimiter } = await import('../server/rate-limit.js');
  const productId = 'lovetree-4-0';
  const limiter = createRateLimiter({ now: () => 1000 });
  let upstream = 0;
  const handler = createAiAssistHandler({
    enabled: true, productId, askGenericUrl: 'https://generic.test', askGenericKey: 'fixture',
    authenticate: async () => ({ productId, subjectId: 'chat-limit' }),
    userHashSecret: 'x'.repeat(32), rateLimiter: limiter,
    fetchImpl: async () => { upstream += 1; return new Response(event('complete', { status: 'ok' }), { headers: { 'content-type': 'text/event-stream' } }); }
  });
  const post = () => handler({ path: ASSIST_ASK_PATH, method: 'POST', body: JSON.stringify({ question: '질문' }) });
  const statuses = [];
  for (let i = 0; i < 11; i += 1) statuses.push((await post()).status);
  assert.deepEqual([statuses.filter(s => s === 200).length, statuses.filter(s => s === 429).length, upstream], [10, 1, 10], '질문 11번째는 429이고 창구를 부르지 않는다');
});

// 보안 점검 2026-12-18: 도우미 상태 읽기(GET /api/ai-assist/status)도 계정별 분당 한도를 건다.
test('보안 점검 2026-12-18: 도우미 상태 읽기에 계정별 한도를 걸고 다른 계정과 섞지 않는다', async () => {
  const { createAiAssistHandler, ASSIST_STATUS_PATH } = await import('../server/ai-assist.js');
  const { createRateLimiter, REQUEST_RATE_LIMITS } = await import('../server/rate-limit.js');
  const { ApiError } = await import('../server/errors.js');
  const productId = 'lovetree-4-0';
  const limit = REQUEST_RATE_LIMITS.aiAssistStatus.account[0].limit;
  const handler = createAiAssistHandler({
    enabled: true, productId, askGenericUrl: 'https://generic.test', askGenericKey: 'fixture',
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

const solveFixture = async () => {
  const { createFeatureRegistry, createFindFeature, createMoreVideosFeature } = await import('../public/v41/assist/assist-features.mjs');
  const ko = (await import('../public/v41/i18n/ko.mjs')).default;
  const t = (key, vars = {}) => String(ko[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => vars[name]);
  const trees = [{
    id: 't1', title: '내 트리', moments: [
      { id: 'm1', title: '첫 무대', keywords: ['가수:에이'] },
      { id: 'm2', title: '둘째 무대', keywords: [] },
      { id: 'm3', title: '셋째 무대', keywords: ['노래:비'] }
    ]
  }];
  const fakeContext = (over = {}) => {
    const ctx = {
      current: 'track61-tree.html', owned: true, writable: true, treeId: 't1', treeTitle: '내 트리',
      treeOf: (id) => trees.find((tree) => tree.id === id) || null,
      momentOf: (treeId, id) => trees.find((tree) => tree.id === treeId)?.moments.find((m) => m.id === id) || null,
      ...over
    };
    return { ctx };
  };
  return { createFeatureRegistry, createFindFeature, createMoreVideosFeature, ko, t, fakeContext };
};

test('#2905 추가할 만한 영상 결과 없음: 말로 찾기 단추를 남기고, 말로 찾기가 꺼져 있으면 단추를 만들지 않는다', async () => {
  const { createFeatureRegistry, createFindFeature, createMoreVideosFeature, ko, t, fakeContext } = await solveFixture();
  const { ctx } = fakeContext({ findEnabled: true });
  const run = async (findEnabled, request) => {
    const feature = { ...createMoreVideosFeature({ t }), request };
    const store = createAssistStore({});
    const engine = createAssistEngine({
      store, t,
      registry: createFeatureRegistry([feature, createFindFeature({ t })]),
      a2ui: { process() {}, has: () => false, remove() {} },
      getContext: () => ({ ...ctx, findEnabled })
    });
    assert.equal(await engine.run('more_videos'), true);
    return store.list();
  };
  const nothing = async () => ({ status: 'nothing', data: { status: 'nothing', candidates: [], findEnabled: true } });
  const noticeText = list => list.filter(m => m.role === 'assistant' && m.kind === 'text').at(-1)?.text;
  const on = await run(true, nothing);
  assert.equal(noticeText(on), ko['assist.nothing.more']);
  const next = on.find(m => m.kind === 'next-action');
  assert.deepEqual(next?.nextAction, { mode: 'find', scope: 'tree' }, '말로 찾기로 이어지는 다음 단추');
  assert.equal(next?.labelKey, 'assist.more.findCta');
  assert.equal(ko['assist.more.findCta'], '말로 찾아볼까요?');
  const off = await run(false, nothing);
  assert.equal(off.some(m => m.kind === 'next-action'), false, '말로 찾기가 꺼져 있으면 단추를 만들지 않는다');
  const okEmpty = await run(false, async () => ({ status: 'ok', data: { status: 'ok', candidates: [], findEnabled: true } }));
  assert.equal(noticeText(okEmpty), ko['assist.nothing.more'], '후보 0개인 ok 답도 AI 오류가 아니라 빈 추천 안내로 끝난다');
});

test('#2902 트리 화면 문맥: 접힌 가지까지 공개 순간 수·제목·태그를 싣고 비공개는 뺀다', async () => {
  const { treeScreenCards } = await import('../public/v41/assist/screen-reader.mjs');
  const moments = Array.from({ length: 12 }, (_, i) => ({
    id: 'm' + (i + 1), parentId: i ? 'm1' : null,
    title: i === 0 ? 'example.com에서 간직한 순간' : '무대 ' + (i + 1),
    mediaMetadata: i === 0 ? { title: '실제 영상 제목' } : undefined,
    keywords: i < 4 ? ['가수:에이', '노래:봄날'] : [],
    visibility: i === 11 ? 'private' : 'public'
  }));
  const tree = { id: 't1', title: '도우미 시험 트리', moments };
  const ctx = { source: 'server', owned: true, treeId: 't1', treeOf: () => tree };
  const cards = treeScreenCards(tree, ctx, 'm2');
  assert.equal(cards[0].type, 'tree');
  assert.equal(cards[0].count, 11, '비공개 순간을 뺀 공개 순간 수');
  const titles = cards.filter(c => c.type === 'moment').map(c => c.title);
  assert.equal(titles.length, 11, '접힌 가지(+N개)에 가려진 순간도 모두 싣는다');
  assert.ok(titles.includes('실제 영상 제목'), '화면에 보이는 영상 제목을 고른다');
  assert.ok(!titles.includes('무대 12'), '비공개 순간은 빼다');
  assert.deepEqual(cards.find(c => c.momentId === 'm1').tags, ['가수:에이', '노래:봄날']);
  assert.equal(cards.find(c => c.momentId === 'm2').selected, true);
  const shareId = 'public-test-000000000001';
  const wire = buildScreen({ screen: 'tree', cards }, new Map([['t1', shareId]]));
  assert.equal(wire.screen_context.items.length, 12, '트리 카드 + 공개 순간 11개');
  assert.equal(wire.screen_context.items[0].count, 11);
  assert.ok(JSON.stringify(wire).includes('가수:에이') && JSON.stringify(wire).includes('실제 영상 제목'));
  assert.ok(!JSON.stringify(wire).includes('무대 12'));
});

test('#2912 첫 화면 내 트리 목록 카드: 이름·순간 수만 고르고 비공개 순간 제목·메모·태그는 넘기지 않는다', async () => {
  const { homeTreeCards } = await import('../public/v41/assist/screen-reader.mjs');
  const ctx = { owned: true, myTrees: [
    { id: 'tree-open', title: 'BTS', count: 15, moments: [{ title: '비밀 순간' }], note: '비공개 메모' },
    { id: 'tree-private', title: '스트레이 키즈 무대', count: 2 }
  ] };
  assert.deepEqual(homeTreeCards(ctx), [
    { type: 'tree', treeId: 'tree-open', title: 'BTS', count: 15 },
    { type: 'tree', treeId: 'tree-private', title: '스트레이 키즈 무대', count: 2 }
  ]);
  assert.doesNotMatch(JSON.stringify(homeTreeCards(ctx)), /비밀 순간|비공개 메모|moments|note/);
  assert.deepEqual(homeTreeCards({ owned: false, myTrees: ctx.myTrees }), [], '방문 화면에는 내 트리 목록을 싣지 않는다');
});

test('#2902 트리 화면 전체 공개 순간: 순간 15·태그 5·태그 붙은 제목 5개가 요청 본문에 다 들어간다', async () => {
  const { treeScreenCards } = await import('../public/v41/assist/screen-reader.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const shareId = 'public-test-000000000001';
  const taggedTitles = [
    'BTS 피 땀 눈물 MV',
    '《Comeback Special》 BTS @인기가요 20161016',
    '[덕구직캠] BTS 직캠 ∣ 인기가요',
    'BTS 봄날 MV',
    "BTS '2.0' Stage CAM @ iHeartRadio Music Festival 2026"
  ];
  const otherTitles = [
    'youtube.com에서 간직한 순간', 'Me at the zoo', 'BTS FIRE MV', 'Rick Astley - Never Gonna Give You Up',
    'BTS Dynamite MV', 'BTS Butter MV', 'BTS Boy With Luv MV', 'BTS IDOL MV', 'BTS Dynamite Live in Munich', 'BTS Tokyo Day 1'
  ];
  const moments = [...taggedTitles, ...otherTitles].map((title, i) => ({
    id: 'm' + (i + 1), parentId: i ? 'm1' : null, title, emotion: '설렘',
    keywords: i < taggedTitles.length ? ['가수:BTS', ...(i === 1 || i === 2 ? ['무대:인기가요'] : [])] : [],
    visibility: 'public'
  }));
  const tree = { id: 't1', title: 'BTS', moments };
  const ctx = { source: 'server', owned: true, treeId: 't1', treeOf: () => tree };
  const wire = buildScreen({ screen: 'tree', cards: treeScreenCards(tree, ctx) }, new Map([['t1', shareId]]));
  const sent = { question: '순간 몇 개이고 가수:BTS 태그 순간 제목은?', history: [] };
  await prepareScreenAsk(sent, wire, 'viewer', async () => ({ tree }));
  for (const [label, body] of [['브라우저 요청', wire], ['서버 재구성', sent]]) {
    const context = body.screen_context;
    const treeItem = context.items.find((item) => item.type === 'tree');
    const momentItems = context.items.filter((item) => item.type === 'moment');
    assert.equal(treeItem.count, 15, label + ' 전체 공개 순간 수');
    assert.equal(momentItems.length, 15, label + ' 순간 항목 15개');
    assert.equal(momentItems.filter((item) => item.tags.includes('가수:BTS')).length, 5, label + ' 가수:BTS 태그 순간 5개');
    assert.equal(context.truncated, false, label + ' 잘림 없음');
    for (const title of taggedTitles) {
      assert.ok(momentItems.some((item) => item.title === title), label + ' 태그 붙은 순간 제목 포함: ' + title);
    }
    assert.ok(momentItems.some((item) => item.title === 'youtube.com에서 간직한 순간'), label + ' 제목 안의 사이트 이름도 유지');
  }
});

test('#2902 트리 지시문: 공개 순간 전체 기준과 태그 용어(ko·en)', async () => {
  const { askInstruction } = await import('../server/ai-assist-ask-generic.js');
  const ko = askInstruction({ screen_context: { screen: 'tree' }, locale: 'ko' });
  assert.match(ko, /공개 순간 항목 전부/);
  assert.match(ko, /태그별 순간 수/);
  assert.doesNotMatch(ko, /꼬리표|보이는 카드|순간 카드/);
  const en = askInstruction({ screen_context: { screen: 'tree' }, locale: 'en' });
  assert.match(en, /every public moment item/);
  assert.match(en, /\btags\b/i);
  assert.doesNotMatch(en, /꼬리표|visible cards|ribbon/i);
});

test('#2940 영어 트리 문맥: 태그 분류 이름은 화면 언어(Artist/Song/Stage), 사용자 값은 그대로', async () => {
  const { treeScreenCards } = await import('../public/v41/assist/screen-reader.mjs');
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const { askInstruction } = await import('../server/ai-assist-ask-generic.js');
  const shareId = 'public-test-000000000001';
  const moments = [{
    id: 'm1', parentId: null, title: 'Made My Night stage', emotion: '설렘',
    keywords: ['가수:LE', '노래:Made My Night', '무대:Music Core'], visibility: 'public'
  }];
  const tree = { id: 't1', title: 'LE', moments };
  const ctx = { source: 'server', owned: true, treeId: 't1', treeOf: () => tree };
  const cards = treeScreenCards(tree, ctx);
  assert.deepEqual(cards.find(c => c.momentId === 'm1').tags, ['가수:LE', '노래:Made My Night', '무대:Music Core'], '저장 자료의 태그는 그대로');
  const shares = new Map([['t1', shareId]]);
  const koWire = buildScreen({ screen: 'tree', cards }, shares);
  assert.ok(koWire.screen_context.items.find(i => i.type === 'moment').tags.includes('노래:Made My Night'), '한국어 문맥은 그대로');
  const wire = buildScreen({ screen: 'tree', cards }, shares, 'en');
  assert.deepEqual(wire.screen_context.items.find(i => i.type === 'moment').tags, ['Artist:LE', 'Song:Made My Night', 'Stage:Music Core'], '영어 문맥은 분류 이름만 영어, 값은 그대로');
  assert.doesNotMatch(JSON.stringify(wire), /[가-힣]/, '영어 문맥에 한글이 없다');
  const body = { ...wire, locale: 'en' };
  const sent = { question: 'Summarize the tags', history: [], locale: 'en' };
  await prepareScreenAsk(sent, body, 'viewer', async () => ({ tree }));
  assert.deepEqual(sent.screen_context.items.find(i => i.type === 'moment').tags, ['Artist:LE', 'Song:Made My Night', 'Stage:Music Core'], '서버 재구성도 영어 분류를 유지');
  // 한국어 분류로 보내도 영어 설정이면 영어 분류로 바꿔 통과시킨다.
  const legacyBody = { ...wire, locale: 'en', screen_context: {
    ...wire.screen_context,
    items: wire.screen_context.items.map(item => item.type === 'moment' ? { ...item, tags: ['가수:LE', '노래:Made My Night'] } : item)
  } };
  const legacy = { question: 'Summarize the tags', history: [], locale: 'en' };
  await prepareScreenAsk(legacy, legacyBody, 'viewer', async () => ({ tree }));
  assert.deepEqual(legacy.screen_context.items.find(i => i.type === 'moment').tags, ['Artist:LE', 'Song:Made My Night']);
  const en = askInstruction({ screen_context: { screen: 'tree' }, locale: 'en' });
  assert.match(en, /Artist:/);
  assert.match(en, /Song:/);
  assert.match(en, /user's own value|user's value/i);
});

// #2977: 첫 글자 전에는 일반 창구 진행 알림이 붙잡혀도 기다린 시간만큼 화면→고르기→도구 확인 줄이 쌓인다.
// 마지막 '답 쓰는 중'은 시간으로 지어내지 않고 실제 첫 글자(delta)가 왔을 때만 붙으며, 늦게 온 도구 알림은 이름만 채운다.
test('#2977 엔진: 중간 이벤트가 없어도 기다린 초에 따라 단계가 넘어가고 답 쓰기는 첫 글자 때만 붙는다', async () => {
  const store = createAssistStore({ subject: 'fixture' });
  let now = 10_000;
  let tickFn = null;
  let streamController;
  const body = new ReadableStream({ start(controller) { streamController = controller; } });
  const engine = createAssistEngine({
    getContext: () => ({ subject: 'fixture', revision: 2, treeId: 't1', owned: true }),
    store, t: id => id,
    fetchImpl: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    now: () => now, setTimer: () => 1, clearTimer() {},
    setTick: (fn) => { tickFn = fn; return 2; }, clearTick() {}
  });
  const asked = engine.ask('기다리는 질문');
  await new Promise(resolve => setImmediate(resolve));
  const pendingNow = () => store.list().find(m => m.kind === 'pending');
  const keys = () => store.get(pendingNow().id).steps.map(step => step.key);
  assert.deepEqual(keys(), ['screen'], '처음에는 화면을 살펴보는 한 줄뿐이다');
  now += 2_000; tickFn();
  assert.deepEqual(keys(), ['screen', 'choose'], '이벤트가 없어도 2초 뒤 고르는 단계로 넘어간다');
  now += 2_000; tickFn();
  assert.deepEqual(keys(), ['screen', 'choose', 'tool'], '4초 뒤에는 도구 확인 단계로 넘어간다');
  assert.equal(keys().includes('write'), false, '첫 글자 전에는 답 쓰기 단계를 지어내지 않는다');
  assert.equal(store.get(pendingNow().id).text || '', '', '받은 글자도 없다');

  const encoder = new TextEncoder();
  streamController.enqueue(encoder.encode(event('progress', { stage: 'tool_selected', tool: 'create_tree' })));
  for (let i = 0; i < 50 && store.get(pendingNow().id).steps.at(-1).tool !== 'createTree'; i += 1) await new Promise(resolve => setTimeout(resolve, 2));
  assert.deepEqual(store.get(pendingNow().id).steps.at(-1), { key: 'tool', tool: 'createTree' }, '늦게 온 도구 알림은 시간 단계의 도구 줄에 이름만 채운다');
  assert.deepEqual(keys(), ['screen', 'choose', 'tool'], '도구 줄이 두 번 생기지 않는다');

  streamController.enqueue(encoder.encode(event('delta', { delta: '첫 글자' }) + event('complete', { status: 'ok' })));
  streamController.close();
  assert.equal((await asked).status, 'ok');
  const answer = store.list().filter(m => m.role === 'assistant' && m.kind === 'text').at(-1);
  assert.equal(answer.text, '첫 글자');
  assert.deepEqual(answer.steps.map(step => step.key), ['screen', 'choose', 'tool', 'write'], '완료 기록에는 네 단계가 순서대로 남는다');
});
