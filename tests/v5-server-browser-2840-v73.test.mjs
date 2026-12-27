// #3063 v7.3 5.1 트리 보기: 기억조각상 · 영상 벽 · 아스트라 나무 넷.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { press51, draftTree51 } from './helpers/v5-server-2840-tree.mjs';
import {
  startV5Server, SITE, VIDEO, REQUIRE, MOMENTS,
  auditHitOwners, auditOverlapOwners, launchV5BrowserWithYouTubeFake
} from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openDev(browser, origin, { width = 390, reducedMotion = 'reduce', saveData = false, theme = 'light' } = {}) {
  const ctx = await browser.newContext({
    locale: 'ko-KR', viewport: { width, height: width <= 390 ? 844 : width <= 768 ? 1024 : 900 },
    reducedMotion, deviceScaleFactor: 1, isMobile: width <= 390, hasTouch: width <= 390
  });
  await ctx.addInitScript(({ theme, saveData }) => {
    try {
      localStorage.setItem('lt72.theme', theme);
      localStorage.setItem('lt72.lang', 'ko');
      localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } }));
      if (saveData) Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true }), configurable: true });
    } catch { }
  }, { theme, saveData });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 401/.test(m.text())) errors.push(m.text()); });      // 손님으로 여는 심기 전 트리는 회원 정보를 물어 401 을 받는다
  const go = (path) => p.goto(origin + path, { waitUntil: 'load' });
  await go('/auth/login?next=%2Fv5%2F');
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  return { ctx, p, errors, go };
}

const makeMoments = (n, { prefix = 'v73', vertical = -1, out = -1 } = {}) => Array.from({ length: n }, (_, i) => ({
  momentKey: prefix + '-moment-' + String(i + 1).padStart(5, '0'), id: VIDEO,
  start: 1 + i, hit: 2 + i, end: 9 + i, whole: false, out: i === out,
  note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: i === vertical, videoTitle: '영상 ' + (i + 1)
}));

async function saveTree(dev, name, skin, moments) {
  const key = await dev.p.evaluate(async ({ name, skin, moments }) => (await account.save({ name, skin, moments })).key, { name, skin, moments });
  await dev.p.evaluate(({ key, n }) => { try { const all = JSON.parse(localStorage.getItem('lt72.grown') || '{}'); all[key] = Math.max(all[key] || 0, n); localStorage.setItem('lt72.grown', JSON.stringify(all)); } catch { } }, { key, n: moments.length });
  (dev.saved ||= new Map()).set(key, { name, skin, moments });
  return key;
}
// 휴대폰 폭의 작은 판과 [전체 보기]는 심기 전 트리에 남아 있다. dev.draft 면 같은 순간을 심기 전 트리로 연다
async function openTree(dev, key) {
  if (dev.draft && dev.p.viewportSize().width <= 760) return draftTree51(dev.p, dev.saved.get(key));
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').lime, null, { timeout: 20000 });
  await dev.p.waitForTimeout(280);
}
const rootEval = (p, fn, arg) => p.evaluate(({ arg, fn }) => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; return (new Function('root', 'arg', 'return (' + fn + ')(root, arg)'))(root, arg); }, { arg, fn: fn.toString() });

const treeInfo = (p) => p.evaluate(() => {
  const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
  const live = root.querySelector('.live'), slot = root.querySelector('.slot');
  const ps = (window.__yt?.players || []).filter((x) => !x.destroyed);
  return {
    at: TreePage.at, playing: TreePage.playing,
    held: document.getElementById('treePage').classList.contains('held'),
    bigStage: document.getElementById('treePage').classList.contains('bigStage'),
    players: ps.length, muted: ps.map((x) => (x.opts.playerVars || {}).mute),
    states: ps.map((x) => x.state),
    inLive: !!(live && ps.some((x) => live.contains(x.iframe))),
    inSlot: !!(slot && ps.some((x) => slot.contains(x.iframe))),
    inSee: ps.some((x) => document.getElementById('seeSlot')?.contains(x.iframe)),
    shape: root.querySelector('.shape')?.className || '',
    nodes: root.querySelectorAll('.node').length, stops: root.querySelectorAll('.stop').length,
    field: root.querySelector('.field.ast')?.className || '',
    chips: [...root.querySelectorAll('.variant button')].map((b) => [b.dataset.type ?? b.dataset.tone, b.textContent, b.getAttribute('aria-pressed')]),
    err: window.__err || null
  };
});
const until = (p, fn, arg, label, timeout = 8000) => p.waitForFunction(fn, arg, { timeout }).catch((e) => { throw new Error((label || 'wait') + ': ' + e.message); });

async function centerOf(p, sel, nth = 0) {
  const r = await p.evaluate(({ sel, nth }) => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    const els = [...root.querySelectorAll(sel)];
    const el = els[nth];
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height };
  }, { sel, nth });
  assert.ok(r && r.w > 0 && r.h > 0, '누를 곳을 찾음 ' + sel + '#' + nth);
  return r;
}
// 움직이는 것의 자리는 정한 시간만 기다려 재지 않는다: 이어진 아홉 장 동안 자리가 바뀌지 않을 때까지 본다. 끝내 멈추지 않으면 떨어진다.
// 영상 벽(center)은 고른 카드가 판의 가운데에 온 것까지 본다. 벽은 멈춘 뒤에도 천천히 돌므로 한 장에 1px 미만은 멈춘 것으로 친다.
async function still(p, sel, label, { nth = 0, center = false, timeout = 15000 } = {}) {
  await p.evaluate(() => { window.__still = null; });
  await until(p, ({ sel, nth, center }) => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot, el = root.querySelectorAll(sel)[nth], area = root.querySelector('.canvas');
    if (!el) return false;
    const b = el.getBoundingClientRect(), was = window.__still, now = [b.left, b.top, b.width, b.height];
    let near = true;
    if (center) {
      const c = area.getBoundingClientRect(), y = area.classList.contains('tight') ? 0.6 : 0.5;
      near = Math.hypot(b.left + b.width / 2 - c.left - c.width / 2, b.top + b.height / 2 - c.top - c.height * y) < Math.max(40, Math.min(c.width, c.height) * 0.08);
    }
    const same = near && !!was && now.every((v, i) => Math.abs(v - was.at[i]) < 1);
    window.__still = { at: now, n: same ? was.n + 1 : 0 };
    return window.__still.n >= 9;
  }, { sel, nth, center }, label + ': 자리가 멈춤', timeout);
}
const wallRest = (p, label) => still(p, '.node.selected .media', label, { center: true });
const wallStill = (p, label) => still(p, '.node.selected .media', label);
async function clickTree(p, sel, nth = 0) {
  await p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center' }));
  await still(p, sel, '누르기 전 ' + sel, { nth });
  const r = await centerOf(p, sel, nth);
  await p.mouse.click(r.x, r.y);
  return r;
}
const clickShadowButton = (p, sel, fnFilter = null) => p.evaluate(({ sel, fnFilter }) => {
  const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
  const list = [...root.querySelectorAll(sel)];
  const el = fnFilter ? list.find((b) => (new Function('b', 'return (' + fnFilter + ')(b)'))(b)) : list[0];
  if (!el) throw new Error('없음 ' + sel);
  el.click();
}, { sel, fnFilter: fnFilter ? fnFilter.toString() : null });

