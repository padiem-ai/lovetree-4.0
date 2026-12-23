// #2840 (2 연결) 러브트리 5 화면 시험 — 놀이·도전·방·감정의 길·공유 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, launchV5BrowserWithYouTubeFake, auditHitOwners, bookmarkFile, bringId, span, bringAudit, bringPage, giveFile, bringText, serverTrees } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { createTreePreview } from '../functions/_lib/tree-preview.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

// 화면 시험 기본값: 문맥마다 유튜브 대역을 건다 — 실제 유튜브를 부르지 않아 로컬과 CI 가 같은 조건이 된다(CI 의 127.0.0.1 출처에서는 유튜브가 임베드를 거절한다).
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

// #2917: 같은 놀이 두 판 카드는 언제 한 판인지(방금·오늘 시각·어제)로 서로 구분되고, 결과 화면 뒤로가기는 홈 카드→홈, 놀이 목록→목록으로 간다.
test('#2917 화면: 같은 놀이 두 판 카드 글자가 서로 다르고, 결과 뒤로가기가 홈 카드→홈·놀이 목록→목록으로 간다(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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

// #2926: 결과 화면의 뒤로 ‹ · [이 놀이 다시 하기] · [내 공간에 심기] 누르는 칸이 44×44 이상이고 서로 겹치지 않는다(1280·390).
test('#2926 화면: 결과 화면 세 단추의 누르는 칸이 44×44 이상이고 겹침 0(1280·390)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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

test('#3000 놀이 화면: 2판 새 놀이 7종이 열리고 놀이별 안내가 한 번만 뜨며 ? 로 다시 보이고, 결과·놀이 수·2인 방이 서버에 남는다(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  let clock = new Date('2026-12-20T09:00:00.000Z');
  const server = await startV5Server({ root: SITE, now: () => clock, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await launchBrowser();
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
    // #3060 A-5: 빨간 손가락 안내는 모든 화면에서 끈다 — 글 말풍선·건너뛰기는 그대로
    const finger = await A.p.evaluate(() => {
      const r = document.getElementById('arcade').shadowRoot;
      const gfg = r.querySelector('.gtour .gfg'), cap = r.querySelector('.gtour .gcap'), skip = r.querySelector('.gtour .gskip');
      const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0;
      return { finger: vis(gfg), display: gfg ? getComputedStyle(gfg).display : '', fill: gfg?.querySelector('svg') ? getComputedStyle(gfg.querySelector('svg')).fill : '', cap: vis(cap), skip: vis(skip) };
    });
    assert.equal(finger.finger, false, id + ': 빨간 손가락 안내는 꺼짐 (' + finger.display + ')');
    assert.equal(finger.display, 'none', id + ': 빨간 손가락 display none');
    assert.equal(finger.fill, 'rgb(255, 59, 48)', id + ': 꺼진 것이 빨간 손가락이 맞다');
    assert.equal(finger.cap, true, id + ': 글 말풍선은 그대로');
    assert.equal(finger.skip, true, id + ': 건너뛰기 단추는 그대로');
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

  // 5) 게스트: 둘이서 놀이 카드도 예시 판으로 바로 해 본다 — 로그인 창 없음(#3050)
  const G = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const gp = await G.newPage(); const gerr = []; gp.on('pageerror', (e) => gerr.push(String(e)));
  await G.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  await gp.goto(server.origin + '/v5/door', { waitUntil: 'load' });
  await gp.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await gp.evaluate(() => Arcade.open('duo'));
  await gp.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open] #dialogTitle'), null, { timeout: 10000 });
  const guestDuo = await gp.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return { nick: Store.nick, loginGate: !!r.querySelector('#goLogin'), join: document.getElementById('join').open, title: r.querySelector('#dialogTitle')?.textContent || '', answers: r.querySelectorAll('#panel [data-answer]').length }; });
  assert.equal(guestDuo.nick, '', '게스트는 로그인 전');
  assert.equal(guestDuo.loginGate, false, '게스트에게 로그인 창을 띄우지 않는다');
  assert.equal(guestDuo.join, false, '가입 창도 뜨지 않는다');
  assert.notEqual(guestDuo.title, '로그인', '바로 놀이 예시가 열린다');
  assert.ok(guestDuo.answers >= 1, '예시 판 문제가 보인다');
  assert.deepEqual(gerr, [], '게스트 화면 오류 0');
  await G.close();
  await A.ctx.close(); await B.ctx.close();

});

test('#3000 묶음 F 화면: 감정의 길 축하(네 단계) · 축하 모양 공유 → 게스트가 공유 주소로 보기 → 남의 변경 403 · 비공개·취소 안내 · 깔끔하게 (1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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

// #3034: 2인 방 나가기 안내(새로고침 없이) · 도전 링크는 공유 번호 · 공유 트리에 결과·도전하기·versus · 세 번째 사람 '방이 찼어요' · 대문 첫 클릭 로그인 안내 없음.
test('#3034 화면: 상대가 나가면 남은 사람에 3초 안 안내 · 도전 링크는 공유 번호 · 공유로 연 트리에 결과·도전하기·versus · 세 번째 사람 방이 찼어요 · 대문 첫 클릭 로그인 안내 없음(390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const A = await playMe(browser, server.origin, 'subject-a', 390);
  const B = await playMe(browser, server.origin, 'subject-b', 390);
  await A.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: server.origin }).catch(() => {});

  // 5) 대문에서 저장 불러오기가 늦어도 로그인 상태면 로그인 안내 없이 방을 연다. (메뉴의 둘이서 놀이 러비톡)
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
    // #3060 A-2: 놀이 메뉴에는 열두 놀이만 보인다 — 둘이서 놀이는 러비톡(talk)이 메뉴에 있다.
    [...r.querySelectorAll('#choices button')].find((b) => b.dataset.game === 'talk').click();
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
  // #3061: 두 사람이 찬 방이면 로그아웃 문맥에도 로그인 안내 대신 '방이 찼어요'와 홈으로를 먼저 보여 준다.
  await gp.waitForFunction(() => document.getElementById('arcade')?.shadowRoot?.querySelector('#dialogTitle')?.textContent === '방이 찼어요', null, { timeout: 15000 });
  const gState = await gp.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return { title: r.querySelector('#dialogTitle')?.textContent || '', text: (r.querySelector('#panel')?.textContent || '').replace(/\s+/g, ' '), home: !!r.querySelector('#roomHome'), goLogin: !!r.querySelector('#goLogin') }; });
  assert.equal(gState.title, '방이 찼어요');
  assert.match(gState.text, /이미 두 사람이 있는 방이에요/);
  assert.equal(gState.goLogin, false, '찬 방에는 로그인 안내 단추 대신');
  assert.equal(/로그인하면 저장하고 함께 놀 수 있어요/.test(gState.text), false, '찬 방에는 로그인 안내 대신');
  assert.equal(gState.home, true, '홈으로 단추');
  await gp.locator('#arcade').locator('#roomHome').click();
  await gp.waitForFunction(() => !Arcade.on && location.pathname === '/v5/', null, { timeout: 10000 });
  assert.deepEqual(gerr, [], '게스트 화면 오류 0');
  await G.close();
  await A.p.locator('#arcade').locator('#leaveRoom').click();
  await A.p.waitForFunction(() => !Arcade.on, null, { timeout: 10000 });

  // #3061: 영어 화면의 2인 방(duel) 카드 이름이 번역 키(theMomentHeSmiles·fingerHeart·theMomentOurEyesMet·andOneMore)로 보인다.
  const EN = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'en-US' });
  await EN.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'en'); localStorage.setItem('lt72.theme', 'dark'); } catch {} });
  const ep = await EN.newPage(); const eerr = []; ep.on('pageerror', (e) => eerr.push(String(e)));
  await ep.goto(server.origin + '/auth/login?next=%2Fv5%2F&as=subject-a', { waitUntil: 'load' });
  await ep.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof Arcade === 'object', null, { timeout: 20000 });
  await ep.evaluate(() => { Arcade.shut(); Arcade.open('duel'); });
  await ep.waitForFunction(() => /\/v5\/room\?k=/.test(location.pathname + location.search), null, { timeout: 15000 });
  await ep.waitForTimeout(600); await skipTour(ep); await ep.waitForTimeout(300);
  const enRoom = await ep.evaluate(() => (document.getElementById('arcade')?.shadowRoot?.querySelector('#panel')?.textContent || '').replace(/\s+/g, ' '));
  for (const label of ['The moment he smiles', 'Finger heart', 'The moment our eyes met', 'And one more']) assert.ok(enRoom.includes(label), '영어 방 카드 이름: ' + label + ' / ' + enRoom.slice(0, 180));
  assert.equal(/웃는 순간|손가락 하트|눈 마주친 순간|받고 하나 더/.test(enRoom), false, '영어 방 카드 이름에 한국어 없음');
  assert.deepEqual(eerr, [], '영어 방 화면 오류 0');
  await ep.locator('#arcade').locator('#leaveRoom').click();
  await ep.waitForFunction(() => !Arcade.on, null, { timeout: 10000 });
  await EN.close();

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
  // #3061: 받는 쪽이 도전 링크(&play=1)를 열면 결과·도전하기를 거치지 않고 바로 그 놀이가 열린다.
  await B.p.goto(dareLink, { waitUntil: 'load' });
  await B.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal')?.open, null, { timeout: 20000 });
  await skipTour(B.p);
  await B.p.locator('#arcade').locator('[data-a="0"]').first().waitFor({ timeout: 10000 });
  assert.equal(await B.p.evaluate(() => Arcade.on === true), true, '도전 링크 &play=1 이 놀이를 바로 연다');
  await B.p.evaluate(() => Arcade.shut());
  await B.p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await B.p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && typeof Arcade === 'object', null, { timeout: 20000 });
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

// ================= #3050: 로그인 창 둘째 단추 대비 · 손님 놀이 · 누름 칸 ==========
const install3050 = (ctx) => ctx.addInitScript(() => {
  const parse = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s || '');
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const over = (t, b) => [0, 1, 2].map((i) => t[i] * t[3] + b[i] * (1 - t[3])).concat(1);
  const bgOf = (el) => {
    const stack = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c[3] > 0) stack.push(c);
      if (c && c[3] >= 1) break;
    }
    let out = [255, 255, 255, 1];
    for (let i = stack.length - 1; i >= 0; i -= 1) out = over(stack[i], out);
    return out;
  };
  const lum = (c) => {
    const v = c.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  window.__m3050 = (el, root) => {
    const q = el.getBoundingClientRect(), cs = getComputedStyle(el);
    const x = q.left + q.width / 2, y = q.top + q.height / 2;
    const at = (root || document).elementFromPoint(x, y);
    const back = bgOf(el);
    let fg = parse(cs.color) || [0, 0, 0, 1];
    if (fg[3] < 1) fg = over(fg, back);
    const dialog = el.closest('dialog');
    return {
      w: q.width, h: q.height, left: q.left, right: q.right, top: q.top, bottom: q.bottom,
      text: (el.textContent || '').trim(), color: cs.color, bg: back.slice(0, 3).map(Math.round).join(','),
      ratio: +ratio(fg, back).toFixed(2), opacity: cs.opacity, visibility: cs.visibility, display: cs.display,
      hit: !!at && (at === el || el.contains(at)), hitTag: at ? (at.tagName || '') + (at.id ? '#' + at.id : '') : '',
      centerIn: x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight,
      overflow: document.documentElement.scrollWidth - innerWidth,
      dialogOverflow: dialog ? Math.max(0, dialog.scrollWidth - dialog.clientWidth) : 0
    };
  };
});
const localOnly3050 = (ctx) => ctx.route('**/*', (route) => {
  const u = route.request().url();
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(u) ? route.continue() : route.abort();
});

