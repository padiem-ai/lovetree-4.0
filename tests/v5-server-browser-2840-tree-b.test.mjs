import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
import { noShelf } from './helpers/v51-mine.mjs';
// #2840 (2 연결) 러브트리 5 화면 시험 — 트리·댓글·마음·쪽지·보기 C 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, launchV5BrowserWithYouTubeFake, auditHitOwners, auditOverlapOwners, layTree, layOpen, laySize, layBad, Down } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { chromium, skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { save51, open51, clean51, tapTalk, tapPlay, press51, draftTree51 } from './helpers/v5-server-2840-tree.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

// ---------- #3063 M4a-2: 전체 지도 · v6.17 보기(마인드맵 · 나무 · 꽃 나무 · 재생목록) · 벚꽃 나무 · 별밤 ----------
const inSlot51 = (sel) => (window.__yt?.players || []).some((p) => !p.destroyed && !!document.querySelector(sel)?.contains(p.iframe));

test('#3063 M4a-2 /v51/ 전체 지도: 넓은 화면 · 휴대폰 · 눕힌 휴대폰 모두 연 직후에는 카드만 보이고 멈춘다(844×390) · v6.17 보기 넷(1366·390)', { skip: REQUIRE ? false : skip, timeout: 280000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [1366, 390, 844]) {
    const dev = await device(browser, server.origin, { width });
    if (width === 844) await dev.p.setViewportSize({ width, height: 390 });      // 눕힌 휴대폰: 디자인이 따로 정하지 않아 전의 지도 그대로다
    const key = await save51(dev, 'mind', 6, '지도 트리');
    await open51(dev, key);
    // 마인드맵(v6.17): 가운데 하트 · 감정 가지 · 순간 카드. 감정 고르기(B)는 열리지 않는다.
    const mind = await dev.p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, host = r.firstElementChild; return { cls: host.className, core: !!r.querySelector('.core'), leaves: r.querySelectorAll('.leafy').length }; });
    assert.ok(mind.cls.includes('mmap') && mind.core && mind.leaves === 6, width + ': v6.17 마인드맵 — ' + JSON.stringify(mind));
    // 폰에서는 모양 칸이 첫 화면 아래에 있다(아래 메뉴 줄 뒤) — 칸을 화면 가운데로 굴린 뒤에 잰다.
    await dev.p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' }));
    if (width !== 844) await clean51(dev, width + ' 마인드맵');      // 844×390 은 판(411px)이 화면보다 높아 한 번에 다 보이지 않는다
    await press51(dev.p, '#seeStill');
    if (width !== 1366) await dev.p.waitForFunction(() => TreePage.playing, null, { timeout: 8000 }); else await dev.p.waitForFunction(inSlot51, '#seeSlot', { timeout: 8000 });
    // 하트를 누르면 전체 지도. 지금 순간이 옆 작은 칸에서 소리 없이 돈다.
    await dev.p.evaluate(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.core').click());
    await dev.p.waitForFunction(() => Detail.open && !document.getElementById('mapAll').hidden, null, { timeout: 5000 });
    // 눕힌 휴대폰도 디자인 11판부터 세운 휴대폰과 같다
    // 넓은 화면과 휴대폰(확정 디자인): 카드만 보이고 멈춘다. 순간을 누르면 가운데 큰 창에서 튼다(tests/v5-server-browser-2840-map.test.mjs)
    await dev.p.waitForTimeout(400);
    assert.deepEqual(await dev.p.evaluate(() => [TreePage.playing, document.querySelector('#mapAll .mapSide').hidden, [...document.querySelectorAll('.mapKinds button')].map((b) => b.textContent), !!history.state?.map]), [false, true, ['둥글게', '감정별', '차례로'], true], width + ': 전체 지도 — 연 직후에는 카드만');
    for (const kind of width === 844 ? ['story', 'ring'] : ['bundle', 'story', 'ring']) { await dev.p.locator('.mapKinds button[data-kind=' + kind + ']').click(); await dev.p.waitForTimeout(500); await clean51(dev, width + ' 전체 지도 ' + kind, '#mapAll'); }
    await dev.p.locator('#mapAll .mapShut').click();
    await dev.p.waitForFunction(() => !Detail.open && document.getElementById('mapAll').hidden && !history.state?.map, null, { timeout: 5000 });
    if (width === 844) { assert.deepEqual(dev.errors, [], width + ': 오류 0'); await dev.ctx.close(); continue; }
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
      await press51(dev.p, '#seeShape');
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
      if (width > 760) await press51(dev.p, '#seeBig');
      await dev.p.waitForFunction((phone) => (phone || document.getElementById('treePage').classList.contains('bigStage')) && !document.getElementById('sceneSky').hidden, width <= 760, { timeout: 5000 });      // 휴대폰은 늘 화면 가득이다
      await dev.p.waitForTimeout(500);
      const sky = await dev.p.evaluate(() => { const s = document.getElementById('sceneSky').getBoundingClientRect(), p = document.getElementById('treePage').getBoundingClientRect(); return { dark: document.getElementById('treePage').classList.contains('dark'), covers: Math.abs(s.width - p.width) < 2 && Math.abs(s.height - p.height) < 2, bg: getComputedStyle(document.getElementById('sceneSky')).backgroundColor !== 'rgba(0, 0, 0, 0)', moving: document.getAnimations().filter((a) => a.playState === 'running').length }; });
      assert.deepEqual(sky, { dark: true, covers: true, bg: true, moving: 0 }, width + ': ' + name + ' 전체 보기 — 하늘 · 움직임 줄이기');
      await clean51(dev, width + ' ' + name + '(전체 보기)', '#treePage');
      if (width > 760) { await press51(dev.p, '#seeBig');
      await dev.p.waitForFunction(() => !document.getElementById('treePage').classList.contains('bigStage') && document.getElementById('sceneSky').hidden, null, { timeout: 5000 }); }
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
    for (const [w, h] of [[768, 1024], [844, 390], [320, 640], [360, 640], [390, 844], [760, 900]]) {
      await laySize(p, w, h); if (w <= 760) await tapTalk(p); else if (h === 390) await p.locator('#pkTabs [data-k=talk]').click();      // 휴대폰은 [댓글] 모두 보기, 눕히면 [댓글] 탭에서 쓴다
      assert.deepEqual(await layBad(p, w <= 760 ? '#treePage' : '#see'), [], lang + ' ' + w);
      const input = await p.evaluate(() => document.getElementById('sayText').getBoundingClientRect().width);
      assert.ok(input >= 120, lang + ' ' + w + ': 댓글 칸 ' + input);
    }
    await dev.ctx.close();
  }
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const items = (p) => p.evaluate(() => [...document.querySelectorAll('#momentMenu button, #momentMenu a')].map((b) => b.textContent + (b.hasAttribute('aria-pressed') ? ':' + b.getAttribute('aria-pressed') + ':' + (getComputedStyle(b, '::after').content.includes('✓') ? '✓' : '') : '')));
  const own = await device(browser, server.origin, { width: 390 }), { p } = own;
  await layOpen(own, key);
  await press51(p, '#seeMenu');
  assert.deepEqual(await items(p), ['언제 · 누구', '순간 고치기', '다른 트리로 옮기기', '지우기', '보는 순서 · 담은 차례대로', '원본 보기', '목록에 담기', '반복:false:', '섞기:false:', '이름 바꾸기', '모두에게 공개', '이야기책', '내 순간으로 놀기', '트리 고치기 · 삭제', '덕질친구에게 묻기', '러브트리 4.1'], '주인의 [더보기]');
  await p.locator('#momentMenu button', { hasText: '섞기' }).click();
  await press51(p, '#seeMenu');
  assert.ok((await items(p)).includes('섞기:true:✓'), '켜진 것이 메뉴 안에서 보이고 읽힌다');
  await p.locator('#momentMenu button', { hasText: '섞기' }).click();
  // 재생 중 화면을 돌려도 영상을 새로 부르거나 멈추지 않고, 쓰던 댓글이 남는다.
  await press51(p, '#seePlay');
  await p.waitForFunction(() => TreePage.playing, null, { timeout: 10000 }); await tapTalk(p);
  await p.locator('#sayText').fill('쓰던 댓글');
  const before = await p.evaluate(() => ({ loads: window.__yt.loads.length, time: TreePage.time }));
  for (const [w, h] of [[844, 390], [390, 844], [768, 1024], [390, 844]]) {
    await laySize(p, w, h);
    const s = await p.evaluate(() => ({ loads: window.__yt.loads.length, time: TreePage.time, on: TreePage.playing, text: document.getElementById('sayText').value, loop: document.getElementById('seeLoop').getClientRects().length > 0 }));
    assert.deepEqual([s.loads, s.on, s.text, s.loop], [before.loads, true, '쓰던 댓글', false], w + ': 재생 · 쓰던 글 · 반복은 ⋯ 안에');
    assert.ok(s.time >= before.time, w + ': 처음으로 돌아가지 않는다');
  }
  if (await p.locator('#treePage.pocket').count()) await p.locator('#pkShut').click(); await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('pocket'));
  await p.locator('#pkBar [data-k=sound]').click(); const loud = p.locator('#pkPop button').first(); assert.equal(await loud.getAttribute('aria-label'), '소리 끄기', '소리는 아래 줄의 [소리]에 있다');
  await loud.click(); await p.waitForFunction(() => TreePage.quiet); assert.equal(await loud.getAttribute('aria-label'), '소리 켜기', '소리를 껐다'); await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => TreePage.playing), true, '소리를 꺼도 재생은 이어진다');
  assert.deepEqual(own.errors, []);
  // 주인이 아닌 사람과 손님: 주인만 쓰는 항목이 없다. 넓은 화면의 [더보기]에는 보기와 신고만 있다.
  const other = await device(browser, server.origin, { width: 390, as: 'subject-b' });
  await layOpen(other, SHARE);
  const guest = await fGuest(browser, server.origin, 390, server.origin + '/v51/tree?t=' + SHARE + '&lang=ko');
  await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  for (const who of [other, guest]) {
    await press51(who.p, '#seeMenu');
    assert.deepEqual(await items(who.p), ['보는 순서 · 담은 차례대로', '순서 바꾸기', '원본 보기', '반복:false:', '섞기:false:', 'tester_a', '이 순간 신고하기', '이 트리 신고하기', '덕질친구에게 묻기', '러브트리 4.1'], '주인용 항목이 없다. 휴대폰의 트리 화면에는 내 메뉴가 없어 회원도 여기서 4.1 로 간다');
    await laySize(who.p, 1280, 900);
    assert.deepEqual(await who.p.evaluate(() => ['seeMenu', 'momentMenu', 'seeLoop', 'seeMix'].map((id) => document.getElementById(id).getClientRects().length > 0)), [true, false, false, false], '넓은 화면은 ⋯ 하나에 모은다');
    await press51(who.p, '#seeMenu'); assert.deepEqual(await items(who.p), ['반복:false:', '섞기:false:', '넓게:false:', '영상만:false:', '전체 화면:false:', '이 순간 신고하기', ...(who === guest ? ['러브트리 4.1'] : [])], '넓은 화면의 ⋯ 에도 주인의 것이 없다'); await press51(who.p, '#seeMenu');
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
      if (w <= 760) {      // 휴대폰은 모양이 늘 화면 가득이고, 순서 줄은 그 아래에 있다
        const gap = await p.evaluate(() => document.querySelector('#pkFilm').getBoundingClientRect().top - document.getElementById('treeShape').getBoundingClientRect().bottom); assert.ok(gap >= -1, skin + ' ' + w + ': 모양 아래 끝과 순서 줄 사이 ' + gap); continue;
      }
      await press51(p, '#seeBig');
      if (skin === 'wall') {
        // v7.3 영상 벽은 전체 보기에서 카드 안에서 틀고, 떠 있는 댓글·메모 줄 대신 전체 보기 틀(.held)을 쓴다.
        await p.waitForFunction(() => document.getElementById('treePage').classList.contains('held'), null, { timeout: 5000 });
        await settleRects(p, ['#treeShape'], { label: 'wall ' + w + ' 전체 보기 판' });
        const wall = await p.evaluate(() => { const b = document.querySelector('.wideBar'), r = document.getElementById('treeShape').getBoundingClientRect(); return { bar: !!(b && b.getClientRects().length), held: document.getElementById('treePage').classList.contains('held'), inside: r.left >= -1 && r.right <= innerWidth + 1 }; });
        assert.deepEqual(wall, { bar: false, held: true, inside: true }, 'wall ' + w + ': 전체 보기는 벽 안에서 틀고 화면 안에 있다');
        continue;
      }
      if (skin === 'mind' && w > 760) {      // 넓은 화면의 마인드맵은 바로 큰 지도다
        await p.waitForFunction(() => Detail.open, null, { timeout: 5000 }); await p.keyboard.press('Escape'); await p.waitForFunction(() => !Detail.open, null, { timeout: 5000 });
        continue;
      }
      // 넓은 화면은 떠 있는 단추 대신 아래의 한 줄(#bigBar)이다
      const low = w > 760 ? '#bigBar' : '.wideBar'; await p.waitForFunction((q) => document.querySelector(q)?.getClientRects().length, low, { timeout: 5000 });
      await settleRects(p, [low, '#treeShape'], { visible: true, label: skin + ' ' + w + ' 아래 줄 자리' });
      const gap = await p.evaluate((q) => document.querySelector(q).getBoundingClientRect().top - document.getElementById('treeShape').getBoundingClientRect().bottom, low);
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
    // 62-7(확정 디자인 v7.12): 넓은 화면 담기 머리줄의 닫기는 보이는 38px 이고, 누름 칸만 ::after 로 44px 로 넓힌다. 누름 칸으로 잰다.
    const m = await p.evaluate(() => Object.fromEntries(['#composerTop #close', '#urlBox input'].map((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); const a = getComputedStyle(e, '::after'); const k = a.content === 'none' ? 0 : -Math.min(0, parseFloat(a.inset) || 0); return [s, Math.min(r.width, r.height) + 2 * k]; })));
    if (base === '/v51/' || h > 550) assert.ok(m['#composerTop #close'] >= 44, base + ' ' + w + ': 닫기 ' + JSON.stringify(m));
    assert.ok(m['#urlBox input'] >= 44, base + ' ' + w + ': 링크 칸 ' + JSON.stringify(m));
  }
  assert.deepEqual(dev.errors, []);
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
const WINDOWS = [['종', '#bell', '#bellPop', 'list'], ['묻기', '#aiGo', '#askBox', 'ask'], ['언어', '#homeTop #langGo', '#langPop', 'list'], ['친구', '#brandToggle', '#brandChoices', 'list'], ['판', '.verOpen', '#verSheet', 'list'], ['전체 지도', '.core', '#mapAll', 'cover'], ['담기', '#menu [data-do=add]', '#composer', 'cover']];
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
    // AI 창의 첫 화면과 5.1 담기 창의 [채널 통째로]는 처음 열 때 받는다: 다 그려져 단추 수가 그대로일 때부터 센다.
    const late = kind === 'ask' ? box + ' .hub' : box === '#composer' && tag.startsWith('v51') ? '#chanGo' : '';
    if (late) { await p.locator(late).waitFor({ state: 'attached' }); for (let was = -1, now = 0; was !== now;) { was = now; await p.waitForTimeout(250); now = await p.evaluate((b) => K.list(document.querySelector(b)).length, box); } }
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
      // 휴대폰의 5.1 트리 화면에는 위 머리줄과 아래 메뉴가 없다: 지도는 트리에서, 나머지는 대문에서 본다
      for (const path of width === 390 && base === 'v51' ? ['/tree?t=', '/?lang='] : ['/tree?t=']) {
      const tree = path !== '/?lang=', bare = tree && width === 390 && base === 'v51';
      await dev.go('/' + base + (tree ? path + encodeURIComponent(who === '회원' ? key : shareId) + '&lang=' : path) + lang);
      await dev.p.waitForFunction(([v, tree, bare]) => typeof TreePage === 'object' && (!tree || !!TreePage.tree) && document.documentElement.classList.contains('up') && (bare || !!K.find('#brandToggle')) && (v === 'v5' || !tree || !!K.find('.core')), [base, tree, bare], { timeout: 20000 });
      const rows = []; for (const r of WINDOWS) if ((tree || r[1] !== '.core') && !(who === '손님' && base === 'v51' && r[0] === '묻기') && await dev.p.evaluate((s) => !!K.find(s), r[1])) rows.push(r);
      rows.forEach((r) => seen.add(who + ' ' + base + ' ' + r[0]));
      await walkWindows(dev.p, rows, [base, who, width, lang].join(' '), width);
      }
    }
    assert.deepEqual(dev.errors, [], who + ' ' + width + ': 화면 오류 0');
    await dev.ctx.close();
  }
  // 표가 비어 지나가지 않게: 판 고르기는 5 에만 있다(5.1 은 확정 디자인에서 빠졌다). 회원은 5.1 에서 언어가 내 메뉴 안에 있고, 손님은 종이 없다.
  assert.deepEqual([...seen].sort(), ['회원 v51 종', '회원 v51 묻기', '회원 v51 친구', '회원 v51 전체 지도', '회원 v51 담기', '손님 v51 언어', '손님 v51 친구', '손님 v51 전체 지도', '손님 v51 담기', '회원 v5 종', '회원 v5 언어', '회원 v5 친구', '회원 v5 판', '회원 v5 담기', '손님 v5 언어', '손님 v5 친구', '손님 v5 판', '손님 v5 담기'].sort());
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
  for (const [by, box, n] of [['#homeTop #bell', '#bellPop', 6], ['#brandToggle', '#brandChoices', 8]]) {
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
  await p.locator('#aiGo').focus(); await press('Enter'); await p.waitForFunction(() => K.now().id === 'askInput'); await p.keyboard.type('소개글 써 줘'); await ime('Escape'); await ime('Enter');
  assert.deepEqual(await p.evaluate(() => [K.open('#askBox'), document.querySelector('#askInput').value]), [true, '소개글 써 줘'], '조합 중에는 닫히지도 보내지지도 않는다');
  await press('Enter'); await p.waitForFunction(() => __said.some((x) => x.includes('끝')), null, { timeout: 8000 }); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => __said.filter((x) => x.includes('하나')).length), 1, '답은 한 번만 읽힌다 — ' + JSON.stringify(await p.evaluate(() => __said)));
  await press('Escape'); assert.equal(await now(), '#aiGo');
  // 전체 지도 위에 넓은 묻기를 열면 지도와 묻기만 오가고, 지도 뒤 화면으로 새지 않는다.
  await p.evaluate(() => { history.pushState({ inside: true, map: true }, '', location.href); Detail.show(true); }); await p.locator('#aiGo').click(); await p.waitForFunction(() => K.now().id === 'askInput');
  // 전에는 화면을 다시 살피는 때(0.4초 뒤)에 지도 위의 묻기가 저절로 닫혀, 그보다 빨리 지나갈 때만 통과했다. 살핀 뒤에도 열려 있어야 한다.
  await p.waitForTimeout(900); assert.deepEqual(await p.evaluate(() => [K.open('#askBox'), K.now().id]), [true, 'askInput'], '지도 위에서도 묻기가 저절로 닫히지 않는다');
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
  await at('#pkMore'); await press('Enter'); await p.waitForFunction(() => K.open('#momentMenu')); await p.locator('#momentMenu').getByRole('button', { name: '덕질친구에게 묻기', exact: true }).focus(); await press('Enter'); await p.waitForFunction(() => K.now().closest('#askBox')); await press('Escape');      // 휴대폰의 트리 화면에는 위 머리줄이 없다
  await at('.core'); await press('Enter'); await p.waitForFunction(() => K.open('#mapAll'));
  await p.evaluate(() => { globalThis.__went = []; addEventListener('focusin', (e) => __went.push(K.name(e.composedPath()[0])), true); });
  await press('Escape'); await p.waitForFunction(() => !K.open('#mapAll'));
  await p.evaluate(async () => { for (let i = 0; i < 15; i++) { const c = K.find('.core'); if (c) { const box = c.parentNode, next = c.nextSibling; c.remove(); await new Promise((r) => setTimeout(r, 40)); if (box.isConnected) box.insertBefore(c.cloneNode(true), next); } await new Promise((r) => setTimeout(r, 60)); } TreePage.repaint(); });
  await lands('.core', '거듭 다시 그려진 뒤 새 하트로');
  assert.deepEqual((await p.evaluate(() => __went)).filter((x) => !x.includes('core')), [], '그사이 다른 곳을 거치지 않는다');
  // 사용자가 다른 곳으로 옮겼으면 다시 그려져도 가져오지 않는다.
  await at('#pkMore'); await p.evaluate(() => TreePage.repaint()); await p.waitForTimeout(300); assert.equal(await now(), '#pkMore', '옮긴 초점은 그대로');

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
    await go(base + '/tree?t=' + encodeURIComponent(key), () => !!TreePage.tree && (!!K.find('#treeOpen') || !!K.find('#pkMore'))); if (base === '/v51') { await p.waitForFunction((b) => document.querySelector(b).open, box); await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); }      // 5.1 은 들어오면 저절로 한 번 알린다
    const refuse = () => p.evaluate(() => { void account.like('share' + 'Q'.repeat(20), 'm-1', true).catch(() => 0); }), shown = () => p.waitForFunction((b) => document.querySelector(b)?.open && document.querySelector(b).contains(K.now()), box, { timeout: 8000 }).catch(async () => assert.fail(base + ' 안내가 뜬다 — ' + await p.evaluate(() => [K.name(K.now()), [...document.querySelectorAll('dialog[open]')].map((d) => d.id + d.innerText.slice(0, 40)), document.querySelector('#toast')?.textContent, document.querySelector('#treeOpen')?.textContent].join(' | ')) + JSON.stringify(server.calls.slice(-5))));
    const inside = async () => { const n = await p.evaluate((b) => { const all = K.list(document.querySelector(b)); globalThis.__left = new Set(all); __left.delete(K.now()); return all.length; }, box); for (let i = 0; i <= n + 2; i++) { await press('Tab'); await p.evaluate(() => __left.delete(K.now())); } assert.deepEqual(await p.evaluate(() => [...__left].map(K.name)), [], base + ': 안내의 모든 단추에 닿는다'); };
    // 누른 단추로
    // 5.1 의 휴대폰은 공개 범위가 트리 메뉴 ⋯ 안에 있다: 닫으면 메뉴를 연 단추로 돌아온다
    const by = base === '/v51' ? '#pkMore' : '#treeOpen';
    await at(by); await press('Enter');
    if (base === '/v51') {
      await p.waitForFunction(() => K.open('#momentMenu')); await p.locator('#momentMenu').getByRole('button', { name: '나만 보기', exact: true }).focus(); await press('Enter');
      await p.waitForFunction(() => document.activeElement?.dataset.range === 'private');
      await press('Tab'); await press('Tab');
      assert.equal(await p.evaluate(() => document.activeElement?.dataset.range), 'public');
      await press('Enter'); await p.waitForFunction(() => document.activeElement?.matches('.tbAsk .yes')); await press('Enter');      // 처음 공개할 때 한 번 묻는다
    }
    await shown(); await inside(); await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); await lands(by, base + ': 안내를 닫으면 누른 단추로');
    // 담기 위에(5.1 은 위 머리줄과 아래 메뉴가 있는 대문에서)
    if (base === '/v51') { await go('/v51/', () => !!K.find('#bell') && !!K.find('#menu [data-do=add]')); await p.waitForFunction((b) => document.querySelector(b)?.open, box); await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); }
    await at('#menu [data-do=add]'); await press('Enter'); await p.waitForFunction(() => K.open('#composer'), null, { timeout: 5000 }).catch(async () => assert.fail(base + ' 담기 ' + await now())); if (base === '/v51') await p.waitForTimeout(900); await at(base === '/v5' ? '#close' : '#bringAdd'); await refuse(); await shown();
    await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); assert.equal(await p.evaluate(() => K.open('#composer')), true, base + ': 담기는 그대로'); await lands(base === '/v5' ? '#close' : '#bringAdd', base + ': 담기 안의 그 자리로');
    await press('Escape'); await p.waitForFunction(() => !K.open('#composer')); await lands('#menu [data-do=add]', base + ': 담기를 닫으면 [담기] 로');
    // 종 위에
    await at('#bell'); await press('Enter'); await p.waitForFunction(() => K.open('#bellPop') && document.querySelector('#bellPop').contains(K.now())); await refuse(); await shown();
    await press('Escape'); await p.waitForFunction((b) => !document.querySelector(b).open, box); await p.waitForFunction(() => K.open('#bellPop') && document.querySelector('#bellPop').contains(K.now()), null, { timeout: 4000 }); await press('Escape'); await lands('#bell', base + ': 종으로');
  }
  assert.deepEqual(dev.errors.filter((x) => !/40[34]|500|Failed to load/.test(x)), [], '화면 오류 0'); await dev.ctx.close();
});

