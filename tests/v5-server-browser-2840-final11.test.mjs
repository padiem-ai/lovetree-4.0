// 11판과 마지막으로 견주어 고친 것(#3376): 앞 · 뒤로 넘기면 이어서 나오고, 영상 보기를 바꾸면 단추 자리가 그 자리에서 정해진다. 유튜브는 가짜 재생기로만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, page, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';
import { open51, tapPlay } from './helpers/v5-server-2840-tree.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', opts = { skip: REQUIRE ? false : skip, timeout: 170000 };
const tube = (i) => ({ momentKey: 'fin-moment-000' + i, id: 'finalvideo' + i, start: 10, hit: 12, end: 30, note: '장면 ' + i, memo: '', whole: false, out: false, shape: '하트', vertical: false, videoTitle: '영상 ' + i, at: new Date(2026, 5, 10 + i).getTime() });
const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const save = (p, skin) => p.evaluate(async ({ skin, moments }) => (await account.save({ name: '이어 보기 ' + skin, skin, moments })).key, { skin, moments: [tube(1), tube(2), tube(3), tube(4)] });
const plays = (p, at) => p.waitForFunction((at) => TreePage.at === at && TreePage.playing, at, { timeout: 12000 });

test('#3376 앞 · 뒤 단추와 글쇠로 넘기면 멈춰 있던 때에도 새 순간이 이어서 나온다(360 · 390 · 768 · 1366)', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [360, 390, 768, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p, errors } = dev; await dev.go('/v51/');
    for (const skin of ['mind', 'board']) {
      await open51(dev, await save(p, skin)); assert.equal(await p.evaluate(() => TreePage.playing), false, '막 연 트리는 기다린다');
      const press = (way) => p.evaluate((way) => { [...document.querySelectorAll(way > 0 ? '#seeNext, #pkBar [data-k=next]' : '#seePrev, #pkBar [data-k=prev]')].find((e) => e.getClientRects().length).click(); }, way);
      await press(1); await plays(p, 1);
      await p.evaluate(() => TreePage.rest()); await p.waitForFunction(() => !TreePage.playing); await press(1); await plays(p, 2); await press(-1); await plays(p, 1);
      if (width === 1366) { await p.evaluate(() => { TreePage.rest(); document.activeElement?.blur(); }); await p.keyboard.press('ArrowRight'); await plays(p, 2); }
      assert.equal(await p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed && x.getPlayerState() === 1).length), 1, width + ' ' + skin + ': 도는 재생기는 하나');
    }
    assert.deepEqual(errors, []); await dev.ctx?.close?.();
  }
});

test('#3376 큰 지도: [차례로]의 ‹ › 는 창을 띄우지 않고 지도 안에서 이어서 나오고, 느낌을 고르면 그 느낌의 순간이 가운데 창에서 나온다(1366)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/');
  const key = await p.evaluate(async (moments) => (await account.save({ name: '큰 지도', skin: 'mind', moments })).key, [tube(1), tube(2), { ...tube(3), shape: '별' }, tube(4)]); await open51(dev, key);
  await p.locator('#seeBig').click(); await p.waitForFunction(() => Detail.open && !document.getElementById('mapAll').hidden); await p.locator('#mapAll [data-kind=story]').click();
  const popped = () => p.evaluate(() => { const b = document.getElementById('bigPop'); return !!b && !b.hidden; });
  await p.locator('#mapAll .mapNext').click(); await plays(p, 1); assert.equal(await popped(), false, '다음'); await p.locator('#mapAll .mapPrev').click(); await plays(p, 0); assert.equal(await popped(), false, '이전');
  await p.locator('#mapAll .feelBar button', { hasText: '웃음' }).click(); await plays(p, 2); assert.equal(await popped(), true, '느낌'); assert.deepEqual(errors, []);
});

test('#3376 영상만 · 넓게로 바꾸면 단추 자리가 바로 정해지고, 조금 뒤에 다시 움직이지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/'); await open51(dev, await save(p, 'mind')); await tapPlay(p);
  await p.waitForFunction(() => !document.querySelector('#playbar [data-k=back]').disabled); await p.waitForTimeout(500);
  for (const id of ['seeViewSolo', 'seeViewSolo', 'seeViewWide', 'seeViewWide']) {
    const [soon, later] = await p.evaluate(async (id) => {
      const spots = () => Object.fromEntries([...document.querySelectorAll('#seeStage, #seg, #seePrev, #seeNext, #playbar, #playbar button')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [e.id || e.dataset.k, [r.left, r.top, r.width, r.height].map(Math.round).join()]; }));
      document.getElementById(id).click(); await new Promise((ok) => requestAnimationFrame(() => ok())); const soon = spots(); await new Promise((ok) => setTimeout(ok, 600)); return [soon, spots()];
    }, id);
    assert.deepEqual(soon, later, id);
  }
  assert.deepEqual(errors, []);
});

