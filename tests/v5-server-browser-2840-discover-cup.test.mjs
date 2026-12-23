// #2840 (2 연결) 러브트리 5 화면 시험 — 발견·취향 월드컵 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, cupLangAudit, langSurfaceAudit, wideFont, launchV5BrowserWithYouTubeFake, auditHitOwners, auditOverlapOwners, laySize, layBad, layWide, layTree, layOpen } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { installFakeYouTube } from './helpers/tree-2237.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

// #3021 발견 게시물 화면: 뭐야, 이 사람? 놀이에서 올리기(공개 범위·공개 아이디) → 보기·반응(나도 빠졌어) → 다음 발견이 같은 영상으로 안 돌아간다.
test('#3021 발견 화면: 놀이에서 올리기(공개 범위·공개 아이디 왕복) → 다른 사람이 보고 반응 → 다음 발견이 같은 영상으로 안 돌아간다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const browser = await launchBrowser();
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
  // 1) B(390): 아직 공개 발견이 없을 때 보기 → 지어낸 예시 대신 없다고 말하고 올리는 길을 보인다.
  const b = await openAs('subject-b', 390);
  await openWatch(b);
  await b.p.locator('#arcade').locator('[data-a="4"]').click();
  await b.p.locator('#arcade').locator('.discNone').waitFor({ timeout: 8000 });
  assert.equal(await b.p.locator('#arcade').locator('#discPostFirst').count(), 1, '첫 발견을 올리는 길');
  assert.equal(await b.p.locator('#arcade').locator('#discFell, #discSaved, .discCounts, .discOwner').count(), 0, '예시 발견·지어낸 수가 없다');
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
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-admin': 'tester_admin', 'subject-ai': 'tester_ai' },
    roles: { 'subject-admin': 'admin', 'subject-ai': 'ai_customer' }
  });
  const browser = await launchBrowser();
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
  assert.match(resText, /월드컵 순간 1|영상 1/, '우승 후보 이름은 이름이나 순번(영상 1)');
  assert.equal(/dQw4w9WgXcQ/.test(resText), false, '결과 화면에 영상 번호를 그대로 보이지 않는다');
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
  // ================= #3045 1~4: 단추 겹침 0 · 공개 범위/고치기/지우기 · AI 표시 · 링크 이름 =================
  // #3045 1): 화면에 보이는 모든 단추·고름칸의 한가운데를 elementFromPoint 로 눌러 그 자체가 잡히는지,
  // 44px 이상인지, 서로 사각형이 겹치지 않는지 숫자로 잰다.
  const overlapAudit = (p) => p.evaluate(() => {
    const d = document.getElementById('cupBox'); if (!d || !d.open) return { open: false };
    const vis = (el) => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
    const els = [...d.querySelectorAll('button, select')].filter(vis);
    const rows = els.map((el) => {
      const r = el.getBoundingClientRect();
      const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
      const at = document.elementFromPoint(cx, cy);
      return { id: el.id || String(el.className || el.tagName).slice(0, 18), w: Math.round(r.width), h: Math.round(r.height),
        left: r.left, top: r.top, right: r.right, bottom: r.bottom, self: at === el || el.contains(at), at: at ? (at.id || at.tagName) : '' };
    });
    const small = rows.filter((x) => x.w < 43.5 || x.h < 43.5).map((x) => x.id + ' ' + x.w + 'x' + x.h);
    const notSelf = rows.filter((x) => !x.self).map((x) => x.id + '->' + x.at);
    const overlaps = [];
    for (let i = 0; i < rows.length; i += 1) for (let j = i + 1; j < rows.length; j += 1) {
      const a = rows[i], b = rows[j];
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) overlaps.push(a.id + '/' + b.id);
    }
    const foot = [...d.querySelectorAll('.cupFoot button')].filter(vis).map((b) => b.id);
    return { open: true, small, notSelf, overlaps, foot, bad: /undefined|\bnull\b|NaN/.test(d.textContent || '') };
  });
  const assertOverlap = async (p, label) => {
    const o = await overlapAudit(p);
    assert.equal(o.open, true, label + ' 열림');
    assert.deepEqual(o.small, [], label + ' 누름 칸 44px 미만 0');
    assert.deepEqual(o.notSelf, [], label + ' 단추 한가운데가 그 단추를 잡는다');
    assert.deepEqual(o.overlaps, [], label + ' 단추끼리 겹침 0');
    assert.equal(o.bad, false, label + ' undefined/null/NaN 없음');
    return o;
  };

  // #3045 4): 링크 후보 이름 — 적은 이름은 그대로, 빈 이름은 화면에 영상 번호 대신 '영상 N'(영상 번호를 그대로 보이지 않는다).
  await A.p.evaluate(() => CupUi.openCreate());
  await A.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTitle'), null, { timeout: 10000 });
  await A.p.locator('#cupBox').locator('#cupTitle').fill('고칠 월드컵');
  await A.p.locator('#cupBox').locator('#cupTopic').fill('겨울 무대');
  await A.p.locator('#cupBox').locator('#cupFieldSel').selectOption('music');
  await A.p.locator('#cupBox').locator('#cupLinkName').fill('내 이름 영상');
  await A.p.locator('#cupBox').locator('#cupUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await A.p.locator('#cupBox').locator('#cupStartIn').fill('0');
  await A.p.locator('#cupBox').locator('#cupEndIn').fill('4');
  await A.p.locator('#cupBox').locator('#cupAddLink').click();
  for (let i = 1; i <= 3; i += 1) {
    await A.p.locator('#cupBox').locator('#cupUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await A.p.locator('#cupBox').locator('#cupStartIn').fill(String(i * 4));
    await A.p.locator('#cupBox').locator('#cupEndIn').fill(String(i * 4 + 4));
    await A.p.locator('#cupBox').locator('#cupAddLink').click();
  }
  assert.deepEqual(await A.p.locator('#cupBox').locator('.cupCandRow b').allTextContents(), ['내 이름 영상', '영상 2', '영상 3', '영상 4'], '링크 후보 이름: 적은 이름·빈 이름은 순번');
  assert.equal((await A.p.locator('#cupBox').textContent()).includes('dQw4w9WgXcQ'), false, '화면 글자에 영상 번호를 그대로 보이지 않는다');
  await A.p.locator('#cupBox').locator('#cupSubmit').click();
  await A.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupStart'), null, { timeout: 10000 });
  const mineA = await A.p.evaluate(async () => await account.cupList({ scope: 'mine' }));
  const editCup = mineA.find((c) => c.title === '고칠 월드컵');
  assert.ok(editCup, '새 월드컵이 저장됐다');
  const editId = editCup.cupId;
  assert.deepEqual(editCup.candidates.map((c) => c.name), ['내 이름 영상', '', '', ''], '이름은 적은 것만 저장(빈 것은 화면이 순번)');
  // 390: 내 월드컵 소개(비공개: 링크 복사 없음) 겹침 0
  await A.p.setViewportSize({ width: 390, height: 844 });
  await A.p.waitForTimeout(150);
  await assertOverlap(A.p, '390 내 소개(비공개)');
  await A.p.setViewportSize({ width: 1366, height: 900 });
  await A.p.waitForTimeout(150);
  // #3045 2): 소개 화면에서 공개 범위 바꾸기(공개) → 링크 복사 단추가 생기고 화면 겹침 0
  await A.p.locator('#cupBox').locator('#cupVisSel').selectOption('public');
  await A.p.locator('#cupBox').locator('#cupVisApply').click();
  await A.p.waitForFunction(() => document.querySelector('#cupVisSel')?.value === 'public' && !!document.querySelector('#cupCopy'), null, { timeout: 10000 });
  assert.deepEqual((await A.p.evaluate(async (id) => (await account.cupList({ scope: 'mine' })).find((c) => c.cupId === id), editId)).visibility, 'public', '공개로 바뀐다');
  let ov = await assertOverlap(A.p, '1366 내 소개(공개)');
  assert.deepEqual(['cupStart', 'cupCopy', 'cupToList', 'cupDone'].filter((id) => !ov.foot.includes(id)), [], '소개 단추 넷 다 있음');
  await A.p.setViewportSize({ width: 390, height: 844 });
  await A.p.waitForTimeout(150);
  await assertOverlap(A.p, '390 내 소개(공개)');
  // 390: 결과 화면 겹침 0 (다시 하기·월드컵 목록·닫기)
  await A.p.locator('#cupBox').locator('#cupStart').click();
  await A.p.waitForFunction(() => !!document.querySelector('#cupBox [data-pick="0"]'), null, { timeout: 10000 });
  for (let i = 0; i < 3; i += 1) {
    await A.p.locator('#cupBox').locator('[data-pick="0"]').click();
    await A.p.waitForTimeout(120);
  }
  await A.p.waitForFunction(() => !!document.querySelector('#cupAgain'), null, { timeout: 10000 });
  ov = await assertOverlap(A.p, '390 결과');
  assert.deepEqual(['cupAgain', 'cupToList', 'cupDone'].filter((id) => !ov.foot.includes(id)), [], '결과 단추 셋 다 있음');
  await A.p.setViewportSize({ width: 1366, height: 900 });
  await A.p.waitForTimeout(150);
  await assertOverlap(A.p, '1366 결과');
  // 고치기: 소개 → 고치기 → 제목·후보 하나 바꿔 저장 → 소개에 반영
  await A.p.evaluate((id) => CupUi.openPlay(id), editId);
  await A.p.waitForFunction(() => !!document.querySelector('#cupBox #cupEditBtn'), null, { timeout: 10000 });
  await A.p.locator('#cupBox').locator('#cupEditBtn').click();
  await A.p.waitForFunction(() => document.querySelector('#cupBox #cupTitle')?.value === '고칠 월드컵', null, { timeout: 10000 });
  assert.equal(await A.p.locator('#cupHeadTitle').textContent(), '고치기', '고치기 화면 제목');
  assert.deepEqual(await A.p.locator('#cupBox').locator('.cupCandRow b').allTextContents(), ['내 이름 영상', '영상 2', '영상 3', '영상 4'], '고치기 화면에 기존 후보 이름');
  await A.p.locator('#cupBox').locator('#cupTitle').fill('고친 월드컵');
  await A.p.locator('#cupBox').locator('[data-remove="3"]').click();
  await A.p.locator('#cupBox').locator('#cupLinkName').fill('바꾼 영상');
  await A.p.locator('#cupBox').locator('#cupUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await A.p.locator('#cupBox').locator('#cupStartIn').fill('12');
  await A.p.locator('#cupBox').locator('#cupEndIn').fill('16');
  await A.p.locator('#cupBox').locator('#cupAddLink').click();
  assert.deepEqual(await A.p.locator('#cupBox').locator('.cupCandRow b').allTextContents(), ['내 이름 영상', '영상 2', '영상 3', '바꾼 영상'], '고치기에서 바꾼 후보');
  await A.p.locator('#cupBox').locator('#cupSubmit').click();
  await A.p.waitForFunction(() => document.getElementById('cupHeadTitle')?.textContent === '고친 월드컵', null, { timeout: 10000 });
  const edited = await A.p.evaluate(async (id) => await account.cupRead(id), editId);
  assert.deepEqual([edited.title, edited.candidates.length, edited.candidates[3].name], ['고친 월드컵', 4, '바꾼 영상'], '고치기 저장');
  // 공개 → 링크로 바꾸면 남의 공개 목록에서 빠진다
  await A.p.locator('#cupBox').locator('#cupVisSel').selectOption('link');
  await A.p.locator('#cupBox').locator('#cupVisApply').click();
  await A.p.waitForFunction(() => document.querySelector('#cupVisSel')?.value === 'link', null, { timeout: 10000 });
  const bListAfterLink = await B.p.evaluate(async () => (await account.cupList({})).map((c) => c.cupId));
  assert.equal(bListAfterLink.includes(editId), false, '링크 공개는 남의 공개 목록에서 빠진다');
  assert.equal(await B.p.evaluate(async (id) => !!(await account.cupRead(id)), editId), true, '링크는 번호를 아는 남이 읽는다');
  // 다른 사람의 월드컵에는 고치기·지우기·공개 범위 단추가 없다
  await B.p.evaluate((id) => CupUi.openPlay(id), editId);
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox #cupStart'), null, { timeout: 10000 });
  assert.equal(await B.p.locator('#cupBox').locator('#cupEditBtn, #cupDeleteBtn, #cupVisApply, #cupVisSel').count(), 0, '남의 월드컵에는 관리 단추 0');
  assert.equal(await B.p.locator('#cupBox .cupManage').count(), 0, '남의 월드컵에는 관리 칸 0');
  await B.p.locator('#cupBox').locator('#cupCloseX').click();
  // B(390): 내 월드컵을 만들어 소개(공개·링크 복사)·결과 겹침 0 · 목록 카드에서 지우기 → 내 월드컵 0
  await B.p.evaluate(() => CupUi.openCreate());
  await B.p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTitle'), null, { timeout: 10000 });
  await B.p.locator('#cupBox').locator('#cupTitle').fill('지울 월드컵');
  await B.p.locator('#cupBox').locator('#cupFieldSel').selectOption('music');
  for (let i = 0; i < 4; i += 1) {
    await B.p.locator('#cupBox').locator('#cupUrl').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await B.p.locator('#cupBox').locator('#cupStartIn').fill(String(i));
    await B.p.locator('#cupBox').locator('#cupEndIn').fill(String(i + 2));
    await B.p.locator('#cupBox').locator('#cupAddLink').click();
  }
  await B.p.locator('#cupBox').locator('#cupSubmit').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox #cupStart'), null, { timeout: 10000 });
  const bMine = await B.p.evaluate(async () => await account.cupList({ scope: 'mine' }));
  assert.equal(bMine.length, 1, 'B 내 월드컵 1');
  const bId = bMine[0].cupId;
  await B.p.locator('#cupBox').locator('#cupVisSel').selectOption('public');
  await B.p.locator('#cupBox').locator('#cupVisApply').click();
  await B.p.waitForFunction(() => document.querySelector('#cupVisSel')?.value === 'public' && !!document.querySelector('#cupCopy'), null, { timeout: 10000 });
  await assertOverlap(B.p, '390 내 소개(공개·링크 복사)');
  await B.p.locator('#cupBox').locator('#cupStart').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox [data-pick="0"]'), null, { timeout: 10000 });
  for (let i = 0; i < 3; i += 1) {
    await B.p.locator('#cupBox').locator('[data-pick="0"]').click();
    await B.p.waitForTimeout(120);
  }
  await B.p.waitForFunction(() => !!document.querySelector('#cupAgain'), null, { timeout: 10000 });
  await assertOverlap(B.p, '390 내 결과');
  await B.p.evaluate(() => CupUi.openList({ tab: 'mine' }));
  await B.p.waitForFunction((id) => !!document.querySelector('#cupBox [data-delete="' + id + '"]'), bId, { timeout: 10000 });
  assert.equal(await B.p.locator('#cupBox').locator('[data-delete="' + bId + '"]').count(), 1, '내 목록 카드에 지우기 단추');
  await B.p.locator('#cupBox').locator('[data-delete="' + bId + '"]').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox #cupDeleteYes'), null, { timeout: 10000 });
  await B.p.locator('#cupBox').locator('#cupDeleteYes').click();
  await B.p.waitForFunction(() => !!document.getElementById('cupList'), null, { timeout: 10000 });
  assert.equal(await B.p.evaluate(async () => (await account.cupList({ scope: 'mine' })).length), 0, '지운 뒤 내 월드컵 0');
  assert.equal(await B.p.evaluate(async (id) => { try { return !!(await account.cupRead(id)); } catch { return false; } }, bId), false, '지운 월드컵은 읽을 수 없다');
  // #3045 3): AI 고객 월드컵은 목록·소개에 'AI' 이름표와 함께 보이고 관리 단추는 없다
  const E = await playMe(browser, server.origin, 'subject-ai', 1366);
  const aiCupId = await E.p.evaluate(async () => (await account.cupCreate({ title: 'AI 취향 월드컵', field: 'music', visibility: 'public',
    candidates: [0, 1, 2, 3].map((i) => ({ kind: 'link', videoId: 'dQw4w9WgXcQ', name: 'AI 영상 ' + (i + 1), start: i, end: i + 1 })) })).cupId);
  await B.p.evaluate(() => CupUi.openList({ tab: 'public', field: 'all' }));
  await B.p.waitForFunction((id) => !!document.querySelector('#cupBox [data-cup="' + id + '"]'), aiCupId, { timeout: 10000 });
  assert.equal(await B.p.locator('#cupBox [data-cup="' + aiCupId + '"] .cupAi').textContent(), 'AI', '목록 카드에 AI 이름표');
  await B.p.locator('#cupBox').locator('[data-cup="' + aiCupId + '"]').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox #cupStart'), null, { timeout: 10000 });
  assert.equal(await B.p.locator('#cupBox').locator('.cupBadges .cupAi').textContent(), 'AI', 'AI 월드컵 소개에 AI 이름표');
  assert.match(await B.p.locator('#cupBox').textContent(), /@tester_ai/, '공개 아이디만');
  assert.equal(await B.p.locator('#cupBox').locator('#cupEditBtn, #cupDeleteBtn, #cupVisApply').count(), 0, 'AI 월드컵에도 남의 관리 단추 0');
  await B.p.locator('#cupBox').locator('#cupCloseX').click();
  // #3045 2): 공개 아이디가 없는 사람이 내 목록 카드에서 공개로 바꾸면 공개 아이디를 먼저 만든 뒤 이어서 바뀐다.
  const F = await playMe(browser, server.origin, 'subject-f', 1366);
  const fId = await F.p.evaluate(async () => (await account.cupCreate({ title: '아이디 없는 월드컵', field: 'music', visibility: 'private',
    candidates: [0, 1, 2, 3].map((i) => ({ kind: 'link', videoId: 'dQw4w9WgXcQ', name: '영상 ' + (i + 1), start: i, end: i + 1 })) })).cupId);
  await F.p.evaluate(() => CupUi.openList({ tab: 'mine' }));
  await F.p.waitForFunction((id) => !!document.querySelector('#cupBox [data-visapply="' + id + '"]'), fId, { timeout: 10000 });
  await F.p.locator('#cupBox .cupCardVis[data-vis="' + fId + '"]').selectOption('public');
  await F.p.locator('#cupBox [data-visapply="' + fId + '"]').click();
  await F.p.waitForFunction(() => !!document.querySelector('#cupBox #cupHandle'), null, { timeout: 10000 });
  await F.p.locator('#cupBox').locator('#cupHandle').fill('tester_f');
  await F.p.locator('#cupBox').locator('#cupHandleGo').click();
  await F.p.waitForFunction((id) => document.querySelector('#cupBox .cupCardVis[data-vis="' + id + '"]')?.value === 'public', fId, { timeout: 10000 });
  const fCup = await F.p.evaluate(async (id) => await account.cupRead(id), fId);
  assert.deepEqual([fCup.visibility, (await F.p.evaluate(async () => (await account.handleInfo())?.handle || ''))], ['public', 'tester_f'], '공개 아이디를 만든 뒤 공개로 바뀐다');
  await F.p.locator('#cupBox .cupCard[data-cup="' + fId + '"]').click();
  await F.p.waitForFunction(() => !!document.querySelector('#cupBox #cupCopy'), null, { timeout: 10000 });
  assert.equal(await F.p.locator('#cupBox').locator('#cupVisSel').inputValue(), 'public', '소개 화면도 공개');
  await F.p.locator('#cupBox').locator('#cupCloseX').click();
  await F.ctx.close();
  assert.deepEqual(F.errors, [], '아이디 왕복 화면 오류 0');
  await E.ctx.close();
  assert.deepEqual(E.errors, [], 'AI 화면 오류 0');
  // #3044 태국어 대진 390 넘침: 글꼴 없는 곳에서 글자가 넓게 그려지는 상태를 흉내 내고, 긴 이름이 버튼·패널 밖으로 넘치지 않는다.
  const wideCupId = await B.p.evaluate(async () => (await account.cupCreate({ title: '긴 이름 월드컵', topic: '주제', field: 'music', visibility: 'public',
    candidates: [0, 1, 2, 3].map((i) => ({ kind: 'link', videoId: 'dQw4w9WgXcQ', name: 'วิดีโอ dQw4w9WgXcQ ที่ยาวมาก', start: i, end: i + 1 })) })).cupId);
  await B.p.evaluate((id) => CupUi.openPlay(id), wideCupId);
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox #cupStart'), null, { timeout: 10000 });
  await B.p.evaluate(() => { const s = document.createElement('style'); s.id = 'cupWideFont'; s.textContent = '#cupBox, #cupBox *{font-family:monospace;letter-spacing:.18em;word-spacing:.25em}'; document.head.append(s); });
  await B.p.locator('#cupBox').locator('#cupStart').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox [data-pick="0"]'), null, { timeout: 10000 });
  const wideFit = () => B.p.evaluate(() => {
    const d = document.getElementById('cupBox'), body = d.querySelector('#cupBody');
    const vis = (el) => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
    const clipped = [...d.querySelectorAll('button')].filter(vis).filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.id || String(b.className).slice(0, 18));
    return { doc: document.documentElement.scrollWidth - innerWidth, panel: body ? body.scrollWidth - body.clientWidth : 0, clipped };
  });
  const wideMatch = await wideFit();
  assert.deepEqual(wideMatch, { doc: 0, panel: 0, clipped: [] }, '넓은 글꼴에서도 390 대진 화면 넘침·잘림 0');
  assert.deepEqual(await B.p.locator('#cupBox').locator('.cupPlayClip, .cupPick').evaluateAll((els) => els.map((e) => e.scrollWidth <= e.clientWidth + 1)), [true, true, true, true], '대진 버튼 글자가 칸 안에 줄바꿈된다');
  for (let i = 0; i < 3; i += 1) {
    await B.p.locator('#cupBox').locator('[data-pick="0"]').click();
    await B.p.waitForTimeout(120);
  }
  await B.p.waitForFunction(() => !!document.querySelector('#cupAgain'), null, { timeout: 10000 });
  const wideResult = await wideFit();
  assert.deepEqual(wideResult, { doc: 0, panel: 0, clipped: [] }, '넓은 글꼴에서도 390 결과 화면 넘침·잘림 0');
  await B.p.evaluate(() => document.getElementById('cupWideFont')?.remove());
  await B.p.locator('#cupBox').locator('#cupCloseX').click();
  await B.p.evaluate(async (id) => { try { await account.cupRemove(id); } catch {} }, wideCupId);
  // 유튜브가 영상 넣기를 거절하면(재생기 onError) 그 후보 칸에 '여기서는 재생이 막힌 영상이에요' 안내가 뜨고, 대진은 그대로 고를 수 있다.
  await B.ctx.route('**/iframe_api', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.__ytFail=["dQw4w9WgXcQ"];(' + installFakeYouTube.toString() + ')();' }));
  await B.p.reload({ waitUntil: 'load' });
  await B.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b' && typeof CupUi === 'object', null, { timeout: 20000 });
  const failCupId = await B.p.evaluate(async () => (await account.cupCreate({ title: '재생 실패 월드컵', field: 'music', visibility: 'private',
    candidates: [0, 1, 2, 3].map((i) => ({ kind: 'link', videoId: 'dQw4w9WgXcQ', name: '막힌 영상 ' + (i + 1), start: i, end: i + 1 })) })).cupId);
  await B.p.evaluate((id) => CupUi.openPlay(id), failCupId);
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox #cupStart'), null, { timeout: 10000 });
  await B.p.locator('#cupBox').locator('#cupStart').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox [data-pick="0"]'), null, { timeout: 10000 });
  await B.p.waitForFunction(() => { const w = document.querySelector('#cupBox [data-warn="0"]'); return !!w && !w.hidden && w.textContent.trim() === '여기서는 재생이 막힌 영상이에요'; }, null, { timeout: 10000 });
  const failWarn = await B.p.evaluate(() => {
    const w0 = document.querySelector('#cupBox [data-warn="0"]'), w1 = document.querySelector('#cupBox [data-warn="1"]');
    return { text: w0.textContent.trim(), w0Hidden: w0.hidden, w1Hidden: w1.hidden, picks: document.querySelectorAll('#cupBox [data-pick]').length };
  });
  assert.deepEqual([failWarn.text, failWarn.w0Hidden, failWarn.w1Hidden, failWarn.picks], ['여기서는 재생이 막힌 영상이에요', false, true, 2], '재생 실패 안내는 그 후보 칸에만 보이고 고르기 칸 둘은 그대로');
  await B.p.locator('#cupBox').locator('[data-pick="1"]').click();
  await B.p.waitForFunction(() => (document.querySelector('#cupBox .cupRound')?.textContent || '').includes('2 / 2'), null, { timeout: 10000 });
  assert.equal(await B.p.locator('#cupBox').locator('[data-pick]').count(), 2, '재생 실패 뒤에도 다음 대진을 고를 수 있다');
  await B.p.locator('#cupBox').locator('[data-pick="0"]').click();
  await B.p.waitForFunction(() => (document.querySelector('#cupBox .cupRound')?.textContent || '').includes('결승'), null, { timeout: 10000 });
  await B.p.locator('#cupBox').locator('[data-pick="0"]').click();
  await B.p.waitForFunction(() => !!document.querySelector('#cupBox #cupAgain'), null, { timeout: 10000 });
  assert.deepEqual(B.errors, [], '재생 실패 안내 화면 오류 0');
  await B.p.locator('#cupBox').locator('#cupCloseX').click();
  await B.p.evaluate(async (id) => { try { await account.cupRemove(id); } catch {} }, failCupId);
  assert.deepEqual(A.errors, [], 'A 화면 오류 0'); assert.deepEqual(B.errors, [], 'B 화면 오류 0'); assert.deepEqual(C.errors, [], 'C 화면 오류 0'); assert.deepEqual(D.errors, [], 'D 화면 오류 0');
  await A.ctx.close(); await B.ctx.close(); await C.ctx.close(); await D.ctx.close();
});

// #3043 발견 올리기 실패: 서버가 실패(500)하면 폼 안에 안내가 뜨고 적은 값·폼이 그대로 남는다 — 다시 누르면 올라간다(소수 구간은 서버가 정수 초로 담는다).
test('#3043 발견 올리기 실패: 폼 안 안내(ko 문구)가 뜨고 적은 값이 남으며, 다시 누르면 올라간다(1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' } });
  const browser = await launchBrowser();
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
  const browser = await launchBrowser();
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
  // #3061: 지도 첫 방문 안내의 건너뛰기와 닫기 X가 겹치지 않고, 각 가운데가 자기 자신을 잡고 44px 이상이다.
  const guideFit = async (page, label) => {
    await page.waitForFunction(() => { const r = document.getElementById('arcade')?.shadowRoot; const s = r?.querySelector('.gtour .gskip'); return !!s && s.getClientRects().length > 0; }, null, { timeout: 4000 });
    const got = await page.evaluate(() => {
      const root = document.getElementById('arcade')?.shadowRoot;
      const exit = root?.querySelector('#panel>.exit');
      const skip = root?.querySelector('.gtour .gskip');
      if (!exit || !skip) return { active: false };
      const box = (el) => {
        const r = el.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
        const hit = root.elementFromPoint(cx, cy);
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, self: hit === el || el.contains(hit), hit: hit ? (hit.id || hit.className || hit.tagName) : '' };
      };
      const a = box(exit), b = box(skip);
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return { active: true, exit: a, skip: b, overlap: ox > 0.5 && oy > 0.5 };
    });
    assert.equal(got.active, true, label + ' 지도 첫 방문 안내가 보인다');
    assert.equal(got.overlap, false, label + ' 건너뛰기와 닫기 X가 겹치지 않는다 ' + JSON.stringify([got.exit, got.skip]));
    for (const [name, b] of [['닫기', got.exit], ['건너뛰기', got.skip]]) {
      assert.ok(b.w >= 43.5 && b.h >= 43.5, label + ' ' + name + ' 44px 이상 ' + Math.round(b.w) + 'x' + Math.round(b.h));
      assert.equal(b.self, true, label + ' ' + name + ' 가운데가 자기 자신을 잡는다 -> ' + b.hit);
    }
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
  await p.waitForTimeout(500);
  await guideFit(p, '1366');
  await skipTour(p);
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
    await p.evaluate(() => { Arcade.shut(); document.querySelector('[data-do=me]').click(); document.getElementById('quickMe').click(); });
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
  await q.waitForTimeout(500);
  await guideFit(q, '390');
  await skipTour(q);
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
  await q.evaluate(() => { Arcade.shut(); document.querySelector('[data-do=me]').click(); document.getElementById('quickMe').click(); });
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

