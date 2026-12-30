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

// 칩 한 줄(11판): 누르면 그 칩만 켜지고 목록이 바뀐다
const chip = async (p, k, bar = '#mmChips') => { await p.locator(bar + ' [data-k="' + k + '"]').click({ timeout: 20000 }); await p.waitForFunction(([k, bar]) => document.querySelector(bar + ' [aria-pressed=true]')?.dataset.k === k, [k, bar]); };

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
  await dev.go('/v51/moments'); await chip(p, 'new');      // 러브트리 추천 순간과 함께 나오므로 이 시험의 순간만 센다
  await p.waitForFunction(() => [...document.querySelectorAll('#mmGrid .mmCell .mCard strong')].filter((e) => e.textContent.startsWith('note ')).length === 2, null, { timeout: 20000 });
  assert.deepEqual((await p.locator('#mmGrid .mmCell .mCard strong').allTextContents()).filter((x) => x.startsWith('note ')).sort(), ['note tall-moment-01', 'note wide-moment-01']);
  assert.ok(asked.length > 0 && asked.every(([at, o]) => at === 'v51' && o === 'all'), '5.1 은 방향을 모두 달라고 한다 ' + JSON.stringify(asked));
  const tall = () => p.evaluate(async () => (await account.browse()).trees.flatMap((x) => x.moments.map((m) => [m.momentKey, m.vertical, 'at' in m])).sort());
  assert.deepEqual(await tall(), [['tall-moment-01', true, true], ['wide-moment-01', false, true]], '세로와 가로를 가른다');
  // 가로 순간을 누르면 릴이 그 순간부터 가로 모양으로 튼다
  await p.locator('#mmGrid .mmCell .mCard', { hasText: 'wide' }).click();
  await p.waitForFunction(() => location.pathname === '/v51/reel' && document.getElementById('rlLine').textContent === 'note wide-moment-01' && !document.getElementById('rlCard').classList.contains('tall'), null, { timeout: 15000 });
  // 5: 방향을 적지 않고, 세로만 받는다
  asked.length = 0; await dev.go('/v5/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  assert.deepEqual(await tall(), [['tall-moment-01', true, false]], '5 가 받는 순간은 전과 같다');
  assert.ok(asked.length > 0 && asked.every(([at, o]) => at === 'v5' && o === null), '5 는 방향을 적지 않는다 ' + JSON.stringify(asked));
  assert.deepEqual(dev.errors, []);
});

