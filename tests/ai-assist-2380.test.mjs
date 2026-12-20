import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiAssistHandler, buildAssistPayload, assistTreeSummaries, assistUserHash, ASSIST_TIMEOUT_MS, ASSIST_ASK_PATH } from '../server/ai-assist.js';
import { createFakeAiAssistFetch } from '../server/testing/fake-ai-assist.js';
import { subjectHash } from '../server/account-service.js';
import { ApiError } from '../server/errors.js';
import { fetchAiAssistStatus, streamAiAssist } from '../public/v41/ai-assist.mjs';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTranslationRepo } from '../server/testing/memory-translation-repo.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { TRANSLATION_TIER_LIMITS, createUnlimitedResolver } from '../server/member-tier.js';
import { createUserTierSupport } from '../server/b14-user-tier.js';
import { createTextTranslationHandler, createTextTranslationService, genericTranslateEndpoint, kstDay, normalizeTargetLangInput, requestGenericTranslation, secondsUntilKstMidnight, sourceHashOf, translateEndpoint, TRANSLATE_SYSTEM_INSTRUCTION, TRANSLATOR_VERSION } from '../server/text-translation.js';

const PRODUCT = 'lovetree-4-0';
const SUBJECT = 'sub_assist2380aa11';
const principal = { productId: PRODUCT, subjectId: SUBJECT };
const authenticate = async () => principal;
const unauthenticated = async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); };

const TREES = [{
  id: 'tree-assist-1',
  title: '시험 트리',
  moments: [
    { id: 'm1', keywords: ['가수:시험가수', '노래:시험곡'] },
    { id: 'm2', keywords: ['가수:시험가수', '무대:시험무대'] },
    { id: 'm3', keywords: ['가수:시험가수'] }
  ]
}];

function buildHandler(overrides = {}) {
  const fake = overrides.fake || createFakeAiAssistFetch({ mode: overrides.mode || 'ok', gate: overrides.gate || null });
  const handler = createAiAssistHandler({
    authenticate: overrides.authenticate || authenticate,
    productId: PRODUCT,
    assistUrl: 'https://assist.example/api/pilot/v1/tasks/lovetree_assistant',
    assistKey: '시험키',
    enabled: true,
    localeEnabled: overrides.localeEnabled === true,
    timeoutMs: overrides.timeoutMs ?? ASSIST_TIMEOUT_MS,
    rateLimiter: overrides.rateLimiter,
    fetchImpl: overrides.fetchImpl || fake,
    youtubeClient: overrides.youtubeClient || null,
    onUsage: overrides.onUsage || null,
    userHashSecret: overrides.userHashSecret || '',
    ...(overrides.unlimited ? { unlimited: overrides.unlimited } : {}),
    ...(overrides.userTierSupport ? { userTierSupport: overrides.userTierSupport } : {}),
    loadCountry: overrides.loadCountry || null,
    loadTrees: async ({ subjectId }) => {
      assert.equal(subjectId, SUBJECT, '트리 요약은 로그인한 본인 것만 읽는다');
      return TREES;
    }
  });
  return { handler, fake };
}

const postReq = (body) => ({ path: '/api/ai-assist', method: 'POST', body: JSON.stringify(body) });
const askReq = (body) => ({ ...postReq(body), path: ASSIST_ASK_PATH });
const postBody = {
  messages: [{ role: 'user', text: '이 영상 어느 트리가 좋아요?' }],
  video: { url: 'https://www.youtube.com/watch?v=abc12345678&t=76', id: 'abc12345678', title: '시험 영상', channel: '시험 채널', startSeconds: '1:16', endSeconds: '1:25' },
  draft: { title: '초안 제목', tags: ['가수:시험가수'], memo: '메모', emotion: '설렘', tree_id: 'tree-assist-1' },
  locale: 'ko'
};

async function readChunkText(reader) {
  const { done, value } = await reader.read();
  assert.equal(done, false);
  return new TextDecoder().decode(value);
}

test('#2380 로그인하지 않으면 401이고 상태 읽기도 막힌다', async () => {
  const { handler } = buildHandler({ authenticate: unauthenticated });
  const ask = await handler(postReq(postBody));
  assert.equal(ask.status, 401);
  const status = await handler({ path: '/api/ai-assist/status', method: 'GET', body: '' });
  assert.equal(status.status, 401);
  assert.equal((await handler(askReq({ question: '안녕?' }))).status, 401);
});

test('#2501 판 질문은 영상 없이 묻고, 상한·서버 등급·분당 한도·SSE 한도를 지킨다', async () => {
  const calls = [];
  const { handler } = buildHandler({
    timeoutMs: 10,
    rateLimiter: createRateLimiter({ now: () => 1000 }),
    unlimited: { userTier: async (id) => { assert.equal(id, SUBJECT); return 'plus'; } },
    youtubeClient: { videos: () => assert.fail('질문은 영상 정보를 조회하지 않는다') },
    fetchImpl: async (_url, init) => {
      calls.push(JSON.parse(init.body));
      if (calls.length === 1) await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(init.signal.aborted, false, '영상 상담의 짧은 기한을 사용하지 않는다');
      return new Response('event: complete\ndata: {"status":"limited"}\n\n', { headers: { 'content-type': 'text/event-stream' } });
    }
  });
  for (const question of ['', '가'.repeat(501)]) assert.equal((await handler(askReq({ question }))).status, 400);
  const question = '첫 무대를 어떻게\n소개할까?';
  const request = askReq({
    question, user_tier: 'max', video: { id: 'unrelated' },
    history: Array.from({ length: 12 }, () => ({ role: 'assistant', content: '가'.repeat(1010), email: 'dummy' })),
    item: { type: 'selection', title: '고른 글', text: '나'.repeat(2100), owner: 'dummy' }
  });
  const result = await handler(request);
  assert.equal(result.status, 200);
  assert.match(await new Response(result.stream).text(), /"status":"limited"/);
  assert.deepEqual(Object.keys(calls[0]).sort(), ['history', 'item', 'mode', 'question', 'user_hash', 'user_tier']);
  assert.equal(calls[0].mode, 'ask');
  assert.equal(calls[0].question, question);
  assert.equal(calls[0].user_tier, 'plus');
  assert.equal(calls[0].history.length, 10);
  assert.deepEqual(calls[0].history[0], { role: 'assistant', content: '가'.repeat(1000) });
  assert.deepEqual(calls[0].item, { type: 'selection', id: 'assistant', title: '고른 글', text: '나'.repeat(2000) });
  for (let i = 0; i < 9; i++) await (await handler(request)).stream.cancel();
  assert.equal((await handler(request)).status, 429);
  assert.equal(calls.length, 10);
});

test('#2501 판 질문 SSE가 완료 전에 끊기면 받은 조각을 성공으로 처리하지 않는다', async () => {
  const outcome = await streamAiAssist({ ask: true, timeoutMs: null, payload: { question: '안녕?' } }, async (path) => {
    assert.equal(path, ASSIST_ASK_PATH);
    return new Response('event: delta\ndata: {"delta":"아직 쓰는 중"}\n\n');
  });
  assert.equal(outcome.status, 'unavailable');
});

// #2407 3단계: 도우미 성공·실패·꺼짐이 이름만으로 오른다. 대화 본문·user_hash는 넘기지 않고,
// 세기가 던져도 응답은 그대로다.
test('#2407 3단계 도우미 계측: 성공·실패·꺼짐이 1씩 오르고 내용은 실리지 않는다', async () => {
  const recorded = [];
  const onUsage = (metric) => recorded.push(metric);
  const ok = buildHandler({ onUsage });
  assert.equal((await ok.handler(postReq(postBody))).status, 200);
  const failed = buildHandler({ onUsage, fetchImpl: async () => { throw new Error('upstream down'); } });
  assert.equal((await failed.handler(postReq(postBody))).status, 502);
  const noChannel = buildHandler({ onUsage });
  const noChannelBody = { ...postBody, video: { ...postBody.video, channel: '' } };
  assert.equal((await noChannel.handler(postReq(noChannelBody))).status, 503);
  const off = createAiAssistHandler({ authenticate, productId: PRODUCT, assistUrl: 'https://x.example', assistKey: 'k', enabled: false, fetchImpl: createFakeAiAssistFetch(), onUsage });
  assert.equal((await off(postReq(postBody))).status, 503);
  assert.deepEqual(recorded, ['ai_assist', 'ai_assist_failed', 'ai_assist_unavailable', 'ai_assist_unavailable']);
  const joined = recorded.join(',');
  assert.ok(!joined.includes('이 영상 어느 트리') && !joined.includes('시험 영상') && !joined.includes(SUBJECT), '대화·제목·식별자가 세기에 실렸다');
  const throwing = buildHandler({ onUsage: () => { throw new Error('counter down'); } });
  assert.equal((await throwing.handler(postReq(postBody))).status, 200, '세기 실패가 응답을 막지 않는다');
});

test('#2380 스위치가 꺼져 있으면 503 assist_off이고 상태는 enabled 거짓이다', async () => {
  const off = createAiAssistHandler({ authenticate, productId: PRODUCT, assistUrl: 'https://x.example', assistKey: 'k', enabled: false, fetchImpl: createFakeAiAssistFetch() });
  const ask = await off(postReq(postBody));
  assert.equal(ask.status, 503);
  assert.equal(ask.body.error.code, 'assist_off');
  assert.deepEqual((await off({ path: '/api/ai-assist/status', method: 'GET', body: '' })).body, { ok: true, enabled: false, findEnabled: false, reviewEnabled: false });
  const noKey = createAiAssistHandler({ authenticate, productId: PRODUCT, assistUrl: 'https://x.example', assistKey: '', enabled: true, fetchImpl: createFakeAiAssistFetch() });
  assert.equal((await noKey({ path: '/api/ai-assist/status', method: 'GET', body: '' })).body.enabled, false, '키가 없으면 켜진 것으로 보지 않는다');
  const { handler } = buildHandler();
  assert.deepEqual((await handler({ path: '/api/ai-assist/status', method: 'GET', body: '' })).body, { ok: true, enabled: true, findEnabled: false, reviewEnabled: false });
});

test('#2380 스트림은 모으지 않고 흘러간다 — 첫 조각이 끝나기 전에 도착한다', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { handler, fake } = buildHandler({ mode: 'drip', gate });
  const result = await handler(postReq(postBody));
  assert.equal(result.status, 200);
  assert.equal(result.headers['content-type'], 'text/event-stream; charset=utf-8');
  assert.equal(result.headers['cache-control'], 'no-cache, no-transform');
  assert.equal(result.headers['x-accel-buffering'], 'no');
  const reader = result.stream.getReader();
  const decoder = new TextDecoder();
  let received = '';
  for (let i = 0; i < 10 && !received.includes('이 영상은'); i += 1) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false, '게이트가 닫힌 동안 스트림이 끝나지 않는다');
    received += decoder.decode(chunk.value);
  }
  assert.match(received, /이 영상은/, '게이트가 열리기 전에 첫 조각이 도착한다');
  release();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += decoder.decode(value);
  }
  assert.match(received, /"status":"ok"/);
  assert.match(received, /tree_id":"tree-assist-1"/, '제안은 보낸 트리 가운데서만 온다');
  assert.equal(fake.state.calls.length, 1);
});

test('#2380 기한을 넘기면 업스트림을 끊고 스트림을 닫는다(가짜 지연)', async () => {
  const { handler, fake } = buildHandler({ mode: 'hang', timeoutMs: 40 });
  const result = await handler(postReq(postBody));
  assert.equal(result.status, 200);
  const reader = result.stream.getReader();
  const first = await reader.read();
  assert.equal(first.done, true, '기한이 지나면 더 기다리지 않고 닫힌다');
  assert.equal(fake.state.aborted, true, '업스트림 요청을 끊었다');
});

test('#2380 보내는 맥락에 이메일·남의 자료가 없고 해시 id와 상한을 지킨다', async () => {
  const { handler, fake } = buildHandler();
  const longMessages = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: '가'.repeat(3000) }));
  const result = await handler(postReq({ ...postBody, messages: longMessages }));
  assert.equal(result.status, 200);
  const reader = result.stream.getReader();
  for (;;) { const { done } = await reader.read(); if (done) break; }
  const payload = fake.state.payloads[0];
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('@'), false, '이메일 같은 개인정보가 없다');
  assert.equal(serialized.includes(SUBJECT), false, 'subject 원문이 없다');
  assert.match(payload.user_hash, /^[0-9a-f]{64}$/, 'user_hash는 16진수 해시만 보낸다');
  assert.equal(payload.mode, 'capture');
  assert.equal(payload.messages.length, 8, '최근 8턴만 보낸다');
  assert.ok(payload.messages.every((turn) => turn.content.length <= 2000 && !('text' in turn)), '턴마다 content만, 2,000자 이내');
  assert.equal(payload.capture.video.start_seconds, 76);
  assert.equal(payload.capture.video.end_seconds, 85);
  assert.deepEqual(payload.capture.trees, [{ id: 'tree-assist-1', name: '시험 트리', tags: ['가수:시험가수', '노래:시험곡', '무대:시험무대'], moment_count: 3 }]);
});

test('#2380 트리 요약은 최대 20개까지만 만든다', () => {
  const trees = Array.from({ length: 25 }, (_, i) => ({ id: 't' + i, title: '트리 ' + i, moments: [{ keywords: ['태그' + i] }] }));
  const summaries = assistTreeSummaries(trees);
  assert.equal(summaries.length, 20);
  assert.equal(summaries[0].moment_count, 1);
});

test('#2380 화면 모듈은 조각을 오는 대로 전하고 ping을 무시하며 제안을 돌려준다', async () => {
  const encoder = new TextEncoder();
  let controllerRef;
  const body = new ReadableStream({ start(c) { controllerRef = c; } });
  const fragments = [];
  let firstSeen;
  const firstPromise = new Promise((resolve) => { firstSeen = resolve; });
  const fetchImpl = async () => ({ ok: true, status: 200, body });
  const pending = streamAiAssist({ payload: { messages: [] }, onText: (fragment) => { fragments.push(fragment); firstSeen(); } }, fetchImpl);
  controllerRef.enqueue(encoder.encode(': ping\n\ndata: {"choices":[{"delta":{"content":"첫 "}}]}\n\n'));
  await firstPromise;
  assert.deepEqual(fragments, ['첫 '], '스트림이 끝나기 전에 첫 조각을 받았다');
  controllerRef.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"둘째"}}]}\n\n'));
  controllerRef.enqueue(encoder.encode('event: done\ndata: {"status":"ok","proposals":{"title":"제안 제목","tree_id":"tree-assist-1"}}\n\n'));
  controllerRef.close();
  const answer = await pending;
  assert.equal(answer.status, 'ok');
  assert.equal(answer.text, '첫 둘째');
  assert.deepEqual(answer.proposals, { title: '제안 제목', tree_id: 'tree-assist-1' });
});

test('#2380 화면 모듈은 Chat delta 문자열 조각과 complete도 읽는다', async () => {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('event: delta\ndata: {"delta":"첫 "}\n\n'));
      controller.enqueue(encoder.encode('event: delta\ndata: {"delta":"둘째"}\n\n'));
      controller.enqueue(encoder.encode('event: complete\ndata: {"status":"ok","rank":1,"elapsed_ms":12,"proposals":{"title":"제안 제목","tree_id":"tree-assist-1"}}\n\n'));
      controller.close();
    }
  });
  const fragments = [];
  const fetchImpl = async () => ({ ok: true, status: 200, body });
  const answer = await streamAiAssist({ payload: { messages: [] }, onText: (fragment) => { fragments.push(fragment); } }, fetchImpl);
  assert.deepEqual(fragments, ['첫 ', '둘째']);
  assert.equal(answer.status, 'ok');
  assert.equal(answer.text, '첫 둘째');
  assert.deepEqual(answer.proposals, { title: '제안 제목', tree_id: 'tree-assist-1' });
});

test('#2380 화면 모듈은 limited와 assist_off를 구분한다', async () => {
  const limitedFetch = createFakeAiAssistFetch({ mode: 'limited' });
  const limited = await streamAiAssist({ payload: postBody }, limitedFetch);
  assert.equal(limited.status, 'limited');
  const offFetch = async () => ({ ok: false, status: 503, async json() { return { error: { code: 'assist_off' } }; } });
  assert.equal((await streamAiAssist({ payload: postBody }, offFetch)).status, 'off');
  assert.deepEqual(await fetchAiAssistStatus(async () => ({ ok: false, json: async () => ({}) })), { enabled: false, findEnabled: false, reviewEnabled: false });
});

test('#2380 화면 모듈 취소하면 cancelled로 끝난다', async () => {
  const fetchImpl = async (url, init) => ({
    ok: true,
    status: 200,
    body: new ReadableStream({
      start(c) {
        init?.signal?.addEventListener?.('abort', () => { try { c.error(new Error('aborted')); } catch { /* 무시 */ } });
      }
    })
  });
  const caller = new AbortController();
  const pending = streamAiAssist({ payload: postBody, signal: caller.signal }, fetchImpl);
  caller.abort();
  assert.equal((await pending).status, 'cancelled');
});

