// 꾸미기의 칸만 바꾸기(#3376): 메모리 저장소와 PostgreSQL 저장소가 같은 결과를 내고, 같은 때 들어온 저장이 모두 남는다.
// LOVETREE_TEST_DATABASE_URL 이 없으면 건너뛴다. 운영 데이터베이스는 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { A, HEART, NOTES, SKY, cellsScenario, cellsTogether, cellsWorld, checkCells } from './helpers/look-cells-scenario.mjs';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : 'isolated PostgreSQL test database is not configured';
const subject = () => 'lc' + randomUUID().replaceAll('-', '').slice(0, 12);

test('#3376 칸만 바꾸기: 메모리와 PostgreSQL 이 같은 결과를 낸다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 4 });
  try {
    await applySchema(pool);
    const subjectId = subject();
    const memory = await cellsScenario(await cellsWorld({ workspaceRepo: createMemoryWorkspaceRepo(), extrasRepo: createMemoryV5TreeExtrasRepo(), subjectId }));
    const postgres = await cellsScenario(await cellsWorld({ workspaceRepo: createWorkspaceRepo(pool), extrasRepo: createV5TreeExtrasRepo(pool), subjectId }));
    checkCells(postgres);
    assert.deepEqual(postgres, memory);
  } finally {
    await pool.end();
  }
});

test('#3376 칸만 바꾸기: PostgreSQL 에서 같은 때 들어온 저장 넷이 모두 남는다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 6 });
  try {
    await applySchema(pool);
    const world = await cellsWorld({ workspaceRepo: createWorkspaceRepo(pool), extrasRepo: createV5TreeExtrasRepo(pool), subjectId: subject() });
    await world.whole({ memoView: 'stick' }); await world.whole({ dayNotes: NOTES });
    for (let round = 1; round <= 8; round += 1) await cellsTogether(world, round);
    // 같은 때의 옛 값과 방금 고른 값: 옛 값은 서버의 칸이 그대로일 때만 들어가므로, 끝에는 언제나 방금 고른 값이다
    const cell = `mv ${A}`; await world.cells({ [cell]: SKY });
    for (let round = 1; round <= 8; round += 1) {
      await Promise.all([world.cells({ [cell]: HEART }), world.cells({ [cell]: ['letter', 'old' + round] }, { [cell]: SKY })]);
      assert.deepEqual((await world.looks()).mv[A], HEART, round + '번째');
      await world.cells({ [cell]: SKY });
    }
  } finally {
    await pool.end();
  }
});
