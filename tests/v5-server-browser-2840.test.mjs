// #2840 (2 연결): 러브트리 5 화면을 4.x 서버 규칙(시험 서버)에 붙여 headless 로 돈다.
// 로그인 → 담기 창에서 링크 담기 → 서버 워크스페이스에 4.1 형식으로 저장 → 같은 계정의 4.1 화면에 같은 트리 → 로그아웃.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// 빌드한 것이 있으면 배포와 같은 dist 로, 없으면 public 으로 돈다(/v5/ 는 어느 쪽이든 같은 파일이다).
const SITE = existsSync(ROOT + 'dist/v5/index.html') ? ROOT + 'dist' : ROOT + 'public';
const VIDEO = 'dQw4w9WgXcQ';
const REQUIRE = process.env.LT_2840_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

async function page(browser, origin, { width = 1440, theme = 'dark' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  await ctx.addInitScript((value) => { try { localStorage.setItem('lt72.theme', value); } catch {} }, theme);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
}
const nick = (p) => p.evaluate(() => Store.nick);

test('#2840 2 연결 화면: 4.x 로그인으로 들어가 링크를 담으면 4.1 이 읽는 같은 트리가 생기고, 로그아웃하면 나간다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors, go } = await page(browser, server.origin);

  await go('/v5/');
  await p.waitForFunction(() => typeof Store === 'object' && account.server() === true, null, { timeout: 20000 });
  assert.equal(await nick(p), '', '로그인 전');
  // 로그인 단추 → 4.x 로그인(시험 서버는 바로 쿠키를 세우고 /v5/ 로 돌려보낸다).
  await p.evaluate(() => LT.login());
  await p.locator('#join [data-who]').first().click();
  await p.waitForURL(/\/v5\/$/);
  await p.waitForFunction(() => Store.nick === 'tester_a', null, { timeout: 20000 });
  assert.ok(server.calls.some((c) => c.path === '/auth/login' && c.next === '/v5/'), '4.x 로그인을 거쳤다');

  // 담기 창: 유튜브 링크를 붙이고 통째로 담는다(영상이 막혀도 통째로 담기는 열린다).
  await p.locator('#menu [data-do=add]').click();
  await p.locator('#address').fill(`https://www.youtube.com/watch?v=${VIDEO}`);
  await p.waitForFunction(() => !document.getElementById('whole').disabled, null, { timeout: 30000 });
  await p.locator('#whole').click();
  await p.waitForFunction(() => Store.trees.length === 1, null, { timeout: 20000 });
  const row = await server.workspace('subject-a');
  assert.ok(row, '서버에 저장됐다');
  assert.doesNotThrow(() => validateState(row.doc), '4.1 검사를 통과한다');
  const saved = row.doc.trees.find((x) => x.moments.some((m) => m.url.includes(VIDEO)));
  assert.ok(saved, '담은 링크가 순간이 됐다');
  await p.locator('#done').click();
  await p.waitForURL(/\/v5\/tree\?t=/);
  assert.equal(new URL(p.url()).searchParams.get('t'), saved.id, '담은 트리로 간다');

  // 같은 계정으로 4.1 을 열면 같은 트리가 보인다(같은 워크스페이스).
  const ws = await p.evaluate(async () => (await fetch('/api/workspace?features=bound-writes').then((r) => r.json())).state.trees.map((x) => x.id));
  assert.deepEqual(ws, [saved.id]);

  // 로그아웃: 4.x 로그아웃을 부르고 대문으로 간다.
  await p.evaluate(() => document.querySelector('[data-do=me]').click());
  await p.locator('#leave').click();
  await p.waitForFunction(() => Store.nick === '', null, { timeout: 20000 });
  assert.ok(server.calls.some((c) => c.path === '/auth/logout'));
  assert.equal(await p.evaluate(() => fetch('/api/account').then((r) => r.status)), 401);
  assert.deepEqual(errors, []);
});

