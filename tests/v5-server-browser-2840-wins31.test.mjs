// #3376 창 하나씩 11판과 맞추기 — ① 휴대폰에서 그림 크게 저장(11판 savepic.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';

const save = (p) => p.evaluate(async () => {
  const m = await import('/v51/savepic.js');
  return m.savePic(new Blob(['x'], { type: 'image/png' }), '그림_시험.png');
});

test('#3376 그림 저장: 안전한 주소의 휴대폰에서는 바로 내려받고, 집 안 주소(http)에서만 크게 띄운다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await dev.go('/v51/');
  // 안전한 주소(http://127.0.0.1 은 안전한 주소로 친다): 바로 내려받는다
  assert.equal(await p.evaluate(() => window.isSecureContext), true, '시험 주소는 안전한 주소');
  assert.equal(await save(p), 'saved', '안전한 주소에서는 크게 띄우지 않는다');
  assert.equal(await p.locator('dialog.savePic').count(), 0);
  // 집 안 폰 주소(http)처럼 안전하지 않은 주소: 그림을 크게 띄우고 길게 눌러 저장하게 한다
  await p.evaluate(() => { Object.defineProperty(window, 'isSecureContext', { configurable: true, get: () => false }); });
  const done = await save(p);
  assert.equal(done, 'shown', '안전하지 않은 주소에서는 크게 띄운다');
  const dlg = p.locator('dialog.savePic[open]');
  await dlg.waitFor({ timeout: 5000 });
  assert.equal(await dlg.locator('p').innerText(), '그림을 길게 눌러 저장하세요');
  assert.equal(await dlg.locator('img').getAttribute('alt'), '그림 시험');
  assert.equal(await dlg.locator('button').innerText(), '닫기');
  assert.ok(await dlg.locator('button').evaluate((e) => e.getBoundingClientRect().height >= 44), '닫기 누름 칸 44px 이상');
  await dlg.locator('button').click();
  await until(p, () => !document.querySelector('dialog.savePic'));
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});
