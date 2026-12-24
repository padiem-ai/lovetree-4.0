import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createShareService, createShareHandler} from '../server/share-service.js';
import {projectPublicTree} from '../server/public-projection.js';
import {validateState,editMoment,editTree,moveMoment,organizeMoments,undoOrganize,importTrees} from '../public/v41/domain.mjs';
import {checkVisitTreeSave, prepareVisitTree} from '../server/visit-tree-save.js';

const stamp = '2026-12-05T00:00:00.000Z';
const shareId = 's'.repeat(24);
const m = (id,parentId,date,url,extra={}) => ({
  id,parentId,title:'순간 '+id,note:'설명 '+id,emotion:'기쁨',relation:parentId?'함께':'',
  date,url,links:[],createdAt:stamp,...extra
});
const source = {
  id:'source-tree',subject:'가족의 기록',title:'우리 이야기',openView:'board',
  coverMomentId:'a',coverDesign:'',createdAt:stamp,updatedAt:stamp,
  moments:[
    m('a',null,'2026-12-03','https://example.org/a',{x:120,y:200,rot:10,links:['b','c'],pinStyle:'circle',cardStyle:'plain',color:'rose'}),
    m('b','a','2026-12-01','https://example.org/b',{x:240,y:280,links:['a','c']}),
    m('c','a','2026-12-02','https://example.org/c',{x:300,y:380,links:['a','b']})
  ],
  paths:[{id:'road',title:'추억의 길',reflection:'기록',momentIds:['a','b','c'],createdAt:stamp,updatedAt:stamp,public:true}]
};
const state = {version:1,trees:[],prefs:{}};
let nextId=0;
const ids = () => () => 'copied-'+(++nextId);
const insert = (input={},on=state) => prepareVisitTree({
  state:on, source:projectPublicTree(source), shareId, handle:'shared_owner',
  input:{order:'original',...input}, clock:stamp,makeId:ids()
});
const validated = a => validateState(a.state).trees.find(t=>t.id===a.treeId);

test('#1323 기본 담기: 내 서재의 보통 트리와 원본 연결·길·보드 위치', () => {
  const result=insert();
  const tree=validated(result);
  assert.equal(result.copied,3);
  assert.equal(result.state.trees.length,1);
  assert.equal(tree.inbox,false);
  assert.equal(tree.title,source.title);
  assert.equal(tree.openView,'board');
  assert.deepEqual(tree.visitSource,{shareId,handle:'shared_owner',title:source.title});
  const bySource=new Map(tree.moments.map(x=>[x.visitSource.momentId,x]));
  assert.equal(tree.coverMomentId,bySource.get('a').id);
  for (const original of source.moments) {
    const copy=bySource.get(original.id);
    assert.ok(copy);
    assert.equal(copy.parentId,original.parentId?bySource.get(original.parentId).id:null);
    assert.deepEqual(copy.links,original.links.map(id=>bySource.get(id).id));
    for(const key of ['x','y','rot'])if(original[key]!==undefined)assert.equal(copy[key],original[key]);
  }
  assert.deepEqual(tree.paths[0].momentIds,['a','b','c'].map(id=>bySource.get(id).id));
  assert.equal(tree.paths[0].public,false);
  assert.notEqual(tree.id,source.id);
  assert.ok(tree.moments.every(x=>x.id!==x.visitSource.momentId));
});

test('#1323 날짜순 펼치기는 부모·연결·길 순서를 함께 바꾼다', () => {
  const tree=validated(insert({order:'date'}));
  assert.deepEqual(tree.moments.map(x=>x.visitSource.momentId),['b','c','a']);
  assert.equal(tree.moments[0].parentId,null);
  assert.equal(tree.moments[1].parentId,tree.moments[0].id);
  assert.equal(tree.moments[2].parentId,tree.moments[1].id);
  assert.deepEqual(tree.moments[0].links,[tree.moments[1].id]);
  assert.deepEqual(tree.moments[1].links,[tree.moments[0].id,tree.moments[2].id]);
  assert.deepEqual(tree.paths[0].momentIds,tree.moments.map(x=>x.id));
});

test('#1323 골라 담기: 빠진 부모·연결·길 참조를 안전하게 바꾼다', () => {
  const tree=validated(insert({momentIds:['b','c']}));
  assert.equal(tree.moments.length,2);
  assert.equal(tree.moments.filter(x=>x.parentId===null).length,1);
  const byId=new Map(tree.moments.map(x=>[x.visitSource.momentId,x]));
  assert.equal(byId.get('c').parentId,byId.get('b').id);
  assert.deepEqual(byId.get('b').links,[byId.get('c').id]);
  assert.deepEqual(tree.paths[0].momentIds,['b','c'].map(x=>byId.get(x).id));
});

