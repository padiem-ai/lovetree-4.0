import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree,addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryTreeVisibilityRepo} from '../server/testing/memory-tree-visibility-repo.js';
import {createMomentCommunityHandler,createMomentCommunityService} from '../server/moment-community-service.js';
import {createMomentCommunityRepo} from '../server/db/moment-community-postgres.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {ApiError} from '../server/errors.js';
import {createOpsNotifier} from '../server/ops-notify.js';
import {ROLE_AI_CUSTOMER,ROLE_TESTER} from '../server/admin-roles.js';

const PRODUCT='lovetree-test',principal=subjectId=>({productId:PRODUCT,subjectId});
const CLOCK='2026-11-01T00:00:00.000Z';
const PHOTO='https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
const SHARE='s'.repeat(24);
const momentPath=(momentId,suffix='')=>`/api/community/shares/${SHARE}/moments/${momentId}${suffix}`;
const commentPath=momentId=>momentPath(momentId,'/comments');
const reactionPath=momentId=>momentPath(momentId,'/reaction');

// #1098 2단계 시험 — 순간 단위 ♡·댓글 서버 규칙(러브버드 규칙). 화면 파일은 이번에 다루지 않는다.
async function setup({roles={},handleRepo=null}={}){
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 let tree=createTree({subject:'윤슬',title:'첫 무대',note:'다시 보고 싶은 빛',emotion:'설렘',date:'2026-11-01',url:PHOTO},CLOCK);
 tree=addMoment(tree,{type:'note',note:'이어지는 순간'},tree.moments[0].id,CLOCK);
 const other=createTree({subject:'다른기록',title:'감춰진 사본',note:'공유하지 않은 트리',emotion:'위로',date:'2026-11-02',url:PHOTO},CLOCK);
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree,other]},expectedRevision:0,clientKey:'seed'});
 const shareRepo=createMemoryShareRepo();
 let share=await shareRepo.create({productId:PRODUCT,shareId:SHARE,subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 share=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
 const visibilityRepo=createMemoryTreeVisibilityRepo();
 await visibilityRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,visibility:'public'}); // #1813: 공유한 트리는 공개 행이 있어야 보인다
 const roleFor=async ({subjectId})=>subjectId==='admin'?'admin':(roles[subjectId]??null);
 const communityRepo=createMemoryCommunityRepo({now:()=>CLOCK,roleFor});
 communityRepo.seedShares([share]);
 const adminStub={roleFor};
 let id=0;
 const makeId=()=>String(++id).padStart(24,'c');
 const momentService=createMomentCommunityService({communityRepo,shareRepo,workspaceRepo,visibilityRepo,productId:PRODUCT,admin:adminStub,handleRepo,makeId,now:()=>Date.UTC(2026,10,1)});
 // 무대 조회(/stage)는 기존 커뮤니티 핸들러 경로 — 라우팅 폴백이 이어지는지 보기 위한 껍데기다.
 const treeService=createCommunityService({communityRepo,shareRepo,workspaceRepo,visibilityRepo,handleRepo,stageVoteRepo:{resolveMoment:async input=>({stageId:'stub',...input})},productId:PRODUCT,admin:adminStub,makeId,now:()=>Date.UTC(2026,10,1)});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createMomentCommunityHandler({authenticate,service:momentService,productId:PRODUCT,
  fallback:createCommunityHandler({authenticate,service:treeService,productId:PRODUCT})});
 return {tree,other,workspaceRepo,shareRepo,communityRepo,visibilityRepo,service:momentService,handle};
}
const call=(handle,method,path,{body,account,key,query}={})=>handle({method,path,query:new URLSearchParams(query||''),headers:{...(account?{account}:{}),...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},body:body?JSON.stringify(body):''});

test('공개 트리가 없는 사람의 순간 댓글도 지금 신고 길로 받는다',async()=>{
 const {handle,tree}=await setup();
 const momentId=tree.moments[0].id;
 const made=await call(handle,'POST',commentPath(momentId),{account:'bob',key:'report-no-tree-0001',body:{body:'댓글만 답니다'}});
 assert.equal(made.status,201);
 const report=await call(handle,'POST',momentPath(momentId,`/comments/${made.body.comment.id}/report`),{account:'alice',key:'report-no-tree-0002',body:{reason:'확인이 필요해요'}});
 assert.equal(report.status,201);
 assert.equal(report.body.report.status,'open');
 assert.equal(JSON.stringify(report.body).includes('subjectId'),false);
});

test('트리와 순간이 둘 다 공개일 때만 순간 ♡·댓글을 남길 수 있다(공개/비공개 조합 4가지)',async()=>{
 const {handle,tree,other,visibilityRepo}=await setup();
 const own=tree.moments[0].id,second=tree.moments[1].id,hidden=other.moments[0].id;
 // ① 트리 공개 × 순간 공개(공개 사본에 있음) → 허용
 const heart=await call(handle,'PUT',reactionPath(own),{account:'bob'});
 assert.equal(heart.status,200);assert.equal(heart.body.hearts,1);assert.equal(heart.body.hearted,true);
 const comment=await call(handle,'POST',commentPath(own),{account:'bob',key:'combo-key-0001',body:{body:'순간에 남기는 마음'}});
 assert.equal(comment.status,201);assert.equal(comment.body.comment.mine,true);
 // ② 트리 공개 × 순간 비공개(공유된 트리의 공개 사본에 없음 — 다른 트리의 순간) → 404 거부
 assert.equal((await call(handle,'PUT',reactionPath(hidden),{account:'bob'})).status,404);
 assert.equal((await call(handle,'POST',commentPath(hidden),{account:'bob',key:'combo-key-0002',body:{body:'숨긴 사본'}})).status,404);
 // ③ 트리 비공개 × 순간 공개(문서에는 있음) → 403 거부
 await visibilityRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,visibility:'private'});
 assert.equal((await call(handle,'PUT',reactionPath(own),{account:'bob'})).status,403);
 assert.equal((await call(handle,'POST',commentPath(second),{account:'bob',key:'combo-key-0003',body:{body:'비공개 트리'}})).status,403);
 assert.equal((await call(handle,'GET',commentPath(own))).status,403);
 assert.equal((await call(handle,'GET',momentPath(own))).status,403);
 // ④ 트리 비공개 × 순간 비공개 → 403 거부
 assert.equal((await call(handle,'PUT',reactionPath(hidden),{account:'bob'})).status,403);
 // 비로그인 쓰기는 막고, 읽기는 로그인 없이 열려 있다(트리를 다시 공개로).
 await visibilityRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,visibility:'public'});
 assert.equal((await call(handle,'PUT',reactionPath(own))).status,401);
 assert.equal((await call(handle,'POST',commentPath(own),{key:'combo-key-0004',body:{body:'로그인 없이'}})).status,401);
 const read=await call(handle,'GET',commentPath(own));
 assert.equal(read.status,200);assert.equal(read.body.comments.length,1);
 const stats=await call(handle,'GET',momentPath(own));
 assert.equal(stats.status,200);assert.equal(stats.body.hearts,1);
});