async function cleanTree(dev, label, within = '#treeShape') {
  const a = await dev.p.evaluate(auditOverlapOwners, { within });
  const b = await dev.p.evaluate(auditHitOwners, { within });
  assert.deepEqual(a.padSteal.map((x) => x.name), [], label + ': 투명 누름 칸이 이웃을 덮지 않는다');
  assert.deepEqual(a.blocked.map((x) => x.name), [], label + ': 다른 것이 누름을 가로채지 않는다');
  assert.deepEqual(a.unreachable, [], label + ': 모든 단추가 눌린다');
  assert.deepEqual(a.smallFront, [], label + ': 앞에 놓인 단추 누름 칸 44px');
  assert.deepEqual(b.small, [], label + ': 누름 칸 44px 미만 0');
  assert.ok(b.overflowX <= 1, label + ': 가로 넘침 0 (' + b.overflowX + ')');
}

async function serverLooks(p, key) {
  return p.evaluate(async (k) => {
    const r = await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k));
    return r.ok ? (await r.json()).extras?.looks || null : { status: r.status };
  }, key);
}
async function waitLooks(p, key, want, label) {
  let got = null;
  for (let i = 0; i < 40; i += 1) {
    got = await serverLooks(p, key);
    if (got && Object.entries(want).every(([k, v]) => got[k] === v)) return got;
    await sleep(150);
  }
  throw new Error((label || 'looks') + ': 서버 looks ' + JSON.stringify(got) + ' != ' + JSON.stringify(want));
}

async function setSkinViaMenu(p, name) {
  if (await p.evaluate(() => document.getElementById('shapeMenu').hidden)) {
    await press51(p, '#seeShape');
    await p.waitForFunction(() => !document.getElementById('shapeMenu').hidden, null, { timeout: 5000 });
    await p.waitForTimeout(150);
  }
  await p.locator('#shapeMenu button', { hasText: new RegExp('^' + name + '$') }).first().click();
  await p.waitForTimeout(300);
}

// ---------- 1. 조각상 ----------
test('#3063 v7.3 5.1 기억조각상: 넘기기는 틀지 않고 눌러야 재생 · 7개·세로 영상·전체 보기 (360·390·768·1366)', { skip: REQUIRE ? false : skip, timeout: 220000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [360, 390, 768, 1366]) {
    const dev = await openDev(browser, server.origin, { width, reducedMotion: 'reduce' }); dev.draft = true;
    const key = await saveTree(dev, '조각상 7 ' + width, 'statue', makeMoments(7, { prefix: 'st7', vertical: 2, out: 4 }));
    await openTree(dev, key);
    let s = await treeInfo(dev.p);
    assert.equal(s.stops, 7, width + ': 레일 점 7개');
    assert.equal(s.players, 0, width + ': 들어오면 틀지 않는다');
    assert.equal(s.playing, false, width + ': 들어오면 멈춰 있다');
    const shape = await rootEval(dev.p, (root) => ({ cls: root.querySelector('.shape')?.className, round: root.querySelector('.canvas')?.classList.contains('round'), stop: (() => { const i = root.querySelector('.stop i'); const r = i.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })() }));
    assert.match(shape.cls, /shape statue small/, width + ': 작은 화면 조각상');
    assert.equal(shape.round, true, width + ': 작은 화면은 둥근 액자');
    assert.ok(shape.stop[0] <= 14 && shape.stop[0] >= 6, width + ': 점은 감정 색 점 크기 ' + shape.stop);
    assert.ok(await rootEval(dev.p, (root) => { const c = root.querySelector('.canvas').getBoundingClientRect(), n = root.querySelector('.scene.active .note').getBoundingClientRect(), cs = getComputedStyle(root.querySelector('.scene.active .note')); return cs.visibility !== 'hidden' && n.width > 0 && n.top >= c.top - 1 && n.bottom <= c.bottom - 1; }), width + ': 작은 화면 이름표가 캔버스 안에 보인다');
    // 레일 점은 넘기기만 한다.
    await rootEval(dev.p, (root) => root.querySelector('.stop[data-i="2"]').click());
    await until(dev.p, () => TreePage.at === 2, null, width + ' 점 넘기기', 4000);
    await dev.p.waitForTimeout(350);
    s = await treeInfo(dev.p);
    assert.equal(s.players, 0, width + ': 점으로 넘기면 틀지 않는다');
    assert.equal(s.playing, false, width + ': 점으로 넘긴 뒤 멈춰 있다');
    if (width === 390 || width === 1366) await cleanTree(dev, width + ' 조각상 작게');
    // 전체 보기: 들어와도 저절로 틀지 않고, 휠은 넘기기만, 장면을 눌러야 튼다. 이 기기는 움직임을 줄였다 — 움직임을 줄이지 않은 컴퓨터 화면에서는 저절로 소리 없이 돈다(tests/v5-server-browser-2840-seat.test.mjs 의 59-2).
    await press51(dev.p, '#seeBig');
    await until(dev.p, () => document.getElementById('treePage').classList.contains('held'), null, width + ' 전체 보기', 5000);
    await dev.p.waitForTimeout(700);
    s = await treeInfo(dev.p);
    assert.equal(s.players, 0, width + ': 전체 보기에서 저절로 틀지 않는다(움직임 줄임)');
    assert.equal(s.playing, false, width + ': 전체 보기에서 멈춰 있다');
    await dev.p.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; const c = root.querySelector('.canvas'); for (let k = 0; k < 2; k += 1) c.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true, cancelable: true })); });
    await until(dev.p, () => TreePage.at === 3, null, width + ' 휠 넘기기', 5000);
    await dev.p.waitForTimeout(350);
    s = await treeInfo(dev.p);
    assert.equal(s.players, 0, width + ': 휠로 넘기면 틀지 않는다');
    assert.equal(s.playing, false, width + ': 휠로 넘긴 뒤 멈춰 있다');
    // 세로 영상을 고르고 장면을 누르면 튼다.
    await dev.p.evaluate(() => TreePage.show(TreePage.tree.moments[2].momentKey));
    await until(dev.p, () => TreePage.at === 2, null, width + ' 세로 순간 이동', 4000);
    await dev.p.waitForTimeout(450);
    s = await treeInfo(dev.p);
    assert.equal(s.playing, false, width + ': 세로 순간으로 넘겨도 틀지 않는다');
    await still(dev.p, '.scene.active .film', width + ' 세로 액자');
    await still(dev.p, '.scene.active .note', width + ' 이름표');
    const film = await centerOf(dev.p, '.scene.active .film');
    assert.ok(film.h > film.w, width + ': 세로 영상은 액자가 세로로 길다 ' + Math.round(film.w) + 'x' + Math.round(film.h));
    const fit = await rootEval(dev.p, (root) => {
      const c = root.querySelector('.canvas').getBoundingClientRect(), f = root.querySelector('.scene.active .film').getBoundingClientRect(), note = root.querySelector('.scene.active .note').getBoundingClientRect(), cs = getComputedStyle(root.querySelector('.scene.active .note'));
      return { film: [f.top - c.top, c.bottom - f.bottom], note: [note.top - c.top, c.bottom - note.bottom], visible: cs.visibility !== 'hidden' && cs.display !== 'none' && note.width > 0 };
    });
    assert.ok(fit.film[0] >= -1 && fit.film[1] >= -1, width + ': 전체 보기 세로 영상이 캔버스 안에 들어온다 ' + fit.film);
    assert.ok(fit.visible && fit.note[0] >= -1 && fit.note[1] >= -1, width + ': 전체 보기 이름표가 캔버스 안에 보인다 ' + fit.note);
    await clickTree(dev.p, '.scene.active .film');
    await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, width + ' 장면 클릭 재생', 8000);
    await dev.p.waitForTimeout(350);
    s = await treeInfo(dev.p);
    assert.equal(s.players, 1, width + ': 장면을 누르면 재생기 하나');
    assert.equal(s.playing, true, width + ': 장면을 누르면 튼다');
    assert.ok(s.inLive || s.inSlot, width + ': 전체 보기 재생기가 조각상 안에 있다');
    if (width === 390 || width === 1366) await cleanTree(dev, width + ' 조각상 전체');
    assert.deepEqual(dev.errors, [], width + ': 조각상 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3063 v7.3 5.1 기억조각상: 순간 1개·30개·200개에서 점과 넘기기 (390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await openDev(browser, server.origin, { width: 390, reducedMotion: 'reduce' }); dev.draft = true;
  for (const n of [1, 30, 200]) {
    const key = await saveTree(dev, '조각상 ' + n, 'statue', makeMoments(n, { prefix: 'stc' + n }));
    await openTree(dev, key);
    let s = await treeInfo(dev.p);
    assert.equal(s.stops, n, n + '개: 레일 점 ' + n + '개');
    assert.equal(s.players, 0, n + '개: 들어오면 틀지 않는다');
    if (n > 1) {
      await dev.p.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; const c = root.querySelector('.canvas'); for (let k = 0; k < 2; k += 1) c.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true, cancelable: true })); });
      await until(dev.p, () => TreePage.at === 1, null, n + '개 휠', 5000);
      s = await treeInfo(dev.p);
      assert.equal(s.playing, false, n + '개: 넘기기만 한다');
      assert.equal(s.players, 0, n + '개: 넘길 때 재생기 0');
    } else {
      await dev.p.evaluate(() => { const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot; const c = root.querySelector('.canvas'); c.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true, cancelable: true })); });
      await dev.p.waitForTimeout(300);
      assert.equal(await dev.p.evaluate(() => TreePage.at), 0, '1개: 넘겨도 그대로');
    }
    await press51(dev.p, '#seeBig');
    await until(dev.p, () => document.getElementById('treePage').classList.contains('held'), null, n + '개 전체', 5000);
    await dev.p.waitForTimeout(n === 200 ? 800 : 500);
    s = await treeInfo(dev.p);
    assert.equal(s.playing, false, n + '개: 전체 보기에서 저절로 틀지 않는다');
    assert.equal(s.players, 0, n + '개: 전체 보기 재생기 0');
    if (n === 1) {
      await clickTree(dev.p, '.scene.active .film');
      await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, '1개 클릭 재생', 8000);
    }
    await press51(dev.p, '#seeBig');
    await dev.p.waitForTimeout(200);
  }
  assert.deepEqual(dev.errors, [], '조각상 개수 화면 오류 0');
  await dev.ctx.close();
});

