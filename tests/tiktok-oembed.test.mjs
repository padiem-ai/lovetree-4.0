import test from 'node:test';
import assert from 'node:assert/strict';
import { tiktokVideoId, tiktokShortUrl, tiktokIdFromOembed, tiktokCanonicalFromOembed, exposedMetadata, pageMetadataFromHtml, createTiktokOembedClient, createTiktokOembedHandler } from '../server/tiktok-oembed.js';
import { ApiError } from '../server/errors.js';

const ID = '7300000000000000001';
const jsonResponse = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, async json() { return data; } });
const meta = { title: '바다 산책', author_name: '러브트리', thumbnail_url: 'https://p16-common-sign.tiktokcdn.com/x.jpg', html: '<blockquote data-video-id="7300000000000000001"></blockquote>' };

test('#791 번호 추출은 긴 주소와 평문 번호만 받고 닮은 호스트는 거부한다', () => {
  assert.equal(tiktokVideoId(ID), ID);
  assert.equal(tiktokVideoId('https://www.tiktok.com/@artist/video/7300000000000000001'), ID);
  assert.equal(tiktokVideoId('https://www.tiktok.com/@artist/video/7300000000000000001?t=83'), ID);
  assert.equal(tiktokVideoId('https://vm.tiktok.com/ZM8abc/'), null);
  assert.equal(tiktokVideoId('https://vt.tiktok.com/ZM8abc/'), null);
  for (const bad of ['', '   ', '730000000000000000', 'https://www.tiktok.com/@artist', 'https://tiktok.com.evil.example/@a/video/7300000000000000001', 'https://example.test/@a/video/7300000000000000001', 'javascript:alert(1)', 'http://www.tiktok.com/@a/video/7300000000000000001']) {
    assert.equal(tiktokVideoId(bad), null, bad);
  }
  assert.equal(tiktokShortUrl('https://vm.tiktok.com/ZM8abc/'), 'https://vm.tiktok.com/ZM8abc/');
  assert.equal(tiktokShortUrl('https://www.tiktok.com/@a/video/7300000000000000001'), '');
});

test('#791 표시 필드만 남기고 번호는 응답 html에서 뽑는다', () => {
  const clean = exposedMetadata(ID, { ...meta, provider_name: 'TikTok', author_url: 'https://www.tiktok.com/@x' });
  // #791: 정식 주소(canonicalUrl)도 표시 필드다 — 짧은 주소를 담을 때 순간의 주소를 이 값으로 바꿔 저장한다.
  assert.deepEqual(Object.keys(clean).sort(), ['authorName', 'canonicalUrl', 'thumbnailUrl', 'title', 'videoId']);
  assert.equal(clean.thumbnailUrl, meta.thumbnail_url);
  assert.equal(exposedMetadata(ID, { thumbnail_url: 'http://p16-common-sign.tiktokcdn.com/x.jpg' }).thumbnailUrl, '');
  assert.equal(exposedMetadata(ID, { title: 'x'.repeat(500) }).title.length, 200);
  assert.equal(tiktokIdFromOembed(meta), ID);
  assert.equal(tiktokIdFromOembed({ html: '<blockquote></blockquote>', url: 'https://www.tiktok.com/@a/video/7300000000000000002' }), '7300000000000000002');
  assert.equal(tiktokIdFromOembed({}), '');
});

test('#791 성공 응답은 캐시하고 실패는 캐시하지 않는다', async () => {
  let calls = 0;
  const client = createTiktokOembedClient({ fetchImpl: async (url, init) => {
    calls += 1;
    assert.match(url, /^https:\/\/www\.tiktok\.com\/oembed\?url=/);
    assert.equal(init.redirect, 'error');
    return jsonResponse(meta);
  } });
  const first = await client.metadata('https://www.tiktok.com/@artist/video/' + ID);
  assert.equal(first.cached, false);
  assert.equal(first.videoId, ID);
  const second = await client.metadata(ID);
  assert.equal(second.cached, true);
  assert.equal(calls, 1);

  let failCalls = 0;
  const failing = createTiktokOembedClient({ fetchImpl: async () => { failCalls += 1; return jsonResponse({}, 500); } });
  await assert.rejects(() => failing.metadata(ID), (error) => error instanceof ApiError && error.code === 'tiktok_metadata' && error.status === 502);
  await assert.rejects(() => failing.metadata(ID), (error) => error.code === 'tiktok_metadata');
  assert.equal(failCalls, 2);
  assert.equal(failing.size(), 0);
});

