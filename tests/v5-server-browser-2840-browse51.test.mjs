// #3213 5.1 둘러보기: 확정 디자인 v7.12 의 순간 · 트리 · 러비 목록. 가로로 담은 순간도 나오고, 기간 · 차례 · 누구가 제대로 거른다.
import test from 'node:test';
import { checkCardFrame, useFourThreePicture } from './helpers/v51-card-frame.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, page, launchV5BrowserWithYouTubeFake, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3213 24-1 가로로 담은 순간도 5.1 목록과 릴에 나오고, 5 가 부르는 값과 받는 순간은 전과 같다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, realFeed: true });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const stamp = '2026-12-20T00:00:00.000Z', one = (id, url, parentId) => ({ id, url, title: 'clip ' + id, note: 'note ' + id, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, startSeconds: 4, endSeconds: 12, parentId });
  const moments = [one('tall-moment-01', 'https://www.youtube.com/shorts/tallAAAAAA1', null), one('wide-moment-01', 'https://www.youtube.com/watch?v=wideAAAAAA1', 'tall-moment-01')];
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeB', subject: 'x', title: '섞인 트리', createdAt: stamp, updatedAt: stamp, coverMomentId: 'tall-moment-01', moments }] }, expectedRevision: 0, clientKey: 'browse51', requestHash: 'browse51' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: 'shareB' + 'B'.repeat(20) });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, asked = [];
  p.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/public/moments') asked.push([new URL(p.url()).pathname.split('/')[1], u.searchParams.get('orientation')]); });
  await dev.go('/v51/moments');
  await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length === 2, null, { timeout: 20000 });
  assert.deepEqual((await p.locator('#mmGrid .mCard strong').allTextContents()).sort(), ['note tall-moment-01', 'note wide-moment-01']);
  assert.ok(asked.length > 0 && asked.every(([at, o]) => at === 'v51' && o === 'all'), '5.1 은 방향을 모두 달라고 한다 ' + JSON.stringify(asked));
  const tall = () => p.evaluate(async () => (await account.browse()).trees.flatMap((x) => x.moments.map((m) => [m.momentKey, m.vertical, 'at' in m])).sort());
  assert.deepEqual(await tall(), [['tall-moment-01', true, true], ['wide-moment-01', false, true]], '세로와 가로를 가른다');
  // 가로 순간을 누르면 릴이 그 순간부터 가로 모양으로 튼다
  await p.locator('#mmGrid .mCard', { hasText: 'wide' }).click();
  await p.waitForFunction(() => location.pathname === '/v51/reel' && document.getElementById('rlLine').textContent === 'note wide-moment-01' && !document.getElementById('rlCard').classList.contains('tall'), null, { timeout: 15000 });
  // 5: 방향을 적지 않고, 세로만 받는다
  asked.length = 0; await dev.go('/v5/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  assert.deepEqual(await tall(), [['tall-moment-01', true, false]], '5 가 받는 순간은 전과 같다');
  assert.ok(asked.length > 0 && asked.every(([at, o]) => at === 'v5' && o === null), '5 는 방향을 적지 않는다 ' + JSON.stringify(asked));
  assert.deepEqual(dev.errors, []);
});

