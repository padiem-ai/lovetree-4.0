// #3376 11판 트리 ⋯ 목록의 [영상 바꾸기]: 자리와 함께 속마음 · 느낌 · 날짜 · 사람 · 꼬리표가 새 순간으로 가고, 댓글은 옮기지 않는다.
// 되돌리기 · 저장 실패 · 두 번 누르기 · 남의 트리와 손님에게 없음 · 새로 고침 뒤에도 남음을 1366 과 390 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, page, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';
import { open51 } from './helpers/v5-server-2840-tree.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const SHARE = 'share' + 'G'.repeat(20), NEW = 'newSwap0001', TWIN = 'twinVideo01';
const mid = (i) => 'swap-moment-' + String(i).padStart(3, '0'), vid = (i) => 'swapVideo' + String(i).padStart(2, '0');
const AT = new Date(2026, 5, 11, 12).getTime(), MEMO = '바꾸기 전 속마음', FEEL = '겨울 바다';
const TAGS = ['노래:봄날', '무대:첫 콘서트'];
// 옛 순간 하나에 옮겨질 다섯 가지를 모두 담아 둔다(꼬리표만 4.1 작업 기록의 칸이라 따로 넣는다).
const make = (n, over = () => ({})) => Array.from({ length: n }, (_, i) => ({ momentKey: mid(i), id: vid(i), start: 10, hit: 14, end: 22, whole: false, out: false, note: '장면 ' + i, memo: '', shape: '', vertical: false, videoTitle: '영상 ' + i, ...over(i) }));
const RICH = { memo: MEMO, shape: '하트', feel: FEEL, at: AT, people: ['가온'], year: 2026 };

const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const until = (p, fn, arg, ms = 15000) => p.waitForFunction(fn, arg, { timeout: ms });
const saveTree = (dev, ms) => dev.p.evaluate(async (m) => (await account.save({ name: '바꿀 트리', skin: 'mind', moments: m })).key, ms);
const doc = async (server, key) => (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key);
// 꼬리표는 5.1 값(extras)이 아니라 4.1 작업 기록의 keywords 다. 순간 하나만 콕 집어 넣는다.
const tagMoment = (p, key, id) => p.evaluate(async ({ k, i, w }) => { await ServerApi.editRecord(k, (t) => { t.moments.find((x) => x.id === i).keywords = w; return t }) }, { k: key, i: id, w: TAGS });
// 담기 창에서 고른 영상으로 바꾼다. 바꾸기 전에 뜨는 알림도 여기서 본다.
const swapTo = async (p, videoId, { by = '#tdMore' } = {}) => {
  await p.locator(by).click(); await p.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).waitFor();
  await p.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).click();
  await p.locator('#address').fill('https://youtu.be/' + videoId + '?t=5'); await until(p, () => !document.getElementById('whole').disabled);
  await p.locator('#whole').click();
};
const extrasOf = (p, key) => p.evaluate(async (k) => { const x = await ServerApi.readTreeExtras({ treeId: k }); return { memoOpen: x?.memoOpen === true, moments: x?.moments || {} }; }, key);
// 화면이 가진 순간 하나를 그대로 옮겨 적는다.
const snap = (p, at = 0) => p.evaluate((i) => { const t = TreePage.tree, m = t.moments[i]; return { n: t.moments.length, keys: t.moments.map((x) => x.momentKey), i, key: m.momentKey, id: m.id, memo: m.memo || '', shape: m.shape || '', feel: m.feel || '', at: m.at || 0, people: m.people || [], ticks: m.ticks?.length || 0, comments: m.comments || 0, keywords: m.keywords || [] }; }, at);

