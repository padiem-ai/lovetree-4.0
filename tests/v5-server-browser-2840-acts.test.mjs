// #3213 19-5 · 05-1: 내 메뉴의 [마음 누른 순간] · [내가 쓴 댓글], 종의 [팔로우]에 적는 심은 때, 끈 종류를 뺀 종의 숫자. /v5/ 의 종은 전과 같다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
async function start(t) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const go = async (dev, path = '/v51/') => { await dev.go(path); await until(dev.p, () => typeof Store === 'object' && document.documentElement.classList.contains('up')); };
const em = (p, k) => p.locator('#mine [data-to=' + k + '] em').textContent();
const share = (c) => 'share' + c.repeat(19);
const api = (p, path) => p.evaluate((u) => fetch(u).then(async (r) => [r.status, r.headers.get('cache-control'), await r.json()]), '/api/community/' + path);

test('#3213 19-5 마음 누른 순간 · 내가 쓴 댓글: 수와 목록이 있고 누르면 그 순간과 그 댓글로 가며, 볼 수 없게 되면 함께 빠지고, 못 읽으면 비워 둔다', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), b = await device(browser, server.origin, { width: 390, as: 'subject-b' }), { p } = a;
  await go(b); const theirs = await saveTree(b, { name: '<b>친구의</b> 트리' }), keys = await b.p.evaluate(() => Store.load().then(() => Store.trees[0].moments.map((m) => m.momentKey))); await server.publish({ subjectId: 'subject-b', treeId: theirs, shareId: share('B') });
  await go(a); await p.evaluate(() => Mine.open()); await until(p, () => document.querySelector('#mine [data-to=said] em').textContent === '0'); assert.equal(await em(p, 'liked'), '0');
  await p.locator('#mine [data-to=liked]').click(); await p.locator('#mine .mnNone', { hasText: '아직 없어요' }).waitFor(); await p.locator('#mine .mnX').click();
  await p.evaluate(async ([s, k]) => { await account.like(s, k[0], true); await account.like(s, k[1], true); await account.comment(s, k[1], '<i>여기</i> 너무 좋아요'); }, [share('B'), keys]);
  await go(a); await p.evaluate(() => Mine.open()); await until(p, () => document.querySelector('#mine [data-to=liked] em').textContent === '2'); assert.equal(await em(p, 'said'), '1');
  // 댓글 → 그 순간의 그 댓글
  await p.locator('#mine [data-to=said]').click(); const row = p.locator('#mine .mnRow'); await row.waitFor();
  assert.deepEqual([await p.locator('#mine h2').textContent(), await row.locator('b').textContent(), await row.locator('small').textContent(), await row.locator('i').count()], ['내가 쓴 댓글', '<i>여기</i> 너무 좋아요', '<b>친구의</b> 트리', 0], '쓴 글은 글로만');
  await row.click(); await until(p, ([s, k]) => !!TreePage.tree && TreePage.tree.key === s && TreePage.now?.momentKey === k && !document.getElementById('mine').open, [share('B'), keys[1]]);
  await until(p, () => /여기/.test(document.querySelector('#sidePanel .talks .talkFocus')?.textContent || '')); await p.keyboard.press('Escape');
  // 마음 → 그 순간
  await go(a); await p.evaluate(() => Mine.open('liked')); await row.first().waitFor(); assert.equal(await row.count(), 2); await row.last().click(); await until(p, (k) => !!TreePage.tree && TreePage.now?.momentKey === k, keys[0]);
  // 좁은 화면과 넓은 화면, 긴 말
  for (const lang of ['ko', 'es']) for (const [width, height] of [[360, 640], [1366, 768]]) { await p.setViewportSize({ width, height }); await go(a, '/v51/?lang=' + lang); for (const at of ['main', 'liked', 'said']) { await p.evaluate((k) => Mine.open(k), at); if (at !== 'main') await row.first().waitFor(); await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((x) => x.finished))); const hit = await p.evaluate(auditHitOwners, { within: '#mine' }); assert.deepEqual([hit.misses, hit.small, hit.overlaps, await p.evaluate(() => { const d = document.getElementById('mine'); return [document.documentElement.scrollWidth - innerWidth, d.scrollWidth - d.clientWidth]; })], [[], [], [], [0, 0]], lang + ' ' + width + ' ' + at); } }
  await go(a, '/v51/?lang=ko');
  // 나누어 받기와 '이상'
  let page2 = 0; const item = (n) => ({ shareId: share('B'), momentId: keys[0], at: '2026-12-24T00:00:00Z', treeTitle: '트리', videoId: 'dQw4w9WgXcQ', thumbnail: '', title: '순간 ' + n });
  await p.route('**/api/community/me/acts**', (r) => { const u = new URL(r.request().url()); if (u.pathname.endsWith('/acts')) return r.fulfill({ json: { liked: { count: 200, more: true }, said: { count: 3, more: false } } }); if (!u.searchParams.get('cursor')) return r.fulfill({ json: { items: Array.from({ length: 20 }, (_, i) => item(i + 1)), nextCursor: 'next-page' } }); page2 += 1; return page2 === 1 ? r.fulfill({ status: 500, json: {} }) : r.fulfill({ json: { items: [item(21)], nextCursor: null } }); });
  await p.evaluate(() => Mine.open()); await until(p, () => document.querySelector('#mine [data-to=liked] em').textContent === '200 이상'); await p.locator('#mine [data-to=liked]').click(); const more = p.locator('#mine .mnNext'); await more.click(); await until(p, () => /다시 시도/.test(document.getElementById('toast').textContent) && !document.querySelector('#mine .mnNext').disabled); assert.equal(await row.count(), 20, '실패해도 보던 것은 남는다');
  await more.click(); await until(p, () => document.querySelectorAll('#mine .mnRow').length === 21 && !document.querySelector('#mine .mnNext')); assert.equal(await p.evaluate(() => document.activeElement.textContent.includes('순간 21')), true, '이어진 첫 줄로'); await p.unroute('**/api/community/me/acts**');
  // 못 읽으면 0 이 아니라 빈칸, 목록은 다시 시도
  await p.route('**/api/community/me/acts**', (r) => r.fulfill({ status: 500, json: {} })); await p.evaluate(() => { Mine.shut(); Mine.open(); }); await p.waitForTimeout(500); assert.deepEqual([await em(p, 'liked'), await em(p, 'said')], ['', '']);
  await p.locator('#mine [data-to=liked]').click(); await p.locator('#mine .mnNone', { hasText: '목록을 불러오지 못했어요' }).waitFor(); await p.unroute('**/api/community/me/acts**'); await p.locator('#mine .mnNone button').click(); await until(p, () => document.querySelectorAll('#mine .mnRow').length === 2);
  // 서버: 저장되지 않고, 손님은 막히고, 나만 보기로 바뀌면 목록과 수에서 함께 빠진다
  assert.match((await api(p, 'me/acts/liked'))[1], /no-store/); const g = await page(browser, server.origin, { width: 390 }); await go(g); for (const path of ['me/acts', 'me/acts/liked', 'me/acts/said', 'me/planted']) assert.equal((await api(g.p, path))[0], 401, path);
  await b.p.evaluate((k) => account.setTreeVisibility(k, 'private'), theirs); assert.deepEqual((await api(p, 'me/acts'))[2], { liked: { count: 0, more: false }, said: { count: 0, more: false } }); assert.deepEqual((await api(p, 'me/acts/said'))[2].items, []);
  const real = (e) => e.filter((x) => !/50[03]|401|404|Failed to load/.test(x)); assert.deepEqual([real(a.errors), real(b.errors)], [[], []]);
});

