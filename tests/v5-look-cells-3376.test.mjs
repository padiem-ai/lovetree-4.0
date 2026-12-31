// 꾸미기의 칸만 바꾸기(#3376): 서로 다른 칸을 고른 저장은 어떤 차례로 닿아도 모두 남고, 옛 값은 서버의 칸이 그대로일 때만 바꾼다.
// PostgreSQL 저장소 확인은 tests/v5-look-cells-3376-postgres.test.mjs 가 맡는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { V5_TREE_EXTRAS_LIMITS } from '../server/v5-tree-extras-service.js';
import { fileURLToPath } from 'node:url';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { A, B, HEART, NOTES, PRODUCT, SKY, TREE, cellsScenario, cellsState, cellsTogether, cellsWorld, checkCells } from './helpers/look-cells-scenario.mjs';

const boot = () => { const extrasRepo = createMemoryV5TreeExtrasRepo(); return cellsWorld({ workspaceRepo: createMemoryWorkspaceRepo(), extrasRepo, subjectId: 'owner-cells' }).then((world) => ({ ...world, extrasRepo })); };
const refused = (status, code) => (error) => error.status === status && (!code || error.code === code);

test('#3376 칸만 바꾸기: 서로 다른 칸은 모두 남고, 옛 값은 서버의 칸이 그대로일 때만 바꾼다', async () => {
  checkCells(await cellsScenario(await boot()));
});

test('#3376 칸만 바꾸기: 같은 때 들어온 저장 넷이 모두 남는다', async () => {
  const world = await boot(); await world.whole({ memoView: 'stick' }); await world.whole({ dayNotes: NOTES });
  for (let round = 1; round <= 5; round += 1) await cellsTogether(world, round);
});

test('#3376 칸만 바꾸기: 일부러 되돌린 값을 옛 값이 덮지 않고, 방금 고른 것은 언제나 저장된다', async () => {
  const { cells, looks } = await boot(), cell = `mv ${A}`;
  await cells({ [cell]: SKY });
  // A 기기는 하늘을 보고 하트를 골랐지만 보내지 못했다. 그사이 B 기기가 검정으로 바꿨다. 며칠 뒤 A 가 옛 값(하트)을 보낸다
  await cells({ [cell]: ['letter', 'black'] });
  assert.deepEqual((await cells({ [cell]: HEART }, { [cell]: SKY })).mv[A], ['letter', 'black'], '그사이 바뀐 칸에는 옛 값을 넣지 않는다');
  // 없던 칸을 고른 옛 값: 그사이 누가 넣었으면 버린다
  await cells({ [`mv ${B}`]: SKY });
  assert.deepEqual((await cells({ [`mv ${B}`]: HEART }, { [`mv ${B}`]: null })).mv[B], SKY);
  // 방금 고른 것(옛 값을 적지 않음)은 서버가 무엇이든 바꾼다
  assert.deepEqual((await cells({ [cell]: HEART })).mv[A], HEART);
  assert.deepEqual(await looks(), { mv: { [A]: HEART, [B]: SKY } });
});

test('#3376 칸만 바꾸기: 통째 저장과 같은 검사를 거치고, 남의 트리와 서버만 적는 칸은 받지 않는다', async () => {
  const { service, put, cells, raw, extrasRepo } = await boot(), bad = (lookCells, extra = {}) => assert.rejects(() => put({ ...extra, lookCells }), refused(400, 'invalid_extras'), JSON.stringify(lookCells));
  for (const lookCells of [null, [], {}, { set: {} }, { set: [] }, { set: { paper: 'a' }, more: 1 }, { set: { paper: 'a' }, was: [] }, { set: { paper: 'a' }, was: { tv: 'b' } },
    { set: { dayNotes: NOTES } }, { set: { keptOrder: { ids: [A] } } }, { set: { 'mv ': SKY } }, { set: { 'mv a b': SKY } }, { set: { ['mv ' + 'a'.repeat(81)]: SKY } }, { set: { 'mv keptOrder': SKY } },
    { set: { mv: [] } }, { set: { mv: 'x' } }, { set: { mv: {} }, was: { mv: 'x' } }, { set: { '': 1 } }]) await bad(lookCells);
  await bad(JSON.parse('{"set":{"__proto__":{"a":1}}}')); await bad(JSON.parse('{"set":{"mv __proto__":["tv","heart"]}}')); await bad(JSON.parse('{"set":{"mv":{"__proto__":["tv","heart"]}}}'));
  await bad({ set: { paper: 'a' } }, { looks: { paper: 'b' } });
  assert.equal(await raw(), null, '거절한 요청은 아무것도 남기지 않는다');
  // 크기: 합친 꾸미기가 한도를 넘으면 통째 저장과 같이 413
  await cells({ board: { words: ['가'.repeat(60000)] } });
  await assert.rejects(() => cells({ whys: ['나'.repeat(60000)] }), refused(413, 'tree_extras_too_large'));
  assert.equal(JSON.stringify((await raw()).looks).length <= V5_TREE_EXTRAS_LIMITS.looksChars, true);
  // 남의 트리와 없는 트리
  await assert.rejects(() => service.write({ subjectId: 'someone-else', body: { treeId: TREE, extras: { lookCells: { set: { paper: 'a' } } } } }), refused(403, 'tree_not_owner'));
  await assert.rejects(() => put({ lookCells: { set: { paper: 'a' } } }, 'treeNone3376'), refused(403, 'tree_not_owner'));
  // 서버만 적는 칸(keptOrder)과 날짜 메모지는 칸만 바꿔도 그대로다. 읽을 때 keptOrder 는 나가지 않는다
  await extrasRepo.save({ productId: PRODUCT, subjectId: 'owner-cells', treeId: TREE, extras: { skin: 'mind', extra: { looks: { paper: 'a', keptOrder: { ids: [A, B], from: [A] }, dayNotes: NOTES }, moments: { [A]: { memo: '메모' } } } } });
  const seen = await cells({ paper: 'b', inherited: { constructor: 1 }, 'mv constructor': SKY, 'mv toString': null }, { 'mv constructor': null });
  assert.deepEqual(seen, { paper: 'b', inherited: { constructor: 1 }, mv: { constructor: SKY }, dayNotes: NOTES });
  const row = await raw(); assert.deepEqual([row.looks.keptOrder, row.skin, row.moments[A].memo], [{ ids: [A, B], from: [A] }, 'mind', '메모'], '다른 칸과 다른 값은 그대로다');
});