test('#1323 기존 트리·중복 건너뛰기·그래도 담기', () => {
  const target={...validated(insert()),id:'my-tree'};
  const targetState={version:1,trees:[target]};
  const next=insert({treeId:'my-tree'},targetState);
  assert.equal(next.copied,0);
  assert.equal(next.skipped.length,3);
  const again=insert({treeId:'my-tree',allowDuplicate:true},targetState);
  const tree=validated(again);
  assert.equal(tree.moments.length,6);
  assert.equal(tree.inbox,false);
  assert.equal(tree.paths.length,2);
  assert.deepEqual(tree.moments.slice(0,3),target.moments);
});

test('#1323 출처 속성을 저장했다가 다시 읽어도 보존한다', () => {
  const tree=validated(insert());
  const saved=validateState({version:1,trees:[tree]});
  assert.deepEqual(saved.trees[0].visitSource,{shareId,handle:'shared_owner',title:source.title});
  // 보안 점검 2026-12-18: 공개 투영의 출처에는 공개 아이디·제목만 남기고 원본 공유 주소는 싣지 않는다.
  assert.deepEqual(projectPublicTree(saved.trees[0]).visitSource,{handle:'shared_owner',title:source.title});
});

test('#1323 공개 응답의 트리 출처에는 원본 공유 주소를 싣지 않는다', async () => {
  const productId='origin-public';
  const repo=createMemoryWorkspaceRepo();
  const workspace=createWorkspaceService({repo,productId});
  const copied=validated(insert());
  await workspace.write({productId,subjectId:'copy-owner'},{state:validateState({version:1,trees:[copied]}),expectedRevision:0,clientKey:'origin-public-seed'},{allowVisitTreeSource:true});
  const copyShare='c'.repeat(24);
  const shares=createMemoryShareRepo();
  await shares.create({productId,subjectId:'copy-owner',shareId:copyShare,treeId:copied.id,
    entryMomentId:copied.moments[0].id,view:'book',momentCount:copied.moments.length});
  const service=createShareService({productId,shareRepo:shares,workspaceRepo:repo,communityRepo:{isBlocked:async()=>false}});
  const handler=createShareHandler({authenticate:async()=>{throw new Error('no');},service,workspace,productId});
  const res=await handler({method:'GET',path:'/api/public/shares/'+copyShare});
  assert.equal(res.status,200);
  assert.deepEqual(res.body.tree.visitSource,{handle:'shared_owner',title:source.title});
  assert.equal(JSON.stringify(res.body).includes(shareId),false,'담은 트리 공개 응답이 원본 공유 주소를 알려 주지 않는다');
});

test('#1323 요청 검증: 일부 0건·알 수 없는 순간·계정 전환·잘못된 키', () => {
  assert.throws(()=>checkVisitTreeSave({expectedSubject:'other',expectedRevision:0},'me','key'),e=>e.status===401);
  assert.throws(()=>checkVisitTreeSave({expectedSubject:'me',expectedRevision:0,momentIds:[]},'me','key'),e=>e.status===400);
  assert.throws(()=>checkVisitTreeSave({expectedSubject:'me',expectedRevision:0},'me','bad key'),e=>e.status===400);
  assert.throws(()=>insert({momentIds:['private-unknown']}),e=>e.status===404);
});


