// #3063 러브트리 5.1 느낌과 보는 순서: 보는 순서 · 날짜와 느낌 표시 · 고르지 않은 모양 · 앞뒤는 넘기기만 · 남의 트리에서 해 보기.
// 서버 규칙은 실제 코드와 메모리 저장소가 답하고, 유튜브는 대역이다. 번호마다 360·390·768·1366 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, serverTrees, auditHitOwners, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { pickMore, tapPlay, press51 } from './helpers/v5-server-2840-tree.mjs';
import { settle } from './helpers/v5-steady-2840.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3063 보는 순서 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3063 보는 순서 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 240000 };
const WIDTHS = [360, 390, 768, 1366], SHARE = 'orderShare_0123456789abcdef', STAMP = '2026-12-01T00:00:00.000Z', SHOTS = process.env.LT_ORDER_SHOTS;
const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, people: [], ...more });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const vid = (i) => 'order' + String(i).padStart(6, '0'), id = (i) => 'order-moment-' + String(i).padStart(4, '0');
// 담은 차례 0 1 2 3 4 · 날짜순 3 1 0 2 (날짜 없음 4) · 느낌끼리 1 4 0 2 (느낌 없음 3)
const DAYS = [3, 2, 4, 1, 0], FEELS = ['별', '하트', '귀여움', '', '하트'], BY_DAY = [3, 1, 0, 2, 4], BY_FEEL = [1, 4, 0, 2, 3];
const at = (i) => (DAYS[i] ? new Date(2026, 5, 10 + DAYS[i], 12).getTime() : 0);
const five = Array.from({ length: 5 }, (_, i) => ({ momentKey: id(i), id: vid(i), start: 0, hit: 1, end: 30, note: '말 ' + i, memo: '', whole: false, out: false, shape: FEELS[i], vertical: false, videoTitle: '영상 ' + i, ...(at(i) ? { at: at(i) } : {}) }));
const many = (n) => Array.from({ length: n }, (_, i) => ({ ...five[0], momentKey: id(i), id: vid(i), note: '말 ' + i, shape: '' }));
const shared = { shares: { [SHARE]: { tree: { title: '남의 트리', createdAt: STAMP, moments: five.map((m, i) => ({ id: m.momentKey, url: 'https://www.youtube.com/watch?v=' + m.id, title: '순간 ' + i, note: m.note, startSeconds: 0, endSeconds: 30, createdAt: STAMP })) }, share: { owner: { handle: 'tester_b' } } } } };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const save = (dev, moments, more = {}) => dev.p.evaluate(async ({ moments, more }) => (await account.save({ name: '순서 트리', moments, ...more })).key, { moments, more });
const open = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await until(dev.p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').firstElementChild);
};
const wear = async (p, shape) => {
  await p.evaluate((name) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[name].name || name === 'path' && b.textContent === '감정길').click(); }, shape);
  await until(p, (name) => document.getElementById('treeShape').dataset.shape === name, shape);
};
// 넓은 화면(761px 이상)은 이름이 '놓은 순서'이고, 느낌끼리를 고르면 느낌의 차례를 고르는 창이 이어서 나온다
const wide = (p) => p.evaluate(() => innerWidth > 760), putWord = async () => '놓은 순서대로';
const choose = async (p, word) => { await press51(p, '#orderGo'); await p.locator('.odMenu button', { hasText: word }).click(); if (/느낌끼리/.test(word) && await wide(p)) { await p.locator('.feelOrd').waitFor(); await p.keyboard.press('Escape'); } };
const walk = async (p, n) => { const out = [await p.evaluate(() => TreePage.at)]; for (let i = 1; i < n; i += 1) { await press51(p, '#seeNext'); out.push(await p.evaluate(() => TreePage.at)); } return out; };
const saved = async (server) => (await serverTrees(server)).at(-1).moments.map((m) => m.id);
// 붙은 표시: [순간 순번, 글]. 순번은 카드의 data-pick · data-bud · data-key · data-i 로 읽는다.
const tags = (p) => p.evaluate(() => {
  const host = document.getElementById('treeShape'), roots = [host, host.lime?.box.isConnected ? host.lime.el : null].filter(Boolean);
  return roots.flatMap((r) => [...r.querySelectorAll('.odMark')]).map((b) => {
    const q = (s) => b.closest(s), n = q('[data-pick]')?.dataset.pick ?? q('[data-bud]')?.dataset.bud ?? (q('[data-key]') ? TreePage.tree.moments.findIndex((m) => m.momentKey === q('[data-key]').dataset.key) : q('[data-i]')?.dataset.i ?? q('.pbPic')?.dataset.go);
    return [n === undefined ? null : +n, b.title];
  });
});

