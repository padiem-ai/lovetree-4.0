// #3376 최애 발표회 · 뮤비의 새 모습 셋 · 장면 고르기(디자인 11판). 유튜브는 대역이고 AI 를 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, page, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 발표회 · 뮤비 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 발표회 · 뮤비 화면 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 170000 };
const start = async (t) => { const server = await startV5Server({ root: SITE, people: [] }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true })); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const D0 = Date.UTC(2026, 9, 2, 3), DAY = 864e5, vid = (i) => VIDEO.slice(0, 9) + String(i).padStart(2, '0');
const plant = async (dev, n = 9, more = () => ({})) => {
  // 대역의 그림은 한 칸짜리라 볼 수 없는 영상으로 친다. 여기서는 살아 있는 크기의 그림을 준다. oembed 는 dev.gone 에 적은 것만 없다고 답한다
  dev.gone = new Set(); dev.asked = [];
  await dev.ctx.route(/^https?:\/\/([a-z0-9-]+\.)*ytimg\.com\//i, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#845"/></svg>' }));
  await dev.ctx.route('https://www.youtube.com/oembed**', (r) => { const id = /v%3D([\w-]{11})/.exec(r.request().url())?.[1]; dev.asked.push(id); return dev.gone.has(id) ? r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }) : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"title":"t"}' }); });
  await dev.go('/v51/'); await dev.p.evaluate(async (moments) => (await account.save({ name: '뷔 모음', skin: 'mind', moments })).key, Array.from({ length: n }, (_, i) => ({ momentKey: 'show11-moment-00' + i, id: vid(i), start: 4 * i, hit: 4 * i + 2, end: 4 * i + 30, whole: false, out: false, note: '', memo: i % 2 ? '' : '이 장면을 오래 기억하려고 적은 속마음 ' + i, shape: ['하트', '별', '하트', '', '귀여움'][i % 5], vertical: i % 4 === 2, videoTitle: '뷔 무대 ' + i, at: D0 + i * 3 * DAY, ...more(i) })));
  await dev.go('/v51/space'); await dev.p.waitForFunction(() => typeof People === 'object' && Store.nick && Store.trees.length, null, { timeout: 20000 });
};
const who = (p) => p.evaluate(() => People.wide(Store.trees[0].moments[0], Store.trees[0])[0]);
const load = (p, name) => p.evaluate(async (name) => { window.__m = await import('/v51/' + name + '.js'); await window.__m.ready9; }, name);
const text = async (p, s) => (await p.locator(s).first().innerText()).replace(/\s+/g, ' ').trim();
const alive = (p) => p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length);
// 재생기: 200px 이상이고 다섯 자리 모두 재생기다
const film = (p, sel) => p.evaluate((sel) => { const f = document.querySelector(sel + ' iframe').getBoundingClientRect(), bad = []; if (f.width < 200 || f.height < 200) bad.push(f.width + 'x' + f.height); for (const [x, y] of [[0.02, 0.02], [0.98, 0.02], [0.5, 0.5], [0.02, 0.98], [0.98, 0.98]]) { const e = document.elementFromPoint(f.left + f.width * x, f.top + f.height * y); if (e?.tagName !== 'IFRAME') bad.push('덮임 ' + x + ',' + y + ' ' + (e?.className || e?.tagName) + ' ' + [f.left, f.top, f.right, f.bottom].map(Math.round)); } return bad; }, sel);
// 아래 막대의 칸은 장면 수만큼 나뉘어 좁은 화면에서 폭이 44px 보다 작다. 같은 일을 하는 앞 장면 · 다음 장면 단추가 옆에 있다.
// 발표회의 화면 색 셋은 디자인의 사이가 2px 이라 폭 36px · 높이 44px 까지만 넓힌다
const NARROW = /\d번째 장면|하얀 화면|칠판|친구 색/;
const hits = async (p, sel, tag) => { const h = await p.evaluate(auditHitOwners, { within: sel }); assert.ok(h.count > 0, tag); assert.deepEqual([h.small.filter((x) => !NARROW.test(x)), h.misses.filter((x) => !NARROW.test(x.name))], [[], []], tag + ' 누름 칸'); };

