// 따라 하기 메뉴의 작은 화면 배치. 큰 글꼴에서도 춤 넣기·배우기 단추가 화면 안에 남는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, ready, until } from './helpers/v51-dance.mjs';

test('#3376 따라 하기: 1.3배 글꼴에서 춤 넣기·연습·목록 창이 360·390·844×390 안에 놓인다', opts(180000), async (t) => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[360, 780], [390, 844], [844, 390]]) {
    const { ctx, p, errors, out, open } = await visitor(browser, origin, { width, height, mobile: true });
    await open(); await ready(p);
    await p.evaluate(() => { document.documentElement.style.zoom = '1.3'; });
    const check = (id) => p.locator(id).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { text: e.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: innerWidth, height: innerHeight, screenWidth: innerWidth };
    });
    const inside = (r, what) => assert.ok(r.left >= -0.5 && r.right <= r.screenWidth + 0.5 && r.top >= -0.5 && r.bottom <= r.height + 0.5, `${what} 화면 밖: ${JSON.stringify(r)}`);
    const openDialog = async (opener, dialog, button) => {
      await p.locator(opener).evaluate((e) => e.click());
      await p.locator(dialog).waitFor({ state: 'visible' });
      inside(await check(button), button);
      await p.locator(dialog).evaluate((e) => { e.hidden = true; });
    };
    await p.locator('#pick').evaluate((e) => e.click());
    await p.locator('#add').waitFor({ state: 'visible' });
    inside(await check('#addGo'), '#addGo');
    await p.locator('#add').evaluate((e) => { e.hidden = true; });
    for (const [dialog, button] of [['#work', '#wX'], ['#list', '#list']]) {
      await p.locator(dialog).evaluate((e) => { e.hidden = false; });
      inside(await check(button), button);
      await p.locator(dialog).evaluate((e) => { e.hidden = true; });
    }
    assert.deepEqual(errors, []); assert.deepEqual(out, []);
    await ctx.close();
  }
});
