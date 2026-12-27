// #2840 (2 연결) 러브트리 5.1 화면 시험 — 대문.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 대문이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, VIDEO, REQUIRE, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
import { setAt, oldHome } from './helpers/v51-mine.mjs';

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
    const got = await dev.p.evaluate(() => ({ door: !document.getElementById('door').hidden, home: document.getElementById('flow').hidden, shadow: !!document.getElementById('door').shadowRoot }));
    assert.deepEqual(got, { door: true, home: true, shadow: true }, width + ': 5.1 대문이 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 대문 콘솔 오류 0');
    await dev.ctx.close();
  }
});

// ================= #3063 대문(손님의 첫 화면) =================
const front = (p) => p.waitForFunction(() => { const d = document.getElementById('door'); return document.documentElement.classList.contains('up') && !d.hidden && !!d.shadowRoot?.querySelector('#shapeGrid')?.shadowRoot; }, null, { timeout: 20000 });
// 화면을 한 폭씩 내려 가까이 온 것까지 모두 그리게 한다.
// 모양 칸은 여덟(휴대폰 여섯)만 서 있다. 스무 칸을 볼 때는 펼친다
const more = (p) => p.evaluate(() => document.getElementById('door').shadowRoot.querySelector('#shapeGrid').shadowRoot.querySelector('.galMore')?.click());
const walk = async (p) => { await more(p); for (let y = 0, last = false; !last; y += 500) { last = await p.evaluate((y) => { const d = document.getElementById('door'); d.scrollTop = y; return d.scrollTop + d.clientHeight >= d.scrollHeight - 2; }, y); await p.waitForTimeout(60); }      // 가까이 가면 차는 칸이 있어 끝은 그때그때 잰다
  await p.waitForFunction(() => [...document.getElementById('door').shadowRoot.querySelector('#shapeGrid').shadowRoot.querySelectorAll('.view')].every((x) => x.classList.contains('ready')), null, { timeout: 20000 }); };
