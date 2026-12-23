// #2840 (2 연결) 러브트리 5.1 화면 시험 — 트리 모양.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 트리 화면의 모양 칸이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, VIDEO, REQUIRE, page, device, MOMENTS, auditHitOwners, auditOverlapOwners, launchV5BrowserWithYouTubeFake, serverTrees } from './helpers/v5-server-2840.mjs';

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
      if (await p.evaluate(() => document.getElementById('shapeMenu').hidden)) { await p.locator('#seeShape').click(); await p.waitForTimeout(200); }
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
    if (!(await p.evaluate(() => document.getElementById('shapeMenu').hidden))) { await p.locator('#seeShape').click(); await p.waitForTimeout(200); }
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
    await p.locator('#seeShape').click();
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
  await p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name).click(); }, shape);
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
  for (const b of el.querySelectorAll('button,[role=button]')) {
    const q = b.getBoundingClientRect(); if (!q.width || getComputedStyle(b).visibility === 'hidden' || b.closest('[inert]')) continue;
    const name = b.className || b.dataset.pick;
    if (q.width < 43.5 || q.height < 43.5) bad.push('작음 ' + name + ' ' + Math.round(q.width) + 'x' + Math.round(q.height));
    if (b.closest('.pbSpines,.obNums,.shBooks,.lpGrid,.book-rail,.lpFlow,.lpRow')) continue;
    if (q.left < c.left - 1 || q.right > c.right + 1 || q.top < c.top - 1 || q.bottom > c.bottom + 1) bad.push('밖 ' + name);
    for (const [n, r] of seen) if (Math.min(q.right, r.right) - Math.max(q.left, r.left) > 3 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 3) bad.push('겹침 ' + n + ' × ' + name);
    seen.push([name, q]);
  }
  for (const t of el.querySelectorAll('.pbCap b,.pbMemo,.lpHead b,.pbFoot')) { const q = t.getBoundingClientRect(); if (q.width && (q.bottom > c.bottom + 1 || q.height < 14)) bad.push('글 ' + t.className); }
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
  await L('.volume .pbGo').click(); await leafPlaying(p, true);
  assert.equal((await leafNow(p)).frames, 1, '[이 순간]을 누르면 재생기 하나가 돈다');
  await L('.volume .pbTurn').click(); await leafAt(p, 2); await leafPlaying(p, false);
  // 책등: 길게 눌러 끌기, 그리고 글쇠
  const before = await leafSaved(server, '그림책 시험');
  const a = await L('.pbSpines [data-pick="0"]').boundingBox(), b = await L('.pbSpines [data-pick="2"]').boundingBox();
  await p.mouse.move(a.x + 22, a.y + 24); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.move(b.x + 10, b.y + 24, { steps: 4 }); await p.mouse.move(b.x + 24, b.y + 24); await p.mouse.up();
  await leafUntil(p, () => !TreePage.tree.moments[0].momentKey.endsWith('00001'));
  assert.deepEqual(await leafOrder(p), [2, 3, 1, 4, 5]);
  await L('.pbSpines [data-pick="3"]').focus(); await p.keyboard.press('Shift+ArrowRight');
  await leafUntil(p, () => TreePage.tree.moments[4].momentKey.endsWith('00004'));
  assert.equal((await leafNow(p)).focus, '4', '옮긴 책등에 초점이 따라간다');
  await p.waitForTimeout(600);
  const after = await leafSaved(server, '그림책 시험'), by = (tree) => Object.fromEntries(tree.moments.map(({ updatedAt, ...m }) => [m.id, m]));
  assert.deepEqual(by(after), by(before), '순서를 바꿔도 순간의 가지와 다른 칸은 그대로다');
  await leafOpen(dev, key, 'book');
  assert.equal(await L('.jacket').count(), 1, '다시 들어오면 또 표지로 닫혀 있다');
  assert.deepEqual(await leafOrder(p), [2, 3, 1, 5, 4], '바꾼 순서가 저장돼 있다');
  await p.click('#seeBig'); await L('.jacket').waitFor({ state: 'detached' });
  assert.ok(await L('.pbCap').first().isVisible(), '전체 화면은 펼친 스케치북이다');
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
  await p.locator('#cheer[open]').waitFor(); await p.keyboard.press('Escape'); await p.locator('#cheer').waitFor({ state: 'hidden' }); // 서른을 채운 축하 창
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
  await p.waitForFunction(() => { const roots = [document]; for (let i = 0; i < roots.length; i += 1) for (const e of roots[i].querySelectorAll('*')) { if (e.shadowRoot) roots.push(e.shadowRoot); if (e.matches('.growBox .lpCov[data-i="1"][aria-pressed=true]')) return true; } return false; }, null, { timeout: 8000 });
  assert.ok((await lp.boundingBox()).height > 300, 'LP 칸이 접히지 않는다');
  for (const [view, inside] of [['lp', '.lpMain'], ['book', '.jacket'], ['shelf', '.book-slot']]) {
    const cell = p.locator('li[data-view=' + view + ']'); await cell.scrollIntoViewIfNeeded();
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
    await leafOpen(dev, key, 'book'); await look('그림책 표지');
    await L('.jacket').click(); await L('.jacket').waitFor({ state: 'detached' }); await look('그림책 펼침');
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
    await p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name).click(); }, id);
    await p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id, { timeout: 5000 });
    await p.waitForTimeout(150);
  };
  const extras = (key) => p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
  const showMemo = async () => { const b = p.locator('#say [data-strip=memo]'); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); };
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
  assert.match(cal.head, /^좋아한 지 \d+일째$/, '날 미정이면 첫 순간 날부터 일째를 센다: ' + cal.head);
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
  await p.waitForFunction(() => document.querySelectorAll('#paperSlot .notes li .off').length === 2, null, { timeout: 5000 });
  const offBox = await p.locator('#paperSlot .notes li .off').first().boundingBox();
  assert.ok(offBox && offBox.width >= 43.5 && offBox.height >= 43.5, '줄 [떼기] 누름 칸 44px: ' + JSON.stringify(offBox));
  await p.locator('#paperSlot .notes li .off').first().click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 1 && TreePage.tree.moments[0].memo === '둘째 줄', null, { timeout: 5000 });
  assert.equal((await extras(key)).loose[0].text, '첫 줄', '서버에도 한 줄만 떼어 둔다');
  await p.locator('#toast button').click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 0 && TreePage.tree.moments[0].memo === '첫 줄\n둘째 줄' && TreePage.tree.moments[0].ticks.length === 2, null, { timeout: 5000 });
  const back = await extras(key);
  assert.deepEqual([back.moments['cal-m-1'].memo, back.moments['cal-m-1'].ticks.length, back.loose.length], ['첫 줄\n둘째 줄', 2, 0], '취소하면 서버 글도 처음 그대로다');

  // 저장 실패: 원래 글이 남고 떼어 둔 메모도 생기지 않는다.
  const failPut = (route) => route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'no' } }) }) : route.continue();
  await dev.ctx.route('**/api/v5/tree-extras*', failPut);
  await p.locator('#paperSlot .notes li .off').first().click();
  await p.waitForFunction(() => /다시 시도해 주세요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 5000 });
  const failed = await p.evaluate(() => ({ memo: TreePage.tree.moments[0].memo, ticks: TreePage.tree.moments[0].ticks.length, loose: TreePage.tree.loose.length, shown: [...document.querySelectorAll('#paperSlot .notes li .txt')].map((x) => x.textContent) }));
  assert.deepEqual([failed.memo, failed.ticks, failed.loose], ['첫 줄\n둘째 줄', 2, 0], '저장에 실패하면 원래 글이 남는다');
  assert.deepEqual(failed.shown, ['첫 줄', '둘째 줄'], '화면 줄도 그대로다');
  await dev.ctx.unroute('**/api/v5/tree-extras*', failPut);
  const still = await extras(key);
  assert.deepEqual([still.moments['cal-m-1'].memo, still.loose.length], ['첫 줄\n둘째 줄', 0], '서버도 그대로다');

  // 한 줄 떼어서 다른 순간에 붙이기: 노란 단추 [떼어 둔 메모] 안의 [여기에 붙이기]·[지우기]로 붙인다.
  await p.locator('#paperSlot .notes li .off').first().click();
  await p.waitForFunction(() => TreePage.tree.loose.length === 1, null, { timeout: 5000 });
  await p.evaluate(() => TreePage.show('cal-m-2'));
  await p.locator('#trayTab').click();
  await p.locator('#trayList .tnote').waitFor({ timeout: 4000 });
  const trayBtns = await p.locator('#trayList .tnActs button').evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(); return [b.textContent, r.width, r.height]; }));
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
    await p.waitForTimeout(200);
    await wear('calendar');
    const calCheck = await p.evaluate(() => {
      const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot, canvas = root.querySelector('.canvas'), leaf = root.querySelector('.leafday.top')?.getBoundingClientRect();
      const c = canvas?.getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - innerWidth, canvas: canvas ? canvas.scrollWidth - canvas.clientWidth : 0, head: root.querySelector('.leafday.top .calHead')?.textContent || '', inside: !!(c && leaf && leaf.top >= c.top - 1 && leaf.bottom <= c.bottom + 1 && leaf.left >= c.left - 1 && leaf.right <= c.right + 1) };
    });
    if (calCheck.overflow > 1 || calCheck.canvas > 1 || !calCheck.inside || !/일째$/.test(calCheck.head)) fails.push([width + ' 달력', calCheck]);
    await p.evaluate(() => TreePage.show('cal-m-1'));
    await showMemo();
    await p.waitForTimeout(150);
    const memoCheck = await p.evaluate(() => {
      const offs = [...document.querySelectorAll('#paperSlot .notes li .off')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.width, r.height]; });
      return { overflow: document.documentElement.scrollWidth - innerWidth, offs };
    });
    if (memoCheck.overflow > 1 || memoCheck.offs.length !== 1 || memoCheck.offs.some((r) => r[0] < -1 || r[1] > width + 1 || r[2] < 43.5 || r[3] < 43.5)) fails.push([width + ' 메모', memoCheck]);
  }
  assert.deepEqual(fails, [], '네 너비 달력·메모: 넘침 0 · 떼기 단추 44px');

  // 떼어 둔 메모의 [지우기]는 그 메모만 지운다.
  await p.setViewportSize({ width: 1366, height: 900 });
  await p.evaluate(() => TreePage.show('cal-m-2'));
  await showMemo();
  await p.locator('#paperSlot .notes li .off').first().click();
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
  await p.locator('#seeCount').click();
  await p.waitForTimeout(250);
  assert.equal(await p.evaluate(() => document.getElementById('cheer').open), false, '두 순간 트리: 눌러도 축하가 열리지 않는다');
  const thirtyKey = await p.evaluate(async (VIDEO) => {
    const ms = Array.from({ length: 31 }, (_, i) => ({ momentKey: 'thirty-m-' + String(i + 1).padStart(2, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 5 + i, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1) }));
    return (await account.save({ name: '서른 하나', skin: 'mind', moments: ms })).key;
  }, VIDEO);
  await dev.go('/v51/tree?t=' + encodeURIComponent(thirtyKey));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.waitForTimeout(250);
  await p.locator('#seeCount').click();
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

