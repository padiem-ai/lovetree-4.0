import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree,editTree,addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryFollowRepo} from '../server/testing/memory-follow-repo.js';
import {FOLLOW_DAILY_LIMIT,FOLLOW_LIMIT} from '../server/db/follows-postgres.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {ApiError} from '../server/errors.js';
import {AI_PAGE_MAX,FRESH_DAYS,OWNER_PAGE_MAX,OWNER_RUN_MAX,PEOPLE_PAGE,PEOPLE_PAGE_MAX,groupPeople,mixPeople,ownerRunPage} from '../server/people-mix.js';

// #2824 A 시험(서버): 사람 중심 둘러보기 — 묶기·섞기 숫자, 공개 규칙, 로그아웃 읽기, 응답 키 허용 목록,
// 팔로우 상한, 좁힌 목록의 같은 사람 제한. 가짜 저장소로 돌린다 — SQL은 격리 PostgreSQL 시험이 맡는다.
const PRODUCT='lovetree-test';
const HOUR=60*60*1000,DAY=24*HOUR;
const NOW=Date.UTC(2026,11,10,3); // 목요일 낮 12시(KST) — 이번 주 표가 같은 주에 들어온다
const CLOCK='2026-12-01T00:00:00.000Z';
const PHOTO='https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
const iso=ms=>new Date(ms).toISOString();
const principal=subjectId=>({productId:PRODUCT,subjectId});
const pad=n=>String(n).padStart(2,'0');

// ── 순수 계산(server/people-mix.js) ─────────────────────────────────────────────
let seq=0;
// 트리 줄 하나. 기본은 오래전에 처음 나온(새 사람이 아닌) 사람의 트리다.
const row=(subjectId,{at=NOW-DAY,first=NOW-90*DAY,votes=0,ai=false}={})=>({
 subjectId,handle:'fan_'+subjectId,shareId:'sh-'+subjectId+'-'+String(++seq).padStart(4,'0'),
 activityAt:at,createdAt:at,discoverAt:first,votes,ai
});
function pagesOf(people,options={}){
 const pages=[];let cursor='';
 for(let guard=0;guard<40;guard++){
  const page=mixPeople(people,{now:NOW,...options,cursor});
  pages.push(page.people);
  if(!page.nextCursor)return pages;
  cursor=page.nextCursor;
 }
 assert.fail('쪽 넘기기가 끝나지 않았습니다.');
}
const names=people=>people.map(person=>person.subjectId);

test('#2824 묶기: 한 사람은 한 장이고 대표는 가장 최근 활동한 트리(인기순은 이번 주 표가 가장 많은 트리)다',()=>{
 const old=row('a',{at:NOW-5*DAY,votes:9,first:NOW-100*DAY});
 const recent=row('a',{at:NOW-1*DAY,votes:1,first:NOW-50*DAY});
 const middle=row('a',{at:NOW-3*DAY,votes:2,first:NOW-70*DAY});
 const other=row('b',{at:NOW-2*DAY});
 const latest=groupPeople([old,recent,middle,other]);
 assert.equal(latest.length,2,'사람 수만큼만 나온다');
 const a=latest.find(person=>person.subjectId==='a');
 assert.equal(a.treeCount,3);
 assert.equal(a.shareId,recent.shareId,'최신순 대표 = 가장 최근 활동한 트리');
 assert.equal(a.lastActivityAt,NOW-1*DAY);
 assert.equal(a.firstAt,NOW-100*DAY,'처음 나온 때 = 보이는 트리 중 가장 이른 소개 시각');
 const popular=groupPeople([old,recent,middle,other],{popular:true});
 assert.equal(popular.find(person=>person.subjectId==='a').shareId,old.shareId,'인기순 대표 = 이번 주 표가 가장 많은 트리');
});

test('#2824 섞기: 12장 중 1·4·7·10번째가 새 사람 자리이고, 남은 새 사람은 다음 쪽으로 넘어가며 아무도 두 번 나오지 않는다',()=>{
 const rows=[];
 for(let i=1;i<=20;i++)rows.push(row('o'+pad(i),{at:NOW-i*HOUR}));
 for(let i=1;i<=6;i++)rows.push(row('f'+i,{at:NOW-40*DAY-i*HOUR,first:NOW-i*DAY}));
 const pages=pagesOf(groupPeople(rows));
 assert.equal(PEOPLE_PAGE,12);
 assert.deepEqual(names(pages[0]),['f1','o01','o02','f2','o03','o04','f3','o05','o06','f4','o07','o08']);
 assert.deepEqual(pages[0].map((person,index)=>person.fresh?index+1:0).filter(Boolean),[1,4,7,10],'새 사람 표시는 1·4·7·10번째에만 붙는다');
 assert.deepEqual(names(pages[1]),['f5','o09','o10','f6','o11','o12','o13','o14','o15','o16','o17','o18'],'새 사람이 떨어진 자리는 나머지가 채운다');
 assert.deepEqual(names(pages[2]),['o19','o20']);
 const all=pages.flatMap(names);
 assert.equal(all.length,26);
 assert.equal(new Set(all).size,26,'같은 사람이 다시 나오지 않는다');
});