for(const [kind,batch] of [['기존',false],['묶음',true]]){
 test(kind+' 공개 순간 통계 읽기는 순간·트리·차단·숨김·로그아웃 경계를 지킨다',async()=>{
  const {handle,tree,other,communityRepo,visibilityRepo}=await setup({roles:{tester:ROLE_TESTER,honor:ROLE_AI_CUSTOMER}});
  const momentId=tree.moments[0].id,privateId=other.moments[0].id;
  const scope={productId:PRODUCT,shareId:SHARE};
  for(const subjectId of ['bob','tester','honor']){
   await communityRepo.setMomentReaction({...scope,momentId,subjectId,enabled:true});
   await communityRepo.createMomentComment({...scope,momentId,subjectId,commentId:subjectId,clientKey:subjectId,body:'시험 댓글'});
  }
  await communityRepo.setMomentReaction({...scope,momentId:privateId,subjectId:'bob',enabled:true});
  await communityRepo.createMomentComment({...scope,momentId,subjectId:'eve',commentId:'hidden',clientKey:'hidden',body:'숨긴 댓글'});
  await communityRepo.deleteComment({productId:PRODUCT,subjectId:'eve',commentId:'hidden'});

  const listPath='/api/community/shares/'+SHARE+'/moments';
  const read=(account,id=momentId)=>call(handle,'GET',batch?listPath:momentPath(id),{account});
  const stats=response=>batch?response.body.stats.find(row=>row.momentId===momentId):response.body;
  const guest=await read();
  const expected={hearts:2,aiHearts:1,comments:2,hearted:false};
  assert.equal(guest.status,200);
  if(batch){
   assert.match(guest.headers['cache-control'],/no-store/);
   assert.deepEqual(guest.body.stats.map(row=>row.momentId),tree.moments.map(moment=>moment.id));
   assert.deepEqual(guest.body.stats[1],{momentId:tree.moments[1].id,hearts:0,aiHearts:0,comments:0,hearted:false});
   assert.deepEqual(stats(guest),{momentId,...expected});
  }else{
   assert.deepEqual(stats(guest),expected);
   assert.equal((await read(null,privateId)).body.error.code,'moment_not_found');
  }
  for(const account of ['bob','tester'])assert.equal(stats(await read(account)).hearted,true);
  assert.equal((await call(handle,'PUT',reactionPath(momentId))).status,401);

  const visibility={productId:PRODUCT,subjectId:'alice',treeId:tree.id};
  await visibilityRepo.set({...visibility,visibility:'private'});
  assert.equal((await read()).body.error.code,'share_private');
  await visibilityRepo.set({...visibility,visibility:'public'});
  await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'bob',blockedSubjectId:'alice'});
  await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'alice',blockedSubjectId:'eve'});
  for(const account of ['bob','eve']){const blocked=await read(account);assert.equal(blocked.status,404);assert.equal(blocked.body.error.code,'share_unviewable');}
  assert.deepEqual((await read()).body,guest.body);

  await communityRepo.upsertViewerHide({productId:PRODUCT,subjectId:'visitor',kind:'tree',itemId:SHARE,hiddenAt:CLOCK});
  assert.equal((await communityRepo.listViewerHides({productId:PRODUCT,subjectId:'visitor'}))[0].id,SHARE);
  assert.deepEqual((await read('visitor')).body,guest.body,'그만 보기 뒤에도 명시적으로 연 공유 주소에는 접근할 수 있다');
  await communityRepo.createReport({...scope,reportId:'read-hidden',subjectId:'moderator',reason:'관리 검토',clientKey:'read-hidden-key'});
  await communityRepo.moderateReport({productId:PRODUCT,reportId:'read-hidden',status:'resolved',visibility:'hidden',actorSubjectId:'moderator'});
  for(const account of [null,'visitor'])assert.equal((await read(account)).body.error.code,'share_not_found');
 });
}

test('순간 댓글 일반 목록과 복원 목록은 구분되고 옛 댓글은 주인만 볼 수 있다',async()=>{
 const {handle,tree,communityRepo}=await setup();
 const momentId=tree.moments[0].id,id='legacy-moment';
 communityRepo.seedComments([{id,productId:PRODUCT,shareId:SHARE,momentId,targetKind:'moment',subjectId:'bob',body:'예전 댓글',clientKey:id,status:'deleted',deletedByRole:null,createdAt:CLOCK,updatedAt:CLOCK}]);
 const read=(account,query)=>call(handle,'GET',commentPath(momentId),{account,query});
 assert.equal((await read('alice','')).body.comments.some(row=>row.id===id),false);
 assert.equal((await read('alice','includeDeleted=1')).body.comments.find(row=>row.id===id)?.canRestore,true);
 assert.equal((await read('bob','includeDeleted=1')).body.comments.some(row=>row.id===id),false);
});

