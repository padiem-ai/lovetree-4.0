import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createV5PlaysRepo, V5_PLAYS_TABLE } from '../server/db/v5-plays-postgres.js';
import { ACCOUNT_USER_TABLES, createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

// #2884 ①단계 러브트리 5 혼자 놀이 기록 표(lovetree_v5_plays): 마이그레이션 재실행·되돌리기·다시 적용,
// 실제 PostgreSQL 저장소 SQL(멱등·심기·목록·상한·30일 정리·트리 삭제), 탈퇴 때 지우기.
const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : 'isolated PostgreSQL test database is not configured';
const MIGRATION = new URL('../server/db/migrations/v5-plays-261218.sql', import.meta.url);
const ROLLBACK = new URL('../server/db/rollbacks/v5-plays-261218-rollback.sql', import.meta.url);

const play = (over = {}) => ({
  playId: randomUUID().replaceAll('-', '').slice(0, 16), clientKey: 'k-' + randomUUID(), treeId: null,
  game: 'laugh', version: 1, mode: '중계', result: '끝까지 참았다!', score: null, big: null, custom: false,
  turns: [{ at: 0, choice: '참았다' }], ...over
});

test('#2884 ① 놀이 기록 마이그레이션: 두 번 적용해도 같고, 제약이 맞으며, 되돌린 뒤 다시 적용된다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'v5plays_' + randomUUID().replaceAll('-', '');
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    const migration = await readFile(MIGRATION, 'utf8'), rollback = await readFile(ROLLBACK, 'utf8');
    await client.query(migration);
    await client.query(migration);
    const columns = await client.query(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'lovetree_v5_plays' ORDER BY ordinal_position`, [schema]);
    assert.deepEqual(columns.rows.map((row) => [row.column_name, row.data_type, row.is_nullable]), [
      ['product_id', 'text', 'NO'], ['play_id', 'text', 'NO'], ['subject_id', 'text', 'NO'], ['client_key', 'text', 'NO'],
      ['tree_id', 'text', 'YES'], ['game_id', 'text', 'NO'], ['game_version', 'integer', 'NO'], ['mode', 'text', 'NO'],
      ['result', 'text', 'NO'], ['score', 'integer', 'YES'], ['big', 'integer', 'YES'], ['custom', 'boolean', 'NO'],
      ['turns', 'jsonb', 'NO'], ['created_at', 'timestamp with time zone', 'NO']
    ]);
    assert.equal(columns.rows.some((row) => /name|email|phone/.test(row.column_name)), false, '실명·연락처 칸은 없다');
    const insert = `INSERT INTO lovetree_v5_plays
      (product_id, play_id, subject_id, client_key, tree_id, game_id, game_version, mode, result, score, big, custom, turns)
      VALUES ('t', $1, 'alice', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`;
    const put = (over = {}) => client.query(insert, [
      over.playId ?? 'play000000000001', over.clientKey ?? 'key-1', over.treeId ?? null, over.game ?? 'laugh',
      over.version ?? 1, over.mode ?? '중계', over.result ?? '끝까지 참았다!', over.score ?? null, over.big ?? null,
      over.custom ?? false, JSON.stringify(over.turns ?? [{ at: 0, choice: '참았다' }])
    ]);
    const rejected = async (run, code) => {
      await client.query('SAVEPOINT c');
      await assert.rejects(run(), (error) => error.code === code);
      await client.query('ROLLBACK TO SAVEPOINT c');
    };
    await put();
    await rejected(() => put(), '23505');
    await rejected(() => put({ playId: 'play000000000002', clientKey: 'key-2', result: '가'.repeat(61) }), '23514');
    await rejected(() => put({ playId: 'play000000000003', clientKey: 'key-3', turns: Array.from({ length: 61 }, (_, i) => ({ at: i, choice: '참았다' })) }), '23514');
    await rejected(() => put({ playId: 'play000000000004', clientKey: 'key-4', turns: Array.from({ length: 60 }, (_, i) => ({ at: i, choice: '가'.repeat(60), note: '나'.repeat(44), label: '다'.repeat(20) })) }), '23514');
    await rejected(() => put({ playId: 'play000000000005', clientKey: 'key-5', game: 'DUEL!' }), '23514');
    await rejected(() => put({ playId: 'play000000000006', clientKey: 'key-6', big: 100 }), '23514');
    await rejected(() => put({ playId: 'play000000000007', clientKey: 'key-7', treeId: 'x'.repeat(81) }), '23514');
    // 되돌리기: 표가 사라지고, 다시 적용하면 빈 표로 돌아온다.
    await client.query(rollback);
    assert.equal((await client.query('SELECT to_regclass($1) AS t', [schema + '.lovetree_v5_plays'])).rows[0].t, null);
    await client.query(migration);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM lovetree_v5_plays')).rows[0].n, 0);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }
});

test('#2884 ① 놀이 기록 저장소(실제 SQL): 멱등·심기·본인 것만·상한·30일 정리·트리 삭제를 표 그대로 확인한다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'v5play-' + randomUUID().slice(0, 8);
  const repo = createV5PlaysRepo(pool);
  const owner = 'alice-' + productId, other = 'bob-' + productId;
  try {
    await applySchema(pool);
    await pool.query(await readFile(MIGRATION, 'utf8'));

    // 1) 저장 → 같은 clientKey 로 다시 보내면 새 줄이 없고 같은 판(처음 결과 그대로)을 돌려준다.
    const first = await repo.save({ productId, subjectId: owner, play: play({ playId: 'play000000000101', clientKey: 'c1' }) });
    assert.equal(first.created, true);
    assert.equal(first.missing, false);
    assert.deepEqual(Object.keys(first.play).sort(), ['big', 'createdAt', 'custom', 'game', 'mode', 'playId', 'result', 'score', 'treeId', 'turns', 'version']);
    assert.equal(first.play.treeId, null);
    const again = await repo.save({ productId, subjectId: owner, play: play({ playId: 'play000000000999', clientKey: 'c1', result: '다른 결과' }) });
    assert.equal(again.created, false);
    assert.equal(again.play.playId, 'play000000000101');
    assert.equal(again.play.result, '끝까지 참았다!', '다른 내용은 무시한다');
    assert.equal((await repo.list({ productId, subjectId: owner })).length, 1, '같은 clientKey 는 한 줄');
    assert.equal((await repo.list({ productId, subjectId: owner }))[0].clientKey, 'c1', '#2896: 목록에는 이어 심을 clientKey 가 실린다');

    // 2) 처음 안 심은 판에 나중에 treeId 가 오면 그것만 붙는다(결과를 트리로 심을 때).
    const bound = await repo.save({ productId, subjectId: owner, play: play({ playId: 'play000000000999', clientKey: 'c1', treeId: 'tree-1' }) });
    assert.equal(bound.created, false);
    assert.equal(bound.play.treeId, 'tree-1');
    assert.equal(bound.play.result, '끝까지 참았다!');
    assert.deepEqual((await repo.list({ productId, subjectId: owner, treeId: 'tree-1' })).map((p) => p.playId), ['play000000000101']);

    // 3) 다른 판들: 안 심은 판 하나 + 다른 트리에 심은 판 하나. 본인 것만 보이고 treeId·limit 가 먹는다.
    await repo.save({ productId, subjectId: owner, play: play({ playId: 'play000000000102', clientKey: 'c2' }) });
    await repo.save({ productId, subjectId: owner, play: play({ playId: 'play000000000103', clientKey: 'c3', treeId: 'tree-2', game: 'v', result: '정답 3 / 5', score: 3 }) });
    await repo.save({ productId, subjectId: other, play: play({ playId: 'play000000000201', clientKey: 'c1', treeId: 'tree-other' }) });
    assert.equal((await repo.list({ productId, subjectId: owner })).length, 3);
    assert.equal((await repo.list({ productId, subjectId: owner, limit: 2 })).length, 2);
    assert.equal((await repo.list({ productId, subjectId: other })).length, 1, '다른 사람의 같은 clientKey 는 다른 줄이다');
    assert.equal((await repo.list({ productId, subjectId: owner, treeId: 'tree-2' }))[0].score, 3);

    // 4) 안 심은 판 상한: 최근 3개만 남기면 가장 오래된 두 개가 지워진다.
    const carol = 'carol-' + productId;
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5'].map((suffix, i) => 'trim' + suffix + '00000000000'.slice(suffix.length));
    for (const [i, playId] of ids.entries()) await repo.save({ productId, subjectId: carol, play: play({ playId, clientKey: 'tc' + i }) });
    for (const [i, playId] of ids.entries()) {
      await pool.query(`UPDATE lovetree_v5_plays SET created_at = now() - ($3::int * interval '1 minute')
                         WHERE product_id = $1 AND subject_id = $2 AND play_id = $4`, [productId, carol, ids.length - i, playId]);
    }
    assert.equal(await repo.trimUnplanted({ productId, subjectId: carol, keep: 3 }), 2);
    assert.deepEqual((await repo.list({ productId, subjectId: carol })).map((p) => p.playId).sort(), ids.slice(2).sort());

    // 5) 30일 정리: 안 심은 판만 지난다. 심은 판은 40일이 지나도 남는다.
    const dave = 'dave-' + productId;
    await repo.save({ productId, subjectId: dave, play: play({ playId: 'old-unplanted', clientKey: 'd1' }) });
    await repo.save({ productId, subjectId: dave, play: play({ playId: 'new-unplanted', clientKey: 'd2' }) });
    await repo.save({ productId, subjectId: dave, play: play({ playId: 'old-planted', clientKey: 'd3', treeId: 'tree-old' }) });
    await pool.query(`UPDATE lovetree_v5_plays SET created_at = now() - interval '31 days' WHERE product_id = $1 AND play_id = 'old-unplanted'`, [productId]);
    await pool.query(`UPDATE lovetree_v5_plays SET created_at = now() - interval '1 day' WHERE product_id = $1 AND play_id = 'new-unplanted'`, [productId]);
    await pool.query(`UPDATE lovetree_v5_plays SET created_at = now() - interval '40 days' WHERE product_id = $1 AND play_id = 'old-planted'`, [productId]);
    const pruned = await repo.pruneUnplanted({ days: 30 });
    assert.ok(pruned >= 1, '오래된 안 심은 판을 지웠다: ' + pruned);
    assert.deepEqual((await repo.list({ productId, subjectId: dave })).map((p) => p.playId).sort(), ['new-unplanted', 'old-planted']);

    // 6) 트리 삭제 훅: 워크스페이스에 없는 트리의 판만 지운다. 안 심은 판은 남는다.
    assert.equal(await repo.hasPlanted({ productId, subjectId: owner }), true);
    assert.equal(await repo.deleteForMissingTrees({ productId, subjectId: owner, treeIds: ['tree-2'] }), 1);
    assert.deepEqual((await repo.list({ productId, subjectId: owner })).map((p) => p.playId).sort(), ['play000000000102', 'play000000000103']);
    assert.equal(await repo.deleteForMissingTrees({ productId, subjectId: owner, treeIds: [] }), 1, '트리가 하나도 없으면 심은 판을 모두 지운다');
    assert.equal(await repo.hasPlanted({ productId, subjectId: owner }), false);
    assert.deepEqual((await repo.list({ productId, subjectId: owner })).map((p) => p.playId), ['play000000000102'], '안 심은 판은 남는다');
    assert.equal((await repo.list({ productId, subjectId: other })).length, 1, '다른 사람의 판은 그대로다');
  } finally {
    await pool.query('DELETE FROM lovetree_v5_plays WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

test('#2884 ① 놀이 기록 저장소: 표가 아직 없으면 읽기는 빈 목록, 쓰기는 missing 으로 알린다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'nov5plays_' + randomUUID().replaceAll('-', '');
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    const fake = { query: (...args) => client.query(...args) };
    const repo = createV5PlaysRepo(fake);
    assert.deepEqual(await repo.list({ productId: 't', subjectId: 'alice' }), []);
    const saved = await repo.save({ productId: 't', subjectId: 'alice', play: play({ clientKey: 'missing-1' }) });
    assert.deepEqual([saved.missing, saved.play], [true, null]);
    assert.equal(await repo.pruneUnplanted({ days: 30 }), 0);
    assert.equal(await repo.trimUnplanted({ productId: 't', subjectId: 'alice', keep: 100 }), 0);
    assert.equal(await repo.deleteForMissingTrees({ productId: 't', subjectId: 'alice', treeIds: [] }), 0);
    assert.equal(await repo.hasPlanted({ productId: 't', subjectId: 'alice' }), false);
  } finally {
    await client.query('RESET search_path');
    client.release();
    await pool.end();
  }
});

test('#2884 ① 탈퇴: 계정 삭제 표 목록에 한 줄이 있고, 실제 SQL 탈퇴가 이 사람의 판만 지운다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'v5del-' + randomUUID().slice(0, 8);
  const leaver = 'leaver-' + productId, bystander = 'bystander-' + productId;
  try {
    await applySchema(pool);
    assert.ok(ACCOUNT_USER_TABLES.some((entry) => entry.table === V5_PLAYS_TABLE && entry.where === 'subject_id = $2'),
      'ACCOUNT_USER_TABLES 에 lovetree_v5_plays 한 줄이 있다');
    const repo = createV5PlaysRepo(pool);
    await repo.save({ productId, subjectId: leaver, play: play({ clientKey: 'l1', treeId: 'tree-l' }) });
    await repo.save({ productId, subjectId: leaver, play: play({ clientKey: 'l2' }) });
    await repo.save({ productId, subjectId: bystander, play: play({ clientKey: 'b1', treeId: 'tree-b' }) });
    const accounts = createAccountRepo(pool);
    const out = await accounts.deleteAll({ productId, subjectId: leaver, subjectHash: subjectHash(leaver) });
    assert.equal(out.deleted, true);
    assert.equal(out.tables[V5_PLAYS_TABLE], 2, '이 사람의 판 두 줄을 지운다');
    assert.deepEqual(await repo.list({ productId, subjectId: leaver }), []);
    assert.equal((await repo.list({ productId, subjectId: bystander })).length, 1, '다른 사람의 판은 남는다');
  } finally {
    await pool.query('DELETE FROM lovetree_v5_plays WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_deletions WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});
