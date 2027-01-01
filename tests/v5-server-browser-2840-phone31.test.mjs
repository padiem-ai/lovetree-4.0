// #3376 휴대폰의 트리 화면에서 LP · 기억조각상 · 영상 벽을 디자인 11판의 구조와 값으로 본다. 재생기 위에는 아무것도 얹히지 않고, 컴퓨터 화면은 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start, phone, pocketOpen, pocketSave, settled, one, near, bar, films, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

const SIZES = [[390, 844], [360, 740]];
const inside = (p, fn, arg) => p.evaluate(([fn, arg]) => (0, eval)('(' + fn + ')')(document.getElementById('treeShape').lime.el, arg), [String(fn), arg]);
const ready = (p, q) => until(p, (q) => !!document.getElementById('treeShape').lime?.el.querySelector(q), q);
const state = (p) => p.evaluate(() => [TreePage.at, !!TreePage.playing]);
// 재생기의 그림을 치우고 그 칸을 찍는다: 영상이 아직 안 나온 동안 뒤의 것이 비쳐 나오면 한 가지 색이 아니다
const behind = async (p) => {
  const r = await p.evaluate(() => { const s = document.createElement('style'); s.id = 'hideFilm'; s.textContent = '#pkCard .pcSlot,#pkCard .pcSlot *,#pkCard .pcShot{visibility:hidden!important}'; document.head.append(s); const r = document.getElementById('pkCard').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 20, width: r.width - 40, height: r.height - 40 }; });
  const png = (await p.screenshot({ clip: r })).toString('base64');
  return p.evaluate(async (png) => { document.getElementById('hideFilm').remove(); const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let k = 0; k < d.length; k += 4 * 7) seen.add([d[k], d[k + 1], d[k + 2]].join()); return [...seen].slice(0, 5); }, png);
};