test('#2380 페이로드 조립은 초안 칸과 영상을 계약 모양으로 바꾼다', () => {
  const payload = buildAssistPayload({ subjectId: SUBJECT, body: postBody, trees: TREES });
  assert.equal(payload.capture.draft.tree_id, 'tree-assist-1');
  assert.deepEqual(payload.capture.draft.tags, ['가수:시험가수']);
  assert.equal(payload.capture.video.id, 'abc12345678');
  assert.equal(payload.user_hash, subjectHash(SUBJECT));
});

// ---- Chat 계약(#2380 후속): 맨 위 4칸·금지 칸·길이 자르기·빈 채널 ----

const FORBIDDEN_KEYS = new Set(['email', 'phone', 'address', 'birth', 'password', 'secret', 'contact', 'profile', 'friend', 'family', 'real_name']);
function collectKeys(value, out = []) {
  if (Array.isArray(value)) { for (const item of value) collectKeys(item, out); }
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { out.push(k); collectKeys(v, out); }
  }
  return out;
}

test('#2380 Chat 계약: 맨 위 정확히 4칸이고 금지 칸이 어느 깊이에도 없다', () => {
  const payload = buildAssistPayload({ subjectId: SUBJECT, body: postBody, trees: TREES });
  assert.deepEqual(Object.keys(payload).sort(), ['capture', 'messages', 'mode', 'user_hash']);
  assert.deepEqual(Object.keys(payload.capture).sort(), ['draft', 'trees', 'video']);
  assert.deepEqual(Object.keys(payload.capture.video).sort(), ['channel', 'end_seconds', 'id', 'start_seconds', 'title', 'url']);
  assert.deepEqual(Object.keys(payload.capture.draft).sort(), ['memo', 'tags', 'title', 'tree_id']);
  assert.equal(collectKeys(payload).some((k) => FORBIDDEN_KEYS.has(k)), false, '금지 칸이 없어야 한다');
  assert.equal('locale' in payload, false);
  assert.equal('user_id' in payload, false);
});

test('#2380 Chat 계약: user_hash는 비밀값 HMAC 16진수이고 비밀값이 다르면 달라진다', () => {
  const a = buildAssistPayload({ subjectId: SUBJECT, body: postBody, trees: [], userHashSecret: '시험비밀' });
  const b = buildAssistPayload({ subjectId: SUBJECT, body: postBody, trees: [], userHashSecret: '다른비밀' });
  assert.match(a.user_hash, /^[0-9a-f]{32,128}$/);
  assert.notEqual(a.user_hash, subjectHash(SUBJECT));
  assert.notEqual(a.user_hash, b.user_hash);
});

test('#2380 Chat 계약: 메시지 빈 글은 빼고 자르고 빈 목록도 허용한다', () => {
  const payload = buildAssistPayload({
    subjectId: SUBJECT,
    body: { messages: [{ role: 'user', content: '   ' }, { role: 'assistant', content: '가'.repeat(3000) }, { role: 'user', text: '둘째' }], video: postBody.video, draft: {} },
    trees: []
  });
  assert.deepEqual(payload.messages.map((m) => m.role), ['assistant', 'user']);
  assert.equal(payload.messages[0].content.length, 2000);
  assert.deepEqual(buildAssistPayload({ subjectId: SUBJECT, body: { messages: [] }, trees: [] }).messages, []);
});

test('#2380 Chat 계약: 길이 자르기와 구간 기본값, 중복 태그 제거를 지킨다', () => {
  const payload = buildAssistPayload({
    subjectId: SUBJECT,
    body: {
      messages: [],
      video: { url: 'https://www.youtube.com/watch?v=abc12345678', id: 'abc12345678', title: '제목', channel: '채널' },
      draft: { title: '가'.repeat(120), tags: [' 같은태그 ', '같은태그', '', '나'.repeat(150), ...Array.from({ length: 60 }, (_, i) => '태그' + i)], memo: '나'.repeat(5000), tree_id: '잘못된 tree id!' }
    },
    trees: [{ id: '잘못된 id', title: '버려짐', moments: [] }, { id: 'tree-ok-1', title: '가'.repeat(250), moments: [{ keywords: ['가'.repeat(150)] }] }]
  });
  assert.equal(payload.capture.video.start_seconds, 0);
  assert.equal(payload.capture.video.end_seconds, 0);
  assert.equal(payload.capture.draft.title.length, 80);
  assert.equal(payload.capture.draft.memo.length, 4000);
  assert.equal(payload.capture.draft.tree_id, null);
  assert.equal(payload.capture.draft.tags[0], '같은태그');
  assert.equal(payload.capture.draft.tags.length, 50);
  assert.ok(payload.capture.draft.tags.every((t) => t.length <= 100));
  assert.equal(payload.capture.trees.length, 1, '형식이 아닌 트리 id는 버린다');
  assert.equal(payload.capture.trees[0].name.length, 200);
  assert.equal(payload.capture.trees[0].tags[0].length, 100);
});

test('#2380 빈 채널은 유튜브로 채우고 그래도 비면 보내지 않는다', async () => {
  const fillClient = { videos: async (ids) => { assert.deepEqual(ids, ['abc12345678']); return [{ videoId: 'abc12345678', channelTitle: '채워진 채널' }]; } };
  const filled = buildHandler({ youtubeClient: fillClient });
  const noChannel = { ...postBody, video: { ...postBody.video, channel: '' } };
  const ok = await filled.handler(postReq(noChannel));
  assert.equal(ok.status, 200);
  assert.equal(filled.fake.state.payloads[0].capture.video.channel, '채워진 채널');
  assert.equal(filled.fake.state.calls.length, 1);

  const emptyClient = { videos: async () => [] };
  const empty = buildHandler({ youtubeClient: emptyClient });
  const blocked = await empty.handler(postReq(noChannel));
  assert.equal(blocked.status, 503);
  assert.equal(blocked.body.error.code, 'assist_unavailable');
  assert.equal(blocked.body.error.message, '지금은 쓸 수 없어요');
  assert.equal(empty.fake.state.calls.length, 0, '채널이 비면 업스트림을 부르지 않는다');
});

test('#2380 채널을 못 채우면 channel_missing 한 줄만 남기고 본문·키는 싣지 않는다', async () => {
  const noChannel = { ...postBody, video: { ...postBody.video, channel: '' } };
  const cases = [
    {
      client: { videos: async () => { const error = new Error('youtube unavailable'); error.code = 'youtube_unavailable'; error.details = { reason: 'quota' }; throw error; } },
      reason: 'quota'
    },
    { client: { videos: async () => [] }, reason: 'empty' }
  ];
  for (const { client, reason } of cases) {
    const logs = [];
    const originalError = console.error;
    console.error = (...args) => { logs.push(args.map(String).join(' ')); };
    let blocked;
    try {
      const { handler, fake } = buildHandler({ youtubeClient: client });
      blocked = await handler(postReq(noChannel));
      assert.equal(fake.state.calls.length, 0, '채널이 비면 업스트림을 부르지 않는다');
    } finally { console.error = originalError; }
    assert.equal(blocked.status, 503);
    assert.equal(blocked.body.error.code, 'assist_unavailable');
    assert.equal(logs.length, 1, '기록은 한 줄만 남긴다');
    const record = JSON.parse(logs[0]);
    assert.equal(record.scope, 'lovetree-assist');
    assert.equal(record.code, 'channel_missing');
    assert.match(record.message, /channel missing/);
    assert.match(record.message, new RegExp(reason));
    assert.equal(logs[0].includes('시험 영상'), false, '영상 본문을 싣지 않는다');
    assert.equal(logs[0].includes('이 영상 어느 트리가 좋아요'), false, '질문 본문을 싣지 않는다');
    assert.equal(logs[0].includes('시험키'), false, '도우미 키를 싣지 않는다');
  }
});

// ---- 답 언어 결정(LT_AI_ASSIST_LOCALE, 기본 꺼짐): 마지막 질문 글자 → 나라 설정 → 한국어, 브라우저 locale은 쓰지 않는다 ----

async function sentPayload(overrides, bodyPatch = {}) {
  const { handler, fake } = buildHandler(overrides);
  const result = await handler(postReq({ ...postBody, ...bodyPatch }));
  assert.equal(result.status, 200);
  const reader = result.stream.getReader();
  for (;;) { const { done } = await reader.read(); if (done) break; }
  return fake.state.payloads[0];
}

test('#2380 locale 스위치 꺼짐이면 본문에 locale이 없다', async () => {
  const payload = await sentPayload({}, { locale: 'en' });
  assert.equal('locale' in payload, false, '꺼짐이면 답 언어를 보내지 않는다');
  const direct = buildAssistPayload({ subjectId: SUBJECT, body: { ...postBody, locale: 'en' }, trees: TREES });
  assert.equal('locale' in direct, false);
});

test('#2380 답 언어는 마지막 질문 글자 순이고 브라우저 locale은 쓰지 않는다', async () => {
  const english = await sentPayload(
    { localeEnabled: true, loadCountry: async () => 'kr' },
    { messages: [{ role: 'user', content: 'Which tree is best for this video?' }], locale: 'ko' }
  );
  assert.equal(english.locale, 'en', '영어 질문과 한국 설정이면 en');

  const korean = await sentPayload(
    { localeEnabled: true, loadCountry: async () => 'us' },
    { locale: 'en' }
  );
  assert.equal(korean.locale, 'ko', '한국어 질문과 미국 설정이면 ko');

  const japanese = await sentPayload(
    { localeEnabled: true, loadCountry: async () => 'us' },
    { messages: [{ role: 'user', content: 'この動画はどのツリーに入れればいいですか？' }] }
  );
  assert.equal(japanese.locale, 'ja');

  const thai = await sentPayload(
    { localeEnabled: true, loadCountry: async () => 'kr' },
    { messages: [{ role: 'user', content: 'วิดีโอนี้ควรใส่ต้นไม้ไหนดี' }] }
  );
  assert.equal(thai.locale, 'th');
});

test('#2380 질문 글자를 판별 못하면 나라 설정 순으로 정하고 없으면 한국어다', async () => {
  const japan = await sentPayload(
    { localeEnabled: true, loadCountry: async () => 'jp' },
    { messages: [{ role: 'user', content: '12345' }] }
  );
  assert.equal(japan.locale, 'ja', '숫자뿐인 질문과 일본 설정이면 ja');

  const emptyJapan = await sentPayload(
    { localeEnabled: true, loadCountry: async () => 'jp' },
    { messages: [] }
  );
  assert.equal(emptyJapan.locale, 'ja', '빈 질문과 일본 설정이면 ja');

  const noCountry = await sentPayload({ localeEnabled: true }, { messages: [] });
  assert.equal(noCountry.locale, 'ko', '빈 질문과 설정 없음이면 ko');

  const otherCountry = buildAssistPayload({
    subjectId: SUBJECT,
    body: { ...postBody, messages: [{ role: 'user', content: '123' }] },
    trees: TREES,
    localeEnabled: true,
    country: 'de'
  });
  assert.equal(otherCountry.locale, 'en', '영어권이 아닌 다른 나라 설정이면 en');
});


// ───────── #2441 사용자 글 AI 번역 1단계(서버) — 공개 글만, 캐시 적중은 횟수 0, 등급별 하루 한도, 꺼짐 503 ─────────
const T_PRODUCT = 'lovetree-translate-test';
const T_NOW = Date.UTC(2026, 11, 10, 3, 0, 0); // KST 12월 10일 낮 12시
const T_SHARE = 's'.repeat(24);
const T_CLOCK = '2026-12-10T00:00:00.000Z';
const T_PHOTO = 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';

function fakeB14({ mode = 'ok', gate = null, language = 'en', translate = (text, target) => '[' + target + '] ' + text } = {}) {
  const state = { calls: 0, payloads: [], headers: [], urls: [] };
  async function fetchImpl(url, init) {
    state.calls += 1;
    state.urls.push(String(url));
    const payload = JSON.parse(init.body);
    state.payloads.push(payload);
    state.headers.push(init.headers);
    if (gate) await gate;
    // #2528: 아직 user_tier 를 모르는 창구는 그 필드를 모르는 필드로 400 거절한다(Chat 의 unknown_field).
    if (mode === 'tier-unknown' && 'user_tier' in payload) return Response.json({ error: { code: 'translate_request_invalid', details: [{ field: 'user_tier', reason: 'unknown_field' }] } }, { status: 400 });
    if (mode === 'http500') return new Response('boom', { status: 500 });
    if (mode === 'html') return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (mode === 'limited') return Response.json({ status: 'limited' });
    if (mode === 'unavailable') return Response.json({ status: 'unavailable' });
    // #2614: 첫 호출만 실패하고 다시 부르면 되는 창구 흉내.
    if (mode === 'unavailable-once' && state.calls === 1) return Response.json({ status: 'unavailable' });
    if (mode === 'unreachable-once' && state.calls === 1) throw new TypeError('fetch failed');
    if (mode === 'bad-request') return Response.json({ error: { code: 'translate_request_invalid', details: [{ field: 'source_text', reason: 'too_long' }] } }, { status: 400 });
    if (mode === 'drop-url') return Response.json({ status: 'ok', translated_text: 'link removed', detected_lang: language });
    if (mode === 'no-lang') return Response.json({ status: 'ok', translated_text: 'x' });
    // 원문 언어가 target 과 같으면 Chat 이 원문을 ok 로 돌려준다.
    if (mode === 'same-language') return Response.json({ status: 'ok', translated_text: payload.source_text, detected_lang: payload.target_lang });
    // #2530: 이름을 코드로 바꾸는 새 B14 흉내 — 표에 없는 이름은 400 unknown_language.
    if (mode === 'resolve') {
      const resolved = { '스페인어': ['es', 'Español'], '일본어로': ['ja', '日本語'] }[payload.target_lang]
        || (/^[a-z]{2,3}$/.test(payload.target_lang) ? [payload.target_lang, payload.target_lang] : null);
      if (!resolved) return Response.json({ error: { code: 'translate_request_invalid', details: [{ field: 'target_lang', reason: 'unknown_language' }] } }, { status: 400 });
      return Response.json({ status: 'ok', translated_text: translate(payload.source_text, resolved[0]), detected_lang: language, target_lang: resolved[0], target_lang_name: resolved[1] });
    }
    return Response.json({ status: 'ok', translated_text: translate(payload.source_text, payload.target_lang), detected_lang: language });
  }
  return { fetchImpl, state };
}

function fakeGenericB14({ mode = 'ok', language = 'en', translate = (text, target) => '[' + target + '] ' + text } = {}) {
  const state = { calls: 0, payloads: [], headers: [], urls: [] };
  async function fetchImpl(url, init) {
    state.calls += 1;
    state.urls.push(String(url));
    const payload = JSON.parse(init.body);
    state.payloads.push(payload);
    state.headers.push(init.headers);
    const inner = JSON.parse(payload.messages[0].content);
    if (mode === 'slow') {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 5000);
        init.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
      });
    }
    if (mode === 'bad-request') return Response.json({ error: { code: 'generic_request_invalid', message: 'bad', details: [{ field: 'messages', reason: 'invalid_value' }] } }, { status: 400 });
    if (mode === 'format-failure') return Response.json({ error: { code: 'generic_response_format_failed', message: 'bad' }, attempt_id: 103 }, { status: 422 });
    if (mode === 'unavailable') return Response.json({ error: { code: 'generic_model_unavailable', message: 'bad' }, attempt_id: 104 }, { status: 502 });
    if (mode === 'limited') return Response.json({ status: 'limited', attempt_id: 102 });
    if (mode === 'bad-shape') return Response.json({ status: 'ok', text: 'not json', rank: 1, elapsed_ms: 1, attempt_id: 105 });
    if (mode === 'resolve') {
      const resolved = { '스페인어': 'es', '일본어로': 'ja' }[inner.target_lang]
        || (/^[a-z]{2,3}$/.test(inner.target_lang) ? inner.target_lang : null);
      if (!resolved) return Response.json({ error: { code: 'generic_request_invalid', message: 'bad', details: [{ field: 'target_lang', reason: 'unknown_language' }] } }, { status: 400 });
      return Response.json({ status: 'ok', text: JSON.stringify({ translated_text: translate(inner.source_text, resolved), detected_lang: language, target_lang: resolved }), rank: 1, elapsed_ms: 1, attempt_id: 101 });
    }
    return Response.json({ status: 'ok', text: JSON.stringify({ translated_text: translate(inner.source_text, inner.target_lang), detected_lang: language }), rank: 1, elapsed_ms: 1, attempt_id: 101 });
  }
  return { fetchImpl, state };
}