// #3115 유튜브가 아닌 순간(직접 올린 사진·영상, 다른 사이트 링크, 글만 있는 순간)이 5.1 모든 자리에서 보이고 저장에 남는다.
const OTHER_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAUAAAAC0CAIAAABqhmJGAAAACXBIWXMAAAABAAAAAQBPJcTWAAACKUlEQVR4nO3TQQ3AIADAQEhmDnXIw8488CFN7hT007n2GUDT9zoAuGdgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCEGRjCDAxhBoYwA0OYgSHMwBBmYAgzMIQZGMIMDGEGhjADQ5iBIczAEGZgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCEGRjCDAxhBoYwA0OYgSHMwBBmYAgzMIQZGMIMDGEGhjADQ5iBIczAEGZgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCEGRjCDAxhBoYwA0OYgSHMwBBmYAgzMIQZGMIMDGEGhjADQ5iBIczAEGZgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCEGRjCDAxhBoYwA0OYgSHMwBBmYAgzMIQZGMIMDGEGhjADQ5iBIczAEGZgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCEGRjCDAxhBoYwA0OYgSHMwBBmYAgzMIQZGMIMDGEGhjADQ5iBIczAEGZgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCEGRjCDAxhBoYwA0OYgSHMwBBmYAgzMIQZGMIMDGEGhjADQ5iBIczAEGZgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCEGRjCDAxhBoYwA0OYgSHMwBBmYAgzMIQZGMIMDGEGhjADQ5iBIczAEGZgCDMwhBkYwgwMYQaGMANDmIEhzMAQZmAIMzCMrh9HmAR9Ow0xjAAAAABJRU5ErkJggg==', 'base64');
const OTHER_MP4 = Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAPWbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAggAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAwF0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAggAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAKAAAABaAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAIIAAAEAAABAAAAAAJ5bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAyAAAAGgBVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACJG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAeRzdGJsAAAAwHN0c2QAAAAAAAAAAQAAALBhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAKAAWgBIAAAASAAAAAAAAAABFExhdmM2Mi44LjEwMCBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAANmF2Y0MBZAAL/+EAGWdkAAus2UKN+TARAAADAAEAAAMAMg8UKZYBAAZo6+PLIsD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAANs4AAAAAAAAAGHN0dHMAAAAAAAAAAQAAAA0AAAIAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAB4Y3R0cwAAAAAAAAANAAAAAQAABAAAAAABAAAKAAAAAAEAAAQAAAAAAQAAAAAAAAABAAACAAAAAAEAAAoAAAAAAQAABAAAAAABAAAAAAAAAAEAAAIAAAAAAQAACgAAAAABAAAEAAAAAAEAAAAAAAAAAQAAAgAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAA0AAAABAAAASHN0c3oAAAAAAAAAAAAAAA0AAALkAAAADwAAAA0AAAAMAAAADAAAABUAAAAPAAAADAAAAAwAAAAVAAAADwAAAAwAAAAMAAAAFHN0Y28AAAAAAAAAAQAABAYAAABhdWR0YQAAAFltZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAACxpbHN0AAAAJKl0b28AAAAcZGF0YQAAAAEAAAAATGF2ZjYyLjEuMTAzAAAACGZyZWUAAAOYbWRhdAAAAq4GBf//qtxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjUgcjMyMjIgYjM1NjA1YSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjUgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0xIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMTMgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0zIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MyBiX3B5cmFtaWQ9MiBiX2FkYXB0PTEgYl9iaWFzPTAgZGlyZWN0PTEgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj0yNSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAAC5liIQAO//+906/AptUwioDklcK9sqkJlm5U3w+xrIXRFB/V9oF6AVQACPA6vyBAAAAC0GaJGxDf/6nhAHHAAAACUGeQniF/wDzgQAAAAgBnmF0Qr8BUwAAAAgBnmNqQr8BUwAAABFBmmhJqEFomUwIZ//+nhAGzQAAAAtBnoZFESwv/wDzgQAAAAgBnqV0Qr8BUwAAAAgBnqdqQr8BUwAAABFBmqxJqEFsmUwIV//+OEAaMAAAAAtBnspFFSwv/wDzgQAAAAgBnul0Qr8BUwAAAAgBnutqQr8BUw==', 'base64');
const OTHER_PHOTO_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_VIDEO_ID = '22222222-2222-4222-8222-222222222222';
const otherStamp = '2026-12-01T00:00:00.000Z';
const otherTreeDoc = (origin) => ({
  id: 'other-tree-01', subject: '여러 순간', title: '여러 순간 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: otherStamp, updatedAt: otherStamp,
  moments: [
    { id: 'other-photo-01', parentId: null, title: '올린 사진 순간', note: '사진 한마디', emotion: '설렘', date: '2026-12-01', url: origin + '/api/media/' + OTHER_PHOTO_ID + '.jpg', mediaMetadata: { title: '올린 사진 순간', width: 320, height: 180 }, links: [], createdAt: otherStamp, relation: '' },
    { id: 'other-video-01', parentId: 'other-photo-01', title: '올린 영상 순간', note: '영상 한마디', emotion: '설렘', date: '2026-12-02', url: origin + '/api/media/' + OTHER_VIDEO_ID + '.mp4', mediaMetadata: { title: '올린 영상 순간', width: 160, height: 90 }, links: [], createdAt: otherStamp, relation: '' },
    { id: 'other-yt-00001', parentId: 'other-video-01', title: '유튜브 순간', note: '유튜브 한마디', emotion: '설렘', date: '2026-12-03', url: 'https://www.youtube.com/watch?v=' + VIDEO, links: [], createdAt: otherStamp, relation: '' },
    { id: 'other-link-01', parentId: 'other-yt-00001', title: '다른 사이트 순간', note: '링크 한마디', emotion: '설렘', date: '2026-12-04', url: 'https://example.com/stage/123', links: [], createdAt: otherStamp, relation: '' },
    { id: 'other-vimeo-01', parentId: 'other-link-01', title: '비메오 순간', note: '비메오 한마디', emotion: '설렘', date: '2026-12-05', url: 'https://vimeo.com/123456789', platform: 'vimeo', videoId: '123456789', links: [], createdAt: otherStamp, relation: '' },
    { id: 'other-text-01', parentId: 'other-vimeo-01', title: '글만 남긴 순간', note: '글로만 남긴 한마디', emotion: '설렘', date: '2026-12-06', url: '', links: [], createdAt: otherStamp, relation: '' }
  ]
});
const OTHER_KEYS = ['other-photo-01', 'other-video-01', 'other-yt-00001', 'other-link-01', 'other-vimeo-01', 'other-text-01'];
const otherMediaRoute = async (ctx) => {
  await ctx.route('**/api/media/**', (route) => {
    const url = route.request().url();
    if (/\.mp4(?:$|\?)/.test(url)) return route.fulfill({ status: 200, contentType: 'video/mp4', body: OTHER_MP4 });
    return route.fulfill({ status: 200, contentType: 'image/png', body: OTHER_PNG });
  });
};

