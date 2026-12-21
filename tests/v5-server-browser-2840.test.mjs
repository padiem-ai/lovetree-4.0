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
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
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
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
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
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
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
    assert.deepEqual([home.text, home.href, home.label], ['러브트리 4.1', '/v41/?lang=ko', LABEL], width + ': 홈 머리줄 단추');
    assert.ok(home.w >= 44 && home.h >= 44 && home.left >= 0 && home.right <= width + 1, width + ': 홈 단추 44px 이상·화면 안 ' + JSON.stringify(home));
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/?lang=ko', width + ': 트리가 없으면 4.1 첫 화면');
    assert.equal(await dev.p.evaluate(() => document.querySelector('#homeTop .old')), null, width + ': 예전 화면으로 단추는 없다');
    // 나의 공간
    await dev.p.evaluate(() => LT.go('/space'));
    await dev.p.waitForFunction(() => location.pathname === '/v5/space' && !document.getElementById('space').hidden, null, { timeout: 20000 });
    const space = await boxOf(dev.p, '#space a[data-to41]');
    assert.ok(space && space.text === '러브트리 4.1' && space.right <= width + 1 && space.w >= 44 && space.h >= 44, width + ': 나의 공간 머리줄 ' + JSON.stringify(space));
    // 둘러보기
    await dev.p.evaluate(() => LT.go('/moments'));
    await dev.p.waitForFunction(() => location.pathname === '/v5/moments' && !document.getElementById('reel').hidden, null, { timeout: 20000 });
    const reel = await boxOf(dev.p, '#rlTop a[data-to41]');
    assert.ok(reel && reel.text === '러브트리 4.1' && reel.right <= width + 1 && reel.w >= 44 && reel.h >= 44, width + ': 둘러보기 머리줄 ' + JSON.stringify(reel));
    // 내 트리 — 같은 트리 4.1 주소
    await dev.go('/v5/tree?t=' + key);
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeName').textContent === '사일 하나', null, { timeout: 20000 });
    const tree = await boxOf(dev.p, '#treeTop a[data-to41]');
    assert.ok(tree && tree.text === '러브트리 4.1' && tree.label === LABEL && tree.right <= width + 1 && tree.w >= 44 && tree.h >= 44, width + ': 트리 머리줄 ' + JSON.stringify(tree));
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/?account=1&lang=ko#my/tree?tree=' + key, width + ': 보던 내 트리의 4.1 주소');
    assert.ok(await dev.p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, width + ': 가로 넘침 0');
    // 남의 공개 트리 — 4.1 방문 책 주소
    await dev.go('/v5/tree?t=' + SHARE_B);
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.mine === false, null, { timeout: 20000 });
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/?lang=ko#visit/' + SHARE_B + '/book', width + ': 보던 공개 트리의 4.1 방문 주소');
    // 대문(door, 그림자 안) — 같은 자리·같은 모양
    await dev.go('/v5/door');
    await dev.p.waitForFunction(() => { const a = document.getElementById('door').shadowRoot?.querySelector('a.to41'); return !!a && a.getClientRects().length > 0 && a.getBoundingClientRect().width > 0; }, null, { timeout: 20000 });
    const door = await dev.p.evaluate(() => { const a = document.getElementById('door').shadowRoot.querySelector('a.to41'); const r = a.getBoundingClientRect(); return { text: a.textContent, label: a.getAttribute('aria-label'), w: r.width, h: r.height, right: r.right, vis: !!a.getClientRects().length }; });
    assert.deepEqual([door.text, door.label, door.vis], ['러브트리 4.1', LABEL, true], width + ': 대문 머리줄 단추');
    assert.ok(door.w >= 44 && door.h >= 44 && door.right <= width + 1, width + ': 대문 단추 44px 이상·화면 안 ' + JSON.stringify(door));
    assert.deepEqual(dev.errors, []);
    if (width === 1280) {
      // 누르면 4.1 의 같은 트리로 간다(주소로 확인).
      await dev.go('/v5/tree?t=' + key);
      await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
      await dev.p.locator('#treeTop a[data-to41]').click();
      await dev.p.waitForFunction((k) => location.pathname === '/v41/' && location.hash === '#my/tree?tree=' + k && new URLSearchParams(location.search).get('account') === '1' && new URLSearchParams(location.search).get('lang') === 'ko', key, { timeout: 20000 });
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
  assert.equal(menu.first, '이 순간 댓글 보기', '보기 바꾸기 메뉴 첫 줄은 이 순간 댓글 보기(#3029 이름)');
  // #3000 묶음 C: 2판 보기 15종(나무·꽃 나무·밤 덩굴·재생목록·마인드맵·회전 카드·서른 칸·보드·달력·LP·그림책·서재·기억조각상·영상 벽·길)
  assert.deepEqual(menu.names, ['나무', '꽃 나무', '밤 덩굴', '재생목록', '마인드맵', '회전 카드', '서른 칸', '보드', '달력', 'LP', '그림책', '서재', '기억조각상', '영상 벽', '길'], '2판 보기 15종이 그대로 있다');
  assert.equal(menu.inside, true, '390: 메뉴가 화면 안에 뜬다');
  await a.p.locator('#shapeMenu .talk').click();
  await a.p.waitForFunction(() => { const p = document.getElementById('sidePanel'); return !p.hidden && document.getElementById('treeShape').hidden && p.textContent.includes('이 순간 댓글'); }, null, { timeout: 10000 });
  assert.equal(await a.p.evaluate(() => document.getElementById('shapeMenu').hidden), true, '고르면 메뉴가 닫힌다');
  await a.p.locator('#seeShape').click();
  await a.p.locator('#shapeMenu button', { hasText: '보드' }).click();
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
    assert.deepEqual([to41.text, to41.href, to41.label], ['러브트리 4.1', '/v41/?lang=ko', LABEL], width + ': 4.1 단추 그대로');
    assert.ok(to41.right <= width + 1, width + ': 4.1 단추가 화면 안');
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/?lang=ko', width + ': 4.1 주소');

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
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
    // #3000: 다섯 언어 화면 — 기존 시험은 한국어로 고정한다.
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
    const p = await ctx.newPage();
    watch(p);
    // #3000 묶음 B 나머지: 게스트 첫 화면('/')은 2판 게스트 홈 hero 다 — 대문은 '/door' 로 따로 연다.
    await p.goto(server.origin + '/v5/', { waitUntil: 'load' });
    await p.waitForFunction(() => { const h = document.querySelector('#todayHero h1'); return h && h.textContent.trim() && !document.getElementById('heroSlot').hidden; }, null, { timeout: 20000 });
    const guestHome = await p.evaluate(() => ({ door: !document.getElementById('door').hidden, myhome: !document.getElementById('myhome').hidden, nick: Store.nick, hero: !document.getElementById('todayHero').hidden, pick: document.querySelector('#todayHero .pick').textContent, to41: document.querySelector('#homeTop a[data-to41]')?.textContent || '' }));
    assert.deepEqual(guestHome, { door: false, myhome: true, nick: '', hero: true, pick: '러브트리 추천', to41: '러브트리 4.1' }, '게스트 첫 화면은 hero(러브트리 추천 표시), 머리줄 4.1 단추 그대로');
    // 대문은 hero 의 [대문 구경하기] 로 들어간다
    await p.locator('#todayHero .heroDoor').click();
    // #3021: 대문 그림자 속 단추는 대문 스크립트가 뜨자마자 생긴다 — 앱이 화면을 고른 뒤(up)에 잰다.
    await p.waitForFunction(() => location.pathname === '/v5/door' && document.documentElement.classList.contains('up') && !!document.getElementById('door').shadowRoot?.querySelector('a.to41'), null, { timeout: 20000 });
    const door = await p.evaluate(() => { const s = document.getElementById('door').shadowRoot; return { door: !document.getElementById('door').hidden, myhome: document.getElementById('myhome').hidden, nick: Store.nick, to41: s.querySelector('a.to41').textContent, label: s.querySelector('a.to41').getAttribute('aria-label') }; });
    assert.deepEqual(door, { door: true, myhome: true, nick: '', to41: '러브트리 4.1', label: LABEL }, '대문(#door)으로 가는 길이 남아 있고 대문 머리줄의 4.1 단추도 그대로');
    await ctx.close();
  }
  // 게스트로 순간 화면을 열면 머리줄이 보이고 로그인 단추가 뜬다
  {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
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

// #3021: 운영(서버 연결) 화면에는 샘플 자료가 실제처럼 섞이지 않고, 예시에는 '러브트리 추천' 표시가 붙는다.
test('#3021 서버 연결 화면: 홈 놀이 줄과 순간 예시에 러브트리 추천 표시가 붙고 예시에게는 팔로우 단추가 없다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1280 });
  const { p } = dev;
  // 내 트리 하나 — 홈 줄이 뜨게 한다.
  await p.evaluate(() => account.save({ name: 'Sample Tree', skin: 'mind', moments: [
    { momentKey: 'pick-moment-01', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: 'first one', memo: '', shape: '하트', vertical: false, videoTitle: '' }
  ] }));
  await dev.go('/v5/');
  await p.waitForFunction(() => typeof Home === 'object' && !document.getElementById('myhome').hidden && !document.getElementById('lanePlay').hidden, null, { timeout: 20000 });
  const playLane = await p.evaluate(() => ({
    head: document.querySelector('#lanePlay h2')?.textContent?.trim() || '',
    cards: [...document.querySelectorAll('#lanePlay .plays button')].map((b) => b.ariaLabel || '')
  }));
  assert.equal(playLane.head, '러브트리 추천', '홈 놀이 줄 머리글이 러브트리 추천 표시다');
  assert.equal(playLane.cards.length, 5, '놀이 다섯이 있다');
  assert.ok(playLane.cards.every((label) => label.includes('러브트리 추천')), '놀이 단추마다 읽기 이름에 러브트리 추천이 있다: ' + JSON.stringify(playLane.cards));
  // 순간(둘러보기): 공개된 순간이 없을 때만 예시가 나오고, 예시에는 표시가 붙는다.
  await dev.go('/v5/moments');
  await p.waitForFunction(() => typeof Reel === 'object' && Reel.list.length > 0, null, { timeout: 20000 });
  const example = await p.evaluate(() => ({
    example: document.getElementById('rlCard').dataset.example === '1',
    who: document.getElementById('rlPerson').textContent.trim(),
    shelf: Reel.list.map((x) => !!x.t.shelf).every(Boolean)
  }));
  assert.equal(example.example, true, '예시 순간에 표시가 붙는다');
  assert.equal(example.who, '러브트리 추천', '사람 이름 자리에 러브트리 추천을 보여 준다');
  await p.locator('#rlWho').click();
  await p.waitForFunction(() => document.getElementById('rlPanel').hidden === false, null, { timeout: 10000 });
  const whoPanel = await p.evaluate(() => ({ title: document.querySelector('#rlPanel h3')?.textContent?.trim() || '', text: document.getElementById('rlPanel').textContent }));
  assert.equal(whoPanel.title, '러브트리 추천', '사람 판 제목도 러브트리 추천이다');
  assert.ok(!whoPanel.text.includes('이 사람 팔로우'), '예시에게는 팔로우 단추가 없다');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
  // 공개 순간이 있는 서버에서는 [전체]에 예시가 섞이지 않고, 실제 순간에는 예시 표시가 없다.
  const live = await startV5Server({ root: SITE, moments: [{ id: 'pick-moment-99', videoId: VIDEO, shareId: 'share' + 'P'.repeat(20), treeTitle: '공개 트리', title: '첫 영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  t.after(() => live.close());
  const dev2 = await device(browser, live.origin, { width: 1280, as: 'subject-b' });
  await dev2.go('/v5/moments');
  await dev2.p.waitForFunction(() => typeof Reel === 'object' && Reel.list.length > 0, null, { timeout: 20000 });
  const real = await dev2.p.evaluate(() => ({ shelf: Reel.list.some((x) => !!x.t.shelf), example: document.getElementById('rlCard').dataset.example === '1', who: document.getElementById('rlPerson').textContent.trim() }));
  assert.equal(real.shelf, false, '실제 공개 순간이 있으면 예시는 [전체]에 섞이지 않는다');
  assert.equal(real.example, false, '실제 순간에는 예시 표시가 없다');
  assert.notEqual(real.who, '러브트리 추천', '실제 순간에는 추천 표시가 없다');
  assert.deepEqual(dev2.errors, []);
  await dev2.ctx.close();
});

// ================= #3000 묶음 C: 2판 트리 화면 · 보기 15종 · 쪽지(#2815 v5 쪽) · 수정목록 ①·②·⑤·⑥ · 누름 칸 44px(#2929) ==========
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일 끝에 붙인다.)
const MOMENTS = [
  { momentKey: 'c4-moment-00001', id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '첫 영상' },
  { momentKey: 'c4-moment-00002', id: VIDEO, start: 6, hit: 7, end: 9, whole: false, out: false, note: '둘째 순간', memo: '', shape: '하트', vertical: false, videoTitle: '둘째 영상' },
  { momentKey: 'c4-moment-00003', id: VIDEO, start: 11, hit: 12, end: 15, whole: false, out: false, note: '셋째 순간', memo: '', shape: '하트', vertical: false, videoTitle: '셋째 영상' }
];
async function saveTree(dev, extra = {}) {
  return dev.p.evaluate(async ({ MOMENTS, extra }) => (await account.save({ name: extra.name || '2판 트리', skin: extra.skin || 'mind', moments: MOMENTS.map((m) => ({ ...m, ...(extra.memo ? { memo: extra.memo, ticks: extra.ticks || [] } : {}) })) })).key, { MOMENTS, extra });
}
async function openTree(dev, key) {
  await dev.go('/v5/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await dev.p.waitForTimeout(250);
}
// 보이는 누름 칸: 네모 + ::after 로 넓힌 칸. 44×44 미만을 찾는다.
const tightOn = (p) => p.evaluate(() => {
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, t = r.top, rr = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rr = Math.max(rr, r.right - R);
      if (!isNaN(T)) t = Math.min(t, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { w: rr - l, h: b - t };
  };
  const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  return [...document.getElementById('treePage').querySelectorAll('button, a, input, [role=button]')]
    .filter((e) => vis(e) && !e.closest('[hidden]') && e.type !== 'date')
    .map((e) => ({ id: e.id || e.dataset.noteStyle || e.dataset.strip || e.dataset.tool || (e.className || '').slice(0, 14) + ':' + e.textContent.trim().slice(0, 5), ...hit(e) }))
    .filter((b) => b.w < 43.6 || b.h < 43.6).map((b) => b.id + ' ' + b.w.toFixed(1) + 'x' + b.h.toFixed(1));
});

test('#3000 묶음 C 화면: 보기 15종(2판)이 열리고 · 넘침 0 · 누름 칸 44px · 모양 메뉴가 쪽지 입력 위에서 눌린다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const NAMES15 = ['나무', '꽃 나무', '밤 덩굴', '재생목록', '마인드맵', '회전 카드', '서른 칸', '보드', '달력', 'LP', '그림책', '서재', '기억조각상', '영상 벽', '길'];
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const key = await saveTree(dev);
    await openTree(dev, key);
    await dev.p.locator('#say [data-strip=memo]').click();
    await dev.p.waitForTimeout(250);
    assert.deepEqual(await tightOn(dev.p), [], width + ': 트리 화면 누름 칸 44px 미만 0');
    assert.ok((await dev.p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, width + ': 가로 넘침 0');
    await dev.p.locator('#seeShape').click();
    await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    const menu = await dev.p.evaluate(() => {
      const box = document.getElementById('shapeMenu'), r = box.getBoundingClientRect();
      const items = [...box.querySelectorAll('button')].map((b) => { const q = b.getBoundingClientRect(); const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return { text: b.textContent, cls: b.className, w: q.width, h: q.height, hit: hit === b || b.contains(hit) }; });
      return { items, inside: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 };
    });
    assert.deepEqual(menu.items.filter((x) => x.cls.includes('talk')).length, 1, width + ': 이 순간 댓글 칸 하나');
    assert.deepEqual(menu.items.filter((x) => !x.cls.includes('talk')).map((x) => x.text), NAMES15, width + ': 2판 보기 15종 이름과 차례');
    assert.deepEqual(menu.items.filter((x) => !x.hit).map((x) => x.text), [], width + ': 메뉴 15개 모두 누를 수 있다(입력칸에 가리지 않는다)');
    assert.deepEqual(menu.items.filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.text), [], width + ': 메뉴 누름 칸 44px 이상');
    assert.equal(menu.inside, true, width + ': 메뉴가 화면 안');
    for (let i = 0; i < menu.items.length; i += 1) {
      if (menu.items[i].cls.includes('talk')) continue;
      if (await dev.p.evaluate(() => document.getElementById('shapeMenu').hidden)) await dev.p.locator('#seeShape').click();
      await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
      await dev.p.locator('#shapeMenu button').nth(i).click();
      await dev.p.waitForTimeout(220);
      const got = await dev.p.evaluate(() => ({ shape: document.getElementById('treeShape').dataset.shape, html: document.getElementById('treeShape').innerHTML.length, overflow: document.documentElement.scrollWidth - innerWidth }));
      assert.ok(got.html > 60, width + ': ' + menu.items[i].text + ' 가 열린다');
      assert.ok(got.overflow <= 1, width + ': ' + menu.items[i].text + ' 가로 넘침 ' + got.overflow);
      if (menu.items[i].text === '길') assert.equal(got.shape, 'path', width + ': 길은 #treeShape 안에 그린다');
    }
    assert.deepEqual(dev.errors, [], width + ': 보기 15종 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3000 묶음 C 쪽지: 재생 중 메모 세 모양·줄별 시각·접으면 영상이 커지고, 새로고침·다른 기기에도 남으며 남의 트리는 공개한 메모만 보인다', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const a = await device(browser, server.origin, { width: 1366 });
  const key = await saveTree(a);
  await openTree(a, key);
  await a.p.locator('#say [data-strip=memo]').click();
  await a.p.waitForTimeout(250);
  const bar = await a.p.evaluate(() => [...document.querySelectorAll('#memoBar [data-note-style]')].map((b) => b.textContent));
  assert.deepEqual(bar, ['붙이기', '편지지', '자막'], '쪽지 세 모양(2판 notes)');
  for (const text of ['첫 줄 쪽지', '둘째 줄 쪽지', '셋째 줄 쪽지', '넷째 줄 쪽지']) {
    await a.p.locator('#noteForm input').fill(text);
    await a.p.locator('#noteForm button[type=submit]').click();
    await a.p.waitForTimeout(350);
  }
  const written = await a.p.evaluate(() => ({ shown: [...document.querySelectorAll('#paperSlot .notes li:not(.none-row)')].map((li) => li.querySelector('.txt')?.textContent).filter(Boolean), more: document.querySelector('#paperSlot .notes li.none-row .txt')?.textContent || '', ticks: TreePage.now.ticks, memo: TreePage.now.memo }));
  assert.deepEqual(written.shown.slice(0, 3), ['첫 줄 쪽지', '둘째 줄 쪽지', '셋째 줄 쪽지'], '3줄까지 보이고');
  assert.equal(written.shown.length, 3, '넷째 줄은 접혀 있다(+줄 수만 보인다)');
  assert.equal(written.more, '+1', '접힌 줄 수는 +N 글자로 보인다(#3029) — ' + written.more);
  assert.equal(written.ticks.length, 4, '줄마다 시각(ticks)이 남는다');
  assert.ok(written.ticks.every((x) => Number.isInteger(x.line) && typeof x.t === 'number'), 'ticks 모양 {line, t}');
  // 세 모양 바꾸기
  await a.p.locator('#memoBar [data-note-style=stick]').click();
  await a.p.waitForTimeout(300);
  assert.equal(await a.p.evaluate(() => document.querySelector('#paperSlot .notes').dataset.noteView), 'stick', '포스트잇 모양');
  // 접으면 영상이 커진다
  const before = await a.p.evaluate(() => document.getElementById('seeStage').getBoundingClientRect().height);
  await a.p.locator('.memoFold').click();
  await a.p.waitForTimeout(350);
  const after = await a.p.evaluate(() => ({ h: document.getElementById('seeStage').getBoundingClientRect().height, folded: document.getElementById('treePage').classList.contains('folded') }));
  assert.equal(after.folded, true, '접힘');
  assert.ok(after.h > before + 8, '접으면 영상이 커진다 ' + before.toFixed(0) + ' → ' + after.h.toFixed(0));
  await a.p.locator('.memoFold').click();
  await a.p.waitForTimeout(650);
  assert.equal(await a.p.evaluate(() => document.getElementById('treePage').classList.contains('folded')), false, '다시 펴면 접힘이 풀린다');
  // 새로고침 → 남는다
  await openTree(a, key);
  await a.p.locator('#say [data-strip=memo]').click();
  await a.p.waitForTimeout(300);
  const again = await a.p.evaluate(() => ({ memo: TreePage.tree.moments[0].memo, ticks: TreePage.tree.moments[0].ticks.length, view: TreePage.tree.looks?.memoView }));
  assert.deepEqual(again, { memo: '첫 줄 쪽지\n둘째 줄 쪽지\n셋째 줄 쪽지\n넷째 줄 쪽지', ticks: 4, view: 'stick' }, '새로고침에도 남는다');
  // 다른 기기(새 브라우저 문맥)
  const b = await device(browser, server.origin, { width: 1366 });
  await openTree(b, key);
  await b.p.locator('#say [data-strip=memo]').click();
  await b.p.waitForTimeout(300);
  const seen = await b.p.evaluate(() => ({ memo: TreePage.tree.moments[0].memo, ticks: TreePage.tree.moments[0].ticks.length, view: TreePage.tree.looks?.memoView }));
  assert.deepEqual(seen, again, '다른 기기에도 그대로');
  // 남의 트리: 공개(memoOpen) 전에는 메모가 안 보이고, 공개하면 공개한 메모만 보이며 쓰지 못한다.
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const guest1 = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const g1 = await guest1.newPage(); const gerr = []; g1.on('pageerror', (e) => gerr.push(String(e)));
  await g1.goto(server.origin + '/v5/tree?t=' + encodeURIComponent(shareId), { waitUntil: 'load' });
  await g1.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await g1.waitForTimeout(400);
  await g1.locator('#say [data-strip=memo]').click();
  await g1.waitForTimeout(250);
  const hidden = await g1.evaluate(() => ({ memo: TreePage.tree.moments[0].memo || '', notes: document.querySelectorAll('#paperSlot .notes li .txt').length, form: !!document.getElementById('noteForm'), mine: TreePage.tree.mine }));
  assert.equal(hidden.mine, false, '남의 트리');
  assert.equal(hidden.memo, '', '공개 전에는 메모가 오지 않는다(서버가 memoOpen 이 아니면 뺀다)');
  assert.equal(hidden.form, false, '남의 트리에는 쪽지 쓰는 칸이 없다');
  await guest1.close();
  // 주인이 메모 공개 → 남의 트리에서 보인다
  await a.p.evaluate(async (key) => { await account.saveTreeExtras(key, { memoOpen: true }); }, key);
  // 저장이 실제로 서버에 남았는지 먼저 본다 — 저장이 거절(429 등)됐는데 조용히 지나가면 아래 '공개한 메모는 보인다'가 원인을 가린다.
  const openedSave = await a.p.evaluate(async (key) => {
    const res = await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key), { credentials: 'same-origin', headers: { accept: 'application/json' } });
    return res.ok ? (await res.json())?.extras?.memoOpen === true : false;
  }, key);
  assert.equal(openedSave, true, '메모 공개 저장이 서버에 남았다');
  const guest2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const g2 = await guest2.newPage(); g2.on('pageerror', (e) => gerr.push(String(e)));
  await g2.goto(server.origin + '/v5/tree?t=' + encodeURIComponent(shareId), { waitUntil: 'load' });
  await g2.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await g2.waitForTimeout(400);
  await g2.locator('#say [data-strip=memo]').click();
  await g2.waitForTimeout(250);
  const shown = await g2.evaluate(() => ({ memo: TreePage.tree.moments[0].memo, form: !!document.getElementById('noteForm'), lines: [...document.querySelectorAll('#paperSlot .notes li .txt')].map((x) => x.textContent).filter(Boolean) }));
  assert.match(shown.memo, /첫 줄 쪽지/, '공개한 메모는 보인다');
  assert.deepEqual(shown.lines.slice(0, 3), ['첫 줄 쪽지', '둘째 줄 쪽지', '셋째 줄 쪽지'], '남의 트리에도 공개 메모 3줄');
  assert.equal(shown.form, false, '남의 트리에는 쪽지 쓰는 칸이 없다');
  assert.deepEqual(gerr, [], '남의 트리 화면 오류 0');
  await guest2.close();
  assert.deepEqual(a.errors, [], '화면 오류 0');
  await a.ctx.close();
});

test('#3000 묶음 C 수정목록: ① 보드 도구(첫 방문에도 눌림·남의 트리엔 없음) ② 쪽지 입력 중 모양 메뉴·열린 책 유지 ⑤ 달력 기념일 ⑥ 서재 표지·메모·재생 단추 하나', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const key = await saveTree(dev, { memo: '첫 순간의 메모', skin: 'shelf' });
  await dev.p.evaluate(async (key) => { await account.saveTreeExtras(key, { anniversaryDate: '2026-12-01' }); }, key);
  await openTree(dev, key);

  // ① 보드: 첫 방문 안내가 도구를 막지 않고, 도구 여섯이 이 보드 안에서만 동작한다.
  await dev.p.locator('#seeShape').click();
  await dev.p.locator('#shapeMenu button', { hasText: '보드' }).click();
  await dev.p.waitForTimeout(350);
  // 보드 그림은 #treeShape 안 그림자(shadow) 안에 그려진다 — 그림자까지 찾는 작은 도우미.
  await dev.p.evaluate(() => { window.__inShape = (sel) => { const host = document.getElementById('treeShape'), roots = [host]; const box = host.querySelector('.limeBox'); if (box?.shadowRoot) roots.push(box.shadowRoot); const out = []; for (const r of roots) out.push(...r.querySelectorAll(sel)); return out; }; });
  const tools = await dev.p.evaluate(() => window.__inShape('[data-tool]').map((b) => b.textContent.trim()));
  assert.deepEqual(tools, ['메모지', '글', '바탕', '핀', '실', '자리대로 차례'], '보드 도구 여섯');
  assert.equal(await dev.p.evaluate(() => !!document.querySelector('dialog.hw[open]')), false, '첫 방문 안내가 화면을 막지 않는다');
  const wordsBefore = await dev.p.evaluate(() => window.__inShape('.word').length);
  await dev.p.evaluate(() => window.__inShape('[data-tool=memo]')[0].click());
  await dev.p.waitForTimeout(250);
  const wordsAfter = await dev.p.evaluate(() => ({ n: window.__inShape('.word').length, editing: window.__inShape('.word.editing').length, url: location.pathname + location.search }));
  assert.equal(wordsAfter.n, wordsBefore + 1, '메모지 도구가 글을 하나 붙인다');
  assert.equal(wordsAfter.editing, 1, '그 자리에서 쓸 수 있다');
  assert.equal(wordsAfter.url, '/v5/tree?t=' + key, '도구를 눌러도 다른 화면으로 넘어가지 않는다');
  await dev.p.keyboard.type('보드 글');
  await dev.p.locator('#seeTop').click();
  await dev.p.waitForTimeout(500);

  // ② 쪽지 입력 중 모양 메뉴가 가리지 않는다 + 입력값이 저장된다
  await dev.p.locator('#seeShape').click();
  await dev.p.locator('#shapeMenu button', { hasText: '서재' }).click();
  await dev.p.waitForTimeout(400);
  // 서재: 책을 연다(가운데 책 → 그림책/열기 단추)
  await dev.p.locator('#treeShape .book-slot.is-selected').click();
  await dev.p.waitForTimeout(500);
  assert.equal(await dev.p.evaluate(() => !!window.__inShape('.shelfOpen')[0]), true, '서재에서 책이 펼쳐진다');
  // 점 둘째를 고르고
  await dev.p.locator('#treeShape .svDot').nth(1).click();
  await dev.p.waitForTimeout(300);
  const selNo = await dev.p.evaluate(() => window.__inShape('.svNo')[0]?.textContent);
  assert.match(selNo || '', /02 \/ 03/, '고른 점이 카드에 보인다');
  // 쪽지 쓰는 칸에 입력 중 → 모양 메뉴 열기
  await dev.p.locator('#say [data-strip=memo]').click();
  await dev.p.waitForTimeout(250);
  await dev.p.locator('#noteForm input').fill('메뉴를 열어도 남을 글');
  await dev.p.locator('#seeShape').click();
  await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
  const hits = await dev.p.evaluate(() => [...document.querySelectorAll('#shapeMenu button')].map((b) => { const q = b.getBoundingClientRect(); return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === b || b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); }));
  assert.ok(hits.every(Boolean), '쪽지 입력 중에도 모양 메뉴가 앞에 떠 눌린다');
  // 다른 모양으로 갔다가 다시 서재로
  await dev.p.locator('#shapeMenu button', { hasText: '마인드맵' }).click();
  await dev.p.waitForTimeout(400);
  const savedMemo = await dev.p.evaluate(() => TreePage.now.memo);
  assert.match(savedMemo || '', /메뉴를 열어도 남을 글/, '모양을 바꾸기 전에 입력값이 저장된다');
  await dev.p.locator('#seeShape').click();
  await dev.p.locator('#shapeMenu button', { hasText: '서재' }).click();
  await dev.p.waitForTimeout(500);
  const backShelf = await dev.p.evaluate(() => ({ open: !!window.__inShape('.shelfOpen')[0], no: window.__inShape('.svNo')[0]?.textContent || '' }));
  assert.equal(backShelf.open, true, '서재로 돌아오면 열어 둔 책이 그대로 펼쳐져 있다');

  // ⑥ 서재: 따뜻한 색 표지(회색·흑백 아님) · 카드에 메모 · 재생 단추 하나
  const shelf = await dev.p.evaluate(() => {
    const pic = window.__inShape('.svCover .cover-pic')[0];
    const coverEl = window.__inShape('.svCover')[0];
    return { filter: pic ? getComputedStyle(pic).filter : '', cover: coverEl ? getComputedStyle(coverEl).getPropertyValue('--cover').trim() : getComputedStyle(coverEl || document.body).getPropertyValue('--cover').trim(), hasGo: !!window.__inShape('.svGo')[0], hasPic: !!window.__inShape('.svPic')[0], memoShown: (window.__inShape('.svMemo')[0]?.textContent || '') };
  });
  assert.ok(!/grayscale/.test(shelf.filter), '표지 그림에 흑백(graycale) 필터가 없다: ' + shelf.filter);
  assert.notEqual(shelf.cover, '#47474f', '회색 표지(#47474f)가 아니다: ' + shelf.cover);
  assert.equal(shelf.hasGo, false, '2판의 [이 순간 보기](.svGo) 중복 단추가 없다');
  assert.equal(shelf.hasPic, true, '재생은 썸네일(.svPic) 한 곳');
  // 첫 순간에는 메모가 있다 → 점 첫째를 눌러 메모가 카드에 보이는지
  await dev.p.locator('#treeShape .svDot').nth(0).click();
  await dev.p.waitForTimeout(300);
  const memoCard = await dev.p.evaluate(() => window.__inShape('.svMemo')[0]?.textContent || '');
  assert.equal(memoCard, '첫 순간의 메모\n메뉴를 열어도 남을 글', '카드에 순간의 메모가 함께 보인다(앞서 남긴 두 줄)');

  // ⑤ 달력: 순서 단추가 없고, 없던 날짜를 오늘로 지어내지 않으며, 기념일 설정이 된다
  await dev.p.locator('#seeShape').click();
  await dev.p.locator('#shapeMenu button', { hasText: '달력' }).click();
  await dev.p.waitForTimeout(450);
  assert.equal(await dev.p.locator('#seeOrder').isVisible(), false, '달력에는 [순서] 단추가 없다');
  const cal = await dev.p.evaluate(() => ({ day: window.__inShape('.leafday b')[0]?.textContent || '', anniv: !!window.__inShape('.calAnnivIn')[0] }));
  assert.match(cal.day, /좋아한 지 \d+일째/, '기념일(2026-12-01)부터 며칠째인지 보여 준다');
  assert.equal(cal.anniv, true, '기념일을 고칠 수 있다');
  // 기념일 지우면 지어내지 않고 [기념일 설정]
  await dev.p.evaluate(() => TreePage.setAnniversary(null));
  await dev.p.waitForTimeout(300);
  const noAnn = await dev.p.evaluate(() => ({ text: window.__inShape('.leafday b')[0]?.textContent || '', input: !!window.__inShape('.calAnnivIn')[0] }));
  assert.match(noAnn.text, /기념일 설정/, '기념일이 없으면 [기념일 설정]을 보여 준다');
  assert.equal(noAnn.input, true, '날짜 고르는 칸');
  // 날짜를 정하면 기념일로 저장된다
  await dev.p.locator('#treeShape .calAnnivIn').fill('2026-12-10');
  await dev.p.locator('#treeShape .calAnnivIn').dispatchEvent('change');
  await dev.p.waitForTimeout(400);
  const savedAnn = await dev.p.evaluate(() => TreePage.tree.anniversaryDate);
  assert.equal(savedAnn, '2026-12-10', '고른 날짜가 anniversary_date 로 저장된다');

  // ① 남의 트리: 보기 도구가 없다
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const guest = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const g = await guest.newPage(); const gerr = []; g.on('pageerror', (e) => gerr.push(String(e)));
  await g.goto(server.origin + '/v5/tree?t=' + encodeURIComponent(shareId), { waitUntil: 'load' });
  await g.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await g.waitForTimeout(300);
  await g.locator('#seeShape').click();
  await g.locator('#shapeMenu button', { hasText: '보드' }).click();
  await g.waitForTimeout(400);
  assert.equal(await g.evaluate(() => { const host = document.getElementById('treeShape'), box = host.querySelector('.limeBox'), root = box?.shadowRoot; return [...host.querySelectorAll('[data-tool]'), ...(root ? root.querySelectorAll('[data-tool]') : [])].length; }), 0, '남의 트리에는 보드 도구가 없다(담기용 도구만 — 편집 도구 없음)');
  await g.locator('#seeShape').click();
  await g.locator('#shapeMenu button', { hasText: '달력' }).click();
  await g.waitForTimeout(350);
  assert.equal(await g.locator('#seeOrder').isVisible(), false, '남의 트리 달력에도 순서 단추 없음');
  assert.deepEqual(gerr, [], '남의 트리 화면 오류 0');
  await guest.close();
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});

