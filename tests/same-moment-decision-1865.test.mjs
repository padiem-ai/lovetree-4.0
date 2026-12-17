import test from 'node:test';
import assert from 'node:assert/strict';
import {sameMomentResult,sameMomentTrees} from '../server/same-moment-service.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {createRateLimiter} from '../server/rate-limit.js';
import {ApiError} from '../server/errors.js';

const video='https://youtu.be/AbC123xyZ_0';
const ref='s'.repeat(24);
const row=(subject,start=10,end=20,extra={})=>({
 focus_subject_id:'owner',focus_url:video,focus_start_seconds:10,focus_end_seconds:20,
 subject_id:subject,tree_id:'tree-'+subject,moment_id:'m-'+subject,share_id:ref,
 tree_title:'공개 트리',moment_url:video,start_seconds:start,end_seconds:end,
 title:'공개 순간',ai_tester:false,...extra
});
const repo=rows=>({candidates:async()=>rows});
const input={productId:'test',viewerSubjectId:'viewer',shareId:ref,momentId:'m0'};

test('#1865 decision: whole video or bookmark is never a matching moment',async()=>{
 const whole=[row('owner',null,null,{focus_start_seconds:null,focus_end_seconds:null}),row('other',null,null,{focus_start_seconds:null,focus_end_seconds:null})];
 assert.deepEqual(await sameMomentResult(repo(whole),input),{
  peopleCount:0,aiMemberCount:0,matchingMomentCount:0,
  overlap:{rule:'range_iou',threshold:0.5},representatives:[]
 });
 assert.deepEqual(await sameMomentTrees(repo(whole),input),{items:[],hasMore:false});
 const bookmark=[row('owner',10,null,{focus_end_seconds:null}),row('other',10,null,{focus_end_seconds:null})];
 assert.equal((await sameMomentResult(repo(bookmark),input)).peopleCount,0);
 const ranges=[row('owner'),row('whole',null,null),row('bookmark',10,null),row('half',10,15)];
 assert.equal((await sameMomentResult(repo(ranges),input)).peopleCount,1);
 assert.equal((await sameMomentResult(repo(ranges),input)).matchingMomentCount,1);
});

test('#1865 decision: 0, 1, 2, many, duplicate owners and AI-only are separate',async()=>{
 for(const n of [0,1,2,9]){
  const rows=[row('owner'),...Array.from({length:n},(_,i)=>row('human'+i))];
  const response=await sameMomentResult(repo(rows),input);
  assert.equal(response.peopleCount,n);
  assert.equal(response.matchingMomentCount,n);
  assert.equal(response.representatives.length,Math.min(5,n));
 }
 const rows=[row('owner'),row('viewer'),row('human'),row('human',10,15,{tree_id:'other-tree',share_id:'t'.repeat(24)}),
  row('ai',10,20,{ai_tester:true}),row('ai',10,15,{tree_id:'other-ai-tree',ai_tester:true})];
 const result=await sameMomentResult(repo(rows),input);
 assert.equal(result.peopleCount,1);
 assert.equal(result.aiMemberCount,1);
 assert.equal(result.matchingMomentCount,4);
 const trees=await sameMomentTrees(repo(rows),input);
 assert.equal(trees.items.length,4,'both public trees of the same fan and AI are navigable');
 assert.ok(trees.items.every(card=>Object.keys(card).sort().join(',')==='shareId,title'));
 for(const response of [result,trees]){
  const body=JSON.stringify(response);
  for(const hidden of ['subject_id','tree_id','human','owner','viewer','ai_tester'])assert.equal(body.includes(hidden),false);
 }
});

test('#1865 trees endpoint: unavailable and unlisted tree data stay private, bounded list',async()=>{
 const rows=[row('owner'),...Array.from({length:86},(_,i)=>row('fan'+i,10,20,{tree_title:'트리 '+i,share_id:('s'+i).padEnd(24,'x')}))];
 const out=await sameMomentTrees(repo(rows),input);
 assert.equal(out.items.length,80);
 assert.equal(out.hasMore,true);
 await assert.rejects(()=>sameMomentTrees(repo([]),input),err=>err instanceof ApiError&&err.status===404);
});

