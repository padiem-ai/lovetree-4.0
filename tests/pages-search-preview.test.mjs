import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// #541 공유 링크 미리보기 카드(/t/<id>)와 검색 준비(robots.txt·sitemap.xml) 시험.
// 함수는 순수 조립으로 만들어 fetch 를 가짜로 갈아 끼워 서버 응답별 동작을 확인한다.
import { createTreePreview, shareCardFromRead, cardImageFor, youtubeVideoId } from '../functions/_lib/tree-preview.mjs';
import { createRobots, createSitemap, collectSitemapShares, CARD_IMAGE_URL, PRODUCTION_HOST, SEARCH_OPEN, SITEMAP_MAX_ENTRIES, SITEMAP_MAX_REQUESTS, SITEMAP_FALLBACK_MAX_REQUESTS } from '../functions/_lib/search-meta.mjs';
import { youtubeIdFrom } from '../public/v41/thumb-fallback.mjs';
import { onRequest as prodRoot } from '../functions/index.js';
import { onRequest as v41Root } from '../functions/v41/index.js';
import { createPersonLink } from '../functions/_lib/person-link.mjs';
import { createPlayPreview } from '../functions/_lib/play-preview.mjs';
import { PACKS, WHO } from '../public/v51/limone/packs-index.mjs';
import { ROWS } from '../public/v51/limone/packs-data.mjs';

const UPSTREAM = 'https://api.lovetree.example';
const ENV = { LOVETREE_API_ORIGIN: UPSTREAM };
const SHARE_ID = 'LtShareId1234567890ab'; // [A-Za-z0-9_-]{20,64}
const DEV = 'https://lovetree-4-0.pages.dev';
const PROD = 'https://lovetree.padiem.net';

const READ = {
  share: { id: SHARE_ID, treeId: 'tree-internal-1', subjectId: 'subject-internal-1', entryMomentId: 'moment-internal-1', view: 'board', status: 'active' },
  tree: {
    id: 'tree-internal-1', title: '윤슬', subject: '아이브',
    moments: [
      { id: 'moment-internal-1', parentId: null, title: '첫 만남 스테이지', emotion: '설렘', date: '2026-11-01', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', links: [] },
      { id: 'moment-internal-2', parentId: 'moment-internal-1', title: '다음 날 앙코르', emotion: '벅참', date: '2026-11-02', url: '', links: [] }
    ]
  }
};

function recorder(reply) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, method: init?.method });
    const answer = typeof reply === 'function' ? reply(url) : reply;
    return answer;
  };
  fetcher.calls = calls;
  return fetcher;
}