test('#3376 순간의 칩: [새로 올라온]은 담은 때를 아는 것만 새 차례로, [팔로우]는 팔로우한 러비의 것만, 전의 차례 · 기간 · 누구 단추는 화면에 없다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const data = listData({ trees: 8 }), DAY = 86400000;
  data.forEach((x, i) => x.moments.forEach((m, j) => { m.at = new Date(Date.now() - (i * 2 * DAY + j * 60000 + 60000)).toISOString(); }));      // 트리마다 이틀씩 묵는다
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await mockLists(dev.ctx, data);
  await dev.ctx.route('**/api/community/me/follows*', (r) => r.request().method() === 'GET' ? r.fulfill({ json: { items: [{ handle: 'lovee_06' }] } }) : r.fallback());
  await dev.go('/v51/moments'); await p.locator('#mmGrid .mmCell .mCard').nth(3).waitFor({ timeout: 20000 });
  const all = data.flatMap((x) => x.moments.map((m) => ({ ...m, who: x.who, key: x.key + ' ' + m.id }))), by = new Map(all.map((m) => [m.key, m]));
  // 자료에 없는 것은 러브트리 추천 순간이다
  const shown = async () => (await p.locator('#mmGrid .mmCell .mCard').evaluateAll((l) => l.map((b) => b.dataset.k))).map((k) => by.get(k));
  assert.deepEqual(await p.evaluate(() => [document.querySelectorAll('#moments :is(.siftSort,.siftDrop,.siftSay,input)').length, document.querySelectorAll('#mmGrid .rkN').length]), [0, 0], '차례 · 기간 · 누구 · 번호는 없다');
  // 새로 올라온: 새것이 앞이고, 같은 트리가 이어지는 열다섯 칸에 셋을 넘지 않는다
  await chip(p, 'new'); const fresh = await shown(), mine = fresh.filter(Boolean); assert.ok(mine.length > 8, '모은 것 ' + mine.length); assert.equal(mine[0].who, data[0].who, '가장 새것이 앞');
  for (let i = 0; i + 15 <= Math.min(fresh.length, 24); i += 1) { const n = {}; for (const m of fresh.slice(i, i + 15)) if (m) { const k = m.key.split(' ')[0]; n[k] = (n[k] || 0) + 1; } assert.ok(Object.values(n).every((x) => x <= 3), i + '번째부터 한 트리가 셋을 넘는다 ' + JSON.stringify(n)); }
  // 팔로우: 팔로우한 러비의 것만
  await chip(p, 'follow'); const got = await shown(); assert.equal(got.length, 5); assert.ok(got.every((m) => m?.who === 'lovee_06'));
  await chip(p, ''); assert.ok((await shown()).length > 5, '[전체]로 돌아온다');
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
    await dev.go('/v51/moments'); await p.locator('#mmGrid .mmCell .mCard').nth(3).waitFor({ timeout: 20000 }); assert.deepEqual(await over('moments'), [0, 0], w + ' 순간');
    assert.equal(await p.locator('#mmGrid').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length), cols, w + ': 순간 한 줄에 놓는 수');
    await dev.go('/v51/trees'); await p.locator('#trBody div.cover').nth(3).waitFor({ timeout: 20000 }); assert.deepEqual(await over('treesPage'), [0, 0], w + ' 트리'); await chip(p, 'new', '#trTools');
    const first = p.locator('#trBody div.cover', { hasText: '무대 모음 1' }).first();
    assert.deepEqual([await first.locator('.by > span').textContent(), await first.locator('.by > .avatar').getAttribute('aria-hidden'), await first.locator('.star').count(), await first.locator('.coverInfo small').textContent()], ['tester_b의 트리', 'true', 1, '공감 79'], w + ': 표지 카드');
    const more = p.locator('#trBody .brMore'), was = await p.locator('#trBody div.cover').count();
    assert.equal(was % cols, 0, w + ': 첫 쪽은 줄이 꽉 찬다'); assert.ok(was < 20); await more.click(); assert.ok(await p.locator('#trBody div.cover').count() > was, w + ': 더 보기');
    await dev.go('/v51/lovees'); await p.locator('#lvBody .lvStrip').nth(3).waitFor({ timeout: 20000 }); assert.deepEqual(await over('loveesPage'), [0, 0], w + ' 러비');
    assert.deepEqual(await p.locator('#lvSort button').allTextContents(), ['인기', '새로', '팔로우 중']);
    const sift = await p.evaluate(() => {
      const btn = document.querySelector('#lvSort [data-k="new"]'), say = document.querySelector('#loveesPage .siftSay'), low = document.querySelector('#loveesPage .siftLow'), one = document.querySelector('#lvBody .lvOne');
      const alpha = (c) => { const m = /\/\s*([\d.]+)\)/.exec(c); return m ? Number(m[1]) : 1; };
      const cards = [...document.querySelectorAll('#lvBody .lvOne')];
      return { color: alpha(getComputedStyle(btn).color), sayColor: alpha(getComputedStyle(say).color), sayW: Math.round(say.getBoundingClientRect().width), siftW: Math.round(say.parentElement.getBoundingClientRect().width), low: low ? low.hidden : null, drops: document.querySelectorAll('#loveesPage .siftDrop').length, cols: one ? getComputedStyle(one).gridTemplateColumns.split(' ').length : 0, dots: one ? !!one.querySelector(':scope > .lvDots') : false, badCols: cards.filter((c) => getComputedStyle(c).gridTemplateColumns.split(' ').length !== (c.querySelector(':scope > .lvDots') ? 3 : 2)).length };
    });
    assert.equal(sift.color, 0.45, w + ': 안 고른 차례 색 45% (11판)');
    assert.equal(sift.sayColor, 0.62, w + ': 기준 한 줄 색 62% (11판)');
    assert.ok(Math.abs(sift.sayW - sift.siftW) <= 1, w + ': 기준 한 줄 너비가 거르는 줄과 같다 ' + JSON.stringify(sift));
    assert.deepEqual([sift.low, sift.drops], [true, 0], w + ': 러비 목록에는 나라로 거르는 줄이 없다(11판)');
    assert.equal(sift.cols, sift.dots ? 3 : 2, w + ': 러비 카드 칸 수(점 있음 3, 없음 2)'); assert.equal(sift.badCols, 0, w + ': 모든 러비 카드 칸 수가 점 유무와 맞다');
    assert.equal(await p.locator('#lvBody .avatar').count(), 0, w + ': 카드에 얼굴이 없다'); assert.equal(await p.locator('#lvFollowing .lfDot').count(), 1);
    await p.locator('#lvSort [data-k="mine"]').click(); await p.waitForFunction(() => document.querySelectorAll('#lvBody .lvOne').length === 1 && document.getElementById('lvFollowing').hidden, null, { timeout: 5000 });
    assert.equal(await p.locator('#loveesPage .siftSay').textContent(), '내가 팔로우한 러비. 러비는 러브트리를 쓰는 사람이에요');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3213 30 순위의 모든 기간 · 이번 주 · 오늘 1 · 2 · 3 은 서버가 센 차례이고, 순간의 [지금 뜨는 순간]도 그 차례이며, 순위를 못 읽으면 그 줄을 만들지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 둘러보기가 받아 오지 못하는 순간(한 사람의 둘째 트리)이 1위이고, 2위와 같은 영상과 같은 수의 순간이 섞여 있다
  const data = listData({ trees: 12 }), far = data[4]; data.forEach((x) => { x.moments.forEach((m, j) => { m.hearts = j ? 0 : m.hearts; }); });
  Object.assign(far.moments[4], { hearts: 100 }); Object.assign(data[7].moments[2], { hearts: 90 });
  Object.assign(data[8].moments[2], { hearts: 90, videoId: data[7].moments[2].videoId }); Object.assign(data[9].moments[3], { hearts: 80 }); Object.assign(data[10].moments[3], { hearts: 80 });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, state = await mockLists(dev.ctx, data);
  const pics = (sel) => p.locator(sel).evaluateAll((l) => l.slice(0, 3).map((e) => /vi(?:_webp)?\/([^/]+)/.exec(e.querySelector('img').src)?.[1]));
  for (const k of ['all', 'week', 'today']) {
    await dev.go('/v51/rank'); await p.locator('.rkSpan [data-f="s ' + k + '"]').click();
    await p.waitForFunction((k) => document.querySelector('.rkSpan [data-f="s ' + k + '"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.rkTopOne').length === 3, k, { timeout: 20000 });
    const want = await pics('.rkTopOne');
    assert.equal(want[0], far.moments[4].videoId); assert.equal(new Set(want).size, 3);
    assert.ok(state.calls.some((c) => c.includes('kind=moments&span=' + k)));
  }
  // 지금 뜨는 순간: 순위의 차례 그대로다. 둘러보기가 받아 온 트리에 있는 순간만 나온다
  const hot = p.locator('#mmGrid .row9h', { hasText: '지금 뜨는 순간' }); await dev.go('/v51/moments'); await hot.waitFor({ timeout: 20000 });
  const week = new Map(data.flatMap((x) => x.moments.map((m) => [m.videoId, Math.floor(m.hearts / 2)])));
  const row = (await hot.locator('.vPic img').evaluateAll((l) => l.map((i) => /vi(?:_webp)?\/([^/]+)/.exec(i.src)?.[1]))).map((v) => week.get(v)); assert.ok(row.length > 4 && row.every((n) => n > 0), '줄에 ' + row); assert.deepEqual(row, row.slice().sort((a, b) => b - a), '이번 주에 많이 받은 차례'); assert.equal(await p.locator('#mmGrid .rkN').count(), 0, '번호는 붙이지 않는다');
  await dev.ctx.route('**/api/community/ranks*', (r) => r.fulfill({ status: 500, json: { error: { code: 'test_failure' } } }));
  await dev.go('/v51/moments'); await p.locator('#mmGrid .mCard').nth(3).waitFor({ timeout: 20000 });
  await p.waitForTimeout(400); assert.equal(await hot.count(), 0, '못 읽은 순위를 지어내지 않는다');
  assert.deepEqual(dev.errors, []);
});

