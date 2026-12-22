// #2840 (2 연결) 러브트리 5 화면 시험 — 트리·댓글·마음·쪽지·보기 C 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, launchV5BrowserWithYouTubeFake, auditHitOwners, auditOverlapOwners, layTree, layOpen, laySize, layBad } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

// 화면 시험 기본값: 문맥마다 유튜브 대역을 건다 — 실제 유튜브를 부르지 않아 로컬과 CI 가 같은 조건이 된다(CI 의 127.0.0.1 출처에서는 유튜브가 임베드를 거절한다).
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

// #2884 ① 화면: 로그인한 채로 놀이를 끝내면 판 요약이 서버에 남고, 다른 기기(빈 저장소)에서 그 트리를 열면 결과와 [이 놀이 다시 하기]가 보인다.
test('#2884 ① 화면: 끝난 놀이 기록이 서버에 남아 다른 기기의 트리 화면에 결과·다시 하기가 보인다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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

// #2897: v5 트리 화면이 서버의 공개·둘러보기 값을 그대로 읽고, 바꾸면 서버(4.1 과 같은 자리)에 저장된다.
test('#2897 화면: 트리 화면이 서버 공개·둘러보기 상태를 그대로 읽고, 바꾸면 서버와 4.1 값이 같이 바뀐다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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

// #2950: 나만 보기(비공개) 트리에서는 공개 주소(shareId)가 없어 4.1 반응 저장소에 마음을 넣을 수 없다 — 내 기기에 '내 마음'으로 저장한다.
test('#2950 화면: 나만 보기 트리에서 누른 마음이 저장되고 새로고침에도 남는다(실패 안내 없음)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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

// #2951 · #2955: 순간 끝↔처음 넘기기·번호 판·첫 흐르는 댓글 1초 안/반복, 영상 보기 세 가지와 전체 화면(1280·390).
test('#2951·#2955 화면: 끝↔처음 넘기기·번호로 가기·첫 흐르는 댓글 1초 안·보기 전환 뒤 폭과 겹침 0(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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

test('#3000 묶음 C 화면: 보기 15종(2판)이 열리고 · 넘침 0 · 누름 칸 44px · 모양 메뉴가 쪽지 입력 위에서 눌린다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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

// #3044 후속: 영상 재생 실패(유튜브가 임베드를 거절: onError 150) 조건에서 트리 화면 순간 재생.
// 유튜브 IFrame API 대역(tests/helpers/v5-server-2840.mjs)이 onError 를 보내게 해 로컬에서도 CI 와 같은 조건을 만든다.
test('#3044 후속 영상 재생 실패 조건(트리): 유튜브가 임베드를 거절해도 안내 뒤 다음 순간으로 이어간다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await playMe(browser, server.origin, 'subject-a', 1366);
  const { p } = dev;
  const saved = await p.evaluate(() => account.save({ name: 'Fail Tree', skin: 'mind', moments: [
    { momentKey: 'fail-m-1', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: 'first', memo: '', shape: '하트', vertical: false, videoTitle: '' },
    { momentKey: 'fail-m-2', id: 'dQw4w9WgXcQ', start: 6, hit: 7, end: 9, whole: false, out: false, note: 'second', memo: '', shape: '하트', vertical: false, videoTitle: '' }
  ] }));
  await p.goto(server.origin + '/v5/tree?t=' + encodeURIComponent(saved.key), { waitUntil: 'load' });
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.evaluate(() => { const yt = (window.__yt = window.__yt || {}); yt.fail = true; yt.failCode = 150; });
  await p.waitForTimeout(300);
  await p.evaluate(() => document.getElementById('seeStill').click());
  await p.waitForFunction(() => /여기서는 재생이 막힌 영상이에요|볼 수 없는 영상이에요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 8000 });
  assert.match(await p.evaluate(() => document.getElementById('toast').textContent), /여기서는 재생이 막힌 영상이에요/, '트리: 재생 실패 안내 문구');
  await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => TreePage.at), 1, '트리: 막힌 순간은 안내 뒤 다음 순간으로 넘어간다');
  await p.locator('#seePrev').click();
  await p.waitForFunction(() => TreePage.at === 0, null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => TreePage.at), 0, '트리: 이전/다음 단추는 그대로 동작한다');
  assert.deepEqual(dev.errors, [], '트리: 재생 실패 조건 페이지 오류 0');
  await dev.ctx.close();
});

// #3075: v5 트리 재생기 키보드 — 유튜브 재생기는 Tab 순서에서 빠지고, 우리 단추(재생·멈춤·이전·다음·닫기)로 다루며,
// 마우스로 재생기를 눌러도 초점이 우리 화면으로 돌아온다. 트리·크게 보기·전체 보기(작은 영상 창) 모두 확인한다.
test('#3075 트리·전체 보기 재생기: 유튜브 재생기는 Tab 순서에서 빠지고 마우스로 눌러도 우리 단추로 돌아온다(1366)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await playMe(browser, server.origin, 'subject-a', 1366);
  const { p } = dev;
  const saved = await p.evaluate(() => account.save({ name: 'Focus Tree', skin: 'mind', moments: [
    { momentKey: 'focus-m-1', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 8, whole: false, out: false, note: 'first', memo: '', shape: '하트', vertical: false, videoTitle: '' },
    { momentKey: 'focus-m-2', id: 'dQw4w9WgXcQ', start: 9, hit: 10, end: 15, whole: false, out: false, note: 'second', memo: '', shape: '하트', vertical: false, videoTitle: '' }
  ] }));
  await p.goto(server.origin + '/v5/tree?t=' + encodeURIComponent(saved.key), { waitUntil: 'load' });
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!Store.nick, null, { timeout: 20000 });
  // 우리 재생 단추로 연다.
  await p.locator('#seePlay').click();
  await p.waitForFunction(() => !!document.querySelector('#seeSlot iframe'), null, { timeout: 8000 });
  await p.waitForTimeout(250);
  const first = await p.evaluate(() => ({
    tab: document.querySelector('#seeSlot iframe').getAttribute('tabindex'),
    pressed: document.getElementById('seePlay').getAttribute('aria-pressed'),
    label: document.getElementById('seePlay').getAttribute('aria-label'),
    prev: !!document.getElementById('seePrev'), next: !!document.getElementById('seeNext'), back: !!document.getElementById('treeBack')
  }));
  assert.equal(first.tab, '-1', '트리: 유튜브 재생기는 Tab 순서에서 뺀다');
  assert.equal(first.pressed, 'true', '트리: 재생 단추가 재생 중을 보인다');
  assert.ok(first.label && first.prev && first.next && first.back, '트리: 우리 단추(재생·이전·다음·닫기)가 있다');
  // Tab은 재생기를 거치지 않고 우리 단추로만 돈다.
  await p.evaluate(() => document.getElementById('seePlay').focus());
  const seq = [];
  for (let i = 0; i < 14; i += 1) { await p.keyboard.press('Tab'); seq.push(await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || '')); }
  assert.ok(!seq.includes('IFRAME'), '트리: Tab이 재생기 안으로 들어가지 않는다 — ' + JSON.stringify(seq));
  assert.ok(seq.includes('seeNext') && seq.includes('seePrev'), '트리: Tab으로 이전·다음 단추에 닿는다 — ' + JSON.stringify(seq));
  // 재생·멈춤을 우리 단추로 다룬다.
  await p.locator('#seePlay').click();
  await p.waitForFunction(() => document.getElementById('seePlay').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
  await p.locator('#seePlay').click();
  await p.waitForFunction(() => document.getElementById('seePlay').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  // 마우스로 재생기를 눌러도 초점이 우리 단추로 돌아온다.
  const box = await p.locator('#seeSlot iframe').boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.waitForFunction(() => document.activeElement?.id === 'seePlay', null, { timeout: 5000 });
  // 이전·다음 단추로 순간을 옮긴다.
  await p.locator('#seeNext').click();
  await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 5000 });
  await p.locator('#seePrev').click();
  await p.waitForFunction(() => TreePage.at === 0, null, { timeout: 5000 });
  // 크게 보기
  await p.locator('#seeBig').click();
  await p.waitForFunction(() => document.getElementById('treePage').classList.contains('big'), null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => document.querySelector('#seeSlot iframe')?.getAttribute('tabindex')), '-1', '크게 보기: 재생기는 Tab 순서에서 빠진다');
  const bigBox = await p.locator('#seeSlot iframe').boundingBox();
  await p.mouse.click(bigBox.x + bigBox.width / 2, bigBox.y + bigBox.height / 2);
  await p.waitForFunction(() => document.activeElement?.id === 'seePlay', null, { timeout: 5000 });
  await p.locator('#seeBig').click();
  await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('big'), null, { timeout: 5000 });
  // 전체 보기(넓은 화면): 오른쪽 위 작은 영상 창
  await p.locator('#seeViewWide').click();
  await p.waitForFunction(() => document.getElementById('treePage').classList.contains('wide'), null, { timeout: 5000 });
  await p.waitForTimeout(200);
  const wide = await p.evaluate(() => ({ tab: document.querySelector('#seeSlot iframe')?.getAttribute('tabindex'), play: document.getElementById('seePlay').getClientRects().length }));
  assert.equal(wide.tab, '-1', '전체 보기: 작은 영상 창도 Tab 순서에서 빠진다');
  assert.ok(wide.play > 0, '전체 보기: 재생 단추가 보인다');
  const wideBox = await p.locator('#seeSlot iframe').boundingBox();
  await p.mouse.click(wideBox.x + wideBox.width / 2, wideBox.y + wideBox.height / 2);
  await p.waitForFunction(() => document.activeElement?.id === 'seePlay', null, { timeout: 5000 });
  await p.evaluate(() => document.getElementById('seePlay').focus());
  const wideSeq = [];
  for (let i = 0; i < 10; i += 1) { await p.keyboard.press('Tab'); wideSeq.push(await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || '')); }
  assert.ok(!wideSeq.includes('IFRAME'), '전체 보기: Tab이 작은 영상 창 안으로 들어가지 않는다 — ' + JSON.stringify(wideSeq));
  await p.locator('#seeViewWide').click();
  await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('wide'), null, { timeout: 5000 });
  assert.deepEqual(dev.errors, [], '트리 재생기 키보드 페이지 오류 0');
  await dev.ctx.close();
});