test('#3213 24-2 · 24-9 순간의 기간 · 차례 · 누구: 서버가 센 하루 · 한 주의 수로 거르고, 다시 피어난은 일주일이 지난 순간만', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const data = listData({ trees: 8 }), DAY = 86400000;
  data.forEach((x, i) => x.moments.forEach((m, j) => { m.at = new Date(Date.now() - (i * 2 * DAY + j * 60000 + 60000)).toISOString(); }));      // 트리마다 이틀씩 묵는다: 넷째부터 일주일이 넘는다
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, state = await mockLists(dev.ctx, data);
  await dev.ctx.route('**/api/community/me/follows*', (r) => r.request().method() === 'GET' ? r.fulfill({ json: { items: [{ handle: 'lovee_06' }] } }) : r.fallback());
  await dev.go('/v51/moments'); await p.locator('#mmGrid .mCard').nth(3).waitFor({ timeout: 20000 });
  const all = data.flatMap((x) => x.moments.map((m) => ({ ...m, tree: x.name, who: x.who, key: x.key + ' ' + m.id }))), by = new Map(all.map((m) => [m.key, m]));
  const shown = async () => (await p.locator('#mmGrid .mCard').evaluateAll((l) => l.map((b) => b.dataset.k))).map((k) => by.get(k));
  const say = (text) => p.waitForFunction((s) => document.querySelector('#moments .siftSay').textContent === s, text, { timeout: 10000 });
  const pick = async (drop, k) => { await p.locator(drop).click(); await p.locator('.siftItem[data-k="' + k + '"]').click(); };
  assert.equal(await p.locator('#moments .siftSay').textContent(), '공감을 많이 받은 순서');
  assert.equal(await p.locator('#mmFol').count(), 0, '[팔로우] 단추는 [누구]와 같은 일이라 없다');
  // 기간
  for (const [k, text, f] of [['today', '오늘 공감을 받은 순간, 많은 순서', (h) => Math.floor(h / 4)], ['week', '이번 주에 공감을 받은 순간, 많은 순서', (h) => Math.floor(h / 2)]]) {
    await pick('#mmSpan', k); await say(text);
    const want = all.filter((m) => f(m.hearts) > 0);
    await p.waitForFunction((n) => document.querySelectorAll('#mmGrid .mCard').length === n, want.length, { timeout: 10000 });
    const got = await shown();
    assert.deepEqual(got.slice(0, 3).map((m) => f(m.hearts)), want.map((m) => f(m.hearts)).sort((a, b) => b - a).slice(0, 3), k + ': 앞의 셋은 많이 받은 차례');
    assert.ok(got.every((m) => f(m.hearts) > 0), k + ': 받은 것만');
    assert.ok(state.calls.some((c) => c.includes('kind=moments&span=' + k)), k + ': 서버의 순위 길에 묻는다');
  }
  await pick('#mmSpan', 'all'); await say('공감을 많이 받은 순서');
  // 새로: 담은 때 차례, 기간은 숨는다
  await p.locator('#mmSort [data-k="new"]').click(); await say('가장 최근에 담은 순간부터');
  await p.waitForFunction(() => !document.querySelector('#mmGrid .rkN'), null, { timeout: 10000 });
  const at = (await shown()).map((m) => Date.parse(m.at)); assert.deepEqual(at, at.slice().sort((a, b) => b - a)); assert.equal(await p.locator('#mmSpan').isVisible(), false);
  // 다시 피어난: 일주일이 지났고 이번 주에 공감을 받은 순간만
  await p.locator('#mmSort [data-k="again"]').click(); await say('담은 지 일주일이 지났는데 이번 주에 다시 공감을 받은 순간');
  const back = all.filter((m) => Date.now() - Date.parse(m.at) > 7 * DAY && Math.floor(m.hearts / 2) > 0);
  await p.waitForFunction((n) => document.querySelectorAll('#mmGrid .mCard').length === n, back.length, { timeout: 10000 });
  assert.deepEqual((await shown()).map((m) => m.key).sort(), back.map((m) => m.key).sort());
  // 이번 주에 받은 것이 없으면 까닭을 적고 오래된 것을 공감이 많은 차례로 보인다
  state.noRanks = true; await dev.go('/v51/moments'); await p.locator('#mmGrid .mCard').nth(3).waitFor({ timeout: 20000 });
  await p.locator('#mmSort [data-k="again"]').click(); await say('이번 주에는 아직 없어서, 담은 지 일주일이 지난 순간을 공감이 많은 순서로 보여 줘요');
  assert.ok((await shown()).every((m) => Date.now() - Date.parse(m.at) > 7 * DAY && m.hearts > 0)); state.noRanks = false;
  // 누구: 설명이 한 줄씩 붙고, 팔로우한 러비의 것만 남는다
  await dev.go('/v51/moments'); await p.locator('#mmGrid .mCard').nth(3).waitFor({ timeout: 20000 }); await p.locator('#mmWho').click();
  assert.deepEqual(await p.locator('.siftMenu .siftItem small').allTextContents(), ['내가 팔로우한 러비가 담은 순간', '내가 공감을 누른 순간']);
  await p.locator('.siftItem[data-k="follow"]').click();
  await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length === 5, null, { timeout: 10000 });
  assert.ok((await shown()).every((m) => m.who === 'lovee_06'));
  assert.deepEqual(dev.errors, []);
});

