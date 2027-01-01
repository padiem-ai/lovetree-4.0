// #3376 없는 주소로 들어왔을 때: 디자인 11판처럼 '팡이도 길을 잃었어' 화면이 나오고, 자료 요청은 짧은 번호만 준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

test('#3376 없는 주소: 11판과 같은 길 잃음 화면이 나오고 [처음으로]로 홈에 간다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, locale: 'ko-KR' }), p = await ctx.newPage();
    const res = await p.goto(server.origin + '/v51/no/such/page', { waitUntil: 'load' });
    assert.equal(res.status(), 404, width + ': 없는 주소');
    assert.equal(await p.locator('h1').innerText(), '팡이도 길을 잃었어');
    assert.equal(await p.locator('p').innerText(), '찾는 화면이 없어요. 주소가 바뀌었거나 지워졌을 수 있어요.');
    assert.equal(await p.locator('a').innerText(), '처음으로');
    assert.equal(await p.locator('a').getAttribute('href'), '/');
    assert.equal(await p.locator('img').evaluate((e) => e.complete && e.naturalWidth > 0), true, width + ': 팡이 그림');
    assert.ok(await p.locator('a').evaluate((e) => e.getBoundingClientRect().height >= 44), width + ': 누름 칸');
    await Promise.all([p.waitForURL((u) => u.pathname === '/', { waitUntil: 'commit' }), p.locator('a').click()]);
    await p.waitForLoadState('load');
    await ctx.close();
  }
});

test('#3376 없는 주소: 자료를 달라는 요청에는 예전처럼 짧은 번호만 준다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const got = await fetch(server.origin + '/v51/no/such/page', { headers: { accept: 'application/json' } });
  assert.equal(got.status, 404);
  assert.deepEqual(await got.json(), { error: { code: 'not_found' } });
});
