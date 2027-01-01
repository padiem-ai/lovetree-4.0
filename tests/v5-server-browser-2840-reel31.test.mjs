// #3376 디자인 11판: 순간 오른쪽 단추 자리와 휴대폰 속마음 작성 칸.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reelWorld, openReel, MINE } from './helpers/v51-reel11.mjs';
import { skip } from './helpers/v5-server-2840-browser.mjs';
import { REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { opts, start, phone, pocketSave, pocketOpen, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';

test('11판 컴퓨터 가로 순간: 오른쪽 아홉 단추의 위치와 화면 안 원본 보기', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const { chromium } = await import('playwright');
  const { a } = await reelWorld(t, chromium), p = a.p, result = [];
  for (const [width, height, designY] of [[1366, 900, 181.4], [1440, 900, 166], [1920, 1080, 161.7], [1024, 768, 198.5]]) {
    await p.setViewportSize({ width, height });
    await openReel(a, '/v51/reel?memo=1', MINE[1].momentKey);
    await p.locator('#rlAsk').waitFor(); await p.locator('#rlFull').waitFor();
    const r = await p.evaluate(() => {
      const b = (q) => document.querySelector(q).getBoundingClientRect().toJSON();
      return { like: b('#rl_like'), out: b('#rlOut'), stage: b('#rlSlot'), head: b('#homeTop'),
        acts: [...document.querySelectorAll('#rl_like,#rl_talk,#rl_add,#rl_tree,#rl_share,#rl_sound,#rlFull,#rlAsk,#rlOut')].filter(e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility === 'visible').map(e => e.getBoundingClientRect().toJSON()) };
    });
    const d = width === 1024 ? Math.min(designY, height - 8 - (r.out.bottom - r.like.y)) : designY;
    result.push({ width, height, actual: r.like.y, expected: d, bottom: r.out.bottom, count: r.acts.length, noOverlap: r.acts.every(x => x.left >= r.stage.right - 1), header: r.like.y >= r.head.bottom - 1 });
  }
  assert.ok(result.every(r => Math.abs(r.actual - r.expected) <= 2 && r.bottom <= r.height + 1 && r.count === 9 && r.noOverlap && r.header), JSON.stringify(result));
  assert.deepEqual(a.errors, []);
});

test('11판 휴대폰 속마음: 105px 쓰는 칸과 한 줄의 다 썼어요, 떼기는 계속 접근 가능하다', opts(90000), async (t) => {
  const { server, browser } = await start(t), result = [];
  for (const [width, height] of [[390, 844], [390, 640], [360, 640]]) {
    const dev = await phone(browser, server, [width, height]), p = dev.p;
    const key = await pocketSave(p, POCKET_MOMENTS(2, { k: 'reel31-' + width + '-' + height }));
    await pocketOpen(dev, key);
    await p.locator('#pkBar [data-k=memo]').click();
    await p.locator('#pkNote textarea').waitFor(); await p.waitForFunction(() => document.querySelector('#pkNote textarea')?.value === '여기서 처음 빠졌다' && document.querySelector('#pkNote .pkTear')?.getClientRects().length);
    const r = await p.evaluate(() => {
      const b = q => document.querySelector(q).getBoundingClientRect().toJSON();
      return { pad: b('#pkNote textarea'), foot: b('#pkNote footer'), done: b('#pkNote .pkDone'), stamp: b('#pkNote .tmGo'), tear: b('#pkNote .pkTear'), panel: b('#sidePanel') };
    });
    const tear = p.locator('#pkNote .pkTear');
    await tear.scrollIntoViewIfNeeded();
    const reachable = await tear.evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)); });
    result.push({ width, height, pad: r.pad.height, foot: r.foot.height, done: r.done, stamp: r.stamp, panel: r.panel.height, reachable });
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
  assert.ok(result.every(r => Math.abs(r.pad - 105) <= 1 && Math.abs(r.foot - 53) <= 1 && Math.abs(r.done.y - r.stamp.y) <= 1 && r.done.right <= r.width + 1 && r.done.bottom <= r.height + 1 && r.reachable && r.panel >= 60), JSON.stringify(result));
});
test('추천 순간의 공유는 공개 주소를 그대로 창에서 보내고 복사가 막혀도 주소를 다시 고를 수 있다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const [width, height, theme] of [[1366, 900, 'light'], [390, 844, 'light'], [1366, 900, 'dark'], [390, 844, 'dark']]) {
    const dev = await device(browser, server.origin, { width }), p = dev.p, writes = [];
    await p.setViewportSize({ width, height });
    await p.evaluate(theme => localStorage.setItem('lt72.theme', theme), theme);
    await dev.go('/v51/moments');
    await p.locator('#mmGrid .mCard[data-k^="s"]').first().click({ timeout: 20000 });
    await p.waitForFunction(() => location.pathname === '/v51/reel' && Reel.now?.t.shelf && Reel.film.iframe && document.getElementById('rlDone').hidden, null, { timeout: 20000 });
    const info = await p.evaluate(() => { const {m,t} = Reel.now; const f=Reel.film.iframe,r=f.getBoundingClientRect(); window.__shelfFilm=f; return { name:t.name, moment:m.momentKey, url:location.origin+'/v51/tree?g='+t.key+'&m='+m.momentKey, w:r.width, h:r.height }; });
    assert.ok(info.w >= 199.5 && info.h >= 199.5, JSON.stringify(info));
    p.on('request', r => { const u=new URL(r.url()); if(r.method()!=='GET' && /shares|visibility/.test(u.pathname))writes.push(u.pathname); });
    await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText: async () => { throw new Error('blocked'); } } }); });
    await p.locator('#rl_share').click();
    await p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 10000 });
    assert.equal(await p.locator('#shareName').textContent(), info.name);
    assert.equal(await p.evaluate(() => Share.url), info.url);
    assert.equal(await p.evaluate(() => Reel.film.playing()), false);
    assert.equal(await p.evaluate(() => Reel.film.iframe.checkVisibility({visibilityProperty:true})), false, '공유창이 공식 재생기 위에 놓이지 않는다');
    assert.equal(await p.locator('#sharePic').getAttribute('src').then(Boolean), true, '공개 영상 미리 보기');
    for (const sel of ['#shareSave','#shareMemo','#shareForms','#shareTake']) assert.equal(await p.locator(sel).isVisible(), false, sel);
    for (const k of ['link','kakao','x','telegram']) assert.equal(await p.locator('#shareActs [data-share="'+k+'"]').isVisible(), true, k);
    await p.locator('#shareActs [data-share=link]').click();
    await p.locator('#shareLinkUrl').waitFor({state:'visible'});
    assert.equal(await p.locator('#shareLinkUrl').inputValue(), info.url);
    await p.locator('#share [data-shut]').click();
    await p.waitForFunction(() => !document.getElementById('share').open && Reel.film.iframe === window.__shelfFilm && Reel.film.iframe.checkVisibility({visibilityProperty:true}));
    assert.equal(await p.evaluate(() => Reel.now.m.momentKey), info.moment);
    assert.deepEqual(writes, []); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});