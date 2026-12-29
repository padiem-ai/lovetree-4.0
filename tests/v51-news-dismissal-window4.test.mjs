import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
const ready = p => p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'));

test('#3376 알림: ✕·Esc·바깥 누르기로 닫고 종에 초점을 돌린다', OPT, async t => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await dev.go('/v51/'); await ready(p); await p.locator('#homeTop #bell').waitFor();
  const bell = p.locator('#homeTop #bell'), pop = p.locator('#bellPop');
  for (const close of ['x', 'escape', 'outside']) {
    await bell.click(); await p.waitForFunction(() => !document.getElementById('bellPop').hidden);
    if (close === 'x') await pop.locator('.bellX').click();
    else if (close === 'escape') await p.keyboard.press('Escape');
    else await p.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })));
    await p.waitForFunction(() => document.getElementById('bellPop').hidden);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'bell', close + ': 종으로 초점 복귀');
  }
  assert.deepEqual(dev.errors, []);
});