// ---------- 2. 영상 벽 ----------
test('#3063 v7.3 5.1 영상 벽: 저절로 재생(소리 없이·하나)·⚙ 설정·세로 영상·화면 밖·창 열림 정지 (390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const dev = await openDev(browser, server.origin, { width, reducedMotion: 'no-preference' }); dev.draft = true;
    const key = await saveTree(dev, '벽 7 ' + width, 'wall', makeMoments(7, { prefix: 'wl7', vertical: 2 }));
    await openTree(dev, key);
    let s = await treeInfo(dev.p);
    assert.ok(s.shape.includes('shape wall') && s.shape.includes('small'), width + ': 작은 화면 영상 벽 ' + s.shape);
    assert.equal(s.nodes, 7, width + ': 카드 7장');
    assert.equal(s.players, 0, width + ': 작은 화면에서는 틀지 않는다');
    const tune = await rootEval(dev.p, (root) => { const hit = (x) => { const r = x.getBoundingClientRect(), a = getComputedStyle(x, '::after'), o = (v) => a.content === 'none' ? 0 : Math.max(0, -parseFloat(v) || 0); return [Math.round(r.width + o(a.left) + o(a.right)), Math.round(r.height + o(a.top) + o(a.bottom))]; }; const [w, h] = hit(root.querySelector('.wtOpen')); return { w, h, hidden: root.querySelector('.wtBox').hidden }; });      // 보이지 않는 누름 칸까지
    assert.deepEqual([tune.w >= 44, tune.h >= 44, tune.hidden], [true, true, true], width + ': ⚙ 단추 44px, 설정 칸은 닫혀 있다');
    // 전체 보기: 저절로 소리 없이 하나만, 재생기 위에 아무것도 없다.
    await press51(dev.p, '#seeBig');
    await until(dev.p, () => document.getElementById('treePage').classList.contains('held'), null, width + ' 벽 전체', 5000);
    await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, width + ' 벽 자동재생', 8000);
    await wallRest(dev.p, width + ' 벽 자동재생');
    s = await treeInfo(dev.p);
    assert.equal(s.players, 1, width + ': 전체 보기 자동 재생기는 하나');
    assert.deepEqual(s.muted, [1], width + ': 소리 없이 시작한다');
    assert.equal(s.inSlot, true, width + ': 재생기는 고른 카드 안에 있다');
    assert.equal(await dev.p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length), 1, width + ': 살아 있는 재생기 하나');
    const top = await dev.p.evaluate(() => {
      const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
      const slot = root.querySelector('.slot'), b = slot.getBoundingClientRect();
      const el = root.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { ok: el === slot || slot.contains(el), tag: el?.tagName, inView: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth };
    });
    assert.equal(top.ok, true, width + ': 재생기 위에 아무것도 올라앉지 않는다 (' + top.tag + ')');
    assert.equal(top.inView, true, width + ': 재생기가 화면 안에 있다');
    // ⚙ 설정: 열고, 바탕색·모양·값을 바꾼다.
    await rootEval(dev.p, (root) => root.querySelector('.wtOpen').click());
    await dev.p.waitForTimeout(120);
    const box = await rootEval(dev.p, (root) => {
      const hit = (x) => { const r = x.getBoundingClientRect(), a = getComputedStyle(x, '::after'), o = (v) => a.content === 'none' ? 0 : Math.max(0, -parseFloat(v) || 0); return [Math.round(r.width + o(a.left) + o(a.right)), Math.round(r.height + o(a.top) + o(a.bottom))]; };
      const b = root.querySelector('.wtBox'), bg = root.querySelectorAll('.wtBgs button'), sh = root.querySelectorAll('[data-shape]');
      return { hidden: b.hidden, bgs: [...bg].map(hit), shapes: [...sh].map(hit), before: root.querySelector('.canvas').style.background };
    });
    assert.equal(box.hidden, false, width + ': ⚙ 를 누르면 설정이 열린다');
    assert.ok(box.bgs.length >= 4 && box.bgs.every(([w, h]) => w >= 44 && h >= 44), width + ': 바탕색 단추 44px ' + JSON.stringify(box.bgs.slice(0, 4)));
    assert.ok(box.shapes.length === 3 && box.shapes.every(([w, h]) => w >= 44 && h >= 44), width + ': 카드 모양 단추 44px');
    await rootEval(dev.p, (root) => { root.querySelector('[data-bg="1"]').click(); root.querySelector('[data-shape="2"]').click(); const inp = root.querySelector('input[data-k="speed"]'); inp.value = '0'; inp.dispatchEvent(new Event('input', { bubbles: true })); });
    await dev.p.waitForTimeout(150);
    const changed = await rootEval(dev.p, (root) => ({ bg: root.querySelector('.canvas').style.background, set: JSON.parse(localStorage.getItem('lt.wallSet') || '{}') }));
    assert.notEqual(changed.bg, box.before, width + ': 바탕색이 바뀐다');
    assert.deepEqual([changed.set.bg, changed.set.shape, changed.set.speed], [1, 2, 0], width + ': 고른 설정을 기억한다');
    await rootEval(dev.p, (root) => root.querySelector('.wtOpen').click());
    await dev.p.waitForTimeout(100);
    // 세로 영상으로 넘겨 고른 카드를 누르면 세로 카드에서 이어 튼다.
    const vertKey = await dev.p.evaluate(() => TreePage.tree.moments[2].momentKey);
    await dev.p.evaluate((k) => TreePage.show(k), vertKey);
    await until(dev.p, () => TreePage.at === 2, null, width + ' 벽 세로 순간', 5000);
    await dev.p.waitForTimeout(400);
    s = await treeInfo(dev.p);
    assert.equal(s.playing, false, width + ': 카드로 넘기면 틀지 않는다');
    await clickTree(dev.p, '.node.selected .media');
    await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, width + ' 벽 카드 클릭 재생', 8000);
    await wallRest(dev.p, width + ' 벽 카드 클릭 재생');
    s = await treeInfo(dev.p);
    assert.equal(s.playing, true, width + ': 카드를 누르면 그 순간이 튼다');
    assert.equal(s.players, 1, width + ': 카드를 바꿔도 재생기는 하나');
    assert.deepEqual(s.muted, [1], width + ': 조용히 이어 튼다');
    const media = await centerOf(dev.p, '.node.selected .media');
    assert.ok(media.h > media.w, width + ': 세로 영상은 카드도 세로로 길다 ' + Math.round(media.w) + 'x' + Math.round(media.h));
    const slotRect = await dev.p.evaluate(() => { const r = document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.slot').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    assert.ok(slotRect.h > slotRect.w, width + ': 세로 영상 재생기 칸도 세로 ' + Math.round(slotRect.w) + 'x' + Math.round(slotRect.h));
    // 카드 수를 바꿔 다시 그려도 재생기는 하나 그대로다.
    await rootEval(dev.p, (root) => { const inp = root.querySelector('input[data-k="count"]'); inp.value = '9'; inp.dispatchEvent(new Event('input', { bubbles: true })); });
    await dev.p.waitForTimeout(650);
    s = await treeInfo(dev.p);
    assert.equal(s.nodes, 9, width + ': 카드 수를 9로 바꾸면 9장');
    assert.equal(s.players, 1, width + ': 카드 수를 바꿔도 재생기 하나');
    assert.equal(s.playing, true, width + ': 카드 수를 바꿔도 이어 튼다');
    assert.equal(s.inSlot, true, width + ': 재생기가 새 카드 자리에 앉는다');
    // 창이 열려 있으면 멈추고, 닫으면 다시 튼다.
    await dev.p.evaluate(() => { const d = document.createElement('dialog'); d.id = 'v73Dlg'; document.body.append(d); d.showModal(); });
    await until(dev.p, () => !TreePage.playing, null, width + ' 창 열림 멈춤', 4000);
    s = await treeInfo(dev.p);
    assert.deepEqual([s.players, s.states], [1, [2]], width + ': 창이 열리면 재생기 하나를 멈춰 둔다');
    await dev.p.evaluate(() => { const d = document.getElementById('v73Dlg'); d.close(); d.remove(); });
    await until(dev.p, () => TreePage.playing, null, width + ' 창 닫힘 재생', 4000);
    s = await treeInfo(dev.p);
    assert.deepEqual([s.players, s.states], [1, [1]], width + ': 창을 닫으면 이어 튼다');
    // 화면 밖으로 나가면 멈추고, 돌아오면 다시 튼다.
    await dev.p.evaluate(() => { const slot = document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.slot'); slot.style.cssText = 'position:fixed;left:-2000px;top:0;width:10px;height:10px'; });
    await until(dev.p, () => !TreePage.playing, null, width + ' 화면 밖 멈춤', 4000);
    s = await treeInfo(dev.p);
    assert.deepEqual([s.players, s.states], [1, [2]], width + ': 화면 밖이면 멈춘다');
    await dev.p.evaluate(() => { document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.slot').style.cssText = ''; });
    await until(dev.p, () => TreePage.playing, null, width + ' 화면 복귀 재생', 4000);
    s = await treeInfo(dev.p);
    assert.deepEqual([s.players, s.states], [1, [1]], width + ': 화면 안으로 돌아오면 이어 튼다');
    assert.deepEqual(dev.errors, [], width + ': 영상 벽 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3063 v7.3 5.1 영상 벽: 설정 판·⚙·안내 친구가 재생기와 겹치지 않는다 (360·390·768·1366·740×360, 작은 보기·전체 보기·세로)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [width, height, label] of [[360, 740, '360'], [390, 844, '390'], [768, 1024, '768'], [1366, 900, '1366'], [740, 360, '740x360']]) {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'no-preference', deviceScaleFactor: 1, isMobile: width <= 390, hasTouch: width <= 390 });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.theme', 'light'); localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); localStorage.setItem('lt.wallTold', '1'); } catch { } });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error' && !/status of 401/.test(m.text())) errors.push(m.text()); });      // 손님으로 여는 심기 전 트리는 회원 정보를 물어 401 을 받는다
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    const key = await p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'wall', moments })).key, { name: '벽 겹침 ' + label, moments: makeMoments(7, { prefix: 'wf' + label, vertical: 2 }) });
    await p.evaluate(({ key, n }) => { try { const all = JSON.parse(localStorage.getItem('lt72.grown') || '{}'); all[key] = Math.max(all[key] || 0, n); localStorage.setItem('lt72.grown', JSON.stringify(all)); } catch { } }, { key, n: 7 });
    if (width <= 760) await draftTree51(p, { skin: 'wall', moments: makeMoments(7, { prefix: 'wf' + label, vertical: 2 }) }); else await p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').lime && !!globalThis.Pal51?.layer?.isConnected, null, { timeout: 20000 });
    await p.waitForTimeout(900);
    const clickGear = () => p.evaluate(() => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.wtOpen').click());
    const readInfo = (tag) => p.evaluate(({ tag }) => {
      const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
      const area = root.querySelector('.canvas');
      const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
      const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
      const ov = (a, b) => a && b ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) : 0;
      const open = root.querySelector('.wtOpen'), pal = Pal51.layer?.hidden ? null : Pal51.layer?.querySelector('.palMe'), wb = root.querySelector('.wtBox'), sel = root.querySelector('.node.selected .media'), slot = root.querySelector('.slot'), frame = slot?.querySelector('iframe'), img = sel?.querySelector('img');
      const player = shown(frame) ? frame : shown(slot) ? slot : null;
      const cr = box(area), or = box(open), pr = shown(pal) ? box(pal) : null, br = shown(wb) ? box(wb) : null, selr = box(sel), pl = box(player), ir = shown(img) ? box(img) : null;
      const ps = (window.__yt?.players || []).filter((x) => !x.destroyed);
      return {
        tag, tuning: area.classList.contains('tuning'), canvas: cr, open: or, pal: pr, box: br, sel: selr, player: pl, imgShown: shown(img), img: ir,
        openSel: ov(or, selr), palSel: ov(pr, selr), boxSel: ov(br, selr), openPlayer: ov(or, pl), palPlayer: ov(pr, pl), boxPlayer: ov(br, pl), boxOpenOver: ov(br, or),
        boxInside: br && cr ? br.l >= cr.l - 1 && br.t >= cr.t - 1 && br.r <= cr.r + 1 && br.b <= cr.b + 1 : true,
        slotDisplay: slot ? getComputedStyle(slot).display : 'none', shownPlayer: !!player,
        players: ps.length, states: ps.map((x) => x.state), playing: TreePage.playing, time: ps[0]?.getCurrentTime?.() || 0,
        labels: [...root.querySelectorAll('.wtBox label span')].map((x) => x.textContent), bgs: [...root.querySelectorAll('.wtBgs button')].map((x) => x.getAttribute('aria-label')), shapes: [...root.querySelectorAll('[data-shape]')].map((x) => x.textContent)
      };
    }, { tag });
    const labelsOk = (x, tag) => {
      assert.deepEqual(x.labels, ['카드 간격', '도는 속도', '퍼짐', '카드 수', '모서리', '밝기'], tag + ': 설정 글은 ko.js 에 있다');
      assert.deepEqual(x.bgs, ['밤', '흰색', '하늘', '모래', '장미', '민트', '자두', '깊은 바다'], tag + ': 바탕색 이름은 ko.js 에 있다');
      assert.deepEqual(x.shapes, ['가로', '정사각', '세로'], tag + ': 카드 모양 이름은 ko.js 에 있다');
    };
    const clickPlayAgain = async () => {
      await p.evaluate(() => { const ps = (window.__yt?.players || []).filter((x) => !x.destroyed); if (ps[0]) ps[0].playVideo(); });
      await until(p, () => TreePage.playing, null, label + ' 닫은 뒤 다시 재생', 4000);
      await p.waitForTimeout(300);
    };
    // 작은 보기: 닫힘·열림에서 ⚙·안내 친구·설정 판이 고른 카드(재생기 자리)와 겹치지 않는다.
    await wallStill(p, label + ' small-closed');
    let x = await readInfo('small-closed');
    assert.deepEqual([x.box === null, x.openSel, x.palPlayer], [true, 0, 0], label + ' 작은 닫힘: ⚙·안내 친구 겹침 0');
    assert.ok(x.pal, label + ' 작은 닫힘: 안내 친구가 보인다');
    await clickGear(); await wallStill(p, label + ' small-open');
    x = await readInfo('small-open');
    assert.deepEqual([x.openSel, x.palPlayer, x.boxSel, x.boxOpenOver, x.boxInside], [0, 0, 0, 0, true], label + ' 작은 열림: 설정 판·⚙·안내 친구 겹침 0');
    assert.ok(x.box, label + ' 작은 열림: 설정 판이 보인다');
    labelsOk(x, label + ' 작은 열림');
    await clickGear(); await wallStill(p, label + ' small-reclosed');
    x = await readInfo('small-reclosed');
    assert.deepEqual([x.box === null, x.openSel, x.palPlayer], [true, 0, 0], label + ' 작은 닫힘 다시: 겹침 0');
    // 세로 영상 + 작은 보기
    const vertKey = await p.evaluate(() => TreePage.tree.moments[2].momentKey);
    await p.evaluate((k) => TreePage.show(k), vertKey);
    await until(p, () => TreePage.at === 2, null, label + ' 세로 순간', 4000);
    await wallRest(p, label + ' 세로 순간');
    x = await readInfo('small-vert-closed');
    assert.deepEqual([x.openSel, x.palPlayer], [0, 0], label + ' 세로 작은 닫힘: 겹침 0');
    await clickGear(); await wallStill(p, label + ' small-vert-open');
    x = await readInfo('small-vert-open');
    assert.deepEqual([x.openSel, x.boxSel, x.boxOpenOver, x.boxInside], [0, 0, 0, true], label + ' 세로 작은 열림: 겹침 0');
    await clickGear(); await p.waitForTimeout(180);
    // 전체 보기 + 세로 영상: 재생기가 있으면 겹침 0, 자리가 없으면 재생기를 거두고 그림만 보인다.
    await press51(p, '#seeBig');
    await until(p, () => document.getElementById('treePage').classList.contains('held'), null, label + ' 전체 보기', 5000);
    await until(p, () => TreePage.playing && (window.__yt?.players || []).some((y) => !y.destroyed), null, label + ' 세로 자동재생', 8000);
    await wallRest(p, label + ' 세로 자동재생');
    x = await readInfo('full-vert-closed');
    assert.ok(x.shownPlayer && x.players === 1 && x.playing, label + ' 세로 전체 닫힘: 재생기 하나 재생 중');
    assert.deepEqual([x.openPlayer, x.palPlayer, x.box === null], [0, 0, true], label + ' 세로 전체 닫힘: ⚙·안내 친구 재생기 겹침 0');
    await clickGear(); await wallStill(p, label + ' full-vert-open');
    x = await readInfo('full-vert-open');
    assert.ok(x.box && x.boxInside && x.boxOpenOver === 0, label + ' 세로 전체 열림: 설정 판이 캔버스 안, ⚙와 겹침 0');
    labelsOk(x, label + ' 전체 열림');
    const fellBack = x.tuning;
    if (fellBack) {
      assert.deepEqual([x.slotDisplay, x.shownPlayer, x.players, x.playing, x.states[0], x.imgShown], ['none', false, 1, false, 2, true], label + ' 세로 전체 열림: 재생기를 거두고 그림을 둔다');
    } else {
      assert.ok(x.shownPlayer && x.players === 1, label + ' 세로 전체 열림: 재생기가 남는다');
      assert.equal(x.boxPlayer, 0, label + ' 세로 전체 열림: 설정 판과 재생기 겹침 0');
      assert.equal(x.openPlayer, 0, label + ' 세로 전체 열림: ⚙와 재생기 겹침 0');
      assert.equal(x.boxSel, 0, label + ' 세로 전체 열림: 고른 카드 그림과도 겹침 0');
    }
    assert.equal(x.openPlayer, 0, label + ' 세로 전체 열림: ⚙와 재생기 겹침 0');
    assert.equal(x.palPlayer, 0, label + ' 세로 전체 열림: 안내 친구와 재생기 겹침 0');
    const stopped = x.time;
    await clickGear(); await wallStill(p, label + ' full-vert-reclosed');
    x = await readInfo('full-vert-reclosed');
    assert.ok(x.box === null && x.shownPlayer && x.players === 1 && x.openPlayer === 0 && x.palPlayer === 0, label + ' 세로 전체 닫힘: 재생기 자리와 겹침 0');
    if (fellBack) {
      assert.ok(!x.playing && x.states[0] === 2 && Math.abs(x.time - stopped) < 0.05, label + ' 세로 전체 닫힘: 멈춘 곳 그대로');
      await clickPlayAgain();
      x = await readInfo('full-vert-resumed');
      assert.ok(x.playing && x.states[0] === 1 && x.players === 1 && x.time >= stopped - 0.05, label + ' 세로 전체 닫힘: 멈춘 곳에서 다시 튼다');
    }
    // 가로 영상도 전체 보기에서 같은 규칙이다.
    const firstKey = await p.evaluate(() => TreePage.tree.moments[0].momentKey);
    await p.evaluate((k) => TreePage.show(k), firstKey);
    await until(p, () => TreePage.at === 0, null, label + ' 첫 순간', 4000);
    await wallRest(p, label + ' 첫 순간');
    await clickTree(p, '.node.selected .media');
    await until(p, () => TreePage.playing && (window.__yt?.players || []).some((y) => !y.destroyed), null, label + ' 가로 클릭 재생', 8000);
    await wallRest(p, label + ' 가로 클릭 재생');
    x = await readInfo('full-flat-closed');
    assert.deepEqual([x.openPlayer, x.palPlayer, x.shownPlayer, x.players], [0, 0, true, 1], label + ' 가로 전체 닫힘: 재생기와 겹침 0');
    await clickGear(); await wallStill(p, label + ' full-flat-open');
    x = await readInfo('full-flat-open');
    assert.ok(x.box && x.boxInside && x.boxOpenOver === 0, label + ' 가로 전체 열림: 설정 판이 캔버스 안');
    if (x.tuning) {
      assert.deepEqual([x.slotDisplay, x.shownPlayer, x.players, x.playing, x.imgShown], ['none', false, 1, false, true], label + ' 가로 전체 열림: 재생기를 거두고 그림');
    } else {
      assert.ok(x.shownPlayer && x.boxPlayer === 0 && x.openPlayer === 0 && x.playing, label + ' 가로 전체 열림: 재생기와 겹침 0');
    }
    await clickGear(); await wallStill(p, label + ' full-flat-reclosed');
    x = await readInfo('full-flat-reclosed');
    assert.ok(x.box === null && x.shownPlayer && x.openPlayer === 0 && x.palPlayer === 0 && x.players === 1, label + ' 가로 전체 닫힘: 재생기 하나와 겹침 0');
    assert.deepEqual(errors, [], label + ': 영상 벽 겹침 시험 오류 0');
    await ctx.close();
  }
});

