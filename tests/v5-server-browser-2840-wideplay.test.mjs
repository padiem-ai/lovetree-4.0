// #3281 5.1 넓은 화면의 새 기능 시험(1366x900 · 768x1024, 내 트리와 남의 트리):
// 가) 달력 제자리 재생과 순간 이동·화면 이탈 정리(그림책 첫 누름 결함은 따로 보고)
// 나) [크게] 메모 크게 읽기: 열기·앞뒤 넘기기·닫을 때 연 단추로 초점
// 다) LP [영상 크게]: 같은 순간·같은 재생 위치, 200px 이상·덮이지 않음
// 라) 그림책 [속마음만 읽기]: 한 줄씩 넘기기, 열린 채 뒤로 가면 창·타이머 정리
// 마) 움직임을 줄이지 않은 기기: 전체 보기 저절로 재생(소리 없음), 종이 넘기는 동안 다시 눌러도 건너뛰거나 겹치지 않음
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, page } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { open51, press51 } from './helpers/v5-server-2840-tree.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 120000 };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const frames = (p, n = 2) => p.evaluate((count) => new Promise((ok) => { let k = 0; const step = () => (++k >= count ? ok(true) : requestAnimationFrame(step)); requestAnimationFrame(step); }), n);
const lpVisible = (p) => until(p, () => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot, f = r?.querySelector('.lpSlot:not([hidden]) iframe'); if (!f) return false; const q = f.getBoundingClientRect(); return q.width >= 200 && q.height >= 200 && [.2, .5, .8].every((fx) => [.2, .5, .8].every((fy) => r.elementFromPoint(q.left + q.width * fx, q.top + q.height * fy) === f)); });
const inShape = (p, fn, arg) => p.evaluate(({ fn, arg }) => (new Function('r', 'arg', 'return (' + fn + ')(r, arg)'))(document.querySelector('#treeShape .limeBox').shadowRoot, arg), { fn: fn.toString(), arg });
const VIDEO = (i) => 'widePlay' + String(i + 1).padStart(3, '0');
const moments = (n, more = () => ({})) => Array.from({ length: n }, (_, i) => ({
  momentKey: 'wp-moment-' + String(i + 1).padStart(5, '0'),
  id: VIDEO(i), start: 10 + i * 20, hit: 12 + i * 20, end: 16 + i * 20,
  whole: false, out: false, note: '장면 ' + (i + 1), memo: '', shape: '하트', vertical: false,
  videoTitle: '영상 ' + (i + 1), at: Date.UTC(2026, 11, 2 + i * 3, 3), ...more(i)
}));
const playersIn = (p) => p.evaluate(() => (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm').map((x) => ({ video: x.video, state: x.state, quiet: x.quiet ?? !!x.opts?.playerVars?.mute })));

// 그림책·달력의 사진 자리 재생기(.bkSeat): 한 개이고, 200px 이상이고, 그 사진 가운데에 있고, 덮이지 않았는가.
const photoSeat = (p, sel) => p.evaluate((sel) => {
  const r = document.querySelector('#treeShape .limeBox')?.shadowRoot;
  const f = r?.querySelector('.bkSeat:not([hidden]) iframe');
  const all = (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm');
  if (!f) return { iframe: false, active: all.length, playing: all.filter((x) => x.state === 1).length, at: TreePage.at, flag: TreePage.playing };
  const q = f.getBoundingClientRect(), b = r.querySelector(sel)?.getBoundingClientRect(), top = r.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2), me = all.find((x) => x.iframe === f);
  return {
    iframe: true, active: all.length, playing: all.filter((x) => x.state === 1).length, video: f.dataset.video,
    w: Math.round(q.width), h: Math.round(q.height), big: q.width >= 200 && q.height >= 200,
    seen: getComputedStyle(f).visibility !== 'hidden' && top === f,
    center: !!b && Math.abs(q.left + q.width / 2 - b.left - b.width / 2) < 3 && Math.abs(q.top + q.height / 2 - b.top - b.height / 2) < 3,
    at: TreePage.at, key: TreePage.now?.momentKey, flag: TreePage.playing, quiet: me ? (me.quiet ?? !!me.opts.playerVars?.mute) : null
  };
}, sel);

// LP 전체 보기의 재생기: 같은 순간·같은 위치, 200px 이상, 한가운데가 재생기이고 보이는 단추가 덮지 않는다.
const lpSeat = (p) => p.evaluate(() => {
  const r = document.querySelector('#treeShape .limeBox')?.shadowRoot, box = r?.querySelector('.lpWide');
  const f = r?.querySelector('.lpSlot:not([hidden]) iframe');
  const all = (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm');
  if (!f || !box) return { iframe: false, active: all.length, playing: all.filter((x) => x.state === 1).length, at: TreePage.at, flag: TreePage.playing };
  const q = f.getBoundingClientRect();
  const points = [.2, .5, .8].flatMap((fx) => [.2, .5, .8].map((fy) => [q.left + q.width * fx, q.top + q.height * fy]));
  const uncovered = getComputedStyle(f).visibility !== 'hidden' && points.every(([x, y]) => r.elementFromPoint(x, y) === f);
  const overlaps = [...box.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.closest('[hidden],[inert]') && getComputedStyle(b).visibility !== 'hidden')
    .flatMap((b) => {
      const x = b.getBoundingClientRect(), iw = Math.min(x.right, q.right) - Math.max(x.left, q.left), ih = Math.min(x.bottom, q.bottom) - Math.max(x.top, q.top);
      if (!(iw > .5 && ih > .5)) return [];
      const hit = r.elementFromPoint(Math.max(x.left, q.left) + iw / 2, Math.max(x.top, q.top) + ih / 2);
      const name = b.className || b.textContent.trim(), use = b.matches('.lpStep2,.lpShut,.lpKeys button,.lpBigBtn');
      return hit !== f ? ['덮음 ' + name] : use ? ['깔림 ' + name] : [];
    });
  return {
    iframe: true, active: all.length, playing: all.filter((x) => x.state === 1).length, video: f.dataset.video,
    w: Math.round(q.width), h: Math.round(q.height), big: q.width >= 200 && q.height >= 200,
    seen: uncovered, overlaps,
    large: box.classList.contains('large'), at: TreePage.at, key: TreePage.now?.momentKey, flag: TreePage.playing, time: TreePage.time
  };
});

let server, browser;
const basePool = new Map(), livelyPool = new Map(), guestPool = new Map();
const baseFor = async (width, as) => {
  const k = width + ' ' + as;
  if (!basePool.has(k)) {
    const dev = await device(browser, server.origin, { width, as });
    await dev.p.setViewportSize({ width, height: width === 768 ? 1024 : 900 });
    basePool.set(k, dev);
  }
  return basePool.get(k);
};
const livelyFor = async (width, as) => {
  const k = width + ' ' + as;
  if (!livelyPool.has(k)) {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 768 ? 1024 : 900 }, reducedMotion: 'no-preference', deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch {} });
    const p = await ctx.newPage(), errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F' + (as === 'subject-b' ? '&as=subject-b' : ''), { waitUntil: 'load' });
    await p.waitForFunction((want) => typeof Store === 'object' && Store.nick === want, as === 'subject-b' ? 'tester_b' : 'tester_a', { timeout: 20000 });
    livelyPool.set(k, { ctx, p, errors, go: (path) => p.goto(server.origin + path, { waitUntil: 'load' }) });
  }
  return livelyPool.get(k);
};
const guestFor = async (width) => {
  if (!guestPool.has(width)) {
    const dev = await page(browser, server.origin, { width });
    await dev.p.setViewportSize({ width, height: width === 768 ? 1024 : 900 });
    guestPool.set(width, dev);
  }
  return guestPool.get(width);
};
let shareSeq = 0;
const plant = (dev, skin, ms, name, { memoOpen = false } = {}) => dev.p.evaluate(async ({ skin, ms, name, memoOpen }) => {
  const saved = await account.save({ name, skin, moments: ms });
  if (memoOpen) await account.saveTreeExtras(saved.key, { memoOpen: true });
  return saved.key;
}, { skin, ms, name, memoOpen });
const publish = async (key) => (await server.publish({
  subjectId: 'subject-a', treeId: key, shareId: ('widePlayShare' + String(++shareSeq).padStart(11, '0'))
})).shareId;
const openFull = async (p) => {
  await press51(p, '#seeBig');
  await until(p, () => document.getElementById('treePage').classList.contains('bigStage'));
};

