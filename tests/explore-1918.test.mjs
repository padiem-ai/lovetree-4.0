import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createCommunityHandler,createCommunityService} from '../server/community-service.js';
import {ApiError} from '../server/errors.js';
import {createRateLimiter, REQUEST_RATE_LIMITS} from '../server/rate-limit.js';

// #1918 시험(서버): 10번 차단 되돌리기, 3번 가입 7일 미만 담기 집계, 40번 회원 그만 보기 목록(서버 저장).
// 가짜 저장소로 돌린다 — SQL 자체는 격리 PostgreSQL 시험(migrations·community-postgres)이 맡는다.
const PRODUCT='lovetree-test';
const CLOCK='2026-11-01T00:00:00.000Z';
const DAY=24*60*60*1000;
const NOW=Date.UTC(2026,10,1);
const PHOTO='https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
const principal=subjectId=>({productId:PRODUCT,subjectId});
const HANDLES={alice:'alicehome',carol:'carolhome'};
const handleRepo={
 async handlesFor({subjectIds}){const map=new Map();for(const id of subjectIds)if(HANDLES[id])map.set(id,{handle:HANDLES[id]});return map;},
 async subjectForHandle({handle}){return Object.keys(HANDLES).find(id=>HANDLES[id]===handle)||null;}
};
async function setup({signupAtFor=null,now=()=>NOW,rateLimiter=null,clientIpTrusted=false}={}){
 const workspaceRepo=createMemoryWorkspaceRepo();
 const workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const tree=createTree({subject:'윤슬',title:'첫 무대',note:'다시 보고 싶은 빛',emotion:'설렘',date:'2026-11-01',url:PHOTO},CLOCK);
 await workspace.write(principal('alice'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
 const shareRepo=createMemoryShareRepo();
 let share=await shareRepo.create({productId:PRODUCT,shareId:'s'.repeat(24),subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:3});
 share=await shareRepo.setDiscoverable({productId:PRODUCT,subjectId:'alice',shareId:share.shareId,discoverable:true});
 const communityRepo=createMemoryCommunityRepo({now:()=>CLOCK});
 communityRepo.seedShares([share]);
 let id=0;
 const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId:PRODUCT,admin:{roleFor:async()=>null},makeId:()=>String(++id).padStart(24,'c'),now,signupAtFor,handleRepo});
 const authenticate=async request=>{const subjectId=request.headers?.account;if(!subjectId)throw new ApiError(401,'unauthenticated','login');return principal(subjectId);};
 return {communityRepo,service,handle:createCommunityHandler({authenticate,service,productId:PRODUCT,rateLimiter,clientIpTrusted})};
}
const call=(handle,method,path,{body,account,key,query,ip}={})=>handle({method,path,query:new URLSearchParams(query||''),headers:{...(account?{account}:{}),...(ip?{'x-lovetree-client-ip':ip}:{}),...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},body:body?JSON.stringify(body):''});
const SHARE='s'.repeat(24);

// 10번: 차단 → 방문자 쓰기 거절 → 풀기 → 다시 쓰기 됨. 공개 트리가 없는 방문자도 차단은 된다(현재 의도 — 바꾸지 않는다).
test('#1918 10번: 차단한 공개자는 쓰기가 막히고, 풀면 다시 쓸 수 있다',async()=>{
 const {handle}=await setup();
 const write=(key)=>call(handle,'POST',`/api/community/shares/${SHARE}/comments`,{account:'bob',key,body:{body:'안녕하세요'}});
 assert.equal((await write('k-block-0001')).status,201,'차단 전에는 쓸 수 있다');
 assert.equal((await call(handle,'POST',`/api/community/shares/${SHARE}/block`,{account:'bob'})).status,200);
 const denied=await write('k-block-0002');
 assert.equal(denied.status,403);
 assert.equal(denied.body.error.code,'comment_blocked');
 const list=await call(handle,'GET',`/api/community/me/blocks`,{account:'bob'});
 assert.equal(list.status,200);
 assert.deepEqual(list.body.items,[{handle:'alicehome'}],'차단 목록에는 공개 아이디만 보인다');
 assert.equal(JSON.stringify(list.body).includes('alice"'),false,'내부 계정 id는 응답에 없다');
 const freed=await call(handle,'DELETE',`/api/community/me/blocks/alicehome`,{account:'bob'});
 assert.equal(freed.status,200);
 assert.equal(freed.body.blocked,false);
 assert.equal((await call(handle,'GET','/api/community/me/blocks',{account:'bob'})).body.items.length,0);
 assert.equal((await write('k-block-0003')).status,201,'풀고 나면 다시 쓸 수 있다');
});

