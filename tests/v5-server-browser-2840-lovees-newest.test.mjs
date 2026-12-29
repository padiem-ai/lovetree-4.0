// #3376 디자인 답 33: 러비 목록의 [새로] 차례 — 처음 트리를 공개한 때 순.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';
test('#3376 러비 목록 [새로]: 이름이 늘 [새로]이고, [인기]와 [새로]를 오가도 그대로이며, 서버에 sort=newest 를 묻는다(11판처럼 나라 거르는 줄은 없다)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mockLists(dev.ctx, listData({ trees: 20 }));
  const asked = [], regions = [];
  const newest = ['lovee_08', 'lovee_07', 'tester_b', 'lovee_06', 'lovee_05', 'lovee_09', 'lovee_10'];
  const latest = ['tester_b', 'lovee_05', 'lovee_06', 'lovee_07', 'lovee_08', 'lovee_09', 'lovee_10'];
  await dev.ctx.route(/\/api\/community\/people\?/, (r) => {
    const q = new URL(r.request().url()).searchParams, sort = q.get('sort') || 'latest';
    asked.push(sort); if (q.get('region')) regions.push(q.get('region'));
    const names = sort === 'newest' ? newest : latest;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: names.map((h) => ({ owner: { handle: h }, card: { shareId: 'x' + h, owner: { handle: h } } })), nextCursor: null, counts: { people: names.length } }) });
  });
  await dev.go('/v51/lovees'); await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
  // 누르기 전부터 이름이 [새로]다. 정렬 이름과 차례는 11판 그대로다
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기', '새로', '팔로우 중']);
  assert.equal(asked.includes('newest'), false, '인기 차례에서는 서버의 newest 차례를 묻지 않는다: ' + asked.join(','));
  // 11판 러비 목록에는 나라로 거르는 줄이 없다(browse.js lovees(): Sift.bar 에 drops 없음)
  assert.equal(await p.locator('#lvLand').count(), 0, '나라 단추 없음');
  assert.equal(await p.locator('#loveesPage .siftLow').isHidden(), true, '거르는 줄 없음');
  await p.locator('#lvSort [data-k="new"]').click();
  await p.waitForFunction(() => document.querySelector('#lvBody .lvOne .lvName')?.textContent === 'lovee_08', null, { timeout: 10000 });      // 서버의 답이 와서 차례가 바뀔 때까지 기다린다
  assert.deepEqual(await p.locator('#loveesPage .siftSay').textContent(), '최근에 첫 트리를 심은 순서. 러비는 러브트리를 쓰는 사람이에요');
  assert.equal((await p.locator('#lvBody .lvOne .lvName').allTextContents())[0], 'lovee_08', '서버가 준 새 차례를 그대로 쓴다');
  assert.ok(asked.includes('newest'), '서버에 sort=newest 를 묻는다: ' + asked.join(','));
  assert.deepEqual(regions, [], '러비 목록은 나라로 거르지 않는다(11판 browse.js lovees()): ' + regions.join(','));
  // [인기]와 [새로]를 오가도 이름이 그대로다
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기', '새로', '팔로우 중'], '새로를 누른 뒤에도 그대로');
  await p.locator('#lvSort [data-k="followers"]').click(); await p.waitForTimeout(400);
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기', '새로', '팔로우 중'], '인기를 누른 뒤에도 [새로]');
  await p.locator('#lvSort [data-k="new"]').click();
  await p.waitForFunction(() => document.querySelector('#lvBody .lvOne .lvName')?.textContent === 'lovee_08', null, { timeout: 10000 });
  assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기', '새로', '팔로우 중'], '다시 [새로]를 눌러도 그대로');
  assert.deepEqual(await p.locator('#loveesPage .siftSay').textContent(), '최근에 첫 트리를 심은 순서. 러비는 러브트리를 쓰는 사람이에요');
  assert.deepEqual(dev.errors, []);
});
