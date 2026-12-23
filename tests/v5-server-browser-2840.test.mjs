// #2840 (2 연결) 러브트리 5 화면 시험 — 셸·홈 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, noThaiFont, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, auditHitOwners, launchV5BrowserWithYouTubeFake, bookmarkFile, span, bringAudit, bringPage } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#2840 2 연결 화면: 4.x 로그인으로 들어가 링크를 담으면 4.1 이 읽는 같은 트리가 생기고, 로그아웃하면 나간다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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

  // 로그아웃: 4.x 로그아웃을 부르고 대문으로 간다. (#3060 A-6: 프로필 → [내 러비] · [나가기] 두 칸 메뉴 → 계정 창의 로그아웃)
  await p.evaluate(() => document.querySelector('[data-do=me]').click());
  await p.locator('#quickMe').click();
  await p.locator('#leave').click();
  await p.waitForFunction(() => Store.nick === '', null, { timeout: 20000 });
  assert.ok(server.calls.some((c) => c.path === '/auth/logout'));
  assert.equal(await p.evaluate(() => fetch('/api/account').then((r) => r.status)), 401);
  assert.deepEqual(errors, []);
});

test('#2840 2 연결 화면: 둘러보기에는 서버가 준 공개 순간만 나오고, 내 비공개 트리 이름은 보이지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const SHARE = 'shareAAAAAAAAAAAAAAAAAAAA1';
  const server = await startV5Server({ root: SITE, moments: [{ id: 'm1', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '첫 영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/?account=1&lang=ko#my/tree?tree=' + key + '&moment=four-moment-0001', width + ': 보던 내 트리의 4.1 주소');
    assert.ok(await dev.p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, width + ': 가로 넘침 0');
    // 남의 공개 트리 — 4.1 방문 책 주소
    await dev.go('/v5/tree?t=' + SHARE_B);
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.mine === false, null, { timeout: 20000 });
    assert.equal(await dev.p.evaluate(() => LT.to41()), '/v41/?lang=ko#visit/' + SHARE_B + '/book?moment=b-m-1', width + ': 보던 공개 트리의 4.1 방문 주소');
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
      await dev.p.waitForFunction((k) => location.pathname === '/v41/' && location.hash === '#my/tree?tree=' + k + '&moment=four-moment-0001' && new URLSearchParams(location.search).get('account') === '1' && new URLSearchParams(location.search).get('lang') === 'ko', key, { timeout: 20000 });
    }
    await dev.ctx.close();
  }
});


// #3000 A-1: 2판 머리줄(로고 친구 7명 랜덤 · 메뉴 홈·순간·트리·놀이·러비·담기·나의 공간)로 바꾸면서도
// 우리 4.1 단추(#2959)와 로그인/계정(4.x 공통 로그인)은 그대로 둔다. 메뉴는 저마다 제 화면으로 간다.
test('#3000 머리줄: 2판 모양·로고 친구 7명·메뉴 7개에 4.1 단추·로그인을 지키고, 그림 404 0 · 겹침 0 · 누름 44px(1366·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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
    // #3060 A-6: 프로필(#meGo, 내 캐릭터)을 누르면 [내 러비] · [나가기] 두 칸 메뉴(모양·44px·밤·정원은 아래 #3050 시험과 누름 칸 주인 시험이 잰다)
    await dev.p.locator('#meGo').click();
    const quick = await dev.p.evaluate(() => ({ open: !document.getElementById('quickOut').hidden, texts: [...document.querySelectorAll('#quickOut button')].map((b) => b.textContent), dialog: document.getElementById('me').open, expanded: document.getElementById('meGo').getAttribute('aria-expanded') }));
    assert.deepEqual(quick, { open: true, texts: ['내 러비', '나가기'], dialog: false, expanded: 'true' }, width + ': 프로필을 누르면 두 칸 메뉴가 먼저 뜬다');
    await dev.p.locator('#meGo').click();
    assert.equal(await dev.p.evaluate(() => document.getElementById('quickOut').hidden), true, width + ': 프로필을 다시 누르면 메뉴가 닫힌다');
    await dev.p.locator('#meGo').click();
    await dev.p.locator('#flow').click({ position: { x: 8, y: 8 } });
    assert.equal(await dev.p.evaluate(() => document.getElementById('quickOut').hidden), true, width + ': 밖을 누르면 메뉴가 닫힌다');
    await dev.p.locator('#meGo').click();
    await dev.p.locator('#quickMe').click();
    assert.equal(await dev.p.evaluate(() => document.getElementById('me').open && document.getElementById('quickOut').hidden), true, width + ': [내 러비]가 계정 창을 연다');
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
    // 그림은 화면에 붙은 뒤에 받아지기 시작한다 — 다 받아질 때까지(최대 8초) 기다린 뒤 빈 그림이 없는지 본다.
    await dev.p.waitForFunction(() => [...document.images].filter((i) => i.getClientRects().length && i.getAttribute('src')).every((i) => i.complete), null, { timeout: 8000 });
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
  // #3073: 대문 머리줄 — 여섯 말 × 360·390 에서 보통 글꼴과 넓은 대체 글꼴(글꼴 없는 기기) 모두 넘침 0·걸림/작음/겹침 0.
  // 로고는 그림만 남기고(누름 칸 44px) 로고와 메뉴 사이에 고정 틈을 둔 뒤로, 글꼴 폭이 달라져도 누름 칸이 서로 넘지 않는다.
  for (const lang of LANGS5) {
    for (const width of [360, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: 844 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
      await ctx.addInitScript((l) => { try { localStorage.setItem('lt72.lang', l); localStorage.setItem('lt41.lang', l); } catch {} }, lang);
      const p = await ctx.newPage();
      watch(p);
      try {
        await p.goto(server.origin + '/v5/door', { waitUntil: 'load' });
        await p.waitForFunction(() => typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 25000 });
        await p.waitForTimeout(300);
        // 보통 글꼴, 글꼴 없는 기기의 넓은 대체 글자(.18em), 더 센 대체 글자(.26em) 셋 다.
        for (const [mode, css] of [['normal', ''], ['wide', 'font-family:monospace !important;letter-spacing:.18em;word-spacing:.2em'], ['wider', 'font-family:monospace !important;letter-spacing:.26em;word-spacing:.3em']]) {
          if (css) {
            await p.evaluate((c) => { let st = document.getElementById('door').shadowRoot.querySelector('style[data-mastwide]'); if (!st) { st = document.createElement('style'); st.dataset.mastwide = '1'; document.getElementById('door').shadowRoot.append(st); } st.textContent = '#mast, #mast *{' + c + '}'; }, css);
            await p.waitForTimeout(180);
          }
          const m = await p.evaluate(() => {
            const r = document.getElementById('door').shadowRoot, mast = r.getElementById('mast'), lg = r.querySelector('.logo').getBoundingClientRect(), acc = r.getElementById('account');
            return { over: mast.scrollWidth - mast.clientWidth, doc: document.documentElement.scrollWidth - innerWidth, logoW: Math.round(lg.width), logoH: Math.round(lg.height), accW: Math.round(acc.getBoundingClientRect().width), accH: Math.round(acc.getBoundingClientRect().height), accAria: acc.getAttribute('aria-label') || '' };
          });
          const a = await p.evaluate(auditHitOwners, { within: '#mast' });
          const tag = lang + '/' + width + '/' + mode;
          assert.ok(m.over <= 1 && m.doc <= 1, tag + ': 대문 머리줄 가로 넘침 0 (' + m.over + '/' + m.doc + ')');
          assert.ok(m.logoW >= 44 && m.logoH >= 44, tag + ': 로고 누름 칸 44px 이상 ' + m.logoW + 'x' + m.logoH);
          // #3073:로그인 단추는 여섯 말이 같은 동그라미(사람 그림) — 글은 읽기 이름에 있고 누름 칸은 44px 이상.
          assert.ok(m.accAria.length > 0, tag + ': 로그인 단추 읽기 이름 있음');
          assert.ok(m.accW === m.accH && m.accW <= 36, tag + ': 로그인 단추는 말과 무관한 동그라미 ' + m.accW + 'x' + m.accH);
          assert.deepEqual([a.misses, a.small, a.overlaps], [[], [], []], tag + ': 대문 머리줄 누름 칸 걸림·작음·겹침 0 — ' + JSON.stringify([a.misses, a.small, a.overlaps]));
        }
      } finally { await ctx.close(); }
    }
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
  const browser = await launchBrowser();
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
    const lovees = await p.evaluate(() => {
      const card = [...document.querySelectorAll('#lvBody .loveeCard2')].find((d) => d.querySelector('.loveeHead b')?.textContent === 'tester_b');
      const head = card?.querySelector('.loveeHead'), f = card?.querySelector('.cardFollow');
      const cs = f ? getComputedStyle(f) : null, r = f ? f.getBoundingClientRect() : null, hr = head ? head.getBoundingClientRect() : null;
      const a = f ? getComputedStyle(f, '::after') : null;
      const hit = a && a.content !== 'none' && a.position === 'absolute' ? { top: r.top + parseFloat(a.top), bottom: r.bottom - parseFloat(a.bottom), left: r.left + parseFloat(a.left), right: r.right - parseFloat(a.right) } : null;
      return {
        names: [...document.querySelectorAll('#lvBody .loveeHead b')].map((b) => b.textContent),
        counts: [...document.querySelectorAll('#lvBody .loveeHead small')].map((s) => s.textContent),
        sorts: [...document.querySelectorAll('#lvSort .swap button')].map((b) => b.textContent),
        ranked: document.getElementById('lvBody').classList.contains('lvRank'),
        rows: document.querySelectorAll('#lvBody .lvRow, #lvBody .lvRow em').length,
        follow: f ? { text: f.textContent, pressed: f.getAttribute('aria-pressed'), h: r.height, w: r.width, bg: cs.backgroundColor, color: cs.color,
          hitW: hit ? hit.right - hit.left : r.width, hitH: hit ? hit.bottom - hit.top : r.height,
          beside: !!hr && r.left >= hr.right - 1 && Math.abs((r.top + r.bottom) / 2 - (hr.top + hr.bottom) / 2) < 12 } : null
      };
    });
    assert.ok(lovees.names.includes('tester_a') && lovees.names.includes('tester_b'), width + ': 러비 카드 ' + JSON.stringify(lovees.names));
    assert.deepEqual(lovees.sorts, ['팔로워 많은 순', '새로 온 순', '팔로우 중'], width + ': 러비 정렬 칩 3개');
    // #3060 A-4: 큰 순위 숫자를 빼고, [팔로우]는 이름 옆 28px 단추 · 누름 칸 44px · 팔로잉이면 회색
    assert.equal(lovees.ranked, false, width + ': 러비 목록에 순위 줄 없음');
    assert.equal(lovees.rows, 0, width + ': 러비 목록의 큰 순위 숫자 0');
    assert.ok(lovees.follow, width + ': 남의 러비 카드에 팔로우 단추');
    assert.equal(lovees.follow.text, '팔로우 중', width + ': 팔로잉 글자');
    assert.equal(lovees.follow.pressed, 'true', width + ': 팔로잉 상태');
    assert.ok(Math.abs(lovees.follow.h - 28) <= 0.6, width + ': 팔로우 보이는 높이 28px (' + lovees.follow.h + ')');
    assert.ok(lovees.follow.hitW >= 43.5 && lovees.follow.hitH >= 43.5, width + ': 팔로우 누름 칸 44px (' + lovees.follow.hitW.toFixed(0) + 'x' + lovees.follow.hitH.toFixed(0) + ')');
    assert.equal(lovees.follow.beside, true, width + ': 팔로우는 이름 줄 오른쪽 옆');
    assert.ok(lovees.counts.some((t) => t.includes('팔로워 1')), width + ': 팔로워 총계 공개 ' + JSON.stringify(lovees.counts));
    if (width === 390) {
      // 팔로우를 끄고 다시 켜기: 끈 쪽은 흰 바탕·검은 글, 켠 쪽은 회색
      await p.locator('#lvBody .cardFollow.smallFollow').first().click();
      await p.waitForFunction(() => { const b = document.querySelector('#lvBody .cardFollow.smallFollow'); return b && b.getAttribute('aria-pressed') === 'false' && b.textContent === '팔로우'; }, null, { timeout: 10000 });
      const off = await p.evaluate(() => { const b = document.querySelector('#lvBody .cardFollow.smallFollow'), cs = getComputedStyle(b); return { bg: cs.backgroundColor, color: cs.color, h: b.getBoundingClientRect().height }; });
      assert.equal(off.bg, 'rgb(255, 255, 255)', '팔로우 끈 단추는 흰 바탕');
      assert.ok(Math.abs(off.h - 28) <= 0.6, '팔로우 끈 단추도 높이 28px');
      await p.locator('#lvBody .cardFollow.smallFollow').first().click();
      await p.waitForFunction(() => { const b = document.querySelector('#lvBody .cardFollow.smallFollow'); return b && b.getAttribute('aria-pressed') === 'true' && b.textContent === '팔로우 중'; }, null, { timeout: 10000 });
    }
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
        // #3073: 언어 단추는 지구본 그림 + 읽기 이름(언어 · 한국어), 좀은 머리줄은 이름 글자를 숨긴다.
        const langBtn = await p.evaluate(() => { const b = document.getElementById('langGo'); return { globe: !!b?.querySelector('svg.langGlobe'), aria: b?.getAttribute('aria-label') || '', name: b?.querySelector('.langName')?.textContent || '' }; });
        assert.deepEqual(langBtn, { globe: true, aria: '언어 · 한국어', name: '한국어' }, width + ': 오른쪽 이웃은 언어 단추(지구본 그림·읽기 이름)');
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
      await p.waitForFunction(() => !document.getElementById('quickOut').hidden, null, { timeout: 5000 });
      // #3060 A-6: 두 칸 메뉴 — [내 러비] · [나가기], 44px, 화면 안, 넘침 0 (밤·정원)
      const quick = await p.evaluate(() => {
        const box = document.getElementById('quickOut');
        const one = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { text: el.textContent, w: r.width, h: r.height, left: r.left, right: r.right, opacity: cs.opacity, visibility: cs.visibility }; };
        const r = box.getBoundingClientRect();
        return { open: !box.hidden, me: document.getElementById('me').open, btns: [one(document.getElementById('quickMe')), one(document.getElementById('quickOutGo'))], box: { left: r.left, right: r.right }, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      assert.equal(quick.open, true, tag + ': 프로필을 누르면 두 칸 메뉴');
      assert.equal(quick.me, false, tag + ': 메뉴가 먼저 뜬다');
      assert.deepEqual(quick.btns.map((b) => b.text), ['내 러비', '나가기'], tag + ': 두 칸 메뉴 글자');
      for (const b of quick.btns) {
        assert.ok(b.w >= 44 && b.h >= 44, tag + ': 두 칸 메뉴 누름 칸 44px ' + b.text + ' ' + b.w.toFixed(0) + 'x' + b.h.toFixed(0));
        assert.ok(b.left >= -1 && b.right <= width + 1, tag + ': 두 칸 메뉴가 화면 안 ' + b.text);
        assert.equal(b.opacity, '1', tag + ': 두 칸 메뉴 보임 ' + b.text); assert.equal(b.visibility, 'visible', tag + ': 두 칸 메뉴 보임 ' + b.text);
      }
      assert.ok(quick.box.left >= -1 && quick.box.right <= width + 1 && quick.overflow <= 1, tag + ': 두 칸 메뉴 넘침 0');
      await p.locator('#quickMe').click();
      await p.waitForFunction(() => document.getElementById('me')?.open === true && document.getElementById('quickOut').hidden === true, null, { timeout: 5000 });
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
      // [나가기]: 두 칸 메뉴의 [나가기]로 바로 로그아웃한다(#3060 A-6)
      await p.locator('#meGo').click();
      await p.waitForFunction(() => !document.getElementById('quickOut').hidden && document.getElementById('quickOutGo').textContent === '나가기', null, { timeout: 5000 });
      await p.locator('#quickOutGo').click();
      await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
      await p.waitForFunction(() => location.pathname === '/v5/' && getComputedStyle(document.getElementById('homeLogin')).display !== 'none' && document.getElementById('quickOut').hidden, null, { timeout: 10000 });
      assert.equal(logouts(), logout0 + 2, tag + ': 두 칸 메뉴 [나가기]도 POST /auth/logout');
      assert.equal(await p.evaluate(() => fetch('/api/account').then((r) => r.status)), 401, tag + ': [나가기] 뒤 서버 로그인도 끝');
      assert.deepEqual(errors, [], tag + ': 오류 0');
      await ctx.close();
    }
  }
});

