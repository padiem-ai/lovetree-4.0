// 러브트리 5.1: 로그인을 끝내지 못했을 때의 안내(app.js), 구석 친구의 자리(limo.js), 큰 글자의 아래 메뉴(calm.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const opt = { skip: REQUIRE ? false : skip, timeout: 60000 };
const A = 'subject-a';
const key = (n) => 'ownerK' + String(n).padStart(5, '0');
const cell = (n, memo = '') => ({ id: 'dQw4w9WgXcQ', momentKey: key(n), start: 0, hit: 0, end: 60, whole: true, out: false, note: '', memo, shape: '', vertical: false, videoTitle: '영상 ' + n });
const draft = (...moments) => ({ name: '내 트리', skin: '', moments, looks: {}, loose: [] });

async function start(t, more = {}) {
  const server = await startV5Server({ root: SITE, people: [], ...more }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); localStorage.setItem('lt72.how.all', '1'); } catch {} });
  const errors = [], tab = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e))); p.setDefaultTimeout(8000); return p; };
  const go = async (p, path = '/v51/') => { await p.goto(server.origin + path); await p.waitForFunction(() => document.documentElement.classList.contains('up') || !!document.querySelector('#agree[open]')); };
  const login = (p, as = A) => go(p, '/auth/login?as=' + as + '&next=' + encodeURIComponent('/v51/'));
  return { server, go, login, errors, p: await tab() };
}

test('로그인을 취소하거나 끝내지 못하고 돌아오면 한 줄로 알리고 주소에서 걷는다', opt, async (t) => {
  const x = await start(t), { p } = x;
  for (const [why, text] of [['cancel', '로그인을 취소했어요.'], ['1', '로그인하지 못했어요. 다시 로그인해 주세요.']]) {
    await x.go(p, '/v51/?loginNotice=' + why); await p.locator('#toast', { hasText: text }).waitFor(); assert.equal(new URL(p.url()).search, '');
    await p.locator('#toast button').tap(); await p.locator('#join[open]').waitFor(); assert.equal(await p.locator('#toast', { hasText: text }).isVisible(), false);
  }
  await x.go(p); assert.equal(await p.locator('#toast:popover-open').count(), 0); assert.deepEqual(x.errors, []);
});

// 구석 친구의 상자와 겹치는, 눈에 보이는 단추 · 입력 칸 · 링크
const under = (p) => p.evaluate(() => {
  const b = document.getElementById('limoBall'); if (!b.checkVisibility()) return { hidden: true, over: [] };
  const r = b.getBoundingClientRect(), over = new Set(); b.style.pointerEvents = 'none';
  for (let x = r.left + 1; x < r.right; x += 4) for (let y = r.top + 1; y < r.bottom; y += 4) { let e = document.elementFromPoint(x, y); while (e?.shadowRoot?.elementFromPoint(x, y) && e.shadowRoot.elementFromPoint(x, y) !== e) e = e.shadowRoot.elementFromPoint(x, y); const hit = e?.closest('button,a[href],input,textarea,select'); if (hit) over.add(hit.id || hit.className || hit.textContent.trim()); }
  b.style.pointerEvents = ''; return { hidden: false, x: b.offsetLeft, y: b.offsetTop, bottom: r.bottom, over: [...over] };
});
test('구석 친구는 단추 · 입력 칸 · 링크를 덮지 않고, 화면을 미는 동안 옮겨 다니지 않는다', opt, async (t) => {
  const x = await start(t), { p } = x;
  await x.login(p); await p.evaluate(async (d) => { Store.setDraft(d); await Store.plantDraft(); }, draft(cell(1, '가'), cell(2, '나'))); const id = (await x.server.workspace(A)).doc.trees[0].id, seen = [];
  for (const [w, h] of [[390, 844], [360, 640], [390, 504]]) for (const path of ['/v51/tree?t=' + id, '/v51/', '/v51/space']) {
    await p.setViewportSize({ width: w, height: h }); await x.go(p, path); await p.waitForTimeout(900);
    for (let i = 0; i < 4; i++) {
      const at = await under(p); seen.push(at.hidden); assert.deepEqual(at.over, [], `${w}x${h} ${path} ${i}`); if (!at.hidden) assert.ok(at.bottom <= h);
      const places = await p.evaluate(async () => { const box = [document.scrollingElement, ...document.querySelectorAll('main,section,div')].find((e) => e.checkVisibility() && e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)) || document.scrollingElement, b = document.getElementById('limoBall'), out = new Set(); for (let k = 0; k < 6; k++) { box.scrollBy(0, 20); await new Promise((r) => requestAnimationFrame(r)); if (b.checkVisibility()) out.add(b.offsetLeft + ',' + b.offsetTop); } return out.size; });
      assert.ok(places <= 1, '미는 동안 한 자리'); await p.waitForTimeout(450);
    }
  }
  assert.ok(seen.some((v) => !v), '빈자리가 있으면 나온다'); assert.deepEqual(x.errors, []);
});

