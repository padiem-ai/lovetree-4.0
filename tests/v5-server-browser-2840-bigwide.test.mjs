import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
// 러브트리 5.1 트리 화면(넓은 화면): 확정 디자인 v7.12 의 36-7 · 39 · 41-3 — 전체 보기의 아래 줄 · 속마음 종이와 크게 읽기 · 순간 단추 줄(#3213 #3215).
// 760px 이하와 눕힌 휴대폰의 전체 보기와 순간의 ⋯ 는 바뀌지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, page, launchV5BrowserWithYouTubeFake, startV5Server, Down, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { clean51, open51, press51 } from './helpers/v5-server-2840-tree.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const SHARE = 'share' + 'G'.repeat(20), id = (i) => 'big-moment-' + String(i).padStart(4, '0');
const make = (n, over = () => ({})) => Array.from({ length: n }, (_, i) => ({ momentKey: id(i), id: 'bigvideo' + String(i).padStart(3, '0'), start: 10, hit: 14, end: 22, note: '장면 ' + i, memo: '', whole: false, out: false, shape: '하트', vertical: false, videoTitle: '영상 ' + i, at: new Date(2026, 5, 10 + i, 12).getTime(), ...over(i) }));
const start = async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const save = (dev, moments, skin = 'cells') => dev.p.evaluate(async ({ moments, skin }) => (await account.save({ name: '큰 트리', skin, moments })).key, { moments, skin });
const doc = async (server, key) => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key);
const big = async (p) => { await press51(p, '#seeBig'); await until(p, () => document.getElementById('treePage').classList.contains('bigStage') && !document.getElementById('bigBar').hidden); };
const booted = (p) => p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
// 41-7 · 60-3 전체 보기 친구: 처음 안내를 본 사람으로 맞추고, 보이는 말풍선과 그림자 뿌리 안 재생기까지 겹침을 잰다
const fresh = (p) => p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^lt72\.(how|tip|pal2|walk)\./.test(k)) localStorage.removeItem(k); localStorage.setItem('lt72.how.all', '0'); localStorage.setItem('lt72.brandHintSeen', '1'); });
const look = (p, key, skin) => p.evaluate(async ([key, skin]) => { await account.look(key, skin); await Store.load?.(); }, [key, skin]);
const palUp = (p) => p.waitForFunction(() => !!globalThis.Pal51?.layer?.isConnected && !Pal51.layer.hidden && getComputedStyle(Pal51.layer.querySelector('.palMe')).opacity === '1', null, { timeout: 15000 });
const palBubble = (p) => p.evaluate(() => { const b = document.querySelector('.palTalk'), l = document.querySelector('.palLayer'); if (!b || b.hidden || !b.getClientRects().length || !l || !l.isConnected || l.hidden || getComputedStyle(l).visibility === 'hidden') return ''; return b.innerText.replace(/\s+/g, ' ').trim(); });
const waitPalBubble = (p, part, timeout) => p.waitForFunction((part) => { const b = document.querySelector('.palTalk'), l = document.querySelector('.palLayer'); return !!b && !b.hidden && b.getClientRects().length > 0 && !!l && l.isConnected && !l.hidden && getComputedStyle(l).visibility !== 'hidden' && b.innerText.includes(part); }, part, { timeout });
const palOverFrame = (p) => p.evaluate(() => {
  const frames = [];
  const walk = (root) => { root.querySelectorAll('iframe').forEach((e) => { const b = e.getBoundingClientRect(); if (e.getClientRects().length && b.width > 40 && b.height > 40 && getComputedStyle(e).visibility !== 'hidden') frames.push(b); }); root.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); }); };
  walk(document);
  const l = document.querySelector('.palLayer'); if (!l || l.hidden) return [];
  const hit = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  return [...l.querySelectorAll('.palMe,.palTalk')].filter((e) => !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').filter((e) => frames.some((f) => hit(e.getBoundingClientRect(), f))).map((e) => e.className);
});

test('#3213 41: 전체 보기 — 아래 한 줄에서 느낌과 속마음은 바로 고친다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(4, (i) => i ? {} : { memo: '첫 줄\n둘째 줄', ticks: [{ line: 1, t: 12 }] })); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE }); await open51(dev, key); await big(p);
  for (const [w, h] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width: w, height: h }); await settleRects(p, ['#treeShape', '#bigBar'], { label: w + ' 전체 보기 자리' });
    const m = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), t = r('#treeShape'), b = r('#bigBar'); return { order: t.bottom <= b.top + 1 && b.bottom <= innerHeight, old: document.querySelector('.wideBar').getClientRects().length, over: document.documentElement.scrollWidth <= innerWidth }; });
    assert.deepEqual(m, { order: true, old: 0, over: true }, w + ' 전체 보기의 아래 줄'); await clean51(dev, w + ' 아래', '#bigBar');
  }
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(200);
  assert.deepEqual(await p.evaluate(() => [document.querySelector('#bigBar > b').textContent, document.querySelector('#bigBar #feelNow').innerText.trim(), [...document.querySelectorAll('#bigBar .ppTools button')].map((b) => b.textContent)]), ['1 · 장면 0', '설렘', ['댓글', '종이', '크게']]);
  // 속마음: 맨 앞에 줄을 넣어도 초 표시는 제 줄을 따라간다. 다른 곳을 누르면 남는다
  const memo = p.locator('#bigBar textarea'); await memo.click(); await memo.press('Control+Home'); await memo.press('Shift+Enter'); await memo.press('Control+Home'); await memo.pressSequentially('맨 앞'); await memo.press('Enter'); await until(p, () => TreePage.now.memo === '맨 앞\n첫 줄\n둘째 줄'); assert.deepEqual(await p.evaluate(() => TreePage.now.ticks), [{ line: 2, t: 12 }]);
  await p.locator('#bigBar #feelNow').click(); await p.locator('.odMenu button', { hasText: '뭉클' }).click(); await until(p, () => document.querySelector('#bigBar #feelNow').innerText.trim() === '뭉클');
  // 다른 순간을 고르면 그 순간의 것이 나온다
  await p.locator('#treeShape .cell').nth(2).click(); await until(p, () => document.querySelector('#bigBar > b').textContent === '3 · 장면 2'); assert.equal(await memo.inputValue(), ''); if (await p.locator('#bigPop:not([hidden]) .bpX').count()) await p.locator('#bigPop .bpX').click();
  // 댓글은 하던 대로 열린다
  await p.locator('#bigBar .bwTalk').click(); await until(p, () => document.getElementById('sayText').getClientRects().length > 0); await p.locator('#sayText').fill('전체 보기의 댓글'); await p.locator('#sayText').press('Enter'); await until(p, () => TreePage.now.comments === 1); await p.locator('#bigBar .bwTalk').click(); await until(p, () => !document.getElementById('treePage').classList.contains('wTalk'));
  // 쓰던 속마음이 있는 채로 다른 화면으로 가도 남는다(초점을 잃기 전에 떠날 때). 서버가 느려도 바로 다시 열 때 남아야 한다
  const slowExtras = async (r) => { await new Promise((ok) => setTimeout(ok, 600)); return r.fallback(); };
  await dev.ctx.route('**/api/v5/tree-extras**', slowExtras);
  await memo.click(); await memo.pressSequentially('떠나며 쓴 글'); await p.evaluate(() => LT.go('/space')); await until(p, () => document.getElementById('treePage').hidden); await open51(dev, key); await until(p, () => TreePage.tree.moments[2].memo === '떠나며 쓴 글'); await dev.ctx.unroute('**/api/v5/tree-extras**', slowExtras); await big(p);
  // 나가면 느낌 단추가 제자리로
  await press51(p, '#seeBig'); await until(p, () => !document.getElementById('treePage').classList.contains('bigStage')); assert.deepEqual(await p.evaluate(() => [document.getElementById('bigBar').hidden, document.getElementById('feelNow').parentElement.id]), [true, 'seeWords']);
  await open51(dev, key); assert.deepEqual(await p.evaluate(() => [TreePage.tree.moments[0].memo, TreePage.tree.moments[0].shape]), ['맨 앞\n첫 줄\n둘째 줄', '물방울'], '새로 고쳐도 남는다');
  // 760 이하와 눕힌 휴대폰은 하던 대로
  await big(p); for (const [width, height] of [[390, 844], [844, 390]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(300); assert.deepEqual(await p.evaluate(() => [document.getElementById('bigBar').getClientRects().length, document.querySelector('.wideBar').getClientRects().length > 0, document.getElementById('feelNow').parentElement.id]), [0, true, 'orderRow'], width + ''); } assert.deepEqual(dev.errors, []);
});

