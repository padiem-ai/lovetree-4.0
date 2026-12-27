import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree,editTree,addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryFollowRepo} from '../server/testing/memory-follow-repo.js';
import {FOLLOW_LIMIT} from '../server/db/follows-postgres.js';
import {createUnlimitedResolver} from '../server/member-tier.js';
import { createMemoryTreeDiscoverRepo } from '../server/testing/memory-tree-discover-repo.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {createShareService} from '../server/share-service.js';
import {readStoredDocument} from '../server/workspace-service.js';
import {ApiError} from '../server/errors.js';
import {createRateLimiter} from '../server/rate-limit.js';
import {createAdminRoleService} from '../server/admin-roles.js';
import {orderTreeMoments} from '../public/v41/community-moments-order.mjs';

const PRODUCT='lovetree-test',principal=subjectId=>({productId:PRODUCT,subjectId});
const CLOCK='2026-11-01T00:00:00.000Z';
const PHOTO='https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
function sampleTree(url=PHOTO){return createTree({subject:'윤슬',title:'첫 무대',note:'다시 보고 싶은 빛',emotion:'설렘',date:'2026-11-01',url},CLOCK);}
async function setup({url=PHOTO,coverMode='',coverDesign='',mediaMetadata=null,admin=null,signupAtFor=null,handleRepo=null,withFollows=false,rateLimiter=null}={}){
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 let tree=sampleTree(url);
 if(mediaMetadata)tree={...tree,moments:tree.moments.map((moment,index)=>index===0?{...moment,mediaMetadata}:moment)};
 if(coverMode)tree=editTree(tree,{title:tree.title,subject:tree.subject,coverMomentId:tree.moments[0].id,coverDesign,coverMode});
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
 const shareRepo=createMemoryShareRepo();let share=await shareRepo.create({productId:PRODUCT,shareId:'s'.repeat(24),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 share=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
 const adminStub=admin||{roleFor:async value=>value.subjectId==='admin'?'admin':null};
 const communityRepo=createMemoryCommunityRepo({now:()=>CLOCK,roleFor:adminStub.roleFor});
 const followRepo=withFollows?createMemoryFollowRepo({communityRepo,handleRepo,now:()=>CLOCK}):null;
 communityRepo.seedShares([share]);
 let id=0;
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:adminStub,makeId:()=>String(++id).padStart(24,'c'),now:()=>Date.UTC(2026,10,1),signupAtFor,handleRepo,followRepo});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 return {tree,workspaceRepo,shareRepo,communityRepo,followRepo,service,handle:createCommunityHandler({authenticate,service,productId:PRODUCT,rateLimiter})};
}
const call=(handle,method,path,{body,account,key,query}={})=>handle({method,path,query:new URLSearchParams(query||''),headers:{...(account?{account}:{}),...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},body:body?JSON.stringify(body):''});

// SQL 소속·표의 정합성은 격리 PostgreSQL에서, 여기서는 인증·경계·응답 계약을 검사한다.
function stageRequests({ at, now=()=>at, signupAtFor, stageVoteRepo }) {
 const service=createCommunityService({productId:PRODUCT,now,signupAtFor,stageVoteRepo});
 return createCommunityHandler({productId:PRODUCT,service,authenticate:async ({headers})=>{
  if(!headers.account)throw new ApiError(401,'unauthenticated','로그인이 필요해요.');
  return principal(headers.account);
 }});
}

test('무대 PUT은 가입 7일 정각부터 허용하고 철회된 무대와 비로그인 쓰기를 막는다',async()=>{
 const at=Date.parse('2026-11-22T15:00:00Z'), week=7*86400000, writes=[];
 const stageVoteRepo={
  detail:async ({stageId})=>stageId==='visible'?{stageId}:null,
  setVote:async input=>{writes.push(input);return input.enabled&&input.stageId==='visible'?{saved:true,voted:true,weeklyVoters:null}:null;}
 };
 const signupAtFor=async ({subjectId})=>({eligible:new Date(at-week),young:new Date(at-week+1),invalid:'invalid'}[subjectId]);
 const handle=stageRequests({at,signupAtFor,stageVoteRepo});
 const vote=(account,id='visible',method='PUT')=>call(handle,method,'/api/community/stages/'+id+'/vote',{account});
 for(const account of ['young','missing','invalid']){
  const denied=await vote(account);
  assert.equal(denied.status,403);
  assert.equal(denied.body.error.code,'vote_too_new');
  assert.match(denied.headers['cache-control'],/no-store/);
 }
 assert.equal((await vote('young','withdrawn')).status,404);
 for(const method of ['PUT','DELETE'])assert.equal((await vote(undefined,'visible',method)).status,401);
 assert.equal(writes.length,0);
 const admitted=await vote('eligible');
 assert.equal(admitted.status,200);
 assert.deepEqual(admitted.body,{saved:true,voted:true,weeklyVoters:null});
 assert.deepEqual(writes[0],{productId:PRODUCT,stageId:'visible',subjectId:'eligible',enabled:true,votedAt:'2026-11-22T15:00:00.000Z',
  since:'2026-11-22T15:00:00.000Z',until:'2026-11-29T15:00:00.000Z'});
 assert.equal((await vote('eligible','withdrawn')).body.error.code,'stage_not_found');
 const removed=await vote('young','withdrawn','DELETE');
 assert.equal(removed.status,204);
 assert.equal(removed.body,undefined);
 assert.equal(writes.at(-1).enabled,false);
 let clock=at-1;
 const crossing=stageRequests({now:()=>clock,stageVoteRepo,signupAtFor:async()=>{
  clock=at;
  return new Date(at-week);
 }});
 assert.equal((await call(crossing,'PUT','/api/community/stages/visible/vote',{account:'crossing'})).status,403);
 assert.equal(writes.some(input=>input.subjectId==='crossing'),false);
});

test('공개 무대 조회는 열람자·한국 주 경계·다른 트리 커서를 전달하고 쓰기 횟수를 제한한다',async()=>{
 const at=Date.parse('2026-11-22T14:59:59.999Z'), calls=[];
 const shareId='s'.repeat(24),cursor='t'.repeat(24);
 const stageVoteRepo={
  resolveMoment:async input=>{calls.push(input);return {stageId:'public-stage'};},
  detail:async input=>{calls.push(input);return {stageId:input.stageId};},
  popular:async input=>{calls.push(input);return [];},
  setVote:async()=>undefined
 };
 const handle=stageRequests({at,stageVoteRepo});
 const resolved=await call(handle,'GET','/api/community/shares/'+shareId+'/moments/m0/stage');
 assert.deepEqual(resolved.body,{stageId:'public-stage'});
 assert.deepEqual(calls.at(-1),{productId:PRODUCT,viewerSubjectId:null,shareId,momentId:'m0'});
 const popular=await call(handle,'GET','/api/community/stages/popular');
 assert.deepEqual(popular.body,{weekStart:'2026-11-15T15:00:00.000Z',weekEndExclusive:'2026-11-22T15:00:00.000Z',items:[]});
 const detail=await call(handle,'GET','/api/community/stages/public-stage',{account:'viewer',query:{currentShareId:shareId,cursor}});
 assert.equal(detail.status,200);
 assert.equal(calls.at(-1).viewerSubjectId,'viewer');
 assert.equal(calls.at(-1).currentShareId,shareId);
 assert.equal(calls.at(-1).afterShareId,cursor);
 assert.equal((await call(handle,'GET','/api/community/stages/public-stage',{query:{cursor:'?'}})).status,400);
 for(const res of [resolved,popular,detail])assert.match(res.headers['cache-control'],/no-store/);
 for(let i=0;i<40;i++)assert.equal((await call(handle,'DELETE','/api/community/stages/s/vote',{account:'viewer'})).status,204);
 assert.equal((await call(handle,'PUT','/api/community/stages/s/vote',{account:'viewer'})).status,429);
});

test('discovery exposes only the live projected share and supports search and emotion filters',async()=>{
 const {handle,tree}=await setup();
 const list=await call(handle,'GET','/api/community/shares',{query:'q=윤슬&emotion=설렘&limit=1'});
 assert.equal(list.status,200);assert.equal(list.headers['cache-control'],'no-store, max-age=0');
 assert.equal(list.body.items.length,1);assert.equal(list.body.items[0].title,tree.title);assert.equal(list.body.items[0].cover.url,'');
 assert.equal(JSON.stringify(list.body).includes('alice'),false);assert.equal(list.body.items[0].stats.hearts,0);
 const empty=await call(handle,'GET','/api/community/shares',{query:'q=없는검색'});
 assert.deepEqual(empty.body.items,[]);
});

test('#1843 자동 발급된 공개 아이디도 다른 공개 트리를 찾는다',async()=>{
 const handleRepo={subjectForHandle:async({handle})=>handle==='gardener-4821'?'alice':null,handlesFor:async({subjectIds})=>new Map(subjectIds.map(id=>[id,{handle:'gardener-4821'}]))};
 const {handle}=await setup({handleRepo});
 const result=await call(handle,'GET','/api/community/shares',{query:'owner=gardener-4821'});
 assert.equal(result.status,200);
 assert.equal(result.body.owner.handle,'gardener-4821');
 assert.equal(result.body.owner.treeCount,1);
 assert.equal(result.body.items.length,1);
});

// 2026-11-30: 공개 목록과 공개 순간은 주인 공개 아이디 하나만 내보낸다(이메일·실명·내부 id 없음).
test('공개 목록·순간은 owner.handle만 담고, 핸들이 없으면 owner를 넣지 않는다',async()=>{
 const handleRepo={handlesFor:async({subjectIds})=>new Map(subjectIds.map(subjectId=>[subjectId,{handle:'gardener-4821'}]))};
 const {handle}=await setup({url:'https://youtu.be/aqz-KE-bpKQ',mediaMetadata:{vertical:true,title:'세로 영상'},handleRepo});
 const list=await call(handle,'GET','/api/community/shares');
 assert.deepEqual(list.body.items[0].owner,{handle:'gardener-4821'});
 assert.deepEqual(Object.keys(list.body.items[0].owner),['handle'],'owner는 handle 하나뿐');
 const feed=await call(handle,'GET','/api/public/moments');
 assert.equal(feed.body.items.length,1);
 assert.deepEqual(feed.body.items[0].owner,{handle:'gardener-4821'});
 assert.deepEqual(Object.keys(feed.body.items[0].owner),['handle']);
 const body=JSON.stringify({list:list.body,feed:feed.body});
 for(const secret of ['alice','@','example.test'])assert.equal(body.includes(secret),false,secret);
 const bare=await setup({url:'https://youtu.be/aqz-KE-bpKQ',mediaMetadata:{vertical:true,title:'세로 영상'}});
 const bareList=await call(bare.handle,'GET','/api/community/shares');
 assert.equal('owner' in bareList.body.items[0],false,'핸들이 없으면 owner를 넣지 않는다');
});

test('browse cover sends an address only for moment mode — photo/design/basic stay url-less (#425 2번)',async()=>{
 const external='https://example.com/cover.jpg';
 const momentMode=await setup({url:external,coverMode:'moment'});
 const momentCard=(await call(momentMode.handle,'GET','/api/community/shares')).body.items[0];
 assert.equal(momentCard.cover.url,external,'순간에서 표지는 외부 링크 주소를 보낸다');
 assert.equal(momentCard.momentCount,1);
 const designMode=await setup({url:external,coverMode:'design',coverDesign:'texture-3'});
 assert.equal((await call(designMode.handle,'GET','/api/community/shares')).body.items[0].cover.url,'','디자인 표지는 주소를 보내지 않는다');
 const photoDesign=await setup({coverMode:'photo',coverDesign:'texture-1'});
 assert.equal((await call(photoDesign.handle,'GET','/api/community/shares')).body.items[0].cover.url,'','사진 표지는 공개에서 디자인이 되고 주소가 없다');
 const photoBasic=await setup({coverMode:'photo'});
 assert.equal((await call(photoBasic.handle,'GET','/api/community/shares')).body.items[0].cover.url,'','사진 표지 + 디자인 없음은 기본 색 표지');
});

test('비유튜브 링크 표지는 외부 이미지 호스트를 거르고 기본 그림을 사용한다',async()=>{
 const external='https://images.example.com/articles/og.jpg';
 const linked=await setup({url:'https://example.com/article',coverMode:'moment',mediaMetadata:{title:'기사 제목',channel:'기사 채널',thumbnail:external}});
 const card=(await call(linked.handle,'GET','/api/community/shares')).body.items[0];
 assert.equal(card.cover.thumbnailUrl,'','유튜브 밖 썸네일은 공개하지 않는다');
 assert.equal((await linked.workspaceRepo.load(principal('alice'))).doc.trees[0].moments[0].mediaMetadata.thumbnail,external,'저장 원본에 썸네일은 유지된다');
 const blocked=await setup({url:'https://example.com/article',coverMode:'moment',mediaMetadata:{title:'기사 제목',thumbnail:'javascript:alert(1)'}});
 const blockedCard=(await call(blocked.handle,'GET','/api/community/shares')).body.items[0];
 assert.equal(blockedCard.cover.thumbnailUrl,'');
 const imageLink=await setup({url:'https://images.example.com/cover.jpg',coverMode:'moment'});
 assert.equal((await call(imageLink.handle,'GET','/api/community/shares')).body.items[0].cover.thumbnailUrl,'','그림 확장자 링크라도 허용 목록 밖 주소는 거른다');
 const plain=await setup({url:'http://example.com/article',coverMode:'moment'});
 assert.equal((await call(plain.handle,'GET','/api/community/shares')).body.items[0].cover.thumbnailUrl,'','평문 링크 주소는 썸네일로 쓰지 않는다');
});

test('#611 3번: AI 테스터 기록은 둘러보기 카드에 aiTester 한 비트만 내린다',async()=>{
 const {handle}=await setup();
 // 보통 기록(alice)은 표지가 없고 계정 정보도 없다.
 const plain=await call(handle,'GET','/api/community/shares');
 assert.equal(plain.status,200);assert.equal(plain.body.items[0].aiTester,undefined);
 assert.equal(JSON.stringify(plain.body).includes('alice'),false);
 // ai_customer 역할이면 aiTester:true만 있고, 이메일·subject 등 계정 정보는 없다.
 const ai=await setup({admin:{roleFor:async value=>value.subjectId==='alice'?'ai_customer':null}});
 const tester=await call(ai.handle,'GET','/api/community/shares');
 assert.equal(tester.body.items[0].aiTester,true);
 assert.equal(JSON.stringify(tester.body).includes('alice'),false);
 assert.equal(JSON.stringify(tester.body).includes('@'),false);
});

test('둘러보기 카드와 반응 응답은 통계 허용 목록만 내린다',async()=>{
 const {handle,communityRepo}=await setup(),shareId='s'.repeat(24);
 const summaries=communityRepo.listDiscoverableSummaries.bind(communityRepo);
 communityRepo.listDiscoverableSummaries=async input=>{
  const rows=await summaries(input);
  for(const row of rows){row.stats.futureStat='future-stat-value';row.stats.reactions.future='future-reaction';row.stats.mine.push('future');}
  return rows;
 };
 communityRepo.stats=async()=>({favorites:1,hearts:2,comments:3,favored:false,hearted:true,reactions:{heart:2,like:1,future:9},mine:['heart','future'],futureStat:'future-stat-value'});
 const list=await call(handle,'GET','/api/community/shares');
 const stats=list.body.items[0].stats;
 assert.deepEqual(Object.keys(stats).sort(),['comments','favored','favorites','hearted','hearts','mine','reactions','weeklyFavorites']);
 assert.deepEqual(Object.keys(stats.reactions).sort(),['angry','heart','laugh','love','sad','wow','like'].sort());
 assert.deepEqual(stats.mine,[]);
 const reaction=await call(handle,'PUT',`/api/community/shares/${shareId}/reaction`,{account:'bob',body:{kind:'like'}});
 assert.deepEqual(Object.keys(reaction.body.stats).sort(),['comments','favored','favorites','hearted','hearts','mine','reactions','voted','weeklyFavorites']);
 assert.equal(JSON.stringify(reaction.body).includes('future'),false);
});

test('favorites and reactions are authenticated, idempotent and remain outside workspace JSON',async()=>{
 const {handle,workspaceRepo}=await setup(),shareId='s'.repeat(24);
 assert.equal((await call(handle,'PUT',`/api/community/shares/${shareId}/favorite`)).status,401);
 const first=await call(handle,'PUT',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
 const again=await call(handle,'PUT',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
 const heart=await call(handle,'PUT',`/api/community/shares/${shareId}/reaction`,{account:'bob'});
 assert.equal(first.body.stats.favorites,1);assert.equal(again.body.stats.favorites,1);assert.equal(heart.body.stats.hearts,1);
 assert.deepEqual((await call(handle,'GET','/api/community/me/favorites',{account:'bob'})).body.shareIds,[shareId]);
 const stored=await workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 assert.equal(JSON.stringify(stored.doc).includes('favorites'),false);assert.equal(JSON.stringify(stored.doc).includes('reaction'),false);
});

// 담기 = 트리 투표(#824 대표 결정): 1인 1표 영구. 가입 7일은 저장을 막지 않고 순위 집계만 가른다(#1918 3번).
test('담기는 표를 남긴다 — 재담기에도 표는 하나고 응답에 표 유무·이번 주 수가 있다',async()=>{
 const DAY=24*60*60*1000,NOW=Date.UTC(2026,10,1); // 2026-11-01(일) — 이번 주는 10-26(월) 00:00 KST 시작
 const signupAtFor=async({subjectId})=>new Date(NOW-8*DAY).toISOString(); // bob: 가입 8일째 → 투표 가능
 const {handle,communityRepo}=await setup({signupAtFor}),shareId='s'.repeat(24);
 const first=await call(handle,'PUT',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
 assert.equal(first.status,200);
 assert.equal(first.body.stats.voted,true,'담으면 표가 있다');
 assert.equal(first.body.stats.weeklyFavorites,1,'이번 주 표 수가 응답에 따라온다');
 // 해제 뒤 재담기 — 표는 새로 세지 않는다(1인 1표 영구)
 await call(handle,'DELETE',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
 const again=await call(handle,'PUT',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
 assert.equal(again.status,200);
 assert.equal(again.body.stats.voted,true);
 assert.equal(again.body.stats.weeklyFavorites,1,'재담기로 표가 늘지 않는다');
 assert.equal(await communityRepo.hasVoted({productId:PRODUCT,targetKind:'tree',targetId:shareId,subjectId:'bob'}),true);
});

test('가입 7일 미만도 담기는 저장된다 — 표는 남지만 던진 때 기준으로 순위·이번 주 수에서 뺀다(#1918 3번)',async()=>{
  const DAY=24*60*60*1000,NOW=Date.UTC(2026,10,1);
  const cases=[
   {label:'가입 3일째',at:new Date(NOW-3*DAY).toISOString()},
   {label:'가입 6일 23시간',at:new Date(NOW-7*DAY+60*1000).toISOString()},
   {label:'가입일을 못 읽음(행 없음)',at:null}
  ];
  for(const c of cases){
   const signupAtFor=async({subjectId})=>c.at;
   const {handle,communityRepo}=await setup({signupAtFor}),shareId='s'.repeat(24);
   const res=await call(handle,'PUT',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
   assert.equal(res.status,200,c.label);
   assert.equal(res.body.stats.voted,true,c.label+': 담기 표는 남는다');
   assert.equal(res.body.stats.weeklyFavorites,0,c.label+': 던진 때 7일 미만이면 이번 주 수에 세지 않는다');
   assert.equal(await communityRepo.hasVoted({productId:PRODUCT,targetKind:'tree',targetId:shareId,subjectId:'bob'}),true,c.label);
   const list=await call(handle,'GET','/api/community/shares');
   assert.equal(list.body.items[0].stats.favorites,1,c.label+': 즐겨찾기 행은 그대로 남는다');
  }
  // 경계: 정확히 7일째 던진 표부터는 센다
  const boundary=await setup({signupAtFor:async()=>new Date(NOW-7*DAY).toISOString()}),shareId='s'.repeat(24);
  const counted=await call(boundary.handle,'PUT',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
  assert.equal(counted.status,200,'7일째 되면 투표가 세진다');
  assert.equal(counted.body.stats.weeklyFavorites,1);
});

test('이번 주 표 수는 주 시작(월요일 0시 KST) 이후만 센다',async()=>{
 const DAY=24*60*60*1000,NOW=Date.UTC(2026,10,1);
 const {handle,communityRepo}=await setup({signupAtFor:async()=>new Date(NOW-30*DAY).toISOString()}),shareId='s'.repeat(24);
 // 지난 주(주 시작 전)에 남은 표 — 백필된 옛 담기 같은 경우
 await communityRepo.recordVote({productId:PRODUCT,targetKind:'tree',targetId:shareId,subjectId:'old-fan',votedAt:new Date(NOW-8*DAY).toISOString()});
 const res=await call(handle,'PUT',`/api/community/shares/${shareId}/favorite`,{account:'bob'});
 assert.equal(res.status,200);
 assert.equal(res.body.stats.weeklyFavorites,1,'지난 주 표는 이번 주 수에서 빠진다');
});

// #824 결정 2: 둘러보기 카드에 이번 주 표 수가 따라오고, sort=popular로 많이 담긴 순 정렬이 된다.
test('둘러보기 카드 stats에 weeklyFavorites가 있고 sort=popular로 정렬된다',async()=>{
 const DAY=24*60*60*1000,NOW=Date.UTC(2026,10,1);
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const treeA=sampleTree(),treeB=sampleTree();
 await workspace.write(principal('alice'),{state:{version:1,trees:[treeA]},expectedRevision:0,clientKey:'seed'});
 await workspace.write(principal('carol'),{state:{version:1,trees:[treeB]},expectedRevision:0,clientKey:'seed'});
 const shareRepo=createMemoryShareRepo();
 const sB=await shareRepo.create({productId:PRODUCT,shareId:'b'.repeat(24),subjectId:'carol',treeId:treeB.id,entryMomentId:treeB.moments[0].id,view:'book',momentCount:3});
 const sA=await shareRepo.create({productId:PRODUCT,shareId:'a'.repeat(24),subjectId:'alice',treeId:treeA.id,entryMomentId:treeA.moments[0].id,view:'book',momentCount:3});
 await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:sA.shareId,discoverable:true});
 await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'carol',shareId:sB.shareId,discoverable:true});
 const communityRepo=createMemoryCommunityRepo();communityRepo.seedShares([sB,sA]);
 // sB에 이번 주 표 2개, sA에 이번 주 1개 + 지난 주 1개
 await communityRepo.recordVote({productId:PRODUCT,targetKind:'tree',targetId:sB.shareId,subjectId:'v1',votedAt:new Date(NOW-1*DAY).toISOString()});
 await communityRepo.recordVote({productId:PRODUCT,targetKind:'tree',targetId:sB.shareId,subjectId:'v2',votedAt:new Date(NOW-2*DAY).toISOString()});
 await communityRepo.recordVote({productId:PRODUCT,targetKind:'tree',targetId:sA.shareId,subjectId:'v3',votedAt:new Date(NOW-1*DAY).toISOString()});
 await communityRepo.recordVote({productId:PRODUCT,targetKind:'tree',targetId:sA.shareId,subjectId:'v0',votedAt:new Date(NOW-8*DAY).toISOString()});
 let id=0;
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:{roleFor:async()=>null},makeId:()=>String(++id).padStart(24,'c'),now:()=>NOW});
 const popular=await service.discover({sort:'popular'});
 assert.deepEqual(popular.items.map(i=>i.shareId),[sB.shareId,sA.shareId],'많이 담긴 순으로 정렬된다');
 assert.equal(popular.items[0].stats.weeklyFavorites,2);
 assert.equal(popular.items[1].stats.weeklyFavorites,1,'지난 주 표는 카드 집계에서 빠진다');
 const latest=await service.discover({});
 assert.deepEqual(latest.items.map(i=>i.shareId),[sA.shareId,sB.shareId],'기본 정렬은 최근 공개 활동순이다');
 assert.equal(latest.items[0].stats.weeklyFavorites,1,'기본 정렬에서도 이번 주 수는 응답에 있다');
 const weird=await service.discover({sort:'nonsense'});
 assert.deepEqual(weird.items.map(i=>i.shareId),[sA.shareId,sB.shareId],'모르는 sort 값은 기본으로 돌린다');
});

test('comments use an idempotency key, hide account ids and enforce author, tree owner or admin delete',async()=>{
 const {handle,communityRepo}=await setup(),shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 assert.equal((await call(handle,'POST',path,{account:'bob',body:{body:'좋은 순간이에요'}})).body.error.code,'idempotency_key_required');
 const made=await call(handle,'POST',path,{account:'bob',key:'comment-key-0001',body:{body:'좋은 순간이에요'}});
 const replay=await call(handle,'POST',path,{account:'bob',key:'comment-key-0001',body:{body:'바뀌면 안 돼요'}});
 assert.equal(made.status,201);assert.equal(replay.body.comment.id,made.body.comment.id);
 const publicList=await call(handle,'GET',path);assert.equal(publicList.body.comments[0].mine,false);assert.equal(publicList.body.comments[0].canDelete,false);assert.equal(JSON.stringify(publicList.body).includes('bob'),false);
 // 삭제 단추: 작성자·트리 주인·운영자에게만 보이고, 고치기는 작성자만 한다.
 for(const [account,canDelete] of [['bob',true],['alice',true],['admin',true],['eve',false]]){
  const [seen]=(await call(handle,'GET',path,{account})).body.comments;
  assert.equal(seen.canDelete,canDelete,account);assert.equal(seen.canEdit,account==='bob',account);
 }
 const item=made=>`/api/community/comments/${made.body.comment.id}`,stored=made=>communityRepo.inspect().comments.find(row=>row.id===made.body.comment.id);
 assert.equal((await call(handle,'DELETE',item(made),{account:'eve'})).status,403);
 assert.equal(stored(made).status,'visible');
 // 운영자: 남의 댓글은 숨김 + 감사 기록('hide_comment').
 assert.equal((await call(handle,'DELETE',item(made),{account:'admin'})).status,200);
 assert.equal(stored(made).status,'hidden');
 assert.deepEqual(communityRepo.inspect().audits.map(({action,targetType,targetId,actorSubjectId})=>({action,targetType,targetId,actorSubjectId})),[{action:'hide_comment',targetType:'comment',targetId:made.body.comment.id,actorSubjectId:'admin'}]);
 assert.deepEqual((await call(handle,'GET',path,{account:'admin'})).body.comments,[]);
 // 트리 주인과 작성자: 'deleted'이고 감사 기록은 남기지 않는다. 운영자가 쓴 자기 댓글도 같다.
 for(const [account,author,key] of [['alice','bob','comment-key-0002'],['bob','bob','comment-key-0003'],['admin','admin','comment-key-0004']]){
  const own=await call(handle,'POST',path,{account:author,key,body:{body:'지울 댓글'}});
  assert.equal((await call(handle,'DELETE',item(own),{account})).status,200,account);
  assert.equal(stored(own).status,'deleted',account);
 }
 assert.equal(communityRepo.inspect().audits.length,1);
});

test('#2547: 기존 트리 댓글에 현재 아이디와 AI 표시가 붙고 차단하면 보이지 않는다',async()=>{
 const batches=[];
 const handleRepo={handlesFor:async({subjectIds})=>{batches.push([...subjectIds].sort());return new Map([
  ['alice',{handle:'tree_owner',name:'비공개 이름'}],['bob',{handle:'garden_fan',email:'private@example.test'}]
 ]);}};
 const {handle,communityRepo}=await setup({handleRepo,admin:{roleFor:async({subjectId})=>subjectId==='bob'?'ai_customer':null}});
 const shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 for(const [i,subjectId] of ['alice','bob','gone'].entries())await communityRepo.createComment({productId:PRODUCT,shareId,subjectId,commentId:`legacy-${i}`,clientKey:`legacy-${i}`,body:'기존 댓글'});
 const read=await call(handle,'GET',path);
 assert.equal(read.status,200);
 assert.deepEqual(read.body.comments.map(c=>[c.id,c.authorHandle,c.authorLabel,!!c.aiTester]),[
  ['legacy-2','','떠난 회원',false],['legacy-1','garden_fan','@garden_fan',true],['legacy-0','tree_owner','@tree_owner',false]
 ]);
 assert.deepEqual(batches,[['alice','bob','gone']]);
 assert.doesNotMatch(JSON.stringify(read.body),/subjectId|alice|bob|private@example|비공개 이름/);
 await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'eve',blockedSubjectId:'bob'});
 assert.deepEqual((await call(handle,'GET',path,{account:'eve'})).body.comments.map(c=>c.id),['legacy-2','legacy-0']);
});

