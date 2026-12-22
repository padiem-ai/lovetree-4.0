// #2840 (2 연결) 러브트리 5 화면 시험 — 보기 15종 감사·쪽지 고침 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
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
  assert.ok(menu.missing.includes('5.1에서만 쓰는 값') && menu.missing.includes('들어가지 않아요'), '4.1 백업에 빠지는 값을 화면에 사실대로');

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