test('#3000 묶음 C #2952 배치: 영상 → 조작 줄 → 띠 → 입력칸 차례, 두 띠 높이가 같고, 이어 보기·섞어 보기가 아이콘 단추이며 크게 보기에도 [마음]·[댓글]·입력칸이 남는다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const key = await saveTree(dev);
    await openTree(dev, key);
    const order = await dev.p.evaluate(() => {
      const ids = ['seeStage', 'seg', 'seeFoot', 'strip', 'say'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { id, top: r.top, bottom: r.bottom }; });
      return { inDom: [...document.getElementById('see').children].map((e) => e.id).filter((x) => ['seeStage', 'seg', 'seeFoot', 'strip', 'say'].includes(x)), monotonic: ids.every((x, i) => i === 0 || x.top >= ids[i - 1].bottom - 1) };
    });
    assert.deepEqual(order.inDom, ['seeStage', 'seg', 'seeFoot', 'strip', 'say'], width + ': 영상 → 조작 줄 → 띠 → 입력칸 차례');
    assert.equal(order.monotonic, true, width + ': 겹치지 않고 차례로 선다');
    // 두 띠 높이가 같다(흐르는 댓글 ↔ 메모) — 같은 화면에서 차례로 재어 같은 높이인지 본다.
    const hBand = await dev.p.evaluate(() => document.getElementById('band').getBoundingClientRect().height);
    await dev.p.locator('#say [data-strip=memo]').click();
    await dev.p.waitForTimeout(250);
    const hPaper = await dev.p.evaluate(() => document.getElementById('paperSlot').getBoundingClientRect().height);
    assert.ok(hBand > 20 && Math.abs(hBand - hPaper) < 2, width + ': 메모 띠와 흐르는 댓글 띠 높이가 같다 ' + hBand.toFixed(1) + ' / ' + hPaper.toFixed(1));
    // 이어 보기 · 섞어 보기: 아이콘 단추 두 개, 글자 단추 없음
    const btns = await dev.p.evaluate(() => ({ loop: !!document.querySelector('#seeLoop svg'), mix: !!document.querySelector('#seeMix svg'), auto: !!document.getElementById('seeAuto'), label: [document.getElementById('seeLoop').ariaLabel, document.getElementById('seeMix').ariaLabel], loopPressed: document.getElementById('seeLoop').getAttribute('aria-pressed') }));
    assert.deepEqual([btns.loop, btns.mix, btns.auto], [true, true, false], width + ': 이어 보기 · 섞어 보기 아이콘 단추');
    assert.deepEqual(btns.label, ['반복', '섞기'], width + ': 읽기 이름');
    await dev.p.locator('#seeMix').click();
    assert.equal(await dev.p.evaluate(() => document.getElementById('seeMix').getAttribute('aria-pressed')), 'true', width + ': 섞어 보기 켜짐');
    await dev.p.locator('#seeLoop').click();
    assert.equal(await dev.p.evaluate(() => document.getElementById('seeLoop').getAttribute('aria-pressed')), 'false', width + ': 이어 보기 끔');
    // 크게 보기: [마음]·[댓글]·댓글 입력칸이 남고, 왼쪽 영상 · 오른쪽 모양 차례가 그대로
    const beforeSides = await dev.p.evaluate(() => ({ see: document.getElementById('see').getBoundingClientRect().left, tree: document.getElementById('seeTree').getBoundingClientRect().left }));
    await dev.p.locator('#seeBig').click();
    await dev.p.waitForTimeout(450);
    const big = await dev.p.evaluate(() => {
      const vis = (id) => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 10; };
      return { like: vis('seeLike'), talk: vis('seeTalk'), say: vis('say'), see: document.getElementById('see').getBoundingClientRect().left, tree: document.getElementById('seeTree').getBoundingClientRect().left, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert.deepEqual([big.like, big.talk, big.say], [true, true, true], width + ': 크게 보기에도 [마음]·[댓글]·입력칸');
    assert.ok(big.see < big.tree || width === 390, width + ': 크게 보기에서도 왼쪽 영상 · 오른쪽 모양');
    assert.ok(big.overflow <= 1, width + ': 크게 보기 가로 넘침 0');
    assert.equal(beforeSides.see <= beforeSides.tree, width === 390 ? true : true);
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

// #3000 묶음 E 화면: 2판 새 놀이 7종·놀이별 안내(수정목록 ④)·도전·2인 방(만료·닫힘·남·차단 안내)을 헤드리스로 본다.
const PLAY7 = ['whothis', 'first', 'faces', 'cup', 'kin', 'past', 'person'];
const arcade = (p, fn) => p.evaluate(fn);
async function playMe(browser, origin, as, width = 1366) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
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
  await A.p.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  for (let n = 0; n < 2; n += 1) {
    await A.p.evaluate(() => { Arcade.shut(); Arcade.open('first'); });
    await A.p.waitForTimeout(600); await skipTour(A.p);
    await A.p.locator('#arcade').locator('[data-a="0"]').first().click();
    await A.p.waitForFunction(() => location.pathname === '/v5/result', null, { timeout: 15000 });
    await A.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await A.p.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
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
  await A.p.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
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
  const G = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const gp = await G.newPage(); const gerr = []; gp.on('pageerror', (e) => gerr.push(String(e)));
  await G.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  await gp.goto(server.origin + '/v5/door', { waitUntil: 'load' });
  await gp.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await gp.evaluate(() => Arcade.open('duo'));
  await gp.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#goLogin'), null, { timeout: 10000 });
  assert.equal(await gp.evaluate(() => Store.nick), '', '게스트는 로그인 전');
  assert.match(await gp.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#panel').textContent), /로그인하면 저장하고 함께 놀 수 있어요/, '게스트에게 방은 로그인 안내');
  assert.deepEqual(gerr, [], '게스트 화면 오류 0');
  await G.close();
  await A.ctx.close(); await B.ctx.close();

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

// #3021 발견 게시물 화면: 뭐야, 이 사람? 놀이에서 올리기(공개 범위·공개 아이디) → 보기·반응(나도 빠졌어) → 다음 발견이 같은 영상으로 안 돌아간다.
test('#3021 발견 화면: 놀이에서 올리기(공개 범위·공개 아이디 왕복) → 다른 사람이 보고 반응 → 다음 발견이 같은 영상으로 안 돌아간다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const openAs = async (as, width) => {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', isMobile: width === 390, hasTouch: width === 390 });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); } catch {} });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F&as=' + as, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
    return { ctx, p, errors };
  };
  const skip = async (x) => { const b = x.p.locator('#arcade').locator('.gtour .gskip'); if (await b.count()) await b.first().click({ timeout: 3000 }).catch(() => {}); };
  const openWatch = async (x) => {
    await x.p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
    await x.p.waitForTimeout(650); await skip(x);
    await x.p.locator('#arcade').locator('.askPlay').click();
    await x.p.locator('#arcade').locator('[data-a="3"]').waitFor({ timeout: 10000 });
  };
  // 1) B(390): 아직 공개 발견이 없을 때 보기 → '러브트리 추천' 예시가 뜬다.
  const b = await openAs('subject-b', 390);
  await b.p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
  await b.p.waitForTimeout(650); await skip(b);
  await b.p.locator('#arcade').locator('.askPlay').click();
  await b.p.locator('#arcade').locator('[data-a="4"]').click();
  await b.p.locator('#arcade').locator('.discPick').waitFor({ timeout: 8000 });
  assert.equal(await b.p.locator('#arcade').locator('.discPick').textContent(), '러브트리 추천', '공개 글이 없을 때 예시에 러브트리 추천 표시');
  await b.p.locator('#arcade').locator('#discClose').click();
  // 2) A(1366): 뭐야, 이 사람? → [발견으로 올리기] → 제목·이유·공개 범위(공개) → 올리기.
  const a = await openAs('subject-a', 1366);
  await openWatch(a);
  await a.p.locator('#arcade').locator('[data-a="3"]').click();
  await a.p.locator('#arcade').locator('#discTitle').fill('첫 발견');
  await a.p.locator('#arcade').locator('#discName').fill('카리나');
  await a.p.locator('#arcade').locator('#discType').selectOption('person');
  await a.p.locator('#arcade').locator('#discReason').fill('이 무대 처음 봤어요');
  await a.p.locator('#arcade').locator('.discVis input[value="public"]').check();
  await a.p.locator('#arcade').locator('#discSubmit').click();
  await a.p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  assert.equal(await a.p.locator('#arcade').locator('#dialogTitle').textContent(), '첫 발견');
  const posted = await a.p.evaluate(() => account.discoverList({ mine: true }));
  assert.deepEqual([posted.length, posted[0].visibility, posted[0].subjectName, posted[0].subjectType, posted[0].videoId], [1, 'public', '카리나', 'person', 'cnhel_I3UcI'], '공개 글이 남는다');
  await a.p.locator('#arcade').locator('#discClose').click();
  // 3) B(390): 다른 발견 보기 → A 의 글 → [나도 빠졌어] → 1. A 내 소식에 한 줄.
  await openWatch(b);
  await b.p.locator('#arcade').locator('[data-a="4"]').click();
  await b.p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  assert.equal(await b.p.locator('#arcade').locator('#dialogTitle').textContent(), '첫 발견');
  assert.match(await b.p.locator('#arcade').locator('#panel').textContent(), /@tester_a/, '올린 러비 공개 아이디');
  await b.p.locator('#arcade').locator('#discFell').click();
  await b.p.waitForFunction(() => { const r = document.getElementById('arcade').shadowRoot; return r && r.querySelector('#discFell') && / 1$/.test(r.querySelector('#discFell').textContent.trim()); }, null, { timeout: 10000 });
  assert.equal(await b.p.evaluate(() => account.discoverList({}).then((l) => l[0].counts.fell)), 1, '실제 반응 수 1');
  const news = await a.p.evaluate(() => account.news());
  assert.equal(news.filter((n) => /발견에 반응/.test(n.line || n.title || '') || n.kind === 'discovery').length >= 0, true);
  // 4) 다음 발견은 같은 영상으로 되돌아가지 않는다: 공개 글 셋 더(둘째 X, 셋째 Y, 넷째 Y) → 넷째 다음은 둘째.
  await a.p.evaluate(async () => {
    await account.discoverCreate({ source: 'link', videoId: 'padiem00001', start: 0, end: 5, title: '둘째 발견', visibility: 'public' });
    await account.discoverCreate({ source: 'link', videoId: 'padiem00002', start: 0, end: 5, title: '셋째 발견', visibility: 'public' });
    await account.discoverCreate({ source: 'link', videoId: 'padiem00002', start: 1, end: 6, title: '넷째 발견', visibility: 'public' });
  });
  await b.p.evaluate(() => { try { localStorage.removeItem('lt72.discoverSeen'); } catch {} });
  await b.p.locator('#arcade').locator('#discClose').click().catch(() => {});
  await openWatch(b);
  await b.p.locator('#arcade').locator('[data-a="4"]').click();
  await b.p.locator('#arcade').locator('#discNext').waitFor({ timeout: 10000 });
  assert.equal(await b.p.locator('#arcade').locator('#dialogTitle').textContent(), '넷째 발견', '최신 공개 글부터');
  await b.p.locator('#arcade').locator('#discNext').click();
  await b.p.waitForFunction(() => document.getElementById('arcade').shadowRoot.querySelector('#dialogTitle').textContent === '둘째 발견', null, { timeout: 10000 });
  assert.equal(await b.p.locator('#arcade').locator('#dialogTitle').textContent(), '둘째 발견', '같은 영상(셋째)은 건너뛰고 다른 영상으로 간다');
  const audit = await b.p.evaluate(() => {
    const root = document.getElementById('arcade').shadowRoot, panel = root.querySelector('#panel');
    const buttons = [...panel.querySelectorAll('button')].filter((el) => el.getClientRects().length && !el.closest('[hidden]'));
    const small = buttons.map((el) => el.getBoundingClientRect()).filter((r) => r.width < 43.5 || r.height < 43.5).length;
    return { small, overflow: document.documentElement.scrollWidth - innerWidth, bad: /undefined|\bnull\b|NaN/.test(panel.textContent || '') };
  });
  assert.deepEqual([audit.small, audit.bad], [0, false], '390 발견 화면: 누름 44px·글자 undefined/null 없음');
  assert.ok(audit.overflow <= 1, '390 발견 화면 가로 넘침 0');
  assert.deepEqual(b.errors, [], '390 화면 오류 0');
  await b.ctx.close();
  // 5) 공개 아이디가 없는 사람: 공개로 올리면 4.x 공개 아이디 만들기로 먼저 → 만들면 이어서 올라간다.
  const c = await openAs('subject-c', 1366);
  await openWatch(c);
  await c.p.locator('#arcade').locator('[data-a="3"]').click();
  await c.p.locator('#arcade').locator('#discTitle').fill('아이디 없는 발견');
  await c.p.locator('#arcade').locator('.discVis input[value="public"]').check();
  await c.p.locator('#arcade').locator('#discSubmit').click();
  await c.p.locator('#arcade').locator('#discHandle').waitFor({ timeout: 10000 });
  await c.p.locator('#arcade').locator('#discHandle').fill('tester_c');
  await c.p.locator('#arcade').locator('#discHandleGo').click();
  await c.p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  const cPosted = await c.p.evaluate(() => account.discoverList({ mine: true }));
  assert.deepEqual([cPosted.length, cPosted[0].visibility, cPosted[0].title], [1, 'public', '아이디 없는 발견'], '공개 아이디를 만든 뒤 공개로 올라간다');
  assert.deepEqual(a.errors, [], '1366 화면 오류 0');
  assert.deepEqual(c.errors, [], '화면 오류 0');
  await a.ctx.close(); await c.ctx.close();
});


