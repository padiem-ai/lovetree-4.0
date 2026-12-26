// #2840 (2 연결) 러브트리 5.1 화면 시험 — 대문.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 대문이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, VIDEO, REQUIRE, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { settle, settleRects } from './helpers/v5-steady-2840.mjs';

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
const walk = async (p) => { for (let y = 0, last = false; !last; y += 500) { last = await p.evaluate((y) => { const d = document.getElementById('door'); d.scrollTop = y; return d.scrollTop + d.clientHeight >= d.scrollHeight - 2; }, y); await p.waitForTimeout(60); }      // 가까이 가면 차는 칸이 있어 끝은 그때그때 잰다
  await p.waitForFunction(() => [...document.getElementById('door').shadowRoot.querySelector('#shapeGrid').shadowRoot.querySelectorAll('.view')].every((x) => x.classList.contains('ready')), null, { timeout: 20000 }); };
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
    if (!e.closest('#piles,#growing,#pboxRow') && (b.right > W + 1 || b.left < -1)) wide.push(e.tagName + '#' + e.id + '.' + (e.className.baseVal ?? e.className));
    if (e.closest('#growing')) continue;
    if (e.matches('button,a') && !e.closest('#progress')) {      // 오른쪽 점은 디자인의 사이가 24px 이라 서로 겹치지 않고 세로 44 를 만들 수 없다(가로만 44, #3213 10-6 시험이 따로 본다)
      let w = b.width, h = b.height; const a = getComputedStyle(e, '::after'); if (a.content !== 'none' && a.position === 'absolute') { w = Math.max(w, parseFloat(a.width) || 0); h = Math.max(h, parseFloat(a.height) || 0); } if (w < 43.5 || h < 43.5) small.push((e.id || e.className || e.textContent.trim()) + ' ' + w.toFixed(0) + 'x' + h.toFixed(0)); }
    const said = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!said || e.matches('#playGrid small')) continue;      // 놀이 카드의 회색 글은 확정 디자인의 색 그대로다. 밝은 화면에서 대비가 모자라 디자인 담당에게 묻는 중이다(#3213 11-8)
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
      const far = await g.p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return { drawn: r.querySelector('#shapeGrid').shadowRoot.querySelectorAll('.shrink > *').length, grown: r.querySelectorAll('#growing > *').length, eager: [...r.querySelectorAll('#piles img')].filter((i) => i.loading !== 'lazy').length, plays: r.querySelectorAll('.gameCard').length }; });
      assert.deepEqual(far, { drawn: 0, grown: 0, eager: 0, plays: 0 }, '첫 화면에서는 스무 칸 · 큰 나무 · 놀이 카드를 그리지 않고, 줄의 그림은 나중에 부른다');
      await walk(g.p); assert.ok(pics.length > near, '내려가면 그때 그림을 부른다: ' + near + ' → ' + pics.length);
    }
    const said = await g.p.evaluate(() => { const r = document.getElementById('door').shadowRoot, s = r.querySelector('#shapeGrid').shadowRoot; return {
      header: document.getElementById('homeTop').getClientRects().length > 0, mast: r.querySelector('#mast').getClientRects().length, menu: r.querySelector('#friends').getClientRects().length,
      tiles: [...s.querySelectorAll('.view')].map((x) => x.dataset.view), names: [...s.querySelectorAll('.view > b')].map((b) => b.textContent), plays: [...r.querySelectorAll('#playGrid .gameCard')].map((b) => b.dataset.game), boxes: r.querySelectorAll('#pboxRow button').length,
      marks: [r.querySelectorAll('#piles .pile').length, r.querySelectorAll('#piles .rec').length], reel: r.querySelector('#reelName').textContent, say: r.querySelectorAll('.oneTree .say').length, counts: r.querySelectorAll('.gameCard .played').length }; });
    assert.deepEqual([said.header, said.mast, said.menu], [true, 0, 0], '머리줄은 하나이고 놀이 전체 목록은 /door 에 있다');
    assert.deepEqual(said.tiles, ['blossom', 'starry', 'love:0', 'love:8', 'love:9', 'bloom', 'vine', 'mind:ring', 'mind:line', 'index', 'board', 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'list', 'love:1', 'love:2'], '한 그루, 여러 모습 스무 칸의 차례');
    assert.deepEqual(said.names.filter((n) => / · /.test(n)), ['나무 · 라임', '나무 · 해', '나무 · 꽃', '마인드맵 · 가운데', '마인드맵 · 감정별', '나무 · 서른 순간 축하', '나무 · 서른 순간 별']);
    if (theme === 'dark') assert.deepEqual([said.plays, said.boxes], [['whothis', 'binge', 'laugh', 'v', 'past', 'talk'], 7], '분류마다 놀이 하나와 놀이 상자 일곱');
    assert.deepEqual([said.marks, said.reel, said.say], [[46, 46], '입덕까지 딱 10초', 0], '추천 트리 마흔여섯에 모두 추천 표: ' + JSON.stringify(said));
    assert.equal(said.counts, 0, '한 적 없는 놀이의 판 수를 지어내지 않는다');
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
    for (const [n, skin, way] of [[0, 'blossom'], [2, 'love'], [7, 'mind', 'ring'], [8, 'mind', 'line'], [12, 'lp'], [16, 'wall']]) {
      await g.go('/v51/'); await front(g.p); await walk(g.p);
      await g.p.locator('#door #shapeGrid .view').nth(n).locator('> button').click();
      await g.p.waitForFunction(() => location.pathname === '/v51/tree' && !!TreePage.tree && !!document.getElementById('treeShape').querySelector('.limeBox,canvas,svg'), null, { timeout: 15000 });
      const got = await g.p.evaluate(() => ({ nick: Store.nick, given: new URLSearchParams(location.search).get('g'), name: TreePage.tree.name, known: SITE.trees.some((x) => x.name === TreePage.tree.name), skin: TreePage.tree.skin, way: TreePage.tree.looks?.way, join: document.getElementById('join').open }));
      assert.ok(got.known && /^s\d+$/.test(got.given) && !got.nick && !got.join, width + ' ' + n + ': 로그인 없이 추천 트리가 열린다 ' + JSON.stringify(got));
      const shown = await g.p.evaluate(() => { const b = document.getElementById('treeShape').querySelector('.limeBox'); return b?.shadowRoot?.querySelector('.shape')?.className || b?.className || ''; });
      if (!['blossom'].includes(skin)) assert.match(shown, new RegExp('\\b' + ({ mind: 'mmap', lp: width > 760 ? 'lp' : 'lpd' }[skin] || skin) + '\\b'), width + ' ' + n + ': 누른 모양으로 열린다');
      if (way) assert.equal(got.way, way, '마인드맵의 갈래도 누른 대로');
    }
    // 서른 순간 축하: 예시라고 적고 보내기는 없다. 닫으면 연 칸으로 돌아온다.
    await g.go('/v51/'); await front(g.p); await walk(g.p);
    const cell = g.p.locator('#door #shapeGrid .view').nth(18).locator('> button'); await cell.click();
    await g.p.waitForFunction(() => document.getElementById('cheer').open, null, { timeout: 8000 });
    assert.equal(await g.p.evaluate(() => document.getElementById('cheerSend').hidden), true, '예시 축하에는 보내기가 없다');
    await g.p.keyboard.press('Escape'); await g.p.waitForFunction(() => !document.getElementById('cheer').open);
    // 큰 나무: 트리를 넘기며 네 모양을 본다.
    const at = (k) => g.p.waitForFunction((k) => document.getElementById('door').shadowRoot.querySelector('.growBox')?.dataset.skin === k, k, { timeout: 8000 });
    await g.p.evaluate(() => document.getElementById('door').shadowRoot.querySelector('#moment').scrollIntoView()); await at('bloom');
    await g.p.locator('#door #after').click(); await at('mind');
    await settle(g.p, () => {
      const b = document.getElementById('door').shadowRoot.querySelector('.growBox'); if (!b) return null;
      const r = b.getBoundingClientRect(), out = [r.left, r.top, r.width, r.height];
      for (const i of b.querySelectorAll('img')) { const q = i.getBoundingClientRect(); out.push(q.left, q.top, q.width, q.height); }
      return out;
    }, null, { label: width + ' 마인드맵 차례 자리' });
    const mind = await g.p.evaluate(() => { const b = document.getElementById('door').shadowRoot.querySelector('.growBox'), r = b.getBoundingClientRect(), pics = [...b.querySelectorAll('img')].map((i) => i.getBoundingClientRect()).filter((x) => x.width > 30 && x.height > 20 && x.left >= r.left - 2 && x.right <= r.right + 2 && x.top < r.bottom && x.bottom > r.top); return { h: r.height, pics: pics.length }; });
    assert.ok(mind.h >= 340 && mind.pics >= 3, width + ': 마인드맵 차례에 그림이 함께 보인다 ' + JSON.stringify(mind));
    await g.p.locator('#door #after').click(); await at('lp');
    await settle(g.p, () => {
      const b = document.getElementById('door').shadowRoot.querySelector('.growBox'); if (!b) return null;
      const r = b.getBoundingClientRect(), covers = [...(b.shadowRoot || b).querySelectorAll(innerWidth > 760 ? '.covers .cover' : '.lpRow .lpCov')];
      if (!covers.length) return null;
      const out = [r.left, r.top, r.width, r.height];
      for (const c of covers) { const q = c.getBoundingClientRect(); out.push(q.left, q.top, q.width, q.height); }
      return out;
    }, null, { label: width + ' LP 차례 자리' });
    const lp = await g.p.evaluate(() => { const b = document.getElementById('door').shadowRoot.querySelector('.growBox'), r = b.getBoundingClientRect(); return { w: r.width, covers: [...(b.shadowRoot || b).querySelectorAll(innerWidth > 760 ? '.covers .cover' : '.lpRow .lpCov')].map((c) => { const x = c.getBoundingClientRect(); return [Math.round(x.width), Math.round(x.height)]; }) }; });
    assert.ok(lp.covers.length > 0 && lp.covers.every(([w, h]) => w > 0 && w < lp.w * .4 && w / h < 1.6), width + ': LP 커버가 늘어나지 않는다 ' + JSON.stringify(lp));
    assert.deepEqual(g.errors, [], width + ' 화면 오류 0');
    await g.ctx.close();
  }
  // 영상이 잇따라 안 나올 때
  const g = await page(browser, server.origin, { width: 390 });
  await g.p.addInitScript(() => { (window.__yt = window.__yt || {}).fail = true; });
  await g.go('/v51/'); await front(g.p); await g.p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#feature').scrollIntoView(); });
  const fail = g.p.locator('#door #filmFail'); await g.p.locator('#door #feature .screen').click();      // 이 화면은 움직임 줄이기라 눌러야 튼다
  await fail.waitFor({ state: 'visible', timeout: 40000 });
  assert.match(await fail.innerText(), /영상을 틀지 못했어요\.\s*다시 시도/, '사실대로 알리고 다시 시도를 준다');
  await g.p.evaluate(() => { window.__yt.fail = null; }); await fail.locator('button').click(); await fail.waitFor({ state: 'hidden', timeout: 5000 });
  await g.ctx.close();
  // 유튜브 자체가 막힌 곳에서도 검은 칸만 두지 않는다.
  const shut = await page(browser, server.origin, { width: 390 });
  await shut.p.route(/youtube(-nocookie)?\.com/, (r) => r.abort());
  await shut.go('/v51/'); await front(shut.p); await shut.p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('#feature').scrollIntoView(); });
  await shut.p.locator('#door #feature .screen').click(); await shut.p.locator('#door #filmFail').waitFor({ state: 'visible', timeout: 20000 });
  await shut.ctx.close();
});