test('#791 짧은 주소는 서버 조회로 번호를 얻는다', async () => {
  const client = createTiktokOembedClient({ fetchImpl: async (url) => {
    assert.match(url, /vm\.tiktok\.com/);
    return jsonResponse(meta);
  } });
  const value = await client.metadata('https://vm.tiktok.com/ZM8abc/');
  assert.equal(value.videoId, ID);
  assert.equal(value.title, '바다 산책');
});

function handler(overrides = {}) {
  const authenticate = async (request) => {
    const account = request?.headers?.account;
    if (!account) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: 'lovetree-test', subjectId: account };
  };
  const seen = [];
  const client = { metadata: async (input) => { seen.push(input); return { videoId: ID, title: 'T', authorName: 'A', thumbnailUrl: '', cached: false }; } };
  const handle = createTiktokOembedHandler({ authenticate, productId: 'lovetree-test', client, ttlMs: 60_000, ...overrides });
  const call = (method, path, { account, query } = {}) => handle({ method, path, query: new URLSearchParams(query || {}), headers: account ? { account } : {} });
  return { call, seen, handle };
}

test('#791 oEmbed 경로는 인증을 요구하고 GET만 받는다', async () => {
  const { call, seen } = handler();
  assert.equal((await call('GET', '/api/tiktok/oembed', { query: { url: 'https://www.tiktok.com/@a/video/' + ID } })).status, 401);
  assert.equal((await call('POST', '/api/tiktok/oembed', { account: 'bob', query: { url: 'https://www.tiktok.com/@a/video/' + ID } })).status, 405);
  const ok = await call('GET', '/api/tiktok/oembed', { account: 'bob', query: { url: 'https://www.tiktok.com/@a/video/' + ID } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.videoId, ID);
  assert.equal(ok.headers['cache-control'], 'private, max-age=60');
  assert.equal(ok.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual(seen, ['https://www.tiktok.com/@a/video/' + ID]);
  const bad = await call('GET', '/api/tiktok/oembed', { account: 'bob', query: { url: 'https://evil.example/x' } });
  assert.equal(bad.status, 400);
});

// #791: 짧은 주소(vm·vt)를 담을 때 순간의 주소를 정식 주소로 바꿔 저장한다. 정식 주소는 응답 html의 cite 값이고,
// 호스트(www.tiktok.com)·모양(@사용자/video/19자리)·번호가 모두 맞을 때만 쓴다.
const CITE_HTML = '<blockquote class="tiktok-embed" cite="https://www.tiktok.com/@scout2015/video/' + ID + '" data-video-id="' + ID + '" style="max-width: 605px;"><section></section></blockquote>';

test('#791 정식 주소는 cite에서만 얻고 번호·호스트·모양이 틀리면 버린다', () => {
  assert.equal(tiktokCanonicalFromOembed(ID, { html: CITE_HTML }), 'https://www.tiktok.com/@scout2015/video/' + ID);
  assert.equal(tiktokCanonicalFromOembed('7300000000000000002', { html: CITE_HTML }), '', '번호가 다르면 버린다');
  for (const cite of [
    'https://evil.example/@a/video/' + ID,
    'https://www.tiktok.com.evil.example/@a/video/' + ID,
    'http://www.tiktok.com/@a/video/' + ID,
    'https://www.tiktok.com/@a/video/123',
    'https://www.tiktok.com/@a b/video/' + ID,
    'javascript:alert(1)'
  ]) {
    assert.equal(tiktokCanonicalFromOembed(ID, { html: '<blockquote cite="' + cite + '"></blockquote>' }), '', cite);
  }
  assert.equal(tiktokCanonicalFromOembed(ID, {}), '');
  assert.equal(tiktokCanonicalFromOembed(ID, { html: 5 }), '');
});

test('#791 짧은 주소 조회는 번호·제목·썸네일·정식 주소를 돌려주고 같은 주소는 캐시한다', async () => {
  let calls = 0;
  const client = createTiktokOembedClient({ fetchImpl: async (url) => {
    calls += 1;
    const parsed = new URL(url);
    if (parsed.hostname === 'vm.tiktok.com') {
      // 짧은 주소는 한 번 따라가 정식 주소에서 번호를 얻는다(oEmbed는 짧은 주소를 400으로 돌려준다).
      return { ok: false, status: 302, headers: { get: (k) => String(k).toLowerCase() === 'location' ? 'https://www.tiktok.com/@scout2015/video/' + ID + '?is_from_webapp=1&sender_device=pc' : null }, async json() { return {}; } };
    }
    assert.equal(parsed.pathname, '/oembed');
    assert.equal(parsed.searchParams.get('url'), 'https://www.tiktok.com/@scout2015/video/' + ID);
    return jsonResponse({ ...meta, html: CITE_HTML });
  } });
  const first = await client.metadata('https://vm.tiktok.com/ZM8abc/');
  assert.deepEqual({ ...first, cached: undefined }, {
    videoId: ID, title: '바다 산책', authorName: '러브트리', thumbnailUrl: meta.thumbnail_url,
    canonicalUrl: 'https://www.tiktok.com/@scout2015/video/' + ID, cached: undefined
  });
  assert.equal((await client.metadata('https://vm.tiktok.com/ZM8abc/')).cached, true);
  assert.equal((await client.metadata(ID)).cached, true, '번호로도 캐시가 이어진다');
  assert.equal(calls, 2, '짧은 주소 해석 1회 + oEmbed 1회만 부른다');
});

// #2672: 운영 oEmbed는 제목·표지를 담지 않으므로(2026-12 실측) 영상 페이지의 정적 데이터로 채운다.
// 제목이 끝내 없으면 오래 캐시하지 않는다 — 빈 답을 24시간 들고 있으면 실제 제목이 생겨도 비어 보인다.
test('#2672 oEmbed에 제목이 없으면 영상 페이지에서 제목·올린 사람·표지를 채우고, 빈 답은 캐시하지 않는다', async () => {
  const pageHtml = '<html><head><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
    + JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: {
      id: ID, desc: '페이지 설명 제목', author: { uniqueId: 'pageauthor', nickname: '페이지 작가' },
      video: { originCover: 'https://p16-common-va.tiktokcdn.com/obj/cover.jpg' }
    } } } } })
    + '</script></head></html>';
  assert.deepEqual(pageMetadataFromHtml(pageHtml, ID), { title: '페이지 설명 제목', authorName: 'pageauthor', thumbnailUrl: 'https://p16-common-va.tiktokcdn.com/obj/cover.jpg' });
  assert.deepEqual(pageMetadataFromHtml(pageHtml, '7300000000000000002'), { title: '', authorName: '', thumbnailUrl: '' }, '다른 번호의 페이지는 쓰지 않는다');
  const embedOnly = { html: '<iframe src="https://www.tiktok.com/player/v1/' + ID + '?aid=1988"></iframe>', embed_product_id: ID, type: 'video' };
  let oembedCalls = 0;
  const client = createTiktokOembedClient({ fetchImpl: async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/oembed') { oembedCalls += 1; return jsonResponse(embedOnly); }
    return { ok: true, status: 200, url, headers: { get: () => null }, async text() { return pageHtml; } };
  } });
  const filled = await client.metadata(ID);
  assert.deepEqual([filled.title, filled.authorName, filled.thumbnailUrl], ['페이지 설명 제목', 'pageauthor', 'https://p16-common-va.tiktokcdn.com/obj/cover.jpg'], 'oEmbed에 없는 칸을 페이지가 채운다');
  assert.equal((await client.metadata(ID)).cached, true, '제목을 얻은 답은 캐시한다');

  let emptyCalls = 0;
  const emptyClient = createTiktokOembedClient({ fetchImpl: async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/oembed') { emptyCalls += 1; return jsonResponse(embedOnly); }
    return { ok: true, status: 200, url, headers: { get: () => null }, async text() { return '<html></html>'; } };
  } });
  const empty = await emptyClient.metadata(ID);
  assert.equal(empty.title, '', '페이지에도 제목이 없으면 빈 제목으로 둔다(지어내지 않는다)');
  await emptyClient.metadata(ID);
  assert.equal(emptyCalls, 2, '빈 답은 캐시하지 않아 다시 묻는다');
  assert.equal(emptyClient.size(), 0);
});