test('#3063 v7.3 5.1 영상 벽: 움직임 줄이기·데이터 절약에서는 저절로 틀지 않고 눌러야 튼다 (390·1366)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    for (const mode of ['reduce', 'saveData']) {
      const dev = await openDev(browser, server.origin, { width, reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference', saveData: mode === 'saveData' }); dev.draft = true;
      const key = await saveTree(dev, '벽 ' + mode + ' ' + width, 'wall', makeMoments(7, { prefix: 'wlm' }));
      await openTree(dev, key);
      await press51(dev.p, '#seeBig');
      await until(dev.p, () => document.getElementById('treePage').classList.contains('held'), null, width + ' ' + mode + ' 전체', 5000);
      await dev.p.waitForTimeout(1000);
      let s = await treeInfo(dev.p);
      assert.equal(s.playing, false, width + ' ' + mode + ': 저절로 틀지 않는다');
      assert.equal(s.players, 0, width + ' ' + mode + ': 재생기 0');
      await clickTree(dev.p, '.node.selected .media');
      await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, width + ' ' + mode + ' 클릭 재생', 8000);
      await dev.p.waitForTimeout(300);
      s = await treeInfo(dev.p);
      assert.equal(s.players, 1, width + ' ' + mode + ': 눌러야 재생기 하나');
      assert.equal(s.playing, true, width + ' ' + mode + ': 눌러야 튼다');
      assert.deepEqual(s.muted, [1], width + ' ' + mode + ': 눌러도 소리 없이 시작한다');
      assert.deepEqual(dev.errors, [], width + ' ' + mode + ': 오류 0');
      await dev.ctx.close();
    }
  }
});

