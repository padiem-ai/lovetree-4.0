// 러브트리 5.1 트리 화면(넓은 화면): 확정 디자인 v7.12 의 35 · 36 · 37 · 43 — 느낌 이름 · 메모 종이 · 메모장 · 떼어 둔 속마음 · 댓글 · 느낌 한꺼번에 고르기(#3213 #3215).
// 나만 보기 메모가 남에게 가는 응답과 공유에 섞이지 않는 것을 함께 본다. 760px 이하의 속마음과 댓글은 바뀌지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, LANGS5, device, page, launchV5BrowserWithYouTubeFake, startV5Server, Down } from './helpers/v5-server-2840.mjs';
import { clean51, open51, tapPlay, press51 } from './helpers/v5-server-2840-tree.mjs';
import { reelWorld, openReel, toMoment, MINE } from './helpers/v51-reel11.mjs';
import { document as storyDoc } from './helpers/v5-story-books.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const SHARE = 'share' + 'N'.repeat(20), SECRET = '아무에게도 보이지 않는 메모', LOOSE = '떼어 둔 비밀', id = (i) => 'note-moment-' + String(i).padStart(4, '0');
const make = (n, over = () => ({})) => Array.from({ length: n }, (_, i) => ({ momentKey: id(i), id: 'notevideo' + String(i).padStart(2, '0'), start: 10, hit: 14, end: 40, note: '장면 ' + i, memo: '', whole: false, out: false, shape: '', vertical: false, videoTitle: '영상 ' + i, ...over(i) }));
const start = async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const save = (dev, moments, more = {}) => dev.p.evaluate(async ({ moments, more }) => (await account.save({ name: '메모 트리', skin: 'mind', moments, ...more })).key, { moments, more });
const lines = (p) => p.evaluate(() => [...document.querySelectorAll('#letter .ltRows li .ltText')].map((e) => e.textContent));
const strip = (p, which) => p.locator('#see [data-strip=' + which + ']').click();
// 넓은 화면의 쓰는 칸에 적고 보낸다
const jot = async (p, text) => { await p.locator('#letter .ltWrite input').fill(text); await p.locator('#letter .ltSend').click(); await until(p, (text) => [...document.querySelectorAll('#letter .ltText')].some((e) => e.textContent === text), text); };
const publish = async (server, dev, key) => { await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE }); const rows = await server.shareRepo.list({ productId: 'lovetree', subjectId: 'subject-a', activeOnly: true }); server.communityRepo.seedShares(rows); await dev.p.evaluate(() => ServerApi.probe?.()); };

test('#3213 36: 메모 종이 — 메모가 있으면 먼저 보이고, 적은 줄 · 고른 모양 · 떼기와 되돌리기가 새로 고쳐도 남는다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(4, (i) => i ? {} : { memo: '첫 줄\n둘째 줄', ticks: [{ line: 1, t: 12 }] })); await open51(dev, key);
  // 메모가 있는 내 트리는 종이가 먼저. [댓글 · 메모]는 쓰는 줄 안에 있다
  assert.deepEqual(await p.evaluate(() => [document.querySelector('#letter .swap [aria-pressed=true]').dataset.strip, document.getElementById('band').hidden, document.getElementById('say').getClientRects().length]), ['memo', true, 0]);
  assert.deepEqual(await lines(p), ['첫 줄', '둘째 줄']); assert.deepEqual(await p.locator('#letter .ltTime').allInnerTexts(), ['0:12'], '초를 찍은 줄에만 초가 있다');
  await p.locator('#letter .mkShapes button').first().waitFor({state:'attached'});
  assert.deepEqual(await p.locator('#letter .mkShapes button').evaluateAll((l) => l.map((b) => b.dataset.pick)), ['shape:stick', 'shape:letter', 'shape:sub', 'shape:tv']); assert.equal(await p.locator('#letter .mkShapes [aria-pressed=true]').getAttribute('data-pick'), 'shape:stick', '짧은 글의 기본은 포스트잇'); assert.equal(await p.locator('#letter .ltOpen').innerText(), '속마음 · 나만 보기');
  for (const w of [1366, 768]) { await p.setViewportSize({ width: w, height: w === 768 ? 1024 : 900 }); await p.waitForTimeout(200); await clean51(dev, w + ' 메모 종이', '#letter'); }
  await p.setViewportSize({ width: 1366, height: 900 });
  // 아직 틀지 않았어도 초를 누르면 그 순간이 나온다
  await p.locator('#letter .ltTime').click(); await until(p, () => TreePage.playing);
  // 쓰기 시작한 초로 남는다. 글자는 태그가 되지 않는다
  await until(p, () => TreePage.time > 10.5); await jot(p, '<b>셋째</b>'); assert.equal(await p.locator('#letter .ltText b').count(), 0);
  const mark = await p.evaluate(() => TreePage.now.ticks.find((x) => x.line === 2)); assert.ok(mark.t >= 10 && mark.t < 40, JSON.stringify(mark));
  await open51(dev, key); assert.deepEqual((await lines(p)).sort(), ['<b>셋째</b>', '둘째 줄', '첫 줄']);
  // 붙이기 · 자막: 고른 모양이 남는다. 재생기 위에는 아무것도 없다
  await p.locator('#letter .stWait').waitFor({ state: 'attached' }); await tapPlay(p); await until(p, () => !!document.querySelector('#letter .stNote'));
  await p.evaluate(() => document.getElementById('seeStage').scrollIntoView({ block: 'center' })); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const over = await p.evaluate(() => { const f = document.getElementById('seeSlot').getBoundingClientRect(), out = []; for (let i = 1; i < 12; i += 1) for (let j = 1; j < 12; j += 1) { const e = document.elementFromPoint(f.left + f.width * i / 12, f.top + f.height * j / 12); if (!e?.closest('#seeSlot')) out.push(e?.id || e?.className); } return [out, f.width >= 200 && f.height >= 200]; });
  assert.deepEqual(over, [[], true]);
  await p.locator('#letter .stNote').click(); await p.locator('#tapeRail .tape').first().waitFor(); await p.waitForTimeout(600); await open51(dev, key); await p.waitForFunction(() => document.getElementById('letter')?.dataset.view === 'stick', null, { timeout: 5000 }); await p.locator('#tapeRail .tape').first().waitFor({ timeout: 5000 }); assert.equal(await p.locator('#tapeRail .tape').count(), 1, '뗀 테이프가 남는다');
  await p.locator('#letter [data-pick="shape:sub"]').click(); await tapPlay(p); await until(p, () => TreePage.playing);
  const tickTimes = await p.evaluate(() => TreePage.now.ticks.map((x) => x.t));
  await p.evaluate((t) => TreePage.seek(t), Math.max(10, Math.min(...tickTimes, 12) - 0.4));
  await p.waitForFunction(() => document.getElementById('subLine').innerText.trim() === '', null, { timeout: 5000 });
  await p.evaluate(() => TreePage.seek(12.2));
  await p.waitForFunction(() => document.querySelector('#subLine b')?.textContent === '둘째 줄', null, { timeout: 5000 });
  assert.equal(await p.locator('#subLine b').textContent(), '둘째 줄', '그 초에 맞는 줄이 나온다');
  assert.equal(await p.locator('#letter .ltShare').count(), 0, '아직 받는 화면이 없는 [자막 영상으로 공유]는 두지 않는다');
  await p.locator('#letter [data-pick="shape:letter"]').click();
  // 떼기 → 트리 아래의 노란 단추 → 되돌리기, 여기에 붙이기, 삭제
  await p.locator('#letter .ltRows li', { hasText: '첫 줄' }).locator('.ltOff').click(); await until(p, () => document.querySelectorAll('#letter .ltRows li').length === 2); assert.match(await p.locator('#trayTab').innerText(), /떼어 둔 속마음\s*1/);
  await p.locator('#toast button', { hasText: '되돌리기' }).click(); await until(p, () => document.querySelectorAll('#letter .ltRows li').length === 3 && document.getElementById('memoTray').hidden);
  await p.locator('#letter .ltRows li', { hasText: '첫 줄' }).locator('.ltOff').click(); await until(p, () => !document.getElementById('memoTray').hidden); await p.locator('#trayTab').click(); await p.locator('#trayList .tnote').waitFor();
  await clean51(dev, '떼어 둔 속마음', '#trayList'); await press51(p, '#seeNext'); await until(p, () => TreePage.at === 1); if (!await p.locator('#trayList .stickHere').isVisible()) await p.locator('#trayTab').click(); await p.locator('#trayList .stickHere').click();
  await until(p, () => TreePage.now.memo === '첫 줄'); await open51(dev, key); assert.equal(await p.evaluate(() => TreePage.tree.moments[1].memo), '첫 줄', '다른 순간에 붙인 것이 남는다');
  assert.deepEqual(dev.errors, []);
});