test('#3213 36-7: 속마음의 종이는 트리에 남고 보는 사람이 고른 종이는 그 화면에서만 바뀌며, 크게 읽기는 받은 속마음만 넘기고 나만 보는 속마음은 남에게 없다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(5, (i) => i % 2 ? {} : { memo: '속마음 ' + i })); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE }); await open51(dev, key); await big(p);
  await p.locator('#bigBar .ppTools button', { hasText: '종이' }).click(); await p.locator('#paperBig[open] .ppPick').waitFor(); assert.equal(await p.locator('#paperBig .ppPick button').count(), 10); await clean51(dev, '종이', '#paperBig');
  for (const [i, name] of [[8, 'flower'], [9, 'night'], [1, 'pink']]) { await p.locator('#paperBig .ppPick button').nth(i).click(); assert.equal(await p.evaluate(() => document.documentElement.dataset.paper), name); }
  await p.locator('#paperBig .ppGo').nth(1).click(); await until(p, () => document.querySelector('#paperBig .ppText').value === '속마음 2'); assert.equal(await p.locator('#paperBig footer small').innerText(), '2 / 3'); await p.locator('#paperBig .ppText').fill('크게 고친 속마음'); await p.keyboard.press('Escape'); await until(p, () => TreePage.tree.moments[2].memo === '크게 고친 속마음'); await p.waitForTimeout(700);
  await open51(dev, key); await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey)); await until(p, () => document.documentElement.dataset.paper === 'pink');      // 내 트리는 마지막에 본 순간부터 열리므로 종이를 고른 첫 순간으로 간다
  assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.paper, TreePage.tree.moments[2].memo, getComputedStyle(document.getElementById('letter')).getPropertyValue('--pp').trim()]), ['pink', '크게 고친 속마음', '#ffe0ea'], '새로 고쳐도 남고 속마음 종이도 같은 색이다');
  await dev.go('/v51/'); assert.equal(await p.evaluate(() => document.documentElement.dataset.paper || ''), '', '트리를 나가면 걷는다');
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), q = b.p, writes = []; b.p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && new URL(r.url()).origin === server.origin) writes.push(r.method() + ' ' + new URL(r.url()).pathname); }); await b.go('/v51/'); await open51(b, SHARE); await big(q);
  // 남의 트리: 속마음은 없고 [종이] · [크게]는 보인다. 속마음 칸은 읽기만 되고 속마음이 없으면 숨는다
  assert.deepEqual(await q.evaluate(() => [document.documentElement.dataset.paper || '', document.body.innerText.includes('크게 고친 속마음'), [...document.querySelectorAll('#bigBar :is(textarea,.ppTools button)')].filter((e) => e.getClientRects().length).map((e) => e.textContent)]), ['', false, ['댓글', '종이', '크게']], '남에게는 주인이 고른 순간 종이가 가지 않고(속마음 공개 전), 속마음과 고치는 단추는 없고 [종이] · [크게]는 보인다');
  assert.equal(await q.locator('#bigBar textarea').evaluate((e) => e.getClientRects().length), 0, '남의 트리에서 속마음이 없으면 속마음 칸은 숨는다');
  await clean51(b, '남의 아래 줄', '#bigBar');
  // [종이]를 누르면 열 가지가 열리고, 고르면 지금 화면에서만 바뀐다. 저장 요청은 0번이고 주인의 값은 그대로다
  writes.length = 0;
  await q.locator('#bigBar .ppTools button', { hasText: '종이' }).click(); await q.locator('#paperBig[open] .ppPick').waitFor();
  assert.equal(await q.locator('#paperBig .ppPick button').count(), 10, '남에게도 종이 열 가지가 열린다');
  assert.equal(await q.locator('#paperBig .ppTool').count(), 0, '머리의 종이 바꾸기는 내 트리에만 있다');
  await q.locator('#paperBig .ppPick button').nth(9).click(); assert.equal(await q.evaluate(() => document.documentElement.dataset.paper), 'night', '고른 종이가 지금 화면에 적용된다');
  await q.waitForTimeout(400); assert.deepEqual(writes, [], '남이 종이를 바꿔도 저장 요청이 없다');
  await q.keyboard.press('Escape'); await q.waitForTimeout(200);
  // 다시 열면 주인이 고른 종이로 돌아오고, 주인의 트리도 그대로다
  await b.go('/v51/'); await open51(b, SHARE); await big(q); assert.equal(await q.evaluate(() => document.documentElement.dataset.paper || ''), '', '다시 열어도 속마음을 열기 전에는 순간 종이가 보이지 않는다');
  await dev.go('/v51/'); await open51(dev, key); await big(p); await until(p, () => !!document.documentElement.dataset.paper); assert.equal(await p.evaluate(() => document.documentElement.dataset.paper), 'pink', '주인의 종이는 그대로다'); await dev.go('/v51/'); await booted(p);      // 종이의 값 파일은 늦게 받는다
  // [크게]는 늘 보이고 읽기만 된다. 앞뒤 넘기기의 개수에도 나만 보는 속마음이 드러나지 않는다
  writes.length = 0;
  await q.locator('#bigBar .ppTools button', { hasText: '크게' }).click(); await q.locator('#paperBig[open]').waitFor();
  assert.deepEqual(await q.evaluate(() => [document.querySelector('#paperBig .ppTool') ? 1 : 0, document.querySelectorAll('#paperBig textarea').length, document.querySelector('#paperBig footer small').textContent, [...document.querySelectorAll('#paperBig .ppGo')].map((b) => b.disabled), document.querySelector('#paperBig .ppText').textContent]), [0, 0, '', [true, true], '공개한 속마음이 없어요'], '남의 크게 읽기는 읽기만 하고 속마음 개수를 드러내지 않는다');
  await q.keyboard.press('Escape'); await q.waitForTimeout(200);
  assert.deepEqual(writes, [], '남의 크게 읽기도 저장 요청이 없다');
  // 주인이 속마음은 함께 보이게 하면 남의 트리에서도 받은 속마음만으로 앞뒤를 넘긴다
  await p.evaluate((k) => account.saveTreeExtras(k, { memoOpen: true }), key); await q.waitForTimeout(300);
  await b.go('/v51/'); await open51(b, SHARE); await big(q); writes.length = 0;
  await q.locator('#bigBar .ppTools button', { hasText: '크게' }).click(); await q.locator('#paperBig[open]').waitFor();
  const openRead = () => q.evaluate(() => [document.querySelector('#paperBig .ppTool') ? 1 : 0, document.querySelectorAll('#paperBig textarea').length, document.querySelector('#paperBig footer small').textContent, [...document.querySelectorAll('#paperBig .ppGo')].map((b) => b.disabled), document.querySelector('#paperBig .ppText').textContent, TreePage.now.momentKey]);
  assert.deepEqual(await openRead(), [0, 0, '1 / 3', [true, false], '속마음 0', id(0)], '함께 보이게 한 속마음 3개 중 첫째를 읽기만 한다');
  await q.locator('#paperBig .ppGo').nth(1).click(); await until(q, (k) => TreePage.now.momentKey === k, id(2));
  assert.deepEqual(await openRead(), [0, 0, '2 / 3', [false, false], '크게 고친 속마음', id(2)], '함께 보이게 한 둘째 속마음으로 넘어간다');
  await q.locator('#paperBig .ppGo').nth(1).click(); await until(q, (k) => TreePage.now.momentKey === k, id(4));
  assert.deepEqual(await openRead(), [0, 0, '3 / 3', [false, true], '속마음 4', id(4)], '함께 보이게 한 마지막 속마음다');
  await q.waitForTimeout(300); assert.deepEqual(writes, [], '남의 크게 읽기 넘기기도 저장 요청이 없다');
  // 다시 속마음은 닫으면 받은 속마음이 없어 개수도 단추도 드러나지 않는다
  await q.keyboard.press('Escape'); await p.evaluate((k) => account.saveTreeExtras(k, { memoOpen: false }), key); await q.waitForTimeout(300);
  await b.go('/v51/'); await open51(b, SHARE); await big(q); await q.locator('#bigBar .ppTools button', { hasText: '크게' }).click(); await q.locator('#paperBig[open]').waitFor();
  assert.deepEqual(await openRead(), [0, 0, '', [true, true], '공개한 속마음이 없어요', id(0)], '나만 보는 속마음은 개수에도 드러나지 않는다');
  assert.deepEqual([...dev.errors, ...b.errors], []);
});

