import {createMyNewsRepo} from '../server/db/my-news-postgres.js';
import {createRateLimiter} from '../server/rate-limit.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree,addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryTreeVisibilityRepo} from '../server/testing/memory-tree-visibility-repo.js';
import {createMyNewsHandler,createMyNewsService} from '../server/my-news-service.js';
import {createMomentCommunityHandler,createMomentCommunityService} from '../server/moment-community-service.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {ApiError} from '../server/errors.js';

const PRODUCT='lovetree-test',principal=subjectId=>({productId:PRODUCT,subjectId});
const PHOTO='https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
const SHARE='s'.repeat(24);
const myNewsPath='/api/community/my-news';
const unreadPath='/api/community/my-news/unread-count';
const treeCountsPath='/api/community/my-news/tree-counts';
const momentPath=(momentId,suffix='')=>`/api/community/shares/${SHARE}/moments/${momentId}${suffix}`;
const treeActionPath=(action)=>`/api/community/shares/${SHARE}/${action}`;

// #1098 3단계 시험 — 내 소식(목록·안 읽은 수·읽음 표시) 서버 규칙. 화면은 이번에 다루지 않는다.
// 묶음은 한국 날짜(KST) 기준 하루 단위다 — 11-21 19시(KST)와 11-22 05시(KST)는 다른 줄이다.
let clockMs=Date.UTC(2026,10,1);
const at=(y,m,d,h=0,mi=0)=>Date.UTC(y,m,d,h,mi);
async function setup({roles={},handleRepo=null}={}){
 clockMs=at(2026,10,21,10); // 2026-11-21 10:00Z = KST 11-21 19:00
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 let tree=createTree({subject:'윤슬',title:'첫 무대',note:'다시 보고 싶은 빛',emotion:'설렘',date:'2026-11-01',url:PHOTO},'2026-11-01T00:00:00.000Z');
 tree=addMoment(tree,{type:'note',note:'이어지는 순간'},tree.moments[0].id,'2026-11-01T00:00:00.000Z');
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
 const shareRepo=createMemoryShareRepo();
 const share=await shareRepo.create({productId:PRODUCT,shareId:SHARE,subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 const visibilityRepo=createMemoryTreeVisibilityRepo();
 await visibilityRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,visibility:'public'}); // #1813: 공유한 트리는 공개 행이 있어야 보인다
 const roleFor=async ({subjectId})=>roles[subjectId]??null;
 const communityRepo=createMemoryCommunityRepo({now:()=>new Date(clockMs).toISOString(),roleFor,isPrivateTree:visibilityRepo.isPrivate});
 communityRepo.seedShares([share]);
 const adminStub={roleFor};
 let id=0;
 const makeId=()=>String(++id).padStart(24,'c');
 const rateLimiter=createRateLimiter({now:()=>clockMs});
 const momentService=createMomentCommunityService({rateLimiter,communityRepo,shareRepo,workspaceRepo,visibilityRepo,productId:PRODUCT,admin:adminStub,makeId,now:()=>clockMs});
 const treeService=createCommunityService({rateLimiter,communityRepo,shareRepo,workspaceRepo,visibilityRepo,stageVoteRepo:{resolveMoment:async input=>({stageId:'stub',...input})},productId:PRODUCT,admin:adminStub,makeId,now:()=>clockMs});
 const newsService=createMyNewsService({communityRepo,workspaceRepo,productId:PRODUCT,now:()=>clockMs,shareRepo,handleRepo});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 // 폴백 사슬: 내 소식 → 순간 → 트리 커뮤니티(운영과 같은 조립 — index.js와 같은 순서다).
 const momentHandle=createMomentCommunityHandler({authenticate,service:momentService,productId:PRODUCT,
  fallback:createCommunityHandler({authenticate,service:treeService,productId:PRODUCT})});
 const handle=createMyNewsHandler({authenticate,service:newsService,productId:PRODUCT,fallback:momentHandle});
 return {tree,communityRepo,shareRepo,visibilityRepo,workspace,handle,newsService};
}
const call=(handle,method,path,{body,account,key,query}={})=>handle({method,path,query:new URLSearchParams(query||''),headers:{...(account?{account}:{}),...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},body:body?JSON.stringify(body):''});

