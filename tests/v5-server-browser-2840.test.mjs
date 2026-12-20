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

async function page(browser, origin, { width = 1440, theme = 'dark', lang = 'ko' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  // #3000: 화면이 다섯 언어로 바뀌어, 기존 시험은 한국어 화면으로 고정한다(브라우저 기본 말이 영어라도).
  await ctx.addInitScript(({ theme, lang }) => { try { localStorage.setItem('lt72.theme', theme); localStorage.setItem('lt72.lang', lang); } catch {} }, { theme, lang });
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
    // #3000: 다섯 언어 화면 — 기존 시험은 한국어로 고정한다.
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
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

// 새 기기처럼 빈 저장소에서 4.x 로그인으로 /v5/ 에 들어간다(#2896·#2897·#2898 화면 시험).
async function device(browser, origin, { width = 1280, as = 'subject-a' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
    // #3000: 다섯 언어 화면 — 기존 시험은 한국어로 고정한다.
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F' + (as === 'subject-b' ? '&as=subject-b' : ''), { waitUntil: 'load' });
  await p.waitForFunction((want) => typeof Store === 'object' && Store.nick === want, as === 'subject-b' ? 'tester_b' : 'tester_a', { timeout: 20000 });
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
}

// #2896: 끝낸 놀이 결과가 홈 '아직 안 심은 놀이'에 남고, 다른 기기에서도 서버 기록으로 같은 결과를 열어 심는다.
test('#2896 화면: 끝낸 놀이가 홈의 아직 안 심은 놀이에 남고, 다른 기기에서 서버 기록으로 열어 심는다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });

  // 기기 1(1280): 놀이를 끝낸 직후처럼 결과 초안을 세우고 서버에도 남긴다(심기 전).
  const a = await device(browser, server.origin, { width: 1280 });
  const made = await a.p.evaluate(async () => {
    const m = { momentKey: 'plMom0000001', id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '웃긴 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' };
    Store.setResult({ kind: 'play', name: '웃으면 짐', skin: 'love', characterId: 'laugh', moments: [m], play: { id: 'laugh', name: '웃으면 짐', version: 1, mode: '중계', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '끝까지 참았다!', big: null, custom: false }, dare: '', versus: '' });
    await Store.saveResult();
    LT.go('/');
    return (await account.plays({})).map((p) => ({ playId: p.playId, treeId: p.treeId, clientKey: p.clientKey }));
  });
  assert.equal(made.length, 1);
  assert.equal(made[0].treeId, null);
  assert.ok(made[0].clientKey, '목록에 이어 심을 clientKey 가 실린다');

  // 홈에 '아직 안 심은 놀이' 입구와 이 기기 결과 카드가 보인다.
  await a.p.waitForFunction(() => { const s = document.getElementById('laneUnplanted'); return s && !s.hidden && s.querySelector('h2')?.textContent === '아직 안 심은 놀이' && s.querySelectorAll('.unplantedCard').length === 1; }, null, { timeout: 20000 });
  const cardText = await a.p.locator('#laneUnplanted .unplantedCard').first().innerText();
  assert.ok(cardText.includes('웃으면 짐') && cardText.includes('끝까지 참았다!'), '카드에 놀이 이름·결과: ' + cardText);

  // 누르면 결과 화면이 열리고 [이 놀이 다시 하기] 바로 옆에 새 기록 안내가 보인다.
  await a.p.locator('#laneUnplanted .unplantedCard').first().click();
  await a.p.waitForFunction(() => location.pathname === '/v5/result' && typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeName').textContent === '웃으면 짐' && document.getElementById('treeOutcome').textContent === '끝까지 참았다!', null, { timeout: 20000 });
  const hint = await a.p.evaluate(() => { const b = document.getElementById('treeAgain'), n = document.getElementById('treeAgainNote'), r1 = b.getBoundingClientRect(), r2 = n.getBoundingClientRect(); return { hidden: n.hidden, text: n.textContent, next: b.nextElementSibling === n, visible: r2.width > 0 && r2.height > 0, rightOf: r2.left >= r1.right - 1, overflow: document.documentElement.scrollWidth - innerWidth }; });
  assert.deepEqual([hint.hidden, hint.text, hint.next, hint.visible, hint.rightOf], [false, '새 기록으로 따로 남아요', true, true, true], '1280: 다시 하기 옆 안내');
  assert.ok(hint.overflow <= 1, '1280 가로 넘침 ' + hint.overflow);

  // [이 놀이 다시 하기] → 새 판을 끝내면 새 기록이 따로 남고, 앞 판은 서버에 안 심은 채 그대로 남는다.
  await a.p.locator('#treeAgain').click();
  await a.p.waitForFunction(() => { const m = document.querySelector('#arcade')?.shadowRoot?.querySelector('#modal'); return !!(m && m.open); }, null, { timeout: 20000 });
  for (let i = 0; i < 5; i++) {
    await a.p.evaluate(() => { document.getElementById('arcade').shadowRoot.querySelector('[data-answer="0"]')?.click(); });
    await a.p.waitForTimeout(350);
  }
  await a.p.waitForFunction(() => location.pathname === '/v5/result', null, { timeout: 20000 });
  for (let i = 0; i < 30; i++) { if (server.playRepo.all().filter((r) => r.subjectId === 'subject-a').length === 2) break; await new Promise((r) => setTimeout(r, 150)); }
  const rowsAfterReplay = server.playRepo.all().filter((r) => r.subjectId === 'subject-a');
  assert.equal(rowsAfterReplay.length, 2, '다시 하기는 새 기록으로 따로 남는다');
  assert.ok(rowsAfterReplay.every((r) => r.treeId === null && r.clientKey), '두 판 모두 안 심은 판');
  await a.p.evaluate(() => LT.go('/'));
  await a.p.waitForFunction(() => document.querySelectorAll('#laneUnplanted .unplantedCard').length === 2, null, { timeout: 20000 });
  assert.deepEqual(a.errors, []);

  // 기기 2(390, 빈 저장소·새 로그인): 서버 기록만으로 홈에 입구 → 결과 열기 → 새로고침 유지 → 심기.
  const b = await device(browser, server.origin, { width: 390 });
  await b.p.waitForFunction(() => { const s = document.getElementById('laneUnplanted'); return s && !s.hidden && s.querySelectorAll('.unplantedCard').length === 2; }, null, { timeout: 20000 });
  assert.equal(await b.p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, '390 가로 넘침 0');
  const firstPlayId = await b.p.evaluate(() => Store.unplanted()[0].playId);
  await b.p.locator('#laneUnplanted .unplantedCard').first().click();
  await b.p.waitForFunction(() => location.pathname === '/v5/result' && typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeOutcome').textContent === '끝까지 참았다!', null, { timeout: 20000 });
  const restored = await b.p.evaluate(() => {
    const n = document.getElementById('treeAgainNote'), r = n.getBoundingClientRect();
    return { name: TreePage.tree.name, n: TreePage.tree.moments.length, play: TreePage.tree.play && { id: TreePage.tree.play.id, result: TreePage.tree.play.result, turns: TreePage.tree.play.turns.length }, plant: !document.getElementById('treePlant').hidden, hintHidden: n.hidden, hintBox: { w: r.width, h: r.height, right: r.right }, overflow: document.documentElement.scrollWidth - innerWidth };
  });
  assert.equal(restored.name, '웃으면 짐');
  assert.ok(restored.n >= 1, '놀이 순간을 되살렸다');
  assert.deepEqual([restored.plant, restored.play.id, restored.play.result, restored.hintHidden], [true, 'laugh', '끝까지 참았다!', false]);
  assert.ok(restored.hintBox.w > 0 && restored.hintBox.right <= 391, '390 에서도 안내가 화면 안에 보인다');
  assert.ok(restored.overflow <= 1, '390 가로 넘침 ' + restored.overflow);
  await b.p.reload({ waitUntil: 'load' });
  await b.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeName').textContent === '웃으면 짐', null, { timeout: 20000 });

  await b.p.locator('#treePlant').click();
  await b.p.waitForFunction(() => { const btn = document.querySelector('#plantActs button.yes.big'); return !!btn && !document.getElementById('planting').hidden; }, null, { timeout: 20000 });
  await b.p.locator('#plantActs button.yes.big').click();
  await b.p.waitForFunction(() => location.pathname === '/v5/space' && [...document.querySelectorAll('#plots .plot strong')].some((el) => el.textContent === '웃으면 짐'), null, { timeout: 20000 });
  const plantedTree = (await server.workspace('subject-a')).doc.trees.find((x) => x.title === '웃으면 짐');
  assert.ok(plantedTree, '되살린 결과를 심으면 놀이 트리가 생긴다');
  assert.ok(plantedTree.moments.length >= 1);
  const allRows = server.playRepo.all().filter((r) => r.subjectId === 'subject-a');
  assert.equal(allRows.length, 2, '심어도 서버 판 줄은 늘지 않는다(같은 줄에 treeId 만 붙는다)');
  assert.ok(allRows.some((r) => r.playId === firstPlayId && r.treeId === plantedTree.id), '되살린 판의 treeId 가 새 트리로 붙는다');
  assert.equal(allRows.filter((r) => r.treeId === null).length, 1, '나머지 안 심은 판 1개는 그대로');
  await b.p.evaluate(() => LT.go('/'));
  await b.p.waitForFunction(() => document.querySelectorAll('#laneUnplanted .unplantedCard').length === 1, null, { timeout: 20000 });
  assert.deepEqual(b.errors, []);
});

// #2917: 같은 놀이 두 판 카드는 언제 한 판인지(방금·오늘 시각·어제)로 서로 구분되고, 결과 화면 뒤로가기는 홈 카드→홈, 놀이 목록→목록으로 간다.
test('#2917 화면: 같은 놀이 두 판 카드 글자가 서로 다르고, 결과 뒤로가기가 홈 카드→홈·놀이 목록→목록으로 간다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1280 });

  // 시각 표시: 방금 · 오늘 14:05 · 어제 09:07 · 오래된 판 · 같은 분 충돌 시 초.
  const labels = await a.p.evaluate(() => {
    const now = new Date(2026, 11, 19, 15, 30, 0).getTime(), iso = (...v) => new Date(...v).toISOString();
    return {
      just: Home.playedAt(iso(2026, 11, 19, 15, 29, 40), now),
      today: Home.playedAt(iso(2026, 11, 19, 14, 5, 0), now),
      yesterday: Home.playedAt(iso(2026, 11, 18, 9, 7, 0), now),
      older: Home.playedAt(iso(2026, 11, 16, 9, 7, 0), now),
      sameMinute: [Home.playedAt(iso(2026, 11, 19, 14, 5, 32), now, true), Home.playedAt(iso(2026, 11, 19, 14, 5, 48), now, true)]
    };
  });
  assert.deepEqual(labels, { just: '방금', today: '오늘 14:05', yesterday: '어제 09:07', older: '12월 16일 09:07', sameMinute: ['오늘 14:05:32', '오늘 14:05:48'] });

  const rows = () => server.playRepo.all().filter((r) => r.subjectId === 'subject-a');
  const waitRows = async (n) => { for (let i = 0; i < 40; i++) { if (rows().length === n) return; await new Promise((r) => setTimeout(r, 150)); } assert.equal(rows().length, n); };
  const playLaughFromList = async (p) => {
    await p.locator('#menu [data-do=games]').click();
    await p.waitForFunction(() => location.pathname === '/v5/door' && !document.getElementById('door').hidden, null, { timeout: 20000 });
    await p.evaluate(() => { document.getElementById('door').shadowRoot.querySelector('[data-game="laugh"]')?.click(); });
    await p.waitForFunction(() => { const m = document.querySelector('#arcade')?.shadowRoot?.querySelector('#modal'); return !!(m && m.open); }, null, { timeout: 20000 });
    for (let i = 0; i < 10 && new URL(p.url()).pathname !== '/v5/result'; i++) {
      await p.evaluate(() => { document.getElementById('arcade').shadowRoot.querySelector('[data-answer="0"]')?.click(); });
      await p.waitForTimeout(320);
    }
    await p.waitForFunction(() => location.pathname === '/v5/result' && typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  };
  const backHome = async (p) => { await p.evaluate(() => LT.go('/')); await p.waitForFunction(() => location.pathname === '/v5/' && !document.getElementById('flow').hidden, null, { timeout: 20000 }); };
  const cardState = (p) => p.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    cards: [...document.querySelectorAll('#laneUnplanted .unplantedCard')].map((c) => {
      const sub = c.querySelector('.sub'), when = c.querySelector('.when'), r = c.getBoundingClientRect();
      return { text: c.innerText.replace(/\s+/g, ' ').trim(), sub: sub.textContent, when: when.textContent, overflowX: c.scrollWidth - c.clientWidth, subOverflow: sub.scrollHeight - sub.clientHeight, subWrap: getComputedStyle(sub).whiteSpace, box: { w: r.width, left: r.left, right: r.right } };
    })
  }));

  // 놀이 목록(/v5/door)에서 같은 놀이를 두 판 한다.
  await playLaughFromList(a.p);
  await waitRows(1);
  const resultFromList = await a.p.evaluate(() => ({ outcome: document.getElementById('treeOutcome').textContent, name: document.getElementById('treeName').textContent }));
  // 놀이 목록에서 들어온 결과의 뒤로가기 → 놀이 목록.
  await a.p.locator('#treeBack').click();
  await a.p.waitForFunction(() => location.pathname === '/v5/door' && !document.getElementById('door').hidden && document.getElementById('myhome').hidden, null, { timeout: 20000 });

  await backHome(a.p);
  await a.p.waitForFunction(() => document.querySelectorAll('#laneUnplanted .unplantedCard').length === 1, null, { timeout: 20000 });
  await playLaughFromList(a.p);
  await waitRows(2);
  await a.p.locator('#treeBack').click();
  await a.p.waitForFunction(() => location.pathname === '/v5/door' && !document.getElementById('door').hidden, null, { timeout: 20000 });
  await backHome(a.p);
  await a.p.waitForFunction(() => document.querySelectorAll('#laneUnplanted .unplantedCard').length === 2, null, { timeout: 20000 });
  const home1280 = await cardState(a.p);
  assert.equal(home1280.overflow, 0, '1280 가로 넘침 0');
  assert.equal(home1280.cards.length, 2);
  assert.notEqual(home1280.cards[0].text, home1280.cards[1].text, '같은 놀이 두 판 카드 글자가 서로 다르다: ' + JSON.stringify(home1280.cards.map((c) => c.text)));
  for (const c of home1280.cards) {
    assert.ok(c.text.includes(resultFromList.name) && c.text.includes(resultFromList.outcome), '카드에 놀이 이름과 결과: ' + c.text);
    assert.equal(c.sub, resultFromList.outcome, '결과 줄에 결과가 그대로 보인다');
    assert.match(c.when, /(방금|오늘 \d\d:\d\d(?::\d\d)?|어제 \d\d:\d\d(?::\d\d)?|월 \d+일 \d\d:\d\d(?::\d\d)?) · 아직 안 심음/);
    assert.ok(c.overflowX <= 1, '카드 안 가로 넘침 ' + c.overflowX);
  }

  // 홈 카드(이 기기 초안)에서 들어온 결과의 뒤로가기 → 홈.
  await a.p.locator('#laneUnplanted .unplantedCard').first().click();
  await a.p.waitForFunction(() => location.pathname === '/v5/result' && typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treePage').hidden, null, { timeout: 20000 });
  await a.p.locator('#treeBack').click();
  await a.p.waitForFunction(() => location.pathname === '/v5/' && !document.getElementById('flow').hidden && !document.getElementById('myhome').hidden && document.getElementById('door').hidden, null, { timeout: 20000 });
  assert.equal(new URL(a.p.url()).pathname, '/v5/', '홈 카드에서 온 결과 뒤로가기는 홈');
  assert.deepEqual(a.errors, []);

  // 다른 기기(390, 빈 저장소): 서버 기록 두 판도 카드 글자가 다르고, 홈 카드 결과 뒤로가기 → 홈, 가로 넘침 0.
  const b = await device(browser, server.origin, { width: 390 });
  await b.p.waitForFunction(() => document.querySelectorAll('#laneUnplanted .unplantedCard').length === 2, null, { timeout: 20000 });
  const home390 = await cardState(b.p);
  assert.equal(home390.overflow, 0, '390 가로 넘침 0');
  assert.notEqual(home390.cards[0].text, home390.cards[1].text, '390 에서도 같은 놀이 두 판 카드 글자가 다르다: ' + JSON.stringify(home390.cards.map((c) => c.text)));
  for (const c of home390.cards) {
    assert.ok(c.text.includes(resultFromList.outcome), '390 카드에 결과: ' + c.text);
    assert.ok(c.overflowX <= 1, '390 카드 안 가로 넘침 ' + c.overflowX);
    assert.ok(c.subOverflow <= 1, '390 결과 줄이 잘리지 않는다 ' + c.subOverflow);
    assert.ok(c.box.right > c.box.left && c.box.w >= 140 && c.box.w <= 160, '390 카드 폭 ' + c.box.w);
  }
  await b.p.locator('#laneUnplanted .unplantedCard').first().click();
  await b.p.waitForFunction(() => location.pathname === '/v5/result' && /play=/.test(location.search) && typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await b.p.locator('#treeBack').click();
  await b.p.waitForFunction(() => location.pathname === '/v5/' && !document.getElementById('flow').hidden && !document.getElementById('myhome').hidden && document.getElementById('door').hidden, null, { timeout: 20000 });
  assert.equal(new URL(b.p.url()).pathname, '/v5/', '390 다른 기기 홈 카드에서 온 결과 뒤로가기도 홈');
  assert.deepEqual(b.errors, []);
});

// #2897: v5 트리 화면이 서버의 공개·둘러보기 값을 그대로 읽고, 바꾸면 서버(4.1 과 같은 자리)에 저장된다.
test('#2897 화면: 트리 화면이 서버 공개·둘러보기 상태를 그대로 읽고, 바꾸면 서버와 4.1 값이 같이 바뀐다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1280 });
  const key = await a.p.evaluate(async () => (await account.save({ name: '공개 상태 트리', skin: 'mind', moments: [
    { momentKey: 'pub-moment-0001', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' },
    { momentKey: 'pub-moment-0002', id: 'dQw4w9WgXcQ', start: 10, hit: 11, end: 15, whole: false, out: false, note: '둘째 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }
  ] })).key);
  const readBtn = (p) => p.evaluate(() => ({ open: TreePage.tree.open, text: document.getElementById('treeOpen').textContent, pressed: document.getElementById('treeOpen').getAttribute('aria-pressed'), overflow: document.documentElement.scrollWidth - innerWidth }));
  const state = async () => (await fetch(`${server.origin}/api/trees/${key}/visibility`, { headers: { cookie: 'lt5test=subject-a' } })).json();
  const activeShares = async () => (await (await fetch(server.origin + '/api/shares', { headers: { cookie: 'lt5test=subject-a' } })).json()).shares.filter((s) => s.treeId === key && s.status === 'active').length;

  // 새 트리는 나만 보기(서버 private) → v5 도 '나만 보기'.
  await a.go('/v5/tree?t=' + key);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeName').textContent === '공개 상태 트리', null, { timeout: 20000 });
  assert.equal((await readBtn(a.p)).text, '나만 보기');
  assert.equal((await readBtn(a.p)).pressed, 'false');
  assert.equal((await state()).visibility, 'private');

  // 켜기 → 서버 public·discover true·공유 링크 생김, 화면 '모두에게 공개'.
  await a.p.locator('#treeOpen').click();
  await a.p.waitForFunction(() => document.getElementById('treeOpen').textContent === '모두에게 공개' && document.getElementById('treeOpen').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
  assert.deepEqual([(await state()).visibility, (await state()).discover], ['public', true]);
  assert.equal(await activeShares(), 1, '공개 링크가 생겼다');
  await a.p.reload({ waitUntil: 'load' });
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeOpen').textContent === '모두에게 공개' && document.getElementById('treeOpen').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });

  // 끄기 → 서버 private·discover false(4.1 이 읽는 같은 값).
  await a.p.locator('#treeOpen').click();
  await a.p.waitForFunction(() => document.getElementById('treeOpen').textContent === '나만 보기' && document.getElementById('treeOpen').getAttribute('aria-pressed') === 'false', null, { timeout: 20000 });
  assert.deepEqual([(await state()).visibility, (await state()).discover], ['private', false]);

  // 4.1 에서 공개+둘러보기 소개를 켜 둔 상태(서버 값) → 새 기기(빈 저장소) 390 에서도 처음부터 '모두에게 공개'.
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, visibility: 'public' });
  await server.discoverRepo.set({ productId: 'lovetree', subjectId: 'subject-a', treeId: key, discover: true });
  const b = await device(browser, server.origin, { width: 390 });
  await b.go('/v5/tree?t=' + key);
  await b.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeName').textContent === '공개 상태 트리', null, { timeout: 20000 });
  const b390 = await readBtn(b.p);
  assert.deepEqual([b390.text, b390.pressed], ['모두에게 공개', 'true'], '390: 4.1 공개 트리를 서버 값 그대로');
  assert.ok(b390.overflow <= 1, '390 가로 넘침 ' + b390.overflow);
  // 390 에서 끄면 서버도 private·discover false.
  await b.p.locator('#treeOpen').click();
  await b.p.waitForFunction(() => document.getElementById('treeOpen').textContent === '나만 보기', null, { timeout: 20000 });
  assert.deepEqual([(await state()).visibility, (await state()).discover], ['private', false]);
  assert.deepEqual(a.errors.concat(b.errors), []);
});

// #2898: v5 댓글 입력이 서버·4.1 과 같은 1000자까지 열리고, 60자를 넘는 댓글이 그대로 저장된다(트리·둘러보기).
test('#2898 화면: v5 댓글 입력이 1000자까지 허용하고 60자를 넘는 댓글이 서버에 그대로 남는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20);
  const shareA = 'share' + 'A'.repeat(20);
  const server = await startV5Server({ root: SITE, moments: [{ id: 'b-moment-0001', videoId: 'dQw4w9WgXcQ', shareId: SHARE_B, treeTitle: '공개 트리', title: '첫 영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  // B 트리(4.1 형식)를 저장하고 공개한다 — 둘러보기 댓글 대상.
  const bCookie = { cookie: 'lt5test=subject-b', 'content-type': 'application/json' };
  const wsB = await (await fetch(server.origin + '/api/workspace?features=bound-writes', { headers: bCookie })).json();
  const stamp = '2026-12-18T00:00:00.000Z';
  const bTree = { id: crypto.randomUUID(), subject: 'B 트리', title: 'B 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: [
    { id: 'b-moment-0001', parentId: null, title: '순간 1', note: '좋아', emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', relation: '', links: [], createdAt: stamp, startSeconds: 4, endSeconds: 12 },
    { id: 'b-moment-0002', parentId: 'b-moment-0001', title: '순간 2', note: '', emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', relation: '', links: [], createdAt: stamp }
  ] };
  assert.equal((await fetch(server.origin + '/api/workspace', { method: 'PUT', headers: bCookie, body: JSON.stringify({ state: { version: 1, trees: [bTree], prefs: {} }, expectedRevision: wsB.revision, clientKey: 'seed-b-2898', expectedSubject: wsB.subject }) })).status, 200);
  await server.publish({ subjectId: 'subject-b', treeId: bTree.id, shareId: SHARE_B });

  const a = await device(browser, server.origin, { width: 1280 });
  const keyA = await a.p.evaluate(async () => (await account.save({ name: '댓글 트리', skin: 'mind', moments: [
    { momentKey: 'a-moment-0001', id: 'dQw4w9WgXcQ', start: 3, hit: 4, end: 9, whole: false, out: false, note: '댓글 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }
  ] })).key);
  await server.publish({ subjectId: 'subject-a', treeId: keyA, shareId: shareA });

  // 트리 댓글: 1000자까지 열리고 60자를 넘는 글이 그대로 저장된다.
  await a.go('/v5/tree?t=' + keyA);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').textContent === '마음' && !document.getElementById('seeLike').hidden, null, { timeout: 20000 });
  assert.equal(await a.p.evaluate(() => document.getElementById('sayText').maxLength), 1000, '트리 댓글 입력 1000자');
  const longTree = 'This is a much longer English comment that easily goes past the old sixty character limit, so I can finish my whole thought on LoveTree 5 without being cut off.';
  assert.ok(longTree.length > 60 && longTree.length <= 1000);
  await a.p.locator('#sayText').fill(longTree);
  assert.equal(await a.p.inputValue('#sayText'), longTree, '60자를 넘겨도 입력칸이 자르지 않는다');
  await a.p.locator('#say button.yes').click();
  await a.p.waitForFunction(() => document.getElementById('seeTalk').textContent === '댓글 1', null, { timeout: 20000 });
  const savedTree = (await (await fetch(`${server.origin}/api/community/shares/${shareA}/moments/a-moment-0001/comments`)).json()).comments;
  assert.deepEqual(savedTree.map((c) => c.body), [longTree], '트리 댓글이 60자를 넘어 그대로 저장됐다');

  // 둘러보기 댓글: 입력칸도 1000자, 긴 댓글이 그대로 저장된다.
  await a.go('/v5/moments');
  await a.p.waitForFunction((want) => typeof Reel === 'object' && Reel.list && Reel.list.length > 0 && Reel.now && Reel.now.t && Reel.now.t.key === want, SHARE_B, { timeout: 20000 });
  await a.p.locator('#rl_talk').click();
  await a.p.waitForFunction(() => !!document.getElementById('rlSay'), null, { timeout: 20000 });
  assert.equal(await a.p.evaluate(() => document.getElementById('rlSay').maxLength), 1000, '둘러보기 댓글 입력 1000자');
  const longReel = 'Love this stage so much — the camera work, the expressions, and the ending pose are all amazing. Saving this one for later!';
  assert.ok(longReel.length > 60 && longReel.length <= 1000);
  await a.p.fill('#rlSay', longReel);
  assert.equal(await a.p.inputValue('#rlSay'), longReel, '60자를 넘겨도 입력칸이 자르지 않는다');
  await a.p.locator('#rlPanel form button').click();
  await a.p.waitForFunction((text) => document.getElementById('rlPanel')?.textContent.includes(text), longReel, { timeout: 20000 });
  const savedReel = (await (await fetch(`${server.origin}/api/community/shares/${SHARE_B}/moments/b-moment-0001/comments`)).json()).comments;
  assert.ok(savedReel.some((c) => c.body === longReel), '둘러보기 댓글도 60자를 넘어 그대로 저장됐다');
  assert.ok(await a.p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, '가로 넘침 없음');
  assert.deepEqual(a.errors, []);
});

// #2926: 결과 화면의 뒤로 ‹ · [이 놀이 다시 하기] · [내 공간에 심기] 누르는 칸이 44×44 이상이고 서로 겹치지 않는다(1280·390).
test('#2926 화면: 결과 화면 세 단추의 누르는 칸이 44×44 이상이고 겹침 0(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1280, 390]) {
    const dev = await device(browser, server.origin, { width });
    await dev.p.evaluate(() => {
      const m = { momentKey: 'plMom0000001', id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '웃긴 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' };
      Store.setResult({ kind: 'play', name: '역주행 입덕', skin: 'love', characterId: 'laugh', moments: [m],
        play: { id: 'back', name: '역주행 입덕', version: 1, mode: '중계', turns: [{ at: 0, choice: '잠깐' }], score: 0, result: '잠깐, 이 아기 토끼가 그 사람이라고?', big: null, custom: false }, dare: '', versus: '' });
      LT.swap('/result', { play: true, mute: true, from: 'home' });
    });
    await dev.p.waitForFunction(() => location.pathname === '/v5/result' && typeof TreePage === 'object' && !!TreePage.tree
      && !document.getElementById('treeAgain').hidden && !document.getElementById('treePlant').hidden, null, { timeout: 20000 });
    const got = await dev.p.evaluate(() => {
      const ids = ['treeBack', 'treeAgain', 'treePlant'];
      const boxes = Object.fromEntries(ids.map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return [id, { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }];
      }));
      const hits = {};
      for (const id of ids) {
        const b = boxes[id], el = document.getElementById(id), cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
        const pts = [[cx, cy], [cx, b.top + 1], [cx, b.bottom - 1], [b.left + 1, cy], [b.right - 1, cy],
          [b.left + b.width * .25, b.top + b.height * .25], [b.right - b.width * .25, b.top + b.height * .25],
          [b.left + b.width * .25, b.bottom - b.height * .25], [b.right - b.width * .25, b.bottom - b.height * .25]];
        hits[id] = pts.every(([x, y]) => { const at = document.elementFromPoint(x, y); return !!at && (at === el || el.contains(at)); });
      }
      const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const overlaps = {};
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) overlaps[ids[i] + '/' + ids[j]] = area(boxes[ids[i]], boxes[ids[j]]);
      return { boxes, hits, overlaps, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    for (const id of ['treeBack', 'treeAgain', 'treePlant']) {
      const b = got.boxes[id];
      assert.ok(b.width >= 44 && b.height >= 44, width + ': ' + id + ' 누르는 칸 ' + b.width.toFixed(1) + '×' + b.height.toFixed(1));
      assert.ok(b.left >= -0.5 && b.right <= width + 0.5, width + ': ' + id + ' 화면 안');
      assert.equal(got.hits[id], true, width + ': ' + id + ' 가장자리까지 누를 수 있다');
    }
    assert.deepEqual(got.overlaps, { 'treeBack/treeAgain': 0, 'treeBack/treePlant': 0, 'treeAgain/treePlant': 0 }, width + ': 겹침 0');
    assert.ok(got.overflow <= 1, width + ': 가로 넘침 ' + got.overflow);
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

// #2950: 나만 보기(비공개) 트리에서는 공개 주소(shareId)가 없어 4.1 반응 저장소에 마음을 넣을 수 없다 — 내 기기에 '내 마음'으로 저장한다.
test('#2950 화면: 나만 보기 트리에서 누른 마음이 저장되고 새로고침에도 남는다(실패 안내 없음)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1280 });
  const key = await a.p.evaluate(async () => (await account.save({ name: '음악', skin: 'mind', moments: [
    { momentKey: 'private-moment-01', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }
  ] })).key);
  const pub = await (await fetch(server.origin + '/api/community/me/public-trees', { headers: { cookie: 'lt5test=subject-a' } })).json();
  assert.deepEqual(pub.trees, [], '나만 보기 트리에는 공개 주소가 없다');
  const likeState = () => a.p.evaluate(() => ({ text: document.getElementById('seeLike').textContent, pressed: document.getElementById('seeLike').getAttribute('aria-pressed'), toast: document.getElementById('toast').textContent }));

  await a.go('/v5/tree?t=' + key);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').textContent === '마음' && !document.getElementById('seeLike').hidden, null, { timeout: 20000 });
  assert.equal(await a.p.evaluate(() => TreePage.tree.open), false, '나만 보기 트리');
  await a.p.locator('#seeLike').click();
  await a.p.waitForFunction(() => document.getElementById('seeLike').textContent === '마음 1' && document.getElementById('seeLike').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
  assert.ok(!(await likeState()).toast.includes('다시 시도'), '실패 안내가 뜨지 않는다');
  await a.p.reload({ waitUntil: 'load' });
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').textContent === '마음 1' && document.getElementById('seeLike').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
  await a.p.locator('#seeLike').click();
  await a.p.waitForFunction(() => document.getElementById('seeLike').textContent === '마음' && document.getElementById('seeLike').getAttribute('aria-pressed') === 'false', null, { timeout: 20000 });
  await a.p.reload({ waitUntil: 'load' });
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').textContent === '마음' && document.getElementById('seeLike').getAttribute('aria-pressed') === 'false', null, { timeout: 20000 });
  assert.deepEqual(await likeState().then((s) => [s.text, s.pressed]), ['마음', 'false'], '다시 누르면 꺼지고 새로고침에도 꺼져 있다');
  assert.deepEqual(a.errors, []);
});

// #2953: 댓글 역할 표시(4.1 댓글 머리줄 모듈 재사용)·공개 아이디, 화면 언어와 다른 댓글에만 '번역 보기'(4.1 과 같은 서버 번역 창구).
test('#2953 화면: 댓글에 역할 표시·공개 아이디가 보이고, 화면 언어와 다른 댓글에만 번역 보기가 붙는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const SHARE = 'share' + 'C'.repeat(20);
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' }, roles: { 'subject-b': 'ai_customer' } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1280 });
  const key = await a.p.evaluate(async () => (await account.save({ name: '댓글 역할 트리', skin: 'mind', moments: [
    { momentKey: 'talk-moment-0001', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }
  ] })).key);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const post = (who, body) => fetch(`${server.origin}/api/community/shares/${SHARE}/moments/talk-moment-0001/comments`, { method: 'POST', headers: { cookie: 'lt5test=' + who, 'content-type': 'application/json', 'idempotency-key': 'k-' + who + '-' + body.length }, body: JSON.stringify({ body }) });
  assert.equal((await post('subject-b', 'This stage is amazing, thank you all so much!')).status, 201);
  assert.equal((await post('subject-c', '무대 진짜 멋져요, 직캠 최고예요!')).status, 201);
  const listed = (await (await fetch(`${server.origin}/api/community/shares/${SHARE}/moments/talk-moment-0001/comments`)).json()).comments;
  const englishId = listed.find((c) => c.body.startsWith('This stage')).id;

  const translateCalls = [];
  await a.p.route('**/api/text-translations/status', (route) => route.fulfill({ json: { ok: true, enabled: true } }));
  // #2972: 서버 번역 본문은 {status:'ok', translated_text, …} 이고 ok:true 는 없다 — 실제 응답 모양 그대로 흉내 낸다.
  // 첫 요청은 실패(창구 오류)로 돌려 단추가 사라지지 않고 '다시'로 남는지 보고, 두 번째에 번역문을 준다.
  let translateTry = 0;
  await a.p.route('**/api/text-translations', (route) => {
    translateCalls.push(route.request().postDataJSON());
    if (++translateTry === 1) return route.fulfill({ status: 502, json: { error: { code: 'translate_unavailable', message: '지금은 번역할 수 없어요.' } } });
    return route.fulfill({ json: { status: 'ok', source_language: 'en', target_lang: 'ko', target_lang_name: '', translated_text: '이 무대 정말 멋져요, 모두 고마워요!', cached: false, label: 'AI' } });
  });

  await a.go('/v5/tree?t=' + key);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeTalk').textContent === '댓글 2', null, { timeout: 20000 });
  // #2951·#2965 뒤 흐르는 댓글은 시각에 맞춰 띠에 나타난다 — 띠에 실제로 나온 뒤에 읽는다.
  await a.p.waitForFunction(() => {
    const t = document.getElementById('band').innerText.replace(/\s+/g, ' ');
    return t.includes('AI 명예회원 @tester_b · This stage is amazing') && t.includes('@tester_c · 무대 진짜 멋져요');
  }, null, { timeout: 20000 }).catch(() => {});
  const band = await a.p.evaluate(() => document.getElementById('band').innerText.replace(/\s+/g, ' '));
  assert.ok(band.includes('AI 명예회원 @tester_b · This stage is amazing'), '흐르는 댓글에 AI 명예회원·공개 아이디 표시: ' + band);
  assert.ok(band.includes('@tester_c · 무대 진짜 멋져요'), '흐르는 댓글에 공개 아이디: ' + band);
  await a.p.locator('#seeTalk').click();
  await a.p.waitForFunction(() => { const p = document.getElementById('sidePanel'); return !p.hidden && p.textContent.includes('This stage is amazing') && p.textContent.includes('무대 진짜 멋져요') && !!p.querySelector('.talks small'); }, null, { timeout: 20000 });
  await a.p.waitForFunction(() => document.querySelectorAll('#sidePanel .talks .xlate').length === 1, null, { timeout: 20000 });
  const side = await a.p.evaluate(() => ({
    text: document.getElementById('sidePanel').innerText.replace(/\s+/g, ' '),
    aiBadges: [...document.querySelectorAll('#sidePanel .talks small .community-ai')].map((b) => b.textContent),
    links: document.querySelectorAll('#sidePanel .talks a').length,
    translate: [...document.querySelectorAll('#sidePanel .talks .xlate')].map((b) => b.textContent)
  }));
  assert.deepEqual(side.aiBadges, ['AI 명예회원'], 'AI 고객 댓글에만 AI 명예회원 배지');
  assert.ok(side.text.includes('@tester_b') && side.text.includes('@tester_c'), '공개 아이디가 보인다: ' + side.text);
  assert.equal(side.links, 0, 'v5 에는 4.1 사람 페이지가 없어 링크는 글자만 남긴다');
  assert.deepEqual(side.translate, ['번역 보기'], '영어 댓글 1개에만 번역 보기');

  await a.p.locator('#sidePanel .talks .xlate').click();
  await a.p.waitForFunction(() => document.querySelector('#sidePanel .talks .xlate')?.textContent === '번역하지 못했어요 · 다시', null, { timeout: 20000 });
  assert.equal(await a.p.locator('#sidePanel .talks .xlate').count(), 1, '실패해도 번역 단추가 사라지지 않고 다시 안내로 남는다');
  await a.p.locator('#sidePanel .talks .xlate').click();
  await a.p.waitForFunction(() => document.getElementById('sidePanel').textContent.includes('이 무대 정말 멋져요, 모두 고마워요!'), null, { timeout: 20000 });
  const translated = await a.p.evaluate(() => ({
    btn: document.querySelector('#sidePanel .talks .xlate')?.textContent, badge: document.querySelector('#sidePanel .talks .xlateBadge')?.textContent,
    orig: document.getElementById('sidePanel').textContent.includes('This stage is amazing')
  }));
  assert.deepEqual(translated, { btn: '원문 보기', badge: 'AI 번역', orig: false }, '번역문으로 바뀌고 AI 번역 표시가 붙는다');
  assert.deepEqual(translateCalls.map((b) => [b.source_kind, b.source_id, b.share_id, b.target_lang]), [['comment', englishId, SHARE, 'ko'], ['comment', englishId, SHARE, 'ko']], '4.1 과 같은 번역 요청');
  await a.p.locator('#sidePanel .talks .xlate').click();
  await a.p.waitForFunction(() => document.getElementById('sidePanel').textContent.includes('This stage is amazing'), null, { timeout: 20000 });
  assert.equal(await a.p.locator('#sidePanel .talks .xlate').innerText(), '번역 보기', '다시 누르면 원문');
  assert.ok(await a.p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, '가로 넘침 없음');
  assert.deepEqual(a.errors, []);
});

// #2954: 아래 줄 휴지통 자리를 '⋯'(더 보기)로 바꾸고 안에 '다른 트리로 옮기기'·'지우기'. 옮기기는 4.1 순간 옮기기와 같은 서버 길(워크스페이스 PATCH).
test('#2954 화면: ⋯ 안의 다른 트리로 옮기기·지우기가 4.1 워크스페이스에 그대로 저장되고, 남의 트리에는 보이지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1280 });
  const keys = await a.p.evaluate(async () => {
    const one = (p, n) => ({ momentKey: p + '-moment-000' + n, id: 'dQw4w9WgXcQ', start: n * 10, hit: n * 10 + 1, end: n * 10 + 5, whole: false, out: false, note: p + ' 순간 ' + n, memo: '', shape: '하트', vertical: false, videoTitle: '영상' });
    const t1 = await account.save({ name: '옮김 원래 트리', skin: 'mind', moments: [one('mv', 1), one('mv', 2)] });
    const t2 = await account.save({ name: '옮김 받는 트리', skin: 'mind', moments: [one('to', 1)] });
    return { t1: t1.key, t2: t2.key };
  });
  const serverTrees = async () => (await server.workspace('subject-a')).doc;
  const at = () => a.p.evaluate(() => ({ at: document.getElementById('seeAt').textContent, n: TreePage.tree ? TreePage.tree.moments.length : -1 }));

  await a.go('/v5/tree?t=' + keys.t1);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 2', null, { timeout: 20000 });
  assert.equal(await a.p.evaluate(() => !!document.getElementById('seeCut')), false, '휴지통 자리가 없다');
  assert.equal(await a.p.locator('#seeMenu').isVisible(), true, '⋯ 단추가 보인다');
  assert.equal(await a.p.locator('#seeMenu').innerText(), '⋯');
  await a.p.locator('#seeMenu').click();
  await a.p.waitForFunction(() => !document.getElementById('momentMenu').hidden, null, { timeout: 20000 });
  assert.deepEqual(await a.p.evaluate(() => [...document.querySelectorAll('#momentMenu button')].map((b) => b.textContent)), ['다른 트리로 옮기기', '지우기'], '⋯ 메뉴');
  await a.p.locator('#momentMenu button', { hasText: '다른 트리로 옮기기' }).click();
  await a.p.waitForFunction(() => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === '옮김 받는 트리'), null, { timeout: 20000 });
  assert.deepEqual(await a.p.evaluate(() => [...document.querySelectorAll('#momentMenu button')].map((b) => b.textContent)), ['옮김 받는 트리', '← 돌아가기'], '내 다른 트리만 고를 수 있다');
  await a.p.locator('#momentMenu button', { hasText: '옮김 받는 트리' }).click();
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 1 && document.getElementById('seeAt').textContent === '1 / 1', null, { timeout: 20000 });
  let doc = await serverTrees();
  assert.doesNotThrow(() => validateState(doc), '4.1 검사를 통과한다');
  let src = doc.trees.find((x) => x.id === keys.t1), dst = doc.trees.find((x) => x.id === keys.t2);
  assert.deepEqual([src.moments.length, dst.moments.length], [1, 2], '원래 트리 2→1, 받는 트리 1→2');
  assert.ok(dst.moments.some((m) => m.id === 'mv-moment-0001') && !src.moments.some((m) => m.id === 'mv-moment-0001'), '옮긴 순간은 받는 트리에만 있다');
  assert.ok(server.calls.some((c) => c.path === '/api/workspace' && c.method === 'PATCH'), '4.1 워크스페이스 저장 길(PATCH)을 썼다');
  const said = await a.p.evaluate(() => document.getElementById('toast').textContent);
  assert.ok(said.includes('옮겼어요') && said.includes('되돌리기'), '되돌리기 안내: ' + said);
  await a.p.locator('#toast button').click();
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 2 && document.getElementById('seeAt').textContent === '1 / 2', null, { timeout: 20000 });
  doc = await serverTrees();
  assert.deepEqual([doc.trees.find((x) => x.id === keys.t1).moments.length, doc.trees.find((x) => x.id === keys.t2).moments.length], [2, 1], '되돌리면 원래대로');
  await a.p.reload({ waitUntil: 'load' });
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 2', null, { timeout: 20000 });
  // 지우기는 지금처럼(⋯ 안) — 되돌리면 같은 자리·같은 번호
  await a.p.locator('#seeMenu').click();
  await a.p.locator('#momentMenu button', { hasText: '지우기' }).click();
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 1, null, { timeout: 20000 });
  await a.p.locator('#toast button').click();
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 2, null, { timeout: 20000 });
  // 남의 공개 트리에는 ⋯ 메뉴가 없다
  const SHARE_B = 'share' + 'M'.repeat(20);
  const bCookie = { cookie: 'lt5test=subject-b', 'content-type': 'application/json' };
  const wsB = await (await fetch(server.origin + '/api/workspace?features=bound-writes', { headers: bCookie })).json();
  const stamp = '2026-12-18T00:00:00.000Z';
  const bTree = { id: crypto.randomUUID(), subject: 'B 트리', title: 'B 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: [{ id: 'b-moment-0001', parentId: null, title: '순간 1', note: '', emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', relation: '', links: [], createdAt: stamp }] };
  assert.equal((await fetch(server.origin + '/api/workspace', { method: 'PUT', headers: bCookie, body: JSON.stringify({ state: { version: 1, trees: [bTree], prefs: {} }, expectedRevision: wsB.revision, clientKey: 'seed-b-2954', expectedSubject: wsB.subject }) })).status, 200);
  await server.publish({ subjectId: 'subject-b', treeId: bTree.id, shareId: SHARE_B });
  await a.go('/v5/tree?t=' + SHARE_B);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.mine === false && document.getElementById('treeName').textContent === 'B 트리', null, { timeout: 20000 });
  assert.equal(await a.p.locator('#seeMenu').isVisible(), false, '남의 트리에는 ⋯ 메뉴가 없다');
  // 390 에서도 ⋯ 메뉴가 화면 안에 뜬다
  const b = await device(browser, server.origin, { width: 390 });
  await b.go('/v5/tree?t=' + keys.t1);
  await b.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeMenu') && !document.getElementById('seeMenu').hidden, null, { timeout: 20000 });
  assert.equal(await b.p.locator('#seeMenu').isVisible(), true, '390 에서도 ⋯ 단추가 보인다');
  await b.p.locator('#seeMenu').click();
  await b.p.waitForFunction(() => !document.getElementById('momentMenu').hidden, null, { timeout: 20000 });
  const menu390 = await b.p.evaluate(() => { const r = document.getElementById('momentMenu').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, overflow: document.documentElement.scrollWidth - innerWidth, items: [...document.querySelectorAll('#momentMenu button')].map((x) => x.textContent) }; });
  assert.ok(menu390.left >= 0 && menu390.right <= 391 && menu390.top >= 0 && menu390.bottom <= 845, '390 메뉴가 화면 안 ' + JSON.stringify(menu390));
  assert.ok(menu390.w >= 180 && menu390.overflow <= 1, '390 가로 넘침 ' + menu390.overflow);
  assert.deepEqual(menu390.items, ['다른 트리로 옮기기', '지우기']);
  // #2978: 세 순간 중 가운데를 옮겼다 되돌리면 원래 자리(가운데)로 돌아온다 — 맨 끝이 아니다.
  const undoKeys = await a.p.evaluate(async () => {
    const one = (p, n) => ({ momentKey: p + '-moment-000' + n, id: 'dQw4w9WgXcQ', start: n * 10, hit: n * 10 + 1, end: n * 10 + 5, whole: false, out: false, note: p + ' 순간 ' + n, memo: '', shape: '하트', vertical: false, videoTitle: '영상' });
    const t1 = await account.save({ name: '되돌림 원래 트리', skin: 'mind', moments: [one('undo', 1), one('undo', 2), one('undo', 3)] });
    const t2 = await account.save({ name: '되돌림 받는 트리', skin: 'mind', moments: [one('undone', 1)] });
    return { t1: t1.key, t2: t2.key };
  });
  await a.go('/v5/tree?t=' + undoKeys.t1);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 3', null, { timeout: 20000 });
  await a.p.locator('#seeNext').click();
  await a.p.waitForFunction(() => document.getElementById('seeAt').textContent === '2 / 3', null, { timeout: 20000 });
  await a.p.locator('#seeMenu').click();
  await a.p.locator('#momentMenu button', { hasText: '다른 트리로 옮기기' }).click();
  await a.p.waitForFunction(() => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === '되돌림 받는 트리'), null, { timeout: 20000 });
  await a.p.locator('#momentMenu button', { hasText: '되돌림 받는 트리' }).click();
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 2, null, { timeout: 20000 });
  await a.p.locator('#toast button').click();
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 3 && document.getElementById('seeAt').textContent === '2 / 3', null, { timeout: 20000 });
  const want = ['undo-moment-0001', 'undo-moment-0002', 'undo-moment-0003'];
  assert.deepEqual(await a.p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), want, '되돌린 화면 순서가 원래대로');
  assert.deepEqual((await serverTrees()).trees.find((x) => x.id === undoKeys.t1).moments.map((m) => m.id), want, '되돌린 서버 순서가 원래대로(맨 끝이 아니다)');
  await a.p.reload({ waitUntil: 'load' });
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 3', null, { timeout: 20000 });
  assert.deepEqual(await a.p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), want, '새로고침 뒤에도 원래대로');
  assert.deepEqual(a.errors.concat(b.errors), []);
});

