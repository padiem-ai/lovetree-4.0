import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createPool} from '../server/db/postgres.js';
import {assertIsolatedTestDatabase} from '../server/testing/isolated-test-database.js';

const url=process.env.LOVETREE_TEST_DATABASE_URL||'';
const skip=url?false:'isolated PostgreSQL test database is not configured';

test('#1426 follows migration applies twice, rolls back and reapplies in an isolated schema',{skip},async()=>{
 assertIsolatedTestDatabase(url);
 const pool=await createPool(url,{max:1});
 const client=await pool.connect();
 const schema='follows_'+randomUUID().replaceAll('-','');
 try{
  await client.query('BEGIN');
  await client.query(`CREATE SCHEMA ${schema}`);
  await client.query(`SET LOCAL search_path TO ${schema}`);
  const migration=await readFile(new URL('../server/db/migrations/community-follows-261202.sql',import.meta.url),'utf8');
  const rollback=await readFile(new URL('../server/db/rollbacks/community-follows-261202-rollback.sql',import.meta.url),'utf8');
  await client.query(migration);
  await client.query(migration);
  const {rows}=await client.query(`SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='lovetree_community_follows' ORDER BY ordinal_position`,[schema]);
  assert.deepEqual(rows.map(row=>row.column_name),['product_id','follower_subject_id','followee_subject_id','created_at']);
  const index=await client.query(`SELECT 1 FROM pg_indexes WHERE schemaname=$1 AND indexname='lovetree_community_follows_followee_idx'`,[schema]);
  assert.equal(index.rowCount,1);
  const insert=`INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id) VALUES('test','alice','bob')`;
  await client.query(insert);
  await client.query('SAVEPOINT collision');
  await assert.rejects(client.query(insert),error=>error.code==='23505');
  await client.query('ROLLBACK TO SAVEPOINT collision');
  await client.query('SAVEPOINT self_follow');
  await assert.rejects(client.query(`INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id) VALUES('test','alice','alice')`),error=>error.code==='23514');
  await client.query('ROLLBACK TO SAVEPOINT self_follow');
  await client.query(rollback);
  assert.equal((await client.query(`SELECT to_regclass($1) AS t`,[schema+'.lovetree_community_follows'])).rows[0].t,null);
  await client.query(migration);
  assert.equal((await client.query(`SELECT count(*)::int AS n FROM lovetree_community_follows`)).rows[0].n,0);
 }finally{
  await client.query('ROLLBACK').catch(()=>{});
  client.release();
  await pool.end();
 }
});
