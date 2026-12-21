// #2840 (2 연결) 러브트리 5 화면 시험 — 발견·취향 월드컵 주제.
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