test('#1323 서버 담기 한 요청·한 번 저장, 같은 키 재요청과 편집에도 출처 보존', async () => {
  const productId='mock-product',reader={productId,subjectId:'reader'},owner={productId,subjectId:'owner'};
  const repo=createMemoryWorkspaceRepo();
  const workspace=createWorkspaceService({repo,productId});
  await workspace.write(owner,{state:{version:1,trees:[source]},expectedRevision:0,clientKey:'seed-owner'});
  const shares=createMemoryShareRepo();
  await shares.create({productId,subjectId:'owner',shareId,treeId:source.id,entryMomentId:source.moments[0].id,view:'book'});
  const service=createShareService({shareRepo:shares,workspaceRepo:repo,productId,communityRepo:{isBlocked:async()=>false}});
  const handler=createShareHandler({authenticate:async()=>reader,service,workspace,productId});
  const data={expectedSubject:'reader',expectedRevision:0,order:'original'};
  const save=(key,changes={})=>handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':key},body:JSON.stringify({...data,...changes})});
  const count = () => repo.getTreeSaveCount({productId,subjectId:'owner',treeId:source.id});
  assert.equal(await count(),0);
  const [first,retry]=await Promise.all([save('same-key'),save('same-key')]);
  assert.equal(first.status,200);
  assert.equal(retry.status,200);
  assert.equal(retry.body.treeId,first.body.treeId);
  assert.equal(retry.body.revision,first.body.revision);
  assert.equal(await count(),1,'count rises once for one committed save');
  assert.equal(typeof await count(),'number');
  const current=await workspace.read(reader);
  assert.equal(current.revision,1);
  assert.equal(current.state.trees.length,1);
  const copied=current.state.trees[0];
  assert.equal(copied.moments.length,3);
  assert.equal(copied.paths.length,1);
  assert.equal(copied.inbox,false);
  assert.deepEqual(copied.visitSource,{shareId,handle:'',title:source.title});
  const second=await save('same-key');
  assert.equal(second.body.treeId,first.body.treeId);
  assert.equal(second.body.revision,1);
  assert.equal(await count(),1,'same idempotency key does not increment again');
  const changed=await save('same-key',{allowDuplicate:true});
  assert.equal(changed.status,409);
  assert.equal(changed.body.error.code,'client_key_conflict');
  const stale=await save('wrong-revision',{expectedRevision:99});
  assert.equal(stale.status,409);
  assert.equal(await count(),1,'failed write does not increment');
  const allPresent=await save('no-new-moments',{expectedRevision:1,treeId:first.body.treeId});
  assert.equal(allPresent.status,200);
  assert.equal(allPresent.body.copied,0);
  assert.equal(await count(),1,'empty successful result does not increment');
  const ownerShares=await service.listPage('owner');
  assert.equal(ownerShares.shares[0].saveCount,1);
  const publicRead=await service.read(shareId);
  assert.equal(Object.hasOwn(publicRead.share,'saveCount'),false,'공개 읽기 응답에 담긴 횟수가 없다');
  assert.equal(JSON.stringify(publicRead).includes('reader'),false,'public count never reveals visitor');

  // 빼고 보내도 남는다(#2159): 보통 편집이 트리·순간 출처를 지워 보내도 저장할 때 저장된 출처가 다시 붙는다.
  const copyWithoutSource={...copied,moments:copied.moments.map(moment=>{const copy={...moment};delete copy.visitSource;return copy;})};
  delete copyWithoutSource.visitSource;
  await workspace.write(reader,{state:{version:1,trees:[copyWithoutSource]},expectedRevision:1,clientKey:'edit'});
  const afterward=await workspace.read(reader);
  assert.deepEqual(afterward.state.trees[0].visitSource,copied.visitSource);
  assert.deepEqual(afterward.state.trees[0].moments.map(moment=>moment.visitSource),copied.moments.map(moment=>moment.visitSource),'순간 출처도 저장할 때 다시 붙는다');
  const fabricated={...afterward.state.trees[0],id:'another-tree',visitSource:{shareId,handle:'fake_handle',title:'fake source'}};
  await workspace.write(reader,{state:{version:1,trees:[...afterward.state.trees,fabricated]},expectedRevision:2,clientKey:'spoof'});
  const protectedState=await workspace.read(reader);
  assert.equal(protectedState.state.trees[1].visitSource,undefined,'normal save cannot forge imported source');
  assert.equal((await workspace.read(owner)).revision,1);
});

test('#1323 담은 트리를 내 서재의 한 권으로 조회한다', async () => {
  const {shelfBook,COVER_PALETTE}=await import('../public/v41/views/shelf/shelf-model.mjs');
  const {summarizeStoredDocument}=await import('../server/workspace-summary.js');
  const tree=validated(insert());
  const summary=summarizeStoredDocument({version:1,trees:[tree]});
  assert.equal(summary.trees.length,1);
  assert.deepEqual(summary.trees[0].visitSource,tree.visitSource);
  const book=shelfBook(tree,0,COVER_PALETTE);
  assert.match(book.description,/@shared_owner/);
  assert.match(book.description,/우리 이야기/);
});

