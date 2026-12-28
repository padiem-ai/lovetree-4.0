// #3379 1·2: 다른 트리로 옮기기(새 트리 · 목록 전체 · 이름 찾기)와 순간 메뉴 닫기(바깥 · 재생기 · Esc · 뒤로 가기 · 높이).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device, Down } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const OLD = Date.UTC(2025, 0, 2, 3, 4, 5);
const until = (p, fn, arg = null, timeout = 15000) => p.waitForFunction(fn, arg, { timeout });
const moment = (key, n, more = {}) => ({ momentKey: key, id: VIDEO, start: n * 10, hit: n * 10 + 1, end: n * 10 + 8, whole: false, out: false, note: '순간 ' + n, memo: '', shape: '', vertical: false, videoTitle: '영상', ...more });

async function open(t, width = 1280) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const d = await device(browser, server.origin, { width });
  const tree = async (key) => {
    await d.go('/v51/tree?t=' + key);
    await until(d.p, (k) => document.documentElement.classList.contains('up') && typeof TreePage === 'object' && TreePage.tree?.key === k, key, 20000);
  };
  const menu = async () => { await press51(d.p, '#seeMenu'); await until(d.p, () => !document.getElementById('momentMenu').hidden); };
  const chooser = async () => { await d.p.locator('#momentMenu button', { hasText: '다른 트리로 옮기기' }).click(); await until(d.p, () => [...document.querySelectorAll('#momentMenu button')].some((b) => b.textContent === '+ 새 트리')); };
  return { server, browser, d, p: d.p, tree, menu, chooser };
}
const extrasOf = (server, treeId) => server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId });
const docOf = async (server) => (await server.workspace('subject-a')).doc;