test('#3213 67-3: 넓은 화면과 휴대폰에서는 유튜브도 틱톡도 [원본 보기], 눕힌 휴대폰은 유튜브와 틱톡 글이 서로 달라 그대로 둔다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 });
  const ttUrl = 'https://www.tiktok.com/@a/video/7111111111111111111';
  const yt = { ...make(1)[0], id: 'bigvideo000', out: true, whole: true, note: '유튜브 순간' };
  const tt = { ...make(1)[0], momentKey: id(8), id: 'tiktokVid01', kind: 'tiktok', platform: 'tiktok', videoId: '7111111111111111111', url: ttUrl, openUrl: ttUrl, site: 'TikTok', vertical: true, whole: true, note: '틱톡 순간', videoTitle: '틱톡 영상' };
  await dev.go('/v51/');
  const key = await dev.p.evaluate(async (moments) => (await account.save({ name: '원본 글', skin: 'mind', moments })).key, [yt, tt]);
  for (const [w, h, wide] of [[1366, 900, true], [768, 1024, true], [390, 844, true], [844, 390, false]]) {
    await dev.p.setViewportSize({ width: w, height: h }); await open51(dev, key);
    for (const [mk, out] of [[id(0), wide ? '원본 보기' : '유튜브에서 보기'], [id(8), wide ? '원본 보기' : '원본 사이트에서 보기']]) {
      await dev.p.evaluate((k) => TreePage.show(k), mk); await dev.p.waitForTimeout(150);
      const got = await dev.p.evaluate(() => { const b = document.getElementById('seeOut'); return [b.textContent, b.hidden, b.getClientRects().length > 0, b.href]; });
      if (w === 390 || h === 390) { assert.equal(got[2], false, '휴대폰의 원본 보기는 ⋯ 안에 있다'); await dev.p.locator(w === 390 ? '#pkMore' : '#seeMenu').click(); got[2] = await dev.p.locator('#momentMenu').getByRole('button', { name: out, exact: true }).isVisible(); await dev.p.keyboard.press('Escape'); }
      assert.deepEqual(got.slice(0, 3), [out, false, true], w + 'x' + h + ' ' + mk + ' 원본 단추 글');
      assert.equal(got[3], mk === id(8) ? ttUrl : 'https://www.youtube.com/watch?v=bigvideo000', w + 'x' + h + ' 원본 단추 주소');
    }
  }
  assert.deepEqual(dev.errors, []);
});

