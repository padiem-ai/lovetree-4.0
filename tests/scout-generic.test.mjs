import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createScoutDraftHandler, requestGenericScoutDraft, SCOUT_CATALOG_VERSION } from '../server/scout-draft.js';
import { SCOUT_GENERIC_FIRST_CONTENT_MS } from '../server/scout-draft-generic.js';
import { runVideoAutoTagsBatch } from '../server/video-auto-tags-batch.js';

const fakeUrl = () => new URL('https:' + '//' + randomUUID()).href;
const config = () => ({ genericUrl: fakeUrl(), genericKey: randomUUID(), userHashSecret: randomUUID() });
const auth = async () => ({ productId: 'lovetree', subjectId: 'member-1' });
const video = { id: 'video123456', title: '공개 제목', channel: '공개 채널' };
const req = { method: 'POST', path: '/api/scout/draft', body: JSON.stringify({ video, known_tags: [] }) };
const empty = status => ({ title: '', tags: [], new_tag_suggestions: [], emotions: [], status });
const response = (value, status = 200) => ({ ok: status === 200, status, async text() { return JSON.stringify(value); } });
const answer = { title: '제목', tags: [], new_tag_suggestions: [], emotions: [] };

test('일반 창구: 기존 공개 입력만 전송하고 스키마 결과를 기존 화면 형식으로 바꾼다', async () => {
  let sent;
  const options = config();
  const handler = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', genericEnabled: true, ...options,
    fetchImpl: async (url, init) => { sent = { url, init, payload: JSON.parse(init.body) }; return response({ status: 'ok', text: JSON.stringify(answer) }); }
  });
  const result = await handler(req);
  assert.deepEqual(result.body, { ...answer, status: 'ok' });
  assert.ok(sent.url.endsWith('/v1/tasks/generic'));
  assert.equal(sent.init.method, 'POST');
  assert.match(sent.payload.user_hash, /^[0-9a-f]{64}$/);
  assert.ok(sent.payload.system);
  assert.deepEqual(sent.payload.response_schema.required, ['title', 'tags', 'new_tag_suggestions', 'emotions']);
  const input = JSON.parse(sent.payload.messages[0].content);
  assert.deepEqual(input.video, { title: video.title, channel: video.channel });
  assert.equal(Object.hasOwn(input.video, 'id'), false);
  assert.ok(Buffer.byteLength(sent.init.body, 'utf8') <= 65536);
  assert.equal(sent.payload.first_content_ms, SCOUT_GENERIC_FIRST_CONTENT_MS);
  assert.equal(sent.payload.first_content_ms, 12_000, '첫 글자 대기 12초(#3057)');
});

test('응답 오류는 기존 실패 화면이며 재시도하지 않는다', async () => {
  for (const status of [400, 422, 502]) {
    let calls = 0;
    const handler = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', genericEnabled: true, ...config(),
      fetchImpl: async () => { calls++; return response({}, status); } });
    assert.deepEqual((await handler(req)).body, empty('unavailable'));
    assert.equal(calls, 1);
  }
  for (const invalid of [{ status: 'ok', text: '{' }, { status: 'ok', text: '{}' }, { status: 'ok', text: JSON.stringify({ ...answer, tags: [42] }) }, { status: 'limited' }]) {
    const handler = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', genericEnabled: true, ...config(), fetchImpl: async () => response(invalid) });
    assert.deepEqual((await handler(req)).body, empty('unavailable'));
  }
});

test('시간 초과는 기존 timeout 화면이다', async () => {
  const handler = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', genericEnabled: true, genericTimeoutMs: 20, ...config(),
    fetchImpl: async (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))) });
  assert.deepEqual((await handler(req)).body, empty('timeout'));
});

// #2880: 옛 전용 창구 길·스위치가 없어졌다 — 일반 창구 설정이 없으면 창구를 부르지 않고 빈 초안(unavailable)으로 끝난다.
test('#2880 일반 창구 설정이 없으면 창구를 부르지 않고 빈 초안으로 끝난다(옛 길 없음)', async () => {
  let calls = 0;
  const handler = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree',
    fetchImpl: async () => { calls += 1; return response({ status: 'ok', text: JSON.stringify(answer) }); } });
  assert.deepEqual((await handler(req)).body, empty('unavailable'));
  assert.equal(calls, 0, '창구를 부르지 않는다');
});