// ---------- #3213 25 · 29: 릴과 사람 화면 ----------
test('#3213 25 릴: 어떤 판도 재생기를 덮지 않고, 재생기는 200×200 이상이며 위에 아무것도 없다(320 · 360 · 390 · 768 · 844 · 1024 · 1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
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
    // #3376 첫 자리는 친구들 것이고 회원의 것은 3번째부터다
    await p.locator('#mmGrid [data-k$=" mo-4-4"]').click(); await p.locator('#rlSlot iframe').waitFor({ timeout: 15000 });
    assert.equal(await p.evaluate(() => Reel.now.m.momentKey), 'mo-4-4', w + ': 순위에서만 온 순간도 릴에서 이어 본다');
    assert.ok(await p.evaluate(() => Reel.list.length) > 10);
    // 이름이 바뀌는 단추(소리 끄기 · 켜기)는 눌림 상태를 말하지 않는다
    assert.equal(await p.locator('#rl_sound').getAttribute('aria-pressed'), null);
    const stages = [];
    for (const step of [0, 1]) {
      if (step) { await p.waitForTimeout(450); const was = await p.evaluate(() => document.getElementById('rlCard').classList.contains('tall')); for (let i = 0; i < 6 && await p.evaluate((was) => document.getElementById('rlCard').classList.contains('tall') === was, was); i++) { await p.evaluate(() => document.getElementById('rlDown').click()); await p.waitForTimeout(450); } }
      const tag = w + '×' + h + (await p.evaluate(() => document.getElementById('rlCard').classList.contains('tall')) ? ' 세로' : ' 가로'), slot = await box('#rlSlot'); stages.push(await box('#rlStage'));
      assert.ok(slot.w >= 199.5 && slot.h >= 199.5, tag + ': 재생기 ' + JSON.stringify(slot)); assert.deepEqual(await bare(), [], tag + ': 재생기 위에 아무것도 없다');
      const hits = await p.evaluate(auditHitOwners, { within: '#reel', skip: '#rlNote *,.rlHas,#rlTreeGo' }); assert.deepEqual([hits.small, hits.misses, hits.overlaps], [[], [], []], tag + ': 누름 칸');
      if (w === 1366) { await p.locator('#rlGrid').hover(); assert.deepEqual((await p.evaluate(auditHitOwners, { within: '#rlTop' })).misses, [], tag + ': 마우스를 올려도 누름 칸이 그대로다'); await p.mouse.move(0, 0); }
      for (const [b, name] of [['rl_talk', '댓글'], ['rl_add', '담기'], ['rlWho', '이름'], ['rlRange', '범위'], ['rlInfo', '정보']]) {
        await p.evaluate((b) => document.getElementById(b).click(), b); await p.waitForFunction(() => !document.getElementById('rlPanel').hidden);
        const s = await box('#rlSlot'), n = await box('#rlPanel');
        assert.ok(s.w >= 199.5 && s.h >= 199.5, tag + ' ' + name + ': 재생기 ' + JSON.stringify(s));
        assert.ok(n.y >= s.b - 1 || n.x >= s.r - 1, tag + ' ' + name + ': 판이 재생기를 덮지 않는다 ' + JSON.stringify([s, n])); assert.deepEqual(await bare(), [], tag + ' ' + name + ': 재생기 위');
        assert.ok(n.h >= 180 && n.b <= h + 1, tag + ' ' + name + ': 판 ' + JSON.stringify(n));
        if (w === 390) { const g = await box('#rlStage'); assert.ok(s.y < 1 && Math.abs(g.b - h * .42) < 1, tag + ' ' + name + ': 재생기가 화면 맨 위, 판은 디자인의 높이 ' + JSON.stringify([s, g])); }
        await p.evaluate(() => document.querySelector('#rlPanel header .plain').click());
      }
    }
    // 11판: 휴대폰은 영상 칸이 늘 같고, 넓은 화면은 영상이 제 크기로 선다(가로 16:9 · 세로 9:16)
    if (w <= 390) assert.deepEqual(stages[0], stages[1], w + ': 가로와 세로의 영상 칸이 같다');
  }
  // 남의 트리도 공유 창에서 연다. 여는 것만으로는 링크를 만들지 않는다
  const made = []; p.on('request', (r) => { if (r.method() !== 'GET' && /shares|visibility/.test(r.url())) made.push(r.url()); });
  // #3376 친구 트리의 순간에서 [공유]는 창 없이 링크를 복사한다. 넘기다 어느 순간에 섰는지에 기대지 않고 회원의 순간을 다시 연다
  await dev.go('/v51/moments'); await p.locator('#mmGrid [data-k$=" mo-4-4"]').click(); await p.locator('#rlSlot iframe').waitFor({ timeout: 15000 });
  assert.equal(await p.evaluate(() => Reel.now.t.shelf || false), false);
  await p.locator('#rl_share').click(); await p.waitForFunction(() => document.getElementById('share').open, null, { timeout: 8000 });
  assert.equal(await p.locator('#shareName').textContent(), await p.evaluate(() => Reel.now.t.name)); assert.deepEqual(made, []);
  assert.equal(await p.evaluate(() => Reel.film.playing()), false, '공유 창이 떠 있는 동안 쉰다');
  assert.deepEqual(dev.errors, []);
});