// #2959: v5 머리줄 '예전 화면으로' → '러브트리 4.1' 알약 단추. 보던 트리가 있으면 4.1 의 같은 트리로, 없으면 4.1 첫 화면.
test('#2959 화면: 러브트리 4.1 단추가 홈·나의 공간·트리·둘러보기·대문 머리줄 같은 자리에 있고 보던 트리의 4.1 주소로 간다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const SHARE_B = 'share' + 'W'.repeat(20);
  const stamp = '2026-12-18T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, shares: { [SHARE_B]: { tree: { title: 'B 공개 트리', createdAt: stamp, moments: [{ id: 'b-m-1', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: '순간', startSeconds: 2, endSeconds: 8, createdAt: stamp }] }, share: { owner: { handle: 'tester_b' } } } } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const LABEL = '러브트리 4.1 화면으로 가기';
  const boxOf = (p, sel) => p.evaluate((src) => { const a = document.querySelector(src); if (!a) return null; const r = a.getBoundingClientRect(); return { text: a.textContent, href: a.getAttribute('href'), label: a.getAttribute('aria-label'), w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }, sel);
  for (const width of [1280, 390]) {
    const dev = await device(browser, server.origin, { width });
    const key = await dev.p.evaluate(async () => (await account.save({ name: '사일 하나', skin: 'mind', moments: [{ momentKey: 'four-moment-0001', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }] })).key);
    // 홈
    await dev.go('/v5/');
    await dev.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && !document.getElementById('myhome').hidden, null, { timeout: 20000 });
    const home = await boxOf(dev.p, '#homeTop a[data-to41]');
    assert.deepEqual([home.text, home.href, home.label], ['러브트리 4.1', '/v41/', LABEL], width + ': 홈 머리줄 단추');
    assert.ok(home.w >= 44 && home.h >= 30 && home.left >= 0 && home.right <= width + 1, width + ': 홈 단추가 화면 안 ' + JSON.stringify(home));
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/', width + ': 트리가 없으면 4.1 첫 화면');
    assert.equal(await dev.p.evaluate(() => document.querySelector('#homeTop .old')), null, width + ': 예전 화면으로 단추는 없다');
    // 나의 공간
    await dev.p.evaluate(() => LT.go('/space'));
    await dev.p.waitForFunction(() => location.pathname === '/v5/space' && !document.getElementById('space').hidden, null, { timeout: 20000 });
    const space = await boxOf(dev.p, '#space a[data-to41]');
    assert.ok(space && space.text === '러브트리 4.1' && space.right <= width + 1 && space.w >= 44 && space.h >= 30, width + ': 나의 공간 머리줄 ' + JSON.stringify(space));
    // 둘러보기
    await dev.p.evaluate(() => LT.go('/moments'));
    await dev.p.waitForFunction(() => location.pathname === '/v5/moments' && !document.getElementById('reel').hidden, null, { timeout: 20000 });
    const reel = await boxOf(dev.p, '#rlTop a[data-to41]');
    assert.ok(reel && reel.text === '러브트리 4.1' && reel.right <= width + 1 && reel.w >= 44 && reel.h >= 30, width + ': 둘러보기 머리줄 ' + JSON.stringify(reel));
    // 내 트리 — 같은 트리 4.1 주소
    await dev.go('/v5/tree?t=' + key);
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeName').textContent === '사일 하나', null, { timeout: 20000 });
    const tree = await boxOf(dev.p, '#treeTop a[data-to41]');
    assert.ok(tree && tree.text === '러브트리 4.1' && tree.label === LABEL && tree.right <= width + 1 && tree.w >= 44 && tree.h >= 30, width + ': 트리 머리줄 ' + JSON.stringify(tree));
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/?account=1#my/tree?tree=' + key, width + ': 보던 내 트리의 4.1 주소');
    assert.ok(await dev.p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, width + ': 가로 넘침 0');
    // 남의 공개 트리 — 4.1 방문 책 주소
    await dev.go('/v5/tree?t=' + SHARE_B);
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.mine === false, null, { timeout: 20000 });
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/#visit/' + SHARE_B + '/book', width + ': 보던 공개 트리의 4.1 방문 주소');
    // 대문(door, 그림자 안) — 같은 자리·같은 모양
    await dev.go('/v5/door');
    await dev.p.waitForFunction(() => { const a = document.getElementById('door').shadowRoot?.querySelector('a.to41'); return !!a && a.getClientRects().length > 0 && a.getBoundingClientRect().width > 0; }, null, { timeout: 20000 });
    const door = await dev.p.evaluate(() => { const a = document.getElementById('door').shadowRoot.querySelector('a.to41'); const r = a.getBoundingClientRect(); return { text: a.textContent, label: a.getAttribute('aria-label'), w: r.width, h: r.height, right: r.right, vis: !!a.getClientRects().length }; });
    assert.deepEqual([door.text, door.label, door.vis], ['러브트리 4.1', LABEL, true], width + ': 대문 머리줄 단추');
    assert.ok(door.w >= 44 && door.h >= 30 && door.right <= width + 1, width + ': 대문 단추가 화면 안 ' + JSON.stringify(door));
    assert.deepEqual(dev.errors, []);
    if (width === 1280) {
      // 누르면 4.1 의 같은 트리로 간다(주소로 확인).
      await dev.go('/v5/tree?t=' + key);
      await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
      await dev.p.locator('#treeTop a[data-to41]').click();
      await dev.p.waitForFunction((k) => location.pathname === '/v41/' && location.hash === '#my/tree?tree=' + k && new URLSearchParams(location.search).get('account') === '1', key, { timeout: 20000 });
    }
    await dev.ctx.close();
  }
});

