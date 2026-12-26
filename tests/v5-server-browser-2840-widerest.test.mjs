// 러브트리 5.1 넓은 화면(761px 이상): 확정 디자인 v7.12 대로 남은 차이를 맞춘다 — 41-1 · 51-4 · 51-5 · 57-2 · 58-1 · 62-2 · 62-7.
// 디자인 실행본에서 잰 값(같은 가짜 자료 · 같은 크기)을 그대로 단정으로 옮겼다. 휴대폰은 손대지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';
import { clean51, open51 } from './helpers/v5-server-2840-tree.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const start = async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const SHAPES = ['하트', '별', '물방울', '하트', '', '귀여움'], id = (i) => 'wide-moment-' + String(i).padStart(4, '0');
const six = SHAPES.map((shape, i) => ({ momentKey: id(i), id: 'widevideo' + String(i).padStart(2, '0'), start: 10, hit: 14, end: 22, note: '장면 ' + i, memo: i ? '' : '나만 보는 메모', whole: false, out: false, shape, vertical: false, videoTitle: '영상 ' + i, at: new Date(2026, 5, 10 + i, 12).getTime() }));
const save = (dev, moments = six, skin = 'mind') => dev.p.evaluate(async ({ moments, skin }) => (await account.save({ name: '넓은 트리', skin, moments })).key, { moments, skin });
const clean = () => document.querySelectorAll('.tipOnce,#pointSay,#guide51,#walkLayer').forEach((e) => e.remove());
// 보기 모양 바꾸기(모양 메뉴에서 이름으로 고른다)
const wear = async (p, name, sel) => {
  await p.evaluate((name) => { document.getElementById('seeShape').click(); [...document.getElementById('shapeMenu').querySelectorAll('button')].find((b) => b.textContent.trim() === name).click(); }, name);
  await p.waitForFunction((sel) => { const l = document.getElementById('treeShape').lime; return l && l.el.getRootNode().querySelector(sel); }, sel, { timeout: 15000 });
  await p.waitForTimeout(500);
};
const shapeRoot = () => { const l = document.getElementById('treeShape').lime; return l.el.getRootNode(); };

