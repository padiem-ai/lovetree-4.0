// #3213 처음 고르기 창(/v51/welcome.js)은 저절로 뜰 때 하던 일 위로 늦게 올라오지 않는다: 받는 동안 다른 창 · 다른 화면 · 글쓰기 · 다른 회원이 되면 열지 않고 다음에 묻는다. 직접 누르면 늘 연다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const opt = { skip: REQUIRE ? false : skip, timeout: 120000 };
// 아직 묻지 않은 회원이 홈에 왔고, welcome.js 를 받는 중이다. free() 를 부르면 그때 응답이 간다.
async function start(t, { path = '/v51/moments', width = 1366 } = {}) {
  const server = await startV5Server({ root: SITE, people: [] }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width }), { p } = dev;
  await p.evaluate(() => localStorage.setItem('lt72.taste51', '{}'));
  let free, asks = 0; const gate = new Promise((ok) => { free = ok; }), box = p.locator('#welcome[open]');
  await p.route('**/v51/{,_*.}welcome.js*', async (r) => { asks += 1; await gate; await r.continue(); });
  const wait = p.waitForRequest(/\/v51\/(?:_[0-9a-f]{8}\.)?welcome\.js/, { timeout: 20000 }).catch(() => null);
  await dev.go(path); await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 });
  // 받기가 끝나고 창을 열 틈까지 지난 뒤
  const land = async () => { free(); await p.evaluate(async () => { await (await import('/v51/welcome.js')).ready; }); await p.waitForTimeout(300); };
  const asked = () => p.evaluate(() => Taste.saved().asked);
  // 하던 일이 끝나고 홈이 다시 그려지면 그때 한 번 묻는다
  const later = async () => { await p.evaluate(() => { document.activeElement?.blur?.(); Home.again(); }); await box.waitFor(); assert.equal(await p.locator('dialog[open]').count(), 1); assert.equal(await asked(), true); };
  return { server, dev, p, box, wait, land, asked, later, asks: () => asks };
}

test('#3213 처음 고르기: 받는 동안 내 메뉴를 열면 그 위로 뜨지 않고, 닫은 뒤 다시 묻는다', opt, async (t) => {
  const s = await start(t), { p } = s; assert.ok(await s.wait);
  await p.evaluate(() => LT.me()); await p.locator('#me[open] #meLemons button').nth(1).waitFor(); await s.land();
  assert.deepEqual([await s.box.count(), await s.asked()], [0, false], '내 메뉴 위로 뜨지 않고, 물어본 것으로 남기지 않는다');
  await p.locator('#meLemons button').nth(1).click({ timeout: 5000 });
  // 고른 것이 저장되면 내 메뉴가 다시 그려진다. 그 뒤에 닫는다
  await p.waitForFunction(() => document.querySelectorAll('#meLemons button')[1]?.getAttribute('aria-pressed') === 'true');
  await p.evaluate(() => document.getElementById('me').close()); await s.later(); assert.deepEqual(s.dev.errors, []);
});

test('#3213 처음 고르기: 받는 동안 다른 화면으로 가면 뜨지 않고, 홈에 돌아오면 묻는다', opt, async (t) => {
  const s = await start(t, { width: 390 }), { p } = s; assert.ok(await s.wait);
  await p.evaluate(() => LT.go('/space')); await p.waitForFunction(() => location.pathname === '/v51/space' && !document.getElementById('space').hidden); await s.land();
  assert.deepEqual([await s.box.count(), await s.asked()], [0, false]);
  await p.evaluate(() => LT.go('/moments')); await p.waitForFunction(() => location.pathname === '/v51/moments'); await s.later(); assert.deepEqual(s.dev.errors, []);
});

