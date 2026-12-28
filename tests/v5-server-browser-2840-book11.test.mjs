// #3376 이야기책 템플릿 다섯(디자인 11판): 표지 아래 [템플릿 입혀 보기], 고른 옷이 책과 함께 가고 받은 사람에게도 그 옷으로 열리는 것, 보낸 뒤의 공유 창.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { createV5StoryBookService, STORY_LIMITS } from '../server/v5-story-book-service.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 이야기책 템플릿 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 이야기책 템플릿 화면 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 180000 };
const start = async (t) => {
  const server = await startV5Server({ root: SITE, people: [] }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const LOOKS = ['letter', 'film', 'mag', 'cook', 'study'], AT = Date.UTC(2026, 9, 1, 3), DAY = 864e5;
const plant = (p) => p.evaluate(async (moments) => (await account.save({ name: '책 트리', skin: 'mind', moments })).key,
  Array.from({ length: 6 }, (_, i) => ({ momentKey: 'book11-moment-000' + i, id: VIDEO, start: 1 + i, hit: 2 + i, end: 9 + i, whole: false, out: false, note: '', memo: i < 3 ? '속말 ' + i : '', shape: '하트', vertical: false, videoTitle: '영상 ' + i, at: AT + i * DAY })));
const weave = async (d) => {
  await d.go('/v51/space'); await d.p.waitForFunction(() => Store.nick && Store.trees.length, null, { timeout: 20000 });
  await d.p.evaluate(() => void Storybook.weave()); await d.p.locator('#storyRead .st-cover').waitFor({ timeout: 15000 });
};
// 멈춤은 디자인에 없어 화면에 보이지 않고 자판 · 낭독기로만 쓴다
const HOLD = /^ ?(멈춤|이어 보기|이 장면 다시 보기)/;
const look = (p) => p.evaluate(() => document.getElementById('storyRead').dataset.look || '');
const paper = (p) => p.evaluate(() => getComputedStyle(document.getElementById('storyRead')).backgroundColor);
const fakeBook = async (server, i, more = {}) => {
  const bookId = 'sb.' + String(i).padStart(43, 'a');
  await server.storyRepo.insert({ productId: 'lovetree', bookId, subjectId: 'subject-a', treeId: 't1', book: { title: '책 ' + i, moments: [1, 2].map((n) => ({ id: 'm' + n, videoId: VIDEO, start: n, end: 9, title: '영상 ' + n, links: [] })), ...more } });
  return bookId;
};

test('#3376 서버: 책의 옷은 다섯 이름만 받아 사본에 두고, 고르지 않은 책과 모르는 이름에는 옷이 없다', async () => {
  const CLOCK = '2026-12-01T00:00:00.000Z', tree = { id: 'tree1', subject: '', title: '트리', openView: 'tree', coverMomentId: '', createdAt: CLOCK, updatedAt: CLOCK, moments: [{ id: 'm1', parentId: null, links: [], title: '하나', note: '', emotion: '', date: '2026-12-01', relation: '', createdAt: CLOCK, url: 'https://www.youtube.com/watch?v=' + VIDEO }] };
  const repo = createMemoryV5StoryBooksRepo();
  const service = createV5StoryBookService({ repo, productId: 'lovetree', communityRepo: createMemoryCommunityRepo(), extrasRepo: { get: async () => null }, workspaceRepo: { load: async () => ({ doc: { version: 1, prefs: {}, trees: [tree] } }) } });
  const moments = [{ treeId: 'tree1', momentId: 'm1' }], send = (body) => service.send({ subjectId: 'subject-a', body }).then((r) => r.book);
  assert.deepEqual([...STORY_LIMITS.looks], LOOKS);
  for (const name of LOOKS) assert.equal((await send({ moments, look: name })).look, name);
  assert.equal((await send({ treeId: 'tree1', look: 'film' })).look, 'film', '트리 하나로 보내는 전의 요청도 받는다');
  assert.equal('look' in await send({ moments }), false);
  for (const bad of ['', 'gold', 1, null, ['film'], '__proto__']) await assert.rejects(() => send({ moments, look: bad }), { status: 400 }, String(bad));
});

test('#3376 만드는 사람: 표지 아래에서 옷을 고르면 바로 입고, 이 기기에 남고, 보낸 책은 받은 사람에게 그 옷으로 열린다', opts, async (t) => {
  const { server, browser } = await start(t), d = await device(browser, server.origin, { width: 1366 }), { p } = d, bodies = [];
  p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/v5/story-books')) bodies.push(JSON.parse(r.postData())); });
  await d.go('/v51/'); await plant(p); await weave(d);
  assert.deepEqual(await p.locator('.slTile').evaluateAll((l) => l.map((b) => [b.textContent, b.getAttribute('aria-pressed')])), [['기본', 'true'], ['편지 봉투', 'false'], ['필름 사진첩', 'false'], ['잡지', 'false'], ['요리 노트', 'false'], ['공부 노트', 'false']]);
  const papers = new Set([await paper(p)]);
  for (const [i, name] of LOOKS.entries()) { await p.locator('.slTile').nth(i + 1).click(); assert.equal(await look(p), name); papers.add(await paper(p)); }
  assert.equal(papers.size, 6, '여섯 가지 종이색이 서로 다르다');
  await p.locator('.slTile', { hasText: '필름 사진첩' }).click();
  // 어두운 옷에서도 끝 화면의 한마디까지 같은 책이고, 닫으면 옷을 벗는다
  await p.evaluate(() => { document.querySelector('#storyRead .srGo').click(); while (!document.querySelector('.stEnd')) document.querySelector('.srArrow:last-child').click(); });
  assert.match(await p.locator('.stTell').innerText(), /^내 최애를 친구에게 소개해 봐|^나를 친구에게/); await p.keyboard.press('Escape'); assert.equal(await look(p), '');
  await weave(d); assert.equal(await look(p), 'film', '다시 열어도 고른 옷 그대로다'); assert.equal(await p.locator('.slTile[aria-pressed=true]').innerText(), '필름 사진첩');
  // 보내기 → 공유 창. 그림은 보여 주기만 하고, 저장 · 메모 · 이야기책 단추는 없다
  await p.locator('#storyRead .stLine').first().click(); await p.locator('.stAsk button', { hasText: '영상만 보내기' }).click(); await p.locator('#share[open]').waitFor({ timeout: 15000 });
  await p.waitForFunction(() => /^data:image\/jpeg/.test(document.getElementById('sharePic').src) && !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 });
  assert.deepEqual([bodies.length, bodies[0].look, bodies[0].moments.some((m) => m.memo)], [1, 'film', false]);
  assert.deepEqual(await p.evaluate(() => ['shareSave', 'shareMemo', 'shareForms', 'shareBook', 'shareOpenNote', 'shareRange'].filter((id) => document.getElementById(id).getClientRects().length)), []);
  assert.deepEqual([await p.locator('#shareName').innerText(), await p.locator('#shareText').inputValue()], ['내가 사랑한 6일', '내가 빠진 이야기를 책으로 엮었어. 첫 장부터 넘겨 봐']);
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: server.origin }); await p.locator('#share [data-share=link]').click();
  await p.waitForFunction(async () => /story\?b=/.test(await navigator.clipboard.readText()), null, { timeout: 5000 });
  const url = await p.evaluate(() => Share.url); assert.equal(await p.evaluate(() => navigator.clipboard.readText().then((s) => s.replaceAll('\r', ''))), '내가 빠진 이야기를 책으로 엮었어. 첫 장부터 넘겨 봐\n' + url);
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.getElementById('storyRead').open), true, '공유 창을 닫으면 책이 그대로 있다');
  // 트리의 공유 창은 전처럼 [이미지로 저장]이 있다
  await p.keyboard.press('Escape'); await p.evaluate(() => void Share.open(Store.trees[0])); await p.locator('#shareSave').waitFor({ timeout: 10000 }); await p.keyboard.press('Escape');
  const g = await page(browser, server.origin, { width: 390 }); await g.go(new URL(url).pathname + new URL(url).search); await g.p.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.deepEqual([await look(g.p), await g.p.locator('.slStrip').count(), await g.p.evaluate(() => localStorage.getItem('lt72.storyLook'))], ['film', 0, null], '받은 사람은 고르는 줄 없이 보낸 옷 그대로 보고, 자기 기기의 옷은 바뀌지 않는다');
  assert.deepEqual([...d.errors, ...g.errors], []);
});