test('#1918 10번: 공유 주소로 차단을 풀 수도 있다(DELETE 같은 길)',async()=>{
 const {handle}=await setup();
 assert.equal((await call(handle,'POST',`/api/community/shares/${SHARE}/block`,{account:'bob'})).status,200);
 const out=await call(handle,'DELETE',`/api/community/shares/${SHARE}/block`,{account:'bob'});
 assert.equal(out.status,200);
 assert.equal(out.body.blocked,false);
 assert.equal((await call(handle,'GET','/api/community/me/blocks',{account:'bob'})).body.items.length,0);
});

test('#1918 10번: 차단 풀기는 로그인이 필요하고, 모르는 공개 아이디는 404로 닫힌다',async()=>{
 const {handle}=await setup();
 assert.equal((await call(handle,'GET','/api/community/me/blocks')).status,401);
 assert.equal((await call(handle,'DELETE','/api/community/me/blocks/alicehome')).status,401);
 const missing=await call(handle,'DELETE','/api/community/me/blocks/nobodyhere',{account:'bob'});
 assert.equal(missing.status,404);
 assert.equal(missing.body.error.code,'owner_not_found');
 // 앞뒤 공백·대문자로 찾지 않는다 — 공개 아이디 형식이 아니면 조회 자체를 하지 않는다
 assert.equal((await call(handle,'DELETE','/api/community/me/blocks/%20bad%20',{account:'bob'})).status,404);
});

// 3번: 가입 7일 미만의 담기는 저장되고, 순위·이번 주 수에는 던진 때 기준으로 세지 않는다.
test('#1918 3번: 던진 때 7일 미만인 표는 7일이 지나도 이번 주 수에 세지 않는다',async()=>{
 const storedAt=NOW; // 던진 시각
 let clock=storedAt;
 const signupAtFor=async()=>new Date(NOW-2*DAY).toISOString(); // 가입 2일째
 const {handle,communityRepo}=await setup({signupAtFor,now:()=>clock});
 const first=await call(handle,'PUT',`/api/community/shares/${SHARE}/favorite`,{account:'bob'});
 assert.equal(first.status,200,'가입 첫날부터 담기는 저장된다');
 assert.equal(first.body.stats.voted,true);
 assert.equal(first.body.stats.weeklyFavorites,0,'던진 때 7일 미만이면 이번 주 수에 세지 않는다');
 // 6일 뒤에 같은 표를 본다 — 그래도 세지 않는다(던진 때 기준)
 clock=NOW+6*DAY;
 const counts=await communityRepo.weeklyVoteCounts({productId:PRODUCT,targetKind:'tree',since:new Date(storedAt-DAY).toISOString(),until:null});
 assert.equal(counts[SHARE]||0,0,'지금 시각이 바뀌어도 던진 때 판정은 그대로');
 // 주 경계와 무관하게 표 자체는 남는다
 assert.equal(await communityRepo.hasVoted({productId:PRODUCT,targetKind:'tree',targetId:SHARE,subjectId:'bob'}),true);
});

test('#1918 3번: 던진 때 7일이 지난 표는 센다 — 가입일을 못 읽으면 세지 않는다',async()=>{
 const old=await setup({signupAtFor:async()=>new Date(NOW-30*DAY).toISOString()});
 assert.equal((await call(old.handle,'PUT',`/api/community/shares/${SHARE}/favorite`,{account:'bob'})).body.stats.weeklyFavorites,1);
 const unknown=await setup({signupAtFor:async()=>null});
 const res=await call(unknown.handle,'PUT',`/api/community/shares/${SHARE}/favorite`,{account:'bob'});
 assert.equal(res.status,200);
 assert.equal(res.body.stats.weeklyFavorites,0,'가입일을 모르면 보수적으로 세지 않는다');
});