test('#3376 휴대폰의 LP: 턴테이블 아래에 제목과 몇 번째, 그 아래에 커버가 선다. 판을 밀면 넘기기만 하고 커버를 누르면 나오며, 도는 판은 재생기 뒤에만 있다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [i, size] of SIZES.entries()) {
    const dev = await phone(browser, server, size, i ? 'subject-b' : undefined), { p } = dev, [W] = size; await dev.go('/v51/');
    const key = await pocketSave(p, POCKET_MOMENTS(31, { k: 'lp' + i }), 'lp'); await pocketOpen(dev, key); await ready(p, '.lpNow');
    const look = () => inside(p, (h) => { const q = (s) => h.querySelector(s), r = (e) => { const x = e.getBoundingClientRect(); return { l: x.left, t: x.top, w: x.width, h: x.height, b: x.bottom }; }, sel = q('.cover .node[aria-pressed=true]'); return { name: q('.lpNow b').textContent, no: q('.lpNow small').textContent, size: [getComputedStyle(q('.lpNow b')).fontSize, getComputedStyle(q('.lpNow small')).fontSize], deck: r(q('.deck')), now: r(q('.lpNow')), sel: r(sel), covers: h.querySelectorAll('.cover').length, box: r(q('.canvas')), slip: sel.querySelector('.slip')?.checkVisibility() ?? null, no2: !!h.querySelector('.cover .node[aria-pressed=false] u')?.checkVisibility(), keys: h.querySelectorAll('.lpKeys').length }; });
    await until(p, () => globalThis.Pal?.layer?.isConnected);
    let v = await look();
    assert.deepEqual([v.name, v.no, v.size, v.covers, v.slip, v.no2, v.keys], ['순간 1', '1 / 31', ['19px', '14px'], 30, true, true, 0], String(W)); assert.deepEqual(await state(p), [0, false], '열기만 하면 나오지 않는다'); assert.deepEqual(await films(p), []);
    assert.ok(v.deck.w >= Math.min(W * .9, Math.min(v.box.h * .5, W * .66) * 1.4) && v.deck.b <= v.now.t && v.now.b <= v.sel.t && Math.abs(v.sel.l + v.sel.w / 2 - W / 2) < 1.5 && Math.abs(v.sel.w - Math.min(.78 * Math.min(.34 * v.box.h, .54 * W), .43 * W)) < 6, '턴테이블 → 제목 → 큰 커버 ' + JSON.stringify(v)); assert.ok(v.sel.b <= v.box.b, '커버가 칸 안에 있다');
    // 바늘과 소리 단추의 누름 칸은 44px 다
    assert.deepEqual(await inside(p, (h) => [...h.querySelectorAll('.lpHit')].map((e) => [getComputedStyle(e).strokeWidth, getComputedStyle(e).pointerEvents, e.parentNode.getAttribute('role')])), [['44px', 'stroke', 'switch'], ['44px', 'stroke', 'slider']]);
    // 판을 옆으로 밀면 다음 순간. 틀지 않는다
    const cy = v.deck.t + v.deck.h * .5, cx = v.deck.l + v.deck.w * .5;
    await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx - 90, cy, { steps: 5 }); await p.mouse.up(); await until(p, () => TreePage.at === 1); await p.waitForTimeout(150); assert.deepEqual(await state(p), [1, false], '밀면 넘기기만'); await until(p, () => document.getElementById('treeShape').lime.el.querySelector('.lpNow small').textContent === '2 / 31');
    // 커버 줄을 밀어도 넘어간다
    v = await look(); const y = v.sel.t + 30; await p.waitForTimeout(700); await p.mouse.move(W / 2, y); await p.mouse.down(); await p.mouse.move(W / 2 - v.sel.w * .62, y, { steps: 6 }); await p.mouse.up(); await until(p, () => TreePage.at === 2); assert.deepEqual(await state(p), [2, false]);
    // 서른을 넘으면 다음 그루의 커버로 간다
    await p.evaluate(() => TreePage.show(TreePage.tree.moments[30].momentKey)); await until(p, () => document.getElementById('treeShape').lime.el.querySelector('.lpNow small').textContent === '31 / 31'); assert.equal((await look()).covers, 1);
    await p.evaluate(() => TreePage.show(TreePage.tree.moments[3].momentKey)); await until(p, () => document.getElementById('treeShape').lime.el.querySelector('.lpNow small').textContent === '4 / 31');
    // 커버를 누르면 나온다. 재생기 위에 아무것도 없고, 판은 뒤에서만 보인다
    await p.waitForTimeout(800); v = await look(); await p.mouse.click(W / 2, v.sel.t + 30); await settled(p); const f = await one(p, W + ' LP'); assert.ok(f.w >= W - 17 && f.w <= W - 15, '재생기의 폭 ' + JSON.stringify(f));
    assert.ok(await p.evaluate(() => getComputedStyle(document.getElementById('pkCard'), '::before').animationName !== undefined && getComputedStyle(document.getElementById('pkCard'), '::before').borderRadius === '50%'), '도는 판이 있다');
    assert.deepEqual(await behind(p), ['17,17,17'], W + ': 재생기 자리에 판이 비치지 않는다'); await until(p, () => !globalThis.Pal?.layer?.checkVisibility({ visibilityProperty: true })); assert.equal(await inside(p, (h) => getComputedStyle(h.querySelector('.lpNow')).opacity), '0', '보는 동안 제목은 비킨다');
    await p.locator('#pkPal').click(); await p.locator('#pkPop button', { hasText: '덕질친구에게 묻기' }).waitFor();
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 휴대폰의 기억조각상: 유리 덮개와 번호가 있는 나무 받침 안에 순간이 서고, 재생기가 같은 자리에 앉는다. 메모 종이를 누르면 쓰는 자리가 열린다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [i, size] of SIZES.entries()) {
    const dev = await phone(browser, server, size, i ? 'subject-b' : undefined), { p } = dev, [W] = size; await dev.go('/v51/');
    for (const tall of [false, true]) {
      const key = await pocketSave(p, POCKET_MOMENTS(3, { k: 'st' + i + (tall ? 't' : 'w'), tall }), 'statue', tall ? '세로 조각상' : '가로 조각상'); await pocketOpen(dev, key); await ready(p, '.scene.active .dome'); await p.waitForTimeout(700);      // 댓글 자리가 미끄러져 멈춘 뒤에 잰다
      const look = () => inside(p, (h) => { const s = h.querySelector('.scene.active'), r = (e) => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height].map((n) => Math.round(n * 10) / 10); }, n = s.querySelector('.note'), a = h.querySelector('.canvas').getBoundingClientRect(); return { box: [a.left, a.top, a.width, a.height], dome: r(s.querySelector('.dome')), film: r(s.querySelector('.film')), wood: r(s.querySelector('.dome i')), no: getComputedStyle(s.querySelector('.dome i'), '::after').content, note: n && { r: r(n), t: n.textContent, tag: n.tagName, none: n.classList.contains('none') }, plinth: s.querySelector('.plinth').checkVisibility(), feed: r(h.querySelector('[data-feed]')) }; });
      let v = await look(); const say = W + (tall ? ' 세로' : ' 가로');
      assert.deepEqual([v.no, v.plinth, v.note.t, v.note.tag, v.note.none], ['"1"', false, '여기서 처음 빠졌다', 'BUTTON', false], say);
      const h = tall ? Math.max(200, Math.min(v.box[3] - 98 - 146, (W - 24) * 16 / 9)) : Math.max(200, (W - 32) * 9 / 16), w = tall ? Math.max(200, h * 9 / 16) : h * 16 / 9;
      near(v.film, [(W - w) / 2, v.box[1] + (tall ? 98 : 146), w, h], 1, say + ': 11판의 자리와 크기'); near(v.dome, [(W - w) / 2 - 9, v.film[1] - (tall ? 44 : 92), w + 18, h + (tall ? 44 : 92) + 8], 1.5, say + ': 유리 덮개'); near([v.wood[3], v.wood[1]], [30, v.film[1] + h + 8], 1.5, say + ': 나무 받침');
      assert.ok(v.note.r[1] >= v.wood[1] + 30 && v.note.r[3] >= 44 && v.note.r[1] + v.note.r[3] <= v.feed[1], say + ': 종이는 받침 아래, 댓글 자리는 종이 아래 ' + JSON.stringify(v));
      // 장면을 누르면 그 자리에서 나온다
      await until(p, () => !document.querySelector('dialog[open]')); assert.deepEqual(await state(p), [0, false]); await p.mouse.click(W / 2, v.film[1] + 60); await until(p, () => TreePage.playing && document.getElementById('pkCard').classList.contains('lit')); await p.waitForTimeout(300);
      const f = await one(p, say); near([f.w, f.h], [w, h], 1, say + ': 재생기'); near(await p.evaluate(() => { const r = document.getElementById('pkCard').getBoundingClientRect(); return [r.left, r.top]; }), [(W - w) / 2, v.film[1]], 1, say + ': 재생기의 자리');
      // 다음 순간: 받침의 번호가 바뀌고, 메모가 없는 내 순간에는 쓰라는 종이가 있다. 누르면 쓰는 자리다
      await p.locator('#pkBar [data-k=next]').click(); await until(p, () => TreePage.at === 1); await until(p, () => { const s = document.getElementById('treeShape').lime.el.querySelector('.scene.active'); return s?.dataset.pick === '1' && Math.abs(new DOMMatrix(getComputedStyle(s).transform).m41) < .5; }); v = await look(); assert.deepEqual([v.no, v.note.t, v.note.none], ['"2"', '왜 멈췄어? 한 줄 남겨 봐', true], say);
      await p.mouse.click(v.note.r[0] + 60, v.note.r[1] + 22); await until(p, () => document.getElementById('treePage').classList.contains('pocket')); assert.equal(await p.evaluate(() => TreePage.at), 1);
      await dev.go('/v51/');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 휴대폰의 영상 벽: 순간마다 한 장이 바로 떠 있고, [배경 · 모양]과 [한눈에 보기]가 있다. 열기만 하면 나오지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [i, size] of SIZES.entries()) {
    const dev = await phone(browser, server, size, i ? 'subject-b' : undefined), { p } = dev, [W] = size; await dev.go('/v51/');
    const key = await pocketSave(p, POCKET_MOMENTS(9, { k: 'wl' + i }), 'wall'); await pocketOpen(dev, key); await ready(p, '.wtRow .wtFlat'); await p.waitForTimeout(400);
    const look = () => inside(p, (h) => { const r = (e) => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height]; }, hit = (e) => { const b = e.getBoundingClientRect(), s = getComputedStyle(e, '::after'); return b.height - 2 * (parseFloat(s.top) || 0); }; return { cards: h.querySelectorAll('.node').length, rows: [...h.querySelectorAll('.wtRow button')].map((b) => [b.textContent, Math.round(b.getBoundingClientRect().height), hit(b) >= 44, b.getBoundingClientRect().right < innerWidth]), wheel: h.querySelector('.wtOpen') && getComputedStyle(h.querySelector('.wtOpen'), '::before').backgroundImage.startsWith('conic-gradient'), box: h.querySelector('.wtBox').hidden ? null : r(h.querySelector('.wtBox')), row: r(h.querySelector('.wtRow')), at: r(h.querySelector('.canvas')), spots: [...h.querySelectorAll('.node')].map((n) => [...r(n), +getComputedStyle(n).opacity]) }; });
    assert.deepEqual(await inside(p, (h) => { const t = getComputedStyle(h.querySelector('.wallTune')); return [t.top, t.left]; }), ['10px', '10px'], '휴대폰의 설정 줄은 11판의 여백을 쓴다');
    let v = await look(); assert.deepEqual([v.cards, v.rows, v.wheel, v.box], [9, [['배경 · 모양', 40, true, true], ['한눈에 보기', 40, true, true]], true, null], String(W)); assert.deepEqual(await state(p), [0, false]); assert.deepEqual(await films(p), []);
    // 고르는 칸은 단추 아래에 열리고 벽을 누르면 닫힌다. 닫으려고 누른 것이 영상을 틀지 않는다
    await p.mouse.click(v.row[0] + 40, v.row[1] + 20); await until(p, () => !document.getElementById('treeShape').lime.el.querySelector('.wtBox').hidden); v = await look(); assert.ok(v.box[1] >= v.row[1] + v.row[3] && v.box[0] >= 0 && v.box[0] + v.box[2] <= W && v.box[1] + v.box[3] <= v.at[1] + v.at[3], '고르는 칸이 화면 안에 있다 ' + JSON.stringify(v.box));
    await p.mouse.click(W - 14, v.at[1] + v.at[3] - 60); await until(p, () => document.getElementById('treeShape').lime.el.querySelector('.wtBox').hidden);
    // 한눈에 보기: 아홉 장이 겹치지 않고 네 줄 안쪽으로 선다
    await p.mouse.click(v.row[0] + v.row[2] - 40, v.row[1] + 20); await until(p, () => document.getElementById('treeShape').lime.el.querySelector('.wtFlat').getAttribute('aria-pressed') === 'true'); await p.waitForTimeout(2500); v = await look();
    assert.equal(v.rows[1][0], '둥글게 보기'); assert.ok(v.spots.every((s) => s[0] >= 0 && s[0] + s[2] <= W && s[1] >= v.row[1] + v.row[3] - 2 && s[1] + s[3] <= v.at[1] + v.at[3] + 1 && s[4] > .97 && s[2] >= 44 && s[3] >= 44), '모두 칸 안에 보인다 ' + JSON.stringify(v.spots)); for (const [a, x] of v.spots.entries()) for (const y of v.spots.slice(a + 1)) assert.ok(x[0] + x[2] <= y[0] + 1 || y[0] + y[2] <= x[0] + 1 || x[1] + x[3] <= y[1] + 1 || y[1] + y[3] <= x[1] + 1, '겹치지 않는다');
    // 카드를 누르면 나온다
    assert.deepEqual(await state(p), [0, false]); { const s = v.spots[4]; await p.mouse.click(s[0] + s[2] / 2, s[1] + s[3] / 2); } await settled(p); assert.equal(await p.evaluate(() => TreePage.at), 4); await one(p, W + ' 벽'); assert.ok((await bar(p)).includes('shut'));
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 세 모양의 휴대폰 배치는 컴퓨터 화면에 나오지 않는다', opts(100000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  for (const [skin, q] of [['lp', '.lpNow'], ['statue', '.dome,.note.memo,.stFeed'], ['wall', null]]) {
    const key = await pocketSave(p, POCKET_MOMENTS(9, { k: 'pc' + skin }), skin, '넓은 ' + skin); await dev.go('/v51/tree?t=' + key); await until(p, () => !!document.getElementById('treeShape')?.lime?.el.querySelector('.canvas')); await p.waitForTimeout(500);
    if (q) assert.deepEqual(await inside(p, (h, q) => [...h.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e) => e.className), q), [], skin);
    else assert.equal(await inside(p, (h) => getComputedStyle(h.querySelector('.wtRow')).position), 'static');
  }
  assert.deepEqual(dev.errors, []); await dev.ctx.close();
});

