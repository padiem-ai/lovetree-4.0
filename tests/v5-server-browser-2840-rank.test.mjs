// #2840 (2 연결) 러브트리 5.1 화면 시험 — 목록(순간 카드 목록).
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 목록 화면이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, LANGS5, langPage, layBad, layWide, laySize, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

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

// ---------- #3063 거르는 줄 · 트리 보는 모양 · 러비 네 컷 · 순위 ----------
const audit = async (p, scope, at, { overlaps = true } = {}) => {
  await p.evaluate((s) => { document.querySelector(s).scrollTop = 0; }, scope);
  const foot = await p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom), scope);      // 화면 칸이 끝나고 아래 메뉴가 시작하는 줄
  const hits = await p.evaluate(auditHitOwners, { within: scope });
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

test('#3063 거르는 줄: 순간·트리·러비가 같은 줄을 쓰고, 창의 초점·나라·기간(인기일 때만)·기준 한 줄·앞의 셋 1·2·3 이 맞다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { p, go, errors, state } = await open51(t);
  for (const [path, page, sel] of [['/v51/moments', '#moments', '#mmGrid .mCard'], ['/v51/trees', '#treesPage', '#trBody div.cover'], ['/v51/lovees', '#loveesPage', '#lvBody .lvOne']]) {
    await go(path); await cards(p, sel, 4);
    assert.equal(await p.locator(page + ' .sift').count(), 1, path + ': 거르는 줄 하나');
    assert.deepEqual((await p.locator(page + ' .siftSort button').allTextContents()), ['인기 순위', '새로', path === '/v51/lovees' ? '팔로우 중' : '다시 피어난'], path + ': 순서');
    assert.deepEqual((await p.locator(page + ' .siftDrop:visible').allTextContents()), path === '/v51/lovees' ? ['모든 나라'] : ['모두', '모든 나라', '모든 기간'], path + ': 거르는 것');
    assert.match(await p.locator(page + ' .siftSay').textContent(), /순서/, path + ': 기준 한 줄');
    assert.deepEqual(await p.locator(page + ' .rkN').allTextContents(), ['1', '2', '3'], path + ': 앞의 셋');
    // 열면 초점이 안으로, Esc 로 닫으면 연 단추로
    const drop = p.locator(page + ' .siftDrop').first();
    await drop.focus(); await p.keyboard.press('Enter');
    await p.locator('.siftMenu').waitFor();
    assert.equal(await p.evaluate(() => document.querySelector('.siftMenu').contains(document.activeElement)), true, path + ': 초점이 안으로');
    if (path !== '/v51/lovees') { await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => document.activeElement.dataset.k !== 'all'), true, path + ': 화살표로 옮긴다'); }
    await p.keyboard.press('Escape');
    await p.waitForFunction((s) => !document.querySelector('.siftMenu') && document.activeElement === document.querySelector(s), page + ' .siftDrop', { timeout: 5000 });
    // 나라: 서버의 그 나라 목록을 묻고 그 나라 것만 남는다
    await p.locator(page + ' .siftDrop.land').click();
    await p.locator('.siftMenu .siftItem[data-k="JP"]').click();
    const want = state.data.filter((x) => x.land === 'JP').length;
    await p.waitForFunction(({ sel, n, page }) => document.querySelector(page + ' .siftDrop.land').classList.contains('on') && document.querySelectorAll(sel).length > 0 && document.querySelectorAll(sel).length <= n * 5, { sel, n: want, page }, { timeout: 10000 });
    assert.ok(state.calls.some((c) => /region=jp/.test(c)), path + ': 나라는 서버가 거른다');
  }
  // 기간은 인기일 때만. 이번 주는 순간이 받은 공감을 트리마다 더한 차례이고, 받은 것이 없는 트리는 나오지 않는다.
  await go('/v51/trees'); await cards(p, '#trBody div.cover', 12);
  assert.equal(await p.locator('#trSpan').isVisible(), true);
  const names = () => p.locator('#trBody div.cover strong').allTextContents(), sum = (t, f) => t.moments.reduce((n, m) => n + f(m.hearts), 0);
  for (const [span, say, f] of [['week', '이번 주에 공감을 받은 트리, 많은 순서', (h) => Math.floor(h / 2)], ['today', '오늘 공감을 받은 트리, 많은 순서', (h) => Math.floor(h / 4)]]) {
    await p.locator('#trSpan').click(); await p.locator('.siftItem[data-k="' + span + '"]').click();
    await p.waitForFunction((s) => document.querySelector('#treesPage .siftSay').textContent === s, say, { timeout: 10000 });
    const want = state.data.filter((x) => sum(x, f) > 0);
    await p.waitForFunction((n) => document.querySelectorAll('#trBody div.cover').length === n, want.length, { timeout: 10000 });
    assert.deepEqual((await names()).slice(0, 3), want.sort((x, y) => sum(y, f) - sum(x, f)).slice(0, 3).map((x) => x.name), span + ': 많이 받은 차례');
  }
  await p.locator('#trSort button[data-k="new"]').click();
  await p.waitForFunction(() => document.querySelector('#trBody div.cover strong')?.textContent === '무대 모음 1' && document.querySelectorAll('#trBody div.cover').length === 12 && !document.querySelector('#trBody .rkN'), null, { timeout: 10000 });
  assert.equal(await p.locator('#trSpan').isVisible(), false, '새로에서는 기간이 없다');
  assert.equal(await p.locator('#trBody .rkN').count(), 0, '새로에서는 1·2·3 이 없다');
  assert.equal(await p.locator('#treesPage .siftSay').textContent(), '가장 최근에 심은 트리부터');
  assert.equal(await p.locator('#trBody .cardFollow, #trBody .pile').count(), 0, '표지에는 팔로우 단추도 겹친 종이도 없다');
  // 즐겨찾기: 서버에 남고, [모두] 안에서 고른다
  await p.locator('#trBody div.cover').nth(1).locator('.star').click();
  await p.waitForFunction(() => document.querySelectorAll('#trBody .star[aria-pressed=true]').length === 1, null, { timeout: 5000 });
  assert.equal(state.stars.size, 1, '즐겨찾기는 서버에 남는다');
  await p.locator('#trWho').click(); await p.locator('.siftItem[data-k="star"]').click();
  await p.waitForFunction(() => document.querySelectorAll('#trBody div.cover').length === 1, null, { timeout: 10000 });
  // 못 읽으면 보이던 카드를 두고 다시 시도
  await p.locator('#trWho').click(); await p.locator('.siftItem[data-k="all"]').click(); await cards(p, '#trBody div.cover', 12);
  state.fail = true; await p.evaluate(() => Browse.trees());
  await p.locator('#trBody .lvTrouble button').waitFor({ timeout: 10000 });
  assert.ok(await p.locator('#trBody div.cover').count() >= 12, '보이던 카드는 남는다');
  state.fail = false; await p.locator('#trBody .lvTrouble button').click();
  await p.waitForFunction(() => !document.querySelector('#trBody .lvTrouble') && document.querySelectorAll('#trBody div.cover').length >= 12, null, { timeout: 10000 });
  assert.deepEqual(errors, [], '화면·콘솔 오류 0');
});