test('#3213 36: 메모장 — 쓰는 대로 저장하고 초 표시가 제 줄을 따라가며, 다 쓰면 트리로 돌아온다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(3, (i) => i ? {} : { memo: '하나\n둘', ticks: [{ line: 1, t: 20 }] })); await open51(dev, key);
  await tapPlay(p); await until(p, () => TreePage.playing); await p.locator('#letter .ltBig').click(); const ta = p.locator('#memoPad textarea'); await ta.waitFor();
  assert.deepEqual(await p.evaluate(() => [TreePage.playing, document.getElementById('treeShape').getClientRects().length, document.querySelectorAll('#memoPad .tDot').length]), [true, 0, 1], '영상은 멈추지 않고 트리 자리에 펼쳐진다'); await clean51(dev, '메모장', '#memoPad');
  await ta.press('Control+Home'); await ta.type('맨 앞\n'); await until(p, () => document.querySelector('.padSaved').textContent === '저장됨'); assert.deepEqual(await p.evaluate(() => [TreePage.now.memo, TreePage.now.ticks]), ['맨 앞\n하나\n둘', [{ line: 2, t: 20 }]]);
  await ta.press('Control+Home'); await p.locator('.padTick').click(); assert.equal(await p.locator('.padTick').innerText(), '표시 지우기'); await p.locator('.padDone').click(); await p.locator('#memoPad').waitFor({ state: 'detached' });
  await until(p, () => document.activeElement.className === 'ltBig');      // 저장을 마친 뒤 연 단추로 초점이 돌아온다
  await open51(dev, key); const got = await p.evaluate(() => TreePage.now.ticks); assert.deepEqual([got.length, got.at(-1)], [2, { line: 2, t: 20 }]);
  assert.deepEqual(dev.errors, []);
});

test('#3213 36: 메모장 — 저장하지 못하면 종이와 글이 그대로 남고, 다시 되면 저장한 뒤에 닫힌다. 떠나며 못 남긴 글도 다시 열면 있다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(3, (i) => i ? {} : { memo: '하나' })); await open51(dev, key);
  const cut = (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 503, json: { error: { code: 'test_failure' } } })), broken = (v) => (v ? p.route('**/api/**', cut) : p.unroute('**/api/**', cut));
  await p.locator('#letter .ltBig').click(); const ta = p.locator('#memoPad textarea'); await ta.waitFor(); await broken(true); await ta.press('End'); await ta.pressSequentially('\n지켜야 할 글'); await p.locator('.padDone').click();
  await until(p, () => document.querySelector('.padSaved')?.textContent === T('pleaseTryAgain')); assert.equal(await ta.inputValue(), '하나\n지켜야 할 글', '못 남기면 종이와 글이 그대로다'); assert.equal(await p.locator('#toast').isVisible(), true, '알린다');
  await broken(false); await p.locator('.padDone').click(); await p.locator('#memoPad').waitFor({ state: 'detached' }); await until(p, () => TreePage.now.memo === '하나\n지켜야 할 글');
  await p.locator('#letter .ltBig').click(); await broken(true); await ta.press('End'); await ta.pressSequentially(' 더'); await p.evaluate(() => LT.go('/space')); await until(p, () => document.getElementById('treePage').hidden); await p.waitForTimeout(300); await broken(false);
  await p.evaluate((key) => LT.go('/tree?t=' + key), key); await until(p, () => !!TreePage.tree && !document.getElementById('treePage').hidden); await p.locator('#say [data-strip=memo], #letter [data-strip=memo]').first().click(); await p.locator('#letter .ltBig').click(); assert.equal(await ta.inputValue(), '하나\n지켜야 할 글 더'); await p.locator('.padDone').click(); await p.locator('#memoPad').waitFor({ state: 'detached' });
  await open51(dev, key); assert.equal(await p.evaluate(() => TreePage.now.memo), '하나\n지켜야 할 글 더', '새로 고쳐도 남는다'); assert.deepEqual(dev.errors.filter((e) => !/503/.test(e)), []);
});

test('#3213 36: 메모장을 연 채 구간을 끌거나 트리를 새로 읽어도, 메모장 글과 한 줄 칸의 글이 서로 덮지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(3, (i) => i ? {} : { memo: '하나' })); await open51(dev, key);
  await tapPlay(p); await until(p, () => TreePage.playing && !!document.querySelector('#segTrack .grab.end')); await p.locator('#letter .ltBig').click(); const ta = p.locator('#memoPad textarea'); await ta.waitFor(); const old = await p.evaluateHandle(() => TreePage.now);
  const b = await p.locator('#segTrack .grab.end').boundingBox(), end = await p.evaluate(() => TreePage.now.end); await p.mouse.move(b.x + 2, b.y + 8); await p.mouse.down(); await p.mouse.move(b.x + 40, b.y + 8, { steps: 6 }); await p.mouse.up(); await until(p, (end) => TreePage.now.end !== end, end);
  assert.equal(await p.evaluate((old) => TreePage.now !== old, old), true, '순간이 새 것으로 바뀐다');
  const saved = () => until(p, () => document.querySelector('.padSaved').textContent === '저장됨'), line = async (text) => { await p.locator('#letter .ltWrite input').fill(text); await p.locator('#letter .ltSend').click(); await until(p, (text) => TreePage.now.memo.split('\n').includes(text), text); };
  await ta.press('Control+End'); await ta.pressSequentially('\n끈 뒤에 쓴 글'); await saved(); assert.equal(await p.evaluate(() => TreePage.now.memo), '하나\n끈 뒤에 쓴 글', '지금의 순간에 남는다');
  const shut = async () => { await p.locator('.padDone').click(); await p.locator('#memoPad').waitFor({ state: 'detached' }); }; await shut(); await line('한 줄 하나'); await p.locator('#letter .ltBig').click(); assert.equal(await ta.inputValue(), '하나\n끈 뒤에 쓴 글\n한 줄 하나');
  await p.evaluate(() => TreePage.refresh()); await ta.press('Control+End'); await ta.pressSequentially('\n읽은 뒤에 쓴 글'); await p.evaluate(() => TreePage.refresh()); assert.match(await ta.inputValue(), /읽은 뒤에 쓴 글$/, '쓰던 글은 새로 읽어도 남는다'); await saved(); await shut(); await line('한 줄 둘');
  await open51(dev, key); assert.equal(await p.evaluate(() => TreePage.now.memo), '하나\n끈 뒤에 쓴 글\n한 줄 하나\n읽은 뒤에 쓴 글\n한 줄 둘', '서버에도 다 남는다'); assert.deepEqual(dev.errors, []);
});

test('#3213 36: 한 줄 칸에 쓰다 만 글은 다른 순간으로 따라가지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(3, (i) => ({ memo: '메모 ' + i }))); await open51(dev, key);
  const input = p.locator('#letter .ltWrite input'); await input.fill('첫 순간의 글'); await p.evaluate(() => TreePage.refresh()); assert.equal(await input.inputValue(), '첫 순간의 글', '같은 순간을 새로 읽는 것으로는 비우지 않는다');
  await press51(p, '#seeNext'); await until(p, () => TreePage.at === 1); assert.equal(await input.inputValue(), ''); await input.press('Enter'); await p.waitForTimeout(300); await open51(dev, key);
  assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.memo)), ['메모 0', '메모 1', '메모 2']); assert.deepEqual(dev.errors, []);
});