// 대문 전체: 화면 밖으로 나간 것 · 44px 못 되는 누름 칸 · 대비 4.5 못 되는 글
const audit = (p) => p.evaluate(() => {
  const door = document.getElementById('door'), W = innerWidth, wide = [], small = [], faint = [];
  const rgb = (s) => { const m = s.match(/[\d.]+/g).map(Number); return /^color\(srgb/.test(s) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const under = (e) => { const list = []; for (let n = e; n; n = n.assignedSlot || n.parentElement || n.getRootNode().host) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none' && /url|gradient/.test(s.backgroundImage)) return null; const c = rgb(s.backgroundColor); if (c[3]) list.push(c); if (c[3] === 1) break; } return list.reverse().reduce((a, c) => over(c, a), [255, 255, 255, 1]); };
  const go = (root) => { for (const e of root.querySelectorAll('*')) {
    if (e.shadowRoot && !e.closest('[inert]')) go(e.shadowRoot);
    if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('.sky,[inert],.demoPic,[aria-hidden=true]')) continue;
    const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
    if (!e.closest('#piles,.tourTabs') && (b.right > W + 1 || b.left < -1)) wide.push(e.tagName + '#' + e.id + '.' + (e.className.baseVal ?? e.className));
    if (e.matches('button,a') && !e.closest('#progress')) {      // 오른쪽 점은 디자인의 사이가 24px 이라 서로 겹치지 않고 세로 44 를 만들 수 없다(가로만 44, #3213 10-6 시험이 따로 본다)
      let w = b.width, h = b.height; const a = getComputedStyle(e, '::after'); if (a.content !== 'none' && a.position === 'absolute') { w = Math.max(w, parseFloat(a.width) || 0); h = Math.max(h, parseFloat(a.height) || 0); } if (w < 43.5 || h < 43.5) small.push((e.id || e.className || e.textContent.trim()) + ' ' + w.toFixed(0) + 'x' + h.toFixed(0)); }
    const said = [...e.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent)); if (!said) continue;
    const back = under(e); if (!back) continue; const s = getComputedStyle(e), ink = over(rgb(s.color), back), [hi, lo] = [lum(ink), lum(back)].sort((x, y) => y - x), ratio = (hi + .05) / (lo + .05);
    if (ratio < 4.5) faint.push(e.textContent.trim().slice(0, 14) + ' ' + ratio.toFixed(2));
  } };
  go(door.shadowRoot); const foot = document.getElementById('myDataFoot'); if (foot) go({ querySelectorAll: () => foot.querySelectorAll('*') });
  return { wide: [...new Set(wide)], small: [...new Set(small)], faint: [...new Set(faint)], over: Math.max(door.scrollWidth - door.clientWidth, document.documentElement.scrollWidth - W) };
});

test('#3063 5.1 손님 첫 화면은 대문이다: 11판의 열두 칸 · 스무 모양 · 추천, 일곱 너비에서 넘침 0 · 44px · 대비 4.5, 화면 밖 그림은 나중에', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const theme of ['dark', 'light']) {
    const g = await page(browser, server.origin, { width: 390, theme });
    const pics = []; g.p.on('request', (r) => { if (/ytimg\.com\/vi/.test(r.url())) pics.push(r.url()); });
    await g.go('/v51/'); await front(g.p); await g.p.waitForTimeout(700);
    if (theme === 'dark') {
      const near = pics.length;
      const far = await g.p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return { drawn: r.querySelector('#shapeGrid').shadowRoot.querySelectorAll('.shrink > *').length, demos: ['easyShow', 'chanShow', 'vipShow', 'eyeShow', 'followShow', 'cardShow', 'moveShow', 'tour', 'playGrid'].filter((k) => r.getElementById(k).shadowRoot || r.getElementById(k).childElementCount).length, frames: r.querySelectorAll('iframe').length, eager: [...r.querySelectorAll('#piles img')].filter((i) => i.loading !== 'lazy').length}; });
      assert.deepEqual(far, { drawn: 0, demos: 0, frames: 0, eager: 0 }, '첫 화면에서는 모양 칸과 시연을 그리지 않고, 줄의 그림은 나중에 부른다');
      await walk(g.p); assert.ok(pics.length > near, '내려가면 그때 그림을 부른다: ' + near + ' → ' + pics.length);
    }
    const said = await g.p.evaluate(() => { const r = document.getElementById('door').shadowRoot, s = r.querySelector('#shapeGrid').shadowRoot; return {
      header: document.getElementById('homeTop').getClientRects().length > 0, parts: [...r.querySelectorAll('section')].map((s) => s.id),
      tiles: [...s.querySelectorAll('.view')].map((x) => x.dataset.view), names: [...s.querySelectorAll('.view > b')].map((b) => b.textContent),
      marks: [r.querySelectorAll('#piles .pile').length, r.querySelectorAll('#piles .rec').length], first: r.querySelector('#piles .pile > b').textContent }; });
    assert.equal(said.header, true, '머리줄은 사이트의 것 하나다');
    assert.deepEqual(said.parts, ['hello', 'easy', 'chan', 'vip', 'eye', 'follow', 'card', 'move', 'trees', 'moment', 'plays', 'styles'], '대문의 칸 차례');
    assert.deepEqual(said.tiles, ['blossom', 'starry', 'love:0', 'love:8', 'love:9', 'bloom', 'vine', 'mind:ring', 'mind:line', 'index', 'board', 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'list', 'love:1', 'love:2'], '한 그루, 여러 모습 스무 칸의 차례');
    assert.deepEqual(said.names.filter((n) => / · /.test(n)), ['나무 · 라임', '나무 · 해', '나무 · 꽃', '마인드맵 · 가운데', '마인드맵 · 감정별', '나무 · 서른 순간 축하', '나무 · 서른 순간 별']);
    assert.deepEqual([said.marks, said.first], [[46, 46], '산, 무대 위 다른 사람'], '추천 트리 마흔여섯에 모두 추천 표: ' + JSON.stringify(said));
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

test('#3063 5.1 대문: 칸을 누르면 그 모양의 예시 트리가 열리고, 서른 순간 축하는 보기로만 열린다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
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
    assert.deepEqual(g.errors, [], width + ' 화면 오류 0');
    await g.ctx.close();
  }
});