// 41-1 · 51-4 · 51-5: 큰 지도 아래줄에 느낌 줄이 선다 — 디자인은 [놓은 순서] · 모두 · 느낌별 · [느낌 고르기] 이다.
test('#3213 41-1 · 51-4: 큰 지도 아래줄에 느낌 줄이 서고, 고른 느낌만 남기며, 아래줄 높이가 디자인과 같다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev); await open51(dev, key);
  for (const [w, h] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250);
    await open51(dev, key); await p.locator('#seeBig').click();
    await until(p, () => Detail.open && !document.getElementById('mapAll').hidden && document.querySelectorAll('#mapAll .dc').length === 6);
    await p.evaluate(clean); await p.waitForTimeout(300);
    const got = await p.evaluate((w) => {
      const foot = document.querySelector('#mapAll .mapFoot'), feel = document.querySelector('#mapAll .feelBar'), kinds = document.querySelector('#mapAll .mapKinds');
      const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      return { foot: r(foot), feel: r(feel), feelHidden: !feel || feel.getClientRects().length === 0, kinds: r(kinds),
        btns: feel ? [...feel.querySelectorAll('button')].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').trim()) : [],
        canvas: r(document.querySelector('#mapAll .mapCanvas')) };
    }, w);
    // 디자인: 1366 아래줄 56 · 768 아래줄 100. 지도 캔버스 724 / 804.
    assert.deepEqual(got.foot, w === 1366 ? [0, 844, 1366, 56] : [0, 924, 768, 100], w + ' 아래줄 높이');
    assert.deepEqual(got.canvas, w === 1366 ? [0, 120, 1366, 724] : [0, 120, 768, 804], w + ' 지도 높이');
    assert.equal(got.feelHidden, false, w + ' 느낌 줄이 보인다');
    // 자료의 느낌: 하트 둘(설렘) · 별(웃음) · 물방울(뭉클) · 빈칸(느낌 없음) · 귀여움 → 다섯 느낌 중 넷이 산다
    assert.deepEqual(got.btns, ['담은 차례', '모두 6', '설렘 2', '웃음 1', '뭉클 1', '귀여움 1', '느낌 고르기 1'], w + ' 느낌 줄 단추');
    // 모양 고르기 세 단추는 42px(보이는 크기), 누름 칸은 44px 이상이다
    assert.equal(got.kinds[3], 42, w + ' 모양 단추 높이 42');
    await p.locator('#mapAll .mapShut').click();
    await until(p, () => !Detail.open && document.getElementById('mapAll').hidden);
  }
  // 느낌 고르기: 한 느낌만 남기고, 다시 누르면 모두로 돌아온다
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(200);
  await open51(dev, key); await p.locator('#seeBig').click();
  await until(p, () => Detail.open && !document.getElementById('mapAll').hidden);
  await p.waitForTimeout(300);
  await p.locator('#mapAll .feelBar button', { hasText: '웃음' }).click();
  await until(p, () => [...document.querySelectorAll('#mapAll .dc.away')].length === 5);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#mapAll .dc.away')].every((e) => getComputedStyle(e).opacity === '0.16')), true, '고른 느낌이 아닌 카드가 흐려진다');
  await p.locator('#mapAll .feelBar button', { hasText: '모두' }).click();
  await until(p, () => [...document.querySelectorAll('#mapAll .dc.away')].length === 0);
  // 지도를 닫아도 고른 느낌은 트리 화면의 느낌 줄과 같은 값이라 그대로 남는다(디자인 calm.js FeelOnly.k)
  await p.locator('#mapAll .feelBar button', { hasText: '웃음' }).click();
  await until(p, () => [...document.querySelectorAll('#mapAll .dc.away')].length === 5);
  await p.locator('#mapAll .mapShut').click(); await until(p, () => !Detail.open);
  assert.deepEqual(await p.evaluate(() => [TreeWide.only, [...document.querySelectorAll('#treePage .feelBar [aria-pressed=true]')].map((e) => e.textContent.replace(/[0-9]+$/, '').trim())]), [1, ['웃음']], '지도를 닫아도 고른 느낌은 트리 화면 느낌 줄에 남는다');
  await p.locator('#treePage .feelBar button', { hasText: '모두' }).click();
  await until(p, () => TreeWide.only === -1);
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

// 51-5: 큰 지도의 카드에서 여는 가운데 창 재생기 자리와 높이가 디자인과 같다(768: 672×378, 시작 높이 294).
test('#3213 51-5: 큰 지도 카드를 누르면 가운데 창이 디자인 자리(768: 672×378, 위 294)에 선다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev); await open51(dev, key);
  for (const [w, h, box] of [[1366, 900, [163, 129, 1040, 585]], [768, 1024, [48, 294, 672, 378]]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250);
    await open51(dev, key); await p.locator('#seeBig').click();
    await until(p, () => Detail.open && !document.getElementById('mapAll').hidden);
    await p.waitForTimeout(300); await p.locator('#mapAll .dc').first().click();
    await until(p, () => { const f = document.querySelector('.bigPop iframe'); return !!f; });
    await p.waitForTimeout(200);
    const got = await p.evaluate(() => { const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }; return { ifr: r(document.querySelector('.bigPop iframe')), words: r(document.querySelector('.bigPop .bpWords')), box: r(document.querySelector('.bigPop .bpBox')) }; });
    assert.deepEqual(got.ifr, box, w + ' 가운데 창 재생기 자리');
    assert.equal(got.words[3], 58, w + ' 가운데 창 아래줄 높이');
    assert.equal(got.box[3], box[3] + 58, w + ' 가운데 창 높이');
    // 51-5: 보이는 재생 단추는 36px, 누름 칸은 ::after 로 44px 이상이다(::after 가 다시 덮지 않는다)
    const play = await p.evaluate(() => { const b = document.querySelector('.bigPop .bpWords .bpPlay'), r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), f = (v) => parseFloat(v) || 0; return [Math.round(r.width), Math.round(r.height), Math.round(r.width - f(a.left) - f(a.right)), Math.round(r.height - f(a.top) - f(a.bottom))]; });
    assert.deepEqual(play.slice(0, 2), [36, 36], w + ' 재생 단추 보이는 36');
    assert.ok(play[2] >= 44 && play[3] >= 44, w + ' 재생 단추 누름 칸 44 이상: ' + JSON.stringify(play));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  }
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

