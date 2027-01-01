// #3376 13판: 순간 화면의 칩을 큰 갈래(전체 · 사람 · 작품 · 음악 · 취미)로 묶는다. 한국어 화면에만 나온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const up = async (dev, path = '/v51/moments') => {
  await dev.go(path);
  await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && document.querySelectorAll('#mmGrid .mmCell').length > 0, null, { timeout: 30000 });
};
const kin = (p, g) => p.locator('#mmChips .kin9 [data-g="' + g + '"]').click({ timeout: 20000 });
const chip = (p, k) => p.locator('#mmChips .chips11 [data-k="' + k + '"]').click({ timeout: 20000 });
const bar = (p) => p.evaluate(() => {
  const all = (q) => [...document.querySelectorAll('#mmChips ' + q)], on = (b) => b.getAttribute('aria-pressed') === 'true';
  return {
    kin: all('.kin9 button').map((b) => b.textContent), kinOn: all('.kin9 button').filter(on).map((b) => b.dataset.g),
    row: all('.chips11 button').map((b) => b.dataset.k), names: all('.chips11 button').map((b) => b.textContent), on: all('.chips11 button').filter(on).map((b) => b.dataset.k),
    top: Math.round(document.getElementById('mmChips').getBoundingClientRect().top), tall: Math.round(document.getElementById('mmChips').getBoundingClientRect().height),
  };
});
const cells = (p) => p.evaluate(() => [...document.querySelectorAll('#mmGrid .mmCell > :first-child')].map((b) => b.dataset.k));