test('#3376 칸만 바꾸기: 저장 주소에서도 주인만 쓰고(비로그인 401 · 남 403 · 다른 출처 403), 두 기기의 칸이 모두 남는다', async (t) => {
  const server = await startV5Server({ root: fileURLToPath(new URL('../public', import.meta.url)) });
  t.after(() => server.close());
  const as = (who, origin = server.origin) => ({ 'content-type': 'application/json', ...(who ? { cookie: 'lt5test=' + who } : {}), ...(origin ? { origin } : {}) });
  const made = await fetch(server.origin + '/api/workspace', { method: 'PUT', headers: as('subject-a'), body: JSON.stringify({ state: cellsState(), expectedRevision: 0, clientKey: 'cells-http', expectedSubject: 'subject-a' }) });
  assert.equal(made.status, 200);
  const put = (headers, lookCells, more = {}) => fetch(server.origin + '/api/v5/tree-extras', { method: 'PUT', headers, body: JSON.stringify({ treeId: TREE, extras: { ...more, lookCells } }) });
  const cell = { set: { [`mv ${A}`]: SKY } };
  assert.equal((await put(as(''), cell)).status, 401);
  assert.equal((await put(as('subject-b'), cell)).status, 403);
  assert.equal((await put(as('subject-a', 'https://evil.test'), cell)).status, 403);
  assert.equal((await put(as('subject-a', ''), cell)).status, 403);
  assert.equal((await put(as('subject-a'), cell, { looks: { paper: 'a' } })).status, 400);
  assert.equal((await put(as('subject-a'), { set: { dayNotes: NOTES } })).status, 400);
  assert.equal(await server.extrasRepo.get({ productId: PRODUCT, subjectId: 'subject-a', treeId: TREE }), null);
  // 두 기기: 서로의 것을 모르는 채 다른 칸을 보낸다. 늦게 닿은 쪽이 먼저 닿은 칸을 없애지 않는다
  const first = await put(as('subject-a'), cell), second = await put(as('subject-a'), { set: { [`mv ${B}`]: HEART, seeOrder: 'day' } });
  assert.deepEqual([first.status, second.status], [200, 200]);
  assert.deepEqual((await second.json()).extras.looks, { mv: { [A]: SKY, [B]: HEART }, seeOrder: 'day' });
  // 옛 값: 그사이 바뀐 칸은 그대로 두고 200 으로 지금 값을 알려 준다
  const stale = await put(as('subject-a'), { set: { [`mv ${B}`]: SKY, paper: 'pink' }, was: { [`mv ${B}`]: null } });
  assert.equal(stale.status, 200);
  assert.deepEqual((await stale.json()).extras.looks, { mv: { [A]: SKY, [B]: HEART }, seeOrder: 'day', paper: 'pink' });
  const read = await (await fetch(server.origin + '/api/v5/tree-extras?treeId=' + TREE, { headers: as('subject-a') })).json();
  assert.deepEqual(read.extras.looks, { mv: { [A]: SKY, [B]: HEART }, seeOrder: 'day', paper: 'pink' });
});