test('#791 외부 틱톡이 실패하면 서버는 지어내지 않고 오류 코드를 그대로 돌려준다', async () => {
  for (const [status, code] of [[400, 'tiktok_missing'], [403, 'tiktok_private'], [404, 'tiktok_not_found'], [500, 'tiktok_metadata']]) {
    const client = createTiktokOembedClient({ fetchImpl: async () => jsonResponse({}, status) });
    await assert.rejects(() => client.metadata('https://www.tiktok.com/@a/video/' + ID), (error) => error instanceof ApiError && error.code === code, String(status));
  }
  const unreachable = createTiktokOembedClient({ fetchImpl: async () => { throw new Error('offline'); } });
  await assert.rejects(() => unreachable.metadata(ID), (error) => error instanceof ApiError && error.code === 'tiktok_unreachable');
});

test('보안 점검 2026-12-18: 틱톡 oEmbed 요청은 로그인 계정 기준 분당 60회로 제한한다', async () => {
  const { createRateLimiter } = await import('../server/rate-limit.js');
  const limiter = createRateLimiter({ now: () => 1000 });
  const { call, seen } = handler({ rateLimiter: limiter });
  const query = { url: 'https://www.tiktok.com/@artist/video/7300000000000000001' };
  for (let i = 0; i < 60; i += 1) {
    assert.equal((await call('GET', '/api/tiktok/oembed', { account: 'alice', query })).status, 200);
  }
  const blocked = await call('GET', '/api/tiktok/oembed', { account: 'alice', query });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  assert.equal((await call('GET', '/api/tiktok/oembed', { account: 'bob', query })).status, 200, '다른 사람 한도와 섞이지 않는다');
  assert.equal(seen.length, 61, '한도가 넘은 요청은 업스트림을 부르지 않는다');
});