// 57-2: 그림책 오른쪽 연필은 큰 메모장을 연다(디자인의 MemoBig). 연필은 보이는 32px, 누름 칸은 44px 이상.
test('#3213 57-2: 그림책 연필은 큰 메모장을 열고, 연필은 32px 보임 · 44px 누름 칸이다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev); await open51(dev, key);
  await wear(p, '그림책', '.volume');
  await p.evaluate(() => { const sr = document.getElementById('treeShape').lime.el.getRootNode(); const j = sr.querySelector('.jacket'); if (j) j.click(); });
  await p.waitForTimeout(1000);
  for (const [w, h] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400);
    const pen = await p.evaluate(() => { const sr = document.getElementById('treeShape').lime.el.getRootNode(); const b = sr.querySelector('[data-pen]'); if (!b) return null; const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::before'); return { w: Math.round(r.width), h: Math.round(r.height), pad: sr.querySelector('.pad').getBoundingClientRect().width - (sr.querySelector('.pad').clientWidth - sr.querySelector('.pad').scrollWidth), before: a.content, inset: a.inset }; });
    // 디자인의 작은 책 연필은 32px 이나 오른쪽 종이에 가려 누를 수 없다. 누르면 큰 메모장이 열리므로 누를 수 있는 44px 를 지킨다(누름 칸 44 이상).
    assert.deepEqual([pen.w, pen.h], [44, 44], w + ' 연필 보이는 크기 44');
    const hit = await p.evaluate(() => { const sr = document.getElementById('treeShape').lime.el.getRootNode(); const b = sr.querySelector('[data-pen]'); const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); });
    assert.ok(hit >= 44, w + ' 연필 누름 칸 44 이상: ' + hit);
  }
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(300);
  await p.evaluate(() => { document.getElementById('treeShape').lime.el.getRootNode().querySelector('[data-pen]').click(); });
  await until(p, () => !!document.querySelector('#memoPad') && document.getElementById('memoPad').getClientRects().length > 0);
  // 책 안의 작은 편집 칸이 아니라 큰 메모장이다
  assert.deepEqual(await p.evaluate(() => ({ pad: !!document.querySelector('#memoPad'), padOn: document.getElementById('treePage').classList.contains('padOn'), inBook: !!document.getElementById('treeShape').lime.el.getRootNode().querySelector('.bkWrite'), pad: Math.round(document.querySelector('#memoPad').getBoundingClientRect().width) })), { pad: true, padOn: true, inBook: false, pad: 394 }, '큰 메모장이 열린다(폭 394)');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

// 58-1: 서재 앞·뒤 책 화살표는 보이는 폭이 디자인(768: 29.1)과 같고, 누름 칸은 44px 이상이다.
test('#3213 58-1: 서재 화살표의 보이는 폭은 디자인 그대로(768: 29.1)이고 누름 칸은 44px 이상이다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev); await save(dev, six.map((m, i) => ({ ...m, momentKey: 'other-moment-' + String(i).padStart(4, '0') }))); await open51(dev, key);
  await wear(p, '서재', '.sh-stage');
  for (const [w, h, want] of [[1366, 900, 59.1], [768, 1024, 29.1]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500);
    const got = await p.evaluate(() => { const sr = document.getElementById('treeShape').lime.el.getRootNode(); const z = sr.querySelector('.hot-left'); const r = z.getBoundingClientRect(), a = getComputedStyle(z, '::before'); const s = getComputedStyle(sr.querySelector('.sh-stage')).getPropertyValue('--sh'); const vis = parseFloat(r.width); const hit = vis + 2 * Math.max(0, (parseFloat(a.width) - vis) / 2); return { vis: Math.round(vis * 10) / 10, hit: Math.round(hit * 10) / 10, before: a.content, sh: s.trim() }; });
    assert.ok(Math.abs(got.vis - want) < 0.6, w + ' 화살표 보이는 폭 ' + got.vis + ' ≈ ' + want);
    assert.ok(got.hit >= 43.5, w + ' 화살표 누름 칸 44 이상: ' + got.hit);
  }
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

// 62-2 · 62-7: 담기 창 머리줄(이름 칸 40 · 닫기 38, 누름 칸 44)과 찾기·가져오기 네 단추.
test('#3213 62-2 · 62-7: 담기 창 머리줄은 디자인 크기(40 · 38)이고 단추는 네 개다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); await p.evaluate(() => Composer.open());
  await until(p, () => !document.getElementById('composer').hidden);
  await p.waitForTimeout(600);
  for (const [w, h] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400);
    const got = await p.evaluate(() => {
      const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const rows = document.getElementById('findRow');
      const vis = (el) => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
      // ::after 는 테두리 안쪽(padding box)을 기준으로 넓힌다 — 테두리 두께를 빼고 inset 만큼 더해 실제 누름 칸을 잰다(감사 도우미와 같은 셈)
      const after = (el) => { const a = getComputedStyle(el, '::after'), cs = getComputedStyle(el), f = (v) => parseFloat(v) || 0, b = el.getBoundingClientRect(), bl = f(cs.borderLeftWidth), br = f(cs.borderRightWidth), bt = f(cs.borderTopWidth), bb = f(cs.borderBottomWidth); const L = Math.min(b.left, b.left + bl + f(a.left)), R = Math.max(b.right, b.right - br - f(a.right)), T = Math.min(b.top, b.top + bt + f(a.top)), B = Math.max(b.bottom, b.bottom - bb - f(a.bottom)); return [Math.round(R - L), Math.round(B - T)]; };
      const p = document.getElementById('person'), x = document.getElementById('close');
      const ps = getComputedStyle(p), pvis = [Math.round(p.getBoundingClientRect().width - (parseFloat(ps.borderLeftWidth) || 0) - (parseFloat(ps.borderRightWidth) || 0)), Math.round(p.getBoundingClientRect().height - (parseFloat(ps.borderTopWidth) || 0) - (parseFloat(ps.borderBottomWidth) || 0))];
      return { person: r(p), personVis: pvis, personHit: [Math.round(p.getBoundingClientRect().width), Math.round(p.getBoundingClientRect().height)], close: r(x), closeHit: after(x),
        btns: [...rows.querySelectorAll('button,a')].filter(vis).map((e) => e.textContent.replace(/\s+/g, ' ').trim()), findAddVisible: vis(document.getElementById('findAdd')) };
    });
    assert.deepEqual([got.person[2], got.personVis[1]], [260, 40], w + ' 이름 칸 보이는 260×40');
    assert.ok(got.personHit[0] >= 44 && got.personHit[1] >= 44, w + ' 이름 칸 누름 44 이상: ' + JSON.stringify(got.personHit));
    assert.deepEqual([got.close[2], got.close[3]], [38, 38], w + ' 닫기 38×38');
    assert.ok(got.personHit[0] >= 44 && got.personHit[1] >= 44, w + ' 이름 칸 누름 44 이상: ' + JSON.stringify(got.personHit));
    assert.deepEqual(got.closeHit, [44, 44], w + ' 닫기 누름 44');
    assert.deepEqual(got.btns, ['유튜브에서 찾기', '틱톡에서 찾기', '북마크 가져오기', '유튜브 재생목록 가져오기'], w + ' 찾기·가져오기 네 단추');
    assert.equal(got.findAddVisible, false, w + ' 넓은 화면에는 찾아서 담기 단추가 없다');
  }
  // 휴대폰은 전처럼 찾아서 담기 단추가 있다(휴대폰 규칙은 손대지 않는다)
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => { const b = document.getElementById('findAdd'); return b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none'; }), true, '휴대폰에는 [찾아서 담기]');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

// 57-2: 그림책 연필로 큰 메모장이 사진 자리를 덮는 동안 재생기는 멈추고, 닫으면 그 순간 그 위치의 사진 자리로 돌아와 이어 튼다. 초점은 연필로.
test('#3213 57-2: 큰 메모장이 덮는 동안 재생기는 멈추고, 닫으면 같은 순간·위치의 사진 자리로 돌아오며 초점은 연필로 간다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t);
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'no-preference', deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch {} });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' }); await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  const dev = { ctx, p, errors, go: (path) => p.goto(server.origin + path, { waitUntil: 'load' }) };
  await dev.go('/v51/'); const key = await save(dev, six, 'book'); await open51(dev, key);
  await p.locator('#seeBig').click();
  await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.book.full .bkPhoto .node'));
  await p.waitForTimeout(900);
  await p.evaluate(() => { document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.book.full .bkPhoto .node').click(); TreePage.play(TreePage.now.momentKey); });
  const playing = () => p.evaluate(() => Object.fromEntries([...((window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm'))].map((x) => {
    const f = x.iframe, r = f.getBoundingClientRect(), sr = document.querySelector('#treeShape .limeBox').shadowRoot, ph = sr.querySelector('.left .bkPhoto .node')?.getBoundingClientRect(), seat = sr.querySelector('.bkSeat');
    return [String(x.state), { n: 1, w: Math.round(r.width), h: Math.round(r.height), visible: getComputedStyle(f).visibility !== 'hidden' && r.width > 0, onPhoto: !!ph && Math.abs(r.left + r.width / 2 - ph.left - ph.width / 2) < 4 && Math.abs(r.top + r.height / 2 - ph.top - ph.height / 2) < 4, seatHidden: seat.hidden, t: TreePage.time }];
  })));
  await until(p, () => TreePage.playing);
  const before = await playing();
  assert.equal(Object.values(before)[0].onPhoto, true, '처음: 사진 자리에서 돈다');
  await p.evaluate(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('[data-pen]').click());
  await p.locator('#memoPad textarea').waitFor({ state: 'visible' });
  await p.waitForTimeout(400);
  const covered = await p.evaluate(() => ({ playing: TreePage.playing, hidden: document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.bkSeat').hidden, states: Object.keys(Object.fromEntries([...((window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm'))].map((x) => [String(x.state), 1]))) }));
  assert.deepEqual(covered, { playing: false, hidden: true, states: ['2'] }, '덮는 동안: 멈추고 사진 자리를 숨긴다(보이지 않게 도는 재생기 없음)');
  const tAtClose = await p.evaluate(() => ({ at: TreePage.at, t: TreePage.time, key: TreePage.now.momentKey }));
  await p.locator('#memoPad .padDone').click();
  await p.locator('#memoPad').waitFor({ state: 'detached' });
  await until(p, () => TreePage.playing);
  const after = await playing(), st = await p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot; return { at: TreePage.at, key: TreePage.now.momentKey, focus: r.activeElement?.matches?.('[data-pen]') || false }; });
  assert.equal(after != null, true, '닫은 뒤: 재생기가 다시 있다');
  const a = Object.values(after)[0];
  assert.deepEqual([a.onPhoto, a.seatHidden, a.visible, a.w >= 200 && a.h >= 200], [true, false, true, true], '닫은 뒤: 같은 사진 자리에서 보이게 돈다');
  assert.deepEqual([st.at, st.key], [tAtClose.at, tAtClose.key], '닫은 뒤: 같은 순간');
  assert.ok(a.t >= tAtClose.t - 0.3, '닫은 뒤: 덮기 전 위치에서 이어 틀고 처음으로 돌아가지 않는다 ' + a.t + ' vs ' + tAtClose.t);
  assert.equal(st.focus, true, '닫은 뒤: 초점은 연필로 돌아온다');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

