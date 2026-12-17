import test from 'node:test';
import assert from 'node:assert/strict';
import { vimeoVideoId, vimeoWatchUrl, exposedMetadata, createVimeoOembedClient, createVimeoOembedHandler } from '../server/vimeo-oembed.js';
import { ApiError } from '../server/errors.js';
import { fetchVimeoMetadata, vimeoSaveFields } from '../public/v41/video-title.mjs';
import { normalizeMomentSource } from '../src/domain.js';
import { momentSourceOf, sourceFieldsOf } from '../public/v41/moment-source.mjs';
import { parseMomentLink } from '../src/media.js';
import { bindVimeoFrame, vimeoEmbedUrl, createVimeoQueuePlayer } from '../public/v41/vimeo-player.mjs';

const ID = '123456789';
const jsonResponse = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, async json() { return data; } });
const meta = { title: '바다 산책', author_name: 'Vimeo Staff', thumbnail_url: 'https://i.vimeocdn.com/video/123456789_640.jpg', html: '<iframe src="https://player.vimeo.com/video/123456789"></iframe>' };

test('#791 비메오 번호 추출은 여러 모양만 받고 닮은 호스트는 거부한다', () => {
  assert.equal(vimeoVideoId(ID), ID);
  assert.equal(vimeoVideoId('https://vimeo.com/123456789'), ID);
  assert.equal(vimeoVideoId('https://www.vimeo.com/123456789?autoplay=1'), ID);
  assert.equal(vimeoVideoId('https://player.vimeo.com/video/123456789'), ID);
  assert.equal(vimeoVideoId('https://vimeo.com/channels/staffpicks/123456789'), ID);
  assert.equal(vimeoVideoId('https://vimeo.com/123456789/abcdef1234'), ID);
  for (const bad of ['', '   ', 'https://vimeo.com/artist', 'https://vimeo.com.evil.example/123456789', 'https://example.test/123456789', 'javascript:alert(1)', 'http://vimeo.com/123456789', 'https://player.vimeo.com/123456789']) {
    assert.equal(vimeoVideoId(bad), null, bad);
  }
  assert.equal(vimeoWatchUrl('https://vimeo.com/123456789/abcdef1234'), 'https://vimeo.com/123456789/abcdef1234', '미등록 공개 주소는 해시를 살린다');
  assert.equal(vimeoWatchUrl('https://player.vimeo.com/video/123456789'), 'https://vimeo.com/123456789');
  assert.equal(vimeoWatchUrl('https://player.vimeo.com/video/123456789?h=abcdef1234'), 'https://vimeo.com/123456789/abcdef1234', '#2672: 재생 주소의 해시도 살린다');
  assert.equal(vimeoWatchUrl('https://evil.example/123456789'), '');
});

test('#791 표시 필드만 남기고 정식 주소는 검증된 번호로 만든다', () => {
  const clean = exposedMetadata(ID, { ...meta, provider_name: 'Vimeo', author_url: 'https://vimeo.com/x' });
  assert.deepEqual(Object.keys(clean).sort(), ['authorName', 'canonicalUrl', 'thumbnailUrl', 'title', 'videoId']);
  assert.equal(clean.canonicalUrl, 'https://vimeo.com/123456789');
  assert.equal(clean.thumbnailUrl, meta.thumbnail_url);
  assert.equal(exposedMetadata(ID, { thumbnail_url: 'http://i.vimeocdn.com/x.jpg' }).thumbnailUrl, '');
  assert.equal(exposedMetadata(ID, { title: 'x'.repeat(500) }).title.length, 200);
});

