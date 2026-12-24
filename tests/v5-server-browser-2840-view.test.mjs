// #2840 (2 연결) 러브트리 5 화면 시험 — 보기 15종 감사·쪽지 고침 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, launchV5BrowserWithYouTubeFake, bringPage, bringAudit, bookmarkFile, giveFile, serverTrees, span, noThaiFont } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { guardWorkspaceState } from '../public/v41/workspace-guard.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

// 화면 시험 기본값: 문맥마다 유튜브 대역을 건다 — 실제 유튜브를 부르지 않아 로컬과 CI 가 같은 조건이 된다(CI 의 127.0.0.1 출처에서는 유튜브가 임베드를 거절한다).
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

test('#3029 고침: 390 쪽지 접기·결과 쪽지 줄·댓글 자리 셋 이름과 안내·보기 4종 겹침 0·누름 44·세계 최다 이름표', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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

test('#3029 후속 보기 15종: 1366·390 모두 누름 칸 44px 이상·글자 겹침 0·잘림 0·가로 넘침 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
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

import { auditHitOwners, auditOverlapOwners } from './helpers/v5-server-2840.mjs';

test('#3063 /v5/ 보드 꾸밈 지키기: 실 색이 새로 고친 뒤에도 남고 · 5.1 의 바탕·줄·실 묶음을 /v5/ 에서 고쳐도 지우지 않고 · 바탕을 바꾸면 5.1 에도 보이고 · 잘못된 값·비공개(1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await saveTree(dev, { skin: 'board' });
  await openTree(dev, key);
  const [a, b, c] = await p.evaluate(() => TreePage.tree.moments.slice(0, 3).map((m) => m.momentKey));
  const base = { spots: { [a]: [30, 40, 2] }, words: [{ text: 'SECRETWORD', x: 50, y: 60, z: 1 }], pins: { [a]: 5 }, kinds: { [b]: 2 }, ties: [{ a, b, why: 'SECRETWHY' }], cut: [b + '>' + c], paper: 2 };      // 저절로 거는 실은 끊어 두고 이은 실 하나만 본다
  const put = (board) => p.evaluate(([k, board]) => account.saveTreeExtras(k, { looks: { board } }), [key, board]);
  const stored = () => p.evaluate((k) => fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k)).then((r) => r.json()).then((x) => x.extras.looks.board), key);
  // 서버에 적힐 때까지 기다린 뒤 그 값을 돌려준다.
  const until = async (ok, what) => { let v; for (let i = 0; i < 50; i++) { v = await stored(); if (ok(v)) return v; await p.waitForTimeout(100); } assert.fail(what + ': ' + JSON.stringify(v)); };
  const seen = (q = p) => q.evaluate(() => { const h = document.getElementById('treeShape'), r = h.querySelector('.limeBox')?.shadowRoot || h; return { yarn: r.querySelector('.tie .yarn').style.stroke, bg: getComputedStyle(r.querySelector('.pinboard')).backgroundColor, lines: r.querySelector('.pinboard').dataset.lines || '' }; });
  const press = (tool) => p.evaluate((tool) => { const h = document.getElementById('treeShape'), r = h.querySelector('.limeBox')?.shadowRoot || h; r.querySelector('[data-tool=' + tool + ']').click(); }, tool);
  const PIN = 'rgb(107, 139, 238)', GOLD = 'rgb(217, 165, 32)', WHITE = 'rgb(255, 253, 245)';

  // ① /v5/ 에서 고른 실 색
  await put(base); await openTree(dev, key);
  assert.equal((await seen()).yarn, PIN, '처음에는 핀 색');
  await press('yarn'); await press('yarn'); assert.equal((await seen()).yarn, GOLD, '누르면 금색');
  await until((v) => v.yarn === 2, '실 색이 서버에 적힌다');
  await openTree(dev, key); assert.equal((await seen()).yarn, GOLD, '새로 고친 뒤에도 금색');
  await press('order'); assert.equal((await until((v) => !Object.keys(v.spots).length, '자리대로')).yarn, 2, '다른 것을 고쳐도 실 색은 그대로');

  // ② 5.1 이 적은 꾸밈(바탕 9색의 tone · 줄 lines · 실 묶음)과 이 화면이 모르는 칸
  const worn = { ...base, tone: 7, lines: 2, yarn: { c: 2, w: 2, dash: true }, later: { n: 1 } };
  await put(worn); await openTree(dev, key); assert.equal((await seen()).yarn, GOLD, '묶음의 색을 읽는다');
  await press('order'); assert.deepEqual(await until((v) => !Object.keys(v.spots).length, '자리대로'), { ...worn, spots: {} }, '자리만 바뀌고 꾸밈은 그대로');
  await press('yarn'); assert.equal((await seen()).yarn, WHITE);
  assert.deepEqual((await until((v) => v.yarn.c === 3, '실 색')).yarn, { c: 3, w: 2, dash: true }, '묶음의 색만 바뀐다');
  await press('paper'); const after = await until((v) => v.paper === 3, '바탕');
  assert.deepEqual([after.tone, after.lines, after.yarn, after.later], [0, 2, { c: 3, w: 2, dash: true }, { n: 1 }], '바탕을 바꾸면 tone 만 0');
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').querySelector('.limeBox')?.shadowRoot?.querySelector('.tie .yarn'), null, { timeout: 20000 });
  const on51 = await seen(); assert.deepEqual([on51.bg, on51.yarn], ['rgb(246, 218, 222)', WHITE], '5.1 에서도 새로 고른 바탕과 실 색'); assert.notEqual(on51.lines, '', '5.1 의 줄 모양도 남는다');

  // ③ 메모를 공개하지 않은 트리: 지닌 꾸밈은 보이되 글은 나가지 않는다
  const shareId = 'share' + 'K'.repeat(20);
  await p.evaluate((k) => account.saveTreeExtras(k, { memoOpen: false }), key); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  const wire = await other.p.evaluate((s) => fetch('/api/v5/tree-extras?shareId=' + s).then((r) => r.text()), shareId);
  assert.match(wire, /"lines":2/, '공개 응답을 실제로 읽었다'); for (const s of ['SECRETWORD', 'SECRETWHY']) assert.ok(!wire.includes(s), '남에게 나가지 않는다: ' + s);

  // ④ 잘못된 실 값: 핀 색으로 그리고, 누르면 첫 색부터
  for (const yarn of ['gold', [], null, -1, 1.5, 99, { c: 99, w: 2 }, { c: '2' }, {}]) {
    await put({ ...base, yarn }); await openTree(dev, key); assert.equal((await seen()).yarn, PIN, JSON.stringify(yarn) + ': 핀 색');
  }
  await press('yarn'); assert.deepEqual((await until((v) => v.yarn.c === 1, '고친 값')).yarn, { c: 1 });
  assert.deepEqual([...dev.errors, ...other.errors], [], '화면 오류 0');
});

test('#3113 긴 글은 보여주는 곳에서만 줄고, 160자 이하는 한 줄 그대로다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const long = '가'.repeat(180) + '😊' + '나'.repeat(40);
  const short = '짧은 한마디';
  const dev = await device(browser, server.origin, { width: 390 });
  const { p } = dev;
  const key = await p.evaluate(async ({ VIDEO, long, short }) => (await account.save({
    name: '긴 글 트리', skin: 'mind',
    moments: [
      { momentKey: 'c4-moment-00001', id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: short, memo: '', shape: '하트', vertical: false, videoTitle: '첫 영상' },
      { momentKey: 'c4-moment-00002', id: VIDEO, start: 6, hit: 7, end: 9, whole: false, out: false, note: long, memo: '메'.repeat(80) + '\n' + '모'.repeat(40), shape: '하트', vertical: false, videoTitle: '둘째 영상' }
    ]
  })).key, { VIDEO, long, short });
  const lineOf = () => p.evaluate(() => {
    const el = document.getElementById('seeLine'), r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const next = document.getElementById('seeNext'), nr = next.getBoundingClientRect();
    const hit = document.elementFromPoint(nr.left + nr.width / 2, nr.top + Math.min(nr.height / 2, 8));
    return {
      text: el.textContent, n: [...el.textContent].length, long: el.classList.contains('longRead'), white: s.whiteSpace,
      right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), sw: el.scrollWidth - el.clientWidth,
      iw: innerWidth,
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      next: !next.disabled && (next === hit || next.contains(hit))
    };
  });
  await openTree(dev, key);
  const brief = await lineOf();
  assert.equal(brief.text, short, '짧은 한마디는 그대로');
  assert.equal(brief.long, false, '160자 이하는 줄이지 않는다');
  assert.equal(brief.white, 'nowrap', '짧은 글은 한 줄');
  assert.ok(brief.h < 40, '짧은 글은 한 줄 높이다 ' + brief.h.toFixed(0));
  await p.locator('#seeNext').click();
  await p.waitForFunction((want) => document.getElementById('seeLine').textContent === want, long);
  const full = await lineOf();
  assert.equal(full.text, long, '감상에는 한마디가 잘리지 않고 들어 있다');
  assert.equal(full.long, true, '긴 글만 줄을 바꾼다');
  assert.equal(full.white, 'normal', '긴 글은 여러 줄');
  assert.ok(full.h > brief.h + 20 && full.h < 220, '긴 글은 여러 줄로 접히고 칸을 넘지 않는다 ' + full.h.toFixed(0));
  assert.ok(full.sw <= 2 && full.right <= full.iw + 1 && full.page <= 1, '긴 글이 화면 안에 있다 ' + full.right + '/' + full.iw);
  assert.equal(full.next, true, '다음 순간 단추를 누를 수 있다');
  await p.locator('#seeShape').click();
  await p.locator('#shapeMenu button', { hasText: '그림책' }).first().click();
  await p.waitForFunction(() => !!document.getElementById('treeShape').querySelector('.limeBox')?.shadowRoot?.querySelector('.volume'));
  const book = await p.evaluate((want) => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    root.querySelector('.jacket')?.click();
    const el = root.querySelector('.volume strong'), r = el.getBoundingClientRect();
    return { text: el.textContent, long: el.classList.contains('longRead'), right: r.right, w: r.width, clamp: getComputedStyle(el).webkitLineClamp };
  }, long);
  assert.ok(book.text.includes('😊'), '그림책에도 한마디 전체가 남아 있다');
  assert.equal(book.long, true, '그림책의 긴 글만 줄을 제한한다');
  assert.equal(book.clamp, '8');
  assert.ok(book.right <= 391 && book.w < 220, '그림책 글이 쪽 안에 있다 ' + book.w.toFixed(0));
  await p.locator('#seeShape').click();
  await p.locator('#shapeMenu button', { hasText: '서재' }).first().click();
  await p.waitForFunction(() => !!document.getElementById('treeShape').querySelector('.limeBox')?.shadowRoot?.querySelector('.shelfOpenBtn,.book-slot'));
  await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    (root.querySelector('.shelfOpenBtn') || root.querySelector('.book-slot')).click();
  });
  await p.waitForFunction(() => {
    const el = document.getElementById('treeShape').querySelector('.limeBox')?.shadowRoot?.querySelector('.svName');
    return el && el.getClientRects().length > 0;
  });
  const shelf = await p.evaluate(() => {
    const el = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.svName');
    const r = el.getBoundingClientRect();
    return { text: el.textContent, long: el.classList.contains('longRead'), right: r.right, w: r.width };
  });
  assert.ok(shelf.text.includes('😊'), '서재 제목에도 글 전체가 남아 있다');
  assert.equal(shelf.long, true);
  assert.ok(shelf.right <= 391 && shelf.w < 360, '서재 제목이 칸 안에 있다 ' + shelf.w.toFixed(0) + ' right ' + shelf.right.toFixed(0));
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.locator('#seeNext').click();
  await p.waitForFunction((want) => document.getElementById('seeLine').textContent === want, long);
  const on51 = await lineOf();
  assert.equal(on51.long, true, '5.1 감상도 긴 글만 줄을 바꾼다');
  assert.equal(on51.text, long);
  assert.ok(on51.sw <= 2 && on51.right <= on51.iw + 1 && on51.h > 40 && on51.h < 220 && on51.page <= 1, '5.1 긴 글이 화면 안에 있다 ' + on51.right + '/' + on51.iw);
  await p.locator('[data-do=add]').click();
  await p.waitForFunction(() => !document.getElementById('composer').hidden);
  await p.evaluate(() => { document.getElementById('detail').hidden = false; });
  await p.waitForFunction(() => document.getElementById('memo')?.getClientRects().length);
  const memo = await p.evaluate(() => {
    const el = document.getElementById('memo');
    const box = (v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); const r = el.getBoundingClientRect(); return { tag: el.tagName, tall: el.classList.contains('tall'), h: r.height, right: r.right }; };
    const brief = box('짧은 메모');
    const grown = box('메'.repeat(400));
    el.value = '가'.repeat(1970); el.focus(); el.dispatchEvent(new Event('input', { bubbles: true }));
    const left = document.getElementById('memoLeft');
    const stay = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true });
    const go = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    el.dispatchEvent(stay); el.dispatchEvent(go);
    return { brief, grown, left: left.textContent, hidden: left.hidden, stay: stay.defaultPrevented, go: go.defaultPrevented };
  });
  assert.equal(memo.brief.tag, 'TEXTAREA');
  assert.equal(memo.brief.tall, false, '짧은 메모는 한 줄 칸');
  assert.ok(memo.brief.h <= 56 && memo.brief.h >= 40, '짧은 메모 높이 ' + memo.brief.h.toFixed(0));
  assert.equal(memo.grown.tall, true, '긴 메모는 여러 줄');
  assert.ok(memo.grown.h > memo.brief.h && memo.grown.h <= 180 && memo.grown.right <= 391, '메모 칸이 화면 안에 있다');
  assert.equal(memo.hidden, false);
  assert.match(memo.left, /^\d+$/, '남은 수는 숫자만');
  assert.ok(Number(memo.left) <= 40 && Number(memo.left) >= 0, '한도에 가까울 때만 ' + memo.left);
  assert.equal(memo.stay, false, '한글 조합 중 Enter 는 저장하지 않는다');
  assert.equal(memo.go, true, 'Enter 는 저장으로 간다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
});