test('#1323 \uacf5\uac1c \uce74\ub4dc\uc5d0\ub294 \ub2f4\uae34 \ud69f\uc218\ub9cc \ud45c\uc2dc\ud558\uace0 \ubc29\ubb38\uc790\ub294 \ube44\uacf5\uac1c', async()=>{
  const {createCommunityService}=await import('../server/community-service.js');
  const {createMemoryCommunityRepo}=await import('../server/testing/memory-community-repo.js');
  const productId='count-community';
  const owner={productId,subjectId:'public-owner'};
  const visitor={productId,subjectId:'visitor-private'};
  const repo=createMemoryWorkspaceRepo();
  const workspace=createWorkspaceService({repo,productId});
  await workspace.write(owner,{state:{version:1,trees:[source]},expectedRevision:0,clientKey:'owner-count-seed'});
  const shares=createMemoryShareRepo();
  await shares.create({productId,subjectId:owner.subjectId,shareId,treeId:source.id,
    entryMomentId:source.moments[0].id,view:'book',momentCount:3});
  const row=await shares.load({productId,shareId});
  // 둘러보기 목록은 담긴 횟수를 트리마다 따로 묻지 않는다(#1323) — 목록 한 번에 묶어 내려 받는다.
  let perTreeQueries=0;
  const countedRepo={...repo,async getTreeSaveCount(input){perTreeQueries+=1;return repo.getTreeSaveCount(input);}};
  const community=createMemoryCommunityRepo({saveCounts:countedRepo});
  community.seedShares([{...row,productId,momentCount:3}]);
  const discover=createCommunityService({productId,shareRepo:shares,communityRepo:community,workspaceRepo:countedRepo});
  const before=await discover.discover({});
  assert.equal(before.items[0].saveCount,0);
  const service=createShareService({productId,shareRepo:shares,workspaceRepo:repo,communityRepo:{isBlocked:async()=>false}});
  const handler=createShareHandler({authenticate:async()=>visitor,service,workspace,productId});
  const body={expectedSubject:visitor.subjectId,expectedRevision:0};
  const send=key=>handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':key},body:JSON.stringify(body)});
  assert.equal((await send('count-community-key')).status,200);
  assert.equal((await send('count-community-key')).status,200);
  const after=await discover.discover({});
  assert.equal(after.items[0].saveCount,1);
  assert.equal(typeof after.items[0].saveCount,'number');
  assert.equal(JSON.stringify(after.items[0]).includes(visitor.subjectId),false);
  assert.equal(Object.hasOwn(after.items[0],'savedBy'),false);
  assert.equal(perTreeQueries,0,'둘러보기 목록은 트리마다 담긴 횟수를 따로 묻지 않는다');
});

test('#1323 둘러보기에서 담기 끝까지: 담은 트리가 서재·트리·보드·책·지도 읽기에 나온다', async () => {
  const {createCommunityService}=await import('../server/community-service.js');
  const {createMemoryCommunityRepo}=await import('../server/testing/memory-community-repo.js');
  const productId='e2e-tree-save';
  const reader={productId,subjectId:'reader'};
  const repo=createMemoryWorkspaceRepo();
  const workspace=createWorkspaceService({repo,productId});
  await workspace.write({productId,subjectId:'owner'},{state:{version:1,trees:[source]},expectedRevision:0,clientKey:'owner-e2e-seed'});
  const shares=createMemoryShareRepo();
  await shares.create({productId,subjectId:'owner',shareId,treeId:source.id,
    entryMomentId:source.moments[0].id,view:'book',momentCount:3});
  const row=await shares.load({productId,shareId});
  const community=createMemoryCommunityRepo({saveCounts:repo});
  community.seedShares([{...row,productId,momentCount:3}]);
  const discover=createCommunityService({productId,shareRepo:shares,communityRepo:community,workspaceRepo:repo});
  // 둘러보기 카드에서 공개 트리를 고른다.
  const card=(await discover.discover({})).items[0];
  assert.equal(card.shareId,shareId);
  const service=createShareService({productId,shareRepo:shares,workspaceRepo:repo,communityRepo:{isBlocked:async()=>false}});
  const handler=createShareHandler({authenticate:async()=>reader,service,workspace,productId});
  const send=(key,changes={})=>handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':key},
    body:JSON.stringify({expectedSubject:'reader',expectedRevision:0,order:'original',...changes})});
  const saved=await send('e2e-tree-save-0001');
  assert.equal(saved.status,200);
  assert.equal(saved.body.copied,3);
  assert.deepEqual(saved.body.skipped,[]);
  // 트리·보드·책·지도가 읽는 전체 기록에 담은 트리 하나가 생긴다.
  const full=await workspace.read(reader);
  assert.equal(full.state.trees.length,1);
  const tree=full.state.trees[0];
  assert.equal(tree.id,saved.body.treeId);
  assert.equal(tree.openView,'board');
  assert.equal(tree.inbox,false);
  assert.equal(tree.moments.length,3);
  const bySource=new Map(tree.moments.map(x=>[x.visitSource.momentId,x]));
  for(const original of source.moments){
    const copy=bySource.get(original.id);
    assert.ok(copy,'순간 '+original.id+'이(가) 담겼다');
    assert.equal(copy.parentId,original.parentId?bySource.get(original.parentId).id:null);
    assert.deepEqual(copy.links,original.links.map(id=>bySource.get(id).id));
    for(const key of ['x','y','rot','pinStyle','cardStyle','color'])if(original[key]!==undefined)assert.equal(copy[key],original[key]);
  }
  // 책·지도가 읽는 길과 연결: 원본 길 순서 그대로, 공개 길만 사본으로 내려온다.
  assert.deepEqual(tree.paths[0].momentIds,source.paths[0].momentIds.map(id=>bySource.get(id).id));
  assert.equal(tree.paths[0].public,false);
  // 출처 표시는 붙어 있고(트리·순간 둘 다) 트리 출처에는 공개자 아이디가 남는다.
  assert.deepEqual(tree.visitSource,{shareId,handle:'',title:source.title});
  assert.ok(tree.moments.every(x=>x.visitSource?.shareId===shareId));
  // 서재(요약 읽기)에도 같은 트리가 나온다.
  const summary=await workspace.readSummary(reader);
  const shelfTree=summary.trees.find(item=>item.id===tree.id);
  assert.ok(shelfTree,'서재에 담은 트리가 나온다');
  assert.equal(shelfTree.momentCount,3);
  assert.deepEqual(shelfTree.visitSource,{shareId,handle:'',title:source.title});
  // 트리 하나 읽기에서도 같은 트리가 나온다.
  const one=await workspace.readTree(reader,tree.id);
  assert.equal(one.tree.id,tree.id);
  assert.equal(one.tree.moments.length,3);
  // 공개한 사람의 목록에는 수만 늘고 담은 사람 흔적은 없다.
  const ownerShares=await service.listPage('owner');
  assert.equal(ownerShares.shares[0].saveCount,1);
  assert.equal(JSON.stringify(ownerShares).includes('reader'),false);
  assert.equal((await discover.discover({})).items[0].saveCount,1);
});

