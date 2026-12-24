// #3213 5.1 둘러보기: 확정 디자인 v7.12 의 순간 · 트리 · 러비 목록. 가로로 담은 순간도 나오고, 기간 · 차례 · 누구가 제대로 거른다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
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
    assert.deepEqual([await first.locator('.by').textContent(), await first.locator('.star').count(), await first.locator('.coverInfo').textContent()], ['tester_b의 트리', 1, '공감 79'], w + ': 표지 카드');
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