// #3063: 릴 오른쪽 단추 일곱은 낮은 화면에서도 그 자리에 실제로 닿고, 별명 없는 사람의 트리 화면에도 ⋯ 가 있다.
test('#3063 5.1 릴 단추 일곱이 낮은 화면에서도 눌리고(360×640·390×844·844×390·1366×768, 가로·세로 영상), 별명 없는 사람의 트리에도 신고·차단 ⋯ 가 있다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const share = (c) => 'share' + c.repeat(20), stamp = '2026-12-20T00:00:00.000Z', mk = (c, n) => 'tree' + c + '-m' + n;
  const feed = (c, n, handle) => ({ id: mk(c, n), videoId: VIDEO, shareId: share(c.toUpperCase()), treeTitle: 'tree ' + c, title: 'clip ' + c + n, note: 'note ' + c + n, startSeconds: 4, endSeconds: 12, owner: { handle } });
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a' }, moments: [feed('d', 1, ''), feed('e', 1, '')] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const c of ['a', 'd', 'e']) {
    const id = 'tree' + c, subjectId = 'subject-' + c;
    const moments = [{ id: mk(c, 1), url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'clip ' + c, note: 'note ' + c, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }];
    assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId, doc: { version: 1, prefs: {}, trees: [{ id, subject: 'x', title: 'tree ' + c, createdAt: stamp, updatedAt: stamp, coverMomentId: mk(c, 1), moments }] }, expectedRevision: 0, clientKey: 'rl-' + id, requestHash: 'h-' + id })).status, 'saved');
    await server.publish({ subjectId, treeId: id, shareId: share(c.toUpperCase()) });
  }
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const ACTS = ['rl_play', 'rl_like', 'rl_talk', 'rl_add', 'rl_tree', 'rl_share', 'rl_sound'];
  for (const [width, height] of [[360, 640], [390, 844], [844, 390], [1366, 768]]) {
    await p.setViewportSize({ width, height });
    await dev.go('/v51/reel');
    await p.waitForFunction(() => !document.getElementById('reel').hidden && !!Reel.now, null, { timeout: 15000 });
    for (const tall of [false, true]) {
      await p.evaluate((tall) => document.getElementById('rlCard').classList.toggle('tall', tall), tall);
      const tag = width + '×' + height + (tall ? ' 세로 영상' : ' 가로 영상');
      const miss = await p.evaluate((ids) => ids.filter((id) => {
        const b = document.getElementById(id), r = b.getBoundingClientRect();
        // 가운데와 네 귀 안쪽까지 그 단추에 닿아야 한다.
        return r.width < 40 || r.height < 40 || [[.5, .5], [.3, .3], [.7, .3], [.3, .7], [.7, .7]].some(([x, y]) => !b.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)));
      }), ACTS);
      assert.deepEqual(miss, [], tag + ': 닿지 않는 단추 ' + miss.join(', '));
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, tag + ': 가로 넘침 0');
    }
    if (width !== 844) continue;
    // 옆 칸에 여는 판도 화면 안에 있고 닫을 수 있다. 마우스로 실제로 눌러 본다.
    const loud = await p.locator('#rl_sound').getAttribute('aria-label');
    await p.locator('#rl_sound').click({ timeout: 3000 });
    assert.notEqual(await p.locator('#rl_sound').getAttribute('aria-label'), loud, '낮은 화면에서 소리 단추가 눌린다');
    await p.locator('#rl_add').click({ timeout: 3000 });
    const box = await p.locator('#rlPanel').boundingBox();
    assert.ok(box.height >= 200 && box.y >= 0 && box.y + box.height <= height, '판이 화면 안에 있다 ' + JSON.stringify(box));
    await p.locator('#rlPanel header button').click({ timeout: 3000 });
  }
  // 별명 없는 사람의 트리: 트리와 순간에 ⋯ 가 있고, 차단하면 번호로 막힌다.
  const dots = (q) => q.evaluate(() => ['safeTree', 'safeMoment'].map((id) => !document.getElementById(id).hidden));
  const open = async (d, key, mine) => { await d.go('/v51/tree?t=' + key); await d.p.waitForFunction((mine) => typeof TreePage === 'object' && TreePage.tree?.mine === mine && !!document.getElementById('safeMoment'), mine, { timeout: 15000 }); };
  await p.setViewportSize({ width: 390, height: 844 });
  await open(dev, share('D'), false);
  assert.deepEqual(await dots(p), [true, true], '별명 없는 사람의 트리에 ⋯');
  await open(dev, 'treea', true);
  assert.deepEqual(await dots(p), [false, false], '내 트리에는 없다');
  // 나도 별명이 없을 때: 남의 트리에는 있고, 내 트리는 공개 주소로 열어도 없다.
  const d = await playMe(browser, server.origin, 'subject-d', 390); d.go = (path) => d.p.goto(server.origin + path, { waitUntil: 'load' });
  await open(d, share('E'), false); assert.deepEqual(await dots(d.p), [true, true], '별명 없는 나에게도 남의 트리에는 ⋯');
  await open(d, share('D'), false); assert.deepEqual(await dots(d.p), [false, false], '공개 주소로 연 내 트리에는 없다');
  await open(d, 'treed', true); assert.deepEqual(await dots(d.p), [false, false], '내 트리에는 없다');
  await d.ctx.close();
  await open(dev, share('D'), false);
  await p.locator('#safeTree').click(); await p.locator('#safe .sfRow').nth(1).waitFor();
  await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click();
  await p.waitForFunction(() => document.getElementById('toast').textContent.includes('차단했어요'), null, { timeout: 8000 });
  const blocks = await p.evaluate(async () => (await (await fetch('/api/community/me/blocks')).json()).items);
  assert.deepEqual(blocks.map((b) => b.unnamed), [true], '이름 없는 러비로 차단된다');
  assert.deepEqual([...dev.errors, ...d.errors], [], '화면 오류 0');
});

