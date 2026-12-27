import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
// #2840 (2 연결) 러브트리 5.1 화면 시험 — 트리 모양.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 트리 화면의 모양 칸이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, VIDEO, REQUIRE, page, device, MOMENTS, auditHitOwners, auditOverlapOwners, launchV5BrowserWithYouTubeFake, serverTrees } from './helpers/v5-server-2840.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3063 5.1 트리 모양: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    const key = await dev.p.evaluate(async (ms) => (await account.save({ name: '모양 시험', skin: 'mind', moments: ms })).key, MOMENTS.slice(0, 2).map((m, i) => ({ ...m, momentKey: 'shape-moment-' + String(i + 1).padStart(5, '0'), note: '순간 ' + (i + 1), videoTitle: '영상 ' + (i + 1) })));
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !document.getElementById('treePage').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(300);
    const got = await dev.p.evaluate(() => {
      const page = document.getElementById('treePage'), shape = document.getElementById('treeShape'), r = shape.getBoundingClientRect();
      return { tree: page.classList.contains('held') || !page.hidden, shape: !shape.hidden, w: r.width, h: r.height };
    });
    assert.ok(got.tree && got.shape && got.w > 0 && got.h > 0, width + ': 5.1 트리 모양 칸이 열렸다 ' + JSON.stringify(got));
    assert.deepEqual(dev.errors, [], width + ': 트리 모양 콘솔 오류 0');
    await dev.ctx.close();
  }
});

// #3045 (2) 보기 15종 누름 칸 주인 확인: 겹쳐 그리는 보기와 겹침 없는 보기를 나눠 본다(도우미는 tests/helpers/v5-server-2840.mjs).
const HIT_MOMENTS = Array.from({ length: 7 }, (_, i) => ({
  momentKey: 'hito-moment-0000' + (i + 1), id: VIDEO, start: 1 + i * 2, hit: 2 + i * 2, end: 5 + i * 2, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i < 2 ? '메모 ' + (i + 1) : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1),
  ...(i < 2 ? { ticks: [] } : {})
}));
const HIT_CLEAN_VIEWS = ['재생목록', '마인드맵', '서른 칸', '달력', '그림책', '서재', '기억조각상', '길'];
const HIT_ALL_VIEWS = ['나무', '꽃 나무', '밤 덩굴', '재생목록', '마인드맵', '회전 카드', '서른 칸', '보드', '달력', 'LP', '그림책', '서재', '기억조각상', '영상 벽', '길'];

async function hitSettle(p) {
  // 유한한 애니메이션이 끝날 때까지(멈춘 것은 2.6초에서 끊는다) + 두 프레임.
  await p.evaluate(async () => {
    const roots = [document];
    for (let i = 0; i < roots.length; i += 1) for (const el of roots[i].querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
    const anims = [];
    for (const root of roots) { try { anims.push(...root.getAnimations({ subtree: true })); } catch { } }
    await Promise.race([Promise.all(anims.filter((a) => { try { return a.effect.getTiming().iterations !== Infinity; } catch { return false; } }).map((a) => a.finished.catch(() => { }))), new Promise((r) => setTimeout(r, 1800))]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await p.waitForTimeout(100);
}

async function hitShapeVisible(p) {
  await p.evaluate(() => {
    const tp = document.getElementById('treePage');
    tp.scrollTop = tp.scrollHeight;
    const sh = document.getElementById('treeShape');
    const r = sh.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 56) tp.scrollTop += (r.top + r.height / 2) - (56 + 724 / 2);
  });
  await p.waitForTimeout(150);
}

async function hitAuditViews(browser, server, width, themes) {
  const rows = []; const fails = [];
  let key = '';
  for (const theme of themes) {
    const tag = width + '-' + theme;
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme, lang: 'ko' });
    await go('/auth/login?next=%2Fv5%2F');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(500);
    // 보기 15종은 트리 하나(책 하나)만 둔 서버에서 본다 — 두 번째 테마에서도 같은 트리를 다시 연다(서재가 책 하나면 겹침이 없다).
    if (!key) key = await p.evaluate(async (M) => (await account.save({ name: '보기 누름 칸 시험 트리', skin: 'mind', moments: M })).key, HIT_MOMENTS);
    await go('/v5/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(600);
    for (const name of HIT_ALL_VIEWS) {
      if (await p.evaluate(() => document.getElementById('shapeMenu').hidden)) { await press51(p, '#seeShape'); await p.waitForTimeout(200); }
      await p.locator('#shapeMenu button', { hasText: name }).first().click();
      await p.waitForTimeout(60);
      await hitSettle(p);
      await hitShapeVisible(p);
      const lab = tag + ' view-' + name;
      const a = await p.evaluate(auditOverlapOwners, {});
      rows.push({ label: lab, count: a.count, owned: a.rows.filter((r) => r.owned > 0).length });
      if (!a.count) fails.push([lab, 'count', 0]);
      if (a.padSteal.length) fails.push([lab, 'padSteal', a.padSteal.length, a.padSteal.slice(0, 4)]);
      if (a.blocked.length) fails.push([lab, 'blocked', a.blocked.length, a.blocked.slice(0, 4)]);
      if (a.smallFront.length) fails.push([lab, 'smallFront', a.smallFront.length, a.smallFront.slice(0, 6)]);
      if (name === '회전 카드') {
        // 앞 카드의 순간 면은 누를 수 있는 '카드 뒤집기' 면이 덮는다 — 그 면과 번호 점 단추로 모든 순간에 닿는다(그 셋을 확인).
        const rest = a.unreachable.filter((u) => !(/^순간 /.test(u) && /rom/.test(u)));
        if (rest.length) fails.push([lab, 'unreachable', rest.length, rest.slice(0, 4)]);
        if (!a.rows.some((r) => r.name === '카드 뒤집기 ↻' && r.owned > 0)) fails.push([lab, 'flip-missing', 0]);
        if (a.rows.filter((r) => /^\d+번째$/.test(r.name) && r.owned > 0).length < 3) fails.push([lab, 'orbit-missing', 0]);
      } else if (a.unreachable.length) fails.push([lab, 'unreachable', a.unreachable.length, a.unreachable.slice(0, 4)]);
      if (HIT_CLEAN_VIEWS.includes(name)) {
        const s = await p.evaluate(auditHitOwners, {});
        rows.push({ label: lab + ' (겹침 없음)', count: s.count });
        if (s.misses.length) fails.push([lab, 'misses', s.misses.length, s.misses.slice(0, 4).map((m) => m.name + ' <- ' + m.miss.map((x) => x.at + ':' + x.cover).join(' | '))]);
        if (s.small.length) fails.push([lab, 'small', s.small.length, s.small.slice(0, 6)]);
        if (s.overlaps.length) fails.push([lab, 'overlaps', s.overlaps.length, s.overlaps.slice(0, 6).map((o) => o.a + ' x ' + o.b + ' ' + o.w + 'x' + o.h)]);
        if (s.overflowX > 0) fails.push([lab, 'overflowX', s.overflowX]);
      }
    }
    if (!(await p.evaluate(() => document.getElementById('shapeMenu').hidden))) { await press51(p, '#seeShape'); await p.waitForTimeout(200); }
    if (errors.length) fails.push([tag + ' errors', errors.slice(0, 3)]);
    await ctx.close();
  }
  // #3045 서재(책 두 권): 책장 보기는 옆 책과 넘기기 화살표가 겹쳐 그리는 보기다 — 겹침 허용 규칙(누름 칸이 이웃을 가로채지 않음·모든 항목에 닿음)으로 본다(별도 계정·별도 서버 자료라 테마와 무관하게 한 번).
  {
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme: themes[0], lang: 'ko' });
    await go('/auth/login?next=%2Fv5%2F&as=subject-b');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b', null, { timeout: 20000 });
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(500);
    let key2 = '';
    for (const name of ['책장 첫 책', '책장 둘째 책']) key2 = await p.evaluate(async ([M, n]) => (await account.save({ name: n, skin: 'mind', moments: M })).key, [HIT_MOMENTS, name]);
    await go('/v5/tree?t=' + encodeURIComponent(key2));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(600);
    await press51(p, '#seeShape');
    await p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(200);
    await p.locator('#shapeMenu button', { hasText: '서재' }).first().click();
    await p.waitForTimeout(100);
    await hitSettle(p);
    await hitShapeVisible(p);
    const sh2 = await p.evaluate(auditOverlapOwners, {});
    const lab2 = width + ' view-서재(두 권)';
    rows.push({ label: lab2, count: sh2.count, owned: sh2.rows.filter((r) => r.owned > 0).length });
    if (!sh2.count) fails.push([lab2, 'count', 0]);
    if (sh2.padSteal.length) fails.push([lab2, 'padSteal', sh2.padSteal.length, sh2.padSteal.slice(0, 4)]);
    if (sh2.blocked.length) fails.push([lab2, 'blocked', sh2.blocked.length, sh2.blocked.slice(0, 4)]);
    if (sh2.smallFront.length) fails.push([lab2, 'smallFront', sh2.smallFront.length, sh2.smallFront.slice(0, 6)]);
    if (sh2.unreachable.length) fails.push([lab2, 'unreachable', sh2.unreachable.length, sh2.unreachable.slice(0, 4)]);
    // 옆 책은 넘기기 화살표('앞 책'·'다음 책')에 일부 가리고, 화살표를 눌러 앞으로 가져올 수 있다(화살표가 눌리고 옆 책이 가림을 갖는다).
    if (!(sh2.rows.some((r) => /앞 책/.test(r.name) && r.owned > 0) && sh2.rows.some((r) => /다음 책/.test(r.name) && r.owned > 0))) fails.push([lab2, 'arrows', 0]);
    if (!(sh2.rows.filter((r) => /책장 (첫|둘째) 책/.test(r.name) && r.covered > 0).length >= 1 && sh2.rows.some((r) => /책장 (첫|둘째) 책/.test(r.name) && r.owned > 0))) fails.push([lab2, 'books', 0]);
    if (errors.length) fails.push([width + ' shelf-errors', errors.slice(0, 3)]);
    await ctx.close();
  }
  return { rows, fails };
}