test('순간 통계 응답은 허용 목록만 내린다',async()=>{
 const {handle,tree,communityRepo}=await setup();
 communityRepo.momentStats=async()=>({hearts:1,aiHearts:0,comments:2,hearted:true,futureStat:'future-moment-stat'});
 const read=await call(handle,'GET',momentPath(tree.moments[0].id));
 assert.deepEqual(Object.keys(read.body).sort(),['aiHearts','comments','hearted','hearts']);
 const reaction=await call(handle,'PUT',reactionPath(tree.moments[0].id),{account:'bob'});
 assert.deepEqual(Object.keys(reaction.body).sort(),['aiHearts','comments','hearted','hearts']);
 assert.equal(JSON.stringify(reaction.body).includes('future'),false);
});

test('같은 요청 두 번은 한 건만 — 댓글은 idempotency 키로, 반응은 한 칸으로',async()=>{
 const {handle,tree,communityRepo}=await setup();
 const own=tree.moments[0].id,second=tree.moments[1].id;
 // 반응: 같은 ♡ 요청을 두 번 보내도 칸은 하나다.
 await call(handle,'PUT',reactionPath(own),{account:'bob'});
 const replayHeart=await call(handle,'PUT',reactionPath(own),{account:'bob'});
 assert.equal(replayHeart.status,200);assert.equal(replayHeart.body.hearts,1);
 assert.equal(communityRepo.inspect().momentReactions.length,1);
 // 댓글: 같은 키의 두 번째 요청은 첫 행을 돌려준다(본문은 첫 요청 그대로).
 const first=await call(handle,'POST',commentPath(own),{account:'bob',key:'dup-key-0001',body:{body:'첫 요청'}});
 const replay=await call(handle,'POST',commentPath(own),{account:'bob',key:'dup-key-0001',body:{body:'다시 보낸 요청'}});
 assert.equal(first.status,201);assert.equal(replay.body.comment.id,first.body.comment.id);
 assert.equal(replay.body.comment.body,'첫 요청');
 assert.equal(communityRepo.inspect().comments.length,1);
 // 키 없이는 받지 않는다(기존 댓글 규칙과 같다).
 const keyless=await call(handle,'POST',commentPath(own),{account:'bob',body:{body:'키 없음'}});
 assert.equal(keyless.status,400);assert.equal(keyless.body.error.code,'idempotency_key_required');
 // 같은 키라도 대상 순간이 다르면 다른 요청이다(유일 제약이 대상까지 본다).
 const otherMoment=await call(handle,'POST',commentPath(second),{account:'bob',key:'dup-key-0001',body:{body:'다른 순간 같은 키'}});
 assert.equal(otherMoment.status,201);assert.notEqual(otherMoment.body.comment.id,first.body.comment.id);
 assert.equal(communityRepo.inspect().comments.length,2);
});

test('#2547: 기존 순간 댓글의 공개 아이디만 한꺼번에 읽고 차단된 댓글은 빼고 표시한다',async()=>{
 const batches=[];
 const handles={alice:'tree_owner',bob:'other_fan',eve:'my_fan',honor:'honor_fan',removed:'deleted_fan',blocked:'blocked_fan'};
 const handleRepo={handlesFor:async({subjectIds})=>{
  batches.push([...subjectIds].sort());
  return new Map(subjectIds.filter(id=>handles[id]).map(id=>[id,{handle:handles[id],email:'private@example.test',name:'비공개 실명'}]));
 }};
 const {handle,tree,communityRepo}=await setup({roles:{honor:ROLE_AI_CUSTOMER},handleRepo});
 const scope={productId:PRODUCT,shareId:SHARE,momentId:tree.moments[0].id};
 for(const [i,subjectId] of ['alice','bob','eve','honor','gone','removed','blocked','bob'].entries()){
  await communityRepo.createMomentComment({...scope,subjectId,commentId:`comment-${i}`,clientKey:`legacy-${i}`,body:`댓글 ${i}`,...(i===7?{parentId:'comment-5'}:{})});
 }
 await communityRepo.deleteComment({productId:PRODUCT,commentId:'comment-5',subjectId:'removed'});
 await communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:'blocked',blockedSubjectId:'eve'});
 const read=await call(handle,'GET',commentPath(scope.momentId),{account:'eve'});
 assert.equal(read.status,200);
 const byId=new Map(read.body.comments.map(c=>[c.id,c]));
 assert.deepEqual([...Array(6)].map((_,i)=>{const c=byId.get(`comment-${i}`);return [c.authorHandle,c.authorLabel,c.isOwner,!!c.aiTester];}),[
  ['tree_owner','@tree_owner',true,false],['other_fan','@other_fan',false,false],['my_fan','나',false,false],
  ['honor_fan','@honor_fan',false,true],['','떠난 회원',false,false],['','',false,false]
 ]);
 assert.equal(byId.has('comment-6'),false);
 assert.equal(byId.get('comment-7').parentId,'comment-5');
 assert.deepEqual(batches,[['alice','bob','eve','gone','honor']]);
 assert.doesNotMatch(JSON.stringify(read.body),/subjectId|private@example|비공개 실명|alice|bob|deleted_fan|blocked_fan/);
 assert.equal((await call(handle,'GET',momentPath(scope.momentId))).body.comments,7,'공개 집계는 기존대로 유지');
});

