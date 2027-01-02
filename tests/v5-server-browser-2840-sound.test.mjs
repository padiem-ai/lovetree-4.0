// #3181 러브트리 5.1: 누르면 바로 나오기(미리 준비한 재생기 하나) · 소리 크기 · 이어서 보기 · LP 바늘 · 달력 바꿔 보기 · 안내 친구 하나.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { tapPlay, press51, draftTree51 } from './helpers/v5-server-2840-tree.mjs';
import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });

const open = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const MS = (n, more = {}) => Array.from({ length: n }, (_, i) => ({ momentKey: 'sound-moment-' + String(i + 1).padStart(4, '0'), id: VIDEO, start: 2 + i * 4, hit: 3 + i * 4, end: 40, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1), ...more }));
const save = (p, skin, ms) => p.evaluate(async ([skin, ms]) => (await account.save({ name: '소리 시험', skin, moments: ms })).key, [skin, ms]);
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Guide51 && (!/\/(tree|result)$/.test(location.pathname) || !!TreePage.tree), null, { timeout: 20000 }); };
const until = (p, fn, arg = null) => p.waitForFunction(fn, arg, { timeout: 8000 });
// 살아 있는 재생기와 재생 · 소리 부름을 센다. 대역에 없는 소리 크기는 여기서 적는다.
const spy = (p) => p.evaluate(() => {
  const P = YT.Player.prototype, log = window.__calls = [];
  for (const k of ['playVideo', 'mute', 'unMute', 'loadVideoById', 'pauseVideo']) { const was = P[k]; P[k] = function (...a) { log.push(k); return was.apply(this, a); }; }
  P.setVolume = function (v) { this.vol = v; };
});
const now = (p) => p.evaluate(() => {
  const live = (window.__yt?.players || []).filter((x) => !x.destroyed), warm = document.getElementById('ltWarm')?.shadowRoot;
  return { live: live.length, made: (window.__yt?.players || []).length, state: live.map((x) => x.state), warm: live.filter((x) => warm?.contains(x.iframe)).length, slot: live.filter((x) => document.getElementById('seeSlot').contains(x.iframe)).length, vol: live.map((x) => x.vol), on: TreePage.playing, at: TreePage.at, calls: [...(window.__calls || [])] };
});
const lp = (p, s) => p.locator('#treeShape').locator(s);

test('#3181 바로 나오기: 누르기 전에는 소리도 재생도 없이 하나만 준비하고, 누르면 그 재생기를 옮겨 쓰며, 떠나면 거둔다', SKIP(90000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save(p, 'mind', MS(3));
  await up(dev, '/v51/tree?t=' + key); await until(p, () => !!window.YT); await spy(p); await until(p, () => makePlayer.hot.ready);
  let s = await now(p);
  assert.deepEqual([s.live, s.warm, s.slot, s.state, s.on, s.calls], [1, 1, 0, [-1], false, []], '준비만 하고 틀지 않는다');
  const room = await p.evaluate(() => { const r = document.getElementById('ltWarm').shadowRoot.querySelector('iframe').getBoundingClientRect(); return { w: r.width, h: r.height, out: r.right < 0, wide: document.documentElement.scrollWidth }; });
  assert.ok(room.w >= 200 && room.h >= 200 && room.out && room.wide <= 1366, JSON.stringify(room));
  // 넘기면 앞의 것을 거두고 새 순간 하나만 준비한다.
  await p.click('#seeNext'); await until(p, () => TreePage.at === 1 && TreePage.playing); s = await now(p); assert.deepEqual(s.calls.filter((x) => /play|load/i.test(x)), ['playVideo'], '넘겨도 한 번만 부른다'); await p.evaluate(() => { TreePage.show(TreePage.tree.moments[1].momentKey); window.__calls.length = 0; }); await until(p, () => makePlayer.hot.ready); await p.waitForTimeout(500);      // 넘기면 이어서 나온다(디자인 11판). 거두면 다시 하나만 준비한다
  s = await now(p); assert.deepEqual([s.live, s.warm, s.on], [1, 1, false]);
  const made = s.made; await p.evaluate(() => { window.__frame = document.getElementById('ltWarm').shadowRoot.querySelector('iframe'); });
  await tapPlay(p); await until(p, () => TreePage.playing); s = await now(p);
  assert.deepEqual([s.made, s.live, s.warm, s.slot], [made, 1, 0, 1], '새로 만들지 않고 옮겨 쓴다');
  assert.equal(await p.evaluate(() => document.getElementById('seeSlot').contains(window.__frame) && window.__frame.getAttribute('tabindex') === '-1'), true, '같은 틀이고 Tab 순서에서 빠진다');
  assert.deepEqual(s.calls.filter((x) => /play|load/i.test(x)), ['playVideo'], '영상을 두 번 부르지 않는다');
  // 화면을 떠나면 하나도 남지 않는다.
  await p.evaluate(() => LT.go('/')); await p.waitForFunction(() => document.getElementById('treePage').hidden); await p.waitForTimeout(600);
  assert.equal(await p.evaluate(() => makePlayer.hot.id + document.getElementById('seeSlot').childElementCount), '0');
  await up(dev, '/v51/tree?t=' + key); await until(p, () => makePlayer.hot.ready); await p.evaluate(() => LT.go('/space')); await p.waitForTimeout(600); assert.equal(await p.evaluate(() => makePlayer.hot.id), '', '틀지 않고 떠나도 거둔다');
  // 준비한 뒤에 막힌 영상이면 까닭을 알린다.
  await up(dev, '/v51/tree?t=' + key); await until(p, () => makePlayer.hot.ready); await p.evaluate(() => { window.__yt.fail = true; }); await tapPlay(p);
  await until(p, () => /재생이 막힌/.test(document.getElementById('toast').textContent)); await p.evaluate(() => { window.__yt.fail = null; });
  // 옮기기를 모르는 브라우저: 준비하지 않고 누르면 그대로 나온다.
  await p.addInitScript(() => { delete Element.prototype.moveBefore; }); await up(dev, '/v51/tree?t=' + key); await p.waitForTimeout(900); s = await now(p); assert.equal(s.live, 0);
  await tapPlay(p); await until(p, () => TreePage.playing); assert.equal((await now(p)).slot, 1);
  assert.deepEqual(dev.errors, []);
});

