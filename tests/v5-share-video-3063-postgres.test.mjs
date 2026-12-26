// #3063 PostgreSQL. 칸이 없을 때 메모 공유는 그대로고, 칸이 있으면 메모 셋과 영상만 하나가 함께 있다.
// 둘러보기는 영상만 링크를 메모 링크 대신 고르지 않는다. 동시에 두 번 눌러도 영상만은 하나다.
// LOVETREE_TEST_DATABASE_URL 이 없으면 건너뛴다. 건너뛴 것은 통과가 아니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
import { ApiError } from '../server/errors.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : '격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';
const MIGRATION_URL = new URL('../server/db/migrations/share-video-mode-261223.sql', import.meta.url);
const ROLLBACK_URL = new URL('../server/db/rollbacks/share-video-mode-261223-rollback.sql', import.meta.url);

const tagOf = () => randomUUID().replaceAll('-', '').slice(0, 12);
const shareIdOf = (label, tag) => (label + tag).padEnd(24, '0').slice(0, 24);
const hashOf = () => randomBytes(32).toString('hex');

async function statusCounts(db) {
  const { rows } = await db.query(`SELECT status, count(*)::int AS n FROM lovetree_shares GROUP BY status ORDER BY status`);
  return rows.map(row => `${row.status}:${row.n}`);
}

async function wipe(pool, productId) {
  await pool.query('DELETE FROM lovetree_share_previews WHERE product_id=$1', [productId]).catch(() => {});
  await pool.query('DELETE FROM lovetree_shares WHERE product_id=$1', [productId]).catch(() => {});
  await pool.query('DELETE FROM lovetree_tree_discover WHERE product_id=$1', [productId]).catch(() => {});
  await pool.query('DELETE FROM lovetree_tree_visibility WHERE product_id=$1', [productId]).catch(() => {});
}

async function openShare(repo, { productId, subjectId, treeId, shareId, mode }) {
  const tokenHash = hashOf();
  const requestHash = 'ab'.repeat(32);
  await repo.createPreview({
    tokenHash, productId, subjectId, treeId, requestHash,
    expiresAt: new Date(Date.now() + 600_000).toISOString()
  });
  return repo.createShareWithPreview({
    productId, subjectId, shareId, treeId, entryMomentId: 'moment-a', view: 'book',
    momentCount: 2, tokenHash, requestHash, now: Date.now(), ...(mode ? { mode } : {})
  });
}

test('#3063 방식 칸 마이그레이션은 두 번 적용해도 링크 수와 상태가 그대로다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'lt-vidm-' + tagOf();
  const tag = tagOf();
  try {
    await applySchema(pool);
    const migration = await readFile(MIGRATION_URL, 'utf8');
    assert.match(migration, /이미 있는 링크의 수와 상태가 그대로/);
    assert.doesNotMatch(migration, /UPDATE\s+lovetree_shares/i);
    const before = await statusCounts(pool);
    await pool.query(migration);
    await pool.query(migration);
    assert.deepEqual(await statusCounts(pool), before, '이미 있는 링크의 수와 상태가 그대로');
    const column = await pool.query(
      `SELECT column_default, is_nullable FROM information_schema.columns
       WHERE table_schema='public' AND table_name='lovetree_shares' AND column_name='mode'`
    );
    assert.equal(column.rows[0]?.is_nullable, 'NO');
    assert.match(String(column.rows[0]?.column_default), /memo/);
    const index = await pool.query(
      `SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND indexname='lovetree_shares_video_active_idx'`
    );
    assert.match(String(index.rows[0]?.indexdef), /mode = 'video'/);
    assert.match(String(index.rows[0]?.indexdef), /status = 'active'/);
    const made = await createShareRepo(pool).create({
      productId, subjectId: 'owner-' + tag, shareId: shareIdOf('memo', tag), treeId: 'tree-' + tag,
      entryMomentId: 'moment-a', view: 'book', momentCount: 2
    });
    assert.equal(made.status, 'active');
    assert.equal(Object.hasOwn(made, 'mode'), false);
    const stored = await pool.query(`SELECT mode FROM lovetree_shares WHERE product_id=$1 AND share_id=$2`, [productId, made.shareId]);
    assert.equal(stored.rows[0].mode, 'memo');
    const videoId = shareIdOf('vid', tag);
    await pool.query(
      `INSERT INTO lovetree_shares (product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, moment_count, mode)
       VALUES ($1,$2,$3,$4,'moment-a','book',2,'video')`,
      [productId, videoId, 'owner-' + tag, 'tree-' + tag]
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO lovetree_shares (product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, moment_count, mode)
         VALUES ($1,$2,$3,$4,'moment-a','book',2,'video')`,
        [productId, shareIdOf('vi2', tag), 'owner-' + tag, 'tree-' + tag]
      ),
      (error) => error.code === '23505'
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO lovetree_shares (product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, moment_count, mode)
         VALUES ($1,$2,$3,$4,'moment-a','book',2,'clip')`,
        [productId, shareIdOf('bad', tag), 'owner-' + tag, 'tree-' + tag]
      ),
      (error) => error.code === '23514'
    );
  } finally {
    await wipe(pool, productId);
    await pool.end();
  }
});