// ---------- 자리 · 색 · 글: 11판과 견주어 고친 작은 것들 ----------
const rect = (p, s) => p.locator(s).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
const shown = (p, s) => p.evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.checkVisibility({ visibilityProperty: true })), s);
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Limo51, null, { timeout: 20000 }); };
const FEED = ['B', 'C'].map((c) => ({ id: 'fin-' + c, videoId: 'finalvideo1', shareId: 'share' + c.repeat(20), treeTitle: '트리 ' + c, title: '영상', note: '장면 ' + c, startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }));

test('#3376 트리를 골라 이어 보는 줄: 고르기 전에는 단추 셋이 한 줄이고, 고르면 센 수가 위에 온다. 그동안 친구는 비킨다(390 · 1366)', opts, async (t) => {
  const { server, browser } = await start(t, { moments: FEED, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p, errors } = dev; await up(dev, '/v51/trees'); await p.locator('#trBody .cover[data-k] button').first().waitFor(); await p.locator('#limoBall').waitFor();
    await p.locator('.pick11').click(); await p.locator('.pickBar11').waitFor();
    const row = async () => [await rect(p, '.pickBar11 .yes'), await rect(p, '.pickBar11 .line'), await rect(p, '.pickBar11 .pickX')], [a, b, x] = await row();
    assert.deepEqual([b.y - a.y, x.y - a.y, a.x < b.x && b.x < x.x], [0, 0, true], width + ': 고르기 전 한 줄'); assert.equal(await shown(p, '.pickBar11 b'), false, width + ': 빈 글 칸은 자리를 차지하지 않는다'); assert.equal(await shown(p, '#limoBall'), false, width + ': 친구가 줄을 가리지 않는다');
    await p.locator('#trBody .cover[data-k] button').first().click(); await p.waitForFunction(() => document.querySelector('.pickBar11 b').textContent);
    const [c, d, y] = await row(), say = await rect(p, '.pickBar11 b'), wide = width > 760;
    assert.deepEqual([c.y === d.y, wide ? y.y === c.y : y.y < c.y && y.x > say.x + say.w - 1, wide ? true : say.y < c.y && Math.abs(c.w - d.w) <= 1], [true, true, true], width + ': 고른 뒤 ' + JSON.stringify([say, c, d, y]));
    await p.locator('.pickBar11 .pickX').click(); await p.locator('#limoBall').waitFor({ timeout: 6000 });      // 닫으면 친구가 돌아온다
    assert.deepEqual(errors, []); await dev.ctx.close();
  }
});

test('#3376 대문의 친구는 흰 동그라미 안에 있고, 체험에는 없다. 체험이 불을 끄면 해 · 달 단추도 따라 바뀐다(390 · 1366)', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const dev = await page(browser, server.origin, { width, theme: 'light' }), { p, errors } = dev; await up(dev, '/v51/'); await p.locator('#limoBall').waitFor();
    const size = width === 390 ? 52 : 62, look = await p.locator('#limoBall').evaluate((e) => { const s = getComputedStyle(e, '::before'); return [parseFloat(s.width), parseFloat(s.height), s.backgroundColor, s.borderTopLeftRadius, e.offsetWidth, e.offsetHeight, e.classList.contains('peek9')]; }); assert.deepEqual(look.slice(0,4), [size, size, 'rgb(255, 255, 255)', '50%'], width + ': 대문 그림'); assert.ok(look[4]>=44&&look[5]>=44); assert.equal(look[4],look[6]?44:size);
    const light = () => p.evaluate(() => { const b = document.querySelector('[data-do=light]'); return [document.documentElement.dataset.theme, b.title]; }), day = await light();
    await p.evaluate(() => LT.go('/play?c=cam')); await p.locator('#plays.camOn').waitFor(); await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    assert.equal(await shown(p, '#limoBall'), false, width + ': 체험에는 친구가 없다'); assert.deepEqual([day[1], (await light())[1]], [await p.evaluate(() => T('dark')), await p.evaluate(() => T('light'))], width + ': 단추가 지금 밝기를 따른다');
    await p.evaluate(() => LT.go('/')); await p.waitForFunction(() => document.documentElement.dataset.theme !== 'dark'); assert.deepEqual(await light(), day, width + ': 나오면 되돌아온다');
    assert.deepEqual(errors, []); await dev.ctx.close();
  }
});

test('#3376 공유 창: [블로그에 붙이기]와 [이미지로 저장]은 한 줄이고, [이 순간만]과 [트리 통째로]는 같은 색이다(360 · 390 · 1366)', opts, async (t) => {
  const { server, browser } = await start(t), SHARE = 'share' + 'F'.repeat(20), owner = await device(browser, server.origin, { width: 1366 }); await owner.go('/v51/'); const key = await save(owner.p, 'mind'); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  for (const [width, as, at] of [[1366, 'subject-a', key], [1366, 'subject-b', SHARE], [390, 'subject-b', SHARE], [360, 'subject-b', SHARE]]) {
    const dev = await device(browser, server.origin, { width, as }), { p, errors } = dev; await dev.go('/v51/'); await open51(dev, at); await p.locator('#treeSend').click(); await p.locator('#share[open]:not(.busy)').waitFor();
    if (as === 'subject-b') await p.locator('#shareTake:not([hidden])').waitFor();      // 아래 칸이 늦게 서면 창이 움직인다: 다 선 뒤에 두 단추를 한 번에 잰다
    const [a, b] = await p.evaluate(() => ['html', 'image'].map((k) => { const r = document.querySelector('#shareMore [data-share=' + k + ']').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })); assert.deepEqual([b.y - a.y, a.h, b.h, b.x - a.x - a.w, Math.abs(a.w - b.w) <= 1], [0, 48, 48, 8, true], width + ' ' + as);
    if (as === 'subject-b') { const [one, all] = await p.evaluate(() => ['takeNow', 'takeAll'].map((id) => { const s = getComputedStyle(document.getElementById(id)); return [s.backgroundColor, s.color, s.borderTopWidth]; })); assert.deepEqual(one, all, width + ': 두 단추는 같은 색'); }
    assert.deepEqual(errors, []); await dev.ctx.close();
  }
});