test('#2547 지운 부모의 답글을 전부 차단하면 자리 표시도 사라진다',async()=>{
 const {handle,communityRepo}=await setup();
 const shareId='s'.repeat(24), path=`/api/community/shares/${shareId}/comments`;
 const write=(commentId,subjectId,parentId)=>communityRepo.createComment({productId:PRODUCT,shareId,subjectId,commentId,clientKey:commentId,body:'시험 댓글',parentId});
 await write('parent','alice');
 await write('reply-a','bob','parent');
 await write('reply-b','carol','parent');
 await communityRepo.deleteComment({productId:PRODUCT,commentId:'parent',subjectId:'alice'});
 await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'bob',blockedSubjectId:'eve'});
 const ids=async(account)=>(await call(handle,'GET',path,{account})).body.comments.map(row=>[row.id,row.deleted]);
 assert.deepEqual(await ids('eve'),[['parent',true],['reply-b',false]],'읽을 수 있는 답글이 하나라도 있으면 자리를 남긴다');
 await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'eve',blockedSubjectId:'carol'});
 assert.deepEqual(await ids('eve'),[],'양방향 차단을 적용하고 빈 부모는 숨긴다');
 assert.deepEqual((await ids()).map(([id])=>id).sort(),['parent','reply-a','reply-b'],'비로그인 보기에는 개인 차단을 적용하지 않는다');
});

test('#2547 차단한 작성자는 같은 시각의 댓글 50개 쪽 경계를 차지하지 않는다',async()=>{
 const {handle,communityRepo}=await setup();
 const shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 for(let i=0;i<56;i++){
  const id=`entry-${String(i).padStart(2,'0')}`;
  await communityRepo.createComment({productId:PRODUCT,shareId,subjectId:[55,5,1].includes(i)?'bob':'carol',commentId:id,clientKey:id,body:'기존 댓글'});
 }
 await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'eve',blockedSubjectId:'bob'});
 const get=async query=>{ const res=await call(handle,'GET',path,{account:'eve',query});assert.equal(res.status,200);return res.body; };
 const first=await get();
 assert.equal(first.comments.length,50);
 assert.ok(first.nextBefore.endsWith('|entry-04'),first.nextBefore);
 const second=await get(`before=${encodeURIComponent(first.nextBefore)}`);
 assert.deepEqual(second.comments.map(c=>c.id),['entry-03','entry-02','entry-00']);
 assert.equal(second.nextBefore,null);
 const expected=Array.from({length:56},(_,i)=>i).reverse().filter(i=>![55,5,1].includes(i)).map(i=>`entry-${String(i).padStart(2,'0')}`);
 assert.deepEqual([...first.comments,...second.comments].map(c=>c.id),expected);
});

test('#2547 기존 댓글은 공개 아이디를 바꾼 직후 새 아이디로 읽고 원본은 건드리지 않는다',async()=>{
 let current='first_fan';
 const {handle,communityRepo}=await setup({handleRepo:{handlesFor:async()=>new Map([['bob',{handle:current}]])}});
 const shareId='s'.repeat(24), path=`/api/community/shares/${shareId}/comments`;
 await communityRepo.createComment({productId:PRODUCT,shareId,subjectId:'bob',commentId:'old-comment',clientKey:'old-comment',body:'기존 댓글'});
 const before=await communityRepo.getComment({productId:PRODUCT,commentId:'old-comment'});
 const read=async()=>{const res=await call(handle,'GET',path);assert.equal(res.status,200);return res.body.comments[0];};
 const original=await read();
 assert.equal(original.authorHandle,'first_fan');
 assert.equal(original.authorLabel,'@first_fan');
 current='renamed_fan';
 const renamed=await read();
 assert.equal(renamed.id,'old-comment');
 assert.equal(renamed.authorHandle,'renamed_fan');
 assert.equal(renamed.authorLabel,'@renamed_fan');
 assert.deepEqual(await communityRepo.getComment({productId:PRODUCT,commentId:'old-comment'}),before);
});

test('#1846 1단계: 댓글 작성자가 트리 주인이면 isOwner만 true — 주인 id는 나가지 않는다',async()=>{
 const {handle}=await setup(),path=`/api/community/shares/${'s'.repeat(24)}/comments`;
 const owner=await call(handle,'POST',path,{account:'alice',key:'owner-key-0101',body:{body:'주인의 말'}});
 assert.equal(owner.status,201);assert.equal(owner.body.comment.isOwner,true);
 await call(handle,'POST',path,{account:'bob',key:'owner-key-0102',body:{body:'손님의 말'}});
 const list=await call(handle,'GET',path,{account:'bob'});
 const seen=Object.fromEntries(list.body.comments.map(comment=>[comment.body,comment]));
 assert.equal(seen['주인의 말'].isOwner,true);assert.equal(seen['손님의 말'].isOwner,false);
 // #1846 2단계: 답글을 붙일 수 있도록 parentId(그리고 지워진 부모 자리 표시용 deleted)가 함께 온다.
 assert.deepEqual(Object.keys(seen['손님의 말']).sort(),['authorHandle','authorLabel','body','canDelete','canEdit','createdAt','deleted','edited','id','isOwner','mine','parentId','sec','updatedAt']);
 assert.equal(JSON.stringify(list.body).includes('alice'),false);assert.equal(JSON.stringify(list.body).includes('bob'),false);
 const edited=await call(handle,'PATCH',`/api/community/comments/${owner.body.comment.id}`,{account:'alice',body:{body:'고친 주인의 말'}});
 assert.equal(edited.body.comment.isOwner,true);
 assert.equal((await call(handle,'GET',path)).body.comments.find(comment=>comment.body==='고친 주인의 말').isOwner,true);
});

test('#1846 2단계: 답글은 부모 아래로 묶이고, 한 단계·같은 트리·살아 있는 부모만 허용하며 지운 부모는 자리를 남긴다',async()=>{
 const {handle}=await setup(),shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 const parent=await call(handle,'POST',path,{account:'bob',key:'reply-parent-0001',body:{body:'부모 댓글'}});
 assert.equal(parent.status,201);assert.equal(parent.body.comment.parentId,'');assert.equal(parent.body.comment.deleted,false);
 const reply=await call(handle,'POST',path,{account:'alice',key:'reply-child-0001',body:{body:'주인의 답글',parentId:parent.body.comment.id}});
 assert.equal(reply.status,201);assert.equal(reply.body.comment.parentId,parent.body.comment.id);assert.equal(reply.body.comment.isOwner,true);
 // 목록은 일반 댓글(최신순) 뒤에 그 부모의 답글을 붙여 준다 — 화면이 부모 아래로 묶는다.
 const listed=(await call(handle,'GET',path,{account:'bob'})).body.comments;
 assert.deepEqual(listed.map(row=>[row.body,row.parentId]),[['부모 댓글',''],['주인의 답글',parent.body.comment.id]]);
 // 답글의 답글은 한 단계라 거절한다.
 const deep=await call(handle,'POST',path,{account:'bob',key:'reply-child-0002',body:{body:'답글의 답글',parentId:reply.body.comment.id}});
 assert.equal(deep.status,400);assert.equal(deep.body.error.code,'reply_depth_not_allowed');
 // 없는 부모는 404 — 남의 트리 댓글도 같은 404로 닫힌다(대상 확인은 서버가 한다).
 const missing=await call(handle,'POST',path,{account:'bob',key:'reply-child-0003',body:{body:'없는 부모',parentId:'missing-parent'}});
 assert.equal(missing.status,404);assert.equal(missing.body.error.code,'comment_not_found');
 // 부모를 지우면 자리 표시(본문·권한 없음)로 남고 답글은 그대로 보인다.
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${parent.body.comment.id}`,{account:'bob'})).status,200);
 const after=(await call(handle,'GET',path,{account:'bob'})).body.comments;
 const placeholder=after.find(row=>row.id===parent.body.comment.id);
 assert.equal(placeholder.deleted,true);assert.equal(placeholder.body,'');assert.equal(placeholder.authorLabel,'');assert.equal(placeholder.canDelete,false);assert.equal(placeholder.canEdit,false);
 assert.equal(after.find(row=>row.id===reply.body.comment.id).body,'주인의 답글');
 // 지워진 부모에는 답글을 달 수 없다.
 const gone=await call(handle,'POST',path,{account:'eve',key:'reply-child-0004',body:{body:'지운 부모에',parentId:parent.body.comment.id}});
 assert.equal(gone.status,404);assert.equal(gone.body.error.code,'comment_not_found');
 // 권한·삭제 규칙은 답글에도 같다 — 트리 주인과 운영자만 남의 답글을 지운다.
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${reply.body.comment.id}`,{account:'eve'})).status,403);
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${reply.body.comment.id}`,{account:'alice'})).status,200);
});

test('memory repo deleteComment follows the PostgreSQL rule: author or share owner delete, admin hides with an audit row',async()=>{
 const {communityRepo}=await setup(),shareId='s'.repeat(24);
 for(const commentId of ['c1','c2','c3'])await communityRepo.createComment({productId:PRODUCT,commentId,shareId,subjectId:'bob',body:'댓글',clientKey:'repo-'+commentId});
 const remove=(commentId,subjectId,admin)=>communityRepo.deleteComment({productId:PRODUCT,commentId,subjectId,admin});
 assert.equal(await remove('c1','eve'),null,'제3자');
 assert.equal((await remove('c1','bob')).status,'deleted','작성자');
 assert.equal((await remove('c2','alice')).status,'deleted','그 공유의 주인');
 assert.equal((await remove('c3','admin',true)).status,'hidden','운영자');
 assert.equal(await remove('c3','admin',true),null,'이미 숨긴 댓글');
 assert.deepEqual(communityRepo.inspect().audits.map(({action,targetType,targetId,actorSubjectId})=>[action,targetType,targetId,actorSubjectId]),[['hide_comment','comment','c3','admin']]);
});

test('지운 댓글 되살리기: 본인만 되살리고 운영자 숨김과 30일 지난 댓글은 막는다',async()=>{
 let nowMs=Date.UTC(2026,10,18,0,0,0);
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const tree=sampleTree();
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
 const shareRepo=createMemoryShareRepo();
 let share=await shareRepo.create({productId:PRODUCT,shareId:'s'.repeat(24),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 share=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
 const adminStub={roleFor:async v=>v.subjectId==='admin'?'admin':null};
 const communityRepo=createMemoryCommunityRepo({now:()=>new Date(nowMs).toISOString(),roleFor:adminStub.roleFor});communityRepo.seedShares([share]);
 let seq=0;
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:adminStub,makeId:()=>String(++seq).padStart(24,'c'),now:()=>nowMs});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createCommunityHandler({authenticate,service,productId:PRODUCT});
 const shareId=share.shareId;
 let writeSeq=0;
 const write=async(body)=>{const r=await call(handle,'POST',`/api/community/shares/${shareId}/comments`,{account:'bob',key:'restore-write-'+(++writeSeq),body:{body}});assert.equal(r.status,201);return r.body.comment;};
 const restore=(account,id,pathShare=shareId)=>call(handle,'POST',`/api/community/shares/${pathShare}/comments/${id}/restore`,{account});
 const mine=await write('내 댓글');
 // 지우기 전 되살리기는 그대로 돌려준다.
 assert.equal((await restore('bob',mine.id)).status,200,'지우기 전 복원 요청은 멱등');
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${mine.id}`,{account:'bob'})).status,200);
 // 남의 댓글과 다른 공유 경로의 복원은 막는다.
 const other=await restore('eve',mine.id);
 assert.equal(other.status,403);assert.equal(other.body.error.code,'comment_forbidden');
 assert.equal((await restore('bob',mine.id,'t'.repeat(24))).status,404,'범위가 다른 복원은 찾지 못한다');
 // 본인은 30일 안에 되살릴 수 있다.
 const back=await restore('bob',mine.id);
 assert.equal(back.status,200);assert.equal(back.body.comment.body,'내 댓글');assert.equal(back.body.comment.deleted,false);
 // 운영자가 숨긴 댓글은 본인도 되살릴 수 없다.
 const hidden=await write('숨겨질 댓글');
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${hidden.id}`,{account:'admin'})).status,200);
 const denied=await restore('bob',hidden.id);
 assert.equal(denied.status,403);assert.equal(denied.body.error.code,'comment_forbidden');
 // 30일이 지나면 되살릴 수 없다.
 const old=await write('오래 지울 댓글');
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${old.id}`,{account:'bob'})).status,200);
 nowMs+=31*24*60*60*1000;
 const expired=await restore('bob',old.id);
 assert.equal(expired.status,403);assert.equal(expired.body.error.code,'comment_restore_expired');
});

test('owner state can comment but cannot block its own public tree',async()=>{
 const {handle}=await setup(),shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 assert.equal((await call(handle,'POST',path)).status,401);
 const made=await call(handle,'POST',path,{account:'alice',key:'owner-comment-0001',body:{body:'내 공개 기록의 안내'}});assert.equal(made.body.comment.mine,true);assert.equal(made.body.comment.canDelete,true);
 const blocked=await call(handle,'POST',`/api/community/shares/${shareId}/block`,{account:'alice'});assert.equal(blocked.status,400);assert.equal(blocked.body.error.code,'cannot_block_self');
});

test('comment writes are rate limited per authenticated member',async()=>{
 const {handle}=await setup(),shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 for(let index=0;index<12;index+=1)assert.equal((await call(handle,'POST',path,{account:'bob',key:'rate-key-'+String(index).padStart(4,'0'),body:{body:'댓글 '+index}})).status,201);
 const limited=await call(handle,'POST',path,{account:'bob',key:'rate-key-9999',body:{body:'한 번 더'}});assert.equal(limited.status,429);assert.equal(limited.body.error.code,'rate_limited');
});

test('reaction kinds are allowlisted, per-kind idempotent, toggleable, and blocked after block',async()=>{
 const {handle,communityRepo}=await setup(),shareId='s'.repeat(24);
 const path=`/api/community/shares/${shareId}/reaction`;
 const heart=await call(handle,'PUT',path,{account:'bob',body:{kind:'heart'}});assert.equal(heart.status,200);assert.equal(heart.body.stats.hearts,1);assert.equal(heart.body.stats.reactions.heart,1);assert.deepEqual(heart.body.stats.mine,['heart']);
 const like=await call(handle,'PUT',path,{account:'bob',body:{kind:'like'}});assert.equal(like.status,200);assert.equal(like.body.stats.hearts,1);assert.equal(like.body.stats.reactions.like,1);assert.deepEqual(like.body.stats.mine,['heart','like']);
 const dup=await call(handle,'PUT',path,{account:'bob',body:{kind:'like'}});assert.equal(dup.status,200);assert.equal(dup.body.stats.reactions.like,1);
 const love=await call(handle,'PUT',path,{account:'bob',body:{kind:'love'}});assert.equal(love.status,200);assert.equal(love.body.stats.reactions.love,1);assert.deepEqual(love.body.stats.mine,['heart','like','love']);
 const bad=await call(handle,'PUT',path,{account:'bob',body:{kind:'party'}});assert.equal(bad.status,400);assert.equal(bad.body.error.code,'reaction_kind_invalid');
 const off=await call(handle,'DELETE',path,{account:'bob',query:'kind=like'});assert.equal(off.status,200);assert.equal(off.body.stats.reactions.like,0);assert.deepEqual(off.body.stats.mine,['heart','love']);
 const offLove=await call(handle,'DELETE',path,{account:'bob',query:'kind=love'});assert.equal(offLove.status,200);assert.equal(offLove.body.stats.reactions.love,0);assert.deepEqual(offLove.body.stats.mine,['heart']);
 const legacyOff=await call(handle,'DELETE',path,{account:'bob'});assert.equal(legacyOff.status,200);assert.equal(legacyOff.body.stats.reactions.heart,0);assert.equal(legacyOff.body.stats.hearts,0);assert.deepEqual(legacyOff.body.stats.mine,[]);
 const sad=await call(handle,'PUT',path,{account:'bob',body:{kind:'sad'}});assert.equal(sad.status,200);assert.deepEqual(sad.body.stats.mine,['sad']);
 await call(handle,'POST',`/api/community/shares/${shareId}/block`,{account:'bob'});
 const blocked=await call(handle,'PUT',path,{account:'bob',body:{kind:'wow'}});assert.equal(blocked.status,403);assert.equal(blocked.body.error.code,'reaction_blocked');
 assert.ok(communityRepo.inspect().reactions.some(v=>v.includes('sad')));
});

test('report, block and moderation are separate audited data and blocked owners disappear for that member',async()=>{
 const {handle,communityRepo}=await setup(),shareId='s'.repeat(24);
 const before=await call(handle,'GET','/api/community/shares');
 const report=await call(handle,'POST',`/api/community/shares/${shareId}/report`,{account:'bob',key:'report-key-0001',body:{reason:'확인이 필요해요'}});
 assert.equal(report.status,201);
 assert.equal((await call(handle,'GET','/api/community/admin/reports',{account:'bob'})).status,403);
 const reports=await call(handle,'GET','/api/community/admin/reports',{account:'admin'});assert.equal(reports.body.reports.length,1);
 const done=await call(handle,'PATCH',`/api/community/admin/reports/${report.body.report.id}`,{account:'admin',body:{status:'resolved',visibility:'hidden'}});
 assert.equal(done.body.report.status,'resolved');assert.equal(done.body.report.hidden,true);assert.equal(communityRepo.inspect().audits.length,2);
 assert.deepEqual((await call(handle,'GET','/api/community/shares')).body.items,[]);
 const restored=await call(handle,'PATCH',`/api/community/admin/reports/${report.body.report.id}`,{account:'admin',body:{status:'dismissed',visibility:'visible'}});
 assert.equal(restored.body.report.hidden,false);assert.equal(communityRepo.inspect().audits.length,4);
 assert.deepEqual((await call(handle,'GET','/api/community/shares')).body.items,before.body.items,'숨김을 풀면 둘러보기 목록이 원래대로 돌아온다');
 await call(handle,'POST',`/api/community/shares/${shareId}/block`,{account:'bob'});
 const hidden=await call(handle,'GET','/api/community/shares',{account:'bob'});assert.deepEqual(hidden.body.items,[]);
 const anonymous=await call(handle,'GET','/api/community/shares');assert.equal(anonymous.body.items.length,1);
});

test('comment edit is own-only, sets edited flag, keeps existing comments, and blocked/hidden are rejected',async()=>{
 const {handle,communityRepo}=await setup(),shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 const made=await call(handle,'POST',path,{account:'bob',key:'edit-key-0001',body:{body:'처음 글'}});assert.equal(made.status,201);
 const other=await call(handle,'PATCH',`/api/community/comments/${made.body.comment.id}`,{account:'eve',body:{body:'남의 글'}});assert.equal(other.status,403);assert.equal(other.body.error.code,'comment_forbidden');
 const empty=await call(handle,'PATCH',`/api/community/comments/${made.body.comment.id}`,{account:'bob',body:{body:'  '}});assert.equal(empty.status,400);assert.equal(empty.body.error.code,'comment_empty');
 const edited=await call(handle,'PATCH',`/api/community/comments/${made.body.comment.id}`,{account:'bob',body:{body:'고친 글'}});assert.equal(edited.status,200);assert.equal(edited.body.comment.body,'고친 글');assert.equal(edited.body.comment.edited,true);assert.equal(edited.body.comment.canEdit,true);
 const listed=await call(handle,'GET',path,{account:'bob'});assert.equal(listed.body.comments[0].body,'고친 글');assert.equal(communityRepo.inspect().comments.length,1);
 await call(handle,'POST',`/api/community/shares/${shareId}/block`,{account:'bob'});
 const blocked=await call(handle,'POST',path,{account:'bob',key:'edit-key-0002',body:{body:'차단 후'}});assert.equal(blocked.status,403);assert.equal(blocked.body.error.code,'comment_blocked');
 const blockedEdit=await call(handle,'PATCH',`/api/community/comments/${made.body.comment.id}`,{account:'bob',body:{body:'차단 후 수정'}});assert.equal(blockedEdit.status,403);
});

