import test from 'node:test';
import assert from 'node:assert/strict';
import { opts } from './helpers/v51-vip.mjs';
import { fresh, launchBrowser } from './helpers/v51-learn-walk.mjs';
import { listData } from './helpers/v51-lists.mjs';

test('내 트리 보기 안내: 댓글 방법 칸이 닫히면 같은 걸음을 다시 짚는다', opts(150000), async (t) => {
  const browser = await launchBrowser(); t.after(() => browser.close());
  const lists = listData({ trees: 20 }).map(t => ({ ...t, moments: t.moments.map((m, i) => ({ ...m, shape: ['하트', '별', '뭉클', '멋짐', '귀여움'][i % 5] })) }));
  const a = await fresh({}, browser, { width: 390, height: 844, lists }); t.after(a.close);
  const { p } = a;
  await p.evaluate(async () => { if (!globalThis.Learn51) await import('/v51/learn/learn.js'); Learn51.start('tree', 0, true); });
  const goal = await p.evaluate(() => Learn51.rows.findIndex(s => s.say.startsWith('댓글 보는 방법이에요')));
  for (;;) {
    const at = await p.evaluate(() => Learn51.at);
    assert.ok(at <= goal, '댓글 보는 방법을 건너뛰지 않음');
    await p.waitForFunction(at => Learn51.at > at || (Learn51.at === at && !document.querySelector('#learn .lnSpot')?.classList.contains('out') && document.querySelector('#learn .lnSay b')?.textContent === Learn51.rows[at].say), at, { timeout: 12000 });
    if (await p.evaluate(() => Learn51.at) !== at) continue;
    if (at === goal) break;
    await p.locator('#learn .lnBar button[aria-label="다음"]').evaluate(b => b.click());
    await p.waitForFunction(at => Learn51.at !== at, at, { timeout: 12000 });
  }
  assert.ok(await p.locator('.twMenu').isVisible());
  // 사용자가 댓글 단추를 한 번 더 누르면서 작은 창을 닫은 상황.
  await p.locator('#pkBar [data-k=talk]').evaluate(b => b.click());
  await p.waitForFunction(i => Learn51.at === i && [...document.querySelectorAll('.twMenu')].some(n => n.getClientRects().length) && !document.querySelector('#learn .lnSpot')?.classList.contains('out'), goal, { timeout: 5000 });
  assert.deepEqual(a.errors, []);
});