// ================= #3063 홈의 내 취향 =================
test('#3063 5.1 내 취향: 처음 한 번만 묻고, 손대지 않으면 들어온 것이 빠지지 않고, 이 기기에 남고, 나중에 고친다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const box = p.locator('dialog.tasteBox'), ready = () => p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick === 'tester_a', null, { timeout: 20000 }), edit = async () => { await setAt(p, 'record'); await p.locator('#mine .mnLi', { hasText: '내 취향 고르기' }).click(); await box.waitFor({ timeout: 15000 }); };
  const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('lt72.taste51')).tester_a), keys = () => p.evaluate(() => Taste.keys());
  await p.evaluate(async (VIDEO) => { await account.save({ name: '내 트리', skin: 'mind', moments: ['카리나 직캠', 'KARINA 직캠', '에스파 직캠'].map((v, i) => ({ momentKey: 'taste-0000' + i, id: VIDEO, start: 1 + i * 5, hit: 2 + i * 5, end: 5 + i * 5, whole: false, out: false, note: v, memo: '', shape: '별', vertical: false, videoTitle: v })) }); localStorage.setItem('lt72.taste51', '{}'); }, VIDEO);
  // #3213 처음에는 여섯 물음의 창이 뜬다. 모두 건너뛰어도 들어온 것은 그대로다.
  const wel = p.locator('#welcome'); await dev.go('/v51/'); await ready(); await p.waitForTimeout(700); assert.equal(await wel.count(), 0, '홈은 대문이라 묻지 않는다'); await dev.go('/v51/moments'); await wel.locator('.wcPals').waitFor({ timeout: 15000 }); assert.equal(await wel.evaluate((d) => d.contains(document.activeElement)), true, '초점이 창 안으로');
  const SIZES3 = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 768], [1920, 1080]], fit = (d) => { const r = d.getBoundingClientRect(), m = d.querySelector('.tasteMain,.wcBody'); return { out: r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5, over: Math.max(0, m.scrollWidth - m.clientWidth), small: [...d.querySelectorAll('button')].filter((b) => { const x = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), more = a.content !== 'none' && a.position === 'absolute'; return Math.max(x.width, more ? parseFloat(a.width) : 0) < 43.5 || Math.max(x.height, more ? parseFloat(a.height) : 0) < 43.5; }).map((b) => b.textContent) }; };
  for (let i = 0; i < 6; i++) { for (const [width, height] of SIZES3) { await p.setViewportSize({ width, height }); await p.waitForTimeout(40); assert.deepEqual(await wel.evaluate(fit), { out: false, over: 0, small: [] }, '물음 ' + (i + 1) + ' ' + width); } await wel.locator('footer .line').click(); }
  await p.setViewportSize({ width: 390, height: 844 }); await wel.locator('.wcFace.big').waitFor(); await wel.locator('footer .line').click(); assert.deepEqual(await kept(), { on: [], off: [], asked: true }); assert.deepEqual((await keys()).sort(), ['f:kpop', 'm:1', 'p:karina']);
  await dev.go('/v51/'); await ready(); await edit();
  assert.equal(await box.evaluate((d) => d.contains(document.activeElement)), true, '초점이 창 안으로');
  assert.deepEqual(await box.locator('[aria-pressed=true]').evaluateAll((b) => [...new Set(b.map((x) => x.dataset.k))].sort()), ['f:kpop', 'm:1', 'p:karina'], '이미 들어온 것이 켜져 있다');
  for (const [width, height] of SIZES3) { await p.setViewportSize({ width, height }); await p.waitForTimeout(80); assert.deepEqual(await box.evaluate(fit), { out: false, over: 0, small: [] }, width + ': 창이 잘리지 않고 누름 칸 44px'); }
  await p.setViewportSize({ width: 390, height: 844 });
  await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await kept(), { on: [], off: [], asked: true }); assert.deepEqual((await keys()).sort(), ['f:kpop', 'm:1', 'p:karina'], '[다 골랐어요]만 눌러도 그대로');
  await dev.go('/v51/moments'); await ready(); await p.locator('#mmGrid .mmCell').first().waitFor(); await p.waitForTimeout(900); assert.equal(await p.locator('dialog[open]').count(), 0, '두 번 묻지 않는다');
  // 고치기: 하나 빼고 하나 넣는다. 
  await edit();
  await box.locator('[data-k="p:karina"]').first().click(); await box.locator('[data-k="f:music"]').click(); await box.getByText('다 골랐어요').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await kept(), { on: ['f:music'], off: ['p:karina'], asked: true }); assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1']);
  await dev.go('/v51/'); await ready(); assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1'], '다시 열어도 그대로');
  // 고르다 닫으면 아무것도 바뀌지 않는다.
  await edit(); await box.locator('[data-k="f:kpop"]').first().click(); await p.keyboard.press('Escape'); await box.waitFor({ state: 'detached' });
  assert.deepEqual(await keys(), ['f:music', 'f:kpop', 'm:1'], '닫으면 바뀌지 않는다');
  // 저장이 안 되면 사실대로 알리고, 고른 것을 지킨 채 다시 시도한다.
  await edit(); await p.evaluate(() => { const real = Storage.prototype.setItem; window.heal = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await box.locator('[data-k="f:sport"]').click(); await box.locator('footer .yes').click();
  assert.match(await box.locator('.tasteFail').innerText(), /저장하지 못했어요/); assert.equal(await box.locator('footer .yes').innerText(), '다시 시도'); assert.equal(await box.locator('[data-k="f:sport"]').getAttribute('aria-pressed'), 'true');
  await p.evaluate(() => window.heal()); await box.locator('footer .yes').click(); await box.waitFor({ state: 'detached' });
  assert.deepEqual((await kept()).on, ['f:music', 'f:sport'], '다시 시도하면 저장된다');
  // 목록을 못 불러와도 고치는 단추는 남는다.
  await p.route('**/api/discover**', (r) => r.abort()); await dev.go('/v51/'); await ready(); await setAt(p, 'record'); assert.equal(await p.locator('#mine .mnLi', { hasText: '내 취향 고르기' }).isVisible(), true);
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
      assert.equal(await dev.p.locator('#brandHint').isVisible(), false, '홈은 대문이라 첫 방문 말풍선이 나오지 않는다'); await oldHome(dev.p);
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
test('#3281 대문 LP 칸은 보이는 동안만 소리를 듣고 재생 단추를 맞춘다', DOOR, async (t) => {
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
  await more(p);
  const card = inDoor(p, '.view[data-view=lp]');
  const settle = () => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))));
  const count = async () => {
    await settle();
    return p.evaluate(() => window.lpCounts());
  };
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
  assert.deepEqual(await count(), [0, heard - 2], '칸을 숨기면 소리 듣기도 풀린다');
  await p.evaluate(() => {
    Object.defineProperty(TreePage, 'playing', { configurable: true, get: () => true });
    Volume.set(37);
    LT.go('/');
  });
  await front(p);
  for (const box of [card, card]) {
    await p.evaluate(() => document.getElementById('door').scrollTo({ top: 0, behavior: 'instant' }));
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

test('#3376 대문 첫 줄: 일곱 친구의 차례와 한마디, 누르면 그 친구가 말하고 화면은 그대로, 점 열둘, 휴대폰의 두 단추 자리', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g; await g.go('/v51/'); await front(p);
  const look = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return { title: r.querySelector('h1').textContent, lead: r.querySelector('.lead').textContent, names: [...r.querySelectorAll('#family .buddy em b')].map((b) => b.textContent), says: [...r.querySelectorAll('#family .buddy em')].map((e) => e.textContent.slice(2)), floats: [...r.querySelectorAll('.sky figure button')].map((b) => b.ariaLabel.split(' · ')[1]).slice(0, 3), n: r.querySelectorAll('.sky figure').length, foot: innerHeight - document.getElementById('menu').getBoundingClientRect().top, low: ['#motion', '#hello .down'].map((s) => Math.round(Math.min(document.getElementById('door').getBoundingClientRect().bottom, document.getElementById('menu').getBoundingClientRect().top) - (s === '#motion' ? r.querySelector(s).getBoundingClientRect().bottom : r.querySelector('#hello').getBoundingClientRect().bottom - parseFloat(getComputedStyle(r.querySelector(s)).bottom)))) }; });
  assert.deepEqual([look.title, look.lead], ['좋아하는 마음이 자라요.', '스쳐 가는 순간의 감정을 붙잡아 쉽고 빠르게 소장하고 즐기기']);
  assert.deepEqual(look.names, ['팡이', '또리', '루나', '라임', '모니', '레미', '로지']);
  assert.deepEqual(look.says, ['방금 입꼬리 봤어!', '아, 나 여기서 반했지.', '한 편만 더… 진짜로.', '잠깐, 왼쪽 눈썹!', '답장은 이 장면으로!', '난 이거! 넌?', '너도 딱 여기서 쿵?']);
  assert.deepEqual([look.floats, look.n], [['산, 무대 위 다른 사람', '원이, 웃는 순간 끝났다', '정국, 이 눈빛 반칙'], 12]);
  assert.deepEqual(look.low, [22, 22], '멈춤과 아래 화살표는 메뉴 바로 위 22px'); assert.ok(look.foot >= 60, '아래 메뉴가 있다');
  await inDoor(p, '#family [data-guide="2"]').click();
  await p.waitForFunction(() => document.getElementById('door').shadowRoot.querySelector('#family .hi em')?.textContent.startsWith('루나'), null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => location.pathname), '/v51/', '친구를 눌러도 다른 화면으로 가지 않는다');
  const w = await page(browser, server.origin, { width: 1366 }); await w.go('/v51/'); await front(w.p);
  const dots = () => w.p.evaluate(() => [...document.getElementById('door').shadowRoot.querySelectorAll('#progress button')].map((b) => [b.getAttribute('aria-current') === 'true', Math.round(b.getBoundingClientRect().height)]));
  assert.deepEqual((await dots()).map((x) => x[0]), [true, ...Array(11).fill(false)], '점은 열둘이고 첫 칸부터 켜진다'); assert.deepEqual(new Set((await dots()).map((x) => x[1])), new Set([24]));
  assert.ok(await w.p.evaluate(() => parseFloat(getComputedStyle(document.getElementById('door').shadowRoot.querySelector('#progress button'), '::after').width) >= 44), '누름 칸은 가로 44');
  await inDoor(w.p, '#progress button').nth(6).click(); await w.p.waitForFunction(() => document.getElementById('door').shadowRoot.querySelectorAll('#progress button')[6].getAttribute('aria-current') === 'true', null, { timeout: 8000 });
  assert.deepEqual([g.errors, w.errors], [[], []]);
});

