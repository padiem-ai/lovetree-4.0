// 따라 하기(/v51/dance/) 화면: 예시 춤을 돌려 보고 따라 하기까지(#3376). 서버는 시험 서버(메모리)이고, 바깥으로 나가는 요청은 모두 막는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRE, SITE, startV5Server } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const SLOW = !!process.env.GITHUB_ACTIONS;      // GitHub 의 컴퓨터에는 그림 장치가 없어 캐릭터 하나에 10초쯤 걸린다. 거기서는 셋만 보고, 열둘은 그림 장치가 있는 컴퓨터에서 다 본다
const opts = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 40000 });
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { browser, origin: server.origin }; };
async function visitor(browser, origin, { width = 1366, height = 820, before } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', isMobile: width < 700, hasTouch: width < 700 }), out = [], got = [];
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch { /* 시험 */ } }); if (before) await ctx.addInitScript(before);
  await ctx.route('**/*', (r) => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') { got.push(u.pathname); return r.continue(); } out.push(u.href); return r.abort(); });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, p, errors, out, got, open: async (q = '') => { await p.goto(origin + '/v51/dance/' + q, { waitUntil: 'load' }); } };
}
const ready = (p) => until(p, () => document.body.classList.contains('on9') && !!window.dance?.M && document.getElementById('say').hidden);
const moves = async (p) => { const a = await p.evaluate(() => dance.t); await until(p, (a) => dance.t !== a, a); };
const still = async (p) => { const a = await p.evaluate(() => [dance.t, dance.raf]); await p.waitForTimeout(500); assert.deepEqual(await p.evaluate(() => [dance.t, dance.raf]), a); assert.equal(a[1], 0); };
const settings = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lt72.dance.')).sort());