test('#2824 섞기: 새 사람이 없으면 나머지가, 새 사람뿐이면 새 사람이 한 쪽을 채운다 — 14일 경계는 포함한다',()=>{
 const onlyOld=[];
 for(let i=1;i<=13;i++)onlyOld.push(row('o'+pad(i),{at:NOW-i*HOUR}));
 const oldPages=pagesOf(groupPeople(onlyOld));
 assert.deepEqual(oldPages.map(page=>page.length),[12,1]);
 assert.equal(oldPages.flat().some(person=>person.fresh),false);
 const onlyFresh=[];
 for(let i=1;i<=5;i++)onlyFresh.push(row('f'+i,{first:NOW-i*DAY}));
 const freshPages=pagesOf(groupPeople(onlyFresh));
 assert.deepEqual(freshPages.map(names),[['f1','f2','f3','f4','f5']],'처음 나온 때가 최근인 순서');
 assert.equal(freshPages[0].every(person=>person.fresh),true);
 assert.equal(FRESH_DAYS,14);
 const edge=mixPeople(groupPeople([row('in',{first:NOW-14*DAY}),row('out',{first:NOW-14*DAY-1})]),{now:NOW}).people;
 assert.deepEqual(edge.map(person=>[person.subjectId,person.fresh]),[['in',true],['out',false]]);
});

test('#2824 섞기: AI 명예회원은 한 쪽에 최대 4장이고 넘친 사람은 버리지 않고 다음 쪽으로 미룬다',()=>{
 const rows=[];
 for(let i=1;i<=10;i++)rows.push(row('a'+pad(i),{at:NOW-i*60*1000,ai:true}));
 for(let i=1;i<=10;i++)rows.push(row('h'+pad(i),{at:NOW-HOUR-i*60*1000}));
 for(const mode of ['latest','popular']){
  const pages=pagesOf(groupPeople(rows,{popular:mode==='popular'}),{mode});
  assert.equal(AI_PAGE_MAX,4);
  for(const page of pages)assert.ok(page.filter(person=>person.ai).length<=4,mode+': 한 쪽의 AI 명예회원은 4장 이하');
  assert.equal(pages[0].length,12,mode);
  assert.equal(pages[0].filter(person=>person.ai).length,4,mode);
  const all=pages.flatMap(names);
  assert.equal(all.length,20,mode+': 미룬 사람도 끝까지 다 나온다');
  assert.equal(new Set(all).size,20,mode);
 }
 const follow=pagesOf(groupPeople(rows),{mode:'follow'});
 assert.equal(follow[0].filter(person=>person.ai).length,10,'팔로우 범위는 내가 고른 사람이라 상한이 없다');
});

test('#2824 섞기: 인기순·팔로우 범위에는 새 사람 자리가 없고, 다른 정렬의 커서나 깨진 커서는 맨 위부터 읽는다',()=>{
 const rows=[row('x',{first:NOW-DAY,votes:0,at:NOW-5*DAY}),row('p1',{votes:5,at:NOW-3*DAY}),row('p2',{votes:3,at:NOW-DAY}),row('p3',{votes:4,at:NOW-2*DAY})];
 const popular=mixPeople(groupPeople(rows,{popular:true}),{now:NOW,mode:'popular'});
 assert.deepEqual(names(popular.people),['p1','p3','p2','x'],'이번 주 표 많은 순');
 assert.equal(popular.people.some(person=>person.fresh),false);
 const follow=mixPeople(groupPeople(rows),{now:NOW,mode:'follow'});
 assert.deepEqual(names(follow.people),['p2','p3','p1','x'],'최근 활동순');
 assert.equal(follow.people.some(person=>person.fresh),false);
 const many=[];
 for(let i=1;i<=15;i++)many.push(row('m'+pad(i),{at:NOW-i*HOUR,votes:20-i}));
 const first=mixPeople(groupPeople(many,{popular:true}),{now:NOW,mode:'popular'});
 assert.ok(first.nextCursor);
 assert.equal(first.nextCursor.length<=600&&/^[A-Za-z0-9_-]+$/.test(first.nextCursor),true);
 const top=names(mixPeople(groupPeople(many),{now:NOW}).people);
 assert.deepEqual(names(mixPeople(groupPeople(many),{now:NOW,cursor:first.nextCursor}).people),top,'다른 정렬에서 온 커서');
 assert.deepEqual(names(mixPeople(groupPeople(many),{now:NOW,cursor:'not-a-cursor'}).people),top,'깨진 커서');
});

const runsOk=owners=>owners.every((owner,index)=>index<OWNER_RUN_MAX||!owners.slice(index-OWNER_RUN_MAX,index).every(value=>value===owner));
const countsOk=owners=>Math.max(0,...Object.values(owners.reduce((map,owner)=>({...map,[owner]:(map[owner]||0)+1}),{})))<=OWNER_PAGE_MAX;