// ================= #3376 대문을 디자인 11판으로 =================
const tourOf = (p, id) => p.evaluate((id) => { const r = document.getElementById('door').shadowRoot.getElementById(id).shadowRoot, b = r?.querySelector('.tour'); return b ? { live: b.classList.contains('live'), at: b.dataset.k || '', tabs: [...b.querySelectorAll('.tourTabs button')].map((x) => x.firstChild.textContent), ctl: [...b.querySelectorAll('.tourCtl button')].filter((x) => x.offsetWidth).map((x) => x.getAttribute('aria-label') || x.textContent), frames: b.querySelectorAll('iframe').length } : null; }, id);
const toShow = (p, id) => p.evaluate((id) => document.getElementById('door').shadowRoot.getElementById(id).scrollIntoView({ block: 'center', behavior: 'instant' }), id);
const inTour = (p) => p.frames().find((f) => /\/v51\/tree\?.*tour=1/.test(f.url()));
const films = (f) => f.evaluate(() => (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe?.isConnected).length);
const lively = async (browser, server, { width = 1366, motion = 'no-preference', save = false } = {}) => {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width < 761 ? 844 : 900 }, reducedMotion: motion, hasTouch: width < 761, isMobile: width < 761 }), p = await ctx.newPage(), errors = [], wrote = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.on('request', (r) => { if (r.method() !== 'GET' && !r.url().endsWith('/auth/refresh')) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
  await p.addInitScript((save) => { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.brandPin', 'wave'); if (save) Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, addEventListener() {} } }); }, save);
  await p.goto(server.origin + '/v51/', { waitUntil: 'load' }); await front(p); return { ctx, p, errors, wrote };
};

test('#3376 순간의 여러 모습: 가까워질 때 받고, 진짜 트리 화면이 소리 없이 돌며, [다시 보기] · [멈춤]과 이름이 듣고, 떠나면 멈춘다', { ...DOOR, timeout: 240000 }, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const a = await lively(browser, server, { width }), { p } = a;
    await p.waitForTimeout(500); assert.equal(p.frames().length, 1, width + ': 첫 화면에서는 시연을 받지 않는다');
    await toShow(p, 'tour'); await p.waitForFunction(() => document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot, null, { timeout: 15000 }); await toShow(p, 'tour');
    await p.waitForFunction(() => { const b = document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot.querySelector('.tour'); return b.classList.contains('live') && b.dataset.k === 'book'; }, null, { timeout: 40000 });
    const first = await tourOf(p, 'tour');
    assert.deepEqual(first.tabs, ['그림책', 'LP', '달력', '밤 덩굴', '놀이', '회전 카드', '마인드맵', '감정길', '영상 벽', '서른 개'], width + ': 장면의 차례');
    assert.deepEqual([first.ctl, first.frames], [['이 장면 다시 보기', '앞 장면', '멈춤', '다음 장면'], 1]);
    const f = inTour(p); await f.waitForFunction(() => TreePage.tree?.skin === 'book' && (window.__yt?.players || []).some((x) => !x.destroyed && x.iframe?.isConnected), null, { timeout: 15000 });
    const film = await f.evaluate(() => { const at = (r) => [...r.querySelectorAll('iframe')].concat(...[...r.querySelectorAll('*')].filter((n) => n.shadowRoot).map((n) => at(n.shadowRoot))), b = at(document).map((x) => x.getBoundingClientRect()); return { size: b.map((x) => [x.width, x.height]), mute: (window.__yt?.players || []).filter((x) => !x.destroyed).map((x) => x.opts?.playerVars?.mute ?? x.muted ?? x.isMuted?.()) }; });
    assert.ok(film.size.length === 1 && film.size.every(([w, h]) => w >= 200 && h >= 200), width + ': 재생기는 하나이고 200×200 아래로 줄지 않는다 ' + JSON.stringify(film)); assert.ok(film.mute.every((m) => m === true || +m === 1), width + ': 소리 없이 ' + JSON.stringify(film.mute));
    const knob = (name) => inDoor(p, '#tour .tourCtl button[aria-label="' + name + '"]');
    await knob('멈춤').click(); await knob('이어 보기').waitFor(); const was = (await tourOf(p, 'tour')).at; await p.waitForTimeout(8500); assert.equal((await tourOf(p, 'tour')).at, was, width + ': 멈추면 넘어가지 않는다'); await knob('이어 보기').click(); await knob('멈춤').waitFor();
    for (const [name, k, skin] of [['달력', 'calendar', 'calendar'], ['영상 벽', 'wall', 'wall']]) {
      await inDoor(p, '#tour .tourTabs button').filter({ hasText: name }).click(); await p.waitForFunction((k) => { const b = document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot.querySelector('.tour'); return b.dataset.k === k && b.classList.contains('live') && !b.classList.contains('wait'); }, k, { timeout: 15000 });
      assert.equal(await f.evaluate(() => TreePage.tree.skin), skin, width + ': 누른 장면'); assert.ok(await films(f) <= 1, width + ': 재생기는 언제나 하나');
    }
    await inDoor(p, '#tour .tourTabs button').filter({ hasText: '놀이' }).click(); await f.waitForFunction(() => Arcade.on, null, { timeout: 8000 });
    await p.evaluate(() => { document.getElementById('door').scrollTop = 0; }); if (width > 760) await f.waitForFunction(() => !Arcade.on && (window.__yt?.players || []).every((x) => x.destroyed || !x.iframe?.isConnected || x.state !== 1), null, { timeout: 8000 });
    assert.deepEqual(a.wrote, [], width + ': 시연은 서버에 아무것도 쓰지 않는다'); assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => /tasteAsked|limoOut|doorDone/.test(k))), false, width + ': 시연 창의 설정이 이 기기에 남지 않는다');
    await p.evaluate(() => LT.go('/play')); await p.waitForFunction(() => document.getElementById('door').hidden); await p.waitForTimeout(400); assert.equal(p.frames().filter((x) => /tour=1/.test(x.url())).length, 0, width + ': 다른 화면으로 가면 시연 창을 거둔다');
    assert.deepEqual(a.errors, [], width + ' 화면 오류 0'); await a.ctx.close();
  }
});