test('#3376 11판 ⋯ 목록의 영상 바꾸기: 다섯 가지가 새 순간으로 가고, 되돌리기로 속마음과 댓글까지 돌아온다', SKIP(220000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await saveTree(dev, make(3, (i) => i ? {} : RICH));
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  await tagMoment(p, key, mid(0));
  // 댓글이 있는 순간으로 만든다
  const other = await device(browser, server.origin, { as: 'subject-b', width: 1366 }); await other.go('/v51/');
  await other.p.evaluate(async ([s, m]) => { await account.comment(s, m, '여기 좋아요') }, [SHARE, mid(0)]);
  await open51(dev, key); await until(p, () => TreePage.tree.moments[0].comments === 1);
  const before = await snap(p);
  assert.deepEqual([before.memo, before.shape, before.feel, before.at, before.people, before.keywords], [MEMO, '하트', FEEL, AT, ['가온'], TAGS], '바꾸기 전 옛 순간의 다섯 가지');

  // 댓글이 있으면 바꾸기 전에 한 번 알린다
  await p.locator('#tdMore').click(); await p.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).waitFor();
  assert.equal(await p.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).count(), 1, '넓은 화면 ⋯ 목록에 영상 바꾸기가 있다');
  await p.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).click();
  await p.locator('#toast', { hasText: '댓글은 새 영상으로 옮겨지지 않아요' }).waitFor();
  await p.locator('#address').fill('https://youtu.be/' + NEW + '?t=5'); await until(p, () => !document.getElementById('whole').disabled);
  await p.locator('#whole').click();
  await until(p, (x) => document.getElementById('composer').hidden && TreePage.now?.id === x, NEW, 20000);
  await p.locator('#toast', { hasText: '영상을 바꿨어요' }).waitFor();

  // 1) 자리와 함께 다섯 가지가 새 순간으로 온다
  const after = await snap(p);
  assert.deepEqual([after.n, after.keys.slice(1)], [3, before.keys.slice(1)], '다른 순간의 번호와 자리는 그대로다');
  assert.ok(after.key !== before.key, '새 순간 번호가 새것이다 ' + after.key);
  assert.deepEqual([after.id, after.shape, after.feel, after.at, after.people], [NEW, '하트', FEEL, AT, ['가온']], '느낌 · 날짜 · 사람이 새 순간으로 온다');
  assert.equal(after.memo, MEMO, '속마음이 새 순간으로 온다');
  assert.equal(after.ticks, 0, '속마음 글에 붙은 옛 영상의 초 표시는 옮기지 않는다');
  assert.equal(after.keywords.includes(TAGS[0]), true, '꼬리표가 새 순간으로 온다: ' + after.keywords.join(' | '));
  const ex = await extrasOf(p, key);
  const row = ex.moments[after.key] || {};
  assert.deepEqual([row.memo, row.shape, row.feel, row.at, row.people, row.year, (row.ticks || []).length], [MEMO, '하트', FEEL, AT, ['가온'], 2026, 0], '서버에 남은 새 순간의 값');
  assert.ok(after.at > 0 && after.at === AT, '담은 날(날짜)이 옛 순간의 것이다');
  const docRow = (await doc(server, key)).moments.find((m) => m.id === after.key);
  assert.deepEqual(docRow.keywords, TAGS, '서버 작업 기록에도 꼬리표가 온다');

  // 2) 댓글은 옮기지 않는다 — 새 순간에는 없고, 옛 댓글은 옛 순간과 함께 최근 삭제에 있다
  assert.equal(after.comments, 0, '새 순간에는 댓글이 없다');
  assert.equal((await doc(server, key)).moments.some((m) => m.id === before.key), false, '옛 순간은 최근 삭제로 빠진다');

  // 3) 속마음의 공개 상태는 그대로다: 나만 보던 속마음은 계속 나만 본다
  assert.equal(await p.evaluate(() => TreePage.tree.memoOpen === true), false, '트리의 메모 공개는 꺼진 그대로다');
  assert.equal((await extrasOf(p, key)).memoOpen, false, '서버의 메모 공개 값도 꺼진 그대로다');
  const guestSee = await other.p.evaluate(async (s) => (await account.tree(s)).moments.map((m) => m.memo || ''), SHARE);
  assert.deepEqual(guestSee, ['', '', ''], '남에게는 속마음이 보이지 않는다');

  // 4) 되돌리기: 옛 순간이 속마음과 댓글까지 제자리로 돌아온다
  await p.locator('#toast button', { hasText: '되돌리기' }).click();
  await until(p, (k) => TreePage.tree.moments[0]?.momentKey === k, before.key, 20000);
  await until(p, () => TreePage.tree.moments[0]?.comments === 1);
  const back = await snap(p);
  assert.deepEqual([back.id, back.memo, back.shape, back.feel, back.at, back.people, back.ticks, back.comments, back.keywords], [vid(0), MEMO, '하트', FEEL, AT, ['가온'], before.ticks, 1, TAGS], '되돌리면 옛 순간이 속마음 · 댓글까지 그대로 돌아온다');
  assert.deepEqual(back.keys, before.keys, '되돌리면 차례와 번호도 그대로다');
  assert.equal((await doc(server, key)).moments.some((m) => m.id === after.key), false, '새 순간은 빠진다');

  // 5) 새로 고쳐도 남는다
  await swapTo(p, NEW); await until(p, (x) => document.getElementById('composer').hidden && TreePage.now?.id === x, NEW, 20000);
  await p.locator('#toast', { hasText: '영상을 바꿨어요' }).waitFor();
  await open51(dev, key);
  const again = await snap(p);
  assert.deepEqual([again.id, again.memo, again.shape, again.feel, again.at, again.people], [NEW, MEMO, '하트', FEEL, AT, ['가온']], '새로 고쳐도 다섯 가지가 남는다');
  assert.equal(again.keywords.includes(TAGS[1]), true, '새로 고쳐도 꼬리표가 남는다');
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('#3376 11판 영상 바꾸기: 390 휴대폰에도 있고, 남의 트리와 손님에게는 없다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t);
  const owner = await device(browser, server.origin, { width: 1366 }), { p } = owner; await owner.go('/v51/');
  const key = await saveTree(owner, make(3, (i) => i ? {} : RICH));
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE }); await tagMoment(p, key, mid(0));
  // 390 휴대폰의 ⋯(#pkMore)에도 있고, 거기서도 다섯 가지가 새 순간으로 간다
  const phone = await device(browser, server.origin, { width: 390 }), q = phone.p; await phone.go('/v51/'); await open51(phone, key);
  const before = await snap(q); await q.locator('#pkMore').click();
  await q.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).waitFor();
  assert.equal(await q.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).count(), 1, '390 휴대폰 ⋯ 목록에 영상 바꾸기가 있다');
  await q.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).click();
  await q.locator('#address').fill('https://youtu.be/' + NEW + '?t=5'); await until(q, () => !document.getElementById('whole').disabled);
  await q.locator('#whole').click();
  await until(q, (x) => document.getElementById('composer').hidden && TreePage.now?.id === x, NEW, 20000);
  await q.locator('#toast', { hasText: '영상을 바꿨어요' }).waitFor();
  const after = await snap(q);
  assert.deepEqual([after.id, after.memo, after.shape, after.feel, after.at, after.people], [NEW, MEMO, '하트', FEEL, AT, ['가온']], '390 에서도 다섯 가지가 새 순간으로 온다');
  assert.deepEqual(after.keys.slice(1), before.keys.slice(1), '390 에서도 다른 순간의 자리는 그대로다');
  await phone.go('/v51/tree?t=' + encodeURIComponent(key)); await q.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 }); await q.waitForTimeout(250);
  assert.deepEqual([(await snap(q)).memo, (await snap(q)).shape], [MEMO, '하트'], '390 에서도 새로 고쳐도 남는다');
  // 남의 트리에는 없다
  const other = await device(browser, server.origin, { as: 'subject-b', width: 1366 }), r = other.p; await other.go('/v51/'); await open51(other, SHARE);
  await r.locator('#tdMore').click(); assert.equal(await r.locator('#tdMenu [role=menuitem]', { hasText: '영상 바꾸기' }).count(), 0, '남의 트리 ⋯ 에는 없다'); await r.keyboard.press('Escape');
  // 손님에게도 없다
  const guest = await page(browser, server.origin, { width: 1366 }); await guest.go('/v51/tree?t=' + SHARE);
  await guest.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  assert.equal(await guest.p.getByText('영상 바꾸기', { exact: true }).count(), 0, '손님 화면에 영상 바꾸기가 없다');
  assert.deepEqual([...owner.errors, ...phone.errors, ...other.errors, ...guest.errors], []);
});