// #3135: 댓글 삭제 되돌리기 — 트리와 릴 모두 4.1 과 같은 10초 띠와 [되돌리기] 를 보이고, 실패하면 사실대로 알린다.
test('#3135 댓글 삭제 되돌리기: 트리·릴에서 [되돌리기], 되돌리기 실패·삭제 실패 안내, 서버 반영', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const SHARE_B = 'share' + 'B'.repeat(20), stamp = '2026-12-20T00:00:00.000Z';
  let failRule = null;
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' },
    moments: [{ id: 'treeb-m1', videoId: VIDEO, shareId: SHARE_B, treeTitle: 'tree b', title: 'note b', note: 'note b', startSeconds: 4, endSeconds: 12, owner: { handle: 'tester_b' } }],
    fail: (path, method) => failRule && failRule(path, method) ? 500 : 0
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-b', doc: { version: 1, prefs: {}, trees: [{ id: 'treeb', subject: 'x', title: 'tree b', createdAt: stamp, updatedAt: stamp, coverMomentId: 'treeb-m1', moments: [{ id: 'treeb-m1', url: 'https://www.youtube.com/watch?v=' + VIDEO, title: 'note b', note: 'note b', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: stamp, parentId: null }] }] }, expectedRevision: 0, clientKey: 'undo-treeb', requestHash: 'undo-h-treeb' })).status, 'saved');
  await server.publish({ subjectId: 'subject-b', treeId: 'treeb', shareId: SHARE_B });
  const dev = await device(browser, server.origin, { width: 1280 }), { p } = dev;
  const comments = async () => (await (await fetch(server.origin + '/api/community/shares/' + SHARE_B + '/moments/treeb-m1/comments')).json()).comments || [];
  const bar = p.locator('.community-comment-undo');

  // 1) 트리: 삭제하면 띠와 [되돌리기], 되돌리면 댓글이 다시 보이고 서버에도 남는다.
  await dev.go('/v51/tree?t=' + SHARE_B);
  await p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree && TreePage.tree.moments.some((m) => m.momentKey === 'treeb-m1'), null, { timeout: 20000 });
  await p.evaluate(() => TreePage.play('treeb-m1'));
  await tapTalk(p);
  await p.locator('#sayText').fill('트리 되돌릴 댓글');
  await p.locator('#say button.yes').click();
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('트리 되돌릴 댓글'), null, { timeout: 10000 });
  const treeRow = p.locator('#sidePanel .talks li', { hasText: '트리 되돌릴 댓글' });
  await treeRow.locator('button.plain').click();
  await p.waitForFunction(() => !document.getElementById('sidePanel').textContent.includes('트리 되돌릴 댓글') && !!document.querySelector('#sidePanel .community-comment-undo'), null, { timeout: 10000 });
  assert.equal(await bar.locator('span').textContent(), '댓글을 삭제했어요.');
  assert.equal(await bar.locator('button').textContent(), '되돌리기');
  assert.equal((await comments()).some((c) => c.body === '트리 되돌릴 댓글'), false, '삭제는 서버에 반영');
  assert.equal((await p.evaluate(auditHitOwners, { within: '#sidePanel .community-comment-undo' })).small.length, 0, '되돌리기 단추 44px');
  await bar.locator('button').click();
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('트리 되돌릴 댓글') && !document.querySelector('.community-comment-undo'), null, { timeout: 10000 });
  assert.equal((await comments()).some((c) => c.body === '트리 되돌릴 댓글'), true, '되돌리면 서버에도 다시 남는다');

  // 2) 트리: 되돌리기 실패는 사실대로 알리고, 다시 누르면 된다.
  await treeRow.locator('button.plain').click();
  await p.waitForFunction(() => !!document.querySelector('#sidePanel .community-comment-undo'), null, { timeout: 10000 });
  failRule = (path, method) => method === 'POST' && /\/api\/community\/comments\/[^/]+\/restore$/.test(path);
  await bar.locator('button').click();
  await p.waitForFunction(() => document.querySelector('.community-comment-undo span')?.textContent === '되돌리지 못했어요. 다시 시도해 주세요.' && !document.querySelector('.community-comment-undo button').disabled, null, { timeout: 10000 });
  assert.equal((await comments()).some((c) => c.body === '트리 되돌릴 댓글'), false, '실패하면 서버에도 삭제 상태');
  failRule = null;
  await bar.locator('button').click();
  await p.waitForFunction(() => document.getElementById('sidePanel')?.textContent.includes('트리 되돌릴 댓글'), null, { timeout: 10000 });

  // 3) 릴: 삭제 실패 안내, 삭제 되돌리기 성공.
  await p.setViewportSize({ width: 390, height: 844 });
  await noShelf(p); await dev.go('/v51/moments');
  await p.waitForFunction(() => !document.getElementById('moments').hidden && document.querySelectorAll('#mmGrid .mCard').length > 0, null, { timeout: 15000 });
  await p.locator('#mmGrid .mCard').first().click();
  await p.waitForFunction(() => !document.getElementById('reel').hidden && Reel.now && Reel.now.m && Reel.now.m.note === 'note b', null, { timeout: 15000 });
  await p.evaluate(() => Reel.film.pause());
  await p.locator('#rl_talk').click();
  await p.locator('#rlSay').fill('릴 되돌릴 댓글');
  await p.locator('#rlPanel form button.yes').click();
  await p.waitForFunction(() => document.getElementById('rlPanel')?.textContent.includes('릴 되돌릴 댓글'), null, { timeout: 10000 });
  const reelRow = p.locator('#rlPanel .talks li', { hasText: '릴 되돌릴 댓글' });
  failRule = (path, method) => method === 'DELETE' && /\/api\/community\/comments\/[^/]+$/.test(path);
  await p.evaluate(() => { document.getElementById('toast').textContent = ''; });
  await reelRow.locator('button.plain').click();
  await p.waitForFunction(() => document.getElementById('toast').textContent.includes('다시 시도해 주세요'), null, { timeout: 10000 });
  assert.equal(await p.locator('#rlPanel').textContent().then((x) => x.includes('릴 되돌릴 댓글')), true, '삭제 실패하면 댓글이 남는다');
  assert.equal(await p.locator('#rlPanel .community-comment-undo').count(), 0, '삭제 실패에는 되돌리기 띠가 없다');
  failRule = null;
  await reelRow.locator('button.plain').click();
  await p.waitForFunction(() => !document.getElementById('rlPanel').textContent.includes('릴 되돌릴 댓글') && !!document.querySelector('#rlPanel .community-comment-undo'), null, { timeout: 10000 });
  assert.equal((await comments()).some((c) => c.body.endsWith('릴 되돌릴 댓글')), false, '릴 삭제도 서버에 반영');
  await p.locator('#rlPanel .community-comment-undo button').click();
  await p.waitForFunction(() => document.getElementById('rlPanel')?.textContent.includes('릴 되돌릴 댓글'), null, { timeout: 10000 });
  const restored = (await comments()).find((c) => c.body === '릴 되돌릴 댓글');
  assert.ok(restored && typeof restored.sec === 'number' && restored.sec >= 0, '릴 되돌리면 서버에도 남는다 — 글은 본문만, 초는 따로 ' + JSON.stringify(restored));
  failRule = (path, method) => method === 'POST' && /\/api\/community\/comments\/[^/]+\/restore$/.test(path);
  await p.locator('#rlPanel .talks li', { hasText: '릴 되돌릴 댓글' }).locator('button.plain').click();
  await p.waitForFunction(() => !!document.querySelector('#rlPanel .community-comment-undo'), null, { timeout: 10000 });
  await p.locator('#rlPanel .community-comment-undo button').click();
  await p.waitForFunction(() => document.querySelector('#rlPanel .community-comment-undo span')?.textContent === '되돌리지 못했어요. 다시 시도해 주세요.', null, { timeout: 10000 });
  assert.equal(await p.locator('#rlPanel .community-comment-undo button').isEnabled(), true, '릴 되돌리기 실패 뒤 다시 누를 수 있다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
});

