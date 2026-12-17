import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeVideoId, exposedMetadata, createYoutubeOembedClient, createYoutubeOembedHandler, jpegSize, createYoutubeThumbSizeClient } from '../server/youtube-oembed.js';
import { ApiError } from '../server/errors.js';

const ID = 'abcdefghijk';
const jsonResponse = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, async json() { return data; } });
const meta = { title: '바다 산책', author_name: '러브트리', thumbnail_url: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg' };

test('id 추출은 watch·shorts·live·youtu.be와 평문 id만 받고 닮은 호스트는 거부한다', () => {
  assert.equal(youtubeVideoId(ID), ID);
  assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=abcdefghijk&t=90s'), ID);
  assert.equal(youtubeVideoId('https://m.youtube.com/watch?v=abcdefghijk'), ID);
  assert.equal(youtubeVideoId('https://youtu.be/abcdefghijk?t=90'), ID);
  assert.equal(youtubeVideoId('https://www.youtube.com/shorts/abcdefghijk'), ID);
  assert.equal(youtubeVideoId('https://www.youtube.com/live/abcdefghijk'), ID);
  assert.equal(youtubeVideoId('https://www.youtube.com/embed/abcdefghijk'), ID);
  assert.equal(youtubeVideoId('https://music.youtube.com/watch?v=abcdefghijk'), ID);
  for (const bad of ['', '   ', 'too-short', 'toolongtoolong', 'https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/watch?v=bad', 'https://youtube.com.evil.example/watch?v=abcdefghijk', 'https://evil.example/watch?v=abcdefghijk', 'https://www.youtube.com/watch?x=abcdefghijk', 'https://user:kate@example.test/watch?v=abcdefghijk', 'javascript:alert(1)', 'http://www.youtube.com/watch?v=abcdefghijk', 'https://www.youtube.com/embed/bad', 'https://youtu.be.evil.example/abcdefghijk']) {
    assert.equal(youtubeVideoId(bad), null, bad);
  }
});

test('표시 필드만 남기고 썸네일은 https + ytimg.com 일 때만 통과시킨다', () => {
  const clean = exposedMetadata(ID, { ...meta, provider_name: 'YouTube', html: '<iframe>', author_url: 'https://youtube.com/@x' });
  assert.deepEqual(Object.keys(clean).sort(), ['authorName', 'thumbnailUrl', 'title', 'videoId']);
  assert.equal(clean.thumbnailUrl, meta.thumbnail_url);
  assert.equal(exposedMetadata(ID, { thumbnail_url: 'https://evil.example/x.jpg' }).thumbnailUrl, '');
  assert.equal(exposedMetadata(ID, { thumbnail_url: 'http://i.ytimg.com/vi/x/hqdefault.jpg' }).thumbnailUrl, '');
  assert.equal(exposedMetadata(ID, { thumbnail_url: 'https://i.ytimg.com.evil.example/x.jpg' }).thumbnailUrl, '');
  assert.equal(exposedMetadata(ID, { title: 'x'.repeat(500) }).title.length, 200);
});

test('성공 응답은 캐시하고 두 번째부터는 업스트림을 다시 부르지 않는다', async () => {
  let calls = 0;
  const client = createYoutubeOembedClient({ fetchImpl: async (url, init) => {
    calls += 1;
    assert.match(url, /^https:\/\/www\.youtube\.com\/oembed\?url=https%3A%2F%2Fwww\.youtube\.com%2Fwatch%3Fv%3Dabcdefghijk&format=json$/);
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.accept, 'application/json');
    return jsonResponse(meta);
  } });
  const first = await client.metadata(ID);
  assert.equal(first.cached, false);
  assert.equal(first.authorName, '러브트리');
  const second = await client.metadata(ID);
  assert.equal(second.cached, true);
  assert.equal(calls, 1);
  assert.equal(client.size(), 1);
});

test('실패는 캐시하지 않고 다시 시도한다', async () => {
  let calls = 0;
  const client = createYoutubeOembedClient({ fetchImpl: async () => { calls += 1; return jsonResponse({}, 500); } });
  await assert.rejects(() => client.metadata(ID), (error) => error instanceof ApiError && error.code === 'youtube_metadata' && error.status === 502);
  await assert.rejects(() => client.metadata(ID), (error) => error.code === 'youtube_metadata');
  assert.equal(calls, 2);
  assert.equal(client.size(), 0);
});

test('캐시 항목은 TTL이 지나면 만료된다', async () => {
  let clock = 1000;
  let calls = 0;
  const client = createYoutubeOembedClient({ now: () => clock, ttlMs: 100, fetchImpl: async () => { calls += 1; return jsonResponse(meta); } });
  await client.metadata(ID);
  clock = 1050;
  assert.equal((await client.metadata(ID)).cached, true);
  clock = 1200;
  assert.equal((await client.metadata(ID)).cached, false);
  assert.equal(calls, 2);
});