test('#1918 3번: 해제 뒤 다시 담아도 표는 하나이고, 던진 때 판정이 유지된다',async()=>{
 const {handle}=await setup({signupAtFor:async()=>new Date(NOW-1*DAY).toISOString()});
 await call(handle,'PUT',`/api/community/shares/${SHARE}/favorite`,{account:'bob'});
 await call(handle,'DELETE',`/api/community/shares/${SHARE}/favorite`,{account:'bob'});
 const again=await call(handle,'PUT',`/api/community/shares/${SHARE}/favorite`,{account:'bob'});
 assert.equal(again.status,200);
 assert.equal(again.body.stats.voted,true);
 assert.equal(again.body.stats.weeklyFavorites,0);
});

// 40번: 회원 그만 보기 목록은 서버에 둔다. 개수로 조용히 버리지 않는다. 다른 회원과 섞이지 않는다.
test('#1918 40번: 회원의 그만 보기 목록은 서버에 저장되고 기기와 무관하게 같다',async()=>{
 const {handle}=await setup();
 const empty=await call(handle,'GET','/api/community/me/viewer-hides',{account:'bob'});
 assert.deepEqual(empty.body,{items:[]});
 assert.equal((await call(handle,'PUT','/api/community/me/viewer-hides/tree/t-1',{account:'bob',body:{title:'첫 무대',at:NOW}})).status,200);
 assert.equal((await call(handle,'PUT','/api/community/me/viewer-hides/moment/m-1',{account:'bob',body:{title:'순간',at:NOW+1000}})).status,200);
 // 기록자 아이디는 소문자로 저장된다
 await call(handle,'PUT','/api/community/me/viewer-hides/owner/Alice_Home',{account:'bob',body:{at:NOW+2000}});
 const after=await call(handle,'GET','/api/community/me/viewer-hides',{account:'bob'});
 assert.equal(after.status,200);
 assert.deepEqual(after.body.items.map(row=>[row.kind,row.id]),[['owner','alice_home'],['moment','m-1'],['tree','t-1']],'최근 순');
 assert.equal(after.body.items[1].title,'순간');
 // 다른 회원에게는 보이지 않는다
 assert.deepEqual((await call(handle,'GET','/api/community/me/viewer-hides',{account:'carol'})).body,{items:[]});
 // 하나씩 다시 보기
 assert.equal((await call(handle,'DELETE','/api/community/me/viewer-hides/moment/m-1',{account:'bob'})).status,200);
 assert.equal((await call(handle,'GET','/api/community/me/viewer-hides',{account:'bob'})).body.items.length,2);
});

test('#1918 40번: 잘못된 종류·빈 아이디는 400으로 막고, 로그인 없이는 쓸 수 없다',async()=>{
 const {handle}=await setup();
 const badKind=await call(handle,'PUT','/api/community/me/viewer-hides/video/x',{account:'bob',body:{}});
 assert.equal(badKind.status,400);
 assert.equal(badKind.body.error.code,'invalid_hide_kind');
 const longOwner=await call(handle,'PUT','/api/community/me/viewer-hides/owner/'+'a'.repeat(65),{account:'bob',body:{}});
 assert.equal(longOwner.status,400);
 assert.equal((await call(handle,'GET','/api/community/me/viewer-hides')).status,401);
 assert.equal((await call(handle,'PUT','/api/community/me/viewer-hides/tree/t-1',{body:{}})).status,401);
});

