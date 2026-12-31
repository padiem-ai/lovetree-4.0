// #3376 11판 [설정] → [재생]의 움직임과 하트 효과 · 사진이 움직이게, 그리고 사용법 안내에서 뺀 세 설정.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, saveTree } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { setAt, turnTo, until } from './helpers/v51-mine.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const up = (p) => until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
const member = async (browser, origin, { width = 1366, reducedMotion = 'no-preference' } = {}) => {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width < 761 ? 844 : 900 }, reducedMotion, deviceScaleFactor: 1, isMobile: width < 761, hasTouch: width < 761 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); if (!localStorage.getItem('lt72.taste51')) localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch {} });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
  await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a');
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
};
const photo = (id) => '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#c86"/><text x="20" y="100" font-size="30">' + id.slice(-6) + '</text></svg>';
const fakeThumbs = async (ctx) => ctx.route(/^https?:\/\/([a-z0-9-]+\.)*ytimg\.com(\/|$)/i, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: photo(/vi\/([\w-]{11})\//.exec(r.request().url())?.[1] || 'x') }));

test('#3376 설정 [재생]: 움직임과 하트 효과 · 사진이 움직이게는 11판 자리와 처음 값을 지키고, 켜고 끈 뒤 새로 고쳐도 남는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await member(browser, server.origin, { width }), { p } = dev; await dev.go('/v51/'); await up(p);
    await setAt(p, 'play');
    const labels = () => p.locator('#mine .mnSw span').allTextContents();
    assert.deepEqual(await labels(), ['이어 보기', '만지는 소리', '움직임과 하트 효과', '영상 소리', '사진이 움직이게'], width + ': 스위치 이름과 차례');
    const row = (text) => p.locator('#mine .mnSw', { hasText: text });
    const state = () => p.evaluate(() => ({
      motion: document.querySelector('.mnSw[data-motion]')?.getAttribute('aria-pressed'),
      live: document.querySelector('.mnSw[data-live]')?.getAttribute('aria-pressed'),
      calm: Motion.calm, on: Live.on, css: document.documentElement.style.getPropertyValue('--calm'),
      asks: matchMedia('(prefers-reduced-motion: reduce)').matches, noPref: matchMedia('(prefers-reduced-motion: no-preference)').matches,
      saved: [localStorage.getItem('lt72.calm'), localStorage.getItem('lt72.live')]
    }));
    assert.deepEqual(await state(), { motion: 'true', live: 'true', calm: false, on: true, css: '0', asks: false, noPref: true, saved: [null, null] }, width + ': 처음 값');

    await (await turnTo(p, '.mnSw[data-motion]')).click();
    assert.deepEqual(await state(), { motion: 'false', live: 'true', calm: true, on: false, css: '1', asks: true, noPref: false, saved: ['1', null] }, width + ': 움직임을 줄이면 사진 움직임도 멈춘다');
    await (await turnTo(p, '.mnSw[data-motion]')).click();
    assert.deepEqual(await state(), { motion: 'true', live: 'true', calm: false, on: true, css: '0', asks: false, noPref: true, saved: ['0', null] }, width + ': 다시 켠다');
    await (await turnTo(p, '.mnSw[data-live]')).click();
    assert.deepEqual(await state(), { motion: 'true', live: 'false', calm: false, on: false, css: '0', asks: false, noPref: true, saved: ['0', '0'] }, width + ': 사진만 멈춘다');

    await dev.go('/v51/'); await up(p); await setAt(p, 'play');
    assert.deepEqual(await state(), { motion: 'true', live: 'false', calm: false, on: false, css: '0', asks: false, noPref: true, saved: ['0', '0'] }, width + ': 새로 고쳐도 남는다');
    await (await turnTo(p, '.mnSw[data-live]')).click();
    assert.equal(await p.evaluate(() => Live.on), true, width + ': 사진 다시 켠다');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0'); await dev.ctx.close();
  }
});

test('#3376 기기 설정과 별개로 러브트리 설정이 움직임을 정한다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await member(browser, server.origin, { width, reducedMotion: 'reduce' }), { p } = dev;
    await p.evaluate(() => { localStorage.setItem('lt72.calm', '0'); localStorage.setItem('lt72.live', '1'); });
    await dev.go('/v51/'); await up(p); await setAt(p, 'play');
    const state = () => p.evaluate(() => [Motion.calm, Live.on, document.documentElement.style.getPropertyValue('--calm'), matchMedia('(prefers-reduced-motion: reduce)').matches, document.querySelector('.mnSw[data-motion]').getAttribute('aria-pressed')]);
    assert.deepEqual(await state(), [false, true, '0', false, 'true'], width + ': OS가 줄여도 앱은 처음에 움직인다');
    const motion = await turnTo(p, '.mnSw[data-motion]'); await motion.click();
    assert.deepEqual(await state(), [true, false, '1', true, 'false'], width + ': 앱 스위치로 줄인다');
    const q = await dev.ctx.newPage(); await q.goto(server.origin + '/v51/'); await up(q); await setAt(q, 'play');
    await (await turnTo(q, '.mnSw[data-motion]')).click();
    await until(p, () => !Motion.calm && document.querySelector('.mnSw[data-motion]').getAttribute('aria-pressed') === 'true');
    await (await turnTo(p, '.mnSw[data-motion]')).click();
    await until(q, () => Motion.calm && document.querySelector('.mnSw[data-motion]').getAttribute('aria-pressed') === 'false');
    await q.close();

    await dev.ctx.close();
  }
});

