// #3135 서버와 주고받는 작은 고침: 내 놀이 기록을 한 번만 묻기, 공개 주소를 못 읽을 때 마음 되돌리기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const until = (p, fn, arg = null, timeout = 15000) => p.waitForFunction(fn, arg, { timeout });
const stamp = '2026-12-01T00:00:00.000Z';
const treeRow = (id) => ({ id, parentId: null, title: '작은 고침 트리', note: '한마디', emotion: '설렘', date: '2026-12-01', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', startSeconds: 5, endSeconds: 20, links: [], createdAt: stamp, relation: '' });

test('#3135 회원의 5.1 첫 화면은 내 놀이 기록을 한 번만 묻고, 놀이를 저장한 뒤와 세션을 비운 뒤에는 다시 묻는다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const seedTree = { id: 'small3Tree01', subject: '작은 고침 트리', title: '작은 고침 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: [treeRow('small3Moment1')] };
  const put = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [seedTree] }, expectedRevision: 0, clientKey: 'small3-seed', requestHash: 'small3-seed' });
  assert.equal(put.status, 'saved');
  const seeded = await fetch(server.origin + '/api/v5/plays', { method: 'POST', headers: { cookie: 'lt5test=subject-a', origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ clientKey: 'seed-a', game: 'laugh', version: 1, mode: '', result: '먼저 끝낸 놀이', score: 1, big: null, custom: false, turns: [] }) });
  assert.equal(seeded.status, 201);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, asked = [];
  p.on('request', (r) => { if (/\/api\/v5\/plays\?limit=50$/.test(r.url()) && r.method() === 'GET') asked.push(r.url()); });
  await p.waitForLoadState('networkidle'); asked.length = 0;
  // 대문을 먼저 보고 나의 공간으로 옮긴 회원도 등록이 끝나면 같은 기록을 바로 봐야 한다.
  const gate = Promise.withResolvers();
  await p.route(/\/limone\/(?:_\w+\.)?door\.js/, async (route) => {
    await gate.promise;
    await route.continue();
  });
  try {
    await dev.go('/v51/');
    await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, 20000);
    assert.equal(asked.length, 1, '회원의 5.1 첫 화면이 내 놀이 기록을 묻는 횟수');
    await p.locator('#menu [data-do=space]').click();
    await p.locator('#space #plots .plot').first().waitFor();
    assert.equal(await p.evaluate(() => Door.registering), true, '기대값: 등록을 기다리지 않고 나의 공간이 열린다');
  } finally { gate.resolve(); }
  await until(p, () => !Door.registering && typeof globalThis.Arcade?.restore === 'function');
  assert.deepEqual(await p.evaluate(() => Store.unplanted().map((x) => x.result)), ['먼저 끝낸 놀이']);
  assert.deepEqual(await p.locator('#spWait .unplantedCard .sub:visible').allTextContents(), ['먼저 끝낸 놀이'], '기대값: 다시 들어가지 않아도 안 심은 결과가 한 장 보인다');
  assert.equal(asked.length, 1, '등록이 끝나도 기록을 다시 묻지 않는다');
  // 놀이를 끝내 저장한 뒤에는 새로 묻는다
  await p.evaluate(() => account.savePlayFull({ clientKey: 'fresh-a', game: 'laugh', version: 1, mode: '', result: '방금 끝낸 놀이', score: 2, big: null, custom: false, turns: [] }));
  await p.evaluate(() => Store.load());
  await until(p, () => Store.unplanted().some((x) => x.result === '방금 끝낸 놀이'));
  assert.equal(asked.length, 2, '놀이를 저장한 뒤에는 다시 묻는다');
  // 세션을 비운 뒤에는 같은 회원이라도 10초 안에 옛 답을 다시 쓰지 않는다
  await p.evaluate(async () => { ServerApi.resetSession(); await Store.load(); });
  await p.waitForTimeout(300);
  assert.equal(asked.length, 3, '세션을 비운 뒤에는 다시 묻는다');
  assert.deepEqual(await p.evaluate(() => Store.unplanted().map((x) => x.result).sort()), ['먼저 끝낸 놀이', '방금 끝낸 놀이']);
  assert.deepEqual(dev.errors, []);
});

