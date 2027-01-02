import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { both } from './helpers/v51-dancelink.mjs';
import { until, visitor } from './helpers/v51-vip.mjs';

const ID = 'zZd1IMTXd9w';
const SPOT = JSON.parse(readFileSync(new URL('../public/v51/vip/spot.json', import.meta.url), 'utf8'));
// 가짜 재생기가 소리를 껐는지 기억하게 한다
const ears = () => {
  const P = window.YT.Player.prototype;
  P.mute = function () { this.muted = true; };
  P.unMute = function () { this.muted = false; };
};
const players = (p) => p.evaluate(() => window.__yt.filter((y) => !y.dead).map((y) => {
  const r = y.frame.getBoundingClientRect(), on = y.frame.parentElement.classList.contains('on');
  const clear = !on || [[.5, .5], [.04, .06], [.96, .94]].every(([x, z]) => document.elementFromPoint(r.x + r.width * x, Math.min(innerHeight - 1, r.y + r.height * z)) === y.frame);
  return { id: y.id, w: r.width, h: r.height, on, clear, state: y.state, muted: y.muted ?? !!y.opts.playerVars.mute, host: y.opts.host };
}));

both('꽂힌 4초: 문 → 표 → 재생기 둘 → 끝 화면, 이전은 그 문으로', async (browser, origin, size) => {
  const { p, ctx, errors } = await visitor(browser, origin, { width: size[0], height: size[1] });
  try {
    await ctx.addInitScript(ears);
    const asked = []; p.on('request', (r) => asked.push(new URL(r.url()).pathname));
    await p.reload({ waitUntil: 'load' });
    await p.locator('#doors [data-k=spot]').waitFor();
    assert.ok(!asked.includes('/v51/vip/spot.json'), '문을 누르기 전에는 spot.json 을 받지 않는다');
    await p.locator('#doors [data-k=spot]').click();
    await p.locator('#spotHi button').waitFor();
    await until(p, () => document.querySelector('#tkList .tk:not([hidden]) .tkGo')?.textContent === '4초 이어 보기');
    assert.ok(asked.includes('/v51/vip/spot.json'));
    assert.equal(await p.locator('#spotHi figure').count(), 4);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await p.locator('#tkList .tk:not([hidden])').first().click();
    await p.waitForURL(/\/v51\/vip\/hit\/\?v=/);
    await p.locator('#back').click();
    await p.waitForURL(/\/v51\/vip\/\?list=1&door=spot/);
    await p.locator('#doors [data-k=spot][aria-pressed=true]').waitFor();

    await p.goto(origin + '/v51/vip/hit/?v=' + ID, { waitUntil: 'load' });
    await until(p, () => window.__yt?.length === 2 && document.querySelector('.pl.on'));
    let now = await players(p);
    assert.equal(now.filter((y) => y.on).length, 1);
    for (const y of now) {
      assert.ok(y.w >= 200 && y.h >= 200, '재생기 200×200 이상 ' + y.w + '×' + y.h);
      assert.equal(y.host, 'https://www.youtube-nocookie.com');
      assert.ok(y.clear, '재생기 위에 아무것도 없다');
      assert.equal(y.muted, !y.on, '소리는 앞 재생기에서만');
    }
    assert.equal(now[0].id, ID);
    const count = await p.locator('#strip button').count();
    assert.ok(count > 2 && count <= 9);

    // 막힌 영상은 빼고 다음 무대로 간다
    const blocked = now.find((y) => !y.on).id;
    await p.evaluate((id) => { const y = window.__yt.find((y) => y.id === id); y.opts.events.onError({ target: y, data: 150 }); }, blocked);
    await until(p, (n) => document.querySelectorAll('#strip button').length === n - 1, count);

    // 보고 있던 영상이 막혀도 멈춰 서지 않는다
    const seen = (await players(p)).find((y) => y.on).id;
    await p.evaluate((id) => { const y = window.__yt.find((y) => y.id === id); y.opts.events.onError({ target: y, data: 150 }); }, seen);
    await until(p, (id) => window.__yt.some((y) => y.id !== id && y.frame.parentElement.classList.contains('on')), seen);
    await p.locator('#strip button').last().click();
    await until(p, () => !!document.querySelector('.pl.on'));
    await p.evaluate(() => { for (const y of window.__yt) y.t += 30; });
    await p.locator('#end .gr button').first().waitFor();
    assert.equal(await p.locator('#end .gr button').count(), count - 2);
    assert.equal(await p.locator('#end .ac button').count(), 3);
    now = await players(p);
    assert.ok(now.every((y) => y.state !== 1), '끝 화면에서는 재생기가 멈춘다');
    assert.equal(await p.locator('#scr').evaluate((e) => getComputedStyle(e).visibility), 'hidden');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

both('꽂힌 4초: 내가 찍는 4초는 주소에 남고, 스위치를 끄면 문과 쪽이 없다', async (browser, origin, size) => {
  const { p, ctx, errors, setLocalRoute } = await visitor(browser, origin, { width: size[0], height: size[1] });
  try {
    await p.goto(origin + '/v51/vip/hit/?v=' + ID + '&t=50', { waitUntil: 'load' });
    await until(p, () => !!document.querySelector('.pl.on'));
    assert.equal(await p.locator('#my9').getAttribute('aria-pressed'), 'true');
    assert.equal(await p.locator('#my9 small').textContent(), '0:50부터');
    await p.locator('#top9').click();
    await until(p, () => !location.search.includes('t='));
    await p.locator('#my9').click();
    await p.locator('#mark').waitFor();
    await until(p, () => !!document.querySelector('.pl.on'));
    await p.evaluate(() => { for (const y of window.__yt) y.t = 90; });
    await p.locator('#mark').click();
    await until(p, () => /[?&]t=\d+/.test(location.search));

    setLocalRoute((route, url) => /switch.js$/.test(url.pathname) ? route.fulfill({ contentType: 'text/javascript', body: 'window.HIT_OFF = true; window.SPLIT_OFF = false;' }) : route.continue());
    await p.goto(origin + '/v51/vip/hit/?v=' + ID, { waitUntil: 'load' });
    await p.waitForURL((u) => u.pathname === '/v51/vip/');
    await p.locator('#doors [data-k=seat]').waitFor();
    assert.equal(await p.locator('#doors [data-k=spot]').count(), 0);
    assert.equal(await p.locator('#doors [data-k=four]').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('꽂힌 4초: 많이 본 자리는 영상 이름과 초만 담는다', () => {
  assert.ok(Object.keys(SPOT).length > 100);
  assert.ok(Object.entries(SPOT).every(([k, v]) => /^[\w-]{11}$/.test(k) && typeof v === 'number'));
});
