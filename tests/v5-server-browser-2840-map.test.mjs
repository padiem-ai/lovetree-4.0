// #3213 41-1 · 51 · 54 · 60 컴퓨터 화면의 큰 지도 · 보드 · 영상 벽(확정 디자인). 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, Down } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { save51, open51, clean51, press51 } from './helpers/v5-server-2840-tree.mjs';
import { settle, still } from './helpers/v5-steady-2840.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const opts = { skip: REQUIRE ? false : skip, timeout: 180000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const rows = (p) => p.evaluate(() => TreePage.tree.moments.map((m) => [m.momentKey.slice(-1), m.memo || '', m.shape || '']));
const until = (p, f, arg) => p.waitForFunction(f, arg, { timeout: 10000 });
const memo = (dev, key, k, text) => dev.p.evaluate(async ([key, k, text]) => { await account.change(key, k, { memo: text }); }, [key, k, text]);

test('#3213 51 큰 지도: [전체 보기]가 바로 열고, 연 직후에는 카드만 있으며, 순간을 누르면 큰 창에서 튼다(768·1366)', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [768, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    const key = await save51(dev, 'mind', 5); await open51(dev, key);
    await press51(p, '#seeBig'); await until(p, () => Detail.open && document.querySelectorAll('#mapAll .dc').length === 5);
    await p.waitForTimeout(700);
    assert.deepEqual(await p.evaluate(() => [TreePage.playing, !!document.querySelector('#mapAll iframe'), document.querySelector('#mapAll .mapSide').getClientRects().length, [...document.querySelectorAll('#mapAll .mapNo:not([hidden])')].map((x) => x.textContent).sort().join()]), [false, false, 0, '1,2,3,4,5'], width + ': 카드만 보이고 저절로 틀지 않는다');
    await clean51(dev, width + ' 큰 지도', '#mapAll');
    await p.locator('#mapAll .dc .pic').nth(1).click(); await until(p, () => TreePage.playing && document.documentElement.classList.contains('popOn'));
    assert.deepEqual(await p.evaluate(() => { const r = document.querySelector('#bigPop iframe').getBoundingClientRect(); return [document.querySelectorAll('iframe').length, r.width >= 200 && r.height >= 200]; }), [1, true], width + ': 재생기는 하나이고 200×200 이상');
    await p.keyboard.press('Escape'); await until(p, () => !document.documentElement.classList.contains('popOn')); await p.waitForTimeout(500);
    assert.deepEqual(await p.evaluate(() => [Detail.open, TreePage.playing]), [true, false], width + ': 창을 닫으면 카드만 남는다');
    await p.keyboard.press('Escape'); await until(p, () => !Detail.open);
    assert.deepEqual(dev.errors, [], width + ' 화면 오류 0'); await dev.ctx.close();
  }
});

