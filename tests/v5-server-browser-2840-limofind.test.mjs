// #3063 리모네 찾기 새 차례: ① 내 순간(화면이 가진 자료에서 바로) ② 추천 트리(회원과 손님 모두) ③ 공개 순간(서버 답을 아래에 이어 붙인다) ④ 유튜브(찾아서 담기로).
// 서버 답을 늦춰도 내 순간이 먼저 나오는지, 내 메모가 서버로 가지 않는지, 실패해도 내 결과가 남는지, 일부 낱말만 맞아도 나오는지, 가린 · 차단한 것이 빠지는지, 손님이 추천 트리와 공개 순간을 찾는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3063 리모네 찾기 새 차례 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3063 리모네 찾기 새 차례 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const opts = (timeout) => ({ skip: REQUIRE ? false : skip, timeout: timeout || 90000 });

const share = (c) => 'share' + c.repeat(20);
const HANDLES = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' };
const mine = (p, name, notes) => p.evaluate(async ({ name, notes, VIDEO }) => { const stamp = crypto.randomUUID().slice(0, 8); return (await account.save({ name, skin: 'mind', moments: notes.map(([note, memo = '', out = false], i) => ({ momentKey: 'limo-' + stamp + '-' + i, id: VIDEO, start: 100 + i * 20, hit: 101 + i * 20, end: 108 + i * 20, whole: false, out, note, memo, shape: '하트', vertical: false, videoTitle: '영상 ' + i })) })).key; }, { name, notes, VIDEO });
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Limo51 && (!location.pathname.endsWith('/tree') || !!TreePage.tree), null, { timeout: 20000 }); };
const ballUp = (p) => p.locator('#limoBall:not([hidden])').waitFor({ timeout: 6000 });
const openBox = async (dev) => { await up(dev, '/v51/'); await ballUp(dev.p); await dev.p.locator('#limoBall').click(); await dev.p.locator('#limoBox:not([hidden])').waitFor(); };
const find = async (p, text) => { await p.locator('.lmForm input').fill(text); await p.locator('.lmForm input').press('Enter'); await p.waitForFunction((t) => { const me = [...document.querySelectorAll('.lmMe')].at(-1); return !!me && me.textContent === t && me.dataset.limoDone === '1'; }, text, { timeout: 9000 }); };
const secRows = (p, head) => p.evaluate((head) => [...document.querySelectorAll('.lmSay')].filter((s) => (s.querySelector(':scope > p')?.textContent || '').startsWith(head)).flatMap((s) => [...s.querySelectorAll('.lmRow .lmGo b')].map((b) => b.textContent)), head);
const waitPublic = (p) => p.waitForFunction(() => [...document.querySelectorAll('.lmSay>p')].some((x) => x.textContent.startsWith('공개 순간에서')) && ![...document.querySelectorAll('.lmSay>p')].some((x) => x.textContent === T('limo_wait')), null, { timeout: 9000 });
const putTree = async (browser, server, as, name, notes, shareId) => {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true }, tester_c: { asked: true } })); } catch {} });
  const p = await ctx.newPage();
  await p.goto(server.origin + '/auth/login?next=%2Fv5%2F&as=' + encodeURIComponent(as), { waitUntil: 'load' });
  await p.waitForFunction((n) => typeof Store === 'object' && Store.nick === n, HANDLES[as], { timeout: 20000 });
  const key = await mine(p, name, notes); await ctx.close();
  await server.publish({ subjectId: as, treeId: key, shareId, discoverable: true });
  return key;
};
const ITEM_A = { videoId: 'findAdd0001', title: '봄날 무대 직캠', channelTitle: '시험 채널', thumbnailUrl: 'https://i.ytimg.com/vi/findAdd0001/hqdefault.jpg', durationSeconds: 225, url: 'https://www.youtube.com/watch?v=findAdd0001' };