test('#3213 26 · 27 트리와 러비: 카드 모양 · 차례 셋 · 더 보기가 디자인과 같고 390 · 768 · 1366 에서 넘치지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await mockLists(dev.ctx, listData({ trees: 20 }));
  await dev.ctx.route('**/api/community/me/follows*', (r) => r.request().method() === 'GET' ? r.fulfill({ json: { items: [{ handle: 'lovee_06' }] } }) : r.fallback());
  for (const [w, h, cols] of [[390, 844, 2], [768, 1024, 2], [1366, 900, 5]]) {
    await p.setViewportSize({ width: w, height: h });
    const over = (id) => p.evaluate((id) => { const e = document.getElementById(id); return [document.documentElement.scrollWidth - innerWidth, e.scrollWidth - e.clientWidth]; }, id);
    await dev.go('/v51/moments'); await p.locator('#mmGrid .mCard').nth(3).waitFor({ timeout: 20000 }); assert.deepEqual(await over('moments'), [0, 0], w + ' 순간');
    assert.equal(await p.locator('#mmGrid').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length), cols, w + ': 순간 한 줄에 놓는 수');
    await dev.go('/v51/trees'); await p.locator('#trBody div.cover').nth(3).waitFor({ timeout: 20000 }); assert.deepEqual(await over('treesPage'), [0, 0], w + ' 트리');
    const first = p.locator('#trBody div.cover').first();
    assert.deepEqual([await first.locator('.by > span').textContent(), await first.locator('.by > .avatar').getAttribute('aria-hidden'), await first.locator('.star').count(), await first.locator('.coverInfo').textContent()], ['tester_b의 트리', 'true', 1, '공감 79'], w + ': 표지 카드');
    const more = p.locator('#trBody .brMore'), was = await p.locator('#trBody div.cover').count();
    assert.equal(was % cols, 0, w + ': 첫 쪽은 줄이 꽉 찬다'); assert.ok(was < 20); await more.click(); assert.ok(await p.locator('#trBody div.cover').count() > was, w + ': 더 보기');
    await dev.go('/v51/lovees'); await p.locator('#lvBody .lvStrip').nth(3).waitFor({ timeout: 20000 }); assert.deepEqual(await over('loveesPage'), [0, 0], w + ' 러비');
    assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기 순위', '새로', '팔로우 중']);
    assert.equal(await p.locator('#lvBody .avatar').count(), 0, w + ': 카드에 얼굴이 없다'); assert.equal(await p.locator('#lvFollowing .lfDot').count(), 1);
    await p.locator('#lvSort [data-k="mine"]').click(); await p.waitForFunction(() => document.querySelectorAll('#lvBody .lvOne').length === 1 && document.getElementById('lvFollowing').hidden, null, { timeout: 5000 });
    assert.equal(await p.locator('#loveesPage .siftSay').textContent(), '내가 팔로우한 러비. 러비는 러브트리를 쓰는 사람이에요');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3213 24-1 · 30 순간 목록의 모든 기간 · 이번 주 · 오늘 1 · 2 · 3 은 순위 화면과 같고, 순위를 못 읽으면 번호를 붙이지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 둘러보기가 받아 오지 못하는 순간(한 사람의 둘째 트리)이 1위이고, 2위와 같은 영상과 같은 수의 순간이 섞여 있다
  const data = listData({ trees: 12 }), far = data[4];
  Object.assign(far.moments[4], { hearts: 100 }); Object.assign(data[7].moments[2], { hearts: 90 });
  Object.assign(data[8].moments[2], { hearts: 90, videoId: data[7].moments[2].videoId }); Object.assign(data[9].moments[3], { hearts: 80 }); Object.assign(data[10].moments[3], { hearts: 80 });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, state = await mockLists(dev.ctx, data);
  const pics = (sel) => p.locator(sel).evaluateAll((l) => l.slice(0, 3).map((e) => /vi(?:_webp)?\/([^/]+)/.exec(e.querySelector('img').src)?.[1]));
  for (const k of ['all', 'week', 'today']) {
    await dev.go('/v51/rank'); await p.locator('.rkSpan [data-f="s ' + k + '"]').click();
    await p.waitForFunction((k) => document.querySelector('.rkSpan [data-f="s ' + k + '"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.rkTopOne').length === 3, k, { timeout: 20000 });
    const want = await pics('.rkTopOne');
    assert.equal(want[0], far.moments[4].videoId); assert.equal(new Set(want).size, 3);
    await dev.go('/v51/moments'); await p.locator('#mmGrid .rkN').nth(2).waitFor({ timeout: 20000 });
    if (k !== 'all') { await p.locator('#mmSpan').click(); await p.locator('.siftItem[data-k="' + k + '"]').click(); await p.waitForFunction((s) => document.querySelector('#moments .siftSay').textContent.startsWith(s), k === 'week' ? '이번 주' : '오늘', { timeout: 10000 }); await p.locator('#mmGrid .rkN').nth(2).waitFor({ timeout: 10000 }); }
    assert.deepEqual(await pics('#mmGrid .mmCell.rk3'), want, k + ': 순위 화면의 1 · 2 · 3 과 같다');
    assert.ok(state.calls.some((c) => c.includes('kind=moments&span=' + k)));
  }
  await dev.ctx.route('**/api/community/ranks*', (r) => r.fulfill({ status: 500, json: { error: { code: 'test_failure' } } }));
  await dev.go('/v51/moments'); await p.locator('#mmGrid .mCard').nth(3).waitFor({ timeout: 20000 });
  assert.equal(await p.locator('#mmGrid .rkN').count(), 0, '못 읽은 순위를 지어내지 않는다');
  assert.deepEqual(dev.errors, []);
});