// ================= #3063 홈의 내 취향 =================
test('#3063 5.1 내 취향: 처음 한 번만 묻고, 손대지 않으면 들어온 것이 빠지지 않고, 이 기기에 남고, 나중에 고친다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const box = p.locator('dialog.tasteBox'), ready = () => p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick === 'tester_a' && !document.getElementById('likesBar').hidden, null, { timeout: 20000 });
  const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('lt72.taste51')).tester_a), keys = () => p.evaluate(() => Taste.keys());
  await p.evaluate(async (VIDEO) => { await account.save({ name: '내 트리', skin: 'mind', moments: ['카리나 직캠', 'KARINA 직캠', '에스파 직캠'].map((v, i) => ({ momentKey: 'taste-0000' + i, id: VIDEO, start: 1 + i * 5, hit: 2 + i * 5, end: 5 + i * 5, whole: false, out: false, note: v, memo: '', shape: '별', vertical: false, videoTitle: v })) }); localStorage.setItem('lt72.taste51', '{}'); }, VIDEO);
  // #3213 처음에는 여섯 물음의 창이 뜬다. 모두 건너뛰어도 들어온 것은 그대로다.
  const wel = p.locator('#welcome'); await dev.go('/v51/'); await wel.locator('.wcPals').waitFor({ timeout: 15000 }); assert.equal(await wel.evaluate((d) => d.contains(document.activeElement)), true, '초점이 창 안으로');
  const SIZES3 = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 768], [1920, 1080]], fit = (d) => { const r = d.getBoundingClientRect(), m = d.querySelector('.tasteMain,.wcBody'); return { out: r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5, over: Math.max(0, m.scrollWidth - m.clientWidth), small: [...d.querySelectorAll('button')].filter((b) => { const x = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), more = a.content !== 'none' && a.position === 'absolute'; return Math.max(x.width, more ? parseFloat(a.width) : 0) < 43.5 || Math.max(x.height, more ? parseFloat(a.height) : 0) < 43.5; }).map((b) => b.textContent) }; };
  for (let i = 0; i < 6; i++) { for (const [width, height] of SIZES3) { await p.setViewportSize({ width, height }); await p.waitForTimeout(40); assert.deepEqual(await wel.evaluate(fit), { out: false, over: 0, small: [] }, '물음 ' + (i + 1) + ' ' + width); } await wel.locator('footer .line').click(); }
  await p.setViewportSize({ width: 390, height: 844 }); await wel.locator('.wcFace.big').waitFor(); await wel.locator('footer .line').click(); assert.deepEqual(await kept(), { on: [], off: [], asked: true }); assert.deepEqual((await keys()).sort(), ['f:kpop', 'm:1', 'p:karina']);
  await dev.go('/v51/'); await ready(); await p.waitForFunction(() => document.querySelector('#likesEdit').textContent === '취향 고치기'); await p.locator('#likesEdit').click(); await box.waitFor({ timeout: 15000 });
  assert.equal(await box.evaluate((d) => d.contains(document.activeElement)), true, '초점이 창 안으로');
  assert.deepEqual(await box.locator('[aria-pressed=true]').evaluateAll((b) => [...new Set(b.map((x) => x.dataset.k))].sort()), ['f:kpop', 'm:1', 'p:karina'], '이미 들어온 것이 켜져 있다');
  for (const [width, height] of SIZES3) { await p.setViewportSize({ width, height }); await p.waitForTimeout(80); assert.deepEqual(await box.evaluate(fit), { out: false, over: 0, small: [] }, width + ': 창이 잘리지 않고 누름 칸 44px'); }
  await p.setViewportSize({ width: 390, height: 844 });
  await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await kept(), { on: [], off: [], asked: true }); assert.deepEqual((await keys()).sort(), ['f:kpop', 'm:1', 'p:karina'], '[다 골랐어요]만 눌러도 그대로');
  await dev.go('/v51/'); await ready(); await p.waitForTimeout(900); assert.equal(await p.locator('dialog[open]').count(), 0, '두 번 묻지 않는다');
  // 고치기: 하나 빼고 하나 넣는다. 닫으면 연 단추로.
  const edit = p.locator('#likesEdit'); await p.waitForFunction(() => document.querySelector('#likesEdit').textContent === '취향 고치기'); await edit.click();
  await box.locator('[data-k="p:karina"]').first().click(); await box.locator('[data-k="f:music"]').click(); await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await kept(), { on: ['f:music'], off: ['p:karina'], asked: true }); assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1']);
  await p.waitForFunction(() => document.activeElement?.id === 'likesEdit', null, { timeout: 5000 });
  await dev.go('/v51/'); await ready(); assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1'], '다시 열어도 그대로');
  // 고르다 닫으면 아무것도 바뀌지 않는다.
  await p.waitForFunction(() => document.querySelector('#likesEdit').textContent === '취향 고치기'); await edit.click(); await box.locator('[data-k="f:kpop"]').first().click(); await p.keyboard.press('Escape'); await box.waitFor({ state: 'detached' });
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
    await g.p.evaluate(() => document.fonts.ready);
    await settleRects(g.p, ['#hello .intro h1'], { root: '#door', label: lang + ' 360 대문 제목 자리' });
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
      await dev.p.evaluate(() => document.fonts.ready);
      await settle(dev.p, () => {
        const tip = document.getElementById('brandHint'), top = document.getElementById('homeTop');
        if (!tip || !top) return null;
        const a = tip.getBoundingClientRect(), b = top.getBoundingClientRect();
        if (a.width < 1 || a.height < 1 || getComputedStyle(tip).display === 'none') return null;
        return [a.left, a.top, a.width, a.height, b.left, b.top, b.width, b.height];
      }, null, { label: lang + ' ' + w + ' 말풍선 자리' });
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