test('#3376 받은 책: 옷이 없는 전의 책과 모르는 옷은 기본으로 열리고, 옷 파일을 못 받아도 책은 열린다', opts, async (t) => {
  const { server, browser } = await start(t), old = await fakeBook(server, 1), odd = await fakeBook(server, 2, { look: 'gold' }), cook = await fakeBook(server, 3, { look: 'cook' });
  const g = await page(browser, server.origin, { width: 390 }), { p } = g, open = async (id) => { await g.go('/v51/story?b=' + id); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); };
  await open(old); assert.deepEqual([await look(p), await paper(p)], ['', 'rgb(251, 246, 236)']); await open(odd); assert.equal(await look(p), '');
  await p.route('**/storylook*', (r) => r.abort()); await open(cook); assert.equal(await p.locator('#storyRead h1').innerText(), '책 3');
});

test('#3376 다섯 옷의 화면: 가로로 넘치지 않고, 누르는 곳은 44px 이며, 재생기는 200px 이상이고 아무것도 덮지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), d = await device(browser, server.origin, { width: 1366 }), { p } = d; await d.go('/v51/'); await plant(p);
  for (const [width, height] of [[1366, 900], [390, 844], [844, 390]]) {
    await p.setViewportSize({ width, height }); await weave(d);
    for (const [i, name] of LOOKS.entries()) {
      const tag = width + ' ' + name, fit = async (what) => {
        assert.equal(await p.evaluate(() => document.querySelector('#storyRead .stBody').scrollWidth <= document.querySelector('#storyRead .stBody').clientWidth), true, tag + ' ' + what + ' 가로 넘침');
        const hits = await p.evaluate(auditHitOwners, { within: '#storyRead' }); assert.deepEqual([hits.small.filter((x) => !HOLD.test(x)), hits.misses.filter((x) => !HOLD.test(x.name))], [[], []], tag + ' ' + what + ' 누름 칸');
      };
      await p.evaluate(() => { while (Storybook.at) document.querySelector('.srArrow').click(); }); await p.locator('.slTile').nth(i + 1).click(); await fit('표지');
      await p.evaluate(() => { document.querySelector('#storyRead .srGo').click(); while (!document.querySelector('.st-one')) document.querySelector('.srArrow:last-child').click(); document.querySelector('.srHold').click(); });
      await p.locator('.srSlot iframe').waitFor({ state: 'attached' }); await fit('한 쪽');
      assert.deepEqual(await p.evaluate(() => { const e = document.querySelector('.srSlot iframe'); e.scrollIntoView({ block: 'nearest' }); const f = e.getBoundingClientRect(), bad = []; if (f.width < 200 || f.height < 200) bad.push(f.width + 'x' + f.height); for (const [x, y] of [[0.02, 0.02], [0.98, 0.02], [0.5, 0.5], [0.02, 0.98], [0.98, 0.98]]) { const Y = f.top + f.height * y; if (Y > 0 && Y < innerHeight - 80 && document.elementFromPoint(f.left + f.width * x, Y)?.tagName !== 'IFRAME') bad.push(x + ',' + y); } return bad; }), [], tag + ' 재생기');
    }
    await p.keyboard.press('Escape');
  }
  assert.deepEqual(d.errors, []);
});
