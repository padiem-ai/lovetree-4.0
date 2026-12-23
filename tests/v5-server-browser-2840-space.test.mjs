// #2840 (2 연결) 러브트리 5.1 화면 시험 — 나의 공간.
// 화면 시험 칸을 나눠 둔다: 이 파일은 5.1 나의 공간이 390·1366 에서 열리고 콘솔 오류가 없는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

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
    if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue;
    const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), grown = a.content !== 'none' && a.position === 'absolute', name = (e.id || e.className) + ' ' + e.textContent.slice(0, 12);
    if (Math.max(r.width, grown ? parseFloat(a.width) || 0 : 0) < 43.5 || Math.max(r.height, grown ? parseFloat(a.height) || 0 : 0) < 43.5) bad.push('작다 ' + name);
    let rolls = false;
    for (let q = e.parentElement; q && q !== root; q = q.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(q).overflowX)) rolls = true;
    if (!rolls && (r.left < -1 || r.right > innerWidth + 1)) bad.push('밖 ' + name);
    if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 2) bad.push('잘림 ' + name);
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
const askOpen = (p) => p.waitForFunction(() => !document.getElementById('capSay').hidden && !document.getElementById('detail').hidden, null, { timeout: 15000 });
const pressed = (p) => p.locator('#pick button[aria-pressed=true]').count();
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

test('#3063 5.1 손님이 [나의 공간]을 누르면 가입 창, 들어오면 나의 공간이고 첫 화면은 담는 길이다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  await p.goto(server.origin + '/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up'));
  await p.locator('#menu [data-do=space]').click();
  assert.deepEqual(await p.evaluate(() => [document.getElementById('join').open, document.getElementById('space').hidden]), [true, true], '가입 창이 나오고 나의 공간은 아직 없다');
  await p.locator('#join [data-who]').first().click(); await up(p); await p.locator('#spStart').waitFor();
  assert.equal(new URL(p.url()).pathname, '/v51/space', '들어온 뒤 나의 공간');
  assert.deepEqual(await p.evaluate(() => [document.querySelector('.spName').textContent, document.getElementById('spShelf').hidden, document.getElementById('spBar').hidden, document.querySelectorAll('#spStart .spWay').length]), ['tester_a', true, true, 2], '빈 책장 대신 담는 두 길');
  await everySize(p, '#space', '빈 나의 공간');
  await p.locator('#spStart .spWay').nth(1).click(); await p.locator('#bring').waitFor();
  await p.keyboard.press('Escape'); await p.locator('#bring').waitFor({ state: 'hidden' });
  await p.locator('#spStart .spWay').first().click(); await p.locator('#address').waitFor();
});