test('#3063 보는 순서: 날짜순 · 느낌끼리로 넘겨도 저장된 차례는 그대로고, 순서 바꾸기로만 바뀐다(360·390·768·1366)', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev, five, { skin: 'index' }), base = five.map((m) => m.momentKey);
  for (const width of WIDTHS) {
    await p.setViewportSize({ width, height: width < 768 ? 844 : 800 }); await open(dev, key);
    if (await p.evaluate(() => Order51.way(TreePage.tree) !== 'put')) await choose(p, await putWord(p));
    await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
    assert.deepEqual(await walk(p, 5), [0, 1, 2, 3, 4], width + ' 담은 차례');
    {
      // 끝에서 멈춘다(휴대폰도 디자인 11판부터 같다). ⋯ 의 [반복]을 켜면 처음으로 돈다
      assert.equal(await p.locator('#seeNext').isDisabled(), true, width + ' 끝에서는 › 가 눌리지 않는다');
      await pickMore(p, '반복'); await press51(p, '#seeNext'); assert.equal(await p.evaluate(() => TreePage.at), 0, '반복을 켜면 처음으로'); await pickMore(p, '반복');
      assert.equal(await p.locator('#seePrev').isDisabled(), true, width + ' 첫 순간에서는 ‹ 가 눌리지 않는다');
      await choose(p, '담은 날짜순'); assert.match(await p.locator('#orderGo').innerText(), /^날짜순\s*▾?$/); await p.evaluate((k) => TreePage.show(k), id(BY_DAY[0]));
    }
    assert.deepEqual(await walk(p, 5), BY_DAY, width + ' 날짜순, 날짜 없는 순간은 맨 뒤');
    await choose(p, '느낌끼리'); await p.evaluate((k) => TreePage.show(k), id(1)); assert.deepEqual(await walk(p, 5), BY_FEEL, width + ' 느낌끼리, 고르지 않은 순간은 맨 뒤');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/order-' + width + '.png' });
    if (width <= 760) await press51(p, '#orderGo');
    const hits = await p.evaluate(auditHitOwners, { within: width > 760 ? '#seeFoot' : '.odMenu' }); if (width <= 760) await p.keyboard.press('Escape'); assert.deepEqual([hits.count > 0, hits.small, hits.misses], [true, [], []], width + ' 누름 칸');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && (() => { const n = document.getElementById('seeLine'); return innerWidth > 760 ? document.getElementById('seeWords').getBoundingClientRect().width > 200 && n.scrollWidth <= n.clientWidth + 1 : document.getElementById('treeName').getBoundingClientRect().width > 60; })()), width + ' 넘침과 이름 칸');
  }
  assert.deepEqual(await saved(server), base, '보는 순서만으로는 저장된 차례가 바뀌지 않는다');
  // 고른 보는 순서는 다시 열어도 남는다
  await until(p, () => !document.querySelector('.odMenu')); await p.waitForTimeout(700); await open(dev, key); assert.equal(await p.evaluate(() => Order51.way(TreePage.tree)), 'feel');
  // 자판: 열면 지금 것에 초점, 화살표로 옮기고, Escape 로 닫으면 단추로 돌아온다
  await p.locator('#orderGo').focus(); await p.keyboard.press('Enter'); assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-pressed')), 'true');
  await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => document.activeElement.textContent), '놓은 순서대로'); await p.keyboard.press('Escape');
  assert.deepEqual(await p.evaluate(() => [!document.querySelector('.odMenu'), document.activeElement.id, !!TreePage.tree]), [true, 'orderGo', true]);
  // 순서 바꾸기(띠에서 끌기)는 저장된 차례를 바꾼다
  await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 마지막에 본 순간에서 열려 띠가 옆으로 밀려 있다. 첫 칸부터 보이게 한다
  await p.locator('#seeOrder').click(); await p.locator('#film .shot').first().waitFor();
  const a = await p.locator('#film .shot').nth(0).boundingBox(), b = await p.locator('#film .shot').nth(2).boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2 - 8, b.y + b.height / 2, { steps: 12 }); await p.waitForTimeout(120); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.up();
  await until(p, (first) => TreePage.tree.moments[0].momentKey !== first, base[0]);
  const now = await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)); await until(p, () => !!document.querySelector('.toast, #toast'));
  for (let i = 0; i < 40 && (await saved(server)).join() !== now.join(); i += 1) await p.waitForTimeout(100);
  assert.deepEqual(await saved(server), now, '순서 바꾸기는 저장된다'); assert.notDeepEqual(now, base);
  assert.deepEqual(dev.errors, []);
});