test('#2547: 운영센터 신고 목록은 신고자 대신 댓글 작성자의 공개 아이디를 한 번에 읽는다',async()=>{
 const lookups=[];
 const handleRepo={handlesFor:async({subjectIds})=>{lookups.push(subjectIds);return new Map([['bob',{handle:'comment_fan',email:'private@example.test'}]]);}};
 const {handle,tree,communityRepo}=await setup({handleRepo});
 const momentId=tree.moments[0].id;
 const comment=await call(handle,'POST',commentPath(momentId),{account:'bob',key:'legacy-note-01',body:{body:'검토할 댓글'}});
 assert.equal(comment.status,201);
 const commentId=comment.body.comment.id;
 await communityRepo.createReport({productId:PRODUCT,reportId:'old-report',shareId:SHARE,subjectId:'eve',reason:'검토',clientKey:'old-report-key',commentId});
 lookups.length=0;
 const result=await call(handle,'GET','/api/community/admin/reports',{account:'admin'});
 assert.equal(result.status,200);
 assert.equal(result.body.reports[0].commentAuthorHandle,'comment_fan');
 assert.deepEqual(lookups,[['bob']]);
 assert.doesNotMatch(JSON.stringify(result.body),/subjectId|SubjectId|private@example|bob|eve/);
});

test('순간 반응 종류는 ♡ 하나다',async()=>{
 const {handle,tree}=await setup();
 const own=tree.moments[0].id;
 for(const kind of ['like','love','laugh','wow','sad','angry']){
  const bad=await call(handle,'PUT',reactionPath(own),{account:'bob',body:{kind}});
  assert.equal(bad.status,400);assert.equal(bad.body.error.code,'reaction_kind_invalid');
 }
 const badOff=await call(handle,'DELETE',reactionPath(own),{account:'bob',query:'kind=like'});
 assert.equal(badOff.status,400);
 // ♡는 켰다 끌 수 있다.
 const on=await call(handle,'PUT',reactionPath(own),{account:'bob',body:{kind:'heart'}});
 assert.equal(on.status,200);assert.equal(on.body.hearts,1);
 const off=await call(handle,'DELETE',reactionPath(own),{account:'bob'});
 assert.equal(off.status,200);assert.equal(off.body.hearts,0);assert.equal(off.body.hearted,false);
});

test('쓰기 횟수 제한 — 댓글 12·반응 40을 넘으면 429',async()=>{
 const {handle,tree}=await setup();
 const own=tree.moments[0].id;
 for(let index=0;index<12;index+=1){
  const made=await call(handle,'POST',commentPath(own),{account:'bob',key:'rate-key-'+String(index).padStart(4,'0'),body:{body:'댓글 '+index}});
  assert.equal(made.status,201);
 }
 const limited=await call(handle,'POST',commentPath(own),{account:'bob',key:'rate-key-9999',body:{body:'넘는 요청'}});
 assert.equal(limited.status,429);assert.equal(limited.body.error.code,'rate_limited');
 for(let index=0;index<40;index+=1){
  const toggled=await call(handle,index%2?'DELETE':'PUT',reactionPath(own),{account:'bob'});
  assert.equal(toggled.status,200);
 }
 const reactionLimited=await call(handle,'PUT',reactionPath(own),{account:'bob'});
 assert.equal(reactionLimited.status,429);
 // 다른 사람의 창은 따로 센다.
 const other=await call(handle,'PUT',reactionPath(own),{account:'anna'});
 assert.equal(other.status,200);
});

test('공개 숫자에서 시험 계정은 빠지고, AI 명예회원은 aiHearts·aiTester 비트로 구분된다',async()=>{
 const {handle,tree,communityRepo}=await setup({roles:{tester:'tester',ai:'ai_customer'}});
 const own=tree.moments[0].id;
 // 시험 계정(tester)의 ♡·댓글은 쓰기는 되지만 공개 숫자·목록에서는 빠진다.
 const testerHeart=await call(handle,'PUT',reactionPath(own),{account:'tester'});
 assert.equal(testerHeart.status,200);assert.equal(testerHeart.body.hearts,0);assert.equal(testerHeart.body.hearted,true);
 await call(handle,'POST',commentPath(own),{account:'tester',key:'tester-key-0001',body:{body:'시험 계정 댓글'}});
 // AI 명예회원(ai_customer)의 ♡·댓글은 숫자에 들어가고, 구분 비트로 내려간다.
 const aiHeart=await call(handle,'PUT',reactionPath(own),{account:'ai'});
 assert.equal(aiHeart.status,200);assert.equal(aiHeart.body.hearts,1);assert.equal(aiHeart.body.aiHearts,1);
 const aiComment=await call(handle,'POST',commentPath(own),{account:'ai',key:'ai-key-0001',body:{body:'명예회원 댓글'}});
 assert.equal(aiComment.status,201);assert.equal(aiComment.body.comment.aiTester,true);
 const bobHeart=await call(handle,'PUT',reactionPath(own),{account:'bob'});
 assert.equal(bobHeart.body.hearts,2);assert.equal(bobHeart.body.aiHearts,1);
 const list=await call(handle,'GET',commentPath(own));
 const bodies=list.body.comments.map(row=>row.body);
 assert.deepEqual(bodies,['명예회원 댓글']);
 assert.equal(list.body.comments[0].aiTester,true);
 const stats=await call(handle,'GET',momentPath(own));
 assert.equal(stats.body.hearts,2);assert.equal(stats.body.aiHearts,1);assert.equal(stats.body.comments,1);
 assert.equal(communityRepo.inspect().momentReactions.length,3);
 // 시험 계정 트리 자체는 기존 규칙(#678)대로 목록에서 빠진다 — 이번에 바꾸지 않는다.
});