test('#3376 자료 아끼기와 움직임 줄이기: 영상 시연은 받지도 틀지도 않다가 누르면 돈다', { ...DOOR, timeout: 180000 }, async (t) => {
  const { server, browser } = await start(t);
  for (const [tag, opt] of [['자료 아끼기', { save: true }], ['움직임 줄이기', { motion: 'reduce' }]]) {
    const b = await lively(browser, server, opt), { p } = b;
    for (const id of ['vipShow', 'eyeShow', 'followShow', 'tour']) { await toShow(p, id); await p.waitForFunction((id) => document.getElementById('door').shadowRoot.getElementById(id).shadowRoot, id, { timeout: 15000 }); await toShow(p, id); await p.waitForTimeout(1200); }
    assert.equal(p.frames().length, 1, tag + ': 저절로 받지 않는다'); assert.equal((await tourOf(p, 'tour')).live, false);
    await inDoor(p, '#tour .tourPoke').click(); await p.waitForFunction(() => document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot.querySelector('.tour').classList.contains('live'), null, { timeout: 40000 });
    assert.equal(await inDoor(p, '#tour .tourPoke').count(), 0, tag + ': 재생기 위에는 아무것도 없다'); assert.deepEqual(b.errors, [], tag); await b.ctx.close();
  }
});