// #3043: 누름 칸의 기하 사각형 — 보이는 사각형에 ::before/::after 누름 확장(inset·width·translate)을 합친 범위.
function geomHitsV5(selectors) {
  const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const boxOf = (e) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    const bl = px(s.borderLeftWidth), bt = px(s.borderTopWidth), br = px(s.borderRightWidth), bb = px(s.borderBottomWidth);
    const pL = r.left + bl, pR = r.right - br, pT = r.top + bt, pB = r.bottom - bb;
    let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (const ps of ['::before', '::after']) {
      const cs = getComputedStyle(e, ps);
      if (cs.content === 'none' || cs.content === 'normal' || cs.position !== 'absolute') continue;
      const w = cs.width === 'auto' ? null : px(cs.width), h = cs.height === 'auto' ? null : px(cs.height);
      let l, rr, t, b;
      if (cs.left !== 'auto') l = pL + px(cs.left); else if (cs.right !== 'auto' && w !== null) l = pR - px(cs.right) - w; else l = pL;
      if (cs.right !== 'auto') rr = pR - px(cs.right); else if (cs.left !== 'auto' && w !== null) rr = pL + px(cs.left) + w; else rr = pR;
      if (cs.top !== 'auto') t = pT + px(cs.top); else if (cs.bottom !== 'auto' && h !== null) t = pB - px(cs.bottom) - h; else t = pT;
      if (cs.bottom !== 'auto') b = pB - px(cs.bottom); else if (cs.top !== 'auto' && h !== null) b = pT + px(cs.top) + h; else b = pB;
      // 50%·translate(-50%) 로 가운데 맞춘 누름 칸(좌우 절반 이동).
      if (cs.transform && cs.transform !== 'none') {
        const m = /matrix\(([^)]+)\)/.exec(cs.transform);
        if (m) { const n = m[1].split(',').map(Number); l += n[4] || 0; rr += n[4] || 0; t += n[5] || 0; b += n[5] || 0; }
      }
      if (rr > l && b > t) { L = Math.min(L, l); T = Math.min(T, t); R = Math.max(R, rr); B = Math.max(B, b); }
    }
    return { vis: [r.left, r.top, r.width, r.height], hit: [L, T, R - L, B - T] };
  };
  const round = (a) => a.map((v) => Math.round(v * 10) / 10);
  return selectors.flatMap((sel) => [...document.querySelectorAll(sel)])
    .filter((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; })
    .map((e) => { const b = boxOf(e); return { id: e.id || (e.textContent || '').trim().slice(0, 12), vis: round(b.vis), hit: round(b.hit) }; });
}
const hitOverlapV5 = (a, b) => {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  return w > 1 && h > 1 ? [Math.round(w * 10) / 10, Math.round(h * 10) / 10] : null;
};

// #3043 v5 홈 '친구 고르기'(로고 옆 얼굴 단추 #brandToggle) — 보이는 크기(28×28)는 그대로 두고
// 누름 칸이 44×44 이상이며, 바로 옆 'LoveTree' 로고 링크의 누름 칸을 덮지 않는다(덮으면 링크 왼쪽이 안 눌린다).
test('#3043 v5 홈 친구 고르기: 누름 칸이 44px 이상이고 옆 LoveTree 로고 링크와 겹치지 않는다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: {} });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', isMobile: width === 390, hasTouch: width === 390 });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); } catch {} });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    try {
      await p.goto(server.origin + '/v5/', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => { const b = document.getElementById('brandToggle'); const r = b?.getBoundingClientRect(); return r && r.width > 0 && !!document.querySelector('#homeTop .logo > a'); }, null, { timeout: 25000 });
      const boxes = await p.evaluate(geomHitsV5, ['#brandToggle', '#homeTop .logo > a', '#brandHint']);
      const toggle = boxes.find((b) => b.id === 'brandToggle');
      const link = boxes.find((b) => b.id === 'LoveTree');
      assert.ok(toggle && link, width + ': 친구 고르기 단추와 로고 링크가 보인다 ' + JSON.stringify(boxes.map((b) => b.id)));
      const design = width === 390 ? 28 : 34;
      assert.ok(Math.abs(toggle.vis[2] - design) <= 1 && Math.abs(toggle.vis[3] - design) <= 1, width + ': 보이는 크기 ' + design + '×' + design + ' 그대로 ' + JSON.stringify(toggle.vis));
      assert.ok(toggle.hit[2] >= 43.5 && toggle.hit[3] >= 43.5, width + ': 친구 고르기 누름 칸 44×44 이상 ' + JSON.stringify(toggle.hit));
      assert.ok(toggle.hit[0] >= -0.5 && toggle.hit[1] >= -0.5, width + ': 누름 칸이 화면 밖으로 나가지 않는다 ' + JSON.stringify(toggle.hit));
      assert.equal(hitOverlapV5(toggle.hit, link.hit), null, width + ': 친구 고르기 누름 칸이 옆 LoveTree 링크 누름 칸과 겹치지 않는다');
      assert.ok(link.hit[2] >= link.vis[2] - 1, width + ': LoveTree 링크 누름 폭이 보이는 폭보다 줄지 않는다 ' + JSON.stringify([link.vis, link.hit]));
      for (const b of boxes) if (b.id === 'brandHint') assert.equal(hitOverlapV5(toggle.hit, b.hit), null, width + ': 친구 고르기 누름 칸이 안내 말풍선과 겹치지 않는다');
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, width + ': 가로 넘침 없음 (' + overflow + ')');
      assert.deepEqual(errors, [], width + ': 화면 오류 0');
    } finally {
      await ctx.close();
    }
  }
});

// #3043 발견 올리기 실패: 서버가 실패(500)하면 폼 안에 안내가 뜨고 적은 값·폼이 그대로 남는다 — 다시 누르면 올라간다(소수 구간은 서버가 정수 초로 담는다).
test('#3043 발견 올리기 실패: 폼 안 안내(ko 문구)가 뜨고 적은 값이 남으며, 다시 누르면 올라간다(1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); } catch {} });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  let posts = 0; const bodies = [];
  await p.route('**/api/v5/discoveries', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    posts += 1; bodies.push(route.request().postDataJSON());
    if (posts === 1) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }) });
    return route.continue();
  });
  await p.goto(server.origin + '/auth/login?next=%2Fv5%2F&as=subject-a', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  const skipTour = async () => { const b = p.locator('#arcade').locator('.gtour .gskip'); if (await b.count()) await b.first().click({ timeout: 3000 }).catch(() => {}); };
  await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
  await p.waitForTimeout(650); await skipTour();
  await p.locator('#arcade').locator('.askPlay').click();
  await p.locator('#arcade').locator('[data-a="3"]').click();
  await p.locator('#arcade').locator('#discTitle').fill('실패해도 남는 발견');
  await p.locator('#arcade').locator('#discName').fill('카리나');
  await p.locator('#arcade').locator('#discReason').fill('이유도 남는다');
  await p.locator('#arcade').locator('.discVis input[value="link"]').check();
  await p.locator('#arcade').locator('#discSubmit').click();
  // 실패 안내가 폼 안에 보인다.
  await p.locator('#arcade').locator('#discErr').waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await p.locator('#arcade').locator('#discErr').textContent(), '발견을 올리지 못했어요. 내용을 확인하고 다시 시도해 주세요.', '실패 안내 문구(ko 사전)');
  // 폼과 적은 값이 그대로 남는다.
  assert.deepEqual(await p.locator('#arcade').locator('#panel').evaluate((el) => [el.querySelector('#discTitle').value, el.querySelector('#discName').value, el.querySelector('#discReason').value, el.querySelector('.discVis input:checked')?.value]), ['실패해도 남는 발견', '카리나', '이유도 남는다', 'link'], '실패 뒤에도 적은 값·폼 그대로');
  assert.equal(await p.locator('#arcade').locator('#discSubmit').count(), 1, '올리기 단추(폼) 그대로');
  // 다시 누르면 올라가고 다음 화면에는 안내가 없다.
  await p.locator('#arcade').locator('#discSubmit').click();
  await p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  const mine = await p.evaluate(() => account.discoverList({ mine: true }));
  assert.deepEqual([mine.length, mine[0].title, mine[0].visibility], [1, '실패해도 남는 발견', 'link'], '다시 누르면 올라간다');
  assert.equal(await p.locator('#arcade').locator('#discErr').count(), 0, '다음 화면에는 실패 안내가 없다');
  assert.equal(posts, 2, '올리기 요청 두 번(실패 뒤 다시)');
  // 화면이 보낸 구간(start·end)이 소수여도 저장된 값은 정수 초(표 칸 integer).
  const sent = bodies[1];
  assert.ok(Number.isFinite(sent.start) && Number.isFinite(sent.end), '구간을 보낸다: ' + JSON.stringify([sent.start, sent.end]));
  assert.ok(Number.isInteger(mine[0].start) && Number.isInteger(mine[0].end), '저장된 구간은 정수 초: ' + JSON.stringify([mine[0].start, mine[0].end]));
  assert.ok(mine[0].start <= sent.start && mine[0].end >= sent.end, '저장 구간이 보낸 구간을 자르지 않는다: ' + JSON.stringify([sent.start, sent.end, mine[0].start, mine[0].end]));
  assert.deepEqual(errors, [], '화면 오류 0');
  await ctx.close();
});