test('#2824 좁힌 목록: 같은 사람은 연달아 최대 2장·한 쪽 최대 3장이고 넘친 카드는 뒤로 미룬다(버리지 않는다)',()=>{
 const rows=[];
 for(let i=1;i<=5;i++)rows.push(row('big',{at:NOW-i*HOUR}));
 for(let i=1;i<=12;i++)rows.push(row('o'+pad(i),{at:NOW-DAY-i*HOUR}));
 const owner=new Map(rows.map(item=>[item.shareId,item.subjectId]));
 const first=ownerRunPage(rows,{limit:12});
 const second=ownerRunPage(rows,{limit:12,cursor:first.nextCursor});
 assert.equal(OWNER_RUN_MAX,2);
 assert.equal(OWNER_PAGE_MAX,3);
 for(const page of [first,second]){
  const owners=page.shareIds.map(id=>owner.get(id));
  assert.equal(runsOk(owners),true,'연달아 3장이 없다');
  assert.equal(countsOk(owners),true,'한 쪽에 4장이 없다');
 }
 assert.deepEqual(first.shareIds.map(id=>owner.get(id)),['big','big','o01','big','o02','o03','o04','o05','o06','o07','o08','o09']);
 assert.deepEqual(second.shareIds.map(id=>owner.get(id)),['big','big','o10','o11','o12'],'미뤄진 카드는 다음 쪽 맨 앞에 나온다');
 assert.equal(second.nextCursor,null);
 const all=[...first.shareIds,...second.shareIds];
 assert.equal(new Set(all).size,rows.length,'넘친 카드도 빠짐없이 한 번씩 나온다');
 assert.equal(first.total,17);
 // 그 사람 것만 남으면 그대로 낸다 — 검색 결과를 숨기지 않는다.
 const alone=rows.filter(item=>item.subjectId==='big');
 assert.deepEqual(ownerRunPage(alone,{limit:12}).shareIds,alone.map(item=>item.shareId));
});

// ── 서비스·창구(가짜 저장소) ────────────────────────────────────────────────────
const subjectOf=id=>'acct-'+id+'-internal';
const handleOf=id=>'fan_'+id;
const READER=subjectOf('reader'),OTHER=subjectOf('other');
// people: [{id, trees:[{key, at, first?, artist?, moments?}]}] — key는 시험에서 공유를 찾는 이름이다.
async function world({people,roles={},privateOwners=[],discoverOff=[]}={}){
 const clock={now:NOW};
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const shareRepo=createMemoryShareRepo();
 const handles=new Map([[READER,handleOf('reader')],[OTHER,handleOf('other')]]);
 const rows=[],shareOf={};let n=0;
 for(const person of people){
  const subjectId=subjectOf(person.id);
  handles.set(subjectId,handleOf(person.id));
  const trees=[],specs=[];
  for(const spec of person.trees){
   let tree=createTree({subject:'좋아하는 대상',title:'첫 순간',note:'기록',emotion:'설렘',date:'2026-12-01',url:PHOTO},CLOCK);
   tree=editTree(tree,{title:'트리 '+spec.key,subject:tree.subject,coverMomentId:''});
   tree.moments[0].keywords=spec.artist?['가수:'+spec.artist]:[];
   while(tree.moments.length<3)tree=addMoment(tree,{title:'담은 순간',note:'기록',emotion:'설렘',date:'2026-12-01',url:''},tree.moments[0].id,CLOCK);
   trees.push(tree);specs.push(spec);
  }
  await workspace.write(principal(subjectId),{state:{version:1,trees},expectedRevision:0,clientKey:'seed'});
  for(const [index,tree] of trees.entries()){
   const spec=specs[index];
   const shareId='pshare'+String(++n).padStart(18,'0');
   const created=await shareRepo.create({productId:PRODUCT,shareId,subjectId,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:spec.moments??tree.moments.length});
   rows.push({...created,createdAt:iso(spec.at),discoverAt:iso(spec.first??NOW-90*DAY)});
   shareOf[spec.key]=shareId;
  }
 }
 const handleRepo={
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles.has(id)).map(id=>[id,{handle:handles.get(id)}])),
  subjectForHandle:async({handle})=>[...handles].find(([,value])=>value===handle)?.[0]||null
 };
 const roleFor=async({subjectId})=>roles[subjectId.replace(/^acct-|-internal$/g,'')]??null;
 const hidden=list=>(p,subjectId)=>list.map(subjectOf).includes(subjectId);
 let followRepo=null;
 const communityRepo=createMemoryCommunityRepo({
  isPrivateTree:hidden(privateOwners),
  isDiscoverOn:(p,subjectId)=>!hidden(discoverOff)(p,subjectId),
  isFollowed:(p,viewer,owner)=>followRepo.isFollowing({productId:p,followerSubjectId:viewer,followeeSubjectId:owner}),
  onBlock:(p,a,b)=>followRepo.dropPair({productId:p,first:a,second:b}),
  roleFor,now:()=>iso(clock.now)
 });
 followRepo=createMemoryFollowRepo({communityRepo,handleRepo,now:()=>iso(clock.now)});
 communityRepo.seedShares(rows);
 let id=0;
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:{roleFor},makeId:()=>String(++id).padStart(24,'c'),now:()=>clock.now,handleRepo,followRepo});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createCommunityHandler({authenticate,service,productId:PRODUCT});
 const call=(method,path,{account,query}={})=>handle({method,path,query:new URLSearchParams(query||''),headers:account?{account}:{},body:''});
 return {clock,communityRepo,followRepo,shareOf,get:(path,query,account)=>call('GET',path,{query,account}),put:(path,account)=>call('PUT',path,{account})};
}
const handlesIn=response=>response.body.items.map(item=>item.owner.handle);
const one=(id,at,extra={})=>({id,trees:[{key:id,at,...extra}]});
const INTERNAL=/acct-|-internal|subjectId|email/i;