test('#3379 다른 트리로 옮기기: [+ 새 트리]로 이름을 적어 만들고 옮기면 메모·느낌·날짜·속마음 모양이 따라가고, 되돌리면 원래 자리로 돌아오며, 이름을 비우면 freeName 을 쓴다', SKIP(120000), async (t) => {
  const { server, p, d, tree, menu, chooser } = await open(t, 1280);
  const ids = await p.evaluate(async ({ oldAt, video }) => {
    const m1 = { momentKey: 'mv51-mom-0001', id: video, start: 10, hit: 12, end: 20, whole: false, out: false, note: '옮길 순간', memo: '옮겨 갈 메모', shape: '하트', vertical: false, videoTitle: '영상 하나', at: oldAt };
    const m2 = { momentKey: 'mv51-mom-0002', id: video, start: 30, hit: 31, end: 40, whole: false, out: false, note: '남는 순간', memo: '남는 메모', shape: '별', vertical: false, videoTitle: '영상 하나' };
    const t = await account.save({ name: '옮김 출발', skin: 'mind', moments: [m1, m2] });
    await account.looks(t.key, { mv: { 'mv51-mom-0001': ['tv', 'retro'] } });
    await Store.load();
    return { key: t.key, moved: 'mv51-mom-0001', left: 'mv51-mom-0002' };
  }, { oldAt: OLD, video: VIDEO });
  await tree(ids.key);
  await until(p, (m) => Store.trees.find((x) => x.key === TreePage.tree?.key)?.looks?.mv?.[m]?.[0] === 'tv' && Store.trees.find((x) => x.key === TreePage.tree?.key)?.moments?.[0]?.memo === '옮겨 갈 메모', ids.moved);
  // 처음 고르기 판에는 다른 트리가 없어도 + 새 트리가 맨 위에 있고, 12개 이하라 찾는 칸은 없다
  await menu(); await chooser();
  assert.equal(await p.locator('#momentMenu button').first().innerText(), '+ 새 트리', '+ 새 트리가 목록 맨 위');
  assert.equal(await p.locator('#momentMenu .menuFind').count(), 0, '열두 개 이하에는 이름 찾는 칸이 없다');
  await p.locator('#momentMenu button', { hasText: '+ 새 트리' }).click();
  const nameBox = p.locator('#momentMenu .menuName');
  await nameBox.waitFor({ state: 'visible' });
  assert.equal(await nameBox.evaluate((el) => el === document.activeElement), true, '누르면 그 자리에서 이름을 적는다');
  await nameBox.fill('옮겨 새 트리');
  await p.locator('#momentMenu button', { hasText: '만들기' }).click();
  await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 1 && document.getElementById('seeAt').textContent === '1 / 1');
  await until(p, () => Store.trees.some((x) => x.name === '옮겨 새 트리'));
  const made = await p.evaluate(() => Store.trees.find((x) => x.name === '옮겨 새 트리').key);
  const doc = await docOf(server);
  const src = doc.trees.find((x) => x.id === ids.key), dst = doc.trees.find((x) => x.id === made);
  assert.deepEqual([src.moments.length, dst.moments.length], [1, 1], '원래 트리 2→1, 새 트리 0→1');
  assert.ok(dst.moments.some((m) => m.id === ids.moved) && src.moments.some((m) => m.id === ids.left), '순간이 새 트리로 조금도 바뀌지 않고 옮겨졌다');
  assert.equal(doc.trees.some((x) => x.moments.length === 0), false, '빈 트리가 남지 않는다');
  // 서버에 남는 값: 메모 · 느낌 · 날짜 · 속마음 모양
  const srcEx = await extrasOf(server, ids.key), dstEx = await extrasOf(server, made);
  assert.equal(dstEx.moments?.[ids.moved]?.memo, '옮겨 갈 메모', '메모가 따라간다');
  assert.equal(dstEx.moments?.[ids.moved]?.shape, '하트', '느낌이 따라간다');
  assert.equal(dstEx.moments?.[ids.moved]?.at, OLD, '날짜가 따라간다');
  assert.deepEqual(dstEx.looks?.mv?.[ids.moved], ['tv', 'retro'], '속마음 모양이 따라간다');
  assert.equal(srcEx.moments?.[ids.moved], undefined, '원래 트리에는 옮긴 순간의 값이 없다');
  assert.equal(srcEx.looks?.mv?.[ids.moved], undefined, '원래 트리에는 옮긴 순간의 속마음 모양이 없다');
  assert.equal(srcEx.moments?.[ids.left]?.memo, '남는 메모', '남은 순간의 값은 그대로다');
  // 화면에도 새 트리에 값이 있다
  await until(p, (m) => Store.trees.find((x) => x.name === '옮겨 새 트리')?.moments?.some((x) => x.momentKey === m && x.memo === '옮겨 갈 메모' && x.shape === '하트') && Store.trees.find((x) => x.name === '옮겨 새 트리')?.looks?.mv?.[m]?.[0] === 'tv', ids.moved);
  const said = await p.locator('#toast').innerText();
  assert.ok(said.includes('옮겼어요') && said.includes('옮겨 새 트리') && said.includes('되돌리기'), '새 트리로 옮겼다고 알리고 되돌리기를 보인다: ' + said);
  // 되돌리기: 원래 자리로 돌아오고 새 트리는 비어 사라진다
  await p.locator('#toast button', { hasText: '되돌리기' }).click();
  await until(p, (m) => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 2 && TreePage.tree.moments[0].momentKey === m, ids.moved);
  await until(p, () => !Store.trees.some((x) => x.name === '옮겨 새 트리'));
  const back = await docOf(server);
  const src2 = back.trees.find((x) => x.id === ids.key);
  assert.ok(!back.trees.some((x) => x.id === made), '되돌리면 빈 새 트리는 사라진다');
  assert.deepEqual(src2.moments.map((m) => m.id), [ids.moved, ids.left], '되돌리면 원래 차례로 돌아온다');
  const backEx = await extrasOf(server, ids.key);
  assert.equal(backEx.moments?.[ids.moved]?.memo, '옮겨 갈 메모', '되돌리면 메모가 돌아온다');
  assert.equal(backEx.moments?.[ids.moved]?.shape, '하트', '되돌리면 느낌이 돌아온다');
  assert.equal(backEx.moments?.[ids.moved]?.at, OLD, '되돌리면 날짜가 돌아온다');
  assert.deepEqual(backEx.looks?.mv?.[ids.moved], ['tv', 'retro'], '되돌리면 속마음 모양이 돌아온다');
  // 이름을 비우면 Store.freeName 이 주는 이름을 쓴다
  const free = await p.evaluate(() => Store.freeName());
  await menu(); await chooser();
  await p.locator('#momentMenu button', { hasText: '+ 새 트리' }).click();
  await p.locator('#momentMenu .menuName').waitFor({ state: 'visible' });
  await p.locator('#momentMenu button', { hasText: '만들기' }).click();
  await until(p, (n) => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 1 && Store.trees.some((x) => x.name === n && x.moments.length === 1), free);
  assert.deepEqual(d.errors, []);
});

