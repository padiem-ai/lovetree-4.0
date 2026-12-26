// 러브트리 5.1 이야기책(/v51/story?b=번호) 링크 미리보기 카드 시험.
// 링크 미리보기 봇에게는 책 제목·순간 수·표지 그림 카드를,
// 사람에게는 /v51/ 앱 문서를 그대로 준다. 메모·한마디·보낸 사람 이름·순간 제목은 카드에 넣지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createStoryPreview, storyCardFor } from '../functions/_lib/story-preview.mjs';
import { CARD_IMAGE_URL, PRODUCTION_HOST } from '../functions/_lib/search-meta.mjs';

const UPSTREAM = 'https://api.lovetree.example';
const ENV = { LOVETREE_API_ORIGIN: UPSTREAM };
const DEV = 'https://lovetree-4-0.pages.dev';
const PROD = `https://${PRODUCTION_HOST}`;
const BOOK_ID = 'sb.' + 'A'.repeat(43);
const YT1 = 'dQw4w9WgXcQ';
const YT2 = 'M7lc1UVf-VE';
const TIKTOK = '7234567890123456789';
const thumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const BOT_UA = 'kakaotalk 10.0';

function jsonReply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function recorder(reply) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method, headers: init.headers || {}, body: init.body });
    return typeof reply === 'function' ? reply(url, init) : reply;
  };
  fetcher.calls = calls;
  return fetcher;
}

function bookResponse(overrides = {}) {
  const { moments = [{ id: 'm1', videoId: YT1, start: 0, end: 12, links: [] }], ...rest } = overrides;
  return jsonReply({
    book: {
      bookId: BOOK_ID,
      title: '여름의 기억',
      sentAt: '2026-12-26T00:00:00.000Z',
      ...rest,
      moments
    }
  });
}

function botCall(url, { fetcher, timeoutMs, env = ENV, ua = BOT_UA, method = 'GET', headers = {} } = {}) {
  const preview = createStoryPreview({ fetcher: fetcher || recorder(bookResponse()), ...(timeoutMs !== undefined ? { timeoutMs } : {}) });
  return preview({ request: new Request(url, { method, headers: { 'user-agent': ua, ...headers } }), env });
}

test('_routes.json 이 /v51/story 를 함수로 보내고 story 함수가 있다', async () => {
  const routes = JSON.parse(await readFile(new URL('../public/_routes.json', import.meta.url), 'utf8'));
  assert.ok(routes.include.includes('/v51/story'), '/v51/story 가 함수 include 에 있어야 한다');
  const entry = await import('../functions/v51/story.js');
  assert.equal(typeof entry.onRequest, 'function');
});

test('보통 책: 제목·순간 수·첫 유튜브 순간 그림 카드와 noindex, 짧은 캐시', async () => {
  const fetcher = recorder(bookResponse());
  const response = await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, { fetcher });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  const cache = String(response.headers.get('cache-control') || '');
  const maxAge = Number((cache.match(/max-age=(\d+)/) || [])[1] || NaN);
  assert.ok(Number.isFinite(maxAge) && maxAge > 0 && maxAge <= 300, '책을 거둔 뒤 5분 안에 바뀌도록 캐시가 짧아야 한다: ' + cache);
  const html = await response.text();
  assert.match(html, /<meta property="og:title" content="여름의 기억">/);
  assert.match(html, /<meta property="og:description" content="순간 1개">/);
  assert.match(html, /<meta name="description" content="순간 1개">/);
  assert.match(html, new RegExp(`<meta property="og:image" content="${thumb(YT1)}">`));
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, new RegExp(`<link rel="canonical" href="${PROD}/v51/story\\?b=${BOOK_ID}">`));
  assert.match(html, new RegExp(`<meta property="og:url" content="${PROD}/v51/story\\?b=${BOOK_ID}">`));
  assert.ok(html.includes(`${DEV}/v51/story?b=${BOOK_ID}`), '앱 문서로 넘기는 링크가 책 주소를 지킨다');
  assert.equal(fetcher.calls.length, 1);
  assert.equal(fetcher.calls[0].url, `${UPSTREAM}/api/v5/story-books/${BOOK_ID}`);
  assert.equal(fetcher.calls[0].method, 'GET');
});

