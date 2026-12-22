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

// #3045 (2) 보기 15종 누름 칸 주인 확인: 겹쳐 그리는 보기와 겹침 없는 보기를 나눠 본다(도우미는 tests/helpers/v5-server-2840.mjs).
const HIT_MOMENTS = Array.from({ length: 7 }, (_, i) => ({
  momentKey: 'hito-moment-0000' + (i + 1), id: VIDEO, start: 1 + i * 2, hit: 2 + i * 2, end: 5 + i * 2, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i < 2 ? '메모 ' + (i + 1) : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1),
  ...(i < 2 ? { ticks: [] } : {})
}));
const HIT_CLEAN_VIEWS = ['재생목록', '마인드맵', '서른 칸', '달력', '그림책', '서재', '기억조각상', '길'];
const HIT_ALL_VIEWS = ['나무', '꽃 나무', '밤 덩굴', '재생목록', '마인드맵', '회전 카드', '서른 칸', '보드', '달력', 'LP', '그림책', '서재', '기억조각상', '영상 벽', '길'];

async function hitSettle(p) {
  // 유한한 애니메이션이 끝날 때까지(멈춘 것은 2.6초에서 끊는다) + 두 프레임.
  await p.evaluate(async () => {
    const roots = [document];
    for (let i = 0; i < roots.length; i += 1) for (const el of roots[i].querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
    const anims = [];
    for (const root of roots) { try { anims.push(...root.getAnimations({ subtree: true })); } catch { } }
    await Promise.race([Promise.all(anims.filter((a) => { try { return a.effect.getTiming().iterations !== Infinity; } catch { return false; } }).map((a) => a.finished.catch(() => { }))), new Promise((r) => setTimeout(r, 1800))]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await p.waitForTimeout(100);
}

async function hitShapeVisible(p) {
  await p.evaluate(() => {
    const tp = document.getElementById('treePage');
    tp.scrollTop = tp.scrollHeight;
    const sh = document.getElementById('treeShape');
    const r = sh.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 56) tp.scrollTop += (r.top + r.height / 2) - (56 + 724 / 2);
  });
  await p.waitForTimeout(150);
}

async function hitAuditViews(browser, server, width, themes) {
  const rows = []; const fails = [];
  let key = '';
  for (const theme of themes) {
    const tag = width + '-' + theme;
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme, lang: 'ko' });
    await go('/auth/login?next=%2Fv5%2F');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(500);
    // 보기 15종은 트리 하나(책 하나)만 둔 서버에서 본다 — 두 번째 테마에서도 같은 트리를 다시 연다(서재가 책 하나면 겹침이 없다).
    if (!key) key = await p.evaluate(async (M) => (await account.save({ name: '보기 누름 칸 시험 트리', skin: 'mind', moments: M })).key, HIT_MOMENTS);
    await go('/v5/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(600);
    for (const name of HIT_ALL_VIEWS) {
      if (await p.evaluate(() => document.getElementById('shapeMenu').hidden)) { await p.locator('#seeShape').click(); await p.waitForTimeout(200); }
      await p.locator('#shapeMenu button', { hasText: name }).first().click();
      await p.waitForTimeout(60);
      await hitSettle(p);
      await hitShapeVisible(p);
      const lab = tag + ' view-' + name;
      const a = await p.evaluate(auditOverlapOwners, {});
      rows.push({ label: lab, count: a.count, owned: a.rows.filter((r) => r.owned > 0).length });
      if (!a.count) fails.push([lab, 'count', 0]);
      if (a.padSteal.length) fails.push([lab, 'padSteal', a.padSteal.length, a.padSteal.slice(0, 4)]);
      if (a.blocked.length) fails.push([lab, 'blocked', a.blocked.length, a.blocked.slice(0, 4)]);
      if (a.smallFront.length) fails.push([lab, 'smallFront', a.smallFront.length, a.smallFront.slice(0, 6)]);
      if (name === '회전 카드') {
        // 앞 카드의 순간 면은 누를 수 있는 '카드 뒤집기' 면이 덮는다 — 그 면과 번호 점 단추로 모든 순간에 닿는다(그 셋을 확인).
        const rest = a.unreachable.filter((u) => !(/^순간 /.test(u) && /rom/.test(u)));
        if (rest.length) fails.push([lab, 'unreachable', rest.length, rest.slice(0, 4)]);
        if (!a.rows.some((r) => r.name === '카드 뒤집기 ↻' && r.owned > 0)) fails.push([lab, 'flip-missing', 0]);
        if (a.rows.filter((r) => /^\d+번째$/.test(r.name) && r.owned > 0).length < 3) fails.push([lab, 'orbit-missing', 0]);
      } else if (a.unreachable.length) fails.push([lab, 'unreachable', a.unreachable.length, a.unreachable.slice(0, 4)]);
      if (HIT_CLEAN_VIEWS.includes(name)) {
        const s = await p.evaluate(auditHitOwners, {});
        rows.push({ label: lab + ' (겹침 없음)', count: s.count });
        if (s.misses.length) fails.push([lab, 'misses', s.misses.length, s.misses.slice(0, 4).map((m) => m.name + ' <- ' + m.miss.map((x) => x.at + ':' + x.cover).join(' | '))]);
        if (s.small.length) fails.push([lab, 'small', s.small.length, s.small.slice(0, 6)]);
        if (s.overlaps.length) fails.push([lab, 'overlaps', s.overlaps.length, s.overlaps.slice(0, 6).map((o) => o.a + ' x ' + o.b + ' ' + o.w + 'x' + o.h)]);
        if (s.overflowX > 0) fails.push([lab, 'overflowX', s.overflowX]);
      }
    }
    if (!(await p.evaluate(() => document.getElementById('shapeMenu').hidden))) { await p.locator('#seeShape').click(); await p.waitForTimeout(200); }
    if (errors.length) fails.push([tag + ' errors', errors.slice(0, 3)]);
    await ctx.close();
  }
  // #3045 서재(책 두 권): 책장 보기는 옆 책과 넘기기 화살표가 겹쳐 그리는 보기다 — 겹침 허용 규칙(누름 칸이 이웃을 가로채지 않음·모든 항목에 닿음)으로 본다(별도 계정·별도 서버 자료라 테마와 무관하게 한 번).
  {
    const { ctx, p, errors, go } = await page(browser, server.origin, { width, theme: themes[0], lang: 'ko' });
    await go('/auth/login?next=%2Fv5%2F&as=subject-b');
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b', null, { timeout: 20000 });
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(500);
    let key2 = '';
    for (const name of ['책장 첫 책', '책장 둘째 책']) key2 = await p.evaluate(async ([M, n]) => (await account.save({ name: n, skin: 'mind', moments: M })).key, [HIT_MOMENTS, name]);
    await go('/v5/tree?t=' + encodeURIComponent(key2));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    await p.waitForTimeout(600);
    await p.locator('#seeShape').click();
    await p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(200);
    await p.locator('#shapeMenu button', { hasText: '서재' }).first().click();
    await p.waitForTimeout(100);
    await hitSettle(p);
    await hitShapeVisible(p);
    const sh2 = await p.evaluate(auditOverlapOwners, {});
    const lab2 = width + ' view-서재(두 권)';
    rows.push({ label: lab2, count: sh2.count, owned: sh2.rows.filter((r) => r.owned > 0).length });
    if (!sh2.count) fails.push([lab2, 'count', 0]);
    if (sh2.padSteal.length) fails.push([lab2, 'padSteal', sh2.padSteal.length, sh2.padSteal.slice(0, 4)]);
    if (sh2.blocked.length) fails.push([lab2, 'blocked', sh2.blocked.length, sh2.blocked.slice(0, 4)]);
    if (sh2.smallFront.length) fails.push([lab2, 'smallFront', sh2.smallFront.length, sh2.smallFront.slice(0, 6)]);
    if (sh2.unreachable.length) fails.push([lab2, 'unreachable', sh2.unreachable.length, sh2.unreachable.slice(0, 4)]);
    // 옆 책은 넘기기 화살표('앞 책'·'다음 책')에 일부 가리고, 화살표를 눌러 앞으로 가져올 수 있다(화살표가 눌리고 옆 책이 가림을 갖는다).
    if (!(sh2.rows.some((r) => /앞 책/.test(r.name) && r.owned > 0) && sh2.rows.some((r) => /다음 책/.test(r.name) && r.owned > 0))) fails.push([lab2, 'arrows', 0]);
    if (!(sh2.rows.filter((r) => /책장 (첫|둘째) 책/.test(r.name) && r.covered > 0).length >= 1 && sh2.rows.some((r) => /책장 (첫|둘째) 책/.test(r.name) && r.owned > 0))) fails.push([lab2, 'books', 0]);
    if (errors.length) fails.push([width + ' shelf-errors', errors.slice(0, 3)]);
    await ctx.close();
  }
  return { rows, fails };
}

test('#3045 보기 15종 390: 겹쳐 그리는 보기는 누름 칸이 이웃을 가로채지 않고 모든 항목에 닿는다 · 겹침 없는 보기 8종은 주인·44px·겹침 0 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditViews(browser, server, 390, ['dark', 'light']);
  assert.equal(out.rows.length, 47, '보기 15종 + 겹침 없는 보기 8종 × 두 테마 + 서재 두 권 1');
  assert.deepEqual(out.fails, [], '390 보기 15종: 걸림 0 — ' + JSON.stringify(out.fails));
});

test('#3045 보기 15종 1366: 겹쳐 그리는 보기는 누름 칸이 이웃을 가로채지 않고 모든 항목에 닿는다 · 겹침 없는 보기 8종은 주인·44px·겹침 0 (밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const out = await hitAuditViews(browser, server, 1366, ['dark', 'light']);
  assert.equal(out.rows.length, 47, '보기 15종 + 겹침 없는 보기 8종 × 두 테마 + 서재 두 권 1');
  assert.deepEqual(out.fails, [], '1366 보기 15종: 걸림 0 — ' + JSON.stringify(out.fails));
});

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