test('#3063 날짜와 느낌 표시: 모든 모양의 제 순간에만 붙고, 고르지 않은 느낌과 없는 날짜는 비어 있으며, 남의 트리에는 서버가 준 것만 나온다', opts, async (t) => {
  const { server, browser } = await start(t, shared);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev, five, { skin: 'love' });
  const days = await p.evaluate((list) => list.map((ms) => { const d = new Date(ms); return ms ? (d.getFullYear() === new Date().getFullYear() ? '' : String(d.getFullYear()).slice(2) + '.') + (d.getMonth() + 1) + '.' + String(d.getDate()).padStart(2, '0') : ''; }), five.map((_, i) => at(i)));
  const today = await p.evaluate(() => { const d = new Date(); return (d.getMonth() + 1) + '.' + String(d.getDate()).padStart(2, '0'); });      // 넓은 화면의 내 트리: 적은 날이 없으면 담은 때
  const names = await p.evaluate((list) => list.map((shape) => { const k = Feel51.mood({ shape }); return k < 5 ? Feel51.feelName(k) : ''; }), FEELS);
  for (const width of WIDTHS) {
    await p.setViewportSize({ width, height: width < 768 ? 844 : 800 }); await open(dev, key);
    // 지금 순간의 줄: 느낌이 없으면 '느낌 고르기', 날짜가 없으면 아무 날짜도 적지 않는다
    await p.evaluate((k) => TreePage.show(k), id(3)); assert.equal(await p.locator('#feelNow').innerText(), '느낌 고르기');
    await p.evaluate((k) => TreePage.show(k), id(4)); assert.equal(await p.locator('.odDay').isVisible(), false); assert.equal(await p.locator('#feelNow').innerText(), '설렘');
    for (const [word, want] of [['담은 날짜순', days], ['느낌끼리', names]]) {
      await choose(p, word);
      // 조각상은 다른 창이 다시 그리는 중이라 여기서는 틀린 표시가 없는지만 본다
      for (const shape of await p.evaluate(() => Object.keys(SHAPES))) {
        await wear(p, shape); await p.evaluate((k) => TreePage.show(k), id(0));
        if (shape === 'book') await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.jacket')?.click());
        if (shape !== 'statue' && !(shape === 'path' && width > 760)) await until(p, () => { const h = document.getElementById('treeShape'); return !!(h.querySelector('.odMark') || h.lime?.box.isConnected && h.lime.el.querySelector('.odMark')); }).catch(() => assert.fail([width, word, shape, '표시가 하나도 없다'].join(' ')));
        await p.waitForTimeout(60);
        for (const [i, text] of await tags(p)) if (i !== null) assert.equal(text, want[i] || (want === days && width > 760 ? today : ''), [width, word, shape, i].join(' '));
        if (SHOTS && word === '느낌끼리') await p.screenshot({ path: SHOTS + '/mark-' + width + '-' + shape + '.png' });
      }
    }
    await choose(p, await putWord(p)); await until(p, () => { const h = document.getElementById('treeShape'); return !h.querySelector('.odMark') && !h.lime?.el.querySelector('.odMark'); });
  }
  // 느낌은 고른 것만 저장되고, 다시 누르면 빈 값으로 돌아간다
  await p.evaluate((k) => TreePage.show(k), id(3)); await p.locator('#feelNow').click(); await p.locator('.odMenu button', { hasText: '멋짐' }).click(); assert.equal(await p.evaluate(() => TreePage.now.shape), '멋짐');
  await p.locator('#feelNow').click(); await p.locator('.odMenu button', { hasText: '멋짐' }).click(); assert.equal(await p.evaluate(() => TreePage.now.shape), '');
  // 남의 트리: 서버가 준 날짜와 느낌만. 주인만 보는 담은 때(만든 시각)는 날짜로 쓰지 않는다
  let extras = { skin: 'love', moments: { [id(0)]: { shape: '별', at: at(0) }, [id(1)]: { shape: '' } } };
  await p.route('**/api/v5/tree-extras?shareId=*', (r) => r.fulfill({ json: { extras } }));
  await open(dev, SHARE); assert.equal(await p.locator('#feelNow').isDisabled(), true); assert.equal(await p.locator('#feelNow').innerText(), '웃음'); assert.equal(await p.locator('#dayStamp').isVisible(), false, '도장은 내 트리에만');
  await p.evaluate((k) => TreePage.show(k), id(1)); assert.deepEqual([await p.locator('#feelNow').isVisible(), await p.locator('.odDay').isVisible()], [false, false], '주지 않은 값은 나오지 않는다');
  await choose(p, '담은 날짜순'); await until(p, () => !!document.getElementById('treeShape').lime.el.querySelector('.odMark')); assert.deepEqual(await tags(p), [[0, days[0]]]);
  extras = { skin: 'love', moments: {} }; await open(dev, SHARE); assert.equal(await p.locator('#orderRow').isVisible(), false, '날짜도 느낌도 주지 않으면 줄이 없다');
  assert.deepEqual(dev.errors, []);
});