test('#791 성공 응답은 캐시하고 실패는 캐시하지 않는다', async () => {
  let calls = 0;
  const client = createVimeoOembedClient({ fetchImpl: async (url, init) => {
    calls += 1;
    assert.match(url, /^https:\/\/vimeo\.com\/api\/oembed\.json\?url=/);
    assert.equal(init.redirect, 'error');
    return jsonResponse(meta);
  } });
  const first = await client.metadata('https://vimeo.com/123456789');
  assert.equal(first.cached, false);
  assert.equal(first.videoId, ID);
  assert.equal((await client.metadata(ID)).cached, true);
  assert.equal(calls, 1);

  let failCalls = 0;
  const failing = createVimeoOembedClient({ fetchImpl: async () => { failCalls += 1; return jsonResponse({}, 500); } });
  await assert.rejects(() => failing.metadata(ID), (error) => error instanceof ApiError && error.code === 'vimeo_metadata' && error.status === 502);
  await assert.rejects(() => failing.metadata(ID), (error) => error.code === 'vimeo_metadata');
  assert.equal(failCalls, 2);
  assert.equal(failing.size(), 0);
});

test('#791 비공개·없는 영상은 코드 그대로 돌려준다', async () => {
  for (const [status, code] of [[401, 'vimeo_private'], [403, 'vimeo_embed_forbidden'], [404, 'vimeo_not_found'], [500, 'vimeo_metadata']]) {
    const client = createVimeoOembedClient({ fetchImpl: async () => jsonResponse({}, status) });
    await assert.rejects(() => client.metadata('https://vimeo.com/123456789'), (error) => error instanceof ApiError && error.code === code, String(status));
  }
  const unreachable = createVimeoOembedClient({ fetchImpl: async () => { throw new Error('offline'); } });
  await assert.rejects(() => unreachable.metadata(ID), (error) => error instanceof ApiError && error.code === 'vimeo_unreachable');
});

function handler(overrides = {}) {
  const authenticate = async (request) => {
    const account = request?.headers?.account;
    if (!account) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: 'lovetree-test', subjectId: account };
  };
  const seen = [];
  const client = { metadata: async (input) => { seen.push(input); return { videoId: ID, title: 'T', authorName: 'A', thumbnailUrl: '', canonicalUrl: 'https://vimeo.com/123456789', cached: false }; } };
  const handle = createVimeoOembedHandler({ authenticate, productId: 'lovetree-test', client, ttlMs: 60_000, ...overrides });
  const call = (method, path, { account, query } = {}) => handle({ method, path, query: new URLSearchParams(query || {}), headers: account ? { account } : {} });
  return { call, seen, handle };
}

