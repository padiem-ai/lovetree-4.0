// #2840 (2 연결) 러브트리 5.1 화면 시험 — 대문.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 대문이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, VIDEO, REQUIRE, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3063 5.1 대문: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    await dev.go('/v51/door');
    await dev.p.waitForFunction(() => typeof Door === 'object' && document.documentElement.classList.contains('up') && !document.getElementById('door').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(250);
    const got = await dev.p.evaluate(() => ({ door: !document.getElementById('door').hidden, home: document.getElementById('myhome').hidden, shadow: !!document.getElementById('door').shadowRoot }));
    assert.deepEqual(got, { door: true, home: true, shadow: true }, width + ': 5.1 대문이 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 대문 콘솔 오류 0');
    await dev.ctx.close();
  }
});

// ================= #3063 대문(손님의 첫 화면) =================
const front = (p) => p.waitForFunction(() => { const d = document.getElementById('door'); return document.documentElement.classList.contains('up') && !d.hidden && !!d.shadowRoot?.querySelector('#shapeGrid')?.shadowRoot; }, null, { timeout: 20000 });
// 화면을 한 폭씩 내려 가까이 온 것까지 모두 그리게 한다.
const walk = async (p) => { const end = await p.evaluate(() => document.getElementById('door').scrollHeight); for (let y = 0; y < end; y += 500) { await p.evaluate((y) => { document.getElementById('door').scrollTop = y; }, y); await p.waitForTimeout(60); }
  await p.waitForFunction(() => [...document.getElementById('door').shadowRoot.querySelector('#shapeGrid').shadowRoot.querySelectorAll('li')].every((x) => x.classList.contains('ready')), null, { timeout: 20000 }); };