test('#627: 둘러보기 검색은 트리 순간의 제목(영상 제목 포함)도 본다',async()=>{
 // 트리 이름은 자동 이름('모아둔 순간')이고, 그룹 이름은 순간의 영상 제목에만 있다.
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const video='https://www.youtube.com/shorts/Rescene0001',savedThumbnail='https://img.youtube.com/vi/Rescene0001/hqdefault.jpg',thumbnail='https://i.ytimg.com/vi/Rescene0001/mqdefault.jpg';
 let tree=createTree({subject:'윤슬',title:'첫 무대',note:'다시 보고 싶은 빛',emotion:'설렘',date:'2026-11-01',url:PHOTO},CLOCK);
 tree=editTree(tree,{title:'모아둔 순간',subject:tree.subject,coverMomentId:tree.moments[0].id});
 tree=addMoment(tree,{type:'video',url:video,mediaMetadata:{title:'RESCENE(리센느) 무대 직캠',channel:'기록 채널',source:'youtube.com',thumbnail:savedThumbnail}},tree.moments[0].id,CLOCK);
 const videoMoment=tree.moments.find(moment=>moment.url===video);
 tree=editTree(tree,{title:tree.title,subject:tree.subject,coverMomentId:videoMoment.id});
 tree={...tree,moments:tree.moments.map((moment,index)=>index===0?{...moment,keywords:[...(moment.keywords||[]),'가수:IVE','노래:Love Attack','무대:인기가요']}:moment)};
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed-rescene'});
 const shareRepo=createMemoryShareRepo();
 const share=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:'r'.repeat(24),discoverable:true,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3}).catch(()=>null)
  ||await shareRepo.create({productId:PRODUCT,shareId:'r'.repeat(24),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 const discoverable=share.discoverable===true?share:await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
 const communityRepo=createMemoryCommunityRepo();communityRepo.seedShares([discoverable]);
 let id=0;
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:{roleFor:async()=>null},makeId:()=>String(++id).padStart(24,'d'),now:()=>Date.UTC(2026,10,1)});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createCommunityHandler({authenticate,service,productId:PRODUCT});
 for(const query of ['rescene','RESCENE','리센느']){
  const list=await call(handle,'GET','/api/community/shares',{query:'q='+encodeURIComponent(query)});
  assert.equal(list.status,200,query);
  assert.equal(list.body.items.length,1,`'${query}' 검색으로 순간 제목의 그룹 이름을 찾는다`);
  assert.equal(list.body.items[0].title,'모아둔 순간');
  // 검색용으로 모은 순간 제목은 응답에 내보내지 않는다(공개 카드 모양 그대로 — 실제 응답은 JSON 직렬화를 거친다).
  assert.equal(Object.prototype.propertyIsEnumerable.call(list.body.items[0],'searchText'),false);
  assert.ok(Array.isArray(list.body.groups),'그룹 칩 목록을 함께 준다');
  assert.ok(Array.isArray(list.body.groupsAll),'찾기 창 전체 목록을 함께 준다');
  // #784: discover 응답은 groups/groupsAll가 그룹 이름('IVE')을 정규 표시로만 같이 내려 준다.
  // 카드(items)에는 계속 내보내지 않는다 — 누출 검증은 카드에만 걸어 가명(tagKey) 누출을 그대로 본다.
  assert.equal(JSON.stringify(list.body.items).includes('IVE'),false);
  assert.equal(JSON.stringify(list.body).includes('artistTags'),false);
  assert.equal(JSON.stringify(list.body).includes('searchText'),false);
 }
 const artistSearch=await call(handle,'GET','/api/community/shares',{query:'q=IVE'});
 assert.equal(artistSearch.body.items.length,1,'가수 태그도 검색한다');
 const artistGroup=await call(handle,'GET','/api/community/shares',{query:'artist=IVE'});
 assert.equal(artistGroup.body.items.length,1,'가수 그룹은 붙인 태그와 정확히 맞춘다');
 assert.equal((await call(handle,'GET','/api/community/shares',{query:'artist=ITZY'})).body.items.length,0);
 assert.equal(artistGroup.body.items[0].cover.type,'youtube');
 assert.equal(artistGroup.body.items[0].cover.vertical,true);
 assert.equal(artistGroup.body.items[0].cover.thumbnailUrl,thumbnail);
 assert.equal(Object.hasOwn(artistGroup.body.items[0],'publicDisplayName'),false,'계정 표시 이름은 공개 목록 응답에 새로 노출하지 않는다');
 // 뜻 없는 검색어는 그대로 걸러진다(검색이 무조건 통과로 바뀌지 않았다).
 assert.deepEqual((await call(handle,'GET','/api/community/shares',{query:'q=없는검색'})).body.items,[]);
 // 순간 제목을 더 보느라 조회 수가 늘지 않는다(요약 한 번).
 communityRepo.queryCount=0;
 await call(handle,'GET','/api/community/shares',{query:'q=rescene'});
 assert.equal(communityRepo.queryCount,1);
});

test('#887: 표지 미지정 트리의 둘러보기 카드는 첫 YouTube 순간 썸네일(mqdefault)로 채운다',async()=>{
 // 기본 표지(coverMomentId 없음) 트리도 카드 표지가 비면 글자 칸만 남는다(#887 — 운영 7카드 전부 해당).
 // 사슬: 명시 표지 → 사진 표지 → 첫 YouTube 순간 썸네일(mqdefault) → 글자 칸.
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const video='https://www.youtube.com/shorts/rescene0001';
 let tree=sampleTree(PHOTO); // 첫 순간: 사진(표지 미지정 — 기본 표지)
 tree=addMoment(tree,{type:'video',url:video,mediaMetadata:{title:'RESCENE(리센느) 무대 직캠',channel:'기록 채널',source:'youtube.com'}},tree.moments[0].id,CLOCK);
 tree=addMoment(tree,{type:'note',note:'둘러보기 후보 조건(순간 3개)를 맞추는 메모'},tree.moments[0].id,CLOCK);
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed-cover-887'});
 const shareRepo=createMemoryShareRepo();
 const share=await shareRepo.create({productId:PRODUCT,shareId:'c'.repeat(24),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 const discoverable=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
 const communityRepo=createMemoryCommunityRepo();communityRepo.seedShares([discoverable]);
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:{roleFor:async()=>null},now:()=>Date.UTC(2026,10,1)});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createCommunityHandler({authenticate,service,productId:PRODUCT});
 const list=await call(handle,'GET','/api/community/shares',{});
 assert.equal(list.status,200);
 assert.equal(list.body.items.length,1);
 const cover=list.body.items[0].cover;
 assert.equal(cover.thumbnailUrl,'https://i.ytimg.com/vi/rescene0001/mqdefault.jpg','첫 YouTube 순간의 mqdefault로 채운다');
 assert.equal(cover.type,'youtube','표지 종류도 YouTube로 맞춰 화면이 영상 표지로 그린다');
 assert.equal(cover.url,'','사진·개인 미디어 주소는 기본 표지 트리에 흘리지 않는다(#425 유지)');
 // YouTube 순간이 아예 없는 기본 표지 트리는 글자 칸(빈 표지) — 사진 주소도 흘리지 않는다.
 let tree2=sampleTree(PHOTO);
 tree2=addMoment(tree2,{type:'note',note:'메모'},tree2.moments[0].id,CLOCK);
 tree2=addMoment(tree2,{type:'note',note:'메모2'},tree2.moments[0].id,CLOCK);
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree2]},expectedRevision:1,clientKey:'seed-cover-887-2'});
 const share2=await shareRepo.create({productId:PRODUCT,shareId:'d'.repeat(24),subjectId:'alice',treeId:tree2.id,entryMomentId:tree2.moments[0].id,view:'book',momentCount:3});
 const discoverable2=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share2.shareId,discoverable:true});
 communityRepo.seedShares([discoverable,discoverable2]);
 const list2=await call(handle,'GET','/api/community/shares',{});
 const photoCard=list2.body.items.find(item=>item.shareId===share2.shareId);
 assert.equal(photoCard.cover.thumbnailUrl,'','YouTube 순간이 없으면 글자 칸으로 둔다');
 assert.equal(photoCard.cover.url,'','사진 주소는 표지 모드가 moment일 때만(#425 유지)');
});

test('#627: 비공개 트리는 순간 제목으로도 검색되지 않는다',async()=>{
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 let tree=createTree({subject:'윤슬',title:'첫 무대',note:'다시 보고 싶은 빛',emotion:'설렘',date:'2026-11-01',url:PHOTO},CLOCK);
 tree=editTree(tree,{title:'모아둔 순간',subject:tree.subject,coverMomentId:tree.moments[0].id});
 tree=addMoment(tree,{url:'https://www.youtube.com/watch?v=rescene00002',mediaMetadata:{title:'RESCENE(리센느) 연습실',channel:'기록 채널',source:'youtu.be'}},tree.moments[0].id,CLOCK);
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed-private'});
 const shareRepo=createMemoryShareRepo();
 const share=await shareRepo.create({productId:PRODUCT,shareId:'p'.repeat(24),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 const discoverable=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
 // 공개 판정: 비공개로 바꾼 트리는 둘러보기 후보에서 빠진다(공개 범위 규칙은 그대로 — 저장소가 트리 공개 상태를 본다).
 const communityRepo=createMemoryCommunityRepo({isPrivateTree:async()=>true});communityRepo.seedShares([discoverable]);
 const visibilityRepo={get:async()=>({visibility:'private'})};
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,visibilityRepo,productId:PRODUCT,admin:{roleFor:async()=>null},makeId:()=>'x'.repeat(24),now:()=>Date.UTC(2026,10,1)});
 const authenticate=async request=>principal(request.headers?.account||'bob');
 const handle=createCommunityHandler({authenticate,service,productId:PRODUCT});
 const hidden=await call(handle,'GET','/api/community/shares',{query:'q=rescene'});
 assert.deepEqual(hidden.body.items,[],'비공개 트리는 순간 제목 검색으로도 나오지 않는다');
});

test('discover uses batched summaries, excludes blocked/hidden/deleted, and leaks no private ids',async()=>{
 const {handle,communityRepo}=await setup(),shareId='s'.repeat(24);
 await call(handle,'POST',`/api/community/shares/${shareId}/comments`,{account:'bob',key:'browse-key-0001',body:{body:'첫 댓글'}});
 await call(handle,'POST',`/api/community/shares/${shareId}/comments`,{account:'bob',key:'browse-key-0002',body:{body:'ሁ번째'}});
 await call(handle,'PUT',`/api/community/shares/${shareId}/reaction`,{account:'bob',body:{kind:'like'}});
 communityRepo.queryCount=0;
 const list=await call(handle,'GET','/api/community/shares');
 assert.equal(list.status,200);
 assert.equal(communityRepo.queryCount,1);
 const card=list.body.items[0];
 assert.equal(card.stats.comments,2);
 assert.equal(card.stats.hearts,0);
 assert.equal(card.stats.reactions.like,1);
 assert.equal(card.stats.favorites,0);
 assert.equal(JSON.stringify(list.body).includes('bob'),false);
 assert.equal(JSON.stringify(list.body).includes('alice'),false);
 assert.equal(JSON.stringify(list.body).includes('subjectId'),false);
 assert.equal(card.lastActivityAt!=null,true);
 await call(handle,'POST',`/api/community/shares/${shareId}/block`,{account:'eve'});
 const hidden=await call(handle,'GET','/api/community/shares',{account:'eve'});
 assert.deepEqual(hidden.body.items,[]);
});

// ── #627 3단계 '다른 팬 보기': GET /api/public/tag-moments (화면 없음 — 서버 규칙만) ──────────
const TAG_URL='https://example.com/video/zena.mp4';
async function tagSetup({accounts,aiSubjects=[],testerSubjects=[],privateTreeId=null,isPrivateTree=null,hiddenShareIds=[],blocks=[],discoverOff=[],admin=null,validateDocument=null,handleRepo=null,withFollows=false,unlimited=null}={}){
 // accounts: [{subject, trees:[{title, moments:[{title, date, url, keywords, mediaMetadata?}]}]}]
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const shareRepo=createMemoryShareRepo();
 const rows=[];let n=0;
 for(const account of accounts){
  const trees=[];
  for(const t of account.trees){
   let tree=createTree({subject:'좋아하는 대상',title:t.moments[0].title,note:'기록',emotion:'설렘',date:t.moments[0].date,url:t.moments[0].url},CLOCK);
   tree=editTree(tree,{title:t.title,subject:tree.subject,coverMomentId:''});
   tree.moments[0].keywords=t.moments[0].keywords||[];
   if(t.moments[0].mediaMetadata)tree.moments[0].mediaMetadata=t.moments[0].mediaMetadata;
   for(const m of t.moments.slice(1)){
    tree=addMoment(tree,{title:m.title,note:'기록',emotion:'설렘',date:m.date,url:m.url},tree.moments[0].id,CLOCK);
    const moment=tree.moments.at(-1);
    moment.keywords=m.keywords||[];
    if(m.mediaMetadata)moment.mediaMetadata=m.mediaMetadata;
   }
   // 2026-11-16 대표 결정: 다른 팬 보기도 '소개 켬 + 순간 3개 이상'만 훑는다 — 시험 트리를 3개 이상으로
   // 맞춘다(껍질 순간은 꼬리표 없음 — 걸림 목록에 섞이지 않는다).
   while(tree.moments.length<3){
    tree=addMoment(tree,{title:'담은 순간',note:'기록',emotion:'설렘',date:'2026-11-01',url:''},tree.moments[0].id,CLOCK);
   }
   trees.push(tree);
  }
  await workspace.write(principal(account.subject),{state:{version:1,trees,...(account.prefs?{prefs:account.prefs}:{})},expectedRevision:0,clientKey:'seed'});
  for(const tree of trees){
   const shareId='share'+String(++n).padStart(20,'0');
   rows.push(await shareRepo.create({productId:PRODUCT,shareId,subjectId:account.subject,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:tree.moments.length}));
  }
 }
 // 소개 표: 기본 켬(기존 시험 유지) — discoverOff 에 넣은 주인의 트리만 꺼 둔다(2026-11-16 대표 결정).
 const discoverRepo=createMemoryTreeDiscoverRepo();
 for(const row of rows)await discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:!discoverOff.includes(row.subjectId)});
 let followRepo=null;
 const communityRepo=createMemoryCommunityRepo({
  isPrivateTree:isPrivateTree||(privateTreeId?(p,s,t)=>t===privateTreeId:null),
  isDiscoverOn:(p,s,t)=>discoverRepo.isOn(p,s,t),
  isFollowed:withFollows?(p,viewer,owner)=>followRepo.isFollowing({productId:p,followerSubjectId:viewer,followeeSubjectId:owner}):null,
  onBlock:withFollows?(p,a,b)=>followRepo.dropPair({productId:p,first:a,second:b}):null
 });
 if(withFollows)followRepo=createMemoryFollowRepo({communityRepo,handleRepo,now:()=>CLOCK});
 communityRepo.seedShares(rows);
 let r=0;
 for(const shareId of hiddenShareIds){
  await communityRepo.createReport({productId:PRODUCT,reportId:'report-'+String(++r).padStart(20,'0'),shareId,subjectId:'moderator',reason:'시험',clientKey:'key-'+r});
  await communityRepo.moderateReport({productId:PRODUCT,reportId:'report-'+String(r).padStart(20,'0'),status:'resolved',visibility:'hidden',actorSubjectId:'admin'});
 }
 for(const [a,b] of blocks)await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:a,blockedSubjectId:b});
 const adminStub=admin||{roleFor:async value=>aiSubjects.includes(value.subjectId)?'ai_customer':(testerSubjects.includes(value.subjectId)?'tester':null)};
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:adminStub,makeId:()=>String(++n).padStart(24,'c'),validateDocument:validateDocument||undefined,handleRepo,followRepo,unlimited});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 return {communityRepo,shareRepo,discoverRepo,workspaceRepo,followRepo,handle:createCommunityHandler({authenticate,service,productId:PRODUCT}),shareRows:rows.map(r=>({subjectId:r.subjectId,treeId:r.treeId,shareId:r.shareId}))};
}

test('#1426 quiet follows: private handle API, eligibility, filters and block cleanup',async()=>{
 const subjects=['reader-internal','first-internal','second-internal','other-internal','private-internal','off-internal','hidden-internal','tester-internal'];
 const handles=Object.fromEntries(subjects.map((value,i)=>[value,'fan_'+String(i+100)]));
 const handleToSubject=Object.fromEntries(Object.entries(handles).map(([subject,handle])=>[handle,subject]));
 const handleRepo={
  subjectForHandle:async({handle})=>handleToSubject[handle]||null,
  handlesFor:async({subjectIds})=>new Map(subjectIds.map(id=>[id,{handle:handles[id]}]).filter(([,v])=>v.handle))
 };
 const accounts=subjects.map((subject,i)=>({subject,trees:[{title:'tree '+i,moments:[
  {title:'short '+i,date:'2026-11-05',url:'https://www.youtube.com/shorts/'+String.fromCharCode(97+i).repeat(11),keywords:['가수:함께']},
  {title:'still '+i,date:'2026-11-04',url:'',keywords:[]},
  {title:'more '+i,date:'2026-11-03',url:'',keywords:[]}
 ]}]}));
 const data=await tagSetup({
  accounts,handleRepo,withFollows:true,discoverOff:['off-internal'],testerSubjects:['tester-internal'],
  isPrivateTree:async(p,s)=>s==='private-internal'
 });
 const request=(method,path,account='reader-internal',query='')=>call(data.handle,method,path,{account,query});
 const followPath=subject=>'/api/community/follows/'+handles[subject];
 for(const [method,path] of [['GET','/api/community/me/follows'],['PUT',followPath('first-internal')],['GET',followPath('first-internal')],['DELETE',followPath('first-internal')]]){
  assert.equal((await request(method,path,null)).status,401,'only signed-in users can view and change follows');
 }
 const anonTrees=await request('GET','/api/community/shares',null,'scope=follow');
 assert.deepEqual(anonTrees.body.items,[]);
 const anonMoments=await request('GET','/api/public/moments',null,'scope=follow');
 assert.deepEqual(anonMoments.body.items,[]);
 assert.equal((await request('PUT',followPath('reader-internal'))).body.error.code,'cannot_follow_self');
 assert.equal((await request('PUT','/api/community/follows/not_found')).status,404);
 for(const subject of ['private-internal','off-internal','tester-internal']){
  assert.equal((await request('PUT',followPath(subject))).body.error.code,'follow_target_not_public');
 }
 const hiddenShare=data.shareRows.find(row=>row.subjectId==='hidden-internal').shareId;
 await data.communityRepo.createReport({productId:PRODUCT,reportId:'quiet-report',shareId:hiddenShare,subjectId:'mod',reason:'test',clientKey:'quiet-key'});
 await data.communityRepo.moderateReport({productId:PRODUCT,reportId:'quiet-report',status:'resolved',visibility:'hidden',actorSubjectId:'mod'});
 assert.equal((await request('PUT',followPath('hidden-internal'))).body.error.code,'follow_target_not_public');
 for(const subject of ['first-internal','second-internal']){
  const one=await request('PUT',followPath(subject));
  assert.equal(one.status,200);
  assert.deepEqual(Object.keys(one.body).sort(),['createdAt','following']);
  assert.equal(one.body.following,true);
 }
 assert.equal((await request('PUT',followPath('first-internal'))).body.following,true,'repeat follow is idempotent');
 const listed=await request('GET','/api/community/me/follows');
 assert.equal(listed.status,200);
 assert.deepEqual(listed.body.items.map(row=>row.handle),[handles['first-internal'],handles['second-internal']]);
 for(const row of listed.body.items)assert.deepEqual(Object.keys(row).sort(),['createdAt','handle']);
 assert.deepEqual((await request('GET',followPath('first-internal'))).body,{following:true});
 assert.deepEqual((await request('GET',followPath('other-internal'))).body,{following:false});
 const scopedTrees=await request('GET','/api/community/shares','reader-internal','scope=follow');
 assert.deepEqual(scopedTrees.body.items.map(item=>item.owner.handle).sort(),[handles['first-internal'],handles['second-internal']].sort());
 const scopedMoment=await request('GET','/api/public/moments','reader-internal','scope=follow&tag='+encodeURIComponent('가수:함께'));
 assert.deepEqual(scopedMoment.body.items.map(item=>item.owner.handle).sort(),[handles['first-internal'],handles['second-internal']].sort());
 const intersect=await request('GET','/api/public/moments','reader-internal','scope=follow&owner='+handles['first-internal']+'&tag='+encodeURIComponent('가수:함께'));
 assert.deepEqual(intersect.body.items.map(item=>item.owner.handle),[handles['first-internal']]);
 assert.deepEqual((await request('GET','/api/public/moments','reader-internal','scope=follow&tag='+encodeURIComponent('가수:다른'))).body.items,[]);
 for(const response of [listed,scopedTrees,scopedMoment,intersect]){
  const serialized=JSON.stringify(response.body);
  assert.equal(serialized.includes('subjectId'),false);
  for(const subject of subjects)assert.equal(serialized.includes(subject),false,'no internal subject in response');
 }
 // Blocking a followed tree must delete the relation in both directions.
 const firstShare=data.shareRows.find(row=>row.subjectId==='first-internal').shareId;
 assert.equal((await request('POST','/api/community/shares/'+firstShare+'/block')).status,200);
 assert.equal((await request('PUT',followPath('first-internal'))).body.error.code,'follow_blocked');
 assert.deepEqual((await request('GET',followPath('first-internal'))).body,{following:false});
 assert.deepEqual((await request('GET','/api/community/me/follows')).body.items.map(row=>row.handle),[handles['second-internal']]);
 assert.deepEqual((await request('GET','/api/community/shares','reader-internal','scope=follow')).body.items.map(item=>item.owner.handle),[handles['second-internal']]);
 assert.deepEqual((await request('DELETE',followPath('second-internal'))).body,{following:false});
 assert.deepEqual((await request('DELETE',followPath('second-internal'))).body,{following:false});
 assert.deepEqual((await request('GET','/api/community/me/follows')).body.items,[]);
 // The cap does not expose counts. A follow for an already followed account stays idempotent.
 for(let i=0;i<FOLLOW_LIMIT;i++)data.followRepo.seed({productId:PRODUCT,followerSubjectId:'reader-internal',followeeSubjectId:'limit-'+i});
 assert.equal((await request('PUT',followPath('other-internal'))).body.error.code,'follow_limit_reached');
 assert.equal((await request('GET',followPath('other-internal'))).body.following,false);
});

test('#1843 공개 아이디 목록은 주인별 공개 판정과 실제 개수만 내보낸다',async()=>{
 let privateId='';
 const make=(title,artist='GroupA')=>({title,moments:[{title:'기록',date:'2026-11-01',url:PHOTO,keywords:['가수:'+artist]}]});
 const handles={alice:'fan_123',bob:'other_456'};
 const handleRepo={
  subjectForHandle:async({handle})=>Object.keys(handles).find(key=>handles[key]===handle)||null,
  handlesFor:async({subjectIds})=>new Map(subjectIds.map(id=>[id,{handle:handles[id]}]))
 };
 const d=await tagSetup({
  accounts:[{subject:'alice',trees:[make('공개 하나'),make('공개 둘','GroupB'),make('나만 보기'),make('숨김'),make('회수')]},
   {subject:'bob',trees:[make('타인 트리')]}],
  isPrivateTree:(p,s,t)=>t===privateId,handleRepo
 });
 privateId=d.shareRows[2].treeId;
 await d.communityRepo.createReport({productId:PRODUCT,reportId:'hidden-owner-tree',shareId:d.shareRows[3].shareId,subjectId:'mod',reason:'test',clientKey:'hide-owner-tree'});
 await d.communityRepo.moderateReport({productId:PRODUCT,reportId:'hidden-owner-tree',status:'resolved',visibility:'hidden',actorSubjectId:'mod'});
 d.communityRepo.seedShares(d.communityRepo.shares.map(row=>row.shareId===d.shareRows[4].shareId?{...row,status:'revoked'}:row));
 const listed=await call(d.handle,'GET','/api/community/shares',{query:'owner=FAN_123&limit=99'});
 assert.equal(listed.status,200);assert.equal(listed.headers['cache-control'],'no-store, max-age=0');
 assert.deepEqual(listed.body.owner,{handle:'fan_123',treeCount:2,exploreUrl:'#explore?owner=fan_123'});
 assert.equal(listed.body.totalVisible,2);
 assert.deepEqual(listed.body.items.map(x=>x.title).sort(),['공개 둘','공개 하나']);
 for(const item of listed.body.items)assert.deepEqual(item.owner,{handle:'fan_123'});
 const serialized=JSON.stringify(listed.body);
 for(const forbidden of ['alice','bob','subjectId','email','accountId','@example'])assert.equal(serialized.includes(forbidden),false,forbidden+' not public');
 const artist=await call(d.handle,'GET','/api/community/shares',{query:'owner=fan_123&artist=GroupB&q=공개'});
 assert.deepEqual(artist.body.items.map(x=>x.title),['공개 둘']);
 assert.equal(artist.body.owner.treeCount,2,'검색·가수 결과와 주인의 공개 전체 개수 분리');
 const miss=await call(d.handle,'GET','/api/community/shares',{query:'owner=unused_777'});
 assert.deepEqual(miss.body,{items:[],nextCursor:null,totalVisible:0,groups:[],groupsAll:[],owner:{handle:'unused_777',treeCount:0,exploreUrl:'#explore?owner=unused_777'}});
 assert.equal((await call(d.handle,'GET','/api/community/shares',{query:'owner=bad%40id'})).body.items.length,0);
 const noOwner=await call(d.handle,'GET','/api/community/shares');
 assert.equal(noOwner.body.items.length,3,'owner 없는 기존 공개 목록 보존');
 await d.communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'viewer',blockedSubjectId:'alice'});
 assert.equal((await call(d.handle,'GET','/api/community/shares',{account:'viewer',query:'owner=fan_123'})).body.owner.treeCount,0,'차단한 방문자에게 공개 개수도 숨김');
 assert.equal((await call(d.handle,'GET','/api/community/shares',{query:'owner=fan_123'})).body.owner.treeCount,2,'로그아웃 공개 상태는 그대로');
});