test('#3213 36-3: 나만 보기 메모는 어떤 응답에도 공유에도 섞이지 않고, 켜기 전에 한 번 묻고, 다시 끄면 남에게서 사라진다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(3, (i) => i ? {} : { memo: SECRET + '\n' + LOOSE })); await publish(server, dev, key); await open51(dev, key);
  await p.locator('#letter .ltRows li', { hasText: LOOSE }).locator('.ltOff').click(); await until(p, () => !document.getElementById('memoTray').hidden);
  // 남(손님과 회원)이 이 트리를 열 때 오가는 모든 응답과 화면을 모아 본다
  const look = async (as) => {
    const o = as ? await device(browser, server.origin, { as, width: 1366 }) : await (async () => { const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' }), p = await ctx.newPage(); return { ctx, p, errors: [] }; })();
    let all = ''; o.p.on('response', async (r) => { if (/json|html/.test(r.headers()['content-type'] || '')) all += await r.text().catch(() => ''); });
    await o.p.goto(server.origin + '/v51/tree?t=' + SHARE + '&lang=ko'); await o.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }); await o.p.waitForTimeout(700);
    const seen = await o.p.evaluate(() => ({ text: document.body.innerText, memo: TreePage.tree.moments[0].memo || '', tab: document.querySelector('#see [data-strip=memo]').hidden, form: document.querySelectorAll('#letter .ltSend:not([hidden])').length })); await o.ctx.close(); return { ...seen, all };
  };
  for (const as of ['', 'subject-b']) { const o = await look(as); assert.ok(!(o.all + o.text).includes(SECRET) && !(o.all + o.text).includes(LOOSE), (as || '손님') + ' 응답과 화면에 메모가 없다'); assert.deepEqual([o.memo, o.tab], ['', true], '공개한 메모가 없으면 [메모]도 없다'); }
  // 공유 창에서 만든 글과 주소에도 없다
  await p.locator('#treeSend').click(); await p.locator('#share[open]').waitFor(); const sent = await p.evaluate(() => { const d = document.getElementById('share'); return d.innerText + [...d.querySelectorAll('input,textarea,a')].map((e) => (e.value || '') + ' ' + (e.href || '')).join(' '); }); assert.ok(!sent.includes(SECRET) && !sent.includes(LOOSE)); await p.keyboard.press('Escape');
  // 켜기 전에 한 번 묻는다. 그만두면 아무것도 보내지 않는다
  const puts = []; p.on('request', (r) => { if (/tree-extras/.test(r.url()) && r.method() === 'PUT') puts.push(r.postData() || ''); });
  await p.locator('#letter .ltOpen').click(); await p.locator('#noteAsk[open]').waitFor(); assert.match(await p.locator('#noteAsk').innerText(), /모두에게 보일까요/); await clean51(dev, '메모 공개 묻기', '#noteAsk'); await p.locator('#noteAsk .line').click(); await p.waitForTimeout(500);
  assert.deepEqual([await p.locator('#letter .ltOpen').innerText(), puts.filter((x) => /memoOpen/.test(x)).length], ['속마음 · 나만 보기', 0]);
  await p.locator('#letter .ltOpen').click(); await p.locator('#noteAsk .yes').click(); await until(p, () => TreePage.tree.memoOpen === true); await open51(dev, key); assert.equal(await p.locator('#letter .ltOpen').innerText(), '속마음 · 모두에게 공개', '새로 고쳐도 남는다');
  const open = await look('subject-b'); assert.deepEqual([open.memo, open.tab, open.form], [SECRET, false, 0], '공개한 메모만 보이고 쓰는 단추는 없다'); assert.ok(!(open.all + open.text).includes(LOOSE), '떼어 둔 속마음은 공개해도 나가지 않는다');
  // 끄는 것은 묻지 않고 바로
  await p.locator('#letter .ltOpen').click(); await until(p, () => TreePage.tree.memoOpen === false); const shut = await look('subject-b'); assert.ok(!(shut.all + shut.text).includes(SECRET)); assert.deepEqual(dev.errors, []);
});

test('#3213 37: 댓글 — [이 순간 · 이 트리 전체]에 달고, 목록에서 거르고, 답글 · 고치기 · 삭제 · 되돌리기 · 신고가 그대로 되고, 4.1 에서도 같은 댓글이다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(4, (i) => ({ vertical: i === 3 }))); await publish(server, dev, key);
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), q = b.p; await b.go('/v51/'); await open51(b, SHARE);
  const say = async (p, text, whole) => { await p.locator('#sayText').click(); if (whole) await p.locator('#sayTo [data-to=tree]').click(); else await p.locator('#sayTo [data-to=now]').click(); await p.locator('#sayText').fill(text); await p.locator('#say .yes').click(); await until(p, () => !document.getElementById('sayText').value); };
  await say(q, '첫 순간에 남긴 말'); await say(q, '트리 전체에 남긴 말', true); await press51(q, '#seeNext'); await until(q, () => TreePage.at === 1); await say(q, '둘째 순간 <i>말</i>'); await clean51(b, '댓글 줄', '#say');
  // 주인이 새로 열어 목록에서 본다
  await open51(dev, key); await until(p, () => document.querySelector('#see [data-strip=flow]').textContent === '댓글 3'); await strip(p, 'flow'); if (!await p.locator('#sidePanel .twChips').isVisible()) await strip(p, 'flow'); await p.locator('#sidePanel .twChips').waitFor();
  const texts = () => p.locator('#sidePanel .wideTalks li p').allInnerTexts(), chip = (k) => p.locator('#sidePanel [data-chip=' + k + ']');
  await until(p, () => document.querySelectorAll('#sidePanel .wideTalks li p').length === 1); assert.deepEqual(await texts(), ['첫 순간에 남긴 말']);
  await chip('all').click(); await until(p, () => document.querySelectorAll('#sidePanel .wideTalks li p').length === 3); assert.deepEqual((await texts()).sort(), ['둘째 순간 <i>말</i>', '첫 순간에 남긴 말', '트리 전체에 남긴 말']);
  assert.deepEqual((await p.locator('#sidePanel .twChips .chip').allInnerTexts()), ['이 트리 전체 3', '1번 순간 1', '2번 순간 1', '쇼츠']); await clean51(dev, '댓글 목록', '#sidePanel');
  // 다른 순간의 댓글에 답하고, 트리에 단 댓글에도 답한다. 답글은 접혀 있다가 열린다
  const row = (text) => p.locator('#sidePanel .wideTalks > li', { hasText: text }).first();
  for (const [to, text] of [['둘째 순간', '순간의 답글'], ['트리 전체에', '트리의 답글']]) { await row(to).locator('.talkReplyOpen').click(); await p.locator('.talkReplyForm textarea').fill(text); await p.locator('.talkReplyForm .yes').click(); await row(text).waitFor(); }
  await row('순간의 답글').locator('.talkEdit').click(); await p.locator('.talkEditForm textarea').fill('고친 답글'); await p.locator('.talkEditForm .yes').click(); await row('고친 답글').waitFor();
  await row('트리의 답글').locator('.talkCut').click(); await p.locator('#sidePanel .community-comment-undo').waitFor(); await p.locator('#sidePanel .community-comment-undo button').first().click(); await row('트리의 답글').locator('.talkCut').waitFor();
  // 지금 보는 순간이 아닌 댓글을 누르면 그 순간으로 간다
  await row('둘째 순간').locator('.spot').click(); await until(p, () => TreePage.at === 1);
  await open51(dev, key); await strip(p, 'flow'); if (!await p.locator('#sidePanel .twChips').isVisible()) await strip(p, 'flow'); await chip('all').click(); await until(p, () => document.querySelectorAll('#sidePanel .wideTalks > .talkTop').length === 3); assert.equal(await p.locator('#sidePanel .talkMoreBtn').count(), 2, '새로 고쳐도 답글이 남는다'); await p.locator('#sidePanel .talkMoreBtn').first().click(); await p.locator('#sidePanel .talkReply').first().waitFor();
  // 신고와 차단: 순간의 댓글과 트리의 댓글 모두에서 열린다
  for (const text of ['첫 순간에', '트리 전체에']) { await row(text).locator('.sfDots').click(); await p.locator('#safe[open]').waitFor(); assert.match(await p.locator('#safe').innerText(), /차단/); await p.keyboard.press('Escape'); await p.locator('#safe').waitFor({ state: 'hidden' }); }
  // 4.1 과 같은 곳에 저장된다: 트리의 댓글은 트리의 길로, 순간의 댓글은 순간의 길로 읽힌다
  const stored = await p.evaluate(async (s) => { const get = (u) => fetch(u, { credentials: 'same-origin' }).then((r) => r.json()); return [(await get('/api/community/shares/' + s + '/comments')).comments.map((c) => c.body).sort(), (await get('/api/community/shares/' + s + '/moments/note-moment-0001/comments')).comments.map((c) => c.body).sort()]; }, SHARE);
  assert.deepEqual(stored, [['트리 전체에 남긴 말', '트리의 답글'], ['고친 답글', '둘째 순간 <i>말</i>']]); assert.deepEqual([...dev.errors, ...b.errors], []);
});

test('#3213 35 · 43: 느낌 이름은 이 트리에서만 바뀌고, 느낌을 한꺼번에 고르면 4.1 의 감정까지 남는다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(5, (i) => ({ shape: i < 2 ? '하트' : '' }))), other = await save(dev, make(3, (i) => ({ momentKey: 'other-' + id(i), shape: '하트' }))); await open51(dev, key);
  await p.locator('#feelNow').click(); await p.locator('.odMenu .feelEdit').click(); const names = p.locator('.feelForm input'); await names.nth(0).waitFor(); assert.deepEqual(await names.evaluateAll((l) => l.map((i) => i.value)), ['설렘', '웃음', '뭉클', '멋짐', '귀여움']); await clean51(dev, '느낌 이름', '.odMenu');
  await names.nth(0).fill('심쿵<b>'); await names.nth(1).fill('심쿵<b>'); await p.locator('.feelForm .yes').click(); await until(p, () => /심쿵b/.test(document.getElementById('feelNow').innerText)); await p.waitForTimeout(700);
  await open51(dev, key); assert.deepEqual(await p.evaluate(() => [document.getElementById('feelNow').innerText.trim(), TreePage.tree.looks.feelNames]), ['심쿵b', { 0: '심쿵b' }], '태그가 될 글자는 빠지고 같은 이름은 두지 않는다'); await open51(dev, other); assert.equal((await p.locator('#feelNow').innerText()).trim(), '설렘', '다른 트리는 그대로다');
  await open51(dev, key); assert.match(await p.locator('.feelMany').innerText(), /느낌 고르기\s*3/); await p.locator('.feelMany').click(); await p.locator('#feelAll[open]').waitFor(); assert.equal(await p.locator('#feelAll .faGrid button').count(), 3); await clean51(dev, '느낌 한꺼번에', '#feelAll');
  await p.locator('#feelAll .faBrush button').nth(1).click(); await p.locator('#feelAll .faGrid button').first().click(); assert.match(await p.locator('.faSay').innerText(), /아직 2개/); await p.locator('.faRest').click(); assert.match(await p.locator('.faSay').innerText(), /다 골랐어/); await p.locator('#feelAll .yes').click(); await p.locator('#feelAll').waitFor({ state: 'hidden' });
  for (let i = 0; i < 80 && (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments.filter((m) => m.emotion === '즐거움').length < 3; i += 1) await p.waitForTimeout(100);
  assert.deepEqual((await server.workspace('subject-a')).doc.trees.find((x) => x.id === key).moments.map((m) => m.emotion), ['설렘', '설렘', '즐거움', '즐거움', '즐거움']); await open51(dev, key); assert.deepEqual(await p.evaluate(() => [TreePage.tree.moments.map((m) => m.shape), document.querySelectorAll('.feelMany').length]), [['하트', '하트', '별', '별', '별'], 0]); assert.deepEqual(dev.errors, []);
});

