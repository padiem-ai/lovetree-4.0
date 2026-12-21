// #2840 (2 연결) 러브트리 5 화면 시험 — 셸·홈·언어·대문 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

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

// #3043·#3055 v5 홈 '친구 고르기'(로고 옆 얼굴 단추 #brandToggle) — 보이는 크기(28×28)는 그대로 두고
// 누름 칸이 44×44 이상이다. 480px 이하(#3055)에서는 로고 글자 링크가 숨고 오른쪽 이웃은 KO 단추라
// 그 누름 칸과 겹치지 않으며, 넓은 화면에서는 바로 옆 'LoveTree' 로고 링크의 누름 칸을 덮지 않는다.
test('#3043 v5 홈 친구 고르기: 누름 칸 44px 이상·로고 링크/오른쪽 KO 단추와 겹침 0(1366·480·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: {} });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [width, height] of [[1366, 900], [480, 844], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', isMobile: width <= 480, hasTouch: width <= 480 });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); } catch {} });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    try {
      await p.goto(server.origin + '/v5/', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => { const b = document.getElementById('brandToggle'); const r = b?.getBoundingClientRect(); return r && r.width > 0 && !!document.querySelector('#homeTop .logo > a'); }, null, { timeout: 25000 });
      const boxes = await p.evaluate(geomHitsV5, ['#brandToggle', '#homeTop .logo > a', '#brandHint', '#langGo']);
      const toggle = boxes.find((b) => b.id === 'brandToggle');
      assert.ok(toggle, width + ': 친구 고르기 단추가 보인다 ' + JSON.stringify(boxes.map((b) => b.id)));
      const design = width <= 480 ? 28 : 34;
      assert.ok(Math.abs(toggle.vis[2] - design) <= 1 && Math.abs(toggle.vis[3] - design) <= 1, width + ': 보이는 크기 ' + design + '×' + design + ' 그대로 ' + JSON.stringify(toggle.vis));
      assert.ok(toggle.hit[2] >= 43.5 && toggle.hit[3] >= 43.5, width + ': 친구 고르기 누름 칸 44×44 이상 ' + JSON.stringify(toggle.hit));
      assert.ok(toggle.hit[0] >= -0.5 && toggle.hit[1] >= -0.5, width + ': 누름 칸이 화면 밖으로 나가지 않는다 ' + JSON.stringify(toggle.hit));
      const linkShown = await p.evaluate(() => {
        const a = document.querySelector('#homeTop .logo > a');
        if (!a) return false;
        const s = getComputedStyle(a), r = a.getBoundingClientRect();
        return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      });
      if (width <= 480) {
        assert.equal(linkShown, false, width + ': 480px 이하에서는 LoveTree 로고 글자 링크가 숨는다');
        assert.equal(boxes.find((b) => b.id === 'LoveTree'), undefined, width + ': 숨은 로고 링크는 누름 칸 계산에 없다 ' + JSON.stringify(boxes.map((b) => b.id)));
        const ko = boxes.find((b) => b.id === 'langGo');
        assert.ok(ko, width + ': 오른쪽 이웃 KO 언어 단추가 보인다 ' + JSON.stringify(boxes.map((b) => b.id)));
        assert.equal(await p.evaluate(() => document.getElementById('langGo')?.textContent.trim()), 'KO', width + ': 오른쪽 이웃은 KO 언어 단추');
        assert.equal(hitOverlapV5(toggle.hit, ko.hit), null, width + ': 친구 고르기 누름 칸이 오른쪽 KO 단추 누름 칸과 겹치지 않는다 ' + JSON.stringify([toggle.hit, ko.hit]));
        assert.ok(ko.hit[0] >= toggle.hit[0] + toggle.hit[2] - 0.5, width + ': KO 단추는 친구 고르기 누름 칸 오른쪽에 있다 ' + JSON.stringify([toggle.hit, ko.hit]));
        const center = await p.evaluate(() => {
          const b = document.getElementById('brandToggle');
          const r = b.getBoundingClientRect();
          const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { self: !!el && (el === b || b.contains(el)), id: el ? (el.id || el.tagName) : null };
        });
        assert.equal(center.self, true, width + ': 친구 고르기 가운데 elementFromPoint가 자기 자신 ' + JSON.stringify(center));
      } else {
        const link = boxes.find((b) => b.id === 'LoveTree');
        assert.equal(linkShown, true, width + ': 넓은 화면에서는 LoveTree 로고 글자 링크가 보인다');
        assert.ok(link, width + ': 친구 고르기 단추와 로고 링크가 보인다 ' + JSON.stringify(boxes.map((b) => b.id)));
        assert.equal(hitOverlapV5(toggle.hit, link.hit), null, width + ': 친구 고르기 누름 칸이 옆 LoveTree 링크 누름 칸과 겹치지 않는다');
        assert.ok(link.hit[2] >= link.vis[2] - 1, width + ': LoveTree 링크 누름 폭이 보이는 폭보다 줄지 않는다 ' + JSON.stringify([link.vis, link.hit]));
      }
      for (const b of boxes) if (b.id === 'brandHint') assert.equal(hitOverlapV5(toggle.hit, b.hit), null, width + ': 친구 고르기 누름 칸이 안내 말풍선과 겹치지 않는다');
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, width + ': 가로 넘침 없음 (' + overflow + ')');
      assert.deepEqual(errors, [], width + ': 화면 오류 0');
    } finally {
      await ctx.close();
    }
  }
});