// #3115: 5.1 에만 없던 4.1 의 '내 자료와 도움'(약관 링크·의견 보내기·기록 내보내기·탈퇴 안내)을 내 메뉴와 손님 첫 화면 아래에 둔다.
test('#3115 5.1 내 자료와 도움: 약관 링크·의견 보내기(성공·실패·두 번 누르기·글 남음·한글 조합 Enter)·기록 내보내기(4.1 백업과 같은 파일·모든 칸·남의 기록 0·손님 0)·탈퇴 안내·44px·360/390/1366 넘침 0·키보드·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { readFile } = await import('node:fs/promises');
  const F = server.feedback;
  const T0 = '2026-12-01T00:00:00.000Z', T1 = '2026-12-02T00:00:00.000Z';
  const LONG = 'LONGNOTE-START-' + '가'.repeat(481) + '-END';
  assert.equal(LONG.length, 500);
  // 5.1 이 줄여 읽는 모양에서는 빠지는 값들 — 감정·가지(parentId)·연결 이유·500자 한마디·유튜브가 아닌 순간·지도 자리·보드 자리
  const treeA = {
    id: 'tree-a-detail', subject: '자세한 기록', title: '자세한 기록 트리', coverMomentId: 'm-a1', createdAt: T0, updatedAt: T1,
    moments: [
      { id: 'm-a1', parentId: null, url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '첫 영상', note: LONG, emotion: '설렘', date: '2026-12-01', relation: '처음 만난 날', links: ['m-a3'], createdAt: T0, mediaMetadata: { title: '첫 영상', source: 'www.youtube.com' }, startSeconds: 1, endSeconds: 5, x: 12, y: 34, rot: 5, pinStyle: 'heart' },
      { id: 'm-a2', parentId: 'm-a1', url: 'https://example.com/moment-photo.jpg', title: '유튜브 아닌 순간', note: '사진으로 남긴 순간', emotion: '기쁨', date: '2026-12-02', relation: '같이 찍은 사진', links: [], createdAt: T1 },
      { id: 'm-a3', parentId: 'm-a1', url: 'https://www.youtube.com/watch?v=' + VIDEO + '&t=10s', title: '갈래 순간', note: '두 번째 가지', emotion: '설렘', date: '2026-12-03', relation: '갈래 연결 이유', links: [], createdAt: T1, startSeconds: 10, endSeconds: 20 }
    ],
    mapLayout: { views: { network: { points: { 'm-a1': [0.25, 0.5], 'm-a2': [0.75, 0.25] }, hubs: { h001: [0.5, 0.5] } } } }
  };
  const docA = { version: 1, prefs: { theme: 'night' }, trees: [treeA] };
  const docB = { version: 1, prefs: { theme: 'garden' }, trees: [{
    id: 'tree-b-secret', subject: '남의 비밀', title: '남의 비밀 트리', coverMomentId: '', createdAt: T0, updatedAt: T0,
    moments: [{ id: 'm-b1', parentId: null, url: 'https://example.com/other.jpg', title: '남의 순간', note: 'OTHER-MEMBER-SECRET other-secret@example.test secret-token-abc123', emotion: '설렘', date: '2026-12-01', relation: '남의 이유', links: [], createdAt: T0 }]
  }] };
  await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: docA, expectedRevision: 0, clientKey: 'seed-a', requestHash: 'seed-a' });
  await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: docB, expectedRevision: 0, clientKey: 'seed-b', requestHash: 'seed-b' });

  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });
  await dev.go('/v51/');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof MyData === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });

  // 1) 내 메뉴: '내 자료와 도움'·약관 링크(4.1 과 같은 주소, 새 창, noopener)·탈퇴 안내와 5.1 안 탈퇴 단추·가져오기 칸
  await p.locator('#meGo').click();
  await p.locator('#mine[open]').waitFor({ timeout: 5000 }); await p.locator('#mine [data-to=set]').click();
  const menu = await p.evaluate(() => {
    const mine = document.getElementById('mine');
    const wb = document.getElementById('mdWithdrawGo');
    return { text: mine.innerText, withdraw: wb ? { tag: wb.tagName, type: wb.type, text: wb.textContent.trim() } : null, exportBtn: !!document.getElementById('mdExport'), importBtn: !!document.getElementById('mdImport'), feedbackBtn: !!document.getElementById('mdFeedbackBtn'), missing: document.querySelector('#mine .mdWarn')?.textContent || '' };
  });
  assert.ok(menu.text.includes('그 밖에'), '설정 맨 아래 한 묶음');
  await p.evaluate(() => Mine.go('policy'));
  const [terms, privacy] = await p.locator('#mine .mnBody a').evaluateAll((l) => l.map((el) => ({ href: el.getAttribute('href'), target: el.getAttribute('target'), rel: el.getAttribute('rel') }))); Object.assign(menu, { terms, privacy }); await p.evaluate(() => Mine.go('set'));
  assert.ok(menu.feedbackBtn && menu.exportBtn && menu.importBtn, '의견 보내기·기록 내보내기·기록 가져오기 칸');
  assert.deepEqual([menu.privacy.href, menu.privacy.target], ['https://auth.padiem.net/privacy#lovetree', '_blank'], '개인정보 처리방침 주소·새 창');
  assert.deepEqual([menu.terms.href, menu.terms.target], ['https://auth.padiem.net/terms', '_blank'], '이용약관 주소·새 창');
  assert.match(menu.privacy.rel, /\bnoopener\b/, '처리방침 noopener'); assert.match(menu.terms.rel, /\bnoopener\b/, '약관 noopener');
  assert.ok(menu.text.includes('바로 삭제하지 않고 30일 동안 보관해요'), '탈퇴 안내 문구');
  assert.ok(menu.withdraw && menu.withdraw.tag === 'BUTTON' && menu.withdraw.type === 'button' && menu.withdraw.text.includes('계정 탈퇴'), '탈퇴는 5.1 안에서 여는 단추');
  assert.equal(menu.text.includes('4.1 설정으로 가'), false, '4.1 설정으로 보내는 링크를 두지 않는다');
  assert.ok(menu.missing.includes('들어가지 않아요') && menu.missing.includes('기기 설정'), '파일에 들어가지 않는 기기 설정을 사실대로');
  assert.ok(menu.missing.includes('메모') && menu.missing.includes('들어가요') && menu.missing.includes('비공개 메모'), '메모는 들어가고 비공개 메모가 있을 수 있다고 알린다');
  assert.equal(menu.missing.includes('5.1에서만 쓰는 값'), false, '5 값이 파일에 빠진다는 옛 안내를 두지 않는다');

  // 2) 기록 내보내기: 4.1 백업과 같은 파일(이름·내용) · 줄이지 않은 원래 기록 전체 · 남의 글/이메일/토큰 0
  const dlP = p.waitForEvent('download', { timeout: 10000 });
  await p.locator('#mdExport').click();
  const dl = await dlP;
  assert.equal(dl.suggestedFilename(), 'lovetree-draft.json', '4.1 과 같은 파일 이름');
  const exportedText = await readFile(await dl.path(), 'utf8');
  const exported = JSON.parse(exportedText);
  const expectedText = JSON.stringify(guardWorkspaceState(docA).state, null, 2);
  assert.equal(exportedText, expectedText, '파일 내용이 4.1 백업(member.state)과 같다');
  await p.waitForFunction(() => (document.getElementById('mdExportNote')?.textContent || '').includes('기록을 내려받았어요'), null, { timeout: 5000 });
  const outTree = exported.trees.find((x) => x.id === 'tree-a-detail');
  const byId = new Map(outTree.moments.map((m) => [m.id, m]));
  assert.equal(outTree.moments.length, 3, '유튜브가 아닌 순간까지 세 순간 모두 있다');
  assert.deepEqual([byId.get('m-a1').emotion, byId.get('m-a1').relation, byId.get('m-a1').note.length, byId.get('m-a1').links], ['설렘', '처음 만난 날', 500, ['m-a3']], '감정·연결 이유·500자 한마디·연결');
  assert.equal(byId.get('m-a1').note, LONG, '500자 한마디가 잘리지 않는다');
  assert.equal(byId.get('m-a2').url, 'https://example.com/moment-photo.jpg', '유튜브 아닌 순간이 남는다');
  assert.equal(byId.get('m-a2').emotion, '기쁨');
  assert.deepEqual([byId.get('m-a2').parentId, byId.get('m-a3').parentId], ['m-a1', 'm-a1'], '가지(parentId)가 남는다');
  assert.equal(byId.get('m-a3').relation, '갈래 연결 이유');
  assert.deepEqual(outTree.mapLayout.views.network.points['m-a1'], [0.25, 0.5], '지도 자리(네트워크)가 남는다');
  assert.deepEqual(outTree.mapLayout.views.network.points['m-a2'], [0.75, 0.25]);
  assert.equal(byId.get('m-a1').x, 12, '보드 자리도 4.1 작업공간에 있는 값은 남는다');
  assert.deepEqual(Object.keys(exported), ['version', 'trees', 'prefs'], '내보낸 파일은 4.1 문서와 같은 최상위 모양');
  for (const secret of ['OTHER-MEMBER-SECRET', 'other-secret@example.test', 'secret-token-abc123', 'tree-b-secret', 'm-b1']) assert.equal(exportedText.includes(secret), false, '남의 기록·이메일·토큰이 들어가지 않는다: ' + secret);

  // 3) 의견 보내기: 종류·글자 수 한도·함께 보낼 정보 공개·성공
  await p.locator('#mdFeedbackBtn').click();
  await p.locator('#myFeedback[open]').waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#mine').evaluate((el) => el.open), false, '의견 창을 열면 내 메뉴는 닫힌다');
  const opts = await p.locator('#myFbCategory option').evaluateAll((os) => os.map((o) => [o.value, o.textContent.trim()]));
  assert.deepEqual(opts, [['', '골라 주세요'], ['bug', '이상해요'], ['inconvenient', '불편해요'], ['feature', '이런 기능이 있으면 좋겠어요'], ['other', '그 밖에']], '4.1 과 같은 의견 종류');
  assert.equal(await p.locator('#myFbBody').getAttribute('maxlength'), '2000', '글자 수 한도 2000');
  await p.locator('#myFbBody').fill('가'.repeat(2020));
  assert.equal(await p.locator('#myFbBody').inputValue().then((v) => v.length), 2000, '2000자에서 더 적히지 않는다');
  assert.equal((await p.locator('#myFeedback .mdCount').innerText()).replace(/\s+/g, ''), '2000/2000자', '글자 수 안내');
  const ctxShown = await p.evaluate(() => [...document.querySelectorAll('#myFbCtx [data-ctx]')].map((b) => [b.dataset.ctx, b.checked, b.closest('label').innerText.replace(/\s+/g, ' ')]));
  assert.deepEqual(ctxShown.map((x) => x[0]), ['screen', 'viewport', 'theme', 'version', 'loggedIn'], '4.1 이 함께 보내는 정보를 모두 보이고 고를 수 있다');
  assert.ok(ctxShown.every((x) => x[1]), '처음에는 모두 켜짐(끌 수 있다)');
  assert.ok(ctxShown[0][2].includes('/v51/') && ctxShown[1][2].includes('1366x900') && ctxShown[2][2].includes('dark') && ctxShown[3][2].includes('5.1') && ctxShown[4][2].includes('로그인함'), '보낼 값이 화면에 보인다: ' + JSON.stringify(ctxShown));
  await p.locator('#myFbCtx [data-ctx=viewport]').uncheck();
  await p.locator('#myFbCategory').selectOption('feature');
  await p.locator('#myFbBody').fill('새 기능을 써 봤어요');
  await p.locator('#myFbSend').click();
  await p.locator('#myFbDone:not([hidden])').waitFor({ timeout: 8000 });
  assert.equal(F.sent.length, 1, 'POST /api/feedback 한 번');
  const sent = F.sent[0];
  assert.equal(sent.subject, 'subject-a');
  assert.deepEqual(Object.keys(sent.body).sort(), ['body', 'category', 'context'], '본문에는 종류·글·고른 정보만');
  assert.deepEqual([sent.body.category, sent.body.body], ['feature', '새 기능을 써 봤어요']);
  assert.deepEqual(Object.keys(sent.body.context).sort(), ['loggedIn', 'screen', 'theme', 'version'], '끈 정보(화면 크기)는 보내지 않는다');
  assert.deepEqual([sent.body.context.screen, sent.body.context.version, sent.body.context.loggedIn, sent.body.context.theme], ['/v51/', '5.1', true, 'dark']);
  assert.match(String(sent.headers['content-type']), /application\/json/, 'JSON POST');
  const doneText = await p.locator('#myFbDone').innerText();
  assert.ok(doneText.includes('보내 주셔서 고마워요') && doneText.includes('의견 #1로 받았어요'), '보낸 뒤 확인과 번호');
  await p.locator('#myFbDone .mdBtn').click();
  await p.waitForFunction(() => !document.getElementById('myFeedback').open);

  // 4) 실패: 쓴 글이 남고 까닭을 쉬운 말로 알린다 · 다시 보내 성공
  await p.locator('#meGo').click(); await p.locator('#mine [data-to=set]').click();
  await p.locator('#mdFeedbackBtn').click();
  await p.locator('#myFeedback[open]').waitFor({ timeout: 5000 });
  F.mode = 'fail';
  await p.locator('#myFbCategory').selectOption('bug');
  await p.locator('#myFbBody').fill('실패해도 남는 글');
  await p.locator('#myFbSend').click();
  await p.waitForFunction(() => (document.getElementById('myFbErr')?.textContent || '').length > 0, null, { timeout: 8000 });
  assert.equal(F.sent.length, 2);
  const err500 = await p.locator('#myFbErr').textContent();
  assert.equal(err500, '지금은 의견을 받을 수 없어요. 잠시 뒤 다시 시도해 주세요.', '500 은 쉬운 말로');
  assert.equal(/500|server_error|error/i.test(err500), false, '상태 번호·영문 코드를 보이지 않는다');
  assert.deepEqual([await p.locator('#myFbBody').inputValue(), await p.locator('#myFbCategory').inputValue()], ['실패해도 남는 글', 'bug'], '실패하면 쓴 글과 고른 종류가 남는다');
  assert.equal(await p.locator('#myFbSend').isEnabled(), true, '실패하면 다시 보낼 수 있다');
  F.mode = 'limited';
  await p.locator('#myFbSend').click();
  await p.waitForFunction(() => document.getElementById('myFbErr')?.textContent === '지금은 너무 자주 보냈어요. 잠시 뒤 다시 보내 주세요.', null, { timeout: 8000 });
  assert.equal(F.sent.length, 3);
  assert.equal(await p.locator('#myFbBody').inputValue(), '실패해도 남는 글', '429 여도 쓴 글이 남는다');
  F.mode = 'ok';
  await p.locator('#myFbSend').click();
  await p.locator('#myFbDone:not([hidden])').waitFor({ timeout: 8000 });
  assert.equal(F.sent.length, 4, '다시 보내면 성공');
  assert.equal(F.sent.at(-1).body.body, '실패해도 남는 글');
  await p.locator('#myFbDone .mdBtn').click();
  await p.waitForFunction(() => !document.getElementById('myFeedback').open);

  // 5) 두 번 눌러도 한 번만 · 한글 조합 중 Enter 로 보내지 않는다
  await p.locator('#meGo').click(); await p.locator('#mine [data-to=set]').click();
  await p.locator('#mdFeedbackBtn').click();
  await p.locator('#myFeedback[open]').waitFor({ timeout: 5000 });
  await p.locator('#myFbCategory').selectOption('other');
  await p.locator('#myFbBody').fill('한 번만 보내기');
  F.wait = 400;
  const beforeTwice = F.sent.length;
  await p.evaluate(() => { const f = document.getElementById('myFeedback').querySelector('form'); f.requestSubmit(); f.requestSubmit(); document.getElementById('myFbSend').click(); });
  await p.locator('#myFbDone:not([hidden])').waitFor({ timeout: 8000 });
  await p.waitForTimeout(600);
  assert.equal(F.sent.length, beforeTwice + 1, '연달아 눌러도 한 번만 보낸다');
  F.wait = 0;
  // 한글 조합 중 Enter
  await p.locator('#myFbDone .mdBtn').click();
  await p.waitForFunction(() => !document.getElementById('myFeedback').open);
  await p.locator('#meGo').click(); await p.locator('#mine [data-to=set]').click();
  await p.locator('#mdFeedbackBtn').click();
  await p.locator('#myFeedback[open]').waitFor({ timeout: 5000 });
  await p.locator('#myFbCategory').selectOption('bug');
  await p.locator('#myFbBody').fill('조합중');
  const beforeEnter = F.sent.length;
  await p.evaluate(() => {
    const el = document.getElementById('myFbBody');
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, keyCode: 229 }));
  });
  await p.waitForTimeout(350);
  assert.equal(F.sent.length, beforeEnter, '한글 조합 중 Enter 로 보내지 않는다');
  assert.equal(await p.locator('#myFbBody').inputValue(), '조합중', '조합 중 글도 남는다');
  await p.locator('#myFeedback .mdX').click();
  await p.waitForFunction(() => !document.getElementById('myFeedback').open);

  // 6) 키보드로 열고 닫기: Enter 로 내 메뉴 → 의견 창, Escape 로 닫으면 연 자리로 초점이 돌아온다
  await p.locator('#meGo').focus();
  await p.keyboard.press('Enter');
  await p.locator('#mine[open]').waitFor({ timeout: 5000 }); await p.locator('#mine [data-to=set]').click();
  await p.locator('#mdFeedbackBtn').focus();
  await p.keyboard.press('Enter');
  await p.locator('#myFeedback[open]').waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#mine').evaluate((el) => el.open), false, '키보드로 열어도 내 메뉴는 닫힌다');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'myFbBody', '의견 창의 글 칸에 초점');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('myFeedback').open);
  await p.waitForFunction(() => document.activeElement?.id === 'meGo', null, { timeout: 3000 });
  await p.keyboard.press('Enter');
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('mine').open);
  await p.waitForFunction(() => document.activeElement?.id === 'meGo', null, { timeout: 3000 });
  const realErrors = dev.errors.filter((e) => !/Failed to load resource: the server responded with a status of (429|500)/.test(e));
  assert.deepEqual(realErrors, [], '1366 기능 시험: 화면·콘솔 오류 0');

  // 7) 탈퇴 단추는 4.1 이 아니라 5.1 안에서 탈퇴 창을 연다
  await p.locator('#meGo').click();
  await p.locator('#mine[open]').waitFor({ timeout: 5000 }); await p.locator('#mine [data-to=set]').click();
  await p.locator('#mdWithdrawGo').click();
  await p.locator('#myWithdraw[open]').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.getElementById('wdConfirm') && !document.getElementById('wdConfirm').disabled, null, { timeout: 10000 });
  const wdInfo = await p.evaluate(() => ({
    title: document.getElementById('wdTitle')?.textContent || '',
    text: document.getElementById('myWithdraw').innerText,
    hasExport: !!document.getElementById('wdExport'),
    confirmKind: document.getElementById('wdConfirmKind')?.textContent || '',
    deleteDisabled: document.getElementById('wdDelete')?.disabled
  }));
  assert.ok(wdInfo.title.includes('계정 탈퇴') && wdInfo.text.includes('30일 동안'), '5.1 안 탈퇴 창');
  assert.ok(wdInfo.hasExport && wdInfo.text.includes('기록을 먼저 내보내'), '탈퇴 전 내보내기 권함');
  assert.equal(wdInfo.confirmKind, '확인 문구', '확인 문구 입력 단계');
  assert.equal(wdInfo.deleteDisabled, true, '확인 전에는 탈퇴 단추가 잠겨 있다');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('myWithdraw').open);
  await dev.ctx.close();

  // 8) 360·390·1366: 내 메뉴·의견 창 가로 넘침 0 · 누름 칸 44px · 콘솔 오류 0
  for (const width of [360, 390, 1366]) {
    const m = await device(browser, server.origin, { width });
    const q = m.p;
    q.on('console', (msg) => { if (msg.type() === 'error') m.errors.push('console ' + msg.text()); });
    await m.go('/v51/');
    await q.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof MyData === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await q.locator('#meGo').click();
    await q.locator('#mine[open]').waitFor({ timeout: 5000 }); await q.locator('#mine [data-to=set]').click();
    await q.mouse.move(0, 0);
    const mineOver = await q.evaluate(() => {
      const box = document.getElementById('mine'), r = box.getBoundingClientRect(), out = [];
      for (const el of box.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && (b.left < r.left - 1 || b.right > r.right + 1)) out.push(el.tagName + '.' + el.className); }
      return { doc: document.documentElement.scrollWidth - innerWidth, box: box.scrollWidth - box.clientWidth, out: out.slice(0, 5) };
    });
    assert.ok(mineOver.doc <= 0, width + ': 내 메뉴 화면 가로 넘침 ' + mineOver.doc);
    assert.ok(mineOver.box <= 0, width + ': 내 메뉴 상자 가로 넘침 ' + mineOver.box);
    assert.deepEqual(mineOver.out, [], width + ': 내 메뉴 밖으로 넘친 것 0');
    const mineHits = await q.evaluate(auditHitOwners, { within: '#mine' });
    assert.ok(mineHits.count >= 8, width + ': 내 메뉴 누름 칸 수 ' + mineHits.count);
    assert.ok(mineHits.overflowX <= 0, width + ': 내 메뉴 누름 칸 가로 넘침 ' + mineHits.overflowX);
    assert.deepEqual(mineHits.small, [], width + ': 내 메뉴 누름 칸 44px');
    assert.deepEqual(mineHits.misses, [], width + ': 내 메뉴 누름 칸을 가리는 것 0');
    assert.deepEqual(mineHits.overlaps, [], width + ': 내 메뉴 누름 칸 겹침 0');
    await q.locator('#mdFeedbackBtn').click();
    await q.locator('#myFeedback[open]').waitFor({ timeout: 5000 });
    await q.mouse.move(0, 0);
    const fbOver = await q.evaluate(() => {
      const box = document.getElementById('myFeedback'), r = box.getBoundingClientRect(), out = [];
      for (const el of box.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && (b.left < r.left - 1 || b.right > r.right + 1)) out.push(el.tagName + '.' + el.className); }
      return { doc: document.documentElement.scrollWidth - innerWidth, box: box.scrollWidth - box.clientWidth, out: out.slice(0, 5) };
    });
    assert.ok(fbOver.doc <= 0, width + ': 의견 창 화면 가로 넘침 ' + fbOver.doc);
    assert.ok(fbOver.box <= 0, width + ': 의견 창 상자 가로 넘침 ' + fbOver.box);
    assert.deepEqual(fbOver.out, [], width + ': 의견 창 밖으로 넘친 것 0');
    const ctxTight = await q.evaluate(() => [...document.querySelectorAll('#myFbCtx label')].map((l) => { const b = l.getBoundingClientRect(); return { h: b.height, w: b.width }; }).filter((x) => x.h < 43.5 || x.w < 43.5));
    assert.deepEqual(ctxTight, [], width + ': 의견 창 함께 보낼 정보 줄 44px');
    await q.evaluate(() => { document.getElementById('myFeedback').scrollTop = 0; });
    await q.mouse.move(0, 0);
    const fbTop = await q.evaluate(auditHitOwners, { within: '#myFeedback' });
    await q.evaluate(() => { const box = document.getElementById('myFeedback'); box.scrollTop = box.scrollHeight; });
    await q.waitForTimeout(80);
    await q.mouse.move(0, 0);
    const fbBot = await q.evaluate(auditHitOwners, { within: '#myFeedback' });
    const fbNames = new Set([...fbTop.rows, ...fbBot.rows].map((r) => r.name));
    assert.ok(fbNames.size >= 5, width + ': 의견 창 누름 칸 수 ' + fbNames.size);
    for (const [part, hits] of [['위', fbTop], ['아래', fbBot]]) {
      assert.ok(hits.overflowX <= 0, width + ' 의견 창 ' + part + ' 누름 칸 가로 넘침 ' + hits.overflowX);
      assert.deepEqual(hits.small, [], width + ' 의견 창 ' + part + ' 누름 칸 44px');
      assert.deepEqual(hits.misses, [], width + ' 의견 창 ' + part + ' 누름 칸을 가리는 것 0');
      assert.deepEqual(hits.overlaps, [], width + ' 의견 창 ' + part + ' 누름 칸 겹침 0');
    }
    await q.locator('#myFeedback .mdX').click();
    await q.waitForFunction(() => !document.getElementById('myFeedback').open);
    assert.deepEqual(m.errors, [], width + ': 화면·콘솔 오류 0');
    await m.ctx.close();
  }

  // 9) 손님 첫 화면 아래: 약관·처리방침 링크(새 창, noopener)와 의견 보내기 · 내보내기는 없다 · 넘침 0 · 44px
  for (const width of [360, 390, 1366]) {
    const g = await heroGuest(browser, server.origin, width, '/v51/');
    g.p.on('console', (msg) => { if (msg.type() === 'error') g.errors.push('console ' + msg.text()); });
    await g.p.waitForFunction(() => typeof MyData === 'object' && !!document.getElementById('myDataFoot'), null, { timeout: 10000 });
    const foot = await g.p.evaluate(() => {
      const f = document.getElementById('myDataFoot');
      return {
        display: getComputedStyle(f).display, text: f.innerText,
        exportBtn: !!document.getElementById('mdExport'), exportText: document.body.innerText.includes('기록 내보내기'),
        links: [...f.querySelectorAll('a')].map((a) => [a.textContent.trim(), a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]),
        doc: document.documentElement.scrollWidth - innerWidth, sw: f.scrollWidth, cw: f.clientWidth,
        small: [...f.querySelectorAll('button,a')].map((e) => ({ t: e.textContent.trim(), w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height })).filter((x) => x.w < 43.5 || x.h < 43.5),
        hasFeedback: [...f.querySelectorAll('button')].some((b) => b.textContent.trim() === '의견 보내기')
      };
    });
    assert.notEqual(foot.display, 'none', width + ': 손님 첫 화면 아래 줄이 보인다');
    assert.ok(foot.hasFeedback, width + ': 손님도 의견 보내기 열 수 있다');
    assert.equal(foot.exportBtn || foot.exportText, false, width + ': 손님에게 기록 내보내기가 없다');
    assert.deepEqual(foot.links, [['개인정보 처리방침', 'https://auth.padiem.net/privacy#lovetree', '_blank', 'noopener'], ['이용약관', 'https://auth.padiem.net/terms', '_blank', 'noopener']], width + ': 손님 첫 화면 약관·처리방침 링크');
    assert.ok(foot.doc <= 0 && foot.sw <= foot.cw, width + ': 손님 첫 화면 가로 넘침 0');
    assert.deepEqual(foot.small, [], width + ': 손님 아래 줄 누름 칸 44px');
    await g.p.evaluate(() => { const d = document.getElementById('door'); d.scrollTop = d.scrollHeight; });
    await g.p.waitForTimeout(100);
    const vis = await g.p.evaluate(() => { const b = document.getElementById('myDataFoot').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, inner: innerHeight }; });
    assert.ok(vis.top < vis.inner && vis.bottom <= vis.inner + 1, width + ': 아래로 구르면 첫 화면 아래 줄이 보인다 ' + JSON.stringify(vis));
    assert.deepEqual(g.errors, [], width + ': 손님 첫 화면 화면·콘솔 오류 0');
    await g.ctx.close();
  }
});

