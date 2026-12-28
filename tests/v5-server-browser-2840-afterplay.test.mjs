// #3379 담은 뒤 트리에서도 바로 재생: 담기 창에서 나던 소리 상태 · [바로 재생] 스위치 · 움직임 줄이기/데이터 아끼기 · 소리 재생 막힘 · 유튜브와 틱톡.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, Down } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const THUMB = 'https://p16-sign.tiktokcdn-us.com/';
const until = (p, fn, arg = null, timeout = 15000) => p.waitForFunction(fn, arg, { timeout });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function open(t, { width = 1366, reducedMotion = 'no-preference', saveData = false, composePlay = null, loggedIn = true } = {}) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion, deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  await ctx.addInitScript(({ saveData, composePlay }) => {
    try {
      localStorage.setItem('lt72.lang', 'ko');
      localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } }));
      if (saveData) Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
      if (composePlay !== null) localStorage.setItem('lt72.composePlay', composePlay);
    } catch {}
  }, { saveData, composePlay });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  if (loggedIn) {
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a', null, 20000);
    await p.goto(server.origin + '/v51/space', { waitUntil: 'load' });
  } else {
    await p.goto(server.origin + '/v51/', { waitUntil: 'load' });
  }
  await until(p, () => document.documentElement.classList.contains('up') && typeof Store === 'object' && typeof Composer === 'object');
  return { server, browser, ctx, p, errors };
}
async function seed(p, name = '담은 뒤 트리') {
  return p.evaluate(async ({ name, video }) => {
    const t = await account.save({ name, skin: 'mind', moments: [{ momentKey: 'afterSeed001', id: video, start: 0, hit: 1, end: 5, whole: false, out: false, note: '먼저 담은 순간', memo: '', shape: '', vertical: false, videoTitle: '먼저 영상' }] });
    await Store.load(); return t.key;
  }, { name, video: VIDEO });
}
// [바로 재생]을 끄는 단추는 화면에서 뺐고 코드만 남았다. 끈 상태는 단추를 놓고 창을 처음 열어 본다.
const withSwitch = (p) => p.evaluate(() => { if (document.getElementById('autoPlay51')) return; const b = document.createElement('button'); b.id = 'autoPlay51'; b.type = 'button'; b.setAttribute('role', 'switch'); b.textContent = '바로 재생'; document.getElementById('urlBox').after(b); });
async function composerFor(p, key) {
  if (await p.evaluate(() => localStorage.getItem('lt72.composePlay') === '0')) await withSwitch(p);
  await p.evaluate((key) => Composer.open({ tree: Store.trees.find((t) => t.key === key) }), key);
  await p.locator('#composer:not([hidden]) #address').waitFor();
}
const paste = async (p, url) => { await p.locator('#address').fill(url); await p.locator('#address').press('Enter'); };
async function saveMoment(p, key, how = 'tap') {
  if (how === 'tap') { await p.locator('#tap').click(); await p.locator('#cut').waitFor(); }
  else { await until(p, () => !document.getElementById('whole').disabled); await p.locator('#whole').click(); }
  await p.locator('#save').click();
  await until(p, () => document.getElementById('detail').hidden);
  await until(p, (key) => Store.trees.find((t) => t.key === key)?.moments.length === 2, key);
  return p.evaluate((key) => { const m = Store.trees.find((t) => t.key === key).moments.at(-1); return { momentKey: m.momentKey, start: m.start, hit: m.hit, end: m.end, whole: m.whole }; }, key);
}
async function doneToTree(p, key, momentKey) {
  await p.locator('#done').click();
  await until(p, (key) => location.pathname === '/v51/tree' && typeof TreePage === 'object' && TreePage.tree?.key === key && !!TreePage.now, key, 20000);
  await until(p, (m) => TreePage.now?.momentKey === m, momentKey);
}
const ytPlayers = (p) => p.evaluate(() => (window.__yt?.players || []).filter((x) => !x.destroyed).map((x) => ({ state: x.state, start: x.opts?.playerVars?.start, mute: x.opts?.playerVars?.mute, muted: x.__muted === true })));
const liveTik = (p) => p.evaluate(() => [...document.querySelectorAll('iframe')].filter((f) => /tiktok\.com\/player/.test(f.src) && f.getClientRects().length).length);

