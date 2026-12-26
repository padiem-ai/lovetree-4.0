import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {applySchema,createPool} from '../server/db/postgres.js';
import {createPeopleProfileRepo} from '../server/db/people-profiles-postgres.js';
import {assertIsolatedTestDatabase} from '../server/testing/isolated-test-database.js';

// #2824 C단계 사람 프로필 표: 마이그레이션 재실행·되돌리기·다시 적용, 저장소 SQL(바꾼 칸만 저장, 한마디 숨김과 처리 기록).
const url=process.env.LOVETREE_TEST_DATABASE_URL||'';
const skip=url?false:'isolated PostgreSQL test database is not configured';
const MIGRATION=new URL('../server/db/migrations/people-profiles-261218.sql',import.meta.url);
const ROLLBACK=new URL('../server/db/rollbacks/people-profiles-261218-rollback.sql',import.meta.url);

test('#2824 C 사람 프로필 마이그레이션: 두 번 적용해도 같고, 되돌린 뒤 다시 적용된다',{skip},async()=>{
 assertIsolatedTestDatabase(url);
 const pool=await createPool(url,{max:1});
 await applySchema(pool);
 const client=await pool.connect();
 const schema='profiles_'+randomUUID().replaceAll('-','');
 try{
  await client.query('BEGIN');
  await client.query(`CREATE SCHEMA ${schema}`);
  await client.query(`SET LOCAL search_path TO ${schema}`);
  // 처리 기록 표는 이미 운영에 있으니, 옛 허용값(#2824 전) 그대로 격리 스키마에 만든다.
  await client.query(`CREATE TABLE lovetree_community_moderation_audit (LIKE public.lovetree_community_moderation_audit INCLUDING DEFAULTS INCLUDING IDENTITY)`);
  await client.query(`ALTER TABLE lovetree_community_moderation_audit ADD CONSTRAINT lovetree_community_moderation_audit_action_check
   CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction','appeal_accepted','appeal_rejected'))`);
  const migration=await readFile(MIGRATION,'utf8'),rollback=await readFile(ROLLBACK,'utf8');
  await client.query(migration);
  await client.query(migration);
  const columns=await client.query(`SELECT column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema=$1 AND table_name='lovetree_people_profiles' ORDER BY ordinal_position`,[schema]);
  assert.deepEqual(columns.rows.map(row=>[row.column_name,row.data_type,row.is_nullable]),[
   ['product_id','text','NO'],['subject_id','text','NO'],['rep_tree_id','text','YES'],['bio','text','YES'],
   ['text_hidden_at','timestamp with time zone','YES'],['text_hidden_by','text','YES'],['updated_at','timestamp with time zone','NO']]);
  assert.equal(columns.rows.some(row=>/name|email|phone/.test(row.column_name)),false,'실명·연락처 칸은 없다');
  const insert=`INSERT INTO lovetree_people_profiles(product_id,subject_id,bio) VALUES('t','alice',$1)`;
  await client.query(insert,['가'.repeat(60)]);
  await client.query('SAVEPOINT dup');
  await assert.rejects(client.query(insert,['다시']),error=>error.code==='23505','한 사람 한 줄');
  await client.query('ROLLBACK TO SAVEPOINT dup');
  await client.query('SAVEPOINT long');
  await assert.rejects(client.query(`INSERT INTO lovetree_people_profiles(product_id,subject_id,bio) VALUES('t','bob',$1)`,['가'.repeat(61)]),error=>error.code==='23514','61자는 표가 거절한다');
  await client.query('ROLLBACK TO SAVEPOINT long');
  const audit=action=>client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id) VALUES('t','member','alice',$1,'admin')`,[action]);
  await audit('hide_profile_text');
  await audit('restore_profile_text');
  // 되돌리기: 새 처리 기록 행을 먼저 지운 뒤 쓴다(파일 머리말대로). 표가 사라지고 옛 허용값으로 돌아간다.
  await client.query(`DELETE FROM lovetree_community_moderation_audit WHERE action IN ('hide_profile_text','restore_profile_text')`);
  await client.query(rollback);
  await client.query(rollback); // 두 번 실행해도 안전하다
  assert.equal((await client.query(`SELECT to_regclass($1) AS t`,[schema+'.lovetree_people_profiles'])).rows[0].t,null);
  await client.query('SAVEPOINT narrowed');
  await assert.rejects(audit('hide_profile_text'),error=>error.code==='23514');
  await client.query('ROLLBACK TO SAVEPOINT narrowed');
  await audit('appeal_accepted');
  await client.query(migration);
  assert.equal((await client.query(`SELECT count(*)::int AS n FROM lovetree_people_profiles`)).rows[0].n,0);
  await audit('hide_profile_text');
 }finally{
  await client.query('ROLLBACK').catch(()=>{});
  client.release();
  await pool.end();
 }
});

test('#2824 C 사람 프로필 저장소: 바꾼 칸만 저장하고, 숨김은 처리 기록과 함께 바뀐다',{skip},async()=>{
 assertIsolatedTestDatabase(url);
 const pool=await createPool(url,{max:2});
 const productId='profile-'+randomUUID().slice(0,8),repo=createPeopleProfileRepo(pool);
 try{
  await applySchema(pool);
  await pool.query(await readFile(MIGRATION,'utf8'));
  assert.equal(await repo.get({productId,subjectId:'alice'}),null);
  const first=await repo.save({productId,subjectId:'alice',bio:'계절별 노래 모음',repTreeId:undefined});
  assert.equal(first.bio,'계절별 노래 모음');
  assert.equal(first.repTreeId,null);
  const second=await repo.save({productId,subjectId:'alice',bio:undefined,repTreeId:'tree-1'});
  assert.equal(second.bio,'계절별 노래 모음','한마디는 그대로');
  assert.equal(second.repTreeId,'tree-1');
  const cleared=await repo.save({productId,subjectId:'alice',bio:null,repTreeId:undefined});
  assert.equal(cleared.bio,null);
  assert.equal(cleared.repTreeId,'tree-1');
  await repo.save({productId,subjectId:'bob',bio:'안녕',repTreeId:null});
  await assert.rejects(repo.save({productId,subjectId:'carol',bio:'가'.repeat(61)}),error=>error.code==='23514');
  const many=await repo.loadMany({productId,subjectIds:['alice','bob','nobody','bob']});
  assert.deepEqual([...many.keys()].sort(),['alice','bob']);
  assert.equal(many.get('bob').bio,'안녕');
  assert.deepEqual(await repo.setTextHidden({productId,subjectId:'nobody',hidden:true,actorSubjectId:'admin'}),{found:false});
  assert.deepEqual(await repo.setTextHidden({productId,subjectId:'bob',hidden:true,actorSubjectId:'admin',reason:'광고'}),{found:true,changed:true});
  assert.deepEqual(await repo.setTextHidden({productId,subjectId:'bob',hidden:true,actorSubjectId:'admin'}),{found:true,changed:false});
  const hidden=await repo.get({productId,subjectId:'bob'});
  assert.equal(typeof hidden.textHiddenAt,'string');
  // 주인이 다시 써도 숨김 표시는 남는다.
  const resaved=await repo.save({productId,subjectId:'bob',bio:'다시',repTreeId:undefined});
  assert.equal(typeof resaved.textHiddenAt,'string');
  assert.deepEqual(await repo.setTextHidden({productId,subjectId:'bob',hidden:false,actorSubjectId:'admin'}),{found:true,changed:true});
  assert.equal((await repo.get({productId,subjectId:'bob'})).textHiddenAt,null);
  const {rows}=await pool.query(`SELECT target_type,target_id,action,actor_subject_id,reason FROM lovetree_community_moderation_audit WHERE product_id=$1 ORDER BY id`,[productId]);
  assert.deepEqual(rows.map(row=>[row.target_type,row.target_id,row.action,row.actor_subject_id,row.reason]),
   [['member','bob','hide_profile_text','admin','광고'],['member','bob','restore_profile_text','admin',null]]);
  const by=await pool.query(`SELECT text_hidden_by FROM lovetree_people_profiles WHERE product_id=$1 AND subject_id='bob'`,[productId]);
  assert.equal(by.rows[0].text_hidden_by,null,'되살리면 숨긴 운영자도 비운다');
 }finally{
  // 처리 기록 행을 남기지 않는다 — 다음 시험이 schema.sql을 다시 적용할 때 옛 허용값 검사가 이 행들 때문에 깨진다.
  await pool.query(`DELETE FROM lovetree_community_moderation_audit WHERE product_id=$1`,[productId]).catch(()=>{});
  await pool.query(`DELETE FROM lovetree_people_profiles WHERE product_id=$1`,[productId]).catch(()=>{});
  await pool.end();
 }
});

test('#2824 C 사람 프로필 저장소: 표가 아직 없으면 읽기는 빈 값, 쓰기는 missing으로 알린다',{skip},async()=>{
 assertIsolatedTestDatabase(url);
 const pool=await createPool(url,{max:1});
 const client=await pool.connect();
 const schema='noprofiles_'+randomUUID().replaceAll('-','');
 try{
  await client.query(`CREATE SCHEMA ${schema}`);
  await client.query(`SET search_path TO ${schema}`);
  const fake={query:(...args)=>client.query(...args),connect:async()=>({query:(...args)=>client.query(...args),release(){}})};
  const repo=createPeopleProfileRepo(fake);
  assert.equal(await repo.get({productId:'p',subjectId:'a'}),null);
  assert.equal((await repo.loadMany({productId:'p',subjectIds:['a']})).size,0);
  assert.deepEqual(await repo.save({productId:'p',subjectId:'a',bio:'안녕'}),{missing:true});
  assert.deepEqual(await repo.setTextHidden({productId:'p',subjectId:'a',hidden:true,actorSubjectId:'admin'}),{found:false,missing:true});
 }finally{
  await client.query(`RESET search_path`).catch(()=>{});
  await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(()=>{});
  client.release();
  await pool.end();
 }
});