test('#3181 바로 나오기: 유튜브가 아닌 순간은 준비하지 않고 그대로 나오며, 그다음 유튜브 순간도 나온다 · 이야기책 표지에서 첫 쪽', SKIP(90000), async (t) => {
  const { server, browser } = await open(t);
  const stamp = '2026-12-01T00:00:00.000Z', one = (id, url, title, note, parentId = null) => ({ id, parentId, title, note, emotion: '설렘', date: '2026-12-01', url, links: [], createdAt: stamp, relation: '' });
  const doc = { version: 1, prefs: {}, trees: [{ id: 'sound-other-01', subject: '여러 순간', title: '여러 순간', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: [
    one('so-text-0001', '', '글 순간', '글로만 남긴 한마디'), one('so-tube-0001', 'https://www.youtube.com/watch?v=' + VIDEO, '유튜브 순간', '유튜브 한마디', 'so-text-0001')] }] };
  const put = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc, expectedRevision: 0, clientKey: 'sound-seed', requestHash: 'sound-seed' }); assert.equal(put.status, 'saved'); const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await up(dev, '/v51/tree?t=sound-other-01'); await p.waitForTimeout(900);
  assert.equal(await p.evaluate(() => makePlayer.hot.id), '', '글 순간은 준비할 재생기가 없다');
  await p.evaluate(() => TreePage.play('so-text-0001')); await until(p, () => /글로만 남긴 한마디/.test(document.querySelector('#seeSlot .ltMediaView')?.textContent || ''));
  await p.evaluate(() => TreePage.play('so-tube-0001')); await until(p, () => TreePage.playing && !!document.querySelector('#seeSlot iframe') && !document.querySelector('#seeSlot .ltMediaView'));
  // 이야기책: 표지를 보는 동안 첫 쪽 하나만 준비하고, [펼치기]를 누르면 그 재생기로 나온다. 닫으면 남지 않는다.
  const bookId = 'sb.' + 'a'.repeat(42) + '1', moments = [1, 2].map((n) => ({ id: 'm' + n, videoId: VIDEO, start: 10 * n, end: 40, title: '영상 ' + n, links: [] })); await server.storyRepo.insert({ productId: 'lovetree', bookId, subjectId: 'subject-a', treeId: 't1', book: { title: '소리 책', moments } });
  await dev.go('/v51/story?b=' + bookId); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await until(p, () => makePlayer.hot.ready); const made = (await now(p)).made; assert.equal((await now(p)).live, 1);
  await p.locator('#storyRead .srGo').click(); await until(p, () => window.__yt.players.some((x) => !x.destroyed && x.state === 1 && document.querySelector('.srSlot').contains(x.iframe))); assert.deepEqual([(await now(p)).made, (await now(p)).live], [made, 1]);
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('storyRead').open); assert.equal((await now(p)).live, 0);
  assert.deepEqual(dev.errors, []);
});