// 소리 켜기: 넓은 화면은 영상 아래의 [소리 켜기], 휴대폰(11판)은 아래 줄의 [소리]를 열어 켠다
async function soundOn(p, width, why) {
  if (width > 760) {
    const b = p.locator('#seeSound'); assert.equal(await b.isVisible(), true, why); assert.equal((await b.innerText()).trim(), '소리 켜기'); await b.click();
  } else {
    const b = p.locator('#pkBar button[data-k=sound]'); assert.equal(await b.isVisible(), true, why); await b.click();
    const on = p.locator('[data-k=sound] button[data-k=sound]'); assert.equal(await on.getAttribute('aria-label'), '소리 켜기'); await on.click();
  }
  await until(p, () => TreePage.quiet === false);
}

test('#3379 담은 뒤 트리: [바로 재생] 켜짐이면 방금 담은 순간이 그 구간부터 소리와 함께 바로 재생되고, 꺼짐이면 멈춘 채 열린다 (유튜브 · 390·1366)', SKIP(120000), async (t) => {
  for (const width of [390, 1366]) {
    await t.test(String(width) + ' 켜짐', async (t2) => {
      const { p, errors } = await open(t2, { width });
      const key = await seed(p);
      await composerFor(p, key);
      await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO + '&t=20');
      await until(p, () => decks[0].ready && decks[0].state === 1 && decks[0].time > 20.3);
      const m = await saveMoment(p, key, 'tap');
      await doneToTree(p, key, m.momentKey);
      await until(p, () => TreePage.playing && TreePage.time >= 20, null, 10000);
      const play = (await ytPlayers(p)).at(-1);
      assert.equal(play.state, 1, '트리에서 바로 재생한다');
      assert.equal(play.start, Math.floor(m.start), '그 구간의 시작 초부터 재생한다: ' + JSON.stringify({ play, m }));
      assert.equal(play.mute, 0, '담기 창이 소리 있던 상태면 트리도 소리를 켠 채 시작한다');
      assert.equal(await p.evaluate(() => TreePage.quiet), false, '소리 켜짐');
      assert.deepEqual(errors, []);
    });
    await t.test(String(width) + ' 꺼짐', async (t2) => {
      const { p, errors } = await open(t2, { width, composePlay: '0' });
      const key = await seed(p);
      await composerFor(p, key);
      await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO + '&t=20');
      await until(p, () => decks[0].ready && decks[0].duration > 0);
      const m = await saveMoment(p, key, 'whole');
      await doneToTree(p, key, m.momentKey);
      await pause(550);
      assert.equal(await p.evaluate(() => TreePage.playing), false, '꺼 두면 트리는 멈춘 채 열린다');
      assert.deepEqual(await ytPlayers(p).then((l) => l.filter((x) => x.state === 1)), [], '재생 중인 재생기가 없다');
      assert.deepEqual(errors, []);
    });
  }
});

test('#3379 담은 뒤 트리: 담기 창에서 소리를 꺼 두었던 상태면 트리도 소리 없이 재생하고 소리 켜는 단추가 보인다 (390·1366)', SKIP(90000), async (t) => {
  for (const width of [390, 1366]) {
    const { p, errors } = await open(t, { width });
    const key = await seed(p, '소리 상태 트리 ' + width);
    await composerFor(p, key);
    await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO + '&t=20');
    await until(p, () => decks[0].ready && decks[0].state === 1);
    await p.evaluate(() => { const pl = window.__yt.players.filter((x) => !x.destroyed).at(-1); pl.isMuted = () => true; });
    const m = await saveMoment(p, key, 'tap');
    await doneToTree(p, key, m.momentKey);
    await until(p, () => TreePage.playing && TreePage.quiet === true, null, 10000);
    const play = (await ytPlayers(p)).at(-1);
    assert.equal(play.mute, 1, '담기 창의 소리 꺼짐 상태를 이어 트리도 소리 없이 시작한다');
    await soundOn(p, width, '소리 켜는 단추가 보인다');
    if (width === 1366) assert.equal((await p.locator('#seeSound').innerText()).trim(), '소리 끄기', '넓은 화면에는 소리 끄기가 남는다');
    assert.deepEqual(errors, []);
    await p.context().close();
  }
});