// #3075: 공개 트리 마음(#seeLike) — AI 회원 트리·사람 회원 트리·순간 여럿·연속 누름·서버 거절(401·403·404·429)에서
// 누르면 바로 반영하고, 서버가 거절하면 원래대로 되돌리고 이유를 알린다.
test('#3075 공개 트리 마음: AI 회원·사람 회원 트리·순간 여럿·연속 누름·서버 거절 이유 알림(1280)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const SHARE_AI = 'share' + 'D'.repeat(20), SHARE_H = 'share' + 'E'.repeat(20);
  let reject = 0, delayMs = 0;
  const reactionHits = [];
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    roles: { 'subject-b': 'ai_customer' },
    fail: (path) => { if (/\/reaction$/.test(path)) { reactionHits.push(reject); if (reject) return reject; } return 0; },
    delay: (path) => (/\/reaction$/.test(path) ? delayMs : 0)
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const stamp = '2026-12-20T00:00:00.000Z';
  const seed = async (subjectId, id, title, shareId) => {
    const m = (n) => ({ id: id + '-m' + n, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '순간 ' + n, note: '한마디', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: n > 1 ? id + '-m1' : null });
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: '나', title, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments: [m(1), m(2)] }] }, expectedRevision: 0, clientKey: 'seed-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId });
  };
  await seed('subject-b', 'treeAI', 'AI 트리', SHARE_AI);
  await seed('subject-c', 'treeH', '사람 트리', SHARE_H);
  const dev = await playMe(browser, server.origin, 'subject-a', 1280);
  const { p } = dev;
  const readLike = () => p.evaluate(() => ({
    text: document.getElementById('seeLike').textContent,
    pressed: document.getElementById('seeLike').getAttribute('aria-pressed'),
    toast: document.getElementById('toast').textContent
  }));
  const openShare = async (share, name) => {
    await p.goto(server.origin + '/v5/tree?t=' + share, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').getClientRects().length > 0, null, { timeout: 20000 });
    assert.equal(await p.evaluate(() => TreePage.tree.name), name);
  };
  for (const [share, name] of [[SHARE_AI, 'AI 트리'], [SHARE_H, '사람 트리']]) {
    await openShare(share, name);
    assert.deepEqual(await readLike().then((s) => [s.text, s.pressed]), ['마음', 'false'], name + ': 처음에는 마음 0');
    await p.locator('#seeLike').click();
    await p.waitForFunction(() => document.getElementById('seeLike').getAttribute('aria-pressed') === 'true', null, { timeout: 8000 });
    assert.deepEqual(await readLike().then((s) => [s.text, s.pressed]), ['마음 1', 'true'], name + ': 누르면 마음 1');
    // 순간 여럿: 다음 순간에서도 따로 눌리고, 돌아오면 처음 순간의 마음이 남아 있다.
    await p.locator('#seeNext').click();
    await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 5000 });
    await p.waitForFunction(() => document.getElementById('seeLike').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
    await p.locator('#seeLike').click();
    await p.waitForFunction(() => document.getElementById('seeLike').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
    await p.locator('#seePrev').click();
    await p.waitForFunction(() => TreePage.at === 0 && document.getElementById('seeLike').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  }
  // 연속 누름: 느린 서버에서 두 번 눌러도 요청은 한 번만 가고 화면은 한 번만 켜진다.
  await p.locator('#seeLike').click();
  await p.waitForFunction(() => document.getElementById('seeLike').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
  delayMs = 450;
  const beforeHits = reactionHits.length;
  await p.locator('#seeLike').click();
  await p.locator('#seeLike').click();
  await p.waitForFunction(() => document.getElementById('seeLike').getAttribute('aria-pressed') === 'true' && !document.getElementById('seeLike').hasAttribute('aria-busy'), null, { timeout: 8000 });
  assert.equal(reactionHits.length - beforeHits, 1, '연속 누름: 서버 요청은 한 번만');
  assert.deepEqual(await readLike().then((s) => [s.text, s.pressed]), ['마음 1', 'true'], '연속 누름: 결과는 한 번 켜짐');
  delayMs = 0;
  // 서버 거절: 이유를 알리고 누르기 전 상태로 되돌린다.
  const cases = [
    [401, '다시 로그인해 주세요', 'true'],
    [403, '지금은 이 순간에 마음을 누를 수 없어요', 'true'],
    [404, '이 순간을 찾을 수 없어요. 새로고침한 뒤 다시 눌러 주세요', 'true'],
    [429, '잠시 뒤에 다시 눌러 주세요', 'true']
  ];
  for (const [code, text, before] of cases) {
    await p.waitForFunction(() => document.getElementById('seeLike').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
    reject = code;
    await p.locator('#seeLike').click();
    await p.waitForFunction((want) => (document.getElementById('toast')?.textContent || '').includes(want), text, { timeout: 8000 });
    const st = await readLike();
    assert.equal(st.pressed, before, code + ': 거절되면 원래 상태로 되돌린다');
    assert.equal(st.text, '마음 1', code + ': 거절되면 숫자도 되돌린다');
    assert.ok(st.toast.includes(text), code + ': 이유 안내 — ' + st.toast);
    reject = 0;
  }
  assert.deepEqual(dev.errors, [], '마음 시험 페이지 오류 0');
  await dev.ctx.close();

});

// ================= #3063 M4a-1: 러브트리 5.1(/v51/) 트리 화면 바탕 =================
// /v51/ 의 트리 화면은 /v5/tree.js 를 뼈대로 쓴다. 우리 고침(#2951 #2953 #2954 #2955 #2972 #2978 · 재생 실패 안내 …)이 한 줄도 빠지지 않았는지,
// 새로 얹은 보기 메뉴 · 전체 보기 · 가운데 작은 창 · 회전 카드 안 재생이 1366·390 에서 눌리는지 본다.
// #3063 M4a-2: 벚꽃 나무 · 별밤 두 칸을 디자인 v6.17 처럼 맨 앞에 더했다(17가지).
const V51_NAMES17 = ['벚꽃 나무', '별밤', '나무', '꽃 나무', '밤 덩굴', '재생목록', '마인드맵', '회전 카드', '서른 칸', '보드', '달력', 'LP', '그림책', '서재', '기억조각상', '영상 벽', '길'];
const save51 = (dev, skin, n = 5, name = '5.1 트리') => dev.p.evaluate(async ({ skin, ms, name }) => (await account.save({ name, skin, moments: ms })).key, { skin, name, ms: Array.from({ length: n }, (_, i) => ({ ...MOMENTS[i % 3], momentKey: 'v51-moment-' + String(i + 1).padStart(5, '0'), note: '순간 ' + (i + 1), videoTitle: '영상 ' + (i + 1) })) });
const open51 = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await dev.p.waitForTimeout(250);
};
const pickCard51 = (dev, i) => dev.p.evaluate((i) => { document.querySelector('#treeShape .limeBox').shadowRoot.querySelectorAll('[data-pick]')[i].click(); }, i);
const state51 = (dev) => dev.p.evaluate(() => {
  const page = document.getElementById('treePage'), root = document.querySelector('#treeShape .limeBox')?.shadowRoot, live = root && root.querySelector('.live');
  const pop = document.getElementById('bigPop');
  const where = (el) => !!el && (window.__yt?.players || []).some((p) => !p.destroyed && el.contains(p.iframe));
  return { at: TreePage.at, held: page.classList.contains('held'), stage: page.classList.contains('bigStage'), wide: page.classList.contains('wide'), big: document.getElementById('seeBig').textContent,
    popOpen: !!pop && !pop.hidden, inPop: where(pop && pop.querySelector('.bpSlot')), inCard: where(live), inSee: where(document.getElementById('seeSlot')), playing: TreePage.playing,
    seeShown: getComputedStyle(document.getElementById('see')).display !== 'none' && getComputedStyle(document.getElementById('see')).visibility !== 'hidden', shape: document.getElementById('treeShape').dataset.shape };
});
const clean51 = async (dev, label, within = '') => {
  const a = await dev.p.evaluate(auditOverlapOwners, { within }), b = await dev.p.evaluate(auditHitOwners, { within });
  assert.deepEqual(a.padSteal.map((x) => x.name), [], label + ': 투명 누름 칸이 이웃을 덮지 않는다');
  assert.deepEqual(a.blocked.map((x) => x.name), [], label + ': 다른 것이 누름을 가로채지 않는다');
  assert.deepEqual(a.unreachable, [], label + ': 모든 단추가 눌린다');
  assert.deepEqual(a.smallFront, [], label + ': 앞에 놓인 단추 누름 칸 44px');
  assert.deepEqual(b.small, [], label + ': 누름 칸 44px 미만 0');
  assert.ok(b.overflowX <= 1, label + ': 가로 넘침 0');
};

test('#3063 M4a-1 /v51/ 트리 화면: /v5/ 의 우리 고침 줄이 하나도 빠지지 않고, 공용 파일은 복사하지 않았다', () => {
  const v5 = readFileSync(ROOT + 'public/v5/tree.js', 'utf8').split('\n').map((l) => l.trim());
  const v51 = new Set(readFileSync(ROOT + 'public/v51/tree.js', 'utf8').split('\n').map((l) => l.trim()));
  const tagged = v5.filter((l) => /#\d{4}/.test(l));
  assert.ok(tagged.length >= 25, '고침 번호가 적힌 줄을 읽었다: ' + tagged.length);
  assert.deepEqual(tagged.filter((l) => !v51.has(l)), [], '/v5/tree.js 의 고침 번호 줄이 /v51/tree.js 에 그대로 있다');
  // 번호가 없는 고침 줄(재생 실패 안내 · 흐르는 댓글 · 옮기기 · 영상 보기 4종)도 같다.
  const must = ["LT.toast(code===101||code===150?T('thisVideoCantPlayHere'):T('thisVideoIsntAvailable'));pass()", 'function spread(len){', 'async function moveTo(target){', 'function setView(v){', 'function translateButton(r,p){', 'function paintAt(){'];
  const src = readFileSync(ROOT + 'public/v51/tree.js', 'utf8');
  assert.deepEqual(must.filter((s) => !src.includes(s)), [], '재생 실패 안내·#2951·#2954·#2955·#2953 의 함수가 그대로 있다');
  const html = readFileSync(ROOT + 'public/v51/index.html', 'utf8');
  assert.ok(html.includes('<script src="/v51/tree.js"></script>') && html.includes('<link rel="stylesheet" href="/v51/tree51.css">') && html.includes('src="/v51/limone/main.js"'), '/v51/ 이 갈라진 파일만 /v51/ 것으로 부른다');
  for (const shared of ['player.js', 'server-api.js', 'account.js', 'lang.js', 'store.js', 'site.js', 'limone/lang/ko.js', 'limone/views/kit.js', 'limone/views/book.js', 'limone/views/shelf.js']) {
    assert.equal(existsSync(ROOT + 'public/v51/' + shared), false, shared + ' 는 /v5/ 것을 그대로 불러 쓴다(복사 금지)');
  }
});

test('#3063 M4a-1 /v51/ 트리 화면: 보기 17가지 전환 · 전체 보기 · 가운데 작은 창 · 회전 카드 안 재생(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const key = await save51(dev, 'mind', 5);
    await open51(dev, key);
    assert.equal(await dev.p.evaluate(() => location.pathname), '/v51/tree', width + ': /v51/ 에서 열렸다');
    // 1) 보기 메뉴: 그림 + 이름 17개(M4a-2 에서 벚꽃 나무 · 별밤을 더함), 모두 눌리고 화면 안, 44px
    await dev.p.locator('#seeShape').click();
    await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    const menu = await dev.p.evaluate(() => {
      const box = document.getElementById('shapeMenu'), r = box.getBoundingClientRect();
      const items = [...box.querySelectorAll('button')].map((b) => { const q = b.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return { text: b.textContent, cls: b.className, icon: !!b.querySelector('svg'), w: q.width, h: q.height, hit: hit === b || b.contains(hit) }; });
      return { items, inside: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 };
    });
    assert.deepEqual(menu.items.filter((x) => !x.cls.includes('talk')).map((x) => x.text), V51_NAMES17, width + ': 보기 17가지 이름과 차례');
    assert.equal(menu.items.filter((x) => x.cls.includes('talk')).length, 1, width + ': 이 순간 댓글 칸(#2972)이 그대로 있다');
    assert.deepEqual(menu.items.filter((x) => !x.cls.includes('talk') && !x.icon).map((x) => x.text), [], width + ': 보기마다 작은 그림');
    assert.deepEqual(menu.items.filter((x) => !x.hit).map((x) => x.text), [], width + ': 17가지 모두 누를 수 있다');
    assert.deepEqual(menu.items.filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.text), [], width + ': 메뉴 누름 칸 44px 이상');
    assert.equal(menu.inside, true, width + ': 메뉴가 화면 안');
    for (let i = 0; i < menu.items.length; i += 1) {
      if (menu.items[i].cls.includes('talk')) continue;
      if (await dev.p.evaluate(() => document.getElementById('shapeMenu').hidden)) await dev.p.locator('#seeShape').click();
      await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
      await dev.p.locator('#shapeMenu button').nth(i).click();
      await dev.p.waitForTimeout(180);
      // 보기가 정말 그려졌는가: 보이는 순간 칸(카드·그림·책)이 하나 이상(그림자 뿌리 안까지 센다). /v5/ 시험의 innerHTML 길이 판정 대신이다.
      const got = await dev.p.evaluate(() => { const h = document.getElementById('treeShape'), r = h.querySelector('.limeBox')?.shadowRoot; const els = [...h.querySelectorAll('[data-pick], img, .book-slot'), ...(r ? r.querySelectorAll('[data-pick], img, .book-slot') : [])]; return { seen: els.filter((e) => { const b = e.getBoundingClientRect(); return b.width > 4 && b.height > 4; }).length, overflow: document.documentElement.scrollWidth - innerWidth }; });
      assert.ok(got.seen >= 1 && got.overflow <= 1, width + ': ' + menu.items[i].text + ' 가 그려진다(보이는 순간 ' + got.seen + ', 넘침 ' + got.overflow + ')');
    }
    // 2) 회전 카드: 작은 판 → [전체 보기] 에서 재생기가 카드 안에 앉아 소리 없이 돈다. 넘겨도 카드 안, 닫으면 왼쪽 칸에서 같은 순간
    await dev.p.locator('#seeShape').click();
    await dev.p.locator('#shapeMenu button', { hasText: '회전 카드' }).click();
    await dev.p.waitForFunction(() => document.getElementById('treeShape').dataset.shape === 'index', null, { timeout: 5000 });
    await dev.p.waitForTimeout(400);
    await clean51(dev, width + ' 회전 카드(작은 판)');
    await dev.p.locator('#seeBig').click();
    await dev.p.waitForFunction(() => document.getElementById('treePage').classList.contains('held') && (window.__yt?.players || []).some((p) => !p.destroyed && document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.live').contains(p.iframe)), null, { timeout: 8000 });
    let s = await state51(dev);
    assert.deepEqual([s.held, s.inCard, s.inSee, s.playing, s.big], [true, true, false, true, '✕'], width + ': 회전 카드 전체 보기 — 카드 안에서 재생');
    await clean51(dev, width + ' 회전 카드(전체 보기)');
    // 크게 볼 때 영상과 글이 가려지지 않는다: 카드 안 영상 칸 가운데가 영상 자리이고, 정면 카드 한마디가 보인다.
    await dev.p.waitForFunction(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.live').classList.contains('on'), null, { timeout: 5000 });
    await dev.p.waitForTimeout(400);
    // 카드 안 영상 칸(.live)은 누름을 카드에 넘기는 층(pointer-events:none)이라 눌림이 아니라 보임으로 잰다: 켜져 있고 · 화면 안이고 · 정면 카드의 영상 자리를 덮는다.
    const card = await dev.p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, live = r.querySelector('.live'), b = live.getBoundingClientRect(), cs = getComputedStyle(live), f = r.querySelector('.page.front .film').getBoundingClientRect(); const top = live.classList.contains('on') && cs.visibility === 'visible' && Number(cs.opacity) > 0.9 && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && Math.abs(b.left - f.left) < 3 && Math.abs(b.top - f.top) < 3 && Math.abs(b.width - f.width) < 4 ? live : null; const w = r.querySelector('.page.front .words b'), q = w.getBoundingClientRect(), wt = r.elementFromPoint(q.left + Math.min(q.width / 2, 20), q.top + q.height / 2); return { video: live.contains(top), words: w.textContent, wordsSeen: !!wt && (w === wt || w.contains(wt)) }; });
    assert.deepEqual(card, { video: true, words: '순간 1', wordsSeen: true }, width + ': 회전 카드 전체 보기 — 영상 칸과 한마디가 가려지지 않는다');
    await dev.p.evaluate(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.turns [data-go="1"]').click());
    await dev.p.waitForFunction(() => TreePage.at === 1, null, { timeout: 5000 });
    await dev.p.waitForTimeout(1300);
    s = await state51(dev);
    assert.deepEqual([s.at, s.inCard, s.playing], [1, true, true], width + ': 카드를 넘겨도 카드 안에서 이어 재생');
    await dev.p.locator('#seeBig').click();
    await dev.p.waitForFunction(() => !document.getElementById('treePage').classList.contains('held'), null, { timeout: 5000 });
    await dev.p.waitForTimeout(400);
    s = await state51(dev);
    assert.deepEqual([s.at, s.held, s.inCard, s.seeShown, s.big], [1, false, false, true, '전체 보기'], width + ': 전체 보기를 닫아도 같은 순간(2번째)·왼쪽 영상 칸이 돌아온다');
    // 3) 나무: [전체 보기] → 순간을 누르면 가운데 작은 창, ✕ 로 닫으면 멈추고, 전체 보기를 바꿔도 같은 순간
    await dev.p.locator('#seeShape').click();
    await dev.p.locator('#shapeMenu button').filter({ hasText: /^나무$/ }).click();
    await dev.p.waitForFunction(() => document.getElementById('treeShape').dataset.shape === 'love', null, { timeout: 5000 });
    await dev.p.locator('#seeBig').click();
    await dev.p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage'), null, { timeout: 5000 });
    await dev.p.waitForTimeout(500);
    s = await state51(dev);
    assert.deepEqual([s.stage, s.wide, s.seeShown, s.at], [true, false, false, 1], width + ': 나무 전체 보기 — 화면 가득(bigStage), 영상 보기 4종의 wide 와 겹치지 않는다');
    await clean51(dev, width + ' 나무(전체 보기)');
    // 전체 보기에서 💬 를 누르면 댓글 칸과 입력칸이 가려지지 않고 보인다. 다시 누르면 닫힌다.
    await dev.p.locator('.wideBar .wTalk').click();
    await dev.p.waitForFunction(() => !document.getElementById('sidePanel').hidden, null, { timeout: 5000 });
    const talk = await dev.p.evaluate(() => { const hit = (el) => { const b = el.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return b.width > 10 && (el === t || el.contains(t)); }; return { panel: hit(document.getElementById('sidePanel')), input: hit(document.getElementById('sayText')) }; });
    assert.deepEqual(talk, { panel: true, input: true }, width + ': 전체 보기 💬 — 댓글 칸과 입력칸이 가려지지 않는다');
    await dev.p.locator('.wideBar .wTalk').click();
    await dev.p.waitForTimeout(250);
    await pickCard51(dev, 3);
    await dev.p.waitForFunction(() => { const p = document.getElementById('bigPop'); return p && !p.hidden && (window.__yt?.players || []).some((x) => !x.destroyed && p.querySelector('.bpSlot').contains(x.iframe)); }, null, { timeout: 8000 });
    s = await state51(dev);
    assert.deepEqual([s.popOpen, s.inPop, s.at, s.playing], [true, true, 3, true], width + ': 순간을 누르면 가운데 작은 창에서 튼다');
    await clean51(dev, width + ' 작은 창', '#bigPop');
    const pop = await dev.p.evaluate(() => { const slot = document.querySelector('#bigPop .bpSlot'), b = slot.getBoundingClientRect(), top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); const w = document.querySelector('#bigPop .bpWords b'), q = w.getBoundingClientRect(), wt = document.elementFromPoint(q.left + Math.min(q.width / 2, 20), q.top + q.height / 2); return { video: slot.contains(top), words: w.textContent, wordsSeen: w === wt || w.contains(wt), inView: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth }; });
    assert.deepEqual(pop, { video: true, words: '순간 4', wordsSeen: true, inView: true }, width + ': 작은 창의 영상과 한마디가 화면 안에서 가려지지 않는다');
    await dev.p.locator('#bigPop .bpX').click();
    await dev.p.waitForFunction(() => document.getElementById('bigPop').hidden, null, { timeout: 5000 });
    s = await state51(dev);
    assert.deepEqual([s.popOpen, s.playing, s.at], [false, false, 3], width + ': ✕ 로 닫으면 멈추고 같은 순간');
    await dev.p.locator('#seeBig').click();
    await dev.p.waitForFunction(() => !document.getElementById('treePage').classList.contains('bigStage'), null, { timeout: 5000 });
    s = await state51(dev);
    assert.deepEqual([s.stage, s.seeShown, s.at], [false, true, 3], width + ': 전체 보기를 닫아도 같은 순간(4번째)');
    assert.deepEqual(dev.errors, [], width + ': /v51/ 트리 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3063 M4a-1 /v51/ 트리 화면: 우리 고침이 /v51/ 에서도 지켜진다 — #2951·#2955·#2972·#2954·#2978·재생 실패 101·150', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const key = await save51(dev, 'love', 3, '고침 트리');
  await save51(dev, 'love', 1, '받는 트리');
  await open51(dev, key);
  // #2951: 끝 ↔ 처음 넘기기 · 번호 판
  await p.locator('#seePrev').click();
  await p.waitForFunction(() => TreePage.at === 2, null, { timeout: 5000 });
  await p.locator('#seeNext').click();
  await p.waitForFunction(() => TreePage.at === 0, null, { timeout: 5000 });
  await p.locator('#seeAt').click();
  assert.equal(await p.evaluate(() => document.querySelectorAll('#atMenu button').length), 3, '#2951: 번호 판에 순간 수만큼 번호');
  await p.locator('#atMenu button').nth(2).click();
  await p.waitForFunction(() => TreePage.at === 2, null, { timeout: 5000 });
  // #2955: 영상 보기 4종이 그대로 있고, 전체 보기와 클래스가 섞이지 않는다
  await p.locator('#seeViewWide').click();
  assert.equal(await p.evaluate(() => document.getElementById('treePage').classList.contains('wide')), true, '#2955: 넓게 보기는 wide');
  await p.locator('#seeBig').click();
  await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage'), null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => document.getElementById('treePage').classList.contains('bigStage') && document.getElementById('treePage').classList.contains('wide')), true, '#2955: 전체 보기(bigStage)는 넓게 보기(wide) 설정을 지우지 않는다');
  await p.locator('#seeBig').click();
  await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('bigStage'), null, { timeout: 5000 });
  await p.locator('#seeViewNormal').click();
  assert.deepEqual(await p.evaluate(() => ['seeViewNormal', 'seeViewWide', 'seeViewSolo', 'seeFs'].map((id) => !!document.getElementById(id))), [true, true, true, true], '#2955: 보통·넓게·영상만·전체 화면 단추');
  // #2972: 흐르는 댓글 끄기 · 보기 바꾸기의 "이 순간 댓글"
  await p.locator('#say [data-strip=flow]').click();
  assert.equal(await p.evaluate(() => document.getElementById('band').hidden), true, '#2972: 켜진 칸을 다시 누르면 흐르는 댓글이 꺼진다');
  await p.locator('#say [data-strip=flow]').click();
  await p.locator('#seeShape').click();
  await p.locator('#shapeMenu .talk').click();
  await p.waitForFunction(() => !document.getElementById('sidePanel').hidden, null, { timeout: 5000 });
  // #2954 · #2978: ⋯ 로 가운데 순간을 다른 트리로 옮겼다가 되돌리면 같은 자리
  await p.locator('#seeTalk').click();
  await p.locator('#seePrev').click();
  await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 5000 });
  const want = await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey));
  await p.locator('#seeMenu').click();
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#momentMenu button')].map((b) => b.textContent)), ['다른 트리로 옮기기', '지우기'], '#2954: ⋯ 메뉴');
  await p.locator('#momentMenu button', { hasText: '다른 트리로 옮기기' }).click();
  await p.locator('#momentMenu button', { hasText: '받는 트리' }).click();
  await p.waitForFunction(() => TreePage.tree.moments.length === 2, null, { timeout: 8000 });
  await p.locator('#toast button').click();
  await p.waitForFunction(() => TreePage.tree.moments.length === 3, null, { timeout: 8000 });
  assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), want, '#2978: 되돌리면 원래 자리(가운데)');
  // 재생 실패: 101(재생 불가 요청) · 150(임베드 거절)은 "여기서는 재생이 막힌 영상이에요", 그 밖은 "볼 수 없는 영상이에요"
  const failMsg = async (code) => {
    await p.evaluate((code) => { window.__yt.fail = true; window.__yt.failCode = code; document.getElementById('toast').textContent = ''; }, code);
    await p.evaluate(() => TreePage.play(TreePage.tree.moments[0].momentKey));
    await p.waitForFunction(() => /막힌 영상이에요|볼 수 없는 영상이에요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 8000 });
    return p.evaluate(() => document.getElementById('toast').textContent);
  };
  for (const code of [101, 150]) assert.match(await failMsg(code), /여기서는 재생이 막힌 영상이에요/, '재생 실패 ' + code + ' 안내');
  await p.evaluate(() => { TreePage.tree.moments.forEach((m) => { m.out = false; }); });
  assert.match(await failMsg(2), /볼 수 없는 영상이에요/, '그 밖의 재생 실패 안내');
  assert.deepEqual(dev.errors, [], '/v51/ 우리 고침 확인 화면 오류 0');
  await dev.ctx.close();
});