// #3135: 마지막 순간 옮기기 전 확인(되돌릴 수 없는 트리 소실) · 옮기기 되돌리기에서 순서 복원 실패를 알린다(5·5.1).
test('#3135 마지막 순간 옮기기 확인과 되돌리기 순서 실패 안내(5.1·5)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  let undoMode = false, undoPatches = 0;
  const server = await startV5Server({
    root: SITE,
    fail: (path, method) => {
      if (path === '/api/workspace' && method === 'PATCH' && undoMode) { undoPatches += 1; if (undoPatches === 2) return 500; }
      return 0;
    }
  });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const makePair = (dev, label, count) => dev.p.evaluate(async ({ label, count }) => {
    const one = (p, n) => ({ momentKey: p + '-moment-000' + n, id: 'dQw4w9WgXcQ', start: n * 10, hit: n * 10 + 1, end: n * 10 + 5, whole: false, out: false, note: p + ' 순간 ' + n, memo: '', shape: '하트', vertical: false, videoTitle: '영상' });
    const src = await account.save({ name: label + ' 출발', skin: 'mind', moments: Array.from({ length: count }, (_, i) => one('sv', i + 1)) });
    const dst = await account.save({ name: label + ' 도착', skin: 'mind', moments: [one('dv', 1)] });
    return { src: src.key, dst: dst.key, keys: Array.from({ length: count }, (_, i) => 'sv-moment-000' + (i + 1)) };
  }, { label, count });
  const workspace = async () => (await server.workspace('subject-a')).doc;
  for (const base of ['/v51', '/v5']) {
    const dev = await device(browser, server.origin, { width: 1280 }), { p } = dev;
    // 1) 마지막 순간: 옮기기 전에 묻는다. 취소하면 아무것도 바뀌지 않고, 확인하면 옮긴다.
    const last = await makePair(dev, base === '/v51' ? '51 마지막' : '5 마지막', 1);
    await dev.go(base + '/tree?t=' + last.src);
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 1', null, { timeout: 20000 });
    const moveTo = async (targetName) => {
      await press51(p, '#seeMenu');
      await p.locator('#momentMenu button', { hasText: '다른 트리로 옮기기' }).click();
      await p.waitForFunction((name) => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === name), targetName, { timeout: 20000 });
      await p.locator('#momentMenu button', { hasText: targetName }).click();
    };
    await moveTo(last.dst ? (base === '/v51' ? '51 마지막 도착' : '5 마지막 도착') : '');
    await p.waitForFunction(() => document.getElementById('ask')?.open, null, { timeout: 8000 });
    assert.match(await p.locator('#askText').textContent(), /마지막 순간.*사라져요/, base + ': 마지막 순간 소실을 묻는다');
    assert.equal((await workspace()).trees.some((x) => x.id === last.src), true, base + ': 취소 전에는 출발 트리가 남아 있다');
    await p.locator('#askNo').click();
    await p.waitForFunction(() => !document.getElementById('ask').open);
    await p.waitForTimeout(250);
    assert.equal((await workspace()).trees.some((x) => x.id === last.src), true, base + ': 취소하면 출발 트리가 그대로다');
    assert.equal(await p.evaluate(() => TreePage.tree.key), last.src, base + ': 취소하면 화면도 그대로');
    await moveTo(base === '/v51' ? '51 마지막 도착' : '5 마지막 도착');
    await p.waitForFunction(() => document.getElementById('ask')?.open, null, { timeout: 8000 });
    await p.locator('#askYes').click();
    await p.waitForFunction((id) => new URLSearchParams(location.search).get('t') === id, last.dst, { timeout: 15000 });
    const afterLast = (await workspace()).trees;
    assert.equal(afterLast.some((x) => x.id === last.src), false, base + ': 확인하면 마지막 순간 트리가 사라진다');
    assert.equal(afterLast.find((x) => x.id === last.dst).moments.length, 2, base + ': 확인하면 도착 트리에 옮겨진다');

    // 2) 되돌리기에서 순서를 되돌리지 못하면 조용히 넘기지 않고 알린다.
    const undo = await makePair(dev, base === '/v51' ? '51 되돌림' : '5 되돌림', 3);
    await dev.go(base + '/tree?t=' + undo.src);
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('seeAt').textContent === '1 / 3', null, { timeout: 20000 });
    await press51(p, '#seeNext');
    await p.waitForFunction(() => document.getElementById('seeAt').textContent === '2 / 3', null, { timeout: 10000 });
    await moveTo(base === '/v51' ? '51 되돌림 도착' : '5 되돌림 도착');
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 2, null, { timeout: 15000 });
    await p.waitForFunction(() => document.getElementById('toast').textContent.includes('옮겼어요'), null, { timeout: 8000 });
    undoMode = true; undoPatches = 0;
    await p.locator('#toast button').click();
    await p.waitForFunction(() => document.getElementById('toast').textContent.includes('원래 순서로 되돌리지 못했어요'), null, { timeout: 15000 });
    undoMode = false;
    const localOrder = await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey));
    const serverOrder = (await workspace()).trees.find((x) => x.id === undo.src).moments.map((m) => m.id);
    assert.deepEqual(localOrder, [undo.keys[0], undo.keys[2], undo.keys[1]], base + ': 순서 복원 실패를 화면 순서에도 사실대로 반영');
    assert.deepEqual(serverOrder, localOrder, base + ': 서버 순서와 화면 순서가 같다');
    assert.deepEqual(dev.errors, [], base + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

// 첫 초점부터 실제 Tab으로 찾는다. 화면에 없는 단추를 직접 누르거나 초점을 심지 않는다.
async function tabTo51(p, selector) {
  for (let i = 0; i < 100; i += 1) {
    if (await p.evaluate((s) => document.activeElement.matches(s), selector)) return;
    await p.keyboard.press('Tab');
  }
  assert.fail('Tab으로 갈 수 없음: ' + selector);
}

const keyOptions51 = { skip: REQUIRE ? false : skip, timeout: 90000 };
test('#44 자판: 순간 번호·더 보기·모양 목록에서 초점과 펼침 상태를 지킨다', keyOptions51, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const issues = [];
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const key = await save51(dev, 'love', 5, '자판 ' + width);
    await open51(dev, key);
    const press = (k) => p.keyboard.press(k);
    const phone = width === 390, SHAPE = '#pkBar [data-k=shape]';      // 휴대폰(디자인 11판): 번호 목록 대신 순서 줄, 더 보기는 머리줄의 ⋯, 모양은 아래 줄
    for (const [by, id] of phone ? [['pkMore', 'momentMenu'], [SHAPE, 'shapeMenu']] : [['seeAt', 'atMenu'], ['seeMenu', 'momentMenu'], ['seeShape', 'shapeMenu']]) {
      const at = by.startsWith('#') ? by : '#' + by, opener = p.locator(at);
      const box = p.locator('#' + id);
      const check = (ok, why) => { if (!ok) issues.push(`${width} ${by}: ${why}`); };
      const inside = () => box.evaluate((el) => el.contains(document.activeElement));
      await tabTo51(p, at);
      await press('Enter');
      await box.waitFor({ state: 'visible' });
      check(await inside(), '열자마자 목록 안');
      check(await opener.getAttribute('aria-expanded') === 'true', '펼침');
      check(await opener.getAttribute('aria-controls') === id, '목록 연결');
      if (id !== 'momentMenu') check(await box.locator(':focus[aria-pressed=true]').count() === 1, '현재 위치');
      await tabTo51(p, '#' + id + ' button');
      await press('Home');
      await press('ArrowDown');
      check(await box.locator('button').nth(1).evaluate((el) => el === document.activeElement), '화살표로 둘째 단추');
      await press('Escape');
      await box.waitFor({ state: 'hidden' });
      check(await opener.evaluate((el) => el === document.activeElement && el.matches(':focus-visible')), 'Esc 뒤 초점');
      check(await opener.getAttribute('aria-expanded') === 'false', '접힘');
      await tabTo51(p, at);
      await press('Space');
      await box.waitFor({ state: 'visible' });
      await press('Tab');
      check(await inside(), 'Tab 뒤에도 목록 안');
      await press('Escape');
      await box.waitFor({ state: 'hidden' });
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(issues, []);
});

test('#44 자판: 공유와 로그인 창은 지금 보이는 제목을 읽고 닫으면 연 단추로 돌아온다', keyOptions51, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const unnamed = [];
  for (const width of [1366, 390]) {
    const guest = await page(browser, server.origin, { width });
    await guest.go('/v51/play');
    await guest.p.locator('#homeLogin').waitFor({ state: 'visible' });
    const member = await device(browser, server.origin, { width });
    await open51(member, await save51(member, 'love', 3, '함께 보는 ' + width));
    for (const [dev, by, id] of [[guest, 'homeLogin', 'join'], [member, 'treeSend', 'share']]) {
      const { p } = dev;
      await tabTo51(p, '#' + by);
      await p.keyboard.press('Enter');
      const box = p.locator('#' + id + '[open]');
      await box.waitFor({ state: 'visible' });
      const title = (await box.locator('#' + id + 'Name').textContent()).trim();
      assert.ok(title);
      if (await p.getByRole('dialog', { name: title, exact: true }).count() !== 1) unnamed.push([width, id]);
      assert.ok(await box.evaluate((el) => el.contains(document.activeElement)));
      await p.keyboard.press('Tab');
      assert.ok(await box.evaluate((el) => el.contains(document.activeElement)));
      await p.keyboard.press('Escape');
      await box.waitFor({ state: 'hidden' });
      assert.equal(await p.evaluate(() => document.activeElement.id), by);
      assert.deepEqual(dev.errors, []);
      await dev.ctx.close();
    }
  }
  assert.deepEqual(unnamed, []);
});