// #3376 사람 화면의 카드와 같이 나온 사람을 두 폭에서 잰다.
async function checkPersonCards(p, area) {
  for (const [width, height] of [[390, 844], [1366, 900]]) {
    await p.setViewportSize({ width, height });
    const phone = width === 390;
    const card = p.locator(area + ' .vCard').first();
    await card.scrollIntoViewIfNeeded();
    const actual = await card.evaluate(async (item) => {
      const img = item.querySelector('.vPic img');
      await img.decode();
      const box = img.parentElement.getBoundingClientRect();
      const photo = img.getBoundingClientRect();
      const title = getComputedStyle(item.querySelector('strong'));
      const sub = getComputedStyle(item.querySelector('small'));
      return {
        wide: box.width > 0 && Math.abs(box.height - box.width * 9 / 16) < 0.02,
        filled: photo.width === box.width && photo.height === box.height,
        size: [img.naturalWidth, img.naturalHeight],
        text: [title.fontSize, title.fontWeight, sub.fontSize, sub.fontWeight],
      };
    });
    assert.deepEqual(actual, {
      wide: true, filled: true, size: [480, 360],
      text: [phone ? '16px' : '17px', '720', phone ? '14.5px' : '15px', '540'],
    }, `기대값: ${area} ${width}에서 원본은 4:3, 그림 칸은 16:9이고 제목과 설명은 11판 크기`);
  }
}

