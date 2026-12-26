// 러브트리 5.1 휴대폰 트리 화면 — 디자인 11판(#3213)
// 한 화면에 하나만: 트리가 화면 가득이고, 순간을 누르면 그리로 다가가 영상 카드가 핀다. 아래는 순서 줄과 단추 한 줄뿐이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, LANGS5, device, page, serverTrees } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { clean51 } from './helpers/v5-server-2840-tree.mjs';
import { POCKET_MOMENTS, until, pocketSave, pocketOpen, pocketPlay, settled, rects, films, markFilm, sameFilm, KEPT } from './helpers/v51-pocket.mjs';

const opts = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const phone = async (browser, server, [width, height] = [390, 844], as) => { const dev = await device(browser, server.origin, { width: 390, ...(as ? { as } : {}) }); await dev.p.setViewportSize({ width, height }); return dev; };
const bar = (p) => p.locator('#pkBar button').evaluateAll((l) => l.filter((e) => e.getClientRects().length).map((e) => e.dataset.k));
const near = (a, b, d, say) => { assert.ok(a && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= d), say + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
const one = async (p, say) => { const l = await films(p); assert.equal(l.length, 1, say + ': 보이는 재생기는 하나 ' + JSON.stringify(l)); const f = l[0]; assert.ok(f.w >= 199.5 && f.h >= 199.5, say + ': 200×200 이상 ' + JSON.stringify(f)); assert.deepEqual([f.in, f.over], [true, []], say + ': 화면 안에 있고 위에 아무것도 없다'); return f; };

test('11판 휴대폰: 트리가 화면 가득이고 아래는 순서 줄과 단추 한 줄이다(360 · 390 · 430)', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [w, h, shape] of [[360, 740, 518], [390, 844, 622], [430, 932, 710]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(8)); await pocketOpen(dev, key);
    const r = await rects(p, ['#treeTop', '#treeShape', '#pkFilm', '#pkBar', '#pkSort', '#pkPlus', '#seeGauge', '.feelBar', '#seeStage']);
    near(r['#treeTop'], [0, 0, w, 48], 1, w + ' 머리'); near(r['#treeShape'], [0, 48, w, shape], 2, w + ' 트리'); near(r['#pkFilm'], [0, h - 122, w, 60], 1, w + ' 순서 줄'); near(r['#pkBar'], [0, h - 62, w, 54], 1, w + ' 단추 줄');
    assert.ok(r['#pkSort'] && r['#pkPlus'], w + ': 순서 줄 양 끝에 [순서]와 [담기]'); assert.ok(!r['#seeGauge'] && !r['.feelBar'], w + ': 게이지와 느낌 줄은 없다');
    assert.deepEqual(await bar(p), ['memo', 'talk', 'cut', 'shape', 'prev', 'next', 'full', 'go'], w + ': 단추 차례'); assert.equal(await p.locator('#pkBar > span').innerText(), '1 / 8');
    for (const q of ['#treeTop', '#pkBar', '#pkFilm']) await clean51(dev, w + ' ' + q, q);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), w + ': 굴릴 것이 없다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 순간으로 다가가면 카드가 피고, 낮은 화면에서도 재생기는 200×200 이상이며 가려지지 않는다', opts(240000), async (t) => {
  const { server, browser } = await start(t);
  const WANT = { '360x740': [[8, 60, 344, 200], [71, 60, 218, 388]], '390x844': [[8, 60, 374, 210], [57, 60, 277, 492]], '430x932': [[8, 60, 414, 233], [52, 60, 326, 580]] };
  // 360×560 · 390×664 는 주소줄이 나온 화면이다
  for (const [w, h] of [[360, 740], [390, 844], [430, 932], [360, 640], [360, 560], [390, 664], [320, 568]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev;
    for (const tall of [false, true]) {
      const say = w + 'x' + h + (tall ? ' 세로' : ' 가로'); await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(8, { tall, k: tall ? 'tall' : 'flat' }))); await pocketPlay(p);
      await one(p, say); const r = await rects(p, ['.pcCard', '.pcFeel', '#pkFilm']), want = WANT[w + 'x' + h]; if (want) near(r['.pcCard'], want[+tall], 1, say + ' 카드');
      assert.ok(r['.pcFeel'] && r['.pcFeel'][1] + r['.pcFeel'][3] <= r['#pkFilm'][1], say + ': 느낌 단추가 아래 줄에 가리지 않는다 ' + JSON.stringify(r));
      await p.locator('#pkBar [data-k=full]').click(); await until(p, () => !document.querySelector('#pkBar [data-k=full]')?.getClientRects().length); await one(p, say + ' 크게');
      await p.locator('#pkBar [data-k=shut]').click(); await settled(p); await one(p, say + ' 돌아옴');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 이야기 · 크게 · 쓰기를 오가도 재생기는 같은 틀에서 이어진다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev;
  for (const motion of ['reduce', 'no-preference']) {
    await p.emulateMedia({ reducedMotion: motion }); await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(6, { k: 'keep' + motion.length }))); await pocketPlay(p); await until(p, () => TreePage.time > TreePage.now.start + 1);
    assert.equal(await markFilm(p), 1, '도는 것은 하나');
    await p.locator('#pkBar [data-k=full]').click(); await until(p, () => document.querySelector('#pkBar [data-k=full]')?.getClientRects().length === 0); await one(p, motion + ' 크게'); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 크게');
    await p.goBack(); await settled(p); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 뒤로 가면 이야기로');
    await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=all]').click(); await until(p, () => !!document.querySelector('#pkShut')?.getClientRects().length); await one(p, motion + ' 쓰기'); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 쓰기');
    await p.locator('#pkNote textarea').fill('이 표정'); await one(p, motion + ' 적는 중'); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 적는 중');
    await p.locator('#pkNote .pkDone').click(); await settled(p); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 닫으면 이야기로');
    await p.locator('#pkBar [data-k=shape]').click(); await p.locator('#shapeMenu').waitFor(); await one(p, motion + ' 모양 창'); await p.locator('#shapeMenu button', { hasText: '별밤' }).click(); await settled(p); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 모양을 바꿔도');
  }
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 모양 안에서 트는 다섯(회전 카드 · 조각상 · 그림책 · 서재 · 달력)과 LP · 영상 벽도 재생기가 온전하고 크게 · 쓰기에서 이어진다', opts(240000), async (t) => {
  const { server, browser } = await start(t);
  for (const [w, h] of [[390, 844], [360, 640]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev;
    for (const skin of ['index', 'statue', 'book', 'shelf', 'calendar', 'lp', 'wall']) {
      await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(6, { k: skin }), skin, skin)); if (await p.locator('#pkBar [data-k=go]').isVisible()) await p.locator('#pkBar [data-k=go]').click();
      await until(p, () => TreePage.playing); await p.waitForFunction(() => { const f = document.querySelector('.pcCard')?.getBoundingClientRect(); const k = JSON.stringify(f) + document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity).length; const same = window.__k === k; window.__k = k; return same; }, null, { polling: 300, timeout: 15000 });
      await one(p, w + ' ' + skin); const t0 = await p.evaluate(() => TreePage.time);
      await p.locator('#pkBar [data-k=full]').click(); await until(p, () => document.querySelector('#pkBar [data-k=full]')?.getClientRects().length === 0 && TreePage.playing); await one(p, w + ' ' + skin + ' 크게'); assert.ok(await p.evaluate(() => TreePage.time) >= t0 - .3, w + ' ' + skin + ': 처음으로 돌아가지 않는다');
      await p.locator('#pkBar [data-k=shut]').click(); await until(p, () => !!document.querySelector('#pkBar [data-k=full]')?.getClientRects().length && TreePage.playing); assert.ok(await p.evaluate(() => TreePage.time) >= t0 - .3, w + ' ' + skin + ': 돌아와도');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 넘기기 — 앞뒤 단추 · 순서 줄 · 밀기, 끝나면 트리 전체로, 뒤로 가기는 한 겹씩', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev; await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(4))); await pocketPlay(p); const at = () => p.evaluate(() => TreePage.at);
  await p.locator('#pkBar [data-k=next]').click(); await until(p, () => TreePage.at === 1); await settled(p); assert.equal((await films(p)).length, 1);
  await p.locator('#pkFilm .pfOne').nth(3).click(); await until(p, () => TreePage.at === 3); await settled(p); assert.equal(await p.locator('#pkFilm .pfOne[aria-pressed=true]').count(), 1); assert.equal(await p.locator('#pkBar [data-k=next]').isDisabled(), true, '끝에서는 다음이 없다');
  const c = await p.locator('.pcCard').boundingBox(), y = c.y + c.height + 260; await p.mouse.move(120, y); await p.mouse.down(); await p.mouse.move(260, y, { steps: 6 }); await p.mouse.up(); await until(p, () => TreePage.at === 2); await settled(p);
  await p.goBack(); await until(p, () => document.getElementById('pkCine').hidden && !TreePage.playing); assert.ok(await p.locator('#pkBar [data-k=go]').isVisible(), '트리로 물러난다'); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('treeShape')).transform), 'none');
  await p.locator('#pkFilm .pfOne').nth(3).click(); await settled(p); await p.evaluate(() => TreePage.seek(49.8)); await until(p, () => document.getElementById('pkCine').hidden); assert.equal(await at(), 3, '다 보면 트리 전체');
  assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 느낌은 카드 아래 단추로 고르고, 순서 · 담기 · 자르기 · ⋯ 가 저장까지 된다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(6)); await pocketOpen(dev, key); await pocketPlay(p);
  const saved = async () => (await serverTrees(server)).find((x) => x.id === key).moments;
  assert.equal(await p.locator('.pcFeel').innerText(), '설렘'); await p.locator('.pcFeel').click(); const box = p.locator('#pkFeelBox'); await box.waitFor(); assert.deepEqual((await box.locator('nav button').allInnerTexts()).slice(0, 5).map((s) => s.trim()), ['설렘', '웃음', '뭉클', '멋짐', '귀여움']); await clean51(dev, '느낌 창', '#pkFeelBox');
  await box.locator('nav button').nth(1).click(); await until(p, () => document.querySelector('.pcFeel').innerText === '웃음'); await p.waitForFunction(async (key) => { const w = await (await fetch('/api/workspace?features=bound-writes,delta-writes')).json(); return JSON.stringify(w.state.trees.find((x) => x.id === key).moments[0]).includes('별'); }, key, { timeout: 10000, polling: 300 });
  await p.locator('#pkSort').click(); const sorter = p.locator('#pkSorter'); await sorter.waitFor(); assert.equal(await p.evaluate(() => TreePage.playing), false, '순서 창이 재생기를 덮는 동안에는 쉰다'); await clean51(dev, '순서 창', '#pkSorter');
  await sorter.locator('.psOne').nth(0).click(); await sorter.locator('.psOne').nth(2).click(); await until(p, () => TreePage.tree.moments[2].momentKey === 'pocket-00001'); await sorter.locator('header button').last().click();
  for (let i = 0; i < 60 && (await saved())[2].id !== 'pocket-00001' && (await saved())[2].momentKey !== 'pocket-00001'; i += 1) await p.waitForTimeout(100); assert.ok(JSON.stringify((await saved())[2]).includes('pocket-00001'), '순서가 저장된다');
  await p.locator('#pkBar [data-k=shut]').click(); await until(p, () => document.getElementById('pkCine').hidden);
  await p.locator('#pkBar [data-k=cut]').click(); await until(p, () => Cut51.on); await p.evaluate(() => Cut51.close()); await until(p, () => !Cut51.on);
  await p.locator('#pkPlus').click(); await until(p, () => Composer.on); assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 있던 일이 모두 새 자리에 있다 — 내 트리의 ⋯ · 남의 트리 · 서른 순간이 넘는 트리', opts(180000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(40, { k: 'many' })); await pocketOpen(dev, key);
  await p.locator('#pkMore').click(); const menu = p.locator('#momentMenu'); await menu.waitFor(); const rows = (await menu.innerText()).replace(/\s+/g, ' ');
  for (const s of ['언제 · 누구', '원본', '다른 트리로 옮기기', '지우기', '이야기책', '나만 보기', '트리 고치기']) assert.ok(rows.includes(s), '⋯ 안에 ' + s + ': ' + rows); await clean51(dev, '⋯', '#momentMenu');
  await menu.getByRole('button', { name: /^나만 보기/ }).click(); await p.locator('#treeRanges').waitFor(); await p.keyboard.press('Escape');
  await p.locator('#pkMore').click(); await menu.getByRole('button', { name: /^이야기책/ }).click(); await until(p, () => !!document.querySelector('dialog[open]')); await p.keyboard.press('Escape'); await pocketOpen(dev, key);
  assert.equal(await p.locator('#treeSend').isVisible(), true, '공유는 머리줄'); assert.equal(await p.locator('#pkPack').innerText().then((s) => s.replace(/\s+/g, '')), '1/2'); await p.locator('#pkPack [data-k=next]').click(); await until(p, () => TreePage.at === 30); assert.equal(await p.locator('#pkFilm .pfOne[aria-pressed=true]').innerText(), '31');
  await p.locator('#pkPack button').nth(1).click(); assert.equal(await p.locator('#pkFeelBox.packs nav button').count(), 2); await p.locator('#pkFeelBox.packs nav button').first().click(); await until(p, () => TreePage.at === 0);
  const shareId = 'sharepocket1100000000'; await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const other = await phone(browser, server, [390, 844], 'subject-b'), q = other.p; await q.emulateMedia({ reducedMotion: 'no-preference' }); await pocketOpen(other, shareId); await settled(q);
  assert.deepEqual(await bar(q), ['like', 'talk', 'shape', 'prev', 'next', 'sound', 'full', 'shut'], '남의 트리의 단추'); await one(q, '저절로 다가간 첫 순간'); assert.equal(await q.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).every((x) => x.opts.playerVars.mute === 1)), true, '저절로 나오는 것은 소리 없이');
  await q.locator('#pkBar [data-k=like]').click(); await until(q, () => TreePage.now.liked === true); await q.locator('#pkMore').click(); const om = (await q.locator('#momentMenu').innerText()).replace(/\s+/g, ' '); for (const s of ['신고', '원본']) assert.ok(om.includes(s), '남의 트리 ⋯ 안에 ' + s + ': ' + om); await q.keyboard.press('Escape');
  await q.locator('#pkTake').click(); await until(q, () => Planting.on);
  const guest = await page(browser, server.origin, { width: 390 }); await pocketOpen(guest, shareId); assert.ok(await guest.p.locator('#pkTake').isVisible());
  assert.deepEqual([...dev.errors, ...other.errors, ...guest.errors], []);
});

