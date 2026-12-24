import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {buildDiscoverSummary,buildDiscoverViews,discoverPreview} from '../server/discover-card.js';
import {createTree,addMoment} from '../public/v41/domain.mjs';
import {createDiscoverListing} from '../server/db/discover-postgres.js';
import {readStoredDocument} from '../server/workspace-service.js';
import {openWorkspaceRepo} from '../server/memo-heads.js';
import {createPublicTrees,publicTreeKey} from '../server/public-trees.js';
import {parseSelectionRoute} from '../public/v41/selection-location.mjs';
import {createModelAdminRoleStore} from '../server/testing/model-admin-role-store.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createAdminRoleService,ROLE_UNKNOWN} from '../server/admin-roles.js';
import {ownerFixture,owner,shareId,label,viewer,makePublicHandler,compareRequests,paths,clock} from './helpers/public-owner-batch.mjs';

async function memoryFixture(n,mixed=false,{batchOverride=null,ownerRoleLookup=null,data=ownerFixture(n,{mixed})}={}){
 const productId='owner-batch-test';
 const workspace=createMemoryWorkspaceRepo(),store=createModelAdminRoleStore();
 for(const [subjectId,doc] of data.docs)await workspace.commit({productId,subjectId,doc,expectedRevision:0,clientKey:'fixture',requestHash:'fixture'});
 for(const row of data.roles)await store.assign({productId,...row,grantedBy:'fixture'});
 const index=new Map(data.shares.map(s=>[JSON.stringify([s.subjectId,s.treeId]),s]));
 const roles=new Map(data.roles.map(s=>[s.subjectId,s.role]));
 const base=createMemoryCommunityRepo({
  isPrivateTree:(_p,s,t)=>index.get(JSON.stringify([s,t]))?.private===true,
  isDiscoverOn:(_p,s,t)=>index.get(JSON.stringify([s,t]))?.discover===true,
  roleFor:ownerRoleLookup||(({subjectId})=>roles.get(subjectId)||null),hasRealCustomers:true,now:()=>clock
 });
 base.seedShares(data.shares.map(s=>({productId,...s})));
 if(mixed){
  await base.createReport({productId,reportId:'fixture-report',shareId:shareId(6),subjectId:viewer,reason:'시험',clientKey:'fixture'});
  await base.moderateReport({productId,reportId:'fixture-report',status:'closed',visibility:'hidden',actorSubjectId:viewer});
  await base.blockOwner({productId,blockerSubjectId:viewer,blockedSubjectId:owner(10)});
  await base.blockOwner({productId,blockerSubjectId:owner(11),blockedSubjectId:viewer});
 }
 let queries=0;
 const wrap=(repo,names)=>({...repo,...Object.fromEntries(names.map(name=>[name,async (...args)=>{queries++;return repo[name](...args);}]))});
 const workspaceRepo=wrap(workspace,['load','loadMany']);
 const roleStore=wrap(store,['roleFor','rolesFor']);
 if(batchOverride)roleStore.rolesFor=async args=>{queries++;return batchOverride(args,store);};
 const communityRepo=wrap(base,['listDiscoverableSummaries','listPublicTagShares']);
 return {workspace,store,productId,makeHandler:legacy=>makePublicHandler({productId,workspaceRepo,roleStore,communityRepo,legacy}),
  measure:async fn=>{queries=0;const response=await fn();return {response,queries};}};
}

test('#2270 보기를 빼면 기존 응답을 그대로 받고 트리를 고르면 같은 카드에 방문 주소를 받는다',async()=>{
 const {makeHandler}=await memoryFixture(1);
 const handle=makeHandler(false);
 const legacy=await handle(paths.shares);
 assert.equal(legacy.status,200);
 assert.deepEqual(Object.keys(legacy.body).sort(),['groups','groupsAll','items','nextCursor','totalVisible']);
 // #2318 순환 자료(previews)가 트리 보기 응답에 함께 실린다.
 assert.deepEqual(Object.keys(legacy.body.items[0]).sort(),[
  'cover','emotions','entryMomentId','lastActivityAt','momentCount','previews','saveCount','shareId','stats','subject','summary','title','view'
 ]);
 assert.deepEqual(Object.keys(legacy.body.items[0].previews).sort(),['board','map']);
 const explicit=await handle(paths.shares,{view:'tree'});
 assert.deepEqual(explicit,{...legacy,body:{...legacy.body,items:legacy.body.items.map(card=>({
  ...card,visitUrl:'#visit/'+shareId(1)+'/tree',preview:null
 }))}});
 const invalid=await handle(paths.shares,{view:'book'});
 assert.equal(invalid.status,400);
 assert.equal(invalid.body.error.code,'invalid_discover_view');
});

