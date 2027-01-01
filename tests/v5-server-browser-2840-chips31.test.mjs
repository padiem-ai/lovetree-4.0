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
const pressChip = (p, k) => p.locator('#mmChips [data-k="' + k + '"]').click({ timeout: 20000 });

test('#3376 칩을 눌러도 칩 줄이 제자리에 있다: 1366·390 에서 300px 내린 자리와 맨 위', SKIP(150000), async (t) => {
  const server = await startV5Server({ root: SITE, realFeed: true }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await up(dev, '/v51/moments');
    await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mmCell').length > 0, null, { timeout: 20000 });
    const chips = await p.locator('#mmChips button[data-k]').evaluateAll((l) => l.map((b) => b.dataset.k));
    const pick = chips.filter((k) => k !== 'channel').slice(1, 4);
    // 목록을 300px 쯤 내린 뒤 칩 셋을 차례로 누른다
    const moved = await p.evaluate(() => { const e = document.getElementById('moments'); e.scrollTop = 300; return e.scrollTop; });
    await p.waitForTimeout(200);
    assert.ok(moved > 40, width + ' 목록을 내렸다: ' + moved);
    for (const k of pick) {
      const before = await topOf(p);
      await pressChip(p, k); await p.waitForTimeout(600);
      const after = await topOf(p);
      const room = await p.evaluate(() => { const e = document.getElementById('moments'); return e.scrollTop; });
      assert.ok(Math.abs(after - before) <= 2 || room < moved - 2, width + ' ' + k + ' 칩: 누르기 전 ' + before + ' → 600ms 뒤 ' + after + ' (내릴 수 있는 만큼 ' + room + ')');
    }
    // 맨 위에 있을 때 누르면 맨 위 그대로
    await p.evaluate(() => { document.getElementById('moments').scrollTop = 0; });
    await p.waitForTimeout(200);
    const top0 = await topOf(p);
    await pressChip(p, pick[0]); await p.waitForTimeout(600);
    assert.ok(Math.abs((await topOf(p)) - top0) <= 2, width + ' 맨 위에서 누르면 맨 위 그대로');
    assert.equal(await p.evaluate(() => document.getElementById('moments').scrollTop), 0, width + ' 맨 위 그대로');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