test('#3050 로그인 창 둘째 단추 대비·누름 칸(놀이 로그인 창·가입 선택 창, 밤·정원 × 1366·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390]) {
    for (const theme of ['dark', 'light']) {
      const tag = theme + ' ' + width;
      // 1) 놀이 로그인 창(방 링크를 손님으로 열 때) 둘째 단추 대비
      const g1 = await page(browser, server.origin, { width, theme });
      await install3050(g1.ctx);
      await localOnly3050(g1.ctx);
      await g1.go('/v5/');
      await g1.p.waitForFunction(() => typeof Store === 'object' && typeof Arcade === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
      await g1.p.evaluate(() => Arcade.room('missingkey'));
      await g1.p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#noLogin'), null, { timeout: 10000 });
      const gate = await g1.p.evaluate(() => { const root = document.getElementById('arcade').shadowRoot; return { open: root.querySelector('#modal').open, title: root.querySelector('#dialogTitle')?.textContent || '', no: __m3050(root.querySelector('#noLogin'), root) }; });
      assert.equal(gate.open, true, tag + ': 로그인 창 열림'); assert.equal(gate.title, '로그인', tag + ': 놀이 로그인 창');
      assert.ok(gate.no.ratio >= 4.5, tag + ': 놀이 로그인 창 둘째 단추 대비 4.5 이상 (' + gate.no.ratio + ', ' + gate.no.color + ' on rgb(' + gate.no.bg + '))');
      assert.ok(gate.no.w >= 44 && gate.no.h >= 44, tag + ': 놀이 로그인 창 둘째 단추 누름 칸 44px 이상 ' + gate.no.w.toFixed(1) + 'x' + gate.no.h.toFixed(1));
      assert.equal(gate.no.hit, true, tag + ': 놀이 로그인 창 둘째 단추 가운데 자기 자신 ' + gate.no.hitTag);
      assert.ok(gate.no.centerIn && gate.no.overflow <= 1, tag + ': 놀이 로그인 창 넘침 0 ' + gate.no.overflow);
      assert.equal(gate.no.opacity, '1', tag + ': 둘째 단추 보임'); assert.equal(gate.no.visibility, 'visible', tag + ': 둘째 단추 보임'); assert.ok(gate.no.text.length > 0, tag + ': 둘째 단추 글자 있음');
      assert.deepEqual(g1.errors, [], tag + ': 놀이 화면 오류 0');
      await g1.ctx.close();

      // 2) 가입/로그인 선택 창(#join) 둘째 단추 대비
      const g2 = await page(browser, server.origin, { width, theme });
      await install3050(g2.ctx);
      await localOnly3050(g2.ctx);
      await g2.go('/v5/');
      await g2.p.waitForFunction(() => typeof Store === 'object' && Store.nick === '' && document.documentElement.classList.contains('up') && getComputedStyle(document.getElementById('homeLogin')).display !== 'none', null, { timeout: 20000 });
      await g2.p.locator('#homeLogin').click();
      await g2.p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 });
      const join = await g2.p.evaluate(() => { const j = document.getElementById('join'); const b = j.querySelector('.step.who button:nth-child(2)'); return { step: j.dataset.step, title: document.getElementById('joinName').textContent, ...__m3050(b, document) }; });
      assert.equal(join.step, 'who', tag + ': 로그인 창 선택 단계'); assert.equal(join.title, '로그인', tag + ': 로그인 창 제목');
      assert.ok(join.ratio >= 4.5, tag + ': 로그인 창 둘째 단추 대비 4.5 이상 (' + join.ratio + ', ' + join.color + ' on rgb(' + join.bg + '))');
      assert.ok(join.w >= 44 && join.h >= 44, tag + ': 로그인 창 둘째 단추 누름 칸 44px 이상 ' + join.w.toFixed(1) + 'x' + join.h.toFixed(1));
      assert.equal(join.hit, true, tag + ': 로그인 창 둘째 단추 가운데 자기 자신 ' + join.hitTag);
      assert.ok(join.centerIn && join.overflow <= 1 && join.dialogOverflow <= 1, tag + ': 로그인 창 넘침 0 ' + join.overflow + '/' + join.dialogOverflow);
      assert.equal(join.opacity, '1', tag + ': 둘째 단추 보임'); assert.equal(join.visibility, 'visible', tag + ': 둘째 단추 보임'); assert.ok(join.text.length > 0, tag + ': 둘째 단추 글자 있음');
      assert.deepEqual(g2.errors, [], tag + ': 홈 화면 오류 0');
      await g2.ctx.close();

      // 3) 손님 놀이 카드: 390·1366 누름 칸·가운데 자기 자신·넘침 0 (메뉴 개수·카드 모양 그대로)
      const g3 = await page(browser, server.origin, { width, theme });
      await install3050(g3.ctx);
      await localOnly3050(g3.ctx);
      const countsP = g3.p.waitForResponse((r) => r.url().includes('/api/v5/play-counts') && r.request().method() === 'GET').catch(() => {});
      await g3.go('/v5/door');
      await countsP;
      await g3.p.waitForFunction(() => typeof Door === 'object' && typeof Arcade === 'object' && document.documentElement.classList.contains('up') && !!document.getElementById('door')?.shadowRoot?.querySelector('#choices button.choice[data-game="talk"]'), null, { timeout: 20000 });
      await g3.p.waitForTimeout(200);
      const card = await g3.p.evaluate(async () => {
        const root = document.getElementById('door').shadowRoot;
        const btn = root.querySelector('#choices button.choice[data-game="talk"]');
        btn.scrollIntoView({ block: 'center', inline: 'center' });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return { ...__m3050(btn, root), count: root.querySelectorAll('#choices button.choice').length, cls: btn.className };
      });
      assert.equal(card.count, 12, tag + ': 놀이 메뉴 열두 놀이(#3060 A-2)');
      assert.equal(card.cls, 'choice', tag + ': 놀이 카드 모양 클래스 그대로');
      assert.ok(card.w >= 44 && card.h >= 44, tag + ': 놀이 카드 누름 칸 44px 이상 ' + card.w.toFixed(1) + 'x' + card.h.toFixed(1));
      assert.equal(card.hit, true, tag + ': 놀이 카드 가운데 elementFromPoint 자기 자신(카드 안) ' + card.hitTag);
      assert.ok(card.centerIn && card.left >= -1 && card.right <= width + 1, tag + ': 놀이 카드가 화면 안');
      assert.ok(card.overflow <= 1, tag + ': 대문 가로 넘침 0 ' + card.overflow);
      assert.deepEqual(g3.errors, [], tag + ': 손님 대문 오류 0');
      await g3.ctx.close();
    }
  }
});

test('#3050 손님 놀이: 놀이 카드 3개를 로그인 창 없이 끝까지 하고, 심기를 누르면 로그인 창이 뜬다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const pg = await page(browser, server.origin, { width: 390, theme: 'dark' });
  const { ctx, p, errors, go } = pg;
  await localOnly3050(ctx);
  for (const id of ['talk', 'duo', 'duel']) {
    await go('/v5/door');
    await p.waitForFunction(() => typeof Store === 'object' && typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    if (id === 'talk') {
      await p.waitForFunction((id) => !!document.getElementById('door')?.shadowRoot?.querySelector('#choices button.choice[data-game="' + id + '"]'), id, { timeout: 10000 });
    }
    await p.evaluate(() => {
      const root = document.getElementById('arcade').shadowRoot;
      window.__loginSeen3050 = false;
      const check = () => { if (root.querySelector('#goLogin') || document.getElementById('join').open) window.__loginSeen3050 = true; };
      new MutationObserver(check).observe(root, { childList: true, subtree: true });
      new MutationObserver(check).observe(document.getElementById('join'), { attributes: true, attributeFilter: ['open'] });
    });
    // #3060 A-2: duo·duel 은 메뉴에서 숨은 열여덟에 든다(옛 트리·공유 링크로는 그대로 열린다) — 메뉴 카드 대신 바로 열어 손님 판을 본다.
    await p.evaluate((id) => {
      if (id === 'talk') document.getElementById('door').shadowRoot.querySelector('#choices button.choice[data-game="talk"]').click();
      else Arcade.open(id);
    }, id);
    await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open] #dialogTitle'), null, { timeout: 15000 });
    const opened = await p.evaluate(() => { const root = document.getElementById('arcade').shadowRoot; return { nick: Store.nick, title: root.querySelector('#dialogTitle')?.textContent || '', answers: root.querySelectorAll('#panel [data-answer]').length, gate: !!root.querySelector('#goLogin'), join: document.getElementById('join').open, text: root.querySelector('#panel')?.textContent || '' }; });
    assert.equal(opened.nick, '', id + ': 손님');
    assert.notEqual(opened.title, '로그인', id + ': 놀이 카드가 로그인 창이 아니라 예시 판을 연다');
    assert.equal(opened.gate, false, id + ': 로그인 창 0'); assert.equal(opened.join, false, id + ': 로그인 창 0(가입 창)');
    assert.ok(opened.answers >= 1, id + ': 예시 판 문제가 보인다');
    assert.ok(!/undefined|\bnull\b|NaN/.test(opened.text), id + ': 글자 이상 없음');
    let turns = 0;
    for (let i = 0; i < 10; i += 1) {
      if (await p.evaluate(() => location.pathname === '/v5/result')) break;
      const step = await p.evaluate(() => { const root = document.getElementById('arcade').shadowRoot; return { open: !!root.querySelector('#modal[open]'), n: root.querySelectorAll('#panel [data-answer]').length, gate: !!root.querySelector('#goLogin') }; });
      assert.equal(step.gate, false, id + ': 진행 중 로그인 창 0');
      if (!step.open || !step.n) break;
      await p.evaluate(() => { const root = document.getElementById('arcade').shadowRoot; const bs = [...root.querySelectorAll('#panel [data-answer]')]; bs[bs.length - 1].click(); });
      turns += 1;
      await p.waitForTimeout(120);
    }
    await p.waitForFunction(() => location.pathname === '/v5/result', null, { timeout: 10000 });
    const done = await p.evaluate(() => ({ path: location.pathname, loginSeen: window.__loginSeen3050, join: document.getElementById('join').open, plantShown: !document.getElementById('treePlant').hidden, nick: Store.nick }));
    assert.ok(turns >= 3, id + ': 예시 판을 끝까지 진행 (' + turns + '번 누름)');
    assert.equal(done.path, '/v5/result', id + ': 결과 화면');
    assert.equal(done.loginSeen, false, id + ': 처음부터 끝까지 로그인 창 0');
    assert.equal(done.join, false, id + ': 가입 창 0');
    assert.equal(done.plantShown, true, id + ': 결과 화면에 심기 단추');
    assert.equal(done.nick, '', id + ': 손님 유지');
  }
  // 결과 화면에서 심기를 누르면 로그인 창이 뜬다.
  await p.locator('#treePlant').click();
  await p.waitForFunction(() => document.getElementById('join')?.open === true, null, { timeout: 5000 });
  const plant = await p.evaluate(() => { const j = document.getElementById('join'); const b = j.querySelector('.step.who button:nth-child(2)'); const q = b.getBoundingClientRect(); return { open: j.open, name: document.getElementById('joinName').textContent, step: j.dataset.step, who: j.querySelectorAll('[data-who]').length, path: location.pathname, nick: Store.nick, secondW: q.width, secondH: q.height }; });
  assert.equal(plant.open, true, '심기 누르면 로그인 창');
  assert.equal(plant.name, '내 공간에 심기', '심기 로그인 창 제목');
  assert.equal(plant.step, 'who', '심기 로그인 창 선택 단계');
  assert.equal(plant.who, 2, '로그인 방법 두 가지');
  assert.equal(plant.path, '/v5/result', '결과 화면에 머문다');
  assert.equal(plant.nick, '', '아직 손님');
  assert.ok(plant.secondW >= 44 && plant.secondH >= 44, '심기 로그인 창 둘째 단추 누름 칸 44px 이상 ' + plant.secondW.toFixed(1) + 'x' + plant.secondH.toFixed(1));
  assert.deepEqual(errors, [], '손님 놀이 화면 오류 0');
  await ctx.close();
});

// #3044 후속: 영상 재생 실패(유튜브가 임베드를 거절: onError 150) 조건에서 놀이(뭐야, 이 사람?) 대진 영상.
// 유튜브 IFrame API 대역(tests/helpers/v5-server-2840.mjs)이 onError 를 보내게 해 로컬에서도 CI 와 같은 조건을 만든다.
test('#3044 후속 영상 재생 실패 조건(놀이): 대진 영상이 거절돼도 정지 그림과 답 단추로 다음 화면까지 이어진다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await playMe(browser, server.origin, 'subject-a', 1366);
  const { p } = dev;
  await p.evaluate(() => { const yt = (window.__yt = window.__yt || {}); yt.fail = true; yt.failCode = 150; });
  await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); });
  await p.waitForTimeout(650);
  await skipTour(p);
  await p.locator('#arcade').locator('.askPlay').click();
  await p.locator('#arcade').locator('[data-a="3"]').waitFor({ timeout: 10000 });
  await p.waitForTimeout(700);
  await p.locator('#arcade').locator('[data-a="3"]').click();
  await p.locator('#arcade').locator('#discTitle').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#arcade').locator('#discTitle').isVisible(), true, '놀이: 재생이 막혀도 다음 화면으로 이어진다');
  await p.locator('#arcade').locator('#discCancel').click();
  await p.evaluate(() => Arcade.shut());
  assert.deepEqual(dev.errors, [], '놀이: 재생 실패 조건 페이지 오류 0');
  await dev.ctx.close();
});