test('#3063 v6.25 북마크 트리 이름: 뒤로 가서 다른 묶음을 고르면 이름과 담는 법을 새로 정하고, 직접 적은 이름과 고른 담는 법은 지킨다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const { p, errors, ctx } = await bringPage(browser, server, { width }), tag = width + ': ';
    const folders = [[['웃음'], 1, 2, 3], [['첫눈'], 4, 5, 6], [['무대'], ...span(7, 45)]].map(([[n], ...ids]) => [[n + width], ...ids.map((i) => i + width * 100)]);
    await giveFile(p, bookmarkFile('chrome', folders));
    if (await p.locator('#bring .brYears').count()) await p.locator('#bring .brGo').click();
    const pick = async (...names) => {
      for (const [[n]] of folders) {
        const c = p.locator('#bring .brItem', { has: p.locator('.brTxt b', { hasText: n }) }).locator('.brChk');
        if ((await c.getAttribute('aria-pressed') !== 'false') !== names.includes(n.replace(String(width), ''))) await c.click();
      }
      await p.locator('#bring .brGo').click(); await p.locator('#bring .brWays').waitFor();
      assert.deepEqual(await bringAudit(p), [], tag + names.join('+'));
    };
    const back = () => p.locator('#bring header .round').first().click(), way = (i) => p.locator('#bring .brWays button').nth(i).click();
    const now = () => p.evaluate((w) => ({ way: [...document.querySelectorAll('#bring .brWays button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true'), ways: document.querySelectorAll('#bring .brWays button').length, names: [...document.querySelectorAll('#bring .brNames input')].map((i) => i.value.replace(String(w), '')) }), width);
    const name = p.locator('#bring .brNames input');
    await pick('웃음', '첫눈');
    assert.deepEqual([...(await now()).names].sort(), ['웃음', '첫눈'], tag + '처음에는 묶음마다'); assert.equal((await now()).ways, 2, tag + '30개까지는 나눠 담기가 없다');
    await way(0); const first = (await now()).names[0];
    // 앞에서 정해진 이름은 고른 묶음이 바뀌면 남지 않는다. 직접 고른 담는 법은 남는다.
    await back(); await pick('첫눈', '무대');
    let s = await now(); assert.equal(s.way, 0, tag + '직접 고른 [트리 하나에]'); assert.ok(['첫눈', '무대'].includes(s.names[0]) && first === '웃음', tag + '이름은 지금 고른 묶음에서: ' + first + ' → ' + s.names[0]); assert.equal(s.ways, 3, tag + '42개라 나눠 담기가 있다');
    // 직접 적은 이름은 지킨다. 비우면 다시 저절로 정한다.
    await name.fill('내가 적은 이름'); await back(); await pick('웃음', '첫눈');
    assert.deepEqual(await now(), { way: 0, ways: 2, names: ['내가 적은 이름'] }, tag + '직접 적은 이름과 담는 법');
    await name.fill(''); await back(); await pick('첫눈', '무대');
    assert.notEqual((await now()).names[0], '', tag + '비운 이름은 새로 정한다');
    // 나눠 담기를 골랐다가 30개 아래로 줄면 나눠 담기가 남지 않는다.
    await way(2); assert.equal((await now()).way, 2); await back(); await pick('웃음', '첫눈');
    s = await now(); assert.equal(s.way, 1, tag + '6개는 묶음마다'); assert.equal(s.ways, 2);
    // 묶음마다의 이름은 그 묶음에만 붙는다.
    await name.nth(s.names.indexOf('첫눈')).fill('첫눈 새 이름'); await back(); await pick('첫눈', '무대');
    assert.deepEqual([...(await now()).names].sort(), ['무대', '첫눈 새 이름'], tag + '묶음마다의 이름');
    if (width === 390 && process.env.LT_SHOT) await p.screenshot({ path: process.env.LT_SHOT + '/390-bookmark.png' });
    // 파일을 다시 고르면 앞에서 적고 고른 것이 남지 않는다.
    await p.locator('#bring header .round').last().click(); await giveFile(p, bookmarkFile('chrome', folders));
    if (await p.locator('#bring .brYears').count()) await p.locator('#bring .brGo').click();
    await pick('첫눈', '무대'); assert.deepEqual([(await now()).way, [...(await now()).names].sort()], [1, ['무대', '첫눈']], tag + '새 파일');
    await p.locator('#bring header .round').last().click();
    // 영상이 하나뿐이던 같은 이름의 트리는 이어 담기가 된다.
    const solo = '하나뿐' + width, only = (...ids) => bookmarkFile('chrome', [[[solo], ...ids.map((i) => i + width * 100)]]);
    for (const ids of [[50], [50, 51, 52]]) {
      await giveFile(p, only(...ids)); await p.locator('#bring .brGo').click(); await p.locator('#bring .brDone').waitFor({ timeout: 20000 });
      await p.waitForFunction(() => [...document.querySelectorAll('#bring .brCard')].every((b) => !b.disabled)); await p.locator('#bring header .round').last().click();
    }
    const mine = (await serverTrees(server)).filter((x) => (x.title || x.name || '').startsWith(solo));
    assert.deepEqual(mine.map((x) => x.moments.length), [3], tag + '같은 이름의 트리 하나에 이어 담긴다');
    assert.deepEqual(errors, [], tag + '콘솔 오류 0'); await ctx.close();
  }
});