test('#3379 새 트리로 옮기다 실패하면 순간은 원래 자리에 그대로이고 빈 트리가 남지 않으며, 다시 누르면 되고, 두 번 눌러도 트리는 하나다', SKIP(120000), async (t) => {
  const { server, p, tree, menu, chooser } = await open(t, 1280);
  const ids = await p.evaluate(async (video) => {
    const mk = (key, n, note) => ({ momentKey: key, id: video, start: n * 10, hit: n * 10 + 1, end: n * 10 + 8, whole: false, out: false, note, memo: note + ' 메모', shape: '하트', vertical: false, videoTitle: '영상' });
    const t = await account.save({ name: '실패 출발', skin: 'mind', moments: [mk('mv51-fail-01', 1, '첫째'), mk('mv51-fail-02', 2, '둘째'), mk('mv51-fail-03', 3, '셋째')] });
    await Store.load();
    return { key: t.key };
  }, VIDEO);
  await tree(ids.key);
  const before = await docOf(server);
  // 1) 서버 거절: 순간은 원래 자리에, 빈 트리 없음, 적던 이름은 남는다
  let down = true;
  await p.route('**/api/workspace', (r) => (down && r.request().method() === 'PATCH' ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable"}}' }) : r.continue()));
  await menu(); await chooser();
  await p.locator('#momentMenu button', { hasText: '+ 새 트리' }).click();
  const nameBox = p.locator('#momentMenu .menuName');
  await nameBox.waitFor({ state: 'visible' });
  await nameBox.fill('실패 새 트리');
  await p.locator('#momentMenu button', { hasText: '만들기' }).click();
  await until(p, () => /옮기지 못했어요/.test(document.getElementById('toast').textContent));
  const same = await docOf(server);
  assert.deepEqual(same.trees.map((x) => x.id).sort(), before.trees.map((x) => x.id).sort(), '실패하면 트리가 늘거나 줄지 않는다');
  assert.equal(same.trees.find((x) => x.id === ids.key).moments.length, 3, '순간은 원래 트리에 그대로');
  assert.equal(await p.evaluate((k) => typeof TreePage === 'object' && TreePage.tree?.key === k && TreePage.tree.moments.length === 3, ids.key), true, '화면도 그대로');
  assert.equal(await nameBox.inputValue(), '실패 새 트리', '적던 이름이 남는다');
  down = false;
  await p.locator('#momentMenu button', { hasText: '만들기' }).click();
  await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 2 && Store.trees.some((x) => x.name === '실패 새 트리'));
  // 2) 두 번 눌러도 새 트리는 하나만 생긴다
  await p.route('**/api/workspace', async (r) => { if (r.request().method() === 'PATCH') await new Promise((ok) => setTimeout(ok, 250)); await r.continue(); });
  const patches = []; p.on('request', (r) => { if (r.method() === 'PATCH' && /\/api\/workspace/.test(r.url())) patches.push(r.postData() || ''); });
  await menu(); await chooser();
  await p.locator('#momentMenu button', { hasText: '+ 새 트리' }).click();
  await p.locator('#momentMenu .menuName').waitFor({ state: 'visible' });
  await p.locator('#momentMenu .menuName').fill('두 번 새 트리');
  await p.evaluate(() => { const b = [...document.querySelectorAll('#momentMenu button')].find((x) => x.textContent === '만들기'); b.click(); b.click(); });
  await until(p, () => typeof TreePage === 'object' && !!TreePage.tree && TreePage.tree.moments.length === 1 && Store.trees.some((x) => x.name === '두 번 새 트리'));
  await p.unroute('**/api/workspace');
  const after = await docOf(server);
  assert.equal(after.trees.filter((x) => x.title === '두 번 새 트리').length, 1, '두 번 눌러도 새 트리는 하나');
  assert.equal(patches.length, 1, '서버에 한 번만 보냈다: ' + patches.length);
  assert.equal(after.trees.some((x) => x.moments.length === 0), false, '빈 트리가 없다');
});

test('#3379 옮기기 판: 열두 개가 넘는 트리도 모두 보이고 이름으로 찾으며 목록만 안에서 내려간다', SKIP(120000), async (t) => {
  const { p, tree, menu, chooser } = await open(t, 1280);
  const key = await p.evaluate(async (video) => {
    const one = (name, n) => ({ name, skin: 'mind', moments: [{ momentKey: 'mv51-many-' + n, id: video, start: 0, hit: 1, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '', vertical: false, videoTitle: '영상' }] });
    const base = await account.save(one('지금 트리', 0));
    for (let n = 1; n <= 14; n += 1) await account.save(one('고를 트리 ' + String(n).padStart(2, '0'), n));
    await Store.load();
    return base.key;
  }, VIDEO);
  await tree(key);
  await menu(); await chooser();
  const names = await p.evaluate(() => [...document.querySelectorAll('#momentMenu .menuScroll [data-tree]')].map((b) => b.textContent));
  assert.equal(names.length, 14, '열네 개를 모두 보여 준다: ' + names.length);
  assert.ok(names.includes('고를 트리 14') && names.includes('고를 트리 13'), '열두 개 뒤의 트리도 보인다');
  const find = p.locator('#momentMenu .menuFind');
  assert.equal(await find.isVisible(), true, '열두 개가 넘으면 이름으로 찾는 칸이 위에 있다');
  await find.fill('고를 트리 1');
  const shown = await p.evaluate(() => [...document.querySelectorAll('#momentMenu .menuScroll [data-tree]')].filter((b) => !b.hidden && b.getClientRects().length).map((b) => b.textContent));
  assert.ok(shown.includes('고를 트리 10') && shown.includes('고를 트리 14'), '찾는 말에 맞는 트리가 보인다: ' + shown.join(','));
  assert.equal(shown.includes('고를 트리 02'), false, '맞지 않는 트리는 숨는다');
  assert.equal(await p.locator('#momentMenu .menuScroll button', { hasText: '+ 새 트리' }).isVisible(), true, '+ 새 트리는 늘 보인다');
  await find.fill('');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('#momentMenu .menuScroll [data-tree]')].filter((b) => !b.hidden && b.getClientRects().length).length), 14, '찾는 말을 비우면 모두 보인다');
});