test('#2547: 내 소식은 한 번에 찾아 줄마다 서로 다른 공개 아이디 최대 셋과 나머지 사람 수만 보낸다',async()=>{
 const batch=[];
 const handles={one:'fan_one',two:'fan_two',three:'fan_three',four:'fan_four',five:'fan_five'};
 const handleRepo={handlesFor:async({subjectIds})=>{batch.push([...subjectIds].sort());return new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id],email:'private@example.test',displayName:'비공개 이름'}]));}};
 const {tree,communityRepo,handle}=await setup({handleRepo,roles:{testActor:'tester'}});
 const momentId=tree.moments[0].id;
 for(const [i,actor] of ['gone','one','two','three','four','five','five','testActor','alice','blocked'].entries()){
  clockMs+=60000;
  await communityRepo.createMomentComment({productId:PRODUCT,shareId:SHARE,momentId,subjectId:actor,commentId:`legacy-${i}`,clientKey:`legacy-${i}`,body:'기존 댓글'});
 }
 await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'blocked',blockedSubjectId:'alice'});
 await communityRepo.setFavorite({productId:PRODUCT,shareId:SHARE,subjectId:'two',enabled:true});
 const result=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.equal(result.status,200);
 const comment=result.body.lines.find(row=>row.kind==='comment');
 assert.equal(comment.count,7);
 assert.deepEqual(comment.actorHandles,['fan_five','fan_four','fan_three']);
 assert.equal(comment.otherActorCount,3,'중복 댓글은 한 사람으로, 아이디 없는 사람은 나머지로 센다');
 assert.deepEqual(result.body.lines.find(row=>row.kind==='favorite').actorHandles,['fan_two']);
 assert.deepEqual(batch,[['five','four','gone','one','three','two']]);
 assert.doesNotMatch(JSON.stringify(result.body),/subjectId|actorSubjectIds|private@example|비공개 이름|alice|blocked|testActor/);
});

test('내 소식은 하루(KST)·종류·대상으로 묶여 한 줄이 된다 — 같은 순간의 ♡ 여러 개도 한 줄',async()=>{
 const {handle,communityRepo,tree}=await setup();
 const own=tree.moments[0].id,second=tree.moments[1].id;
 // 같은 날(11-21 KST) 같은 순간에 ♡ 3개 — 한 줄이다.
 for(const who of ['bob','anna','carol'])assert.equal((await call(handle,'PUT',momentPath(own,'/reaction'),{account:who})).status,200);
 // 같은 날 트리에 담기·♡, 순간에 댓글 — 각각 별개의 줄이다.
 await communityRepo.setFavorite({productId:PRODUCT,shareId:SHARE,subjectId:'bob',enabled:true});
 await communityRepo.setReaction({productId:PRODUCT,shareId:SHARE,subjectId:'anna',enabled:true,kind:'heart'});
 clockMs=at(2026,10,21,10,30);
 const comment=await call(handle,'POST',momentPath(own,'/comments'),{account:'bob',key:'news-key-0001',body:{body:'소식이 될 댓글'}});
 assert.equal(comment.status,201);
 // 다음 날(11-22 KST) 같은 순간의 ♡는 새 줄이다 — 하루 묶음이므로 섞이지 않는다.
 clockMs=at(2026,10,21,20); // KST 11-22 05:00
 assert.equal((await call(handle,'PUT',momentPath(own,'/reaction'),{account:'dave'})).status,200);
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.equal(list.status,200);
 const lines=list.body.lines;
 assert.equal(lines.length,5,'줄은 다섯 — 순간♡(22일)·댓글·담기·순간♡(21일 3개)·트리♡');
 assert.deepEqual(lines.map(line=>[line.kind,line.targetKind,line.count]),[
  ['heart','moment',1],['comment','moment',1],['favorite','tree',1],['heart','moment',3],['heart','tree',1]
 ]);
 assert.equal(lines[0].day,'2026-11-22','KST 05:00은 다음 날이다');
 assert.equal(lines[3].day,'2026-11-21');
 assert.equal(lines[3].momentId,own);
 assert.equal(lines[1].lastBody,'소식이 될 댓글','댓글 줄에는 가장 최근 본문이 함께 온다');
 assert.equal(lines[2].momentId,'','트리 줄에는 순간이 없다');
 assert.equal(lines[0].treeId,tree.id,'어느 트리의 소식인지 treeId 가 함께 온다');
 assert.ok(lines.every(line=>line.aiCount===0),'사람 것만 있으면 aiCount 는 0이다');
 assert.ok(list.body.lastReadAt,'목록을 열면 읽은 시각이 내려온다');
});

test('목록을 열면 그 시점까지 읽음 — 안 읽은 수는 0이 되고, 새 소식이 생기면 다시 센다',async()=>{
 const {handle,tree,newsService}=await setup();
 const own=tree.moments[0].id,second=tree.moments[1].id;
 // 두 줄 분량: m0의 ♡ 한 줄(두 사람), m1의 ♡ 한 줄.
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'bob'});
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'anna'});
 await call(handle,'PUT',momentPath(second,'/reaction'),{account:'carol'});
 const before=await call(handle,'GET',unreadPath,{account:'alice'});
 assert.equal(before.status,200);
 assert.equal(before.body.unreadCount,2,'안 읽은 줄 수 — 묶음 단위다');
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.equal(list.status,200);
 assert.equal(list.body.lines.length,2);
 const after=await call(handle,'GET',unreadPath,{account:'alice'});
 assert.equal(after.body.unreadCount,0,'목록을 열었으므로 0이다');
 // 읽은 뒤 같은 줄에 새 소식이 쌓이면 그 줄은 다시 안 읽은 것이다.
 clockMs+=60*60*1000;
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'erin'});
 const again=await call(handle,'GET',unreadPath,{account:'alice'});
 assert.equal(again.body.unreadCount,1,'새 일이 생긴 줄 하나만 다시 센다');
 const secondRead=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.equal(secondRead.body.lines.length,2,'목록은 읽었든 아니든 전체 줄을 내려준다');
 assert.ok(String(secondRead.body.lastReadAt)>String(list.body.lastReadAt),'읽은 시각은 앞으로만 간다');
 // 읽음 표시는 안 읽은 수를 볼 때 일어나지 않는다(점은 사라지지 않는다).
 const fresh=await setup();
 assert.equal((await call(fresh.handle,'GET',unreadPath,{account:'alice'})).body.unreadCount,0,'소식이 없으면 0이다');
 assert.equal((await call(fresh.handle,'GET',unreadPath,{account:'alice'})).body.unreadCount,0,'보는 것만으로는 읽음이 아니다');
});