// ================= #3063 묶음 ㅁ: 러브트리 5.1 AI에게 묻기 (/v51/ask.js) =================
// 도우미 답은 시험 대역(tests/helpers/v5-server-2840.mjs 의 assist)이 흉내 낸다 — 진짜 모델을 부르지 않는다.
test('#3063 Mㅁ 5.1 AI에게 묻기: 흘러나옴·멈춤·다시 묻기·끊김·한도·꺼짐·손님·닫았다 열어도 남음·한글 조합 Enter·연달아 눌러도 한 번·이름 [적용] 전 저장 없음·되돌리기·글자로만·여섯 말 390/1366 넘침 0·누름 칸 44px·자판 올라올 때 입력칸 보임·키보드 초점·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const A = server.assist;
  const band = (patch = {}) => { Object.assign(A, { enabled: true, mode: 'ok', chunks: [], gap: 0 }, patch); };
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });
  const key = await saveTree(dev, { name: '물어보기 트리' });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && typeof openAsk === 'function', null, { timeout: 20000 });
  await p.waitForTimeout(300);
  const logText = () => p.locator('#askLog').innerText();
  const askedCount = () => server.calls.filter((c) => c.path === '/api/ai-assist/ask').length;
  const lastErr = () => p.locator('#askLog .akErr p').last().textContent();
  const titleNow = async () => (await server.workspace('subject-a'))?.doc?.trees?.find((x) => x.id === key)?.title;

  // 1) 여는 함수 하나(openAsk)로 열고, 답이 오는 대로 흘러나오며, HTML 로 넣지 않는다.
  band({ chunks: ['첫째 문장. ', '<b>굵게</b><img src=x onerror=window.__askXss=1> ', '**진한 말** ', '둘째 문장.'], gap: 320 });
  await p.evaluate(() => openAsk());
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  assert.equal(await p.locator('#askLog .akHi b').textContent(), '무엇이든 물어보세요');
  await p.locator('#askInput').fill('이 트리 어때?');
  const n0 = askedCount();
  await p.locator('#askInput').press('Enter');
  await p.waitForFunction(() => document.querySelector('#askLog .akTurn.assistant .akText')?.textContent.includes('첫째 문장.'), null, { timeout: 6000 });
  const mid = await logText();
  assert.ok(mid.includes('첫째 문장.'), '흘러나옴: 온 조각이 먼저 보인다');
  assert.equal(mid.includes('둘째 문장.'), false, '흘러나옴: 아직 안 온 조각은 없다');
  await p.waitForFunction(() => document.querySelector('#askLog .akTurn.assistant .akText')?.textContent.includes('둘째 문장.'), null, { timeout: 9000 });
  const done = await p.evaluate(() => ({
    text: document.querySelector('#askLog .akTurn.assistant .akText').textContent,
    imgs: document.querySelectorAll('#askLog img').length,
    bolds: [...document.querySelectorAll('#askLog .akText b')].map((b) => b.textContent),
    xss: window.__askXss || 0,
    dots: document.querySelectorAll('#askLog .akDots').length,
    turns: document.querySelectorAll('#askLog .akTurn').length,
  }));
  assert.equal(done.imgs, 0, '답은 HTML 로 넣지 않는다(태그가 글자로 남는다)');
  assert.ok(done.text.includes('<b>굵게</b>') && done.text.includes('<img'), '태그가 글자 그대로 보인다');
  assert.deepEqual(done.bolds, ['진한 말'], '굵게(**)만 굵은 글씨로 그린다');
  assert.equal(done.xss, 0, '답 속 글은 코드로 실행되지 않는다');
  assert.equal(done.dots, 0, '답이 다 오면 점이 사라진다');
  assert.deepEqual([done.turns, askedCount()], [2, n0 + 1], '물음 하나에 답 하나, ask 한 번');
  assert.equal(A.asked.at(-1).question, '이 트리 어때?');
  assert.deepEqual(Object.keys(A.asked.at(-1).body).sort(), ['history', 'locale', 'question'], '스위치가 없으면 질문과 이 창의 대화만 보낸다');
  assert.equal(A.asked.at(-1).locale, 'ko');

  // 2) 멈춤: 받은 데까지 남기고 더 오지 않는다. 다시 묻기로 같은 질문을 다시 보낸다.
  band({ chunks: ['하나 ', '둘 ', '셋 ', '넷'], gap: 500 });
  await p.locator('#askInput').fill('멈춰 볼 질문');
  await p.locator('#askSend').click();
  await p.waitForFunction(() => [...document.querySelectorAll('#askLog .akTurn.assistant')].at(-1)?.textContent.includes('하나'), null, { timeout: 6000 });
  assert.equal(await p.locator('#askStop').isVisible(), true, '답이 오는 동안 멈춤 단추가 보인다');
  assert.equal(await p.locator('#askSend').isDisabled(), true, '답이 오는 동안 보내기 단추는 꺼진다');
  await p.locator('#askStop').click();
  await p.waitForFunction(() => document.querySelectorAll('#askLog .akMeta').length === 1, null, { timeout: 6000 });
  const stopped = await logText();
  assert.ok(stopped.includes('여기서 멈췄어요.'), '멈춤 안내');
  assert.ok(stopped.includes('하나'), '받은 데까지 남는다');
  await p.waitForTimeout(900);
  assert.equal((await logText()).includes('넷'), false, '멈춘 뒤에는 더 오지 않는다');
  band({ chunks: ['다시 답했어요.'], gap: 10 });
  await p.locator('#askLog .akAgain').click();
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('다시 답했어요.'), null, { timeout: 8000 });
  assert.equal(await p.locator('#askLog .akMeta').count(), 0, '다시 물어 성공하면 멈춤 표시가 사라진다');
  assert.equal(A.asked.at(-1).question, '멈춰 볼 질문', '다시 묻기는 같은 질문을 보낸다');

  // 3) 한글을 조합하는 중의 Enter 로는 보내지 않는다. Shift+Enter 는 줄바꿈.
  band({ chunks: ['조합'], gap: 10 });
  await p.locator('#askInput').fill('조합중');
  const n1 = askedCount();
  await p.evaluate(() => {
    const el = document.getElementById('askInput');
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, keyCode: 229 }));
  });
  await p.waitForTimeout(350);
  assert.equal(askedCount(), n1, '한글 조합 중 Enter 로는 보내지 않는다');
  assert.equal(await p.locator('#askInput').inputValue(), '조합중', '글이 지워지지 않는다');
  await p.locator('#askInput').press('Shift+Enter');
  await p.waitForTimeout(200);
  assert.equal(askedCount(), n1, 'Shift+Enter 는 줄바꿈');

  // 4) 연달아 눌러도 한 번만 보낸다.
  band({ chunks: ['한 번만'], gap: 150 });
  await p.locator('#askInput').fill('한 번만 보내기');
  const n2 = askedCount();
  await p.evaluate(() => { const f = document.getElementById('askForm'); f.requestSubmit(); f.requestSubmit(); document.getElementById('askSend').click(); });
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('한 번만'), null, { timeout: 8000 });
  await p.waitForTimeout(400);
  assert.equal(askedCount(), n2 + 1, '연달아 눌러도 한 번만 보낸다');

  // 5) 끊김: 받은 글이 있어도 보낸 말은 지워지지 않고 입력 칸으로 돌아오며, 쉬운 말로 알린다.
  band({ mode: 'cut', chunks: ['끊기기 전'], gap: 20 });
  await p.locator('#askInput').fill('끊김 질문');
  await p.locator('#askSend').click();
  await p.locator('#askLog .akErr p').waitFor({ timeout: 8000 });
  assert.equal(await lastErr(), '연결이 끊겼어요. 다시 물어봐 주세요.');
  assert.equal(await p.locator('#askInput').inputValue(), '끊김 질문', '쓴 글은 지워지지 않는다');

  // 6) 하루 한도: 쉽게 알리고 쓴 글은 남긴다. 한도가 풀리면 [다시 묻기]로 같은 질문을 다시 보낸다.
  band({ mode: 'limited' });
  await p.locator('#askInput').fill('한도 질문');
  await p.locator('#askSend').click();
  await p.waitForFunction(() => document.querySelectorAll('#askLog .akErr p').length === 2, null, { timeout: 8000 });
  assert.equal(await lastErr(), '오늘은 여기까지 물어볼 수 있어요. 내일 다시 물어봐 주세요.');
  assert.equal(await p.locator('#askInput').inputValue(), '한도 질문', '한도여도 쓴 글은 지워지지 않는다');
  band({ chunks: ['한도 뒤 답'], gap: 10 });
  await p.locator('#askLog .akAgain').last().click();
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('한도 뒤 답'), null, { timeout: 8000 });
  assert.equal(await p.locator('#askInput').inputValue(), '', '보낸 뒤에는 입력 칸이 빈다');
  assert.equal((await p.locator('#askLog .akErr p').allTextContents()).includes('오늘은 여기까지 물어볼 수 있어요. 내일 다시 물어봐 주세요.'), false, '다시 물어 성공하면 한도 안내가 사라진다');

  // 7) 도우미가 꺼짐: 다시 열 때 상태를 읽어 아래 안내에 쉽게 적고, 보낼 때는 대화 길을 부르지 않는다.
  band({ enabled: false });
  await p.locator('#askClose').click();
  assert.equal(await p.locator('#askBox').isHidden(), true, '닫기 단추로 닫는다');
  await p.evaluate(() => { document.getElementById('seeShape').focus(); window.openAsk(); });
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.getElementById('askNote').textContent === '지금은 AI에게 묻기를 쓸 수 없어요. 잠시 뒤에 다시 물어봐 주세요.', null, { timeout: 6000 });
  assert.ok((await logText()).includes('한도 뒤 답'), '닫았다 열어도 이번 대화가 남는다');
  const n3 = askedCount();
  await p.locator('#askInput').fill('꺼짐 질문');
  await p.locator('#askSend').click();
  await p.waitForFunction(() => document.querySelectorAll('#askLog .akErr p').length === 2, null, { timeout: 8000 });
  assert.equal(await lastErr(), '지금은 AI에게 묻기를 쓸 수 없어요. 잠시 뒤에 다시 물어봐 주세요.');
  assert.equal(await p.locator('#askInput').inputValue(), '꺼짐 질문', '꺼져 있어도 쓴 글은 지워지지 않는다');
  assert.equal(askedCount(), n3, '꺼져 있으면 대화 길(/api/ai-assist/ask)을 부르지 않는다');
  assert.equal(/assist_off|\b503\b|\b429\b|gpt|claude|openai/i.test(await logText() + await p.locator('#askNote').textContent()), false, '오류 번호나 모델·회사 이름은 화면에 보이지 않는다');

  // 8) 키보드: 연 단추에 초점을 둔 채 열면 입력 칸에 초점이 가고, Escape 로 닫으면 연 자리로 돌아온다.
  band({ enabled: true, chunks: ['초점 답'], gap: 10 });
  await p.locator('#askClose').click();
  await p.evaluate(() => { document.getElementById('seeShape').focus(); window.openAsk(); });
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'askInput', null, { timeout: 6000 });
  await p.locator('#askInput').press('Escape');
  assert.equal(await p.locator('#askBox').isHidden(), true, 'Escape 로 닫는다');
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), 'seeShape', '연 단추로 초점이 돌아온다');

  // 9) 이름 붙이기: 먼저 보여 주고 [적용] 전에는 저장하지 않는다. [적용] 뒤 [되돌리기]로 되돌린다.
  band({ chunks: ['여상이의 ', '봄날'], gap: 10 });
  await p.evaluate(() => openAsk());
  await p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
  await p.locator('#askNew').click();
  const n4 = askedCount();
  await p.locator('#askLog .akChip[data-chip=name]').click();
  const shown = await p.locator('#askLog .akReady blockquote').textContent();
  assert.match(shown, /트리 이름: 물어보기 트리 · 순간 \d+개/, '보낼 글을 먼저 보여 준다');
  await p.locator('#askLog .akReady .akNo').click();
  await p.locator('#askLog .akChip[data-chip=name]').click();
  assert.equal(askedCount(), n4, '보여 주기만 하고 아직 보내지 않는다');
  await p.locator('#askLog .akReady .akYes').click();
  await p.locator('#askLog .akOffer b').waitFor({ timeout: 8000 });
  assert.equal(await p.locator('#askLog .akOffer b').textContent(), '여상이의 봄날');
  assert.equal(A.asked.at(-1).question, shown, '보여 준 글 그대로만 보낸다');
  assert.deepEqual(Object.keys(A.asked.at(-1).body).sort(), ['history', 'locale', 'question']);
  assert.equal(await titleNow(), '물어보기 트리', '적용 전에는 저장하지 않는다');
  assert.equal(await p.locator('#treeName').textContent(), '물어보기 트리', '적용 전에는 화면 이름도 그대로');
  assert.equal(server.calls.filter((c) => c.path === '/api/shares').length, 0, '저절로 공유하지 않는다');
  assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key }))?.visibility, 'public', '저절로 공개하지 않는다');
  // 누름 칸 44px · 넘침 0 (제안 카드가 열린 1366)
  await p.mouse.move(0, 0);
  const hits = await p.evaluate(auditHitOwners, { within: '#askBox' });
  assert.ok(hits.count >= 6, '1366 묻기 창 누름 칸 수 ' + hits.count);
  assert.ok(hits.overflowX <= 0, '1366 묻기 창 가로 넘침 ' + hits.overflowX);
  assert.deepEqual(hits.small, [], '1366 묻기 창 누름 칸 44px');
  assert.deepEqual(hits.misses, [], '1366 묻기 창 누름 칸을 가리는 것 0');
  await p.locator('#askLog .akOffer .akYes').click();
  await p.waitForFunction(() => document.getElementById('treeName').textContent === '여상이의 봄날', null, { timeout: 8000 });
  assert.equal(await titleNow(), '여상이의 봄날', '적용을 누르면 그때 저장한다');
  await p.waitForFunction(() => document.getElementById('toast').textContent.includes('이름을 바꿨어요'), null, { timeout: 6000 });
  await p.locator('#toast button').click();
  await p.waitForFunction(() => document.getElementById('treeName').textContent === '물어보기 트리', null, { timeout: 8000 });
  assert.equal(await titleNow(), '물어보기 트리', '되돌리기로 원래 이름이 돌아온다');
  await p.waitForFunction(() => document.getElementById('toast').textContent.includes('이름을 되돌렸어요'), null, { timeout: 6000 });

  // 10) 휴대폰(390): 자판이 올라와도 입력 칸과 보내기 단추가 화면 안에 보이고, 누름 칸 44px·넘침 0.
  band({ chunks: ['휴대폰 답'], gap: 10 });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200);
  await p.locator('#askInput').focus();
  await p.locator('#askInput').fill('휴대폰 질문');
  await p.setViewportSize({ width: 390, height: 430 });
  await p.waitForTimeout(250);
  const kb = await p.evaluate(() => {
    const r = document.getElementById('askInput').getBoundingClientRect(), s = document.getElementById('askSend').getBoundingClientRect(), b = document.getElementById('askBox').getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, send: s.bottom, boxTop: b.top, boxBottom: b.bottom, inner: innerHeight, over: document.getElementById('askBox').scrollWidth - document.getElementById('askBox').clientWidth };
  });
  assert.ok(kb.top >= 0 && kb.bottom <= kb.inner + 0.5, '자판이 올라와도 입력 칸이 화면 안에 보인다 ' + JSON.stringify(kb));
  assert.ok(kb.send <= kb.inner + 0.5, '보내기 단추도 화면 안에 보인다 ' + JSON.stringify(kb));
  assert.ok(kb.over <= 0, '390 묻기 창 가로 넘침 ' + kb.over);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200);
  await p.mouse.move(0, 0);
  const hits390 = await p.evaluate(auditHitOwners, { within: '#askBox' });
  assert.ok(hits390.count >= 6, '390 묻기 창 누름 칸 수 ' + hits390.count);
  assert.ok(hits390.overflowX <= 0, '390 묻기 창 가로 넘침 ' + hits390.overflowX);
  assert.deepEqual(hits390.small, [], '390 묻기 창 누름 칸 44px');
  assert.deepEqual(hits390.misses, [], '390 묻기 창 누름 칸을 가리는 것 0');
  // 일부러 만든 한도(429)·꺼짐(503) 응답은 브라우저가 'Failed to load resource' 한 줄로 적는다 — 그 줄 말고는 오류 0.
  const realErrors = dev.errors.filter((e) => !/Failed to load resource: the server responded with a status of (429|503)/.test(e));
  assert.deepEqual(realErrors, [], '1366·390 묻기 창: 화면·콘솔 오류 0');
  await dev.ctx.close();

  // 11) 여섯 말 × 390·1366: 창이 넘치지 않고 화면 오류 0
  const six = await langPage(browser, server.origin, 'ko');
  for (const lang of LANGS5) {
    band({ chunks: ['답이에요.'], gap: 5 });
    await six.go('/v51/?lang=' + lang);
    await six.p.waitForFunction(() => typeof openAsk === 'function' && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await six.p.evaluate(() => openAsk());
    await six.p.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 });
    await six.p.locator('#askNew').click();
    await six.p.locator('#askInput').fill('hello');
    await six.p.locator('#askSend').click();
    await six.p.waitForFunction(() => document.querySelectorAll('#askLog .akTurn.assistant .akText').length === 1 && document.querySelectorAll('#askLog .akDots').length === 0, null, { timeout: 8000 });
    for (const width of [1366, 390]) {
      await six.p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await six.p.waitForTimeout(150);
      const over = await six.p.evaluate(() => {
        const b = document.getElementById('askBox'), br = b.getBoundingClientRect(), out = [];
        for (const el of b.querySelectorAll('*')) { const r = el.getBoundingClientRect(); if (r.width && (r.right > br.right + 1 || r.left < br.left - 1)) out.push((el.className || el.tagName) + ''); }
        return { box: b.scrollWidth - b.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: out.slice(0, 3) };
      });
      assert.ok(over.box <= 0, lang + ' ' + width + ': 묻기 창 가로 넘침 ' + over.box);
      assert.ok(over.doc <= 0, lang + ' ' + width + ': 화면 가로 넘침 ' + over.doc);
      assert.deepEqual(over.out, [], lang + ' ' + width + ': 창 밖으로 넘친 것 0');
    }
  }
  assert.deepEqual(six.errors, [], '여섯 말 묻기 창: 화면 오류 0');
  await six.ctx.close();

  // 12) 손님: 묻기 창은 열리지 않고 로그인 창이 뜬다. 도우미 길은 부르지 않는다.
  const g = await page(browser, server.origin, { width: 390 });
  const gCalls = []; g.p.on('request', (r) => { if (r.url().includes('/api/ai-assist/')) gCalls.push(r.url()); });
  await g.go('/v51/');
  await g.p.waitForFunction(() => typeof openAsk === 'function' && typeof Store === 'object', null, { timeout: 20000 });
  await g.p.evaluate(() => openAsk());
  await g.p.locator('#join[open]').waitFor({ timeout: 10000 });
  assert.equal(await g.p.locator('#askBox').isHidden(), true, '손님은 묻기 창이 열리지 않는다');
  assert.deepEqual(gCalls, [], '손님은 도우미 길을 부르지 않는다');
  assert.deepEqual(g.errors, []);
  await g.ctx.close();
});