before(async () => {
  server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

test('#3281 달력 제자리 재생: 누르면 그 순간이 돌고, 다른 순간으로 가면 앞이 멈추며, 화면을 떠나면 재생기가 남지 않는다', opts, async () => {
  const owner = await baseFor(1366, 'subject-a');
  const calKey = await plant(owner, 'calendar', moments(3, (i) => ({ memo: '메모 ' + (i + 1) })), '제자리 달력');
  const calShare = await publish(calKey);
  for (const width of [1366, 768]) for (const as of ['subject-a', 'subject-b']) {
    const dev = await baseFor(width, as), { p } = dev, own = as === 'subject-a', tag = width + (own ? ' 내 트리' : ' 남의 트리');
    dev.errors.length = 0;
    // 달력: 사진을 누르면 그 자리에서 0번 순간이 돈다
    await open51(dev, own ? calKey : calShare); await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
    await openFull(p);
    await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.calendar.full.sized .top .node'));
    assert.equal(await p.evaluate(() => TreePage.playing), false, tag + ' 달력: 누르기 전에는 돌지 않는다');
    await inShape(p, (r) => r.querySelector('.top .node').click());
    await until(p, (v) => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return TreePage.playing && r?.querySelector('.bkSeat:not([hidden]) iframe')?.dataset.video === v; }, VIDEO(0));
    await frames(p);
    let s = await photoSeat(p, '.top .node');
    assert.deepEqual([s.at, s.video, s.playing, s.flag, s.big, s.seen, s.center], [0, VIDEO(0), 1, true, true, true, true], tag + ' 달력: 누른 순간이 사진 자리에서 돈다 ' + JSON.stringify(s));
    // 다른 날로 가면 앞의 것이 멈추고 새 순간이 그 자리에서 돈다
    await inShape(p, (r) => r.querySelector('.cd.has:not(.on)').click());
    await until(p, (v) => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return TreePage.at === 1 && TreePage.playing && r?.querySelector('.bkSeat:not([hidden]) iframe')?.dataset.video === v; }, VIDEO(1));
    await frames(p);
    s = await photoSeat(p, '.top .node');
    const list = await playersIn(p);
    assert.deepEqual([s.at, s.video, s.playing, s.flag, s.big, s.seen, s.center, list.filter((x) => x.state === 1).length, list.length], [1, VIDEO(1), 1, true, true, true, true, 1, 1], tag + ' 달력: 다른 순간으로 가면 앞이 멈추고 새 순간만 돈다 ' + JSON.stringify({ s, list }));
    // 화면을 떠나면 재생기가 남지 않는다
    await p.evaluate(() => LT.go('/space'));
    await until(p, () => !TreePage.playing && !TreePage.tree);
    await until(p, () => (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm').length === 0);
    assert.equal(await p.evaluate(() => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('iframe')), false, tag + ' 달력: 떠나면 재생기 iframe 이 남지 않는다');
    assert.deepEqual(dev.errors, [], tag + ' 화면 오류 0');
  }
});

test('#3281 [크게]: 열고 앞뒤로 넘기며 메모를 읽고, 닫으면 연 단추로 초점이 돌아온다', opts, async () => {
  const owner = await baseFor(1366, 'subject-a');
  const key = await plant(owner, 'cells', moments(3, (i) => ({ memo: '메모 ' + (i + 1) })), '크게 읽기', { memoOpen: true });
  const share = await publish(key);
  const readText = (p) => p.evaluate(() => { const x = document.querySelector('#paperBig .ppText'); return x ? (x.tagName === 'TEXTAREA' ? x.value : x.textContent) : null; });
  const focusOnBig = (p) => p.evaluate(() => { const a = document.activeElement; return !!a?.closest?.('#bigBar .ppTools') && a.textContent.trim() === T('bw_big'); });
  for (const width of [1366, 768]) for (const as of ['subject-a', 'subject-b']) {
    const dev = await baseFor(width, as), { p } = dev, own = as === 'subject-a', tag = width + (own ? ' 내 트리' : ' 남의 트리');
    dev.errors.length = 0;
    await open51(dev, own ? key : share); await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
    await openFull(p);
    await until(p, () => !document.getElementById('bigBar').hidden);
    const opener = p.locator('#bigBar .ppTools button', { hasText: '크게' });
    await opener.click();
    await p.locator('#paperBig[open]').waitFor();
    await until(p, () => document.querySelector('#paperBig footer small')?.textContent === '1 / 3');
    assert.equal(await readText(p), '메모 1', tag + ' [크게] 열기: 지금 순간의 메모');
    assert.deepEqual(await p.locator('#paperBig .ppGo').evaluateAll((bs) => bs.map((b) => b.disabled)), [true, false], tag + ' 첫 메모: 앞 단추 잠김');
    // 앞뒤로 넘기기
    await p.locator('#paperBig .ppGo').nth(1).click();
    await until(p, () => TreePage.at === 1 && document.querySelector('#paperBig footer small')?.textContent === '2 / 3');
    assert.equal(await readText(p), '메모 2', tag + ' 다음 속마음');
    await p.locator('#paperBig .ppGo').nth(1).click();
    await until(p, () => TreePage.at === 2 && document.querySelector('#paperBig footer small')?.textContent === '3 / 3');
    assert.equal(await readText(p), '메모 3', tag + ' 마지막 메모');
    assert.deepEqual(await p.locator('#paperBig .ppGo').evaluateAll((bs) => bs.map((b) => b.disabled)), [false, true], tag + ' 마지막 메모: 다음 단추 잠김');
    await p.locator('#paperBig .ppGo').nth(0).click();
    await until(p, () => TreePage.at === 1 && document.querySelector('#paperBig footer small')?.textContent === '2 / 3');
    assert.equal(await readText(p), '메모 2', tag + ' 앞 속마음');
    // 닫으면 연 단추로 초점이 돌아온다
    await p.locator('#paperBig .mnX').click();
    await until(p, () => !document.querySelector('#paperBig')?.open);
    await until(p, () => { const a = document.activeElement; return !!a?.closest?.('#bigBar .ppTools') && a.textContent.trim() === T('bw_big'); });
    assert.equal(await focusOnBig(p), true, tag + ' [크게] 닫기: 연 단추로 초점');
    // Esc 로 닫아도 연 단추로 돌아온다
    await opener.click();
    await p.locator('#paperBig[open]').waitFor();
    await p.keyboard.press('Escape');
    await until(p, () => !document.querySelector('#paperBig')?.open);
    await until(p, () => { const a = document.activeElement; return !!a?.closest?.('#bigBar .ppTools') && a.textContent.trim() === T('bw_big'); });
    assert.equal(await focusOnBig(p), true, tag + ' [크게] Esc 닫기: 연 단추로 초점');
    assert.deepEqual(dev.errors, [], tag + ' 화면 오류 0');
  }
});

test('#3281 LP [영상 크게]: 커졌다 돌아와도 같은 순간·같은 재생 위치이고 200px 이상으로 덮이지 않는다', opts, async () => {
  const owner = await baseFor(1366, 'subject-a');
  const ms = moments(4, (i) => ({ start: 20 + i * 20, hit: 21 + i * 20, end: 30 + i * 20 }));
  const key = await plant(owner, 'lp', ms, 'LP 영상 크게');
  const share = await publish(key);
  const seekTo = ms[0].start + 4;
  for (const width of [1366, 768]) for (const as of ['subject-a', 'subject-b']) {
    const dev = await baseFor(width, as), { p } = dev, own = as === 'subject-a', tag = width + (own ? ' 내 트리' : ' 남의 트리');
    dev.errors.length = 0;
    await open51(dev, own ? key : share);
    await openFull(p);
    await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.lpWide .lpKeys .lpMain'));
    await inShape(p, (r) => r.querySelector('.lpKeys .lpMain').click());
    await until(p, (v) => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return TreePage.playing && r?.querySelector('.lpSlot:not([hidden]) iframe')?.dataset.video === v; }, VIDEO(0));
    await lpVisible(p);
    await p.evaluate((t) => TreePage.seek(t), seekTo);
    await until(p, (t) => TreePage.time >= t - .3, seekTo);
    await frames(p);
    const before = await lpSeat(p);
    assert.deepEqual([before.at, before.video, before.playing, before.big, before.seen, before.overlaps, before.large], [0, VIDEO(0), 1, true, true, [], false], tag + ' LP 재생 ' + JSON.stringify(before));
    // [영상 크게]
    await inShape(p, (r) => r.querySelector('.lpAside .lpBigBtn:not(.obSound)').click());
    await until(p, () => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return r?.querySelector('.lpWide')?.classList.contains('large') && !!r?.querySelector('.lpSlot:not([hidden]) iframe') && TreePage.playing; });
    await lpVisible(p);
    await frames(p);
    const big = await lpSeat(p);
    assert.deepEqual([big.at, big.key, big.video, big.playing, big.active, big.large, big.big, big.seen, big.overlaps], [before.at, before.key, before.video, 1, 1, true, true, true, []], tag + ' 영상 크게: 같은 순간·200px 이상·덮이지 않음 ' + JSON.stringify(big));
    assert.ok(big.time >= before.time - .3 && big.time < before.time + 8, tag + ' 영상 크게: 재생 위치가 처음으로 돌아가지 않는다 ' + JSON.stringify({ before: before.time, big: big.time }));
    // 돌아오기
    await inShape(p, (r) => r.querySelector('.lpShut').click());
    await until(p, () => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return r && !r.querySelector('.lpWide')?.classList.contains('large') && !!r.querySelector('.lpSlot:not([hidden]) iframe') && TreePage.playing; });
    await lpVisible(p);
    await frames(p);
    const back = await lpSeat(p);
    assert.deepEqual([back.at, back.key, back.video, back.playing, back.active, back.large, back.big, back.seen, back.overlaps], [before.at, before.key, before.video, 1, 1, false, true, true, []], tag + ' 영상 크게 닫기: 같은 순간·200px 이상·덮이지 않음 ' + JSON.stringify(back));
    assert.ok(back.time >= big.time - .3 && back.time < before.time + 12, tag + ' 영상 크게 닫기: 재생 위치가 이어진다 ' + JSON.stringify({ before: before.time, big: big.time, back: back.time }));
    assert.deepEqual(dev.errors, [], tag + ' 화면 오류 0');
  }
});