async function translateWorld({ roles = {}, enabled = true, b14 = fakeB14(), rateLimiter = null, comments = 1, gatewayKey = 'test-key', timeoutMs = undefined, gatewayUrl = 'https://translate.example/api/pilot', userHashSecret = 'proxy-secret-for-test', onUsage = null, genericEnabled = false, genericB14 = fakeGenericB14(), genericKey = 'generic-test-key', genericTimeoutMs = undefined, genericUrl = 'https://generic.example' } = {}) {
  const clock = { at: T_NOW };
  const workspaceRepo = createMemoryWorkspaceRepo();
  // 저장 직후 훅(index.js 의 onCommit 과 같은 모양) — 서비스가 만들어진 뒤부터 번역 정리를 부른다.
  const hook = { service: null };
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: T_PRODUCT, onCommit: async ({ subjectId }) => { if (hook.service) await hook.service.purgeDeletedWorkspaceSources({ subjectId }); } });
  let tree = createTree({ subject: 'Moonlit garden', title: 'First light', note: 'a quiet evening', emotion: '설렘', date: '2026-12-01', url: T_PHOTO }, T_CLOCK);
  tree = addMoment(tree, { type: 'note', title: 'Second moment', note: 'follow-up' }, tree.moments[0].id, T_CLOCK);
  await workspace.write({ productId: T_PRODUCT, subjectId: 'alice' }, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId: T_PRODUCT, shareId: T_SHARE, subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
  share = await shareRepo.setDiscoverable({ productId: T_PRODUCT, subjectId: 'alice', shareId: share.shareId, discoverable: true });
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  await visibilityRepo.set({ productId: T_PRODUCT, subjectId: 'alice', treeId: tree.id, visibility: 'public' });
  const roleFor = async ({ subjectId }) => roles[subjectId] ?? null;
  const communityRepo = createMemoryCommunityRepo({ now: () => T_CLOCK, roleFor });
  communityRepo.seedShares([share]);
  for (let i = 1; i <= comments; i += 1) {
    await communityRepo.createComment({ productId: T_PRODUCT, commentId: 'cmt' + i, shareId: T_SHARE, subjectId: 'carol', body: 'Comment number ' + i + ' says hello', clientKey: 'ck' + i });
  }
  const repo = createMemoryTranslationRepo({ now: () => clock.at });
  const logs = [];
  const service = createTextTranslationService({
    repo, shareRepo, communityRepo, workspaceRepo, visibilityRepo, productId: T_PRODUCT, admin: { roleFor }, rateLimiter,
    gateway: { enabled, url: gatewayUrl, key: gatewayKey, fetchImpl: b14.fetchImpl, timeoutMs, userHashSecret, genericEnabled, genericUrl, genericKey, genericFetchImpl: genericB14.fetchImpl, genericTimeoutMs },
    now: () => clock.at, makeId: (() => { let n = 0; return () => 'req-' + (n += 1); })(), log: (record) => logs.push(record)
  });
  hook.service = service;
  const authenticate = async (request) => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: T_PRODUCT, subjectId };
  };
  const handler = createTextTranslationHandler({ authenticate, productId: T_PRODUCT, service, onUsage });
  const post = (account, body, { type = 'application/json' } = {}) => handler({
    method: 'POST', path: '/api/text-translations', headers: { ...(account ? { account } : {}), 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  const ask = (account, kind, sourceId, extra = {}) => post(account, { source_kind: kind, source_id: sourceId, share_id: T_SHARE, target_lang: 'ko', ...extra });
  return { clock, tree, repo, service, handler, post, ask, b14, genericB14, logs, communityRepo, visibilityRepo, workspace };
}
const usedBy = (world, subjectId) => world.repo.usageOf({ productId: T_PRODUCT, usageDay: kstDay(world.clock.at), subjectHash: subjectHash(subjectId) });

test('#2441 저장된 번역을 읽는 것은 횟수를 세지 않고 B14도 다시 부르지 않는다 — 다른 사람도 같은 번역을 받는다', async () => {
  const w = await translateWorld();
  const first = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.status, first.body.cached, first.body.label, first.body.target_lang, first.body.source_language], ['ok', false, 'AI', 'ko', 'en']);
  assert.equal(first.body.translated_text, '[ko] Comment number 1 says hello');
  assert.equal(w.b14.state.calls, 1);
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 }, '새 번역 한 번 = 1회');
  const again = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(again.body.cached, true);
  assert.equal(again.body.translated_text, first.body.translated_text);
  const other = await w.ask('dave', 'comment', 'cmt1');
  assert.equal(other.body.cached, true, '같은 글·같은 언어는 모두가 같이 쓴다');
  assert.equal(w.b14.state.calls, 1, '캐시 적중은 B14를 부르지 않는다');
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 }, '캐시 적중은 횟수를 세지 않는다');
  assert.deepEqual(await usedBy(w, 'dave'), { pending: 0, used: 0 });
  const english = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'en' });
  assert.equal(english.body.cached, false, '대상 언어가 다르면 다른 번역이다');
  assert.equal(w.b14.state.calls, 2);
});

// #2407 3단계: 번역 호출 지점에서 결과 나누기가 이름만으로 1씩 오른다. 원문·번역 결과는 넘기지 않고,
// 세기가 던져도 번역은 된다. 검증 오류(400)는 세지 않는다.
test('#2407 3단계 번역 계측: ok·cached·limited·unavailable·failed가 1씩 오른다', async () => {
  const recorded = [];
  const onUsage = (metric) => recorded.push(metric);
  const w = await translateWorld({ onUsage });
  assert.equal((await w.ask('bob', 'comment', 'cmt1')).status, 200);
  assert.equal((await w.ask('bob', 'comment', 'cmt1')).body.cached, true);
  assert.equal((await w.ask('dave', 'comment', 'cmt1')).body.cached, true);
  assert.deepEqual(recorded, ['translate_ok', 'translate_cached', 'translate_cached']);
  // 잘못된 요청은 세지 않는다.
  assert.equal((await w.post('bob', { source_kind: 'comment', source_id: 'cmt1', share_id: T_SHARE, target_lang: 'fr' })).status, 400);
  assert.equal(recorded.length, 3, '검증 오류는 번역 시도로 세지 않는다');

  recorded.length = 0;
  const limitedWorld = await translateWorld({ onUsage, b14: fakeB14({ mode: 'limited' }) });
  assert.equal((await limitedWorld.ask('bob', 'comment', 'cmt1')).status, 503);
  assert.deepEqual(recorded, ['translate_limited'], '창구 limited는 한도로 센다');

  recorded.length = 0;
  const unavailableWorld = await translateWorld({ onUsage, b14: fakeB14({ mode: 'unavailable' }) });
  assert.equal((await unavailableWorld.ask('bob', 'comment', 'cmt1')).status, 502);
  assert.deepEqual(recorded, ['translate_unavailable']);

  recorded.length = 0;
  const failedWorld = await translateWorld({ onUsage, b14: fakeB14({ mode: 'html' }) });
  assert.equal((await failedWorld.ask('bob', 'comment', 'cmt1')).status, 502);
  assert.deepEqual(recorded, ['translate_failed'], '형식 오류는 실패로 센다');

  recorded.length = 0;
  const offWorld = await translateWorld({ onUsage, enabled: false });
  assert.equal((await offWorld.ask('bob', 'comment', 'cmt1')).status, 503);
  assert.deepEqual(recorded, ['translate_unavailable'], '꺼진 스위치도 unavailable로 센다');

  // 로컬 하루 한도(free 10)에 걸린 요청도 한도로 센다.
  recorded.length = 0;
  const limitWorld = await translateWorld({ onUsage, comments: 11 });
  for (let i = 1; i <= 10; i += 1) assert.equal((await limitWorld.ask('bob', 'comment', 'cmt' + i)).status, 200);
  assert.equal((await limitWorld.ask('bob', 'comment', 'cmt11')).status, 429);
  assert.equal(recorded.filter((m) => m === 'translate_ok').length, 10);
  assert.deepEqual(recorded.at(-1), 'translate_limited');

  const joined = recorded.join(',');
  assert.ok(!joined.includes('Comment number') && !joined.includes('[ko]'), '원문·번역 결과가 세기에 실렸다');
  const throwing = await translateWorld({ onUsage: () => { throw new Error('counter down'); } });
  const out = await throwing.ask('bob', 'comment', 'cmt1');
  assert.equal(out.status, 200, '세기 실패가 번역을 막지 않는다');
  assert.equal(out.body.translated_text, '[ko] Comment number 1 says hello');
});

test('#2441 free는 하루 10회까지 새 번역이고 11번째는 429와 안내 — 저장된 번역은 한도 뒤에도 읽힌다, KST 날짜가 바뀌면 다시 열린다', async () => {
  const w = await translateWorld({ comments: 12 });
  for (let i = 1; i <= TRANSLATION_TIER_LIMITS.free; i += 1) assert.equal((await w.ask('bob', 'comment', 'cmt' + i)).status, 200, i + '번째');
  const blocked = await w.ask('bob', 'comment', 'cmt11');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'translation_limit');
  assert.equal(blocked.body.error.limit, 10);
  assert.equal(blocked.body.error.retryAfterSeconds, secondsUntilKstMidnight(T_NOW));
  assert.equal(blocked.headers['retry-after'], String(secondsUntilKstMidnight(T_NOW)));
  assert.match(blocked.body.error.message, /내일/);
  assert.equal(w.b14.state.calls, 10, '한도를 넘으면 B14를 부르지 않는다');
  assert.equal(w.repo.rows.size, 10, '막힌 요청의 대기 줄은 남지 않는다');
  const cached = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(cached.status, 200, '한도를 다 써도 이미 저장된 번역은 읽을 수 있다');
  assert.equal(cached.body.cached, true);
  assert.equal((await w.ask('dave', 'comment', 'cmt11')).status, 200, '한도는 계정별이다');
  w.clock.at += 13 * 60 * 60 * 1000; // KST 자정을 넘긴다
  assert.equal(kstDay(w.clock.at), '2026-12-11');
  assert.equal((await w.ask('bob', 'comment', 'cmt12')).status, 200, '다음 날은 다시 새 번역이 된다');
});

test('#2441 plus·pro는 테스트 기간 한도 없음(무제한), max·옛 beta 행·admin·ai_customer도 무제한이다', async () => {
  // 저장된 번역을 읽는 것은 세지 않으므로, 새 번역으로 잰다. 사용량을 옛 상한보다 훨씬 높게 심어도 막히지 않는다.
  for (const tier of ['plus', 'pro']) {
    const w = await translateWorld({ comments: 2 });
    const who = 'paid-' + tier;
    w.repo.setTier(who, tier);
    w.repo.usage.set([T_PRODUCT, kstDay(T_NOW), subjectHash(who)].join('\u0000'), { pending: 0, used: 9999 });
    assert.equal(TRANSLATION_TIER_LIMITS[tier], null, tier);
    assert.equal((await w.ask(who, 'comment', 'cmt1')).status, 200, tier + ' 첫 새 번역은 열린다');
    assert.equal((await w.ask(who, 'comment', 'cmt2')).status, 200, tier + ' 한도를 넘겨도 막히지 않는다');
    assert.equal(w.b14.state.calls, 2, tier + ': 두 새 번역 모두 불렸다');
    assert.deepEqual(await usedBy(w, who), { pending: 0, used: 9999 }, tier + '는 횟수를 세지 않는다(무제한)');
  }
  for (const [who, setup] of [['betty', (w) => w.repo.setTier('betty', 'beta')], ['maxy', (w) => w.repo.setTier('maxy', 'max')], ['root', () => {}], ['robot', () => {}]]) {
    const w = await translateWorld({ comments: 12, roles: { root: 'admin', robot: 'ai_customer' } });
    setup(w);
    for (let i = 1; i <= 12; i += 1) assert.equal((await w.ask(who, 'comment', 'cmt' + i)).status, 200, who + ' ' + i);
    assert.equal(w.b14.state.calls, 12, who + ': 새 번역 12번 모두 불렸다');
    assert.deepEqual(await usedBy(w, who), { pending: 0, used: 0 }, who + '는 횟수를 세지 않는다(무제한)');
  }
  // 만료된 등급은 free 한도다(이미 번역된 글은 세지 않으므로 새 세계에서 센다).
  const fresh = await translateWorld({ comments: 11 });
  fresh.repo.setTier('late', 'plus', new Date(T_NOW - 1));
  for (let i = 1; i <= 10; i += 1) assert.equal((await fresh.ask('late', 'comment', 'cmt' + i)).status, 200);
  assert.equal((await fresh.ask('late', 'comment', 'cmt11')).status, 429, '만료된 등급은 free 한도');
});

test('#2441 스위치가 꺼져 있으면 503 translate_off이고 B14를 부르지 않는다(기본값)', async () => {
  for (const options of [{ enabled: false }, { enabled: true, gatewayKey: '' }]) {
    const w = await translateWorld(options);
    const off = await w.ask('bob', 'comment', 'cmt1');
    assert.equal(off.status, 503);
    assert.equal(off.body.error.code, 'translate_off');
    assert.equal(w.b14.state.calls, 0);
    const status = await w.handler({ method: 'GET', path: '/api/text-translations/status', headers: {} });
    assert.deepEqual([status.status, status.body.enabled], [200, false], '로그인 없이도 켜짐 여부를 읽는다');
  }
  const on = await translateWorld();
  assert.equal((await on.handler({ method: 'GET', path: '/api/text-translations/status', headers: {} })).body.enabled, true);
  assert.equal((await on.ask(null, 'comment', 'cmt1')).status, 401, '번역 요청은 로그인이 필요하다');
  assert.equal((await on.handler({ method: 'GET', path: '/api/text-translations', headers: { account: 'bob' } })).status, 405);
  assert.equal(on.b14.state.calls, 0);
});

test('#2441 공개가 아닌 글은 거절한다 — 비공개 트리·숨긴 댓글·없는 글·남의 트리 번호', async () => {
  const w = await translateWorld({ comments: 2 });
  const momentId = w.tree.moments[1].id;
  assert.equal((await w.ask('bob', 'moment_title', momentId)).status, 200);
  assert.equal((await w.ask('bob', 'tree_title', w.tree.id)).body.translated_text, '[ko] Moonlit garden');
  assert.equal((await w.ask('bob', 'tree_title', 'other-tree')).status, 404, '다른 트리 번호는 거절');
  assert.equal((await w.ask('bob', 'moment_title', 'no-such-moment')).status, 404);
  assert.equal((await w.ask('bob', 'comment', 'no-such-comment')).status, 404);
  // 댓글을 숨기면(운영 숨김) 번역도 돌려주지 않는다 — 이미 저장된 번역이 있어도.
  await w.ask('bob', 'comment', 'cmt1');
  await w.communityRepo.deleteComment({ productId: T_PRODUCT, subjectId: 'root', commentId: 'cmt1', admin: true });
  assert.equal((await w.ask('bob', 'comment', 'cmt1')).status, 404, '숨긴 댓글은 저장된 번역도 읽을 수 없다');
  // 다른 공유 번호의 글로는 읽을 수 없다
  assert.equal((await w.ask('bob', 'comment', 'cmt2', { share_id: 'x'.repeat(24) })).status, 404);
  const calls = w.b14.state.calls;
  // 트리를 나만 보기로 바꾸면 403 — 저장된 번역이 있어도 읽을 수 없다
  await w.visibilityRepo.set({ productId: T_PRODUCT, subjectId: 'alice', treeId: w.tree.id, visibility: 'private' });
  for (const [kind, id] of [['tree_title', w.tree.id], ['moment_title', momentId], ['comment', 'cmt2']]) {
    const closed = await w.ask('bob', kind, id);
    assert.equal(closed.status, 403, kind);
    assert.equal(closed.body.error.code, 'share_private', kind);
  }
  assert.equal(w.b14.state.calls, calls, '거절된 요청은 B14를 부르지 않는다');
});