test('#3063 v6.26 덜 열렸을 때 누른 메뉴: 마지막 하나만 다 열린 뒤 한 번, 밝기는 바로, 다른 화면·불러오기 실패·손님, Esc 오류 0, 전체 보기 이름과 끌기', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const early = async (dev, act, { fail = false } = {}) => {
    let open; const gate = new Promise((r) => { open = r; });
    const slow = async (r) => { await gate; await r.continue(); };
    await dev.ctx.route('**/v51/limone/main.js', slow);
    if (fail) await dev.ctx.route('**/api/account', (r) => r.fulfill({ status: 502, json: { error: { code: 'upstream_invalid_response' } } }));
    await dev.p.goto(server.origin + '/v51/', { waitUntil: 'commit' });
    await dev.p.waitForFunction(() => typeof LT === 'object' && typeof Rights === 'object' && typeof Calm === 'object', null, { timeout: 20000 });
    assert.equal(await dev.p.evaluate(() => document.documentElement.classList.contains('up')), false, '아직 덜 열렸다');
    await dev.p.evaluate(() => { window.__opened = 0; new MutationObserver(() => { if (!document.getElementById('composer').hidden) window.__opened++; }).observe(document.getElementById('composer'), { attributes: true, attributeFilter: ['hidden'] }); });
    await dev.p.evaluate(act); const mid = await look(dev.p);
    open(); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 }); await dev.p.waitForTimeout(500);
    await dev.ctx.unroute('**/v51/limone/main.js'); if (fail) await dev.ctx.unroute('**/api/account');
    return { mid, end: await look(dev.p) };
  };
  const look = (p) => p.evaluate(() => ({ path: location.pathname, composer: !document.getElementById('composer').hidden, join: document.getElementById('join').open, theme: document.documentElement.dataset.theme || 'dark', opened: window.__opened, fail: !document.getElementById('loadFail').hidden }));
  const press = (...ks) => 'for(const k of ' + JSON.stringify(ks) + ')document.querySelector("#homeTop [data-do="+k+"],#menu [data-do="+k+"]").click()';
  for (const width of [390, 1366]) {
    const me = await device(browser, server.origin, { width }), tag = width + ': ';
    let r = await early(me, press('games'));
    assert.deepEqual([r.mid.path, r.end.path], ['/v51/', '/v51/play'], tag + '[놀이]는 다 열린 뒤');
    r = await early(me, press('games', 'add', 'space'));
    assert.deepEqual([r.end.path, r.end.opened], ['/v51/space', 0], tag + '여러 개면 마지막 [나의 공간]만');
    r = await early(me, press('add', 'add'));
    assert.deepEqual([r.mid.composer, r.end.composer, r.end.opened], [false, true, 1], tag + '[담기]는 한 번만');
    r = await early(me, press('light')); assert.notEqual(r.mid.theme, 'light' === r.end.theme ? 'dark' : 'light', tag + '밝기는 바로');
    r = await early(me, press('space') + ';dispatchEvent(new PopStateEvent("popstate"))');
    assert.equal(r.end.path, '/v51/', tag + '그사이 다른 화면으로 갔으면 하지 않는다');
    r = await early(me, press('add'), { fail: true });
    assert.deepEqual([r.end.fail, r.end.composer, r.end.opened], [true, false, 0], tag + '불러오기 실패 화면에서는 하지 않는다');
    me.errors.length = 0;      // 위에서 일부러 낸 502 기록
    r = await early(me, 'document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
    assert.deepEqual(me.errors, [], tag + '덜 열렸을 때 Esc 를 눌러도 오류 0');
    // 전체 보기: 긴 이름이 [순간 n/m] 과 겹치지 않고, 끌어도 글자가 골라지지 않는다.
    const key = await saveTree(me, { name: '오래 두고 보는 우리 트리 이름이 아주 길어요', skin: 'love' }); await me.go('/v51/tree?t=' + key);
    await me.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree); await me.p.evaluate(() => document.getElementById('seeBig').click()); await me.p.waitForTimeout(500);
    const [a, b, s] = await me.p.evaluate(() => ['#treeName', '#seeCount', '#treeShape'].map((q) => { const x = document.querySelector(q).getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; }));
    assert.ok(a.r <= b.l || a.b <= b.t, tag + '이름과 순간 수가 겹치지 않는다 ' + JSON.stringify([a, b])); assert.ok(a.r - a.l > 200, tag + '이름 자리가 넉넉하다 ' + (a.r - a.l));
    await me.p.mouse.move(s.l + (s.r - s.l) * 0.4, s.t + 30); await me.p.mouse.down(); await me.p.mouse.move(s.l + (s.r - s.l) * 0.6, s.b - 80, { steps: 6 }); await me.p.mouse.up();
    assert.equal((await me.p.evaluate(() => getSelection().toString())).trim(), '', tag + '끌어도 글자가 골라지지 않는다');
    // 전체 보기의 그림책 책등과 LP 커버가 댓글·메모 단추에 가리지 않는다.
    for (const [skin, sel] of [['book', /^\d/], ['lp', /./]]) {
      await me.go('/v51/tree?t=' + await saveTree(me, { name: '책등 ' + skin, skin })); await me.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree);
      await me.p.evaluate(() => document.getElementById('seeBig').click()); await me.p.waitForTimeout(600);
      if (skin === 'book') assert.equal(await me.p.locator('#treeShape button[aria-label="책 펼치기"]').count(), 0, tag + '그림책의 전체 보기는 펼친 책이다');
      const over = await me.p.evaluate((words) => { const box = (e) => e.getBoundingClientRect(), floats = [...document.querySelectorAll('#treePage button.round.wTalk,#treePage button.round.wMemo')].filter((e) => e.getClientRects().length).map(box), rows = [...document.querySelector('#treeShape .limeBox').shadowRoot.querySelectorAll('button')].filter((e) => e.getClientRects().length && new RegExp(words).test((e.textContent + (e.ariaLabel || '')).trim())); return { floats: floats.length, rows: rows.length, hit: rows.filter((e) => { const a = box(e); return floats.some((b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1); }).length }; }, sel.source);
      assert.equal(over.floats, 2, tag + skin + ' 떠 있는 단추 둘'); assert.ok(over.rows >= 3, tag + skin + ' ' + over.rows); assert.equal(over.hit, 0, tag + skin + ': 단추에 가린 것 0');
    }
    assert.deepEqual(me.errors, [], tag + '오류 0'); await me.ctx.close();
    const guest = await page(browser, server.origin, { width });
    r = await early(guest, press('trees')); assert.deepEqual([r.mid.join, r.end.join, r.end.path], [false, true, '/v51/'], tag + '손님은 다 열린 뒤 로그인 창');
    await guest.ctx.close();
  }
});

test('#3063 v6.27 사용법: 모든 줄·놀이 열둘·모양 열다섯, 적힌 단추가 화면에 있다, 손님은 로그인 창, 자판, 여섯 말 × 360·390·1366 넘침 0·누름 44', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [{ owner: { handle: 'karina' }, card: { shareId: 'abc', title: 'K' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const me = await device(browser, server.origin, { width: 390 }), { p } = me, mine = p.locator('#mine'), shot = (n) => (process.env.LT_SHOT ? p.screenshot({ path: process.env.LT_SHOT + '/' + n + '.png' }) : null);
  p.on('console', (m) => { if (m.type() === 'error') me.errors.push(m.text() + ' ' + m.location().url); });
  const up = () => p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  const open = async (...to) => { await p.locator('#meGo').click(); await mine.waitFor(); await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((a) => a.finished))); for (const k of to) await mine.locator('[data-to=' + k + ']').click(); };
  const audit = async (tag) => {
    const a = await p.evaluate(auditHitOwners, { within: '#mine' });
    const over = await p.evaluate(() => { const d = document.getElementById('mine'), r = d.getBoundingClientRect(); return [document.documentElement.scrollWidth > innerWidth && 'doc', d.scrollWidth > d.clientWidth && 'box', (r.left < -0.5 || r.right > innerWidth + 0.5) && 'out', ...[...d.querySelectorAll('button,summary,li,p,b,small,span')].filter((e) => e.getClientRects().length && e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > r.right + 0.5)).map((e) => 'cut ' + e.textContent.slice(0, 20)), /undefined|\bnull\b|NaN|\{[a-z]\}|pal_|use[A-Z]/.test(d.innerText) && 'text'].filter(Boolean); });
    assert.deepEqual([a.misses, a.small, a.overlaps, over], [[], [], [], []], tag);
  };
  // 화면에 보이는 단추 이름(그림자 뿌리 안까지)
  const labels = () => p.evaluate(() => { const out = []; const walk = (r) => { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); if (e.matches('button,a,h2,label') && e.getClientRects().length) out.push((e.textContent + ' ' + (e.ariaLabel || '') + ' ' + (e.title || '')).replace(/\s+/g, ' ')); } }; walk(document); return out; });
  const marks = (text) => [...text.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);

  // 1) 글에 적은 단추가 실제 화면에 있다
  await me.go('/v51/'); await up(); let seen = await labels();
  await open(); seen.push(...await labels()); await mine.locator('[data-to=set]').click(); seen.push(...await labels()); await mine.locator('.mnX').click();
  await me.go('/v51/moments'); await up(); await p.locator('#moments .siftSort button').first().waitFor(); seen.push(...await labels());
  await me.go('/v51/lovees'); await up(); await p.locator('#loveesPage button', { hasText: '팔로우' }).first().waitFor(); seen.push(...await labels());
  const key = await saveTree(me, { memo: '첫 메모' }); await me.go('/v51/tree?t=' + key); await up(); await p.locator('#seeShape').waitFor(); seen.push(...await labels());
  await p.locator('#treePage button', { hasText: /^공유$/ }).first().click(); await p.locator('#share[open]').waitFor(); seen.push(...await labels()); await p.keyboard.press('Escape');
  await me.go('/v51/'); await up(); await p.locator('#menu [data-do=add]').click(); await p.locator('#bringAdd').waitFor(); seen.push(...await labels());
  await me.go('/v51/'); await up(); await p.locator('#aiGo').click(); await p.locator('#askLog .hub').waitFor(); seen.push(...await labels()); seen.push(await p.evaluate(() => T('mk_make', { n: 3 }))); await p.locator('.hbCards button').first().click(); await p.locator('#askBox.deep').waitFor(); seen.push(...await labels()); await p.locator('#askClose').click();
  await open('help', 'use');
  const rows = await mine.evaluate((d) => [...d.querySelectorAll('details')].map((x) => ({ name: x.querySelector('b').textContent, open: x.open, lines: [...x.querySelectorAll('li')].map((l) => l.textContent) })));
  assert.deepEqual(rows.map((r) => r.name), ['순간 담기', '북마크 옮기기', '느낌과 메모', '보는 순서와 전체 보기', '공유하기', '내 이야기 엮기', 'AI에게 묻기', '신고와 차단', '말로 부탁해서 트리 만들기', '유튜브 재생목록 가져오기'], '디자인의 줄에서 아직 없는 둘을 뺀 열 줄'); assert.ok(rows.every((r) => !r.open), '처음에는 모두 접혀 있다');
  for (const r of rows) { assert.ok(r.lines.length > 0, r.name); for (const m of marks(r.lines.join())) if (m !== '북마크 내보내기') assert.ok(seen.some((s) => s.includes(m.replace('+ ', ''))), r.name + ': [' + m + '] 단추가 화면에 있다'); }
  assert.doesNotMatch(rows.map((r) => r.lines.join()).join(), /포인트|블로그|끌어다|\[보내기\]|크게 보기/, '5.1 에 없는 것은 적지 않는다');
  for (let i = 0; i < rows.length; i++) { await mine.locator('summary').nth(i).click(); assert.deepEqual(await mine.evaluate((d) => [...d.querySelectorAll('details')].flatMap((x, n) => (x.open ? [n] : []))), [i], rows[i].name + ' 하나만 열린다'); await audit('사용법 ' + rows[i].name); }
  await mine.locator('summary').last().click(); assert.equal(await mine.locator('details[open]').count(), 0, '다시 누르면 접힌다'); await mine.evaluate((d) => { d.scrollTop = 0; }); await shot('390-use');

  // 2) 놀이: 열두 가지 이름과 한 줄, 누르면 창이 닫히고 그 놀이가 열린다
  await mine.locator('[data-to=usePlay]').click(); await audit('놀이 390'); await shot('390-plays');
  const plays = await mine.evaluate((d) => [...d.querySelectorAll('[data-play]')].map((b) => ({ id: b.dataset.play, name: b.querySelector('b').textContent, said: b.querySelector('small')?.textContent || '' })));
  assert.equal(plays.length, 12); for (const x of plays) assert.equal(!!x.name && !!x.said, x.id !== 'whothis', x.id);
  assert.deepEqual(await mine.locator('.mnG').allTextContents(), ['입덕 순간', '명장면', '웃참', '덕력 테스트', '다시 피어난 순간', '같이 하기'], '분류는 놀이 메뉴의 이름');
  await mine.locator('.mnBack').click(); assert.equal(await p.evaluate(() => document.activeElement.dataset.to), 'usePlay', '뒤로 가면 누른 줄로');
  for (const x of plays) {
    await me.go('/v51/'); await up(); await open('help', 'use', 'usePlay'); await mine.locator('[data-play=' + x.id + ']').focus(); await p.keyboard.press('Enter');
    await p.waitForFunction(() => !document.getElementById('mine').open && !!Arcade.on, null, { timeout: 10000 });
  }

  // 3) 모양: 디자인의 열다섯 가지가 한 번씩(재생목록 · 서른 칸은 모양 메뉴에만 있다), 하나만 열리고, 적힌 단추가 그 모양 화면에 있다
  await me.go('/v51/'); await up(); await open('help', 'use', 'useShape');
  const shapes = await mine.evaluate((d) => [...d.querySelectorAll('[data-shape]')].map((b) => b.dataset.shape)), said = {};
  assert.deepEqual([...shapes].sort(), (await p.evaluate(() => Object.keys(SHAPES).filter((k) => k !== 'list' && k !== 'cells'))).sort(), '열다섯 모양이 한 번씩'); assert.equal(shapes.length, 15);
  for (const id of shapes) {
    await mine.locator('[data-shape=' + id + ']').click();
    const on = await mine.evaluate((d) => ({ on: [...d.querySelectorAll('[aria-expanded=true]')].map((b) => b.dataset.shape), text: [...d.querySelectorAll('.mnHows ol')].filter((o) => o.getClientRects().length).map((o) => o.innerText) }));
    assert.deepEqual(on.on, [id]); assert.equal(on.text.length, 1, id); said[id] = on.text[0]; await audit('모양 ' + id);
  }
  await mine.locator('[data-shape=' + shapes.at(-1) + ']').focus(); await p.keyboard.press('Enter'); assert.equal(await mine.locator('[aria-expanded=true]').count(), 0, '다시 누르면 닫힌다');
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.getElementById('mine').open), false, 'Esc 로 닫힌다');
  await me.go('/v51/tree?t=' + key); await up();
  for (const id of shapes.filter((id) => marks(said[id]).length)) {
    await p.locator('#seeShape').click(); await p.locator('#shapeMenu button', { hasText: await p.evaluate((id) => SHAPES[id].name, id) }).first().click(); await p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id); await p.waitForTimeout(400);
    let on = await labels(); if (id === 'calendar') { await p.locator('#treeShape button', { hasText: '한 장 뜯기' }).click(); await p.waitForTimeout(700); on.push(...await labels()); } if (id === 'book') { await p.locator('#treeShape button[aria-label="책 펼치기"]').click(); await p.waitForTimeout(700); on.push(...await labels()); }
    for (const m of marks(said[id])) assert.ok(on.some((s) => s.includes(m)), id + ': [' + m + '] 단추가 화면에 있다');
  }

  // 4) 여섯 말 × 360·390·1366, 태국어는 글꼴이 없는 기기도
  const all = async (lang, tag) => {
    await me.go('/v51/?lang=' + lang); await up(); await open('help', 'use');
    for (const [width, height] of [[360, 640], [390, 844], [1366, 768]]) {
      await p.setViewportSize({ width, height }); await audit(tag + width + ' 사용법');
      await mine.locator('[data-to=usePlay]').click(); await audit(tag + width + ' 놀이'); await mine.locator('.mnBack').click();
      await mine.locator('[data-to=useShape]').click(); await mine.locator('[data-shape=board]').click(); await audit(tag + width + ' 모양');
      if (lang === 'ko' && width === 1366) await shot('1366-shapes');
      await mine.locator('.mnBack').click();
    }
  };
  for (const lang of LANGS5) await all(lang, lang + ' ');
  await noThaiFont(p); await all('th', '글꼴 없는 th ');
  assert.deepEqual(me.errors, [], '콘솔 오류 0'); await me.ctx.close();

  // 5) 손님이 얼굴 자리를 누르면 로그인 창
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }); await g.go('/v51/'); await g.p.waitForFunction(() => document.documentElement.classList.contains('up'));
    await g.p.evaluate(() => Mine.open()); await g.p.locator('#join[open]').waitFor(); assert.equal(await g.p.evaluate(() => document.getElementById('mine').open), false, width + ': 손님에게는 내 메뉴가 열리지 않는다');
    assert.deepEqual(g.errors, [], width + ': 손님 오류 0'); await g.ctx.close();
  }
});