test('#3376 휴대폰의 LP·기억조각상·영상 벽은 움직임을 꺼 두면 남의 트리에서도 누르기 전에는 멈춰 있고 비공개 메모를 남기지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t), owner = await phone(browser, server), guest = await phone(browser, server, [390, 844], 'subject-b'), { p } = guest;
  await p.emulateMedia({ reducedMotion: 'no-preference' }); await guest.go('/v51/'); await p.evaluate(() => Motion.set(true));
  const problems = [];
  for (const [i, skin] of ['lp', 'statue', 'wall'].entries()) {
    const secret = '주인만 읽을 속마음 ' + i, moments = POCKET_MOMENTS(9, { k: 'only' + i });
    moments[0].memo = secret; moments[1].memo = secret;
    const key = await pocketSave(owner.p, moments, skin, '주인의 ' + i), shareId = 'phoneprivate' + String(i).padStart(12, '0');
    await owner.p.evaluate((k) => account.saveTreeExtras(k, { memoOpen: false }), key);
    await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
    await pocketOpen(guest, shareId);
    await ready(p, ['.lpNow', '.scene.active .note', '.wtRow'][i]);
    const check = async (step) => {
      const visible = await p.evaluate((word) => {
        const root = document.getElementById('treeShape').lime.el;
        return [TreePage.tree.mine === true, TreePage.tree.moments.some((m) => String(m.memo).includes(word)), root.innerHTML.includes(word), document.body.innerText.includes(word), ['pkNote', 'pkFeed', 'pkCine', 'sidePanel'].some((id) => document.getElementById(id)?.textContent.includes(word))];
      }, secret);
      assert.deepEqual(visible, [false, false, false, false, false], skin + ' ' + step);
    };
    await p.waitForTimeout(3000); // 남의 트리에 처음 다가가는 예약 시각도 지난 뒤 본다.
    await check('처음');
    if ((await state(p))[1] || (await films(p)).length) problems.push(skin + ' 누르기 전에 재생');
    else await p.locator('#pkBar [data-k=go]').click();
    await until(p, () => TreePage.playing && document.getElementById('pkCard').classList.contains('lit'));
    await one(p, skin); await check('재생');
    const edges = await p.evaluate(() => {
      const f = document.querySelector('#pkCard iframe'), b = f.getBoundingClientRect();
      return [b.left + 1, b.right - 1].flatMap((x) => [b.top + 1, b.bottom - 1].map((y) => document.elementFromPoint(x, y) === f));
    });
    if (!edges.every(Boolean)) problems.push(skin + ' 재생기 모서리 잘림 ' + edges);
    await p.locator('#pkBar [data-k=next]').click(); await until(p, () => TreePage.at === 1); await check('넘긴 뒤');
    await p.locator('#pkBar [data-k=full]').click(); await until(p, () => document.getElementById('treePage').classList.contains('pkFull'));
    await one(p, skin + ' 크게'); await check('크게');
    await p.goBack(); await until(p, () => !document.getElementById('treePage').classList.contains('pkFull'));
    await check('뒤로');
  }
  assert.deepEqual(guest.errors, []); assert.deepEqual(problems, []);
});