// #3060 A-1: 손님(로그인 안 한 사람)은 다른 러비의 목록을 못 본다 — 화면 잠금.
// 손님이 [순간]·[트리]·[러비]·사람 화면을 누르면 대문(첫 화면)에 그대로 두고 로그인 창을 띄운다.
// 대문·놀이 해 보기·예시 트리(러브트리 추천)·받은 공유 링크는 손님도 열린다.
// 손님 화면에서 남의 트리 목록을 부르지 않는다(서버 요청 0).
test('#3060 A-1 손님 잠금: 순간·트리·러비·사람 화면은 로그인 창만 띄우고 그대로 첫 화면에 둔다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE = 'share' + 'B'.repeat(20);
  const stamp = '2026-12-18T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, shares: { [SHARE]: { tree: { title: 'B 공개 트리', createdAt: stamp, moments: [{ id: 'b-m-1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '순간', startSeconds: 2, endSeconds: 8, createdAt: stamp }] }, share: { owner: { handle: 'tester_b' } } } } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const fails = [];
  for (const width of [390, 1366]) {
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme: 'dark', lang: 'ko' });
    try {
      // 손님 홈: 러브트리 추천(hero)이 보이고, 남의 트리 목록을 부르지 않는다.
      await go('/v5/');
      await p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
      await p.waitForFunction(() => { const h = document.querySelector('#todayHero h1'); return h && h.textContent.trim() && !document.getElementById('heroSlot').hidden; }, null, { timeout: 20000 });
      const home = await p.evaluate(() => ({ nick: Store.nick, hero: !document.getElementById('todayHero').hidden, pick: document.querySelector('#todayHero .pick').textContent, path: location.pathname }));
      if (home.nick !== '') fails.push([width, 'guest-home-nick', home.nick]);
      if (!home.hero || home.pick !== '러브트리 추천') fails.push([width, 'guest-home-hero', home]);
      // #3071: 불러오기 실패 안내는 손님 첫 화면에 잘못 뜨지 않는다(정상일 때는 숨어 있다).
      const failBox = await p.evaluate(() => ({ hidden: document.getElementById('loadFail')?.hidden !== false, shown: !!document.getElementById('loadFail') && document.getElementById('loadFail').getClientRects().length > 0 }));
      if (!failBox.hidden || failBox.shown) fails.push([width, 'guest-loadfail', failBox]);
      // 손님 요청: 남의 목록을 부르지 않는다 — /api/v5/lovees · /api/v5/plays?scope=public · /api/v5/discoveries · /api/v5/cups 를 부른 적이 없다.
      const called = server.calls.filter((c) => /^\/api\/v5\/(lovees|plays|discoveries|cups)$/.test(c.path));
      if (called.length) fails.push([width, 'guest-home-requests', called.map((c) => c.path)]);
      // 잠금 입구: 머리줄 메뉴 [순간]·[트리]·[러비] 를 누르면 첫 화면에 그대로 두고 로그인 창을 띄운다.
      for (const [doName, label] of [['browse', '순간'], ['trees', '트리'], ['lovees', '러비']]) {
        await p.evaluate(() => { const j = document.getElementById('join'); if (j.open) j.close(); });
        await p.locator('#menu [data-do="' + doName + '"]').click();
        await p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 }).catch(() => {});
        const state = await p.evaluate(() => ({ path: location.pathname, join: document.getElementById('join').open, nick: Store.nick, title: document.getElementById('joinName').textContent }));
        if (state.path !== '/v5/') fails.push([width, label + '-path', state.path]);
        if (!state.join) fails.push([width, label + '-login-dialog', state]);
        if (state.nick !== '') fails.push([width, label + '-nick', state.nick]);
        if (state.title !== '로그인') fails.push([width, label + '-title', state.title]);
        // 로그인 창: 두 단추 44px 이상 · 화면 밖으로 넘치지 않음 · 겹침 0.
        const fit = await p.evaluate(() => {
          const j = document.getElementById('join');
          const btns = [...j.querySelectorAll('.step.who button')];
          const box = j.getBoundingClientRect();
          const rects = btns.map((b) => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
          const overlap = rects.length === 2 ? Math.max(0, Math.min(rects[0].right, rects[1].right) - Math.max(rects[0].left, rects[1].left)) * Math.max(0, Math.min(rects[0].bottom, rects[1].bottom) - Math.max(rects[0].top, rects[1].top)) : -1;
          return { count: btns.length, small: rects.filter((r) => r.w < 44 || r.h < 44).length, overlap, overflow: document.documentElement.scrollWidth - innerWidth, dialogOverflow: Math.max(0, j.scrollWidth - j.clientWidth), inside: rects.every((r) => r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1) };
        });
        if (fit.count !== 2) fails.push([width, label + '-login-buttons', fit.count]);
        if (fit.small) fails.push([width, label + '-login-44px', fit]);
        if (fit.overlap !== 0) fails.push([width, label + '-login-overlap', fit.overlap]);
        if (fit.overflow > 1 || fit.dialogOverflow > 1) fails.push([width, label + '-login-overflow', fit]);
        if (!fit.inside) fails.push([width, label + '-login-outside', fit]);
      }
      // 주소로 바로 열어도(손님이 주소를 적어 넣어도) 첫 화면에 두고 로그인 창을 띄운다.
      for (const path of ['/v5/moments', '/v5/trees', '/v5/lovees', '/v5/p/karina']) {
        await go(path);
        await p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
        await p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 }).catch(() => {});
        const state = await p.evaluate(() => ({ path: location.pathname, join: document.getElementById('join').open, nick: Store.nick, myhome: !document.getElementById('myhome').hidden }));
        if (state.path !== '/v5/') fails.push([width, path + '-path', state.path]);
        if (!state.join) fails.push([width, path + '-login-dialog', state]);
        if (state.nick !== '') fails.push([width, path + '-nick', state.nick]);
        if (!state.myhome) fails.push([width, path + '-home', state]);
      }
      // 남의 트리 목록을 부르지 않는다 — 잠금 입구를 다 눌러도 목록 요청 0.
      const after = server.calls.filter((c) => /^\/api\/v5\/(lovees|plays|discoveries|cups)$/.test(c.path));
      if (after.length) fails.push([width, 'locked-requests', after.map((c) => c.path)]);
      // 대문은 손님도 열린다.
      await p.evaluate(() => { const j = document.getElementById('join'); if (j.open) j.close(); });
      await go('/v5/door');
      await p.waitForFunction(() => location.pathname === '/v5/door' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
      const door = await p.evaluate(() => ({ door: !document.getElementById('door').hidden, join: document.getElementById('join').open, nick: Store.nick }));
      if (!door.door || door.join || door.nick !== '') fails.push([width, 'door', door]);
      // 받은 공유 링크는 손님도 열린다.
      await go('/v5/tree?t=' + encodeURIComponent(SHARE));
      await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
      const shared = await p.evaluate(() => ({ path: location.pathname, join: document.getElementById('join').open, nick: Store.nick, tree: !!TreePage.tree }));
      if (shared.path !== '/v5/tree' || shared.join || !shared.tree) fails.push([width, 'shared-link', shared]);
      if (errors.length) fails.push([width, 'errors', errors.slice(0, 2)]);
    } finally { await ctx.close(); }
  }
  assert.deepEqual(fails, [], '손님 잠금 걸림: ' + JSON.stringify(fails));
});

test('#3044 후속 영상 재생 실패 조건(대문·둘러보기 릴): 예시 휴대폰과 순간 릴 재생이 거절돼도 페이지 오류 0 이고 화면이 남는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await playMe(browser, server.origin, 'subject-a', 1366);
  const { p } = dev;
  await p.evaluate(() => account.save({ name: 'Fail Tree', skin: 'mind', moments: [
    { momentKey: 'fail-m-1', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: 'first', memo: '', shape: '하트', vertical: false, videoTitle: '' },
    { momentKey: 'fail-m-2', id: 'dQw4w9WgXcQ', start: 6, hit: 7, end: 9, whole: false, out: false, note: 'second', memo: '', shape: '하트', vertical: false, videoTitle: '' }
  ] }));
  // 1) 대문: 예시 휴대폰 재생이 거절돼도 예시 자리가 남는다.
  await p.goto(server.origin + '/v5/door', { waitUntil: 'load' });
  await p.waitForFunction(() => !!document.getElementById('door')?.shadowRoot?.querySelector('#piles .pile'), null, { timeout: 20000 });
  await p.evaluate(() => { const yt = (window.__yt = window.__yt || {}); yt.fail = true; yt.failCode = 150; });
  await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => !!document.getElementById('door').shadowRoot.querySelector('#piles .pile')), true, '대문: 재생이 막혀도 예시 자리가 남는다');
  // 2) 순간 릴: 거절된 영상은 건너뛰고 다음으로 간다(화면이 남는다).
  await p.goto(server.origin + '/v5/moments', { waitUntil: 'load' });
  await p.waitForFunction(() => document.getElementById('reel') && !document.getElementById('reel').hidden, null, { timeout: 20000 });
  await p.evaluate(() => { const yt = (window.__yt = window.__yt || {}); yt.fail = true; yt.failCode = 150; });
  await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => !document.getElementById('reel').hidden), true, '감상: 재생이 막혀도 화면이 남는다');
  await p.locator('#rlDown').click();
  await p.waitForTimeout(400);
  assert.deepEqual(dev.errors, [], '대문·릴: 재생 실패 조건 페이지 오류 0');
  await dev.ctx.close();
});

test('#3067 새 계정으로 로그인해도 v5 홈 본문이 있다 — 트리 0개 빈 홈 안내와 빈 화면 아님', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  // subject-b 는 트리가 0개인 새 계정이다(새 가입 계정과 같은 상태: 트리·순간 0).
  const { p, errors } = await device(browser, server.origin, { as: 'subject-b' });
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && !document.getElementById('myhome').hidden, null, { timeout: 20000 });
  const st = await p.evaluate(() => ({
    nick: Store.nick,
    trees: (Store.trees || []).length,
    failHidden: document.getElementById('loadFail')?.hidden !== false,
    emptyShown: !document.getElementById('empty').hidden,
    paste: document.querySelector('#empty .paste input')?.getAttribute('placeholder') || '',
    text: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    bodyLen: (document.body.innerText || '').trim().length
  }));
  assert.equal(st.nick, 'tester_b');
  assert.equal(st.trees, 0, '새 계정은 트리 0개');
  assert.equal(st.failHidden, true, '정상일 때는 실패 안내가 숨어 있다');
  assert.equal(st.emptyShown, true, '트리 0개 첫 화면 안내가 보인다');
  assert.ok(st.bodyLen > 20, `빈 화면이 아니다 — 본문 ${st.bodyLen}자: ${st.text}`);
  assert.deepEqual(errors, [], '오류 0');
});

test('#3067 /api/account 가 502 로 실패하면 v5 는 빈 화면 대신 다시 시도·로그인 안내를 보여 준다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, fail: (path) => (path === '/api/account' ? 502 : 0) });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors } = await page(browser, server.origin);
  await p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await p.waitForFunction(() => {
    const box = document.getElementById('loadFail');
    return !!box && box.hidden === false && document.documentElement.classList.contains('up');
  }, null, { timeout: 20000 });
  const st = await p.evaluate(() => {
    const box = document.getElementById('loadFail');
    const retry = document.getElementById('loadFailRetry');
    const login = document.getElementById('loadFailLogin');
    const vis = (el) => !!el && el.getClientRects().length > 0;
    return {
      hidden: box.hidden,
      title: box.querySelector('h1')?.textContent || '',
      body: box.querySelector('p')?.textContent || '',
      retryText: retry?.textContent || '', retryVisible: vis(retry),
      loginText: login?.textContent || '', loginVisible: vis(login), loginHref: login?.getAttribute('href') || '',
      bodyLen: (document.body.innerText || '').trim().length,
      apiCalls: window.__calls || 0
    };
  });
  assert.equal(st.hidden, false);
  assert.match(st.title, /불러오지 못했어요/);
  assert.ok(st.body.length > 10, '안내 문장이 있다');
  assert.equal(st.retryVisible, true, '다시 시도 단추가 보인다');
  assert.match(st.retryText, /다시 시도/);
  assert.equal(st.loginVisible, true, '로그인 안내가 보인다');
  assert.match(st.loginText, /로그인/);
  assert.match(st.loginHref, /^\/auth\/login\?next=/, '로그인 화면으로 가는 길');
  assert.ok(st.bodyLen > 20, `빈 화면이 아니다 — 본문 ${st.bodyLen}자`);
  // 다시 시도를 누르면 페이지를 다시 연다(서버가 살아나면 그대로 홈이 뜬다).
  const beforeUrl = p.url();
  await Promise.all([p.waitForLoadState('load'), p.locator('#loadFailRetry').click()]);
  assert.ok(p.url().startsWith(server.origin + '/v5/'), '다시 시도는 이 화면을 다시 연다: ' + beforeUrl.slice(0, 60));
  // 홈(#door/#myhome)은 숨겨진 채 안내만 앞에 선다.
  assert.equal(await p.evaluate(() => document.getElementById('loadFail')?.hidden === false || document.getElementById('myhome')?.hidden !== false), true);
  assert.deepEqual(errors, [], '오류 0');
});

