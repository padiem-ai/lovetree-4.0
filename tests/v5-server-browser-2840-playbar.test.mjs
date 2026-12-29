// 재생바 아래의 조절 줄(#3378): 시간 · 재생/멈춤 · 5초 앞뒤 · 구간 반복 · 배속 · 영상 보기 · 접기. 유튜브는 가짜 재생기(영상 길이 60초)로만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';
import { open51, tapPlay } from './helpers/v5-server-2840-tree.mjs';
import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const tube = (i, start = 10, end = 30) => ({ momentKey: 'bar-moment-000' + i, id: 'widevideo0' + i, start, hit: start + 2, end, note: '장면 ' + i, memo: '', whole: false, out: false, shape: '하트', vertical: false, videoTitle: '영상 ' + i, at: new Date(2026, 5, 10 + i).getTime() });
const start = async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 });
const save = (p, moments, name = '조절 줄 트리') => p.evaluate(async ({ moments, name }) => (await account.save({ name, skin: 'mind', moments })).key, { moments, name });
const bar = (p, k) => p.locator('#playbar [data-k="' + k + '"]');
const tap = (p, k) => bar(p, k).evaluate((b) => b.click());
const at = (p) => p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).at(-1).getCurrentTime());
const goto = (p, t) => p.evaluate((t) => window.__yt.players.filter((x) => !x.destroyed).at(-1).seekTo(t), t);
const shown = (p) => p.locator('#playbar .pbRow button:visible').evaluateAll((l) => l.map((b) => b.dataset.k));
// 시간 글은 잘리지 않고 단추와 겹치지 않으며, 단추는 줄 밖으로 나가지 않는다
const room = async (p, say) => assert.deepEqual(await p.evaluate(() => { const row = document.querySelector('#playbar .pbRow'), r = row.getBoundingClientRect(), list = [...row.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect()), text = [...row.querySelectorAll('.pbTime b, .pbTime i')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().right); return { text: Math.max(...text) <= list[0].left + .5, out: list.every((q) => q.left >= r.left - .5 && q.right <= r.right + .5) }; }), { text: true, out: true }, String(say));
// 재생기 위에는 아무것도 없고 200×200 이상, 누름 칸은 44px 이상, 가로 넘침 없음
const clean = async (p, slot) => {
  const got = await p.evaluate((slot) => { const f = document.querySelector(slot).getBoundingClientRect(), over = []; for (let i = 1; i < 12; i += 1) for (let j = 1; j < 12; j += 1) { const e = document.elementFromPoint(f.left + f.width * i / 12, f.top + f.height * j / 12); if (e?.closest('#playbar')) over.push(e.dataset.k || e.className); } const small = [...document.querySelectorAll('#playbar button')].filter((b) => b.getClientRects().length).map((b) => [b.dataset.k, b.getBoundingClientRect()]).filter(([, r]) => r.width < 43.5 || r.height < 43.5).map(([k]) => k); return { over, small, big: f.width >= 200 && f.height >= 200, wide: document.documentElement.scrollWidth <= innerWidth }; }, slot);
  assert.deepEqual(got, { over: [], small: [], big: true, wide: true });
};

