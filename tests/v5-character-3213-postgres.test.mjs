// #3213 회원이 고른 캐릭터: 실제 PostgreSQL 에서 마이그레이션 · 제약 · 칸이 없는 구간 · 탈퇴를 본다.
// CI 의 tests/*-postgres.test.mjs 에서 돈다. 연결 문자열이 없으면 건너뛴다(건너뛴 것은 통과가 아니다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createFollowRepo } from '../server/db/follows-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { createHandleService, CHARACTER_IDS } from '../server/handles.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createCommunityService } from '../server/community-service.js';
import { createV5CharacterService } from '../server/v5-character-service.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const sql = (name) => readFile(new URL('../server/db/' + name, import.meta.url), 'utf8');
const MIGRATION = 'migrations/account-handles-character-261225.sql', ROLLBACK = 'rollbacks/account-handles-character-261225-rollback.sql';
const sub = (n) => 'sub_' + n.toString(16).padStart(2, '0').repeat(16);
// 이 시험만 쓰는 빈 schema 에서 돈다. 질의가 실패하면 연결이 새로 열리므로 search_path 는 연결 주소에 적어 둔다. 끝나면 schema 째 삭제한다.
async function inSchema(run) {
  assertIsolatedTestDatabase(DATABASE_URL);
  const schema = 'face_' + randomUUID().replaceAll('-', ''), url = new URL(DATABASE_URL), admin = await createPool(DATABASE_URL, { max: 1 });
  url.searchParams.set('options', '-c search_path=' + schema);
  await admin.query('CREATE SCHEMA ' + schema);
  const pool = await createPool(url.href, { max: 2 });
  try { await run(pool, schema); }
  finally { await pool.end(); try { await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); } finally { await admin.end(); } }
}
const columns = async (pool, schema) => (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='lovetree_account_handles' ORDER BY ordinal_position", [schema])).rows.map((r) => r.column_name);

test('#3213 PostgreSQL 캐릭터 마이그레이션: 있던 줄은 그대로 두고 칸만 더하며, 다시 돌려도 같고, 일곱 밖의 값은 막고, 되돌린 뒤 다시 적용된다', { skip }, async () => inSchema(async (pool, schema) => {
  await pool.query(await sql('migrations/account-handles-261130.sql'));
  await pool.query("INSERT INTO lovetree_account_handles(product_id,subject_id,handle,source,changed_at) VALUES('p',$1,'old_one','chosen','2026-12-01T00:00:00Z'),('p',$2,'gardener-1234','random',NULL)", [sub(1), sub(2)]);
  const before = (await pool.query('SELECT * FROM lovetree_account_handles ORDER BY subject_id')).rows;
  const migration = await sql(MIGRATION), rollback = await sql(ROLLBACK);
  assert.doesNotMatch(migration, /\b(DROP TABLE|DELETE|UPDATE|TRUNCATE|DROP COLUMN)\b/i, '더하기만 한다');
  await pool.query(migration); await pool.query(migration);
  assert.deepEqual(await columns(pool, schema), ['product_id', 'subject_id', 'handle', 'source', 'created_at', 'changed_at', 'character_id']);
  assert.deepEqual((await pool.query('SELECT * FROM lovetree_account_handles ORDER BY subject_id')).rows, before.map((row) => ({ ...row, character_id: null })), '있던 줄은 고르지 않음(NULL)이고 다른 칸은 그대로다');
  for (const id of CHARACTER_IDS) await pool.query('UPDATE lovetree_account_handles SET character_id=$1 WHERE subject_id=$2', [id, sub(1)]);
  for (const bad of ['tori', 'WAVE', '', 'lemon:wave', 'wave ']) await assert.rejects(pool.query('UPDATE lovetree_account_handles SET character_id=$1 WHERE subject_id=$2', [bad, sub(2)]), /lovetree_account_handles_character_check/, bad);
  await pool.query(migration);
  assert.deepEqual((await pool.query('SELECT subject_id,character_id FROM lovetree_account_handles ORDER BY subject_id')).rows.map((r) => r.character_id), ['rewind', null], '다시 돌려도 고른 값이 남는다');
  await pool.query(rollback);
  assert.deepEqual(await columns(pool, schema), ['product_id', 'subject_id', 'handle', 'source', 'created_at', 'changed_at']);
  assert.deepEqual((await pool.query('SELECT * FROM lovetree_account_handles ORDER BY subject_id')).rows, before, '되돌리면 처음과 같다');
  await pool.query(migration); assert.equal((await columns(pool, schema)).at(-1), 'character_id');
}));

test('#3213 PostgreSQL 칸이 아직 없는 구간: 별명 읽기와 팔로우 목록은 전과 같고, 쓰기는 없다고 알리며, 적용한 뒤에는 한 물음에 함께 온다', { skip }, async () => inSchema(async (pool) => {
  await applySchema(pool);
  const P = 'face', [a, b, c] = [sub(1), sub(2), sub(3)], handles = createHandleRepo(pool), follows = createFollowRepo(pool);
  const service = createV5CharacterService({ handleRepo: handles, handleService: createHandleService({ repo: handles, productId: P }), productId: P });
  for (const [id, handle] of [[a, 'face_a'], [b, 'face_b']]) await handles.create({ productId: P, subjectId: id, handle, source: 'chosen' });
  await pool.query('INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id) VALUES($1,$2,$3),($1,$3,$2)', [P, a, b]);
  // 마이그레이션 전: 칸을 없앤 표
  await pool.query(await sql(ROLLBACK));
  const plain = { handle: 'face_a', source: 'chosen', createdAt: (await handles.get({ productId: P, subjectId: a })).createdAt, changedAt: null };
  assert.deepEqual(await handles.get({ productId: P, subjectId: a }), plain);
  assert.deepEqual([...await handles.handlesFor({ productId: P, subjectIds: [a, b, c] })], [[a, { handle: 'face_a' }], [b, { handle: 'face_b' }]]);
  assert.deepEqual(await handles.setCharacter({ productId: P, subjectId: a, characterId: 'wave' }), { missing: true, found: false });
  await assert.rejects(service.choose({ subjectId: a, body: { characterId: 'wave' } }), { status: 503, code: 'v5_character_unavailable' });
  assert.deepEqual(await service.mine({ subjectId: a }), { characterId: null });
  assert.deepEqual((await follows.list({ productId: P, followerSubjectId: a })).map(({ createdAt, ...row }) => row), [{ handle: 'face_b' }]);
  assert.deepEqual((await follows.followers({ productId: P, followeeSubjectId: a })).map(({ createdAt, ...row }) => row), [{ subjectId: b, handle: 'face_b' }]);
  // 적용한 뒤: 같은 연결의 같은 질의가 칸을 읽는다
  await pool.query(await sql(MIGRATION));
  assert.deepEqual(await service.choose({ subjectId: b, body: { characterId: 'heart' } }), { characterId: 'heart' });
  assert.deepEqual(await handles.get({ productId: P, subjectId: b }), { ...plain, handle: 'face_b', createdAt: (await handles.get({ productId: P, subjectId: b })).createdAt, characterId: 'heart' });
  assert.deepEqual([...await handles.handlesFor({ productId: P, subjectIds: [a, b] })], [[a, { handle: 'face_a' }], [b, { handle: 'face_b', characterId: 'heart' }]], '고르지 않은 회원은 칸이 없다');
  assert.deepEqual((await follows.list({ productId: P, followerSubjectId: a })).map(({ createdAt, ...row }) => row), [{ handle: 'face_b', characterId: 'heart' }]);
  assert.deepEqual((await follows.followers({ productId: P, followeeSubjectId: a })).map(({ createdAt, ...row }) => row), [{ subjectId: b, handle: 'face_b', characterId: 'heart' }]);
  // 공개 아이디 줄이 아직 없는 회원: 줄을 만든 뒤 적는다. 다른 제품의 같은 번호는 건드리지 않는다.
  assert.deepEqual(await handles.setCharacter({ productId: P, subjectId: c, characterId: 'wave' }), { missing: false, found: false });
  assert.deepEqual(await service.choose({ subjectId: c, body: { characterId: 'rewind' } }), { characterId: 'rewind' });
  assert.match((await handles.get({ productId: P, subjectId: c })).handle, /^gardener-\d{4}$/);
  assert.equal((await handles.get({ productId: 'other', subjectId: b })), null);
  // 탈퇴: 계정 삭제가 공개 아이디 줄을 지우면 캐릭터도 없다
  await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3::jsonb)', [P, b, JSON.stringify({ version: 1, trees: [] })]);
  await createAccountRepo(pool).deleteAll({ productId: P, subjectId: b, subjectHash: subjectHash(b) });
  assert.equal(await handles.get({ productId: P, subjectId: b }), null);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM lovetree_account_handles WHERE product_id=$1 AND character_id='heart'", [P])).rows[0].n, 0, '탈퇴한 회원의 캐릭터가 남지 않는다');
  assert.deepEqual(await service.mine({ subjectId: c }), { characterId: 'rewind' }, '다른 회원의 것은 그대로다');
}));

