import {readFile} from 'node:fs/promises';
import test from 'node:test';import assert from 'node:assert/strict';
import {applySchema,createPool,createWorkspaceRepo} from '../server/db/postgres.js';
import {createShareRepo} from '../server/db/shares-postgres.js';
import {createShareService,createShareHandler} from '../server/share-service.js';
import {assertIsolatedTestDatabase} from '../server/testing/isolated-test-database.js';
import {ApiError} from '../server/errors.js';
import {createTree} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
const DATABASE_URL=process.env.LOVETREE_TEST_DATABASE_URL??'';
const skip=DATABASE_URL?false:'격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';
const suffix=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
const NOW=Date.parse('2026-11-29T00:00:00.000Z');
test('share rows are owner-scoped, revocable, and schema application is repeatable',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);await applySchema(pool);const repo=createShareRepo(pool),tag=suffix(),productId='lt-'+tag,subjectId='u-'+tag,shareId=('s'+tag).padEnd(24,'x').slice(0,24);
  const made=await repo.create({productId,subjectId,shareId,treeId:'tree-a',entryMomentId:'moment-a',view:'book'});
  assert.equal(made.status,'active');assert.equal(made.discoverable,false);assert.equal((await repo.load({productId,shareId})).subjectId,subjectId);
  assert.equal((await repo.setDiscoverable({productId,subjectId,shareId,discoverable:true})).discoverable,true);assert.equal((await repo.setDiscoverable({productId,subjectId:'other',shareId,discoverable:false}))??null,null);
  assert.equal((await repo.list({productId,subjectId})).length,1);assert.equal((await repo.list({productId,subjectId:'other'})).length,0);
  const revoked=await repo.revoke({productId,subjectId,shareId});assert.equal(revoked.status,'revoked');assert.match(revoked.revokedAt,/^\d{4}-/);
  // 중복 ID는 insert가 무시되고 행이 없으면 undefined를 돌려준다.
  const duplicate=await repo.create({productId,subjectId,shareId,treeId:'tree-b',entryMomentId:'moment-b',view:'board'});
  assert.equal(duplicate??null,null);
 }finally{await pool.end();}
});

test('#1046: 취소한 공유 행은 저장 뒤 순간 수 갱신으로도 되살아나지 않는다', {skip}, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
  try{
    await applySchema(pool);
    const repo=createShareRepo(pool),tag=suffix(),productId='lt-'+tag,subjectId='u-'+tag,treeId='tree-'+tag;
    const auto=await repo.create({productId,subjectId,shareId:('a'+tag).padEnd(24,'x').slice(0,24),treeId,entryMomentId:'moment-a',view:'book',momentCount:3});
    assert.equal(auto.status,'active');
    const revoked=await repo.revoke({productId,subjectId,shareId:auto.shareId});
    assert.equal(revoked.status,'revoked');
    // 저장 뒤 동기화는 순간 수만 바꾼다 — 취소된 행은 되살아나지 않는다.
    await repo.updateMomentCount({productId,subjectId,treeId,momentCount:4});
    const loaded=await repo.load({productId,shareId:auto.shareId});
    assert.equal(loaded.status,'revoked','되살아나지 않는다');
    assert.ok(loaded.revokedAt,'주인이 내림 표식이 남는다');
    // 사용자가 공유 창에서 직접 켜면 새 주소로 열린다.
    const fresh=await repo.create({productId,subjectId,shareId:('c'+tag).padEnd(24,'x').slice(0,24),treeId,entryMomentId:'moment-a',view:'book'});
    assert.equal(fresh.status,'active');
    assert.equal((await repo.load({productId,shareId:fresh.shareId})).status,'active');
    assert.equal((await repo.load({productId,shareId:auto.shareId})).status,'revoked','옛 주소는 그대로 막힌다');
  }finally{await pool.end();}
});

test('#1549 공유 만들기·소개 스위치 미로그인 판정은 Postgres에서도 같다',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:3});
 try{
  await applySchema(pool);const productId='lt-'+suffix();
  const service=createShareService({shareRepo:createShareRepo(pool),workspaceRepo:createWorkspaceRepo(pool),productId});
  const handle=createShareHandler({service,productId,authenticate:async()=>{throw new ApiError(401,'unauthenticated','로그인이 필요해요.');}});
  const call=(method,path)=>handle({method,path,headers:{}});
  const created=await call('POST','/api/shares');
  assert.equal(created.status,401);assert.equal(created.body.error.code,'unauthenticated');
  for(const method of ['PUT','DELETE']){
   const switched=await call(method,'/api/shares/'+'s'.repeat(24)+'/discovery');
   assert.equal(switched.status,401);assert.equal(switched.body.error.code,'unauthenticated');
  }
 }finally{await pool.end();}
});