test('#3213 폭: 760 이하의 속마음과 댓글은 전과 같고, 폭이 바뀌어도 쓰던 글이 남고 넓은 화면의 것은 보이지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(3, (i) => i ? {} : { memo: '남는 메모\n뗄 줄' })); await open51(dev, key);
  // 한 줄을 떼어 두면 넓은 화면은 트리 아래의 노란 단추에 담고, 목록의 자리를 트리 모양에 맞춘다
  await p.locator('#letter .ltRows li', { hasText: '뗄 줄' }).locator('.ltOff').click(); await until(p, () => !document.getElementById('memoTray').hidden && document.getElementById('trayList').style.top !== '');
  assert.equal(await p.evaluate(() => document.getElementById('memoTray').parentElement.id), 'seeMore');
  // 넓은 화면은 메모가 있는 내 트리에서 종이를 먼저 보인다. 그 고르기는 좁은 화면에 남지 않고(전처럼 고른 적 없으면 댓글 띠), 다시 넓히면 종이로 돌아온다
  const tabs = () => p.evaluate(() => [document.querySelector('.swap [aria-pressed=true]').dataset.strip, document.getElementById('band').hidden, document.getElementById('paperSlot').hidden]);
  assert.deepEqual(await tabs(), ['memo', true, false]); await p.setViewportSize({ width: 390, height: 844 }); await until(p, () => !document.querySelector('#letter'));
  assert.deepEqual(await tabs(), ['flow', false, true], '좁은 화면은 전과 같이 댓글 띠'); assert.ok(!(await p.evaluate(() => readLocal('strip'))), '고른 것으로 적지 않는다');
  await p.setViewportSize({ width: 1366, height: 900 }); await until(p, () => !!document.querySelector('#letter')); assert.deepEqual(await tabs(), ['memo', true, false]);
  await p.locator('#letter .ltWrite input').fill('쓰던 글'); const wide = ['#letter', '#memoPad', '#tapeRail', '#subLine', '#sayTo', '.feelMany', '.trayName'];
  for (const [w, h] of [[390, 844], [760, 844], [844, 390]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(200);
    assert.deepEqual(await p.evaluate((l) => l.filter((s) => document.querySelector(s)?.getClientRects().length), wide), [], w + ' 넓은 화면의 것 0');
    assert.deepEqual(await p.evaluate(() => [document.querySelector('.swap [data-strip]').parentElement.parentElement.id, !!document.querySelector('#paperSlot .notes'), document.getElementById('memoTray').parentElement.id]), ['say', true, 'seeTree'], w + ' 메모 칸은 전과 같다');
    await p.locator(w <= 760 ? '#pkBar [data-k=memo]' : '#pkTabs [data-k=memo]').click(); await until(p, () => { const e = document.querySelector('#pkNote textarea'); return !!e?.getClientRects().length && e.value === '남는 메모\n쓰던 글'; });      // 쓰던 글은 휴대폰의 속마음 칸 끝줄로 옮겨 온다
    if (w <= 760) { await p.locator('#pkShut').click(); await until(p, () => !document.getElementById('treePage').classList.contains('pocket')); }
    assert.deepEqual(await p.evaluate(() => { const l = document.getElementById('trayList'); return [l.style.top, l.style.height, document.querySelector('#say [data-strip=flow]').hidden, document.querySelectorAll('#trayList .trayShut, #trayList .traySay, #memoTray .trayName').length]; }), ['', '', false, 0], w + ' 넓은 화면에서 넣어 둔 자리와 글이 남지 않는다');
  }
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(200); assert.equal(await p.locator('#letter .ltWrite input').inputValue(), '쓰던 글'); assert.deepEqual(await lines(p), ['남는 메모']);
  // 아직 심지 않은 트리: 넓은 화면은 댓글이 붙을 곳이 없어 [댓글]을 감춘다. 좁은 화면으로 돌아오면 그 단추가 감춰진 채 남지 않는다
  await p.evaluate((moments) => Store.setDraft({ name: '새 트리', skin: 'mind', moments, looks: {}, loose: [] }), make(2).map((m, i) => ({ ...m, momentKey: 'draftmomen' + i }))); await dev.go('/v51/new'); await until(p, () => !!TreePage.tree?.draft && !!document.querySelector('#letter .swap'));
  assert.equal(await p.evaluate(() => document.querySelector('#letter [data-strip=flow]').hidden), true, '심지 않은 트리에는 [댓글]이 없다');
  await p.setViewportSize({ width: 390, height: 844 }); await until(p, () => !document.querySelector('#letter'));
  assert.deepEqual(await p.evaluate(() => [document.querySelector('.swap').parentElement.id, document.querySelector('#say [data-strip=flow]').hidden, document.getElementById('say').hidden]), ['say', false, true], '좁은 화면은 전과 같다');
  assert.deepEqual(dev.errors, []);
});

test('#3213 32-1: 넓은 트리의 메모 밑 여백과 단추 줄, 모양 칸은 같은 높이에 맞는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  await dev.go('/v51/');
  const moments = make(6, i => ({
    memo: i === 0 ? '첫째 줄\n둘째 줄' : '',
    at: Date.UTC(2026, 11, 1 + i),
    shape: ['하트', '별', '물방울', '멋짐', '귀여움', ''][i],
  }));
  const key = await save(dev, moments);
  const plain = await save(dev, moments.map((m, i) => ({ ...m, momentKey: id(i + 10), memo: '' })), { name: '빈 종이' });
  await open51(dev, key);
  await dev.p.locator('#letter .ltOpen').click();
  await dev.p.locator('#noteAsk .yes').click();
  await until(dev.p, () => TreePage.tree.memoOpen === true);
  await publish(server, dev, key);
  const wrong = [];
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    // 첫 진입의 댓글과 메모를 본다. 직전 폭에서 고른 탭과 재생 위치를 이어받지 않는다.
    const visitor = await device(browser, server.origin, { as: 'subject-b', width });
    await visitor.go('/v51/');
    for (const who of [dev, visitor]) {
      const { p } = who;
      await p.setViewportSize({ width, height });
      await open51(who, who === dev ? key : SHARE);
      const check = async (mode, target) => {
        await p.evaluate(() => document.fonts.ready);
        const got = await p.evaluate(() => {
          const box = id => document.getElementById(id).getBoundingClientRect();
          const paper = document.getElementById('letter')?.getBoundingClientRect();
          return {
            height: box('see').height,
            bottom: box('seeTree').bottom - box('seeActs').bottom,
            gap: paper?.height ? box('seeFoot').top - paper.bottom : null,
            parts: paper ? { letter: paper.height, head: document.querySelector('#letter .ltHead')?.getBoundingClientRect().height || 0, slot: document.querySelector('#letter .ltSlot')?.getBoundingClientRect().height || 0, list: document.querySelector('#letter .ltRows')?.getBoundingClientRect().height || 0, form: document.querySelector('#letter .ltWrite')?.getBoundingClientRect().height || 0 } : null,
          };
        });
        if (Math.abs(got.height - target) > 1 || Math.abs(got.bottom) > 1 ||
            (mode !== '댓글' && mode !== '구경' ? Math.abs((got.gap ?? 0) - 10) > 1 : got.gap !== null)) {
          wrong.push({ width, mode, target, got });
        }
      };
      if (who === dev) {
        await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
        await p.locator('#letter').waitFor();
        await p.locator('#letter .stWait').waitFor({ state: 'attached' });
        await check('속마음', width === 1366 ? 846.06 : 681.14);      // 11판: 짧은 속마음은 포스트잇이 기본이고, 줄 목록을 포스트잇 글씨로 보여 준다
        await p.keyboard.press('ArrowRight');
        await until(p, () => TreePage.now.note === '장면 1' && !TreePage.now.memo);
        await check('빈 줄', width === 1366 ? 756.06 : 591.14);
        await open51(dev, plain);
        await p.locator('#say').waitFor();
        await check('댓글', width === 1366 ? 671 : 506);
      } else {
        await p.locator('#ghostActs .vLock').first().waitFor();
        if (await p.locator('#letter').isVisible()) {
          await p.locator('#letter [data-strip=flow]').click();
          await p.locator('#say').waitFor();
        }
        await check('구경', width === 1366 ? 671 : 502);
        // 좁은 폭에서는 초점이 오면 댓글 대상 줄이 열리므로 자판으로 탭을 전환한다.
        await p.locator('#see [data-strip=memo]:visible').first().press('Enter');
        await p.locator('#letter .ltBy').waitFor();
        await p.locator('#letter .stWait').waitFor({ state: 'attached' });
        await check('공개 메모', width === 1366 ? 868.59 : 699.67);
        await p.keyboard.press('ArrowRight');
        await until(p, () => TreePage.now.note === '장면 1' && !TreePage.now.memo);
        await check('구경 빈 줄', width === 1366 ? 785.31 : 616.39);
        assert.equal(await p.locator('#letter .ltWrite input:visible, #letter .ltSend:visible').count(), 0);
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test('#3213 57-5: 넓은 그림책은 책에 메모를 두고 영상 아래에는 댓글만 둔다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev, make(3, () => ({ memo: '책 속의 글' })), { skin: 'book' });
  const change = async (name, skin) => {
    await press51(p, '#seeShape');
    await p.locator('#shapeMenu button').filter({ hasText: name }).click();
    await p.locator(`#treeShape[data-shape="${skin}"]`).waitFor();
  };
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width, height });
    await open51(dev, key);
    await p.locator('#treeShape[data-shape="book"]').waitFor();
    assert.equal(await p.locator('#letter').isVisible(), false);
    assert.equal(await p.locator('#see [data-strip=memo]').isVisible(), false);
    assert.equal(await p.locator('#sayText').isVisible(), true);
    const editor = p.locator('#sayText');
    await editor.fill('보내기 전 댓글');
    await strip(p, 'flow');
    assert.equal(await p.locator('#sidePanel .twChips').isVisible(), false);
    assert.equal(await editor.inputValue(), '보내기 전 댓글');
    assert.equal(await p.locator('#sayTo').isVisible(), true);
    await strip(p, 'flow');
    await p.locator('#sidePanel .twChips').waitFor();
    assert.equal(await editor.inputValue(), '보내기 전 댓글');
    await editor.fill('');
    await strip(p, 'flow');
    await change('마인드맵', 'mind');
    await strip(p, 'memo');
    await p.locator('#letter').waitFor();
    assert.deepEqual(await lines(p), ['책 속의 글']);
    await change('그림책', 'book');
    assert.equal(await p.locator('#letter').isVisible(), false);
    assert.equal(await p.locator('#sayText').isVisible(), true);
  }
});