test('#1918 40번: 개수 상한으로 조용히 버리지 않는다 — 600개를 담아도 모두 남는다',async()=>{
 const {handle}=await setup();
 for(let i=0;i<600;i++)assert.equal((await call(handle,'PUT','/api/community/me/viewer-hides/tree/tree-'+i,{account:'bob',body:{title:'t'+i,at:NOW+i}})).status,200);
 const list=await call(handle,'GET','/api/community/me/viewer-hides',{account:'bob'});
 assert.equal(list.body.items.length,600);
 assert.equal(list.body.items[0].id,'tree-599','최근에 뺀 것이 앞에 온다');
});

test('#1918 40번: 같은 항목을 다시 빼면 시각과 제목만 바뀌고 줄은 하나다',async()=>{
 const {handle}=await setup();
 await call(handle,'PUT','/api/community/me/viewer-hides/tree/t-9',{account:'bob',body:{title:'처음',at:NOW}});
 await call(handle,'PUT','/api/community/me/viewer-hides/tree/t-9',{account:'bob',body:{title:'다시',at:NOW+5000}});
 const list=await call(handle,'GET','/api/community/me/viewer-hides',{account:'bob'});
 assert.deepEqual(list.body.items.map(row=>[row.id,row.title,row.at]),[['t-9','다시',NOW+5000]]);
});

test('#1918 40번: 전부 지우기는 이 회원의 목록만 지운다',async()=>{
 const {handle}=await setup();
 await call(handle,'PUT','/api/community/me/viewer-hides/tree/t-1',{account:'bob',body:{}});
 await call(handle,'PUT','/api/community/me/viewer-hides/tree/t-1',{account:'carol',body:{}});
 assert.equal((await call(handle,'DELETE','/api/community/me/viewer-hides',{account:'bob'})).status,200);
 assert.equal((await call(handle,'GET','/api/community/me/viewer-hides',{account:'bob'})).body.items.length,0);
 assert.equal((await call(handle,'GET','/api/community/me/viewer-hides',{account:'carol'})).body.items.length,1);
});

// 40번(화면 쪽): 로그아웃 방문자는 이 기기 목록을 그대로 쓰고, 회원은 서버 목록이 원본이다.
// 모듈 상태가 한 벌이라 시험마다 새 모듈 사본을 불러 쓴다.
function memoryStorage(initial={}){const data={...initial};return {getItem:k=>(k in data?data[k]:null),setItem:(k,v)=>{data[k]=String(v);},data};}
async function freshViewerHide(){return import('../public/v41/community-viewer-hide.mjs?fresh='+Math.random().toString(36).slice(2));}

test('#1918 40번(화면): 로그아웃 방문자는 기기에 저장하고 상한 500을 지킨다',async()=>{
 const {createViewerHide,VIEWER_HIDE_KEY,VIEWER_HIDE_LIMIT}=await freshViewerHide();
 const storage=memoryStorage();
 const guest={viewerHides:async()=>({ok:false,status:401,code:'unauthenticated'})};
 const store=createViewerHide(()=>storage,{api:guest});
 await new Promise(resolve=>setTimeout(resolve,0));
 store.hide('tree','t-1',{title:'첫'});
 assert.equal(store.hidesTree('t-1'),true);
 assert.match(storage.data[VIEWER_HIDE_KEY],/"t-1"/,'기기 저장값에 남는다');
 assert.equal(store.isMemberList(),false);
 for(let i=0;i<VIEWER_HIDE_LIMIT+5;i++)store.hide('tree','g-'+i);
 assert.equal(JSON.parse(storage.data[VIEWER_HIDE_KEY]).trees.length,VIEWER_HIDE_LIMIT,'기기 목록은 지금처럼 500개까지');
});