test('#3063 트리 보는 모양 다섯과 일곱 폭: 늘 보이고, 지도 이름이 겹치지 않고, 넘침·잘림·작은 누름 칸이 없다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const { p, go, errors } = await open51(t, { data: listData({ trees: 20 }) });
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height });
    await go('/v51/trees'); await cards(p, '#trBody :is(.cover,.spine,.mapPin,.wheel button)', 4);
    // 넓은 화면은 다섯 이름이 늘어서고, 휴대폰은 [표지] 하나로 접힌다
    const small = width <= 760, turn = async (k) => { if (!small) return p.locator('.siftLooks button[data-k="' + k + '"]').click(); const b = p.locator('#trLook'); await b.scrollIntoViewIfNeeded(); await p.waitForTimeout(120); await b.click(); await p.locator('.siftMenu .siftItem[data-k="' + k + '"]').click(); };
    assert.equal(await p.locator('#trLook').isVisible(), small, width + ': 접힌 단추'); assert.equal(await p.locator('.siftLooks').isVisible(), !small, width + ': 늘어선 단추');
    if (small) await p.locator('#trLook').click();
    assert.deepEqual(await p.locator(small ? '.siftMenu .siftItem b' : '.siftLooks button').allTextContents(), ['표지', '서재', '보드', '지도', '돌려 보기']);
    if (small) await p.keyboard.press('Escape');
    for (const [look, sel] of [['cover', 'div.cover'], ['books', '.spine'], ['pins', 'div.cover'], ['map', '.mapPin'], ['ring', '.wheel button']]) {
      await turn(look);
      await cards(p, '#trBody.' + look + ' ' + sel, 4);
      if (look === 'map') await cards(p, '.trMapSide .cover', 1);
      // 보드의 종이는 디자인대로 기울어 있어(-2.2도 · 1.8도) 곧은 사각형으로 재는 겹침 검사가 맞지 않는다. 크기와 넘침은 그대로 잰다.
      await audit(p, '#treesPage', width + ' 트리 ' + look, { overlaps: !['pins', 'map', 'ring'].includes(look) });
    }
    await turn('map'); await cards(p, '.mapPin', 15);
    const clash = await p.evaluate(() => {
      const box = document.querySelector('.trMap').getBoundingClientRect(), all = [...document.querySelectorAll('.mapPin:not(.mute) b')].map((b) => ({ t: b.textContent, r: b.getBoundingClientRect() })), out = [];
      for (let i = 0; i < all.length; i++) { const a = all[i].r; if (a.left < box.left - 1 || a.right > box.right + 1) out.push('밖 ' + all[i].t); for (let j = i + 1; j < all.length; j++) { const b = all[j].r; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(all[i].t + ' × ' + all[j].t); } }
      return { out, n: all.length };
    });
    assert.ok(clash.n >= 3, width + ': 이름이 보이는 나라 ' + clash.n); assert.deepEqual(clash.out, [], width + ': 지도 이름 겹침 0');
    await turn('cover');
    await cards(p, '#trBody div.cover img', 4);
    const tall = await p.evaluate(async () => { const i = document.querySelector('#trBody div.cover img'); i.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>'); await i.decode().catch(() => {}); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const r = i.getBoundingClientRect(); return r.height / r.width; });
    assert.ok(Math.abs(tall - 9 / 16) < 0.02, width + ': 네모난 그림이 와도 카드 그림 칸은 16:9 — ' + tall);
    for (const [path, page, sel] of [['/v51/moments', '#moments', '#mmGrid .mCard'], ['/v51/lovees', '#loveesPage', '#lvBody .lvStrip button'], ['/v51/rank', '#rankPage', '.rkLine']]) {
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

test('#3063 러비 네 컷과 순위: 장면을 누르면 그 순간이 열리고, 한 사람은 한 쪽에 셋까지, 칩·빈 순위·실패·차단·손님 규칙이 맞다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const data = listData(), one = data[5];
  const tree = { id: 'tree-rank-1', subject: '', title: one.name, createdAt: one.at, updatedAt: one.at, moments: one.moments.map((m, i) => ({ id: m.id, parentId: i ? one.moments[0].id : null, title: '영상', note: m.note, emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=' + m.videoId, links: [], createdAt: one.at, startSeconds: m.start, endSeconds: m.start + 8 })) };
  const { ctx, p, go, errors, state, server, browser } = await open51(t, { data, shares: { [one.key]: { share: { shareId: one.key, treeId: tree.id, view: 'book', status: 'active', owner: { handle: one.who } }, tree } } });
  // 그림은 실제 크기로 답한다. 폭 120 이하면 화면이 삭제된 영상으로 보고 네 컷의 한 칸을 다음 장면으로 바꾸는데,
  // 어느 칸이 바뀌는지는 먼저 도착한 그림에 달려 있어 두 번째 칸을 눌러도 다른 순간이 열리곤 했다.
  await ctx.route(/^https?:\/\/i\.ytimg\.com\//, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"/>' }));
  // 러비 네 컷: 서로 다른 영상 넷
  await go('/v51/lovees'); await p.locator('.lvOne[data-lovee="' + one.who + '"] .lvStrip button').nth(3).waitFor({ timeout: 20000 });
  const strips = await p.locator('#lvBody .lvOne').evaluateAll((l) => l.map((d) => [...d.querySelectorAll('.lvStrip img')].map((i) => /vi\/([^/]+)/.exec(i.src)[1])));
  for (const s of strips) { assert.ok(s.length <= 4); assert.equal(new Set(s).size, s.length, '같은 영상은 한 번'); }
  await p.locator('.lvOne[data-lovee="' + one.who + '"] .lvStrip button').nth(1).click();
  await p.waitForFunction((k) => location.pathname === '/v51/tree' && location.search.includes(k) && !document.getElementById('treePage').hidden, one.key, { timeout: 15000 });
  await p.waitForFunction((say) => document.getElementById('see').innerText.includes(say), one.moments[1].note, { timeout: 15000 });
  // 순위: 칸 · 기간(처음은 이번 주) · 큰 그림 셋 · 4위부터 줄 · 받은 수 그대로 · 한 사람은 한 쪽에 셋까지
  await go('/v51/rank');      // 순위는 메뉴에 없고 주소로 연다(디자인 11판)
  await p.locator('.rkLine').first().waitFor({ timeout: 20000 });
  assert.equal(await p.evaluate(() => location.pathname), '/v51/rank');
  assert.equal(await p.locator('#menu .now').count(), 0, '메뉴의 어느 칸도 켜지 않는다');
  await p.locator('.rkTabs [data-k=lands]').waitFor({ timeout: 10000 });
  assert.deepEqual((await p.locator('.rkTabs button').allTextContents()).filter((x) => x !== '놀이'), ['지금 뜨는 순간', '숨겨진 보석', '요즘 다시 뜨는', '트리', '나라별'], '러비를 줄 세우는 칸은 없다');
  assert.deepEqual(await p.locator('.rkSpan button').evaluateAll((l) => l.map((b) => b.textContent + ' ' + b.getAttribute('aria-pressed'))), ['오늘 false', '이번 주 true', '전체 false']);
  assert.equal(await p.locator('#rankPage .siftSay').count(), 0, '설명 줄이 없다');
  const rows = '.rkTopOne,.rkRows .rkLine', notes = new Map(data.flatMap((x) => x.moments.map((m) => [m.videoId, m.note])));
  assert.deepEqual(await p.locator('.rkTopOne>em, .rkRows .rkLine>em').evaluateAll((l) => l.slice(0, 5).map((e) => e.textContent)), ['1', '2', '3', '4', '5']);
  assert.deepEqual(await p.locator('.rkTopOne .rkHeart').allTextContents(), ['20', '19', '18'], '받은 수 그대로');
  const seen = async () => (await p.locator(rows).evaluateAll((l) => l.map((b) => /vi(?:_webp)?\/([^/]+)/.exec(b.querySelector('img').src)?.[1]))).map((id) => notes.get(id));
  const first = await seen(); assert.equal(first.length, 13); assert.ok(first.filter((x) => /카리나/.test(x)).length <= 3, '한 사람은 한 쪽에 셋까지');
  await p.locator('.rkMoreGo').click();
  await p.waitForFunction(() => document.querySelectorAll('.rkTopOne,.rkRows .rkLine').length > 13, null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => document.activeElement.classList.contains('rkLine')), true, '더 보기 뒤 초점은 새 줄로');
  // 러브트리 추천: 제 칸에만, 받은 수도 순위도 없이
  assert.ok(await p.locator('.rkFree .rkLine').count() > 0); assert.equal(await p.locator('.rkFree .rkHeart').count(), 0); assert.equal((await p.locator('.rkFree em').allTextContents()).join(''), '');
  // 칩: 사람과 분야. 고르면 그것만 남는다
  await p.locator('.rkChip[data-f="p karina"]').click();
  await p.waitForFunction(() => document.querySelector('.rkChip[data-f="p karina"]').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  const only = await seen(); assert.ok(only.length > 0 && only.every((x) => /카리나/.test(x)), JSON.stringify(only));
  assert.equal(await p.evaluate(() => document.activeElement.dataset.f), 'p karina', '칩의 초점은 남는다');
  await p.locator('.rkChip[data-f="f sport"]').click();
  await p.waitForFunction(() => document.querySelector('.rkChip[data-f="f sport"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.rkTopOne').length > 0, null, { timeout: 5000 });
  // 누르면 그 순간이 열린다
  await p.locator('.rkChip[data-f="f all"]').click();
  await p.locator(rows).filter({ has: p.locator('img[src*="' + one.moments[0].videoId + '"]') }).first().click();
  await p.waitForFunction((k) => location.pathname === '/v51/tree' && location.search.includes(k), one.key, { timeout: 15000 });
  // 트리: 그 트리의 순간이 받은 공감을 더한 수 · 나라별: 고른 나라의 트리만
  await go('/v51/rank'); await p.locator('.rkTabs [data-k=trees]').click();
  await p.waitForFunction(() => document.querySelector('.rkTopOne .rkHeart')?.textContent === '39', null, { timeout: 10000 });
  assert.equal(await p.locator('.rkTopOne .rkStop').first().textContent(), '순간 5개 · tester_b');
  await p.locator('.rkSpan [data-f="s all"]').click();
  await p.waitForFunction(() => document.querySelector('.rkTopOne .rkHeart')?.textContent === '79', null, { timeout: 10000 });
  await p.locator('.rkTabs [data-k=lands]').click(); await p.locator('.rkChip[data-f="l JP"]').click();
  await p.waitForFunction((names) => { const l = [...document.querySelectorAll('.rkWords strong,.rkLine>strong')].map((x) => x.textContent); return l.length === names.length && l.every((x) => names.includes(x)); }, data.filter((x) => x.land === 'JP').map((x) => x.name), { timeout: 10000 });
  // 실패: 보이던 순위는 남고 다시 시도
  await go('/v51/rank'); await p.locator('.rkLine').first().waitFor({ timeout: 20000 });
  await p.evaluate((k) => Pool.star(k, true), one.key);      // 담아 둔 답을 비운다
  state.fail = true; await p.evaluate(() => Ranks.draw());
  await p.locator('#rankPage .lvTrouble button').waitFor({ timeout: 10000 });
  assert.ok(await p.locator('.rkLine').count() > 0, '보이던 순위는 남는다');
  await go('/v51/rank'); await p.locator('#rankPage .lvTrouble button').waitFor({ timeout: 15000 });
  assert.equal(await p.locator('.rkNone').count(), 0, '실패를 없음으로 말하지 않는다');
  state.fail = false; await p.locator('#rankPage .lvTrouble button').click();
  await p.waitForFunction(() => document.querySelectorAll('.rkTopOne').length === 3 && !document.querySelector('#rankPage .lvTrouble'), null, { timeout: 10000 });
  // 차단한 러비는 순위와 목록 어디에도 없다
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
  for (const [path, page, sel] of [['/v51/rank', '#rankPage', '.rkTopOne'], ['/v51/trees', '#treesPage', '#trBody div.cover'], ['/v51/lovees', '#loveesPage', '#lvBody .lvOne'], ['/v51/moments', '#moments', '#mmGrid .mCard']]) {
    await go(path); await cards(p, sel, 1); await p.waitForTimeout(300);
    assert.equal(await p.evaluate((s) => { const e = document.querySelector(s); return /tester_b|무대 모음 1(?!\d)/.test(e.innerText); }, page), false, path + ': 차단한 러비가 없다');
  }
  // 받은 것이 없으면 빈 순위를 지어내지 않는다
  state.data = listData({ hearts: false });
  await go('/v51/rank'); await p.locator('.rkNone').waitFor({ timeout: 15000 });
  assert.match(await p.locator('.rkNone').innerText(), /아직 순위가 없어요/); assert.equal(await p.locator('.rkTopOne,.rkRows,.rkHeart').count(), 0);
  assert.deepEqual(errors, [], '화면·콘솔 오류 0');
  // 손님: 메뉴를 눌러도 주소로 열어도 가입 창, 공개 목록은 부르지 않는다
  const g = await page(browser, server.origin, { width: 1366 }), asked = [];
  g.p.on('request', (r) => { if (/\/api\/community\/(shares|regions|people)/.test(r.url())) asked.push(r.url()); });
  await g.go('/v51/rank'); await g.p.locator('#join[open]').waitFor({ timeout: 20000 });
  assert.equal(await g.p.evaluate(() => location.pathname + document.getElementById('rankPage').hidden), '/v51/true'); assert.deepEqual(asked, []);
  await g.ctx.close();
});

test('#3063 순위 칸이 든 머리줄: 여섯 말 × 761~1366·1700 × 보통·넓은 글꼴에서 넘침·겹침·잘림이 없다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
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
    await cards(p, '#laneForYou .cardGrid > *', 3);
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
    for (const [path, id, sel, cap] of [['/v51/moments', 'mmGrid', '#mmGrid .mCard', 400], ['/v51/trees', 'trBody', '#trBody div.cover', 400], ['/v51/lovees', 'lvBody', '#lvBody .lvOne', 520]]) {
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
    await go('/v51/rank'); await p.waitForFunction(() => !document.getElementById('rankPage').hidden && document.querySelectorAll('.rkLine').length >= 3, null, { timeout: 20000 });
    const rk = await p.evaluate(() => { const r = document.querySelector('.rkPage').getBoundingClientRect(), say = document.querySelector('#rankPage .siftSay')?.getBoundingClientRect(), top = document.querySelector('.rkTopOne')?.getBoundingClientRect(); return { page: r.width, top: top ? top.width : 0, say: say ? say.width : 0, doc: document.documentElement.scrollWidth - innerWidth }; });
    assert.ok(rk.page <= (w >= 2300 ? 2080 : w >= 1700 ? 1560 : 1262) + 1, w + ': 순위 줄 너비 ' + rk.page);
    assert.ok(rk.top <= 700, w + ': 1위 그림이 늘어나지 않는다 ' + rk.top);
    assert.ok(rk.say <= 780, w + ': 순위 기준 한 줄이 길게 늘지 않는다 ' + rk.say);
    assert.equal(rk.doc, 0, w + ': 순위 가로 넘침 0');
  }
  assert.deepEqual(errors, [], '화면·콘솔 오류 0');
});

test('#3213 순위는 서버가 센 수만 쓴다: 기간 · 숨겨진 보석 · 요즘 다시 뜨는 · 멈춘 사람 수 · 트리 · 없으면 아직 없어요 · 옛 서버면 기간 단추가 없다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const { ctx, p, go, errors, state } = await open51(t);
  // 첫째 순간에만 세 사람이 멈췄다고 답한다
  const top = state.data[0];
  await ctx.route('**/same-moment', (r) => r.fulfill({ json: { peopleCount: r.request().url().includes('/' + top.key + '/moments/' + top.moments[0].id + '/') ? 3 : 1 } }));
  const heart = (n) => p.waitForFunction((n) => document.querySelector('.rkTopOne .rkHeart')?.textContent === n, n, { timeout: 10000 }), asked = (q) => state.calls.some((c) => c.includes(q));
  await go('/v51/rank'); await heart('20'); assert.ok(asked('kind=moments&span=week'), '처음은 이번 주');
  await p.waitForFunction(() => document.querySelector('.rkTopOne .rkStop').textContent === '3명이 여기서 멈췄어요', null, { timeout: 10000 });
  assert.equal(await p.locator('.rkTopOne .rkStop').nth(1).textContent(), top.name, '한 사람뿐이면 트리 이름');
  await p.locator('.rkSpan [data-f="s today"]').click(); await heart('10'); assert.ok(asked('kind=moments&span=today'));
  await p.locator('.rkSpan [data-f="s all"]').click(); await heart('40'); assert.ok(asked('kind=moments&span=all'));
  // 숨겨진 보석: 받은 것 가운데 적은 차례
  await p.locator('.rkTabs [data-k=gems]').click();
  await p.waitForFunction(() => document.querySelector('.rkTabs [data-k=gems]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.rkTopOne').length === 3, null, { timeout: 10000 });
  const few = state.data.flatMap((x) => x.moments.map((m) => m.hearts)).filter((h) => h > 0).sort((a, b) => a - b).slice(0, 3).map(String);
  assert.deepEqual(await p.locator('.rkTopOne .rkHeart').allTextContents(), few); assert.equal(await p.locator('.rkSpan').count(), 0, '보석에는 기간이 없다');
  // 요즘 다시 뜨는: 담은 지 일주일이 지났고 이번 주에 받은 순간만
  await p.locator('.rkTabs [data-k=again]').click();
  const old = state.data.flatMap((x) => x.moments).filter((m) => Date.now() - Date.parse(m.at) > 7 * 86400000 && Math.floor(m.hearts / 2) > 0);
  await p.waitForFunction((n) => document.querySelector('.rkTopOne .rkHeart')?.textContent === n, String(Math.max(...old.map((m) => Math.floor(m.hearts / 2)))), { timeout: 10000 });
  const ids = await p.locator('.rkTopOne,.rkRows .rkLine').evaluateAll((l) => l.map((b) => /vi(?:_webp)?\/([^/]+)/.exec(b.querySelector('img').src)?.[1])); assert.ok(ids.every((id) => old.some((m) => m.videoId === id)));
  // 트리: 오늘 받은 공감을 더한 수
  await p.locator('.rkTabs [data-k=trees]').click(); await p.locator('.rkSpan [data-f="s today"]').click(); await heart('19');
  // 길이 없는 옛 서버(404): 기간 단추를 보이지 않고, 다른 기간의 수로 채우지 않는다
  state.noRanks = true;
  await go('/v51/rank'); await p.locator('.rkNone').waitFor({ timeout: 15000 });
  assert.match(await p.locator('.rkNone').innerText(), /아직 순위가 없어요[\s\S]*마음에 드는 순간에 하트를 누르면 여기에 올라와요/);
  assert.equal(await p.locator('.rkTopOne,.rkRows,.rkHeart').count(), 0, '다른 기간의 수로 채우지 않는다');
  assert.equal(await p.locator('.rkSpan button').count(), 0, '길이 없는 옛 서버에서는 기간 단추를 보이지 않는다');
  state.noRanks = false;
  assert.deepEqual(errors, [], '화면·콘솔 오류 0');
});

// ---------- #3213 디자인 11판 답: 순위 ----------
test('#3213 38·51 순위: 분홍 [1등] 표시 없이 숫자만 쓰고(대비 4.5 이상), 안내 말은 한 줄이다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { p, go, errors } = await open51(t);
  await go('/v51/rank'); await cards(p, '.rkTopOne', 1);
  const top = await p.evaluate(() => { const page = document.getElementById('rankPage'), top1 = page.querySelector('.rkTopOne.n1') || page.querySelector('.rkTopOne'), em = top1.querySelector('em'), parse = (c) => { const p = c.match(/[\d.]+/g).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }, mix = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])), bgOf = (e) => { const stack = []; for (let n = e; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c[3] > 0) { if (c[3] >= 1) { let b = c.slice(0, 3); for (const f of stack.reverse()) b = mix(f, b); return b; } stack.push(c); } } let b = [0, 0, 0]; for (const f of stack.reverse()) b = mix(f, b); return b; }, lum = (c) => { const a = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }, ratio = (a, b) => Math.round(((Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)) * 100) / 100; return { text: em.textContent, contrast: ratio(parse(getComputedStyle(em).color), bgOf(em)), badge: /1등/.test(page.innerText), pink: [...page.querySelectorAll('*')].filter((e) => /1등/.test(e.textContent)).length }; });
  assert.equal(top.text, '1', '1등은 숫자 1'); assert.equal(top.badge, false, '11판 순위에는 분홍 [1등] 표시가 없다'); assert.equal(top.pink, 0); assert.ok(top.contrast >= 4.5, '1등 숫자 대비 ' + top.contrast);
  await p.evaluate(() => Guide51.open());
  const lines = await p.evaluate(() => { const box = document.getElementById('tutor'), say = box.querySelector('.ttSay'), n = +box.querySelector('.ttBar b').textContent.split('/')[1], out = []; for (let i = 0; i < n; i += 1) { const range = document.createRange(); range.selectNodeContents(say); const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0); out.push([say.textContent, rects.length]); if (i < n - 1) box.querySelectorAll('.ttBar>button')[2].click(); } return out; });
  assert.ok(lines.length >= 2, '순위 안내 줄 ' + JSON.stringify(lines)); for (const [text, count] of lines) assert.equal(count, 1, '순위 안내 말이 한 줄이다: ' + text);
  await p.evaluate(() => Guide51.close()); assert.deepEqual(errors, []);
});