test('#3115 유튜브가 아닌 순간: 모든 모양·목록·자세히·공간·이야기책에서 보이고, 순서·메모 저장에도 칸이 남는다(360·390·768·1366, 남의 트리·손님)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const seed = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [otherTreeDoc(server.origin)] }, expectedRevision: 0, clientKey: 'other-seed', requestHash: 'other-seed' });
  assert.equal(seed.status, 'saved');
  const owner = await device(browser, server.origin, { width: 1366 });
  const { p } = owner;
  await otherMediaRoute(owner.ctx);
  const treeOf = () => p.evaluate(() => TreePage.tree.moments.map((m) => ({ key: m.momentKey, kind: m.kind || 'youtube', id: m.id, url: m.url || '', openUrl: m.openUrl || '', title: m.videoTitle || '', note: m.note || '' })));
  const openTree = async (v, target) => {
    await v.go('/v51/tree?t=' + encodeURIComponent(target || 'other-tree-01'));
    await v.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !document.getElementById('treePage').hidden, null, { timeout: 20000 });
    await v.p.waitForTimeout(250);
  };
  const wear = async (v, id) => {
    await v.p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name).click(); }, id);
    await v.p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id, { timeout: 6000 });
    await v.p.waitForTimeout(140);
  };
  await openTree(owner);
  const got = await treeOf();
  assert.deepEqual(got.map((m) => m.key), OTHER_KEYS, '유튜브가 아닌 순간이 트리에서 빠지지 않는다');
  assert.deepEqual(got.map((m) => m.kind), ['photo', 'video', 'youtube', 'link', 'vimeo', 'text'], '종류마다 하나씩');
  assert.equal(got[0].url, server.origin + '/api/media/' + OTHER_PHOTO_ID + '.jpg', '주인은 올린 사진 주소를 받는다');
  assert.equal(got[1].url, server.origin + '/api/media/' + OTHER_VIDEO_ID + '.mp4', '주인은 올린 영상 주소를 받는다');
  assert.equal(got[3].openUrl, 'https://example.com/stage/123', '다른 사이트 링크');
  assert.equal(got[4].openUrl, 'https://vimeo.com/123456789', '다른 사이트 영상 주소');
  assert.equal(got[5].url, '', '글만 있는 순간은 주소가 없다');

  // 순간 자세히(왼쪽 자리): 사진은 주인에게 실제 파일로 보이고, 깨진 그림이 아니다.
  await p.evaluate(() => TreePage.show('other-photo-01'));
  await p.waitForFunction(() => { const i = document.querySelector('#seeStill img'); return i && i.complete && i.naturalWidth > 0 && i.src.includes('/api/media/'); }, null, { timeout: 8000 });
  await p.evaluate(() => TreePage.play('other-photo-01'));
  await p.waitForFunction(() => { const i = document.querySelector('#seeSlot .ltMedia-photo img'); return i && i.complete && i.naturalWidth > 0 && i.src.includes('/api/media/'); }, null, { timeout: 8000 });
  assert.equal(await p.locator('#seeOut').isHidden(), true, '올린 사진에는 바깥 사이트 단추가 없다');

  // 올린 영상: 4.1 처럼 영상으로 튼다.
  await p.evaluate(() => TreePage.play('other-video-01'));
  await p.waitForFunction(() => { const v = document.querySelector('#seeSlot video.ltMediaVideo'); return v && v.src.includes('/api/media/') && v.controls && v.readyState >= 1; }, null, { timeout: 8000 });

  // 다른 사이트 링크·다른 사이트 영상: 그 사이트로 가는 단추.
  await p.evaluate(() => TreePage.play('other-link-01'));
  await p.waitForFunction(() => document.querySelector('#seeSlot .ltMedia-link a.ltMediaOpen')?.href === 'https://example.com/stage/123', null, { timeout: 8000 });
  assert.match(await p.locator('#seeSlot .ltMediaOpen').textContent(), /원본 사이트에서 보기/);
  assert.equal(await p.locator('#seeOut').getAttribute('href'), 'https://example.com/stage/123', '자세히 자리에도 사이트 단추');
  await p.evaluate(() => TreePage.play('other-vimeo-01'));
  await p.waitForFunction(() => document.querySelector('#seeSlot .ltMedia-vimeo a.ltMediaOpen')?.href === 'https://vimeo.com/123456789', null, { timeout: 8000 });

  // 글만 있는 순간: 빈칸이 아니라 글이 보인다.
  await p.evaluate(() => TreePage.play('other-text-01'));
  await p.waitForFunction(() => /글로만 남긴 한마디/.test(document.querySelector('#seeSlot .ltMedia-text')?.textContent || ''), null, { timeout: 8000 });
  assert.equal(await p.locator('#seeOut').isHidden(), true, '글만 있는 순간에는 바깥 단추가 없다');

  // 순간 목록 보기: 여섯 순간이 모두 줄에 있고 사진·영상·링크·글 자리가 깨지지 않는다.
  await wear(owner, 'list');
  const listInfo = await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    const rows = [...root.querySelectorAll('ol li [data-pick]')];
    const imgs = [...root.querySelectorAll('img')];
    return { rows: rows.length, text: rows.map((b) => b.textContent), broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).length };
  });
  assert.equal(listInfo.rows, 6, '목록에 여섯 순간');
  const listSel = await p.evaluate(() => TreePage.at);
  const listNotes = ['사진 한마디', '영상 한마디', '유튜브 한마디', '링크 한마디', '비메오 한마디', '글로만 남긴 한마디'];
  for (let i = 0; i < listNotes.length; i += 1) if (i !== listSel) assert.ok(listInfo.text.some((t) => t.includes(listNotes[i])), '목록에 ' + listNotes[i]);
  assert.equal(listInfo.broken, 0, '목록에 깨진 그림 0');

  // 모든 모양: 빈칸·깨진 그림 없이 그려진다.
  const shapeFails = [];
  const shapes = await p.evaluate(() => Object.keys(SHAPES));
  for (const id of shapes) {
    await wear(owner, id);
    await p.waitForTimeout(120);
    const info = await p.evaluate(() => {
      const host = document.getElementById('treeShape'), box = host.querySelector('.limeBox');
      const root = box?.shadowRoot || host;
      const imgs = [...root.querySelectorAll('img')];
      return {
        blank: root.children.length === 0 && root.textContent.trim() === '',
        nodes: root.querySelectorAll('*').length,
        imgs: imgs.length,
        broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src.slice(0, 50)),
        emptySrc: imgs.filter((i) => !i.getAttribute('src')).length,
        picks: root.querySelectorAll('[data-pick]').length,
        text: root.textContent.trim().length
      };
    });
    if (info.blank || info.broken.length || info.emptySrc || !info.nodes) shapeFails.push([id, info]);
  }
  assert.deepEqual(shapeFails, [], '모든 모양: 빈칸·깨진 그림 0 — ' + JSON.stringify(shapeFails));

  // 360·390·768·1366: 트리 화면과 목록에서 넘침 0, 여섯 순간 모두 보인다.
  const widthFails = [];
  for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width, height });
    await openTree(owner);
    await wear(owner, 'list');
    const gotW = await p.evaluate(() => {
      const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
      const rows = root.querySelectorAll('ol li [data-pick]').length;
      const imgs = [...root.querySelectorAll('img')];
      return { rows, broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).length, over: document.documentElement.scrollWidth - innerWidth, shapeOver: document.getElementById('treeShape').scrollWidth - document.getElementById('treeShape').clientWidth };
    });
    if (gotW.rows !== 6 || gotW.broken || gotW.over > 1 || gotW.shapeOver > 1) widthFails.push([width, gotW]);
  }
  assert.deepEqual(widthFails, [], '네 너비: 여섯 순간·넘침 0 — ' + JSON.stringify(widthFails));
  await p.setViewportSize({ width: 1366, height: 900 });

  // 가장 중요한 것: 5.1 에서 순서를 바꾸고 메모를 고쳐도 유튜브가 아닌 순간의 저장 문서 칸이 그대로 남는다.
  await openTree(owner);
  const docTree = async () => (await server.workspace('subject-a')).doc.trees.find((t) => t.id === 'other-tree-01');
  const beforeTree = structuredClone(await docTree());
  const nonYt = (tree) => Object.fromEntries(tree.moments.filter((m) => m.id !== 'other-yt-00001').map((m) => [m.id, m]));
  await p.evaluate(async () => { const keys = TreePage.tree.moments.map((m) => m.momentKey).slice().reverse(); await account.order(TreePage.tree.key, keys); });
  await p.waitForTimeout(250);
  const afterOrder = await docTree();
  assert.equal(afterOrder.moments.length, beforeTree.moments.length, '순서를 바꿔도 순간 수가 그대로다');
  assert.deepEqual(nonYt(afterOrder), nonYt(beforeTree), '순서를 바꿔도 유튜브가 아닌 순간의 칸이 그대로다');
  assert.ok(afterOrder.moments.some((m) => m.id === 'other-photo-01' && m.url.includes('/api/media/' + OTHER_PHOTO_ID + '.jpg')), '올린 사진 주소가 남는다');
  assert.ok(afterOrder.moments.some((m) => m.id === 'other-vimeo-01' && m.platform === 'vimeo' && m.videoId === '123456789'), '비메오 출처 칸이 남는다');

  await openTree(owner);
  assert.deepEqual((await treeOf()).map((m) => m.key).sort(), OTHER_KEYS.slice().sort(), '순서를 바꾼 뒤 다시 열어도 여섯 순간');
  const memoOk = await p.evaluate(async () => await Memo.put(TreePage.tree, TreePage.find('other-photo-01'), '사진 메모 고침', []));
  assert.equal(memoOk, true, '유튜브가 아닌 순간에도 메모를 고친다');
  await p.waitForFunction(async () => { const ex = (await (await fetch('/api/v5/tree-extras?treeId=other-tree-01')).json()).extras; return ex?.moments?.['other-photo-01']?.memo === '사진 메모 고침'; }, null, { timeout: 8000 });
  const memoOk2 = await p.evaluate(async () => await Memo.put(TreePage.tree, TreePage.find('other-yt-00001'), '유튜브 메모 고침', []));
  assert.equal(memoOk2, true);
  await p.waitForTimeout(200);
  const afterMemo = await docTree();
  assert.equal(afterMemo.moments.length, beforeTree.moments.length, '메모를 고쳐도 순간 수가 그대로다');
  assert.deepEqual(nonYt(afterMemo), nonYt(beforeTree), '메모를 고쳐도 유튜브가 아닌 순간의 칸이 그대로다');
  const ex = await p.evaluate(async () => (await (await fetch('/api/v5/tree-extras?treeId=other-tree-01')).json()).extras);
  assert.equal(ex.moments['other-photo-01'].memo, '사진 메모 고침', '고친 메모가 저장된다');
  await openTree(owner);
  assert.deepEqual((await treeOf()).map((m) => m.key).sort(), OTHER_KEYS.slice().sort(), '메모를 고친 뒤 다시 열어도 여섯 순간');

  // 나의 공간: 내 트리 칸과 책장 표지가 깨지지 않는다.
  await owner.go('/v51/space');
  await p.waitForFunction(() => Store.nick && !document.getElementById('space').hidden && document.querySelector('#plots .plot[data-key="other-tree-01"]'), null, { timeout: 20000 });
  await p.waitForFunction(() => { const i = document.querySelector('#plots .plot[data-key="other-tree-01"] img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 });
  await p.evaluate(() => { const b = [...document.querySelectorAll('#spBar button')].find((x) => x.textContent === T('bookshelf')); b?.click(); });
  await p.waitForTimeout(200);
  const spaceBook = await p.evaluate(() => { const b = document.querySelector('#spShelf .spBook[data-key="other-tree-01"]'); return b ? { text: b.textContent, img: b.querySelector('img')?.complete && b.querySelector('img')?.naturalWidth > 0 } : null; });
  assert.ok(spaceBook && spaceBook.img && /여러 순간 트리/.test(spaceBook.text), '나의 공간 책장 표지: ' + JSON.stringify(spaceBook));

  // 이야기책: 외부 링크 순간은 화살표와 글로 보이고 깨진 그림이 없다(올린 파일·글만 있는 순간은 서버 규칙상 책에 담기지 않는다).
  await p.evaluate(() => Storybook.weave());
  await p.waitForFunction(() => document.getElementById('storyMake')?.open && document.querySelector('#storyMake .sbTree'), null, { timeout: 10000 });
  const sbTree = await p.evaluate(() => { const i = document.querySelector('#storyMake .sbTree img'); return i ? { complete: i.complete, w: i.naturalWidth } : null; });
  assert.ok(sbTree && sbTree.w > 0, '이야기책 트리 고르기 그림: ' + JSON.stringify(sbTree));
  await p.locator('#storyMake .sbTree').first().click();
  await p.waitForFunction(() => document.querySelectorAll('#storyMake .sbItem.sbEdit').length > 0, null, { timeout: 15000 });
  const sb = await p.evaluate(() => {
    const box = document.getElementById('storyMake');
    const rows = [...box.querySelectorAll('.sbItem.sbEdit')];
    return { names: rows.map((r) => r.textContent), broken: [...box.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).length, arrows: box.querySelectorAll('.sbFace i').length };
  });
  assert.equal(sb.broken, 0, '이야기책에 깨진 그림 0');
  assert.ok(sb.names.some((t) => t.includes('다른 사이트 순간')) && sb.names.some((t) => t.includes('비메오 순간')), '이야기책에 다른 사이트 순간이 남는다');
  assert.ok(sb.arrows >= 2, '이야기책 다른 사이트 순간은 화살표로 보인다');
  await p.keyboard.press('Escape');

  // 남의 트리와 손님: 올린 사진·영상은 주소·그림이 나오지 않고(공개 투영이 주소를 비운다), 다른 순간은 그대로 보인다.
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: 'other-tree-01' });
  const pubRead = await server.shareService.read(shareId, { subjectId: 'guest' });
  assert.equal(JSON.stringify(pubRead).includes('/api/media/'), false, '공개 읽기 응답에 올린 파일 주소 0');
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  const guest = await page(browser, server.origin, { width: 1366 });
  for (const [tag, v] of [['다른 회원', other], ['손님', guest]]) {
    const mediaCalls = [];
    v.p.on('request', (r) => { if (r.url().includes('/api/media/')) mediaCalls.push(r.url()); });
    await openTree(v, shareId);
    const gotPub = await v.p.evaluate(() => TreePage.tree.moments.map((m) => ({ key: m.momentKey, kind: m.kind, url: m.url || '', openUrl: m.openUrl || '' })));
    assert.deepEqual(gotPub.map((m) => m.key).sort(), OTHER_KEYS.slice().sort(), tag + ': 여섯 순간이 보인다');
    const raw = await v.p.evaluate(() => JSON.stringify(TreePage.tree) + '\n' + document.body.innerHTML);
    assert.equal(raw.includes('/api/media/'), false, tag + ': 화면과 트리 자료에 올린 파일 주소 0');
    assert.equal(gotPub.filter((m) => m.key.startsWith('other-photo') || m.key.startsWith('other-video')).every((m) => m.url === ''), true, tag + ': 올린 파일 주소가 비어 있다');
    for (const [key, href] of [['other-link-01', 'https://example.com/stage/123'], ['other-vimeo-01', 'https://vimeo.com/123456789']]) {
      await v.p.evaluate((key) => TreePage.play(key), key);
      await v.p.waitForFunction(({ key, href }) => document.querySelector('#seeSlot .ltMediaOpen')?.href === href, { key, href }, { timeout: 8000 });
    }
    for (const key of ['other-photo-01', 'other-video-01', 'other-text-01']) {
      await v.p.evaluate((key) => TreePage.play(key), key);
      await v.p.waitForFunction((key) => { const box = document.querySelector('#seeSlot .ltMediaView'); return box && box.classList.contains('ltMedia-text') && box.textContent.trim().length > 0; }, key, { timeout: 8000 });
      assert.equal(await v.p.evaluate(() => !!document.querySelector('#seeSlot img[src*="/api/media/"]')), false, tag + ': 공개 화면에 올린 파일 그림 0');
    }
    await wear(v, 'list');
    assert.equal(await v.p.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelectorAll('ol li [data-pick]').length), 6, tag + ': 목록에 여섯 순간');
    assert.deepEqual(mediaCalls, [], tag + ': 올린 파일 요청 0');
  }
  await other.ctx.close(); await guest.ctx.close();
  assert.deepEqual(owner.errors.concat(guest.errors), [], '화면 오류 0');
  await owner.ctx.close();
});