test('#3063 방식 칸이 없으면 메모 공유는 그대로고 영상만은 만들지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = 'lt-vida-' + tagOf();
  const tag = tagOf();
  const subjectId = 'owner-' + tag;
  const treeId = 'tree-' + tag;
  await applySchema(pool);
  const client = await pool.connect();
  const bound = {
    transaction: async work => work(client),
    query: (...args) => client.query(...args),
    connect: async () => ({ query: (...args) => client.query(...args), release() {} })
  };
  try {
    await client.query('BEGIN');
    await client.query(await readFile(ROLLBACK_URL, 'utf8'));
    await client.query(await readFile(ROLLBACK_URL, 'utf8')); // 두 번 실행해도 안전하다
    const repo = createShareRepo(bound);
    const first = await openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf('m1', tag) });
    const second = await openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf('m2', tag) });
    assert.equal(first.status, 'created');
    assert.equal(second.status, 'created');
    assert.notEqual(first.share.shareId, second.share.shareId);
    await assert.rejects(
      () => openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf('v1', tag), mode: 'video' }),
      (error) => error instanceof ApiError && error.status === 503 && error.code === 'share_mode_unavailable'
    );
    const rows = await client.query(`SELECT count(*)::int AS n FROM lovetree_shares WHERE product_id=$1 AND status='active'`, [productId]);
    assert.equal(rows.rows[0].n, 2);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
  }
  try {
    const column = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema='public' AND table_name='lovetree_shares' AND column_name='mode'`
    );
    assert.equal(column.rows.length, 1, '거래를 되돌리면 방식 칸이 다시 있다');
  } finally {
    await pool.end();
  }
});

test('#3063 메모 셋과 영상만 하나를 함께 두고 하나씩 취소하면 둘러보기는 메모를 고른다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = 'lt-vidb-' + tagOf();
  const tag = tagOf();
  const subjectId = 'owner-' + tag;
  const treeId = 'tree-' + tag;
  const repo = createShareRepo(pool);
  try {
    await applySchema(pool);
    await pool.query(await readFile(MIGRATION_URL, 'utf8'));
    await pool.query(
      `INSERT INTO lovetree_tree_visibility (product_id, subject_id, tree_id, visibility) VALUES ($1,$2,$3,'public')`,
      [productId, subjectId, treeId]
    );
    await pool.query(
      `INSERT INTO lovetree_tree_discover (product_id, subject_id, tree_id, discover) VALUES ($1,$2,$3,true)`,
      [productId, subjectId, treeId]
    );
    const memoIds = [];
    for (const label of ['m1', 'm2', 'm3']) {
      const made = await openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf(label, tag) });
      assert.equal(made.status, 'created');
      assert.equal(Object.hasOwn(made.share, 'mode'), false);
      memoIds.push(made.share.shareId);
    }
    const video = await openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf('v1', tag), mode: 'video' });
    assert.equal(video.status, 'created');
    assert.equal(video.share.mode, 'video');
    const listed = await createCommunityRepo(pool).listDiscoverable({ productId, viewerSubjectId: null });
    const mine = listed.filter(row => row.treeId === treeId);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].shareId, memoIds[2]);
    assert.notEqual(mine[0].mode, 'video');
    const active = async () => {
      const { rows } = await pool.query(
        `SELECT mode, count(*)::int AS n FROM lovetree_shares
         WHERE product_id=$1 AND tree_id=$2 AND status='active' GROUP BY mode ORDER BY mode`,
        [productId, treeId]
      );
      return rows.map(row => `${row.mode}:${row.n}`).join(',');
    };
    assert.equal(await active(), 'memo:3,video:1');
    for (const shareId of [...memoIds, video.share.shareId]) {
      const revoked = await repo.revoke({ productId, subjectId, shareId });
      assert.equal(revoked.status, 'revoked');
    }
    assert.equal(await active(), '');
    const again = await openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf('v2', tag), mode: 'video' });
    assert.equal(again.status, 'created');
    assert.notEqual(again.share.shareId, video.share.shareId);
    assert.equal(await active(), 'video:1');
  } finally {
    await wipe(pool, productId);
    await pool.end();
  }
});

test('#3063 영상만을 동시에 두 번 만들어도 살아 있는 링크는 하나다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const productId = 'lt-vidc-' + tagOf();
  const tag = tagOf();
  const subjectId = 'owner-' + tag;
  const treeId = 'tree-' + tag;
  const repo = createShareRepo(pool);
  try {
    await applySchema(pool);
    await pool.query(await readFile(MIGRATION_URL, 'utf8'));
    const [left, right] = await Promise.all([
      openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf('va', tag), mode: 'video' }),
      openShare(repo, { productId, subjectId, treeId, shareId: shareIdOf('vb', tag), mode: 'video' })
    ]);
    assert.ok(left.status === 'created' || left.status === 'replayed');
    assert.ok(right.status === 'created' || right.status === 'replayed');
    assert.equal(left.share.shareId, right.share.shareId);
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM lovetree_shares
       WHERE product_id=$1 AND tree_id=$2 AND status='active' AND mode='video'`,
      [productId, treeId]
    );
    assert.equal(rows[0].n, 1);
  } finally {
    await wipe(pool, productId);
    await pool.end();
  }
});