// ---------- #3063 M4a-2: 전체 지도 · v6.17 보기(마인드맵 · 나무 · 꽃 나무 · 재생목록) · 벚꽃 나무 · 별밤 ----------
const inSlot51 = (sel) => (window.__yt?.players || []).some((p) => !p.destroyed && !!document.querySelector(sel)?.contains(p.iframe));
const lastMuted51 = () => { const live = (window.__yt?.players || []).filter((p) => !p.destroyed); return live.length ? (live.at(-1).opts.playerVars || {}).mute === 1 : null; };

test('#3063 M4a-2 /v51/ 전체 지도: 지금 순간이 지도 옆 칸(차례로는 카드 안)에서 소리 없이 돌고, 닫으면 왼쪽 칸에서 같은 순간이 이어 돈다 · v6.17 보기 넷(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const key = await save51(dev, 'mind', 6, '지도 트리');
    await open51(dev, key);
    // 마인드맵(v6.17): 가운데 하트 · 감정 가지 · 순간 카드. 감정 고르기(B)는 열리지 않는다.
    const mind = await dev.p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, host = r.firstElementChild; return { cls: host.className, core: !!r.querySelector('.core'), leaves: r.querySelectorAll('.leafy').length }; });
    assert.ok(mind.cls.includes('mmap') && mind.core && mind.leaves === 6, width + ': v6.17 마인드맵 — ' + JSON.stringify(mind));
    // 폰에서는 모양 칸이 첫 화면 아래에 있다(아래 메뉴 줄 뒤) — 칸을 화면 가운데로 굴린 뒤에 잰다.
    await dev.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' }));
    await clean51(dev, width + ' 마인드맵');
    await dev.p.locator('#seeStill').click();
    await dev.p.waitForFunction(inSlot51, '#seeSlot', { timeout: 8000 });
    // 하트를 누르면 전체 지도. 지금 순간이 옆 작은 칸에서 소리 없이 돈다.
    await dev.p.evaluate(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.core').click());
    await dev.p.waitForFunction(() => Detail.open && !document.getElementById('mapAll').hidden, null, { timeout: 5000 });
    await dev.p.waitForFunction(inSlot51, '#mapAll .mapSideSlot', { timeout: 8000 });
    let s = await dev.p.evaluate(() => ({ at: TreePage.at, playing: TreePage.playing, kinds: [...document.querySelectorAll('.mapKinds button')].map((b) => b.textContent), hint: document.querySelector('#mapAll .mapHint').hidden && !document.querySelector('#mapAll .mapHint').textContent, history: !!history.state?.map }));
    assert.deepEqual(s, { at: 0, playing: true, kinds: ['둥글게', '감정별', '차례로'], hint: true, history: true }, width + ': 전체 지도 — 옆 칸에서 재생, 감정별 안내(B)는 숨김');
    assert.equal(await dev.p.evaluate(lastMuted51), true, width + ': 전체 지도에서는 소리 없이 돈다');
    await clean51(dev, width + ' 전체 지도(둥글게)', '#mapAll');
    // 차례로: 가운데 큰 카드 안에 재생기가 앉는다.
    await dev.p.locator('.mapKinds button[data-kind=story]').click();
    await dev.p.waitForFunction(inSlot51, '#mapAll .dc.on .seatIn', { timeout: 8000 });
    assert.equal(await dev.p.evaluate(lastMuted51), true, width + ': 차례로 — 카드 안에서도 소리 없이');
    await clean51(dev, width + ' 전체 지도(차례로)', '#mapAll');
    const atMap = await dev.p.evaluate(() => TreePage.at);
    // ✕ 로 닫으면 왼쪽 칸에서 같은 순간이 이어 돈다.
    await dev.p.locator('.mapKinds button[data-kind=ring]').click();
    await dev.p.locator('#mapAll .mapShut').click();
    await dev.p.waitForFunction(() => !Detail.open && document.getElementById('mapAll').hidden, null, { timeout: 5000 });
    await dev.p.waitForFunction(inSlot51, '#seeSlot', { timeout: 8000 });
    s = await dev.p.evaluate(() => ({ at: TreePage.at, playing: TreePage.playing, history: !!history.state?.map }));
    assert.equal(s.playing, true, width + ': 지도를 닫으면 작은 창(왼쪽 칸)에서 이어 돈다');
    assert.ok(s.at === atMap || s.at === (atMap + 1) % 6, width + ': 같은 순간에서 이어진다(지도 ' + atMap + ' → ' + s.at + ')');
    assert.equal(s.history, false, width + ': 지도 기록을 걷었다');
    // 나무 · 꽃 나무 · 밤 덩굴 · 재생목록(v6.17): 그려지고 누름 칸이 깨끗하다.
    for (const [skin, mark] of [['love', '.field .twig .node'], ['bloom', '.field.tone0 .twig'], ['vine', '.field.tone0 .twig'], ['list', 'ol li [data-pick]']]) {
      const k = await save51(dev, skin, 4, skin + ' 트리');
      await open51(dev, k);
      const n = await dev.p.evaluate((mark) => document.querySelector('#treeShape .limeBox').shadowRoot.querySelectorAll(mark).length, mark);
      assert.ok(n >= 4, width + ': ' + skin + ' 보기가 그려진다(' + n + ')');
      await dev.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' }));
      await clean51(dev, width + ' ' + skin, '#treeShape');
    }
    assert.deepEqual(dev.errors, [], width + ': 오류 0');
    await dev.ctx.close();
  }
});