test('#3067 놀이 결과: 제목·예문은 화면 언어(입덕 부정기→In denial/En negación·예문도 다섯 말 사전)로 읽는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); });
  const playDeny = async (lang) => {
    const dev = await langPage(browser, server.origin, lang);
    const { p } = dev;
    await p.evaluate(() => Arcade.open('deny'));
    await p.waitForFunction(() => { const m = document.querySelector('#arcade')?.shadowRoot?.querySelector('#modal'); return !!(m && m.open); }, null, { timeout: 20000 });
    // 'Lo admito / I admit it' 쪽을 누르면 한 판이 끝난다(음수 아니면 바로 결과).
    await p.evaluate(() => { document.getElementById('arcade').shadowRoot.querySelector('[data-answer="1"]')?.click(); });
    await p.waitForFunction(() => location.pathname === '/v5/result' && typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treePage').hidden, null, { timeout: 20000 });
    const st = await p.evaluate(() => ({
      name: document.getElementById('treeName').textContent,
      title: document.title,
      notes: (TreePage.tree?.moments || []).map((m) => m.note),
      fallback: [...(globalThis.LT_LANG_FALLBACK_USED || [])]
    }));
    await dev.ctx.close();
    return st;
  };
  const en = await playDeny('en');
  assert.equal(en.name, 'In denial', '영어 화면에서는 결과 제목도 영어다');
  assert.equal(en.title, 'In denial');
  assert.equal(en.notes.length >= 1, true, '결과 트리에 예문 순간이 있다');
  // #790 번역 묶음: 예문 다섯도 영어 사전에 채워져 ko 대체(번역 대기)가 아니다.
  assert.ok(en.notes.includes("He's an old actor"), '영어 화면의 예문은 영어 사전 문구다: ' + JSON.stringify(en.notes));
  assert.equal(en.fallback.includes('옛날 배우잖아'), false, '영어 화면에 ko 예문 대체가 없다: ' + JSON.stringify(en.fallback.slice(0, 8)));
  const es = await playDeny('es');
  assert.equal(es.name, 'En negación', '스페인어 화면에서는 En negación');
  assert.ok(es.notes.includes('Es un actor de antes'), '스페인어 화면의 예문은 스페인어 사전 문구다: ' + JSON.stringify(es.notes));
  const ko = await playDeny('ko');
  assert.equal(ko.name, '입덕 부정기', '한국어 화면은 그대로');
  assert.ok(ko.notes.includes('옛날 배우잖아'), '한국어 화면의 예문은 사전 문구 그대로: ' + JSON.stringify(ko.notes));
  assert.equal(ko.fallback.includes('옛날 배우잖아'), false, '한국어 화면에서는 대체 글(번역 대기)이 아니다');
});

// #3075: 릴·놀이·담기 창 재생기 — 유튜브 재생기는 Tab 순서에서 빠지고, 재생·멈춤은 우리 단추로 다루며,
// 마우스로 재생기를 눌러도 다음 Tab 은 우리 화면으로 돌아온다.
test('#3075 릴·놀이·담기 창 재생기: 유튜브 재생기는 Tab 순서에서 빠지고 우리 재생 단추로 돌아온다(1366)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await playMe(browser, server.origin, 'subject-a', 1366);
  const { p } = dev;
  await p.evaluate(() => account.save({ name: 'Play Focus', skin: 'mind', moments: [
    { momentKey: 'pf-m-1', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: 'first', memo: '', shape: '하트', vertical: false, videoTitle: '' }
  ] }));
  const deep = () => p.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a?.id || a?.tagName || ''; });
  // 1) 릴
  await p.goto(server.origin + '/v5/moments', { waitUntil: 'load' });
  await p.waitForFunction(() => { const r = document.getElementById('reel'); return r && !r.hidden && !!document.querySelector('#rlSlot iframe'); }, null, { timeout: 20000 });
  await p.waitForTimeout(300);
  const reel = await p.evaluate(() => ({ tab: document.querySelector('#rlSlot iframe').getAttribute('tabindex'), label: document.getElementById('rl_play').getAttribute('aria-label'), pressed: document.getElementById('rl_play').getAttribute('aria-pressed') }));
  assert.equal(reel.tab, '-1', '릴: 재생기는 Tab 순서에서 뺀다');
  assert.equal(reel.pressed, 'true', '릴: 재생 단추가 재생 중을 보인다');
  await p.locator('#rl_play').click();
  await p.waitForFunction(() => document.getElementById('rl_play').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
  await p.locator('#rl_play').click();
  await p.waitForFunction(() => document.getElementById('rl_play').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  const rb = await p.locator('#rlSlot iframe').boundingBox();
  await p.mouse.click(rb.x + rb.width / 2, rb.y + rb.height / 2);
  await p.waitForFunction(() => document.activeElement?.id === 'rl_play', null, { timeout: 5000 });
  await p.evaluate(() => document.getElementById('rl_play').focus());
  const rseq = [];
  for (let i = 0; i < 8; i += 1) { await p.keyboard.press('Tab'); rseq.push(await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || '')); }
  assert.ok(!rseq.includes('IFRAME'), '릴: Tab이 재생기 안으로 들어가지 않는다 — ' + JSON.stringify(rseq));
  // 2) 놀이
  await p.goto(server.origin + '/v5/', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Arcade === 'object' && typeof Door === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await p.evaluate(() => { Arcade.shut(); Arcade.open('first'); });
  await p.waitForTimeout(800);
  await p.evaluate(() => { const s = document.getElementById('arcade').shadowRoot.querySelector('.gtour .gskip'); if (s) s.click(); });
  await p.waitForTimeout(600);
  const arc = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; return { tab: r.querySelector('.screen iframe')?.getAttribute('tabindex'), pressed: r.querySelector('#filmPlay')?.getAttribute('aria-pressed'), exit: !!r.querySelector('.exit') }; });
  assert.equal(arc.tab, '-1', '놀이: 재생기는 Tab 순서에서 뺀다');
  assert.equal(arc.pressed, 'true', '놀이: 재생 단추가 재생 중을 보인다');
  assert.ok(arc.exit, '놀이: 닫기 단추가 있다');
  await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#filmPlay').click());
  await p.waitForFunction(() => document.getElementById('arcade').shadowRoot.querySelector('#filmPlay').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
  await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#filmPlay').click());
  await p.waitForFunction(() => document.getElementById('arcade').shadowRoot.querySelector('#filmPlay').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  const ab = await p.evaluate(() => { const f = document.getElementById('arcade').shadowRoot.querySelector('.screen iframe'); const r = f.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await p.mouse.click(ab.x, ab.y);
  await p.waitForFunction(() => document.getElementById('arcade').shadowRoot.activeElement?.id === 'filmPlay', null, { timeout: 5000 });
  await p.keyboard.press('Tab');
  assert.notEqual(await deep(), 'IFRAME', '놀이: 마우스로 재생기를 누른 뒤 Tab이 재생기 안에 머물지 않는다');
  // 3) 담기 창(작은 창)
  await p.evaluate(() => Arcade.shut());
  await p.evaluate((id) => Composer.open({ url: 'https://www.youtube.com/watch?v=' + id }), VIDEO);
  await p.waitForFunction(() => !document.getElementById('composer').hidden && !!document.querySelector('#screen iframe') && !document.getElementById('composePlay').hidden, null, { timeout: 15000 });
  await p.waitForTimeout(600);
  const cmp = await p.evaluate(() => ({ tab: document.querySelector('#screen iframe').getAttribute('tabindex'), pressed: document.getElementById('composePlay').getAttribute('aria-pressed'), exit: !!document.getElementById('close') }));
  assert.equal(cmp.tab, '-1', '담기 창: 재생기는 Tab 순서에서 뺀다');
  assert.equal(cmp.pressed, 'true', '담기 창: 재생 단추가 재생 중을 보인다');
  assert.ok(cmp.exit, '담기 창: 닫기 단추가 있다');
  await p.locator('#composePlay').click();
  await p.waitForFunction(() => document.getElementById('composePlay').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
  const cb = await p.locator('#screen iframe').first().boundingBox();
  await p.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
  await p.waitForFunction(() => document.activeElement?.id === 'composePlay', null, { timeout: 5000 });
  await p.keyboard.press('Tab');
  assert.notEqual(await deep(), 'IFRAME', '담기 창: 마우스로 재생기를 누른 뒤 Tab이 재생기 안에 머물지 않는다');
  assert.deepEqual(dev.errors, [], '릴·놀이·담기 창 재생기 시험 페이지 오류 0');
  await dev.ctx.close();
});

// ---------- #3094 5.1 북마크 가져오기 ----------
for (const width of [1366, 390]) test('#3094 5.1 북마크 가져오기 ' + width + ': 고르기 → 방법 → 다 담았어요, 다시 넣으면 새 것만 잇고 같은 이름은 나뉜다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors, ctx } = await bringPage(browser, server, { width }), sent = [];
  ctx.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.postData() || ''); });
  const audit = async (where) => assert.deepEqual(await bringAudit(p), [], width + ' ' + where);
  await p.locator('#bringGo').click();
  await audit('파일 고르기');
  await p.locator('#bring input[type=file]').setInputFiles({ name: 'a.html', mimeType: 'text/html', buffer: Buffer.from('<p>hi</p>') });
  await p.locator('#bring .brWhy:not([hidden])').waitFor();
  assert.match(await bringText(p), /북마크 파일이 아니에요/);
  // 끌어다 놓기로 넣는다
  const folders = [[['251103 웃음'], ...span(1, 8)], [['무대', '251110 앵콜'], ...span(20, 25)], [['무대'], ...span(30, 33)], [['하나뿐'], 40]];
  const first = bookmarkFile('chrome', folders, '<DT><A HREF="https://www.tiktok.com/@made/video/7300000000000000001">지어낸 틱톡</A>\n<DT><A HREF="https://private.example/only-mine">다른 주소</A>\n');
  await p.evaluate(({ name, text }) => { const d = new DataTransfer(); d.items.add(new File([text], name, { type: 'text/html' })); document.getElementById('bring').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, { name: first.name, text: first.buffer.toString('utf8') });
  await p.locator('#bring .brList .brItem').first().waitFor();
  assert.match(await bringText(p), /틱톡 1개는 아직 담을 수 없어요/);
  assert.equal(await p.locator('#bring .brItem').count(), 3);
  await p.locator('#bring .brFind').fill('앵콜');
  await p.waitForFunction(() => document.querySelector('#bring .brTxt b')?.textContent.includes('앵콜'));
  await p.locator('#bring .brFind').fill('');
  await p.waitForFunction(() => document.querySelectorAll('#bring .brItem').length === 3);
  for (let i = 0; i < 3; i += 1) await p.locator('#bring .brChk[aria-pressed=false]').first().click();
  await p.locator('#bring .brOpen', { hasText: '무대' }).click();
  await audit('순간 고르기');
  await p.waitForFunction(() => [...document.querySelectorAll('#bring .brStack img')].every((i) => i.complete && i.naturalWidth > 0));
  if (process.env.LT_BRING_SHOTS) await p.screenshot({ path: process.env.LT_BRING_SHOTS + '/pick-' + width + '.png' });
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brWays').waitFor();
  await audit('방법');
  assert.deepEqual(await p.locator('#bring .brNames input').evaluateAll((a) => a.map((i) => i.value)), ['웃음', '무대', '하나뿐']);
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  await audit('다 담았어요');
  if (process.env.LT_BRING_SHOTS) await p.screenshot({ path: process.env.LT_BRING_SHOTS + '/done-' + width + '.png' });
  let trees = await serverTrees(server);
  assert.deepEqual(trees.map((x) => [x.title, x.moments.length]).sort(), [['무대', 10], ['웃음', 8], ['하나뿐', 1]]);
  const laugh = trees.find((x) => x.title === '웃음');
  assert.ok(laugh.moments.every((m, i) => m.importedFrom === 'bookmark' && m.date.startsWith('2023-11') && m.url.endsWith(bringId(i + 1))), '북마크한 날과 차례');
  for (const x of trees) assert.equal((await (await fetch(server.origin + '/api/trees/' + x.id + '/visibility', { headers: { cookie: 'lt5test=subject-a' } })).json()).visibility, 'private', '나만 보기');
  await p.locator('#bring .brCard:not([disabled])').first().waitFor();
  const memos = await p.evaluate(() => Store.trees.flatMap((x) => x.moments.map((m) => m.memo)).filter(Boolean).sort());
  assert.deepEqual(memos, ['무대', '앵콜', '웃음', '하나뿐']);
  assert.equal(/private\.example|tiktok|NETSCAPE|북마크바/.test(sent.join('')), false, '다른 주소와 파일 내용은 보내지 않는다');
  await p.locator('#bring .brGo').click();
  await p.waitForFunction(() => !document.getElementById('bring').open && location.pathname === '/v51/space');
  // 같은 북마크에 셋을 더해 다시 넣는다(엣지 모양): 새 것만 이어 담는다
  const again = [[['251103 웃음'], ...span(1, 10)], ...folders.slice(1, 3), [['하나뿐'], 40, 41]];
  await giveFile(p, bookmarkFile('edge', again));
  assert.equal((await p.locator('#bring .brGo').textContent()).trim(), '새 영상 3개 이어 담기');
  await audit('이어 담기');
  if (process.env.LT_BRING_SHOTS) await p.screenshot({ path: process.env.LT_BRING_SHOTS + '/more-' + width + '.png' });
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  trees = await serverTrees(server);
  assert.deepEqual(trees.map((x) => [x.title, x.moments.length]).sort(), [['무대', 10], ['웃음', 10], ['하나뿐', 2]], '트리 수는 그대로');
  await p.locator('#bring .brGo').click();
  // 새 트리로 따로: 이름이 겹치지 않는다. 새 묶음이 하나면 방법을 묻지 않고 바로 만든다(파이어폭스 모양)
  await giveFile(p, bookmarkFile('firefox', [[['251103 웃음'], ...span(1, 12)]]));
  await p.locator('#bring .brKin button').click();
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  trees = await serverTrees(server);
  assert.deepEqual(trees.map((x) => [x.title, x.moments.length]).sort(), [['무대', 10], ['웃음 2', 12], ['웃음', 10], ['하나뿐', 2]]);
  assert.deepEqual(errors, []);
});

