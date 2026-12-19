import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createScoutDraftHandler, requestGenericScoutDraft, SCOUT_CATALOG_VERSION } from '../server/scout-draft.js';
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

test('스위치 기본 꺼짐은 옛 전용 형식과 응답을 유지한다', async () => {
  let payload;
  const handler = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: randomUUID(), draftKey: randomUUID(), ...config(),
    fetchImpl: async (_url, init) => { payload = JSON.parse(init.body); return { ok: true, status: 200, async json() { return { ...answer, status: 'ok' }; } }; } });
  assert.deepEqual((await handler(req)).body, { ...answer, status: 'ok' });
  assert.equal(payload.video.id, video.id);
  assert.equal(payload.system, undefined);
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
test('#2895 스카우트 초안: 5xx·시간 초과는 옛 길로 한 번, 4xx·옛 길 없음은 되돌리지 않는다', async () => {
  const oldUrl = 'https://old-draft.example/v1/draft';
  const oldAnswer = { ...answer, status: 'ok' };
  const run = async (mode, { draftUrl = oldUrl, draftKey = 'old-key' } = {}) => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push(String(url));
      if (String(url).includes('/v1/tasks/generic')) {
        if (mode === 'timeout') return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
        const status = Number(mode);
        return new Response(JSON.stringify({ error: { code: 'test' } }), { status, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify(oldAnswer), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const handler = createScoutDraftHandler({
      authenticate: auth, productId: 'lovetree', genericEnabled: true,
      ...config(), genericTimeoutMs: 20, draftUrl, draftKey, timeoutMs: 1000, fetchImpl
    });
    return { result: await handler(req), calls };
  };
  for (const [mode, fallsBack] of [['500', true], ['502', true], ['timeout', true], ['400', false], ['422', false]]) {
    const { result, calls } = await run(mode);
    assert.equal(calls.filter((url) => url.includes('/v1/tasks/generic')).length, 1, mode + ': 일반 창구 한 번');
    assert.equal(calls.filter((url) => url === oldUrl).length, fallsBack ? 1 : 0, mode + ': 되돌림 여부');
    assert.equal(calls.length, fallsBack ? 2 : 1, mode);
    assert.equal(result.body.status, fallsBack ? 'ok' : 'unavailable', mode);
  }
  const noOld = await run('502', { draftUrl: '', draftKey: '' });
  assert.equal(noOld.result.body.status, 'unavailable');
  assert.equal(noOld.calls.length, 1, '옛 길 설정이 없으면 일반 창구만 부르고 실패한다');
});

// #2964: 일반 창구 시간 초과로 옛 길에 넘어가도 화면과 같은 요청 모양(tag_catalog_version 포함)이라 422가 나지 않고, 되돌림 한 줄이 남는다.
test('#2964 스카우트 초안: 일반 창구 시간 초과 뒤 옛 길로 넘어가도 성공하고 기능·이유 한 줄만 기록한다', async () => {
  const oldUrl = 'https://old-draft.example/v1/draft';
  let oldPayload = null;
  let oldCalls = 0;
  const fetchImpl = async (url, init) => {
    if (String(url).includes('/v1/tasks/generic')) {
      return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    }
    oldCalls += 1;
    oldPayload = JSON.parse(init.body);
    // 운영 옛 길처럼 tag_catalog_version 이 없으면 422 로 거절한다.
    if (oldPayload.tag_catalog_version !== SCOUT_CATALOG_VERSION) {
      return new Response(JSON.stringify({ error: { code: 'scout_request_invalid', details: [{ field: 'tag_catalog_version' }] } }), { status: 422, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ...answer, status: 'ok' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const lines = [];
  const originalWarn = console.warn;
  console.warn = (...args) => { lines.push(args); };
  try {
    const handler = createScoutDraftHandler({
      authenticate: auth, productId: 'lovetree', genericEnabled: true,
      ...config(), genericTimeoutMs: 20, draftUrl: oldUrl, draftKey: 'old-key-2964', timeoutMs: 1000, fetchImpl
    });
    const result = await handler(req);
    assert.equal(result.status, 200);
    assert.equal(result.body.status, 'ok');
    assert.equal(oldCalls, 1);
    assert.equal(oldPayload.tag_catalog_version, SCOUT_CATALOG_VERSION);
    assert.ok(Array.isArray(oldPayload.emotion_choices) && oldPayload.emotion_choices.length > 0);
  } finally { console.warn = originalWarn; }
  const fallbackLines = lines.filter((args) => String(args[0]).includes('[lovetree-ai-fallback]'));
  assert.equal(fallbackLines.length, 1, '되돌림 기록은 한 줄');
  assert.deepEqual(JSON.parse(fallbackLines[0][1]), { feature: 'scout_draft', reason: 'timeout' });
  const logged = fallbackLines[0].join(' ');
  assert.equal(logged.includes('old-key-2964'), false);
  assert.equal(logged.includes('공개 제목'), false);
});
