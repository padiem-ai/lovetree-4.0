// #2840 (2 연결) 러브트리 5.1 화면 시험 — 나의 공간.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 나의 공간이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, page, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { openReplies, reach, tapTalk, press51 } from './helpers/v5-server-2840-tree.mjs';
import { mineRow, noShelf, oldHome } from './helpers/v51-mine.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3063 5.1 나의 공간: 390·1366 에서 열리고 콘솔 오류가 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    await dev.go('/v51/space');
    await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('space').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(250);
    const got = await dev.p.evaluate(() => ({ shown: !document.getElementById('space').hidden, home: !document.getElementById('myhome').hidden, plots: !!document.getElementById('plots') }));
    assert.deepEqual(got, { shown: true, home: true, plots: true }, width + ': 5.1 나의 공간이 열렸다');
    assert.deepEqual(dev.errors, [], width + ': 나의 공간 콘솔 오류 0');
    await dev.ctx.close();
  }
});

// ---------- #3063 나의 공간 · 담기 한곳 · 담은 뒤 느낌 · 러비 한 명 ----------
const SKIP = { skip: REQUIRE ? false : skip, timeout: 120000 };
const SIZES = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1366, 900]];
const SHARE_B = 'shareB' + 'b'.repeat(18);
async function begin(t, options = {}) {
  const server = await startV5Server({ root: SITE, ...options });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const up = (p) => p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
// 전의 기록 창(journey.js): 한국어는 성적표로 바뀌었고 다른 말의 화면이 그대로 쓴다. 담은 사람 가운데 n 번째로 바로 연다(all: 전체)
const oldRecord = async (p, n = 0) => { const from = p.locator(n === 'all' ? '#spFun11 [data-k=log]' : '#jnRow .jnFace').nth(n === 'all' ? 0 : n); await from.waitFor(); await from.focus(); await p.evaluate((n) => import('/v51/journey.js').then(async (j) => { await j.ready; j.open(n === 'all' ? '' : Space51.crowd()[n][0]); }), n); };
const quiet = (dev) => dev.ctx.addInitScript(() => localStorage.setItem('lt72.nudged', JSON.stringify({ find: Date.now() })));      // 한 줄 알림은 home11 에서 본다
const spaceOpen = async (dev) => { await dev.go('/v51/space'); await up(dev.p); await dev.p.locator('#spMe').waitFor(); };
// 다른 러비(tester_b)의 공개 트리 하나를 서버에 만든다.
async function seedB(server) {
  const headers = { cookie: 'lt5test=subject-b', 'content-type': 'application/json' }, stamp = '2026-12-18T00:00:00.000Z';
  const ws = await (await fetch(server.origin + '/api/workspace?features=bound-writes', { headers })).json();
  const tree = { id: crypto.randomUUID(), subject: 'B', title: '무대에서 웃던 날', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp,
    moments: [0, 1].map((i) => ({ id: 'bb-moment-' + i, parentId: i ? 'bb-moment-0' : null, title: '순간 ' + i, note: '눈이 마주쳤어 ' + i, emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=' + VIDEO, relation: '', links: [], createdAt: stamp, startSeconds: 10 * i + 1, endSeconds: 10 * i + 5 })) };
  const res = await fetch(server.origin + '/api/workspace', { method: 'PUT', headers, body: JSON.stringify({ state: { version: 1, trees: [tree], prefs: {} }, expectedRevision: ws.revision, clientKey: 'seed-b', expectedSubject: ws.subject }) });
  assert.equal(res.status, 200, await res.text());
  await server.publish({ subjectId: 'subject-b', treeId: tree.id, shareId: SHARE_B });
}
const FEED = [0, 1].map((i) => ({ id: 'bb-moment-' + i, shareId: SHARE_B, treeTitle: '무대에서 웃던 날', owner: { handle: 'tester_b' }, videoId: VIDEO, title: '영상 ' + i, note: '눈이 마주쳤어 ' + i, startSeconds: 10 * i + 1, endSeconds: 10 * i + 5 }));
// 누름 칸 44 · 화면 밖 · 잘린 단추 글 · 가로 넘침
const layout = (p, sel) => p.evaluate((sel) => {
  const root = document.querySelector(sel), bad = [];
  for (const e of root.querySelectorAll('button,a,input,textarea')) {
    if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || getComputedStyle(e).pointerEvents === 'none') continue;      // 글쇠로 왔을 때만 나오는 단추는 누르는 자리가 아니다
    const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), grown = a.content !== 'none' && a.position === 'absolute', name = (e.id || e.className) + ' ' + e.textContent.slice(0, 12);
    const least = e.closest('.mkIn') ? 38.5 : 43.5;      // 속마음 모양 단추는 디자인 11판의 간격(41 · 39)을 그대로 둔다
    if (Math.max(r.width, grown ? parseFloat(a.width) || 0 : 0) < least || Math.max(r.height, grown ? parseFloat(a.height) || 0 : 0) < 43.5) bad.push('작다 ' + name);
    let rolls = false;
    for (let q = e.parentElement; q && q !== root; q = q.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(q).overflowX)) rolls = true;
    if (!rolls && (r.left < -1 || r.right > innerWidth + 1)) bad.push('밖 ' + name);
    // 글자 없는 아이콘 단추는 누름 칸을 ::after 로 넓힌 만큼 scrollWidth 가 커지므로 글 잘림에서 뺀다
    if (e.tagName === 'BUTTON' && !e.matches('.stamped') && e.textContent.trim() && (e.matches('.tile11') ? [...e.querySelectorAll('b,small')].some((x) => x.scrollWidth > x.clientWidth + 2) : e.scrollWidth > e.clientWidth + 2)) bad.push('잘림 ' + name);      // 타일은 그림이 아니라 글이 잘리는지를 본다
  }
  if (root.scrollWidth > root.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1) bad.push('가로 넘침');
  return bad;
}, sel);
async function everySize(p, sel, where) {
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(180);
    assert.deepEqual(await layout(p, sel), [], where + ' ' + width + 'x' + height);
  }
}
const typeLink = async (p) => { await p.locator('#address').fill('https://youtu.be/' + VIDEO); await p.waitForFunction(() => !document.getElementById('whole').disabled, null, { timeout: 15000 }); };
const askOpen = (p) => p.waitForFunction(() => document.getElementById('cut').hidden && !document.getElementById('detail').hidden, null, { timeout: 15000 });
const pressed = (p) => p.locator('#capFeel button[aria-pressed=true]').count();
// 지금 순간들의 메모. 적은 한 줄은 메모로 남고 한마디(note)는 비어 있다(확정 디자인 v7.12)
const memos = (p) => p.evaluate(async () => { await Store.load(); return Store.trees.flatMap((x) => x.moments).map((m) => m.memo || ''); });
// 서버에 실제로 남은 것: 순간의 글과 느낌 표식(shape). 4.1 의 감정 칸은 서버가 빈 값을 '설렘'으로 채우므로 고름의 잣대로 쓰지 않는다.
async function stored(server) {
  const headers = { cookie: 'lt5test=subject-a' };
  const state = (await (await fetch(server.origin + '/api/workspace?features=bound-writes,delta-writes', { headers })).json()).state;
  const rows = [];
  for (const tree of state?.trees || []) {
    const got = await (await fetch(server.origin + '/api/v5/tree-extras?treeId=' + tree.id, { headers })).json();
    for (const m of tree.moments) rows.push({ note: m.note, shape: got.extras?.moments?.[m.id]?.shape ?? null });
  }
  return rows;
}

test('#3063 5.1 손님이 [나의 공간]을 누르면 가입 창, 들어오면 나의 공간이고 첫 화면은 [+ 담기]다', SKIP, async (t) => {
  Down.show = true; t.after(() => { Down.show = false; });      // 화면에서 내린 [⋯] 안의 기능
  const { server, browser } = await begin(t);
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  await p.goto(server.origin + '/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up'));
  await p.locator('#menu [data-do=space]').click();
  assert.deepEqual(await p.evaluate(() => [document.getElementById('join').open, document.getElementById('space').hidden]), [true, true], '가입 창이 나오고 나의 공간은 아직 없다');
  await p.locator('#join [data-who]').first().click(); await up(p); await p.locator('#plots .ltEmpty').waitFor();
  assert.equal(new URL(p.url()).pathname, '/v51/space', '들어온 뒤 나의 공간');
  assert.deepEqual(await p.evaluate(() => [document.querySelector('.spName').textContent, document.getElementById('spaceBar').hidden, document.getElementById('mixGo').hidden, document.getElementById('spGather').hidden, document.querySelector('.ltEmpty button').textContent]), ['tester_a', true, true, true, '+ 담기'], '큰 캐릭터와 [+ 담기] 하나');
  await everySize(p, '#space', '빈 나의 공간');
  await p.locator('#spMore').click(); await p.locator('#bringGo').click(); await p.locator('#bring').waitFor();
  await p.keyboard.press('Escape'); await p.locator('#bring').waitFor({ state: 'hidden' });
  await p.locator('#plots .ltEmpty .yes').click(); await p.locator('#address').waitFor();
});

test('#3063 5.1 담은 뒤 느낌: 채워 두지 않고, 안 고르면 빈 값, 고르면 그 느낌이 서버에 남는다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await spaceOpen(dev); await p.locator('#plots .ltEmpty .yes').click(); await typeLink(p);
  await p.locator('#whole').click(); await askOpen(p);
  assert.equal(await pressed(p), 0, '미리 고른 느낌이 없다');
  assert.equal(await p.locator('#save').textContent(), '담기'); assert.match(await p.locator('#toast').textContent(), /담겼어요/);
  assert.deepEqual(await stored(server), [{ note: '', shape: '' }], '묻기 전에 이미 담겼고 느낌은 빈 값이다');
  await everySize(p, '#composer', '담은 뒤 느낌');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#save').click(); await p.waitForFunction(() => document.getElementById('detail').hidden);
  assert.deepEqual(await stored(server), [{ note: '', shape: '' }], '고르지 않고 [담기]를 눌러도 그대로');
  // 구간으로 담을 때도 채워 두지 않는다. 설렘은 고른 때에만 하트다.
  await p.waitForFunction(() => !document.getElementById('tap').disabled); await p.locator('#tap').click();
  assert.equal(await pressed(p), 0, '[이 부분만] 에서도 미리 고르지 않는다');
  await everySize(p, '#composer', '구간 고르기');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#capFeel button').first().click(); await p.locator('#memo').fill('여기서 멈췄어');
  await p.locator('#save').click(); await p.waitForFunction(() => document.getElementById('detail').hidden);
  const rows = await stored(server);
  assert.deepEqual(rows.map((r) => r.note), ['', '']); assert.deepEqual(await memos(p), ['', '여기서 멈췄어']);
  assert.equal(rows[0].shape, '', '먼저 담은 순간은 고르지 않은 채다');
  assert.ok(rows[1].shape, '설렘을 고른 순간은 표식이 있다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 담지 못하면 알리고, 고른 구간 · 느낌 · 글은 남고 다시 눌러도 두 번 담기지 않는다', SKIP, async (t) => {
  let broken = false;
  const { server, browser } = await begin(t, { fail: (path, method) => broken && method !== 'GET' && (path.startsWith('/api/workspace') || path === '/api/v5/tree-extras') ? 503 : 0 });
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await spaceOpen(dev); await p.locator('#plots .ltEmpty .yes').click(); await typeLink(p);
  const failed = () => p.waitForFunction(() => /저장됐는지 확인하지 못했어요/.test(document.getElementById('toast').textContent) && document.getElementById('toast').matches(':popover-open'), null, { timeout: 20000 });
  broken = true; await p.locator('#whole').click();
  await failed();
  assert.deepEqual(await stored(server), []);
  assert.deepEqual(await layout(p, '#composer'), []);
  broken = false; await p.locator('#whole').click(); await askOpen(p);
  assert.equal((await stored(server)).length, 1, '다시 눌러 하나만 담겼다');
  await p.locator('#capFeel button').nth(3).click(); await p.locator('#memo').fill('쓰던 글');
  await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); broken = true; await p.locator('#save').click(); await failed(); await p.waitForFunction(() => !document.getElementById('save').disabled);
  assert.deepEqual([await p.locator('#memo').inputValue(), await pressed(p)], ['쓰던 글', 1], '글과 느낌이 남았다');
  broken = false; await p.locator('#save').click(); await p.waitForFunction(() => document.getElementById('detail').hidden);
  const rows = await stored(server);
  assert.equal(rows.length, 1); assert.deepEqual(await memos(p), ['쓰던 글']); assert.ok(rows[0].shape);
  // 구간을 고르다 실패해도 구간이 그대로 남는다
  await p.waitForFunction(() => !document.getElementById('tap').disabled); await p.locator('#tap').click(); const cut = await p.locator('#cutText').textContent(); await p.locator('#memo').fill('구간의 글');
  await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); broken = true; await p.locator('#save').click(); await failed(); await p.waitForFunction(() => !document.getElementById('save').disabled);
  assert.deepEqual([await p.locator('#cutText').textContent(), await p.locator('#memo').inputValue()], [cut, '구간의 글']);
  broken = false; await p.locator('#save').click(); await p.waitForFunction(() => document.getElementById('detail').hidden); assert.deepEqual(await memos(p), ['쓰던 글', '구간의 글']);
});