test('#3378 넓은 화면: 재생바 바로 아래 한 줄. 시간 · 멈춤 · 5초 앞뒤 · 구간 반복 · 재생기가 알려 준 배속 · 영상 보기 · 접은 것 기억', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/'); const key = await save(p, [tube(1), tube(2)]); await open51(dev, key);
  assert.equal(await p.evaluate(() => document.getElementById('playbar').previousElementSibling.id), 'seg', '재생바의 바로 아래');
  await tapPlay(p); await until(p, () => !document.querySelector('#playbar [data-k=back]').disabled);
  assert.deepEqual(await shown(p), ['back', 'play', 'next', 'loop', 'rate', 'view', 'fold']); assert.match(await p.locator('#playbar .pbTime').textContent(), /^0:1\d \/ 1:00$/); await clean(p, '#seeSlot'); await room(p, 1366);
  // 멈춘 채로 5초 앞뒤: 멈춰 있는 것이 그대로다
  await tap(p, 'play'); await until(p, () => !TreePage.playing); await until(p, () => document.querySelector('#playbar [data-k=play]').getAttribute('aria-label') === '재생'); assert.equal(await bar(p, 'play').getAttribute('aria-label'), '재생'); const held = await at(p);
  await tap(p, 'next'); assert.ok(Math.abs(await at(p) - held - 5) < .2); await tap(p, 'back'); assert.ok(Math.abs(await at(p) - held) < .2); await p.waitForTimeout(400); assert.ok(Math.abs(await at(p) - held) < .2, '옮겨도 멈춘 채다');
  // 글쇠로도 쓴다
  await bar(p, 'play').focus(); await p.keyboard.press('Enter'); await until(p, () => TreePage.playing);
  // 구간 반복: 끝(30초)에 닿으면 같은 순간의 처음(10초)으로
  await tap(p, 'loop'); assert.equal(await bar(p, 'loop').getAttribute('aria-pressed'), 'true'); await goto(p, 29.6); await until(p, () => window.__yt.players.filter((x) => !x.destroyed).at(-1).getCurrentTime() < 14); assert.equal(await p.evaluate(() => TreePage.at), 0, '다음 순간으로 넘어가지 않는다'); assert.equal(await p.evaluate(() => TreePage.playing), true);
  // 반복을 끄고 구간 끝을 넘겨 가면 그 영상을 이어 본다
  await tap(p, 'loop'); await goto(p, 27); await p.waitForTimeout(400); await tap(p, 'next'); await p.waitForTimeout(600); assert.ok(await at(p) > 31); assert.equal(await p.evaluate(() => TreePage.at), 0);
  // 배속: 재생기가 알려 준 값만
  await tap(p, 'rate'); assert.deepEqual(await p.locator('#pbMore button').allInnerTexts(), ['0.5×', '1×', '1.5×', '2×']); await tap(p, 'r1.5'); await until(p, () => document.querySelector('#playbar [data-k=rate]').textContent === '1.5×'); assert.equal(await p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).at(-1).speed), 1.5); await clean(p, '#seeSlot');
  await p.evaluate(() => { window.__yt.rates = [1]; }); await until(p, () => document.querySelector('#playbar [data-k=rate]').hidden);
  // 영상 보기: 있는 넓게 · 영상만 · 전체 화면을 부른다
  await tap(p, 'view'); assert.deepEqual(await p.locator('#pbMore button').allInnerTexts(), ['트리 반복', '넓게', '영상만', '전체 화면']); await tap(p, 'wide'); await until(p, () => document.getElementById('treePage').classList.contains('wide')); await clean(p, '#seeSlot'); await p.locator('#seeViewWide').evaluate((b) => b.click()); assert.equal(await p.evaluate(() => document.getElementById('treePage').classList.contains('wide')), false);
  // 접으면 재생바와 펴기 단추만. 이 기기에 기억한다
  await tap(p, 'fold'); assert.deepEqual(await shown(p), ['fold']); assert.equal(await bar(p, 'fold').getAttribute('aria-expanded'), 'false'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.playbar')), '0');
  await open51(dev, key); await until(p, () => !!document.getElementById('playbar')); assert.deepEqual(await shown(p), ['fold']); await tap(p, 'fold'); assert.equal((await shown(p)).includes('play'), true); assert.deepEqual(errors, []);
});

