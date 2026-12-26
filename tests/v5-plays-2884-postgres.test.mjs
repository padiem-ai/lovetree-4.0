import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createV5PlaysRepo, V5_PLAYS_TABLE } from '../server/db/v5-plays-postgres.js';
import { createV5TreeExtrasRepo, V5_TREE_EXTRAS_TABLE } from '../server/db/v5-tree-extras-postgres.js';
import { createV5PlayCountsRepo, V5_PLAY_COUNTS_TABLE } from '../server/db/v5-play-counts-postgres.js';
import { createV5RoomsRepo, V5_ROOMS_TABLE } from '../server/db/v5-rooms-postgres.js';
import { createV5ShareStateRepo, V5_SHARE_STATE_TABLE } from '../server/db/v5-share-state-postgres.js';
import { ACCOUNT_USER_TABLES, createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

// #2884 ①단계 러브트리 5 혼자 놀이 기록 표(lovetree_v5_plays): 마이그레이션 재실행·되돌리기·다시 적용,
// 실제 PostgreSQL 저장소 SQL(멱등·심기·목록·상한·30일 정리·트리 삭제), 탈퇴 때 지우기.
const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : 'isolated PostgreSQL test database is not configured';
const MIGRATION = new URL('../server/db/migrations/v5-plays-261218.sql', import.meta.url);
const ROLLBACK = new URL('../server/db/rollbacks/v5-plays-261218-rollback.sql', import.meta.url);
const EXTRAS_MIGRATION = new URL('../server/db/migrations/v5-tree-extras-261220.sql', import.meta.url);
const EXTRAS_ROLLBACK = new URL('../server/db/rollbacks/v5-tree-extras-261220-rollback.sql', import.meta.url);
const EXTRAS_PATH_MIGRATION = new URL('../server/db/migrations/v5-tree-extras-skin-path-261220.sql', import.meta.url);
const EXTRAS_PATH_ROLLBACK = new URL('../server/db/rollbacks/v5-tree-extras-skin-path-261220-rollback.sql', import.meta.url);
const EXTRAS_SCENES_MIGRATION = new URL('../server/db/migrations/v5-tree-extras-skin-scenes-261222.sql', import.meta.url);
const EXTRAS_SCENES_ROLLBACK = new URL('../server/db/rollbacks/v5-tree-extras-skin-scenes-261222-rollback.sql', import.meta.url);
const SOCIAL_MIGRATION = new URL('../server/db/migrations/v5-plays-share-v2-261220.sql', import.meta.url);
const SOCIAL_ROLLBACK = new URL('../server/db/rollbacks/v5-plays-share-v2-261220-rollback.sql', import.meta.url);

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
    await client.query(rollback); // 두 번 실행해도 안전하다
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
    assert.deepEqual(Object.keys(first.play).sort(), ['big', 'createdAt', 'custom', 'game', 'mode', 'playId', 'result', 'score', 'treeId', 'turns', 'version', 'visibility']);
    assert.equal(first.play.visibility, 'private', '#3021: 저장은 비공개 기본');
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

test('#3115 공개 놀이 목록(실제 SQL): 공개로 둔 판만 나오고 나만 보기·링크만은 나오지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'v5public-' + randomUUID().slice(0, 8);
  const otherProduct = productId + '-other';
  const repo = createV5PlaysRepo(pool);
  const owner = 'publ-' + productId;
  try {
    await applySchema(pool);
    const save = (playId, visibility, more = {}) => repo.save({ productId, subjectId: owner, play: play({ playId, clientKey: 'ck-' + playId, visibility, ...more }) });
    await save('playpublic000001', 'public');
    await save('playprivate00001', 'private');
    await save('playlink00000001', 'link');
    await save('playpublic000002', 'public', { treeId: 'tree-public' });
    await repo.save({ productId: otherProduct, subjectId: owner, play: play({ playId: 'playother0000001', clientKey: 'ck-other', visibility: 'public' }) });
    const rows = await repo.listPublic({ productId, limit: 30 });
    assert.deepEqual(rows.map((row) => row.playId).sort(), ['playpublic000001', 'playpublic000002'], '공개로 둔 판만 나온다');
    assert.equal(rows.every((row) => row.visibility === 'public' && row.subjectId === owner), true);
    assert.equal((await repo.listPublic({ productId, limit: 1 })).length, 1, 'limit 가 먹는다');
    // 공개 범위를 바꾸면 목록에서 빠진다.
    await repo.setVisibility({ productId, subjectId: owner, playId: 'playpublic000001', visibility: 'link' });
    assert.deepEqual((await repo.listPublic({ productId, limit: 30 })).map((row) => row.playId), ['playpublic000002']);
    await repo.setVisibility({ productId, subjectId: owner, playId: 'playprivate00001', visibility: 'public' });
    assert.deepEqual((await repo.listPublic({ productId, limit: 30 })).map((row) => row.playId).sort(), ['playprivate00001', 'playpublic000002']);
  } finally {
    await pool.query('DELETE FROM lovetree_v5_plays WHERE product_id = ANY($1::text[])', [[productId, otherProduct]]).catch(() => {});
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

// #3000 묶음 C: 5 전용 트리 값 표(lovetree_v5_tree_extras) — 마이그레이션 재실행·되돌리기·제약·외래키 CASCADE.
test('#3000 트리 전용 값 마이그레이션: 두 번 적용해도 같고 제약·외래키 CASCADE 가 맞으며 되돌린 뒤 다시 적용된다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'v5extras_' + randomUUID().replaceAll('-', '');
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    // 외래키 대상(운영 표는 schema.sql 이 만든다)만 최소로 둔다.
    await client.query('CREATE TABLE lovetree_workspaces (product_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, subject_id))');
    const migration = await readFile(EXTRAS_MIGRATION, 'utf8'), rollback = await readFile(EXTRAS_ROLLBACK, 'utf8');
    await client.query(migration);
    await client.query(migration);
    const columns = await client.query(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'lovetree_v5_tree_extras' ORDER BY ordinal_position`, [schema]);
    assert.deepEqual(columns.rows.map((row) => [row.column_name, row.data_type, row.is_nullable]), [
      ['product_id', 'text', 'NO'], ['subject_id', 'text', 'NO'], ['tree_id', 'text', 'NO'], ['skin', 'text', 'NO'], ['genre', 'text', 'NO'],
      ['memo_open', 'boolean', 'NO'], ['memo_take', 'boolean', 'NO'], ['anniversary_date', 'date', 'YES'], ['stay_moment_key', 'text', 'NO'],
      ['extra', 'jsonb', 'NO'], ['updated_at', 'timestamp with time zone', 'NO']
    ]);
    assert.equal(columns.rows.some((row) => /name|email|phone/.test(row.column_name)), false, '실명·연락처 칸은 없다');
    await client.query("INSERT INTO lovetree_workspaces (product_id, subject_id) VALUES ('t', 'alice'), ('t', 'bob')");
    const insert = `INSERT INTO lovetree_v5_tree_extras
      (product_id, subject_id, tree_id, skin, genre, memo_open, memo_take, anniversary_date, stay_moment_key, extra)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10::jsonb)`;
    const put = (over = {}) => client.query(insert, [
      over.productId ?? 't', over.subjectId ?? 'alice', over.treeId ?? 'tree-1', over.skin ?? '', over.genre ?? '',
      over.memoOpen ?? false, over.memoTake ?? false, over.anniversaryDate ?? null, over.stayMomentKey ?? '',
      JSON.stringify(over.extra ?? {})
    ]);
    const rejected = async (run, code) => {
      await client.query('SAVEPOINT c');
      await assert.rejects(run(), (error) => error.code === code);
      await client.query('ROLLBACK TO SAVEPOINT c');
    };
    await put({ skin: 'board', genre: 'night', memoOpen: true, memoTake: true, anniversaryDate: '2026-11-21', stayMomentKey: 'aaaaaaaaaaa', extra: { moments: { aaaaaaaaaaa: { shape: '하트' } } } });
    await rejected(() => put(), '23505');
    await rejected(() => put({ subjectId: 'ghost', treeId: 'tree-2' }), '23503');
    await rejected(() => put({ treeId: 'tree-3', skin: 'neon' }), '23514');
    await rejected(() => put({ treeId: 'tree-3', genre: 'pop' }), '23514');
    await rejected(() => put({ treeId: 'tree-3', memoOpen: false, memoTake: true }), '23514');
    await rejected(() => put({ treeId: 'tree-3', stayMomentKey: 'bad key' }), '23514');
    await rejected(() => put({ treeId: 'tree-3', anniversaryDate: '1899-12-31' }), '23514');
    await rejected(() => put({ treeId: 'bad tree' }), '23514');
    await rejected(() => put({ treeId: 'tree-3', extra: [] }), '23514');
    await rejected(() => put({ treeId: 'tree-3', extra: { big: 'a'.repeat(1048577) } }), '23514');
    // 외래키 CASCADE: 작업공간 줄을 지우면 그 주인의 전용 값도 함께 사라진다.
    await put({ subjectId: 'bob', treeId: 'tree-b' });
    await client.query("DELETE FROM lovetree_workspaces WHERE product_id = 't' AND subject_id = 'bob'");
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lovetree_v5_tree_extras WHERE product_id = 't' AND subject_id = 'bob'")).rows[0].n, 0);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lovetree_v5_tree_extras WHERE product_id = 't' AND subject_id = 'alice'")).rows[0].n, 1);
    // 되돌리기: 표가 사라지고, 다시 적용하면 빈 표로 돌아온다.
    await client.query(rollback);
    await client.query(rollback); // 두 번 실행해도 안전하다
    assert.equal((await client.query('SELECT to_regclass($1) AS t', [schema + '.lovetree_v5_tree_extras'])).rows[0].t, null);
    await client.query(migration);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM lovetree_v5_tree_extras')).rows[0].n, 0);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }
});

// #3000 묶음 C: skin 허용 목록에 길('path') 더하기 — 두 번 적용해도 같고, 되돌리기는 path 행이 있으면 멈춘다.
test('#3000 트리 전용 값 skin 확장 마이그레이션: path 를 두 번 적용해도 같고, 되돌리기·다시 적용이 된다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'v5skinpath_' + randomUUID().replaceAll('-', '');
  const notices = [];
  client.on('notice', (n) => notices.push(String((n && n.message) || n)));
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    await client.query('CREATE TABLE lovetree_workspaces (product_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, subject_id))');
    await client.query("INSERT INTO lovetree_workspaces (product_id, subject_id) VALUES ('t', 'alice')");
    await client.query(await readFile(EXTRAS_MIGRATION, 'utf8'));
    const pathUp = await readFile(EXTRAS_PATH_MIGRATION, 'utf8'), pathDown = await readFile(EXTRAS_PATH_ROLLBACK, 'utf8');
    // 제약 정의 글을 실패 메시지에 그대로 남긴다(무엇이 걸렸는지 로그만 보고 알 수 있게).
    const skinDef = async () => String((await client.query(
      `SELECT pg_get_constraintdef(c.oid) AS def FROM pg_constraint c
        WHERE c.conrelid = 'lovetree_v5_tree_extras'::regclass AND c.conname = 'lovetree_v5_tree_extras_skin_check'`)).rows[0]?.def || '');
    const noticeText = () => ' / NOTICE: ' + (notices.join(' | ') || '(없음)');
    const def0 = await skinDef();
    assert.ok(!def0.includes('path'), '처음에는 path 가 없다 — ' + def0);
    await client.query(pathUp);
    await client.query(pathUp);
    const defUp = await skinDef();
    assert.ok(defUp.includes('path'), 'path 가 허용 목록에 들어간다 — ' + defUp + noticeText());
    const put = (treeId, skin) => client.query(
      "INSERT INTO lovetree_v5_tree_extras (product_id, subject_id, tree_id, skin) VALUES ('t', 'alice', $1, $2)", [treeId, skin]);
    // 제약 위반으로 거절되는 문은 세이브포인트 안에서 돌려 트랜잭션이 멈추지 않게 한다.
    const rejected = async (run, code) => {
      await client.query('SAVEPOINT c');
      await assert.rejects(run, (error) => error.code === code);
      await client.query('ROLLBACK TO SAVEPOINT c');
    };
    await put('tree-path', 'path');
    await rejected(() => put('tree-neon', 'neon'), '23514');
    // path 행이 남아 있으면 되돌리기는 지우지 않고 멈춘다.
    await client.query('SAVEPOINT rb');
    await assert.rejects(() => client.query(pathDown), /skin=path/);
    await client.query('ROLLBACK TO SAVEPOINT rb');
    // 행을 치우면 되돌려지고, 다시 적용하면 path 가 돌아온다.
    await client.query("DELETE FROM lovetree_v5_tree_extras WHERE tree_id = 'tree-path'");
    await client.query(pathDown);
    await client.query(pathDown); // 두 번 실행해도 안전하다
    const defDown = await skinDef();
    assert.ok(!defDown.includes('path'), '되돌리면 path 가 빠진다 — ' + defDown + noticeText());
    await rejected(() => put('tree-path2', 'path'), '23514');
    await client.query(pathUp);
    const defAgain = await skinDef();
    assert.ok(defAgain.includes('path'), '다시 적용하면 path 가 돌아온다 — ' + defAgain + noticeText());
    await put('tree-path3', 'path');
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lovetree_v5_tree_extras WHERE skin = 'path'")).rows[0].n, 1);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.removeAllListeners('notice');
    client.release();
    await pool.end();
  }
});

// #3063 러브트리 5.1: skin 허용 목록에 벚꽃('blossom')·별밤('starry') 더하기 — 두 번 적용해도 같고, 하나만 있으면 다시 만들며,
// 기존 행은 그대로 두고, 되돌리기는 두 모양 행이 있으면 멈춘다.
test('#3063 트리 전용 값 skin 벚꽃·별밤 마이그레이션: 두 번 적용·하나만 있을 때 다시 만들기·기존 행 유지·되돌리기·행이 있으면 멈춤', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'v5skinscenes_' + randomUUID().replaceAll('-', '');
  const notices = [];
  client.on('notice', (n) => notices.push(String((n && n.message) || n)));
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    await client.query('CREATE TABLE lovetree_workspaces (product_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, subject_id))');
    await client.query("INSERT INTO lovetree_workspaces (product_id, subject_id) VALUES ('t', 'alice')");
    await client.query(await readFile(EXTRAS_MIGRATION, 'utf8'));
    await client.query(await readFile(EXTRAS_PATH_MIGRATION, 'utf8'));
    const up = await readFile(EXTRAS_SCENES_MIGRATION, 'utf8'), down = await readFile(EXTRAS_SCENES_ROLLBACK, 'utf8');
    const skinDef = async () => String((await client.query(
      `SELECT pg_get_constraintdef(c.oid) AS def FROM pg_constraint c
        WHERE c.conrelid = 'lovetree_v5_tree_extras'::regclass AND c.conname = 'lovetree_v5_tree_extras_skin_check'`)).rows[0]?.def || '');
    const noticeText = () => ' / NOTICE: ' + (notices.join(' | ') || '(없음)');
    const put = (treeId, skin, genre = '') => client.query(
      "INSERT INTO lovetree_v5_tree_extras (product_id, subject_id, tree_id, skin, genre) VALUES ('t', 'alice', $1, $2, $3)", [treeId, skin, genre]);
    const rows = async () => (await client.query('SELECT tree_id, skin, genre, extra FROM lovetree_v5_tree_extras ORDER BY tree_id')).rows;
    const rejected = async (run, code) => {
      await client.query('SAVEPOINT c');
      await assert.rejects(run, (error) => error.code === code);
      await client.query('ROLLBACK TO SAVEPOINT c');
    };
    // 적용 전: 기존 행(길·사랑)이 있고 두 모양은 거절된다.
    await put('tree-love', 'love', 'night');
    await put('tree-path', 'path');
    await rejected(() => put('tree-blossom0', 'blossom'), '23514');
    const before = await rows();
    assert.ok(!/blossom|starry/.test(await skinDef()), '처음에는 두 모양이 없다');
    // 두 번 적용해도 같다: 두 값이 모두 들어가고, 정의 글이 바뀌지 않으며, 기존 행은 그대로다.
    await client.query(up);
    const defUp = await skinDef();
    const skinOid = async () => (await client.query("SELECT oid::text AS o FROM pg_constraint WHERE conrelid = 'lovetree_v5_tree_extras'::regclass AND conname = 'lovetree_v5_tree_extras_skin_check'", [])).rows[0]?.o;
    const oidUp = await skinOid();
    await client.query(up);
    assert.ok(defUp.includes('blossom') && defUp.includes('starry'), '두 모양이 허용 목록에 들어간다 — ' + defUp + noticeText());
    assert.ok(defUp.includes('path'), 'path 는 남는다 — ' + defUp);
    assert.equal(await skinDef(), defUp, '두 번째 적용은 아무 것도 바꾸지 않는다');
    assert.equal(await skinOid(), oidUp, '두 번째 적용은 제약을 다시 만들지 않는다(같은 제약 그대로)' + noticeText());
    assert.deepEqual(await rows(), before, '기존 행은 그대로다');
    await put('tree-blossom', 'blossom');
    await put('tree-starry', 'starry');
    await rejected(() => put('tree-neon', 'neon'), '23514');
    // 되돌리기: 두 모양 행이 있으면 지우지 않고 멈춘다(하나만 남아도 멈춘다).
    await client.query('SAVEPOINT rb');
    await assert.rejects(() => client.query(down), /skin=blossom\/starry/);
    await client.query('ROLLBACK TO SAVEPOINT rb');
    await client.query("DELETE FROM lovetree_v5_tree_extras WHERE tree_id = 'tree-blossom'");
    await client.query('SAVEPOINT rb2');
    await assert.rejects(() => client.query(down), /skin=blossom\/starry/);
    await client.query('ROLLBACK TO SAVEPOINT rb2');
    assert.equal((await client.query("SELECT count(*)::int AS n FROM lovetree_v5_tree_extras WHERE skin = 'starry'")).rows[0].n, 1, '멈춘 되돌리기는 행을 지우지 않는다');
    // 행을 치우면 되돌려지고(path 는 남음), 두 번 되돌려도 같다. 두 모양은 다시 거절된다.
    await client.query("DELETE FROM lovetree_v5_tree_extras WHERE tree_id = 'tree-starry'");
    await client.query(down);
    await client.query(down);
    const defDown = await skinDef();
    assert.ok(!/blossom|starry/.test(defDown) && defDown.includes('path'), '되돌리면 두 모양만 빠진다 — ' + defDown + noticeText());
    await rejected(() => put('tree-starry2', 'starry'), '23514');
    assert.deepEqual(await rows(), before, '되돌린 뒤에도 기존 행은 그대로다');
    // 하나만 있는 표(손으로 starry 만 넣은 제약)는 이미 적용된 것으로 보지 않고 다시 만든다.
    await client.query('ALTER TABLE lovetree_v5_tree_extras DROP CONSTRAINT lovetree_v5_tree_extras_skin_check');
    await client.query(`ALTER TABLE lovetree_v5_tree_extras ADD CONSTRAINT lovetree_v5_tree_extras_skin_check CHECK (
      skin IN ('', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board', 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path', 'play', 'shorts', 'starry'))`);
    await rejected(() => put('tree-blossom2', 'blossom'), '23514');
    await client.query(up);
    const defAgain = await skinDef();
    assert.ok(defAgain.includes('blossom') && defAgain.includes('starry'), '하나만 있으면 다시 만들어 둘 다 들어간다 — ' + defAgain + noticeText());
    await put('tree-blossom3', 'blossom');
    // 반대로 blossom 만 있는 표도 다시 만든다.
    await client.query("DELETE FROM lovetree_v5_tree_extras WHERE tree_id = 'tree-blossom3'");
    await client.query('ALTER TABLE lovetree_v5_tree_extras DROP CONSTRAINT lovetree_v5_tree_extras_skin_check');
    await client.query(`ALTER TABLE lovetree_v5_tree_extras ADD CONSTRAINT lovetree_v5_tree_extras_skin_check CHECK (
      skin IN ('', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board', 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path', 'play', 'shorts', 'blossom'))`);
    await rejected(() => put('tree-starry3', 'starry'), '23514');
    await client.query(up);
    const defAgain2 = await skinDef();
    assert.ok(defAgain2.includes('blossom') && defAgain2.includes('starry'), 'blossom 만 있어도 다시 만들어 둘 다 들어간다 — ' + defAgain2 + noticeText());
    await put('tree-starry3', 'starry');
    // 제약이 아예 없는 표에도 만든다.
    await client.query('ALTER TABLE lovetree_v5_tree_extras DROP CONSTRAINT lovetree_v5_tree_extras_skin_check');
    await client.query(up);
    assert.ok((await skinDef()).includes('starry'), '제약이 없던 표에도 만든다' + noticeText());
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.removeAllListeners('notice');
    client.release();
    await pool.end();
  }
});

// #3000 묶음 C: 5 전용 트리 값 저장소 실제 SQL — 없음·저장·부분 갱신·서버 우선 첫 이전·트리 삭제 정리.
test('#3000 트리 전용 값 저장소(실제 SQL): 저장·갱신·서버 우선 insertIfAbsent·트리 삭제 정리를 표 그대로 확인한다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'v5extras-' + randomUUID().slice(0, 8);
  const repo = createV5TreeExtrasRepo(pool);
  const owner = 'alice-' + productId, other = 'bob-' + productId;
  const extras = (over = {}) => ({
    skin: 'board', genre: 'night', memoOpen: true, memoTake: true, anniversaryDate: '2026-11-21', stayMomentKey: 'aaaaaaaaaaa',
    extra: { kind: 'play', play: { name: '놀이', id: 'laugh' }, looks: { gauge: 'heart' }, loose: [{ memoKey: 'loose0000001', text: '메모', from: '' }],
      moments: { aaaaaaaaaaa: { start: 3, hit: 4.5, end: 9, whole: false, out: false, memo: '메모', shape: '하트', ticks: [{ line: 0, t: 3.5 }] } } },
    ...over
  });
  try {
    await applySchema(pool);
    await pool.query(await readFile(EXTRAS_MIGRATION, 'utf8'));
    const doc = JSON.stringify({ version: 1, trees: [], prefs: {} });
    for (const subjectId of [owner, other]) {
      await pool.query(`INSERT INTO lovetree_workspaces (product_id, subject_id, doc) VALUES ($1, $2, $3::jsonb) ON CONFLICT (product_id, subject_id) DO NOTHING`, [productId, subjectId, doc]);
    }
    assert.equal(await repo.get({ productId, subjectId: owner, treeId: 'tree-1' }), null);
    assert.equal(await repo.hasAny({ productId, subjectId: owner }), false);
    const first = await repo.save({ productId, subjectId: owner, treeId: 'tree-1', extras: extras() });
    assert.equal(first.missing, false);
    assert.equal(first.extras.treeId, 'tree-1');
    assert.deepEqual([first.extras.skin, first.extras.genre, first.extras.memoOpen, first.extras.memoTake, first.extras.anniversaryDate, first.extras.stayMomentKey],
      ['board', 'night', true, true, '2026-11-21', 'aaaaaaaaaaa']);
    assert.equal(first.extras.kind, 'play');
    assert.deepEqual(first.extras.play, { name: '놀이', id: 'laugh' });
    assert.deepEqual(first.extras.moments.aaaaaaaaaaa.ticks, [{ line: 0, t: 3.5 }]);
    assert.match(first.extras.updatedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(await repo.hasAny({ productId, subjectId: owner }), true);
    // 같은 트리 다시 저장: 새 줄이 아니라 한 줄을 바꾼다(메모 감추기·기념일 지우기).
    const second = await repo.save({ productId, subjectId: owner, treeId: 'tree-1', extras: extras({ skin: 'book', memoOpen: false, memoTake: false, anniversaryDate: null, genre: '', extra: { kind: 'basic', looks: {}, loose: [], moments: {} } }) });
    assert.equal(second.extras.skin, 'book');
    assert.deepEqual([second.extras.memoOpen, second.extras.memoTake, second.extras.anniversaryDate, second.extras.kind], [false, false, null, 'basic']);
    assert.deepEqual(second.extras.moments, {});
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_v5_tree_extras WHERE product_id = $1 AND subject_id = $2', [productId, owner])).rows[0].n, 1);
    assert.equal((await repo.get({ productId, subjectId: owner, treeId: 'tree-1' })).skin, 'book');
    // insertIfAbsent: 이미 있으면 그대로(서버 우선), 없으면 새로 만든다.
    const kept = await repo.insertIfAbsent({ productId, subjectId: owner, treeId: 'tree-1', extras: extras({ skin: 'wall' }) });
    assert.deepEqual([kept.missing, kept.created], [false, false]);
    assert.equal((await repo.get({ productId, subjectId: owner, treeId: 'tree-1' })).skin, 'book');
    const added = await repo.insertIfAbsent({ productId, subjectId: owner, treeId: 'tree-2', extras: extras({ skin: 'wall' }) });
    assert.deepEqual([added.missing, added.created], [false, true]);
    assert.equal((await repo.get({ productId, subjectId: owner, treeId: 'tree-2' })).skin, 'wall');
    // 다른 사람의 같은 트리 번호는 다른 줄.
    const foreign = await repo.insertIfAbsent({ productId, subjectId: other, treeId: 'tree-1', extras: extras({ skin: 'shelf' }) });
    assert.equal(foreign.created, true);
    // 트리 삭제 훅: 워크스페이스에 남은 트리만 남긴다.
    assert.equal(await repo.deleteForMissingTrees({ productId, subjectId: owner, treeIds: ['tree-2'] }), 1);
    assert.equal(await repo.get({ productId, subjectId: owner, treeId: 'tree-1' }), null);
    assert.equal((await repo.get({ productId, subjectId: owner, treeId: 'tree-2' })).skin, 'wall');
    assert.equal((await repo.get({ productId, subjectId: other, treeId: 'tree-1' })).skin, 'shelf', '다른 사람 줄은 그대로다');
    assert.equal(await repo.deleteForMissingTrees({ productId, subjectId: owner, treeIds: [] }), 1);
    assert.equal(await repo.hasAny({ productId, subjectId: owner }), false);
    assert.equal(await repo.hasAny({ productId, subjectId: other }), true);
  } finally {
    await pool.query('DELETE FROM lovetree_workspaces WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query(`DELETE FROM ${V5_TREE_EXTRAS_TABLE} WHERE product_id = $1`, [productId]).catch(() => {});
    await pool.end();
  }
});

// #3000 묶음 C: 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 null, 쓰기는 missing 으로 알린다.
test('#3000 트리 전용 값 저장소: 표가 아직 없으면 읽기는 null, 쓰기는 missing 으로 알린다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'nov5extras_' + randomUUID().replaceAll('-', '');
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    const fake = { query: (...args) => client.query(...args) };
    const repo = createV5TreeExtrasRepo(fake);
    assert.equal(await repo.get({ productId: 't', subjectId: 'alice', treeId: 'tree-1' }), null);
    const saved = await repo.save({ productId: 't', subjectId: 'alice', treeId: 'tree-1', extras: { skin: '', genre: '', memoOpen: false, memoTake: false, anniversaryDate: null, stayMomentKey: '', extra: {} } });
    assert.deepEqual([saved.missing, saved.extras], [true, null]);
    const inserted = await repo.insertIfAbsent({ productId: 't', subjectId: 'alice', treeId: 'tree-1', extras: { skin: '', genre: '', memoOpen: false, memoTake: false, anniversaryDate: null, stayMomentKey: '', extra: {} } });
    assert.deepEqual([inserted.missing, inserted.created], [true, false]);
    assert.equal(await repo.hasAny({ productId: 't', subjectId: 'alice' }), false);
    assert.equal(await repo.deleteForMissingTrees({ productId: 't', subjectId: 'alice', treeIds: [] }), 0);
  } finally {
    await client.query('RESET search_path');
    client.release();
    await pool.end();
  }
});

// #3000 묶음 C: 탈퇴 때 계정 삭제 표 목록이 이 표를 지우고, 실제 SQL 탈퇴가 이 사람의 값만 지운다.
test('#3000 트리 전용 값 탈퇴: 계정 삭제 표 목록에 한 줄이 있고 실제 SQL 탈퇴가 이 사람의 값만 지운다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'v5extrasdel-' + randomUUID().slice(0, 8);
  const leaver = 'leaver-' + productId, bystander = 'bystander-' + productId;
  const minimal = { skin: 'board', genre: '', memoOpen: false, memoTake: false, anniversaryDate: null, stayMomentKey: '', extra: { kind: 'basic', looks: {}, loose: [], moments: {} } };
  try {
    await applySchema(pool);
    assert.ok(ACCOUNT_USER_TABLES.some((entry) => entry.table === V5_TREE_EXTRAS_TABLE && entry.where === 'subject_id = $2'),
      'ACCOUNT_USER_TABLES 에 lovetree_v5_tree_extras 한 줄이 있다');
    const repo = createV5TreeExtrasRepo(pool);
    const doc = JSON.stringify({ version: 1, trees: [], prefs: {} });
    for (const subjectId of [leaver, bystander]) {
      await pool.query(`INSERT INTO lovetree_workspaces (product_id, subject_id, doc) VALUES ($1, $2, $3::jsonb) ON CONFLICT (product_id, subject_id) DO NOTHING`, [productId, subjectId, doc]);
    }
    await repo.save({ productId, subjectId: leaver, treeId: 'tree-l', extras: minimal });
    await repo.save({ productId, subjectId: bystander, treeId: 'tree-b', extras: minimal });
    const accounts = createAccountRepo(pool);
    const out = await accounts.deleteAll({ productId, subjectId: leaver, subjectHash: subjectHash(leaver) });
    assert.equal(out.deleted, true);
    assert.equal(out.tables[V5_TREE_EXTRAS_TABLE], 1, '이 사람의 값 한 줄을 지운다');
    assert.equal(await repo.get({ productId, subjectId: leaver, treeId: 'tree-l' }), null);
    assert.ok(await repo.get({ productId, subjectId: bystander, treeId: 'tree-b' }), '다른 사람의 값은 남는다');
  } finally {
    await pool.query('DELETE FROM lovetree_workspaces WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query(`DELETE FROM ${V5_TREE_EXTRAS_TABLE} WHERE product_id = $1`, [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_deletions WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});

// #3000 묶음 E·F: 놀이 표 확장·놀이 수·2인 방·축하 공유 상태 — 두 번 적용·되돌리기·제약·CASCADE.
test('#3000 놀이 표 확장·놀이 수·방·공유 상태 마이그레이션: 두 번 적용해도 같고 제약·CASCADE 가 맞으며 되돌린 뒤 다시 적용된다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'v5social_' + randomUUID().replaceAll('-', '');
  const shareId = (ch) => 'share' + ch.repeat(20);
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    await client.query('CREATE TABLE lovetree_shares (product_id text NOT NULL, share_id text NOT NULL, subject_id text NOT NULL, PRIMARY KEY (product_id, share_id))');
    const base = await readFile(MIGRATION, 'utf8'), migration = await readFile(SOCIAL_MIGRATION, 'utf8'), rollback = await readFile(SOCIAL_ROLLBACK, 'utf8');
    await client.query(base);
    await client.query(`INSERT INTO lovetree_v5_plays (product_id, play_id, subject_id, client_key, game_id, game_version, mode, result, custom, turns)
      VALUES ('t', 'oldplay000000001', 'alice', 'old-key', 'laugh', 1, '중계', '끝', false, '[]'::jsonb)`);
    await client.query(migration);
    await client.query(migration);
    const cols = await client.query(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'lovetree_v5_plays'
          AND column_name IN ('made','genre','who','say','data','versus','source_share_id','source_kind') ORDER BY ordinal_position`, [schema]);
    assert.deepEqual(cols.rows.map((row) => [row.column_name, row.data_type, row.is_nullable]), [
      ['made', 'boolean', 'NO'], ['genre', 'text', 'NO'], ['who', 'text', 'NO'], ['say', 'text', 'NO'],
      ['data', 'jsonb', 'NO'], ['versus', 'text', 'NO'], ['source_share_id', 'text', 'YES'], ['source_kind', 'text', 'NO']
    ]);
    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2::text[]) ORDER BY table_name`,
      [schema, [V5_PLAY_COUNTS_TABLE, V5_ROOMS_TABLE, V5_SHARE_STATE_TABLE]]);
    assert.deepEqual(tables.rows.map((row) => row.table_name), [V5_PLAY_COUNTS_TABLE, V5_ROOMS_TABLE, V5_SHARE_STATE_TABLE]);
    const old = (await client.query(`SELECT made, genre, who, say, data, versus, source_share_id, source_kind FROM lovetree_v5_plays WHERE play_id = 'oldplay000000001'`)).rows[0];
    assert.deepEqual(old, { made: false, genre: '', who: '', say: '', data: {}, versus: '', source_share_id: null, source_kind: '' }, '기존 줄은 기본값으로 남는다');
    const rejected = async (run, code) => { await client.query('SAVEPOINT c'); await assert.rejects(run(), (error) => error.code === code); await client.query('ROLLBACK TO SAVEPOINT c'); };
    const putPlay = (over = {}) => client.query(
      `INSERT INTO lovetree_v5_plays (product_id, play_id, subject_id, client_key, game_id, game_version, mode, result, custom, turns, made, genre, who, say, data, versus, source_share_id, source_kind)
       VALUES ('t', $1, 'alice', $2, 'cup', 1, '혼자', '우승', false, '[]'::jsonb, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
      [over.playId ?? 'newplay000000001', over.clientKey ?? 'new-key', over.made ?? true, over.genre ?? '', over.who ?? '', over.say ?? '', JSON.stringify(over.data ?? {}), over.versus ?? '', over.sourceShareId ?? null, over.sourceKind ?? '']);
    await putPlay({ made: true, genre: 'romance', who: '카리나', say: '이 장면', data: { order: [0, 1, 2], wins: [2, 1] }, versus: 'win', sourceShareId: shareId('Z'), sourceKind: 'made' });
    const badPlays = [
      [{ genre: '가'.repeat(25) }, '23514'], [{ who: '가'.repeat(25) }, '23514'], [{ say: '가'.repeat(121) }, '23514'],
      [{ versus: '가'.repeat(61) }, '23514'], [{ data: { quiz: '가'.repeat(8100) } }, '23514'], [{ data: [] }, '23514'],
      [{ sourceShareId: 'bad' }, '23514'], [{ sourceKind: 'other' }, '23514']
    ];
    for (let i = 0; i < badPlays.length; i += 1) await rejected(() => putPlay({ playId: 'badplay' + String(i).padStart(9, '0'), clientKey: 'bad-key-' + i, ...badPlays[i][0] }), badPlays[i][1]);
    const putCount = (over = {}) => client.query(
      `INSERT INTO lovetree_v5_play_counts (product_id, game_id, day, subject_id, share_id) VALUES ('t', $1, $2::date, $3, $4)`,
      [over.game ?? 'cup', over.day ?? '2026-12-20', over.subject ?? 'alice', over.shareId ?? '']);
    await putCount();
    await rejected(() => putCount(), '23505');
    await putCount({ subject: 'bob' });
    await putCount({ day: '2026-12-21' });
    await rejected(() => putCount({ subject: 'carol', game: 'DUEL' }), '23514');
    await rejected(() => putCount({ subject: 'carol', shareId: 'bad' }), '23514');
    const putRoom = (over = {}) => client.query(
      `INSERT INTO lovetree_v5_rooms (product_id, room_key, game_id, host_subject_id, guest_subject_id, turn, data, created_at, expires_at)
       VALUES ('t', $1, $2, $3, $4, $5, $6::jsonb, now(), now() + $7::interval)`,
      [over.roomKey ?? 'room' + 'a'.repeat(20), over.game ?? 'duo', over.host ?? 'alice', over.guest ?? null, over.turn ?? 0, JSON.stringify(over.data ?? { turns: [], done: false }), over.ttl ?? '1 day']);
    await putRoom({ guest: 'bob' });
    await rejected(() => putRoom({ roomKey: 'room' + 'b'.repeat(20), game: 'laugh' }), '23514');
    await rejected(() => putRoom({ roomKey: 'room' + 'b'.repeat(20), guest: 'alice' }), '23514');
    await rejected(() => putRoom({ roomKey: 'room' + 'b'.repeat(20), turn: 7 }), '23514');
    await rejected(() => putRoom({ roomKey: 'short' }), '23514');
    await rejected(() => putRoom({ roomKey: 'room' + 'b'.repeat(20), ttl: '-1 hour' }), '23514');
    for (const ch of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) await client.query(`INSERT INTO lovetree_shares (product_id, share_id, subject_id) VALUES ('t', $1, 'alice')`, [shareId(ch)]);
    const putState = (ch, over = {}) => client.query(
      `INSERT INTO lovetree_v5_share_state (product_id, share_id, subject_id, form, n, days, template, skin, play, bare, play_json, state)
       VALUES ('t', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb)`,
      [shareId(ch), over.subject ?? 'alice', over.form ?? '', over.n ?? null, over.days ?? null, over.template ?? '', over.skin ?? '', over.play ?? false, over.bare ?? false, JSON.stringify(over.playJson ?? {}), JSON.stringify(over.state ?? {})]);
    await putState('A', { form: 'heart', n: 30, days: 12, template: 'book', skin: 'love', bare: true, playJson: { id: 'laugh' }, state: { looks: { gauge: 'heart' } } });
    await rejected(() => putState('A', { form: 'heart', n: 1, days: 1 }), '23505');
    await rejected(() => putState('B', { form: 'moon' }), '23514');
    await rejected(() => putState('C', { form: 'heart' }), '23514');
    await rejected(() => putState('D', { form: 'heart', n: 1001, days: 1 }), '23514');
    await rejected(() => putState('E', { template: 'BAD!' }), '23514');
    await rejected(() => putState('F', { playJson: [] }), '23514');
    await rejected(() => putState('G', { state: { looks: { text: '가'.repeat(44000) } } }), '23514');
    await rejected(() => client.query(`INSERT INTO lovetree_v5_share_state (product_id, share_id, subject_id) VALUES ('t', $1, 'alice')`, ['ghost' + 'X'.repeat(15)]), '23503');
    await client.query(`DELETE FROM lovetree_shares WHERE product_id = 't' AND share_id = $1`, [shareId('A')]);
    assert.equal((await client.query(`SELECT count(*)::int AS n FROM lovetree_v5_share_state WHERE product_id = 't' AND share_id = $1`, [shareId('A')])).rows[0].n, 0, '공유를 지우면 CASCADE');
    await client.query(rollback);
    await client.query(rollback); // 두 번 실행해도 안전하다
    for (const table of [V5_PLAY_COUNTS_TABLE, V5_ROOMS_TABLE, V5_SHARE_STATE_TABLE]) assert.equal((await client.query('SELECT to_regclass($1) AS t', [schema + '.' + table])).rows[0].t, null, table + ' 되돌리기');
    const left = await client.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'lovetree_v5_plays'
        AND column_name IN ('made','genre','who','say','data','versus','source_share_id','source_kind')`, [schema]);
    assert.equal(left.rows.length, 0, '새 칸 여덟도 지운다');
    assert.equal((await client.query(`SELECT count(*)::int AS n FROM lovetree_v5_plays WHERE product_id = 't' AND play_id = 'oldplay000000001'`)).rows[0].n, 1, '되돌린 뒤에도 기존 줄은 남는다');
    await client.query(migration);
    assert.equal((await client.query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2::text[])`, [schema, [V5_PLAY_COUNTS_TABLE, V5_ROOMS_TABLE, V5_SHARE_STATE_TABLE]])).rows[0].n, 3, '다시 적용하면 빈 표로 돌아온다');
    assert.equal((await client.query(`SELECT count(*)::int AS n FROM lovetree_v5_rooms`)).rows[0].n, 0);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }
});