test('#3094 5.1 북마크 가져오기: 담다가 끊기면 어디까지 담겼는지 알리고 이어 담는다 · 한도에 걸리면 기다린다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, ctx } = await bringPage(browser, server, { width: 390 }), plan = ['ok', 'limit', 'ok', 'cut', 'cut', 'cut', 'cut'];
  await ctx.route('**/api/workspace', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const next = plan.shift();
    if (next === 'limit') return route.fulfill({ status: 429, headers: { 'retry-after': '1' }, contentType: 'application/json', body: '{"error":{"code":"rate_limited"}}' });
    return next === 'cut' ? route.abort() : route.continue();
  });
  await giveFile(p, bookmarkFile('chrome', [[['긴 모음'], ...span(1, 1300)]]));
  await p.locator('#bring .brGo').click();
  await p.waitForFunction(() => /이 파일|골라|트리로 담기|선택/.test(document.getElementById('bring').innerText));
  if (await p.locator('#bring .brList').count()) await p.locator('#bring .brGo').click();
  await p.waitForFunction(() => /잠깐 쉬었다가/.test(document.getElementById('bring').innerText), null, { timeout: 20000 });
  await p.waitForFunction(() => /1,300개 중 1,000개까지 담겼어요/.test(document.getElementById('bring').innerText), null, { timeout: 40000 });
  assert.deepEqual(await bringAudit(p), []);
  assert.equal((await serverTrees(server))[0].moments.length, 1000);
  await p.keyboard.press('Escape');
  await p.locator('#bringGo').click();
  await p.locator('#bring .brGo').click();   // 닫았다 열어도 이어서 담을 수 있다
  await p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  const trees = await serverTrees(server);
  assert.deepEqual([trees.length, trees[0].moments.length, new Set(trees[0].moments.map((m) => m.url)).size], [1, 1300, 1300]);
  await ctx.close();
});

// 여섯 말 × 360·390·1366 에서 북마크의 모든 단계: 파일 고르기 · 읽지 못한 파일 · 좋아한 해 · 고르기(펼침) · 담는 방법 셋 · 멈춤 · 다 담음.
// #3115: 4.1 · 5 · 5.1 이 서로 오가는 통로. 실제로 눌러서 여섯 방향을 다 지나며, 같은 트리·같은 순간·같은 말로 열리는지 본다.
const PASS_MOMENTS = (n) => [1, 2].map((i) => ({ momentKey: n + '-pass-000' + i, id: 'dQw4w9WgXcQ', start: i, hit: i + 1, end: i + 6, whole: false, out: false, note: n + ' ' + i, memo: '', shape: '하트', vertical: false, videoTitle: '영상' }));
const PASS_BASE = { 41: '/v41/', 5: '/v5/', 51: '/v51/' };
// 지금 판에서 다른 판으로 간다. 두 번 안에 닿아야 하고, 마지막으로 누르는 칸은 44px 이상이어야 한다.
async function passTo(p, ver, tag) {
  const direct = p.locator(`#homeTop .verSwitch a[data-ver="${ver}"]`), opener = p.locator('#version-open, #homeTop .verOpen').first();
  let link = direct;
  if (!(await direct.isVisible().catch(() => false))) { await opener.click({ timeout: 15000 }); link = p.locator(`#version-panel a[data-ver="${ver}"], #verSheet a[data-ver="${ver}"]`); }
  await link.waitFor({ timeout: 10000 });
  const box = await link.evaluate((a) => {
    const r = a.getBoundingClientRect(), hit = (dy) => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2 + dy); return e === a || a.contains(e); };
    return { w: Math.round(r.width), h: hit(-21) && hit(21) ? 44 : Math.round(r.height), now: a.parentElement.querySelectorAll('[aria-current=page]').length };
  });
  assert.ok(box.w >= 44 && box.h >= 44 && box.now === 1, tag + ' 누름 칸·지금 판 표시 ' + JSON.stringify(box));
  await Promise.all([p.waitForURL((u) => u.pathname.startsWith(PASS_BASE[ver]), { timeout: 20000 }), link.click()]);
}
async function passSeen(p, ver, { key, moment, lang }, tag) {
  if (ver === '41') await p.waitForFunction(([key, moment]) => window.LT41?.tree?.id === key && window.LT41.momentId === moment, [key, moment], { timeout: 20000 }).catch(async () => assert.fail(tag + ' 4.1 에서 같은 트리·순간이 열린다 ' + await p.evaluate(() => location.hash + ' ' + window.LT41?.tree?.id + ' ' + window.LT41?.momentId)));
  else await p.waitForFunction(([key, moment]) => typeof TreePage === 'object' && TreePage.tree?.key === key && TreePage.now?.momentKey === moment && !document.getElementById('treePage').hidden, [key, moment], { timeout: 20000 });
  assert.equal(await p.evaluate(() => document.documentElement.lang.slice(0, 2)), lang, tag + ' 말이 이어진다');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, tag + ' 가로 넘침 0');
}
test('#3115 통로: 4.1 · 5 · 5.1 여섯 방향(손님·회원 × 390·1440)에서 같은 트리·순간·말이 이어지고, 비공개 트리는 드러나지 않으며, 저장하지 않은 글은 먼저 묻는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const SHARE = 'share' + 'P'.repeat(20), SECRET = '남의 비밀 트리';
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const b = await device(browser, server.origin, { as: 'subject-b' });
  const [openKey, hidden] = await b.p.evaluate(async ([m, s, secret]) => [(await account.save({ name: '남의 공개 트리', skin: 'mind', moments: m })).key, (await account.save({ name: secret, skin: 'mind', moments: s })).key], [PASS_MOMENTS('b'), PASS_MOMENTS('s'), SECRET]);
  await server.publish({ subjectId: 'subject-b', treeId: openKey, shareId: SHARE });
  await b.ctx.close();
  const quiet = (p) => p.evaluate(() => localStorage.setItem('lt72.brandHintSeen', '1'));
  const ROUND = ['5', '51', '41', '51', '5', '41'];   // 4.1→5→5.1→4.1→5.1→5→4.1
  for (const width of [390, 1440]) for (const who of ['guest', 'member']) {
    const lang = width === 390 ? 'ko' : 'ja';
    let dev;
    if (who === 'member') dev = await device(browser, server.origin, { width });
    else {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: 844 }, reducedMotion: 'reduce' }), p = await ctx.newPage(), errors = [];
      p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await p.goto(server.origin + '/v5/?lang=' + lang); dev = { ctx, p, errors };
    }
    const { p } = dev; await quiet(p);
    if (who === 'member') p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    const spots = [{ who: '남의 공개 트리', key: SHARE, moment: 'b-pass-0002', url: '/v41/?lang=' + lang + '#visit/' + SHARE + '/book?moment=b-pass-0002' }];
    if (who === 'member') {
      const key = await p.evaluate(async (m) => (await account.save({ name: '내 트리', skin: 'mind', moments: m })).key, PASS_MOMENTS('a'));
      spots.push({ who: '내 트리', key, moment: 'a-pass-0002', url: '/v41/?account=1&lang=' + lang + '#my/tree?tree=' + key + '&moment=a-pass-0002' });
    }
    for (const spot of spots) {
      const at = { ...spot, lang }, tag = [width, who, spot.who].join(' ');
      await p.goto('about:blank'); await p.goto(server.origin + spot.url);
      await passSeen(p, '41', at, tag + ' 시작');
      let from = '41';
      for (const to of ROUND) { const step = tag + ' ' + from + '→' + to; await passTo(p, to, step); await passSeen(p, to, at, step); from = to; }
      // 뒤로 가기: 방금 보던 판의 같은 트리·순간으로 돌아온다.
      await p.goBack(); await p.waitForURL((u) => u.pathname.startsWith('/v5/'), { timeout: 20000 }); await passSeen(p, '5', at, tag + ' 뒤로');
    }
    // 비공개 트리: 없는 트리와 똑같이 보이고, 판을 바꿔도 이름이 나오지 않는다.
    if (width === 390) {
      const said = async (key) => {
        await p.goto(server.origin + '/v51/tree?t=' + key + '&lang=ko'); await p.waitForTimeout(1200);
        const out = [await p.evaluate(() => document.body.innerText)];
        for (const ver of ['5', '41']) { await p.goto(server.origin + await p.evaluate((v) => Ver.href(v), ver)); await p.waitForTimeout(1500); out.push(await p.evaluate(() => document.body.innerText)); if (ver === '5') assert.ok(await p.evaluate(() => typeof Ver === 'object')); }
        return out;
      };
      const mine = await said(hidden), none = await said('nosuchtree0');
      assert.ok(!mine.join('\n').includes(SECRET), who + ' 비공개 트리 이름 0');
      assert.deepEqual(mine.map((s) => s.replace(/\s+/g, ' ')), none.map((s) => s.replace(/\s+/g, ' ')), who + ' 비공개 트리와 없는 트리의 화면이 같다');
    }
    const own = dev.errors.filter((e) => !/Failed to load resource/.test(e));   // 없는 트리를 물은 404·403 기록만 뺀다
    assert.deepEqual(own, [], width + ' ' + who + ' 콘솔 오류 0');
    if (who === 'member' && width === 390) {
      // 저장하지 않은 댓글이 있으면 먼저 묻는다: 취소하면 글이 남고, 그래도 가기를 누르면 간다.
      await p.goto(server.origin + '/v51/tree?t=' + SHARE + '&m=b-pass-0002&lang=ko'); await passSeen(p, '51', { key: SHARE, moment: 'b-pass-0002', lang: 'ko' }, '묻기');
      await p.evaluate(() => { const i = document.getElementById('sayText'); i.scrollIntoView(); }); await p.locator('#sayText').fill('아직 안 보낸 글');
      await p.locator('#treeTop a[data-to41]').click(); await p.locator('#ask[open]').waitFor({ timeout: 5000 });
      assert.match(await p.locator('#askText').innerText(), /저장하지 않은 글/);
      await p.locator('#askNo').click();
      assert.deepEqual(await p.evaluate(() => [location.pathname, document.getElementById('sayText').value]), ['/v51/tree', '아직 안 보낸 글']);
      await p.locator('#treeTop a[data-to41]').click(); await p.locator('#askYes').click();
      await p.waitForURL((u) => u.pathname === '/v41/', { timeout: 20000 });
      // 첫 방문 말풍선이 판 단추를 덮는 동안에도 내 메뉴에서 두 번 안에 다른 두 판으로 간다.
      await p.goto(server.origin + '/v51/?lang=ko'); await p.evaluate(() => localStorage.removeItem('lt72.brandHintSeen')); await p.reload(); await p.locator('#brandHint').waitFor({ timeout: 10000 });
      await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 });
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#mine :is(a[data-to41],a[data-ver])')].map((a) => [a.getAttribute('href').split('?')[0], a.getBoundingClientRect().height >= 44])), [['/v41/', true], ['/v5/', true]]);
      await p.locator('#mine a[data-ver="5"]').click(); await p.waitForURL((u) => u.pathname.startsWith('/v5/'), { timeout: 20000 });
    }
    // 4.1 판 고르기: 여섯 말 · 밤과 정원에서 넘침 0 · 44px · 지금 판 하나.
    if (who === 'guest') for (const theme of ['night', 'garden']) for (const l of LANGS5) {
      await p.goto('about:blank'); await p.evaluate(() => 0); await p.goto(server.origin + '/v41/?lang=' + l + '#home'); await p.locator('#version-open').waitFor();
      await p.evaluate((v) => { document.documentElement.dataset.ltTheme = v; }, theme);
      await p.waitForFunction((v) => document.documentElement.lang.startsWith(v), l, { timeout: 15000 });
      const before = await p.locator('#version-open').boundingBox();
      await p.locator('#version-open').click(); await p.locator('#version-panel').waitFor({ timeout: 5000 });
      const got = await p.evaluate(() => {
        const d = document.getElementById('version-panel'), r = d.getBoundingClientRect(), btn = document.getElementById('version-open');
        return { inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, rows: [...d.querySelectorAll('a')].map((a) => [a.dataset.ver, a.scrollWidth <= a.clientWidth, a.getBoundingClientRect().height >= 44, !!a.textContent.trim() && !/shell\./.test(a.textContent), a.getAttribute('aria-current')]), page: document.documentElement.scrollWidth <= innerWidth + 1, btn: btn.scrollWidth <= btn.clientWidth + 1, solid: /^rgb\(/.test(getComputedStyle(d).backgroundColor) };
      });
      assert.deepEqual(got, { inside: true, rows: [['41', true, true, true, 'page'], ['5', true, true, true, null], ['51', true, true, true, null]], page: true, btn: true, solid: true }, [width, theme, l].join(' '));
      assert.deepEqual([Math.round(before.width), before.height], [width === 390 ? 70 : 76, 44], l + ' 단추 폭은 말과 상관없이 같다');
      await p.keyboard.press('Escape'); assert.ok(await p.locator('#version-panel').isHidden(), 'Esc 로 닫힌다');
    }
    await dev.ctx.close();
  }
});