test('#3213 39: 순간 단추 줄 — 언제 누구 · 삭제와 되돌리기 · 가위 편집 · 영상 바꾸기(새 순간으로 갈아 끼움), 남의 트리에는 없다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); const key = await save(dev, make(3, (i) => i ? {} : { memo: '그대로 남을 속마음', ticks: [{ line: 0, t: 12 }] }), 'mind'); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE }); await open51(dev, key);
  const row = () => p.evaluate(() => [...document.querySelectorAll('#seeActs > *')].flatMap((e) => e.id === 'ghostActs' ? [...e.children] : [e]).filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').trim() || e.ariaLabel));
  await until(p, () => !document.getElementById('seeSwap').hidden);      // 영상 바꾸기는 ease51.js 를 받은 뒤에 나온다
  assert.deepEqual(await row(), ['원본 보기', '공감', '이어 보기 켬', '영상 바꾸기', '가위 편집', '언제 · 누구', '지우기', '⋯']);
  for (const w of [1366, 768]) { await p.setViewportSize({ width: w, height: w === 768 ? 1024 : 900 }); await p.waitForTimeout(200); await clean51(dev, w + ' 순간 단추 줄', '#seeActs'); } await p.setViewportSize({ width: 1366, height: 900 });
  await press51(p, '#seeMenu'); assert.deepEqual((await p.locator('#momentMenu button').allInnerTexts()).slice(0, 3), ['순간 고치기', '다른 트리로 옮기기', '목록에 담기'], '단추 줄에 나온 것은 ⋯ 에 두 번 두지 않는다'); await p.keyboard.press('Escape');
  // 놀이 그림으로 보는 트리(.scened)에서는 단추 줄의 넷이 숨는다. 그때는 [언제 · 누구]와 [지우기]가 ⋯ 안에 있다
  await p.evaluate(() => document.getElementById('treePage').classList.add('scened')); await press51(p, '#seeMenu'); const scene = await p.locator('#momentMenu button').allInnerTexts(); assert.ok(scene.includes('언제 · 누구') && scene.includes('지우기'), scene.join(' | ')); await p.keyboard.press('Escape'); await p.evaluate(() => document.getElementById('treePage').classList.remove('scened'));
  await p.locator('#seeJot').click(); await p.locator('dialog[open]', { hasText: '언제, 누구' }).waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // 가위 편집은 내 트리에서 열린다
  await p.locator('#seeScissor').click(); await p.locator('#cutEdit[open]').waitFor(); await p.keyboard.press('Escape'); await p.locator('#cutEdit').waitFor({ state: 'hidden' });
  // 삭제와 되돌리기. [되돌리기]는 밝은 화면에서만 노란 글자다(어두운 화면은 알림 바탕이 밝아 전의 글자색 그대로)
  await p.locator('#seeCut').click(); await until(p, () => TreePage.tree.moments.length === 2);
  assert.deepEqual(await p.locator('#toast button', { hasText: '되돌리기' }).evaluate((b) => { const root = document.documentElement, was = root.dataset.theme, look = () => [getComputedStyle(b).textDecorationLine, getComputedStyle(b).color === getComputedStyle(document.getElementById('toast')).color], out = {}; for (const k of ['dark', 'light']) { root.dataset.theme = k; out[k] = look(); } if (was === undefined) delete root.dataset.theme; else root.dataset.theme = was; return out; }), { dark: ['underline', true], light: ['none', false] });
  await p.locator('#toast button', { hasText: '되돌리기' }).click(); await until(p, () => TreePage.tree.moments.length === 3); assert.deepEqual(await p.evaluate(() => [TreePage.tree.moments[0].momentKey, TreePage.tree.moments[0].memo]), [id(0), '그대로 남을 속마음']); await p.evaluate((k) => TreePage.show(k), id(0));
  // 영상 바꾸기: 담기 창에서 고른 영상으로 새 순간을 만들어 그 자리에 갈아 끼운다. 자리와 차례만 그대로이고 옛 순간의 것은 넘어오지 않는다
  const swap = async (id, note = '') => {
    await until(p, () => !document.getElementById('seeSwap').hidden); await p.locator('#seeSwap').click(); await p.locator('#address').fill('https://youtu.be/' + id + '?t=5'); await until(p, () => !document.getElementById('whole').disabled);
    if (note) { await p.locator('#tap:not([disabled])').click({ timeout: 15000 }); await p.locator('#memo').fill(note); await p.locator('#save').click(); } else await p.locator('#whole').click();
    await until(p, (x) => document.getElementById('composer').hidden && TreePage.now?.id === x, id); await p.locator('#toast', { hasText: '영상을 바꿨어요' }).waitFor({ timeout: 20000 });
  };
  const snap = () => p.evaluate(() => { const t = TreePage.tree, m = TreePage.now; return [t.moments.length, t.moments.indexOf(m), m.momentKey, m.id, m.note, m.memo || '', m.shape || '', m.ticks?.length || 0]; });
  const stored = async () => (await doc(server, key)).moments.map((m) => [(/v=([\w-]{11})/.exec(m.url || '') || [])[1] || m.id, m.note || '']);
  const beforeKeys = await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey));
  await swap('swapVideo01', '바꾼 영상 한마디');
  const made = await snap(), madeKey = made[2];
  assert.ok(madeKey !== id(0) && /^[\w-]{11}$/.test(madeKey), '순간 번호가 새것이다 ' + madeKey);
  assert.deepEqual([made[0], made[1], ...made.slice(3)], [3, 0, 'swapVideo01', '바꾼 영상 한마디', '그대로 남을 속마음', '하트', 0], '새 순간: 한마디는 담기 창에서 적은 글, 속마음과 느낌은 옛 순간에서 오고, 초 표시는 옛 영상의 것이라 오지 않는다. 자리와 차례는 그대로다');
  assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), [madeKey, beforeKeys[1], beforeKeys[2]], '다른 순간의 자리와 번호는 그대로다');
  assert.deepEqual((await stored())[0], ['swapVideo01', '바꾼 영상 한마디'], '서버에도 새 순간이 그 자리에 있다'); assert.equal((await doc(server, key)).moments.length, 3);
  // [되돌리기]: 옛 순간이 같은 번호로 제자리에 오고 한마디 · 속마음 · 느낌 · 초 표시가 모두 돌아온다
  await p.locator('#toast button', { hasText: '되돌리기' }).click(); await until(p, (k) => TreePage.tree.moments[0]?.momentKey === k, id(0));
  assert.deepEqual(await snap(), [3, 0, id(0), 'bigvideo000', '장면 0', '그대로 남을 속마음', '하트', 1], '되돌리면 옛 순간이 같은 번호로 제자리에 온다');
  assert.deepEqual((await stored())[0], ['bigvideo000', '장면 0'], '서버에도 옛 순간이 돌아온다'); assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), beforeKeys, '되돌리면 차례도 그대로다');
  // 다시 바꾸고 새로 고쳐도 화면과 서버에 같은 값이 남는다
  await swap('swapVideo01', '바꾼 영상 한마디'); const again = await snap(); await open51(dev, key);
  assert.deepEqual(await snap(), again, '새로 고쳐도 바꾼 값이 남는다');
  assert.deepEqual([again[1], again[3], again[4], again[5], again[6], again[7]], [0, 'swapVideo01', '바꾼 영상 한마디', '그대로 남을 속마음', '하트', 0]);
  assert.deepEqual((await stored())[0], ['swapVideo01', '바꾼 영상 한마디'], '서버에 저장된 값도 같다');
  // 남의 트리: 못 하는 일은 자물쇠로만
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }); await b.go('/v51/'); await open51(b, SHARE); assert.deepEqual(await b.p.evaluate(() => ['seeSwap', 'seeScissor', 'seeJot', 'seeCut'].filter((i) => document.getElementById(i).getClientRects().length)), []); assert.deepEqual([...dev.errors, ...b.errors], []);
});