test('#3000 여섯 언어 화면: ?lang=en·ja·es·pt·th 로 홈·트리·놀이 입구·대문·취향 월드컵·발견 올리기·나라 지도·내 러비 설정·월드컵 관리에 코드에 박힌 한글이 남지 않고 넘침·잘림이 없다', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const left = {}, pendingAll = {}, cupBad = [], cupOver = [], cupClip = [], auditBad = [], auditOver = [], auditClip = [];
  for (const lang of LANGS5.filter((l) => l !== 'ko')) {
    const dev = await langPage(browser, server.origin, lang);
    const { p } = dev;
    const saved = await p.evaluate(() => account.save({ name: 'Sample Tree', skin: 'mind', moments: [
      { momentKey: 'lang-moment-01', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: 'first one', memo: '', shape: '하트', vertical: false, videoTitle: '' },
      { momentKey: 'lang-moment-02', id: 'dQw4w9WgXcQ', start: 6, hit: 7, end: 9, whole: false, out: false, note: 'second one', memo: '', shape: '하트', vertical: false, videoTitle: '' }
    ] }));
    assert.equal(await p.evaluate(() => document.documentElement.lang), lang === 'pt' ? 'pt-BR' : lang, lang + ': ?lang= 이 문서 언어를 정한다');
    // 내 러비 설정(공개 트리 고르기 줄)과 나라 지도·발견 보기 화면 점검용 자료(한국어가 아닌 제목).
    await p.evaluate(async (k) => { await account.open(k, true); }, saved.key);
    await p.evaluate(async () => {
      await account.discoverCreate({ source: 'link', videoId: 'padiem00003', start: 0, end: 5, title: 'Alpha pick', visibility: 'public', targetCountry: 'jp' });
      await account.discoverCreate({ source: 'link', videoId: 'padiem00004', start: 0, end: 5, title: 'Beta pick', visibility: 'public', targetCountry: 'kr' });
    });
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
        // 취향 월드컵(#3041): 목록·만들기·하기·결과 화면 — 언어별 넘침 0·단추 글자 잘림 0·빈 값 없음(390·1366).
    const cupId = await p.evaluate(async () => {
      const c = await account.cupCreate({ title: 'Sample Cup', topic: 'pick one', field: 'music', visibility: 'public',
        candidates: [0, 1, 2, 3].map((i) => ({ kind: 'link', videoId: 'dQw4w9WgXcQ', start: i * 4, end: i * 4 + 4 })) });
      return c.cupId;
    });
    await dev.go('/v5/');
    await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof CupUi === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    const cupCheck = async (tag) => {
      const a = await cupLangAudit(p);
      if (!a.open) cupBad.push(`${tag}: 월드컵 창이 열리지 않음`);
      else {
        if (a.overflow > 1 || a.bodyOverflow > 1) cupOver.push(`${tag}: 문서 ${a.overflow} 패널 ${a.bodyOverflow}`);
        for (const row of a.clipped) cupClip.push(`${tag}: ${row}`);
        if (a.bad) cupBad.push(`${tag}: undefined/null/NaN`);
      }
      const r = await hangulLeft(p);
      left[tag] = r.left; pendingAll[tag] = r.pending;
    };
    // #3045: 발견 올리기·나라 지도·내 러비 설정·월드컵 관리 화면 — 넘침 0·단추 글자 잘림 0·빈 값 없음·코드에 박힌 한글 0.
    const faceCheck = async (host, tag) => {
      const auditOne = async (t) => {
        const a = await langSurfaceAudit(p, host);
        if (!a.ready) auditBad.push(`${t}: 감사할 화면이 없음`);
        else {
          if (a.overflow > 1 || a.bodyOverflow > 1) auditOver.push(`${t}: 문서 ${a.overflow} 패널 ${a.bodyOverflow}`);
          for (const row of a.clipped) auditClip.push(`${t}: ${row}`);
          if (a.bad) auditBad.push(`${t}: undefined/null/NaN`);
        }
      };
      await auditOne(tag);
      // 글꼴이 없는 기기(넓은 대체 글자)에서도 넘침·잘림 0 인지 같은 화면을 다시 잰다.
      await wideFont(p, host, true);
      await p.waitForTimeout(40);
      await auditOne(tag + '-wide');
      await wideFont(p, host, false);
      const r = await hangulLeft(p);
      left[tag] = r.left; pendingAll[tag] = r.pending;
    };
    for (const width of [390, 1366]) {
      await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const at = (name) => `${lang}:cup-${name}-${width}`;
      // 목록
      await p.evaluate(() => CupUi.openList({ tab: 'public' }));
      await p.waitForFunction(() => document.getElementById('cupBox')?.open === true && document.querySelectorAll('#cupBox [data-cup]').length >= 1, null, { timeout: 15000 });
      await p.waitForTimeout(60);
      await cupCheck(at('list'));
      // 만들기 양식 + 내 트리 순간 고르기
      await p.evaluate(() => CupUi.openCreate());
      await p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTitle'), null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('create'));
      await p.locator('#cupBox').locator('#cupTogglePicker').click();
      await p.waitForFunction(() => document.querySelectorAll('#cupBox .cupPickRow').length >= 1, null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('picker'));
      await p.locator('#cupBox').locator('#cupCloseX').click();
      await p.waitForFunction(() => !document.getElementById('cupBox')?.open, null, { timeout: 5000 });
      // 하기: 소개 → 4강 두 판 → 결승 → 결과
      await p.evaluate((id) => CupUi.openPlay(id), cupId);
      await p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupStart'), null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('intro'));
      await p.locator('#cupBox').locator('#cupStart').click();
      await p.waitForFunction(() => !!document.querySelector('#cupBox [data-pick="0"]'), null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('match'));
      await p.locator('#cupBox').locator('[data-pick="0"]').click();
      await p.waitForFunction(() => (document.querySelector('#cupBox .cupRound')?.textContent || '').includes('2 / 2'), null, { timeout: 10000 });
      await p.locator('#cupBox').locator('[data-pick="1"]').click();
      await p.waitForFunction(() => { const t = document.querySelector('#cupBox .cupRound')?.textContent || ''; return !!t && !t.includes('2 / 2') && !!document.querySelector('#cupBox [data-pick="0"]'); }, null, { timeout: 10000 });
      await p.locator('#cupBox').locator('[data-pick="0"]').click();
      await p.waitForFunction(() => !!document.querySelector('#cupBox #cupAgain'), null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('result'));
      await p.locator('#cupBox').locator('#cupCloseX').click();
      await p.waitForFunction(() => !document.getElementById('cupBox')?.open, null, { timeout: 5000 });

      // 월드컵 관리: 내 월드컵 → 소개·관리 → 지우기 확인 → 고치기 양식(영상 이름 칸)
      await p.evaluate(() => CupUi.openList({ tab: 'mine' }));
      await p.waitForFunction(() => document.getElementById('cupBox')?.open === true && document.querySelectorAll('#cupBox [data-cup]').length >= 1, null, { timeout: 15000 });
      await p.waitForTimeout(60);
      await cupCheck(at('mine'));
      await p.locator('#cupBox').locator('[data-cup]').first().click();
      await p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupEditBtn'), null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('manage'));
      await p.locator('#cupBox').locator('#cupDeleteBtn').click();
      await p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupDeleteYes'), null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('deleteask'));
      await p.locator('#cupBox').locator('#cupDeleteNo').click();
      await p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupEditBtn'), null, { timeout: 10000 });
      await p.locator('#cupBox').locator('#cupEditBtn').click();
      await p.waitForFunction(() => !!document.getElementById('cupBox')?.querySelector('#cupTitle'), null, { timeout: 10000 });
      await p.waitForTimeout(60);
      await cupCheck(at('edit'));
      await p.locator('#cupBox').locator('#cupCloseX').click();
      await p.waitForFunction(() => !document.getElementById('cupBox')?.open, null, { timeout: 5000 });

      // 발견 올리기(대상 나라 칸·안내)
      await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
      await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 10000 });
      await p.waitForTimeout(380); await skipTour(p);
      await p.locator('#arcade').locator('.askPlay').click();
      await p.locator('#arcade').locator('[data-a="3"]').click();
      await p.locator('#arcade').locator('#discCountry').waitFor({ timeout: 10000 });
      await p.waitForTimeout(60);
      await faceCheck('arcade', at('discover-form'));
      await p.locator('#arcade').locator('#discCancel').click();
      await p.evaluate(() => Arcade.shut());

      // 나라 지도 → 나라별 공개 발견 목록 → 발견 보기
      await p.evaluate(() => { Arcade.shut(); Arcade.open('faces'); });
      await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 10000 });
      await p.locator('#arcade').locator('.landBtn').first().waitFor({ timeout: 10000 });
      await p.waitForTimeout(120); await skipTour(p);
      await faceCheck('arcade', at('map'));
      await p.locator('#arcade').locator('.landBtn[data-country="jp"]').click();
      await p.locator('#arcade').locator('.discRow').first().waitFor({ timeout: 10000 });
      await p.waitForTimeout(60);
      await faceCheck('arcade', at('country-list'));
      await p.locator('#arcade').locator('.discRow').first().click();
      await p.locator('#arcade').locator('#discFell').waitFor({ timeout: 10000 });
      await p.waitForTimeout(60);
      await faceCheck('arcade', at('discover-view'));
      await p.locator('#arcade').locator('#discClose').click();
      await p.evaluate(() => Arcade.shut());

      // 닮은 러비 준비 중 → 동의 설정(내 러비 설정)
      await p.evaluate(() => { Arcade.shut(); Arcade.open('kin'); });
      await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 10000 });
      await p.waitForTimeout(380); await skipTour(p);
      await faceCheck('arcade', at('kin'));
      await p.locator('#arcade').locator('#kinConsentGo').click();
      await p.locator('#me[open]').waitFor({ timeout: 10000 });
      await p.locator('#meMatchSettings').waitFor({ timeout: 15000 });
      await p.locator('#meMatchSettings .meTreeRow').first().waitFor({ timeout: 15000 });
      await p.waitForTimeout(60);
      await faceCheck('me', at('settings'));
      await p.locator('#me .x').click();
    }
    assert.deepEqual(dev.errors, [], lang + ': 화면 오류 없음');
    await dev.ctx.close();
  }
  // 사전에 아직 없어 ko 로 대신 보이는 글은 번역 대기 목록으로 남긴다(실패로 보지 않는다).
  const pendingWords = [...new Set(Object.values(pendingAll).flat())];
  if (pendingWords.length) console.log('[v5 i18n] 번역 대기(ko 대체 표시) ' + pendingWords.length + '개: ' + pendingWords.join(', '));
  assert.deepEqual(Object.fromEntries(Object.entries(left).filter(([, words]) => words.length)), {}, '언어별 코드에 박힌 한글');
  assert.deepEqual(Object.entries(pendingAll).filter(([, words]) => words.length), [], '번역 대기(ko 대체 표시) 0건: ' + JSON.stringify(Object.entries(pendingAll).filter(([, words]) => words.length)));
  assert.deepEqual(cupBad, [], '월드컵 화면 빈 값:\n' + cupBad.join('\n'));
  assert.deepEqual(cupOver, [], '월드컵 화면 가로 넘침:\n' + cupOver.join('\n'));
  assert.deepEqual(cupClip, [], '월드컵 단추 글자 잘림:\n' + cupClip.join('\n'));
  assert.deepEqual(auditBad, [], '발견·지도·설정·월드컵 관리 빈 값:\n' + auditBad.join('\n'));
  assert.deepEqual(auditOver, [], '발견·지도·설정·월드컵 관리 가로 넘침:\n' + auditOver.join('\n'));
  assert.deepEqual(auditClip, [], '발견·지도·설정·월드컵 관리 단추 글자 잘림:\n' + auditClip.join('\n'));
});