test('#2441 B14 요청 본문의 최상위 키는 Chat 약속 여섯 개 안에만 있다(#2528 user_tier 포함) — 남는 키 없음, 계정·글쓴이·공유 정보 없음', async () => {
  const PROMISED = ['user_hash', 'content_type', 'source_text', 'target_lang', 'source_lang', 'user_tier'];
  const w = await translateWorld();
  const response = await w.ask('bob', 'comment', 'cmt1', { text: '브라우저가 보낸 다른 글', source_hash: 'f'.repeat(64), author: 'carol', email: 'a@b.test' });
  assert.equal(response.status, 200);
  const [payload] = w.b14.state.payloads;
  assert.deepEqual(Object.keys(payload).filter((key) => !PROMISED.includes(key)), [], '약속 밖 키가 남았다(Chat 은 모르는 필드를 400으로 거절한다)');
  assert.deepEqual(Object.keys(payload).sort(), ['content_type', 'source_text', 'target_lang', 'user_hash', 'user_tier'], '모르면 source_lang 은 넣지 않는다');
  assert.equal(payload.user_tier, 'free', '일반 회원은 free 로 알린다(#2528)');
  for (const gone of ['mode', 'operation', 'request_id', 'prompt_version', 'locale', 'source_language', 'target_language', 'text']) assert.equal(gone in payload, false, gone + ' 는 보내지 않는다');
  assert.equal(payload.source_text, 'Comment number 1 says hello', '서버가 지금 다시 읽은 원문을 쓴다');
  assert.equal(payload.target_lang, 'ko');
  assert.equal(payload.content_type, 'comment');
  assert.match(payload.user_hash, /^[0-9a-f]{32,128}$/);
  assert.equal(payload.user_hash, assistUserHash('bob', 'proxy-secret-for-test'), '도우미 창구와 같은 HMAC 방식(요청한 사람의 요약값)');
  assert.notEqual(payload.user_hash, subjectHash('bob'), '비밀값이 있으면 그냥 SHA-256 이 아니다');
  const sent = JSON.stringify(payload);
  for (const secret of ['bob', 'carol', 'alice', T_PRODUCT, T_SHARE, 'test-key', 'cmt1', 'proxy-secret-for-test']) assert.equal(sent.includes(secret), false, secret + '는 요청 본문에 없다');
  assert.equal(w.b14.state.headers[0]['x-padiem-app-key'], 'test-key', '키는 머리말로만 간다');
  assert.equal(w.b14.state.headers[0]['x-padiem-app-id'], 'lovetree');
  assert.equal(JSON.stringify(w.logs).includes('says hello'), false, '로그에 원문을 남기지 않는다');
  // 글 종류: 제목(트리·순간)은 title, 댓글은 comment
  await w.ask('bob', 'tree_title', w.tree.id);
  await w.ask('bob', 'moment_title', w.tree.moments[1].id);
  assert.deepEqual(w.b14.state.payloads.map((p) => p.content_type), ['comment', 'title', 'title']);
  for (const p of w.b14.state.payloads) assert.deepEqual(Object.keys(p).filter((key) => !PROMISED.includes(key)), []);
  // 주소: 창구 주소에는 과제 경로를 붙이고, 이미 전체 주소면 그대로 쓴다
  assert.equal(w.b14.state.urls[0], 'https://translate.example/api/pilot/v1/tasks/translate');
  assert.equal(translateEndpoint('https://translate.example/'), 'https://translate.example/v1/tasks/translate');
  assert.equal(translateEndpoint('https://translate.example/v1/tasks/translate'), 'https://translate.example/v1/tasks/translate');
  const full = await translateWorld({ gatewayUrl: 'https://translate.example/v1/tasks/translate' });
  await full.ask('bob', 'comment', 'cmt1');
  assert.deepEqual(full.b14.state.urls, ['https://translate.example/v1/tasks/translate']);
  // 비밀값이 없으면 도우미 창구처럼 계정 요약 SHA-256(64자 16진수)을 쓴다
  const plain = await translateWorld({ userHashSecret: '' });
  await plain.ask('bob', 'comment', 'cmt1');
  assert.equal(plain.b14.state.payloads[0].user_hash, subjectHash('bob'));
});

test('#2441 B14 응답 네 가지: ok 만 저장·1회, unavailable·limited·400·형식 오류·주소 손실은 저장도 횟수도 없다', async () => {
  const w0 = await translateWorld();
  const ok = await w0.ask('bob', 'comment', 'cmt1');
  assert.deepEqual([ok.status, ok.body.source_language, ok.body.translated_text], [200, 'en', '[ko] Comment number 1 says hello']);
  assert.equal([...w0.repo.rows.values()].filter((row) => row.status === 'ready').length, 1, 'ok 는 캐시에 저장한다');
  assert.deepEqual(await usedBy(w0, 'bob'), { pending: 0, used: 1 }, 'ok 는 횟수를 1 센다');
  const expected = {
    unavailable: [502, 'translate_unavailable'], limited: [503, 'translate_limited'], 'bad-request': [502, 'translate_request_invalid'],
    http500: [502, 'translate_unavailable'], html: [502, 'translate_invalid_response'], 'no-lang': [502, 'translate_invalid_response']
  };
  for (const [mode, [status, code]] of Object.entries(expected)) {
    const w = await translateWorld({ b14: fakeB14({ mode }) });
    const failed = await w.ask('bob', 'comment', 'cmt1');
    assert.deepEqual([failed.status, failed.body.error.code], [status, code], mode);
    assert.equal(w.repo.rows.size, 0, mode + ': 대기·완료 줄이 남지 않는다(캐시하지 않는다)');
    assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 0 }, mode + ': 횟수를 세지 않는다');
    assert.equal(w.logs.at(-1).result, code, mode + ': 로그에는 결과 코드만');
    // 다시 누르면 새로 시도한다(실패를 기억하지 않는다)
    assert.equal((await w.ask('bob', 'comment', 'cmt1')).status, status, mode);
    // #2614: 닿지 못함·준비 안 됨(502)은 서버가 한 번 더 붙이므로 호출이 두 배다. 나머지는 한 번씩이다.
    assert.equal(w.b14.state.calls, mode === 'unavailable' || mode === 'http500' ? 4 : 2, mode);
  }
  const bad = await translateWorld({ b14: fakeB14({ mode: 'bad-request' }) });
  await bad.ask('bob', 'comment', 'cmt1');
  assert.deepEqual(bad.logs.at(-1).invalid, ['source_text:too_long'], '400 은 어느 칸이 왜 틀렸는지만 로그에 남긴다');
  // 원문 언어가 target 과 같으면 Chat 이 원문을 ok 로 돌려준다 — 그것도 저장하고 센다
  const same = await translateWorld({ b14: fakeB14({ mode: 'same-language' }) });
  const echoed = await same.ask('bob', 'comment', 'cmt1');
  assert.deepEqual([echoed.status, echoed.body.source_language, echoed.body.target_lang, echoed.body.translated_text], [200, 'ko', 'ko', 'Comment number 1 says hello']);
  assert.deepEqual(await usedBy(same, 'bob'), { pending: 0, used: 1 });
  assert.equal((await same.ask('dave', 'comment', 'cmt1')).body.cached, true, '원문을 돌려준 결과도 캐시된다');
  assert.equal(same.b14.state.calls, 1);
  const w = await translateWorld({ b14: fakeB14({ mode: 'drop-url' }), comments: 0 });
  await w.communityRepo.createComment({ productId: T_PRODUCT, commentId: 'link', shareId: T_SHARE, subjectId: 'carol', body: 'see https://example.com/a?x=1 now', clientKey: 'lk' });
  assert.equal((await w.ask('bob', 'comment', 'link')).status, 502, '원문 주소가 사라진 번역은 저장하지 않는다');
  assert.equal(w.repo.rows.size, 0);
  // 창구가 대답하지 않으면 기한에서 끊고 504 — 저장·횟수 모두 되돌린다.
  const hang = await translateWorld({ timeoutMs: 15, b14: { state: { calls: 0 }, fetchImpl: (_url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))) } });
  const slow = await hang.ask('bob', 'comment', 'cmt1');
  assert.deepEqual([slow.status, slow.body.error.code], [504, 'translate_timeout']);
  assert.equal(hang.repo.rows.size, 0);
  assert.deepEqual(await usedBy(hang, 'bob'), { pending: 0, used: 0 });
});

test('#2614 첫 번역 502: 창구가 잠깐 안 닿고 준비 안 됨이면 서버가 한 번 더 붙여 같은 요청에서 끝난다', async () => {
  for (const mode of ['unavailable-once', 'unreachable-once']) {
    const w = await translateWorld({ b14: fakeB14({ mode }) });
    const ok = await w.ask('bob', 'comment', 'cmt1');
    assert.equal(ok.status, 200, mode + ': 재시도로 성공한다');
    assert.equal(ok.body.translated_text, '[ko] Comment number 1 says hello', mode);
    assert.equal(w.b14.state.calls, 2, mode + ': 두 번 불렀다');
    assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 }, mode + ': 횟수는 한 번만 센다');
    assert.equal([...w.repo.rows.values()].filter((row) => row.status === 'ready').length, 1, mode + ': 저장한다');
  }
  // 두 번 다 실패하면 종전대로 502이고, 저장·횟수는 없다.
  const w = await translateWorld({ b14: fakeB14({ mode: 'unavailable' }) });
  const failed = await w.ask('bob', 'comment', 'cmt1');
  assert.deepEqual([failed.status, failed.body.error.code], [502, 'translate_unavailable']);
  assert.equal(w.b14.state.calls, 2, '재시도는 한 번만');
  assert.equal(w.repo.rows.size, 0);
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 0 });
});

test('#2441 트리·순간을 지우면 저장 직후 그 번역 행이 바로 지워진다 — 남은 글·남의 번역·댓글 번역은 그대로', async () => {
  const w = await translateWorld({ comments: 1 });
  const [first, second] = w.tree.moments;
  for (const [kind, id] of [['tree_title', w.tree.id], ['moment_title', first.id], ['moment_title', second.id], ['comment', 'cmt1']]) assert.equal((await w.ask('bob', kind, id)).status, 200, kind);
  assert.equal(w.repo.rows.size, 4);
  const stored = await w.workspace.read({ productId: T_PRODUCT, subjectId: 'alice' });
  const kept = { ...stored.state, trees: [{ ...w.tree, moments: w.tree.moments.filter((moment) => moment.id !== second.id) }] };
  // 순간 하나를 지운 저장 → 그 순간 번역만 사라진다
  await w.workspace.write({ productId: T_PRODUCT, subjectId: 'alice' }, { state: kept, expectedRevision: stored.revision, clientKey: 'delete-moment' });
  const left = [...w.repo.rows.values()].map((row) => row.sourceKind + ':' + row.sourceId).sort();
  assert.deepEqual(left, ['comment:cmt1', 'moment_title:' + first.id, 'tree_title:' + w.tree.id].sort());
  // 트리를 통째로 지운 저장 → 트리 제목·순간 번역이 사라지고, 댓글 번역(글쓴이가 따로 있다)은 그대로다
  const after = await w.workspace.read({ productId: T_PRODUCT, subjectId: 'alice' });
  await w.workspace.write({ productId: T_PRODUCT, subjectId: 'alice' }, { state: { ...after.state, trees: [] }, expectedRevision: after.revision, clientKey: 'delete-tree' });
  assert.deepEqual([...w.repo.rows.values()].map((row) => row.sourceKind), ['comment']);
  // 번역 행이 없는 글쓴이의 저장은 문서를 읽지 않고 끝난다
  assert.equal(await w.service.purgeDeletedWorkspaceSources({ subjectId: 'nobody' }), 0);
});

test('#2441 같은 글을 동시에 누르면 B14는 한 번만 불리고 나머지는 202 대기 — 끝나면 모두 같은 번역을 읽는다', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const w = await translateWorld({ b14: fakeB14({ gate }) });
  const first = w.ask('bob', 'comment', 'cmt1');
  await new Promise((resolve) => setTimeout(resolve, 20));
  const second = await w.ask('dave', 'comment', 'cmt1');
  assert.equal(second.status, 202);
  assert.equal(second.body.code, 'translation_pending');
  assert.deepEqual(await usedBy(w, 'dave'), { pending: 0, used: 0 }, '대기만 한 사람은 횟수를 쓰지 않는다');
  release();
  assert.equal((await first).status, 200);
  assert.equal(w.b14.state.calls, 1);
  const third = await w.ask('dave', 'comment', 'cmt1');
  assert.deepEqual([third.status, third.body.cached], [200, true]);
  assert.equal(w.b14.state.calls, 1);
});

test('#2441 임대(60초)가 지난 대기 줄은 다시 얻을 수 있다', async () => {
  const w = await translateWorld();
  const key = { productId: T_PRODUCT, authorSubjectId: 'carol', sourceKind: 'comment', sourceId: 'cmt1', sourceHash: sourceHashOf('x'), targetLang: 'ko', translatorVersion: TRANSLATOR_VERSION };
  assert.deepEqual(await w.repo.claim(key), { claimed: true });
  assert.deepEqual(await w.repo.claim(key), { claimed: false, state: 'pending' });
  w.clock.at += 61_000;
  assert.deepEqual(await w.repo.claim(key), { claimed: true });
});

test('#2441 원문이 바뀌면 옛 번역은 지워지고 새로 번역한다 — B14 응답을 기다리는 사이 바뀐 글은 저장하지 않는다', async () => {
  const w = await translateWorld();
  await w.ask('bob', 'comment', 'cmt1');
  assert.equal(w.repo.rows.size, 1);
  await w.communityRepo.updateComment({ productId: T_PRODUCT, commentId: 'cmt1', subjectId: 'carol', body: 'An edited comment now' });
  const fresh = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(fresh.body.cached, false);
  assert.equal(fresh.body.translated_text, '[ko] An edited comment now');
  assert.equal(w.repo.rows.size, 1, '옛 내용의 번역 줄은 지워졌다');
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const racing = await translateWorld({ b14: fakeB14({ gate }) });
  const pending = racing.ask('bob', 'comment', 'cmt1');
  await new Promise((resolve) => setTimeout(resolve, 20));
  await racing.communityRepo.updateComment({ productId: T_PRODUCT, commentId: 'cmt1', subjectId: 'carol', body: 'Changed while translating' });
  release();
  const lost = await pending;
  assert.equal(lost.status, 409);
  assert.equal(lost.body.error.code, 'translation_source_changed');
  assert.equal([...racing.repo.rows.values()].filter((row) => row.status === 'ready').length, 0, '바뀐 글의 옛 결과는 저장하지 않는다');
  assert.deepEqual(await usedBy(racing, 'bob'), { pending: 0, used: 1 }, 'B14는 이미 불렸으니 한 번으로 센다');
});

test('#2441 요청 확인: 알 수 없는 종류·언어·공유 번호, JSON이 아닌 요청, 이미 한국어인 글, 분당 횟수', async () => {
  const w = await translateWorld({ comments: 0, rateLimiter: createRateLimiter({ now: () => T_NOW }) });
  await w.communityRepo.createComment({ productId: T_PRODUCT, commentId: 'ko1', shareId: T_SHARE, subjectId: 'carol', body: '안녕하세요 반갑습니다 좋은 하루', clientKey: 'ko1' });
  await w.communityRepo.createComment({ productId: T_PRODUCT, commentId: 'en1', shareId: T_SHARE, subjectId: 'carol', body: 'English words here', clientKey: 'en1' });
  assert.equal((await w.ask('bob', 'moment_note', 'x')).status, 400, '1단계는 트리 제목·순간 제목·댓글만');
  assert.equal((await w.ask('bob', 'comment', 'en1', { target_lang: '' })).status, 400, '빈 대상 언어는 B14를 부르기 전에 거절한다');
  assert.equal((await w.ask('bob', 'comment', 'en1', { share_id: 'short' })).status, 400);
  assert.equal((await w.post('bob', '{}', { type: 'text/plain' })).status, 415);
  assert.equal((await w.post('bob', '{broken')).status, 400);
  const same = await w.ask('bob', 'comment', 'ko1');
  assert.deepEqual([same.status, same.body.error.code], [422, 'translation_same_language']);
  assert.equal(w.b14.state.calls, 0, '요청 확인에서 걸린 것은 B14를 부르지 않는다');
  assert.equal((await w.ask('bob', 'comment', 'ko1', { target_lang: 'en' })).status, 200, '한국어 글을 영어로는 번역한다');
  assert.equal((await w.ask('bob', 'comment', 'en1')).status, 200);
  let limited = 0;
  for (let i = 0; i < 40; i += 1) if ((await w.ask('bob', 'comment', 'en1')).status === 429) limited += 1;
  assert.ok(limited > 0, '저장된 번역을 읽는 요청도 분당 횟수를 센다(DB 보호)');
});

test('일반 창구 스위치가 꺼져 있으면 옛 전용 모드 경로가 그대로 돈다', async () => {
  const w = await translateWorld();
  const res = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(res.status, 200);
  assert.equal(w.b14.state.calls, 1, '옛 경로를 한 번 부른다');
  assert.equal(w.genericB14.state.calls, 0, '일반 창구는 부르지 않는다');
  assert.ok(w.b14.state.urls[0].endsWith('/v1/tasks/translate'));
});

test('일반 창구 번역: 성공하면 저장되고 지시문·형식·시도 번호가 계약대로 간다', async () => {
  const w = await translateWorld({ genericEnabled: true });
  const res = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(res.status, 200);
  assert.equal(res.body.translated_text, '[ko] Comment number 1 says hello');
  assert.equal(w.genericB14.state.calls, 1);
  assert.equal(w.b14.state.calls, 0, '옛 경로는 부르지 않는다');
  assert.ok(w.genericB14.state.urls[0].endsWith('/v1/tasks/generic'));
  assert.equal(genericTranslateEndpoint('https://generic.example/'), 'https://generic.example/v1/tasks/generic');
  const payload = w.genericB14.state.payloads[0];
  assert.equal(payload.system, TRANSLATE_SYSTEM_INSTRUCTION);
  assert.deepEqual(Object.keys(payload.messages[0]).sort(), ['content', 'role']);
  assert.equal(payload.messages[0].role, 'user');
  const inner = JSON.parse(payload.messages[0].content);
  assert.deepEqual(Object.keys(inner).sort(), ['content_type', 'source_text', 'target_lang']);
  assert.deepEqual(payload.response_schema.required, ['translated_text', 'detected_lang']);
  assert.equal(payload.first_content_ms, 30000);
  assert.match(payload.user_hash, /^[0-9a-f]{32,128}$/);
  assert.equal(w.genericB14.state.headers[0]['x-padiem-app-id'], 'lovetree');
  assert.equal(w.genericB14.state.headers[0]['x-padiem-app-key'], 'generic-test-key');
  assert.equal(w.logs.find((row) => row.result === 'ok')?.attemptId, 101);
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 });
});