test('#3045 보기 15종 390: 겹쳐 그리는 보기는 누름 칸이 이웃을 가로채지 않고 모든 항목에 닿는다 · 겹침 없는 보기 8종은 주인·44px·겹침 0 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditViews(browser, server, 390, ['dark', 'light']);
  assert.equal(out.rows.length, 47, '보기 15종 + 겹침 없는 보기 8종 × 두 테마 + 서재 두 권 1');
  assert.deepEqual(out.fails, [], '390 보기 15종: 걸림 0 — ' + JSON.stringify(out.fails));
});

test('#3045 보기 15종 1366: 겹쳐 그리는 보기는 누름 칸이 이웃을 가로채지 않고 모든 항목에 닿는다 · 겹침 없는 보기 8종은 주인·44px·겹침 0 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditViews(browser, server, 1366, ['dark', 'light']);
  assert.equal(out.rows.length, 47, '보기 15종 + 겹침 없는 보기 8종 × 두 테마 + 서재 두 권 1');
  assert.deepEqual(out.fails, [], '1366 보기 15종: 걸림 0 — ' + JSON.stringify(out.fails));
});

// #3063 5.1 의 그림책 · 서재 · LP: 넘기기와 틀기가 따로다. 순서를 바꿔도 순간의 다른 칸은 그대로다.
const LEAF_MOMENTS = (n, k = 'leaf') => Array.from({ length: n }, (_, i) => ({
  momentKey: k + '-moment-' + String(i + 1).padStart(5, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 40 + i, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i % 2 ? '' : '메모 ' + (i + 1), shape: '하트', vertical: i === 2, videoTitle: '영상 ' + (i + 1)
}));
const leafSave = (p, name, ms) => p.evaluate(async ([name, ms]) => (await account.save({ name, skin: 'mind', moments: ms })).key, [name, ms]);
// 전체 화면에서 나간 것까지 본다(뒤로 가기로 닫혀 한 박자 늦다).
const leafSmall = async (p) => { await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('bigStage')); await p.waitForTimeout(60); };
const leafIn = (p, s) => p.locator('#treeShape').locator(s);
async function leafOpen(dev, key, shape) {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!document.getElementById('treeShape').lime, null, { timeout: 20000 });
  await leafWear(dev.p, shape);
}
async function leafWear(p, shape) {
  await p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name || id === 'path' && b.textContent === '감정길').click(); }, shape);
  await leafIn(p, { book: '.volume', shelf: '.sh-stage', lp: '.lpMain' }[shape]).waitFor();
}
const leafNow = (p) => p.evaluate(() => {
  const el = document.getElementById('treeShape').lime.el, a = el.getRootNode().activeElement;
  return { at: TreePage.at, on: TreePage.playing, frames: document.querySelectorAll('iframe').length + el.querySelectorAll('iframe').length, inside: !!el.nook?.querySelector('iframe'), focus: a ? String(a.className || a.dataset.pick || a.tagName) : '', path: location.pathname };
});
const leafUntil = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 });
const leafAt = (p, at) => leafUntil(p, (at) => TreePage.at === at, at);
const leafPlaying = (p, on) => leafUntil(p, (on) => TreePage.playing === on, on);
const leafOrder = (p) => p.evaluate(() => TreePage.tree.moments.map((m) => +m.momentKey.slice(-5)));
const leafSaved = async (server, name) => (await serverTrees(server)).find((t) => (t.title || t.name) === name);
// 누름 칸 44 · 칸 밖으로 나감 · 서로 겹침 · 칸 밖으로 잘린 글을 센다. 줄 안에서 넘겨 보는 것(책등 · 커버)은 크기만 본다.
const leafBad = (p) => p.evaluate(() => {
  const el = document.getElementById('treeShape').lime.el, c = el.querySelector('.canvas').getBoundingClientRect(), bad = [], seen = [];
  // 누름 칸: 보이는 크기와 투명하게 넓힌 칸(::before · ::after) 가운데 큰 쪽
  const hit = (b, q) => ['::before', '::after'].reduce((m, s) => { const c = getComputedStyle(b, s); return c.content === 'none' || c.position !== 'absolute' || c.pointerEvents === 'none' ? m : [Math.max(m[0], parseFloat(c.width) || 0), Math.max(m[1], parseFloat(c.height) || 0)]; }, [q.width, q.height]);
  for (const b of el.querySelectorAll('button,[role=button]')) {
    const q = b.getBoundingClientRect(); if (!q.width || getComputedStyle(b).visibility === 'hidden' || b.closest('[inert]')) continue;
    const name = b.className || b.dataset.pick;
    // 44px 를 보지 않는 것 둘: LP 의 점(줄 전체가 누름 칸이라 아래에서 줄의 높이를 본다)과, 컴퓨터 화면 LP 작은 판의 고르지 않은 커버.
    // 고르지 않은 커버는 확정 디자인대로 뒤로 갈수록 작아지며 겹쳐 서 있어 44px 보다 좁게 보인다 — 디자인 크기 그대로 두기로 정했다(#3213 56-4). 지금 고른 커버는 44px 를 본다.
    const [hw, hh] = hit(b, q); if (!b.closest('.lpDots') && !(b.closest('.covers') && b.getAttribute('aria-pressed') !== 'true') && (hw < 43.5 || hh < 43.5)) bad.push('작음 ' + name + ' ' + Math.round(hw) + 'x' + Math.round(hh));
    if (b.closest('.pbSpines,.books,.covers,.lpDots,.obNums,.shBooks,.lpGrid,.book-rail,.lpFlow,.lpRow')) continue;
    if (q.left < c.left - 1 || q.right > c.right + 1 || q.top < c.top - 1 || q.bottom > c.bottom + 1) bad.push('밖 ' + name);
    for (const [n, r] of seen) if (Math.min(q.right, r.right) - Math.max(q.left, r.left) > 3 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 3) bad.push('겹침 ' + n + ' × ' + name);
    seen.push([name, q]);
  }
  // 디자인의 작은 점은 줄 전체가 누름 칸이다(누른 자리에서 가장 가까운 점으로 간다).
  const dots = el.querySelector('.lpDots:not([hidden])'); if (dots?.getClientRects().length && getComputedStyle(dots).visibility !== 'hidden' && dots.getBoundingClientRect().height < 43.5) bad.push('작음 점 줄');
  for (const t of el.querySelectorAll('.pbCap b,.pbMemo,.lpHead b,.pbFoot,.bkCap b,.foot')) { const q = t.getBoundingClientRect(); if (q.width && (q.bottom > c.bottom + 1 || q.height < 14)) bad.push('글 ' + t.className); }
  return bad;
});
const leafPage = async (t, options = {}) => {
  const server = await startV5Server({ root: SITE, ...options }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};

test('#3063 5.1 그림책: 표지로 닫혀 있고, 넘겨도 영상이 나오지 않으며, 책등을 길게 눌러 순서를 바꾼다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { server, browser } = await leafPage(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, L = (s) => leafIn(p, s);
  const key = await leafSave(p, '그림책 시험', LEAF_MOMENTS(5));
  // 4.x 에서 가지를 친 트리: 뒤의 셋이 첫 순간에서 갈라져 나온다.
  await p.evaluate(async (key) => {
    const ws = await (await fetch('/api/workspace?features=bound-writes,delta-writes')).json(), tree = ws.state.trees.find((t) => t.id === key);
    tree.moments.forEach((m, i) => { if (i > 1) m.parentId = tree.moments[0].id; });
    const res = await fetch('/api/workspace', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state: ws.state, expectedRevision: ws.revision, clientKey: 'leaf-branch', expectedSubject: ws.subject }) });
    if (!res.ok) throw new Error('가지 넣기 ' + res.status + ' ' + await res.text());
  }, key);
  await leafOpen(dev, key, 'book');
  assert.equal(await L('.jacket').count(), 1, '들어오면 표지로 닫혀 있다');
  await L('.jacket').focus(); await p.keyboard.press('Enter'); await L('.jacket').waitFor({ state: 'detached' });
  await leafUntil(p, () => document.getElementById('treeShape').lime.el.getRootNode().activeElement?.closest('.volume'));
  await p.keyboard.press('ArrowRight'); await leafAt(p, 1);
  let now = await leafNow(p);
  assert.deepEqual([now.on, now.frames], [false, 0], '넘기기만으로는 영상이 나오지 않는다');
  assert.ok(now.focus, '넘긴 뒤에도 초점이 책 안에 있다');
  await L('.volume .go').click(); await leafPlaying(p, true);
  assert.equal((await leafNow(p)).frames, 1, '[이 순간]을 누르면 재생기 하나가 돈다');
  await L('.volume .turn').click(); await leafAt(p, 2); await leafPlaying(p, false);
  // 책등: 길게 눌러 끌기, 그리고 글쇠
  const before = await leafSaved(server, '그림책 시험');
  const a = await L('.books [data-pick="0"]').boundingBox(), b = await L('.books [data-pick="2"]').boundingBox();
  await p.mouse.move(a.x + 22, a.y + 24); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.move(b.x + 10, b.y + 24, { steps: 4 }); await p.mouse.move(b.x + 24, b.y + 24); await p.mouse.up();
  await leafUntil(p, () => !TreePage.tree.moments[0].momentKey.endsWith('00001'));
  assert.deepEqual(await leafOrder(p), [2, 3, 1, 4, 5]);
  await L('.books [data-pick="3"]').focus(); await p.keyboard.press('Shift+ArrowRight');
  await leafUntil(p, () => TreePage.tree.moments[4].momentKey.endsWith('00004'));
  assert.equal((await leafNow(p)).focus, '4', '옮긴 책등에 초점이 따라간다');
  await p.waitForTimeout(600);
  const after = await leafSaved(server, '그림책 시험'), by = (tree) => Object.fromEntries(tree.moments.map(({ updatedAt, ...m }) => [m.id, m]));
  assert.deepEqual(by(after), by(before), '순서를 바꿔도 순간의 가지와 다른 칸은 그대로다');
  await leafOpen(dev, key, 'book');
  assert.equal(await L('.jacket').count(), 1, '다시 들어오면 또 표지로 닫혀 있다');
  assert.deepEqual(await leafOrder(p), [2, 3, 1, 5, 4], '바꾼 순서가 저장돼 있다');
  await p.click('#seeBig'); await L('.jacket').waitFor({ state: 'detached' });
  assert.ok(await L('.bkCap').first().isVisible(), '전체 화면은 펼친 스케치북이다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 서재: 가운데 책이 펼친 책이 되고 [‹ 서재]로 돌아오며, 전체 화면 아래 칸에서 다른 책을 연다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { server, browser } = await leafPage(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, L = (s) => leafIn(p, s);
  const other = await leafSave(p, '다른 책', LEAF_MOMENTS(2, 'more')), key = await leafSave(p, '서재 시험', LEAF_MOMENTS(3));
  await leafOpen(dev, key, 'shelf');
  await L('.is-selected').focus(); await p.keyboard.press('Enter'); await L('.obBook').waitFor();
  await p.keyboard.press('ArrowRight'); await leafAt(p, 1);
  assert.deepEqual([(await leafNow(p)).on, (await leafNow(p)).frames], [false, 0], '넘기기만으로는 영상이 나오지 않는다');
  await L('.obBack').click(); await L('.sh-stage').waitFor();
  assert.equal((await leafNow(p)).path, '/v51/tree', '홈으로 튀지 않는다');
  await p.click('#seeBig'); await L('.shRow').waitFor();
  assert.equal(await L('.shSpine').count(), 2, '아래 칸에 내 책이 모두 꽂혀 있다');
  await L('.is-selected').click(); await L('.obPlay').click(); await leafPlaying(p, true);
  assert.deepEqual([(await leafNow(p)).inside, (await leafNow(p)).frames], [true, 1], '영상은 펼친 쪽 안에서 하나만 돈다');
  await p.keyboard.press('Escape'); await L('.sh-stage').waitFor(); await leafPlaying(p, false);
  const spine = L('.shSpine').filter({ hasText: '다른 책' });
  await spine.click(); await leafUntil(p, () => document.getElementById('treeShape').lime.el.querySelector('.lbName').textContent.includes('다른 책'));
  await p.waitForTimeout(100); await spine.click();
  await leafUntil(p, (k) => TreePage.tree?.key === k && !!document.getElementById('treeShape').lime.el.querySelector('.obBook'), other);
  assert.equal((await leafNow(p)).path, '/v51/tree');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 LP: 커버를 넘겨 보다가 판으로 들어가고, 순서를 바꾸며, 순간이 60개여도 판이 밀리지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { server, browser } = await leafPage(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, L = (s) => leafIn(p, s);
  const key = await leafSave(p, 'LP 시험', LEAF_MOMENTS(4));
  await leafOpen(dev, key, 'lp');
  await L('.lpStep').nth(1).click(); await leafAt(p, 1);
  assert.equal((await leafNow(p)).frames, 0, '작은 화면의 [다음]은 넘기기만 한다');
  await p.click('#seeBig'); await L('.lpFlow').waitFor();
  assert.ok(await L('.lpCover.on img').evaluate((i) => getComputedStyle(i).objectFit === 'cover'), '커버 그림이 늘어나지 않는다');
  await L('.lpCover.on').click(); await leafPlaying(p, true);
  assert.deepEqual([(await leafNow(p)).inside, (await leafNow(p)).frames], [true, 1], '가운데 커버를 누르면 판 옆에서 하나만 돈다');
  await L('.lpStep').nth(1).click(); await leafAt(p, 2); await leafPlaying(p, false);
  await p.keyboard.press('Escape'); await leafUntil(p, () => !document.getElementById('treeShape').lime.el.querySelector('.decked'));
  await leafUntil(p, () => document.getElementById('treeShape').lime.el.getRootNode().activeElement?.classList.contains('lpCover'));
  await L('.lpSortGo').click(); await L('.lpTile').first().waitFor();
  const a = await L('.lpTile').nth(0).boundingBox(), b = await L('.lpTile').nth(3).boundingBox();
  await p.mouse.move(a.x + 50, a.y + 60); await p.mouse.down(); await p.mouse.move(b.x + 40, b.y + 60, { steps: 6 }); await p.mouse.move(b.x + 50, b.y + 60); await p.mouse.up();
  await leafUntil(p, () => TreePage.tree.moments[0].momentKey.endsWith('00004'));
  assert.deepEqual(await leafOrder(p), [4, 2, 3, 1]);
  await L('.lpTile').nth(1).focus(); await p.keyboard.press('ArrowRight');
  await leafUntil(p, () => TreePage.tree.moments[1].momentKey.endsWith('00003'));
  await p.keyboard.press('Escape'); await L('.lpGrid').waitFor({ state: 'hidden' });
  // 60개
  const many = await leafSave(p, 'LP 예순', LEAF_MOMENTS(60, 'many'));
  await leafOpen(dev, many, 'lp');
  await p.waitForTimeout(1200); assert.equal(await p.locator('#cheer[open]').count(), 0, '한꺼번에 방금 만든 트리에는 축하 창이 저절로 뜨지 않는다(#3184)');
  await p.click('#seeBig'); await L('.lpMain').click(); await leafPlaying(p, true); await L('.lpStep').nth(1).click(); await leafAt(p, 1);
  await L('.lpWide').evaluate((e) => { e.scrollLeft = 900; });
  assert.deepEqual([await L('.lpWide').evaluate((e) => e.scrollLeft), await leafBad(p)], [0, []], '60개여도 판과 단추가 제자리다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 대문: 오늘의 트리와 모양 갤러리에서도 새 그림책·서재·LP 가 그려지고, LP 의 [다음]이 듣는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { server, browser } = await leafPage(t), { ctx, p, errors } = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  await p.goto(server.origin + '/v51/', { waitUntil: 'load' });
  const lp = p.locator('.growBox[data-skin=lp]');
  await p.locator('#growing').scrollIntoViewIfNeeded(); await p.locator('.growBox').waitFor();
  for (let i = 0; i < 5 && !(await lp.count()); i += 1) { await p.locator('#after').click(); await p.waitForTimeout(80); }
  await lp.locator('.lpStep').nth(1).click();
  await p.waitForFunction(() => { const roots = [document]; for (let i = 0; i < roots.length; i += 1) for (const e of roots[i].querySelectorAll('*')) { if (e.shadowRoot) roots.push(e.shadowRoot); if (e.matches('.covers [data-pick="1"][aria-pressed=true]') && e.getRootNode().host?.matches('.growBox[data-skin=lp]')) return true; } return false; }, null, { timeout: 8000 });
  assert.ok((await lp.boundingBox()).height > 300, 'LP 칸이 접히지 않는다');
  for (const [view, inside] of [['lp', '.lpMain'], ['book', '.jacket'], ['shelf', '.book-slot']]) {
    const cell = p.locator('.view[data-view=' + view + ']'); await cell.scrollIntoViewIfNeeded();
    await cell.locator(inside).first().waitFor(); assert.ok((await cell.locator(inside).first().boundingBox()).height > 10, view);
  }
  assert.deepEqual(errors, []); await ctx.close();
});

test('#3063 5.1 그림책·서재·LP: 남의 트리에서 바꾼 순서는 내 화면에서만 바뀐다고 알린다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const SHARE = 'leafShare_0123456789abcdef', stamp = '2026-12-01T00:00:00.000Z';
  const { server, browser } = await leafPage(t, { shares: { [SHARE]: { tree: { title: '남의 책', createdAt: stamp, moments: [1, 2, 3].map((i) => ({ id: 'other-m-' + i, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '순간 ' + i, startSeconds: i, endSeconds: 9 + i, createdAt: stamp })) }, share: { owner: { handle: 'tester_b' } } } } });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, L = (s) => leafIn(p, s), wrote = [];
  p.on('request', (r) => { if (r.method() !== 'GET' && /workspace|share/.test(r.url())) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
  await leafOpen(dev, SHARE, 'lp'); wrote.length = 0;
  const first = await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey));
  await p.click('#seeBig'); await L('.lpSortGo').click(); await L('.lpTile').first().focus(); await p.keyboard.press('ArrowRight');
  await leafUntil(p, (k) => TreePage.tree.moments[1].momentKey === k, first[0]);
  assert.ok((await p.evaluate(() => document.body.innerText)).includes(await p.evaluate(() => T('shpOnlyMine'))), '내 화면에서만 바뀐다고 알린다');
  assert.deepEqual(wrote, [], '남의 트리에는 쓰지 않는다');
  await dev.go('/v51/tree?t=' + SHARE); await leafUntil(p, () => typeof TreePage === 'object' && !!TreePage.tree);
  assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), first, '다시 열면 원래 차례다');
  await leafWear(p, 'shelf');
  assert.equal(await L('.book-slot').count(), 1, '남의 트리에서는 그 책 한 권만 꽂힌다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 그림책·서재·LP: 320·360·390·768·844×390·1366·1920 에서 잘리거나 겹치지 않고 누름 칸이 44 이상이다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await leafPage(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, L = (s) => leafIn(p, s), fails = [];
  await leafSave(p, '옆 책', LEAF_MOMENTS(1, 'side')); const key = await leafSave(p, '크기 시험', LEAF_MOMENTS(7));
  for (const [width, height] of [[320, 700], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 768], [1920, 1080]]) {
    await p.setViewportSize({ width, height });
    const look = async (where) => { await p.waitForTimeout(180); const bad = await leafBad(p); if (bad.length) fails.push([width + 'x' + height + ' ' + where, bad.slice(0, 6)]); };
    if (width <= 760) {      // 휴대폰(디자인 11판)은 모양이 늘 화면 가득이다
      await leafOpen(dev, key, 'book'); await L('.volume').waitFor(); await look('그림책'); await leafWear(p, 'shelf'); await look('서재'); await L('.is-selected').click(); await L('.obBook').waitFor(); await look('펼친 책'); await L('.obBack').click(); await L('.sh-stage').waitFor(); await leafWear(p, 'lp'); await look('LP'); continue;
    }
    await leafOpen(dev, key, 'book'); await look('그림책 표지');
    await L('.jacket').click(); await L('.jacket').waitFor({ state: 'detached' }); await look('그림책 펼침');
    if (height === 390) { await leafWear(p, 'shelf'); await look('서재'); await leafWear(p, 'lp'); await look('LP'); await p.locator('#pkWide').click(); await look('LP 넓게'); await p.locator('#pkWide').click(); continue; }      // 눕힌 휴대폰
    await p.click('#seeBig'); await look('그림책 전체'); await leafSmall(p);
    await leafWear(p, 'shelf'); await look('서재');
    await p.click('#seeBig'); await look('서재 전체'); await L('.is-selected').click(); await L('.obBook').waitFor(); await look('펼친 책 전체'); await L('.obBack').click(); await L('.sh-stage').waitFor(); await leafSmall(p);
    await leafWear(p, 'lp'); await look('LP');
    await p.click('#seeBig'); await look('LP 커버'); await L('.lpMain').click(); await look('LP 판'); await L('.lpCoverGo').click(); await L('.lpSortGo').click(); await look('LP 순서');
  }
  assert.deepEqual(fails, []);
  assert.deepEqual(dev.errors, []);
});