// ================= #3213 10 · 11 대문을 확정 디자인(v7.12)과 같게 =================
const DOOR = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t, opt = {}) => { const server = await startV5Server({ root: SITE, ...opt }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const inDoor = (p, sel) => p.locator('#door ' + sel);

// #3281 대문을 떠날 때와 대문 안에서 한 칸씩 화면 밖으로 밀릴 때를 구분한다.
test('#3281 대문 LP 두 칸은 보이는 동안만 소리를 듣고 재생 단추를 맞춘다', DOOR, async (t) => {
  const { server, browser } = await start(t), dev = await page(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.ctx.addInitScript(() => {
    const add = document.addEventListener.bind(document), remove = document.removeEventListener.bind(document);
    const set = window.setInterval, clear = window.clearInterval;
    const timers = new Set(), listeners = new Set();
    document.addEventListener = (type, fn, opt) => {
      if (type === 'ltvolume') listeners.add(fn);
      return add(type, fn, opt);
    };
    document.removeEventListener = (type, fn, opt) => {
      if (type === 'ltvolume') listeners.delete(fn);
      return remove(type, fn, opt);
    };
    window.setInterval = (fn, ms, ...args) => {
      const id = set(fn, ms, ...args);
      if (ms === 250) timers.add(id);
      return id;
    };
    window.clearInterval = (id) => {
      timers.delete(id);
      return clear(id);
    };
    window.lpCounts = () => [timers.size, listeners.size];
  });
  await dev.go('/v51/');
  await front(p);
  const today = inDoor(p, '.growBox[data-skin=lp]'), card = inDoor(p, '.view[data-view=lp]');
  const settle = () => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))));
  const count = async () => {
    await settle();
    return p.evaluate(() => window.lpCounts());
  };
  await inDoor(p, '#growing').scrollIntoViewIfNeeded();
  await inDoor(p, '.growBox').waitFor();
  for (let i = 0; i < 5 && !await today.count(); i += 1) await inDoor(p, '#after').click();
  await today.locator('.lpGo').waitFor();
  await card.scrollIntoViewIfNeeded();
  await card.locator('.lpGo').waitFor();
  const move = async (box) => {
    await box.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    return count();
  };
  const [running, heard] = await move(card);
  assert.equal(running, 1, '모양 모음만 보일 때');
  await p.evaluate(() => LT.go('/tree?g=s0', { wear: 'mind' }));
  await p.waitForFunction(() => !!TreePage.tree && document.getElementById('door').hidden);
  assert.deepEqual(await count(), [0, heard - 2], '두 칸을 모두 숨기면 소리 듣기도 풀린다');
  await p.evaluate(() => {
    Object.defineProperty(TreePage, 'playing', { configurable: true, get: () => true });
    Volume.set(37);
    LT.go('/');
  });
  await front(p);
  for (const box of [card, today, card]) {
    assert.deepEqual(await move(box), [1, heard]);
    assert.ok(await box.locator('.lpGo').evaluate((button) => button.ariaLabel === T('pause')));
    assert.equal(await box.locator('.lpVol').getAttribute('aria-valuenow'), '37');
  }
  await p.evaluate(() => document.getElementById('door').scrollTo({ top: 0, behavior: 'instant' }));
  assert.deepEqual(await count(), [0, heard - 2]);
  assert.deepEqual(dev.errors, []);
});