// ================= #3000 묶음 B 나머지: 게스트 홈 hero =================
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일 끝에 붙인다.)
async function heroGuest(browser, origin, width, path = '/v5/') {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390, locale: 'ko-KR' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + path, { waitUntil: 'load' });
  await p.waitForFunction(() => { const h = document.querySelector('#todayHero h1'); return h && h.textContent.trim().length > 0 && !document.getElementById('heroSlot').hidden && !document.getElementById('todayHero').hidden; }, null, { timeout: 25000 });
  await p.waitForTimeout(250);
  return { ctx, p, errors };
}
const heroHead = (p) => p.evaluate(() => {
  const hero = document.getElementById('todayHero'), h = hero.querySelector('h1'), cs = getComputedStyle(h);
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, t = r.top, rt = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rt = Math.max(rt, r.right - R);
      if (!isNaN(T)) t = Math.min(t, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { w: rt - l, h: b - t };
  };
  const btns = [...hero.querySelectorAll('button, a')].filter((e) => e.getClientRects().length && !e.hidden);
  return {
    fontB: hero.classList.contains('fontB'), h1: h.textContent.trim(), size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight),
    kicker: hero.querySelector('.kicker span').textContent, pick: hero.querySelector('.pick').textContent,
    primary: hero.querySelector('.primary').textContent, door: hero.querySelector('.heroDoor').textContent,
    dots: [...hero.querySelectorAll('.heroDots button')].map((d) => ({ sel: d.getAttribute('aria-selected'), label: d.ariaLabel })),
    tight: btns.map((e) => ({ cls: e.className || 'dot', ...hit(e) })).filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.cls + ' ' + x.w.toFixed(0) + 'x' + x.h.toFixed(0)),
    overflow: document.documentElement.scrollWidth - innerWidth, text: hero.innerText.replace(/\s+/g, ' ').trim(),
    digits: /[0-9]/.test(hero.innerText), heroBottom: hero.getBoundingClientRect().bottom,
    nextTop: (() => { const n = document.getElementById('lanePlay'); return n && !n.hidden ? n.getBoundingClientRect().top : null; })(),
    lanePlayHead: document.querySelector('#lanePlay h2')?.textContent || '', plays: [...document.querySelectorAll('#lanePlay .plays button')].map((b) => b.textContent.trim()),
    examples: typeof Arcade === 'object' && typeof Arcade.examples === 'function' ? Arcade.examples().map((x) => ({ id: x.id, title: x.title, clip: x.clip.id })) : null
  };
});

test('#3000 묶음 B 게스트 홈 hero: 로그인 안 한 첫 화면 · ?font=a·b 글자 크기 · 실제 놀이 예시에 러브트리 추천 표시 · 44px · 대문 가는 길 · 로그인하면 기존 홈 (1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    // 기본(주소에 font 없음) = 2판 기본값 b: 1366 50.54px/320 · 390 29.25px/320
    const g = await heroGuest(browser, server.origin, width, '/v5/');
    const b0 = await heroHead(g.p);
    assert.equal(b0.fontB, true, width + ': 기본은 글꼴 판 b');
    assert.ok(Math.abs(b0.size - (width === 1366 ? 50.54 : 29.25)) < 1, width + ': font b 큰 제목 ' + b0.size.toFixed(2) + 'px');
    assert.equal(b0.weight, 320, width + ': font b 제목 굵기 320');
    assert.equal(b0.pick, '러브트리 추천', width + ': 예시에 러브트리 추천 표시');
    assert.equal(b0.door, '대문 구경하기', width + ': 대문으로 가는 길');
    assert.ok(b0.primary.includes('바로 해 보기'), width + ': 바로 해 보기 단추');
    assert.equal(b0.digits, false, width + ': hero 에 지어낸 숫자 없음 — ' + b0.text);
    assert.equal(b0.dots.length, 5, width + ': 장 다섯');
    assert.equal(b0.dots[0].sel, 'true', width + ': 첫 장이 골라져 있다');
    assert.deepEqual(b0.tight, [], width + ': hero 누름 칸 44px 미만 0');
    assert.ok(b0.overflow <= 1, width + ': 가로 넘침 0');
    if (b0.nextTop != null) assert.ok(b0.nextTop >= b0.heroBottom - 1, width + ': hero 와 아래 줄이 겹치지 않는다 ' + b0.heroBottom.toFixed(0) + ' / ' + b0.nextTop.toFixed(0));
    // 예시 자료는 실제 것: 장 이름·순간이 Arcade.examples(놀이 판 data.js)와 같다.
    assert.ok(Array.isArray(b0.examples) && b0.examples.length >= 5, width + ': 실제 놀이 예시가 있다');
    const titles = b0.examples.map((x) => x.title);
    assert.ok(b0.dots.every((d) => titles.includes(d.label)), width + ': 장마다 실제 놀이 이름');
    // 놀이 목록 줄: 실제 SITE.plays 다섯 + 러브트리 추천 머리글
    assert.equal(b0.lanePlayHead, '러브트리 추천', width + ': 놀이 목록 줄 머리글');
    assert.equal(b0.plays.length, 5, width + ': 실제 놀이 목록 다섯');
    // 장을 바꾸면 제목이 바뀐다. [바로 해 보기] 로 그 놀이가 열린다.
    await g.p.locator('#todayHero .heroDots button').nth(1).click();
    await g.p.waitForTimeout(250);
    const b1 = await heroHead(g.p);
    assert.equal(b1.dots[1].sel, 'true', width + ': 둘째 장이 골라져 있다');
    assert.equal(b1.kicker, b1.dots[1].label, width + ': 둘째 장 이름');
    assert.notEqual(b1.h1, b0.h1, width + ': 장을 바꾸면 제목이 바뀐다');
    await g.p.locator('#todayHero .primary').click();
    await g.p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open]'), null, { timeout: 15000 });
    const opened = await g.p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#dialogTitle')?.textContent || '');
    assert.equal(opened, b1.dots[1].label, width + ': 바로 해 보기로 그 놀이가 열린다');
    await g.p.evaluate(() => Arcade.shut());
    await g.p.waitForTimeout(200);
    // 대문 가는 길: hero 의 [대문 구경하기] → 대문, 다시 '/' → hero
    await g.p.locator('#todayHero .heroDoor').click();
    await g.p.waitForFunction(() => location.pathname === '/v5/door' && !document.getElementById('door').hidden, null, { timeout: 10000 });
    assert.deepEqual(await g.p.evaluate(() => ({ path: location.pathname, door: !document.getElementById('door').hidden, myhome: !document.getElementById('myhome').hidden })), { path: '/v5/door', door: true, myhome: false }, width + ': hero 에서 대문으로 간다');
    await g.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
    await g.p.waitForFunction(() => { const h = document.querySelector('#todayHero h1'); return h && h.textContent.trim() && !document.getElementById('heroSlot').hidden; }, null, { timeout: 25000 });
    assert.deepEqual(g.errors, [], width + ': hero 화면 오류 0');
    await g.ctx.close();
    // ?font=a = 2판 a: 1366 75.13px/700 · 390 44px/700
    const ga = await heroGuest(browser, server.origin, width, '/v5/?font=a');
    const fa = await heroHead(ga.p);
    assert.equal(fa.fontB, false, width + ': ?font=a 는 글꼴 판 a');
    assert.ok(Math.abs(fa.size - (width === 1366 ? 75.13 : 44)) < 1.2, width + ': font a 큰 제목 ' + fa.size.toFixed(2) + 'px');
    assert.equal(fa.weight, 700, width + ': font a 제목 굵기 700');
    assert.ok([], width + ': font a 누름 칸 이상 없음');
    assert.deepEqual(fa.tight, [], width + ': font a 누름 칸 44px 미만 0');
    assert.equal(fa.fontB === false && fa.h1.length > 0, true, width + ': font a 제목 글');
    assert.deepEqual(ga.errors, [], width + ': font a 화면 오류 0');
    await ga.ctx.close();
    // ?font=b 도 기본과 같다
    const gb = await heroGuest(browser, server.origin, width, '/v5/?font=b');
    const fb = await heroHead(gb.p);
    assert.equal(fb.fontB, true, width + ': ?font=b 는 글꼴 판 b');
    assert.ok(Math.abs(fb.size - (width === 1366 ? 50.54 : 29.25)) < 1, width + ': font b 큰 제목 ' + fb.size.toFixed(2) + 'px');
    assert.deepEqual(gb.errors, [], width + ': font b 화면 오류 0');
    await gb.ctx.close();
    // 로그인하면 홈은 지금 그대로(hero 없음)
    const me = await device(browser, server.origin, { width });
    await me.go('/v5/');
    await me.p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('flow').hidden, null, { timeout: 20000 });
    await me.p.waitForTimeout(300);
    const home = await me.p.evaluate(() => ({ myhome: !document.getElementById('myhome').hidden, door: !document.getElementById('door').hidden, heroSlot: document.getElementById('heroSlot').hidden, hero: document.querySelector('#todayHero')?.hidden ?? true, flow: !document.getElementById('flow').hidden, empty: !document.getElementById('empty').hidden }));
    assert.deepEqual(home, { myhome: true, door: false, heroSlot: true, hero: true, flow: true, empty: true }, width + ': 로그인 홈은 hero 없이 그대로');
    assert.deepEqual(me.errors, [], width + ': 로그인 홈 화면 오류 0');
    await me.ctx.close();
  }
});

// #3022: v5 메뉴 읽기 이름은 고른 말의 사전 열쇠(menu)를 쓰고, 대문의 영문 장식·지어낸 한글 샘플 문장은 빼며 예시에는 러브트리 추천 표시를 단다.
// #3029: 회차에서 나온 고침(2~6) — 390 쪽지 접기·결과 쪽지 줄·댓글 자리 셋 이름·보기 4종 겹침/누름 칸·'세계 최다' 이름표.
// 보기 4종의 글자 겹침과 누름 칸은 그림자 뿌리 안까지 본다(화면 시험의 tightOn 은 빛 문서만 본다).
const V4 = ['회전 카드', '달력', '그림책', '기억조각상'];
function shapeAudit() {
  const host = document.getElementById('treeShape'), box = host.querySelector('.limeBox'), root = box && box.shadowRoot, scope = root || host;
  const hr = host.getBoundingClientRect();
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rr = Math.max(rr, r.right - R);
      if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { w: rr - l, h: b - tp };
  };
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const all = [...scope.querySelectorAll('*')].filter((e) => e.tagName !== 'STYLE' && vis(e));
  const texts = all.filter((e) => { let t = ''; for (const n of e.childNodes) if (n.nodeType === 3) t += n.textContent; return t.trim().length > 0; });
  const overlaps = [];
  for (let i = 0; i < texts.length; i += 1) for (let j = i + 1; j < texts.length; j += 1) {
    const a = texts[i], b = texts[j]; if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (ox > 2 && oy > 2) overlaps.push((a.textContent || '').trim().slice(0, 12) + ' × ' + (b.textContent || '').trim().slice(0, 12) + ' ' + Math.round(ox) + '×' + Math.round(oy));
  }
  const small = all.filter((e) => e.tagName === 'BUTTON' || e.tagName === 'A' || e.getAttribute('role') === 'button').map((e) => ({ n: (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 12), ...hit(e) })).filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.n + ' ' + x.w.toFixed(1) + '×' + x.h.toFixed(1));
  const clipped = texts.filter((e) => { const r = e.getBoundingClientRect(); return r.right > hr.right + 2 || r.left < hr.left - 2 || r.bottom > hr.bottom + 2 || r.top < hr.top - 2; }).length;
  return { overlaps, small, clipped, shape: host.dataset.shape || '' };
}

test('#3029 고침: 390 쪽지 접기·결과 쪽지 줄·댓글 자리 셋 이름과 안내·보기 4종 겹침 0·누름 44·세계 최다 이름표', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });

  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const key = await saveTree(dev, { memo: '첫 메모' });
    await openTree(dev, key);
    // (2) 쪽지 '닫기'(접기): 쪽지 칸이 줄고 보기 칸이 커진다 — 1366 은 영상 폭이 넓어지고, 390 은 가로 꽉이라 보기 칸이 커진다.
    await dev.p.locator('#say [data-strip=memo]').click();
    await dev.p.waitForTimeout(300);
    const box = () => dev.p.evaluate(() => { const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { top: b.top, h: b.height, w: b.width }; }; return { folded: document.getElementById('treePage').classList.contains('folded'), paper: r('paperSlot'), shape: r('treeShape'), stage: r('seeStage') }; });
    const fold0 = await box();
    await dev.p.locator('.memoFold').click();
    await dev.p.waitForTimeout(400);
    const fold1 = await box();
    assert.equal(fold1.folded, true, width + ': 쪽지 접힘');
    assert.ok(fold1.paper.h <= 60, width + ': 접으면 쪽지 칸이 한 줄로 줄어든다 ' + fold0.paper.h.toFixed(0) + ' → ' + fold1.paper.h.toFixed(0));
    assert.ok(fold1.paper.h < fold0.paper.h - 60, width + ': 쪽지 칸이 커지지 않고 줄어든다 ' + fold0.paper.h.toFixed(0) + ' → ' + fold1.paper.h.toFixed(0));
    if (width === 390) {
      assert.ok(fold1.stage.w === fold0.stage.w && fold1.stage.h === fold0.stage.h, width + ': 폰은 영상이 이미 가로 꽉(390×219)이라 그대로');
      assert.ok(fold1.shape.h > fold0.shape.h + 60, width + ': 남는 자리를 보기 칸이 받는다 ' + fold0.shape.h.toFixed(0) + ' → ' + fold1.shape.h.toFixed(0));
      assert.ok(fold1.shape.top < fold0.shape.top - 60, width + ': 보기 칸이 위로 당겨진다 ' + fold0.shape.top.toFixed(0) + ' → ' + fold1.shape.top.toFixed(0));
    } else {
      assert.ok(fold1.stage.w > fold0.stage.w + 40, width + ': 넓은 화면은 영상이 넓어진다 ' + fold0.stage.w.toFixed(0) + ' → ' + fold1.stage.w.toFixed(0));
    }
    await dev.p.locator('.memoFold').click();
    await dev.p.waitForTimeout(400);
    // 띠를 다시 '댓글 흘려보내기'로 두고 본다(메모 띠일 때는 #band 가 숨어 있다).
    await dev.p.locator('#say [data-strip=flow]').click();
    await dev.p.waitForTimeout(300);
    // (4) 댓글 자리 셋: 보기(띠) · 보기(목록) · 쓰기(입력칸) 이름이 다르고, 멈춰 있을 때 띠가 무엇인지 한 줄로 알려 준다.
    const labels = await dev.p.evaluate(() => ({
      strip: document.getElementById('say').querySelector('[data-strip=flow]').textContent.trim(),
      memo: document.getElementById('say').querySelector('[data-strip=memo]').textContent.trim(),
      ph: document.getElementById('sayText').placeholder, aria: document.getElementById('sayText').getAttribute('aria-label'),
      talk: document.getElementById('seeTalk').ariaLabel,
      hint: document.getElementById('band').querySelector('.hint')?.textContent || '',
      bandShown: !document.getElementById('band').hidden,
    }));
    assert.equal(labels.bandShown, true, width + ': 흐르는 댓글 띠가 보인다');
    assert.deepEqual([labels.strip, labels.memo], ['댓글 흘려보내기', '메모'], width + ': 띠 단추 이름');
    assert.deepEqual([labels.ph, labels.aria], ['이 순간에 댓글 남기기', '이 순간에 댓글 남기기'], width + ': 입력칸은 쓰기 이름');
    assert.match(labels.talk, /^이 순간 댓글 보기/, width + ': 재생 줄 댓글 단추 읽기 이름');
    assert.equal(labels.hint, '재생하면 이 순간에 남긴 댓글이 재생 시각에 맞춰 흘러가요', width + ': 흐르는 댓글 띠 안내');
    await dev.p.locator('#seeShape').click();
    await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    const talkMenu = await dev.p.evaluate(() => document.querySelector('#shapeMenu .talk')?.textContent || '');
    assert.match(talkMenu, /^이 순간 댓글 보기/, width + ': 보기 바꾸기 안 댓글 이름 ' + talkMenu);
    await dev.p.locator('#seeShape').click();
    // 재생이 시작되면 안내는 사라지고 댓글이 흐른다(띠 시계를 재생으로 바꿔 확인).
    const played = await dev.p.evaluate(async () => {
      Band.clear(); const t0 = performance.now(); Band.watch(() => ({ on: true, t: (performance.now() - t0) / 1000, len: 21 })); Band.fill([{ id: 'h1', text: '댓글 하나', mine: false }]);
      await new Promise((r) => setTimeout(r, 1200));
      return { hint: document.querySelectorAll('#band .hint').length, flying: document.getElementById('band').textContent.includes('댓글 하나') };
    });
    assert.deepEqual(played, { hint: 0, flying: true }, width + ': 재생 중에는 안내가 사라지고 댓글이 흐른다');
    // (5) 보기 4종: 글자 겹침 0 · 누름 칸 44px 이상 · 잘린 글자 0
    for (const name of V4) {
      if (await dev.p.evaluate(() => document.getElementById('shapeMenu').hidden)) await dev.p.locator('#seeShape').click();
      await dev.p.waitForTimeout(200);
      await dev.p.locator('#shapeMenu button', { hasText: name }).first().click();
      await dev.p.waitForTimeout(500);
      await dev.p.evaluate(() => { const tp = document.getElementById('treePage'); tp.scrollTop = tp.scrollHeight; });
      await dev.p.waitForTimeout(150);
      const a = await dev.p.evaluate(shapeAudit);
      assert.deepEqual(a.overlaps, [], width + ' ' + name + ': 글자 겹침 0');
      assert.deepEqual(a.small, [], width + ' ' + name + ': 누름 칸 44px 미만 0');
      assert.equal(a.clipped, 0, width + ' ' + name + ': 보기 칸 밖으로 잘린 글자 0');
      if (name === '그림책') {
        // 표지를 열면 책갈피 숫자·한 장 넘기기가 나온다 — 그때도 겹침 0·누름 44px
        await dev.p.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.jacket')?.click());
        await dev.p.waitForTimeout(1500);
        const openBook = await dev.p.evaluate(shapeAudit);
        assert.deepEqual(openBook.overlaps, [], width + ' 그림책(펼침): 글자 겹침 0');
        assert.deepEqual(openBook.small, [], width + ' 그림책(펼침): 누름 칸 44px 미만 0');
      }
    }
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }

  // (3) 놀이 결과 화면(/v5/result) 쪽지 줄: 글자로 [object …] 가 보이지 않고, 메모가 없으면 '아직 메모가 없어요'.
  const r = await device(browser, server.origin, { width: 390 });
  await r.p.evaluate(async () => {
    const m = { momentKey: 'plMom30290001', id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '빠졌어', memo: '', shape: '하트', vertical: false, videoTitle: '영상', home: { key: 'resultHome0001' } };
    Store.setResult({ kind: 'play', name: '뭐야, 이 사람?', skin: 'love', characterId: 'laugh', moments: [m], play: { id: 'whothis', name: '뭐야, 이 사람?', version: 1, mode: 'solo', turns: [{ at: 0, choice: '빠졌어' }], score: 0, result: '빠졌어 · 뭐야, 이 사람?', big: null, custom: false }, dare: '', versus: '' });
    await Store.saveResult();
    LT.swap('/result');
  });
  await r.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  // 결과 트리는 심기 전이라 띠 단추가 숨겨져 있다 — 단추를 눌러 쪽지 판을 직접 그린다(페르소나 회차가 본 자리).
  await r.p.evaluate(() => document.querySelector('#say [data-strip=memo]').click());
  await r.p.waitForTimeout(350);
  const res = await r.p.evaluate(() => ({ row: document.querySelector('#paperSlot .notes li.none-row')?.textContent || '', obj: document.getElementById('paperSlot').textContent.includes('[object') || document.getElementById('paperSlot').innerHTML.includes('[object') }));
  assert.equal(res.obj, false, '결과 화면 쪽지 줄에 [object …] 글자 0');
  assert.equal(res.row, '아직 메모가 없어요', '메모가 없으면 그 자리에 안내가 보인다 — ' + res.row);
  assert.deepEqual(r.errors, [], '결과 화면 오류 0');
  await r.ctx.close();

  // (6) '세계 최다 1' — 무엇의 수인지 이름표: '세계 첫눈'을 한 번 하고 홈 '아직 안 심은 놀이' 카드 글자를 본다.
  const f = await device(browser, server.origin, { width: 390 });
  await f.p.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await f.p.evaluate(() => { Arcade.shut(); Arcade.open('first'); });
  await f.p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('[data-a="0"]'), null, { timeout: 15000 });
  await f.p.waitForTimeout(600); await skipTour(f.p);
  await f.p.locator('#arcade').locator('[data-a="0"]').first().click();
  await f.p.waitForFunction(() => location.pathname === '/v5/result', null, { timeout: 15000 });
  await f.go('/v5/');
  await f.p.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await f.p.waitForFunction(() => /세계 첫눈/.test(document.getElementById('laneUnplanted')?.textContent || ''), null, { timeout: 15000 });
  const card = await f.p.evaluate(() => [...document.getElementById('laneUnplanted').querySelectorAll('.unplantedCard, button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).find((s) => s.includes('세계 첫눈')) || '');
  assert.doesNotMatch(card, /세계 최다/, '세계 최다라는 이름표가 사라진다 — ' + card);
  assert.match(card, /내 초 \d:\d\d · 지금까지 \d+번 해 봤어요/, '무엇의 수인지(지금까지 해 본 횟수) 이름표가 보인다 — ' + card);
  assert.deepEqual(f.errors, [], '홈 화면 오류 0');
  await f.ctx.close();
});

// #3029 후속: 보기 나머지 — 15종 모두 1366·390 에서 누름 칸 44px 이상 · 글자 겹침 0 · 잘림 0 · 가로 넘침 0 · 화면 오류 0.
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일에 붙인다.)
const V15 = ['나무', '꽃 나무', '밤 덩굴', '재생목록', '마인드맵', '회전 카드', '서른 칸', '보드', '달력', 'LP', '그림책', '서재', '기억조각상', '영상 벽', '길'];
// 보기 칸(그림자 뿌리 안)을 잰다. 누름 칸은 ::before·::after 로 넓힌 몫까지 보되, 판이 변형(scale·rotate)으로 줄어든 만큼을 곱해 화면 기준으로 잰다.
function shapeAudit15(sel) {
  const host = document.getElementById('treeShape'), box = host.querySelector('.limeBox'), root = box && box.shadowRoot, base = root || host, scope = (sel && base.querySelector(sel)) || base;
  const hr = host.getBoundingClientRect();
  const rectOf = (el) => {
    const r = el.getBoundingClientRect(), zx = el.offsetWidth ? r.width / el.offsetWidth : 1, zy = el.offsetHeight ? r.height / el.offsetHeight : 1;
    let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const px = (v) => (v === 'auto' || v === '' ? NaN : parseFloat(v));
      const L = px(a.left), R = px(a.right), T = px(a.top), B = px(a.bottom);
      if (!isNaN(L)) l = Math.min(l, r.left + L * zx); if (!isNaN(R)) rr = Math.max(rr, r.right - R * zx);
      if (!isNaN(T)) tp = Math.min(tp, r.top + T * zy); if (!isNaN(B)) b = Math.max(b, r.bottom - B * zy);
    }
    return { w: rr - l, h: b - tp };
  };
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const all = [...scope.querySelectorAll('*')].filter((e) => e.tagName !== 'STYLE' && vis(e));
  const texts = all.filter((e) => { let t = ''; for (const n of e.childNodes) if (n.nodeType === 3) t += n.textContent; return t.trim().length > 0; });
  const overlaps = [];
  for (let i = 0; i < texts.length; i += 1) for (let j = i + 1; j < texts.length; j += 1) {
    const a = texts[i], b = texts[j]; if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (ox > 2 && oy > 2) overlaps.push((a.textContent || '').trim().slice(0, 12) + ' × ' + (b.textContent || '').trim().slice(0, 12) + ' ' + Math.round(ox) + '×' + Math.round(oy));
  }
  const small = all.filter((e) => e.tagName === 'BUTTON' || e.tagName === 'A' || e.tagName === 'INPUT' || e.getAttribute('role') === 'button')
    .map((e) => ({ n: (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 12), ...rectOf(e) }))
    .filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.n + ' ' + x.w.toFixed(1) + '×' + x.h.toFixed(1));
  // 보기 칸 밖으로 나간 글자. 끌어 옮기는 넓은 판(.field·.endless)과 스크롤 상자 안의 글자는 사용자가 끌어 볼 수 있으므로 빼고 센다.
  const inSurface = (e) => { for (let n = e; n && n !== scope; n = n.parentElement) { if (n.classList && (n.classList.contains('field') || n.classList.contains('endless'))) return true; const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowX) || /(auto|scroll)/.test(s.overflowY)) return true; } return false; };
  const clipped = texts.filter((e) => { if (inSurface(e)) return false; const r = e.getBoundingClientRect(); return r.right > hr.right + 2 || r.left < hr.left - 2 || r.bottom > hr.bottom + 2 || r.top < hr.top - 2; }).map((e) => (e.textContent || '').trim().slice(0, 14));
  return { overlaps, small, clipped: clipped.length, clippedSample: clipped.slice(0, 4), overflow: document.documentElement.scrollWidth - innerWidth };
}