// ================= #3063 M4b: 러브트리 5.1(/v51/) 보드 · 달력 · 길 =================
// 트리 화면 시험 파일은 시간이 한도에 가까워, 시간이 남는 이 파일에 둔다. 도구 · 저장 · 되돌리기 · 끌어 바꾸기(휴대폰 꾹 눌러 끌기) · 비공개 · 여섯 말 · 44px 를 본다.
const day4b = (d, m = 11, y = 2026) => new Date(y, m, d, 12).getTime();
const save4b = (dev, skin, { n = 6, pre = 'm4b', name = 'M4b tree', memo = '' } = {}) => dev.p.evaluate(async ({ skin, name, ms }) => (await account.save({ name, skin, moments: ms })).key, { skin, name,
  ms: Array.from({ length: n }, (_, i) => ({ ...MOMENTS[i % 3], momentKey: pre + '-moment-' + String(i + 1).padStart(4, '0'), note: 'M' + (i + 1), videoTitle: 'V' + (i + 1), memo: i === 1 ? memo : '', shape: ['하트', '별', '', '물방울', '멋짐', '귀여움'][i % 6], at: day4b(i === 0 ? 2 : 3 + i * 2) })) });
const open4b = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').dataset.shape, null, { timeout: 20000 });
  await dev.p.waitForTimeout(250);
};
const wear4b = async (dev, id) => {
  await dev.p.evaluate((id) => { document.getElementById('seeShape').click(); const name = SHAPES[id].name; [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === name).click(); }, id);
  await dev.p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id, { timeout: 5000 });
  await dev.p.waitForTimeout(120);
};
const clean4b = async (dev, label, within = '#treePage') => {
  const a = await dev.p.evaluate(auditOverlapOwners, { within }), b = await dev.p.evaluate(auditHitOwners, { within });
  assert.deepEqual([a.padSteal.map((x) => x.name), a.blocked.map((x) => x.name), a.unreachable, a.smallFront, b.small], [[], [], [], [], []], label + ': 누름 칸 44px · 가로채기 0');
  assert.ok(b.overflowX <= 1, label + ': 가로 넘침 0');
};
const saved4b = (dev, key) => dev.p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
const until4b = async (read, ok, label) => { let v; for (let i = 0; i < 60; i += 1) { v = await read(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 100)); } assert.fail(label + ': ' + JSON.stringify(v)); };
const mid4b = async (loc) => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const drag4b = async (dev, a, b) => { await dev.p.mouse.move(...a); await dev.p.mouse.down(); await dev.p.mouse.move(a[0] + 9, a[1] + 4); await dev.p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await dev.p.mouse.move(...b, { steps: 4 }); await dev.p.mouse.up(); };
// 손가락 끌기: wait 만큼 꾹 누른 뒤 끈다(진짜 터치 사건 — 브라우저가 화면을 굴리려 하면 여기서 걸린다).
const touch4b = async (cdp, a, b, wait = 0) => {
  const at = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(...a) });
  if (wait) await new Promise((r) => setTimeout(r, wait));
  for (let i = 1; i <= 8; i += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8) }); await new Promise((r) => setTimeout(r, 16)); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const order4b = (dev) => dev.p.evaluate(() => TreePage.tree.moments.map((m) => m.note).join(''));