test('#3063 고르지 않은 모양: 15개까지 벚꽃, 16개부터 나무, 고른 모양과 전에 저장된 모양은 그대로(360·390·768·1366)', opts, async (t) => {
  const { server, browser } = await start(t, shared);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, shape = () => p.evaluate(() => document.getElementById('treeShape').dataset.shape);
  await dev.go('/v51/');
  const few = await save(dev, many(15)), lots = await save(dev, many(16)), picked = await save(dev, many(3), { skin: 'mind' });
  for (const width of WIDTHS) {
    await p.setViewportSize({ width, height: width < 768 ? 844 : 800 });
    await open(dev, few); assert.equal(await shape(), 'blossom', width + ' 15개');
    // 10개부터 줄 세우기: 어느 두 칸도 겹치지 않고 번호가 차례대로다
    await settle(p, () => {
      const host = document.getElementById('treeShape'), roots = [host, host.lime?.box?.isConnected ? host.lime.el : null].filter(Boolean);
      const buds = roots.flatMap((r) => [...r.querySelectorAll('.sc-bud')]); if (!buds.length) return null;
      const out = []; for (const b of buds) { const q = b.getBoundingClientRect(); out.push(q.left, q.top, q.width, q.height); } return out;
    }, null, { label: width + ' 벚꽃 가지 자리' });
    const bad = await p.evaluate(() => { const b = [...document.querySelectorAll('#treeShape .sc-bud')], r = b.map((x) => x.getBoundingClientRect()), out = []; r.forEach((x, i) => r.forEach((y, j) => { if (i < j && Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1) out.push(i + 'x' + j); })); return [b.length, b.map((x) => x.dataset.n).join(), out]; });
    assert.deepEqual(bad, [15, Array.from({ length: 15 }, (_, i) => i + 1).join(), []], width + ' 줄 세우기');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/auto-' + width + '.png' });
    await open(dev, lots); assert.equal(await shape(), 'love', width + ' 16개');
    await open(dev, picked); assert.equal(await shape(), 'mind', width + ' 고른 모양');
  }
  // 고르면 그때부터 그 모양이고, 새로 고쳐도 남는다
  await open(dev, few); await wear(p, 'mind'); await p.waitForTimeout(500); await open(dev, few); assert.equal(await shape(), 'mind');
  // 남의 트리: 서버가 모양이 없다고 답하면 자동, 답을 받지 못하면 짐작하지 않는다
  let answer = { json: { extras: null } }; await p.route('**/api/v5/tree-extras?shareId=*', (r) => r.fulfill(answer));
  await open(dev, SHARE); assert.equal(await shape(), 'blossom');
  answer = { json: { extras: { skin: 'lp', moments: {} } } }; await open(dev, SHARE); assert.equal(await shape(), 'lp');
  answer = { status: 503, json: { error: { code: 'x' } } }; await open(dev, SHARE); assert.equal(await shape(), 'mind');
  assert.deepEqual(dev.errors, []);
});