test('#2711 트리별 새 반응 집계 — 종류별 사건 수, 내 소식 줄 합계와 같고, 읽으면 0',async()=>{
 const {handle,tree,communityRepo}=await setup();
 const own=tree.moments[0].id;
 for(const who of ['bob','anna','carol'])assert.equal((await call(handle,'PUT',momentPath(own,'/reaction'),{account:who})).status,200);
 await communityRepo.setReaction({productId:PRODUCT,shareId:SHARE,subjectId:'dave',enabled:true,kind:'heart'});
 assert.equal((await call(handle,'POST',momentPath(own,'/comments'),{account:'bob',key:'counts-key-0001',body:{body:'새 댓글'}})).status,201);
 await communityRepo.setFavorite({productId:PRODUCT,shareId:SHARE,subjectId:'erin',enabled:true});
 const counts=await call(handle,'POST',treeCountsPath,{account:'alice',body:{}});
 assert.equal(counts.status,200,JSON.stringify(counts.body));
 assert.deepEqual(counts.body.trees[tree.id],{heart:4,comment:1,favorite:1},'마음·댓글·담기 사건 수(트리 반응 포함)');
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 const lineTotal=list.body.lines.filter(line=>line.treeId===tree.id).reduce((sum,line)=>sum+line.count,0);
 assert.equal(lineTotal,6,'내 소식 줄의 수 합계와 같은 사건 총수다');
 const after=await call(handle,'POST',treeCountsPath,{account:'alice',body:{}});
 assert.equal(after.body.trees[tree.id],undefined,'목록을 열어 전역으로 읽으면 그 트리도 0이다');
 clockMs+=60*60*1000;
 assert.equal((await call(handle,'PUT',momentPath(own,'/reaction'),{account:'frank'})).status,200);
 const fresh=await call(handle,'POST',treeCountsPath,{account:'alice',body:{}});
 assert.deepEqual(fresh.body.trees[tree.id],{heart:1,comment:0,favorite:0},'읽은 뒤 새 반응만 다시 센다');
 const seen=await call(handle,'POST',treeCountsPath,{account:'alice',body:{cutoffs:{[tree.id]:new Date(clockMs+60000).toISOString()}}});
 assert.equal(seen.body.trees[tree.id],undefined,'서재에서 그 트리를 연 시각 이후로는 0이다');
 assert.equal((await call(handle,'POST',treeCountsPath,{body:{}})).status,401,'로그인이 없으면 집계하지 않는다');
});

test('시험 계정이 남긴 ♡·댓글·담기는 소식과 안 읽은 수에서 빠진다',async()=>{
 const {handle,communityRepo,tree}=await setup({roles:{tester:'tester'}});
 const own=tree.moments[0].id;
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'tester'});
 await call(handle,'POST',momentPath(own,'/comments'),{account:'tester',key:'tester-key-0001',body:{body:'시험 계정 댓글'}});
 await communityRepo.setReaction({productId:PRODUCT,shareId:SHARE,subjectId:'tester',enabled:true,kind:'heart'});
 await communityRepo.setFavorite({productId:PRODUCT,shareId:SHARE,subjectId:'tester',enabled:true});
 assert.equal((await call(handle,'GET',unreadPath,{account:'alice'})).body.unreadCount,0,'시험 계정만 남겼으면 소식이 아니다');
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'bob'});
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.equal(list.body.lines.length,1,'사람 것이 한 줄만 남는다');
 assert.equal(list.body.lines[0].kind,'heart');
 assert.equal(list.body.lines[0].count,1,'시험 계정의 ♡는 줄의 수에도 섞이지 않는다');
});