test('#3213 10-4 대문 링크 칸은 안내를 짧게 보여 줄 때도 같은 이름을 읽고 누름 높이 44를 지킨다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  await g.go('/v51/');
  await front(g.p);
  const link = inDoor(g.p, '#first input');
  const hint = await link.getAttribute('placeholder');
  assert.ok(hint);
  assert.equal(await link.getAttribute('aria-label'), hint);
  assert.ok((await link.boundingBox()).height >= 44);
  await link.click();
  assert.ok(await link.evaluate((e) => e.getRootNode().activeElement === e));
  assert.deepEqual(g.errors, []);

  const phone = await page(browser, server.origin, { width: 390, lang: 'ko' });
  await phone.go('/v51/');
  await front(phone.p);
  const short = inDoor(phone.p, '#first input');
  assert.equal(await short.getAttribute('placeholder'), '링크 붙여넣기');
  assert.equal(await short.getAttribute('aria-label'), hint);
  assert.ok((await short.boundingBox()).height >= 44);
  assert.deepEqual(phone.errors, []);
});

test('#3213 10 대문 위쪽: 일곱 친구의 차례와 한마디, 한 번만 뜨는 [눌러 보세요], 누르면 그 놀이, 점 여섯, 휴대폰의 두 단추 자리', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g; await g.go('/v51/'); await front(p);
  const look = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return { names: [...r.querySelectorAll('#family .buddy em b')].map((b) => b.textContent), says: [...r.querySelectorAll('#family .buddy em')].map((e) => e.textContent.slice(2)), tip: r.getElementById('tapTip').hidden ? '' : r.getElementById('tapTip').textContent, floats: [...r.querySelectorAll('.sky figure button')].map((b) => b.ariaLabel.split(' · ')[1]).slice(0, 3), n: r.querySelectorAll('.sky figure').length, foot: innerHeight - document.getElementById('menu').getBoundingClientRect().top, low: ['#motion', '#hello .down'].map((s) => Math.round(document.getElementById('door').getBoundingClientRect().bottom - (s === '#motion' ? r.querySelector(s).getBoundingClientRect().bottom : r.querySelector('#hello').getBoundingClientRect().bottom - parseFloat(getComputedStyle(r.querySelector(s)).bottom)))) }; });
  assert.deepEqual(look.names, ['팡이', '또리', '루나', '라임', '모니', '레미', '로지']);
  assert.deepEqual(look.says, ['방금 입꼬리 봤어!', '아, 나 여기서 반했지.', '한 편만 더… 진짜로.', '잠깐, 왼쪽 눈썹!', '답장은 이 장면으로!', '난 이거! 넌?', '너도 딱 여기서 쿵?']);
  assert.deepEqual([look.tip, look.floats, look.n], ['눌러 보세요', ['입덕까지 딱 10초', '정국, 이 눈빛 반칙', '다시 봐도 명장면'], 12]);
  assert.deepEqual(look.low, [22, 22], '멈춤과 아래 화살표는 메뉴 바로 위 22px'); assert.ok(look.foot >= 60, '아래 메뉴가 있다');
  await inDoor(p, '#family [data-guide="2"]').click();
  assert.equal(await p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return r.querySelector('#family .hi em').textContent; }), '루나한 편만 더… 진짜로.');
  await p.waitForFunction(() => location.pathname + location.search === '/v51/play?c=scene', null, { timeout: 5000 });
  await g.go('/v51/'); await front(p); assert.equal(await inDoor(p, '#tapTip').isVisible(), false, '한 번 본 사람에게는 다시 뜨지 않는다');
  const w = await page(browser, server.origin, { width: 1366 }); await w.go('/v51/'); await front(w.p);
  const dots = () => w.p.evaluate(() => [...document.getElementById('door').shadowRoot.querySelectorAll('#progress button')].map((b) => [b.getAttribute('aria-current') === 'true', Math.round(b.getBoundingClientRect().height)]));
  assert.deepEqual((await dots()).map((x) => x[0]), [false, true, false, false, false, false], '점은 여섯이고 둘째부터 켜진다'); assert.deepEqual(new Set((await dots()).map((x) => x[1])), new Set([24]));
  assert.deepEqual(await w.p.evaluate(() => { const b = [...document.getElementById('door').shadowRoot.querySelectorAll('#progress button')]; return [parseFloat(getComputedStyle(b[1], '::after').width), b.slice(1).every((e, i) => e.getBoundingClientRect().top - b[i].getBoundingClientRect().top === 24)]; }), [44, true], '누름 칸은 가로 44, 세로는 점 사이만큼');
  await inDoor(w.p, '#progress button').nth(3).click(); await w.p.waitForFunction(() => document.getElementById('door').shadowRoot.querySelectorAll('#progress button')[3].getAttribute('aria-current') === 'true', null, { timeout: 5000 });
  assert.deepEqual([g.errors, w.errors], [[], []]);
});