test('#3378 휴대폰: 영상 카드 바로 아래 한 줄에 들어가고 배속과 영상 보기는 더 보기로 간다. 남의 트리에서는 반복만 되고 저장하지 않는다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), mine = await device(browser, server.origin, { width: 1366 }); await mine.go('/v51/'); const key = await save(mine.p, [tube(1), tube(2)]), SHARE = 'share' + 'B'.repeat(20); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const dev = await device(browser, server.origin, { width: 390, as: 'subject-b' }), { p, errors } = dev, writes = []; p.on('request', (r) => { if (r.method() !== 'GET' && /workspace|tree-extras/.test(r.url())) writes.push(r.url()); });
  await dev.go('/v51/tree?t=' + SHARE); await until(p, () => !!TreePage.tree); await tapPlay(p); await until(p, () => { const b = document.querySelector('#pkCine #playbar [data-k=back]'); return !!b && !b.disabled; });
  assert.deepEqual(await shown(p), ['fold'], '처음 온 휴대폰은 접힌 채'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.playbar')), null); await tap(p, 'fold'); await until(p, () => !document.getElementById('playbar').classList.contains('folded')); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.playbar')), '1', '펴면 그때부터 기억');
  assert.deepEqual(await shown(p), ['back', 'play', 'next', 'loop', 'more', 'fold']); const rows = await p.locator('#playbar .pbRow').evaluate((r) => ({ one: r.getBoundingClientRect().height <= 48, fits: r.scrollWidth <= r.clientWidth })); assert.deepEqual(rows, { one: true, fits: true }); await clean(p, '#pkCard');
  await tap(p, 'more'); assert.deepEqual(await p.locator('#pbMore button').allInnerTexts(), ['0.5×', '1×', '1.5×', '2×', '트리 반복', '전체 화면']); await clean(p, '#pkCard'); await tap(p, 'more');
  await tap(p, 'loop'); await goto(p, 29.6); await until(p, () => window.__yt.players.filter((x) => !x.destroyed).at(-1).getCurrentTime() < 14); assert.equal(await p.evaluate(() => TreePage.at), 0); assert.deepEqual(writes, []); assert.deepEqual(errors, []);
});

test('#3378 틱톡에는 배속이 없다. 다른 말에서는 줄을 두지 않는다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), stamp = '2026-12-01T00:00:00.000Z';
  const clip = { id: 'bar-tiktok-0001', parentId: null, title: '틱톡 1', note: '한마디', emotion: '설렘', date: '2026-12-01', url: ttUrl(TT(1)), links: [], createdAt: stamp, relation: '', platform: 'tiktok', videoId: TT(1), startSeconds: 10, endSeconds: 13, mediaMetadata: { title: '틱톡 1', thumbnail: 'https://p16-sign.tiktokcdn-us.com/1.jpg' } };
  const tree = { id: 'bar-tik-tree-01', subject: '틱톡', title: '틱톡 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: [clip] };
  assert.equal((await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [tree] }, expectedRevision: 0, clientKey: 'bar-tik', requestHash: 'bar-tik' })).status, 'saved');
  const dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await installTikTokFake(dev.ctx, PNG); await open51(dev, tree.id);
  await p.locator('#seeStill').evaluate((b) => b.click()); await p.locator('.ttGo').waitFor(); await p.locator('.ttGo').click(); await until(p, () => { const b = document.querySelector('#playbar [data-k=back]'); return !!b && !b.disabled; });
  assert.deepEqual(await shown(p), ['back', 'play', 'next', 'loop', 'view', 'fold']); assert.deepEqual(errors, []);
  await dev.ctx.addInitScript(() => localStorage.setItem('lt72.lang', 'en')); await p.reload({ waitUntil: 'load' }); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree); await p.waitForTimeout(800); assert.equal(await p.locator('#playbar').count(), 0);
});