// #3000 묶음 E·F: 실제 SQL 저장소 — 놀이 수 부풀리기 방지, 방 동시 들어가기·차례·만료·정리, 공유 상태 CASCADE.
test('#3000 놀이 수·방·공유 상태 저장소(실제 SQL): 놀이 수 부풀리기 방지·방 동시성·만료 정리·공유 상태 CASCADE', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 3 });
  const productId = 'v5social-' + randomUUID().slice(0, 8);
  const owner = 'alice-' + productId, other = 'bob-' + productId, carol = 'carol-' + productId;
  const day = '2026-12-20', shareId = 'share' + 'Z'.repeat(20);
  const at = '2026-12-20T09:00:00.000Z', expiresAt = '2026-12-21T09:00:00.000Z';
  try {
    await applySchema(pool);
    const plays = createV5PlaysRepo(pool);
    const savedPlay = await plays.save({ productId, subjectId: owner, play: play({ playId: 'newplay000000001', clientKey: 'new-key', made: true, genre: 'romance', who: '카리나', say: '이 장면', data: { order: [0, 1, 2], wins: [2, 1] }, versus: 'win', sourceShareId: shareId, sourceKind: 'made' }) });
    assert.equal(savedPlay.created, true);
    assert.deepEqual([savedPlay.play.made, savedPlay.play.genre, savedPlay.play.who, savedPlay.play.say, savedPlay.play.versus, savedPlay.play.sourceShareId, savedPlay.play.sourceKind], [true, 'romance', '카리나', '이 장면', 'win', shareId, 'made']);
    assert.deepEqual(savedPlay.play.data, { order: [0, 1, 2], wins: [2, 1] });
    const listedPlay = (await plays.list({ productId, subjectId: owner })).find((p) => p.playId === 'newplay000000001');
    assert.deepEqual([listedPlay.made, listedPlay.data.wins], [true, [2, 1]]);
    // 놀이 수: 같은 사람·놀이·날은 한 줄, 동시에 보내도 하나만 만든다.
    const counts = createV5PlayCountsRepo(pool);
    assert.deepEqual(await counts.counts({ productId, day }), []);
    let rec = await counts.record({ productId, gameId: 'cup', subjectId: owner, day, shareId });
    assert.deepEqual([rec.missing, rec.created, rec.duplicate], [false, true, false]);
    rec = await counts.record({ productId, gameId: 'cup', subjectId: owner, day });
    assert.deepEqual([rec.created, rec.duplicate], [false, true]);
    const [r1, r2] = await Promise.all([
      counts.record({ productId, gameId: 'kin', subjectId: owner, day }),
      counts.record({ productId, gameId: 'kin', subjectId: owner, day })
    ]);
    assert.deepEqual([r1.created, r2.created].sort(), [false, true], '동시 기록도 한 줄');
    await counts.record({ productId, gameId: 'cup', subjectId: other, day });
    await counts.record({ productId, gameId: 'cup', subjectId: other, day: '2026-12-21' });
    assert.deepEqual(await counts.counts({ productId, day }), [{ game: 'cup', total: 3, today: 2 }, { game: 'kin', total: 1, today: 1 }]);
    assert.deepEqual(await counts.counts({ productId, gameId: 'kin', day }), [{ game: 'kin', total: 1, today: 1 }]);
    // 방: 같은 코드 두 번은 null, 게스트 자리·차례는 동시에 하나만, 만료·상한(활성 수)·닫기·정리.
    const rooms = createV5RoomsRepo(pool);
    const roomA = 'room' + 'a'.repeat(20), roomB = 'room' + 'b'.repeat(20), roomC = 'room' + 'c'.repeat(20), roomOld = 'room' + 'd'.repeat(20);
    assert.equal((await rooms.get({ productId, roomKey: roomA })).room, null);
    const room = { productId, roomKey: roomA, gameId: 'duo', hostSubjectId: owner, data: { turns: [], done: false }, at, expiresAt };
    const created = await rooms.create(room);
    assert.deepEqual([created.room.hostSubjectId, created.room.guestSubjectId, created.room.turn, created.room.expiresAt], [owner, null, 0, expiresAt]);
    assert.equal((await rooms.create(room)).room, null, '같은 방 코드는 새로 만들지 않는다');
    assert.equal((await rooms.countActiveHosted({ productId, hostSubjectId: owner, at })).count, 1);
    assert.equal((await rooms.countActiveHosted({ productId, hostSubjectId: owner, at: expiresAt })).count, 0, '만료 시각부터는 활성 방이 아니다');
    const [j1, j2] = await Promise.all([
      rooms.joinGuest({ productId, roomKey: roomA, guestSubjectId: other, at }),
      rooms.joinGuest({ productId, roomKey: roomA, guestSubjectId: carol, at })
    ]);
    assert.equal([j1.room, j2.room].filter(Boolean).length, 1, '빈 게스트 자리에는 한 사람만');
    const guest = j1.room ? other : carol;
    assert.equal(j1.room ? j1.room.guestSubjectId : j2.room.guestSubjectId, guest);
    assert.equal((await rooms.joinGuest({ productId, roomKey: roomA, guestSubjectId: 'dave-' + productId, at })).room, null, '찬 자리에는 못 들어간다');
    const t1 = await rooms.updateTurn({ productId, roomKey: roomA, rev: 0, nextTurn: 1, data: { turns: [{ label: '첫 차례' }], done: false }, at });
    assert.equal(t1.room.turn, 1);
    const [u1, u2] = await Promise.all([
      rooms.updateTurn({ productId, roomKey: roomA, rev: 1, nextTurn: 2, data: { turns: [{ label: 'A' }], done: false }, at }),
      rooms.updateTurn({ productId, roomKey: roomA, rev: 1, nextTurn: 2, data: { turns: [{ label: 'B' }], done: false }, at })
    ]);
    assert.equal([u1.room, u2.room].filter(Boolean).length, 1, '같은 rev 는 한 번만 반영');
    assert.equal((await rooms.updateTurn({ productId, roomKey: roomA, rev: 1, nextTurn: 2, data: { turns: [], done: false }, at })).room, null, '오래된 rev');
    assert.equal((await rooms.updateTurn({ productId, roomKey: roomA, rev: 2, nextTurn: 3, data: { turns: [], done: false }, at: expiresAt })).room, null, '만료된 방은 고치지 않는다');
    assert.ok((await rooms.close({ productId, roomKey: roomA, at })).room.closedAt);
    assert.equal((await rooms.close({ productId, roomKey: roomA, at })).room, null, '이미 닫힌 방');
    assert.equal((await rooms.joinGuest({ productId, roomKey: roomA, guestSubjectId: 'eve-' + productId, at })).room, null, '닫힌 방');
    assert.equal((await rooms.countActiveHosted({ productId, hostSubjectId: owner, at })).count, 0);
    await rooms.create({ productId, roomKey: roomOld, gameId: 'duel', hostSubjectId: owner, data: { turns: [], done: false }, at: '2026-12-01T00:00:00.000Z', expiresAt: '2026-12-02T00:00:00.000Z' });
    await rooms.create({ productId, roomKey: roomB, gameId: 'talk', hostSubjectId: owner, data: { turns: [], done: false }, at, expiresAt });
    assert.equal(await rooms.pruneExpired({ before: '2026-12-05T00:00:00.000Z' }), 1);
    assert.ok((await rooms.get({ productId, roomKey: roomB })).room, '최근 만료된 방은 남긴다');
    assert.equal((await rooms.get({ productId, roomKey: roomOld })).room, null);
    // 공유 상태: 한 공유에 한 줄(upsert), 공유 행 삭제에 CASCADE.
    await pool.query(`INSERT INTO lovetree_shares (product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, discoverable, moment_count)
      VALUES ($1, $2, $3, 'tree', 'moment', 'book', true, 3)`, [productId, shareId, owner]);
    const states = createV5ShareStateRepo(pool);
    assert.equal(await states.get({ productId, shareId }), null);
    const state = { form: 'heart', n: 30, days: 12, template: 'book', skin: 'love', play: false, bare: true, playData: { id: 'laugh', name: '웃으면 짐' }, at: 'staykey00001', room: '', looks: { gauge: 'heart', board: { words: [], ties: [] } } };
    const firstState = await states.save({ productId, shareId, subjectId: owner, state });
    assert.deepEqual([firstState.missing, firstState.state.form, firstState.state.n, firstState.state.days, firstState.state.bare], [false, 'heart', 30, 12, true]);
    assert.deepEqual(firstState.state.playData, state.playData);
    assert.deepEqual(firstState.state.looks, state.looks);
    const secondState = await states.save({ productId, shareId, subjectId: owner, state: { ...state, form: 'star', n: 100, days: 30, bare: false, looks: {} } });
    assert.deepEqual([secondState.state.form, secondState.state.n, secondState.state.days, secondState.state.bare, secondState.state.looks], ['star', 100, 30, false, {}]);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_v5_share_state WHERE product_id = $1 AND share_id = $2', [productId, shareId])).rows[0].n, 1);
    await pool.query('DELETE FROM lovetree_shares WHERE product_id = $1 AND share_id = $2', [productId, shareId]);
    assert.equal(await states.get({ productId, shareId }), null, '공유 행을 지우면 함께 지운다');
  } finally {
    for (const table of [V5_SHARE_STATE_TABLE, V5_ROOMS_TABLE, V5_PLAY_COUNTS_TABLE, 'lovetree_shares', 'lovetree_v5_plays']) await pool.query(`DELETE FROM ${table} WHERE product_id = $1`, [productId]).catch(() => {});
    await pool.end();
  }
});