test('404는 youtube_not_found, 형식 오류는 youtube_metadata로 구분한다', async () => {
  await assert.rejects(() => createYoutubeOembedClient({ fetchImpl: async () => jsonResponse({}, 404) }).metadata(ID), (error) => error.status === 404 && error.code === 'youtube_not_found');
  await assert.rejects(() => createYoutubeOembedClient({ fetchImpl: async () => ({ ok: true, status: 200, async json() { throw new Error('bad json'); } }) }).metadata(ID), (error) => error.status === 502 && error.code === 'youtube_metadata');
});

test('#666 유튜브가 준 403·401·400을 502로 묽개지 않고 그대로 넘기고, 실패는 기억하지 않는다', async () => {
  const rows = [[403, 'youtube_private'], [401, 'youtube_embed_forbidden'], [400, 'youtube_missing'], [404, 'youtube_not_found']];
  for (const [upstream, code] of rows) {
    let calls = 0;
    const client = createYoutubeOembedClient({ fetchImpl: async () => { calls += 1; return jsonResponse({}, upstream); } });
    await assert.rejects(() => client.metadata(ID), (error) => error instanceof ApiError && error.status === upstream && error.code === code, String(upstream));
    // 실패는 캐시하지 않는다 — 비공개(403)가 하루 동안 기기에 고정되면 안 된다.
    assert.equal(client.size(), 0, `${upstream}은 캐시하지 않는다`);
    await assert.rejects(() => client.metadata(ID), (error) => error.status === upstream);
    assert.equal(calls, 2, `${upstream}은 다시 묻는다`);
  }
  // 5xx·모르는 코드는 예전과 같이 502로 남는다(사라졌다고 말하지 않게).
  for (const upstream of [429, 500, 503]) {
    await assert.rejects(() => createYoutubeOembedClient({ fetchImpl: async () => jsonResponse({}, upstream) }).metadata(ID), (error) => error.status === 502 && error.code === 'youtube_metadata', String(upstream));
  }
});

test('#666 실패 응답은 cache-control: private, no-store로 나가고 성공만 24시간을 남긴다', async () => {
  const failing = createYoutubeOembedHandler({
    authenticate: async () => ({ productId: 'lovetree-test', subjectId: 'bob' }),
    productId: 'lovetree-test',
    client: { metadata: async () => { throw new ApiError(403, 'youtube_private', '이 영상은 비공개예요.'); } }
  });
  const answer = await failing({ method: 'GET', path: '/api/youtube/oembed', query: new URLSearchParams({ v: ID }), headers: {} });
  assert.equal(answer.status, 403);
  assert.equal(answer.body.error.code, 'youtube_private');
  assert.equal(answer.headers['cache-control'], 'private, no-store');
  assert.equal(answer.headers['x-content-type-options'], 'nosniff');
  // 성공 응답의 기억 시간은 그대로다(포스트디플로이 검사가 max-age=86400을 본다).
  const ok = await handler().call('GET', '/api/youtube/oembed', { account: 'bob', query: { v: ID } });
  assert.equal(ok.status, 200);
  assert.match(ok.headers['cache-control'], /private, max-age=\d+$/);
});

test('시간 초과나 연결 실패는 youtube_unreachable로 끝난다', async () => {
  const hanging = createYoutubeOembedClient({ timeoutMs: 5, fetchImpl: (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }) });
  await assert.rejects(() => hanging.metadata(ID), (error) => error.status === 502 && error.code === 'youtube_unreachable');
  const broken = createYoutubeOembedClient({ fetchImpl: async () => { throw new Error('network'); } });
  await assert.rejects(() => broken.metadata(ID), (error) => error.code === 'youtube_unreachable');
});

function handler(overrides = {}) {
  const authenticate = async (request) => {
    const account = request?.headers?.account;
    if (!account) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: 'lovetree-test', subjectId: account };
  };
  const seen = [];
  const client = { metadata: async (videoId) => { seen.push(videoId); return { videoId, title: 'T', authorName: 'A', thumbnailUrl: '', cached: false }; } };
  const handle = createYoutubeOembedHandler({ authenticate, productId: 'lovetree-test', client, ttlMs: 60_000, ...overrides });
  const call = (method, path, { account, query } = {}) => handle({ method, path, query: new URLSearchParams(query || {}), headers: account ? { account } : {} });
  return { call, seen, handle };
}

