import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {applySchema,createPool} from '../server/db/postgres.js';
import {createFollowRepo} from '../server/db/follows-postgres.js';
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

// #1924 57번: 팔로우 목록·팔로우 확인·풀기 SQL을 실제 스키마에서 돌린다(가짜 질의 시험은 SQL 글자만 본다).
// 공개 아이디가 없는 상대는 목록에서 빠지고, 어느 쪽이든 차단이 있으면 목록·확인 모두에서 빠진다.
test('#1924 57번 팔로우 목록·확인·풀기 SQL은 실제 스키마에서 차단·공개 아이디를 지킨다',{skip},async()=>{
 assertIsolatedTestDatabase(url);
 const pool=await createPool(url,{max:2});
 try{
  await applySchema(pool);
  const productId='follow-'+randomUUID().slice(0,8),repo=createFollowRepo(pool);
  await pool.query(`INSERT INTO lovetree_account_handles(product_id,subject_id,handle,source) VALUES ($1,'owner-a','fan_a','chosen'),($1,'owner-b','fan_b','chosen'),($1,'owner-c','fan_c','chosen')`,[productId]);
  await pool.query(`INSERT INTO lovetree_community_follows(product_id,follower_subject_id,followee_subject_id,created_at) VALUES
   ($1,'viewer','owner-a','2026-12-01T00:00:00Z'),($1,'viewer','owner-b','2026-12-02T00:00:00Z'),($1,'viewer','owner-c','2026-12-02T00:00:00Z'),($1,'viewer','no-handle','2026-12-03T00:00:00Z')`,[productId]);
  await pool.query(`INSERT INTO lovetree_community_blocks(product_id,blocker_subject_id,blocked_subject_id) VALUES ($1,'owner-c','viewer')`,[productId]);
  assert.deepEqual(await repo.list({productId,followerSubjectId:'viewer'}),[{handle:'fan_b',createdAt:'2026-12-02T00:00:00.000Z'},{handle:'fan_a',createdAt:'2026-12-01T00:00:00.000Z'}]);
  assert.equal(await repo.isFollowing({productId,followerSubjectId:'viewer',followeeSubjectId:'owner-a'}),true);
  assert.equal(await repo.isFollowing({productId,followerSubjectId:'viewer',followeeSubjectId:'owner-c'}),false,'상대가 나를 차단했으면 팔로우로 보지 않는다');
  assert.equal(await repo.isFollowing({productId,followerSubjectId:'other',followeeSubjectId:'owner-a'}),false);
  await repo.unfollow({productId,followerSubjectId:'viewer',followeeSubjectId:'owner-a'});
  assert.deepEqual((await repo.list({productId,followerSubjectId:'viewer'})).map(row=>row.handle),['fan_b']);
 }finally{
  await pool.end();
 }
});