test('#2824 사람 목록: 로그아웃도 읽고, 사람당 한 장·자동 대표이며 응답 키는 허용 목록뿐이다',async()=>{
 const data=await world({people:[
  {id:'a',trees:[{key:'a-old',at:NOW-5*DAY},{key:'a-new',at:NOW-1*DAY}]},
  one('b',NOW-2*DAY),
  {id:'c',trees:[{key:'c-one',at:NOW-3*DAY},{key:'c-two',at:NOW-4*DAY}]}
 ]});
 const res=await data.get('/api/community/people');
 assert.equal(res.status,200,'로그인 없이 읽는다');
 assert.equal(JSON.stringify(res.headers).toLowerCase().includes('no-store'),true);
 assert.deepEqual(Object.keys(res.body).sort(),['counts','items','nextCursor']);
 assert.deepEqual(res.body.counts,{people:3});
 assert.equal(res.body.nextCursor,null);
 assert.deepEqual(handlesIn(res),['fan_a','fan_b','fan_c'],'사람은 최근 활동순, 한 사람은 한 번');
 assert.deepEqual(res.body.items.map(item=>item.treeCount),[2,1,2]);
 assert.equal(res.body.items[0].card.shareId,data.shareOf['a-new'],'대표 = 가장 최근 활동한 트리');
 assert.equal(res.body.items[0].lastActivityAt,iso(NOW-1*DAY));
 const trees=await data.get('/api/community/shares');
 for(const item of res.body.items){
  // 사람 정보는 이 일곱 칸뿐이다 — 이름·이메일·내부 번호 칸이 하나라도 섞이면 여기서 깨진다.
  assert.deepEqual(Object.keys(item).sort(),['bio','card','fresh','lastActivityAt','owner','representative','treeCount']);
  assert.deepEqual(Object.keys(item.owner).sort(),['aiTester','handle']);
  assert.equal(item.bio,null,'한마디는 다음 단계 전까지 항상 비어 있다');
  assert.equal(item.representative,'auto');
  assert.equal(item.fresh,false);
  const same=trees.body.items.find(tree=>tree.shareId===item.card.shareId);
  assert.deepEqual(Object.keys(item.card).sort(),Object.keys(same).sort(),'카드는 트리 목록의 카드와 같은 칸만 싣는다');
  assert.deepEqual(Object.keys(item.card.owner),['handle']);
  assert.equal(item.card.owner.handle,item.owner.handle);
 }
 assert.equal(INTERNAL.test(JSON.stringify(res.body)),false,'내부 계정 번호·이메일이 응답에 없다');
 const signed=await data.get('/api/community/people','',READER);
 assert.deepEqual(Object.keys(signed.body.items[0]).sort(),['bio','card','following','fresh','lastActivityAt','owner','representative','treeCount'],'로그인하면 following 한 칸만 더 온다');
 assert.deepEqual(signed.body.items.map(item=>item.following),[false,false,false]);
 assert.equal(INTERNAL.test(JSON.stringify(signed.body)),false);
});

test('#2824 사람 목록: 쪽 크기는 기본 12·최대 24이고 다음 쪽에 같은 사람이 다시 나오지 않으며, 새 사람은 1·4번째에 온다',async()=>{
 const people=[one('f1',NOW-30*DAY,{first:NOW-2*DAY}),one('f2',NOW-31*DAY,{first:NOW-5*DAY})];
 for(let i=1;i<=12;i++)people.push(one('o'+pad(i),NOW-i*HOUR));
 const data=await world({people});
 const first=await data.get('/api/community/people');
 assert.equal(first.body.items.length,12);
 assert.deepEqual(first.body.items.map((item,index)=>item.fresh?[index+1,item.owner.handle]:null).filter(Boolean),[[1,'fan_f1'],[4,'fan_f2']]);
 assert.deepEqual(first.body.counts,{people:14});
 assert.ok(first.body.nextCursor);
 const second=await data.get('/api/community/people','cursor='+encodeURIComponent(first.body.nextCursor));
 assert.deepEqual(handlesIn(second),['fan_o11','fan_o12']);
 assert.equal(second.body.nextCursor,null);
 assert.equal(new Set([...handlesIn(first),...handlesIn(second)]).size,14);
 assert.equal((await data.get('/api/community/people','limit=5')).body.items.length,5);
 assert.equal(PEOPLE_PAGE_MAX,24);
 assert.equal((await data.get('/api/community/people','limit=99')).body.items.length,14,'24장을 넘겨 달라고 해도 한도 안에서만 준다');
});

