// #3113: 메모리 저장소와 PostgreSQL 저장소가 같은 순간 값 옮김을 낸다.
// LOVETREE_TEST_DATABASE_URL 이 없으면 건너뛴다. 운영 데이터베이스는 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : 'isolated PostgreSQL test database is not configured';
const PRODUCT = 'lovetree';
const CLOCK = '2026-12-01T00:00:00.000Z';
const LATER = '2026-12-02T00:00:00.000Z';
const FROM = 'treeFrom3113';
const DEST = 'treeDest3113';
const ROOT = 'rootFrom3113';
const OTHER = 'rootDest3113';
const MOMENT = 'momentMove11';

function moment(id, parentId, createdAt = CLOCK, note = '한마디') {
  return { id, parentId, links: [], createdAt, title: id, note, emotion: '설렘', date: '2026-12-01', relation: parentId ? '이어' : '', url: '' };
}
function tree(id, moments, updatedAt = CLOCK) {
  return { id, subject: '가', title: id, openView: 'tree', coverMomentId: '', coverDesign: '', inbox: false, createdAt: CLOCK, updatedAt, moments };
}
function initial() {
  return { version: 1, trees: [tree(FROM, [moment(ROOT, null), moment(MOMENT, ROOT)]), tree(DEST, [moment(OTHER, null)])], prefs: {} };
}
function moved() {
  return {
    version: 1,
    trees: [
      tree(FROM, [moment(ROOT, null)], LATER),
      tree(DEST, [moment(OTHER, null), moment(MOMENT, OTHER)], LATER)
    ],
    prefs: {}
  };
}

function quiet(row) {
  if (!row) return null;
  const copy = structuredClone(row);
  delete copy.updatedAt;
  delete copy.treeId;
  return copy;
}

async function run(repo, extras, subjectId) {
  const service = createWorkspaceService({ repo, productId: PRODUCT, treeExtras: extras });
  const who = { productId: PRODUCT, subjectId };
  await service.write(who, { state: initial(), expectedRevision: 0, clientKey: 'boot-' + subjectId });
  await extras.save({
    productId: PRODUCT, subjectId, treeId: FROM,
    extras: {
      skin: 'book', memoOpen: false, stayMomentKey: MOMENT,
      extra: {
        looks: { shown: [MOMENT], board: { spots: { [MOMENT]: [4, 5, 6] } } },
        loose: [{ memoKey: 'loose1', text: '떼어 둔 글', from: MOMENT }],
        moments: { [MOMENT]: { memo: '비밀 메모', shape: '별', start: 1.25, hit: 2, end: 3.5 } }
      }
    }
  });
  await extras.save({
    productId: PRODUCT, subjectId, treeId: DEST,
    extras: { skin: 'mind', memoOpen: true, extra: { moments: { [MOMENT]: { memo: '이미 있음', shape: '물방울' } } } }
  });
  await service.write(who, { state: moved(), expectedRevision: 1, clientKey: 'move-' + subjectId });
  const afterMove = {
    source: quiet(await extras.get({ ...who, treeId: FROM })),
    target: quiet(await extras.get({ ...who, treeId: DEST }))
  };
  const stale = initial();
  stale.trees[0].moments[0].note = '늦은 기기';
  await assert.rejects(
    () => service.write(who, { state: stale, expectedRevision: 1, clientKey: 'stale-' + subjectId }),
    (error) => error.code === 'revision_conflict'
  );
  const afterReject = {
    source: quiet(await extras.get({ ...who, treeId: FROM })),
    target: quiet(await extras.get({ ...who, treeId: DEST }))
  };
  return { afterMove, afterReject };
}

test('메모리와 PostgreSQL 이 같은 옮김 결과를 낸다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 4 });
  try {
    await applySchema(pool);
    const subjectId = 'mv' + randomUUID().replaceAll('-', '').slice(0, 12);
    const memory = await run(createMemoryWorkspaceRepo(), createMemoryV5TreeExtrasRepo(), subjectId);
    const postgres = await run(createWorkspaceRepo(pool), createV5TreeExtrasRepo(pool), subjectId);
    assert.deepEqual(postgres, memory);
    assert.equal(memory.afterMove.target.moments[MOMENT].memo, '이미 있음');
    assert.equal(memory.afterMove.source.moments[MOMENT], undefined);
    assert.equal(memory.afterMove.source.loose.filter((item) => item.text === '비밀 메모' && item.from === MOMENT).length, 1);
    assert.deepEqual(memory.afterMove.source.looks.board.spots[MOMENT], [4, 5, 6]);
    assert.equal(memory.afterMove.source.stayMomentKey, MOMENT);
    assert.equal(memory.afterMove.source.loose[0].from, MOMENT);
    assert.equal(memory.afterMove.target.memoOpen, true);
    assert.equal(memory.afterMove.target.skin, 'mind');
    assert.deepEqual(memory.afterReject, memory.afterMove);
  } finally {
    await pool.end();
  }
});

test('표가 없어도 작업 기록 저장은 성공한다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const subjectId = 'mt' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    await applySchema(pool);
    const service = createWorkspaceService({
      repo: createWorkspaceRepo(pool), productId: PRODUCT, treeExtras: createV5TreeExtrasRepo(pool)
    });
    const who = { productId: PRODUCT, subjectId };
    await service.write(who, { state: initial(), expectedRevision: 0, clientKey: 'boot-' + subjectId });
    await pool.query('DROP TABLE lovetree_v5_tree_extras');
    const saved = await service.write(who, { state: moved(), expectedRevision: 1, clientKey: 'move-' + subjectId });
    assert.equal(saved.revision, 2);
    const loaded = await service.read(who);
    assert.equal(loaded.state.trees.find((tree) => tree.id === DEST).moments.some((item) => item.id === MOMENT), true);
  } finally {
    await applySchema(pool);
    await pool.end();
  }
});