function jsonReply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const onRequest = createTreePreview();
const call = (url, { ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0', method = 'GET', env = ENV, fetcher = null, headers = {} } = {}) =>
  (fetcher ? createTreePreview({ fetcher }) : onRequest)({ request: new Request(url, { method, headers: { 'user-agent': ua, ...headers } }), env });

test('링크 미리보기 봇에게는 og 카드 HTML 을 돌려준다', async () => {
  const fetcher = recorder(jsonReply(READ));
  const response = await call(`${DEV}/t/${SHARE_ID}`, { ua: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', fetcher });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  const html = await response.text();
  assert.match(html, /<meta property="og:title" content="윤슬">/);
  // #3067: 언어 표시가 없는 요청(왼쪽 언어 없음)은 영어 카드다.
  assert.match(html, /2 moments · Favorite subject 아이브 · “첫 만남 스테이지”/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta property="og:site_name" content="LoveTree">/);
  assert.match(html, /<meta property="og:locale" content="en_US">/);
  assert.ok(html.includes('>Open in LoveTree</a>'), '열기 단추도 영어다');
  assert.match(html, /<meta property="og:image" content="https:\/\/i\.ytimg\.com\/vi\/dQw4w9WgXcQ\/hqdefault\.jpg">/);
  assert.doesNotMatch(html, /og:image:width/, 'YouTube 썸네일에는 1200×630 크기를 적지 않는다');
  assert.match(html, new RegExp(`<meta property="og:url" content="${PROD}/t/${SHARE_ID}">`));
  assert.match(html, new RegExp(`<link rel="canonical" href="${PROD}/t/${SHARE_ID}">`));
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta name="robots" content="noindex">/, '검색을 열기 전에는 공유 카드도 noindex(미리보기는 그대로)');
  assert.match(html, /<meta name="twitter:image" content="https:\/\/i\.ytimg\.com/);
  assert.match(html, /#share\/LtShareId1234567890ab\/board/, '스크립트 넘기기도 지금 공유 주소 형식을 쓴다');
});

test('사람에게는 지금 공유 주소 형식(#share/<id>/<view>)으로 302 를 보낸다', async () => {
  const dev = await call(`${DEV}/t/${SHARE_ID}`, { fetcher: recorder(jsonReply(READ)) });
  assert.equal(dev.status, 302);
  assert.equal(dev.headers.get('location'), `${DEV}/v41/#share/${SHARE_ID}/board`);
  assert.equal(dev.headers.get('cache-control'), 'no-store');
  const prod = await call(`${PROD}/t/${SHARE_ID}`, { fetcher: recorder(jsonReply(READ)) });
  assert.equal(prod.headers.get('location'), `${PROD}/#share/${SHARE_ID}/board`);
});

test('#3063 5.1 이 보낸 주소(?v=51)는 5.1 의 그 트리로 가고, 카드 설명은 보낸 사람의 한마디다(없거나 못 읽으면 전과 같다)', async () => {
  const state = (reply) => recorder((url) => url.includes('/api/v5/share-state') ? reply() : jsonReply(READ));
  const bot = async (reply, query = '?v=51&lang=ko') => (await call(`${DEV}/t/${SHARE_ID}${query}`, { ua: 'whatsapp/2.23', fetcher: state(reply) })).text();
  const about = (text) => () => jsonReply({ shareState: { playData: { about: text } } });
  const card = await bot(about('같이 <b>보자</b> "오늘"'));
  assert.match(card, /og:description" content="같이 &lt;b&gt;보자&lt;\/b&gt; &quot;오늘&quot;"/);
  assert.ok(card.includes(`${DEV}/v51/tree?t=${SHARE_ID}`));
  assert.match(card, new RegExp(`og:url" content="${PROD}/t/${SHARE_ID}\\?v=51"`));
  const plain = /og:description" content="순간 2개 · 좋아하는 대상 아이브/;
  for (const reply of [about(7), () => jsonReply({}, 404), () => { throw new Error('끊김'); }]) assert.match(await bot(reply), plain);
  assert.match(await bot(about('안 쓰임'), '?lang=ko'), plain, '4.1·5 가 보낸 주소는 전과 같다');
  const human = await call(`${DEV}/t/${SHARE_ID}?v=51`, { fetcher: state(about('한마디')) });
  assert.deepEqual([human.status, human.headers.get('location')], [302, `${DEV}/v51/tree?t=${SHARE_ID}`]);
});

test('#2251 릴 공유 주소(?reel=1)는 책 릴 주소로 302 를 보내고 봇 카드에도 릴 표시를 남긴다', async () => {
  const dev = await call(`${DEV}/t/${SHARE_ID}?reel=1`, { fetcher: recorder(jsonReply(READ)) });
  assert.equal(dev.status, 302);
  assert.equal(dev.headers.get('location'), `${DEV}/v41/#share/${SHARE_ID}/book?reel=1`);
  const bot = await call(`${DEV}/t/${SHARE_ID}?reel=1`, { ua: 'facebookexternalhit/1.1', fetcher: recorder(jsonReply(READ)) });
  const html = await bot.text();
  assert.match(html, new RegExp(`#share/${SHARE_ID}/book\\?reel=1`));
});

test('첫 순간이 YouTube 가 아니면 기본 카드 그림을 쓴다', async () => {
  const read = structuredClone(READ);
  read.tree.moments[0].url = 'https://example.com/photo.jpg';
  const fetcher = recorder(jsonReply(read));
  const response = await call(`${DEV}/t/${SHARE_ID}`, { ua: 'Twitterbot/1.0', fetcher });
  const html = await response.text();
  assert.match(html, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL}">`));
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:image:height" content="630">/);
});

test('직접 올린 사진(/api/media/)은 카드 그릴로 나가지 않는다(#427 전까지)', async () => {
  const read = structuredClone(READ);
  read.tree.moments[0].url = '/api/media/12345678-1234-4123-8123-123456789012.png';
  read.tree.moments[0].mediaMetadata = { thumbnail: '/api/media/12345678-1234-4123-8123-123456789012.png' };
  const fetcher = recorder(jsonReply(read));
  const response = await call(`${DEV}/t/${SHARE_ID}`, { ua: 'Discordbot/1.0', fetcher });
  const html = await response.text();
  assert.match(html, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL}">`));
  assert.doesNotMatch(html, /api\/media\//);
});

test('유튜브 허용 그림만 쓰고 다른 외부·비공개·위험 주소는 버린다', () => {
  const image = cardImageFor({ url: '', mediaMetadata: { thumbnail: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg' } });
  assert.equal(image, 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg');
  assert.equal(cardImageFor({ url: '', mediaMetadata: { thumbnail: 'https://images.example.com/articles/og.jpg' } }), '', '유튜브 밖 그림은 공개하지 않는다');
  for(const value of ['/api/media/private.png','http://images.example.com/og.jpg','data:image/png;base64,AAAA','javascript:alert(1)'])assert.equal(cardImageFor({url:'',mediaMetadata:{thumbnail:value}}),'',value);
  assert.equal(cardImageFor(null), '');
});

test('취소·삭제·없는 공유는 취소 카드(noindex)이고 사람은 앱의 안내 화면(공유 주소)으로 간다', async () => {
  for (const status of [404, 410]) {
    const fetcher = recorder(jsonReply({ error: { code: 'share_not_found' } }, status));
    const bot = await call(`${DEV}/t/${SHARE_ID}?lang=ko`, { ua: 'kakaotalk 10.0', fetcher });
    const html = await bot.text();
    assert.match(html, /공유가 취소되었어요/);
    assert.match(html, /<meta property="og:locale" content="ko_KR">/);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL}">`));
    const human = await call(`${PROD}/t/${SHARE_ID}`, { fetcher });
    assert.equal(human.status, 302);
    // #1929: 첫 화면으로 보내면 거둔 공유의 이유를 알 수 없다 — 앱이 '공유가 취소됐어요' 안내를 보이도록 공유 주소로 보낸다.
    assert.equal(human.headers.get('location'), `${PROD}/#share/${SHARE_ID}/book`);
  }
});

test('주소 형식이 밖이면 서버까지 가지 않고 취소 카드로 끝낸다', async () => {
  const fetcher = recorder(jsonReply(READ));
  for (const path of ['/t/short?lang=ko', '/t/?lang=ko', '/t/has!special0000000000000?lang=ko', '/t/?lang=ko']) {
    const response = await call(`${DEV}${path}`, { ua: 'Googlebot/2.1' });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /공유가 취소되었어요/);
  }
  assert.equal(fetcher.calls.length, 0);
});

test('서버에 닿지 못하면 중립 기본 카드(noindex)이고 사람은 공유 주소로 간다', async () => {
  const fetcher = recorder(() => { throw new Error('down'); });
  const bot = await call(`${DEV}/t/${SHARE_ID}`, { ua: 'Slackbot-LinkExpanding 1.0', fetcher });
  const html = await bot.text();
  assert.doesNotMatch(html, /공유가 취소되었어요/, '몰라서 단정하지 않는다');
  assert.match(html, new RegExp(`<meta property="og:title" content="LoveTree">`));
  assert.match(html, /<meta property="og:locale" content="en_US">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  const human = await call(`${DEV}/t/${SHARE_ID}`, { fetcher });
  assert.equal(human.headers.get('location'), `${DEV}/v41/#share/${SHARE_ID}/book`);
});

test('POST 는 405 JSON 이다', async () => {
  const response = await call(`${DEV}/t/${SHARE_ID}`, { method: 'POST' });
  assert.equal(response.status, 405);
});

test('카드 HTML 에 계정·내부 id 를 적지 않는다', async () => {
  const fetcher = recorder(jsonReply(READ));
  const response = await call(`${DEV}/t/${SHARE_ID}`, { ua: 'facebookexternalhit/1.1', fetcher });
  const html = await response.text();
  for (const secret of ['subject-internal-1', 'tree-internal-1', 'moment-internal-1', 'moment-internal-2', 'subjectId', 'treeId', 'entryMomentId', '@']) {
    assert.doesNotMatch(html, new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `카드에 ${secret} 이 없어야 한다`);
  }
});

test('shareCardFromRead — 첫 순간 기준은 공유가 처음 여는 순간(entryMomentId)이다', () => {
  const card = shareCardFromRead(READ);
  assert.equal(card.view, 'board');
  assert.match(card.description, /“첫 만남 스테이지”/);
  assert.match(card.description, /^2 moments · Favorite subject 아이브/, '기본 언어는 영어다');
  assert.doesNotMatch(card.description, /AI 테스터|AI honorary member|AI 명예회원/, '일반 트리에는 표시하지 않는다');
  // #611 3번: AI 명예회원 기록의 미리보기 카드 문구에는 'AI 명예회원'을 알린다(계정 정보는 넣지 않는다).
  const aiCard = shareCardFromRead({ ...READ, aiTester: true });
  assert.match(aiCard.description, /AI honorary member/, 'AI 명예회원 표시(영어 기본)');
  assert.match(shareCardFromRead({ ...READ, aiTester: true }, 'ko').description, /AI 명예회원/, '한국어 카드');
  assert.doesNotMatch(aiCard.description, /@/i, '이메일을 넣지 않는다');
  const fallen = shareCardFromRead({ share: { view: 'etc' }, tree: { title: '  ', subject: '', moments: [{ id: 'a', parentId: null, title: '혼자 남은 순간', url: '' }] } });
  assert.equal(fallen.view, 'book', '알 수 없는 view 는 책으로');
  assert.equal(fallen.title, 'LoveTree', '제목이 비면 서비스 이름으로');
  assert.match(fallen.description, /1 moment · “혼자 남은 순간”/);
  assert.match(shareCardFromRead(READ, 'es').description, /^2 momentos · Artista favorito 아이브 · “첫 만남 스테이지”$/);
  assert.match(shareCardFromRead(READ, 'ja').description, /^瞬間 2個 · 好きな対象 아이브/);
  assert.match(shareCardFromRead(READ, 'pt').description, /^2 momentos · Artista favorito 아이브/);
  assert.match(shareCardFromRead(READ, 'th').description, /^2 โมเมนต์ · สิ่งที่ชอบ 아이브/);
  assert.match(shareCardFromRead(READ, 'ko').description, /^순간 2개 · 좋아하는 대상 아이브 · “첫 만남 스테이지”$/);
});

test('youtubeVideoId 는 thumb-fallback youtubeIdFrom 과 같은 판정이다', () => {
  const corpus = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    'https://i.ytimg.com/vi_webp/dQw4w9WgXcQ/hqdefault.webp',
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short10id!',
    'https://www.youtube.com/watch?v=toolongid123456',
    'https://example.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?x=dQw4w9WgXcQ',
    'javascript:alert(1)',
    'https://user:kate@example.test/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&more=1',
    ''
  ];
  for (const value of corpus) {
    assert.equal(youtubeVideoId(value), youtubeIdFrom(value), `같은 판정: ${value}`);
  }
});

test('검색 열기 스위치는 서비스 시작 전이라 닫혀 있다(2026-11-14)', () => {
  assert.equal(SEARCH_OPEN, false, '서비스를 열 때만 true 로 바꾼다');
});

test('robots.txt — 검색을 열기 전에는 운영 주소도 전면 차단', async () => {
  const robots = createRobots();
  for (const origin of [PROD, DEV]) {
    const response = await robots({ request: new Request(`${origin}/robots.txt`) });
    assert.equal(await response.text(), 'User-agent: *\nDisallow: /\n', origin);
  }
});

test('robots.txt — 검색을 열면 운영 주소는 허용 + sitemap 안내, 개발 주소는 전면 차단', async () => {
  const robots = createRobots({ searchOpen: true });
  const prod = await robots({ request: new Request(`${PROD}/robots.txt`) });
  const prodBody = await prod.text();
  assert.match(prodBody, /User-agent: \*\nAllow: \//);
  assert.ok(prodBody.includes(`Sitemap: https://${PRODUCTION_HOST}/sitemap.xml`));
  const dev = await robots({ request: new Request(`${DEV}/robots.txt`) });
  assert.equal(await dev.text(), 'User-agent: *\nDisallow: /\n');
});

test('sitemap.xml — 둘러보기에 공개된 공유만 운영 주소에서 나열한다', async () => {
  const pages = {
    'limit': { items: [{ shareId: 'Aaaaaaaaaaaaaaaaaaa1', updatedAt: '2026-11-13T10:00:00Z' }, { shareId: 'Bbbbbbbbbbbbbbbbbbb2', updatedAt: '2026-11-12T09:00:00Z' }], nextCursor: 'Bbbbbbbbbbbbbbbbbbb2' },
    'cursor': { items: [{ shareId: 'Ccccccccccccccccccc3', updatedAt: 'bad-date' }, { shareId: 'short-not-valid' }], nextCursor: null }
  };
  const fetcher = recorder((url) => jsonReply(String(url).includes('cursor=') ? pages.cursor : pages.limit));
  const entries = await collectSitemapShares({ fetcher, origin: UPSTREAM });
  assert.deepEqual(entries.map((e) => e.shareId), ['Aaaaaaaaaaaaaaaaaaa1', 'Bbbbbbbbbbbbbbbbbbb2', 'Ccccccccccccccccccc3'], '형식이 밖인 id 는 버린다');
  assert.deepEqual(fetcher.calls.map((c) => c.url), [
    `${UPSTREAM}/api/community/sitemap-shares?limit=1000`,
    `${UPSTREAM}/api/community/sitemap-shares?limit=1000&cursor=Bbbbbbbbbbbbbbbbbbb2`
  ]);
  const sitemap = createSitemap({ fetcher, searchOpen: true });
  const response = await sitemap({ request: new Request(`${PROD}/sitemap.xml`), env: ENV });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /application\/xml/);
  const xml = await response.text();
  assert.match(xml, new RegExp(`<loc>${PROD}/t/Aaaaaaaaaaaaaaaaaaa1</loc>`));
  assert.match(xml, /<lastmod>2026-11-13<\/lastmod>/);
  assert.doesNotMatch(xml, /<lastmod>bad-date<\/lastmod>/);
});

test('#3135 쪽 사이에 같은 공유 번호가 두 번 오면 한 번만 담는다', async () => {
  const pages = {
    first: { items: [{ shareId: 'Aaaaaaaaaaaaaaaaaaa1', updatedAt: '2026-11-13T10:00:00Z' }, { shareId: 'Bbbbbbbbbbbbbbbbbbb2', updatedAt: '2026-11-12T09:00:00Z' }], nextCursor: 'Bbbbbbbbbbbbbbbbbbb2' },
    second: { items: [{ shareId: 'Bbbbbbbbbbbbbbbbbbb2', updatedAt: '2026-11-12T09:00:00Z' }, { shareId: 'Ccccccccccccccccccc3', updatedAt: '2026-11-11T08:00:00Z' }], nextCursor: null }
  };
  const fetcher = recorder((url) => jsonReply(String(url).includes('cursor=') ? pages.second : pages.first));
  const entries = await collectSitemapShares({ fetcher, origin: UPSTREAM });
  assert.deepEqual(entries.map((e) => e.shareId), ['Aaaaaaaaaaaaaaaaaaa1', 'Bbbbbbbbbbbbbbbbbbb2', 'Ccccccccccccccccccc3'], '겹치는 번호는 한 번만 담는다');
});

test('sitemap.xml — 검색을 열기 전에는 운영 주소도 404 이고 서버를 부르지 않는다', async () => {
  const fetcher = recorder(jsonReply({ items: [] }));
  const closed = createSitemap({ fetcher });
  assert.equal((await closed({ request: new Request(`${PROD}/sitemap.xml`), env: ENV })).status, 404);
  assert.equal(fetcher.calls.length, 0);
});

test('sitemap.xml — 공개된 공유가 없으면 빈 urlset, 개발 주소는 404, 서버가 죽으면 503', async () => {
  const empty = createSitemap({ fetcher: recorder(jsonReply({ items: [], nextCursor: null })), searchOpen: true });
  const emptyResponse = await empty({ request: new Request(`${PROD}/sitemap.xml`), env: ENV });
  assert.equal(emptyResponse.status, 200);
  assert.match(await emptyResponse.text(), /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\s*<\/urlset>/);
  const dev = createSitemap({ fetcher: recorder(jsonReply({ items: [] })), searchOpen: true });
  assert.equal((await dev({ request: new Request(`${DEV}/sitemap.xml`), env: ENV })).status, 404);
  const broken = createSitemap({ fetcher: recorder(() => { throw new Error('down'); }), searchOpen: true });
  assert.equal((await broken({ request: new Request(`${PROD}/sitemap.xml`), env: ENV })).status, 503);
});

test('#3135 사이트맵은 새 길로 5,000개까지 받고, 한 번에 부르는 횟수는 10번까지다', async () => {
  assert.equal(SITEMAP_MAX_ENTRIES, 5000, '한도는 5,000');
  assert.equal(SITEMAP_MAX_REQUESTS, 10, '새 길은 한 번에 10번까지 부른다');
  assert.equal(SITEMAP_FALLBACK_MAX_REQUESTS, 40, '옛 길로 돌아갈 때 두 길을 합쳐 40번까지');
  // 쪽마다 1,000개씩 5번 받아 5,000개 — 여섯 번째는 부르지 않는다.
  const one = (start, count) => Array.from({ length: count }, (_, i) => ({ shareId: 'N' + String(start + i).padStart(6, '0') + 'bbbbbbbbbbbbbbbb', updatedAt: '2026-11-13T10:00:00Z' }));
  const fetcher = recorder((url) => {
    const at = Number(/cursor=c(\d+)/.exec(String(url))?.[1] || 0);
    return jsonReply({ items: one(at * 1000, 1000), nextCursor: at + 1 < 6 ? 'c' + (at + 1) : null });
  });
  const entries = await collectSitemapShares({ fetcher, origin: UPSTREAM });
  assert.equal(entries.length, 5000, '5,000개가 모두 들어간다');
  assert.equal(new Set(entries.map((e) => e.shareId)).size, 5000, '빠지거나 겹치는 것이 없다');
  assert.equal(fetcher.calls.length, 5, '1,000개씩 5번으로 끝난다');
  assert.equal(entries.partial, undefined, '다 받았으면 일부가 아니다');
  // 쪽 크기가 작아도 10번에서 멈추고, 일부만 담겼다고 표시한다.
  let at = 0;
  const tiny = recorder(() => {
    at += 1;
    return jsonReply({ items: [{ shareId: 'T' + String(at).padStart(6, '0') + 'cccccccccccccccc', updatedAt: '2026-11-13T10:00:00Z' }], nextCursor: 'c' + at });
  });
  const capped = await collectSitemapShares({ fetcher: tiny, origin: UPSTREAM });
  assert.equal(tiny.calls.length, SITEMAP_MAX_REQUESTS, '10번에서 멈춘다');
  assert.equal(capped.length, 10);
  assert.equal(capped.partial, true, '일부만 담겼다');
  const sitemap = createSitemap({ fetcher: tiny, searchOpen: true });
  const partial = await sitemap({ request: new Request(`${PROD}/sitemap.xml`), env: ENV });
  assert.equal(partial.status, 200);
  assert.equal(partial.headers.get('cache-control'), 'no-store', '일부만 담겼으면 중간 캐시에 남기지 않는다');
});

test('#3135 새 길이 404 면 옛 길로 돌아가되 두 길을 합쳐 40번을 넘기지 않는다', async () => {
  let legacyCalls = 0;
  const fetcher = recorder((url) => {
    if (String(url).includes('/api/community/sitemap-shares')) return jsonReply({ error: { code: 'not_found' } }, 404);
    legacyCalls += 1;
    const items = Array.from({ length: 24 }, (_, i) => ({ shareId: 'L' + String(legacyCalls).padStart(6, '0') + String(i).padStart(16, '0'), createdAt: '2026-11-13T10:00:00Z' }));
    return jsonReply({ items, nextCursor: 'legacy' + legacyCalls });
  });
  const entries = await collectSitemapShares({ fetcher, origin: UPSTREAM });
  assert.equal(fetcher.calls[0].url, `${UPSTREAM}/api/community/sitemap-shares?limit=1000`, '먼저 새 길을 부른다');
  assert.equal(fetcher.calls[1].url, `${UPSTREAM}/api/community/shares?limit=24`, '404 면 옛 길로 돌아간다');
  assert.equal(fetcher.calls.length, 40, '새 길 1번 + 옛 길 39번 = 40번');
  assert.equal(entries.length, 39 * 24, '40번 안에 받은 것을 내놓는다');
  assert.equal(entries.partial, true, '옛 길 횟수 상한에 걸려 일부다');
});

test('#3135 둘째 쪽부터 실패하면 받은 것으로 사이트맵을 내고, 첫 쪽부터 실패하면 503 이다', async () => {
  const firstPage = { items: Array.from({ length: 1000 }, (_, i) => ({ shareId: 'P' + String(i).padStart(6, '0') + 'dddddddddddddddd', updatedAt: '2026-11-13T10:00:00Z' })), nextCursor: 'next' };
  const second = recorder((url) => String(url).includes('cursor=next') ? jsonReply({}, 500) : jsonReply(firstPage));
  const kept = await collectSitemapShares({ fetcher: second, origin: UPSTREAM });
  assert.equal(kept.length, 1000, '첫 쪽은 남는다');
  assert.equal(kept.partial, true);
  const sitemap = createSitemap({ fetcher: second, searchOpen: true });
  const response = await sitemap({ request: new Request(`${PROD}/sitemap.xml`), env: ENV });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(await response.text(), /<loc>https:\/\/lovetree\.padiem\.net\/t\/P000000dddddddddddddddd<\/loc>/);
  const first = createSitemap({ fetcher: recorder(jsonReply({}, 500)), searchOpen: true });
  assert.equal((await first({ request: new Request(`${PROD}/sitemap.xml`), env: ENV })).status, 503, '첫 쪽부터 실패하면 503');
});

test('_routes.json 이 새 경로를 함수로 보낸다', async () => {
  const routes = JSON.parse(await readFile(new URL('../public/_routes.json', import.meta.url), 'utf8'));
  for (const path of ['/v41/', '/t/*', '/robots.txt', '/sitemap.xml']) {
    assert.ok(routes.include.includes(path), `${path} 가 include 에 있어야 한다`);
  }
});

test('검색을 열기 전에는 개발·운영 주소 문서 모두 X-Robots-Tag noindex(#541)', async () => {
  const assets = (html) => ({ ASSETS: { fetch: async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }) } });
  const nextStatic = () => new Response('static');
  // 루트(/): 개발 주소는 4.0 문서, 운영 주소는 /v41/ 문서로 바꿔 serve 하고 둘 다 noindex 를 붙인다.
  const devRoot = await prodRoot({ request: new Request(`${DEV}/`), env: assets('<html>4.0</html>'), next: nextStatic });
  assert.equal(devRoot.headers.get('x-robots-tag'), 'noindex');
  const prodRootResponse = await prodRoot({ request: new Request(`${PROD}/`), env: assets('<html><head><link href="shell.css"><link href="identity.css"><script src="shell.mjs"></head></html>'), next: nextStatic });
  const rootHtml = await prodRootResponse.text();
  assert.match(rootHtml, /<base href="\/v41\/">/, '운영 주소 루트는 기준 주소로 모든 상대 자산을 /v41/에 둔다');
  assert.match(rootHtml, /href="shell\.css"/, '글자 바꾸기 없이 원문 주소가 남는다');
  assert.equal(prodRootResponse.headers.get('x-robots-tag'), 'noindex', '서비스 시작 전에는 운영 주소도 noindex');
  // /v41/: 검색을 열기 전에는 운영·개발 주소 모두 noindex 를 붙인다.
  const prodV41 = await v41Root({ request: new Request(`${PROD}/v41/`), env: assets('<html>app</html>'), next: nextStatic });
  assert.equal(await prodV41.text(), '<html>app</html>');
  assert.equal(prodV41.headers.get('x-robots-tag'), 'noindex');
  const devV41 = await v41Root({ request: new Request(`${DEV}/v41/`), env: assets('<html>app</html>'), next: nextStatic });
  assert.equal(await devV41.text(), '<html>app</html>');
  assert.equal(devV41.headers.get('x-robots-tag'), 'noindex');
});

test('#1250: 사이트맵·공유 미리보기가 서버를 직접 부를 때도 출처 확인 머리말을 붙인다', async () => {
  const proof = 'p'.repeat(48);
  const seen = [];
  const fetcher = async (url, init) => {
    seen.push({ url: String(url), proof: init?.headers?.['x-lovetree-proxy-proof'] ?? null });
    return String(url).includes('/api/community/shares') ? jsonReply({ items: [], nextCursor: null }) : jsonReply(READ);
  };
  const env = { ...ENV, LOVETREE_PROXY_SECRET: ` ${proof} ` };
  const sitemap = createSitemap({ fetcher, searchOpen: true });
  assert.equal((await sitemap({ request: new Request(`${PROD}/sitemap.xml`), env })).status, 200);
  const preview = createTreePreview({ fetcher });
  await preview({ request: new Request(`${DEV}/t/${SHARE_ID}`, { headers: { 'user-agent': 'facebookexternalhit/1.1' } }), env });
  assert.ok(seen.length >= 2, '두 경로 모두 서버를 불렀다');
  for (const call of seen) assert.equal(call.proof, proof, `${call.url}에 앞뒤 공백을 뺀 머리말이 붙는다`);
  // 비밀값이 없으면 머리말을 붙이지 않는다(빈 머리말로 서버를 헷갈리게 하지 않는다).
  seen.length = 0;
  await createSitemap({ fetcher, searchOpen: true })({ request: new Request(`${PROD}/sitemap.xml`), env: ENV });
  assert.ok(seen.length >= 1);
  for (const call of seen) assert.equal(call.proof, null);
});

// #1535: shell documents must not survive a deployment in the HTTP cache.
test('#1535 v41 shell response is not stored', async () => {
  for (const origin of [PROD, DEV]) {
    const res=await v41Root({request:new Request(origin+'/v41/'),env:{ASSETS:{fetch:async()=>new Response('<html>app</html>',{headers:{'cache-control':'public, max-age=0, must-revalidate','content-type':'text/html'}})}},next:()=>{throw new Error('unexpected fallback');}});
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.equal(await res.text(),'<html>app</html>');
  }
});

test('#1443 /u/<공개 아이디>는 사람을 앱 주소 #u/<아이디>로 넘기고, 봇에는 아이디 없는 기본 카드(noindex)만 준다', async () => {
  const routes = JSON.parse(await readFile(new URL('../public/_routes.json', import.meta.url), 'utf8'));
  assert.ok(routes.include.includes('/u/*'), '/u/* 가 include 에 있어야 한다');
  const onRequestPerson = createPersonLink();
  const human = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' };
  const go = (url, headers = human, method = 'GET') => onRequestPerson({ request: new Request(url, { method, headers }), env: ENV });
  const dev = await go(`${DEV}/u/Tree_Keeper`);
  assert.equal(dev.status, 302);
  assert.equal(dev.headers.get('location'), `${DEV}/v41/#u/tree_keeper`);
  assert.equal((await go(`${PROD}/u/gardener-4821`)).headers.get('location'), `${PROD}/#u/gardener-4821`);
  for (const bad of ['/u/', '/u/ab', '/u/bad%2Fname', '/u/%E0', '/u/a.b']) {
    assert.equal((await go(`${DEV}${bad}`)).headers.get('location'), `${DEV}/v41/`, bad);
  }
  const bot = await go(`${PROD}/u/tree_keeper`, { 'user-agent': 'facebookexternalhit/1.1' });
  assert.equal(bot.status, 200);
  const html = await bot.text();
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /#u\/tree_keeper/);
  assert.ok(!/<title>[^<]*tree_keeper/.test(html) && !/og:(?:title|description)" content="[^"]*tree_keeper/.test(html), '카드 제목·설명에 아이디를 적지 않는다');
  assert.equal((await go(`${DEV}/u/tree_keeper`, human, 'POST')).status, 405);
});

test('#3067 공유 미리보기는 요청 언어를 따른다 — ?lang 우선 · Accept-Language · 없으면 en', async () => {
  const { previewLang } = await import('../functions/_lib/tree-preview.mjs');
  const ua = 'whatsapp/2.23';
  // 1) 주소의 ?lang 이 먼저다(Accept-Language 보다 우선).
  {
    const response = await call(`${DEV}/t/${SHARE_ID}?lang=es`, { ua, headers: { 'accept-language': 'ja-JP,ja;q=0.9' }, fetcher: recorder(jsonReply(READ)) });
    const html = await response.text();
    assert.match(html, /<html lang="es">/);
    assert.match(html, /<meta property="og:site_name" content="LoveTree">/);
    assert.match(html, /<meta property="og:locale" content="es_ES">/);
    assert.match(html, /<meta property="og:description" content="2 momentos · Artista favorito 아이브 · “첫 만남 스테이지”">/);
    assert.ok(html.includes('>Abrir en LoveTree</a>'));
  }
  // 2) ?lang 이 없으면 Accept-Language 의 첫 아는 말을 따른다(지역·가중치 꼬리는 무시).
  {
    const response = await call(`${DEV}/t/${SHARE_ID}`, { ua, headers: { 'accept-language': 'fr-FR,fr;q=0.9,pt-BR;q=0.8,en;q=0.5' }, fetcher: recorder(jsonReply(READ)) });
    const html = await response.text();
    assert.match(html, /<html lang="pt-BR">/);
    assert.match(html, /<meta property="og:locale" content="pt_BR">/);
    assert.match(html, /<meta property="og:description" content="2 momentos · Artista favorito 아이브 · “첫 만남 스테이지”">/);
    assert.ok(html.includes('>Abrir no LoveTree</a>'));
  }
  // 3) 둘 다 없거나 모르는 말뿐이면 영어다.
  {
    const response = await call(`${DEV}/t/${SHARE_ID}`, { ua, headers: { 'accept-language': 'fr-FR,de;q=0.8' }, fetcher: recorder(jsonReply(READ)) });
    const html = await response.text();
    assert.match(html, /<html lang="en">/);
    assert.match(html, /<meta property="og:locale" content="en_US">/);
    assert.ok(html.includes('>Open in LoveTree</a>'));
  }
  // 4) 한국어·일본어·태국어 카드.
  for (const [lang, locale, marker] of [['ko', 'ko_KR', '순간 2개 · 좋아하는 대상 아이브 · “첫 만남 스테이지”'], ['ja', 'ja_JP', '瞬間 2個 · 好きな対象 아이브 · “첫 만남 스테이지”'], ['th', 'th_TH', '2 โมเมนต์ · สิ่งที่ชอบ 아이브 · “첫 만남 스테이지”']]) {
    const response = await call(`${DEV}/t/${SHARE_ID}?lang=${lang}`, { ua, fetcher: recorder(jsonReply(READ)) });
    const html = await response.text();
    assert.match(html, new RegExp(`<meta property="og:locale" content="${locale}">`), lang);
    assert.ok(html.includes(`<meta property="og:description" content="${marker}">`), lang + ' 설명');
  }
  // 5) 취소 카드와 서버 없음 기본 카드도 같은 언어 규칙을 따른다.
  {
    const gone = await call(`${PROD}/t/${SHARE_ID}`, { ua, headers: { 'accept-language': 'es-MX,es;q=0.9' }, fetcher: recorder(jsonReply({ error: { code: 'share_not_found' } }, 404)) });
    const html = await gone.text();
    assert.match(html, /<meta property="og:locale" content="es_ES">/);
    assert.ok(html.includes('Este enlace para compartir fue cancelado'));
  }
  // 6) previewLang 직접 확인.
  assert.equal(previewLang(new Request('https://x/t/id'), new URL('https://x/t/id')), 'en');
  assert.equal(previewLang(new Request('https://x/t/id?lang=ko', { headers: { 'accept-language': 'es' } }), new URL('https://x/t/id?lang=ko')), 'ko');
  assert.equal(previewLang(new Request('https://x/t/id', { headers: { 'accept-language': 'es-MX' } }), new URL('https://x/t/id')), 'es');
  assert.equal(previewLang(new Request('https://x/t/id', { headers: { 'accept-language': 'de-DE,th;q=0.7' } }), new URL('https://x/t/id')), 'th');
});

// #3063 달력의 날짜 메모지(looks.dayNotes)는 링크 미리보기 그림·설명에 나가지 않는다.
test('#3063 링크 미리보기 카드와 초대 카드에 날짜 메모지 표시 글이 없다', async () => {
  const secret = '날짜메모지링크비밀';
  const read = structuredClone(READ);
  read.tree.looks = { memoView: 'letter', dayNotes: { '2026-12-05': [{ t: secret, c: 1 }] } };
  const fetcher = recorder((url) => url.includes('/api/v5/share-state')
    ? jsonReply({ shareState: { playData: { about: '한마디' }, looks: { dayNotes: { '2026-12-05': [{ t: secret, c: 0 }] } } } })
    : jsonReply(read));
  for (const ua of ['facebookexternalhit/1.1', 'Twitterbot/1.0']) {
    const response = await call(`${DEV}/t/${SHARE_ID}?v=51&lang=ko`, { ua, fetcher });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.equal(html.includes(secret), false, '링크 미리보기 카드에 날짜 메모지 표시 글 0');
    assert.equal(html.includes('dayNotes'), false, '링크 미리보기 카드에 날짜 메모지 칸 0');
  }
  const card = shareCardFromRead(read, 'ko');
  assert.equal(JSON.stringify(card).includes(secret), false, '초대 카드 값에 날짜 메모지 표시 글 0');
});

// #3135 /v51/door 미리보기 카드: 편(?p=) · 놀이(?g=) · 그룹(?who=)의 제목과 첫 장면 그림. 사람에게는 앱 문서만 준다.
test('#3135 /v51/door 미리보기: 편·놀이·그룹 제목과 첫 장면 그림을 정적 자료로 만들고 모르는 번호는 기본 카드다', async () => {
  const routes = JSON.parse(await readFile(new URL('../public/_routes.json', import.meta.url), 'utf8'));
  assert.ok(routes.include.includes('/v51/door'), '/v51/door 가 함수 include 에 있어야 한다');
  const door = createPlayPreview();
  const bot = 'kakaotalk 10.0';
  const go = (url, { method = 'GET', ua = bot, env = ENV, headers = {} } = {}) => door({ request: new Request(url, { method, headers: { 'user-agent': ua, ...headers } }), env, next: () => new Response('next') });
  const scene = (pack) => { const row = ROWS[pack][0]; return `https://i.ytimg.com/vi/${row.id}/${Number.isInteger(row.still) && row.still >= 1 && row.still <= 3 ? `mq${row.still}` : 'hqdefault'}.jpg`; };

  const pack = await go(`${DEV}/v51/door?p=laugh-jk&lang=ko`);
  assert.equal(pack.status, 200);
  const packHtml = await pack.text();
  assert.match(packHtml, /<meta property="og:title" content="정국 · 어디까지 버텨\?">/);
  assert.match(packHtml, new RegExp(`<meta property="og:image" content="${scene('laugh-jk').replace(/[.?]/g, '\\$&')}">`));
  assert.match(packHtml, new RegExp(`<meta property="og:url" content="${PROD}/v51/door\\?p=laugh-jk">`));
  assert.match(packHtml, /<meta name="robots" content="noindex">/);
  assert.ok(packHtml.includes(`location.replace(location.origin+"/v51/door?p=laugh-jk")`));
  assert.ok(packHtml.includes(`href="${DEV}/v51/door?p=laugh-jk"`));
  const packEn = await (await go(`${DEV}/v51/door?p=laugh-jk&lang=en`)).text();
  assert.match(packEn, /<meta property="og:title" content="정국 · Can you hold it in\?">/);

  const game = await go(`${DEV}/v51/door?g=laugh&lang=ko`);
  const gameHtml = await game.text();
  assert.match(gameHtml, /<meta property="og:title" content="어디까지 버텨\?">/);
  assert.match(gameHtml, new RegExp(`<meta property="og:image" content="${scene(PACKS.find((item) => item.g === 'laugh').p).replace(/[.?]/g, '\\$&')}">`));
  assert.match(gameHtml, new RegExp(`<meta property="og:url" content="${PROD}/v51/door\\?g=laugh">`));
  assert.match(await (await go(`${DEV}/v51/door?g=laugh&lang=en`)).text(), /<meta property="og:title" content="Can you hold it in\?">/);

  const who = await go(`${DEV}/v51/door?who=bts&lang=ko`);
  const whoHtml = await who.text();
  assert.match(whoHtml, /<meta property="og:title" content="방탄소년단">/);
  assert.match(whoHtml, new RegExp(`<meta property="og:image" content="https://i\\.ytimg\\.com/vi/${WHO.bts.face}/hqdefault\\.jpg">`));
  assert.match(whoHtml, new RegExp(`<meta property="og:url" content="${PROD}/v51/door\\?who=bts">`));

  for (const bad of [`?p=${encodeURIComponent('<script>alert(1)</script>')}`, '?g=notgame', '?who=constructor', '?who=__proto__', '?p=nope&g=nope&who=nope']) {
    const response = await go(`${DEV}/v51/door${bad}&lang=ko`);
    assert.equal(response.status, 200, bad);
    const html = await response.text();
    assert.match(html, /<meta property="og:title" content="러브트리">/, bad);
    assert.match(html, new RegExp(`<meta property="og:image" content="${CARD_IMAGE_URL.replace(/[.?]/g, '\\$&')}">`), bad);
    assert.match(html, /<meta name="robots" content="noindex">/, bad);
    assert.equal(/alert\(1\)|<script>alert|notgame|constructor|nope/i.test(html), false, '주소 글자를 카드에 그대로 넣지 않는다: ' + bad);
  }
});

test('#3135 /v51/door 사람·HEAD·다른 방법: 사람에게는 카드 없이 /v51/ 앱 문서만 주고 서버를 부르지 않는다', async () => {
  const door = createPlayPreview();
  const seen = [];
  const env = { ASSETS: { fetch: async (request) => { seen.push(new URL(request.url).pathname); return new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=0' } }); } } };
  const human = await door({ request: new Request(`${DEV}/v51/door?p=laugh-jk`, { headers: { 'user-agent': 'Mozilla/5.0 Chrome/126.0' } }), env, next: () => { throw new Error('next 를 부르면 안 된다'); } });
  assert.equal(human.status, 200);
  const humanHtml = await human.text();
  assert.equal(humanHtml, '<!doctype html><title>app</title>');
  assert.deepEqual(seen, ['/v51/']);
  assert.equal(human.headers.get('cache-control'), 'no-store');
  assert.equal(human.headers.get('x-robots-tag'), 'noindex');
  assert.equal(/og:title|어디까지 버텨/.test(humanHtml), false, '사람 응답에는 카드가 없다');

  const bot = 'FacebookExternalHit/1.1';
  const head = await door({ request: new Request(`${DEV}/v51/door?p=laugh-jk`, { method: 'HEAD', headers: { 'user-agent': bot } }), env: ENV });
  assert.equal(head.status, 200);
  assert.match(head.headers.get('content-type') || '', /text\/html/);
  assert.equal(await head.text(), '');
  assert.equal(seen.length, 1, '봇 요청은 앱 문서를 부르지 않는다');

  const post = await door({ request: new Request(`${DEV}/v51/door?p=laugh-jk`, { method: 'POST', headers: { 'user-agent': bot } }), env: ENV });
  assert.equal(post.status, 405);
});

test('#3376 /v51/guess/ 도전장 미리보기: 보낸 사람의 평균과 첫 문제의 장면만 보이고 정답은 적지 않는다. 사람에게는 놀이 문서를 준다', async () => {
  const { onGuess } = await import('../functions/_lib/guess-preview.mjs'), { SONGS } = await import('../public/v51/guess/songs.js');
  const routes = JSON.parse(await readFile(new URL('../public/_routes.json', import.meta.url), 'utf8')); assert.ok(routes.include.includes('/v51/guess/'));
  const go = (search, ua = 'kakaotalk 10.0', method = 'GET', env = {}) => onGuess({ request: new Request('https://lovetree-4-0.pages.dev/v51/guess/' + search, { method, headers: { 'user-agent': ua } }), env, next: () => new Response('next') });
  const ids = SONGS.slice(0, 3).map((x) => x[0]), html = await (await go(`?q=${ids.join('.')}&t=21.48.33&n=${encodeURIComponent('수아')}&b=8`)).text();
  assert.match(html, /<title>수아가 평균 3\.4초 만에 맞혔어요\. 너는\? · /); assert.ok(html.includes(`content="https://i.ytimg.com/vi/${ids[0]}/hq1.jpg"`)); for (const x of SONGS.slice(0, 3)) assert.equal(html.includes(x[1]), false, '정답을 적지 않는다');
  const bad = await (await go(`?q=${ids.join('.')}&t=21.48.33&n=${encodeURIComponent('"><script>x')}`)).text(); assert.equal(bad.includes('<script>x'), false);
  const plain = await (await go('?q=xxxxxxxxxxx.yyyyyyyyyyy.zzzzzzzzzzz&t=1.2.3')).text(); assert.match(plain, /<title>뮤비 한 장면, 몇 초 만에\? · /); assert.equal(plain.includes('xxxxxxxxxxx'), false);
  assert.equal(await (await go('', 'Mozilla/5.0 Chrome/140', 'GET', { ASSETS: { fetch: async () => new Response('doc') } })).text(), 'doc'); assert.equal((await go('', 'kakaotalk 10.0', 'POST')).status, 405);
});

test('#3376 /v51/pal/ 미리보기: 친구가 맞힌 수만 보이고 문제의 말과 정답은 적지 않는다. 모르는 값은 주소에 싣지 않는다', async () => {
  const { onPal } = await import('../functions/_lib/guess-preview.mjs'), { SAYS } = await import('../public/v51/pal/says.js');
  const go = (search, ua = 'kakaotalk 10.0', method = 'GET', env = {}) => onPal({ request: new Request('https://lovetree-4-0.pages.dev/v51/pal/' + search, { method, headers: { 'user-agent': ua } }), env, next: async () => new Response('app') });
  const three = SAYS.slice(0, 3), html = await (await go('?m=who&k=bts&h=9&l=' + three.map((x) => x[0]).join('.'))).text();
  assert.match(html, /친구는 3개 가운데 3개 맞혔어요\. 너는\?/); assert.match(html, /방탄소년단이 정말로 한 말만/); for (const x of three) { assert.equal(html.includes(x[1]), false); assert.equal(html.includes(x[3]), false); }
  assert.match(await (await go('?m=who')).text(), /이 말, 누가 했을까\?/); assert.match(await (await go('')).text(), /이 말, 누구한테 끌려\?/);
  const bad = await (await go('?m=who&k=%22%3E%3Cscript%3Ealert(1)&h=x&l=1.%3Cb%3E.2&r=%3Cscript%3E')).text(); assert.equal(/alert\(1\)|<b>|%3Cscript/i.test(bad), false);
  assert.equal(await (await go('?m=who', 'Mozilla/5.0')).text(), 'app'); assert.equal((await go('', 'kakaotalk 10.0', 'POST')).status, 405);
});