test('#1865 public GET and private tree list use the existing authentication and request quota',async()=>{
 const seen=[];
 const service={
  sameMoment:async input=>{seen.push(['count',input]);return {peopleCount:1,aiMemberCount:0};},
  sameMomentTrees:async input=>{seen.push(['trees',input]);return {items:[{shareId:ref,title:'공개 트리'}],hasMore:false};}
 };
 const limiter=createRateLimiter({now:()=>1000});
 const handler=createCommunityHandler({service,productId:'test',
  authenticate:async()=>{throw new ApiError(401,'unauthenticated','guest');},
  rateLimiter:limiter,clientIpTrusted:true});
 const path='/api/community/shares/'+ref+'/moments/m0/same-moment';
 const request=endpoint=>handler({path:endpoint,method:'GET',query:new URLSearchParams(),headers:{'x-lovetree-client-ip':'203.0.113.8'}});
 assert.equal((await request(path)).status,200);
 const trees=await request(path+'/trees');
 assert.equal(trees.status,200);
 assert.equal(trees.body.items[0].title,'공개 트리');
 assert.equal(trees.headers['cache-control'],'no-store, max-age=0');
 assert.deepEqual(seen.map(v=>v[0]),['count','trees']);
 for(let i=2;i<30;i++)assert.equal((await request(path)).status,200);
 assert.equal((await request(path+'/trees')).status,429,'both endpoints share the original read quota');
 assert.equal(seen.length,30);
});

// ---- #1865 3단계: 내 공개 트리의 공개 주소(로그인한 본인만) ----
const MINE='a'.repeat(24),MINE_OLD='b'.repeat(24),PRIVATE='c'.repeat(24),HIDDEN='d'.repeat(24),GONE='e'.repeat(24),OTHER='f'.repeat(24);
function myTreesService(){
 const asked={list:[],visibility:[],hidden:[]};
 const shares=[
  {shareId:MINE,subjectId:'owner',treeId:'tree-public',status:'active',createdAt:'2026-12-02T00:00:00.000Z',entryMomentId:'m0',view:'book',momentCount:5},
  {shareId:MINE_OLD,subjectId:'owner',treeId:'tree-public',status:'active',createdAt:'2026-11-02T00:00:00.000Z',entryMomentId:'m0',view:'book',momentCount:5},
  {shareId:PRIVATE,subjectId:'owner',treeId:'tree-private',status:'active',createdAt:'2026-12-01T00:00:00.000Z'},
  {shareId:HIDDEN,subjectId:'owner',treeId:'tree-hidden',status:'active',createdAt:'2026-12-01T00:00:00.000Z'},
  {shareId:GONE,subjectId:'owner',treeId:'tree-revoked',status:'revoked',createdAt:'2026-12-01T00:00:00.000Z'},
  {shareId:OTHER,subjectId:'someone-else',treeId:'tree-public',status:'active',createdAt:'2026-12-03T00:00:00.000Z'}
 ];
 const service=createCommunityService({productId:'test',workspaceRepo:{},
  shareRepo:{list:async input=>{asked.list.push(input);return shares.filter(row=>row.subjectId===input.subjectId||input.subjectId==='owner'&&row.subjectId==='someone-else');}},
  visibilityRepo:{publicTreeIds:async input=>{asked.visibility.push(input);return new Set(['tree-public','tree-hidden','tree-revoked']);},get:async()=>({visibility:'private'})},
  communityRepo:{isHiddenShare:async input=>{asked.hidden.push(input.shareId);return input.treeId==='tree-hidden';}}});
 return {service,asked};
}

