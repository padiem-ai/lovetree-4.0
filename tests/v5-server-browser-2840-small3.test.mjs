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
  await dev.go('/v51/');
  await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a' && document.documentElement.classList.contains('up'), null, 20000);
  await p.waitForTimeout(800);
  assert.equal(asked.length, 1, '회원의 5.1 첫 화면이 내 놀이 기록을 묻는 횟수');
  assert.deepEqual(await p.evaluate(() => Store.unplanted().map((x) => x.result)), ['먼저 끝낸 놀이']);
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