test('#44 자판: 전체 보기 안에서 이동해도 Esc 뒤 전체 보기 단추로 돌아온다', keyOptions51, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const returned = [];
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev; const key = await save51(dev, 'love', 5, '전체 보기 ' + width); await open51(dev, key);
    if (width === 390) await draftTree51(p, { skin: 'love', moments: await p.evaluate(() => TreePage.tree.moments.map((m) => ({ ...m }))) });      // 휴대폰의 [전체 보기]는 심기 전 트리에 있다
    await tabTo51(p, '#seeBig');
    await p.keyboard.press('Enter');
    const stage = p.locator('#treePage.bigStage');
    await stage.waitFor({ state: 'visible' });
    await p.keyboard.press('Tab');
    assert.ok(await stage.evaluate((el) => el.contains(document.activeElement) && document.activeElement.id !== 'seeBig'));
    await p.keyboard.press('Escape');
    await stage.waitFor({ state: 'detached' });
    returned.push(await p.locator('#seeBig').evaluate((el) => el.matches(':focus-visible')));
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(returned, [true, true]);
});

test('#44 자판: 옮길 트리를 기다릴 때와 불러오지 못했을 때 상태를 읽는다', keyOptions51, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const reports = [];
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    await open51(dev, await save51(dev, 'love', 3, '옮기기 ' + width));
    const by = width === 390 ? 'pkMore' : 'seeMenu'; await tabTo51(p, '#' + by);
    await p.keyboard.press('Enter');
    await p.keyboard.press('Home');
    const menu = p.locator('#momentMenu');
    const move = menu.getByRole('button', { name: '다른 트리로 옮기기' });
    await move.waitFor({ state: 'visible' });
    const count = await menu.locator('button').count();
    for (let i = 0; i < count && !await move.evaluate((b) => b.matches(':focus')); i += 1) {
      await p.keyboard.press('ArrowDown');
    }
    assert.ok(await move.evaluate((b) => b.matches(':focus')));
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await p.route('**/api/workspace*', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      await held;
      await route.fulfill({ status: 503, json: { error: 'failed' } });
    });
    const note = menu.locator('.menuNote');
    const check = async () => {
      const text = await note.textContent();
      assert.ok(text);
      const read = p.locator('#said[role=status]').filter({ hasText: text });
      reports.push(await read.waitFor({ state: 'attached', timeout: 2000 }).then(() => true, () => false));
    };
    try {
      await p.keyboard.press('Enter');
      await menu.locator('.back').waitFor({ state: 'visible' });
      await check();
    } finally {
      release();
    }
    await menu.locator('.retry').waitFor({ state: 'visible' });
    await check();
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => document.activeElement.id), by);
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(reports, [true, true, true, true]);
});

