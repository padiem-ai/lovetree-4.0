// 러브트리 5.1 휴대폰 트리 화면 — 디자인 11판(#3213)
// 한 화면에 하나만: 트리가 화면 가득이고, 순간을 누르면 그리로 다가가 영상 카드가 핀다. 아래는 순서 줄과 단추 한 줄뿐이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { serverTrees } from './helpers/v5-server-2840.mjs';
import { clean51 } from './helpers/v5-server-2840-tree.mjs';
import { POCKET_MOMENTS, until, pocketSave, pocketOpen, pocketPlay, settled, rects, films, markFilm, sameFilm, KEPT, opts, start, phone, bar, near, one } from './helpers/v51-pocket.mjs';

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
    await p.locator('#pkBar [data-k=talk]').click(); await p.locator('#pkPop [data-k=open]').click(); await until(p, () => !!document.querySelector('#pkShut')?.getClientRects().length); await one(p, motion + ' 쓰기'); assert.deepEqual(await sameFilm(p), KEPT, motion + ': 쓰기');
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