test('#3376 영상 벽의 휴대폰은 11판의 가벼운 배치를 쓰고, 움직임을 끄면 제자리에서 멈춘다', opts(90000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server, [360, 740]), { p } = dev;
  await dev.go('/v51/'); await p.evaluate(() => Motion.set(true));
  const key = await pocketSave(p, POCKET_MOMENTS(31, { k: 'still' }), 'wall');
  await pocketOpen(dev, key); await ready(p, '.wtRow .wtFlat');
  const poses = () => inside(p, (h) => [...h.querySelectorAll('.node')].map((e) => e.style.transform));
  await until(p, () => !!document.getElementById('treeShape')?.lime?.el.querySelector('.node')?.style.transform);
  const a = await poses(); await p.waitForTimeout(420);
  assert.deepEqual([a.length, JSON.stringify(a) === JSON.stringify(await poses())], [24, true]);
  await p.locator('#treeShape .wtFlat').click();
  await until(p, () => document.getElementById('treeShape').lime.el.querySelector('.wtFlat').ariaPressed === 'true');
  const hits = await inside(p, (h) => [...h.querySelectorAll('.node')].map((e) => {
    const a = getComputedStyle(e, '::before'), r = new DOMMatrix(getComputedStyle(e).transform), scale = Math.hypot(r.a, r.b);
    return [Math.max(parseFloat(a.width) || 0, e.offsetWidth) * scale, Math.max(parseFloat(a.height) || 0, e.offsetHeight) * scale];
  }));
  assert.ok(hits.every(([w, h]) => w >= 44 && h >= 44), JSON.stringify(hits));
  assert.deepEqual(await films(p), []); assert.deepEqual(dev.errors, []);
});


