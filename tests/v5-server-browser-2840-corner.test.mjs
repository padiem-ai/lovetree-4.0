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
  // 44px 누름 영역의 위 · 아래 가장자리도 실제로 눌린다(보이는 22px 밖)
  const edge = async (which) => {
    await p.evaluate(() => { window.__hit = 0; LT.toast('지웠어요', ['되돌리기', () => { window.__hit += 1; }]); });
    return p.locator('#toast button').evaluate((b, which) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'); return { x: r.left + r.width / 2, y: which === 'top' ? r.top + (parseFloat(a.top) || 0) + 1 : r.bottom - (parseFloat(a.bottom) || 0) - 1, top: r.top, bottom: r.bottom }; }, which);
  };
  const topEdge = await edge('top'); assert.ok(topEdge.y < topEdge.top, '누를 자리가 보이는 단추 위 바깥이다');
  await p.mouse.click(topEdge.x, topEdge.y); assert.equal(await p.evaluate(() => window.__hit), 1, '누름 영역 위 가장자리를 눌러도 실행된다');
  const bottomEdge = await edge('bottom'); assert.ok(bottomEdge.y > bottomEdge.bottom, '누를 자리가 보이는 단추 아래 바깥이다');
  await p.touchscreen.tap(bottomEdge.x, bottomEdge.y); assert.equal(await p.evaluate(() => window.__hit), 1, '누름 영역 아래 가장자리를 눌러도 실행된다');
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
  await p.waitForFunction(() => { const i = document.querySelector('#trBody .ltLoad .llFace img:not([hidden])'); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 });
  assert.deepEqual(await shape('#trBody .ltLoad'), { role: 'status', label: '불러오는 중', faces: 7, lemons: true, shown: 1, shownLoaded: 1, dots: 7, on: 1 });
  releaseTree(); await p.locator('#trBody .ltLoad').waitFor({ state: 'detached', timeout: 10000 }); await p.unroute('**/api/**', hold);
  let releaseLove; const loveGate = new Promise((ok) => { releaseLove = ok; });
  const holdLove = async (r) => { await loveGate; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ lovees: [{ handle: 'tester_b', followers: 2, trees: 1 }] }) }); };
  await p.route('**/api/v5/lovees', holdLove);
  await p.evaluate(() => LT.go('/lovees'));
  await p.locator('#lvBody .ltLoad').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => { const i = document.querySelector('#lvBody .ltLoad .llFace img:not([hidden])'); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 });
  assert.deepEqual(await shape('#lvBody .ltLoad'), { role: 'status', label: '불러오는 중', faces: 7, lemons: true, shown: 1, shownLoaded: 1, dots: 7, on: 1 });
  const siftBox = await p.locator('#loveesPage > .sift').evaluate((s) => ({ width: s.getBoundingClientRect().width, clip: getComputedStyle(s).clipPath })); assert.ok(siftBox.width <= 1 && siftBox.clip.includes('50%'), '기다리는 동안 거르는 줄을 보이지 않는다 — ' + JSON.stringify(siftBox));
  releaseLove();
  await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 10000 });
  await p.locator('#lvSort [data-k="mine"]').click();
  await p.locator('#lvBody .brNone strong').waitFor({ timeout: 5000 });
  assert.deepEqual(await p.evaluate(() => { const none = document.querySelector('#lvBody .brNone'); return [none.querySelector('strong').textContent, none.querySelector('img').getAttribute('src'), none.querySelectorAll('button').length]; }), ['찾은 것이 없어요', '/v5/lemon/wave.png', 0]);
  // 1초가 지나기 전에 사라진 로더는 1초마다 얼굴을 바꾸는 반복 작업을 멈춘다
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  const timer = await p.evaluate(() => new Promise((ok) => {
    const set = window.setInterval, clr = window.clearInterval, made = [], cleared = [];
    window.setInterval = (fn, ms, ...a) => { const id = set(fn, ms, ...a); made.push(id); return id; };
    window.clearInterval = (id) => { cleared.push(id); return clr(id); };
    const box = LT.loader(); document.body.append(box); const id = made.at(-1); box.remove();
    setTimeout(() => { window.setInterval = set; window.clearInterval = clr; ok({ id, cleared: cleared.includes(id) }); }, 1300);
  }));
  assert.ok(timer.id, '로더가 반복 작업을 시작한다');
  assert.equal(timer.cleared, true, '로더가 사라지면 반복 작업이 멈춘다');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  // 러비 목록을 처음 불러오다 실패하면 대기 표시를 거두고 다시 시도를 얹는다
  await p.unroute('**/api/v5/lovees');
  await p.route('**/api/v5/lovees', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await x.go(p, '/v51/lovees');
  await p.locator('#lvBody .lvTrouble button').waitFor({ timeout: 10000 });
  const failed = await p.evaluate(() => { const page = document.getElementById('loveesPage'), sift = page.querySelector(':scope > .sift'), body = document.getElementById('lvBody'); return { wait: page.classList.contains('lvWait'), loaders: body.querySelectorAll('.ltLoad').length, siftW: sift.getBoundingClientRect().width, siftClip: getComputedStyle(sift).clipPath, retry: body.querySelector('.lvTrouble button')?.textContent || '' }; });
  assert.equal(failed.wait, false, '처음 실패하면 대기 표시를 거둔다 — ' + JSON.stringify(failed));
  assert.equal(failed.loaders, 0, '대기 그림이 남지 않는다');
  assert.ok(failed.siftW > 1 && !failed.siftClip.includes('50%'), '실패 뒤 거르는 줄이 보인다 — ' + JSON.stringify(failed));
  assert.equal(failed.retry, '다시 시도');
  await p.unroute('**/api/v5/lovees');
  await p.locator('#lvBody .lvTrouble button').click();
  await p.waitForFunction(() => !document.querySelector('#lvBody .lvTrouble') && !document.getElementById('loveesPage').classList.contains('lvWait'), null, { timeout: 10000 });
  await p.locator('#lvSort [data-k="mine"]').click();
  await p.locator('#lvBody .brNone').waitFor({ timeout: 5000 });      // 카드가 없을 때 다시 들어오면 로더가 먼저 선다
  // 실제 목록 응답을 늦춘 채 화면을 옮겼다 돌아온다: 트리 · 러비 각각 이전 로더 반복이 멈추고, 돌아와 응답이 오면 정상으로 보인다
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await p.evaluate(() => {
    const set = window.setInterval, clr = window.clearInterval, made = [], cleared = [];
    window.__ltTimer = { set, clr, made, cleared };
    window.setInterval = (fn, ms, ...a) => { const id = set(fn, ms, ...a); if (ms === 1000) made.push(id); return id; };
    window.clearInterval = (id) => { cleared.push(id); return clr(id); };
  });
  // 트리: 목록 응답을 잡아 둔 채 들어갔다가 다른 화면으로 가고, 다시 돌아와 응답을 풀어 준다
  let releaseTreeBack; const treeGateBack = new Promise((ok) => { releaseTreeBack = ok; }), holdTreeBack = async (r) => { await treeGateBack; return r.continue().catch(() => { }); };
  await p.route('**/api/**', holdTreeBack);
  await p.evaluate(() => LT.go('/trees'));
  await p.locator('#trBody .ltLoad').waitFor({ timeout: 5000 });
  const treeTimer = await p.evaluate(() => window.__ltTimer.made.at(-1));
  assert.ok(treeTimer, '트리 로더가 반복 작업을 시작한다');
  await p.evaluate(() => LT.go('/'));
  await p.waitForFunction(() => document.getElementById('treesPage').hidden, null, { timeout: 3000 });
  await p.waitForTimeout(1300);
  assert.equal(await p.evaluate((id) => window.__ltTimer.cleared.includes(id), treeTimer), true, '다른 화면으로 옮기면 트리 로더의 반복이 멈춘다');
  const beforeTreeBack = await p.evaluate(() => window.__ltTimer.made.length);
  await p.evaluate(() => LT.go('/trees'));
  await p.locator('#trBody .ltLoad').waitFor({ timeout: 5000 });
  await p.waitForFunction((n) => window.__ltTimer.made.length > n, beforeTreeBack, { timeout: 5000 });
  const treeBack = await p.evaluate(() => window.__ltTimer.made.at(-1));
  assert.notEqual(treeBack, treeTimer, '트리로 돌아오면 로더가 새 반복을 시작한다');
  releaseTreeBack();
  await p.locator('#trBody .ltLoad').waitFor({ state: 'detached', timeout: 10000 });
  await p.waitForFunction(() => !document.getElementById('treesPage').hidden && (document.getElementById('trBody').children.length > 0 || !document.getElementById('trNone').hidden), null, { timeout: 10000 });
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate((id) => window.__ltTimer.cleared.includes(id), treeBack), true, '트리 목록이 그려지면 새 로더의 반복도 멈춘다');
  await p.unroute('**/api/**', holdTreeBack);
  // 러비: 러비 목록 응답을 잡아 둔 채 들어갔다가 다른 화면으로 가고, 다시 돌아와 응답을 풀어 준다
  let releaseLoveBack; const loveGateBack = new Promise((ok) => { releaseLoveBack = ok; }), holdLoveBack = async (r) => { await loveGateBack; return r.continue().catch(() => { }); };
  await p.route('**/api/v5/lovees', holdLoveBack);
  await p.evaluate(() => LT.go('/lovees'));
  await p.locator('#lvBody .ltLoad').waitFor({ timeout: 5000 });
  const loveTimer = await p.evaluate(() => window.__ltTimer.made.at(-1));
  assert.ok(loveTimer && loveTimer !== treeBack, '러비 로더가 반복 작업을 시작한다');
  await p.evaluate(() => LT.go('/'));
  await p.waitForFunction(() => document.getElementById('loveesPage').hidden, null, { timeout: 3000 });
  await p.waitForTimeout(1300);
  assert.equal(await p.evaluate((id) => window.__ltTimer.cleared.includes(id), loveTimer), true, '다른 화면으로 옮기면 러비 로더의 반복이 멈춘다');
  const beforeLoveBack = await p.evaluate(() => window.__ltTimer.made.length);
  await p.evaluate(() => LT.go('/lovees'));
  await p.locator('#lvBody .ltLoad').waitFor({ timeout: 5000 });
  await p.waitForFunction((n) => window.__ltTimer.made.length > n, beforeLoveBack, { timeout: 5000 });
  const loveBack = await p.evaluate(() => window.__ltTimer.made.at(-1));
  assert.notEqual(loveBack, loveTimer, '러비로 돌아오면 로더가 새 반복을 시작한다');
  releaseLoveBack();
  await p.locator('#lvBody .ltLoad').waitFor({ state: 'detached', timeout: 10000 });
  await p.waitForFunction(() => !document.getElementById('loveesPage').classList.contains('lvWait') && (document.querySelectorAll('#lvBody .lvOne').length > 0 || !!document.querySelector('#lvBody .brNone')), null, { timeout: 10000 });
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate((id) => window.__ltTimer.cleared.includes(id), loveBack), true, '러비 목록이 그려지면 새 로더의 반복도 멈춘다');
  await p.unroute('**/api/v5/lovees', holdLoveBack);
  await p.evaluate(() => { const t = window.__ltTimer; window.setInterval = t.set; window.clearInterval = t.clr; delete window.__ltTimer; });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(x.errors, []);
});