test('#3213 36-7: 크게 읽기에서 닫기 누름 칸을 보장해도 종이 윗줄이 밀리지 않는다', SKIP(90000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  await dev.go('/v51/');
  const key = await save(dev, make(5, i => ({ memo: '속마음 ' + i })));
  for (const [width, height] of [[1366, 900], [768, 1024]]) {
    await p.setViewportSize({ width, height });
    await open51(dev, key);
    await big(p);
    await p.locator('#bigBar .ppTools button', { hasText: '크게' }).click();
    const dialog = p.locator('#paperBig[open]');
    await dialog.locator('.ppText').waitFor();
    await p.evaluate(() => document.fonts.ready);
    await dialog.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const close = dialog.locator('.mnX');
    const button = await close.boundingBox();
    assert.ok(button.width >= 44 && button.height >= 44);
    const glyph = await close.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      const d = el.closest('dialog').getBoundingClientRect();
      const style = getComputedStyle(el);
      return [d.right - r.right, r.top + r.height / 2 - d.top, style.fontSize, r.width];
    });
    assert.equal(glyph[2], '16px');
    assert.ok(Math.abs(glyph[0] - 16) <= 1 && Math.abs(glyph[1] - 35) <= 1, JSON.stringify(glyph));
    assert.ok(Math.abs(glyph[3] - 12.44) <= 1, JSON.stringify(glyph));
    const tool = dialog.locator('.ppTool');
    await tool.click();
    await dialog.locator('.ppPick').waitFor();
    await tool.click();
    const outer = await dialog.boundingBox();
    const text = await dialog.locator('.ppText').boundingBox();
    assert.ok(Math.abs(text.y - outer.y - 74) <= 1, JSON.stringify({ text, outer }));
    assert.ok(Math.abs(text.height - 525.11) <= 1, JSON.stringify(text));
    await close.click();
    await dialog.waitFor({ state: 'hidden' });
    await p.keyboard.press('Escape');
  }
});

// ---------- 디자인 11판의 기본 화면(스위치를 켜지 않은 모습, #3376) ----------
const plain = (t) => { Down.show = false; t.after(() => { Down.show = true; }); };
const seenIn = (p, q) => p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => e.ariaLabel || e.innerText.replace(/\s+/g, ' ').trim()), q);
const rowsIn = async (p) => { await p.locator('#tdMenu').waitFor({ timeout: 10000 }); return p.evaluate(() => [...document.querySelectorAll('#tdMenu [role=menuitem]')].map((b) => b.querySelector('span').firstChild.data)); };

test('#3376 11판 넓은 트리: 영상 바로 아래 한 줄에서 공감 · 느낌 · ⋯ · 지우기를 하고, 디자인에 없는 단추는 없다', SKIP(150000), async (t) => {
  plain(t); const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(4, (i) => i ? {} : { memo: '첫 줄\n둘째 줄' }), 'mind'); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE }); await open51(dev, key); await p.locator('#tdMore').waitFor();
  const tops = await p.evaluate(() => ['seeStage', 'seg', 'seeFoot', 'strip', 'say'].map((id) => document.getElementById(id)).filter((e) => e.offsetHeight > 8).map((e) => Math.round(e.getBoundingClientRect().top)));
  assert.deepEqual(tops, tops.slice().sort((a, b) => a - b), '영상 · 재생바 · 단추 줄 · 종이의 차례');
  assert.deepEqual(await seenIn(p, '#seeActs > *'), ['공감', '더 보기', '이 영상 지우기']); assert.equal(await p.locator('#tdFeels button').count(), 6);
  for (const q of ['#treeRole', '#treeCare', '#treeLike', '#seeOut', '#seeAuto', '#seeSwap', '#seeScissor', '#seeJot', '#seeCut', '#seeMenu', '#letter .ltOff', '#letter .ltOpen']) assert.equal(await p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).length, q), 0, q + ' 는 화면에 없다');
  assert.equal(await p.evaluate(() => /r12_|undefined|NaN/.test([...document.querySelectorAll('#see *')].map((e) => (e.ariaLabel || '') + (e.title || '')).join(' ') + document.getElementById('see').innerText)), false, '낱말의 열쇠가 그대로 읽히지 않는다');
  // 느낌: 누르면 바로 남고, 같은 것을 다시 누르면 비운다
  await p.locator('#tdFeels button').nth(2).click(); await until(p, () => TreePage.now.shape === '물방울'); assert.equal(await p.locator('#tdFeels [aria-pressed=true]').getAttribute('aria-label'), '뭉클');
  await p.locator('#tdFeels button').nth(2).click(); await until(p, () => !TreePage.now.shape); assert.equal(await p.locator('#tdFeels [aria-pressed=true]').count(), 0);
  // 공감: 색과 수
  await p.locator('#seeLike').click(); await until(p, () => document.getElementById('seeLike').getAttribute('aria-pressed') === 'true'); assert.equal((await p.locator('#seeLike').innerText()).replace(/\s+/g, ' ').trim(), '공감 1');
  // ⋯: 디자인의 일과, 디자인에 더하기로 한 [다른 트리로 옮기기]
  await p.locator('#tdMore').click(); assert.deepEqual(await rowsIn(p), ['가위로 자르기', '언제 · 누구', '순간 고치기', '트리 고치기', '영상 바꾸기', '이거 뭐야? 누구야?', '유튜브에서 보기', '속마음도 공개하기', '다른 트리로 옮기기', '이 영상 지우기', '트리 전체 지우기']);
  const fit = await p.evaluate(() => { const r = document.getElementById('tdMenu').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }); assert.equal(fit, true, '메뉴가 화면 안에 있다');
  await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => document.activeElement.innerText.trim()), '언제 · 누구'); await p.keyboard.press('Escape'); assert.deepEqual(await p.evaluate(() => [!!document.getElementById('tdMenu'), document.activeElement.id, document.getElementById('tdMore').getAttribute('aria-expanded')]), [false, 'tdMore', 'false']);
  await p.locator('#tdMore').click(); await p.locator('#tdMenu button', { hasText: '다른 트리로 옮기기' }).click(); await p.locator('#momentMenu .menuHead', { hasText: '옮길' }).waitFor(); await p.keyboard.press('Escape'); await until(p, () => document.getElementById('momentMenu').hidden);
  // 지우고 되돌린다
  await p.locator('#tdBin').click(); await until(p, () => TreePage.tree.moments.length === 3); await p.locator('#toast button').click(); await until(p, () => TreePage.tree.moments.length === 4);
  await p.locator('#nameBin').click(); await p.locator('#care[open] .careBad').waitFor(); await p.locator('#care .line').first().click(); await until(p, () => !document.getElementById('care').open); assert.equal((await doc(server, key)).moments.length, 4, '묻는 창에서 그만두면 그대로다');
  for (const [w, h] of [[1366, 900], [1024, 768], [768, 1024], [1920, 1080]]) { await p.setViewportSize({ width: w, height: h }); await settleRects(p, ['#seeFoot', '#treeShape'], { label: w + ' 단추 줄' }); await clean51(dev, w + ' 단추 줄', '#seeFoot'); await clean51(dev, w + ' 머리줄', '#treeTop');
    // 이름 바꾸기와 지우기의 누름 칸은 저마다 44 이상이고 서로 겹치지 않는다
    const [go, bin] = await p.evaluate(() => ['nameGo', 'nameBin'].map((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(), s = getComputedStyle(e, '::after'); return [r.left + parseFloat(s.left), r.left + parseFloat(s.left) + parseFloat(s.width), parseFloat(s.height)]; }));
    assert.ok(go[1] <= bin[0] && go[1] - go[0] >= 43.9 && bin[1] - bin[0] >= 43.9 && go[2] >= 43.9 && bin[2] >= 43.9, w + ' ' + JSON.stringify([go, bin])); }
  assert.deepEqual(dev.errors, []);
});