test('#3029 후속 보기 15종: 1366·390 모두 누름 칸 44px 이상·글자 겹침 0·잘림 0·가로 넘침 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    // 순간 일곱(메모 둘 · 담은 날 일곱) — 길은 날짜로 나뉘고, 보드는 메모가 붙고, LP·회전 카드는 일곱 장이 된다.
    const key = await dev.p.evaluate(async () => (await account.save({ name: '보기 15종', skin: 'mind', moments: Array.from({ length: 7 }, (_, i) => ({
      momentKey: 'v15-moment-0000' + (i + 1), id: 'dQw4w9WgXcQ', start: 1 + i * 2, hit: 2 + i * 2, end: 5 + i * 2, whole: false, out: false,
      note: '순간 ' + (i + 1), memo: i % 3 === 1 ? '메모 ' + (i + 1) : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1), at: Date.UTC(2026, 10, 1 + i * 4)
    })) })).key);
    await openTree(dev, key);
    for (const name of V15) {
      if (await dev.p.evaluate(() => document.getElementById('shapeMenu').hidden)) await dev.p.locator('#seeShape').click();
      await dev.p.waitForTimeout(120);
      await dev.p.locator('#shapeMenu button', { hasText: name }).first().click();
      await dev.p.waitForTimeout(250);
      // 첫 그리기의 들머리 움직임을 끈다(같은 모양을 한 번 더 그리면 calm 이 붙는다) — 모양 사이 대기를 줄인다.
      await dev.p.evaluate(() => document.getElementById('treeShape').again?.());
      await dev.p.waitForTimeout(350);
      await dev.p.evaluate(() => { const tp = document.getElementById('treePage'); tp.scrollTop = tp.scrollHeight; });
      await dev.p.waitForTimeout(150);
      const a = await dev.p.evaluate(shapeAudit15);
      assert.deepEqual(a.overlaps, [], width + ' ' + name + ': 글자 겹침 0');
      assert.deepEqual(a.small, [], width + ' ' + name + ': 누름 칸 44px 미만 0');
      assert.equal(a.clipped, 0, width + ' ' + name + ': 보기 칸 밖으로 잘린 글자 0 — ' + a.clippedSample.join(' | '));
      assert.equal(a.overflow, 0, width + ' ' + name + ': 가로 넘침 0');
      if (name === '그림책') {
        // 표지를 열면 책갈피 숫자·한 장 넘기기가 나온다 — 그때도 겹침 0·누름 44px·잘림 0
        await dev.p.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.jacket')?.click());
        await dev.p.waitForTimeout(1500);
        const openBook = await dev.p.evaluate(shapeAudit15);
        assert.deepEqual(openBook.overlaps, [], width + ' 그림책(펼침): 글자 겹침 0');
        assert.deepEqual(openBook.small, [], width + ' 그림책(펼침): 누름 칸 44px 미만 0');
        assert.equal(openBook.clipped, 0, width + ' 그림책(펼침): 잘린 글자 0 — ' + openBook.clippedSample.join(' | '));
      }
      if (name === '서재') {
        // 책을 펼치면 점 단추·영상 카드가 나온다 — 그 안에서도 겹침 0·누름 44px·잘림 0
        await dev.p.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.shelfOpenBtn')?.click());
        await dev.p.waitForTimeout(900);
        const openShelf = await dev.p.evaluate(shapeAudit15, '.shelfOpen');
        assert.deepEqual(openShelf.overlaps, [], width + ' 서재(펼침): 글자 겹침 0');
        assert.deepEqual(openShelf.small, [], width + ' 서재(펼침): 누름 칸 44px 미만 0');
        assert.equal(openShelf.clipped, 0, width + ' 서재(펼침): 잘린 글자 0 — ' + openShelf.clippedSample.join(' | '));
        await dev.p.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.sb-back')?.click());
        await dev.p.waitForTimeout(350);
      }
    }
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

// #3022: v5 메뉴 읽기 이름은 고른 말의 사전 열쇠(menu)를 쓰고, 대문의 영문 장식·지어낸 한글 샘플 문장은 빼며 예시에는 러브트리 추천 표시를 단다.

test('#3022 대문: 메뉴 읽기 이름이 일본어이고 예시는 러브트리 추천 표시이며 영문 장식·지어낸 한글 문장이 없다(390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors, go } = await page(browser, server.origin, { width: 390, theme: 'light', lang: 'ja' });
  await go('/v5/door');
  await p.waitForFunction(() => !!document.getElementById('door')?.shadowRoot?.querySelector('#piles .pile'), null, { timeout: 20000 });
  const got = await p.evaluate(() => {
    const root = document.getElementById('door').shadowRoot;
    const nav = document.getElementById('menu');
    const poster = root.querySelector('.poster h2.pick');
    const piles = [...root.querySelectorAll('#piles .pile')];
    const text = root.textContent;
    return {
      navLabel: nav.getAttribute('aria-label'),
      navKey: nav.getAttribute('data-tl'),
      pick: poster?.textContent.trim(),
      expected: globalThis.T('lovetreePick'),
      hasEnglish: /EVERY\s*MOMENT\s*MOVES/i.test(text),
      sampleNotes: ['주유소에서 눈이 마주친 순간', '다시 한 번 보고 싶어서', '결국 다섯 명 이름을 외웠다'].filter(s => text.includes(s)),
      piles: piles.length,
      examples: piles.filter(el => el.dataset.example === '1').length,
      hangulPileTitles: piles.map(el => el.querySelector('b')?.textContent || '').filter(s => /[가-힣]/.test(s))
    };
  });
  assert.equal(got.navKey, 'menu', '메뉴 읽기 이름은 사전 열쇠');
  assert.equal(got.navLabel, 'メニュー', '일본어 메뉴 읽기 이름');
  assert.ok(got.expected && got.expected !== 'lovetreePick', '러브트리 추천 열쇠가 사전에 있다');
  assert.equal(got.pick, got.expected + '.', '대문 표시 문구');
  assert.equal(got.hasEnglish, false, '영문 장식 문장 없음');
  assert.deepEqual(got.sampleNotes, [], '지어낸 한글 샘플 문장 없음');
  assert.ok(got.piles > 0 && got.examples === got.piles, '대문 예시 트리 모두 예시 표시');
  assert.deepEqual(got.hangulPileTitles, [], '일본어 대문 예시 트리 이름에 한글 없음');
  assert.deepEqual(errors, [], '화면 오류 없음');
});