test('둘러보기 전환 자료는 공개 순간만 담아 한 번에 제공한다',async()=>{
 const data=ownerFixture(1);
 const tree=data.docs.get(owner(1)).trees[0];
 const original=tree.moments[0];
 tree.moments.push({...original,id:'private-for-bundle',parentId:original.id,visibility:'private',note:'비공개 전환 자료',url:'https://youtu.be/00000000999'});
 const fixture=await memoryFixture(1,false,{data});
 const result=await fixture.makeHandler(false)(paths.shares,{view:'tree',viewBundle:'1'});
 assert.equal(result.status,200);
 const card=result.body.items[0];
 assert.ok(card.previews?.board&&card.previews?.map&&card.previews?.shelf);
 assert.ok(Array.isArray(card.previews.shelf.trees));
 assert.equal(JSON.stringify(card.previews).includes('비공개 전환 자료'),false);
 assert.equal(JSON.stringify(card.previews).includes('00000000999'),false);
});

test('같은 주인의 서로 다른 트리는 각 트리부터 서재 미리보기에 보인다',async()=>{
 const data=ownerFixture(3);
 for(const i of [2,3]){
  data.docs.get(owner(1)).trees.push(...data.docs.get(owner(i)).trees);
  data.docs.delete(owner(i));
  data.shares[i-1].subjectId=owner(1);
 }
 const fixture=await memoryFixture(3,false,{data});
 const result=await fixture.makeHandler(false)(paths.shares,{view:'tree',viewBundle:'1'});
 assert.equal(result.body.items.length,3);
 for(const card of result.body.items){
  const shelf=card.previews.shelf.trees;
  assert.equal(shelf[0].title,card.title,'각 카드의 트리를 첫째로 보인다');
  assert.equal(new Set(shelf.map(tree=>tree.title)).size,shelf.length,'같은 트리를 반복하지 않는다');
 }
});

test('같은 영상의 다른 표지 장면은 서재에도 각각 보낸다',()=>{
 const data=ownerFixture(1);
 const tree=data.docs.get(owner(1)).trees[0];
 const selected={...tree,coverMode:'moment',coverMomentId:tree.moments[0].id};
 const first=discoverPreview({...selected,coverScene:1},'shelf');
 const second=discoverPreview({...selected,coverScene:2},'shelf');
 assert.equal(first.videoId,second.videoId);
 assert.notEqual(first.scene,second.scene,'서로 다른 표지 장면을 보존한다');
 assert.deepEqual([first.scene,second.scene],[1,2]);
});