test('#3213 05-1 · 20-4 종: 팔로우 칸에 심은 때가 있고, 끈 종류는 숫자에서도 빠지며, 서버를 못 읽으면 보이던 수를 두고, /v5/ 의 숫자는 전과 같다', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), b = await device(browser, server.origin, { width: 390, as: 'subject-b' }), { p } = a;
  await go(a); const key = await saveTree(a), first = await p.evaluate(() => Store.load().then(() => Store.trees[0].moments[0].momentKey)); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') });
  await go(b); const theirs = await saveTree(b, { name: '친구의 새 트리' }); await server.publish({ subjectId: 'subject-b', treeId: theirs, shareId: share('B') });
  await b.p.evaluate(async ([s, m]) => { await account.follow('tester_a', true); await account.like(s, m, true); await account.comment(s, m, '좋아요'); }, [share('A'), first]); await p.evaluate(() => account.follow('tester_b', true));
  const badge = () => p.evaluate(() => { const b = document.getElementById('bellCount'); return b.hidden ? '' : b.textContent; }), off = (...k) => p.evaluate((k) => { localStorage.setItem('lt72.newsOff', JSON.stringify(k)); return News.look(); }, k);
  await go(a); await until(p, () => document.getElementById('bellCount').textContent === '3'); assert.deepEqual((await api(p, 'my-news/unread-count'))[2], { unreadCount: 3 }); assert.deepEqual((await api(p, 'my-news/unread-count?kinds=1'))[2], { unreadCount: 3, kinds: { heart: 1, comment: 1, follow: 1 } });
  await off('like'); assert.equal(await badge(), '2'); await off('like', 'comment'); assert.equal(await badge(), '1'); await off('like', 'comment', 'follow'); assert.equal(await badge(), '', '모두 끄면 숫자가 없다'); await off(); assert.equal(await badge(), '3', '켜면 돌아온다');
  // 설정에서 끄면 바로
  await p.evaluate(() => Mine.open('set')); await p.locator('#mine .mnSw', { hasText: '마음' }).click(); await until(p, () => document.getElementById('bellCount').textContent === '2'); await p.locator('#mine .mnX').click();
  await p.route('**/api/community/my-news/unread-count**', (r) => r.fulfill({ status: 500, json: {} })); await p.evaluate(() => News.look()); assert.equal(await badge(), '2', '못 읽으면 보이던 수'); await p.unroute('**/api/community/my-news/unread-count**');
  // 5 의 종: 끈 것과 상관없이 전체 수이고, 물음도 전과 같다
  const asked = []; p.on('request', (r) => { if (r.url().includes('unread-count')) asked.push(new URL(r.url()).search); });
  await a.go('/v5/'); await until(p, () => document.getElementById('bellCount').textContent === '3'); assert.ok(asked.length && asked.every((x) => x === ''), '/v5/ 는 종류를 묻지 않는다'); await go(a);
  // 팔로우 칸: 러비 이름과 심은 때
  await p.locator('#homeTop #bell').click(); await p.locator('#bellPop .bellTabs button').nth(1).click(); const story = p.locator('#bellPop .story'); await story.waitFor();
  const [when, said] = await p.evaluate(() => fetch('/api/community/me/planted').then((r) => r.json()).then((x) => [LT.ago(Date.parse(x.items[0].plantedAt)), x.items[0]])); assert.deepEqual([await story.locator('small').textContent(), await story.locator('b').textContent(), Object.keys(said).sort()], ['tester_b · ' + when, '‘친구의 새 트리’ 새 트리를 심었어요', ['owner', 'plantedAt', 'shareId', 'thumbnail', 'title', 'vertical', 'videoId']]);
  await story.click(); await until(p, (s) => TreePage.tree?.key === s, share('B'));
  assert.deepEqual([a.errors.filter((x) => !/500|Failed to load/.test(x)), b.errors], [[], []]);
});