test('share preview tokens are single-use and replay the same row in PostgreSQL',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);const pool=await createPool(DATABASE_URL,{max:2});
 try{
  await applySchema(pool);const repo=createShareRepo(pool),tag=suffix(),productId='lt-'+tag,subjectId='u-'+tag;
  const tokenHash='a'.repeat(64),requestHash='b'.repeat(64),treeId='tree-'+tag;
  await repo.createPreview({tokenHash,productId,subjectId,treeId,requestHash,expiresAt:new Date(NOW+300_000).toISOString()});
  const input={productId,subjectId,shareId:('p'+tag).padEnd(24,'x').slice(0,24),treeId,entryMomentId:'moment-a',view:'book',momentCount:3,tokenHash,requestHash,now:NOW};
  const made=await repo.createShareWithPreview(input);assert.equal(made.status,'created');
  const replay=await repo.createShareWithPreview(input);assert.equal(replay.status,'replayed');assert.equal(replay.share.shareId,made.share.shareId);
  const changed=await repo.createShareWithPreview({...input,requestHash:'d'.repeat(64)});
  assert.equal(changed.status,'stale','이미 소비한 토큰은 다른 요청으로 재사용할 수 없다');
  const tooLate=await repo.createShareWithPreview({...input,now:NOW+300_000});
  assert.equal(tooLate.status,'expired','이미 소비한 토큰도 기한 뒤에는 재사용할 수 없다');
  assert.equal((await repo.list({productId,subjectId})).length,1);
  const expiredHash='c'.repeat(64);
  await repo.createPreview({tokenHash:expiredHash,productId,subjectId,treeId,requestHash,expiresAt:new Date(NOW-1).toISOString()});
  const expired=await repo.createShareWithPreview({...input,tokenHash:expiredHash});assert.equal(expired.status,'expired');
 }finally{await pool.end();}
});

test('방문 담기는 PostgreSQL 워크스페이스와 요청 영수증을 함께 커밋한다',{skip},async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);
 const pool=await createPool(DATABASE_URL,{max:4});
 try{
  await applySchema(pool);
  const productId='lt-'+suffix(),repo=createWorkspaceRepo(pool),shares=createShareRepo(pool);
  const workspace=createWorkspaceService({repo,productId});
  const shareId=('s'+suffix()).padEnd(24,'x');
  const owner={productId,subjectId:'owner'},reader={productId,subjectId:'reader'};
  const source=createTree({subject:'공개',title:'공개 순간',note:'한마디',url:'https://example.org/clip',date:'2026-11-01'});
  const target=createTree({subject:'내 트리',title:'첫 순간',date:'2026-11-01'});
  for(const [principal,tree] of [[owner,source],[reader,target]])
    await workspace.write(principal,{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
  await shares.create({productId,subjectId:owner.subjectId,shareId,treeId:source.id,entryMomentId:source.moments[0].id,view:'book'});
  const service=createShareService({productId,workspaceRepo:repo,shareRepo:shares,communityRepo:{isBlocked:async()=>false}});
  const handle=createShareHandler({productId,workspace,service,authenticate:async()=>reader});
  const input={treeId:target.id,expectedRevision:1,expectedSubject:reader.subjectId};
  const save=(key,changes={})=>handle({method:'POST',path:'/api/visits/'+shareId+'/moments/'+source.moments[0].id+'/save',
    headers:{'content-type':'application/json','idempotency-key':key},body:JSON.stringify({...input,...changes})});
  const [one,retry]=await Promise.all([save('one'),save('one')]);
  assert.equal(one.status,200);assert.equal(retry.status,200);assert.deepEqual(one.body,retry.body);
  const stored=await repo.load(reader);
  assert.equal(stored.revision,2);assert.equal(stored.doc.trees[0].moments.length,2);
  const copy=stored.doc.trees[0].moments[1];
  assert.equal(copy.note,'한마디');assert.equal(copy.parentId,target.moments[0].id);
  assert.deepEqual(copy.visitSource,{shareId,momentId:source.moments[0].id,label:'한 팬의 러브트리'});
  const changed=await save('one',{allowDuplicate:true});assert.equal(changed.body.error.code,'client_key_conflict');
  const race=await Promise.all(['two','three'].map(key=>save(key,{expectedRevision:2,allowDuplicate:true})));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  assert.equal(race.find(r=>r.status===409).body.error.code,'revision_conflict');
  assert.deepEqual((await save('one')).body,one.body);
  assert.equal((await repo.load(reader)).revision,3);assert.equal((await repo.load(owner)).revision,1);
 }finally{await pool.end();}
});