test('#3376 뮤비: 세 모양이 서로 다르게 고르고, 재생기는 하나이며, 볼 수 없는 영상은 다른 장면으로 바뀌고, 닫으면 멈춘다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sent = []; await p.emulateMedia({ reducedMotion: 'no-preference' }); await plant(dev); const id = await who(p); assert.ok(id);
  p.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); }); await load(p, 'movie11'); assert.equal(await p.evaluate((id) => __m.open(id), id), true);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'mw11', '열었을 때 단추에 테두리가 생기지 않는다');
  assert.deepEqual(await p.locator('.mwPick button b').allInnerTexts(), ['가사 뮤비', '30초 예고편', '속마음 편지']); assert.match(await text(p, '.mwTop'), /^뷔에게 빠진 지 \d+일째$/); assert.match(await text(p, '.mwOpen>p:not(.mwTop)'), /^8장면 · (\d+분 ?(\d+초)?|\d+초)쯤$/);
  assert.deepEqual(await p.evaluate(() => { const o = __m.live.items.map((x) => x.at); return [o.every((v, i) => !i || v >= o[i - 1]), new Set(__m.live.items.map((x) => x.m.id)).size]; }), [true, 8], '날짜 차례이고 같은 영상은 한 번만');
  for (const [skin, n] of [['film', 7], ['spring', 5], ['lyric', 8]]) {
    await p.evaluate(() => __m.go(0)); await p.locator('.mwPick [data-k=' + skin + ']').click(); assert.equal(await p.evaluate(() => __m.live.items.length), n, skin); await p.locator('.mwGo').click();
    await p.waitForFunction(() => __m.live.list[__m.live.at].k === 'shot', null, { timeout: 12000 }); await p.locator('.mwShot iframe').waitFor({ state: 'attached' }); assert.deepEqual([await film(p, '.mwShot'), await alive(p)], [[], 1], skin);
  }
  // 멈춤 · 이어서 보기 · 앞뒤
  await p.locator('.mwCtl').nth(1).click(); assert.equal(await p.locator('.mwCtl').nth(1).getAttribute('aria-label'), '이어서 보기'); const at = await p.evaluate(() => __m.live.at); await p.keyboard.press('ArrowRight'); assert.equal(await p.evaluate(() => __m.live.at), at + 2, '사이 장면을 건너뛴다');
  // 틀 수 없는 영상은 그 자리에서 다른 장면으로
  await p.evaluate(() => __m.go(6)); const was = await p.evaluate(() => __m.live.items[2].m.id); await p.evaluate(() => { window.__yt.fail = [__m.live.items[2].m.id]; window.__yt.failCode = 150; __m.go(6); }); await p.waitForFunction((was) => __m.live.items[2].m.id !== was || __m.live.items[2].gone, was, { timeout: 9000 }); await p.evaluate(() => { window.__yt.fail = null; });
  await p.evaluate(() => __m.go(99)); assert.match(await text(p, '.mwEnd h2'), /^9번 멈췄어$/); await p.locator('.mwEnd button', { hasText: '성적표 자랑하기' }).click(); await p.locator('#brag canvas').first().waitFor({ timeout: 15000 }); await p.keyboard.press('Escape');
  await p.evaluate(() => __m.go(2)); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('mw11').open && !window.__yt.players.some((x) => !x.destroyed), null, { timeout: 5000 }); assert.deepEqual([sent, dev.errors], [[], []], '아무것도 보내지 않는다');
});