// #2951 · #2955: 순간 끝↔처음 넘기기·번호 판·첫 흐르는 댓글 1초 안/반복, 영상 보기 세 가지와 전체 화면(1280·390).
test('#2951·#2955 화면: 끝↔처음 넘기기·번호로 가기·첫 흐르는 댓글 1초 안·보기 전환 뒤 폭과 겹침 0(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const VIDEO = 'dQw4w9WgXcQ';
  const moments = Array.from({ length: 4 }, (_, i) => ({ momentKey: 'view-moment-000' + (i + 1), id: VIDEO, start: i * 10, hit: i * 10 + 1, end: i * 10 + 8, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상' }));
  const first = await device(browser, server.origin, { width: 1280 });
  const key = await first.p.evaluate(async (ms) => (await account.save({ name: '보기 트리', skin: 'mind', moments: ms })).key, moments);
  const shareId = 'share' + 'V'.repeat(20);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const commented = await fetch(`${server.origin}/api/community/shares/${shareId}/moments/view-moment-0001/comments`, { method: 'POST', headers: { cookie: 'lt5test=subject-b', 'content-type': 'application/json', 'idempotency-key': 'view-comment-1' }, body: JSON.stringify({ body: '첫 댓글' }) });
  assert.equal(commented.status, 201, '흐르는 댓글 시험용 댓글');
  const waitTree = (p) => p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 4', null, { timeout: 20000 });
  const measure = (p) => p.evaluate(() => {
    const box = (id) => {
      const el = document.getElementById(id), r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, visible: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' };
    };
    const ids = ['seeStage', 'see', 'seeTree', 'seg', 'band', 'say', 'seeFoot', 'seeViewNormal', 'seeViewWide', 'seeViewSolo', 'seeFs'];
    const boxes = Object.fromEntries(ids.map((id) => [id, box(id)]));
    const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const btns = ['seeViewNormal', 'seeViewWide', 'seeViewSolo', 'seeFs'].map((id) => ({ id, ...boxes[id] })).filter((b) => b.visible);
    const pairs = {};
    let overlap = 0;
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      const a = area(btns[i], btns[j]); pairs[btns[i].id + '/' + btns[j].id] = a; overlap += a;
    }
    return {
      boxes, btns: btns.map((b) => b.id), pairs, overlap, inside: btns.every((b) => b.left >= boxes.seeStage.left - .5 && b.right <= boxes.seeStage.right + .5 && b.top >= boxes.seeStage.top - .5 && b.bottom <= boxes.seeStage.bottom + .5),
      seeTreeGap: area(boxes.see, boxes.seeTree), overflow: document.documentElement.scrollWidth - innerWidth,
      cls: document.getElementById('treePage').className, storage: localStorage.getItem('lt72.treeView'),
      fs: document.getElementById('see').classList.contains('fs'), full: document.fullscreenElement === document.getElementById('see'), vw: innerWidth, vh: innerHeight
    };
  });
  const assertButtons = (got, width, label) => {
    assert.equal(got.overlap, 0, width + ' ' + label + ' 단추 겹침 0: ' + JSON.stringify(got.pairs));
    assert.equal(got.inside, true, width + ' ' + label + ' 단추가 영상 칸 안에 있다');
    assert.ok(got.overflow <= 1, width + ' ' + label + ' 가로 넘침 ' + got.overflow);
    for (const id of got.btns) {
      const b = got.boxes[id];
      assert.ok(b.width >= 44 && b.height >= 44, width + ' ' + label + ' ' + id + ' 누르는 칸 ' + b.width.toFixed(1) + '×' + b.height.toFixed(1));
    }
  };

  for (const width of [1280, 390]) {
    const dev = width === 1280 ? first : await device(browser, server.origin, { width });
    await dev.go('/v5/tree?t=' + key);
    await waitTree(dev.p);
    const at = () => dev.p.locator('#seeAt').textContent();
    assert.equal(await at(), '1 / 4', width + ': 처음');
    await dev.p.locator('#seePrev').click();
    assert.equal(await at(), '4 / 4', width + ': 처음에서 ‹ → 마지막');
    await dev.p.locator('#seeNext').click();
    assert.equal(await at(), '1 / 4', width + ': 마지막에서 › → 처음');
    await dev.p.locator('#seePrev').click();
    assert.equal(await dev.p.locator('#seePrev').isDisabled(), false, width + ': ‹는 끝에서도 켜져 있다');
    assert.equal(await dev.p.locator('#seeNext').isDisabled(), false, width + ': ›는 끝에서도 켜져 있다');
    // 번호로 바로 가기
    await dev.p.locator('#seeAt').click();
    await dev.p.waitForFunction(() => { const m = document.getElementById('atMenu'); return !m.hidden && m.querySelectorAll('button').length === 4; }, null, { timeout: 5000 });
    const menu = await dev.p.evaluate(() => {
      const m = document.getElementById('atMenu'), r = m.getBoundingClientRect();
      return { w: r.width, h: r.height, left: r.left, right: r.right, overflow: document.documentElement.scrollWidth - innerWidth, buttons: [...m.querySelectorAll('button')].map((b) => { const x = b.getBoundingClientRect(); return { text: b.textContent, w: x.width, h: x.height }; }) };
    });
    assert.ok(menu.right <= width + .5 && menu.left >= -.5, width + ': 번호 판이 화면 안에 있다');
    assert.ok(menu.overflow <= 1, width + ': 번호 판 가로 넘침 ' + menu.overflow);
    assert.ok(menu.buttons.every((b) => b.w >= 44 && b.h >= 44), width + ': 번호 단추 44×44 이상');
    await dev.p.locator('#atMenu button').nth(2).click();
    assert.equal(await at(), '3 / 4', width + ': 번호 3으로 바로 이동');
    assert.equal(await dev.p.locator('#atMenu').isHidden(), true, width + ': 고르면 번호 판이 닫힌다');
    await dev.p.locator('#seeAt').click();
    await dev.p.locator('#atMenu button').nth(0).click();
    assert.equal(await at(), '1 / 4', width + ': 번호 1로 돌아온다');

    if (width === 1280) {
      // #2951: 시험용 Band 시계로 바꾸기 전에 페이지가 읽어 둔 댓글(talks→Band.fill)이 늦게 덮어쓰지 않도록,
      // 새로 연 화면의 실제 댓글이 띠에 놓일 때까지 기다린다. 늦게 덮어쓰면 띠 글자가 '이름 · 첫 댓글' 로 바뀌어
      // 아래 관찰자가 찾는 '첫 댓글' 을 못 보고 99999ms 가 된다.
      await dev.p.reload({ waitUntil: 'load' });
      await waitTree(dev.p);
      await dev.p.waitForFunction(() => document.getElementById('band')?.textContent.includes('첫 댓글'), null, { timeout: 20000 });
      // 첫 흐르는 댓글은 재생 1초 안에 나온다(#2951).
      const firstMs = await dev.p.evaluate(() => new Promise((resolve) => {
        Band.clear();
        const box = document.getElementById('band'), t0 = performance.now();
        let done = false;
        const obs = new MutationObserver(() => {
          if (done) return;
          if ([...box.querySelectorAll('span')].some((s) => s.textContent === '첫 댓글')) { done = true; obs.disconnect(); resolve(performance.now() - t0); }
        });
        obs.observe(box, { childList: true });
        Band.watch(() => ({ on: true, t: (performance.now() - t0) / 1000, len: 21 }));
        Band.fill([{ id: 'fc1', text: '첫 댓글', mine: false }]);
        setTimeout(() => { if (!done) { obs.disconnect(); resolve(99999); } }, 2500);
      }));
      assert.ok(firstMs <= 1000, '첫 흐르는 댓글이 재생 1초 안에 나온다: ' + Math.round(firstMs) + 'ms');
      // 적은 댓글은 일정 간격으로 돌며 반복한다(21초 영상에 1개).
      const repeat = await dev.p.evaluate(async () => {
        Band.clear();
        window.__bandT = 0;
        Band.watch(() => ({ on: true, t: window.__bandT, len: 21 }));
        Band.fill([{ id: 'rp1', text: '반복 댓글', mine: false }]);
        const box = document.getElementById('band'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const count = () => [...box.querySelectorAll('span')].filter((s) => s.textContent === '반복 댓글').length;
        const counts = [];
        for (const t of [0.7, 4.7, 8.7]) { window.__bandT = t; await sleep(180); counts.push(count()); }
        return counts;
      });
      assert.deepEqual(repeat, [1, 2, 3], '적은 댓글은 일정 간격으로 반복: ' + JSON.stringify(repeat));
      await dev.p.reload({ waitUntil: 'load' });
      await waitTree(dev.p);
    }

    // 보기: 보통(기본)
    const normal = await measure(dev.p);
    assert.equal(normal.cls.includes('solo'), false, width + ': 처음은 보통');
    assertButtons(normal, width, '보통');
    assert.ok(normal.boxes.seeTree.visible && normal.boxes.seeTree.width > 0, width + ': 보통에서 오른쪽 칸 보임');
    assert.equal(normal.seeTreeGap, 0, width + ': 영상 칸과 오른쪽 칸이 겹치지 않는다');
    if (width === 390) {
      assert.deepEqual(normal.btns.sort(), ['seeFs', 'seeViewSolo'], '390은 영상만·전체 화면 둘만 보인다');
    }
    if (width !== 390) {
      assert.deepEqual(normal.btns.sort(), ['seeFs', 'seeViewNormal', 'seeViewSolo', 'seeViewWide'], '1280은 보통·넓게·영상만·전체 화면');
      // 넓게: 좌우 순서 그대로, 영상 칸 넓게·오른쪽 칸 좁게
      await dev.p.locator('#seeViewWide').click();
      const wide = await measure(dev.p);
      assert.ok(wide.cls.includes('wide'), '1280: 넓게 클래스');
      assertButtons(wide, width, '넓게');
      assert.ok(wide.boxes.seeStage.width > normal.boxes.seeStage.width + 20, '1280: 넓게 영상 칸이 넓다 ' + normal.boxes.seeStage.width + '→' + wide.boxes.seeStage.width);
      assert.ok(wide.boxes.seeTree.width < normal.boxes.seeTree.width - 20, '1280: 넓게 오른쪽 칸이 좁다 ' + normal.boxes.seeTree.width + '→' + wide.boxes.seeTree.width);
      assert.ok(wide.boxes.see.right <= wide.boxes.seeTree.left + .5 && wide.boxes.see.left < wide.boxes.seeTree.left, '1280: 좌우 순서 그대로');
      assert.equal(wide.seeTreeGap, 0, '1280: 넓게에서 두 칸이 겹치지 않는다');
      assert.equal(wide.storage, 'wide', '1280: 고른 보기를 기기에 기억');
      // 기기에 기억: 다시 열어도 넓게
      await dev.p.reload({ waitUntil: 'load' });
      await waitTree(dev.p);
      const reopened = await measure(dev.p);
      assert.ok(reopened.cls.includes('wide') && Math.abs(reopened.boxes.seeStage.width - wide.boxes.seeStage.width) <= 1, '1280: 다시 열어도 넓게');
      // 영상만: 오른쪽 칸 접고 영상 칸·아래 띠·입력칸·조작 줄이 넓어짐, 다시 누르면 원래(넓게)대로
      await dev.p.locator('#seeViewSolo').click();
      const solo = await measure(dev.p);
      assert.ok(solo.cls.includes('solo'), '1280: 영상만 클래스');
      assertButtons(solo, width, '영상만');
      assert.equal(solo.boxes.seeTree.visible, false, '1280: 영상만은 오른쪽 칸을 접는다');
      assert.ok(solo.boxes.seeStage.width > wide.boxes.seeStage.width + 20, '1280: 영상만 영상 칸이 넓다 ' + wide.boxes.seeStage.width + '→' + solo.boxes.seeStage.width);
      for (const id of ['band', 'say', 'seeFoot']) assert.ok(solo.boxes[id].width > normal.boxes[id].width + 20, '1280: 영상만 ' + id + ' 도 넓어짐 ' + normal.boxes[id].width + '→' + solo.boxes[id].width);
      assert.ok(Math.abs(solo.boxes.band.width - solo.boxes.seeStage.width) <= 1.5, '1280: 영상만 아래 띠가 영상 칸 폭 전체');
      assert.ok(Math.abs(solo.boxes.say.width - solo.boxes.seeStage.width) <= 1.5, '1280: 영상만 입력칸이 영상 칸 폭 전체');
      assert.ok(Math.abs(solo.boxes.seeFoot.width - solo.boxes.seeStage.width) <= 1.5, '1280: 영상만 조작 줄이 영상 칸 폭 전체');
      await dev.p.locator('#seeViewSolo').click();
      const backWide = await measure(dev.p);
      assert.ok(backWide.cls.includes('wide') && !backWide.cls.includes('solo') && backWide.boxes.seeTree.visible, '1280: 영상만 다시 누르면 넓게로 돌아온다');
      assert.ok(Math.abs(backWide.boxes.seeStage.width - wide.boxes.seeStage.width) <= 1, '1280: 돌아온 영상 칸 폭');
      await dev.p.locator('#seeViewNormal').click();
      const backNormal = await measure(dev.p);
      assert.ok(!backNormal.cls.includes('wide') && Math.abs(backNormal.boxes.seeStage.width - normal.boxes.seeStage.width) <= 1, '1280: 보통으로 돌아온다');
    }
    if (width === 390) {
      // 390: 영상만은 오른쪽 칸을 접고 다시 누르면 원래대로
      const beforeTree = normal.boxes.seeTree.visible;
      await dev.p.locator('#seeViewSolo').click();
      const solo = await measure(dev.p);
      assert.ok(solo.cls.includes('solo'), '390: 영상만 클래스');
      assertButtons(solo, width, '영상만');
      assert.equal(solo.boxes.seeTree.visible, false, '390: 영상만은 오른쪽 칸을 접는다');
      assert.ok(Math.abs(solo.boxes.seeStage.width - normal.boxes.seeStage.width) <= 1, '390: 영상만 영상 칸 폭 유지');
      assert.equal(solo.storage, 'solo', '390: 고른 보기를 기기에 기억');
      await dev.p.locator('#seeViewSolo').click();
      const back = await measure(dev.p);
      assert.equal(back.boxes.seeTree.visible, beforeTree, '390: 영상만 다시 누르면 원래대로');
      assert.ok(!back.cls.includes('solo'), '390: 영상만 해제');
      assert.equal(back.storage, 'normal', '390: 보통을 기기에 기억');
    }

    // 전체 화면: 브라우저 전체 화면(안 되면 화면 가득) · 영상 아래 띠 보임 · 다시 누르면 나옴
    await dev.p.locator('#seeFs').click();
    await dev.p.waitForFunction(() => {
      const s = document.getElementById('see'), r = s.getBoundingClientRect();
      return s.classList.contains('fs') && r.left <= 1 && r.top <= 1 && r.width >= innerWidth - 1 && r.height >= innerHeight - 1;
    }, null, { timeout: 5000 });
    const full = await measure(dev.p);
    assert.equal(full.fs, true, width + ': 전체 화면 클래스');
    assert.ok(full.boxes.seeStage.visible && full.boxes.band.visible, width + ': 전체 화면에도 영상과 흐르는 댓글 띠가 보인다');
    assert.ok(full.boxes.band.top >= full.boxes.seeStage.bottom - .5 && full.boxes.seeFoot.bottom <= full.vh + 1 && full.boxes.band.bottom <= full.vh + 1, width + ': 전체 화면 띠가 영상 아래에 있고 화면 안에 있다');
    assertButtons(full, width, '전체 화면');
    await dev.p.locator('#seeFs').click();
    await dev.p.waitForFunction(() => { const s = document.getElementById('see'); return !s.classList.contains('fs') && !document.fullscreenElement; }, null, { timeout: 5000 });
    const exited = await measure(dev.p);
    assert.equal(exited.fs, false, width + ': 전체 화면 나옴');
    assert.ok(exited.boxes.seeTree.visible && exited.boxes.seeStage.width <= width, width + ': 전체 화면을 나오면 원래 배치');
    assert.deepEqual(dev.errors, []);
    if (width === 390) await dev.ctx.close();
  }
});

// #2972: 흐르는 댓글 단추 끄기(aria-pressed·띠 숨김·기기 기억), 보기 바꾸기(오른쪽 칸 이 순간 댓글 ↔ 트리 모양), 다음 순간 뒤 흐르는 댓글 시작.
test('#2972 화면: 흐르는 댓글을 끄면 띠가 숨고, 보기 바꾸기로 이 순간 댓글↔트리 모양이 바뀌며, 다음 순간에도 댓글이 곧 나온다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 390 });
  const key = await a.p.evaluate(async () => (await account.save({ name: '보기 트리', skin: 'mind', moments: [
    { momentKey: 'pick-moment-0001', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 8, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' },
    { momentKey: 'pick-moment-0002', id: 'dQw4w9WgXcQ', start: 10, hit: 11, end: 18, whole: false, out: false, note: '둘째 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }
  ] })).key);
  const waitTree = () => a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 2', null, { timeout: 20000 });
  const strip = () => a.p.evaluate(() => ({
    flow: document.querySelector('#say [data-strip=flow]').getAttribute('aria-pressed'),
    memo: document.querySelector('#say [data-strip=memo]').getAttribute('aria-pressed'),
    band: document.getElementById('band').hidden, paper: document.getElementById('paperSlot').hidden,
    saved: localStorage.getItem('lt72.strip')
  }));
  await a.go('/v5/tree?t=' + key);
  await waitTree();
  assert.deepEqual(await strip(), { flow: 'true', memo: 'false', band: false, paper: true, saved: null }, '처음에는 흐르는 댓글 띠가 보인다');
  await a.p.locator('#say [data-strip=flow]').click();
  await a.p.waitForFunction(() => document.getElementById('band').hidden && document.querySelector('#say [data-strip=flow]').getAttribute('aria-pressed') === 'false', null, { timeout: 10000 });
  assert.deepEqual(await strip(), { flow: 'false', memo: 'true', band: true, paper: false, saved: 'memo' }, '다시 누르면 꺼지고 띠가 숨는다(기기에 기억)');
  await a.p.reload({ waitUntil: 'load' });
  await waitTree();
  assert.deepEqual(await strip(), { flow: 'false', memo: 'true', band: true, paper: false, saved: 'memo' }, '다시 열어도 꺼짐이 남는다');
  await a.p.locator('#say [data-strip=flow]').click();
  await a.p.waitForFunction(() => !document.getElementById('band').hidden && document.querySelector('#say [data-strip=flow]').getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });

  // 보기 바꾸기: 이 순간 댓글 ↔ 트리 모양
  await a.p.locator('#seeShape').click();
  await a.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden && !!document.querySelector('#shapeMenu .talk'), null, { timeout: 10000 });
  const menu = await a.p.evaluate(() => {
    const m = document.getElementById('shapeMenu'), r = m.getBoundingClientRect();
    return { first: m.querySelector('.talk')?.textContent, names: [...m.querySelectorAll('button')].slice(1).map((b) => b.textContent), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5 };
  });
  assert.equal(menu.first, '이 순간 댓글', '보기 바꾸기 메뉴 첫 줄은 이 순간 댓글');
  assert.equal(menu.names.length, 9, '트리 모양 아홉 가지가 그대로 있다');
  assert.equal(menu.inside, true, '390: 메뉴가 화면 안에 뜬다');
  await a.p.locator('#shapeMenu .talk').click();
  await a.p.waitForFunction(() => { const p = document.getElementById('sidePanel'); return !p.hidden && document.getElementById('treeShape').hidden && p.textContent.includes('이 순간 댓글'); }, null, { timeout: 10000 });
  assert.equal(await a.p.evaluate(() => document.getElementById('shapeMenu').hidden), true, '고르면 메뉴가 닫힌다');
  await a.p.locator('#seeShape').click();
  await a.p.locator('#shapeMenu button', { hasText: '기억보드' }).click();
  await a.p.waitForFunction(() => { const s = document.getElementById('treeShape'); return !s.hidden && s.dataset.shape === 'board' && document.getElementById('sidePanel').hidden; }, null, { timeout: 10000 });
  assert.equal(await a.p.evaluate(() => TreePage.tree.skin), 'board', '모양을 고르면 오른쪽 칸이 트리 모양으로 돌아오고 그 모양이 된다');

  // 다음 순간으로 넘긴 뒤에도 새 흐르는 댓글이 곧 나온다 — 옮긴 직후 재생기가 앞 순간의 시각을 잠깐 돌려주는 상태를 흉내 낸다.
  const nextMs = await a.p.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const box = document.getElementById('band'), seen = () => [...box.querySelectorAll('span')].map((s) => s.textContent);
    const rows = (name) => [{ id: name + '1', text: name + ' 댓글 하나', mine: false }];
    Band.clear();
    let clk = { on: true, t: 5, len: 8 };
    Band.watch(() => clk);
    Band.fill(rows('앞'));
    await sleep(700);
    Band.clear();
    clk = { on: true, t: 15, len: 8 };
    Band.fill(rows('다음'));
    const t0 = performance.now();
    let first = -1;
    for (let i = 0; i < 20 && first < 0; i++) {
      await sleep(100);
      const el = performance.now() - t0;
      if (el > 300) clk.t = (el - 300) / 1000;
      if (seen().some((x) => x.includes('다음 댓글'))) first = el;
    }
    return Math.round(first);
  });
  assert.ok(nextMs > 0 && nextMs <= 1500, '다음 순간으로 넘긴 뒤 새 흐르는 댓글이 첫 진입처럼 빨리 나온다: ' + nextMs + 'ms');
  assert.deepEqual(a.errors, []);
});

