import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
// #2840 (2 연결) 러브트리 5.1 화면 시험 — 트리 모양, 휴대폰(폭 390).
// 휴대폰도 확정 디자인과 같아야 한다(#3213). 작은 판의 치수는 맨 아래 시험이 잰다. 이 파일은 휴대폰 폭에서만 돈다.
// 휴대폰의 그림책(한 면씩 넘기기 · 책등 차례 · 글쇠)과 날짜 메모지(붙이기 · 고치기 · 삭제 · 실패 때 글 남김 · 200자 · 5장 · 400장)를 지금 동작 그대로 적어 둔다.
// 넓은 화면(1366)의 같은 흐름은 tests/v5-server-browser-2840-shape.test.mjs 가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, VIDEO, REQUIRE, device, serverTrees } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { LEAF_MOMENTS, leafSave, leafIn, leafUntil, phoneShape } from './helpers/v5-server-2840-phone.mjs';
import { press51, draftTree51 } from './helpers/v5-server-2840-tree.mjs';

const PHONE = 390;
const opts = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const start = async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
// 손가락: 휴대폰에서는 밀기와 길게 눌러 끌기가 터치로 온다(pointerType 이 touch). hold 만큼 누르고 있다가 끈다.
// 끝에서 잠깐 멈췄다 뗀다 — 튕기듯 떼면 브라우저가 바로 다음 한 번의 누름을 받지 않을 때가 있다.
const finger = async (dev) => {
  const cdp = await dev.ctx.newCDPSession(dev.p), at = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return async (from, to, { hold = 0, steps = 6 } = {}) => {
    await send('touchStart', at(from.x, from.y));
    if (hold) await dev.p.waitForTimeout(hold);
    for (let i = 1; i <= steps; i += 1) { await send('touchMove', at(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps)); await dev.p.waitForTimeout(20); }
    await dev.p.waitForTimeout(120);
    await send('touchEnd', []);
  };
};

// ---------- 그림책 ----------
async function leafOpen(dev, key) {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!document.getElementById('treeShape').lime, null, { timeout: 20000 });
  await dev.p.evaluate(() => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES.book.name).click(); });
  await leafIn(dev.p, '.volume').waitFor();
}
// 심기 전 트리: 휴대폰에서도 작은 판과 구석의 친구가 그대로인 화면이다(저장한 트리는 디자인 11판의 화면으로 열린다)
async function leafDraft(dev, moments, guest = true) {
  await draftTree51(dev.p, { skin: 'book', moments, guest });
  await leafIn(dev.p, '.volume').waitFor();
}
const leafNow = (p) => p.evaluate(() => {
  const el = document.getElementById('treeShape').lime.el, a = el.getRootNode().activeElement;
  return { at: TreePage.at, on: TreePage.playing, frames: document.querySelectorAll('iframe').length + el.querySelectorAll('iframe').length, focus: a ? String(a.className || a.dataset.pick || a.tagName) : '' };
});
const leafPlaying = (p, on) => leafUntil(p, (on) => TreePage.playing === on, on);
const leafOrder = (p) => p.evaluate(() => TreePage.tree.moments.map((m) => +m.momentKey.slice(-5)));
const leafSaved = async (server, name) => (await serverTrees(server)).find((t) => (t.title || t.name) === name);
// 지금 펼친 곳: [몇 번째 순간, 어느 면(L 글 · R 사진), 한 면씩 보는가]
const leafFace = (p) => p.evaluate(() => { const v = document.getElementById('treeShape').lime.el.querySelector('.volume'); return [TreePage.at, v.dataset.face, v.hasAttribute('data-single')]; });
const leafFaceIs = (p, at, face) => leafUntil(p, ([at, face]) => TreePage.at === at && document.getElementById('treeShape').lime.el.querySelector('.volume').dataset.face === face, [at, face]);