// #3115: 5.1 회원이 4.1 에서만 쓰던 내 권리 셋 — 제재 안내와 이의 신청 · AI 회원 반응 설정 · 안 보기로 한 것 목록.
test('#3115 5.1 내 권리: 제재 다섯 종류 안내·이의 신청(성공·실패·이미 보냄·기다림/받아들임/거절 까닭)·AI 반응 설정 실패 되돌림·안 보기 목록 다시 보기·손님 0·360/390/1366 넘침 0·44px·키보드·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  let failRule = null;
  const server = await startV5Server({ root: SITE, people: [], fail: (path, method) => failRule && failRule(path, method) ? 500 : 0 });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const P = 'lovetree', S = 'subject-a', repo = server.communityRepo;
  const nowIso = () => new Date().toISOString();
  const lift = () => repo.applySanction({ productId: P, subjectId: S, kind: 'lift', actorSubjectId: 'admin', at: nowIso() });
  const apply = async (kind, extra = {}) => {
    await lift();
    return repo.applySanction({ productId: P, subjectId: S, kind, reason: extra.reason || '시험 사유', endsAt: extra.endsAt ?? null, actorSubjectId: 'admin', at: nowIso() });
  };
  const up = async (dev) => {
    await dev.go('/v51/');
    await dev.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof Rights === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  };
  const waitSanction = (p) => p.waitForFunction(() => document.getElementById('rightsDialog')?.open && document.getElementById('rightsDialog').dataset.view === 'sanction' && (!!document.querySelector('#rightsDialog .rtRow') || /받은 제재가 없|불러오지 못/.test(document.getElementById('rightsDialog').innerText || '')), null, { timeout: 10000 });
  const dialogAudit = async (q) => {
    await q.evaluate(() => { const d = document.getElementById('rightsDialog'); if (d) d.scrollTop = 0; });
    await q.mouse.move(0, 0);
    const top = await q.evaluate(auditHitOwners, { within: '#rightsDialog' });
    await q.evaluate(() => { const d = document.getElementById('rightsDialog'); if (d) d.scrollTop = d.scrollHeight; });
    await q.waitForTimeout(60);
    await q.mouse.move(0, 0);
    const bot = await q.evaluate(auditHitOwners, { within: '#rightsDialog' });
    const over = await q.evaluate(() => {
      const d = document.getElementById('rightsDialog'), r = d.getBoundingClientRect(), out = [];
      for (const el of d.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && (b.left < r.left - 1 || b.right > r.right + 1)) out.push(el.tagName + '.' + el.className); }
      return { doc: document.documentElement.scrollWidth - innerWidth, box: d.scrollWidth - d.clientWidth, out: out.slice(0, 5) };
    });
    return { top, bot, over, names: [...new Set([...top.rows, ...bot.rows].map((r) => r.name))] };
  };

  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });

  // 1) 제재 다섯 종류: 5.1 을 열면 무엇이 왜 언제까지 막혔는지 자동으로 알리고 이의 신청 칸을 둔다.
  const FUTURE = '2099-01-02T03:04:00.000Z';
  const EXPECT = {
    warn: { mode: 'warn', title: '경고를 받았어요', label: '경고', screen: false },
    restrict_write: { mode: 'restrict', title: '쓰기가 잠시 제한되어 있어요', label: '쓰기 제한', screen: false },
    suspend: { mode: 'screen', title: '계정이 정지되어 있어요', label: '정지', screen: true },
    suspend_permanent: { mode: 'screen', title: '계정이 영구 정지되었어요', label: '영구 정지', screen: true },
    force_withdraw: { mode: 'screen', title: '운영 정책에 따라 탈퇴 처리되었어요', label: '강제 탈퇴', screen: true }
  };
  for (const kind of Object.keys(EXPECT)) {
    const reason = '사유-' + kind;
    await apply(kind, { reason, endsAt: FUTURE });
    await up(dev);
    await waitSanction(p);
    const info = await p.evaluate(() => {
      const dlg = document.getElementById('rightsDialog'), rows = [...dlg.querySelectorAll('.rtRow')].map((r) => [r.dataset.row, r.querySelector('dt')?.textContent || '', r.querySelector('dd')?.textContent || '']);
      const ta = document.getElementById('rtAppealBody');
      return {
        mode: dlg.dataset.mode, kind: dlg.querySelector('.rtKind')?.textContent || '', title: document.getElementById('rtTitle')?.textContent || '', text: dlg.innerText,
        rows: Object.fromEntries(rows.map(([k, l, v]) => [k, { label: l, value: v }])),
        hasAppeal: !!ta, max: ta?.getAttribute('maxlength') || '', hasClose: !!document.getElementById('rtClose'), hasX: !!dlg.querySelector('.rtX'), hasLogout: !!document.getElementById('rtLogout'), hasSend: !!document.getElementById('rtAppealSend')
      };
    });
    const e = EXPECT[kind];
    assert.equal(info.mode, e.mode, kind + ': 창 모양');
    assert.deepEqual([info.kind, info.title], [e.label, e.title], kind + ': 종류 이름과 제목');
    assert.equal(info.rows.why?.value, reason, kind + ': 사유가 보인다');
    assert.equal(info.rows.why?.label, '사유');
    assert.ok(info.hasAppeal && info.hasSend && info.max === '1000', kind + ': 이의 신청 칸과 1000자 한도');
    if (kind === 'warn') {
      assert.ok(info.rows.what?.value.includes('막힌 것은 없어요'), '경고: 막는 것이 없다고 적는다');
      assert.equal(info.rows.until, undefined, '경고: 기간 칸 없음');
      assert.ok(info.hasClose && info.hasX && !info.hasLogout, '경고: 닫을 수 있는 창');
    } else if (kind === 'restrict_write') {
      assert.ok(info.rows.what?.value.includes('댓글·공감·담기') && info.rows.what?.value.includes('공유 만들기'), '쓰기 제한: 막는 것');
      assert.ok(info.rows.allowed?.value.includes('둘러보기·감상') && info.rows.allowed?.value.includes('나만 보는 기록 쓰기'), '쓰기 제한: 할 수 있는 것');
      assert.ok(info.rows.until?.value.includes('2099'), '쓰기 제한: 끝나는 때 ' + info.rows.until?.value);
      assert.ok(info.hasClose && info.hasX && !info.hasLogout, '쓰기 제한: 닫을 수 있는 창');
    } else {
      assert.ok(info.rows.what?.value.includes('모든 쓰기'), kind + ': 막는 것');
      assert.ok(!info.hasClose && !info.hasX && info.hasLogout, kind + ': 닫을 수 없는 안내 화면과 로그아웃');
      if (kind === 'suspend') {
        assert.ok(info.text.includes('정지 중에는 러브트리를 쓸 수 없어요') && info.rows.until?.value.includes('2099'), '정지: 안내와 끝나는 때');
      } else if (kind === 'suspend_permanent') {
        assert.ok(info.text.includes('영구 정지는 끝나는 날이 없어요') && info.rows.until?.value === '끝나는 날 없음', '영구 정지: 끝나는 날 없음');
      } else {
        assert.ok(info.text.includes('계정 자료는') && info.text.includes('지워져요'), '강제 탈퇴: 자료 삭제 안내');
        assert.ok(info.rows.until?.value.includes('보관한 뒤 지워요'), '강제 탈퇴: 보관 기간');
      }
      await p.keyboard.press('Escape');
      await p.waitForTimeout(150);
      assert.equal(await p.evaluate(() => document.getElementById('rightsDialog').open), true, kind + ': Escape 로 닫히지 않는다');
    }
    if (!e.screen) {
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    }
  }

  // 2) 제재가 없으면 자동 창이 없고, 내 메뉴에 [내 자료와 도움] 옆 '내 권리'가 있다.
  await lift();
  await up(dev);
  await p.waitForTimeout(350);
  assert.equal(await p.evaluate(() => document.getElementById('rightsDialog').open), false, '제재가 없으면 자동 안내 없음');
  await p.locator('#meGo').click();
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  const menu = await p.evaluate(() => ({
    headings: [...document.querySelectorAll('#mine .mnG')].map((x) => x.textContent.trim()),
    items: ['rtMenuSanction', 'rtMenuAi', 'rtMenuHides'].map((id) => document.getElementById(id)?.innerText.replace(/\s+/g, ' ').trim() || ''),
    hasMyData: !!document.getElementById('mdExport')
  }));
  assert.ok(menu.headings.includes('내 자료와 도움') && menu.headings.includes('내 권리'), '설정에 내 자료와 도움 옆 내 권리');
  assert.deepEqual(menu.items, ['이의 신청', 'AI 회원의 반응', '안 보기로 한 것'], '내 권리 세 항목');
  assert.ok(menu.hasMyData, '기존 내 자료와 도움은 그대로');
  await p.locator('#rtMenuSanction').click();
  await waitSanction(p);
  assert.ok((await p.locator('#rightsDialog').innerText()).includes('지금은 받은 제재가 없어요.'), '제재 없음 안내');
  await p.locator('#rtClose').click();
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 3) 이의 신청: 1000자 한도 · 실패하면 글이 남음 · 연달아 눌러도 한 번만 · 보냄 뒤 기다림 상태
  await apply('restrict_write', { reason: '제재 사유 테스트', endsAt: FUTURE });
  await up(dev);
  await waitSanction(p);
  assert.equal(await p.locator('#rtAppealBody').getAttribute('maxlength'), '1000');
  await p.locator('#rtAppealBody').fill('가'.repeat(1000));
  assert.equal((await p.locator('#rtAppealBody').inputValue()).length, 1000);
  assert.equal((await p.locator('#rightsDialog .rtCount').innerText()).replace(/\s+/g, ''), '1000/1000자', '이의 신청 글자 수 안내');
  failRule = (path, method) => path === '/api/community/me/sanction/appeal' && method === 'POST';
  await p.locator('#rtAppealBody').fill('  제재가 억울합니다  ');
  await p.locator('#rtAppealSend').click();
  await p.waitForFunction(() => (document.getElementById('rtAppealErr')?.textContent || '').length > 0, null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAppealErr').textContent(), '이의 신청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.', '실패 까닭을 쉬운 말로');
  assert.equal(await p.locator('#rtAppealBody').inputValue(), '  제재가 억울합니다  ', '실패하면 쓴 글이 남는다');
  assert.equal(await p.locator('#rtAppealSend').isEnabled(), true, '실패하면 다시 보낼 수 있다');
  assert.equal((await repo.listAppeals({ productId: P, subjectId: S })).length, 0, '실패하면 신청이 남지 않는다');
  failRule = null;
  const apCalls = () => server.calls.filter((c) => c.path === '/api/community/me/sanction/appeal' && c.method === 'POST').length;
  const beforeSend = apCalls();
  await p.evaluate(() => { const b = document.getElementById('rtAppealSend'); b.click(); b.click(); });
  await p.waitForFunction(() => document.getElementById('rtAppealState')?.dataset.appealState === 'open', null, { timeout: 8000 });
  await p.waitForTimeout(200);
  assert.equal(apCalls(), beforeSend + 1, '두 번 눌러도 한 번만 보낸다');
  const stateOpen = await p.locator('#rtAppealState').innerText();
  assert.ok(stateOpen.includes('기다리는 중'), '보낸 뒤 기다림 상태: ' + stateOpen);
  assert.equal(await p.locator('#rtAppealBody').count(), 0, '이미 보낸 제재에는 글 칸이 없다');
  const appeals = await repo.listAppeals({ productId: P, subjectId: S });
  assert.equal(appeals.length, 1); assert.equal(appeals[0].body, '제재가 억울합니다', '앞뒤 공백을 뺀 글만 보낸다');

  // 4) 이미 보낸 제재에 다시 보내면 이미 보냄 안내와 지금 상태를 보여 준다.
  await lift();
  await apply('restrict_write', { reason: '이미 보냄 시험', endsAt: FUTURE });
  await up(dev);
  await waitSanction(p);
  const active = await repo.currentSanction({ productId: P, subjectId: S });
  const existing = await repo.createAppeal({ productId: P, subjectId: S, sanctionId: active.id, body: '먼저 보낸 이의', at: nowIso() });
  await p.locator('#rtAppealBody').fill('다시 보내 보기');
  await p.locator('#rtAppealSend').click();
  await p.waitForFunction(() => document.getElementById('rtAppealErr')?.textContent === '이 제재에는 이미 이의 신청을 보냈어요.', null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAppealState').getAttribute('data-appeal-state'), 'open', '이미 보냄: 기다림 상태');
  assert.ok((await p.locator('#rtAppealState').innerText()).includes('기다리는 중'));

  // 5) 거절과 까닭 · 받아들임 상태
  await repo.decideAppeal({ productId: P, appealId: existing.id, status: 'rejected', reason: '증거가 부족해요', actorSubjectId: 'admin', at: nowIso() });
  await up(dev);
  await waitSanction(p);
  assert.equal(await p.locator('#rtAppealState').getAttribute('data-appeal-state'), 'rejected');
  assert.equal(await p.locator('#rtAppealState').innerText(), '이의 신청을 거절했어요. 까닭: 증거가 부족해요', '거절과 까닭');
  assert.equal(await p.locator('#rtAppealBody').count(), 0);
  await lift();
  await apply('restrict_write', { reason: '받아들임 시험', endsAt: FUTURE });
  await up(dev);
  await waitSanction(p);
  const active2 = await repo.currentSanction({ productId: P, subjectId: S });
  const appeal2 = await repo.createAppeal({ productId: P, subjectId: S, sanctionId: active2.id, body: '받아 주세요', at: nowIso() });
  await repo.decideAppeal({ productId: P, appealId: appeal2.id, status: 'accepted', reason: '확인 결과 잘못이 없었어요', actorSubjectId: 'admin', at: nowIso() });
  await up(dev);
  await waitSanction(p);
  assert.equal(await p.locator('#rtAppealState').getAttribute('data-appeal-state'), 'accepted');
  assert.ok((await p.locator('#rtAppealState').innerText()).includes('받아들였어요'), '받아들임 상태');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 6) AI 회원의 반응: 같은 뜻의 범위(모두 받기 · 댓글은 빼기), 실패하면 스위치가 원래대로 돌아오고 까닭을 알린다.
  await lift();
  await repo.setAiReactionSettings({ productId: P, subjectId: S, receiveAi: true, scope: 'all' });
  await up(dev);
  await p.locator('#meGo').click();
  await p.locator('#rtMenuAi').click();
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
  const ai0 = await p.evaluate(() => ({
    checked: document.getElementById('rtAiSwitch').getAttribute('aria-checked'), label: document.getElementById('rtAiSwitch').innerText.trim(), role: document.getElementById('rtAiSwitch').getAttribute('role'),
    scopeHidden: document.getElementById('rtAiScope').hidden,
    radios: [...document.querySelectorAll('#rtAiScope [data-scope]')].map((b) => [b.dataset.scope, b.innerText.trim(), b.getAttribute('aria-checked'), b.getAttribute('role')]),
    text: document.getElementById('rightsDialog').innerText
  }));
  assert.deepEqual([ai0.checked, ai0.label, ai0.role, ai0.scopeHidden], ['true', '받음', 'switch', false], 'AI 반응 기본 받음');
  assert.deepEqual(ai0.radios, [['all', '모두 받기', 'true', 'radio'], ['no_comments', '댓글은 빼기', 'false', 'radio']], '4.1 과 같은 두 범위');
  assert.ok(ai0.text.includes('공감·댓글·담기') && ai0.text.includes('이미 받은 AI 댓글은 지우지 않고 숨겨요'), '범위 뜻을 화면에 적는다');
  await p.locator('#rtAiScope [data-scope=no_comments]').click();
  await p.waitForFunction(() => document.querySelector('#rtAiScope [data-scope=no_comments]')?.getAttribute('aria-checked') === 'true', null, { timeout: 8000 });
  assert.equal((await repo.getAiReactionSettings({ productId: P, subjectId: S })).scope, 'no_comments', '댓글은 빼기 저장');
  failRule = (path, method) => path === '/api/community/me/ai-reactions' && method === 'PUT';
  await p.locator('#rtAiSwitch').click();
  await p.waitForFunction(() => (document.getElementById('rtAiErr')?.textContent || '').length > 0, null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAiErr').textContent(), 'AI 회원의 반응 설정을 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.', '스위치 실패 까닭');
  assert.deepEqual([await p.locator('#rtAiSwitch').getAttribute('aria-checked'), (await p.locator('#rtAiSwitch').innerText()).trim()], ['true', '받음'], '실패하면 스위치가 원래대로 돌아온다');
  assert.equal(await p.locator('#rtAiScope').isHidden(), false, '실패하면 범위 칸도 원래대로 보인다');
  assert.deepEqual(await repo.getAiReactionSettings({ productId: P, subjectId: S }), { receiveAi: true, scope: 'no_comments' }, '실패하면 서버 값도 그대로');
  failRule = null;
  await p.locator('#rtAiSwitch').click();
  await p.waitForFunction(() => document.getElementById('rtAiSwitch')?.getAttribute('aria-checked') === 'false', null, { timeout: 8000 });
  assert.deepEqual([(await p.locator('#rtAiSwitch').innerText()).trim(), await p.locator('#rtAiScope').isHidden()], ['안 받음', true], '끄면 안 받음·범위 숨김');
  assert.deepEqual(await repo.getAiReactionSettings({ productId: P, subjectId: S }), { receiveAi: false, scope: 'no_comments' });
  await up(dev);
  await p.locator('#meGo').click();
  await p.locator('#rtMenuAi').click();
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAiSwitch').getAttribute('aria-checked'), 'false', '다시 열어도 안 받음이 남는다');
  await p.locator('#rtAiSwitch').click();
  await p.waitForFunction(() => document.getElementById('rtAiSwitch')?.getAttribute('aria-checked') === 'true', null, { timeout: 8000 });
  await p.locator('#rtAiScope [data-scope=all]').click();
  await p.waitForFunction(() => document.querySelector('#rtAiScope [data-scope=all]')?.getAttribute('aria-checked') === 'true', null, { timeout: 8000 });
  assert.deepEqual(await repo.getAiReactionSettings({ productId: P, subjectId: S }), { receiveAi: true, scope: 'all' });
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 7) 안 보기로 한 것: 트리·순간·댓글·사람을 나눠 보이고 '차단한 러비'와 다르다고 적는다 · 실패하면 남고 다시 보기는 풀린다.
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'tree', itemId: 'hide-tree-1', title: '가린 트리', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'moment', itemId: 'hide-moment-1', title: '가린 순간', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'comment', itemId: 'hide-comment-1', title: '가린 댓글', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'owner', itemId: 'hidden_lovee', title: '', hiddenAt: nowIso() });
  await up(dev);
  await p.evaluate(() => Safe.ready());
  await p.waitForFunction(() => Safe.hidesTree('hide-tree-1') && Safe.hidesMoment('hide-moment-1') && Safe.hidesComment('hide-comment-1') && Safe.hidesWho('hidden_lovee'), null, { timeout: 8000 });
  await p.locator('#meGo').click();
  await p.locator('#rtMenuHides').click();
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog .rtHideRow').length === 4, null, { timeout: 8000 });
  const hidesUi = await p.evaluate(() => {
    const dlg = document.getElementById('rightsDialog'), note = dlg.querySelector('.rtNote')?.textContent || '';
    const groups = [...dlg.querySelectorAll('.rtGroup')].map((g) => ({
      kind: g.dataset.kind, heading: g.querySelector('h3')?.innerText.replace(/\s+/g, ' ').trim() || '',
      rows: [...g.querySelectorAll('.rtHideRow')].map((r) => ({ title: r.querySelector('b')?.textContent || '', button: r.querySelector('button')?.textContent.trim() || '', aria: r.querySelector('button')?.getAttribute('aria-label') || '' }))
    }));
    return { note, groups };
  });
  assert.ok(hidesUi.note.includes('차단한 러비') && hidesUi.note.includes('달라요'), '차단한 러비와 다른 것임을 쉬운 말로');
  assert.deepEqual(hidesUi.groups.map((g) => [g.kind, g.heading]), [['tree', '트리 1'], ['moment', '순간 1'], ['comment', '댓글 1'], ['owner', '사람 1']], '트리·순간·댓글·사람으로 나눠 보인다');
  assert.deepEqual(hidesUi.groups.map((g) => g.rows[0].title), ['가린 트리', '가린 순간', '가린 댓글', '@hidden_lovee']);
  assert.ok(hidesUi.groups.every((g) => g.rows[0].button === '다시 보기' && g.rows[0].aria.includes('다시 보기')), '다시 보기 단추와 읽기 이름');
  failRule = (path, method) => path.startsWith('/api/community/me/viewer-hides/') && method === 'DELETE';
  await p.locator('#rightsDialog li[data-kind="tree"] button').click();
  await p.waitForFunction(() => (document.getElementById('rtHidesErr')?.textContent || '').length > 0, null, { timeout: 8000 });
  assert.equal(await p.locator('#rtHidesErr').textContent(), '다시 보게 하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '다시 보기 실패 까닭');
  assert.equal(await p.locator('#rightsDialog li[data-kind="tree"]').count(), 1, '실패하면 줄이 남는다');
  assert.equal(await p.locator('#rightsDialog li[data-kind="tree"] button').isEnabled(), true, '실패하면 다시 누를 수 있다');
  assert.equal((await repo.listViewerHides({ productId: P, subjectId: S })).length, 4, '실패하면 서버 목록 그대로');
  failRule = null;
  await p.locator('#rightsDialog li[data-kind="tree"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="tree"]'), null, { timeout: 8000 });
  assert.equal(await p.locator('#rtHidesNotice').textContent(), '다시 보게 했어요.');
  assert.equal(await p.evaluate(() => Safe.hidesTree('hide-tree-1')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(트리)');
  await p.locator('#rightsDialog li[data-kind="moment"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="moment"]'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => Safe.hidesMoment('hide-moment-1')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(순간)');
  await p.locator('#rightsDialog li[data-kind="comment"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="comment"]'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => Safe.hidesComment('hide-comment-1')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(댓글)');
  await p.locator('#rightsDialog li[data-kind="owner"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="owner"]'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => Safe.hidesWho('hidden_lovee')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(사람)');
  assert.deepEqual(await repo.listViewerHides({ productId: P, subjectId: S }), [], '서버 목록이 빈다');
  const emptyGroups = await p.evaluate(() => [...document.querySelectorAll('#rightsDialog .rtGroup')].map((g) => [g.dataset.kind, g.querySelectorAll('.rtHideRow').length, g.querySelector('.rtEmpty')?.textContent || '']));
  assert.deepEqual(emptyGroups, [['tree', 0, '없어요.'], ['moment', 0, '없어요.'], ['comment', 0, '없어요.'], ['owner', 0, '없어요.']], '빈 갈래 안내');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 8) 키보드: Enter 로 내 권리를 열고 Escape 로 닫으면 연 자리로 초점이 돌아온다.
  await p.locator('#meGo').focus();
  await p.keyboard.press('Enter');
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  await p.locator('#rtMenuAi').focus();
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.open && document.getElementById('rightsDialog').dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => document.getElementById('rightsDialog').contains(document.activeElement)), true, '키보드로 연 창 안에 초점');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);
  await p.waitForFunction(() => document.activeElement?.id === 'meGo', null, { timeout: 3000 });
  const expectedErrors = dev.errors.filter((e) => !/Failed to load resource: the server responded with a status of (409|500)/.test(e));
  assert.deepEqual(expectedErrors, [], '기능 시험: 콘솔 오류 0(일부러 만든 409·500 제외)');
  await dev.ctx.close();

  // 9) 손님: 권리 창·메뉴가 없고 권리 서버 길을 부르지 않는다.
  await repo.setAiReactionSettings({ productId: P, subjectId: S, receiveAi: true, scope: 'all' });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'tree', itemId: 'hide-tree-1', title: '가린 트리', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'moment', itemId: 'hide-moment-1', title: '가린 순간', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'owner', itemId: 'hidden_lovee', title: '', hiddenAt: nowIso() });
  await apply('restrict_write', { reason: '너비 시험', endsAt: FUTURE });
  const mark = server.calls.length;
  const guest = await heroGuest(browser, server.origin, 390, '/v51/');
  guest.p.on('console', (m) => { if (m.type() === 'error') guest.errors.push('console ' + m.text()); });
  await guest.p.waitForFunction(() => typeof Rights === 'object' && typeof Store === 'object' && Store.nick === '' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await guest.p.waitForTimeout(350);
  const guestFacts = await guest.p.evaluate(() => ({
    open: document.getElementById('rightsDialog')?.open || false,
    hasMenu: !!document.querySelector('#mine #rtMenuSanction, #rtMenuSanction'),
    hasRows: !!document.querySelector('#rightsDialog .rtRow')
  }));
  assert.deepEqual(guestFacts, { open: false, hasMenu: false, hasRows: false }, '손님에게 권리 창·메뉴 없음');
  const guestCalls = server.calls.slice(mark).filter((c) => ['/api/community/me/sanction', '/api/community/me/ai-reactions', '/api/community/me/viewer-hides'].includes(c.path));
  assert.deepEqual(guestCalls, [], '손님은 권리 서버 길을 부르지 않는다');
  assert.deepEqual(guest.errors, [], '손님 첫 화면 콘솔 오류 0');
  await guest.ctx.close();

  // 10) 360·390·1366: 제재 안내 · AI 설정 · 안 보기 목록과 내 메뉴가 넘치지 않고 누름 칸 44px · 콘솔 오류 0
  for (const width of [360, 390, 1366]) {
    const m = await device(browser, server.origin, { width });
    const q = m.p;
    q.on('console', (msg) => { if (msg.type() === 'error') m.errors.push('console ' + msg.text()); });
    await up(m);
    await waitSanction(q);
    await q.mouse.move(0, 0);
    const sAudit = await dialogAudit(q);
    assert.ok(sAudit.over.doc <= 0 && sAudit.over.box <= 0, width + ': 제재 창 가로 넘침 0 ' + JSON.stringify(sAudit.over));
    assert.deepEqual(sAudit.over.out, [], width + ': 제재 창 밖으로 넘친 것 0');
    assert.ok(sAudit.names.length >= 4, width + ': 제재 창 누름 칸 수 ' + sAudit.names.length);
    for (const [phase, hits] of [['위', sAudit.top], ['아래', sAudit.bot]]) {
      assert.ok(hits.overflowX <= 0, width + ' 제재 창 ' + phase + ' 넘침 ' + hits.overflowX);
      assert.deepEqual(hits.small, [], width + ' 제재 창 ' + phase + ' 누름 칸 44px');
      assert.deepEqual(hits.misses, [], width + ' 제재 창 ' + phase + ' 가리는 것 0');
      assert.deepEqual(hits.overlaps, [], width + ' 제재 창 ' + phase + ' 겹침 0');
    }
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    await q.locator('#meGo').click();
    await q.locator('#mine[open]').waitFor({ timeout: 5000 });
    await q.mouse.move(0, 0);
    const mineOver = await q.evaluate(() => {
      const box = document.getElementById('mine'), r = box.getBoundingClientRect(), out = [];
      for (const el of box.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && (b.left < r.left - 1 || b.right > r.right + 1)) out.push(el.tagName + '.' + el.className); }
      return { doc: document.documentElement.scrollWidth - innerWidth, box: box.scrollWidth - box.clientWidth, out: out.slice(0, 5) };
    });
    assert.ok(mineOver.doc <= 0 && mineOver.box <= 0, width + ': 내 메뉴 가로 넘침 0');
    assert.deepEqual(mineOver.out, [], width + ': 내 메뉴 밖으로 넘친 것 0');
    const mineHits = await q.evaluate(auditHitOwners, { within: '#mine' });
    assert.ok(mineHits.count >= 8 && mineHits.overflowX <= 0, width + ': 내 메뉴 누름 칸 수·넘침');
    assert.deepEqual([mineHits.small, mineHits.misses, mineHits.overlaps], [[], [], []], width + ': 내 메뉴 44px·가림·겹침 0');
    await q.locator('#rtMenuAi').click();
    await q.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
    await q.mouse.move(0, 0);
    const aAudit = await dialogAudit(q);
    assert.ok(aAudit.over.doc <= 0 && aAudit.over.box <= 0, width + ': AI 설정 창 가로 넘침 0 ' + JSON.stringify(aAudit.over));
    assert.deepEqual(aAudit.over.out, [], width + ': AI 설정 창 밖으로 넘친 것 0');
    assert.ok(aAudit.names.length >= 4, width + ': AI 설정 창 누름 칸 수 ' + aAudit.names.length);
    for (const [phase, hits] of [['위', aAudit.top], ['아래', aAudit.bot]]) {
      assert.ok(hits.overflowX <= 0, width + ' AI 설정 창 ' + phase + ' 넘침 ' + hits.overflowX);
      assert.deepEqual(hits.small, [], width + ' AI 설정 창 ' + phase + ' 누름 칸 44px');
      assert.deepEqual(hits.misses, [], width + ' AI 설정 창 ' + phase + ' 가리는 것 0');
      assert.deepEqual(hits.overlaps, [], width + ' AI 설정 창 ' + phase + ' 겹침 0');
    }
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    await q.locator('#meGo').click();
    await q.locator('#rtMenuHides').click();
    await q.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog .rtHideRow').length === 3, null, { timeout: 8000 });
    await q.mouse.move(0, 0);
    const hAudit = await dialogAudit(q);
    assert.ok(hAudit.over.doc <= 0 && hAudit.over.box <= 0, width + ': 안 보기 창 가로 넘침 0 ' + JSON.stringify(hAudit.over));
    assert.deepEqual(hAudit.over.out, [], width + ': 안 보기 창 밖으로 넘친 것 0');
    assert.ok(hAudit.names.length >= 4, width + ': 안 보기 창 누름 칸 수 ' + hAudit.names.length);
    for (const [phase, hits] of [['위', hAudit.top], ['아래', hAudit.bot]]) {
      assert.ok(hits.overflowX <= 0, width + ' 안 보기 창 ' + phase + ' 넘침 ' + hits.overflowX);
      assert.deepEqual(hits.small, [], width + ' 안 보기 창 ' + phase + ' 누름 칸 44px');
      assert.deepEqual(hits.misses, [], width + ' 안 보기 창 ' + phase + ' 가리는 것 0');
      assert.deepEqual(hits.overlaps, [], width + ' 안 보기 창 ' + phase + ' 겹침 0');
    }
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    assert.deepEqual(m.errors, [], width + ': 화면·콘솔 오류 0');
    await m.ctx.close();
  }
});