test('#2824 공개 규칙: 비공개·소개 끔·순간 부족·시험 계정·정지·운영 숨김은 사람 목록에 나오지 않는다',async()=>{
 const data=await world({
  people:[one('ok',NOW-1*HOUR),one('priv',NOW-2*HOUR),one('off',NOW-3*HOUR),one('few',NOW-4*HOUR,{moments:1}),one('tester',NOW-5*HOUR),
   one('susp',NOW-6*HOUR),one('gone',NOW-7*HOUR),one('ai',NOW-8*HOUR),
   {id:'half',trees:[{key:'half-hidden',at:NOW-9*HOUR},{key:'half-shown',at:NOW-10*HOUR}]}],
  roles:{tester:'tester',ai:'ai_customer'},privateOwners:['priv'],discoverOff:['off']
 });
 await data.communityRepo.applySanction({productId:PRODUCT,subjectId:subjectOf('susp'),kind:'suspend',reason:'시험',endsAt:iso(NOW+30*DAY),actorSubjectId:'admin'});
 for(const key of ['gone','half-hidden'])await data.communityRepo.setShareHidden({productId:PRODUCT,shareId:data.shareOf[key],hidden:true,actorSubjectId:'admin',reason:'시험'});
 const res=await data.get('/api/community/people');
 const shown=handlesIn(res);
 assert.equal(shown.includes('fan_ok'),true);
 assert.equal(shown.includes('fan_priv'),false,'비공개 트리뿐인 사람');
 assert.equal(shown.includes('fan_off'),false,'둘러보기 소개를 끈 사람');
 assert.equal(shown.includes('fan_few'),false,'순간이 모자란 트리뿐인 사람');
 assert.equal(shown.includes('fan_tester'),false,'시험 계정');
 assert.equal(shown.includes('fan_susp'),false,'정지 중인 사람');
 assert.equal(shown.includes('fan_gone'),false,'운영이 숨긴 트리뿐인 사람');
 const half=res.body.items.find(item=>item.owner.handle==='fan_half');
 assert.equal(half.card.shareId,data.shareOf['half-shown'],'운영이 숨긴 트리는 대표가 될 수 없다');
 assert.equal(half.treeCount,1,'트리 수도 보이는 것만 센다');
 assert.equal(res.body.items.find(item=>item.owner.handle==='fan_ai').owner.aiTester,true,'AI 명예회원 표시');
 assert.deepEqual(shown,['fan_ok','fan_ai','fan_half']);
 assert.deepEqual(res.body.counts,{people:3});
});

test('#2824 공개 규칙: 서로 차단한 사람과 내가 가린 사람·트리는 그 사람에게만 빠진다',async()=>{
 const data=await world({people:[one('ok',NOW-1*HOUR),one('mine',NOW-2*HOUR),one('theirs',NOW-3*HOUR),one('muted',NOW-4*HOUR),
  {id:'part',trees:[{key:'part-muted',at:NOW-5*HOUR},{key:'part-shown',at:NOW-6*HOUR}]}]});
 await data.communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:READER,blockedSubjectId:subjectOf('mine')});
 await data.communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:subjectOf('theirs'),blockedSubjectId:READER});
 await data.communityRepo.upsertViewerHide({productId:PRODUCT,subjectId:READER,kind:'owner',itemId:'fan_muted',title:'',hiddenAt:iso(NOW)});
 await data.communityRepo.upsertViewerHide({productId:PRODUCT,subjectId:READER,kind:'tree',itemId:data.shareOf['part-muted'],title:'',hiddenAt:iso(NOW)});
 const reader=await data.get('/api/community/people','',READER);
 assert.deepEqual(handlesIn(reader),['fan_ok','fan_part']);
 assert.equal(handlesIn(reader).includes('fan_mine'),false,'내가 차단한 사람');
 assert.equal(handlesIn(reader).includes('fan_theirs'),false,'나를 차단한 사람');
 assert.equal(handlesIn(reader).includes('fan_muted'),false,'내가 그만 보기로 가린 사람');
 const part=reader.body.items[1];
 assert.equal(part.card.shareId,data.shareOf['part-shown'],'내가 가린 트리는 대표가 되지 않는다');
 assert.equal(part.treeCount,1);
 assert.deepEqual(reader.body.counts,{people:2});
 for(const account of [OTHER,undefined]){
  const others=await data.get('/api/community/people','',account);
  assert.deepEqual(handlesIn(others),['fan_ok','fan_mine','fan_theirs','fan_muted','fan_part'],'다른 사람·로그아웃에게는 그대로 보인다');
  assert.equal(others.body.items[4].card.shareId,data.shareOf['part-muted']);
 }
});