test('#3376 휴대폰에서 움직임을 켜면 내 LP는 누르기를 기다리고, 기억조각상과 영상 벽은 소리 없이 첫 순간을 틀며 남의 LP는 잠시 뒤 다가간다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [i, size] of SIZES.entries()) {
    const owner = await phone(browser, server, size), { p } = owner;
    await owner.go('/v51/'); await p.evaluate(() => { localStorage.setItem('lt72.walk.ph.tree', '1'); Motion.set(false); });
    for (const [j, skin] of ['lp', 'statue', 'wall'].entries()) {
      const key = await pocketSave(p, POCKET_MOMENTS(3, { k: 'greet' + i + j }), skin, '첫 순간 ' + i + j);
      await pocketOpen(owner, key); await ready(p, ['.lpNow', '.scene.active .film', '.wtRow'][j]);
      if (skin === 'lp') {
        await p.waitForTimeout(2600); assert.deepEqual(await state(p), [0, false]); assert.deepEqual(await films(p), []);
        const shareId = 'phonegreeting' + String(i).padStart(12, '0'); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
        const guest = await phone(browser, server, size, 'subject-b'); await guest.go('/v51/'); await guest.p.evaluate(() => { localStorage.setItem('lt72.walk.ph.tree', '1'); Motion.set(false); });
        await pocketOpen(guest, shareId); await settled(guest.p); assert.deepEqual(await state(guest.p), [0, true]); assert.equal(await guest.p.evaluate(() => TreePage.quiet), true); await one(guest.p, '남의 LP'); assert.deepEqual(guest.errors, []); await guest.ctx.close();
      } else {
        await until(p, () => TreePage.playing && document.getElementById('pkCard').classList.contains('lit'));
        assert.deepEqual(await state(p), [0, true]); assert.equal(await p.evaluate(() => TreePage.quiet), true); await one(p, skin + ' ' + size[0]);
      }
    }
    assert.deepEqual(owner.errors, []); await owner.ctx.close();
  }
});