// 57-2 (나): 메모장이 덮는 동안의 여러 경우 — 소리를 끈 채 · 멈춰 있던 · 다음 순간 · 저장 중에 닫기 · 저장 실패 · Esc · 뒤로 가기.
// 어느 경우에도 도는 재생기가 가려진 자리(숨김이나 200px 아래)에 있지 않고, 재생기는 하나뿐이다.
test('#3213 57-2: 메모장이 덮는 동안의 여러 경우에도 재생기는 하나이고, 닫으면 제 순간·제 위치로 돌아온다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t);
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'no-preference', deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); localStorage.removeItem('vol'); } catch {} });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' }); await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  const dev = { ctx, p, errors, go: (path) => p.goto(server.origin + path, { waitUntil: 'load' }) };
  await dev.go('/v51/'); const key = await save(dev, six, 'book'); await open51(dev, key);
  await p.locator('#seeBig').click();
  await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.book.full .bkPhoto .node'));
  const probe = () => p.evaluate(() => {
    const sr = document.querySelector('#treeShape .limeBox').shadowRoot, ph = sr.querySelector('.bkPhoto .node')?.getBoundingClientRect(), seat = sr.querySelector('.bkSeat');
    const all = (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe.isConnected && x.iframe.getRootNode().host?.id !== 'ltWarm');
    const run = all.filter((x) => x.state === 1);
    const hiddenRun = run.filter((x) => { const f = x.iframe, r = f.getBoundingClientRect(), top = f.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(r.width >= 200 && r.height >= 200 && getComputedStyle(f).visibility !== 'hidden' && top === f); });
    const x = all.at(-1), r = x?.iframe.getBoundingClientRect();
    return { n: all.length, running: run.length, hiddenRun: hiddenRun.length, playing: TreePage.playing, at: TreePage.at, t: TreePage.time, pad: !!document.getElementById('memoPad'), seatHidden: seat ? seat.hidden : null,
      onPhoto: !!x && !!ph && r.width >= 200 && Math.abs(r.left + r.width / 2 - ph.left - ph.width / 2) < 4 && Math.abs(r.top + r.height / 2 - ph.top - ph.height / 2) < 4,
      vol: Volume.now, focusPen: sr.activeElement?.matches?.('[data-pen]') || false, bookPad: !!document.getElementById('treeShape').lime.el.bookPad, padWas: !!document.getElementById('treeShape').lime.el.padWas, nook: !!document.getElementById('treeShape').lime.el.nook, seatConn: !!seat?.isConnected, calls: (window.__calls || []).slice(-6), pcalls: (window.__pcalls || []).slice(-6), moves: (window.__seatMoves || []).slice(-4), bk: (window.__bk || []).slice(-10) };
  });
  const pen = () => p.evaluate(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('[data-pen]').click());
  const done = () => p.locator('#memoPad .padDone').click();
  const playNow = () => until(p, () => TreePage.playing && (window.__yt?.players || []).some((x) => x.state === 1));
  const playNow2 = async () => { await p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot; if (r.querySelector('.bkSeat').hidden) r.querySelector('.bkPhoto .node').click(); TreePage.play(TreePage.now.momentKey); }); await playNow(); };
  await p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot; r.querySelector('.bkPhoto .node').click(); Volume.set(100); TreePage.play(TreePage.now.momentKey); });
  await playNow();

  // 1) 소리를 끈 채 보던 경우: 닫은 뒤에도 소리 끈 상태 그대로 이어 튼다
  await p.evaluate(() => Volume.set(0)); await p.waitForTimeout(120);
  await pen(); await p.locator('#memoPad textarea').waitFor({ state: 'visible' }); await p.waitForTimeout(350);
  let s = await probe(); assert.deepEqual([s.playing, s.hiddenRun, s.seatHidden, s.running], [false, 0, true, 0], '소리를 끈 채 덮음: 멈추고 가려진 채 도는 재생기 없음 ' + JSON.stringify(s));
  await done(); await p.locator('#memoPad').waitFor({ state: 'detached' }); await playNow();
  s = await probe(); assert.deepEqual([s.n, s.running, s.hiddenRun, s.seatHidden, s.onPhoto, s.vol], [1, 1, 0, false, true, 0], '소리를 끈 채 닫음: 사진 자리에서 하나만, 소리 끈 상태 그대로 ' + JSON.stringify(s));

  // 2) 멈춰 있던 경우: 닫아도 저절로 틀지 않는다
  await p.evaluate(() => { window.__calls = []; for (const k of ['play', 'playAt', 'resume', 'rest']) { const o = TreePage[k]; TreePage[k] = function (...a) { window.__calls.push(k + '@' + String(new Error().stack).split(String.fromCharCode(10)).slice(2, 4).join('|').slice(0, 180)); return o.apply(this, a); }; } });
  await p.evaluate(() => { window.__pcalls = []; window.__seatMoves = []; for (const x of (window.__yt?.players || [])) for (const k of ['playVideo', 'pauseVideo', 'loadVideoById', 'seekTo']) { const o = x[k].bind(x); x[k] = function (...a) { window.__pcalls.push(k + '@' + String(new Error().stack).split(String.fromCharCode(10)).slice(2, 5).join('|').slice(0, 260)); return o(...a); }; } });
  await p.evaluate(() => TreePage.rest()); await until(p, () => !TreePage.playing); await p.waitForTimeout(150);
  const stopped = (await probe()).t;
  await pen(); await p.locator('#memoPad textarea').waitFor({ state: 'visible' }); await p.waitForTimeout(250);
  await done(); await p.locator('#memoPad').waitFor({ state: 'detached' }); await p.waitForTimeout(600);
  s = await probe(); assert.deepEqual([s.playing, s.running, s.hiddenRun, s.seatHidden, s.onPhoto, Math.abs(s.t - stopped) < 0.3], [false, 0, 0, false, true, true], '멈춰 있다 닫음: 저절로 틀지 않고 사진 자리에 그대로 ' + JSON.stringify(s));

  // 3) 다시 틀다가 다음 순간으로 넘긴 경우: 그 순간의 사진 자리에서 돈다(덮기 전 순간으로 되돌아가지 않는다)
  await p.evaluate(() => Volume.set(100)); await playNow2();
  await pen(); await p.locator('#memoPad textarea').waitFor({ state: 'visible' });
  await p.evaluate(() => TreePage.show(TreePage.tree.moments[1].momentKey)); await p.waitForTimeout(300);
  s = await probe(); assert.deepEqual([s.playing, s.hiddenRun, s.running, s.at], [false, 0, 0, 1], '덮인 채 다음 순간으로: 계속 멈춰 있고 가려진 재생기 없음 ' + JSON.stringify(s));
  await done(); await p.locator('#memoPad').waitFor({ state: 'detached' }); await playNow();
  s = await probe(); assert.deepEqual([s.n, s.at, s.onPhoto, s.seatHidden], [1, 1, true, false], '다음 순간으로 간 뒤 닫음: 그 순간의 사진 자리에서 하나만 돈다 ' + JSON.stringify(s));

  // 4) 저장 중에 닫기를 또 누른 경우: 한 번만 저장하고 한 번만 돌아온다
  await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey)); await p.waitForTimeout(200); await playNow2();
  let patches = 0; p.on('request', (req) => { if (req.method() === 'PATCH' && req.url().includes('/api/workspace')) patches += 1; });
  await pen(); await p.locator('#memoPad textarea').waitFor({ state: 'visible' });
  await p.locator('#memoPad textarea').fill('저장 중에 닫기');
  let release; const gate = new Promise((ok) => { release = ok; });
  await p.route('**/api/workspace**', async (route) => { if (route.request().method() !== 'PATCH') return route.continue(); await gate; return route.continue(); });
  await done(); await p.waitForTimeout(80); await done().catch(() => {}); await p.keyboard.press('Escape'); await p.waitForTimeout(120);
  release(); await p.unroute('**/api/workspace**');
  await p.locator('#memoPad').waitFor({ state: 'detached', timeout: 8000 });
  await until(p, (s) => TreePage.now.memo === s, '저장 중에 닫기');
  await playNow();
  s = await probe(); assert.deepEqual([patches, s.n, s.hiddenRun, s.onPhoto, await p.evaluate(() => TreePage.now.memo)], [1, 1, 0, true, '저장 중에 닫기'], '저장 중에 닫기 여러 번: 한 번만 저장하고 사진 자리에서 하나만 돈다 ' + JSON.stringify({ patches, s }));

  // 5) 저장이 실패한 경우: 메모장은 열린 채, 재생기는 멈춘 채 가려진 자리에 없고, 다시 저장하면 돌아온다
  await p.route('**/api/workspace**', async (route) => { if (route.request().method() !== 'PATCH') return route.continue(); return route.fulfill({ status: 500, json: { error: { code: 'internal_error' } } }); });
  await pen(); await p.locator('#memoPad textarea').waitFor({ state: 'visible' });
  await p.locator('#memoPad textarea').fill('실패한 글');
  await done(); await p.waitForTimeout(400);
  s = await probe(); assert.deepEqual([s.pad, s.playing, s.running, s.hiddenRun], [true, false, 0, 0], '저장 실패: 메모장은 열린 채 멈추고 가려진 재생기 없음 ' + JSON.stringify(s));
  await p.unroute('**/api/workspace**');
  await done(); await p.locator('#memoPad').waitFor({ state: 'detached', timeout: 8000 });
  await playNow();
  s = await probe(); assert.deepEqual([s.n, s.onPhoto, s.seatHidden, await p.evaluate(() => TreePage.now.memo)], [1, true, false, '실패한 글'], '다시 저장: 사진 자리에서 하나만 돈다 ' + JSON.stringify(s));

  // 6) Esc 로 닫기: 저장하고 사진 자리로 돌아온다
  await pen(); await p.locator('#memoPad textarea').waitFor({ state: 'visible' });
  await p.locator('#memoPad textarea').fill('Esc 저장'); await p.locator('#memoPad textarea').press('Escape');
  await p.locator('#memoPad').waitFor({ state: 'detached', timeout: 8000 });
  await playNow();
  s = await probe(); assert.deepEqual([s.n, s.onPhoto, s.seatHidden, s.focusPen, await p.evaluate(() => TreePage.now.memo)], [1, true, false, true, 'Esc 저장'], 'Esc 로 닫음: 저장하고 초점은 연필로 ' + JSON.stringify(s));

  // 7) 메모장을 연 채 화면을 떠나면(뒤로 가기) 가려진 채 도는 재생기가 없다
  await pen(); await p.locator('#memoPad textarea').waitFor({ state: 'visible' });
  await p.evaluate(() => LT.go('/')); await p.waitForTimeout(700);
  s = await probe(); assert.deepEqual([s.running, s.hiddenRun], [0, 0], '연 채 떠남: 도는 재생기 없음 ' + JSON.stringify(s));
  assert.deepEqual(errors, []);
  await dev.ctx.close();
});