test('내가 내 트리에 남긴 ♡·댓글·담기는 소식이 아니다',async()=>{
 const {handle,communityRepo,tree}=await setup();
 const own=tree.moments[0].id;
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'alice'});
 await call(handle,'POST',momentPath(own,'/comments'),{account:'alice',key:'self-key-0001',body:{body:'내가 남긴 댓글'}});
 await communityRepo.setFavorite({productId:PRODUCT,shareId:SHARE,subjectId:'alice',enabled:true});
 await communityRepo.setReaction({productId:PRODUCT,shareId:SHARE,subjectId:'alice',enabled:true,kind:'heart'});
 const unread=await call(handle,'GET',unreadPath,{account:'alice'});
 assert.equal(unread.body.unreadCount,0,'자기 것이면 소식도 숫자도 아니다');
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.equal(list.body.lines.length,0);
});

test('숨김·삭제된 댓글은 소식에서 빠진다',async()=>{
 const {handle,communityRepo,tree}=await setup();
 const own=tree.moments[0].id,second=tree.moments[1].id;
 const visible=await call(handle,'POST',momentPath(own,'/comments'),{account:'bob',key:'hide-key-0001',body:{body:'남을 댓글'}});
 assert.equal(visible.status,201);
 const hiddenComment=await call(handle,'POST',momentPath(second,'/comments'),{account:'bob',key:'hide-key-0002',body:{body:'운영이 숨길 댓글'}});
 const deletedComment=await call(handle,'POST',momentPath(own,'/comments'),{account:'bob',key:'hide-key-0003',body:{body:'스스로 삭제할 댓글'}});
 await communityRepo.deleteComment({productId:PRODUCT,commentId:hiddenComment.body.comment.id,subjectId:'admin',admin:true});
 await communityRepo.deleteComment({productId:PRODUCT,commentId:deletedComment.body.comment.id,subjectId:'bob',admin:false});
 const before=await call(handle,'GET',unreadPath,{account:'alice'});
 assert.equal(before.body.unreadCount,1,'보이는 댓글 한 줄이 안 읽은 소식이다 — 숨김·삭제 줄은 세지 않는다');
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.equal(list.body.lines.length,1,'보이는 댓글 한 줄만 남는다');
 assert.equal(list.body.lines[0].lastBody,'남을 댓글');
 const after=await call(handle,'GET',unreadPath,{account:'alice'});
 assert.equal(after.body.unreadCount,0,'목록을 열었으므로 읽음이다');
});

test('AI 명예회원이 남긴 소식은 aiCount로 구분된다',async()=>{
 const {handle,tree}=await setup({roles:{ai:'ai_customer'}});
 const own=tree.moments[0].id;
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'ai'});
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'bob'});
 await call(handle,'POST',momentPath(own,'/comments'),{account:'ai',key:'ai-key-0001',body:{body:'명예회원 댓글'}});
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 const heartLine=list.body.lines.find(line=>line.kind==='heart');
 const commentLine=list.body.lines.find(line=>line.kind==='comment');
 assert.equal(heartLine.count,2,'명예회원 몫도 줄의 수에는 들어간다(2단계 공개 숫자와 같은 방식)');
 assert.equal(heartLine.aiCount,1,'그중 명예회원 몫이 구분된다');
 assert.equal(commentLine.count,1);
 assert.equal(commentLine.aiCount,1);
});

test('받는 범위(#2249): 댓글은 빼기면 AI 댓글 소식 줄만 숨고 공감 줄은 남으며, 안 받음이면 AI 줄이 모두 숨고, 되돌리면 돌아온다',async()=>{
 const {handle,tree}=await setup({roles:{ai:'ai_customer'}});
 const own=tree.moments[0].id;
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'ai'});
 await call(handle,'POST',momentPath(own,'/comments'),{account:'ai',key:'ai-key-0002',body:{body:'명예회원 댓글'}});
 const kinds=async()=>(await call(handle,'GET',myNewsPath,{account:'alice'})).body.lines.map(line=>line.kind).sort();
 const setPref=body=>call(handle,'PUT','/api/community/me/ai-reactions',{account:'alice',body});
 const unread=async()=>(await call(handle,'GET',unreadPath,{account:'alice'})).body.unreadCount;
 assert.equal(await unread(),2,'목록을 열기 전 안 읽은 줄(공감·댓글)');
 assert.equal((await setPref({scope:'no_comments'})).status,200);
 assert.equal(await unread(),1,'안 읽은 수도 같은 기준이다 — AI 댓글 줄이 빠진다');
 assert.deepEqual(await kinds(),['heart'],'AI 댓글 줄만 숨는다');
 assert.equal((await setPref({receiveAi:false})).status,200);
 assert.deepEqual(await kinds(),[],'안 받음이면 AI 줄이 모두 숨는다');
 assert.equal((await setPref({receiveAi:true,scope:'all'})).status,200);
 assert.deepEqual(await kinds(),['comment','heart'],'지우지 않았으니 돌아온다');
});