test('#1843 owner 조건은 공개 목록 요청 상한과 페이지 나누기를 유지한다',async()=>{
 const handles={subjectForHandle:async()=> 'alice',handlesFor:async({subjectIds})=>new Map(subjectIds.map(id=>[id,{handle:'fan_123'}]))};
 const trees=Array.from({length:27},(_,i)=>({title:'공개 트리 '+i,moments:[{title:'순간 '+i,date:'2026-11-01',url:PHOTO}]}));
 const d=await tagSetup({accounts:[{subject:'alice',trees}],handleRepo:handles});
 const first=await call(d.handle,'GET','/api/community/shares',{query:'owner=fan_123&limit=999'});
 assert.equal(first.status,200);assert.equal(first.body.owner.treeCount,27);
 assert.equal(first.body.totalVisible,27);assert.equal(first.body.items.length,24,'기존 24개 한 회 최대치 보존');
 assert.ok(first.body.nextCursor);
 const next=await call(d.handle,'GET','/api/community/shares',{query:'owner=fan_123&limit=999&cursor='+first.body.nextCursor});
 assert.equal(next.body.items.length,3);
 assert.equal(next.body.nextCursor,null);
});

const tagCall=(handle,tag,account)=>call(handle,'GET','/api/public/tag-moments',{query:'tag='+encodeURIComponent(tag),account});

