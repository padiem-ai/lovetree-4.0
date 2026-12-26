import {createCommunityApi} from '../public/v41/community-api.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createShareApi} from '../public/v41/share-api.mjs';
import {setVisitMode} from '../public/v41/visit-mode.mjs';
test('share client uses only fixed same-origin endpoints',async()=>{
 const calls=[],fetchImpl=async(url,init={})=>{calls.push([url,init.method||'GET',init.body]);return new Response(JSON.stringify(url.includes('/public/')?{share:{id:'token'},tree:{}}:{shares:[]}),{headers:{'content-type':'application/json'}});};
 const api=createShareApi({fetchImpl});await api.preview({treeId:'t'});await api.create({treeId:'t'});await api.list();await api.revoke('abc');await api.read('abc');await api.readVisit('abc');
 assert.deepEqual(calls.map(c=>c.slice(0,2)),[['/api/shares/preview','POST'],['/api/shares','POST'],['/api/shares','GET'],['/api/shares/abc','DELETE'],['/api/public/shares/abc','GET'],['/api/public/visits/abc','GET']]);
});
test('방문 모드에서는 공유·트리 설정 쓰기가 보내지 않고 방문 읽기는 허용한다', async (t) => {
  setVisitMode(true);
  t.after(() => setVisitMode(false));
  const calls = [];
  const api = createShareApi({fetchImpl:async (url, init = {}) => {
    calls.push([url, init.method || 'GET']);
    return Response.json({visit:{shareId:'token'},tree:{},shelf:[],stats:{}});
  }});
  const blocked = await api.setTreeVisibility('tree-a', 'private');
  const discoverBlocked = await api.setTreeDiscover('tree-a', true);
  for (const answer of [blocked, discoverBlocked]) {
    assert.equal(answer.status, 403);
    assert.equal(answer.code, 'visit_read_only');
  }
  assert.deepEqual(calls, []);
  assert.equal((await api.readVisit('token')).ok, true);
  assert.deepEqual(calls, [['/api/public/visits/token', 'GET']]);
});

// #952: 셸·HTML·CSS 글자 검사 16개를 걷어냈다. 링크 만들기 전 미리보기 확인·공개 읽기 경로·회수 안내·
// 공개 범위 문구는 이제 동작 시험이 본다 — 공유 창 단계(v41-share-steps: 미리보기 전 링크 막힘·3단계·discover PUT),
// 손님 화면(v41-share-guest-635: ?open=·쓰기 0건), 공개 응답(pages-search-preview: 회수 안내·noindex·카드).
// 남은 것은 셸이 실제로 부르는 api 표면이다.
test('4.1 share api 표면: 트리 공개는 setTreeVisibility·둘러보기 소개는 setTreeDiscover로 부른다', () => {
 const api=createShareApi({fetchImpl:async()=>new Response('{}',{headers:{'content-type':'application/json'}})});
 assert.equal(typeof api.setTreeVisibility,'function','설정의 트리 공개는 setTreeVisibility(visibility PUT)');
 assert.equal(typeof api.setTreeDiscover,'function','둘러보기 소개는 setTreeDiscover(서버가 판단)');
 // 옛 setDiscoverable은 share-api.mjs에 남아 있지만 부르는 곳이 없다(셸은 discover PUT을 쓴다 — v41-share-steps 5번).
 // 지울지는 제품 코드 정리 건으로 따로 볼 일이라 이 PR에서 손대지 않는다.
});