async function checkPersonRows(p) {
  await p.locator('#pnWith .pnFace img').first().waitFor({ state: 'visible' });
  for (const [width, height] of [[390, 844], [1366, 900]]) {
    await p.setViewportSize({ width, height });
    const phone = width === 390;
    const actual = await p.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect();
      const style = (q) => getComputedStyle(document.querySelector(q));
      const img = box('#pnWith .pnFace img');
      const sort = style('#pnSort [aria-pressed=true]');
      return {
        gap: box('#pnMoments').top - box('#pnHero').bottom,
        photo: [box('#pnWith .pnFace').width, img.width, img.height, style('#pnWith .pnFace img').borderRadius],
        label: [style('#pnWith .pnFace').rowGap, style('#pnWith .pnFace span').fontSize, style('#pnWith .pnFace span').fontWeight],
        corners: [sort.borderRadius, style('#pnRail .pnSave').borderRadius],
        tint: sort.backgroundColor.endsWith('/ 0.09)'),
      };
    });
    assert.deepEqual(actual, {
      gap: phone ? 20 : 26,
      photo: phone ? [88, 72, 72, '50%'] : [104, 84, 84, '50%'],
      label: ['8px', '14.5px', '700'], corners: ['14px', '18px'], tint: true,
    }, `기대값: ${width}에서 같이 나온 사람은 둥근 얼굴, 차례와 담기는 11판의 색과 모서리`);
  }
}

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
  await checkPersonCards(dev.p, '#loveePage .lvBody');
  await dev.p.locator('.lvTabs button').nth(1).click();
  await checkCardFrame(dev.p, '#loveePage .lvBody .mCard .vPic');
  await checkPersonCards(dev.p, '#loveePage .lvBody');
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
  await checkPersonCards(dev.p, '#pnMoments');
  await checkCardFrame(dev.p, '#pnTrees .pile .vPic');
  await checkPersonCards(dev.p, '#pnTrees');
  await checkPersonRows(dev.p);
  const card = dev.p.locator('#pnMoments .pnCard').first();
  for (const [width, height, expected] of [[390, 844, 152], [844, 390, 152], [768, 1024, 150]]) {
    await dev.p.setViewportSize({ width, height });
    assert.equal(await card.evaluate((e) => e.getBoundingClientRect().width), expected, `${width} × ${height}`);
  }
});