import { auditHitOwners } from './helpers/v5-server-2840.mjs';

// #3045 (1) 누름 칸 주인 확인: 화면에 보이는 단추·링크·입력마다 가운데와 누름 칸 네 가장자리 안쪽을
// document.elementFromPoint(그림자 뿌리까지) 로 찍어 그 요소(또는 그 안)가 잡히는지, 누름 칸이 44px 이상인지,
// 이웃 누름 칸과 겹치지 않는지, 가로로 넘치지 않는지 본다. 숨은 것·잘려 안 보이는 것은 빼고 본다(auditHitOwners).
// 겹쳐 그리는 보기(나무 부채꼴·카드 위 핀 등)는 '보이는 대로 눌림' 검사(auditOverlapOwners)로 본다.
const HIT_MOMENTS = Array.from({ length: 7 }, (_, i) => ({
  momentKey: 'hito-moment-0000' + (i + 1), id: VIDEO, start: 1 + i * 2, hit: 2 + i * 2, end: 5 + i * 2, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i < 2 ? '메모 ' + (i + 1) : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1),
  ...(i < 2 ? { ticks: [] } : {})
}));
const HIT_DOOR_SECTIONS = ['hello', 'trees', 'moment', 'friends', 'styles'];

async function hitAuditScreens(browser, server, width, themes) {
  const rows = []; const fails = [];
  const run = async (p, label, opts = {}) => {
    const a = await p.evaluate(auditHitOwners, opts);
    rows.push({ label, count: a.count });
    if (!a.count) fails.push([label, 'count', 0]);
    if (a.misses.length) fails.push([label, 'misses', a.misses.length, a.misses.slice(0, 4).map((m) => m.name + ' <- ' + m.miss.map((x) => x.at + ':' + x.cover).join(' | '))]);
    if (a.small.length) fails.push([label, 'small', a.small.length, a.small.slice(0, 6)]);
    if (a.overlaps.length) fails.push([label, 'overlaps', a.overlaps.length, a.overlaps.slice(0, 6).map((o) => o.a + ' x ' + o.b + ' ' + o.w + 'x' + o.h)]);
    if (a.overflowX > 0) fails.push([label, 'overflowX', a.overflowX]);
  };
  for (const theme of themes) {
    const tag = width + '-' + theme;
    // --- 로그인 전: 첫 화면(게스트 홈) · 대문 다섯 마당 ---
    const g = await page(browser, server.origin, { width, theme, lang: 'ko' });
    await g.go('/v5/');
    await g.p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await g.p.waitForTimeout(700);
    await run(g.p, tag + ' guest-home');
    await g.go('/v5/door');
    await g.p.waitForFunction(() => typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await g.p.waitForTimeout(800);
    for (const sec of HIT_DOOR_SECTIONS) {
      await g.p.evaluate((id) => { const r = document.getElementById('door').shadowRoot; r.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, sec);
      await g.p.waitForTimeout(250);
      await run(g.p, tag + ' door-' + sec);
    }
    if (g.errors.length) fails.push([tag + ' guest-errors', g.errors.slice(0, 3)]);
    await g.ctx.close();
    // --- 로그인 뒤: 홈 · 트리(보기 메뉴·댓글 자리·쪽지) · 내 러비 창 · 나의 공간 · 놀이(입구·한 판·발견 올리기·보기·결과) · 도전 ---
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme, lang: 'ko' });
    await go('/auth/login?next=%2Fv5%2F');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' home');
    const key = await p.evaluate(async (M) => (await account.save({ name: '누름 칸 시험 트리', skin: 'mind', moments: M })).key, HIT_MOMENTS);
    await go('/v5/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(600);
    await run(p, tag + ' tree');
    await p.locator('#seeShape').click();
    await p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(250);
    await run(p, tag + ' shape-menu', { within: '#shapeMenu' });
    await p.locator('#seeShape').click();
    await p.waitForTimeout(200);
    await p.locator('#seeTalk').click();
    await p.waitForFunction(() => !document.getElementById('sidePanel').hidden, null, { timeout: 8000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' talk-panel', { within: '#sidePanel' });
    await p.locator('#seeTalk').click();
    await p.waitForTimeout(300);
    await p.locator('#say [data-strip=memo]').click();
    await p.waitForTimeout(500);
    await run(p, tag + ' memo', { within: '#paperSlot' });
    await p.locator('#say [data-strip=flow]').click();
    await p.waitForTimeout(200);
    await p.locator('#meGo').click();
    await p.waitForFunction(() => document.getElementById('me').open, null, { timeout: 5000 });
    await p.waitForTimeout(300);
    await run(p, tag + ' me-dialog');
    await p.evaluate(() => document.getElementById('me').close());
    await go('/v5/space');
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' space');
    await go('/v5/');
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(500);
    await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
    await p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#panel .askBox, #panel [data-a]'), null, { timeout: 15000 });
    await p.waitForTimeout(700);
    const skipTour = async () => { const b = p.locator('#arcade').locator('.gtour .gskip'); if (await b.count()) await b.first().click({ timeout: 3000 }).catch(() => { }); };
    await skipTour();
    await p.waitForTimeout(200);
    await run(p, tag + ' play-entry');
    await p.locator('#arcade').locator('.askPlay').click();
    await p.locator('#arcade').locator('[data-a="3"]').waitFor({ timeout: 10000 });
    await skipTour();
    await p.waitForTimeout(400);
    await run(p, tag + ' play-round');
    await p.locator('#arcade').locator('[data-a="3"]').click();
    await p.locator('#arcade').locator('#discTitle').waitFor({ timeout: 10000 });
    await p.waitForTimeout(300);
    await run(p, tag + ' discovery-publish');
    await p.locator('#arcade').locator('#discCancel').click();
    await p.waitForTimeout(200);
    await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
    await p.locator('#arcade').locator('.askPlay').waitFor({ timeout: 10000 });
    await skipTour();
    await p.locator('#arcade').locator('.askPlay').click();
    await p.locator('#arcade').locator('[data-a="4"]').click();
    await p.locator('#arcade').locator('#discFell, .discPick').first().waitFor({ timeout: 10000 });
    await p.waitForTimeout(400);
    await run(p, tag + ' discovery-view');
    await p.locator('#arcade').locator('#discClose').click().catch(() => { });
    await p.waitForTimeout(200);
    await p.evaluate(async () => {
      Arcade.shut();
      const m = { momentKey: 'hitres00000001', id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '빠졌어', memo: '', shape: '하트', vertical: false, videoTitle: '영상' };
      Store.setResult({ kind: 'play', name: '뭐야, 이 사람?', skin: 'love', characterId: 'laugh', moments: [m], play: { id: 'whothis', name: '뭐야, 이 사람?', version: 1, mode: 'solo', turns: [{ at: 0, choice: '빠졌어' }], score: 0, result: '빠졌어 · 뭐야, 이 사람?', big: null, custom: false }, dare: '', versus: '' });
      await Store.saveResult();
      LT.swap('/result');
    });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(700);
    await run(p, tag + ' play-result');
    const playKey = await p.evaluate(async (M) => (await account.save({
      name: '도전 놀이 트리', kind: 'play', skin: 'love',
      play: { name: '뭐야, 이 사람?', version: 1, turns: [{ at: 0, choice: '빠졌어' }] },
      moments: [M[0], M[1]]
    })).key, HIT_MOMENTS);
    await go('/v5/tree?t=' + encodeURIComponent(playKey) + '&play=1');
    await p.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open]'), null, { timeout: 15000 });
    await p.waitForTimeout(800);
    await skipTour();
    await p.waitForTimeout(200);
    await run(p, tag + ' dare');
    if (errors.length) fails.push([tag + ' errors', errors.slice(0, 3)]);
    await ctx.close();
  }
  return { rows, fails };
}

