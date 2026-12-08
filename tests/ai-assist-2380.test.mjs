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
    timeoutMs: overrides.timeoutMs ?? ASSIST_TIMEOUT_MS,
    fetchImpl: fake,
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
  assert.equal(payload.user_id, subjectHash(SUBJECT), '해시 id 하나만 보낸다');
  assert.equal(payload.mode, 'capture');
  assert.equal(payload.messages.length, 8, '최근 8턴만 보낸다');
  assert.ok(payload.messages.every((turn) => turn.text.length <= 2000), '턴마다 2,000자 이내');
  assert.equal(payload.video.start_seconds, 76);
  assert.equal(payload.video.end_seconds, 85);
  assert.deepEqual(payload.trees, [{ id: 'tree-assist-1', name: '시험 트리', tags: ['가수:시험가수', '노래:시험곡', '무대:시험무대'], moment_count: 3 }]);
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
  assert.equal(payload.draft.tree_id, 'tree-assist-1');
  assert.deepEqual(payload.draft.tags, ['가수:시험가수']);
  assert.equal(payload.video.id, 'abc12345678');
  assert.equal(payload.user_id, subjectHash(SUBJECT));
});