test('#2824 팔로우 범위: 로그인해야 읽고, 팔로우한 사람만 사람당 한 장으로 나온다',async()=>{
 const data=await world({people:[
  {id:'a',trees:[{key:'a-old',at:NOW-5*DAY},{key:'a-new',at:NOW-1*DAY}]},
  one('b',NOW-2*DAY),one('c',NOW-3*DAY,{first:NOW-1*DAY})
 ]});
 assert.equal((await data.get('/api/community/people','scope=follow')).status,401,'팔로우 범위는 로그인이 필요하다');
 assert.deepEqual((await data.get('/api/community/people','scope=follow',READER)).body,{items:[],nextCursor:null,counts:{people:0}},'팔로우 0명');
 for(const id of ['a','c'])assert.equal((await data.put('/api/community/follows/fan_'+id,READER)).status,200);
 const follow=await data.get('/api/community/people','scope=follow',READER);
 assert.deepEqual(handlesIn(follow),['fan_a','fan_c']);
 assert.deepEqual(follow.body.items.map(item=>item.following),[true,true]);
 assert.deepEqual(follow.body.items.map(item=>item.fresh),[false,false],'팔로우 범위에는 새 사람 자리가 없다');
 assert.equal(follow.body.items[0].card.shareId,data.shareOf['a-new']);
 assert.deepEqual(follow.body.counts,{people:2});
 const all=await data.get('/api/community/people','',READER);
 assert.deepEqual(all.body.items.map(item=>[item.owner.handle,item.following]),[['fan_c',true],['fan_a',true],['fan_b',false]],'전체 범위는 팔로우 여부만 표시한다(새 사람 c가 첫 자리)');
 assert.equal(INTERNAL.test(JSON.stringify([follow.body,all.body])),false);
});

test('#2824 인기순: 사람당 이번 주 표가 가장 많은 트리가 대표이고 표 많은 사람이 먼저 온다',async()=>{
 const data=await world({people:[
  {id:'p',trees:[{key:'p-quiet',at:NOW-1*DAY},{key:'p-loved',at:NOW-6*DAY}]},
  one('q',NOW-2*DAY),one('r',NOW-3*HOUR,{first:NOW-1*DAY})
 ]});
 for(const voter of ['v1','v2'])assert.equal((await data.put('/api/community/shares/'+data.shareOf['p-loved']+'/favorite',subjectOf(voter))).status,200);
 assert.equal((await data.put('/api/community/shares/'+data.shareOf.q+'/favorite',subjectOf('v1'))).status,200);
 const popular=await data.get('/api/community/people','sort=popular');
 assert.deepEqual(handlesIn(popular),['fan_p','fan_q','fan_r']);
 assert.equal(popular.body.items[0].card.shareId,data.shareOf['p-loved']);
 assert.equal(popular.body.items.some(item=>item.fresh),false,'인기순에는 새 사람 자리가 없다');
 const latest=await data.get('/api/community/people');
 assert.equal(latest.body.items.find(item=>item.owner.handle==='fan_p').card.shareId,data.shareOf['p-quiet']);
 assert.equal(latest.body.items[0].owner.handle,'fan_r','최신순은 새 사람이 첫 자리');
});

test('#2824 AI 명예회원: 한 쪽 12장 중 최대 4장이고 넘친 사람은 다음 쪽에 나온다',async()=>{
 const people=[],roles={};
 for(let i=1;i<=6;i++){people.push(one('ai'+i,NOW-i*60*1000));roles['ai'+i]='ai_customer';}
 for(let i=1;i<=9;i++)people.push(one('h'+i,NOW-HOUR-i*60*1000));
 const data=await world({people,roles});
 const first=await data.get('/api/community/people');
 assert.equal(first.body.items.length,12);
 assert.equal(first.body.items.filter(item=>item.owner.aiTester).length,4);
 const second=await data.get('/api/community/people','cursor='+encodeURIComponent(first.body.nextCursor));
 assert.deepEqual(handlesIn(second).sort(),['fan_ai5','fan_ai6','fan_h9']);
 assert.equal(new Set([...handlesIn(first),...handlesIn(second)]).size,15,'미룬 사람도 빠지지 않는다');
});