test('다국어 사용자 입력을 UTF-8 상한 내에서 유효한 JSON으로 자른다', async () => {
  let sent;
  await requestGenericScoutDraft({ url: fakeUrl(), key: randomUUID(), userHash: 'a'.repeat(64),
    payload: { video: { title: '가'.repeat(100000), channel: '채널' }, tag_candidates: [], emotion_choices: ['설렘'], locale: 'ko' },
    fetchImpl: async (_url, init) => { sent = init.body; return response({ status: 'ok', text: JSON.stringify(answer) }); } });
  assert.ok(Buffer.byteLength(sent, 'utf8') <= 65536);
  assert.doesNotThrow(() => JSON.parse(JSON.parse(sent).messages[0].content));
});

test('직렬화가 커진 후보 목록도 실제 요청 전체를 상한 안에 넣는다', async () => {
  let sent;
  const tag_candidates = Array.from({ length: 50 }, (_, i) => ({ key: '가수:' + i, type: '가수', label: '\u0000'.repeat(200) }));
  await requestGenericScoutDraft({ url: fakeUrl(), key: randomUUID(), userHash: 'a'.repeat(64),
    payload: { video, tag_candidates, emotion_choices: ['설렘'], locale: 'ko' },
    fetchImpl: async (_url, init) => { sent = init.body; return response({ status: 'ok', text: JSON.stringify(answer) }); } });
  assert.ok(Buffer.byteLength(sent, 'utf8') <= 65536);
  assert.ok(JSON.parse(JSON.parse(sent).messages[0].content).tag_candidates.length < 50);
});

test('후보 해시를 원래 태그로 복원하고 모르는 후보는 버린다', async () => {
  const payload = { video, tag_candidates: [{ key: '가수:가수', type: '가수', label: '가수' }], emotion_choices: ['설렘'], locale: 'ko' };
  const result = await requestGenericScoutDraft({ url: fakeUrl(), key: randomUUID(), userHash: 'a'.repeat(64), payload,
    fetchImpl: async (_url, init) => {
      const input = JSON.parse(JSON.parse(init.body).messages[0].content);
      const tag = { key: input.tag_candidates[0].key, confidence: 'high' };
      return response({ status: 'ok', text: JSON.stringify({ ...answer, tags: [tag, tag, { key: 'unknown', confidence: 'low' }] }) });
    } });
  assert.deepEqual(result.tags, ['가수:가수']);
  assert.equal(result.status, 'partial');
});

test('본문 읽기가 멈춰도 시간 제한으로 돌아온다', async () => {
  const result = await requestGenericScoutDraft({ url: fakeUrl(), key: randomUUID(), userHash: 'a'.repeat(64), timeoutMs: 20,
    fetchImpl: async () => ({ ok: true, text: () => new Promise(() => {}) }) });
  assert.deepEqual(result, empty('timeout'));
});

test('응답 스트림이 멈추면 시간 초과와 함께 읽기를 취소한다', async () => {
  let cancelled = false;
  const body = new ReadableStream({ cancel() { cancelled = true; } });
  const result = await requestGenericScoutDraft({ url: fakeUrl(), key: randomUUID(), userHash: 'a'.repeat(64), timeoutMs: 20,
    fetchImpl: async () => ({ ok: true, body }) });
  assert.deepEqual(result, empty('timeout'));
  assert.equal(cancelled, true);
});

test('안전하지 않은 주소로 비밀값을 보내지 않고 큰 응답은 읽는 중 끊는다', async () => {
  let calls = 0;
  const params = { url: fakeUrl().replace('https:', 'http:'), key: randomUUID(), userHash: 'a'.repeat(64),
    fetchImpl: async () => { calls++; throw new Error('must not call'); } };
  assert.deepEqual(await requestGenericScoutDraft(params), empty('unavailable'));
  assert.equal(calls, 0);
  let cancelled = false;
  const oversized = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(65537)); },
    cancel() { cancelled = true; }
  });
  const result = await requestGenericScoutDraft({ ...params, url: fakeUrl(), fetchImpl: async () => ({ ok: true, body: oversized }) });
  assert.deepEqual(result, empty('unavailable'));
  assert.equal(cancelled, true);
});