test('#3376 알림말: 되돌리기 단추 하나와 6초, 보통은 2.3초, 직접 정한 시간만큼 뜬다', opt, async (t) => {
  const x = await start(t), { p } = x; await x.login(p);
  const got = await p.evaluate(() => {
    const t = document.getElementById('toast'), orig = window.setTimeout.bind(window), seen = [], out = {};
    window.setTimeout = (fn, ms, ...a) => { seen.push(ms); return orig(fn, ms, ...a); };
    try {
      let hit = 0; LT.toast('지웠어요', ['되돌리기', () => { hit += 1; }]);
      out.actMs = seen.at(-1); out.actText = t.firstChild.nodeValue; out.actButton = t.querySelector('button')?.textContent; out.actButtons = t.querySelectorAll('button').length;
      t.querySelector('button').click(); out.action = hit ? 'hit' : 'miss'; out.closed = !t.matches(':popover-open');
      LT.toast('저장했어요'); out.plainMs = seen.at(-1); out.plainButtons = t.querySelectorAll('button').length;
      LT.toast('기다려 주세요', null, 3000); out.customMs = seen.at(-1);
    } finally { window.setTimeout = orig; }
    return out;
  });
  assert.deepEqual(got, { actMs: 6000, actText: '지웠어요', actButton: '되돌리기', actButtons: 1, action: 'hit', closed: true, plainMs: 2300, plainButtons: 0, customMs: 3000 });
  assert.deepEqual(x.errors, []);
});

test('#3376 기다리는 화면: 트리와 러비는 11판 로더(레몬 얼굴 일곱·점 일곱)를 보여 주고, 러비 [팔로우 중]이 비면 찾은 것이 없다고 알린다', opt, async (t) => {
  const x = await start(t), { p } = x; await x.login(p);
  const shape = (sel) => p.evaluate((sel) => { const b = document.querySelector(sel), imgs = [...b.querySelectorAll('img')], dots = [...b.querySelectorAll('.llDots i')]; return { role: b.getAttribute('role'), label: b.getAttribute('aria-label'), faces: imgs.length, lemons: imgs.every((i) => /^\/v5\/lemon\/[a-z]+\.png$/.test(i.getAttribute('src'))), shown: imgs.filter((i) => !i.hidden).length, shownLoaded: imgs.filter((i) => !i.hidden && i.naturalWidth > 0).length, dots: dots.length, on: dots.filter((i) => i.classList.contains('on')).length }; }, sel);
  let releaseTree; const treeGate = new Promise((ok) => { releaseTree = ok; });
  const hold = async (r) => { await treeGate; return r.continue(); };
  await p.route('**/api/**', hold);
  await p.evaluate(() => LT.go('/trees'));
  await p.locator('#trBody .ltLoad').waitFor({ timeout: 5000 });
  assert.deepEqual(await shape('#trBody .ltLoad'), { role: 'status', label: '불러오는 중', faces: 7, lemons: true, shown: 1, shownLoaded: 1, dots: 7, on: 1 });
  releaseTree(); await p.locator('#trBody .ltLoad').waitFor({ state: 'detached', timeout: 10000 }); await p.unroute('**/api/**', hold);
  let releaseLove; const loveGate = new Promise((ok) => { releaseLove = ok; });
  const holdLove = async (r) => { await loveGate; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ lovees: [{ handle: 'tester_b', followers: 2, trees: 1 }] }) }); };
  await p.route('**/api/v5/lovees', holdLove);
  await p.evaluate(() => LT.go('/lovees'));
  await p.locator('#lvBody .ltLoad').waitFor({ timeout: 5000 });
  assert.deepEqual(await shape('#lvBody .ltLoad'), { role: 'status', label: '불러오는 중', faces: 7, lemons: true, shown: 1, shownLoaded: 1, dots: 7, on: 1 });
  const siftBox = await p.locator('#loveesPage > .sift').evaluate((s) => ({ width: s.getBoundingClientRect().width, clip: getComputedStyle(s).clipPath })); assert.ok(siftBox.width <= 1 && siftBox.clip.includes('50%'), '기다리는 동안 거르는 줄을 보이지 않는다 — ' + JSON.stringify(siftBox));
  releaseLove();
  await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 10000 });
  await p.locator('#lvSort [data-k="mine"]').click();
  await p.locator('#lvBody .brNone strong').waitFor({ timeout: 5000 });
  assert.deepEqual(await p.evaluate(() => { const none = document.querySelector('#lvBody .brNone'); return [none.querySelector('strong').textContent, none.querySelector('img').getAttribute('src'), none.querySelectorAll('button').length]; }), ['찾은 것이 없어요', '/v5/lemon/wave.png', 0]);
  assert.deepEqual(x.errors, []);
});

test('글자를 200%로 키워도 아래 메뉴 이름이 잘리지 않고, 보통 크기는 그대로다', opt, async (t) => {
  const x = await start(t), { p } = x; await x.login(p);
  const row = () => p.evaluate(() => [...document.querySelectorAll('#menu button')].filter((b) => b.checkVisibility()).map((b) => { const s = b.querySelector('span'), r = s.getBoundingClientRect(), c = b.getBoundingClientRect(), i = b.querySelector('i').getBoundingClientRect(); return { font: getComputedStyle(s).fontSize, inline: s.getAttribute('style') || '', fits: r.bottom <= innerHeight && i.top >= c.top - 1 && r.left >= c.left - 1 && r.right <= c.right + 1 }; }));
  for (const c of await row()) { assert.equal(c.font, '12px'); assert.equal(c.inline, ''); assert.ok(c.fits); }
  await p.addStyleTag({ content: '#menu button,#menu .add,#menu span{font-size:24px!important}' });      // 브라우저가 글자만 두 배로 키운 화면
  await p.waitForTimeout(400); for (const c of await row()) { assert.ok(c.fits, JSON.stringify(c)); assert.ok(parseFloat(c.font) >= 16, c.font); }
});