test('#3063 5.1 나의 공간: 머리 · 책장 · 이어 담기 · 오늘 담은 것', SKIP, async (t) => {
  Down.show = true; t.after(() => { Down.show = false; });      // 화면에서 내린 [⋯] 안의 기능
  const { server, browser } = await begin(t);
  await seedB(server);
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p;
  await spaceOpen(dev);
  await p.evaluate(async (V) => {
    for (const [name, n] of [['가 트리', 1], ['아주 길고 긴 이름이 붙은 트리는 어디서 잘릴까요', 3], ['나 트리', 2]]) await account.save({ name, skin: 'mind', moments: Array.from({ length: n }, (_, i) => ({ momentKey: newKey(), id: V, start: i, hit: i + 1, end: i + 3, whole: false, out: false, note: '순간' + i, memo: '', shape: '', vertical: false, videoTitle: '영상' })) });
    await account.follow('tester_b', true); await Store.load(); Space.draw();
  }, VIDEO);
  await p.waitForFunction(() => document.querySelector('#spMe p').innerText.replace(/\s+/g, ' ').trim() === '팔로워 0 팔로우 1 트리 3');
  assert.equal(await p.locator('.spEdit').textContent(), '프로필 고치기'); assert.equal(await p.locator('#mates').isVisible(), false);
  await p.waitForFunction(() => document.querySelectorAll('.plot > strong > .lockMark').length === 3);
  await everySize(p, '#space', '내 트리');
  await p.locator('.spSide .swap').last().locator('button').nth(1).click();
  assert.equal(await p.locator('#plots .spShelf .spBook[data-key]').count(), 3); assert.equal(await p.locator('#plots .plot').count(), 0);
  await p.locator('.spSide .swap').first().locator('button').nth(2).click();
  assert.deepEqual(await p.locator('.spBook[data-key] .spCover small').allTextContents(), ['3', '2', '1'], '순간 많은 순');
  await everySize(p, '#space', '서재'); await p.setViewportSize({ width: 1366, height: 900 });
  await p.locator('.spCount').nth(1).click(); await p.locator('dialog#mine[open] .mnRow').waitFor();
  assert.equal(await p.evaluate(() => document.getElementById('mine').contains(document.activeElement)), true, '초점이 창 안으로');
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => document.activeElement === document.querySelectorAll('.spCount')[1]), true, '연 단추로');
  // 이어 담기: 고른 트리에 담기고 새 트리가 생기지 않는다. 처음 담은 것과 더 담은 것을 서버의 때로 가른다.
  await p.waitForTimeout(1200); await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => Composer.open());
  await p.locator('#person').fill('가 트리');
  await everySize(p, '#composer', '이어 담기'); await p.setViewportSize({ width: 390, height: 844 });
  await typeLink(p); await p.locator('#whole').click(); await askOpen(p); await p.locator('#save').click(); await p.locator('#close').click();
  const now = await p.evaluate(async () => { await Store.load(); return Store.trees.map((t) => [t.name, t.moments.length, Newly.of(t).length]).sort(); });
  assert.deepEqual(now, [['가 트리', 2, 1], ['나 트리', 2, 0], ['아주 길고 긴 이름이 붙은 트리는 어디서 잘릴까요', 3, 0]]);
  const key = await p.evaluate(() => Store.trees.find((t) => t.name === '가 트리').key);
  await dev.go('/v51/tree?t=' + key); await p.waitForFunction(() => document.getElementById('seeNew')?.hidden === false);
  await press51(p, '#seeMenu'); await p.locator('#momentMenu').getByRole('button', { name: '오늘 담은 1', exact: true }).waitFor(); await p.keyboard.press('Escape');      // 휴대폰은 ⋯ 안에 있다
  await p.evaluate(() => TreePage.show(TreePage.tree.moments.at(-1).momentKey)); assert.deepEqual(await p.evaluate(() => [[...document.querySelectorAll('#orderRow .putToday')].map((e) => e.hidden), document.querySelector('.dayStamp').firstChild.textContent]), [[false], '그날'], '오늘 담음 표와 도장');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 러비 한 명: 트리 · 순간 · 팔로우 · 차단, 첫 글자와 카드는 디자인대로이고 메모에 관한 글은 없다', SKIP, async (t) => {
  let broken = '';
  const { server, browser } = await begin(t, { moments: FEED, fail: (path) => broken && path.startsWith(broken) ? 503 : 0 });
  await seedB(server);
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p;
  await dev.go('/v51/lovee?n=tester_b'); await up(p); await p.locator('.lvTop').waitFor();
  assert.doesNotMatch(await p.locator('#loveePage').innerText(), /메모/, '메모에 관한 글은 없다'); assert.equal(await p.locator('.lvTop .avatar').textContent(), 't', '첫 글자는 적힌 그대로');
  assert.equal(await p.locator('#loveePage h1').textContent(), 'tester_b');
  assert.equal(await p.locator('.lvBody .vCard.pile').count(), 1); assert.match(await p.locator('.lvBody .vCard small').textContent(), /순간 2.*tester_b/);
  await everySize(p, '#loveePage', '러비 트리');
  await p.locator('.lvTabs button').nth(1).click(); assert.equal(await p.locator('.lvBody .mCard').count(), 2); assert.equal(await p.locator('.lvBody .mCard .mBar').count(), 2, '구간 줄');
  await everySize(p, '#loveePage', '러비 장면'); await p.setViewportSize({ width: 1366, height: 900 });
  const follow = p.locator('.loFollow button').first(); await follow.click();
  await p.waitForFunction(() => document.querySelector('.loFollow button').getAttribute('aria-pressed') === 'true');
  assert.match(await p.locator('.loCounts').textContent(), /팔로워 1/);
  // 남의 트리에는 '오늘 담은 것'이 없고 더 담은 때도 오지 않는다
  await p.locator('.lvBody .mCard').first().click(); await p.waitForFunction(() => location.pathname === '/v51/reel' && !!Reel.now, null, { timeout: 15000 });
  assert.deepEqual(await p.evaluate(() => Reel.list.map((x) => x.t.who)), ['tester_b', 'tester_b'], '그 러비의 순간만 이어 본다');
  await p.locator('#rl_tree').click(); await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree);
  assert.deepEqual(await p.evaluate(() => [document.getElementById('seeNew').hidden, TreePage.tree.moments.some((m) => 'put' in m)]), [true, false]);
  await p.locator('#treeWho .whoGo').click(); await p.locator('.lvTop').waitFor();
  broken = '/api/public/people'; await dev.go('/v51/lovee?n=tester_b'); await p.locator('.loTrouble button').waitFor();
  broken = ''; await p.locator('.loTrouble button').click(); await p.locator('.lvTop').waitFor();
  await dev.go('/v51/lovee?n=nobody_here'); await p.locator('.loAlone').waitFor(); await p.waitForFunction(() => /볼 수 있는 러비가 아니에요/.test(document.querySelector('.loAlone')?.textContent || ''));
  await dev.go('/v51/lovee?n=tester_b'); await p.locator('.lvTop').waitFor();
  await p.locator('.lvTop .sfDots').click(); await p.locator('#safe').locator('.sfRow.stop').click(); await p.locator('#ask .yes').click();
  await p.waitForFunction(() => /가려 둔 러비예요/.test(document.querySelector('.loAlone')?.textContent || ''));
  assert.equal(await p.locator('#loveePage .vCard').count(), 0, '차단하면 그 러비의 것이 바로 사라진다');
});

test('#3063 5 의 담기는 그대로다: 하트를 먼저 골라 두고 5.1 의 자리는 없다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await dev.go('/v5/space'); await up(p); await p.evaluate(() => Composer.open()); await typeLink(p); await p.locator('#tap').click();
  assert.deepEqual(await p.evaluate(() => [!!document.getElementById('capSay'), !!document.getElementById('spMe'), !!document.getElementById('seeNew'), document.querySelector('#pick button').getAttribute('aria-pressed')]), [false, false, false, 'true']);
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
  Down.show = true; t.after(() => { Down.show = false; });      // 화면에서 내린 [⋯] 안의 기능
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
    await v.p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name || id === 'path' && b.textContent === '감정길').click(); }, id);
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
  await p.evaluate(() => { const b = [...document.querySelectorAll('#spaceBar button')].find((x) => x.textContent === T('studyRoom')); b?.click(); });
  await p.waitForTimeout(200);
  const spaceBook = await p.evaluate(() => { const b = document.querySelector('.spShelf .spBook[data-key="other-tree-01"]'); return b ? { text: b.textContent, img: b.querySelector('img')?.complete && b.querySelector('img')?.naturalWidth > 0 } : null; });
  assert.ok(spaceBook && spaceBook.img && /여러 순간 트리/.test(spaceBook.text), '나의 공간 책장 표지: ' + JSON.stringify(spaceBook));

  // 이야기책: 외부 링크 순간은 제목과 원본 링크로 보이고 깨진 그림이 없다(올린 파일·글만 있는 순간은 서버 규칙상 책에 담기지 않는다).
  await p.evaluate(() => Storybook.weave());
  await p.waitForFunction(() => document.querySelector('#storyRead .st-cover'), null, { timeout: 10000 });
  const pages = await p.evaluate(async () => { const out = [], box = document.getElementById('storyRead'); let broken = 0; while (!box.querySelector('.stEnd')) { box.querySelector(box.querySelector('.st-cover') ? '.srGo' : '.srArrow:last-child').click(); await new Promise((r) => setTimeout(r, 120)); broken += [...box.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).length; out.push(box.querySelector('.stPage').innerText + ' ' + [...box.querySelectorAll('.srLinks a')].map((x) => x.href).join(' ')); } return { out, broken }; });
  assert.equal(pages.broken, 0, '이야기책에 깨진 그림 0');
  assert.ok(pages.out.some((x) => x.includes('다른 사이트 순간') && /https?:/.test(x)) && pages.out.some((x) => x.includes('비메오 순간')), '이야기책에 다른 사이트 순간이 남는다: ' + JSON.stringify(pages.out));
  assert.equal(pages.out.some((x) => /글만|올린/.test(x)), false, '올린 파일과 글만 있는 순간은 담기지 않는다');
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
  await noShelf(dev.p); await dev.go('/v51/moments');
  await dev.p.waitForFunction(() => document.querySelectorAll('#mmGrid .vCard').length === 4, null, { timeout: 20000 });
  const cards = await dev.p.evaluate(() => ({ text: [...document.querySelectorAll('#mmGrid .vCard')].map((b) => b.textContent), broken: [...document.querySelectorAll('#mmGrid img')].filter((i) => i.complete && i.naturalWidth === 0).length }));
  assert.equal(cards.broken, 0, '목록 카드에 깨진 그림 0');
  for (const word of ['공개 사진 노트', '공개 영상 노트', '공개 링크 노트', '공개 글 노트']) assert.ok(cards.text.some((t) => t.includes(word)), '목록 카드에 ' + word);
  await dev.go('/v51/reel');
  await dev.p.waitForFunction(() => document.getElementById('reel') && !document.getElementById('reel').hidden && !!Reel.now, null, { timeout: 20000 });
  await dev.p.waitForTimeout(500);
  const reel = await dev.p.evaluate(() => ({ hidden: document.getElementById('rlDone').hidden, text: document.getElementById('reel').innerText, broken: [...document.querySelectorAll('#reel img')].filter((i) => i.complete && i.naturalWidth === 0).length, media: document.querySelectorAll('#rlSlot video, #rlSlot .ltMediaView').length }));
  assert.equal(reel.hidden, true, '릴에 순간이 있다');
  assert.equal(reel.broken, 0, '릴에 깨진 그림 0');
  assert.ok(reel.media >= 1, '릴 자리에 영상·글·사진이 보인다');
  await dev.ctx.close();
});

