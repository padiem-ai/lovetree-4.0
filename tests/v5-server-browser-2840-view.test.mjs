// #2840 (2 연결) 러브트리 5 화면 시험 — 보기 15종 감사·쪽지 고침 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';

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