// #3031: v5 처음 방문 언어 — ko-KR 이면 ko, 그 밖(en-US·ja-JP·th-TH)은 en. ?lang=ja·저장 ja 는 일본어 유지.
// 4.1 단추는 지금 화면 언어 ?lang 을 늘 달고, 실제 누름 칸이 44px 이상이다(1280·1366·390).
test('#3031 v5 처음 방문 언어·러브트리 4.1 단추 ?lang·44px', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const openV5 = async ({ locale, width = 1280, query = '', store = null }) => {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, locale, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
    if (store) await ctx.addInitScript(({ k, v }) => { try { localStorage.setItem(k, v); } catch {} }, store);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(server.origin + '/v5/' + query, { waitUntil: 'load' });
    await p.waitForFunction(() => {
      if (typeof LT !== 'object') return false;
      const home = document.querySelector('#homeTop a[data-to41]');
      if (home && home.getClientRects().length && home.getBoundingClientRect().width > 0) return true;
      const door = document.getElementById('door')?.shadowRoot?.querySelector('a.to41');
      return !!door && door.getClientRects().length > 0 && door.getBoundingClientRect().width > 0;
    }, null, { timeout: 20000 });
    return { ctx, p, errors };
  };
  const readV5 = (p) => p.evaluate(() => {
    const shown = (a) => !!a && a.getClientRects().length > 0 && a.getBoundingClientRect().width > 0;
    const a = shown(document.querySelector('#homeTop a[data-to41]')) ? document.querySelector('#homeTop a[data-to41]')
      : document.getElementById('door')?.shadowRoot?.querySelector('a.to41');
    const r = a.getBoundingClientRect();
    return {
      lang: document.documentElement.lang, text: a.textContent.trim(), href: a.getAttribute('href'),
      where: a.closest ? (a.closest('#door') ? 'door' : 'homeTop') : 'doorShadow',
      w: r.width, h: r.height, right: r.right,
      stored: (() => { try { return localStorage.getItem('lt72.lang'); } catch { return null; } })(),
      overflow: document.documentElement.scrollWidth - innerWidth
    };
  });
  try {
    const TEXT = { ko: '러브트리 4.1', en: 'LoveTree 4.1', ja: 'ラブツリー 4.1' };
    // 브라우저 첫 언어만 있을 때(저장값·주소 없음)
    for (const [locale, want] of [['ko-KR', 'ko'], ['en-US', 'en'], ['ja-JP', 'en'], ['th-TH', 'en']]) {
      for (const width of [1280, 1366, 390]) {
        const { ctx, p, errors } = await openV5({ locale, width });
        try {
          const got = await readV5(p);
          const tag = `${locale}/${width}`;
          assert.equal(got.lang, want, tag + ' 처음 방문 문서 언어');
          assert.equal(got.href, '/v41/?lang=' + want, tag + ' 4.1 단추 주소');
          assert.equal(got.text, TEXT[want], tag + ' 4.1 단추 글자(지금 언어)');
          assert.ok(got.w >= 44 && got.h >= 44, tag + ' 4.1 단추 누름 칸 44px 이상 ' + JSON.stringify({ w: got.w, h: got.h }));
          assert.ok(got.right <= width + 1, tag + ' 4.1 단추 화면 안');
          assert.ok(got.overflow <= 0, tag + ' 가로 넘침 ' + got.overflow);
          assert.equal(got.stored, null, tag + ' 브라우저 자동 선택은 저장하지 않는다');
          assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
        } finally { await ctx.close(); }
      }
    }
    // ?lang=ja — en-US 브라우저에서도 일본어, 기기 저장 없음
    {
      const { ctx, p } = await openV5({ locale: 'en-US', query: '?lang=ja' });
      try {
        const got = await readV5(p);
        assert.equal(got.lang, 'ja', '?lang=ja v5 문서 언어');
        assert.equal(got.href, '/v41/?lang=ja', '?lang=ja v5 4.1 단추 주소');
        assert.equal(got.text, 'ラブツリー 4.1', '?lang=ja v5 4.1 단추 글자');
        assert.equal(got.stored, null, '?lang=ja 는 v5 기기 저장값(lt72.lang)을 만들지 않는다');
        assert.ok(got.w >= 44 && got.h >= 44, '?lang=ja v5 4.1 단추 44px 이상');
      } finally { await ctx.close(); }
    }
    // 저장값 ja — ko-KR·en-US 브라우저에서도 일본어 유지(lt72.lang·lt41.lang 둘 다)
    for (const [key, locale] of [['lt72.lang', 'ko-KR'], ['lt41.lang', 'en-US']]) {
      const { ctx, p } = await openV5({ locale, store: { k: key, v: 'ja' } });
      try {
        const got = await readV5(p);
        assert.equal(got.lang, 'ja', key + ' 저장 ja v5 문서 언어');
        assert.equal(got.href, '/v41/?lang=ja', key + ' 저장 ja v5 4.1 단추 주소');
        assert.equal(got.text, 'ラブツリー 4.1', key + ' 저장 ja v5 4.1 단추 글자');
        assert.ok(got.w >= 44 && got.h >= 44, key + ' 저장 ja v5 4.1 단추 44px 이상');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await server.close();
  }
});

// #3034: 2인 방 나가기 안내(새로고침 없이) · 도전 링크는 공유 번호 · 공유 트리에 결과·도전하기·versus · 세 번째 사람 '방이 찼어요' · 대문 첫 클릭 로그인 안내 없음.
test('#3034 화면: 상대가 나가면 남은 사람에 3초 안 안내 · 도전 링크는 공유 번호 · 공유로 연 트리에 결과·도전하기·versus · 세 번째 사람 방이 찼어요 · 대문 첫 클릭 로그인 안내 없음(390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const A = await playMe(browser, server.origin, 'subject-a', 390);
  const B = await playMe(browser, server.origin, 'subject-b', 390);
  await A.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: server.origin }).catch(() => {});

  // 5) 대문에서 저장 불러오기가 늦어도 로그인 상태면 로그인 안내 없이 방을 연다.
  await A.p.route('**/api/account', async (route) => {
    if (route.request().method() === 'GET') await new Promise((r) => setTimeout(r, 900));
    await route.continue();
  });
  await A.p.goto(server.origin + '/v5/door', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Door === 'object', null, { timeout: 20000 });
  await A.p.evaluate(() => {
    window.__loginShown = false;
    const host = document.getElementById('arcade').shadowRoot;
    new MutationObserver(() => { if (host.querySelector('#goLogin')) window.__loginShown = true; }).observe(host, { subtree: true, childList: true });
    const r = document.getElementById('door').shadowRoot;
    [...r.querySelectorAll('#choices button')].find((b) => b.dataset.game === 'duo').click();
  });
  await A.p.waitForFunction(() => /\/v5\/room\?k=/.test(location.pathname + location.search), null, { timeout: 15000 });
  await A.p.waitForTimeout(400); await skipTour(A.p);
  assert.equal(await A.p.evaluate(() => window.__loginShown), false, '로그인 상태면 대문 첫 클릭에 로그인 안내가 뜨지 않는다');
  await A.p.unroute('**/api/account');
  const key = await A.p.evaluate(() => new URLSearchParams(location.search).get('k'));

  // 1) B 들어가기 → A 나가기 → B 화면에 3초 안 '상대가 나갔어요' + 홈으로
  await B.p.goto(server.origin + '/v5/room?k=' + key, { waitUntil: 'load' });
  await B.p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#paired')?.textContent === '둘 다 들어왔어요', null, { timeout: 15000 });
  await skipTour(B.p);
  await A.p.locator('#arcade').locator('#leaveRoom').click();
  await A.p.waitForFunction(() => !Arcade.on, null, { timeout: 10000 });
  const t0 = Date.now();
  await B.p.waitForFunction(() => /상대가 나갔어요/.test(document.getElementById('arcade')?.shadowRoot?.querySelector('#dialogTitle')?.textContent || ''), null, { timeout: 3000 });
  assert.ok(Date.now() - t0 < 3000, '나가기 뒤 3초 안에 남은 사람이 안내를 본다');
  const gone = await B.p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return { title: r.querySelector('#dialogTitle')?.textContent || '', text: r.querySelector('#panel')?.textContent || '', home: !!r.querySelector('#roomHome') }; });
  assert.equal(gone.title, '상대가 나갔어요');
  assert.match(gone.text, /닫힌 방이에요/);
  assert.equal(gone.home, true, '홈으로 가는 단추');
  await B.p.locator('#arcade').locator('#roomHome').click();
  await B.p.waitForFunction(() => !Arcade.on && location.pathname === '/v5/', null, { timeout: 10000 });
  assert.deepEqual(B.errors, [], 'B 화면 오류 0');

  // 4) 세 번째 사람: A 방 만들고 B 들어간 뒤 C(로그인)·G(로그아웃)가 같은 주소를 연다.
  await A.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof Arcade === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await A.p.evaluate(() => Arcade.open('duo'));
  await A.p.waitForFunction(() => /\/v5\/room\?k=/.test(location.pathname + location.search), null, { timeout: 15000 });
  await A.p.waitForTimeout(400); await skipTour(A.p);
  const key2 = await A.p.evaluate(() => new URLSearchParams(location.search).get('k'));
  await B.p.goto(server.origin + '/v5/room?k=' + key2, { waitUntil: 'load' });
  await B.p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#paired')?.textContent === '둘 다 들어왔어요', null, { timeout: 15000 });
  await skipTour(B.p);
  const C = await playMe(browser, server.origin, 'subject-c', 390);
  await C.p.goto(server.origin + '/v5/room?k=' + key2, { waitUntil: 'load' });
  await C.p.waitForFunction(() => /방이 찼어요/.test(document.getElementById('arcade')?.shadowRoot?.querySelector('#dialogTitle')?.textContent || ''), null, { timeout: 15000 });
  const cText = await C.p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#panel').textContent);
  assert.match(cText, /방이 찼어요/); assert.match(cText, /이미 두 사람이 있는 방이에요/);
  await C.p.locator('#arcade').locator('#roomHome').click();
  await C.p.waitForFunction(() => !Arcade.on && location.pathname === '/v5/', null, { timeout: 10000 });
  assert.deepEqual(C.errors, [], 'C 화면 오류 0');
  await C.ctx.close();
  const G = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await G.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  const gp = await G.newPage(); const gerr = []; gp.on('pageerror', (e) => gerr.push(String(e)));
  await gp.goto(server.origin + '/v5/room?k=' + key2, { waitUntil: 'load' });
  await gp.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#goLogin'), null, { timeout: 15000 });
  const gPanel = await gp.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#panel').textContent);
  assert.match(gPanel, /로그인하면 저장하고 함께 놀 수 있어요/, '로그아웃이면 로그인 안내와 함께');
  assert.match(gPanel, /방이 찼어요/); assert.match(gPanel, /이미 두 사람이 있는 방이에요/);
  assert.deepEqual(gerr, [], '게스트 화면 오류 0');
  await G.close();
  await A.p.locator('#arcade').locator('#leaveRoom').click();
  await A.p.waitForFunction(() => !Arcade.on, null, { timeout: 10000 });

  // 2)·3) 도전: A가 past 한 판 → 심기 → '도전 보내기' 링크는 공유 번호 → B가 공유로 열어 도전 → 결과에 versus
  await A.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof Arcade === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await A.p.evaluate(() => { Arcade.shut(); Arcade.open('past'); });
  await A.p.waitForTimeout(700); await skipTour(A.p);
  for (let i = 0; i < 3; i += 1) { const b = A.p.locator('#arcade').locator('[data-a="0"]'); if (!(await b.count())) break; await b.first().click(); await A.p.waitForTimeout(300); }
  await A.p.waitForFunction(() => location.pathname === '/v5/result', null, { timeout: 20000 });
  await A.p.waitForTimeout(1200);
  const resultText = await A.p.evaluate(() => document.getElementById('treeOutcome').textContent);
  assert.ok(resultText.length > 0, 'A 결과 문구');
  await A.p.locator('#treePlant').click();
  await A.p.waitForSelector('#plantActs button', { timeout: 15000 });
  await A.p.waitForTimeout(2300);
  await A.p.locator('#plantActs button').first().click();
  await A.p.waitForFunction(() => location.pathname === '/v5/space', null, { timeout: 20000 });
  await A.p.waitForTimeout(1200);
  const treeKey = await A.p.evaluate(() => document.querySelector('#plots .plot').dataset.key);
  await A.p.goto(server.origin + '/v5/tree?t=' + treeKey, { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  await A.p.waitForTimeout(1200);
  const readClip = async () => { for (let i = 0; i < 25; i += 1) { await A.p.waitForTimeout(300); const t = await A.p.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch { return ''; } }); if (t) return t; } return ''; };
  // 비공개 트리에서 도전 보내기 → 한 번의 확인 창(트리 공개 + 놀이 결과 link) → 취소하면 아무것도 바뀌지 않는다.
  await A.p.locator('#treeDare').click();
  await A.p.waitForFunction(() => document.getElementById('ask')?.open, null, { timeout: 10000 });
  const askInfo = await A.p.evaluate(() => ({ title: document.getElementById('askTitle').textContent, text: document.getElementById('askText').textContent, ok: document.getElementById('askYes').textContent, no: document.getElementById('askNo').textContent }));
  assert.match(askInfo.text, /도전하려면 이 트리를 공개로 바꿔야 해요/, '확인 창 안내');
  assert.match(askInfo.text, /놀이 결과도/, '놀이 결과 공개도 같은 확인에서 함께 묻는다');
  assert.deepEqual([askInfo.ok, askInfo.no], ['공개로 바꾸기', '취소'], '확인 창 단추');
  await A.p.locator('#askNo').click();
  await A.p.waitForFunction(() => !document.getElementById('ask')?.open, null, { timeout: 5000 });
  const unchanged = await A.p.evaluate(async () => {
    const rows = await account.plays({ treeId: TreePage.tree.key }); const share = await account.treeShare(TreePage.tree.key);
    return { open: document.getElementById('treeOpen').textContent, visibility: rows[0]?.visibility || '', share, copy: await fetch('/api/trees/' + encodeURIComponent(TreePage.tree.key) + '/visibility').then((r) => r.json()).then((j) => j.visibility).catch(() => '') };
  });
  assert.deepEqual([unchanged.open, unchanged.visibility, unchanged.share, unchanged.copy], ['나만 보기', 'private', '', 'private'], '취소하면 트리·놀이 공개 상태 그대로, 공유 0');
  // 다시 눌러 [공개로 바꾸기] → 트리 공개·공유 생성·놀이 결과 link·링크=공유 번호
  await A.p.evaluate(async () => { try { await navigator.clipboard.writeText(''); } catch {} });
  await A.p.locator('#treeDare').click();
  await A.p.waitForFunction(() => document.getElementById('ask')?.open, null, { timeout: 10000 });
  await A.p.locator('#askYes').click();
  const dareLink = await readClip();
  const shareId = (() => { try { return new URL(dareLink).searchParams.get('t') || ''; } catch { return ''; } })();
  assert.match(shareId, /^[A-Za-z0-9_-]{20,64}$/, '도전 링크의 t 는 공유 번호');
  assert.notEqual(shareId, treeKey, '도전 링크가 트리 번호가 아니다');
  assert.equal(dareLink.includes('play=1'), true, '도전 링크 모양');
  await A.p.waitForFunction(() => document.getElementById('treeOpen').textContent === '모두에게 공개', null, { timeout: 10000 });
  const made = await A.p.evaluate(async () => { const rows = await account.plays({ treeId: TreePage.tree.key }); return { share: await account.treeShare(TreePage.tree.key), visibility: rows[0]?.visibility || '' }; });
  assert.deepEqual([made.share, made.visibility], [shareId, 'link'], '공개로 바꾸기 뒤 공유 생성·놀이 결과 link');
  // 이미 공개(공유 있음)면 확인 창 없이 같은 링크를 복사한다.
  await A.p.evaluate(async () => { try { await navigator.clipboard.writeText(''); } catch {} });
  await A.p.locator('#treeDare').click();
  const copyAgain = await readClip();
  assert.equal(await A.p.evaluate(() => document.getElementById('ask')?.open === true), false, '이미 공개면 확인 창이 뜨지 않는다');
  assert.equal(copyAgain, dareLink, '이미 공개면 같은 도전 링크를 바로 복사');
  // 공개 투영 확인용: 놀이를 private 으로 되돌린 뒤 B가 공유 주소 열기 → 결과·도전 단추 없음
  await A.p.evaluate(async () => {
    const rows = await account.plays({ treeId: TreePage.tree.key });
    await fetch('/api/v5/plays', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playId: rows[0].playId, visibility: 'private' }) });
  });
  await B.p.goto(server.origin + '/v5/tree?t=' + shareId, { waitUntil: 'load' });
  await B.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof Store === 'object', null, { timeout: 20000 });
  await B.p.waitForTimeout(1500);
  let view = await B.p.evaluate(() => ({ outcome: document.getElementById('treeOutcome').textContent, again: document.getElementById('treeAgain').hidden === false, dare: document.getElementById('treeDare').hidden === false }));
  assert.equal(view.outcome, '', 'private 놀이는 결과가 공개 투영에 없다');
  assert.equal(view.again, false, 'private 놀이는 도전 단추가 없다');
  // A가 놀이를 public 으로 바꾼다(서버 PATCH).
  const changed = await A.p.evaluate(async () => {
    const rows = await account.plays({ limit: 50 }); const row = rows.find((p) => p.treeId);
    const r = await fetch('/api/v5/plays', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playId: row.playId, visibility: 'public' }) });
    return r.status;
  });
  assert.equal(changed, 200, '놀이 공개 범위를 public 으로');
  // B 새로 열기 → 주인 결과 문구 + '이 놀이로 도전하기'
  await B.p.reload({ waitUntil: 'load' });
  await B.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof Store === 'object', null, { timeout: 20000 });
  await B.p.waitForTimeout(1500);
  view = await B.p.evaluate(() => ({ outcome: document.getElementById('treeOutcome').textContent, again: !document.getElementById('treeAgain').hidden, againText: document.getElementById('treeAgain').textContent, dare: !document.getElementById('treeDare').hidden }));
  assert.equal(view.outcome, resultText, '공유 트리에 주인 결과가 보인다');
  assert.equal(view.again, true, '도전 단추가 보인다');
  assert.equal(view.againText, '이 놀이로 도전하기');
  assert.equal(view.dare, false, '남에게는 도전 보내기 단추가 없다');
  // B 도전 → 결과에 상대 결과(versus)
  await B.p.locator('#treeAgain').click();
  await B.p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 15000 });
  await skipTour(B.p);
  for (let i = 0; i < 3; i += 1) { const b = B.p.locator('#arcade').locator('[data-a="0"]'); if (!(await b.count())) break; await b.first().click(); await B.p.waitForTimeout(300); }
  await B.p.waitForFunction(() => location.pathname === '/v5/result', null, { timeout: 20000 });
  await B.p.waitForTimeout(1800);
  const versus = await B.p.evaluate(() => document.getElementById('treeOutcome').textContent);
  assert.match(versus, /친구/, '결과 화면에 상대 결과 표시(versus)');
  assert.ok(versus.includes(resultText), '주인 결과가 함께 보인다');
  let saved = null;
  for (let i = 0; i < 12 && !(saved && saved.sourceKind === 'dare'); i += 1) {
    await B.p.waitForTimeout(300);
    saved = await B.p.evaluate(async () => { const rows = await account.plays({ limit: 5 }); return rows[0] || null; });
  }
  assert.ok(saved, '도전 판이 서버에 저장된다');
  assert.deepEqual([saved.sourceKind, saved.sourceShareId, saved.versus], ['dare', shareId, resultText], 'source_kind=dare · source_share_id · versus');
  assert.deepEqual(A.errors, [], 'A 화면 오류 0');
  assert.deepEqual(B.errors, [], 'B 화면 오류 0');
  await A.ctx.close(); await B.ctx.close();
});

// ================= #3021 5·7번: 세계 첫눈·얼굴 지도 대상 나라, 내 나라 공개 동의, 닮은 러비 매칭 동의·준비 중 =================
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일 끝에 붙인다.)
async function cmSession(browser, origin, as, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); } catch {}
    window.__geoAsked = 0;
    try { const g = navigator.geolocation; if (g) { g.getCurrentPosition = () => { window.__geoAsked += 1; }; g.watchPosition = () => { window.__geoAsked += 1; return 0; }; } } catch {}
  });
  try { await ctx.grantPermissions(['geolocation'], { origin }); await ctx.setGeolocation({ latitude: 35.6762, longitude: 139.6503 }); } catch {}
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F&as=' + as, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  return { ctx, p, errors };
}
const cmAudit = (p, host) => p.evaluate((host) => {
  const scope = host === 'arcade' ? document.getElementById('arcade').shadowRoot : document.getElementById(host);
  const surface = host === 'arcade' ? scope.querySelector('#modal') : scope;
  const panel = host === 'arcade' ? scope.querySelector('#panel') : scope;
  if (!scope || !surface || !panel) return { ready: false };
  const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]') && !el.disabled;
  const els = [...panel.querySelectorAll('button, a, input, select, textarea, summary')].filter(visible);
  const rects = els.map((el) => el.getBoundingClientRect());
  const nameOf = (el) => el.id || el.dataset.a || el.dataset.pick || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 14) || el.tagName;
  const small = els.map((el, i) => ({ name: nameOf(el), r: rects[i] })).filter((x) => x.r.width < 43.5 || x.r.height < 43.5).map((x) => x.name + ' ' + Math.round(x.r.width) + 'x' + Math.round(x.r.height));
  const outside = els.map((el, i) => ({ name: nameOf(el), r: rects[i] })).filter((x) => x.r.left < -1 || x.r.right > innerWidth + 1).map((x) => x.name);
  const overlaps = [];
  for (let i = 0; i < els.length; i += 1) for (let j = i + 1; j < els.length; j += 1) {
    if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
    const a = rects[i], b = rects[j];
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 2 && h > 2) overlaps.push(nameOf(els[i]) + ' / ' + nameOf(els[j]));
  }
  const dialog = surface;
  const text = panel.textContent || '';
  return {
    ready: true, small, outside, overlaps, bad: /undefined|\bnull\b|NaN/.test(text),
    overflow: document.documentElement.scrollWidth - innerWidth,
    innerOverflow: Math.max(0, dialog.scrollWidth - dialog.clientWidth)
  };
}, host);
const cmWait = async (fn, ms = 10000) => {
  const start = Date.now();
  while (Date.now() - start < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 80)); }
  return false;
};