test('#3281 느린 기기에서 트리를 읽는 동안 누른 단추는 잃지 않고 준비되면 그대로 한다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await saveTree(dev, { name: '느린 내 트리' }), share = 'share' + 'T'.repeat(20);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share });
  await dev.go('/v51/');
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  const cdp = await dev.ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  let hold = 0;
  await p.route('**/api/trees/**', async (r) => { if (hold > 0 && r.request().method() === 'GET') { hold--; await new Promise((res) => setTimeout(res, 800)); } await r.continue(); });
  const home = () => p.waitForFunction(() => location.pathname === '/v51/' && typeof Store === 'object' && !document.getElementById('myhome').hidden, null, { timeout: 15000 });

  // 1) 홈에서 내 트리로 들어가 읽는 동안 [더 담기]
  hold = 1; await p.evaluate((key) => { LT.go('/tree?t=' + encodeURIComponent(key)); }, key);
  await p.waitForFunction(() => !document.getElementById('treePage').hidden && typeof TreePage === 'object' && TreePage.tree === null);
  await p.locator('#seeAdd').click();
  await p.waitForFunction((key) => Composer.on && !document.getElementById('composer').hidden && TreePage.tree?.key === key, key, { timeout: 10000 });
  const first = await p.evaluate(() => ({ plant: Planting.on, composer: Composer.on, mine: TreePage.tree.mine, name: document.getElementById('existingName')?.textContent || '' }));
  assert.deepEqual([first.plant, first.composer, first.mine], [false, true, true], '읽는 동안 누른 [더 담기]가 내 트리 더 담기 창을 연다');
  assert.match(first.name, /느린 내 트리/);
  await p.evaluate(() => { Composer.shut(); LT.swap('/'); }); await home();

  // 2) 공개 사본(남의 트리)에서 내 트리로 넘어가는 동안 누른 [더 담기]는 새 내 트리에서 연다
  hold = 1; await p.evaluate((share) => { LT.go('/tree?t=' + encodeURIComponent(share)); }, share);
  await p.waitForFunction((share) => typeof TreePage === 'object' && TreePage.tree?.key === share, share, { timeout: 15000 });
  hold = 1; await p.evaluate((key) => { LT.go('/tree?t=' + encodeURIComponent(key)); }, key);
  await p.locator('#seeAdd').click();
  await p.waitForFunction((key) => Composer.on && !document.getElementById('composer').hidden && TreePage.tree?.key === key, key, { timeout: 10000 });
  assert.equal(await p.evaluate(() => Planting.on), false, '내 트리를 남의 트리로 잘못 알고 내 공간에 심기로 가지 않는다');
  await p.evaluate(() => { Composer.shut(); LT.swap('/'); }); await home();

  // 3) 같은 때 다른 단추(재생 · 공유 · 댓글 · 메모)도 준비되면 그대로 한다
  hold = 1; await p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });
  await p.waitForFunction(() => !document.getElementById('treePage').hidden && typeof TreePage === 'object' && TreePage.tree === null);
  await tapPlay(p); await p.locator('#treeSend').click();
  await p.evaluate(() => { document.getElementById('seeTalk').click(); const s = document.getElementById('sayText'); s.value = '기다리다 쓴 댓글'; document.getElementById('say').requestSubmit(); });
  await p.waitForFunction((key) => TreePage.tree?.key === key && document.getElementById('share').open && !document.getElementById('sidePanel').hidden, key, { timeout: 10000 });
  await p.waitForFunction(() => document.getElementById('sayText').value === '', null, { timeout: 10000 });
  const acts = await p.evaluate(() => ({ playing: TreePage.playing, share: document.getElementById('share').open, side: !document.getElementById('sidePanel').hidden, say: document.getElementById('sayText').value }));
  assert.deepEqual([acts.playing, acts.share, acts.side, acts.say], [true, true, true, ''], '읽는 동안 누른 재생 · 공유 · 댓글이 모두 이어진다');
  await p.evaluate(() => { document.getElementById('share').close(); localStorage.removeItem('lt72.strip'); });
  hold = 1; await p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });
  await p.waitForFunction(() => !document.getElementById('treePage').hidden && typeof TreePage === 'object' && TreePage.tree === null);
  await p.evaluate(() => document.querySelector('#say [data-strip=memo]').click());
  await p.waitForFunction((key) => TreePage.tree?.key === key, key, { timeout: 10000 });
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.strip')), 'memo', '읽는 동안 누른 메모도 이어진다');
  assert.deepEqual(dev.errors, []);
});
