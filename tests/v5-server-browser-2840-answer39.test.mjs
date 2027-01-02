// #3376 디자인 담당 답 다섯: 플레이브 "WAY 4 LUV" 초 · 자리 셋(새 폴더 · 최근 본 비우기 · 최근 삭제) ·
// 넓은 화면 소리 단추 · [공감] 이름 · 영상 바꾸기 도움말. 1366 과 390 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, VIDEO, device, page, launchV5BrowserWithYouTubeFake, startV5Server, Down } from './helpers/v5-server-2840.mjs';
import { open51, tapPlay, press51 } from './helpers/v5-server-2840-tree.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const until = (p, fn, arg, ms = 15000) => p.waitForFunction(fn, arg, { timeout: ms });
const begin = async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const oneMoment = (key, V = VIDEO) => ({ momentKey: key, id: V, start: 10, hit: 14, end: 22, whole: false, out: false, note: '무대', memo: '', shape: '하트', vertical: false, videoTitle: '영상' });
const publishOne = async (server, owner, name, key, shareId) => {
  const k = await owner.p.evaluate(async ({ name, m }) => (await account.save({ name, skin: 'mind', moments: [m] })).key, { name, m: oneMoment(key) });
  await server.publish({ subjectId: 'subject-a', treeId: k, shareId });
  return k;
};
const spaceReady = async (dev) => {
  await dev.go('/v51/space');
  await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick && !document.getElementById('space').hidden, null, { timeout: 20000 });
  await dev.p.locator('#spMe').waitFor();
};

test('#3376 answer39 플레이브 ‘WAY 4 LUV’ 초: 네 곳의 편 장면이 11판 값과 같다 (1366·390)', SKIP(60000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }); await dev.go('/v51/');
    const rows = await dev.p.evaluate(async () => (await import('/v51/limone/packs-fan.mjs')).ROWS);
    const pick = (pack) => { const r = rows[pack]?.find((x) => x.id === 'FxB6_qaqHlY'); assert.ok(r, width + ' ' + pack + ' 에 WAY 4 LUV 가 있다'); return r; };
    const first = pick('first-g39'), quiz = pick('v-g39'), past = pick('past-g39'), yeo = pick('yeo-g39');
    assert.deepEqual([first.start, first.hit, first.end, first.note], [52, 64, 80, 'WAY 4 LUV'], width + ' 처음: 52 / 64 / 80');
    assert.deepEqual([quiz.start, quiz.hit, quiz.end, quiz.pause], [60, 64, 74, 67.5], width + ' 영상 퀴즈: 60 / 64 / 74 · 멈춤 67.5');
    assert.deepEqual([past.start, past.hit, past.end, past.note], [60, 64, 70, '2024 · WAY 4 LUV'], width + ' 추억 역주행(2024): 60 / 64 / 70');
    assert.deepEqual([yeo.start, yeo.hit, yeo.end, yeo.note], [60, 64, 68, '이름을 찾아봤다'], width + ' 빠져든 하루: 60 / 64 / 68');
    assert.deepEqual(dev.errors, [], width + ' 오류 0');
    await dev.ctx.close();
  }
});