test('#3379 담은 뒤 트리: 브라우저가 소리 있는 재생을 막으면 소리 없이 재생하고 소리 켜는 단추를 누를 수 있다 (390·1366)', SKIP(90000), async (t) => {
  for (const width of [390, 1366]) {
    const { p, errors } = await open(t, { width });
    const key = await seed(p, '막힘 트리 ' + width);
    await composerFor(p, key);
    await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO + '&t=20');
    await until(p, () => decks[0].ready && decks[0].state === 1);
    const m = await saveMoment(p, key, 'tap');
    // 소리 있는 첫 재생만 막고 소리 없는 재생은 들여보내는 브라우저
    await p.evaluate(() => {
      const P = window.YT.Player.prototype, play = P.playVideo, mute = P.mute, unmute = P.unMute;
      window.__ytBlocked = 0;
      P.mute = function () { this.__muted = true; return mute.apply(this, arguments); };
      P.unMute = function () { this.__muted = false; return unmute.apply(this, arguments); };
      P.isMuted = function () { return this.__muted === true; };
      P.playVideo = function () {
        if (this.__muted === true) return play.call(this);
        if (!this.__blockOnce) {
          this.__blockOnce = true; window.__ytBlocked += 1;
          const ev = this.opts?.events;
          if (typeof ev?.onAutoplayBlocked === 'function') return ev.onAutoplayBlocked({ target: this });
          return;
        }
        return play.call(this);
      };
    });
    await doneToTree(p, key, m.momentKey);
    await until(p, () => TreePage.playing === true && window.__ytBlocked === 1, null, 10000);
    await until(p, () => TreePage.quiet === true);
    assert.equal((await ytPlayers(p)).at(-1).muted, true, '막히면 소리 없이 다시 재생한다');
    await soundOn(p, width, '소리 켜는 단추를 누를 수 있다');
    assert.equal((await ytPlayers(p)).at(-1).muted, false, '소리 켜기를 누르면 소리가 켜진다');
    assert.deepEqual(errors, []);
    await p.context().close();
  }
});

test('#3379 담은 뒤 트리: 움직임 줄이기나 데이터 아끼기를 켠 기기에서는 저절로 재생하지 않는다', SKIP(90000), async (t) => {
  for (const [label, opt] of [['움직임 줄이기', { reducedMotion: 'reduce', width: 390 }], ['데이터 아끼기', { saveData: true, width: 1366 }]]) {
    const { p, errors } = await open(t, opt);
    const key = await seed(p, label + ' 트리');
    await composerFor(p, key);
    await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO + '&t=20');
    await until(p, () => decks[0].ready && decks[0].state === 1);
    const m = await saveMoment(p, key, 'tap');
    await doneToTree(p, key, m.momentKey);
    await pause(600);
    assert.equal(await p.evaluate(() => TreePage.playing), false, label + ': 저절로 재생하지 않는다');
    assert.deepEqual(await ytPlayers(p).then((l) => l.filter((x) => x.state === 1)), [], label + ': 재생 중인 재생기가 없다');
    assert.deepEqual(errors, []);
    await p.context().close();
  }
});