test('#3281 [속마음만 읽기]: 한 줄씩 앞뒤로 넘기고, 열린 채 뒤로 가면 창과 넘기는 타이머가 남지 않는다', opts, async () => {
  const owner = await baseFor(1366, 'subject-a');
  const key = await plant(owner, 'book', moments(4, (i) => ({ memo: '메모 ' + (i + 1) })), '속마음만 읽기', { memoOpen: true });
  const share = await publish(key);
  for (const width of [1366, 768]) for (const as of ['subject-a', 'subject-b']) {
    const dev = await baseFor(width, as), { p } = dev, own = as === 'subject-a', tag = width + (own ? ' 내 트리' : ' 남의 트리');
    dev.errors.length = 0;
    await open51(dev, own ? key : share);
    await openFull(p);
    await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.book.full .bkPhoto .node'));
    await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('[data-read="flow"]'));
    assert.equal(await p.locator('#treeShape [data-read="flow"]').textContent(), '속마음만 읽기', tag + ' 디자인 11판의 이름');
    await p.evaluate(() => {
      const start = window.setInterval.bind(window), stop = window.clearInterval.bind(window), active = new Set();
      window.__readTimers = active;
      window.setInterval = (fn, ms, ...args) => { const id = start(fn, ms, ...args); if (ms === 2600) active.add(id); return id; };
      window.clearInterval = (id) => { active.delete(id); stop(id); };
    });
    await inShape(p, (r) => r.querySelector('[data-read="flow"]').click());
    await p.locator('dialog.memoPages[open]').waitFor();
    await p.locator('.memoPages .swap button').last().click();
    await until(p, () => document.querySelector('dialog.memoPages')?.dataset.kind === 'read' && document.querySelector('.mpCount')?.textContent === '1 / 4');
    const read = (p) => p.evaluate(() => ({
      count: document.querySelector('.mpCount')?.textContent, text: document.querySelector('.mpRead p')?.textContent,
      prev: document.querySelector('.mpPrev')?.disabled, next: document.querySelector('.mpNext')?.disabled,
      timer: window.__readTimers.size, on: MemoPages.on, dialogs: document.querySelectorAll('dialog.memoPages').length, open: !!document.querySelector('dialog.memoPages[open]')
    }));
    assert.deepEqual(await read(p), { count: '1 / 4', text: '메모 1', prev: true, next: false, timer: 1, on: true, dialogs: 1, open: true }, tag + ' 첫 줄');
    await p.locator('.mpNext').click();
    await until(p, () => document.querySelector('.mpCount')?.textContent === '2 / 4');
    assert.deepEqual(await read(p), { count: '2 / 4', text: '메모 2', prev: false, next: false, timer: 1, on: true, dialogs: 1, open: true }, tag + ' 다음 줄');
    await p.locator('.mpNext').click();
    await until(p, () => document.querySelector('.mpCount')?.textContent === '3 / 4');
    assert.deepEqual(await read(p), { count: '3 / 4', text: '메모 3', prev: false, next: false, timer: 1, on: true, dialogs: 1, open: true }, tag + ' 한 줄 더');
    await p.locator('.mpPrev').click();
    await until(p, () => document.querySelector('.mpCount')?.textContent === '2 / 4');
    assert.deepEqual(await read(p), { count: '2 / 4', text: '메모 2', prev: false, next: false, timer: 1, on: true, dialogs: 1, open: true }, tag + ' 앞 줄');
    // 열린 채 뒤로
    await p.goBack(); await until(p, () => !MemoPages.on);      // 첫 [뒤로]는 창만 닫는다(#3376)
    assert.equal(await p.evaluate(() => document.getElementById('treePage').classList.contains('bigStage')), true, tag + ' 창만 닫히고 크게 보기는 그대로');
    await p.goBack();
    await until(p, () => !document.getElementById('treePage').classList.contains('bigStage') && !MemoPages.on);
    assert.deepEqual(await p.evaluate(() => [MemoPages.on, document.querySelectorAll('dialog.memoPages').length, window.__readTimers.size]), [false, 0, 0], tag + ' 뒤로 가면 창·타이머 0');
    assert.deepEqual(dev.errors, [], tag + ' 화면 오류 0');
  }
});