// #1846·#3115: 5.1 트리·릴 댓글에 한 단계 답글과 고치기, 고친 표시, 삭제 자리 표시·되돌리기,
// 차단·신고 가림이 답글과 함께 움직이고, 저장 실패에는 쓰던 글이 남는다.
test('#1846 5.1 댓글 답글·고치기·삭제 되돌리기·차단·신고 가림(트리·릴)', { ...SKIP, timeout: 180000 }, async (t) => {
  const SHARE = 'share' + 'B'.repeat(20), MOM = 'treeb-m1', stamp = '2026-12-20T00:00:00.000Z';
  let failRule = null;
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    moments: [{ id: MOM, videoId: VIDEO, shareId: SHARE, treeTitle: 'tree b', title: 'note b', note: 'note b', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }],
    fail: (path, method) => failRule && failRule(path, method) ? 500 : 0
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const moment = { id: MOM, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'note b', note: 'note b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null };
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: MOM, moments: [moment] }] }, expectedRevision: 0, clientKey: 'reply-treeb', requestHash: 'reply-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE });
  const post = async (subject, body, parentId = '', key = '') => {
    const res = await fetch(server.origin + '/api/community/shares/' + SHARE + '/moments/' + MOM + '/comments', {
      method: 'POST',
      headers: { cookie: 'lt5test=' + subject, 'content-type': 'application/json', 'idempotency-key': key || ('reply-test-' + Math.random().toString(36).slice(2, 10)) },
      body: JSON.stringify({ body, ...(parentId ? { parentId } : {}) })
    });
    assert.equal(res.status, 201, '댓글 ' + body);
    return (await res.json()).comment;
  };
  const apiComments = async (subject, deleted = false) => {
    const res = await fetch(server.origin + '/api/community/shares/' + SHARE + '/moments/' + MOM + '/comments' + (deleted ? '?includeDeleted=1' : ''), { headers: { cookie: 'lt5test=' + subject } });
    return (await res.json()).comments || [];
  };

  const a = await device(browser, server.origin, { width: 1280 });
  const { p } = a;
  await a.go('/v51/tree?t=' + SHARE + '&m=' + MOM);
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m1'), null, { timeout: 20000 });
  await tapTalk(p);
  await p.waitForFunction(() => document.querySelector('#sidePanel .talks') && !document.getElementById('sidePanel').innerText.includes('불러오는 중'), null, { timeout: 15000 });

  // 1) 댓글을 쓰고, 답글 쓰기 실패에는 쓰던 글이 남는다.
  await p.locator('#sayText').fill('부모 댓글');
  await p.locator('#say button.yes').click();
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('부모 댓글'), null, { timeout: 10000 });
  assert.equal((await p.locator('#seeTalk').innerText()).trim(), '댓글 1');
  const topRow = (text) => p.locator('#sidePanel .talks li.talkTop', { hasText: text });
  let parentLi = topRow('부모 댓글');
  assert.equal(await parentLi.locator('.talkReplyOpen').count(), 1, '부모 댓글에 답글 단추');
  assert.equal(await parentLi.locator('.talkEdit').count(), 1, '내 댓글에 고치기 단추');
  assert.equal(await parentLi.locator('button.plain').count(), 1, '내 댓글에 지우기 단추');
  await parentLi.locator('.talkReplyOpen').click();
  await p.locator('#sidePanel .talkReplyForm textarea').fill('답글 하나');
  failRule = (path, method) => method === 'POST' && /\/comments$/.test(path);
  await p.locator('#sidePanel .talkReplyForm button[type=submit]').click();
  await p.waitForFunction(() => !!document.querySelector('#sidePanel .talkReplyForm .talkErr') && !document.querySelector('#sidePanel .talkReplyForm .talkErr').hidden, null, { timeout: 10000 });
  assert.equal(await p.locator('#sidePanel .talkReplyForm textarea').inputValue(), '답글 하나', '답글 저장 실패: 쓰던 글이 남는다');
  assert.equal(await p.locator('#sidePanel .talkReply').count(), 0, '실패한 답글은 목록에 없다');
  failRule = null;
  await p.locator('#sidePanel .talkReplyForm button[type=submit]').click();
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('답글 하나'), null, { timeout: 10000 });
  const replyRow = () => p.locator('#sidePanel .talks li.talkReply', { hasText: /답글 하나|고친 답글/ });
  assert.equal(await replyRow().count(), 1, '답글이 한 줄로 보인다');
  assert.equal(await replyRow().locator('.talkReplyOpen').count(), 0, '답글에는 다시 답글 단추가 없다(한 단계)');
  assert.deepEqual(await p.locator('#sidePanel .talks li').evaluateAll((els) => els.map((e) => e.className)), ['talkTop', 'talkReply'], '부모 다음에 답글이 온다');
  assert.equal((await p.locator('#seeTalk').innerText()).trim(), '댓글 2', '답글도 댓글 수에 든다');

  // 1b) 답글 고치기 실패에는 쓰던 글이 남고, 성공하면 고쳤다고 보인다.
  await replyRow().locator('.talkEdit').click();
  await p.locator('#sidePanel .talkEditForm textarea').fill('고친 답글');
  failRule = (path, method) => method === 'PATCH';
  await p.locator('#sidePanel .talkEditForm button[type=submit]').click();
  await p.waitForFunction(() => !!document.querySelector('#sidePanel .talkEditForm .talkErr') && !document.querySelector('#sidePanel .talkEditForm .talkErr').hidden, null, { timeout: 10000 });
  assert.equal(await p.locator('#sidePanel .talkEditForm textarea').inputValue(), '고친 답글', '고치기 실패: 쓰던 글이 남는다');
  assert.equal(await p.locator('#sidePanel').innerText().then((x) => x.includes('고친 답글')), false, '실패한 고치기는 목록에 반영되지 않는다');
  failRule = null;
  await p.locator('#sidePanel .talkEditForm button[type=submit]').click();
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('고친 답글'), null, { timeout: 10000 });
  assert.match(await p.locator('#sidePanel .talkReply').innerText(), /수정됨/, '고친 댓글은 고쳤다고 보인다');
  const saved = (await apiComments('subject-a')).find((c) => c.body === '고친 답글');
  assert.equal(saved?.edited, true, '서버에도 고친 표시가 남는다');
  assert.equal(await p.locator('#sidePanel .talkReply').locator('.sfDots').count(), 0, '내 댓글에는 신고 단추가 없다');

  // 2) 부모를 지우면 자리 표시가 남고 답글은 그대로 보인다 — 되돌리면 부모와 답글이 함께 돌아온다.
  await topRow('부모 댓글').locator('button.plain').click();
  await p.waitForFunction(() => document.querySelector('#sidePanel .talks')?.textContent.includes('삭제된 댓글이에요.') && !!document.querySelector('#sidePanel .community-comment-undo'), null, { timeout: 10000 });
  assert.equal((await p.locator('#sidePanel .talks').innerText()).includes('부모 댓글'), false, '지운 부모 본문은 사라진다');
  assert.equal((await p.locator('#sidePanel .talks').innerText()).includes('고친 답글'), true, '부모를 지워도 답글은 남는다');
  assert.equal((await p.locator('#seeTalk').innerText()).trim(), '댓글 1', '지운 부모는 댓글 수에서 빠지고 답글은 남는다');
  const gone = (await apiComments('subject-a', true)).find((c) => c.deleted === true);
  assert.ok(gone, '서버에 삭제 자리 표시가 남는다');
  await p.locator('#sidePanel .community-comment-undo button').click();
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('부모 댓글') && document.getElementById('sidePanel').textContent.includes('고친 답글'), null, { timeout: 10000 });
  assert.equal((await p.locator('#seeTalk').innerText()).trim(), '댓글 2', '되돌리면 부모와 답글 수가 함께 돌아온다');

  // 3) 릴 댓글에도 답글·고치기·삭제 자리 표시·되돌리기가 있다.
  await p.setViewportSize({ width: 390, height: 844 });
  await noShelf(p); await a.go('/v51/moments');
  await p.waitForFunction(() => !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length > 0, null, { timeout: 15000 });
  await p.locator('#mmGrid .mCard').first().click();
  await p.waitForFunction(() => !document.getElementById('reel').hidden && Reel.now && Reel.now.m && Reel.now.m.note === 'note b', null, { timeout: 15000 });
  await p.evaluate(() => Reel.film.pause());
  await p.locator('#rl_talk').click();
  await p.waitForFunction(() => document.getElementById('rlPanel')?.textContent.includes('부모 댓글') && document.getElementById('rlPanel').textContent.includes('고친 답글'), null, { timeout: 15000 });
  const rlParent = p.locator('#rlPanel .talks li.talkTop', { hasText: '부모 댓글' });
  await rlParent.locator('.talkReplyOpen').click();
  await p.locator('#rlPanel .talkReplyForm textarea').fill('릴 답글');
  await p.locator('#rlPanel .talkReplyForm button[type=submit]').click();
  await p.waitForFunction(() => document.getElementById('rlPanel')?.textContent.includes('릴 답글'), null, { timeout: 10000 });
  assert.equal(await p.locator('#rlPanel .talks li.talkReply').count(), 2, '릴에도 답글이 한 줄로 붙는다');
  const rlReply = p.locator('#rlPanel .talks li.talkReply', { hasText: '릴 답글' });
  await rlReply.locator('.talkEdit').click();
  await p.locator('#rlPanel .talkEditForm textarea').fill('릴 고친 답글');
  await p.locator('#rlPanel .talkEditForm button[type=submit]').click();
  await p.waitForFunction(() => document.getElementById('rlPanel').textContent.includes('릴 고친 답글') && document.getElementById('rlPanel').textContent.includes('수정됨'), null, { timeout: 10000 });
  await p.locator('#rlPanel .talks li.talkTop', { hasText: '부모 댓글' }).locator('button.plain').click();
  await p.waitForFunction(() => document.querySelector('#rlPanel .talks')?.textContent.includes('삭제된 댓글이에요.') && !!document.querySelector('#rlPanel .community-comment-undo'), null, { timeout: 10000 });
  assert.equal((await p.locator('#rlPanel .talks').innerText()).includes('릴 고친 답글'), true, '릴에서도 부모를 지우면 답글이 남는다');
  await p.locator('#rlPanel .community-comment-undo button').click();
  await p.waitForFunction(() => document.getElementById('rlPanel')?.textContent.includes('부모 댓글') && document.getElementById('rlPanel').textContent.includes('릴 고친 답글'), null, { timeout: 10000 });

  // 4) 신고해 가린 부모와 답글은 함께 가려지고 다시 보기로 함께 돌아온다. 차단한 사람의 댓글도 답글과 함께 정리된다.
  const cParent = await post('subject-c', '가릴 부모', '', 'hide-parent-key-0001');
  await post('subject-a', '함께 가릴 답글', cParent.id, 'hide-child-key-0001');
  await post('subject-c', '차단할 댓글', '', 'block-c-key-0001');
  const b = await device(browser, server.origin, { width: 1280, as: 'subject-b' });
  await b.go('/v51/tree?t=' + SHARE + '&m=' + MOM);
  await b.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.now?.momentKey === 'treeb-m1', null, { timeout: 20000 });
  await tapTalk(b.p); await b.p.locator('#sidePanel', { hasText: '차단할 댓글' }).waitFor({ timeout: 15000 }); await openReplies(b.p);
  await b.p.waitForFunction(() => {
    const side = document.getElementById('sidePanel');
    return side && side.textContent.includes('가릴 부모') && side.textContent.includes('함께 가릴 답글') && side.textContent.includes('차단할 댓글');
  }, null, { timeout: 15000 });
  await b.p.locator('#sidePanel .talks li', { hasText: '가릴 부모' }).locator('.sfDots').click();
  await b.p.locator('#safe .sfRow').first().click();
  await b.p.locator('#safe .sfWhy button', { hasText: '광고 · 도배' }).click();
  await b.p.locator('#safe .sfGo').click();
  await b.p.waitForFunction(() => {
    const side = document.getElementById('sidePanel');
    return side && !side.textContent.includes('가릴 부모') && !side.textContent.includes('함께 가릴 답글');
  }, null, { timeout: 15000 });
  assert.equal((await b.p.locator('#sidePanel').innerText()).includes('차단할 댓글'), true, '다른 댓글은 남는다');
  await b.p.locator('#toast button').click();
  await b.p.waitForFunction(() => {
    const side = document.getElementById('sidePanel');
    return side && side.textContent.includes('가릴 부모') && side.textContent.includes('함께 가릴 답글');
  }, null, { timeout: 15000 });
  await b.p.locator('#sidePanel .talks li', { hasText: '가릴 부모' }).locator('.sfDots').click();
  await b.p.locator('#safe .sfRow.stop').click();
  await b.p.locator('#ask .yes').click();
  await b.p.waitForFunction(() => {
    const side = document.getElementById('sidePanel');
    return side && !side.textContent.includes('가릴 부모') && !side.textContent.includes('함께 가릴 답글') && !side.textContent.includes('차단할 댓글');
  }, null, { timeout: 15000 });
  assert.equal((await b.p.locator('#sidePanel').innerText()).includes('부모 댓글'), true, '차단하지 않은 사람의 댓글은 남는다');
  assert.deepEqual(a.errors.concat(b.errors.filter((x) => !/40[34]|500/.test(x))), [], '화면 오류 0');
});

// #1846: 알림을 누르면 그 순간의 댓글 칸을 열고 그 댓글(답글)을 표시한다.
test('#1846 5.1 알림을 누르면 그 댓글로 간다(답글 알림·트리 주인 댓글 알림)', { ...SKIP, timeout: 120000 }, async (t) => {
  const SHARE = 'share' + 'D'.repeat(20), MOM = 'treed-m1', stamp = '2026-12-20T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    moments: [{ id: MOM, videoId: VIDEO, shareId: SHARE, treeTitle: 'tree d', title: 'note d', note: 'note d', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const moment = { id: MOM, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'note d', note: 'note d', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null };
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treed', subject: 'x', title: 'tree d', createdAt: stamp, updatedAt: stamp, coverMomentId: MOM, moments: [moment] }] }, expectedRevision: 0, clientKey: 'news-tree-d', requestHash: 'news-h-tree-d' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treed', shareId: SHARE });
  const post = async (subject, body, parentId = '', key) => {
    const res = await fetch(server.origin + '/api/community/shares/' + SHARE + '/moments/' + MOM + '/comments', {
      method: 'POST', headers: { cookie: 'lt5test=' + subject, 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify({ body, ...(parentId ? { parentId } : {}) })
    });
    assert.equal(res.status, 201);
    return (await res.json()).comment;
  };
  const parent = await post('subject-a', '알림 부모 댓글', '', 'news-parent-key-01');
  await new Promise((r) => setTimeout(r, 30));
  const reply = await post('subject-c', '알림 답글', parent.id, 'news-reply-key-001');

  for (const [who, kind, expected] of [['subject-a', 'reply', reply.id], ['subject-b', 'comment', reply.id]]) {
    const dev = await device(browser, server.origin, { width: 1280, as: who === 'subject-b' ? 'subject-b' : 'subject-a' });
    const { p } = dev;
    await dev.go('/v51/');
    await p.waitForFunction(() => typeof News === 'object' && !!Store.nick, null, { timeout: 20000 });
    await p.locator('#myhome #bell').click();
    await p.waitForFunction(() => document.querySelectorAll('#bellPop button.news').length > 0, null, { timeout: 15000 });
    await p.waitForFunction(() => News.list().some((n) => n.kind === 'comment' || n.kind === 'reply'), null, { timeout: 15000 });
    const rows = await p.evaluate(() => News.list().map((n) => ({ id: n.id, kind: n.kind, commentId: n.commentId || '', treeKey: n.treeKey || '', momentKey: n.momentKey || '' })));
    const idx = rows.findIndex((n) => n.kind === kind);
    assert.ok(idx >= 0, who + ': ' + kind + ' 알림 줄이 있다');
    assert.equal(rows[idx].commentId, expected, who + ': 알림 줄이 그 댓글 번호를 알린다');
    await p.locator('#bellPop button.news').nth(idx).click();
    await p.waitForFunction((mid) => typeof TreePage === 'object' && !!TreePage.tree && TreePage.now?.momentKey === mid, MOM, { timeout: 20000 });
    await p.waitForFunction(() => {
      const side = document.getElementById('sidePanel');
      return side && !side.hidden && !!side.querySelector('.talks .talkFocus');
    }, null, { timeout: 15000 });
    const focus = await p.evaluate(() => {
      const f = document.querySelector('#sidePanel .talks .talkFocus');
      return { id: f?.dataset.commentId || '', text: f?.textContent || '', side: !document.getElementById('sidePanel').hidden, path: location.pathname };
    });
    assert.equal(focus.id, expected, who + ': 누른 알림의 댓글로 간다');
    assert.ok(focus.text.includes('알림 답글'), who + ': 그 댓글이 표시된다');
    assert.equal(focus.side, true, who + ': 댓글 칸이 열린다');
    assert.equal(focus.path.endsWith('/v51/tree'), true, who + ': 트리 화면으로 간다');
    await dev.ctx.close();
  }
});