async function heartSetup(t, { shareId, failLeft = 1 } = {}) {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const SHARE = shareId || 'share' + 'S'.repeat(20);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/space');
  await until(p, () => document.documentElement.classList.contains('up') && typeof Store === 'object' && Store.nick === 'tester_a', null, 20000);
  const key = await p.evaluate(async () => (await account.save({ name: '마음 트리', skin: 'mind', moments: [{ momentKey: 'small3Heart01', id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 5, whole: false, out: false, note: '순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }] })).key);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const state = { calls: 0, failLeft, reactions: [] };
  await p.route('**/api/community/me/public-trees', (route) => {
    state.calls += 1;
    if (state.failLeft-- > 0) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable"}}' });
    return route.continue();
  });
  p.on('request', (r) => { if (/\/api\/community\/shares\/[^/]+\/moments\/[^/]+\/reaction$/.test(r.url()) && r.method() !== 'GET') state.reactions.push(r.method()); });
  await dev.go('/v51/tree?t=' + key);
  await until(p, (key) => typeof TreePage === 'object' && TreePage.tree?.key === key && document.getElementById('seeLike').getClientRects().length > 0, key, 20000);
  await p.waitForTimeout(350);
  return { server, browser, dev, p, key, shareId: SHARE, state };
}

test('#3135 내 공개 주소를 처음 못 읽어도 마음을 누를 때 다시 읽어 공개 주소를 알면 서버에 저장한다', SKIP(90000), async (t) => {
  const { dev, p, key, state } = await heartSetup(t, { failLeft: 1000 });
  const before = state.calls;
  state.failLeft = 1;   // 마음을 누를 때 첫 읽기는 실패하고 두 번째 읽기는 된다
  await p.locator('#seeLike').click();
  await until(p, () => { const b = document.getElementById('seeLike'); return !b.hasAttribute('aria-busy') && b.getAttribute('aria-pressed') === 'true' && /공감\s*1/.test(b.textContent); }, null, 12000);
  assert.equal(state.calls - before, 2, '못 읽으면 한 번 다시 읽는다');
  assert.equal(state.reactions.length, 1, '다시 읽어 공개 주소를 알면 서버에 마음을 저장한다');
  assert.deepEqual(dev.errors, []);
});

test('#3135 내 공개 주소를 다시 읽어도 못 읽으면 마음을 저장하지 않고 누르기 전으로 되돌리며 알린다', SKIP(90000), async (t) => {
  const { dev, p, key, state } = await heartSetup(t, { failLeft: 1000 });
  const before = state.calls;
  await p.locator('#seeLike').click();
  await until(p, () => /공감을 남기지 못했어요/.test(document.getElementById('toast').textContent), null, 12000);
  assert.equal(state.calls - before, 2, '마음을 누를 때도 한 번 다시 읽어 본다');
  assert.equal(state.reactions.length, 0, '저장하지 못했으면 서버에 보내지 않는다');
  assert.equal(await p.evaluate(() => document.getElementById('seeLike').getAttribute('aria-pressed')), 'false', '누르기 전으로 되돌린다');
  assert.equal(await p.evaluate(() => document.getElementById('seeLike').textContent), '공감', '마음 수와 표시도 되돌린다');
  assert.equal(await p.evaluate(() => TreePage.tree.moments[0].liked), false, '화면의 값도 되돌린다');
  state.failLeft = 0;
  await p.reload({ waitUntil: 'load' });
  await until(p, (key) => typeof TreePage === 'object' && TreePage.tree?.key === key && document.getElementById('seeLike').getClientRects().length > 0, key, 20000);
  await p.waitForTimeout(250);
  assert.equal(await p.evaluate(() => document.getElementById('seeLike').getAttribute('aria-pressed')), 'false', '새로 열어도 저장된 것처럼 보이지 않는다');
  assert.deepEqual(dev.errors, []);
});
