// 영상 벽(폭 760px 이하 · 눕힌 휴대폰): 카드가 가운데로 움직이는 동안에도 설정 단추 · 설정 판 · 안내 친구가 재생기를 덮지 않는다.
// 시간을 정해 기다린 뒤 한 번 보는 것이 아니라, 화면에 그려지는 장마다 그리기 바로 앞의 자리를 잰다. 보통 속도와 처리 속도 1/12 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, VIDEO, REQUIRE, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { draftTree51 } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

// 순간은 길게 둔다: 느린 기계에서는 카드가 가운데에 오기 전에 짧은 순간이 끝나 다음 순간으로 넘어간다
const moments = Array.from({ length: 7 }, (_, i) => ({
  momentKey: 'cover-moment-' + String(i + 1).padStart(5, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 50 + i, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: i === 2, videoTitle: '영상 ' + (i + 1)
}));

// 재는 도구: 장마다 크기를 바꾸는 작은 칸 하나를 ResizeObserver 로 본다 — 그 장의 움직임이 모두 끝나고 그려지기 바로 앞에 불린다.
const watchFrames = () => {
  const wall = () => document.getElementById('treeShape')?.querySelector('.limeBox')?.shadowRoot;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const shown = (e) => {
    if (!e || !e.isConnected || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return false;
    for (let n = e; n; n = n.parentElement || n.getRootNode()?.host) if (+getComputedStyle(n).opacity < 0.02) return false;
    return true;
  };
  const seen = window.__cover = { step: '', frames: 0, player: 0, moving: 0, run: 0, covers: [], gears: 0, still: 0, off: null };
  let last = null, card = null, gear = '';
  const look = () => {
    const root = wall(), area = root?.querySelector('.canvas'), sel = root?.querySelector('.node.selected .media');
    if (!area || !sel) return;
    seen.frames += 1;
    // 고른 카드가 가운데에 와서 멈췄는가(재생기를 거둔 동안은 벽이 천천히 도니 조금 넓게 본다)
    const c = box(area), s = box(sel), tight = area.classList.contains('tight'), h = c.b - c.t;
    const x = (s.l + s.r) / 2 - (c.l + c.r) / 2, y = (s.t + s.b) / 2 - (c.t + h * (tight ? 0.6 : 0.5));
    seen.off = [Math.round(x), Math.round(y)];
    seen.still = card && Math.hypot(card[0] - x, card[1] - y) < 0.5 && Math.hypot(x, y) < (shown(root.querySelector('.slot iframe')) ? 6 : 40) ? seen.still + 1 : 0;
    if (card && Math.hypot(card[0] - x, card[1] - y) > 1) seen.run += 1;
    card = [x, y];
    const open = root.querySelector('.wtOpen'), at = open.style.left + ',' + open.style.top;
    if (gear && at !== gear) seen.gears += 1;
    gear = at;
    const frame = root.querySelector('.slot iframe');
    if (!shown(frame)) { last = null; return; }
    const p = box(frame);
    seen.player += 1;
    if (last && Math.hypot(p.l - last.l, p.t - last.t) > 1) seen.moving += 1;
    last = p;
    const friend = globalThis.Pal51?.layer?.hidden ? null : globalThis.Pal51?.layer?.querySelector('.palMe');
    for (const [name, el] of [['설정 판', root.querySelector('.wtBox')], ['설정 단추', open], ['벽 친구', root.querySelector('.wtPal')], ['안내 친구', friend]]) {
      if (!shown(el)) continue;
      const a = box(el), w = Math.min(a.r, p.r) - Math.max(a.l, p.l), v = Math.min(a.b, p.b) - Math.max(a.t, p.t);
      if (w > 0.5 && v > 0.5) seen.covers.push(seen.step + ': ' + name + ' ' + Math.round(w * v) + 'px²');
    }
  };
  const tick = document.createElement('i');
  tick.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none';
  document.body.append(tick);
  let odd = false;
  const beat = () => { requestAnimationFrame(beat); odd = !odd; tick.style.width = odd ? '2px' : '1px'; };
  requestAnimationFrame(beat);
  new ResizeObserver(look).observe(tick);
  // 넘기고, 카드가 가운데로 움직이기 시작하면 바로 그 카드를 눌러 튼다.
  window.__flip = (i, step) => new Promise((done) => {
    seen.step = step; seen.still = 0;
    TreePage.show(TreePage.tree.moments[i].momentKey);
    let n = 0;
    const press = () => {
      if (++n < 2) { requestAnimationFrame(press); return; }
      const m = wall().querySelector('.node.selected'), b = m.getBoundingClientRect();
      const o = { bubbles: true, composed: true, pointerId: 1, button: 0, pointerType: 'touch', clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 };
      m.dispatchEvent(new PointerEvent('pointerdown', o)); m.dispatchEvent(new PointerEvent('pointerup', o));
      done();
    };
    requestAnimationFrame(press);
  });
};

for (const [width, height, panel] of [[360, 740, false], [390, 844, false], [740, 360, true]]) {
  const what = width + '×' + height + (panel ? ' 설정을 연 채' : '');
  test('5.1 영상 벽: 카드가 움직이는 동안에도 설정과 안내 친구가 재생기를 덮지 않는다 — ' + what + ' 넘기고 바로 틀기 (보통 속도 · 1/12)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
    const server = await startV5Server({ root: SITE, people: [] });
    const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
    t.after(async () => { await browser.close(); await server.close(); });
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'no-preference', deviceScaleFactor: 1, isMobile: !panel, hasTouch: !panel });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.theme', 'light'); localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); localStorage.setItem('lt.wallTold', '1'); } catch { } });
    const p = await ctx.newPage(), errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    const key = await p.evaluate(async (moments) => {
      const { key } = await account.save({ name: '벽 덮임', skin: 'wall', moments });
      localStorage.setItem('lt72.grown', JSON.stringify({ [key]: moments.length }));
      return key;
    }, moments);
    if (width <= 760) await draftTree51(p, { guest: false, skin: 'wall', moments }); else await p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });      // 휴대폰 폭의 [전체 보기]는 심기 전 트리에 있다
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').lime && !!globalThis.Pal51?.layer?.isConnected, null, { timeout: 20000 });
    await p.evaluate(watchFrames);
    const wait = (fn, label, timeout = 20000) => p.waitForFunction(fn, null, { timeout }).catch(async (e) => { throw new Error(what + ' ' + label + ': ' + e.message + ' ' + JSON.stringify(await p.evaluate(() => window.__cover))); });
    const rest = (label) => wait(() => window.__cover.still >= 5, label + ' — 카드가 가운데에 와서 멈춤');
    const gear = () => p.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.wtOpen').click());
    await p.evaluate(() => document.getElementById('seeBig').click());
    await wait(() => document.getElementById('treePage').classList.contains('held') && TreePage.playing, '전체 보기 재생');
    await rest('전체 보기');
    assert.deepEqual(await p.evaluate(() => { const h = document.getElementById('treeShape').lime.el; const t = getComputedStyle(h.querySelector('.wallTune')); return [t.top, t.left]; }), ['0px', '0px'], '심기 전 전체 보기의 조절 칸 원점은 기존 위치와 같다');
    const cdp = await ctx.newCDPSession(p), runs = [];
    for (const slow of [1, 12]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
      const speed = slow === 1 ? '보통 속도' : '1/' + slow + ' 속도';
      await p.evaluate(() => { Object.assign(window.__cover, { frames: 0, player: 0, moving: 0, run: 0, covers: [], gears: 0 }); });
      for (const i of [5, 2, 4, 0, 3, 6]) {
        if (panel) { await gear(); await wait(() => !document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.wtBox').hidden, '설정 열림'); }
        await p.evaluate(({ i, step }) => window.__flip(i, step), { i, step: speed + ' ' + (i + 1) + '번째' });
        await wait('TreePage.at === ' + i, speed + ' 넘김');
        await rest(speed + ' ' + (i + 1) + '번째');
        assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.wtOpen')).visibility), 'visible', what + ' ' + speed + ' ' + (i + 1) + '번째: 멈추면 설정 단추가 보인다');
        // 설정을 연 채로는 판을 둘 자리가 없으면 재생기를 거두고 그림만 둔다: 재생기가 판과 함께 보이거나, 거두었으면 그림이 보인다.
        if (panel) {
          const end = await p.evaluate(() => { const r = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot, shows = (q) => !!r.querySelector(q)?.getClientRects().length; return { away: r.querySelector('.canvas').classList.contains('tuning'), player: shows('.slot iframe'), picture: shows('.node.selected .media img'), box: shows('.wtBox') }; });
          assert.ok(end.box && (end.away ? !end.player && end.picture : end.player), what + ' ' + speed + ' ' + (i + 1) + '번째: 판이 열려 있고 재생기나 그림이 보인다 ' + JSON.stringify(end));
        }
        if (panel) { await gear(); await wait(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.wtBox').hidden, '설정 닫힘'); }
      }
      const seen = await p.evaluate(() => window.__cover);
      console.log('COVER', JSON.stringify({ what, speed, frames: seen.frames, player: seen.player, moving: seen.moving, run: seen.run, gears: seen.gears, covers: seen.covers.length }));
      runs.push([speed, seen]);
    }
    for (const [speed, seen] of runs) {
      assert.ok(seen.run > 0, what + ' ' + speed + ': 카드가 움직인 장을 쟀다');
      if (!panel) assert.ok(seen.moving > 0, what + ' ' + speed + ': 재생기가 보인 채 움직인 장을 쟀다');
      assert.deepEqual([...new Set(seen.covers)], [], what + ' ' + speed + ': 재생기를 덮은 장 0');
    }
    assert.deepEqual(errors, [], what + ': 오류 0');
    await ctx.close();
  });
}