// #3115 공개 순간 목록·릴: 서버가 유튜브가 아닌 공개 순간을 주면 카드·릴에서도 빈칸·깨진 그림 없이 보인다.
test('#3115 유튜브가 아닌 순간 목록·릴: 공개 순간 카드와 릴이 종류별 순간을 빠뜨리지 않고 깨진 그림 없이 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const shareId = 'share' + 'O'.repeat(20);
  const feed = [
    { id: 'pub-photo-01', kind: 'photo', shareId, treeTitle: '공개 여러 순간', title: '사진 순간', note: '공개 사진 노트', url: 'https://example.com/pub.jpg', thumbnail: '', owner: { handle: 'tester_b' } },
    { id: 'pub-video-01', kind: 'video', shareId, treeTitle: '공개 여러 순간', title: '영상 순간', note: '공개 영상 노트', url: 'https://example.com/pub.mp4', thumbnail: '', owner: { handle: 'tester_b' } },
    { id: 'pub-link-01', kind: 'link', shareId, treeTitle: '공개 여러 순간', title: '링크 순간', note: '공개 링크 노트', url: 'https://example.com/page', thumbnail: '', owner: { handle: 'tester_b' } },
    { id: 'pub-text-01', kind: 'text', shareId, treeTitle: '공개 여러 순간', title: '글 순간', note: '공개 글 노트', url: '', thumbnail: '', owner: { handle: 'tester_b' } }
  ];
  const server = await startV5Server({ root: SITE, moments: feed });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  await otherMediaRoute(dev.ctx);
  await dev.ctx.route('https://example.com/**', (route) => {
    const url = route.request().url();
    if (/\.mp4$/.test(url)) return route.fulfill({ status: 200, contentType: 'video/mp4', body: OTHER_MP4 });
    if (/\.jpe?g$/.test(url)) return route.fulfill({ status: 200, contentType: 'image/png', body: OTHER_PNG });
    return route.fulfill({ status: 404, body: '' });
  });
  await dev.go('/v51/moments');
  await dev.p.waitForFunction(() => document.querySelectorAll('#mmGrid .vCard').length === 4, null, { timeout: 20000 });
  const cards = await dev.p.evaluate(() => ({ text: [...document.querySelectorAll('#mmGrid .vCard')].map((b) => b.textContent), broken: [...document.querySelectorAll('#mmGrid img')].filter((i) => i.complete && i.naturalWidth === 0).length }));
  assert.equal(cards.broken, 0, '목록 카드에 깨진 그림 0');
  for (const word of ['공개 사진 노트', '공개 영상 노트', '공개 링크 노트', '공개 글 노트']) assert.ok(cards.text.some((t) => t.includes(word)), '목록 카드에 ' + word);
  await dev.go('/v51/reel');
  await dev.p.waitForFunction(() => document.getElementById('reel') && !document.getElementById('reel').hidden && document.getElementById('rlLine'), null, { timeout: 20000 });
  await dev.p.waitForTimeout(500);
  const reel = await dev.p.evaluate(() => ({ hidden: document.getElementById('rlDone').hidden, text: document.getElementById('reel').innerText, broken: [...document.querySelectorAll('#reel img')].filter((i) => i.complete && i.naturalWidth === 0).length, media: document.querySelectorAll('#rlSlot video, #rlSlot .ltMediaView').length }));
  assert.equal(reel.hidden, true, '릴에 순간이 있다');
  assert.equal(reel.broken, 0, '릴에 깨진 그림 0');
  assert.ok(reel.media >= 1, '릴 자리에 영상·글·사진이 보인다');
  await dev.ctx.close();
});