test('#3376 대문의 체험 셋: 저마다 한 칸이고, 따라 하기는 원본과 나란히 추는 것부터 돌며, 시연 영상은 그 칸이 보일 때만 받고, 재생기 위에는 아무것도 없다', { ...DOOR, timeout: 180000 }, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const b = await lively(browser, server, { width }), { p } = b, films = []; p.on('request', (r) => { if (/limone\/show\/.*\.mp4/.test(r.url())) films.push(new URL(r.url()).pathname.split('/').pop()); });
    for (const id of ['vipShow', 'eyeShow']) { await toShow(p, id); await p.waitForFunction((id) => !!document.getElementById('door').shadowRoot.getElementById(id).shadowRoot?.querySelector('iframe.ext'), id, { timeout: 20000 }); }
    assert.deepEqual(films, [], width + ': 다른 칸에서는 시연 영상을 받지 않는다'); assert.match((await tourOf(p, 'eyeShow')).src || await inDoor(p, '#eyeShow iframe.ext').getAttribute('src'), /then=Gt1dc2l2bsE/);
    await toShow(p, 'followShow'); await p.waitForFunction(() => !!document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot, null, { timeout: 15000 }); await toShow(p, 'followShow');
    await p.waitForFunction(() => { const r = document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot, v = r.querySelector('video.dnV'); return v && v.currentTime > .3 && r.querySelector('.dnSrc iframe'); }, null, { timeout: 40000 }); assert.deepEqual(films, ['side.mp4'], width + ': 나란히 추는 것 하나만');
    const seat = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot, f = r.querySelector('.dnSrc iframe').getBoundingClientRect(), hit = [[.5, .5], [.05, .1], [.95, .9]].map(([x, y]) => r.elementFromPoint(f.left + f.width * x, f.top + f.height * y)?.tagName); return [f.width >= 200 && f.height >= 200, hit]; });
    assert.deepEqual(seat, [true, ['IFRAME', 'IFRAME', 'IFRAME']], width + ': 재생기 ' + JSON.stringify(seat)); await inDoor(p, '#followShow .tourCtl .main').click(); await p.waitForFunction(() => document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot.querySelector('video.dnV').paused, null, { timeout: 5000 });
    assert.deepEqual(b.errors, [], width + ''); await b.ctx.close();
  }
});