test('#3063 예시 트리와 순간 카드, 5 의 뭐야 이 사람 예시에 러브트리 추천을 보이고 실제 회원에게는 보이지 않는다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p, errors, go } = dev;
  // 1) 예시 트리 화면: 추천 표시와 가수 이름이 함께 보인다.
  await go('/v51/tree?g=s2');
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.waitForTimeout(200);
  const exampleTree = await p.evaluate(() => ({ who: document.getElementById('treeWho').textContent, shelf: !!TreePage.tree.shelf, name: TreePage.tree.name }));
  assert.equal(exampleTree.shelf, true);
  assert.match(exampleTree.who, /^러브트리 추천/);
  assert.match(exampleTree.who, /리센느 원이/);
  // 2) 예시 순간 카드: 카드마다 추천 표시가 보인다.
  await go('/v51/moments');
  await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length > 0, null, { timeout: 20000 });
  const exampleCards = await p.evaluate(() => [...document.querySelectorAll('#mmGrid .mCard')].map((b) => ({ tag: b.querySelector('.pickTag')?.textContent || '', text: b.textContent })));
  assert.ok(exampleCards.length > 0, '예시 순간 카드가 있다');
  assert.ok(exampleCards.every((c) => c.tag === '러브트리 추천'), '예시 카드 모두 러브트리 추천 표시 — ' + JSON.stringify(exampleCards.slice(0, 2)));
  // 3) 5 의 뭐야 이 사람?: 예시 판 첫 화면과 장면에 같은 표시가 보인다.
  await go('/v5/');
  await p.waitForFunction(() => typeof Arcade === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await p.evaluate(() => Arcade.open('whothis'));
  await p.waitForFunction(() => { const r = document.getElementById('arcade')?.shadowRoot; return r?.querySelector('#modal')?.open && !!r.querySelector('#dialogTitle'); }, null, { timeout: 8000 });
  await p.waitForTimeout(400);
  await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.gskip')?.click());
  await p.waitForTimeout(150);
  assert.equal(await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.askPick')?.textContent || ''), '러브트리 추천', '5 뭐야 이 사람 첫 화면 추천 표시');
  await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.askPlay').click());
  await p.waitForFunction(() => /러브트리 추천/.test(document.getElementById('arcade').shadowRoot.querySelector('.roundMeta')?.textContent || ''), null, { timeout: 8000 });
  assert.deepEqual(errors, [], '예시 화면 오류 0');
  await dev.ctx.close();

  // 4) 실제 회원 공개 순간과 트리에는 추천 표시가 없다.
  const real = await startV5Server({ root: SITE, moments: [{ id: 'real-m1', videoId: VIDEO, shareId: 'share' + 'R'.repeat(20), treeTitle: '실제 회원 트리', title: '실제 영상', note: '실제 순간', startSeconds: 2, endSeconds: 8, owner: { handle: 'tester_b' } }] });
  t.after(async () => { await real.close(); });
  const realDev = await device(browser, real.origin, { width: 1366 });
  const { p: rp, errors: rerrors, go: rgo } = realDev;
  await rgo('/v51/moments');
  await rp.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length > 0, null, { timeout: 20000 });
  const realCards = await rp.evaluate(() => [...document.querySelectorAll('#mmGrid .mCard')].map((b) => ({ tag: b.querySelector('.pickTag')?.textContent || '', text: b.textContent })));
  assert.ok(realCards.length > 0, '실제 회원 순간 카드가 있다');
  assert.ok(realCards.every((c) => c.tag === ''), '실제 회원 카드에는 러브트리 추천 표시가 없다 — ' + JSON.stringify(realCards.slice(0, 2)));
  const key = await rp.evaluate(async (ms) => (await account.save({ name: '실제 회원 트리', skin: 'mind', moments: ms })).key, MOMENTS.slice(0, 1).map((m) => ({ ...m, momentKey: 'real-tree-00001', note: '실제 순간' })));
  await rgo('/v51/tree?t=' + encodeURIComponent(key));
  await rp.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await rp.waitForTimeout(200);
  const realTree = await rp.evaluate(() => ({ who: document.getElementById('treeWho').textContent, shelf: !!TreePage.tree.shelf }));
  assert.equal(realTree.shelf, false);
  assert.equal(realTree.who, '');
  assert.equal(/러브트리 추천/.test(realTree.who), false);
  assert.deepEqual(rerrors, [], '실제 회원 화면 오류 0');
  await realDev.ctx.close();
});