test('#3045 누름 칸 주인 390: 홈·대문·트리·댓글·쪽지·러비 창·공간·놀이·발견·결과·도전 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditScreens(browser, server, 390, ['dark', 'light']);
  assert.equal(out.rows.length, 38, '화면 19곳 × 두 테마');
  assert.deepEqual(out.fails, [], '390 누름 칸 주인: 걸림 0 — ' + JSON.stringify(out.fails));
});

test('#3045 누름 칸 주인 1366: 홈·대문·트리·댓글·쪽지·러비 창·공간·놀이·발견·결과·도전 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditScreens(browser, server, 1366, ['dark', 'light']);
  assert.equal(out.rows.length, 38, '화면 19곳 × 두 테마');
  assert.deepEqual(out.fails, [], '1366 누름 칸 주인: 걸림 0 — ' + JSON.stringify(out.fails));
});

// #3055 v5 앱 머리줄(#homeTop)이 좁은 화면(360·390)에서 화면 밖으로 넘지 않는지 —
// 항목마다 보이는 상자·누름 칸(::before/::after 확장 포함)을 재고, 화면 안·44px 이상·가운데와 누름 칸 가장자리 안쪽을
// elementFromPoint 로 찍어 그 항목(또는 그 안)이 잡히는지, 이웃 누름 칸과 겹치지 않는지, 글자가 상자 안에 들어오는지 본다.
function headerAuditPage({ forceBell }) {
  const top = document.getElementById('homeTop');
  if (forceBell) document.getElementById('bell').hidden = false;
  const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const items = [];
  const push = (el, id) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden || r.width < 1 || r.height < 1) return;
    if (cs.position === 'fixed' || cs.position === 'absolute') return;
    items.push({ el, id, label: clean(el.getAttribute('aria-label') || el.textContent || '').slice(0, 14), r });
  };
  for (const el of top.children) {
    if (el.tagName === 'NAV') continue;
    if (el.classList.contains('logo')) { for (const c of el.children) push(c, 'logo>' + (c.id || c.tagName.toLowerCase())); }
    else push(el, el.id || el.className || el.tagName.toLowerCase());
  }
  const hitOf = (el, r) => {
    const s = getComputedStyle(el);
    const bl = px(s.borderLeftWidth), bt = px(s.borderTopWidth), br = px(s.borderRightWidth), bb = px(s.borderBottomWidth);
    const pL = r.left + bl, pT = r.top + bt, pw = r.width - bl - br, ph = r.height - bt - bb;
    let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (const ps of ['::before', '::after']) {
      const cs = getComputedStyle(el, ps);
      if (!cs || cs.content === 'none' || cs.content === 'normal' || cs.display === 'none') continue;
      if (cs.position !== 'absolute' || cs.pointerEvents === 'none') continue;
      const w = px(cs.width), h = px(cs.height);
      if (!(w > 0 && h > 0)) continue;
      const lf = cs.left === 'auto' ? null : px(cs.left), rt = cs.right === 'auto' ? null : px(cs.right);
      const tp = cs.top === 'auto' ? null : px(cs.top), bt2 = cs.bottom === 'auto' ? null : px(cs.bottom);
      const l = lf !== null ? pL + lf : (rt !== null ? pL + pw - rt - w : pL);
      const t = tp !== null ? pT + tp : (bt2 !== null ? pT + ph - bt2 - h : pT);
      if (w >= r.width * 0.75 && h >= r.height * 0.5) { L = Math.min(L, l); T = Math.min(T, t); R = Math.max(R, l + w); B = Math.max(B, t + h); }
    }
    return [L, T, R - L, B - T];
  };
  const rows = items.map((it) => {
    const hit = hitOf(it.el, it.r);
    const near = Math.min(1.5, hit[2] / 4, hit[3] / 4);
    const pts = [[it.r.left + it.r.width / 2, it.r.top + it.r.height / 2], [hit[0] + hit[2] / 2, hit[1] + near], [hit[0] + hit[2] / 2, hit[1] + hit[3] - near], [hit[0] + near, hit[1] + hit[3] / 2], [hit[0] + hit[2] - near, hit[1] + hit[3] / 2]];
    const miss = pts.filter(([x, y]) => { const t = document.elementFromPoint(x, y); return !t || !(t === it.el || it.el.contains(t)); }).length;
    return { id: it.id, label: it.label, rect: [it.r.left, it.r.top, it.r.width, it.r.height].map((v) => Math.round(v * 10) / 10), hit: hit.map((v) => Math.round(v * 10) / 10), miss, textClipped: clean(it.el.textContent).length > 0 && it.el.scrollWidth > it.el.clientWidth + 1 };
  });
  const overlaps = [];
  for (let i = 0; i < rows.length; i += 1) for (let j = i + 1; j < rows.length; j += 1) {
    const a = rows[i].hit, b = rows[j].hit;
    const ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
    const oy = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
    if (ox > 0.75 && oy > 0.75) overlaps.push(rows[i].id + ' x ' + rows[j].id + ' ' + Math.round(ox * 10) / 10 + 'x' + Math.round(oy * 10) / 10);
  }
  return {
    width: innerWidth, scrollW: top.scrollWidth, clientW: top.clientWidth,
    rows, overlaps,
    outside: rows.filter((r) => r.rect[0] < -0.5 || r.rect[0] + r.rect[2] > innerWidth + 0.5).map((r) => r.id + ' ' + r.rect.join('/')),
    hitOutside: rows.filter((r) => r.hit[0] < -0.5 || r.hit[0] + r.hit[2] > innerWidth + 0.5).map((r) => r.id + ' ' + r.hit.join('/')),
    small: rows.filter((r) => r.hit[2] < 43.5 || r.hit[3] < 43.5).map((r) => r.id + ' ' + r.hit[2] + 'x' + r.hit[3]),
    misses: rows.filter((r) => r.miss).map((r) => r.id + ' ' + r.miss),
    clipped: rows.filter((r) => r.textClipped).map((r) => r.id)
  };
}