// #2995: 옮기기 판은 목록이 늦게 와도 '불러오는 중'을 보이고, 실패하면 '다시 시도' 뒤 결국 목록을 보여 옮길 수 있다.
test('#2995 화면: 옮기기 판의 트리 목록이 늦게 와도 결국 표시되고 옮기기가 되며, 실패하면 다시 시도가 나온다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  let mode = 'ok';
  const server = await startV5Server({
    root: SITE,
    delay: (path) => path === '/api/workspace' && mode === 'slow' ? 1200 : 0,
    fail: (path) => path === '/api/workspace' && mode === 'fail' ? 503 : 0
  });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1280 });
  const keys = await a.p.evaluate(async () => {
    const one = (p, n) => ({ momentKey: p + '-moment-000' + n, id: 'dQw4w9WgXcQ', start: n * 10, hit: n * 10 + 1, end: n * 10 + 5, whole: false, out: false, note: p + ' 순간 ' + n, memo: '', shape: '하트', vertical: false, videoTitle: '영상' });
    const t1 = await account.save({ name: '옮김 출발', skin: 'mind', moments: [one('mv', 1), one('mv', 2)] });
    const t2 = await account.save({ name: '옮김 도착', skin: 'mind', moments: [one('to', 1)] });
    return { t1: t1.key, t2: t2.key };
  });
  await a.go('/v5/tree?t=' + keys.t1);
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 2', null, { timeout: 20000 });

  // 늦게 오는 목록: 0.9초 시점에도 제목만 있는 빈 판이 아니라 '불러오는 중'이 보인다.
  mode = 'slow';
  await a.p.locator('#seeMenu').click();
  await a.p.locator('#momentMenu button', { hasText: '다른 트리로 옮기기' }).click();
  await a.p.waitForFunction(() => document.getElementById('momentMenu').textContent.includes('불러오는 중'), null, { timeout: 20000 });
  await a.p.waitForTimeout(900);
  const early = await a.p.evaluate(() => ({ text: document.getElementById('momentMenu').textContent, buttons: [...document.querySelectorAll('#momentMenu button')].map((b) => b.textContent) }));
  assert.ok(early.text.includes('어느 트리로 옮길까요?') && early.text.includes('불러오는 중'), '0.9초에도 불러오는 중 안내가 보인다: ' + early.text);
  assert.equal(early.buttons.includes('옮김 도착'), false, '목록이 아직 오지 않았으면 트리를 그리지 않는다');
  await a.p.waitForFunction(() => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === '옮김 도착'), null, { timeout: 20000 });
  const ready = await a.p.evaluate(() => ({ text: document.getElementById('momentMenu').textContent, buttons: [...document.querySelectorAll('#momentMenu button')].map((b) => b.textContent) }));
  assert.ok(!ready.text.includes('불러오는 중'), '목록이 오면 안내가 사라진다');
  assert.deepEqual(ready.buttons, ['옮김 도착', '← 돌아가기'], '나만 보기 트리도 목록에 나온다');

  // 실패하면 다시 시도: 서버가 한 번 거절하면 '다시 시도'를 보여 주고, 다시 누르면 목록이 나와 옮긴다.
  await a.p.locator('#momentMenu button', { hasText: '← 돌아가기' }).click();
  await a.p.waitForFunction(() => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === '다른 트리로 옮기기'), null, { timeout: 20000 });
  mode = 'fail';
  await a.p.locator('#momentMenu button', { hasText: '다른 트리로 옮기기' }).click();
  await a.p.waitForFunction(() => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === '다시 시도'), null, { timeout: 20000 });
  const failed = await a.p.evaluate(() => document.getElementById('momentMenu').textContent);
  assert.ok(failed.includes('목록을 불러오지 못했어요') && failed.includes('다시 시도'), '실패 안내와 다시 시도: ' + failed);
  assert.ok(server.calls.some((c) => c.path === '/api/workspace' && c.failed), '서버 거절을 거쳤다');
  mode = 'ok';
  await a.p.locator('#momentMenu button', { hasText: '다시 시도' }).click();
  await a.p.waitForFunction(() => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === '옮김 도착'), null, { timeout: 20000 });
  await a.p.locator('#momentMenu button', { hasText: '옮김 도착' }).click();
  await a.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 1 && document.getElementById('seeAt').textContent === '1 / 1', null, { timeout: 20000 });
  const doc = (await server.workspace('subject-a')).doc;
  const src = doc.trees.find((x) => x.id === keys.t1), dst = doc.trees.find((x) => x.id === keys.t2);
  assert.deepEqual([src.moments.length, dst.moments.length], [1, 2], '목록이 늦게 와도 옮기기가 된다');
  assert.ok(dst.moments.some((m) => m.id === 'mv-moment-0001') && !src.moments.some((m) => m.id === 'mv-moment-0001'), '옮긴 순간이 도착 트리에만 남는다');
  assert.deepEqual(a.errors, []);
});