test('#3213 36-2: 내 속마음 글줄과 쓰기 단추 중심이 종이 안에서 맞는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev, make(2, () => ({ memo: '두 줄로\n쓴 메모' })));
  await open51(dev, key);
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width, height });
    await p.locator('#letter .ltSend').waitFor();
    const result = await p.evaluate(() => {
      const box = selector => document.querySelector('#letter ' + selector).getBoundingClientRect();
      const center = selector => (box(selector).top + box(selector).bottom) / 2;
      const from = box('.ltWrite').top;
      return {
        line: box('.ltText').height,
        tap: box('.ltWrite input').height,
        centers: ['.ltWrite input', '.ltBig', '.ltSend'].map(selector => center(selector) - from),
      };
    });
    assert.ok(Math.abs(result.line - 24.94) <= 1, JSON.stringify(result));      // 11판 넓은 트리의 짧은 속마음은 포스트잇(17px)이 기본이다
    assert.ok(result.tap >= 44);
    assert.ok(result.centers.every(y => Math.abs(y - 79) <= 1), JSON.stringify(result));
  }
});

test('#3213 37-1: 댓글과 메모 탭은 반지름이 같고 두 단추를 한 줄에 둔다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  await dev.go('/v51/');
  const key = await save(dev, make(6, () => ({ memo: '' })));
  await open51(dev, key);
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await dev.p.setViewportSize({ width, height });
    await dev.p.locator('#sayText').waitFor();
    const tabs = await dev.p.locator('#say .swap button').evaluateAll(list => list.map(b => ({
      radius: getComputedStyle(b).borderTopLeftRadius,
      y: b.getBoundingClientRect().y,
    })));
    assert.deepEqual(tabs.map(b => b.radius), ['14px', '14px']);
    assert.equal(tabs[0].y, tabs[1].y);
  }
});

test('#3213 57-4: 그림책 책등과 더 담기는 댓글 한 줄 아래로 밀리지 않는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 768 });
  const { p } = dev;
  await p.setViewportSize({ width: 768, height: 1024 });
  await dev.go('/v51/');
  const key = await save(dev, make(6, () => ({ memo: '책장 속 글' })), { skin: 'book' });
  await open51(dev, key);
  await p.locator('#treeShape .spines').waitFor();
  const got = await p.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    return {
      height: box('#treeShape').height,
      gap: box('#seeTree').bottom - box('#seeActs').bottom,
      inside: document.getElementById('treeShape').lime.el.querySelector('.spines').getBoundingClientRect().bottom <= box('#seeMore').top,
    };
  });
  assert.ok(Math.abs(got.height - 285.14) <= 1, JSON.stringify(got));
  assert.ok(Math.abs(got.gap) <= 1, JSON.stringify(got));
  assert.ok(got.inside);
});

test('#3213 32-7: 날짜 목록은 영상 쪽의 높이를 늘리지 않고 안에서 끝까지 내린다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 768 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev, make(6, i => ({ at: Date.UTC(2026, 11, i + 1), memo: '메모' })));
  for (const [width, height] of [[768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width, height });
    await open51(dev, key);
    const before = await p.locator('#see').boundingBox();
    await p.locator('#seeGauge').click();
    const list = p.locator('#sidePanel .dayList');
    await list.waitFor();
    const after = await p.locator('#see').boundingBox();
    assert.ok(Math.abs(after.height - before.height) <= 1, JSON.stringify({ before, after }));
    assert.equal(await list.locator('.dayShot').count(), 6);
    assert.ok(await list.evaluate(el => el.scrollHeight > el.clientHeight));
    await list.locator('.dayShot').first().click();
    await until(p, () => TreePage.at === 5);
    await list.locator('.dayShot').last().click();
    await until(p, () => TreePage.at === 0);
    assert.equal(await list.locator('.dayShot').last().getAttribute('aria-pressed'), 'true');
    await p.locator('#sidePanel header .plain').click();
    await list.waitFor({ state: 'hidden' });
  }
});

test('#3213 37-5: 좁은 댓글 칸에서 달기 직후 한 번 눌러 목록을 연다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 768 });
  const { p } = dev;
  await p.setViewportSize({ width: 768, height: 1024 });
  await dev.go('/v51/');
  const key = await save(dev, make(6));
  await publish(server, dev, key);
  await open51(dev, key);
  await p.locator('#sayText').click();
  await p.locator('#sayTo [data-to=tree]').click();
  await p.locator('#sayText').fill('나무에 단 글');
  await p.locator('#say button.yes').click();
  await until(p, () => document.querySelector('#say [data-strip=flow]').textContent === '댓글 1');
  await strip(p, 'flow');
  await p.locator('#sidePanel .twChips').waitFor({ timeout: 2500 });
  await p.locator('#sidePanel [data-chip=all]').click();
  await until(p, () => document.querySelector('#sidePanel .wideTalks')?.innerText.includes('나무에 단 글'));
});

test('#3213 35-2: 이름 바꾸기는 느낌 단추에 붙고 어느 폭에서도 단추를 가리지 않는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev, make(6, () => ({ memo: '첫 줄\n둘째 줄', shape: '하트' })));
  for (const [width, height] of [[1366, 900], [768, 1024], [761, 560]]) {
    await p.setViewportSize({ width, height });
    await open51(dev, key);
    await p.locator('#feelNow').click();
    await p.locator('.odMenu .feelEdit').click();
    const menu = p.locator('.odMenu:has(.feelForm)');
    await menu.waitFor();
    const box = await menu.boundingBox();
    const anchor = await p.locator('#feelNow').boundingBox();
    const data = JSON.stringify({ box, anchor });
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, data);
    assert.ok(box.y + box.height <= anchor.y || box.y >= anchor.y + anchor.height || box.x >= anchor.x + anchor.width || box.x + box.width <= anchor.x, data);
    if (height >= 900) {
      assert.ok(Math.abs(box.x - anchor.x) <= 1, data);
      assert.ok(Math.abs(box.width - 234) <= 1 && Math.abs(box.height - 331.55) <= 1, data);
      // 배치할 때 쓰는 창 높이는 소수점이 없는 값이다. 768에서는 아래쪽 경계가 1px 안에 있다.
      const menuHeight = Math.round(box.height);
      const target = anchor.y + anchor.height + menuHeight + 12 > height ? anchor.y - menuHeight - 8 : anchor.y + anchor.height + 8;
      assert.ok(Math.abs(box.y - target) <= 1, data);
    }
    await menu.locator('input').first().fill('기대');
    await menu.locator('.yes').click();
    await menu.waitFor({ state: 'hidden' });
  }
});