test('#3213 직접 고른 나만 보기만 링크 닫기를 요청하고 해당 트리의 닫은 수를 확인한다', async () => {
  const calls = [], treeId = 'tree-a';
  const closed = {treeId, visibility:'private', discover:false, closedLinks:2};
  let reply = closed;
  const api = createShareApi({fetchImpl:async (url, init) => {
    calls.push([url, init.method, JSON.parse(init.body)]);
    return Response.json(reply);
  }});
  const close = () => api.setTreeVisibility(treeId, 'private', {closeLinks:true});
  const answer = await close();
  assert.equal(answer.ok, true);
  assert.equal(answer.closedLinks, 2);
  reply = {treeId, visibility:'private', discover:true};
  assert.equal((await api.setTreeVisibility(treeId, 'private')).ok, true, '자동 처리에는 기존 계약 유지');
  reply = {treeId, visibility:'public', discover:true};
  assert.equal((await api.setTreeVisibility(treeId, 'public', {closeLinks:true})).ok, true);
  assert.deepEqual(calls, [
    ['/api/trees/tree-a/visibility', 'PUT', {visibility:'private', closeLinks:true}],
    ['/api/trees/tree-a/visibility', 'PUT', {visibility:'private'}],
    ['/api/trees/tree-a/visibility', 'PUT', {visibility:'public'}]
  ]);
  reply = {...closed, closedLinks:0};
  assert.equal((await close()).ok, true);
  for (const invalid of [{treeId:'tree-b'}, {visibility:'public'}, {discover:true}, {closedLinks:undefined}, {closedLinks:'2'}, {closedLinks:-1}]) {
    reply = {...closed, ...invalid};
    assert.equal((await close()).ok, false, '닫기 결과를 확인하지 못하면 성공으로 알리지 않는다');
  }
});

test('#3213 실제 주소 닫기 PUT 전과 응답 완료·유실 직후에만 해당 트리의 변경 표식을 바꾼다', async t => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    setVisitMode(false);
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  });
  const marks = [], calls = [];
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    setItem(key, value) { marks.push([key, value]); }
  }});
  const treeId = 'tree-a', closed = {treeId, visibility:'private', discover:false, closedLinks:1};
  let gate;
  const api = createShareApi({fetchImpl:async (path, init) => {
    calls.push([path, init.method, JSON.parse(init.body), marks.length]);
    return gate ? gate.promise : Response.json(closed);
  }});
  const close = () => api.setTreeVisibility(treeId, 'private', {closeLinks:true});
  setVisitMode(true);
  assert.equal((await close()).code, 'visit_read_only');
  setVisitMode(false);
  assert.deepEqual(calls, []);
  await api.setTreeVisibility(treeId, 'private');
  await api.setTreeVisibility(treeId, 'private', {closeLinks:false});
  await api.setTreeVisibility(treeId, 'public', {closeLinks:true});
  assert.deepEqual(marks, []);
  for (const lost of [false, true]) {
    gate = Promise.withResolvers();
    const before = marks.length;
    const pending = close(), during = marks.length;
    if (lost) gate.reject(new Error('lost'));
    else gate.resolve(Response.json(closed));
    assert.equal((await pending).ok, !lost);
    assert.deepEqual(calls.at(-1), ['/api/trees/tree-a/visibility', 'PUT', {visibility:'private', closeLinks:true}, before + 1]);
    assert.equal(during, before + 1);
    assert.equal(marks.length, before + 2);
  }
  assert.equal(new Set(marks.map(([, value]) => value)).size, 4);
  for (const [key, value] of marks) {
    assert.equal(key, 'lt:share-close:tree-a');
    assert.match(value, /^\d+:\d+(?:\.\d+)?(?:e-\d+)?$/);
  }
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, get() { throw new Error('blocked'); }});
  gate = null;
  assert.equal((await close()).ok, true, '저장소가 막혀도 서버 응답이 기준이다');
});

test('공유 목록 이어 받기 주소는 커서만 인코딩하고 첫 호출은 그대로 둔다', async () => {
  const urls=[];
  const api=createShareApi({fetchImpl:async url=>{urls.push(url);return Response.json({shares:[],nextCursor:null});}});
  await api.list();
  await api.list('cursor+=/');
  assert.deepEqual(urls,['/api/shares','/api/shares?cursor=cursor%2B%3D%2F']);
});