// 대문 전체: 화면 밖으로 나간 것 · 44px 못 되는 누름 칸 · 대비 4.5 못 되는 글
const audit = (p) => p.evaluate(() => {
  const door = document.getElementById('door'), W = innerWidth, wide = [], small = [], faint = [];
  const rgb = (s) => { const m = s.match(/[\d.]+/g).map(Number); return /^color\(srgb/.test(s) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const under = (e) => { const list = []; for (let n = e; n; n = n.assignedSlot || n.parentElement || n.getRootNode().host) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none' && /url|gradient/.test(s.backgroundImage)) return null; const c = rgb(s.backgroundColor); if (c[3]) list.push(c); if (c[3] === 1) break; } return list.reverse().reduce((a, c) => over(c, a), [255, 255, 255, 1]); };
  const go = (root) => { for (const e of root.querySelectorAll('*')) {
    if (e.shadowRoot && e.id === 'shapeGrid') go(e.shadowRoot);
    if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('.sky,[inert],.friendsRow')) continue;
    const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
    if (!e.closest('#piles,#growing') && (b.right > W + 1 || b.left < -1)) wide.push(e.tagName + '#' + e.id + '.' + (e.className.baseVal ?? e.className));
    if (e.closest('#growing')) continue;
    if (e.matches('button,a')) { let w = b.width, h = b.height; const a = getComputedStyle(e, '::after'); if (a.content !== 'none' && a.position === 'absolute') { w = Math.max(w, parseFloat(a.width) || 0); h = Math.max(h, parseFloat(a.height) || 0); } if (w < 43.5 || h < 43.5) small.push((e.id || e.className || e.textContent.trim()) + ' ' + w.toFixed(0) + 'x' + h.toFixed(0)); }
    const said = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!said) continue;
    const back = under(e); if (!back) continue; const s = getComputedStyle(e), ink = over(rgb(s.color), back), [hi, lo] = [lum(ink), lum(back)].sort((x, y) => y - x), ratio = (hi + .05) / (lo + .05);
    if (ratio < 4.5) faint.push(e.textContent.trim().slice(0, 14) + ' ' + ratio.toFixed(2));
  } };
  go(door.shadowRoot); const foot = document.getElementById('myDataFoot'); if (foot) go({ querySelectorAll: () => foot.querySelectorAll('*') });
  return { wide: [...new Set(wide)], small: [...new Set(small)], faint: [...new Set(faint)], over: Math.max(door.scrollWidth - door.clientWidth, document.documentElement.scrollWidth - W) };
});

test('#3063 5.1 손님 첫 화면은 대문이다: 오늘의 트리 · 16칸 · 같이 놀아요 · 추천, 일곱 너비에서 넘침 0 · 44px · 대비 4.5, 화면 밖 그림은 나중에', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const theme of ['dark', 'light']) {
    const g = await page(browser, server.origin, { width: 390, theme });
    const pics = []; g.p.on('request', (r) => { if (/ytimg\.com\/vi/.test(r.url())) pics.push(r.url()); });
    await g.go('/v51/'); await front(g.p); await g.p.waitForTimeout(700);
    if (theme === 'dark') {
      const near = pics.length;
      const far = await g.p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return { drawn: r.querySelector('#shapeGrid').shadowRoot.querySelectorAll('.shrink > *').length, grown: r.querySelectorAll('#growing > *').length, eager: [...r.querySelectorAll('#piles img, #playGrid .pic .frame img')].filter((i) => i.loading !== 'lazy').length }; });
      assert.deepEqual(far, { drawn: 0, grown: 0, eager: 0 }, '첫 화면에서는 16칸 · 큰 나무를 그리지 않고, 줄의 그림은 나중에 부른다');
      await walk(g.p); assert.ok(pics.length > near, '내려가면 그때 그림을 부른다: ' + near + ' → ' + pics.length);
    }
    const said = await g.p.evaluate(() => { const r = document.getElementById('door').shadowRoot, s = r.querySelector('#shapeGrid').shadowRoot; return {
      header: document.getElementById('homeTop').getClientRects().length > 0, mast: r.querySelector('#mast').getClientRects().length, menu: r.querySelector('#friends').getClientRects().length,
      tiles: [...s.querySelectorAll('li')].map((x) => x.dataset.view), names: s.querySelectorAll('li > b').length, plays: r.querySelectorAll('.playCard').length,
      marks: [r.querySelectorAll('#piles .pile').length, r.querySelectorAll('#piles .rec').length], reel: r.querySelector('#reelName .rec')?.textContent, say: r.querySelector('.oneTree .say').textContent, counts: r.querySelectorAll('.playCard .played').length }; });
    assert.deepEqual([said.header, said.mast, said.menu], [true, 0, 0], '머리줄은 하나이고 놀이 전체 목록은 /door 에 있다');
    assert.deepEqual(said.tiles, ['blossom', 'starry', 'love', 'thirty', 'bloom', 'vine', 'mind', 'mind', 'index', 'board', 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall'], '한 그루, 여러 모습 16칸의 차례');
    assert.deepEqual([said.names, said.plays, said.marks[0] === said.marks[1] && said.marks[0] > 0, said.reel], [16, 6, true, '추천'], '추천 트리는 모두 추천이라고 보인다: ' + JSON.stringify(said));
    assert.match(said.say, /예시/, '16칸은 예시라고 적는다'); assert.equal(said.counts, 0, '한 적 없는 놀이의 판 수를 지어내지 않는다');
    for (const [width, height] of [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 768], [1920, 1080]]) {
      if (theme === 'light' && ![390, 1366].includes(width)) continue;
      await g.p.setViewportSize({ width, height }); await g.p.waitForTimeout(200); await walk(g.p);
      const got = await audit(g.p);
      assert.ok(got.over <= 1, theme + width + ' 가로 넘침 0: ' + got.over);
      assert.deepEqual([got.wide, got.small, got.faint], [[], [], []], theme + ' ' + width + ' 넘침 · 44px · 대비: ' + JSON.stringify(got));
    }
    assert.deepEqual(g.errors, [], theme + ' 화면 오류 0');
    await g.ctx.close();
  }
  // 5 의 손님 첫 화면은 그대로 배너 홈이다.
  const old = await page(browser, server.origin, { width: 390 });
  await old.go('/v5/'); await old.p.waitForFunction(() => !!document.querySelector('#todayHero h1')?.textContent.trim(), null, { timeout: 20000 });
  assert.deepEqual(await old.p.evaluate(() => [document.getElementById('door').hidden, document.getElementById('flow').hidden]), [true, false], '5 는 바뀌지 않는다');
  await old.ctx.close();
});