// #3063·#3115: 안전 목록(안 보기 · 차단)이 늦거나 실패해도, 차단했거나 가린 사람의 트리 · 순간 · 댓글 · 답글은 잠깐이라도 그리지 않는다.
const SAFE_LISTS = /^\/api\/community\/me\/(viewer-hides|blocks)$/;
const safeStage = async (t) => {
  const rule = { wait: 0, broken: null }, stamp = '2026-12-20T00:00:00.000Z', shareOf = (c) => 'share' + c.repeat(20);
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c', 'subject-e': 'tester_e' },
    delay: (path, method) => (method === 'GET' && SAFE_LISTS.test(path) ? rule.wait : 0),
    fail: (path, method) => (method === 'GET' && rule.broken?.test(path) ? 500 : 0) });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const plant = async (subject, id, c, title, notes) => {
    const moments = notes.map((note, i) => ({ id: id + '-m' + (i + 1), url: 'https://www.youtube.com/watch?v=' + VIDEO, title: note, note, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: i ? id + '-m1' : null }));
    const had = await server.workspace(subject), trees = had?.doc?.trees || [];
    assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: subject, doc: { version: 1, prefs: {}, trees: [...trees, { id, subject: 'x', title, createdAt: stamp, updatedAt: stamp, coverMomentId: moments[0].id, moments }] }, expectedRevision: had?.revision || 0, clientKey: 'safe-' + id, requestHash: 'safe-h-' + id })).status, 'saved');
    await server.publish({ subjectId: subject, treeId: id, shareId: shareOf(c) });
  };
  await plant('subject-a', 'safea', 'A', '내 트리', ['내 첫 순간']);
  await plant('subject-b', 'safeb', 'B', '보이는 트리', ['보이는 순간', '금지 가린 순간']);
  await plant('subject-b', 'safeh', 'H', '금지 가린 트리', ['금지 가린 트리의 순간']);
  await plant('subject-c', 'safec', 'C', '금지 막은 트리', ['금지 막은 순간']);
  await plant('subject-d', 'safed', 'D', '금지 이름 없는 트리', ['금지 이름 없는 순간']);
  let n = 0;
  const call = async (as, method, path, body) => {
    const res = await fetch(server.origin + path, { method, headers: { cookie: 'lt5test=' + as, 'content-type': 'application/json', 'idempotency-key': 'safe-stage-key-' + String(++n).padStart(4, '0') }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.ok(res.ok, method + ' ' + path + ' ' + res.status); return res.json().catch(() => ({}));
  };
  const talkPath = (c, m) => '/api/community/shares/' + shareOf(c) + '/moments/' + m + '/comments';
  const ids = {};
  for (const [c, m, one] of [['A', 'safea-m1', 'subject-b'], ['B', 'safeb-m1', 'subject-e']]) {      // 한 사람이 잇달아 쓰는 수에는 한도가 있어 나눈다
    const say = async (as, body, parentId) => { const got = (await call(as, 'POST', talkPath(c, m), { body, ...(parentId ? { parentId } : {}) })).comment; await new Promise((r) => setTimeout(r, 5)); return got.id; };
    const open = ids[c] = { parent: await say(one, '보이는 부모') };
    await say('subject-c', '금지 막은 답글', open.parent); open.reply = await say(one, '보이는 답글', open.parent);
    open.hidden = await say(one, '금지 가린 댓글'); await say(one, '금지 가린 댓글 아래 답글', open.hidden);
    const cut = await say(one, '금지 삭제한 본문'); await say(one, '삭제된 댓글 아래 답글', cut); await call(one, 'DELETE', '/api/community/comments/' + cut);
    const blocked = await say('subject-c', '금지 막은 댓글'); await say(one, '금지 막은 댓글 아래 답글', blocked);
    const fix = await say(one, '금지 고치기 전 글'); await call(one, 'PATCH', talkPath(c, m) + '/' + fix, { body: '고친 댓글' });
    await call('subject-a', 'PUT', '/api/community/me/viewer-hides/comment/' + open.hidden, { title: '가린 댓글', at: Date.now() });
  }
  await call('subject-a', 'PUT', '/api/community/me/viewer-hides/moment/safeb-m2', { title: '가린 순간', at: Date.now() });
  await call('subject-a', 'PUT', '/api/community/me/viewer-hides/tree/' + shareOf('H'), { title: '가린 트리', at: Date.now() });
  for (const c of ['C', 'D']) await call('subject-a', 'POST', '/api/community/shares/' + shareOf(c) + '/block');
  // 화면이 바뀔 때마다 모양 안쪽(shadow)까지 훑어 '금지' 글이 한 번이라도 들어왔는지 적는다.
  const watch = async (dev) => dev.ctx.addInitScript(() => {
    globalThis.__leaks = [];
    const deep = (root) => { let s = root.textContent || ''; for (const e of root.querySelectorAll('*')) { if (e.shadowRoot) s += deep(e.shadowRoot); for (const a of ['aria-label', 'title', 'alt', 'placeholder']) { const v = e.getAttribute(a); if (v) s += ' ' + v; } } return s; };
    const look = () => { const body = document.getElementById('treePage'); if (body) for (const s of [document.title, deep(body)]) { const hit = /금지[^\n]{0,24}/.exec(s); if (hit && !__leaks.includes(hit[0])) __leaks.push(hit[0]); } };
    document.addEventListener('DOMContentLoaded', () => { new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true }); setInterval(look, 25); });
  });
  const enter = async (width = 1366) => { const dev = await device(browser, server.origin, { width }); await watch(dev); return dev; };
  const leaks = (p) => p.evaluate(() => globalThis.__leaks);
  return { server, rule, shareOf, ids, enter, leaks };
};
const heldBy = (p, said) => p.waitForFunction((s) => document.getElementById('treeHold')?.textContent.includes(s) && TreePage.tree === null, said, { timeout: 15000 });
const shownTree = (p, note) => p.waitForFunction((s) => typeof TreePage === 'object' && TreePage.tree && !document.getElementById('treeHold') && document.getElementById('seeLine').textContent === s, note, { timeout: 15000 });
const openTalks = async (p, tag) => {
  await tapTalk(p);
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('고친 댓글'), null, { timeout: 15000 }); await openReplies(p);
  const rows = await p.locator('#sidePanel .talks>li').evaluateAll((l) => l.map((e) => [e.classList.contains('talkReply') ? '답글' : '댓글', e.classList.contains('talkDeleted') ? '삭제' : '', e.querySelector('p')?.textContent, /수정됨/.test(e.textContent)]));
  assert.deepEqual(rows, [['댓글', '', '고친 댓글', true], ['댓글', '삭제', '삭제된 댓글이에요.', false], ['답글', '', '삭제된 댓글 아래 답글', false], ['댓글', '', '보이는 부모', false], ['답글', '', '보이는 답글', false]], tag + ': 볼 수 있는 댓글과 답글만');
};