test('#1323 기존 트리에 이어 담기: 이미 있는 순간은 건너뛰고(기본값) 출처는 끌 수 없다', async () => {
  const productId='e2e-tree-append';
  const reader={productId,subjectId:'reader'};
  const repo=createMemoryWorkspaceRepo();
  const workspace=createWorkspaceService({repo,productId});
  await workspace.write({productId,subjectId:'owner'},{state:{version:1,trees:[source]},expectedRevision:0,clientKey:'owner-append-seed'});
  const shares=createMemoryShareRepo();
  await shares.create({productId,subjectId:'owner',shareId,treeId:source.id,
    entryMomentId:source.moments[0].id,view:'book',momentCount:3});
  const mine={id:'my-tree',subject:'내 기록',title:'내 트리',openView:'book',coverMomentId:'m0',createdAt:stamp,updatedAt:stamp,
    moments:[{id:'m0',parentId:null,title:'이미 있는 순간',note:'',emotion:'기쁨',relation:'',
      date:'2026-12-01',url:'https://example.org/a',links:[],createdAt:stamp}]};
  await workspace.write(reader,{state:{version:1,trees:[mine]},expectedRevision:0,clientKey:'reader-append-seed'});
  const service=createShareService({productId,shareRepo:shares,workspaceRepo:repo,communityRepo:{isBlocked:async()=>false}});
  const handler=createShareHandler({authenticate:async()=>reader,service,workspace,productId});
  const send=(key,changes={})=>handler({method:'POST',path:'/api/visits/'+shareId+'/tree/save',
    headers:{'content-type':'application/json','idempotency-key':key},
    body:JSON.stringify({expectedSubject:'reader',expectedRevision:1,treeId:'my-tree',order:'original',...changes})});
  // 기본값: 같은 영상·주소의 순간은 건너뛴다.
  const first=await send('e2e-append-0001');
  assert.equal(first.status,200);
  assert.equal(first.body.copied,2);
  assert.deepEqual(first.body.skipped,['a']);
  let full=await workspace.read(reader);
  let tree=full.state.trees.find(item=>item.id==='my-tree');
  assert.equal(tree.moments.length,3);
  assert.equal(tree.moments[0].visitSource,undefined,'원래 있던 순간은 그대로다');
  assert.ok(tree.moments.slice(1).every(x=>x.visitSource?.shareId===shareId));
  assert.equal(tree.visitSource,undefined,'이어 담기는 트리 출처를 새로 붙이지 않는다');
  // '그래도 담기'를 고르면 중복도 담는다.
  const again=await send('e2e-append-0002',{allowDuplicate:true,expectedRevision:2});
  assert.equal(again.status,200);
  assert.equal(again.body.copied,3);
  full=await workspace.read(reader);
  tree=full.state.trees.find(item=>item.id==='my-tree');
  assert.equal(tree.moments.length,6);
  // 빼고 보내도 남는다(#2159): 보통 편집(제목 고치기)에서 순간 출처를 지워 보내도 저장할 때 다시 붙는다.
  const edited={...tree,title:'이름을 고친 트리',moments:tree.moments.map(moment=>{const copy={...moment};delete copy.visitSource;return copy;})};
  await workspace.write(reader,{state:{version:1,trees:[edited]},expectedRevision:3,clientKey:'reader-append-edit'});
  const kept=await workspace.read(reader);
  const keptTree=kept.state.trees.find(item=>item.id==='my-tree');
  assert.equal(keptTree.title,'이름을 고친 트리');
  assert.equal(keptTree.moments[0].visitSource,undefined,'원래 있던 순간은 그대로다');
  assert.ok(keptTree.moments.slice(1).every(x=>x.visitSource?.shareId===shareId),'보내는 요청에서 출처를 빼도 담은 순간의 출처는 저장할 때 다시 붙는다');
  // 공개한 사람의 목록: 두 번의 성공한 담기에 횟수만 늘고, 담은 사람 흔적은 없다.
  const {createCommunityService}=await import('../server/community-service.js');
  const {createMemoryCommunityRepo}=await import('../server/testing/memory-community-repo.js');
  const row=await shares.load({productId,shareId});
  const community=createMemoryCommunityRepo({saveCounts:repo});
  community.seedShares([{...row,productId,momentCount:3}]);
  const discover=createCommunityService({productId,shareRepo:shares,communityRepo:community,workspaceRepo:repo});
  assert.equal((await discover.discover({})).items[0].saveCount,2);
  const service2=createShareService({productId,shareRepo:shares,workspaceRepo:repo,communityRepo:{isBlocked:async()=>false}});
  const ownerShares=await service2.listPage('owner');
  assert.equal(ownerShares.shares[0].saveCount,2);
  assert.equal(JSON.stringify(ownerShares).includes('reader'),false);
});