test('#3376 11판 ⋯ 목록의 순간 고치기: 내 트리에서 제목과 꼬리표를 고치고, 남의 트리·손님에게는 없다', SKIP(150000), async (t) => {
  plain(t); const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(4, (i) => i === 1 ? { shape: '하트', memo: '속마음' } : {}), 'mind');
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  await open51(dev, key); await p.locator('#tdMore').waitFor();
  // 넓은 화면 #tdMore 의 ⋯ 목록 안에서 연다
  await p.locator('#tdMore').click(); await p.locator('#tdMenu [role=menuitem]', { hasText: '순간 고치기' }).waitFor();
  const item = p.locator('#tdMenu [role=menuitem]', { hasText: '순간 고치기' });
  assert.equal(await item.count(), 1, '넓은 화면 ⋯ 목록에 순간 고치기가 있다');
  await item.click();
  await p.locator('.careForm').waitFor();
  const input = (name) => p.locator('.careField', { hasText: name }).locator('input,textarea');
  assert.ok((await input('제목').inputValue()).trim().length > 0, '지금 제목이 채워져 있다');
  await input('제목').fill('고친 제목');
  await p.locator('#careTag').fill('바다'); await p.locator('#careTag').press('Enter');
  await p.locator('.careForm button[type=submit]').click();
  await p.waitForFunction(() => !document.getElementById('care').open, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  assert.equal((await doc(server, key)).moments.find((m) => m.id === id(0)).title, '고친 제목', '제목이 저장된다');
  assert.ok((await doc(server, key)).moments.find((m) => m.id === id(0)).keywords.includes('바다'), '꼬리표가 저장된다');
  // 휴대폰 #pkMore 의 ⋯ 목록에도 있다
  const c = await device(browser, server.origin, { width: 390 }), q = c.p; await c.go('/v51/'); await open51(c, key); await q.locator('#pkMore').waitFor();
  await q.locator('#pkMore').click(); await q.locator('#tdMenu [role=menuitem]', { hasText: '순간 고치기' }).waitFor();
  await q.keyboard.press('Escape');
  // 남의 트리에는 없다
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), r = b.p; await b.go('/v51/'); await open51(b, SHARE); await r.locator('#tdMore').waitFor();
  await r.locator('#tdMore').click(); assert.equal(await r.locator('#tdMenu [role=menuitem]', { hasText: '순간 고치기' }).count(), 0, '남의 트리 ⋯ 에는 없다'); await r.keyboard.press('Escape');
  // 서버도 거절한다
  const refused = await r.evaluate(async ({ k, m }) => { try { await account.change(k, m, { memo: '몰래 고침' }); return 'ok'; } catch (e) { return String(e.status || e.code || e.message || e); } }, { k: key, m: id(1) });
  assert.notEqual(refused, 'ok', '남의 트리 순간은 서버가 거절한다: ' + refused);
  assert.notEqual((await doc(server, key)).moments.find((m) => m.id === id(1)).memo, '몰래 고침', '몰래 고친 속마음이 남지 않는다');
  // 손님에게는 없다
  const guest = await page(browser, server.origin, { width: 1366 }); await guest.go('/v51/tree?t=' + SHARE); await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  assert.equal(await guest.p.getByText('순간 고치기', { exact: true }).count(), 0, '손님 화면에 순간 고치기가 없다');
  assert.deepEqual([...dev.errors, ...b.errors, ...c.errors, ...guest.errors], []);
});

test('#3376 11판 ⋯ 목록의 트리 고치기: 내 트리에서 주제와 표지를 고치고, 남의 트리·손님에게는 없다', SKIP(150000), async (t) => {
  plain(t); const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(4), 'mind');
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  await open51(dev, key); await p.locator('#tdMore').waitFor();
  await p.locator('#tdMore').click(); await p.locator('#tdMenu [role=menuitem]', { hasText: '트리 고치기' }).waitFor();
  assert.equal(await p.locator('#tdMenu [role=menuitem]', { hasText: '트리 고치기' }).count(), 1, '넓은 화면 ⋯ 목록에 트리 고치기가 있다');
  await p.locator('#tdMenu [role=menuitem]', { hasText: '트리 고치기' }).click();
  await p.locator('.careForm').waitFor();
  const field = (name) => p.locator('.careField', { hasText: name }).locator('input,select');
  await field('좋아하는 대상').fill('바다를 부르는 가수');
  await p.locator('.careForm button[type=submit]').click();
  await p.waitForFunction(() => !document.getElementById('care').open, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  assert.equal((await doc(server, key)).subject, '바다를 부르는 가수', '주제가 저장된다');
  // 휴대폰 #pkMore 의 ⋯ 목록에도 있다
  const c = await device(browser, server.origin, { width: 390 }), q = c.p; await c.go('/v51/'); await open51(c, key); await q.locator('#pkMore').waitFor();
  await q.locator('#pkMore').click(); await q.locator('#tdMenu [role=menuitem]', { hasText: '트리 고치기' }).waitFor();
  await q.keyboard.press('Escape');
  // 남의 트리에는 없다
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), r = b.p; await b.go('/v51/'); await open51(b, SHARE); await r.locator('#tdMore').waitFor();
  await r.locator('#tdMore').click(); assert.equal(await r.locator('#tdMenu [role=menuitem]', { hasText: '트리 고치기' }).count(), 0, '남의 트리 ⋯ 에는 없다'); await r.keyboard.press('Escape');
  // 서버도 거절한다
  const refused = await r.evaluate(async ({ k }) => { try { await account.rename(k, '몰래 고친 이름'); return 'ok'; } catch (e) { return String(e.status || e.code || e.message || e); } }, { k: key });
  assert.notEqual(refused, 'ok', '남의 트리는 서버가 고치기를 거절한다: ' + refused);
  assert.equal((await doc(server, key)).title, '큰 트리', '이름이 바뀌지 않는다');
  // 손님에게는 없다
  const guest = await page(browser, server.origin, { width: 1366 }); await guest.go('/v51/tree?t=' + SHARE); await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  assert.equal(await guest.p.getByText('트리 고치기', { exact: true }).count(), 0, '손님 화면에 트리 고치기가 없다');
  assert.deepEqual([...dev.errors, ...b.errors, ...c.errors, ...guest.errors], []);
});

