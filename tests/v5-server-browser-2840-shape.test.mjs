// #2840 (2 연결) 러브트리 5.1 화면 시험 — 트리 모양.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 트리 화면의 모양 칸이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, MOMENTS, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3063 5.1 트리 모양: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    const key = await dev.p.evaluate(async (ms) => (await account.save({ name: '모양 시험', skin: 'mind', moments: ms })).key, MOMENTS.slice(0, 2).map((m, i) => ({ ...m, momentKey: 'shape-moment-' + String(i + 1).padStart(5, '0'), note: '순간 ' + (i + 1), videoTitle: '영상 ' + (i + 1) })));
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !document.getElementById('treePage').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(300);
    const got = await dev.p.evaluate(() => {
      const page = document.getElementById('treePage'), shape = document.getElementById('treeShape'), r = shape.getBoundingClientRect();
      return { tree: page.classList.contains('held') || !page.hidden, shape: !shape.hidden, w: r.width, h: r.height };
    });
    assert.ok(got.tree && got.shape && got.w > 0 && got.h > 0, width + ': 5.1 트리 모양 칸이 열렸다 ' + JSON.stringify(got));
    assert.deepEqual(dev.errors, [], width + ': 트리 모양 콘솔 오류 0');
    await dev.ctx.close();
  }
});
