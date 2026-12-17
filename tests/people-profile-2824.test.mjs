import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree,editTree,addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryFollowRepo} from '../server/testing/memory-follow-repo.js';
import {createMemoryPeopleProfileRepo} from '../server/testing/memory-people-profile-repo.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {ApiError} from '../server/errors.js';
import {PROFILE_BIO_MAX,PROFILE_WRITE_LIMIT,bioShapeProblem,publicBio,readBio,readRepresentativeTreeId} from '../server/people-profile.js';

// #2824 C 시험(서버): 내 프로필(한마디·대표 트리) 읽기·저장, 사람 목록·사람 페이지의 한마디와 주인이 고른 대표,
// 운영센터 한마디 숨김과 처리 기록. 가짜 저장소로 돌린다 — SQL은 tests/people-profile-2824-postgres.test.mjs가 맡는다.
const PRODUCT='lovetree-test';
const HOUR=60*60*1000,DAY=24*HOUR;
const NOW=Date.UTC(2026,11,10,3);
const CLOCK='2026-12-01T00:00:00.000Z';
const iso=ms=>new Date(ms).toISOString();
const principal=subjectId=>({productId:PRODUCT,subjectId});
const subjectOf=id=>'acct-'+id+'-internal';
const handleOf=id=>'fan_'+id;
const ADMIN=subjectOf('admin'),READER=subjectOf('reader');

// people: [{id, trees:[{key, at, moments?}]}]
async function world({people,withProfiles=true}){
 const clock={now:NOW};
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const shareRepo=createMemoryShareRepo();
 const handles=new Map([[READER,handleOf('reader')],[ADMIN,handleOf('admin')]]);
 const rows=[],shareOf={},treeOf={};let n=0;
 for(const person of people){
  const subjectId=subjectOf(person.id);
  handles.set(subjectId,handleOf(person.id));
  const trees=[];
  for(const spec of person.trees){
   let tree=createTree({subject:'좋아하는 대상',title:'첫 순간',note:'기록',emotion:'설렘',date:'2026-12-01',url:''},CLOCK);
   tree=editTree(tree,{title:'트리 '+spec.key,subject:tree.subject,coverMomentId:''});
   while(tree.moments.length<3)tree=addMoment(tree,{title:'담은 순간',note:'기록',emotion:'설렘',date:'2026-12-01',url:''},tree.moments[0].id,CLOCK);
   trees.push(tree);
  }
  await workspace.write(principal(subjectId),{state:{version:1,trees},expectedRevision:0,clientKey:'seed'});
  for(const [index,tree] of trees.entries()){
   const spec=person.trees[index];
   const shareId='qshare'+String(++n).padStart(18,'0');
   const created=await shareRepo.create({productId:PRODUCT,shareId,subjectId,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:spec.moments??tree.moments.length});
   rows.push({...created,createdAt:iso(spec.at),discoverAt:iso(NOW-90*DAY)});
   shareOf[spec.key]=shareId;treeOf[spec.key]=tree.id;
  }
 }
 const privateTrees=new Set();
 const handleRepo={
  handlesFor:async({subjectIds})=>new Map(subjectIds.filter(id=>handles.has(id)).map(id=>[id,{handle:handles.get(id)}])),
  subjectForHandle:async({handle})=>[...handles].find(([,value])=>value===handle)?.[0]||null
 };
 const roleFor=async({subjectId})=>subjectId===ADMIN?'admin':null;
 let followRepo=null;
 const communityRepo=createMemoryCommunityRepo({
  isPrivateTree:(p,subjectId,treeId)=>privateTrees.has(treeId),
  isFollowed:(p,viewer,owner)=>followRepo.isFollowing({productId:p,followerSubjectId:viewer,followeeSubjectId:owner}),
  onBlock:(p,a,b)=>followRepo.dropPair({productId:p,first:a,second:b}),
  roleFor,now:()=>iso(clock.now)
 });
 followRepo=createMemoryFollowRepo({communityRepo,handleRepo,now:()=>iso(clock.now)});
 communityRepo.seedShares(rows);
 const profileRepo=withProfiles?createMemoryPeopleProfileRepo({now:()=>iso(clock.now)}):null;
 let id=0;
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:{roleFor},makeId:()=>String(++id).padStart(24,'c'),now:()=>clock.now,handleRepo,followRepo,profileRepo});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 const handle=createCommunityHandler({authenticate,service,productId:PRODUCT});
 const call=(method,path,{account,query,body}={})=>handle({method,path,query:new URLSearchParams(query||''),
  headers:{...(account?{account}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},body:body===undefined?'':JSON.stringify(body)});
 return {clock,communityRepo,shareRepo,profileRepo,privateTrees,shareOf,treeOf,
  get:(path,account,query)=>call('GET',path,{account,query}),
  put:(path,account,body)=>call('PUT',path,{account,body})};
}
const ME='/api/community/me/profile';
const adminPath=id=>'/api/community/admin/people/'+subjectOf(id)+'/profile-visibility';
const twoTrees={id:'sol',trees:[{key:'sol-old',at:NOW-5*DAY},{key:'sol-new',at:NOW-1*DAY},{key:'sol-few',at:NOW-2*HOUR,moments:1}]};
const itemOf=(res,id)=>res.body.items.find(item=>item.owner.handle===handleOf(id));

