// 휴대폰을 가볍게(#3376, 디자인 11판 motion.js 의 휴대폰 부분): 휴대폰에서만 --lite 가 켜져 뒤 흐림이 빠지고,
// 그림 한 장이 24ms 보다 느린 휴대폰은 이번 방문 동안 뒤의 트리를 숨기고 카메라가 나는 것을 짧게 한다. 컴퓨터에서는 꺼져 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', opts = { skip: REQUIRE ? false : skip, timeout: 110000 };
const moments = () => Array.from({ length: 4 }, (_, i) => ({ momentKey: 'lite-moment-' + String(i).padStart(4, '0'), id: 'litevideo' + String(i).padStart(2, '0'), start: 10, hit: 14, end: 40, note: '장면 ' + i, memo: '', whole: false, out: false, shape: '', vertical: false, videoTitle: '영상 ' + i }));
// 움직임을 줄이지 않는 휴대폰(카메라가 나는 시간을 본다)
const moving = async (browser, origin, width) => { const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'no-preference', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); if (!localStorage.getItem('lt72.taste51')) localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch {} });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e))); await p.goto(origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' }); await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) }; };
const world = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] })); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
// 그림 한 장의 시각을 시험이 정한다: 평소에는 20ms 를 넘지 않고(시험 기계가 바빠도 빠른 기기), 켜면 40ms 씩 벌어진다(느린 기기)
const frames = () => { const real = window.requestAnimationFrame.bind(window), slow = () => { try { return sessionStorage.getItem('test.slowFrames') === '1'; } catch { return false; } }; let at = 0; window.requestAnimationFrame = (f) => real((t) => f(at = slow() ? Math.max(at, t) + 40 : at ? Math.max(at + 1, Math.min(t, at + 20)) : t)); };
// 화면이 아는 것: 표시 둘, CSS 값, Motion, 그리고 뒤 흐림을 준 칸에 실제로 걸린 값
const seen = (p) => p.evaluate(() => { const R = document.documentElement, n = document.body.appendChild(document.createElement('div')); n.style.backdropFilter = 'blur(4px)'; const blur = getComputedStyle(n).backdropFilter; n.remove(); return { lite: R.dataset.lite, slow: R.dataset.slow || '', css: getComputedStyle(R).getPropertyValue('--lite').trim(), phone: window.Motion?.phone, isSlow: window.Motion?.slow, blur }; });

test('#3376 휴대폰에서만 가볍게: 390 에서는 --lite 가 켜져 뒤 흐림이 빠지고, 1366 에서는 꺼져 있다', opts, async (t) => {
  const { server, browser } = await world(t), phone = await device(browser, server.origin, { width: 390 }), pc = await device(browser, server.origin, { width: 1366 });
  for (const d of [phone, pc]) await d.ctx.addInitScript(frames);
  for (const path of ['/v51/', '/v51/vip/?list=1']) {
    await phone.go(path); await pc.go(path);
    const a = await seen(phone.p), b = await seen(pc.p);
    assert.deepEqual([a.lite, a.css, a.phone, a.isSlow, a.slow], ['1', '1', true, false, ''], path + ' 휴대폰');
    assert.deepEqual([b.lite, b.css, b.phone, b.isSlow, b.slow], ['', '0', false, false, ''], path + ' 컴퓨터');
    if (path === '/v51/') assert.deepEqual([a.blur, b.blur], ['none', 'blur(4px)'], '뒤 흐림은 휴대폰의 5.1 화면에서만 뺀다');
  }
  // 움직임 스위치를 정하는 파일이 뒤에 Motion 을 새로 놓아도 휴대폰 값은 남는다
  assert.deepEqual(await phone.p.evaluate(() => { window.Motion = { get calm() { return true; }, set() {} }; return [Motion.calm, Motion.phone, Motion.slow, typeof Motion.set]; }), [true, true, false, 'function']);
  assert.deepEqual([...phone.errors, ...pc.errors], []);
});

test('#3376 느린 휴대폰: 그림 한 장이 24ms 보다 느리면 이번 방문 동안 뒤의 트리를 숨기고 카메라가 짧게 난다. 컴퓨터는 느려도 그대로다', opts, async (t) => {
  const { server, browser } = await world(t), phone = await moving(browser, server.origin, 390), pc = await moving(browser, server.origin, 1366);
  for (const d of [phone, pc]) await d.ctx.addInitScript(frames);
  const key = await phone.p.evaluate(async (moments) => (await account.save({ name: '가벼운 트리', skin: 'mind', moments })).key, moments());
  // 카메라가 나는 시간: 영상을 틀고(처음) 다음 순간으로 넘길 때
  const flight = async () => {
    await phone.go('/v51/tree?t=' + encodeURIComponent(key)); await phone.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await phone.p.locator('#pkBar [data-k=go]').click(); await phone.p.waitForFunction(() => document.getElementById('treePage').classList.contains('pkCine'), null, { timeout: 10000 }); await phone.p.waitForTimeout(1500);
    await phone.p.locator('#pkBar [data-k=next]').click();
    const ms = await phone.p.waitForFunction(() => { const a = document.getElementById('treeShape').getAnimations().filter((x) => x.playState === 'running' || x.playState === 'finished').map((x) => x.effect.getTiming().duration); return a.length ? a : null; }, null, { timeout: 5000 }).then((h) => h.jsonValue(), () => []);
    return { ms, back: await phone.p.evaluate(() => document.documentElement.dataset.back) };
  };
  const quick = await flight();
  assert.equal(quick.ms.some((x) => x >= 800), true, '빠른 휴대폰은 카메라가 길게 난다: ' + JSON.stringify(quick));
  assert.equal(quick.back, 'soft');
  // 느려진다
  for (const d of [phone, pc]) { await d.p.evaluate(() => sessionStorage.setItem('test.slowFrames', '1')); await d.go('/v51/'); }
  await phone.p.waitForFunction(() => document.documentElement.dataset.slow === '1', null, { timeout: 30000 }).catch(async () => assert.fail('느려지지 않았다: ' + JSON.stringify(await phone.p.evaluate(async () => { const g = []; let last = 0; await new Promise((ok) => { const step = (t) => { if (last) g.push(Math.round(t - last)); last = t; if (g.length < 6) requestAnimationFrame(step); else ok(); }; requestAnimationFrame(step); setTimeout(ok, 3000); }); return { hidden: document.hidden, gaps: g, lite: document.documentElement.dataset.lite, phone: window.Motion?.phone, ready: document.readyState }; }))));
  assert.deepEqual(await phone.p.evaluate(() => [window.Motion.slow, sessionStorage.getItem('lt72.slow'), document.documentElement.dataset.lite]), [true, '1', '1']);
  await pc.p.waitForTimeout(4500);
  assert.deepEqual(await pc.p.evaluate(() => [window.Motion.slow, sessionStorage.getItem('lt72.slow'), document.documentElement.dataset.slow || '']), [false, null, ''], '컴퓨터는 재지 않는다');
  const slow = await flight();
  assert.deepEqual(slow, { ms: [160], back: 'hide' }, '느린 휴대폰: 뒤의 트리를 숨기고 카메라가 짧게 난다');
  assert.deepEqual(await seen(phone.p).then((s) => [s.slow, s.isSlow]), ['1', true], '다른 화면으로 가도 이번 방문 동안 이어진다');
  assert.deepEqual([...phone.errors, ...pc.errors], []);
});
