// #1917 46번(실제 PostgreSQL) — 운영센터 글 목록의 이어서 읽기 자리가 같은 밀리초에 쓴 글도 빠뜨리거나 두 번 내지 않는다.
// 격리된 시험 DB에서만 돈다(LOVETREE_TEST_DATABASE_URL). 운영 DB에는 닿지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createFeedbackRepo } from '../server/db/feedback-postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const suffix = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

test('#1917 46 2번(실제 DB): 목록을 세 건씩 이어서 읽으면 일곱 건이 한 번씩 나오고 최신 순서가 이어진다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  try {
    await applySchema(pool);
    const repo = createFeedbackRepo(pool);
    const productId = 'lt-1917-' + suffix();
    // 연달아 쓰면 같은 밀리초에 든 글이 생긴다 — 그 경우를 일부러 섞는다.
    for (let i = 0; i < 7; i += 1) {
      await repo.create({ productId, subjectId: null, kind: 'opinion', category: 'bug', title: '글 ' + i, body: '본문 ' + i, context: {} });
    }
    const seen = [];
    let before = null;
    for (let page = 0; page < 10; page += 1) {
      const rows = await repo.list({ productId, before, limit: 3 });
      seen.push(...rows.map(row => Number(row.id)));
      if (rows.length < 3) break;
      const last = rows[rows.length - 1];
      before = { createdAt: last.createdAt, id: last.id };
    }
    assert.equal(seen.length, 7, '일곱 건 모두 보인다');
    assert.equal(new Set(seen).size, 7, '같은 글이 두 번 나오지 않는다');
    assert.deepEqual(seen, [...seen].sort((a, b) => b - a), '최신 순서가 이어진다');
  } finally {
    await pool.end();
  }
});
