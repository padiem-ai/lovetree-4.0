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
import { createV5TreeExtrasService } from '../server/v5-tree-extras-service.js';
import { createV5PlaysRepo } from '../server/db/v5-plays-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';
import { createMemoryV5PlaysRepo } from '../server/testing/memory-v5-play-repo.js';
import { TREE, VALUES, keptScenario, keptServer } from './helpers/kept-values-scenario.mjs';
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
        looks: { shown: [MOMENT], board: { spots: { [MOMENT]: [4, 5, 6] } }, mv: { [MOMENT]: ['tv', 'retro'], other: ['stick', ''] } },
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
    assert.deepEqual(memory.afterMove.target.looks.mv?.[MOMENT], ['tv', 'retro'], '속마음 모양도 따라간다');
    assert.equal(memory.afterMove.source.looks.mv?.[MOMENT], undefined, '원래 트리에는 그 순간의 속마음 모양이 없다');
    assert.deepEqual(memory.afterMove.source.looks.mv?.other, ['stick', ''], '다른 순간의 속마음 모양은 그대로다');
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

test('더 담은 때는 jsonb 안에만 있고 표의 칸은 그대로다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const subjectId = 'put' + randomUUID().replaceAll('-', '').slice(0, 12);
  const treeId = 'treePut3063';
  const momentId = 'momentPut01';
  const childId = 'momentPut02';
  const clock = '2026-12-22T00:00:00.000Z';
  const oldClock = '2025-06-01T00:00:00.000Z';
  const now = Date.parse(clock);
  const momentRow = (id, parentId, createdAt = clock) => ({
    id, parentId, links: [], createdAt, title: id, note: '한마디', emotion: '설렘', date: '2026-12-22', relation: parentId ? '이어' : '', url: ''
  });
  try {
    await applySchema(pool);
    const workspaceRepo = createWorkspaceRepo(pool);
    const extrasRepo = createV5TreeExtrasRepo(pool);
    const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT, treeExtras: extrasRepo });
    await workspace.write({ productId: PRODUCT, subjectId }, {
      state: {
        version: 1,
        trees: [{
          id: treeId, subject: '가', title: '담은 때', openView: 'tree', coverMomentId: '',
          createdAt: clock, updatedAt: clock, moments: [momentRow(momentId, null), momentRow(childId, momentId, oldClock)]
        }],
        prefs: {}
      },
      expectedRevision: 0,
      clientKey: 'put-pg-' + subjectId
    });
    const service = createV5TreeExtrasService({ repo: extrasRepo, workspaceRepo, productId: PRODUCT, now: () => now });
    const saved = await service.write({
      subjectId, body: { treeId, extras: { moments: { [momentId]: { shape: '하트' }, [childId]: { shape: '별' } } } }
    });
    assert.equal(saved.moments[momentId].put, Date.parse(clock));
    assert.equal(saved.moments[childId].put, Date.parse(oldClock));
    assert.notEqual(saved.moments[childId].put, now);
    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_v5_tree_extras' ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map((row) => row.column_name), [
      'product_id', 'subject_id', 'tree_id', 'skin', 'genre', 'memo_open', 'memo_take',
      'anniversary_date', 'stay_moment_key', 'extra', 'updated_at'
    ]);
    const raw = await pool.query(
      'SELECT extra FROM lovetree_v5_tree_extras WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3',
      [PRODUCT, subjectId, treeId]
    );
    assert.equal(raw.rows[0].extra.moments[momentId].put, Date.parse(clock));
    assert.equal(raw.rows[0].extra.moments[childId].put, Date.parse(oldClock));
    const again = await service.write({
      subjectId, body: { treeId, extras: { moments: { [momentId]: { memo: '메모' } } } }
    });
    assert.equal(again.moments[momentId].put, Date.parse(clock));
    assert.equal(again.moments[childId].put, Date.parse(oldClock));
    assert.equal(again.moments[momentId].memo, '메모');
  } finally {
    await pool.query('DELETE FROM lovetree_workspaces WHERE product_id = $1 AND subject_id = $2', [PRODUCT, subjectId]).catch(() => {});
    await pool.end();
  }
});

test('#3115 최근 삭제에 있는 동안 값을 지키는 흐름이 메모리와 PostgreSQL 에서 같고, 읽은 뒤에 끝난 저장의 값은 건드리지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 4 }), tag = randomUUID().replaceAll('-', '').slice(0, 10), owner = 'kp' + tag, other = 'kq' + tag, third = 'kr' + tag;
  const repo = createWorkspaceRepo(pool), extras = createV5TreeExtrasRepo(pool), plays = createV5PlaysRepo(pool);
  try {
    await applySchema(pool);
    const memory = await keptScenario({ repo: createMemoryWorkspaceRepo(), extras: createMemoryV5TreeExtrasRepo(), plays: createMemoryV5PlaysRepo(), owner }, other);
    assert.deepEqual(await keptScenario({ repo, extras, plays, owner }, other), memory);
    const s = keptServer({ repo, extras, plays, owner: third }); await s.save(TREE()); await s.write(VALUES());
    const keptPlay = await s.keep('play-a');
    // 같은 줄을 두 화면이 함께 저장해도 서로의 칸이 남는다
    await Promise.all([1, 2, 3, 4].map((n) => s.write({ moments: { ['mo' + n]: { memo: '함께 ' + n } } }))); const now = await s.read(); assert.deepEqual([1, 2, 3, 4].map((n) => now.moments['mo' + n].memo), ['함께 1', '함께 2', '함께 3', '함께 4']);
    // 옛 문서를 보고 돈 정리는 건너뛴다
    const who = { productId: PRODUCT, subjectId: third }; assert.equal(await extras.deleteForMissingTrees({ ...who, treeIds: [], revision: 999 }), 0); assert.equal(await plays.deleteForMissingTrees({ ...who, treeIds: [], revision: 999 }), 0); assert.equal(await extras.dropValues({ ...who, treeId: 'keptTree', momentIds: ['mo1'], revision: 999 }), 0); assert.ok((await s.raw()).moments.mo1);
    // 최근 삭제에 있는 트리의 판은 공개로 두었어도 공개 목록에 나오지 않는다
    const publicIds = async () => (await s.playService.listPublic({ viewerSubjectId: 'guest' })).plays.map((play) => play.playId);
    assert.equal((await publicIds()).includes(keptPlay.play.playId), true);
    await s.drop('keptTree'); assert.equal((await publicIds()).includes(keptPlay.play.playId), false); assert.ok(await s.raw()); assert.deepEqual(await s.played(), ['play-a keptTree']);
    // 삭제해 둔 채 탈퇴하면 지키던 값도 모두 없어진다
    assert.equal((await createAccountRepo(pool).deleteAll({ ...who, subjectHash: subjectHash(third) })).deleted, true); assert.equal(await s.raw(), null); assert.deepEqual(await s.played(), []);
  } finally {
    for (const subjectId of [owner, other, third]) { await pool.query('DELETE FROM lovetree_v5_plays WHERE product_id = $1 AND subject_id = $2', [PRODUCT, subjectId]).catch(() => {}); await pool.query('DELETE FROM lovetree_workspaces WHERE product_id = $1 AND subject_id = $2', [PRODUCT, subjectId]).catch(() => {}); }
    await pool.end();
  }
});