test('#791 비메오 oEmbed 경로는 인증을 요구하고 GET만 받는다', async () => {
  const { call, seen } = handler();
  assert.equal((await call('GET', '/api/vimeo/oembed', { query: { url: 'https://vimeo.com/123456789' } })).status, 401);
  assert.equal((await call('POST', '/api/vimeo/oembed', { account: 'bob', query: { url: 'https://vimeo.com/123456789' } })).status, 405);
  const ok = await call('GET', '/api/vimeo/oembed', { account: 'bob', query: { url: 'https://vimeo.com/123456789' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.videoId, ID);
  assert.equal(ok.headers['cache-control'], 'private, max-age=60');
  assert.equal(ok.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual(seen, ['https://vimeo.com/123456789']);
  assert.equal((await call('GET', '/api/vimeo/oembed', { account: 'bob', query: { url: 'https://evil.example/x' } })).status, 400);
});

// 클라이언트: 비공개는 blocked, 그 밖의 실패는 null이라 주소만으로 담아 링크 상자로 물러난다(틱톡과 같은 규칙).
test('#791 비메오 정보 조회는 비공개만 blocked로 가르고 실패는 null이다', async () => {
  const okFetch = async (path) => {
    assert.match(path, /^\/api\/vimeo\/oembed\?url=/);
    return { ok: true, json: async () => ({ videoId: ID, title: '바다 산책', authorName: 'Vimeo Staff', thumbnailUrl: meta.thumbnail_url, canonicalUrl: 'https://vimeo.com/123456789' }) };
  };
  const metaGot = await fetchVimeoMetadata('https://vimeo.com/123456789', okFetch);
  assert.deepEqual(vimeoSaveFields(metaGot), {
    platform: 'vimeo', videoId: ID,
    mediaMetadata: { title: '바다 산책', channel: 'Vimeo Staff', thumbnail: meta.thumbnail_url }
  });
  for (const code of ['vimeo_private', 'vimeo_embed_forbidden']) {
    const denied = async () => ({ ok: false, status: 403, json: async () => ({ error: { code, message: 'x' } }) });
    assert.deepEqual(await fetchVimeoMetadata('https://vimeo.com/123456789', denied), { blocked: true }, code);
  }
  const missing = async () => ({ ok: false, status: 404, json: async () => ({ error: { code: 'vimeo_not_found', message: 'x' } }) });
  assert.equal(await fetchVimeoMetadata('https://vimeo.com/123456789', missing), null, '없는 영상은 막지 않고 주소만 담는다');
  const boom = async () => { throw new Error('network'); };
  assert.equal(await fetchVimeoMetadata('https://vimeo.com/123456789', boom), null);
  assert.deepEqual(vimeoSaveFields(null), {});
  assert.deepEqual(vimeoSaveFields({ blocked: true }), {});
});

// 저장·표시 규칙: 출처 한 벌과 도메인이 비메오 칸을 함께 받는다(가로 영상).
test('#791 비메오 출처 칸은 저장·표시 한 벌에서 같은 모양이다', () => {
  assert.deepEqual(normalizeMomentSource({ url: 'https://vimeo.com/123456789', platform: 'vimeo', videoId: ID }), { platform: 'vimeo', videoId: ID });
  assert.deepEqual(normalizeMomentSource({ url: 'https://player.vimeo.com/video/123456789', platform: 'vimeo', videoId: ID }), { platform: 'vimeo', videoId: ID });
  assert.deepEqual(normalizeMomentSource({ url: 'https://www.youtube.com/watch?v=abc12345678', platform: 'vimeo', videoId: ID }), {}, '유튜브 주소에는 붙지 않는다');
  assert.deepEqual(normalizeMomentSource({ url: 'https://vimeo.com/123456789', platform: 'vimeo', videoId: 'abc' }), {});
  const source = momentSourceOf({ url: 'https://vimeo.com/123456789', platform: 'vimeo', videoId: ID }, parseMomentLink);
  assert.equal(source.platform, 'vimeo');
  assert.equal(source.vertical, false);
  assert.equal(source.needsResolve, false);
  assert.equal(source.openUrl, 'https://vimeo.com/123456789');
  assert.deepEqual(sourceFieldsOf(source), { platform: 'vimeo', videoId: ID });
  const fromUrl = momentSourceOf({ url: 'https://player.vimeo.com/video/123456789' }, parseMomentLink);
  assert.equal(fromUrl.platform, 'vimeo');
  assert.deepEqual(sourceFieldsOf(fromUrl), { platform: 'vimeo', videoId: ID });
});

// 재생기: ready에 시작 초로 이동하고 끝 초에서 멈춘다(유튜브·틱톡과 같은 규칙). 오류는 한 번만 알린다.
test('#791 비메오 재생기는 시작·끝 초를 지키고 오류를 한 번 알린다', () => {
  const handlers = [];
  const prevAdd = globalThis.addEventListener;
  const prevRemove = globalThis.removeEventListener;
  globalThis.addEventListener = (type, fn) => { if (type === 'message') handlers.push(fn); };
  globalThis.removeEventListener = (type, fn) => { const i = handlers.indexOf(fn); if (i >= 0) handlers.splice(i, 1); };
  try {
    assert.equal(vimeoEmbedUrl(ID, { autoplay: true }), 'https://player.vimeo.com/video/123456789?autoplay=1');
    assert.equal(vimeoEmbedUrl('x'), '');
    const sent = [];
    const win = { postMessage: (msg) => sent.push(JSON.parse(msg)) };
    const frame = { contentWindow: win };
    const states = [];
    let ended = 0;
    let errors = 0;
    let times = [];
    const session = bindVimeoFrame(frame, {
      startSeconds: 42, endSeconds: 90, autoplay: true,
      onState: (s) => states.push(s),
      onTime: (sec) => times.push(sec),
      onEnded: () => { ended += 1; },
      onError: () => { errors += 1; }
    });
    const emit = (data) => { for (const fn of [...handlers]) fn({ origin: 'https://player.vimeo.com', source: win, data }); };
    emit(JSON.stringify({ event: 'ready' }));
    assert.deepEqual(sent, [{ method: 'setCurrentTime', value: 42 }, { method: 'play' }]);
    emit({ event: 'play' });
    emit(JSON.stringify({ event: 'timeupdate', data: { seconds: 50, duration: 120 } }));
    assert.deepEqual(states, [1]);
    assert.deepEqual(times, [50]);
    assert.equal(session.getCurrentTime(), 50);
    assert.equal(session.getDuration(), 120);
    emit(JSON.stringify({ event: 'timeupdate', data: { seconds: 90, duration: 120 } }));
    assert.equal(ended, 1, '끝 초에서 멈춘다');
    assert.deepEqual(sent.at(-1), { method: 'pause' });
    emit(JSON.stringify({ event: 'timeupdate', data: { seconds: 95, duration: 120 } }));
    assert.equal(ended, 1, '끝난 뒤에는 한 번만');
    emit(JSON.stringify({ event: 'ended' }));
    assert.equal(ended, 1);
    emit(JSON.stringify({ event: 'error', data: { code: 403 } }));
    emit(JSON.stringify({ event: 'error', data: { code: 403 } }));
    assert.equal(errors, 1);
    // 남의 출처 메시지는 무시한다.
    for (const fn of [...handlers]) fn({ origin: 'https://evil.example', source: win, data: JSON.stringify({ event: 'pause' }) });
    assert.deepEqual(states, [1]);
    session.destroy();
    assert.equal(handlers.length, 0);
  } finally {
    if (prevAdd === undefined) delete globalThis.addEventListener; else globalThis.addEventListener = prevAdd;
    if (prevRemove === undefined) delete globalThis.removeEventListener; else globalThis.removeEventListener = prevRemove;
  }
});

test('#791 비메오 대기열 재생기는 플랫폼을 밝히고 iframe을 만든다', () => {
  const children = [];
  const host = { replaceChildren(next) { children.length = 0; if (next) children.push(next); } };
  const states = [];
  const fakeDoc = { createElement: () => ({ className: '', id: '', title: '', src: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() {} }) };
  const player = createVimeoQueuePlayer(host, { onStateChange: (e) => states.push(e.data), onError: () => {}, doc: fakeDoc });
  assert.equal(player.platform, 'vimeo');
  player.loadVideoById({ videoId: ID, startSeconds: 42, endSeconds: 90 });
  assert.equal(children.length, 1);
  assert.match(children[0].src, /^https:\/\/player\.vimeo\.com\/video\/123456789\?autoplay=1/);
  assert.equal(player.getVideoId(), ID);
  player.destroy();
});

test('보안 점검 2026-12-18: 비메오 oEmbed 요청은 로그인 계정 기준 분당 60회로 제한한다', async () => {
  const { createRateLimiter } = await import('../server/rate-limit.js');
  const limiter = createRateLimiter({ now: () => 1000 });
  const { call, seen } = handler({ rateLimiter: limiter });
  const query = { url: 'https://vimeo.com/123456789' };
  for (let i = 0; i < 60; i += 1) {
    assert.equal((await call('GET', '/api/vimeo/oembed', { account: 'alice', query })).status, 200);
  }
  const blocked = await call('GET', '/api/vimeo/oembed', { account: 'alice', query });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  assert.equal((await call('GET', '/api/vimeo/oembed', { account: 'bob', query })).status, 200, '다른 사람 한도와 섞이지 않는다');
  assert.equal(seen.length, 61, '한도가 넘은 요청은 업스트림을 부르지 않는다');
});