test('#1865 내 공개 트리 주소: 공개 트리만, 내 트리 id와 공개 주소만 준다',async()=>{
 const {service,asked}=myTreesService();
 const out=await service.myPublicTrees('owner');
 assert.deepEqual(out,{trees:[{treeId:'tree-public',shareId:MINE,url:'/t/'+MINE}]});
 assert.deepEqual(asked.list,[{productId:'test',subjectId:'owner',activeOnly:true}],'reads only the signed-in owner, every active share');
 assert.deepEqual(asked.visibility.map(v=>v.subjectId),['owner']);
 const body=JSON.stringify(out);
 for(const hidden of ['owner','someone-else',OTHER,PRIVATE,HIDDEN,GONE,MINE_OLD,'tree-private','tree-hidden','tree-revoked','entryMomentId','momentCount','subjectId','title'])
  assert.equal(body.includes(hidden),false,hidden+' must not leak');
 assert.ok(out.trees.every(tree=>Object.keys(tree).sort().join(',')==='shareId,treeId,url'));
 const none=createCommunityService({productId:'test',workspaceRepo:{},shareRepo:{list:async()=>[]},visibilityRepo:{publicTreeIds:async()=>new Set()},communityRepo:{}});
 assert.deepEqual(await none.myPublicTrees('owner'),{trees:[]},'only private trees: nothing to ask');
});

test('#1865 내 공개 트리 주소 API: 로그아웃 401, 로그인한 본인만, 남의 id 인자는 무시',async()=>{
 const seen=[];
 const service={myPublicTrees:async subjectId=>{seen.push(subjectId);return {trees:[{treeId:'tree-public',shareId:MINE,url:'/t/'+MINE}]};}};
 const handler=signedIn=>createCommunityHandler({service,productId:'test',
  authenticate:async()=>{if(!signedIn)throw new ApiError(401,'unauthenticated','guest');return {subjectId:'owner',productId:'test'};}});
 const path='/api/community/me/public-trees';
 const guest=await handler(false)({path,method:'GET',query:new URLSearchParams(),headers:{}});
 assert.equal(guest.status,401);
 assert.deepEqual(seen,[],'a guest never reaches the service');
 const mine=await handler(true)({path,method:'GET',query:new URLSearchParams('subjectId=someone-else&treeId=x'),headers:{}});
 assert.equal(mine.status,200);
 assert.equal(mine.headers['cache-control'],'no-store, max-age=0');
 assert.deepEqual(mine.body,{trees:[{treeId:'tree-public',shareId:MINE,url:'/t/'+MINE}]});
 assert.deepEqual(seen,['owner'],'the subject comes from the login, not from the request');
 assert.equal((await handler(true)({path,method:'POST',query:new URLSearchParams(),headers:{}})).status,404);
});

test('#1865 내 공개 트리 주소: 메모리 저장소로 공개·나만 보기·회수·남의 트리를 가른다',async()=>{
 const {createMemoryShareRepo}=await import('../server/testing/memory-share-repo.js');
 const {createMemoryTreeVisibilityRepo}=await import('../server/testing/memory-tree-visibility-repo.js');
 const shareRepo=createMemoryShareRepo(),visibilityRepo=createMemoryTreeVisibilityRepo(),productId='test';
 const share=(subjectId,treeId,shareId)=>shareRepo.create({productId,subjectId,treeId,shareId,entryMomentId:'m0',view:'book',momentCount:3});
 await share('owner','open',MINE_OLD);await share('owner','open',MINE);
 await share('owner','only-me',PRIVATE);await share('owner','pulled',GONE);await share('someone-else','open',OTHER);
 for(const [subjectId,treeId] of [['owner','open'],['owner','pulled'],['someone-else','open']])await visibilityRepo.set({productId,subjectId,treeId,visibility:'public'});
 await shareRepo.revoke({productId,subjectId:'owner',shareId:GONE});
 const service=createCommunityService({productId,shareRepo,visibilityRepo,workspaceRepo:{},communityRepo:{isHiddenShare:async()=>false}});
 assert.deepEqual(await service.myPublicTrees('owner'),{trees:[{treeId:'open',shareId:MINE,url:'/t/'+MINE}]},'newest live share of a public tree only');
 assert.deepEqual(await service.myPublicTrees('someone-else'),{trees:[{treeId:'open',shareId:OTHER,url:'/t/'+OTHER}]},'each account sees only its own tree');
 await visibilityRepo.set({productId,subjectId:'owner',treeId:'open',visibility:'private'});
 assert.deepEqual(await service.myPublicTrees('owner'),{trees:[]},'switching to 나만 보기 removes the address at once');
});

