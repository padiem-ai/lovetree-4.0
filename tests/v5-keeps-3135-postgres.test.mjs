// #3213 체험 기록 표(lovetree_v5_keeps)의 실제 PostgreSQL 시험. 격리 데이터베이스에서만 돈다(이 컴퓨터에서는 건너뜀).
// 적용 파일을 두 번 돌려도 같고, 되돌리기 파일을 두 번 돌려도 오류 없이 표만 사라진다. 판 번호 충돌과 탈퇴 삭제도 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';

async function runSql(pool, sql) {
  const lines = sql.split('\n').filter(line => !line.trim().startsWith('--')).join('\n');
  const statements = [];
  let buf = '', quoted = false, i = 0;
  while (i < lines.length) {
    if (lines.startsWith('$$', i)) { quoted = !quoted; buf += '$$'; i += 2; continue; }
    const c = lines[i];
    if (c === ';' && !quoted) { if (buf.trim()) statements.push(buf.trim()); buf = ''; } else buf += c;
    i += 1;
  }
  if (buf.trim()) statements.push(buf.trim());
  for (const statement of statements) await pool.query(statement);
}

test('PostgreSQL: 체험 기록 표 적용 두 번·되돌리기 두 번·판 번호 충돌·탈퇴 삭제', { skip }, async () => {
  const { applySchema, createPool, createWorkspaceRepo } = await import('../server/db/postgres.js');
  const { createV5KeepsRepo } = await import('../server/db/v5-keeps-postgres.js');
  const { createAccountRepo } = await import('../server/db/account-postgres.js');
  const { subjectHash } = await import('../server/account-service.js');
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js');
  const { createTree } = await import('../src/domain.js');
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 4 });
  const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const productId = 'lt-keep-' + tag, owner = 'owner' + tag, other = 'other' + tag;
  const migration = await readFile(new URL('../server/db/migrations/v5-keeps-261226.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-keeps-261226-rollback.sql', import.meta.url), 'utf8');
  try {
    await applySchema(pool);
    await runSql(pool, migration);
    await runSql(pool, migration);
    const columns = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_keeps'
        ORDER BY ordinal_position`
    );
    assert.deepEqual(columns.rows.map(row => row.column_name), ['product_id', 'subject_id', 'rev', 'data', 'updated_at']);

    const workspace = createWorkspaceRepo(pool);
    for (const subjectId of [owner, other]) {
      const saved = await workspace.commit({
        productId, subjectId, doc: { version: 1, prefs: {}, trees: [createTree({ subject: '윤슬', note: '순간', emotion: '설렘', date: '2026-12-01', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, '2026-12-01T00:00:00.000Z')] },
        expectedRevision: 0, clientKey: 'keep-seed-' + subjectId, requestHash: ('keep' + subjectId).padEnd(64, 'a').slice(0, 64)
      });
      assert.equal(saved.status, 'saved');
    }
    const repo = createV5KeepsRepo(pool);
    // #3376: 기록 줄이 없는 회원의 저장은 이 실패로 오고, 서비스가 409 workspace_required 로 바꾼다. 회원 표의 외래키 이름이 모두 같은 꼴이어야 한다.
    const { noWorkspace } = await import('../server/first-save.js');
    await assert.rejects(repo.save({ productId, subjectId: 'fresh' + tag, expectedRev: 0, data: {} }), error => noWorkspace(error));
    const keys = await pool.query("SELECT conname FROM pg_constraint WHERE contype = 'f' AND confrelid = 'lovetree_workspaces'::regclass AND conrelid::regclass::text LIKE 'lovetree_v5_%'");
    assert.ok(keys.rows.length >= 8);
    assert.deepEqual(keys.rows.map(row => row.conname).filter(name => !noWorkspace({ code: '23503', constraint: name })), []);
    assert.deepEqual(await repo.read({ productId, subjectId: owner }), { missing: false, subjectId: owner, rev: 0, data: {}, updatedAt: null });
    const data = { stubs: { '노래|무대|2026-12-01': { at: 1700000000000, last: 1700000001000, n: 1, m: 2 } }, taste: { v: { on: ['p:레미'], off: [] } } };
    const saved = await repo.save({ productId, subjectId: owner, expectedRev: 0, data });
    assert.deepEqual([saved.missing, saved.conflict, saved.rev, saved.data], [false, false, 1, data]);
    const conflict = await repo.save({ productId, subjectId: owner, expectedRev: 0, data: { stubs: {} } });
    assert.deepEqual([conflict.missing, conflict.conflict, conflict.rev, conflict.data], [false, true, 1, data], '판이 어긋나면 지금 값을 돌려준다');
    const next = { ...data, stubs: { ...data.stubs, '다른|무대|2026-12-02': { at: 1700000002000, last: 1700000002000, n: 1, m: 1 } } };
    assert.deepEqual([(await repo.save({ productId, subjectId: owner, expectedRev: 1, data: next })).rev], [2]);
    assert.deepEqual((await repo.read({ productId, subjectId: owner })).data, next);
    assert.deepEqual((await repo.read({ productId, subjectId: other })).data, {}, '다른 회원은 자기 것만 본다');

    // #3376 나만 보는 공연 속마음: 이 칸을 모르는 옛 화면의 저장에도 남고, 운영센터의 고객 화면에는 나오지 않는다.
    const { createV5KeepService } = await import('../server/v5-keep-service.js');
    const { createAdminCustomersRepo } = await import('../server/db/admin-customers-postgres.js');
    const keeps = createV5KeepService({ repo, productId }), secret = '나만 보는 말 ' + tag, says = { '노래|무대|2026-12-01': { at: 1700000003000, text: secret, feel: '뭉클' } };
    assert.equal((await keeps.save({ subjectId: owner, body: { data: { ...next, says }, rev: 2 } })).rev, 3);
    assert.deepEqual((await keeps.save({ subjectId: owner, body: { data: next, rev: 3 } })).data.says, says);
    assert.deepEqual((await keeps.read({ subjectId: other })).data, {});
    const customers = createAdminCustomersRepo(pool);
    for (const shown of [await customers.list({ productId }), await customers.detail({ productId, subjectId: owner })]) assert.ok(!JSON.stringify(shown).includes(secret));

    // 탈퇴는 워크스페이스보다 먼저 이 표의 줄을 지운다.
    const accounts = createAccountRepo(pool);
    await accounts.deleteAll({ productId, subjectId: owner, subjectHash: subjectHash(owner), at: '2026-12-01T00:00:00.000Z' });
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_v5_keeps WHERE product_id = $1 AND subject_id = $2', [productId, owner])).rows[0].n, 0);
    await repo.save({ productId, subjectId: other, expectedRev: 0, data: { taste: { v: { on: [], off: [] } } } });

    await runSql(pool, rollback);
    await runSql(pool, rollback);
    assert.equal((await pool.query("SELECT to_regclass('lovetree_v5_keeps') AS t")).rows[0].t, null, '되돌리기 두 번에도 표만 사라진다');
    assert.deepEqual((await repo.read({ productId, subjectId: other })).missing, true, '표가 없으면 읽기는 missing 이다');
    assert.equal((await repo.save({ productId, subjectId: other, expectedRev: 0, data: {} })).missing, true);
  } finally {
    await pool.end();
  }
});
