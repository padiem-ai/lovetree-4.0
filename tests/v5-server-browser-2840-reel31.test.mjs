// #3376 디자인 11판: 순간 오른쪽 단추 자리와 휴대폰 속마음 작성 칸.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reelWorld, openReel, MINE } from './helpers/v51-reel11.mjs';
import { skip } from './helpers/v5-server-2840-browser.mjs';
import { REQUIRE } from './helpers/v5-server-2840.mjs';
import { opts, start, phone, pocketSave, pocketOpen, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';

test('11판 컴퓨터 가로 순간: 오른쪽 아홉 단추의 위치와 화면 안 원본 보기', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const { chromium } = await import('playwright');
  const { a } = await reelWorld(t, chromium), p = a.p, result = [];
  for (const [width, height, designY] of [[1366, 900, 181.4], [1440, 900, 166], [1920, 1080, 161.7], [1024, 768, 198.5]]) {
    await p.setViewportSize({ width, height });
    await openReel(a, '/v51/reel?memo=1', MINE[1].momentKey);
    await p.locator('#rlAsk').waitFor(); await p.locator('#rlFull').waitFor();
    const r = await p.evaluate(() => {
      const b = (q) => document.querySelector(q).getBoundingClientRect().toJSON();
      return { like: b('#rl_like'), out: b('#rlOut'), stage: b('#rlSlot'), head: b('#homeTop'),
        acts: [...document.querySelectorAll('#rl_like,#rl_talk,#rl_add,#rl_tree,#rl_share,#rl_sound,#rlFull,#rlAsk,#rlOut')].filter(e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility === 'visible').map(e => e.getBoundingClientRect().toJSON()) };
    });
    const d = width === 1024 ? Math.min(designY, height - 8 - (r.out.bottom - r.like.y)) : designY;
    result.push({ width, height, actual: r.like.y, expected: d, bottom: r.out.bottom, count: r.acts.length, noOverlap: r.acts.every(x => x.left >= r.stage.right - 1), header: r.like.y >= r.head.bottom - 1 });
  }
  assert.ok(result.every(r => Math.abs(r.actual - r.expected) <= 2 && r.bottom <= r.height + 1 && r.count === 9 && r.noOverlap && r.header), JSON.stringify(result));
  assert.deepEqual(a.errors, []);
});

test('11판 휴대폰 속마음: 105px 쓰는 칸과 한 줄의 다 썼어요, 떼기는 계속 접근 가능하다', opts(90000), async (t) => {
  const { server, browser } = await start(t), result = [];
  for (const [width, height] of [[390, 844], [390, 640], [360, 640]]) {
    const dev = await phone(browser, server, [width, height]), p = dev.p;
    const key = await pocketSave(p, POCKET_MOMENTS(2, { k: 'reel31-' + width + '-' + height }));
    await pocketOpen(dev, key);
    await p.locator('#pkBar [data-k=memo]').click();
    await p.locator('#pkNote textarea').waitFor(); await p.waitForFunction(() => document.querySelector('#pkNote textarea')?.value === '여기서 처음 빠졌다' && document.querySelector('#pkNote .pkTear')?.getClientRects().length);
    const r = await p.evaluate(() => {
      const b = q => document.querySelector(q).getBoundingClientRect().toJSON();
      return { pad: b('#pkNote textarea'), foot: b('#pkNote footer'), done: b('#pkNote .pkDone'), stamp: b('#pkNote .tmGo'), tear: b('#pkNote .pkTear'), panel: b('#sidePanel') };
    });
    const tear = p.locator('#pkNote .pkTear');
    await tear.scrollIntoViewIfNeeded();
    const reachable = await tear.evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)); });
    result.push({ width, height, pad: r.pad.height, foot: r.foot.height, done: r.done, stamp: r.stamp, panel: r.panel.height, reachable });
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
  assert.ok(result.every(r => Math.abs(r.pad - 105) <= 1 && Math.abs(r.foot - 53) <= 1 && Math.abs(r.done.y - r.stamp.y) <= 1 && r.done.right <= r.width + 1 && r.done.bottom <= r.height + 1 && r.reachable && r.panel >= 60), JSON.stringify(result));
});
