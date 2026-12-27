// #3376 [다른 마음]: 순간의 값에 낱말(feel)을 색(shape)과 함께 둔다. 새 표나 칸은 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createV5TreeExtrasService } from '../server/v5-tree-extras-service.js';
import { createTree } from '../public/v41/domain.mjs';

const productId = 'lovetree', who = { productId, subjectId: 'owner' };
async function setup() {
  const workspaceRepo = createMemoryWorkspaceRepo(), service = createWorkspaceService({ repo: workspaceRepo, productId }), extras = createV5TreeExtrasService({ repo: createMemoryV5TreeExtrasRepo(), workspaceRepo, productId });
  const tree = createTree({ title: '트리', subject: '가', note: '한마디', emotion: '설렘', date: '2026-12-01', url: '' }, '2026-12-01T00:00:00.000Z');
  await service.write(who, { state: { version: 1, trees: [tree], prefs: {} }, expectedRevision: 0, clientKey: 'a' });
  const id = tree.moments[0].id, write = async (row) => { await extras.write({ subjectId: who.subjectId, body: { treeId: tree.id, extras: { moments: { [id]: row } } } }); return read(); };
  const read = async () => { const got = await extras.readOwn({ subjectId: who.subjectId, treeId: tree.id }); return (got.extras || got).moments[id]; };
  return { write, read };
}

test('#3376 다른 마음: 색과 낱말이 함께 남고, 낱말은 여덟 자까지이며 태그가 될 글자를 뺀다', async () => {
  const { write } = await setup();
  let m = await write({ shape: '마음', feel: '분노' }); assert.deepEqual([m.shape, m.feel], ['마음', '분노']);
  m = await write({ shape: '멋짐', feel: '몰입' }); assert.deepEqual([m.shape, m.feel], ['멋짐', '몰입']);
  m = await write({ shape: '마음', feel: '<b>아주아주길게적은마음' }); assert.ok([...m.feel].length <= 8 && !/[<>]/.test(m.feel), m.feel);
  await assert.rejects(write({ shape: '없는색' }), { status: 400 }); await assert.rejects(write({ feel: 3 }), { status: 400 });
});

test('#3376 다른 마음: 낱말을 모르는 화면이 색만 바꾸면 앞 낱말은 남지 않고, 색이 그대로인 저장은 낱말을 지키며, 색을 풀면 낱말도 없다', async () => {
  const { write } = await setup(); await write({ shape: '별', feel: '희열' });
  let m = await write({ shape: '별', memo: '한 줄' }); assert.deepEqual([m.shape, m.feel, m.memo], ['별', '희열', '한 줄']);
  m = await write({ memo: '두 줄' }); assert.equal(m.feel, '희열');
  m = await write({ shape: '하트' }); assert.deepEqual([m.shape, 'feel' in m], ['하트', false]);
  await write({ shape: '별', feel: '희열' }); m = await write({ shape: '별', feel: '' }); assert.deepEqual([m.shape, 'feel' in m], ['별', false], '같은 색으로 돌리면 낱말만 빠진다');
  await write({ shape: '마음', feel: '공포' }); m = await write({ shape: '' }); assert.equal('feel' in m, false);
});