test('#3063 5.1 담은 뒤 느낌: 채워 두지 않고, 안 고르면 빈 값, 고르면 그 느낌이 서버에 남는다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await spaceOpen(dev); await p.locator('#spStart .spWay').first().click(); await typeLink(p);
  await p.locator('#whole').click(); await askOpen(p);
  assert.equal(await pressed(p), 0, '미리 고른 느낌이 없다');
  assert.equal(await p.locator('#save').textContent(), '건너뛰기');
  assert.deepEqual(await stored(server), [{ note: '', shape: '' }], '묻기 전에 이미 담겼고 느낌은 빈 값이다');
  await everySize(p, '#composer', '담은 뒤 느낌');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#save').click(); await p.waitForFunction(() => document.getElementById('detail').hidden);
  assert.deepEqual(await stored(server), [{ note: '', shape: '' }], '건너뛰어도 그대로');
  // 구간으로 담을 때도 채워 두지 않는다. 설렘은 고른 때에만 하트다.
  await p.waitForFunction(() => !document.getElementById('tap').disabled); await p.locator('#tap').click();
  assert.equal(await pressed(p), 0, '[여기] 에서도 미리 고르지 않는다');
  await everySize(p, '#composer', '구간 고르기');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#pick button').first().click(); await p.locator('#sentence').fill('여기서 멈췄어');
  await p.locator('#save').click(); await p.waitForFunction(() => document.getElementById('detail').hidden);
  const rows = await stored(server);
  assert.deepEqual(rows.map((r) => r.note), ['', '여기서 멈췄어']);
  assert.equal(rows[0].shape, '', '먼저 담은 순간은 고르지 않은 채다');
  assert.ok(rows[1].shape, '설렘을 고른 순간은 표식이 있다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 담지 못하면 사실대로 알리고 [다시 시도], 고른 느낌과 글은 남고 두 번 담기지 않는다', SKIP, async (t) => {
  let broken = false;
  const { server, browser } = await begin(t, { fail: (path, method) => broken && method !== 'GET' && (path.startsWith('/api/workspace') || path === '/api/v5/tree-extras') ? 503 : 0 });
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await spaceOpen(dev); await p.locator('#spStart .spWay').first().click(); await typeLink(p);
  broken = true; await p.locator('#whole').click();
  await p.locator('#capWhy button').waitFor({ timeout: 20000 });
  assert.match(await p.locator('#capWhy').innerText(), /담지 못했어요/);
  assert.deepEqual(await stored(server), []);
  assert.deepEqual(await layout(p, '#composer'), []);
  broken = false; await p.locator('#capWhy button').click(); await askOpen(p);
  assert.equal((await stored(server)).length, 1, '다시 시도로 하나만 담겼다');
  await p.locator('#pick button').nth(3).click(); await p.locator('#sentence').fill('쓰던 글');
  broken = true; await p.locator('#save').click(); await p.locator('#capWhy button').waitFor({ timeout: 20000 });
  assert.deepEqual([await p.locator('#sentence').inputValue(), await pressed(p)], ['쓰던 글', 1], '글과 느낌이 남았다');
  broken = false; await p.locator('#capWhy button').click(); await p.waitForFunction(() => document.getElementById('detail').hidden);
  const rows = await stored(server);
  assert.equal(rows.length, 1); assert.equal(rows[0].note, '쓰던 글'); assert.ok(rows[0].shape);
});

test('#3063 5.1 나의 공간: 머리 · 책장 · 이어 담기 · 오늘 담은 것', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  await seedB(server);
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p;
  await spaceOpen(dev);
  await p.evaluate(async (V) => {
    for (const [name, n] of [['가 트리', 1], ['아주 길고 긴 이름이 붙은 트리는 어디서 잘릴까요', 3], ['나 트리', 2]]) await account.save({ name, skin: 'mind', moments: Array.from({ length: n }, (_, i) => ({ momentKey: newKey(), id: V, start: i, hit: i + 1, end: i + 3, whole: false, out: false, note: '순간' + i, memo: '', shape: '', vertical: false, videoTitle: '영상' })) });
    await account.follow('tester_b', true); await Store.load(); Space.draw();
  }, VIDEO);
  await p.waitForFunction(() => [...document.querySelectorAll('.spCount strong')].map((e) => e.textContent).join() === '0,1');
  await everySize(p, '#space', '내 트리');
  await p.locator('#spBar .swap').first().locator('button').nth(1).click();
  assert.equal(await p.locator('#spShelf .spBook').count(), 3); assert.equal(await p.locator('#plots').isVisible(), false);
  await p.locator('.spSort button').nth(2).click();
  assert.deepEqual(await p.locator('.spBook small').allTextContents(), ['순간 3', '순간 2', '순간 1'], '많은 순');
  await everySize(p, '#space', '책장');
  await p.locator('.spCount').nth(1).click(); await p.locator('#spFolk .spRow').waitFor();
  assert.equal(await p.evaluate(() => document.getElementById('spFolk').contains(document.activeElement)), true, '초점이 창 안으로');
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => document.activeElement === document.querySelectorAll('.spCount')[1]), true, '연 단추로');
  // 이어 담기: 고른 트리에 담기고 새 트리가 생기지 않는다. 처음 담은 것과 더 담은 것을 서버의 때로 가른다.
  await p.waitForTimeout(1200); await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => Composer.open());
  await p.locator('#capInto button', { hasText: '가 트리' }).click();
  assert.equal(await p.locator('#capInto button', { hasText: '가 트리' }).getAttribute('aria-pressed'), 'true');
  await everySize(p, '#composer', '이어 담기'); await p.setViewportSize({ width: 390, height: 844 });
  await typeLink(p); await p.locator('#whole').click(); await askOpen(p); await p.locator('#save').click(); await p.locator('#close').click();
  const now = await p.evaluate(async () => { await Store.load(); return Store.trees.map((t) => [t.name, t.moments.length, Newly.of(t).length]).sort(); });
  assert.deepEqual(now, [['가 트리', 2, 1], ['나 트리', 2, 0], ['아주 길고 긴 이름이 붙은 트리는 어디서 잘릴까요', 3, 0]]);
  const key = await p.evaluate(() => Store.trees.find((t) => t.name === '가 트리').key);
  await dev.go('/v51/tree?t=' + key); await p.locator('#seeNew').waitFor();
  assert.equal(await p.locator('#seeNew').textContent(), '오늘 담은 것 1');
  assert.deepEqual(dev.errors, []);
});