test('방문 중 담기 전용 POST만 서버로 보낸다',async t=>{
 setVisitMode(true);t.after(()=>setVisitMode(false));
 const calls=[];
 const api=createShareApi({fetchImpl:async(path,init)=>{calls.push([path,init]);return Response.json({treeId:'mine',revision:2});}});
 const shareId='s'.repeat(24), input={treeId:'mine',expectedSubject:'reader',expectedRevision:1};
 assert.equal((await api.saveVisitMoment(shareId,'moment-a',input,'first-save')).status,200);
 assert.equal((await api.create({})).code,'visit_read_only');
 assert.equal((await api.saveVisitMoment(shareId,'../workspace',input,'bad')).code,'visit_read_only');
 assert.equal(calls.length,1);
 const [path,init]=calls[0];
 assert.equal(path,'/api/visits/'+shareId+'/moments/moment-a/save');
 assert.equal(init.method,'POST');assert.equal(init.credentials,'same-origin');
 assert.equal(init.headers['idempotency-key'],'first-save');assert.deepEqual(JSON.parse(init.body),input);
});

test('담은 순간의 출처는 지금도 읽히는 순간에만 연결한다',async()=>{
 const source={shareId:'s'.repeat(24),momentId:'first'};
 let response=Response.json({tree:{moments:[{id:'first'}]}});
 const api=createShareApi({fetchImpl:async()=>response});
 assert.deepEqual(await api.resolveVisitSource(source),{state:'available',href:'#visit/'+source.shareId+'/tree',momentId:'first'});
 response=Response.json({tree:{moments:[]}});
 assert.equal((await api.resolveVisitSource(source)).state,'unavailable');
 for(const code of [403,404,410,413,422,429,503]){
   response=Response.json({error:{}},{status:code});
   assert.deepEqual(await api.resolveVisitSource(source),{state:[429,503].includes(code)?'retry':'unavailable',status:code});
 }
});


test('방문에서 선택한 트리의 소셜 요청만 네트워크로 보낸다',async(t)=>{
 const id='s'.repeat(24),other='x'.repeat(24),calls=[];
 const previous=Object.getOwnPropertyDescriptors(globalThis);
 t.after(()=>{
  setVisitMode(false);
  for(const key of ['LT41','location']){
   if(previous[key])Object.defineProperty(globalThis,key,previous[key]);
   else delete globalThis[key];
  }
 });
 globalThis.LT41={tree:{id},visitReadOnly:true};
 globalThis.location={hash:'#visit/'+id+'/book'};
 setVisitMode(true);
 const api=createCommunityApi({fetchImpl:async(path,init)=>{calls.push([init.method,path]);return Response.json({});}});
 for(const result of [await api.comment(id,'댓글'),await api.react(id,true,'heart'),await api.favorite(id,true),
   await api.momentComment(id,'m1','댓글'),await api.momentReact(id,'m1',false),await api.removeComment('c1',{shareId:id,momentId:'m1'})])
  assert.equal(result.ok,true);
 const base='/api/community/shares/'+id;
 assert.deepEqual(calls,[['POST',base+'/comments'],['PUT',base+'/reaction'],['PUT',base+'/favorite'],
  ['POST',base+'/moments/m1/comments'],['DELETE',base+'/moments/m1/reaction'],['DELETE',base+'/moments/m1/comments/c1']]);
 for(const result of [await api.favorite(other,true),await api.removeComment('c1'),await api.block(other),await api.report(other,'사유')])
  assert.equal(result.code,'visit_read_only');
 assert.equal(calls.length,6);
 // #1443 3단계: 옛 미리보기 창의 ⋯(신고·이 공개자 숨기기)와 '이 무대에 한 표'(11-27 결정 8)가 방문 화면 창으로 왔다.
 // 방문한 그 트리에만, 방문자 자신의 행동으로 보낸다 — 다른 트리로 가는 것은 위에서 그대로 막힌다.
 for(const result of [await api.block(id),await api.report(id,'사유'),await api.voteStage('stage',true)])
  assert.equal(result.ok,true);
 assert.deepEqual(calls.slice(6),[['POST',base+'/block'],['POST',base+'/report'],['PUT','/api/community/stages/stage/vote']]);
 // 방문 주소가 아니면(방문 끝) 무대 한 표도 다시 막힌다.
 globalThis.location={hash:'#explore'};
 assert.equal((await api.voteStage('stage',true)).code,'visit_read_only');
 assert.equal(calls.length,9);
});