test('#3376 answer39 자리 셋: 나의 공간 트리 목록 [⋯] 새 폴더 · 최근 본 [⋯] 묻고 비우기 (1366·390)', SKIP(180000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), p = dev.p;
    await dev.go('/v51/');
    const key = await p.evaluate(async (m) => (await account.save({ name: '폴더 시험', skin: 'mind', moments: [m] })).key, oneMoment('ans39-folder'));
    await open51(dev, key); await until(p, () => Recent.list().length === 1);
    await spaceReady(dev);
    const treeMore = p.locator('#spTreeMore'); await treeMore.waitFor({ state: 'visible' });
    await treeMore.click(); await p.locator('#spTreeMenu').waitFor({ state: 'visible' });
    assert.equal(await p.locator('#spFolder').innerText(), '새 폴더', width + ' 트리 목록 옆 [⋯] 안에 새 폴더');
    assert.equal(await p.locator('#spFolder').isVisible(), true);
    await p.locator('#spFolder').click();
    const ask = p.locator('dialog.spAsk[open]'); await ask.waitFor();
    assert.equal(await ask.locator('h2').innerText(), '새 폴더'); assert.equal(await ask.locator('input').getAttribute('placeholder'), '폴더 이름');
    await ask.locator('input').fill('무대 모음'); await ask.locator('input').press('Enter');
    await p.locator('.spFolders').waitFor({ state: 'visible' });
    assert.match(await p.locator('.spFolders').innerText(), /무대 모음/, width + ' 만든 폴더가 목록에 있다');
    assert.equal(await p.locator('.spFolders button[aria-pressed=true]').innerText(), '무대 모음');
    assert.equal(await p.locator('.spActs').isVisible(), true);
    const saved = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('lt72.folders.')).flatMap(([, v]) => JSON.parse(v)).filter((f) => f.name === '무대 모음'));
    assert.equal(saved.length, 1, width + ' 폴더가 회원 자리에 남는다');

    // 최근 본 [⋯] → 묻고 나서만 비운다. 그만두면 그대로, 되돌리기로 돌아온다.
    await p.locator('#spaceBar .swap').first().getByRole('button', { name: '최근 본', exact: true }).click();
    await p.locator('#spRecentMore').waitFor({ state: 'visible' }); await p.locator('#plots .vCard').first().waitFor();
    await p.locator('#spRecentMore').click(); await p.locator('#spRecentMenu').waitFor({ state: 'visible' });
    assert.equal(await p.locator('#spForget').innerText(), '최근 본 기록 삭제', width + ' 최근 본 화면 [⋯] 안에 비우기');
    await p.locator('#spForget').click(); await p.locator('#ask[open]').waitFor();
    assert.equal(await p.locator('#askTitle').innerText(), '최근 본 기록 삭제'); assert.equal(await p.locator('#askText').innerText(), '최근 본 기록을 모두 지울까요?');
    assert.equal(await p.evaluate(() => Recent.list().length), 1, width + ' 묻는 동안에는 지우지 않는다');
    await p.locator('#askNo').click(); await p.locator('#ask[open]').waitFor({ state: 'hidden' });
    assert.equal(await p.evaluate(() => Recent.list().length), 1, width + ' 그만두면 그대로 남는다');
    await p.locator('#spRecentMore').click(); await p.locator('#spForget').click(); await p.locator('#askYes').click();
    await until(p, () => Recent.list().length === 0); assert.match(await p.locator('#toast').innerText(), /최근 본 기록을 삭제했어요/);
    assert.equal(await p.locator('#spRecentMore').isVisible(), false, width + ' 비운 뒤에는 [⋯]도 없다');
    await p.locator('#toast button').click(); await until(p, () => Recent.list().length === 1);
    assert.equal(await p.locator('#spRecentMore').isVisible(), true, width + ' 되돌리면 다시 [⋯]가 있다');
    await p.locator('#spRecentMore').click(); await p.locator('#spForget').click(); await p.locator('#askYes').click(); await until(p, () => Recent.list().length === 0);
    assert.deepEqual(dev.errors, [], width + ' 오류 0');
    await dev.ctx.close();
  }
});

test('#3376 answer39 최근 삭제: 나의 공간 [⋯]에서 열리고, 내 메뉴에도 그대로 남아 있다 (1366·390)', SKIP(120000), async (t) => {
  Down.show = true; t.after(() => { Down.show = false; });
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), p = dev.p;
    await spaceReady(dev);
    await p.locator('#spMore').click(); await p.locator('#spMenu').waitFor({ state: 'visible' });
    const careGo = p.locator('#careGo'); assert.equal(await careGo.innerText(), '최근 삭제'); assert.equal(await careGo.isVisible(), true);
    await careGo.click(); await p.locator('#care[open]').waitFor();
    assert.match(await p.locator('#care').innerText(), /최근 삭제/, width + ' 나의 공간 [⋯]에서 최근 삭제가 열린다');
    await p.keyboard.press('Escape'); await p.locator('#care[open]').waitFor({ state: 'detached' });
    // 내 메뉴 설정의 [안전]에도 그대로 있다(빼지 않는다)
    await p.evaluate(() => Mine.open('set9')); await p.locator('#mine[open] .mnMore').first().waitFor();
    const mineRow = p.locator('#mine .mnLi', { hasText: '최근 삭제' }); await mineRow.waitFor({ state: 'attached' });
    assert.equal(await mineRow.count(), 1, width + ' 내 메뉴에도 최근 삭제가 남아 있다');
    assert.deepEqual(dev.errors, [], width + ' 오류 0');
    await dev.ctx.close();
  }
});