test('#3063 v7.3 5.1 영상 벽: 순간 1개·30개·200개와 못 보는 영상 (390)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await openDev(browser, server.origin, { width: 390, reducedMotion: 'no-preference' }); dev.draft = true;
  // 1개·30개
  for (const n of [1, 30]) {
    const key = await saveTree(dev, '벽 ' + n, 'wall', makeMoments(n, { prefix: 'wlc' + n }));
    await openTree(dev, key);
    assert.equal((await treeInfo(dev.p)).nodes, n, n + '개: 작은 화면 카드 ' + n + '장');
    await press51(dev.p, '#seeBig');
    await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, n + '개 자동재생', 8000);
    await dev.p.waitForTimeout(250);
    const s = await treeInfo(dev.p);
    assert.deepEqual([s.nodes, s.players, s.muted, s.playing], [n === 1 ? 28 : n, 1, [1], true], n + '개: 카드 ' + (n === 1 ? 28 : n) + '장·재생기 하나·소리 없이 재생');
    await press51(dev.p, '#seeBig');
    await dev.p.waitForTimeout(180);
  }
  // 200개: 89장씩 돌며 고른 순간(150번째)이 있는 자리로 간다.
  const key200 = await saveTree(dev, '벽 200', 'wall', makeMoments(200, { prefix: 'wl200', vertical: 150 }));
  await openTree(dev, key200);
  assert.equal((await treeInfo(dev.p)).nodes, 89, '200개: 카드 89장까지');
  await press51(dev.p, '#seeBig');
  await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, '200개 자동재생', 8000);
  assert.equal((await treeInfo(dev.p)).nodes, 89, '200개: 전체 보기 카드 89장');
  const at150 = await dev.p.evaluate(() => TreePage.tree.moments[150].momentKey);
  await dev.p.evaluate((k) => TreePage.show(k), at150);
  await until(dev.p, () => TreePage.at === 150, null, '200개 150번째로 넘기기', 4000);
  await dev.p.waitForTimeout(450);
  let s = await treeInfo(dev.p);
  assert.equal(s.playing, false, '200개: 넘기기만 하면 멈춘다');
  const placed = await rootEval(dev.p, (root) => ({ sel: root.querySelector('.node.selected')?.dataset.i, count: root.querySelectorAll('.node').length }));
  assert.deepEqual(placed, { sel: '150', count: 89 }, '200개: 150번째 카드가 고른 자리에 있다');
  await clickTree(dev.p, '.node.selected .media');
  await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, '200개 클릭 재생', 8000);
  await wallRest(dev.p, '200개 클릭 재생');
  s = await treeInfo(dev.p);
  assert.deepEqual([s.at, s.players, s.muted, s.playing], [150, 1, [1], true], '200개: 150번째 세로 순간을 눌러 재생');
  const media = await centerOf(dev.p, '.node.selected .media');
  assert.ok(media.h > media.w, '200개: 150번째 세로 카드');
  // 못 보는 영상(out): 저절로 틀지 않고, 눌러도 재생기를 만들지 않는다.
  const keyOut = await saveTree(dev, '벽 out', 'wall', makeMoments(4, { prefix: 'wlout', out: 1 }));
  await openTree(dev, keyOut);
  await press51(dev.p, '#seeBig');
  await until(dev.p, () => TreePage.playing && (window.__yt?.players || []).some((x) => !x.destroyed), null, 'out 자동재생', 8000);
  const outKey = await dev.p.evaluate(() => TreePage.tree.moments[1].momentKey);
  await dev.p.evaluate((k) => TreePage.show(k), outKey);
  await until(dev.p, () => TreePage.at === 1, null, 'out 순간 이동', 4000);
  await dev.p.waitForTimeout(350);
  await clickTree(dev.p, '.node.selected .media');
  await dev.p.waitForTimeout(600);
  s = await treeInfo(dev.p);
  assert.equal(s.playing, false, '못 보는 순간: 눌러도 재생하지 않는다');
  assert.equal(await dev.p.evaluate(() => document.getElementById('seeOut').hidden), false, '못 보는 순간: 유튜브에서 보기 링크가 보인다');
  assert.deepEqual(dev.errors, [], '개수·못 보는 영상 오류 0');
  // 재생 실패(150): 안내를 띄우고 그 순간을 못 보는 순간으로 바꾼다.
  await dev.p.evaluate(() => { window.__yt.fail = true; window.__yt.failCode = 150; document.getElementById('toast').textContent = ''; });
  const badKey = await dev.p.evaluate(() => TreePage.tree.moments[2].momentKey);
  await dev.p.evaluate((k) => TreePage.show(k), badKey);
  await until(dev.p, () => TreePage.at === 2, null, '실패 순간 이동', 4000);
  await dev.p.waitForTimeout(350);
  await clickTree(dev.p, '.node.selected .media');
  await until(dev.p, () => TreePage.tree.moments[2].out === true && document.getElementById('toast').textContent.length > 0, null, '재생 실패 안내', 8000);
  s = await treeInfo(dev.p);
  assert.equal(s.playing, false, '재생 실패: 멈춘다');
  assert.equal(await dev.p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length), 0, '재생 실패: 재생기를 거둔다');
  assert.deepEqual(dev.errors, [], '재생 실패 화면 오류 0');
  await dev.ctx.close();
});