test('tag-moments: 같은 태그의 공개 순간만 나오고 내 것·비공개·숨김·차단·표기 차이를 한 벌로 판정한다',async()=>{
 const song=v=>'노래:'+v;
 const data=await tagSetup({
  accounts:[
   {subject:'s1',trees:[{title:'첫 트리',moments:[
    {title:'최신 무대',date:'2026-11-05',url:TAG_URL,keywords:[song('Super Shy')]},
    {title:'예전 무대',date:'2026-11-01',url:TAG_URL,keywords:[song('Super Shy')]},
   ]}]},
   {subject:'s2',trees:[{title:'다른 팬 트리',moments:[{title:'표기 다른 순간',date:'2026-10-20',url:TAG_URL,keywords:[song('super shy.')]}]}]},
   {subject:'s3',trees:[{title:'비공개 트리',moments:[{title:'숨은 기록',date:'2026-11-03',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s4',trees:[{title:'숨김 트리',moments:[{title:'신고 처리된 순간',date:'2026-11-02',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s5',trees:[{title:'내가 차단한 트리',moments:[{title:'차단된 순간',date:'2026-11-04',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s6',trees:[{title:'나를 차단한 트리',moments:[{title:'역차단된 순간',date:'2026-11-04',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s7',trees:[{title:'다른 태그 트리',moments:[{title:'다른 노래',date:'2026-11-06',url:TAG_URL,keywords:[song('Drama')]}]}]},
   {subject:'viewer',trees:[{title:'내 트리',moments:[{title:'내 순간',date:'2026-11-07',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
  ],
  privateTreeId:'tree-private-1',
  blocks:[['viewer','s5'],['s6','viewer']],
 });
 // 비공개 트리의 공유 행을 비공개 트리 id로 바꿔 두고(isPrivateTree가 걸러 봄), 숨김 트리의 행을 신고 처리로 숨긴다.
 data.communityRepo.seedShares(data.communityRepo.shares.map(row=>row.subjectId==='s3'?{...row,treeId:'tree-private-1'}:row));
 const hiddenRow=data.communityRepo.shares.find(row=>row.subjectId==='s4');
 await data.communityRepo.createReport({productId:PRODUCT,reportId:'report-hidden-1',shareId:hiddenRow.shareId,subjectId:'moderator',reason:'시험',clientKey:'key-hidden-1'});
 await data.communityRepo.moderateReport({productId:PRODUCT,reportId:'report-hidden-1',status:'resolved',visibility:'hidden',actorSubjectId:'admin'});

 const mine=await tagCall(data.handle,'노래:Super Shy','viewer');
 assert.equal(mine.status,200);
 const titles=mine.body.items.map(item=>item.title);
 assert.deepEqual(titles,['최신 무대','예전 무대','표기 다른 순간'],'무대 날짜 최신 먼저, 표기 차이(super shy.)도 같은 태그다');
 assert.equal(JSON.stringify(mine.body).includes('내 순간'),false,'요청한 사람 자신의 순간은 뺀다');
 assert.equal(JSON.stringify(mine.body).includes('숨은 기록'),false,'비공개 트리는 뺀다');
 assert.equal(JSON.stringify(mine.body).includes('신고 처리된 순간'),false,'숨김(신고 처리) 트리는 뺀다');
 assert.equal(JSON.stringify(mine.body).includes('차단된 순간'),false,'내가 차단한 트리는 뺀다');
 assert.equal(JSON.stringify(mine.body).includes('역차단된 순간'),false,'나를 차단한 트리도 뺀다(양방향)');
 assert.equal(JSON.stringify(mine.body).includes('다른 노래'),false,'다른 태그 값은 뺀다');
 // 로그아웃으로 부르면 내 것 제외·차단이 사라진다(공개 경로, 요청자가 없어 차단 관계도 없다).
 const anonymous=await tagCall(data.handle,'노래:Super Shy');
 assert.equal(anonymous.status,200);
 assert.ok(anonymous.body.items.some(item=>item.title==='내 순간'),'로그아웃이면 내 트리 개념이 없다');
 assert.ok(anonymous.body.items.some(item=>item.title==='차단된 순간'),'로그아웃에는 차단 관계가 없다 — 공개 판정만으로 걸러진다');
 assert.equal(anonymous.body.items.some(item=>item.title==='숨은 기록'),false,'비공개·숨김은 요청자와 무관하게 뺀다');
 assert.equal(anonymous.body.items.some(item=>item.title==='신고 처리된 순간'),false);
});

test('tag-moments: 소개가 꺼진 트리의 순간은 나오지 않는다(2026-11-16 대표 결정 — 기본 꺼짐)',async()=>{
 const song=v=>'노래:'+v;
 const data=await tagSetup({
  accounts:[
   {subject:'s1',trees:[{title:'켠 트리',moments:[{title:'켠 트리 순간',date:'2026-11-05',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s2',trees:[{title:'끈 트리',moments:[{title:'끈 트리 순간',date:'2026-11-04',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
  ],
  discoverOff:['s2']
 });
 const res=await tagCall(data.handle,'노래:Super Shy');
 assert.equal(res.status,200);
 assert.deepEqual(res.body.items.map(item=>item.title),['켠 트리 순간'],'소개가 켜진 트리의 순간만 나온다');
 // 켜면 바로 나온다(무료 — 본인 트리).
 await data.discoverRepo.set({productId:PRODUCT,subjectId:'s2',treeId:data.shareRows.find(r=>r.subjectId==='s2').treeId,discover:true});
 const after=await tagCall(data.handle,'노래:Super Shy');
 assert.deepEqual(after.body.items.map(item=>item.title),['켠 트리 순간','끈 트리 순간'],'켜면 다른 팬 보기에 나온다');
});

test('tag-moments: 비유튜브 링크의 외부 썸네일은 공개하지 않는다',async()=>{
 const external='https://images.example.com/articles/og.jpg';
 const data=await tagSetup({accounts:[{subject:'link-owner',trees:[{title:'기사 트리',moments:[{title:'기사 순간',date:'2026-11-05',url:'https://example.com/article',keywords:['무대:링크'],mediaMetadata:{thumbnail:external}}]}]}]});
 const response=await tagCall(data.handle,'무대:링크');
 assert.equal(response.status,200);
 assert.equal(response.body.items[0].thumbnail,'');
});

test('tag-moments: 응답은 제목·영상 주소·썸네일·무대 날짜·트리 이름·공유 링크·aiTester뿐 — 개인정보 필드가 없다',async()=>{
 const data=await tagSetup({
  accounts:[{subject:'kate@example.test',trees:[{title:'공개 트리',moments:[
   {title:'비공개 미디어 순간',date:'2026-11-05',url:PHOTO,keywords:['무대:쇼챔피언']},
   {title:'영상 순간',date:'2026-11-04',url:TAG_URL,keywords:['무대:쇼챔피언'],mediaMetadata:{thumbnail:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg'}},
  ]}]}],
 });
 const res=await tagCall(data.handle,'무대:쇼챔피언');
 assert.equal(res.status,200);
 const [redacted,video]=res.body.items;
 assert.equal(redacted.url,'','올린 사진(/api/media/) 주소는 공개 읽기와 같이 거른다');
 assert.equal(video.url,TAG_URL);
 assert.equal(video.thumbnail,'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
 assert.equal(video.link,'/t/'+video.shareId,'공유 링크는 /t/<공유 주소>');
 assert.equal(video.treeTitle,'공개 트리');
 assert.equal(video.date,'2026-11-04','무대 날짜');
 const body=JSON.stringify(res.body);
 assert.equal(body.includes('@'),false,'이메일은 내리지 않는다');
 assert.equal(body.includes('kimbs5993'),false);
 assert.equal(body.includes('subject'),false,'subject id는 내리지 않는다');
 for(const item of res.body.items)assert.deepEqual(Object.keys(item).sort(),['aiTester','date','link','shareId','thumbnail','title','treeTitle','url'],'응답 필드는 약속한 것만');
});

test('tag-moments: AI 테스터 표시는 공개 읽기와 같은 판정(roleFor=ai_customer)으로 한 비트만 내린다',async()=>{
 const data=await tagSetup({
  accounts:[
   {subject:'tester',trees:[{title:'AI 테스터 트리',moments:[{title:'테스터 순간',date:'2026-11-05',url:TAG_URL,keywords:['가수:RESCENE']}]}]},
   {subject:'human',trees:[{title:'일반 트리',moments:[{title:'일반 순간',date:'2026-11-04',url:TAG_URL,keywords:['가수:RESCENE']}]}]},
  ],
  aiSubjects:['tester'],
 });
 const res=await tagCall(data.handle,'가수:RESCENE');
 const byTree=Object.fromEntries(res.body.items.map(item=>[item.treeTitle,item.aiTester]));
 assert.equal(byTree['AI 테스터 트리'],true,'AI 고객 계정 글에는 aiTester:true');
 assert.equal(byTree['일반 트리'],false,'일반 계정은 false');
 assert.equal(JSON.stringify(res.body).includes('tester'),false,'표시 외에 계정 흔적은 없다');
});

test('tag-moments: 개수 제한 30 — 그 이상 담아도 30개만 무대 날짜 최신 순으로',async()=>{
 const moments=[];
 for(let i=0;i<35;i+=1){
  moments.push({title:'순간 '+i,date:`2026-${String(1+Math.floor(i/28)).padStart(2,'0')}-${String(1+(i%28)).padStart(2,'0')}`,url:TAG_URL,keywords:['노래:15-LOVE']});
 }
 const data=await tagSetup({accounts:[{subject:'s1',trees:[{title:'많은 트리',moments}]}]});
 const res=await tagCall(data.handle,'노래:15-LOVE');
 assert.equal(res.body.items.length,30);
 const dates=res.body.items.map(item=>item.date);
 assert.deepEqual([...dates].sort().reverse(),dates,'무대 날짜 최신 먼저');
 assert.equal(JSON.stringify(res.body).includes('순간 34'),true,'가장 최신부터 채운다');
});

test('tag-moments: 종류 없는 태그·빈 값은 400',async()=>{
 const data=await tagSetup({accounts:[{subject:'s1',trees:[{title:'트리',moments:[{title:'순간',date:'2026-11-01',url:TAG_URL,keywords:['무대']}]}]}]});
 assert.equal((await tagCall(data.handle,'무대')).status,400,'종류 표시가 없는 옛 태그는 이 경로에서 받지 않는다');
 assert.equal((await tagCall(data.handle,'')).status,400);
 assert.equal((await tagCall(data.handle,'노래:')).status,400);
});

test('#678 후속: tester 계정 트리는 둘러보기·다른 팬 보기에 나오지 않고, 공유 링크 직접 열기는 그대로 된다',async()=>{
 const data=await tagSetup({
  accounts:[
   {subject:'t1',trees:[{title:'시험 계정 트리',moments:[{title:'시험 계정 트리 순간',date:'2026-11-06',url:TAG_URL,keywords:['가수:RESCENE']},{title:'시험 계정 트리 둘째 순간',date:'2026-11-06',url:TAG_URL,keywords:['가수:RESCENE']},{title:'시험 계정 트리 셋째 순간',date:'2026-11-06',url:TAG_URL,keywords:['가수:RESCENE']}]}]},
   {subject:'a1',trees:[{title:'AI 명예회원 트리',moments:[{title:'AI 명예회원 트리 순간',date:'2026-11-05',url:TAG_URL,keywords:['가수:RESCENE']},{title:'AI 명예회원 트리 둘째 순간',date:'2026-11-05',url:TAG_URL,keywords:['가수:RESCENE']},{title:'AI 명예회원 트리 셋째 순간',date:'2026-11-05',url:TAG_URL,keywords:['가수:RESCENE']}]}]},
   {subject:'h1',trees:[{title:'일반 트리',moments:[{title:'일반 트리 순간',date:'2026-11-04',url:TAG_URL,keywords:['가수:RESCENE']},{title:'일반 트리 둘째 순간',date:'2026-11-04',url:TAG_URL,keywords:['가수:RESCENE']},{title:'일반 트리 셋째 순간',date:'2026-11-04',url:TAG_URL,keywords:['가수:RESCENE']}]}]},
  ],
  aiSubjects:['a1'],
  testerSubjects:['t1'],
 });
 // 둘러보기: 시험 계정 트리는 빠지고 AI 명예회원·일반 트리는 그대로(배지 비트도 유지).
 const list=await call(data.handle,'GET','/api/community/shares');
 assert.equal(list.status,200);
 const titles=list.body.items.map(item=>item.title);
 assert.equal(titles.includes('시험 계정 트리'),false,'시험 계정 트리는 둘러보기에 없다');
 assert.deepEqual(titles.sort(),['AI 명예회원 트리','일반 트리']);
 assert.equal(list.body.items.find(item=>item.title==='AI 명예회원 트리').aiTester,true,'AI 명예회원 배지는 유지');
 // 다른 팬 보기: 시험 계정 순간이 빠지고 나머지는 꼬리표 판정대로.
 const res=await tagCall(data.handle,'가수:RESCENE');
 const treeTitles=res.body.items.map(item=>item.treeTitle);
 assert.equal(treeTitles.includes('시험 계정 트리'),false,'시험 계정 순간은 다른 팬 보기에 없다');
 assert.deepEqual([...new Set(treeTitles)],['AI 명예회원 트리','일반 트리']);
 assert.equal(res.body.items.find(item=>item.treeTitle==='AI 명예회원 트리').aiTester,true);
 // 공유 링크 직접 열기(/t/<id>가 읽는 공개 읽기 경로 — share-service.read)는 시험 계정 트리도 그대로 된다(레인 시험용).
 const testerShare=data.shareRows.find(r=>r.subjectId==='t1');
 const shareService=createShareService({shareRepo:data.shareRepo,workspaceRepo:data.workspaceRepo,productId:PRODUCT});
 const direct=await shareService.read(testerShare.shareId);
 assert.ok(direct.tree,'공유 링크 직접 열기는 막히지 않는다');
 assert.equal(direct.tree.title,'시험 계정 트리');
});

test('#936: 같은 역할 계정의 공개 카드는 배지가 일관되게 — 명예회원 100%, 일반 0%',async()=>{
 const three=(prefix,date)=>[
  {title:prefix+' 첫 순간',date,url:TAG_URL,keywords:['가수:RESCENE']},
  {title:prefix+' 둘 순간',date,url:TAG_URL,keywords:[]},
  {title:prefix+' 셋 순간',date,url:TAG_URL,keywords:[]}
 ];
 const data=await tagSetup({
  accounts:[
   {subject:'ai',trees:[
    {title:'명예회원 첫 트리',moments:three('명예 첫','2026-11-05')},
    {title:'명예회원 둘 트리',moments:three('명예 둘','2026-11-04')}
   ]},
   {subject:'normal',trees:[
    {title:'일반 첫 트리',moments:three('일반 첫','2026-11-03')},
    {title:'일반 둘 트리',moments:three('일반 둘','2026-11-02')}
   ]}
  ],
  aiSubjects:['ai']
 });
 const list=await call(data.handle,'GET','/api/community/shares');
 assert.equal(list.status,200);
 const aiCards=list.body.items.filter(item=>item.title.startsWith('명예회원'));
 const normalCards=list.body.items.filter(item=>item.title.startsWith('일반'));
 assert.equal(aiCards.length,2,'명예회원 공개 트리 2개');
 assert.equal(normalCards.length,2,'일반 공개 트리 2개');
 assert.ok(aiCards.every(item=>item.aiTester===true),'명예회원 카드 배지 100%');
 assert.ok(normalCards.every(item=>item.aiTester===undefined),'일반 카드 배지 0%');
 // 같은 판정이 '다른 팬 보기'에도 적용된다(목록·미리보기·공유 안내가 같은 비트).
 const tagged=await tagCall(data.handle,'가수:RESCENE');
 const aiMoments=tagged.body.items.filter(item=>item.treeTitle.startsWith('명예회원'));
 const normalMoments=tagged.body.items.filter(item=>item.treeTitle.startsWith('일반'));
 assert.ok(aiMoments.length>0&&aiMoments.every(item=>item.aiTester===true),'명예회원 순간 배지 100%');
 assert.ok(normalMoments.length>0&&normalMoments.every(item=>item.aiTester!==true),'일반 순간 배지 0%');
});

// #1025 1단계: 공개 세로 순간 무작위 조회 — 비공개·가로·판정 없는 옛 순간은 절대 나오지 않는다.
const SHORTS_URL=id=>'https://www.youtube.com/shorts/'+id;
const WATCH_URL=id=>'https://www.youtube.com/watch?v='+id;
function momentsSetup(){
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const shareRepo=createMemoryShareRepo(),rows=[];let n=0;
 const save=async(subject,title,moments,privateTree=false)=>{
  let tree=createTree({subject:'좋아하는 대상',title,note:'기록',emotion:'설렘',date:'2026-11-01',url:moments[0].url},CLOCK);
  tree=editTree(tree,{title,subject:tree.subject,coverMomentId:''});
  tree.moments[0].title=moments[0].title;tree.moments[0].keywords=moments[0].keywords||[];
  for(const [key,value] of [['startSeconds',moments[0].startSeconds],['endSeconds',moments[0].endSeconds]])if(value!==undefined)tree.moments[0][key]=value;
  for(const m of moments.slice(1)){
   tree=addMoment(tree,{title:m.title,note:m.note||'기록',emotion:'설렘',date:'2026-11-01',url:m.url},tree.moments[0].id,CLOCK);
   tree.moments.at(-1).keywords=m.keywords||[];
   for(const [key,value] of [['startSeconds',m.startSeconds],['endSeconds',m.endSeconds]])if(value!==undefined)tree.moments.at(-1)[key]=value;
  }
  // 공개 판정(둘러보기와 같은 규칙)은 순간 3개 이상만 훑는다 — 껍질 순간으로 채운다(세로 아님).
  while(tree.moments.length<3){
   tree=addMoment(tree,{title:'담은 순간',note:'기록',emotion:'설렘',date:'2026-11-01',url:''},tree.moments[0].id,CLOCK);
  }
  await workspace.write(principal(subject),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed-'+subject});
  const shareId='mshare'+String(++n).padStart(20,'0');
  rows.push(await shareRepo.create({productId:PRODUCT,shareId,subjectId:subject,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:tree.moments.length}));
  return {tree,shareId,privateTree};
 };
 const discoverRepo=createMemoryTreeDiscoverRepo();
 let privateId=null;
 const communityRepo=createMemoryCommunityRepo({
  isPrivateTree:(p,s,t)=>t===privateId,
  isDiscoverOn:(p,s,t)=>discoverRepo.isOn(p,s,t)
 });
 let r=0;const random=()=>[0.9,0.1,0.5,0.3][r++%4];
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,
  admin:{roleFor:async v=>v.subjectId==='honor'?'ai_customer':(v.subjectId==='tester'?'tester':null)},random});
 return {workspaceRepo,shareRepo,communityRepo,discoverRepo,service,rows,save,seed:()=>communityRepo.seedShares(rows),setPrivate:id=>{privateId=id;}};
}
const momentsCall=(service,query='')=>{const q=Object.fromEntries(new URLSearchParams(query));if(q.exclude)q.exclude=q.exclude.split(',').filter(Boolean);return service.moments(q);};

test('moments: 공개 세로 순간만 무작위로 나오고 비공개·가로·판정 없는 순간·시험계정은 제외된다',async()=>{
 const d=momentsSetup();
 await d.save('alice','공개 세로 트리',[
  {title:'쇼츠 가수',url:SHORTS_URL('aaaa1111111'),keywords:['가수:가수A']},
  {title:'쇼츠 노래',url:SHORTS_URL('bbbb2222222'),keywords:['노래:노래B']}
 ]);
 await d.save('honor','명예회원 트리',[{title:'명예 쇼츠',url:SHORTS_URL('cccc3333333'),keywords:['가수:가수A']}]);
 await d.save('plain','가로 섞인 트리',[
  {title:'가로 무대',url:WATCH_URL('dddd4444444')},
  {title:'판정 없는 watch 쇼츠',url:WATCH_URL('eeee5555555')}
 ]);
 const privateOne=await d.save('secret','비공개 트리',[{title:'비공개 쇼츠',url:SHORTS_URL('ffff6666666')}]);
 d.setPrivate(privateOne.tree.id);
 await d.save('tester','시험계정 트리',[{title:'시험 쇼츠',url:SHORTS_URL('gggg7777777')}]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 const res=await momentsCall(d.service,'limit=30');
 assert.equal(res.total,3,'세로 확정 공개 순간 3개(쇼츠 가수·노래·명예)');
 assert.deepEqual(res.items.map(i=>i.title).sort(),['명예 쇼츠','쇼츠 가수','쇼츠 노래']);
 assert.equal(res.items.some(i=>i.title.includes('비공개')||i.title.includes('시험')||i.title.includes('가로')),false);
 assert.ok(res.items.every(i=>i.aiTester===(i.title==='명예 쇼츠')),'AI 명예회원 표시는 그 순간에만');
 assert.ok(res.items.every(i=>i.videoId&&i.thumbnail.includes('oardefault.jpg')),'세로 포스터 주소');
 const shuffled=res.items.map(i=>i.title);
 assert.equal(new Set(shuffled).size,3,'무작위 순서에도 같은 영상 중복 0');
});

test('moments: 가로 영상 썸네일은 hqdefault, 세로만 oardefault (없는 주소 404 방지)',async()=>{
 const d=momentsSetup();
 await d.save('alice','가로세로 트리',[
  {title:'가로 무대',url:WATCH_URL('dddd4444444')},
  {title:'세로 쇼츠',url:SHORTS_URL('aaaa1111111')},
 ]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 const all=await momentsCall(d.service,'limit=30&orientation=all');
 const land=all.items.find(i=>i.title==='가로 무대');
 assert.ok(land,'가로 순간 포함: '+all.items.map(i=>i.title).join(','));
 assert.ok(land.thumbnail.includes('/hqdefault.jpg')&&!land.thumbnail.includes('oardefault.jpg'),'가로 썸네일은 hqdefault: '+land.thumbnail);
 const port=all.items.find(i=>i.title==='세로 쇼츠');
 assert.ok(port&&port.thumbnail.includes('/oardefault.jpg'),'세로 썸네일은 oardefault: '+(port&&port.thumbnail));
});

test('#2627 moments: 같은 영상의 다른 구간 순간은 트리 범위에서 각각 나오고 전체 피드에서는 하나만 나온다',async()=>{
 const d=momentsSetup();
 const saved=await d.save('alice','한 영상 세 구간',[
  {title:'구간 하나',url:SHORTS_URL('samevid2627'),startSeconds:5,endSeconds:15},
  {title:'구간 둘',url:SHORTS_URL('samevid2627'),startSeconds:25,endSeconds:35},
  {title:'구간 셋',url:SHORTS_URL('samevid2627'),startSeconds:45,endSeconds:55},
 ]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 const treeScope=await d.service.moments({shareId:saved.shareId,limit:30,orientation:'all'});
 assert.equal(treeScope.items.length,3,'트리 범위에서는 같은 영상이어도 순간 셋이 각각 나온다: '+treeScope.items.map(i=>i.title).join(','));
 assert.deepEqual(new Set(treeScope.items.map(i=>i.id)),new Set(saved.tree.moments.map(m=>m.id)),'순간 아이디가 셋 다');
 assert.deepEqual(treeScope.items.map(i=>i.startSeconds).sort((a,b)=>a-b),[5,25,45],'구간 시작 시간이 순간마다 다르다');
 const page2=await d.service.moments({shareId:saved.shareId,limit:30,orientation:'all',exclude:treeScope.items.map(i=>i.id)});
 assert.equal(page2.items.length,0,'이미 본 순간 아이디를 제외하면 다음 쪽은 비다');
 const all=await d.service.moments({limit:30,orientation:'all'});
 assert.equal(all.items.filter(i=>i.videoId==='samevid2627').length,1,'전체 피드는 같은 영상이 하나만 나온다');
});

test('moments: 이미 본 영상 id 제외·가수 태그 거르기·상한을 지킨다',async()=>{
 const d=momentsSetup();
 await d.save('alice','트리',[
  {title:'가수A 쇼츠',url:SHORTS_URL('aaaa1111111'),keywords:['가수:가수A']},
  {title:'가수B 쇼츠',url:SHORTS_URL('bbbb2222222'),keywords:['가수:가수B']},
  {title:'다른 가수A',url:SHORTS_URL('cccc3333333'),keywords:['가수:가수A']}
 ]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 const all=await momentsCall(d.service,'limit=2');
 assert.equal(all.items.length,2,'상한 2개');
 assert.equal(all.total,3);
 assert.equal(new Set(all.items.map(i=>i.videoId)).size,2);
 const excluded=await momentsCall(d.service,'limit=30&exclude=aaaa1111111,cccc3333333');
 assert.deepEqual(excluded.items.map(i=>i.title),['가수B 쇼츠'],'본 영상 id 두 개 제외');
 const tagged=await momentsCall(d.service,'limit=30&tag='+encodeURIComponent('가수:가수A'));
 assert.equal(tagged.total,2,'가수 태그로 거른다');
 assert.ok(tagged.items.every(i=>i.keywords.includes('가수:가수A')));
});

test('moments 2단계: 가수 태그 상위 6개와 구간 값을 함께 준다',async()=>{
 const d=momentsSetup();
 const artists=['가수A','가수B','가수C','가수D','가수E','가수F','가수G'];
 const rows=artists.map((name,i)=>[
  {title:name+' 쇼츠1',url:SHORTS_URL('a'.repeat(9)+i+'111'),keywords:['가수:'+name],startSeconds:3,endSeconds:12},
  {title:name+' 쇼츠2',url:SHORTS_URL('b'.repeat(9)+i+'222'),keywords:['가수:'+name]}
 ]);
 for(const [i,moments] of rows.entries())await d.save('singer'+i,'트리',moments);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 const res=await momentsCall(d.service,'limit=30');
 assert.equal(res.groups.length,6,'칩은 상위 6개만');
 assert.ok(res.groups.every(g=>artists.includes(g.value)&&g.count===2),'공개 세로 순간에서 가수별로 셌다: '+JSON.stringify(res.groups));
 const ranged=res.items.find(i=>i.title==='가수A 쇼츠1');
 assert.equal(ranged?.startSeconds,3);assert.equal(ranged?.endSeconds,12,'구간 값도 응답에 있다');
 assert.equal(res.items.find(i=>i.title==='가수A 쇼츠2')?.startSeconds,null,'구간 없는 순간은 null');
 const filtered=await momentsCall(d.service,'limit=30&tag='+encodeURIComponent('가수:가수A'));
 assert.equal(filtered.total,2,' tag 인자로 그 가수만');
 assert.ok(filtered.items.every(i=>i.keywords.includes('가수:가수A')));
});

test('#1845 공개 순간 owner는 공개 아이디와 기존 공개 조건을 함께 적용한다',async()=>{
 const ownerId='internal-account-101',otherId='internal-account-102';
 const handles={[ownerId]:'gardener-4821',[otherId]:'other_fan'};
 const lookups=[];
 const handleRepo={
  subjectForHandle:async({productId,handle})=>{
   assert.equal(productId,PRODUCT);lookups.push(handle);
   return Object.keys(handles).find(id=>handles[id]===handle)||null;
  },
  handlesFor:async({subjectIds})=>new Map(subjectIds.map(id=>[id,{handle:handles[id]}]))
 };
 const make=(title,videoId,artist='가수A')=>({title,moments:[{title,url:SHORTS_URL(videoId),date:'2026-11-01',keywords:['가수:'+artist]}]});
 let privateId;
 const d=await tagSetup({
  accounts:[
   {subject:ownerId,trees:[make('첫 공개','aaaa1111111'),make('둘째 공개','bbbb2222222','가수B'),make('숨김','cccc3333333'),make('비공개','dddd4444444')]},
   {subject:otherId,trees:[make('다른 주인','eeee5555555')]}
  ],
  isPrivateTree:(p,s,t)=>s===ownerId&&t===privateId,
  hiddenShareIds:['share'+String(3).padStart(20,'0')],
  blocks:[['viewer-out',ownerId],[ownerId,'viewer-in']],
  handleRepo
 });
 privateId=d.shareRows[3].treeId;
 const read=async(params={},account)=>{
  const result=await call(d.handle,'GET','/api/public/moments',{query:new URLSearchParams(params),account});
  assert.equal(result.status,200);
  return result.body;
 };
 const titles=result=>result.items.map(item=>item.title).sort();
 assert.deepEqual(titles(await read()),['다른 주인','둘째 공개','첫 공개']);
 assert.deepEqual(lookups,[],'owner를 생략하면 공개 아이디 역조회도 생략한다');
 const scoped=await read({owner:' GARDENER-4821 '});
 assert.deepEqual(titles(scoped),['둘째 공개','첫 공개']);
 for(const item of scoped.items)assert.deepEqual(item.owner,{handle:'gardener-4821'});
 assert.ok(!JSON.stringify(scoped).includes(ownerId));
 assert.deepEqual(titles(await read({owner:handles[ownerId],tag:'가수:가수A'})),['첫 공개']);
 assert.deepEqual(titles(await read({owner:handles[ownerId],exclude:'aaaa1111111'})),['둘째 공개']);
 const empty={items:[],total:0,groups:[]};
 assert.deepEqual(await read({owner:handles[ownerId],shareId:d.shareRows[4].shareId}),empty);
 for(const viewer of ['viewer-out','viewer-in',ownerId])assert.deepEqual(await read({owner:handles[ownerId]},viewer),empty);
 lookups.length=0;
 for(const owner of ['', 'bad/handle','admin','missing_fan'])assert.deepEqual(await read({owner}),empty);
 assert.deepEqual(lookups,['missing_fan']);
});

test('#1356 이 트리만: shareId는 그 공유 트리의 공개 순간만 — 다른 팬·숨김·소개 끈·비공개 트리는 빈 목록',async()=>{
 const d=momentsSetup();
 const alice=await d.save('alice','앨리스 트리',[
  {title:'앨리스 쇼츠1',url:SHORTS_URL('aaaa1111111'),keywords:['가수:가수A']},
  {title:'앨리스 쇼츠2',url:SHORTS_URL('bbbb2222222'),keywords:['가수:가수B']}
 ]);
 const bob=await d.save('bob','밥 트리',[{title:'밥 쇼츠',url:SHORTS_URL('cccc3333333'),keywords:['가수:가수A']}]);
 const hidden=await d.save('carol','숨김 트리',[{title:'숨김 쇼츠',url:SHORTS_URL('dddd4444444')}]);
 const off=await d.save('dave','소개 끈 트리',[{title:'끈 쇼츠',url:SHORTS_URL('eeee5555555')}]);
 const priv=await d.save('erin','비공개 트리',[{title:'비공개 쇼츠',url:SHORTS_URL('ffff6666666')}]);
 d.setPrivate(priv.tree.id);
 await d.communityRepo.createReport({productId:PRODUCT,reportId:'report-1356-hidden',shareId:hidden.shareId,subjectId:'moderator',reason:'시험',clientKey:'key-1356-hidden'});
 await d.communityRepo.moderateReport({productId:PRODUCT,reportId:'report-1356-hidden',status:'resolved',visibility:'hidden',actorSubjectId:'admin'});
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:row.subjectId!=='dave'});
 d.seed();
 const titles=async q=>(await momentsCall(d.service,q)).items.map(i=>i.title).sort();
 assert.deepEqual(await titles('limit=30&shareId='+alice.shareId),['앨리스 쇼츠1','앨리스 쇼츠2'],'앨리스 트리 공개 순간만');
 assert.deepEqual(await titles('limit=30&shareId='+bob.shareId),['밥 쇼츠'],'밥 트리만');
 assert.deepEqual(await titles('limit=30&shareId='+hidden.shareId),[],'숨김 공유는 빈 목록');
 assert.deepEqual(await titles('limit=30&shareId='+off.shareId),[],'소개 끈 트리는 빈 목록');
 assert.deepEqual(await titles('limit=30&shareId='+priv.shareId),[],'비공개 트리는 빈 목록');
 assert.deepEqual(await titles('limit=30'),['밥 쇼츠','앨리스 쇼츠1','앨리스 쇼츠2'],'인자 없으면 전체 공개 순간');
});

test('공개 피드는 같은 트리의 다른 공유 숨김도 같은 기준으로 제외한다',async()=>{
 const d=momentsSetup();
 const saved=await d.save('alice','공개 트리',[{title:'공개 쇼츠',url:SHORTS_URL('aaaa1111111'),keywords:['가수:가수A']}]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 const primary=d.rows[0];
 const alias=await d.shareRepo.create({...primary,shareId:'a'.repeat(24),origin:'owner'});
 d.rows.push(alias);d.seed();
 const read=async()=>({
  shares:(await d.communityRepo.listPublicTagShares({productId:PRODUCT,viewerSubjectId:null})).map(row=>row.shareId),
  moments:(await momentsCall(d.service,'limit=30&shareId='+saved.shareId)).items.map(item=>item.title),
  tagged:(await d.service.tagMoments({tag:'가수:가수A',viewerSubjectId:null})).items.map(item=>item.title),
  discover:(await d.service.discover({query:'공개 트리'})).items.map(item=>item.title),
  popular:(await d.service.discover({sort:'popular'})).items.map(item=>item.title)
 });
 assert.deepEqual(await read(),{shares:[saved.shareId],moments:['공개 쇼츠'],tagged:['공개 쇼츠'],discover:['공개 트리'],popular:['공개 트리']});
 await d.communityRepo.createReport({productId:PRODUCT,reportId:'report-feed-alias',shareId:alias.shareId,subjectId:'moderator',reason:'관리 검토',clientKey:'key-feed-alias'});
 await d.communityRepo.moderateReport({productId:PRODUCT,reportId:'report-feed-alias',status:'resolved',visibility:'hidden',actorSubjectId:'admin'});
 assert.equal(await d.communityRepo.isHiddenShare({...primary,productId:PRODUCT}),true);
 assert.deepEqual(await read(),{shares:[],moments:[],tagged:[],discover:[],popular:[]});
});

test('#1356 이 트리만: 없는 shareId·잘못된 형식은 빈 목록, tag·exclude와 함께 쓰인다',async()=>{
 const d=momentsSetup();
 const alice=await d.save('alice','앨리스 트리',[
  {title:'앨리스 쇼츠1',url:SHORTS_URL('aaaa1111111'),keywords:['가수:가수A']},
  {title:'앨리스 쇼츠2',url:SHORTS_URL('bbbb2222222'),keywords:['가수:가수B']}
 ]);
 await d.save('bob','밥 트리',[{title:'밥 쇼츠',url:SHORTS_URL('cccc3333333'),keywords:['가수:가수A']}]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 const total=async q=>(await momentsCall(d.service,q)).total;
 assert.equal(await total('limit=30'),3,'기존 결과 3개');
 assert.equal(await total('limit=30&shareId='+'x'.repeat(26)),0,'없는 공유는 빈 목록');
 assert.equal(await total('limit=30&shareId=short'),0,'짧은 형식은 빈 목록');
 assert.equal(await total('limit=30&shareId='),0,'빈 값은 빈 목록');
 assert.equal(await total('limit=30&shareId='+encodeURIComponent('bad id!!/../../x'+'y'.repeat(20))),0,'허용되지 않는 문자는 빈 목록');
 assert.equal(await total('limit=30&shareId='+'z'.repeat(65)),0,'너무 긴 형식은 빈 목록');
 assert.equal(await total('limit=30&shareId='+alice.shareId+'&tag='+encodeURIComponent('가수:가수A')),1,'tag와 함께: 앨리스 트리의 그 가수만');
 // #2627: 트리 범위의 exclude는 순간 아이디 기준이다(영상 기준은 전체 피드 전용).
 assert.equal(await total('limit=30&shareId='+alice.shareId+'&exclude='+alice.tree.moments[0].id),1,'exclude와 함께: 본 순간은 뺀다');
 assert.equal(await total('limit=30&shareId='+alice.shareId+'&tag='+encodeURIComponent('가수:가수B')+'&exclude='+alice.tree.moments[1].id),0,'tag·exclude 둘 다: 남는 것 없음');
});

test('담기: 공개 순간을 고른 트리에 복사해도 원본 공개 트리는 그대로다',async()=>{
 const {copyPublicMoment}=await import('../public/v41/moments-copy.mjs');
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 let mine=createTree({subject:'내 대상',title:'담을 트리',note:'',emotion:'설렘',date:'2026-11-01',url:''},CLOCK);
 const originalTitle=mine.title;
 const item={title:'담은 쇼츠',url:SHORTS_URL('aaaa1111111'),treeTitle:'원본 공개 트리',shareId:'s'.repeat(24),keywords:['가수:아이유','노래:노래1'],note:'원래 마음 글',emotion:'설렘',date:'2026-11-20',startSeconds:5,endSeconds:20};
 await workspace.write(principal('me'),{state:{version:1,trees:[mine]},expectedRevision:0,clientKey:'seed'});
 const copied=copyPublicMoment(mine,item,'https://example.test');
 await workspace.write(principal('me'),{state:{version:1,trees:[{...mine,moments:copied.moments}]},expectedRevision:1,clientKey:'copy'});
 const after=await workspace.read(principal('me'));
 const tree=after.state.trees.find(t=>t.id===mine.id);
 const moment=tree.moments.find(m=>m.id===copied.copiedId);
 assert.ok(moment,'고른 트리에 새 순간이 생겼다');
 assert.equal(tree.title,originalTitle,'원본 공개 트리(대상 트리의 기존 값)는 그대로');
 assert.equal(moment.url,item.url);assert.equal(moment.title,item.title);
 assert.deepEqual(moment.keywords,item.keywords,'태그 복사');
 assert.equal(moment.startSeconds,5);assert.equal(moment.endSeconds,20,'구간 복사');
 assert.ok(moment.note.startsWith('원래 출처: 원본 공개 트리'),'출처 표시: '+moment.note);
 assert.doesNotMatch(moment.note,/원래 마음 글/,'원래 마음 글은 비운다');
});

test('#1071: 역할 조회 실패는 모름으로 구분해 공개 목록에서 빼고 기록 한 줄을 남긴다',async()=>{
 const broken='sub_'+'a'.repeat(16),normal='sub_'+'b'.repeat(16);
 // 역할 저장소가 특정 주인에 대해 던진다 — 기본 roleFor 은 예전처럼 조용히 '역할 없음'으로 닫힌다.
 const admin=createAdminRoleService({productId:PRODUCT,store:{async roleFor({subjectId}){
  if(subjectId===broken)throw new Error('저장 장애');
  return null;
 }}});
 assert.equal(await admin.roleFor({productId:PRODUCT,subjectId:broken}),null);
 const data=await tagSetup({
  accounts:[
   {subject:broken,trees:[{title:'역할 모름 트리',moments:[{title:'역할 모름 순간',date:'2026-11-05',url:TAG_URL,keywords:['가수:RESCENE']}]}]},
   {subject:normal,trees:[{title:'일반 트리',moments:[{title:'일반 순간',date:'2026-11-04',url:TAG_URL,keywords:['가수:RESCENE']}]}]}
  ],
  admin
 });
 const warnings=[],originalWarn=console.warn;
 console.warn=(...args)=>warnings.push(args.join(' '));
 let list;
 try{list=await call(data.handle,'GET','/api/community/shares');}
 finally{console.warn=originalWarn;}
 assert.equal(list.status,200);
 assert.deepEqual(list.body.items.map(item=>item.title),['일반 트리'],'역할을 읽지 못한 주인의 카드는 공개 목록에 없다');
 assert.equal(warnings.length,1,'기록은 한 줄');
 assert.match(warnings[0],/역할을 읽지 못해/);
 const tagged=await tagCall(data.handle,'가수:RESCENE');
 assert.equal(tagged.body.items.some(item=>item.treeTitle==='역할 모름 트리'),false,'다른 팬 보기에서도 빠진다');
});

test('#1067: 한 번의 둘러보기에서 주인 문서는 한 번만 읽고 검증한다',async()=>{
 let loads=0,validates=0;
 const validateDocument=doc=>{validates+=1;return readStoredDocument(doc);};
 const data=await tagSetup({
  accounts:[{subject:'owner',trees:Array.from({length:10},(_,i)=>({title:'트리 '+i,moments:[{title:'순간 '+i,date:'2026-11-01',url:TAG_URL,keywords:[]}]}))}],
  validateDocument
 });
 const load=data.workspaceRepo.load.bind(data.workspaceRepo);
 data.workspaceRepo.load=async (...args)=>{loads+=1;return load(...args);};
 const first=await call(data.handle,'GET','/api/community/shares');
 assert.equal(first.status,200);
 assert.equal(first.body.items.length,10);
 assert.equal(loads,1,'문서 읽기는 한 번');
 assert.equal(validates,1,'문서 검증은 한 번');
 for(const row of data.shareRows)await data.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:false});
 const second=await call(data.handle,'GET','/api/community/shares');
 assert.equal(second.body.items.length,0,'공개를 끈 직후 다음 요청에서 바로 보이지 않는다');
});


// B-08(#1064): 트리 id는 계정끼리 겹칠 수 있다(복원 기록). 둘러보기는 (계정, 트리)로 묶고,
// 숨김도 (계정, 트리) 범위로만 판정한다 — 한쪽 숨김이 다른 계정에 번지지 않는다.
test('같은 tree_id의 두 계정은 둘 다 소개되고 한쪽 숨김이 다른 쪽에 번지지 않는다',async()=>{
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const treeId='same-tree-id'; // 복원 기록은 서로 같은 로컬 트리 id를 가질 수 있다.
 const t1=createTree({subject:'윤슬',title:'첫 무대',note:'기록',emotion:'설렘',date:'2026-11-01',url:PHOTO},CLOCK);
 const t2=createTree({subject:'바다',title:'다른 무대',note:'기록',emotion:'위로',date:'2026-11-02',url:PHOTO},CLOCK);
 t1.id=treeId;t2.id=treeId;
 await workspace.write(principal('owner1'),{state:{version:1,trees:[t1]},expectedRevision:0,clientKey:'seed-1'});
 await workspace.write(principal('owner2'),{state:{version:1,trees:[t2]},expectedRevision:0,clientKey:'seed-2'});
 const shareRepo=createMemoryShareRepo();
 const s1=await shareRepo.create({productId:PRODUCT,shareId:'s'.repeat(23)+'1',subjectId:'owner1',treeId,entryMomentId:t1.moments[0].id,view:'book',momentCount:3});
 const s2=await shareRepo.create({productId:PRODUCT,shareId:'s'.repeat(23)+'2',subjectId:'owner2',treeId,entryMomentId:t2.moments[0].id,view:'book',momentCount:3});
 await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'owner1',shareId:s1.shareId,discoverable:true});
 await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'owner2',shareId:s2.shareId,discoverable:true});
 const communityRepo=createMemoryCommunityRepo({now:()=>CLOCK});
 communityRepo.seedShares([s1,s2]);
 const adminStub={roleFor:async value=>value.subjectId==='admin'?'admin':null};
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:adminStub,makeId:()=>String(1).padStart(24,'c'),now:()=>Date.UTC(2026,10,1)});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createCommunityHandler({authenticate,service,productId:PRODUCT});
 const idsOf=result=>result.body.items.map(item=>item.shareId).sort();
 const list=await call(handle,'GET','/api/community/shares');
 assert.equal(list.status,200);
 assert.deepEqual(idsOf(list),[s1.shareId,s2.shareId].sort(),'같은 tree_id라도 두 계정이 모두 나온다');
 // owner1 쪽만 숨김 — owner2는 그대로 남는다(숨김이 tree_id로 번지지 않는다).
 const report=await call(handle,'POST',`/api/community/shares/${s1.shareId}/report`,{account:'eve',key:'b08-report-0001',body:{reason:'숨김 시험'}});
 assert.equal(report.status,201);
 const hidden=await call(handle,'PATCH',`/api/community/admin/reports/${report.body.report.id}`,{account:'admin',body:{status:'resolved',visibility:'hidden'}});
 assert.equal(hidden.status,200);assert.equal(hidden.body.report.hidden,true);
 const after=await call(handle,'GET','/api/community/shares');
 assert.deepEqual(idsOf(after),[s2.shareId],'owner1만 내려가고 owner2는 남는다');
 // 해제 — 두 계정이 다시 나온다.
 await call(handle,'PATCH',`/api/community/admin/reports/${report.body.report.id}`,{account:'admin',body:{status:'dismissed',visibility:'visible'}});
 assert.deepEqual(idsOf(await call(handle,'GET','/api/community/shares')),[s1.shareId,s2.shareId].sort());
});

test('#1273 5번: 첫 화면 공개 트리 숫자와 둘러보기 목록은 같은 자료에서 같은 기준으로 센다', async () => {
  const three = (prefix) => [1, 2, 3].map(i => ({title: prefix + i, date: '2026-11-0' + i, url: TAG_URL, keywords: ['가수:RESCENE']}));
  const data = await tagSetup({
    accounts: [
      {subject: 't1', trees: [{title: '시험 계정 트리', moments: three('시험')}]},
      {subject: 'a1', trees: [{title: '명예회원 트리', moments: three('명예')}]},
      {subject: 'h1', trees: [{title: '일반 트리', moments: three('일반')}]}
    ],
    aiSubjects: ['a1'],
    testerSubjects: ['t1']
  });
  const stats = await call(data.handle, 'GET', '/api/community/stats');
  const list = await call(data.handle, 'GET', '/api/community/shares');
  assert.equal(stats.status, 200);
  assert.equal(list.status, 200);
  assert.equal(stats.body.trees, list.body.totalVisible, '집계와 목록 수가 같다');
  assert.equal(stats.body.trees, 2, '시험 계정 트리는 둘 다에서 빠진다');
  assert.equal(stats.body.moments, 6, '순간 수도 같은 기준으로 센다');
  assert.deepEqual(list.body.items.map(item => item.title).sort(), ['명예회원 트리', '일반 트리']);
});

// #1356 2단계 '내 순간': 본인 작업공간의 세로 순간만 (비공개 트리 포함, 공개 목록과 같은 모양)
const MY_MOMENT_KEYS=['aiTester','date','emotion','endSeconds','id','keywords','note','shareId','startSeconds','thumbnail','title','treeTitle','url','videoId'];
function treeWith(title,moments){
  let tree=createTree({subject:'좋아하는 대상',title,note:'기록',emotion:'설렘',date:'2026-11-01',url:moments[0].url},CLOCK);
  tree=editTree(tree,{title,subject:tree.subject,coverMomentId:''});
  tree.moments[0].title=moments[0].title;
  tree.moments[0].keywords=moments[0].keywords||[];
  for(const m of moments.slice(1)){
    tree=addMoment(tree,{title:m.title,note:'기록',emotion:'설렘',date:'2026-11-01',url:m.url},tree.moments[0].id,CLOCK);
    tree.moments.at(-1).keywords=m.keywords||[];
  }
  while(tree.moments.length<3)tree=addMoment(tree,{title:'담은 순간',note:'기록',emotion:'설렘',date:'2026-11-01',url:''},tree.moments[0].id,CLOCK);
  return tree;
}
async function mySetup(){
  const d=momentsSetup();
  const ws=createWorkspaceService({repo:d.workspaceRepo,productId:PRODUCT});
  const trees=[
    treeWith('앨리스 트리',[{title:'앨리스 쇼츠1',url:SHORTS_URL('aaaa1111111'),keywords:['가수:가수A']},{title:'앨리스 쇼츠2',url:SHORTS_URL('bbbb2222222'),keywords:['가수:가수B']}]),
    treeWith('앨리스 비공개 트리',[{title:'비공개 쇼츠',url:SHORTS_URL('ffff6666666')}]),
    treeWith('앨리스 가로 트리',[{title:'가로 무대',url:WATCH_URL('dddd4444444')}]),
  ];
  await ws.write(principal('alice'),{state:{version:1,trees},expectedRevision:0,clientKey:'seed-alice-1356-own'});
  const rows=[];
  for(const [i,tree] of trees.slice(0,2).entries()){
    rows.push(await d.shareRepo.create({productId:PRODUCT,shareId:'ownshare'+String(i+1).padStart(17,'0'),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:tree.moments.length}));
  }
  d.rows.push(...rows);
  await d.save('bob','밥 트리',[{title:'밥 쇼츠',url:SHORTS_URL('cccc3333333'),keywords:['가수:가수A']}]);
  d.setPrivate(trees[1].id);
  for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
  d.seed();
  return {d,trees,rows};
}
test('#1356 내 순간: 본인 작업공간의 세로 순간만 — 비공개 트리 포함, 가로·타인 순간 제외',async()=>{
  const {d,rows}=await mySetup();
  const mine=await d.service.myMoments('alice');
  assert.deepEqual(mine.items.map(i=>i.title).sort(),['비공개 쇼츠','앨리스 쇼츠1','앨리스 쇼츠2'].sort());
  assert.equal(mine.total,3);
  assert.equal(mine.items.find(i=>i.title==='앨리스 쇼츠1').shareId,rows[0].shareId);
  assert.equal(mine.items.find(i=>i.title==='비공개 쇼츠').shareId,rows[1].shareId);
  assert.deepEqual(mine.groups.map(g=>g.value).sort(),['가수A','가수B']);
  assert.ok(!JSON.stringify(mine).includes('"subjectId"'));
  assert.deepEqual(await d.service.myMoments('nobody'),{items:[],total:0,groups:[]});
});
test('#1356 내 순간 API: 로그인 필수·subjectId 인자 무시·공개 목록과 같은 한 줄 모양·limit·exclude',async()=>{
  const {d}=await mySetup();
  const handle=createCommunityHandler({
    productId:PRODUCT,
    service:d.service,
    authenticate:async request=>{
      const account=request.headers?.account;
      if(!account)throw new ApiError(401,'unauthenticated','login');
      return principal(account);
    },
  });
  const path='/api/community/me/moments';
  assert.equal((await call(handle,'GET',path)).status,401);
  const res=await call(handle,'GET',path,{account:'alice',query:'subjectId=bob&limit=30'});
  assert.equal(res.status,200);
  assert.deepEqual(res.body.items.map(i=>i.title).sort(),['비공개 쇼츠','앨리스 쇼츠1','앨리스 쇼츠2'].sort());
  assert.ok(!JSON.stringify(res.body).includes('"subjectId"'));
  const pub=await d.service.moments({limit:30});
  assert.ok(!pub.items.some(i=>i.title==='비공개 쇼츠'),'공개 목록에는 비공개 트리가 나오지 않는다');
  assert.deepEqual(Object.keys(res.body.items[0]).sort(),MY_MOMENT_KEYS);
  // #3063: 공개 순간 목록은 이미 읽은 담은 때(createdAt)를 함께 내려준다 — 내 순간 목록 모양은 그대로다.
  assert.deepEqual(Object.keys(pub.items[0]).sort(),[...MY_MOMENT_KEYS,'createdAt'].sort());
  const one=await call(handle,'GET',path,{account:'alice',query:'limit=1'});
  assert.equal(one.body.items.length,1);
  assert.equal(one.body.total,3);
  const ex=await call(handle,'GET',path,{account:'alice',query:'exclude=aaaa1111111'});
  assert.equal(ex.body.total,2);
  assert.ok(!ex.body.items.some(i=>i.videoId==='aaaa1111111'));
});

test('#1548 POST /api/community/shares/:id/report: 미로그인 401, 빈 이유 400', async () => {
 const {handle} = await setup(), shareId = 's'.repeat(24), path = '/api/community/shares/' + shareId + '/report';
 const anon = await call(handle, 'POST', path, {body: {reason: '확인이 필요해요'}, key: 'report-key-1548-01'});
 assert.equal(anon.status, 401);
 assert.equal(anon.body.error.code, 'unauthenticated');
 const empty = await call(handle, 'POST', path, {account: 'bob', body: {reason: ''}, key: 'report-key-1548-02'});
 assert.equal(empty.status, 400);
 assert.equal(empty.body.error.code, 'report_reason_required');
});

test('#1548 GET /api/public/tag-moments: 빈 태그와 긴 태그에서 응답 모양이 유지된다', async () => {
 const {handle} = await setup();
 const empty = await tagCall(handle, '', undefined);
 assert.equal(empty.status, 400);
 assert.equal(empty.body.error.code, 'tag_invalid');
 const long = await tagCall(handle, '노래:' + 'a'.repeat(100), undefined);
 assert.equal(long.status, 200);
 assert.equal(typeof long.body.tag, 'string');
 assert.ok(long.body.tag.length <= 28);
 assert.ok(Array.isArray(long.body.items));
});

test('#1549 공개 순간 목록: 잘못된 limit·exclude·shareId는 500 없이 빈 목록으로 처리된다',async()=>{
 const {handle}=await setup();
 for(const query of ['limit=abc','limit=-5','limit=999999999999999999999','exclude=,,,','shareId=bad','limit=abc&exclude=,,,&shareId=bad']){
  const response=await call(handle,'GET','/api/public/moments',{query});
  assert.equal(response.status,200,query);
  assert.ok(Array.isArray(response.body.items),query);
  assert.equal(response.body.items.length,0,query);
  assert.equal(response.body.error,undefined,query);
 }
});

test('#1552 공유 신고 이유 500자는 저장하고 501자는 빈 이유와 같은 400이다', async () => {
 const {handle,communityRepo} = await setup(), shareId = 's'.repeat(24), path = '/api/community/shares/' + shareId + '/report';
 const ok = await call(handle, 'POST', path, {account: 'bob', body: {reason: '가'.repeat(500)}, key: 'report-key-1552-ok'});
 assert.equal(ok.status, 201);
 assert.equal(communityRepo.inspect().reports.find(r => r.id === ok.body.report.id).reason.length, 500);
 const empty = await call(handle, 'POST', path, {account: 'bob', body: {reason: ''}, key: 'report-key-1552-empty'});
 const tooLong = await call(handle, 'POST', path, {account: 'bob', body: {reason: '가'.repeat(501)}, key: 'report-key-1552-long'});
 assert.equal(empty.status, 400);
 assert.equal(tooLong.status, 400);
 assert.deepEqual(tooLong.body, empty.body);
});

test('숨긴 공유는 트리 커뮤니티 읽기·쓰기 경로에서 404를 반환한다', async () => {
 const {handle,communityRepo}=await setup();
 const shareId='s'.repeat(24), basePath='/api/community/shares/'+shareId;
 const made=await call(handle,'POST',basePath+'/comments',{account:'bob',key:'hidden-tree-seed-1',body:{body:'기존 댓글'}});
 assert.equal(made.status,201);
 assert.equal((await call(handle,'PUT',basePath+'/reaction',{account:'bob',body:{kind:'heart'}})).status,200);
 await communityRepo.createReport({productId:PRODUCT,reportId:'hidden-tree-report',shareId,subjectId:'moderator',reason:'관리 검토',clientKey:'hidden-tree-report-1'});
 await communityRepo.moderateReport({productId:PRODUCT,reportId:'hidden-tree-report',status:'resolved',visibility:'hidden',actorSubjectId:'moderator'});
 const before=communityRepo.inspect();
 const requests=[
  ['GET',basePath+'/comments',{}],
  ['POST',basePath+'/comments',{account:'eve',key:'hidden-tree-new-1',body:{body:'새 댓글'}}],
  ['PUT',basePath+'/reaction',{account:'eve',body:{kind:'heart'}}],
  ['DELETE',basePath+'/reaction',{account:'bob'}],
  ['PUT',basePath+'/favorite',{account:'eve'}],
  ['DELETE',basePath+'/favorite',{account:'bob'}],
  ['POST',basePath+'/report',{account:'eve',key:'hidden-tree-report-2',body:{reason:'관리 검토'}}],
  ['POST',basePath+'/block',{account:'eve'}],
  ['PATCH','/api/community/comments/'+made.body.comment.id,{account:'bob',body:{body:'수정'}}],
  ['DELETE','/api/community/comments/'+made.body.comment.id,{account:'bob'}]
 ];
 for(const [method,path,options] of requests){
  const result=await call(handle,method,path,options);
  assert.equal(result.status,404,method+' '+path);
  assert.equal(result.body.error.code,'share_not_found',method+' '+path);
 }
 const after=communityRepo.inspect();
 for(const key of ['comments','reactions','favorites','reports','blocks'])
  assert.deepEqual(after[key],before[key],key+' 기존 행 보존');
});

test('#1443 개인 페이지: 공개한 것만 허용 목록으로, 없는 아이디·공개 0개·차단 양쪽·옛 아이디·시험 계정은 같은 404',async()=>{
 const ownerId='internal-owner-1443',quietId='internal-quiet-1443',aiId='internal-ai-1443',testerId='internal-tester-1443';
 const handles={[ownerId]:'tree_keeper',[quietId]:'quiet_fan',[aiId]:'ai_friend',[testerId]:'tester_fan'};
 const handleRepo={
  subjectForHandle:async({productId,handle})=>{assert.equal(productId,PRODUCT);return Object.keys(handles).find(id=>handles[id]===handle)||null;},
  // 저장소가 다른 칸을 함께 돌려줘도 공개 아이디만 쓴다.
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id],email:'owner-1443@example.com',displayName:'실명홍길동'}]))
 };
 const make=(title,videoId,extra={})=>({title,moments:[{title,url:videoId?SHORTS_URL(videoId):'',date:'2026-10-0'+(extra.day||1),keywords:['가수:가수A'],...(extra.thumb?{mediaMetadata:{thumbnail:extra.thumb}}:{})}]});
 let privateId='',offId='';
 const d=await tagSetup({
  accounts:[
   {subject:ownerId,prefs:{displayName:'실명홍길동',dateStyle:'dot'},trees:[make('공개 하나','aaaa1111111',{day:2}),make('공개 둘','',{day:3,thumb:'https://i.ytimg.com/vi/bbbb2222222/hqdefault.jpg'}),make('숨김 트리','cccc3333333'),make('비공개-비밀-트리','dddd4444444'),make('소개끈-트리','eeee5555555')]},
   {subject:quietId,trees:[make('조용한 비공개','ffff6666666')]},
   {subject:aiId,trees:[make('명예회원 트리','gggg7777777')]},
   {subject:testerId,trees:[make('시험 계정 트리','hhhh8888888')]}
  ],
  isPrivateTree:(p,s,t)=>t===privateId||s===quietId,
  hiddenShareIds:['share'+String(3).padStart(20,'0')],
  blocks:[['viewer-blocker',ownerId],[ownerId,'viewer-blocked']],
  aiSubjects:[aiId],testerSubjects:[testerId],
  handleRepo
 });
 privateId=d.shareRows[3].treeId;offId=d.shareRows[4].treeId;
 await d.discoverRepo.set({productId:PRODUCT,subjectId:ownerId,treeId:offId,discover:false});
 const read=(handle,account)=>call(d.handle,'GET','/api/public/people/'+handle,{account});
 const guest=await read('tree_keeper');
 assert.equal(guest.status,200,'로그아웃 상태에서도 읽는다');
 assert.match(guest.headers['cache-control'],/no-store/);
 const body=guest.body;
 assert.deepEqual(Object.keys(body),['person','trees','moments']);
 // #2824 C: 한마디·주인이 고른 대표 공유 칸이 늘었다(고르지 않았거나 프로필 저장소가 없으면 null).
 assert.deepEqual(body.person,{handle:'tree_keeper',treeCount:2,lastMomentDate:'2026-11-01',momentCount:6,bio:null,representativeShareId:null});
 assert.deepEqual(body.trees.map(tree=>tree.title).sort(),['공개 둘','공개 하나']);
 for(const tree of body.trees){
  assert.deepEqual(Object.keys(tree),['shareId','title','subject','momentCount','view','lastMomentDate','cover']);
  assert.deepEqual(Object.keys(tree.cover),['thumbnailUrl','type','vertical']);
  assert.equal(tree.momentCount,3);
  assert.equal(tree.lastMomentDate,'2026-11-01','#2504 트리 카드의 마지막 순간 날짜');
 }
 assert.ok(body.moments.length>0&&body.moments.length<=6);
 for(const moment of body.moments){
  assert.deepEqual(Object.keys(moment),['shareId','momentId','title','treeTitle','date','thumbnail','vertical']);
  assert.ok(['공개 둘','공개 하나'].includes(moment.treeTitle),'공개 트리의 순간만');
 }
 assert.ok(body.moments.some(moment=>moment.title==='공개 하나'&&moment.vertical===true&&/aaaa1111111/.test(moment.thumbnail)));
 // 응답 글자 어디에도 내부 id·비공개·숨김·소개 끈 트리·메모·실명·이메일이 없다.
 const text=JSON.stringify(body);
 const stored=await d.workspaceRepo.load({productId:PRODUCT,subjectId:ownerId});
 const internalIds=[ownerId,...readStoredDocument(stored.doc).state.trees.map(tree=>tree.id)];
 for(const value of [...internalIds,'비공개-비밀-트리','숨김 트리','소개끈-트리','dddd4444444','기록','실명홍길동','owner-1443@example.com','"note"','"subjectId"','"email"','displayName','dateStyle'])
  assert.ok(!text.includes(value),value+' 는 개인 페이지 응답에 없어야 한다');
 // 보는 사람이 나 자신이어도 같은 공개 범위다.
 assert.deepEqual((await read('tree_keeper',ownerId)).body,body);
 // AI 명예회원은 같은 모양에 표시 한 비트.
 const ai=await read('ai_friend');
 assert.equal(ai.status,200);
 assert.equal(ai.body.person.aiTester,true);
 // 없는 페이지는 모두 같은 몸통·머리말이다(차단 사실을 드러내지 않는다).
 const missing=await read('missing_fan');
 assert.equal(missing.status,404);
 assert.deepEqual(missing.body,{error:{code:'person_not_found',message:'없는 페이지예요.'}});
 const cases=[['quiet_fan'],['tester_fan'],['tree_keeper','viewer-blocker'],['tree_keeper','viewer-blocked'],['ab'],['admin'],['%E0'],['TREE_KEEPER%2Fx']];
 for(const [handle,account] of cases){
  const answer=await read(handle,account);
  assert.deepEqual({status:answer.status,body:answer.body,headers:answer.headers},{status:404,body:missing.body,headers:missing.headers},handle+' '+(account||'guest'));
 }
 assert.equal((await read('TREE_KEEPER')).status,200,'대문자도 같은 아이디');
 // 아이디를 바꾸면 옛 주소는 없는 페이지다.
 handles[ownerId]='new_keeper';
 assert.deepEqual((await read('tree_keeper')).body,missing.body);
 assert.equal((await read('new_keeper')).status,200);
});

test('#2504 사람 페이지 순간 모두 보기: 공개 순간만 쪽으로 이어 받고 중복·빠짐 없이 날짜 순이며 없는 사람은 같은 404',async()=>{
 const ownerId='internal-owner-2504',quietId='internal-quiet-2504';
 const handles={[ownerId]:'page_keeper',[quietId]:'quiet_keeper'};
 const handleRepo={
  subjectForHandle:async({handle})=>Object.keys(handles).find(id=>handles[id]===handle)||null,
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id],email:'owner-2504@example.com'}]))
 };
 const many=(title,count,prefix)=>({title,moments:Array.from({length:count},(_,i)=>({title:prefix+' '+String(i+1).padStart(2,'0'),url:'',date:'2026-09-'+String(i+1).padStart(2,'0'),keywords:[]}))});
 let privateId='',offId='';
 const d=await tagSetup({
  accounts:[
   {subject:ownerId,trees:[many('공개 많은 트리',15,'공개 순간'),many('비공개 트리',4,'비공개-순간'),many('소개끈 트리',4,'소개끈-순간')]},
   {subject:quietId,trees:[many('조용한 트리',4,'조용한-순간')]}
  ],
  isPrivateTree:(p,s,t)=>t===privateId||s===quietId,
  handleRepo
 });
 privateId=d.shareRows[1].treeId;offId=d.shareRows[2].treeId;
 await d.discoverRepo.set({productId:PRODUCT,subjectId:ownerId,treeId:offId,discover:false});
 const read=(path,account)=>{const [pathname,query='']=path.split('?');return call(d.handle,'GET','/api/public/people/'+pathname,{account,query});};
 const first=await read('page_keeper');
 assert.equal(first.status,200);
 assert.equal(first.body.person.momentCount,15,'순간 수는 공개 트리의 공개 순간만 센다(비공개·소개 끈 트리의 8개는 빠진다)');
 assert.equal(first.body.moments.length,6,'첫 응답은 최근 순간 6개');
 assert.equal(typeof first.body.momentsCursor,'string');
 assert.deepEqual(first.body.moments.map(moment=>moment.title),['공개 순간 15','공개 순간 14','공개 순간 13','공개 순간 12','공개 순간 11','공개 순간 10']);
 // 이어 받기: 첫 응답의 이어받기 표식으로 나머지 9개.
 const rest=await read('page_keeper/moments?cursor='+encodeURIComponent(first.body.momentsCursor));
 assert.equal(rest.status,200);
 assert.match(rest.headers['cache-control'],/no-store/);
 assert.deepEqual(Object.keys(rest.body),['handle','momentCount','moments','nextCursor']);
 assert.equal(rest.body.handle,'page_keeper');
 assert.equal(rest.body.momentCount,15);
 assert.deepEqual(rest.body.moments.map(moment=>moment.title),Array.from({length:9},(_,i)=>'공개 순간 '+String(9-i).padStart(2,'0')));
 assert.equal(rest.body.nextCursor,'','다 받았으면 표식이 비어 있다');
 // 작은 쪽으로 끝까지 돌아도 중복·빠짐이 없다.
 const seen=[...first.body.moments.map(moment=>moment.momentId)];
 let cursor=first.body.momentsCursor,turns=0;
 while(cursor&&turns<10){
  const page=await read('page_keeper/moments?limit=4&cursor='+encodeURIComponent(cursor));
  assert.equal(page.status,200);
  assert.ok(page.body.moments.length<=4);
  seen.push(...page.body.moments.map(moment=>moment.momentId));
  cursor=page.body.nextCursor;turns+=1;
 }
 assert.equal(seen.length,15);
 assert.equal(new Set(seen).size,15,'중복 없음');
 assert.equal(turns,3,'9개를 4개씩 3번');
 // 표식 없이 부르면 처음부터(최신 12개), 쪽 크기는 24를 넘지 않는다.
 assert.equal((await read('page_keeper/moments')).body.moments.length,12);
 assert.equal((await read('page_keeper/moments?limit=999')).body.moments.length,15);
 // 순간 응답에도 내부 id·비공개·소개 끈 트리·이메일이 없다.
 const text=JSON.stringify([first.body,rest.body]);
 for(const value of [ownerId,'internal-owner-2504','비공개-순간','소개끈-순간','비공개 트리','소개끈 트리','owner-2504@example.com','"note"','"subjectId"','"email"'])
  assert.ok(!text.includes(value),value+' 는 사람 페이지 순간 응답에 없어야 한다');
 for(const moment of rest.body.moments)assert.deepEqual(Object.keys(moment),['shareId','momentId','title','treeTitle','date','thumbnail','vertical']);
 // 깨진·남의 표식은 400, 없는 사람·공개 0개·형식 틀림은 사람 페이지와 같은 404.
 for(const bad of ['!!!','AAAA','e30','x'.repeat(300)]){
  const answer=await read('page_keeper/moments?cursor='+encodeURIComponent(bad));
  assert.equal(answer.status,400,bad.slice(0,10));
  assert.equal(answer.body.error.code,'invalid_cursor');
 }
 const missing=await read('missing_keeper');
 for(const path of ['missing_keeper/moments','quiet_keeper/moments','ab/moments','admin/moments']){
  const answer=await read(path);
  assert.deepEqual({status:answer.status,body:answer.body},{status:404,body:missing.body},path);
 }});


// #2904: 새 팔로워 줄에서 온 사람에게 공개 트리가 없어도 기본 프로필(아이디·공개 한마디)을 보여 준다.
// 팔로우로 이어진 사이일 때만이고, 없는 아이디·차단·시험 계정은 지금처럼 같은 404다.
test('#2904 공개 트리가 없는 사람: 팔로우로 이어진 사이에만 기본 프로필을 주고, 맞팔로우를 받는다',async()=>{
 const fanId='internal-fan-2904',quietId='internal-quiet-2904',strangerId='internal-stranger-2904',testerId='internal-tester-2904';
 const handles={[fanId]:'new_fan',[quietId]:'quiet_fan2904',[strangerId]:'stranger_fan',[testerId]:'tester_fan2904'};
 const handleRepo={
  subjectForHandle:async({handle})=>Object.keys(handles).find(id=>handles[id]===handle)||null,
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id],email:'fan-2904@example.com'}]))
 };
 const many=(title,count,prefix)=>({title,moments:Array.from({length:count},(_,i)=>({title:prefix+' '+String(i+1).padStart(2,'0'),url:'',date:'2026-09-'+String(i+1).padStart(2,'0'),keywords:[]}))});
 const d=await tagSetup({
  accounts:[
   {subject:'me-2904',trees:[many('내 공개 트리',4,'내-순간')]},
   {subject:fanId,trees:[many('팬의 비공개 트리',4,'팬-비공개-순간')]},
   {subject:quietId,trees:[many('조용한 비공개',4,'조용한-비공개')]},
   {subject:strangerId,trees:[many('남의 비공개',4,'남-비공개')]},
   {subject:testerId,trees:[many('시험 계정 트리',4,'시험-순간')]}
  ],
  isPrivateTree:(p,s)=>s===fanId||s===quietId||s===strangerId,
  testerSubjects:[testerId],
  handleRepo,withFollows:true
 });
 const read=async(handle,account)=>{const answer=await call(d.handle,'GET','/api/public/people/'+handle,{account});return answer;};
 const follow=(account,handle)=>call(d.handle,'PUT','/api/community/follows/'+handle,{account});
 const missingBody=(await read('missing_fan2904','me-2904')).body;
 // 팔로우로 이어지기 전에는 계정이 있어도 없는 페이지다(계정 존재를 드러내지 않는다).
 for(const [handle,account] of [['new_fan',undefined],['new_fan','me-2904'],['quiet_fan2904','me-2904'],['stranger_fan','me-2904']]){
  const answer=await read(handle,account);
  assert.deepEqual({status:answer.status,body:answer.body},{status:404,body:missingBody},handle+' '+(account||'guest'));
 }
 // 상대가 먼저 나를 팔로우하면(새 팔로워 줄에서 온 경우) 내가 그 사람 프로필을 본다.
 await d.followRepo.seed({productId:PRODUCT,followerSubjectId:fanId,followeeSubjectId:'me-2904'});
 const mine=await read('new_fan','me-2904');
 assert.equal(mine.status,200);
 assert.match(mine.headers['cache-control'],/no-store/);
 assert.deepEqual(Object.keys(mine.body),['person','trees','moments']);
 assert.deepEqual(mine.body.trees,[]);
 assert.deepEqual(mine.body.moments,[]);
 assert.deepEqual(mine.body.person,{handle:'new_fan',treeCount:0,lastMomentDate:'',momentCount:0,bio:null,representativeShareId:null,followerCount:0,followers:[]});
 // 공개 값만 나간다 — 내부 id·비공개 트리 이름·순간 이름·이메일·메모가 없다.
 const text=JSON.stringify(mine.body);
 for(const value of [fanId,'internal-fan-2904','팬의 비공개 트리','팬-비공개-순간','fan-2904@example.com','"note"','"subjectId"','"email"'])
  assert.ok(!text.includes(value),value+' 는 기본 프로필 응답에 없어야 한다');
 // 맞팔로우: 공개 트리가 없어도 팔로우가 서고, 목록·되묻기에 그대로 보인다.
 const back=await follow('me-2904','new_fan');
 assert.equal(back.status,200);
 assert.deepEqual(Object.keys(back.body).sort(),['createdAt','following']);
 assert.equal(back.body.following,true);
 assert.equal((await call(d.handle,'GET','/api/community/follows/new_fan',{account:'me-2904'})).body.following,true);
 assert.deepEqual((await call(d.handle,'GET','/api/community/me/follows',{account:'me-2904'})).body.items.map(row=>row.handle),['new_fan']);
 // 그 뒤로는 내가 팔로우한 사이로도 기본 프로필을 계속 본다.
 assert.equal((await read('new_fan','me-2904')).status,200);
 // 팔로우가 없어지면 다시 없는 페이지다(관계가 보이는 근거의 전부다).
 const other=await call(d.handle,'GET','/api/public/people/new_fan',{account:'someone-else-2904'});
 assert.deepEqual(other.body,missingBody);
 // 차단은 팔로우와 함께 사라지고 프로필도 없는 페이지다.
 await d.communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:fanId,blockedSubjectId:'me-2904'});
 assert.deepEqual((await read('new_fan','me-2904')).body,missingBody,'차단 뒤에는 기본 프로필도 404');
 // 팔로우가 없으면(내가 팔로우한 사이가 아니면) 계정이 있어도 없는 페이지다.
 assert.deepEqual((await read('quiet_fan2904','me-2904')).body,missingBody);
 // 시험 계정(공개 목록에서 빼는 역할)은 팔로우로 이어져도 개인 페이지를 열지 않는다.
 await d.followRepo.seed({productId:PRODUCT,followerSubjectId:testerId,followeeSubjectId:'me-2904'});
 assert.deepEqual((await read('tester_fan2904','me-2904')).body,missingBody);
 // 로그아웃은 어떤 경우에도 기본 프로필을 받지 않는다.
 assert.deepEqual((await read('new_fan')).body,missingBody);
});