test('#3063 안전 목록이 늦을 때: 내 트리는 바로 뜨고, 남의 트리는 확인하는 중이라고만 알린 뒤 가린 것 없이 그린다(답글 포함)', { ...SKIP, timeout: 120000 }, async (t) => {
  const { server, rule, shareOf, enter, leaks } = await safeStage(t);
  rule.wait = 5000;
  const lists = () => server.calls.filter((c) => SAFE_LISTS.test(c.path)).length;
  for (const width of [390, 1366]) {
    const dev = await enter(width), { p } = dev;
    // 내 트리: 목록을 기다리지 않는다.
    await dev.go('/v51/tree?t=safea'); await shownTree(p, '내 첫 순간');
    assert.equal(await p.evaluate(() => Safe.known), false, width + ': 목록이 오기 전에 내 트리가 떴다');
    await openTalks(p, width + ' 내 트리'); assert.deepEqual(await leaks(p), [], width + ': 내 트리');
    // 남의 트리: 먼저 뜬 화면에는 트리의 이름도 내용도 없다.
    await dev.go('/v51/tree?t=' + shareOf('B')); await heldBy(p, '확인하고 있어요');
    const held = await p.evaluate(() => { const b = document.querySelector('#treeHold button').getBoundingClientRect(); return { seen: [...document.getElementById('treePage').children].filter((e) => e.getClientRects().length).map((e) => e.id), over: document.documentElement.scrollWidth - innerWidth, h: b.height, w: b.width, text: document.getElementById('treePage').textContent.includes('보이는') }; });
    assert.deepEqual([held.seen, held.text], [['treeHold'], false], width + ': 확인하는 동안 트리를 그리지 않는다'); assert.ok(held.over <= 0 && held.h >= 43.6 && held.w >= 43.6, width + JSON.stringify(held));
    await shownTree(p, '보이는 순간'); assert.equal(await p.evaluate(() => TreePage.tree.moments.length), 1, width + ': 가린 순간은 트리에 넣지 않는다');
    await openTalks(p, width + ' 남의 트리'); assert.deepEqual(await leaks(p), [], width + ': 남의 트리');
    if (width === 1366) {
      // 차단한 사이의 공유는 서버가 먼저 막는다 — 트리를 확인하기 전에 '볼 수 없는 트리예요' 한 가지 말로 막고 트리를 그리지 않는다.
      for (const c of ['C', 'D']) {
        await dev.go('/v51/tree?t=' + shareOf(c));
        await p.waitForFunction(() => document.getElementById('shareDead')?.open && location.pathname === '/v51/', null, { timeout: 15000 });
        const dead = await p.evaluate(() => ({ text: document.getElementById('shareDead').textContent, tree: typeof TreePage === 'object' ? TreePage.tree : null, hold: !!document.getElementById('treeHold') }));
        assert.ok(dead.text.includes('볼 수 없는 트리예요'), width + ' ' + c + ': 차단한 공유는 한 가지 말로 막는다');
        assert.deepEqual([dead.tree, dead.hold], [null, false], width + ' ' + c + ': 막거나 가린 트리');
        assert.deepEqual(await leaks(p), [], width + ' ' + c + ': 막거나 가린 트리');
      }
      // 가려 둔 트리는 목록이 오기 전에는 확인하는 중만 알리고, 확인 뒤에는 [다시 보기]를 눌렀을 때만 열린다.
      await dev.go('/v51/tree?t=' + shareOf('H')); await heldBy(p, '확인하고 있어요');
      await p.waitForFunction(() => location.pathname === '/v51/' && /신고해서 가려 둔 것/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
      assert.deepEqual(await leaks(p), [], width + ' H: 가린 트리');
      await p.locator('#toast button').click(); await p.waitForFunction(() => TreePage.tree?.name === '금지 가린 트리', null, { timeout: 15000 });
    }
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0'); await dev.ctx.close();
  }
  assert.ok(lists() > 0);
});

test('#3063 안전 목록을 못 읽을 때: 하나만 실패해도 남의 트리는 그리지 않고 [다시 시도]로 이어지며, 내 트리와 볼 수 있는 댓글은 그대로다', { ...SKIP, timeout: 120000 }, async (t) => {
  const { rule, shareOf, ids, enter, leaks } = await safeStage(t);
  const dev = await enter(), { p } = dev;
  rule.broken = SAFE_LISTS;
  await dev.go('/v51/tree?t=safea'); await shownTree(p, '내 첫 순간'); await openTalks(p, '내 트리'); assert.deepEqual(await leaks(p), []);
  for (const broken of [SAFE_LISTS, /\/me\/blocks$/, /\/me\/viewer-hides$/]) for (const c of broken === SAFE_LISTS ? ['B', 'C', 'D', 'H'] : ['B']) {
    const tag = c + ' ' + broken; rule.broken = broken;
    // 차단한 사이의 공유는 목록을 읽지 못했어도 서버가 먼저 막는다 — 트리를 그리지 않고 한 가지 말로 막는다.
    if (c === 'C' || c === 'D') {
      await dev.go('/v51/tree?t=' + shareOf(c));
      await p.waitForFunction(() => document.getElementById('shareDead')?.open && location.pathname === '/v51/', null, { timeout: 15000 });
      assert.ok((await p.locator('#shareDead').textContent()).includes('볼 수 없는 트리예요'), tag + ': 차단한 공유는 한 가지 말로 막는다');
      assert.equal(await p.evaluate(() => typeof TreePage === 'object' ? TreePage.tree : null), null, tag + ': 그리지 않는다');
      assert.deepEqual(await leaks(p), [], tag); continue;
    }
    await dev.go('/v51/tree?t=' + shareOf(c)); await heldBy(p, '확인하지 못해서'); await p.waitForTimeout(600);
    assert.deepEqual(await p.evaluate(() => [TreePage.tree, document.title, [...document.getElementById('treePage').children].filter((e) => e.getClientRects().length).map((e) => e.id)]), [null, 'LoveTree', ['treeHold']], tag + ': 실패한 채로 두면 끝까지 그리지 않는다');
    await p.locator('#treeHold button', { hasText: '다시 시도' }).click(); await heldBy(p, '확인하지 못해서');
    rule.broken = null; await p.locator('#treeHold button', { hasText: '다시 시도' }).click();
    if (c === 'B') { await shownTree(p, '보이는 순간'); await openTalks(p, tag); }
    else await p.waitForFunction(() => location.pathname === '/v51/' && /가려 둔/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
    assert.deepEqual(await leaks(p), [], tag);
  }
  // 알림에서 온 답글: 확인이 끝난 뒤 그 답글로 간다.
  rule.broken = SAFE_LISTS; await dev.go('/v51/space'); await p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick, null, { timeout: 20000 });
  await p.evaluate(([key, id]) => LT.go('/tree?t=' + key, { at: 'safeb-m1', comment: id }), [shareOf('B'), ids.B.reply]); await heldBy(p, '확인하지 못해서');
  rule.broken = null; await p.locator('#treeHold button', { hasText: '다시 시도' }).click();
  await p.waitForFunction((id) => document.querySelector('#sidePanel .talkFocus')?.dataset.commentId === id, ids.B.reply, { timeout: 15000 });
  assert.match(await p.locator('#sidePanel .talkFocus').textContent(), /보이는 답글/); assert.deepEqual(await leaks(p), []);
  // 되돌아가기: 확인하지 못한 채로도 다른 화면으로 갈 수 있다.
  rule.broken = SAFE_LISTS; await dev.go('/v51/tree?t=' + shareOf('B')); await heldBy(p, '확인하지 못해서'); await p.locator('#treeHold button', { hasText: '뒤로' }).click();
  await p.waitForFunction(() => document.getElementById('treePage').hidden && !document.getElementById('treeHold'), null, { timeout: 10000 });
  assert.deepEqual(dev.errors, [], '화면 오류 0');
});

test('#3115 댓글에서 차단하면 새 목록이 오기 전에도 그 사람의 댓글과 답글을 그리지 않는다', { ...SKIP, timeout: 90000 }, async (t) => {
  const { server, shareOf, enter } = await safeStage(t);
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-c' });
  const dev = await enter(), { p } = dev;
  await dev.go('/v51/tree?t=' + shareOf('B')); await shownTree(p, '보이는 순간'); await tapTalk(p); await openReplies(p);
  await p.locator('#sidePanel .talks li', { hasText: '막은 답글' }).waitFor({ timeout: 15000 });
  // 좁은 칸에서도 글이 한 줄을 다 쓰고, 단추는 44px 로 글과 겹치지 않는다.
  for (const width of [360, 768, 1366]) {
    await p.setViewportSize({ width, height: 900 }); await p.waitForTimeout(200); if (width !== 1366) { await tapTalk(p); await openReplies(p); await p.locator('#sidePanel .talks li', { hasText: '막은 답글' }).waitFor(); }
    const bad = await p.evaluate((f) => { const reach = new Function('return ' + f)(); return [...document.querySelectorAll('#sidePanel .talks li:is(.talkTop,.talkReply):not(.talkDeleted)')].flatMap((li) => {
      const row = li.getBoundingClientRect(), says = li.querySelector('p').getBoundingClientRect(), out = []; if (says.width < row.width * 0.6) out.push('글이 좁다 ' + Math.round(says.width) + '/' + Math.round(row.width));
      for (const b of li.querySelectorAll('button')) { const r = b.getBoundingClientRect(), [w, h] = reach(b); if (w < 43.6 || h < 43.6) out.push('작다 ' + b.textContent); if (r.left < says.right - 1 && r.right > says.left + 1 && r.top < says.bottom - 1 && r.bottom > says.top + 1) out.push('글과 겹친다 ' + b.textContent); if (r.right > row.right + 1) out.push('넘친다 ' + b.textContent); }
      return out;
    }); }, String(reach));
    assert.deepEqual(bad, [], width + ': 댓글 줄');
  }
  await p.route('**/moments/safeb-m1/comments?*', async (r) => { await new Promise((z) => setTimeout(z, 2500)); await r.continue(); });
  await p.locator('#sidePanel .talks li.talkTop', { hasText: '금지 막은 댓글' }).locator('.sfDots').click(); await p.locator('#safe .sfRow.stop').click(); await p.locator('#ask .yes').click();
  await p.waitForFunction(() => Safe.hidesWho('tester_c'), null, { timeout: 10000 }); await p.waitForTimeout(150);
  await p.evaluate(() => { globalThis.__again = []; const q = document.getElementById('sidePanel'); globalThis.__eye = setInterval(() => { if (/막은/.test(q.textContent)) __again.push(q.textContent.slice(0, 200)); }, 20); });
  assert.equal(await p.locator('#sidePanel .talks li', { hasText: '보이는 답글' }).count(), 1, '다른 사람의 댓글은 남는다');
  await p.waitForTimeout(3200); await p.locator('#sidePanel .talks li', { hasText: '고친 댓글' }).waitFor({ timeout: 10000 });
  assert.deepEqual(await p.evaluate(() => __again), [], '차단한 사람의 댓글 · 답글과 그 아래 답글이 다시 나오지 않는다'); assert.deepEqual(dev.errors, [], '화면 오류 0');
});

test('#3115 5.1 앱으로 설치: 매니페스트·서비스 워커가 /v51/이고 설치 단추가 브라우저 설치를 부른다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await dev.go('/v51/'); await up(p);
  // #789 ②: 5.1 첫 화면(어두운 기본)의 배경 #0d0e10 에 맞춰 테마 색을 바꿨다(앞의 값 #040407 은 4.1 기준).
  assert.deepEqual(await p.evaluate(() => ({ manifest: document.querySelector('link[rel=manifest]')?.getAttribute('href'), theme: document.querySelector('meta[name=theme-color]')?.content })), { manifest: '/v51/manifest.webmanifest', theme: '#0d0e10' });
  const assets = await p.evaluate(async () => {
    const mr = await fetch('/v51/manifest.webmanifest'), m = await mr.json(), sr = await fetch('/v51/sw.js');
    return { ms: mr.status, start: m.start_url, scope: m.scope, icons: m.icons.map((i) => i.sizes), ss: sr.status, sw: await sr.text() };
  });
  assert.equal(assets.ms, 200); assert.equal(assets.start, '/v51/'); assert.equal(assets.scope, '/v51/');
  assert.ok(assets.icons.includes('192x192') && assets.icons.includes('512x512'), '192·512 아이콘');
  assert.equal(assets.ss, 200); assert.match(assets.sw, /addEventListener\('install'/);
  await p.waitForFunction(async () => { try { return (await navigator.serviceWorker.getRegistrations()).some((r) => r.scope.endsWith('/v51/')); } catch { return false; } }, null, { timeout: 15000 });
  assert.deepEqual(await p.evaluate(async () => typeof caches === 'object' ? await caches.keys() : []), [], '5.1 서비스 워커는 예전 화면·/api/ 응답을 캐시에 남기지 않는다');
  await p.evaluate(() => {
    window.__prompted = 0;
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__prompted += 1; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor(); await mineRow(p, '#installApp');
  await p.locator('#installApp').waitFor({ state: 'visible', timeout: 5000 });
  assert.match(await p.locator('#installApp').innerText(), /앱으로 설치/);
  await p.locator('#installApp').click();
  await p.waitForFunction(() => window.__prompted === 1, null, { timeout: 5000 });
  await p.waitForFunction(() => !document.getElementById('installApp'), null, { timeout: 5000 });
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await p.waitForFunction(() => document.getElementById('toast')?.textContent.includes('홈 화면에 추가했어요'), null, { timeout: 3000 });
  const old = await p.evaluate(async () => { const m = await fetch('/v41/manifest.webmanifest').then((r) => r.json()); return { start: m.start_url, sw: (await fetch('/v41/sw.js')).status }; });
  assert.deepEqual(old, { start: '/v41/', sw: 200 }, '4.1 설치 자료는 그대로다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});

test('#3115 러비 한 명 공개 순간: 30개가 넘어도 /api/public/people/:handle/moments 쪽으로 이어 본다', SKIP, async (t) => {
  const SHARE_B = 'shareB' + 'b'.repeat(18), stamp = '2026-12-20T00:00:00.000Z';
  const { server, browser } = await begin(t);
  const moments = Array.from({ length: 35 }, (_, i) => ({
    id: 'many-m-' + String(i + 1).padStart(2, '0'), parentId: i ? 'many-m-01' : null, title: '무대 ' + String(i + 1).padStart(2, '0'), note: '순간 ' + (i + 1), emotion: '',
    date: '2026-12-' + String((i % 28) + 1).padStart(2, '0'), url: 'https://www.youtube.com/watch?v=' + VIDEO, relation: '', links: [],
    createdAt: new Date(Date.parse(stamp) + i * 1000).toISOString(), startSeconds: 1, endSeconds: 5
  }));
  const saved = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'many-b', subject: 'B', title: '많은 무대', createdAt: stamp, updatedAt: stamp, coverMomentId: 'many-m-01', moments }] }, expectedRevision: 0, clientKey: 'many-b-seed', requestHash: 'h-many-b' });
  assert.equal(saved.status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'many-b', shareId: SHARE_B });
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p, urls = [];
  p.on('request', (r) => { if (r.url().includes('/api/public/people/tester_b/moments')) urls.push(r.url()); });
  await dev.go('/v51/lovee?n=tester_b'); await up(p); await p.locator('.lvTop').waitFor({ timeout: 20000 });
  await p.locator('.lvTabs button').nth(1).click();
  await p.waitForFunction(() => document.querySelectorAll('#loveePage .mCard').length === 24, null, { timeout: 10000 });
  assert.ok(urls.some((u) => u.includes('/api/public/people/tester_b/moments?limit=24')), '첫 쪽을 사람 순간 길로 묻는다');
  await p.locator('.loMore').click();
  await p.waitForFunction(() => document.querySelectorAll('#loveePage .mCard').length === 35, null, { timeout: 10000 });
  assert.ok(urls.some((u) => u.includes('cursor=')), '이어 받기 표식을 보낸다');
  assert.equal(await p.locator('.loMore').count(), 0, '다 받으면 더 보기가 없다');
  const titles = await p.locator('#loveePage .mCard strong').allTextContents();
  assert.equal(titles.length, 35); assert.equal(new Set(titles).size, 35, '중복 없음');
  assert.equal(titles.includes('순간 35'), true, '30개를 넘는 순간도 한마디로 보인다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});

test('#3115 같은 노래를 담은 다른 러비: 공개 순간 정보에서 이어 보고 가린 트리는 뺀다', SKIP, async (t) => {
  const SHARE = 'share' + 'A'.repeat(20), OTHER = 'share' + 'B'.repeat(20), HIDDEN = 'share' + 'H'.repeat(20), LINK = 'share' + 'L'.repeat(20);
  const songTag = '노래:Super Shy';
  const { server, browser } = await begin(t, { moments: [{ id: 'song-m1', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '같은 노래 무대', note: '한마디', startSeconds: 1, endSeconds: 5, owner: { handle: 'tester_a' }, keywords: [songTag] }] });
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p, calls = [];
  await server.communityRepo.upsertViewerHide({ productId: 'lovetree', subjectId: 'subject-a', kind: 'tree', itemId: HIDDEN, title: '가린 트리', hiddenAt: new Date().toISOString() });
  await p.route('**/api/public/tag-moments**', (route) => {
    calls.push(route.request().url());
    return route.fulfill({ json: { tag: songTag, items: [
      { shareId: OTHER, link: '/t/' + OTHER, treeTitle: '다른 러비 트리', title: '다른 러비 무대', url: '', thumbnail: '', date: '2026-12-20', aiTester: false },
      { shareId: LINK, kind: 'link', link: '/t/' + LINK, treeTitle: '다른 사이트 트리', title: '다른 사이트 무대', url: 'https://example.com/stage', thumbnail: '', date: '2026-12-19', aiTester: false },
      { shareId: HIDDEN, link: '/t/' + HIDDEN, treeTitle: '가린 트리', title: '가린 무대', url: '', thumbnail: '', date: '2026-12-18', aiTester: false }
    ] } });
  });
  await dev.go('/v51/reel'); await up(p);
  await p.waitForFunction(() => typeof Reel === 'object' && Reel.now?.m?.momentKey === 'song-m1', null, { timeout: 15000 });
  // 한국어 화면에서는 그 자리가 [이거 뭐야]다. 원본과 같은 노래로 가는 길은 다른 말의 화면에 남아 있다
  await p.locator('#rlWho').click(); assert.equal(await p.locator('#rlPanel .row', { hasText: '이거 뭐야' }).count(), 1); assert.equal(await p.locator('#rlPanel .row', { hasText: '순간 정보' }).count(), 0);
  await p.locator('#rlPanel .row', { hasText: '이거 뭐야' }).click(); await p.locator('#rlPanel .knSay p').first().waitFor(); assert.equal(calls.length, 0);
  await dev.ctx.addInitScript(() => localStorage.setItem('lt72.lang', 'en')); await dev.go('/v51/reel'); await up(p); await p.waitForFunction(() => Lang.now === 'en' && Reel.now?.m?.momentKey === 'song-m1', null, { timeout: 15000 });
  await p.locator('#rlWho').click(); await p.locator('#rlPanel .row', { hasText: await p.evaluate(() => T('info')) }).click();
  await p.waitForFunction(() => document.querySelectorAll('#rlPanel .fanRow').length === 2, null, { timeout: 8000 });
  assert.ok(calls.some((u) => u.includes('/api/public/tag-moments?tag=' + encodeURIComponent(songTag))), '노래 꼬리표로 다른 러비를 묻는다');
  const box = await p.locator('#rlPanel .fanBox').innerText();
  assert.ok(box.toLowerCase().includes((await p.evaluate(() => T('sameSongLovees'))).toLowerCase()), box);
  assert.match(box, /다른 러비 무대/);
  assert.match(box, /다른 사이트 무대/, '유튜브가 아닌 순간이 섞여도 같은 노래 목록이 깨지지 않는다');
  assert.equal(await p.locator('#rlPanel .fanRow img:not([hidden])').evaluateAll((imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).length), 0, '깨진 그림 0');
  assert.equal(box.includes('가린 무대'), false, '가린 트리는 빠진다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});

// ---------- #3215 확정 디자인의 나의 공간: 담은 순간 · 최근 본 · 서재 · [⋯] ----------
const DAY_MS = 86400000, SECRET = '아무도 모르는 메모 사과나무';
async function plantDays(p) {
  return p.evaluate(async ([V, D, secret]) => {
    const m = (id, ago, note, memo, shape, videoTitle = '영상') => ({ momentKey: newKey(), id, start: 1, hit: 2, end: 5, whole: false, out: false, note, memo, shape, vertical: false, videoTitle, at: Date.now() - ago * D });
    const ids = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd'];
    const a = await account.save({ name: '하나 트리', skin: 'mind', moments: [m(V, 0, '오늘 담은 것', '', ''), m(ids[0], 2, '이틀 전 하나', secret, '하트'), m(ids[1], 2, '이틀 전 둘', '', '하트')] });
    const b = await account.save({ name: '바다 트리', skin: 'mind', moments: [m(ids[2], 5, '가장 먼저', '', '하트'), m(ids[3], 40, '한참 전', '', '하트')] });
    await Store.load(); Space.draw(); return [a.key, b.key];
  }, [VIDEO, DAY_MS, SECRET]);
}
const tabTo = (p, name) => p.locator('#spaceBar .swap').first().locator('button', { hasText: name }).click();

test('#3215 담은 순간: 날짜별로 나오고 메모로 찾아지며, 찾는 글과 메모는 어떤 요청에도 실리지 않는다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p;
  await spaceOpen(dev); await plantDays(p);
  const sent = []; p.on('request', (r) => sent.push(r.method() + ' ' + decodeURIComponent(r.url()) + ' ' + (r.postData() || '')));
  await tabTo(p, '담은 순간');
  assert.deepEqual(await p.locator('.daySet h4 small').allTextContents(), ['1', '2', '1', '1'], '담은 날마다 묶인다');
  assert.equal(await p.locator('.dayShot').count(), 5); await everySize(p, '#space', '날짜별'); await p.setViewportSize({ width: 1366, height: 900 });
  await p.locator('.spFind input').fill('사과나무'); assert.deepEqual(await p.locator('#plots .mCard strong').allTextContents(), ['이틀 전 하나'], '메모로 찾는다');
  await p.locator('.spFind input').fill('바다 트리'); assert.deepEqual(await p.locator('#plots .mCard strong').allTextContents(), ['가장 먼저', '한참 전'], '트리 이름으로 찾는다');
  await p.locator('.spFind input').fill('없는말없는말'); assert.equal(await p.locator('.spNone').textContent(), '찾은 것이 없어요');
  await p.locator('.spFind input').fill(''); await p.locator('.spFindRow .line').click(); assert.deepEqual(await p.locator('#plots .mCard strong').allTextContents(), ['이틀 전 하나'], '[속마음]는 메모가 있는 순간만');
  await everySize(p, '#space', '메모만'); await p.setViewportSize({ width: 1366, height: 900 }); await p.locator('.spFindRow .line').click();
  const by = p.locator('#spaceBar .swap').nth(1).locator('button'); await by.nth(2).click(); assert.deepEqual(await p.locator('#plots .mCard strong').allTextContents(), ['가장 먼저', '오늘 담은 것', '이틀 전 둘', '이틀 전 하나', '한참 전'], '이름');
  await by.nth(1).click(); assert.equal((await p.locator('#plots .mCard strong').allTextContents())[0], '오늘 담은 것', '최근'); await by.nth(0).click();
  await p.waitForTimeout(400); assert.deepEqual(sent.filter((x) => /사과나무|바다 트리|아무도 모르는/.test(x)), [], '찾는 글과 메모가 나가지 않는다');
  // 서재의 [엮어 볼까?]: 느낌이 넷 넘게 모이면 새 트리를 만든다. 메모는 새 요청에 싣지 않는다.
  await tabTo(p, '내 트리'); await p.locator('.spSide .swap').last().locator('button').nth(1).click(); await p.locator('.spGhost', { hasText: '설렘 모음' }).click();
  await p.waitForFunction(() => location.pathname === '/v51/tree' && TreePage.tree?.name === '설렘 모음', null, { timeout: 20000 });
  assert.deepEqual(await p.evaluate(() => [TreePage.tree.moments.length, TreePage.tree.moments.some((m) => m.memo), TreePage.tree.open === true]), [4, false, false], '느낌 네 순간으로 나만 보는 트리가 생긴다');
  assert.deepEqual(sent.filter((x) => /사과나무|아무도 모르는/.test(x)), [], '엮을 때도 메모가 나가지 않는다');
  await press51(p, '#seeNext'); await p.locator('#treeBack').click(); await p.waitForFunction(() => !document.getElementById('space').hidden); await tabTo(p, '담은 순간'); await p.locator('.dayShot').last().click();
  await p.waitForFunction(() => TreePage.now?.note === '한참 전', null, { timeout: 15000 });
  assert.deepEqual(dev.errors, []);
});

test('#3215 최근 본: 이 기기에 회원마다 따로 남고, 회원이 바뀌면 보이지 않으며, 삭제하고 되돌릴 수 있다', SKIP, async (t) => {
  Down.show = true; t.after(() => { Down.show = false; });      // 화면에서 내린 [⋯] 안의 기능
  const { server, browser } = await begin(t, { moments: FEED }); await seedB(server);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p, sent = [];
  p.on('request', (r) => { if (r.method() !== 'GET') sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')); });
  await spaceOpen(dev); assert.equal(await p.locator('#spForget').count(), 1);
  const [a] = await plantDays(p); sent.length = 0;
  await dev.go('/v51/tree?t=' + SHARE_B); await p.waitForFunction(() => TreePage.tree && Recent.list().length === 1, null, { timeout: 15000 });
  await dev.go('/v51/tree?t=' + a); await p.waitForFunction(() => TreePage.tree?.mine && Recent.list().length === 2, null, { timeout: 15000 });
  await press51(p, '#seeNext'); await p.waitForFunction(() => Recent.list()[0].at === TreePage.tree.moments[1].momentKey);
  await spaceOpen(dev); await tabTo(p, '최근 본'); await p.locator('#plots .vCard').nth(1).waitFor();
  assert.deepEqual(await p.locator('#plots .vCard strong').allTextContents(), ['하나 트리', '무대에서 웃던 날'], '마지막에 본 것부터'); await everySize(p, '#space', '최근 본'); await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#plots .vCard').first().click(); await p.waitForFunction(() => TreePage.now?.note === '이틀 전 하나', null, { timeout: 15000 });      // 보던 순간부터
  assert.deepEqual(sent.filter((x) => /recent|최근 본/.test(x)), [], '최근 본 기록은 서버로 보내지 않는다');
  // 다른 회원으로 바뀌면 앞사람의 기록이 없다. 돌아오면 그대로 있다.
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-c', url: server.origin }]); await spaceOpen(dev);
  assert.deepEqual(await p.evaluate(() => [Store.nick !== 'tester_a', Recent.list(), !!document.querySelector('.ltEmpty')]), [true, [], true]);
  await dev.ctx.clearCookies(); await dev.go('/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up')); assert.deepEqual(await p.evaluate(() => [Store.nick, Recent.list()]), ['', []], '나가면 없다');
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]); await spaceOpen(dev); assert.equal(await p.evaluate(() => Recent.list().length), 2);
  await tabTo(p, '최근 본'); await p.locator('#spRecentMore').waitFor();
  await p.locator('#spRecentMore').click(); await p.locator('#spForget').click(); await p.locator('#ask[open]').waitFor(); assert.equal(await p.evaluate(() => Recent.list().length), 2, '묻는 동안에는 지우지 않는다');
  await p.locator('#askNo').click(); assert.equal(await p.evaluate(() => Recent.list().length), 2, '그만두면 그대로 남는다');
  await p.locator('#spRecentMore').click(); await p.locator('#spForget').click(); await p.locator('#askYes').click(); assert.equal(await p.evaluate(() => Recent.list().length), 0); assert.match(await p.locator('#toast').innerText(), /최근 본 기록을 삭제했어요/);
  await p.locator('#toast button').click(); assert.equal(await p.evaluate(() => Recent.list().length), 2, '되돌리기'); await p.locator('#spRecentMore').click(); await p.locator('#spForget').click(); await p.locator('#askYes').click();
  assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lt72.recent.'))), false, '남은 것이 없다'); assert.deepEqual(dev.errors, []);
});

test('#3215 [⋯]: 디자인에 없는 기능에 모두 닿고, 닫으면 [⋯]로 돌아온다', SKIP, async (t) => {
  Down.show = true; t.after(() => { Down.show = false; });      // 화면에서 내린 [⋯] 안의 기능
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p; await spaceOpen(dev); await plantDays(p);
  const more = p.locator('#spMore'), focus = () => p.evaluate(() => document.activeElement?.id);
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height }); await more.click(); await p.locator('#spMenu').waitFor();
    assert.deepEqual(await p.locator('#spMenu > :visible').allTextContents(), ['한꺼번에 정리', '내 재생목록', '보낸 이야기책', '최근 삭제', '북마크 가져오기', '러브트리 4.1'], width + ' 모아 둔 기능');
    assert.deepEqual(await layout(p, '#spMenu'), [], width + 'x' + height); await p.keyboard.press('Escape'); assert.equal(await p.locator('#spMenu').isVisible(), false); assert.equal(await focus(), 'spMore');
  }
  await p.setViewportSize({ width: 390, height: 844 });
  for (const [id, box] of [['spTidy', '#tdBox'], ['spLists', '#plBox'], ['spStory', '#storyMake'], ['careGo', '#care'], ['bringGo', '#bring']]) {
    await more.click(); await p.locator('#' + id).click(); await p.locator(box).waitFor({ timeout: 15000 }); assert.equal(await p.locator('#spMenu').isVisible(), false);
    await p.keyboard.press('Escape'); await p.locator(box).waitFor({ state: 'hidden' }); await p.waitForFunction(() => document.activeElement?.id === 'spMore', null, { timeout: 5000 });
  }
  await more.click(); assert.match(await p.locator('#spMenu .to41').getAttribute('href'), /\/v41\//); await p.mouse.click(20, 700); assert.equal(await p.locator('#spMenu').isVisible(), false, '밖을 누르면 닫힌다');
  await p.locator('#mixGo').click(); await p.waitForFunction(() => location.pathname === '/v51/mix'); assert.deepEqual(dev.errors, []);
});

test('#3215 홈: 줄의 차례 · 이어 보기 · 뜨는 순간 · 비슷한 순간, 자료가 없으면 줄이 없고 서버 요청이 늘지 않는다', SKIP, async (t) => {
  let ranks = null;
  const { server, browser } = await begin(t, { moments: FEED.map((m) => ({ ...m, title: '에이티즈 여상 직캠' })) }); await seedB(server);
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p, sent = [];
  await dev.ctx.route('**/api/community/ranks**', (r) => (ranks ? r.fulfill({ json: { items: ranks } }) : r.fulfill({ status: 503, json: {} })));
  const home = async () => { sent.length = 0; await dev.go('/v51/?lab=1'); await up(p); await oldHome(p); await p.waitForFunction(() => !document.getElementById('likesBar').hidden, null, { timeout: 15000 }); await p.locator('.keepShorts').waitFor({ state: 'attached' }); await p.waitForTimeout(300); };
  const lanes = () => p.evaluate(() => [...document.getElementById('flow').children].filter((e) => e.getClientRects().length).map((e) => e.id));
  p.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) sent.push(u.pathname + u.search); });
  // 트리가 없을 때: 담기 칸이 맨 위, 그다음 놀이 배너. 순위를 못 받으면 뜨는 순간 줄이 없다.
  await home(); assert.deepEqual(await lanes(), ['startCard', 'laneKeep', 'heroSlot', 'likesBar', 'laneForYou'], '트리가 없는 홈');
  assert.equal(await p.locator('#todayHero .heroDoor').count(), 0);
  // 배너: 놀이 메뉴의 놀이에서 날짜로 섞은 다섯. 이름은 작게, 소개는 크게. 같은 날에는 같은 차례다.
  const five = await p.evaluate(async () => { const { MENU, catalog, menuName } = await import('/v5/limone/arcade.js'), names = MENU.flatMap((x) => x[2]).map((id) => menuName(catalog.get(id))), s = Hero.slides; return [s.length, new Set(s.map((x) => x.name)).size, s.every((x) => names.includes(x.name) && x.title && x.title !== x.name), document.querySelector('#todayHero h1').textContent === s[0].title, document.querySelector('#todayHero .kicker span').textContent === s[0].name, s.map((x) => x.id).join()]; });
  assert.deepEqual(five.slice(0, 5), [5, 5, true, true, true]); await p.locator('#todayHero .heroDots button').nth(2).click(); assert.equal(await p.locator('#todayHero .kicker span').textContent(), await p.evaluate(() => Hero.slides[2].name));
  await home(); assert.equal(await p.evaluate(() => Hero.slides.map((x) => x.id).join()), five[5], '같은 날에는 같은 차례');
  await everySize(p, '#flow', '빈 홈'); await p.setViewportSize({ width: 1366, height: 900 });
  await p.locator('#startCard .yes').click(); await p.locator('#address').waitFor(); await p.evaluate(() => Composer.on && document.getElementById('close').click());
  const keys = await p.evaluate(async (V) => { const m = (id, note) => ({ momentKey: newKey(), id, start: 1, hit: 2, end: 5, whole: false, out: false, note, memo: '나만 보는 메모', shape: '하트', vertical: false, videoTitle: '에이티즈 여상 직캠' }); const t = await account.save({ name: '여상 트리', skin: 'mind', moments: [m(V, '하나'), m('aaaaaaaaaaa', '둘')] }); await Store.load(); return [t.key, ...Store.trees[0].moments.map((x) => x.momentKey)]; }, VIDEO);
  await dev.go('/v51/tree?t=' + keys[0]); await p.waitForFunction(() => TreePage.tree?.mine); await press51(p, '#seeNext'); await p.waitForFunction((k) => Recent.list()[0]?.at === k, keys[2]);
  ranks = [{ momentId: 'bb-moment-1', shareId: SHARE_B, hearts: 5 }, { momentId: keys[1], shareId: 'q'.repeat(24), hearts: 3 }, { momentId: 'not-here', shareId: 'z'.repeat(24), hearts: 2 }, { momentId: 'bb-moment-0', shareId: SHARE_B, hearts: 0 }];
  await home(); assert.deepEqual(await lanes(), ['laneKeep', 'likesBar', 'laneLike', 'laneNear', 'laneHot', 'laneForYou'], '줄의 차례');
  assert.deepEqual(await p.locator('#laneHot .vCard strong').allTextContents(), ['눈이 마주쳤어 1', '하나'], '순위의 차례 그대로, 모르는 순간은 지어내지 않는다');
  assert.equal(await p.locator('#laneKeep .byLovee').textContent(), 'tester_a', '이어 보기의 내 트리에는 내 이름이 붙는다');
  assert.equal(await p.locator('#laneKeep .goBar').evaluate((e) => e.style.getPropertyValue('--done')), '1.000'); assert.equal(await p.locator('#flow').innerText().then((s) => s.includes('나만 보는 메모')), false, '메모는 카드에 없다');
  const n = (re) => sent.filter((x) => re.test(x)).length; assert.ok(n(/\/api\/v5\/plays/) <= 2, '불러올 때 읽은 놀이 기록을 홈이 다시 묻지 않는다 ' + n(/plays/)); assert.equal(n(/community\/ranks/), 1); assert.equal(n(/api\/public\/moments/), 1); assert.equal(n(/community\/people/), 1);
  await everySize(p, '#flow', '홈'); await p.setViewportSize({ width: 1366, height: 900 });
  await p.locator('#laneKeep .vCard').last().click(); await p.waitForFunction(() => TreePage.now?.note === '둘', null, { timeout: 15000 });
  await p.setViewportSize({ width: 390, height: 844 }); await home(); assert.deepEqual(await lanes(), ['laneKeep', 'goShorts', 'likesBar', 'laneLike', 'laneTrees', 'laneNear', 'laneHot', 'laneForYou'], '휴대폰에는 쇼츠 한 줄과 내 트리 줄이 있다');
  // 취향 줄: 추천 트리까지 세어 다섯 그루가 넘으면 트리로 보인다. 추천 트리에는 표시가 붙는다.
  await p.evaluate(async (V) => { await account.save({ name: '정국 트리', skin: 'mind', moments: [{ momentKey: newKey(), id: V, start: 1, hit: 2, end: 5, whole: false, out: false, note: '셋', memo: '', shape: '', vertical: false, videoTitle: '방탄소년단 정국 직캠' }] }); }, VIDEO);
  await home(); await p.waitForFunction(() => SITE.trees.every((x) => !x.boardId || x.full), null, { timeout: 15000 }); await p.locator('#likes button', { hasText: '방탄소년단 정국' }).click(); assert.equal(await p.locator('#laneLikeName').textContent(), '방탄소년단 정국 · 다른 러비가 담은 트리');
  assert.deepEqual(await p.evaluate(() => { const c = [...document.querySelectorAll('#laneLike .vCard')]; return [c.length >= 5, c.every((x) => x.classList.contains('pile') && !x.querySelector('.pickTag'))]; }), [true, true]);
  // 심지 않은 놀이는 맨 아래에서 다시 찾는다.
  await p.evaluate(() => { Store.unplanted = () => [{ playId: 'p1', name: '세계 첫눈', result: '결과 글', characterId: 'wave', createdAt: new Date().toISOString(), local: false }]; Home.draw(); });
  await p.waitForFunction(() => !document.getElementById('laneUnplanted').hidden); assert.equal((await lanes()).at(-1), 'laneUnplanted', '안 심은 놀이는 맨 아래'); assert.match(await p.locator('#laneUnplanted').innerText(), /세계 첫눈/);
  assert.deepEqual(dev.errors.filter((e) => !/503/.test(e)), []);
});