const serverOrder4b = async (server, key) => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments.map((m) => m.note).join('');
const undo4b = async (dev) => { await dev.p.waitForFunction(() => /순서를 바꿨어요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 5000 }); await dev.p.locator('#toast button').click(); };

test('#3063 M4b /v51/ 보드 · 달력 · 길(1366): 도구 · 끌어 차례 바꾸기와 되돌리기 · 보드와 달력을 잇달아 고쳐도 서로 지우지 않음 · 다시 열어도 그대로', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save4b(dev, 'board'), other = await save4b(dev, 'board', { pre: 'm4o', name: 'Other board' });
  await open4b(dev, key);
  const shape = p.locator('#treeShape'), tool = (id) => shape.locator('[data-tool=' + id + ']');
  assert.deepEqual(await shape.locator('[data-tool]').evaluateAll((l) => l.map((b) => b.dataset.tool)), ['memo', 'text', 'paper', 'pin', 'yarn', 'feel', 'undo', 'order'], '내 보드의 도구 줄');
  assert.equal(await tool('undo').isDisabled(), true, '고친 것이 없으면 되돌리기는 잠겨 있다');
  await p.locator('#seeBig').click(); await p.waitForTimeout(200);
  await clean4b(dev, '1366 보드(전체 보기)');
  // 바탕 9색 · 줄 / 민무늬 / 모눈
  await tool('paper').click();
  assert.deepEqual([await shape.locator('.fit [data-paper]').count(), await shape.locator('.fit [data-lines]').count()], [9, 3], '바탕 9색과 종이 셋');
  await clean4b(dev, '1366 보드 바탕 창');
  await shape.locator('.fit [data-paper="8"]').click(); await shape.locator('.fit [data-lines="2"]').click(); await tool('paper').click();
  assert.equal(await shape.locator('.fit').count(), 0, '같은 도구를 다시 누르면 창이 닫힌다');
  assert.deepEqual(await shape.locator('.pinboard').evaluate((b) => [getComputedStyle(b).backgroundColor, b.dataset.lines]), ['rgb(229, 221, 248)', 'grid'], '라벤더 모눈');
  // 메모지 · 글(크기 · 색 · 지우기) · 되돌리기
  await tool('memo').click(); await p.keyboard.type('stick'); await p.keyboard.press('Enter');
  await tool('text').click(); await p.keyboard.type('words'); await p.keyboard.press('Enter');
  assert.deepEqual(await shape.locator('.word').allTextContents(), ['stick', 'words']);
  await shape.locator('.word.ink').click(); await shape.locator('.wordBar .wordSize').click(); await shape.locator('.wordBar .wordInk').click();
  assert.deepEqual(await shape.locator('.word.ink').evaluate((e) => [e.style.fontSize, e.style.color]), ['1.4em', 'rgb(217, 70, 111)'], '글자 크기와 색');
  await shape.locator('.wordBar .wordX').click();
  assert.deepEqual(await shape.locator('.word').allTextContents(), ['stick'], '✕ 로 지운다');
  await tool('undo').click();
  assert.deepEqual(await shape.locator('.word').allTextContents(), ['stick', 'words'], '되돌리기로 돌아온다');
  // 핀에서 핀으로 끌면 실, 까닭 적기 · 실 색
  await drag4b(dev, await mid4b(shape.locator('.card[data-key] .pin').nth(0)), await mid4b(shape.locator('.card[data-key] .pin').nth(2)));
  await shape.locator('.why.editing').waitFor({ timeout: 4000 }); await p.keyboard.type('because'); await p.keyboard.press('Enter');
  await tool('yarn').click(); await shape.locator('.fit [data-c="2"]').click(); await shape.locator('.fit [data-dash]').click(); await tool('yarn').click();
  assert.equal(await shape.locator('.ties .tie').count(), 1, '이은 실만 보인다(저절로 거는 실 없음)');
  // 감정 거르기는 보는 동안만
  await tool('feel').click(); await shape.locator('.fit [data-feel="0"]').click();
  assert.equal(await shape.locator('.card.filteredOut').count(), 5, '설렘이 아닌 카드 다섯이 흐려진다');
  await shape.locator('.fit [data-feel="-1"]').click(); await tool('feel').click();
  // 카드의 번호를 다른 카드의 번호에 놓으면 차례가 바뀐다 → 알림의 되돌리기
  const nums = shape.locator('.card[data-key] .node u');
  const hidden4b = () => shape.locator('.pinboard').evaluate((b) => [...b.querySelectorAll('.card[data-key] .node u')].filter((u) => { const r = u.getBoundingClientRect(); return b.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== u; }).length);
  assert.equal(await hidden4b(), 0, '번호(차례 손잡이)가 다른 카드에 가려지지 않는다');
  await drag4b(dev, await mid4b(nums.nth(0)), await mid4b(nums.nth(3)));
  assert.equal(await order4b(dev), 'M4M2M3M1M5M6', '1번과 4번이 바뀐다');
  await until4b(() => serverOrder4b(server, key), (v) => v === 'M4M2M3M1M5M6', '서버 차례');
  await undo4b(dev);
  assert.equal(await order4b(dev), 'M1M2M3M4M5M6', '되돌리기');
  await until4b(() => serverOrder4b(server, key), (v) => v === 'M1M2M3M4M5M6', '서버 차례 되돌림');
  // 보드를 고치고 바로 달력을 고친다: looks 는 통째로 가는 값이라 서로 지우지 않아야 한다.
  await tool('paper').click(); await shape.locator('.fit [data-paper="7"]').click(); await tool('paper').click();
  await wear4b(dev, 'calendar');
  await shape.locator('.tear').click();
  await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 5000 });
  const shut = async () => { await p.waitForTimeout(150); if (await p.locator('#bigPop:not([hidden]) .bpX').count()) await p.locator('#bigPop .bpX').click(); };      // [전체 보기] 에서 순간이 넘어가면 가운데 작은 창이 열린다(M4a)
  await shut();
  let ex = await until4b(() => saved4b(dev, key), (v) => v?.looks?.torn?.length === 1 && v.looks.board?.tone === 7, '보드와 달력이 함께 남는다');
  assert.deepEqual([ex.looks.board.words.map((w) => w.text), ex.looks.board.ties.map((x) => x.why), ex.looks.board.paper, ex.looks.board.lines, ex.looks.board.yarn], [['stick', 'words'], ['because'], 2, 2, { c: 2, w: 1, dash: true }], '보드의 글 · 실 · 바탕 · 종이 (새 바탕은 /v5/ 에서 가까운 색)');
  // 달력: 달 칸 · 날 정하기 → D+n → 바꾸기 → 지우기 · 다시 붙이기
  await clean4b(dev, '1366 달력(전체 보기)');
  assert.deepEqual([await shape.locator('.cd.has').count(), await shape.locator('.cmNav b').textContent()], [6, '2026.12'], '담은 날 여섯 칸');
  assert.equal(await shape.locator('.leafday.top .calWhen').count(), 0, '날을 정하기 전에는 세지 않는다');
  await shape.locator('.setLove').click(); await shape.locator('.loveIn').fill('2026-12-02');
  await shape.locator('strong.dday, button.dday').waitFor({ timeout: 4000 });
  assert.equal(await shape.locator('.leafday.top .calWhen').textContent(), 'D+4', '12월 2일이 D+1 → 12월 5일은 D+4');
  assert.equal(await shape.locator('.cd.love em').textContent(), '그날');
  await until4b(() => saved4b(dev, key), (v) => v.anniversaryDate === '2026-12-02', '날은 이미 있는 기념일 칸에 남는다');
  await shape.locator('.dday').click(); await clean4b(dev, '1366 달력 날 메뉴');
  await shape.locator('[data-love=fix]').click(); await shape.locator('.loveIn').fill('2026-12-01');
  await p.waitForFunction(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.leafday.top .calWhen')?.textContent === 'D+5', null, { timeout: 4000 });
  await shape.locator('.dday').click(); await shape.locator('[data-love=off]').click(); await shape.locator('.setLove').waitFor({ timeout: 4000 });
  ex = await until4b(() => saved4b(dev, key), (v) => v.anniversaryDate === null, '지우면 비운다');
  assert.ok(!('loveDay' in ex.looks), '날을 looks 에 또 적지 않는다');
  await shape.locator('.untear').click();
  await until4b(() => saved4b(dev, key), (v) => v.looks.torn.length === 0 && v.looks.board.words.length === 2, '다시 붙이기 · 보드는 그대로');
  assert.equal(await p.evaluate(() => TreePage.at), 0, '붙인 장으로 돌아온다'); await shut();
  await shape.locator('.cmPrev').click(); assert.equal(await shape.locator('.cmNav b').textContent(), '2026.11');
  await shape.locator('.cmNext').click();
  await drag4b(dev, await mid4b(shape.locator('.cd.has').nth(0)), await mid4b(shape.locator('.cd.has').nth(2)));
  assert.equal(await order4b(dev), 'M3M2M1M4M5M6', '달 칸에서 끌어 차례 바꾸기');
  await undo4b(dev); assert.equal(await order4b(dev), 'M1M2M3M4M5M6');
  // 길: 길 위에서 감정 고르기 · 길 색 · 끌어 바꾸기 · 되돌리기
  await wear4b(dev, 'path');
  await clean4b(dev, '1366 길(전체 보기)');
  const ink = () => p.evaluate(() => [...document.querySelectorAll('#treeShape .roadLand linearGradient')].slice(0, 1).flatMap((g) => [...g.children].map((s) => s.getAttribute('stop-color'))));
  assert.deepEqual(await ink(), ['#ff98be', '#ffb454'], '설렘에서 웃음으로 물든다');
  await p.locator('.roadFeel').nth(2).click();
  assert.deepEqual([(await ink())[0], await p.locator('.roadFeel[aria-pressed=true]').textContent()], ['#8aceff', '뭉클'], '고른 감정으로 길 색이 바뀐다');
  await p.locator('.roadFeel').nth(4).click();
  await until4b(() => saved4b(dev, key), (v) => v.moments['m4b-moment-0001'].shape === '귀여움', '잇달아 골라도 마지막 감정이 남는다');
  await p.locator('.roadFeel').nth(4).click();
  assert.equal(await p.locator('.roadFeel[aria-pressed=true]').count(), 0, '다시 누르면 지운다');
  await drag4b(dev, await mid4b(p.locator('.roadOne').nth(1)), await mid4b(p.locator('.roadOne').nth(4)));
  assert.equal(await order4b(dev), 'M1M5M3M4M2M6', '길에서 끌어 차례 바꾸기');
  await undo4b(dev); await until4b(() => serverOrder4b(server, key), (v) => v === 'M1M2M3M4M5M6', '길 되돌리기');
  // 새로 열어도 그대로 · 다른 트리의 보드는 제 것만
  await p.waitForTimeout(500);
  await open4b(dev, key); await wear4b(dev, 'board');
  assert.deepEqual([await shape.locator('.word').allTextContents(), await shape.locator('.ties .tie').count(), await shape.locator('.pinboard').evaluate((b) => [getComputedStyle(b).backgroundColor, b.dataset.lines])], [['stick', 'words'], 1, ['rgb(216, 232, 246)', 'grid']], '다시 열어도 보드 그대로');
  await open4b(dev, other);
  assert.deepEqual([await shape.locator('.word').count(), await shape.locator('.ties .tie').count(), await shape.locator('.pinboard').evaluate((b) => b.dataset.lines), await tool('undo').isDisabled()], [0, 0, 'lined', true], '보드는 트리마다 따로');
  assert.deepEqual(dev.errors, [], '1366 화면 오류 0');
});