// #3063 5.1 달력 일째·그날 첫 순간 · 메모 한 줄 떼기/붙이기 · 서른 순간 축하 잠금과 점 이동.
test('#3063 5.1 달력·메모 한 줄·서른 순간: 일째와 그날 첫 영상, 떼기/붙이기와 취소·실패 원문 유지, 30개 전 잠금과 점 이동(360·390·768·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p, errors } = dev;
  const wear = async (id) => {
    await p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name || id === 'path' && b.textContent === '감정길').click(); }, id);
    await p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id, { timeout: 5000 });
    await p.waitForTimeout(150);
  };
  const extras = (key) => p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
  const showMemo = async () => { const b = p.locator('#see [data-strip=memo]'); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); };
  const key = await p.evaluate(async (VIDEO) => {
    const day = (off, h) => { const d = new Date(); d.setDate(d.getDate() - off); d.setHours(h, 0, 0, 0); return d.getTime(); };
    const m = (momentKey, id, note, at, memo = '', ticks = []) => ({ momentKey, id, start: 1, hit: 2, end: 5, whole: false, out: false, note, memo, ticks, shape: '하트', vertical: false, videoTitle: note, at });
    return (await account.save({ name: '달력 메모 시험', skin: 'mind', moments: [
      m('cal-m-1', 'aaaaaaaaaaa', '늦은 순간', day(1, 15), '첫 줄\n둘째 줄', [{ line: 0, t: 2 }, { line: 1, t: 4 }]),
      m('cal-m-2', 'bbbbbbbbbbb', '빠른 순간', day(1, 9)),
      m('cal-m-3', 'ccccccccccc', '다른 날', day(3, 12))
    ] })).key;
  }, VIDEO);
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.waitForTimeout(250);

  // 달력: 날을 정하지 않아도 첫 순간을 담은 날부터 큰 글씨로 세고, 날짜는 아래 작게 둔다.
  await wear('calendar');
  const cal = await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    return { head: root.querySelector('.leafday.top .calHead')?.textContent || '', date: root.querySelector('.leafday.top .calDate')?.textContent || '' };
  });
  assert.match(cal.head, /^사랑에 빠진 지 \d+일째$/, '날 미정이면 첫 순간 날부터 일째를 센다: ' + cal.head);
  assert.ok(cal.date.trim().length > 0, '날짜는 아래 작게 보인다: ' + cal.date);
  await p.click('#seeBig'); await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage'));
  await p.waitForTimeout(200);
  const cells = await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    return [...root.querySelectorAll('.cd.has')].map((b) => ({ pick: b.dataset.pick, day: b.dataset.day, src: b.querySelector('img')?.src || '', badge: b.querySelector('u')?.textContent || '' }));
  });
  const two = cells.find((c) => c.day.split(',').length === 2);
  assert.ok(two, '같은 날 순간 둘이 한 칸에 모인다: ' + JSON.stringify(cells));
  assert.equal(two.pick, '1', '칸은 그날 가장 먼저 담은 순간을 고른다');
  assert.match(two.src, /bbbbbbbbbbb/, '칸 그림은 그날 첫 영상이다: ' + two.src);
  assert.match(two.badge, /2개/, '칸에 그날 순간 수를 보인다: ' + two.badge);
  await p.evaluate((day) => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; [...root.querySelectorAll('.cd.has')].find((x) => x.dataset.day === day).click(); }, two.day);
  await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 4000 });

  // 메모 한 줄 떼기: 줄마다 [떼기]가 있고, [되돌리기]를 누르면 글·초 표시·떼어 둔 메모가 모두 처음 그대로다.
  await p.waitForTimeout(150);
  if (await p.locator('#bigPop:not([hidden]) .bpX').count()) await p.locator('#bigPop .bpX').click();
  await leafSmall(p);
  await p.evaluate(() => TreePage.show('cal-m-1'));
  await showMemo();
  await p.waitForFunction(() => document.querySelectorAll('#paperSlot li :is(.off,.ltOff)').length === 2, null, { timeout: 5000 });
  // 넓은 화면의 단추는 보이는 크기가 작고 누름 칸만 ::after 로 넓다
  const reach = (b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), out = (v) => a.content !== 'none' && a.position === 'absolute' ? Math.max(0, -parseFloat(v) || 0) : 0, k = getComputedStyle(b); return [r.left, r.right, r.width + out(a.left) + out(a.right) - (out(a.left) ? parseFloat(k.borderLeftWidth) * 2 : 0), r.height + out(a.top) + out(a.bottom) - (out(a.top) ? parseFloat(k.borderTopWidth) * 2 : 0)]; };
  const offBox = await p.locator('#paperSlot li :is(.off,.ltOff)').first().evaluate(reach).then((r) => ({ width: r[2], height: r[3] }));
  assert.ok(offBox && offBox.width >= 43.5 && offBox.height >= 43.5, '줄 [떼기] 누름 칸 44px: ' + JSON.stringify(offBox));
  await p.locator('#paperSlot li :is(.off,.ltOff)').first().click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 1 && TreePage.tree.moments[0].memo === '둘째 줄', null, { timeout: 5000 });
  assert.equal((await extras(key)).loose[0].text, '첫 줄', '서버에도 한 줄만 떼어 둔다');
  await p.locator('#toast button').click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 0 && TreePage.tree.moments[0].memo === '첫 줄\n둘째 줄' && TreePage.tree.moments[0].ticks.length === 2, null, { timeout: 5000 });
  const back = await extras(key);
  assert.deepEqual([back.moments['cal-m-1'].memo, back.moments['cal-m-1'].ticks.length, back.loose.length], ['첫 줄\n둘째 줄', 2, 0], '취소하면 서버 글도 처음 그대로다');

  // 저장 실패: 원래 글이 남고 떼어 둔 메모도 생기지 않는다.
  const failPut = (route) => route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'no' } }) }) : route.continue();
  await dev.ctx.route('**/api/v5/tree-extras*', failPut);
  await p.locator('#paperSlot li :is(.off,.ltOff)').first().click();
  await p.waitForFunction(() => /다시 시도해 주세요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 5000 });
  const failed = await p.evaluate(() => ({ memo: TreePage.tree.moments[0].memo, ticks: TreePage.tree.moments[0].ticks.length, loose: TreePage.tree.loose.length, shown: [...document.querySelectorAll('#paperSlot li :is(.txt,.ltText)')].map((x) => x.textContent) }));
  assert.deepEqual([failed.memo, failed.ticks, failed.loose], ['첫 줄\n둘째 줄', 2, 0], '저장에 실패하면 원래 글이 남는다');
  assert.deepEqual(failed.shown, ['첫 줄', '둘째 줄'], '화면 줄도 그대로다');
  await dev.ctx.unroute('**/api/v5/tree-extras*', failPut);
  const still = await extras(key);
  assert.deepEqual([still.moments['cal-m-1'].memo, still.loose.length], ['첫 줄\n둘째 줄', 0], '서버도 그대로다');

  // 한 줄 떼어서 다른 순간에 붙이기: 노란 단추 [떼어 둔 메모] 안의 [여기에 붙이기]·[지우기]로 붙인다.
  await p.locator('#paperSlot li :is(.off,.ltOff)').first().click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 1, null, { timeout: 5000 });
  await p.evaluate(() => TreePage.show('cal-m-2'));
  await p.locator('#trayTab').click();
  await p.locator('#trayList .tnote').waitFor({ timeout: 4000 });
  const trayBtns = await p.locator('#trayList .tnActs button').evaluateAll((l, f) => { const reach = new Function('return ' + f)(); return l.map((b) => [b.textContent, ...reach(b).slice(2)]); }, String(reach));
  assert.deepEqual(trayBtns.map((x) => x[0]), ['여기에 붙이기', '지우기'], '떼어 둔 메모에 [여기에 붙이기]·[지우기]가 있다');
  assert.ok(trayBtns.every((x) => x[1] >= 43.5 && x[2] >= 43.5), '떼어 둔 메모 단추 44px: ' + JSON.stringify(trayBtns));
  await p.locator('#trayList .tnActs .stickHere').click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 0 && TreePage.tree.moments[1].memo === '첫 줄', null, { timeout: 5000 });
  const stuck = await extras(key);
  assert.deepEqual([stuck.loose.length, stuck.moments['cal-m-2'].memo, stuck.moments['cal-m-1'].memo], [0, '첫 줄', '둘째 줄'], '붙이면 떼어 둔 메모가 비고 그 순간 글이 된다');

  // 360·390·768·1366: 달력·메모 화면이 넘치지 않고 새로 만든 누름 칸이 44px 이상이다.
  const fails = [];
  for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [1366, 768]]) {
    await p.setViewportSize({ width, height });
    await settleRects(p, ['#treeShape'], { label: width + ' 달력 판 자리' });
    await wear('calendar');
    const calCheck = await p.evaluate(() => {
      const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot, canvas = root.querySelector('.canvas'), leaf = root.querySelector('.leafday.top')?.getBoundingClientRect();
      const c = canvas?.getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - innerWidth, canvas: canvas ? canvas.scrollWidth - canvas.clientWidth : 0, head: root.querySelector('.leafday.top .calHead')?.textContent || '', inside: !!(c && leaf && leaf.top >= c.top - 1 && leaf.bottom <= c.bottom + 1 && leaf.left >= c.left - 1 && leaf.right <= c.right + 1) };
    });
    if (calCheck.overflow > 1 || calCheck.canvas > 1 || !calCheck.inside || !/일째$/.test(calCheck.head)) fails.push([width + ' 달력', calCheck]);
    await p.evaluate(() => TreePage.show('cal-m-1'));
    if (width <= 760) {      // 휴대폰은 속마음 칸에서 커서가 있는 줄을 떼고, 떼어 둔 메모는 창으로 연다
      await press51(p, '#pkBar [data-k=memo]'); await p.locator('#pkNote textarea').waitFor(); const tear = p.locator('#pkNote .pkTear'), box = await tear.evaluate(reach); assert.ok(box[2] >= 43.5 && box[3] >= 43.5 && box[1] <= width, width + ' [떼기] ' + JSON.stringify(box));
      const text = await p.locator('#pkNote textarea').inputValue(); await tear.click(); await p.waitForFunction(() => TreePage.tree.loose.length === 1 && document.querySelector('#pkNote textarea').value === '', null, { timeout: 5000 });
      await p.locator('#pkNote .pkTray').click(); await p.locator('#pkFeelBox.tray .tnote').waitFor(); const acts = await p.locator('#pkFeelBox.tray .tnActs button').evaluateAll((l) => l.map((b) => [b.textContent, b.offsetWidth >= 44 && b.offsetHeight >= 44])); assert.deepEqual(acts, [['여기에 붙이기', true], ['지우기', true]]);
      await p.locator('#pkFeelBox.tray .stickHere').click(); await p.waitForFunction((t) => !TreePage.tree.loose.length && document.querySelector('#pkNote textarea').value === t && !document.getElementById('pkFeelBox'), text, { timeout: 5000 }); assert.equal(await p.locator('#memoTray #trayList').count(), 1, '목록은 제자리로 돌아간다');
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) fails.push([width + ' 속마음 넘침']); await p.locator('#pkShut').click(); continue;
    }
    await showMemo();
    await p.waitForTimeout(150);
    const memoCheck = await p.evaluate((f) => {
      const offs = [...document.querySelectorAll('#paperSlot li :is(.off,.ltOff)')].map(new Function('return ' + f)());
      return { overflow: document.documentElement.scrollWidth - innerWidth, offs };
    }, String(reach));
    if (memoCheck.overflow > 1 || memoCheck.offs.length !== 1 || memoCheck.offs.some((r) => r[0] < -1 || r[1] > width + 1 || r[2] < 43.5 || r[3] < 43.5)) fails.push([width + ' 메모', memoCheck]);
  }
  assert.deepEqual(fails, [], '네 너비 달력·메모: 넘침 0 · 떼기 단추 44px');

  // 떼어 둔 메모의 [지우기]는 그 메모만 지운다.
  await p.setViewportSize({ width: 1366, height: 900 });
  await p.evaluate(() => TreePage.show('cal-m-2'));
  await showMemo();
  await p.locator('#paperSlot li :is(.off,.ltOff)').first().click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 1, null, { timeout: 5000 });
  await p.locator('#trayTab').click();
  await p.locator('#trayList .tnActs .del').click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 0 && TreePage.tree.moments[1].memo === '', null, { timeout: 5000 });
  assert.equal((await extras(key)).loose.length, 0, '지우면 서버의 떼어 둔 메모도 빈다');

  // 서른 순간 축하: 모으는 동안에는 눌러도 열리지 않고, 30개를 채우면 열리며 점을 누르면 그 순간으로 간다.
  await p.setViewportSize({ width: 1366, height: 900 });
  const twoKey = await p.evaluate(async (VIDEO) => {
    const m = (i) => ({ momentKey: 'two-m-' + i, id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: '둘째 ' + i, memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + i });
    return (await account.save({ name: '두 순간', skin: 'mind', moments: [m(1), m(2)] })).key;
  }, VIDEO);
  await dev.go('/v51/tree?t=' + encodeURIComponent(twoKey));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.waitForTimeout(200);
  await p.locator('#seeGauge').click();      // 넓은 화면은 게이지의 날짜 목록에서 연다(#3213 의 32-6)
  assert.equal(await p.locator('.dayTools button').count(), 0, '두 순간 트리: 축하를 여는 단추가 없다');
  assert.equal(await p.evaluate(() => document.getElementById('cheer').open), false);
  // 디자인의 다른 길: 전체 보기의 큰 지도 가운데를 누르면 몇 개든 열린다(#3213 의 42-3 · 42-6)
  await p.locator('.dayList').waitFor(); await p.locator('#seeGauge').click(); await press51(p, '#seeBig'); await p.locator('#mapAll .mapHeart').click();
  await p.waitForTimeout(250);
  assert.deepEqual(await p.evaluate(() => [document.getElementById('cheer').open, [...document.querySelectorAll('#cheerSteps button')].map((b) => b.disabled)]), [true, [false, false, true, true]], '두 순간 트리: 컴퓨터 화면에서는 그 수만큼의 단계까지 열린다(#3213)');
  await p.keyboard.press('Escape');
  const thirtyKey = await p.evaluate(async (VIDEO) => {
    const ms = Array.from({ length: 31 }, (_, i) => ({ momentKey: 'thirty-m-' + String(i + 1).padStart(2, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 5 + i, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1) }));
    return (await account.save({ name: '서른 하나', skin: 'mind', moments: ms })).key;
  }, VIDEO);
  await dev.go('/v51/tree?t=' + encodeURIComponent(thirtyKey));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.waitForTimeout(250);
  await p.locator('#seeGauge').click(); await p.locator('.dayTools button', { hasText: '30' }).click();
  await p.waitForFunction(() => document.getElementById('cheer').open, null, { timeout: 8000 });
  await p.waitForFunction(() => document.getElementById('cheer').classList.contains('ready'), null, { timeout: 5000 });
  const box = await p.locator('#cheerSky').boundingBox();
  let moved = false;
  for (let fy = 0.16; fy <= 0.84 && !moved; fy += 0.07) for (let fx = 0.16; fx <= 0.84 && !moved; fx += 0.07) {
    await p.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await p.waitForTimeout(70);
    if (await p.evaluate(() => !document.getElementById('cheer').open)) moved = true;
  }
  assert.equal(moved, true, '축하 안의 점을 누르면 축하가 닫히고 그 순간으로 간다');
  await p.waitForFunction(() => TreePage.playing === true, null, { timeout: 8000 });
  assert.ok(await p.evaluate(() => TreePage.at >= 0 && TreePage.at < 31), '고른 순간으로 옮겼다');
  assert.deepEqual(errors, [], '달력·메모·축하 화면 오류 0');
  await dev.ctx.close();
});