test('#3376 11판 남의 트리와 추천 트리: ⋯ 에 신고가 있고 고치는 일은 없으며, 추천 트리는 그 주소를 보낸다', SKIP(120000), async (t) => {
  plain(t); const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }); await dev.go('/v51/');
  const key = await save(dev, make(4), 'mind'); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), q = b.p; await b.go('/v51/'); await open51(b, SHARE); await q.locator('#tdMore').waitFor();
  assert.deepEqual([await q.locator('#tdFeels').isVisible(), await q.locator('#tdBin').isVisible(), await q.locator('#nameBin').isVisible(), await q.locator('#ghostActs .vLock').count() ? await q.locator('#ghostActs .vLock').first().isVisible() : false], [false, false, false, false]);
  await q.locator('#tdMore').click(); assert.deepEqual(await rowsIn(q), ['이거 뭐야? 누구야?', '유튜브에서 보기', '이 순간 신고하기', '이 트리 신고하기']); await q.keyboard.press('Escape');
  await q.locator('#treeLike').waitFor(); assert.match(await q.locator('#treeLike').innerText(), /트리 공감/);
  assert.deepEqual(await q.evaluate(() => ['held', 'wide', 'solo', 'bigStage', 'scened'].filter((c) => { const page = document.getElementById('treePage'), had = page.classList.contains(c); page.classList.add(c); const on = [...document.querySelectorAll('#ghostActs .vLock')].some((e) => e.getClientRects().length); if (!had) page.classList.remove(c); return on; })), [], '자물쇠 단추는 어느 화면에서도 보이지 않는다(디자인 11판)');
  // 휴대폰: 남의 트리의 ⋯ 와 내 트리의 ⋯
  const c = await device(browser, server.origin, { as: 'subject-b', width: 390 }), m = c.p; await c.go('/v51/'); await open51(c, SHARE); assert.deepEqual(await m.evaluate(() => { const b = document.getElementById('treeBack'), r = b.getBoundingClientRect(), n = document.getElementById('treeName').getBoundingClientRect(); return [b.textContent, b.scrollWidth <= b.clientWidth + 1, r.right <= n.left + 1]; }), ['‹', true, true], '휴대폰의 이전 단추는 화살표만 있고 제목을 덮지 않는다'); await m.locator('#pkMore').click(); { const l = await rowsIn(m); assert.deepEqual([l.slice(0, 2), l.slice(-2), l.some((x) => /지우기|자르기|옮기기/.test(x))], [['이거 뭐야? 누구야?', '유튜브에서 보기'], ['이 순간 신고하기', '이 트리 신고하기'], false]); } await m.keyboard.press('Escape');
  // 추천 트리: 신고할 사람이 없어 ⋯ 가 없고, 숫자가 아닌 글이 없고, [공유]는 누구에게나 같은 주소를 복사한다
  await c.go('/v51/tree?g=s0'); await until(m, () => TreePage.tree?.shelf); await m.locator('#pkBar').waitFor(); assert.equal(await m.locator('#pkMore').isVisible(), false); assert.doesNotMatch(await m.locator('#treePage').innerText(), /NaN|undefined/);
  await b.go('/v51/tree?g=s0'); await until(q, () => TreePage.tree?.shelf); await q.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.copied = x; }; }); await q.locator('#treeSend').click(); await until(q, () => window.copied); assert.equal(await q.evaluate(() => window.copied), server.origin + '/v51/tree?g=s0');
  assert.deepEqual([...dev.errors, ...b.errors, ...c.errors], []);
});

test('#3376 11판 내 트리의 마음: 받은 수가 있을 때만 나오고 서버 수 그대로 — 다른 회원이 누르고 거두면 맞고, 누름 칸은 1366·1024·768·390에서 44', SKIP(180000), async (t) => {
  plain(t); const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(4), 'mind'); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const isLike = () => p.locator('#treeLike').isVisible();
  // 받은 마음이 0 이면 내 트리에 마음 단추가 없다(디자인 11판)
  await open51(dev, key); await p.locator('#tdMore').waitFor(); await p.waitForTimeout(400);
  assert.equal(await isLike(), false, '받은 마음 0 이면 내 트리에 마음 단추가 없다');
  // 다른 회원이 마음 하나 → 내 트리에 서버의 진짜 수 1 이 나온다
  const b = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), q = b.p; await b.go('/v51/'); await open51(b, SHARE); await q.locator('#tdMore').waitFor();
  await q.locator('#treeLike').click(); await until(q, () => document.getElementById('treeLike').getAttribute('aria-pressed') === 'true');
  await open51(dev, key); await p.waitForFunction(() => { const e = document.getElementById('treeLike'); return !!e && e.getClientRects().length > 0; }, null, { timeout: 10000 });
  const likeText = async () => (await p.locator('#treeLike').innerText()).replace(/\s+/g, ' ').trim();
  assert.deepEqual([await likeText(), await p.locator('#treeLike').getAttribute('aria-pressed')], ['1', 'false'], '서버의 진짜 받은 수 1');
  // 머리줄: 마음 단추가 있는 내 트리에서 다른 단추와 겹치지 않고 저마다 누름 칸 44 이상 — 1366 · 1024 · 768 · 390
  for (const [w, h] of [[1366, 900], [1024, 768], [768, 1024], [390, 844]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForFunction((w) => innerWidth === w && (w > 760 ? !document.getElementById('treePage').classList.contains('pkInn') : document.getElementById('treePage').classList.contains('pkInn')), w, { timeout: 10000 }).catch(() => {});
    await p.waitForTimeout(500);
    const hits = await p.evaluate(auditHitOwners, { within: '#treeTop' });
    assert.deepEqual([hits.small, hits.misses, hits.overlaps], [[], [], []], w + ' 머리줄 누름 칸 ' + JSON.stringify({ small: hits.small, misses: hits.misses, overlaps: hits.overlaps }));
    if (w > 760) assert.equal(await isLike(), true, w + ' 넓은 화면 내 트리에 마음 단추가 있다');
    else assert.equal(await isLike(), false, w + ' 휴대폰 머리줄에는 마음 단추가 없다(디자인 11판)');
  }
  await p.setViewportSize({ width: 1366, height: 900 });
  await p.waitForFunction(() => innerWidth === 1366 && !document.getElementById('treePage').classList.contains('pkInn'), null, { timeout: 10000 }).catch(() => {});
  await p.waitForFunction(() => { const e = document.getElementById('treeLike'); return !!e && e.getClientRects().length > 0; }, null, { timeout: 10000 });
  // 내 트리에서 내가 눌러도 수가 는다(디자인 11판과 같다) — 다시 누르면 되돌아온다
  await p.locator('#treeLike').click(); await until(p, () => document.getElementById('treeLike').getAttribute('aria-pressed') === 'true'); await p.waitForTimeout(400);
  assert.equal(await likeText(), '2', '내가 누르면 2');
  await p.locator('#treeLike').click(); await until(p, () => document.getElementById('treeLike').getAttribute('aria-pressed') === 'false'); await p.waitForTimeout(400);
  assert.equal(await likeText(), '1', '다시 누르면 1');
  // 다른 회원이 거두면 0 이 되어 단추가 사라진다
  await q.locator('#treeLike').click(); await until(q, () => document.getElementById('treeLike').getAttribute('aria-pressed') === 'false');
  await open51(dev, key); await p.waitForTimeout(500);
  assert.equal(await isLike(), false, '다른 회원이 거두어 0 이면 단추가 없다');
  // 나만 보기(공유를 끊은) 트리: 받은 마음이 없어 단추가 없다
  const priv = await save(dev, make(4), 'mind'); await open51(dev, priv); await p.waitForTimeout(400);
  assert.equal(await isLike(), false, '나만 보기 트리에는 마음 단추가 없다');
  assert.deepEqual([...dev.errors, ...b.errors], []);
});