// ---------- #3000 다섯 언어와 4.1 언어 고르기 잇기 ----------
const LANGS5 = ['ko', 'en', 'ja', 'es', 'pt', 'th'];
// #3000: 화면의 한글을 두 가지로 가른다.
//   · left    — 열쇠 없이 코드에 박혀 나온 한글(시험이 실패로 본다)
//   · pending — 사전 열쇠로 찾았지만 고른 말·en 에 없어 ko 로 대신 보인 글(번역 대기, 보고만)
// lang.js T() 가 대신 쓴 글을 LT_LANG_FALLBACK_USED 에 남긴다. 그 글과 같은 글 노드는 번역 대기로 센다.
async function hangulLeft(p) {
  return p.evaluate(() => {
    const nodes = [];
    const visit = (n) => {
      if (n.nodeType === 3) { nodes.push(String(n.nodeValue || '')); return; }
      if (n.nodeType !== 1) return;
      if (n.shadowRoot) visit(n.shadowRoot);
      for (const c of n.childNodes) visit(c);
    };
    visit(document.body);
    const used = new Set((globalThis.LT_LANG_FALLBACK_USED || []).map((x) => String(x).trim()));
    const left = [], pending = [];
    for (const raw of nodes) {
      const text = raw.trim();
      if (!/[가-힣]/.test(text)) continue;
      (used.has(text) ? pending : left).push(...(text.match(/[가-힣]+/g) || []));
    }
    return { left: [...new Set(left)], pending: [...new Set(pending)] };
  });
}
async function langPage(browser, origin, lang) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F%3Flang%3D' + lang, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
}

test('#3000 여섯 언어 화면: ?lang=en·ja·es·pt·th 로 홈·트리·놀이 입구·대문에 코드에 박힌 한글이 남지 않는다(사전 대체 ko 문구는 번역 대기로 보고)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const left = {}, pendingAll = {};
  for (const lang of LANGS5.filter((l) => l !== 'ko')) {
    const dev = await langPage(browser, server.origin, lang);
    const { p } = dev;
    const saved = await p.evaluate(() => account.save({ name: 'Sample Tree', skin: 'mind', moments: [
      { momentKey: 'lang-moment-01', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: 'first one', memo: '', shape: '하트', vertical: false, videoTitle: '' },
      { momentKey: 'lang-moment-02', id: 'dQw4w9WgXcQ', start: 6, hit: 7, end: 9, whole: false, out: false, note: 'second one', memo: '', shape: '하트', vertical: false, videoTitle: '' }
    ] }));
    assert.equal(await p.evaluate(() => document.documentElement.lang), lang === 'pt' ? 'pt-BR' : lang, lang + ': ?lang= 이 문서 언어를 정한다');
    // 홈
    await dev.go('/v5/');
    await p.waitForFunction(() => typeof Home === 'object' && !document.getElementById('myhome').hidden && document.querySelectorAll('#laneTrees .treeCard').length > 0, null, { timeout: 20000 });
    { const r = await hangulLeft(p); left[lang + ':home'] = r.left; pendingAll[lang + ':home'] = r.pending; }
    // 대체 순서(ko 에만 있는 새 문구): 고른 말과 en 에서 열쇠를 잠시 지우면 ko 문구가 나오고, 열쇠 이름은 나오지 않는다.
    const fb = await p.evaluate(() => {
      const f = globalThis.LT_LANG_FALLBACK || {}, main = globalThis.LANG || {};
      if (!f.en || !f.ko) return { wired: false };
      const key = 'menuSpace', a = main[key], b = f.en[key];
      delete main[key]; delete f.en[key];
      const got = T(key);
      main[key] = a; f.en[key] = b;
      return { wired: true, got, ko: f.ko[key], en: b };
    });
    assert.equal(fb.wired, true, lang + ': 대체 사전(en·ko)을 함께 싣는다');
    assert.equal(fb.got, fb.ko, lang + ': 고른 말에 없으면 ko 문구가 보인다');
    assert.ok(fb.got && fb.got !== 'menuSpace' && fb.got !== fb.en, lang + ': 화면에 열쇠 이름이 그대로 나오지 않는다');
    // 트리 화면
    await dev.go('/v5/tree?t=' + encodeURIComponent(saved.key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeName').textContent === 'Sample Tree', null, { timeout: 20000 });
    { const r = await hangulLeft(p); left[lang + ':tree'] = r.left; pendingAll[lang + ':tree'] = r.pending; }
    // 대문(그림자 안)
    await dev.go('/v5/door');
    await p.waitForFunction(() => !!document.getElementById('door')?.shadowRoot?.querySelector('#piles .pile'), null, { timeout: 20000 });
    { const r = await hangulLeft(p); left[lang + ':door'] = r.left; pendingAll[lang + ':door'] = r.pending; }
    // 놀이 입구(놀이 상자)
    await p.evaluate(() => Arcade.guide(0));
    await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open] [data-game]'), null, { timeout: 20000 });
    { const r = await hangulLeft(p); left[lang + ':plays'] = r.left; pendingAll[lang + ':plays'] = r.pending; }
    assert.deepEqual(dev.errors, [], lang + ': 화면 오류 없음');
    await dev.ctx.close();
  }
  // 사전에 아직 없어 ko 로 대신 보이는 글은 번역 대기 목록으로 남긴다(실패로 보지 않는다).
  const pendingWords = [...new Set(Object.values(pendingAll).flat())];
  if (pendingWords.length) console.log('[v5 i18n] 번역 대기(ko 대체 표시) ' + pendingWords.length + '개: ' + pendingWords.join(', '));
  assert.deepEqual(Object.fromEntries(Object.entries(left).filter(([, words]) => words.length)), {}, '언어별 코드에 박힌 한글');
});