test('#3376 장면 고르기: 갯수를 정해 채우고, 가위로 자른 것은 여기에만 쓰이고, 고른 것을 기억하며, 볼 수 없는 영상은 뺀다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await plant(dev); const id = await who(p); dev.gone.add(vid(8));
  await load(p, 'movie11'); await p.evaluate((id) => __m.open(id), id); assert.equal(await p.evaluate((v) => __m.live.items.some((x) => x.m.id === v), vid(8)), false, '없는 영상은 처음부터 빠진다');
  await p.locator('.mwAgain button', { hasText: '장면 고르기' }).click(); await p.locator('#scenes .scSlot').first().waitFor(); assert.equal(await p.locator('#scenes .scSlot:not(.none)').count(), 8);
  await p.locator('.scCount button', { hasText: /^4$/ }).click(); assert.equal(await text(p, '#scenes footer .yes'), '4장면으로 만들기'); for (const n of [2, 1]) await p.locator('.scOff').nth(n).click(); assert.equal(await text(p, '#scenes footer .yes'), '1개만 더 넣어 주세요'); assert.equal(await p.locator('#scenes footer .yes').isDisabled(), true);
  await p.locator('#scenes footer .line').click(); await p.waitForFunction(() => document.querySelectorAll('#scenes .scSlot.none').length === 0, null, { timeout: 8000 });
  await p.locator('#scenes .wcSeek').fill('무대 5'); assert.equal(await p.locator('.scPool button').count(), 1); await p.locator('#scenes .wcSeek').fill('');
  // 가위: 이 장면만 달라지고 트리의 순간은 그대로다
  const tree = () => p.evaluate(() => JSON.stringify(Store.trees[0].moments.map((m) => [m.momentKey, m.start, m.end]))), before = await tree(), first = await text(p, '.scMain em');
  await p.locator('.scTools button').first().click(); await p.locator('#cutEdit').waitFor(); await p.waitForFunction(() => document.querySelector('#cutEdit .cutHost').shadowRoot.querySelector('.tb .plus')); await p.locator('#cutEdit .tb .plus').first().click(); await p.locator('#cutEdit .tb .plus').first().click(); await p.locator('#cutEdit .save').click();
  await p.waitForFunction((was) => document.querySelector('.scMain em').textContent !== was, first, { timeout: 8000 }); await p.locator('#cutEdit .xb').click(); assert.equal(await tree(), before);
  await p.locator('#scenes footer .yes').click(); await p.waitForFunction(() => !document.getElementById('scenes').open && __m.live.items.length === 4); assert.equal(await text(p, '.mwAgain span'), '내가 고른 장면');
  const kept = await p.evaluate(() => __m.live.items.map((x) => [x.m.momentKey, x.m.start])); await p.keyboard.press('Escape'); await p.evaluate((id) => __m.open(id), id); assert.deepEqual(await p.evaluate(() => __m.live.items.map((x) => [x.m.momentKey, x.m.start])), kept, '다시 열어도 고른 그대로');
  await p.locator('.mwAgain button', { hasText: '다시 뽑기' }).click(); await p.waitForFunction(() => __m.live.items.length === 8); assert.equal(await p.locator('.mwAgain span').count(), 0);
  // 나가면 이 기기에서 비운다
  await p.evaluate(async () => { localStorage.setItem('lt72.scenes11', '{"a":[]}'); localStorage.setItem('lt72.pitch11', '{"b":{}}'); const k = await import('/v51/keep.js'); k.forget({ mark: () => 'x', held: () => [], setHeld() {} }); }); assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.scenes11'), localStorage.getItem('lt72.pitch11')]), [null, null]);
  assert.deepEqual(dev.errors, []);
});