test('#3379 담은 뒤 트리: 틱톡도 그 구간부터 바로 재생하고, [바로 재생] 꺼짐이면 멈춘 채 열리며, 소리 막히면 소리 없이 재생한다 (390·1366)', SKIP(150000), async (t) => {
  const info = async (ctx) => {
    await installTikTokFake(ctx, PNG);
    await ctx.route('**/api/tiktok/oembed?**', (route) => {
      const url = new URL(route.request().url()).searchParams.get('url'), id = /video\/(\d{19})/.exec(url)?.[1];
      if (!id) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"tiktok_not_found"}}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: id, title: '틱톡 무대', authorName: 'artist', thumbnailUrl: THUMB + id + '.jpg', canonicalUrl: ttUrl(id) }) });
    });
  };
  for (const width of [390, 1366]) {
    await t.test(String(width) + ' 틱톡 켜짐', async (t2) => {
      const { p, ctx, errors } = await open(t2, { width });
      await info(ctx);
      const key = await seed(p, '틱톡 트리 ' + width);
      await composerFor(p, key);
      await paste(p, ttUrl(TT(1)));
      await until(p, (id) => decks[0].el.querySelector('iframe')?.src.includes(id) && decks[0].state === 1 && decks[0].time > 0.2, TT(1));
      await p.evaluate(() => decks[0].player.seekTo(6));
      await until(p, () => decks[0].time >= 5.8);
      const m = await saveMoment(p, key, 'tap');
      await doneToTree(p, key, m.momentKey);
      await until(p, () => TreePage.playing && TreePage.time >= 1.5, null, 15000);
      assert.ok(await liveTik(p) >= 1, '틱톡 재생기가 바로 열려 재생한다');
      assert.equal(await p.evaluate(() => !!document.querySelector('.ttGo')), false, '누르기를 기다리는 ▶ 가 남지 않는다');
      assert.deepEqual(errors, []);
      await ctx.close();
    });
    await t.test(String(width) + ' 틱톡 꺼짐', async (t2) => {
      const { p, ctx, errors } = await open(t2, { width, composePlay: '0' });
      await info(ctx);
      const key = await seed(p, '틱톡 멈춤 트리 ' + width);
      await composerFor(p, key);
      await paste(p, ttUrl(TT(2)));
      await until(p, (id) => decks[0].el.querySelector('iframe')?.src.includes(id) && decks[0].duration > 0, TT(2));
      const m = await saveMoment(p, key, 'whole');
      await doneToTree(p, key, m.momentKey);
      await pause(550);
      assert.equal(await p.evaluate(() => TreePage.playing), false, '틱톡도 꺼 두면 멈춘 채 열린다');
      assert.equal(await liveTik(p), 0, '틱톡 재생기를 부르지 않는다');
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  }
  await t.test('틱톡 소리 막힘(3002): 소리 없이 재생하고 소리 켜는 단추가 보인다', async (t2) => {
    const { p, ctx, errors } = await open(t2, { width: 390 });
    await info(ctx);
    const key = await seed(p, '틱톡 막힘 트리');
    await composerFor(p, key);
    await paste(p, ttUrl(TT(3002)));
    await until(p, (id) => decks[0].el.querySelector('iframe')?.src.includes(id) && decks[0].state === 1 && decks[0].time > 0.1, TT(3002));
    await p.evaluate(() => decks[0].player.seekTo(6));
    await until(p, () => decks[0].time >= 5.8);
    const m = await saveMoment(p, key, 'tap');
    await doneToTree(p, key, m.momentKey);
    await until(p, () => TreePage.playing === true && TreePage.quiet === true, null, 15000);
    await soundOn(p, 390, '틱톡도 소리 켜는 단추가 보인다');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});

test('#3379 담기를 마친 뒤 /new 와 /result 로 가는 길은 그대로다', SKIP(90000), async (t) => {
  // 손님이 담아 둔 트리: /new 로 가서 적은 구간 · 느낌 · 한 줄이 그대로다
  {
    const { p, errors } = await open(t, { width: 390, loggedIn: false });
    await p.evaluate(() => Composer.open());
    await p.locator('#composer:not([hidden]) #address').waitFor();
    await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO + '&t=20');
    await until(p, () => decks[0].ready && decks[0].state === 1 && decks[0].time > 20.2);
    await p.locator('#tap').click(); await p.locator('#cut').waitFor();
    await p.locator('#capFeel button').nth(1).click();
    await p.locator('#memo').fill('손님 한 줄');
    await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden);
    const key = await p.evaluate(() => Store.draft().moments.at(-1).momentKey);
    await p.locator('#done').click();
    await until(p, () => location.pathname === '/v51/new' && typeof TreePage === 'object' && !!TreePage.tree);
    assert.equal(await p.evaluate(() => Store.draft().moments.length), 1);
    assert.equal(await p.evaluate(() => Store.draft().moments[0].memo), '손님 한 줄');
    await until(p, (k) => TreePage.now?.momentKey === k, key);
    assert.deepEqual(errors, []);
    await p.context().close();
  }
  // 놀이 결과 트리: 담기를 마치면 /result 로 가서 담은 순간이 결과 트리에 남는다
  {
    const { p, errors } = await open(t, { width: 1366 });
    await p.evaluate((video) => {
      Store.setResult({ kind: 'play', name: '놀이 결과 트리', skin: 'love', characterId: 'laugh', moments: [{ momentKey: 'resultSeed01', id: video, start: 0, hit: 1, end: 5, whole: false, out: false, note: '먼저', memo: '', shape: '', vertical: false, videoTitle: '영상' }], play: { id: 'laugh', name: '웃으면 짐', version: 1, mode: '중계', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '끝', big: null, custom: false }, dare: '', versus: '' });
      LT.swap('/result', { play: false, mute: true, from: 'home' });
    }, VIDEO);
    await until(p, () => location.pathname === '/v51/result' && typeof TreePage === 'object' && !!TreePage.tree);
    await p.evaluate(() => Composer.open({ tree: TreePage.tree }));
    await p.locator('#composer:not([hidden]) #address').waitFor();
    await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO + '&t=20');
    await until(p, () => decks[0].ready && decks[0].state === 1);
    await p.locator('#tap').click(); await p.locator('#cut').waitFor();
    await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden);
    const key = await p.evaluate(() => Store.result().moments.at(-1).momentKey);
    await p.locator('#done').click();
    await until(p, () => location.pathname === '/v51/result' && typeof TreePage === 'object' && !!TreePage.tree);
    await until(p, (k) => TreePage.tree.moments.length === 2 && TreePage.now?.momentKey === k, key);
    assert.deepEqual(errors, []);
    await p.context().close();
  }
});