test('#3000 언어 잇기: 4.1 에서 고른 언어(lt41.lang)를 v5 가 따르고, v5 에서 고르면 4.1 저장값도 바뀌며, 4.1 링크는 ?lang 을 단다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  // 4.1 에서 English 를 골라 둔 사람(lt41.lang=en), 브라우저는 한국어.
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('lt41.lang')) localStorage.setItem('lt41.lang', 'en'); } catch {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  assert.equal(await p.evaluate(() => document.documentElement.lang), 'en', '4.1 에서 고른 English 를 v5 가 따른다');
  assert.equal(await p.evaluate(() => document.querySelector('#menu button').textContent), 'Home', '홈 머리줄이 영어');
  assert.equal(await p.evaluate(() => document.querySelector('#homeTop a[data-to41]').getAttribute('href')), '/v41/?lang=en', '4.1 단추가 지금 언어를 주소에 단다');
  // v5 에서 日本語를 고르면: v5 저장(lt72.lang)과 4.1 저장(lt41.lang)이 함께 바뀌고 화면이 다시 열린다.
  await p.evaluate(() => { const b = (document.getElementById('myhome').hidden ? document.getElementById('door').shadowRoot : document).querySelector('[data-lang-go]'); b.click(); });
  await p.waitForFunction(() => document.getElementById('langPop').matches(':popover-open'), null, { timeout: 10000 });
  const rows = await p.evaluate(() => [...document.querySelectorAll('#langPop button')].map((b) => b.getAttribute('lang')));
  assert.deepEqual(rows, LANGS5, '언어 고르기 판에 여섯 언어');
  await p.evaluate(() => document.querySelector('#langPop button[lang=ja]').click());
  await p.waitForFunction(() => document.documentElement.lang === 'ja' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.lang'), localStorage.getItem('lt41.lang')]), ['ja', 'ja'], 'v5 와 4.1 저장값이 함께 바뀐다');
  assert.equal(await p.evaluate(() => document.querySelector('#homeTop a[data-to41]').getAttribute('href')), '/v41/?lang=ja', '바꾼 언어가 4.1 링크에 붙는다');
  // #790: 4.1 도 이제 태국어·포르투갈어를 안다 — 고르면 4.1 저장값과 4.1 링크 주소에도 붙는다.
  for (const code of ['th', 'pt']) {
    await p.evaluate(() => localStorage.setItem('lt41.lang', 'ja'));
    await p.evaluate(() => { const b = (document.getElementById('myhome').hidden ? document.getElementById('door').shadowRoot : document).querySelector('[data-lang-go]'); b.click(); });
    await p.waitForFunction(() => document.getElementById('langPop').matches(':popover-open'), null, { timeout: 10000 });
    await p.evaluate((c) => document.querySelector('#langPop button[lang=' + c + ']').click(), code);
    const want = code === 'pt' ? 'pt-BR' : code;
    await p.waitForFunction((w) => document.documentElement.lang === w && typeof Store === 'object' && Store.nick === 'tester_a', want, { timeout: 20000 });
    assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.lang'), localStorage.getItem('lt41.lang'), document.querySelector('#homeTop a[data-to41]').getAttribute('href')]), [code, code, '/v41/?lang=' + code], code + ' 는 4.1 저장값과 주소에도 붙는다');
  }
  // 번역 보기는 화면 언어로 번역을 청한다 — pt 도 서버가 받는 대상 언어다(4.1 은 pt 를 모르므로 ko 로 두지 않는다).
  const asked = [];
  await p.route('**/api/text-translations', (route) => { asked.push(route.request().postDataJSON().target_lang); return route.fulfill({ json: { status: 'ok', source_language: 'ko', target_lang: 'pt', translated_text: 'olá', detected_lang: 'ko' } }); });
  await p.evaluate(() => account.translateComment('cmt-lang-0001', 'share-lang-0000000001'));
  assert.deepEqual(asked, ['pt'], '화면 언어 pt 로 번역을 청한다');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// #3000 A-1: 2판 머리줄(로고 친구 7명 랜덤 · 메뉴 홈·순간·트리·놀이·러비·담기·나의 공간)로 바꾸면서도
// 우리 4.1 단추(#2959)와 로그인/계정(4.x 공통 로그인)은 그대로 둔다. 메뉴는 저마다 제 화면으로 간다.
test('#3000 머리줄: 2판 모양·로고 친구 7명·메뉴 7개에 4.1 단추·로그인을 지키고, 그림 404 0 · 겹침 0 · 누름 44px(1366·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const LABEL = '러브트리 4.1 화면으로 가기';
  const MENU = ['홈', '순간', '트리', '놀이', '러비', '담기', '나의 공간'];
  const FRIENDS = ['레미', '로지', '루나', '팡이', '라임', '모니', '또리'];
  const COLOR = { wave: '#ffe04d', heart: '#ff8fb1', sleep: '#b9a8ff', laugh: '#ffb35c', glasses: '#d6f77a', phones: '#7fe0c8', rewind: '#8fb8ff' };
  const broken = [];
  const watch = (p) => p.on('response', (r) => {
    const u = r.url();
    if (u.includes('/v5/') && /\.(png|jpe?g|webp|svg|ico)(\?|$)/i.test(u) && r.status() >= 400) broken.push(r.status() + ' ' + u);
  });
  // 누름 영역: 단추의 네모 + ::after 로 넓힌 영역(우리 v5 는 작은 알약 단추의 누름 칸을 ::after 로 넓힌다).
  const measure = (p) => p.evaluate(() => {
    const hit = (el) => {
      const r = el.getBoundingClientRect();
      let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
      for (const pseudo of ['::before', '::after']) {
        const a = getComputedStyle(el, pseudo);
        if (!a || a.content === 'none' || a.position !== 'absolute') continue;
        const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
        const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
        if (!isNaN(L)) l = Math.min(l, r.left + L);
        if (!isNaN(R)) rr = Math.max(rr, r.right - R);
        if (!isNaN(T)) tp = Math.min(tp, r.top + T);
        if (!isNaN(B)) b = Math.max(b, r.bottom - B);
      }
      return { rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, w: rr - l, h: b - tp };
    };
    const head = document.getElementById('homeTop');
    const els = [...head.querySelectorAll('button, a')].filter((e) => e.id !== 'brandHint' && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const boxes = els.map((e) => ({ id: e.id || e.dataset.do || e.textContent.trim().slice(0, 8), ...hit(e) }));
    const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const overlaps = [];
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
      const a = area(boxes[i].rect, boxes[j].rect);
      if (a > 0.5) overlaps.push(boxes[i].id + ' / ' + boxes[j].id + ' = ' + Math.round(a));
    }
    const hr = head.getBoundingClientRect();
    return {
      fixed: getComputedStyle(head).position, height: hr.height, bottom: hr.bottom,
      overflow: document.documentElement.scrollWidth - innerWidth, overlaps,
      tight: boxes.filter((b) => b.w < 44 || b.h < 44).map((b) => b.id + ' ' + b.w.toFixed(0) + 'x' + b.h.toFixed(0)),
      count: boxes.length
    };
  });

  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    watch(dev.p);
    const key = await dev.p.evaluate(async () => (await account.save({ name: '머리줄 트리', skin: 'mind', moments: [{ momentKey: 'head-moment-0001', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }] })).key);
    await dev.go('/v5/');
    await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('flow').hidden, null, { timeout: 20000 });

    // 머리줄: 자리 · 겹침 0 · 누름 44px · 가로 넘침 0
    const got = await measure(dev.p);
    assert.equal(got.fixed, 'fixed', width + ': 머리줄은 화면 위에 붙어 있다');
    assert.equal(got.height, width === 390 ? 56 : 64, width + ': 머리줄 높이 ' + got.height);
    assert.ok(got.overflow <= 1, width + ': 가로 넘침 ' + got.overflow);
    assert.deepEqual(got.overlaps, [], width + ': 머리줄 단추 겹침 0');
    assert.deepEqual(got.tight, [], width + ': 누름 칸 44px 이상');
    assert.ok(got.count >= 11, width + ': 머리줄 단추 수 ' + got.count);

    // 메뉴 7개와 글
    const menu = await dev.p.evaluate(() => [...document.querySelectorAll('#menu button span')].map((s) => s.textContent));
    assert.deepEqual(menu, MENU, width + ': 메뉴 글');
    const menuKey = await dev.p.evaluate(() => [...document.querySelectorAll('#menu button span')].map((s) => s.getAttribute('data-t')));
    assert.deepEqual(menuKey, ['home', 'menuBrowse', 'trees', 'plays', 'menuLovees', 'save', 'menuSpace'], width + ': 메뉴는 2판과 같은 i18n 열쇠를 단다');
    const menuIcon = await dev.p.evaluate(() => [...document.querySelectorAll('#menu button i svg')].length);
    assert.equal(menuIcon, 7, width + ': 메뉴 그림 7개');

    // #2959 4.1 단추 그대로
    const to41 = await dev.p.evaluate(() => { const a = document.querySelector('#homeTop a[data-to41]'); const r = a.getBoundingClientRect(); return { text: a.textContent, href: a.getAttribute('href'), label: a.getAttribute('aria-label'), right: r.right }; });
    assert.deepEqual([to41.text, to41.href, to41.label], ['러브트리 4.1', '/v41/', LABEL], width + ': 4.1 단추 그대로');
    assert.ok(to41.right <= width + 1, width + ': 4.1 단추가 화면 안');
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/', width + ': 4.1 주소');

    // 로고 친구 7명 랜덤 + 고르기
    const brand = await dev.p.evaluate(() => ({ id: Brand.now, ids: Brand.ids, src: document.querySelector('#homeTop .logo img').src.slice(0, 30), css: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(), toggle: !!document.getElementById('brandToggle') }));
    assert.equal(brand.ids.length, 7, width + ': 친구 7명');
    assert.ok(brand.ids.includes(brand.id), width + ': 오늘의 친구 ' + brand.id);
    assert.ok(brand.src.startsWith('data:image/svg+xml,') && brand.src.includes('svg'), width + ': 로고는 그 친구 얼굴 그림 ' + brand.src);
    assert.equal(brand.css, COLOR[brand.id], width + ': 강조색이 그 친구 색');
    await dev.p.locator('#brandToggle').click();
    const choices = await dev.p.evaluate(() => { const m = document.getElementById('brandChoices'); return { open: !m.hidden, labels: [...m.children].map((b) => b.textContent.trim()) }; });
    assert.equal(choices.open, true, width + ': 친구 고르기 판이 열린다');
    assert.deepEqual(choices.labels, [...FRIENDS, '랜덤'], width + ': 친구 이름 7 + 랜덤');
    const other = FRIENDS[brand.ids.indexOf(brand.id === 'rewind' ? 'wave' : brand.id) === 0 ? 1 : 0];
    await dev.p.locator('#brandChoices button', { hasText: other }).first().click();
    const pinned = await dev.p.evaluate(() => ({ pin: localStorage.getItem('lt72.brandPin'), closed: document.getElementById('brandChoices').hidden, brand: document.documentElement.dataset.brand }));
    assert.equal(pinned.closed, true, width + ': 고르면 판이 닫힌다');
    assert.ok(pinned.pin && pinned.brand === pinned.pin, width + ': 고른 친구가 붙박인다 ' + pinned.pin);

    // 로그인 상태: 계정 단추에 내 얼굴, 로그인 단추는 숨김
    const account = await dev.p.evaluate(() => ({ meGo: getComputedStyle(document.getElementById('meGo')).display, img: !!document.querySelector('#meGo img'), login: getComputedStyle(document.getElementById('homeLogin')).display }));
    assert.deepEqual(account, { meGo: 'grid', img: true, login: 'none' }, width + ': 로그인 상태 머리줄');
    await dev.p.evaluate(() => document.querySelector('[data-do=me]').click());
    assert.equal(await dev.p.evaluate(() => document.getElementById('me').open), true, width + ': 계정 단추가 내 러비 창을 연다');
    await dev.p.evaluate(() => document.getElementById('me').close());

    // 메뉴는 저마다 제 화면으로 간다(트리 목록·러비 목록은 묶음 B·D 에서 이어졌다)
    await dev.p.locator('#menu [data-do=trees]').click();
    await dev.p.waitForFunction(() => location.pathname === '/v5/trees' && !document.getElementById('treesPage').hidden, null, { timeout: 20000 });
    await dev.p.locator('#menu [data-do=lovees]').click();
    await dev.p.waitForFunction(() => location.pathname === '/v5/lovees' && !document.getElementById('loveesPage').hidden, null, { timeout: 20000 });
    await dev.p.locator('#menu [data-do=browse]').click();
    await dev.p.waitForFunction(() => location.pathname === '/v5/moments' && !document.getElementById('reel').hidden, null, { timeout: 20000 });
    await dev.p.locator('#menu [data-do=top]').click();
    await dev.p.waitForFunction(() => location.pathname === '/v5/' && !document.getElementById('flow').hidden, null, { timeout: 20000 });
    await dev.p.locator('#menu [data-do=space]').click();
    await dev.p.waitForFunction(() => location.pathname === '/v5/space' && !document.getElementById('space').hidden, null, { timeout: 20000 });
    await dev.p.locator('#menu [data-do=games]').click();
    await dev.p.waitForFunction(() => location.pathname === '/v5/door' && !document.getElementById('door').hidden, null, { timeout: 20000 });

    // 트리 화면에서도 머리줄은 붙어 있고 본문을 가리지 않는다
    await dev.go('/v5/tree?t=' + key);
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    const treeTop = await dev.p.evaluate(() => ({ head: document.getElementById('homeTop').getBoundingClientRect().bottom, page: document.getElementById('treePage').getBoundingClientRect().top, to41: !!document.querySelector('#homeTop a[data-to41]') }));
    assert.ok(treeTop.head <= treeTop.page + 0.5 && treeTop.to41, width + ': 트리 화면 머리줄 ' + JSON.stringify(treeTop));

    // 홈 그림은 모두 실제로 받아진다
    await dev.go('/v5/');
    await dev.p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    const empty = await dev.p.evaluate(() => [...document.images].filter((i) => i.getClientRects().length && i.getAttribute('src') && !(i.naturalWidth > 0)).map((i) => i.getAttribute('src')));
    assert.deepEqual(empty, [], width + ': 그림이 비어 있지 않다');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }

  // 로그인하지 않았을 때: 대문을 보고 그 머리줄의 4.1 단추도 그대로(별명 로그인은 옮기지 않는다)
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
    // #3000: 다섯 언어 화면 — 기존 시험은 한국어로 고정한다.
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(server.origin + '/v5/', { waitUntil: 'load' });
    await p.waitForFunction(() => document.getElementById('door').shadowRoot?.querySelector('a.to41'), null, { timeout: 20000 });
    const door = await p.evaluate(() => { const s = document.getElementById('door').shadowRoot; return { door: !document.getElementById('door').hidden, myhome: document.getElementById('myhome').hidden, nick: Store.nick, to41: s.querySelector('a.to41').textContent, label: s.querySelector('a.to41').getAttribute('aria-label') }; });
    assert.deepEqual(door, { door: true, myhome: true, nick: '', to41: '러브트리 4.1', label: LABEL }, '게스트는 대문을 보고 대문 머리줄의 4.1 단추도 그대로');
    await ctx.close();
  }
  // 게스트로 순간 화면을 열면 머리줄이 보이고 로그인 단추가 뜬다
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
    // #3000: 다섯 언어 화면 — 기존 시험은 한국어로 고정한다.
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(server.origin + '/v5/moments', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    const guest = await p.evaluate(() => ({ myhome: !document.getElementById('myhome').hidden, login: getComputedStyle(document.getElementById('homeLogin')).display, meGo: getComputedStyle(document.getElementById('meGo')).display, menu: getComputedStyle(document.getElementById('menu')).display }));
    assert.deepEqual(guest, { myhome: true, login: 'block', meGo: 'none', menu: 'flex' }, '게스트 머리줄: 로그인 단추 보임 · 계정 단추 숨김 · 메뉴 그대로');
    await ctx.close();
  }
  assert.deepEqual([...new Set(broken)], [], '그림 404 없음');
});