test('#2824 C 한마디 검사: 60자·한 줄·앞뒤 공백 정리, 주소·이메일·전화번호 모양은 거절한다',()=>{
 assert.equal(PROFILE_BIO_MAX,60);
 assert.equal(readBio('  좋아하는 노래를 계절별로 모아요  '),'좋아하는 노래를 계절별로 모아요');
 assert.equal(readBio(undefined),undefined,'없는 칸은 그대로 둔다');
 assert.equal(readBio(null),null,'null은 지운다');
 assert.equal(readBio('   '),null,'빈 글은 지운다');
 assert.equal(readBio('가'.repeat(60)),'가'.repeat(60));
 assert.equal(readBio('😀'.repeat(60)),'😀'.repeat(60),'글자 수는 문자 단위로 센다');
 const code=fn=>{try{fn();return '';}catch(error){return error.code;}};
 assert.equal(code(()=>readBio('가'.repeat(61))),'profile_bio_too_long');
 assert.equal(code(()=>readBio('첫 줄\n둘째 줄')),'profile_bio_newline');
 assert.equal(code(()=>readBio(12)),'profile_bio_invalid');
 for(const text of ['https://example.com 와요','www.fan.kr','instagram.com/fan','메일 fan@example.com','010-1234-5678','01012345678','+82 10 1234 5678','연락 010 1234 5678'])
  assert.equal(code(()=>readBio(text)),'profile_bio_contact',text);
 for(const text of ['2026년 12월 25일 첫 공연','BTS 7명 모두 좋아요','ver.2 모음','24.12.25 무대','1,000일 기념'])
  assert.equal(bioShapeProblem(text),'',text);
 assert.equal(readRepresentativeTreeId(''),null);
 assert.equal(code(()=>readRepresentativeTreeId('../x')),'profile_tree_invalid');
 assert.equal(publicBio({bio:'안녕',textHiddenAt:null}),'안녕');
 assert.equal(publicBio({bio:'안녕',textHiddenAt:iso(NOW)}),null,'숨긴 한마디는 공개하지 않는다');
});

