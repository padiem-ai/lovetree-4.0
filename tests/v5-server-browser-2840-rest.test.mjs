// #3376 쉬는 놀이: 놀이 목록과 그리로 가는 길에서만 빠지고, 보낸 주소와 ?lab=1 에서는 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 240000 };
const REST = ['relay', 'stop', 'yeo', 'kin', 'whothis', 'binge', 'first', 'v', 'laugh'];
const start = async (t, width) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width });
  return { server, dev, p: dev.p };
};
const games = (p) => p.locator('#plBody [data-game]').evaluateAll((l) => l.map((n) => n.dataset.game));
const plays = async (dev, path) => { await dev.go(path); await dev.p.locator('#plBody [data-game]').first().waitFor(); return games(dev.p); };

for (const width of [1366, 390]) {
  test('#3376 쉬는 놀이는 목록에 없고 ?lab=1 에서는 보인다 · ' + width, opts, async (t) => {
    const { dev, p } = await start(t, width);
    assert.deepEqual(await plays(dev, '/v51/play'), ['blind', 'saymatch', 'cup', 'talk', 'past']);
    const chips = () => p.locator('#plChips [data-c]').evaluateAll((l) => l.map((n) => n.dataset.c));
    assert.deepEqual(await chips(), ['', 'crush', 'back', 'together']);
    await p.locator('#plBody .pkWho[data-who=bts]').click();
    await p.locator('#arcade .pkGrid [data-p]').first().waitFor();
    const packs = await p.locator('#arcade .pkGrid [data-p]').evaluateAll((l) => l.map((n) => n.dataset.p.split('-')[0]));
    assert.deepEqual(packs.filter((g) => REST.includes(g)), [], '사람별 편 목록');
    // 빈 분야의 주소는 전체를 보인다
    assert.deepEqual(await plays(dev, '/v51/play?c=scene'), ['blind', 'saymatch', 'cup', 'talk', 'past']);
    const all = await plays(dev, '/v51/play?lab=1');
    assert.deepEqual(REST.filter((id) => !all.includes(id)), [], '?lab=1');
    assert.deepEqual(dev.errors, []);
  });

  test('#3376 보낸 주소는 그대로 열리고 안내하는 길에서는 빠진다 · ' + width, opts, async (t) => {
    const { dev, p } = await start(t, width);
    await dev.go('/v51/door?p=laugh-bts'); await p.waitForFunction(() => typeof Arcade === 'object' && Arcade.on);
    await p.locator('#arcade #panel .pkHello').waitFor();
    assert.equal(await p.locator('#arcade .pkOther').isVisible(), false, '쉬는 놀이의 편 목록으로 가지 않는다');
    await p.locator('#arcade .pkHello .answers .main').click();
    await p.locator('#arcade #panel .staged').waitFor();
    await dev.go('/v51/door?play=first'); await p.waitForFunction(() => typeof Arcade === 'object' && Arcade.on);
    await p.locator('#arcade #panel .staged').waitFor();
    await dev.go('/v51/docs/');
    await p.goto(new URL('/v51/docs/#play', p.url()).href);
    await p.locator('#dMain table').first().waitFor();
    const text = await p.locator('#dMain').innerText();
    assert.doesNotMatch(text, /어디까지 버텨|웃음 참기|영상 퀴즈|함께 키우는 트리|빠져든 하루/);
    assert.match(text, /취향 월드컵/);
    assert.deepEqual(dev.errors, []);
  });
}