test('내 소식 경로는 로그인이 필요하고, 다른 메서드·나머지 커뮤니티 경로는 기존 길로 간다',async()=>{
 const {handle,tree}=await setup();
 const own=tree.moments[0].id;
 assert.equal((await call(handle,'GET',myNewsPath)).status,401,'로그인 없이는 못 본다');
 assert.equal((await call(handle,'GET',unreadPath)).status,401);
 const posted=await call(handle,'POST',myNewsPath,{account:'alice',body:{}});
 assert.equal(posted.status,404,'읽기 전용 — 다른 메서드는 기존 커뮤니티 판정(404)을 따른다');
 assert.equal(posted.body.error.code,'not_found');
 // 폴백 사슬이 살아 있다 — 순간 쓰기·읽기는 이 핸들러 한 곳으로도 된다(운영 조립과 같다).
 await call(handle,'PUT',momentPath(own,'/reaction'),{account:'bob'});
 const stats=await call(handle,'GET',momentPath(own),{account:'alice'});
 assert.equal(stats.status,200);
 assert.equal(stats.body.hearts,1);
});

test('하루 경계는 한국 날짜(Asia/Seoul) 기준이다',async()=>{
 const {handle,communityRepo}=await setup();
 clockMs=at(2026,10,21,14,30); // KST 11-21 23:30 — 아직 11-21이다
 await communityRepo.setReaction({productId:PRODUCT,shareId:SHARE,subjectId:'bob',enabled:true,kind:'heart'});
 clockMs=at(2026,10,21,15,30); // KST 11-22 00:30 — 11-22가 됐다
 await communityRepo.setReaction({productId:PRODUCT,shareId:SHARE,subjectId:'anna',enabled:true,kind:'heart'});
 const list=await call(handle,'GET',myNewsPath,{account:'alice'});
 assert.deepEqual(list.body.lines.map(line=>line.day),['2026-11-22','2026-11-21'],'UTC 0시가 아니라 KST 0시로 하루가 갈린다');
 assert.deepEqual(list.body.lines.map(line=>line.count),[1,1]);
});


for (const [state, status, code] of [
 ['blocked',403,'community_blocked'], ['private',403,'share_private'],
 ['revoked',410,'share_revoked'], ['hidden',404,'share_not_found']
]) test(`소셜 읽기와 쓰기, 내 소식은 같은 대상 상태를 따른다 (${state})`,async()=>{
 const {tree,shareRepo,communityRepo,visibilityRepo,handle}=await setup();
 const viewer={account:'bob'}, owner={account:'alice'};
 const mid=tree.moments[0].id;
 const scopes=[treeActionPath('comments'),momentPath(mid,'/comments')];
 const ids=[];
 for(const [i,path] of scopes.entries()){
  const result=await call(handle,'POST',path,{...viewer,key:'social-state-'+i,body:{body:'공개 댓글'}});
  assert.equal(result.status,201);
  ids.push(result.body.comment.id);
 }
 assert.equal((await call(handle,'PUT',treeActionPath('favorite'),viewer)).status,200);
 assert.equal((await call(handle,'GET',unreadPath,owner)).body.unreadCount,3);
 const target={productId:PRODUCT,shareId:SHARE,treeId:tree.id,subjectId:'alice'};
 if(state==='blocked')await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'alice',blockedSubjectId:'bob'});
 if(state==='private')await visibilityRepo.set({...target,visibility:'private'});
 if(state==='revoked')communityRepo.seedShares([await shareRepo.revoke(target)]);
 if(state==='hidden'){
  await communityRepo.createReport({...target,reportId:'review',reason:'확인',clientKey:'review-state'});
  await communityRepo.moderateReport({productId:PRODUCT,reportId:'review',status:'resolved',visibility:'hidden',actorSubjectId:'alice'});
 }
 for(const path of [...scopes,momentPath(mid)]){
  const result=await call(handle,'GET',path,viewer);
  assert.equal(result.status,status);
  assert.equal(result.body.error.code,code);
 }
 for(const path of scopes)
  assert.equal((await call(handle,'POST',path,{...viewer,key:'social-after',body:{body:'새 댓글'}})).status,status);
 for(const path of [treeActionPath('favorite'),treeActionPath('reaction'),momentPath(mid,'/reaction')])
  for(const method of ['PUT','DELETE'])assert.equal((await call(handle,method,path,viewer)).status,status);
 for(const id of ids){
  assert.equal((await call(handle,'PATCH','/api/community/comments/'+id,{...viewer,body:{body:'수정'}})).status,status);
  assert.equal((await call(handle,'DELETE','/api/community/comments/'+id,viewer)).status,status);
 }
 assert.deepEqual((await call(handle,'GET','/api/community/me/favorites',viewer)).body.shareIds,[]);
 assert.equal((await call(handle,'GET',unreadPath,owner)).body.unreadCount,0);
 assert.deepEqual((await call(handle,'GET',myNewsPath,owner)).body.lines,[]);
});