test('#1918 40번(화면): 회원이면 서버 목록이 원본이고, 기기 저장값은 읽지도 쓰지도 않는다',async()=>{
 const {createViewerHide,ensureViewerHideMember,VIEWER_HIDE_KEY}=await freshViewerHide();
 const before=JSON.stringify({trees:[{id:'guest-tree'}]});
 const storage=memoryStorage({[VIEWER_HIDE_KEY]:before});
 const calls=[];
 const remote={
  viewerHides:async()=>({ok:true,items:[{kind:'tree',id:'t-1',title:'첫',at:5},{kind:'owner',id:'alice_home',at:6}]}),
  setViewerHide:async(kind,id,opts)=>{calls.push(['set',kind,id,opts?.title]);return {ok:true};},
  removeViewerHide:async(kind,id)=>{calls.push(['remove',kind,id]);return {ok:true};},
  clearViewerHides:async()=>{calls.push(['clear']);return {ok:true};}
 };
 const store=createViewerHide(()=>storage,{api:remote});
 assert.equal(await ensureViewerHideMember(remote),true);
 assert.equal(store.isMemberList(),true);
 assert.equal(store.hidesTree('t-1'),true,'서버 목록이 보인다');
 assert.equal(store.hidesOwner('Alice_Home'),true,'기록자 아이디는 소문자로 맞춘다');
 assert.equal(store.hidesTree('guest-tree'),false,'기기에 남은 옛 목록은 섞이지 않는다');
 store.hide('moment','m-2',{title:'순간'});
 assert.equal(store.hidesMoment({id:'m-2'}),true);
 assert.deepEqual(calls.at(-1).slice(0,3),['set','moment','m-2']);
 store.forget('tree','t-1');
 assert.deepEqual(calls.at(-1),['remove','tree','t-1']);
 store.clear();
 assert.deepEqual(calls.at(-1),['clear']);
 assert.equal(storage.data[VIEWER_HIDE_KEY],before,'기기 저장값은 건드리지 않는다');
});

test('#1918 40번(화면): 회원 목록은 개수 상한 없이 모두 보인다',async()=>{
 const {createViewerHide,ensureViewerHideMember}=await freshViewerHide();
 const items=Array.from({length:600},(_,i)=>({kind:'tree',id:'t'+i,at:i}));
 const remote={viewerHides:async()=>({ok:true,items}),setViewerHide:async()=>({ok:true}),removeViewerHide:async()=>({ok:true}),clearViewerHides:async()=>({ok:true})};
 const store=createViewerHide(()=>memoryStorage(),{api:remote});
 await ensureViewerHideMember(remote);
 assert.equal(store.count(),600);
 assert.equal(store.entries().length,600);
});

// 15번(댓글): 댓글은 최신 50개씩 나눠 준다. 다음 묶음은 nextBefore 시각으로 이어 받고, 겹치는 댓글은 없다.
test('#1918 15번: 댓글 60개는 50개와 이전 묶음 10개로 나눠 받고, 모두 한 번씩만 나온다', async () => {
  let tick = Date.parse(CLOCK);
  const clock = () => (tick += 1000); // 서비스 시계(밀리초)
  const repoClock = () => new Date(clock()).toISOString(); // 저장소 시계(ISO 문자열 — 실제 저장소와 같다)
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const tree = createTree({ subject: '윤슬', title: '첫 무대', note: '다시', emotion: '설렘', date: '2026-11-01', url: PHOTO }, CLOCK);
  await workspace.write(principal('alice'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-c' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId: PRODUCT, shareId: SHARE, subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
  share = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'alice', shareId: share.shareId, discoverable: true });
  const communityRepo = createMemoryCommunityRepo({ now: repoClock });
  communityRepo.seedShares([share]);
  let id = 0;
  const service = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin: { roleFor: async () => null }, makeId: () => String(++id).padStart(24, 'c'), now: clock, handleRepo });
  const authenticate = async request => { const subjectId = request.headers?.account; if (!subjectId) throw new ApiError(401, 'unauthenticated', 'login'); return principal(subjectId); };
  const handle = createCommunityHandler({ authenticate, service, productId: PRODUCT });
  for (let i = 0; i < 60; i++) {
    // 한 사람이 분당 20개까지라 작성자를 셋으로 나눈다
    const made = await call(handle, 'POST', `/api/community/shares/${SHARE}/comments`, { account: 'bob' + (i % 3), key: 'k-page-' + String(i).padStart(4, '0'), body: { body: '댓글 ' + i } });
    assert.equal(made.status, 201, '댓글 ' + i);
  }
  const first = await call(handle, 'GET', `/api/community/shares/${SHARE}/comments`, { account: 'bob' });
  assert.equal(first.status, 200);
  assert.equal(first.body.comments.length, 50, '첫 쪽은 최신 50개');
  assert.ok(first.body.nextBefore, '더 있으면 다음 시각을 준다');
  const second = await call(handle, 'GET', `/api/community/shares/${SHARE}/comments`, { account: 'bob', query: 'before=' + encodeURIComponent(first.body.nextBefore) });
  assert.equal(second.status, 200);
  assert.equal(second.body.comments.length, 10, '나머지 10개');
  assert.equal(second.body.nextBefore, null, '끝이면 다음 시각이 없다');
  const seen = [...first.body.comments, ...second.body.comments].map(row => row.id);
  assert.equal(new Set(seen).size, 60, '겹치지 않고 모두 나온다');
  const bogus = await call(handle, 'GET', `/api/community/shares/${SHARE}/comments`, { account: 'bob', query: 'before=not-a-date' });
  assert.equal(bogus.status, 200, '잘못된 시각은 처음 쪽으로 본다(오류로 닫지 않는다)');
  assert.equal(bogus.body.comments.length, 50);
});