test('#3379 순간 메뉴 닫기: 바깥과 재생기를 눌러도 닫히고, Esc 와 뒤로 가기로 닫으며 연 단추로 초점이 돌아온다. 적던 새 트리 이름은 바깥 누름으로 잃지 않는다', SKIP(120000), async (t) => {
  const { p, tree, menu, chooser } = await open(t, 1280);
  const key = await p.evaluate(async (video) => {
    const one = (k, n) => ({ momentKey: k, id: video, start: n * 10, hit: n * 10 + 1, end: n * 10 + 8, whole: false, out: false, note: '순간 ' + n, memo: '', shape: '', vertical: false, videoTitle: '영상' });
    const t = await account.save({ name: '메뉴 트리', skin: 'mind', moments: [one('mv51-menu-01', 1), one('mv51-menu-02', 2)] });
    await Store.load();
    return t.key;
  }, VIDEO);
  await tree(key);
  // 바깥 누름
  await menu();
  await p.mouse.click(4, 4);
  await until(p, () => document.getElementById('momentMenu').hidden);
  // 재생기를 누르면(재생기 안의 누름은 우리 화면에 오지 않는다) 초점이 재생기로 가므로 닫는다
  await p.evaluate((k) => TreePage.play(k), 'mv51-menu-01');
  await until(p, () => !!document.querySelector('#seeSlot iframe'));
  await menu();
  await p.locator('#seeSlot iframe').click({ position: { x: 30, y: 30 } });
  await until(p, () => document.getElementById('momentMenu').hidden);
  assert.equal(await p.evaluate(() => !!document.querySelector('#seeSlot iframe')), true, '재생기는 그대로 있다');
  // Esc: 자판으로 열면 메뉴 항목에 초점이 가고, 닫으면 연 단추로 돌아온다
  await p.locator('#seeMenu').focus();
  await p.keyboard.press('Enter');
  await until(p, () => !document.getElementById('momentMenu').hidden);
  assert.equal(await p.evaluate(() => document.getElementById('momentMenu').contains(document.activeElement)), true, '메뉴 안에 초점이 간다');
  await p.keyboard.press('Escape');
  await until(p, () => document.getElementById('momentMenu').hidden);
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'seeMenu', 'Esc 로 닫으면 연 단추로 초점이 돌아온다');
  // 뒤로 가기: 주소와 화면은 그대로, 메뉴만 닫고 초점이 연 단추로 돌아온다
  await p.locator('#seeMenu').focus();
  await p.keyboard.press('Enter');
  await until(p, () => !document.getElementById('momentMenu').hidden);
  const url = p.url();
  await p.evaluate(() => history.back());
  await until(p, () => document.getElementById('momentMenu').hidden);
  assert.equal(new URL(p.url()).pathname, new URL(url).pathname, '뒤로 가기로 메뉴만 닫고 화면은 그대로');
  assert.equal(await p.evaluate((k) => typeof TreePage === 'object' && TreePage.tree?.key === k, key), true);
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'seeMenu', '뒤로 가기로 닫아도 연 단추로 초점이 돌아온다');
  // 닫자마자 다시 열어도(거두는 뒤로 가기가 아직 가는 중) 메뉴 몫의 기록 칸이 남아, 뒤로 가기는 메뉴만 닫는다
  for (const gap of [0, 1]) {
    const reopened = await p.evaluate(async (gap) => { const w = (n) => new Promise((ok) => setTimeout(ok, n)), b = document.getElementById('seeMenu'); b.click(); await w(200); b.click(); await w(gap); b.click(); await w(600); return [!document.getElementById('momentMenu').hidden, !!history.state?.momentMenu]; }, gap);
    assert.deepEqual(reopened, [true, true], gap + ': 다시 연 메뉴에 기록 한 칸');
    await p.evaluate(() => history.back());
    await until(p, () => document.getElementById('momentMenu').hidden);
    assert.equal(new URL(p.url()).pathname, new URL(url).pathname, gap + ': 화면은 그대로');
  }
  // 적던 이름은 바깥을 눌러도 잃지 않는다
  await menu(); await chooser();
  await p.locator('#momentMenu button', { hasText: '+ 새 트리' }).click();
  const nameBox = p.locator('#momentMenu .menuName');
  await nameBox.waitFor({ state: 'visible' });
  await nameBox.fill('적던 이름');
  await p.mouse.click(4, 4);
  await p.waitForTimeout(150);
  assert.equal(await p.locator('#momentMenu').isVisible(), true, '이름을 적는 동안 바깥을 눌러도 메뉴가 닫히지 않는다');
  assert.equal(await nameBox.inputValue(), '적던 이름', '적던 이름이 그대로 남는다');
  await nameBox.fill('');
  await p.mouse.click(4, 4);
  await until(p, () => document.getElementById('momentMenu').hidden);
});

