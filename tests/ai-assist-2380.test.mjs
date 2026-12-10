import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiAssistHandler, buildAssistPayload, assistTreeSummaries, ASSIST_TIMEOUT_MS } from '../server/ai-assist.js';
import { createFakeAiAssistFetch } from '../server/testing/fake-ai-assist.js';
import { subjectHash } from '../server/account-service.js';
import { ApiError } from '../server/errors.js';
import { fetchAiAssistStatus, streamAiAssist } from '../public/v41/ai-assist.mjs';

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
    fetchImpl: overrides.fetchImpl || fake,
    youtubeClient: overrides.youtubeClient || null,
    onUsage: overrides.onUsage || null,
    userHashSecret: overrides.userHashSecret || '',
    loadCountry: overrides.loadCountry || null,
    loadTrees: async ({ subjectId }) => {
      assert.equal(subjectId, SUBJECT, '트리 요약은 로그인한 본인 것만 읽는다');
      return TREES;
    }
  });
  return { handler, fake };
}

const postReq = (body) => ({ path: '/api/ai-assist', method: 'POST', body: JSON.stringify(body) });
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
  assert.deepEqual((await off({ path: '/api/ai-assist/status', method: 'GET', body: '' })).body, { ok: true, enabled: false });
  const noKey = createAiAssistHandler({ authenticate, productId: PRODUCT, assistUrl: 'https://x.example', assistKey: '', enabled: true, fetchImpl: createFakeAiAssistFetch() });
  assert.equal((await noKey({ path: '/api/ai-assist/status', method: 'GET', body: '' })).body.enabled, false, '키가 없으면 켜진 것으로 보지 않는다');
  const { handler } = buildHandler();
  assert.deepEqual((await handler({ path: '/api/ai-assist/status', method: 'GET', body: '' })).body, { ok: true, enabled: true });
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
  assert.deepEqual(await fetchAiAssistStatus(async () => ({ ok: false, json: async () => ({}) })), { enabled: false });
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