test('#3376 대문의 단추는 이미 있는 기능으로 간다: 담기 · 내 채널 · 체험 · 북마크 · 재생목록 · 놀이 · 트리, 갈 곳이 없는 단추는 없다', { ...DOOR, timeout: 180000 }, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 1366 }), { p } = g;
  const home = async () => { await g.go('/v51/'); await front(p); await walk(p); };
  const dialog = () => p.waitForFunction(() => !!document.querySelector('dialog[open]') || Composer.on, null, { timeout: 8000 });
  await home();
  const said = await p.evaluate(() => { const all = [], go = (r) => { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) go(e.shadowRoot); if (e.matches('button,a') && e.checkVisibility()) all.push(e.textContent.trim() || e.getAttribute('aria-label')); } }; go(document.getElementById('door').shadowRoot); return all; });
  for (const gone of ['내 링크로 춰 보기', '맡겨 보기', '내 점수표', '발표 자료']) assert.equal(said.some((x) => x?.includes(gone)), false, '아직 없는 기능의 단추: ' + gone);
  assert.ok(said.includes('내 성적표 보기')); await p.locator('#door #cardShow').getByRole('button', { name: '내 성적표 보기' }).click(); await p.waitForFunction(() => document.getElementById('join').open, null, { timeout: 8000 }); await home();      // 손님은 들어온 뒤에
  await p.locator('#door #chanShow').getByRole('button', { name: '내 채널 담기' }).click(); await dialog(); await home();
  await p.locator('#door #shelf button').first().click(); await dialog(); await home();
  await p.locator('#door #shelf button').nth(1).click(); await dialog(); await home();
  await inDoor(p, '#come').click(); await p.waitForFunction(() => document.getElementById('join').open || location.pathname === '/v51/trees', null, { timeout: 5000 }); await home();
  const names = await p.locator('#door #playGrid').getByRole('button').allTextContents(); for (const n of ['뭐야, 이 사람?', '취향 월드컵', '러비톡']) assert.ok(names.some((x) => x.includes(n)), n + ' ' + names.join());
  await p.locator('#door #playGrid').getByRole('button', { name: /해 보기/ }).first().click(); await p.waitForFunction(() => Arcade.on, null, { timeout: 8000 }); await p.evaluate(() => Arcade.shut()); await home();
  await inDoor(p, '#piles .pile').nth(1).click(); await p.waitForFunction(() => location.pathname === '/v51/tree' && TreePage.tree?.given, null, { timeout: 8000 }); await home();
  for (const [id, to] of [['vip', '/v51/vip/?list=1'], ['eye', '/v51/vip/?list=sport'], ['follow', '/v51/dance/']]) { await p.locator('#door #' + id).locator('[data-near]').click(); await p.waitForFunction((to) => location.pathname + location.search === to, to, { timeout: 15000 }); await home(); }
  assert.deepEqual(g.errors, []);
});