// #3376 11판: 속마음의 모양 넷과 종류를 어디서나 같은 줄로. 넓은 트리 · 순간 화면이 같은 값(mv)을 쓰고, [이 트리 모두] · 되돌리기 · 그 자리 고치기와 삭제가 된다.
const [RT1] = MINE.map((m) => m.momentKey);
const showShape = async (p, pick) => { await p.locator('#letter [data-pick="' + pick + '"]').click(); };
const openKinds = async (p) => { if (!await p.locator('#letter .mkPop .rmKinds').isVisible().catch(() => false)) await p.locator('#letter .mkShapes button[aria-pressed=true]').click(); await p.locator('#letter .mkPop .rmKinds').waitFor({ timeout: 5000 }); };

test('#3376 넓은 트리: 순간 화면에서 고른 모양이 트리에 그대로 보이고, 트리에서 고른 모양이 순간 화면에 그대로 보인다', SKIP(180000), async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a;
  await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  await openReel(a, '/v51/reel?memo=1', RT1); await p.locator('#rlFold').click();
  await p.locator('#rlMemo [data-pick="shape:letter"]').click(); await p.locator('#rlMemo [data-pick="shape:letter"]').click();
  await p.locator('#rlMemo [data-pick="kind:sky"]').click();
  await p.waitForFunction(async (k) => JSON.stringify((await ServerApi.extrasNow(Reel.now.t.key))?.looks?.mv?.[k]) === '["letter","sky"]', RT1, { timeout: 10000 });
  // 트리(넓은 화면): 순간 화면에서 고른 모양과 종류가 그대로다
  await a.go('/v51/tree?t=' + encodeURIComponent(w.mine)); await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await p.evaluate((k) => TreePage.show(k), RT1);
  await p.waitForFunction(() => { const n = document.getElementById('letter'); return n?.dataset.view === 'letter' && n?.dataset.paper === 'sky'; }, null, { timeout: 10000 });
  assert.equal(await p.locator('#letter [data-pick="shape:letter"]').getAttribute('aria-pressed'), 'true');
  // 트리에서 예능 자막 하트로 바꾸면 그 순간에만 남는다. 전광판 · 예능 자막은 영상 바로 아래다
  await showShape(p, 'shape:tv'); await openKinds(p); await p.locator('#letter .mkPop [data-pick="kind:heart"]').click();
  await p.waitForFunction(async (k) => JSON.stringify((await ServerApi.extrasNow(TreePage.tree.key))?.looks?.mv?.[k]) === '["tv","heart"]', RT1, { timeout: 10000 });
  await p.waitForFunction(() => { const s = document.getElementById('subLine'); return s && !s.hidden && s.dataset.view === 'tv' && s.dataset.tv === 'heart'; }, null, { timeout: 5000 });
  const place = await p.evaluate(() => {
    const s = document.getElementById('subLine').getBoundingClientRect(), v = document.getElementById('seeStage').getBoundingClientRect(), slot = document.getElementById('seeSlot').getBoundingClientRect();
    const out = []; for (let i = 1; i < 8; i += 1) for (let j = 1; j < 8; j += 1) { const e = document.elementFromPoint(slot.left + slot.width * i / 8, slot.top + slot.height * j / 8); if (e && e.closest('#subLine')) out.push(e.id || e.className); }
    return { below: s.top >= v.bottom - 1, over: out };
  });
  assert.deepEqual(place, { below: true, over: [] }, '전광판 · 예능 자막은 재생기 아래에만 있고 위에 올라가지 않는다');
  assert.match(await p.locator('#subLine').innerText(), /내가 처음 울었던 순간|다시 봐도 그대로다/, '예능 자막에 속마음 글이 나온다');
  // 거꾸로: 순간 화면에도 트리에서 고른 모양 그대로다
  await openReel(a, '/v51/reel?memo=1', RT1); await p.waitForFunction(() => { const s = document.getElementById('rlSub'); return s && !s.hidden; }, null, { timeout: 8000 });
  assert.deepEqual(await p.evaluate(() => { const s = document.getElementById('rlSub'); return [s.hidden, s.dataset.view, s.dataset.tv]; }), [false, 'tv', 'heart']);
  assert.deepEqual(a.errors, []);
});

test('#3376 두 기기: 서로 다른 순간의 모양을 바꿔도 둘 다 남는다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 1366 }); await a.go('/v51/');
  const key = await save(a, make(3, (i) => ({ memo: '모양 메모 ' + i }))); await open51(a, key);
  const b = await device(browser, server.origin, { width: 1366 }); await open51(b, key);
  const puts = []; for (const d of [a, b]) d.p.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/api/v5/tree-extras')) puts.push([d === a ? 'a' : 'b', r.postData()]); });
  await showShape(a.p, 'shape:letter'); await openKinds(a.p); await a.p.locator('#letter .mkPop [data-pick="kind:sky"]').click();
  await a.p.waitForFunction(async (k) => JSON.stringify((await ServerApi.extrasNow(TreePage.tree.key))?.looks?.mv?.[k]) === '["letter","sky"]', id(0), { timeout: 10000 });
  await b.p.locator('#seeNext').click(); await until(b.p, () => TreePage.at === 1);
  await showShape(b.p, 'shape:tv'); await openKinds(b.p); await b.p.locator('#letter .mkPop [data-pick="kind:heart"]').click();
  await b.p.waitForFunction(async (k) => JSON.stringify((await ServerApi.extrasNow(TreePage.tree.key))?.looks?.mv?.[k]) === '["tv","heart"]', id(1), { timeout: 10000 });
  await a.p.waitForFunction(async ({ x, y }) => { const mv = (await ServerApi.extrasNow(TreePage.tree.key))?.looks?.mv || {}; return JSON.stringify(mv[x]) === '["letter","sky"]' && JSON.stringify(mv[y]) === '["tv","heart"]'; }, { x: id(0), y: id(1) }, { timeout: 10000 });
  await open51(a, key); await a.p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
  await a.p.waitForFunction(() => { const n = document.getElementById('letter'); return n?.dataset.view === 'letter' && n?.dataset.paper === 'sky'; }, null, { timeout: 10000 });
  await open51(b, key); await b.p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey)); await b.p.locator('#seeNext').click(); await until(b.p, () => TreePage.at === 1);
  await b.p.waitForFunction(() => { const n = document.getElementById('letter'); return n?.dataset.view === 'tv' && n?.dataset.tv === 'heart'; }, null, { timeout: 10000 }).catch(async (e) => { const info = await b.p.evaluate(async () => ({ server: (await ServerApi.readTreeExtras({ treeId: TreePage.tree?.key }))?.looks, ls: localStorage.getItem('lt5.extra.' + (globalThis.ServerApi?.subject?.() || 'guest')), at: TreePage.at, now: TreePage.now?.momentKey, looks: TreePage.tree?.looks, store: Store.trees.find((t) => t.key === TreePage.tree?.key)?.looks, letter: !!document.getElementById('letter'), ds: document.getElementById('letter')?.dataset, strip: document.querySelector('#say .swap [aria-pressed=true]')?.dataset.strip, memo: TreePage.now?.memo, hidden: document.getElementById('paperSlot')?.hidden })); throw new Error('DEBUG ' + JSON.stringify({ ...info, puts })); });
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('#3376 [이 트리 모두]와 되돌리기: 트리 전체의 모양을 바꾸고, 한 번 누르면 그 전으로 돌아간다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(3, (i) => ({ memo: '모두 메모 ' + i }))); await open51(dev, key);
  await showShape(p, 'shape:letter'); await openKinds(p); await p.locator('#letter .mkPop [data-pick="kind:sky"]').click();
  await p.waitForFunction(async (k) => JSON.stringify((await ServerApi.extrasNow(TreePage.tree.key))?.looks?.mv?.[k]) === '["letter","sky"]', id(0), { timeout: 10000 });
  await showShape(p, 'shape:sub'); await openKinds(p);
  const before = await p.evaluate(async () => { const ex = await ServerApi.extrasNow(TreePage.tree.key); return { memoView: ex.looks?.memoView || '', paper: ex.looks?.paper || '', mv: ex.looks?.mv || {} }; });
  await p.locator('#letter .mkPop [data-pick="all"]').click();
  await p.waitForFunction(async () => { const ex = await ServerApi.extrasNow(TreePage.tree.key); return ex?.looks?.memoView === 'sub' && Object.keys(ex?.looks?.mv || {}).length === 0; }, null, { timeout: 10000 });
  // 다른 순간도 트리 전체의 모양으로 보인다
  await p.locator('#seeNext').click(); await until(p, () => TreePage.at === 1);
  await p.waitForFunction(() => document.getElementById('letter')?.dataset.view === 'sub', null, { timeout: 5000 });
  // 되돌리기: 전 모양과 순간마다 고른 것이 함께 돌아온다
  await p.locator('#toast button', { hasText: '되돌리기' }).click();
  await p.waitForFunction(async (want) => { const ex = await ServerApi.extrasNow(TreePage.tree.key); return (ex?.looks?.memoView || '') === want.memoView && JSON.stringify(ex?.looks?.mv || {}) === JSON.stringify(want.mv); }, before, { timeout: 10000 });
  await p.waitForFunction(() => document.getElementById('letter')?.dataset.view === 'stick', null, { timeout: 5000 });
  assert.deepEqual(dev.errors, []);
});