test('#3063 리모네 찾기 새 차례: 서버 답을 늦춰도 내 순간이 먼저 나오고, 내 메모와 내 순간은 서버로 보내지 않는다', opts(60000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await putTree(browser, server, 'subject-b', 'B 공개', [['파도 소리 하나'], ['강가 산책']], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await mine(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모']]);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') });      // 내 공개 트리도 두 번 나오지 않는다
  await openBox(dev);
  const bodies = [];
  let release; const gate = new Promise((r) => { release = r; });
  await p.route('**/api/public/moment-search', async (route) => {
    try { bodies.push(route.request().postDataJSON()); } catch { bodies.push(null); }
    await gate;
    try { await route.continue(); } catch {}
  });
  const sent = p.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/api/public/moment-search'));
  await p.evaluate(() => { Limo51.look('파도'); });
  await sent;
  await p.waitForFunction(() => [...document.querySelectorAll('.lmRow .lmGo b')].some((b) => b.textContent === '파도 소리 내 것'), null, { timeout: 5000 });
  assert.deepEqual(await secRows(p, '내 순간'), ['파도 소리 내 것'], '서버 답을 기다리지 않고 내 순간이 먼저 나온다');
  assert.deepEqual(await secRows(p, '공개 순간에서'), [], '아직 서버 답은 없다');
  assert.equal(await p.locator('.lmSay>p', { hasText: '찾고 있어요' }).count(), 1, '서버는 아직 기다리는 중이라고 따로 알린다');
  const topBefore = (await p.locator('.lmSay').filter({ hasText: '내 순간' }).locator('.lmRow .lmGo').first().boundingBox()).y;
  assert.equal(bodies.length, 1);
  assert.deepEqual(Object.keys(bodies[0]), ['words'], '보내는 것은 찾는 낱말뿐이다');
  assert.ok(bodies[0].words.includes('파도'));
  for (const secret of ['나만의 조개 메모', '파도 소리 내 것', '내 바다']) assert.equal(JSON.stringify(bodies[0]).includes(secret), false, secret + ': 서버로 보내지 않는다');
  release();
  await waitPublic(p);
  assert.deepEqual(await secRows(p, '내 순간'), ['파도 소리 내 것'], '이미 나온 줄은 그대로');
  const topAfter = (await p.locator('.lmSay').filter({ hasText: '내 순간' }).locator('.lmRow .lmGo').first().boundingBox()).y;
  assert.ok(Math.abs(topAfter - topBefore) < 1, '서버 답이 와도 이미 나온 줄의 자리는 흔들리지 않는다');
  assert.deepEqual(await secRows(p, '공개 순간에서'), ['파도 소리 하나'], '서버 답은 아래에 이어 붙고, 내 공개 트리의 순간은 두 번 나오지 않는다');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('.lmSay>p')].map((x) => x.textContent).find((x) => x.startsWith('공개 순간에서'))), '공개 순간에서 1개');
  // 내 메모에서도 찾고, 메모는 서버로 가지 않는다.
  await p.unroute('**/api/public/moment-search'); bodies.length = 0;
  await p.route('**/api/public/moment-search', async (route) => { try { bodies.push(route.request().postDataJSON()); } catch { bodies.push(null); } try { await route.continue(); } catch {} });
  await find(p, '조개');
  assert.deepEqual(await secRows(p, '내 순간'), ['나만의 조개 메모'], '내 메모에서 찾는다');
  assert.equal(bodies.length, 1);
  assert.equal(JSON.stringify(bodies[0]).includes('나만의 조개 메모'), false, '내 메모는 서버로 보내지 않는다');
  assert.equal((await p.locator('#limoBox').innerText()).includes('찾은 순간이 없어요'), false, '내 결과가 있으면 없음이 아니다');
  assert.equal(await p.locator('.lmLog .lmOutSmall').count(), 1, '결과가 있어도 맨 아래에 작게 [유튜브에서 찾아 담기]를 둔다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기 새 차례: 서버가 실패해도 내 결과는 남고 그 아래에 못 읽었다는 말과 [다시 시도]를 둔다', opts(60000), async (t) => {
  let down = true;
  const server = await startV5Server({ root: SITE, handles: HANDLES, fail: (path) => (down && path === '/api/public/moment-search' ? 500 : 0) });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await putTree(browser, server, 'subject-b', 'B 공개', [['파도 소리 하나'], ['강가 산책']], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mine(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모']]);
  await openBox(dev);
  await find(p, '파도');
  await p.locator('.lmFail').waitFor({ timeout: 8000 });
  assert.deepEqual(await secRows(p, '내 순간'), ['파도 소리 내 것'], '①② 결과는 그대로 남는다');
  assert.equal(await p.locator('.lmFail').count(), 1);
  assert.match(await p.locator('.lmFail').innerText(), /찾지 못했어요/);
  assert.equal(await p.locator('.lmFail button').innerText(), '다시 시도');
  assert.equal((await p.locator('#limoBox').innerText()).includes('찾은 순간이 없어요'), false, '실패를 없음으로 섞지 않는다');
  const order = await p.evaluate(() => { const own = [...document.querySelectorAll('.lmSay')].find((x) => (x.querySelector(':scope > p')?.textContent || '').startsWith('내 순간')), fail = document.querySelector('.lmFail'); return !!(own && fail && (own.compareDocumentPosition(fail) & Node.DOCUMENT_POSITION_FOLLOWING)); });
  assert.equal(order, true, '실패 안내는 내 결과 아래에 있다');
  down = false;
  await p.locator('.lmFail button').click();
  await waitPublic(p);
  assert.equal(await p.locator('.lmFail').count(), 0);
  assert.deepEqual(await secRows(p, '내 순간'), ['파도 소리 내 것']);
  assert.deepEqual(await secRows(p, '공개 순간에서'), ['파도 소리 하나'], '다시 시도하면 서버 결과가 보인다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기 새 차례: 셋 다 없으면 [유튜브에서 찾아 담기]가 바로 나오고, 찾는 말이 채워진 채 열리며 [찾기] 전에는 유튜브 요청이 0 이다', opts(90000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const yt = { searches: [] };
  await dev.ctx.route('**/api/youtube/search**', async (route) => {
    yt.searches.push(new URL(route.request().url()).searchParams.get('q') || '');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ query: yt.searches.at(-1), items: [ITEM_A] }) });
  });
  await openBox(dev);
  await find(p, '우주선 잠수함');
  assert.match(await p.locator('.lmSay').last().innerText(), /찾은 순간이 없어요/);
  assert.equal(await p.locator('.lmRow').count(), 0);
  const out = p.locator('.lmLog .lmOut');
  assert.equal(await out.count(), 1, '없을 때는 [유튜브에서 찾아 담기]를 바로 보여 준다');
  assert.equal(await out.innerText(), '유튜브에서 찾아 담기');
  assert.equal(await p.locator('.lmLog .lmOutSmall').count(), 0, '없을 때는 크게 하나만');
  await out.click();
  await p.locator('#composer:not([hidden])').waitFor({ timeout: 5000 });
  await p.locator('#findAddPanel:not([hidden])').waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#findAddQ').inputValue(), '우주선 잠수함', '찾는 말이 채워진 채 열린다');
  assert.equal(await p.locator('#findAddGo').innerText(), '찾기');
  assert.deepEqual(await p.evaluate(() => [Limo51.on, Composer.on]), [false, true], '리모네 창은 닫히고 담기 창이 열린다');
  await p.waitForTimeout(350);
  assert.deepEqual(yt.searches, [], '저절로 찾지 않는다');
  await p.locator('#findAddGo').click();
  await p.locator('.faResult').first().waitFor({ state: 'visible', timeout: 5000 });
  assert.deepEqual(yt.searches, ['우주선 잠수함'], '[찾기]를 눌러야 유튜브 찾기가 한 번 나간다');
  // 결과가 있어도 맨 아래에 작게 둔다.
  await p.evaluate(() => Composer.shut());
  await putTree(browser, server, 'subject-b', 'B 공개', [['파도 소리 하나'], ['강가 산책']], share('B'));
  await openBox(dev);
  await find(p, '파도');
  await waitPublic(p);
  assert.equal(await p.locator('.lmLog .lmOutSmall').count(), 1, '결과가 있어도 맨 아래에 작게 둔다');
  assert.equal(await p.locator('.lmLog .lmOutSmall').innerText(), '유튜브에서 찾아 담기');
  const last = await p.evaluate(() => { const log = document.querySelector('.lmLog'), kids = [...log.children].filter((x) => x.dataset.limoSearch === '1'), b = log.querySelector('.lmOutSmall'); return !!b && kids.at(-1) === b; });
  assert.equal(last, true, '맨 아래에 있다');
  // 손님은 지금의 가입 흐름을 따른다.
  const g = await page(browser, server.origin, { width: 390 }), q = g.p;
  await up(g, '/v51/'); await ballUp(q); await q.locator('#limoBall').click(); await q.locator('#limoBox:not([hidden])').waitFor();
  await find(q, '우주선 잠수함');
  assert.match(await q.locator('.lmSay').last().innerText(), /찾은 순간이 없어요/);
  await q.locator('.lmLog .lmOut').click();
  await q.locator('#join[open]').waitFor({ state: 'visible', timeout: 5000 });
  assert.deepEqual(await q.evaluate(() => [Composer.on, document.getElementById('findAddPanel').hidden]), [false, true], '손님은 가입 창으로 간다');
  assert.deepEqual(yt.searches, ['우주선 잠수함'], '손님은 유튜브 찾기를 부르지 않는다');
  assert.deepEqual([dev.errors, g.errors], [[], []]);
});

