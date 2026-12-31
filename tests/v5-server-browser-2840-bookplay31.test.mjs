import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

test('#3376 11판 놀이 결과: 휴대폰 결과 한 줄은 다시 하기 위에, 모양 바꾸기와 다음 놀이의 자리를 맞추고 심기는 남긴다', { skip: REQUIRE ? false : skip, timeout: 150000 }, async t => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, go } = await device(browser, server.origin, { width: 390 });
  await p.addInitScript(() => localStorage.setItem('lt72.how.tpl.yeo', '1'));
  await go('/v51/play');
  await p.waitForFunction(() => typeof Packs51 === 'object' && !!Store.nick);
  await p.evaluate(() => Packs51.start('yeo-bts'));
  const board = p.locator('#arcade #panel');
  await board.locator('.sc-film iframe').first().waitFor();
  for (let i = 0; i < 20 && !(await p.evaluate(() => /\/result$/.test(location.pathname))); i++) {
    const b = board.locator('.answers button:not(:disabled)').first();
    if (await b.count()) await b.click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(200);
  }
  await p.waitForFunction(() => /\/result$/.test(location.pathname) && !Arcade.on && !!document.querySelector('#packEnd .pkNext'));
  const read = () => p.evaluate(() => {
    const q = s => document.querySelector(s), rect = s => q(s).getBoundingClientRect(), cs = s => getComputedStyle(q(s));
    return { result: q('#treeOutcome').textContent, resultBottom: rect('#treeOutcome').bottom, againTop: rect('#treeAgain').top,
      resultSize: cs('#treeOutcome').fontSize, resultWeight: cs('#treeOutcome').fontWeight, shape: q('#seeShape').textContent.trim(),
      railOffset: Math.round(rect('#packEnd .pkNext').left - rect('#packEnd header').left), plant: q('#treePlant').getClientRects().length > 0,
      width: document.documentElement.scrollWidth - innerWidth };
  });
  for (const [width, height] of [[390, 844], [1366, 900], [390, 844]]) {
    await p.setViewportSize({ width, height });
    await settleRects(p, ['#treeOutcome', '#treeAgain', '#seeShape', '#packEnd', '#packEnd .pkNext'], { label: width + ' 결과' });
    const r = await read();
    assert.match(r.result, /번째 열매/);
    if (width === 390) {
      assert.ok(r.resultBottom <= r.againTop, '결과 문구가 다시 하기 위: ' + JSON.stringify(r));
      assert.equal(r.resultSize, '24px');
      assert.equal(r.resultWeight, '850');
    }
    assert.equal(r.shape, '모양 바꾸기');
    assert.equal(r.railOffset, -14);
    assert.equal(r.plant, true);
    assert.equal(r.width, 0);
  }
});
