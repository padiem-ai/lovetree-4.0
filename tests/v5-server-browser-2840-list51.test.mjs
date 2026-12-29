// #2840 (2 연결) 러브트리 5.1 화면 시험 — 목록(순간 카드 목록).
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 목록 화면이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, LANGS5, langPage, layBad, layWide, laySize, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';
import { oldHome } from './helpers/v51-mine.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3063 5.1 목록: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    // 공개 순간이 없으면 예시를 섞어 보인다. 예시의 틱톡 순간이 첫 화면에 오면 그림을 묻는데, 시험 서버는 틱톡에 묻지 않으므로 정보만 가짜로 답한다.
    await dev.ctx.route('**/api/tiktok/oembed*', (r) => r.fulfill({ json: {} }));
    await dev.go('/v51/moments');
    await dev.p.waitForFunction(() => typeof Moments === 'object' && document.documentElement.classList.contains('up') && !document.getElementById('moments').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(250);
    const got = await dev.p.evaluate(() => ({ shown: !document.getElementById('moments').hidden, home: !document.getElementById('myhome').hidden, bar: !!document.getElementById('mmChips') }));
    assert.deepEqual(got, { shown: true, home: true, bar: true }, width + ': 5.1 목록이 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 목록 콘솔 오류 0');
    await dev.ctx.close();
  }
});

// ---------- #3063 거르는 줄 · 트리 보는 모양 · 러비 네 컷 ----------
const audit = async (p, scope, at, { overlaps = true } = {}) => {
  await p.evaluate((s) => { document.querySelector(s).scrollTop = 0; }, scope);
  const foot = await p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom), scope);      // 화면 칸이 끝나고 아래 메뉴가 시작하는 줄
  const hits = await p.evaluate(auditHitOwners, { within: scope, skip: '.railGo' });      // 옆으로 넘기는 화살표는 디자인대로 카드 끝에 얹혀 있다
  assert.ok(hits.count > 3, at + ': 잰 단추 ' + hits.count);
  assert.ok(hits.overflowX <= 0, at + ': 가로 넘침 ' + hits.overflowX);
  assert.deepEqual(hits.small, [], at + ': 누름 칸 44px');
  if (overlaps) { assert.deepEqual(hits.misses.map((x) => ({ ...x, miss: x.miss.filter((m) => !(m.y >= foot - 1 && /^nav#menu/.test(m.cover))) })).filter((x) => x.miss.length), [], at + ': 누름 칸을 가리는 것 0'); assert.deepEqual(hits.overlaps.filter((x) => !/신고 · 차단/.test(x.b)), [], at + ': 누름 칸 겹침 0'); }      // 순간 카드 위의 ⋯ 는 원래 카드 모서리에 얹혀 있다
  const seen = await p.evaluate((s) => {
    const e = document.querySelector(s), box = e.getBoundingClientRect();
    // 휴대폰의 순위 칸과 거르는 것은 디자인대로 옆으로 밀어서 본다(그 줄 안에서만 넘어간다).
    // 글자가 잘리면 안 되는 것: 거르는 줄 · 보는 모양 · 순위 칸의 단추와 기준 한 줄
    const cut = [...e.querySelectorAll('.siftSort button,.siftDrop,.siftLooks button,.siftSay,.rkTabs button,.rkSpan button,.barAction')].filter((x) => x.getClientRects().length).filter((x) => { const r = x.getBoundingClientRect(), q = document.createRange(); q.selectNodeContents(x); return q.getBoundingClientRect().width - r.width > 1 || getComputedStyle(x).overflowX !== 'visible' && x.scrollWidth - x.clientWidth > 1 || !x.closest('.rkTabs,.siftDrops') && (r.left < box.left - 1 || r.right > box.right + 1); }).map((x) => x.textContent);
    return { over: e.scrollWidth - e.clientWidth, cut, text: e.innerText };
  }, scope);
  assert.ok(seen.over <= 0, at + ': 화면 칸 넘침 ' + seen.over);
  assert.deepEqual(seen.cut, [], at + ': 잘린 글 0');
  assert.doesNotMatch(seen.text, /undefined|\bnull\b|NaN/, at + ': 빈 값 글자');
};
const SIZES = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 900], [1920, 1080]];
const cards = (p, sel, n) => p.waitForFunction(({ sel, n }) => document.querySelectorAll(sel).length >= n, { sel, n }, { timeout: 20000 });
const open51 = async (t, { width = 1366, data, as, shares } = {}) => {
  const server = await startV5Server({ root: SITE, ...(shares ? { shares } : {}) });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width, as });
  dev.p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) dev.errors.push('console ' + m.text()); });
  return { ...dev, server, browser, state: await mockLists(dev.ctx, data || listData()) };
};

