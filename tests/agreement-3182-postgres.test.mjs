// #3182 동의 기록 표. 이 파일은 격리된 PostgreSQL 이 있을 때만 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createAgreementsRepo } from '../server/db/agreements-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : '격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';
const sql = (path) => readFile(new URL('../server/db/' + path, import.meta.url), 'utf8');
const tag = () => randomBytes(6).toString('hex');

test('#3182 표: 두 번 적용해도 줄이 그대로이고, 더한 줄 가운데 마지막을 읽고, 만 14세 확인이 없으면 거절한다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'agree-' + tag(), subjectId = 'member-' + tag();
  try {
    await applySchema(pool);
    const migration = await sql('migrations/agreements-261224.sql'), repo = createAgreementsRepo(pool);
    await pool.query(migration);
    assert.deepEqual(await repo.latest({ productId, subjectId }), { missing: false, row: null });
    await repo.add({ productId, subjectId, terms: 't1', privacy: 'p1', news: true });
    const added = await repo.add({ productId, subjectId, terms: 't2', privacy: 'p1', news: false });
    await pool.query(migration);
    assert.deepEqual(await repo.latest({ productId, subjectId }), added);
    assert.deepEqual([added.row.terms, added.row.news], ['t2', false]);
    const rows = await pool.query('SELECT terms_version, age14 FROM lovetree_agreements WHERE product_id = $1 ORDER BY agreement_id', [productId]);
    assert.deepEqual(rows.rows, [{ terms_version: 't1', age14: true }, { terms_version: 't2', age14: true }]);
    await assert.rejects(pool.query(
      "INSERT INTO lovetree_agreements (product_id, subject_id, terms_version, privacy_version, age14) VALUES ($1, 'x', 't', 'p', false)", [productId]
    ), /lovetree_agreements_age14_check/);
  } finally { await pool.end(); }
});

test('#3182 탈퇴: 내 동의 기록만 함께 삭제되고, 표가 없어도 탈퇴는 끝난다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = 'agree-' + tag(), repo = createAgreementsRepo(pool), accounts = createAccountRepo(pool);
  const leave = (subjectId) => accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
  try {
    await applySchema(pool);
    for (const subjectId of ['leaver', 'other']) await repo.add({ productId, subjectId, terms: 't1', privacy: 'p1', news: false });
    assert.equal((await leave('leaver')).tables.lovetree_agreements, 1);
    assert.equal((await repo.latest({ productId, subjectId: 'leaver' })).row, null);
    assert.equal((await repo.latest({ productId, subjectId: 'other' })).row.terms, 't1');
    await pool.query(await sql('rollbacks/agreements-261224-rollback.sql'));
    await pool.query(await sql('rollbacks/agreements-261224-rollback.sql')); // 두 번 실행해도 안전하다
    assert.deepEqual(await repo.latest({ productId, subjectId: 'other' }), { missing: true, row: null });
    const gone = await leave('other');
    assert.deepEqual([gone.deleted, gone.tables.lovetree_agreements], [true, 0]);
  } finally {
    try { await applySchema(pool); } finally { await pool.end(); }
  }
});