// #2159: 담아 온 순간의 출처는 서버가 지킨다 — 저장·고침 길마다 요청에서 순간 출처를 빼도 저장된 값이 다시 붙는다.
function carriedTree(){
  return {id:'carried-tree',subject:'가족의 기록',title:'우리 이야기',openView:'book',coverMomentId:'c1',coverDesign:'',
    createdAt:stamp,updatedAt:stamp,visitSource:{shareId,handle:'shared_owner',title:'우리 이야기'},
    moments:[
      m('c1',null,'2026-12-03','https://example.org/c1',{visitSource:{shareId,momentId:'c1',label:'한 팬의 러브트리'}}),
      m('c2','c1','2026-12-02','https://example.org/c2',{visitSource:{shareId,momentId:'c2',label:'한 팬의 러브트리'}})
    ]};
}
function plainTree(){
  return {id:'plain-tree',subject:'내 기록',title:'내 트리',openView:'book',coverMomentId:'p1',coverDesign:'',
    createdAt:stamp,updatedAt:stamp,moments:[m('p1',null,'2026-12-01','https://example.org/p1')]};
}
const stripMomentSources = tree => ({...tree,moments:tree.moments.map(moment=>{const copy={...moment};delete copy.visitSource;return copy;})});
const sourceIdsOf = tree => (tree?.moments||[]).filter(moment=>moment.visitSource).map(moment=>moment.visitSource.momentId).sort();
async function sourceFixture(){
  const productId='source-keep';
  const repo=createMemoryWorkspaceRepo();
  const workspace=createWorkspaceService({repo,productId});
  const me={productId,subjectId:'reader'};
  await workspace.write(me,{state:{version:1,trees:[carriedTree(),plainTree()],prefs:{}},expectedRevision:0,clientKey:'source-seed'},{allowVisitTreeSource:true});
  return {workspace,me};
}
const reread = async (workspace,me) => (await workspace.read(me)).state;
const treeOf = (state,id) => state.trees.find(item=>item.id===id);

test('#2159 순간 고치기: 출처를 빼고 보낸 PATCH 뒤에도 순간 출처가 남는다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  const before=treeOf(full.state,'carried-tree');
  const edited=editMoment(before,'c1',{title:before.moments[0].title,note:'고친 설명',emotion:before.moments[0].emotion,date:'2026-12-03',url:'https://example.org/c1'},stamp);
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'edit-moment',trees:{upsert:[stripMomentSources(edited)]}});
  const after=treeOf(await reread(workspace,me),'carried-tree');
  assert.equal(after.moments.find(moment=>moment.id==='c1').note,'고친 설명');
  assert.deepEqual(sourceIdsOf(after),['c1','c2'],'순간 출처는 저장할 때 다시 붙는다');
});