test('#3063 M4a-2 /v51/ 벚꽃 나무 · 별밤: 모양 바꾸기로 고르면 저장되고 다시 열어도·공유 링크로 열어도 그 모양 · 전체 보기 하늘 · 움직임 줄이기 · 44px(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const shareId = 'share' + 'Q'.repeat(20);
  let key = '';
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    if (!key) {
      // 새 트리의 기본 모양은 그대로다(벚꽃 나무가 아니다).
      const plain = await dev.p.evaluate(async (ms) => (await account.save({ name: '기본 트리', moments: ms })).key, MOMENTS.slice(0, 1).map((m, i) => ({ ...m, momentKey: 'plain-moment-' + i })));
      await open51(dev, plain);
      assert.notEqual(await dev.p.evaluate(() => TreePage.tree.skin), 'blossom', '새 트리의 기본 모양은 바꾸지 않는다');
      key = await save51(dev, 'mind', 5, '장면 트리');
      await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
    }
    await open51(dev, key);
    for (const [skin, name] of [['blossom', '벚꽃 나무'], ['starry', '별밤']]) {
      await dev.p.locator('#seeShape').click();
      await dev.p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
      await dev.p.locator('#shapeMenu button').filter({ hasText: new RegExp('^' + name + '$') }).click();
      await dev.p.waitForFunction((skin) => document.getElementById('treeShape').dataset.shape === skin, skin, { timeout: 5000 });
      await dev.p.waitForFunction(async ({ key, skin }) => (await ServerApi.readTreeExtras({ treeId: key }))?.skin === skin, { key, skin }, { timeout: 8000 });
      // 기기 값(캐시)도 같아진 뒤에 다시 연다 — 공용 server-api.js 의 pullExtras 가 저장 사이에 옛 값을 덮어쓸 수 있다(보고만, /v5/ 파일은 고치지 않음).
      await dev.p.waitForFunction(async ({ key, skin }) => (await ServerApi.readExtras({ treeId: key }))?.skin === skin, { key, skin }, { timeout: 8000 });
      // 다시 열어도 그 모양
      await dev.p.reload({ waitUntil: 'load' });
      await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
      await dev.p.waitForTimeout(500);
      const got = await dev.p.evaluate(() => ({ skin: TreePage.tree.skin, shape: document.getElementById('treeShape').dataset.shape, buds: [...document.querySelectorAll('#treeShape .sc-bud')].filter((b) => !b.hidden).length }));
      assert.deepEqual(got, { skin, shape: skin, buds: 5 }, width + ': ' + name + ' 저장 → 다시 열어도 그 모양');
      await dev.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' }));
      await clean51(dev, width + ' ' + name + '(작은 판)', '#treeShape');
      // 전체 보기: 장면 하늘이 화면 뒤를 덮고 어둡게, 다른 것은 가리지 않는다. 움직임 줄이기면 도는 움직임이 없다.
      await dev.p.locator('#seeBig').click();
      await dev.p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage') && !document.getElementById('sceneSky').hidden, null, { timeout: 5000 });
      await dev.p.waitForTimeout(500);
      const sky = await dev.p.evaluate(() => { const s = document.getElementById('sceneSky').getBoundingClientRect(), p = document.getElementById('treePage').getBoundingClientRect(); return { dark: document.getElementById('treePage').classList.contains('dark'), covers: Math.abs(s.width - p.width) < 2 && Math.abs(s.height - p.height) < 2, bg: getComputedStyle(document.getElementById('sceneSky')).backgroundColor !== 'rgba(0, 0, 0, 0)', moving: document.getAnimations().filter((a) => a.playState === 'running').length }; });
      assert.deepEqual(sky, { dark: true, covers: true, bg: true, moving: 0 }, width + ': ' + name + ' 전체 보기 — 하늘 · 움직임 줄이기');
      await clean51(dev, width + ' ' + name + '(전체 보기)', '#treePage');
      await dev.p.locator('#seeBig').click();
      await dev.p.waitForFunction(() => !document.getElementById('treePage').classList.contains('bigStage') && document.getElementById('sceneSky').hidden, null, { timeout: 5000 });
    }
    assert.deepEqual(dev.errors, [], width + ': 오류 0');
    await dev.ctx.close();
  }
  // 남이 공유 링크로 열어도(다른 계정 · 손님) 그 모양(마지막에 고른 별밤)
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await other.go('/v51/tree?t=' + shareId);
  await other.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeShape').dataset.shape, null, { timeout: 20000 });
  assert.deepEqual(await other.p.evaluate(() => [TreePage.tree.mine, TreePage.tree.skin, document.getElementById('treeShape').dataset.shape]), [false, 'starry', 'starry'], '다른 계정이 공유 링크로 열어도 별밤');
  const guest = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } });
  const gp = await guest.newPage();
  await gp.goto(server.origin + '/v51/tree?t=' + shareId, { waitUntil: 'load' });
  await gp.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeShape').dataset.shape, null, { timeout: 20000 });
  assert.deepEqual(await gp.evaluate(() => [TreePage.tree.skin, document.getElementById('treeShape').dataset.shape]), ['starry', 'starry'], '손님이 공유 링크로 열어도 별밤');
  assert.deepEqual(other.errors, [], '다른 계정 화면 오류 0');
});