test('#1443 2단계 방문: 사람 아이디의 공개 트리를 좁게 읽고 주인 테마·차단·방문 수 계약을 고정한다',async()=>{
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const tree=sampleTree();
 // 공개하지 않은 트리와 그 순간은 방문 응답 어디에도 나오지 않는다.
 const hiddenTree={...sampleTree(),id:'hidden-tree',title:'비공개 트리',moments:[{...sampleTree().moments[0],id:'hidden-moment',title:'비공개 순간'}]};
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree,hiddenTree],prefs:{theme:'garden',displayName:'실명홍길동'}},expectedRevision:0,clientKey:'visit-owner-fixture'});
 const shareId='visit-owner-000000000001';
 const shareRepo=createMemoryShareRepo();
 await shareRepo.create({productId:PRODUCT,shareId,subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 const discoverRepo=createMemoryTreeDiscoverRepo();
 await discoverRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,discover:true});
 const visibilityRepo={get:async()=>({visibility:'public'})};
 const communityRepo=createMemoryCommunityRepo({isPrivateTree:()=>false,isDiscoverOn:(p,s,t)=>discoverRepo.isOn(p,s,t)});
 communityRepo.seedShares([{productId:PRODUCT,shareId,subjectId:'alice',treeId:tree.id,status:'active',momentCount:3,view:'book',createdAt:CLOCK}]);
 const baseList=communityRepo.listDiscoverableSummaries.bind(communityRepo),scopes=[];
 communityRepo.listDiscoverableSummaries=async input=>{scopes.push(input);return baseList(input);};
 const handleRepo={get:async()=>({handle:'owner_fan'}),handlesFor:async()=>new Map([['alice',{handle:'owner_fan'}]]),subjectForHandle:async({handle})=>handle==='owner_fan'?'alice':null};
 const visitService=createShareService({shareRepo,workspaceRepo,visibilityRepo,discoverRepo,communityRepo,admin:{roleFor:async()=>null},handleRepo,productId:PRODUCT});
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,discoverRepo,visibilityRepo,stageVoteRepo:{resolveMoment:async()=>null},handleRepo,productId:PRODUCT,readVisit:input=>visitService.readVisit(input.shareId,input.visitor)});
 const handle=createCommunityHandler({service,productId:PRODUCT,authenticate:async request=>{if(!request.headers?.account)throw new ApiError(401,'unauthenticated','login');return principal(request.headers.account);}});
 const result=await call(handle,'GET','/api/public/people/owner_fan/visit');
 assert.equal(result.status,200);
 assert.equal(result.body.visit.shareId,shareId);
 assert.equal(result.body.visit.prefs.theme,'garden','주인 서버 설정(공개 허용된 테마 id)을 사용');
 assert.ok(!('visits' in (result.body.stats||{})),'방문 수는 공개 응답에서 뺀다');
 assert.equal(result.body.visit.prefs.displayName,undefined);
 assert.deepEqual(scopes.map(scope=>({owner:scope.ownerSubjectId,viewer:scope.viewerSubjectId})),Array(scopes.length).fill({owner:'alice',viewer:null}), '주인 후보만 좁게 읽는다');
 assert.ok(!JSON.stringify(result.body).includes('실명홍길동'));
 assert.ok(!JSON.stringify(result.body).includes('비공개 트리'),'공개하지 않은 트리는 방문 응답에 없다');
 assert.ok(!JSON.stringify(result.body).includes('비공개 순간'),'공개하지 않은 트리의 순간도 방문 응답에 없다');
 // 방문 읽기 길은 읽기만 한다 — 쓰기 메서드는 공개 응답을 바꾸지 못한다.
 for(const method of ['POST','PUT','PATCH','DELETE']){
  const rejected=await call(handle,method,'/api/public/people/owner_fan/visit',{account:'visitor'});
  assert.ok(rejected.status>=400,method+' 는 방문 읽기 길에서 거절한다');
 }
 for(const [blocker,blocked] of [['blocked-viewer','alice'],['alice','blocked-other']])await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:blocker,blockedSubjectId:blocked});
 assert.equal((await call(handle,'GET','/api/public/people/owner_fan/visit',{account:'alice'})).status,200,'본인 아이디에 차단 관계가 없으면 공개 트리는 읽는다');
 for(const [account,h] of [[undefined,'missing_owner'],['blocked-viewer','owner_fan'],['blocked-other','owner_fan']]){
  const response=await call(handle,'GET','/api/public/people/'+h+'/visit',{account});
  assert.equal(response.status,404,h+' / '+account);
  assert.deepEqual(response.body,{error:{code:'person_not_found',message:'없는 페이지예요.'}});
 }
});
// #1918 36번: '이 트리 순간만 보기'는 화면과 같은 트리 길 순서(orderTreeMoments)로 준다. 예전에는 섞어 주어서 세로 영상이 13개 이상이면
// 화면이 묶음마다 다시 줄 세우다 순간을 건너뛰고 공감이 다른 순간으로 갔다. exclude로 받은 다음 묶음은 그 자리에서 이어진다.
test('#1918 36번 이 트리만: 13개가 넘는 트리도 트리 길 순서로 주고, exclude로 받은 다음 묶음이 그대로 이어진다',async()=>{
 const d=momentsSetup();
 const ids=Array.from({length:30},(_,i)=>'t'+String(i).padStart(2,'0')+'abcdefgh');
 const saved=await d.save('alice','긴 트리',ids.map((id,i)=>({title:'쇼츠 '+i,url:SHORTS_URL(id),date:'2026-10-'+String(30-i).padStart(2,'0'),keywords:['가수:가수A']})));
 await d.save('bob','밥 트리',[{title:'밥 쇼츠',url:SHORTS_URL('cccc3333333')}]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 const expected=orderTreeMoments(saved.tree.moments).map(moment=>moment.title);
 assert.equal(expected.length,30);
 const seen=[],got=[];
 for(let page=0;page<5;page++){
  const body=await momentsCall(d.service,'limit=12&shareId='+saved.shareId+(seen.length?'&exclude='+seen.join(','):''));
  if(!body.items.length)break;
  // #2627: 트리 범위 다음 묶음은 순간 아이디로 제외한다.
  got.push(...body.items.map(item=>item.title));seen.push(...body.items.map(item=>item.id));
 }
 assert.deepEqual(got,expected,'세 묶음(12·12·6)을 이어 붙이면 트리 길 순서 그대로다');
 const all=await momentsCall(d.service,'limit=30');
 assert.equal(all.total,31,'전체 범위는 그대로 모든 공개 세로 순간');
});

// #2344: 표식 순간은 꼬리표·팬 추천·순간 피드·개인 페이지에 나오지 않는다.
test('#2344 표식 순간은 공개 순간 목록들에서 빠진다',async()=>{
 const d=momentsSetup();
 const saved=await d.save('alice','표식 트리',[
  {title:'공개 쇼츠',url:SHORTS_URL('aaaa1111111'),keywords:['가수:가수A','노래:노래한곡']},
  {title:'숨긴 쇼츠',url:SHORTS_URL('bbbb2222222'),keywords:['가수:가수A','노래:노래한곡']},
  {title:'또 다른 쇼츠',url:SHORTS_URL('cccc3333333'),keywords:['가수:가수A','노래:노래한곡']}
 ]);
 for(const row of d.rows)await d.discoverRepo.set({productId:PRODUCT,subjectId:row.subjectId,treeId:row.treeId,discover:true});
 d.seed();
 // 저장본의 둘째 순간에 표식을 넣는다.
 const stored=await d.workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 const marked=structuredClone(stored.doc);
 const treeDoc=marked.trees.find(t=>t.id===saved.tree.id);
 const secretMoment=treeDoc.moments.find(m=>m.title==='숨긴 쇼츠');
 Object.assign(secretMoment,{visibility:'private'});
 await d.workspaceRepo.commit({productId:PRODUCT,subjectId:'alice',doc:marked,expectedRevision:stored.revision,clientKey:'2344-mark-feed',requestHash:'n'.repeat(64)});
 const feed=await momentsCall(d.service,'limit=30&shareId='+saved.shareId);
 assert.deepEqual(feed.items.map(i=>i.title).sort(),['공개 쇼츠','또 다른 쇼츠'],'순간 피드에 표식 순간 없음');
 const tagged=await d.service.tagMoments({tag:'가수:가수A',viewerSubjectId:null});
 assert.equal(tagged.items.some(item=>item.title==='숨긴 쇼츠'),false,'꼬리표 목록에 표식 순간 없음');
 assert.equal(tagged.items.some(item=>item.title==='공개 쇼츠'),true,'공개 순간은 남음');
 const picks=await d.service.fanPicks({momentId:saved.tree.moments[0].id,shareId:saved.shareId,tag:'노래한곡',viewerSubjectId:null});
 assert.equal(picks.items.some(item=>item.title==='숨긴 쇼츠'),false,'팬 추천에 표식 순간 없음');
 const dis=await d.service.discover({query:'표식 트리',viewerSubjectId:null});
 const card=dis.items.find(item=>item.shareId===saved.shareId);
 assert.ok(card,'둘러보기 카드가 있다');
 assert.equal(card.momentCount,3,'카드 개수는 보이는 순간 수(공개 3개, 껍질은 세로가 아니라 카드에 안 셈)');
 assert.equal(JSON.stringify(card).includes('숨긴 쇼츠'),false,'카드에 표식 순간 제목 없음');
});

// #2440: 둘러보기 지역 고르기 — 내 나라는 설정 국가와 같은 주인 공유만, 미설정이면 needsCountry, 응답에 나라 없음.
test('#2440 region=mine은 내 나라 공유만 고르고 미설정이면 needsCountry를 돌려준다',async()=>{
 const d=await setup();
 const workspace=createWorkspaceService({repo:d.workspaceRepo,productId:PRODUCT});
 // 보는 사람 bob은 나라를 kr로 설정했다.
 await workspace.write(principal('bob'),{state:{version:1,trees:[],prefs:{country:'kr'}},expectedRevision:0,clientKey:'2440-bob-seed'});
 // alice 공유는 kr, carol 공유는 us로 둔다.
 await d.shareRepo.updateOwnerCountry({productId:PRODUCT,subjectId:'alice',countryCode:'kr'});
 const aliceShare=await d.shareRepo.load({productId:PRODUCT,shareId:'s'.repeat(24)});
 const carolTree={...sampleTree(),id:'carol-tree-2440',title:'다른 나라 트리'};
 await workspace.write(principal('carol'),{state:{version:1,trees:[carolTree]},expectedRevision:0,clientKey:'2440-carol-seed'});
 let carolShare=await d.shareRepo.create({productId:PRODUCT,shareId:'c'.repeat(24),subjectId:'carol',treeId:carolTree.id,entryMomentId:carolTree.moments[0].id,view:'book',momentCount:3,ownerCountryCode:'us'});
 carolShare=await d.shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'carol',shareId:carolShare.shareId,discoverable:true});
 d.communityRepo.seedShares([aliceShare,carolShare]);

 const all=await d.service.discover({viewerSubjectId:'bob',region:'all'});
 assert.equal(all.items.length,2,'전 세계는 나라 없이 전부 보인다');
 assert.equal(all.needsCountry,undefined,'전 세계에는 needsCountry가 없다');

 const mine=await d.service.discover({viewerSubjectId:'bob',region:'mine'});
 assert.deepEqual(mine.items.map(item=>item.shareId),['s'.repeat(24)],'내 나라는 설정 국가(kr) 공유만 보인다');
 const mineBody=JSON.stringify(mine);
 assert.equal(mineBody.includes('ownerCountryCode'),false,'둘러보기 응답에 나라 칸 이름이 없다');
 assert.equal(mineBody.includes('"country"'),false,'둘러보기 응답에 country 칸이 없다');

 const unset=await d.service.discover({viewerSubjectId:'dave',region:'mine'});
 assert.equal(unset.needsCountry,true,'나라 미설정이면 needsCountry다');
 assert.deepEqual(unset.items,[],'미설정이면 빈 목록으로 안내를 띄운다');

 const loggedOut=await d.service.discover({viewerSubjectId:null,region:'mine'});
 assert.equal(loggedOut.needsCountry,true,'로그아웃이면 나라를 알 수 없어 needsCountry다');

 // HTTP 경로로도 region이 전달된다.
 const viaHttp=await call(d.handle,'GET','/api/community/shares',{account:'bob',query:'region=mine'});
 assert.equal(viaHttp.status,200);
 assert.deepEqual(viaHttp.body.items.map(item=>item.shareId),['s'.repeat(24)],'HTTP region=mine도 같은 필터다');
});