test('순간 댓글 신고·숨기기는 같은 운영센터 길로 — 댓글만 숨겨지고 감사 기록이 남는다',async()=>{
 const {handle,tree,communityRepo}=await setup();
 const own=tree.moments[0].id;
 const made=await call(handle,'POST',commentPath(own),{account:'bob',key:'ops-key-0001',body:{body:'숨겨야 할 댓글'}});
 const report=await call(handle,'POST',momentPath(own,`/comments/${made.body.comment.id}/report`),{account:'eve',key:'ops-report-0001',body:{reason:'숨겨야 할 댓글이에요'}});
 assert.equal(report.status,201);
 const replay=await call(handle,'POST',momentPath(own,`/comments/${made.body.comment.id}/report`),{account:'eve',key:'ops-report-0001',body:{reason:'숨겨야 할 댓글이에요'}});
 assert.equal(replay.body.report.id,report.body.report.id);
 // 기존 운영센터 목록(관리자 경로)에 그대로 나온다 — 어떤 댓글인지 commentId 로.
 const reports=await call(handle,'GET','/api/community/admin/reports',{account:'admin'});
 assert.equal(reports.status,200);
 const row=reports.body.reports.find(item=>item.id===report.body.report.id);
 assert.ok(row);assert.equal(row.commentId,made.body.comment.id);
 // 숨기기: 댓글만 숨겨진다 — 트리(공유)는 그대로 남는다.
 const done=await call(handle,'PATCH',`/api/community/admin/reports/${report.body.report.id}`,{account:'admin',body:{status:'resolved',visibility:'hidden'}});
 assert.equal(done.status,200);assert.equal(done.body.report.status,'resolved');assert.equal(done.body.report.hidden,true);
 assert.equal((await call(handle,'GET',commentPath(own))).body.comments.length,0);
 assert.equal((await call(handle,'GET','/api/community/shares')).body.items.length,1);
 const audits=communityRepo.inspect().audits;
 assert.ok(audits.some(item=>item.action==='hide_comment'));
 assert.ok(audits.some(item=>item.action==='resolved'));
 assert.equal(communityRepo.inspect().hiddenShares.length,0);
 // 기각: 상태만 바뀌고 댓글 복구는 없다(트리 댓글과 같다).
 const dismiss=await call(handle,'PATCH',`/api/community/admin/reports/${report.body.report.id}`,{account:'admin',body:{status:'dismissed',visibility:'visible'}});
 assert.equal(dismiss.body.report.status,'dismissed');
 assert.ok(communityRepo.inspect().audits.some(item=>item.action==='dismissed'));
});

test('#3135 내가 쓴 댓글은 순간에서도 트리에서도 같은 답으로 신고를 거절하고, 신고와 안 보기 기록을 남기지 않는다',async()=>{
 const {handle,tree,communityRepo}=await setup(),own=tree.moments[0].id,body={reason:'시험 신고'};
 const onMoment=await call(handle,'POST',commentPath(own),{account:'bob',key:'self-key-0001',body:{body:'내가 쓴 순간 댓글'}});
 const onTree=await call(handle,'POST',`/api/community/shares/${SHARE}/comments`,{account:'bob',key:'self-key-0002',body:{body:'내가 쓴 트리 댓글'}});
 const momentReport=momentPath(own,`/comments/${onMoment.body.comment.id}/report`);
 const answers=[];
 for(const [path,key] of [[momentReport,'self-report-0001'],[`/api/community/shares/${SHARE}/comments/${onTree.body.comment.id}/report`,'self-report-0002']]){
  const out=await call(handle,'POST',path,{account:'bob',key,body});answers.push([out.status,out.body.error?.code,out.body.error?.message]);
 }
 assert.deepEqual(answers,[[400,'cannot_report_own_comment','내 댓글은 신고할 수 없어요.'],[400,'cannot_report_own_comment','내 댓글은 신고할 수 없어요.']]);
 assert.equal(communityRepo.inspect().reports.length,0);
 assert.deepEqual(await communityRepo.listViewerHides({productId:PRODUCT,subjectId:'bob'}),[]);
 assert.equal((await call(handle,'POST',momentReport,{account:'eve',key:'self-report-0003',body})).status,201,'남이 쓴 댓글은 신고할 수 있다');
});

test('순간 댓글 고치기·지우기는 기존 댓글 경로를 그대로 쓴다',async()=>{
 const {handle,tree,communityRepo}=await setup();
 const own=tree.moments[0].id;
 const made=await call(handle,'POST',commentPath(own),{account:'bob',key:'edit-key-0001',body:{body:'처음 문구'}});
 const id=made.body.comment.id;
 const other=await call(handle,'PATCH',`/api/community/comments/${id}`,{account:'eve',body:{body:'남의 문구'}});
 assert.equal(other.status,403);assert.equal(other.body.error.code,'comment_forbidden');
 const edited=await call(handle,'PATCH',`/api/community/comments/${id}`,{account:'bob',body:{body:'고친 문구'}});
 assert.equal(edited.status,200);assert.equal(edited.body.comment.body,'고친 문구');assert.equal(edited.body.comment.edited,true);
 const list=await call(handle,'GET',commentPath(own));
 assert.equal(list.body.comments[0].body,'고친 문구');
 // 삭제 단추: 작성자·트리 주인·운영자에게만 보인다(지우는 길은 트리 댓글과 같은 한 곳이다).
 for(const [account,canDelete] of [['bob',true],['alice',true],['admin',true],['eve',false]])
  assert.equal((await call(handle,'GET',commentPath(own),{account})).body.comments[0].canDelete,canDelete,account);
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${id}`,{account:'eve'})).status,403);
 const stored=commentId=>communityRepo.inspect().comments.find(row=>row.id===commentId);
 const hides=()=>communityRepo.inspect().audits.filter(item=>item.action==='hide_comment');
 // 운영자: 남의 순간 댓글은 숨김 + 감사 기록.
 const removed=await call(handle,'DELETE',`/api/community/comments/${id}`,{account:'admin'});
 assert.equal(removed.status,200);
 assert.equal(stored(id).status,'hidden');
 assert.deepEqual(hides().map(item=>[item.targetId,item.actorSubjectId]),[[id,'admin']]);
 assert.equal((await call(handle,'GET',commentPath(own))).body.comments.length,0);
 // 트리 주인: 'deleted'이고 감사 기록은 남기지 않는다.
 const byOwner=(await call(handle,'POST',commentPath(own),{account:'bob',key:'edit-key-0002',body:{body:'주인이 지울 순간 댓글'}})).body.comment.id;
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${byOwner}`,{account:'alice'})).status,200);
 assert.equal(stored(byOwner).status,'deleted');
 assert.equal(hides().length,1);
});