// #3000 묶음 E·F: 표가 아직 없으면 읽기는 빈 값·쓰기는 missing(서버가 503/빈 목록으로 답하게).
test('#3000 놀이 수·방·공유 상태 저장소: 표가 아직 없으면 읽기는 빈 값, 쓰기는 missing 으로 알린다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'v5socialmissing_' + randomUUID().replaceAll('-', '');
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    const fake = { query: (...args) => client.query(...args) };
    const counts = createV5PlayCountsRepo(fake);
    assert.deepEqual(await counts.counts({ productId: 't', day: '2026-12-20' }), []);
    assert.deepEqual(await counts.record({ productId: 't', gameId: 'cup', subjectId: 'alice', day: '2026-12-20' }), { missing: true, created: false, duplicate: false });
    const rooms = createV5RoomsRepo(fake);
    assert.deepEqual(await rooms.get({ productId: 't', roomKey: 'r'.repeat(24) }), { missing: true, room: null });
    assert.deepEqual(await rooms.create({ productId: 't', roomKey: 'r'.repeat(24), gameId: 'duo', hostSubjectId: 'alice', data: { turns: [], done: false }, at: '2026-12-20T00:00:00.000Z', expiresAt: '2026-12-21T00:00:00.000Z' }), { missing: true, room: null });
    assert.deepEqual(await rooms.joinGuest({ productId: 't', roomKey: 'r'.repeat(24), guestSubjectId: 'bob', at: '2026-12-20T00:00:00.000Z' }), { missing: true, room: null });
    assert.deepEqual(await rooms.updateTurn({ productId: 't', roomKey: 'r'.repeat(24), rev: 0, nextTurn: 1, data: { turns: [], done: false }, at: '2026-12-20T00:00:00.000Z' }), { missing: true, room: null });
    assert.deepEqual(await rooms.close({ productId: 't', roomKey: 'r'.repeat(24), at: '2026-12-20T00:00:00.000Z' }), { missing: true, room: null });
    assert.deepEqual(await rooms.countActiveHosted({ productId: 't', hostSubjectId: 'alice', at: '2026-12-20T00:00:00.000Z' }), { missing: true, count: 0 });
    assert.equal(await rooms.pruneExpired({ before: '2026-12-20T00:00:00.000Z' }), 0);
    const states = createV5ShareStateRepo(fake);
    assert.equal(await states.get({ productId: 't', shareId: 'share' + 'A'.repeat(20) }), null);
    assert.deepEqual(await states.save({ productId: 't', shareId: 'share' + 'A'.repeat(20), subjectId: 'alice', state: { form: '', n: null, days: null, template: '', skin: '', play: false, bare: false, playData: {}, at: '', room: '', looks: {} } }), { missing: true, state: null });
  } finally {
    await client.query('RESET search_path');
    client.release();
    await pool.end();
  }
});