// #2407 3단계: 검색 횟수와 결과 없음(첫 페이지 빈 목록)이 이름만으로 오른다. 검색어 원문은 넘기지 않고
// 다음 쪽의 빈 목록·검색어 없는 목록은 세지 않으며, 세기가 던져도 응답은 그대로다.
test('#2407 3단계 검색 계측: 결과 있음·없음·다음 쪽·무검색을 나눠 센다', async () => {
  const recorded = [];
  const service = {
    async discover({ query = '', cursor = '' }) {
      const empty = !String(cursor) && String(query).includes('없는');
      return { items: empty ? [] : [{ shareId: 'x' }], nextCursor: null, totalVisible: empty ? 0 : 1 };
    }
  };
  const authenticate = async () => principal('bob');
  const handle = createCommunityHandler({ authenticate, service, productId: PRODUCT, onUsage: (metric) => recorded.push(metric) });
  const search = (qs) => handle({ method: 'GET', path: '/api/community/shares', query: new URLSearchParams(qs), headers: {} });

  assert.equal((await search('q=있는검색어')).status, 200);
  assert.deepEqual(recorded, ['explore_search']);
  assert.equal((await search('q=없는검색어비밀')).status, 200);
  assert.deepEqual(recorded, ['explore_search', 'explore_search', 'explore_search_empty']);
  assert.equal((await search('q=없는검색어비밀&cursor=abc')).status, 200);
  assert.deepEqual(recorded.at(-1), 'explore_search', '다음 쪽 빈 목록은 결과 없음으로 세지 않는다');
  assert.equal(recorded.filter((m) => m === 'explore_search_empty').length, 1);
  assert.equal((await search('')).status, 200);
  assert.equal(recorded.filter((m) => m === 'explore_search').length, 3, '검색어 없는 목록은 검색으로 세지 않는다');
  assert.ok(!recorded.join(',').includes('없는검색어비밀') && !recorded.join(',').includes('있는검색어'), '검색어 원문이 세기에 실렸다');

  const throwing = createCommunityHandler({
    authenticate, service, productId: PRODUCT,
    onUsage: () => { throw new Error('counter down'); }
  });
  const out = await throwing({ method: 'GET', path: '/api/community/shares', query: new URLSearchParams('q=없는검색어비밀'), headers: {} });
  assert.equal(out.status, 200, '세기 실패가 검색 응답을 막지 않는다');
  assert.equal(out.body.items.length, 0);
});

