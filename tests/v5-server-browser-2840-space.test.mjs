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

test('#3115 5.1 앱으로 설치: 매니페스트·서비스 워커가 /v51/이고 설치 단추가 브라우저 설치를 부른다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  const dev = await device(browser, server.origin, { width: 390 }), p = dev.p;
  await dev.go('/v51/'); await up(p);
  assert.deepEqual(await p.evaluate(() => ({ manifest: document.querySelector('link[rel=manifest]')?.getAttribute('href'), theme: document.querySelector('meta[name=theme-color]')?.content })), { manifest: '/v51/manifest.webmanifest', theme: '#040407' });
  const assets = await p.evaluate(async () => {
    const mr = await fetch('/v51/manifest.webmanifest'), m = await mr.json(), sr = await fetch('/v51/sw.js');
    return { ms: mr.status, start: m.start_url, scope: m.scope, icons: m.icons.map((i) => i.sizes), ss: sr.status, sw: await sr.text() };
  });
  assert.equal(assets.ms, 200); assert.equal(assets.start, '/v51/'); assert.equal(assets.scope, '/v51/');
  assert.deepEqual(assets.icons.sort(), ['192x192', '512x512']);
  assert.equal(assets.ss, 200); assert.match(assets.sw, /addEventListener\('install'/);
  await p.waitForFunction(async () => { try { return (await navigator.serviceWorker.getRegistrations()).some((r) => r.scope.endsWith('/v51/')); } catch { return false; } }, null, { timeout: 15000 });
  await p.evaluate(() => {
    window.__prompted = 0;
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__prompted += 1; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor();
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
  await dev.go('/v51/lovee?n=tester_b'); await up(p); await p.locator('.loveeTop').waitFor({ timeout: 20000 });
  await p.locator('.loTabs button').nth(1).click();
  await p.waitForFunction(() => document.querySelectorAll('#loveePage .loScene').length === 24, null, { timeout: 10000 });
  assert.ok(urls.some((u) => u.includes('/api/public/people/tester_b/moments?limit=24')), '첫 쪽을 사람 순간 길로 묻는다');
  await p.locator('.loMore').click();
  await p.waitForFunction(() => document.querySelectorAll('#loveePage .loScene').length === 35, null, { timeout: 10000 });
  assert.ok(urls.some((u) => u.includes('cursor=')), '이어 받기 표식을 보낸다');
  assert.equal(await p.locator('.loMore').count(), 0, '다 받으면 더 보기가 없다');
  const titles = await p.locator('#loveePage .loScene strong').allTextContents();
  assert.equal(titles.length, 35); assert.equal(new Set(titles).size, 35, '중복 없음');
  assert.equal(titles.includes('무대 35'), true, '30개를 넘는 순간도 보인다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});

test('#3115 같은 노래를 담은 다른 러비: 공개 순간 정보에서 이어 보고 가린 트리는 뺀다', SKIP, async (t) => {
  const SHARE = 'share' + 'A'.repeat(20), OTHER = 'share' + 'B'.repeat(20), HIDDEN = 'share' + 'H'.repeat(20);
  const songTag = '노래:Super Shy';
  const { server, browser } = await begin(t, { moments: [{ id: 'song-m1', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '같은 노래 무대', note: '한마디', startSeconds: 1, endSeconds: 5, owner: { handle: 'tester_a' }, keywords: [songTag] }] });
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p, calls = [];
  await server.communityRepo.upsertViewerHide({ productId: 'lovetree', subjectId: 'subject-a', kind: 'tree', itemId: HIDDEN, title: '가린 트리', hiddenAt: new Date().toISOString() });
  await p.route('**/api/public/tag-moments**', (route) => {
    calls.push(route.request().url());
    return route.fulfill({ json: { tag: songTag, items: [
      { shareId: OTHER, link: '/t/' + OTHER, treeTitle: '다른 러비 트리', title: '다른 러비 무대', url: '', thumbnail: '', date: '2026-12-20', aiTester: false },
      { shareId: HIDDEN, link: '/t/' + HIDDEN, treeTitle: '가린 트리', title: '가린 무대', url: '', thumbnail: '', date: '2026-12-19', aiTester: false }
    ] } });
  });
  await dev.go('/v51/reel'); await up(p);
  await p.waitForFunction(() => typeof Reel === 'object' && Reel.now?.m?.momentKey === 'song-m1', null, { timeout: 15000 });
  await p.locator('#rlInfo').click();
  await p.waitForFunction(() => document.querySelectorAll('#rlPanel .fanRow').length === 1, null, { timeout: 8000 });
  assert.ok(calls.some((u) => u.includes('/api/public/tag-moments?tag=' + encodeURIComponent(songTag))), '노래 꼬리표로 다른 러비를 묻는다');
  const box = await p.locator('#rlPanel .fanBox').innerText();
  assert.match(box, /같은 노래를 담은 다른 러비/);
  assert.match(await p.locator('#rlPanel .fanRow').innerText(), /다른 러비 무대/);
  assert.equal(box.includes('가린 무대'), false, '가린 트리는 빠진다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});