test('#3376 발표회: 여섯 종류와 세 나라 말로 열리고, 한 장씩 넘기며, 글을 고치고 장을 빼고 더하고, 이 기기에만 남는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sent = []; await p.emulateMedia({ reducedMotion: 'no-preference' }); await plant(dev); const id = await who(p); p.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
  await load(p, 'show11'); assert.equal(await p.evaluate((id) => __m.open(id), id), true); assert.equal(await p.locator('.ptKinds button').count(), 6); assert.equal(await text(p, '#pitch>header>b'), '뷔 발표회');
  for (const [i, ask, name] of [[1, 'What are we presenting?', 'V'], [2, 'どの発表にする?', 'テテ'], [0, '어떤 발표로 할까요?', '뷔']]) { await p.locator('.ptLang button').nth(i).click(); assert.equal(await text(p, '.pt-pick .ptHead'), ask); await p.locator('.ptKinds [data-kind=fan]').click(); assert.ok((await text(p, '.ptHuge')).includes(name), await text(p, '.ptHuge')); await p.locator('.ptOther').click(); }
  for (const kind of ['univ', 'rookie', 'promo', 'invest', 'show', 'fan']) { await p.locator('.ptKinds [data-kind=' + kind + ']').click(); assert.equal(await p.evaluate(() => document.getElementById('pitch').dataset.kind), kind); assert.doesNotMatch(await p.evaluate(() => { const o = []; for (let i = 0; i < __m.live.list.length; i++) { __m.go(i); o.push(document.querySelector('.ptScreen').textContent); } return o.join(' '); }), /undefined|null|NaN/, kind); await p.locator('.ptOther').click(); }
  await p.locator('.ptKinds [data-kind=fan]').click(); const kinds = await p.evaluate(() => __m.live.list.map((x) => x.k)); assert.deepEqual([kinds[0], kinds.at(-1), kinds.includes('why'), kinds.filter((k) => k === 'clip').length >= 3], ['title', 'end', true, true]);
  // 영상 장: 재생기 하나, 덮는 것이 없고, 말풍선에 속마음. 이유는 누를 때마다 하나씩
  await p.evaluate(() => __m.go(__m.live.list.findIndex((x) => x.k === 'clip'))); await p.locator('.ptSlot iframe').waitFor({ state: 'attached' }); assert.deepEqual([await film(p, '.ptSlot'), await alive(p)], [[], 1]); assert.match(await text(p, '.ptBub'), /^이 장면을 오래 기억하려고/);
  await p.evaluate(() => __m.go(__m.live.list.findIndex((x) => x.k === 'why'))); assert.equal(await alive(p), 0, '영상 장을 떠나면 재생기가 없다'); assert.equal(await p.locator('.ptStep.on').count(), 0); await p.keyboard.press('ArrowRight'); assert.equal(await p.locator('.ptStep.on').count(), 1);
  // 고치기
  await p.evaluate(() => __m.go(1)); await p.locator('#pitch .ptBtn', { hasText: '글 고치기' }).click(); await p.locator('.ptSay').fill('내가 고친 말'); await p.keyboard.press('Enter'); await p.locator('#pitch .ptBtn', { hasText: '뒤에 한 장 더하기' }).click(); assert.equal(await p.evaluate(() => [__m.live.at, __m.live.list[2].own].join()), '2,true');
  const n = await p.evaluate(() => __m.live.list.length); await p.evaluate(() => __m.go(3)); await p.locator('#pitch .ptBtn', { hasText: '이 장 빼기' }).click(); assert.equal(await p.evaluate(() => __m.live.list.length), n - 1); await p.locator('#pitch .ptBtn', { hasText: '다 고쳤어요' }).click();
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('pitchBox').open); await p.evaluate((id) => __m.open(id, { kind: 'fan' }), id); await p.evaluate(() => __m.go(1)); assert.equal(await text(p, '.ptSay'), '내가 고친 말'); assert.equal(await p.evaluate(() => __m.live.list.length), n - 1);
  await p.locator('#pitch .ptBtn', { hasText: '글 고치기' }).click(); await p.locator('#pitch .ptBtn', { hasText: '처음대로' }).click(); assert.equal(await p.evaluate(() => __m.live.list.length), n - 1, '더한 장과 뺀 장이 모두 처음대로'); await p.evaluate(() => __m.go(1)); assert.match(await text(p, '.ptSay'), /^때는 2026년/);
  // 영상 바꾸기
  await p.evaluate(() => __m.go(__m.live.list.findIndex((x) => x.k === 'clip'))); await p.locator('#pitch .ptBtn', { hasText: '영상 바꾸기' }).click(); await p.locator('.scPool button').first().click(); await p.locator('.scPool button').nth(1).click(); await p.locator('#scenes footer .yes').click(); await p.locator('.ptSlot iframe').waitFor({ state: 'attached' });
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !window.__yt.players.some((x) => !x.destroyed), null, { timeout: 5000 }); assert.deepEqual([sent, dev.errors], [[], []], '아무것도 보내지 않는다');
});

