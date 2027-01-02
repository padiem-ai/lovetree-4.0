import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { applySchema, createPool } from '../server/db/postgres.js';
import { createV5TipsRepo } from '../server/db/v5-tips-postgres.js';
import { createV5ShowAsksRepo } from '../server/db/v5-show-asks-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { subjectHash } from '../server/account-service.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';
const url = process.env.LOVETREE_TEST_DATABASE_URL || '';
test('PostgreSQL 신청 갈래와 익명 제보의 원자적 저장 한도 및 탈퇴', { skip: !url }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url), productId = 'tipask-' + randomUUID(), subjectId = 'member-a';
  try {
    await applySchema(pool);
    const migration = await readFile(new URL('../server/db/migrations/v5-tipask-270102.sql', import.meta.url), 'utf8');
    await pool.query(migration); await pool.query(migration);
    await pool.query(`INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{"version":1,"trees":[]}'::jsonb)`, [productId, subjectId]);
    const asks = createV5ShowAsksRepo(pool), tips = createV5TipsRepo(pool);
    for (const [kind, letter] of [['cover','c'],['play','p']]) {
      const got = await asks.add({ productId, subjectId, id: 'ak.'+letter.repeat(24), kind, what:'신청', perDay:60, most:500 });
      assert.equal(got.row.kind, kind);
      assert.equal((await asks.remove({ productId, subjectId:'member-b', id:got.row.id })).removed, false);
    }
    const save = n => tips.add({ productId, id:'tp.'+String(n).padStart(24,'x'), ref:'abc@12', kind:'dead', text:'', most:3 });
    const sent = await Promise.all(Array.from({length:10}, (_, i) => save(i)));
    assert.equal(sent.filter(row => !row.full).length, 3);
    const rows = (await pool.query('SELECT * FROM lovetree_v5_tips WHERE product_id=$1', [productId])).rows;
    assert.equal(rows.length,3);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['created_at','kind','product_id','ref','text','tip_id']);
    await createAccountRepo(pool).deleteAll({ productId, subjectId, subjectHash:subjectHash(subjectId) });
    assert.equal((await asks.mine({ productId, subjectId, limit:10 })).rows.length,0);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM lovetree_v5_tips WHERE product_id=$1',[productId])).rows[0].n,3);
  } finally {
    for (const table of ['lovetree_v5_tips','lovetree_v5_show_asks','lovetree_workspaces','lovetree_account_deletions']) await pool.query('DELETE FROM '+table+' WHERE product_id=$1',[productId]).catch(()=>{});
    await pool.end();
  }
});

test('PostgreSQL 구형 표에서 새 갈래 적용과 되돌림은 자료를 보존한다', { skip: !url }, async () => {
  assertIsolatedTestDatabase(url);
  const pool = await createPool(url), client = await pool.connect(), schema = 'tipask_' + randomUUID().replaceAll('-','');
  const migration = await readFile(new URL('../server/db/migrations/v5-tipask-270102.sql', import.meta.url), 'utf8');
  const rollback = await readFile(new URL('../server/db/rollbacks/v5-tipask-270102-rollback.sql', import.meta.url), 'utf8');
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query(`CREATE TABLE lovetree_v5_show_asks (kind text NOT NULL CONSTRAINT lovetree_v5_show_asks_kind_check CHECK (kind IN ('open','sync'))) `);
    await client.query(`INSERT INTO lovetree_v5_show_asks VALUES ('open')`);
    await assert.rejects(client.query(`INSERT INTO lovetree_v5_show_asks VALUES ('cover')`), {code:'23514'});
    await client.query(migration); await client.query(migration);
    await client.query(`INSERT INTO lovetree_v5_show_asks VALUES ('cover')`);
    await assert.rejects(client.query(rollback));
    await client.query('ROLLBACK');
    assert.deepEqual((await client.query(`SELECT kind FROM lovetree_v5_show_asks ORDER BY kind`)).rows.map(row => row.kind), ['cover','open']);
    await client.query(`DELETE FROM lovetree_v5_show_asks WHERE kind='cover'`);
    await client.query(rollback); await client.query(rollback);
    assert.equal((await client.query(`SELECT to_regclass('lovetree_v5_tips') AS t`)).rows[0].t,null);
    assert.equal((await client.query(`SELECT kind FROM lovetree_v5_show_asks`)).rows[0].kind,'open');
    await assert.rejects(client.query(`INSERT INTO lovetree_v5_show_asks VALUES ('play')`), {code:'23514'});
  } finally {
    await client.query('ROLLBACK').catch(()=>{});
    await client.query(`DROP SCHEMA ${schema} CASCADE`);
    client.release(); await pool.end();
  }
});