// #3094: 묻기 창의 대화는 회원마다 따로다. 나가기·회원 바뀜·로그인 풀림·다른 탭에서 나가기에 모두 지워지고, 트리는 켠 사람의 공개 사본만 보낸다.
test('#3094 5.1 묻기 창 개인정보: 회원 A 의 글이 B 의 화면·저장소·요청에 0, 흘러나오는 중 나가기, 확인 전에는 안 그림, 로그인 풀림, 다른 탭 나가기, 스위치 꺼짐·켜짐의 요청 본문', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  let slowWho = 0;
  const server = await startV5Server({ root: SITE, delay: (path) => (path === '/api/subject' ? slowWho : 0) });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const A = server.assist, asked = () => A.asked.length;
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await saveTree(dev, { name: '공개할 트리', memo: '메모-비밀' });
  const up = (q, nick) => q.waitForFunction((nick) => typeof openAsk === 'function' && typeof Store === 'object' && Store.nick === nick && !!document.getElementById('aiGo'), nick, { timeout: 20000 });
  const open = async (q) => { await q.locator('#aiGo').click(); await q.locator('#askBox:not([hidden])').waitFor({ timeout: 5000 }); };
  const ask = async (q, text) => { const n = asked(); await q.locator('#askInput').fill(text); await q.locator('#askSend').click(); await q.waitForFunction(() => document.getElementById('askStop').hidden && !document.querySelector('#askLog .akDots'), null, { timeout: 9000 }); assert.equal(asked(), n + 1, text + ': 한 번 보낸다'); };
  // 묻기 창 어디에도(화면·입력 칸·저장소) 그 글이 없다
  const left = (q, word) => q.evaluate((word) => [document.getElementById('askBox').textContent, document.getElementById('askInput').value, JSON.stringify({ ...sessionStorage })].map((s) => s.includes(word)), word);
  const NONE = [false, false, false], login = (as) => dev.go('/auth/login?next=%2Fv51%2F&as=' + as);
  const cleared = (q, tag) => q.waitForFunction(() => document.getElementById('askBox').hidden && !document.querySelector('#askLog .akTurn') && !document.getElementById('askInput').value && !sessionStorage.getItem('ask51.chat.v1'), null, { timeout: 6000 }).catch(() => assert.fail(tag + ': 대화가 남아 있다'));

  // 1) A 의 대화 → 새로 고침: 회원이 확인되기 전에는 옛 대화를 그리지 않는다.
  Object.assign(A, { chunks: ['A답-비밀'], gap: 5 });
  await login('subject-a'); await up(p, 'tester_a'); await open(p); await ask(p, 'A질문-비밀');
  assert.equal(await p.locator('#aiGo').getAttribute('aria-pressed'), 'true', '[AI] 는 창이 열려 있음을 알린다');
  const kept = await p.evaluate(() => sessionStorage.getItem('ask51.chat.v1'));
  assert.equal(JSON.parse(kept).who, 'subject-a', '누구 것인지 함께 적는다'); assert.equal(kept.includes('tester_a'), false, '공개 아이디는 적지 않는다');
  slowWho = 900; await dev.go('/v51/'); await up(p, 'tester_a'); await open(p);
  assert.equal(await p.locator('#askLog .akTurn').count(), 0, '확인 전에는 그리지 않는다');
  await p.locator('#askLog .akTurn.assistant').waitFor({ timeout: 6000 }); assert.match(await p.locator('#askLog').textContent(), /A답-비밀/, '같은 회원이면 이어서 보인다');
  slowWho = 0;

  // 2) 답이 흘러나오는 중에 나가기 → 같은 탭에서 B 로 로그인
  Object.assign(A, { chunks: ['A앞-비밀 ', 'A늦은답-비밀 ', '끝'], gap: 700 });
  await p.locator('#askInput').fill('A둘째-비밀'); await p.locator('#askSend').click();
  await p.waitForFunction(() => document.getElementById('askLog').textContent.includes('A앞-비밀'), null, { timeout: 6000 });
  await p.locator('#askInput').fill('A쓰던글-비밀');
  await p.evaluate(() => Store.leave().then(() => LT.swap('/')));
  await cleared(p, '흘러나오는 중 나가기'); await p.waitForTimeout(1800);
  assert.deepEqual(await left(p, '비밀'), NONE, '늦게 온 답도 들어오지 않는다');
  await p.evaluate((kept) => sessionStorage.setItem('ask51.chat.v1', kept), kept);   // 지우지 못하고 남은 A 의 기록
  Object.assign(A, { chunks: ['B답'], gap: 5 });
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await ask(p, 'B질문');
  assert.deepEqual(await left(p, '비밀'), NONE, 'B 의 화면·저장소에 A 의 글 0');
  assert.equal(A.asked.at(-1).subject, 'subject-b'); assert.equal(JSON.stringify(A.asked.at(-1).body).includes('비밀'), false, 'B 의 요청 본문에 A 의 글 0'); assert.deepEqual(A.asked.at(-1).history, []);
  // 누구 것인지 적히지 않은 예전 기록도 버린다.
  await p.evaluate(() => sessionStorage.setItem('ask51.chat.v1', JSON.stringify({ turns: [{ role: 'user', text: '옛기록-비밀' }] })));
  await dev.go('/v51/'); await up(p, 'tester_b'); await open(p); await ask(p, 'B둘째');
  assert.deepEqual(await left(p, '비밀'), NONE, '표시 없는 기록은 버린다'); assert.equal(JSON.stringify(A.asked.at(-1).body).includes('비밀'), false);

  // 3) 다른 탭에서 나가기: 이 탭의 대화도 곧바로 지워진다.
  const tab = await dev.ctx.newPage(); await tab.goto(server.origin + '/v51/'); await up(tab, 'tester_b');
  await p.locator('#askInput').fill('B쓰던글'); await tab.evaluate(() => Store.leave());
  await cleared(p, '다른 탭에서 나가기'); await tab.close();

  // 4) 로그인 풀림(401): 보내기 직전에 알아채 보내지 않고 지운다.
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await ask(p, 'B셋째');
  await dev.ctx.clearCookies(); let n = asked();
  await p.locator('#askInput').fill('B넷째'); await p.locator('#askSend').click();
  await cleared(p, '로그인 풀림'); assert.equal(asked(), n, '로그인이 풀리면 보내지 않는다');

  // 5) 다른 탭에서 말없이 회원이 바뀜: 앞사람의 창에서는 보내지 않고, 다시 열면 화면을 새로 읽는다.
  await login('subject-b'); await up(p, 'tester_b'); await open(p); await ask(p, 'B다섯째');
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]); n = asked();
  await p.locator('#askInput').fill('B여섯째'); await p.locator('#askSend').click();
  await cleared(p, '회원 바뀜'); assert.equal(asked(), n, '바뀐 회원으로 보내지 않는다');
  await p.locator('#aiGo').click(); await up(p, 'tester_a');

  // 6) 스위치: 서버 설정이 꺼져 있으면 없고, 켜져 있어도 처음에는 꺼짐 — 질문만 보낸다.
  const PLAIN = ['history', 'locale', 'question'], keys = () => Object.keys(A.asked.at(-1).body).sort();
  const see = async () => { await p.waitForFunction((key) => TreePage.tree?.key === key || !!TreePage.tree, key, { timeout: 20000 }); await open(p); };
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see();
  await ask(p, '설정 꺼짐'); assert.equal(await p.locator('#askSee').isHidden(), true, '서버 설정이 꺼져 있으면 켜는 자리도 없다'); assert.deepEqual(keys(), PLAIN);
  A.screen = true;
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see(); await p.locator('#askSee').waitFor({ timeout: 6000 });
  assert.equal(await p.locator('#askSee').getAttribute('aria-pressed'), 'false', '처음에는 꺼짐'); await ask(p, '켜지 않음'); assert.deepEqual(keys(), PLAIN, '꺼져 있으면 질문만');
  await p.locator('#askSee').click(); await ask(p, '공개 전 트리'); assert.deepEqual(keys(), PLAIN, '켜도 공개하지 않은 트리는 보내지 않는다');
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key)); await up(p, 'tester_a'); await see(); await p.locator('#askSee[aria-pressed=true]').waitFor({ timeout: 6000 });
  await ask(p, '공개한 트리');
  const wire = A.asked.at(-1).body;
  assert.deepEqual([wire.screen_context.screen, wire.screen_context.items[0].title, wire.screen_refs[0].shareId], ['tree', '공개할 트리', shareId], '켜면 공개한 트리의 이름');
  const now = await p.evaluate(() => TreePage.now?.momentKey || ''); if (now) assert.equal(wire.screen_refs[1]?.momentId, now, '지금 순간');
  const notes = await p.evaluate(() => TreePage.tree.moments.flatMap((m) => [m.note, m.memo]).filter(Boolean));
  assert.ok(notes.includes('메모-비밀'), '시험 트리에 메모가 있다');
  for (const s of notes) assert.equal(JSON.stringify(wire).includes(s), false, '한마디와 메모는 보내지 않는다: ' + s);
  await p.locator('#askSee').click(); await ask(p, '다시 끔'); assert.deepEqual(keys(), PLAIN, '끄면 다시 질문만');
  // 남의 공개 트리: 켜도 공개 사본의 글만, 메모는 없다.
  await login('subject-b'); await up(p, 'tester_b'); await dev.go('/v51/tree?t=' + shareId); await up(p, 'tester_b'); await see();
  await p.locator('#askSee').waitFor({ timeout: 6000 }); assert.equal(await p.locator('#askSee').getAttribute('aria-pressed'), 'false', '켠 것도 회원을 따라가지 않는다');
  await p.locator('#askSee').click(); await ask(p, '남의 트리');
  assert.equal(A.asked.at(-1).body.screen_context.items[0].title, '공개할 트리'); assert.equal(JSON.stringify(A.asked.at(-1).body).includes('메모-비밀'), false, '남의 메모는 보내지 않는다');
  assert.equal(await p.locator('#askLog .akChip').count(), 0, '남의 트리에는 이름 붙이기가 없다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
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

  // 1) 내 메뉴: '내 자료와 도움'·약관 링크(4.1 과 같은 주소, 새 창, noopener)·탈퇴 안내와 링크
  await p.locator('#meGo').click();
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  const menu = await p.evaluate(() => {
    const mine = document.getElementById('mine');
    const link = (id) => { const el = document.getElementById(id); return { href: el.getAttribute('href'), target: el.getAttribute('target'), rel: el.getAttribute('rel'), text: el.textContent.trim() }; };
    return { text: mine.innerText, privacy: link('mdPrivacy'), terms: link('mdTerms'), withdraw: link('mdWithdrawLink'), exportBtn: !!document.getElementById('mdExport'), feedbackBtn: !!document.getElementById('mdFeedbackBtn'), missing: document.querySelector('#mine .mdWarn')?.textContent || '' };
  });
  assert.ok(menu.text.includes('내 자료와 도움'), '내 메뉴에 내 자료와 도움 제목');
  assert.ok(menu.feedbackBtn && menu.exportBtn, '의견 보내기·기록 내보내기 칸');
  assert.deepEqual([menu.privacy.href, menu.privacy.target], ['https://auth.padiem.net/privacy#lovetree', '_blank'], '개인정보 처리방침 주소·새 창');
  assert.deepEqual([menu.terms.href, menu.terms.target], ['https://auth.padiem.net/terms', '_blank'], '이용약관 주소·새 창');
  assert.match(menu.privacy.rel, /\bnoopener\b/, '처리방침 noopener'); assert.match(menu.terms.rel, /\bnoopener\b/, '약관 noopener');
  assert.ok(menu.text.includes('계정 탈퇴는 러브트리 4.1 설정에서 할 수 있어요'), '탈퇴 안내 문구');
  assert.match(menu.withdraw.href, /^\/v41\/\?lang=ko&account=1#settings\/handle$/, '4.1 설정으로 가는 링크');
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
  await p.locator('#meGo').click();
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
  await p.locator('#meGo').click();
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
  await p.locator('#meGo').click();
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
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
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

  // 7) 탈퇴 안내 링크의 실제 목적지: 4.1 설정이 열리고 계정 탈퇴 칸이 열린다
  const w = await dev.ctx.newPage();
  await w.goto(server.origin + menu.withdraw.href, { waitUntil: 'load' });
  await w.waitForFunction(() => document.getElementById('account-settings')?.open === true, null, { timeout: 30000 });
  await w.locator('#settings-tab-account').click();
  await w.locator('#account-settings-delete summary').click();
  await w.locator('#account-delete').waitFor({ state: 'visible', timeout: 5000 });
  assert.ok((await w.locator('#account-settings-delete').innerText()).includes('계정 탈퇴'), '4.1 설정의 계정 탈퇴 자리가 열린다');
  await w.close();
  await dev.ctx.close();

  // 8) 360·390·1366: 내 메뉴·의견 창 가로 넘침 0 · 누름 칸 44px · 콘솔 오류 0
  for (const width of [360, 390, 1366]) {
    const m = await device(browser, server.origin, { width });
    const q = m.p;
    q.on('console', (msg) => { if (msg.type() === 'error') m.errors.push('console ' + msg.text()); });
    await m.go('/v51/');
    await q.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof MyData === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await q.locator('#meGo').click();
    await q.locator('#mine[open]').waitFor({ timeout: 5000 });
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
    await g.p.evaluate(() => { const fl = document.getElementById('flow'); fl.scrollTop = fl.scrollHeight; });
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
    assert.deepEqual([r.mid.path, r.end.path], ['/v51/', '/v51/door'], tag + '[놀이]는 다 열린 뒤');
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
    for (const [skin, sel] of [['book', /^\d+$/], ['lp', /./]]) {
      await me.go('/v51/tree?t=' + await saveTree(me, { name: '책등 ' + skin, skin })); await me.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree);
      await me.p.evaluate(() => document.getElementById('seeBig').click()); await me.p.waitForTimeout(600);
      if (skin === 'book') { await me.p.locator('#treeShape button[aria-label="책 펼치기"]').click(); await me.p.waitForTimeout(900); }
      const over = await me.p.evaluate((words) => { const box = (e) => e.getBoundingClientRect(), floats = [...document.querySelectorAll('#treePage button.round.wTalk,#treePage button.round.wMemo')].filter((e) => e.getClientRects().length).map(box), rows = [...document.querySelector('#treeShape .limeBox').shadowRoot.querySelectorAll('button')].filter((e) => e.getClientRects().length && new RegExp(words).test((e.textContent + (e.ariaLabel || '')).trim())); return { floats: floats.length, rows: rows.length, hit: rows.filter((e) => { const a = box(e); return floats.some((b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1); }).length }; }, sel.source);
      assert.equal(over.floats, 2, tag + skin + ' 떠 있는 단추 둘'); assert.ok(over.rows >= 3, tag + skin + ' ' + over.rows); assert.equal(over.hit, 0, tag + skin + ': 단추에 가린 것 0');
    }
    assert.deepEqual(me.errors, [], tag + '오류 0'); await me.ctx.close();
    const guest = await page(browser, server.origin, { width });
    r = await early(guest, press('trees')); assert.deepEqual([r.mid.join, r.end.join, r.end.path], [false, true, '/v51/'], tag + '손님은 다 열린 뒤 로그인 창');
    await guest.ctx.close();
  }
});