test('#3063 5.1 그림책 390: 펼친 한 장을 넘겨도 영상이 나오지 않으며, 아래 순간 줄을 길게 눌러 순서를 바꾼다', opts(60000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: PHONE }), { p } = dev, L = (s) => leafIn(p, s), drag = await finger(dev);
  const key = await leafSave(p, '그림책 시험', LEAF_MOMENTS(5));
  // 4.x 에서 가지를 친 트리: 뒤의 셋이 첫 순간에서 갈라져 나온다.
  await p.evaluate(async (key) => {
    const ws = await (await fetch('/api/workspace?features=bound-writes,delta-writes')).json(), tree = ws.state.trees.find((t) => t.id === key);
    tree.moments.forEach((m, i) => { if (i > 1) m.parentId = tree.moments[0].id; });
    const res = await fetch('/api/workspace', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state: ws.state, expectedRevision: ws.revision, clientKey: 'leaf-branch', expectedSubject: ws.subject }) });
    if (!res.ok) throw new Error('가지 넣기 ' + res.status + ' ' + await res.text());
  }, key);
  await leafOpen(dev, key);
  assert.equal(await L('.jacket').count(), 0, '휴대폰(디자인 11판)은 화면 가득 펼친 책으로 연다');
  // 디자인 11판은 글과 사진을 한 장에 놓는다. 책등 대신 아래 순간 줄이 차례를 맡는다.
  await leafIn(p, '.ph11 .scr').waitFor();
  const page = async (i) => leafUntil(p, (i) => TreePage.at === i && document.getElementById('treeShape').lime.el.querySelector('.scNo')?.textContent === String(i + 1) && document.getElementById('treeShape').lime.el.querySelector('.sheet').hidden, i);
  await L('.scCurl').focus();
  assert.equal(await L('.volume>.left').isVisible(), false, '펼치면 한 장에 글과 사진이 함께 있다');
  assert.deepEqual([await L('.books.spines').isVisible(), await L('.scPhoto .node').isVisible(), await L('.scCurl').isVisible()], [false, true, true], '책등은 아래 순간 줄로 대신하며 모퉁이로 넘긴다');
  // 글쇠 ← → : 한 장씩 넘기되 사진을 누르기 전에는 영상이 나오지 않는다.
  await p.keyboard.press('ArrowRight'); await page(1);
  let now = await leafNow(p);
  assert.deepEqual([now.on, now.frames], [false, 0], '넘기기만으로는 영상이 나오지 않는다');
  assert.ok(now.focus, '넘긴 뒤에도 초점이 책 안에 있다');
  await p.keyboard.press('ArrowRight'); await page(2);
  await p.keyboard.press('ArrowLeft'); await page(1);
  // 실제로 손가락으로 밀어도 한 장씩 넘어간다.
  const r = await L('.scPhoto .node').boundingBox(), mid = r.y + r.height / 2, near = r.x + r.width * .25, far = r.x + r.width * .75;
  await drag({ x: far, y: mid }, { x: near, y: mid }); await page(2);
  await drag({ x: near, y: mid }, { x: far, y: mid }); await page(1);
  now = await leafNow(p);
  assert.deepEqual([now.on, now.frames], [false, 0], '밀어 넘겨도 영상이 나오지 않는다');
  await p.waitForTimeout(150);
  await p.locator('#pkBar [data-k=go]').tap(); await leafPlaying(p, true);
  assert.equal((await leafNow(p)).frames, 1, '[보기]를 누르면 재생기 하나가 돈다');
  await L('.scCurl').tap(); await page(2); await leafPlaying(p, true);
  await p.locator('#pkBar [data-k=shut]').tap(); await leafPlaying(p, false);
  // 아래 순간 줄: 손가락으로 길게 눌러 끌기. 순서 창의 단추는 글쇠로 고른다.
  const before = await leafSaved(server, '그림책 시험');
  await p.locator('#pkFilm .pfRow').evaluate(e=>{e.scrollLeft=0});
  const row = p.locator('#pkFilm .pfOne'), a = await row.nth(0).boundingBox(), b = await row.nth(2).boundingBox();
  await drag({ x: a.x + a.width / 2, y: a.y + a.height / 2 }, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, { hold: 550 });
  await leafUntil(p, () => !TreePage.tree.moments[0].momentKey.endsWith('00001'));
  assert.deepEqual(await leafOrder(p), [2, 3, 1, 4, 5]);
  await p.locator('#pkSort').focus(); await p.keyboard.press('Enter');
  const sort = p.locator('#pkSorter .psOne');
  await sort.nth(3).focus(); await p.keyboard.press('Enter');
  await sort.nth(4).focus(); await p.keyboard.press('Enter');
  await leafUntil(p, () => TreePage.tree.moments[4].momentKey.endsWith('00004'));
  await p.locator('#pkSorter header button').last().click();
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'pkSort', '차례 창을 닫으면 순서 단추에 초점이 돌아온다');
  await p.waitForTimeout(600);
  const after = await leafSaved(server, '그림책 시험'), by = (tree) => Object.fromEntries(tree.moments.map(({ updatedAt, ...m }) => [m.id, m]));
  assert.deepEqual(by(after), by(before), '순서를 바꿔도 순간의 가지와 다른 칸은 그대로다');
  await leafOpen(dev, key);
  assert.equal(await L('.jacket').count(), 0, '다시 들어와도 펼친 책이다');
  assert.deepEqual(await leafOrder(p), [2, 3, 1, 5, 4], '바꾼 순서가 저장돼 있다');
  await L('.ph11 .scr').waitFor(); assert.ok(await L('.ph11 .scr').isVisible(), '전체 화면은 펼친 스케치북이다');
  await p.evaluate(() => TreePage.show(TreePage.tree.moments[0].momentKey));      // 내 트리는 마지막에 본 순간부터 열리므로 첫 순간으로 간다
  await page(0); assert.equal(await L('.volume>.left').isVisible(), false, '전체 화면도 한 면씩 본다');
  assert.deepEqual(dev.errors, []);
});

