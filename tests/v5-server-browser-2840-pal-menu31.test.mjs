import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRE } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip, start, mine, up } from './helpers/v51-limo.mjs';
import { device } from './helpers/v5-server-2840.mjs';

test('#3376 안내 친구 말풍선은 11판 메뉴 순서로 열리고 이름에 AI를 붙이지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const key = await mine(dev.p, '메뉴 확인', [['하나'], ['둘'], ['셋']]);
    await up(dev, '/v51/tree?t=' + key);
    await dev.p.waitForFunction(() => !!globalThis.Pal51?.layer?.isConnected && !Pal51.layer.hidden && getComputedStyle(Pal51.layer.querySelector('.palMe')).opacity === '1');
    await dev.p.evaluate(() => Pal51.poke());
    await dev.p.locator('.palTalk:not([hidden])').waitFor();
    const result = await dev.p.evaluate(() => ({
      menu: [...Pal51.layer.querySelectorAll('.palMenu button')].map((b) => b.textContent),
      layout: (() => { const b=[...Pal51.layer.querySelectorAll('.palMenu button')].map(x=>x.getBoundingClientRect()); return b.length===4&&b[0].top===b[1].top&&b[2].top===b[3].top&&b[0].left<b[1].left&&b[2].left<b[3].left&&b[0].top<b[2].top })(),
      hitTargets: [...Pal51.layer.querySelectorAll('.palMenu button')].map(b=>b.getBoundingClientRect().height),
      rest: Pal51.layer.querySelector('.palRest')?.textContent,
      name: Pal51.layer.querySelector('.palBody').getAttribute('aria-label'),
      width: Pal51.layer.getBoundingClientRect().width,
    }));
    assert.deepEqual(result.menu, ['이 화면 배우기', '덕질친구에게 묻기', '설정', '사용법']);
    assert.equal(result.layout, true);
    assert.ok(result.hitTargets.every((h)=>h>=44));
    assert.ok(['아래에서 쉬기', '같이 돌아다니기'].includes(result.rest));
    assert.doesNotMatch(result.name, /AI/);
    assert.ok(result.width > 0);
    assert.deepEqual(dev.errors, []);
    for(const [label,page] of [['설정','set'],['사용법','help']]) {
      await dev.p.locator('.palMenu button', { hasText: label }).evaluate(b=>b.click());
      await dev.p.locator('#mine[open]').waitFor();
      assert.equal(await dev.p.locator('#mine').getAttribute('data-page'), page);
      await dev.p.locator('#mine .mnX').click();
      await dev.p.evaluate(()=>Pal51.poke());
      await dev.p.locator('.palTalk:not([hidden])').waitFor();
    }
    await dev.p.locator('.palMenu button', { hasText:'덕질친구에게 묻기' }).evaluate(b=>b.click());
    await dev.p.locator('#askInput').waitFor();
    await dev.p.evaluate(()=>Ask51.close());
    await dev.p.evaluate(()=>Pal51.poke());
    await dev.p.locator('.palTalk:not([hidden])').waitFor();
    await dev.p.locator('.palMenu button', { hasText:'이 화면 배우기' }).evaluate(b=>b.click());
    await dev.p.waitForFunction(()=>!!Learn51?.on);
    await dev.p.evaluate(()=>Learn51.close());
    await dev.ctx.close();
  }
});