// #3115 5.1 내 메뉴 추가: 운영 공지 띠·목록(#17), 내 의견과 운영 답변(#18), 공개 아이디(#9), 한마디·대표 트리(#10).
// 서버 경로는 4.1 과 같으므로 이 시험은 페이지 경로에서 답을 흉내 내어 화면과 저장 열쇠·요청 모양을 본다.
test('#3115 5.1 내 메뉴: 운영 공지·내 의견·공개 아이디·프로필의 요청·오류·안 읽음 표시와 띠 겹침 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const noticeCalls = [], postCalls = [], handleCalls = [], profileCalls = [];
  let notices = [
    { id: 'notice-crit', kind: 'maintenance', priority: 'critical', title: '서비스 점검 안내', body: '잠시 뒤 다시 열려요.', link: { label: '점검 안내', path: '/v51/' }, channels: ['list', 'banner'], pinned: true, dismissible: false, endsAt: null, publishedAt: '2026-12-20T09:00:00.000Z', seen: false, dismissed: false },
    { id: 'notice-new', kind: 'feature', priority: 'info', title: '새 기능 안내', body: '새 기능이 열렸어요.', link: { label: '', path: '' }, channels: ['list'], pinned: false, dismissible: true, endsAt: null, publishedAt: '2026-12-22T09:00:00.000Z', seen: false, dismissed: false },
    { id: 'notice-read', kind: 'guide', priority: 'info', title: '이미 본 공지', body: '읽은 공지예요.', link: { label: '', path: '' }, channels: ['list'], pinned: false, dismissible: true, endsAt: null, publishedAt: '2026-12-19T09:00:00.000Z', seen: true, dismissed: false }
  ];
  let nextReplyId = 104;
  let posts = [
    { id: 1, kind: 'opinion', title: '첫 줄', body: '첫 줄\n자세한 의견', status: 'reviewing', createdAt: '2026-12-21T03:00:00.000Z', replies: [
      { id: 101, body: '운영 답변입니다', createdAt: '2026-12-21T04:00:00.000Z', edited: false, mine: false, canEdit: false, canDelete: false, authorName: '운영센터' },
      { id: 102, body: '제 덧붙임', createdAt: '2026-12-21T05:00:00.000Z', edited: true, mine: true, canEdit: true, canDelete: true }
    ] },
    { id: 2, kind: 'opinion', title: '고친 의견', body: '고친 의견', status: 'fixed', issueNumber: 123, createdAt: '2026-12-20T03:00:00.000Z', replies: [
      { id: 103, body: '다시 열어요', createdAt: '2026-12-20T04:00:00.000Z', edited: false, mine: false, canEdit: false, canDelete: false, authorName: '운영센터' }
    ] },
    { id: 3, kind: 'journal', title: '오늘 일지', body: '일지 본문', status: 'received', createdAt: '2026-12-19T03:00:00.000Z', replies: [] }
  ];
  let currentHandle = 'tester_a';
  let profile = {
    bio: '기존 한마디', bioHidden: true, representativeTreeId: 'tree-b', representativeActive: true,
    choices: [
      { treeId: 'tree-a', shareId: 'share-a-000000000001', title: '첫 트리' },
      { treeId: 'tree-b', shareId: 'share-b-000000000002', title: '둘째 트리' }
    ]
  };

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'ko-KR', reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, new_id: { asked: true } })); } catch {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text() + ' @ ' + m.location().url); });
  await p.route('**/api/notices**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    noticeCalls.push({ method, path });
    if (path === '/api/notices' && method === 'GET') return route.fulfill({ json: { items: notices.map(({ dismissed, ...row }) => clone(row)), unreadCount: notices.filter((row) => !row.seen).length } });
    if (path === '/api/notices/active' && method === 'GET') return route.fulfill({ json: { items: notices.filter((row) => row.channels.includes('banner') && !row.dismissed).map(({ dismissed, ...row }) => clone(row)) } });
    const receipt = /^\/api\/notices\/([^/]+)\/(seen|dismiss|click)$/.exec(path);
    if (receipt && method === 'POST') {
      const row = notices.find((x) => x.id === decodeURIComponent(receipt[1]));
      if (row && receipt[2] === 'seen') row.seen = true;
      if (row && receipt[2] === 'dismiss') row.dismissed = true;
      return route.fulfill({ json: { ok: true, noticeId: row?.id || '' } });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
  });
  await p.route('**/api/board/mine**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    const body = method === 'GET' ? null : (() => { try { return req.postDataJSON(); } catch { return null; } })();
    postCalls.push({ method, path, body });
    if (path === '/api/board/mine' && method === 'GET') return route.fulfill({ json: { posts: clone(posts) } });
    const follow = /^\/api\/board\/mine\/([0-9]+)\/followup$/.exec(path);
    if (follow && method === 'POST') {
      const post = posts.find((x) => x.id === Number(follow[1]));
      const text = String(body?.body || '').trim();
      if (!post || post.kind !== 'opinion' || !text) return route.fulfill({ status: 400, json: { error: { code: 'body_required' } } });
      if (post.status === 'fixed' || post.status === 'closed') { post.status = 'reviewing'; delete post.issueNumber; }
      const reply = { id: nextReplyId++, body: text, createdAt: new Date().toISOString(), edited: false, mine: true, canEdit: true, canDelete: true };
      post.replies.push(reply);
      return route.fulfill({ status: 201, json: { followup: { ...reply, status: post.status } } });
    }
    const item = /^\/api\/board\/mine\/([0-9]+)\/followup\/([0-9]+)$/.exec(path);
    if (item) {
      const post = posts.find((x) => x.id === Number(item[1]));
      const reply = post?.replies.find((x) => x.id === Number(item[2]));
      if (!post || !reply) return route.fulfill({ status: 404, json: { error: { code: 'followup_not_found' } } });
      if (method === 'PATCH') {
        const text = String(body?.body || '').trim();
        if (!text) return route.fulfill({ status: 400, json: { error: { code: 'body_required' } } });
        reply.body = text; reply.edited = true;
        if (post.status === 'fixed' || post.status === 'closed') { post.status = 'reviewing'; delete post.issueNumber; }
        return route.fulfill({ json: { followup: { ...reply, status: post.status } } });
      }
      if (method === 'DELETE') {
        post.replies = post.replies.filter((x) => x.id !== reply.id);
        return route.fulfill({ json: { deleted: true, id: reply.id } });
      }
    }
    return route.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
  });
  await p.route('**/api/account/handle**', async (route) => {
    const req = route.request(), method = req.method();
    const body = method === 'GET' ? null : (() => { try { return req.postDataJSON(); } catch { return null; } })();
    handleCalls.push({ method, body });
    if (method === 'GET') return route.fulfill({ json: { handle: currentHandle, source: 'auto', changedAt: null } });
    if (method !== 'PUT') return route.fulfill({ status: 405, json: { error: { code: 'method_not_allowed' } } });
    const want = String(body?.handle ?? '').trim().toLowerCase();
    if (want === 'ab') return route.fulfill({ status: 400, json: { error: { code: 'handle_invalid', message: '공개 아이디는 영문 소문자·숫자·밑줄 3~20자이며 영문이나 숫자로 시작해요.' } } });
    if (want === 'admin') return route.fulfill({ status: 400, json: { error: { code: 'handle_reserved', message: '이 아이디는 사용할 수 없어요. 다른 아이디를 골라 주세요.' } } });
    if (want === 'taken_id') return route.fulfill({ status: 409, json: { error: { code: 'handle_taken', message: '이미 누군가 쓰는 공개 아이디예요. 다른 아이디를 골라 주세요.', suggestions: ['taken_id_101', 'taken_id_202', 'taken_id_303'] } } });
    if (want === 'cooldown_id') return route.fulfill({ status: 429, json: { error: { code: 'handle_change_too_soon', message: '공개 아이디는 30일에 한 번 바꿀 수 있어요.', nextChangeAt: '2026-12-30T09:00:00.000Z' } } });
    if (want === 'new_id') { currentHandle = 'new_id'; return route.fulfill({ json: { handle: 'new_id', source: 'chosen', changedAt: new Date().toISOString() } }); }
    return route.fulfill({ status: 400, json: { error: { code: 'handle_invalid' } } });
  });
  await p.route('**/api/community/me/profile', async (route) => {
    const req = route.request(), method = req.method();
    const body = method === 'GET' ? null : (() => { try { return req.postDataJSON(); } catch { return null; } })();
    profileCalls.push({ method, body });
    if (method === 'GET') return route.fulfill({ json: { profile: clone(profile) } });
    if (method !== 'PUT') return route.fulfill({ status: 405, json: { error: { code: 'method_not_allowed' } } });
    if (body?.bio === '연락처 010-1234-5678') return route.fulfill({ status: 400, json: { error: { code: 'profile_bio_contact', message: '한마디에는 웹 주소·이메일·전화번호를 넣을 수 없어요.' } } });
    if (body?.bio === '대표 오류') return route.fulfill({ status: 400, json: { error: { code: 'profile_tree_not_public', message: '둘러보기에 나오는 내 트리만 대표로 고를 수 있어요.' } } });
    profile.bio = typeof body?.bio === 'string' && body.bio.trim() ? body.bio.trim() : null;
    profile.bioHidden = false;
    profile.representativeTreeId = body?.representativeTreeId || null;
    profile.representativeActive = profile.choices.some((row) => row.treeId === profile.representativeTreeId);
    return route.fulfill({ json: { profile: clone(profile) } });
  });

  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up') && typeof Me51 === 'object', null, { timeout: 20000 });

  // 1) 운영 공지 띠: 머리줄 바로 아래, 화면과 단추를 덮지 않는다 · 중요 공지·닫을 수 없음
  await p.waitForFunction(() => { const b = document.getElementById('opNoticeBanner'); return b && !b.hidden; }, null, { timeout: 10000 });
  const firstBanner = await p.evaluate(() => {
    const b = document.getElementById('opNoticeBanner'), h = document.getElementById('homeTop'), f = document.getElementById('flow'), close = document.getElementById('opNoticeBannerClose'), link = document.getElementById('opNoticeBannerLink');
    const r = b.getBoundingClientRect(), hr = h.getBoundingClientRect(), fr = f.getBoundingClientRect();
    const hit = [...document.querySelectorAll('#homeTop button,#homeTop a,#flow button,#flow a')].filter((e) => e.getClientRects().length).filter((e) => { const x = e.getBoundingClientRect(); return x.left < r.right - 0.5 && x.right > r.left + 0.5 && x.top < r.bottom - 0.5 && x.bottom > r.top + 0.5; }).map((e) => e.id || e.textContent.trim().slice(0, 12));
    return { text: b.innerText.replace(/\s+/g, ' '), role: b.getAttribute('role'), closeHidden: close.hidden, linkText: link.textContent.trim(), linkHidden: link.hidden, top: r.top, bottom: r.bottom, headerBottom: hr.bottom, flowTop: fr.top, hit, over: document.documentElement.scrollWidth - innerWidth };
  });
  assert.ok(firstBanner.text.includes('서비스 점검 안내') && firstBanner.text.includes('점검 안내'), '중요 공지 띠 제목·링크');
  assert.equal(firstBanner.role, 'alert', '중요 공지는 alert');
  assert.equal(firstBanner.closeHidden, true, '중요 공지(dismissible=false)는 닫기 없음');
  assert.ok(Math.abs(firstBanner.top - firstBanner.headerBottom) <= 1, '띠는 머리줄 바로 아래');
  assert.ok(firstBanner.flowTop >= firstBanner.bottom - 1, '본문이 띠 아래에서 시작한다');
  assert.deepEqual(firstBanner.hit, [], '띠가 머리줄·본문 단추를 덮지 않는다');
  assert.ok(firstBanner.over <= 0, '띠 때문에 가로 넘침 0');

  // 2) 내 메뉴: 안 읽은 공지 점 → 공지 목록(태그·날짜·안 읽음 점·펼치면 seen) → 점 사라짐
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 }); await p.locator('#mine [data-to=set]').click();
  await p.waitForFunction(() => { const d = document.querySelector('#opNoticeBtn [data-me51-dot="notices"]'); return d && !d.hidden; }, null, { timeout: 8000 });
  assert.match(await p.locator('#opNoticeBtn').getAttribute('aria-label'), /새 공지 2개/, '안 읽은 공지 수를 이름에 알린다');
  await p.locator('#opNoticeBtn').click();
  await p.waitForFunction(() => document.querySelectorAll('#mine .opNoticeItem').length === 3, null, { timeout: 8000 });
  const noticeUi = await p.evaluate(() => ({
    titles: [...document.querySelectorAll('#mine .opNoticeTitle')].map((x) => x.textContent),
    tags: [...document.querySelectorAll('#mine .opNoticeTag')].map((x) => x.textContent),
    dates: [...document.querySelectorAll('#mine .opNoticeDate')].map((x) => x.textContent),
    dots: [...document.querySelectorAll('#mine .opNoticeItem')].filter((x) => x.querySelector('.opNoticeDot')).map((x) => x.dataset.noticeId)
  }));
  assert.deepEqual(noticeUi.titles, ['서비스 점검 안내', '새 기능 안내', '이미 본 공지']);
  assert.deepEqual(noticeUi.tags, ['점검', '기능', '안내']);
  assert.deepEqual(noticeUi.dates, ['2026-12-20', '2026-12-22', '2026-12-19']);
  assert.deepEqual(noticeUi.dots, ['notice-crit', 'notice-new'], '안 읽은 공지에만 점');
  await p.locator('#mine .opNoticeItem[data-notice-id="notice-new"] .opNoticeHead').click();
  await p.waitForFunction(() => !document.querySelector('#mine .opNoticeItem[data-notice-id="notice-new"] .opNoticeDot'));
  assert.ok((await p.locator('#mine .opNoticeItem[data-notice-id="notice-new"] .opNoticeBody').innerText()).includes('새 기능이 열렸어요.'));
  await p.waitForTimeout(150);
  assert.ok(noticeCalls.some((c) => c.method === 'POST' && c.path === '/api/notices/notice-new/seen'), '펼치면 seen 을 서버에 남긴다');
  await p.locator('#mine .opNoticeItem[data-notice-id="notice-crit"] .opNoticeHead').click();
  await p.waitForTimeout(150);
  assert.ok(noticeCalls.some((c) => c.method === 'POST' && c.path === '/api/notices/notice-crit/seen'), '중요 공지도 펼치면 seen');
  await p.locator('#mine .mnBack').click();
  await p.waitForFunction(() => document.querySelector('#opNoticeBtn [data-me51-dot="notices"]')?.hidden === true, null, { timeout: 5000 });

  // 3) 운영 공지 띠와 재생기: 데스크톱은 아래로 내린다
  const treeKey = await saveTree({ p }, { name: '공지 확인 트리' });
  await p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(treeKey), { waitUntil: 'load' });
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof Me51 === 'object', null, { timeout: 20000 });
  await p.waitForFunction(() => { const b = document.getElementById('opNoticeBanner'); return b && !b.hidden; }, null, { timeout: 10000 });
  const treeBanner = await p.evaluate(() => {
    const b = document.getElementById('opNoticeBanner').getBoundingClientRect(), page = document.getElementById('treePage').getBoundingClientRect(), stage = document.getElementById('seeStage').getBoundingClientRect();
    const overlap = (a, c) => a.left < c.right - 0.5 && a.right > c.left + 0.5 && a.top < c.bottom - 0.5 && a.bottom > c.top + 0.5;
    const hit = [...document.querySelectorAll('#treePage button,#treePage a')].filter((e) => e.getClientRects().length).filter((e) => overlap(b, e.getBoundingClientRect())).length;
    return { pageTop: page.top, bannerBottom: b.bottom, stageOverlap: overlap(b, stage), hit };
  });
  assert.ok(treeBanner.pageTop >= treeBanner.bannerBottom - 1, '데스크톱 트리 화면이 띠 아래에서 시작한다');
  assert.equal(treeBanner.stageOverlap, false, '띠가 재생기를 덮지 않는다');
  assert.equal(treeBanner.hit, 0, '띠가 트리 화면 단추를 덮지 않는다');

  // 4) 내 의견: 안 읽은 운영 답변 점 → 목록·답변·내 덧붙임 도구 → 점 사라짐(lt41.replySeen)
  await p.goto(server.origin + '/v51/', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up') && typeof Me51 === 'object', null, { timeout: 20000 });
  await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 }); await p.locator('#mine [data-to=set]').click();
  await p.waitForFunction(() => { const d = document.querySelector('#opMyPostsBtn [data-me51-dot="posts"]'); return d && !d.hidden; }, null, { timeout: 8000 });
  assert.match(await p.locator('#opMyPostsBtn').getAttribute('aria-label'), /새 답변 2개/, '운영 답변 두 개를 안 읽음으로 알린다');
  await p.locator('#opMyPostsBtn').click();
  await p.waitForFunction(() => document.querySelectorAll('#mine .opPost').length === 3, null, { timeout: 8000 });
  const postUi = await p.evaluate(() => {
    const post = (id) => document.querySelector('#mine .opPost[data-post-id="' + id + '"]');
    return {
      one: post(1).innerText.replace(/\s+/g, ' '),
      two: post(2).innerText.replace(/\s+/g, ' '),
      three: post(3).innerText.replace(/\s+/g, ' '),
      tools101: post(1).querySelectorAll('.opReply[data-reply-id="101"] .opLinkBtn').length,
      tools102: [...post(1).querySelectorAll('.opReply[data-reply-id="102"] .opLinkBtn')].map((b) => b.textContent),
      follows: [...document.querySelectorAll('#mine .opPost .opFollow')].map((f) => f.closest('.opPost').dataset.postId),
      seen: localStorage.getItem('lt41.replySeen')
    };
  });
  assert.ok(postUi.one.includes('의견') && postUi.one.includes('#1') && postUi.one.includes('살펴보는 중') && postUi.one.includes('자세한 의견'), '의견 상태·본문');
  assert.ok(postUi.one.includes('운영 답변입니다') && postUi.one.includes('운영센터') && postUi.one.includes('내 덧붙임') && postUi.one.includes('(고침)'), '운영 답변과 내 덧붙임');
  assert.ok(postUi.two.includes('고쳤어요') && postUi.two.includes('이슈 123') && postUi.two.includes('다시 열어요'), '고친 의견·이슈 번호');
  assert.ok(postUi.three.includes('일지') && postUi.three.includes('일지 본문'), '일지 글');
  assert.equal(postUi.tools101, 0, '운영 답변에는 고치기·삭제 없음');
  assert.deepEqual(postUi.tools102, ['고치기', '삭제'], '내 덧붙임에 고치기·삭제(지우기 아님)');
  assert.deepEqual(postUi.follows, ['1', '2'], '의견에만 덧붙이기 칸');
  assert.deepEqual((JSON.parse(postUi.seen || '[]')).slice().sort((a, b) => a - b), [101, 102, 103], '열어 보면 본 답으로 lt41.replySeen 에 적는다');

  // 4a) 빈 덧붙임은 보내지 않는다
  const form1 = p.locator('#mine .opPost[data-post-id="1"] .opFollow');
  await form1.locator('button[type=submit]').click();
  await p.waitForFunction(() => document.querySelector('#mine .opPost[data-post-id="1"] .opFollow .opErr')?.textContent === '덧붙일 말을 입력해 주세요.');
  assert.equal(postCalls.filter((c) => c.method === 'POST').length, 0);

  // 4b) 덧붙이기 POST → 새 덧붙임이 보인다
  await form1.locator('input').fill('추가로 덧붙여요');
  await form1.locator('button[type=submit]').click();
  await p.waitForFunction(() => [...document.querySelectorAll('#mine .opPost[data-post-id="1"] .opReplyBody')].some((x) => x.textContent === '추가로 덧붙여요'), null, { timeout: 8000 });
  assert.deepEqual(postCalls.find((c) => c.method === 'POST' && c.path === '/api/board/mine/1/followup')?.body, { body: '추가로 덧붙여요' }, '덧붙이기 요청 본문');

  // 4c) 내 덧붙임 고치기 PATCH
  await p.locator('#mine .opReply[data-reply-id="102"] .opLinkBtn', { hasText: '고치기' }).click();
  await p.locator('#mine .opEditForm').waitFor();
  assert.equal(await p.locator('#mine .opEditForm input').inputValue(), '제 덧붙임');
  await p.locator('#mine .opEditForm input').fill('고친 덧붙임');
  await p.locator('#mine .opEditForm .opBtn.primary').click();
  await p.waitForFunction(() => [...document.querySelectorAll('#mine .opReply[data-reply-id="102"] .opReplyBody')].some((x) => x.textContent === '고친 덧붙임'), null, { timeout: 8000 });
  assert.deepEqual(postCalls.find((c) => c.method === 'PATCH' && c.path === '/api/board/mine/1/followup/102')?.body, { body: '고친 덧붙임' });

  // 4d) 내 덧붙임 삭제(확인 창의 단추 이름도 삭제) DELETE
  await p.locator('#mine .opReply[data-reply-id="102"] .opLinkBtn', { hasText: '삭제' }).click();
  await p.locator('#ask[open]').waitFor();
  assert.ok((await p.locator('#askText').textContent()).includes('삭제할까요'));
  assert.equal(await p.locator('#askYes').textContent(), '삭제');
  await p.locator('#askYes').click();
  await p.waitForFunction(() => !document.querySelector('#mine .opReply[data-reply-id="102"]'), null, { timeout: 8000 });
  assert.ok(postCalls.some((c) => c.method === 'DELETE' && c.path === '/api/board/mine/1/followup/102'));
  await p.locator('#mine .mnBack').click();
  await p.waitForFunction(() => document.querySelector('#opMyPostsBtn [data-me51-dot="posts"]')?.hidden === true, null, { timeout: 5000 });

  // 5) 공개 아이디: 지금 값·규칙·보이는 곳 안내 → 오류 문구·대체 아이디·다음 시각 → 저장
  await p.locator('#opHandleBtn').click();
  await p.waitForFunction(() => document.getElementById('opHandleCurrent')?.textContent === '@tester_a', null, { timeout: 8000 });
  assert.equal(await p.locator('#opHandleInput').inputValue(), 'tester_a');
  assert.ok((await p.locator('#opHandleRule').textContent()).includes('3~20자') && (await p.locator('#opHandleRule').textContent()).includes('30일에 한 번'));
  assert.ok((await p.locator('#opHandleNote').textContent()).includes('/lovee?n=') && (await p.locator('#opHandleNote').textContent()).includes('사람 카드'), '바뀐 아이디가 보이는 곳 안내');
  await p.locator('#opHandleInput').fill('taken_id');
  await p.locator('#opHandleSave').click();
  await p.waitForFunction(() => document.getElementById('opHandleError')?.textContent === '이미 누군가 쓰는 공개 아이디예요. 다른 아이디를 골라 주세요.', null, { timeout: 8000 });
  const suggestions = await p.locator('#opHandleSuggestions .opChip').evaluateAll((bs) => bs.map((b) => [b.textContent, b.dataset.handleSuggestion]));
  assert.deepEqual(suggestions, [['@taken_id_101', 'taken_id_101'], ['@taken_id_202', 'taken_id_202'], ['@taken_id_303', 'taken_id_303']], '겹친 아이디 대체 셋');
  await p.locator('#opHandleSuggestions .opChip').nth(1).click();
  assert.equal(await p.locator('#opHandleInput').inputValue(), 'taken_id_202', '대체 아이디를 누르면 입력 칸에');
  await p.locator('#opHandleInput').fill('ab');
  await p.locator('#opHandleSave').click();
  await p.waitForFunction(() => document.getElementById('opHandleError')?.textContent === '공개 아이디는 영문 소문자·숫자·밑줄 3~20자이며 영문이나 숫자로 시작해요.', null, { timeout: 8000 });
  assert.equal(await p.locator('#opHandleSuggestions').evaluate((x) => x.hidden), true);
  await p.locator('#opHandleInput').fill('admin');
  await p.locator('#opHandleSave').click();
  await p.waitForFunction(() => document.getElementById('opHandleError')?.textContent === '이 아이디는 사용할 수 없어요. 다른 아이디를 골라 주세요.', null, { timeout: 8000 });
  await p.locator('#opHandleInput').fill('cooldown_id');
  await p.locator('#opHandleSave').click();
  await p.waitForFunction(() => document.getElementById('opHandleError')?.textContent === '공개 아이디는 30일에 한 번 바꿀 수 있어요.', null, { timeout: 8000 });
  assert.equal(await p.locator('#opHandleNext').evaluate((x) => x.hidden), false, '다음에 바꿀 시각 줄');
  assert.ok((await p.locator('#opHandleNext').textContent()).includes('다음에 바꿀 수 있는 시각'));
  await p.locator('#opHandleInput').fill('new_id');
  await p.locator('#opHandleSave').click();
  await p.waitForFunction(() => document.getElementById('opHandleStatus')?.textContent === '공개 아이디를 저장했어요.', null, { timeout: 8000 });
  assert.equal(await p.locator('#opHandleCurrent').textContent(), '@new_id');
  assert.equal(await p.locator('#opHandleInput').inputValue(), 'new_id');
  assert.deepEqual(handleCalls.filter((c) => c.method === 'PUT').map((c) => c.body), [{ handle: 'taken_id' }, { handle: 'ab' }, { handle: 'admin' }, { handle: 'cooldown_id' }, { handle: 'new_id' }], 'PUT 본문은 handle 하나');

  // 6) 한마디·대표 트리: 불러오기·숨김 안내·글자 수·대표 트리 선택·오류 → 저장
  await p.locator('#mine .mnBack').click();
  await p.locator('#opProfileBtn').click();
  await p.waitForFunction(() => { const f = document.getElementById('opProfForm'); return f && !f.hidden && document.getElementById('opProfBio')?.value === '기존 한마디'; }, null, { timeout: 8000 });
  assert.equal(await p.locator('#opProfBio').getAttribute('maxlength'), '60');
  assert.equal((await p.locator('#opProfCount').textContent()).replace(/\s+/g, ''), '6/60자');
  assert.equal(await p.locator('#opProfBioHidden').evaluate((x) => x.hidden), false, '숨긴 한마디 안내');
  assert.equal(await p.locator('#opProfTree').inputValue(), 'tree-b');
  assert.deepEqual(await p.locator('#opProfTree option').evaluateAll((os) => os.map((o) => o.textContent)), ['자동(최근에 순간을 담은 트리)', '첫 트리', '둘째 트리']);
  assert.ok((await p.locator('#opProfNote').textContent()).includes('/lovee?n=') && (await p.locator('#opProfNote').textContent()).includes('사람 카드'), '한마디·대표 트리가 보이는 곳 안내');
  await p.locator('#opProfBio').fill('가'.repeat(60));
  assert.equal((await p.locator('#opProfCount').textContent()).replace(/\s+/g, ''), '60/60자', '60자까지 센다');
  await p.locator('#opProfBio').fill('연락처 010-1234-5678');
  await p.locator('#opProfSave').click();
  await p.waitForFunction(() => document.getElementById('opProfError')?.textContent === '한마디에는 웹 주소·이메일·전화번호를 넣을 수 없어요.', null, { timeout: 8000 });
  assert.equal(await p.locator('#opProfBio').inputValue(), '연락처 010-1234-5678', '실패해도 쓴 글 유지');
  await p.locator('#opProfBio').fill('대표 오류');
  await p.locator('#opProfSave').click();
  await p.waitForFunction(() => document.getElementById('opProfError')?.textContent === '둘러보기에 나오는 내 트리만 대표로 고를 수 있어요. 목록을 다시 불러와 골라 주세요.', null, { timeout: 8000 });
  await p.locator('#opProfBio').fill('새 한마디');
  await p.locator('#opProfTree').selectOption('tree-a');
  await p.locator('#opProfSave').click();
  await p.waitForFunction(() => document.getElementById('opProfStatus')?.textContent === '프로필을 저장했어요.', null, { timeout: 8000 });
  assert.equal(await p.locator('#opProfBio').inputValue(), '새 한마디');
  assert.equal((await p.locator('#opProfCount').textContent()).replace(/\s+/g, ''), '5/60자');
  assert.equal(await p.locator('#opProfTree').inputValue(), 'tree-a');
  assert.equal(await p.locator('#opProfBioHidden').evaluate((x) => x.hidden), true, '저장 뒤 숨김 안내 갱신');
  assert.deepEqual(profileCalls.filter((c) => c.method === 'PUT').map((c) => c.body), [
    { bio: '연락처 010-1234-5678', representativeTreeId: 'tree-b' },
    { bio: '대표 오류', representativeTreeId: 'tree-b' },
    { bio: '새 한마디', representativeTreeId: 'tree-a' }
  ], '프로필 PUT 본문');
  assert.equal(profileCalls[0].method, 'GET');
  await p.locator('#mine .mnX').click();
  await p.waitForFunction(() => !document.getElementById('mine').open);

  // 7) 360·390·1366: 새 페이지 넷의 넘침·누름 칸 44·가림 0, 띠와 화면·재생기 겹침 0
  for (const [width, height] of [[360, 640], [390, 844], [1366, 900]]) {
    await p.setViewportSize({ width, height });
    await p.goto(server.origin + '/v51/', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up') && typeof Me51 === 'object', null, { timeout: 20000 });
    await p.waitForFunction(() => { const b = document.getElementById('opNoticeBanner'); return b && !b.hidden; }, null, { timeout: 10000 });
    const band = await p.evaluate(() => {
      const b = document.getElementById('opNoticeBanner').getBoundingClientRect(), h = document.getElementById('homeTop').getBoundingClientRect(), f = document.getElementById('flow').getBoundingClientRect();
      const overlap = (x, y) => x.left < y.right - 0.5 && x.right > y.left + 0.5 && x.top < y.bottom - 0.5 && x.bottom > y.top + 0.5;
      const hit = [...document.querySelectorAll('#homeTop button,#homeTop a,#flow button,#flow a')].filter((e) => e.getClientRects().length).filter((e) => overlap(b, e.getBoundingClientRect())).length;
      return { headerGap: b.top - h.bottom, flowTop: f.top, bottom: b.bottom, hit, over: document.documentElement.scrollWidth - innerWidth };
    });
    assert.ok(Math.abs(band.headerGap) <= 1 && band.flowTop >= band.bottom - 1 && band.hit === 0 && band.over <= 0, width + ' 띠 자리·겹침');
    await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor(); await p.locator('#mine [data-to=set]').click();
    for (const [btn, ready] of [
      ['opNoticeBtn', '#mine .opNoticeItem'],
      ['opMyPostsBtn', '#mine .opPost'],
      ['opHandleBtn', '#opHandleCurrent'],
      ['opProfileBtn', '#opProfForm:not([hidden])']
    ]) {
      await p.locator('#mine #' + btn).click();
      await p.waitForFunction((sel) => { const el = document.querySelector(sel); return !!el && (sel !== '#opHandleCurrent' || (el.textContent && el.textContent !== '불러오는 중…')); }, ready, { timeout: 8000 });
      const a = await p.evaluate(auditHitOwners, { within: '#mine' });
      const over = await p.evaluate(() => { const d = document.getElementById('mine'), r = d.getBoundingClientRect(); return { doc: document.documentElement.scrollWidth - innerWidth, box: d.scrollWidth - d.clientWidth, out: r.left < -0.5 || r.right > innerWidth + 0.5, texts: [...d.querySelectorAll('button,a,input,select,span,b,p')].filter((e) => e.getClientRects().length && e.clientWidth && (e.scrollWidth > e.clientWidth + 2 || e.getBoundingClientRect().right > r.right + 1)).map((e) => (e.id || e.textContent || '').trim().slice(0, 18)).slice(0, 5) }; });
      assert.deepEqual([a.misses, a.small, a.overlaps, over.texts], [[], [], [], []], width + ' ' + btn + ' 누름 칸·겹침');
      assert.ok(over.doc <= 0 && over.box <= 0 && !over.out, width + ' ' + btn + ' 가로 넘침');
      await p.locator('#mine .mnBack').click();
    }
    await p.locator('#mine .mnX').click();
    await p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(treeKey), { waitUntil: 'load' });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof Me51 === 'object', null, { timeout: 20000 });
    await p.waitForTimeout(300);
    const treeBand = await p.evaluate(() => {
      const b = document.getElementById('opNoticeBanner'), r = b.getBoundingClientRect(), page = document.getElementById('treePage').getBoundingClientRect(), stage = document.getElementById('seeStage').getBoundingClientRect();
      const visible = b.getClientRects().length > 0;
      const overlap = (x, y) => x.left < y.right - 0.5 && x.right > y.left + 0.5 && x.top < y.bottom - 0.5 && x.bottom > y.top + 0.5;
      return { visible, pageTop: page.top, bannerBottom: r.bottom, stageOverlap: visible && overlap(r, stage), over: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(treeBand.stageOverlap, false, width + ' 트리에서 띠가 재생기를 덮지 않는다');
    assert.ok(treeBand.over <= 0, width + ' 트리 가로 넘침');
    if (width < 761) assert.equal(treeBand.visible, false, width + ' 폰 트리 화면은 띠를 숨긴다');
    else assert.ok(treeBand.pageTop >= treeBand.bannerBottom - 1, width + ' 데스크톱 트리 화면은 띠 아래');
  }
  const deliberate = /Failed to load resource: the server responded with a status of (400|409|429) \(/;
  assert.deepEqual(errors.filter((e) => !deliberate.test(e)), [], '회원 화면·콘솔 오류 0(일부러 낸 4xx 제외)');
  await ctx.close();

  // 8) 손님: 띠 닫기 → 4.1 과 같은 기기 열쇠(lt41.notices.dismissed)에 남고 다시 열어도 숨는다
  const gctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'ko-KR', reducedMotion: 'reduce' });
  await gctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  const gp = await gctx.newPage();
  const gerrors = [];
  gp.on('pageerror', (e) => gerrors.push(String(e)));
  gp.on('console', (m) => { if (m.type() === 'error') gerrors.push('console ' + m.text()); });
  const guestBanner = { id: 'guest-banner', kind: 'service', priority: 'info', title: '손님 공지', body: '안내 본문', link: { label: '', path: '' }, channels: ['list', 'banner'], pinned: false, dismissible: true, endsAt: null, publishedAt: '2026-12-23T09:00:00.000Z', seen: false };
  const guestCalls = [];
  await gp.route('**/api/notices**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    guestCalls.push({ method, path });
    if (path === '/api/notices' && method === 'GET') return route.fulfill({ json: { items: [clone(guestBanner)], unreadCount: 1 } });
    if (path === '/api/notices/active' && method === 'GET') return route.fulfill({ json: { items: [clone(guestBanner)] } });
    if (/^\/api\/notices\/[^/]+\/(seen|dismiss|click)$/.test(path)) return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } });
    return route.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
  });
  await gp.goto(server.origin + '/v51/', { waitUntil: 'load' });
  await gp.waitForFunction(() => { const b = document.getElementById('opNoticeBanner'); return b && !b.hidden && typeof Me51 === 'object'; }, null, { timeout: 20000 });
  const guestBand = await gp.evaluate(() => {
    const b = document.getElementById('opNoticeBanner').getBoundingClientRect(), d = document.getElementById('door').getBoundingClientRect(), h = document.getElementById('homeTop').getBoundingClientRect();
    return { text: document.getElementById('opNoticeBannerText').textContent, closeHidden: document.getElementById('opNoticeBannerClose').hidden, top: b.top, headerBottom: h.bottom, doorTop: d.top, bottom: b.bottom };
  });
  assert.equal(guestBand.text, '손님 공지');
  assert.equal(guestBand.closeHidden, false, '닫을 수 있는 공지');
  assert.ok(Math.abs(guestBand.top - guestBand.headerBottom) <= 1, '손님 띠는 머리줄 바로 아래');
  assert.ok(guestBand.doorTop >= guestBand.bottom - 1, '손님 대문이 띠 아래에서 시작한다');
  await gp.locator('#opNoticeBannerClose').click();
  await gp.waitForFunction(() => document.getElementById('opNoticeBanner').hidden);
  assert.deepEqual(JSON.parse(await gp.evaluate(() => localStorage.getItem('lt41.notices.dismissed'))), ['guest-banner'], '닫은 공지를 4.1 과 같은 열쇠에 적는다');
  assert.equal(guestCalls.some((c) => c.method === 'POST'), false, '손님은 서버에 기록하지 않는다');
  await gp.reload({ waitUntil: 'load' });
  await gp.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up') && typeof Me51 === 'object', null, { timeout: 20000 });
  await gp.waitForTimeout(500);
  assert.equal(await gp.evaluate(() => document.getElementById('opNoticeBanner').hidden), true, '다시 열어도 닫은 공지는 숨는다');
  assert.deepEqual(gerrors.filter((e) => !/status of 401 \(/.test(e)), [], '손님 화면·콘솔 오류 0(로그인 확인 401 제외)');
  await gctx.close();
});