test('#3376 사진이 움직이게: 트리 사진의 살짝 움직임과 장면 바뀜이 실제로 켜지고 꺼진다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const dev = await member(browser, server.origin, { width: 1366 }), { p } = dev;
  await fakeThumbs(dev.ctx);
  await dev.go('/v51/'); await up(p);
  const key = await saveTree(dev);
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treePage').hidden);
  const photoState = () => {
    const h = document.getElementById('treeShape');
    return [h, h.lime?.el].filter(Boolean).flatMap(r => [...r.querySelectorAll('img')])
      .filter(im => /\/vi(?:_webp)?\/[\w-]{11}\//.test(im.currentSrc || im.src) && im.getBoundingClientRect().width >= 34)
      .map(im => ({ src: im.src, moving: im.getAnimations().some(a => a.playState === 'running'), frames: im.getAnimations().map(a => a.effect.getKeyframes().map(k => k.objectViewBox || k.transform)) }));
  };
  const photos = () => p.evaluate(photoState);
  // 화면이 다시 그려질 수 있으므로 같은 샘플에서 실제 움직임과 두 프레임을 검사한다.
  const movingPhotos = async () => {
    const handle = await p.waitForFunction(new Function('const photos = (' + photoState.toString() + ')(); return photos.some(x => x.moving && x.frames.some(f => f.length > 1 && f[0] !== f[1])) ? photos : false'), null, { timeout: 15000 });
    return handle.jsonValue();
  };
  const live = await movingPhotos();
  assert.ok(live.length && live.some(x => x.moving && x.frames.some(f => f.length > 1 && f[0] !== f[1])), '켜면 사진이 실제로 움직인다');
  await p.waitForFunction(() => [...[document.getElementById('treeShape'), document.getElementById('treeShape').lime?.el].filter(Boolean).flatMap(r => [...r.querySelectorAll('img')])].some(im => /hq[1-3]\.jpg/.test(im.src) || /mq[1-3]\.jpg/.test(im.src)), null, { timeout: 12000 });

  await setAt(p, 'play');
  await (await turnTo(p, '.mnSw[data-live]')).click();
  await p.locator('#mine .mnX').click();
  await p.waitForTimeout(650);
  const stopped = await photos();
  assert.ok(stopped.length && stopped.every(x => !x.moving && !/[hm]q[1-3]\.jpg/.test(x.src)), '끄면 움직임이 멈추고 첫 그림으로 돌아온다');

  await setAt(p, 'play');
  await (await turnTo(p, '.mnSw[data-live]')).click();
  await p.locator('#mine .mnX').click();
  assert.ok((await movingPhotos()).some(x => x.moving && x.frames.some(f => f.length > 1 && f[0] !== f[1])), '같은 화면에서 다시 켜면 실제 움직임이 돌아온다');

  await setAt(p, 'play');
  await (await turnTo(p, '.mnSw[data-motion]')).click();
  await p.locator('#mine .mnX').click();
  await p.waitForTimeout(650);
  assert.ok((await photos()).every(x => !x.moving), '움직임과 하트 효과를 줄이면 사진 움직임도 멈춘다');
  assert.deepEqual(dev.errors, []); await dev.ctx.close();
});

test('#3376 사용법 안내: 5.1에 없는 세 설정을 가리키지 않고, 새로 만든 두 설정은 그대로 안내한다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const dev = await member(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); await up(p);
  const steps = await p.evaluate(async () => (await import('/v51/learn/lessons.js')).LESSONS.mine.steps().map(x => x.say));
  assert.ok(steps.some(s => /움직임과 하트 효과/.test(s)), '움직임과 하트 효과 안내가 있다');
  assert.ok(steps.some(s => /사진이 살짝 움직이게/.test(s)), '사진이 움직이게 안내가 있다');
  assert.ok(!steps.some(s => /출석|포인트|AI에게 내 속마음도/.test(s)), '없는 세 설정 안내를 뺐다');
  const aiAt = steps.findIndex(s => /AI와 친구예요/.test(s)), backAt = steps.findIndex((s, i) => i > aiAt && s === '앞으로');
  assert.ok(aiAt >= 0 && backAt === aiAt + 3, 'AI와 친구 갈래의 앞뒤 말이 자연스럽게 이어진다');
  assert.deepEqual(dev.errors, []); await dev.ctx.close();
});