test('#3213 28 · 29 러비 한 사람과 사람 화면: 카드 · 차례 · 넘기는 단추가 디자인과 같고 320~1366 에서 넘치지 않으며, 빠진 사람이 있어도 [빠졌어]와 수를 두지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const data = listData({ trees: 12 }), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await mockLists(dev.ctx, data);
  data[9].moments.push({ ...data[4].moments[4], id: 'mo-9-same', at: '2026-12-01T00:00:00.000Z', note: '카리나 다시 담은 순간' });      // 같은 영상의 같은 자리를 둘이 담았다
  await dev.ctx.route(/\/api\/v5\/people\?/, (r) => r.fulfill({ json: { person: 'karina', on: false, fallsToday: 3, collectors: [] } }));
  const ready = () => p.waitForFunction(() => document.querySelectorAll('#pnRail .pnCard').length > 1 && document.getElementById('pnCollect').hasAttribute('aria-pressed'), null, { timeout: 20000 });
  for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width: w, height: h }); await dev.go('/v51/p/karina'); await ready();
    const got = await p.evaluate(() => { const b = (id) => document.getElementById(id).getBoundingClientRect(), e = document.getElementById('personPage'); return { over: e.scrollWidth - e.clientWidth, gap: b('pnCollect').left - b('pnName').right, stage: [b('pnStage').left, innerWidth - b('pnStage').right], falls: !!document.getElementById('pnFalls') || !!document.getElementById('pnFall'), bars: document.querySelectorAll('#pnRail .mBar').length, cards: document.querySelectorAll('#pnRail .pnCard').length, pile: document.querySelectorAll('#pnTrees .vCard.pile').length }; });
    assert.ok(got.over <= 0, w + ': 넘침 ' + got.over); assert.ok(got.gap >= 0 && got.gap < 14, w + ': 모으기는 이름 바로 옆 ' + got.gap); assert.equal(got.falls, false, w + ': 사람 화면에는 [빠졌어]와 오늘 빠진 수가 없다(디자인 물음의 답 46)');
    assert.equal(await p.evaluate(() => document.getElementById('pnStage').getBoundingClientRect().top), w <= 760 ? 108 : 126, w + ': 영상의 자리가 디자인과 같다'); assert.equal(await p.locator('#pnPlay button').last().getAttribute('id'), 'pnTree', w + ': 단추 줄의 끝은 트리 열기'); assert.equal(await p.locator('#personPage [data-to41]').count(), 0);
    if (w <= 760) assert.deepEqual(got.stage, [0, 0], w + ': 영상이 화면 폭을 채운다'); assert.equal(got.bars, got.cards); assert.ok(got.pile > 0);
    const hits = await p.evaluate(auditHitOwners, { within: '#personPage' }); assert.deepEqual(hits.small, [], w + ': 누름 칸 44');
  }
  assert.deepEqual(await p.locator('#pnSort button').allTextContents(), ['최신', '많이 담긴']);
  const at = Object.fromEntries(data.flatMap((x) => x.moments.map((m) => [m.id, m.at]))), keys = () => p.locator('#pnRail .pnCard').evaluateAll((l) => l.map((e) => e.dataset.k)), was = (await keys()).filter((k) => at[k]);      // 추천 트리의 순간은 날짜가 없어 뒤에 선다
  assert.deepEqual((await keys()).slice(0, was.length), was, '회원의 것이 먼저');
  assert.deepEqual(was, was.slice().sort((a, b) => (at[a] < at[b] ? 1 : -1)), '처음은 최신');
  await p.locator('#pnTrees .railGo.next').click(); await p.waitForFunction(() => document.querySelector('#pnTrees .rail').scrollLeft > 100 && !document.querySelector('#pnTrees .railGo.prev').hidden, null, { timeout: 5000 });
  await p.locator('#pnSort button').nth(1).click(); assert.equal(await p.locator('#pnSort button').nth(1).getAttribute('aria-pressed'), 'true'); assert.ok(['mo-4-4', 'mo-9-same'].includes((await keys())[0]), '둘이 담은 자리가 맨 앞');  assert.deepEqual(dev.errors, []);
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
    const look = await p.evaluate(() => ['#pnSound', '#pnTree', '.pnSave', '#pnBack'].map((q) => { const c = getComputedStyle(document.querySelector(q)), probe = document.createElement('i'); probe.style.cssText = 'position:absolute;background:var(--surface);border:1px solid var(--line)'; document.getElementById('personPage').append(probe); const w = getComputedStyle(probe), same = c.backgroundColor === w.backgroundColor && c.borderTopColor === w.borderTopColor && c.borderTopWidth === '1px'; probe.remove(); return same; })); assert.deepEqual(look, [true, true, true, true], width + ': 테두리가 있는 밝은 단추');
    const hits = await p.evaluate(auditHitOwners, { within: '#personPage' }); assert.deepEqual([hits.small, hits.overflowX], [[], 0], width + ': 누름 칸과 넘침');
    await p.locator('#pnLovees .pnLovee').first().click(); await p.waitForFunction(() => location.pathname === '/v51/lovee' && location.search === '?n=lovee_06', null, { timeout: 8000 }); assert.deepEqual(await lit(), [], width + ': 러비 한 사람도 같다');
    for (const [from, key] of [['/moments', 'browse'], ['/trees', 'trees'], ['/', 'top']]) { await dev.go('/v51' + from); await p.waitForFunction((key) => document.querySelector('#menu .now')?.dataset.do === key, key, { timeout: 8000 }); await p.evaluate(() => LT.go('/p/karina')); await ready(); assert.deepEqual(await lit(), [key], width + ': 들어온 칸 ' + from); }
    broken = true; await dev.go('/v51/p/karina'); await ready(); await p.waitForTimeout(300); assert.deepEqual(await cards(), [['lovee_06'], ['not_listed']], width + ': 못 읽으면 이름만'); assert.deepEqual(dev.errors.filter((e) => !/503/.test(e)), []); await dev.ctx.close();
  }
});

