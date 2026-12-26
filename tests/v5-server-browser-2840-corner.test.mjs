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

test('글자를 200%로 키워도 아래 메뉴 이름이 잘리지 않고, 보통 크기는 그대로다', opt, async (t) => {
  const x = await start(t), { p } = x; await x.login(p);
  const row = () => p.evaluate(() => [...document.querySelectorAll('#menu button')].filter((b) => b.checkVisibility()).map((b) => { const s = b.querySelector('span'), r = s.getBoundingClientRect(), c = b.getBoundingClientRect(), i = b.querySelector('i').getBoundingClientRect(); return { font: getComputedStyle(s).fontSize, inline: s.getAttribute('style') || '', fits: r.bottom <= innerHeight && i.top >= c.top - 1 && r.left >= c.left - 1 && r.right <= c.right + 1 }; }));
  for (const c of await row()) { assert.equal(c.font, '12px'); assert.equal(c.inline, ''); assert.ok(c.fits); }
  await p.addStyleTag({ content: '#menu button,#menu .add,#menu span{font-size:24px!important}' });      // 브라우저가 글자만 두 배로 키운 화면
  await p.waitForTimeout(400); for (const c of await row()) { assert.ok(c.fits, JSON.stringify(c)); assert.ok(parseFloat(c.font) >= 16, c.font); }
});