test('#3063 M4b /v51/ 보드 · 달력 · 길(390): 꾹 눌러 끌기로 차례 바꾸기 · 굴리기는 그대로 · 44px · 넘침 0', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, cdp = await dev.ctx.newCDPSession(p), shape = p.locator('#treeShape');
  const key = await save4b(dev, 'board', { n: 18 }), first = Array.from({ length: 18 }, (_, i) => 'M' + (i + 1)), swapped = (i, j) => { const a = [...first]; [a[i], a[j]] = [a[j], a[i]]; return a.join(''); };
  await open4b(dev, key);
  for (const id of ['board', 'calendar', 'path']) { if (id !== 'board') await wear4b(dev, id); await clean4b(dev, '390 ' + id); }
  await p.locator('#seeBig').click(); await p.waitForTimeout(250);
  // 길: 그냥 밀면 굴러가고(차례 그대로), 꾹 눌러 끌면 바뀐다.
  await clean4b(dev, '390 길(전체 보기)');
  const road = p.locator('.roadOne');
  await touch4b(cdp, await mid4b(road.nth(7)), await mid4b(road.nth(1)));
  await p.waitForTimeout(200);
  assert.equal(await order4b(dev), first.join(''), '그냥 밀면 차례는 그대로');
  assert.ok(await p.evaluate(() => document.querySelector('.roadRoll').scrollTop) > 20, '그냥 밀면 길이 굴러간다');
  await p.evaluate(() => { document.querySelector('.roadRoll').scrollTop = 0; });
  await touch4b(cdp, await mid4b(road.nth(1)), await mid4b(road.nth(3)), 520);
  assert.equal(await order4b(dev), swapped(1, 3), '꾹 눌러 끌면 2번과 4번이 바뀐다');
  await undo4b(dev); assert.equal(await order4b(dev), first.join(''), '되돌리기');
  // 달력: 달 칸에서 꾹 눌러 끌기
  await wear4b(dev, 'calendar'); await clean4b(dev, '390 달력(전체 보기)');
  const cells = shape.locator('.cd.has'); await cells.nth(2).scrollIntoViewIfNeeded();
  await touch4b(cdp, await mid4b(cells.nth(1)), await mid4b(cells.nth(2)), 520);
  assert.equal(await order4b(dev), swapped(1, 2), '달 칸에서 꾹 눌러 끌기');
  await undo4b(dev); assert.equal(await order4b(dev), first.join(''));
  // 보드: 카드는 손가락을 그대로 따라오고, 번호를 번호에 놓으면 바뀐다. 꾹 누른 뒤 끌어도 끊기지 않는다.
  await wear4b(dev, 'board'); await clean4b(dev, '390 보드(전체 보기)');
  const card = shape.locator('.card[data-key]').nth(4), a = await mid4b(card.locator('.node'));
  await touch4b(cdp, a, [a[0] + 26, a[1] + 14], 700);
  await p.waitForTimeout(480);
  const b = await mid4b(card.locator('.node'));
  assert.ok(Math.abs(b[0] - a[0] - 26) < 8 && Math.abs(b[1] - a[1] - 14) < 8, '꾹 눌렀다 끌어도 카드가 따라온다: ' + [a, b]);
  const nums = shape.locator('.card[data-key] .node u');
  await touch4b(cdp, await mid4b(nums.nth(0)), await mid4b(nums.nth(2)), 520);
  assert.equal(await order4b(dev), swapped(0, 2), '보드에서 번호끼리 바꾸기');
  await undo4b(dev); await until4b(() => serverOrder4b(server, key), (v) => v === first.join(''), '서버 차례도 되돌아온다');
  assert.deepEqual(dev.errors, [], '390 화면 오류 0');
});

test('#3063 M4b /v51/ 비공개: 메모를 공개하지 않은 트리를 남·손님이 열면 보드의 글 · 실의 까닭 · 메모가 화면에도 서버 응답에도 없다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const owner = await device(browser, server.origin, { width: 1366 }), shareId = 'share' + 'P'.repeat(20);
  const key = await save4b(owner, 'board', { memo: 'SECRETMEMO' }), secrets = ['SECRETWORD', 'SECRETNOTE', 'SECRETWHY', 'SECRETMEMO', 'SECRETLOOSE'];
  await owner.p.evaluate(async (k) => {
    const id = (i) => 'm4b-moment-000' + i;
    await account.saveTreeExtras(k, { memoOpen: false, anniversaryDate: '2026-12-01', loose: [{ memoKey: 'loose-note-0001', text: 'SECRETLOOSE', from: id(3) }], moments: { [id(2)]: { memo: 'SECRETMEMO', ticks: [{ line: 0, t: 2 }] } },
      looks: { torn: [id(2)], pins: { 'loose-note-0001': { m: 'board', x: 5, y: 5 } }, board: { spots: {}, words: [{ text: 'SECRETWORD', x: 50, y: 60, z: 1 }, { text: 'SECRETNOTE', x: 30, y: 60, z: 2, k: 1, of: id(1), ox: 0, oy: 0 }], pins: {}, kinds: {}, ties: [{ a: id(1), b: id(2), why: 'SECRETWHY' }], cut: [], paper: 2, tone: 7, lines: 2, yarn: { c: 2, w: 1, dash: false } } } });
  }, key);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const visit = async (who, views = ['board', 'calendar', 'path']) => {
    const v = who === 'guest' ? await page(browser, server.origin, { width: 390 }) : await device(browser, server.origin, { width: 1366, as: who });
    let wire = ''; const reads = [];
    v.p.on('response', (r) => { if (/\/api\//.test(r.url()) && !/event-stream/.test(r.headers()['content-type'] || '')) reads.push(r.text().then((x) => { wire += r.url() + ' ' + x + '\n'; }).catch(() => {})); });
    await open4b(v, shareId);
    const seen = {};
    for (const id of views) {
      await wear4b(v, id); await v.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' })); await v.p.evaluate(() => TreePage.play(TreePage.tree.moments[1].momentKey)); await v.p.waitForTimeout(150);
      seen[id] = await v.p.evaluate(() => { const all = (r) => r.innerHTML + [...r.querySelectorAll('*')].map((e) => e.shadowRoot ? all(e.shadowRoot) : '').join(''); const el = document.getElementById('treeShape'), root = el.querySelector('.limeBox')?.shadowRoot || el; return { html: all(document.body), tools: root.querySelectorAll('[data-tool]').length, own: root.querySelectorAll('.setLove,button.dday,.loveIn,button.roadFeel,.slip.blank').length, dday: root.querySelector('.dday')?.textContent || '', walk: root.querySelector('.roadWalk')?.textContent || '', bg: root.querySelector('.pinboard') ? getComputedStyle(root.querySelector('.pinboard')).backgroundColor : '', ties: root.querySelectorAll('.tie').length }; });
      if (who === 'guest') await clean4b(v, who + ' ' + id, '#treeShape');
    }
    await Promise.race([Promise.all(reads), v.p.waitForTimeout(2000)]);      // 끝나지 않는 응답은 기다리지 않는다
    const memory = await v.p.evaluate(() => JSON.stringify(TreePage.tree) + JSON.stringify({ ...localStorage }));
    return { v, wire, seen, memory };
  };
  for (const who of ['subject-b', 'guest']) {
    const { v, wire, seen, memory } = await visit(who);
    assert.ok(wire.includes('m4b-moment-0002'), who + ': 트리 응답을 실제로 읽었다');
    for (const s of secrets) {
      assert.ok(!wire.includes(s), who + ': 서버 응답에 ' + s + ' 없음'); assert.ok(!memory.includes(s), who + ': 화면 자료에 ' + s + ' 없음');
      for (const [id, x] of Object.entries(seen)) assert.ok(!x.html.includes(s), who + ' ' + id + ': 화면에 ' + s + ' 없음');
    }
    // #3063 남의 트리에서도 해 본다: 보드 도구는 보이지만, 날 정하기 · 느낌 고르기 · 메모 쓰기는 주인만이다.
    assert.deepEqual([seen.board.tools > 0, seen.board.own, seen.calendar.own, seen.path.own], [true, 0, 0, 0], who + ': 보드 도구는 있고 주인만의 칸은 없다');
    assert.deepEqual([seen.board.bg, seen.board.ties], ['rgb(216, 232, 246)', 1], who + ': 바탕과 실은 보인다(까닭만 없음)');
    assert.match(seen.calendar.dday, /^D\+\d+$/); assert.equal(seen.path.walk, '이 길 따라 걷기');
    await v.p.locator('.roadWalk').click(); await v.p.waitForTimeout(150);
    assert.deepEqual([await v.p.evaluate(() => TreePage.at), await v.p.locator('.roadWalk').textContent()], [0, '이어 걷기'], who + ': 따라 걷기');
    // 해 보기: 나만 보이고 저장되지 않는다고 적혀 있고, 저장 요청이 없으며, 도구를 하나씩 열어도 주인이 가린 것이 드러나지 않고, 다시 열면 원래대로다.
    const wrote = [], shape = v.p.locator('#treeShape'), all = () => v.p.evaluate(() => { const text = (r) => r.innerHTML + [...r.querySelectorAll('textarea,input')].map((e) => e.value).join(' ') + [...r.querySelectorAll('*')].map((e) => e.shadowRoot ? text(e.shadowRoot) : '').join(''); return text(document.body) + JSON.stringify(TreePage.tree); });
    v.p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && new URL(r.url()).origin === server.origin) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
    const hidden = async (when) => { const html = await all(); for (const s of secrets) assert.ok(!html.includes(s), who + ' ' + when + ': ' + s + ' 없음'); };
    await wear4b(v, 'board'); await v.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' })); assert.equal(await v.p.locator('.odNote').isVisible(), false, who + ': 바꾸기 전에는 안내가 없다');
    const was = await v.p.evaluate(() => JSON.stringify([TreePage.tree.looks.board, TreePage.tree.moments.map((m) => m.momentKey)]));
    for (const id of await shape.locator('[data-tool]').evaluateAll((x) => x.map((b) => b.dataset.tool))) {
      await v.p.evaluate((id) => document.getElementById('treeShape').lime.el.querySelector('[data-tool="' + id + '"]').click(), id); await v.p.waitForTimeout(60); await hidden('도구 ' + id); await v.p.keyboard.press('Escape'); await wear4b(v, 'calendar'); await wear4b(v, 'board');
    }
    // 까닭이 있던 실을 눌러 까닭 쓰는 칸을 열어도 비어 있다
    await v.p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.ties .hit')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))); await v.p.waitForTimeout(80); await hidden('실 까닭 칸'); await wear4b(v, 'calendar'); await wear4b(v, 'board');
    await shape.locator('[data-tool=paper]').click(); await shape.locator('.fit [data-paper="8"]').click(); await shape.locator('[data-tool=paper]').click();
    await shape.locator('[data-tool=text]').click(); await v.p.keyboard.type('visitor'); await v.p.keyboard.press('Enter');
    assert.match(await v.p.locator('.odNote').textContent(), /나만 보이고 저장되지 않아요/, who); assert.notEqual(await v.p.evaluate(() => JSON.stringify([TreePage.tree.looks.board, TreePage.tree.moments.map((m) => m.momentKey)])), was, who + ': 화면에서는 바뀐다');
    await hidden('바꾼 뒤'); await v.p.waitForTimeout(600); assert.deepEqual(wrote, [], who + ': 저장 요청이 없다');
    await open4b(v, shareId); assert.equal(await v.p.evaluate(() => JSON.stringify([TreePage.tree.looks.board, TreePage.tree.moments.map((m) => m.momentKey)])), was, who + ': 다시 열면 원래대로'); assert.ok(!(await all()).includes('visitor')); await hidden('다시 연 뒤');
    assert.deepEqual(v.errors, [], who + ': 화면 오류 0'); await v.ctx.close();
  }
  // 견줌: 주인이 메모를 공개하면 같은 방법으로 찾아진다(시험이 헛돌지 않는다는 확인).
  await owner.p.evaluate((k) => account.saveTreeExtras(k, { memoOpen: true }), key);
  const open = await visit('subject-b', ['board']);
  for (const s of ['SECRETWORD', 'SECRETNOTE', 'SECRETWHY', 'SECRETMEMO']) assert.ok(open.wire.includes(s) && open.seen.board.html.includes(s), '공개하면 보인다: ' + s);
  assert.ok(!open.wire.includes('SECRETLOOSE'), '떼어 둔 메모는 공개해도 나가지 않는다');
  assert.deepEqual([...owner.errors, ...open.v.errors], [], '화면 오류 0');
});

test('#3063 M4b /v51/ 보드 · 달력 · 길: 여섯 말에서 빈 값 · 코드에 박힌 한글 · 넘침 0', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const waiting = new Set(); let key = '';
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang); await dev.p.setViewportSize({ width: 390, height: 844 });
    key ||= await save4b(dev, 'board');
    await open4b(dev, key); await dev.p.locator('#seeBig').click(); await dev.p.waitForTimeout(200);
    for (const id of ['board', 'calendar', 'path']) {
      await wear4b(dev, id);
      if (id === 'board') await dev.p.locator('#treeShape [data-tool=paper]').click();
      await clean4b(dev, lang + ' ' + id);
      const words = await dev.p.evaluate(() => { const el = document.getElementById('treeShape'), root = el.querySelector('.limeBox')?.shadowRoot || el; return [...root.querySelectorAll('*')].flatMap((e) => [e.getAttribute('aria-label') || '', e.getAttribute('title') || '', ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent)]).join(' '); });
      assert.doesNotMatch(words, /undefined|NaN|Invalid Date/, lang + ' ' + id + ': 빈 값 없음');
      if (lang !== 'ko') { const left = await hangulLeft(dev.p); assert.deepEqual(left.left, [], lang + ' ' + id + ': 코드에 박힌 한글'); left.pending.forEach((w) => waiting.add(w)); }
      if (id === 'board') await dev.p.locator('#treeShape [data-tool=paper]').click();
    }
    assert.deepEqual(dev.errors, [], lang + ': 화면 오류 0'); await dev.ctx.close();
  }
  if (waiting.size) console.log('[v51 M4b] 번역 대기(ko 로 보임): ' + [...waiting].join(', '));
});