test('#2824 좁힌 목록(가수): 트리 단위 그대로, 같은 사람은 연달아 2장·한 쪽 3장까지이고 넘친 카드는 다음 쪽에 나온다',async()=>{
 const people=[{id:'big',trees:[1,2,3,4,5].map(i=>({key:'big-'+i,at:NOW-i*HOUR,artist:'모아'}))}];
 for(let i=1;i<=12;i++)people.push(one('o'+pad(i),NOW-DAY-i*HOUR,{artist:'모아'}));
 people.push(one('else',NOW-30*60*1000,{artist:'다른'}));
 const data=await world({people});
 const query='artist='+encodeURIComponent('모아');
 const first=await data.get('/api/community/shares',query);
 assert.equal(first.status,200);
 assert.equal(first.body.items.length,12);
 const second=await data.get('/api/community/shares',query+'&cursor='+encodeURIComponent(first.body.nextCursor));
 for(const page of [first,second]){
  const owners=page.body.items.map(item=>item.owner.handle);
  assert.equal(runsOk(owners),true,'같은 사람이 연달아 3장 나오지 않는다');
  assert.equal(countsOk(owners),true,'같은 사람이 한 쪽에 4장 나오지 않는다');
  assert.equal(owners.includes('fan_else'),false);
 }
 assert.deepEqual(first.body.items.slice(0,4).map(item=>item.owner.handle),['fan_big','fan_big','fan_o01','fan_big']);
 assert.equal(first.body.items.filter(item=>item.owner.handle==='fan_big').length,3);
 assert.deepEqual(second.body.items.slice(0,2).map(item=>item.owner.handle),['fan_big','fan_big'],'미뤄진 카드는 다음 쪽 앞에 나온다');
 assert.equal(second.body.nextCursor,null);
 const ids=[...first.body.items,...second.body.items].map(item=>item.shareId);
 assert.equal(ids.length,17);
 assert.equal(new Set(ids).size,17,'넘친 카드도 한 번씩 다 나온다');
 assert.equal(first.body.totalVisible,17);
 // 필터 없는 트리 목록은 바꾸지 않는다 — 최근 활동순 그대로다.
 const plain=await data.get('/api/community/shares');
 assert.deepEqual(plain.body.items.slice(0,6).map(item=>item.owner.handle),['fan_else','fan_big','fan_big','fan_big','fan_big','fan_big']);
});

test('#2824 팔로우 상한: 하루 200명·모두 5000명 — 넘으면 429로 알리고, 하루가 지나면 다시 된다',async()=>{
 assert.equal(FOLLOW_DAILY_LIMIT,200);
 assert.equal(FOLLOW_LIMIT,5000);
 const data=await world({people:[one('t1',NOW-1*HOUR),one('t2',NOW-2*HOUR),one('t3',NOW-3*HOUR)]});
 const seed=(first,count,createdAt)=>{for(let i=first;i<first+count;i++)data.followRepo.seed({productId:PRODUCT,followerSubjectId:READER,followeeSubjectId:'slot-'+i,createdAt});};
 seed(0,FOLLOW_DAILY_LIMIT-1,iso(NOW-HOUR));
 assert.equal((await data.put('/api/community/follows/fan_t1',READER)).status,200,'200번째까지는 된다');
 const daily=await data.put('/api/community/follows/fan_t2',READER);
 assert.equal(daily.status,429);
 assert.equal(daily.body.error.code,'follow_daily_limit_reached');
 assert.equal((await data.put('/api/community/follows/fan_t1',READER)).body.following,true,'이미 팔로우한 사람은 그대로다');
 assert.equal((await data.get('/api/community/follows/fan_t2','',READER)).body.following,false);
 data.clock.now=NOW+25*HOUR;
 assert.equal((await data.put('/api/community/follows/fan_t2',READER)).status,200,'24시간이 지나면 다시 팔로우할 수 있다');
 seed(1000,FOLLOW_LIMIT-FOLLOW_DAILY_LIMIT-1,iso(NOW-30*DAY));
 const total=await data.put('/api/community/follows/fan_t3',READER);
 assert.equal(total.status,429);
 assert.equal(total.body.error.code,'follow_limit_reached');
});

// #3376 디자인 답 33: 러비 목록의 [새로] 차례 — 첫 트리를 공개한 때가 이른 사람부터.
test('#3376 새 차례(newest): 처음 공개한 트리 때 순, 새 사람 자리 없음, 쪽 넘김에 겹침·빠짐 없음', ()=>{
 const rows=[
  row('a',{at:NOW-10*DAY,createdAt:NOW-10*DAY}),
  row('a',{at:NOW-1*DAY,createdAt:NOW-1*DAY}),
  row('b',{at:NOW-5*DAY,createdAt:NOW-5*DAY}),
  row('c',{at:NOW-2*DAY,createdAt:NOW-2*DAY}),
  row('d',{at:NOW-3*DAY,createdAt:NOW-3*DAY,first:NOW-1*DAY})
 ];
 const people=groupPeople(rows);
 assert.equal(people.find(p=>p.subjectId==='a').firstSharedAt,NOW-10*DAY,'보이는 트리 가운데 가장 먼저 공개한 때');
 const page=mixPeople(people,{now:NOW,mode:'newest',limit:2});
 assert.deepEqual(names(page.people),['c','d'],'처음 공개한 때가 최근인 사람부터');
 assert.equal(page.people.some(p=>p.fresh),false,'새 사람 자리를 따로 두지 않는다');
 const second=mixPeople(people,{now:NOW,mode:'newest',limit:2,cursor:page.nextCursor});
 assert.deepEqual(names(second.people),['b','a']);
 assert.equal(second.nextCursor,null);
 assert.equal(new Set([...names(page.people),...names(second.people)]).size,4,'겹치거나 빠지는 사람이 없다');
});

