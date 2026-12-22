// #2840 (2 연결) 러브트리 5.1 화면 시험 — 이야기.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 이야기 화면이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
// 아직 전용 주소가 없어 5.1 첫 화면이 열리는지로 확인한다.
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

test('#3063 5.1 이야기: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    await dev.go('/v51/');
    await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('flow').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(250);
    const got = await dev.p.evaluate(() => ({ first: !document.getElementById('flow').hidden && !document.getElementById('myhome').hidden, door: document.getElementById('door').hidden }));
    assert.deepEqual(got, { first: true, door: true }, width + ': 5.1 이야기 자리(아직 전용 화면이 없어 5.1 첫 화면)가 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 이야기 콘솔 오류 0');
    await dev.ctx.close();
  }
});