// #3075: 러비 목록(/v5/lovees) — 열자마자 '불러오는 중'을 보이고, 대문 목록(catalog)을 기다리지 않고
// /api/v5/lovees 를 바로 부른다. 느린 조건에서 첫 표시 시간을 잰다.
test('#3075 러비 목록: /v5/·/v51/ 모두 불러오는 중 표시를 먼저 보이고 대문 목록을 기다리지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_A = 'share' + 'A'.repeat(20), SHARE_B = 'share' + 'B'.repeat(20);
  const arrivals = [];
  let loveesDelay = 120, followsDelay = 900, browseDelay = 900;
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    moments: [
      { id: 'm1', videoId: VIDEO, shareId: SHARE_A, treeTitle: '내 공개 트리', title: '에스파 카리나 무대', note: '내 한마디', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_a' } },
      { id: 'm2', videoId: VIDEO, shareId: SHARE_B, treeTitle: '남의 공개 트리', title: '리센느 원이 직캠', note: '좋아', startSeconds: 6, endSeconds: 14, owner: { handle: 'tester_b' } }
    ],
    delay: (path) => {
      const now = Date.now();
      if (path === '/api/v5/lovees') { arrivals.push(['lovees', now]); return loveesDelay; }
      if (path === '/api/community/people') { arrivals.push(['people', now]); return browseDelay; }
      if (path === '/api/public/moments') { arrivals.push(['moments', now]); return browseDelay; }
      if (path === '/api/community/me/follows') { arrivals.push(['follows', now]); return followsDelay; }
      if (/^\/api\/community\/shares\//.test(path)) return 900;
      return 0;
    }
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const stamp = '2026-12-20T00:00:00.000Z';
  const seed = async (subjectId, id, title) => {
    const m = (n, parentId) => ({ id: id + '-m' + n, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '순간 ' + n, note: '한마디', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId });
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: '나', title, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments: [m(1, null), m(2, id + '-m1')] }] }, expectedRevision: 0, clientKey: 'seed-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
  };
  await seed('subject-a', 'treeA', '내 공개 트리');
  await seed('subject-b', 'treeB', '남의 공개 트리');
  await server.publish({ subjectId: 'subject-a', treeId: 'treeA', shareId: SHARE_A });
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  const dev = await device(browser, server.origin, { width: 1280 });
  const { p } = dev;
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await p.waitForTimeout(300);
  const t0 = Date.now();
  await p.locator('#menu [data-do=lovees]').click();
  // 1) 열자마자 불러오는 중 표시
  await p.waitForFunction(() => { const b = document.getElementById('lvBody'); return b && !!b.querySelector('.lvLoading') && b.textContent.trim().length > 0; }, null, { timeout: 3000, polling: 'raf' });
  const seenLoading = Date.now() - t0;
  // 2) 대문 목록이 오기 전에 러비 카드가 먼저 그려진다.
  await p.waitForFunction(() => document.querySelectorAll('#lvBody .loveeCard2').length >= 2, null, { timeout: 5000, polling: 'raf' });
  const seenCards = Date.now() - t0;
  assert.ok(seenLoading < 700, '불러오는 중 표시가 먼저 보인다 — ' + seenLoading + 'ms');
  assert.ok(seenCards < 800, '러비 카드가 대문 목록(900ms)을 기다리지 않는다 — ' + seenCards + 'ms');
  const loveesAt = arrivals.find(([name]) => name === 'lovees')?.[1] || 0;
  assert.ok(loveesAt && loveesAt - t0 < 700, '/api/v5/lovees 를 바로 부른다 — ' + (loveesAt - t0) + 'ms');
  // 3) 대문 목록이 도착하면 덮개 그림이 채워진다.
  await p.waitForFunction(() => document.querySelectorAll('#lvBody .loveeCovers').length >= 2, null, { timeout: 8000, polling: 'raf' });
  const cards = await p.evaluate(() => [...document.querySelectorAll('#lvBody .loveeCard2 b')].map((b) => b.textContent));
  assert.ok(cards.includes('tester_a') && cards.includes('tester_b'), '러비 목록 카드 — ' + JSON.stringify(cards));
  assert.deepEqual(dev.errors, [], '러비 목록 페이지 오류 0');
  await dev.ctx.close();
  // #3075: /v51/ 러비 목록도 같은 고침 — 불러오는 중 표시, 늦게 오는 목록 뒤 다시 그려도 찾기 칸 글자·커서·조합과 누른 팔로우 상태를 지킨다.
  loveesDelay = 1500; followsDelay = 300; browseDelay = 3000; arrivals.length = 0;
  const dev51 = await device(browser, server.origin, { width: 1280 });
  const q = dev51.p;
  const seenResp = { lovees: false, follows: false, people: false, moments: false };
  q.on('response', (r) => { try { const path = new URL(r.url()).pathname; if (path === '/api/v5/lovees') seenResp.lovees = true; else if (path === '/api/community/me/follows') seenResp.follows = true; else if (path === '/api/community/people') seenResp.people = true; else if (path === '/api/public/moments') seenResp.moments = true; } catch {} });
  await q.goto(server.origin + '/v51/lovees', { waitUntil: 'load' });
  await q.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await q.waitForFunction(() => { const b = document.getElementById('lvBody'); return b && !!b.querySelector('.lvLoading') && b.textContent.trim().length > 0; }, null, { timeout: 4000, polling: 'raf' });
  // 찾기 칸에 한글 조합 중인 글자를 넣어 둔다.
  await q.evaluate(() => {
    const i = document.getElementById('lvWords'); i.focus(); i.value = '터'; i.setSelectionRange(1, 1);
    window.__lvInput = { blurred: false, compEnded: false };
    i.addEventListener('blur', () => { window.__lvInput.blurred = true; });
    i.addEventListener('compositionend', () => { window.__lvInput.compEnded = true; });
    i.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '터' }));
    i.dispatchEvent(new InputEvent('input', { bubbles: true, data: '터', inputType: 'insertCompositionText', isComposing: true }));
  });
  for (let i = 0; i < 120 && !(seenResp.lovees && seenResp.follows); i += 1) await q.waitForTimeout(50);
  await q.waitForTimeout(150);
  const mid = await q.evaluate(() => { const i = document.getElementById('lvWords'); return { focused: document.activeElement === i, value: i.value, start: i.selectionStart, end: i.selectionEnd, ...window.__lvInput }; });
  assert.equal(mid.focused, true, '5.1: 다시 그려도 찾기 칸에 초점이 남는다');
  assert.equal(mid.value, '터', '5.1: 다시 그려도 찾기 칸에 쓴 글자가 남는다');
  assert.deepEqual([mid.start, mid.end], [1, 1], '5.1: 커서 자리가 남는다');
  assert.equal(mid.blurred, false, '5.1: 다시 그려도 초점이 빠지지 않는다');
  assert.equal(mid.compEnded, false, '5.1: 다시 그려도 한글 조합이 끊기지 않는다');
  // 찾기 글을 지우고 팔로우를 누른 뒤, 늦게 오는 대문 목록으로 다시 그려져도 누른 상태가 남는다.
  await q.evaluate(() => { const i = document.getElementById('lvWords'); i.value = ''; i.setSelectionRange(0, 0); i.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' })); });
  await q.waitForFunction(() => document.querySelectorAll('#lvBody .loveeCard2').length >= 2, null, { timeout: 6000, polling: 'raf' });
  await q.locator('#lvBody .cardFollow[data-who="tester_b"]').click();
  await q.waitForFunction(() => document.querySelector('#lvBody .cardFollow[data-who="tester_b"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 6000 });
  for (let i = 0; i < 140 && !(seenResp.people && seenResp.moments); i += 1) await q.waitForTimeout(50);
  await q.waitForFunction(() => document.querySelectorAll('#lvBody .loveeCovers').length >= 2, null, { timeout: 8000, polling: 'raf' });
  const after = await q.evaluate(() => ({
    pressed: document.querySelector('#lvBody .cardFollow[data-who="tester_b"]')?.getAttribute('aria-pressed'),
    rail: [...document.querySelectorAll('#lvFollowing .rail .lfDot')].map((x) => x.textContent.trim()),
    cards: [...document.querySelectorAll('#lvBody .loveeCard2 b')].map((x) => x.textContent)
  }));
  assert.equal(after.pressed, 'true', '5.1: 늦게 온 목록으로 다시 그려도 누른 팔로우가 남는다');
  assert.ok(after.rail.some((t) => t.includes('tester_b')), '5.1: 팔로우한 러비 줄에도 남는다 — ' + JSON.stringify(after.rail));
  assert.ok(after.cards.includes('tester_a') && after.cards.includes('tester_b'), '5.1: 러비 카드 둘 — ' + JSON.stringify(after.cards));
  assert.deepEqual(dev51.errors, [], '5.1 러비 목록 페이지 오류 0');
  await dev51.ctx.close();
});

// #3075: v5 불러오기 실패 안내의 로그인 단추 — 돌아올 자리(?lang 포함)는 이 탭에 적어 두고,
// 공용 로그인이 받는 next 는 /v5/ 만 보낸다(종전에는 ?lang=pt 가 붙어 next 검사에서 떨어져 /v41/ 로 갔다).
test('#3075 v5 불러오기 실패 안내의 로그인 단추: ?lang 자리를 탭에 적고 next 는 /v5/ 로 보낸다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, fail: (path) => (path === '/api/account' ? 502 : 0) });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  let loginReq = '';
  const { p, errors } = await page(browser, server.origin);
  await p.route('**/auth/login**', (route) => { loginReq = route.request().url(); return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>login</title>' }); });
  await p.goto(server.origin + '/v5/?lang=pt', { waitUntil: 'load' });
  await p.waitForFunction(() => { const box = document.getElementById('loadFail'); return !!box && box.hidden === false && document.documentElement.classList.contains('up'); }, null, { timeout: 20000 });
  const href = await p.evaluate(() => document.getElementById('loadFailLogin')?.getAttribute('href') || '');
  assert.equal(href, '/auth/login?next=%2Fv5%2F%3Flang%3Dpt&lang=pt', '로그인 길에 지금 언어를 싣는다');
  await p.locator('#loadFailLogin').click();
  await p.waitForFunction(() => location.pathname === '/auth/login', null, { timeout: 8000 });
  for (let i = 0; i < 50 && !loginReq; i += 1) await p.waitForTimeout(50);
  assert.ok(loginReq.includes('/auth/login?next=%2Fv5%2F%3Flang%3Dpt&lang=pt'), '공용 로그인으로 가는 주소 — ' + loginReq.slice(0, 90));
  assert.equal(await p.evaluate(() => sessionStorage.getItem('lt5.next')), '/v5/?lang=pt', '돌아올 주소(?lang 포함)를 이 탭에 적는다');
  assert.deepEqual(errors, [], '불러오기 실패·로그인 단추 페이지 오류 0');

});

// #3063 M1: 러브트리 5.1 미리 보기 — 머리줄·프로필 메뉴·로그인 홈·손님 첫 화면 골격.
// v6.17(112번) 모양: 맨 위 바로 재생 없음 · 줄마다 이유 한 줄 · 나를 위한 순간 · [내 영상] 트리 묶음 → 순간.
// 지킬 것: 손님 잠금(#3070) · 프로필 두 칸 메뉴 · 불러오기 실패 안내(#3067) · 판 고르기 · 4.1로 가기 · 로그아웃.
// 1366·390 넘침 0 · 누름 칸 44px · 콘솔 오류 0 · 여섯 말 화면.
test('#3063 M1 5.1 홈: 손님 첫 화면 골격·잠금, 로그인 홈 이유 줄·나를 위한 순간·내 영상 트리 묶음→순간, 두 칸 메뉴·로그아웃·4.1·불러오기 실패·여섯 말', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE = 'share' + 'B'.repeat(20);
  const B_VIDEO = 'bbbbbbbbbbb';
  const stamp = '2026-12-18T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, moments: [
    { id: 'feed-m-1', shareId: SHARE, videoId: B_VIDEO, startSeconds: 1, endSeconds: 5, treeTitle: 'Public tree', owner: { handle: 'tester_b' }, title: 'public clip', note: 'live clip', createdAt: stamp }
  ] });
  const browser = await launchBrowser();
  let failServer = null;
  t.after(async () => { if (failServer) await failServer.close(); await browser.close(); await server.close(); });
  // B 의 공개 트리: 팔로우(4.1 규칙은 공개 트리가 있어야 한다)와 여섯 말 화면의 B 자기 트리로 쓴다.
  const bCookie = { cookie: 'lt5test=subject-b', 'content-type': 'application/json' };
  const ws = await (await fetch(server.origin + '/api/workspace?features=bound-writes', { headers: bCookie })).json();
  const bMoments = ['b-moment-0001', 'b-moment-0002'].map((id, i) => ({ id, parentId: i ? 'b-moment-0001' : null, title: 'B clip ' + (i + 1), note: '', emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=' + VIDEO, relation: '', links: [], createdAt: stamp, startSeconds: 1 + i * 5, endSeconds: 5 + i * 5 }));
  const bTree = { id: crypto.randomUUID(), subject: 'B tree', title: 'B public tree', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: bMoments };
  assert.equal((await fetch(server.origin + '/api/workspace', { method: 'PUT', headers: bCookie, body: JSON.stringify({ state: { version: 1, trees: [bTree], prefs: {} }, expectedRevision: ws.revision, clientKey: 'seed-b-m1', expectedSubject: ws.subject }) })).status, 200);
  await server.publish({ subjectId: 'subject-b', treeId: bTree.id, shareId: SHARE });
  const pressables = (p, rootSel) => p.evaluate((rootSel) => {
    const root = document.querySelector(rootSel); if (!root) return ['no-root'];
    const hit = (el) => {
      const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rt = r.right, bt = r.bottom;
      for (const ps of ['::before', '::after']) {
        const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
        const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
        const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
        if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rt = Math.max(rt, r.right - R);
        if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) bt = Math.max(bt, r.bottom - B);
      }
      return { w: rt - l, h: bt - tp };
    };
    const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
    return [...root.querySelectorAll('button, a, input, select, textarea, [role=button]')]
      .filter((e) => vis(e) && !e.closest('[hidden]') && e.type !== 'hidden' && !e.disabled)
      .map((e) => ({ id: e.id || (String(e.className || '') + ':' + e.textContent.trim().slice(0, 12)), ...hit(e) }))
      .filter((b) => b.w < 43.6 || b.h < 43.6).map((b) => b.id + ' ' + b.w.toFixed(1) + 'x' + b.h.toFixed(1));
  }, rootSel);
  const listCalls = () => server.calls.filter((c) => /^\/api\/(community\/people|public\/moments)$/.test(c.path) || /^\/api\/v5\/(lovees|plays|discoveries|cups)$/.test(c.path));

  // ---------- 1) 손님 첫 화면은 골격만: hero · 러브트리 추천 다섯 놀이 · 손님 잠금(#3070) · 대문 ----------
  const g = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  await g.go('/v51/');
  await g.p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === '' && !!document.getElementById('door').shadowRoot?.querySelector('#playGrid .playCard'), null, { timeout: 20000 });
  const guestVis = (p) => p.evaluate(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
    // #3063: 5.1 의 손님 첫 화면은 대문(그림자 안)이다. 배너 홈은 로그인했지만 트리가 없는 사람에게 선다.
    const door = document.getElementById('door'), root = door.shadowRoot;
    return {
      path: location.pathname, nick: Store.nick, front: vis(door) && door.classList.contains('front'), hero: vis(document.getElementById('todayHero')), pick: root.querySelector('#trees h2')?.textContent.trim() || '',
      homeMode: vis(document.getElementById('homeMode')), personal: vis(document.getElementById('personalVideos')),
      resume: vis(document.getElementById('resume')), plays: root.querySelectorAll('#playGrid .playCard').length, mast: vis(root.querySelector('#mast')),
      laneHot: !!document.getElementById('laneHot'), 
      ver: [...document.querySelectorAll('#homeTop .verSwitch a[data-ver]')].map((a) => a.dataset.ver).join(','),
      to41: document.querySelector('#homeTop a[data-to41]')?.getAttribute('href') || '',
      overflow: document.documentElement.scrollWidth - innerWidth,
      flowOverflow: door.scrollWidth - door.clientWidth,
      headerOverflow: document.getElementById('homeTop').scrollWidth - document.getElementById('homeTop').clientWidth
    };
  });
  const gWide = await guestVis(g.p);
  assert.equal(gWide.path, '/v51/', '손님 첫 화면은 /v51/');
  assert.equal(gWide.nick, '', '손님');
  assert.deepEqual([gWide.front, gWide.hero, gWide.mast], [true, false, false], '손님 첫 화면은 사이트 머리줄 아래의 대문이다');
  assert.match(gWide.pick, /^러브트리 추천/, '추천 트리라고 보인다');
  assert.equal(gWide.homeMode, false, '손님 첫 화면에는 [둘러보기·내 영상] 이 없다');
  assert.equal(gWide.personal, false, '손님에게 내 영상 칸 없음');
  assert.equal(gWide.resume, false, '손님 첫 화면에 바로 재생 없음');
  assert.equal(gWide.plays, 6, '같이 놀아요: 분류마다 놀이 하나');
  assert.equal(gWide.laneHot, false, '손님에게 인기(hot) 줄 없음');
  assert.equal(gWide.ver, '41,5,51', '판 고르기 알약 셋');
  assert.match(gWide.to41, /^\/v41\/\?lang=ko$/, '4.1 로 가기 링크');
  assert.ok(gWide.overflow <= 1 && gWide.flowOverflow <= 1 && gWide.headerOverflow <= 1, '손님 1366 넘침 0 — ' + JSON.stringify([gWide.overflow, gWide.flowOverflow, gWide.headerOverflow]));
  const gTight = await pressables(g.p, '#homeTop');      // 대문 안의 누름 칸은 door 파일의 시험이 너비마다 본다
  assert.deepEqual(gTight, [], '손님 1366 누름 칸 44px: ' + JSON.stringify(gTight));
  await g.p.setViewportSize({ width: 390, height: 844 }); await g.p.waitForTimeout(200);
  const gNarrow = await guestVis(g.p);
  assert.equal(gNarrow.front, true, '손님 390 대문 보임');
  assert.equal(gNarrow.homeMode, false); assert.equal(gNarrow.personal, false); assert.equal(gNarrow.plays, 6);
  assert.ok(gNarrow.overflow <= 1 && gNarrow.flowOverflow <= 1 && gNarrow.headerOverflow <= 1, '손님 390 넘침 0 — ' + JSON.stringify([gNarrow.overflow, gNarrow.flowOverflow, gNarrow.headerOverflow]));
  const gTightNarrow = await pressables(g.p, '#homeTop');
  assert.deepEqual(gTightNarrow, [], '손님 390 누름 칸 44px: ' + JSON.stringify(gTightNarrow));
  // 머리줄 메뉴 [순간]·[트리]·[러비] 는 손님을 잠그고 첫 화면에 둔 채 로그인 창만 띄운다.
  // #3094 묶음 ㄴ: 휴대폰 아래 메뉴는 다섯이라 [순간]·[러비]는 [트리] 안에 있다 — 390 은 [트리], 1366 은 셋 다 누른다.
  for (const [doName, label, width] of [['trees', '트리 390', 390], ['browse', '순간', 1366], ['trees', '트리', 1366], ['lovees', '러비', 1366]]) {
    await g.p.evaluate(() => { const j = document.getElementById('join'); if (j.open) j.close(); });
    await g.p.setViewportSize({ width, height: 844 });
    await g.p.locator('#menu [data-do="' + doName + '"]').click();
    await g.p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 }).catch(() => {});
    const s = await g.p.evaluate(() => ({ path: location.pathname, join: document.getElementById('join').open, nick: Store.nick, title: document.getElementById('joinName').textContent, myhome: !document.getElementById('myhome').hidden }));
    assert.deepEqual([s.path, s.join, s.nick, s.title, s.myhome], ['/v51/', true, '', '로그인', true], '손님 잠금 ' + label + ': ' + JSON.stringify(s));
  }
  await g.p.setViewportSize({ width: 390, height: 844 });
  // 주소로 직접 열어도 /v51/ 첫 화면에 두고 로그인 창을 띄운다.
  await g.p.evaluate(() => { const j = document.getElementById('join'); if (j.open) j.close(); });
  await g.go('/v51/moments');
  await g.p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await g.p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 }).catch(() => {});
  const gLock = await g.p.evaluate(() => ({ path: location.pathname, join: document.getElementById('join').open, nick: Store.nick, myhome: !document.getElementById('myhome').hidden }));
  assert.deepEqual([gLock.path, gLock.join, gLock.nick, gLock.myhome], ['/v51/', true, '', true], '직접 주소 손님 잠금: ' + JSON.stringify(gLock));
  // 대문 /v51/door 도 열리고 로고는 /v51/ 로 돌아온다.
  await g.p.evaluate(() => { const j = document.getElementById('join'); if (j.open) j.close(); });
  await g.go('/v51/door');
  await g.p.waitForFunction(() => location.pathname === '/v51/door' && document.documentElement.classList.contains('up') && !!document.getElementById('door')?.shadowRoot?.querySelector('#mast .logo'), null, { timeout: 20000 });
  const gDoor = await g.p.evaluate(() => {
    const root = document.getElementById('door').shadowRoot;
    return { path: location.pathname, logo: root.querySelector('#mast .logo')?.getAttribute('href'), join: document.getElementById('join').open, nick: Store.nick, ver: [...root.querySelectorAll('#mast .verSwitch a[data-ver]')].map((a) => a.dataset.ver).join(','), overflow: document.documentElement.scrollWidth - innerWidth };
  });
  assert.deepEqual([gDoor.path, gDoor.logo, gDoor.join, gDoor.nick, gDoor.ver], ['/v51/door', '/v51/', false, '', '41,5,51'], '5.1 대문: ' + JSON.stringify(gDoor));
  assert.ok(gDoor.overflow <= 1, '대문 390 넘침 0: ' + gDoor.overflow);
  assert.deepEqual(listCalls(), [], '손님 홈·잠금은 공개 목록을 부르지 않는다: ' + JSON.stringify(listCalls().map((c) => c.path)));
  assert.deepEqual(g.errors, [], '손님 화면 콘솔 오류 0: ' + g.errors.join(' / '));
  await g.ctx.close();

  // ---------- 2) 로그인 홈(A): 맨 위 바로 재생 없음 · 이유 줄 · 팔로우한 트리 · 나를 위한 순간 · 프로필 두 칸 메뉴 · 4.1 · 390 · 내 영상 ----------
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p, errors } = dev;
  const ownKey = await p.evaluate(async ({ VIDEO }) => (await account.save({ name: 'Mine tree', skin: 'mind', moments: [
    { momentKey: 'm1', id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: 'clip one', memo: '', shape: '하트', vertical: false, videoTitle: 'KARINA stage' },
    { momentKey: 'm2', id: VIDEO, start: 6, hit: 7, end: 9, whole: false, out: false, note: 'clip two', memo: 'note one', shape: '하트', vertical: false, videoTitle: 'second clip' }
  ] })).key, { VIDEO });
  assert.ok(ownKey, '내 트리 저장');
  assert.deepEqual((await p.evaluate(() => account.follow('tester_b', true))).map((f) => f.who), ['tester_b'], 'B 를 팔로우');
  await dev.go('/v51/');
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick === 'tester_a' && !document.getElementById('laneTrees').hidden, null, { timeout: 20000 });
  await p.waitForFunction(() => !document.getElementById('laneFresh').hidden && !document.getElementById('laneForYou').hidden && document.querySelectorAll('#laneForYou .cardGrid > *').length > 0, null, { timeout: 10000 });
  const home = await p.evaluate(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
    const el = (id) => document.getElementById(id);
    const lanes = [...document.querySelectorAll('#flow .lane')].map((x) => ({ id: x.id, shown: vis(x), why: (x.querySelector('.laneWhy')?.textContent || '').trim(), whyShown: vis(x.querySelector('.laneWhy')), cards: x.querySelectorAll('.rail > *, .cardGrid > *, .plays > *').length }));
    return {
      path: location.pathname, nick: Store.nick, trees: Store.trees.length,
      resumeHidden: el('resume').hidden, resumeDisplay: getComputedStyle(el('resume')).display,
      homeModeShown: vis(el('homeMode')), homeModeHidden: el('homeMode').hidden,
      homeModeBtns: [...el('homeMode').querySelectorAll('button')].map((b) => ({ t: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), h: b.getBoundingClientRect().height })),
      lanes, treeNames: [...document.querySelectorAll('#laneTrees .treeCard strong')].map((x) => x.textContent.trim()),
      freshNames: [...document.querySelectorAll('#laneFresh .treeCard strong')].map((x) => x.textContent.trim()),
      forYouLines: [...document.querySelectorAll('#laneForYou .momentCard strong')].map((x) => x.textContent.trim()),
      forYouCols: getComputedStyle(document.querySelector('#laneForYou .cardGrid')).gridTemplateColumns.split(' ').filter(Boolean).length,
      laneHot: !!el('laneHot'),
      overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: el('flow').scrollWidth - el('flow').clientWidth, headerOverflow: el('homeTop').scrollWidth - el('homeTop').clientWidth
    };
  });
  assert.deepEqual([home.path, home.nick, home.trees], ['/v51/', 'tester_a', 1], '로그인 홈');
  assert.equal(home.resumeHidden, true, '맨 위 바로 재생 없음(hidden)');
  assert.equal(home.resumeDisplay, 'none', '맨 위 바로 재생 없음(display none)');
  assert.equal(home.homeModeShown, true, '로그인 홈 [둘러보기·내 영상] 보임');
  assert.equal(home.homeModeHidden, false);
  assert.deepEqual(home.homeModeBtns.map((b) => b.t), ['둘러보기', '내 영상'], '홈 모드 두 칸');
  assert.deepEqual(home.homeModeBtns.map((b) => b.pressed), ['true', 'false'], '기본은 둘러보기');
  for (const b of home.homeModeBtns) assert.ok(b.h >= 44, '홈 모드 누름 칸 44px: ' + b.t + ' ' + b.h.toFixed(1));
  assert.equal(home.laneHot, false, '서버에 없는 인기(hot) 줄 없음');
  const shownLanes = home.lanes.filter((l) => l.shown);
  assert.deepEqual(shownLanes.map((l) => l.id), ['laneTaste', 'laneTrees', 'laneRecent', 'laneFresh', 'laneForYou', 'lanePlay'], '보여 줄 자료가 있는 줄만 순서대로');
  for (const l of shownLanes) {
    // 취향에 맞는 남의 순간이 아직 없으면 '내 취향' 줄에는 고치는 단추와 안내 한 줄만 있다.
    if (l.id !== 'laneTaste') assert.ok(l.cards > 0, l.id + ' 자료 카드 있음');
    assert.ok(l.why.length > 0, l.id + ' 이유 한 줄');
    assert.equal(l.whyShown, true, l.id + ' 이유 줄 보임');
  }
  const whyOf = Object.fromEntries(home.lanes.map((l) => [l.id, l]));
  assert.equal(whyOf.laneTaste.why, '내 취향에 맞는 다른 러비의 순간이 아직 없어요');
  assert.equal(whyOf.laneTrees.why, '내가 만든 트리');
  assert.equal(whyOf.laneRecent.why, '내가 최근에 담은 순간');
  assert.equal(whyOf.laneFresh.why, '팔로우한 러비가 새로 담은 트리');
  assert.equal(whyOf.laneForYou.why, '에스파 카리나 순간을 많이 담아서, 비슷한 순간 6 · 새로운 순간 4 로 섞었어요', '나를 위한 순간 이유(사람 이름)');
  assert.equal(whyOf.lanePlay.why, '처음 해 보기 좋은 러브트리 추천 다섯 놀이');
  for (const id of ['laneGot', 'laneUnplanted']) assert.equal(whyOf[id].shown, false, id + ' 자료 없으면 숨김');
  assert.deepEqual(home.treeNames, ['Mine tree'], '내 트리 실제 자료');
  assert.deepEqual(home.freshNames, ['Public tree'], '팔로우한 공개 트리 실제 자료');
  assert.deepEqual(home.forYouLines, ['live clip'], '나를 위한 순간 실제 공개 순간');
  assert.equal(home.forYouCols, 4, '나를 위한 순간 1366 넷 칸');
  assert.ok(home.overflow <= 1 && home.flowOverflow <= 1 && home.headerOverflow <= 1, '로그인 1366 넘침 0 — ' + JSON.stringify([home.overflow, home.flowOverflow, home.headerOverflow]));
  const homeTight = [...await pressables(p, '#homeTop'), ...await pressables(p, '#flow')];
  assert.deepEqual(homeTight, [], '로그인 1366 누름 칸 44px: ' + JSON.stringify(homeTight));
  // 프로필 두 칸 메뉴: [내 러비] · [나가기], 44px, 안쪽 [내 러비] 는 로그아웃 단추가 있는 내 창
  await p.locator('#meGo').click();
  await p.waitForFunction(() => !document.getElementById('quickOut').hidden, null, { timeout: 5000 });
  const quick = await p.evaluate(() => ({ me: document.getElementById('me').open, buttons: [...document.querySelectorAll('#quickOut button')].map((b) => ({ t: b.textContent.trim(), w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height })) }));
  assert.equal(quick.me, false, '프로필 먼저 두 칸 메뉴');
  assert.deepEqual(quick.buttons.map((b) => b.t), ['내 러비', '나가기'], '두 칸 메뉴 글자');
  for (const b of quick.buttons) assert.ok(b.w >= 44 && b.h >= 44, '두 칸 메뉴 44px: ' + b.t + ' ' + b.w.toFixed(1) + 'x' + b.h.toFixed(1));
  assert.deepEqual(await pressables(p, '#quickOut'), [], '두 칸 메뉴 누름 칸 44px');
  await p.locator('#quickMe').click();
  await p.waitForFunction(() => document.getElementById('me')?.open === true && document.getElementById('quickOut').hidden === true, null, { timeout: 5000 });
  const meBox = await p.evaluate(() => { const el = document.getElementById('leave'), r = el.getBoundingClientRect(); return { open: document.getElementById('me').open, text: el.textContent.trim(), w: r.width, h: r.height }; });
  assert.equal(meBox.open, true); assert.equal(meBox.text, '로그아웃'); assert.ok(meBox.w >= 44 && meBox.h >= 44, '로그아웃 단추 44px');
  await p.evaluate(() => { const d = document.getElementById('me'); if (d.open) d.close(); });
  // 4.1 로 가기: 누르면 지금 말을 붙여 4.1 주소로 간다.
  await p.route('**/v41/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>41</title>' }));
  // #3094 묶음 ㄴ: 회원의 4.1 로 가기는 머리줄에서 내 메뉴 안으로 옮겼다(두 번 누름).
  await p.locator('#meGo').click();
  await Promise.all([p.waitForURL(/\/v41\/\?lang=ko$/, { timeout: 10000, waitUntil: 'load' }), p.locator('#mine a[data-to41]').click()]);
  assert.equal(await p.evaluate(() => location.pathname + location.search), '/v41/?lang=ko', '4.1 로 가기 주소');
  await p.unroute('**/v41/**');
  await dev.go('/v51/');
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick === 'tester_a' && !document.getElementById('laneTrees').hidden && !document.getElementById('laneForYou').hidden, null, { timeout: 20000 });
  // 390: 넘침 0 · 누름 칸 44px · 나를 위한 순간 두 칸.
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(250);
  const narrow = await p.evaluate(() => {
    const el = (id) => document.getElementById(id), vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    const lanes = [...document.querySelectorAll('#flow .lane')].filter(vis).map((x) => ({ id: x.id, cards: x.querySelectorAll('.rail > *, .cardGrid > *, .plays > *').length, why: (x.querySelector('.laneWhy')?.textContent || '').trim(), whyShown: vis(x.querySelector('.laneWhy')) }));
    return {
      overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: el('flow').scrollWidth - el('flow').clientWidth, headerOverflow: el('homeTop').scrollWidth - el('homeTop').clientWidth,
      homeMode: el('homeMode').hidden === false && vis(el('homeMode')), btns: [...el('homeMode').querySelectorAll('button')].map((b) => b.getBoundingClientRect().height),
      cols: getComputedStyle(document.querySelector('#laneForYou .cardGrid')).gridTemplateColumns.split(' ').filter(Boolean).length, lanes,
      laneHot: !!el('laneHot'), overflowX: document.querySelector('#laneForYou .cardGrid').scrollWidth - document.querySelector('#laneForYou .cardGrid').clientWidth
    };
  });
  assert.ok(narrow.overflow <= 1 && narrow.flowOverflow <= 1 && narrow.headerOverflow <= 1, '로그인 390 넘침 0 — ' + JSON.stringify([narrow.overflow, narrow.flowOverflow, narrow.headerOverflow]));
  assert.equal(narrow.homeMode, true, '390 홈 모드 보임');
  assert.ok(narrow.btns.every((h) => h >= 44), '390 홈 모드 44px: ' + JSON.stringify(narrow.btns));
  assert.equal(narrow.cols, 2, '나를 위한 순간 390 두 칸');
  assert.ok(narrow.overflowX <= 1, '나를 위한 순간 칸 넘침 0: ' + narrow.overflowX);
  assert.deepEqual(narrow.lanes.map((l) => l.id), ['laneTaste', 'laneTrees', 'laneRecent', 'laneFresh', 'laneForYou', 'lanePlay']);
  for (const l of narrow.lanes) assert.ok((l.cards > 0 || l.id === 'laneTaste') && l.why.length > 0 && l.whyShown, '390 줄 이유·카드: ' + JSON.stringify(l));
  assert.deepEqual(await pressables(p, '#flow'), [], '로그인 390 누름 칸 44px');
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(200);
  // ---------- 3) [내 영상]: 기본 트리 묶음 → 순간 전부 → 트리별 → 둘러보기 ----------
  await p.locator('#homeMode button[data-view="mine"]').click();
  await p.waitForFunction(() => !document.getElementById('personalVideos').hidden && !!document.querySelector('#personalVideos .libraryGrid.trees .treeCard'), null, { timeout: 5000 });
  const libTrees = await p.evaluate(() => {
    const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    const grid = document.querySelector('.libraryGrid');
    return {
      personal: document.getElementById('flow').classList.contains('personal'),
      flowChildren: [...document.getElementById('flow').children].filter(vis).map((e) => e.id),
      count: document.querySelector('.libraryCount')?.textContent.trim(), gridTrees: grid?.classList.contains('trees'),
      cards: [...document.querySelectorAll('.libraryGrid .treeCard strong')].map((x) => x.textContent.trim()), branches: document.querySelectorAll('.libraryGrid .branch').length,
      mode: document.querySelector('.libraryTools button')?.textContent.trim(), homeModePressed: [...document.querySelectorAll('#homeMode button')].map((b) => b.getAttribute('aria-pressed')),
      overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: document.getElementById('flow').scrollWidth - document.getElementById('flow').clientWidth,
      cols: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length
    };
  });
  assert.equal(libTrees.personal, true, '내 영상 모드');
  assert.deepEqual(libTrees.flowChildren, ['homeMode', 'personalVideos'], '내 영상에서는 홈 모드와 내 영상만 보임');
  assert.equal(libTrees.count, '내 트리 1 · 누르면 그 트리가 열려요', '기본은 트리 묶음 안내');
  assert.equal(libTrees.gridTrees, true, '기본 트리 묶음 격자');
  assert.deepEqual(libTrees.cards, ['Mine tree'], '내 트리 묶음 실제 자료');
  assert.equal(libTrees.branches, 0, '내 영상 트리 묶음에는 담기 + 없음');
  assert.equal(libTrees.mode, '순간 전부', '트리 묶음에서 순간 전부로 바꾸는 단추');
  assert.deepEqual(libTrees.homeModePressed, ['false', 'true']);
  assert.equal(libTrees.cols, 4, '내 영상 트리 묶음 1366 넷 칸');
  assert.ok(libTrees.overflow <= 1 && libTrees.flowOverflow <= 1, '내 영상 1366 넘침 0 — ' + JSON.stringify([libTrees.overflow, libTrees.flowOverflow]));
  assert.deepEqual(await pressables(p, '#flow'), [], '내 영상 트리 묶음 누름 칸 44px');
  await p.locator('.libraryTools button').click();
  await p.waitForFunction(() => document.querySelectorAll('#personalVideos .libraryItem').length === 2, null, { timeout: 5000 });
  const libFlat = await p.evaluate(() => {
    const grid = document.querySelector('.libraryGrid'), vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    return {
      count: document.querySelector('.libraryCount')?.textContent.trim(), gridTrees: grid.classList.contains('trees'), items: document.querySelectorAll('#personalVideos .libraryItem').length,
      text: [...document.querySelectorAll('#personalVideos .libraryItem')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()).join(' | '),
      mode: document.querySelector('.libraryTools button')?.textContent.trim(), cols: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length,
      overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: document.getElementById('flow').scrollWidth - document.getElementById('flow').clientWidth,
      emptyShown: vis(document.querySelector('#personalVideos .libraryCount'))
    };
  });
  assert.equal(libFlat.count, '보관한 순간 2', '순간 전부 개수');
  assert.equal(libFlat.gridTrees, false, '순간 전부는 트리 묶음 격자 아님');
  assert.equal(libFlat.items, 2, '내 순간 둘');
  assert.match(libFlat.text, /Mine tree/, '순간 카드에 트리 이름');
  assert.match(libFlat.text, /clip one/); assert.match(libFlat.text, /clip two/); assert.match(libFlat.text, /note one/, '메모 표시');
  assert.equal(libFlat.mode, '트리별', '순간 전부에서 트리별로 되돌리는 단추');
  assert.equal(libFlat.cols, 2, '순간 전부 1366 두 칸');
  assert.ok(libFlat.overflow <= 1 && libFlat.flowOverflow <= 1, '순간 전부 1366 넘침 0 — ' + JSON.stringify([libFlat.overflow, libFlat.flowOverflow]));
  assert.deepEqual(await pressables(p, '#flow'), [], '순간 전부 누름 칸 44px');
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(200);
  const libNarrow = await p.evaluate(() => { const grid = document.querySelector('.libraryGrid'); return { overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: document.getElementById('flow').scrollWidth - document.getElementById('flow').clientWidth, cols: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length }; });
  assert.ok(libNarrow.overflow <= 1 && libNarrow.flowOverflow <= 1, '순간 전부 390 넘침 0 — ' + JSON.stringify(libNarrow));
  assert.equal(libNarrow.cols, 1, '순간 전부 390 한 칸');
  assert.deepEqual(await pressables(p, '#flow'), [], '내 영상 390 누름 칸 44px');
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(200);
  await p.locator('.libraryTools button').click();
  await p.waitForFunction(() => document.querySelector('.libraryGrid')?.classList.contains('trees') && !!document.querySelector('#personalVideos .libraryGrid.trees .treeCard'), null, { timeout: 5000 });
  assert.equal(await p.locator('.libraryTools button').textContent(), '순간 전부', '다시 트리 묶음');
  await p.locator('#homeMode button[data-view="browse"]').click();
  await p.waitForFunction(() => !document.getElementById('flow').classList.contains('personal') && document.getElementById('personalVideos').hidden && !document.getElementById('laneTrees').hidden, null, { timeout: 5000 });
  const backBrowse = await p.evaluate(() => ({ hostHidden: document.getElementById('personalVideos').hidden, personal: document.getElementById('flow').classList.contains('personal'), laneTrees: !document.getElementById('laneTrees').hidden, pressed: [...document.querySelectorAll('#homeMode button')].map((b) => b.getAttribute('aria-pressed')) }));
  assert.deepEqual(backBrowse, { hostHidden: true, personal: false, laneTrees: true, pressed: ['true', 'false'] }, '둘러보기로 돌아오면 로그인 홈');
  // ---------- 4) [나가기]: POST /auth/logout 뒤 /v51/ 손님 첫 화면으로 ----------
  const out0 = server.calls.filter((c) => c.path === '/auth/logout').length;
  await p.locator('#meGo').click();
  await p.waitForFunction(() => !document.getElementById('quickOut').hidden, null, { timeout: 5000 });
  await p.locator('#quickOutGo').click();
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '' && location.pathname === '/v51/' && document.documentElement.classList.contains('up') && getComputedStyle(document.getElementById('homeLogin')).display !== 'none', null, { timeout: 20000 });
  await p.waitForFunction(() => { const d = document.getElementById('door'); return !d.hidden && d.classList.contains('front') && !!d.shadowRoot?.querySelector('#playGrid .playCard'); }, null, { timeout: 20000 });
  const gone = await p.evaluate(() => ({ path: location.pathname, nick: Store.nick, front: document.getElementById('door').classList.contains('front'), pick: document.getElementById('door').shadowRoot.querySelector('#trees h2').textContent.trim(), homeMode: getComputedStyle(document.getElementById('homeMode')).display, quickHidden: document.getElementById('quickOut').hidden, meDisplay: getComputedStyle(document.getElementById('meGo')).display }));
  assert.equal(gone.path, '/v51/', '로그아웃 뒤 /v51/ 손님 첫 화면');
  assert.equal(gone.nick, ''); assert.equal(gone.front, true); assert.match(gone.pick, /^러브트리 추천/);
  assert.equal(gone.homeMode, 'none'); assert.equal(gone.quickHidden, true); assert.equal(gone.meDisplay, 'none');
  assert.equal(server.calls.filter((c) => c.path === '/auth/logout').length, out0 + 1, '[나가기]는 POST /auth/logout');
  assert.equal(await p.evaluate(() => fetch('/api/account').then((r) => r.status)), 401, '로그아웃 뒤 서버 로그인 완료');
  assert.deepEqual(errors, [], '로그인 홈·내 영상 콘솔 오류 0: ' + errors.join(' / '));
  await dev.ctx.close();

  // ---------- 5) 여섯 말 화면: B 계정의 ASCII 자료로 1366·390 넘침 0 · 누름 칸 44px · 코드에 박힌 한글 0 ----------
  const devB = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  const pB = devB.p;
  for (const lang of LANGS5) {
    await devB.go('/v51/?lang=' + lang);
    await pB.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === 'tester_b' && !document.getElementById('laneTrees').hidden, null, { timeout: 20000 });
    await pB.waitForFunction(() => !document.getElementById('laneForYou').hidden && document.querySelectorAll('#laneForYou .cardGrid > *').length > 0, null, { timeout: 10000 });
    const wide = await pB.evaluate(() => {
      const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
      const el = (id) => document.getElementById(id);
      const lanes = [...document.querySelectorAll('#flow .lane')].map((x) => ({ id: x.id, shown: vis(x), why: (x.querySelector('.laneWhy')?.textContent || '').trim(), whyShown: vis(x.querySelector('.laneWhy')), cards: x.querySelectorAll('.rail > *, .cardGrid > *, .plays > *').length }));
      return {
        lang: document.documentElement.lang, path: location.pathname,
        overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: el('flow').scrollWidth - el('flow').clientWidth, headerOverflow: el('homeTop').scrollWidth - el('homeTop').clientWidth,
        resume: getComputedStyle(el('resume')).display, homeMode: vis(el('homeMode')), homeModeBtns: [...el('homeMode').querySelectorAll('button')].map((b) => b.getBoundingClientRect().height),
        lanes, laneHot: !!el('laneHot'), forYouCols: getComputedStyle(document.querySelector('#laneForYou .cardGrid')).gridTemplateColumns.split(' ').filter(Boolean).length,
        forYouWhy: (document.querySelector('#laneForYou .laneWhy')?.textContent || '').trim(), forYouCards: document.querySelectorAll('#laneForYou .cardGrid > *').length
      };
    });
    const tag = lang + ' 1366';
    assert.equal(wide.lang, lang === 'pt' ? 'pt-BR' : lang, tag + ': 화면 말');
    assert.equal(wide.path, '/v51/', tag + ': /v51/');
    assert.equal(wide.resume, 'none', tag + ': 바로 재생 없음');
    assert.equal(wide.homeMode, true, tag + ': 홈 모드 보임');
    assert.ok(wide.homeModeBtns.every((h) => h >= 44), tag + ': 홈 모드 44px');
    assert.equal(wide.laneHot, false, tag + ': 인기 줄 없음');
    assert.ok(wide.overflow <= 1 && wide.flowOverflow <= 1 && wide.headerOverflow <= 1, tag + ' 넘침 0 — ' + JSON.stringify([wide.overflow, wide.flowOverflow, wide.headerOverflow]));
    const shown = wide.lanes.filter((l) => l.shown);
    assert.deepEqual(shown.map((l) => l.id), ['laneTaste', 'laneTrees', 'laneRecent', 'laneForYou', 'lanePlay'], tag + ': 자료 있는 줄만(팔로우 없음 → laneFresh 숨김)');
    for (const l of shown) assert.ok((l.cards > 0 || l.id === 'laneTaste') && l.why.length > 0 && l.whyShown, tag + ' 줄 이유 한 줄: ' + JSON.stringify(l));
    assert.ok(wide.forYouCards > 0 && wide.forYouWhy.length > 0, tag + ': 나를 위한 순간 이유·카드');
    assert.equal(wide.forYouCols, 4, tag + ': 나를 위한 순간 넷 칸');
    if (lang !== 'ko') {
      const hl = await hangulLeft(pB);
      assert.deepEqual(hl.left, [], tag + ': 코드에 박힌 한글 0 (번역 대기 ' + hl.pending.length + '개)');
    }
    assert.deepEqual(await pressables(pB, '#flow'), [], tag + ' 누름 칸 44px');
    await pB.setViewportSize({ width: 390, height: 844 }); await pB.waitForTimeout(180);
    const narrow = await pB.evaluate(() => {
      const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
      const el = (id) => document.getElementById(id);
      return {
        overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: el('flow').scrollWidth - el('flow').clientWidth, headerOverflow: el('homeTop').scrollWidth - el('homeTop').clientWidth,
        homeMode: el('homeMode').hidden === false && vis(el('homeMode')), homeModeBtns: [...el('homeMode').querySelectorAll('button')].map((b) => b.getBoundingClientRect().height),
        forYouCols: getComputedStyle(document.querySelector('#laneForYou .cardGrid')).gridTemplateColumns.split(' ').filter(Boolean).length,
        lanes: [...document.querySelectorAll('#flow .lane')].filter(vis).map((x) => ({ id: x.id, why: (x.querySelector('.laneWhy')?.textContent || '').trim(), whyShown: vis(x.querySelector('.laneWhy')), cards: x.querySelectorAll('.rail > *, .cardGrid > *, .plays > *').length }))
      };
    });
    const tagN = lang + ' 390';
    assert.ok(narrow.overflow <= 1 && narrow.flowOverflow <= 1 && narrow.headerOverflow <= 1, tagN + ' 넘침 0 — ' + JSON.stringify([narrow.overflow, narrow.flowOverflow, narrow.headerOverflow]));
    assert.equal(narrow.homeMode, true, tagN + ': 홈 모드 보임');
    assert.ok(narrow.homeModeBtns.every((h) => h >= 44), tagN + ': 홈 모드 44px: ' + JSON.stringify(narrow.homeModeBtns));
    assert.equal(narrow.forYouCols, 2, tagN + ': 나를 위한 순간 두 칸');
    assert.deepEqual(narrow.lanes.map((l) => l.id), ['laneTaste', 'laneTrees', 'laneRecent', 'laneForYou', 'lanePlay'], tagN + ': 줄');
    // 취향이 아직 없는 사람의 '내 취향' 줄에는 고르는 단추와 안내 한 줄만 있다.
    for (const l of narrow.lanes) assert.ok((l.cards > 0 || l.id === 'laneTaste') && l.why.length > 0 && l.whyShown, tagN + ' 줄 이유: ' + JSON.stringify(l));
    assert.deepEqual(await pressables(pB, '#flow'), [], tagN + ' 누름 칸 44px');
    // 내 영상도 이 말 화면에서 넘침 0·44px (새 문구는 ko 에만 있어 한국어로 대신 보이는 것은 번역 대기)
    await pB.locator('#homeMode button[data-view="mine"]').click();
    await pB.waitForFunction(() => !document.getElementById('personalVideos').hidden && !!document.querySelector('#personalVideos .libraryGrid.trees .treeCard'), null, { timeout: 5000 });
    const lib = await pB.evaluate(() => ({ text: document.getElementById('personalVideos').innerText || '', overflow: document.documentElement.scrollWidth - innerWidth, flowOverflow: document.getElementById('flow').scrollWidth - document.getElementById('flow').clientWidth, cards: document.querySelectorAll('#personalVideos .libraryGrid.trees .treeCard').length, hasRawKey: /libraryMyTrees|libraryAllMoments|myVideos/.test(document.getElementById('personalVideos').innerText || '') }));
    assert.ok(lib.cards >= 1, tagN + ': 내 영상 트리 묶음');
    assert.equal(lib.hasRawKey, false, tagN + ': 사전 열쇠 이름이 그대로 나오지 않는다');
    assert.ok(lib.overflow <= 1 && lib.flowOverflow <= 1, tagN + ' 내 영상 넘침 0 — ' + JSON.stringify([lib.overflow, lib.flowOverflow]));
    assert.deepEqual(await pressables(pB, '#flow'), [], tagN + ' 내 영상 누름 칸 44px');
    await pB.setViewportSize({ width: 1366, height: 900 }); await pB.waitForTimeout(150);
    await pB.locator('#homeMode button[data-view="browse"]').click();
    await pB.waitForFunction(() => !document.getElementById('flow').classList.contains('personal') && !document.getElementById('laneTrees').hidden, null, { timeout: 5000 });
  }
  assert.deepEqual(devB.errors, [], '여섯 말 화면 콘솔 오류 0: ' + devB.errors.join(' / '));
  await devB.ctx.close();

  // ---------- 6) #3067 불러오기 실패 안내는 /v51/ 에서도 다시 시도·로그인 안내를 보여 준다 ----------
  failServer = await startV5Server({ root: SITE, fail: (path) => (path === '/api/account' ? 502 : 0) });
  const fp = await page(browser, failServer.origin, { width: 1366, lang: 'ko' });
  await fp.go('/v51/');
  await fp.p.waitForFunction(() => { const b = document.getElementById('loadFail'); return !!b && b.hidden === false && document.documentElement.classList.contains('up'); }, null, { timeout: 20000 });
  const fail = await fp.p.evaluate(() => {
    const box = document.getElementById('loadFail'), retry = document.getElementById('loadFailRetry'), login = document.getElementById('loadFailLogin');
    const vis = (el) => !!el && el.getClientRects().length > 0;
    let next = ''; try { next = new URL(login?.getAttribute('href') || '/', location.origin).searchParams.get('next') || ''; } catch {}
    return { hidden: box.hidden, title: box.querySelector('h1')?.textContent || '', body: box.querySelector('p')?.textContent || '', retry: retry?.textContent || '', retryShown: vis(retry), login: login?.textContent || '', loginShown: vis(login), next, overflow: document.documentElement.scrollWidth - innerWidth };
  });
  assert.equal(fail.hidden, false, '/v51/ 불러오기 실패 안내 보임');
  assert.match(fail.title, /불러오지 못했어요/); assert.ok(fail.body.length > 10); assert.match(fail.retry, /다시 시도/); assert.equal(fail.retryShown, true); assert.match(fail.login, /로그인/); assert.equal(fail.loginShown, true);
  assert.equal(fail.next, '/v51/?lang=ko', '실패 안내 로그인 링크가 /v51/ 로 돌아온다');
  assert.ok(fail.overflow <= 1, '실패 안내 넘침 0');
  assert.deepEqual(await pressables(fp.p, '#loadFail'), [], '실패 안내 누름 칸 44px');
  assert.deepEqual(fp.errors, [], '실패 안내 콘솔 오류 0: ' + fp.errors.join(' / '));
  await fp.ctx.close();
  await failServer.close(); failServer = null;
});