test('#3063 거르는 줄: 러비의 창 초점·나라·기준 한 줄·앞의 셋 1·2·3 이 맞고, 순간과 트리는 칩 한 줄이며 즐겨찾기와 실패가 맞다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { p, go, errors, state } = await open51(t);
  for (const [path, page, sel] of [['/v51/lovees', '#loveesPage', '#lvBody .lvOne']]) {
    await go(path); await cards(p, sel, 4);
    assert.equal(await p.locator(page + ' .sift').count(), 1, path + ': 거르는 줄 하나');
    assert.deepEqual((await p.locator(page + ' .siftSort button').allTextContents()), ['인기 순위', '최근에 움직인', '팔로우 중'], path + ': 순서');
    assert.deepEqual((await p.locator(page + ' .siftDrop:visible').allTextContents()), ['모든 나라'], path + ': 거르는 것');
    assert.match(await p.locator(page + ' .siftSay').textContent(), /순서/, path + ': 기준 한 줄');
    assert.deepEqual(await p.locator(page + ' .rkN').allTextContents(), ['1', '2', '3'], path + ': 앞의 셋');
    // 열면 초점이 안으로, Esc 로 닫으면 연 단추로
    const drop = p.locator(page + ' .siftDrop').first();
    await drop.focus(); await p.keyboard.press('Enter');
    await p.locator('.siftMenu').waitFor();
    assert.equal(await p.evaluate(() => document.querySelector('.siftMenu').contains(document.activeElement)), true, path + ': 초점이 안으로');
    await p.keyboard.press('Escape');
    await p.waitForFunction((s) => !document.querySelector('.siftMenu') && document.activeElement === document.querySelector(s), page + ' .siftDrop', { timeout: 5000 });
    // 나라: 서버의 그 나라 목록을 묻고 그 나라 것만 남는다
    await p.locator(page + ' .siftDrop.land').click();
    await p.locator('.siftMenu .siftItem[data-k="JP"]').click();
    const want = state.data.filter((x) => x.land === 'JP').length;
    await p.waitForFunction(({ sel, n, page }) => document.querySelector(page + ' .siftDrop.land').classList.contains('on') && document.querySelectorAll(sel).length > 0 && document.querySelectorAll(sel).length <= n * 5, { sel, n: want, page }, { timeout: 10000 });
    assert.ok(state.calls.some((c) => /region=jp/.test(c)), path + ': 나라는 서버가 거른다');
  }
  // 순간과 트리: 거르는 줄 대신 칩 한 줄(11판). 화살표가 아니라 누르는 단추이고, 고른 것만 눌린 상태다
  for (const [path, page, bar, sel] of [['/v51/moments', '#moments', '#mmChips', '#mmGrid .mmCell .mCard'], ['/v51/trees', '#treesPage', '#trTools', '#trBody div.cover']]) {
    await go(path); await cards(p, sel, 4);
    assert.deepEqual([await p.locator(page + ' :is(.siftSort,.siftDrop,.siftLooks,.siftSay,.rkN)').count(), await p.locator(bar + ' .chips11 [aria-pressed=true]').count()], [0, 1], path + ': 칩 한 줄뿐');
    const all = await p.locator(bar + ' .chips11 button').allTextContents(); assert.deepEqual([all[0], all.at(-1)], ['전체', '새로 올라온'], path); assert.ok(all.length <= 12, path + ': ' + all);
  }
  await p.locator('#trTools [data-k=new]').click();
  const own = p.locator('#trBody>div.cover', { has: p.locator('.star') }).locator('strong');      // 별이 없는 것은 러브트리 추천 트리다
  await p.waitForFunction(() => document.querySelector('#trBody>div.cover:has(.star) strong')?.textContent === '무대 모음 1', null, { timeout: 10000 });
  assert.deepEqual((await own.allTextContents()).slice(0, 3), state.data.slice(0, 3).map((x) => x.name), '가장 최근에 심은 트리부터');
  assert.equal(await p.locator('#trBody .cardFollow, #trBody .pile').count(), 0, '표지에는 팔로우 단추도 겹친 종이도 없다');
  // 즐겨찾기: 서버에 남고, 하나라도 있으면 [즐겨찾기] 칩으로 그것만 본다
  await p.locator('#trBody>div.cover', { hasText: state.data[1].name }).first().locator('.star').click();
  await p.waitForFunction(() => document.querySelectorAll('#trBody .star[aria-pressed=true]').length === 1, null, { timeout: 5000 });
  assert.equal(state.stars.size, 1, '즐겨찾기는 서버에 남는다');
  await go('/v51/trees'); await cards(p, '#trBody div.cover', 4); await p.locator('#trTools [data-k=star]').click();
  await p.waitForFunction(() => document.querySelectorAll('#trBody>div.cover').length === 1, null, { timeout: 10000 }); assert.equal(await p.locator('#trBody>div.cover strong').textContent(), state.data[1].name);
  // 못 읽으면 보이던 카드를 두고 다시 시도
  await p.locator('#trTools [data-k=""]').click(); await cards(p, '#trBody div.cover', 12); const had = await p.locator('#trBody>div.cover').count();
  state.fail = true; await p.evaluate(() => Browse.trees());
  await p.locator('#trBody .lvTrouble button').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#trBody>div.cover').count(), had, '보이던 카드는 남는다');
  state.fail = false; await p.locator('#trBody .lvTrouble button').click();
  await p.waitForFunction(() => !document.querySelector('#trBody .lvTrouble') && document.querySelectorAll('#trBody div.cover').length >= 12, null, { timeout: 10000 });
  assert.deepEqual(errors, [], '화면·콘솔 오류 0');
});