test('현재 공개 사본에서 빠진 순간은 소식과 댓글 관리에도 나오지 않는다',async()=>{
 const {tree,workspace,handle}=await setup();
 const [keep,removed]=tree.moments;
 const path=momentPath(removed.id,'/comments'), viewer={account:'bob'};
 const made=await call(handle,'POST',path,{...viewer,key:'moment-before-removal',body:{body:'순간 댓글'}});
 assert.equal(made.status,201);
 await workspace.write(principal('alice'),{state:{version:1,trees:[{...tree,moments:[keep]}]},expectedRevision:1,clientKey:'remove-moment'});
 const item='/api/community/comments/'+made.body.comment.id;
 assert.equal((await call(handle,'GET',path)).status,404);
 assert.equal((await call(handle,'PATCH',item,{...viewer,body:{body:'수정'}})).status,404);
 assert.equal((await call(handle,'DELETE',item,viewer)).status,404);
 assert.equal((await call(handle,'GET',unreadPath,{account:'alice'})).body.unreadCount,0);
 assert.deepEqual((await call(handle,'GET',myNewsPath,{account:'alice'})).body.lines,[]);
});


test('방문 댓글은 주인의 해당 순간 소식이 되고 주인 삭제는 작성자에게 알리지 않는다',async()=>{
 const {tree,handle,communityRepo}=await setup(), mid=tree.moments[1].id;
 const path=momentPath(mid,'/comments');
 const viewer={account:'bob'},owner={account:'alice'};
 const made=await call(handle,'POST',path,{...viewer,key:'visit-comment-news',body:{body:'방문에서 남긴 말'}});
 assert.equal(made.status,201);
 const id=made.body.comment.id;
 assert.equal((await call(handle,'GET',unreadPath,owner)).body.unreadCount,1);
 const [line]=(await call(handle,'GET',myNewsPath,owner)).body.lines;
 assert.deepEqual([line.treeId,line.momentId,line.lastBody],[tree.id,mid,'방문에서 남긴 말']);
 assert.equal((await call(handle,'GET',unreadPath,owner)).body.unreadCount,0);
 for(const [account,canDelete] of [['alice',true],['bob',true],['third',false],[null,false]]){
  const [comment]=(await call(handle,'GET',path,{account})).body.comments;
  assert.equal(comment.canDelete,canDelete);
  assert.equal(comment.canEdit,account==='bob');
 }
 assert.equal((await call(handle,'DELETE',path+'/'+id,{account:'third'})).status,403);
 assert.equal((await call(handle,'DELETE',path+'/'+id)).status,401);
 assert.equal((await call(handle,'DELETE',momentPath(tree.moments[0].id,'/comments/')+id,owner)).status,404);
 assert.equal((await call(handle,'DELETE',path+'/'+id,owner)).status,200);
 assert.equal(communityRepo.inspect().comments.find(row=>row.id===id).status,'deleted');
 assert.deepEqual(communityRepo.inspect().audits,[]);
 assert.deepEqual((await call(handle,'GET',path,viewer)).body.comments,[]);
 assert.equal((await call(handle,'GET',unreadPath,viewer)).body.unreadCount,0);
 assert.deepEqual((await call(handle,'GET',myNewsPath,viewer)).body.lines,[]);
 assert.deepEqual((await call(handle,'GET',myNewsPath,owner)).body.lines,[]);
});

test('댓글은 작성자·트리 주인·운영자만 지우고 운영자는 숨김과 감사 기록을 남긴다(트리·순간 댓글 모두)',async()=>{
 const {tree,handle,communityRepo}=await setup({roles:{admin:'admin'}}),mid=tree.moments[1].id,other='t'.repeat(24);
 const scopes={tree:treeActionPath('comments'),moment:momentPath(mid,'/comments')};
 // 댓글과 다른 공유·다른 순간·다른 종류(트리↔순간)의 경로 — 주인과 운영자가 불러도 404다.
 const wrong={
  tree:[`/api/community/shares/${other}/comments/`,momentPath(mid,'/comments/')],
  moment:[`/api/community/shares/${other}/moments/${mid}/comments/`,momentPath(tree.moments[0].id,'/comments/'),treeActionPath('comments')+'/']
 };
 const state=id=>communityRepo.inspect().comments.find(row=>row.id===id).status;
 const hides=()=>communityRepo.inspect().audits.filter(item=>item.action==='hide_comment');
 const post=async(kind,account,key)=>(await call(handle,'POST',scopes[kind],{account,key,body:{body:'지우는 권한 시험'}})).body.comment.id;
 for(const kind of ['tree','moment']){
  const target=await post(kind,'bob','perm-'+kind+'-target'),before=hides().length;
  const removeBy=(account,id=target)=>call(handle,'DELETE',scopes[kind]+'/'+id,{account});
  // 목록의 canDelete는 작성자·트리 주인·운영자만 true이고, canEdit는 작성자만 true다.
  for(const [account,expected] of [['bob',true],['alice',true],['admin',true],['third',false],[null,false]]){
   const [comment]=(await call(handle,'GET',scopes[kind],{account})).body.comments;
   assert.equal(comment.canDelete,expected,kind+' '+account);
   assert.equal(comment.canEdit,account==='bob',kind+' '+account);
  }
  // 제3자는 403, 다른 경로는 주인·운영자도 404 — 어느 쪽이든 댓글은 그대로 남는다.
  assert.equal((await removeBy('third')).status,403);
  for(const prefix of wrong[kind])for(const account of ['alice','admin'])
   assert.equal((await call(handle,'DELETE',prefix+target,{account})).status,404,kind+' '+account+' '+prefix);
  assert.equal(state(target),'visible');
  assert.equal(hides().length,before);
  // 운영자: 남의 댓글은 'hidden'으로 숨기고 감사 기록('hide_comment')을 남긴다.
  assert.equal((await removeBy('admin')).status,200);
  assert.equal(state(target),'hidden');
  assert.deepEqual(hides().slice(before).map(item=>[item.targetType,item.targetId,item.actorSubjectId]),[['comment',target,'admin']]);
  // 트리 주인과 작성자는 'deleted'이고 감사 기록은 늘지 않는다. 운영자가 쓴 자기 댓글도 같다.
  for(const [account,author] of [['alice','bob'],['bob','bob'],['admin','admin']]){
   const id=await post(kind,author,`perm-${kind}-${account}-${author}`);
   assert.equal((await removeBy(account,id)).status,200,kind+' '+account);
   assert.equal(state(id),'deleted',kind+' '+account);
  }
  assert.equal(hides().length,before+1);
 }
 // 숨김·삭제 어느 쪽도 쓴 사람과 주인의 내 소식에 남지 않는다.
 for(const account of ['alice','bob']){
  assert.equal((await call(handle,'GET',unreadPath,{account})).body.unreadCount,0,account);
  assert.deepEqual((await call(handle,'GET',myNewsPath,{account})).body.lines,[],account);
 }
});