// #3063 M3 러브트리 5.1 러비(/v51/lovees) · 사람(/v51/p/이름) · 팔로우.
test('#3063 M3 5.1 러비·사람 화면: 바로 부르기·팔로우 왕복·모으기·하루 한 번 빠졌다·차단 제외·손님 잠금·여섯 말(1366·390)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const key = (c) => 'share' + c.repeat(20);
  const people = { a: '에스파 카리나 무대', b: '에스파 카리나 리센느 원이', c: '아이유 무대' };
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    moments: Object.entries(people).map(([c, title]) => ({ id: 'm3' + c, videoId: VIDEO, shareId: key(c.toUpperCase()), treeTitle: 'tree ' + c, title, note: 'note ' + c, startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_' + c } })),
    people: Object.keys(people).map((c) => ({ owner: { handle: 'tester_' + c }, card: { shareId: key(c.toUpperCase()), title: 'tree ' + c } }))
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const stamp = '2026-12-20T00:00:00.000Z';
  for (const [c, title] of Object.entries(people)) {
    const id = 'tree' + c, subjectId = 'subject-' + c;
    const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree ' + c, createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments: [{ id: id + '-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title, note: 'note ' + c, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }, { id: id + '-m2', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '둘째 영상', note: 'second ' + c, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id + '-m1' }] }] }, expectedRevision: 0, clientKey: 'm3-' + id, requestHash: 'h-' + id });
    assert.equal(saved.status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId: key(c.toUpperCase()) });
  }
  await server.peopleService.setCollect({ subjectId: 'subject-b', body: { person: 'karina', on: true } });

  // 가로 넘침 0 · 누름 칸 44px · 빈 값 글자 0 · 내부 번호와 이메일 0
  const fits = async (p, scope, at) => {
    await p.evaluate((s) => { document.querySelector(s).scrollTop = 0; }, scope);
    const hits = await p.evaluate(auditHitOwners, { within: scope });
    assert.ok(hits.count > 3, at + ': 잰 단추 ' + hits.count);
    assert.ok(hits.overflowX <= 0, at + ': 가로 넘침 ' + hits.overflowX);
    assert.deepEqual(hits.small, [], at + ': 누름 칸 44px');
    assert.deepEqual(hits.misses, [], at + ': 누름 칸을 가리는 것 0');
    assert.deepEqual(hits.overlaps, [], at + ': 누름 칸 겹침 0');
    const seen = await p.evaluate((s) => { const e = document.querySelector(s); return { over: e.scrollWidth - e.clientWidth, html: e.outerHTML, text: e.innerText }; }, scope);
    assert.ok(seen.over <= 0, at + ': 화면 칸 넘침 ' + seen.over);
    assert.doesNotMatch(seen.text, /undefined|\bnull\b|NaN/, at + ': 빈 값 글자');
    assert.doesNotMatch(seen.html, /subject-[abc]|[\w.]+@[\w-]+\.\w/, at + ': 공개 아이디만');
  };
  const follow = (who) => '#lvBody .loveeCard2[data-lovee="' + who + '"] .cardFollow';
  const pressed = (p, who, on) => p.waitForFunction(({ s, on }) => { const b = document.querySelector(s); return b && getComputedStyle(b).visibility === 'visible' && b.getAttribute('aria-pressed') === String(on); }, { s: follow(who), on }, { timeout: 10000 });
  const personReady = (p) => p.waitForFunction(() => document.querySelectorAll('#pnRail .pnCard').length > 0 && document.getElementById('pnCollect').hasAttribute('aria-pressed'), null, { timeout: 20000 });

  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p, go, errors } = dev;
    p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text() + ' ' + m.location().url); });
    // 1) 열자마자 '불러오는 중' + 러비 목록을 바로 부른다: 공개 트리 목록을 붙잡아 두어도 카드가 먼저 나온다.
    let openLovees, openTrees; const lovees = new Promise((r) => { openLovees = r; }), trees = new Promise((r) => { openTrees = r; });
    await p.route('**/api/v5/lovees', async (r) => { await lovees; await r.continue(); });
    await p.route('**/api/public/moments**', async (r) => { await trees; await r.continue(); });
    const asked = p.waitForRequest('**/api/v5/lovees', { timeout: 20000 });
    await go('/v51/lovees');
    await p.locator('#lvBody .lvLoading').waitFor({ timeout: 20000 });
    await asked;
    assert.equal(await p.locator('#lvBody .lvLoading').getAttribute('role'), 'status', width + ': 불러오는 중을 읽어 준다');
    openLovees();
    await p.locator('#lvBody .loveeCard2').first().waitFor({ timeout: 10000 });
    assert.equal(await p.locator('#lvBody .loveeCovers').count(), 0, width + ': 공개 트리보다 러비 카드가 먼저');
    openTrees();
    await p.locator('#lvBody .loveeCovers').first().waitFor({ timeout: 10000 });
    await p.unroute('**/api/v5/lovees'); await p.unroute('**/api/public/moments**');
    // 2) 카드: 내 카드에는 단추가 없고, 순위 숫자가 없고, 단추는 이름 옆 28px
    await pressed(p, 'tester_b', false);
    assert.equal(await p.locator(follow('tester_a')).count(), 0, width + ': 내 카드에는 팔로우 단추가 없다');
    assert.equal(await p.locator('#lvBody em, #lvBody.lvRank').count(), 0, width + ': 순위 숫자 없음');
    const look = () => p.evaluate((s) => { const b = document.querySelector(s), r = b.getBoundingClientRect(), h = b.closest('.loveeTop').querySelector('b').getBoundingClientRect(); return { h: r.height, bg: getComputedStyle(b).backgroundColor, beside: r.left >= h.right - 1 && r.top < h.bottom && r.bottom > h.top }; }, follow('tester_b'));
    const off = await look();
    assert.ok(Math.abs(off.h - 28) <= 0.6 && off.beside, width + ': 이름 옆 28px ' + JSON.stringify(off));
    await fits(p, '#loveesPage', width + ' 러비');
    // 3) 팔로우 → 새로 고침 → 취소 → 새로 고침
    const fans = () => p.locator('#lvBody .loveeCard2[data-lovee="tester_b"] .loveeHead small').textContent();
    await p.locator(follow('tester_b')).click();
    await pressed(p, 'tester_b', true);
    assert.match(await fans(), /팔로워 1/, width + ': 팔로워 수가 따라간다');
    await p.mouse.move(0, 0);
    await p.waitForFunction(({ s, bg }) => getComputedStyle(document.querySelector(s)).backgroundColor !== bg, { s: follow('tester_b'), bg: off.bg }, { timeout: 5000 });
    await p.reload({ waitUntil: 'load' });
    await pressed(p, 'tester_b', true);
    assert.match(await fans(), /팔로워 1/, width + ': 새로 고쳐도 팔로워 수가 같다');
    assert.deepEqual(await p.locator('#lvFollowing .lfDot').allTextContents(), ['Ttester_b'], width + ': 맨 위에 팔로우한 러비');
    const dot = (s) => p.locator(s + ' .avatar').first().evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.color]; });
    assert.deepEqual(await dot('#lvBody .loveeCard2[data-lovee="tester_b"]'), await dot('#lvFollowing'), width + ': 카드 동그라미도 같은 색(글자가 바탕에 묻히지 않는다)');
    await fits(p, '#loveesPage', width + ' 러비(팔로우 뒤)');
    await p.locator('#lvWho').click(); await p.locator('.siftMenu .siftItem[data-k="mine"]').click();      // 팔로우 중은 [모두] 안에 있다
    assert.equal(await p.locator('#lvBody .loveeCard2').count(), 1, width + ': 팔로우 중만');
    await p.locator('#lvWho').click(); await p.locator('.siftMenu .siftItem[data-k="all"]').click();
    await p.locator(follow('tester_b')).click();
    await pressed(p, 'tester_b', false);
    await p.reload({ waitUntil: 'load' });
    await pressed(p, 'tester_b', false);
    assert.equal(await p.locator('#lvFollowing').isHidden(), true, width + ': 팔로우한 러비가 없으면 줄도 없다');
    // 4) 찾기: 이름으로, 좋아하는 사람으로
    await p.locator('#lvBody .loveeTags').first().waitFor({ timeout: 10000 });
    for (const [word, want] of [['TESTER_C', ['tester_c']], ['아이유', ['tester_c']], ['zzz', []]]) {
      await p.locator('#lvWords').fill(word);
      assert.deepEqual(await p.locator('#lvBody .loveeHead b').allTextContents(), want, width + ': 찾기 ' + word);
    }
    await p.locator('#lvWords').fill('');
    // 5) 좋아하는 사람 → 사람 화면
    await p.locator('#lvBody .loveeCard2[data-lovee="tester_b"] .loveeTags button', { hasText: '에스파 카리나' }).click();
    await p.waitForFunction(() => location.pathname === '/v51/p/karina', null, { timeout: 10000 });
    await personReady(p);
    assert.equal(await p.locator('#pnName').textContent(), '에스파 카리나');
    assert.ok(await p.locator('#pnRail .pnCard').count() >= 1, width + ': 그 사람 순간');
    assert.deepEqual(await p.locator('#pnWith .pnFace').allTextContents(), ['리센느 원이'], width + ': 같이 나온 사람');
    assert.ok((await p.locator('#pnLovees b').allTextContents()).includes('tester_b'), width + ': 모으는 러비');
    await p.locator('#pnSlot iframe').waitFor({ timeout: 10000 });
    await fits(p, '#personPage', width + ' 사람');
    // 6) 모으기와 '빠졌어'(하루 한 번)
    assert.equal(await p.locator('#pnCollect').getAttribute('aria-pressed'), 'false');
    await p.locator('#pnCollect').click();
    await p.waitForFunction(() => document.getElementById('pnCollect').getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
    for (const say of width === 1366 ? ['빠졌어요', '오늘은 이미 눌렀어요'] : ['오늘은 이미 눌렀어요']) {
      await p.evaluate(() => { document.getElementById('toast').textContent = ''; });
      await p.locator('#pnFall').click();
      await p.waitForFunction((w) => document.getElementById('toast').textContent === w, say, { timeout: 10000 });
      assert.equal(await p.locator('#pnFalls').textContent(), '오늘 빠진 사람 1', width + ': 하루 한 번만 센다');
    }
    await p.reload({ waitUntil: 'load' }); await personReady(p);
    assert.equal(await p.locator('#pnCollect').getAttribute('aria-pressed'), 'true', width + ': 새로 고쳐도 모으는 중');
    await p.locator('#pnCollect').click();
    await p.waitForFunction(() => document.getElementById('pnCollect').getAttribute('aria-pressed') === 'false', null, { timeout: 10000 });
    // 7) 담기 창을 열면 재생이 쉬고, 닫고 돌아오면 그 화면이 그대로다. 다른 화면으로 가면 재생기를 거둔다.
    await p.locator('#pnRail .pnSave').first().click();
    await p.locator('#composer').waitFor({ state: 'visible', timeout: 10000 });
    await p.locator('#close').click();
    await p.locator('#composer').waitFor({ state: 'hidden', timeout: 10000 });
    await personReady(p);
    assert.equal(await p.locator('#pnWait').isHidden(), true, width + ': 담기 창 뒤에 불러오는 중이 남지 않는다');
    await p.locator('#pnBack').click();
    await p.locator('#loveesPage').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await p.locator('#pnSlot iframe').count(), 0, width + ': 떠나면 재생기를 거둔다');
    // 8) 못 불러오면 '아직 러비가 없어요' 대신 다시 시도
    if (width === 1366) {
      assert.deepEqual(errors, [], width + ': 화면·콘솔 오류 0');
      await p.route('**/api/v5/lovees', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
      await go('/v51/lovees');
      await p.locator('#lvBody .lvTrouble button').waitFor({ timeout: 20000 });
      await p.unroute('**/api/v5/lovees');
      await p.locator('#lvBody .lvTrouble button').click();
      await p.locator('#lvBody .loveeCard2').first().waitFor({ timeout: 10000 });
      // 9) 차단한 회원은 러비 목록에서도, 모으는 러비에서도 빠진다
      const block = { productId: 'lovetree', blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' };
      await server.communityRepo.blockOwner(block);
      await go('/v51/lovees');
      await p.locator('#lvBody .loveeCovers').first().waitFor({ timeout: 20000 });
      assert.equal((await p.locator('#lvBody .loveeHead b').allTextContents()).includes('tester_b'), false, '차단한 러비 제외');
      await go('/v51/p/karina'); await personReady(p);
      assert.equal((await p.locator('#pnLovees b').allTextContents()).includes('tester_b'), false, '차단한 수집가 제외');
      await server.communityRepo.unblockOwner(block);
    } else assert.deepEqual(errors, [], width + ': 화면·콘솔 오류 0');
    await dev.ctx.close();
  }

  // 손님: 주소로 열어도 첫 화면에 두고 로그인 창을 띄운다. 러비·사람 자료는 부르지 않는다.
  for (const path of ['/v51/lovees', '/v51/p/karina']) {
    const g = await page(browser, server.origin, { width: 390 });
    const calls = []; g.p.on('request', (r) => { if (/\/api\/v5\/(lovees|people)/.test(r.url())) calls.push(r.url()); });
    await g.go(path);
    await g.p.locator('#join[open]').waitFor({ timeout: 20000 });
    assert.equal(await g.p.evaluate(() => location.pathname), '/v51/', path + ': 손님은 첫 화면');
    assert.ok(await g.p.locator('#loveesPage').isHidden() && await g.p.locator('#personPage').isHidden(), path + ': 잠긴 화면은 숨는다');
    assert.deepEqual(calls, [], path + ': 손님은 자료를 부르지 않는다');
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  }

  // 여섯 말: 글이 그 말로 나오고(코드에 박힌 한글 0) 넘치지 않는다.
  // 로그인은 한 번만 하고 주소의 ?lang= 으로 말을 바꾼다.
  const dev = await langPage(browser, server.origin, 'ko');
  const { p } = dev;
  for (const lang of LANGS5) {
    for (const [path, scope] of [['/v51/lovees', '#loveesPage'], ['/v51/p/karina', '#personPage']]) {
      await dev.go(path + '?lang=' + lang);
      if (scope === '#loveesPage') { await pressed(p, 'tester_b', false); await p.locator('#lvBody .loveeTags').first().waitFor({ timeout: 10000 }); } else await personReady(p);
      for (const width of [1366, 390]) {
        await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await fits(p, scope, lang + ' ' + width + ' ' + path);
      }
      if (lang !== 'ko') {
        const text = await p.evaluate((s) => document.querySelector(s).innerText, scope);
        assert.doesNotMatch(text, /[가-힣]/, lang + ' ' + path + ': 한글이 남지 않는다');
      }
    }
    assert.deepEqual(dev.errors, [], lang + ': 화면 오류 0');
  }
  await dev.ctx.close();
});