// #3063 M2: 러브트리 5.1 순간 카드 목록·검색·거르기 / 넘겨 보는 릴 나누기 / 트리 목록 정렬·접근성.
// 지킬 것: 손님 잠금(#3070)은 /v51/reel·/v51/trees 와 검색 화면에도 적용 · 카드→릴→목록 복귀 · 서버 자료만 · 1366·390 넘침 0 · 누름 칸 44px · 콘솔 오류 0 · 여섯 말 화면.
test('#3063 M2 5.1 목록·릴·트리: 손님 잠금, 순간 카드 목록(검색·팔로우·랜덤)→릴→목록, 트리 목록(정렬·검색·팔로우), 1366·390·여섯 말', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE_B = 'share' + 'M'.repeat(20);
  const SHARE_C = 'share' + 'N'.repeat(20);
  const stamp = '2026-12-18T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, moments: [
    { id: 'fb-1', shareId: SHARE_B, videoId: VIDEO, startSeconds: 1, endSeconds: 5, treeTitle: 'Moment tree B', owner: { handle: 'tester_b' }, title: 'Alpha clip', note: 'first moment', createdAt: stamp },
    { id: 'fb-2', shareId: SHARE_B, videoId: VIDEO, startSeconds: 6, endSeconds: 10, treeTitle: 'Moment tree B', owner: { handle: 'tester_b' }, title: 'Beta clip', note: 'second moment', createdAt: stamp },
    { id: 'fc-1', shareId: SHARE_C, videoId: VIDEO, startSeconds: 1, endSeconds: 5, treeTitle: 'Moment tree C', owner: { handle: 'tester_c' }, title: 'Gamma clip', note: 'gamma moment', createdAt: stamp }
  ] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // B 의 공개 트리: 팔로우(4.1 규칙은 공개 트리가 있어야 한다)를 쓸 수 있게 둔다.
  const bCookie = { cookie: 'lt5test=subject-b', 'content-type': 'application/json' };
  const ws = await (await fetch(server.origin + '/api/workspace?features=bound-writes', { headers: bCookie })).json();
  const bMoments = ['bm2-00000001', 'bm2-00000002'].map((id, i) => ({ id, parentId: i ? 'bm2-00000001' : null, title: 'B clip ' + (i + 1), note: '', emotion: '', date: '2026-12-18', url: 'https://www.youtube.com/watch?v=' + VIDEO, relation: '', links: [], createdAt: stamp, startSeconds: 1 + i * 5, endSeconds: 5 + i * 5 }));
  const bTree = { id: crypto.randomUUID(), subject: 'B tree', title: 'Moment tree B', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: bMoments };
  assert.equal((await fetch(server.origin + '/api/workspace', { method: 'PUT', headers: bCookie, body: JSON.stringify({ state: { version: 1, trees: [bTree], prefs: {} }, expectedRevision: ws.revision, clientKey: 'seed-b-m2', expectedSubject: ws.subject }) })).status, 200);
  await server.publish({ subjectId: 'subject-b', treeId: bTree.id, shareId: SHARE_B });
  const pressables = (p, rootSel) => p.evaluate((rootSel) => {
    const root = document.querySelector(rootSel); if (!root) return ['no-root'];
    const hit = (el) => {
      const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rt = r.right, bt = r.bottom;
      for (const ps of ['::before', '::after']) {
        const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
        const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
        const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
        if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rt = Math.max(rt, r.right - R);
        if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) bt = Math.max(bt, r.bottom - B);
      }
      return { w: rt - l, h: bt - tp };
    };
    const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
    return [...root.querySelectorAll('button, a, input, select, textarea, [role=button]')]
      .filter((e) => vis(e) && !e.closest('[hidden]') && e.type !== 'hidden' && !e.disabled)
      .map((e) => ({ id: e.id || (String(e.className || '') + ':' + e.textContent.trim().slice(0, 12)), ...hit(e) }))
      .filter((b) => b.w < 43.6 || b.h < 43.6).map((b) => b.id + ' ' + b.w.toFixed(1) + 'x' + b.h.toFixed(1));
  }, rootSel);

  // ---------- 1) 손님 잠금(#3070): /v51/moments(검색 포함) · /v51/reel · /v51/trees 모두 /v51/ 로 돌아가 로그인 창 ----------
  const g = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  for (const path of ['/v51/moments', '/v51/reel', '/v51/trees']) {
    await g.go(path);
    await g.p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await g.p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 }).catch(() => {});
    const lock = await g.p.evaluate(() => ({ path: location.pathname, join: document.getElementById('join').open, nick: Store.nick, myhome: !document.getElementById('myhome').hidden }));
    assert.deepEqual([lock.path, lock.join, lock.nick, lock.myhome], ['/v51/', true, '', true], '손님 잠금 ' + path + ': ' + JSON.stringify(lock));
    await g.p.evaluate(() => { const j = document.getElementById('join'); if (j.open) j.close(); });
  }
  assert.deepEqual(g.errors, [], '손님 콘솔 오류 0: ' + g.errors.join(' / '));
  await g.ctx.close();

  // ---------- 2) 순간 카드 목록: 카드 모양·검색·팔로우 거르기·정렬 버튼·랜덤 → 릴 → 목록 복귀 ----------
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p, errors } = dev;
  assert.deepEqual((await p.evaluate(() => account.follow('tester_b', true))).map((f) => f.who), ['tester_b'], 'B 를 팔로우');
  await dev.go('/v51/moments');
  await p.waitForFunction(() => !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length === 3, null, { timeout: 20000 });
  const mm = await p.evaluate(() => {
    const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
    const cards = [...document.querySelectorAll('#mmGrid .mCard')];
    return {
      path: location.pathname, count: cards.length,
      pics: cards.filter((c) => (c.querySelector('.vPic img')?.getAttribute('src') || '').includes('i.ytimg.com')).length,
      bars: cards.filter((c) => !!c.querySelector('.mBar')).length,
      lines: cards.map((c) => c.querySelector('strong')?.textContent || ''), trees: cards.map((c) => c.querySelector('small')?.textContent || ''),
      sorts: [...document.querySelectorAll('#mmChips .mmSort button')].map((b) => ({ t: b.textContent, pressed: b.getAttribute('aria-pressed') })),
      random: vis(document.getElementById('mmRandom')) && !document.getElementById('mmRandom').disabled, follow: vis(document.getElementById('mmWho')),
      search: vis(document.getElementById('mmFind')), placeholder: document.getElementById('mmFind')?.placeholder || '', ariaLabel: document.getElementById('mmFind')?.getAttribute('aria-label') || '',
      lang: document.querySelector('#mmChips .mmSort')?.getAttribute('aria-label') || '',
      overflow: document.documentElement.scrollWidth - innerWidth, pageOverflow: document.getElementById('moments').scrollWidth - document.getElementById('moments').clientWidth,
      cols: getComputedStyle(document.getElementById('mmGrid')).gridTemplateColumns.split(' ').filter(Boolean).length
    };
  });
  assert.equal(mm.path, '/v51/moments', '순간 카드 목록 주소');
  assert.equal(mm.count, 3, '공개 순간 카드 셋');
  assert.equal(mm.pics, 3, '카드마다 유튜브 썸네일');
  assert.equal(mm.bars, 3, '카드마다 얇은 재생바');
  assert.deepEqual(mm.lines, ['first moment', 'second moment', 'gamma moment'], '카드 한 줄 = 한마디');
  assert.deepEqual(mm.trees, ['Moment tree B', 'Moment tree B', 'Moment tree C'], '카드 작은 글 = 트리 이름');
  assert.deepEqual(mm.sorts.map((s) => s.t), ['인기', '새로', '다시 피어난'], '정렬 셋');
  assert.deepEqual(mm.sorts.map((s) => s.pressed), ['true', 'false', 'false'], '기본 인기');
  assert.equal(mm.lang, '정렬', '정렬 묶음 읽기 이름');
  assert.equal(mm.follow, true, '팔로우 거르기 단추');
  assert.equal(mm.random, true, '랜덤 보기 단추');
  assert.equal(mm.search, true, '검색칸');
  assert.equal(mm.placeholder, '검색', '검색칸 안내'); assert.equal(mm.ariaLabel, '검색', '검색칸 읽기 이름');
  assert.equal(mm.cols, 4, '순간 카드 1366 넷 칸');
  assert.ok(mm.overflow <= 1 && mm.pageOverflow <= 1, '순간 목록 1366 넘침 0 — ' + JSON.stringify([mm.overflow, mm.pageOverflow]));
  assert.deepEqual(await pressables(p, '#moments'), [], '순간 목록 1366 누름 칸 44px');
  // 검색: 한마디·트리 이름으로 찾고, 없으면 안내 한 줄
  await p.locator('#mmFind').fill('gamma');
  await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length === 1, null, { timeout: 5000 });
  assert.equal(await p.locator('#mmGrid .mCard strong').first().textContent(), 'gamma moment', '검색 결과');
  await p.locator('#mmFind').fill('zzzz');
  await p.waitForFunction(() => document.getElementById('mmNone').hidden === false && document.querySelectorAll('#mmGrid .mCard').length === 0, null, { timeout: 5000 });
  assert.equal(await p.locator('#mmNone').textContent(), '찾은 것이 없어요', '검색 결과 없음 안내');
  await p.locator('#mmFind').fill('');
  await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length === 3, null, { timeout: 5000 });
  // 팔로우 거르기([모두] 안): 팔로우한 러비의 순간만
  await p.locator('#mmWho').click(); await p.locator('.siftMenu .siftItem[data-k="follow"]').click();
  await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length === 2 && document.getElementById('mmWho').textContent === '팔로우한 러비', null, { timeout: 5000 });
  assert.deepEqual(await p.locator('#mmGrid .mCard small').allTextContents(), ['Moment tree B', 'Moment tree B'], '팔로우 거르기');
  await p.locator('#mmWho').click(); await p.locator('.siftMenu .siftItem[data-k="all"]').click();
  await p.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length === 3 && document.getElementById('mmWho').textContent === '모두', null, { timeout: 5000 });
  // 정렬 단추: 누르면 눌림 표시가 옮겨 간다
  await p.locator('#mmChips .mmSort button[data-k="new"]').click();
  await p.waitForFunction(() => document.querySelector('#mmChips .mmSort button[data-k="new"]').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  await p.locator('#mmChips .mmSort button[data-k="hot"]').click();
  // 랜덤 보기 → 릴(차례 표시 = 랜덤 보기) → 목록 단추로 되돌아온다
  await p.locator('#mmRandom').click();
  await p.waitForFunction(() => location.pathname === '/v51/reel' && !document.getElementById('reel').hidden && document.getElementById('rlRange').textContent.trim() === '랜덤 보기', null, { timeout: 15000 });
  assert.equal(await p.locator('#rlGrid').textContent(), '목록', '릴의 목록 단추');
  assert.deepEqual(await pressables(p, '#reel #rlTop'), [], '릴 1366 머리줄 누름 칸 44px');
  await p.locator('#rlGrid').click();
  await p.waitForFunction(() => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length === 3, null, { timeout: 10000 });
  // 카드를 누르면 그 순간부터 릴 → 목록 단추로 그 카드 목록에 돌아온다
  await p.locator('#mmGrid .mCard').nth(1).click();
  await p.waitForFunction(() => location.pathname === '/v51/reel' && !document.getElementById('reel').hidden && document.getElementById('rlRange').textContent.trim() === '순간', null, { timeout: 15000 });
  await p.locator('#rlGrid').click();
  await p.waitForFunction(() => location.pathname === '/v51/moments' && !document.getElementById('moments').hidden && !!document.querySelector('#mmGrid .mCard'), null, { timeout: 10000 });

  // ---------- 3) 트리 목록: 정렬 셋·검색·개수·팔로우 단추·390 ----------
  await dev.go('/v51/trees');
  await p.waitForFunction(() => !document.getElementById('treesPage').hidden && document.querySelectorAll('#trBody .cover').length === 2, null, { timeout: 20000 });
  const trees = await p.evaluate(() => {
    const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
    const cards = [...document.querySelectorAll('#trBody .cover')];
    return {
      path: location.pathname, count: cards.length,
      names: cards.map((c) => c.querySelector('.vCard strong')?.textContent || ''),
      subs: cards.map((c) => c.querySelector('.vCard small')?.textContent || ''),
      piles: cards.filter((c) => !!c.querySelector('.cover > .vCard.pile') && getComputedStyle(c.querySelector('.vPic'), '::before').content !== 'none').length,
      pics: cards.filter((c) => (c.querySelector('.vPic img')?.getAttribute('src') || '').includes('i.ytimg.com')).length,
      sorts: [...document.querySelectorAll('#trSort .swap button')].map((b) => ({ t: b.textContent, pressed: b.getAttribute('aria-pressed') })),
      follows: [...document.querySelectorAll('#trBody .cardFollow')].map((b) => ({ who: b.dataset.who, t: b.textContent, pressed: b.getAttribute('aria-pressed') })),
      search: vis(document.getElementById('trSearch')), placeholder: document.getElementById('trSearch')?.placeholder || '', ariaLabel: document.getElementById('trSearch')?.getAttribute('aria-label') || '',
      countText: document.getElementById('trCount')?.textContent || '',
      overflow: document.documentElement.scrollWidth - innerWidth, pageOverflow: document.getElementById('treesPage').scrollWidth - document.getElementById('treesPage').clientWidth,
      cols: getComputedStyle(document.getElementById('trBody')).gridTemplateColumns.split(' ').filter(Boolean).length
    };
  });
  assert.equal(trees.path, '/v51/trees', '트리 목록 주소');
  assert.equal(trees.count, 2, '공개 트리 둘');
  assert.deepEqual(trees.names, ['Moment tree B', 'Moment tree C'], '트리 이름');
  assert.deepEqual(trees.subs, ['순간 2', '순간 1'], '트리 카드 순간 수');
  assert.equal(trees.piles, 2, '트리 카드는 겹친 더미 모양');
  assert.equal(trees.pics, 2, '트리 카드 썸네일');
  assert.deepEqual(trees.sorts.map((s) => s.t), ['인기', '새로', '다시 피어난'], '트리 정렬 셋');
  assert.deepEqual(trees.sorts.map((s) => s.pressed), ['true', 'false', 'false'], '트리 기본 인기');
  assert.deepEqual(trees.follows.map((f) => f.who), ['tester_b', 'tester_c'], '트리 카드 팔로우 단추');
  assert.equal(trees.follows[0].pressed, 'true', '이미 팔로우한 러비');
  assert.equal(trees.follows[0].t, '팔로우 중');
  assert.equal(trees.search, true, '트리 검색칸'); assert.equal(trees.placeholder, '검색'); assert.equal(trees.ariaLabel, '검색');
  assert.equal(trees.countText, '트리 2', '트리 개수');
  assert.equal(trees.cols, 4, '트리 카드 1366 넷 칸');
  assert.ok(trees.overflow <= 1 && trees.pageOverflow <= 1, '트리 목록 1366 넘침 0 — ' + JSON.stringify([trees.overflow, trees.pageOverflow]));
  assert.deepEqual(await pressables(p, '#treesPage'), [], '트리 목록 1366 누름 칸 44px');
  await p.locator('#trSort .swap button[data-k="new"]').click();
  await p.waitForFunction(() => document.querySelector('#trSort .swap button[data-k="new"]').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  await p.locator('#trSort .swap button[data-k="hot"]').click();
  await p.locator('#trSearch').fill('gamma');
  await p.waitForFunction(() => document.querySelectorAll('#trBody .cover').length === 1, null, { timeout: 5000 });
  assert.deepEqual(await p.locator('#trBody .cover .vCard strong').allTextContents(), ['Moment tree C'], '트리 검색 결과');
  assert.equal(await p.locator('#trCount').textContent(), '트리 1', '검색 뒤 트리 개수');
  await p.locator('#trSearch').fill('zzzz');
  await p.waitForFunction(() => document.getElementById('trNone').hidden === false && document.querySelectorAll('#trBody .cover').length === 0, null, { timeout: 5000 });
  assert.equal(await p.locator('#trNone').textContent(), '찾은 것이 없어요', '트리 검색 결과 없음 안내');
  await p.locator('#trSearch').fill('');
  await p.waitForFunction(() => document.querySelectorAll('#trBody .cover').length === 2, null, { timeout: 5000 });
  // 390: 넘침 0 · 누름 칸 44px · 두 칸
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(220);
  const narrowTrees = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, pageOverflow: document.getElementById('treesPage').scrollWidth - document.getElementById('treesPage').clientWidth, cols: getComputedStyle(document.getElementById('trBody')).gridTemplateColumns.split(' ').filter(Boolean).length }));
  assert.ok(narrowTrees.overflow <= 1 && narrowTrees.pageOverflow <= 1, '트리 목록 390 넘침 0 — ' + JSON.stringify(narrowTrees));
  assert.equal(narrowTrees.cols, 2, '트리 카드 390 두 칸');
  assert.deepEqual(await pressables(p, '#treesPage'), [], '트리 목록 390 누름 칸 44px');
  await dev.go('/v51/moments');
  await p.waitForFunction(() => !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length === 3, null, { timeout: 20000 });
  const narrowMoments = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, pageOverflow: document.getElementById('moments').scrollWidth - document.getElementById('moments').clientWidth, cols: getComputedStyle(document.getElementById('mmGrid')).gridTemplateColumns.split(' ').filter(Boolean).length }));
  assert.ok(narrowMoments.overflow <= 1 && narrowMoments.pageOverflow <= 1, '순간 목록 390 넘침 0 — ' + JSON.stringify(narrowMoments));
  assert.equal(narrowMoments.cols, 2, '순간 카드 390 두 칸');
  assert.deepEqual(await pressables(p, '#moments'), [], '순간 목록 390 누름 칸 44px');
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(150);
  assert.deepEqual(errors, [], '목록·릴·트리 콘솔 오류 0: ' + errors.join(' / '));
  await dev.ctx.close();

  // ---------- 4) 여섯 말 화면: 순간 목록·트리 목록 1366 넘침 0 · 누름 칸 44px · 코드에 박힌 한글 0 ----------
  for (const lang of LANGS5) {
    const want = lang === 'pt' ? 'pt-BR' : lang;
    const tag = lang + ' 1366';
    const devL = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
    const pL = devL.p;
    await devL.go('/v51/moments?lang=' + lang);
    await pL.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === 'tester_b' && !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length === 3, null, { timeout: 20000 });
    const lm = await pL.evaluate(() => {
      const el = document.getElementById('moments');
      return { lang: document.documentElement.lang, path: location.pathname, cards: document.querySelectorAll('#mmGrid .mCard').length, overflow: document.documentElement.scrollWidth - innerWidth, pageOverflow: el.scrollWidth - el.clientWidth, raw: /sortHot|sortNew|sortAgain|randomReel|nothingFound|noMomentsYet/.test(el.innerText || '') };
    });
    assert.equal(lm.lang, want, tag + ' 순간: 화면 말');
    assert.equal(lm.path, '/v51/moments', tag + ' 순간: 주소');
    assert.equal(lm.cards, 3, tag + ' 순간: 카드 셋');
    assert.equal(lm.raw, false, tag + ' 순간: 사전 열쇠가 그대로 나오지 않는다');
    assert.ok(lm.overflow <= 1 && lm.pageOverflow <= 1, tag + ' 순간 넘침 0 — ' + JSON.stringify([lm.overflow, lm.pageOverflow]));
    assert.deepEqual(await pressables(pL, '#moments'), [], tag + ' 순간 누름 칸 44px');
    if (lang !== 'ko') {
      const hl = await hangulLeft(pL);
      assert.deepEqual(hl.left, [], tag + ' 순간: 코드에 박힌 한글 0 (번역 대기 ' + hl.pending.length + '개)');
    }
    await devL.go('/v51/trees?lang=' + lang);
    await pL.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === 'tester_b' && !document.getElementById('treesPage').hidden && document.querySelectorAll('#trBody .cover').length === 2, null, { timeout: 20000 });
    const lt = await pL.evaluate(() => {
      const el = document.getElementById('treesPage');
      return { lang: document.documentElement.lang, path: location.pathname, cards: document.querySelectorAll('#trBody .cover').length, overflow: document.documentElement.scrollWidth - innerWidth, pageOverflow: el.scrollWidth - el.clientWidth, raw: /sortHot|sortNew|sortAgain|nothingFound|noPublicTreesYet|followOnly/.test(el.innerText || '') };
    });
    assert.equal(lt.lang, want, tag + ' 트리: 화면 말');
    assert.equal(lt.path, '/v51/trees', tag + ' 트리: 주소');
    assert.equal(lt.cards, 2, tag + ' 트리: 카드 둘');
    assert.equal(lt.raw, false, tag + ' 트리: 사전 열쇠가 그대로 나오지 않는다');
    assert.ok(lt.overflow <= 1 && lt.pageOverflow <= 1, tag + ' 트리 넘침 0 — ' + JSON.stringify([lt.overflow, lt.pageOverflow]));
    assert.deepEqual(await pressables(pL, '#treesPage'), [], tag + ' 트리 누름 칸 44px');
    if (lang !== 'ko') {
      const hl = await hangulLeft(pL);
      assert.deepEqual(hl.left, [], tag + ' 트리: 코드에 박힌 한글 0 (번역 대기 ' + hl.pending.length + '개)');
    }
    assert.deepEqual(devL.errors, [], tag + ' 콘솔 오류 0: ' + devL.errors.join(' / '));
    await devL.ctx.close();
  }
});