test('소셜 쓰기는 계정별 1분 한도를 트리와 순간에 함께 적용한다',async()=>{
 const {tree,handle}=await setup(),mid=tree.moments[0].id;
 const scopes=[treeActionPath('comments'),momentPath(mid,'/comments')];
 for(let i=0;i<12;i++){
  const result=await call(handle,'POST',scopes[i%2],{account:'bob',key:'rate-comment-'+i,body:{body:'댓글'}});
  assert.equal(result.status,201);
 }
 const over=await call(handle,'POST',scopes[0],{account:'bob',key:'rate-comment-end',body:{body:'댓글'}});
 assert.equal(over.status,429);assert.equal(Number(over.headers['retry-after']),60);
 assert.equal((await call(handle,'POST',scopes[0],{account:'alice',key:'rate-comment-own',body:{body:'댓글'}})).status,201);
 for(const paths of [[treeActionPath('reaction'),momentPath(mid,'/reaction')],[treeActionPath('favorite')]]){
  for(let i=0;i<40;i++)assert.equal((await call(handle,'PUT',paths[i%paths.length],{account:'bob'})).status,200);
  const result=await call(handle,'DELETE',paths[0],{account:'bob'});
  assert.equal(result.status,429);assert.equal(Number(result.headers['retry-after']),60);
 }
 clockMs+=60_000;
 assert.equal((await call(handle,'POST',scopes[0],{account:'bob',key:'rate-after-window',body:{body:'댓글'}})).status,201);
});

test('#1846 새 답글은 부모 작성자의 내 소식에 뜨고, 트리 주인은 중복 알림을 받지 않는다',async()=>{
 const {handle,tree}=await setup();
 const mid=tree.moments[0].id;
 for(const [name,path] of [['tree',treeActionPath('comments')],['moment',momentPath(mid,'/comments')]]){
  const parent=await call(handle,'POST',path,{account:'bob',key:'news-root-'+name,body:{body:'보러 온 팬의 댓글'}});
  assert.equal(parent.status,201);
  // 첫 댓글을 확인한 트리 주인에게는 새 답글 이후 새 활동만 표시한다.
  assert.equal((await call(handle,'GET',myNewsPath,{account:'alice'})).status,200);
  assert.equal((await call(handle,'GET',unreadPath,{account:'bob'})).body.unreadCount,0);
  clockMs+=1000;
  const reply=await call(handle,'POST',path,{account:'carol',key:'news-reply-'+name,body:{body:'받은 답글',parentId:parent.body.comment.id}});
  assert.equal(reply.status,201);
  assert.equal((await call(handle,'GET',unreadPath,{account:'bob'})).body.unreadCount,1);
  const recipient=await call(handle,'GET',myNewsPath,{account:'bob'});
  assert.equal(recipient.status,200);
  assert.ok(recipient.body.lines.length>=1,'읽음 처리는 새 알림 수에만 영향을 주고 지난 소식 목록은 보존한다');
  assert.equal(recipient.body.lines[0].kind,'reply');
  assert.equal(recipient.body.lines[0].lastBody,'받은 답글');
  assert.equal(recipient.body.lines[0].momentId,name==='moment'?mid:'');
  assert.equal((await call(handle,'GET',unreadPath,{account:'bob'})).body.unreadCount,0);
  const owner=await call(handle,'GET',myNewsPath,{account:'alice'});
  assert.equal(owner.status,200);
  assert.ok(owner.body.lines.some(v=>v.kind==='comment'&&v.lastBody==='받은 답글'));
  assert.ok(!owner.body.lines.some(v=>v.kind==='reply'),'트리 주인에게 중복 알림 없음');
 }
});