test('#2270 보기를 바꿔도 비공개 트리·순간, 짧은 트리, 탈퇴·차단 계정이 새지 않는다',async()=>{
 const data=ownerFixture(20,{mixed:true});
 const main=data.docs.get(owner(1)).trees[0];
 const root=main.moments[0],longNote='🌱'.repeat(82);
 const videoId=i=>String(1000+i).padStart(11,'0');
 main.moments=Array.from({length:9},(_,i)=>({
  ...root,id:'view-moment-'+i,parentId:i?'view-moment-0':null,x:i*10,y:i*20,
  url:'https://youtu.be/'+videoId(i),note:i===0?longNote:'공개 한마디 '+i,
  links:i===0?['view-moment-1','view-moment-3']:[]
 }));
 Object.assign(main.moments[1],{visibility:'private',title:'숨긴 순간 이름',note:'숨긴 순간 한마디'});
 Object.assign(main.moments[2],{url:'https://front.test/api/media/private.jpg',note:'숨긴 사진 한마디'});
 main.coverMomentId=main.moments[1].id;
 Object.assign(data.shares[0],{entryMomentId:main.coverMomentId,momentCount:9});

 for(const i of [5,7,16,17,18,19,20]){
  const [tree]=data.docs.get(owner(i)).trees;
  data.docs.get(owner(1)).trees.push(tree);
  data.docs.delete(owner(i));
  data.shares[i-1].subjectId=owner(1);
 }
 for(const i of [5,7])data.shares[i-1].createdAt=new Date(Date.parse(clock)+100000).toISOString();
 data.docs.get(owner(14)).trees[0].moments.length=1;
 data.docs.get(owner(15)).trees[0].moments.length=1;
 data.shares[13].momentCount=1;
 data.shares[14].momentCount=1;
 data.docs.get(owner(1)).trees.find(tree=>tree.id==='tree-20').title='긴'.repeat(70);

 const fixture=await memoryFixture(20,true,{data});
 const handle=fixture.makeHandler(false);
 const excluded=[4,5,6,7,8,9,10,11,14,15];
 for(const view of ['tree','shelf','board','map']){
  const result=await handle(paths.shares,{view,limit:24},viewer);
  assert.equal(result.status,200,view);
  for(const i of excluded){
   assert.equal(result.body.items.some(card=>card.shareId===shareId(i)),false,view+' 제외 카드 '+i);
  }
  const card=result.body.items.find(item=>item.shareId===shareId(1));
  assert.equal(card.visitUrl,'#visit/'+shareId(1)+'/'+view);
  assert.deepEqual(parseSelectionRoute(card.visitUrl),{
   scope:'public',kind:'visit',shareId:shareId(1),view:view==='map'?'network':view,explicit:true
  });
  assert.equal(card.entryMomentId,'view-moment-0');
  assert.equal(card.momentCount,7);
  const json=JSON.stringify(result.body);
  for(const value of ['숨긴 순간 이름','숨긴 순간 한마디','숨긴 사진 한마디',videoId(1),'/api/media/',label(5),label(7)]){
   assert.equal(json.includes(value),false,view+' 비공개 값 '+value);
  }
  if(view==='tree')assert.equal(card.preview,null);
  if(view==='shelf')assert.deepEqual(card.preview,{trees:[
   {title:'긴'.repeat(60),videoId:'00000002001',scene:0},
   {title:label(19),videoId:'00000001901',scene:0},
   {title:label(18),videoId:'00000001801',scene:0},
   {title:label(17),videoId:'00000001701',scene:0}
  ]});
  if(view==='board')assert.deepEqual(card.preview,{moments:[0,3,4,5].map(i=>({
   videoId:videoId(i),emotion:'설렘',note:i===0?'🌱'.repeat(80):'공개 한마디 '+i
  }))});
  // #2543: 선은 실제 연결의 양 끝(edges)을 그대로 싣는다.
  if(view==='map')assert.deepEqual(card.preview,{momentCount:7,connectionCount:6,points:[
   {x:0,y:0},{x:0.43,y:0.43},{x:0.57,y:0.57},{x:0.71,y:0.71},{x:0.86,y:0.86},{x:1,y:1}
  ],edges:[{from:0,to:1},{from:0,to:2},{from:0,to:3},{from:0,to:4},{from:0,to:5}]});
 }
 const query=await handle(paths.shares,{view:'board',q:'숨긴 순간 이름'},viewer);
 assert.deepEqual(query.body.items,[]);
});

test('#2270 가짜 저장소 읽기는 보기별로 카드 한 장과 스무 장이 각각 세 번이다',async()=>{
 const fixture=await memoryFixture(20);
 const handle=fixture.makeHandler(false);
 for(const view of ['tree','shelf','board','map']){
  for(const limit of [1,20]){
   const {response,queries}=await fixture.measure(()=>handle(paths.shares,{view,limit}));
   assert.equal(response.status,200,view);
   assert.equal(response.body.items.length,limit,view);
   assert.equal(queries,3,view+' '+limit+'장');
  }
 }
});