test('#2824 C 내 프로필: 로그아웃은 읽기·쓰기 모두 막고, 저장은 본인 것만 바뀐다',async()=>{
 const data=await world({people:[twoTrees,{id:'other',trees:[{key:'other-a',at:NOW-3*DAY}]}]});
 assert.equal((await data.get(ME)).status,401);
 assert.equal((await data.put(ME,undefined,{bio:'안녕'})).status,401);
 const sol=subjectOf('sol');
 const first=await data.get(ME,sol);
 assert.equal(first.status,200);
 assert.equal(JSON.stringify(first.headers).toLowerCase().includes('no-store'),true);
 assert.deepEqual(first.body.profile,{bio:null,bioHidden:false,representativeTreeId:null,representativeActive:false,
  choices:[{treeId:data.treeOf['sol-new'],shareId:data.shareOf['sol-new'],title:'트리 sol-new'},{treeId:data.treeOf['sol-old'],shareId:data.shareOf['sol-old'],title:'트리 sol-old'}]},
  '대표로 고를 수 있는 트리는 지금 둘러보기에 나오는 내 트리뿐이다(순간이 모자란 트리는 없다)');
 // 본문에 남의 계정을 적어도 내 프로필만 바뀐다.
 const saved=await data.put(ME,sol,{bio:' 계절별 노래 모음 ',subjectId:subjectOf('other'),handle:'fan_other'});
 assert.equal(saved.status,200);
 assert.equal(saved.body.profile.bio,'계절별 노래 모음');
 assert.equal((await data.get(ME,subjectOf('other'))).body.profile.bio,null,'남의 프로필은 바뀌지 않는다');
 assert.equal((await data.profileRepo.get({productId:PRODUCT,subjectId:subjectOf('other')})),null);
 // 빈 본문·모르는 칸만 있는 본문은 거절, JSON이 아니면 415.
 assert.equal((await data.put(ME,sol,{})).body.error.code,'profile_invalid');
 assert.equal((await data.put(ME,sol,{nickname:'솔'})).body.error.code,'profile_invalid');
 assert.equal((await data.put(ME,sol,{bio:'https://x.com'})).body.error.code,'profile_bio_contact');
});

test('#2824 C 대표 트리: 내 트리이고 둘러보기에 나오는 것만 고를 수 있다',async()=>{
 const data=await world({people:[twoTrees,{id:'other',trees:[{key:'other-a',at:NOW-3*DAY}]}]});
 const sol=subjectOf('sol');
 const reject=async treeId=>(await data.put(ME,sol,{representativeTreeId:treeId})).body.error?.code;
 assert.equal(await reject(data.treeOf['other-a']),'profile_tree_not_public','남의 트리');
 assert.equal(await reject(data.treeOf['sol-few']),'profile_tree_not_public','순간이 모자라 둘러보기에 없는 트리');
 assert.equal(await reject('no-such-tree'),'profile_tree_not_public','없는 트리');
 data.privateTrees.add(data.treeOf['sol-old']);
 assert.equal(await reject(data.treeOf['sol-old']),'profile_tree_not_public','비공개 트리');
 data.privateTrees.delete(data.treeOf['sol-old']);
 const ok=await data.put(ME,sol,{representativeTreeId:data.treeOf['sol-old']});
 assert.equal(ok.status,200);
 assert.equal(ok.body.profile.representativeTreeId,data.treeOf['sol-old']);
 assert.equal(ok.body.profile.representativeActive,true);
 const cleared=await data.put(ME,sol,{representativeTreeId:null});
 assert.equal(cleared.body.profile.representativeTreeId,null,'null이면 자동 대표로 돌린다');
});

