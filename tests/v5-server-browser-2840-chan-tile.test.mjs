// 담기 창의 [채널 통째로]: 어느 화면에서 눌러도 [순간]의 [내 채널] 칸이 열리고 주소 칸에 바로 붙일 수 있다(디자인 12판, #3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
Down.show = true;

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 채널 통째로 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 채널 통째로 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

for (const width of [1366, 390]) test('채널 통째로 ' + width + ': [순간]을 처음 여는 때에도 [내 채널] 칸이 열린다', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const from of ['/v51/', '/v51/space']) {
    const { p, ctx, go, errors } = await device(browser, server.origin, { width });
    await go(from);
    await p.waitForFunction(() => !!Store.nick, null, { timeout: 20000 });
    await p.evaluate(() => Composer.open());
    await p.waitForFunction(() => !!document.getElementById('chanGo')?.onclick, null, { timeout: 20000 });
    await p.locator('#chanGo').click();
    await p.waitForFunction(() => document.activeElement?.closest('#fvBox .fvAdd'), null, { timeout: 20000 });
    assert.equal(await p.locator('#mmChips [data-k=channel]').getAttribute('aria-pressed'), 'true', from + ': [내 채널]이 골라져 있다');
    assert.equal(await p.evaluate(() => location.pathname), '/v51/moments');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