test('#2270 색인 목록은 새 요약을 쓰고 예전 요약은 요청당 한 번만 보충한다',async()=>{
 const fixture=ownerFixture(20);
 for(const i of [2,3]){fixture.docs.get(owner(1)).trees.push(...fixture.docs.get(owner(i)).trees);fixture.docs.delete(owner(i));fixture.shares[i-1].subjectId=owner(1);}
 for(const doc of fixture.docs.values())for(const tree of doc.trees){tree.coverMode='moment';tree.coverMomentId=tree.moments[0].id;tree.coverScene=2;}
 for(const indexed of [true,false]){
  const rows=fixture.shares.map(share=>{
   const trees=fixture.docs.get(share.subjectId).trees;
   const scan=readStoredDocument({version:1,trees});
   const card=buildDiscoverSummary(scan,share).card;
   const card_json=JSON.stringify(indexed?{...card,viewData:buildDiscoverViews(scan,share)}:card);
   return {
    enabled:true,product_id:'fixture',subject_id:share.subjectId,share_id:share.shareId,
    tree_id:share.treeId,entry_moment_id:share.entryMomentId,initial_view:share.view,trees,
    created_at:new Date(share.createdAt),activity_at:new Date(share.createdAt),card_json
   };
  });
  let queries=0;
  const pool={async query({values}){
   queries++;
   if(Array.isArray(values[2])){
    const selected=rows.filter(row=>values[2].includes(row.share_id));
    return {rows:values.length===4?selected.flatMap(row=>[row,{...row,on_shelf:true}]):selected};
   }
   if(values.length===2)return {rows:[{total_visible:rows.length,owner_count:0,groups:[]}]};
   return {rows:rows.slice(0,values.at(-1))};
  }};
  const listing=createDiscoverListing(pool);
  const scope={productId:'fixture',sort:'latest',query:'',emotion:'',artistKey:'',weekSince:clock,limit:1};
  const original=await listing.list(scope);
  assert.equal(Object.hasOwn(original.items[0],'viewData'),false);
  assert.equal(Object.hasOwn(original.items[0],'preview'),false);
  for(const view of ['tree','shelf','board','map']){
   for(const limit of [1,20]){
    listing.invalidateCounts();
    queries=0;
    const result=await listing.list({...scope,view,limit});
    assert.equal(result.items.length,limit,view);
    assert.equal(result.items[0].visitUrl,'#visit/'+shareId(1)+'/'+view);
    // #2351 후속: 옛 행 폴백이 숨긴 순간 판정 표를 한 번 더 묻는다 — 새 요약·선반(폴백 없음)은 그대로다.
    const expected=indexed&&view!=='shelf'?2:(indexed?3:4);
    assert.equal(queries,expected,view+' '+limit+'장');
    queries=0;
    assert.deepEqual(await listing.list({...scope,view,limit}),result);
    assert.equal(queries,expected-1,view+' 집계 재사용');
   }
  }
  const bundled=await listing.list({...scope,view:'tree',viewBundle:true});
  assert.ok(bundled.items[0].previews?.board&&bundled.items[0].previews?.map&&bundled.items[0].previews?.shelf, '색인 및 옛 행 모두 전환 자료를 준다');
  assert.equal(bundled.items[0].previews.shelf.trees[0].scene,2,'색인과 구형 행에서 고른 장면을 복원한다');
  const many=await listing.list({...scope,view:'tree',viewBundle:true,limit:20});
  for(const card of many.items.slice(0,3))assert.equal(card.previews.shelf.trees[0].title,card.title,'같은 주인의 색인 카드도 각 트리를 먼저 보인다');
  if(indexed){
   for(const row of rows){const summary=JSON.parse(row.card_json);delete summary.viewData.previews.shelf.scene;row.card_json=JSON.stringify(summary);}
   listing.invalidateCounts();
   const stale=await listing.list({...scope,view:'tree',viewBundle:true});
   assert.equal(stale.items[0].previews.shelf.trees[0].scene,2,'장면이 빠진 기존 색인을 공개 원본으로 보충한다');
  }
 }
});

test('공개 목록의 계정 문서·역할 일괄 조회는 후보 수와 무관하게 3회 이하',async()=>{
 for(const n of [24,60,240,400]){
  const f=await memoryFixture(n);
  await compareRequests(f.makeHandler,f.measure,[
   [paths.shares,{limit:String(n)}],[paths.stats,{}],[paths.moments,{}],[paths.moments,{limit:'30'}],[paths.tags,{tag:'가수:검증그룹'}]
  ]);
  const handle=f.makeHandler(false);
  const cold=await f.measure(()=>handle(paths.stats));
  const warm=await f.measure(()=>handle(paths.stats));
  assert.equal(cold.queries,2);assert.equal(warm.queries,0);
  assert.deepEqual(cold.response,warm.response);
 }
});

test('공개 목록 응답 바이트와 숨김·비공개·차단·시험 계정·명예회원 판정을 유지',async()=>{
 const f=await memoryFixture(24,true);
 await compareRequests(f.makeHandler,f.measure);
 const handle=f.makeHandler(false);
 for(const i of [4,5,6,7,8,9]){
  const card=await handle(paths.shares,{q:label(i)});
  const tag=await handle(paths.tags,{tag:'노래:검증-'+i});
  assert.deepEqual(card.body.items,[],'제외 카드 '+i);
  assert.deepEqual(tag.body.items,[],'제외 순간 '+i);
 }
 assert.equal((await handle(paths.shares,{q:label(3)})).body.items[0].aiTester,true);
 for(const i of [10,11,12]){
  assert.deepEqual((await handle(paths.tags,{tag:'노래:검증-'+i},viewer)).body.items,[]);
 }
 assert.deepEqual((await handle(paths.shares,{q:label(10)},viewer)).body.items,[]);
 for(const i of [1,2,13])assert.equal((await handle(paths.shares,{q:label(i)})).body.items[0].shareId,shareId(i));
});