test('#3376 휴대폰 [순서 바꾸기]의 머리줄: 제목은 왼쪽, 닫기는 오른쪽 끝(390)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p, errors } = dev; await dev.go('/v51/'); await open51(dev, await save(p, 'mind'));
  await p.locator('#pkSort').click(); await p.locator('#pkSorter[open]').waitFor();
  const head = await rect(p, '#pkSorter header'), name = await rect(p, '#pkSorter h2'), x = await rect(p, '#pkSorter header > button:last-of-type'); assert.deepEqual([head.x, head.w, name.x, x.x + x.w], [0, 390, 18, 376]); assert.deepEqual(errors, []);
});

test('#3376 [크게 보기]의 머리줄: [이전]과 이름, 닫기와 담기가 서로 겹치지 않고, 크기는 백분율로 적는다(1366)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/');
  for (const skin of ['love', 'cells', 'index', 'statue']) {
    await open51(dev, await save(p, skin)); await p.locator('#seeBig').click(); await p.waitForFunction(() => document.getElementById('treePage').matches('.bigStage,.held')); await p.waitForTimeout(400);
    const bad = await p.evaluate(() => {
      const inner = (e) => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return { id: e.id || e.className, l: Math.min(t.left, b.left), r: Math.max(t.right, b.right), t: b.top, b: b.bottom }; };
      const l = [...document.querySelectorAll('#treeBack, #treeName, #seeTop button, #seeAdd')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map(inner), out = [];
      l.forEach((a, i) => l.slice(i + 1).forEach((b) => { if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) out.push(a.id + ' · ' + b.id); })); return out;
    });
    assert.deepEqual(bad, [], skin); if (skin === 'love') assert.equal(await p.locator('#treeShape [data-z="0"]').textContent(), '100%');
  }
  assert.deepEqual(errors, []);
});

test('#3376 트리 이름을 고치는 동안 휴지통은 없고, 끝나면 돌아온다(1366)', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/'); await open51(dev, await save(p, 'mind'));
  assert.equal(await shown(p, '#nameBin'), true); await p.locator('#nameGo').click(); await p.locator('#nameEdit').waitFor(); assert.equal(await shown(p, '#nameBin'), false, '고치는 동안');
  await p.keyboard.press('Escape'); await p.waitForFunction(() => document.getElementById('nameEdit').hidden); assert.equal(await shown(p, '#nameBin'), true, '끝난 뒤'); assert.deepEqual(errors, []);
});

test('#3376 나의 공간의 팔로워 · 팔로우는 내 메뉴의 그 쪽을 열고, 섞어 보기의 제목은 [내 순간 섞어 보기]다(390 · 1366)', opts, async (t) => {
  const { server, browser } = await start(t, { moments: FEED, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p, errors } = dev; await dev.go('/v51/'); if (width === 390) { const b = await device(browser, server.origin, { as: 'subject-b' }); await b.go('/v51/'); await server.publish({ subjectId: 'subject-b', treeId: await save(b.p, 'mind'), shareId: 'share' + 'B'.repeat(20) }); await b.ctx.close(); await save(p, 'mind'); await p.evaluate(() => account.follow('tester_b', true)); }
    await up(dev, '/v51/space'); await p.waitForFunction(() => /1/.test(document.querySelectorAll('.spCount')[1]?.textContent || ''));
    for (const [i, title, where] of [[0, '나를 팔로우한 러비', '그 러비의 트리 화면에 떠요'], [1, '내가 팔로우한 러비', '새 트리를 심으면 트리 화면 맨 위에 떠요']]) {
      await p.locator('.spCount').nth(i).click(); await p.locator('dialog#mine[open]').waitFor(); const text = await p.locator('dialog#mine').innerText(); assert.ok(text.includes(title) && text.includes(where), width + ': ' + text.slice(0, 120));
      if (i) await p.locator('dialog#mine .mnRow', { hasText: 'tester_b' }).waitFor(); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('dialog#mine')?.open);
    }
    await dev.go('/v51/mix'); await p.waitForFunction(() => !!TreePage.tree?.mix); assert.deepEqual(await p.evaluate(() => [TreePage.tree.name, document.title.startsWith(TreePage.tree.name)]), ['내 순간 섞어 보기', true]);
    assert.deepEqual(errors, []); await dev.ctx.close();
  }
});