// 보안 점검 2026-12-18: 차단·해제·그만 보기 쓰기와 공개 읽기에 계정(또는 IP)별 한도를 건다.
test('보안 점검 2026-12-18: 차단·그만 보기 쓰기에 계정별 한도를 걸고 다른 계정과 섞지 않는다',async()=>{
 let at=NOW;
 const limiter=createRateLimiter({now:()=>at});
 const {handle}=await setup({rateLimiter:limiter});
 const limit=REQUEST_RATE_LIMITS.selfWrite.account[0].limit;
 const routes=[
  ['POST block',account=>['POST',`/api/community/shares/${SHARE}/block`,{account}]],
  ['DELETE block',account=>['DELETE',`/api/community/shares/${SHARE}/block`,{account}]],
  ['DELETE me/block',account=>['DELETE','/api/community/me/blocks/alicehome',{account}]],
  ['PUT viewer-hide',account=>['PUT','/api/community/me/viewer-hides/tree/t-1',{account,body:{title:'t',at:NOW}}]],
  ['DELETE viewer-hide item',account=>['DELETE','/api/community/me/viewer-hides/tree/t-1',{account}]],
  ['DELETE viewer-hides all',account=>['DELETE','/api/community/me/viewer-hides',{account}]]
 ];
 for(const [name,route] of routes){
  at+=61_000;
  const [method,path,opts]=route('bob');
  for(let i=0;i<limit;i+=1)assert.equal((await call(handle,method,path,opts)).status,200,`${name} ${i}`);
  const blocked=await call(handle,method,path,opts);
  assert.equal(blocked.status,429,`${name} 429`);
  assert.equal(blocked.body.error.code,'rate_limited');
  assert.ok(Number(blocked.headers['retry-after'])>=1,`${name} retry-after`);
  const [, ,otherOpts]=route('carol');
  assert.equal((await call(handle,method,path,otherOpts)).status,200,`${name}: 다른 계정은 섞이지 않는다`);
 }
});

test('보안 점검 2026-12-18: 공개 읽기 경로에 한도를 걸고 계정·아이피별로 섞지 않는다',async()=>{
 let at=NOW;
 const limiter=createRateLimiter({now:()=>at});
 const {handle}=await setup({rateLimiter:limiter});
 const limit=REQUEST_RATE_LIMITS.publicRead.account[0].limit;
 const routes=[
  ['/api/community/people',''],
  ['/api/community/shares',''],
  ['/api/public/moments',''],
  ['/api/public/tag-moments','tag='+encodeURIComponent('노래:Super Shy')],
  ['/api/public/fan-picks','tag='+encodeURIComponent('Super Shy')],
  ['/api/public/same-song-moments',''],
  ['/api/community/stats',''],
  ['/api/community/regions','']
 ];
 for(const [path,query] of routes){
  at+=61_000;
  for(let i=0;i<limit;i+=1){
   const res=await call(handle,'GET',path,{account:'viewer',query});
   assert.equal(res.status,200,`${path} ${i}: ${JSON.stringify(res.body)}`);
  }
  const blocked=await call(handle,'GET',path,{account:'viewer',query});
  assert.equal(blocked.status,429,`${path} 429`);
  assert.equal(blocked.body.error.code,'rate_limited');
  assert.ok(Number(blocked.headers['retry-after'])>=1,`${path} retry-after`);
  assert.equal((await call(handle,'GET',path,{account:'reader',query})).status,200,`${path}: 다른 계정은 섞이지 않는다`);
 }
 // 로그아웃 공개 읽기는 프록시가 확인한 IP별로 센다.
 let ipAt=NOW;
 const anonymous=await setup({rateLimiter:createRateLimiter({now:()=>ipAt}),clientIpTrusted:true});
 for(let i=0;i<limit;i+=1)assert.equal((await call(anonymous.handle,'GET','/api/community/shares',{ip:'203.0.113.9'})).status,200,`ip ${i}`);
 const blocked=await call(anonymous.handle,'GET','/api/community/shares',{ip:'203.0.113.9'});
 assert.equal(blocked.status,429);
 assert.equal(blocked.body.error.code,'rate_limited');
 assert.ok(Number(blocked.headers['retry-after'])>=1);
 assert.equal((await call(anonymous.handle,'GET','/api/community/shares',{ip:'203.0.113.10'})).status,200,'다른 IP는 섞이지 않는다');
});