test('역할 일괄 조회는 제품 격리·없는 행·잘못된 식별자·조회 실패를 단건과 같이 판정',async()=>{
 const store=createModelAdminRoleStore(),productId='owner-batch-test',ids=[owner(1),owner(2),owner(3),'invalid-owner'];
 await store.assign({productId,subjectId:ids[0],role:'ai_customer',grantedBy:'fixture'});
 await store.assign({productId:'other-product',subjectId:ids[1],role:'tester',grantedBy:'fixture'});
 const svc=createAdminRoleService({store,productId});
 const opt={unknownOnFailure:true};
 const batch=await svc.rolesFor({productId,subjectIds:[...ids,ids[0]]},opt);
 assert.equal(batch.size,4);
 for(const id of ids)assert.equal(batch.get(id),await svc.roleFor({productId,subjectId:id},opt));
 assert.equal(batch.get(ids[1]),null);
 assert.equal(batch.get(ids[3]),ROLE_UNKNOWN);
 const explicit=await store.rolesFor({productId,subjectIds:[ids[0],ids[1],ids[2],ids[0]]});
 assert.equal(explicit.size,3,'요청한 모든 서로 다른 계정 키');
 assert.equal(explicit.has(ids[1]),true,'역할 없는 정상 계정도 명시적인 키');
 assert.equal(explicit.get(ids[1]),null);
 const foreign=await svc.rolesFor({productId:'other-product',subjectIds:ids},opt);
 assert.ok([...foreign.values()].every(role=>role===null));
 const broken=createAdminRoleService({productId,store:{...store,
  rolesFor:async()=>{throw Error('시험 오류');},
  roleFor:async input=>{if(input.subjectId===ids[2])throw Error('시험 오류');return store.roleFor(input);}
 }});
 const fallback=await broken.rolesFor({productId,subjectIds:ids},opt);
 assert.equal(fallback.get(ids[0]),'ai_customer');
 assert.equal(fallback.get(ids[2]),ROLE_UNKNOWN);
});

test('메모리 문서 일괄 조회는 같은 제품만 읽고 없는 계정을 생략하며 원본을 보호',async()=>{
 const f=await memoryFixture(2);
 const ids=[owner(1),owner(2),owner(3),owner(1)];
 await f.workspace.commit({productId:'other-product',subjectId:owner(3),doc:{version:1,trees:[]},expectedRevision:0,clientKey:'fixture',requestHash:'fixture'});
 const batch=await f.workspace.loadMany({productId:f.productId,subjectIds:ids});
 assert.equal(batch.size,2);assert.equal(batch.has(owner(3)),false);
 assert.deepEqual(batch.get(owner(1)),await f.workspace.load({productId:f.productId,subjectId:owner(1)}));
 batch.get(owner(1)).doc.trees.length=0;
 assert.equal((await f.workspace.load({productId:f.productId,subjectId:owner(1)})).doc.trees.length,1);
});


// #1614: 정상 '역할 없음'은 명시적인 null, 부분 결과 누락은 모름으로 닫는다.
// 이 계약은 서버와 저장소의 양쪽을 함께 검증해야 한다.
test('#1614 부분 결과: 명시적 역할 없음과 누락된 시험 계정을 구분',async()=>{
 const productId='owner-batch-test', good=owner(1), missed=owner(4);
 const store={
  async roleFor({subjectId}){return subjectId===missed?{productId,subjectId,role:'tester'}:null;},
  async rolesFor(){return new Map([[good,null]]);}
 };
 const admin=createAdminRoleService({store,productId});
 const roles=await admin.rolesFor({productId,subjectIds:[good,missed]},{unknownOnFailure:true});
 assert.equal(roles.get(good),null,'명시한 역할 없음은 정상 공개 계정');
 assert.equal(roles.get(missed),ROLE_UNKNOWN,'누락한 계정은 모름');
 assert.equal(roles.size,2);
});