test('#3181 소리 크기: 막대로 바꾸면 바로 바뀌고 새로 열어도 기억하며, 휴대폰은 아래 줄의 [소리]에 있다', SKIP(90000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save(p, 'mind', MS(3)), vol = p.locator('#momentMenu .volBar input'), menu = async () => { if (!await p.locator('#momentMenu').isVisible()) await p.click('#seeMenu'); };      // 넓은 화면도 ⋯ 안에 있다
  await up(dev, '/v51/tree?t=' + key); await until(p, () => !!window.YT); await spy(p); await menu();
  assert.deepEqual([await vol.inputValue(), await vol.getAttribute('aria-label'), await vol.evaluate((e) => e.getBoundingClientRect().height)], ['100', '소리 크기', 44]);
  await tapPlay(p); await until(p, () => TreePage.playing); assert.deepEqual((await now(p)).vol, [100]);
  await menu(); await vol.fill('35'); assert.deepEqual((await now(p)).vol, [35]); await vol.press('ArrowRight'); assert.deepEqual([(await now(p)).vol, (await now(p)).at], [[40], 0], '화살표는 소리만 바꾼다');
  await up(dev, '/v51/tree?t=' + key); await until(p, () => !!window.YT); await spy(p); await menu(); assert.equal(await vol.inputValue(), '40', '기억한다');
  await tapPlay(p); await until(p, () => TreePage.playing); assert.deepEqual((await now(p)).vol, [40]);
  // 소리 없이 나오던 영상은 막대를 올리면 소리가 켜진다.
  await p.evaluate(() => { document.getElementById('seeBig').click(); }); await p.waitForTimeout(200);
  await p.setViewportSize({ width: 390, height: 844 }); await up(dev, '/v51/tree?t=' + key); assert.equal(await p.locator('#seeActs .volBar').isVisible(), false);
  await tapPlay(p); await until(p, () => TreePage.playing); await p.locator('#pkBar [data-k=sound]').click(); const inPop = p.locator('#pkPop input[type=range]'); await inPop.waitFor(); const r = await inPop.boundingBox(); assert.ok(r.height >= 44 && r.x >= 0 && r.x + r.width <= 390, JSON.stringify(r)); await inPop.fill('60');      // 휴대폰은 보는 동안 아래 줄의 [소리]다
  assert.deepEqual([await p.evaluate(() => Volume.now), await p.evaluate(() => localStorage.getItem('lt72.vol')), await p.locator('#pkPop').isVisible()], [60, '60', true]);
  assert.deepEqual(dev.errors, []);
});