test('#2824 C 사람 목록·사람 페이지: 한마디와 주인이 고른 대표가 보이고, 대표가 안 보이게 되면 자동으로 돌아간다',async()=>{
 const data=await world({people:[twoTrees,{id:'kim',trees:[{key:'kim-a',at:NOW-2*DAY}]}]});
 const sol=subjectOf('sol');
 await data.put(ME,sol,{bio:'계절별 노래 모음',representativeTreeId:data.treeOf['sol-old']});
 let list=await data.get('/api/community/people');
 assert.equal(list.status,200);
 const item=itemOf(list,'sol');
 assert.equal(item.bio,'계절별 노래 모음');
 assert.equal(item.representative,'owner');
 assert.equal(item.card.shareId,data.shareOf['sol-old'],'주인이 고른 트리가 카드가 된다(최근 트리가 아니라)');
 assert.equal(item.treeCount,2);
 assert.deepEqual(list.body.items.map(entry=>entry.owner.handle),['fan_sol','fan_kim'],'순서는 사람의 최근 활동 그대로다');
 assert.equal(itemOf(list,'kim').bio,null);
 assert.equal(itemOf(list,'kim').representative,'auto');
 assert.equal(/acct-|-internal|subjectId|treeId/.test(JSON.stringify(list.body)),false,'내부 계정 번호·트리 아이디가 목록에 없다');
 let page=await data.get('/api/public/people/fan_sol');
 assert.equal(page.status,200);
 assert.equal(page.body.person.bio,'계절별 노래 모음');
 assert.equal(page.body.person.representativeShareId,data.shareOf['sol-old']);
 assert.equal(/acct-|-internal|treeId/.test(JSON.stringify(page.body.person)),false);
 const kim=await data.get('/api/public/people/fan_kim');
 assert.equal(kim.body.person.bio,null);
 assert.equal(kim.body.person.representativeShareId,null,'고르지 않았으면 null');
 // 대표 트리를 비공개로 돌리면 자동 대표로 돌아간다(저장값은 남는다).
 data.privateTrees.add(data.treeOf['sol-old']);
 list=await data.get('/api/community/people');
 assert.equal(itemOf(list,'sol').representative,'auto');
 assert.equal(itemOf(list,'sol').card.shareId,data.shareOf['sol-new']);
 page=await data.get('/api/public/people/fan_sol');
 assert.equal(page.body.person.representativeShareId,null);
 const mine=(await data.get(ME,sol)).body.profile;
 assert.equal(mine.representativeTreeId,data.treeOf['sol-old'],'저장값은 남는다');
 assert.equal(mine.representativeActive,false);
 // 다시 공개하면 주인이 고른 대표로 돌아온다. 운영이 숨겨도 자동으로 바뀐다.
 data.privateTrees.delete(data.treeOf['sol-old']);
 assert.equal(itemOf(await data.get('/api/community/people'),'sol').representative,'owner');
 await data.communityRepo.setShareHidden({productId:PRODUCT,shareId:data.shareOf['sol-old'],hidden:true,actorSubjectId:ADMIN,reason:'시험'});
 assert.equal(itemOf(await data.get('/api/community/people'),'sol').card.shareId,data.shareOf['sol-new'],'운영이 숨긴 트리는 대표가 될 수 없다');
 // 공유를 거두어도 자동으로 돌아간다.
 await data.communityRepo.setShareHidden({productId:PRODUCT,shareId:data.shareOf['sol-old'],hidden:false,actorSubjectId:ADMIN,reason:'시험'});
 await data.shareRepo.revoke({productId:PRODUCT,subjectId:sol,shareId:data.shareOf['sol-old']});
 assert.equal((await data.get('/api/public/people/fan_sol')).body.person.representativeShareId,null);
});

test('#2824 C 글쓰기 제한·정지 중에는 저장하지 않고, 분당 저장 수를 넘기면 429다',async()=>{
 const data=await world({people:[twoTrees,{id:'kim',trees:[{key:'kim-a',at:NOW-2*DAY}]}]});
 const kim=subjectOf('kim');
 await data.communityRepo.applySanction({productId:PRODUCT,subjectId:kim,kind:'restrict_write',reason:'시험',endsAt:iso(NOW+7*DAY),actorSubjectId:ADMIN});
 const blocked=await data.put(ME,kim,{bio:'안녕'});
 assert.equal(blocked.status,403);
 assert.equal(blocked.body.error.code,'member_write_restricted');
 assert.equal(await data.profileRepo.get({productId:PRODUCT,subjectId:kim}),null,'아무것도 저장하지 않았다');
 const sol=subjectOf('sol');
 assert.equal(PROFILE_WRITE_LIMIT,20);
 for(let i=0;i<PROFILE_WRITE_LIMIT;i++)assert.equal((await data.put(ME,sol,{bio:'한마디 '+i})).status,200);
 const limited=await data.put(ME,sol,{bio:'넘침'});
 assert.equal(limited.status,429);
 data.clock.now+=61*1000;
 assert.equal((await data.put(ME,sol,{bio:'다음 분'})).status,200,'1분이 지나면 다시 저장한다');
});