test('11판 휴대폰: 댓글 — 흐르게 · 모두 보기 · 안 보기, 쓰면 바로 올라오고 신고와 차단이 그 줄에 있다', opts(120000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), key = await pocketSave(dev.p, POCKET_MOMENTS(3)), shareId = 'sharepocket1100000001'; await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const other = await phone(browser, server, [390, 844], 'subject-b'), q = other.p; await pocketOpen(other, shareId); await pocketPlay(q);
  await q.locator('#pkBar [data-k=talk]').click(); assert.deepEqual(await q.locator('#pkPop button').evaluateAll((l) => l.map((e) => e.dataset.k)), ['flow', 'all', 'off']); await clean51(other, '댓글 고르기', '#pkPop'); await q.locator('#pkPop [data-k=all]').click();
  assert.equal(await q.locator('#pkNote').isVisible(), false, '남의 트리에는 속마음 칸이 없다'); await q.locator('#sayText').fill('여기 진짜 좋다'); await q.locator('#say .yes').click(); await q.locator('#sidePanel .talks', { hasText: '여기 진짜 좋다' }).waitFor(); await one(q, '댓글 화면');
  await q.locator('#pkShut').click(); await settled(q); await q.locator('#pkFeed .pcSay', { hasText: '여기 진짜 좋다' }).waitFor(); await one(q, '흐르는 댓글');
  await q.locator('#pkBar [data-k=talk]').click(); await q.locator('#pkPop [data-k=off]').click(); await until(q, () => document.getElementById('pkFeed').hidden);
  const { p } = dev; await pocketOpen(dev, key); await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=all]').click(); const row = p.locator('#sidePanel .talks li', { hasText: '여기 진짜 좋다' }); await row.waitFor(); await row.locator('.sfDots').click(); const said = await p.evaluate(() => document.body.innerText); assert.ok(/신고/.test(said) && /차단/.test(said), '받은 댓글을 신고하고 차단할 수 있다');
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('11판 눕힌 휴대폰: 왼쪽 영상 · 오른쪽 모양, 세로 영상도 200×200 이상(844×390 · 667×375 · 740×360)', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [w, h] of [[844, 390], [740, 360], [667, 375]]) {
    const dev = await phone(browser, server, [w, h]), { p } = dev;
    for (const tall of [false, true]) {
      const say = w + 'x' + h + (tall ? ' 세로' : ' 가로'); await dev.go('/v51/tree?t=' + await pocketSave(p, POCKET_MOMENTS(8, { tall, k: tall ? 'lt' : 'lf' }))); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treePage').classList.contains('pkLie'));
      await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => TreePage.playing); await one(p, say); const r = await rects(p, ['#seeStage', '#seeTree', '#treeShape', '#pkTabs', '#treeTop']);
      if (w === 844) { near(r['#seeStage'], [14, 48, 418, 240], 2, say + ' 영상'); near(r['#seeTree'], [444, 48, 387, 334], 2, say + ' 모양 칸'); near(r['#treeShape'], [450, 94, 375, 282], 3, say + ' 모양'); }
      assert.ok(r['#seeStage'][0] + r['#seeStage'][2] <= r['#seeTree'][0], say + ': 나란히'); for (const q of ['#treeTop', '#see', '#seeTop']) await clean51(dev, say + ' ' + q, q);
      assert.equal(await markFilm(p), 1); await p.locator('#pkTabs [data-k=memo]').click(); await p.locator('#pkNote').waitFor(); await one(p, say + ' 속마음'); assert.deepEqual(await sameFilm(p), KEPT, say + ': 탭을 바꿔도 이어진다');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('11판 휴대폰: 큰 지도의 느낌 줄은 넓은 화면과 한 벌이다', opts(90000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev; await pocketOpen(dev, await pocketSave(p, POCKET_MOMENTS(8)));
  await p.locator('#treeShape').locator('.core').click(); await p.locator('#mapAll').waitFor(); assert.equal(await p.locator('#mapAll .feelBar').count(), 1); assert.deepEqual([await p.locator('#mapAll .mapFeels').count(), await p.locator('#mapAll .feelBar .ordGo').isVisible()], [0, true]);
  assert.match((await p.locator('#mapAll .feelBar').innerText()).replace(/\s+/g, ' '), /모두 8 설렘 2 웃음 2/); await clean51(dev, '큰 지도', '#mapAll .mapFoot'); assert.deepEqual(dev.errors, []);
});

test('11판 휴대폰: 여섯 언어에서 아래 줄과 머리줄의 글이 잘리지 않는다(320 · 360)', opts(180000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server, [360, 640]), { p } = dev, key = await pocketSave(p, POCKET_MOMENTS(40, { k: 'lang' }));
  for (const lang of LANGS5) for (const w of [360, 320]) {
    await p.setViewportSize({ width: w, height: 640 }); await dev.go('/v51/tree?t=' + key + '&lang=' + lang); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length);
    const cut = () => p.evaluate(() => [...document.querySelectorAll('#pkBar b,#pkFilm b,#pkTake,#treeSend,.pcBack,.pcFeel')].filter((e) => e.getClientRects().length && (() => { const g = document.createRange(); g.selectNodeContents(e); const a = g.getBoundingClientRect(), b = e.getBoundingClientRect(); return a.width > 0 && (a.left < b.left - 1 || a.right > b.right + 1) || b.right > innerWidth; })()).map((e) => (e.parentElement.dataset.k || e.className || e.id) + ':' + e.textContent)); assert.deepEqual(await cut(), [], lang + ' ' + w);
    await pocketPlay(p); assert.deepEqual(await cut(), [], lang + ' ' + w + ' 이야기'); if (lang !== 'ko') assert.equal(await p.evaluate(() => /[가-힣]/.test([...document.querySelectorAll('#pkBar,#pkFilm,.pcBack')].map((e) => e.innerText).join(''))), false, lang + ': 한글이 남지 않는다');
  }
  assert.deepEqual(dev.errors, []);
});