// ---------- #3213 25 · 29: 릴과 사람 화면 ----------
test('#3213 25 릴: 어떤 판도 재생기를 덮지 않고, 재생기는 200×200 이상이며 위에 아무것도 없고, 넘겨도 영상 칸이 그대로다(320 · 360 · 390 · 768 · 844 · 1024 · 1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const data = listData({ trees: 12 }); data.forEach((x, i) => x.moments.forEach((m, j) => { m.tall = (i + j) % 2 === 1; }));
  Object.assign(data[4].moments[4], { hearts: 100 });      // 둘러보기 자료에는 없고 순위에만 있는 순간
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await mockLists(dev.ctx, data);
  await dev.ctx.route(/\/moments\/[^/]+\/comments/, (r) => r.fulfill({ json: { comments: [] } }));
  const box = (q) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; }, q);
  const bare = () => p.evaluate(() => { const r = document.getElementById('rlSlot').getBoundingClientRect(), slot = document.getElementById('rlSlot'); return [[.02, .02], [.5, .02], [.98, .02], [.02, .5], [.5, .5], [.98, .5], [.02, .98], [.5, .98], [.98, .98]].map(([x, y]) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)).filter((e) => !slot.contains(e)).map((e) => e ? e.id || e.className || e.tagName : '화면 밖'); });
  for (const [w, h] of [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1024, 768], [1366, 900]]) {
    await p.setViewportSize({ width: w, height: h });
    await dev.go('/v51/moments'); await p.locator('#mmGrid .mCard').nth(3).waitFor({ timeout: 20000 });
    await p.locator('#mmGrid .mCard').first().click(); await p.locator('#rlSlot iframe').waitFor({ timeout: 15000 });
    assert.equal(await p.evaluate(() => Reel.now.m.momentKey), 'mo-4-4', w + ': 순위에서만 온 순간도 릴에서 이어 본다');
    assert.ok(await p.evaluate(() => Reel.list.length) > 10);
    const stages = [];
    for (const step of [0, 1]) {
      if (step) { await p.waitForTimeout(450); const was = await p.evaluate(() => document.getElementById('rlCard').classList.contains('tall')); for (let i = 0; i < 6 && await p.evaluate((was) => document.getElementById('rlCard').classList.contains('tall') === was, was); i++) { await p.evaluate(() => document.getElementById('rlDown').click()); await p.waitForTimeout(450); } }
      const tag = w + '×' + h + (await p.evaluate(() => document.getElementById('rlCard').classList.contains('tall')) ? ' 세로' : ' 가로'), slot = await box('#rlSlot'); stages.push(await box('#rlStage'));
      assert.ok(slot.w >= 199.5 && slot.h >= 199.5, tag + ': 재생기 ' + JSON.stringify(slot)); assert.deepEqual(await bare(), [], tag + ': 재생기 위에 아무것도 없다');
      const hits = await p.evaluate(auditHitOwners, { within: '#reel' }); assert.deepEqual([hits.small, hits.misses, hits.overlaps.filter((x) => !/신고 · 차단/.test(x.a + x.b))], [[], [], []], tag + ': 누름 칸');
      if (w === 1366) { await p.locator('#rlInfo').hover(); assert.deepEqual((await p.evaluate(auditHitOwners, { within: '#rlTop' })).misses, [], tag + ': 마우스를 올려도 누름 칸이 그대로다'); await p.mouse.move(0, 0); }
      for (const [b, name] of [['rl_talk', '댓글'], ['rl_add', '담기'], ['rlWho', '이름'], ['rlRange', '범위'], ['rlInfo', '정보']]) {
        await p.evaluate((b) => document.getElementById(b).click(), b); await p.waitForFunction(() => !document.getElementById('rlPanel').hidden);
        const s = await box('#rlSlot'), n = await box('#rlPanel');
        assert.ok(s.w >= 199.5 && s.h >= 199.5, tag + ' ' + name + ': 재생기 ' + JSON.stringify(s));
        assert.ok(n.y >= s.b - 1 || n.x >= s.r - 1, tag + ' ' + name + ': 판이 재생기를 덮지 않는다 ' + JSON.stringify([s, n])); assert.deepEqual(await bare(), [], tag + ' ' + name + ': 재생기 위');
        assert.ok(n.h >= 180 && n.b <= h + 1, tag + ' ' + name + ': 판 ' + JSON.stringify(n));
        if (w === 390) { const g = await box('#rlStage'), bar = await box('#lookTabs'); assert.ok(Math.abs(s.y - bar.b) < 1 && Math.abs(g.b - 393.6) < 1, tag + ' ' + name + ': 재생기가 칸 줄 바로 아래, 판은 디자인의 높이 ' + JSON.stringify([bar, s, g])); }
        await p.evaluate(() => document.querySelector('#rlPanel header button').click());
      }
    }
    if (w === 390 || w >= 1024) assert.deepEqual(stages[0], stages[1], w + ': 가로와 세로의 영상 칸이 같다');
  }
  // 남의 트리도 공유 창에서 연다. 여는 것만으로는 링크를 만들지 않는다
  const made = []; p.on('request', (r) => { if (r.method() !== 'GET' && /shares|visibility/.test(r.url())) made.push(r.url()); });
  await p.locator('#rl_share').click(); await p.waitForFunction(() => document.getElementById('share').open, null, { timeout: 8000 });
  assert.equal(await p.locator('#shareName').textContent(), await p.evaluate(() => Reel.now.t.name)); assert.deepEqual(made, []);
  assert.equal(await p.evaluate(() => Reel.film.playing()), false, '공유 창이 떠 있는 동안 쉰다');
  assert.deepEqual(dev.errors, []);
});