// 그림 장치가 없는 컴퓨터에서는 한 폭에 2분이 넘게 걸려 폭마다 따로 잰다
for (const width of [1366, 390]) test('#3376 따라 하기 ' + width + ': 예시 춤을 돌려 보고, 느리게 · 거울 · 보는 자리 · 사람 수 · 배경 · 캐릭터를 바꾸며 따라 한다', opts(240000), async (t) => {
  const { browser, origin } = await start(t);
  {
    const phone = width === 390, { ctx, p, errors, out, got, open } = await visitor(browser, origin, { width, height: phone ? 844 : 820 }), tap = (s) => p.locator(s).click(), sheet = async (k) => { if (phone) { await p.keyboard.press('Shift'); /* 저절로 사라진 아래 줄을 부른다 */ await p.locator('#tabs [data-t=' + k + ']').click(); } };
    await open(); await ready(p); await moves(p);
    assert.deepEqual(await p.evaluate(() => [dance.kind, dance.crew, dance.room, document.getElementById('sub').textContent]), ['wave', 1, 'slate', '첫 번째로 배운 춤']);
    assert.deepEqual([...new Set(got)].filter((u) => u.startsWith('/v5/lemon/')), ['/v5/lemon/wave.png'], '다른 캐릭터의 얼굴은 고르는 창을 열 때 받는다');
    // 아직 없는 기능의 단추는 화면에 없다
    const words = await p.locator('body').innerText(); for (const w of ['안무 담기', '꾸미기', '폰으로 보내기', '내 춤 ', '옆 사람들', '원본과 나란히']) assert.ok(!words.includes(w), w);
    const at = (s, k) => p.locator(s).getAttribute(k); await sheet('dance');
    await tap('#slow'); assert.equal(await at('#slow', 'aria-pressed'), 'true'); await tap('#flip'); assert.equal(await at('#flip', 'aria-pressed'), 'true');
    await tap('#play'); const held = await p.evaluate(() => dance.t); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => dance.t), held, '멈추면 춤이 선다'); assert.equal(await at('#play', 'aria-label'), '재생');
    await p.locator('#seek').evaluate((e) => { e.value = 500; e.dispatchEvent(new Event('input', { bubbles: true })); }); assert.ok(Math.abs(await p.evaluate(() => dance.t / dance.M.dur) - .5) < .01); await tap('#play'); await moves(p);
    await tap('#crew'); await p.locator('#crewN').fill('3'); await p.locator('#crewN').press('Enter'); await until(p, () => dance.dolls.length === 3); assert.equal(await p.evaluate(() => new Set(dance.dolls.map((d) => d.kind)).size), 3, '다 다르게'); await tap('#mix'); assert.equal(await p.evaluate(() => new Set(dance.dolls.map((d) => d.kind)).size), 1);
    await sheet('view'); for (const v of ['side', 'back', 'top', 'seat', 'near', 'pov', 'spin', 'front']) { await tap('#views [data-v=' + v + ']'); assert.equal(await at('#views [data-v=' + v + ']', 'aria-pressed'), 'true'); }
    if (phone) await sheet('stage'); else await tap('#stageO'); assert.equal(await p.locator('#stageP button').count(), 15); assert.equal(await p.locator('#stageP i').evaluateAll((l) => l.filter((i) => i.style.background.includes('url(')).length), 14);
    for (const n of SLOW ? [2] : [13, 14, 2]) { await p.locator('#stageP button').nth(n).evaluate((b) => b.click()); await moves(p); }
    if (phone) await sheet('who'); await tap('#castO'); assert.equal(await p.locator('#friends .kds button').count(), 12);
    const small = await p.locator('button:visible,input:visible').evaluateAll((l) => l.map((e) => [e.id || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([n]) => n)); assert.deepEqual(small, [], '누름 칸 44px');
    const kinds = await p.locator('#friends .kds button').evaluateAll((l) => l.map((b) => b.dataset.k));
    for (const k of SLOW ? kinds.filter((_, i) => i % 4 === 1) : kinds) { await p.locator('#friends [data-k=' + k + ']').click(); assert.equal(await p.evaluate(() => dance.kind), k); await moves(p); }
    await p.locator('#friends [data-k=heart]').click(); await p.locator('#friends .fh button').click();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // 고른 것은 이 기기에서 기억한다
    const room = await p.evaluate(() => dance.room); await p.reload(); await ready(p); assert.deepEqual(await p.evaluate(() => [dance.kind, dance.room]), ['heart', room]);
    await open('?who=ice'); await ready(p); await until(p, () => dance.kind === 'ice');
    assert.deepEqual(errors, []); assert.deepEqual(out, [], '바깥으로 나가는 요청이 없다'); assert.deepEqual([...new Set(got)].filter((u) => /\.(data|mp4|wasm)$|crowd|pose/.test(u)), []); await ctx.close();
  }
});

test('#3376 따라 하기: 화면을 떠나면 그리기와 소리가 멈추고, 돌아오면 이어진다', opts(120000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, open } = await visitor(browser, origin); await open(); await ready(p);
  await p.locator('#stageO').click(); await p.locator('#stageP button').nth(13).evaluate((b) => b.click()); await p.locator('#cv').click({ position: { x: 200, y: 300 } }); await until(p, () => NightBeat.on && NightBeat.state === 'running');
  const hide = (v) => p.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide(true); assert.equal(await p.evaluate(() => NightBeat.on), false); const a = await p.evaluate(() => dance.t); await p.waitForTimeout(400); assert.equal(await p.evaluate(() => dance.t), a, '가려진 동안 그리지 않는다');
  await hide(false); await moves(p); await until(p, () => NightBeat.on);
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))); await still(p); await until(p, () => !NightBeat.on && NightBeat.state === 'suspended');
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))); await moves(p); assert.equal(await p.evaluate(() => NightBeat.on), true);
  // 닫기: 열린 창이 있으면 그 창부터, 없으면 5.1 로
  await p.locator('#castO').click(); await p.locator('#out').click(); assert.equal(await p.locator('#friends').isVisible(), false); await p.locator('#out').click(); await p.waitForURL(/\/v51\/$/); assert.deepEqual(errors, []);
});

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
    const { ctx, p, errors, open } = await visitor(browser, origin, { width, height: 844 }); await open(); await ready(p); await p.locator('#helpB').click(); await p.locator('.g11').waitFor(); assert.equal(await p.locator('.g11 details').count(), 5); assert.ok(!/안무 담기|꾸미기|보내기/.test(await p.locator('.g11').innerText()));
    assert.equal(await p.locator('.g11 :is(button,summary)').evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().height < 43.5).length), 0); await p.goBack(); await until(p, () => !document.querySelector('.g11')); assert.match(p.url(), /\/v51\/dance\/$/); await moves(p);
    await p.locator('#helpB').click(); await p.locator('.g11').waitFor(); await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('.g11') && !history.state?.guide); assert.deepEqual(errors, []); await ctx.close();
  }
  const { p, got } = await visitor(browser, origin); await p.goto(origin + '/v51/', { waitUntil: 'load' }); await until(p, () => typeof Store === 'object' && document.readyState === 'complete'); await p.waitForTimeout(1500); assert.deepEqual(got.filter((u) => u.startsWith('/v51/dance/')), []);
});