test('#3281 움직임을 줄이지 않은 기기: 전체 보기 저절로 재생(소리 없음), 그림책 종이가 넘어가는 동안 다시 눌러도 건너뛰거나 겹치지 않는다', opts, async () => {
  const owner = await baseFor(1366, 'subject-a');
  const key = await plant(owner, 'book', moments(5), '저절로 재생 그림책');
  const share = await publish(key);
  for (const width of [1366, 768]) for (const as of ['subject-a', 'subject-b']) {
    const dev = await livelyFor(width, as), { p } = dev, own = as === 'subject-a', tag = width + (own ? ' 내 트리' : ' 남의 트리');
    dev.errors.length = 0;
    await open51(dev, own ? key : share); await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
    await openFull(p);
    await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.book.full .bkPhoto .node'));
    // 전체 보기에 들어가면 저절로, 소리 없이, 사진 자리에서 돈다
    await until(p, (v) => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return TreePage.playing && r?.querySelector('.bkSeat:not([hidden]) iframe')?.dataset.video === v; }, VIDEO(0));
    await frames(p);
    let s = await photoSeat(p, '.bkPhoto .node');
    assert.deepEqual([s.at, s.video, s.playing, s.active, s.quiet, s.big, s.seen, s.center], [0, VIDEO(0), 1, 1, true, true, true, true], tag + ' 전체 보기 저절로 재생(소리 없음) ' + JSON.stringify(s));
    // 종이가 넘어가는 동안 다시 눌러도 건너뛰거나 겹치지 않는다
    await p.evaluate(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.volume .left .bkPhoto .node').focus());
    await p.evaluate(() => {
      const w = window.__flipWatch = { ats: [TreePage.at], maxSheets: 0, maxStrips: 0, maxPlaying: 0, violations: [] };
      const loop = () => {
        if (w.ats.at(-1) !== TreePage.at) w.ats.push(TreePage.at);
        const r = document.querySelector('#treeShape .limeBox')?.shadowRoot;
        const sheets = r ? [...r.querySelectorAll('.sheet')].filter((x) => !x.hidden) : [];
        w.maxSheets = Math.max(w.maxSheets, sheets.length);
        for (const x of sheets) { w.maxStrips = Math.max(w.maxStrips, x.children.length); if (x.children.length !== 14) w.violations.push('strips ' + x.children.length); }
        const pl = (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm' && x.state === 1).length;
        w.maxPlaying = Math.max(w.maxPlaying, pl);
        if (TreePage.at > 2) w.violations.push('at ' + TreePage.at);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    await p.keyboard.press('ArrowRight');
    await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.sheet:not([hidden])'));
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    await until(p, () => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return !r?.querySelector('.sheet:not([hidden])') && TreePage.at === 2 && TreePage.playing; });
    await until(p, (v) => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return r?.querySelector('.bkSeat:not([hidden]) iframe')?.dataset.video === v; }, VIDEO(2));
    await frames(p);
    const w = await p.evaluate(() => window.__flipWatch);
    assert.deepEqual(w.violations, [], tag + ' 넘기는 동안 위반 0');
    assert.deepEqual(w.ats, [0, 2], tag + ' 두 장만 넘어가고 건너뛰지 않는다: ' + JSON.stringify(w));
    assert.ok(w.maxSheets <= 1 && w.maxStrips <= 14 && w.maxPlaying <= 1, tag + ' 겹치지 않는다: ' + JSON.stringify(w));
    assert.equal(await p.evaluate(() => TreePage.at), 2, tag + ' 마지막 순간은 2번');
    s = await photoSeat(p, '.bkPhoto .node');
    assert.deepEqual([s.at, s.video, s.playing, s.active, s.seen], [2, VIDEO(2), 1, 1, true], tag + ' 넘긴 뒤 그 순간이 그 자리에서 돈다 ' + JSON.stringify(s));
    assert.deepEqual(dev.errors, [], tag + ' 화면 오류 0');
  }
});

test('#3213 그림책·달력 [전체 보기] 첫 누름: 사진(마우스·Enter·Space)과 달력 날 칸이 그 순간을 사진 자리에서 소리와 함께 바로 재생한다', opts, async () => {
  const owner = await baseFor(1366, 'subject-a');
  const bookKey = await plant(owner, 'book', moments(3, (i) => ({ memo: '메모 ' + (i + 1) })), '첫 누름 그림책');
  const calKey = await plant(owner, 'calendar', moments(3, (i) => ({ memo: '메모 ' + (i + 1) })), '첫 누름 달력');
  const [bookShare, calShare] = [await publish(bookKey), await publish(calKey)];
  const devFor = async (width, role) => role === 'own' ? baseFor(width, 'subject-a') : role === 'other' ? baseFor(width, 'subject-b') : guestFor(width);
  const bookFull = async (p) => {
    await until(p, () => document.getElementById('treePage').classList.contains('bigStage') && !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.book.full .bkPhoto .node'));
    await frames(p, 3);
  };
  const waitBook = (p, at) => until(p, (args) => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return TreePage.playing && r?.querySelector('.bkSeat:not([hidden]) iframe')?.dataset.video === args[0] && TreePage.at === args[1]; }, [VIDEO(at), at]);
  for (const width of [1366, 768]) for (const role of ['own', 'other', 'guest']) {
    const dev = await devFor(width, role), { p } = dev, tag = width + ' ' + role;
    dev.errors.length = 0;
    // 그림책: 들어가면 저절로 재생하지 않고, 사진을 처음 누르면 그 순간이 사진 자리에서 소리와 함께 돈다
    await open51(dev, role === 'own' ? bookKey : bookShare);
    await press51(p, '#seeBig');
    await bookFull(p);
    assert.equal(await p.evaluate(() => TreePage.playing), false, tag + ' 그림책: 움직임 줄이기에서는 들어가자마자 저절로 재생하지 않는다');
    assert.deepEqual(await playersIn(p), [], tag + ' 그림책: 누르기 전 재생기 0');
    const box = await inShape(p, (r) => { const q = r.querySelector('.book.full .bkPhoto .node').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
    await p.mouse.click(box.x, box.y);
    await waitBook(p, 0);
    await frames(p);
    let s = await photoSeat(p, '.bkPhoto .node');
    assert.deepEqual([s.at, s.video, s.playing, s.active, s.quiet, s.big, s.seen, s.center], [0, VIDEO(0), 1, 1, false, true, true, true], tag + ' 그림책 사진 첫 누름: 사진 자리에서 소리와 함께 하나만 ' + JSON.stringify(s));
    assert.equal(await p.evaluate(() => TreePage.quiet), false, tag + ' 그림책: 소리 켜짐');
    // 같은 책에서 전체 보기를 나갔다 들어와 자판 Enter · Space 로 처음 눌러도 같다
    for (const key of ['Enter', 'Space']) {
      await press51(p, '#seeBig');
      await until(p, () => !document.getElementById('treePage').classList.contains('bigStage'));
      await press51(p, '#seeBig');
      await bookFull(p);
      assert.equal(await p.evaluate(() => TreePage.playing), false, tag + ' ' + key + ' 그림책: 누르기 전 멈춰 있다');
      await inShape(p, (r) => r.querySelector('.book.full .bkPhoto .node').focus());
      await p.keyboard.press(key);
      await waitBook(p, 0);
      await frames(p);
      s = await photoSeat(p, '.bkPhoto .node');
      assert.deepEqual([s.at, s.video, s.playing, s.active, s.quiet, s.big, s.seen, s.center], [0, VIDEO(0), 1, 1, false, true, true, true], tag + ' ' + key + ' 그림책 사진 자판 첫 누름 ' + JSON.stringify(s));
    }
    // 달력: 날 칸을 처음 눌러도 가운데 창이 아니라 사진 자리에서 그 순간이 소리와 함께 돈다
    await open51(dev, role === 'own' ? calKey : calShare);
    await openFull(p);
    await until(p, () => !!document.querySelector('#treeShape .limeBox')?.shadowRoot.querySelector('.calendar.full.sized .top .node'));
    await frames(p, 3);
    assert.equal(await p.evaluate(() => TreePage.playing), false, tag + ' 달력: 들어가자마자 저절로 재생하지 않는다');
    await inShape(p, (r) => r.querySelector('.cd.has:not(.on)').click());
    await until(p, (v) => { const r = document.querySelector('#treeShape .limeBox')?.shadowRoot; return TreePage.at === 1 && TreePage.playing && r?.querySelector('.bkSeat:not([hidden]) iframe')?.dataset.video === v; }, VIDEO(1));
    await frames(p);
    s = await photoSeat(p, '.top .node');
    assert.deepEqual([s.at, s.video, s.playing, s.active, s.quiet, s.big, s.seen, s.center], [1, VIDEO(1), 1, 1, false, true, true, true], tag + ' 달력 날 칸 첫 누름: 사진 자리에서 소리와 함께 하나만 ' + JSON.stringify(s));
    assert.equal(await p.evaluate(() => document.getElementById('bigPop')?.hidden !== false && !document.documentElement.classList.contains('popOn')), true, tag + ' 달력: 가운데 작은 창이 열리지 않는다');
    assert.deepEqual(dev.errors, [], tag + ' 화면 오류 0');
  }
});