test('#3063 5.1 벚꽃·별밤으로 저장된 트리를 /v5/ 에서 열면 사랑 모양으로 그려 깨지지 않고, 모양을 바꾸지 않고 다른 것만 고쳐 저장해도 서버 값은 그대로다(1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  // 5.1 에서 고른 것처럼 서버 표에 두 모양을 저장해 둔다.
  const one = await device(browser, server.origin, { width: 1366 });
  const keys = { blossom: await saveTree(one, { name: '벚꽃 트리' }), starry: await saveTree(one, { name: '별밤 트리' }) };
  for (const [skin, key] of Object.entries(keys)) {
    assert.equal(await one.p.evaluate(async ({ key, skin }) => (await ServerApi.saveTreeExtras(key, { skin }))?.skin, { key, skin }), skin, skin + ' 저장');
  }
  await one.ctx.close();
  // 기기 캐시가 없는 /v5/ 에서 연다.
  const two = await device(browser, server.origin, { width: 1366 });
  const consoleErrors = [];
  two.p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  const look = () => two.p.evaluate(() => {
    const items = (root) => [...root.querySelectorAll('*')].reduce((n, el) => {
      const r = el.getBoundingClientRect();
      return n + (el.matches('[data-pick], img, .book-slot') && r.width > 0 && r.height > 0 ? 1 : 0) + (el.shadowRoot ? items(el.shadowRoot) : 0);
    }, 0);
    const host = document.getElementById('treeShape'), r = host.getBoundingClientRect();
    return { skin: TreePage.tree.skin, items: items(host), w: Math.round(r.width), h: Math.round(r.height), over: document.documentElement.scrollWidth - innerWidth };
  });
  for (const [skin, key] of Object.entries(keys)) {
    await openTree(two, key);
    await two.p.waitForTimeout(400);
    const st = await look();
    assert.equal(st.skin, skin, '/v5/ 가 받은 트리 값은 ' + skin);
    assert.ok(st.w > 200 && st.h > 200 && st.items > 0, skin + ' 트리가 사랑 모양으로 그려진다: ' + JSON.stringify(st));
    assert.ok(st.over <= 0, '가로 넘침 없음: ' + st.over);
  }
  // 모양 바꾸기 없이 다른 것만 고친다: 순간 메모·메모 공개. 그 뒤 새로고침해도 서버 값은 blossom 그대로다.
  await openTree(two, keys.blossom);
  const saved = await two.p.evaluate(async (key) => {
    const m = TreePage.tree.moments[0].momentKey;
    await account.change(key, m, { memo: '5 에서 쓴 메모' });
    await ServerApi.saveExtras(key, { memoOpen: true });
    const x = await ServerApi.readTreeExtras({ treeId: key });
    return { skin: x.skin, memo: x.moments[m]?.memo, memoOpen: x.memoOpen };
  }, keys.blossom);
  assert.deepEqual(saved, { skin: 'blossom', memo: '5 에서 쓴 메모', memoOpen: true }, '/v5/ 에서 다른 것만 고쳐도 love 로 덮이지 않는다');
  await two.p.reload({ waitUntil: 'load' });
  await two.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  assert.equal(await two.p.evaluate(() => TreePage.tree.skin), 'blossom', '새로고침 뒤에도 blossom');
  assert.equal(await two.p.evaluate(async (key) => (await ServerApi.readTreeExtras({ treeId: key })).skin, keys.blossom), 'blossom');
  assert.deepEqual(two.errors, [], '페이지 오류 0');
  assert.deepEqual(consoleErrors, [], '콘솔 오류 0');
});