test('#3379 휴대폰 옮기기 판: 360 · 390 · 430 폭과 눕힌 화면에서 메뉴가 화면 높이의 70%를 넘지 않고 목록만 안에서 내려간다', SKIP(150000), async (t) => {
  const { p, tree, menu, chooser } = await open(t, 390);
  const key = await p.evaluate(async (video) => {
    const one = (name, n) => ({ name, skin: 'mind', moments: [{ momentKey: 'mv51-size-' + n, id: video, start: 0, hit: 1, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '', vertical: false, videoTitle: '영상' }] });
    const base = await account.save(one('지금 트리', 0));
    for (let n = 1; n <= 14; n += 1) await account.save(one('길이 트리 ' + String(n).padStart(2, '0'), n));
    await Store.load();
    return base.key;
  }, VIDEO);
  for (const [width, height] of [[360, 740], [390, 844], [430, 932], [844, 390]]) {
    await p.setViewportSize({ width, height });
    await tree(key);
    await menu(); await chooser();
    await p.locator('#momentMenu .menuScroll [data-tree]').first().waitFor({ state: 'visible' });
    const got = await p.evaluate(() => {
      const box = document.getElementById('momentMenu'), sc = box.querySelector('.menuScroll'), r = box.getBoundingClientRect();
      const before = sc.scrollHeight > sc.clientHeight;
      sc.scrollTop = 9999;
      return { h: r.height, top: r.top, bottom: r.bottom, vh: innerHeight, scrollable: before, scrolled: sc.scrollTop > 0, over: getComputedStyle(box).overflowY };
    });
    assert.ok(got.h <= got.vh * 0.7 + 1, `${width}x${height}: 메뉴 높이가 70% 이하 ${got.h}/${got.vh}`);
    assert.ok(got.top >= 0 && got.bottom <= height + 1, `${width}x${height}: 메뉴가 화면 안 ${got.top}~${got.bottom}`);
    assert.equal(got.scrollable, true, `${width}x${height}: 목록이 안에서 내려간다`);
    assert.equal(got.scrolled, true, `${width}x${height}: 목록 상자를 내릴 수 있다`);
    await p.keyboard.press('Escape');
    await until(p, () => document.getElementById('momentMenu').hidden);
  }
});