test('#3376 answer39 넓은 화면 소리 단추: 소리 없이 시작할 때만 보이고, 켜지면 사라지며, 끄면 다시 보인다 (1366·390)', SKIP(150000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const shareId = 'share' + String(width).repeat(7).slice(0, 20), owner = await device(browser, server.origin, { width: 1366 });
    await owner.go('/v51/'); await publishOne(server, owner, '소리 시험 ' + width, 'ans39-sound', shareId); await owner.ctx.close();
    const dev = await device(browser, server.origin, { width, as: 'subject-b' }), p = dev.p;
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await dev.go('/v51/');
    await dev.go('/v51/tree?t=' + encodeURIComponent(shareId));
    await until(p, (id) => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.key === id, shareId, 20000);
    await p.waitForTimeout(3200); assert.equal(await p.evaluate(() => TreePage.playing), false, width + ' 남의 트리는 누르기를 기다린다');
    await press51(p, '#seeStill'); await until(p, () => TreePage.playing && TreePage.quiet === false, null, 10000);
    if (width === 1366) {
      const sound = p.locator('#seeSound'); assert.equal(await sound.isVisible(), false, width + ' 소리와 함께 시작하면 단추는 없다');
      await p.locator('#tdMore').click(); await p.locator('#tdMenu [role=menuitem]', { hasText: '소리 끄기' }).click(); await until(p, () => TreePage.quiet === true); await sound.waitFor({ state: 'visible' });
      assert.equal((await sound.innerText()).trim(), '소리 켜기', width + ' 소리를 끄면 [소리 켜기]가 보인다');
      await press51(p, '#seeSound'); await until(p, () => TreePage.quiet === false);
      assert.equal(await sound.isVisible(), false, width + ' 소리가 켜지면 소리 단추가 사라진다');
      await p.locator('#tdMore').click(); const off = p.locator('#tdMenu [role=menuitem]', { hasText: '소리 끄기' }); await off.waitFor(); await off.click();
      await until(p, () => TreePage.quiet === true);
      assert.equal(await sound.isVisible(), true, width + ' 메뉴에서 끄면 다시 켤 수 있는 소리 단추가 보인다');
      assert.equal((await sound.innerText()).trim(), '소리 켜기'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.voice')), '0');
      await press51(p, '#seeSound'); await until(p, () => TreePage.quiet === false);
      assert.equal(await sound.isVisible(), false, width + ' 다시 켜면 또 사라진다');
      await p.locator('#tdMore').click(); await p.locator('#tdMenu [role=menuitem]', { hasText: '소리 끄기' }).click(); await until(p, () => TreePage.quiet === true);
      assert.equal(await sound.isVisible(), true, width + ' 꺼 둔 채로도 다시 켤 길이 남는다');
    } else {
      const bar = p.locator('#pkBar [data-k=sound]'); await bar.waitFor({ state: 'visible' }); await bar.click();
      const pop = p.locator('#pkPop'); await pop.waitFor(); const btn = pop.locator('button[data-k=sound]');
      if (await btn.getAttribute('aria-label') === '소리 끄기') { await btn.click(); await until(p, () => TreePage.quiet === true); }
      assert.equal(await btn.getAttribute('aria-label'), '소리 켜기', width + ' 휴대폰 소리 단추');
      await btn.click(); await until(p, () => TreePage.quiet === false);
      assert.equal(await btn.getAttribute('aria-label'), '소리 끄기', width + ' 소리를 켜면 끄기로 바뀐다');
      await btn.click(); await until(p, () => TreePage.quiet === true);
      assert.equal(await btn.getAttribute('aria-label'), '소리 켜기', width + ' 다시 끄면 켤 수 있다');
    }
    assert.deepEqual(dev.errors, [], width + ' 오류 0');
    await dev.ctx.close();
  }
});