test('#2832 도우미 공개 트리 목록: 공개는 소개·공유 주소와 무관하고 비공개·남의 트리는 뺀다',async()=>{
 const {createTree,addMoment}=await import('../public/v41/domain.mjs');
 const {createMemoryShareRepo}=await import('../server/testing/memory-share-repo.js');
 const {createMemoryTreeVisibilityRepo}=await import('../server/testing/memory-tree-visibility-repo.js');
 const productId='test',clock='2026-12-01T00:00:00.000Z';
 const makeTree=title=>{let tree=createTree({subject:title,title,note:'첫 순간',emotion:'설렘',date:'2026-12-01',url:''},clock);return addMoment(tree,{type:'note',note:'둘째 순간',emotion:'기쁨',date:'2026-12-02',url:''},tree.moments[0].id,clock);};
 const sharedOn=makeTree('소개 켠 공개'),sharedOff=makeTree('소개 끈 공개'),noLink=makeTree('링크 없는 공개'),privateTree=makeTree('비공개'),otherPublic=makeTree('남의 공개');
 const shareRepo=createMemoryShareRepo(),visibilityRepo=createMemoryTreeVisibilityRepo();
 const ON='a'.repeat(24),OFF='b'.repeat(24),PRIV='d'.repeat(24);
 const share=(subjectId,treeId,shareId)=>shareRepo.create({productId,subjectId,treeId,shareId,entryMomentId:'m0',view:'book',momentCount:2});
 await share('owner',sharedOn.id,ON);await share('owner',sharedOff.id,OFF);await share('owner',privateTree.id,PRIV);
 for(const tree of [sharedOn,sharedOff,noLink])await visibilityRepo.set({productId,subjectId:'owner',treeId:tree.id,visibility:'public'});
 await visibilityRepo.set({productId,subjectId:'someone-else',treeId:otherPublic.id,visibility:'public'});
 const docs={owner:{doc:{version:1,trees:[sharedOn,sharedOff,noLink,privateTree],prefs:{}}},'someone-else':{doc:{version:1,trees:[otherPublic],prefs:{}}}};
 const service=createCommunityService({productId,shareRepo,visibilityRepo,workspaceRepo:{load:async({subjectId})=>docs[subjectId]||null},communityRepo:{isHiddenShare:async()=>false}});
 const rows=await service.assistPublicTrees('owner');
 const map=Object.fromEntries(rows.trees.map(row=>[row.treeId,row.shareId]));
 assert.deepEqual(Object.fromEntries(Object.entries(map).sort()),Object.fromEntries([[sharedOn.id,ON],[sharedOff.id,OFF],[noLink.id,noLink.id]].sort()));
 assert.equal(privateTree.id in map,false,'비공개 트리는 빠진다');
 assert.equal(otherPublic.id in map,false,'남의 트리는 빠진다');
 assert.deepEqual((await service.myPublicTrees('owner')).trees.map(row=>row.treeId).sort(),[sharedOn.id,sharedOff.id].sort(),'같은 순간 공감용 목록은 공유 주소가 있는 트리만 그대로 둔다');
 assert.deepEqual((await service.assistPublicTrees('someone-else')).trees,[{treeId:otherPublic.id,shareId:otherPublic.id}],'계정마다 자기 트리만');
 const seen=[];
 const handler=createCommunityHandler({service:{myPublicTrees:async()=>{seen.push('normal');return {trees:[]};},assistPublicTrees:async()=>{seen.push('assist');return {trees:[{treeId:'t',shareId:'s'}]};}},productId,authenticate:async()=>({productId,subjectId:'owner'})});
 const path='/api/community/me/public-trees';
 assert.deepEqual((await handler({path,method:'GET',query:new URLSearchParams(),headers:{'x-lt-assist':'1'}})).body,{trees:[{treeId:'t',shareId:'s'}]});
 assert.deepEqual((await handler({path,method:'GET',query:new URLSearchParams(),headers:{}})).body,{trees:[]});
 assert.deepEqual(seen,['assist','normal']);
});
