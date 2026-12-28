// #789 ②: 설치한 창(standalone)에서의 모습 — 첫 화면 색(밝게·어둡게), 뒤로 가기, 바깥 링크, 로그인하고 돌아오기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, page } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const until = (p, fn, arg = null, timeout = 15000) => p.waitForFunction(fn, arg, { timeout });
const appUp = (p) => until(p, () => document.documentElement.classList.contains('up') && typeof Store === 'object' && typeof LT === 'object');

// 설치한 창처럼 보이게 한다(display-mode: standalone). 다른 미디어 질의는 그대로 둔다.
const asInstalled = (ctx) => ctx.addInitScript(() => {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) => {
    const got = real(query);
    if (!/display-mode\s*:\s*standalone/.test(String(query))) return got;
    return { matches: true, media: String(query), onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => got.dispatchEvent.bind(got) };
  };
});

test('#789 ② 설치한 창: 첫 화면 색이 밝게·어둡게를 따르고, 뒤로 가기와 바깥 링크가 같다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 });
  const { p } = dev;
  await asInstalled(dev.ctx);
  await dev.go('/v51/space');
  await appUp(p);
  assert.equal(await p.evaluate(() => matchMedia('(display-mode: standalone)').matches), true, '설치한 창 조건');
  const color = () => p.evaluate(() => document.querySelector('meta[name=theme-color]').content);
  assert.equal(await color(), '#0d0e10', '어두운 첫 화면 색');
  await p.evaluate(() => LT.light('light'));
  assert.equal(await color(), '#faf9f3', '밝게 고르면 상태 줄 색도 밝은 첫 화면 색');
  await p.evaluate(() => LT.light('dark'));
  assert.equal(await color(), '#0d0e10', '어둡게 돌아오면 다시 어두운 첫 화면 색');

  // 뒤로 가기: 화면을 옮긴 뒤 시스템 뒤로 가기(popstate)가 앞 화면으로 돌아온다.
  assert.equal(await p.evaluate(() => location.pathname), '/v51/space');
  await p.evaluate(() => LT.go('/trees'));
  await until(p, () => location.pathname === '/v51/trees');
  await p.evaluate(() => history.back());
  await until(p, () => location.pathname === '/v51/space');
  assert.equal(await p.evaluate(() => document.getElementById('space').hidden), false, '뒤로 가면 앞 화면이 보인다');

  // 바깥 링크는 새 창(_blank)으로: 설치한 창 안을 다른 사이트로 덮지 않는다.
  const outside = await p.evaluate(() => [...document.querySelectorAll('a[href^="http"]')].map((a) => [a.href, a.target]));
  assert.ok(outside.every(([, target]) => target === '_blank'), '바깥 링크 target=_blank: ' + JSON.stringify(outside.slice(0, 3)));
  assert.equal(await p.evaluate(() => document.getElementById('original').target), '_blank', '담기 창 [원본 보기]');
  assert.deepEqual(dev.errors, []);
});

test('#789 ② 설치한 창: 들어오지 않았으면 로그인하고 돌아와 보던 화면을 연다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const guest = await page(browser, server.origin, { width: 390 });
  const { p } = guest;
  await asInstalled(guest.ctx);
  await guest.go('/v51/space');
  await p.locator('#join[open]').waitFor({ timeout: 15000 });
  assert.equal(await p.evaluate(() => matchMedia('(display-mode: standalone)').matches), true);
  await p.locator('#join [data-who]').first().click();
  await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  await until(p, () => location.pathname === '/v51/space' && document.getElementById('space').hidden === false);
  assert.equal(await p.evaluate(() => !!Store.nick), true);
  assert.deepEqual(guest.errors, []);
});