test('#1323 PostgreSQL 공개 트리 한 번 담기: 동일 요청은 한 번만 저장', {skip}, async()=>{
 assertIsolatedTestDatabase(DATABASE_URL);
 const pool=await createPool(DATABASE_URL,{max:3});
 try {
  await applySchema(pool);
  await pool.query(await readFile(new URL('../server/db/migrations/tree-save-counts-261205.sql',import.meta.url),'utf8'));
  const productId='lt-'+suffix();
  const repo=createWorkspaceRepo(pool),shares=createShareRepo(pool);
  const workspace=createWorkspaceService({repo,productId});
  const owner={productId,subjectId:'public-owner'},visitor={productId,subjectId:'visit-reader'};
  const source=createTree({subject:'공개 트리',title:'첫 순간',note:'시작',date:'2026-12-01',url:'https://example.org/a'});
  const second=(await import('../public/v41/domain.mjs')).addMoment(source,{title:'둘째 순간',note:'계속',date:'2026-12-02',url:'https://example.org/b'},source.moments[0].id);
  const tree={...second,paths:[{id:'public-path',title:'연결된 길',reflection:'',momentIds:second.moments.map(m=>m.id),createdAt:second.createdAt,updatedAt:second.updatedAt,public:true}]};
  await workspace.write(owner,{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'owner-seed'});
  const shareId=('s'+suffix()).padEnd(24,'x').slice(0,24);
  await shares.create({productId,shareId,subjectId:owner.subjectId,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book'});
  const service=createShareService({shareRepo:shares,workspaceRepo:repo,productId,communityRepo:{isBlocked:async()=>false}});
  const handler=createShareHandler({productId,workspace,service,authenticate:async()=>visitor});
  const input={expectedSubject:visitor.subjectId,expectedRevision:0,order:'original'};
  const send=()=>handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':'tree-copy-1'},body:JSON.stringify(input)});
  const [first,again]=await Promise.all([send(),send()]);
  assert.equal(first.status,200);assert.equal(again.status,200);
  assert.equal(first.body.treeId,again.body.treeId);
  assert.equal(first.body.revision,again.body.revision);
  const countKey={productId,subjectId:owner.subjectId,treeId:tree.id};
  assert.equal(await repo.getTreeSaveCount(countKey),1);
  const counted=await pool.query(
    'SELECT save_count FROM lovetree_tree_save_counts WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3',
    [productId,owner.subjectId,tree.id]
  );
  assert.equal(Number(counted.rows[0].save_count),1);
  const failed=await handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':'outdated-key'},
    body:JSON.stringify({...input,expectedRevision:99})});
  assert.equal(failed.status,409);
  assert.equal(await repo.getTreeSaveCount(countKey),1);
  const saved=await workspace.read(visitor);
  assert.equal(saved.revision,1);
  assert.equal(saved.state.trees.length,1);
  const copied=saved.state.trees[0];
  assert.equal(copied.inbox,false);
  assert.equal(copied.moments.length,2);
  assert.equal(copied.paths.length,1);
  assert.deepEqual(copied.paths[0].momentIds,copied.moments.map(m=>m.id));
  assert.deepEqual(copied.visitSource,{shareId,handle:'',title:tree.title});
  assert.equal((await workspace.read(owner)).revision,1);
  // Throw during the count insert: the workspace write and claim must roll back too.
  const failingPool={
    query:(...args)=>pool.query(...args),
    connect:async()=>{
      const client=await pool.connect();
      return {
        query:(text,...args)=>String(text).includes('INSERT INTO lovetree_tree_save_counts')
          ? Promise.reject(new Error('fake atomic rollback')) : client.query(text,...args),
        release:(...args)=>client.release(...args)
      };
    }
  };
  const failingRepo=createWorkspaceRepo(failingPool);
  const failingWorkspace=createWorkspaceService({repo:failingRepo,productId});
  const failingService=createShareService({shareRepo:shares,workspaceRepo:failingRepo,productId,communityRepo:{isBlocked:async()=>false}});
  const failingHandler=createShareHandler({productId,workspace:failingWorkspace,service:failingService,authenticate:async()=>visitor});
  const rolledBack=await failingHandler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':'atomic-failure'},
    body:JSON.stringify({...input,expectedRevision:1})});
  assert.equal(rolledBack.status,500);
  assert.equal((await repo.load(visitor)).revision,1);
  assert.equal(await repo.getTreeSaveCount(countKey),1,'count and workspace roll back together');
 } finally {await pool.end();}
});