// #3063 묶음 2: 작은 누름 칸 44px · 토스트·정렬 칩·놀이 제목·월드컵 선택 대비 4.5:1.
// CI 에서 가장 짧은 화면 시험 파일이라 여기에 둔다(새 시험 파일 없음). 측정은 화면의 실제 사각형·효과 바탕으로 잰다.
test('#3063 묶음 2: 누름 칸 44px와 글자 대비 4.5:1 — 담기 트리 이름·작은 단추·보드 핀·토스트·정렬 칩·놀이 제목·월드컵 선택', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z';
  const server = await startV5Server({ root: SITE, moments: [{ id: 'b2-pub-moment', videoId: VIDEO, shareId: SHARE_B, treeTitle: '공개 트리', title: '영상', note: '좋아', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const BRANDS = ['#ffe04d', '#ff8fb1', '#b9a8ff', '#ffb35c', '#d6f77a', '#7fe0c8', '#8fb8ff'];
  const installRatio = (p) => p.evaluate(() => {
    const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const q = m[1].split(/[,\s/]+/).map(Number); return { r: q[0], g: q[1], b: q[2], a: q[3] === undefined ? 1 : q[3] }; };
    const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const mix = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
    window.__bg = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) layers.push(c); } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (let i = layers.length - 1; i >= 0; i--) bg = mix(layers[i], bg); return bg; };
    window.__ratio = (el) => { if (!el) return 0; const cs = getComputedStyle(el); const fg = parse(cs.color), bg = window.__bg(el); const f = mix(fg, bg); const a = lum(f), b = lum(bg); return +(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))).toFixed(2); };
  });
  const MOMENTS3 = (V) => [0, 1, 2].map((i) => ({ momentKey: 'b2-moment-00000' + (i + 1), id: V, start: 1 + i * 4, hit: 2 + i * 4, end: 4 + i * 4, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1) }));
  const deviceAt = async (width, height, { theme = 'dark', lang = 'ko' } = {}) => {
    const mobile = width <= 844 && height <= 900 && !(width === 768 && height === 1024);
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    await ctx.addInitScript(({ theme, lang }) => { try { localStorage.setItem('lt72.theme', theme); localStorage.setItem('lt72.lang', lang); } catch { } }, { theme, lang });
    const q = await ctx.newPage();
    const errors = [];
    q.on('pageerror', (e) => errors.push(String(e)));
    await q.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await q.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    return { ctx, p: q, errors, go: (path) => q.goto(server.origin + path, { waitUntil: 'load' }) };
  };

  // 360: 담기 트리 이름 칸(4) · 홈 가지·트리 목록 팔로우(5) · 보드 핀(11) · 결과 쪽지 입력칸(5) · 토스트(10)
  const dev = await deviceAt(360, 640);
  const { p } = dev;
  await installRatio(p);
  const key = await p.evaluate(async ([V, ms]) => (await account.save({ name: '묶음2 트리', skin: 'love', moments: ms })).key, [VIDEO, MOMENTS3(VIDEO)]);
  for (const base of ['/v51/', '/v5/']) {
    await dev.go(base);
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(200);
    await p.locator('#menu [data-do=add]').click();
    await p.waitForFunction(() => !document.getElementById('composer').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(200);
    const personH = await p.evaluate(() => document.getElementById('person').getBoundingClientRect().height);
    assert.ok(personH >= 43.5, base + ' 360 담기 트리 이름 칸 높이 44px: ' + personH.toFixed(1));
  }
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.querySelectorAll('.branch').length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  const branchHit = await p.evaluate(auditHitOwners, { only: '.branch' });
  assert.ok(branchHit.count >= 1, '홈 가지 단추를 찾았다');
  assert.deepEqual([branchHit.small, branchHit.misses, branchHit.overlaps], [[], [], []], '홈 가지 누름 칸 44px·겹침 0 — ' + JSON.stringify(branchHit.small));
  const savedB = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeB', subject: '나', title: '공개 트리', createdAt: stamp, updatedAt: stamp, coverMomentId: 'treeB-m1', moments: [{ id: 'treeB-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '영상', note: '좋아', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }] }] }, expectedRevision: 0, clientKey: 'seed-treeB', requestHash: 'h-treeB' });
  assert.equal(savedB.status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  await dev.go('/v51/trees');
  await p.waitForFunction(() => !document.getElementById('treesPage').hidden && document.querySelectorAll('#treesPage .cardFollow').length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  const followHit = await p.evaluate(auditHitOwners, { only: '#treesPage .cardFollow' });
  assert.ok(followHit.count >= 1, '트리 목록 팔로우 단추를 찾았다');
  assert.deepEqual([followHit.small, followHit.misses, followHit.overlaps], [[], [], []], '트리 목록 팔로우 누름 칸 44px·겹침 0 — ' + JSON.stringify(followHit.small));

  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  const pickShape = async (q, name) => {
    if (await q.evaluate(() => document.getElementById('shapeMenu').hidden)) { await q.locator('#seeShape').click(); await q.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 4000 }); }
    await q.locator('#shapeMenu button', { hasText: name }).first().click();
    await q.waitForTimeout(800);
    await q.evaluate(() => document.getElementById('treeShape').again?.());
    await q.waitForTimeout(300);
  };
  await pickShape(p, '보드');
  const boardInfo = await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    const cards = [...root.querySelectorAll('.pinboard .card')].filter((c) => c.querySelector('button.pin')).map((c) => {
      const cr = c.getBoundingClientRect(), pin = c.querySelector('button.pin'), pr = pin.getBoundingClientRect();
      const at = root.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
      const pinAt = root.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2);
      return { centerIsPin: at === pin || pin.contains(at), pinW: pr.width, pinH: pr.height, pinHit: pinAt === pin || pin.contains(pinAt), cover: pinAt ? (pinAt.className || pinAt.tagName).toString().slice(0, 30) : null, pinY: pr.top, cardY: cr.top };
    });
    return cards;
  });
  assert.ok(boardInfo.length >= 1, '보드 핀 단추가 있다');
  for (const b of boardInfo) {
    assert.equal(b.centerIsPin, false, '360 보드 카드 가운데를 핀 단추가 덮지 않는다');
    assert.ok(b.pinW >= 43.5 && b.pinH >= 43.5 && b.pinHit, '보드 핀 누름 칸 44px·누를 수 있음 ' + JSON.stringify(b));
  }

  // 결과 화면 쪽지 입력칸(한마디 남기기) — 360에서도 44px 이상
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await p.evaluate(async (V) => {
    const m = { momentKey: 'plMom30630001', id: V, start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '여기', memo: '', shape: '하트', vertical: false, videoTitle: '영상', home: { key: 'b2ResultHome0001' } };
    Store.setResult({ kind: 'play', name: '여기서 멈춰', skin: 'love', characterId: 'laugh', moments: [m], play: { id: 'stop', name: '여기서 멈춰', version: 1, mode: 'solo', turns: [{ at: 0, choice: '여기' }], score: 0, result: '여기', big: null, custom: false }, dare: '', versus: '' });
    await Store.saveResult(); LT.swap('/result');
  }, VIDEO);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('#say [data-strip=memo]')?.click());
  await p.waitForTimeout(400);
  const noteForm = await p.evaluate(() => {
    const inp = document.querySelector('#paperSlot #noteForm input'), btn = document.querySelector('#paperSlot #noteForm button');
    if (!inp || !btn) return null;
    const a = inp.getBoundingClientRect(), b = btn.getBoundingClientRect();
    return { iw: a.width, ih: a.height, bw: b.width, bh: b.height };
  });
  assert.ok(noteForm && noteForm.iw >= 43.5 && noteForm.ih >= 43.5 && noteForm.bw >= 43.5 && noteForm.bh >= 43.5, '360 결과 쪽지 입력칸·남기기 단추 44px: ' + JSON.stringify(noteForm));

  // 토스트 안 단추(10): 두 테마 × 일곱 친구 색 모두 44px·4.5:1 (v51·v5 공용)
  for (const base of ['/v51/', '/v5/']) {
    await dev.go(base);
    await p.waitForFunction(() => typeof LT === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
    await installRatio(p);
    await p.waitForTimeout(200);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await p.evaluate(([hex, theme]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          LT.toast('안내', ['다시 보기', () => { }], 5000);
          const b = document.getElementById('toast').querySelector('button');
          return { h: b.getBoundingClientRect().height, ratio: window.__ratio(b) };
        }, [hex, theme]);
        assert.ok(m.h >= 43.5, base + ' ' + theme + ' ' + hex + ' 토스트 단추 높이 44px: ' + m.h.toFixed(1));
        assert.ok(m.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 토스트 단추 대비 4.5: ' + m.ratio);
      }
      await p.evaluate(() => { try { document.getElementById('toast').hidePopover(); } catch { } });
    }
  }
  await dev.ctx.close();

  // 360 태국어: 순간 목록 랜덤 단추(5) · 댓글 판 닫기(5)
  const th = await deviceAt(360, 640, { lang: 'th' });
  await th.go('/v51/moments');
  await th.p.waitForFunction(() => !document.getElementById('moments').hidden && document.getElementById('mmRandom'), null, { timeout: 15000 });
  await th.p.waitForTimeout(400);
  const randW = await th.p.evaluate(() => { const r = document.getElementById('mmRandom').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(randW.w >= 43.5 && randW.h >= 43.5, '태국어 순간 목록 랜덤 단추 44px: ' + JSON.stringify(randW));
  await th.go('/v51/tree?t=' + encodeURIComponent(key));
  await th.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await th.p.waitForTimeout(400);
  await th.p.locator('#seeTalk').click();
  await th.p.waitForFunction(() => !document.getElementById('sidePanel').hidden && !!document.querySelector('#sidePanel header .plain'), null, { timeout: 5000 });
  await th.p.waitForTimeout(250);
  const talkClose = await th.p.evaluate(() => { const r = document.querySelector('#sidePanel header .plain').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(talkClose.w >= 43.5 && talkClose.h >= 43.5, '태국어 댓글 판 닫기 단추 44px: ' + JSON.stringify(talkClose));
  assert.deepEqual(th.errors, [], '태국어 화면 오류 0');
  await th.ctx.close();

  // 768: 서른 칸 · 달력 · 마인드맵 빈 가지(5)
  const d768 = await deviceAt(768, 1024);
  const p768 = d768.p;
  await d768.go('/v51/tree?t=' + encodeURIComponent(key));
  await p768.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key, null, { timeout: 15000 });
  await p768.waitForTimeout(400);
  await pickShape(p768, '서른 칸');
  const cells = await p768.evaluate(() => [...document.querySelectorAll('#treeShape .cells button.cell')].map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }));
  assert.ok(cells.length >= 1 && cells.every((c) => c.w >= 43.5 && c.h >= 43.5), '768 서른 칸 단추 44px: ' + JSON.stringify(cells.slice(0, 2)));
  const cellsHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([cellsHit.small, cellsHit.overlaps], [[], []], '768 서른 칸 누름 칸 44px·겹침 0 — ' + JSON.stringify(cellsHit.small));
  await pickShape(p768, '달력');
  const cal = await p768.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; return [...root.querySelectorAll('.calendar .leafday .node')].map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }); });
  assert.ok(cal.length >= 1 && cal.every((c) => c.w >= 43.5 && c.h >= 43.5), '768 달력 순간 단추 44px: ' + JSON.stringify(cal));
  const calHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([calHit.small, calHit.overlaps], [[], []], '768 달력 누름 칸 44px·겹침 0 — ' + JSON.stringify(calHit.small));
  await pickShape(p768, '마인드맵');
  const mind = await p768.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; const b = root.querySelector('.mmap .bud'); const r = b.getBoundingClientRect(); const at = root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { w: r.width, h: r.height, hit: at === b || b.contains(at) }; });
  assert.ok(mind.w >= 43.5 && mind.h >= 43.5 && mind.hit, '768 마인드맵 빈 가지 담기 44px: ' + JSON.stringify(mind));
  const mindHit = await p768.evaluate(auditHitOwners, {});
  assert.deepEqual([mindHit.small, mindHit.overlaps], [[], []], '768 마인드맵 누름 칸 44px·겹침 0 — ' + JSON.stringify(mindHit.small));
  assert.deepEqual(d768.errors, [], '768 화면 오류 0');
  await d768.ctx.close();

  // 정렬 칩 대비(13): 밝게·어둡게 × 일곱 친구 색, 고른 칩은 굵기·바탕으로도 다르다
  const wide = await deviceAt(1366, 768);
  const pw = wide.p;
  await installRatio(pw);
  for (const path of ['/v51/moments', '/v51/trees']) {
    await wide.go(path);
    await pw.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && (document.querySelectorAll('#moments .mmSort button').length > 0 || document.querySelectorAll('#treesPage #trSort .swap button').length > 0), null, { timeout: 15000 });
    await installRatio(pw);
    await pw.waitForTimeout(400);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await pw.evaluate(([hex, theme, path]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          const sel = path.includes('moments') ? '#moments .mmSort button' : '#treesPage #trSort .swap button';
          const btns = [...document.querySelectorAll(sel)];
          const cs = (b) => getComputedStyle(b);
          const on = btns.find((b) => b.getAttribute('aria-pressed') === 'true'), off = btns.find((b) => b.getAttribute('aria-pressed') === 'false');
          return {
            n: btns.length, ratios: btns.map((b) => window.__ratio(b)),
            fwOn: on ? Number(cs(on).fontWeight) : 0, fwOff: off ? Number(cs(off).fontWeight) : 0,
            bgOn: on ? cs(on).backgroundColor : '', bgOff: off ? cs(off).backgroundColor : ''
          };
        }, [hex, theme, path]);
        assert.ok(m.n >= 2, path + ' 정렬 칩이 있다');
        for (const r of m.ratios) assert.ok(r >= 4.5, path + ' ' + theme + ' ' + hex + ' 정렬 칩 대비 4.5: ' + r);
        assert.ok(m.fwOn > m.fwOff || m.bgOn !== m.bgOff, path + ' ' + theme + ' 고른 칩이 색 말고도 굵기·바탕으로 구별된다');
      }
    }
  }

  // 놀이 '뭐야, 이 사람?' 밝게 테마 제목 대비(16) — v51·v5 공통
  for (const base of ['/v51/', '/v5/']) {
    for (const theme of ['light', 'dark']) {
      await wide.go(base);
      await pw.waitForFunction(() => typeof Arcade === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
      await installRatio(pw);
      await pw.waitForTimeout(300);
      await pw.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      await pw.evaluate(() => Arcade.open('whothis'));
      await pw.waitForFunction(() => { const r = document.getElementById('arcade')?.shadowRoot; return r?.querySelector('#modal')?.open && !!r.querySelector('#dialogTitle'); }, null, { timeout: 8000 });
      await pw.waitForTimeout(400);
      await pw.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.gskip')?.click());
      await pw.waitForTimeout(150);
      const m = await pw.evaluate(() => {
        const r = document.getElementById('arcade').shadowRoot;
        const modal = r.querySelector('#modal'), h = r.querySelector('#dialogTitle'), cs = getComputedStyle(modal);
        return { bg: cs.backgroundColor, img: cs.backgroundImage, ratio: window.__ratio(modal), tone: getComputedStyle(h).getPropertyValue('--tone') };
      });
      assert.notEqual(m.bg, 'rgba(0, 0, 0, 0)', base + ' ' + theme + ' 뭐야 이 사람 모달 바탕이 비어 있지 않다');
      assert.notEqual(m.img, 'none', base + ' ' + theme + ' 뭐야 이 사람 모달 바탕 그림이 있다');
      assert.ok(m.ratio >= 4.5, base + ' ' + theme + ' 뭐야 이 사람 제목 대비 4.5: ' + m.ratio);
      await pw.evaluate(() => { try { document.getElementById('arcade').shadowRoot.querySelector('#modal').close(); } catch { } });
    }
  }

  // 세계 이상형 월드컵 고른 칸(17): 밝게·어둡게 × 일곱 친구 색 — 탭·분야 칩·고른 순간
  for (const base of ['/v51/', '/v5/']) {
    await wide.go(base);
    await pw.waitForFunction(() => typeof CupUi === 'object' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
    await installRatio(pw);
    await pw.waitForTimeout(300);
    await pw.evaluate(() => CupUi.openList());
    await pw.waitForFunction(() => document.getElementById('cupBox')?.open === true, null, { timeout: 10000 });
    await pw.waitForTimeout(400);
    await pw.locator('#cupBox').locator('#cupNew').click();
    await pw.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTogglePicker'), null, { timeout: 10000 });
    await pw.locator('#cupBox').locator('#cupTogglePicker').click();
    await pw.waitForFunction(() => document.querySelectorAll('#cupBox .cupPickRow').length > 0, null, { timeout: 10000 });
    await pw.locator('#cupBox').locator('.cupPickRow').first().click();
    await pw.waitForTimeout(150);
    for (const theme of ['light', 'dark']) {
      for (const hex of BRANDS) {
        const m = await pw.evaluate(([hex, theme]) => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.setProperty('--brand', hex);
          const q = (s) => document.querySelector(s);
          const row = q('#cupBox .cupPickRow[aria-pressed=true]');
          const rowOff = q('#cupBox .cupPickRow[aria-pressed=false]');
          const sel = [...document.querySelectorAll('#cupBox [aria-pressed=true]')].filter((e) => e.getClientRects().length);
          const un = [...document.querySelectorAll('#cupBox [aria-pressed=false]')].filter((e) => e.getClientRects().length);
          return {
            sel: sel.map((e) => ({ cls: String(e.className).slice(0, 20), ratio: window.__ratio(e) })),
            pick: row ? { ratio: window.__ratio(row), fw: Number(getComputedStyle(row).fontWeight), bg: getComputedStyle(row).backgroundColor } : null,
            pickOff: rowOff ? { fw: Number(getComputedStyle(rowOff).fontWeight), bg: getComputedStyle(rowOff).backgroundColor } : null,
            anyOff: un[0] ? Number(getComputedStyle(un[0]).fontWeight) : 0
          };
        }, [hex, theme]);
        assert.ok(m.sel.length >= 1, base + ' 월드컵 고른 칸이 있다');
        for (const s of m.sel) assert.ok(s.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 월드컵 고른 칸 대비 4.5: ' + JSON.stringify(s));
        assert.ok(m.pick && m.pick.ratio >= 4.5, base + ' ' + theme + ' ' + hex + ' 월드컵 고른 순간 대비 4.5: ' + JSON.stringify(m.pick));
        assert.ok(m.pick.fw > m.pickOff.fw || m.pick.bg !== m.pickOff.bg, base + ' ' + theme + ' 고른 순간이 색 말고도 굵기·바탕으로 구별된다');
      }
    }
    await pw.evaluate(() => { try { document.getElementById('cupBox').close(); } catch { } });
  }
  assert.deepEqual(wide.errors, [], '넓은 화면 오류 0');
  await wide.ctx.close();
});

const layBrowser = async (t, opts = {}) => {
  const server = await startV5Server({ root: SITE, ...opts });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};