test('일반 창구 오류는 종류별로 안내하고 저장·횟수 없이 한 번으로 끝낸다(422는 다시 보내지 않는다)', async () => {
  const cases = [
    ['bad-request', 400, 'translate_generic_invalid_request', '번역할 글을 확인해 주세요.'],
    ['format-failure', 502, 'translate_generic_format_failure', '번역 결과가 올바르지 않아요. 잠시 뒤 다시 시도해 주세요.'],
    ['bad-shape', 502, 'translate_generic_format_failure', '번역 결과가 올바르지 않아요. 잠시 뒤 다시 시도해 주세요.'],
    ['unavailable', 502, 'translate_generic_unavailable', '지금은 번역할 수 없어요.'],
    ['limited', 503, 'translate_limited', '지금은 번역할 수 없어요.']
  ];
  for (const [mode, status, code, message] of cases) {
    // 옛 길 설정이 없을 때 일반 창구 실패가 그대로 화면에 온다(5xx/timeout 되돌림은 아래 별도 시험).
    const w = await translateWorld({ genericEnabled: true, enabled: false, genericB14: fakeGenericB14({ mode }) });
    const res = await w.ask('bob', 'comment', 'cmt1');
    assert.deepEqual([res.status, res.body.error.code, res.body.error.message], [status, code, message], mode);
    assert.equal(w.genericB14.state.calls, 1, `${mode}: 한 번만 보내고 다시 보내지 않는다`);
    assert.equal(w.b14.state.calls, 0, mode);
    assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 0 }, mode);
    const ready = await w.repo.findReady({
      productId: T_PRODUCT, authorSubjectId: 'carol', sourceKind: 'comment', sourceId: 'cmt1',
      sourceHash: sourceHashOf('Comment number 1 says hello'), targetLang: 'ko', translatorVersion: TRANSLATOR_VERSION
    });
    assert.equal(ready, null, `${mode}: 실패는 저장하지 않는다`);
  }
});

test('일반 창구 시간이 초과하면 504로 안내한다', async () => {
  const w = await translateWorld({ genericEnabled: true, enabled: false, genericB14: fakeGenericB14({ mode: 'slow' }), genericTimeoutMs: 30 });
  const res = await w.ask('bob', 'comment', 'cmt1');
  assert.deepEqual([res.status, res.body.error.code, res.body.error.message], [504, 'translate_generic_timeout', '번역이 오래 걸려요. 잠시 뒤 다시 시도해 주세요.']);
  assert.equal(w.genericB14.state.calls, 1);
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 0 });
});

test('#2895 일반 창구 번역: 5xx·시간 초과는 옛 길 설정이 있으면 그 요청만 옛 길로 한 번 되돌린다', async () => {
  for (const mode of ['unavailable', 'slow']) {
    const w = await translateWorld({ genericEnabled: true, genericB14: fakeGenericB14({ mode }), genericTimeoutMs: 30 });
    const res = await w.ask('bob', 'comment', 'cmt1');
    assert.equal(res.status, 200, mode);
    assert.equal(res.body.translated_text, '[ko] Comment number 1 says hello', mode);
    assert.equal(w.genericB14.state.calls, 1, mode + ': 일반 창구는 한 번만');
    assert.equal(w.b14.state.calls, 1, mode + ': 옛 길은 한 번만');
    assert.ok(w.b14.state.urls[0].endsWith('/v1/tasks/translate'), mode + ': 옛 길로 되돌렸다');
    assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 }, mode + ': 성공 요청은 한 번만 센다');
  }
  // 되돌림 로그는 기능 이름과 이유만 남기고 값·키·주소·글 내용은 남기지 않는다.
  const lines = [];
  const original = console.warn;
  console.warn = (...args) => { lines.push(args); };
  try {
    const w = await translateWorld({ genericEnabled: true, genericB14: fakeGenericB14({ mode: 'unavailable' }) });
    assert.equal((await w.ask('bob', 'comment', 'cmt1')).status, 200);
  } finally { console.warn = original; }
  const line = lines.find((args) => String(args[0]).includes('[lovetree-ai-fallback]'));
  assert.ok(line, '되돌림 한 줄이 서버 로그에 남는다');
  assert.deepEqual(JSON.parse(line[1]), { feature: 'translate', reason: 'http_502' });
  const text = line.join(' ');
  assert.equal(text.includes('generic-test-key'), false);
  assert.equal(text.includes('translate.example'), false);
  assert.equal(text.includes('Comment number'), false);
});

test('#2895 일반 창구 번역: 4xx는 되돌리지 않고 옛 길이 없으면 그냥 실패한다', async () => {
  const bad = await translateWorld({ genericEnabled: true, genericB14: fakeGenericB14({ mode: 'bad-request' }) });
  const badRes = await bad.ask('bob', 'comment', 'cmt1');
  assert.equal(badRes.status, 400);
  assert.equal(badRes.body.error.code, 'translate_generic_invalid_request');
  assert.equal(bad.b14.state.calls, 0, '4xx는 옛 길로 되돌리지 않는다');

  const noOld = await translateWorld({ genericEnabled: true, enabled: false, genericB14: fakeGenericB14({ mode: 'unavailable' }) });
  const failed = await noOld.ask('bob', 'comment', 'cmt1');
  assert.equal(failed.status, 502);
  assert.equal(failed.body.error.code, 'translate_generic_unavailable');
  assert.equal(noOld.b14.state.calls, 0, '옛 길 설정이 없으면 옛 길을 부르지 않는다');
});

test('일반 창구: 글자 판별 언어가 대상과 같으면 모델을 부르지 않고 원문을 돌려준다', async () => {
  let calls = 0;
  const out = await requestGenericTranslation({
    url: 'https://generic.example', key: 'k', userHash: 'a'.repeat(64), contentType: 'comment',
    text: '今日はよい天気です', targetLanguage: 'ja',
    fetchImpl: async () => { calls += 1; throw new Error('호출하면 안 된다'); }
  });
  assert.equal(calls, 0);
  assert.deepEqual([out.sourceLanguage, out.translatedText, out.targetLanguage], ['ja', '今日はよい天気です', 'ja']);
});

test('일반 창구: 이름으로 쓴 대상 언어도 코드로 저장된다', async () => {
  const w = await translateWorld({ genericEnabled: true, genericB14: fakeGenericB14({ mode: 'resolve' }) });
  const res = await w.ask('bob', 'comment', 'cmt1', { target_lang: '스페인어' });
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.target_lang, res.body.target_lang_name, res.body.translated_text], ['es', '스페인어', '[es] Comment number 1 says hello']);
});

// ───────────────────────── #2501 AI 도우미 2단계: 트리 정리·소개글(JSON 모드) ─────────────────────────
import { createAssistJsonHandler, buildTidyRequest, buildReviewRequest, buildIntroRequest, pickIntroMoments, topVocabulary, normalizeTidyAnswer, TIDY_PATH, INTRO_PATH, IMPORT_PATH, REVIEW_PATH, TIDY_MOMENT_LIMIT, INTRO_MOMENT_LIMIT, BLURB_LIMITS } from '../server/ai-assist-json.js';

test('#2521 locale 위치: tree_tidy는 locale을 보내지 않고 tree_review는 최상위 자리(mode·user_hash 옆)에 둔다', () => {
  const tree = { id: 'rt-own', title: '봄날 트리', moments: [
    { id: 'm1', title: '봄날 무대', keywords: [], date: '2026-01-01', createdOrder: 1 },
    { id: 'm2', title: '두 번째 무대', keywords: ['노래:봄날'], date: '2026-01-02', createdOrder: 2 },
  ] };
  const tidy = buildTidyRequest({ subjectId: J_SUBJECT, tree, userHashSecret: '비밀' });
  assert.ok(tidy, '태그 없는 순간이 있어 본문을 만든다');
  assert.deepEqual(Object.keys(tidy.body).sort(), ['mode', 'tidy', 'user_hash'], 'tree_tidy 최상위 키');
  assert.equal(JSON.stringify(tidy.body).includes('"locale"'), false, 'tree_tidy는 locale을 어디에도 보내지 않는다');
  const review = buildReviewRequest({ subjectId: J_SUBJECT, tree, locale: 'en', userHashSecret: '비밀' });
  assert.ok(review);
  assert.equal(review.body.locale, 'en', 'tree_review locale은 mode·user_hash와 같은 최상위 자리');
  assert.equal('locale' in review.body.review, false, 'review 안에는 locale이 없다(Chat이 400으로 거절하던 자리)');
  assert.deepEqual(Object.keys(review.body).sort(), ['locale', 'mode', 'review', 'user_hash']);
  assert.equal(buildReviewRequest({ subjectId: J_SUBJECT, tree, locale: 'fr', userHashSecret: '비밀' }).body.locale, 'ko', '지원하지 않는 언어는 ko로');
});

test('import_sort는 로그인 회원 한도와 등급을 쓰고 파일·주소·날짜를 전달하지 않는다', async () => {
  const requests = [], rates = [];
  const handler = createAssistJsonHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: J_SUBJECT }), productId: PRODUCT,
    enabled: true, assistUrl: JSON_URL, assistKey: 'test',
    unlimited: { userTier: async subject => { assert.equal(subject, J_SUBJECT); return 'plus'; } },
    rateLimiter: { rate: async (...args) => rates.push(args) },
    fetchImpl: async (_, options) => {
      requests.push(JSON.parse(options.body));
      if (requests.length === 1) return Response.json({ error: { details: [{ field: 'user_tier', reason: 'unknown_field' }] } }, { status: 400 });
      return Response.json({ status: 'partial', repaired: { moved_to_other: 1 }, trees: [{ name: '기타', branches: [{ name: '기타', keys: ['v0'] }] }] });
    }
  });
  const body = { items: [{ key: 'v0', title: 'Song', channel: 'Singer', folder: 'Pop', url: 'https://example.org', date: '2024-01-01' }], file: 'NETSCAPE', user_tier: 'admin' };
  const result = await handler({ path: IMPORT_PATH, method: 'POST', body: JSON.stringify(body) });
  assert.equal(result.status, 200);
  assert.equal(result.body.status, 'partial');
  assert.deepEqual(result.body.repaired, { moved_to_other: 1 });
  assert.equal(rates.length, 1);
  assert.equal(requests[0].user_tier, 'plus');
  assert.equal(requests[1].user_tier, undefined);
  assert.equal(requests[1].mode, 'import_sort');
  assert.deepEqual(requests[1].import.items, [{ key: 'v0', title: 'Song', channel: 'Singer', folder: 'Pop' }]);
  assert.doesNotMatch(JSON.stringify(requests), /NETSCAPE|example\.org|2024-01-01/);
});
import { createUsageCounter, USAGE_METRICS } from '../server/usage-daily.js';