test('#3181 이어서 보기: 누르면 정한 초에서 멈추거나 넘어가지 않고, 다른 순간으로 가면 다시 구간만이다', SKIP(60000), async (t) => {
  const { server, browser } = await open(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, key = await save(p, 'mind', MS(3).map((m, i) => ({ ...m, end: m.start + 5 }))), go = p.locator('#segGo');
    await up(dev, '/v51/tree?t=' + key); assert.equal(await go.isVisible(), false); await tapPlay(p); await until(p, () => TreePage.playing);
    if (width <= 760) {      // 휴대폰(디자인 11판)은 끝날 무렵 ⋯ 안에 나온다. 여는 동안 영상은 쉬고 고르면 이어진다
      await until(p, () => !document.getElementById('segGo').hidden); await p.locator('#pkMore').click(); await p.locator('#momentMenu').getByRole('button', { name: '이어서 보기', exact: true }).click(); await until(p, () => TreePage.time > 9); assert.deepEqual([(await now(p)).at, (await now(p)).on], [0, true], width + ': 끝을 지나 같은 영상을 이어 본다');
      await press51(p, '#seeNext'); await until(p, () => TreePage.playing && TreePage.at === 1); await until(p, () => TreePage.at === 2); assert.deepEqual(dev.errors, []); await dev.ctx.close(); continue;
    }
    await go.waitFor({ timeout: 6000 }); const hit = await p.evaluate(() => { const g = document.getElementById('segGo'), r = g.getBoundingClientRect(), f = document.getElementById('seeStage').getBoundingClientRect(), over = [...document.querySelectorAll('#seeFoot button,#seeFoot input')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && q.left < r.right && q.right > r.left && q.top < r.bottom - 0.5; }).map((e) => e.id || e.className || e.type); return { h: r.height + Math.max(0, -parseFloat(getComputedStyle(g, '::after').bottom) || 0), w: r.width, film: f.bottom - r.top, over }; });
    assert.ok(hit.h >= 44 && hit.w >= 44 && hit.film <= 0.5 && !hit.over.length, '누름 칸 44 · 재생기를 덮지 않는다 ' + JSON.stringify(hit));
    await go.click(); await until(p, () => TreePage.time > 9); assert.deepEqual([(await now(p)).at, (await now(p)).on, await go.isVisible()], [0, true, false], width + ': 끝을 지나 같은 영상을 이어 본다');
    await p.click('#seeNext'); await until(p, () => TreePage.playing && TreePage.at === 1); await until(p, () => TreePage.at === 2); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3181 LP 바늘과 소리 단추: 끌어서 재생 · 멈춤, 자판으로도 되고, 보는 중에 LP 로 바꿔도 바늘이 내려와 있다', SKIP(120000), async (t) => {
  const { server, browser } = await open(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, key = await save(p, 'lp', MS(3)); await up(dev, '/v51/tree?t=' + key); const control = lp(p, width <= 760 ? '.lpNow' : '.lpMain'); await control.waitFor();
    const needle = lp(p, '.swing'), knob = lp(p, '.lpVol'), sizes = await p.evaluate(() => [...document.getElementById('treeShape').lime.el.querySelectorAll('.lpHit')].map((e) => { const r = e.getBoundingClientRect(), g = e.getScreenCTM().a; return Math.min(r.width, r.height) + 44 >= 44 && g > 0 && getComputedStyle(e).vectorEffect === 'non-scaling-stroke' && parseFloat(getComputedStyle(e).strokeWidth); }));
    assert.deepEqual(sizes, [44, 44]);
    // 화면 좌표: 받침 그림(142×100)의 한 점
    const at = (x, y) => p.evaluate(([x, y]) => { const s = document.getElementById('treeShape').lime.el.querySelector('svg.arm'), q = new DOMPoint(x, y).matrixTransform(s.getScreenCTM()); return [q.x, q.y]; }, [x, y]);
    await lp(p, 'svg.arm').scrollIntoViewIfNeeded(); await control.scrollIntoViewIfNeeded();
    const drag = async (from, to) => { const a = await at(...from), b = await at(...to); await p.mouse.move(...a); await p.mouse.down(); for (let i = 1; i <= 6; i++) await p.mouse.move(a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6); await p.mouse.up(); };
    assert.equal(await needle.getAttribute('aria-checked'), 'false');
    const tip = (deg, r = 50) => [118 - Math.sin(deg * Math.PI / 180) * r, 18 + Math.cos(deg * Math.PI / 180) * r];
    await drag(tip(9), tip(20)); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => TreePage.playing), false, '판에 닿지 않으면 틀지 않는다');
    await drag(tip(9), tip(37)); await until(p, () => TreePage.playing); assert.equal(await needle.getAttribute('aria-checked'), 'true'); await until(p, () => !document.getElementById('treeShape').lime.el.querySelector('.arm.hand')); assert.equal((await now(p)).at, 0);
    if (width <= 760) await p.locator('#pkBar [data-k=shut]').click(); else await drag(tip(37), tip(10)); await until(p, () => !TreePage.playing);      // 휴대폰은 판으로 다가가 있어 [끄기]로 바늘을 올린다
    assert.equal(await needle.getAttribute('aria-checked'), 'false');
    await needle.focus(); await p.keyboard.press('Enter'); await until(p, () => TreePage.playing); await p.keyboard.press('ArrowUp'); await until(p, () => !TreePage.playing); await p.keyboard.press('ArrowDown'); await until(p, () => TreePage.playing); await p.keyboard.press('Space'); await until(p, () => !TreePage.playing);
    // 소리 단추
    if (width <= 760) { if (await p.locator('#pkBar [data-k=shut]').isVisible()) await p.locator('#pkBar [data-k=shut]').click(); await p.waitForTimeout(1100); }
    await drag([130, 58], [130, 72]); const v = +(await knob.getAttribute('aria-valuenow')); assert.ok(v >= 45 && v <= 55, '가운데쯤 ' + v); assert.equal(await p.evaluate(() => Volume.now), v);
    await knob.focus(); await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => Volume.now), v - 5); await p.keyboard.press('Home'); await p.keyboard.press('ArrowRight'); assert.deepEqual([await knob.getAttribute('aria-valuenow'), (await now(p)).at], ['5', 0], '글쇠가 순간을 넘기지 않는다');
    // 다른 모양으로 보다가 LP 로
    const wear = async (id) => { await p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name || id === 'path' && b.textContent === '감정길').click(); }, id); await until(p, (id) => document.getElementById('treeShape').dataset.shape === id, id); };
    await wear('mind'); if (!await p.evaluate(() => TreePage.playing)) await tapPlay(p); await until(p, () => TreePage.playing); await wear('lp');
    assert.ok(await p.evaluate(() => { const h = document.getElementById('treeShape'); return h.classList.contains('spin') && parseFloat(getComputedStyle(h.lime.el.querySelector('.arm')).getPropertyValue('--arm').replace(/^calc\(/, '')) >= 34 && TreePage.playing; }), '바늘이 내려와 있다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3181 달력: 좁은 칸은 단추로 날짜 달력과 뜯는 달력을 바꿔 보고, 전체 보기에서 달력을 가리는 띠가 없다', SKIP(90000), async (t) => {
  const { server, browser } = await open(t);
  // 여섯 줄인 달(2027년 1월): 390 은 자리가 모자라 하나씩 보이고, [날짜 달력] 단추로 오간다
  { const d6 = await device(browser, server.origin, { width: 390 }), p6 = d6.p, k6 = await save(p6, 'calendar', MS(4, { at: Date.UTC(2027, 0, 15, 3) }));
    await up(d6, '/v51/tree?t=' + k6); await lp(p6, '.calMonth').waitFor();
    const seen = () => p6.evaluate(() => { const el = document.getElementById('treeShape').lime.el, on = (s) => { const e = el.querySelector(s); return !!e && e.getClientRects().length > 0; }; return [on('.pad'), on('.cmGrid'), on('.calSwap')]; });
    // 자리를 재서 하나만 남기는 일이 .calMonth 가 보인 뒤에 일어난다. 단추가 날 때까지 기다린 다음에 본다
    await lp(p6, '.calSwap').waitFor({ timeout: 8000 });
    assert.deepEqual(await seen(), [true, false, true], '여섯 줄인 달은 뜯는 달력만 보인다');
    assert.equal(await lp(p6, '.calSwap').textContent(), '날짜 달력', '바꿔 보는 단추가 있다');
    await lp(p6, '.calSwap').click();
    await p6.waitForFunction(() => { const el = document.getElementById('treeShape').lime.el, on = (s) => { const e = el.querySelector(s); return !!e && e.getClientRects().length > 0; }; return !on('.pad') && on('.cmGrid'); }, null, { timeout: 8000 });
    assert.deepEqual(await seen(), [false, true, true], '누르면 날짜 달력만 보인다');
    assert.equal(await lp(p6, '.calSwap').textContent(), '뜯는 달력');
    await lp(p6, '.calSwap').click();
    await p6.waitForFunction(() => { const el = document.getElementById('treeShape').lime.el, on = (s) => { const e = el.querySelector(s); return !!e && e.getClientRects().length > 0; }; return on('.pad') && !on('.cmGrid'); }, null, { timeout: 8000 });
    assert.deepEqual(await seen(), [true, false, true], '다시 누르면 뜯는 달력으로 돌아온다');
    await d6.ctx.close(); }
  for (const width of [360, 390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, key = await save(p, 'calendar', MS(4, { at: Date.UTC(2026, 11, 15, 3) })); await up(dev, '/v51/tree?t=' + key); await lp(p, '.calMonth').waitFor();
    const see = () => p.evaluate(() => { const el = document.getElementById('treeShape').lime.el, on = (s) => { const e = el.querySelector(s); return !!e && e.getClientRects().length > 0; }; return [on('.pad'), on('.cmGrid'), on('.calSwap')]; });
    if (width <= 760) { assert.deepEqual((await see()).slice(0, 2), [true, true], width + ' 휴대폰은 뜯는 달력과 날짜 달력이 함께 보인다'); await draftTree51(p, { skin: 'calendar', moments: MS(4, { at: Date.UTC(2026, 11, 15, 3) }) }); await lp(p, '.calSwap').waitFor(); }      // 좁은 칸은 심기 전 트리에 그대로다
    if (width < 480) {
      assert.deepEqual(await see(), [true, false, true]); const b = lp(p, '.calSwap'); assert.equal(await b.textContent(), '날짜 달력'); const r = await b.boundingBox(); assert.ok(r.height >= 44 && r.width >= 44);
      await b.click(); assert.deepEqual(await see(), [false, true, true]); assert.equal(await lp(p, '.calSwap').textContent(), '뜯는 달력');
      const bad = await p.evaluate(() => { const el = document.getElementById('treeShape').lime.el, c = el.querySelector('.canvas').getBoundingClientRect(); return [...el.querySelectorAll('button')].filter((e) => e.getClientRects().length).filter((e) => { const q = e.getBoundingClientRect(); return q.width < 43.5 || q.height < 43.5 || q.left < c.left - 1 || q.right > c.right + 1; }).map((e) => e.className); }); assert.deepEqual(bad, [], width + '');
      await lp(p, '.cd.has').first().click(); assert.deepEqual(await see(), [false, true, true], '날을 눌러도 날짜 달력에 그대로 있다'); await p.evaluate(() => { document.getElementById('seePlay').textContent.includes('❚') && document.getElementById('seePlay').click(); });
      await lp(p, '.calSwap').click(); assert.deepEqual(await see(), [true, false, true]);
    }
    // 전체 보기: 놀이 끝의 띠가 있어도 달력 위에 뜨지 않는다.
    await p.evaluate(() => { const e = document.createElement('div'); e.id = 'packEnd'; e.textContent = '다음 놀이'; e.setAttribute('data-test', ''); document.getElementById('treePage').append(e); });
    await press51(p, '#seeBig'); await until(p, () => document.getElementById('treePage').classList.contains('bigStage'));
    await settle(p, () => {
      const el = document.getElementById('treeShape')?.lime?.el;
      if (!el || !el.classList.contains('calendar') || !el.classList.contains('full')) return null;
      const out = []; for (const sel of ['.pad', '.cmGrid', '.calMonth']) { const e = el.querySelector(sel); if (!e) continue; const q = e.getBoundingClientRect(); out.push(q.left, q.top, q.width, q.height); }
      if (!out.length) return null;
      return out;
    }, null, { label: width + ' 달력 전체 보기 자리' });
    assert.deepEqual((await see()).slice(0, 2), [true, true]); assert.equal(await p.locator('#packEnd').isVisible(), false);
    const over = await p.evaluate(() => { const el = document.getElementById('treeShape').lime.el, host = document.getElementById('treeShape'), out = []; for (const e of el.querySelectorAll('.tear,.cmPrev,.cmNext,.cd.has,.setLove')) { e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(), top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); if (!top || !host.contains(top)) out.push(e.className + ' ← ' + (top?.id || top?.className)); } return out; });
    assert.deepEqual(over, [], width + ': 가리는 것 없음'); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3181 모양 안의 친구: 한 번 더 누르면 말이 사라지고, 끌어 옮기고, 아래에서 쉬면 구석의 친구도 함께 쉰다(390·1366)', SKIP(150000), async (t) => {
  const { server, browser } = await open(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, key = await save(p, 'mind', MS(3)), body = p.locator('.palBody'), say = p.locator('.palTalk'), ball = p.locator('#limoBall');
    const ready = async () => { await up(dev, '/v51/tree?t=' + key); await until(p, () => !!globalThis.Pal51?.layer?.isConnected); await p.locator('#treeShape').scrollIntoViewIfNeeded(); await p.waitForTimeout(700); };
    await ready(); await body.click(); await say.waitFor(); const first = await say.locator('span').textContent(); await body.click(); assert.equal(await say.isVisible(), false, '말만 사라진다');
    await body.click(); await say.waitFor(); assert.notEqual(await say.locator('span').textContent(), first, '다시 누르면 다음 줄'); await body.click();
    // 끌기: 놓은 자리에 있고, 끌고 놓은 것은 누른 것이 아니다.
    await p.waitForTimeout(1500); await settleRects(p, ['.palBody'], { label: width + ' 친구 자리' });      // 말을 닫으면 제자리로 돌아간다
    const a = await body.boundingBox(), h = await p.locator('#treeShape').boundingBox(), to = [h.x + h.width * 0.5, h.y + h.height * 0.4]; assert.ok(a.width >= 44 && a.height >= 44);
    await p.mouse.move(a.x + 20, a.y + 20); await p.mouse.down(); await p.mouse.move(a.x + 40, a.y + 10, { steps: 3 }); await p.mouse.move(...to, { steps: 6 }); await p.mouse.up();
    await settleRects(p, ['.palBody'], { label: width + ' 끌어다 놓은 친구 자리' });
    const b = await body.boundingBox(); assert.ok(Math.abs(b.x + 20 - to[0]) < 4 && Math.abs(b.y + 20 - to[1]) < 4, JSON.stringify([b, to])); assert.equal(await say.isVisible(), false);
    // 아래에서 쉬기: 새로 열어도 쉬고 있고, 구석의 친구는 바닥에서 머리만 내민다.
    await body.click(); await say.waitFor(); if (!await p.locator('.palRest').isVisible()) { await body.click(); await body.click(); } assert.equal(await p.locator('.palRest').textContent(), '같이 돌아다니기', '끌어다 놓은 친구'); await p.locator('.palRest').click(); await p.locator('.palTalk').waitFor({ state: 'hidden' }); await body.click(); await say.waitFor(); assert.equal(await p.locator('.palRest').textContent(), '아래에서 쉬기'); await p.locator('.palRest').click();
    assert.equal(await p.evaluate(() => Limo51.resting() && Pal51.resting), true); await ready(); assert.equal(await ball.isVisible(),false,'트리의 안내 친구만 보인다'); assert.equal(await p.evaluate(() => { const l = Pal51.layer.getBoundingClientRect(), m = document.querySelector('.palMe').getBoundingClientRect(); return Pal51.resting && m.bottom > l.bottom; }), true);
    const foot = () => p.evaluate(() => { const r = document.getElementById('limoBall').getBoundingClientRect(), m = document.getElementById('menu'), top = m.parentNode === document.body && m.getClientRects().length ? m.getBoundingClientRect().top : innerHeight; return [r.bottom <= top + 0.5 && r.top > innerHeight / 2, r.width, r.height, Limo51.films().some((f) => f.left < r.right && f.right > r.left && f.top < r.bottom && f.bottom > r.top)]; });
    await up(dev, '/v51/space'); await p.locator('#limoBall.rest').waitFor({ timeout: 6000 }); await p.waitForTimeout(900);      // 휴대폰의 트리 화면에는 구석의 친구가 없다
    assert.deepEqual(await foot(), [true, 56, 44, false]);
    // 쉬는 친구를 누르면 이 화면의 말을 한 줄만, 누를 때마다 다음 줄.
    await up(dev, '/v51/space'); await p.locator('#limoBall.rest').waitFor({ timeout: 6000 }); await ball.click(); const tip = p.locator('.tipOnce'); await tip.waitFor(); const one = await tip.innerText(); await ball.click(); await until(p, (one) => { const e = document.querySelector('.tipOnce'); return !!e && e.innerText !== one; }, one);
    // [같이 돌아다니기]: 둘 다 돌아온다.
    await ready(); await body.click({ position: { x: 20, y: 8 } }); await say.waitFor(); await p.locator('.palRest').click(); assert.equal(await p.evaluate(() => Limo51.resting() || Pal51.resting), false); assert.equal(await ball.isVisible(),false,'트리의 안내 친구만 보인다'); await up(dev, '/v51/space'); await p.locator('#limoBall:not(.rest):not([hidden])').waitFor({ timeout: 6000 });
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3181 놀이를 처음 끝낸 화면의 짧은 안내: [건너뛰기]로 닫으며 다시 나오지 않는다 · 나의 공간에서도 친구는 늘 같은 자리다(390)', SKIP(90000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await save(p, 'mind', MS(3)); await up(dev, '/v51/space');
  const run = () => p.evaluate(async () => { localStorage.setItem('lt72.how.all', '0'); const { Walk } = await import('/v51/tips.js'); return Walk.run('test', [[() => document.getElementById('mixGo'), '첫 줄'], [() => null, '없는 단추'], [() => document.getElementById('spGather'), '둘째 줄']]); });
  assert.equal(await run(), true); const read = () => p.evaluate(() => { const r = document.querySelector('.ltWalk')?.shadowRoot; return r ? [r.querySelector('p').textContent, r.querySelector('.nx').textContent, r.querySelector('.sk').hidden] : null; });
  assert.deepEqual(await read(), ['첫 줄', '다음', false]); const box = await p.locator('.ltWalk .nx').boundingBox(); assert.ok(box.height >= 36); await p.locator('.ltWalk .nx').click(); assert.deepEqual(await read(), ['둘째 줄', '알겠어', true], '없는 단추는 건너뛴다'); await p.locator('.ltWalk .nx').click(); assert.equal(await read(), null); assert.equal(await run(), false, '한 번만');
  await p.evaluate(() => localStorage.setItem('lt72.how.all', '1')); await up(dev, '/v51/space'); for (const y of [0, 300, 900]) { await p.evaluate((y) => { document.getElementById('space').scrollTop = y; scrollTo(0, y); }, y); await p.waitForTimeout(620); assert.deepEqual(await p.locator('#limoBall').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.width, innerWidth - r.right, innerHeight - r.bottom].map(Math.round); }), [60, 10, 74], '스스로 비키지 않는다 ' + y); }
  assert.deepEqual(dev.errors, []);
});