test('cover 가 있는 책은 cover 순간의 그림을 쓴다(art.photos 보다 먼저)', async () => {
  const fetcher = recorder(bookResponse({
    cover: 'm2',
    art: { cover: 0, photos: ['m1'] },
    moments: [
      { id: 'm1', videoId: YT1, start: 0, end: 5, links: [] },
      { id: 'm2', videoId: YT2, start: 0, end: 5, links: [] }
    ]
  }));
  const html = await (await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, { fetcher })).text();
  assert.match(html, new RegExp(`<meta property="og:image" content="${thumb('M7lc1UVf-VE')}">`));
  assert.doesNotMatch(html, /og:image:width/);
});

test('cover 가 없고 art.photos 만 있으면 art.photos 첫 순간 그림을 쓴다', async () => {
  const fetcher = recorder(bookResponse({
    art: { cover: 1, photos: ['m2', 'm1'] },
    moments: [
      { id: 'm1', videoId: YT1, start: 0, end: 5, links: [] },
      { id: 'm2', videoId: YT2, start: 0, end: 5, links: [] }
    ]
  }));
  const html = await (await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, { fetcher })).text();
  assert.match(html, new RegExp(`<meta property="og:image" content="${thumb(YT2)}">`));
});

test('틱톡만 있는 책은 유튜브 순간이 없어 기본 카드 그림을 쓴다', async () => {
  const fetcher = recorder(bookResponse({
    moments: [{ id: 'm1', tiktok: TIKTOK, start: 0, end: 10, links: [`https://www.tiktok.com/@tester/video/${TIKTOK}`] }]
  }));
  const response = await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, { fetcher });
  const html = await response.text();
  assert.match(html, /<meta property="og:title" content="여름의 기억">/);
  assert.match(html, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL.replace(/[.?]/g, '\\$&')}">`));
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:image:height" content="630">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
});

test('제목의 <script> 와 따옴표는 escape 되고 빈 제목은 화면의 기본 이름을 쓴다', async () => {
  const evil = `<script>alert("x")</script> '작은따옴표' & "쌍따옴표"`;
  const html = await (await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, {
    fetcher: recorder(bookResponse({ title: evil }))
  })).text();
  assert.doesNotMatch(html, /<script>alert\(/);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('&#39;작은따옴표&#39;'));
  assert.ok(html.includes('&amp; &quot;쌍따옴표&quot;'));
  const empty = await (await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, {
    fetcher: recorder(bookResponse({ title: '   ' }))
  })).text();
  assert.match(empty, /<meta property="og:title" content="이야기책">/);
  assert.match(empty, /<title>이야기책 · 러브트리<\/title>/);
});

test('없는 책·가린 책·서버 오류·시간 초과는 제목과 그림이 없는 기본 카드다', async () => {
  const cases = [
    ['없는 책 404', () => jsonReply({ error: { code: 'story_not_found' } }, 404)],
    ['가린 책 404', () => jsonReply({ error: { code: 'story_not_found' } }, 404)],
    ['가린 책 403', () => jsonReply({ error: { code: 'story_forbidden' } }, 403)],
    ['서버 500', () => jsonReply({ error: { code: 'internal_error' } }, 500)],
    ['연결 실패', () => { throw new Error('down'); }],
    ['JSON 이 아닌 응답', () => new Response('<html>fallback</html>', { status: 200, headers: { 'content-type': 'text/html' } })]
  ];
  for (const [label, reply] of cases) {
    const response = await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, { fetcher: recorder(reply) });
    assert.equal(response.status, 200, label);
    assert.equal(response.headers.get('cache-control'), 'no-store', label);
    const html = await response.text();
    assert.match(html, /<meta property="og:title" content="러브트리">/, label);
    assert.match(html, /<meta property="og:description" content="좋아하는 순간을 모아 두는 곳">/, label);
    assert.match(html, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL.replace(/[.?]/g, '\\$&')}">`), label);
    assert.match(html, /<meta name="robots" content="noindex">/, label);
    assert.doesNotMatch(html, /여름의 기억|i\.ytimg\.com/, label);
    assert.match(html, /location\.replace\(location\.origin\+"\/v51\/story\?b=/, label);
  }
  // 시간 초과: 신호를 무시하는 fetcher 라도 정해진 시간 안에 기본 카드로 끝난다.
  let aborted = false;
  const slow = (url, init = {}) => new Promise(() => {
    init.signal?.addEventListener('abort', () => { aborted = true; });
  });
  const started = Date.now();
  const timed = await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, { fetcher: recorder(slow), timeoutMs: 25 });
  const elapsed = Date.now() - started;
  assert.equal(timed.status, 200);
  assert.ok(elapsed < 1500, `시간 초과가 빨리 끝나야 한다: ${elapsed}ms`);
  assert.equal(aborted, true, '시간 초과 때 서버 요청을 끊는다');
  const timedHtml = await timed.text();
  assert.match(timedHtml, /<meta property="og:title" content="러브트리">/);
  assert.match(timedHtml, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL.replace(/[.?]/g, '\\$&')}">`));
  assert.equal(timed.headers.get('cache-control'), 'no-store');
});

