import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleStageMomentsSql } from '../server/db/stage-visibility-sql.js';
import { createSameMomentRepo } from '../server/db/same-moment-postgres.js';

// #2344: 무대 조회 SQL에 비공개 표식 거름이 들어 있어야 한다(같은 순간 조회도 이 SQL을 거친다).
test('#2344 무대 SQL은 비공개 표식 순간을 거른다', () => {
  const sql = visibleStageMomentsSql();
  for (const fragment of ["p.moment->>'visibility' = 'private'", "p.moment->>'public' = 'false'", "p.moment->>'private' = 'true'"]) {
    assert.ok(sql.includes(fragment), fragment);
  }
});

test('#2344 같은 순간 조회도 무대 SQL 거름을 거친다', async () => {
  const queries = [];
  const pool = { query: async (sql) => { queries.push(sql); return { rows: [] }; } };
  const repo = createSameMomentRepo(pool);
  await repo.candidates({ productId: 'p', shareId: 's'.repeat(24), momentId: 'm0' });
  assert.equal(queries.length, 1);
  assert.ok(queries[0].includes("p.moment->>'visibility' = 'private'"), '같은 순간 SQL에도 거름이 있다');
  assert.ok(queries[0].includes("p.moment->>'public' = 'false'"), '같은 순간 SQL에도 거름이 있다');
  assert.ok(queries[0].includes("p.moment->>'private' = 'true'"), '같은 순간 SQL에도 거름이 있다');
});