test('#3215 나의 공간 아래: 그날 다시 · 내가 빠진 사람 · 모으는 사람, 누르면 그 사람의 기록 창이 열리고 메모는 나가지 않는다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p, SECRET = '아무도 모르는 자두나무', shown = (sel) => p.locator(sel).isVisible();
  await quiet(dev); await spaceOpen(dev); assert.deepEqual([await shown('#againRow'), await shown('#jnRow'), await shown('#pals')], [false, false, false], '자료가 없으면 줄이 없다');
  await p.evaluate(async ([V, memo]) => {
    const last = new Date(); last.setFullYear(last.getFullYear() - 1); const m = (id, at, note, memo, videoTitle) => ({ momentKey: newKey(), id, start: 1, hit: 2, end: 5, whole: false, out: false, note, memo, shape: '하트', vertical: false, videoTitle, at });
    await account.save({ name: '여상 트리', skin: 'mind', moments: [m(V, +last, '처음', memo, '에이티즈 여상 직캠'), m('aaaaaaaaaaa', Date.now(), '오늘', '', '에이티즈 여상 무대'), m('bbbbbbbbbbb', Date.now(), '노래', '', '아이유 라이브')] });
    await account.collect('yeosang', true); await Store.load();
  }, [VIDEO, SECRET]);
  await spaceOpen(dev); await p.locator('#pals .pal').waitFor(); await p.waitForTimeout(1200);      // 내 트리를 내 저장 칸에 맞추는 일이 끝난 뒤부터 센다
  const sent = []; p.on('request', (r) => sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')));
  assert.deepEqual([await p.locator('#againRow h2').innerText(), await p.locator('#againBody .yaCard b').allTextContents(), await p.locator('#againBody .yaCard em').allTextContents()], ['1년 전 오늘', ['“' + SECRET + '”'], ['여상 트리']], '지난해 오늘의 순간 하나, 그날 적은 말로');
  assert.deepEqual(await p.locator('#jnRow .jnFace b').allTextContents(), ['여상', '아이유'], '많이 담은 사람부터'); assert.deepEqual(await p.locator('#jnRow .jnFace small').allTextContents(), ['순간 2', '순간 1']); assert.match(await p.locator('.jnHead').innerText(), /^내가 빠진 사람\s*누르면 성적표가 나와요$/);
  await everySize(p, '#space', '나의 공간 아래'); await p.setViewportSize({ width: 1366, height: 900 });
  const box = p.locator('#journey'), title = () => p.locator('#journeyTitle').textContent();
  await oldRecord(p); await box.waitFor(); assert.match(await title(), /^여상이에게 빠진 36[67]일$/); assert.match(await p.locator('.jnTell').innerText(), /모두 2번 멈췄어\. 남긴 속마음은 1개\./);
  assert.deepEqual(await p.locator('.jnStrip i').evaluateAll((l) => l.map((e) => [e.parentNode.offsetHeight, getComputedStyle(e).fontStyle])), [[40, 'normal']], '느낌 띠'); assert.equal(await p.evaluate(() => [...document.querySelectorAll('.jnCol em')].reduce((n, e) => n + (+e.textContent || 0), 0)), 2, '달마다 막대의 합');
  assert.deepEqual(await p.locator('.jnActs button').allTextContents(), ['이야기로 보기', '자랑하기', '이 사람 순간 모으기', '내 최애끼리 비교'], '갈 곳이 없는 단추는 없다');
  await p.locator('.jnActs button', { hasText: '내 최애끼리' }).click(); await p.locator('.jnWho .jnFace').click(); assert.equal(await title(), '여상 · 아이유'); assert.equal(await p.locator('.jnTwo > section').count(), 2);
  await p.locator('.jnBack').click(); await p.locator('.jnBack').click(); assert.match(await title(), /빠진 36/); await p.keyboard.press('Escape'); await box.waitFor({ state: 'hidden' }); assert.equal(await p.evaluate(() => document.activeElement.classList.contains('jnFace')), true, '연 얼굴로 돌아온다');
  await oldRecord(p, 'all'); assert.equal(await title(), '내 통계'); assert.deepEqual(await p.locator('.jnWho .jnFace small').allTextContents(), ['2개', '1개']);
  for (const [width, height] of SIZES) { await p.setViewportSize({ width, height }); await p.locator('.jnWho .jnFace').first().click(); assert.deepEqual(await layout(p, '#journey'), [], '기록 창 ' + width); await p.locator('.jnBack').click(); } await p.setViewportSize({ width: 1366, height: 900 });
  await p.locator('.jnWho .jnFace').first().click(); await p.locator('.jnActs button', { hasText: '이 사람 순간 모으기' }).click(); await p.locator('#gather[open]').waitFor({ timeout: 15000 }); assert.equal(await p.locator('#gather .fpTile[aria-pressed=true]').count(), 1, '그 사람이 골라져 있다'); await p.keyboard.press('Escape'); await p.locator('#gather').waitFor({ state: 'hidden' });
  // [이야기로 보기]: 그 사람의 순간만으로 엮은 책이 열린다
  await oldRecord(p); await p.locator('.jnActs button', { hasText: '이야기로 보기' }).click(); await p.locator('#storyRead .st-cover').waitFor({ timeout: 15000 }); assert.match(await p.locator('#storyRead .stPickGo').innerText(), /여상 · 처음부터 · 2장면/); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('storyRead').open);
  // AI 창의 통계는 사람을 같은 셈에서 읽는다
  await p.evaluate(async () => { Ask51.open('big'); }); await p.locator('#askLog [data-k=look]').click(); await p.waitForFunction(() => /담은 순간 3개/.test(document.getElementById('askLog').innerText) && /여상 앞에서 2번/.test(document.getElementById('askLog').innerText)); await p.evaluate(() => Ask51.close());
  assert.deepEqual(sent.filter((x) => x.includes('자두나무')), [], '메모는 어떤 요청에도 없다');
  await p.locator('#againBody .yaCard').click(); await p.waitForFunction(() => TreePage.now?.note === '처음', null, { timeout: 15000 });
  await spaceOpen(dev); await p.locator('#pals .pal').click(); await p.waitForFunction(() => location.pathname === '/v51/p/yeosang'); assert.deepEqual(dev.errors, []);
});

