// #3376 폰에서 사람 화면의 이름이 잘리지 않는다(12판 line9.css · people.js). 팀은 작게 위로, 이름은 크게 아래로.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';

test('#3376 사람 화면 이름: 폰에서 팀과 이름을 나눠 두고, 긴 이름도 넘치지 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 360]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await dev.go('/v51/p/karina');
    await p.waitForTimeout(600);
    const got = await p.evaluate(() => { const e = document.getElementById('pnName'); return { small: e.querySelector('small')?.textContent || '', big: e.querySelector('b')?.textContent || '', sw: e.scrollWidth, cw: e.clientWidth, h: Math.round(e.getBoundingClientRect().height) }; });
    assert.deepEqual([got.small, got.big], ['에스파', '카리나'], width + ': 팀과 이름을 나눠 둔다');
    assert.ok(got.h > 30, width + ': 두 줄로 선다(' + got.h + ')');
    // 아주 긴 팀 이름과 이름을 넣어도 가로로 넘치지 않는다(말줄임으로 자른다)
    const long = await p.evaluate(() => { const e = document.getElementById('pnName'); const s = document.createElement('small'), b = document.createElement('b'); s.textContent = '아주아주긴팀이름'; b.textContent = '아주아주긴사람이름'; e.replaceChildren(s, ' ', b); return { sw: e.scrollWidth, cw: e.clientWidth, over: getComputedStyle(s).textOverflow, overB: getComputedStyle(b).textOverflow }; });
    assert.ok(long.sw <= long.cw, width + ': 긴 이름도 넘치지 않는다 ' + JSON.stringify(long));
    assert.deepEqual([long.over, long.overB], ['ellipsis', 'ellipsis'], width + ': 말줄임');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