test('#1846 부모가 주인인 답글은 새 답글 한 건으로 알리고, 자기 답글에는 알리지 않는다',async()=>{
 const {handle}=await setup();
 const path=treeActionPath('comments');
 const parent=await call(handle,'POST',path,{account:'alice',key:'reply-owner-root',body:{body:'주인의 댓글'}});
 assert.equal(parent.status,201);
 clockMs+=1000;
 const reply=await call(handle,'POST',path,{account:'bob',key:'reply-owner-child',body:{body:'주인에게 답장',parentId:parent.body.comment.id}});
 assert.equal(reply.status,201);
 assert.equal((await call(handle,'GET',unreadPath,{account:'alice'})).body.unreadCount,1);
 const lines=(await call(handle,'GET',myNewsPath,{account:'alice'})).body.lines;
 assert.deepEqual(lines.map(v=>v.kind),['reply']);
 assert.equal(lines[0].lastBody,'주인에게 답장');
 clockMs+=1000;
 const self=await call(handle,'POST',path,{account:'alice',key:'reply-self',body:{body:'내가 단 답글',parentId:parent.body.comment.id}});
 assert.equal(self.status,201);
 assert.equal((await call(handle,'GET',unreadPath,{account:'alice'})).body.unreadCount,0);
});

test('#1846 PostgreSQL 내 소식 쿼리는 댓글 부모 작성자만 새 답글 대상으로 선택한다',async()=>{
 const seen=[];
 const repo=createMyNewsRepo({}, {query:async(sql,args)=>{seen.push({sql,args});return {rows:[]};}});
 await repo.listMyNewsLines({productId:PRODUCT,subjectId:'bob',limit:50,targets:{}});
 await repo.unreadNewsCount({productId:PRODUCT,subjectId:'bob',after:null,targets:{}});
 assert.equal(seen.length,2);
 for(const {sql,args} of seen){
  assert.ok(sql.includes('parent.subject_id AS reply_to'));
  assert.ok(sql.includes("n.kind='reply' AND n.reply_to=$2"));
  assert.ok(sql.includes("n.kind <> 'reply'"));
  assert.ok(sql.includes('n.reply_to IS DISTINCT FROM $2'));
  assert.ok(sql.includes("parent.status IN ('visible','deleted')"));
  assert.ok(sql.includes("tr.role = 'tester'"));
  assert.deepEqual([args[0],args[1],args[3]],[PRODUCT,'bob','{}']);
 }
});

test('#1443 남의 트리에서 받은 답글 줄에만 그 트리 주인과 답글 쓴 사람의 공개 아이디만 붙는다',async()=>{
 const handleRepo={handlesFor:async({subjectIds})=>new Map(subjectIds.map(id=>[id,{handle:{alice:'alice_tree',bob:'bob_fan',carol:'reply_fan'}[id],email:id+'@example.com'}]))};
 const {handle}=await setup({handleRepo});
 const path=treeActionPath('comments');
 const parent=await call(handle,'POST',path,{account:'bob',key:'owner-handle-root',body:{body:'보러 온 팬의 댓글'}});
 assert.equal(parent.status,201);
 clockMs+=1000;
 assert.equal((await call(handle,'POST',path,{account:'carol',key:'owner-handle-reply',body:{body:'받은 답글',parentId:parent.body.comment.id}})).status,201);
 const bob=(await call(handle,'GET',myNewsPath,{account:'bob'})).body.lines;
 assert.deepEqual(bob.map(line=>[line.kind,line.owner]),[['reply',{handle:'alice_tree'}]]);
 assert.deepEqual(bob[0].actorHandles,['reply_fan']);
 const text=JSON.stringify(bob);
 for(const value of ['carol','bob_fan','@example.com','subjectId','actorSubjectIds'])assert.ok(!text.includes(value),value+' 는 내 소식에 없어야 한다');
 // 내 트리에서 받은 답글(주인 alice)에는 주인 아이디를 붙이지 않는다.
 const own=await call(handle,'POST',path,{account:'alice',key:'owner-handle-own',body:{body:'주인의 댓글'}});
 clockMs+=1000;
 await call(handle,'POST',path,{account:'bob',key:'owner-handle-own-reply',body:{body:'주인에게 답장',parentId:own.body.comment.id}});
 const alice=(await call(handle,'GET',myNewsPath,{account:'alice'})).body.lines;
 assert.ok(alice.length>0);
 for(const line of alice)assert.equal(line.owner,undefined);
});