test('#3063 v6.27 사용법: 모든 줄·놀이 열둘·모양 열일곱, 적힌 단추가 화면에 있다, 손님은 로그인 창, 자판, 여섯 말 × 360·390·1366 넘침 0·누름 44', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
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
  await open(); seen.push(...await labels()); await mine.locator('.mnX').click();
  await me.go('/v51/moments'); await up(); await p.locator('#moments button', { hasText: '팔로우' }).first().waitFor(); seen.push(...await labels());
  const key = await saveTree(me, { memo: '첫 메모' }); await me.go('/v51/tree?t=' + key); await up(); await p.locator('#seeShape').waitFor(); seen.push(...await labels());
  await p.locator('#treePage button', { hasText: /^공유$/ }).first().click(); await p.locator('#share[open]').waitFor(); seen.push(...await labels()); await p.keyboard.press('Escape');
  await me.go('/v51/'); await up(); await p.locator('#menu [data-do=add]').click(); await p.locator('#bringAdd').waitFor(); seen.push(...await labels());
  await me.go('/v51/'); await up(); await p.locator('#aiGo').click(); await p.locator('#askNew').waitFor(); seen.push(...await labels()); await p.locator('#askClose').click();
  await open('use');
  const rows = await mine.evaluate((d) => [...d.querySelectorAll('details')].map((x) => ({ name: x.querySelector('b').textContent, open: x.open, lines: [...x.querySelectorAll('li')].map((l) => l.textContent) })));
  assert.equal(rows.length, 9, '처음이라면 아홉 줄'); assert.deepEqual(rows.map((r) => r.open), [true, ...Array(8).fill(false)], '첫 줄은 펼쳐져 있다');
  for (const r of rows) { assert.ok(r.lines.length > 1, r.name); for (const m of marks(r.lines.join())) if (m !== '북마크 내보내기') assert.ok(seen.some((s) => s.includes(m)), r.name + ': [' + m + '] 단추가 화면에 있다'); }
  assert.doesNotMatch(rows.map((r) => r.lines.join()).join(), /포인트|이야기책|보는 순서|\[보내기\]|크게 보기/, '5.1 에 없는 것은 적지 않는다');
  for (let i = 1; i < rows.length; i++) { await mine.locator('summary').nth(i).click(); assert.deepEqual(await mine.evaluate((d) => [...d.querySelectorAll('details')].flatMap((x, n) => (x.open ? [n] : []))), [i], rows[i].name + ' 하나만 열린다'); await audit('사용법 ' + rows[i].name); }
  await mine.locator('summary').first().click(); await mine.evaluate((d) => { d.scrollTop = 0; }); await shot('390-use');

  // 2) 놀이: 열두 가지 이름과 한 줄, 누르면 창이 닫히고 그 놀이가 열린다
  await mine.locator('[data-to=usePlay]').click(); await audit('놀이 390'); await shot('390-plays');
  const plays = await mine.evaluate((d) => [...d.querySelectorAll('[data-play]')].map((b) => ({ id: b.dataset.play, name: b.querySelector('b').textContent, said: b.querySelector('small').textContent })));
  assert.equal(plays.length, 12); for (const x of plays) assert.ok(x.name && x.said, x.id);
  await mine.locator('.mnBack').click(); assert.equal(await p.evaluate(() => document.activeElement.dataset.to), 'usePlay', '뒤로 가면 누른 줄로');
  for (const x of plays) {
    await me.go('/v51/'); await up(); await open('use', 'usePlay'); await mine.locator('[data-play=' + x.id + ']').focus(); await p.keyboard.press('Enter');
    await p.waitForFunction(() => !document.getElementById('mine').open && !!Arcade.on, null, { timeout: 10000 });
  }

  // 3) 모양: 열일곱 가지가 한 번씩, 하나만 열리고, 적힌 단추가 그 모양 화면에 있다
  await me.go('/v51/'); await up(); await open('use', 'useShape');
  const shapes = await mine.evaluate((d) => [...d.querySelectorAll('[data-shape]')].map((b) => b.dataset.shape)), said = {};
  assert.deepEqual([...shapes].sort(), (await p.evaluate(() => Object.keys(SHAPES))).sort(), '모든 모양이 한 번씩');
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
    await me.go('/v51/?lang=' + lang); await up(); await open('use');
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

// #3063 묶음 2: 작은 누름 칸 44px · 토스트·정렬 칩·놀이 제목·월드컵 선택 대비 4.5:1.
// 이 파일이 가장 짧은 v5 화면 시험 파일이라 여기에 더한다(새 시험 파일 없음). 측정은 화면의 실제 사각형·효과 바탕으로 잰다.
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