test('#3215 폴더: 이 기기에 회원마다 따로, 트리는 그대로 두고 묶어 보며 폴더 안에서 옮겨도 다른 책의 차례는 그대로다', SKIP, async (t) => {
  Down.show = true; t.after(() => { Down.show = false; });      // 화면에서 내린 [⋯] 안의 기능
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p, sent = []; await spaceOpen(dev);
  await p.evaluate(async (V) => { for (const name of ['가', '나', '다']) await account.save({ name, skin: 'mind', moments: [{ momentKey: newKey(), id: V, start: 1, hit: 2, end: 5, whole: false, out: false, note: name, memo: '', shape: '', vertical: false, videoTitle: '영상' }] }); await Store.load(); Space.draw(); }, VIDEO);
  p.on('request', (r) => sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')));
  assert.equal(await p.locator('.spFolders').count(), 0, '폴더가 없으면 줄도 없다');
  await p.locator('#spTreeMore').click(); await p.locator('#spFolder').click(); await p.locator('.spAsk input').fill('비밀 폴더'); await p.keyboard.press('Enter');
  await p.locator('.spActs').waitFor(); assert.equal(await p.locator('#plots .ltEmpty').count(), 1, '빈 폴더'); await everySize(p, '#space', '빈 폴더');
  await p.locator('.spActs .line').first().click(); for (const name of ['가', '다']) await p.locator('.spPick .mineRow', { has: p.locator('b', { hasText: name }) }).click(); assert.deepEqual(await layout(p, '.spAsk'), []); await p.locator('.spAsk .yes').click(); await p.locator('#plots .plot[data-key]').nth(1).waitFor();
  const names = () => p.locator('#plots .plot[data-key] > strong').allTextContents().then((x) => x.sort()); assert.deepEqual(await names(), ['가', '다']); await everySize(p, '#space', '폴더'); await p.setViewportSize({ width: 390, height: 844 });
  // 서재에서 폴더 안의 두 책을 바꾼다
  await p.evaluate(async () => { const k = (n) => Store.trees.find((t) => t.name === n).key; await account.saveShelfOrder([k('가'), k('나'), k('다')]); });
  await p.locator('.spSide .swap').last().locator('button').nth(1).click(); await p.locator('.spSide .swap').first().locator('button').nth(3).click(); const book = p.locator('#plots .spBook[data-key]'); assert.equal(await book.count(), 2);
  await book.first().focus(); await p.keyboard.press('Alt+ArrowRight'); await p.waitForFunction(() => account.shelfOrder().map((k) => Store.trees.find((t) => t.key === k)?.name).join('') === '다나가');
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-c', url: server.origin }]); await spaceOpen(dev); assert.equal(await p.locator('.spFolders').count(), 0, '다른 회원에게는 없다');
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]); await spaceOpen(dev); await p.locator('.spFolders button').nth(1).click(); await p.locator('.spActs .line').nth(1).click();
  assert.equal(await p.locator('.spFolders').count(), 0); assert.equal(await p.evaluate(() => Store.trees.length), 3, '폴더를 삭제해도 트리는 그대로'); assert.deepEqual(sent.filter((x) => x.includes('비밀 폴더')), [], '폴더 이름은 나가지 않는다'); assert.deepEqual(dev.errors, []);
});