test('#3093 화면: 느린 서버에서 모양을 두 번 바꾸고 바로 새로 고쳐도 마지막 모양이 보이고, 탭 두 개의 저장은 누른 차례대로 간다(/v5/·/v51/)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const key = await saveTree(dev, { name: '새로 고침 트리', skin: 'mind' });
  const saved = async () => (await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key }))?.skin;
  const until = async (want) => { for (let i = 0; i < 100 && await saved() !== want; i += 1) await dev.p.waitForTimeout(50); return saved(); };
  const shown = async (p) => { await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }); return p.evaluate(() => TreePage.tree.skin); };
  // 서버는 바로 답하지만 그 답이 1.2초 늦게 닿는다.
  const slow = async (route) => { try { const res = await route.fetch(); await new Promise((r) => setTimeout(r, 1200)); await route.fulfill({ response: res }); } catch {} };
  await dev.ctx.route(/\/api\/(workspace|v5\/tree-extras)(\?|$)/, slow);
  for (const [base, first, last] of [['/v5/', 'lp', 'book'], ['/v51/', 'book', 'lp']]) {
    await dev.go(base + 'tree?t=' + key);
    await shown(dev.p);
    await dev.p.evaluate(({ key, first, last }) => { account.look(key, first).catch(() => {}); account.look(key, last).catch(() => {}); }, { key, first, last });
    await dev.p.reload({ waitUntil: 'load' });
    assert.equal(await shown(dev.p), last, base + ' 새로 고친 뒤 마지막 모양');
    assert.equal(await until(last), last, base + ' 서버에도 마지막 모양');
  }
  await dev.ctx.unroute(/\/api\/(workspace|v5\/tree-extras)(\?|$)/, slow);

  // 탭 두 개: 첫 탭의 저장이 늦게 떠나도, 나중에 누른 둘째 탭의 모양이 남는다.
  const tab = await dev.ctx.newPage();
  tab.on('pageerror', (e) => dev.errors.push(String(e)));
  await tab.goto(server.origin + '/v5/tree?t=' + key, { waitUntil: 'load' });
  await shown(tab);
  await dev.go('/v5/tree?t=' + key);
  await shown(dev.p);
  let left; const leaving = new Promise((r) => { left = r; });
  await dev.p.route(/\/api\/v5\/tree-extras$/, async (route) => { left(); await new Promise((r) => setTimeout(r, 1200)); await route.continue(); });
  const early = dev.p.evaluate((key) => account.look(key, 'vine'), key);
  await leaving;
  await tab.evaluate((key) => account.look(key, 'board'), key);
  await early;
  assert.equal(await saved(), 'board', '나중에 누른 탭의 모양이 서버에 남는다');
  assert.equal(await tab.evaluate(async (key) => (await account.treeExtras(key)).skin, key), 'board');
  assert.deepEqual(dev.errors, []);
});