test('#3063 5.1 러비 한 명: 트리 · 멈춘 장면 · 팔로우 · 차단, 메모가 없으면 없다고 하고 못 읽으면 그렇게 말한다', SKIP, async (t) => {
  let broken = '';
  const { server, browser } = await begin(t, { moments: FEED, fail: (path) => broken && path.startsWith(broken) ? 503 : 0 });
  await seedB(server);
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p, memo = p.locator('#loveePage .loMemo');
  broken = '/api/v5/tree-extras'; await dev.go('/v51/lovee?n=tester_b'); await up(p); await memo.locator('button').waitFor();
  assert.match(await memo.innerText(), /확인하지 못했어요/, '못 읽은 것을 없다고 하지 않는다');
  broken = ''; await memo.locator('button').click(); await p.waitForFunction(() => document.querySelector('.loMemo')?.textContent === '공개한 메모가 없어요');
  assert.equal(await p.locator('#loveePage h1').textContent(), 'tester_b');
  assert.equal(await p.locator('.loBody .loCard').count(), 1);
  await everySize(p, '#loveePage', '러비 트리');
  await p.locator('.loTabs button').nth(1).click(); assert.equal(await p.locator('.loScene').count(), 2);
  await everySize(p, '#loveePage', '러비 장면'); await p.setViewportSize({ width: 1366, height: 900 });
  const follow = p.locator('.loFollow button').first(); await follow.click();
  await p.waitForFunction(() => document.querySelector('.loFollow button').getAttribute('aria-pressed') === 'true');
  assert.match(await p.locator('.loCounts').textContent(), /팔로워 1/);
  // 남의 트리에는 '오늘 담은 것'이 없고 더 담은 때도 오지 않는다
  await p.locator('.loScene .loCard').first().click(); await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree);
  assert.deepEqual(await p.evaluate(() => [document.getElementById('seeNew').hidden, TreePage.tree.moments.some((m) => 'put' in m)]), [true, false]);
  await p.locator('#treeWho .whoGo').click(); await p.locator('.loveeTop').waitFor();
  broken = '/api/public/people'; await dev.go('/v51/lovee?n=tester_b'); await p.locator('.loTrouble button').waitFor();
  broken = ''; await p.locator('.loTrouble button').click(); await p.locator('.loveeTop').waitFor();
  await dev.go('/v51/lovee?n=nobody_here'); await p.locator('.loAlone').waitFor(); await p.waitForFunction(() => /볼 수 있는 러비가 아니에요/.test(document.querySelector('.loAlone')?.textContent || ''));
  await dev.go('/v51/lovee?n=tester_b'); await p.locator('.loveeTop').waitFor();
  await p.locator('.loveeTop .sfDots').click(); await p.locator('#safe').getByRole('button', { name: /^차단/ }).click(); await p.locator('#ask .yes').click();
  await p.waitForFunction(() => /가려 둔 러비예요/.test(document.querySelector('.loAlone')?.textContent || ''));
  assert.equal(await p.locator('#loveePage .loCard').count(), 0, '차단하면 그 러비의 것이 바로 사라진다');
});

test('#3063 5 의 담기는 그대로다: 하트를 먼저 골라 두고 5.1 의 자리는 없다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await dev.go('/v5/space'); await up(p); await p.evaluate(() => Composer.open()); await typeLink(p); await p.locator('#tap').click();
  assert.deepEqual(await p.evaluate(() => [!!document.getElementById('capSay'), !!document.getElementById('spMe'), !!document.getElementById('seeNew'), document.querySelector('#pick button').getAttribute('aria-pressed')]), [false, false, false, 'true']);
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
  await p.locator('#seeTalk').click();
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
  await a.go('/v51/moments');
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
  await b.p.locator('#seeTalk').click();
  await b.p.waitForFunction(() => {
    const side = document.getElementById('sidePanel');
    return side && side.textContent.includes('가릴 부모') && side.textContent.includes('함께 가릴 답글') && side.textContent.includes('차단할 댓글');
  }, null, { timeout: 15000 });
  await b.p.locator('#sidePanel .talks li', { hasText: '가릴 부모' }).locator('.sfDots').click();
  await b.p.locator('#safe .sfRow').first().click();
  await b.p.locator('#safe .sfWhy button', { hasText: '스팸' }).click();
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