test('#1614 부분 일괄 조회에서 빠진 시험 계정은 공개 카드·태그·순간에서 제외, 질의 상한 유지',async()=>{
 const missing=owner(4);
 const f=await memoryFixture(24,true,{
  ownerRoleLookup:()=>null,
  batchOverride:async({productId,subjectIds},store)=>{
   // 모든 일반 계정의 역할 없음은 명시한다. 시험 계정 하나만 누락한다.
   const result=new Map();
   for(const subjectId of subjectIds){
    if(subjectId===missing)continue;
    result.set(subjectId,await store.roleFor({productId,subjectId}));
   }
   return result;
  }
 });
 const handle=f.makeHandler(false);
 for(const [path,query] of [
   [paths.shares,{q:label(4)}],
   [paths.tags,{tag:'노래:검증-4'}],
   [paths.moments,{limit:'30'}]
 ]){
  const {response,queries}=await f.measure(()=>handle(path,query));
  assert.equal(response.status,200,path);
  assert.ok(queries<=3,path+' 질의 수: '+queries);
  assert.equal(response.body.items.some(item=>item.shareId===shareId(4)),false,path+' 부분 결과 누락 계정 제외');
 }
 const {response,queries}=await f.measure(()=>handle(paths.shares,{q:label(1)}));
 assert.equal(queries,3);
 assert.equal(response.body.items[0]?.shareId,shareId(1),'명시적 역할 없음 일반 계정 공개 유지');
});

test('#2543 후속 지도: 일자로 이어진 트리는 가로로 펼치고 점 간격을 지킨다',async()=>{
 const stamp='2026-11-20T00:00:00.000Z';
 const input=i=>({subject:'한 팬의 무대 기록',title:'무대 순간 '+(i+1),date:'2026-11-20',note:'공연장 불빛이 천천히 켜졌어요',emotion:'설렘',url:'https://youtu.be/'+String(6000+i).padStart(11,'0')});
 let tree=createTree(input(0),stamp);
 for(let i=1;i<4;i++)tree=addMoment(tree,input(i),tree.moments.at(-1).id,stamp);
 tree={...tree,moments:tree.moments.map(m=>{const{x,y,...rest}=m;return rest;})};
 const preview=discoverPreview(tree,'map');
 assert.equal(preview.points.length,4);
 assert.ok(preview.points.every(p=>p.y===0.5),'일자 체인은 한가운데 줄');
 for(let i=1;i<preview.points.length;i++)assert.ok(preview.points[i].x-preview.points[i-1].x>=0.15,'점 사이 간격 '+(i));
 assert.ok(preview.points[0].x<=0.1&&preview.points.at(-1).x>=0.9,'칸 폭 대부분 사용');
 assert.deepEqual(preview.edges,[{from:0,to:1},{from:1,to:2},{from:2,to:3}]);
});

// ---- #3135: 한꺼번에 몰릴 때 공개 목록을 나눠 쓰는 규칙 ----
async function crowdFixture({data=ownerFixture(6)}={}){
 const productId='crowd-test',docs=createMemoryWorkspaceRepo(),store=createModelAdminRoleStore(),memos=new Map();
 for(const [subjectId,doc] of data.docs)await docs.commit({productId,subjectId,doc,expectedRevision:0,clientKey:'fixture',requestHash:'fixture'});
 for(const row of data.roles)await store.assign({productId,...row,grantedBy:'fixture'});
 const state=new Map(data.shares.map(s=>[JSON.stringify([s.subjectId,s.treeId]),{private:s.private===true,discover:s.discover!==false}]));
 const base=createMemoryCommunityRepo({isPrivateTree:(_p,s,t)=>state.get(JSON.stringify([s,t]))?.private===true,isDiscoverOn:(_p,s,t)=>state.get(JSON.stringify([s,t]))?.discover===true,now:()=>clock});
 base.seedShares(data.shares.map(s=>({productId,...s})));
 const seen={lists:0,loads:[]},hold={list:null,load:null};
 const communityRepo={...base,async listPublicTagShares(input){seen.lists++;const rows=await base.listPublicTagShares(input);await hold.list?.();return rows;}};
 const repo={...docs,
  async publicMarks({subjectIds}){const out=new Map();for(const id of subjectIds){const stored=await docs.load({productId,subjectId:id});if(stored)out.set(id,String(stored.revision));}return out;},
  async loadMarked(input){
   seen.loads.push(...input.subjectIds);await hold.load?.();
   return new Map([...await docs.loadMany(input)].map(([id,stored])=>[id,{doc:stored.doc,mark:String(stored.revision)}]));
  }};
 const extras={async closedMemos({subjectIds}){return new Map(subjectIds.filter(id=>memos.has(id)).map(id=>[id,memos.get(id).value]));},async memoMarks({subjectIds}){return new Map(subjectIds.filter(id=>memos.has(id)).map(id=>[id,memos.get(id).mark]));}};
 return {productId,docs,base,state,memos,seen,hold,extras,repo,communityRepo,ask:makePublicHandler({productId,workspaceRepo:openWorkspaceRepo(repo,extras),roleStore:store,communityRepo})};
}
const all={orientation:'all',limit:'30'};
const treesIn=answer=>[...new Set(answer.body.items.map(item=>item.shareId))].sort();