test('#3376 11판 영상 바꾸기: 저장이 실패하면 옛 순간이 남고, 고른 영상을 다시 고르지 않고 재시도하며, 두 번 눌러도 한 번만 저장한다', SKIP(200000), async (t) => {
  let down = false;
  const { server, browser } = await start(t, { fail: (path, method) => down && path === '/api/workspace' && method === 'PATCH' ? 500 : 0 });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await saveTree(dev, make(3, (i) => i ? {} : RICH)); await tagMoment(p, key, mid(0));
  await open51(dev, key); const before = await snap(p);
  down = true; await swapTo(p, NEW);
  // 실패: 옛 순간이 그대로 남고, [다시 시도]만 뜬다
  await p.locator('#toast', { hasText: '다시 시도해 주세요' }).waitFor({ timeout: 20000 });
  const failed = await snap(p);
  assert.deepEqual([failed.n, failed.keys, failed.memo, failed.shape, failed.at], [before.n, before.keys, MEMO, '하트', AT], '저장에 실패하면 옛 순간이 그대로 남는다');
  assert.equal(failed.id, vid(0), '옛 영상이 제자리에 있다');
  assert.deepEqual((await doc(server, key)).moments.map((m) => m.id), before.keys, '서버에도 옛 순간만 있다');
  // 고른 영상을 다시 고르지 않고 [다시 시도]로 이어 간다
  down = false; await p.locator('#toast button', { hasText: '다시 시도' }).click();
  await until(p, (x) => TreePage.now?.id === x, NEW, 20000);
  const retried = await snap(p);
  assert.deepEqual([retried.n, retried.id, retried.memo, retried.shape, retried.feel, retried.at, retried.people], [3, NEW, MEMO, '하트', FEEL, AT, ['가온']], '재시도하면 고른 영상 그대로 다섯 가지와 함께 바뀐다');
  assert.equal(retried.keys.slice(1).join(), before.keys.slice(1).join(), '재시도해도 다른 순간의 자리는 그대로다');
  assert.equal((await doc(server, key)).moments.filter((m) => /v=twinVideo01/.test(m.url || '')).length, 0);

  // 두 번 빠르게 눌러도 한 번만 저장한다
  const twice = await p.evaluate(async (twin) => {
    const m = await import('/v51/ease51.js'), t = TreePage.tree, old = t.moments[1];
    const pick = { id: twin, start: 5, hit: 5, end: 20, whole: true, note: '', memo: '', shape: '', videoTitle: '겹쳐 담기' };
    const got = await Promise.all([m.put(t, old, pick), m.put(t, old, pick)]);
    await new Promise((r) => setTimeout(r, 900));
    return { got, ids: TreePage.tree.moments.map((x) => x.id), n: TreePage.tree.moments.length };
  }, TWIN);
  assert.deepEqual(twice.got, [true, false], '두 번째 누름은 아무것도 하지 않는다');
  assert.equal(twice.ids.filter((x) => x === TWIN).length, 1, '겹쳐 담긴 순간은 하나뿐이다');
  assert.equal(twice.n, 3, '순간 수는 그대로다');
  assert.equal((await doc(server, key)).moments.filter((m) => /v=twinVideo01/.test(m.url || '')).length, 1, '서버에도 하나만 남는다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 11판 영상 바꾸기: 서버는 옛 순간을 뺐는데 답만 끊겨도 새 순간이 남고, 순간이 둘 다 없어지지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/');
  const key = await saveTree(dev, make(3, (i) => i ? {} : RICH)); await open51(dev, key); const before = await snap(p);
  // 새 순간을 넣은 뒤, 옛 순간을 빼는 저장은 서버에서 끝나지만 답이 오지 않는다
  let cut = 0; const gone = async () => !JSON.stringify(await doc(server, key)).includes('swapVideo00');
  await dev.ctx.route((x) => x.pathname === '/api/workspace', async (r) => { if (r.request().method() !== 'PATCH' || cut) return r.fallback(); const got = await r.fetch(); if (await gone()) { cut++; return r.abort(); } return r.fulfill({ response: got }); });
  await swapTo(p, NEW); await until(p, (x) => document.getElementById('composer').hidden && TreePage.now?.id === x, NEW, 20000); for (let n = 0; n < 60 && !cut; n++) await p.waitForTimeout(250);
  assert.equal(cut, 1, '답이 끊긴 적이 있다'); await p.waitForTimeout(2500);
  const after = await snap(p);
  assert.deepEqual([after.n, after.id, after.memo, after.shape], [before.n, NEW, MEMO, '하트'], '새 순간이 옛 자리에 속마음과 함께 남는다');
  await open51(dev, key); assert.deepEqual([(await snap(p)).n, (await snap(p)).id], [before.n, NEW], '새로 열어도 그대로다'); assert.deepEqual(dev.errors, []);
});