// #2440 2단계: 나라 목록(서버가 센 개수)·나라 코드 고르기·적은 지역 판정(regionFew).
test('#2440 2단계 나라 목록과 코드 고르기, 적은 지역 판정',async()=>{
 const d=await setup();
 const workspace=createWorkspaceService({repo:d.workspaceRepo,productId:PRODUCT});
 await workspace.write(principal('bob'),{state:{version:1,trees:[],prefs:{country:'kr'}},expectedRevision:0,clientKey:'2440s2-bob-seed'});
 await d.shareRepo.updateOwnerCountry({productId:PRODUCT,subjectId:'alice',countryCode:'kr'});
 const aliceShare=await d.shareRepo.load({productId:PRODUCT,shareId:'s'.repeat(24)});
 const carolTree={...sampleTree(),id:'carol-tree-2440s2',title:'다른 나라 트리'};
 await workspace.write(principal('carol'),{state:{version:1,trees:[carolTree]},expectedRevision:0,clientKey:'2440s2-carol-seed'});
 let carolShare=await d.shareRepo.create({productId:PRODUCT,shareId:'c'.repeat(24),subjectId:'carol',treeId:carolTree.id,entryMomentId:carolTree.moments[0].id,view:'book',momentCount:3,ownerCountryCode:'us'});
 carolShare=await d.shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'carol',shareId:carolShare.shareId,discoverable:true});
 d.communityRepo.seedShares([aliceShare,carolShare]);

 const regions=await call(d.handle,'GET','/api/community/regions');
 assert.equal(regions.status,200);
 assert.deepEqual(regions.body.countries,[{code:'kr',count:1},{code:'us',count:1}],'트리 있는 나라만 개수와 함께 온다');
 assert.equal(regions.body.totalTrees,2);
 assert.equal(JSON.stringify(regions.body).includes('ownerCountryCode'),false,'나라 응답에 개인 칸 이름이 없다');
 assert.equal(JSON.stringify(regions.body).includes('"country"'),false,'나라 응답에 country 칸이 없다');

 const us=await d.service.discover({viewerSubjectId:'bob',region:'us'});
 assert.deepEqual(us.items.map(item=>item.shareId),['c'.repeat(24)],'나라 코드를 고르면 그 나라 트리만 보인다');
 assert.equal(us.regionFew,true,'트리 1개뿐인 us는 적은 지역이다');
 assert.equal(JSON.stringify(us).includes('ownerCountryCode'),false,'코드 응답에도 개인 나라 칸이 없다');

 const none=await d.service.discover({viewerSubjectId:'bob',region:'jp'});
 assert.deepEqual(none.items,[],'트리 없는 나라는 빈 목록이다');
 assert.equal(none.regionFew,true,'트리 없는 지역도 적은 지역이다');

 const bogus=await d.service.discover({viewerSubjectId:'bob',region:'bogus'});
 assert.equal(bogus.items.length,2,'모르는 값은 전 세계로 본다');
 assert.equal(bogus.regionFew,undefined,'전 세계에는 regionFew가 없다');

 const viaHttp=await call(d.handle,'GET','/api/community/shares',{account:'bob',query:'region=us'});
 assert.deepEqual(viaHttp.body.items.map(item=>item.shareId),['c'.repeat(24)],'HTTP region=us도 같은 필터다');
 assert.equal(viaHttp.body.regionFew,true);
});

// #2440 2단계: 적은 지역 기준(3개 미만) — 딱 3개면 적은 지역이 아니다.
test('#2440 2단계 적은 지역 기준은 3개 미만이다',async()=>{
 const d=await setup();
 const workspace=createWorkspaceService({repo:d.workspaceRepo,productId:PRODUCT});
 const aliceStored=await d.workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 const aliceTrees=readStoredDocument(aliceStored.doc).state.trees;
 const extraTrees=[2,3].map(n=>({...sampleTree(),id:'alice-tree-2440s2-'+n,title:'한국 트리 '+n}));
 await workspace.write(principal('alice'),{state:{version:1,trees:[...aliceTrees,...extraTrees]},expectedRevision:aliceStored.revision,clientKey:'2440s2-alice-more'});
 await d.shareRepo.updateOwnerCountry({productId:PRODUCT,subjectId:'alice',countryCode:'kr'});
 const rows=[await d.shareRepo.load({productId:PRODUCT,shareId:'s'.repeat(24)})];
 for(const [index,tree] of extraTrees.entries()){
  let share=await d.shareRepo.create({productId:PRODUCT,shareId:String(index+2).repeat(24),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3,ownerCountryCode:'kr'});
  share=await d.shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
  rows.push(share);
 }
 d.communityRepo.seedShares(rows);

 const regions=await d.service.discoverRegions();
 assert.deepEqual(regions.countries,[{code:'kr',count:3}],'kr 트리 3개로 센다');
 const kr=await d.service.discover({viewerSubjectId:null,region:'kr'});
 assert.equal(kr.items.length,3);
 assert.equal(kr.regionFew,false,'3개면 적은 지역이 아니다');
});

// #2440 2단계: 랜덤 순간도 고른 지역의 트리 안에서만 뽑는다.
test('#2440 2단계 랜덤 순간은 고른 지역을 따른다',async()=>{
 const d=await setup({url:'https://www.youtube.com/shorts/abcdefghijk'});
 const workspace=createWorkspaceService({repo:d.workspaceRepo,productId:PRODUCT});
 await workspace.write(principal('bob'),{state:{version:1,trees:[],prefs:{country:'kr'}},expectedRevision:0,clientKey:'2440s2m-bob-seed'});
 await d.shareRepo.updateOwnerCountry({productId:PRODUCT,subjectId:'alice',countryCode:'kr'});
 const aliceShare=await d.shareRepo.load({productId:PRODUCT,shareId:'s'.repeat(24)});
 const carolTree={...sampleTree('https://www.youtube.com/shorts/zyxwvutsrq1'),id:'carol-tree-2440s2m',title:'미국 순간 트리'};
 await workspace.write(principal('carol'),{state:{version:1,trees:[carolTree]},expectedRevision:0,clientKey:'2440s2m-carol-seed'});
 let carolShare=await d.shareRepo.create({productId:PRODUCT,shareId:'c'.repeat(24),subjectId:'carol',treeId:carolTree.id,entryMomentId:carolTree.moments[0].id,view:'book',momentCount:3,ownerCountryCode:'us'});
 carolShare=await d.shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'carol',shareId:carolShare.shareId,discoverable:true});
 d.communityRepo.seedShares([aliceShare,carolShare]);

 const us=await d.service.moments({viewerSubjectId:'bob',region:'us'});
 assert.deepEqual(us.items.map(item=>item.shareId),['c'.repeat(24)],'us를 고르면 미국 트리 순간만 온다');
 assert.equal(us.regionFew,true,'공유 1개뿐인 지역은 적은 지역이다');
 assert.equal(JSON.stringify(us).includes('ownerCountryCode'),false,'순간 응답에 개인 나라 칸이 없다');

 const mine=await d.service.moments({viewerSubjectId:'bob',region:'mine'});
 assert.deepEqual(mine.items.map(item=>item.shareId),['s'.repeat(24)],'내 나라는 설정 국가(kr) 순간만 온다');

 const all=await d.service.moments({viewerSubjectId:'bob',region:''});
 assert.equal(all.items.length,2,'전 세계는 전부 온다');
 assert.equal(all.regionFew,undefined,'전 세계에는 regionFew가 없다');

 const unset=await d.service.moments({viewerSubjectId:'dave',region:'mine'});
 assert.equal(unset.needsCountry,true,'나라 미설정이면 needsCountry다');
 assert.deepEqual(unset.items,[],'미설정이면 빈 순간 목록이다');

 const viaHttp=await call(d.handle,'GET','/api/public/moments',{account:'bob',query:'region=us'});
 assert.deepEqual(viaHttp.body.items.map(item=>item.shareId),['c'.repeat(24)],'HTTP region=us도 같은 필터다');
});

test('#2372 둘러보기 기준 2개 — 순간 2개 트리는 나오고 1개는 나오지 않는다',async()=>{
 const {handle,communityRepo}=await setup();
 const row=communityRepo.shares[0];
 row.momentCount=2;
 assert.equal((await call(handle,'GET','/api/community/shares')).body.items.length,1,'순간 2개면 둘러보기에 나온다');
 row.momentCount=1;
 assert.deepEqual((await call(handle,'GET','/api/community/shares')).body.items,[],'순간 1개면 둘러보기에 나오지 않는다');
});

test('#2528 팔로우 수 한도는 일반 회원에게만 걸리고 관리자·AI 고객·옛 beta 행(Max로 읽음) 회원은 같은 지점을 지나간다',async()=>{
 const standing={root:['admin',null],robot:['ai_customer',null],betty:[null,'beta']};
 const unlimited=createUnlimitedResolver({admin:{roleFor:async({subjectId})=>standing[subjectId]?.[0]??null},tierRepo:{tierFor:async({subjectId})=>standing[subjectId]?.[1]?{tier:standing[subjectId][1],expiresAt:null}:null},productId:PRODUCT});
 for(const [who,passes] of [['plain',false],['root',true],['robot',true],['betty',true]]){
  const handles={[who]:'fan_100','other-internal':'fan_101'};
  const toSubject=Object.fromEntries(Object.entries(handles).map(([subject,handle])=>[handle,subject]));
  const handleRepo={subjectForHandle:async({handle})=>toSubject[handle]||null,handlesFor:async({subjectIds})=>new Map(subjectIds.map(id=>[id,{handle:handles[id]}]).filter(([,value])=>value.handle))};
  const accounts=[who,'other-internal'].map((subject,i)=>({subject,trees:[{title:'tree '+i,moments:[{title:'a '+i,date:'2026-11-05',url:'',keywords:[]}]}]}));
  const data=await tagSetup({accounts,handleRepo,withFollows:true,unlimited});
  const follow=()=>call(data.handle,'PUT','/api/community/follows/fan_101',{account:who});
  for(let i=0;i<FOLLOW_LIMIT;i++)data.followRepo.seed({productId:PRODUCT,followerSubjectId:who,followeeSubjectId:'limit-'+i});
  const answer=await follow();
  if(passes)assert.deepEqual([answer.status,answer.body.following],[200,true],who+'는 한도를 지나간다');
  else assert.deepEqual([answer.status,answer.body.error.code],[429,'follow_limit_reached'],who+'는 한도에서 막힌다');
 }
});

test('#3001 팔로워 수·공개 목록: 공개 아이디만 보이고 차단·숨김·시험·제재·탈퇴는 빠지며 팔로우/취소 뒤 수가 맞는다',async()=>{
 const owner='owner-3001';
 const handles={[owner]:'person_owner',alpha:'alpha_fan',beta:'beta_fan',hidden:'hidden_fan',blocked:'blocked_fan',tester:'tester_fan',suspended:'suspended_fan',deleting:'deleting_fan',noHandle:'no_handle_fan',newfan:'new_fan'};
 const handleRepo={
  subjectForHandle:async({handle})=>Object.keys(handles).find(id=>handles[id]===handle)||null,
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles[id]&&id!=='noHandle').map(id=>[id,{handle:handles[id],email:id+'@example.test'}]))
 };
 const make=title=>({title,moments:[
  {title:title+' 1',date:'2026-11-05',url:'https://www.youtube.com/shorts/aaaaaaaaaaa',keywords:['가수:테스트']},
  {title:title+' 2',date:'2026-11-04',url:'',keywords:[]},
  {title:title+' 3',date:'2026-11-03',url:'',keywords:[]}
 ]});
 const d=await tagSetup({accounts:[{subject:owner,trees:[make('주인 공개 트리')]}],handleRepo,withFollows:true,testerSubjects:['tester']});
 for(const [id,at] of [['alpha','2026-11-01T00:00:00.000Z'],['beta','2026-11-02T00:00:00.000Z'],['hidden','2026-11-03T00:00:00.000Z'],['blocked','2026-11-04T00:00:00.000Z'],['tester','2026-11-05T00:00:00.000Z'],['suspended','2026-11-06T00:00:00.000Z'],['deleting','2026-11-07T00:00:00.000Z'],['noHandle','2026-11-08T00:00:00.000Z']])
  d.followRepo.seed({productId:PRODUCT,followerSubjectId:id,followeeSubjectId:owner,createdAt:at});
 await d.communityRepo.applySanction({productId:PRODUCT,subjectId:'suspended',kind:'suspend',endsAt:new Date(Date.now()+86400000).toISOString(),actorSubjectId:'admin'});
 d.communityRepo.setPendingDeletion({productId:PRODUCT,subjectId:'deleting'});
 await d.communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:owner,blockedSubjectId:'blocked'});
 await d.communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'viewer',blockedSubjectId:'beta'});
 await d.communityRepo.upsertViewerHide({productId:PRODUCT,subjectId:'viewer',kind:'owner',itemId:handles.hidden,title:handles.hidden,hiddenAt:CLOCK});
 const page=(account)=>call(d.handle,'GET','/api/public/people/'+handles[owner],{account});
 const guest=await page();
 assert.equal(guest.status,200);
 assert.equal(guest.body.person.followerCount,3,'공개 팔로워 수: alpha·beta·hidden만');
 assert.deepEqual(guest.body.person.followers,['hidden_fan','beta_fan','alpha_fan'],'최신순, 공개 아이디만');
 const text=JSON.stringify(guest.body);
 for(const secret of ['subjectId','@example.test','blocked_fan','tester_fan','suspended_fan','deleting_fan','no_handle_fan','"alpha"','"beta"'])assert.equal(text.includes(secret),false,secret+' 없음');
 const seenByViewer=await page('viewer');
 assert.equal(seenByViewer.body.person.followerCount,1,'보는 사람이 숨긴 주인과 차단한 사람은 뺀다');
 assert.deepEqual(seenByViewer.body.person.followers,['alpha_fan']);
 const put=(account)=>call(d.handle,'PUT','/api/community/follows/'+handles[owner],{account});
 const del=(account)=>call(d.handle,'DELETE','/api/community/follows/'+handles[owner],{account});
 assert.equal((await put('newfan')).status,200);
 const added=await page();
 assert.equal(added.body.person.followerCount,4,'팔로우하면 수가 늘어난다');
 assert.ok(added.body.person.followers.includes('new_fan'));
 assert.equal((await del('newfan')).status,200);
 const removed=await page();
 assert.equal(removed.body.person.followerCount,3,'취소하면 수가 줄어든다');
 assert.equal(removed.body.person.followers.includes('new_fan'),false);
});