test('#3135 같은 것을 동시에 물으면 계산은 한 번이고, 다음 물음은 바뀐 사람의 기록만 다시 읽는다',async()=>{
 const {productId,docs,ask,seen}=await crowdFixture();
 const answers=await Promise.all(Array.from({length:20},()=>ask(paths.moments,all)));
 for(const answer of answers)assert.deepEqual(answer,answers[0]);
 assert.equal(answers[0].body.items.length,18);
 assert.deepEqual([seen.lists,seen.loads.length],[1,6]);
 await ask(paths.moments,all);await ask(paths.tags,{tag:'가수:검증그룹'});
 assert.equal(seen.loads.length,6,'바뀐 것이 없으면 문서를 읽지 않는다');
 const stored=await docs.load({productId,subjectId:owner(2)}),doc=structuredClone(stored.doc);
 doc.trees[0].moments[0].title='방금 바꾼 제목';
 await docs.commit({productId,subjectId:owner(2),doc,expectedRevision:stored.revision,clientKey:'change',requestHash:'change'});
 assert.ok((await ask(paths.moments,all)).body.items.some(item=>item.title==='방금 바꾼 제목'));
 assert.deepEqual(seen.loads.slice(6),[owner(2)]);
});

test('#3135 함께 물어도 보는 사람마다 다른 답이 섞이지 않는다(손님 · 주인 · 차단한 사람 · 차단당한 사람 · 가린 사람)',async()=>{
 const {productId,base,ask}=await crowdFixture();
 await base.blockOwner({productId,blockerSubjectId:'blocker',blockedSubjectId:owner(1)});
 await base.blockOwner({productId,blockerSubjectId:owner(2),blockedSubjectId:'blocked'});
 await base.upsertViewerHide({productId,subjectId:'hider',kind:'tree',itemId:shareId(3),title:'',at:null});
 const without=(...gone)=>[1,2,3,4,5,6].filter(i=>!gone.includes(i)).map(shareId);
 const who=[null,owner(5),'blocker','blocked','hider'];
 const lists=[without(),without(5),without(1),without(2),without()];
 for(let round=0;round<3;round++){
  const got=await Promise.all([...who,...who].map(id=>ask(paths.moments,all,id)));
  assert.deepEqual(got.map(treesIn),[...lists,...lists]);
 }
 const tags=await Promise.all(who.map(id=>ask(paths.tags,{tag:'가수:검증그룹'},id)));
 assert.deepEqual(tags.map(treesIn),[without(),without(5),without(1),without(2),without(3)]);
});

test('#3135 나만 보기 · 차단 · 순간 숨김은 다음 물음에서 바로 막히고, 먼저 돌던 계산에 태우지 않는다',async()=>{
 const {productId,base,state,ask,hold,seen}=await crowdFixture();
 assert.equal((await ask(paths.moments,all)).body.items.length,18);
 // 첫 물음이 목록을 읽은 뒤 멈춘 사이에 1번 트리를 나만 보기로 바꾼다. 그 뒤의 물음은 바뀐 것을 본다.
 let release,arrived;const stop=new Promise(resolve=>{release=resolve;}),reached=new Promise(resolve=>{arrived=resolve;});
 hold.list=()=>{arrived();return stop;};
 const before=seen.lists,early=ask(paths.moments,all);
 await reached;hold.list=null;
 state.get(JSON.stringify([owner(1),'tree-1'])).private=true;
 const late=[ask(paths.moments,all),ask(paths.moments,all)];
 await new Promise(resolve=>setImmediate(resolve));release();await early;
 for(const answer of await Promise.all(late))assert.equal(treesIn(answer).includes(shareId(1)),false);
 assert.equal(seen.lists-before,2,'늦게 온 둘은 다음 계산 하나를 나눠 쓴다');
 await base.blockOwner({productId,blockerSubjectId:'reader',blockedSubjectId:owner(2)});
 assert.equal(treesIn(await ask(paths.moments,all,'reader')).includes(shareId(2)),false);
 await base.setMomentHidden({productId,subjectId:owner(3),treeId:'tree-3',momentId:'m-3-1',hidden:true,actorSubjectId:'admin',shareId:shareId(3)});
 assert.equal((await ask(paths.moments,all)).body.items.some(item=>item.id==='m-3-1'),false);
});