test('#3213 28-6 러비 한 사람의 트리와 순간은 원본 그림이 4:3이어도 16:9를 지킨다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => {
    await browser.close();
    await server.close();
  });
  const dev = await device(browser, server.origin, { width: 1366 });
  const data = listData({ trees: 1 });
  await mockLists(dev.ctx, data);
  const [{ key: shareId, name: title, moments, who: handle }] = data;
  const cards = moments.map((m) => ({ momentId: m.id, shareId, videoId: m.videoId, treeTitle: title }));
  const person = { handle, treeCount: 1, followerCount: 0, momentCount: cards.length };
  const trees = [{ shareId, title, momentCount: cards.length }];
  await dev.ctx.route('**/api/public/people/tester_b', (r) => r.fulfill({ json: { person, trees } }));
  await dev.ctx.route('**/api/public/people/tester_b/moments?*', (r) => r.fulfill({
    json: { moments: cards, momentCount: cards.length, nextCursor: null },
  }));
  await useFourThreePicture(dev.p);
  await dev.go('/v51/lovee?n=tester_b');
  await checkCardFrame(dev.p, '#loveePage .lvBody .pile .vPic');
  await dev.p.locator('.lvTabs button').nth(1).click();
  await checkCardFrame(dev.p, '#loveePage .lvBody .mCard .vPic');
});