test('#3063 v51 배치 2: 좁은 트리 — 댓글 칸 120px 이상 · 반복·섞기·소리는 [더보기] 안 · 폭이 바뀌어도 재생과 쓰던 댓글이 남는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t), SHARE = 'share' + 'L'.repeat(20);
  let key = '';
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    key = key || await layTree(p);
    await layOpen(dev, key, lang);
    for (const [w, h] of [[320, 640], [360, 640], [390, 844], [760, 900], [768, 1024], [844, 390]]) {
      await laySize(p, w, h);
      assert.deepEqual(await layBad(p, '#see'), [], lang + ' ' + w);
      const input = await p.evaluate(() => document.getElementById('sayText').getBoundingClientRect().width);
      assert.ok(input >= 120, lang + ' ' + w + ': 댓글 칸 ' + input);
    }
    await dev.ctx.close();
  }
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const items = (p) => p.evaluate(() => [...document.querySelectorAll('#momentMenu button')].map((b) => b.textContent + (b.hasAttribute('aria-pressed') ? ':' + b.getAttribute('aria-pressed') + ':' + (getComputedStyle(b, '::after').content.includes('✓') ? '✓' : '') : '')));
  const own = await device(browser, server.origin, { width: 390 }), { p } = own;
  await layOpen(own, key);
  await p.locator('#seeMenu').click();
  assert.deepEqual(await items(p), ['다른 트리로 옮기기', '지우기', '반복:true:✓', '섞기:false:'], '주인의 [더보기]');
  await p.locator('#momentMenu button', { hasText: '섞기' }).click();
  await p.locator('#seeMenu').click();
  assert.ok((await items(p)).includes('섞기:true:✓'), '켜진 것이 메뉴 안에서 보이고 읽힌다');
  await p.locator('#momentMenu button', { hasText: '섞기' }).click();
  // 재생 중 화면을 돌려도 영상을 새로 부르거나 멈추지 않고, 쓰던 댓글이 남는다.
  await p.locator('#seePlay').click();
  await p.waitForFunction(() => TreePage.playing, null, { timeout: 10000 });
  await p.locator('#sayText').fill('쓰던 댓글');
  const before = await p.evaluate(() => ({ loads: window.__yt.loads.length, time: TreePage.time }));
  for (const [w, h] of [[844, 390], [390, 844], [768, 1024], [390, 844]]) {
    await laySize(p, w, h);
    const s = await p.evaluate(() => ({ loads: window.__yt.loads.length, time: TreePage.time, on: TreePage.playing, text: document.getElementById('sayText').value, loop: document.getElementById('seeLoop').getClientRects().length > 0 }));
    assert.deepEqual([s.loads, s.on, s.text, s.loop], [before.loads, true, '쓰던 댓글', w > 760], w + ': 재생 · 쓰던 글 · 밖의 반복 단추');
    assert.ok(s.time >= before.time, w + ': 처음으로 돌아가지 않는다');
  }
  await p.locator('#seeMenu').click();
  assert.ok((await items(p)).includes('소리 켜기:true:✓'), '소리 상태도 메뉴 안에 있다');
  await p.locator('#momentMenu button', { hasText: '소리 켜기' }).click();
  await p.locator('#seeMenu').click();
  assert.ok((await items(p)).includes('소리 켜기:false:'), '소리를 껐다');
  assert.equal(await p.evaluate(() => TreePage.playing), true, '소리를 꺼도 재생은 이어진다');
  assert.deepEqual(own.errors, []);
  // 주인이 아닌 사람과 손님: 주인만 쓰는 항목이 없다. 넓은 화면에는 [더보기] 자체가 없다.
  const other = await device(browser, server.origin, { width: 390, as: 'subject-b' });
  await layOpen(other, SHARE);
  const guest = await fGuest(browser, server.origin, 390, server.origin + '/v51/tree?t=' + SHARE + '&lang=ko');
  await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  for (const who of [other, guest]) {
    await who.p.locator('#seeMenu').click();
    assert.deepEqual(await items(who.p), ['반복:true:✓', '섞기:false:'], '주인이 아니면 보기 단추만');
    await laySize(who.p, 1280, 900);
    assert.deepEqual(await who.p.evaluate(() => ['seeMenu', 'momentMenu', 'seeLoop', 'seeMix'].map((id) => document.getElementById(id).getClientRects().length > 0)), [false, false, true, true], '넓은 화면은 단추가 제자리에');
    assert.deepEqual(who.errors, []);
  }
});

test('#3063 v51 배치 9: 전체 보기의 떠 있는 댓글·메모 줄이 모양 안의 단추를 덮지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  const dev = await langPage(browser, server.origin, 'ko'), { p } = dev;
  for (const skin of ['mind', 'list', 'wall']) {
    const key = await layTree(p, skin);
    for (const [w, h] of [[360, 640], [390, 844], [768, 1024]]) {
      await p.setViewportSize({ width: w, height: h });
      await layOpen(dev, key);
      await p.locator('#seeBig').click();
      await p.waitForFunction(() => document.querySelector('.wideBar')?.getClientRects().length, null, { timeout: 5000 });
      await p.waitForTimeout(300);
      const gap = await p.evaluate(() => document.querySelector('.wideBar').getBoundingClientRect().top - document.getElementById('treeShape').getBoundingClientRect().bottom);
      assert.ok(gap >= 0, skin + ' ' + w + ': 모양 아래 끝과 떠 있는 줄 사이 ' + gap);
    }
  }
  assert.deepEqual(dev.errors, []);
});

test('#3063 v51 배치 21: 놀이 결과 화면의 머리줄 단추가 눌려 겹치지 않고 글자가 다 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of ['ko', 'es', 'th']) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    for (const planted of [false, true]) {
      await dev.go('/v51/?lang=' + lang);
      await p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick, null, { timeout: 20000 });
      await p.evaluate(async ({ moments, planted }) => {
        Store.setResult({ kind: 'play', name: '웃으면 짐', skin: 'love', characterId: 'laugh', moments, play: { id: 'laugh', name: '웃으면 짐', version: 1, mode: '중계', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '끝까지 참았다! 정말 대단해', big: null, custom: false }, dare: '', versus: '' });
        if (planted) { await Store.saveResult(); LT.swap((await Store.plantResult()).path); } else LT.swap('/result', { play: false, mute: true, from: 'home' });
      }, { moments: MOMENTS, planted });
      await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treeAgain').hidden, null, { timeout: 20000 });
      for (const w of [761, 768, 900, 1024, 1366]) {
        await laySize(p, w, 900);
        for (const where of ['#treeTop', '#seeTop', '#seeMore']) assert.deepEqual(await layBad(p, where), [], lang + ' ' + w + ' ' + where + (planted ? ' 심은 뒤' : ''));
      }
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3063 v51 배치 담기: 닫기 단추와 링크 칸이 44px 이상이다(/v51/ · /v5/)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  const dev = await langPage(browser, server.origin, 'ko'), { p } = dev;
  for (const base of ['/v51/', '/v5/']) for (const [w, h] of [[768, 1024], [1366, 768], [844, 390]]) {
    await p.setViewportSize({ width: w, height: h });
    await dev.go(base);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && Store.nick, null, { timeout: 20000 });
    await p.evaluate(() => Composer.open());
    await p.locator('#urlBox input').waitFor();
    await p.waitForTimeout(150);
    const m = await p.evaluate(() => Object.fromEntries(['#composerTop #close', '#urlBox input'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [s, Math.min(r.width, r.height)]; })));
    if (base === '/v51/' || h > 550) assert.ok(m['#composerTop #close'] >= 44, base + ' ' + w + ': 닫기 ' + JSON.stringify(m));
    assert.ok(m['#urlBox input'] >= 44, base + ' ' + w + ': 링크 칸 ' + JSON.stringify(m));
  }
  assert.deepEqual(dev.errors, []);
});

test('#3063 v51 배치 12: 회전 카드의 제목이 잘리지 않고 넘기는 단추가 카드 안에 다 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  const dev = await langPage(browser, server.origin, 'ko'), { p } = dev, key = await layTree(p, 'index');
  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1366, 768]]) {
    await p.setViewportSize({ width: w, height: h });
    await layOpen(dev, key);
    await p.waitForFunction(() => document.getElementById('treeShape').lime?.el.querySelector('.index .page.front b'), null, { timeout: 10000 });
    const bad = await p.evaluate(() => {
      const el = document.getElementById('treeShape').lime.el, bad = [], canvas = el.querySelector('.canvas').getBoundingClientRect();
      for (const b of el.querySelectorAll('.words b')) if (b.scrollHeight > b.clientHeight + 2) bad.push('제목 ' + b.scrollHeight + '>' + b.clientHeight);
      const title = el.querySelector('.page.front b').getBoundingClientRect();
      for (const b of el.querySelectorAll('.turns button')) { const r = b.getBoundingClientRect(); if (r.bottom > canvas.bottom + 0.5 || r.right > canvas.right + 0.5) bad.push('단추 밖'); if (r.left < title.right && r.top < title.bottom && r.bottom > title.top) bad.push('단추가 제목을 덮음'); }
      return bad;
    });
    assert.deepEqual(bad, [], String(w));
  }
  assert.deepEqual(dev.errors, []);
});