// 묶은 뒤 길어진 5.1 내 메뉴와, 메모 칸이 여러 줄로 바뀐 담기 창을 낮은 화면과 자판이 올라온 높이에서 본다.
// 담기 창 머리줄: 재생·닫기가 44px 이고 다른 칸과 겹치지 않으며, 로고와 트리 이름 칸이 떨어져 있다.
async function topRow(p, tag) {
  await p.locator('#composePlay').waitFor();
  const got = await p.evaluate(() => {
    const bar = document.getElementById('composerTop').getBoundingClientRect();
    const items = [...document.getElementById('composerTop').children].filter((e) => e.getClientRects().length).map((e) => ({ id: e.id || 'logo', r: e.getBoundingClientRect() }));
    const hit = ['composePlay', 'close'].filter((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return ![[2, 22], [42, 22], [22, 2], [22, 42]].every(([x, y]) => { const h = document.elementFromPoint(r.x + x, r.y + y); return r.width >= 43.6 && r.height >= 43.6 && (h === e || e.contains(h)); }); });
    return { ids: items.map((i) => i.id), hit, gaps: items.slice(1).map((i, n) => Math.round(i.r.left - items[n].r.right)).filter((g) => g < 7), out: items.at(-1).r.right > innerWidth || items.some((i) => i.r.bottom > bar.bottom + 1), name: items[1].r.width >= 60 };
  });
  assert.deepEqual(got, { ids: ['logo', 'person', 'composePlay', 'close'], hit: [], gaps: [], out: false, name: true }, tag + ' 담기 창 머리줄');
}
test('#3063 5.1 내 메뉴와 담기 창: 낮은 화면에서 끝까지 구르고 모든 줄이 눌리며, 자판이 올라와도 쓰던 메모 칸이 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const home = async (width, height) => { await p.setViewportSize({ width, height }); await dev.go('/v51/'); await p.waitForFunction(() => Store.nick && document.documentElement.classList.contains('up')); };
  for (const [width, height] of [[390, 640], [844, 390]]) {
    const tag = width + 'x' + height;
    await home(width, height); await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor();
    const got = await p.evaluate(async () => {
      const m = document.getElementById('mine'), bad = [], ids = [];
      for (const e of m.querySelectorAll('button,a')) {
        e.scrollIntoView({ block: 'center' }); await new Promise((r) => requestAnimationFrame(r));
        const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!(h === e || e.contains(h)) || r.height < 43.6 || r.width < 43.6) bad.push(e.id || e.textContent.trim());
        ids.push(e.id || (e.dataset.to41 !== undefined ? 'to41' : e.dataset.ver ? 'to' + e.dataset.ver : e.dataset.to || ''));
      }
      m.scrollTop = m.scrollHeight; const last = m.lastElementChild.lastElementChild.getBoundingClientRect();
      return { bad, ids: ids.filter(Boolean), over: m.scrollWidth - m.clientWidth, end: last.bottom <= innerHeight };
    });
    assert.deepEqual([got.bad, got.over, got.end], [[], 0, true], tag + ' 내 메뉴');
    assert.deepEqual(got.ids, ['quickMe', 'quickOutGo', 'lang', 'blocks', 'notice', 'use', 'to41', 'to5', 'mdFeedbackBtn', 'mdExport', 'mdImport', 'opNoticeBtn', 'opMyPostsBtn', 'opHandleBtn', 'opProfileBtn', 'rtMenuSanction', 'rtMenuAi', 'rtMenuHides', 'mdPrivacy', 'mdTerms', 'mdWithdrawGo'], tag + ' 자주 쓰는 것부터, 약관과 탈퇴는 맨 아래');
  }
  for (const height of [844, 640]) {
    await home(390, height); await p.locator('#menu [data-do=add]').click(); await p.locator('#bringAdd').waitFor();
    const own = (sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === e || e.contains(h); }), sel);
    assert.deepEqual(await own('#address,#findVideo,#bringAdd,#close'), [true, true, true, true], height + ' 담기 창 단추가 아래 메뉴에 가리지 않는다');
    assert.ok((await own('#menu button')).every((on) => !on), height + ' 담기 창이 아래 메뉴를 덮는다');
    await p.locator('#address').fill('https://youtu.be/dQw4w9WgXcQ'); await p.locator('#tap:not([disabled])').click({ timeout: 15000 });
    await topRow(p, '390x' + height);
    await p.locator('#memo').fill('긴 메모를 적어요 '.repeat(60));
    await p.locator('#save').scrollIntoViewIfNeeded(); assert.deepEqual(await own('#save,#undo'), [true, true], height + ' 긴 메모에서도 담기 단추를 누를 수 있다');
    await p.locator('#memo').focus(); await p.setViewportSize({ width: 390, height: height - 300 });   // 자판이 올라와 화면이 줄었다
    await p.waitForFunction(() => { const r = document.getElementById('memo').getBoundingClientRect(); return r.top < innerHeight - 60 && r.bottom <= innerHeight + 1; }, null, { timeout: 5000 });
    await p.locator('#save').scrollIntoViewIfNeeded(); assert.deepEqual(await own('#save'), [true], height + ' 자판이 올라와도 담기 단추까지 굴러간다');
    await p.setViewportSize({ width: 390, height });
  }
  for (const [width, height] of [[360, 640], [844, 390]]) {
    await home(width, height); await p.locator('#menu [data-do=add]').click(); await p.locator('#address').fill('https://youtu.be/dQw4w9WgXcQ');
    await p.locator('#tap:not([disabled])').waitFor({ timeout: 15000 }); await topRow(p, width + 'x' + height);
  }
  assert.deepEqual(dev.errors, []);
});