// #3000 묶음 E·F: 계정 삭제 표 목록(ACCOUNT_USER_TABLES)과 실제 SQL 탈퇴 — 이 사람의 값만 지운다.
test('#3000 놀이 수·방·공유 상태 탈퇴: 계정 삭제 표 목록에 있고 실제 SQL 탈퇴가 이 사람의 값만 지운다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'v5socialdel-' + randomUUID().slice(0, 8);
  const leaver = 'leaver-' + productId, bystander = 'bystander-' + productId, carol = 'carol-' + productId;
  const shareL = 'share' + 'L'.repeat(20), shareB = 'share' + 'B'.repeat(20);
  const roomA = 'room' + 'A'.repeat(20), roomB = 'room' + 'B'.repeat(20), roomC = 'room' + 'C'.repeat(20);
  const at = '2026-12-20T09:00:00.000Z', expiresAt = '2026-12-21T09:00:00.000Z', day = '2026-12-20';
  const blankState = { form: '', n: null, days: null, template: '', skin: '', play: false, bare: false, playData: {}, at: '', room: '', looks: {} };
  try {
    await applySchema(pool);
    for (const [table, where] of [[V5_PLAY_COUNTS_TABLE, 'subject_id = $2'], [V5_ROOMS_TABLE, 'host_subject_id = $2 OR guest_subject_id = $2'], [V5_SHARE_STATE_TABLE, 'subject_id = $2']]) {
      assert.ok(ACCOUNT_USER_TABLES.some((entry) => entry.table === table && entry.where === where), 'ACCOUNT_USER_TABLES 에 ' + table + ' 한 줄이 있다');
    }
    const doc = JSON.stringify({ version: 1, trees: [], prefs: {} });
    for (const subjectId of [leaver, bystander, carol]) await pool.query(`INSERT INTO lovetree_workspaces (product_id, subject_id, doc) VALUES ($1, $2, $3::jsonb) ON CONFLICT (product_id, subject_id) DO NOTHING`, [productId, subjectId, doc]);
    for (const [shareId, subjectId] of [[shareL, leaver], [shareB, bystander]]) {
      await pool.query(`INSERT INTO lovetree_shares (product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, discoverable, moment_count) VALUES ($1, $2, $3, 'tree', 'moment', 'book', true, 3)`, [productId, shareId, subjectId]);
    }
    const counts = createV5PlayCountsRepo(pool), rooms = createV5RoomsRepo(pool), states = createV5ShareStateRepo(pool);
    await counts.record({ productId, gameId: 'cup', subjectId: leaver, day });
    await counts.record({ productId, gameId: 'duel', subjectId: leaver, day });
    await counts.record({ productId, gameId: 'cup', subjectId: bystander, day });
    const roomData = { turns: [], done: false };
    await rooms.create({ productId, roomKey: roomA, gameId: 'duo', hostSubjectId: leaver, data: roomData, at, expiresAt });
    await rooms.joinGuest({ productId, roomKey: roomA, guestSubjectId: bystander, at });
    await rooms.create({ productId, roomKey: roomB, gameId: 'duel', hostSubjectId: bystander, data: roomData, at, expiresAt });
    await rooms.joinGuest({ productId, roomKey: roomB, guestSubjectId: leaver, at });
    await rooms.create({ productId, roomKey: roomC, gameId: 'talk', hostSubjectId: bystander, data: roomData, at, expiresAt });
    await rooms.joinGuest({ productId, roomKey: roomC, guestSubjectId: carol, at });
    await states.save({ productId, shareId: shareL, subjectId: leaver, state: { ...blankState, form: 'heart', n: 1, days: 1 } });
    await states.save({ productId, shareId: shareB, subjectId: bystander, state: blankState });
    const accounts = createAccountRepo(pool);
    const out = await accounts.deleteAll({ productId, subjectId: leaver, subjectHash: subjectHash(leaver) });
    assert.equal(out.deleted, true);
    assert.equal(out.tables[V5_PLAY_COUNTS_TABLE], 2, '놀이 수 두 줄을 지운다');
    assert.equal(out.tables[V5_ROOMS_TABLE], 2, '호스트·게스트로 낀 방 두 개를 지운다');
    assert.equal(out.tables[V5_SHARE_STATE_TABLE], 1, '공유 상태 한 줄을 지운다');
    assert.deepEqual(await counts.counts({ productId, day }), [{ game: 'cup', total: 1, today: 1 }], '다른 사람의 놀이 수는 남는다');
    assert.equal((await rooms.get({ productId, roomKey: roomA })).room, null);
    assert.equal((await rooms.get({ productId, roomKey: roomB })).room, null);
    assert.ok((await rooms.get({ productId, roomKey: roomC })).room, '다른 사람의 방은 남는다');
    assert.equal(await states.get({ productId, shareId: shareL }), null);
    assert.ok(await states.get({ productId, shareId: shareB }), '다른 사람의 공유 상태는 남는다');
  } finally {
    for (const table of [V5_SHARE_STATE_TABLE, V5_ROOMS_TABLE, V5_PLAY_COUNTS_TABLE, 'lovetree_shares', 'lovetree_v5_plays']) await pool.query(`DELETE FROM ${table} WHERE product_id = $1`, [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_workspaces WHERE product_id = $1', [productId]).catch(() => {});
    await pool.query('DELETE FROM lovetree_account_deletions WHERE product_id = $1', [productId]).catch(() => {});
    await pool.end();
  }
});