const J_SUBJECT = 'sub_assistjson01';
const J_OTHER = 'sub_assistjson02';
const NOTE_LONG = '가'.repeat(450);
const momentsFor = (count, tagged = 0) => Array.from({ length: count }, (_, i) => ({
  id: 'jm' + String(i + 1).padStart(3, '0'), parentId: i ? 'jm001' : null, title: i === 3 ? '제'.repeat(140) : '순간 ' + (i + 1),
  note: i === 3 ? NOTE_LONG : '메모 ' + (i + 1), keywords: i < tagged ? ['가수:에이', '노래:비'] : [], date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
  createdAt: '2026-01-01T00:00:' + String(i % 60).padStart(2, '0') + '.000Z', createdOrder: i + 1, emotion: '설렘', url: 'https://www.youtube.com/watch?v=abcdefghijk',
  mediaMetadata: { title: '영상 ' + (i + 1), channel: '채널 ' + (i % 3) }
}));
const jTrees = (overrides = {}) => [
  { id: 'jt-own', title: '내 트리', subject: '가수', moments: overrides.own || momentsFor(60, 5) },
  { id: 'jt-second', title: '둘째 트리', subject: '가수', moments: [{ id: 'js1', parentId: null, title: '다른 트리 순간', note: '', keywords: ['멤버:씨', '멤버:씨'] }] }
];
const JSON_URL = 'https://assist.example/api/pilot/v1/tasks/lovetree_assistant';
function fakeLane(answer = null) {
  const state = { calls: [], bodies: [], aborted: false };
  const fetchImpl = async (url, init) => {
    state.calls.push({ url: String(url), headers: init.headers });
    const body = JSON.parse(init.body);
    state.bodies.push(body);
    init.signal?.addEventListener?.('abort', () => { state.aborted = true; }, { once: true });
    const result = typeof answer === 'function' ? await answer(body, init) : answer;
    if (result instanceof Error) throw result;
    if (result?.__hang) await new Promise((resolve) => init.signal.addEventListener('abort', resolve, { once: true })).then(() => { throw new Error('aborted'); });
    return new Response(result?.raw ?? JSON.stringify(result?.json ?? { status: 'unavailable', tag_proposals: [], blurb_proposals: [] }), { status: result?.status ?? 200, headers: { 'content-type': 'application/json' } });
  };
  return { state, fetchImpl };
}
function jsonWorld({ trees = jTrees(), answer, enabled = true, authenticateAs = J_SUBJECT, timeoutMs = 5000, rateLimiter = null, unlimited = null, reviewEnabled = false, tierSupport = undefined } = {}) {
  const lane = fakeLane(answer);
  const usage = [];
  const logs = [];
  const loads = [];
  const writes = [];
  const handler = createAssistJsonHandler({
    authenticate: async () => { if (!authenticateAs) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId: PRODUCT, subjectId: authenticateAs }; },
    productId: PRODUCT, assistUrl: JSON_URL, assistKey: '시험키', enabled, userHashSecret: '비밀', fetchImpl: lane.fetchImpl, timeoutMs, rateLimiter, unlimited, reviewEnabled, tierSupport,
    // 저장 쪽 함수는 아예 받지 않는다 — 읽기 함수가 불린 횟수와 쓰기 흔적(writes)이 비어 있는지로 '제안만 한다'를 지킨다.
    loadTrees: async ({ subjectId }) => { loads.push(subjectId); return subjectId === J_SUBJECT ? trees : []; },
    onUsage: (metric) => usage.push(metric), log: (record) => logs.push(record)
  });
  const ask = (path, body, method = 'POST') => handler({ path, method, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { ask, lane, usage, logs, loads, writes };
}
const tidyAnswer = (ids, extra = {}) => ({ json: { status: 'ok', tag_proposals: ids.map((id) => ({ moment_id: id, tags: ['노래:에이', '무대:가요제'] })), ...extra } });

// #2528 후속(12-14 창5에서 페르소나 지은이 하루 20번 한도에 걸림): import_sort·캡처 상담과 달리
// tree_tidy·intro·tree_review 길은 user_tier를 싣지 않아 페르소나·Max도 창구에서 free로 읽혔다(upstream_limited).
test('#2528 도우미 JSON: 트리 정리·소개글·분류 점검에도 서버 등급을 싣는다(페르소나·Max·PADIEM 계정 잇기)', async () => {
  const cases = [
    ['러브트리 max 행', { admin: { roleFor: async () => null }, tierRepo: { tierFor: async () => ({ tier: 'max', expiresAt: null }) } }, 'max'],
    ['ai_customer 역할', { admin: { roleFor: async () => 'ai_customer' }, tierRepo: null }, 'max'],
    ['ai_customer 역할 + PADIEM free (계정 잇기 뒤)', { admin: { roleFor: async () => 'ai_customer' }, tierRepo: null, padiemTierReader: { tierFor: async () => ({ tier: 'free' }) } }, 'max'],
    ['PADIEM max만 (계정 잇기 뒤)', { admin: { roleFor: async () => null }, tierRepo: null, padiemTierReader: { tierFor: async () => ({ tier: 'max' }) } }, 'max'],
    ['plus 행', { admin: { roleFor: async () => null }, tierRepo: { tierFor: async () => ({ tier: 'plus', expiresAt: null }) } }, 'plus'],
    ['일반 회원', { admin: { roleFor: async () => null }, tierRepo: null }, 'free']
  ];
  for (const [label, spec, expected] of cases) {
    const unlimited = createUnlimitedResolver({ ...spec, productId: PRODUCT });
    const w = jsonWorld({
      unlimited, reviewEnabled: true,
      answer: (body) => body.mode === 'tree_tidy'
        ? tidyAnswer(body.tidy.moments.slice(0, 1).map((m) => m.id))
        : body.mode === 'intro'
          ? { json: { status: 'ok', blurb_proposals: [{ kind: 'tree_intro', text: '소개' }] } }
          : { json: { status: 'ok', findings: [], proposals: [] } }
    });
    assert.equal((await w.ask(TIDY_PATH, { tree_id: 'jt-own', user_tier: 'free' })).status, 200, label + ' 트리 정리');
    assert.equal((await w.ask(INTRO_PATH, { tree_id: 'jt-own' })).status, 200, label + ' 소개글');
    assert.equal((await w.ask(REVIEW_PATH, { tree_id: 'jt-own', locale: 'ko' })).status, 200, label + ' 분류 점검');
    assert.deepEqual(w.lane.state.bodies.map((b) => b.user_tier), [expected, expected, expected], label + ' — 브라우저가 보낸 등급은 쓰지 않고 서버 판정을 싣는다');
  }
  const broken = createUnlimitedResolver({
    admin: { roleFor: async () => { throw new Error('x'); } },
    tierRepo: { tierFor: async () => { throw new Error('y'); } }, productId: PRODUCT
  });
  const wBroken = jsonWorld({ unlimited: broken, answer: (body) => tidyAnswer(body.tidy.moments.slice(0, 1).map((m) => m.id)) });
  await wBroken.ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.equal(wBroken.lane.state.bodies[0].user_tier, 'free', '읽지 못하면 free로 닫는다');
  const plain = jsonWorld({ answer: (body) => tidyAnswer(body.tidy.moments.slice(0, 1).map((m) => m.id)) });
  await plain.ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.equal('user_tier' in plain.lane.state.bodies[0], false, '판정 도구가 없으면 옛 모양 그대로다');
});

test('#2528 도우미 JSON: 창구가 user_tier를 아직 모르면 필드 없이 한 번 다시 보내고 한동안 뺀다(트리 정리)', async () => {
  const unlimited = createUnlimitedResolver({ admin: { roleFor: async () => 'ai_customer' }, tierRepo: null, productId: PRODUCT });
  const w = jsonWorld({
    unlimited,
    answer: (body) => ('user_tier' in body
      ? { status: 400, raw: JSON.stringify({ error: { code: 'lovetree_request_invalid', details: [{ field: 'user_tier', reason: 'unknown_field' }] } }) }
      : tidyAnswer(body.tidy.moments.slice(0, 1).map((m) => m.id)))
  });
  assert.equal((await w.ask(TIDY_PATH, { tree_id: 'jt-own' })).status, 200, '구버전 창구에서도 된다');
  assert.equal((await w.ask(TIDY_PATH, { tree_id: 'jt-own' })).status, 200);
  assert.deepEqual(w.lane.state.bodies.map((b) => 'user_tier' in b), [true, false, false], '첫 시도만 싣고 거절 뒤에는 한동안 뺀다');
});

test('#2501 트리 정리 요청: 태그 없는 순간 40개 이하(오래된 순)·제목 100자·메모 300자·vocab 30개 이하만 보내고 주소·사진은 보내지 않는다', async () => {
  const w = jsonWorld({ answer: (body) => tidyAnswer(body.tidy.moments.slice(0, 2).map((m) => m.id)) });
  const res = await w.ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.equal(res.status, 200);
  const sent = w.lane.state.bodies[0];
  assert.deepEqual(Object.keys(sent).sort(), ['mode', 'tidy', 'user_hash']);
  assert.equal(sent.mode, 'tree_tidy');
  assert.equal(sent.user_hash, assistUserHash(J_SUBJECT, '비밀'), '원본 회원 번호가 아니라 HMAC 요약');
  assert.deepEqual(Object.keys(sent.tidy).sort(), ['limits', 'moments', 'tree', 'vocab']);
  assert.equal(sent.tidy.moments.length, TIDY_MOMENT_LIMIT, '태그 없는 순간이 55개여도 40개까지');
  assert.equal(sent.tidy.moments[0].id, 'jm006', '태그가 있는 앞 다섯 개는 빼고 오래된 순서로 고른다');
  assert.ok(sent.tidy.moments.every((m) => m.tags.length === 0), '태그 없는 순간만');
  const cut = sent.tidy.moments.find((m) => m.id === 'jm004');
  assert.equal(cut, undefined, '(jm004는 태그가 있는 순간이라 보내지 않는다)');
  const long = jsonWorld({ trees: jTrees({ own: momentsFor(10, 0) }), answer: (body) => tidyAnswer([body.tidy.moments[0].id]) });
  await long.ask(TIDY_PATH, { tree_id: 'jt-own' });
  const longMoment = long.lane.state.bodies[0].tidy.moments.find((m) => m.id === 'jm004');
  assert.equal(Array.from(longMoment.title).length, 100, '제목은 100자로 자른다');
  assert.equal(Array.from(longMoment.note).length, 300, '메모는 300자로 자른다');
  assert.ok(sent.tidy.vocab.length <= 30 && sent.tidy.vocab.includes('가수:에이') && sent.tidy.vocab.includes('멤버:씨'), 'vocab은 이 회원의 모든 트리에서 자주 쓴 태그 상위');
  assert.deepEqual(sent.tidy.limits, { max_tags_per_moment: 3, tag_max_chars: 24 });
  assert.deepEqual(sent.tidy.tree, { id: 'jt-own', name: '내 트리' });
  const text = JSON.stringify(sent);
  assert.ok(!text.includes('youtube.com'), '영상 주소는 보내지 않는다');
  assert.ok(text.includes('영상 7') && text.includes('채널'), '영상 제목·채널은 보낸다(순간을 이해하는 데 쓴다)');
  assert.deepEqual(w.lane.state.calls[0].headers['x-padiem-app-id'], 'lovetree');
  assert.equal(w.lane.state.calls[0].url, JSON_URL);
  assert.equal(res.body.considered, 40);
  assert.equal(res.body.remaining, 15, '못 본 순간 수를 알려 준다(다음에 이어서 정리)');
});

test('#2501 소개글 요청: 대표 순간 20개 이하·처음과 마지막 포함·글 상한·이름 200자·top_tags 10개 이하·세 종류 요청', async () => {
  const many = momentsFor(80, 0).map((m, i) => ({ ...m, keywords: i % 2 ? ['태그' + (i % 17)] : [] }));
  const w = jsonWorld({ trees: jTrees({ own: many }), answer: { json: { status: 'ok', blurb_proposals: [{ kind: 'tree_intro', text: '소개' }, { kind: 'book_opening', text: '첫 장' }, { kind: 'share_line', text: '한 줄' }] } } });
  const res = await w.ask(INTRO_PATH, { tree_id: 'jt-own' });
  assert.equal(res.status, 200);
  const sent = w.lane.state.bodies[0];
  assert.deepEqual(Object.keys(sent).sort(), ['intro', 'mode', 'user_hash']);
  assert.deepEqual(sent.intro.kinds, ['tree_intro', 'book_opening', 'share_line']);
  assert.equal(sent.intro.moments.length, INTRO_MOMENT_LIMIT);
  assert.ok(sent.intro.moments.some((m) => m.id === 'jm001') && sent.intro.moments.some((m) => m.id === 'jm080'), '처음과 마지막 순간은 늘 들어간다');
  assert.equal(sent.intro.tree.moment_count, 80);
  assert.ok(sent.intro.tree.top_tags.length <= 10);
  assert.ok(sent.intro.moments.every((m) => Array.from(m.note).length <= 300 && Array.from(m.title).length <= 100));
  assert.deepEqual(Object.keys(sent.intro.moments[0]).sort(), ['date', 'id', 'note', 'tags', 'title']);
  const ids = sent.intro.moments.map((m) => m.id);
  assert.deepEqual(ids, [...ids].sort(), '시간 순서로 보낸다');
  assert.deepEqual(pickIntroMoments({ moments: momentsFor(7) }).length, 7, '순간이 적으면 모두');
});

test('#2501 제안만 하고 저장하지 않는다 · 다른 사람 트리는 거절 · 로그인 필요 · 꺼져 있으면 503 · 요청 모양 검사', async () => {
  const w = jsonWorld({ answer: (body) => tidyAnswer([body.tidy.moments[0].id]) });
  const ok = await w.ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.equal(ok.status, 200);
  assert.deepEqual(w.writes, [], '저장 호출 0');
  assert.deepEqual(w.loads, [J_SUBJECT], '읽기는 로그인한 본인 문서 한 번');
  assert.equal(Object.keys(createAssistJsonHandler).length, 0);
  const other = jsonWorld({ authenticateAs: J_OTHER, answer: tidyAnswer(['jm006']) });
  const denied = await other.ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.deepEqual([denied.status, denied.body.error.code], [404, 'tree_not_found'], '다른 사람의 트리 번호는 본인 문서에 없어 찾지 못한다');
  assert.equal(other.lane.state.calls.length, 0, '거절된 요청은 창구를 부르지 않는다');
  assert.equal((await jsonWorld({ authenticateAs: null }).ask(TIDY_PATH, { tree_id: 'jt-own' })).status, 401);
  const off = jsonWorld({ enabled: false });
  assert.deepEqual([(await off.ask(INTRO_PATH, { tree_id: 'jt-own' })).status, off.lane.state.calls.length], [503, 0]);
  assert.equal((await w.ask(TIDY_PATH, {}, 'GET')).status, 405);
  assert.equal((await w.ask(TIDY_PATH, '{broken')).status, 400);
  assert.equal((await w.ask(TIDY_PATH, { tree_id: '../x y' })).status, 400);
  assert.equal((await w.ask('/api/ai-assist/nope', { tree_id: 'jt-own' })).status, 404);
  const empty = jsonWorld({ trees: jTrees({ own: momentsFor(6, 6) }), answer: tidyAnswer([]) });
  const nothing = await empty.ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.deepEqual([nothing.status, nothing.body.status, empty.lane.state.calls.length, empty.usage], [200, 'nothing', 0, []], '태그 없는 순간이 없으면 창구도 장부도 쓰지 않는다');
});

test('#2501 창구 답 처리: ok·partial·limited·unavailable·400·시간 초과·연결 실패·깨진 답 — 모두 한 줄 안내로 끝나고 화면을 막지 않는다', async () => {
  const run = async (answer, path = TIDY_PATH, extra = {}) => { const w = jsonWorld({ answer, ...extra }); const res = await w.ask(path, { tree_id: 'jt-own' }); return { res, w }; };
  const ok = await run((b) => tidyAnswer([b.tidy.moments[0].id, b.tidy.moments[1].id]));
  assert.deepEqual([ok.res.body.status, ok.res.body.proposals.length, ok.w.usage], ['ok', 2, ['assist_tree_tidy']]);
  const partial = await run((b) => ({ json: { status: 'partial', tag_proposals: [{ moment_id: b.tidy.moments[0].id, tags: ['노래:에이'] }] } }));
  assert.deepEqual([partial.res.body.status, partial.res.body.proposals.length, partial.w.usage], ['partial', 1, ['assist_tree_tidy']], 'partial은 정상 제안으로 센다');
  const limited = await run({ json: { status: 'limited', tag_proposals: [] } });
  assert.deepEqual([limited.res.status, limited.res.body.status, limited.w.usage], [200, 'limited', ['assist_tree_tidy_limit']]);
  const unavailable = await run({ json: { status: 'unavailable', tag_proposals: [] } }, INTRO_PATH);
  assert.deepEqual([unavailable.res.body.status, unavailable.w.usage], ['unavailable', ['assist_intro_unavailable']]);
  const invalid = await run({ status: 400, json: { error: { code: 'lovetree_request_invalid', details: [{ field: 'tidy.moments[3].title', reason: 'too_long' }] } } });
  assert.deepEqual([invalid.res.status, invalid.res.body.error.code, invalid.w.usage], [502, 'assist_request_invalid', ['assist_tree_tidy_failed']]);
  assert.deepEqual(invalid.w.logs[0].invalid, ['tidy.moments[3].title:too_long'], '틀린 칸 이름만 남긴다');
  const down = await run({ status: 503, json: {} });
  assert.deepEqual([down.res.status, down.res.body.error.code, down.w.usage], [502, 'assist_unreachable', ['assist_tree_tidy_failed']]);
  const broken = await run({ raw: 'not json' }, INTRO_PATH);
  assert.deepEqual([broken.res.status, broken.res.body.error.code, broken.w.usage], [502, 'assist_invalid_response', ['assist_intro_failed']]);
  const refused = await run(new Error('connect refused'));
  assert.deepEqual([refused.res.status, refused.res.body.error.code], [502, 'assist_unreachable']);
  const slow = await run({ __hang: true }, TIDY_PATH, { timeoutMs: 40 });
  assert.deepEqual([slow.res.status, slow.res.body.error.code, slow.w.lane.state.aborted, slow.w.usage], [504, 'assist_timeout', true, ['assist_tree_tidy_failed']], '기한이 지나면 창구 호출을 끊는다');
  const off = await jsonWorld({ enabled: false }).ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.equal(off.body.error.code, 'assist_off');
});

test('#2501 창구 답을 다시 검사한다: 요청 밖 순간·24자 넘는 태그·중복·종류 밖·상한 넘는 글은 버리거나 잘라 partial로 낮춘다', async () => {
  const tidy = await jsonWorld({ answer: () => ({ json: { status: 'ok', tag_proposals: [
    { moment_id: 'jm006', tags: ['노래:에이', '노래:에이', 'x'.repeat(30), '무대:가요제', '감정:설렘', '네번째'] },
    { moment_id: 'not-sent', tags: ['안 보낸 순간'] }, { moment_id: 'jm007', tags: [] }, { moment_id: 'jm006', tags: ['중복 순간'] }
  ] } }) }).ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.equal(tidy.body.status, 'partial');
  assert.deepEqual(tidy.body.proposals, [{ moment_id: 'jm006', tags: ['노래:에이', '무대:가요제', '감정:설렘'] }], '순간당 3개까지·요청 밖 순간과 중복·빈 제안은 버린다');
  const intro = await jsonWorld({ answer: () => ({ json: { status: 'ok', blurb_proposals: [
    { kind: 'share_line', text: '줄'.repeat(120) }, { kind: 'tree_intro', text: '  소개  ' }, { kind: 'cover_line', text: '모르는 종류' }, { kind: 'share_line', text: '둘째' }
  ] } }) }).ask(INTRO_PATH, { tree_id: 'jt-own' });
  assert.deepEqual(intro.body.proposals, [{ kind: 'share_line', text: '줄'.repeat(BLURB_LIMITS.share_line) }, { kind: 'tree_intro', text: '소개' }]);
  assert.equal(intro.body.status, 'partial');
  const none = await jsonWorld({ answer: { json: { status: 'ok', tag_proposals: [{ moment_id: 'not-sent', tags: ['가'] }] } } }).ask(TIDY_PATH, { tree_id: 'jt-own' });
  assert.equal(none.body.status, 'nothing', '#2983: 정상 배열이지만 검사 뒤 제안이 하나도 없으면 정리할 곳 없음(nothing)');
});

test('#2646 unavailable 이유 한 단어: upstream_unavailable·empty·shape·upstream_400·upstream_503·timeout·unreachable', async () => {
  const run = async (answer, path = TIDY_PATH, extra = {}) => { const w = jsonWorld({ answer, ...extra }); const res = await w.ask(path, { tree_id: 'jt-own' }); return { res, w }; };
  const upstream = await run({ json: { status: 'unavailable', tag_proposals: [] } });
  assert.deepEqual([upstream.res.body.status, upstream.w.logs[0].result, upstream.w.logs[0].reason], ['unavailable', 'unavailable', 'upstream_unavailable']);
  const emptyList = await run({ json: { status: 'ok', tag_proposals: [] } });
  assert.deepEqual([emptyList.res.body.status, emptyList.w.logs[0].reason], ['nothing', 'empty'], '#2983: 정상 배열 0개는 unavailable 이 아니라 nothing');
  assert.ok(emptyList.res.body.considered > 0 && Number.isInteger(emptyList.res.body.remaining), '검사한 순간 수를 함께 알린다');
  const missingField = await run({ json: { status: 'ok' } });
  assert.deepEqual([missingField.res.body.status, missingField.w.logs[0].reason], ['unavailable', 'shape']);
  const longTags = await run((b) => ({ json: { status: 'ok', tag_proposals: [{ moment_id: b.tidy.moments[0].id, tags: ['x'.repeat(30)] }] } }));
  assert.deepEqual([longTags.res.body.status, longTags.w.logs[0].reason], ['nothing', 'empty'], '24자를 넘는 태그만 오면 버려져 nothing');
  const wrongIds = await run({ json: { status: 'ok', tag_proposals: [{ moment_id: 'not-sent', tags: ['가'] }] } });
  assert.equal(wrongIds.w.logs[0].reason, 'empty');
  const introUpstream = await run({ json: { status: 'unavailable', blurb_proposals: [] } }, INTRO_PATH);
  assert.equal(introUpstream.w.logs[0].reason, 'upstream_unavailable');
  const badRequest = await run({ status: 400, json: { error: { code: 'lovetree_request_invalid', details: [{ field: 'tidy.moments[0].id', reason: 'invalid' }] } } });
  assert.deepEqual([badRequest.res.body.error.code, badRequest.w.logs[0].reason, badRequest.w.logs[0].invalid], ['assist_request_invalid', 'upstream_400', ['tidy.moments[0].id:invalid']]);
  const serverError = await run({ status: 503, json: {} });
  assert.deepEqual([serverError.res.body.error.code, serverError.w.logs[0].reason], ['assist_unreachable', 'upstream_503']);
  const broken = await run({ raw: 'not json' });
  assert.deepEqual([broken.res.body.error.code, broken.w.logs[0].reason], ['assist_invalid_response', 'shape']);
  const refused = await run(new Error('connect refused'));
  assert.deepEqual([refused.res.body.error.code, refused.w.logs[0].reason], ['assist_unreachable', 'unreachable']);
  const slow = await run({ __hang: true }, TIDY_PATH, { timeoutMs: 40 });
  assert.deepEqual([slow.res.body.error.code, slow.w.logs[0].reason], ['assist_timeout', 'timeout']);
  const ok = await run((b) => tidyAnswer([b.tidy.moments[0].id]));
  assert.deepEqual([ok.res.body.status, ok.res.body.proposals.length, ok.w.logs[0].result, ok.w.logs[0].reason], ['ok', 1, 'ok', undefined], '정상 제안은 그대로 나온다');
  const allLogs = [upstream, emptyList, missingField, longTags, badRequest, broken].map((r) => JSON.stringify(r.w.logs)).join(' ');
  assert.ok(!allLogs.includes('메모') && !allLogs.includes('순간 '), '이유 기록에도 순간 글은 없다');
});

test('#2646 정리 제안 버림 이유: 길마다 개수·id 형식 차이 통과·요청 밖 id 유지', () => {
  const req = { sentIds: ['jm006', 'jm007', '12345', 'Ab1', 'aB1'] };
  const mixed = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 12345, tags: ['가'] },
    { moment_id: ' jm006 ', tags: ['나'] },
    { moment_id: 'JM007', tags: ['다'] },
    { moment_id: 'not-sent', tags: ['라'] },
    { moment_id: 99999, tags: ['마'] },
    { moment_id: null, tags: ['바'] },
    { moment_id: 'moment:jm006', tags: ['사'] }
  ] }, req);
  assert.deepEqual(mixed.proposals, [
    { moment_id: '12345', tags: ['가'] },
    { moment_id: 'jm006', tags: ['나'] },
    { moment_id: 'jm007', tags: ['다'] }
  ], '숫자·앞뒤 공백·대소문자만 다른 id는 보낸 id로 맞춘다');
  assert.deepEqual(mixed.droppedByReason, { unknown_id: 4 }, '요청 밖 id·형식 깨짐·접두사는 여전히 버린다');
  assert.deepEqual([mixed.dropped, mixed.trimmed], [4, true]);

  const ambiguous = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 'AB1', tags: ['가'] },
    { moment_id: 'Ab1', tags: ['나'] }
  ] }, req);
  assert.deepEqual(ambiguous.proposals, [{ moment_id: 'Ab1', tags: ['나'] }], '대소문자가 겹치면 정확히 맞는 것만 통과');
  assert.deepEqual(ambiguous.droppedByReason, { unknown_id: 1 });

  const tags = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 'jm006', tags: ['가', '가', '  ', 42, 'x'.repeat(25), '나', '다', '라', '마'] }
  ] }, req);
  assert.deepEqual(tags.proposals, [{ moment_id: 'jm006', tags: ['가', '나', '다'] }]);
  assert.deepEqual(tags.droppedByReason, { duplicate_tag: 1, empty_tag: 2, tag_too_long: 1, tag_over_limit: 2 });
  assert.equal(tags.dropped, 6);
  assert.equal(tags.trimmed, false, '태그만 버려 제안이 남으면 trimmed는 종전대로 켜지 않는다');

  const tooLongOnly = normalizeTidyAnswer({ tag_proposals: [{ moment_id: 'jm006', tags: ['x'.repeat(30)] }] }, req);
  assert.deepEqual(tooLongOnly.proposals, []);
  assert.deepEqual(tooLongOnly.droppedByReason, { tag_too_long: 1, no_valid_tags: 1 }, '24자 넘는 태그는 자르지 않고 버리고 이유로 남긴다');

  const emptyTags = normalizeTidyAnswer({ tag_proposals: [{ moment_id: 'jm006', tags: [] }] }, req);
  assert.deepEqual(emptyTags.droppedByReason, { no_valid_tags: 1 });

  const duplicate = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 'jm006', tags: [] },
    { moment_id: 'jm006', tags: ['가'] },
    { moment_id: ' JM006 ', tags: ['나'] }
  ] }, req);
  assert.deepEqual(duplicate.proposals, [{ moment_id: 'jm006', tags: ['가'] }], '쓸 태그가 없던 첫 제안은 뒤 제안을 막지 않는다');
  assert.deepEqual(duplicate.droppedByReason, { no_valid_tags: 1, duplicate_moment: 1 });

  const clean = normalizeTidyAnswer({ tag_proposals: [{ moment_id: 'jm006', tags: ['가'] }] }, req);
  assert.deepEqual([clean.trimmed, clean.dropped, clean.droppedByReason], [false, 0, {}]);
});