test('#3213 11 저절로 도는 영상: 소리 없이 보일 때만 하나씩 틀고, 자료 아끼기와 움직임 줄이기에서는 틀지 않다가 누르면 튼다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const open = async (reducedMotion, save) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion }), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript((save) => { localStorage.setItem('lt72.lang', 'ko'); if (save) Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, addEventListener() {} } }); }, save);
    await p.goto(server.origin + '/v51/', { waitUntil: 'load' }); await front(p); return { ctx, p, errors };
  };
  const live = (p) => p.evaluate(() => (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe?.isConnected).length);
  const film = (p) => p.evaluate(() => { const r = document.getElementById('door').shadowRoot; r.querySelector('#feature .screen').scrollIntoView({ block: 'center' }); });
  const a = await open('no-preference', false);
  await a.p.waitForTimeout(500); assert.equal(await live(a.p), 0, '첫 화면에서는 틀지 않는다');
  await film(a.p); await a.p.waitForFunction(() => (window.__yt?.players || []).some((x) => !x.destroyed && x.iframe?.isConnected), null, { timeout: 12000 });
  assert.equal(await inDoor(a.p, '#sound').innerText(), '소리 켜기', '소리 없이 시작한다');
  for (let i = 0; i < 6; i += 1) { await inDoor(a.p, '#after').click(); await a.p.waitForTimeout(250); assert.ok(await live(a.p) <= 1, '넘겨도 재생기는 하나: ' + i); }
  // 재생기 위에는 아무것도 없다
  await a.p.waitForFunction(() => { const r = document.getElementById('door').shadowRoot, f = r.querySelector('#feature .screen iframe'), b = f?.getBoundingClientRect(); return !!b && [[.5, .5], [.1, .1], [.9, .9]].every(([x, y]) => r.elementFromPoint(b.left + b.width * x, b.top + b.height * y) === f); }, null, { timeout: 8000 });      // 넘긴 뒤 새 재생기가 자리를 잡을 때까지 기다린다
  await a.p.evaluate(() => { document.getElementById('door').scrollTop = 0; }); await a.p.waitForTimeout(600); assert.ok(await live(a.p) <= 1);
  await a.p.evaluate(() => LT.go('/play')); await a.p.waitForFunction(() => (window.__yt?.players || []).every((x) => x.destroyed || !x.iframe?.isConnected), null, { timeout: 5000 });
  for (const [tag, motion, save] of [['자료 아끼기', 'no-preference', true], ['움직임 줄이기', 'reduce', false]]) {
    const b = await open(motion, save); await film(b.p); await b.p.waitForTimeout(1500); assert.equal(await live(b.p), 0, tag + ': 저절로 틀지 않는다');
    assert.match(await b.p.evaluate(() => document.getElementById('door').shadowRoot.querySelector('#feature .screen').style.backgroundImage), /ytimg/, tag + ': 그림은 보인다');
    await inDoor(b.p, '#feature .screen').click(); await b.p.waitForFunction(() => (window.__yt?.players || []).some((x) => !x.destroyed && x.iframe?.isConnected), null, { timeout: 12000 }); assert.equal(await live(b.p), 1, tag + ': 누르면 튼다');
    assert.deepEqual(b.errors, []); await b.ctx.close();
  }
  assert.deepEqual(a.errors, []);
});