test('#1846 1단계: 순간 댓글도 작성자가 트리 주인이면 isOwner true, 남의 댓글은 false',async()=>{
 const {handle,tree}=await setup();
 const own=tree.moments[0].id;
 const made=await call(handle,'POST',commentPath(own),{account:'alice',key:'owner-key-0301',body:{body:'주인의 순간 댓글'}});
 assert.equal(made.status,201);assert.equal(made.body.comment.isOwner,true);
 await call(handle,'POST',commentPath(own),{account:'bob',key:'owner-key-0302',body:{body:'손님의 순간 댓글'}});
 const list=await call(handle,'GET',commentPath(own),{account:'bob'});
 const seen=Object.fromEntries(list.body.comments.map(comment=>[comment.body,comment]));
 assert.equal(seen['주인의 순간 댓글'].isOwner,true);assert.equal(seen['손님의 순간 댓글'].isOwner,false);
 assert.equal(JSON.stringify(list.body).includes('alice'),false);
});

test('차단한 기록의 순간에는 ♡·댓글을 남길 수 없다',async()=>{
 const {handle,tree}=await setup();
 const own=tree.moments[0].id;
 const blocked=await call(handle,'POST',`/api/community/shares/${SHARE}/block`,{account:'bob'});
 assert.equal(blocked.status,200);
 const reaction=await call(handle,'PUT',reactionPath(own),{account:'bob'});
 assert.equal(reaction.status,403);assert.equal(reaction.body.error.code,'reaction_blocked');
 const comment=await call(handle,'POST',commentPath(own),{account:'bob',key:'block-key-0001',body:{body:'차단 뒤 댓글'}});
 assert.equal(comment.status,403);assert.equal(comment.body.error.code,'comment_blocked');
});

test('잘못된 공유·순간 주소는 404로 닫힌다',async()=>{
 const {handle,tree}=await setup();
 const own=tree.moments[0].id;
 assert.equal((await call(handle,'PUT','/api/community/shares/short/moments/'+own+'/reaction',{account:'bob'})).status,404);
 assert.equal((await call(handle,'PUT',momentPath('..%2Fescape','/reaction'),{account:'bob'})).status,404);
 assert.equal((await call(handle,'GET',momentPath(own,'/stage'))).body.stageId,'stub','무대 조회는 기존 경로로 그대로 간다');
});

test('#1846 2단계: 순간 답글도 같은 순간의 보이는 일반 댓글에만 한 단계로 붙고, 지운 부모는 자리를 남긴다', async () => {
 const {handle,tree}=await setup(),own=tree.moments[0].id,second=tree.moments[1].id;
 const parent=await call(handle,'POST',commentPath(own),{account:'bob',key:'reply-moment-0001',body:{body:'부모 댓글'}});
 assert.equal(parent.status,201);assert.equal(parent.body.comment.parentId,'');
 const reply=await call(handle,'POST',commentPath(own),{account:'alice',key:'reply-moment-0002',body:{body:'주인의 답글',parentId:parent.body.comment.id}});
 assert.equal(reply.status,201);assert.equal(reply.body.comment.parentId,parent.body.comment.id);assert.equal(reply.body.comment.isOwner,true);
 const listed=(await call(handle,'GET',commentPath(own))).body.comments;
 assert.deepEqual(listed.map(row=>[row.body,row.parentId]),[['부모 댓글',''],['주인의 답글',parent.body.comment.id]]);
 // 한 단계만 — 답글의 답글은 거절한다.
 const deep=await call(handle,'POST',commentPath(own),{account:'bob',key:'reply-moment-0003',body:{body:'답글의 답글',parentId:reply.body.comment.id}});
 assert.equal(deep.status,400);assert.equal(deep.body.error.code,'reply_depth_not_allowed');
 // 같은 트리의 다른 순간 댓글은 부모가 될 수 없다(같은 대상 규칙).
 assert.equal((await call(handle,'POST',commentPath(second),{account:'bob',key:'reply-moment-0004',body:{body:'다른 순간에',parentId:parent.body.comment.id}})).status,404);
 // 부모를 지우면 자리 표시로 남고 답글은 그대로 보인다. 지운 부모에는 새 답글을 달 수 없다.
 assert.equal((await call(handle,'DELETE',`/api/community/comments/${parent.body.comment.id}`,{account:'bob'})).status,200);
 const after=(await call(handle,'GET',commentPath(own))).body.comments;
 const placeholder=after.find(row=>row.id===parent.body.comment.id);
 assert.equal(placeholder.deleted,true);assert.equal(placeholder.body,'');assert.equal(placeholder.canDelete,false);
 assert.equal(after.find(row=>row.id===reply.body.comment.id).body,'주인의 답글');
 assert.equal((await call(handle,'POST',commentPath(own),{account:'eve',key:'reply-moment-0005',body:{body:'지운 부모에',parentId:parent.body.comment.id}})).status,404);
});

