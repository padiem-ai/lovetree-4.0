// #3376 눕힌 휴대폰의 LP는 디자인 11판의 장식판 크기를 쓰고 왼쪽 영상은 가리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start, phone, pocketOpen, pocketSave, one, near, markFilm, sameFilm, KEPT, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

test('#3376 눕힌 휴대폰의 LP 받침: 11판의 장식판 치수, 영상 크기와 이어 보기는 그대로', opts(120000), async t => {
  const { server, browser } = await start(t);
  for (const tall of [false, true]) {
    const dev = await phone(browser, server), { p } = dev;
    const key = await pocketSave(p, POCKET_MOMENTS(4, { tall, k: 'lp32' + +tall }), 'lp'); await pocketOpen(dev, key);
    await p.locator('#pkBar [data-k=go]').click(); await until(p, () => TreePage.playing && document.getElementById('pkCard').classList.contains('lit'));
    await until(p, () => document.querySelector('#pkCard iframe')?.checkVisibility({ visibilityProperty: true }));
    await one(p, '세로로 든 LP'); assert.equal(await markFilm(p), 1);
    for (const [w,h] of [[844,390],[740,360]]) {
      await p.setViewportSize({ width:w, height:h });
      await until(p, () => document.getElementById('treePage').classList.contains('pkLie') && !!document.getElementById('treeShape').lime?.el.querySelector('.deck')?.getClientRects().length);
      await settleRects(p, '#pkCard iframe', { visible: true, label: '눕힌 LP 재생기' });
      const f = await one(p, w + ' 눕힌 LP'); assert.deepEqual(await sameFilm(p), KEPT, '같은 영상이 이어 나온다');
      const m = await p.evaluate(() => { const h = document.getElementById('treeShape').lime.el, r = q => {const b=h.querySelector(q).getBoundingClientRect();return [b.width,b.height]}; return { deck:r('.deck'), canvas:r('.canvas') }; });
      console.log('LP32', JSON.stringify({w,h,tall,m,f}));
      if (w === 844) near(m.deck, [207.6,146.2], 1, '844 너비의 장식판은 디자인 11판에서 잰 크기');
      const expected = Math.min((m.canvas[1] - m.canvas[0] * .03) * .54, m.canvas[0] * .62);
      near(m.deck, [expected * 1.42, expected], 1, w + ' 너비에도 디자인 받침의 비율을 쓴다');
      const hits = await p.evaluate(() => [...document.getElementById('treeShape').lime.el.querySelectorAll('.lpHit')].map(e => Number.parseFloat(getComputedStyle(e).strokeWidth) * e.ownerSVGElement.getScreenCTM().a));
      assert.ok(hits.length === 2 && hits.every(px => px >= 44), '바늘과 소리 누름 칸 44px 이상 ' + hits.join(','));
      assert.ok(m.deck[0] < m.canvas[0] && m.deck[1] < m.canvas[1]);
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});