test('#3063 v51 배치 14: 전체 지도 카드의 제목이 잘리지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of ['ko']) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await layOpen(dev, await layTree(p), lang);
    await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.heart,.core,[data-full]').click());
    await p.waitForFunction(() => Detail.open, null, { timeout: 5000 });
    for (const [w, h] of [[360, 640], [390, 844], [768, 1024]]) for (const kind of ['ring', 'bundle', 'story']) {
      await laySize(p, w, h);
      await p.locator('.mapKinds [data-kind=' + kind + ']').click();
      await p.waitForTimeout(150);
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.dc .wd b')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().left < innerWidth && b.scrollHeight > b.clientHeight + 2).map((b) => b.textContent + ' ' + b.scrollHeight + '>' + b.clientHeight)), [], lang + ' ' + w + ' ' + kind);
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3063 v51 배치 15: 전체 지도 아래 모양 단추 셋이 크기 단추와 겹치지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of ['ko', 'es']) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await layOpen(dev, await layTree(p), lang);
    await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.heart,.core,[data-full]').click());
    await p.waitForFunction(() => Detail.open, null, { timeout: 5000 });
    for (const [w, h] of [[768, 1024], [844, 390], [1024, 768], [1199, 800], [1200, 800]]) for (const kind of ['ring', 'story']) {
      await laySize(p, w, h);
      await p.locator('.mapKinds [data-kind=' + kind + ']').click();
      await p.waitForTimeout(150);
      assert.deepEqual(await layBad(p, '.mapFoot'), [], lang + ' ' + w + ' ' + kind);
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

// ================= #3063 묶음 3: 키보드와 초점 (공용 lang.js 의 Reach) =================
// 보는 화면 안에서 쓰는 도움 함수: 그림자 안까지 본 지금 초점 · 보이는 단추 찾기 · 창 안의 갈 수 있는 곳.
const keyLib = () => { globalThis.K = {
  deep: (b) => [...b.querySelectorAll('*')].flatMap((e) => (e.shadowRoot ? [e, ...K.deep(e.shadowRoot)] : [e])),
  on: (e) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length > 0,
  now() { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e; },
  find: (s) => K.deep(document).find((e) => e.matches(s) && K.on(e)) || null,
  list: (b) => K.deep(b).filter((e) => e.tabIndex >= 0 && !e.disabled && e.matches('button,a[href],input,textarea,select,[tabindex]') && K.on(e)),
  open: (s) => { const e = document.querySelector(s); return !!e && K.on(e); },
  name: (e) => (!e ? '없음' : e === document.body ? 'body' : e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + e.className + ' ' + (e.ariaLabel || e.textContent || '').trim().slice(0, 16)),
  hidden(e) { for (let p = e; p; p = p.parentElement) if (p.getAttribute('aria-hidden') === 'true') return true; return false; }
}; };
// [이름, 여는 단추, 창, 갈래] — list: 가두지 않고 Tab 으로 나가면 닫힌다 · cover: 가둔다 · ask: 휴대폰에서만 가두고 넓은 화면은 [AI] 자리의 차례
const WINDOWS = [['종', '#bell', '#bellPop', 'list'], ['묻기', '#aiGo', '#askBox', 'ask'], ['언어', '[data-lang-go]', '#langPop', 'list'], ['친구', '#brandToggle', '#brandChoices', 'list'], ['판', '.verOpen', '#verSheet', 'list'], ['전체 지도', '.core', '#mapAll', 'cover'], ['담기', '#menu [data-do=add]', '#composer', 'cover']];
async function walkWindows(p, rows, tag, width) {
  let turn = 0;
  const press = (k) => p.keyboard.press(k), opened = (box) => p.waitForFunction((b) => K.open(b) && document.querySelector(b).contains(K.now()), box, { timeout: 5000 }).then(() => true, () => false);
  for (const [name, by, box, kind] of rows) {
    const at = tag + ' ' + name, trap = kind === 'cover' || (kind === 'ask' && width <= 760);
    const open = async (key) => {
      await p.evaluate((s) => { document.querySelector('#brandHint')?.remove(); const e = K.find(s); e.scrollIntoView({ block: 'center' }); e.focus({ preventScroll: true }); }, by);
      await press(key); return opened(box);
    };
    // 열기: Enter 와 Space 를 번갈아 쓴다.
    assert.ok(await open(turn++ % 2 ? 'Space' : 'Enter'), at + ': 열면 초점이 안으로 — ' + await p.evaluate(() => K.name(K.now())));
    const inn = await p.evaluate(([b, s]) => { const x = document.querySelector(b), o = K.find(s); return { label: x.getAttribute('aria-label') || '', role: x.getAttribute('role') || x.tagName, wide: o?.getAttribute('aria-expanded'), back: ['#flow', '#treePage', '#menu'].filter((q) => K.open(q) && !document.querySelector(q).contains(x) && !K.hidden(document.querySelector(q))), self: K.hidden(x) }; }, [box, by]);
    assert.ok(inn.label && /dialog|group/i.test(inn.role), at + ': 창 이름 — ' + JSON.stringify(inn));
    if (kind !== 'cover') assert.equal(inn.wide, 'true', at + ': 열림 상태');
    assert.equal(inn.self, false, at + ': 창은 읽힌다');
    assert.equal(inn.back.length === 0, trap, at + ': 뒤 화면 ' + (trap ? '은 읽히지 않는다' : '도 그대로 읽힌다') + ' — ' + inn.back);
    // 돌기: 뒤로 첫 자리까지 간 다음 앞으로 끝까지. 안의 모든 것에 닿는다.
    const n = await p.evaluate((b) => { const all = K.list(document.querySelector(b)); globalThis.__left = new Set(all); __left.delete(K.now()); return all.length; }, box);
    const step = (key) => press(key).then(() => p.evaluate((b) => { const x = document.querySelector(b), a = K.now(); __left.delete(a); return { inside: K.open(b) && x.contains(a), first: K.list(x)[0] === a, last: K.list(x).at(-1) === a, open: K.open(b), a: K.name(a) }; }, box));
    for (let i = 0, s; i < n && !(s = await p.evaluate((b) => K.list(document.querySelector(b))[0] === K.now(), box)); i++) { s = await step('Shift+Tab'); assert.ok(s.inside, at + ': Shift+Tab 이 안에 머문다 — ' + s.a); }
    let s = { last: n === 1 };
    for (let i = 0; i < n && !s.last; i++) { s = await step('Tab'); assert.ok(s.inside, at + ': Tab 이 안에 머문다 — ' + s.a); }
    assert.deepEqual(await p.evaluate(() => [...__left].filter(K.on).map(K.name)), [], at + ': Tab · Shift+Tab 으로 안의 모든 것에 닿는다');
    // 나가기
    s = await step('Tab');
    if (trap) { assert.ok(s.inside && s.first, at + ': 끝에서 처음으로 돈다 — ' + s.a); s = await step('Shift+Tab'); assert.ok(s.inside && s.last, at + ': 처음에서 끝으로 돈다 — ' + s.a); }
    else {
      assert.ok(!s.inside && s.a !== 'body', at + ': 끝에서 다음 단추로 나간다 — ' + s.a);
      assert.equal(s.open, kind === 'ask', at + ': 나가면 ' + (kind === 'ask' ? '열린 채' : '닫힌다'));
      if (kind === 'ask') {
        // 넓은 화면의 묻기는 머리줄 오른쪽을 덮는다: 앞뒤로 나간 자리가 창에 가려져 있지 않고, 되돌아오면 창의 끝 · 처음이다.
        const plain = () => p.evaluate(() => { const r = K.now().getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && !e.closest('#askBox'); });
        assert.ok(await plain(), at + ': 앞으로 나간 자리가 보인다 — ' + s.a); assert.ok((await step('Shift+Tab')).last, at + ': 되돌아오면 창의 끝');
        await p.evaluate((b) => K.list(document.querySelector(b))[0].focus(), box); s = await step('Shift+Tab'); assert.ok(!s.inside && await plain(), at + ': 뒤로 나간 자리가 보인다 — ' + s.a); assert.ok((await step('Tab')).first, at + ': 되돌아오면 창의 처음');
      }
      else assert.ok(await open('Enter'), at + ': 다시 열린다');
    }
    // 돌아오기: Esc 로 닫으면 연 단추로(다시 그려졌으면 새 단추로).
    await press('Escape');
    const home = await p.waitForFunction(([b, q]) => !K.open(b) && K.now() === K.find(q) && K.now().getAttribute('aria-expanded') !== 'true', [box, by], { timeout: 3000 }).then(() => true, () => false);
    assert.ok(home, at + ': Esc 뒤 연 단추로 — ' + await p.evaluate(() => K.name(K.now())));
    const shut = await p.evaluate((q) => ({ wide: K.find(q).getAttribute('aria-expanded'), veil: [...document.querySelectorAll('body>:not(svg)[aria-hidden=true],#myhome>[aria-hidden=true]')].map(K.name) }), by);
    if (kind !== 'cover') assert.equal(shut.wide, 'false', at + ': 닫힘 상태');
    assert.deepEqual(shut.veil, [], at + ': 닫으면 뒤 화면이 다시 읽힌다');
  }
}
test('#3063 묶음 3 초점 표: 종·묻기·언어·친구·판·전체 지도·담기를 열기·돌기·나가기·돌아오기(회원·손님 × 390·768·1366 × ko·th, 5 는 390·1366)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const owner = await device(browser, server.origin, { width: 1366 }), key = await saveTree(owner, { skin: 'mind', name: '초점 트리' }), shareId = 'share' + 'F'.repeat(20);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId }); await owner.ctx.close();
  const seen = new Set();
  for (const who of ['회원', '손님']) for (const width of [390, 768, 1366]) {
    const dev = who === '회원' ? await device(browser, server.origin, { width }) : await page(browser, server.origin, { width });
    await dev.p.addInitScript(keyLib);
    for (const [base, lang] of [['v51', 'ko'], ['v51', 'th'], ...(width === 768 ? [] : [['v5', 'ko']])]) {
      await dev.go('/' + base + '/tree?t=' + encodeURIComponent(who === '회원' ? key : shareId) + '&lang=' + lang);
      await dev.p.waitForFunction((v) => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!K.find('#brandToggle') && (v === 'v5' || !!K.find('.core')), base, { timeout: 20000 });
      const rows = []; for (const r of WINDOWS) if (await dev.p.evaluate((s) => !!K.find(s), r[1])) rows.push(r);
      rows.forEach((r) => seen.add(who + ' ' + base + ' ' + r[0]));
      await walkWindows(dev.p, rows, [base, who, width, lang].join(' '), width);
    }
    assert.deepEqual(dev.errors, [], who + ' ' + width + ': 화면 오류 0');
    await dev.ctx.close();
  }
  // 표가 비어 지나가지 않게: 회원은 5.1 에서 언어(내 메뉴 안)를 뺀 여섯, 손님은 종 · 묻기를 뺀 다섯.
  assert.deepEqual([...seen].sort(), ['회원 v51 종', '회원 v51 묻기', '회원 v51 친구', '회원 v51 판', '회원 v51 전체 지도', '회원 v51 담기', '손님 v51 언어', '손님 v51 친구', '손님 v51 판', '손님 v51 전체 지도', '손님 v51 담기', '회원 v5 종', '회원 v5 언어', '회원 v5 친구', '회원 v5 판', '회원 v5 담기', '손님 v5 언어', '손님 v5 친구', '손님 v5 판', '손님 v5 담기'].sort());
});
test('#3063 묶음 3: 화살표·Home·End · 한글 조합 Esc·Enter · 겹친 창 하나씩 · 연 단추가 사라짐 · 답은 한 번만 읽힘 · 누를 때는 테두리·자판 없음 · 테두리 대비(두 테마 × 일곱 친구)', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, now = () => p.evaluate(() => K.name(K.now())), press = (k) => p.keyboard.press(k);
  const key = await saveTree(dev, { skin: 'mind', name: '초점 트리' });
  await p.addInitScript(keyLib);
  const go = async (q, path = '/v51/tree?t=' + encodeURIComponent(key)) => { await q.go(path); await q.p.waitForFunction((tree) => document.documentElement.classList.contains('up') && !!document.querySelector('#aiGo') && (!tree || !!TreePage.tree), path.includes('/tree?'), { timeout: 20000 }); };
  const ime = (type) => p.evaluate((k) => { K.now().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, isComposing: true })); }, type);
  const spot = (box) => p.evaluate((b) => K.list(document.querySelector(b)).indexOf(K.now()), box);
  await go(dev); await p.waitForFunction(() => !!K.find('.core'));

  // 화살표 · Home · End: 종 · 친구 · 지도의 보기 단추와 순간 카드
  for (const [by, box, n] of [['#homeTop #bell', '#bellPop', 4], ['#brandToggle', '#brandChoices', 8]]) {
    await p.evaluate(() => document.querySelector('#brandHint')?.remove()); await p.locator(by).focus(); await press('Enter');
    await press('Home'); assert.equal(await spot(box), 0, box + ' Home'); await press('ArrowRight'); assert.equal(await spot(box), 1, box + ' →'); await press('ArrowLeft'); assert.equal(await spot(box), 0, box + ' ←');
    await press('End'); assert.equal(await spot(box), n - 1, box + ' End');
    await ime('Escape'); assert.equal(await p.evaluate((b) => K.open(b), box), true, box + ': 조합 중 Esc 로 닫히지 않는다');
    await press('Escape'); assert.equal(await now(), by.split(' ').at(-1));
  }
  await p.evaluate(() => { const c = K.find('.core'); c.scrollIntoView({ block: 'center' }); c.focus(); }); await press('Enter'); await p.waitForFunction(() => K.open('#mapAll'));
  await p.evaluate(() => document.querySelector('.mapKinds button').focus()); await press('End'); assert.match(await now(), /차례로/); await press('ArrowRight'); assert.match(await now(), /둥글게/, '끝에서 처음으로');
  await p.evaluate(() => document.querySelector('#mapAll .dc').focus()); await press('ArrowRight'); assert.match(await now(), /둘째 순간/);
  assert.equal(await p.locator('#mapAll .dc[aria-current=true]').count(), 1, '지금 순간은 하나');
  // 지도에서 [보기 바꾸기]: 목록 안으로 들어가고, Esc 는 목록만 닫고, 다른 모양을 고르면 지도가 닫혀 [보기 바꾸기] 로.
  await p.locator('#mapAll .mapShape').focus(); await press('Enter'); assert.equal(await p.evaluate(() => document.querySelector('#shapeMenu').contains(K.now())), true, '모양 목록 안으로');
  await press('Escape'); assert.equal(await p.evaluate(() => K.now().classList.contains('mapShape') && K.open('#mapAll')), true, 'Esc 는 하나씩 — 목록만 닫힌다');
  await press('Enter'); await p.evaluate(() => [...document.querySelectorAll('#shapeMenu button')].find((b) => b.getAttribute('aria-pressed') !== 'true' && !b.classList.contains('talk')).focus()); await press('Enter');
  await p.waitForFunction(() => !K.open('#mapAll') && K.now() !== document.body && K.on(K.now()), null, { timeout: 4000 });

  // 담기: 조합 중 Esc · Enter, 북마크 창이 위에 겹치면 하나씩, 연 단추가 사라지면 가까운 자리
  await go(dev); await p.locator('#menu [data-do=add]').focus(); await press('Enter'); await p.waitForFunction(() => K.now().id === 'address');
  await p.evaluate(() => { K.now().value = 'https://youtu.be/dQw4w9WgXcQ'; }); await ime('Enter'); assert.equal(await p.evaluate(() => document.querySelector('#screen').classList.contains('blank')), true, '조합 중 Enter 로 영상을 부르지 않는다');
  await p.locator('#address').press('Home'); assert.equal(await now(), '#address', '글 쓰는 칸 안에서는 Home 을 막지 않는다');
  await ime('Escape'); assert.equal(await p.evaluate(() => K.open('#composer')), true, '조합 중 Esc 로 담기가 닫히지 않는다');
  await p.locator('#bringAdd').focus(); await press('Enter'); await p.locator('#bring[open]').waitFor(); await press('Escape'); await p.waitForFunction(() => !document.querySelector('#bring')?.open);
  assert.deepEqual(await p.evaluate(() => [K.open('#composer'), K.name(K.now())]), [true, '#bringAdd'], '북마크만 닫히고 담기로');
  await press('Escape'); await p.waitForFunction(() => !K.open('#composer') && K.now().dataset.do === 'add');
  await p.evaluate(() => { const b = document.createElement('button'); b.id = 'goneSoon'; b.textContent = '+'; b.onclick = () => Composer.open(); document.querySelector('#treeTop').append(b); b.focus(); }); await press('Enter'); await p.waitForFunction(() => K.open('#composer'));
  await p.evaluate(() => document.querySelector('#goneSoon').remove()); await press('Escape'); await p.waitForFunction(() => !K.open('#composer') && K.now() !== document.body && K.on(K.now()), null, { timeout: 3000 });

  // 묻기: 새 답은 한 번만 읽힌다. 읽는 자리(status · alert · live)에 들어간 글을 모두 적어 센다.
  Object.assign(server.assist, { enabled: true, mode: 'ok', chunks: ['하나 ', '둘 ', '끝'], gap: 60 });
  await p.evaluate(() => { globalThis.__said = []; new MutationObserver((ms) => ms.forEach((m) => { const e = m.target.nodeType === 1 ? m.target : m.target.parentElement, live = e?.closest('[role=status],[role=alert],[aria-live]:not([aria-live=off]),[role=log]'); if (live && live.getAttribute('aria-live') !== 'off' && live.textContent.trim()) __said.push(live.textContent.trim()); })).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await p.locator('#aiGo').focus(); await press('Enter'); await p.waitForFunction(() => K.now().id === 'askInput'); await p.keyboard.type('안녕'); await ime('Escape'); await ime('Enter');
  assert.deepEqual(await p.evaluate(() => [K.open('#askBox'), document.querySelector('#askInput').value]), [true, '안녕'], '조합 중에는 닫히지도 보내지지도 않는다');
  await press('Enter'); await p.waitForFunction(() => __said.some((x) => x.includes('끝')), null, { timeout: 8000 }); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => __said.filter((x) => x.includes('하나')).length), 1, '답은 한 번만 읽힌다 — ' + JSON.stringify(await p.evaluate(() => __said)));
  await press('Escape'); assert.equal(await now(), '#aiGo');
  // 전체 지도 위에 넓은 묻기를 열면 지도와 묻기만 오가고, 지도 뒤 화면으로 새지 않는다.
  await p.evaluate(() => { history.pushState({ inside: true, map: true }, '', location.href); Detail.show(true); }); await p.locator('#aiGo').click(); await p.waitForFunction(() => K.now().id === 'askInput');
  const steps = []; for (let i = 0; i < 30; i++) { await press('Tab'); steps.push(await p.evaluate(() => (K.now().closest('#askBox') ? '묻기' : K.now().closest('#mapAll') ? '지도' : K.name(K.now())))); }
  assert.deepEqual([...new Set(steps)].sort(), ['묻기', '지도'], '지도와 묻기만'); await press('Escape'); assert.deepEqual(await p.evaluate(() => [K.open('#askBox'), K.open('#mapAll')]), [false, true], 'Esc 는 하나씩'); await press('Escape'); await p.waitForFunction(() => !K.open('#mapAll'));

  // 마우스로 열면 초점은 안에 있어도 테두리는 없다. 자판으로 열면 있다.
  const ring = () => p.evaluate(() => K.now().matches(':focus-visible'));
  await p.locator('#homeTop #bell').click(); assert.deepEqual([await p.evaluate(() => document.querySelector('#bellPop').contains(K.now())), await ring()], [true, false], '마우스: 테두리 없음'); await p.locator('#homeTop #bell').click(); assert.equal(await p.evaluate(() => K.open('#bellPop')), false, '종을 다시 누르면 닫힌다');
  await press('Enter'); assert.equal(await ring(), true, '자판: 테두리 있음'); await press('Escape');

  // 테두리 대비: 갈 수 있는 모든 곳에 초점을 두고 테두리 색과 바탕을 견준다(3:1).
  const audit = () => p.evaluate(() => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const lum = (v) => v.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
    const ground = (e) => { const st = []; for (let q = e; q; q = q.parentNode || q.host) { if (q.nodeType !== 1) continue; const v = rgb(getComputedStyle(q).backgroundColor); if (v[3]) st.push(v); if (v[3] === 1) break; } return st.reverse().reduce((o, v) => o.map((x, i) => x * (1 - v[3]) + v[i] * v[3]), [255, 255, 255]); };
    const bad = [], all = K.list(document.body); document.documentElement.dataset.keys = '1';
    for (const e of all) { e.focus({ preventScroll: true }); if (K.now() !== e) continue; const o = e.id === 'askInput' ? e.closest('.akForm') : e, s = getComputedStyle(o); if (s.outlineStyle === 'auto') continue;
      if (s.outlineStyle === 'none' || parseFloat(s.outlineWidth) < 1.5) { bad.push('없음 ' + K.name(e)); continue; }
      const a = lum(rgb(s.outlineColor)), b = lum(ground(parseFloat(s.outlineOffset) < 0 ? o : o.parentNode.host || o.parentNode)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (k < 3) bad.push(k.toFixed(1) + ' ' + K.name(e)); }
    return { n: all.length, bad };
  });
  for (const theme of ['dark', 'light']) {
    await p.evaluate((v) => localStorage.setItem('lt72.theme', v), theme); await go(dev); await press('Tab'); await p.evaluate(() => openAsk());
    for (const friend of await p.evaluate(() => Brand.ids)) { await p.evaluate((id) => Brand.fix(id), friend); const r = await audit(); assert.ok(r.n > 40, '견준 곳 ' + r.n); assert.deepEqual(r.bad, [], theme + ' ' + friend + ': 초점 테두리'); }
  }
  assert.deepEqual(dev.errors, [], '화면 오류 0'); await dev.ctx.close();

  // 휴대폰에서 손가락으로 열면 글 쓰는 칸에 초점이 가지 않는다(자판이 올라오지 않는다).
  const phone = await device(browser, server.origin, { width: 390 }); await phone.p.addInitScript(keyLib); await go(phone, '/v51/');
  for (const [by, box] of [['#aiGo', '#askBox'], ['#menu [data-do=add]', '#composer']]) {
    await phone.p.evaluate(() => document.querySelector('#brandHint')?.remove()); await phone.p.locator(by).tap(); await phone.p.waitForFunction((b) => document.querySelector(b).contains(K.now()), box); await phone.p.waitForTimeout(100);
    assert.equal(await phone.p.evaluate(() => K.now().matches('input,textarea')), false, box + ': 자판이 올라오지 않는다'); await phone.p.keyboard.press('Escape'); await phone.p.waitForFunction((b) => !K.open(b), box);
  }
  assert.deepEqual(phone.errors, []); await phone.ctx.close();
});