test('#3213 처음 고르기: 아무것도 하지 않으면 한 번 뜨고, 받는 동안 홈이 여러 번 그려져도 창은 하나다', opt, async (t) => {
  const s = await start(t), { p } = s; assert.ok(await s.wait);
  assert.equal(await s.asked(), false, '아직 열지 않았으면 물어본 것이 아니다');
  await p.evaluate(() => { Home.again(); Home.again(); }); await p.waitForTimeout(300); await s.land(); await s.box.waitFor();
  assert.deepEqual([await p.locator('dialog[open]').count(), await p.locator('#welcome').count(), s.asks(), await s.asked()], [1, 1, 1, true]);
  // 답하지 않고 뒤로 닫아도 다시 묻지 않는다
  await p.evaluate(() => { document.getElementById('welcome').close(); document.activeElement?.blur?.(); Home.again(); }); await p.waitForTimeout(400);
  assert.equal(await s.box.count(), 0); assert.deepEqual(s.dev.errors, []);
});

test('#3213 처음 고르기: 직접 누르면 다른 화면이어도, 글을 쓰던 중이어도 열린다. 두 번 눌러도 창은 하나다', opt, async (t) => {
  const s = await start(t, { path: '/v51/space' }), { p } = s; assert.equal(s.asks(), 0, '홈이 아니면 저절로 받지 않는다');
  await p.evaluate(() => { const i = Object.assign(document.createElement('input'), { id: 'typing' }); document.body.append(i); i.focus(); Taste.welcome(); Taste.welcome(); });
  await s.land(); await s.box.waitFor();
  assert.deepEqual([await p.locator('dialog[open]').count(), s.asks()], [1, 1]); assert.deepEqual(s.dev.errors, []);
});

test('#3213 처음 고르기: 받는 동안 직접 누르면 저절로 뜨는 것과 겹치지 않고 하나만 열린다', opt, async (t) => {
  const s = await start(t), { p } = s; assert.ok(await s.wait);
  await p.evaluate(() => { globalThis.closed = 0; Taste.welcome(() => { globalThis.closed += 1; }); }); await s.land(); await s.box.waitFor();
  assert.equal(await p.locator('dialog[open]').count(), 1);
  await p.locator('#welcome .wcX').click(); await s.box.waitFor({ state: 'detached' }); assert.equal(await s.asked(), true);
  assert.deepEqual(s.dev.errors, []);
});

test('#3213 처음 고르기: 받는 동안 글을 쓰거나 회원이 바뀌면 뜨지 않고 물어본 것으로 남기지 않는다', opt, async (t) => {
  const s = await start(t), { p } = s; assert.ok(await s.wait);
  await p.evaluate(() => { const i = Object.assign(document.createElement('input'), { id: 'typing' }); document.body.append(i); i.focus(); }); await s.land();
  assert.deepEqual([await s.box.count(), await s.asked()], [0, false], '글을 쓰는 중');
  await p.evaluate(() => document.getElementById('typing').remove()); await s.later();
  const b = await start(t); assert.ok(await b.wait);
  await b.p.evaluate(() => { Store.me.name = 'tester_c'; }); await b.land();
  assert.deepEqual([await b.box.count(), await b.p.evaluate(() => JSON.parse(localStorage.getItem('lt72.taste51')))], [0, {}], '회원이 바뀜');
});

test('#3213 처음 고르기: 받지 못하면 한 번 알리고 물어본 것으로 남기지 않는다', opt, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); });
  const { p, go } = await device(browser, server.origin, { width: 390 }); await p.evaluate(() => localStorage.setItem('lt72.taste51', '{}'));
  let asks = 0; await p.route('**/v51/{,_*.}welcome.js*', (r) => { asks += 1; return r.abort(); });
  await go('/v51/moments'); await p.locator('#toast').getByText('다시').first().waitFor({ timeout: 20000 });
  await p.evaluate(() => { Home.again(); Home.again(); }); await p.waitForTimeout(300);
  assert.deepEqual([asks, await p.evaluate(() => Taste.saved().asked), await p.locator('#welcome[open]').count()], [1, false, 0]);
});
