// 안내가 짚던 창이 화면 갱신으로 닫혀도 같은 걸음을 다시 짚는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts } from './helpers/v51-vip.mjs';
import { fresh, launchBrowser } from './helpers/v51-learn-walk.mjs';

test('내 트리 가꾸기: 화면 회전 뒤 메뉴와 속마음의 연필을 다시 찾는다', opts(150000), async (t) => {
  const browser = await launchBrowser(); t.after(() => browser.close());
  const a = await fresh({}, browser, { width: 390, height: 844 }); t.after(a.close);
  const { p, origin } = a;
  await p.goto(origin + '/v51/', { waitUntil: 'load' });
  await p.evaluate(async () => { if (!globalThis.Learn51) await import('/v51/learn/learn.js'); Learn51.start('care', 0, true); });
  const target = await p.evaluate(() => Learn51.rows.findIndex(s => s.say.startsWith('영상 하나만 지우거나')));
  const next = () => p.locator('#learn .lnBar button[aria-label="다음"]').evaluate(b => b.click());
  const ready = (i) => p.waitForFunction(i => {
    const sh = document.querySelector('#learn .lnSpot');
    return Learn51.at === i && sh && !sh.classList.contains('out') && document.querySelector('#learn .lnSay b')?.textContent === Learn51.rows[i].say;
  }, i, { timeout: 12000 });
  for (let i = 0; i <= target;) {
    const at = await p.evaluate(() => Learn51.at);
    if (at > target) assert.fail('지우기 안내를 건너뜀');
    if (at < 0) { await ready(0); continue; }
    // 휴대폰에서 없는 것으로 정한 걸음은 자동으로 다음 번호로 간다.
    await p.waitForFunction(at => Learn51.at > at || (Learn51.at === at && !document.querySelector('#learn .lnSpot')?.classList.contains('out') && document.querySelector('#learn .lnSay b')?.textContent === Learn51.rows[at].say), at, { timeout: 12000 });
    if (await p.evaluate(() => Learn51.at) !== at) continue;
    if (at === target) break;
    await next(); await p.waitForFunction(at => Learn51.at !== at, at, { timeout: 12000 }); i = at + 1;
  }
  await ready(target);
  await p.setViewportSize({ width: 391, height: 844 });
  await p.evaluate(() => dispatchEvent(new Event('resize')));
  // 똑같은 위치가 아니라 새로 열린 메뉴 안의 실제 삭제 단추를 확인한다. 누르지는 않는다.
  await p.waitForFunction(i => Learn51.at === i && [...document.querySelectorAll('#tdMenu button')].some(b => /지우기/.test(b.textContent) && b.getClientRects().length) && !document.querySelector('#learn .lnSpot')?.classList.contains('out'), target, { timeout: 5000 });
  await next();
  const edit = await p.evaluate(() => Learn51.rows.findIndex(s => s.say.startsWith('연필은 고치기')));
  for (;;) {
    const at = await p.evaluate(() => Learn51.at);
    if (at > edit) assert.fail('속마음 연필 안내를 건너뜀');
    await ready(at);
    if (at === edit) break;
    await next(); await p.waitForFunction(at => Learn51.at !== at, at, { timeout: 12000 });
  }
  // 실제 속마음 펼침 칸을 닫았을 때 다시 열어야 한다.
  await p.locator('#pkMemo button[aria-label="닫기"]').evaluate(b => b.click());
  await p.waitForFunction(i => Learn51.at === i && [...document.querySelectorAll('#pkMemo button')].some(b => b.ariaLabel === '속마음 고치기' && b.getClientRects().length) && !document.querySelector('#learn .lnSpot')?.classList.contains('out'), edit, { timeout: 5000 });
  // [다음]을 누른 뒤 손가락이 움직이는 사이에도 창이 다시 닫힐 수 있다. 한 번 누른 동작으로 이어진다.
  await p.evaluate(() => { document.querySelector('#learn .lnBar button[aria-label="다음"]').click(); document.querySelector('#pkMemo button[aria-label="닫기"]').click(); });
  await ready(edit + 1);
  assert.ok(await p.locator('#pkShut').isVisible());
  assert.deepEqual(a.errors, []);
});