test('#3376 순간 · 트리 · 러비를 일곱 폭에서: 칩 줄과 카드에 넘침·잘림·작은 누름 칸이 없고, 휴대폰은 한 줄에 하나 · 둘 · 셋을 고른다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const { p, go, errors } = await open51(t, { data: listData({ trees: 20 }) });
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height });
    await go('/v51/trees'); await cards(p, '#trBody div.cover', 4); await audit(p, '#treesPage', width + ' 트리');
    // 한 줄에 몇 개: 휴대폰에만 있고, 고른 것은 남는다
    const small = width <= 760; assert.equal(await p.locator('#perBox').isVisible(), small, width + ': 한 줄에 몇 개');
    if (small) for (const [n, cols] of [['1', 1], ['3', 3], ['2', 2]]) { await p.locator('#perBox [data-n="' + n + '"]').click(); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('trBody')).gridTemplateColumns.split(' ').filter(Boolean).length), cols, width + ': 한 줄에 ' + n); assert.deepEqual(await p.evaluate(() => { const e = document.getElementById('treesPage'); return [document.documentElement.scrollWidth - innerWidth, e.scrollWidth - e.clientWidth]; }), [0, 0], width + ': 한 줄에 ' + n + ' 넘침'); }
    await cards(p, '#trBody div.cover img', 4);
    const tall = await p.evaluate(async () => { const i = document.querySelector('#trBody div.cover img'); i.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>'); await i.decode().catch(() => {}); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const r = i.getBoundingClientRect(); return r.height / r.width; });
    assert.ok(Math.abs(tall - 9 / 16) < 0.02, width + ': 네모난 그림이 와도 카드 그림 칸은 16:9 — ' + tall);
    for (const [path, page, sel] of [['/v51/moments', '#moments', '#mmGrid .mCard'], ['/v51/lovees', '#loveesPage', '#lvBody .lvStrip button']]) {
      await go(path); await cards(p, sel, 4); await audit(p, page, width + ' ' + path);
    }
    const menu = await p.evaluate(() => { const m = document.getElementById('menu'); return m.scrollWidth - m.clientWidth; });
    assert.ok(menu <= 0, width + ': 메뉴 넘침 ' + menu);
    if (width === 1920) {
      const wide = await p.evaluate(() => { const b = [...document.querySelectorAll('#menu button')].map((e) => e.getBoundingClientRect()); return Math.abs((b[0].left + b.at(-1).right) / 2 - innerWidth / 2); });
      assert.ok(wide <= 2, '1920: 메뉴는 가운데 ' + wide);
      await go('/v51/moments'); await cards(p, '#mmGrid .mCard', 4);
      const edge = await p.evaluate(() => { const g = document.getElementById('mmGrid').getBoundingClientRect(); return [g.left, innerWidth - g.right, getComputedStyle(document.getElementById('mmGrid')).gridTemplateColumns.split(' ').length]; });
      assert.ok(edge[0] < 60 && edge[1] < 70 && edge[2] > 4, '1920: 카드는 화면 끝까지 ' + edge);
    }
  }
  assert.deepEqual(errors, [], '화면·콘솔 오류 0');
});