test('#2646 tree_tidy 로그 dropped: 이유별 개수만 남고 태그·id 원문은 없다', async () => {
  const run = async (answer, extra = {}) => { const w = jsonWorld({ answer, ...extra }); const res = await w.ask(TIDY_PATH, { tree_id: 'jt-own' }); return { res, w }; };
  const mixed = await run(() => ({ json: { status: 'ok', tag_proposals: [
    { moment_id: 'jm006', tags: ['비밀태그하나', '비밀태그하나', 'x'.repeat(30)] },
    { moment_id: 'not-sent-secret', tags: ['비밀태그둘'] },
    { moment_id: 'jm007', tags: ['y'.repeat(30)] }
  ] } }));
  assert.equal(mixed.res.body.status, 'partial');
  assert.deepEqual(mixed.w.logs[0].dropped, { duplicate_tag: 1, tag_too_long: 2, unknown_id: 1, no_valid_tags: 1 });
  const logText = JSON.stringify(mixed.w.logs);
  assert.ok(!logText.includes('비밀태그') && !logText.includes('not-sent-secret') && !logText.includes('jm006'), '로그에 태그 원문·순간 id가 없다');

  const gone = await run({ json: { status: 'ok', tag_proposals: [{ moment_id: 'not-sent', tags: ['가'] }] } });
  assert.deepEqual([gone.res.body.status, gone.w.logs[0].reason, gone.w.logs[0].dropped], ['nothing', 'empty', { unknown_id: 1 }], '#2983: 버린 이유별 개수는 그대로 남고 응답만 nothing');

  const numericTrees = [{ id: 'jt-own', title: '내 트리', moments: [{ id: '12345', parentId: null, title: '숫자 순간', note: '', keywords: [], date: '2026-01-01' }] }];
  const numeric = await run({ json: { status: 'ok', tag_proposals: [{ moment_id: 12345, tags: ['가'] }] } }, { trees: numericTrees });
  assert.deepEqual(numeric.res.body.proposals, [{ moment_id: '12345', tags: ['가'] }], '숫자로 온 id가 문자열 id와 맞는다');
  assert.deepEqual(numeric.w.logs[0].dropped, {});

  const oneEach = [
    await run((b) => tidyAnswer([b.tidy.moments[0].id])),
    await run({ status: 503, json: {} }),
    await run({ json: { status: 'limited', tag_proposals: [] } })
  ];
  for (const one of oneEach) assert.deepEqual(one.w.logs[0].dropped, {}, '버릴 제안이 없으면 빈 객체로 남긴다');
});

test('#2501 장부 이름·분당 횟수·본문 없음: metric 이름이 usage-daily에 있고 세어지며, 로그에는 글이 남지 않는다', async () => {
  const names = ['assist_tree_tidy', 'assist_tree_tidy_failed', 'assist_tree_tidy_unavailable', 'assist_tree_tidy_limit', 'assist_intro', 'assist_intro_failed', 'assist_intro_unavailable', 'assist_intro_limit'];
  for (const name of names) assert.ok(USAGE_METRICS.includes(name), name);
  const counter = createUsageCounter({ repo: null });
  for (const name of names) assert.equal(counter.record(name, 1), 1, name + '은 세어진다');
  assert.equal(counter.pendingCount(), names.length);
  const w = jsonWorld({ answer: (b) => tidyAnswer([b.tidy.moments[0].id]), rateLimiter: createRateLimiter({ now: () => 1_000_000 }) });
  const results = [];
  for (let i = 0; i < 12; i += 1) results.push((await w.ask(TIDY_PATH, { tree_id: 'jt-own' })).status);
  assert.deepEqual([results.filter((s) => s === 200).length, results.filter((s) => s === 429).length], [10, 2], '회원마다 분당 10번까지');
  assert.equal(w.usage.length, 10, '막힌 요청은 장부에 쓰지 않는다');
  const logText = JSON.stringify(w.logs);
  assert.ok(!logText.includes('메모') && !logText.includes('순간 7') && !logText.includes('에이'), '로그에는 순간 글·태그가 없다');
  assert.deepEqual(topVocabulary([{ moments: [{ keywords: ['b', 'a', 'a'] }, { keywords: ['c'] }] }], 2), ['a', 'b']);
  assert.ok(buildTidyRequest({ subjectId: J_SUBJECT, tree: { id: 't1', title: 'x', moments: [] } }) === null && buildIntroRequest({ subjectId: J_SUBJECT, tree: { id: 't1', moments: [] } }) === null);
});
test('#2530 대상 언어 입력 다듬기: 코드·이름·빈 값·긴 값', () => {
  assert.deepEqual(normalizeTargetLangInput('JA'), { text: 'ja', code: 'ja' });
  assert.deepEqual(normalizeTargetLangInput(' 한국어 '), { text: '한국어', code: null });
  assert.deepEqual(normalizeTargetLangInput('스페인어'), { text: '스페인어', code: null });
  assert.equal(normalizeTargetLangInput(''), null);
  assert.equal(normalizeTargetLangInput('   '), null);
  assert.equal(normalizeTargetLangInput('x'.repeat(61)), null);
  assert.equal(normalizeTargetLangInput(123), null);
  assert.equal(normalizeTargetLangInput(null), null);
});

test('#2530 이름으로 고른 언어는 코드로 저장되고, 같은 코드는 캐시를 같이 쓴다', async () => {
  const w = await translateWorld({ b14: fakeB14({ mode: 'resolve' }) });
  const first = await w.ask('bob', 'comment', 'cmt1', { target_lang: '스페인어' });
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.target_lang, first.body.target_lang_name, first.body.cached], ['es', 'Español', false]);
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 }, '새 번역 한 번 = 1회');
  const byCode = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'es' });
  assert.equal(byCode.body.cached, true, '코드로 물으면 같은 저장본을 읽는다');
  assert.equal(w.b14.state.calls, 1, '코드 경로는 B14를 다시 부르지 않는다');
  const againTyped = await w.ask('bob', 'comment', 'cmt1', { target_lang: '스페인어' });
  assert.equal(againTyped.body.cached, true, '이름으로 다시 물어도 코드 저장본을 돌려준다');
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 }, '저장본 재사용은 횟수를 세지 않는다');
  const japanese = await w.ask('bob', 'comment', 'cmt1', { target_lang: '일본어로' });
  assert.deepEqual([japanese.body.target_lang, japanese.body.cached], ['ja', false], '언어별로 저장본이 갈린다');
});

test('#3000 번역 대상 언어 pt: 포르투갈어 코드를 받고, 같은 코드는 저장본을 다시 쓴다', async () => {
  const w = await translateWorld({ b14: fakeB14({ mode: 'resolve' }) });
  const first = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'pt' });
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.target_lang, first.body.cached], ['pt', false], 'pt 는 서버가 받는 대상 언어다');
  const again = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'pt' });
  assert.equal(again.body.cached, true, '같은 pt 번역은 저장본을 읽는다');
  assert.equal(w.b14.state.calls, 1, 'B14 를 다시 부르지 않는다');
  const korean = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'ko' });
  assert.deepEqual([korean.status, korean.body.target_lang], [200, 'ko'], '다른 언어는 그대로 받는다');
});

test('#2530 모르는 이름은 400 translation_unknown_language이고 횟수도 세지 않는다', async () => {
  const w = await translateWorld({ b14: fakeB14({ mode: 'resolve' }) });
  const bad = await w.ask('bob', 'comment', 'cmt1', { target_lang: '해적 말투' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'translation_unknown_language');
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 0 });
  assert.equal([...w.repo.rows.values()].filter((row) => row.status === 'ready').length, 0, '저장하지 않는다');
});

// ---- #2528 B14 창구에 실는 user_tier (대표 결정 12-11 04:54: free·plus·pro·max·admin) ----

test('#2528 번역: B14에는 서버가 회원 정보로 정한 user_tier 를 싣고, 브라우저가 보낸 값은 쓰지 않는다', async () => {
  const roles = { root: 'admin', robot: 'ai_customer' };
  const expected = [['bob', 'free'], ['root', 'admin'], ['robot', 'max'], ['betty', 'max'], ['plusy', 'plus']];
  for (const [who, tier] of expected) {
    const w = await translateWorld({ roles });
    w.repo.setTier('betty', 'beta');
    w.repo.setTier('plusy', 'plus');
    const response = await w.ask(who, 'comment', 'cmt1', { user_tier: 'admin', userTier: 'admin', tier: 'admin' });
    assert.equal(response.status, 200, who);
    assert.equal(w.b14.state.payloads[0].user_tier, tier, who + ' → ' + tier);
  }
  // 만료된 옛 beta 행은 free 다.
  const old = await translateWorld();
  old.repo.setTier('late', 'beta', new Date(T_NOW - 1));
  await old.ask('late', 'comment', 'cmt1');
  assert.equal(old.b14.state.payloads[0].user_tier, 'free');
});

test('#2528 번역: B14가 user_tier 를 아직 모르면 필드 없이 한 번 다시 보내고, 한동안은 처음부터 빼며, 시간이 지나면 다시 싣는다', async () => {
  const b14 = fakeB14({ mode: 'tier-unknown' });
  const w = await translateWorld({ comments: 3, b14 });
  const sent = () => b14.state.payloads.map((payload) => 'user_tier' in payload);
  assert.equal((await w.ask('bob', 'comment', 'cmt1')).status, 200, '구버전 창구에서도 번역은 된다');
  assert.deepEqual(sent(), [true, false], '첫 시도는 필드를 싣고, 거절되면 필드 없이 한 번 다시 보낸다');
  assert.equal((await w.ask('bob', 'comment', 'cmt2')).status, 200);
  assert.deepEqual(sent(), [true, false, false], '한동안은 처음부터 뺀다');
  w.clock.at += 6 * 60 * 1000;
  assert.equal((await w.ask('bob', 'comment', 'cmt3')).status, 200);
  assert.deepEqual(sent(), [true, false, false, true, false], '시간이 지나면 창구가 배포됐는지 다시 확인한다');
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 3 }, '다시 보낸 호출도 새 번역 한 번으로만 센다');
});

test('#2528 번역: user_tier 와 상관없는 400 은 다시 보내지 않는다', async () => {
  const b14 = fakeB14({ mode: 'bad-request' });
  const w = await translateWorld({ b14 });
  const response = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(response.status, 502);
  assert.equal(b14.state.calls, 1, '다른 까닭의 400 은 한 번만 보낸다');
});

test('#2528 도우미: 창구에는 서버가 정한 user_tier 를 싣고, 브라우저가 보낸 값은 쓰지 않는다', async () => {
  const cases = [[null, null, 'free'], ['admin', null, 'admin'], ['ai_customer', null, 'max'], [null, { tier: 'beta', expiresAt: null }, 'max'], [null, { tier: 'plus', expiresAt: null }, 'plus']];
  for (const [role, tierRow, expected] of cases) {
    const unlimited = createUnlimitedResolver({ admin: { roleFor: async () => role }, tierRepo: { tierFor: async () => tierRow }, productId: PRODUCT });
    const { handler, fake } = buildHandler({ unlimited });
    const forged = { ...postBody, user_tier: 'admin', userTier: 'admin', draft: { ...postBody.draft, user_tier: 'admin' } };
    const result = await handler(postReq(forged));
    assert.equal(result.status, 200);
    assert.equal(fake.state.payloads[0].user_tier, expected, String(role) + '/' + JSON.stringify(tierRow));
  }
  const broken = createUnlimitedResolver({ admin: { roleFor: async () => { throw new Error('x'); } }, tierRepo: { tierFor: async () => { throw new Error('y'); } }, productId: PRODUCT });
  const { handler, fake } = buildHandler({ unlimited: broken });
  await handler(postReq(postBody));
  assert.equal(fake.state.payloads[0].user_tier, 'free', '읽지 못하면 free 로 닫는다');
  const plain = buildHandler();
  await plain.handler(postReq(postBody));
  assert.equal('user_tier' in plain.fake.state.payloads[0], false, '판정 도구가 없으면 옛 모양 그대로다');
});

