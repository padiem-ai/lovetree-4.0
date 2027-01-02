// 13판 로고(디자인 확정): 홈 첫 인사(그날 한 번), 2초를 넘는 불러오기의 로고, 움직임 줄이기, 로고를 눌러 친구 고르기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 30000 });      // 컴퓨터가 바쁠 때도 첫 문서가 다 열리기를 기다린다
const up = (p) => until(p, () => document.documentElement.classList.contains('up'));
const APP = /\/v51\/(?:_[0-9a-f]{8}\.)?app\.js/;

// first: 오늘 아직 첫 인사를 보지 않은 사람(화면 시험의 기본값은 '이미 봄')
async function open(x, { width = 1366, calm = false, first = true, member = false, block = false } = {}) {
  const ctx = await x.browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: calm ? 'reduce' : 'no-preference', isMobile: width === 390, hasTouch: width === 390 });
  if (member) await ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: x.server.origin }]);
  await ctx.addInitScript(([first, block]) => {
    try {
      localStorage.setItem('lt72.lang', 'ko');
      localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } }));      // 가입 뒤 처음 고르기 창(맨 위 층)은 이미 지난 사람
      // 아직 안 본 사람은 지난 날짜로 둔다(비워 두면 안쪽 문서가 화면 시험의 기본값을 다시 적는다)
      if (first && window === top && !sessionStorage.getItem('t.first')) { sessionStorage.setItem('t.first', '1'); localStorage.setItem('lt72.hello13', '2000-01-01'); }
      // 로고가 처음 나온 때(문서를 연 뒤 ms). 기다린 시간은 시험의 쉼이 아니라 문서 안의 시계로 잰다
      new MutationObserver((list, seen) => { if (document.querySelector('.llLogo')) { window.__logoAt = performance.now(); seen.disconnect(); } }).observe(document, { subtree: true, childList: true });
    } catch {}
    if (block) Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } });
  }, [first, block]);
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, p, errors, go: (path, waitUntil = 'load') => p.goto(x.server.origin + path, { waitUntil }) };
}
const hello = (p) => p.locator('#hello13');
const moving = async (p, sel) => { const at = () => p.evaluate((sel) => document.querySelector(sel)?.innerHTML, sel), a = await at(); await p.waitForTimeout(250); return a !== await at(); };