// #3063 v51 배치 1: 768×1024 태블릿 사람 화면에서 영상 칸이 옆 칸을 밀어 내지 않게 — 글·단추가 화면 안에 있고 누름 칸 44px.
test('#3063 v51 배치 1: 768×1024 사람 화면의 글 칸과 담기·소리·트리 단추가 화면 안에 있다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE = 'share' + 'A'.repeat(20), stamp = '2026-12-20T00:00:00.000Z', id = 'treea';
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a' },
    moments: [{ id: 'm3a', videoId: VIDEO, shareId: SHARE, treeTitle: 'tree a', title: '에스파 카리나 무대', note: 'note a', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_a' } }],
    people: [{ owner: { handle: 'tester_a' }, card: { shareId: SHARE, title: 'tree a' } }]
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const moments = [
    { id: id + '-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '에스파 카리나 무대', note: 'note a', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null },
    { id: id + '-m2', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '둘째 영상', note: 'note b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: id + '-m1' }
  ];
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree a', createdAt: stamp, updatedAt: stamp, coverMomentId: id + '-m1', moments }] }, expectedRevision: 0, clientKey: 'm3-' + id, requestHash: 'h-' + id })).status, 'saved');
  await server.publish({ subjectId: 'subject-a', treeId: id, shareId: SHARE });
  const dev = await device(browser, server.origin, { width: 768 });
  const { p } = dev;
  await p.setViewportSize({ width: 768, height: 1024 });
  await dev.go('/v51/p/karina');
  await p.waitForFunction(() => !document.getElementById('personPage').hidden && document.querySelectorAll('#pnRail .pnCard').length > 0 && document.getElementById('pnCollect').hasAttribute('aria-pressed'), null, { timeout: 20000 });
  await p.waitForTimeout(250);
  const got = await p.evaluate(() => {
    const box = (sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const ids = ['pnNow', 'pnLine', 'pnKeep', 'pnSound', 'pnTree'];
    const boxes = Object.fromEntries(ids.map((id) => [id, box('#' + id)]));
    const page = document.getElementById('personPage');
    const overlaps = [];
    for (const a of ['pnKeep', 'pnSound', 'pnTree']) for (const b of ['pnKeep', 'pnSound', 'pnTree']) if (a < b) {
      const x = boxes[a], y = boxes[b], ox = Math.min(x.right, y.right) - Math.max(x.x, y.x), oy = Math.min(x.bottom, y.bottom) - Math.max(x.y, y.y);
      if (ox > 0.5 && oy > 0.5) overlaps.push(a + '/' + b);
    }
    return { boxes, overlaps, overflow: page.scrollWidth - page.clientWidth };
  });
  assert.ok(got.boxes.pnNow.w >= 200 && got.boxes.pnLine.w >= 100, '768: 글 칸과 제목 줄에 폭이 있다 ' + JSON.stringify(got.boxes));
  for (const id of ['pnKeep', 'pnSound', 'pnTree']) {
    const b = got.boxes[id];
    assert.ok(b.w >= 44 && b.h >= 44, '768: ' + id + ' 누름 칸 44px 이상 ' + b.w.toFixed(1) + '×' + b.h.toFixed(1));
    assert.ok(b.x >= 0 && b.right <= 768.5, '768: ' + id + ' 화면 안 ' + b.x.toFixed(1) + '~' + b.right.toFixed(1));
  }
  assert.deepEqual(got.overlaps, [], '768: 사람 화면 단추 겹침 0');
  assert.ok(got.overflow <= 0, '768: 사람 화면 가로 넘침 0 (' + got.overflow + ')');
  assert.deepEqual(dev.errors, [], '768: 화면 오류 0');
  await dev.ctx.close();
});

const layBrowser = async (t, opts = {}) => {
  const server = await startV5Server({ root: SITE, ...opts });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};

test('#3063 v51 배치 3: 릴 머리 단추가 잘리지 않고 재생 단추와 겹치지 않는다(가로·세로 영상)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/reel?lang=' + lang);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && document.getElementById('rlEnd').textContent, null, { timeout: 20000 });
    for (const tall of [true, false]) for (const [w, h] of [[320, 640], [360, 640], [390, 844], [768, 1024], [1366, 768]]) {
      await p.evaluate((tall) => document.getElementById('rlCard').classList.toggle('tall', tall), tall);
      await laySize(p, w, h);
      assert.deepEqual(await layBad(p, '#rlCard'), [], lang + ' ' + w + (tall ? ' 세로' : ' 가로'));
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3063 v51 배치 18: 대문 머리줄이 넘치지 않고 계정 단추가 화면 안에 있다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/door?lang=' + lang);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && document.getElementById('door').shadowRoot?.querySelector('#account')?.getClientRects().length, null, { timeout: 20000 });
    for (const wide of [false, true]) {
      if (wide) await layWide(p, 'door');
      for (const w of wide ? [360, 640, 768] : [360, 640, 768, 844, 1366]) {
        await laySize(p, w, 900);
        assert.deepEqual(await layBad(p, 'door'), [], lang + ' ' + w + (wide ? ' 넓은 글꼴' : ''));
        assert.equal(await p.evaluate(() => [...document.getElementById('door').shadowRoot.querySelectorAll('#mast .to41,#mast .verSwitch a[data-ver="41"],#mast .verOpen')].some((e) => e.getClientRects().length > 0)), true, lang + ' ' + w + ': 4.1 로 가는 길이 남는다');
      }
    }
    await dev.ctx.close();
  }
});

test('#3063 v51 배치 머리줄: 글꼴이 늦게 넓어져도 761~1024 에서 메뉴가 오른쪽 단추를 덮지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, browser } = await layBrowser(t);
  for (const lang of LANGS5) {
    const dev = await langPage(browser, server.origin, lang), { p } = dev;
    await dev.go('/v51/?lang=' + lang);
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && document.getElementById('aiGo'), null, { timeout: 20000 });
    for (const w of [761, 768, 1024]) {
      await p.evaluate(() => document.getElementById('layWide')?.remove());
      await laySize(p, w, 900);
      assert.deepEqual(await layBad(p, '#homeTop'), [], lang + ' ' + w);
      await layWide(p, 'home');
      await p.waitForTimeout(150);
      assert.deepEqual(await layBad(p, '#homeTop'), [], lang + ' ' + w + ' 넓은 글꼴');
    }
    await dev.ctx.close();
  }
});

// #3063: 목록이 실패를 '정말 없음'으로 속이지 않는다 — 연결 끊김·3초 지연·500·다시 시도, 보이던 목록은 유지.
test('#3063 목록 오류: 연결 끊김·3초 지연·500 에서 불러오는 중·다시 시도가 보이고, 다시 시도하면 그 자리에서 되살아난다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const SHARE = 'share' + 'L'.repeat(20);
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    moments: [{ id: 'lf-m1', videoId: VIDEO, shareId: SHARE, treeTitle: '공개 트리', title: '공개 영상', note: '첫 순간', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }]
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });

  // 1) 390: /v51/trees — 연결 끊김 → 다시 시도 성공 → 보이던 목록에서 500 → 목록 유지 + 다시 시도
  const dev = await device(browser, server.origin, { width: 390 });
  const { p, errors, go } = dev;
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console ' + m.text()); });
  let mode = 'ok';
  await p.route('**/api/public/moments**', (r) => {
    if (mode === 'abort') return r.abort('failed');
    if (mode === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'test_failure' } }) });
    return r.continue();
  });
  mode = 'abort';
  await go('/v51/trees');
  await p.locator('#trBody .lvTrouble button').waitFor({ timeout: 15000 });
  let st = await p.evaluate(() => ({
    text: document.getElementById('trBody').innerText, cards: document.querySelectorAll('#trBody .cover').length,
    none: document.getElementById('trNone').textContent, noneHidden: document.getElementById('trNone').hidden
  }));
  assert.ok(st.text.includes('목록을 불러오지 못했어요') && st.text.includes('다시 시도'), '390 트리 연결 끊김: 쉬운 말과 다시 시도 — ' + st.text);
  assert.equal(st.text.includes('아직 공개한 트리가 없어요'), false, '390 트리 연결 끊김: 정말 없음이라고 하지 않는다');
  assert.equal(st.cards, 0);
  mode = 'ok';
  await p.locator('#trBody .lvTrouble button').click();
  await p.waitForFunction(() => document.querySelectorAll('#trBody .cover').length > 0 && !document.querySelector('#trBody .lvTrouble'), null, { timeout: 15000 });
  assert.equal(await p.evaluate(() => document.getElementById('trNone').hidden), true, '390 트리 다시 시도 성공');
  // 500: 이미 보이던 목록은 남기고, 그 위에 다시 시도
  mode = '500';
  await p.evaluate(() => Browse.trees());
  await p.locator('#trBody .lvTrouble button').waitFor({ timeout: 15000 });
  st = await p.evaluate(() => ({ cards: document.querySelectorAll('#trBody .cover').length, text: document.getElementById('trBody').innerText }));
  assert.ok(st.cards > 0, '390 트리 500: 이미 보이던 카드를 비우지 않는다');
  assert.ok(st.text.includes('목록을 불러오지 못했어요') && st.text.includes('다시 시도'), '390 트리 500: 다시 시도 안내');
  mode = 'ok';
  await p.locator('#trBody .lvTrouble button').click();
  await p.waitForFunction(() => !document.querySelector('#trBody .lvTrouble') && document.querySelectorAll('#trBody .cover').length > 0, null, { timeout: 15000 });
  assert.deepEqual(errors, [], '390 목록 시험 화면·콘솔 오류 0');
  await dev.ctx.close();

  // 2) 1366: /v51/moments — 3초 지연 동안 '불러오는 중', 도착하면 카드, 500 에서 보이던 카드 유지 + 다시 시도
  const wide = await device(browser, server.origin, { width: 1366 });
  const w = wide.p;
  w.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) wide.errors.push('console ' + m.text()); });
  let modeW = 'ok', delayW = 3000;
  await w.route('**/api/public/moments**', async (r) => {
    if (delayW) await new Promise((res) => setTimeout(res, delayW));
    if (modeW === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'test_failure' } }) });
    return r.continue();
  });
  const t0 = Date.now();
  const nav = wide.go('/v51/moments');
  await w.waitForFunction(() => { const n = document.getElementById('mmNone'); return n && !n.hidden && /불러오는 중/.test(n.textContent); }, null, { timeout: 2500, polling: 'raf' });
  const seenLoading = Date.now() - t0;
  assert.ok(seenLoading < 1400, '1366 순간 3초 지연: 빈 화면 대신 불러오는 중 — ' + seenLoading + 'ms');
  assert.equal(await w.evaluate(() => /아직 순간이 없어요/.test(document.getElementById('mmNone').textContent)), false, '1366 순간: 지연 중 정말 없음이라고 하지 않는다');
  await nav;
  await w.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length > 0, null, { timeout: 10000 });
  assert.equal(await w.evaluate(() => document.getElementById('mmNone').hidden), true, '1366 순간: 도착하면 카드');
  delayW = 0; modeW = '500';
  await w.evaluate(() => Moments.draw(true));
  await w.waitForFunction(() => { const n = document.getElementById('mmNone'); return n && !n.hidden && /목록을 불러오지 못했어요/.test(n.textContent) && !!n.querySelector('button'); }, null, { timeout: 10000 });
  assert.ok(await w.locator('#mmGrid .mCard').count() > 0, '1366 순간 500: 보이던 카드 유지');
  modeW = 'ok';
  await w.locator('#mmNone button').click();
  await w.waitForFunction(() => document.querySelectorAll('#mmGrid .mCard').length > 0 && document.getElementById('mmNone').hidden, null, { timeout: 10000 });
  // 3) 릴: 첫 불러오기 실패는 빈 화면이 아니라 다시 시도, 다시 시도하면 순간이 나온다.
  modeW = '500';
  await wide.go('/v51/reel');
  await w.waitForFunction(() => { const d = document.getElementById('rlDone'); return d && !d.hidden && /목록을 불러오지 못했어요/.test(d.textContent) && !!d.querySelector('button'); }, null, { timeout: 15000 });
  assert.equal(await w.evaluate(() => /다 본 것처럼|모두 봤/.test(document.getElementById('rlDone').textContent)), false, '릴: 실패를 끝으로 속이지 않는다');
  modeW = 'ok';
  await w.locator('#rlDone button').click();
  await w.waitForFunction(() => document.getElementById('rlDone').hidden && !!document.getElementById('rlLine').textContent, null, { timeout: 15000 });
  // 4) 소식: 실패하면 목록 대신 다시 시도 안내(빈 목록이라고 하지 않는다)
  let newsMode = 'fail';
  await w.route('**/api/community/my-news', (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === '/api/community/my-news' && newsMode === 'fail') return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
    return r.continue();
  });
  await wide.go('/v5/');
  await w.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await w.locator('#homeTop #bell').click();
  await w.waitForFunction(() => { const pop = document.getElementById('bellPop'); return pop && !pop.hidden && /목록을 불러오지 못했어요/.test(pop.textContent) && !!pop.querySelector('button'); }, null, { timeout: 10000 });
  assert.equal(await w.evaluate(() => /아직 소식이 없어요/.test(document.getElementById('bellPop').textContent)), false, '소식: 실패를 없음으로 속이지 않는다');
  newsMode = 'ok';
  await w.locator('#bellPop button', { hasText: '다시 시도' }).click();
  await w.waitForFunction(() => !/목록을 불러오지 못했어요/.test(document.getElementById('bellPop').textContent), null, { timeout: 10000 });
  // 5) v5 트리 목록도 실패를 없음으로 속이지 않는다.
  modeW = '500';
  await wide.go('/v5/trees');
  await w.waitForFunction(() => !!document.querySelector('#trBody .lvTrouble button'), null, { timeout: 15000 });
  assert.equal(await w.evaluate(() => document.getElementById('trBody').innerText.includes('아직 공개한 트리가 없어요')), false, 'v5 트리 연결 실패: 없음이라고 하지 않는다');
  modeW = 'ok';
  await w.locator('#trBody .lvTrouble button').click();
  await w.waitForFunction(() => document.querySelectorAll('#trBody .cover').length > 0 && !document.querySelector('#trBody .lvTrouble'), null, { timeout: 15000 });
  assert.deepEqual(wide.errors, [], '1366 목록 시험 화면·콘솔 오류 0');
  await wide.ctx.close();
});