test('#3001 봇 팔로우: 공개 트리 없는 봇도 팔로우·취소하고 맞팔로우·남의 팔로우 변경은 없다',async()=>{
 const bot='bot-3001',fan='fan-3001',other='other-3001';
 const handles={[bot]:'friend_bot',[fan]:'fan_actor',[other]:'other_actor'};
 const handleRepo={
  subjectForHandle:async({handle})=>Object.keys(handles).find(id=>handles[id]===handle)||null,
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id]}]))
 };
 const d=await tagSetup({accounts:[],handleRepo,withFollows:true,aiSubjects:[bot]});
 d.communityRepo.roleFor=async({subjectId})=>subjectId===bot?'ai_customer':null;
 const page=()=>call(d.handle,'GET','/api/public/people/'+handles[bot]);
 const guest=await page();
 assert.equal(guest.status,200,'봇은 공개 트리가 없어도 프로필을 연다');
 assert.equal(guest.body.person.aiTester,true);
 assert.deepEqual([guest.body.person.treeCount,guest.body.person.followerCount,guest.body.person.followers],[0,0,[]]);
 const follow=(account,extra={})=>call(d.handle,'PUT','/api/community/follows/'+handles[bot],{account,...extra});
 const unfollow=(account,extra={})=>call(d.handle,'DELETE','/api/community/follows/'+handles[bot],{account,...extra});
 assert.equal((await follow(fan)).status,200);
 assert.equal((await follow(fan)).body.following,true);
 assert.equal(await d.followRepo.isFollowing({productId:PRODUCT,followerSubjectId:bot,followeeSubjectId:fan}),false,'봇은 맞팔로우하지 않는다');
 const after=await page();
 assert.deepEqual([after.body.person.followerCount,after.body.person.followers],[1,['fan_actor']]);
 assert.equal((await follow(other,{body:{followerSubjectId:fan}})).status,200);
 assert.equal(await d.followRepo.isFollowing({productId:PRODUCT,followerSubjectId:fan,followeeSubjectId:bot}),true);
 assert.equal((await unfollow(other,{body:{followerSubjectId:fan}})).status,200);
 assert.equal(await d.followRepo.isFollowing({productId:PRODUCT,followerSubjectId:fan,followeeSubjectId:bot}),true,'남의 팔로우를 대신 끊지 못한다');
 assert.equal(await d.followRepo.isFollowing({productId:PRODUCT,followerSubjectId:other,followeeSubjectId:bot}),false);
 assert.deepEqual((await page()).body.person.followers,['fan_actor']);
 assert.equal((await unfollow(fan)).body.following,false);
 assert.deepEqual([(await page()).body.person.followerCount,(await page()).body.person.followers],[0,[]]);
});

const hiddenTreeReplies=[
 ['개인 가림',({service},parent,reply)=>service.setViewerHide('bob','comment',reply.id)],
 ['관리자가 원댓글을 가림',({communityRepo},parent)=>communityRepo.deleteComment({productId:PRODUCT,commentId:parent.id,subjectId:'admin',admin:true})],
 ['원댓글 작성자가 나를 차단',({communityRepo})=>communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'dave',blockedSubjectId:'bob'})],
 ['내가 원댓글 작성자를 차단',({communityRepo})=>communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'bob',blockedSubjectId:'dave'})]
];
for(const [label,hide] of hiddenTreeReplies){
 test(`#3349 보이지 않는 답글로 작성자를 차단할 수 없다: ${label}`,async()=>{
  const d=await setup({withFollows:true});
  const {service,handle,communityRepo,followRepo}=d;
  const shareId='s'.repeat(24);
  const parent=await service.comment('dave',shareId,'원댓글','원댓글');
  const reply=await service.comment('carol',shareId,'차단 대상 답글','답글',parent.id);
  const visible=async()=>{
   const result=await call(handle,'GET',`/api/community/shares/${shareId}/comments`,{account:'bob'});
   assert.equal(result.status,200);
   return result.body.comments.some(row=>row.id===reply.id&&row.body===reply.body);
  };
  assert.equal(await visible(),true);
  await hide(d,parent,reply);
  assert.equal(await visible(),false);
  const pair=[['bob','carol'],['carol','bob']].map(([followerSubjectId,followeeSubjectId])=>({productId:PRODUCT,followerSubjectId,followeeSubjectId}));
  for(const edge of pair)followRepo.seed(edge);
  const follows=()=>Promise.all(pair.map(edge=>followRepo.isFollowing(edge)));
  assert.deepEqual(await follows(),[true,true]);
  const blocks=communityRepo.inspect().blocks;
  const block=id=>call(handle,'POST',`/api/community/comments/${id}/block`,{account:'bob'});
  const missing=await block('missing-comment');
  assert.equal(missing.status,404);
  assert.deepEqual(missing.body,{error:{code:'comment_not_found',message:'댓글을 찾을 수 없어요.'}});
  const denied=await block(reply.id);
  assert.deepEqual([denied,communityRepo.inspect().blocks,await follows()],[missing,blocks,[true,true]]);
 });
}

for(const [label,hide] of [
 ...hiddenTreeReplies,
 ['원댓글 개인 가림',({service},parent)=>service.setViewerHide('bob','comment',parent.id)],
 ['원댓글 작성자 정지',({communityRepo})=>communityRepo.applySanction({productId:PRODUCT,subjectId:'dave',kind:'suspend',actorSubjectId:'admin',endsAt:'2026-12-01T00:00:00.000Z'})],
 ['트리 주인이 나를 차단',({communityRepo})=>communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'alice',blockedSubjectId:'bob'})],
 ['답글 작성자도 나를 차단',({communityRepo})=>communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'carol',blockedSubjectId:'bob'})],
 ['공유 취소',({shareRepo,shareId})=>shareRepo.revoke({productId:PRODUCT,subjectId:'alice',shareId})],
 ['공유 가림',({communityRepo,shareId})=>communityRepo.setShareHidden({productId:PRODUCT,shareId,actorSubjectId:'admin',hidden:true})],
 ['트리 비공개',d=>{d.visibility='private';}]
]){
 test(`#3349 트리 재차단은 내가 작성자를 차단한 것 외에 답글이 보이지 않는 이유가 있으면 거절한다: ${label}`,async t=>{
  const {communityRepo,shareRepo,workspaceRepo,followRepo}=await setup({withFollows:true});
  const shareId='s'.repeat(24);
  const visibilityRepo={get:async()=>({visibility:state.visibility})};
  const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,followRepo,visibilityRepo,productId:PRODUCT,now:()=>Date.parse(CLOCK)});
  const state={service,communityRepo,shareRepo,shareId,visibility:'public'};
  const handle=createCommunityHandler({service,productId:PRODUCT,authenticate:async request=>principal(request.headers.account)});
  const parent=await service.comment('dave',shareId,'원댓글','원댓글');
  const reply=await service.comment('carol',shareId,'다른 답글','답글',parent.id);
  const other=await service.comment('carol',shareId,'먼저 차단할 댓글','댓글');
  const block=id=>call(handle,'POST',`/api/community/comments/${id}/block`,{account:'bob'});
  const first=await block(other.id);
  assert.equal(first.status,200);
  assert.deepEqual(first.body,{blocked:true});
  assert.deepEqual(await block(reply.id),first);
  const missing=await block('missing-comment');
  assert.equal(missing.status,404);
  assert.deepEqual(missing.body,{error:{code:'comment_not_found',message:'댓글을 찾을 수 없어요.'}});
  const report=await call(handle,'POST',`/api/community/shares/${shareId}/comments/${reply.id}/report`,{account:'bob',key:'report-3349',body:{reason:'신고'}});
  assert.deepEqual(report,missing,'직접 차단한 작성자의 답글은 신고할 수 없다');
  await hide(state,parent,reply);
  const before=communityRepo.inspect();
  const write=t.mock.method(communityRepo,'blockOwner');
  assert.deepEqual(await block(reply.id),missing);
  assert.equal(write.mock.callCount(),0);
  assert.deepEqual(communityRepo.inspect(),before);
 });
}

test('공개 트리가 없는 글쓴이와 별명만 있는 사람을 차단하고 같은 목록에서 푼다',async()=>{
 const handles={alice:'alice_fan',bob:'quiet_bob',carol:'only_carol',admin:'admin_fan',bot:'bot_fan',rival:'rival_fan'};
 const handleRepo={
  async handlesFor({subjectIds}){const map=new Map();for(const id of subjectIds)if(handles[id])map.set(id,{handle:handles[id]});return map;},
  async subjectForHandle({handle}){return Object.keys(handles).find(id=>handles[id]===handle)||null;}
 };
 const admin={roleFor:async({subjectId})=>subjectId==='admin'?'admin':subjectId==='bot'?'ai_customer':subjectId==='tester'?'tester':null};
 const {handle,communityRepo,followRepo,tree}=await setup({handleRepo,admin,withFollows:true});
 followRepo.seed({productId:PRODUCT,followerSubjectId:'alice',followeeSubjectId:'bob',createdAt:CLOCK});
 followRepo.seed({productId:PRODUCT,followerSubjectId:'bob',followeeSubjectId:'alice',createdAt:CLOCK});
 followRepo.seed({productId:PRODUCT,followerSubjectId:'alice',followeeSubjectId:'carol',createdAt:CLOCK});
 followRepo.seed({productId:PRODUCT,followerSubjectId:'carol',followeeSubjectId:'alice',createdAt:CLOCK});
 followRepo.seed({productId:PRODUCT,followerSubjectId:'alice',followeeSubjectId:'rival',createdAt:CLOCK});
 followRepo.seed({productId:PRODUCT,followerSubjectId:'rival',followeeSubjectId:'alice',createdAt:CLOCK});
 const shareId='s'.repeat(24);
 const momentId=tree.moments[0].id;
 const write=(account,key,body='댓글만 답니다')=>call(handle,'POST',`/api/community/shares/${shareId}/comments`,{account,key,body:{body}});
 const blockComment=(account,id)=>call(handle,'POST',`/api/community/comments/${id}/block`,{account});
 const blockPerson=(account,name)=>call(handle,'POST',`/api/community/people/${name}/block`,{account});
 const sameMissing=async response=>{
  assert.equal(response.status,404);
  assert.equal(response.body.error.code,'comment_not_found');
  assert.equal(JSON.stringify(response.body).includes('subjectId'),false);
 };
 assert.equal((await blockComment(undefined,'missing-comment')).status,401);
 assert.equal((await blockPerson(undefined,'only_carol')).status,401);
 const bob=await write('bob','block-any-bob-0001');
 const dave=await write('dave','block-any-dave-0001');
 const mine=await write('alice','block-any-self-0001');
 const staff=await write('admin','block-any-admin-001');
 assert.equal(bob.status,201);
 const hidden=await write('eve','block-any-hide-0001');
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${hidden.body.comment.id}`,{account:'admin'})).status,200);
 const gone=await write('gone','block-any-gone-0001');
 await communityRepo.applySanction({productId:PRODUCT,subjectId:'gone',kind:'suspend',endsAt:'2026-12-01T00:00:00.000Z',actorSubjectId:'admin'});
 const leaving=await write('leaving','block-any-leave-001');
 communityRepo.setPendingDeletion({productId:PRODUCT,subjectId:'leaving',pending:true});
 await communityRepo.createMomentComment({productId:PRODUCT,commentId:'moment-bob-comment',shareId,momentId,subjectId:'bob',body:'순간 댓글',clientKey:'moment-bob-comment'});
 await communityRepo.createMomentComment({productId:PRODUCT,commentId:'moment-tester',shareId,momentId,subjectId:'tester',body:'시험 댓글',clientKey:'moment-tester'});
 await communityRepo.setAiReactionSettings({productId:PRODUCT,subjectId:'alice',receiveAi:true,scope:'no_comments'});
 await communityRepo.createMomentComment({productId:PRODUCT,commentId:'moment-bot',shareId,momentId,subjectId:'bot',body:'봇 댓글',clientKey:'moment-bot'});
 await sameMissing(await blockComment('alice','missing-comment'));
 await sameMissing(await blockComment('alice',hidden.body.comment.id));
 await sameMissing(await blockComment('alice',gone.body.comment.id));
 await sameMissing(await blockComment('alice',leaving.body.comment.id));
 await sameMissing(await blockComment('alice','moment-tester'));
 await sameMissing(await blockComment('alice','moment-bot'));
 const self=await blockComment('alice',mine.body.comment.id);
 assert.equal(self.status,400);
 assert.equal(self.body.error.code,'cannot_block_self');
 const blockedBob=await blockComment('alice',bob.body.comment.id);
 assert.equal(blockedBob.status,200);
 assert.deepEqual(blockedBob.body,{blocked:true});
 assert.equal(JSON.stringify(blockedBob.body).includes('bob'),false);
 assert.deepEqual(await blockComment('alice',bob.body.comment.id),blockedBob,'같은 트리 댓글로 다시 차단해도 응답은 같다');
 assert.deepEqual((await blockComment('alice','moment-bob-comment')).body,{blocked:true},'이미 막은 글쓴이는 다시 눌러도 같다');
 const blockedStaff=await blockComment('alice',staff.body.comment.id);
 assert.equal(blockedStaff.status,200,'운영자 글쓴이도 지금 차단과 같이 막힌다');
 assert.deepEqual(blockedStaff.body,{blocked:true});
 const blockedDave=await blockComment('alice',dave.body.comment.id);
 assert.deepEqual(blockedDave.body,{blocked:true});
 await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'rival',blockedSubjectId:'alice'});
 const personMissing=async name=>{
  const response=await blockPerson('alice',name);
  assert.equal(response.status,404,name);
  assert.equal(response.body.error.code,'person_not_found');
  assert.deepEqual(response.body,{error:{code:'person_not_found',message:'없는 페이지예요.'}});
 };
 await personMissing('nobody_here');
 await personMissing('no');
 await personMissing('rival_fan');
 const selfPerson=await blockPerson('alice','alice_fan');
 assert.equal(selfPerson.status,400);
 assert.equal(selfPerson.body.error.code,'cannot_block_self');
 const seen=await call(handle,'GET','/api/public/people/only_carol',{account:'alice'});
 assert.equal(seen.status,200,JSON.stringify(seen.body));
 const blockedCarol=await blockPerson('alice','only_carol');
 assert.deepEqual(blockedCarol.body,{blocked:true});
 assert.deepEqual((await blockPerson('alice','only_carol')).body,{blocked:true});
 assert.equal(await followRepo.isFollowing({productId:PRODUCT,followerSubjectId:'alice',followeeSubjectId:'carol'}),false);
 assert.equal(await followRepo.isFollowing({productId:PRODUCT,followerSubjectId:'carol',followeeSubjectId:'alice'}),false);
 assert.equal(await followRepo.isFollowing({productId:PRODUCT,followerSubjectId:'alice',followeeSubjectId:'bob'}),false,'댓글 차단도 팔로우를 지운다');
 assert.equal(await followRepo.isFollowing({productId:PRODUCT,followerSubjectId:'bob',followeeSubjectId:'alice'}),false,'상대의 팔로우도 지운다');
 const listed=await call(handle,'GET','/api/community/me/blocks',{account:'alice'});
 assert.deepEqual(listed.body.items.filter(item=>item.handle).map(item=>item.handle).sort(),['admin_fan','only_carol','quiet_bob']);
 const daveRow=listed.body.items.find(item=>item.unnamed===true);
 assert.equal(daveRow.unnamed,true);
 assert.match(daveRow.ref,/^[0-9a-f]{64}$/);
 assert.equal(Object.hasOwn(daveRow,'handle'),false);
 const listedText=JSON.stringify(listed.body);
 for(const secret of ['"dave"','subjectId','@'])assert.equal(listedText.includes(secret),false,secret);
 const notMine=await call(handle,'DELETE','/api/community/me/blocks/'+daveRow.ref,{account:'bob'});
 const wrong=await call(handle,'DELETE','/api/community/me/blocks/'+'ab'.repeat(32),{account:'alice'});
 assert.equal(notMine.status,404);
 assert.deepEqual(notMine.body,wrong.body);
 assert.equal(notMine.body.error.code,'owner_not_found');
 assert.equal((await communityRepo.deleteComment({productId:PRODUCT,commentId:dave.body.comment.id,subjectId:'dave'})).status,'deleted');
 await communityRepo.applySanction({productId:PRODUCT,subjectId:'bob',kind:'suspend',endsAt:'2026-12-01T00:00:00.000Z',actorSubjectId:'admin'});
 communityRepo.setPendingDeletion({productId:PRODUCT,subjectId:'carol',pending:true});
 const still=await call(handle,'GET','/api/community/me/blocks',{account:'alice'});
 assert.deepEqual(still.body.items.filter(item=>item.handle).map(item=>item.handle).sort(),['admin_fan','only_carol','quiet_bob']);
 assert.equal(still.body.items.some(item=>item.ref===daveRow.ref),true,'댓글을 숨기고 상대가 정지·탈퇴 대기여도 목록에 남는다');
 handles.bob='bob_next';
 const renamed=await call(handle,'GET','/api/community/me/blocks',{account:'alice'});
 assert.equal(renamed.body.items.some(item=>item.handle==='quiet_bob'),false);
 assert.equal(renamed.body.items.some(item=>item.handle==='bob_next'),true);
 assert.equal((await call(handle,'DELETE','/api/community/me/blocks/quiet_bob',{account:'alice'})).status,404);
 handles.dave='new_dave';
 const namedLater=await call(handle,'GET','/api/community/me/blocks',{account:'alice'});
 assert.equal(namedLater.body.items.some(item=>item.handle==='new_dave'),true);
 assert.equal(namedLater.body.items.some(item=>item.unnamed),false,'별명이 생기면 이름 없는 표시는 빠진다');
 const freedDave=await call(handle,'DELETE','/api/community/me/blocks/'+daveRow.ref,{account:'alice'});
 assert.deepEqual(freedDave.body,{blocked:false});
 assert.equal(await communityRepo.isBlocked({productId:PRODUCT,blockerSubjectId:'alice',blockedSubjectId:'dave'}),false,'별명을 만든 뒤에도 예전에 받은 열쇠로 풀린다');
 const freed=await call(handle,'DELETE','/api/community/me/blocks/only_carol',{account:'alice'});
 assert.deepEqual(freed.body,{blocked:false});
 assert.equal(await followRepo.isFollowing({productId:PRODUCT,followerSubjectId:'alice',followeeSubjectId:'carol'}),false,'풀어도 팔로우는 돌아오지 않는다');
 assert.deepEqual((await call(handle,'GET','/api/community/me/blocks',{account:'alice'})).body.items.map(item=>item.handle).sort(),['admin_fan','bob_next']);
 assert.equal((await call(handle,'DELETE','/api/community/me/blocks/bob_next',{account:'alice'})).body.blocked,false);
});

test('댓글 차단과 별명 차단은 지금 차단과 같은 쓰기 횟수 제한을 쓴다',async()=>{
 const handles={alice:'alice_fan',bob:'quiet_bob'};
 const handleRepo={
  async handlesFor({subjectIds}){return new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id]}]));},
  async subjectForHandle({handle}){return Object.keys(handles).find(id=>handles[id]===handle)||null;}
 };
 const {handle,shareRepo}=await setup({handleRepo,rateLimiter:createRateLimiter({now:()=>Date.UTC(2026,10,1)})});
 const shareId='s'.repeat(24);
 const otherId='b'.repeat(24);
 await shareRepo.create({productId:PRODUCT,shareId:otherId,subjectId:'bob',treeId:'tree-bob',entryMomentId:'m',view:'book',momentCount:3});
 const made=await call(handle,'POST',`/api/community/shares/${shareId}/comments`,{account:'bob',key:'block-rate-0001',body:{body:'댓글'}});
 assert.equal(made.status,201);
 const block=()=>call(handle,'POST',`/api/community/comments/${made.body.comment.id}/block`,{account:'alice'});
 for(let n=0;n<29;n+=1)assert.equal((await block()).status,200);
 assert.equal((await call(handle,'POST',`/api/community/shares/${otherId}/block`,{account:'alice'})).status,200,'공유 주소 차단과 횟수를 같이 센다');
 const limited=await block();
 assert.equal(limited.status,429);
 assert.equal(limited.body.error.code,'rate_limited');
});

test('#3115 tag-moments: 보는 사람이 가린 트리·순간·사람은 다른 러비 목록에서 빠진다',async()=>{
 const song=v=>'노래:'+v;
 const handles={s1:'fan_a',s2:'fan_b',s3:'fan_c',s4:'fan_d'};
 const handleRepo={
  subjectForHandle:async({handle})=>Object.keys(handles).find(id=>handles[id]===handle)||null,
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id]}]))
 };
 const data=await tagSetup({
  accounts:[
   {subject:'s1',trees:[{title:'가린 트리',moments:[{title:'가린 트리 순간',date:'2026-11-05',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s2',trees:[{title:'가린 순간 트리',moments:[{title:'가린 순간',date:'2026-11-04',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s3',trees:[{title:'가린 사람 트리',moments:[{title:'가린 사람 순간',date:'2026-11-03',url:TAG_URL,keywords:[song('Super Shy')]}]}]},
   {subject:'s4',trees:[{title:'남는 트리',moments:[{title:'남는 순간',date:'2026-11-02',url:TAG_URL,keywords:[song('Super Shy')]}]}]}
  ],
  handleRepo
 });
 const hiddenTree=data.shareRows.find(row=>row.subjectId==='s1');
 const stored=await data.workspaceRepo.load({productId:PRODUCT,subjectId:'s2'});
 const hiddenMomentId=stored.doc.trees[0].moments[0].id;
 await data.communityRepo.upsertViewerHide({productId:PRODUCT,subjectId:'viewer',kind:'tree',itemId:hiddenTree.shareId,title:'',hiddenAt:CLOCK});
 await data.communityRepo.upsertViewerHide({productId:PRODUCT,subjectId:'viewer',kind:'moment',itemId:hiddenMomentId,title:'',hiddenAt:CLOCK});
 await data.communityRepo.upsertViewerHide({productId:PRODUCT,subjectId:'viewer',kind:'owner',itemId:'fan_c',title:'',hiddenAt:CLOCK});
 const res=await tagCall(data.handle,'노래:Super Shy','viewer');
 assert.equal(res.status,200);
 assert.deepEqual(res.body.items.map(item=>item.title),['남는 순간'],'가린 트리·순간·사람만 빠지고 남는 다른 러비 순간은 남는다');
});

test('#3376 트리 댓글도 초를 글과 따로 저장하고 0 이상의 수만 받는다',async()=>{
 const {handle,communityRepo}=await setup(),shareId='s'.repeat(24),path=`/api/community/shares/${shareId}/comments`;
 const write=(body,key,account='bob')=>call(handle,'POST',path,{account,key,body});
 const made=await write({body:'트리 댓글의 초',sec:7.25},'tree-sec-0001');
 assert.equal(made.status,201);assert.equal(made.body.comment.body,'트리 댓글의 초');assert.equal(made.body.comment.sec,7.25);
 assert.equal(communityRepo.inspect().comments.find(c=>c.id===made.body.comment.id).sec,7.25);
 for(const [i,bad] of [[-1],['7'],[false]].entries()){
  const res=await write({body:'잘못된 초',sec:bad},'tree-sec-bad-'+i);
  assert.equal(res.status,400);assert.equal(res.body.error.code,'comment_sec_invalid');
 }
 const replay=await write({body:'다른 글',sec:99},'tree-sec-0001');
 assert.equal(replay.body.comment.id,made.body.comment.id);assert.equal(replay.body.comment.body,'트리 댓글의 초');assert.equal(replay.body.comment.sec,7.25);
 assert.equal(communityRepo.inspect().comments.filter(c=>c.body==='트리 댓글의 초').length,1);
 const edited=await call(handle,'PATCH','/api/community/comments/'+made.body.comment.id,{account:'bob',body:{body:'고친 트리 댓글'}});
 assert.equal(edited.status,200);assert.equal(edited.body.comment.body,'고친 트리 댓글');assert.equal(edited.body.comment.sec,7.25);
 const reply=await write({body:'트리 답글',parentId:made.body.comment.id},'tree-sec-reply');
 assert.equal(reply.status,201);assert.equal(reply.body.comment.parentId,made.body.comment.id);assert.equal(reply.body.comment.sec,null);
});