test('#3063 5.1 대문: 칸을 누르면 그 모양의 예시 트리가 열리고, 큰 나무의 마인드맵 · LP 가 깨지지 않으며, 영상이 안 나오면 다시 시도한다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width });
    for (const [n, skin, way] of [[0, 'blossom'], [2, 'love'], [6, 'mind', 'ring'], [7, 'mind', 'line'], [11, 'lp'], [15, 'wall']]) {
      await g.go('/v51/'); await front(g.p); await walk(g.p);
      await g.p.locator('#door #shapeGrid li').nth(n).locator('> button').click();
      await g.p.waitForFunction(() => location.pathname === '/v51/tree' && !!TreePage.tree && !!document.getElementById('treeShape').querySelector('.limeBox,canvas,svg'), null, { timeout: 15000 });
      const got = await g.p.evaluate(() => ({ nick: Store.nick, given: new URLSearchParams(location.search).get('g'), name: TreePage.tree.name, known: SITE.trees.some((x) => x.name === TreePage.tree.name), skin: TreePage.tree.skin, way: TreePage.tree.looks?.way, join: document.getElementById('join').open }));
      assert.ok(got.known && /^s\d+$/.test(got.given) && !got.nick && !got.join, width + ' ' + n + ': 로그인 없이 추천 트리가 열린다 ' + JSON.stringify(got));
      const shown = await g.p.evaluate(() => { const b = document.getElementById('treeShape').querySelector('.limeBox'); return b?.shadowRoot?.querySelector('.shape')?.className || b?.className || ''; });
      if (!['blossom'].includes(skin)) assert.match(shown, new RegExp('\\b' + ({ mind: 'mmap', lp: 'lpd' }[skin] || skin) + '\\b'), width + ' ' + n + ': 누른 모양으로 열린다');
      if (way) assert.equal(got.way, way, '마인드맵의 갈래도 누른 대로');
    }
    // 서른 순간 축하: 예시라고 적고 보내기는 없다. 닫으면 연 칸으로 돌아온다.
    await g.go('/v51/'); await front(g.p); await walk(g.p);
    const cell = g.p.locator('#door #shapeGrid li').nth(3).locator('> button'); await cell.click();
    await g.p.waitForFunction(() => document.getElementById('cheer').open, null, { timeout: 8000 });
    assert.equal(await g.p.evaluate(() => document.getElementById('cheerSend').hidden), true, '예시 축하에는 보내기가 없다');
    await g.p.keyboard.press('Escape'); await g.p.waitForFunction(() => !document.getElementById('cheer').open);
    // 큰 나무: 트리를 넘기며 네 모양을 본다.
    const at = (k) => g.p.waitForFunction((k) => document.getElementById('door').shadowRoot.querySelector('.growBox')?.dataset.skin === k, k, { timeout: 8000 });
    await g.p.evaluate(() => document.getElementById('door').shadowRoot.querySelector('#moment').scrollIntoView()); await at('bloom');
    await g.p.locator('#door #after').click(); await at('mind'); await g.p.waitForTimeout(500);
    const mind = await g.p.evaluate(() => { const b = document.getElementById('door').shadowRoot.querySelector('.growBox'), r = b.getBoundingClientRect(), pics = [...b.querySelectorAll('img')].map((i) => i.getBoundingClientRect()).filter((x) => x.width > 30 && x.height > 20 && x.left >= r.left - 2 && x.right <= r.right + 2 && x.top < r.bottom && x.bottom > r.top); return { h: r.height, pics: pics.length }; });
    assert.ok(mind.h >= 340 && mind.pics >= 3, width + ': 마인드맵 차례에 그림이 함께 보인다 ' + JSON.stringify(mind));
    await g.p.locator('#door #after').click(); await at('lp'); await g.p.waitForTimeout(500);
    const lp = await g.p.evaluate(() => { const b = document.getElementById('door').shadowRoot.querySelector('.growBox'), r = b.getBoundingClientRect(); return { w: r.width, covers: [...b.querySelectorAll('.lpRow .lpCov')].map((c) => { const x = c.getBoundingClientRect(); return [Math.round(x.width), Math.round(x.height)]; }) }; });
    assert.ok(lp.covers.length > 0 && lp.covers.every(([w, h]) => w > 0 && w < lp.w * .4 && w / h < 1.6), width + ': LP 커버가 늘어나지 않는다 ' + JSON.stringify(lp));
    assert.deepEqual(g.errors, [], width + ' 화면 오류 0');
    await g.ctx.close();
  }
  // 영상이 잇따라 안 나올 때
  const g = await page(browser, server.origin, { width: 390 });
  await g.p.addInitScript(() => { (window.__yt = window.__yt || {}).fail = true; });
  await g.go('/v51/'); await front(g.p); await g.p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#feature').scrollIntoView(); });
  const fail = g.p.locator('#door #filmFail'); await fail.waitFor({ state: 'visible', timeout: 40000 });
  assert.match(await fail.innerText(), /영상을 틀지 못했어요\.\s*다시 시도/, '사실대로 알리고 다시 시도를 준다');
  await g.p.evaluate(() => { window.__yt.fail = null; }); await fail.locator('button').click(); await fail.waitFor({ state: 'hidden', timeout: 5000 });
  await g.ctx.close();
  // 유튜브 자체가 막힌 곳에서도 검은 칸만 두지 않는다.
  const shut = await page(browser, server.origin, { width: 390 });
  await shut.p.route(/youtube(-nocookie)?\.com/, (r) => r.abort());
  await shut.go('/v51/'); await front(shut.p); await shut.p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#feature').scrollIntoView(); });
  await shut.p.locator('#door #filmFail').waitFor({ state: 'visible', timeout: 20000 });
  await shut.ctx.close();
});