test('#2824 C 운영센터 한마디 숨김: 관리자만, 숨긴 한마디는 어디에도 안 보이고 처리 기록이 남는다',async()=>{
 const data=await world({people:[twoTrees]});
 const sol=subjectOf('sol');
 await data.put(ME,sol,{bio:'계절별 노래 모음'});
 assert.equal((await data.put(adminPath('sol'),READER,{hidden:true})).status,403,'관리자가 아니면 못 숨긴다');
 assert.equal((await data.put(adminPath('sol'),undefined,{hidden:true})).status,401);
 assert.equal((await data.get(adminPath('sol'),READER)).status,403);
 assert.equal((await data.put(adminPath('sol'),ADMIN,{hidden:'yes'})).body.error.code,'moderation_visibility_invalid');
 assert.equal((await data.put(adminPath('nobody'),ADMIN,{hidden:true})).status,404,'프로필이 없는 사람');
 const state=await data.get(adminPath('sol'),ADMIN);
 assert.deepEqual(state.body.profile,{subjectId:sol,bio:'계절별 노래 모음',hidden:false,hiddenAt:null});
 const hid=await data.put(adminPath('sol'),ADMIN,{hidden:true,reason:'광고 글'});
 assert.equal(hid.status,200);
 assert.deepEqual(hid.body.moderation,{targetType:'member',targetId:sol,hidden:true,changed:true});
 assert.equal(itemOf(await data.get('/api/community/people'),'sol').bio,null,'목록에 숨긴 한마디가 없다');
 assert.equal((await data.get('/api/public/people/fan_sol')).body.person.bio,null,'사람 페이지에도 없다');
 const mine=(await data.get(ME,sol)).body.profile;
 assert.equal(mine.bioHidden,true,'주인은 숨겨진 것을 안다');
 // 주인이 새로 써도 숨김은 운영센터가 풀 때까지 그대로다.
 await data.put(ME,sol,{bio:'다시 쓴 한마디'});
 assert.equal((await data.get('/api/public/people/fan_sol')).body.person.bio,null);
 assert.equal((await data.put(adminPath('sol'),ADMIN,{hidden:true})).body.moderation.changed,false,'같은 상태면 기록을 더하지 않는다');
 const restored=await data.put(adminPath('sol'),ADMIN,{hidden:false});
 assert.equal(restored.body.moderation.changed,true);
 assert.equal((await data.get('/api/public/people/fan_sol')).body.person.bio,'다시 쓴 한마디');
 assert.deepEqual(data.profileRepo.auditRows().map(row=>[row.action,row.targetType,row.targetId,row.actorSubjectId,row.reason]),
  [['hide_profile_text','member',sol,ADMIN,'광고 글'],['restore_profile_text','member',sol,ADMIN,null]]);
});

test('#2824 C 프로필 저장소가 없으면(표 적용 전) 목록·사람 페이지는 자동 대표로 그대로이고 저장만 503이다',async()=>{
 const data=await world({people:[twoTrees],withProfiles:false});
 const list=await data.get('/api/community/people');
 assert.equal(itemOf(list,'sol').representative,'auto');
 assert.equal(itemOf(list,'sol').bio,null);
 const page=await data.get('/api/public/people/fan_sol');
 assert.equal(page.body.person.bio,null);
 assert.equal(page.body.person.representativeShareId,null);
 assert.equal((await data.put(ME,subjectOf('sol'),{bio:'안녕'})).status,503);
 assert.equal((await data.get(ME,subjectOf('sol'))).body.profile.bio,null);
});
