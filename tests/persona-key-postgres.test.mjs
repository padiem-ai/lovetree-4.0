// #2010: AI 고객 페르소나 키 — 실제 PostgreSQL(실제 schema.sql·migration)에서 저장소와 서비스를 돌린다.
// tests/*-postgres.test.mjs 묶음으로 CI 의 'PostgreSQL 저장·로그인 상태 검증'에서 돈다(연결 문자열이 없으면 건너뛴다).
// 키는 모두 이 시험 안에서 만든 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createPersonaKeyRepo } from '../server/db/persona-keys-postgres.js';
import { createAdminRoleRepo } from '../server/db/admin-roles-postgres.js';
import { createAdminRoleService, ROLE_AI_CUSTOMER } from '../server/admin-roles.js';
import { createPersonaKeyService, PERSONA_KEY_FAILURE_LIMIT, PERSONA_KEY_FAILURE_WINDOW_MS, PERSONA_SESSION_TTL_SECONDS } from '../server/persona-key.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : 'isolated PostgreSQL test database is not configured';
const TABLES = ['lovetree_persona_keys', 'lovetree_persona_sessions', 'lovetree_persona_key_logins'];

test('#2010 페르소나 키 migration 은 두 번 적용해도 같고, 되돌린 뒤 다시 적용된다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 1 });
  const client = await pool.connect();
  const schema = 'persona_' + randomUUID().replaceAll('-', '');
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    const migration = await readFile(new URL('../server/db/migrations/persona-keys-261203.sql', import.meta.url), 'utf8');
    const rollback = await readFile(new URL('../server/db/rollbacks/persona-keys-261203-rollback.sql', import.meta.url), 'utf8');
    await client.query(migration);
    await client.query(migration);
    const columns = async (table) => (await client.query('SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position', [schema, table])).rows.map((row) => row.column_name);
    assert.deepEqual(await columns('lovetree_persona_keys'), ['key_id', 'product_id', 'subject_id', 'key_hash', 'key_prefix', 'created_by', 'created_at', 'revoked_by', 'revoked_at', 'last_used_at']);
    assert.deepEqual(await columns('lovetree_persona_sessions'), ['session_hash', 'product_id', 'subject_id', 'key_id', 'created_at', 'expires_at']);
    assert.deepEqual(await columns('lovetree_persona_key_logins'), ['id', 'product_id', 'key_id', 'subject_id', 'outcome', 'reason', 'source_hash', 'logged_at']);
    const hash = 'a'.repeat(64);
    const insert = "INSERT INTO lovetree_persona_keys (key_id, product_id, subject_id, key_hash, key_prefix) VALUES ($1, 'p', 's', $2, 'ppk_01234567')";
    await client.query(insert, ['pk_0123456789abcdef', hash]);
    for (const [label, values, code] of [
      ['같은 해시는 두 번 들어가지 않는다', ['pk_fedcba9876543210', hash], '23505'],
      ['키 id 모양이 틀리면 거절', ['PK-not-an-id', 'b'.repeat(64)], '23514'],
      ['해시 모양이 틀리면 거절(원문을 넣을 수 없다)', ['pk_1111111111111111', 'ppk_plain_text_is_not_a_hash'.padEnd(64, 'x')], '23514']
    ]) {
      await client.query('SAVEPOINT bad');
      await assert.rejects(client.query(insert, values), (error) => error.code === code, label);
      await client.query('ROLLBACK TO SAVEPOINT bad');
    }
    await client.query('SAVEPOINT outcome');
    await assert.rejects(client.query("INSERT INTO lovetree_persona_key_logins (product_id, outcome, reason, source_hash) VALUES ('p', 'maybe', 'x', 'unknown')"), (error) => error.code === '23514');
    await client.query('ROLLBACK TO SAVEPOINT outcome');
    await client.query(rollback);
    await client.query(rollback); // 두 번 실행해도 안전하다
    for (const table of TABLES) assert.equal((await client.query('SELECT to_regclass($1) AS t', [schema + '.' + table])).rows[0].t, null, table + ' 가 지워졌다');
    await client.query(migration);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM lovetree_persona_keys')).rows[0].n, 0);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }
});