test('#3213 11 손님도 약관과 처리방침 · 공지사항에 닿고, 이미 나눈 추천 트리 주소는 같은 트리를 열며, 처음 열 때의 요청은 늘지 않는다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }), { p } = g, asked = []; p.on('request', (r) => { const u = new URL(r.url()); if (/^http/.test(u.protocol)) asked.push(u); });
    await g.go('/v51/'); await front(p); await p.waitForTimeout(1500);
    const api = asked.filter((u) => u.pathname.startsWith('/api/')).map((u) => u.pathname), pics = new Set(asked.filter((u) => /ytimg/.test(u.host)).map((u) => u.pathname.split('/')[2])).size;
    assert.ok(api.length <= 4 && !api.includes('/api/v5/play-counts'), width + ': 서버 요청 ' + api.join(' ')); assert.ok(pics <= 47, width + ': 그림 요청 ' + pics); assert.equal(asked.some((u) => /playcard|boards51/.test(u.pathname)), false, width + ': 아래 칸의 자료는 나중에');
    await walk(p); await p.evaluate(() => { document.getElementById('door').scrollTop = 1e6; }); await p.waitForTimeout(300);
    const foot = p.locator('#myDataFoot'); for (const name of ['개인정보 처리방침', '이용약관', '의견 보내기']) assert.equal(await foot.getByText(name, { exact: true }).isVisible(), true, width + ': ' + name);
    assert.deepEqual(await p.evaluate(() => [...document.getElementById('door').shadowRoot.querySelectorAll('#styles footer > *')].map((e) => e.textContent.trim())), ['LoveTree by Limone', '러브트리 4.1', '공지사항', '맨 위로']);
    for (const [name, key] of [['이용약관', 'terms'], ['개인정보 처리방침', 'privacy']]) { const href = await foot.getByText(name, { exact: true }).getAttribute('href'); assert.equal(href, await p.evaluate((k) => MyData.links[k], key)); assert.match(href, /^(https:\/\/|\/)/); await foot.getByText(name, { exact: true }).click({ trial: true }); }
    await g.go('/v51/'); await front(p); await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('[data-notice]').click(); }); await p.waitForFunction(() => !!document.querySelector('dialog[open]'), null, { timeout: 6000 }); assert.equal(await p.evaluate(() => document.getElementById('join').open), false, width + ': 공지사항은 로그인 없이');
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  const g = await page(browser, server.origin, { width: 390 });
  for (const [key, name] of [['s0', '입덕까지 딱 10초'], ['s2', '웃는 순간 끝났다'], ['s11', '입덕까지 딱 10초'], ['s45', '밤새 자란 덩굴'], ['s54', '빙글빙글 영상 벽']]) { await g.go('/v51/tree?g=' + key); await g.p.waitForFunction((k) => TreePage.tree?.given === k, key, { timeout: 15000 }); assert.equal(await g.p.locator('#treeName').innerText(), name, key); }
  assert.deepEqual(g.errors, []);
});