// ================= #3063 홈의 내 취향 =================
test('#3063 5.1 내 취향: 처음 한 번만 묻고, 손대지 않으면 들어온 것이 빠지지 않고, 이 기기에 남고, 나중에 고친다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const box = p.locator('dialog.tasteBox'), ready = () => p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick === 'tester_a' && !document.getElementById('laneTaste').hidden, null, { timeout: 20000 });
  const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('lt72.taste51')).tester_a), keys = () => p.evaluate(() => Taste.keys());
  await p.evaluate(async (VIDEO) => { await account.save({ name: '내 트리', skin: 'mind', moments: ['카리나 직캠', 'KARINA 직캠', '에스파 직캠'].map((v, i) => ({ momentKey: 'taste-0000' + i, id: VIDEO, start: 1 + i * 5, hit: 2 + i * 5, end: 5 + i * 5, whole: false, out: false, note: v, memo: '', shape: '별', vertical: false, videoTitle: v })) }); localStorage.setItem('lt72.taste51', '{}'); }, VIDEO);
  // #3213 처음에는 여섯 물음의 창이 뜬다. 모두 건너뛰어도 들어온 것은 그대로다.
  const wel = p.locator('#welcome'); await dev.go('/v51/'); await wel.locator('.wcPals').waitFor({ timeout: 15000 }); assert.equal(await wel.evaluate((d) => d.contains(document.activeElement)), true, '초점이 창 안으로');
  const SIZES3 = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 768], [1920, 1080]], fit = (d) => { const r = d.getBoundingClientRect(), m = d.querySelector('.tasteMain,.wcBody'); return { out: r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5, over: Math.max(0, m.scrollWidth - m.clientWidth), small: [...d.querySelectorAll('button')].filter((b) => { const x = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), more = a.content !== 'none' && a.position === 'absolute'; return Math.max(x.width, more ? parseFloat(a.width) : 0) < 43.5 || Math.max(x.height, more ? parseFloat(a.height) : 0) < 43.5; }).map((b) => b.textContent) }; };
  for (let i = 0; i < 6; i++) { for (const [width, height] of SIZES3) { await p.setViewportSize({ width, height }); await p.waitForTimeout(40); assert.deepEqual(await wel.evaluate(fit), { out: false, over: 0, small: [] }, '물음 ' + (i + 1) + ' ' + width); } await wel.locator('footer .line').click(); }
  await p.setViewportSize({ width: 390, height: 844 }); await wel.locator('.wcFace.big').waitFor(); await wel.locator('footer .line').click(); assert.deepEqual(await kept(), { on: [], off: [], asked: true }); assert.deepEqual((await keys()).sort(), ['f:kpop', 'm:1', 'p:karina']);
  await dev.go('/v51/'); await ready(); await p.waitForFunction(() => document.querySelector('#laneTaste .tasteEdit').textContent === '취향 고치기'); await p.locator('#laneTaste .tasteEdit').click(); await box.waitFor({ timeout: 15000 });
  assert.equal(await box.evaluate((d) => d.contains(document.activeElement)), true, '초점이 창 안으로');
  assert.deepEqual(await box.locator('[aria-pressed=true]').evaluateAll((b) => [...new Set(b.map((x) => x.dataset.k))].sort()), ['f:kpop', 'm:1', 'p:karina'], '이미 들어온 것이 켜져 있다');
  for (const [width, height] of SIZES3) { await p.setViewportSize({ width, height }); await p.waitForTimeout(80); assert.deepEqual(await box.evaluate(fit), { out: false, over: 0, small: [] }, width + ': 창이 잘리지 않고 누름 칸 44px'); }
  await p.setViewportSize({ width: 390, height: 844 });
  await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await kept(), { on: [], off: [], asked: true }); assert.deepEqual((await keys()).sort(), ['f:kpop', 'm:1', 'p:karina'], '[다 골랐어요]만 눌러도 그대로');
  await dev.go('/v51/'); await ready(); await p.waitForTimeout(900); assert.equal(await p.locator('dialog[open]').count(), 0, '두 번 묻지 않는다');
  // 고치기: 하나 빼고 하나 넣는다. 닫으면 연 단추로.
  const edit = p.locator('#laneTaste .tasteEdit'); await p.waitForFunction(() => document.querySelector('#laneTaste .tasteEdit').textContent === '취향 고치기'); await edit.click();
  await box.locator('[data-k="p:karina"]').first().click(); await box.locator('[data-k="f:music"]').click(); await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await kept(), { on: ['f:music'], off: ['p:karina'], asked: true }); assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1']);
  await p.waitForFunction(() => document.activeElement?.classList.contains('tasteEdit'), null, { timeout: 5000 });
  await dev.go('/v51/'); await ready(); assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1'], '다시 열어도 그대로');
  // 고르다 닫으면 아무것도 바뀌지 않는다.
  await p.waitForFunction(() => document.querySelector('#laneTaste .tasteEdit').textContent === '취향 고치기'); await edit.click(); await box.locator('[data-k="f:kpop"]').first().click(); await p.keyboard.press('Escape'); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1'], '닫으면 바뀌지 않는다');
  // 저장이 안 되면 사실대로 알리고, 고른 것을 지킨 채 다시 시도한다.
  await edit.click(); await p.evaluate(() => { const real = Storage.prototype.setItem; window.heal = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await box.locator('[data-k="f:sport"]').click(); await box.locator('footer .yes').click();
  assert.match(await box.locator('.tasteFail').innerText(), /저장하지 못했어요/); assert.equal(await box.locator('footer .yes').innerText(), '다시 시도'); assert.equal(await box.locator('[data-k="f:sport"]').getAttribute('aria-pressed'), 'true');
  await p.evaluate(() => window.heal()); await box.locator('footer .yes').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual((await kept()).on, ['f:music', 'f:sport'], '다시 시도하면 저장된다');
  // 목록을 못 불러와도 고치는 단추는 남는다.
  await p.route('**/api/discover**', (r) => r.abort()); await dev.go('/v51/'); await ready(); assert.equal(await edit.isVisible(), true);
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});