test('#3376 속마음 고치기와 삭제는 그 자리에서, 저장하지 못하면 쓴 글을 잃지 않는다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(3, (i) => ({ memo: i ? '메모 ' + i : '처음 글' }))); await open51(dev, key);
  await p.locator('#letter .mkPen').click(); const ta = p.locator('#letter .mkEdit'); await ta.waitFor(); assert.equal(await ta.inputValue(), '처음 글');
  const cut = (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 503, json: { error: { code: 'test_failure' } } })), broken = (v) => (v ? p.route('**/api/**', cut) : p.unroute('**/api/**', cut));
  await broken(true); await ta.fill('저장하지 못한 글'); await p.locator('#letter .mkActs .on').click();
  await until(p, () => document.getElementById('toast').textContent.includes(T('r12_kept')));
  assert.equal(await ta.inputValue(), '저장하지 못한 글', '저장하지 못하면 쓴 글은 칸에 그대로 있다'); assert.equal(await p.locator('#letter .mkEdit').isVisible(), true);
  await broken(false); await p.locator('#letter .mkActs .on').click();
  await until(p, () => [...document.querySelectorAll('#letter .ltText')].some((e) => e.textContent === '저장하지 못한 글'));
  await p.waitForFunction(() => TreePage.now.memo === '저장하지 못한 글', null, { timeout: 8000 });
  // 삭제와 되돌리기
  await p.locator('#letter .mkBin').click();
  await p.waitForFunction(() => document.querySelectorAll('#letter .ltText').length === 0, null, { timeout: 8000 });
  await p.locator('#toast button', { hasText: '되돌리기' }).click();
  await until(p, () => [...document.querySelectorAll('#letter .ltText')].some((e) => e.textContent === '저장하지 못한 글'));
  await open51(dev, key); assert.equal(await p.evaluate(() => TreePage.now.memo), '저장하지 못한 글'); assert.deepEqual(dev.errors, []);
});

test('#3376 남의 트리 · 공유 링크: 주인이 고른 그대로 보이고 바꾸는 줄은 없으며 자료에 mv 가 없다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(3, (i) => ({ memo: '메모 ' + i }))); await open51(dev, key);
  await showShape(p, 'shape:tv'); await openKinds(p); await p.locator('#letter .mkPop [data-pick="kind:heart"]').click();
  await p.waitForFunction(async (k) => JSON.stringify((await ServerApi.extrasNow(TreePage.tree.key))?.looks?.mv?.[k]) === '["tv","heart"]', id(0), { timeout: 10000 });
  await publish(server, dev, key);
  // 다른 사람: 속마음을 켜지 않았으면 자료와 화면 어디에도 mv 가 없다. 바꾸는 줄도 없다
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), q = b.p; let all = '';
  q.on('response', async (r) => { if (/json|html/.test(r.headers()['content-type'] || '')) all += await r.text().catch(() => ''); });
  await b.go('/v51/'); await open51(b, SHARE);
  assert.equal(await q.locator('#letter .mkShapes, #letter .mkDo, #letter .mkEdit, #letter .mkActs').filter({ visible: true }).count(), 0, '남의 트리에는 모양 고르는 줄도 고치기와 삭제도 없다');
  assert.equal(await q.locator('#see [data-strip=memo]').isHidden(), true, '공개한 속마음이 없으면 속마음 탭도 없다');
  assert.ok(!/"mv"/.test(all), '남에게 간 응답에 mv 가 없다');
  const pub = await q.evaluate(async (s) => (await fetch('/api/v5/tree-extras?shareId=' + encodeURIComponent(s))).json(), SHARE);
  assert.equal('mv' in (pub.extras?.looks || {}), false, '공개 자료에 mv 가 없다');
  // 주인이 속마음을 모두에게 보이게 켜면: 주인이 고른 모양 그대로 보이고, 바꾸는 줄은 없다
  await p.evaluate((k) => account.saveTreeExtrasStrict(k, { memoOpen: true }), key);
  await b.go('/v51/'); await open51(b, SHARE);
  await q.locator('#see [data-strip=memo]').click();
  await q.waitForFunction(() => { const n = document.getElementById('letter'); return n?.dataset.view === 'tv' && n?.dataset.tv === 'heart'; }, null, { timeout: 10000 });
  assert.equal(await q.locator('#letter .mkShapes, #letter .mkDo, #letter .mkEdit, #letter .mkActs').filter({ visible: true }).count(), 0, '공개된 남의 속마음에도 바꾸는 줄이 없다');
  assert.equal(await q.locator('#letter .ltText').first().innerText(), '메모 0');
  assert.deepEqual([...dev.errors, ...b.errors], []);
});

test('#3376 look12.js 와 look12.css 는 첫 화면에서 받지 않고 넓은 트리를 열 때 받는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, got = [];
  p.on('request', (r) => { const f = new URL(r.url()).pathname.replace(/\/_[0-9a-f]{8}\./, '/'); if (/^\/v51\/(look12\.js|look12\.css|reel-words\.js)$/.test(f)) got.push(f); });
  await dev.go('/v51/'); await p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 }); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.deepEqual(got, [], '첫 화면에서는 받지 않는다');
  const key = await save(dev, make(2, (i) => ({ memo: '속마음 ' + i }))); await open51(dev, key);
  await p.waitForFunction(() => !!document.querySelector('#letter .mkShapes button'), null, { timeout: 10000 });
  assert.deepEqual([...new Set(got)].sort(), ['/v51/look12.css', '/v51/look12.js', '/v51/reel-words.js']);
  // 좁은 화면 트리는 모양 줄이 없으니 look12.js 를 받지 않는다
  const narrow = await device(browser, server.origin, { width: 390 }), got2 = []; narrow.p.on('request', (r) => { const f2 = new URL(r.url()).pathname.replace(/\/_[0-9a-f]{8}\./, '/'); if (f2 === '/v51/look12.js' || f2 === '/v51/look12.css' || f2 === '/v51/reel-words.js') got2.push(f2); });
  await open51(narrow, key); await narrow.p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.deepEqual(got2, [], '좁은 화면 트리에서는 받지 않는다'); await narrow.ctx.close();
  assert.deepEqual(dev.errors, []);
});

test('#3376 넓은 트리의 속마음 줄: 1366 · 768 폭, 밝게 · 어둡게, 여섯 언어에서 넘치거나 겹치지 않는다', SKIP(300000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(3, (i) => ({ memo: '속마음 글 ' + i, ticks: i === 0 ? [{ line: 0, t: 12 }] : [] })));
  const wrong = [];
  for (const lang of LANGS5) {
    await dev.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=' + lang); await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
    for (const theme of ['light', 'dark']) {
      await p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme);
      for (const [w, h] of [[1366, 900], [768, 1024]]) {
        await p.setViewportSize({ width: w, height: h }); await p.evaluate((k) => TreePage.show(k), id(0));
        await p.locator('#letter').waitFor({ timeout: 10000 }); await openKinds(p);
        const got = await p.evaluate(() => {
          const box = document.getElementById('letter').getBoundingClientRect(), sh = [...document.querySelectorAll('#letter .mkShapes button')], ks = [...document.querySelectorAll('#letter .mkPop .rmKinds button')].filter((b) => b.getClientRects().length);
          const bs = [...sh, ...ks].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return { t: b.ariaLabel || b.title || b.textContent, r: [r.left, r.top, r.right, r.bottom] }; });
          const overlap = [];
          for (let i = 0; i < bs.length; i += 1) for (let j = i + 1; j < bs.length; j += 1) { const a = bs[i].r, b = bs[j].r; if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.75 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.75) overlap.push([bs[i].t, bs[j].t]); }
          return { shapes: sh.length, kinds: ks.length, overflowX: document.documentElement.scrollWidth - innerWidth, clipped: sh.map((b) => { const r = b.getBoundingClientRect(); return { t: b.ariaLabel || b.title || b.textContent, r: [r.left, r.top, r.right, r.bottom] }; }).filter((x) => x.r[0] < box.left - 1 || x.r[2] > box.right + 1 || x.r[1] < box.top - 1 || x.r[3] > box.bottom + 1).map((x) => x.t), out: bs.filter((x) => x.r[0] < -1 || x.r[2] > innerWidth + 1 || x.r[1] < -1 || x.r[3] > innerHeight + 1).map((x) => x.t), overlap, text: [...document.querySelectorAll('#letter button')].every((b) => !/undefined|null|NaN/.test(b.textContent)) };
        });
        if (got.overflowX > 1 || got.shapes !== 4 || got.kinds < 6 || got.clipped.length || got.out.length || got.overlap.length || !got.text) wrong.push({ lang, theme, w, got });
      }
    }
  }
  assert.deepEqual(wrong, []); assert.deepEqual(dev.errors, []);
});