test('#3063 앞·뒤 단추: 모든 모양에서 넘기면 이어서 나오고, 이어 보기는 끝나면 이어진다(360·390·768·1366)', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, playing = (on) => until(p, (on) => TreePage.playing === on, on);
  await dev.go('/v51/'); const key = await save(dev, five, { skin: 'love' });
  for (const width of WIDTHS) {
    await p.setViewportSize({ width, height: width < 768 ? 844 : 800 }); await open(dev, key);
    for (const shape of await p.evaluate(() => Object.keys(SHAPES))) {
      await wear(p, shape); await p.evaluate((k) => TreePage.show(k), id(0)); await tapPlay(p); await playing(true); const was = await p.evaluate(() => TreePage.at);
      await press51(p, '#seeNext'); assert.equal(await p.evaluate(() => TreePage.at), (was + 1) % 5, width + ' ' + shape);
      // 디자인 11판: 보던 중에도, 멈추거나 끈 뒤에도 넘기면 새 순간이 이어서 나온다. 휴대폰의 서재만 책을 꺼내 펼친 뒤에 튼다
      await playing(true); await press51(p, '#seePrev'); await until(p, (was) => TreePage.at === was && TreePage.playing, was);
      if (width <= 760) await p.locator('#pkBar [data-k=shut]').click(); else await p.evaluate(() => TreePage.rest()); await playing(false);
      const goes = width > 760 || shape !== 'shelf'; await press51(p, '#seeNext'); if (goes) await playing(true); else await p.waitForTimeout(400);
      assert.deepEqual(await p.evaluate(() => [TreePage.at, TreePage.playing]), [(was + 1) % 5, goes], width + ' ' + shape + ' 멈췄다가 넘기기');
      await press51(p, '#seePrev'); await until(p, ([was, goes]) => TreePage.at === was && TreePage.playing === goes, [was, goes]);
      if (goes) { if (width <= 760) await p.locator('#pkBar [data-k=shut]').click(); else await p.evaluate(() => TreePage.rest()); await playing(false); await p.waitForTimeout(80); }      // 휴대폰의 ✕ 는 뒤로 가기로 화면을 다시 연다
    }
    // 회전 카드 안의 넘기기 단추
    await wear(p, 'index'); await p.evaluate((k) => TreePage.show(k), id(0)); const from = await p.evaluate(() => TreePage.at);
    await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.turns [data-go="1"]').click()); assert.deepEqual(await p.evaluate(() => [TreePage.at, TreePage.playing]), [from + 1, false]);
    // 전체 보기의 가운데 창: 넘기면 그 창에서 이어서 나온다
    await wear(p, 'love');
    if (width <= 760) {      // 휴대폰은 창을 띄우지 않고 그 자리로 다가가 튼다
      await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('[data-pick="1"]').click()); await playing(true); await press51(p, '#seeNext'); await until(p, () => TreePage.at === 2 && TreePage.playing); assert.equal(await p.locator('.bpSlot').count(), 0); await p.locator('#pkBar [data-k=shut]').click(); await playing(false); continue;
    }
    if (await p.locator('#pointSay').isVisible().catch(() => false)) await p.locator('#pointSay').getByRole('button', { name: '나중에' }).click();
    await press51(p, '#seeBig'); await until(p, () => document.getElementById('treePage').classList.contains('bigStage'));
    await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('[data-pick="1"]').click()); await playing(true);
    await p.locator('.bpNext').click(); await until(p, () => TreePage.at === 2 && TreePage.playing); assert.equal(await p.locator('.bpStill').count(), 0);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/pop-' + width + '.png' });
    await p.locator('.bpX').click(); await press51(p, '#seeBig'); await until(p, () => !document.getElementById('treePage').classList.contains('bigStage'));
  }
  // 이어 보기: 끝나면 고른 보는 순서로 다음 순간을 튼다. 끄면 멈춘다
  await choose(p, '담은 날짜순'); await p.evaluate((k) => TreePage.play(k), id(3)); await playing(true);
  await p.evaluate(() => TreePage.seek(29.8)); await until(p, () => TreePage.at === 1); await playing(true);
  assert.deepEqual(dev.errors, []);
});