test('#3376 사람 목록 sort=newest: 처음 공개한 때 순, 다음 쪽, 숨김·차단·정지, 모르는 sort', async()=>{
 const people=[
  {id:'a',trees:[{key:'a-old',at:NOW-10*DAY},{key:'a-new',at:NOW-1*DAY}]},
  {id:'b',trees:[{key:'b-one',at:NOW-5*DAY}]},
  {id:'c',trees:[{key:'c-one',at:NOW-2*DAY}]},
  {id:'d',trees:[{key:'d-one',at:NOW-3*DAY}]}
 ];
 const data=await world({people});
 const res=await data.get('/api/community/people','sort=newest');
 assert.equal(res.status,200);
 assert.deepEqual(handlesIn(res),['fan_c','fan_d','fan_b','fan_a'],'처음 공개한 트리 때가 최근인 사람부터');
 assert.equal(res.headers['x-lt-people-sort'],'newest','새 차례를 아는 서버 표시');
 assert.deepEqual(Object.keys(res.body).sort(),['counts','items','nextCursor'],'응답 칸은 그대로');
 assert.equal(INTERNAL.test(JSON.stringify(res.body)),false,'정확한 시각·내부 계정 번호가 응답에 없다');
 // 다음 쪽: 사람이 많아도 겹치거나 빠지지 않는다
 const many=[];for(let i=1;i<=15;i++)many.push(one('n'+pad(i),NOW-i*HOUR));
 const paging=await world({people:many});
 const first=await paging.get('/api/community/people','sort=newest&limit=5');
 const second=await paging.get('/api/community/people','sort=newest&limit=5&cursor='+encodeURIComponent(first.body.nextCursor));
 const third=await paging.get('/api/community/people','sort=newest&limit=5&cursor='+encodeURIComponent(second.body.nextCursor));
 const seen=[...handlesIn(first),...handlesIn(second),...handlesIn(third)];
 assert.equal(seen.length,15); assert.equal(new Set(seen).size,15,'다음 쪽에 같은 사람이 다시 나오지 않는다');
 assert.deepEqual(seen,Array.from({length:15},(_,i)=>'fan_n'+pad(i+1)),'처음 공개한 때가 최근인 순서');
 // 숨김: 가장 먼저 공개한 트리를 숨기면 그다음 보이는 트리의 때로 옮겨 가고, 되살리면 돌아온다
 const hidden=await data.get('/api/community/people','sort=newest');
 await data.communityRepo.setShareHidden({productId:PRODUCT,shareId:data.shareOf['a-old'],hidden:true,actorSubjectId:'admin',reason:'시험'});
 const afterHide=await data.get('/api/community/people','sort=newest');
 assert.deepEqual(handlesIn(afterHide),['fan_a','fan_c','fan_d','fan_b'],'숨긴 트리의 때는 쓰지 않고 남은 트리의 때로 선다');
 await data.communityRepo.setShareHidden({productId:PRODUCT,shareId:data.shareOf['a-old'],hidden:false,actorSubjectId:'admin',reason:null});
 assert.deepEqual(handlesIn(await data.get('/api/community/people','sort=newest')),handlesIn(hidden),'되살리면 처음 공개한 때로 돌아온다');
 // 차단·정지: 지금 규칙 그대로 뺀다
 const blockData=await world({people:[one('ok',NOW-1*HOUR),one('blocked',NOW-2*HOUR),one('susp',NOW-3*HOUR)]});
 await blockData.communityRepo.blockOwner({productId:PRODUCT,blockerSubjectId:READER,blockedSubjectId:subjectOf('blocked')});
 await blockData.communityRepo.applySanction({productId:PRODUCT,subjectId:subjectOf('susp'),kind:'suspend',reason:'시험',endsAt:iso(NOW+DAY),actorSubjectId:'admin'});
 const blockedRes=await blockData.get('/api/community/people','sort=newest',READER);
 assert.deepEqual(handlesIn(blockedRes),['fan_ok'],'차단한 사람과 정지된 사람은 빠진다');
 // 모르는 sort: latest 로 돌아가고 새 차례 표시를 보내지 않는다
 const unknown=await data.get('/api/community/people','sort=bogus');
 const latest=await data.get('/api/community/people','');
 assert.deepEqual(handlesIn(unknown),handlesIn(latest),'모르는 sort 는 지금처럼 latest 로 답한다');
 assert.equal(unknown.headers['x-lt-people-sort'],undefined,'모르는 sort 에는 새 차례 표시가 없다');
});