test('보안 점검 2026-12-18: 유튜브·틱톡 oEmbed는 한 계정의 분당 60회 한도를 함께 쓴다', async () => {
  const { createRateLimiter } = await import('../server/rate-limit.js');
  const { createYoutubeOembedHandler } = await import('../server/youtube-oembed.js');
  const limiter = createRateLimiter({ now: () => 1000 });
  const authenticate = async (request) => {
    const account = request?.headers?.account;
    if (!account) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: 'lovetree-test', subjectId: account };
  };
  const youtube = createYoutubeOembedHandler({ authenticate, productId: 'lovetree-test', client: { metadata: async (videoId) => ({ videoId }) }, rateLimiter: limiter });
  const tiktok = createTiktokOembedHandler({ authenticate, productId: 'lovetree-test', client: { metadata: async () => ({ videoId: ID }) }, rateLimiter: limiter });
  const yt = () => youtube({ method: 'GET', path: '/api/youtube/oembed', query: new URLSearchParams({ v: 'abcdefghijk' }), headers: { account: 'alice' } });
  const tt = () => tiktok({ method: 'GET', path: '/api/tiktok/oembed', query: new URLSearchParams({ url: 'https://www.tiktok.com/@artist/video/7300000000000000001' }), headers: { account: 'alice' } });
  for (let i = 0; i < 55; i += 1) assert.equal((await yt()).status, 200);
  for (let i = 0; i < 5; i += 1) assert.equal((await tt()).status, 200);
  assert.equal((await tt()).status, 429, '유튜브에서 55번 쓴 계정은 틱톡 6번째에서 막힌다');
});