test('#3213 손님의 사람 화면: 로그인 창 없이 열리고, 담기 · 모으기를 누를 때만 로그인 창이 뜬다. 다른 잠긴 화면은 그대로다(390 · 1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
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
    for (const q of ['#pnKeep', '#pnCollect', '#pnRail .pnSave']) {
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

test('#3376 27 러비 목록 폭 390 · 768 · 1366: 검색 칸은 390 에서 y≈108, 넓은 화면에서 y≈80 으로 11판 자리다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await mockLists(dev.ctx, listData({ trees: 20 }));
  await dev.ctx.route('**/api/community/me/follows*', (r) => r.request().method() === 'GET' ? r.fulfill({ json: { items: [{ handle: 'lovee_06' }] } }) : r.fallback());
  for (const [width, height, top] of [[390, 844, 108], [768, 1024, 80], [1366, 900, 80]]) {
    await p.setViewportSize({ width, height });
    await dev.go('/v51/lovees');
    await p.waitForFunction(() => document.querySelectorAll('#lvBody .lvStrip').length >= 4, null, { timeout: 20000 }); await p.waitForTimeout(400);
    const box = await p.evaluate(() => {
      const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const form = document.getElementById('lvFind'), input = form.querySelector('input'), sort = document.getElementById('lvSort'), page = document.getElementById('loveesPage');
      return { form: r(form), input: r(input), sort: r(sort), doc: document.documentElement.scrollWidth - innerWidth, page: page.scrollWidth - page.clientWidth };
    });
    assert.ok(Math.abs(box.form[1] - top) <= 2, width + ' 러비 검색 칸 y ' + box.form[1] + ' (11판 ' + top + ') ' + JSON.stringify(box));
    if (width === 390) {
      assert.ok(Math.abs(box.input[1] - 106) <= 2, width + ' 검색 입력 y ' + box.input[1]);
      assert.ok(box.sort[1] < box.form[1] && box.sort[1] + box.sort[3] <= box.form[1], width + ' 차례 줄과 검색 칸이 다른 줄 ' + JSON.stringify(box));
    }
    assert.deepEqual([box.doc, box.page], [0, 0], width + ' 가로 넘침');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3376 순간 목록 한 줄 알림: 11판 문구 그대로라 768에서 두 줄로 서고, 아래 안내 줄이 밀린다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 768 }), { p } = dev;
  await dev.go('/v51/moments');
  const words = p.locator('#moments .nudge9 p'); await words.waitFor({ timeout: 20000 });
  assert.equal(await words.textContent(), '좋아하는 유튜브 채널 주소 하나만 붙여 봐. 영상이 통째로 오고, 새 영상도 저절로 올라와');
  const got = await p.evaluate(() => { const p = document.querySelector('#moments .nudge9 p'), row = document.querySelector('#moments .nudge9'), tip = document.querySelector('#moments .chipTip'); return { h: Math.round(p.getBoundingClientRect().height), rowH: Math.round(row.getBoundingClientRect().height), below: tip ? tip.getBoundingClientRect().top >= row.getBoundingClientRect().bottom - 1 : null }; });
  assert.ok(got.h >= 40 && got.h <= 52, '768에서 두 줄(11판 46) ' + JSON.stringify(got));
  assert.equal(got.below, true, '안내 줄이 알림 아래에 선다 ' + JSON.stringify(got));
  assert.deepEqual(dev.errors, []);
});
