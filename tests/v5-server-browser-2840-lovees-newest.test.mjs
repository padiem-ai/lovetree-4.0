// #3376 디자인 답 33: 러비 목록의 [새로] 차례 — 처음 트리를 공개한 때 순. 옛 서버면 [최근에 움직인]으로 남는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
test('#3376 러비 목록 [새로]: 새 차례를 아는 서버면 이름이 [새로]가 되고 그 차례로 서며, 옛 서버면 [최근에 움직인]으로 남는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mockLists(dev.ctx, listData({ trees: 20 }));
  let oldServer = false;
  const newest = ['lovee_08', 'lovee_07', 'tester_b', 'lovee_06', 'lovee_05', 'lovee_09', 'lovee_10'];
  const latest = ['tester_b', 'lovee_05', 'lovee_06', 'lovee_07', 'lovee_08', 'lovee_09', 'lovee_10'];
  await dev.ctx.route(/\/api\/community\/people\?/, (r) => {
    const q = new URL(r.request().url()).searchParams, sort = q.get('sort') || 'latest';
    const names = sort === 'newest' ? newest : latest;
    return r.fulfill({ status: 200, contentType: 'application/json', headers: sort === 'newest' && !oldServer ? { 'x-lt-people-sort': 'newest' } : {}, body: JSON.stringify({ items: names.map((h) => ({ owner: { handle: h }, card: { shareId: 'x' + h, owner: { handle: h } } })), nextCursor: null, counts: { people: names.length } }) });
  });
  await dev.go('/v51/lovees'); await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기 순위', '최근에 움직인', '팔로우 중']);
  await p.locator('#lvSort [data-k="new"]').click();
  await p.waitForFunction(() => [...document.querySelectorAll('#lvSort button')].some((b) => b.textContent === '새로'), null, { timeout: 10000 });
  assert.deepEqual(await p.locator('#loveesPage .siftSay').textContent(), '처음 트리를 공개한 러비부터. 러비는 러브트리를 쓰는 사람이에요');
  const names = await p.locator('#lvBody .lvOne .lvName').allTextContents();
  assert.equal(names[0], 'lovee_08', '서버가 준 새 차례를 그대로 쓴다');
  assert.equal(names[1], 'lovee_07');
  oldServer = true;
  await dev.go('/v51/lovees'); await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
  await p.locator('#lvSort [data-k="new"]').click();
  await p.waitForTimeout(600);
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기 순위', '최근에 움직인', '팔로우 중'], '옛 서버면 이름이 바뀌지 않는다');
  assert.deepEqual(await p.locator('#loveesPage .siftSay').textContent(), '최근에 움직인 러비부터. 러비는 러브트리를 쓰는 사람이에요');
  assert.deepEqual(dev.errors, []);
});