test('#3376 이야기책의 장면 고르기: 고른 장면으로 엮고, 이 책에서만 자른 구간이 받은 책에도 그대로 가며, 트리는 그대로다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev, bodies = []; await plant(dev); p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/v5/story-books')) bodies.push(JSON.parse(r.postData())); });
  await p.evaluate(() => void Storybook.weave()); await p.locator('#storyRead .stAgain').waitFor({ timeout: 15000 }); await p.locator('.stAgain button', { hasText: '장면 고르기' }).click(); await p.locator('#scenes .scSlot').first().waitFor(); await p.locator('.scCount button', { hasText: /^4$/ }).click();
  const cut = await p.evaluate(async () => { const real = Cut51.open; Cut51.open = (o) => { void o.save([{ m: o.moments[0], video: false, patch: { start: 5, hit: 6, end: 9, whole: false, note: '' } }]); return true; }; document.querySelector('.scTools button').click(); Cut51.open = real; await Promise.resolve(); return document.querySelector('.scMain em').textContent; }); assert.equal(cut, '0:05 ~ 0:09');
  await p.locator('#scenes footer .yes').click(); await p.waitForFunction(() => /4장면/.test(document.querySelector('#storyRead .stPickGo')?.textContent || '')); await p.locator('#storyRead .stTitle .stLine').first().click(); await p.locator('.stAsk button', { hasText: '영상만 보내기' }).click(); await p.locator('#share[open]').waitFor({ timeout: 15000 });
  assert.deepEqual([bodies[0].moments.length, bodies[0].moments.filter((m) => 'start' in m).map((m) => [m.start, m.end])], [4, [[5, 9]]]); const id = new URL(await p.evaluate(() => Share.url)).searchParams.get('b'), row = (await server.storyRepo.find({ productId: 'lovetree', bookId: id })).book; assert.deepEqual([row.moments[0].s, row.moments[0].e], [5, 9]);
  assert.equal(await p.evaluate((k) => Store.trees[0].moments.find((m) => m.momentKey === k).end - Store.trees[0].moments.find((m) => m.momentKey === k).start, bodies[0].moments[0].momentId), 30, '트리의 순간은 그대로다');
  const bad = await p.evaluate(async (m) => { const out = []; for (const x of [{ start: 1 }, { end: 5 }, { start: 5, end: 5 }, { start: -1, end: 5 }, { start: '1', end: 5 }, { start: 1, end: 1e9 }]) out.push((await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ moments: [{ ...m, ...x }] }) })).status); return out; }, { treeId: bodies[0].moments[0].treeId, momentId: bodies[0].moments[0].momentId }); assert.ok(bad.every((s) => s === 400 || s === 429), String(bad)); assert.equal(bad[0], 400);
  const g = await page(browser, server.origin, { width: 390 }); await g.go('/v51/story?b=' + id); await g.p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); assert.equal(await g.p.locator('.stAgain').count(), 0); assert.deepEqual([...dev.errors, ...g.errors], []);
});

test('#3376 발표회 · 뮤비 · 장면 고르기 화면: 360·390·844x390·1366 에서 누름 칸 44px, 가로 넘침 0, 재생기 200px 이상에 덮인 것 없음', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await p.emulateMedia({ reducedMotion: 'reduce' }); await plant(dev); const id = await who(p);
  for (const [width, height] of [[360, 640], [390, 844], [844, 390], [1366, 900]]) {
    const tag = width + 'x' + height; await p.setViewportSize({ width, height }); await load(p, 'movie11'); await p.evaluate((id) => __m.open(id), id);
    for (const skin of ['lyric', 'film', 'spring']) {
      await p.evaluate((skin) => { __m.wear(skin); __m.go(0); }, skin); await hits(p, '#mw11', tag + ' ' + skin + ' 처음'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      for (const up of [false, true]) { const at = await p.evaluate((up) => __m.live.list.findIndex((g) => g.k === 'shot' && !!__m.live.items[g.i].m.vertical === up), up); if (at < 0) continue; await p.evaluate((i) => __m.go(i), at); await p.locator('.mwShot iframe').waitFor({ state: 'attached' }); assert.deepEqual(await film(p, '.mwShot'), [], tag + ' ' + skin + (up ? ' 세로' : ' 가로')); await hits(p, '#mw11', tag + ' ' + skin + ' 장면');  }
    }
    await p.evaluate(() => __m.go(0)); await p.locator('.mwAgain button').nth(1).click(); await p.locator('#scenes .scSlot').first().waitFor(); assert.equal(await p.evaluate(() => { const b = document.querySelector('.scBody'); return b.scrollWidth <= b.clientWidth; }), true); await p.keyboard.press('Escape'); await p.evaluate(() => __m.close());
    await load(p, 'show11'); await p.evaluate((id) => __m.open(id), id); await hits(p, '#pitch', tag + ' 발표 고르기'); await p.locator('.ptKinds [data-kind=fan]').click(); await hits(p, '#pitch', tag + ' 발표 첫 장');
    for (const up of [false, true]) { const at = await p.evaluate((up) => __m.live.list.findIndex((g) => g.k === 'clip' && !!g.x.m.vertical === up), up); if (at < 0) continue; await p.evaluate((i) => __m.go(i), at); await p.locator('.ptSlot iframe').waitFor({ state: 'attached' }); assert.deepEqual(await film(p, '.ptSlot'), [], tag + ' 발표 영상' + (up ? ' 세로' : '')); }
    await p.evaluate(() => __m.close());
  }
  assert.deepEqual(dev.errors, []);
});
