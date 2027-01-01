// #3376 러비 목록: 카드의 숫자 줄에 좋아하는 사람 이름이 함께 나오고(11판), 서버가 받지 않는 러브트리 친구에게는 [팔로우] 단추를 두지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';

const SIZES = [1366, 390];

test('#3376 러비 목록 카드: 숫자 줄에 좋아하는 사람 이름이 함께 나오고, 러브트리 친구에게는 [팔로우]가 없다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of SIZES) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await dev.go('/v51/lovees');
    await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
    const cards = await p.evaluate(() => [...document.querySelectorAll('#lvBody .lvOne')].map((c) => ({ crew: !!c.querySelector('.crewOn'), nums: c.querySelector('p:last-of-type')?.innerText.trim() || '', tags: [...c.querySelectorAll('p button')].map((b) => b.innerText.trim()), follow: !!c.querySelector('.lvFollow'), strip: [...c.querySelectorAll('.lvStrip button')].map((b) => b.getAttribute('aria-label') || '') })));
    assert.ok(cards.length > 3, width + ': 카드가 있다');
    const withTags = cards.filter((c) => c.tags.length);
    assert.ok(withTags.length > 0, width + ': 좋아하는 사람 이름이 있는 카드가 있다');
    for (const c of withTags) {
      assert.match(c.nums, /^트리 \d+ · .+/, width + ': 숫자 줄에 좋아하는 사람이 이어진다: ' + c.nums);
      assert.deepEqual(c.nums.split(' · ').slice(1)[0].split(', '), c.tags.slice(0, 2), width + ': 줄의 이름과 누를 수 있는 이름이 같다');
    }
    // 11판과 같이 장면 단추의 이름은 그 장면의 한 줄(없으면 트리 이름)이다
    for (const c of cards) for (const label of c.strip) assert.equal(/ · .*러브트리 친구/.test(label), false, width + ': 장면 이름');
    // 러브트리 친구는 서버가 받지 않는다: 누르면 안 되는 [팔로우]를 두지 않는다
    for (const c of cards.filter((x) => x.crew)) assert.equal(c.follow, false, width + ': 러브트리 친구에게 [팔로우] 없음');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376 휴대폰 구석 공이 러비 목록의 단추를 가리지 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await dev.go('/v51/lovees');
  await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
  await p.waitForTimeout(1200);
  const hit = await p.evaluate(() => {
    const ball = document.getElementById('limoBall');
    if (!ball || !ball.getClientRects().length) return [];
    const b = ball.getBoundingClientRect(), over = [];
    for (const e of document.querySelectorAll('#lvBody button, #lvTop button, #lvBody a')) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1) over.push((e.innerText || e.getAttribute('aria-label') || e.className).slice(0, 20));
    }
    return over;
  });
  assert.deepEqual(hit, [], '구석 공이 가리는 단추');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});