test('#3376 알림말은 실제 릴 화면에서 영상과 사람 단추를 덮지 않는다(1366·390·390×640)', { ...opt, timeout: 120000 }, async (t) => {
  const share = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z', id = 'treeb', mk = 'treeb-m1', film = 'safeClip0b1';
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, moments: [{ id: mk, videoId: film, shareId: share, treeTitle: 'tree b', title: 'clip b1', note: 'note b1', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const moment = { id: mk, url: 'https://www.youtube.com/watch?v=' + film, title: 'clip b1', note: 'note b1', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null };
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: mk, moments: [moment] }] }, expectedRevision: 0, clientKey: 's2-' + id, requestHash: 'h2-' + id })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: id, shareId: share });
  for (const [w, h] of [[1366, 900], [390, 844], [390, 640]]) {
    const tag = w + '×' + h;
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: w, height: h }, isMobile: w === 390, hasTouch: w === 390, reducedMotion: 'reduce', deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); localStorage.setItem('lt72.how.all', '1'); } catch { } });
    const p = await ctx.newPage(); p.setDefaultTimeout(12000);
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(server.origin + '/auth/login?next=%2Fv51%2F');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a');
    await p.goto(server.origin + '/v51/moments');
    await p.waitForFunction(() => !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length > 0);
    await p.locator('#mmGrid .mCard').first().click();
    await p.waitForFunction(() => !document.getElementById('reel').hidden && typeof Reel !== 'undefined' && !!Reel.now);
    await p.waitForFunction(() => { const f = document.querySelector('#rlSlot iframe'); if (!f) return false; const r = f.getBoundingClientRect(); return r.width > 200 && r.height > 200; }, null, { timeout: 15000 });
    await p.waitForTimeout(500);
    const baseSlot = await p.locator('#rlSlot').boundingBox();
    for (const [name, label, text, ms] of [
      ['되돌리기', '되돌리기', '순간을 지웠어요', 6000],
      ['차단', '다시 보기', '‘tester_b’ 차단했어요. 차단을 풀어도 팔로우는 돌아오지 않아요.', 6000],
      ['보통', '', '저장했어요', 2300],
    ]) {
      await p.evaluate(({ label, text, ms }) => { LT.toast(text, label ? [label, () => { }] : null, ms); }, { label, text, ms });
      await p.waitForTimeout(120);
      const r = await p.evaluate(() => {
        const t = document.getElementById('toast'), a = t.getBoundingClientRect(), s = document.getElementById('rlSlot').getBoundingClientRect(), who = document.getElementById('rlWho').getBoundingClientRect();
        const cross = (x, y) => x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top;
        return { open: (() => { try { return t.matches(':popover-open'); } catch { return false; } })(), inView: a.top >= 0 && a.bottom <= innerHeight && a.left >= 0 && a.right <= innerWidth, overSlot: cross(a, s), overWho: cross(a, who), slot: [s.width, s.height], box: [Math.round(a.left), Math.round(a.top), Math.round(a.width), Math.round(a.height)], who: [Math.round(who.left), Math.round(who.top), Math.round(who.width), Math.round(who.height)] };
      });
      assert.equal(r.open, true, tag + ' ' + name + ': 알림말이 떠 있다');
      assert.equal(r.inView, true, tag + ' ' + name + ' 화면 안 ' + JSON.stringify(r));
      assert.equal(r.overSlot, false, tag + ' ' + name + ': 알림말이 영상을 덮지 않는다 ' + JSON.stringify(r));
      assert.equal(r.overWho, false, tag + ' ' + name + ': 알림말이 사람 단추를 덮지 않는다 ' + JSON.stringify(r));
      assert.ok(r.slot[0] >= 200 && r.slot[1] >= 200, tag + ' ' + name + ' 재생기 크기 ' + JSON.stringify(r.slot));
      await p.evaluate(() => { try { document.getElementById('toast').hidePopover(); } catch { } });
      await p.waitForTimeout(80);
      const back = await p.locator('#rlSlot').boundingBox();
      assert.ok(Math.abs(back.height - baseSlot.height) <= 1 && Math.abs(back.width - baseSlot.width) <= 1, tag + ' ' + name + ': 알림말이 닫히면 재생기 칸이 돌아온다 ' + JSON.stringify([back, baseSlot]));
    }
    assert.deepEqual(errors, [], tag + ' 화면 오류 0');
    await ctx.close();
  }
});

test('글자를 200%로 키워도 아래 메뉴 이름이 잘리지 않고, 보통 크기는 그대로다', opt, async (t) => {
  const x = await start(t), { p } = x; await x.login(p);
  const row = () => p.evaluate(() => [...document.querySelectorAll('#menu button')].filter((b) => b.checkVisibility()).map((b) => { const s = b.querySelector('span'), r = s.getBoundingClientRect(), c = b.getBoundingClientRect(), i = b.querySelector('i').getBoundingClientRect(); return { font: getComputedStyle(s).fontSize, inline: s.getAttribute('style') || '', fits: r.bottom <= innerHeight && i.top >= c.top - 1 && r.left >= c.left - 1 && r.right <= c.right + 1 }; }));
  for (const c of await row()) { assert.equal(c.font, '12px'); assert.equal(c.inline, ''); assert.ok(c.fits); }
  await p.addStyleTag({ content: '#menu button,#menu .add,#menu span{font-size:24px!important}' });      // 브라우저가 글자만 두 배로 키운 화면
  await p.waitForTimeout(400); for (const c of await row()) { assert.ok(c.fits, JSON.stringify(c)); assert.ok(parseFloat(c.font) >= 16, c.font); }
});