// ---------- 3. 아스트라 나무 넷 ----------
test('#3063 v7.3 5.1 나무 넷: 고르면 바로 바뀌고 기억한다 · 이미 고른 나무 그대로 · 전체 보기 (360·390·768·1366)', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [360, 390, 768, 1366]) {
    const dev = await openDev(browser, server.origin, { width, reducedMotion: 'reduce' });
    const key = await saveTree(dev, '아스트라 ' + width, 'love', makeMoments(7, { prefix: 'ast7', vertical: 2, out: 4 }));
    await openTree(dev, key);
    let s = await treeInfo(dev.p);
    assert.equal(s.field, 'field ast tone0 k0', width + ': 처음은 라임 나무');
    assert.equal(s.nodes, 7, width + ': 순간 7개가 모두 달린다');
    assert.deepEqual(s.chips.map((c) => c[1]), ['라임', '해', '꽃'], width + ': 나무 셋 고르기');
    // 해 · 꽃으로 바꾸고 서버에 남는다.
    await clickShadowButton(dev.p, '.variant button[data-type="1"]');
    await until(dev.p, () => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.field.ast')?.classList.contains('k1'), null, width + ' 해', 4000);
    await waitLooks(dev.p, key, { variety: 1 }, width + ' 해 저장');
    await clickShadowButton(dev.p, '.variant button[data-type="2"]');
    await until(dev.p, () => document.getElementById('treeShape').querySelector('.limeBox').shadowRoot.querySelector('.field.ast')?.classList.contains('k2'), null, width + ' 꽃', 4000);
    await waitLooks(dev.p, key, { variety: 2 }, width + ' 꽃 저장');
    s = await treeInfo(dev.p);
    assert.equal(s.field, 'field ast tone0 k2', width + ': 꽃 나무로 바뀐다');
    assert.deepEqual(s.chips.map((c) => c[0] + ':' + c[2]), ['0:false', '1:false', '2:true'], width + ': 고른 나무에 표시');
    // 꽃 나무(bloom): 순간마다 꽃 한 송이, 봄·저녁·하늘.
    await setSkinViaMenu(dev.p, '꽃 나무');
    await until(dev.p, () => {
      const root = document.getElementById('treeShape')?.querySelector('.limeBox')?.shadowRoot;
      return document.getElementById('treeShape')?.dataset.shape === 'bloom' && !!root?.querySelector('.field.ast.k3');
    }, null, width + ' 꽃 나무', 6000);
    s = await treeInfo(dev.p);
    assert.equal(s.field, 'field ast tone0 k3', width + ': 꽃 나무는 k3 봄');
    assert.deepEqual(s.chips.map((c) => c[1]), ['봄', '저녁', '하늘'], width + ': 꽃 나무 빛깔 셋');
    assert.equal(await rootEval(dev.p, (root) => root.querySelectorAll('.field.ast .bl').length), 7, width + ': 순간마다 꽃 한 송이');
    await clickShadowButton(dev.p, '.variant button[data-tone="1"]');
    await until(dev.p, () => document.getElementById('treeShape')?.querySelector('.limeBox')?.shadowRoot?.querySelector('.field.ast')?.classList.contains('tone1'), null, width + ' 저녁', 4000);
    await waitLooks(dev.p, key, { variety: 2, bloomTone: 1 }, width + ' 저녁 저장(나무 선택 유지)');
    // 다시 열어도 고른 나무 그대로, 다른 나무로 바꿔도 이미 고른 값이 남는다.
    await dev.p.reload({ waitUntil: 'load' });
    await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').lime, null, { timeout: 20000 });
    await dev.p.waitForTimeout(400);
    s = await treeInfo(dev.p);
    assert.equal(s.field, 'field ast tone1 k3', width + ': 다시 열어도 고른 꽃 나무(저녁)');
    await setSkinViaMenu(dev.p, '나무');
    await until(dev.p, () => document.getElementById('treeShape')?.dataset.shape === 'love' && !!document.getElementById('treeShape')?.querySelector('.limeBox')?.shadowRoot?.querySelector('.field.ast.k2'), null, width + ' 나무로 돌아오기', 6000);
    assert.equal((await serverLooks(dev.p, key)).variety, 2, width + ': 이미 고른 나무가 그대로 보인다');
    // 전체 보기(하늘 포함). 휴대폰은 늘 화면 가득이다
    if (width > 760) { await press51(dev.p, '#seeBig');
    await until(dev.p, () => document.getElementById('treePage').classList.contains('bigStage') || document.getElementById('treePage').classList.contains('held'), null, width + ' 나무 전체', 5000); }
    await dev.p.waitForTimeout(300);
    const full = await rootEval(dev.p, (root) => { const c = root.querySelector('.canvas'), f = root.querySelector('.field.ast'); return { ast: !!f, svgs: f ? f.querySelectorAll('svg').length : 0, sky: c.style.getPropertyValue('--sky'), bg: getComputedStyle(c).backgroundImage }; });
    assert.ok(full.ast && full.svgs === 2 && full.sky.includes('radial-gradient'), width + ': 전체 보기에도 아스트라 나무와 하늘');
    assert.deepEqual(dev.errors, [], width + ': 나무 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3063 v7.3 5.1 나무 넷: 순간 1개·30개·200개에서도 그려지고 고른 나무를 지킨다 (390)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await openDev(browser, server.origin, { width: 390, reducedMotion: 'reduce' });
  for (const [n, skin, wantField] of [[1, 'love', 'field ast tone0 k0'], [30, 'love', 'field ast tone0 k0'], [200, 'bloom', 'field ast tone0 k3']]) {
    const key = await saveTree(dev, '아스트라 ' + n, skin, makeMoments(n, { prefix: 'astc' + n, vertical: n > 2 ? 2 : 0, out: n > 3 ? 3 : -1 }));
    await openTree(dev, key);
    let s = await treeInfo(dev.p);
    assert.equal(s.field, wantField, n + '개: 아스트라 나무 ' + wantField);
    assert.equal(s.nodes, n === 200 ? 30 : n, n + '개: 한 쪽에 그리는 순간 수');
    if (n === 200) {
      const k150 = await dev.p.evaluate(() => TreePage.tree.moments[150].momentKey);
      await dev.p.evaluate((k) => TreePage.show(k), k150);
      await until(dev.p, () => TreePage.at === 150, null, '나무 200개 150번째', 5000);
      await dev.p.waitForTimeout(400);
      s = await treeInfo(dev.p);
      assert.equal(s.field, wantField, '200개: 150번째 쪽도 아스트라 나무');
      assert.equal(s.nodes, 30, '200개: 150번째 쪽 30개');
      assert.deepEqual(s.chips.map((c) => c[1]), ['봄', '저녁', '하늘'], '200개: 고른 나무 칩도 그대로');
    }
    assert.deepEqual(dev.errors, [], n + '개: 화면 오류 0');
  }
  // 이미 고른 나무가 저장된 트리(다른 기기처럼 처음 열어도 그대로 보인다).
  const keyOld = await saveTree(dev, '아스트라 저장', 'love', makeMoments(4, { prefix: 'astold' }));
  await dev.p.evaluate(async (k) => account.looks(k, { variety: 2, bloomTone: 1 }), keyOld);
  await openTree(dev, keyOld);
  assert.equal((await treeInfo(dev.p)).field, 'field ast tone0 k2', '저장된 꽃 나무가 처음부터 그대로 보인다');
  await setSkinViaMenu(dev.p, '꽃 나무');
  await until(dev.p, () => document.getElementById('treeShape')?.querySelector('.limeBox')?.shadowRoot?.querySelector('.field.ast')?.classList.contains('tone1'), null, '저장된 꽃 나무 빛깔', 6000);
  assert.deepEqual(dev.errors, [], '저장된 나무 화면 오류 0');
  await dev.ctx.close();
});

test('#3213 폭 761px 이상의 모양은 디자인 v7.12 와 같다: 느낌 색 · 이어진 덩굴 · 벚꽃의 이름과 꽃 · 축하 색, 760px 이하는 전과 같다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await openDev(browser, server.origin, { width: 1366, reducedMotion: 'reduce' }), { p } = dev;
  const feels = ['하트', '별', '물방울', '멋짐', '귀여움', ''];
  const make = (n, prefix) => makeMoments(n, { prefix }).map((m, i) => ({ ...m, shape: feels[i % 6] }));
  const mind = () => p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot; return { hubs: r.querySelectorAll('.hub').length, colors: [...new Set([...r.querySelectorAll('.leafy')].map((e) => e.dataset.k))].sort().join('') }; });
  await openTree(dev, await saveTree(dev, '느낌', 'mind', make(6, 'pcfeel')));
  await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.leafy'), null, '마인드맵', 6000);
  assert.deepEqual(await mind(), { hubs: 5, colors: '012345' }, '1366: 느낌마다 점과 가지의 색이 있고, 고르지 않은 순간은 따로다');
  await p.setViewportSize({ width: 760, height: 900 });
  await until(p, () => !document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.hub'), null, '760 으로 줄이면 전과 같다', 6000);
  await p.setViewportSize({ width: 1366, height: 900 });
  await until(p, () => document.querySelector('#treeShape .limeBox').shadowRoot.querySelectorAll('.hub').length === 5, null, '다시 넓히면 느낌 색이 돌아온다', 6000);
  await openTree(dev, await saveTree(dev, '덩굴', 'vine', make(6, 'pcvine')));
  await until(p, () => { const v = document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('path.vn'); return !!v && getComputedStyle(v).strokeDasharray === 'none'; }, null, '덩굴이 끝까지 이어진다', 6000);
  await dev.go('/v51/tree?t=' + encodeURIComponent(await saveTree(dev, '벚꽃', 'blossom', make(12, 'pcblos'))));      // 벚꽃은 그림자 칸을 쓰지 않는다
  await until(p, () => !!document.querySelector('#treeShape .sc-over')?.querySelector('path'), null, '꽃이 그림보다 앞에 있다', 6000);
  assert.deepEqual(await p.evaluate(() => [getComputedStyle(document.querySelector('#treeShape .sc-cap')).display, getComputedStyle(document.querySelector('#treeShape .sc-bud'), '::after').display]), ['none', 'none'], '작은 판에는 이름과 번호가 없다');
  await press51(p, '#seeBig');
  await until(p, () => document.getElementById('treePage').classList.contains('dark'), null, '벚꽃 전체 보기', 6000);
  assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('treeName')).color), 'rgb(255, 250, 242)', '어두운 전체 보기의 이름은 밝은 글자다');
  // 축하: 고르지 않은 순간을 설렘 색으로 칠하지 않는다.
  const has = await p.evaluate(async () => {
    const c = await Cheer.picture({ moments: [{ shape: '' }, { shape: '멋짐' }] }, 'heart', 2, ''), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
    return ['207,198,180', '195,163,255', '255,152,190'].map((k) => seen.has(k));
  });
  assert.deepEqual(has, [true, true, false], '고르지 않은 순간과 멋짐은 제 색이고 설렘 색은 없다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
  await dev.ctx.close();
});