test('#3376 로그인한 뒤에도 홈은 대문이고, /door 와 같으며, 약관과 의견은 맨 아래에 있고, 전의 회원 홈은 나오지 않는다', DOOR, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/door'); await front(p); await p.waitForFunction(() => Store.nick === 'tester_a');
  assert.deepEqual(await p.evaluate(() => [document.getElementById('door').shadowRoot.querySelectorAll('section').length, document.getElementById('flow').hidden, document.getElementById('homeTop').getClientRects().length > 0]), [12, true, true]);
  await dev.go('/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick === 'tester_a'); await front(p);
  assert.deepEqual(await p.evaluate(() => [document.getElementById('flow').hidden, document.querySelector('#menu .now')?.dataset.do, [...document.querySelectorAll('#door>#myDataFoot :is(a,button)')].map((e) => e.textContent), document.getElementById('door').shadowRoot.querySelector('#come b').textContent.length > 0]), [true, 'top', ['의견 보내기', '개인정보 처리방침', '이용약관'], true]);
  // 다른 화면에 갔다가 [홈]을 누르면 대문이고, 한 번 더 누르면 첫 칸으로 올라간다
  await p.locator('#menu [data-do=browse]').click(); await p.waitForFunction(() => !document.getElementById('moments').hidden); await p.locator('#menu [data-do=top]').click(); await front(p); await p.evaluate(() => { document.getElementById('door').scrollTop = 1500; }); await p.locator('#menu [data-do=top]').click(); await p.waitForFunction(() => document.getElementById('door').scrollTop < 40);
  await p.locator('#meGo').click(); assert.equal(await p.locator('#mine', { hasText: '대문 보기' }).count(), 0, '[대문 보기]는 없앴다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 받은 링크를 끝까지 본 손님에게만 대문을 한 번 이어 준다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const g = await page(browser, server.origin, { width }), { p } = g, got = []; p.on('request', (r) => { if (/doorway\.(js|css)/.test(r.url())) got.push(r.url()); });
    // 마지막 순간의 끝까지 틀어 둔다. 끝난 것은 트리 화면이 스스로 알린다
    const watch = async () => {
      const [from, end] = await p.evaluate(() => { const m = TreePage.tree.moments.filter((x) => !x.out).at(-1); window.done9 = 0; document.addEventListener('lt-treedone', () => { window.done9 = 1; }, { once: true }); TreePage.play(m.momentKey); return [m.start, m.end]; }); assert.ok(end > from);
      await p.waitForFunction((from) => (window.__yt?.players || []).some((x) => !x.destroyed && x.state === 1 && x.getCurrentTime() > from + .8), from, { timeout: 15000 });
      await p.evaluate((end) => window.__yt.players.filter((x) => !x.destroyed).at(-1).seekTo(end - .4), end); await p.waitForFunction(() => window.done9, null, { timeout: 15000 });
    };
    await g.go('/v51/tree?g=s3'); await p.waitForFunction(() => TreePage.tree?.given === 's3', null, { timeout: 15000 }); await p.waitForTimeout(500); assert.deepEqual(got, [], '다 보기 전에는 받지 않는다');
    await watch(); const card = p.locator('#doorway'); await card.waitFor({ timeout: 8000 });
    assert.deepEqual([await card.locator('b').innerText(), await card.locator('button').allTextContents()], ['이 나무가 자란 곳, 러브트리', ['구경하기', '다시 보기', '✕']]);
    assert.ok(await card.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && [...e.querySelectorAll('button')].every((b) => b.offsetHeight >= 44); }), width + ': 화면 안 · 44px');
    await card.locator('.dwX').click(); assert.equal(await card.count(), 0); await watch(); await p.waitForTimeout(1600); assert.equal(await card.count(), 0, '닫은 링크에서는 다시 나오지 않는다');
    await g.go('/v51/tree?g=s4'); await p.waitForFunction(() => TreePage.tree?.given === 's4', null, { timeout: 15000 }); await watch(); await card.locator('.dwGo').click(); await p.waitForFunction(() => location.pathname === '/v51/door'); await front(p); assert.equal(await card.count(), 0);
    await g.go('/v51/tree?g=s5'); await p.waitForFunction(() => TreePage.tree?.given === 's5', null, { timeout: 15000 }); await watch(); await p.waitForTimeout(1600); assert.equal(await card.count(), 0, '대문을 본 사람에게는 나오지 않는다');
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  const me = await device(browser, server.origin, { width: 1366 }); await me.p.evaluate(() => localStorage.removeItem('lt72.doorSeen')); await me.go('/v51/tree?g=s3'); await me.p.waitForFunction(() => TreePage.tree?.given === 's3' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await me.p.evaluate(() => document.dispatchEvent(new Event('lt-treedone'))); await me.p.waitForTimeout(1600); assert.equal(await me.p.locator('#doorway').count(), 0, '회원에게는 나오지 않는다'); assert.deepEqual(me.errors, []);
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

test('#3281 대문: 세로와 눕힌 휴대폰은 넓은 칸의 전용 꾸밈을 받지 않고, 넓히면 그려 둔 칸도 바뀐다', DOOR, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 390 }), { p } = g;
  const asked = [];
  p.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (/\/gallery-cell51\.css$/.test(path)) asked.push(path.split('/').pop());
  });
  await g.go('/v51/');
  await front(p);
  await more(p);
  const book = inDoor(p, '#shapeGrid [data-view="book"]');
  const mind = inDoor(p, '#shapeGrid [data-view="mind:line"]');
  const tinted = mind.locator('.leafy:not([data-k="5"])');
  await mind.scrollIntoViewIfNeeded();
  await mind.locator('.leafy').first().waitFor();
  assert.equal(await tinted.count(), 0);
  await book.scrollIntoViewIfNeeded();
  await book.locator('.pbRoom').waitFor();
  const landscape = { width: 844, height: 390 };
  await p.setViewportSize(landscape);
  await book.locator('.pbRoom').waitFor();
  assert.deepEqual(asked, [], '휴대폰 두 방향에서 전용 CSS 요청 0');

  // 폭은 그대로 두고 높이만 경계를 넘긴다. 이미 그린 칸에 전용 규칙까지 입어야 한다.
  await p.setViewportSize({ width: 844, height: 768 });
  const large = async () => {
    await book.locator('.books.spines').waitFor({ state: 'attached', timeout: 10000 });
    await tinted.first().waitFor({ state: 'attached', timeout: 5000 });
    assert.equal(await book.locator('.canvas').evaluate(e => getComputedStyle(e).pointerEvents), 'none');
    assert.deepEqual(asked.slice().sort(), ['gallery-cell51.css']);
  };
  await large();
  await p.setViewportSize(landscape);
  await book.locator('.pbRoom').waitFor();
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
  await more(p);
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
    await front(p); await more(p);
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