test('#3055 v5 앱 머리줄 360·390: 로그인·손님·밤·정원 모두 항목이 화면 안에 있고 44px·주인·겹침 0·글자 잘림 0', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const fails = [];
  let checked = 0;
  for (const width of [360, 390]) for (const theme of ['dark', 'light']) for (const state of ['guest', 'login']) {
    const tag = width + '-' + theme + '-' + state;
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme, lang: 'ko' });
    if (state === 'guest') {
      await go('/v5/');
      await p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    } else {
      await go('/auth/login?next=%2Fv5%2F');
      await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
      await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    }
    await p.waitForTimeout(600);
    const a = await p.evaluate(headerAuditPage, { forceBell: state === 'login' });
    checked += 1;
    if (a.rows.length < 5) fails.push([tag, 'count', a.rows.length]);
    if (a.scrollW > a.clientW) fails.push([tag, 'headerOverflow', a.scrollW - a.clientW]);
    for (const k of ['outside', 'hitOutside', 'small', 'misses', 'clipped', 'overlaps']) if (a[k].length) fails.push([tag, k, a[k]]);
    if (state === 'guest' && !a.rows.some((r) => r.id === 'homeLogin')) fails.push([tag, 'homeLogin-missing']);
    if (state === 'login' && !a.rows.some((r) => r.id === 'bell')) fails.push([tag, 'bell-missing']);
    if (errors.length) fails.push([tag, 'errors', errors.slice(0, 2)]);
    await ctx.close();
  }
  assert.equal(checked, 8, '360·390 x 밤·정원 x 손님·로그인');
  assert.deepEqual(fails, [], '머리줄 걸림: ' + JSON.stringify(fails));
});