test('숨긴 공유는 순간 커뮤니티 읽기·쓰기·신고를 닫는다', async () => {
 const {handle,tree,communityRepo}=await setup(), momentId=tree.moments[0].id;
 const comment=await call(handle,'POST',commentPath(momentId),{account:'bob',key:'moment-hidden-seed-1',body:{body:'기존 댓글'}});
 assert.equal(comment.status,201);
 assert.equal((await call(handle,'PUT',reactionPath(momentId),{account:'bob'})).status,200);
 await communityRepo.createReport({productId:PRODUCT,reportId:'moment-hidden-report',shareId:SHARE,subjectId:'moderator',reason:'관리 검토',clientKey:'moment-hidden-report-1'});
 await communityRepo.moderateReport({productId:PRODUCT,reportId:'moment-hidden-report',status:'resolved',visibility:'hidden',actorSubjectId:'moderator'});
 const before=communityRepo.inspect();
 const requests=[
  ['GET',momentPath(momentId),{}],
  ['GET',commentPath(momentId),{}],
  ['POST',commentPath(momentId),{account:'eve',key:'moment-hidden-new-1',body:{body:'추가 댓글'}}],
  ['PUT',reactionPath(momentId),{account:'eve'}],
  ['DELETE',reactionPath(momentId),{account:'bob'}],
  ['PATCH','/api/community/comments/'+comment.body.comment.id,{account:'bob',body:{body:'수정'}}],
  ['DELETE','/api/community/comments/'+comment.body.comment.id,{account:'bob'}],
  ['POST',momentPath(momentId,'/comments/'+comment.body.comment.id+'/report'),{account:'eve',key:'moment-hidden-report-2',body:{reason:'관리 검토'}}]
 ];
 for(const [method,path,options] of requests){
  const response=await call(handle,method,path,options);
  assert.equal(response.status,404,method+' '+path);
  assert.equal(response.body.error.code,'share_not_found',method+' '+path);
 }
 const after=communityRepo.inspect();
 for(const key of ['comments','momentReactions','reports'])
  assert.deepEqual(after[key],before[key],key+' 기존 행 보존');
});

// #1924 42번: 순간 ♡·댓글 요청은 공유된 트리 하나만 검증한다 — 전에는 요청마다 주인 문서 전체(다른 트리까지)를 검증했다.
test('#1924 42번 순간 ♡·댓글 읽기는 공유한 트리만 검증하고 다른 트리는 읽지 않는다',async()=>{
 const {tree,other,workspaceRepo,service}=await setup();
 const stored=await workspaceRepo.load(principal('alice'));
 let otherReads=0;
 const watched={...stored,doc:{...stored.doc,trees:stored.doc.trees.map(item=>{
  if(item.id!==other.id)return item;
  const {moments,...rest}=item;const copy={...rest};
  Object.defineProperty(copy,'moments',{enumerable:true,get(){otherReads+=1;return moments;}});
  return copy;
 })}};
 const load=workspaceRepo.load;
 workspaceRepo.load=async input=>input.subjectId==='alice'?watched:load.call(workspaceRepo,input);
 const stats=await service.stats({shareId:SHARE,momentId:tree.moments[0].id});
 assert.equal(stats.hearts,0,'순간 수는 그대로 읽힌다');
 assert.equal(otherReads,0,'공유하지 않은 다른 트리는 검증하지 않는다');
 // 공유된 트리에 없는 순간(다른 트리의 순간)은 전과 같이 404다.
 await assert.rejects(service.stats({shareId:SHARE,momentId:other.moments[0].id}),error=>error.status===404);
});

// 순간 댓글 신고 저장 뒤 운영 알림(#2039): 신고 번호로 보내고, 시험 계정이 한 신고는 보내지 않는다.
test('순간 댓글 신고는 저장 뒤 rp- 번호로 알리고, 시험 계정 신고는 알리지 않는다',async()=>{
 const sent=[];
 const fetchImpl=async(_url,init)=>{sent.push(JSON.parse(init.body));return {status:202};};
 const notify=createOpsNotifier({url:'https://ops.example.test/api/ops/notify-event',key:'fake-key-for-test',fetchImpl,setTimer:()=>({unref(){}}),clearTimer:()=>{}});
 const {tree,communityRepo,shareRepo,workspaceRepo,visibilityRepo,handle}=await setup({roles:{tester:ROLE_TESTER}});
 const own=tree.moments[0].id;
 const made=await call(handle,'POST',commentPath(own),{account:'bob',key:'report-note-0001',body:{body:'신고될 댓글'}});
 assert.equal(made.status,201);
 let n=0;
 const service=createMomentCommunityService({communityRepo,shareRepo,workspaceRepo,visibilityRepo,productId:PRODUCT,
  admin:{roleFor:async({subjectId})=>subjectId==='tester'?ROLE_TESTER:null},makeId:()=>'rep-'+(++n),now:()=>Date.UTC(2026,10,1),opsNotify:notify});
 await service.reportComment('carol',SHARE,own,made.body.comment.id,'신고 사유 본문','report-key-0001');
 await service.reportComment('tester',SHARE,own,made.body.comment.id,'시험 신고','report-key-0002');
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.deepEqual(sent.map(body=>[body.kind,body.audience,body.source_id,body.title]),[['feedback_new','real','rp-rep-1','[신고] 새 신고 1건']]);
 assert.equal(JSON.stringify(sent).includes('신고 사유 본문'),false);
});

test('#2344 비공개 표식 순간은 공감·댓글·통계에서 없는 순간으로 닫힌다',async()=>{
 const {handle,tree,workspaceRepo}=await setup();
 const secondId=tree.moments[1].id;
 // 저장본의 둘째 순간에 표식을 직접 넣는다(제품 경로가 아니라 저장본에 들어온 경우).
 const stored=await workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 const marked=structuredClone(stored.doc);
 marked.trees.find(t=>t.id===tree.id).moments.find(m=>m.id===secondId).visibility='private';
 await workspaceRepo.commit({productId:PRODUCT,subjectId:'alice',doc:marked,expectedRevision:stored.revision,clientKey:'2344-mark',requestHash:'m'.repeat(64)});
 assert.equal((await call(handle,'GET',momentPath(secondId))).status,404,'표식 순간 통계는 없음');
 assert.equal((await call(handle,'PUT',momentPath(secondId,'/reaction'),{account:'bob'})).status,404,'표식 순간 공감은 없음');
 assert.equal((await call(handle,'GET',momentPath(secondId,'/comments'))).status,404,'표식 순간 댓글은 없음');
 const list=await call(handle,'GET',`/api/community/shares/${SHARE}/moments`);
 assert.equal(list.status,200);
 assert.equal(list.body.stats.some(row=>row.momentId===secondId),false,'공감 목록에 표식 순간 없음');
 assert.equal(list.body.stats.some(row=>row.momentId===tree.moments[0].id),true,'공개 순간은 남음');
});