test('oEmbed 경로는 인증을 요구하고 GET만 받으며 id를 서버에서 다시 뽑는다', async () => {
  const { call, seen } = handler();
  assert.equal((await call('GET', '/api/youtube/oembed', { query: { v: ID } })).status, 401);
  assert.equal((await call('POST', '/api/youtube/oembed', { account: 'bob', query: { v: ID } })).status, 405);
  const invalid = await call('GET', '/api/youtube/oembed', { account: 'bob', query: { v: 'https://evil.example/watch?v=abcdefghijk' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'youtube_id');

  const watch = await call('GET', '/api/youtube/oembed', { account: 'bob', query: { v: 'https://www.youtube.com/watch?v=abcdefghijk&t=90s' } });
  assert.equal(watch.status, 200);
  assert.equal(watch.body.videoId, ID);
  assert.equal(watch.headers['cache-control'], 'private, max-age=60');
  assert.equal(watch.headers['x-content-type-options'], 'nosniff');
  assert.equal((await call('GET', '/api/youtube/oembed', { account: 'bob', query: { url: 'https://youtu.be/abcdefghijk?t=90' } })).status, 200);
  assert.deepEqual(seen, [ID, ID]);
});

const jpegBytes = (width, height) => new Uint8Array([
  0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08,
  (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff,
  0x03, 1, 0x22, 0x00, 2, 0x11, 0x01, 3, 0x11, 0x01, 0xff, 0xd9,
]);
const jpegResponse = (bytes, status = 200) => ({
  ok: status >= 200 && status < 300, status,
  async arrayBuffer() { return new Uint8Array(bytes).buffer; },
});

test('jpegSize는 SOF에서 가로·세로를 읽고 그림 아닌 바이트는 null이다', () => {
  assert.deepEqual(jpegSize(jpegBytes(720, 1280)), { width: 720, height: 1280 });
  assert.deepEqual(jpegSize(jpegBytes(1280, 720)), { width: 1280, height: 720 });
  assert.equal(jpegSize(new Uint8Array([0x47, 0x49, 0x46, 0x38])), null);
  assert.equal(jpegSize(new Uint8Array([])), null);
});

test('썸네일 실측: 세로는 vertical, 가로 주소 없음은 missing, 결과는 캐시한다', async () => {
  let calls = 0;
  const vertical = createYoutubeThumbSizeClient({ fetchImpl: async (url) => {
    calls += 1;
    assert.equal(url, `https://i.ytimg.com/vi/${ID}/oardefault.jpg`);
    return jpegResponse(jpegBytes(720, 1280));
  } });
  assert.deepEqual(await vertical.measure(ID), { videoId: ID, width: 720, height: 1280, vertical: true, cached: false });
  assert.deepEqual(await vertical.measure(ID), { videoId: ID, width: 720, height: 1280, vertical: true, cached: true });
  assert.equal(calls, 1);

  const missing = createYoutubeThumbSizeClient({ fetchImpl: async () => jpegResponse(new Uint8Array([]), 404) });
  assert.deepEqual(await missing.measure(ID), { videoId: ID, missing: true, cached: false });

  const down = createYoutubeThumbSizeClient({ fetchImpl: async () => { throw new Error('down'); } });
  await assert.rejects(() => down.measure(ID), (error) => error instanceof ApiError && error.code === 'youtube_unreachable' && error.status === 502);
});

test('oEmbed 핸들러는 다른 경로와 다른 제품 세션을 거부한다', async () => {
  const { handle } = handler();
  assert.equal((await handle({ method: 'GET', path: '/api/other', query: new URLSearchParams({ v: ID }), headers: { account: 'bob' } })).status, 404);
  const mismatch = createYoutubeOembedHandler({
    authenticate: async () => ({ productId: 'other', subjectId: 'bob' }),
    productId: 'lovetree-test',
    client: { metadata: async () => ({}) }
  });
  assert.equal((await mismatch({ method: 'GET', path: '/api/youtube/oembed', query: new URLSearchParams({ v: ID }), headers: {} })).status, 403);
});

test('보안 점검 2026-12-18: oEmbed 요청은 로그인 계정 기준 분당 60회로 제한한다', async () => {
  const { createRateLimiter } = await import('../server/rate-limit.js');
  const limiter = createRateLimiter({ now: () => 1000 });
  const { call, seen } = handler({ rateLimiter: limiter });
  for (let i = 0; i < 60; i += 1) {
    assert.equal((await call('GET', '/api/youtube/oembed', { account: 'alice', query: { v: ID } })).status, 200);
  }
  const blocked = await call('GET', '/api/youtube/oembed', { account: 'alice', query: { v: ID } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  assert.equal((await call('GET', '/api/youtube/oembed', { account: 'bob', query: { v: ID } })).status, 200, '다른 사람 한도와 섞이지 않는다');
  assert.equal(seen.length, 61, '한도가 넘은 요청은 업스트림을 부르지 않는다');
});