test('#3215 기록 창: 자주 쓴 말은 화면 안에서만 세고, 순간이 많아도 날마다와 달마다의 수가 맞는다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p; await quiet(dev); await spaceOpen(dev);
  await p.evaluate(async () => {
    const id = (n) => ('v' + n).padEnd(11, 'a'), m = (n, back, memo, title) => ({ momentKey: newKey(), id: id(n), start: 1, hit: 2, end: 5, whole: false, out: false, note: '', memo, shape: n % 3 ? '하트' : '별', vertical: false, videoTitle: title, at: Date.now() - back * 864e5 });
    await account.save({ name: '많은 트리', skin: 'mind', moments: Array.from({ length: 28 }, (_, n) => m(n, n % 20, n % 2 ? '여상 자두나무 앞에서 심쿵' : '', '에이티즈 여상 직캠 ' + n)) });
    await account.save({ name: '긴 트리', skin: 'mind', moments: [m(40, 200, '', '아이유 라이브'), m(41, 0, '', '아이유 콘서트')] }); await Store.load();
  });
  await spaceOpen(dev); await p.waitForTimeout(1200); const sent = []; p.on('request', (r) => sent.push(r.method() + ' ' + new URL(r.url()).pathname + ' ' + (r.postData() || '')));
  const sum = () => p.evaluate(() => [...document.querySelectorAll('.jnCol em')].reduce((n, e) => n + (+e.textContent || 0), 0));
  await oldRecord(p); await p.locator('.jnFacts').waitFor(); assert.match(await p.locator('.jnFacts').innerText(), /자주 쓴 말\s+자두나무, 앞에서, 심쿵/); assert.equal(/여상/.test(await p.locator('.jnFacts').innerText()), false, '이름은 말로 세지 않는다');
  assert.deepEqual([await p.locator('.jnCol').count(), await sum(), await p.locator('.jnDay').count()], [20, 28, 14], '날마다 스무 칸, 그날그날은 열네 날씩'); await p.locator('.jnMore').click(); assert.deepEqual([await p.locator('.jnDay').count(), await p.locator('.jnMore').isVisible()], [20, false]);
  await p.keyboard.press('Escape'); await oldRecord(p, 1); await p.locator('.jnFacts').waitFor(); assert.equal(await p.locator('#journey h3').nth(1).textContent(), '달마다'); assert.equal(await sum(), 2);
  await p.locator('#journey .jnRow').first().click(); await p.waitForFunction(() => location.pathname === '/v51/tree' && TreePage.now?.videoTitle === '아이유 라이브', null, { timeout: 15000 });
  assert.deepEqual(sent.filter((x) => /자두나무|심쿵/.test(x)), [], '메모와 자주 쓴 말은 어떤 요청에도 없다'); assert.deepEqual(dev.errors, []);
});

test('#3213 기록 창의 러비들 사이에서 나는: 공개한 순간으로 견주고, 사람 번호 말고는 아무것도 보내지 않으며, 직접 적은 이름은 묻지 않는다', SKIP, async (t) => {
  const { server, browser } = await begin(t), DAY = 864e5;
  const plant = async (id, n) => {      // 손님 화면 없이 공개 트리를 심는다
    const moments = Array.from({ length: n }, (_, i) => ({ id: id + '-m' + i, url: 'https://www.youtube.com/watch?v=' + ('v' + id.at(-1) + i).padEnd(11, 'a'), title: '에이티즈 여상 직캠', startSeconds: 1, endSeconds: 9, note: '', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: new Date(Date.now() - (n - i) * DAY).toISOString(), parentId: i ? id + '-m0' : null }));
    const res = await fetch(server.origin + '/api/workspace', { method: 'PATCH', headers: { cookie: 'lt5test=' + id, origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: 0, clientKey: 'seed-' + id, expectedSubject: id, trees: { upsert: [{ id: 'tree-' + id, subject: '나', title: '트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments }], remove: [] } }) });
    assert.equal(res.status, 200); await server.publish({ subjectId: id, treeId: 'tree-' + id, shareId: 'share' + id.replace(/\W/g, '').padEnd(20, 'x') });
  };
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p, box = p.locator('.rvBox'); await quiet(dev); await spaceOpen(dev);
  await p.evaluate(async () => {
    const m = (n, videoTitle, people) => ({ momentKey: newKey(), id: ('w' + n).padEnd(11, 'a'), start: 1, hit: 2, end: 5, whole: false, out: false, note: '', memo: n ? '' : '아무도 모르는 자두나무', shape: '하트', vertical: false, videoTitle, at: Date.now() - n * 864e5, ...(people ? { people } : {}) });
    const own = Folks.add('동네 친구'); await account.save({ name: '여상 트리', skin: 'mind', moments: [m(0, '에이티즈 여상'), m(1, '에이티즈 여상'), m(2, '에이티즈 여상'), m(3, '우리끼리', [own])] }); await Store.load();
  });
  await spaceOpen(dev); await p.waitForTimeout(1200); const sent = []; p.on('request', (r) => sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')));
  const open = (n) => oldRecord(p, n), shut = async () => { await p.keyboard.press('Escape'); await p.locator('#journey').waitFor({ state: 'hidden' }); };
  await open(0); await box.waitFor(); assert.match(await box.innerText(), /여상이 러비들 사이에서 나는\s+공개한 트리가 있는 다른 여상이 러비가 아직 없어\. 둘이 더 모이면 순위가 열려\./); assert.equal(await box.locator('.rvRow,.rvTop').count(), 0, '지어낸 수가 없다'); await shut();
  await plant('subject-b', 5); await plant('subject-c', 2); await plant('subject-d', 1);
  await p.reload(); await spaceOpen(dev); await open(0); await box.waitFor();
  // 별명이 없는 사람(c, d)은 세지 않는다
  assert.match(await box.innerText(), /아직 한 명이야/); await shut();
  await p.route('**/api/community/person-fans*', (r) => r.fulfill({ json: { others: 3, rows: { days: [9, 5, 1], grow: [], n: [5, 2, 1], notes: [0, 0, 0], likes: [4, 0, 0], fans: [2, 0, 0] }, me: { likes: 0, fans: 1 }, top: [{ handle: 'tester_b', n: 5 }, { handle: 'tester_c', n: 2 }] } }));
  await p.reload(); await spaceOpen(dev); await open(0); await box.waitFor();
  assert.equal(await box.locator('.rvSay').innerText(), '4명 가운데 글을 가장 많이 남긴 러비야!');
  assert.deepEqual((await box.locator('.rvRow').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), ['빠진 지 3일째 3등', '30개를 모으기까지 아직 27개 남았어', '담은 순간 3개 2등', '남긴 글 1개 1등', '받은 공감 0개 아직', '팔로워 1명 2등']);
  assert.equal(await box.locator('.rvAim').innerText(), '순간 3개만 더 담으면 한 계단 올라가'); assert.deepEqual(await box.locator('.rvTop button').evaluateAll((l) => l.map((b) => [...b.querySelectorAll('span,small')].map((x) => x.textContent).join(' '))), ['tester_b 5개', 'tester_c 2개']);
  for (const [width, height] of SIZES) { await p.setViewportSize({ width, height }); await box.scrollIntoViewIfNeeded(); assert.deepEqual(await layout(p, '#journey'), [], '순위 ' + width); } await p.setViewportSize({ width: 1366, height: 900 }); await shut();
  const before = sent.filter((x) => x.includes('person-fans')).length; await open(0); await box.waitFor(); await shut(); assert.equal(sent.filter((x) => x.includes('person-fans')).length, before, '1분 안에 다시 열면 묻지 않는다');
  await open(1); await p.locator('.jnFacts').waitFor(); await p.waitForTimeout(300); assert.equal(await box.count(), 0); assert.deepEqual([...new Set(sent.filter((x) => x.includes('person-fans')).map((x) => x.split('/api/')[1]))], ['community/person-fans?person=yeosang '], '번호 하나만 보낸다');
  assert.deepEqual(sent.filter((x) => /자두나무|동네 친구/.test(x)), [], '메모와 직접 적은 이름은 나가지 않는다'); await shut();
  await open(0); await box.locator('.rvTop button').first().click(); await p.waitForFunction(() => location.pathname === '/v51/lovee' && /tester_b/.test(location.search)); assert.deepEqual(dev.errors, []);
});

test('#3376 11판 나의 공간: 메뉴 아래의 차례가 디자인과 같고, 트리를 골라 이어 보며, 디자인에 없는 단추는 없다', SKIP, async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366 }), p = dev.p; await quiet(dev); await spaceOpen(dev);
  await p.evaluate(async (V) => {
    const last = new Date(); last.setFullYear(last.getFullYear() - 1); const m = (id, at, title) => ({ momentKey: newKey(), id, start: 1, hit: 2, end: 5, whole: false, out: false, note: '한마디 ' + id.slice(0, 2), memo: '', shape: '하트', vertical: false, videoTitle: title, at });
    await account.save({ name: '첫 트리', skin: 'mind', moments: [m(V, +last, '에이티즈 여상 직캠'), m('aaaaaaaaaaa', Date.now(), '에이티즈 여상 무대')] }); await account.save({ name: '둘째 트리', skin: 'mind', moments: [m('bbbbbbbbbbb', Date.now(), '바다 영상'), m('ccccccccccc', Date.now(), '산 영상'), m('ddddddddddd', Date.now(), '강 영상')] });
    await account.collect('yeosang', true); await Store.load();
  }, VIDEO);
  await spaceOpen(dev); await p.locator('#spFun11').waitFor(); await p.locator('#pals .pal').waitFor();
  const order = () => p.evaluate(() => [...document.querySelectorAll('#space > *')].filter((e) => e.getClientRects().length && getComputedStyle(e).position !== 'fixed' && !e.classList.contains('nudge9')).map((e) => e.id || e.className || e.tagName.toLowerCase()));
  assert.deepEqual(await order(), ['header', 'spFun11', 'againRow', 'jnHead', 'jnRow', 'spaceBar', 'plots', 'pals']);
  for (const q of ['#spMore', '#spGather', '#plots .spVis']) assert.equal(await p.locator(q).first().isVisible().catch(() => false), false, q + ' 는 화면에 없다');
  for (const [name, say] of [['담은 순간', '내 트리에 든 순간을 모두 펼친 것. 누르면 그 트리에서 나와요'], ['최근 본', '담지 않아도 내가 본 것. 이 기기에만 남아요'], ['내 트리', '순간을 엮어 만든 것']]) { await p.locator('#spaceBar .swap').first().getByRole('button', { name, exact: true }).click(); assert.equal(await p.locator('.spWhat').innerText(), say); }
  // 트리 골라서 재생: 모두 골라져 있고, 뺀 트리의 순간은 나오지 않으며, 고른 것은 다음에도 그대로다
  await p.locator('#mixGo').click(); const box = p.locator('dialog.ptBox[open]'); await box.waitFor(); assert.equal(await box.locator('.ptSay').innerText(), '트리 2그루 · 영상 5개를 이어서 봐요');
  await everySize(p, 'dialog.ptBox', '트리 골라서 재생'); await p.setViewportSize({ width: 1366, height: 900 });
  await box.locator('.line.small').click(); assert.deepEqual([await box.locator('.ptSay').innerText(), await box.locator('.ptRow .yes').isDisabled()], ['볼 트리를 골라 주세요', true]);
  await box.locator('.ptOne', { hasText: '둘째 트리' }).click(); assert.equal(await box.locator('.ptSay').innerText(), '트리 1그루 · 영상 3개를 이어서 봐요'); await box.locator('.ptRow .line').click();
  await p.waitForFunction(() => location.pathname === '/v51/reel' && Reel.list.length === 3, null, { timeout: 15000 }); assert.deepEqual(await p.evaluate(() => [...new Set(Reel.list.map((x) => x.t.name))]), ['둘째 트리']);
  await spaceOpen(dev); await p.locator('#mixGo').click(); await box.waitFor(); assert.deepEqual(await box.locator('.ptOne[aria-pressed=true] b').allTextContents(), ['둘째 트리']); await p.keyboard.press('Escape'); await box.waitFor({ state: 'detached' }); await p.waitForFunction(() => document.activeElement?.id === 'mixGo');
  // 내린 [최근 삭제]는 설정의 [안전]에서 연다
  await p.locator('#meGo').click(); await p.locator('#mine .mnLi', { hasText: '설정' }).click(); await p.locator('#mine .mnLi[data-set=safe], #mine .mnLi', { hasText: '안전' }).first().click(); const turnTo = p.locator('#mine .mnLi', { hasText: '최근 삭제' }); await turnTo.waitFor({ state: 'attached' }); for (let i = 0; i < 4 && !await turnTo.isVisible(); i++) await p.locator('#mine .mnFoot .mnNext').click(); await turnTo.click({ timeout: 5000 }); await p.locator('#care[open]').waitFor({ timeout: 15000 });
  await p.keyboard.press('Escape'); await everySize(p, '#space', '새 차례의 나의 공간'); assert.deepEqual(dev.errors, []);
});