test('#3213 51-4 큰 지도에서 삭제 · 메모 떼기 · 느낌 고르기: 되돌리면 그대로이고, 남의 트리에는 없다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save51(dev, 'mind', 4); await memo(dev, key, 'v51-moment-00002', '첫 줄\n둘째 줄');
  await p.evaluate((key) => account.change(key, 'v51-moment-00003', { shape: '' }), key);
  await open51(dev, key); await press51(p, '#seeBig'); await until(p, () => Detail.open);
  const was = await rows(p), card = (i) => p.locator('#mapAll .dc[data-pick="' + i + '"]');
  // 떼기 → 되돌리기
  await card(1).locator('.dn .nb').first().click(); await until(p, () => !TreePage.tree.moments[1].memo && TreePage.tree.loose.length === 1);
  await p.locator('#toast button').click(); await until(p, () => TreePage.tree.moments[1].memo === '첫 줄\n둘째 줄' && !TreePage.tree.loose.length);
  // 삭제 → 되돌리기
  await card(1).locator('.dx').click(); await until(p, () => TreePage.tree.moments.length === 3);
  assert.equal(await p.evaluate(() => Detail.open && !TreePage.playing), true, '지도는 그대로 열려 있고 틀지 않는다');
  await p.locator('#toast button').click(); await until(p, () => TreePage.tree.moments.length === 4);
  assert.deepEqual(await rows(p), was, '되돌리면 자리 · 메모 · 느낌이 그대로다');
  // 안 고른 순간은 카드에서 바로 느낌을 고른다
  await card(2).locator('.feelDots button').nth(1).click(); await until(p, () => TreePage.tree.moments[2].shape === '별');
  assert.equal(await card(2).locator('.feelDots').count(), 0);
  await p.waitForTimeout(400); await p.reload(); await until(p, () => TreePage.tree?.moments?.[2]?.shape === '별');
  // 남의 트리
  const shareId = 'share' + 'M'.repeat(20); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await other.go('/v51/tree?t=' + shareId); await until(other.p, () => !!TreePage.tree && !!document.querySelector('#treeShape .limeBox'));
  await press51(other.p, '#seeBig'); await until(other.p, () => Detail.open && document.querySelectorAll('#mapAll .dc').length === 4);
  assert.equal(await other.p.locator('#mapAll :is(.dx, .feelDots, .dn .nb:nth-of-type(2))').count(), 0, '남의 트리에는 삭제 · 느낌 · 떼기가 없다');
  assert.deepEqual([...dev.errors, ...other.errors], [], '화면 오류 0');
});

test('#3213 60 영상 벽: [배경 · 모양]은 재생기를 덮지 않고, [한눈에 보기]로 가지런히 놓이며 다시 누르면 둥글다(768·1366)', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [768, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, wall = p.locator('#treeShape');
    const key = await save51(dev, 'wall', 8); await open51(dev, key); await press51(p, '#seeBig');
    await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.wtFlat'));
    await still(p, '.node.selected .media', width + ' 영상 벽 자리', { center: true });
    await wall.locator('.wtOpen').click();
    await settle(p, () => {
      const r = document.querySelector('#treeShape .limeBox')?.shadowRoot, box = r?.querySelector('.wtBox');
      if (!box || box.hidden || !box.getClientRects().length) return null;
      const out = [];
      for (const sel of ['.wtBox', '.node.selected .media', '.canvas']) { const e = r.querySelector(sel); if (!e) return null; const q = e.getBoundingClientRect(); out.push(q.left, q.top, q.width, q.height); }
      return out;
    }, null, { label: width + ' 영상 벽 설정 판 자리' });
    const lap = await p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, a = r.querySelector('.wtBox').getBoundingClientRect(), b = r.querySelector('.node.selected .media').getBoundingClientRect(); const away = r.querySelector('.canvas').classList.contains('tuning') && getComputedStyle(r.querySelector('.slot')).display === 'none' && !TreePage.playing; return [a.width > 100, b.width >= 200 && b.height >= 200, !away && Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)]; });
    assert.deepEqual(lap, [true, true, false], width + ': 고르는 칸이 재생기를 덮지 않는다(비켜 앉을 자리가 없으면 재생기를 거두고 그림만 남긴다)');
    const dots = await p.evaluate(() => [...document.querySelector('#treeShape .limeBox').shadowRoot.querySelectorAll('.wtBgs button')].map((b) => getComputedStyle(b).backgroundImage));
    assert.deepEqual([dots.length, new Set(dots).size, dots.every((x) => /gradient/.test(x))], [8, 8, true], width + ': 바탕색 여덟이 저마다 보인다');
    await wall.locator('.wtOpen').click();
    const sway = () => p.evaluate(() => [...document.querySelector('#treeShape .limeBox').shadowRoot.querySelectorAll('.node:not(.selected)')].filter((n) => +n.style.opacity > .9 && !/rotate\(-?0(\.0+)?deg\)/.test(n.style.transform)).length);
    await wall.locator('.wtFlat').click(); assert.equal(await wall.locator('.wtFlat').getAttribute('aria-pressed'), 'true');
    for (let i = 0; i < 40 && await sway(); i += 1) await p.waitForTimeout(250);
    assert.equal(await sway(), 0, width + ': 기울지 않고 가지런하다');
    await wall.locator('.wtFlat').click(); assert.equal(await wall.locator('.wtFlat').textContent(), '한눈에 보기');
    assert.deepEqual(dev.errors, [], width + ' 화면 오류 0'); await dev.ctx.close();
  }
});