// 조각상 · 회전 카드는 카드가 정면에 선 뒤에 튼다. 서기 전에 닫거나 넘긴 것은 틀지 않는다(느린 휴대폰에서 영상이 저절로 틀렸다)
test('#3376 휴대폰: 카드가 정면에 서기 전에 닫으면, 늦게 선 카드가 영상을 틀지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev, five, { skin: 'love' });
  await p.setViewportSize({ width: 390, height: 844 }); await open(dev, key); await wear(p, 'statue'); await p.evaluate((k) => TreePage.show(k), id(0));
  await tapPlay(p); await until(p, () => TreePage.playing);
  // 정면에 섰다는 소식을 붙잡아 두었다가 닫은 뒤에 보낸다
  await p.evaluate(() => { const c = document.getElementById('treeShape').lime.el.cast; window.held = []; c.when = (f) => window.held.push(f); });
  await press51(p, '#seeNext'); await until(p, () => window.held.length > 0 && !TreePage.playing);
  await p.locator('#pkBar [data-k=shut]').click(); await p.evaluate(() => window.held.splice(0).forEach((f) => f())); await p.waitForTimeout(900);
  assert.deepEqual(await p.evaluate(() => [TreePage.playing, document.getElementById('pkCine')?.hidden !== false, TreePage.at]), [false, true, 1]);
  assert.deepEqual(dev.errors, []);
});