test('#3379 메뉴를 닫자마자 다른 화면으로 가도 늦게 온 뒤로 가기가 새 화면을 되돌리지 않고, 메뉴만 닫으면 기록이 한 칸 돌아온다', SKIP(90000), async (t) => {
  const { p, tree, menu } = await open(t, 390);
  const key = await p.evaluate(async (video) => {
    const t = await account.save({ name: '메뉴 기록', skin: 'mind', moments: [1, 2].map((n) => ({ momentKey: 'mv51-hist-000' + n, id: video, start: n * 10, hit: n * 10 + 1, end: n * 10 + 8, whole: false, out: false, note: '순간 ' + n, memo: '', shape: '', vertical: false, videoTitle: '영상' })) });
    await Store.load(); return t.key;
  }, VIDEO);
  await tree(key);
  await menu(); assert.equal(await p.evaluate(() => history.state?.momentMenu === true), true);
  await p.evaluate(() => TreePage.escape()); await until(p, () => !history.state?.momentMenu);
  await menu();
  await p.evaluate(() => { TreePage.escape(); LT.go('/space'); });
  await p.waitForTimeout(700);      // 늦게 오는 뒤로 가기가 있으면 이 사이에 온다
  assert.equal(await p.evaluate(() => location.pathname.endsWith('/space')), true, '새로 연 화면에 그대로 있다');
});
