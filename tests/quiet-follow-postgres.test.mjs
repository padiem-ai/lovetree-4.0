import test from 'node:test';
import assert from 'node:assert/strict';
import {createFollowRepo,FOLLOW_LIMIT} from '../server/db/follows-postgres.js';
import {createCommunityRepo} from '../server/db/community-postgres.js';

function fakeDb({blocked=false,existing=false,count=0,publicTree=true}={}){
 const calls=[];
 const query=async(sql,params=[])=>{
  calls.push({sql,params});
  if(/SELECT EXISTS\(SELECT 1 FROM lovetree_community_blocks/.test(sql))return {rows:[{blocked}]};
  if(/SELECT created_at FROM lovetree_community_follows/.test(sql))return {rows:existing?[{created_at:new Date('2026-12-02T00:00:00Z')}]:[]};
  if(/SELECT count\(\*\)::int AS n FROM lovetree_community_follows/.test(sql))return {rows:[{n:count}]};
  if(/INSERT INTO lovetree_community_follows/.test(sql))return {rows:publicTree?[{created_at:new Date('2026-12-02T00:00:00Z')}]:[]};
  return {rows:[]};
 };
 return {calls,pool:{query,connect:async()=>({query,release(){}})}};
}

test('#1426 PostgreSQL follow insertion serializes, rechecks public trees and caps at 500',async()=>{
 const input={productId:'lt-test',followerSubjectId:'viewer',followeeSubjectId:'owner'};
 const one=fakeDb(),repo=createFollowRepo(one.pool);
 assert.equal(FOLLOW_LIMIT,100000);
 assert.deepEqual(await repo.follow(input),{createdAt:'2026-12-02T00:00:00.000Z'});
 assert.equal(one.calls[0].sql,'BEGIN');
 assert.match(one.calls[1].sql,/pg_advisory_xact_lock/);
 assert.match(one.calls[2].sql,/pg_advisory_xact_lock/);
 const insert=one.calls.find(row=>row.sql.includes('INSERT INTO lovetree_community_follows'));
 assert.ok(insert);
 for(const condition of ["s.status='active'","s.moment_count>=3","d.discover=true","v.visibility='public'","lovetree_community_hidden_shares","ON CONFLICT DO NOTHING"])assert.match(insert.sql,new RegExp(condition.replaceAll('(','\\(').replaceAll(')','\\)')),'insert rechecks '+condition);
 assert.deepEqual(insert.params,['lt-test','viewer','owner']);
 assert.equal(one.calls.at(-1).sql,'COMMIT');

 const nearLimit=fakeDb({count:FOLLOW_LIMIT-1});
 assert.deepEqual(await createFollowRepo(nearLimit.pool).follow(input),{createdAt:'2026-12-02T00:00:00.000Z'},'한도 한 명 아래는 이어진다');
 const max=fakeDb({count:FOLLOW_LIMIT});
 assert.deepEqual(await createFollowRepo(max.pool).follow(input),{limitReached:true});
 assert.equal(max.calls.some(row=>row.sql.includes('INSERT INTO lovetree_community_follows')),false,'cap checked before insertion');
 const repeat=fakeDb({count:FOLLOW_LIMIT,existing:true});
 assert.deepEqual(await createFollowRepo(repeat.pool).follow(input),{createdAt:'2026-12-02T00:00:00.000Z'},'existing is idempotent at cap');
 const denied=fakeDb({blocked:true});
 assert.deepEqual(await createFollowRepo(denied.pool).follow(input),{blocked:true});
 assert.equal(denied.calls.some(row=>row.sql.includes('INSERT INTO lovetree_community_follows')),false);
 const unavailable=fakeDb({publicTree:false});
 assert.deepEqual(await createFollowRepo(unavailable.pool).follow(input),{unavailable:true});
});

test('#1426 blocked owners lose both-direction follows atomically',async()=>{
 const fake=fakeDb(),repo=createCommunityRepo(fake.pool);
 await repo.blockOwner({productId:'lt-test',blockerSubjectId:'a',blockedSubjectId:'b'});
 assert.equal(fake.calls[0].sql,'BEGIN');
 assert.match(fake.calls[1].sql,/pg_advisory_xact_lock/);
 assert.match(fake.calls[2].sql,/INSERT INTO lovetree_community_blocks/);
 assert.match(fake.calls[3].sql,/DELETE FROM lovetree_community_follows/);
 assert.match(fake.calls[3].sql,/follower_subject_id=\$3 AND followee_subject_id=\$2/);
 assert.equal(fake.calls[4].sql,'COMMIT');
});

test('#1426 SQL follows filter applies inside candidate query before LIMIT, and preserves public conditions',async()=>{
 const fake=fakeDb(),repo=createCommunityRepo(fake.pool);
 await repo.listDiscoverableSummaries({productId:'lt-test',viewerSubjectId:'viewer',followOnly:true});
 await repo.listDiscoverable({productId:'lt-test',viewerSubjectId:'viewer',followOnly:true});
 await repo.listPublicTagShares({productId:'lt-test',viewerSubjectId:'viewer',followOnly:true});
 assert.equal(fake.calls.length,3);
 for(const {sql,params} of fake.calls){
  const prefix=sql.split(')')[0];
  assert.match(sql,/lovetree_community_follows f/);
  assert.match(sql,/f\.follower_subject_id=\$2/);
  assert.match(sql,/f\.followee_subject_id=s\.subject_id/);
  assert.ok(sql.indexOf('lovetree_community_follows f')<sql.lastIndexOf('LIMIT $3'),'filter before upper bound');
  for(const fragment of ["s.status='active'","s.moment_count>=3","d.discover=true","lovetree_community_hidden_shares","v.visibility='public'","lovetree_community_blocks"])assert.ok(sql.includes(fragment),fragment);
  assert.equal(params[1],'viewer');
 }
 const copy=fakeDb(),plain=createCommunityRepo(copy.pool);
 await plain.listDiscoverable({productId:'lt-test'});
 assert.equal(copy.calls[0].sql.includes('lovetree_community_follows'),false,'unscoped SQL never joins the new table');
});

test('#1426 private listing and status SQL hide blocked relationships and return no subject keys',async()=>{
 const calls=[];
 const pool={connect:async()=>({query:async()=>({rows:[]}),release(){}}),query:async(sql,params)=>{
  calls.push({sql,params});
  if(sql.includes('SELECT h.handle'))return {rows:[{handle:'quiet_fan',created_at:new Date('2026-12-02T00:00:00Z'),followee_subject_id:'secret-subject'}]};
  return {rows:[{following:true}]};
 }};
 const repo=createFollowRepo(pool);
 assert.deepEqual(await repo.list({productId:'test',followerSubjectId:'viewer'}),[{handle:'quiet_fan',createdAt:'2026-12-02T00:00:00.000Z'}]);
 assert.equal(await repo.isFollowing({productId:'test',followerSubjectId:'viewer',followeeSubjectId:'owner'}),true);
 assert.ok(calls.every(call=>call.sql.includes('lovetree_community_blocks')));
 assert.ok(calls[0].sql.includes('lovetree_account_handles'));
 assert.deepEqual(calls[0].params,['test','viewer',FOLLOW_LIMIT]);
});