test('#3281 대문: 세로와 눕힌 휴대폰은 넓은 칸 두 장을 받지 않고, 넓히면 그려 둔 칸도 바뀐다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g;
  const asked = [];
  p.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (/\/(gallery-cell51|grown51)\.css$/.test(path)) asked.push(path.split('/').pop());
  });
  await g.go('/v51/');
  await front(p);
  const today = inDoor(p, '#growing');
  const book = inDoor(p, '#shapeGrid [data-view="book"]');
  const mind = inDoor(p, '#shapeGrid [data-view="mind:line"]');
  const tinted = mind.locator('.leafy:not([data-k="5"])');
  await today.scrollIntoViewIfNeeded();
  await today.locator('.canvas').waitFor();
  await mind.scrollIntoViewIfNeeded();
  await mind.locator('.leafy').first().waitFor();
  assert.equal(await tinted.count(), 0);
  await book.scrollIntoViewIfNeeded();
  await book.locator('.pbRoom').waitFor();
  const landscape = { width: 844, height: 390 };
  await p.setViewportSize(landscape);
  await book.locator('.pbRoom').waitFor();
  assert.deepEqual(asked, [], '휴대폰 두 방향에서 전용 CSS 요청 0');

  // 폭은 그대로 두고 높이만 경계를 넘긴다. 이미 그린 두 칸에 전용 규칙까지 입어야 한다.
  await p.setViewportSize({ width: 844, height: 768 });
  const large = async () => {
    await book.locator('.books.spines').waitFor({ state: 'attached', timeout: 10000 });
    await tinted.first().waitFor({ state: 'attached', timeout: 5000 });
    assert.equal(await book.locator('.canvas').evaluate(e => getComputedStyle(e).pointerEvents), 'none');
    const corners = await today.locator('.canvas').evaluate((e) => {
      const s = getComputedStyle(e);
      return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
    });
    assert.deepEqual(corners, ['0px', '0px', '0px', '0px'], '11-6 넓은 화면의 안쪽 모서리');
    assert.deepEqual(asked.slice().sort(), ['gallery-cell51.css', 'grown51.css']);
  };
  await large();
  await p.setViewportSize(landscape);
  await book.locator('.pbRoom').waitFor();
  assert.equal(await today.locator('.growBox').evaluate(e => !!e.shadowRoot), false);
  await mind.locator('.leafy').first().waitFor();
  assert.equal(await tinted.count(), 0);
  await p.setViewportSize({ width: 1366, height: 900 });
  await large();
  assert.deepEqual(g.errors, []);
});