test('홈 첫 인사는 그날 한 번만 나오고, 누르면 바로 닫히며, 누르지 않아도 스스로 닫힌다', OPT, async (t) => {
  const x = await start(t);
  for (const [width, member] of [[1366, false], [390, true]]) {
    const dev = await open(x, { width, member }), { p } = dev;
    await dev.go('/v51/');
    await hello(p).locator('svg').waitFor({ timeout: 5000 });
    const box = await hello(p).evaluate((b) => { const r = b.getBoundingClientRect(), s = b.querySelector('svg').getBoundingClientRect(); return { cover: [r.width, r.height], inside: s.left >= 0 && s.right <= innerWidth && s.top >= 0 && s.bottom <= innerHeight, top: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('#hello13') === b }; });
    assert.deepEqual(box, { cover: [width, width === 390 ? 844 : 900], inside: true, top: true }, width + ': 화면을 덮고 로고는 화면 안');
    await hello(p).click({ position: { x: 10, y: 200 } });
    await hello(p).waitFor({ state: 'detached', timeout: 2000 });
    assert.equal(await p.evaluate(() => location.pathname), '/v51/', width + ': 누른 것은 아래 화면에 닿지 않는다');
    await dev.go('/v51/'); await up(p); await p.waitForTimeout(500);
    assert.equal(await hello(p).count(), 0, width + ': 같은 날에는 다시 나오지 않는다');
    // 어제 본 사람은 오늘 다시 본다. 누르지 않으면 움직임이 끝난 뒤 스스로 닫힌다
    await p.evaluate(() => localStorage.setItem('lt72.hello13', '2000-01-01'));
    await dev.go('/v51/?lang=ko'); await hello(p).waitFor({ timeout: 5000 });
    await hello(p).waitFor({ state: 'detached', timeout: 11000 });
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
  // 첫 인사 중에 재생 화면이 보이게 되면 바로 비켜 선다
  const film = await open(x), { p } = film;
  await film.go('/v51/'); await hello(p).locator('svg').waitFor({ timeout: 5000 });
  await p.evaluate(() => { const f = document.createElement('iframe'); f.src = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'; f.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:200px'; document.body.append(f); });
  await hello(p).waitFor({ state: 'detached', timeout: 1000 });
});

test('다른 화면이나 공유 주소로 바로 들어오면, 또는 [들어오면 바로 쇼츠]면 첫 인사가 없고, 저장이 막혀도 홈은 열린다', OPT, async (t) => {
  const x = await start(t);
  for (const path of ['/v51/moments', '/v51/tree?g=s3', '/v51/door', '/v51/?do=share', '/v51/?v=dQw4w9WgXcQ', '/v51/#share']) {
    const dev = await open(x, { member: true }), { p } = dev;
    await dev.go(path); await up(p); await p.waitForTimeout(500);
    assert.equal(await hello(p).count(), 0, path);
    assert.equal(await p.evaluate(() => localStorage.getItem('lt72.hello13')), '2000-01-01', path + ': 홈의 첫 인사는 아직 남아 있다');
    await dev.ctx.close();
  }
  const shorts = await open(x, { member: true });
  await shorts.ctx.addInitScript(() => { localStorage.setItem('lt72.shortsAt', 'first'); });
  await shorts.go('/v51/'); await up(shorts.p); await shorts.p.waitForTimeout(500);
  assert.equal(await hello(shorts.p).count(), 0, '재생 화면으로 바로 가는 사람');
  await shorts.ctx.close();
  const blocked = await open(x, { block: true }), { p } = blocked;
  await blocked.go('/v51/'); await until(p, () => !document.getElementById('door').hidden); await p.waitForTimeout(500);
  assert.deepEqual([await hello(p).count(), await p.locator('#boot').isVisible()], [0, false], '저장을 못 써도 홈이 열린다');
});

test('불러오기 로고는 2초를 넘을 때만 나오고, 다 불러오면 없어지며 움직임도 멈춘다. 확정한 두 모양이 번갈아 나온다', OPT, async (t) => {
  const x = await start(t);
  for (const width of [1366, 390]) {
    // 첫 문서를 받는 동안
    const dev = await open(x, { width, first: false }), { p } = dev;
    let release; const gate = new Promise((ok) => { release = ok; });
    await p.route(APP, async (r) => { await gate; return r.continue(); });
    await dev.go('/v51/', 'commit');
    await p.locator('#boot .llLogo svg').waitFor({ timeout: 15000 });
    assert.ok(await p.evaluate(() => window.__logoAt) >= 2000, width + ': 2초 전에는 없다 ' + await p.evaluate(() => window.__logoAt));
    const box = await p.locator('#boot .llLogo svg').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.width > 200, width + ': ' + JSON.stringify(box));
    assert.equal(await moving(p, '#boot .llLogo'), true, width + ': 움직인다');
    await p.evaluate(() => { window.__logo = document.querySelector('#boot .llLogo'); });
    release();
    await up(p); await p.locator('#boot').waitFor({ state: 'hidden', timeout: 15000 });
    await p.waitForTimeout(200);
    const at = () => p.evaluate(() => window.__logo.innerHTML), a = await at(); await p.waitForTimeout(300);
    assert.equal(await at(), a, width + ': 가려진 뒤에는 움직이지 않는다');

    // 화면 안에서 기다릴 때(LT.loader)
    const put = () => p.evaluate(() => { document.getElementById('logoHold')?.remove(); const hold = document.createElement('div'); hold.id = 'logoHold'; hold.style.cssText = 'position:fixed;inset:80px 0 0;z-index:99'; window.__logoAt = 0; window.__put = performance.now(); hold.append(LT.loader()); document.body.append(hold); new MutationObserver((list, seen) => { if (hold.querySelector('.llLogo')) { window.__logoAt = performance.now(); seen.disconnect(); } }).observe(hold, { subtree: true, childList: true }); });
    const shapes = [];
    for (let i = 0; i < 3; i += 1) {
      await put();
      await p.locator('#logoHold .llLogo svg').waitFor({ timeout: 15000 });
      assert.ok(await p.evaluate(() => window.__logoAt - window.__put) >= 1990, width + ': 2초 전에는 얼굴 일곱 그대로');
      assert.equal(await p.locator('#logoHold .llDots').isVisible(), false);
      shapes.push(await p.locator('#logoHold .llLogo').getAttribute('data-shape'));
    }
    assert.deepEqual([...new Set(shapes)].sort(), ['over', 'tall'], width + ': 확정한 둘만 ' + shapes);
    assert.ok(shapes[0] !== shapes[1] && shapes[0] === shapes[2], width + ': 번갈아 ' + shapes);
    await p.evaluate(() => { window.__logo = document.querySelector('#logoHold .llLogo'); document.getElementById('logoHold').remove(); });
    await p.waitForTimeout(100);
    const b = await at(); await p.waitForTimeout(300);
    assert.equal(await at(), b, width + ': 없어진 뒤에는 움직이지 않는다');
    // 2초 안에 끝나면 로고는 끝내 나오지 않는다
    await p.evaluate(() => { window.__quick = LT.loader(); document.body.append(window.__quick); setTimeout(() => window.__quick.remove(), 800); });
    await p.waitForTimeout(2500);
    assert.equal(await p.evaluate(() => !!window.__quick.querySelector('.llLogo')), false);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('움직임 줄이기를 켜면 첫 인사는 나오지 않고 불러오기 로고는 가만히 있다', OPT, async (t) => {
  const x = await start(t), dev = await open(x, { calm: true }), { p } = dev;
  let release; const gate = new Promise((ok) => { release = ok; });
  await p.route(APP, async (r) => { await gate; return r.continue(); });
  await dev.go('/v51/', 'commit');
  await p.locator('#boot .llLogo svg').waitFor({ timeout: 10000 });
  assert.equal(await moving(p, '#boot .llLogo'), false);
  assert.equal(await p.locator('#boot .llLogo').evaluate((e) => getComputedStyle(e).animationName), 'none');
  assert.equal(await hello(p).count(), 0);
  release(); await up(p); await p.waitForTimeout(500);
  assert.equal(await hello(p).count(), 0);
  assert.deepEqual(dev.errors, []);
});

test('맨 윗줄은 가만한 로고 얼굴이고, 눌러 친구를 고르면 그 친구 얼굴, 랜덤이면 다시 로고 얼굴', OPT, async (t) => {
  const x = await start(t);
  for (const width of [1366, 390]) {
    const dev = await open(x, { width, first: false, member: true }), { p } = dev, img = p.locator('#homeTop .logo img');
    await dev.go('/v51/'); await up(p);
    await until(p, () => document.querySelector('#homeTop .logo img').naturalWidth > 0);
    const look = () => img.evaluate((i) => ({ src: i.getAttribute('src').slice(0, 24), h: Math.round(i.getBoundingClientRect().height), top: getComputedStyle(i).translate, turn: getComputedStyle(i).transform }));
    assert.deepEqual(await look(), { src: '/v51/icons/logo-mark.svg', h: width === 390 ? 31 : 35, top: '0px -7px', turn: 'none' }, width + ': 로고 얼굴');
    assert.equal(await moving(p, '#homeTop .logo'), false);
    // 대문의 친구가 색을 바꿔 보여 줘도 골라 두지 않은 사람의 로고 얼굴은 그대로다
    await p.evaluate(() => { const i = document.querySelector('#homeTop .logo img'); window.__faces = []; new MutationObserver(() => window.__faces.push(i.getAttribute('src'))).observe(i, { attributes: true, attributeFilter: ['src'] }); });
    const first = await p.evaluate(() => Brand.now);
    await until(p, (id) => document.documentElement.dataset.brand !== id, first);
    assert.equal(await p.evaluate(() => window.__faces.every((s) => s === '/v51/icons/logo-mark.svg')), true, width + ': 가만한 로고');
    await until(p, () => !document.getElementById('door').shadowRoot.querySelector('.pull9'));
    await p.locator('#brandToggle').click();
    assert.equal(await p.locator('#brandChoices button').count(), 8, width + ': 친구 일곱과 랜덤');
    await p.locator('#brandChoices button[data-friend=laugh]').click();
    const picked = await look();
    assert.deepEqual([picked.src, picked.top, await p.evaluate(() => [Brand.pin, Brand.now])], ['data:image/svg+xml,%3Csv', 'none', ['laugh', 'laugh']], width + ': 고른 친구 얼굴');
    await p.locator('#brandToggle').click();
    await p.locator('#brandChoices button[data-friend=""]').click();
    assert.equal((await look()).src, '/v51/icons/logo-mark.svg', width + ': 랜덤이면 로고 얼굴');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});
