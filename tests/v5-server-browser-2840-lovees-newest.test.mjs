// #3376 디자인 답 33: 러비 목록의 [새로] 차례 — 처음 트리를 공개한 때 순.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';
test('#3376 러비 목록 [새로]: 이름이 늘 [새로]이고, 나라를 고른 채 [인기 순위]와 [새로]를 오가도 그대로이며, 서버에 sort=newest 를 묻는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mockLists(dev.ctx, listData({ trees: 20 }));
  const asked = [];
  const newest = ['lovee_08', 'lovee_07', 'tester_b', 'lovee_06', 'lovee_05', 'lovee_09', 'lovee_10'];
  const latest = ['tester_b', 'lovee_05', 'lovee_06', 'lovee_07', 'lovee_08', 'lovee_09', 'lovee_10'];
  await dev.ctx.route(/\/api\/community\/people\?/, (r) => {
    const q = new URL(r.request().url()).searchParams, sort = q.get('sort') || 'latest';
    asked.push(sort);
    const names = sort === 'newest' ? newest : latest;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: names.map((h) => ({ owner: { handle: h }, card: { shareId: 'x' + h, owner: { handle: h } } })), nextCursor: null, counts: { people: names.length } }) });
  });
  await dev.go('/v51/lovees'); await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
  // 누르기 전부터 이름이 [새로]다
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기 순위', '새로', '팔로우 중']);
  await p.locator('#lvSort [data-k="new"]').click();
  await p.waitForFunction(() => document.querySelectorAll('#lvBody .lvOne').length > 0 && [...document.querySelectorAll('#lvSort button')].some((b) => b.textContent === '새로'), null, { timeout: 10000 });
  assert.deepEqual(await p.locator('#loveesPage .siftSay').textContent(), '최근에 첫 트리를 공개한 러비부터. 러비는 러브트리를 쓰는 사람이에요');
  assert.equal((await p.locator('#lvBody .lvOne .lvName').allTextContents())[0], 'lovee_08', '서버가 준 새 차례를 그대로 쓴다');
  assert.ok(asked.includes('newest'), '서버에 sort=newest 를 묻는다: ' + asked.join(','));
  // 나라를 고른 채 [인기 순위]와 [새로]를 오가도 이름이 그대로다
  await p.locator('#lvLand').click(); await p.locator('.siftItem[data-k="KR"]').click();
  await p.waitForTimeout(400);
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기 순위', '새로', '팔로우 중'], '나라를 고른 뒤에도 [새로]');
  await p.locator('#lvSort [data-k="followers"]').click(); await p.waitForTimeout(400);
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기 순위', '새로', '팔로우 중'], '인기 순위를 누른 뒤에도 [새로]');
  await p.locator('#lvSort [data-k="new"]').click(); await p.waitForTimeout(400);
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기 순위', '새로', '팔로우 중'], '다시 [새로]를 눌러도 그대로');
  assert.deepEqual(await p.locator('#loveesPage .siftSay').textContent(), '최근에 첫 트리를 공개한 러비부터. 러비는 러브트리를 쓰는 사람이에요');
  assert.ok(asked.filter((x) => x === 'newest').length >= 2, 'newest 를 두 번 물었다: ' + asked.join(','));
  assert.deepEqual(dev.errors, []);
});