test('#3213 41-4 꾸미기: 전체 보기에서 고른 크기 · 줄기 · 배경이 트리에 남고 작은 판은 그대로이며, 남의 트리에는 단추 없이 주인이 고른 대로 보이고 휴대폰에는 없다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save51(dev, 'love', 6);
  const node = (p) => p.evaluate(() => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, n = r.querySelector('.twig, .node'); return [n.offsetWidth, r.querySelector('.canvas').style.background]; });
  const slide = (p, i, v) => p.evaluate(([i, v]) => { const e = document.querySelectorAll('#dressBox input')[i]; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, [i, v]);
  await open51(dev, key); assert.equal(await p.locator('#seeDress').isVisible(), false, '작은 화면에는 없다'); const small = await node(p);
  await press51(p, '#seeBig'); await p.locator('#seeDress').waitFor(); await p.waitForTimeout(300); const plain = await node(p);
  await p.locator('#seeDress').click(); await clean51(dev, '꾸미기', '#dressBox');
  await slide(p, 0, 72); await p.locator('#dressBox [data-bg=sky]').click(); await p.waitForTimeout(700);
  const drest = await node(p); assert.ok(drest[0] < plain[0] * .85, '사진이 작아진다 ' + plain[0] + ' → ' + drest[0]); assert.match(drest[1], /linear-gradient/, '배경이 바뀐다');
  await until(p, async (key) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key))).json()).extras?.looks?.dress?.love?.bg === 'sky', key);
  await p.locator('#dressBox input').first().press('Escape'); assert.deepEqual(await p.evaluate(() => [document.getElementById('dressBox').hidden, document.activeElement.id, document.getElementById('treePage').classList.contains('bigStage')]), [true, 'seeDress', true], 'Esc 는 꾸미기만 닫는다');
  await open51(dev, key); assert.deepEqual(await node(p), small, '작은 판은 늘 가지런한 기본이다');
  await press51(p, '#seeBig'); await p.locator('#seeDress').waitFor(); await p.waitForTimeout(500); assert.equal((await node(p))[0], drest[0], '다시 열어도 남는다');
  // 남의 트리: 단추는 없고 주인이 고른 크기와 배경으로 보인다
  const shareId = 'share' + 'D'.repeat(20); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const other = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await other.go('/v51/tree?t=' + shareId); await until(other.p, () => !!TreePage.tree && !!document.querySelector('#treeShape .limeBox'));
  await press51(other.p, '#seeBig'); await other.p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage')); await other.p.waitForTimeout(700);
  assert.deepEqual(await other.p.evaluate(() => [TreePage.tree.mine, document.getElementById('seeDress').hidden, !!document.getElementById('dressBox')]), [false, true, false], '남의 트리에는 단추가 없다');
  assert.deepEqual(await node(other.p), drest, '주인이 고른 대로 보인다');
  const phone = await device(browser, server.origin, { width: 390 }); await open51(phone, key); await press51(phone.p, '#seeBig'); await phone.p.waitForTimeout(400); assert.equal(await phone.p.locator('#seeDress').isVisible(), false, '휴대폰에는 없다');
  assert.deepEqual([...dev.errors, ...other.errors, ...phone.errors], [], '화면 오류 0');
});