test('야간 자동 태그도 일반 창구를 쓰고 익명 작업 해시로 결과를 저장한다', async () => {
  let done = false;
  let sent;
  const repo = {
    async ensurePending(videoId) { return { videoId, catalogVersion: SCOUT_CATALOG_VERSION }; },
    async listDue() { return done ? [] : [{ videoId: video.id, catalogVersion: SCOUT_CATALOG_VERSION }]; },
    async saveResult() { done = true; },
    async recordFailure() { done = true; throw new Error('unexpected failure'); }
  };
  const result = await runVideoAutoTagsBatch({ enabled: true, videoIds: [video.id], repo, genericEnabled: true, ...config(),
    youtubeVideos: async () => [{ title: video.title, channelTitle: video.channel }],
    fetchImpl: async (_url, init) => { sent = JSON.parse(init.body); return response({ status: 'ok', text: JSON.stringify(answer) }); } });
  assert.equal(result.saved, 1);
  assert.match(sent.user_hash, /^[0-9a-f]{64}$/);
  assert.equal(JSON.parse(sent.messages[0].content).video.id, undefined);
});

test('일반 창구 스카우트 초안도 https 와 루프백 http 만 허용한다', async () => {
  const okBody = () => response({ status: 'ok', text: JSON.stringify(answer) });
  const params = { key: randomUUID(), userHash: 'a'.repeat(64), payload: { video, known_tags: [] } };
  let loopbackUrl = '';
  const ok = await requestGenericScoutDraft({ ...params, url: 'http://127.0.0.1:9123', fetchImpl: async (url) => { loopbackUrl = String(url); return okBody(); } });
  assert.equal(loopbackUrl, 'http://127.0.0.1:9123/v1/tasks/generic');
  assert.equal(ok.status, 'ok');
  for (const url of ['http://example.com', 'http://user:pass@127.0.0.1:9123', 'https://user:pass@example.com', 'http://127.0.0.1:9123/?q=1', 'https://example.com/#hash']) {
    let called = false;
    const r = await requestGenericScoutDraft({ ...params, url, fetchImpl: async () => { called = true; return okBody(); } });
    assert.deepEqual(r, empty('unavailable'), url);
    assert.equal(called, false, url);
  }
  let httpsUrl = '';
  await requestGenericScoutDraft({ ...params, url: 'https://example.com/base/', fetchImpl: async (url) => { httpsUrl = String(url); return okBody(); } });
  assert.equal(httpsUrl, 'https://example.com/base/v1/tasks/generic');
});

// #2895: 일반 창구 5xx·시간 초과는 옛 길 설정이 있을 때만 그 요청을 옛 길로 한 번 되돌린다.
// #2880: 옛 길 되돌림이 없어졌다 — 창구 실패는 빈 초안(unavailable·timeout)으로 끝나고, 창구 실패 한 줄만 남는다.
test('#2880 스카우트 초안: 창구 5xx·시간 초과·4xx 는 옛 길 없이 빈 초안으로 끝나고 창구 실패 한 줄만 남는다', async () => {
  const run = async (mode) => {
    const calls = [];
    const lines = [];
    const fetchImpl = async (url, init) => {
      calls.push(String(url));
      if (mode === 'timeout') return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
      return new Response(JSON.stringify({ error: { code: 'test' } }), { status: Number(mode), headers: { 'content-type': 'application/json' } });
    };
    const handler = createScoutDraftHandler({
      authenticate: auth, productId: 'lovetree',
      ...config(), genericTimeoutMs: 20, fetchImpl
    });
    const originalWarn = console.warn;
    console.warn = (...args) => { lines.push(args); };
    try {
      return { result: await handler(req), calls, lines };
    } finally { console.warn = originalWarn; }
  };
  for (const [mode, status, logsFailure] of [['500', 'unavailable', true], ['502', 'unavailable', true], ['timeout', 'timeout', true], ['400', 'unavailable', false], ['422', 'unavailable', false]]) {
    const { result, calls, lines } = await run(mode);
    assert.equal(calls.length, 1, mode + ': 일반 창구 한 번뿐(옛 길 없음)');
    assert.ok(calls[0].includes('/v1/tasks/generic'), mode);
    assert.equal(result.body.status, status, mode);
    const failureLines = lines.filter((args) => String(args[0]).includes('[lovetree-ai-generic-failure]'));
    assert.equal(failureLines.length, logsFailure ? 1 : 0, mode + ': 창구 실패 한 줄');
    if (logsFailure) {
      const record = JSON.parse(String(failureLines[0][1]));
      assert.equal(record.feature, 'scout_draft');
      assert.equal(record.reason, mode === 'timeout' ? 'timeout' : 'http_' + mode);
    }
    assert.equal(lines.some((args) => String(args[0]).includes('[lovetree-ai-fallback]')), false, '옛 되돌림 기록 없음');
  }
});
