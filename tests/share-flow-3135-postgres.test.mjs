// #3135 공유 흐름 표. 이 파일은 CI 의 PostgreSQL 에서만 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createShareFlowRepo, foldShareFlowForSubject } from '../server/db/share-flow-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';

const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
const skip = url ? false : '격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';

function product() {
  return 'flow-' + randomBytes(6).toString('hex');
}

test('#3135 표 칸과 두 번 적용', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = product();
  try {
    await applySchema(pool);
    const migration = await readFile(new URL('../server/db/migrations/share-flow-261223.sql', import.meta.url), 'utf8');
    await pool.query(migration);
    await pool.query(migration);
    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'lovetree_share_flow' ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map((row) => row.column_name), ['product_id', 'day', 'surface', 'step', 'audience', 'share_id', 'count']);
    assert.equal(columns.rows.some((row) => /subject|email|user_agent|hash|^ip$/i.test(row.column_name)), false);
    const repo = createShareFlowRepo(pool);
    assert.equal(await repo.add({ productId, day: '2026-03-02', surface: 'v5', step: 'open', audience: 'guest', shareId: 's'.repeat(24) }), true);
    await pool.query(migration);
    const rows = await repo.rowsFor({ productId });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 1, '다시 적용해도 숫자는 그대로');
  } finally {
    await pool.end();
  }
});

test('#3135 동시에 100번 더하기', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 8 });
  const productId = product();
  const shareId = 'c'.repeat(24);
  try {
    await applySchema(pool);
    const repo = createShareFlowRepo(pool);
    await Promise.all(Array.from({ length: 100 }, () => repo.add({
      productId, day: '2026-03-02', surface: 'v51', step: 'open', audience: 'member', shareId
    })));
    const rows = await repo.rowsFor({ productId });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 100);
  } finally {
    await pool.end();
  }
});

test('#3135 탈퇴하면 그 공유 번호의 합계를 빈 번호로 합친다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = product();
  const owner = 'owner-' + randomBytes(4).toString('hex');
  const other = 'other-' + randomBytes(4).toString('hex');
  const shareId = 'a'.repeat(24);
  const otherShare = 'b'.repeat(24);
  const accounts = createAccountRepo(pool);
  const shares = createShareRepo(pool);
  const repo = createShareFlowRepo(pool);
  try {
    await applySchema(pool);
    for (const subjectId of [owner, other]) {
      await pool.query(
        `INSERT INTO lovetree_workspaces(product_id, subject_id, doc) VALUES ($1, $2, '{"version":1,"trees":[]}'::jsonb)`,
        [productId, subjectId]
      );
    }
    await accounts.upsertEmail({ productId, subjectId: owner, email: `${owner}@example.invalid` });
    await shares.create({ productId, shareId, subjectId: owner, treeId: 'tree-1', entryMomentId: 'moment-1', view: 'book', momentCount: 1 });
    await shares.create({ productId, shareId: otherShare, subjectId: other, treeId: 'tree-2', entryMomentId: 'moment-1', view: 'book', momentCount: 1 });
    for (let i = 0; i < 3; i += 1) {
      await repo.add({ productId, day: '2026-03-02', surface: 'v5', step: 'open', audience: 'guest', shareId });
    }
    await repo.add({ productId, day: '2026-03-02', surface: 'v5', step: 'open', audience: 'guest', shareId: '' });
    await repo.add({ productId, day: '2026-03-02', surface: 'v5', step: 'open', audience: 'guest', shareId: otherShare });
    const outcome = await accounts.deleteAll({ productId, subjectId: owner, subjectHash: subjectHash(owner) });
    assert.equal(outcome.deleted, true);
    const rows = await repo.rowsFor({ productId });
    assert.equal(rows.some((row) => row.shareId === shareId), false);
    assert.equal(rows.find((row) => row.shareId === '')?.count, 4);
    assert.equal(rows.find((row) => row.shareId === otherShare)?.count, 1);
    assert.equal((await pool.query('SELECT 1 FROM lovetree_shares WHERE product_id=$1 AND subject_id=$2', [productId, owner])).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM lovetree_shares WHERE product_id=$1 AND share_id=$2', [productId, otherShare])).rowCount, 1);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      assert.equal(await foldShareFlowForSubject(client, productId, other), 1);
      await client.query('ROLLBACK');
    } finally { client.release(); }
  } finally {
    await pool.end();
  }
});

test('#3135 표가 없어도 세지 않을 뿐이고 탈퇴는 끝난다', { skip }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url, { max: 2 });
  const productId = product();
  const subjectId = 'leaver-' + randomBytes(4).toString('hex');
  const accounts = createAccountRepo(pool);
  const repo = createShareFlowRepo(pool);
  try {
    await applySchema(pool);
    await pool.query(
      `INSERT INTO lovetree_workspaces(product_id, subject_id, doc) VALUES ($1, $2, '{"version":1,"trees":[]}'::jsonb)`,
      [productId, subjectId]
    );
    await accounts.upsertEmail({ productId, subjectId, email: `${subjectId}@example.invalid` });
    await pool.query('DROP TABLE lovetree_share_flow');
    assert.equal(await repo.add({ productId, day: '2026-03-02', surface: 'v5', step: 'open', audience: 'guest', shareId: '' }), false);
    const outcome = await accounts.deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) });
    assert.equal(outcome.deleted, true);
    assert.equal(outcome.tables.lovetree_share_flow, 0);
    assert.equal((await pool.query('SELECT 1 FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=$2', [productId, subjectId])).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM lovetree_account_emails WHERE product_id=$1 AND subject_id=$2', [productId, subjectId])).rowCount, 0);
  } finally {
    try { await applySchema(pool); }
    finally { await pool.end(); }
  }
});