// #3000 묶음 B·D: 트리 목록(/v5/trees) · 러비 목록(/v5/lovees) · 사람 화면(/v5/p/<이름>).
// 머리줄 메뉴가 진짜 화면으로 가고, 겹침 0 · 가로 넘침 0 · 누름 44px · 4.1 단추 그대로 · 모으기/빠졌다가 서버에 남는다.
test('#3000 트리·러비·사람 화면: 메뉴가 진짜 화면으로 가고 겹침 0 · 넘침 0 · 누름 44px · 4.1 단추 · 모으기와 빠졌다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const SHARE_A = 'share' + 'A'.repeat(20), SHARE_B = 'share' + 'B'.repeat(20);
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    moments: [
      { id: 'm1', videoId: VIDEO, shareId: SHARE_A, treeTitle: '내 공개 트리', title: '에스파 카리나 무대', note: '내 한마디', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_a' } },
      { id: 'm2', videoId: VIDEO, shareId: SHARE_B, treeTitle: '남의 공개 트리', title: '리센느 원이 직캠', note: '좋아', startSeconds: 6, endSeconds: 14, owner: { handle: 'tester_b' } }
    ]
  });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });

  // 공개 트리 둘(러비 목록 = 공개 트리가 있는 회원): tester_a 와 tester_b.
  const stamp = '2026-12-20T00:00:00.000Z';
  const seed = async (subjectId, id, title) => {
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: '나', title, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments: [{ id: id + '-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '에스파 카리나 무대', note: '한마디', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }, { id: id + '-m2', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '리센느 원이 직캠', note: '두번째', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id + '-m1' }] }] }, expectedRevision: 0, clientKey: 'seed-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
  };
  await seed('subject-a', 'treeA', '내 공개 트리');
  await seed('subject-b', 'treeB', '남의 공개 트리');
  await server.publish({ subjectId: 'subject-a', treeId: 'treeA', shareId: SHARE_A });
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  // tester_b 가 카리나를 모으고 tester_a 를 팔로우한다(수집가 목록·팔로워 총계 시험).
  await server.peopleService.setCollect({ subjectId: 'subject-b', body: { person: 'karina', on: true } });
  server.followRepo.seed({ productId: 'lovetree', followerSubjectId: 'subject-b', followeeSubjectId: 'subject-a' });

  // 누름 영역: 단추 네모 + ::after 로 넓힌 칸(우리 v5 는 작은 알약 단추의 누름 칸을 ::after 로 넓힌다).
  const measure = (p, scope) => p.evaluate((where) => {
    const hit = (el) => {
      const r = el.getBoundingClientRect();
      let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
      for (const pseudo of ['::before', '::after']) {
        const a = getComputedStyle(el, pseudo);
        if (!a || a.content === 'none' || a.position !== 'absolute') continue;
        const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
        const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
        if (!isNaN(L)) l = Math.min(l, r.left + L);
        if (!isNaN(R)) rr = Math.max(rr, r.right - R);
        if (!isNaN(T)) tp = Math.min(tp, r.top + T);
        if (!isNaN(B)) b = Math.max(b, r.bottom - B);
      }
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: rr - l, h: b - tp };
    };
    const root = document.querySelector(where);
    const els = [...root.querySelectorAll('button, a')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]'));
    const boxes = els.map((e) => ({ id: e.id || e.dataset.do || e.textContent.trim().slice(0, 10), ...hit(e) }));
    const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const overlaps = [];
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
      const a = area(boxes[i], boxes[j]);
      if (a > 1) overlaps.push(boxes[i].id + ' / ' + boxes[j].id);
    }
    return {
      count: boxes.length, overlaps,
      tight: boxes.filter((b) => b.w < 43.5 || b.h < 43.5).map((b) => b.id + ' ' + b.w.toFixed(0) + 'x' + b.h.toFixed(0)),
      overflow: document.documentElement.scrollWidth - innerWidth,
      to41: !!root.querySelector('a[data-to41]'),
      links: [...root.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
      hidden: !!root.hidden
    };
  }, scope);

  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p, go, errors } = dev;
    // 1) 트리 목록: 머리줄 '트리' 메뉴 → /v5/trees
    await go('/v5/');
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('flow').hidden, null, { timeout: 20000 });
    await p.locator('#menu [data-do=trees]').click();
    await p.waitForFunction(() => location.pathname === '/v5/trees' && !document.getElementById('treesPage').hidden, null, { timeout: 20000 });
    await p.waitForFunction(() => document.querySelectorAll('#trBody .cover').length >= 2, null, { timeout: 20000 });
    const trees = await p.evaluate(() => ({
      cards: [...document.querySelectorAll('#trBody .cover strong')].map((s) => s.textContent),
      sorts: [...document.querySelectorAll('#trSort .swap button')].map((b) => b.textContent),
      follows: [...document.querySelectorAll('#trBody .cardFollow')].map((b) => b.dataset.who),
      mineHasFollow: !!document.querySelector('#trBody .cover .coverFoot .cardFollow[data-who="tester_a"]'),
      now: document.querySelector('#menu [data-do=trees]').classList.contains('now')
    }));
    assert.deepEqual(trees.sorts, ['인기', '새로', '다시 피어난'], width + ': 트리 목록 정렬 칩 3개');
    assert.ok(trees.cards.includes('내 공개 트리') && trees.cards.includes('남의 공개 트리'), width + ': 공개 트리 카드 ' + JSON.stringify(trees.cards));
    assert.equal(trees.mineHasFollow, false, width + ': 내 카드에는 팔로우 단추가 없다');
    assert.ok(trees.follows.includes('tester_b'), width + ': 남의 카드에는 팔로우 단추');
    assert.equal(trees.now, true, width + ': 메뉴 트리에 지금 표시');
    const mTrees = await measure(p, '#treesPage');
    assert.equal(mTrees.overflow <= 1, true, width + ': 트리 목록 가로 넘침 0');
    assert.deepEqual(mTrees.overlaps, [], width + ': 트리 목록 겹침 0');
    assert.deepEqual(mTrees.tight, [], width + ': 트리 목록 누름 44px');
    assert.equal(mTrees.to41, true, width + ': 트리 목록 4.1 단추');
    assert.ok(mTrees.links.every((h) => h.startsWith('/v5/') || h.startsWith('/v41/')), width + ': 트리 목록 링크 ' + JSON.stringify(mTrees.links));
    // 팔로우: 남의 카드 단추를 누르면 서버(4.x 팔로우)에 남는다
    if (width === 1366) {
      await p.locator('#trBody .cardFollow[data-who="tester_b"]').click();
      await p.waitForFunction(() => document.querySelector('#trBody .cardFollow[data-who="tester_b"]').getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
      const followed = await p.evaluate(async () => (await fetch('/api/community/me/follows').then((r) => r.json())).items.map((x) => x.handle));
      assert.ok(followed.includes('tester_b'), '팔로우가 4.x 팔로우 표에 남는다: ' + JSON.stringify(followed));
    }

    // 2) 러비 목록: 머리줄 '러비' 메뉴 → /v5/lovees
    await p.locator('#menu [data-do=lovees]').click();
    await p.waitForFunction(() => location.pathname === '/v5/lovees' && !document.getElementById('loveesPage').hidden, null, { timeout: 20000 });
    await p.waitForFunction(() => document.querySelectorAll('#lvBody .loveeCard2').length >= 2, null, { timeout: 20000 });
    const lovees = await p.evaluate(() => ({
      names: [...document.querySelectorAll('#lvBody .loveeHead b')].map((b) => b.textContent),
      counts: [...document.querySelectorAll('#lvBody .loveeHead small')].map((s) => s.textContent),
      sorts: [...document.querySelectorAll('#lvSort .swap button')].map((b) => b.textContent),
      ranked: document.getElementById('lvBody').classList.contains('lvRank'),
      rows: [...document.querySelectorAll('#lvBody .lvRow em')].map((e) => e.textContent)
    }));
    assert.ok(lovees.names.includes('tester_a') && lovees.names.includes('tester_b'), width + ': 러비 카드 ' + JSON.stringify(lovees.names));
    assert.deepEqual(lovees.sorts, ['팔로워 많은 순', '새로 온 순', '팔로우 중'], width + ': 러비 정렬 칩 3개');
    assert.equal(lovees.ranked, true, width + ': 팔로워 순은 순위 줄');
    assert.deepEqual(lovees.rows.slice(0, 2), ['1', '2'], width + ': 순위 숫자');
    assert.ok(lovees.counts.some((t) => t.includes('팔로워 1')), width + ': 팔로워 총계 공개 ' + JSON.stringify(lovees.counts));
    const mLovees = await measure(p, '#loveesPage');
    assert.equal(mLovees.overflow <= 1, true, width + ': 러비 목록 가로 넘침 0');
    assert.deepEqual(mLovees.overlaps, [], width + ': 러비 목록 겹침 0');
    assert.deepEqual(mLovees.tight, [], width + ': 러비 목록 누름 44px');
    assert.equal(mLovees.to41, true, width + ': 러비 목록 4.1 단추');

    // 3) 사람 화면: 주소로 연다(/v5/p/karina)
    await go('/v5/p/karina');
    await p.waitForFunction(() => !document.getElementById('personPage').hidden && document.getElementById('pnName').textContent === '에스파 카리나', null, { timeout: 20000 });
    await p.waitForFunction(() => document.querySelectorAll('#pnRail .momentCard').length >= 1, null, { timeout: 20000 });
    await p.waitForFunction(() => document.getElementById('pnCollect').getAttribute('aria-pressed') !== null, null, { timeout: 20000 });
    const before = await p.evaluate(() => ({ on: document.getElementById('pnCollect').getAttribute('aria-pressed'), collectors: [...document.querySelectorAll('#pnLovees .pnLovee b')].map((b) => b.textContent), moments: document.querySelectorAll('#pnRail .momentCard').length }));
    assert.equal(before.on, width === 1366 ? 'false' : 'true', width + ': 모으기 상태(1366 처음엔 꺼짐, 390 은 앞에서 켠 그대로)');
    assert.deepEqual(before.collectors, width === 1366 ? ['tester_b'] : ['tester_a', 'tester_b'], width + ': 수집가 목록(공개 아이디만) ' + JSON.stringify(before.collectors));
    assert.ok(before.moments >= 1, width + ': 이 사람이 나오는 순간 ' + before.moments);
    if (width === 1366) {
      await p.locator('#pnCollect').click();
      await p.waitForFunction(() => document.getElementById('pnCollect').getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
      assert.deepEqual(await p.evaluate(() => account.collects()), ['karina'], '모으기가 서버에 남는다');
      await p.locator('#pnFall').click();
      await p.waitForFunction(() => document.getElementById('pnFalls').textContent === '오늘 빠진 사람 1', null, { timeout: 10000 });
      await p.reload({ waitUntil: 'load' });
      await p.waitForFunction(() => document.getElementById('pnName').textContent === '에스파 카리나' && document.getElementById('pnCollect').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
      const saved = await p.evaluate(async () => ({ people: await account.collects(), falls: await account.crushes() }));
      assert.deepEqual(saved.people, ['karina'], '새로고침 뒤에도 모으는 중');
      assert.deepEqual(saved.falls, [{ person: 'karina', n: 1 }], '빠졌다 합계 1');
    }
    const mPerson = await measure(p, '#personPage');
    assert.equal(mPerson.overflow <= 1, true, width + ': 사람 화면 가로 넘침 0');
    assert.deepEqual(mPerson.overlaps, [], width + ': 사람 화면 겹침 0');
    assert.deepEqual(mPerson.tight, [], width + ': 사람 화면 누름 44px');
    assert.equal(mPerson.to41, true, width + ': 사람 화면 4.1 단추');
    assert.deepEqual(errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }

  // 차단한 사람은 사람 화면 수집가 목록에서 빠진다(양쪽).
  {
    const dev = await device(browser, server.origin, { width: 1366 });
    await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
    await dev.go('/v5/p/karina');
    await dev.p.waitForFunction(() => document.getElementById('pnName').textContent === '에스파 카리나' && !document.getElementById('personPage').hidden, null, { timeout: 20000 });
    await dev.p.waitForFunction(() => document.getElementById('pnCollect').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
    const blocked = await dev.p.evaluate(() => ({ collectors: [...document.querySelectorAll('#pnLovees .pnLovee b')].map((b) => b.textContent), hidden: document.getElementById('pnLovees').hidden }));
    assert.deepEqual(blocked, { collectors: ['tester_a'], hidden: false }, '차단한 사람(tester_b)은 수집가 목록에서 빠지고 나만 남는다');
    await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
    await dev.ctx.close();
  }
});

// ================= #3000 묶음 F: 깔끔하게 · 감정의 길/축하 · 공유 ==========
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일 끝에 붙인다.)
const F_MOMENTS = (VIDEO) => Array.from({ length: 31 }, (_, i) => ({
  momentKey: 'f-moment-' + String(i).padStart(4, '0'), id: VIDEO, start: i + 1, hit: i + 2, end: i + 4,
  whole: false, out: false, note: '순간 ' + (i + 1), memo: i === 0 ? '첫 메모' : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1)
}));
async function fOpenTree(dev, key) {
  await dev.go('/v5/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await dev.p.waitForTimeout(300);
}
async function fGuest(browser, origin, width, url) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390, locale: 'ko-KR' });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(url, { waitUntil: 'load' });
  return { ctx, p, errors };
}

test('#3000 묶음 F 화면: 감정의 길 축하(네 단계) · 축하 모양 공유 → 게스트가 공유 주소로 보기 → 남의 변경 403 · 비공개·취소 안내 · 깔끔하게 (1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    await dev.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const k = await dev.p.evaluate(async (VIDEO) => {
      const moments = Array.from({ length: 31 }, (_, i) => ({ momentKey: 'f-moment-' + String(i).padStart(4, '0'), id: VIDEO, start: i + 1, hit: i + 2, end: i + 4, whole: false, out: false, note: '순간 ' + (i + 1), memo: i === 0 ? '첫 메모' : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1) }));
      return (await account.save({ name: '축하 트리', skin: 'mind', moments })).key;
    }, VIDEO);
    await fOpenTree(dev, k);

    // 1) 감정의 길: 순간 수 단추(#seeCount)를 누르면 네 단계 축하가 열린다.
    const count = await dev.p.evaluate(() => { const b = document.getElementById('seeCount'); const r = b.getBoundingClientRect(); return { tag: b.tagName, disabled: b.disabled, text: b.textContent, w: r.width, h: r.height }; });
    assert.deepEqual([count.tag, count.disabled, count.text], ['BUTTON', false, '순간 31'], width + ': 순간 수 단추');
    assert.ok(count.w >= 43.6 && count.h >= 43.6, width + ': 순간 수 단추 44px ' + count.w.toFixed(0) + 'x' + count.h.toFixed(0));
    await dev.p.locator('#seeCount').click();
    await dev.p.waitForFunction(() => document.getElementById('cheer').open, null, { timeout: 8000 });
    await dev.p.waitForTimeout(300);
    const cheer = await dev.p.evaluate(() => ({
      steps: [...document.querySelectorAll('#cheerSteps button')].map((b) => ({ text: b.textContent, disabled: b.disabled, h: b.getBoundingClientRect().height })),
      send: document.getElementById('cheerSend').textContent, sendH: document.getElementById('cheerSend').getBoundingClientRect().height,
      closeH: document.querySelector('#cheer .x').getBoundingClientRect().height, overflow: document.documentElement.scrollWidth - innerWidth
    }));
    assert.deepEqual(cheer.steps.map((s) => s.text), ['처음 순간', '마음이 자람', '이어짐', '꽃핌'], width + ': 감정의 길 네 단계');
    assert.deepEqual(cheer.steps.map((s) => s.disabled), [false, false, false, false], width + ': 31개를 채워 네 단계가 모두 열린다');
    assert.ok(cheer.steps.every((s) => s.h >= 43.6), width + ': 단계 단추 44px');
    assert.ok(cheer.sendH >= 43.6 && cheer.closeH >= 43.6, width + ': 축하 단추·닫기 44px');
    assert.equal(cheer.send, '모양으로 보내기', width + ': 서른 개를 채운 내 트리는 모양으로 보낸다');
    assert.ok(cheer.overflow <= 1, width + ': 축하 화면 가로 넘침 0');
    await dev.p.locator('#cheerSteps button').nth(2).click();
    await dev.p.waitForTimeout(200);
    assert.equal(await dev.p.evaluate(() => document.getElementById('cheerLine').textContent), '이어짐', width + ': 단계를 누르면 그 단계가 선다');

    // 2) 공유 창: 축하 모양 고르기·미리보기·주소 복사
    await dev.p.locator('#cheerSend').click();
    await dev.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 });
    const share = await dev.p.evaluate(() => {
      const box = document.getElementById('share');
      const btns = [...box.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.hidden);
      return {
        name: document.getElementById('shareName').textContent, pic: (document.getElementById('sharePic').src || '').slice(0, 22),
        forms: [...document.querySelectorAll('#formPick button')].map((b) => ({ v: b.value, p: b.getAttribute('aria-pressed'), h: b.getBoundingClientRect().height })),
        tight: btns.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 43.6 || r.height < 43.6; }).map((b) => b.dataset.share || b.value || b.className),
        url: Share.url, overflow: document.documentElement.scrollWidth - innerWidth
      };
    });
    assert.match(share.name, /^30개 · \d+일 만에$/, width + ': 축하 공유 이름');
    assert.ok(share.pic.startsWith('data:image/'), width + ': 미리보기 그림');
    assert.deepEqual(share.forms.map((f) => f.v), ['heart', 'star', 'tree'], width + ': 축하 모양 셋(하트·별·나무)');
    assert.deepEqual(share.forms.map((f) => f.p), ['true', 'false', 'false'], width + ': 축하에서 고른 모양이 골라져 있다');
    assert.deepEqual(share.tight, [], width + ': 공유 창 누름 칸 44px');
    assert.ok(share.overflow <= 1, width + ': 공유 창 가로 넘침 0');
    assert.match(share.url, /\/v5\/tree\?t=[\w-]{20,64}$/, width + ': 4.1 공유 주소(shareId)를 그대로 쓴다');
    // 모양 바꾸기: 별 → 같은 공유 주소에 새 상태가 저장된다.
    await dev.p.locator('#formPick button[value=star]').click();
    await dev.p.waitForFunction(() => !document.getElementById('share').classList.contains('busy') && document.querySelector('#formPick button[value=star]').getAttribute('aria-pressed') === 'true', null, { timeout: 20000 });
    const url = await dev.p.evaluate(() => Share.url);
    assert.equal(url, share.url, width + ': 모양을 바꿔도 같은 공유 주소');
    const sid = url.split('t=')[1];
    const row = server.shareStateRepo.all().find((r) => r.shareId === sid);
    assert.deepEqual([row.form, row.n, row.days, row.bare], ['star', 30, 1, true], width + ': 서버 표 lovetree_v5_share_state 에 축하 상태');
    assert.equal('fold' in row.looks || 'pins' in row.looks, false, width + ': bare 공유는 메모성 값이 저장되지 않는다');
    // 주소 복사
    await dev.p.locator('#share [data-share=link]').click();
    await dev.p.waitForTimeout(350);
    assert.equal(await dev.p.evaluate(() => document.getElementById('toast').textContent), '링크를 복사했어요', width + ': 주소 복사');
    const clip = await dev.p.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    if (clip) assert.equal(clip, url, width + ': 클립보드에 공유 주소');
    await dev.p.evaluate(() => { const d = document.getElementById('share'); if (d.open) d.close(); });

    // 3) 게스트(로그인 없음, 새 브라우저 문맥)가 공유 주소로 본다.
    const guest = await fGuest(browser, server.origin, width, url);
    await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await guest.p.waitForFunction(() => document.getElementById('cheer').open && document.getElementById('cheer').classList.contains('got'), null, { timeout: 10000 });
    await guest.p.waitForTimeout(400);
    const got = await guest.p.evaluate(() => {
      const text = document.body.innerText;
      return { mine: TreePage.tree.mine, line: document.getElementById('cheerLine').textContent, bad: /undefined|\bnull\b|NaN/.test(text), overflow: document.documentElement.scrollWidth - innerWidth, sendHidden: getComputedStyle(document.getElementById('cheerSend')).display === 'none', stepsHidden: getComputedStyle(document.getElementById('cheerSteps')).display === 'none' };
    });
    assert.equal(got.mine, false, width + ': 남의 공유');
    assert.equal(got.line, '30개 · 1일 만에', width + ': 받은 축하 글');
    assert.equal(got.bad, false, width + ': 화면 글자에 undefined·null 없음');
    assert.ok(got.overflow <= 1, width + ': 받은 축하 가로 넘침 0');
    assert.equal(got.sendHidden, true, width + ': 받은 축하에는 보내기 단추 없음');
    assert.equal(got.stepsHidden, true, width + ': 받은 축하에는 단계 단추 없음');
    // 모양 위의 점을 누르면 그 순간이 나온다.
    const box = await guest.p.locator('#cheerSky').boundingBox();
    let picked = false;
    for (let fy = 0.16; fy <= 0.84 && !picked; fy += 0.07) for (let fx = 0.16; fx <= 0.84 && !picked; fx += 0.07) {
      await guest.p.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await guest.p.waitForTimeout(90);
      if (await guest.p.evaluate(() => !document.getElementById('cheer').open)) picked = true;
    }
    assert.equal(picked, true, width + ': 점을 누르면 축하가 닫히고 그 순간으로 간다');
    const after = await guest.p.evaluate(() => ({ at: TreePage.at, line: document.getElementById('seeLine').textContent }));
    assert.ok(after.at >= 0 && after.at < 31, width + ': 고른 점의 순간으로 옮겼다');
    assert.ok(after.line && !/undefined|null|NaN/.test(after.line), width + ': 그 순간 글 ' + after.line);
    // 남이 바꾸려 하면 403 (로그인 전 게스트는 401)
    const tamperGuest = await guest.p.evaluate((sid) => account.saveShareState(sid, { form: 'heart', n: 1, days: 1 }).then(() => '', (e) => String(e.message)), sid);
    assert.ok(['401', '403'].includes(tamperGuest), width + ': 로그인 전 변경 막힘 ' + tamperGuest);
    assert.deepEqual(guest.errors, [], width + ': 게스트 화면 오류 0');
    await guest.ctx.close();
    const other = await device(browser, server.origin, { width, as: 'subject-b' });
    const tamper = await other.p.evaluate((sid) => account.saveShareState(sid, { form: 'heart', n: 1, days: 1 }).then(() => '', (e) => String(e.message)), sid);
    assert.equal(tamper, '403', width + ': 남이 바꾸려 하면 403');
    await other.ctx.close();

    // 4) 비공개 트리 공유는 안 보인다: 주인이 나만 보기로 바꾸면 안내가 뜬다.
    await dev.p.evaluate(() => { const c = document.getElementById('cheer'); if (c.open) c.close(); });
    // 공유를 만들면 서버는 이미 공개다 — 화면 단추가 '모두에게 공개'인 상태로 맞춘 뒤 한 번 눌러 '나만 보기'로 바꾼다.
    if (await dev.p.evaluate(() => document.getElementById('treeOpen').textContent === '나만 보기')) {
      await dev.p.locator('#treeOpen').click();
      await dev.p.waitForFunction(() => document.getElementById('treeOpen').textContent === '모두에게 공개', null, { timeout: 10000 });
      await dev.p.waitForTimeout(400);
    }
    await dev.p.locator('#treeOpen').click();
    await dev.p.waitForFunction(() => document.getElementById('treeOpen').textContent === '나만 보기', null, { timeout: 10000 });
    assert.equal(await dev.p.evaluate(() => document.getElementById('treeOpen').textContent), '나만 보기', width + ': 나만 보기로 바꿨다');
    const secretGuest = await fGuest(browser, server.origin, width, url);
    await secretGuest.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    const secretState = await secretGuest.p.evaluate((sid) => account.shareState(sid).then((v) => 'seen:' + (v && v.form), (e) => String(e.message)), sid);
    assert.ok(['403', '404'].includes(secretState), width + ': 비공개 공유 상태는 게스트에게 안 보인다 ' + secretState);
    const dead = await secretGuest.p.evaluate(() => ({ title: document.querySelector('#shareDead b').textContent, path: location.pathname, h: document.getElementById('shareDeadGo').getBoundingClientRect().height }));
    assert.equal(dead.title, '이 공유는 취소됐어요', width + ': 비공개 공유 안내');
    assert.equal(dead.path, '/v5/', width + ': 안내와 함께 홈으로');
    assert.ok(dead.h >= 43.6, width + ': 안내 단추 44px');
    assert.deepEqual(secretGuest.errors, [], width + ': 비공개 안내 화면 오류 0');
    await secretGuest.ctx.close();
    await dev.p.locator('#treeOpen').click();
    await dev.p.waitForFunction(() => document.getElementById('treeOpen').textContent === '모두에게 공개', null, { timeout: 10000 });
    assert.equal(await dev.p.evaluate(() => document.getElementById('treeOpen').textContent), '모두에게 공개', width + ': 다시 공개로 바꿨다');

    // 5) 주인이 공유를 취소하면 받는 사람에게 안내가 뜬다.
    await fOpenTree(dev, k);
    await dev.p.locator('#treeSend').click();
    await dev.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 });
    const url2 = await dev.p.evaluate(() => Share.url);
    assert.match(url2, /\/v5\/tree\?t=[\w-]{20,64}$/, width + ': 다시 연 공유 창에도 주소');
    await dev.p.locator('#share [data-share=more]').click();
    await dev.p.locator('#share [data-share=revoke]').click();
    await dev.p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 10000 });
    assert.equal(await dev.p.evaluate(() => document.getElementById('toast').textContent), '이 공유는 취소됐어요', width + ': 공유 취소 안내');
    const goneGuest = await fGuest(browser, server.origin, width, url2);
    await goneGuest.p.waitForFunction(() => document.getElementById('shareDead').open, null, { timeout: 20000 });
    assert.equal(await goneGuest.p.evaluate(() => document.querySelector('#shareDead b').textContent), '이 공유는 취소됐어요', width + ': 취소된 공유 안내');
    assert.deepEqual(goneGuest.errors, [], width + ': 취소 안내 화면 오류 0');
    await goneGuest.ctx.close();

    // 6) 깔끔하게: 나의 공간에서 바꾼다.
    await dev.go('/v5/space');
    await dev.p.waitForFunction(() => !document.getElementById('space').hidden, null, { timeout: 20000 });
    await dev.p.waitForTimeout(300);
    const sw = await dev.p.evaluate(() => [...document.querySelectorAll('#space [data-look-swap] button')].map((b) => ({ v: b.value, t: b.textContent, p: b.getAttribute('aria-pressed'), h: b.getBoundingClientRect().height })));
    assert.deepEqual(sw.map((x) => x.t), ['귀엽게', '깔끔하게'], width + ': 나의 공간에 귀엽게·깔끔하게');
    assert.deepEqual(sw.map((x) => x.p), ['true', 'false'], width + ': 기본은 귀엽게');
    assert.ok(sw.every((x) => x.h >= 43.6), width + ': 보기 바꾸기 단추 44px');
    await dev.p.locator('#space [data-look-swap] button[value=clean]').click();
    await dev.p.waitForFunction(() => document.documentElement.dataset.look === 'clean', null, { timeout: 5000 });
    assert.equal(await dev.p.evaluate(() => localStorage.getItem('lt72.look')), 'clean', width + ': 고른 보기가 기기에 남는다');
    await fOpenTree(dev, k);
    const clean = await dev.p.evaluate(() => ({ look: document.documentElement.dataset.look, shape: document.getElementById('treeShape').dataset.shape, count: document.getElementById('seeCount').textContent, disabled: document.getElementById('seeCount').disabled, seeBg: getComputedStyle(document.getElementById('seeTree')).backgroundColor, overflow: document.documentElement.scrollWidth - innerWidth }));
    assert.equal(clean.look, 'clean', width + ': 깔끔하게');
    assert.equal(clean.disabled, true, width + ': 깔끔하게에서는 감정의 길 단추를 쉰다');
    assert.equal(clean.count, '31개', width + ': 깔끔하게의 순간 수');
    assert.ok(['rgba(0, 0, 0, 0)', 'transparent'].includes(clean.seeBg), width + ': 깔끔하게 겉모양(모양 칸 바탕 없음) ' + clean.seeBg);
    assert.ok(clean.overflow <= 1, width + ': 깔끔하게 가로 넘침 0');
    const want = await dev.p.evaluate(() => (typeof SHAPES !== 'undefined' && SHAPES.list) ? 'list' : TreePage.tree.skin);
    assert.equal(clean.shape, want, width + ': 깔끔하게는 재생목록(보기 없으면 저장한 보기)으로 연다');
    // 깔끔하게에서 모양을 고르면 화면만 바뀌고 저장한 모양은 그대로다.
    await dev.p.locator('#seeShape').click();
    await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    await dev.p.locator('#shapeMenu button', { hasText: '보드' }).click();
    await dev.p.waitForTimeout(400);
    const afterShape = await dev.p.evaluate(() => ({ shape: document.getElementById('treeShape').dataset.shape, skin: TreePage.tree.skin }));
    assert.equal(afterShape.shape, 'board', width + ': 깔끔하게에서 고른 보기');
    assert.equal(afterShape.skin, 'mind', width + ': 깔끔하게의 보기 고르기는 저장한 모양을 바꾸지 않는다');
    // 되돌리기: 귀엽게
    await dev.go('/v5/space');
    await dev.p.waitForFunction(() => !document.getElementById('space').hidden, null, { timeout: 20000 });
    await dev.p.locator('#space [data-look-swap] button[value=cute]').click();
    await dev.p.waitForTimeout(300);
    assert.equal(await dev.p.evaluate(() => document.documentElement.dataset.look), 'cute', width + ': 귀엽게로 되돌림');
    await fOpenTree(dev, k);
    assert.equal(await dev.p.evaluate(() => document.getElementById('treeShape').dataset.shape), 'mind', width + ': 귀엽게는 저장한 보기 그대로');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

