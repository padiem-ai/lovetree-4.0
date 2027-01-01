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
  assert.deepEqual(await items(p), ['언제 · 누구', '순간 고치기', '다른 트리로 옮기기', '지우기', '보는 순서 · 놓은 순서대로', '원본 보기', '목록에 담기', '반복:false:', '섞기:false:', '이름 바꾸기', '모두에게 공개', '이야기책', '내 순간으로 놀기', '트리 고치기 · 삭제', '덕질친구에게 묻기', '러브트리 4.1'], '주인의 [더보기]');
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
    assert.deepEqual(await items(who.p), ['보는 순서 · 놓은 순서대로', '순서 바꾸기', '원본 보기', '반복:false:', '섞기:false:', 'tester_a', '이 순간 신고하기', '이 트리 신고하기', '덕질친구에게 묻기', '러브트리 4.1'], '주인용 항목이 없다. 휴대폰의 트리 화면에는 내 메뉴가 없어 회원도 여기서 4.1 로 간다');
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