// #3063 날짜 메모지: 주인 달력에서만 붙이고 고치고 삭제한다(나만 봐요). 남의 트리·손님·예시에는 칸도 단추도 없다.
test('#3063 날짜 메모지: 달력에서 붙이기·고치기·삭제, 실패 시 쓰던 글 유지, 하루 5장 안내, 남의 트리·손님·예시에 0, 360·390·768·1366', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const marker = '날짜메모지비밀표시';
  const key = await p.evaluate(async (VIDEO) => {
    const at = new Date(); at.setHours(12, 0, 0, 0);
    return (await account.save({ name: '날짜 메모지 시험', skin: 'mind', moments: [{ momentKey: 'dn-m-1', id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상', at: at.getTime() }] })).key;
  }, VIDEO);
  const saved = async () => p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
  const until = async (ok, label) => { let v; for (let i = 0; i < 80; i += 1) { v = await saved(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 100)); } assert.fail(label + ': ' + JSON.stringify(v)); };
  const wear = async (target, id) => {
    await target.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name || id === 'path' && b.textContent === '감정길').click(); }, id);
    await target.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id, { timeout: 5000 });
    await target.waitForTimeout(150);
  };
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.waitForTimeout(200);
  await wear(p, 'calendar');      // 넓은 화면의 마인드맵은 [전체 보기]가 큰 지도라, 모양을 먼저 바꾼다
  await p.click('#seeBig');
  await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage'));
  const shape = p.locator('#treeShape');
  await shape.locator('.dayMemo').waitFor({ timeout: 5000 });
  assert.equal(await shape.locator('.dmOnly').textContent(), '나만 봐요', '날짜 메모지에는 나만 봐요라고 적는다');
  assert.match(await shape.locator('.dmAdd').textContent(), /메모지 붙이기/, '메모지 붙이기 단추');
  const date = await shape.locator('.dayMemo').getAttribute('data-date');
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);

  // 붙이기
  await shape.locator('.dmAdd').click();
  await shape.locator('.stk.on p').fill(marker);
  await p.keyboard.press('Enter');
  await until((v) => v?.looks?.dayNotes?.[date]?.[0]?.t === marker, '붙이기 저장');
  await shape.locator('.dayMemo .stk p').filter({ hasText: marker }).waitFor({ timeout: 5000 });
  assert.equal(await shape.locator('.dmCount').textContent(), '1 / 5');

  // 고치기
  await shape.locator('.stk p').first().click();
  await shape.locator('.stk.on p').fill('고친 ' + marker);
  await p.keyboard.press('Enter');
  await until((v) => v?.looks?.dayNotes?.[date]?.[0]?.t === '고친 ' + marker, '고치기 저장');
  assert.equal(await shape.locator('.dayMemo .stk p').first().textContent(), '고친 ' + marker);

  // 저장 실패: 쓰던 글이 그대로 남고, 서버 값도 그대로다.
  const failPut = (route) => route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'no' } }) }) : route.continue();
  await dev.ctx.route('**/api/v5/tree-extras*', failPut);
  await shape.locator('.stk p').first().click();
  const draft = '실패해도 남는 글';
  await shape.locator('.stk.on p').fill(draft);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => /다시 시도해 주세요/.test(document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmMsg')?.textContent || ''), null, { timeout: 5000 });
  assert.equal(await shape.locator('.stk.on p').innerText(), draft, '저장에 실패하면 쓰던 글이 남는다');
  assert.equal((await saved()).looks.dayNotes[date][0].t, '고친 ' + marker, '서버 값은 실패 전 그대로다');
  await p.keyboard.press('Escape');
  await dev.ctx.unroute('**/api/v5/tree-extras*', failPut);

  // 한 장 200자를 넘기면 사실대로 알리고 저장하지 않는다.
  await shape.locator('.stk p').first().click();
  await shape.locator('.stk.on p').fill('가'.repeat(201));
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => /200자/.test(document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmMsg')?.textContent || ''), null, { timeout: 5000 });
  assert.equal((await saved()).looks.dayNotes[date][0].t, '고친 ' + marker, '200자를 넘으면 저장하지 않는다');
  await p.keyboard.press('Escape');

  // 하루 5장까지: 다섯 장이면 여섯째는 사실대로 알리고 편집기를 열지 않는다.
  for (let i = 2; i <= 5; i += 1) {
    await shape.locator('.dmAdd').click();
    await shape.locator('.stk.on p').fill('메모지 ' + i);
    await p.keyboard.press('Enter');
    await until((v) => (v?.looks?.dayNotes?.[date] || []).length === i, '메모지 ' + i + '장');
    await p.waitForFunction((n) => document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmCount')?.textContent === n + ' / 5', i, { timeout: 5000 });
  }
  await shape.locator('.dmAdd').click();
  await p.waitForFunction(() => /5장/.test(document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmMsg')?.textContent || ''), null, { timeout: 5000 });
  assert.equal(await shape.locator('.stk.on').count(), 0, '한도를 넘으면 편집기를 열지 않는다');
  assert.equal(await shape.locator('.dayMemo .stk').count(), 5, '다섯 장 그대로');

  // 삭제
  await shape.locator('.stk').first().hover(); await shape.locator('.stk [data-off]').first().click();
  await until((v) => (v?.looks?.dayNotes?.[date] || []).length === 4, '삭제');
  await p.waitForFunction(() => document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmCount')?.textContent === '4 / 5', null, { timeout: 5000 });

  // 360·390·768·1366: 달력과 날짜 메모지가 넘치지 않고 단추가 44px 이상이다.
  const fails = [];
  for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [1366, 768]]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(200);
    const got = await p.evaluate(() => {
      const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
      const sec = root.querySelector('.dayMemo'), month = root.querySelector('.calMonth');
      const boxes = [...root.querySelectorAll('.dmAdd,.dmEdit,.dmDel,.stk button')].filter((b) => { const s = b.closest('.dmRow'); return !s || b.getBoundingClientRect().right <= s.getBoundingClientRect().right; }).map((b) => { const r = b.getBoundingClientRect(), c = getComputedStyle(b, '::before'), pad = c.content !== 'none' && c.position === 'absolute' ? [parseFloat(c.width) || 0, parseFloat(c.height) || 0] : [0, 0]; return [r.left, r.right, Math.max(r.width, pad[0]), Math.max(r.height, pad[1])]; });
      const sr = sec?.getBoundingClientRect(), mr = month?.getBoundingClientRect();
      const head = root.querySelector('.dmHead');
      return { overflow: document.documentElement.scrollWidth - innerWidth, boxes, headOverflow: head ? head.scrollWidth - head.clientWidth : 0, inside: !!(sr && mr && sr.left >= mr.left - 1 && sr.right <= mr.right + 1) };
    });
    if (got.overflow > 1 || got.headOverflow > 1 || !got.inside || got.boxes.length < 3 || got.boxes.some((b) => b[0] < -1 || b[1] > width + 1 || b[2] < 43.5 || b[3] < 43.5)) fails.push([width, got]);
  }
  assert.deepEqual(fails, [], '네 너비 날짜 메모지: 넘침 0 · 단추 44px');

  // 트리 전체 400장을 넘기면 사실대로 알리고 편집기를 열지 않는다.
  await p.evaluate(async (key) => {
    const map = {};
    for (let d = 1; d <= 80; d += 1) {
      const day = '2025-' + String(Math.floor((d - 1) / 28) + 1).padStart(2, '0') + '-' + String(((d - 1) % 28) + 1).padStart(2, '0');
      map[day] = Array.from({ length: 5 }, (_, i) => ({ t: '가득 ' + d + '-' + i, c: i % 4 }));
    }
    await account.saveTreeExtrasStrict(key, { looks: { dayNotes: map } });
  }, key);
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.waitForTimeout(200);
  await wear(p, 'calendar');      // 넓은 화면의 마인드맵은 [전체 보기]가 큰 지도라, 모양을 먼저 바꾼다
  await p.click('#seeBig');
  await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage'));
  await shape.locator('.dayMemo').waitFor({ timeout: 5000 });
  await shape.locator('.dmAdd').click();
  await p.waitForFunction(() => /400장/.test(document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmMsg')?.textContent || ''), null, { timeout: 5000 });
  assert.equal(await shape.locator('.stk.on').count(), 0, '트리 전체가 400장이면 편집기를 열지 않는다');

  // 남의 트리·손님·예시 트리에는 날짜 메모지 칸도 단추도 표시도 없다. (공유 서버 응답에도 표시 글이 없다)
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const cover = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const guestPage = await cover.newPage();
  await guestPage.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  const guestDev = { p: guestPage, ctx: cover, errors: [], go: (u) => guestPage.goto(server.origin + u, { waitUntil: 'load' }) };
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  for (const [tag, v] of [['다른 회원', b], ['손님', guestDev]]) {
    await v.go('/v51/tree?t=' + encodeURIComponent(shareId));
    await v.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await v.p.waitForTimeout(200);
    if (await v.p.locator('#treePage').evaluate((el) => !el.classList.contains('bigStage'))) await v.p.click('#seeBig');
    await wear(v.p, 'calendar');
    const hidden = await v.p.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; return { memo: root.querySelectorAll('.dayMemo').length, add: root.querySelectorAll('.dmAdd').length, edit: root.querySelectorAll('.dmEdit').length, del: root.querySelectorAll('.dmDel').length, dot: root.querySelectorAll('.cd .nt').length }; });
    assert.deepEqual(hidden, { memo: 0, add: 0, edit: 0, del: 0, dot: 0 }, tag + ': 날짜 메모지 칸·단추·표시 0');
  }
  await cover.close(); await b.ctx.close();
  await dev.go('/v51/tree?g=s3');
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.waitForTimeout(200);
  if (await p.locator('#treePage').evaluate((el) => !el.classList.contains('bigStage'))) await p.click('#seeBig');
  await wear(p, 'calendar');
  assert.deepEqual(await p.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; return [root.querySelectorAll('.dayMemo').length, root.querySelectorAll('.dmAdd').length, root.querySelectorAll('.cd .nt').length]; }), [0, 0, 0], '예시 트리에는 날짜 메모지가 없다');
});