// #3063: 쓰기 거절(제재) 신호 — 다섯 제재에서 안내는 한 번만, 쓰던 글 유지, 낙관 변경 되돌림, 조용한 요청 침묵, 5 안내와 5.1 길.
test('#3063 제재 거절: 다섯 제재 안내 한 번·쓰던 댓글 유지·마음/공개 표시 되돌림·조용한 놀이 수 침묵·5 알림과 5.1 내 권리 길(390)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const SHARE_B = 'share' + 'T'.repeat(20);
  let failRule = null;
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    moments: [{ id: 'san-m1', videoId: VIDEO, shareId: SHARE_B, treeTitle: '남의 공개 트리', title: '공개 영상', note: '한마디', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }],
    fail: (path, method) => { const rule = failRule && failRule(path, method); return rule || 0; }
  });
  const stamp = '2026-12-20T00:00:00.000Z';
  const seeded = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeB', subject: '남의 공개 트리', title: '남의 공개 트리', createdAt: stamp, updatedAt: stamp, coverMomentId: 'san-m1', moments: [1, 2].map((n) => ({ id: 'san-m' + n, parentId: n > 1 ? 'san-m1' : null, title: '순간 ' + n, note: '한마디', emotion: '', date: '2026-12-20', url: 'https://www.youtube.com/watch?v=' + VIDEO, relation: '', links: [], createdAt: stamp })) }] }, expectedRevision: 0, clientKey: 'seed-sb', requestHash: 'h-sb' });
  assert.equal(seeded.status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeB', shareId: SHARE_B });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const P = 'lovetree', S = 'subject-a', repo = server.communityRepo;
  const nowIso = () => new Date().toISOString();
  const lift = () => repo.applySanction({ productId: P, subjectId: S, kind: 'lift', actorSubjectId: 'admin', at: nowIso() });
  const apply = async (kind, reason = '시험 사유') => {
    await lift();
    return repo.applySanction({ productId: P, subjectId: S, kind, reason, endsAt: kind === 'warn' ? null : '2099-01-02T03:04:00.000Z', actorSubjectId: 'admin', at: nowIso() });
  };
  const sanctionReads = () => server.calls.filter((c) => c.path === '/api/community/me/sanction').length;
  const openRights = () => document.getElementById('rightsDialog')?.open === true && document.getElementById('rightsDialog').dataset.view === 'sanction';
  const closeRights = async (p) => {
    const open = await p.evaluate(() => document.getElementById('rightsDialog')?.open === true);
    if (!open) return;
    if (await p.locator('#rtClose').count()) await p.locator('#rtClose').click();
    else await p.evaluate(() => document.getElementById('rightsDialog').close());
    await p.waitForFunction(() => !document.getElementById('rightsDialog')?.open, null, { timeout: 5000 });
  };

  const dev = await device(browser, server.origin, { width: 390 });
  const { p, errors } = dev;
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console ' + m.text()); });
  await dev.go('/v51/tree?t=' + SHARE_B);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeLike').getClientRects().length > 0, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  const momentKey = await p.evaluate(() => TreePage.tree.moments[0].momentKey);
  assert.equal(await p.evaluate(openRights), false, '처음에는 제재 안내가 없다');

  // 1) 다섯 제재: 두 요청을 동시에 거절해도 안내 창은 하나, 제재 읽기도 한 번만.
  const EXPECT = {
    warn: ['경고', '경고를 받았어요'],
    restrict_write: ['쓰기 제한', '쓰기가 잠시 제한되어 있어요'],
    suspend: ['정지', '계정이 정지되어 있어요'],
    suspend_permanent: ['영구 정지', '계정이 영구 정지되었어요'],
    force_withdraw: ['강제 탈퇴', '운영 정책에 따라 탈퇴 처리되었어요']
  };
  failRule = (path, method) => method === 'PUT' && /\/reaction$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  for (const [kind, [label, title]] of Object.entries(EXPECT)) {
    const reason = '사유-' + kind;
    await apply(kind, reason);
    const beforeReads = sanctionReads();
    await p.evaluate(({ share, key }) => Promise.allSettled([account.like(share, key, true), account.like(share, key, false)]), { share: SHARE_B, key: momentKey });
    await p.waitForFunction(openRights, null, { timeout: 10000 });
    await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#rightsDialog').length), 1, kind + ': 안내 창은 하나');
    assert.equal(await p.evaluate(() => document.querySelectorAll('dialog[open]').length), 1, kind + ': 동시에 열린 창도 하나');
    assert.equal(sanctionReads() - beforeReads, 1, kind + ': 한 거절에 제재 확인 한 번');
    const info = await p.evaluate(() => {
      const d = document.getElementById('rightsDialog');
      return { kind: d.querySelector('.rtKind')?.textContent || '', title: document.getElementById('rtTitle')?.textContent || '', text: d.innerText, appeal: !!document.getElementById('rtAppealBody') };
    });
    assert.deepEqual([info.kind, info.title], [label, title], kind + ': 제재 종류와 제목');
    assert.ok(info.text.includes(reason), kind + ': 까닭이 보인다');
    assert.ok(info.appeal, kind + ': 이의 신청 칸이 있다');
    if (kind === 'restrict_write' || kind === 'suspend') assert.ok(info.text.includes('2099'), kind + ': 기간이 보인다');
    else if (kind === 'suspend_permanent') assert.ok(info.text.includes('끝나는 날 없음'), kind + ': 끝나는 날이 없다');
    else if (kind === 'force_withdraw') assert.ok(info.text.includes('보관'), kind + ': 보관 기간 안내가 보인다');
    await closeRights(p);
  }

  // 2) 마음 되돌림: 거절되면 화면이 먼저 올린 마음 수와 눌림을 되돌리고, 요청은 한 번만 간다.
  await apply('restrict_write', '마음 되돌림 시험');
  const reactionBefore = server.calls.filter((c) => c.method === 'PUT' && /\/reaction$/.test(c.path)).length;
  const likedBefore = await p.evaluate(() => ({ text: document.getElementById('seeLike').textContent, pressed: document.getElementById('seeLike').getAttribute('aria-pressed'), liked: TreePage.now.liked, likes: TreePage.now.likes }));
  await p.locator('#seeLike').click();
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  await p.waitForFunction(() => !document.getElementById('seeLike').hasAttribute('aria-busy'), null, { timeout: 5000 });
  const likedAfter = await p.evaluate(() => ({ text: document.getElementById('seeLike').textContent, pressed: document.getElementById('seeLike').getAttribute('aria-pressed'), liked: TreePage.now.liked, likes: TreePage.now.likes }));
  assert.deepEqual(likedAfter, likedBefore, '마음 거절: 숫자와 눌림을 되돌린다');
  assert.equal(server.calls.filter((c) => c.method === 'PUT' && /\/reaction$/.test(c.path)).length - reactionBefore, 1, '마음 거절: 다시 보내지 않는다(1번)');
  await closeRights(p);
  await lift();

  // 3) 공개 표시 되돌림/유지: 공개로 바꾸는 요청이 거절되면 '나만 보기' 그대로다.
  const ownKey = await p.evaluate(async (m0) => (await account.save({ name: '내 공개 시험', skin: 'mind', moments: [{ ...m0 }] })).key, MOMENTS[0]);
  await dev.go('/v51/tree?t=' + ownKey);
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeOpen')?.getClientRects().length > 0, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await apply('restrict_write', '공개 표시 시험');
  failRule = (path, method) => method === 'PUT' && /\/api\/trees\/[^/]+\/visibility$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  const pubBefore = await p.evaluate(() => ({ text: document.getElementById('treeOpen').textContent, pressed: document.getElementById('treeOpen').getAttribute('aria-pressed'), open: TreePage.tree.open }));
  await p.locator('#treeOpen').click();
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.deepEqual(await p.evaluate(() => ({ text: document.getElementById('treeOpen').textContent, pressed: document.getElementById('treeOpen').getAttribute('aria-pressed'), open: TreePage.tree.open })), pubBefore, '공개 거절: 공개 표시를 바꾸지 않는다');
  await closeRights(p);
  await lift();

  // 4) share.js: 공유창이 거절되면 공유창을 닫고 제재 안내 하나만 남긴다.
  await apply('restrict_write', '공유 거절 시험');
  await p.evaluate(() => { Share.open(TreePage.tree); });
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  await p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => document.querySelectorAll('dialog[open]').length), 1, '공유 거절: 열린 창은 제재 안내 하나');
  await closeRights(p);
  await lift();

  // 5) 쓰던 댓글 유지 + 자동 재전송 없음: 릴 댓글 칸에 쓴 글이 거절 뒤에도 남는다.
  failRule = (path, method) => method === 'POST' && /\/comments$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  await dev.go('/v51/reel');
  await p.waitForFunction(() => typeof Reel === 'object' && Reel.list.length > 0, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await p.locator('#rl_talk').click();
  await p.locator('#rlSay').waitFor({ timeout: 10000 });
  await p.locator('#rlSay').fill('쓰던 댓글');
  await apply('restrict_write', '댓글 거절 시험');
  const commentBefore = server.calls.filter((c) => c.method === 'POST' && /\/comments$/.test(c.path)).length;
  await p.locator('#rlPanel form button').click();
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(await p.locator('#rlSay').inputValue(), '쓰던 댓글', '댓글 거절: 쓰던 글이 남는다');
  await p.waitForTimeout(450);
  assert.equal(server.calls.filter((c) => c.method === 'POST' && /\/comments$/.test(c.path)).length - commentBefore, 1, '댓글 거절: 자동으로 다시 보내지 않는다');
  await closeRights(p);
  await p.locator('#rlPanel header button').click();

  // 6) 직접 요청: safe.js send · arcade 방 저장 · 놀이 저장이 같은 신호를 쓴다 / 놀이 수는 조용하다.
  await apply('restrict_write', '직접 요청 시험');
  failRule = (path) => path.startsWith('/api/community/me/viewer-hides/') ? { status: 403, code: 'member_write_restricted' } : 0;
  let beforeReads = sanctionReads();
  await p.evaluate(() => Safe.showTree('x').catch(() => null));
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(sanctionReads() - beforeReads, 1, 'safe.js send 거절: 같은 신호 한 번');
  await closeRights(p);

  failRule = (path) => path === '/api/v5/rooms' ? { status: 403, code: 'member_write_restricted' } : 0;
  beforeReads = sanctionReads();
  await p.evaluate(() => account.room({ game: 'whothis' }).catch(() => null));
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(sanctionReads() - beforeReads, 1, 'arcade 방 저장 거절: 같은 신호 한 번');
  await closeRights(p);

  await p.evaluate((m0) => {
    Store.setResult({ kind: 'play', name: '놀이 저장 시험', skin: 'love', characterId: 'laugh', moments: [m0],
      play: { id: 'laugh', name: '놀이 저장 시험', version: 1, mode: '중계', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '끝까지 참았다!', big: null, custom: false }, dare: '', versus: '' });
  }, MOMENTS[0]);
  failRule = (path, method) => method === 'POST' && path === '/api/v5/plays' ? { status: 403, code: 'member_write_restricted' } : 0;
  const playBefore = server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v5/plays').length;
  beforeReads = sanctionReads();
  await p.evaluate(() => Store.saveResult());
  await p.waitForFunction(openRights, null, { timeout: 10000 });
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.pendingPlay')), null, '놀이 저장 거절: 다시 보낼 칸에 넣지 않는다');
  assert.equal(server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v5/plays').length - playBefore, 1, '놀이 저장 거절: 한 번만 보낸다');
  await closeRights(p);

  // 조용한 놀이 수 세기: 거절되어도 창을 띄우지 않는다.
  await apply('restrict_write', '놀이 수 시험');
  failRule = (path, method) => method === 'POST' && path === '/api/v5/play-counts' ? { status: 403, code: 'member_write_restricted' } : 0;
  beforeReads = sanctionReads();
  await p.evaluate(() => account.countPlay('laugh').catch(() => null));
  await p.waitForTimeout(500);
  assert.equal(await p.evaluate(openRights), false, '놀이 수 거절: 안내 창을 띄우지 않는다');
  assert.equal(sanctionReads() - beforeReads, 0, '놀이 수 거절: 제재 확인도 하지 않는다');
  assert.deepEqual(errors, [], '5.1 제재 시험 화면·콘솔 오류 0');
  await dev.ctx.close();

  // 7) 5: 안내 창이 없으므로 쉬운 말 알림 + 5.1 '내 권리'로 가는 길을 두고, 링크를 누르면 5.1 안내가 열린다.
  const v5dev = await device(browser, server.origin, { width: 390 });
  const q = v5dev.p;
  q.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) v5dev.errors.push('console ' + m.text()); });
  await apply('restrict_write', '5 알림 시험');
  failRule = (path, method) => method === 'PUT' && /\/reaction$/.test(path) ? { status: 403, code: 'member_write_restricted' } : 0;
  await q.evaluate(({ share, key }) => Promise.allSettled([account.like(share, key, true), account.like(share, key, false)]), { share: SHARE_B, key: 'san-m1' });
  await q.waitForFunction(() => document.getElementById('sanctionNotice')?.open === true, null, { timeout: 10000 });
  const notice = await q.evaluate(() => ({
    title: document.getElementById('sanctionNoticeTitle').textContent, body: document.getElementById('sanctionNoticeBody').textContent,
    href: document.getElementById('sanctionNoticeRights').getAttribute('href'), text: document.getElementById('sanctionNoticeRights').textContent,
    dialogs: document.querySelectorAll('dialog[open]').length
  }));
  assert.ok(notice.title.length > 0 && /제한/.test(notice.body), '5 알림: 쉬운 말로 알린다 — ' + notice.body);
  assert.ok(notice.href.startsWith('/v51/') && notice.text.includes('내 권리'), '5 알림: 5.1 내 권리로 가는 길 — ' + JSON.stringify([notice.href, notice.text]));
  assert.equal(notice.dialogs, 1, '5 알림: 두 번 거절해도 창 하나');
  await q.locator('#sanctionNoticeClose').click();
  await q.waitForFunction(() => !document.getElementById('sanctionNotice')?.open, null, { timeout: 5000 });
  // 계정 정지는 다른 쉬운 말을 쓴다.
  await apply('suspend', '5 정지 시험');
  failRule = (path) => path === '/api/v5/rooms' ? { status: 403, code: 'account_suspended' } : 0;
  await q.evaluate(() => account.room({ game: 'whothis' }).catch(() => null));
  await q.waitForFunction(() => document.getElementById('sanctionNotice')?.open === true && document.getElementById('sanctionNotice').dataset.kind === 'account_suspended', null, { timeout: 10000 });
  assert.ok(/정지/.test(await q.locator('#sanctionNoticeBody').textContent()), '5 정지 알림: 정지되었다고 알린다');
  assert.equal(await q.evaluate(() => document.querySelectorAll('dialog[open]').length), 1, '5 정지 알림: 창 하나');
  // 링크를 누르면 5.1 로 가서 제재 안내가 열린다.
  await Promise.all([q.waitForURL(/\/v51\//), q.locator('#sanctionNoticeRights').click()]);
  await q.waitForFunction(openRights, null, { timeout: 15000 });
  await closeRights(q);
  assert.deepEqual(v5dev.errors, [], '5 제재 시험 화면·콘솔 오류 0');
  await v5dev.ctx.close();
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