test('#3378 [⋯] 에서 내린 것이 이 줄에서 모두 된다: 트리 반복 · 넓게 · 영상만 · 전체 화면. 글쇠 초점의 재생 단추는 줄을 덮지 않고, 눕힌 휴대폰과 세로 영상에서 재생기를 줄이거나 덮지 않는다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/'); const key = await save(p, [tube(1), tube(2)]); await open51(dev, key); await tapPlay(p); await until(p, () => !document.querySelector('#playbar [data-k=back]').disabled);
  const item = async (k) => { if (!await p.locator('#pbMore').isVisible()) await tap(p, 'view'); await tap(p, k); };
  // 트리 반복: 마지막 순간이 끝나면 처음으로
  await item('all'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.loop') ?? localStorage.getItem('loop')), '1'); await p.evaluate(() => TreePage.play(TreePage.tree.moments[1].momentKey)); await until(p, () => TreePage.at === 1 && TreePage.playing); await p.waitForTimeout(400); await goto(p, 29.6); await until(p, () => TreePage.at === 0);
  // 넓게 · 영상만 · 전체 화면: 켜고, 같은 줄에서 다시 끈다
  const has = (sel, cls) => p.evaluate(([sel, cls]) => document.querySelector(sel).classList.contains(cls), [sel, cls]);
  for (const [k, sel, cls] of [['wide', '#treePage', 'wide'], ['solo', '#treePage', 'solo'], ['full', '#see', 'fs']]) { await item(k); await until(p, ([sel, cls]) => document.querySelector(sel).classList.contains(cls), [sel, cls]); await p.waitForTimeout(400); assert.equal(await bar(p, 'view').isVisible(), true, k + ': 줄이 남아 있다'); await item(k); await until(p, ([sel, cls]) => !document.querySelector(sel).classList.contains(cls), [sel, cls]); assert.equal(await has(sel, cls), false); }
  // 글쇠로 영상 아래를 지나가면 나타나는 둥근 재생 단추는 줄의 단추를 덮지 않는다
  await p.locator('#seePlay').focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.activeElement.id), 'seePlay'); const over = await p.evaluate(() => { const r = document.getElementById('seePlay').getBoundingClientRect(); return [...document.querySelectorAll('#playbar button')].filter((b) => b.getClientRects().length).filter((b) => { const q = b.getBoundingClientRect(); return q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }).map((b) => b.dataset.k); }); assert.ok(await p.locator('#seePlay').isVisible()); assert.deepEqual(over, []);
  // 눕힌 휴대폰 · 세로 영상: 줄이 있든 없든 재생기의 크기가 같고 위에 아무것도 없다
  for (const [w, h, tall] of [[844, 390, false], [667, 375, true], [390, 844, true]]) {
    const phone = await device(browser, server.origin, { width: 390 }); await phone.p.setViewportSize({ width: w, height: h }); await phone.go('/v51/'); const id = await save(phone.p, [{ ...tube(4), momentKey: 'bar-size-' + w, vertical: tall }], '크기 ' + w); await phone.go('/v51/tree?t=' + encodeURIComponent(id)); await until(phone.p, () => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up')); await phone.p.waitForTimeout(600); await phone.p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(phone.p, () => !!document.querySelector('#playbar [data-k=back]:not([disabled])')); await phone.p.waitForTimeout(1500);
    const lie = w > h, box = lie ? '#seeStage' : '#pkCard', size = () => phone.p.locator(box).evaluate((e) => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]), on = await size(); await tap(phone.p, 'fold'); await phone.p.waitForTimeout(500); assert.deepEqual(await size(), on, '펴도 같은 크기'); await clean(phone.p, box); await room(phone.p, w);
    if (lie) { await bar(phone.p, 'more').evaluate((b) => b.click()); const names = await phone.p.locator('#pbMore button').allInnerTexts(); assert.ok(names.includes('트리 반복') && names.includes('전체 화면') && !names.includes('넓게') && !names.includes('영상만'), w + ' ' + names); }
    if (w === 390) for (const narrow of [360, 320]) { await phone.p.setViewportSize({ width: narrow, height: 780 }); await phone.p.waitForTimeout(700); await room(phone.p, narrow); }
    if (w === 390) { await phone.p.setViewportSize({ width: w, height: h }); await phone.p.waitForTimeout(700); }
    await phone.p.addStyleTag({ content: '#playbar{display:none!important}' }); await phone.p.waitForTimeout(500); assert.deepEqual(await size(), on, w + 'x' + h); await phone.ctx.close();
  }
  assert.deepEqual(errors, []);
});

test('#3378 둥근 재생 단추에 초점이 있을 때 바로 다른 단추를 눌러도 줄이 밀리지 않고 눌린다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await p.setViewportSize({ width: 768, height: 800 }); await dev.go('/v51/'); const key = await save(p, [tube(1), tube(2)]); await open51(dev, key); await tapPlay(p); await until(p, () => !!document.querySelector('#playbar [data-k=back]:not([disabled])'));
  const box = () => p.locator('#seeNext').evaluate((e) => Math.round(e.getBoundingClientRect().x)); await p.locator('#seePlay').focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); const x = await box(); await p.locator('#seeNext').click(); assert.equal(await p.evaluate(() => TreePage.at), 1); assert.equal(await box(), x); assert.deepEqual(errors, []);
});