// #3063 날짜 메모지: 다른 기기에서 꾸미기를 바꿔도 서로 덮지 않고, 5·5.1 공유창은 날짜 메모지를 보내지 않는다.
test('#3063 날짜 메모지: 다른 기기 꾸미기 저장과 날짜 메모지 저장이 서로를 지키고, 5·5.1 공유창 요청·저장 상태에 표시 글이 0이다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1366 });
  const b = await device(browser, server.origin, { width: 1366 });
  const marker = '다른기기날짜메모지';
  const key = await a.p.evaluate(async (VIDEO) => {
    const at = new Date(); at.setHours(12, 0, 0, 0);
    return (await account.save({ name: '기기 사이 날짜 메모지', skin: 'mind', moments: [{ momentKey: 'dn-m-2', id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상', at: at.getTime() }] })).key;
  }, VIDEO);
  const saved = async () => a.p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
  const until = async (ok, label) => { let v; for (let i = 0; i < 80; i += 1) { v = await saved(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 100)); } assert.fail(label + ': ' + JSON.stringify(v)); };
  const openOwn = async (v) => {
    await v.go('/v51/tree?t=' + encodeURIComponent(key));
    await v.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.key, null, { timeout: 20000 });
    await v.p.waitForTimeout(200);
    await v.p.evaluate(() => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES.calendar.name).click(); });
    await v.p.waitForFunction(() => document.getElementById('treeShape').dataset.shape === 'calendar', null, { timeout: 5000 });
    if (await v.p.locator('#treePage').evaluate((el) => !el.classList.contains('bigStage'))) await v.p.click('#seeBig');
    await v.p.locator('.dayMemo').waitFor({ timeout: 5000 });
  };

  // A 가 메모지를 붙이기 전에 B 가 그 트리를 열어 꾸미기(보드 색)를 바꾼다.
  await openOwn(a);
  await b.go('/v51/tree?t=' + encodeURIComponent(key));
  await b.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.key, null, { timeout: 20000 });
  await b.p.waitForTimeout(200);
  await b.p.evaluate(() => TreePage.look({ board: { tone: 7, words: [] } }));
  await until((v) => v?.looks?.board?.tone === 7, 'B 꾸미기 저장');

  // A 가 날짜 메모지를 붙인다: B 의 꾸미기가 남아야 한다.
  const date = await a.p.locator('#treeShape .dayMemo').getAttribute('data-date');
  await a.p.locator('#treeShape .dmAdd').click();
  await a.p.locator('#treeShape .stk.on p').fill(marker);
  await a.p.keyboard.press('Enter');
  let ex = await until((v) => v?.looks?.dayNotes?.[date]?.[0]?.t === marker, 'A 날짜 메모지 저장');
  assert.equal(ex.looks.board.tone, 7, 'A 가 날짜 메모지를 저장해도 B 의 꾸미기가 남는다');

  // B 를 새로 열면 메모지가 보이고, 이제 B 가 꾸미기를 바꿔도 메모지가 남아야 한다.
  await b.go('/v51/tree?t=' + encodeURIComponent(key));
  await b.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.key, null, { timeout: 20000 });
  await b.p.waitForTimeout(200);
  await openOwn(b);
  assert.equal(await b.p.locator('#treeShape .dayMemo .stk p').first().textContent(), marker, 'B 도 주인이라 날짜 메모지를 본다');
  await b.p.evaluate(() => TreePage.look({ board: { tone: 5, words: [] } }));
  ex = await until((v) => v?.looks?.board?.tone === 5, 'B 꾸미기 두 번째 저장');
  assert.equal(ex.looks.dayNotes[date][0].t, marker, 'B 가 꾸미기를 바꿔도 날짜 메모지가 남는다');

  // A(메모지를 이미 든 창)가 다시 메모지를 더해도 B 의 새 꾸미기가 남는다.
  await a.p.locator('#treeShape .dmAdd').click();
  await a.p.locator('#treeShape .stk.on p').fill('둘째 메모지');
  await a.p.keyboard.press('Enter');
  ex = await until((v) => (v?.looks?.dayNotes?.[date] || []).length === 2, 'A 둘째 메모지 저장');
  assert.equal(ex.looks.board.tone, 5, 'A 가 다시 메모지를 저장해도 B 의 새 꾸미기가 남는다');

  // 5.1 공유창: 공유 상태 요청과 서버 저장에 날짜 메모지가 없다.
  if (await a.p.locator('#treePage').evaluate((el) => el.classList.contains('bigStage'))) { await a.p.click('#seeBig'); await a.p.waitForTimeout(150); }
  const sent = [];
  a.p.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/api/v5/share-state')) sent.push(r.postData() || ''); });
  await a.p.click('#treeSend');
  await a.p.waitForFunction(() => { const d = document.getElementById('share'); return d && d.open && !d.classList.contains('busy'); }, null, { timeout: 15000 });
  await a.p.waitForTimeout(250);
  assert.equal(sent.length, 0, '창을 여는 것만으로는 공유 상태를 보내지 않는다');
  await a.p.click('#share [data-share=link]');
  for (let i = 0; i < 50 && !sent.length; i += 1) await a.p.waitForTimeout(100);
  assert.ok(sent.length > 0, '공유 상태를 보냈다');
  assert.ok(sent.every((s) => !s.includes(marker)), '5.1 공유창 요청 본문에 날짜 메모지 표시 글 0');
  assert.equal(JSON.stringify(server.shareStateRepo.all()).includes(marker), false, '5.1 공유 상태 저장소에 표시 글 0');
  assert.equal(JSON.stringify(server.shareStateRepo.all()).includes('dayNotes'), false, '5.1 공유 상태 저장소에 dayNotes 칸 0');
  await a.p.evaluate(() => document.getElementById('share').close());

  // 5 공유창: 같은 트리를 /v5/ 에서 열어 공유해도 날짜 메모지가 없다.
  const sent5 = [];
  a.p.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/api/v5/share-state')) sent5.push(r.postData() || ''); });
  await a.go('/v5/tree?t=' + encodeURIComponent(key));
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.key && typeof Share === 'object', null, { timeout: 20000 });
  await a.p.waitForTimeout(300);
  await a.p.click('#treeSend');
  await a.p.waitForFunction(() => { const d = document.getElementById('share'); return d && d.open && !d.classList.contains('busy'); }, null, { timeout: 15000 });
  await a.p.waitForTimeout(250);
  assert.equal(sent5.length, 0, '5 공유창도 여는 것만으로는 공유 상태를 보내지 않는다');
  await a.p.click('#share [data-share=link]');
  for (let i = 0; i < 50 && !sent5.length; i += 1) await a.p.waitForTimeout(100);
  assert.ok(sent5.length > 0, '5 공유 상태를 보냈다');
  assert.ok(sent5.every((s) => !s.includes(marker)), '5 공유창 요청 본문에 날짜 메모지 표시 글 0');
  assert.equal(JSON.stringify(server.shareStateRepo.all()).includes(marker), false, '5 공유 상태 저장소에 표시 글 0');
  assert.equal(await a.p.evaluate(() => JSON.stringify(Share.plainLooks({ fold: { a: 'o' }, dayNotes: { '2026-12-05': [{ t: '표시', c: 0 }] } })).includes('dayNotes')), false, '5 plainLooks 에 dayNotes 칸 0');
});