test('#2159 제목 바꾸기: 출처를 빼도 PATCH 저장 뒤 순간 출처가 남는다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  const before=treeOf(full.state,'carried-tree');
  const renamed=editTree(before,{title:'이름을 고친 트리',subject:before.subject},stamp);
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'rename-tree',trees:{upsert:[stripMomentSources(renamed)]}});
  const after=treeOf(await reread(workspace,me),'carried-tree');
  assert.equal(after.title,'이름을 고친 트리');
  assert.deepEqual(sourceIdsOf(after),['c1','c2'],'제목을 바꿔도 순간 출처는 남는다');
});

test('#2159 다른 트리로 옮기기: 출처를 빼도 옮긴 순간의 출처가 남는다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  const moved=moveMoment({version:1,trees:full.state.trees,prefs:full.state.prefs},'carried-tree','c2','plain-tree',undefined,stamp);
  const changed=moved.state.trees.filter(tree=>tree.id==='carried-tree'||tree.id==='plain-tree');
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'move-moment',trees:{upsert:changed.map(stripMomentSources)}});
  const after=await reread(workspace,me);
  assert.deepEqual(sourceIdsOf(treeOf(after,'carried-tree')),['c1']);
  assert.deepEqual(sourceIdsOf(treeOf(after,'plain-tree')),['c2'],'옮긴 순간의 출처도 남는다');
});

test('#2159 복사: 원본 요청에서 출처를 빼도 원본·사본 출처가 남는다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  let made=0;
  const result=organizeMoments({version:1,trees:full.state.trees,prefs:full.state.prefs},
    {mode:'copy',fromTreeId:'carried-tree',momentIds:['c1'],toTreeIds:['plain-tree']},stamp,()=>'copied-'+(++made));
  const carried=treeOf(result.state,'carried-tree'),plain=treeOf(result.state,'plain-tree');
  // 화면은 사본에 출처를 실어 보낸다. 원본 트리 쪽 출처를 빼 보내도 저장된 값이 다시 붙는지 본다.
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'copy-moment',trees:{upsert:[stripMomentSources(carried),plain]}});
  const after=await reread(workspace,me);
  assert.deepEqual(sourceIdsOf(treeOf(after,'carried-tree')),['c1','c2'],'원본 출처는 빼고 보내도 남는다');
  const copy=treeOf(after,'plain-tree').moments.find(moment=>moment.id!=='p1');
  assert.equal(copy.visitSource?.momentId,'c1','사본에는 화면이 실어 보낸 출처가 그대로 남는다');
  assert.notEqual(copy.id,'c1');
});

test('#2159 묶어서 저장: 새 트리로 옮겨 묶어도 순간 출처가 남는다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  let made=0;
  const result=organizeMoments({version:1,trees:full.state.trees,prefs:full.state.prefs},
    {mode:'move',fromTreeId:'carried-tree',momentIds:['c1','c2'],toTreeIds:[],newTreeName:'묶음'},stamp,()=>'grouped-'+(++made));
  const removed=full.state.trees.filter(tree=>!result.state.trees.some(next=>next.id===tree.id)).map(tree=>tree.id);
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'group-moments',trees:{upsert:result.state.trees.map(stripMomentSources),remove:removed}});
  const after=await reread(workspace,me);
  assert.deepEqual(sourceIdsOf(treeOf(after,result.treeId)),['c1','c2'],'묶어 옮긴 순간의 출처도 남는다');
});

test('#2159 가져오기: PUT 요청에서 출처를 빼도 저장된 순간 출처가 남는다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  const exported={version:1,trees:[treeOf(full.state,'carried-tree')],prefs:{}};
  const imported=importTrees({version:1,trees:full.state.trees,prefs:full.state.prefs},exported);
  const request={...imported,trees:imported.trees.map(tree=>tree.id==='carried-tree'?stripMomentSources(tree):tree)};
  await workspace.write(me,{state:request,expectedRevision:full.revision,clientKey:'import-tree'});
  const after=await reread(workspace,me);
  assert.deepEqual(sourceIdsOf(treeOf(after,'carried-tree')),['c1','c2'],'빼고 보낸 원본의 출처는 저장할 때 다시 붙는다');
  const importedTree=after.trees.find(tree=>!['carried-tree','plain-tree'].includes(tree.id));
  assert.deepEqual(sourceIdsOf(importedTree),['c1','c2'],'가져온 사본은 파일에 실린 출처가 그대로 남는다');
});