// #3094: 여섯 말 × 세 너비에서 북마크의 모든 단계(놀이 파일이 길어져 이 짧은 파일에 둔다).
for (const width of [360, 390, 1366]) test('#3094 5.1 북마크 가져오기 ' + width + ': 여섯 말 모든 단계에서 칸이 화면 안에 있고 단추 글이 잘리지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, ctx, errors, go } = await bringPage(browser, server, { width });
  let cut = false;
  await ctx.route('**/api/workspace', (route) => route.request().method() === 'PATCH' && cut ? route.abort() : route.continue());
  for (const [turn, lang] of [...LANGS5, ...(width === 360 ? ['th'] : [])].entries()) {
    if (turn === 6) await noThaiFont(p);   // 마지막 한 번은 태국어 글꼴이 없는 기기로 본다
    const step = async (where) => assert.deepEqual([...await bringAudit(p), ...await p.evaluate(() => [...document.querySelectorAll('#bring button')].filter((b) => b.getClientRects().length && (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 2)).map((b) => 'clip ' + b.className + ' ' + b.textContent.slice(0, 20)))], [], width + ' ' + lang + ' ' + turn + ' ' + where);
    await go('/v51/space?lang=' + lang);
    await p.waitForFunction((l) => Store.nick && Lang.now === l && !document.getElementById('space').hidden, lang);
    const head = await p.evaluate(() => { const b = document.getElementById('bringGo').getBoundingClientRect(), s = document.getElementById('space'); return [b.height >= 44, b.left < 0 || b.right > innerWidth, s.scrollWidth > s.clientWidth + 1]; });
    assert.deepEqual(head, [true, false, false], lang + ' ' + turn);
    await p.locator('#bringGo').click(); await step('파일 고르기');
    await p.locator('#bring input[type=file]').setInputFiles({ name: 'x.html', mimeType: 'text/html', buffer: Buffer.from('no') });
    await p.locator('#bring .brWhy:not([hidden])').waitFor(); await step('읽지 못한 파일');
    const far = (a, b) => span(a, b).map((i) => i * 18 + turn + 1);   // 날짜가 여러 해에 걸치고, 말마다 다른 영상
    await p.locator('#bring input[type=file]').setInputFiles(bookmarkFile('chrome', [[['가장 좋아하는 무대 모음 이름이 아주 긴 폴더'], ...far(0, 11)], [['나'], ...far(12, 56)]]));
    await p.locator('#bring .brYears').waitFor(); await step('좋아한 해');
    await p.locator('#bring .brGo').click(); await p.locator('#bring .brList').waitFor(); await step('고르기');
    for (let i = 0; i < 2; i += 1) await p.locator('#bring .brChk[aria-pressed=false]').first().click();
    await p.locator('#bring .brOpen').first().click(); await step('펼침');
    await p.locator('#bring .brGo').click();
    for (let i = 0; i < 3; i += 1) { await p.locator('#bring .brWays button').nth(i).click(); await step('방법 ' + i); }
    assert.equal(await p.locator('#bring .brPer button').count() > 1, true, lang + ' 나눠 담기 칸이 있다');
    await p.locator('#bring .brWays button').first().click();
    if (lang === 'th' || lang === 'ja') { cut = true; await p.locator('#bring .brGo').click(); await p.locator('#bring .brFacts').waitFor({ timeout: 30000 }); await step('멈춤'); cut = false; }
    await p.locator('#bring .brGo').click(); await p.locator('#bring .brDone').waitFor({ timeout: 30000 }); await step('다 담음');
  }
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);   // 일부러 끊은 저장 요청의 기록만 뺀다
});