test('#3213 29-4 · 29-6 사람 화면은 순간과 트리 그림을 16:9로 자른다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => {
    await browser.close();
    await server.close();
  });
  const dev = await device(browser, server.origin, { width: 1366 });
  await mockLists(dev.ctx, listData({ trees: 12 }));
  await useFourThreePicture(dev.p);
  await dev.go('/v51/p/karina');
  await checkCardFrame(dev.p, '#pnMoments .mCard .vPic');
  await checkCardFrame(dev.p, '#pnTrees .pile .vPic');
  const card = dev.p.locator('#pnMoments .pnCard').first();
  for (const [width, height, expected] of [[390, 844, 152], [844, 390, 152], [768, 1024, 150]]) {
    await dev.p.setViewportSize({ width, height });
    assert.equal(await card.evaluate((e) => e.getBoundingClientRect().width), expected, `${width} × ${height}`);
  }
});

test('#3213 28 · 29 러비 한 사람과 사람 화면: 카드 · 차례 · 넘기는 단추가 디자인과 같고 320~1366 에서 넘치지 않으며, 빠진 사람이 없으면 수를 적지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const data = listData({ trees: 12 }), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await mockLists(dev.ctx, data);
  data[9].moments.push({ ...data[4].moments[4], id: 'mo-9-same', at: '2026-12-01T00:00:00.000Z', note: '카리나 다시 담은 순간' });      // 같은 영상의 같은 자리를 둘이 담았다
  let falls = 0; await dev.ctx.route(/\/api\/v5\/people\?/, (r) => r.fulfill({ json: { person: 'karina', on: false, fallsToday: falls, collectors: [] } }));
  const ready = () => p.waitForFunction(() => document.querySelectorAll('#pnRail .pnCard').length > 1 && document.getElementById('pnCollect').hasAttribute('aria-pressed'), null, { timeout: 20000 });
  for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width: w, height: h }); await dev.go('/v51/p/karina'); await ready();
    const got = await p.evaluate(() => { const b = (id) => document.getElementById(id).getBoundingClientRect(), e = document.getElementById('personPage'); return { over: e.scrollWidth - e.clientWidth, gap: b('pnCollect').left - b('pnName').right, stage: [b('pnStage').left, innerWidth - b('pnStage').right], falls: document.getElementById('pnFalls').textContent, bars: document.querySelectorAll('#pnRail .mBar').length, cards: document.querySelectorAll('#pnRail .pnCard').length, pile: document.querySelectorAll('#pnTrees .vCard.pile').length }; });
    assert.ok(got.over <= 0, w + ': 넘침 ' + got.over); assert.ok(got.gap >= 0 && got.gap < 14, w + ': 모으기는 이름 바로 옆 ' + got.gap); assert.equal(got.falls, '', w + ': 0 명이면 적지 않는다');
    assert.equal(await p.evaluate(() => document.getElementById('pnStage').getBoundingClientRect().top), w <= 760 ? 108 : 126, w + ': 영상의 자리가 디자인과 같다'); assert.equal(await p.locator('#pnPlay button').last().getAttribute('id'), 'pnFall', w + ': 빠졌어는 단추 줄의 끝'); assert.equal(await p.locator('#personPage [data-to41]').count(), 0);
    if (w <= 760) assert.deepEqual(got.stage, [0, 0], w + ': 영상이 화면 폭을 채운다'); assert.equal(got.bars, got.cards); assert.ok(got.pile > 0);
    const hits = await p.evaluate(auditHitOwners, { within: '#personPage' }); assert.deepEqual(hits.small, [], w + ': 누름 칸 44');
  }
  assert.deepEqual(await p.locator('#pnSort button').allTextContents(), ['최신', '많이 담긴']);
  const at = Object.fromEntries(data.flatMap((x) => x.moments.map((m) => [m.id, m.at]))), keys = () => p.locator('#pnRail .pnCard').evaluateAll((l) => l.map((e) => e.dataset.k)), was = await keys();
  assert.deepEqual(was, was.slice().sort((a, b) => (at[a] < at[b] ? 1 : -1)), '처음은 최신');
  await p.locator('#pnTrees .railGo.next').click(); await p.waitForFunction(() => document.querySelector('#pnTrees .rail').scrollLeft > 100 && !document.querySelector('#pnTrees .railGo.prev').hidden, null, { timeout: 5000 });
  await p.locator('#pnSort button').nth(1).click(); assert.equal(await p.locator('#pnSort button').nth(1).getAttribute('aria-pressed'), 'true'); assert.ok(['mo-4-4', 'mo-9-same'].includes((await keys())[0]), '둘이 담은 자리가 맨 앞');
  falls = 2; await p.locator('#pnFall').click(); await p.waitForFunction(() => document.getElementById('pnFalls').textContent === '오늘 빠진 사람 2', null, { timeout: 8000 });
  assert.deepEqual(dev.errors, []);
});

