// #2840 (2 연결) 러브트리 5.1 화면 시험 — 목록(순간 카드 목록).
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 목록 화면이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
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

test('#3063 5.1 목록: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    await dev.go('/v51/moments');
    await dev.p.waitForFunction(() => typeof Moments === 'object' && document.documentElement.classList.contains('up') && !document.getElementById('moments').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(250);
    const got = await dev.p.evaluate(() => ({ shown: !document.getElementById('moments').hidden, home: !document.getElementById('myhome').hidden, bar: !!document.getElementById('mmChips') }));
    assert.deepEqual(got, { shown: true, home: true, bar: true }, width + ': 5.1 목록이 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 목록 콘솔 오류 0');
    await dev.ctx.close();
  }
});
