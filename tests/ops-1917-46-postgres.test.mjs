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

// #1917 46 3번(실제 DB): 일지 목록을 세 건씩 이어서 읽으면 날짜가 빈 일지와 같은 날 일지도 한 번씩 나오고, 한 번에 읽은 순서와 같다.
test('#1917 46 3번(실제 DB): 일지 목록 쪽 나눔은 날짜가 빈 일지와 같은 날 일지도 빠뜨리거나 두 번 내지 않는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const seoulDayOf = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(iso));
  try {
    await applySchema(pool);
    const repo = createFeedbackRepo(pool);
    const productId = 'lt-1917-j-' + suffix();
    const dates = ['2026-11-18', null, '2026-11-18', '2026-11-17', null, '2026-11-18', '2026-11-16'];
    for (let i = 0; i < dates.length; i += 1) {
      await repo.create({ productId, subjectId: null, kind: 'journal', category: 'other', title: '일지 ' + i, body: '본문 ' + i, score: 3, journalDate: dates[i], context: {} });
    }
    const seen = [];
    let before = null;
    for (let page = 0; page < 10; page += 1) {
      const rows = await repo.listJournals({ productId, before, limit: 3 });
      seen.push(...rows.map(row => Number(row.id)));
      if (rows.length < 3) break;
      const last = rows[rows.length - 1];
      before = { day: last.journalDate || seoulDayOf(last.createdAt), createdAt: last.createdAt, id: last.id };
    }
    const all = (await repo.listJournals({ productId, limit: 100 })).map(row => Number(row.id));
    assert.equal(seen.length, 7, '일곱 건 모두 보인다');
    assert.equal(new Set(seen).size, 7, '같은 일지가 두 번 나오지 않는다');
    assert.deepEqual(seen, all, '쪽으로 나눈 순서가 한 번에 읽은 순서와 같다');
  } finally {
    await pool.end();
  }
});

test('#1917 46 1번(실제 DB): 일지 목록은 글쓴이의 제품 역할(시험 계정·AI 고객·관리자·없음)을 함께 읽는다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  try {
    await applySchema(pool);
    const repo = createFeedbackRepo(pool);
    const productId = 'lt-1917-r-' + suffix();
    const testerSubject = 'sub_t_' + suffix();
    await pool.query('INSERT INTO lovetree_product_roles (product_id, subject_id, role) VALUES ($1, $2, $3)', [productId, testerSubject, 'tester']);
    await repo.create({ productId, subjectId: testerSubject, kind: 'journal', category: 'other', title: '시험', body: '본문', score: 3, journalDate: '2026-11-18', context: {} });
    await repo.create({ productId, subjectId: 'sub_plain_' + suffix(), kind: 'journal', category: 'other', title: '일반', body: '본문', score: 3, journalDate: '2026-11-17', context: {} });
    const rows = await repo.listJournals({ productId });
    assert.equal(rows.find(row => row.title === '시험').authorRole, 'tester');
    assert.equal(rows.find(row => row.title === '일반').authorRole, null);
  } finally {
    await pool.end();
  }
});