test('#3063 리모네 찾기 새 차례: 일부 낱말만 맞아도 나오고 많이 맞은 것이 위로 온다 — 화면과 서버', opts(60000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await putTree(browser, server, 'subject-b', 'B 공개', [['파도 하나'], ['파도 소리 둘']], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mine(p, '내 바다', [['웃는 얼굴에 반한 날']]);
  await openBox(dev);
  await find(p, '파도 소리 없는말');
  await waitPublic(p);
  assert.deepEqual(await secRows(p, '공개 순간에서'), ['파도 소리 둘', '파도 하나'], '일부만 맞아도 나오고, 많이 맞은 것이 위로');
  await find(p, '웃는 없는말');
  assert.deepEqual(await secRows(p, '내 순간'), ['웃는 얼굴에 반한 날'], '내 순간에서도 일부만 맞아도 나온다');
  await find(p, '없는말 하나도없음');
  await p.waitForFunction(() => [...document.querySelectorAll('.lmSay>p')].at(-1)?.textContent === '찾은 순간이 없어요', null, { timeout: 8000 });
  assert.equal(await p.locator('.lmRow').count(), 0);
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기 새 차례: 손님은 추천 트리와 공개 순간을 찾고, 추천 트리 전체는 찾을 때 한 번만 받는다', opts(90000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await putTree(browser, server, 'subject-b', 'B 공개', [['무대 장악 이거지'], ['강가 산책']], share('B'));
  const g = await page(browser, server.origin, { width: 1366 }), { p } = g;
  const boards = [];
  p.on('request', (r) => { if (r.url().endsWith('/v51/limone/boards51.js')) boards.push(r.url()); });
  await up(g, '/v51/'); await ballUp(p); await p.locator('#limoBall').click(); await p.locator('#limoBox:not([hidden])').waitFor();
  assert.equal(boards.length, 0, '첫 화면에서는 추천 트리 순간 전체를 받지 않는다');
  await find(p, '무대 장악');
  await waitPublic(p);
  assert.ok(boards.length >= 1, '찾을 때 추천 트리 순간 전체를 받는다');
  const boardsN = boards.length;
  const picks = await secRows(p, '추천 트리에서');
  assert.ok(picks.length > 0, '손님도 추천 트리에서 찾는다');
  assert.ok((await p.locator('.lmSay').filter({ hasText: '추천 트리에서' }).locator('.lmRow small i').allTextContents()).every((x) => x === '러브트리 추천'));
  assert.ok((await secRows(p, '공개 순간에서')).includes('무대 장악 이거지'), '손님은 공개 순간도 찾는다');
  // 두 번째 찾기에서는 다시 받지 않는다(찾을 때 한 번만).
  await find(p, '무대');
  await waitPublic(p);
  assert.equal(boards.length, boardsN, '추천 트리 자료는 찾을 때 한 번만 받는다');
  const pickRow = p.locator('.lmSay').filter({ hasText: '추천 트리에서' }).locator('.lmRow').first();
  assert.equal(await pickRow.locator('.lmAdd').count(), 1, '추천 트리 줄에는 [담기]가 있다');
  // 여는 주소: 추천 트리는 /tree?g= 로 연다.
  await pickRow.locator('.lmGo').click();
  await p.waitForFunction(() => location.pathname.endsWith('/tree') && /^\?g=s\d+$/.test(location.search) && !!TreePage.tree && TreePage.tree.shelf === true, null, { timeout: 10000 });
  assert.deepEqual(g.errors, []);
});

test('#3063 리모네 찾기 새 차례: 회원도 추천 트리에서 찾고, 추천 트리의 [담기]가 고른 내 트리로 담긴다', opts(90000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mine(p, '내 바다', [['조용한 아침']]);
  await openBox(dev);
  await find(p, '무대 장악');
  const pickRow = p.locator('.lmSay').filter({ hasText: '추천 트리에서' }).locator('.lmRow').first();
  await pickRow.locator('.lmAdd').waitFor({ state: 'visible' });
  const want = (await pickRow.locator('.lmGo b').innerText()).trim();
  assert.ok(want.length > 0);
  await pickRow.locator('.lmAdd').click();
  const where = p.locator('.lmWhere');
  await where.waitFor({ state: 'visible' });
  assert.deepEqual(await where.locator('button').allTextContents(), ['+ 새 트리', '내 바다']);
  await where.locator('button').nth(1).click();
  await p.locator('#planting:not([hidden])').waitFor({ timeout: 5000 });
  let added = false;
  for (let i = 0; i < 60 && !added; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const tree = ((await server.workspace('subject-a'))?.doc?.trees || []).find((x) => x.title === '내 바다' || x.name === '내 바다');
    added = (tree?.moments || []).some((m) => (m.note || '') === want);
  }
  assert.equal(added, true, '추천 트리의 순간이 고른 내 트리에 담긴다: ' + want);
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기 새 차례: 메모에서 옮겨 간 한마디는 다른 회원과 손님의 공개 순간 찾기에 나오지 않는다 — 내 순간에서는 내 메모가 보인다', opts(90000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 주인이 비밀 메모를 쓰고 그 첫 줄을 순간의 한마디로 옮겨 둔 공개 트리. 트리 이름 · 영상 제목에는 비밀 글이 없다.
  const owner = await device(browser, server.origin, { width: 1366 }), { p } = owner;
  const key = await mine(p, '강가 산책', [['은하수열쇠 보물지도', '은하수열쇠 보물지도\n둘째 줄은 더 비밀'], ['평범한 물가 장면', '']]);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') });
  // ① 주인: 내 순간 찾기에서 내 메모가 전처럼 나온다.
  await openBox(owner);
  await find(p, '은하수열쇠');
  assert.ok((await secRows(p, '내 순간')).some((x) => x.includes('은하수열쇠 보물지도')), '내 순간 찾기에서는 내 메모가 전처럼 나온다');
  // ② 다른 회원: 공개 순간 찾기에 나오지 않는다.
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' }), { p: b } = other;
  await openBox(other);
  await find(b, '은하수열쇠');
  assert.equal(await b.locator('.lmRow').count(), 0, '다른 회원은 메모에서 옮겨 간 한마디를 찾지 못한다');
  assert.deepEqual(await secRows(b, '공개 순간에서'), [], '공개 순간 묶음에 나오지 않는다');
  assert.match(await b.locator('.lmSay').last().innerText(), /찾은 순간이 없어요/);
  // ③ 손님: 공개 순간 찾기에 나오지 않는다.
  const g = await page(browser, server.origin, { width: 390 }), q = g.p;
  await up(g, '/v51/'); await ballUp(q); await q.locator('#limoBall').click(); await q.locator('#limoBox:not([hidden])').waitFor();
  await find(q, '은하수열쇠');
  assert.equal(await q.locator('.lmRow').count(), 0, '손님도 메모에서 옮겨 간 한마디를 찾지 못한다');
  assert.match(await q.locator('.lmSay').last().innerText(), /찾은 순간이 없어요/);
  assert.deepEqual([owner.errors, other.errors, g.errors], [[], [], []]);
});

test('#3063 리모네 찾기 새 차례 390·768·1366: 누름 칸 44px · 대비 4.5 · 넘침 0 · 재생기를 덮지 않는다', opts(150000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: HANDLES });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await putTree(browser, server, 'subject-b', 'B 공개', [['파도 소리 하나'], ['강가 산책']], share('B'));
  const audit = (width, tag) => async (p) => {
    const bad = await p.evaluate(() => {
      const box = document.getElementById('limoBox'), r = box.getBoundingClientRect(), out = [], films = [...document.querySelectorAll('iframe')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
      if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push('화면 밖');
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push('가로 넘침');
      if (films.some((f) => f.left < r.right - 1 && f.right > r.left + 1 && f.top < r.bottom - 1 && f.bottom > r.top + 1)) out.push('재생기를 덮음');
      for (const e of box.querySelectorAll('button,input,textarea,a')) {
        if (!e.getClientRects().length) continue;
        const x = e.getBoundingClientRect();
        if (x.width < 43.6 || x.height < 43.6) out.push('작음 ' + (e.ariaLabel || e.textContent) + ' ' + x.width.toFixed(0) + '×' + x.height.toFixed(0));
        if (x.left < r.left - 0.5 || x.right > r.right + 0.5) out.push('넘침 ' + (e.ariaLabel || e.textContent));
      }
      for (const e of [box, ...box.querySelectorAll('.lmLog')]) if (e.scrollWidth > e.clientWidth + 1) out.push('가로 넘침 ' + e.className);
      if (/undefined|\bnull\b|NaN|\{[a-z]\}/.test(box.innerText)) out.push('글자');
      return out;
    });
    assert.deepEqual(bad, [], width + ' ' + tag);
  };
  const contrast = (p) => p.evaluate(() => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const mix = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const out = [], root = document.documentElement;
    for (const theme of ['dark', 'light']) for (const id of Brand.ids) {
      root.dataset.theme = theme; Brand.fix(id);
      for (const e of document.querySelectorAll('#limoBox *')) {
        if (!e.getClientRects().length || e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const up = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { up.push(rgb(getComputedStyle(n).backgroundColor)); if (up.at(-1)[3] === 1) break; }
        const back = up.reverse().reduce((b, a) => mix(a, b), [0, 0, 0]), text = mix(rgb(getComputedStyle(e).color), back), [a, b] = [lum(text), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05);
        if (r < 4.5) out.push([theme, id, e.className || e.tagName, e.textContent.slice(0, 12), r.toFixed(2)].join(' '));
      }
    }
    return [...new Set(out)];
  });
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await p.setViewportSize({ width, height });
    const key = await mine(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모']]);
    await up(dev, '/v51/tree?t=' + key);
    await p.locator('#seePlay').click();
    await p.waitForFunction(() => !!document.querySelector('#seeStage iframe'), null, { timeout: 8000 });
    await p.evaluate(() => Limo51.open('bub'));
    await p.locator('#limoBox:not([hidden])').waitFor();
    await p.evaluate(() => { Limo51.look('파도'); });
    await waitPublic(p);
    await audit(width, '결과')(p);
    assert.deepEqual(await contrast(p), [], width + ' 결과 대비 4.5');
    await p.evaluate(() => { Limo51.look('우주선 잠수함'); });
    await p.waitForFunction(() => [...document.querySelectorAll('.lmSay>p')].at(-1)?.textContent === '찾은 순간이 없어요' && !document.querySelector('.lmLim'), null, { timeout: 8000 });
    assert.equal(await p.locator('.lmRow').count(), 0);
    await audit(width, '빈 결과')(p);
    assert.deepEqual(await contrast(p), [], width + ' 빈 결과 대비 4.5');
    assert.deepEqual(dev.errors, [], width + ' 화면·콘솔 오류 0');
    await dev.ctx.close();
  }
});
