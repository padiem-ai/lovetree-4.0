// #3376 휴대폰 LP·기억조각상·영상 벽의 회전과 재생기 모서리 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start, phone, pocketOpen, pocketSave, one, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

const SIZES = [[390, 844], [360, 740]];

test('#3376 세 모양의 휴대폰을 눕혀도 가로·세로 영상 재생기의 네 모서리가 잘리지 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const [i, size] of SIZES.entries()) {
    const dev = await phone(browser, server, size), { p } = dev;
    for (const [j, skin] of ['lp', 'statue', 'wall'].entries()) for (const tall of [false, true]) {
      await p.setViewportSize({ width: size[0], height: size[1] });
      const key = await pocketSave(p, POCKET_MOMENTS(3, { tall, k: 'land' + i + j + +tall }), skin); await pocketOpen(dev, key);
      await p.locator('#pkBar [data-k=go]').click(); await until(p, () => TreePage.playing && document.getElementById('pkCard').classList.contains('lit'));
      await p.setViewportSize({ width: size[1], height: size[0] });
      await until(p, () => document.getElementById('treePage').classList.contains('pkLie') && !!document.querySelector('#pkCard iframe')?.checkVisibility({ visibilityProperty: true }));
      await settleRects(p, '#pkCard iframe', { visible: true, label: skin + ' 눕힌 재생기' });
      const say = size[0] + ' ' + skin + (tall ? ' 세로' : ' 가로'); await one(p, say);
      const edges = await p.evaluate(() => { const f = document.querySelector('#pkCard iframe'), r = f.getBoundingClientRect(); return [r.left + 2, r.right - 2].flatMap(x => [r.top + 2, r.bottom - 2].map(y => document.elementFromPoint(x, y) === f)); });
      assert.deepEqual(edges, [true, true, true, true], say);
      await dev.go('/v51/');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});