// ================= #3063 러브트리 5.1: 놀이 메뉴 · '뭐야, 이 사람?' 목록 · 공유하는 한마디 =================
const inArcade63 = (p, sel) => p.locator('#arcade').locator(sel);
const door63 = async (dev, path = '/v51/door') => {
  await dev.go(path);
  await dev.p.waitForFunction(() => typeof Arcade === 'object' && document.documentElement.classList.contains('up') && !!document.getElementById('door').shadowRoot?.querySelector('.pboxes'), null, { timeout: 20000 });
};
const lobby63 = async (p) => { await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); }); await inArcade63(p, '[data-find="0"]').waitFor({ timeout: 10000 }); await p.waitForFunction(() => !/불러오는/.test(document.getElementById('arcade').shadowRoot.querySelector('.fbNote').textContent), null, { timeout: 10000 }); };
const audit63 = (p, sel) => p.evaluate((sel) => {
  const m = sel === '#share' ? document.getElementById('share') : document.getElementById('arcade').shadowRoot.querySelector('#modal');
  const seen = [...m.querySelectorAll('button, a, textarea')].filter((e) => e.getClientRects().length), box = m.getBoundingClientRect();
  return { wide: m.scrollWidth - m.clientWidth, page: document.documentElement.scrollWidth - innerWidth, out: box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1,
    small: seen.map((e) => [e.id || e.className || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.6 || r.height < 43.6).map(([n, r]) => n + ' ' + r.width.toFixed(1) + 'x' + r.height.toFixed(1)),
    bad: /undefined|\bnull\b|NaN/.test(m.textContent) };
}, sel);
const CLEAN63 = { wide: 0, page: 0, out: false, small: [], bad: false };

test('#3063 5.1 놀이: 메뉴와 안의 이름이 같고, 규칙은 첫 장면에만, 목록에서 골라 보고, 손님도 결과까지 가서 공유한다(320·390·768·844×390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  let failList = false, failReact = false;
  const server = await startV5Server({ root: SITE, fail: (path) => (failList && path === '/api/v5/discoveries') || (failReact && path.endsWith('/reactions')) ? 500 : 0 });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const guest = await page(browser, server.origin, { width: 390 });
  const { p, errors } = guest;
  await door63(guest);
  await p.evaluate(() => document.getElementById('door').shadowRoot.querySelector('.pboxes').scrollIntoView({ block: 'center' }));
  await p.waitForFunction(() => [...document.getElementById('door').shadowRoot.querySelectorAll('.pboxes img')].every((i) => i.naturalWidth > 0), null, { timeout: 10000 });
  const menu = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot; return {
    boxes: [...r.querySelectorAll('.pboxes button')].map((b) => [b.textContent, b.offsetWidth >= 44 && b.offsetHeight >= 44]),
    plays: [...r.querySelectorAll('#choices .choice[data-game]')].map((b) => [b.dataset.game, b.querySelector('b').textContent]) }; });
  assert.deepEqual(menu.boxes, ['입덕 순간', '명장면', '어디까지 버텨?', '영상 퀴즈', '추억 역주행', '러비톡', '같이 하기'].map((n) => [n, true]), '그림 상자 일곱이 모두 보인다');
  assert.equal(menu.plays.length, 12, '메뉴의 놀이 열둘');
  // 메뉴에서 누른 이름이 놀이 안에서도 그대로이고, 규칙은 답 단추보다 위에 있다.
  for (const [id, name] of menu.plays) {
    await p.evaluate((id) => { Arcade.shut(); Arcade.open(id); }, id);
    await p.waitForFunction(() => !!document.getElementById('arcade').shadowRoot.querySelector('#modal[open] #dialogTitle'), null, { timeout: 10000 });
    await skipTour(p);
    const inside = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot, rule = r.querySelector('.stRule'), first = r.querySelector('#panel .answers button'); return { title: r.querySelector('#dialogTitle').textContent, rule: rule?.textContent || '', above: !rule || !first || rule.getBoundingClientRect().bottom <= first.getBoundingClientRect().top + 1, bad: /undefined|\bnull\b|NaN/.test(r.querySelector('#panel').textContent) }; });
    assert.equal(inside.title, name, id + ': 메뉴와 같은 이름');
    if (id !== 'whothis') assert.ok(inside.rule, id + ': 규칙 한 줄');
    assert.deepEqual([inside.above, inside.bad], [true, false], id + ': 규칙은 시작 단추 위');
  }
  await p.evaluate(() => { Arcade.shut(); Arcade.open('laugh'); });
  await inArcade63(p, '.stRule').waitFor();
  await inArcade63(p, '#panel .answers button').first().click();
  await p.waitForFunction(() => /2 \/ 5/.test(document.getElementById('arcade').shadowRoot.querySelector('.roundMeta')?.textContent || ''), null, { timeout: 10000 });
  assert.equal(await inArcade63(p, '.stRule').count(), 0, '둘째 장면에는 규칙이 없다');

  // 올라온 발견이 없으면 지어내지 않고 없다고 말한다. 손님에게는 서버가 목록을 주지 않으므로 없다고 하지 않는다. 추천은 추천이라고 적는다.
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' });
  await door63(b); await lobby63(b.p);
  assert.match(await inArcade63(b.p, '.fbNote').textContent(), /아직 없어요/);
  await lobby63(p);
  assert.match(await inArcade63(p, '.fbNote').textContent(), /로그인하면 볼 수 있어요/);
  assert.ok((await inArcade63(p, '.fbList small').allTextContents()).every((s) => s.startsWith('러브트리 추천 · ')), '추천에는 추천이라고 적는다');
  // 못 불러오면 사실대로 알리고, 다시 시도하면 러비의 발견이 맨 위에 온다. 이름은 고르기 전에 나오지 않는다.
  const a = await device(browser, server.origin, { width: 1366 });
  await a.p.evaluate(() => account.discoverCreate({ source: 'link', videoId: 'padiem00001', start: 3, end: 9, title: '카리나 첫 무대', subjectName: '카리나', subjectType: 'person', reason: '눈빛이 좋았어요', visibility: 'public' }));
  const q = b.p;
  failList = true; await lobby63(q);
  assert.match(await inArcade63(q, '.fbNote').textContent(), /다시 시도/);
  failList = false; await inArcade63(q, '#findRetry').click();
  await q.waitForFunction(() => /러비/.test(document.getElementById('arcade').shadowRoot.querySelector('[data-find="0"] small').textContent), null, { timeout: 10000 });
  assert.equal((await inArcade63(q, '.fbList').textContent()).includes('카리나'), false, '목록에는 이름이 없다');
  await inArcade63(q, '[data-kind="etc"]').click();
  assert.equal(await inArcade63(q, '[data-find]').count(), 2, '이것저것만');
  await inArcade63(q, '[data-kind="person"]').click();
  await q.waitForFunction(() => [...document.getElementById('arcade').shadowRoot.querySelectorAll('.fbList img')].slice(0, 3).every((i) => i.naturalWidth > 0), null, { timeout: 10000 });
  for (const [width, height] of [[320, 700], [768, 1024], [844, 390], [1366, 900], [390, 844]]) {
    await q.setViewportSize({ width, height }); await q.waitForTimeout(120);
    assert.deepEqual(await audit63(q, 'arcade'), CLEAN63, width + '×' + height + ' 목록');
  }
  await inArcade63(q, '[data-find="0"]').click();
  assert.equal((await inArcade63(q, '#panel').textContent()).includes('카리나'), false, '누군지 보기 전에는 이름이 없다');
  await inArcade63(q, '[data-do=who]').click();
  assert.match(await inArcade63(q, '#panel').textContent(), /카리나[\s\S]*눈빛이 좋았어요[\s\S]*@tester_a/);
  for (const [width, height] of [[320, 700], [844, 390], [390, 844]]) {
    await q.setViewportSize({ width, height }); await q.waitForTimeout(120);
    assert.deepEqual(await audit63(q, 'arcade'), CLEAN63, width + '×' + height + ' 누군지 보기');
  }
  // 반응을 못 남기면 창 안에서 알리고 다시 시도할 수 있다.
  failReact = true; await inArcade63(q, '[data-do=fell]').click();
  await inArcade63(q, '.findFail button').waitFor({ timeout: 10000 });
  assert.match(await inArcade63(q, '.findFail').textContent(), /남기지 못했어요/);
  failReact = false;
  await inArcade63(q, '.findFail button').click();
  await q.waitForFunction(() => location.pathname === '/v51/result', null, { timeout: 10000 });
  assert.equal(await a.p.evaluate(() => account.discoverList({}).then((l) => l[0].counts.fell)), 1);
  // 손님도 공유한다: 한마디와 놀이 주소가 함께 가고, 닫으면 누른 단추로 돌아온다.
  await inArcade63(p, '[data-find="0"]').click(); await inArcade63(p, '[data-do=who]').click();
  const who = await inArcade63(p, '.after h3').textContent();
  await inArcade63(p, '[data-do=share]').click();
  await p.waitForFunction(() => !!Share.pack(), null, { timeout: 10000 });
  const sent = await p.evaluate(() => Share.pack());
  assert.equal(sent.text, sent.title + '\n' + sent.url);
  assert.ok(sent.title && who && !sent.text.includes(who), '이름을 알려 주지 않는다: ' + sent.text);
  assert.equal(sent.url, server.origin + '/v51/door?play=whothis&v=cnhel_I3UcI&a=53.7&b=61.7');
  for (const [width, height] of [[320, 700], [844, 390], [1366, 900], [390, 844]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(120);
    assert.deepEqual(await audit63(p, '#share'), CLEAN63, width + '×' + height + ' 공유 창');
  }
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('share').open);
  assert.equal(await p.evaluate(() => document.getElementById('arcade').shadowRoot.activeElement?.dataset.do), 'share', '닫으면 공유 단추로');
  await inArcade63(p, '[data-do=fell]').click();
  await p.waitForFunction(() => location.pathname === '/v51/result', null, { timeout: 10000 });
  await p.locator('#treeSend').click();
  await p.waitForFunction(() => !!Share.pack(), null, { timeout: 10000 });
  assert.equal(await p.evaluate(() => document.getElementById('join').open), false, '공유에는 가입 창이 없다');
  await p.keyboard.press('Escape');
  await p.locator('#treePlant').click();
  await p.waitForFunction(() => document.getElementById('join').open, null, { timeout: 5000 });
  // 받은 주소로 열면 목록 없이 그 순간이 바로 시작한다.
  const got = await page(browser, server.origin, { width: 390 });
  await door63(got, new URL(sent.url).pathname + new URL(sent.url).search);
  await got.p.waitForFunction(() => !!document.getElementById('arcade').shadowRoot.querySelector('#modal[open] #dialogTitle'), null, { timeout: 10000 });
  await skipTour(got.p); await inArcade63(got.p, '.askPlay').click();
  assert.deepEqual([await inArcade63(got.p, '.fbList').count(), await inArcade63(got.p, 'a.original').getAttribute('href')], [0, 'https://www.youtube.com/watch?v=cnhel_I3UcI&t=53s']);
  for (const x of [errors, a.errors, b.errors, got.errors]) assert.deepEqual(x, [], '화면 오류 0');
});