test('#3213 사람 화면: 모으는 러비의 수는 러비 목록이 준 것만 적고 누르면 그 러비로 가며, 단추는 테두리가 있고, 머리줄은 들어온 칸이 남는다(390 · 1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await mockLists(dev.ctx, listData({ trees: 12 })); let broken = false;
    await dev.ctx.route(/\/api\/v5\/people\?/, (r) => r.fulfill({ json: { person: 'karina', on: false, fallsToday: 0, collectors: [{ handle: 'lovee_06' }, { handle: 'not_listed' }] } }));
    await dev.ctx.route(/\/api\/v5\/lovees/, (r) => broken ? r.fulfill({ status: 503, json: { error: { code: 'test_failure' } } }) : r.fulfill({ json: { lovees: [{ handle: 'lovee_06', displayName: '', followers: 4, trees: 3 }] } }));
    const cards = () => p.locator('#pnLovees .pnLovee > span').evaluateAll((l) => l.map((e) => [...e.children].map((x) => x.textContent))), ready = () => p.locator('#pnLovees .pnLovee').nth(1).waitFor({ timeout: 20000 }), lit = () => p.evaluate(() => [...document.querySelectorAll('#menu .now')].map((b) => b.dataset.do));
    await dev.go('/v51/p/karina'); await ready(); await p.waitForFunction(() => document.querySelector('#pnLovees small'), null, { timeout: 8000 });
    assert.deepEqual(await cards(), [['lovee_06', '팔로워 4 · 트리 3'], ['not_listed']], width + ': 목록에 없는 러비의 수는 지어내지 않는다'); assert.deepEqual(await lit(), [], width + ': 주소로 바로 열면 켜진 칸이 없다');
    const look = await p.evaluate(() => ['#pnSound', '#pnTree', '#pnFall', '.pnSave', '#pnBack'].map((q) => { const c = getComputedStyle(document.querySelector(q)), probe = document.createElement('i'); probe.style.cssText = 'position:absolute;background:var(--surface);border:1px solid var(--line)'; document.getElementById('personPage').append(probe); const w = getComputedStyle(probe), same = c.backgroundColor === w.backgroundColor && c.borderTopColor === w.borderTopColor && c.borderTopWidth === '1px'; probe.remove(); return same; })); assert.deepEqual(look, [true, true, true, true, true], width + ': 테두리가 있는 밝은 단추');
    const hits = await p.evaluate(auditHitOwners, { within: '#personPage' }); assert.deepEqual([hits.small, hits.overflowX], [[], 0], width + ': 누름 칸과 넘침');
    await p.locator('#pnLovees .pnLovee').first().click(); await p.waitForFunction(() => location.pathname === '/v51/lovee' && location.search === '?n=lovee_06', null, { timeout: 8000 }); assert.deepEqual(await lit(), [], width + ': 러비 한 사람도 같다');
    for (const [from, key] of [['/lovees', 'lovees'], ['/trees', 'trees'], ['/', 'top']]) { await dev.go('/v51' + from); await p.waitForFunction((key) => document.querySelector('#menu .now')?.dataset.do === key, key, { timeout: 8000 }); await p.evaluate(() => LT.go('/p/karina')); await ready(); assert.deepEqual(await lit(), [key], width + ': 들어온 칸 ' + from); }
    broken = true; await dev.go('/v51/p/karina'); await ready(); await p.waitForTimeout(300); assert.deepEqual(await cards(), [['lovee_06'], ['not_listed']], width + ': 못 읽으면 이름만'); assert.deepEqual(dev.errors.filter((e) => !/503/.test(e)), []); await dev.ctx.close();
  }
});