test('#2840 2 연결 화면: 둘러보기에는 서버가 준 공개 순간만 나오고, 내 비공개 트리 이름은 보이지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const SHARE = 'shareAAAAAAAAAAAAAAAAAAAA1';
  const server = await startV5Server({ root: SITE, moments: [{ id: 'm1', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '첫 영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors, go } = await page(browser, server.origin, { width: 390, theme: 'light' });
  await go('/auth/login?next=%2Fv5%2F');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await p.evaluate(() => account.save({ name: '나만 보는 트리', skin: 'mind', moments: [{ momentKey: 'aaaaaaaaaaa', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '', memo: '', shape: '하트', vertical: false, videoTitle: '' }] }));
  await go('/v5/moments');
  await p.waitForFunction(() => !!document.querySelector('iframe'), null, { timeout: 20000 }).catch(() => {});
  const text = await p.evaluate(() => document.body.innerText);
  assert.ok(!text.includes('나만 보는 트리'), '내 비공개 트리는 둘러보기에 없다');
  const browsed = await p.evaluate(() => account.browse());
  assert.deepEqual(browsed.trees.map((x) => x.key), [SHARE]);
  assert.deepEqual(errors, []);
});

// #2840 2-2 반응 연결: 화면의 기존 자리(마음·댓글 단추, 흐르는 댓글, 팔로우한 러비)가 4.1 서버와 오간다.
test('#2840 반응 연결 화면: 마음·댓글이 4.1 과 오가고 팔로우 목록이 새로고침 뒤에도 화면에 남는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors, go } = await page(browser, server.origin);
  await go('/v5/');
  await p.waitForFunction(() => typeof Store === 'object' && account.server() === true, null, { timeout: 20000 });
  await p.evaluate(() => LT.login());
  await p.locator('#join [data-who]').first().click();
  await p.waitForURL(/\/v5\/$/);
  await p.waitForFunction(() => Store.nick === 'tester_a', null, { timeout: 20000 });

  // 5 에서 트리를 저장하고 4.1 처럼 공개한다(공개 주소가 있어야 순간 반응이 오간다).
  const saved = await p.evaluate(() => account.save({ name: '반응 트리', skin: 'mind', moments: [
    { momentKey: 'react-moment-0001', id: 'dQw4w9WgXcQ', start: 3, hit: 4, end: 9, whole: false, out: false, note: '반응하는 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }
  ] }));
  const shareId = 'share' + 'R'.repeat(20);
  await server.publish({ subjectId: 'subject-a', treeId: saved.key, shareId });
  const stats = async (cookie) => (await fetch(`${server.origin}/api/community/shares/${shareId}/moments/react-moment-0001`, { headers: cookie ? { cookie } : {} })).json();

  await go('/v5/tree?t=' + saved.key);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').textContent === '마음' && !document.getElementById('seeLike').hidden, null, { timeout: 20000 });

  // 마음 켜기 → 화면과 4.1 저장소가 함께 바뀐다.
  await p.locator('#seeLike').click();
  await p.waitForFunction(() => document.getElementById('seeLike').textContent === '마음 1' && document.getElementById('seeLike').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
  let stat = await stats('lt5test=subject-a');
  assert.deepEqual([stat.hearts, stat.hearted], [1, true]);

  // 댓글 달기 → 화면(흐르는 댓글·단추 숫자)과 4.1 댓글 목록에 남는다.
  await p.locator('#sayText').fill('화면에서 단 댓글');
  await p.locator('#say button.yes').click();
  await p.waitForFunction(() => document.getElementById('seeTalk').textContent === '댓글 1', null, { timeout: 20000 });
  const first41 = await (await fetch(`${server.origin}/api/community/shares/${shareId}/moments/react-moment-0001/comments`)).json();
  assert.deepEqual(first41.comments.map((c) => c.body), ['화면에서 단 댓글']);

  // 4.1 쪽에서 다른 사람이 댓글을 쓰고 마음을 누른다.
  const post41 = await fetch(`${server.origin}/api/community/shares/${shareId}/moments/react-moment-0001/comments`, { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': 'browser-41-comment-1' }, body: JSON.stringify({ body: '4.1 에서 단 댓글' }) });
  assert.equal(post41.status, 201);
  const react41 = await fetch(`${server.origin}/api/community/shares/${shareId}/moments/react-moment-0001/reaction`, { method: 'PUT', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'heart' }) });
  assert.equal(react41.status, 200);

  // 새로고침: 4.1 댓글·마음이 화면에 그대로 보인다.
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').textContent === '마음 2' && document.getElementById('seeTalk').textContent === '댓글 2', null, { timeout: 20000 });
  assert.equal(await p.locator('#seeLike').getAttribute('aria-pressed'), 'true');
  await p.locator('#seeTalk').click();
  await p.waitForFunction(() => { const panel = document.getElementById('sidePanel'); return !panel.hidden && panel.textContent.includes('화면에서 단 댓글') && panel.textContent.includes('4.1 에서 단 댓글'); }, null, { timeout: 20000 });

  // 마음 끄기 → 화면과 4.1 숫자가 줄고, 새로고침 뒤에도 꺼진 상태다.
  await p.locator('#seeLike').click();
  await p.waitForFunction(() => document.getElementById('seeLike').textContent === '마음 1' && document.getElementById('seeLike').getAttribute('aria-pressed') === 'false', null, { timeout: 20000 });
  assert.equal((await stats('lt5test=subject-a')).hearts, 1);
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').textContent === '마음 1' && document.getElementById('seeLike').getAttribute('aria-pressed') === 'false', null, { timeout: 20000 });

  // 팔로우: 4.1 팔로우 규칙(둘러보기 공개 트리)을 갖춘 B 를 팔로우하면 나의 공간에 보이고, 새로고침 뒤에도 남고, 끊으면 사라진다.
  const bCookie = { cookie: 'lt5test=subject-b', 'content-type': 'application/json' };
  const ws = await (await fetch(server.origin + '/api/workspace?features=bound-writes', { headers: bCookie })).json();
  const stamp = '2026-12-18T00:00:00.000Z';
  const bMoments = ['b-moment-0001', 'b-moment-0002'].map((id, i) => ({ id, parentId: i ? 'b-moment-0001' : null, title: '순간 ' + (i + 1), note: '', emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', relation: '', links: [], createdAt: stamp, startSeconds: 1, endSeconds: 5 }));
  const bTree = { id: crypto.randomUUID(), subject: 'B 트리', title: 'B 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: bMoments };
  assert.equal((await fetch(server.origin + '/api/workspace', { method: 'PUT', headers: bCookie, body: JSON.stringify({ state: { version: 1, trees: [bTree], prefs: {} }, expectedRevision: ws.revision, clientKey: 'seed-b-tree', expectedSubject: ws.subject }) })).status, 200);
  await server.publish({ subjectId: 'subject-b', treeId: bTree.id, shareId: 'share' + 'B'.repeat(20) });
  assert.deepEqual((await p.evaluate(() => account.follow('tester_b', true))).map((f) => f.who), ['tester_b']);
  await go('/v5/space');
  await p.waitForFunction(() => { const m = document.getElementById('mates'); return !m.hidden && m.textContent.includes('tester_b'); }, null, { timeout: 20000 });
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => { const m = document.getElementById('mates'); return !m.hidden && m.textContent.includes('tester_b'); }, null, { timeout: 20000 });
  assert.deepEqual((await (await fetch(server.origin + '/api/community/me/follows', { headers: { cookie: 'lt5test=subject-a' } })).json()).items.map((row) => row.handle), ['tester_b']);
  await p.locator('#mates .mate .off').first().click();
  await p.waitForFunction(() => document.getElementById('mates').hidden, null, { timeout: 20000 });
  assert.deepEqual((await (await fetch(server.origin + '/api/community/me/follows', { headers: { cookie: 'lt5test=subject-a' } })).json()).items, []);
  assert.deepEqual(errors, []);
});

// #2884 ① 화면: 로그인한 채로 놀이를 끝내면 판 요약이 서버에 남고, 다른 기기(빈 저장소)에서 그 트리를 열면 결과와 [이 놀이 다시 하기]가 보인다.
test('#2884 ① 화면: 끝난 놀이 기록이 서버에 남아 다른 기기의 트리 화면에 결과·다시 하기가 보인다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });

  // 기기 1(1280): 로그인 → 놀이 결과를 세우고(arcade.finish 가 하는 일 그대로) 서버에 남긴 뒤 트리로 심는다.
  const first = await page(browser, server.origin, { width: 1280 });
  await first.go('/v5/');
  await first.p.waitForFunction(() => typeof Store === 'object' && account.server() === true, null, { timeout: 20000 });
  await first.p.evaluate(() => LT.login());
  await first.p.locator('#join [data-who]').first().click();
  await first.p.waitForURL(/\/v5\/$/);
  await first.p.waitForFunction(() => Store.nick === 'tester_a', null, { timeout: 20000 });
  const made = await first.p.evaluate(async () => {
    const m = { momentKey: 'plMom0000001', id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '웃긴 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' };
    Store.setResult({ kind: 'play', name: '웃으면 짐', skin: 'love', characterId: 'laugh', moments: [m],
      play: { id: 'laugh', name: '웃으면 짐', version: 1, mode: '중계', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '끝까지 참았다!', big: null, custom: false }, dare: '', versus: '' });
    await Store.saveResult();
    const before = await account.plays({});
    const planted = await Store.plantResult();
    const after = await account.plays({});
    return { path: planted.path, before, after };
  });
  assert.equal(made.before.length, 1, '끝난 직후 서버에 판이 남았다');
  assert.equal(made.before[0].treeId, null, '심기 전에는 트리 번호가 없다');
  assert.equal(made.after.length, 1, '심어도 한 줄(같은 clientKey)');
  const treeKey = made.path.split('t=')[1];
  assert.equal(made.after[0].treeId, treeKey, '심으면 그 트리 번호가 붙는다');
  assert.equal(server.playRepo.all().filter((r) => r.subjectId === 'subject-a').length, 1);
  assert.deepEqual(server.calls.filter((c) => c.path === '/api/v5/plays' && c.method === 'POST').length, 2, '끝남 1번 + 심기 1번');

  // 기기 2: 빈 저장소의 새 문맥으로 같은 계정에 들어가 그 트리를 연다 — 1280·390 두 폭에서 확인.
  for (const width of [1280, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.goto(server.origin + '/v5/tree?t=' + treeKey, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeOutcome').textContent === '끝까지 참았다!' && !document.getElementById('treeAgain').hidden, null, { timeout: 20000 });
    const state = await p.evaluate(() => {
      const r = document.getElementById('treeOutcome').getBoundingClientRect();
      return {
        outcome: document.getElementById('treeOutcome').textContent,
        again: !document.getElementById('treeAgain').hidden,
        againText: document.getElementById('treeAgain').textContent,
        play: TreePage.tree.play && { id: TreePage.tree.play.id, result: TreePage.tree.play.result, turns: TreePage.tree.play.turns.length, custom: !!TreePage.tree.play.custom },
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        box: { left: r.left, right: r.right, width: r.width, height: r.height }
      };
    });
    assert.equal(state.outcome, '끝까지 참았다!', width + ': 다른 기기에서도 결과 문장이 보인다');
    assert.equal(state.again, true, width + ': [이 놀이 다시 하기]가 보인다');
    assert.equal(state.againText, '이 놀이 다시 하기');
    assert.deepEqual(state.play, { id: 'laugh', result: '끝까지 참았다!', turns: 1, custom: false });
    assert.ok(state.overflow <= 1, width + ': 가로 넘침 ' + state.overflow + 'px');
    assert.ok(state.box.width > 0 && state.box.height > 0 && state.box.left >= 0 && state.box.right <= width + 1, width + ': 결과 줄이 화면 안에 있다');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

// #2840 2-3 화면: 새 소식 종(안 읽은 수 · 열면 읽음)과 가져가기(남의 공개 트리 → 내 공간에 심기)가 4.1 서버와 오간다.
test('#2840 새 소식·가져가기 화면: 종의 안 읽은 수가 4.1 소식과 같고 열면 읽음이 되며, 남의 공개 트리를 화면에서 담아 새로고침 뒤에도 남는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors, go } = await page(browser, server.origin);
  const other = await page(browser, server.origin);
  // A: 4.x 로그인으로 /v5/ 에 들어간다.
  await go('/v5/');
  await p.waitForFunction(() => typeof Store === 'object' && account.server() === true, null, { timeout: 20000 });
  await p.evaluate(() => LT.login());
  await p.locator('#join [data-who]').first().click();
  await p.waitForURL(/\/v5\/$/);
  await p.waitForFunction(() => Store.nick === 'tester_a', null, { timeout: 20000 });
  // B: 다른 계정(?as=subject-b)으로 4.x 로그인한다.
  await other.go('/auth/login?next=%2Fv5%2F&as=subject-b');
  await other.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b', null, { timeout: 20000 });

  const VIDEO = 'dQw4w9WgXcQ';
  const mk = (prefix) => [
    { momentKey: prefix + '-moment-0001', id: VIDEO, start: 3, hit: 4, end: 9, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' },
    { momentKey: prefix + '-moment-0002', id: VIDEO, start: 20, hit: 21, end: 28, whole: false, out: false, note: '둘째 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }
  ];
  const savedA = await p.evaluate((moments) => account.save({ name: '봄 노래', skin: 'mind', moments }), mk('a'));
  const shareA = 'share' + 'A'.repeat(20);
  await server.publish({ subjectId: 'subject-a', treeId: savedA.key, shareId: shareA });
  const savedB = await other.p.evaluate((moments) => account.save({ name: 'B의 트리', skin: 'mind', moments }), mk('b'));
  const shareB = 'share' + 'B'.repeat(20);
  await server.publish({ subjectId: 'subject-b', treeId: savedB.key, shareId: shareB });

  // B 가 A 의 공개 순간에 댓글·마음을 남긴다.
  await other.p.evaluate(({ shareId, momentKey }) => account.comment(shareId, momentKey, '새 소식 댓글'), { shareId: shareA, momentKey: 'a-moment-0001' });
  await other.p.evaluate(({ shareId, momentKey }) => account.like(shareId, momentKey, true), { shareId: shareA, momentKey: 'a-moment-0001' });

  // A 화면을 새로 열면 종에 안 읽은 수 2 가 뜨고, 열면 두 줄이 보이며 숫자가 사라진다(열면 읽음).
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => { const bell = document.querySelector('#homeTop #bell'), b = document.getElementById('bellCount'); return !bell.hidden && !b.hidden && b.textContent === '2'; }, null, { timeout: 20000 });
  await p.locator('#homeTop #bell').click();
  await p.waitForFunction(() => { const pop = document.getElementById('bellPop'); return !pop.hidden && pop.textContent.includes('tester_b님이') && pop.textContent.includes('댓글을 남겼어요') && pop.textContent.includes('마음을 남겼어요') && document.getElementById('bellCount').hidden; }, null, { timeout: 20000 });
  assert.equal((await (await fetch(server.origin + '/api/community/my-news/unread-count', { headers: { cookie: 'lt5test=subject-a' } })).json()).unreadCount, 0);
  // 새로고침: 읽음이 유지되어 종에 숫자가 없다.
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => Store.nick === 'tester_a' && document.getElementById('bellCount').hidden, null, { timeout: 20000 });
  // B 가 댓글을 하나 더 남기면 새로고침 뒤 종에 1 이 뜬다.
  await other.p.evaluate(({ shareId, momentKey }) => account.comment(shareId, momentKey, '두 번째 댓글'), { shareId: shareA, momentKey: 'a-moment-0001' });
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => { const b = document.getElementById('bellCount'); return !b.hidden && b.textContent === '1'; }, null, { timeout: 20000 });

  // 가져가기: A 가 B 의 공개 트리를 열고 [내 공간에 심기] → 4.1 방문 저장으로 내 트리가 된다.
  await go('/v5/tree?t=' + shareB);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.mine === false && document.getElementById('seeAdd').textContent === '내 공간에 심기', null, { timeout: 20000 });
  await p.locator('#seeAdd').click();
  await p.waitForFunction(() => { const b = document.querySelector('#plantActs button.yes.big'); return !!b && !document.getElementById('planting').hidden; }, null, { timeout: 20000 });
  await p.locator('#plantActs button.yes.big').click();
  await p.waitForFunction(() => location.pathname === '/v5/space' && [...document.querySelectorAll('#plots .plot strong')].some((el) => el.textContent === 'B의 트리'), null, { timeout: 20000 });
  // 새로고침(새 접속)에도 남고, B 의 원본은 그대로다.
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => [...document.querySelectorAll('#plots .plot strong')].some((el) => el.textContent === 'B의 트리'), null, { timeout: 20000 });
  const mine = await p.evaluate(() => account.list());
  assert.deepEqual(mine.map((t) => [t.name, t.moments.length]).sort(), [['B의 트리', 2], ['봄 노래', 2]].sort());
  const copied = (await server.workspace('subject-a')).doc.trees.find((x) => x.visitSource?.shareId === shareB);
  assert.ok(copied, '4.1 방문 흔적이 있는 사본이 내 워크스페이스에 있다');
  assert.equal(copied.moments.length, 2);
  assert.equal((await server.workspace('subject-b')).doc.trees.find((x) => x.id === savedB.key).moments.length, 2);
  assert.ok(server.calls.some((c) => c.path === `/api/visits/${shareB}/tree/save`), '4.1 방문 트리 저장 길을 썼다');
  assert.deepEqual(errors.concat(other.errors), []);
});
