// #3376 12판 고침: 순간 목록에서 칩을 눌러도 칩 줄이 손 아래 그대로 있어야 한다.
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
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!document.getElementById('mmGrid'), null, { timeout: 20000 }); };
const topOf = (p) => p.evaluate(() => Math.round(document.getElementById('mmChips').getBoundingClientRect().top * 10) / 10);
// 칩 줄이 화면 위에서 12px 아래에 오도록 목록을 내린다
const park = (p, by) => p.evaluate((by) => { const e = document.getElementById('moments'); e.scrollTop = by; return e.scrollTop; }, by);
const chipsIn = (p) => p.evaluate(() => { const b = document.getElementById('mmChips').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
const pressChip = (p, k) => p.locator('#mmChips [data-k="' + k + '"]').click({ timeout: 20000 });

test('#3376 칩을 눌러도 칩 줄이 손 아래 그대로 있다 — 결과가 많은 칩, 적은 칩, 손으로 민 경우, 맨 위', SKIP(180000), async (t) => {
  const server = await startV5Server({ root: SITE, realFeed: true }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    // 화면의 키를 낮춰 목록이 화면보다 길게 한다
    await p.setViewportSize({ width, height: 480 });
    await p.waitForFunction(() => innerHeight === 480, null, { timeout: 8000 });
    await up(dev, '/v51/moments');
    await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mmCell').length > 0, null, { timeout: 20000 });
    // 한국어 화면은 큰 갈래로 묶여 있다. 칩이 가장 많은 [취미] 줄에서 잰다
    await p.locator('#mmChips [data-g=fun]').click({ timeout: 20000 }); await p.waitForTimeout(600);
    const all = await p.locator('#mmChips .chips11 button[data-k]').evaluateAll((l) => l.map((b) => b.dataset.k));
    // 긴 칩: 누른 뒤 되돌릴 자리(room)가 park()으로 내린 값보다 20 이상 큰 칩
    const roomOf = () => p.evaluate(() => { const e = document.getElementById('moments'); return e.scrollHeight - e.clientHeight; });
    const big = [], rooms = [];
    const BY = width === 390 ? 8 : 24;
    for (const k of all.filter((k) => k !== 'g:fun')) {
      await p.evaluate(() => { document.getElementById('moments').scrollTop = 0; });
      await pressChip(p, k); await p.waitForTimeout(600);
      const room = await roomOf(), scrolled = await p.evaluate(() => document.getElementById('moments').scrollTop);
      rooms.push([k, room, scrolled]);
      if (room >= BY + 20) big.push(k);
    }
    assert.ok(big.length >= 2, width + ' 긴 칩이 둘 이상: ' + JSON.stringify(rooms));
    const long = big.slice(0, 3);
    await pressChip(p, 'g:fun'); await p.waitForTimeout(400);      // 칩 훑기를 끝내고 [모두]로 되돌린다
    for (const k of long) {
      const moved = await park(p, BY); await p.waitForTimeout(150);
      assert.equal(moved, BY, width + ' 목록을 정한 만큼 내렸다: ' + moved);
      assert.equal(await chipsIn(p), true, width + ' 누르기 전 칩 줄이 화면 안에 다 들어온다');
      const inside = await p.evaluate((k) => { const b = document.querySelector('#mmChips [data-k="' + k + '"]'), e = document.getElementById('moments'); const q = b.getBoundingClientRect(); return q.top >= e.getBoundingClientRect().top && q.bottom <= innerHeight; }, k);
      assert.equal(inside, true, width + ' 누를 칩이 화면 안에 있다: ' + k);
      const before = await topOf(p);
      await pressChip(p, k);
      const soon = await topOf(p);
      await p.waitForTimeout(600);
      const after = await topOf(p);
      assert.ok(Math.abs(soon - before) <= 2, width + ' ' + k + ': 바로 뒤 ' + before + ' → ' + soon + ' (내린 값 ' + BY + ')');
      assert.ok(Math.abs(after - before) <= 2, width + ' ' + k + ': 600ms 뒤 ' + before + ' → ' + after + ' (내린 값 ' + BY + ')');
    }
    // 결과가 적은 칩: 자리가 조금 움직여도 되지만 칩 줄이 화면 안에 보이고 오류가 없다
    const small = all.find((k) => k !== 'g:fun' && !long.includes(k));
    if (small) {
      await park(p, BY); await p.waitForTimeout(150);
      await pressChip(p, small); await p.waitForTimeout(600);
      assert.equal(await chipsIn(p), true, width + ' 결과가 적은 칩 ' + small + ': 칩 줄이 화면 안에 보인다');
      assert.deepEqual(dev.errors, []);
    }
    // 맨 위에서 누르면 맨 위 그대로
    await p.evaluate(() => { document.getElementById('moments').scrollTop = 0; });
    await p.waitForTimeout(200);
    const top0 = await topOf(p);
    await pressChip(p, long[0]); await p.waitForTimeout(600);
    assert.ok(Math.abs((await topOf(p)) - top0) <= 2, width + ' 맨 위에서 누르면 맨 위 그대로');
    assert.equal(await p.evaluate(() => document.getElementById('moments').scrollTop), 0, width + ' 맨 위 그대로');
    // 사람이 손으로 밀면 자리를 맞추지 않는다(1366 에서만)
    if (width === 1366) {
      await park(p, BY); await p.waitForTimeout(150);
      await pressChip(p, long[1]);
      await p.waitForTimeout(100);
      await p.mouse.wheel(0, 200);
      await p.waitForTimeout(600);
      const st = await p.evaluate(() => document.getElementById('moments').scrollTop);
      assert.ok(st > BY, '손으로 민 뒤에는 내린 값보다 더 내려가 있다: ' + st + ' (내린 값 ' + BY + ')');
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