test('#3213 손님의 사람 화면: 로그인 창 없이 열리고, 담기 · 모으기 · 빠졌어를 누를 때만 로그인 창이 뜬다. 다른 잠긴 화면은 그대로다(390 · 1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }), { p } = g, wrote = []; await mockLists(g.ctx, listData({ trees: 12 }));
    p.on('request', (r) => { if (r.method() !== 'GET' && new URL(r.url()).pathname.startsWith('/api/')) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
    await g.go('/v51/p/karina'); await p.waitForFunction(() => document.querySelectorAll('#pnRail .pnCard').length > 0, null, { timeout: 20000 });
    assert.deepEqual(await p.evaluate(() => [location.pathname, document.getElementById('join').open, document.getElementById('door').hidden, document.getElementById('personPage').hidden, Store.nick]), ['/v51/p/karina', false, true, false, '']);
    const empty = await p.evaluate(() => [...document.querySelectorAll('#personPage .lane')].filter((s) => !s.hidden && !s.querySelector('.rail').children.length).map((s) => s.id)); assert.deepEqual(empty, [], width + ': 빈 줄은 숨는다');
    const hits = await p.evaluate(auditHitOwners, { within: '#personPage' }); assert.deepEqual([hits.small, hits.overflowX], [[], 0], width + ': 누름 칸과 넘침');
    for (const q of ['#pnKeep', '#pnCollect', '#pnFall', '#pnRail .pnSave']) {
      await p.locator(q).first().click(); await p.locator('#join[open]').waitFor({ timeout: 8000 });
      assert.equal(await p.locator('#composer').isVisible(), false, q); await p.keyboard.press('Escape'); await p.locator('#join[open]').waitFor({ state: 'detached', timeout: 5000 });
    }
    assert.deepEqual(wrote.filter((x) => /people|collects|falls|crush/.test(x)), [], width + ': 로그인하기 전에는 아무것도 남기지 않는다');
    await Promise.all([p.waitForRequest((r) => r.url().includes('/api/public/shares/'), { timeout: 15000 }), p.locator('#pnTree').click()]);      // 트리 열기는 손님도 된다(공유 링크와 같은 길)
    for (const path of ['/v51/lovee?n=tester_b', '/v51/moments', '/v51/trees']) { await g.go(path); await p.locator('#join[open]').waitFor({ timeout: 20000 }); assert.equal(await p.evaluate(() => document.getElementById('door').hidden), false, path + ': 지금처럼 잠긴다'); }
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
});

test('#3213 릴 댓글의 얼굴과 지난 시간: 시간은 서버가 준 때로만 적고, 때가 없으면 적지 않으며, 답글 · 신고 단추는 그대로다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await mockLists(dev.ctx, listData({ trees: 8 }));
  const say = (id, body, h, more = {}) => ({ id, body, authorHandle: 'lovee_06', authorLabel: 'lovee_06', ...(h ? { createdAt: new Date(Date.now() - h * 3600e3 - 60000).toISOString() } : {}), ...more });
  await dev.ctx.route(/\/moments\/[^/]+\/comments/, (r) => r.fulfill({ json: { comments: [say('c1', '첫 댓글', 50), say('c2', '답글', 2, { parentId: 'c1' }), say('c3', '때를 모르는 댓글', 0)] } }));
  await dev.go('/v51/reel'); await p.waitForFunction(() => !!Reel.now, null, { timeout: 15000 }); await p.locator('#rl_talk').click(); await p.locator('#rlPanel .talkBody').nth(2).waitFor({ timeout: 8000 });
  const rows = await p.locator('#rlPanel .talks li').evaluateAll((l) => l.map((e) => [e.querySelector('p').textContent, e.querySelector('.talkAgo')?.textContent || '', e.querySelectorAll('.dotFace').length, e.querySelectorAll('.sfDots').length, !!e.querySelector('.talkReplyOpen')]));
  assert.deepEqual(rows, [['첫 댓글', '2일 전', 1, 1, true], ['답글', '2시간 전', 1, 1, false], ['때를 모르는 댓글', '', 1, 1, true]]);
  assert.deepEqual((await p.evaluate(auditHitOwners, { within: '#rlPanel' })).small, []); assert.deepEqual(dev.errors, []);
});
