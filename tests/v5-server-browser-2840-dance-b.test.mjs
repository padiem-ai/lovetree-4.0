// 따라 하기(/v51/dance/) 화면: 못 그리는 기기 · 회원이 고른 것 · 안내 · 체험의 시연(#3376). 앞부분은 dance 파일에 있다(파일이 길어 둘로 나눴다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, until, start, visitor, ready, moves, settings } from './helpers/v51-dance.mjs';

test('#3376 따라 하기: 입체 그림을 못 그리는 기기 · 끊긴 그림 · 받지 못한 파일은 까닭을 말하고, 느린 기기는 가볍게 바꾼 뒤 말한다', opts(180000), async (t) => {
  const { browser, origin } = await start(t);
  const none = await visitor(browser, origin, { width: 390, height: 844, before: () => { const was = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : was.call(this, k, ...a); }; } });
  await none.open(); await none.p.locator('#stop').waitFor(); assert.match(await none.p.locator('#stop').innerText(), /이 기기에서는 무대를 열 수 없어요[\s\S]*WebGL/); assert.ok(!none.got.some((u) => u.endsWith('three-min.js')), '큰 파일을 받기 전에 안다');
  assert.equal(await none.p.locator('#bottom').isVisible(), false); await none.p.locator('#stopGo').click(); await none.p.waitForURL(/\/v51\/$/); await none.open(); await none.p.locator('#stop').waitFor(); await none.p.locator('#out').click(); await none.p.waitForURL(/\/v51\/$/); assert.deepEqual(none.errors, []); await none.ctx.close();

  const lost = await visitor(browser, origin); await lost.open(); await ready(lost.p);
  await lost.p.evaluate(() => { window.ext9 = document.getElementById('cv').getContext('webgl2').getExtension('WEBGL_lose_context'); ext9.loseContext(); }); await lost.p.locator('#stop').waitFor(); assert.match(await lost.p.locator('#stop').innerText(), /끊겼어요/);
  await lost.p.evaluate(() => ext9.restoreContext()); await until(lost.p, () => document.getElementById('stop').hidden); await moves(lost.p); await lost.ctx.close();

  const cut = await visitor(browser, origin); let bad = true; await cut.ctx.route('**/v51/dance/*rooms.js', (r) => (bad ? r.abort() : r.continue())); await cut.open(); await cut.p.locator('#stop').waitFor(); assert.match(await cut.p.locator('#stop').innerText(), /다 받지 못했어요/);
  bad = false; await cut.p.locator('#stopGo').click(); await ready(cut.p); await cut.ctx.close();

  const slow = await visitor(browser, origin, { width: 390, height: 844, before: () => { window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 45); window.cancelAnimationFrame = clearTimeout; } });
  await slow.open(); await until(slow.p, () => window.dance?.lvl === 3); assert.match(await slow.p.locator('#say').innerText(), /그림이 무거워/); await moves(slow.p); await slow.ctx.close();
});

test('#3376 따라 하기: 회원이 고른 것은 나가면 이 기기에서 비워지고, 다른 회원에게 보이지 않는다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, open } = await visitor(browser, origin), login = async (who, q = p) => { await q.goto(origin + '/auth/login?next=%2Fv51%2Fdance%2F' + (who === 'subject-b' ? '&as=subject-b' : ''), { waitUntil: 'load' }); await ready(q); await until(q, () => !!DanceMember.id); };
  const pick = async (k) => { await p.locator('#castO').click(); await p.locator('#friends [data-k=' + k + ']').click(); await p.locator('#friends .fh button').click(); };
  await open(); await ready(p); await pick('sleep'); await login('subject-a'); assert.equal(await p.evaluate(() => dance.kind), 'sleep', '손님일 때 고른 것은 처음 로그인한 회원의 것'); await pick('heart');
  assert.ok(!JSON.stringify(await p.evaluate(() => ({ ...localStorage }))).match(/"lt72\.dance\.owner":"subject-a"/), '회원 번호를 그대로 적지 않는다');
  // 다른 탭에서 나간다
  const q = await ctx.newPage(); await q.goto(origin + '/v51/', { waitUntil: 'load' }); await until(q, () => typeof Store === 'object' && !!Store.nick); await q.evaluate(() => Store.leave());
  await until(p, () => window.dance?.kind === 'wave' && DanceMember.id === ''); assert.deepEqual(await settings(p), []);
  await login('subject-b'); assert.equal(await p.evaluate(() => dance.kind), 'wave'); await pick('ice');
  // 나가지 않고 다른 회원으로 바뀐 때
  await login('subject-a'); assert.equal(await p.evaluate(() => dance.kind), 'wave'); assert.deepEqual(await settings(p), ['lt72.dance.owner']);
});