// ---------- 날짜 메모지 ----------
test('#3063 날짜 메모지 390: 달력에서 붙이기·고치기·삭제, 실패 시 쓰던 글과 메모지 유지, 한 장 200자·하루 5장·트리 400장 안내', opts(120000), async (t) => {
  const { browser, server } = await start(t), dev = await device(browser, server.origin, { width: PHONE }), { p } = dev;
  const marker = '날짜메모지비밀표시';
  const key = await p.evaluate(async (VIDEO) => {
    const at = new Date(); at.setHours(12, 0, 0, 0);
    return (await account.save({ name: '날짜 메모지 시험', skin: 'mind', moments: [{ momentKey: 'dn-m-1', id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상', at: at.getTime() }] })).key;
  }, VIDEO);
  const saved = async () => p.evaluate(async (k) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(k))).json()).extras, key);
  const until = async (ok, label) => { let v; for (let i = 0; i < 80; i += 1) { v = await saved(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 100)); } assert.fail(label + ': ' + JSON.stringify(v)); };
  const shape = p.locator('#treeShape');
  // 전체 보기의 달력에 날짜 메모지 칸이 있다.
  const openCalendar = async () => {
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.waitForTimeout(200);
    // 휴대폰(디자인 11판)은 모양이 늘 화면 가득이다
    await p.evaluate(() => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES.calendar.name).click(); });
    await p.waitForFunction(() => document.getElementById('treeShape').dataset.shape === 'calendar', null, { timeout: 5000 });
    await p.waitForTimeout(400);
    // 디자인 11판의 휴대폰 달력은 뜯는 종이 아래에 작은 달을 두고, 빈 날을 눌러야 그날의 메모지 칸이 열린다
    await p.waitForFunction(() => document.getElementById('treeShape').lime?.el.classList.contains('ph11'), null, { timeout: 10000 });
    await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.cmGrid button.cd:not(.has):not([tabindex])').click());
    await shape.locator('.dayMemo').waitFor({ timeout: 5000 });
  };
  const says = (re) => p.waitForFunction((src) => new RegExp(src).test(document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmMsg')?.textContent || ''), re.source, { timeout: 5000 });
  const countIs = (text) => p.waitForFunction((text) => document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelector('.dmCount')?.textContent === text, text, { timeout: 5000 });
  // 단추의 자리와 크기(보이는 것만): [왼쪽, 오른쪽, 폭, 높이]
  const boxes = (sel) => p.evaluate((sel) => [...document.querySelector('#treeShape').querySelector('.limeBox').shadowRoot.querySelectorAll(sel)].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.width, r.height]; }), sel);
  const fits = (list) => list.every((b) => b[0] >= -1 && b[1] <= PHONE + 1 && b[2] >= 43.5 && b[3] >= 43.5);
  await openCalendar();
  assert.equal(await shape.locator('.dmOnly').textContent(), '나만 봐요', '날짜 메모지에는 나만 봐요라고 적는다');
  assert.match(await shape.locator('.dmAdd').textContent(), /메모지 붙이기/, '메모지 붙이기 단추');
  const date = await shape.locator('.dayMemo').getAttribute('data-date');
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);

  // 붙이기: 쓰는 동안 붙이기 단추는 숨는다(다시 눌러 쓰던 글을 잃지 않게).
  await shape.locator('.dmAdd').click();
  assert.equal(await shape.locator('.dmInput').getAttribute('maxlength'), '200', '한 장 200자');
  assert.equal(await shape.locator('.dmAdd').isVisible(), false, '쓰는 동안 붙이기 단추는 없다');
  const writing = await boxes('.dmSave,.dmCancel');
  assert.ok(writing.length === 2 && fits(writing), '저장 · 취소 단추 44px, 화면 안: ' + JSON.stringify(writing));
  await shape.locator('.dmInput').fill(marker);
  await shape.locator('.dmSave').click();
  await until((v) => v?.looks?.dayNotes?.[date]?.[0]?.t === marker, '붙이기 저장');
  await shape.locator('.dayMemo .stk p').filter({ hasText: marker }).waitFor({ timeout: 5000 });
  assert.equal(await shape.locator('.dmCount').textContent(), '1 / 5');
  assert.equal(await shape.locator('.dmAdd').isVisible(), true, '저장하면 붙이기 단추가 다시 보인다');

  // 고치기
  await shape.locator('.stk .dmEdit').first().click();
  await shape.locator('.dmInput').fill('고친 ' + marker);
  await shape.locator('.dmSave').click();
  await until((v) => v?.looks?.dayNotes?.[date]?.[0]?.t === '고친 ' + marker, '고치기 저장');
  assert.equal(await shape.locator('.dayMemo .stk p').first().textContent(), '고친 ' + marker);

  // 저장 실패: 쓰던 글이 그대로 남고, 서버 값도 그대로다. 삭제가 실패하면 메모지가 그대로 남는다.
  const failPut = (route) => route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'no' } }) }) : route.continue();
  await dev.ctx.route('**/api/v5/tree-extras*', failPut);
  await shape.locator('.stk .dmEdit').first().click();
  const draft = '실패해도 남는 글';
  await shape.locator('.dmInput').fill(draft);
  await shape.locator('.dmSave').click();
  await says(/다시 시도해 주세요/);
  assert.equal(await shape.locator('.dmInput').inputValue(), draft, '저장에 실패하면 쓰던 글이 남는다');
  assert.equal((await saved()).looks.dayNotes[date][0].t, '고친 ' + marker, '서버 값은 실패 전 그대로다');
  await shape.locator('.dmCancel').click();
  assert.equal(await shape.locator('.dmMsg').textContent(), '', '취소하면 알림도 걷힌다');
  await shape.locator('.stk .dmDel').first().click();
  await says(/다시 시도해 주세요/);
  assert.equal(await shape.locator('.dayMemo .stk').count(), 1, '삭제에 실패하면 메모지가 그대로 남는다');
  assert.equal((await saved()).looks.dayNotes[date].length, 1, '서버에도 그대로 있다');
  await dev.ctx.unroute('**/api/v5/tree-extras*', failPut);

  // 한 장 200자를 넘기면 사실대로 알리고 저장하지 않는다. Esc 는 쓰던 칸을 닫는다.
  await shape.locator('.stk .dmEdit').first().click();
  await shape.locator('.dmInput').evaluate((el) => { el.value = '가'.repeat(201); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await shape.locator('.dmSave').click();
  await says(/200자/);
  assert.equal((await saved()).looks.dayNotes[date][0].t, '고친 ' + marker, '200자를 넘으면 저장하지 않는다');
  await shape.locator('.dmInput').press('Escape');
  assert.deepEqual([await shape.locator('.dmInput').count(), await shape.locator('.dmAdd').isVisible()], [0, true], 'Esc 로 닫으면 붙이기 단추가 다시 보인다');

  // 하루 5장까지: 다섯 장이면 여섯째는 사실대로 알리고 편집기를 열지 않는다.
  for (let i = 2; i <= 5; i += 1) {
    await shape.locator('.dmAdd').click();
    await shape.locator('.dmInput').fill('메모지 ' + i);
    await shape.locator('.dmSave').click();
    await until((v) => (v?.looks?.dayNotes?.[date] || []).length === i, '메모지 ' + i + '장');
    await countIs(i + ' / 5');
  }
  await shape.locator('.dmAdd').click();
  await says(/5장/);
  assert.equal(await shape.locator('.dmInput').count(), 0, '한도를 넘으면 편집기를 열지 않는다');
  assert.equal(await shape.locator('.dayMemo .stk').count(), 5, '다섯 장 그대로');

  // 삭제
  await shape.locator('.stk .dmDel').first().click();
  await until((v) => (v?.looks?.dayNotes?.[date] || []).length === 4, '삭제');
  await countIs('4 / 5');
  assert.equal(await shape.locator('.dayMemo .stk p').first().textContent(), '메모지 2', '첫 장이 삭제되고 다음 장이 앞에 온다');

  // 390: 달력과 날짜 메모지가 넘치지 않고 단추가 44px 이상이다.
  const lay = await p.evaluate(() => {
    const root = document.getElementById('treeShape').querySelector('.limeBox').shadowRoot;
    const sr = root.querySelector('.dayMemo')?.getBoundingClientRect(), mr = root.querySelector('.calMonth')?.getBoundingClientRect(), head = root.querySelector('.dmHead');
    return { overflow: document.documentElement.scrollWidth - innerWidth, headOverflow: head ? head.scrollWidth - head.clientWidth : 0, inside: !!(sr && mr && sr.left >= mr.left - 1 && sr.right <= mr.right + 1) };
  });
  const acts = []; for (const b of await shape.locator('.dmAdd,.stk .dmEdit,.stk .dmDel').all()) { await b.scrollIntoViewIfNeeded();const r=await b.boundingBox();acts.push([r.x,r.x+r.width,r.width,r.height]); }
  assert.ok(lay.overflow <= 1 && lay.headOverflow <= 1 && lay.inside && acts.length === 9 && fits(acts), '390 날짜 메모지: 넘침 0 · 가로로 넘겨 단추마다 44px — ' + JSON.stringify([lay, acts]));

  // 트리 전체 400장을 넘기면 사실대로 알리고 편집기를 열지 않는다.
  await p.evaluate(async (key) => {
    const map = {};
    for (let d = 1; d <= 80; d += 1) {
      const day = '2025-' + String(Math.floor((d - 1) / 28) + 1).padStart(2, '0') + '-' + String(((d - 1) % 28) + 1).padStart(2, '0');
      map[day] = Array.from({ length: 5 }, (_, i) => ({ t: '가득 ' + d + '-' + i, c: i % 4 }));
    }
    await account.saveTreeExtrasStrict(key, { looks: { dayNotes: map } });
  }, key);
  await openCalendar();
  await shape.locator('.dmAdd').click();
  await says(/400장/);
  assert.equal(await shape.locator('.dmInput').count(), 0, '트리 전체가 400장이면 편집기를 열지 않는다');
  assert.deepEqual(dev.errors, [], '화면 오류 0');
});