test('#3213 55 달력(움직임 줄임): 달을 넘긴 바로 그때에도 칸이 제자리에 있다(768·1366)', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [768, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, key = await save51(dev, 'calendar', 6); await open51(dev, key);
    await press51(p, '#seeBig'); await until(p, () => !!document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.calendar.sized .cmNext'));
    // 다시 그린 그 자리에서 잰 칸과 그려진 뒤의 칸이 같아야 한다: 느린 기계에서는 이 사이에 누르거나 끌 수 있다
    const got = await p.evaluate(async () => { const r = document.querySelector('#treeShape .limeBox').shadowRoot, box = () => { const b = r.querySelector('.cmGrid .cd').getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width)]; }; r.querySelector('.cmNext').click(); const early = box(); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); return { early, late: box(), calm: matchMedia('(prefers-reduced-motion:reduce)').matches }; });
    assert.equal(got.calm, true); assert.deepEqual(got.early, got.late, width + ': 달을 넘긴 바로 뒤와 그려진 뒤의 칸 자리 ' + JSON.stringify(got));
    assert.deepEqual(dev.errors, [], width + ' 화면 오류 0'); await dev.ctx.close();
  }
});

test('#3213 51 큰 지도와 화면 폭: [전체 보기]로 연 지도는 좁히면 모양의 전체 보기, 넓히면 다시 지도이고, 새로 열면 작은 화면이다. 휴대폰의 [전체 보기]도 지도이고, 눕힌 휴대폰은 전과 같다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save51(dev, 'mind', 4);
  // [기록에 남은 것, 큰 지도가 보이는가, 모양의 전체 보기인가, [전체 보기] 단추가 ✕ 인가]
  const at = () => p.evaluate(() => [Object.keys(history.state || {}).filter((k) => history.state[k]).sort().join(), Detail.open && !document.getElementById('mapAll').hidden, document.getElementById('treePage').classList.contains('bigStage'), document.getElementById('seeBig').classList.contains('shutX')]);
  const size = (width, height) => p.setViewportSize({ width, height }), big = () => press51(p, '#seeBig'), heart = () => p.evaluate(() => document.querySelector('#treeShape .limeBox').shadowRoot.querySelector('.core').click());
  await open51(dev, key); await big(); await until(p, () => Detail.open);
  assert.deepEqual(await at(), ['big,inside,map', true, true, true], '넓은 화면: [전체 보기]는 큰 지도이고, 기록에는 전체 보기로도 남는다');
  assert.equal(await p.evaluate(() => [[innerWidth / 2, innerHeight / 2], [40, innerHeight - 40], [innerWidth - 40, innerHeight - 40], [innerWidth - 40, 200], [40, 200]].every(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#mapAll'))), true, '큰 지도가 그 아래의 화면을 다 덮는다');
  await size(390, 844); await until(p, () => document.getElementById('mapAll').classList.contains('phone'));
  assert.deepEqual(await at(), ['big,inside,map', true, true, true], '휴대폰 폭으로 좁혀도 큰 지도다');
  await size(844, 390); await until(p, () => !Detail.open);
  assert.deepEqual(await at(), ['big,inside,map', false, true, true], '눕힌 휴대폰은 지도를 거두고 전처럼 모양의 전체 보기다');
  await size(1366, 900); await until(p, () => Detail.open);
  assert.deepEqual(await at(), ['big,inside,map', true, true, true], '다시 넓히면 큰 지도다');
  await p.keyboard.press('Escape'); await until(p, () => !Detail.open && !history.state?.big);
  assert.deepEqual((await at()).slice(1), [false, false, false], '닫으면 작은 화면으로 돌아온다');
  await big(); await until(p, () => Detail.open); await open51(dev, key);
  assert.deepEqual(await at(), ['inside', false, false, false], '넓은 화면에서 새로 열면 작은 화면이다');
  await big(); await until(p, () => Detail.open); await size(390, 844); await open51(dev, key);
  assert.deepEqual(await at(), ['inside', false, false, false], '좁혀서 새로 열면 전처럼 작은 화면이다');
  await press51(p, '#seeMenu'); await p.locator('#momentMenu').waitFor(); await p.keyboard.press('Escape');
  await heart(); await until(p, () => Detail.open);
  assert.equal(await p.evaluate(() => document.getElementById('mapAll').classList.contains('phone')), true, '휴대폰은 모양이 이미 화면 가득이라, 가운데 하트로 큰 지도를 연다');
  await p.keyboard.press('Escape'); await until(p, () => !Detail.open && !history.state?.map);
  await size(844, 390); await until(p, () => document.getElementById('treePage').classList.contains('pkLie')); await p.locator('#pkWide').click(); await until(p, () => document.getElementById('treePage').classList.contains('pkWideL'));
  assert.equal(await p.evaluate(() => { const r = document.getElementById('treeShape').getBoundingClientRect(); return r.width > innerWidth * .9 && !Detail.open; }), true, '눕힌 휴대폰의 [전체 보기]는 지도가 아니라 모양을 넓게 편다');
  await p.locator('#pkWide').click(); await until(p, () => !document.getElementById('treePage').classList.contains('pkWideL'));
  // 하트로 연 지도는 기록에 지도로만 남는다. 좁혀도 전처럼 휴대폰의 지도다.
  await size(1366, 900); await open51(dev, key); await heart(); await until(p, () => Detail.open);
  assert.deepEqual(await at(), ['inside,map', true, false, false], '넓은 화면: 하트로 연 지도');
  await size(390, 844); await until(p, () => document.getElementById('mapAll').classList.contains('phone'));
  assert.deepEqual(await at(), ['inside,map', true, false, false], '하트로 연 지도는 좁혀도 전처럼 남는다');
  await p.locator('#mapAll .mapShut').click(); await until(p, () => !Detail.open && !history.state?.map);
  assert.deepEqual(dev.errors, [], '화면 오류 0'); await dev.ctx.close();
});

test('#3281 꾸미기: 벚꽃을 거쳐 돌아온 나무는 새 칸에서만 배경을 다시 입는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save51(dev, 'love', 6);
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await open51(dev, key);
  await press51(p, '#seeBig');
  await p.locator('#seeDress').click();
  await p.locator('#dressBox [data-bg=sky]').click();
  await p.locator('#dressBox .dbShut').click();
  const canvas = p.locator('#treeShape .love .canvas');
  await until(p, () => document.getElementById('treeShape').lime.el.querySelector('.canvas').style.background.includes('linear-gradient'));
  const before = await canvas.evaluate(el => el.style.background);
  const old = await p.evaluateHandle(() => document.getElementById('treeShape').lime.el);
  for (const id of ['blossom', 'love']) {
    await press51(p, '#seeShape');
    const name = await p.evaluate(id => SHAPES[id].name, id);
    await p.locator('#shapeMenu').getByRole('button', { name, exact: true }).click();
    await until(p, id => TreePage.tree.skin === id, id);
  }
  await canvas.waitFor();
  assert.equal(await old.evaluate(el => el.isConnected), false);
  assert.equal(await canvas.evaluate(el => el.style.background), before);
  // 갈래 단추는 트리 전체를 그리지 않고 칸 속 그림만 다시 만든다.
  const result = await p.evaluate(async old => {
    const el = document.getElementById('treeShape').lime.el;
    const first = el.querySelector('.canvas');
    el.querySelector('[data-type="1"]').click();
    await Promise.resolve();
    const next = el.querySelector('.canvas'), fresh = next.style.background;
    next.style.removeProperty('background');
    old.append(document.createElement('span'));
    await Promise.resolve();
    return [reduced(), first !== next, fresh, next.style.background];
  }, old);
  assert.deepEqual(result, [false, true, before, ''], '새 칸은 배경을 복원하고 옛 칸의 변화는 무시한다');
  assert.deepEqual(dev.errors, []);
});
