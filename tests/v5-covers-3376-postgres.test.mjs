import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const url=process.env.LOVETREE_TEST_DATABASE_URL||'';
test('PostgreSQL 배경 표 적용 두 번, 계정 분리, 탈퇴 및 표 없음', {skip:!url},async()=>{
 const {assertIsolatedTestDatabase}=await import('../server/testing/isolated-test-database.js');
 assertIsolatedTestDatabase(url);
 const {applySchema,createPool,createWorkspaceRepo}=await import('../server/db/postgres.js');
 const {createV5CoversRepo}=await import('../server/db/v5-covers-postgres.js');
 const {createAccountRepo}=await import('../server/db/account-postgres.js');
 const {subjectHash}=await import('../server/account-service.js');
 const {createTree}=await import('../src/domain.js');
 const pool=await createPool(url,{max:4}),productId='cover-'+Date.now().toString(36),a='owner-a',b='owner-b',id='abcde123456';
 const migration=await readFile(new URL('../server/db/migrations/v5-covers-270102.sql',import.meta.url),'utf8'),rollback=await readFile(new URL('../server/db/rollbacks/v5-covers-270102-rollback.sql',import.meta.url),'utf8');
 try{
  await applySchema(pool);await pool.query(migration);await pool.query(migration);
  const workspace=createWorkspaceRepo(pool),repo=createV5CoversRepo(pool);
  for(const subjectId of [a,b]){
   const t=createTree({subject:'시험',note:'시험',emotion:'설렘',date:'2026-01-01',url:'https://www.youtube.com/watch?v='+id},'2026-01-01T00:00:00.000Z');
   assert.equal((await workspace.commit({productId,subjectId,doc:{version:1,prefs:{},trees:[t]},expectedRevision:0,clientKey:'cover-'+subjectId,requestHash:subjectId.padEnd(64,'a')})).status,'saved');
  }
  const owner={productId,subjectId:a},other={productId,subjectId:b};
  assert.deepEqual((await repo.save({...owner,cover:{id,y:40}})).cover,{id,y:40});
  assert.deepEqual((await repo.save({...owner,cover:{id,y:80}})).cover,{id,y:80});
  assert.equal((await repo.read(other)).cover,null);
  await repo.save({...other,cover:{id,y:20}});
  await createAccountRepo(pool).deleteAll({...owner,subjectHash:subjectHash(a),at:'2026-01-01T00:00:00.000Z'});
  assert.equal((await repo.read(owner)).cover,null);assert.deepEqual((await repo.read(other)).cover,{id,y:20});
  await repo.save({...other,cover:null});assert.equal((await repo.read(other)).cover,null);
  await pool.query(rollback);await pool.query(rollback);assert.equal((await repo.read(other)).missing,true);assert.equal((await repo.save({...other,cover:{id,y:90}})).missing,true);
 }finally{await pool.end()}
});