// #3288: 모양 안의 친구(.palMe)와 구석의 AI 친구는 서로 다른 단추다.
test('5.1 휴대폰 그림책: 안내 친구가 있으면 구석 공을 숨기고 책등·재생기·단추를 덮지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  const overlaps = [];
  for (const width of [360, 390]) for (const n of [5, 8, 20]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    if (width === 360) await p.setViewportSize({ width, height: 800 });
    await leafDraft(dev, LEAF_MOMENTS(n, 'seat' + width + 'x' + n), false);
    const L = (s) => leafIn(p, s), ball = p.locator('#limoBall');
    const cover = async () => {
      await L('.pbShut').click();
      await L('.jacket').waitFor();
    };
    const openBook = async () => {
      await L('.jacket').focus();
      await p.keyboard.press('Enter');
      await L('.jacket').waitFor({ state: 'detached' });
      await L('.pbSpines').waitFor();
    };
    const check = async (stage) => {
      await leafUntil(p,()=>!!globalThis.Pal51?.layer?.isConnected);
      const r = await ball.boundingBox(), row = await L('.pbSpines').boundingBox();
      const boxes = (locator) => locator.evaluateAll((list) => list.map((e) => e.getBoundingClientRect().toJSON()).filter((b) => b.width && b.height));
      const spines = await boxes(L('.pbSpines [data-pick]'));
      const buttons = await boxes(L('.pbSide:visible, .pbTurn:visible'));
      const players = await boxes(p.locator('#seeStage:visible, iframe:visible, video:visible'));
      const pal = await p.locator('.palMe').boundingBox();
      assert.equal(spines.length, n);
      assert.equal(buttons.length, 2);
      assert.ok(players.length); if(pal&&pal.width){assert.equal(r,null,'모양 안의 안내 친구가 보이면 구석 공은 없다'); assert.equal([...spines,...buttons,...players].reduce((sum,b)=>sum+ovl(pal,b),0),0,'보이는 안내 친구도 책등·단추·재생기를 덮지 않는다'); return;} if(!r)return;
      assert.ok(r.width >= 44 && r.height >= 44 && r.y >= 0 && r.x >= 0 && r.x + r.width <= width);
      const areas = [spines, buttons, players, pal?[pal]:[]].map((list) => list.reduce((sum, b) => sum + ovl(r, b), 0));
      if (areas.some(Boolean) || r.y + r.height > row.y) overlaps.push({ width, n, stage, areas, ballBottom: r.y + r.height, rowTop: row.y });
    };
    await leafUntil(p,()=>!!globalThis.Pal51?.layer?.isConnected);
    const normal = await ball.boundingBox(); assert.equal(normal,null,'표지의 안내 친구 때문에 구석 공은 숨는다');
    await openBook();
    await leafUntil(p, () => document.querySelector('.palMe')?.style.opacity === '1');
    await check('펼침');
    await L('.pbSide.go').click();
    await leafFaceIs(p, 0, 'R');
    await L('.volume .pbGo').click();
    await leafPlaying(p, true);
    await check('재생');
    const raised = await ball.boundingBox();
    await p.evaluate(() => Pal51.rest(true));
    await leafUntil(p, () => Pal51.resting && Limo51.resting());
    const resting = await p.locator('.palMe').boundingBox();
    assert.ok(resting && resting.width && resting.height);
    if(raised)assert.equal(ovl(raised, resting), 0, '비킨 자리는 쉬는 친구의 자리와도 겹치지 않는다');
    const restingBall = await ball.boundingBox();
    if (restingBall) assert.equal(ovl(restingBall, resting), 0, '두 친구가 함께 쉴 때도 겹치지 않는다');
    await p.evaluate(() => Pal51.rest(false));
    await cover();
    // 트리에는 안내 친구가 남고, 구석 공은 트리 밖에서 옮겨 둔 쪽을 기억한다.
    const clearOf = (stage) => p.waitForFunction(() => {      // 빈자리가 없으면 나오지 않는다
      const ball = document.getElementById('limoBall'); if (!ball.checkVisibility()) return true;
      const shape = document.getElementById('treeShape'), r = ball.getBoundingClientRect();
      return [...shape.lime.el.querySelectorAll('.pbSpines [data-pick], .pbSide, .pbTurn, .pbShut'), shape.querySelector('.palMe')].filter((e) => e?.checkVisibility({ visibilityProperty: true })).every((e) => { const b = e.getBoundingClientRect(); return b.left >= r.right || b.right <= r.left || b.top >= r.bottom || b.bottom <= r.top; });
    }, null, { timeout: 2000 }).catch(() => assert.fail(stage + ': 단추와 트리의 친구를 덮지 않는다'));
    const back = await ball.boundingBox(); await clearOf('표지'); assert.equal(back,null,'표지로 돌아가도 안내 친구만 보인다');
    if (n === 5) {
      const drag = await finger(dev);
      await dev.go('/v51/'); await ball.waitFor({timeout:6000}); const home=await ball.boundingBox(); await drag({x:home.x+home.width/2,y:home.y+home.height/2},{x:45,y:home.y-100});
      await leafUntil(p, () => JSON.parse(localStorage.getItem('lt72.limoSpot') || 'null')?.left === true); await leafDraft(dev, LEAF_MOMENTS(n,'seat'+width+'x'+n), false); if(!await L('.jacket').isVisible())await cover(); await leafUntil(p,()=>!!globalThis.Pal51?.layer?.isConnected); assert.equal(await ball.isVisible(),false);
      for (const [stage, turn] of [['끌어 놓은 표지', null], ['끌어 놓은 뒤 펼침', openBook], ['다시 덮은 표지', cover]]) { await turn?.(); await p.waitForTimeout(700); await clearOf(stage); }
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('lt72.limoSpot')).left), true, '끌어 놓은 쪽을 기억한다');
    }
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(overlaps, [], '책등·넘기는 단추·재생기·모양 안의 친구와 겹친 넓이 0');
});
// #3288: 휴대폰 그림책을 펴면 순서 바꾸기 알림과 리모네 친구가 책등 줄을 덮지 않는다. 끌어 놓은 친구 자리는 옮기지 않는다.
const ovl = (a, b) => { const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y); return w > 0 && h > 0 ? Math.round(w * h) : 0; };
test('#3288 휴대폰 그림책: 순서 바꾸기 알림과 리모네 친구가 책등 줄을 덮지 않고, 끌어 놓은 친구 자리는 옮기지 않는다(360·390, 순간 5·8·20)', opts(240000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of [360, 390]) for (const n of [5, 8, 20]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, L = (s) => leafIn(p, s), drag = await finger(dev);
    await leafDraft(dev, LEAF_MOMENTS(n), false);
    await L('.jacket').focus(); await p.keyboard.press('Enter'); await L('.jacket').waitFor({ state: 'detached' });
    await settle(p, () => { const r = document.querySelector('.palMe')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; }, null, { label: width + ' ' + n + ' 친구 자리' });
    const spineBoxes = () => L('.pbSpines [data-pick]').evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
    const box = (fn) => p.evaluate(fn);
    const friendBox = () => box(() => { const r = document.querySelector('.palMe').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    let spines = await spineBoxes(), friend = await friendBox();
    assert.equal(spines.reduce((s, b) => s + ovl(friend, b), 0), 0, width + ' ' + n + ': 친구가 책등을 덮지 않는다');
    // 재생기를 틀어도 친구가 재생기 위에 오지 않는다
    await L('.pbSide.go').click(); await settle(p, () => { const r = document.querySelector('.palMe')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; }, null, { label: width + ' ' + n + ' 펼친 뒤 친구 자리' }); await L('.volume .pbGo').click(); await settle(p, () => { const m = [...document.querySelectorAll('iframe,video')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); return m.length ? m.flat() : null; }, null, { label: width + ' ' + n + ' 재생기 자리' });
    const vids = await box(() => [...document.querySelectorAll('iframe,video')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }).filter((r) => r.width > 0 && r.height > 0));
    if (vids.length) assert.equal(vids.reduce((s, v) => s + ovl(friend, v), 0), 0, width + ' ' + n + ': 친구가 재생기 위에 오지 않는다');
    // 책등 0 을 2 자리로 길게 끌어 순서를 바꾼다
    const a = await L('.pbSpines [data-pick="0"]').boundingBox(), b = await L('.pbSpines [data-pick="2"]').boundingBox();
    await drag({ x: a.x + 22, y: a.y + 24 }, { x: b.x + 24, y: b.y + 24 }, { hold: 550 });
    await leafUntil(p, () => !TreePage.tree.moments[0].momentKey.endsWith('00001'));
    await settle(p, () => { const t = document.getElementById('toast'), r = t?.getClientRects().length ? t.getBoundingClientRect() : null; return r ? [r.left, r.top, r.width, r.height] : null; }, null, { label: width + ' ' + n + ' 알림 자리' });
    const toast = await box(() => { const t = document.getElementById('toast'); const r = t.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, text: (t.innerText || '').replace(/\s+/g, ' ') }; });
    spines = await spineBoxes();
    assert.match(toast.text, /순서를 바꿨어요/, width + ' ' + n + ': 알림이 떴다');
    assert.equal(spines.reduce((s, x) => s + ovl(toast, x), 0), 0, width + ' ' + n + ': 알림이 책등 줄을 덮지 않는다');
    if (vids.length) assert.equal(vids.reduce((s, v) => s + ovl(toast, v), 0), 0, width + ' ' + n + ': 알림이 재생기 위에 오지 않는다');
    // 회원이 끌어 놓은 친구 자리는 옮기지 않는다: 책등 다섯째 위로 끌어 놓고 표지를 닫았다 다시 연다
    const f0 = await friendBox();
    await drag({ x: f0.x + f0.width / 2, y: f0.y + f0.height / 2 }, { x: spines[4].x + 22, y: spines[4].y + 22 }, { hold: 0 });
    await p.waitForTimeout(500);
    const pinned = await friendBox();
    await L('.pbShut').click(); await L('.jacket').waitFor();
    await L('.jacket').focus(); await p.keyboard.press('Enter'); await L('.jacket').waitFor({ state: 'detached' });
    await p.waitForTimeout(700);
    assert.deepEqual(await friendBox(), pinned, width + ' ' + n + ': 끌어 놓은 친구 자리를 옮기지 않는다');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

// 처음에만 받기를 막는다. 같은 문서에서 폭을 다시 넓히기 전에는 재시도하지 않는다.
for (const part of ['pc-shape.css', 'gallery-cell51.css', 'views/pc/index.js', 'views/pc/book.js']) {
  test('#3281 넓은 화면에서 ' + part + ' 실패: 휴대폰 그림책으로 열고 다음에 넓히면 다시 받는다', opts(60000), async (t) => {
    const { server, browser } = await start(t);
    const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
    const key = await p.evaluate(async moments => (await account.save({ name: '다시 받기', skin: 'book', moments })).key, LEAF_MOMENTS(4));
    let requests = 0;
    await p.route(u => u.pathname.replace(/\/_[0-9a-f]{8}\./, '/') === '/v51/limone/' + part, route => {
      requests += 1;
      if (requests > 1) return route.continue();
      if (part === 'pc-shape.css') return route.fulfill({ status: 503, body: 'unavailable' });
      return route.abort();
    });
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!document.getElementById('treeShape').lime, null, { timeout: 8000 });
    assert.equal(await leafIn(p, '.pbRoom .volume').isVisible(), true, '휴대폰 그림책이 보인다');
    assert.equal(await p.evaluate(async () => (await import('/v51/limone/views/common.js')).wide()), false, '함께 쓰는 보기도 휴대폰 배치');
    await p.evaluate(() => TreePage.repaint());
    await p.setViewportSize({ width: 844, height: 390 });
    await p.waitForFunction(() => !matchMedia('(min-height:551px)').matches);
    assert.equal(requests, 1, '다시 그려도 저절로 더 요청하지 않는다');
    await p.setViewportSize({ width: 1366, height: 900 });
    await leafIn(p, '.books.spines').waitFor({ timeout: 8000 });
    assert.equal(await leafIn(p, '.pbRoom').count(), 0);
    assert.equal(requests, 2, '넓힐 때 한 번만 다시 받는다');
    assert.deepEqual(dev.errors, []);
  });
}

test('#3281 넓은 묶음 실패: 저장한 꾸미기와 마인드맵 색도 휴대폰처럼 보인다', opts(60000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const moments = LEAF_MOMENTS(5).map((m, i) => ({ ...m, shape: ['하트', '별', '물방울', '멋짐', '귀여움'][i] }));
  const key = await p.evaluate(async moments => (await account.save({
    name: '꾸민 나무', skin: 'love', moments, looks: { dress: { love: { bg: 'sky' } } }
  })).key, moments);
  await p.route('**/limone/{,_*.}pc-shape.css', route => route.abort(), { times: 1 });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await leafIn(p, '.love .canvas').waitFor();
  await press51(p, '#seeBig');
  await leafIn(p, '.love.full .canvas').waitFor();
  assert.equal(await p.evaluate(() => TreePage.tree.looks.dress.love.bg), 'sky');
  const button = await p.locator('#seeDress').isVisible();
  const bg = await leafIn(p, '.love .canvas').evaluate(e => e.style.background);
  await press51(p, '#seeShape');
  const name = await p.evaluate(() => SHAPES.mind.name);
  await p.locator('#shapeMenu').getByRole('button', { name, exact: true }).click();
  const leaves = leafIn(p, '.leafy');
  await leaves.first().waitFor();
  const colors = () => leaves.evaluateAll(a => a.map(e => e.dataset.k).sort().join(''));
  assert.deepEqual([button, bg, await colors()], [false, '', '55555']);
  await p.setViewportSize({ width: 390, height: 844 });
  await leaves.first().waitFor();
  await p.setViewportSize({ width: 1366, height: 900 });
  await leafIn(p, '.leafy[data-k="4"]').waitFor();
  assert.equal(await colors(), '01234');
  assert.deepEqual(dev.errors, []);
});

// #3213: 휴대폰의 작은 판도 확정 디자인(v7.12)의 치수다. 판의 높이와 여백, 그 안의 여섯 모양을 잰다. 보이는 크기는 디자인 그대로이고 누름 칸은 44px 다.
const phoneLook = (p) => p.evaluate(() => {
  const host = document.getElementById('treeShape'), root = host.lime?.box.shadowRoot, box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1;
  const all = (s, from = host) => [...from.querySelectorAll(s)].filter((e) => e.checkVisibility({ visibilityProperty: true })).map(box), one = (s) => { const e = root?.querySelector(s); return e ? box(e) : null; };
  const pairs = (l) => l.reduce((n, a, i) => n + l.slice(i + 1).filter((b) => hit(a, b)).length, 0);
  const inside = (a, o = box(host)) => a.x >= o.x - 1 && a.y >= o.y - 1 && a.r <= o.r + 1 && a.b <= o.b + 1;
  const buds = all('.sc-bud'), cells = all('.cells .cell'), wall = [...(root?.querySelectorAll('.sphereWall .node') || [])].map((e) => e.offsetWidth / e.offsetHeight), front = one('.index .page.front');
  const number = host.querySelector('.sc-bud'), keys = root ? all('.lpKeys button', root) : [], turns = root ? all('.turns button', root) : [];
  return { host: box(host), over: document.documentElement.scrollWidth - innerWidth, buds, budHits: pairs(buds), number: number && getComputedStyle(number, ':after').display, cells: cells.length, cellsIn: cells.every((c) => inside(c)), cell: cells[0],
    front, slipIn: front ? inside(one('.index .page.front .slip')) : null, title: front && one('.index .page.front .words b'), turns, turnHits: pairs(turns), deck: one('.lpd .deck'), plate: one('.lpd .plate'), keys, keyHits: pairs(keys), covers: root ? all('.lpRow', root).every((c) => inside(c)) : null,
    film: one('.statue .scene.active .film'), wall };
});
const near = (a, b, d, say) => assert.ok(Math.abs(a - b) <= d, say + ': ' + a + ' 은 ' + b + ' 과 ' + d + ' 안에서 같아야 한다');
test('#3213 휴대폰의 작은 판(심기 전 트리): 높이와 여섯 모양이 확정 디자인의 치수이고, 낮은 화면과 긴 이름에서도 넘치거나 겹치지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: PHONE }), { p } = dev, long = '아주 길게 적은 순간의 이름이 두 줄을 넘겨도 단추를 덮지 않는지 보는 이름 '.repeat(3).trim();
  const make = (n, k) => LEAF_MOMENTS(n, k).map((m, i) => ({ ...m, vertical: false, memo: i ? m.memo : '이 장면에서 처음 빠졌다' }));
  const key = make(20, 'ph'), full = make(30, 'pf').map((m, i) => i ? m : { ...m, note: long });      // 작은 판은 심기 전 트리에 남아 있다
  await p.setViewportSize({ width: 390, height: 844 });
  await leafDraft(dev, key);
  for (const id of ['blossom', 'cells', 'index', 'lp', 'statue', 'wall']) {
    await phoneShape(p, id);
    const v = await phoneLook(p);
    near(v.host.w, 330, 1, id + ' 판의 폭'); near(v.host.h, 358, 1, id + ' 판의 높이'); assert.ok(v.over <= 0, id + ' 가로 넘침');
    if (id === 'blossom') { assert.equal(v.buds.length, 20); near(v.buds[0].w, 58.4, 1, '벚꽃 칸의 폭'); near(v.buds[0].h, 37.1, 1, '벚꽃 칸의 높이'); assert.equal(v.budHits, 0, '벚꽃 칸은 겹치지 않는다'); assert.equal(v.number, 'none', '작은 판에는 번호가 없다'); }
    if (id === 'cells') { assert.equal(v.cells, 30); assert.ok(v.cellsIn, '서른 칸이 모두 판 안에 있다'); near(v.cell.h, 54.2, 1, '칸의 높이'); }
    if (id === 'index') { near(v.front.w, 297, 1, '앞장의 폭'); near(v.front.h, 221, 1, '앞장의 높이'); assert.ok(v.slipIn, '쪽지가 판 안에 다 보인다'); }
    if (id === 'lp') { near(v.plate.w, 165.5, 1.5, '판의 지름'); assert.ok(v.keys.every((k) => k.y >= v.deck.b - 4 && k.w >= 44 && k.h >= 44), '단추 셋은 턴테이블 아래에 있고 누름 칸이 44px 다'); near(v.keys[1].x + v.keys[1].w / 2, v.host.x + v.host.w / 2, 1, '재생 단추의 가운데'); assert.equal(v.keyHits, 0); assert.ok(v.covers, '커버 줄이 판 안에 있다'); }
    if (id === 'statue') { near(v.film.w, 216, 1, '동그란 그림의 폭'); near(v.film.h, 216, 1, '동그란 그림의 높이'); }
    if (id === 'wall') assert.ok(v.wall.length === 20 && v.wall.every((r) => Math.abs(r - 1.55) < 0.05), '카드의 비율은 1.55 다: ' + v.wall.slice(0, 3));
  }
  // 낮은 화면(360×640)의 서른 순간과 긴 이름
  await p.setViewportSize({ width: 360, height: 640 });
  await leafDraft(dev, full);
  for (const id of ['blossom', 'cells', 'index', 'lp']) {
    await phoneShape(p, id);
    const v = await phoneLook(p);
    near(v.host.h, 310, 1, id + ' 낮은 화면의 판 높이'); assert.ok(v.over <= 0, id + ' 낮은 화면의 가로 넘침');
    if (id === 'cells') assert.ok(v.cells === 30 && v.cellsIn && v.cell.w >= 44 && v.cell.h >= 44, '낮은 화면에서도 서른 칸이 모두 보이고 44px 아래로 줄지 않는다');
    if (id === 'index') { assert.ok(v.turns.length === 2 && v.turns.every((b) => b.w >= 44 && b.h >= 44) && !v.turnHits, '넘기는 단추'); assert.ok(v.title.r <= v.turns[0].x + 1, '긴 이름이 단추를 덮지 않는다'); assert.ok(v.title.b <= v.front.b + 1, '긴 이름이 카드 안에 있다'); }
    if (id === 'lp') assert.ok(v.keys.every((k) => k.w >= 44 && k.h >= 44) && !v.keyHits && v.covers, 'LP 의 단추와 커버');
  }
  assert.deepEqual(dev.errors.filter((e) => !/favicon/.test(e)), []);
});