test('#3281 모양 파일을 늦게 받아도 넓은 트리의 메모 줄이 먼저 보이고, 받은 뒤 모양 줄이 붙는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  const key = await save(dev, make(4, (i) => i ? {} : { memo: '첫 줄\n둘째 줄', ticks: [{ line: 1, t: 12 }] }));
  await dev.ctx.route(/look12\.(js|css)/, async (r) => { await new Promise((ok) => setTimeout(ok, 1400)); return r.fallback(); });
  await open51(dev, key);
  assert.deepEqual(await lines(p), ['첫 줄', '둘째 줄'], '모양 파일을 받기 전에도 글을 먼저 보여 준다');
  assert.equal(await p.locator('#letter').isVisible(), true);
  await p.locator('#letter .mkShapes button').first().waitFor({ timeout: 10000 });
  assert.deepEqual(await p.locator('#letter .mkShapes button').evaluateAll((l) => l.map((b) => b.dataset.pick)), ['shape:stick', 'shape:letter', 'shape:sub', 'shape:tv']);
  assert.deepEqual(await lines(p), ['첫 줄', '둘째 줄'], '모양을 받은 뒤에도 글은 그대로다');
  assert.deepEqual(dev.errors, []);
});

test('#3281 메모를 보내는 사이에 고른 느낌을 늦게 온 답이 옛 값으로 덮지 않는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  const key = await save(dev, make(3, () => ({ shape: '' })));
  let first = true;
  await dev.ctx.route('**/api/v5/tree-extras', async (r) => {
    if (r.request().method() !== 'PUT' || !first) return r.fallback();
    first = false; const got = await r.fetch(); await new Promise((ok) => setTimeout(ok, 1200)); return r.fulfill({ response: got });
  });
  const seen = await p.evaluate(async (key) => {
    const at = (await account.tree(key)).moments[0].momentKey;
    const memo = account.saveTreeExtrasStrict(key, { moments: { [at]: { memo: '보내는 메모', ticks: [] } } });
    await new Promise((ok) => setTimeout(ok, 300));
    const feel = account.change(key, at, { shape: '물방울' });
    await Promise.all([memo, feel]);
    const x = (await account.treeExtras(key)).moments[at]; return [x.memo, x.shape];
  }, key);
  assert.deepEqual(seen, ['보내는 메모', '물방울']); assert.deepEqual(dev.errors, []);
});

// #3499 첫 그림과 사전의 응답을 따로 열어, 통신 속도에 기대지 않고 순서를 본다.
const wordTree = async (t, { width = 390, lang = 'ko', photo = true } = {}) => {
  const { server, browser } = await start(t);
  const doc = storyDoc('댓글 사전');
  const tree = doc.trees[0];
  tree.moments = tree.moments.slice(0, 1);
  if (!photo) tree.moments[0].url = 'https://example.com/page';
  const subjectId = 'subject-a', productId = 'lovetree';
  const saved = await server.repo.commit({ productId, subjectId, doc, expectedRevision: 0, clientKey: 'words', requestHash: 'words' });
  assert.equal(saved.status, 'saved');
  const { shareId } = await server.publish({ subjectId, treeId: tree.id });
  await server.communityRepo.createMomentComment({ productId, subjectId, shareId, momentId: tree.moments[0].id,
    commentId: 'first-comment', clientKey: 'first-comment', body: '첫 댓글입니다' });
  const { p, errors } = await page(browser, server.origin, { width, lang });
  const image = Promise.withResolvers(), words = Promise.withResolvers();
  const starts = [], first = Promise.withResolvers();
  t.after(() => {
    image.resolve(false);
    words.resolve();
    assert.deepEqual(errors, []);
  });
  await p.route('https://i.ytimg.com/**', async (route) => {
    if (!await image.promise) return route.abort();
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180"/></svg>' });
  });
  const dictionary = (url) => url.pathname.startsWith('/v41/i18n/') && url.pathname.endsWith(lang + '.mjs');
  await p.route(dictionary, async (route) => {
    starts.push(route.request().url());
    first.resolve();
    if (await words.promise === 'fail' && starts.length === 1) return route.abort();
    return route.continue();
  });
  const read = p.waitForResponse((r) => r.url().includes('/moments/mRoot/comments') && r.ok());
  await p.goto(server.origin + '/v51/tree?t=' + shareId, { waitUntil: 'domcontentloaded' });
  await p.locator('#treeName').waitFor();
  await (await read).finished();
  return { p, image, words, starts, dictionary, first: first.promise };
};
const wordsButton = '#pkBar [data-k=talk]', wordsOpen = '#pkPop [data-k=open]';
const ownerBadge = '#sidePanel .community-owner-badge';

test('#3499 첫 영상 그림이 떠야 댓글 사전을 스스로 한 번 받는다', SKIP(60000), async (t) => {
  const { p, image, words, starts, dictionary } = await wordTree(t);
  const picture = p.locator('#treeShape .sc-bud.now img');
  assert.equal(await picture.evaluate((e) => e.complete), false);
  assert.equal(starts.length, 0, '기대값: 트리 자료와 그림을 기다리는 동안 사전을 받지 않는다');
  const next = p.waitForRequest((r) => dictionary(new URL(r.url())));
  image.resolve(true);
  await next;
  assert.ok(await picture.evaluate((e) => e.naturalWidth > 120));
  await p.locator(wordsButton).click();
  await p.locator(wordsOpen).click();
  words.resolve();
  assert.equal(await p.locator(ownerBadge).innerText(), '주인');
  assert.equal(starts.length, 1);
});

test('#3499 그림보다 먼저 댓글을 누르면 바로 사전을 받고 기다리는 중에도 글을 읽는다', SKIP(60000), async (t) => {
  const { p, image, words, starts, dictionary } = await wordTree(t, { lang: 'es' });
  await p.locator(wordsButton).waitFor();
  assert.equal(starts.length, 0, '기대값: 첫 누름 전에는 그림을 기다린다');
  const early = p.waitForRequest((r) => dictionary(new URL(r.url())));
  await p.locator(wordsButton).click();
  await early;
  await p.locator(wordsOpen).click();
  const row = p.locator('#sidePanel [data-comment-id="first-comment"]');
  assert.equal(await row.locator('p').innerText(), '첫 댓글입니다');
  assert.match(await row.locator('.talkHead').innerText(), /tester_a/);
  assert.doesNotMatch(await p.locator('#sidePanel').innerText(), /(?:comment|explore|discover)\.|undefined|null/);
  image.resolve(true);
  words.resolve();
  assert.equal(await p.locator(ownerBadge).innerText(), 'Dueño');
  assert.equal(await p.locator(ownerBadge).getAttribute('aria-label'), 'Dueño del árbol');
  assert.equal(starts.length, 1);
});

test('#3499 그림을 못 받으면 사전을 청하고, 사전도 실패하면 댓글에서 다시 받을 수 있다', SKIP(60000), async (t) => {
  const { p, image, words, starts, dictionary } = await wordTree(t, { lang: 'ja' });
  assert.equal(starts.length, 0);
  const failed = p.waitForEvent('requestfailed', (r) => dictionary(new URL(r.url())));
  words.resolve('fail');
  image.resolve(false);
  await failed;
  await p.locator(wordsButton).click();
  await p.locator(wordsOpen).click();
  assert.equal(await p.locator(ownerBadge).innerText(), 'オーナー');
  assert.equal(starts.length, 2, '기대값: 실패 한 번과 성공 한 번');
});

test('#3499 넓은 화면에 댓글 쓰는 칸이 먼저 보이면 그림을 기다리지 않는다', SKIP(60000), async (t) => {
  const { p, words, image, first } = await wordTree(t, { width: 1366, lang: 'en' });
  await p.locator('#sayText').waitFor();
  assert.ok(await p.locator('#sayText').getAttribute('placeholder'), '기대값: 사전이 없어도 쓰는 칸의 안내가 보인다');
  await first;
  await p.evaluate(() => TreePage.talkSide(true));
  await p.locator('#sidePanel').waitFor();
  assert.equal(await p.locator('#sidePanel li p').first().innerText({ timeout: 5000 }), '첫 댓글입니다');
  words.resolve();
  assert.equal(await p.locator(ownerBadge).innerText(), 'Owner');
  image.resolve(true);
});

test('#3499 영상 그림이 없는 글 트리도 댓글 사전을 받는다', SKIP(60000), async (t) => {
  const { p, words, starts, image, first } = await wordTree(t, { photo: false });
  await first;
  words.resolve();
  await p.locator(wordsButton).click();
  await p.locator(wordsOpen).click();
  assert.equal(await p.locator(ownerBadge).innerText(), '주인');
  assert.equal(starts.length, 1, '기대값: 그림 없는 트리에서도 사전을 한 번 받는다');
  image.resolve(false);
});