// #3281: 넓은 화면 보기를 다시 지을 때마다 듣기(ltvolume · matchMedia change)와 확인(setInterval)이 쌓이지 않는지 센다.
const watchHooks = () => {
  const c = { lt: 0, change: 0, iv: new Set(), hit: { lt: 0, change: 0, iv: 0 } };
  window.__watch = c;
  const add = document.addEventListener.bind(document), rem = document.removeEventListener.bind(document);
  document.addEventListener = function (type, fn, opt) { if (type === 'ltvolume') { c.lt += 1; c.hit.lt += 1; } return add(type, fn, opt); };
  document.removeEventListener = function (type, fn, opt) { if (type === 'ltvolume') c.lt -= 1; return rem(type, fn, opt); };
  const mAdd = MediaQueryList.prototype.addEventListener, mRem = MediaQueryList.prototype.removeEventListener;
  MediaQueryList.prototype.addEventListener = function (type, fn, opt) { if (type === 'change') { c.change += 1; c.hit.change += 1; } return mAdd.call(this, type, fn, opt); };
  MediaQueryList.prototype.removeEventListener = function (type, fn, opt) { if (type === 'change') c.change -= 1; return mRem.call(this, type, fn, opt); };
  const si = window.setInterval, ci = window.clearInterval;
  window.setInterval = function (fn, ms, ...rest) { const id = si(fn, ms, ...rest); if (ms === 250) { c.iv.add(id); c.hit.iv += 1; } return id; };
  window.clearInterval = function (id) { c.iv.delete(id); return ci(id); };
};
const watchNow = (p) => p.evaluate(() => ({ lt: window.__watch.lt, change: window.__watch.change, iv: window.__watch.iv.size, hit: window.__watch.hit }));