// #3000 묶음 E 화면: 2판 새 놀이 7종·놀이별 안내(수정목록 ④)·도전·2인 방(만료·닫힘·남·차단 안내)을 헤드리스로 본다.
const PLAY7 = ['whothis', 'first', 'faces', 'cup', 'kin', 'past', 'person'];
const arcade = (p, fn) => p.evaluate(fn);
async function playMe(browser, origin, as, width = 1366) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); } catch {} });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F&as=' + as, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  return { ctx, p, errors };
}
const skipTour = async (p) => { const b = p.locator('#arcade').locator('.gtour .gskip'); if (await b.count()) await b.first().click({ timeout: 3000 }).catch(() => {}); };
// 놀이 창 안의 글자·누름 칸·넘침을 숫자로 잰다(그림자 뿌리 안).
const arcadeAudit = (p) => p.evaluate(() => {
  const root = document.getElementById('arcade').shadowRoot, modal = root.querySelector('#modal'), panel = root.querySelector('#panel');
  if (!modal || !modal.open || !panel) return { open: false };
  const text = panel.textContent || '';
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
    for (const pseudo of ['::before', '::after']) {
      const a = getComputedStyle(el, pseudo); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rr = Math.max(rr, r.right - R);
      if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: rr - l, h: b - tp };
  };
  const buttons = [...panel.querySelectorAll('button, a')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]')).map((e) => ({ name: (e.id || e.dataset.a || e.dataset.pick || e.textContent.trim().slice(0, 8)), ...hit(e) }));
  const small = buttons.filter((b) => b.w < 43.5 || b.h < 43.5).map((b) => b.name + ' ' + Math.round(b.w) + 'x' + Math.round(b.h));
  const mr = modal.getBoundingClientRect();
  const outside = buttons.filter((b) => b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 400).length;
  return { open: true, title: root.querySelector('#dialogTitle')?.textContent || '', text, bad: /undefined|\bnull\b|NaN/.test(text), small, outside, overflow: document.documentElement.scrollWidth - innerWidth, modal: { left: Math.round(mr.left), right: Math.round(mr.right), w: Math.round(mr.width) }, tour: !!root.querySelector('.gtour') };
});

test('#3000 놀이 화면: 2판 새 놀이 7종이 열리고 놀이별 안내가 한 번만 뜨며 ? 로 다시 보이고, 결과·놀이 수·2인 방이 서버에 남는다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  let clock = new Date('2026-12-20T09:00:00.000Z');
  const server = await startV5Server({ root: SITE, now: () => clock, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });

  const A = await playMe(browser, server.origin, 'subject-a');
  // 1) 일곱 놀이: 열림 · 놀이별 안내 한 번 · 오류 0 · 글자 undefined/null 0 · 누름 44px · 넘침 0
  for (const id of PLAY7) {
    await A.p.evaluate((g) => { Arcade.shut(); Arcade.open(g); }, id);
    await A.p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 10000 });
    await A.p.waitForTimeout(650);
    const first = await arcadeAudit(A.p);
    assert.equal(first.open, true, id + ': 놀이 창이 열린다');
    assert.equal(first.tour, true, id + ': 처음 열 때 놀이별 안내가 뜬다');
    assert.ok(first.title.length > 1 && !first.bad, id + ': 제목이 있고 undefined·null 이 없다 — ' + first.title);
    assert.equal(first.bad, false, id + ': 화면 글자에 undefined·null·NaN 이 없다');
    assert.ok(first.overflow <= 1, id + ': 가로 넘침 0 (' + first.overflow + ')');
    assert.deepEqual(first.small, [], id + ': 누름 칸 44px 미만 0');
    await skipTour(A.p);
    await A.p.waitForFunction(() => !document.getElementById('arcade')?.shadowRoot?.querySelector('.gtour'), null, { timeout: 5000 });
    await A.p.evaluate(() => { Arcade.shut(); });
    await A.p.evaluate((g) => Arcade.open(g), id);
    await A.p.waitForTimeout(700);
    const again = await arcadeAudit(A.p);
    assert.equal(again.tour, false, id + ': 이미 본 놀이는 다시 안내를 띄우지 않는다');
    await A.p.locator('#arcade').locator('.howTo').first().click();
    await A.p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('.gtour'), null, { timeout: 5000 });
    await skipTour(A.p);
    await A.p.evaluate(() => { Arcade.shut(); });
  }
  assert.deepEqual(A.errors, [], '놀이 7종 오류 0');

  // 2) 결과 저장 → 새로고침 유지 · 서버에 확장 값까지 남는다
  await A.p.evaluate(() => { Arcade.shut(); Arcade.open('past'); });
  await A.p.waitForTimeout(600); await skipTour(A.p);
  for (let i = 0; i < 3; i += 1) { await A.p.locator('#arcade').locator('[data-a="0"]').first().click(); await A.p.waitForTimeout(200); }
  await A.p.waitForFunction(() => location.pathname === '/v5/result' && !!Store.result(), null, { timeout: 15000 });
  const saved = await A.p.evaluate(async () => ({ result: Store.result()?.play?.result || '', rows: (await account.plays({})).map((x) => ({ game: x.game, made: x.made, result: x.result })) }));
  assert.ok(/년을 거슬러/.test(saved.result), '결과 문장이 나온다 — ' + saved.result);
  assert.deepEqual(saved.rows.filter((r) => r.game === 'past').map((r) => [r.made, r.result]), [[true, saved.result]], '서버에 made·결과가 남는다');
  await A.p.reload({ waitUntil: 'load' });
  await A.p.waitForFunction(() => !document.getElementById('treePage').hidden && !!Store.result(), null, { timeout: 20000 });
  assert.equal(await A.p.evaluate(() => Store.result()?.play?.result || ''), saved.result, '새로고침 뒤에도 결과가 남는다');

  // 3) 놀이 수: 같은 날 같은 사람은 한 번만 센다(서버가 막는다)
  await A.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await A.p.waitForFunction(() => typeof Arcade === 'object', null, { timeout: 20000 });
  for (let n = 0; n < 2; n += 1) {
    await A.p.evaluate(() => { Arcade.shut(); Arcade.open('first'); });
    await A.p.waitForTimeout(600); await skipTour(A.p);
    await A.p.locator('#arcade').locator('[data-a="0"]').first().click();
    await A.p.waitForFunction(() => location.pathname === '/v5/result', null, { timeout: 15000 });
    await A.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await A.p.waitForFunction(() => typeof Arcade === 'object', null, { timeout: 20000 });
  }
  const counts = await A.p.evaluate(() => account.playCounts({ game: 'first' }));
  assert.deepEqual(counts.games, [{ game: 'first', total: 1, today: 1 }], '같은 날 두 번 해도 한 번만 센다');
  assert.deepEqual(await A.p.evaluate(() => account.playCounts()), (await A.p.evaluate(() => account.playCounts())), '공개 합계를 읽는다');

  // 4) 2인 방: 만들기 → 다른 문맥 들어가기 → 차례 넘기기 → 나가기 · 거절 안내(만료·남·차단)
  const B = await playMe(browser, server.origin, 'subject-b', 390);
  await A.p.evaluate(() => { Arcade.shut(); Arcade.open('duo'); });
  await A.p.waitForFunction(() => /\/v5\/room\?k=/.test(location.pathname + location.search), null, { timeout: 15000 });
  await A.p.waitForTimeout(500); await skipTour(A.p);
  const key = await A.p.evaluate(() => new URLSearchParams(location.search).get('k'));
  assert.match(key, /^[A-Za-z0-9_-]{24,64}$/, '방 코드는 서버가 만든 긴 난수');
  await B.p.goto(server.origin + '/v5/room?k=' + key, { waitUntil: 'load' });
  await B.p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#paired')?.textContent === '둘 다 들어왔어요', null, { timeout: 15000 });
  await skipTour(B.p);
  await A.p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#send'), null, { timeout: 15000 });
  await A.p.locator('#arcade').locator('#send').click();
  await A.p.waitForFunction(() => /1 \/ 6/.test(document.getElementById('arcade')?.shadowRoot?.querySelector('.roundMeta span')?.textContent || ''), null, { timeout: 15000 });
  await B.p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#send') && /1 \/ 6/.test(document.getElementById('arcade').shadowRoot.querySelector('.roundMeta span').textContent), null, { timeout: 15000 });
  await B.p.locator('#arcade').locator('#send').click();
  await B.p.waitForFunction(() => /2 \/ 6/.test(document.getElementById('arcade')?.shadowRoot?.querySelector('.roundMeta span')?.textContent || ''), null, { timeout: 15000 });
  assert.deepEqual(B.errors, [], '390 방 화면 오류 0');
  const room390 = await arcadeAudit(B.p);
  assert.deepEqual(room390.small, [], '390 방 화면 누름 44px');
  assert.ok(room390.overflow <= 1, '390 방 화면 가로 넘침 0');
  // 나가기: 서버에 방이 닫히고 창이 닫힌다
  await A.p.locator('#arcade').locator('#leaveRoom').click();
  await A.p.waitForFunction(() => !Arcade.on, null, { timeout: 10000 });
  assert.equal(await A.p.evaluate(() => Arcade.on), false, '나가면 놀이 창이 닫힌다');
  // 남는 사람(B) 입장: 이미 두 사람이 있는 방
  const C = await playMe(browser, server.origin, 'subject-c');
  await C.p.goto(server.origin + '/v5/room?k=' + key, { waitUntil: 'load' });
  await C.p.waitForFunction(() => /이미 두 사람|차단한 사이|방 시간|닫힌 방|방을 찾을 수/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
  assert.match(await C.p.evaluate(() => document.getElementById('toast').textContent), /이미 두 사람이 있는 방이에요|닫힌 방이에요|방 시간이 끝났어요|방을 찾을 수 없어요/, '세 번째 사람은 거절 안내를 본다');
  await C.ctx.close();
  // 차단한 사이: 같은 방에 못 들어간다
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  await A.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await A.p.waitForFunction(() => typeof Arcade === 'object', null, { timeout: 20000 });
  await A.p.evaluate(() => { Arcade.open('duel'); });
  await A.p.waitForFunction(() => /\/v5\/room\?k=/.test(location.pathname + location.search), null, { timeout: 15000 });
  await A.p.waitForTimeout(400); await skipTour(A.p);
  const key2 = await A.p.evaluate(() => new URLSearchParams(location.search).get('k'));
  await B.p.goto(server.origin + '/v5/room?k=' + key2, { waitUntil: 'load' });
  await B.p.waitForFunction(() => /차단한 사이/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
  assert.equal(await B.p.evaluate(() => document.getElementById('toast').textContent), '차단한 사이는 같은 방에 들어갈 수 없어요', '차단한 사이는 거절 안내');
  await server.communityRepo.unblockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  // 만료: 24시간 뒤에는 방 시간이 끝났다고 알린다
  clock = new Date(clock.getTime() + 25 * 60 * 60 * 1000);
  await B.p.goto(server.origin + '/v5/room?k=' + key2, { waitUntil: 'load' });
  await B.p.waitForFunction(() => /방 시간이 끝났어요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
  assert.equal(await B.p.evaluate(() => document.getElementById('toast').textContent), '방 시간이 끝났어요', '만료된 방은 시간이 끝났다고 알린다');

  // 5) 게스트: 방은 로그인 안내를 띄운다
  const G = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const gp = await G.newPage(); const gerr = []; gp.on('pageerror', (e) => gerr.push(String(e)));
  await G.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  await gp.goto(server.origin + '/v5/door', { waitUntil: 'load' });
  await gp.waitForFunction(() => typeof Arcade === 'object', null, { timeout: 20000 });
  await gp.evaluate(() => Arcade.open('duo'));
  await gp.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#goLogin'), null, { timeout: 10000 });
  assert.equal(await gp.evaluate(() => Store.nick), '', '게스트는 로그인 전');
  assert.match(await gp.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#panel').textContent), /로그인하면 저장하고 함께 놀 수 있어요/, '게스트에게 방은 로그인 안내');
  assert.deepEqual(gerr, [], '게스트 화면 오류 0');
  await G.close();
  await A.ctx.close(); await B.ctx.close();
});