test('책 번호 모양이 아니면 서버에 묻지 않는다', async () => {
  const bads = [
    '', 'sb.short', 'sb.' + 'A'.repeat(42), 'sb.' + 'A'.repeat(44),
    'sb.' + 'A'.repeat(42) + '!', 'xx.' + 'A'.repeat(43),
    encodeURIComponent('<script>alert(1)</script>')
  ];
  for (const bad of bads) {
    const fetcher = recorder(bookResponse());
    const url = `${DEV}/v51/story?${bad ? `b=${bad}&` : ''}lang=ko`;
    const response = await botCall(url, { fetcher });
    assert.equal(response.status, 200, bad);
    const html = await response.text();
    assert.match(html, /<meta property="og:title" content="러브트리">/, bad);
    assert.match(html, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL.replace(/[.?]/g, '\\$&')}">`), bad);
    assert.equal(/<script>alert/.test(html), false, '주소 글자를 카드에 그대로 넣지 않는다: ' + bad);
    assert.equal(fetcher.calls.length, 0, '잘못된 번호는 서버 요청 0번: ' + bad);
  }
});

test('b 말고 다른 값은 서버로 넘기지 않고 쿠키·로그인 정보도 넘기지 않는다', async () => {
  const env = { ...ENV, LOVETREE_PROXY_SECRET: 'proof-secret' };
  const fetcher = recorder(bookResponse());
  const url = `${DEV}/v51/story?b=${BOOK_ID}&who=별명&title=evil&memo=secret&cookie=abc&lang=ko`;
  const response = await botCall(url, {
    fetcher, env,
    headers: { cookie: 'session=very-secret', authorization: 'Bearer very-secret', 'x-lovetree-subject': 'sub_secret' }
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(html.includes('very-secret'), false, '쿠키·로그인 값이 응답에 없다');
  assert.equal(html.includes('evil'), false, '다른 쿼리 값이 카드에 없다');
  assert.equal(fetcher.calls.length, 1);
  assert.equal(fetcher.calls[0].url, `${UPSTREAM}/api/v5/story-books/${BOOK_ID}`, '서버 주소에는 검증한 책 번호만 붙는다');
  const headers = fetcher.calls[0].headers;
  assert.equal(headers.cookie, undefined, '쿠키를 넘기지 않는다');
  assert.equal(headers.authorization, undefined, '로그인 정보를 넘기지 않는다');
  assert.equal(headers['x-lovetree-subject'], undefined);
  assert.equal(headers.accept, 'application/json');
  assert.equal(headers['x-lovetree-proxy-proof'], 'proof-secret');
});

test('메모·한마디·보낸 사람 이름·순간 제목은 카드에 나오지 않는다', async () => {
  const secrets = ['메모비밀글', '한마디비밀글', '보낸사람이름', '보낸사람별명', '순간제목비밀', 'who비밀', 'link비밀'];
  const fetcher = recorder(bookResponse({
    who: 'who비밀',
    senderName: '보낸사람이름',
    senderNickname: '보낸사람별명',
    moments: [{
      id: 'm1', videoId: YT1, start: 0, end: 10, links: ['https://example.com/link비밀'],
      title: '순간제목비밀', memo: '메모비밀글', note: '한마디비밀글'
    }]
  }));
  const response = await botCall(`${DEV}/v51/story?b=${BOOK_ID}&lang=ko`, { fetcher });
  const html = await response.text();
  for (const secret of secrets) assert.equal(html.includes(secret), false, `카드에 ${secret} 이 없어야 한다`);
  assert.match(html, /<meta property="og:title" content="여름의 기억">/);
  assert.match(html, /<meta property="og:description" content="순간 1개">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/i\.ytimg\.com\/vi\/dQw4w9WgXcQ\/hqdefault\.jpg">/);
});

test('사람에게는 지금처럼 /v51/ 앱 문서를 그대로 주고 서버를 부르지 않는다', async () => {
  const seen = [];
  const env = {
    ...ENV,
    ASSETS: {
      fetch: async (request) => {
        seen.push(new URL(request.url).pathname);
        return new Response('<!doctype html><title>app</title>', {
          status: 200, headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=0' }
        });
      }
    }
  };
  const fetcher = recorder(bookResponse());
  const response = await createStoryPreview({ fetcher })({
    request: new Request(`${DEV}/v51/story?b=${BOOK_ID}`, { headers: { 'user-agent': 'Mozilla/5.0 Chrome/126.0' } }),
    env,
    next: () => { throw new Error('next 를 부르면 안 된다'); }
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '<!doctype html><title>app</title>');
  assert.deepEqual(seen, ['/v51/']);
  assert.equal(fetcher.calls.length, 0, '사람 요청은 서버를 부르지 않는다');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex');

  // 잘못된 번호·서버 오류와 상관없이 사람은 앱 문서를 받는다.
  for (const url of [`${DEV}/v51/story`, `${DEV}/v51/story?b=bad`]) {
    const fetcher2 = recorder(() => jsonReply({}, 500));
    const res = await createStoryPreview({ fetcher: fetcher2 })({
      request: new Request(url, { headers: { 'user-agent': 'Mozilla/5.0 Chrome/126.0' } }), env
    });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '<!doctype html><title>app</title>');
    assert.equal(fetcher2.calls.length, 0);
  }
  // 앱 문서를 못 가져오면 다음 처리(정적 파일)로 넘겨 책이 열리게 한다.
  const broken = createStoryPreview({ fetcher: recorder(bookResponse()) })({
    request: new Request(`${DEV}/v51/story?b=${BOOK_ID}`, { headers: { 'user-agent': 'Mozilla/5.0 Chrome/126.0' } }),
    env: { ...ENV, ASSETS: { fetch: async () => { throw new Error('assets down'); } } },
    next: () => new Response('fallback-app', { status: 200, headers: { 'content-type': 'text/html' } })
  });
  assert.equal(await (await broken).text(), 'fallback-app');
});

test('HEAD 는 본문 없이 같은 머리, 다른 방법은 405', async () => {
  const head = await botCall(`${DEV}/v51/story?b=${BOOK_ID}`, { fetcher: recorder(bookResponse()), method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.match(head.headers.get('content-type') || '', /text\/html/);
  assert.equal(await head.text(), '');
  const post = await botCall(`${DEV}/v51/story?b=${BOOK_ID}`, { fetcher: recorder(bookResponse()), method: 'POST' });
  assert.equal(post.status, 405);
});

test('storyCardFor 는 빈 책에도 기본 이름과 기본 그림을 쓴다', () => {
  const card = storyCardFor({ title: '', moments: [] }, 'ko');
  assert.equal(card.title, '이야기책');
  assert.equal(card.description, '순간 0개');
  assert.equal(card.image, CARD_IMAGE_URL);
  const card2 = storyCardFor({ title: 'x', cover: 'm2', art: { photos: ['m1'] }, moments: [{ id: 'm1', tiktok: TIKTOK }, { id: 'm2', videoId: YT2 }] }, 'ko');
  assert.equal(card2.image, thumb(YT2));
});