test('#3376 따라 하기: [안내]가 열리고 뒤로 가기는 안내만 닫으며, 5.1 첫 화면은 따라 하기의 파일을 받지 않는다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors, open } = await visitor(browser, origin, { width, height: 844 }); const help = async () => { if (width === 390) await p.keyboard.press('Shift'); /* 춤이 돌면 저절로 사라지는 줄을 부른다 */ await p.locator('#helpB').click(); }; await open(); await ready(p); await help(); await p.locator('.g11').waitFor(); assert.equal(await p.locator('.g11 details').count(), 5); assert.ok(!/안무 담기|꾸미기|보내기/.test(await p.locator('.g11').innerText()));
    assert.equal(await p.locator('.g11 :is(button,summary)').evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().height < 43.5).length), 0); await p.goBack(); await until(p, () => !document.querySelector('.g11')); assert.match(p.url(), /\/v51\/dance\/$/); await moves(p);
    await help(); await p.locator('.g11').waitFor(); await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('.g11') && !history.state?.guide); assert.deepEqual(errors, []); await ctx.close();
  }
  const { p, got } = await visitor(browser, origin); await p.goto(origin + '/v51/', { waitUntil: 'load' }); await until(p, () => typeof Store === 'object' && document.readyState === 'complete'); await p.waitForTimeout(1500); assert.deepEqual(got.filter((u) => u.startsWith('/v51/dance/')), []);
});

test('#3376 체험의 따라 하기 시연: 예시 춤으로 돌며 사람 수 · 캐릭터 · 무대가 바뀌고, 멈춤이 듣고, 이 기기에 아무것도 남기지 않으며, 그릴 수 없으면 치운다', opts(180000), async (t) => {
  const { browser, origin } = await start(t);
  const open = async (before) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 860 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await ctx.route(/^https:/, (r) => r.abort()); await p.addInitScript(() => { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.near', '2'); }); if (before) await p.addInitScript(before);
    await p.goto(origin + '/v51/play?c=cam', { waitUntil: 'load' }); await p.locator('.nrStage').waitFor({ timeout: 20000 }); return { ctx, p, errors };
  };
  const a = await open(), { p } = a; await p.waitForFunction(() => !!document.querySelector('.nrStage iframe')?.contentWindow?.dance?.M, null, { timeout: 40000 });
  const f = p.frames().find((x) => /\/v51\/dance\//.test(x.url())), hold = (on) => p.evaluate((on) => document.querySelector('.nrStage iframe').contentWindow.postMessage({ tour: 'hold', on }, location.origin), on);
  await f.waitForFunction(() => window.dance.crew === 5, null, { timeout: 20000 }); assert.equal(await f.locator('#demoBar .on').innerText(), '여러 명도 한 번에'); assert.equal(await f.locator('#bottom').isVisible(), false);
  await f.waitForFunction(() => window.dance.kind !== 'wave' && document.querySelector('#demoBar .on')?.textContent === '캐릭터도 내 마음대로', null, { timeout: 20000 });
  await hold(true); await f.waitForFunction(() => !window.dance.playing, null, { timeout: 5000 }); await hold(false); await f.waitForFunction(() => window.dance.playing, null, { timeout: 5000 });
  await f.waitForFunction(() => window.dance.room !== 'slate' && document.querySelector('#demoBar .on')?.textContent === '무대도 내 마음대로', null, { timeout: 30000 });
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lt72.dance.'))), [], '고른 것이 남지 않는다'); assert.deepEqual(a.errors, []); await a.ctx.close();
  const b = await open(() => { const was = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...x) { return /webgl/.test(k) ? null : was.call(this, k, ...x); }; });
  await b.p.waitForFunction(() => !document.querySelector('.nrStage iframe'), null, { timeout: 20000 }); assert.deepEqual(b.errors, []); await b.ctx.close();
});