test('#3378 줄이 차지한 높이만큼 다른 것이 밀리지 않는다: 펴든 접든 재생바 아래 · 모양 칸의 자리가 같고, 재생기는 200×200 이상이며 펴기 단추는 다른 것에 가리지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/'); const key = await save(p, [tube(1), tube(2)]);
  for (const [width, height] of [[1366, 900], [1366, 768], [768, 1024]]) {
    await p.setViewportSize({ width, height }); await open51(dev, key); await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => !!document.querySelector('#playbar [data-k=back]:not([disabled])')); await p.waitForTimeout(700);
    const places = () => p.evaluate(() => ['seeFoot', 'say', 'seeTree'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, Math.round(r.y), Math.round(r.height)]; }));
    const film = () => p.locator('#seeStage').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    const open = await places(), small = await film(); await tap(p, 'fold'); await p.waitForTimeout(600); assert.deepEqual(await places(), open, width + 'x' + height + ' 접어도 같은 자리'); const folded = await film(); assert.ok(folded > small && small >= 200, width + 'x' + height + ' ' + small + ' → ' + folded);
    assert.deepEqual(await bar(p, 'fold').evaluate((b) => { const r = b.getBoundingClientRect(), out = []; for (const [x, y] of [[.5, .1], [.5, .5], [.5, .9], [.1, .5], [.9, .5]]) { const e = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); if (!b.contains(e)) out.push(e?.id || e?.tagName); } return [r.width >= 43.5 && r.height >= 43.5, out]; }), [true, []]);
    // 줄이 아예 없는 화면과 견준다
    await p.evaluate(() => { const b = document.getElementById('playbar'); window.__bar = [b.parentNode, b]; b.hidden = true; }); await p.addStyleTag({ content: '#playbar{display:none!important}#see>#seg{height:28px!important}' }); await p.evaluate(() => { const st = document.getElementById('seeStage').style; st.height = st.width = st.marginInline = ''; }); const none = await p.evaluate(() => { const st = document.getElementById('seeStage').style; st.height = st.width = st.marginInline = ''; return ['seeFoot', 'say', 'seeTree'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, Math.round(r.y), Math.round(r.height)]; }); });
    assert.deepEqual(open, none, width + 'x' + height + ' 줄이 없을 때와 같은 자리'); await p.evaluate(() => localStorage.removeItem('lt72.playbar')); await p.reload(); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree);
  }
  assert.deepEqual(errors, []);
});

test('#3378 재생 중에 옮긴 직후의 "받는 중"에 또 옮겨도 멈추지 않는다. 멈춘 채 옮기면 재생이 스치지 않는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/'); const key = await save(p, [tube(1, 10, 50), tube(2)]); await open51(dev, key); await tapPlay(p); await until(p, () => !!document.querySelector('#playbar [data-k=back]:not([disabled])'));
  const last = () => p.evaluate(() => { const x = window.__yt.players.filter((y) => !y.destroyed).at(-1); return [x.getPlayerState(), Math.round(x.getCurrentTime())]; });
  await p.evaluate(() => { const x = window.__yt.players.filter((y) => !y.destroyed).at(-1); x.offset = x.getCurrentTime(); x.state = 3; }); const [, a] = await last(); await tap(p, 'next'); const [state, b] = await last(); assert.equal(state, 1, '재생을 이어 간다'); assert.ok(b - a >= 4, a + ' → ' + b);
  // '받는 중'이라 재생기의 시각이 그대로여도 누른 만큼 옮긴다
  await p.evaluate(() => { const x = window.__yt.players.filter((y) => !y.destroyed).at(-1); window.__to = []; const at = x.getCurrentTime(), seek = x.seekTo.bind(x); x.getCurrentTime = () => at; x.state = 3; x.seekTo = (t) => { window.__to.push(Math.round(t - at)); seek(t); x.state = 3; }; x.playVideo = () => {}; }); await p.waitForTimeout(900); await tap(p, 'next'); await tap(p, 'next'); await tap(p, 'next'); assert.deepEqual(await p.evaluate(() => window.__to), [5, 10, 15]);
  await p.evaluate(() => { const x = window.__yt.players.filter((y) => !y.destroyed).at(-1); delete x.getCurrentTime; delete x.seekTo; delete x.playVideo; x.state = 2; x.playVideo(); });
  await tap(p, 'play'); await until(p, () => !TreePage.playing);
  await p.evaluate(() => { const x = window.__yt.players.filter((y) => !y.destroyed).at(-1); window.__plays = 0; const play = x.playVideo.bind(x); x.playVideo = () => { window.__plays += 1; play(); }; }); const [, c] = await last(); await tap(p, 'next'); await tap(p, 'back'); await tap(p, 'next'); assert.deepEqual(await last(), [2, c + 5]); assert.equal(await p.evaluate(() => window.__plays), 0); assert.deepEqual(errors, []);
});