test('#3063 묶음 3: 연 단추가 다시 그려져도 제자리로(먼저 닫은 창이 초점을 가져가지 않는다) · [다시 시도] · 제재 안내를 자판으로(5·5.1)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  let rule = null;
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' }, fail: (path, method) => (rule && rule(path, method)) || 0 });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, press = (k) => p.keyboard.press(k), now = () => p.evaluate(() => K.name(K.now()));
  const key = await saveTree(dev, { skin: 'mind', name: '초점 트리' });
  await p.addInitScript(keyLib);
  const go = async (path, ready) => { await dev.go(path); await p.waitForFunction(() => document.documentElement.classList.contains('up')); await p.waitForFunction(ready); await p.evaluate(() => document.querySelector('#brandHint')?.remove()); };
  const at = (s) => p.evaluate((q) => { const e = K.find(q); e.scrollIntoView({ block: 'center' }); e.focus({ preventScroll: true }); }, s);
  const lands = (s, why) => p.waitForFunction((q) => K.now() === K.find(q), s, { timeout: 6000 }).then(() => 1, async () => assert.fail(why + ' — ' + await now()));

  // 1) 묻기를 닫자마자 지도를 열고 닫는다. 느린 기기처럼 하트가 1.5초 동안 거듭 새로 그려져도 [AI] 를 거치지 않고 새 하트에 선다.
  await go('/v51/tree?t=' + encodeURIComponent(key), () => !!TreePage.tree && !!K.find('.core'));
  await at('#aiGo'); await press('Enter'); await p.waitForFunction(() => K.now().closest('#askBox')); await press('Escape');
  await at('.core'); await press('Enter'); await p.waitForFunction(() => K.open('#mapAll'));
  await p.evaluate(() => { globalThis.__went = []; addEventListener('focusin', (e) => __went.push(K.name(e.composedPath()[0])), true); });
  await press('Escape'); await p.waitForFunction(() => !K.open('#mapAll'));
  await p.evaluate(async () => { for (let i = 0; i < 15; i++) { const c = K.find('.core'); if (c) { const box = c.parentNode, next = c.nextSibling; c.remove(); await new Promise((r) => setTimeout(r, 40)); if (box.isConnected) box.insertBefore(c.cloneNode(true), next); } await new Promise((r) => setTimeout(r, 60)); } TreePage.repaint(); });
  await lands('.core', '거듭 다시 그려진 뒤 새 하트로');
  assert.deepEqual((await p.evaluate(() => __went)).filter((x) => !x.includes('core')), [], '그사이 다른 곳을 거치지 않는다');
  // 사용자가 다른 곳으로 옮겼으면 다시 그려져도 가져오지 않는다.
  await at('#bell'); await p.evaluate(() => TreePage.repaint()); await p.waitForTimeout(300); assert.equal(await now(), '#bell', '옮긴 초점은 그대로');

  // 2) 종 안의 [다시 시도]: Tab 으로 닿고, 또 실패하면 새 [다시 시도] 로, 되면 창 안에 남고, Esc 는 종으로.
  const retry = (box) => p.evaluate((b) => { const x = document.querySelector(b); return [...x.querySelectorAll('button')].some((e) => e.textContent === '다시 시도' && K.on(e)); }, box);
  const onRetry = () => p.waitForFunction(() => K.now().textContent === '다시 시도', null, { timeout: 6000 }).then(() => 1, async () => assert.fail('[다시 시도] 로 — ' + await now()));
  const reach = async (k = 'Tab') => { const went = []; for (let i = 0; i < 60; i++) { went.push(await now()); if (await p.evaluate(() => K.now().textContent === '다시 시도')) return; await press(k); } assert.fail('[다시 시도] 에 Tab 으로 닿는다 — ' + went); };
  for (const base of ['/v51', '/v5']) {
    rule = (path) => (path === '/api/community/my-news' ? 500 : 0);
    await go(base + '/', () => !!K.find('#bell')); await at('#bell'); await press('Enter');
    await p.waitForFunction(() => document.querySelector('#bellPop').textContent.includes('다시 시도')); await reach(base === '/v5' ? 'Shift+Tab' : 'Tab');      // 5 의 종은 탭이 없어 [바로] 에서 시작한다
    await p.evaluate(() => { K.now().dataset.old = '1'; }); await press('Enter'); await p.waitForFunction(() => { const b = [...document.querySelectorAll('#bellPop button')].find((e) => e.textContent === '다시 시도'); return b && !b.dataset.old; }); await onRetry();
    rule = null; await press('Enter'); await p.waitForFunction(() => !document.querySelector('#bellPop').textContent.includes('다시 시도') && document.querySelector('#bellPop').contains(K.now()));
    await press('Escape'); assert.deepEqual([await now(), await p.evaluate(() => K.open('#bellPop'))], ['#bell', false], base + ': Esc 는 종으로');
  }
  // 화면 목록의 [다시 시도]
  rule = (path) => (path === '/api/public/moments' ? 500 : 0);
  await go('/v51/trees', () => !!document.querySelector('#trBody .lvTrouble button')); await reach();
  await p.evaluate(() => { K.now().dataset.old = '1'; }); await press('Enter'); await p.waitForFunction(() => { const b = document.querySelector('#trBody .lvTrouble button'); return b && !b.dataset.old; }); await onRetry(); assert.equal(await retry('#trBody'), true);
  rule = null; await press('Enter'); await p.waitForFunction(() => !document.querySelector('#trBody .lvTrouble') && K.now() !== document.body && K.on(K.now()), null, { timeout: 6000 });

  // 3) 제재 안내: 다른 창 위에 뜨면 하나씩 닫히고 누르던 자리로 돌아온다. 5.1 은 내 권리 창, 5 는 알림 창.
  await server.communityRepo.applySanction({ productId: 'lovetree', subjectId: 'subject-a', kind: 'restrict_write', reason: '초점 시험', endsAt: '2099-01-02T03:04:00.000Z', actorSubjectId: 'admin', at: new Date().toISOString() });
  for (const [base, box] of [['/v51', '#rightsDialog'], ['/v5', '#sanctionNotice']]) {
    rule = (path, method) => (method === 'PUT' && /\/(reaction|visibility)$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0);
    await go(base + '/tree?t=' + encodeURIComponent(key), () => !!TreePage.tree && !!K.find('#treeOpen')); if (base === '/v51') { await p.waitForFunction((b) => document.querySelector(b).open, box); await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); }      // 5.1 은 들어오면 저절로 한 번 알린다
    const refuse = () => p.evaluate(() => { void account.like('share' + 'Q'.repeat(20), 'm-1', true).catch(() => 0); }), shown = () => p.waitForFunction((b) => document.querySelector(b)?.open && document.querySelector(b).contains(K.now()), box, { timeout: 8000 }).catch(async () => assert.fail(base + ' 안내가 뜬다 — ' + await p.evaluate(() => [K.name(K.now()), [...document.querySelectorAll('dialog[open]')].map((d) => d.id + d.innerText.slice(0, 40)), document.querySelector('#toast')?.textContent, document.querySelector('#treeOpen')?.textContent].join(' | ')) + JSON.stringify(server.calls.slice(-5))));
    const inside = async () => { const n = await p.evaluate((b) => { const all = K.list(document.querySelector(b)); globalThis.__left = new Set(all); __left.delete(K.now()); return all.length; }, box); for (let i = 0; i <= n + 2; i++) { await press('Tab'); await p.evaluate(() => __left.delete(K.now())); } assert.deepEqual(await p.evaluate(() => [...__left].map(K.name)), [], base + ': 안내의 모든 단추에 닿는다'); };
    // 누른 단추로
    await at('#treeOpen'); await press('Enter'); await shown(); await inside(); await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); await lands('#treeOpen', base + ': 안내를 닫으면 누른 단추로');
    // 담기 위에
    await at('#menu [data-do=add]'); await press('Enter'); await p.waitForFunction(() => K.open('#composer'), null, { timeout: 5000 }).catch(async () => assert.fail(base + ' 담기 ' + await now())); await at(base === '/v5' ? '#close' : '#bringAdd'); await refuse(); await shown();
    await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); assert.equal(await p.evaluate(() => K.open('#composer')), true, base + ': 담기는 그대로'); await lands(base === '/v5' ? '#close' : '#bringAdd', base + ': 담기 안의 그 자리로');
    await press('Escape'); await p.waitForFunction(() => !K.open('#composer')); await lands('#menu [data-do=add]', base + ': 담기를 닫으면 [담기] 로');
    // 종 위에
    await at('#bell'); await press('Enter'); await p.waitForFunction(() => K.open('#bellPop') && document.querySelector('#bellPop').contains(K.now())); await refuse(); await shown();
    await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); await p.waitForFunction(() => K.open('#bellPop') && document.querySelector('#bellPop').contains(K.now()), null, { timeout: 4000 }); await press('Escape'); await lands('#bell', base + ': 종으로');
  }
  assert.deepEqual(dev.errors.filter((x) => !/40[34]|500|Failed to load/.test(x)), [], '화면 오류 0'); await dev.ctx.close();
});