test('#3063 러비 네 컷: 장면을 누르면 그 순간이 열리고, 한 사람은 한 쪽에 셋까지, 같은 영상은 한 번이며, 차단한 러비는 목록 어디에도 없다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const data = listData(), one = data[5];
  const tree = { id: 'tree-rank-1', subject: '', title: one.name, createdAt: one.at, updatedAt: one.at, moments: one.moments.map((m, i) => ({ id: m.id, parentId: i ? one.moments[0].id : null, title: '영상', note: m.note, emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=' + m.videoId, links: [], createdAt: one.at, startSeconds: m.start, endSeconds: m.start + 8 })) };
  const { ctx, p, go, errors, server } = await open51(t, { data, shares: { [one.key]: { share: { shareId: one.key, treeId: tree.id, view: 'book', status: 'active', owner: { handle: one.who } }, tree } } });
  await ctx.route(/^https?:\/\/i\.ytimg\.com\//, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"/>' }));
  await go('/v51/lovees'); await p.locator('.lvOne[data-lovee="' + one.who + '"] .lvStrip button').nth(3).waitFor({ timeout: 20000 });
  const strips = await p.locator('#lvBody .lvOne').evaluateAll((l) => l.map((d) => [...d.querySelectorAll('.lvStrip img')].map((i) => /vi\/([^/]+)/.exec(i.src)[1])));
  for (const s of strips) { assert.ok(s.length <= 4); assert.equal(new Set(s).size, s.length, '같은 영상은 한 번'); }
  await p.locator('.lvOne[data-lovee="' + one.who + '"] .lvStrip button').nth(1).click();
  await p.waitForFunction((k) => location.pathname === '/v51/tree' && location.search.includes(k) && !document.getElementById('treePage').hidden, one.key, { timeout: 15000 });
  await p.waitForFunction((say) => document.getElementById('see').innerText.includes(say), one.moments[1].note, { timeout: 15000 });
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
  for (const [path, page, sel] of [['/v51/trees', '#treesPage', '#trBody div.cover'], ['/v51/lovees', '#loveesPage', '#lvBody .lvOne'], ['/v51/moments', '#moments', '#mmGrid .mCard']]) {
    await go(path); await cards(p, sel, 1); await p.waitForTimeout(300);
    assert.equal(await p.evaluate((s) => { const e = document.querySelector(s); return /tester_b|무대 모음 1(?!\d)/.test(e.innerText); }, page), false, path + ': 차단한 러비가 없다');
  }
  assert.deepEqual(errors, [], '화면·콘솔 오류 0');
});
test('#3063 메뉴가 든 머리줄: 여섯 말 × 761~1366·1700 × 보통·넓은 글꼴에서 넘침·겹침·잘림이 없다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/?lang=' + lang);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!document.getElementById('aiGo'), null, { timeout: 20000 });
    for (const w of [761, 900, 1024, 1200, 1366, 1700]) for (const wide of [false, true]) {
      await p.evaluate(() => document.getElementById('layWide')?.remove());
      await laySize(p, w, 900);
      if (wide) { await layWide(p, 'home'); await settleRects(p, ['#homeTop', '#menu', '#aiGo'], { label: lang + ' ' + w + ' 넓은 글꼴 자리' }); }
      const at = lang + ' ' + w + (wide ? ' 넓은 글꼴' : '');
      assert.deepEqual(await layBad(p, '#homeTop'), [], at);
      const got = await p.evaluate(() => { const m = document.getElementById('menu'), k = m.querySelector('[data-do=near]'), r = k.getBoundingClientRect(), grown = getComputedStyle(k, '::after'), high = r.height - 2 * (parseFloat(grown.top) || 0), wide = r.width - (parseFloat(grown.left) || 0) - (parseFloat(grown.right) || 0), a = document.getElementById('aiGo').getBoundingClientRect(); return { over: m.scrollWidth - m.clientWidth, near: wide >= 43.5 && high >= 43.5, clear: m.getBoundingClientRect().right <= a.left + 0.5 }; });
      assert.deepEqual(got, { over: 0, near: true, clear: true }, at + ': 메뉴가 한 줄에 다 들고 [체험]이 44px 이다');
    }
    await dev.ctx.close();
  }
});
test('#3063 묻기 창 옆의 초점: 메뉴 글자가 길어 단추가 창에 걸쳐도, 앞뒤로 나간 자리는 창에 가리지 않는다(768·1024·1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [768, 1024, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, key = await saveTree(dev);
    await dev.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=th');
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('aiGo'), null, { timeout: 20000 });
    await p.locator('#aiGo').focus(); await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.getElementById('askBox').contains(document.activeElement), null, { timeout: 5000 });
    await p.waitForTimeout(300);      // 창은 열린 바로 뒤 초점을 한 번 더 확인한다
    // 메뉴 단추 하나의 가운데를 창의 왼쪽 끝 바로 앞뒤에 놓는다. 글꼴 폭에 따라 저절로 생기던 자리다.
    for (const off of [-30, -1, -0.6, -0.3, 0, 0.6]) for (const key of ['Shift+Tab', 'Tab']) {
      const put = await p.evaluate(({ off, key }) => {
        const menu = document.getElementById('menu'), box = document.getElementById('askBox'); menu.style.transform = '';
        const edge = box.getBoundingClientRect().left, b = [...menu.querySelectorAll('button')].sort((a, c) => { const d = (e) => { const r = e.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - edge); }; return d(a) - d(c); })[0], r = b.getBoundingClientRect();
        menu.style.transform = 'translateX(' + (edge + off - r.left - r.width / 2) + 'px)';
        const own = Reach.list(box); own[key === 'Tab' ? own.length - 1 : 0].focus(); return b.dataset.do;
      }, { off, key });
      await p.keyboard.press(key);
      const got = await p.evaluate(() => { const e = document.activeElement, box = document.getElementById('askBox'), q = e.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return { name: e.id || e.dataset.do || e.className, inside: box.contains(e), covered: !hit || box.contains(hit), lap: e.closest('#menu') ? Math.max(0, q.right - box.getBoundingClientRect().left) : 0 }; });
      const at = width + ' ' + key + ' ' + put + ' ' + off + ' → ' + JSON.stringify(got);
      assert.ok(!got.inside && !got.covered && got.lap <= 1, at + ': 나간 자리가 다 보인다');
      await p.keyboard.press(key === 'Tab' ? 'Shift+Tab' : 'Tab');
      assert.equal(await p.evaluate((key) => { const own = Reach.list(document.getElementById('askBox')); return document.activeElement === own[key === 'Tab' ? own.length - 1 : 0]; }, key), true, at + ': 되돌아오면 나온 자리');
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
test('#3063 넓은 화면: 메뉴는 가운데, 카드는 화면 끝까지, 그림은 늘어나지 않고 읽는 글줄은 길어지지 않는다(1366·1600·1920·2560)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const { p, go, errors } = await open51(t, { data: listData({ trees: 20 }) });
  for (const w of [1366, 1600, 1920, 2560]) {
    await p.setViewportSize({ width: w, height: 1000 });
    await go('/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await oldHome(p); await cards(p, '#laneForYou .cardGrid > *', 3);
    const home = await p.evaluate(() => {
      const b = [...document.querySelectorAll('#menu button')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
      const g = document.querySelector('#laneForYou .cardGrid'), c = g?.firstElementChild?.getBoundingClientRect(), flow = document.getElementById('flow');
      const kids = [...flow.children].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
      return { center: Math.abs((b[0].left + b.at(-1).right) / 2 - innerWidth / 2), card: c ? c.width : 0, cols: g ? getComputedStyle(g).gridTemplateColumns.split(' ').length : 0, colW: Math.max(...kids.map((r) => r.width)), doc: document.documentElement.scrollWidth - innerWidth };
    });
    assert.ok(home.center <= 2, w + ': 메뉴는 가운데 ' + home.center);
    assert.ok(home.card >= 180 && home.card <= (w >= 1700 ? 330 : 380), w + ': 홈 카드가 늘어나지 않는다 ' + home.card);
    assert.ok(home.cols >= 4, w + ': 홈 카드 칸 ' + home.cols);
    assert.ok(home.colW <= (w >= 2300 ? 2080 : w >= 1700 ? 1560 : w - 40), w + ': 홈 줄 너비 ' + home.colW);
    assert.equal(home.doc, 0, w + ': 홈 가로 넘침 0');
    for (const [path, id, sel, cap] of [['/v51/moments', 'mmGrid', '#mmGrid .mmCell .mCard', 400], ['/v51/trees', 'trBody', '#trBody div.cover', 400], ['/v51/lovees', 'lvBody', '#lvBody .lvOne', 520]]) {
      await go(path); await cards(p, sel, 3);
      const g = await p.evaluate(({ id, sel }) => {
        const box = document.getElementById(id), r = box.getBoundingClientRect(), main = box.closest('main'), c = box.querySelector(sel)?.getBoundingClientRect(), say = [...document.querySelectorAll('.siftSay')].find((e) => e.getClientRects().length);
        return { left: r.left, right: main.getBoundingClientRect().left + main.clientWidth - r.right, colW: box.getBoundingClientRect().width, card: c ? c.width : 0, say: say ? say.getBoundingClientRect().width : 0, doc: document.documentElement.scrollWidth - innerWidth, over: box.scrollWidth - box.clientWidth };
      }, { id, sel });
      assert.ok(g.left < 70 && g.right < 70, path + ' ' + w + ': 카드는 화면 끝까지 — ' + g.left + '/' + g.right);
      assert.ok(g.card >= 180 && g.card <= cap, path + ' ' + w + ': 카드 그림이 늘어나지 않는다 ' + g.card);
      assert.ok(g.say <= 780, path + ' ' + w + ': 기준 한 줄이 길게 늘지 않는다 ' + g.say);
      assert.equal(g.doc, 0, path + ' ' + w + ': 가로 넘침 0');
    }
  }
});