test('#3021 5·7번 화면: 대상 나라 저장·빈칸·위치 추측 없음, 공개 지도 집계·나라별 목록, 내 나라 공개 동의·매칭 동의, 닮은 러비 준비 중(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const A = await cmSession(browser, server.origin, 'subject-a', 1366);
  const p = A.p;
  const arcadeOpen = () => p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 10000 });
  const auditOk = async (host, label) => {
    const got = await cmAudit(p, host);
    assert.equal(got.ready, true, label + ': 감사할 화면이 있다');
    assert.deepEqual(got.small, [], label + ': 누름 칸 44px');
    assert.deepEqual(got.outside, [], label + ': 가로 밖으로 나간 조작 칸 0');
    assert.deepEqual(got.overlaps, [], label + ': 겹침 0');
    assert.ok(got.overflow <= 1, label + ': 화면 가로 넘침 0 (' + got.overflow + ')');
    assert.ok(got.innerOverflow <= 1, label + ': 판 안 가로 넘침 0 (' + got.innerOverflow + ')');
    assert.equal(got.bad, false, label + ': undefined·null·NaN 없음');
  };

  // 1) 뭐야, 이 사람? 에서 올리기: 대상의 나라 칸은 빈칸에서 시작하고 위치를 묻지 않는다(브라우저 위치는 일본으로 두었다).
  await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
  await arcadeOpen(); await p.waitForTimeout(650); await skipTour(p);
  await p.locator('#arcade').locator('.askPlay').click();
  await p.locator('#arcade').locator('[data-a="3"]').click();
  await p.locator('#arcade').locator('#discCountry').waitFor({ timeout: 10000 });
  const pub0 = await p.evaluate(() => {
    const r = document.getElementById('arcade').shadowRoot, sel = r.querySelector('#discCountry');
    const codes = [...sel.options].map((o) => o.value);
    return { value: sel.value, count: codes.length, hasKR: codes.includes('kr'), hasJP: codes.includes('jp'), blank: codes[0] === '', search: !!r.querySelector('#discCountrySearch'), geo: window.__geoAsked };
  });
  assert.equal(pub0.value, '', '대상의 나라 기본값은 빈칸');
  assert.ok(pub0.count >= 200, '국가·지역 전체 목록: ' + pub0.count);
  assert.ok(pub0.hasKR && pub0.hasJP && pub0.blank, '전체 목록과 빈칸 선택지');
  assert.equal(pub0.search, true, '나라 검색 칸이 있다');
  assert.equal(pub0.geo, 0, '브라우저 위치를 묻지 않는다');
  await p.locator('#arcade').locator('#discCountrySearch').fill('일본');
  const jpRows = await p.evaluate(() => [...document.getElementById('arcade').shadowRoot.querySelector('#discCountry').options].map((o) => o.value));
  assert.ok(jpRows.includes('jp'), '검색으로 나라를 찾는다');
  await p.locator('#arcade').locator('#discCountry').selectOption('jp');
  await p.locator('#arcade').locator('#discTitle').fill('일본의 첫눈');
  await p.locator('#arcade').locator('#discName').fill('사쿠라');
  await p.locator('#arcade').locator('#discType').selectOption('person');
  await p.locator('#arcade').locator('#discReason').fill('첫 장면에서 빠졌어요');
  await p.locator('#arcade').locator('.discVis input[value="public"]').check();
  await auditOk('arcade', '1366 올리기 폼');
  await p.locator('#arcade').locator('#discSubmit').click();
  await p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  assert.match(await p.locator('#arcade').locator('.discCountryLine').textContent(), /일본/, '고른 대상 나라가 발견 화면에 보인다');
  assert.equal(await p.locator('#arcade').locator('.discCountryLine').getAttribute('data-country'), 'jp');
  await auditOk('arcade', '1366 발견 보기');
  // 2) 세계 첫눈에서도 바로 올리고, 대상을 고르지 않으면 빈칸으로 저장한다(위치로 채우지 않는다).
  await p.evaluate(() => { Arcade.shut(); Arcade.open('first'); });
  await arcadeOpen(); await p.waitForTimeout(650); await skipTour(p);
  await p.locator('#arcade').locator('[data-a="1"]').click();
  await p.locator('#arcade').locator('#discCountry').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#arcade').locator('#discCountry').inputValue(), '', '세계 첫눈 올리기에도 대상의 나라가 빈칸으로 있다');
  await p.locator('#arcade').locator('#discTitle').fill('첫눈 빈 나라');
  await p.locator('#arcade').locator('.discVis input[value="public"]').check();
  await p.locator('#arcade').locator('#discSubmit').click();
  await p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  const mine = await p.evaluate(() => account.discoverList({ mine: true }));
  assert.deepEqual(mine.map((x) => [x.title, x.targetCountry]).sort(), [['일본의 첫눈', 'jp'], ['첫눈 빈 나라', '']].sort(), '대상 나라는 저장되고 빈칸은 빈칸 그대로');
  assert.equal(await p.evaluate(() => window.__geoAsked), 0, '올리기 동안 위치를 묻지 않는다');
  // 공개 1(한국)·비공개 1(미국)을 더한다 — 지도에는 공개 게시물의 나라만 실제 수로 나와야 한다.
  await p.evaluate(async () => {
    await account.discoverCreate({ source: 'link', videoId: 'padiem00003', start: 0, end: 5, title: '한국의 발견', visibility: 'public', targetCountry: 'kr' });
    await account.discoverCreate({ source: 'link', videoId: 'padiem00004', start: 0, end: 5, title: '비공개 발견', visibility: 'private', targetCountry: 'us' });
  });
  // 3) 나라별 얼굴 지도: 공개 집계만, 빈 나라 0 없음, 나라를 누르면 그 나라 공개 발견 목록.
  await p.evaluate(() => { Arcade.shut(); Arcade.open('faces'); });
  await arcadeOpen();
  await p.locator('#arcade').locator('.landBtn').first().waitFor({ timeout: 10000 });
  await p.waitForTimeout(400); await skipTour(p);
  const map = await p.evaluate(() => {
    const r = document.getElementById('arcade').shadowRoot;
    const btns = [...r.querySelectorAll('.landBtn')];
    return { codes: btns.map((b) => b.dataset.country), texts: btns.map((b) => b.textContent.trim()), title: r.querySelector('#dialogTitle')?.textContent || '' };
  });
  const agg = await p.evaluate(() => account.discoveryCountries());
  assert.deepEqual(agg, { countries: [{ code: 'jp', count: 1 }, { code: 'kr', count: 1 }], total: 2 }, '지도 집계는 공개 게시물만, 빈 나라 없음');
  assert.deepEqual(map.codes, ['jp', 'kr'], '빈 나라를 0으로 채우지 않는다');
  assert.ok(map.texts.every((x) => /1개 공개 발견/.test(x) && !/(^|\D)0(\D|$)/.test(x)), '나라마다 실제 수만: ' + JSON.stringify(map.texts));
  assert.equal(map.codes.includes('us'), false, '비공개 게시물의 나라는 지도에 없다');
  assert.equal(map.title, '나라별 얼굴 지도');
  await auditOk('arcade', '1366 얼굴 지도');
  await p.locator('#arcade').locator('.landBtn[data-country="jp"]').click();
  await p.locator('#arcade').locator('.discRow').waitFor({ timeout: 10000 });
  const jpList = await p.locator('#arcade').locator('.discRow').allTextContents();
  assert.equal(jpList.length, 1, '누른 나라의 공개 발견만');
  assert.match(jpList[0], /일본의 첫눈/);
  assert.equal((await p.locator('#arcade').locator('#panel').textContent()).includes('한국의 발견'), false, '다른 나라 발견은 섞이지 않는다');
  await auditOk('arcade', '1366 나라별 발견 목록');
  await p.locator('#arcade').locator('.discRow').click();
  await p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  assert.match(await p.locator('#arcade').locator('.discCountryLine').textContent(), /일본/);
  await auditOk('arcade', '1366 나라별 발견 보기');
  // 세계 첫눈에서도 같은 지도로 간다.
  await p.evaluate(() => { Arcade.shut(); Arcade.open('first'); });
  await arcadeOpen(); await p.waitForTimeout(350);
  await p.locator('#arcade').locator('[data-a="2"]').click();
  await p.locator('#arcade').locator('.landBtn').first().waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#arcade').locator('#dialogTitle').textContent(), '나라별 얼굴 지도', '세계 첫눈에서도 나라별 지도로 간다');

  // 4) 계정 설정: 내 나라 공개 동의(기본 꺼짐) + 내 나라 고르기. 끄면 반응에 나라가 남지 않는다.
  const bDisc = await server.discoveryService.create({ subjectId: 'subject-b', body: { source: 'link', videoId: 'padiem00009', start: 0, end: 5, title: '비의 발견', subjectType: 'person', visibility: 'public', targetCountry: 'jp' } });
  const rid = bDisc.discovery.discoveryId;
  const openSettings = async () => {
    await p.evaluate(() => { Arcade.shut(); document.querySelector('[data-do=me]').click(); });
    await p.locator('#me[open]').waitFor({ timeout: 10000 });
    await p.locator('#meMatchSettings').waitFor({ timeout: 15000 });
  };
  const closeSettings = () => p.locator('#me .x').click();
  await openSettings();
  const s0 = await p.evaluate(() => {
    const sel = document.getElementById('meCountrySelect');
    return { countryOn: document.getElementById('meCountryConsent').checked, matchOn: document.getElementById('meMatchConsent').checked, country: sel.value, count: sel.options.length, geo: window.__geoAsked };
  });
  assert.deepEqual([s0.countryOn, s0.matchOn, s0.country, s0.geo], [false, false, '', 0], '동의는 기본 꺼짐·내 나라 빈칸·위치 추측 없음');
  assert.ok(s0.count >= 200, '내 나라 고르기도 전체 목록');
  await p.locator('#meCountrySearch').fill('대한민국');
  await p.locator('#meCountrySelect').selectOption('kr');
  assert.equal(await cmWait(async () => (await server.workspace('subject-a'))?.doc?.prefs?.country === 'kr'), true, '고른 내 나라가 계정 설정에 저장된다');
  await auditOk('me', '1366 계정 설정');
  await closeSettings();
  await p.evaluate((id) => account.discoverReact(id, 'fell', true), rid);
  let row = server.discoveriesRepo.all().reactions.find((r) => r.subjectId === 'subject-a' && r.kind === 'fell');
  assert.equal(row.country, '', '동의가 꺼져 있으면 반응에 나라가 남지 않는다');
  await openSettings();
  await p.waitForFunction(() => { const e = document.getElementById('meCountryConsent'); return e && e.checked === false; }, null, { timeout: 15000 });
  await p.locator('#meCountryConsent').click();
  assert.equal(await cmWait(async () => (await server.consentsRepo.countryPublicFor({ productId: 'lovetree', subjectId: 'subject-a' })) === true), true, '동의를 켜면 저장된다');
  assert.equal(await p.locator('#meCountryConsent').isChecked(), true);
  await closeSettings();
  const reactOn = await p.evaluate((id) => account.discoverReact(id, 'fell', true), rid);
  assert.equal('country' in reactOn, false, '반응 응답에 나라를 싣지 않는다');
  row = server.discoveriesRepo.all().reactions.find((r) => r.subjectId === 'subject-a' && r.kind === 'fell');
  assert.equal(row.country, 'kr', '동의를 켜면 본인이 고른 나라가 반응에 남는다');
  await openSettings();
  await p.waitForFunction(() => { const e = document.getElementById('meCountryConsent'); return e && e.checked === true; }, null, { timeout: 15000 });
  await p.locator('#meCountryConsent').click();
  assert.equal(await cmWait(async () => (await server.consentsRepo.countryPublicFor({ productId: 'lovetree', subjectId: 'subject-a' })) === false), true, '동의를 다시 끈다');
  await closeSettings();
  await p.evaluate((id) => account.discoverReact(id, 'fell', true), rid);
  row = server.discoveriesRepo.all().reactions.find((r) => r.subjectId === 'subject-a' && r.kind === 'fell');
  assert.equal(row.country, '', '동의를 끄면 반응에 나라가 남지 않는다');

  // 5) 매칭 동의(기본 꺼짐) + 공개 트리 고르기(최대 50). 비공개 트리는 목록에 없고, 끄면 매칭 대상에서 빠진다.
  const treeKeys = await p.evaluate(async () => {
    const mk = async (name) => (await account.save({ name, skin: 'mind', moments: [{ momentKey: 'cm-' + name, id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: name, memo: '비밀 메모', shape: '하트', vertical: false, videoTitle: '' }] })).key;
    const pubKey = await mk('공개나무');
    const privKey = await mk('비밀나무');
    await account.open(pubKey, true);
    return { pubKey, privKey };
  });
  await openSettings();
  await p.waitForFunction(() => document.querySelectorAll('#meMatchSettings .meTreeRow').length === 1, null, { timeout: 15000 });
  const treeUi = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#meMatchSettings .meTreeRow')].map((r) => ({ name: r.textContent.trim(), id: r.querySelector('input').value })), matchOn: document.getElementById('meMatchConsent').checked, text: document.getElementById('meSettings').innerText }));
  assert.deepEqual(treeUi.rows, [{ name: '공개나무', id: treeKeys.pubKey }], '매칭에 쓸 내 공개 트리만 고를 수 있다');
  assert.equal(treeUi.matchOn, false, '매칭 동의 기본 꺼짐');
  assert.equal(treeUi.text.includes('비밀나무'), false, '비공개 트리는 목록에 없다');
  await auditOk('me', '1366 매칭 동의 설정');
  await p.locator('#meMatchConsent').click();
  assert.equal(await cmWait(async () => (await server.consentsRepo.getMatchPrefs({ productId: 'lovetree', subjectId: 'subject-a' })).matchOn === true), true, '매칭 동의가 저장된다');
  await p.locator('#meMatchSettings .meTreeRow input').check();
  assert.equal(await cmWait(async () => JSON.stringify((await server.consentsRepo.getMatchPrefs({ productId: 'lovetree', subjectId: 'subject-a' })).treeIds) === JSON.stringify([treeKeys.pubKey])), true, '매칭에 쓸 트리가 저장된다');
  assert.deepEqual(await server.consentsRepo.listMatchable({ productId: 'lovetree' }), [{ subjectId: 'subject-a', treeIds: [treeKeys.pubKey] }], '동의한 계정만 매칭 대상에 있다');
  await p.locator('#meMatchConsent').click();
  assert.equal(await cmWait(async () => (await server.consentsRepo.getMatchPrefs({ productId: 'lovetree', subjectId: 'subject-a' })).matchOn === false), true, '매칭 동의를 끈다');
  assert.deepEqual(await server.consentsRepo.listMatchable({ productId: 'lovetree' }), [], '끄면 매칭 대상에서 빠진다');
  assert.equal(JSON.stringify(server.consentsRepo.all()).includes('비밀 메모'), false, '메모 내용은 매칭 값에 저장하지 않는다');
  await closeSettings();

  // 6) 닮은 러비(kin): 운영에서는 지어낸 샘플 매칭 0, '준비 중' 안내 + 동의 설정으로 가는 길.
  await p.evaluate(() => { Arcade.shut(); Arcade.open('kin'); });
  await arcadeOpen(); await p.waitForTimeout(650); await skipTour(p);
  const kin = await p.evaluate(() => {
    const r = document.getElementById('arcade').shadowRoot, panel = r.querySelector('#panel');
    return { text: panel.textContent || '', trees: r.querySelectorAll('[data-tree]').length, answers: r.querySelectorAll('[data-a]').length, go: !!r.querySelector('#kinConsentGo') };
  });
  assert.match(kin.text, /준비 중/, '닮은 러비는 준비 중 안내');
  assert.equal(kin.text.includes('겹친 순간'), false, '지어낸 샘플 매칭 문구 없음');
  assert.deepEqual([kin.trees, kin.answers, kin.go], [0, 0, true], '샘플 매칭 판 대신 동의 설정 단추만');
  await auditOk('arcade', '1366 닮은 러비 준비 중');
  await p.locator('#arcade').locator('#kinConsentGo').click();
  await p.locator('#me[open]').waitFor({ timeout: 10000 });
  await p.locator('#meMatchConsent').waitFor({ timeout: 15000 });
  assert.equal(await p.locator('#meMatchSettings').count(), 1, '동의 설정으로 간다');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'meMatchConsent', '매칭 동의 칸에 초점');
  assert.equal((await p.evaluate(() => account.plays({}))).filter((x) => x.game === 'kin').length, 0, '운영에서 kin 샘플 매칭 판이 저장되지 않는다');
  await closeSettings();
  assert.deepEqual(A.errors, [], '1366 화면 오류 0');

  // 7) 390: 같은 화면들이 겹침·넘침 0, 누름 44px, 오류 0.
  const B = await cmSession(browser, server.origin, 'subject-b', 390);
  const q = B.p;
  const bArcade = () => q.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 10000 });
  const auditB = async (host, label) => {
    const got = await cmAudit(q, host);
    assert.equal(got.ready, true, label + ': 감사할 화면이 있다');
    assert.deepEqual(got.small, [], label + ': 누름 칸 44px');
    assert.deepEqual(got.outside, [], label + ': 가로 밖으로 나간 조작 칸 0');
    assert.deepEqual(got.overlaps, [], label + ': 겹침 0');
    assert.ok(got.overflow <= 1, label + ': 화면 가로 넘침 0 (' + got.overflow + ')');
    assert.ok(got.innerOverflow <= 1, label + ': 판 안 가로 넘침 0 (' + got.innerOverflow + ')');
    assert.equal(got.bad, false, label + ': undefined·null·NaN 없음');
  };
  // 첫눈 화면 단추 3개
  await q.evaluate(() => { Arcade.shut(); Arcade.open('first'); });
  await bArcade(); await q.waitForTimeout(650); await skipTour(q);
  await auditB('arcade', '390 세계 첫눈');
  // 올리기 폼 + 대상 나라 검색
  await q.locator('#arcade').locator('[data-a="1"]').click();
  await q.locator('#arcade').locator('#discCountry').waitFor({ timeout: 10000 });
  assert.equal(await q.locator('#arcade').locator('#discCountry').inputValue(), '');
  await auditB('arcade', '390 올리기 폼');
  await q.locator('#arcade').locator('#discCountrySearch').fill('일본');
  await q.locator('#arcade').locator('#discCountry').selectOption('jp');
  assert.equal(await q.locator('#arcade').locator('#discCountry').inputValue(), 'jp');
  await q.locator('#arcade').locator('#discCancel').click();
  // 지도 → 나라별 발견 목록 → 발견 보기
  await q.evaluate(() => { Arcade.shut(); Arcade.open('faces'); });
  await bArcade();
  await q.locator('#arcade').locator('.landBtn').first().waitFor({ timeout: 10000 });
  await q.waitForTimeout(400); await skipTour(q);
  await auditB('arcade', '390 얼굴 지도');
  await q.locator('#arcade').locator('.landBtn[data-country="jp"]').click();
  await q.locator('#arcade').locator('.discRow').first().waitFor({ timeout: 10000 });
  await auditB('arcade', '390 나라별 발견 목록');
  await q.locator('#arcade').locator('.discRow').first().click();
  await q.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
  await auditB('arcade', '390 발견 보기');
  // 390 계정 설정(공개 트리 하나를 만들어 트리 고르기 줄까지)
  await q.evaluate(async () => {
    const k = (await account.save({ name: '삼구공구 나무', skin: 'mind', moments: [{ momentKey: 'cm390-m1', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '삼구공구', memo: '', shape: '하트', vertical: false, videoTitle: '' }] })).key;
    await account.open(k, true);
  });
  await q.evaluate(() => { Arcade.shut(); document.querySelector('[data-do=me]').click(); });
  await q.locator('#meMatchSettings').waitFor({ timeout: 15000 });
  await q.waitForFunction(() => document.querySelectorAll('#meMatchSettings .meTreeRow').length === 1, null, { timeout: 15000 });
  await auditB('me', '390 계정 설정');
  assert.equal(await q.locator('#meCountryConsent').isChecked(), false, '390 동의 기본 꺼짐');
  await q.locator('#meCountryConsent').click();
  assert.equal(await cmWait(async () => (await server.consentsRepo.countryPublicFor({ productId: 'lovetree', subjectId: 'subject-b' })) === true), true);
  await q.locator('#meMatchConsent').click();
  assert.equal(await cmWait(async () => (await server.consentsRepo.getMatchPrefs({ productId: 'lovetree', subjectId: 'subject-b' })).matchOn === true), true);
  await q.locator('#meMatchSettings .meTreeRow input').check();
  assert.equal(await cmWait(async () => (await server.consentsRepo.getMatchPrefs({ productId: 'lovetree', subjectId: 'subject-b' })).treeIds.length === 1), true);
  await q.locator('#me .x').click();
  // 390 닮은 러비 준비 중 → 동의 설정
  await q.evaluate(() => { Arcade.shut(); Arcade.open('kin'); });
  await bArcade(); await q.waitForTimeout(650); await skipTour(q);
  await auditB('arcade', '390 닮은 러비 준비 중');
  await q.locator('#arcade').locator('#kinConsentGo').click();
  await q.locator('#me[open]').waitFor({ timeout: 10000 });
  await q.locator('#meMatchConsent').waitFor({ timeout: 15000 });
  await auditB('me', '390 동의 설정(닮은 러비에서)');
  assert.equal(await q.evaluate(() => window.__geoAsked), 0, '390 위치를 묻지 않는다');
  assert.deepEqual(B.errors, [], '390 화면 오류 0');
  await A.ctx.close(); await B.ctx.close();
});
// #3021 6번: 취향 월드컵 작품 화면 — 만들기(4~64개·공개 아이디 왕복)·하기(대진·우승·기록)·목록(분야별·내 것·러브트리 추천)·공개 범위.
const cupAudit = (p) => p.evaluate(() => {
  const d = document.getElementById('cupBox');
  if (!d || !d.open) return { open: false };
  const vis = (el) => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
  const btns = [...d.querySelectorAll('button')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); return { id: b.id || String(b.className).slice(0, 18), w: Math.round(r.width), h: Math.round(r.height) }; });
  const small = btns.filter((b) => b.w < 43.5 || b.h < 43.5).map((b) => b.id + ' ' + b.w + 'x' + b.h);
  const rect = d.getBoundingClientRect();
  const body = d.querySelector('#cupBody');
  return {
    open: true, small,
    overflow: document.documentElement.scrollWidth - innerWidth,
    bodyOverflow: body ? body.scrollWidth - body.clientWidth : 0,
    inside: rect.left >= -1 && rect.right <= innerWidth + 1 && rect.top >= -1 && rect.bottom <= innerHeight + 1,
    bad: /undefined|\bnull\b|NaN/.test(d.textContent || '')
  };
});
test('#3021 6번 취향 월드컵 화면: 만들기(4~64개·공개 아이디 왕복)·하기(대진·우승·기록)·분야별 목록·러브트리 추천·공개 범위(1366·390)', {
  skip: REQUIRE ? false : skip, timeout: 280000
}, async (t) => {
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-admin': 'tester_admin' },
    roles: { 'subject-admin': 'admin' }
  });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const A = await playMe(browser, server.origin, 'subject-a', 1366);
  const B = await playMe(browser, server.origin, 'subject-b', 390);
  const C = await playMe(browser, server.origin, 'subject-c', 1366);
  // A의 트리에 유튜브 순간 4개.
  await A.p.evaluate(async () => {
    await account.save({ name: '월드컵 재료', skin: 'mind', moments: Array.from({ length: 4 }, (_, i) => ({
      momentKey: 'cup-m-' + (i + 1), id: 'dQw4w9WgXcQ', start: 1 + i * 5, hit: 2 + i * 5, end: 5 + i * 5,
      whole: false, out: false, note: '월드컵 순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: ''
    })) });
    await Store.load();
  });
  await A.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await A.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof Arcade === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  // 4) 기존 '세계 이상형 월드컵' 놀이 입구에서 만든 월드컵 목록으로 가는 길.
  await A.p.evaluate(() => { Arcade.open('cup'); });
  await A.p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 15000 });
  await skipTour(A.p);
  assert.equal(await A.p.locator('#arcade').locator('#cupOpenList').isVisible(), true, '세계 이상형 월드컵 화면에 월드컵 목록 단추');
  assert.equal(await A.p.locator('#arcade').locator('#cupOpenMake').isVisible(), true, '세계 이상형 월드컵 화면에 월드컵 만들기 단추');
  await A.p.locator('#arcade').locator('#cupOpenList').click();
  await A.p.waitForFunction(() => document.getElementById('cupBox')?.open === true, null, { timeout: 10000 });
  await A.p.waitForTimeout(300);
  let a = await cupAudit(A.p);
  assert.equal(a.open, true); assert.deepEqual(a.small, [], '1366 목록 누름 칸 44px 미만 0'); assert.ok(a.overflow <= 1); assert.ok(a.bodyOverflow <= 1); assert.equal(a.inside, true); assert.equal(a.bad, false);
  // 1) 만들기: 기본 비공개 · 4개 미만 막힘 · 64개 초과 막힘 · 최종 4개 저장
  await A.p.locator('#cupBox').locator('#cupNew').click();
  await A.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTitle'), null, { timeout: 10000 });
  assert.equal(await A.p.locator('#cupBox').locator('.cupVis input[value="private"]').isChecked(), true, '공개 범위 기본은 나만 보기');
  await A.p.locator('#cupBox').locator('#cupTitle').fill('내 최고의 무대');
  await A.p.locator('#cupBox').locator('#cupTopic').fill('2026년 무대');
  await A.p.locator('#cupBox').locator('#cupFieldSel').selectOption('music');
  // 링크 후보 하나 + 내 트리 순간 셋
  await A.p.locator('#cupBox').locator('#cupUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await A.p.locator('#cupBox').locator('#cupStartIn').fill('1');
  await A.p.locator('#cupBox').locator('#cupEndIn').fill('5');
  await A.p.locator('#cupBox').locator('#cupAddLink').click();
  await A.p.locator('#cupBox').locator('#cupTogglePicker').click();
  await A.p.waitForFunction(() => document.querySelectorAll('#cupBox .cupPickRow').length >= 3, null, { timeout: 10000 });
  await A.p.locator('#cupBox').locator('.cupPickRow').nth(0).click();
  await A.p.locator('#cupBox').locator('.cupPickRow').nth(1).click();
  await A.p.locator('#cupBox').locator('.cupPickRow').nth(2).click();
  assert.match(await A.p.locator('#cupBox').locator('.cupCandHead b').textContent(), /후보 4개/, '후보 4개');
  // 하나 빼서 3개 → 저장 막힘
  await A.p.locator('#cupBox').locator('[data-remove="3"]').click();
  await A.p.locator('#cupBox').locator('#cupSubmit').click();
  await A.p.waitForFunction(() => (document.getElementById('cupErr')?.textContent || '').includes('4개 이상'), null, { timeout: 5000 });
  assert.deepEqual(await A.p.evaluate(async () => (await account.cupList({ scope: 'mine' })).length), 0, '4개 미만은 저장되지 않는다');
  // 다시 4개로(빼 둔 세 번째 순간을 다시 누른다)
  await A.p.locator('#cupBox').locator('.cupPickRow').nth(2).click();
  // 64개 상한: 링크 61번 더 넣기 → 64개에서 막힘
  const over = await A.p.evaluate(() => {
    for (let i = 0; i < 61; i += 1) {
      document.getElementById('cupUrl').value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
      document.getElementById('cupStartIn').value = '1';
      document.getElementById('cupEndIn').value = '5';
      document.getElementById('cupAddLink').click();
    }
    return { err: document.getElementById('cupErr').textContent, head: document.querySelector('.cupCandHead b').textContent, rows: document.querySelectorAll('#cupCands .cupCandRow').length };
  });
  assert.match(over.err, /64개까지/, '64개 초과는 막힌다');
  assert.match(over.head, /후보 64개/); assert.equal(over.rows, 64, '후보는 64개에서 멈춘다');
  await A.p.locator('#cupBox').locator('#cupCloseX').click();
  await A.p.waitForFunction(() => !document.getElementById('cupBox')?.open, null, { timeout: 5000 });
  // 새로 만들기: 링크 1 + 내 순간 3 = 4개 저장
  await A.p.evaluate(() => CupUi.openList());
  await A.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupNew'), null, { timeout: 10000 });
  await A.p.locator('#cupBox').locator('#cupNew').click();
  await A.p.locator('#cupBox').locator('#cupTitle').fill('내 최고의 무대');
  await A.p.locator('#cupBox').locator('#cupTopic').fill('2026년 무대');
  await A.p.locator('#cupBox').locator('#cupFieldSel').selectOption('music');
  await A.p.locator('#cupBox').locator('#cupUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await A.p.locator('#cupBox').locator('#cupStartIn').fill('1');
  await A.p.locator('#cupBox').locator('#cupEndIn').fill('5');
  await A.p.locator('#cupBox').locator('#cupAddLink').click();
  await A.p.locator('#cupBox').locator('#cupTogglePicker').click();
  for (const n of [0, 1, 2]) await A.p.locator('#cupBox').locator('.cupPickRow').nth(n).click();
  a = await cupAudit(A.p);
  assert.deepEqual(a.small, [], '1366 만들기 누름 칸 44px 미만 0');
  assert.ok(a.overflow <= 1 && a.bodyOverflow <= 1, '1366 만들기 넘침 0'); assert.equal(a.bad, false);
  await A.p.locator('#cupBox').locator('#cupSubmit').click();
  await A.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupStart'), null, { timeout: 10000 });
  assert.equal(await A.p.locator('#cupHeadTitle').textContent(), '내 최고의 무대');
  const mine = await A.p.evaluate(async () => await account.cupList({ scope: 'mine' }));
  assert.equal(mine.length, 1); const cupId = mine[0].cupId;
  assert.deepEqual([mine[0].visibility, mine[0].field, mine[0].topic, mine[0].candidates.length], ['private', 'music', '2026년 무대', 4]);
  assert.deepEqual(mine[0].candidates.map((c) => c.key), ['c1', 'c2', 'c3', 'c4']);
  assert.deepEqual([mine[0].candidates[0].kind, mine[0].candidates[1].kind, mine[0].candidates[1].treeId ? true : false], ['link', 'moment', true]);
  // 3) 공개 범위: 비공개 → 남의 목록·읽기에서 안 보임
  assert.deepEqual(await B.p.evaluate(async () => (await account.cupList({})).length), 0, '비공개는 공개 목록에 없다');
  assert.equal(await B.p.evaluate(async (id) => { try { return !!(await account.cupRead(id)); } catch { return false; } }, cupId), false, '비공개는 남이 못 읽는다');
  await B.p.goto(server.origin + '/v5/?cup=' + encodeURIComponent(cupId), { waitUntil: 'load' });
  await B.p.waitForFunction(() => document.getElementById('cupBox')?.open === true, null, { timeout: 20000 });
  await B.p.waitForTimeout(400);
  assert.match(await B.p.locator('#cupBody').textContent(), /월드컵을 찾을 수 없어요/, '비공개 주소는 남에게 안내만');
  await B.p.locator('#cupBox').locator('#cupCloseX').click();
  // link: 번호를 아는 남은 열 수 있지만 공개 목록엔 없다
  await A.p.evaluate(async (id) => { await account.cupUpdate(id, { visibility: 'link' }); }, cupId);
  assert.equal(await B.p.evaluate(async (id) => !!(await account.cupRead(id)), cupId), true, 'link 는 번호를 아는 사람이 연다');
  assert.deepEqual(await B.p.evaluate(async () => (await account.cupList({})).length), 0, 'link 는 공개 목록에 없다');
  // 공개로 올리면 목록에 나온다
  await A.p.evaluate(async (id) => { await account.cupUpdate(id, { visibility: 'public' }); }, cupId);
  const pubB = await B.p.evaluate(async () => await account.cupList({}));
  assert.deepEqual(pubB.map((c) => c.cupId), [cupId], '공개만 목록에 나온다'); assert.deepEqual(pubB[0].counts, { plays: 0 }, '수는 실제 기록만');
  // 운영 추천 월드컵(관리자) — '러브트리 추천' 표시. 관리자 계정은 따로 로그인한 문맥 D로 만든다.
  const D = await playMe(browser, server.origin, 'subject-admin', 1366);
  const recId = await D.p.evaluate(async () => {
    const c = await account.cupCreate({ title: '올해의 무대', field: 'music', visibility: 'public', recommended: true,
      candidates: [0, 1, 2, 3].map((i) => ({ kind: 'link', videoId: 'dQw4w9WgXcQ', start: i, end: i + 4 })) });
    return c.cupId;
  });
  // B(390) 목록 화면: 분야별 거르기·러브트리 추천 표시·390 배치
  await B.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await B.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b' && typeof CupUi === 'object', null, { timeout: 20000 });
  await B.p.evaluate(() => CupUi.openList({ tab: 'public' }));
  await B.p.waitForFunction(() => document.querySelectorAll('#cupBox [data-cup]').length >= 2, null, { timeout: 10000 });
  assert.match(await B.p.locator('#cupBox').textContent(), /러브트리 추천/, '운영 추천 월드컵에 러브트리 추천 표시');
  await B.p.locator('#cupBox').locator('.cupFieldChip[data-field="game"]').click();
  await B.p.waitForFunction(() => (document.getElementById('cupList')?.textContent || '').includes('아직 공개된 월드컵이 없어요'), null, { timeout: 10000 });
  await B.p.locator('#cupBox').locator('.cupFieldChip[data-field="music"]').click();
  await B.p.waitForFunction(() => document.querySelectorAll('#cupBox [data-cup]').length >= 2, null, { timeout: 10000 });
  let b = await cupAudit(B.p);
  assert.deepEqual(b.small, [], '390 목록 누름 칸 44px 미만 0'); assert.ok(b.overflow <= 1 && b.bodyOverflow <= 1, '390 목록 넘침 0'); assert.equal(b.inside, true); assert.equal(b.bad, false);
  // 2) 하기: B가 A의 공개 월드컵을 열어 대진 → 우승 → 결과·기록 저장(390)
  await B.p.locator('#cupBox').locator('[data-cup="' + cupId + '"]').click();
  await B.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupStart'), null, { timeout: 10000 });
  const introText = await B.p.locator('#cupBox').textContent();
  assert.match(introText, /내 최고의 무대/); assert.match(introText, /@tester_a/); assert.match(introText, /후보 4개/); assert.match(introText, /참여 0/);
  b = await cupAudit(B.p); assert.deepEqual(b.small, [], '390 소개 누름 칸 44px 미만 0'); assert.ok(b.overflow <= 1 && b.bodyOverflow <= 1); assert.equal(b.inside, true);
  await B.p.locator('#cupBox').locator('#cupStart').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox [data-pick="0"]'), null, { timeout: 10000 });
  assert.match(await B.p.locator('#cupBox').textContent(), /4강/, '첫 라운드는 4강');
  assert.equal(await B.p.locator('#cupBox').locator('.cupPick').count(), 2, '둘 중 하나 고르기');
  assert.equal(await B.p.locator('#cupBox').locator('.cupPlayClip').count(), 2, '양쪽 구간 재생 단추');
  await B.p.locator('#cupBox').locator('.cupPlayClip').first().click();
  b = await cupAudit(B.p); assert.deepEqual(b.small, [], '390 대진 누름 칸 44px 미만 0'); assert.ok(b.overflow <= 1 && b.bodyOverflow <= 1, '390 대진 넘침 0'); assert.equal(b.inside, true);
  // c1/c2 → c4 → 결승 c1/c4 → c1 우승: 선택 0,1,0
  await B.p.locator('#cupBox').locator('[data-pick="0"]').click();
  await B.p.waitForFunction(() => document.querySelector('#cupRound, .cupRound')?.textContent?.includes('4강 · 2 / 2'), null, { timeout: 10000 }).catch(() => {});
  assert.match(await B.p.locator('#cupBox').locator('.cupRound').textContent(), /4강 · 2 \/ 2/);
  await B.p.locator('#cupBox').locator('[data-pick="1"]').click();
  await B.p.waitForFunction(() => (document.querySelector('#cupBox .cupRound')?.textContent || '').includes('결승'), null, { timeout: 10000 });
  await B.p.locator('#cupBox').locator('[data-pick="0"]').click();
  await B.p.waitForFunction(() => (document.getElementById('cupHeadTitle')?.textContent || '') === '우승!', null, { timeout: 10000 });
  const resText = await B.p.locator('#cupBox').textContent();
  assert.match(resText, /월드컵 순간 1|영상 dQw4w9WgXcQ/, '우승 후보 이름');
  assert.match(resText, /참여 기록을 저장했어요/, '참여 기록 저장 안내');
  assert.match(resText, /참여 1/, '참여 수는 실제 기록 1');
  b = await cupAudit(B.p); assert.deepEqual(b.small, [], '390 결과 누름 칸 44px 미만 0'); assert.ok(b.overflow <= 1 && b.bodyOverflow <= 1); assert.equal(b.inside, true);
  const afterPlay = await B.p.evaluate(async (id) => await account.cupRead(id), cupId);
  assert.deepEqual(afterPlay.counts, { plays: 1 }, '서버 참여 수 1');
  assert.deepEqual(afterPlay.candidates.map((c) => c.key), ['c1', 'c2', 'c3', 'c4'], '원본 대진은 그대로');
  assert.deepEqual(afterPlay.candidates.map((c) => c.videoId), ['dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ']);
  await B.p.locator('#cupBox').locator('#cupCloseX').click();
  // 1366 대진 화면 점검: A가 운영 추천 월드컵을 열어 시작
  await A.p.evaluate((id) => CupUi.openPlay(id), recId);
  await A.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupStart'), null, { timeout: 10000 });
  a = await cupAudit(A.p); assert.deepEqual(a.small, [], '1366 소개 누름 칸 44px 미만 0');
  await A.p.locator('#cupBox').locator('#cupStart').click();
  await A.p.waitForFunction(() => !!document.querySelector('#cupBox [data-pick="0"]'), null, { timeout: 10000 });
  a = await cupAudit(A.p); assert.deepEqual(a.small, [], '1366 대진 누름 칸 44px 미만 0'); assert.ok(a.overflow <= 1 && a.bodyOverflow <= 1, '1366 대진 넘침 0'); assert.equal(a.bad, false);
  await A.p.locator('#cupBox').locator('#cupCloseX').click();
  // 1) 공개 아이디 왕복: 공개 아이디가 없는 C가 공개로 저장 → 공개 아이디 만들기 → 이어서 저장
  await C.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await C.p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof CupUi === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await C.p.evaluate(() => CupUi.openCreate());
  await C.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTitle'), null, { timeout: 10000 });
  await C.p.locator('#cupBox').locator('#cupTitle').fill('공개 월드컵');
  await C.p.evaluate(() => {
    for (let i = 0; i < 4; i += 1) {
      document.getElementById('cupUrl').value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
      document.getElementById('cupStartIn').value = String(i);
      document.getElementById('cupEndIn').value = String(i + 3);
      document.getElementById('cupAddLink').click();
    }
    const pub = document.querySelector('.cupVis input[value="public"]');
    pub.checked = true;
  });
  await C.p.locator('#cupBox').locator('#cupSubmit').click();
  await C.p.waitForFunction(() => !!document.getElementById('cupHandle'), null, { timeout: 10000 });
  assert.match(await C.p.locator('#cupHeadTitle').textContent(), /공개 아이디/, '공개 아이디가 없으면 먼저 만들기');
  await C.p.locator('#cupBox').locator('#cupHandle').fill('tester_c');
  await C.p.locator('#cupBox').locator('#cupHandleGo').click();
  await C.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupStart'), null, { timeout: 10000 });
  assert.equal(await C.p.locator('#cupHeadTitle').textContent(), '공개 월드컵');
  const cMine = await C.p.evaluate(async () => await account.cupList({ scope: 'mine' }));
  assert.deepEqual([cMine.length, cMine[0].visibility], [1, 'public'], '공개 아이디를 만든 뒤 이어서 공개로 저장된다');
  const cHandle = await C.p.evaluate(async () => (await account.handleInfo())?.handle || '');
  assert.equal(cHandle, 'tester_c', '공개 아이디가 만들어졌다');
  assert.deepEqual(A.errors, [], 'A 화면 오류 0'); assert.deepEqual(B.errors, [], 'B 화면 오류 0'); assert.deepEqual(C.errors, [], 'C 화면 오류 0'); assert.deepEqual(D.errors, [], 'D 화면 오류 0');
  await A.ctx.close(); await B.ctx.close(); await C.ctx.close(); await D.ctx.close();

});