test('#3135 기록의 판이 그대로여도 메모가 바뀌면 옮겨 간 한마디를 바로 비운다',async()=>{
 const {ask,memos,extras,repo,docs}=await crowdFixture();
 const notes=async()=>(await ask(paths.moments,all)).body.items.filter(item=>item.shareId===shareId(1)).map(item=>item.note);
 assert.deepEqual(await notes(),['시험 기록','시험 기록','시험 기록']);
 memos.set(owner(1),{mark:'1',value:new Map([['tree-1',new Map([['m-1-0',['시험 기록\n나만 보는 글']]])]])});
 assert.deepEqual((await notes()).sort(),['','시험 기록','시험 기록']);
 // 메모의 표식을 읽을 수 없으면 기록의 표식만 믿고 나눠 쓰지 않는다.
 assert.equal(openWorkspaceRepo(repo,{closedMemos:extras.closedMemos}).publicMarks,undefined);
 assert.equal(openWorkspaceRepo(docs,extras).publicMarks,undefined);
});

test('#3135 나눠 쓰던 계산이 실패하면 함께 탄 물음만 실패하고 다음 물음은 새로 한다',async()=>{
 const {ask,hold,seen}=await crowdFixture();
 hold.load=async()=>{throw new Error('끊김');};
 const failed=await Promise.all(Array.from({length:5},()=>ask(paths.moments,all)));
 assert.deepEqual(failed.map(answer=>answer.status),[500,500,500,500,500]);
 hold.load=null;
 assert.equal((await ask(paths.moments,all)).body.items.length,18);
 assert.equal(seen.lists,2);
});

test('#3135 공개 트리 보관은 정한 양을 넘지 않고, 밀려난 것도 다시 읽어 같은 답을 준다',async()=>{
 const reads=[],trees=createPublicTrees({productId:'p',maxMoments:9,readTree:doc=>doc,project:doc=>({moments:doc.moments}),workspaceRepo:{
  publicMarks:async({subjectIds})=>new Map(subjectIds.map(id=>[id,'1'])),
  loadMarked:async({subjectIds})=>{reads.push(...subjectIds);return new Map(subjectIds.map(id=>[id,{mark:'1',doc:{moments:[id+'1',id+'2',id+'3']}}]));}}});
 const share=id=>({subjectId:id,treeId:'t',shareId:'s-'+id});
 for(const id of ['a','b','c','a'])assert.deepEqual((await trees.read([share(id)])).get(publicTreeKey(share(id))).moments,[id+'1',id+'2',id+'3']);
 assert.ok(trees.stats().moments<=9);
 assert.deepEqual(reads,['a','b','c','a']);
});

test('#3135 남이 읽고 있던 기록을 함께 기다려도, 그사이 바뀌었으면 옛것을 쓰지 않고 다시 읽는다',async()=>{
 let text='옛 글',mark='1',reads=0,release;const gate=new Promise(resolve=>{release=resolve;});
 const trees=createPublicTrees({productId:'p',readTree:doc=>doc,project:doc=>({moments:[doc]}),workspaceRepo:{
  publicMarks:async({subjectIds})=>new Map(subjectIds.map(id=>[id,mark])),
  loadMarked:async({subjectIds})=>{const found=[text,mark];if(++reads===1)await gate;return new Map(subjectIds.map(id=>[id,{doc:found[0],mark:found[1]}]));}}});
 const share={subjectId:'a',treeId:'t',shareId:'s'},key=publicTreeKey(share);
 const early=trees.read([share]);await new Promise(resolve=>setImmediate(resolve));
 text='새 글';mark='2';
 const late=[trees.read([share]),trees.read([share])];await new Promise(resolve=>setImmediate(resolve));release();
 assert.deepEqual((await early).get(key).moments,['옛 글']);
 for(const got of await Promise.all(late))assert.deepEqual(got.get(key).moments,['새 글']);
});