test('#3063 대문 제목과 말풍선: 360 여섯 말에서 제목이 잘리지 않고, 640~760 에서 첫 방문 말풍선이 머리줄 단추를 덮지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const lang of ['ko', 'en', 'ja', 'es', 'pt', 'th']) {
    const g = await page(browser, server.origin, { width: 360, lang });
    await g.go('/v51/?lang=' + lang);
    await g.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!document.getElementById('door')?.shadowRoot?.querySelector('#hello .intro h1'), null, { timeout: 20000 });
    await g.p.waitForTimeout(600);
    const got = await g.p.evaluate(() => { const h1 = document.getElementById('door').shadowRoot.querySelector('#hello .intro h1'), r = h1.getBoundingClientRect(), cs = getComputedStyle(h1); return { text: h1.textContent, clipped: h1.scrollWidth > h1.clientWidth + 1, left: r.left, right: r.right, fs: parseFloat(cs.fontSize), doc: document.documentElement.scrollWidth - innerWidth }; });
    assert.equal(got.clipped, false, lang + ' 360: 대문 제목이 잘리지 않는다 — ' + JSON.stringify(got));
    assert.ok(got.left >= -0.5 && got.right <= 360.5, lang + ' 360: 제목이 화면 안 — ' + JSON.stringify(got));
    assert.ok(got.fs >= 24, lang + ' 360: 제목 글자 크기 ' + got.fs);
    assert.equal(got.doc, 0, lang + ' 360: 가로 넘침 0');
    assert.deepEqual(g.errors, [], lang + ' 360: 화면 오류 0');
    await g.ctx.close();
  }
  // 640~760: 휴대폰 배치이지만 머리줄에 로고 글이 보인다. 말풍선이 단추·글을 덮지 않고 글도 잘리지 않는다.
  for (const lang of ['ko', 'en']) {
    const dev = await device(browser, server.origin, { width: 760 });
    for (const w of [640, 700, 760]) {
      await dev.p.setViewportSize({ width: w, height: 900 });
      await dev.p.evaluate(() => localStorage.removeItem('lt72.brandHintSeen'));
      await dev.go('/v51/?lang=' + lang);
      await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!document.getElementById('brandHint'), null, { timeout: 20000 });
      await dev.p.waitForTimeout(250);
      const bad = await dev.p.evaluate(() => { const tip = document.getElementById('brandHint'), a = tip.getBoundingClientRect(); const over = [...document.querySelectorAll('#homeTop :is(button,a):not(#brandHint),#homeMode button')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && getComputedStyle(e).visibility !== 'hidden' && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map((e) => e.id || e.dataset.do || e.textContent.trim().slice(0, 12)); return { over, cut: tip.scrollWidth > tip.clientWidth + 1 || tip.scrollHeight > tip.clientHeight + 1, h: a.height, right: a.right, doc: document.documentElement.scrollWidth - innerWidth }; });
      assert.deepEqual(bad.over, [], lang + ' ' + w + ': 말풍선이 겹치지 않는다');
      assert.equal(bad.cut, false, lang + ' ' + w + ': 말풍선 글 잘림 0');
      assert.ok(bad.h >= 44 && bad.right <= w + 0.5, lang + ' ' + w + ': 말풍선 누름 칸 44px · 화면 안 — ' + JSON.stringify(bad));
      assert.equal(bad.doc, 0, lang + ' ' + w + ': 가로 넘침 0');
    }
    assert.deepEqual(dev.errors, [], lang + ': 화면 오류 0');
    await dev.ctx.close();
  }
});