test('#3376 순간 댓글의 초는 글과 따로 저장하고 0 이상의 수만 받는다',async()=>{
 const {handle,tree,communityRepo,service}=await setup();
 const own=tree.moments[0].id,path=commentPath(own);
 const stored=id=>communityRepo.inspect().comments.find(row=>row.id===id);
 const write=(body,key='sec-key-0001',account='bob')=>call(handle,'POST',path,{account,key,body});
 const made=await write({body:'초를 둔 말',sec:12.3});
 assert.equal(made.status,201);
 assert.equal(made.body.comment.body,'초를 둔 말');
 assert.equal(made.body.comment.sec,12.3);
 assert.equal(stored(made.body.comment.id).sec,12.3);
 assert.equal(stored(made.body.comment.id).body,'초를 둔 말');
 const zero=await write({body:'처음 초',sec:0},'sec-key-0002','carol');
 assert.equal(zero.status,201);assert.equal(zero.body.comment.sec,0);
 const none=await write({body:'영상 전체',sec:null},'sec-key-0003','dave');
 assert.equal(none.status,201);assert.equal(none.body.comment.sec,null);
 const before=communityRepo.inspect().comments.length;
 for(const [i,bad] of [[-1],[-0.1],['12'],[true],[[12]],[{x:12}]].entries()){
  const res=await write({body:'잘못된 초',sec:bad},'sec-bad-'+i,'bad'+i);
  assert.equal(res.status,400,'sec='+JSON.stringify(bad));
  assert.equal(res.body.error.code,'comment_sec_invalid');
 }
 for(const bad of [Number.NaN,Number.POSITIVE_INFINITY,Number.NEGATIVE_INFINITY]){
  await assert.rejects(()=>service.comment('badnum'+String(bad),SHARE,own,'잘못된 수',`sec-bad-num-${String(bad)}`,null,bad),e=>e.status===400&&e.code==='comment_sec_invalid');
 }
 assert.equal(communityRepo.inspect().comments.length,before,'잘못된 초는 저장하지 않는다');
 const legacy='0:12 옛 방식 그대로';
 communityRepo.seedComments([{id:'legacy-sec',productId:PRODUCT,shareId:SHARE,momentId:own,targetKind:'moment',subjectId:'bob',body:legacy,clientKey:'legacy-sec',status:'visible',deletedByRole:null,createdAt:CLOCK,updatedAt:CLOCK}]);
 const old=(await call(handle,'GET',path)).body.comments.find(c=>c.id==='legacy-sec');
 assert.equal(old.body,legacy,'옛 댓글은 글 속 초를 그대로 둔다');
 assert.equal(old.sec,null);
 const replay=await call(handle,'POST',path,{account:'bob',key:'sec-key-0001',body:{body:'두 번째 글',sec:30}});
 assert.equal(replay.status,201);assert.equal(replay.body.comment.id,made.body.comment.id);
 assert.equal(replay.body.comment.body,'초를 둔 말');assert.equal(replay.body.comment.sec,12.3,'같은 요청을 다시 보내도 첫 행 그대로다');
 assert.equal(communityRepo.inspect().comments.filter(c=>c.id===made.body.comment.id).length,1);
 const edited=await call(handle,'PATCH','/api/community/comments/'+made.body.comment.id,{account:'bob',body:{body:'초를 둔 고친 말'}});
 assert.equal(edited.status,200);assert.equal(edited.body.comment.body,'초를 둔 고친 말');assert.equal(edited.body.comment.sec,12.3,'고쳐도 초는 그대로다');
 const reply=await call(handle,'POST',path,{account:'alice',key:'sec-key-reply',body:{body:'초 있는 댓글의 답글',parentId:made.body.comment.id}});
 assert.equal(reply.status,201);assert.equal(reply.body.comment.parentId,made.body.comment.id);assert.equal(reply.body.comment.sec,null);
 const report=await call(handle,'POST',momentPath(own,`/comments/${made.body.comment.id}/report`),{account:'eve',key:'sec-key-report',body:{reason:'확인해 주세요'}});
 assert.equal(report.status,201);
});

test('#3376 순간 댓글 표에 초 칸이 없어도 쓰기는 옛 문장으로 이어 간다',async()=>{
 const calls=[];
 const pool={query:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('INSERT')&&/\bsec\b/.test(sql)){const error=new Error('column "sec" does not exist');error.code='42703';throw error;}
  return {rows:[{comment_id:'old-schema-1',share_id:SHARE,moment_id:'m0',subject_id:'bob',body:'옛 표에 쓴 말',status:'visible',target_kind:'moment',created_at:CLOCK,updated_at:CLOCK,parent_id:null,client_key:'k',edited_at:null}]};
 }};
 const repo=createMomentCommunityRepo({},pool);
 const input={productId:PRODUCT,commentId:'old-schema-1',shareId:SHARE,momentId:'m0',subjectId:'bob',body:'옛 표에 쓴 말',clientKey:'k',parentId:null,sec:12};
 const row=await repo.createMomentComment(input);
 assert.equal(row.id,'old-schema-1');assert.equal(row.body,'옛 표에 쓴 말');assert.equal(row.sec,null);
 assert.equal(calls.filter(c=>c.sql.includes('INSERT')).length,2,'초 칸이 없으면 초 없이 다시 넣는다');
 calls.length=0;
 await repo.createMomentComment({...input,commentId:'old-schema-2',sec:null});
 assert.equal(calls.filter(c=>c.sql.includes('INSERT')).length,1);
 assert.equal(/\bsec\b/.test(calls[0].sql),false,'초가 없으면 처음부터 옛 문장을 쓴다');
});