test('#3063 5.1 공유: 고친 한마디가 어디로든 같은 글로 가고 링크 미리보기 설명이 되며, 메모와 이름은 가지 않고, 결과가 첫마디다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  let failState = false;
  const server = await startV5Server({ root: SITE, fail: (path, method) => failState && method === 'PUT' && path === '/api/v5/share-state' ? 500 : 0 });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const key = await saveTree(dev, { name: '봄밤 트리', memo: '나만 볼 메모' });
  const openShare = async (x, t) => { await x.go('/v51/tree?t=' + encodeURIComponent(t)); await x.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treeSend').hidden, null, { timeout: 20000 }); await x.p.locator('#treeSend').click(); await x.p.waitForFunction(() => !!Share.pack(), null, { timeout: 15000 }); };
  await openShare(dev, key);
  const first = await p.evaluate(() => Share.pack());
  await p.locator('#shareTurn').click();
  const turned = await p.evaluate(() => Share.pack());
  assert.ok(first.title && turned.title && first.title !== turned.title, '[다른 말]은 다른 말이다');
  for (const s of [first.text, turned.text]) assert.equal(/나만 볼 메모|첫 순간|tester/.test(s), false, '메모·순간의 말·이름이 없다: ' + s);
  const card = async (id) => (await createTreePreview({ fetcher: (url, init) => fetch(url, init) })({ request: new Request('https://lovetree-4-0.pages.dev/t/' + id + '?v=51', { headers: { 'user-agent': 'facebookexternalhit/1.1' } }), env: { LOVETREE_API_ORIGIN: server.origin } })).text();
  await p.locator('#shareText').fill('이 밤 "같이" 보자');
  const saved = async (want) => { for (let i = 0; i < 40; i += 1) { if ((await card(await p.evaluate(() => Share.shareId))).includes('og:description" content="' + want + '"')) return true; await p.waitForTimeout(150); } return false; };
  assert.equal(await saved('이 밤 &quot;같이&quot; 보자'), true, '링크 미리보기 설명이 한마디다');
  const out = await p.evaluate(async () => {
    const opened = []; let copied = ''; window.open = (u) => { opened.push(u); return null; };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (v) => { copied = v; } } });
    for (const k of ['x', 'telegram', 'facebook', 'threads', 'line', 'link']) document.querySelector('[data-share="' + k + '"]').click();
    await new Promise((r) => setTimeout(r, 50));
    return { opened, copied, pack: Share.pack() };
  });
  assert.equal(out.copied, '이 밤 "같이" 보자\n' + out.pack.url);
  assert.equal(out.opened.length, 5);
  for (const u of out.opened) { const all = [...new URL(u).searchParams.values()].join('\n'); assert.ok(all.includes('이 밤 "같이" 보자') && all.includes(out.pack.url), u); }
  // 설명을 못 남기면 사실대로 알리고 다시 시도하면 남는다.
  failState = true; await p.locator('#shareText').fill('다시 적은 말');
  await p.locator('#shareFail button').waitFor({ timeout: 10000 });
  failState = false; await p.locator('#shareFail button').click();
  assert.equal(await saved('다시 적은 말'), true);
  const sid = await p.evaluate(() => Share.shareId);
  // 받은 사람도 다시 보낼 수 있다: 같은 주소가 가고, 적힌 한마디는 바뀌지 않는다.
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' });
  await openShare(b, sid);
  assert.equal((await b.p.evaluate(() => Share.pack())).url, server.origin + '/t/' + sid + '?v=51');
  await b.p.keyboard.press('Escape');
  assert.ok((await card(sid)).includes('다시 적은 말'));
  // 놀이를 끝낸 트리는 결과가 첫마디다. 내 순간으로 한 월드컵이면 내가 붙인 말은 싣지 않는다.
  const says = await p.evaluate(async () => {
    const seen = {}; document.getElementById('share').close(); await new Promise((r) => setTimeout(r, 30));
    const m = [{ id: 'dQw4w9WgXcQ', momentKey: 'say-000000001', start: 1, hit: 1, end: 5, note: '내 비밀 이름', memo: '' }];
    for (const [k, play] of [['laugh', { id: 'laugh', result: '3장면 버팀' }], ['mine', { id: 'cup', result: T('myType', { x: '내 비밀 이름' }), custom: true }]]) {
      await Share.open({ key: '', mine: true, made: true, name: '놀이', moments: m, play }); seen[k] = Share.pack(); document.getElementById('share').close(); await new Promise((r) => setTimeout(r, 30));
    }
    return seen;
  });
  assert.match(says.laugh.title, /3/); assert.equal(says.laugh.url, server.origin + '/v51/door?play=laugh');
  assert.equal(says.mine.text.includes('내 비밀 이름'), false, says.mine.text);
  // 놀이마다 공유 그림이 다르다.
  const pics = await p.evaluate(async () => {
    const out = []; for (const play of ['cup', 'kin', 'yeo', 'stop']) { const cv = await ShareArt.draw({ play, template: 'mind', title: '같은 이름', items: [], at: 0 }, 1200, 630); out.push([cv.width, cv.height, cv.toDataURL('image/png')]); } return out;
  });
  assert.deepEqual(pics.map((x) => x.slice(0, 2)), Array(4).fill([1200, 630])); assert.equal(new Set(pics.map((x) => x[2])).size, 4, '네 놀이의 그림이 저마다 다르다');
  assert.deepEqual([dev.errors, b.errors], [[], []], '화면 오류 0');
});