test('#3181 이야기책 빨리 열고 닫기: Escape · ✕ · 뒤로 가기 · 다른 화면으로 가기에서 바로 멈추고 늦게 온 준비도 버린다', SKIP(90000), async (t) => {
  const { server, browser } = await open(t);
  const bookId = 'sb.' + 'c'.repeat(42) + '3', moments = [1, 2].map((n) => ({ id: 'q' + n, videoId: VIDEO, start: 10 * n, end: 40, title: '빠른 ' + n, links: [] }));
  await server.storyRepo.insert({ productId: 'lovetree', bookId, subjectId: 'subject-a', treeId: 't1', book: { title: '빠른 책', moments } });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const live = () => p.evaluate(() => (window.__yt?.players || []).filter((x) => !x.destroyed).length);
  const cover = async () => { await dev.go('/v51/story?b=' + bookId); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); };
  const playing = async () => { await cover(); await p.locator('#storyRead .srGo').click(); await until(p, () => window.__yt.players.some((x) => !x.destroyed && x.state === 1 && document.querySelector('.srSlot').contains(x.iframe))); };
  // 표지를 준비해 둔 채 Escape 로 닫아도 그 자리에서 재생기가 0 이다.
  await cover(); await until(p, () => makePlayer.hot.ready);
  await p.keyboard.press('Escape');
  assert.deepEqual([await live(), await p.evaluate(() => document.getElementById('storyRead').open)], [0, false], 'Escape 바로 닫기');
  await p.waitForFunction(() => !document.getElementById('storyRead').open);
  // 재생 중에 닫아도 소리가 이어지지 않는다.
  await playing(); await p.keyboard.press('Escape');
  assert.deepEqual([await live(), await p.evaluate(() => !!document.querySelector('.srSlot iframe'))], [0, false], '재생 중 Escape');
  await p.waitForFunction(() => !document.getElementById('storyRead').open);
  await playing(); await p.locator('#storyRead header .sbIcon').last().click();
  assert.deepEqual([await live(), await p.evaluate(() => document.getElementById('storyRead').open)], [0, false], '재생 중 ✕');
  await p.waitForFunction(() => !document.getElementById('storyRead').open);
  await playing(); await p.evaluate(() => LT.go('/'));
  assert.equal(await live(), 0, '다른 화면으로 가기');
  await p.waitForFunction(() => !document.getElementById('storyRead').open);
  // 뒤로 가기도 같은 길로 멈춘다.
  await up(dev, '/v51/');
  await p.evaluate((id) => LT.go('/story?b=' + id), bookId);
  await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await until(p, () => makePlayer.hot.ready);
  await p.evaluate(() => history.back());
  await p.waitForFunction(() => !document.getElementById('storyRead').open, null, { timeout: 8000 });
  assert.equal(await live(), 0, '뒤로 가기');
  // CPU 를 느리게 해도 빨리 열고 닫기를 되풀이하면 늦게 온 준비가 살아나지 않는다.
  const cdp = await dev.ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  for (let i = 0; i < 4; i++) {
    await cover();
    if (i % 2) await p.locator('#storyRead .srGo').click();
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('storyRead').open, null, { timeout: 8000 });
    assert.equal(await live(), 0, '빠른 닫기 ' + i + ': 바로 0');
    await p.waitForTimeout(180);
    assert.deepEqual([await live(), await p.evaluate(() => makePlayer.hot.id)], [0, ''], '빠른 닫기 ' + i + ': 늦게 온 준비 없음');
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // 직접 만들기의 재생기도 살아 있는 것은 하나이고, 닫으면 바로 0 이다.
  await up(dev, '/v51/door?p=laugh-bts');
  await p.waitForFunction(() => !!document.getElementById('arcade')?.shadowRoot?.querySelector('.pkHello .answers .main'), null, { timeout: 20000 });
  await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.pkHello .answers .main').click());
  await p.waitForFunction(() => /1 \/ 8/.test(document.getElementById('arcade').shadowRoot.querySelector('.bar .count')?.textContent || ''), null, { timeout: 10000 });
  await p.evaluate(() => { const s = document.getElementById('arcade').shadowRoot.querySelector('.gtour .gskip'); if (s) s.click(); });
  await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('#alter').click());
  await p.waitForFunction(() => !!document.getElementById('arcade').shadowRoot.querySelector('.rmTile [data-i]'), null, { timeout: 8000 });
  await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot; r.querySelector('[data-i="0"]').click(); [...r.querySelectorAll('.rmBar button')].find((b) => b.textContent === '부분 자르기').click(); });
  await p.waitForFunction(() => !!document.querySelector('#cutEdit .cutHost')?.shadowRoot.querySelector('.cph iframe'), null, { timeout: 8000 });
  await p.waitForTimeout(250);
  assert.deepEqual([await live(), await p.evaluate(() => makePlayer.hot.id)], [1, ''], '직접 만들기: 재생기 하나만 살아 있다');
  await p.evaluate(() => document.querySelector('#cutEdit .cutHost').shadowRoot.querySelector('.xb').click());
  assert.equal(await live(), 0, '가위를 닫으면 바로 0');
  await p.evaluate(() => document.getElementById('arcade').shadowRoot.querySelector('.exit').click());
  // 놀이 도중에 연 만들기 창의 ✕ 는 그 놀이로 돌아간다(#3376). 놀이까지 나가면 재생기가 없다.
  await until(p, () => (window.__yt?.players || []).filter((x) => !x.destroyed).length === 1);
  await p.keyboard.press('Escape');
  await until(p, () => !Arcade.on);
  assert.equal(await live(), 0, '놀이에서 나가면 0');
  await p.waitForFunction(() => !document.getElementById('arcade').shadowRoot.querySelector('#modal')?.open, null, { timeout: 5000 });
  assert.deepEqual(dev.errors, []);
});