test('#2010 실제 표에서: 발급·로그인·세션·끊기·틀린 키 막기가 되고, DB 에 키 원문이 없으며, 탈퇴하면 함께 지워진다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 4 });
  try {
    await applySchema(pool);
    const tag = randomUUID().replaceAll('-', '');
    const productId = 'lt-persona-' + tag.slice(0, 12);
    const ai = 'sub_' + tag.slice(0, 32);
    const member = 'sub_' + tag.slice(0, 31) + (tag[31] === '0' ? '1' : '0');
    let nowMs = Date.parse('2026-12-03T00:00:00.000Z');
    const now = () => new Date(nowMs);
    await pool.query('INSERT INTO lovetree_product_roles (product_id, subject_id, role) VALUES ($1, $2, $3)', [productId, ai, ROLE_AI_CUSTOMER]);
    const admin = createAdminRoleService({ store: createAdminRoleRepo(pool), productId });
    const repo = createPersonaKeyRepo(pool);
    const service = createPersonaKeyService({ repo, admin, productId, now });

    await assert.rejects(() => service.issue({ subjectId: member, createdBy: 'operator:test' }), { code: 'persona_key_account_not_allowed' });
    const first = await service.issue({ subjectId: ai, createdBy: 'operator:test' });
    const second = await service.issue({ subjectId: ai, createdBy: 'operator:test' });
    assert.deepEqual((await service.list({ subjectId: ai })).map((row) => row.id).sort(), [first.key.id, second.key.id].sort());
    assert.deepEqual(await service.list({ subjectId: member }), []);

    const signed = await service.login({ key: first.plainKey, clientIp: '203.0.113.7' });
    assert.equal(signed.expiresAt, new Date(nowMs + PERSONA_SESSION_TTL_SECONDS * 1000).toISOString());
    assert.deepEqual(await service.sessionFor(signed.token), { subjectId: ai, keyId: first.key.id, expiresAt: signed.expiresAt });
    const other = await service.login({ key: second.plainKey, clientIp: '203.0.113.7' });
    assert.equal((await service.list({ subjectId: ai })).find((row) => row.id === first.key.id).lastUsedAt, now().toISOString());

    // DB 어디에도 키 원문·비밀 부분·세션 토큰이 없다(해시와 앞 글자만).
    const everything = JSON.stringify(await Promise.all(TABLES.map(async (table) => (await pool.query('SELECT * FROM ' + table + ' WHERE product_id = $1', [productId])).rows)));
    for (const secret of [first.plainKey, first.plainKey.slice(21), second.plainKey, signed.token, other.token, '203.0.113.7']) assert.equal(everything.includes(secret), false, 'DB 에 비밀 값이 있다');
    assert.ok(everything.includes(first.plainKey.slice(0, 12)), '구분용 앞 글자는 있다');

    // 끊으면 그 키의 세션이 바로 빠지고, 다른 키의 세션은 그대로다. 끊은 키로는 로그인되지 않는다.
    nowMs += 60_000;
    const revoked = await service.revoke({ keyId: first.key.id, revokedBy: 'operator:test' });
    assert.equal(revoked.sessionsEnded, 1);
    assert.equal(revoked.key.revokedAt, now().toISOString());
    assert.equal(await service.sessionFor(signed.token), null);
    assert.notEqual(await service.sessionFor(other.token), null);
    await assert.rejects(() => service.login({ key: first.plainKey, clientIp: '203.0.113.8' }), { status: 401, code: 'persona_key_invalid' });
    // 세션 행이 남아 있어도 끊은 키의 세션은 조회에서 빠진다.
    await repo.createSession({ sessionHash: 'c'.repeat(64), productId, subjectId: ai, keyId: first.key.id, expiresAt: new Date(nowMs + 86_400_000).toISOString(), at: now().toISOString() });
    assert.equal(await repo.findSession({ productId, sessionHash: 'c'.repeat(64), at: now().toISOString() }), null);
    nowMs += 1000;
    assert.equal((await service.revoke({ keyId: first.key.id, revokedBy: 'operator:other' })).key.revokedAt, revoked.key.revokedAt, '다시 끊어도 처음 끊은 때가 그대로다');
    await assert.rejects(() => service.revoke({ keyId: 'pk_' + '0'.repeat(16) }), { status: 404 });

    // 역할이 바뀌면 키가 맞아도 로그인도, 이미 받은 세션도 거절한다.
    await pool.query('DELETE FROM lovetree_product_roles WHERE product_id = $1 AND subject_id = $2', [productId, ai]);
    assert.equal(await service.sessionFor(other.token), null);
    await assert.rejects(() => service.login({ key: second.plainKey, clientIp: '203.0.113.9' }), { status: 401 });
    await pool.query('INSERT INTO lovetree_product_roles (product_id, subject_id, role) VALUES ($1, $2, $3)', [productId, ai, ROLE_AI_CUSTOMER]);
    assert.notEqual(await service.sessionFor(other.token), null);

    // 틀린 키 반복: 같은 곳에서 한도만큼 틀리면 맞는 키도 잠깐 막힌다. 다른 곳은 그대로, 창이 지나면 풀린다.
    const wrong = second.plainKey.slice(0, 21) + (second.plainKey[21] === 'A' ? 'B' : 'A') + second.plainKey.slice(22);
    for (let i = 0; i < PERSONA_KEY_FAILURE_LIMIT; i += 1) {
      nowMs += 1000;
      await assert.rejects(() => service.login({ key: wrong, clientIp: '198.51.100.20' }), { status: 401 });
    }
    await assert.rejects(() => service.login({ key: second.plainKey, clientIp: '198.51.100.20' }), (error) => error.status === 429 && error.code === 'persona_key_blocked' && error.details.retryAfterSeconds > 0);
    assert.ok((await service.login({ key: second.plainKey, clientIp: '198.51.100.21' })).token);
    nowMs += PERSONA_KEY_FAILURE_WINDOW_MS;
    assert.ok((await service.login({ key: second.plainKey, clientIp: '198.51.100.20' })).token);

    // 세션은 만료된다(만료된 행은 다음 로그인 때 치운다). 키에는 만료가 없다.
    nowMs += PERSONA_SESSION_TTL_SECONDS * 1000 + 1000;
    assert.equal(await service.sessionFor(other.token), null);
    const later = await service.login({ key: second.plainKey, clientIp: '198.51.100.22' });
    assert.notEqual(await service.sessionFor(later.token), null);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_persona_sessions WHERE product_id = $1', [productId])).rows[0].n, 1, '만료된 세션 행은 치워졌다');

    // 로그인 기록: 성공·실패와 이유가 남는다.
    const reasons = (await pool.query("SELECT outcome, reason, count(*)::int AS n FROM lovetree_persona_key_logins WHERE product_id = $1 GROUP BY outcome, reason", [productId])).rows;
    const count = (outcome, reason) => reasons.find((row) => row.outcome === outcome && row.reason === reason)?.n ?? 0;
    assert.equal(count('success', 'ok'), 5);
    assert.equal(count('failure', 'wrong_key'), PERSONA_KEY_FAILURE_LIMIT);
    assert.equal(count('failure', 'revoked'), 1);
    assert.equal(count('failure', 'not_ai_customer'), 1);

    // 계정 탈퇴는 그 계정의 키·세션·로그인 기록을 함께 지운다.
    await createAccountRepo(pool).deleteAll({ productId, subjectId: ai, subjectHash: subjectHash(ai), at: now().toISOString() });
    for (const table of TABLES) assert.equal((await pool.query('SELECT count(*)::int AS n FROM ' + table + ' WHERE product_id = $1 AND subject_id = $2', [productId, ai])).rows[0].n, 0, table);
    assert.equal(await service.sessionFor(later.token), null);
  } finally {
    await pool.end();
  }
});