test('#3376 큰 갈래: 누르면 아래 줄이 그 갈래 칩으로 바뀌고, 빨리 오가도 앞 칩의 영상이 섞이지 않으며, 줄은 제자리다', SKIP(240000), async (t) => {
  const server = await startV5Server({ root: SITE, realFeed: true }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await up(dev);
    const first = await bar(p);
    assert.equal(first.kin[0], '전체', width + ' 첫 갈래');
    assert.ok(first.kin.includes('사람') && first.kin.includes('취미') && first.kin.length >= 4, width + ' 갈래: ' + first.kin);
    assert.deepEqual(first.kinOn, [''], width + ' 처음에는 전체');
    assert.ok(first.row.includes('new') && !first.row.some((k) => /^(f|p|g):/.test(k)), width + ' 전체 줄: ' + first.row);
    const seen = {};
    for (const g of await p.locator('#mmChips .kin9 button').evaluateAll((l) => l.map((b) => b.dataset.g).filter(Boolean))) {
      await kin(p, g);
      const now = await bar(p);
      assert.deepEqual(now.kinOn, [g], width + ' ' + g + ' 갈래가 켜진다');
      assert.deepEqual(now.on, [now.row[0]], width + ' ' + g + ' 첫 칩이 골라진다');
      assert.equal(now.top, first.top, width + ' ' + g + ' 줄 위 자리');
      assert.equal(now.tall, first.tall, width + ' ' + g + ' 줄 높이');
      assert.ok((await cells(p)).length > 0, width + ' ' + g + ' 영상이 있다');
      // 이번에 만들지 않은 칩(드라마 · 영화 · AI 드라마 · 가수 무대 · 노래 순위 · 여러 가수)은 보이지 않는다
      assert.ok(!now.row.some((k) => /^(ai9|tv9|film9|stage9|song9|many9)$/.test(k)), width + ' 안 되는 칩 없음: ' + now.row);
      seen[g] = now;
    }
    assert.equal(seen.who.row[0], 'g:who'); assert.equal(seen.fun.row[0], 'g:fun');
    assert.ok(seen.fun.row.length > 1, width + ' 취미 칩');
    // 한 갈래 안에서 칩을 바꾸면 그 칩만 켜진다
    await kin(p, 'fun');
    const pickOne = seen.fun.row[1];
    await chip(p, pickOne);
    assert.deepEqual((await bar(p)).on, [pickOne]);
    const alone = await cells(p);
    // 여러 갈래를 쉬지 않고 오간 뒤 같은 칩을 골라도 같은 목록이다
    await kin(p, 'who'); await kin(p, ''); await chip(p, 'new'); await kin(p, 'fun'); await chip(p, pickOne);
    await p.waitForTimeout(700);
    assert.deepEqual(await cells(p), alone, width + ' 앞 칩의 영상이 섞이지 않는다');
    // 갈래 단추와 쇼츠 단추: 누름 칸 44px, 잘리거나 겹치지 않는다
    const box = await p.evaluate(() => [...document.querySelectorAll('#mmChips .kin9 button, #mmChips .short9')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, l: r.left, r: r.right, w: r.width, h: r.height, cut: b.scrollWidth > b.clientWidth + 1 }; }));
    assert.equal(box.at(-1).t, '쇼츠');
    for (const [i, b] of box.entries()) {
      assert.ok(b.w >= 44 && b.h >= 44 && !b.cut && b.l >= 0 && b.r <= width + 0.5, width + ' ' + JSON.stringify(b));
      if (i) assert.ok(b.l >= box[i - 1].r, width + ' 겹침 없음 ' + b.t);
    }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, width + ' 가로 넘침 0');
    // [쇼츠]와 넘겨 보기의 제목에 고른 칩 이름이 나온다
    await kin(p, 'who');
    await p.evaluate(() => { const go = LT.go; LT.go = (to, opt) => { window.__range = opt?.range; return go(to, opt); }; });
    await p.locator('#mmChips .short9').click();
    await p.waitForFunction(() => location.pathname === '/v51/reel', null, { timeout: 20000 });
    assert.equal(await p.evaluate(() => window.__range.label), '쇼츠 · 사람', width + ' 갈래 모두의 이름');
    // [이전]으로 돌아오면 고른 갈래와 칩, 보던 자리가 그대로다
    await p.goBack();
    await p.waitForFunction(() => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden, null, { timeout: 20000 });
    await kin(p, 'fun'); await chip(p, pickOne); await p.waitForTimeout(600);
    const at = await p.evaluate(() => { const e = document.getElementById('moments'); e.scrollTop = 200; return e.scrollTop; });
    await p.locator('#mmGrid .mmCell > :first-child').nth(3).evaluate((b) => b.click());
    await p.waitForFunction(() => location.pathname === '/v51/reel', null, { timeout: 20000 });
    await p.goBack();
    await p.waitForFunction(() => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden, null, { timeout: 20000 });
    await p.waitForTimeout(600);
    const back = await bar(p);
    assert.deepEqual([back.kinOn, back.on], [['fun'], [pickOne]], width + ' 돌아와도 그대로');
    assert.ok(Math.abs(await p.evaluate(() => document.getElementById('moments').scrollTop) - at) <= 2, width + ' 보던 자리');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376 큰 갈래는 글쇠로도 고를 수 있고, 한국어가 아닌 화면은 칩 한 줄 그대로다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE, realFeed: true }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await up(dev);
  await p.locator('#mmChips .kin9 [data-g=""]').focus();
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter');
  assert.deepEqual((await bar(p)).kinOn, ['who']);
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.g), 'who');
  const row = (await bar(p)).row;
  await p.locator('#mmChips .chips11 [data-k="g:who"]').focus();
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter');
  assert.deepEqual((await bar(p)).on, [row[1]]);
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
  const en = await device(browser, server.origin, { width: 390 });
  await en.ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'en'); } catch {} });
  await en.go('/v51/moments?lang=en');
  await en.p.locator('#mmChips .chips11 button').nth(1).waitFor({ timeout: 30000 });
  assert.equal(await en.p.locator('#mmChips .kin9, #mmChips .short9').count(), 0);
  assert.ok(await en.p.locator('#mmChips .chips11 button').count() > 1);
  assert.deepEqual(en.errors, []);
  await en.ctx.close();
});