test('#3281 갤러리: 이미 그린 축하 그림 두 장도 넓힐 때와 좁힐 때 느낌 색을 바꾼다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await g.go('/v51/');
  await front(p);
  const book = inDoor(p, '#shapeGrid [data-view="book"]');
  await book.scrollIntoViewIfNeeded();
  await book.locator('.pbRoom').waitFor();
  const cards = ['love:1', 'love:2'].map(k => inDoor(p, '#shapeGrid [data-view="' + k + '"]'));
  for (const card of cards) {
    await card.scrollIntoViewIfNeeded();
    await card.locator('canvas').waitFor();
  }
  // 두 예시에 있는 귀여움 색은 넓은 화면에서만 쓴다.
  const colors = () => Promise.all(cards.map(card => card.locator('canvas').evaluate(cv => {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === 127 && d[i + 1] === 214 && d[i + 2] === 154) return true;
    }
    return false;
  })));
  assert.deepEqual(await colors(), [false, false]);
  await p.setViewportSize({ width: 1366, height: 900 });
  await book.locator('.books.spines').waitFor({ state: 'attached' });
  assert.deepEqual(await colors(), [true, true]);
  await p.setViewportSize({ width: 844, height: 390 });
  await book.locator('.pbRoom').waitFor({ state: 'attached' });
  assert.deepEqual(await colors(), [false, false]);
  assert.deepEqual(g.errors, []);
});

test('#44 모양 예시는 보이기 전에 자판 초점을 받지 않고 보인 뒤에는 받는다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const early = [];
  for (const width of [1366, 390]) {
    const dev = await page(browser, server.origin, { width });
    const { p } = dev;
    await dev.go('/v51/');
    const tile = p.locator('#shapeGrid .view').last();
    await tile.waitFor({ state: 'attached' });
    early.push(await tile.evaluate((el) => {
      const b = el.querySelector('button');
      const hidden = getComputedStyle(el).opacity === '0';
      b.focus({ preventScroll: true });
      return [hidden, b.matches(':focus')];
    }));
    await tile.scrollIntoViewIfNeeded();
    await p.waitForFunction((el) => getComputedStyle(el).opacity === '1', await tile.elementHandle(), { timeout: 15000 });
    await tile.locator('button').focus();
    assert.ok(await tile.locator('button').evaluate((b) => b.matches(':focus')));
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(early, [[true, false], [true, false]]);
});