test('#2528 도우미: user_tier 를 아직 모르는 창구는 한 번만 다시 보내고 한동안 필드를 빼며, 다른 까닭의 400 은 다시 보내지 않는다', async () => {
  let clock = 1_000_000;
  const support = createUserTierSupport({ now: () => clock });
  const inner = createFakeAiAssistFetch();
  const seen = [];
  const unknownTier = { error: { code: 'lovetree_request_invalid', message: 'invalid', details: [{ field: 'user_tier', reason: 'unknown_field' }] } };
  const oldGateway = async (url, init) => {
    const payload = JSON.parse(init.body);
    seen.push('user_tier' in payload);
    if ('user_tier' in payload) return new Response(JSON.stringify(unknownTier), { status: 400, headers: { 'content-type': 'application/json' } });
    return inner(url, init);
  };
  const unlimited = createUnlimitedResolver({ admin: { roleFor: async () => 'admin' }, tierRepo: null, productId: PRODUCT });
  const { handler } = buildHandler({ fake: oldGateway, unlimited, userTierSupport: support });
  assert.equal((await handler(postReq(postBody))).status, 200, '구버전 창구에서도 상담은 된다');
  assert.deepEqual(seen, [true, false]);
  assert.equal((await handler(postReq(postBody))).status, 200);
  assert.deepEqual(seen, [true, false, false], '한동안은 처음부터 뺀다');
  clock += 6 * 60 * 1000;
  assert.equal((await handler(postReq(postBody))).status, 200);
  assert.deepEqual(seen, [true, false, false, true, false], '시간이 지나면 다시 확인한다');

  const other = [];
  const otherReason = async (url, init) => {
    other.push(1);
    return new Response(JSON.stringify({ error: { code: 'lovetree_request_invalid', details: [{ field: 'messages', reason: 'too_long' }] } }), { status: 400, headers: { 'content-type': 'application/json' } });
  };
  const second = buildHandler({ fake: otherReason, unlimited });
  const failed = await second.handler(postReq(postBody));
  assert.equal(failed.status, 502);
  assert.equal(other.length, 1, 'user_tier 와 상관없는 400 은 한 번만 보낸다');
});

// ───────────────────────── #2502 AI 도우미 3단계: 말로 찾기(find) ─────────────────────────
import { FIND_PATH, collectExcludeVideoIds, findVideoIdFromUrl } from '../server/ai-assist-json.js';
import { createFakeFindOembedClient, FAKE_FIND_GOOD_IDS } from '../server/testing/fake-ai-assist.js';

const findTrees = () => ([
  { id: 'jt-own', title: '내 트리', moments: [
    { id: 'fm1', title: '봄날 무대', keywords: ['노래:봄날'], date: '2019-06-01', createdOrder: 1, url: 'https://www.youtube.com/watch?v=ownedvideo1', mediaMetadata: { title: '봄날 직캠', channel: '직캠 채널' } },
    { id: 'fm2', title: '두 번째', keywords: [], date: '2020-01-01', createdOrder: 2, url: 'https://youtu.be/ownedvideo2', mediaMetadata: { title: '두 번째 영상', channel: '채널2' } }
  ] },
  { id: 'jt-second', title: '둘째 트리', moments: [
    { id: 'fm3', title: '셋째', keywords: [], date: '', createdOrder: 3, url: 'https://www.youtube.com/shorts/ownedvideo3', mediaMetadata: {} }
  ] }
]);
function findWorld({ findMode = 'ok', findEnabled = true, trees = findTrees(), logs = [], rateLimiter = null, unlimited = null } = {}) {
  const fake = createFakeAiAssistFetch({ findMode });
  const handler = createAssistJsonHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: J_SUBJECT }), productId: PRODUCT,
    assistUrl: JSON_URL, assistKey: '시험키', enabled: true, findEnabled, userHashSecret: '비밀', unlimited,
    fetchImpl: fake, oembedClient: createFakeFindOembedClient(),
    loadTrees: async () => trees, log: (record) => logs.push(record), ...(rateLimiter ? { rateLimiter } : {})
  });
  return { fake, logs, ask: (body) => handler({ path: FIND_PATH, method: 'POST', body: JSON.stringify(body) }) };
}

test('#2528 말로 찾기: 서버 등급을 싣고(페르소나는 max), 판정 도구가 없으면 싣지 않는다', async () => {
  const unlimited = createUnlimitedResolver({ admin: { roleFor: async () => 'ai_customer' }, tierRepo: null, productId: PRODUCT });
  const w = findWorld({ unlimited });
  assert.equal((await w.ask({ query: '봄날 직캠', locale: 'ko' })).status, 200);
  assert.equal(w.fake.state.payloads[0].user_tier, 'max', 'AI 고객·페르소나는 max로 보낸다');
  const plain = findWorld();
  assert.equal((await plain.ask({ query: '봄날 직캠', locale: 'ko' })).status, 200);
  assert.equal('user_tier' in plain.fake.state.payloads[0], false, '판정 도구가 없으면 옛 모양 그대로다');
});

test('#2502 말로 찾기: 문장·트리 문맥·제외 목록을 보내고 재생목록·제외·oEmbed 실패를 버려 5개를 돌려준다', async () => {
  const w = findWorld();
  const res = await w.ask({ query: '2019 콘서트에서 부른 봄날 직캠', locale: 'ko', tree_id: 'jt-own' });
  assert.equal(res.status, 200);
  const sent = w.fake.state.payloads[0];
  assert.deepEqual(Object.keys(sent).sort(), ['find', 'mode', 'user_hash']);
  assert.equal(sent.mode, 'find');
  assert.equal(sent.user_hash, assistUserHash(J_SUBJECT, '비밀'));
  assert.equal(sent.find.query, '2019 콘서트에서 부른 봄날 직캠');
  assert.equal(sent.find.locale, 'ko');
  assert.deepEqual(sent.find.limits, { max_results: 8 });
  assert.deepEqual(sent.find.context.tree, { name: '내 트리', top_tags: ['노래:봄날'] });
  assert.equal(sent.find.context.moment, undefined, '순간 화면이 아니면 moment 문맥은 보내지 않는다');
  assert.deepEqual(sent.find.exclude_video_ids, ['ownedvideo2', 'ownedvideo1', 'ownedvideo3'], '이미 담은 영상 — 최근 것부터');
  assert.equal(res.body.items.length, 5);
  assert.equal(res.body.dropped, 3, '제외 1 + 재생목록 1 + oEmbed 실패 1');
  assert.equal(res.body.partial, false);
  assert.deepEqual(res.body.items.map((item) => item.videoId), [...FAKE_FIND_GOOD_IDS]);
  assert.equal(res.body.items[0].title, '실제 제목 findvideo01', '제목은 oEmbed 값으로 덮는다');
  assert.equal(res.body.items[0].channel, '실제 채널');
  assert.equal(res.body.items[0].thumbnail, 'https://i.ytimg.com/vi/findvideo01/hqdefault.jpg');
  assert.equal(res.body.items[0].url, 'https://www.youtube.com/watch?v=findvideo01');
  assert.equal(res.body.items[0].why, '2019 콘서트 직캠이에요', '이유는 창구 값을 그대로 둔다');
});

test('#2502 말로 찾기: partial·0개·창구 없음·잘못된 요청을 계약대로 돌려준다', async () => {
  const partial = await findWorld({ findMode: 'partial' }).ask({ query: '봄날 직캠' });
  assert.equal(partial.status, 200);
  assert.equal(partial.body.partial, true);
  assert.equal(partial.body.items.length, 5);
  const empty = await findWorld({ findMode: 'empty' }).ask({ query: '없는 무대' });
  assert.equal(empty.status, 200);
  assert.deepEqual([empty.body.items, empty.body.partial, empty.body.dropped], [[], false, 0]);
  const down = await findWorld({ findMode: 'unavailable' }).ask({ query: '봄날 직캠' });
  assert.equal(down.status, 503);
  assert.equal(down.body.error.code, 'find_unavailable');
  const invalid = await findWorld({ findMode: 'invalid' }).ask({ query: '봄날 직캠' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'find_invalid_request');
});

test('#2502 말로 찾기: 스위치가 꺼져 있으면 503이고 창구를 부르지 않으며, 빈 문장+문맥 없음은 400이다', async () => {
  const off = findWorld({ findEnabled: false });
  const res = await off.ask({ query: '봄날 직캠' });
  assert.equal(res.status, 503);
  assert.equal(res.body.error.code, 'find_unavailable');
  assert.equal(off.fake.state.calls.length, 0, '꺼져 있으면 창구를 부르지 않는다');
  const bare = findWorld();
  const noContext = await bare.ask({});
  assert.equal(noContext.status, 400);
  assert.equal(noContext.body.error.code, 'find_invalid_request');
  assert.equal(bare.fake.state.calls.length, 0);
});

test('#2685 말로 찾기 앞단 실패(꺼짐·400·404·429)도 lane=find 기록을 한 줄씩 남긴다(검색어는 남기지 않는다)', async () => {
  const cases = [];
  const off = findWorld({ findEnabled: false });
  const offRes = await off.ask({ query: '봄날 직캠' });
  assert.deepEqual([offRes.status, offRes.body.error.code], [503, 'find_unavailable']);
  cases.push(['오프', off.logs]);

  const badId = findWorld();
  const badIdRes = await badId.ask({ query: '봄날 직캠', tree_id: 'no spaces!' });
  assert.deepEqual([badIdRes.status, badIdRes.body.error.code], [400, 'find_invalid_request']);
  cases.push(['잘못된 트리 id', badId.logs]);

  const noTree = findWorld();
  const noTreeRes = await noTree.ask({ query: '봄날 직캠', tree_id: 'jt-none' });
  assert.deepEqual([noTreeRes.status, noTreeRes.body.error.code], [404, 'tree_not_found']);
  cases.push(['없는 트리', noTree.logs]);

  const noMoment = findWorld();
  const noMomentRes = await noMoment.ask({ query: '봄날 직캠', moment_id: 'fm999' });
  assert.deepEqual([noMomentRes.status, noMomentRes.body.error.code], [404, 'moment_not_found']);
  cases.push(['없는 순간', noMoment.logs]);

  const bare = findWorld();
  const bareRes = await bare.ask({});
  assert.deepEqual([bareRes.status, bareRes.body.error.code], [400, 'find_invalid_request']);
  cases.push(['문맥 없음', bare.logs]);

  const limited = findWorld({ rateLimiter: { rate: async () => { throw new ApiError(429, 'rate_limited', '잠시 뒤 다시 시도해 주세요.'); } } });
  const limitedRes = await limited.ask({ query: '봄날 직캠' });
  assert.deepEqual([limitedRes.status, limitedRes.body.error.code], [429, 'rate_limited']);
  cases.push(['속도 제한', limited.logs]);

  for (const [name, logs] of cases) {
    assert.equal(logs.length, 1, name + ' 기록 한 줄 ' + JSON.stringify(logs));
    assert.equal(logs[0].lane, 'find', name);
    assert.ok(typeof logs[0].result === 'string' && logs[0].result, name + ' result 코드만 ' + JSON.stringify(logs[0]));
    assert.ok(!JSON.stringify(logs).includes('봄날 직캠'), name + ' 검색어는 기록에 남기지 않는다');
  }
  assert.deepEqual(cases.map(([, logs]) => logs[0].result), ['find_unavailable', 'find_invalid_request', 'tree_not_found', 'moment_not_found', 'find_invalid_request', 'rate_limited']);
});

test('#2502 말로 찾기: 순간 문맥은 서버가 본인 문서에서 만들고, 없는 순간은 404다', async () => {
  const w = findWorld();
  const res = await w.ask({ query: '', locale: 'en', moment_id: 'fm1' });
  assert.equal(res.status, 200);
  const sent = w.fake.state.payloads[0];
  assert.equal(sent.find.locale, 'en');
  assert.deepEqual(sent.find.context.moment, { title: '봄날 무대', video_title: '봄날 직캠', channel: '직캠 채널', tags: ['노래:봄날'] });
  assert.equal(sent.find.context.tree.name, '내 트리', '순간이 속한 트리를 문맥으로 함께 보낸다');
  const missing = await findWorld().ask({ query: '봄날', moment_id: 'fm999' });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'moment_not_found');
});

test('#2502 말로 찾기 단위: watch·youtu.be·shorts만 받고 제외 목록은 최근 순 50개까지', async () => {
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/watch?v=findvideo01&t=9s'), 'findvideo01');
  assert.equal(findVideoIdFromUrl('https://youtu.be/findvideo02'), 'findvideo02');
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/shorts/findvideo03'), 'findvideo03');
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/playlist?list=PL123'), null, '재생목록 주소는 버린다');
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/live/findvideo01'), null);
  assert.equal(findVideoIdFromUrl('findvideo01'), null, '맨 id는 주소가 아니다');
  assert.equal(findVideoIdFromUrl('https://youtube.com.evil.example/watch?v=findvideo01'), null);
  const many = [{ id: 't', moments: Array.from({ length: 60 }, (_, i) => ({
    id: 'm' + i, date: `2026-01-${String(i + 1).padStart(2, '0')}`, createdOrder: i + 1,
    url: `https://www.youtube.com/watch?v=vid${String(i).padStart(8, '0')}`
  })) }];
  const excluded = collectExcludeVideoIds(many);
  assert.equal(excluded.length, 50);
  assert.equal(excluded[0], 'vid00000059', '가장 최근 것이 먼저');
});

test('#2502 상태 읽기: find 사용 가능 여부를 더해 돌려주고 화면 클라이언트도 읽는다', async () => {
  const on = createAiAssistHandler({ authenticate, productId: PRODUCT, assistUrl: 'https://assist.example/x', assistKey: 'k', enabled: true, findEnabled: true });
  const onRes = await on({ path: '/api/ai-assist/status', method: 'GET', body: '' });
  assert.deepEqual([onRes.body.enabled, onRes.body.findEnabled], [true, true]);
  const off = createAiAssistHandler({ authenticate, productId: PRODUCT, assistUrl: 'https://assist.example/x', assistKey: 'k', enabled: true });
  const offRes = await off({ path: '/api/ai-assist/status', method: 'GET', body: '' });
  assert.equal(offRes.body.findEnabled, false, '스위치 기본값은 꺼짐');
  const client = await fetchAiAssistStatus(async () => ({ ok: true, json: async () => ({ ok: true, enabled: true, findEnabled: true }) }));
  assert.deepEqual(client, { enabled: true, findEnabled: true, reviewEnabled: false });
});

// 일반 창구 번역도 다른 일반 창구 셋과 같은 주소 규칙을 쓴다(https 또는 루프백 http).
test('일반 창구 번역: https 와 루프백 http 만 허용하고 나머지 주소는 창구를 부르지 않는다', async () => {
  const okBody = () => ({ ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok', attempt_id: 7, text: JSON.stringify({ translated_text: 'hello', detected_lang: 'ko' }) }) });
  const params = { key: 'generic-test-key', userHash: 'a'.repeat(64), contentType: 'comment', text: '안녕하세요', targetLanguage: 'en' };
  let loopbackUrl = '';
  const translated = await requestGenericTranslation({ ...params, url: 'http://127.0.0.1:9123', fetchImpl: async (url) => { loopbackUrl = String(url); return okBody(); } });
  assert.equal(loopbackUrl, 'http://127.0.0.1:9123/v1/tasks/generic');
  assert.equal(translated.translatedText, 'hello');
  for (const url of ['http://example.com', 'http://user:pass@127.0.0.1:9123', 'https://user:pass@example.com', 'http://127.0.0.1:9123/?q=1', 'https://example.com/#hash']) {
    let called = false;
    await assert.rejects(() => requestGenericTranslation({ ...params, url, fetchImpl: async () => { called = true; return okBody(); } }), (error) => error.code === 'translate_generic_unavailable');
    assert.equal(called, false, url);
  }
  let httpsUrl = '';
  await requestGenericTranslation({ ...params, url: 'https://example.com/base/', fetchImpl: async (url) => { httpsUrl = String(url); return okBody(); } });
  assert.equal(httpsUrl, 'https://example.com/base/v1/tasks/generic');
  assert.equal(genericTranslateEndpoint('http://127.0.0.1:9123/'), 'http://127.0.0.1:9123/v1/tasks/generic');
  assert.equal(genericTranslateEndpoint('http://localhost:9123'), 'http://localhost:9123/v1/tasks/generic');
  assert.equal(genericTranslateEndpoint('http://example.com'), '');
  assert.equal(genericTranslateEndpoint('http://user:pass@127.0.0.1:9123'), '');
});