test('#3376 answer39 [공감]: 하트 단추 · 수 · 알림 · 목록 이름을 공감으로 맞추고, 다른 뜻의 마음은 그대로 둔다 (1366·390)', SKIP(180000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const shareId = 'share' + ('like' + width).padEnd(20, 'L'), owner = await device(browser, server.origin, { width: 1366 });
    await owner.go('/v51/'); await publishOne(server, owner, '공감 시험 ' + width, 'ans39-like', shareId); await owner.ctx.close();
    const dev = await device(browser, server.origin, { width, as: 'subject-b' }), p = dev.p;
    await dev.go('/v51/'); await dev.go('/v51/tree?t=' + encodeURIComponent(shareId));
    await until(p, (id) => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.key === id, shareId, 20000);
    if (width === 1366) {
      await until(p, () => { const b = document.getElementById('seeLike'); return !!b && b.getClientRects().length > 0 && /공감/.test(b.textContent); }, null, 15000);
      const like = p.locator('#seeLike'), words = async () => (await like.innerText()).replace(/\s+/g, ' ').trim();
      assert.equal(await words(), '공감', width + ' 단추 이름은 공감');
      await like.click();
      await until(p, () => { const b = document.getElementById('seeLike'); return !b.hasAttribute('aria-busy') && b.getAttribute('aria-pressed') === 'true' && /공감\s*1/.test(b.textContent); }, null, 15000);
      assert.equal(await words(), '공감 1', width + ' 누른 수는 공감 1');
    } else {
      const bar = p.locator('#pkBar [data-k=like]'); await bar.waitFor({ state: 'visible' });
      assert.equal(await bar.getAttribute('aria-label'), '공감', width + ' 단추 이름은 공감');
      assert.equal((await bar.innerText()).replace(/\s+/g, ' ').trim(), '공감', width + ' 아직 누르지 않은 단추는 공감');
      await bar.click();
      await until(p, () => { const b = document.getElementById('seeLike'), k = document.querySelector('#pkBar [data-k=like]'); return b && !b.hasAttribute('aria-busy') && b.getAttribute('aria-pressed') === 'true' && k?.getAttribute('aria-pressed') === 'true'; }, null, 15000);
      assert.equal(await bar.getAttribute('aria-label'), '공감', width + ' 누른 뒤에도 이름은 공감');
      assert.equal((await bar.innerText()).replace(/\s+/g, ' ').trim(), '1', width + ' 누른 수는 1');
      assert.equal(await bar.getAttribute('aria-pressed'), 'true', width + ' 누름 표시');
    }
    const t4 = await p.evaluate(() => ({
      heart2: T('heart2'), heartPct: T('heartPct', { n: 50 }), heartMeter: T('heartMeter'),
      loveThisTree: T('loveThisTree'), byHearts: T('byHearts'), cardHeartsN: T('cardHeartsN', { n: 3 }),
      newsLike: T('newsLike', { who: '친구', x: '순간' }), newsLikeMany: T('newsLikeMany', { n: 2, x: '순간' }),
      likeNotAllowed: T('likeNotAllowed'), likeFailed: T('likeFailed'), mnLiked: T('mnLiked'),
      rkNoneHearts: T('rkNoneHearts'), rkNoneAgain: T('rkNoneAgain'), hm_whyHot: T('hm_whyHot')
    }));
    assert.deepEqual([t4.heart2, t4.heartPct, t4.heartMeter], ['공감', '마음 50%', '마음'], width + ' heart2 는 공감, 막대의 마음은 나눔');
    assert.deepEqual([t4.loveThisTree, t4.byHearts, t4.cardHeartsN, t4.mnLiked, t4.hm_whyHot], ['이 트리에 공감', '공감 많은 순', '공감 3', '공감 누른 순간', '지금까지 공감을 많이 받은 순간'], width + ' 목록과 알림 이름');
    assert.match(t4.newsLike, /공감을 남겼어요/); assert.match(t4.newsLikeMany, /공감을 남겼어요/);
    assert.equal(t4.likeNotAllowed, '지금은 이 순간에 공감을 누를 수 없어요'); assert.match(t4.likeFailed, /^공감을 남기지 못했어요/);
    assert.match(t4.rkNoneHearts, /공감을 누르면/); assert.match(t4.rkNoneAgain, /공감을 받은/);
    await p.evaluate(() => Mine.open()); await p.locator('#mine[open]').waitFor();
    const tile = p.locator('#mine [data-to=liked]'); await tile.waitFor(); assert.match(await tile.innerText(), /공감 누른 순간/, width + ' 내 메뉴 목록 이름');
    await p.locator('#mine .mnX').click();
    // 놀이의 막대는 하트를 누르는 단추가 아니라 다른 뜻이므로 마음
    await p.evaluate(() => { Arcade.shut(); Arcade.open('woni'); });
    const slider = p.locator('#panel .slide input[type=range]'); await slider.waitFor({ timeout: 10000 });
    assert.equal(await slider.getAttribute('aria-label'), '마음', width + ' 놀이 막대 이름은 마음');
    await slider.evaluate((e) => { e.value = '40'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.equal(await p.locator('#panel output').innerText(), '마음 40%', width + ' 막대 숫자도 마음 40% 그대로');
    await p.evaluate(() => Arcade.shut());
    assert.deepEqual(dev.errors, [], width + ' 오류 0');
    await dev.ctx.close();
  }
  // 다른 말에서도 새 글은 빈 글도 열쇠 이름도 아닌 한국어 대신 글로 나온다
  const g = await page(browser, server.origin, { width: 390, lang: 'es' }); await g.go('/v51/');
  await g.p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  const fallback = await g.p.evaluate(() => ({ meter: T('heartMeter'), hint: T('swapHint'), heart: T('heart2'), pct: T('heartPct', { n: 50 }) }));
  assert.deepEqual(fallback, { meter: '마음', hint: '속마음과 자리는 그대로 남아요', heart: 'Amor', pct: 'Amor 50%' });
  assert.deepEqual(g.errors, [], '다른 말 화면 오류 0'); await g.ctx.close();
});

test('#3376 answer39 영상 바꾸기 도움말: “속마음과 자리는 그대로 남아요”가 옅은 도움말로 재생기 위가 아닌 자리에 있다 (1366·390)', SKIP(180000), async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), p = dev.p;
    await dev.go('/v51/');
    const key = await p.evaluate(async (m) => (await account.save({ name: '바꾸기 도움말', skin: 'mind', moments: [m] })).key, oneMoment('ans39-swap'));
    await open51(dev, key);
    await p.locator(width === 1366 ? '#tdMore' : '#pkMore').click();
    const swap = p.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }); await swap.waitFor(); await swap.click();
    const hint = p.locator('#swapHint'); await hint.waitFor({ state: 'visible' });
    assert.equal((await hint.innerText()).trim(), '속마음과 자리는 그대로 남아요', width + ' 영상 바꾸기 창 도움말');
    const look = await hint.evaluate((el) => {
      const cs = getComputedStyle(el), b = el.getBoundingClientRect(), screen = document.getElementById('screen').getBoundingClientRect(), url = document.getElementById('urlBox')?.getBoundingClientRect();
      const ref = document.createElement('span'); ref.style.color = 'var(--soft)'; el.parentNode.append(ref); const soft = getComputedStyle(ref).color; ref.remove();
      const over = (a, c) => a.width > 0 && c.width > 0 && a.height > 0 && c.height > 0 && a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top;
      return {
        text: el.textContent, color: cs.color, soft, position: cs.position, display: cs.display, align: cs.textAlign,
        size: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), inside: document.getElementById('inputs').contains(el),
        inScreen: document.getElementById('screen').contains(el), overlapScreen: over(b, screen), afterUrl: !url || b.top >= url.bottom - 0.5,
        within: b.left >= 0 && b.right <= innerWidth + 0.5 && b.top >= 0 && b.bottom <= innerHeight + 0.5
      };
    });
    assert.equal(look.text, '속마음과 자리는 그대로 남아요'); assert.equal(look.color, look.soft, width + ' 옅은 도움말 색(--soft)');
    assert.equal(look.position, 'static'); assert.equal(look.inside, true); assert.equal(look.inScreen, false);
    assert.equal(look.afterUrl, true);
    assert.equal(look.display, 'block'); assert.equal(look.align, 'center'); assert.ok(look.size >= 14 && look.size <= 15, width + ' 글자 크기 ' + look.size);
    assert.ok(Math.abs(look.lh - 1.5) < 0.05, width + ' 줄 간격 ' + look.lh); assert.equal(look.within, true, width + ' 화면 안');
    // 영상을 불러 재생기가 뜬 뒤에도 도움말은 재생기 위에 겹치지 않는다
    await p.locator('#address').fill('https://youtu.be/newSwap0001?t=5'); await until(p, () => !document.getElementById('whole').disabled, null, 15000);
    const over = await p.evaluate(() => {
      const el = document.getElementById('swapHint'), hb = el.getBoundingClientRect(), sb = document.getElementById('screen').getBoundingClientRect();
      const hit = (a, c) => a.width > 0 && c.width > 0 && a.height > 0 && c.height > 0 && a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top;
      const frames = [...document.querySelectorAll('#composer iframe')].map((f) => f.getBoundingClientRect());
      return { visible: !!el.getClientRects().length, screen: hit(hb, sb), frames: frames.some((f) => hit(hb, f)), inside: document.getElementById('inputs').contains(el) };
    });
    assert.deepEqual(over, { visible: true, screen: false, frames: false, inside: true }, width + ' 재생기가 떠도 도움말은 재생기 위에 올리지 않는다');
    await p.evaluate(() => Composer.shut()); await p.locator('#composer').waitFor({ state: 'hidden' });
    await p.evaluate(() => Composer.open()); await p.locator('#composer').waitFor({ state: 'visible' });
    assert.equal(await p.locator('#swapHint').isVisible(), false, width + ' 일반 담기 창에는 도움말이 없다');
    assert.equal(await p.locator('#swapHint').evaluate((e) => e.hidden), true);
    await p.evaluate(() => Composer.shut());
    assert.deepEqual(dev.errors, [], width + ' 오류 0');
    await dev.ctx.close();
  }
});