test('#3376 세 모양의 휴대폰을 눕혀도 가로·세로 영상 재생기의 네 모서리가 잘리지 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t);
  for (const [i, size] of SIZES.entries()) {
    const dev = await phone(browser, server, size), { p } = dev;
    for (const [j, skin] of ['lp', 'statue', 'wall'].entries()) for (const tall of [false, true]) {
      await p.setViewportSize({ width: size[0], height: size[1] });
      const key = await pocketSave(p, POCKET_MOMENTS(3, { tall, k: 'land' + i + j + +tall }), skin); await pocketOpen(dev, key);
      await p.locator('#pkBar [data-k=go]').click(); await until(p, () => TreePage.playing && document.getElementById('pkCard').classList.contains('lit'));
      await p.setViewportSize({ width: size[1], height: size[0] });
      await until(p, () => document.getElementById('treePage').classList.contains('pkLie') && !!document.querySelector('#pkCard iframe')?.checkVisibility({ visibilityProperty: true }));
      await settleRects(p, '#pkCard iframe', { visible: true, label: skin + ' 눕힌 재생기' });
      const say = size[0] + ' ' + skin + (tall ? ' 세로' : ' 가로'); await one(p, say);
      const edges = await p.evaluate(() => { const f = document.querySelector('#pkCard iframe'), r = f.getBoundingClientRect(); return [r.left + 2, r.right - 2].flatMap(x => [r.top + 2, r.bottom - 2].map(y => document.elementFromPoint(x, y) === f)); });
      assert.deepEqual(edges, [true, true, true, true], say);
      await dev.go('/v51/');
    }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});