test('#3281 넓은 화면: 순간을 서른 번 넘기고 모양을 열 번 바꿔도 듣기와 확인이 쌓이지 않고, 떠나면 확인이 멈춘다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await leafPage(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await leafSave(p, '쌓임 시험', LEAF_MOMENTS(35));
  await dev.ctx.addInitScript(watchHooks);
  await leafOpen(dev, key, 'book');
  // 순간을 서른 번 넘긴다(그림책의 쪽 넘기기 = TreePage.show 다음 순간).
  for (let i = 0; i < 30; i += 1) await p.evaluate(() => { const t = TreePage.tree, at = (TreePage.at + 1) % t.moments.length; TreePage.show(t.moments[at].momentKey); });
  await p.waitForTimeout(200);
  // 한 번 바꾼 뒤를 기준으로 잡고, 모양을 열 번 더 바꾼다(그림책 ↔ LP).
  await leafWear(p, 'lp'); await p.waitForTimeout(100);
  const base = await watchNow(p);
  for (let i = 0; i < 10; i += 1) { await leafWear(p, i % 2 ? 'lp' : 'book'); await p.waitForTimeout(60); }
  await p.waitForTimeout(120);
  const after = await watchNow(p);
  assert.deepEqual([after.lt, after.change, after.iv], [base.lt, base.change, base.iv], '모양을 열 번 바꿔도 걸려 있는 듣기와 확인의 수가 늘지 않는다: ' + JSON.stringify({ base, after }));
  assert.ok(after.lt <= 4 && after.change <= 8 && after.iv <= 1, '남는 듣기·확인이 적다: ' + JSON.stringify(after));
  // 대문으로 떠나면 250ms 확인이 멈춘다.
  assert.equal(after.iv, 1, 'LP 를 보는 동안 250ms 확인이 하나 돈다');
  await p.evaluate(() => LT.go('/')); await p.waitForTimeout(900);
  assert.equal((await watchNow(p)).iv, 0, '대문으로 떠난 뒤 250ms 확인이 멈춘다');
  assert.deepEqual(dev.errors, []);
});

// #3281 메모를 보낼 때만 실패시킨다. 모양 저장은 서버까지 보낸다.
// 57-2(확정 디자인 v7.12): 그림책 연필은 책 안 편집 칸(.bkWrite)이 아니라 큰 메모장(#memoPad)을 연다.
//   이 시험들이 지키는 뜻은 그대로다: 저장 실패 시 글이 남고 다시 저장됨 · 늦은 실패가 새 글을 덮지 않음 · 순간마다 따로 보관 · 종이는 저장된 글만 · 두 번 저장하지 않음.
async function memoBook(t, name) {
  const { browser, server } = await leafPage(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await leafSave(p, name, LEAF_MOMENTS(3)), path = '**/api/v5/tree-extras**', isMemo = (req) => req.method() === 'PUT' && req.url().includes('/api/v5/tree-extras') && (req.postData() || '').includes('"memo"');
  await leafOpen(dev, key, 'book');
  const pad = leafIn(p, '.volume .pad'), field = p.locator('#memoPad textarea'), done = p.locator('#memoPad .padDone');
  const paper = () => p.evaluate(() => [...document.getElementById('treeShape').lime.el.querySelectorAll('.volume .pad p')].map((e) => e.textContent).join(''));
  const turn = async (at) => {
    const cover = leafIn(p, '.jacket');
    if (await cover.count()) { await cover.click(); await cover.waitFor({ state: 'detached' }); }
    await p.evaluate((i) => TreePage.show(TreePage.tree.moments[i].momentKey), at);
    await leafAt(p, at);
    await leafIn(p, '.volume .sheet').waitFor({ state: 'hidden' });
  };
  await turn(1);
  const pen = async (expected) => {
    if (!(await field.isVisible())) await pad.locator('[data-pen]:visible').click();
    await field.waitFor({ state: 'visible' });
    assert.equal(await field.inputValue(), expected, '큰 메모장에 그 순간의 글이 열린다');
  };
  let patches = 0;
  p.on('request', (req) => { if (isMemo(req)) patches += 1; });
  // 메모 저장만 500 으로 돌려준다(모양 저장은 서버까지 간다). newer: 보내는 사이 다른 곳에서 그 순간의 메모가 바뀐 것처럼 만든다.
  const fail = async (text, { newer, retry, how = 'done' } = {}) => {
    const was = await paper();
    await pen(retry ? text : was);
    if (!retry) await field.fill(text);
    await p.route(path, async (route) => {
      if (!isMemo(route.request())) return route.continue();
      if (newer) await p.evaluate((s) => { TreePage.now.memo = s; }, newer);
      return route.fulfill({ status: 500, json: { error: { code: 'internal_error' } } });
    });
    if (how === 'esc') await field.press('Escape');
    else if (how === 'leave') await p.evaluate(() => { LT.go('/'); });
    else if (how === 'next') await p.evaluate(() => { TreePage.show(TreePage.tree.moments[2].momentKey); });
    else await done.click();
    if (how === 'leave') { await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('up'), null, { timeout: 8000 }); await p.waitForTimeout(700); }
    else await p.waitForTimeout(300);
    await p.unroute(path);
  };
  const closeOk = async () => { await done.click(); await field.waitFor({ state: 'detached', timeout: 5000 }); };
  t.after(() => assert.deepEqual(dev.errors, []));
  return { p, dev, key, pad, field, done, paper, pen, turn, fail, closeOk, patches: () => patches };
}

test('#3281 그림책 메모 저장이 실패하면 메모장이 열린 채 글을 남기고, 다시 눌러 저장하면 한 번만 저장된다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { p, field, done, paper, fail, patches } = await memoBook(t, '그림책 메모 시험');
  const before = await paper();
  await fail('쓰던 글');
  assert.equal(await field.isVisible(), true, '저장 실패 뒤에도 큰 메모장은 열린 채 남는다');
  assert.equal(await field.inputValue(), '쓰던 글', '실패해도 쓰던 글이 그대로 남는다');
  assert.equal(await paper(), before, '종이는 마지막으로 저장된 글 그대로다');
  assert.equal(await p.evaluate(() => TreePage.now.memo), before, '저장되지 않은 글은 순간의 메모에 들어가지 않는다');
  const tried = patches();
  await done.click(); await field.waitFor({ state: 'detached', timeout: 5000 });
  await leafUntil(p, (s) => TreePage.now.memo === s, '쓰던 글');
  assert.equal(patches(), tried + 1, '다시 누르면 한 번 저장된다');
  assert.equal(await paper(), '쓰던 글', '저장이 되면 종이에 저장된 글이 보인다');
  await p.waitForTimeout(400);
  assert.equal(patches(), tried + 1, '저장한 글은 다시 저장하지 않는다');
});

test('#3281 저장이 끝나기 전에 다른 곳에서 같은 순간의 메모를 고치면, 늦게 온 실패가 새 글을 되돌리지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { p, field, paper, fail, patches } = await memoBook(t, '그림책 늦은 실패 시험');
  const was = await paper();
  await fail('늦게 실패할 글', { newer: '나중에 쓴 새 글' });
  assert.equal(patches(), 1);
  assert.equal(await p.evaluate(() => TreePage.now.memo), '나중에 쓴 새 글', '늦게 온 실패가 그사이 바뀐 글을 되돌리지 않는다');
  assert.equal(await field.inputValue(), '늦게 실패할 글', '실패한 메모장에는 쓰던 글이 남는다');
  assert.equal(await paper(), was, '종이는 저장된 글만 보여 준다');
});

test('#3281 보관한 글은 그 순간에만 남고, 다른 순간은 비어 있으며, 종이는 저장된 글만 보여 준다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const { p, dev, key, field, pen, turn, fail, closeOk, paper } = await memoBook(t, '그림책 보관 시험');
  await fail('이 순간 보관', { how: 'leave' });      // 화면을 떠나며 저장이 실패하면 그 순간의 메모장에 글이 들린다
  // 화면을 떠났다가 다시 들어온다(같은 화면 실행 안에서 — 보관한 글은 그 화면 안의 기억이다).
  await p.evaluate((k) => { LT.go('/tree?t=' + k, { wear: 'book' }); }, key);
  await leafUntil(p, (k) => TreePage.tree?.key === k, key);
  await leafIn(p, '.volume').waitFor();
  await turn(2);
  await pen('메모 3');                               // 순간 2(번호 3)에는 보관한 글이 없다
  await closeOk();
  await turn(1);
  assert.equal(await paper(), '', '종이에는 저장된 글만 보인다(보관한 글은 아직 안 저장됨)');
  await pen('이 순간 보관');                        // 순간 1의 메모장을 다시 열면 그 글이 돌아온다
  await closeOk();
  await leafUntil(p, (s) => TreePage.now.memo === s, '이 순간 보관');
  assert.equal(await paper(), '이 순간 보관', '다시 저장하면 종이에 보인다');
});

test('#3281 Esc 로 닫아도 저장되고, 저장한 글은 메모장을 다시 열어도 그대로이며 두 번 저장하지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { p, field, pen, paper, fail, patches } = await memoBook(t, '그림책 보관 시험');
  await fail('쓰던 글', { how: 'esc' });             // 실패한 채 Esc → 메모장은 닫히지 않고 글이 남는다
  assert.equal(await field.isVisible(), true, '실패하면 Esc 로도 닫히지 않는다');
  assert.equal(await field.inputValue(), '쓰던 글');
  await field.press('Escape'); await field.waitFor({ state: 'detached', timeout: 5000 });
  await leafUntil(p, (s) => TreePage.now.memo === s, '쓰던 글');
  const saved = patches();
  assert.equal(await paper(), '쓰던 글', 'Esc 로 닫아도 저장된다');
  await pen('쓰던 글');
  await field.press('Escape'); await field.waitFor({ state: 'detached', timeout: 5000 });
  await p.waitForTimeout(300);
  assert.equal(patches(), saved, '바꾼 것이 없으면 다시 저장하지 않는다');
});