test('#3376 대문의 따라 하기 시연: 다가가기 다음에 예시 춤으로 돌며 사람 수 · 캐릭터 · 무대가 바뀌고, 멈춤이 듣고, 이 기기에 아무것도 남기지 않으며, 그릴 수 없으면 넘어간다', opts(180000), async (t) => {
  const { browser, origin } = await start(t);
  const open = async (before) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 860 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await ctx.route(/^https:/, (r) => r.abort()); await p.addInitScript(() => localStorage.setItem('lt72.lang', 'ko')); if (before) await p.addInitScript(before);
    await p.goto(origin + '/v51/', { waitUntil: 'load' }); await p.waitForFunction(() => { const d = document.getElementById('door'); return document.documentElement.classList.contains('up') && !d.hidden && !!d.shadowRoot?.getElementById('seatShow'); }, null, { timeout: 20000 });
    const see = () => p.evaluate(() => document.getElementById('door').shadowRoot.getElementById('seatShow').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await see(); await p.waitForFunction(() => document.getElementById('door').shadowRoot.getElementById('seatShow').shadowRoot, null, { timeout: 15000 }); await see();
    const box = p.locator('#door #seatShow'); await box.locator('.tour.live').waitFor({ timeout: 20000 }); return { ctx, p, errors, box };
  };
  const a = await open(), { p, box } = a;
  assert.deepEqual(await box.locator('.tourTabs button').allTextContents(), ['다가가기', '따라 하기'], '아직 없는 이해하기는 두지 않는다');
  await box.locator('.tourTabs button').nth(1).click(); await p.waitForFunction(() => [...document.getElementById('door').shadowRoot.getElementById('seatShow').shadowRoot.querySelectorAll('iframe')].some((f) => f.contentWindow?.dance?.M), null, { timeout: 40000 });
  const f = p.frames().find((x) => /\/v51\/dance\//.test(x.url()));
  await f.waitForFunction(() => window.dance.crew === 5, null, { timeout: 20000 }); assert.equal(await f.locator('#demoBar .on').innerText(), '여러 명도 한 번에'); assert.equal(await f.locator('#bottom').isVisible(), false);
  await f.waitForFunction(() => window.dance.kind !== 'wave' && document.querySelector('#demoBar .on')?.textContent === '캐릭터도 내 마음대로', null, { timeout: 20000 });
  await box.locator('.tourCtl .main').click(); await f.waitForFunction(() => !window.dance.playing, null, { timeout: 5000 }); await box.locator('.tourCtl .main').click(); await f.waitForFunction(() => window.dance.playing, null, { timeout: 5000 });
  await f.waitForFunction(() => window.dance.room !== 'slate' && document.querySelector('#demoBar .on')?.textContent === '무대도 내 마음대로', null, { timeout: 30000 });
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lt72.dance.'))), [], '고른 것이 남지 않는다'); assert.deepEqual(a.errors, []); await a.ctx.close();
  const b = await open(() => { const was = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...x) { return /webgl/.test(k) ? null : was.call(this, k, ...x); }; });
  await b.box.locator('.tourTabs button').nth(1).click(); await b.box.locator('.tour[data-k=vip]').waitFor({ timeout: 15000 }); assert.deepEqual(b.errors, []); await b.ctx.close();
});