test('#3063 남의 트리: 순서 바꾸기와 꾸미기를 해 볼 수 있고, 나만 보이고 저장되지 않는다고 적으며, 저장 요청이 하나도 나가지 않는다(360·390·768·1366)', opts, async (t) => {
  const { server, browser } = await start(t, shared);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, wrote = [], base = five.map((m) => m.momentKey), keys = () => p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey));
  await p.route('**/api/v5/tree-extras?shareId=*', (r) => r.fulfill({ json: { extras: { skin: 'love', looks: { dayNotes: { '2026-06-13': [{ t: '주인만 보는 메모지', c: 0 }] } }, moments: Object.fromEntries(five.map((m, i) => [m.momentKey, { shape: FEELS[i], ...(at(i) ? { at: at(i) } : {}) }])) } } }));
  p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && !/youtube|ytimg/.test(r.url())) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
  // 카드를 다른 카드 위로 끌어 놓는다
  const drag = async (sel, a, b) => {
    const [x, y] = await p.evaluate(([sel, a, b]) => { const h = document.getElementById('treeShape'), r = h.lime?.box.isConnected ? h.lime.el : h, all = [...r.querySelectorAll(sel)]; all[a].scrollIntoView({ block: 'center' }); const mid = (e) => { const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }; return [mid(all[a]), mid(all[b])]; }, [sel, a, b]);
    await p.mouse.move(...x); await p.mouse.down(); await p.mouse.move((x[0] + y[0]) / 2, (x[1] + y[1]) / 2, { steps: 6 }); await p.mouse.move(...y, { steps: 6 }); await p.waitForTimeout(100); await p.mouse.move(y[0] + 1, y[1] + 1); await p.mouse.up();
  };
  for (const width of WIDTHS) {
    await p.setViewportSize({ width, height: width < 768 ? 844 : 800 }); await open(dev, SHARE); wrote.length = 0;
    assert.deepEqual(await keys(), base, width + ' 다시 열면 원래 차례'); assert.equal(await p.locator('.odNote').isVisible(), false);
    for (const [shape, sel] of [['love', '.node[data-pick]'], ['mind', '.leafy .node'], ['list', 'li:has([data-pick])'], ['cells', '[data-pick]'], ['blossom', '.sc-bud'], ['path', '.roadOne']]) {
      await wear(p, shape); await p.waitForTimeout(shape === 'blossom' ? 750 : 250); const was = (await keys()).join(); await drag(sel, 0, 1);
      await until(p, (was) => TreePage.tree.moments.map((m) => m.momentKey).join() !== was, was).catch(() => assert.fail(width + ' ' + shape + ' 순서를 바꿔 볼 수 없다'));
      assert.match(await p.locator('.odNote').innerText(), /나만 보이고 저장되지 않아요/, shape);
    }
    // 끌 데가 없는 모양은 [순서] 띠로
    await wear(p, 'index');
    if (width <= 760) { await p.locator('#pkMore').click(); await p.locator('#momentMenu').getByRole('button', { name: '순서 바꾸기', exact: true }).click(); await p.locator('#pkSorter[open]').waitFor(); assert.equal(await p.locator('#pkSorter .psOne').count(), 5); await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('pkSorter')); } else assert.equal(await p.locator('#seeOrder').isVisible(), true);
    // 꾸미기: 나무의 빛깔
    await wear(p, 'love'); await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('[data-type="2"]').click()); assert.equal(await p.evaluate(() => TreePage.tree.looks.variety), 2);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/tried-' + width + '.png' });
    // 보는 순서를 바꿔도, 전체 보기에 다녀와도 저장하지 않고 바꿔 본 것이 남는다
    await choose(p, '담은 날짜순'); const mine = await keys(); if (width > 760) { await press51(p, '#seeBig'); await until(p, () => document.getElementById('treePage').classList.contains('bigStage')); await press51(p, '#seeBig'); await until(p, () => !document.getElementById('treePage').classList.contains('bigStage')); } await p.waitForTimeout(500);
    assert.deepEqual(await keys(), mine); assert.deepEqual(await p.evaluate(() => [TreePage.tree.looks.variety, TreePage.tried]), [2, true]);
    // 달력: 뜯기는 해 보지만 날 정하기와 속마음 쓰기는 주인만
    await wear(p, 'calendar'); assert.equal(await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelectorAll('.setLove,.loveIn,.slip.blank').length), 0);
    assert.equal(await p.evaluate(() => (document.body.innerText + document.getElementById('treeShape').lime.el.innerHTML).includes('주인만 보는 메모지')), false, '날짜 메모지는 주인에게만');
    await wear(p, 'board'); await p.waitForTimeout(500);
    assert.deepEqual(wrote, [], width + ' 저장 요청이 없다');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3281 순서 메뉴를 연 뒤 모양 파일이 다 와도 메뉴와 초점이 그대로다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); const key = await save(dev, five, { skin: 'index' });
  await dev.ctx.route(/look12\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 900)); return r.fallback(); });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.getElementById('treeShape').firstElementChild);
  await p.locator('#orderGo').focus(); await p.keyboard.press('Enter');
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-pressed')), 'true');
  await p.waitForTimeout(1500);
  assert.deepEqual(await p.evaluate(() => [!!document.querySelector('.odMenu'), document.activeElement.getAttribute('aria-pressed')]), [true, 'true'], '모양 파일이 늦게 와도 열린 메뉴를 닫지 않는다');
  await p.keyboard.press('Escape'); assert.deepEqual(dev.errors, []);
});