test('#3213 PostgreSQL 내 차단 목록: 칸이 없는 구간에서는 전과 같고, 적용한 뒤에는 고른 회원만 별명 곁에 캐릭터가 있다', { skip }, async () => inSchema(async (pool) => {
  await applySchema(pool);
  const P = 'face', [a, b, c, d] = [sub(1), sub(2), sub(3), sub(4)], handles = createHandleRepo(pool), communityRepo = createCommunityRepo(pool);
  const service = createCommunityService({ communityRepo, handleRepo: handles, shareRepo: {}, workspaceRepo: {}, productId: P });
  for (const [id, handle] of [[b, 'face_b'], [c, 'face_c']]) await handles.create({ productId: P, subjectId: id, handle, source: 'chosen' });
  for (const id of [b, c, d]) await communityRepo.blockOwner({ productId: P, blockerSubjectId: a, blockedSubjectId: id });
  const list = async () => (await service.blockedOwners(a)).items.sort((x, y) => (String(x.handle) < String(y.handle) ? -1 : 1));
  await pool.query(await sql(ROLLBACK)); const before = await list();
  assert.deepEqual(before.map((x) => Object.keys(x).sort()), [['handle'], ['handle'], ['ref', 'unnamed']]);
  await pool.query(await sql(MIGRATION)); assert.deepEqual(await list(), before, '아무도 고르지 않았으면 같다');
  await handles.setCharacter({ productId: P, subjectId: c, characterId: 'rewind' });
  assert.deepEqual(await list(), [{ handle: 'face_b' }, { handle: 'face_c', characterId: 'rewind' }, before[2]]);
  assert.deepEqual((await service.blockedOwners(b)).items, []); assert.doesNotMatch(JSON.stringify(await list()), /sub_/, '내부 번호가 없다');
}));