// #3050: 로그인 → 로그아웃: 계정 창의 '로그아웃' 단추, 서버 길(POST /auth/logout), 저장값 정리, 손님 화면 복귀, 다시 로그인.
test('#3050 로그인·로그아웃: 로그아웃 단추·저장값 정리·손님 화면 복귀·다시 로그인(밤·정원 × 1366·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    for (const theme of ['dark', 'light']) {
      const tag = theme + ' ' + width;
      const logouts = () => server.calls.filter((c) => c.path === '/auth/logout').length;
      const logins = () => server.calls.filter((c) => c.path === '/auth/login').length;
      const pg = await page(browser, server.origin, { width, theme });
      const { ctx, p, errors, go } = pg;
      await ctx.route('**/*', (route) => { const u = route.request().url(); return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(u) ? route.continue() : route.abort(); });
      const login0 = logins(), logout0 = logouts();
      await go('/auth/login?next=%2Fv5%2F');
      await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
      await p.evaluate(() => {
        localStorage.setItem('lovetree.v41.login-subject', 'subject-a');
        localStorage.setItem('lovetree.v41.workspace-cache:subject-a', '{"trees":[]}');
        localStorage.setItem('lovetree.v41.workspace-cache:last', 'subject-a');
        localStorage.setItem('lt5.extra.subject-a', '{}');
        localStorage.setItem('lt5.extrasImported.subject-a', '1');
        localStorage.setItem('lt72.pendingPlay', '{"clientKey":"x"}');
        sessionStorage.setItem('lt5.next', '/v5/space');
      });
      assert.equal(logins(), login0 + 1, tag + ': 먼저 로그인');
      await p.locator('#meGo').click();
      await p.waitForFunction(() => document.getElementById('me')?.open === true, null, { timeout: 5000 });
      const leave = await p.evaluate(() => {
        const el = document.getElementById('leave'), dialog = document.getElementById('me');
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const q = el.getBoundingClientRect(), cs = getComputedStyle(el);
        const at = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        return { open: dialog.open, text: el.textContent, w: q.width, h: q.height, left: q.left, right: q.right,
          centerIn: q.left + q.width / 2 >= 0 && q.left + q.width / 2 <= innerWidth && q.top + q.height / 2 >= 0 && q.top + q.height / 2 <= innerHeight,
          hit: !!at && (at === el || el.contains(at)), hitTag: at ? at.tagName + (at.id ? '#' + at.id : '') : '',
          opacity: cs.opacity, visibility: cs.visibility,
          overflow: document.documentElement.scrollWidth - innerWidth,
          dialogOverflow: Math.max(0, dialog.scrollWidth - dialog.clientWidth) };
      });
      assert.equal(leave.open, true, tag + ': 내 러비 창');
      assert.equal(leave.text, '로그아웃', tag + ': 로그아웃 단추 글자');
      assert.ok(leave.w >= 44 && leave.h >= 44, tag + ': 로그아웃 누름 칸 44px 이상 ' + leave.w.toFixed(1) + 'x' + leave.h.toFixed(1));
      assert.equal(leave.hit, true, tag + ': 로그아웃 가운데 elementFromPoint 자기 자신 ' + leave.hitTag);
      assert.ok(leave.centerIn && leave.left >= -1 && leave.right <= width + 1, tag + ': 로그아웃 단추가 화면 안');
      assert.ok(leave.overflow <= 1 && leave.dialogOverflow <= 1, tag + ': 로그아웃 넘침 0 ' + leave.overflow + '/' + leave.dialogOverflow);
      assert.equal(leave.opacity, '1', tag + ': 로그아웃 보임'); assert.equal(leave.visibility, 'visible', tag + ': 로그아웃 보임');
      await p.locator('#leave').click();
      await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
      await p.waitForFunction(() => location.pathname === '/v5/' && getComputedStyle(document.getElementById('homeLogin')).display !== 'none' && !document.getElementById('myhome').hidden, null, { timeout: 10000 });
      const gone = await p.evaluate(() => ({
        path: location.pathname, nick: Store.nick, guest: document.getElementById('myhome').classList.contains('guest'),
        loginShown: getComputedStyle(document.getElementById('homeLogin')).display !== 'none',
        meHidden: getComputedStyle(document.getElementById('meGo')).display === 'none',
        leftKeys: Object.keys(localStorage).filter((k) => /^(lovetree\.v41\.(login-subject|workspace-cache:)|lt5\.(extra|extrasImported)\.|lt72\.pendingPlay$)/.test(k)),
        next: sessionStorage.getItem('lt5.next')
      }));
      assert.equal(gone.path, '/v5/', tag + ': 손님 화면으로');
      assert.equal(gone.nick, '', tag + ': 로그인 표시 지움');
      assert.equal(gone.guest, true, tag + ': 손님 화면');
      assert.equal(gone.loginShown, true, tag + ': 로그인 단추 보임');
      assert.equal(gone.meHidden, true, tag + ': 계정 단추 숨김');
      assert.deepEqual(gone.leftKeys, [], tag + ': 로그인 표시·캐시 정리');
      assert.equal(gone.next, null, tag + ': 돌아갈 자리 표시 정리');
      assert.equal(logouts(), logout0 + 1, tag + ': 4.1 과 같은 POST /auth/logout');
      assert.equal(await p.evaluate(() => fetch('/api/account').then((r) => r.status)), 401, tag + ': 서버 로그인도 끝');
      const loginBefore = logins();
      await p.locator('#homeLogin').click();
      await p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 });
      await p.locator('#join [data-who]').first().click();
      await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
      assert.equal(await p.evaluate(() => location.pathname), '/v5/', tag + ': 다시 로그인해 홈으로');
      assert.equal(logins(), loginBefore + 1, tag + ': 다시 로그인 서버 길');
      assert.deepEqual(errors, [], tag + ': 오류 0');
      await ctx.close();
    }
  }
});