test('#3378 덜어 낸 높이만큼 너비도 16:9 로 줄여 가운데에 두고(세로 영상은 그대로), 순간을 바꾸면 배속은 1배가 되며, 눕힌 휴대폰의 화면 가득 단추는 조절 줄과 겹치지 않는다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p, errors } = dev; await dev.go('/v51/'); const key = await save(p, [tube(1), tube(2), { ...tube(3), vertical: true }]); await open51(dev, key); await tapPlay(p); await until(p, () => !!document.querySelector('#playbar [data-k=back]:not([disabled])'));
  const film = () => p.evaluate(() => { const s = document.getElementById('seeStage'), r = s.getBoundingClientRect(), c = document.getElementById('see').getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left - c.left, right: c.right - r.right, set: s.style.width }; });
  const fits = async (say) => { const f = await film(); assert.ok(Math.abs(f.w - f.h * 16 / 9) <= 2 && Math.abs(f.left - f.right) <= 2 && f.left >= -.5 && f.w >= 200 && f.h >= 200, say + ' ' + JSON.stringify(f)); };
  await p.waitForTimeout(700); await fits('폈을 때'); await tap(p, 'fold'); await p.waitForTimeout(700); await fits('접었을 때'); await tap(p, 'fold');
  // 재생기를 이어 쓰든 새로 만들든 다음 순간은 1배
  await tap(p, 'rate'); await tap(p, 'r1.5'); await until(p, () => document.querySelector('#playbar [data-k=rate]').textContent === '1.5×'); await p.evaluate(() => TreePage.play(TreePage.tree.moments[1].momentKey)); await until(p, () => TreePage.at === 1 && TreePage.playing && document.querySelector('#playbar [data-k=rate]').textContent === '1×'); assert.equal(await p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).at(-1).getPlaybackRate()), 1);
  await p.evaluate(() => TreePage.play(TreePage.tree.moments[2].momentKey)); await p.waitForTimeout(900); assert.equal((await film()).set, '', '세로 영상은 너비를 건드리지 않는다');
  for (const [w, h] of [[844, 390], [667, 375]]) {
    const phone = await device(browser, server.origin, { width: 390 }); await phone.p.setViewportSize({ width: w, height: h }); await phone.go('/v51/'); const id = await save(phone.p, [{ ...tube(4), momentKey: 'bar-lie-' + w }], '눕힘 ' + w); await phone.go('/v51/tree?t=' + encodeURIComponent(id)); await until(phone.p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('pkGrowL')?.getClientRects().length && !!document.querySelector('#playbar [data-k=fold]'));
    for (const say of ['접힘', '폄']) {
      await phone.p.waitForTimeout(500);
      assert.deepEqual(await phone.p.evaluate(() => { const hit = (b) => { const a = getComputedStyle(b, '::after'), r = b.getBoundingClientRect(); return a.content !== 'none' && a.position === 'absolute' ? [Math.min(r.left, r.left + parseFloat(a.left)), Math.min(r.top, r.top + parseFloat(a.top)), Math.max(r.right, r.right - parseFloat(a.right)), Math.max(r.bottom, r.bottom - parseFloat(a.bottom))] : [r.left, r.top, r.right, r.bottom]; }, g = hit(document.getElementById('pkGrowL')); return [document.getElementById('seeStill'), ...document.querySelectorAll('#playbar button')].filter((b) => b.getClientRects().length).filter((b) => { const x = hit(b); return Math.min(x[2], g[2]) - Math.max(x[0], g[0]) > .5 && Math.min(x[3], g[3]) - Math.max(x[1], g[1]) > .5; }).map((b) => b.dataset.k || b.id); }), [], w + ' ' + say);
      await tap(phone.p, 'fold');
    }
    await phone.ctx.close();
  }
  assert.deepEqual(errors, []);
});