test('#2159 트리 출처: PATCH에서 빼거나 다르게 보내도 저장된 값이 남는다(부분 병합·전체 검증)', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  const before=treeOf(full.state,'carried-tree');
  assert.deepEqual(before.visitSource,{shareId,handle:'shared_owner',title:'우리 이야기'},'씨앗에 트리 출처가 있다');
  // 부분 병합 길: 트리·순간 출처를 뺀 제목 고치기.
  const renamed={...before,title:'이름을 고친 트리'};
  const stripped=stripMomentSources(renamed);
  delete stripped.visitSource;
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'tree-source-partial',trees:{upsert:[stripped]}});
  let after=treeOf(await reread(workspace,me),'carried-tree');
  assert.equal(after.title,'이름을 고친 트리');
  assert.deepEqual(after.visitSource,{shareId,handle:'shared_owner',title:'우리 이야기'},'부분 병합 길에서 저장된 트리 출처가 다시 붙는다');
  // 전체 검증 길(treeOrder): 이번에는 다른(가짜) 출처를 실어 보낸다 — 저장된 값이 이긴다.
  const latest=await workspace.read(me);
  const again={...treeOf(latest.state,'carried-tree'),title:'다시 고친 이름',visitSource:{shareId,handle:'fake_handle',title:'가짜 출처'}};
  await workspace.patch(me,{expectedRevision:latest.revision,clientKey:'tree-source-full',trees:{upsert:[stripMomentSources(again)]},treeOrder:latest.state.trees.map(tree=>tree.id)});
  after=treeOf(await reread(workspace,me),'carried-tree');
  assert.equal(after.title,'다시 고친 이름');
  assert.deepEqual(after.visitSource,{shareId,handle:'shared_owner',title:'우리 이야기'},'전체 검증 길에서도 저장된 트리 출처가 다시 붙는다');
});

test('#2159 복사: 사본에 출처를 보내지 않아도 원본 id로 찾아 붙인다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  let made=0;
  const result=organizeMoments({version:1,trees:full.state.trees,prefs:full.state.prefs},
    {mode:'copy',fromTreeId:'carried-tree',momentIds:['c1'],toTreeIds:['plain-tree']},stamp,()=>'borrowed-'+(++made));
  const carried=stripMomentSources(treeOf(result.state,'carried-tree'));
  const plain=treeOf(result.state,'plain-tree');
  // 화면이 사본 출처를 보내지 않는 경우: 사본의 visitSource를 지우고 저장한다.
  const plainWithoutCopySource={...plain,moments:plain.moments.map(moment=>{const copy={...moment};delete copy.visitSource;return copy;})};
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'copy-no-source',trees:{upsert:[carried,plainWithoutCopySource]}});
  const after=await reread(workspace,me);
  const copy=treeOf(after,'plain-tree').moments.find(moment=>moment.id!=='p1');
  assert.equal(copy.copiedFrom,'c1');
  assert.deepEqual(copy.visitSource,{shareId,momentId:'c1',label:'한 팬의 러브트리'},'보내지 않아도 원본 id의 출처가 붙는다');
  assert.deepEqual(sourceIdsOf(treeOf(after,'carried-tree')),['c1','c2'],'원본 출처도 남는다');
});

test('#2159 되돌리기: 출처를 빼고 보낸 되돌리기 저장 뒤에도 순간 출처가 남는다', async () => {
  const {workspace,me}=await sourceFixture();
  const full=await workspace.read(me);
  let made=0;
  const result=organizeMoments({version:1,trees:full.state.trees,prefs:full.state.prefs},
    {mode:'copy',fromTreeId:'carried-tree',momentIds:['c1'],toTreeIds:['plain-tree']},stamp,()=>'undo-copy-'+(++made));
  await workspace.patch(me,{expectedRevision:full.revision,clientKey:'undo-setup',trees:{upsert:result.state.trees.filter(tree=>tree.id==='carried-tree'||tree.id==='plain-tree')}});
  const middle=await workspace.read(me);
  const undone=undoOrganize({version:1,trees:middle.state.trees,prefs:middle.state.prefs},result.record,stamp);
  const restored=undone.state.trees.filter(tree=>tree.id==='carried-tree'||tree.id==='plain-tree');
  await workspace.patch(me,{expectedRevision:middle.revision,clientKey:'undo-back',trees:{upsert:restored.map(stripMomentSources)}});
  const after=await reread(workspace,me);
  assert.deepEqual(sourceIdsOf(treeOf(after,'carried-tree')),['c1','c2'],'되돌린 순간의 출처도 남는다');
  assert.equal(treeOf(after,'plain-tree').moments.length,1,'되돌리면 사본이 걷힌다');
});