test('#3376 41-7 전체 보기 시범 캐릭터: 넓은 화면의 회전 카드 · 기억조각상 · 영상 벽 전체 보기에서 "날 눌러 봐!"가 나타났다 사라지고, 재생기 위에 없으며, LP 전체 보기에는 없다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), seed = await device(browser, server.origin, { width: 1366 }); await seed.go('/v51/');
  const key = await save(seed, make(3), 'mind'); await seed.ctx.close();
  for (const [width, height] of [[768, 1024], [1366, 900]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await dev.go('/v51/'); await p.setViewportSize({ width, height });
    for (const shape of ['blossom', 'index', 'wall']) {
      await look(p, key, shape); await fresh(p); await p.evaluate(() => { try { localStorage.removeItem('lt.wallTold'); } catch {} });
      await open51(dev, key);
      await p.waitForFunction((s) => document.getElementById('treeShape').dataset.shape === s, shape, { timeout: 10000 });
      await palUp(p); await press51(p, '#seeBig');
      await waitPalBubble(p, '날 눌러 봐!', 4500);
      assert.equal(await palBubble(p), '날 눌러 봐!', width + ' ' + shape + ' 시범 캐릭터 말');
      await p.waitForFunction((s) => { const c = document.getElementById('treePage').classList; return s === 'blossom' ? c.contains('bigStage') : c.contains('held'); }, shape, { timeout: 8000 });
      assert.equal(await p.evaluate(() => { const l = Pal51.layer; return !!l?.isConnected && !l.hidden && getComputedStyle(l).visibility !== 'hidden' && getComputedStyle(l.querySelector('.palMe')).opacity === '1'; }), true, width + ' ' + shape + ' 전체 보기 캐릭터');
      assert.deepEqual(await palOverFrame(p), [], width + ' ' + shape + ' 재생기 위에 없음');
      if (shape === 'wall') {
        await waitPalBubble(p, '왼쪽 위 [배경 · 모양]', 4500);
        assert.equal(await palBubble(p), '왼쪽 위 [배경 · 모양]에서 바탕색과 카드 크기를 바꿀 수 있어', width + ' 영상 벽 안내 말');
        assert.equal(await p.evaluate(() => localStorage.getItem('lt.wallTold')), '1', width + ' 안내 본 기록');
      } else {
        await p.waitForFunction(() => { const b = document.querySelector('.palTalk'); return !b || b.hidden || !b.getClientRects().length; }, null, { timeout: 7000 });
      }
      assert.deepEqual(dev.errors, [], width + ' ' + shape + ' 오류 0');
    }
    await look(p, key, 'lp'); await open51(dev, key);
    await p.waitForFunction(() => document.getElementById('treeShape').dataset.shape === 'lp', null, { timeout: 10000 });
    await press51(p, '#seeBig');
    await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage'), null, { timeout: 8000 }); await p.waitForTimeout(800);
    assert.deepEqual(await p.evaluate(() => ({ layer: !!document.querySelector('.palLayer'), connected: !!Pal51.layer?.isConnected })), { layer: false, connected: false }, width + ' LP 전체 보기 캐릭터 없음');
    assert.deepEqual(dev.errors, [], width + ' LP 오류 0'); await dev.ctx.close();
  }
});

test('#3376 60-3 영상 벽 첫 안내: 넓은 화면 벽 전체 보기에 왼쪽 위 [배경 · 모양] 안내가 알맞은 글·자리로 나오고, 새로고침 뒤 다시 나오지 않으며, 저장이 막혀도 오류가 없다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await save(dev, make(3), 'wall'); await fresh(p);
  const hint = '왼쪽 위 [배경 · 모양]에서 바탕색과 카드 크기를 바꿀 수 있어';
  for (const [width, height] of [[768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => { try { localStorage.removeItem('lt.wallTold'); } catch {} }); await fresh(p);
    await open51(dev, key);
    await p.waitForFunction(() => document.getElementById('treeShape').dataset.shape === 'wall', null, { timeout: 10000 });
    await palUp(p); await press51(p, '#seeBig');
    await waitPalBubble(p, '왼쪽 위 [배경 · 모양]', 6000);
    assert.equal(await palBubble(p), hint, width + ' 안내 글');
    const place = await p.evaluate(() => { const b = document.querySelector('.palTalk').getBoundingClientRect(), h = document.getElementById('treeShape').getBoundingClientRect(); return { left: Math.round(b.left - h.left), gap: Math.round(h.bottom - b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; });
    assert.ok(place.left >= 0 && place.left <= 12, width + ' 왼쪽 자리 ' + JSON.stringify(place));
    assert.ok(place.gap >= 120 && place.gap <= 160, width + ' 아래 자리 ' + JSON.stringify(place));
    assert.ok(place.w >= 250 && place.h >= 60, width + ' 말풍선 크기 ' + JSON.stringify(place));
    assert.equal(await p.evaluate(() => localStorage.getItem('lt.wallTold')), '1', width + ' 한 번 본 기록');
    assert.deepEqual(await palOverFrame(p), [], width + ' 재생기 위에 없음');
    await p.waitForFunction(() => { const b = document.querySelector('.palTalk'); return !b || b.hidden || !b.getClientRects().length; }, null, { timeout: 6500 });
    await open51(dev, key); await palUp(p); await press51(p, '#seeBig');
    await p.waitForFunction(() => document.getElementById('treePage').classList.contains('held'), null, { timeout: 8000 }); await p.waitForTimeout(2600);
    assert.ok(!(await palBubble(p)).includes('왼쪽 위'), width + ' 새로고침 뒤에는 안내가 다시 나오지 않는다');
  }
  // 저장이 막힌 브라우저: 안내는 나오고 오류는 없다
  await p.evaluate(() => { try { localStorage.removeItem('lt.wallTold'); } catch {} }); await fresh(p);
  await open51(dev, key);
  await p.evaluate(() => { const orig = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k) === 'lt.wallTold') throw new DOMException('blocked', 'QuotaExceededError'); return orig.call(this, k, v); }; });
  await p.waitForFunction(() => document.getElementById('treeShape').dataset.shape === 'wall', null, { timeout: 10000 });
  await palUp(p); await press51(p, '#seeBig');
  await waitPalBubble(p, '왼쪽 위 [배경 · 모양]', 6000);
  assert.equal(await p.evaluate(() => localStorage.getItem('lt.wallTold')), null);
  assert.deepEqual(dev.errors, [], '저장이 막혀도 오류 0'); await dev.ctx.close();
});
