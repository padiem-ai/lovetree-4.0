import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree,editTree,addMoment,createPath,validateState as validateServerState,normalizePrefs,MAX_MOMENTS} from '../src/domain.js';
import {validateState as validateBrowserState} from '../public/v41/domain.mjs';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryTreeDiscoverRepo} from '../server/testing/memory-tree-discover-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createShareHandler,createShareService,projectSharedTree,projectSharedTreeFromScan,projectSharedTreeOnly} from '../server/share-service.js';
import {createRateLimiter} from '../server/rate-limit.js';
import {createProxy} from '../functions/_lib/proxy.js';
import {createTreePreview} from '../functions/_lib/tree-preview.mjs';
import {PUBLIC_TREE_FIELDS,PUBLIC_PATH_FIELDS,PUBLIC_MOMENT_FIELDS,PUBLIC_MEDIA_FIELDS,PUBLIC_VISIT_PREFS,projectPublicVisitPrefs,projectPublicMoment} from '../server/public-projection.js';
import {createMemberSession} from '../public/v41/member-session.mjs';
import {safePublicThumbnail} from '../public/v41/public-thumbnail.mjs';
import {ApiError} from '../server/errors.js';
import {createServer} from 'node:http';
import {createNodeHandler} from '../server/http.js';
import {DEFAULT_RESPONSE_LIMIT_BYTES,PUBLIC_TREE_RESPONSE_LIMIT_BYTES} from '../server/response-limits.js';
import {listenOnSafePort} from './helpers/safe-port.mjs';

const PRODUCT='lovetree-test',CLOCK='2026-11-01T00:00:00.000Z';
const principal=subjectId=>({productId:PRODUCT,subjectId});
const first=createTree({subject:'윤슬',title:'첫 장면',note:'비밀 마음',emotion:'설렘',date:'2026-11-01',url:'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg'},CLOCK);
const second=createTree({subject:'다른 대상',title:'다른 트리',note:'절대 공개하지 않음',emotion:'위로',date:'2026-11-01',url:'https://example.com/public'},CLOCK);
const state={version:1,trees:[first,second]};

// 공개 상한(16MB)과 기본 상한(8MB) 사이에 들도록 순간 수를 정한다 — 상한이 100000으로 올라가
// MAX_MOMENTS개를 채우면 공개 한도를 넘어 413이 된다.
const DENSE_MOMENTS=3000;
function densePublicTree() {
 const tree=createTree({subject:'공개 기록',note:'첫 장면'},CLOCK);
 const ids=Array.from({length:DENSE_MOMENTS},(_,index)=>('dense-moment-'+index).padEnd(36,'x'));
 const common={
  ...tree.moments[0],
  title:'가'.repeat(80),
  note:'나'.repeat(500),
  keywords:Array.from({length:20},(_,index)=>'다'.repeat(22)+String(index).padStart(2,'0'))
 };
 const relation='라'.repeat(100);
 const moments=ids.map((id,index)=>({
  ...common,
  id,
  parentId:index===0?null:ids[0],
  relation:index===0?'':relation,
  links:Array.from({length:20},(_,offset)=>ids[(index+offset+1)%ids.length])
 }));
 return {...tree,coverMomentId:ids[0],moments};
}

async function setup(documentState=state,admin=null,{visibilityRepo=null,discoverRepo=null,communityRepo=null,rateLimiter=null,now=()=>Date.now(),handleRepo=null,followRepo=null}={}){
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 await workspace.write(principal('alice'),{state:documentState,expectedRevision:0,clientKey:'seed',});
 const shareRepo=createMemoryShareRepo();let n=0;
 const service=createShareService({shareRepo,workspaceRepo,visibilityRepo,discoverRepo,communityRepo,productId:PRODUCT,admin,makeId:()=>String(++n).padStart(24,'s'),rateLimiter,now,handleRepo,followRepo});
 const authenticate=async request=>principal(request.headers?.account||'alice');
 return {workspace,workspaceRepo,shareRepo,visibilityRepo,discoverRepo,communityRepo,service,handle:createShareHandler({authenticate,service,productId:PRODUCT})};
}
const request=(handle,method,path,body,account)=>handle({method,path,headers:{...(body?{'content-type':'application/json'}:{}),...(account?{account}:{})},body:body?JSON.stringify(body):''});

test('#1815 긴 순간으로 채운 공개 트리는 중계를 거쳐 읽히고 바이트 상한 초과는 서버에서 알린다',async t=>{
 const tree=densePublicTree(),subjectId='alice',owner=principal(subjectId);
 const {handle,shareRepo,workspace}=await setup({version:1,trees:[tree]});
 const shareId='large-public-test'.padEnd(24,'x');
 await shareRepo.create({productId:PRODUCT,subjectId,shareId,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book'});

 const handler=createNodeHandler(handle),server=createServer(handler);
 t.after(async()=>{
  await new Promise(resolve=>server.close(resolve));
  await handler.closeAfterResponse();
 });
 await listenOnSafePort(server,'127.0.0.1');
 const origin='http://127.0.0.1:'+server.address().port;
 const proxy=createProxy();
 const paths=['shares','visits'].map(kind=>'/api/public/'+kind+'/'+shareId);
 for(const path of paths){
  const response=await proxy({request:new Request('https://front.test'+path),env:{LOVETREE_API_ORIGIN:origin}});
  assert.equal(response.status,200,path);
  const bytes=await response.text();
  assert.ok(Buffer.byteLength(bytes)>DEFAULT_RESPONSE_LIMIT_BYTES,path+' 기존 상한을 넘는 자료다');
  assert.ok(Buffer.byteLength(bytes)<=PUBLIC_TREE_RESPONSE_LIMIT_BYTES,path+' 공개 상한 안에 있다');
  const {tree:projected}=JSON.parse(bytes);
  assert.equal(projected.moments.length,DENSE_MOMENTS);
  assert.equal(projected.moments.at(-1).id,tree.moments.at(-1).id);
 }

 const previewRequest=host=>new Request(host+'/api/shares/preview',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book'})
 });
 const preview=await proxy({request:previewRequest('https://front.test'),env:{LOVETREE_API_ORIGIN:origin}});
 assert.equal(preview.status,200);
 assert.equal((await preview.json()).preview.tree.moments.length,DENSE_MOMENTS);

 const longUrl='https://public.example/record/'+'x'.repeat(1900);
 const larger={...tree,moments:tree.moments.map(moment=>({...moment,url:longUrl}))};
 await workspace.write(owner,{state:{version:1,trees:[larger]},expectedRevision:1,clientKey:'large-public-read'});
 for(const url of [...paths.map(path=>origin+path),previewRequest(origin)]){
  const response=await fetch(url);
  assert.equal(response.status,413);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await response.json(),{error:{
   code:'public_tree_too_large',message:'공개로 불러올 수 있는 기록 크기를 넘었어요.'
  }});
 }
});

test('preview is non-mutating and explicit create exposes one projected tree only',async()=>{
 const {handle,workspaceRepo}=await setup(),input={treeId:first.id,entryMomentId:first.moments[0].id,view:'board'};
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 assert.equal(preview.status,200);assert.equal(preview.body.preview.tree.moments[0].url,'');assert.equal(preview.body.preview.omittedPrivateMedia,1);
 // #425 2번: 공개 응답에는 올린 사진 주소(/api/media/)가 한 건도 없다.
 assert.equal(JSON.stringify(preview.body).includes('/api/media/'),false,'미리보기에 올린 사진 주소가 없다');
 // 순간 자리(제목·감정·날짜·마음)와 개수는 그대로 남는다.
 const projectedMoment=preview.body.preview.tree.moments[0],sourceMoment=first.moments[0];
 assert.equal(preview.body.preview.tree.moments.length,first.moments.length,'순간 개수는 그대로');
 assert.deepEqual({title:projectedMoment.title,emotion:projectedMoment.emotion,date:projectedMoment.date,note:projectedMoment.note,parentId:projectedMoment.parentId},{title:sourceMoment.title,emotion:sourceMoment.emotion,date:sourceMoment.date,note:sourceMoment.note,parentId:sourceMoment.parentId},'순간 자리는 그대로');
 // 이미 올린 사진은 저장본에서 지워지지 않는다 — 공개 응답만 주소를 뺀다.
 const stored=await workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 assert.equal(stored.doc.trees[0].moments[0].url,sourceMoment.url,'저장본의 사진 주소는 그대로');
 assert.deepEqual((await request(handle,'GET','/api/shares',null,'alice')).body.shares,[]);
 const unpreviewed=await request(handle,'POST','/api/shares',input,'alice');assert.equal(unpreviewed.status,409);assert.equal(unpreviewed.body.error.code,'share_preview_stale');
 const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');assert.equal(made.status,201);assert.equal(made.body.share.discoverable,false);
 assert.equal((await request(handle,'PUT','/api/shares/'+made.body.share.id+'/discovery',null,'bob')).status,403);
 const listed=await request(handle,'PUT','/api/shares/'+made.body.share.id+'/discovery',null,'alice');assert.equal(listed.body.share.discoverable,true);
 const unlisted=await request(handle,'DELETE','/api/shares/'+made.body.share.id+'/discovery',null,'alice');assert.equal(unlisted.body.share.discoverable,false);
 const publicRead=await request(handle,'GET','/api/public/shares/'+made.body.share.id);
 assert.equal(publicRead.status,200);assert.equal(publicRead.headers['cache-control'],'no-store, max-age=0');
 assert.equal(publicRead.body.tree.id,made.body.share.id,'공개 트리 손잡이는 내부 트리 id가 아니라 공유 id다');
 assert.deepEqual(Object.keys(publicRead.body.share).sort(),['entryMomentId','id','view']);
 assert.equal(Object.hasOwn(publicRead.body.share,'saveCount'),false,'공개 읽기 응답에 담긴 횟수가 없다');
 assert.deepEqual(Object.keys(publicRead.body.tree).sort(),PUBLIC_TREE_FIELDS.filter(key=>!['coverMode','coverScene','paths'].includes(key)).sort());
 assert.equal(JSON.stringify(publicRead.body).includes(first.id),false,'주인 내부 트리 id는 응답에 없다');
 assert.equal('treeId' in publicRead.body.share,false,'공유 요약에 내부 treeId가 없다');
 assert.equal(publicRead.body.tree.moments[0].url,'');
 assert.equal(JSON.stringify(publicRead.body).includes('/api/media/'),false,'공유 응답에 올린 사진 주소가 없다');
 assert.equal(JSON.stringify(publicRead.body).includes(second.title),false);assert.equal('state' in publicRead.body,false);assert.equal(JSON.stringify(publicRead.body).includes('alice'),false);
});

// 2026-11-30: 공개 공유 상세(읽기·방문)는 주인 공개 아이디 하나만 내보낸다.
test('공개 공유 상세는 owner.handle만 담고 이메일·내부 id를 내보내지 않는다',async()=>{
 const handleRepo={get:async({subjectId})=>subjectId==='alice'?{handle:'gardener-4821'}:null};
 const {handle}=await setup(state,null,{handleRepo});
 const input={treeId:first.id,entryMomentId:first.moments[0].id,view:'book'};
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');
 const read=await request(handle,'GET','/api/public/shares/'+made.body.share.id);
 assert.equal(read.status,200);
 assert.deepEqual(read.body.share.owner,{handle:'gardener-4821'});
 assert.deepEqual(Object.keys(read.body.share.owner),['handle']);
 const visit=await request(handle,'GET','/api/public/visits/'+made.body.share.id);
 assert.deepEqual(visit.body.visit.owner,{handle:'gardener-4821'});
 const body=JSON.stringify({read:read.body,visit:visit.body});
 for(const secret of ['alice','@','example.test'])assert.equal(body.includes(secret),false,secret);
});

test('#3001 공개 공유 읽기·방문의 주인 정보에 팔로워 수가 함께 나오고 내부 식별자는 나가지 않는다',async()=>{
 const handleRepo={get:async({subjectId})=>subjectId==='alice'?{handle:'gardener-4821'}:null};
 const calls=[];
 const followRepo={followers:async input=>{calls.push(input);return [
  {subjectId:'fan-internal-1',handle:'fan_one',createdAt:CLOCK},
  {subjectId:'fan-internal-2',handle:'fan_two',createdAt:CLOCK}
 ];}};
 const {handle}=await setup(state,null,{handleRepo,followRepo});
 const input={treeId:first.id,entryMomentId:first.moments[0].id,view:'book'};
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');
 const read=await request(handle,'GET','/api/public/shares/'+made.body.share.id);
 assert.equal(read.status,200);
 assert.deepEqual(read.body.share.owner,{handle:'gardener-4821',followerCount:2});
 const visit=await request(handle,'GET','/api/public/visits/'+made.body.share.id);
 assert.equal(visit.status,200);
 assert.deepEqual(visit.body.visit.owner,{handle:'gardener-4821',followerCount:2});
 const body=JSON.stringify({read:read.body,visit:visit.body});
 for(const secret of ['fan-internal-1','fan-internal-2','subjectId','fan_one','fan_two'])assert.equal(body.includes(secret),false,secret+' 노출 금지');
 assert.ok(calls.length>=2&&calls.every(call=>call.followeeSubjectId==='alice'));
});

test('공유 미리보기·만들기 횟수 제한은 행을 늘리지 않고 창이 지나면 다시 허용한다',async()=>{
 let at=Date.parse('2026-11-28T00:00:00.000Z');
 const {handle,shareRepo}=await setup(state,null,{rateLimiter:createRateLimiter({now:()=>at}),now:()=>at});
 const input={treeId:first.id,entryMomentId:first.moments[0].id,view:'book'};
 for(let index=0;index<10;index+=1)assert.equal((await request(handle,'POST','/api/shares/preview',input,'alice')).status,200);
 const limitedPreview=await request(handle,'POST','/api/shares/preview',input,'alice');
 assert.equal(limitedPreview.status,429);assert.equal(limitedPreview.headers['retry-after']!==undefined,true);
 at+=10_000;
 const madeIds=[];
 for(let index=0;index<5;index+=1){
  const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
  const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');
  assert.equal(made.status,201);madeIds.push(made.body.share.id);
  await shareRepo.revoke({productId:PRODUCT,subjectId:'alice',shareId:made.body.share.id});
 }
 const before=(await shareRepo.list({productId:PRODUCT,subjectId:'alice'})).length;
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const limitedCreate=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');
 assert.equal(limitedCreate.status,429);assert.equal(limitedCreate.headers['retry-after']!==undefined,true);
 assert.equal((await shareRepo.list({productId:PRODUCT,subjectId:'alice'})).length,before);
 at+=10_000;
 const after=await request(handle,'POST','/api/shares/preview',input,'alice');
 const allowed=await request(handle,'POST','/api/shares',{...input,previewToken:after.body.preview.previewToken},'alice');
 assert.equal(allowed.status,201);assert.equal(new Set([...madeIds,allowed.body.share.id]).size,6);
});

test('미리보기 토큰은 1회성이고 응답 유실 재시도는 같은 공유를 돌려준다',async()=>{
 const {handle,shareRepo}=await setup(),input={treeId:first.id,entryMomentId:first.moments[0].id,view:'book'};
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const payload={...input,previewToken:preview.body.preview.previewToken};
 const made=await request(handle,'POST','/api/shares',payload,'alice');
 const replay=await request(handle,'POST','/api/shares',payload,'alice');
 assert.equal(made.status,201);assert.equal(replay.status,201);assert.equal(replay.body.share.id,made.body.share.id);
 assert.equal((await shareRepo.list({productId:PRODUCT,subjectId:'alice'})).length,1);
 const nextPreview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const next=await request(handle,'POST','/api/shares',{...input,previewToken:nextPreview.body.preview.previewToken},'alice');
 assert.equal(next.status,409);assert.equal(next.body.error.code,'share_mode_taken');
 const videoInput={...input,mode:'video'};
 const videoPreview=await request(handle,'POST','/api/shares/preview',videoInput,'alice');
 const video=await request(handle,'POST','/api/shares',{...videoInput,previewToken:videoPreview.body.preview.previewToken},'alice');
 assert.equal(video.status,201);assert.notEqual(video.body.share.id,made.body.share.id);
 assert.equal(video.body.share.mode,'video');
 assert.equal((await shareRepo.list({productId:PRODUCT,subjectId:'alice'})).filter(row=>row.status==='active').length,2);
});

test('미리보기 토큰은 5분 뒤 만료되고 그 사이 기록이 바뀌면 다시 미리 봐야 한다',async()=>{
 let at=Date.parse('2026-11-28T00:00:00.000Z');
 const {handle,workspace}=await setup(state,null,{now:()=>at}),input={treeId:first.id,entryMomentId:first.moments[0].id,view:'book'};
 const expired=await request(handle,'POST','/api/shares/preview',input,'alice');
 at+=300_000;
 const expiredCreate=await request(handle,'POST','/api/shares',{...input,previewToken:expired.body.preview.previewToken},'alice');
 assert.equal(expiredCreate.status,409);assert.equal(expiredCreate.body.error.code,'share_preview_expired');
 const stale=await request(handle,'POST','/api/shares/preview',input,'alice');
 const changed=structuredClone(state);changed.trees[0].title='바뀐 제목';
 await workspace.write(principal('alice'),{state:changed,expectedRevision:1,clientKey:'stale-preview'});
 const staleCreate=await request(handle,'POST','/api/shares',{...input,previewToken:stale.body.preview.previewToken},'alice');
 assert.equal(staleCreate.status,409);assert.equal(staleCreate.body.error.code,'share_preview_stale');
});

test('공개 투영은 허용 목록 밖 필드를 버리고 내부 트리 id를 공유 id로 바꾼다',()=>{
 const source=structuredClone(first);
 source.email='owner@example.test';source.subjectId='owner-subject';source.treeId='owner-tree';source.prefs={displayName:'주인',accentColor:'rose'};source.futureTreeField='future-tree-value';
 const moment=source.moments[0];
 moment.copiedFrom='copied-source';moment.futureMomentField='future-moment-value';moment.links=[{id:'future-link'}];moment.keywords=['무대:시험',{value:'future-keyword'}];
 moment.mediaMetadata={title:'영상 제목',channel:'영상 채널',source:'private.example',thumbnail:'https://front.test/api/media/private-thumb.jpg',vertical:true,width:1080,height:1920,futureMediaField:'future-media-value'};
 const projected=projectSharedTreeFromScan({state:{trees:[source]}},source.id,'public-share-id');
 assert.equal(projected.tree.id,'public-share-id');
 assert.deepEqual(Object.keys(projected.tree).sort(),PUBLIC_TREE_FIELDS.filter(key=>!['coverMode','coverScene','paths'].includes(key)).sort());
 assert.deepEqual(Object.keys(projected.tree.moments[0]).sort(),['createdAt','date','emotion','id','keywords','links','mediaMetadata','note','parentId','relation','title','url']);
 assert.deepEqual(Object.keys(projected.tree.moments[0].mediaMetadata).sort(),['channel','height','title','vertical','width']);
 assert.deepEqual(projected.tree.moments[0].links,[]);
 assert.deepEqual(projected.tree.moments[0].keywords,['무대:시험']);
 assert.equal(projected.tree.moments[0].url,'');
 assert.equal(projected.omittedPrivateMedia,1);
 const body=JSON.stringify(projected);
 for(const value of ['owner@example.test','owner-subject','owner-tree','future-tree-value','copied-source','future-moment-value','future-link','future-keyword','future-media-value','/api/media/'])assert.equal(body.includes(value),false,value);
 assert.equal(source.email,'owner@example.test','주인 저장 사본은 바뀌지 않는다');
 assert.equal(moment.copiedFrom,'copied-source','원본 복사 출처도 저장 사본에 남는다');
});

test('저장 미디어 형식은 서버와 화면에서 같고 원본 주소는 유지한다',()=>{
 const tree=createTree({subject:'저장 검사',title:'시작',note:'기록',emotion:'설렘',date:'2026-11-27',url:'https://example.com/video'},CLOCK);
 const metadata={title:'기존 영상',channel:'채널',source:'example.com',thumbnail:'http://images.example.com/old.jpg',thumbnailUrl:'https://images.example.com/alias.jpg',poster:'/api/media/private.jpg',image:'data:image/png;base64,AAAA',authorName:'저자',vertical:true,width:1080,height:1920,unknownKey:'저장 금지'};
 const record={version:1,trees:[{...tree,moments:[{...tree.moments[0],mediaMetadata:metadata}]}]};
 const expected={...metadata};delete expected.unknownKey;
 const server=validateServerState(record),browser=validateBrowserState(record);
 assert.deepEqual(browser,server,'서버와 화면 저장 모양이 같다');
 assert.deepEqual(server.trees[0].moments[0].mediaMetadata,expected,'모르는 키는 버리고 원본 주소는 남긴다');
 for(const bad of [[], '문자열', {title:'가'.repeat(241)}, {thumbnail:'가'.repeat(2049)}, {vertical:'true'}, {width:100001}, {height:NaN}]){
  const candidate={version:1,trees:[{...tree,moments:[{...tree.moments[0],mediaMetadata:bad}]}]};
  assert.throws(()=>validateServerState(candidate),'서버 거부');
  assert.throws(()=>validateBrowserState(candidate),'화면 거부');
 }
});

test('공개 썸네일은 유튜브 그림 호스트만 허용한다',()=>{
 const external='https://images.example.com/articles/og.jpg?size=large';
 for(const value of ['https://ytimg.com/vi/abc123DEF45/hqdefault.jpg','https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg'])assert.equal(safePublicThumbnail(value),value);
 for(const value of [external,'https://ytimg.com.evil.example/vi/abc123DEF45/hqdefault.jpg','https://i.ytimg.com.evil.example/img.jpg','https://i.ytimg.com/api/media/private.png','/api/media/private.png','https://front.test/api/media/private.png','http://images.example.com/og.jpg','data:image/png;base64,AAAA','javascript:alert(1)','ftp://images.example.com/og.jpg','https://user:pass@images.example.com/og.jpg'])assert.equal(safePublicThumbnail(value),'',value);
 const tree=createTree({subject:'시험 대상',title:'기사 링크',note:'비YouTube 링크',emotion:'설렘',date:'2026-11-27',url:'https://example.com/article',mediaMetadata:{title:'기사 제목',channel:'기사 채널',thumbnail:external}},CLOCK);
 const projected=projectSharedTree({version:1,trees:[tree]},tree.id);
 assert.equal(tree.moments[0].mediaMetadata.thumbnail,external,'저장 원본에는 외부 썸네일이 유지된다');
 assert.equal(projected.tree.moments[0].mediaMetadata.thumbnail,undefined,'공개 응답에서 외부 썸네일을 거른다');
 const blocked=createTree({subject:'시험 대상',title:'위험 링크',note:'위험 썸네일',emotion:'설렘',date:'2026-11-27',url:'https://example.com/article',mediaMetadata:{title:'기사 제목',thumbnail:'http://images.example.com/og.jpg'}},CLOCK);
 assert.equal(blocked.moments[0].mediaMetadata.thumbnail,'http://images.example.com/og.jpg','저장 원본에는 평문 썸네일이 남는다');
 assert.equal(projectSharedTree({version:1,trees:[blocked]},blocked.id).tree.moments[0].mediaMetadata.thumbnail,undefined,'공개 응답에서만 평문 주소를 거른다');
});

test('#611 3번: 공개 공유 읽기에는 aiTester 한 비트만 내린다(계정·이메일·subject는 넣지 않는다)',async()=>{
 const input={treeId:first.id,entryMomentId:first.moments[0].id,view:'board'};
 // 보통 기록: 표지가 없다.
 const plain=await setup();
 const pPrev=await request(plain.handle,'POST','/api/shares/preview',input,'alice');
 const pMade=await request(plain.handle,'POST','/api/shares',{...input,previewToken:pPrev.body.preview.previewToken},'alice');
 const pRead=await request(plain.handle,'GET','/api/public/shares/'+pMade.body.share.id);
 assert.equal(pRead.status,200);assert.equal(pRead.body.aiTester,undefined,'일반 기록에는 표시하지 않는다');
 assert.equal(JSON.stringify(pRead.body).includes('alice'),false);
 assert.equal(JSON.stringify(pRead.body).match(/@/),null,'이메일이 없다');
 // ai_customer 역할: aiTester:true만 있다.
 const ai=await setup(state,{roleFor:async value=>value.subjectId==='alice'?'ai_customer':null});
 const aPrev=await request(ai.handle,'POST','/api/shares/preview',input,'alice');
 const aMade=await request(ai.handle,'POST','/api/shares',{...input,previewToken:aPrev.body.preview.previewToken},'alice');
 const aRead=await request(ai.handle,'GET','/api/public/shares/'+aMade.body.share.id);
 assert.equal(aRead.body.aiTester,true,'AI 명예회원 비트(aiTester)');
 assert.equal(JSON.stringify(aRead.body).includes('alice'),false);
 assert.equal(JSON.stringify(aRead.body).match(/@/),null,'이메일이 없다');
 assert.equal(JSON.stringify(aRead.body).includes('subjectId'),false,'subject 식별자 필드를 내리지 않는다');
});

test('photo cover is projected to design or basic in the public tree while the stored tree keeps photo mode',async()=>{
 const photo=editTree(first,{title:first.title,subject:first.subject,coverMomentId:first.moments[0].id,coverDesign:'texture-2',coverMode:'photo'});
 const designed=await setup({version:1,trees:[photo]});
 const input={treeId:photo.id,entryMomentId:photo.moments[0].id,view:'book'};
 const preview=await request(designed.handle,'POST','/api/shares/preview',input,'alice');
 assert.equal(preview.status,200);
 assert.equal(preview.body.preview.tree.coverMode,'design','사진 표지 + 디자인 → 디자인 표지');
 assert.equal(preview.body.preview.tree.coverDesign,'texture-2');
 assert.equal(preview.body.preview.tree.coverMomentId,photo.moments[0].id,'표지 순간 자리는 그대로');
 assert.equal(preview.body.preview.tree.moments.length,photo.moments.length);
 const kept=(await designed.workspaceRepo.load({productId:PRODUCT,subjectId:'alice'})).doc.trees[0];
 assert.equal(kept.coverMode,'photo','저장본의 표지 방법은 바꾸지 않는다');
 assert.equal(kept.moments[0].url,first.moments[0].url);

 const plain=editTree(first,{title:first.title,subject:first.subject,coverMomentId:first.moments[0].id,coverDesign:'',coverMode:'photo'});
 const basic=await setup({version:1,trees:[plain]});
 const basicPreview=await request(basic.handle,'POST','/api/shares/preview',{...input,treeId:plain.id},'alice');
 assert.equal(basicPreview.body.preview.tree.coverMode,'basic','사진 표지 + 디자인 없음 → 기본 색 표지');
});

test('owner changes remain live, another account cannot revoke, and successful revoke is immediate',async()=>{
 const {handle,workspace}=await setup(),input={treeId:first.id,entryMomentId:first.moments[0].id,view:'book'};
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice'),id=made.body.share.id;
 const updated=structuredClone(state);updated.trees[0].title='바뀐 제목';
 await workspace.write(principal('alice'),{state:updated,expectedRevision:1,clientKey:'update'});
 assert.equal((await request(handle,'GET','/api/public/shares/'+id)).body.tree.title,'바뀐 제목');
 const denied=await request(handle,'DELETE','/api/shares/'+id,null,'bob');assert.equal(denied.status,403);assert.equal(denied.body.error.code,'share_forbidden');
 const revoked=await request(handle,'DELETE','/api/shares/'+id,null,'alice');assert.equal(revoked.status,200);
 const after=await request(handle,'GET','/api/public/shares/'+id);assert.equal(after.status,410);assert.equal(after.body.error.code,'share_revoked');
});

test('invalid, missing, deleted and account-isolated states stay distinct',async()=>{
 const {handle,workspace}=await setup();
 assert.equal((await request(handle,'GET','/api/public/shares/bad')).body.error.code,'share_invalid');
 assert.equal((await request(handle,'GET','/api/public/shares/'+'x'.repeat(24))).body.error.code,'share_not_found');
 const input={treeId:first.id,view:'network'},preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');
 await workspace.write(principal('alice'),{state:{version:1,trees:[second]},expectedRevision:1,clientKey:'remove'});
 const removed=await request(handle,'GET','/api/public/shares/'+made.body.share.id);assert.equal(removed.status,410);assert.equal(removed.body.error.code,'share_removed');
 assert.deepEqual((await request(handle,'GET','/api/shares',null,'bob')).body.shares,[]);
});

test('방문 읽기는 허용 목록과 서재 범위를 지키고 ETag 재검증을 지원한다',async()=>{
 const grow=tree=>addMoment(addMoment(tree,{title:'둘째 순간',note:'공개 기록',emotion:'설렘',date:'2026-11-02',url:''},tree.moments[0].id,CLOCK),{title:'셋째 순간',note:'공개 기록',emotion:'위로',date:'2026-11-03',url:''},tree.moments[0].id,CLOCK);
 const current=grow(structuredClone(first));
 const introduced=grow(createTree({subject:'다른 대상',title:'소개한 다른 트리',note:'공개 기록',emotion:'위로',date:'2026-11-01',url:'https://example.com/public'},CLOCK));
 const linkOnly=grow(createTree({subject:'링크 대상',title:'링크 전용 트리',note:'링크로만 공개',emotion:'설렘',date:'2026-11-01',url:'https://example.com/link'},CLOCK));
 const privateTree=grow(createTree({subject:'비공개 대상',title:'비공개 트리',note:'비공개 기록',emotion:'그리움',date:'2026-11-01',url:'https://example.com/private'},CLOCK));
 const discoverRepo=createMemoryTreeDiscoverRepo();
 const visibilityRepo={get:async({treeId})=>({visibility:treeId===privateTree.id?'private':'public'})};
 const communityRepo=createMemoryCommunityRepo({isPrivateTree:(p,s,t)=>t===privateTree.id,isDiscoverOn:(p,s,t)=>discoverRepo.isOn(p,s,t)});
 const prefs={dateStyle:'long',titleDisplay:'mine',bookDisplay:'list',shelfView:'shelf',treeChipOrder:[privateTree.id,introduced.id,'all',current.id,introduced.id,linkOnly.id,'unknown-id'],displayName:'private@example.test',accentColor:'rose',startPlace:'home',shareView:'board',shareDiscover:true,homeMoment:{mode:'tree',treeId:privateTree.id},futureKey:'secret-future',theme:'garden'};
 const {handle,shareRepo}=await setup({version:1,trees:[current,introduced,linkOnly,privateTree],prefs},null,{discoverRepo,visibilityRepo,communityRepo});
 const shares=[];
 for(const [shareId,tree] of [['v'.repeat(24),current],['w'.repeat(24),introduced],['x'.repeat(24),linkOnly],['y'.repeat(24),privateTree]]){
  const share=await shareRepo.create({productId:PRODUCT,shareId,subjectId:'alice',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:tree.moments.length});
  shares.push(share);
  await discoverRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,discover:tree!==linkOnly});
 }
 communityRepo.seedShares(shares);
 const response=await request(handle,'GET','/api/public/visits/'+shares[0].shareId);
 assert.equal(response.status,200);
 assert.equal(response.headers['cache-control'],'private, no-cache');
 assert.match(response.headers.etag,/^"[A-Za-z0-9_-]+"$/);
 assert.deepEqual(Object.keys(response.body).sort(),['shelf','stats','tree','visit']);
 assert.deepEqual(Object.keys(response.body.stats).sort(),['comments','favored','favorites','hearted','hearts','mine','reactions']);
 assert.deepEqual(Object.keys(response.body.visit).sort(),['aiTester','entryMomentId','momentCount','omittedPrivateMedia','ownerLabel','prefs','shareId','updatedAt','view']);
 assert.equal(Object.hasOwn(response.body.visit,'saveCount'),false,'방문 요약 응답에 담긴 횟수가 없다');
 assert.equal(response.body.tree.id,shares[0].shareId);
 assert.equal(response.body.visit.ownerLabel,'');
 assert.deepEqual(response.body.visit.prefs,{theme:'garden',dateStyle:'long',titleDisplay:'mine',bookDisplay:'list',shelfView:'shelf',treeChipOrder:[shares[1].shareId,shares[0].shareId]});
 assert.deepEqual(Object.keys(response.body.visit.prefs).sort(),[...PUBLIC_VISIT_PREFS].sort());
 assert.deepEqual(response.body.shelf.map(item=>item.shareId),[shares[0].shareId,shares[1].shareId]);
 const body=JSON.stringify(response.body);
 for(const value of [current.id,introduced.id,linkOnly.id,privateTree.id,linkOnly.title,privateTree.title,'alice','@'])assert.equal(body.includes(value),false,value);
 const cached=await handle({method:'GET',path:'/api/public/visits/'+shares[0].shareId,headers:{'if-none-match':response.headers.etag}});
 assert.equal(cached.status,304);assert.equal(cached.body,undefined);assert.equal(cached.headers.etag,response.headers.etag);
 const linkResponse=await request(handle,'GET','/api/public/visits/'+shares[2].shareId);
 assert.equal(linkResponse.status,200);assert.deepEqual(linkResponse.body.shelf.map(item=>item.shareId),[shares[2].shareId],'링크 전용 입구는 자기 트리만 서재에 둔다');
 assert.deepEqual(linkResponse.body.visit.prefs.treeChipOrder,[shares[2].shareId]);
 const privateResponse=await request(handle,'GET','/api/public/visits/'+shares[3].shareId);
 assert.equal(privateResponse.status,200);assert.deepEqual(privateResponse.body.shelf.map(item=>item.shareId),[shares[3].shareId],'나만 보기 트리도 활성 링크로는 자기 트리를 읽는다');
 await shareRepo.revoke({productId:PRODUCT,subjectId:'alice',shareId:shares[0].shareId});
 const revoked=await request(handle,'GET','/api/public/visits/'+shares[0].shareId);
 assert.equal(revoked.status,410);assert.equal(revoked.body.error.code,'share_revoked');
});

// #986: 규칙이 바뀐 예전 문서처럼 저장소에 어긋난 트리(시작 순간이 둘)가 남아 있어도
// 읽을 수 있는 트리의 공유·공개 상태 설정은 계속 동작한다.
function deviantTree() {
  const tree = createTree({ subject: '어긋남', title: '어긋난 옛 트리', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, CLOCK);
  const grown = { ...tree, moments: [...tree.moments, { ...tree.moments[0], id: 'moment-second-root', parentId: null }] };
  return grown;
}

test('방문 설정은 저장 문서의 새 필드와 개인 설정을 공개하지 않고 옛 문서는 기본값을 사용한다',async()=>{
 const {handle,workspaceRepo,shareRepo}=await setup();
 const shareId='p'.repeat(24);
 await shareRepo.create({productId:PRODUCT,shareId,subjectId:'alice',treeId:first.id,entryMomentId:first.moments[0].id,view:'book',momentCount:first.moments.length});
 const defaults=Object.fromEntries(PUBLIC_VISIT_PREFS.map(key=>[key,normalizePrefs()[key]]));
 const raw={dateStyle:'bad@example.test',titleDisplay:{subjectId:'alice'},bookDisplay:'bad',shelfView:'bad',treeChipOrder:[second.id,'all','unknown-id'],displayName:'owner@example.test',accentColor:'gold',startPlace:'home',shareView:'board',shareDiscover:true,homeMoment:{mode:'tree',treeId:second.id},futureKey:'secret-future',theme:'dark'};
 for(const [index,prefs] of [undefined,raw].entries()){
  const doc={version:1,trees:[first,second],...(prefs===undefined?{}:{prefs})};
  assert.equal((await workspaceRepo.commit({productId:PRODUCT,subjectId:'alice',doc,expectedRevision:index+1,clientKey:'raw-prefs-'+index,requestHash:String(index).repeat(64)})).status,'saved');
  const response=await request(handle,'GET','/api/public/visits/'+shareId);
  assert.equal(response.status,200);
  assert.deepEqual(response.body.visit.prefs,defaults);
  assert.deepEqual(Object.keys(response.body.visit.prefs).sort(),[...PUBLIC_VISIT_PREFS].sort());
  const body=JSON.stringify(response.body);
  for(const value of ['@','alice','subjectId',first.id,second.id,'secret-future','displayName','accentColor','startPlace','shareView','shareDiscover','homeMoment','futureKey','unknown-id'])assert.equal(body.includes(value),false,value);
  assert.deepEqual((await workspaceRepo.load({productId:PRODUCT,subjectId:'alice'})).doc,doc);
 }
 assert.deepEqual(projectPublicVisitPrefs(raw,new Map()),defaults);
});

async function setupWithQuarantinedTree() {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const deviant = deviantTree();
  await workspaceRepo.commit({
    productId: PRODUCT, subjectId: 'alice',
    doc: { version: 1, trees: [first, deviant] },
    expectedRevision: 0, clientKey: 'seed-quarantined', requestHash: '0'.repeat(64)
  });
  const shareRepo = createMemoryShareRepo(); let n = 0;
  const service = createShareService({ shareRepo, workspaceRepo, productId: PRODUCT, makeId: () => String(++n).padStart(24, 's') });
  const authenticate = async request => principal(request.headers?.account || 'alice');
  return { deviant, handle: createShareHandler({ authenticate, service, productId: PRODUCT }) };
}

test('격리 트리가 섞인 기록에서도 공유 만들기·공개 읽기는 읽을 수 있는 트리로 동작한다', async () => {
  const { handle } = await setupWithQuarantinedTree();
  const input = { treeId: first.id, entryMomentId: first.moments[0].id, view: 'board' };
  const preview = await request(handle, 'POST', '/api/shares/preview', input, 'alice');
  assert.equal(preview.status, 200, '미리보기가 500이 아니라 200이다');
  const made = await request(handle, 'POST', '/api/shares', { ...input, previewToken: preview.body.preview.previewToken }, 'alice');
  assert.equal(made.status, 201);
  const publicRead = await request(handle, 'GET', '/api/public/shares/' + made.body.share.id);
  assert.equal(publicRead.status, 200, '방문자의 공개 읽기도 500이 아니다');
  assert.equal(publicRead.body.tree.id, made.body.share.id, '읽을 수 있는 트리의 공개 손잡이는 공유 id다');
  assert.equal(JSON.stringify(publicRead.body).includes(first.id), false, '주인 내부 트리 id는 응답에 없다');
  assert.equal(JSON.stringify(publicRead.body).includes('어긋난 옛 트리'), false, '격리 트리 내용은 응답에 없다');
});

test('격리 트리가 섞인 기록에서도 본인 트리의 공개 상태 스위치는 동작한다', async () => {
  const { deviant, handle } = await setupWithQuarantinedTree();
  const shown = await request(handle, 'PUT', '/api/trees/' + first.id + '/visibility', { visibility: 'private' }, 'alice');
  assert.equal(shown.status, 200, '공개 상태 바꾸기가 500이 아니라 200이다');
  assert.equal(shown.body.visibility, 'private');
  const gone = await request(handle, 'PUT', '/api/trees/' + deviant.id + '/visibility', { visibility: 'private' }, 'alice');
  assert.equal(gone.status, 404, '격리 트리는 화면에 없으므로 대상이 되지 않는다');
});


test('다른 트리 저장과 제목 수정에도 미디어 원본을 보존하고 공개 응답에서만 거른다',async()=>{
 const original={title:'영상 제목',channel:'채널',source:'example.com',thumbnail:'http://images.example.com/old.jpg',thumbnailUrl:'https://images.example.com/alias.jpg',poster:'/api/media/private.jpg',image:'data:image/png;base64,AAAA',authorName:'옛 채널',vertical:true,width:1080,height:1920,futureMediaField:{memo:'저장하지 않을 정보'}};
 let a=createTree({subject:'기록',note:'첫 순간',emotion:'설렘',date:'2026-11-01',url:'https://example.com/video'},CLOCK);
 a.moments[0].mediaMetadata=structuredClone(original);
 const expectedOriginal=structuredClone(original);delete expectedOriginal.futureMediaField;
 a=addMoment(a,{title:'주소 없는 순간',note:'기록',emotion:'설렘',date:'2026-11-01',url:''},a.moments[0].id,CLOCK);
 const linkless={title:'보관 제목',channel:'채널',source:'INTERNAL_SOURCE_MARKER',thumbnail:'/api/media/private.jpg',poster:'https://example.com/alias.jpg'};
 a.moments[1].mediaMetadata=structuredClone(linkless);
 const b=structuredClone(second);
 const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId:PRODUCT});
 const owner=principal('alice');
 await workspaceRepo.commit({...owner,doc:{version:1,trees:[a,b]},expectedRevision:0,clientKey:'legacy',requestHash:'legacy'});
 const shareRepo=createMemoryShareRepo();const service=createShareService({shareRepo,workspaceRepo,productId:PRODUCT});
 const shareId='v'.repeat(24);await shareRepo.create({...owner,shareId,treeId:a.id,entryMomentId:a.moments[0].id,view:'book'});
 const handle=createShareHandler({authenticate:async()=>owner,service,productId:PRODUCT});
 const writes=[];
 const session=createMemberSession({api:{get:async()=>({ok:true,...await workspace.read(owner),subject:owner.subjectId,writeSubjectBound:true}),put:async body=>{writes.push(structuredClone(body));return {ok:true,...await workspace.write(owner,body)};}},delay:()=>new Promise(()=>{}),draftStorage:null,cacheStorage:null});
 try {
  await session.start();
  assert.deepEqual(session.state().trees[0].moments[0].mediaMetadata,expectedOriginal);
  for(const tree of [b,a]){
   const title=tree.title+' 수정';
   session.apply('editTree',{subject:tree.subject,title,coverMomentId:tree.coverMomentId},{treeId:tree.id});
   await session.act('retry');
   assert.deepEqual(writes.at(-1).state.trees[0].moments[0].mediaMetadata,expectedOriginal);
   const stored=await workspaceRepo.load(owner);
   assert.equal(stored.doc.trees.find(t=>t.id===tree.id).title,title);
   assert.deepEqual(stored.doc.trees[0].moments[0].mediaMetadata,expectedOriginal);
   assert.deepEqual(stored.doc.trees[0].moments[1].mediaMetadata,linkless);
   assert.deepEqual((await workspace.read(owner)).state.trees[0].moments[0].mediaMetadata,expectedOriginal);
   for(const kind of ['shares','visits']){
    const response=await request(handle,'GET','/api/public/'+kind+'/'+shareId);
    assert.equal(response.status,200);
    assert.deepEqual(response.body.tree.moments[0].mediaMetadata,{title:original.title,channel:original.channel,source:'example.com',vertical:true,width:1080,height:1920});
    assert.deepEqual(response.body.tree.moments[1].mediaMetadata,{title:linkless.title,channel:linkless.channel});
    assert.equal(JSON.stringify(response.body).includes(linkless.source),false);
   }
   assert.deepEqual((await workspaceRepo.load(owner)).doc,stored.doc,'공개 읽기는 저장 원본을 바꾸지 않는다');
  }
  assert.equal(writes.length,2);
 } finally {session.dispose();}
});

test('#1544 운영이 숨긴 공유는 없는 공유와 같은 404로 읽히고 숨김을 풀면 200이다',async()=>{
 const communityRepo=createMemoryCommunityRepo();
 const {handle}=await setup(state,null,{communityRepo});
 const input={treeId:first.id,view:'book'};
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');
 const id=made.body.share.id;
 const otherInput={treeId:second.id,view:'book'};
 const otherPreview=await request(handle,'POST','/api/shares/preview',otherInput,'alice');
 const otherMade=await request(handle,'POST','/api/shares',{...otherInput,previewToken:otherPreview.body.preview.previewToken},'alice');
 communityRepo.seedShares([
  {productId:PRODUCT,subjectId:'alice',treeId:first.id,shareId:id,status:'active',momentCount:first.moments.length},
  {productId:PRODUCT,subjectId:'alice',treeId:second.id,shareId:otherMade.body.share.id,status:'active',momentCount:second.moments.length}
 ]);
 const missing=await request(handle,'GET','/api/public/shares/'+'x'.repeat(24));
 assert.equal(missing.status,404);
 const normal=await request(handle,'GET','/api/public/shares/'+id);
 assert.equal(normal.status,200);
 await communityRepo.createReport({productId:PRODUCT,reportId:'report-1544-hide',shareId:id,subjectId:'moderator',reason:'확인',clientKey:'key-1544-hide'});
 const moderated=await communityRepo.moderateReport({productId:PRODUCT,reportId:'report-1544-hide',status:'resolved',visibility:'hidden',actorSubjectId:'moderator'});
 assert.equal(moderated.hidden,true);
 const hidden=await request(handle,'GET','/api/public/shares/'+id);
 assert.equal(hidden.status,404);
 assert.equal((await request(handle,'GET','/api/public/visits/'+id)).status,404);
 assert.deepEqual(hidden.body,missing.body,'응답 본문이 없는 공유와 같다');
 assert.deepEqual(hidden.headers,missing.headers,'응답 머리말이 없는 공유와 같다');
 assert.equal((await request(handle,'GET','/api/public/shares/'+otherMade.body.share.id)).status,200,'숨기지 않은 공유는 영향 없음');
 await communityRepo.moderateReport({productId:PRODUCT,reportId:'report-1544-hide',status:'dismissed',visibility:'visible',actorSubjectId:'moderator'});
 assert.equal((await request(handle,'GET','/api/public/shares/'+id)).status,200,'숨김을 풀면 200');
 assert.equal((await request(handle,'GET','/api/public/visits/'+id)).status,200);
});

test('#1544 숨김은 같은 트리의 다른 공유 주소에도 적용된다(둘러보기·무대와 같은 기준)',async()=>{
 const communityRepo=createMemoryCommunityRepo();
 const {handle}=await setup(state,null,{communityRepo});
 const input={treeId:first.id,view:'book'};
 const preview=await request(handle,'POST','/api/shares/preview',input,'alice');
 const made=await request(handle,'POST','/api/shares',{...input,previewToken:preview.body.preview.previewToken},'alice');
 const id=made.body.share.id,sibling='s'.repeat(24);
 communityRepo.seedShares([
  {productId:PRODUCT,subjectId:'alice',treeId:first.id,shareId:id,status:'active',momentCount:first.moments.length},
  {productId:PRODUCT,subjectId:'alice',treeId:first.id,shareId:sibling,status:'active',momentCount:first.moments.length}
 ]);
 await communityRepo.createReport({productId:PRODUCT,reportId:'report-1544-sibling',shareId:sibling,subjectId:'moderator',reason:'확인',clientKey:'key-1544-sibling'});
 await communityRepo.moderateReport({productId:PRODUCT,reportId:'report-1544-sibling',status:'resolved',visibility:'hidden',actorSubjectId:'moderator'});
 assert.equal(await communityRepo.isHiddenShare({productId:PRODUCT,shareId:id,subjectId:'alice',treeId:first.id}),true);
 assert.equal((await request(handle,'GET','/api/public/shares/'+id)).status,404,'같은 트리의 다른 주소도 막힌다');
 assert.equal(await communityRepo.isHiddenShare({productId:PRODUCT,shareId:id,subjectId:'bob',treeId:first.id}),false,'다른 계정의 같은 트리 아이디에는 번지지 않는다');
});

test('#1549 공유 만들기 쓰기 경로: 미로그인 401, 깨진 본문 400, 다른 형식 415, 없는 트리 410, 잘못된 보기는 기본값',async()=>{
 const {service}=await setup();
 const handle=createShareHandler({
  authenticate:async()=>{throw new ApiError(401,'unauthenticated','로그인이 필요해요.');},
  service,productId:PRODUCT
 });
 const call=(method,body,contentType='application/json')=>handle({
  method,path:'/api/shares',headers:{'content-type':contentType},
  body:contentType==='application/json'?JSON.stringify(body):String(body)
 });
 const anon=await call('POST',{treeId:first.id});
 assert.equal(anon.status,401);assert.equal(anon.body.error.code,'unauthenticated');
 const normal=createShareHandler({authenticate:async request=>principal(request.headers?.account||'alice'),service,productId:PRODUCT});
 const wrongType=await normal({method:'POST',path:'/api/shares',headers:{account:'alice','content-type':'text/plain'},body:'x'});
 assert.equal(wrongType.status,415,'현재는 형식 오류를 415로 돌려준다');assert.equal(wrongType.body.error.code,'unsupported_media_type');
 const brokenJson=await normal({method:'POST',path:'/api/shares',headers:{account:'alice','content-type':'application/json'},body:'{'});
 assert.equal(brokenJson.status,400);assert.equal(brokenJson.body.error.code,'invalid_json');
 const json=(body,path='/api/shares')=>normal({method:'POST',path,headers:{account:'alice','content-type':'application/json'},body:JSON.stringify(body)});
 const missingTree=await json({treeId:'bad'});
 assert.equal(missingTree.status,410,'없는 트리는 공유할 수 없다');assert.equal(missingTree.body.error.code,'share_removed');
 const preview=await json({treeId:first.id,view:'bogus'},'/api/shares/preview');
 assert.equal(preview.status,200);assert.equal(preview.body.preview.view,'book','잘못된 보기는 미리보기에서 기본값이 된다');
 const made=await json({treeId:first.id,view:'bogus',previewToken:preview.body.preview.previewToken});
 assert.equal(made.status,201,'잘못된 보기 값도 기본값으로 만들어진다');assert.equal(made.body.share.view,'book');
});

test('#1549 소개 스위치 쓰기 경로: 미로그인 PUT·DELETE 401, 잘못된 주소 404, 남의 공유 403',async()=>{
 const {service}=await setup();
 const handle=createShareHandler({
  authenticate:async()=>{throw new ApiError(401,'unauthenticated','로그인이 필요해요.');},
  service,productId:PRODUCT
 });
 const path='/api/shares/'+'s'.repeat(24)+'/discovery';
 for(const method of ['PUT','DELETE']){
  const anon=await handle({method,path,headers:{}});
  assert.equal(anon.status,401,method);assert.equal(anon.body.error.code,'unauthenticated');
 }
 const normal=createShareHandler({authenticate:async request=>principal(request.headers?.account||'alice'),service,productId:PRODUCT});
 const malformed=await normal({method:'PUT',path:'/api/shares/bad/discovery',headers:{account:'alice'}});
 assert.equal(malformed.status,404);assert.equal(malformed.body.error.code,'share_not_found');
 const json=(body,path='/api/shares')=>normal({method:'POST',path,headers:{account:'alice','content-type':'application/json'},body:JSON.stringify(body)});
 const preview=await json({treeId:first.id},'/api/shares/preview');
 assert.equal(preview.status,200);assert.ok(preview.body.preview,'미리보기가 만들어진다');
 const made=await json({treeId:first.id,previewToken:preview.body.preview.previewToken});
 assert.equal(made.status,201);assert.ok(made.body.share,'공유가 만들어진다');
 const own='/api/shares/'+made.body.share.id+'/discovery';
 for(const method of ['PUT','DELETE']){
  const other=await normal({method,path:own,headers:{account:'bob'}});
  assert.equal(other.status,403,method);assert.equal(other.body.error.code,'share_forbidden');
 }
});


test('#1443 anonymous public GET and non-public write permissions remain separate',async()=>{
 const seeded=await setup();
 const id='g'.repeat(24);
 await seeded.shareRepo.create({productId:PRODUCT,subjectId:'alice',shareId:id,treeId:first.id,entryMomentId:first.moments[0].id,view:'book',momentCount:first.moments.length});
 let authCalls=0;
 const handler=createShareHandler({productId:PRODUCT,service:seeded.service,authenticate:async()=>{
  authCalls+=1;throw new ApiError(401,'unauthenticated','Login required');
 }});
 for(const path of ['/api/public/shares/'+id,'/api/public/visits/'+id]){
  const result=await handler({method:'GET',path,headers:{}});
  assert.equal(result.status,200,path);
  assert.equal(result.body.tree.id,id);
 }
 assert.equal(authCalls,0,'public reads must not require a logged-in account');
 const denied=await handler({method:'POST',path:'/api/shares',headers:{}});
 assert.equal(denied.status,401);
 assert.equal(authCalls,1);
});

test('visit requests share a quota across addresses',async()=>{
 const at=Date.parse(CLOCK);
 const {service}=await setup(state,null,{rateLimiter:createRateLimiter({now:()=>at}),now:()=>at});
 const handle=createShareHandler({
  productId:PRODUCT,service,
  visitProxyTrusted:()=>true,
  authenticate:async request=>{
   if(!request.headers.account)throw new ApiError(401,'unauthenticated','Sign in');
   return principal(request.headers.account);
  }
 });
 const visit=(index,ip='192.0.2.1',account,credential=Boolean(account))=>handle({
  method:'GET',path:'/api/public/visits/'+String(index).padStart(24,'x'),
  headers:{'x-lovetree-client-ip':ip,...(credential?{authorization:'test'}:{}),account}
 });
 for(let i=0;i<30;i++)assert.equal((await visit(i)).status,404);
 const denied=await visit(30,'192.0.2.1',undefined,true);
 assert.equal(denied.status,429);
 assert.equal(denied.headers['retry-after'],'10');
 assert.equal((await visit(30,'192.0.2.2')).status,404);

 for(let i=0;i<30;i++)assert.equal((await visit(i,'192.0.2.1','bob')).status,404);
 assert.equal((await visit(30,'192.0.2.2','bob')).status,429);
 assert.equal((await visit(30,'192.0.2.1','carol')).status,404);
});

test('공유·방문 열람은 같은 IP와 계정의 짧은 창과 분당 한도를 함께 쓴다', async () => {
  let at = Date.parse(CLOCK);
  const { service, shareRepo } = await setup(state, null, { rateLimiter: createRateLimiter({ now: () => at }) });
  const ids = ['a'.repeat(24), 'b'.repeat(24)];
  for (const shareId of ids) {
    await shareRepo.create({ productId: PRODUCT, subjectId: 'alice', shareId, treeId: first.id,
      entryMomentId: first.moments[0].id, view: 'board', momentCount: first.moments.length });
  }
  const env = { LOVETREE_API_ORIGIN: 'https://api.example', LOVETREE_PROXY_SECRET: 'fixture' };
  const upstream = createShareHandler({
    productId: PRODUCT, service,
    visitProxyTrusted: request => request.headers['x-lovetree-proxy-proof'] === env.LOVETREE_PROXY_SECRET,
    authenticate: async ({ headers }) => {
      if (headers.cookie === '__Host-lovetree-access=reader') return principal('reader');
      if (headers.authorization === 'Bearer other') return principal('other');
      throw new ApiError(401, 'unauthenticated', 'Sign in');
    }
  });
  let reads = 0;
  const fetcher = async (url, init) => {
    reads++;
    const headers = Object.fromEntries(new Headers(init.headers));
    const result = await upstream({ method: init.method, path: new URL(url).pathname, headers });
    return Response.json(result.body, { status: result.status, headers: result.headers });
  };
  const proxy = createProxy({ fetcher }), preview = createTreePreview({ fetcher });
  const get = (path, ip, headers = {}) => {
    const request = new Request('https://front.example' + path, {
      headers: { ...(ip ? { 'cf-connecting-ip': ip } : {}), ...headers }
    });
    return (path.startsWith('/t/') ? preview : proxy)({ request, env });
  };
  const share = '/api/public/shares/', visit = '/api/public/visits/', ip = '192.0.2.1';
  const denied = async (response, seconds) => {
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('retry-after'), String(seconds));
    assert.equal((await response.json()).error.code, 'rate_limited');
  };
  for (let window = 0; window < 4; window++) {
    for (let index = 0; index < 30; index++) {
      const id = ids[index % ids.length];
      const response = await get((index % 3 ? share : visit) + id, ip);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).tree.id, id);
    }
    await denied(await get(share + ids[1], ip, { authorization: 'Bearer expired' }), 10);
    at += 10_000;
  }
  await denied(await get(visit + ids[0], ip), 20);
  assert.equal((await get(share + ids[0], '192.0.2.2')).status, 200);

  // 같은 링크를 동시에 연 독립된 접속자에게 카드 제목이 그대로 보인다.
  const cards = await Promise.all(Array.from({ length: 35 }, (_, index) =>
    get('/t/' + ids[0], '198.51.100.' + (index + 1), { 'user-agent': 'facebookexternalhit/1.1' })));
  for (const card of cards) {
    assert.equal(card.status, 200);
    assert.ok((await card.text()).includes('property="og:title" content="' + first.title + '"'));
  }

  const session = { cookie: '__Host-lovetree-access=reader' };
  const before = reads;
  const human = await get('/t/' + ids[0], ip, { cookie: 'other=unused; ' + session.cookie });
  assert.equal(human.status, 302);
  assert.ok(human.headers.get('location').endsWith('#share/' + ids[0] + '/board'));
  assert.equal(reads - before, 1);
  for (let index = 0; index < 29; index++) {
    assert.equal((await get(share + ids[index % 2], ip, session)).status, 200);
  }
  await denied(await get(share + ids[0], '192.0.2.3', session), 10);
  assert.equal((await get(share + ids[0], ip, { authorization: 'Bearer other' })).status, 200);

  // 접속 IP를 확인할 수 없는 요청은 공통 한도를 쓴다.
  for (let index = 0; index < 30; index++) {
    assert.equal((await get(share + ids[index % 2], null, { 'x-forwarded-for': '203.0.113.' + index })).status, 200);
  }
  await denied(await get(visit + ids[0], null, { 'x-lovetree-client-ip': '203.0.113.40' }), 10);

  at += 20_000;
  assert.equal((await get(share + ids[1], ip)).status, 200);
});

test('#1443 public read states agree for shares and visits: hidden 404, private with active link 200, revoked 410, missing 404',async()=>{
 let isPrivate=false, hidden=false;
 const visibilityRepo={get:async()=>({visibility:isPrivate?'private':'public'})};
 const communityRepo={isHiddenShare:async()=>hidden};
 const {handle,shareRepo}=await setup(state,null,{visibilityRepo,communityRepo});
 const missing='z'.repeat(24);
 const read=(kind,share)=>request(handle,'GET','/api/public/'+kind+'/'+share);
 const states={
  hidden:{status:404,code:'share_not_found',message:'공유 주소를 찾을 수 없어요.'},
  revoked:{status:410,code:'share_revoked',message:'소유자가 이 공유를 취소했어요.'}
 };
 const seen=new Map();
 for(const kind of ['shares','visits']){
  const id=kind==='shares'?'h'.repeat(24):'j'.repeat(24);
  hidden=false;isPrivate=false;
  await shareRepo.create({productId:PRODUCT,subjectId:'alice',shareId:id,treeId:first.id,entryMomentId:first.moments[0].id,view:'book',momentCount:first.moments.length});
  assert.equal((await read(kind,id)).status,200);
  const absent=await read(kind,missing);
  assert.equal(absent.status,404,kind+':missing');
  assert.equal(absent.body.error.code,'share_not_found',kind+':missing');
  if(seen.has('missing'))assert.deepEqual(absent.body.error,seen.get('missing'),kind+':missing');
  else seen.set('missing',absent.body.error);
  isPrivate=true;const linked=await read(kind,id);assert.equal(linked.status,200,kind+':private active link');assert.equal(linked.body.tree.id,id);isPrivate=false;
  for(const state of ['hidden','revoked']){
   hidden=state==='hidden';isPrivate=state==='private';
   if(state==='revoked')await shareRepo.revoke({productId:PRODUCT,subjectId:'alice',shareId:id});
   const actual=await read(kind,id);
   assert.equal(actual.status,states[state].status,kind+':'+state);
   assert.equal(actual.body.error.code,states[state].code,kind+':'+state);
   assert.equal(actual.body.error.message,states[state].message,kind+':'+state);
   if(state==='hidden')assert.deepEqual(actual.body,absent.body,kind+':hidden matches missing');
   if(seen.has(state))assert.deepEqual(actual.body.error,seen.get(state),kind+':'+state+' should match the other read route');
   else seen.set(state,actual.body.error);
  }
 }
});

test('#1443 visit pref projector exposes the public owner theme and five normalized settings with mapped public IDs',()=>{
 const origin={
  dateStyle:'long',titleDisplay:'video',bookDisplay:'list',shelfView:'shelf',
  treeChipOrder:['tree-private','tree-visible','tree-visible','tree-unlisted'],
  theme:'garden',displayName:'private-owner',startPlace:'home',homeMoment:{treeId:'tree-private'},
  futureField:'future-sensitive-value',ownerEmail:'owner@example.invalid'
 };
 const projected=projectPublicVisitPrefs(origin,new Map([['tree-visible','public-share-1']]));
 assert.deepEqual(Object.keys(projected).sort(),['theme','dateStyle','titleDisplay','bookDisplay','shelfView','treeChipOrder'].sort());
 assert.equal(projected.theme,'garden');
 assert.deepEqual(projected.treeChipOrder,['public-share-1']);
 assert.equal(projected.titleDisplay,'video');
 for(const leaked of ['future-sensitive-value','tree-private','tree-visible','tree-unlisted','private-owner','owner@example.invalid']){
  assert.equal(JSON.stringify(projected).includes(leaked),false,leaked);
 }
 const defaults=projectPublicVisitPrefs(undefined,new Map());
 assert.deepEqual(Object.keys(defaults).sort(),Object.keys(projected).sort());
 assert.deepEqual(defaults,projectPublicVisitPrefs({},new Map()));
 assert.equal(origin.theme,'garden','source stays unchanged');
});

test('#1443 hidden discoverable aliases cannot enter the visit shelf through fallback listing',async()=>{
 const grow=tree=>addMoment(addMoment(tree,{title:'extra 1',note:'',emotion:'',date:'2026-11-02',url:''},tree.moments[0].id,CLOCK),
  {title:'extra 2',note:'',emotion:'',date:'2026-11-03',url:''},tree.moments[0].id,CLOCK);
 const main=grow(structuredClone(first)), extra=grow(structuredClone(second));
 const tooSmall=createTree({subject:'single',title:'single moment',note:'',emotion:'',date:'2026-11-02',url:''},CLOCK);
 const shareRepo=createMemoryShareRepo(), workspaceRepo=createMemoryWorkspaceRepo(), discoverRepo=createMemoryTreeDiscoverRepo();
 await workspaceRepo.commit({productId:PRODUCT,subjectId:'alice',doc:{version:1,trees:[main,extra,tooSmall]},expectedRevision:0,clientKey:'visit-shelf-fixture',requestHash:'1'.repeat(64)});
 const rootId='k'.repeat(24), hiddenId='l'.repeat(24), smallId='m'.repeat(24);
 for(const [id,tree] of [[rootId,main],[hiddenId,extra],[smallId,tooSmall]]){
  await shareRepo.create({productId:PRODUCT,subjectId:'alice',shareId:id,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:tree.moments.length});
  await discoverRepo.set({productId:PRODUCT,subjectId:'alice',treeId:tree.id,discover:true});
 }
 const communityRepo={isHiddenShare:async({shareId})=>shareId===hiddenId};
 const service=createShareService({shareRepo,workspaceRepo,discoverRepo,communityRepo,productId:PRODUCT});
 const reply=await service.readVisit(rootId);
 assert.deepEqual(reply.body.shelf.map(item=>item.shareId),[rootId]);
 assert.deepEqual(reply.body.visit.prefs.treeChipOrder,[]);
 const linkedOnly=await service.readVisit(smallId);
 assert.deepEqual(linkedOnly.body.shelf.map(item=>item.shareId),[smallId],'a non-listed entry cannot expand the visitor shelf');
});

async function visitSaveFixture({ rateLimiter = null } = {}) {
 const at = Date.parse(CLOCK), id = 's'.repeat(24);
 let hidden = false, visibility = 'public';
 const sourceTree = addMoment(first, { title:'공개 장면', note:'공개 한마디', emotion:'기쁨', date:'2026-10-01',
   url:'https://youtu.be/dQw4w9WgXcQ', startSeconds:12, endSeconds:27 }, first.moments[0].id, CLOCK);
 const clip = sourceTree.moments.at(-1);
 Object.assign(clip, {keywords:['공연'],relation:'앞 장면',links:[first.moments[0].id],x:18,
   privateNote:'owner-only-marker',mediaMetadata:{title:'공개 영상',thumbnail:'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',poster:'https://front.test/api/media/private.jpg'}});
 const { workspaceRepo, workspace, shareRepo, service } = await setup(state, null, {
   rateLimiter, now:()=>at, visibilityRepo:{get:async()=>({visibility})}, communityRepo:{isHiddenShare:async()=>hidden}
 });
 await workspaceRepo.commit({ productId:PRODUCT,subjectId:'alice',doc:{version:1,trees:[sourceTree]},expectedRevision:1,clientKey:'raw',requestHash:'fixture' });
 const own = createTree({subject:'내 트리',title:'첫 순간',date:'2026-09-01'},CLOCK);
 const next = addMoment(own,{title:'최근 순간',date:'2026-10-01'},own.moments[0].id,CLOCK);
 await workspace.write(principal('bob'),{state:{version:1,trees:[next]},expectedRevision:0,clientKey:'seed'});
 await shareRepo.create({productId:PRODUCT,subjectId:'alice',shareId:id,treeId:sourceTree.id,entryMomentId:clip.id,view:'book',momentCount:2});
 const handle = createShareHandler({productId:PRODUCT,service,workspace,authenticate:async({headers})=>{
   if (!headers.account) throw new ApiError(401,'unauthenticated','로그인이 필요해요.');
   return principal(headers.account);
 }});
 const save = ({momentId=clip.id,key='save-1',account='bob',input={}}={}) => handle({
   method:'POST',path:'/api/visits/'+id+'/moments/'+momentId+'/save',
   headers:{account,'content-type':'application/json','idempotency-key':key},
   body:JSON.stringify({treeId:next.id,expectedRevision:1,expectedSubject:'bob',...input})
 });
 return {id,clip,next,handle,save,workspace,shareRepo,service,
   setHidden:value=>{hidden=value;},setVisibility:value=>{visibility=value;}};
}

test('방문 담기는 공개 순간과 출처만 내 트리에 새 순간으로 저장하고 원본 공개 상태를 다시 확인한다',async()=>{
 const f=await visitSaveFixture();
 const result=await f.save();
 assert.equal(result.status,200);assert.equal(result.body.revision,2);
 const own=await f.workspace.read(principal('bob')), copy=own.state.trees[0].moments.at(-1);
 assert.deepEqual(copy.visitSource,{shareId:f.id,momentId:f.clip.id,label:'한 팬의 러브트리'});
 assert.notEqual(copy.id,f.clip.id);assert.equal(copy.parentId,f.next.moments.at(-1).id);
 assert.deepEqual(copy.links,[]);assert.equal(copy.relation,'');assert.equal(copy.x,undefined);
 for(const field of ['title','date','note','emotion','url','keywords','startSeconds','endSeconds'])
   assert.deepEqual(copy[field],f.clip[field],field);
 assert.equal(copy.mediaMetadata.thumbnail,f.clip.mediaMetadata.thumbnail);
 assert.equal(copy.mediaMetadata.poster,undefined);
 assert.ok(!JSON.stringify(copy).includes('owner-only-marker'));
 assert.deepEqual(validateBrowserState(own.state).trees[0].moments.at(-1).visitSource,copy.visitSource);
 assert.equal(projectSharedTree(own.state,f.next.id,'r'.repeat(24)).tree.moments.at(-1).visitSource,undefined);
 const replay=await f.save();assert.deepEqual(replay.body,result.body);
 assert.equal((await f.save({key:'save-2',input:{expectedRevision:2}})).body.error.code,'moment_already_present');
 const photo=await f.save({momentId:first.moments[0].id,key:'save-3',input:{expectedRevision:2}});
 assert.equal(photo.status,200);
 const photoCopy=(await f.workspace.read(principal('bob'))).state.trees[0].moments.at(-1);
 assert.equal(photoCopy.url,'');assert.equal(photoCopy.mediaMetadata,undefined);
 assert.deepEqual((await f.save()).body,result.body,'다른 저장 뒤에도 최초 영수증');
 assert.equal((await f.save({input:{allowDuplicate:true}})).body.error.code,'client_key_conflict');
 const stale=await f.save({key:'save-4'});assert.equal(stale.body.error.code,'revision_conflict');
 assert.equal(stale.body.error.currentRevision,3);
 const ownBefore=await f.workspace.read(principal('bob'));
 for(const [toggle,status,code] of [[()=>f.setHidden(true),404,'share_not_found'],[()=>{f.setHidden(false);f.setVisibility('private');},200,null],
   [async()=>{f.setVisibility('public');await f.shareRepo.revoke({productId:PRODUCT,subjectId:'alice',shareId:f.id});},410,'share_revoked']]){
   await toggle();
   const stopped=await f.save();assert.equal(stopped.status,status);assert.equal(stopped.body.error?.code??null,code);
   const source=await request(f.handle,'GET','/api/public/visits/'+copy.visitSource.shareId);
   assert.equal(source.status,status);assert.deepEqual(await f.workspace.read(principal('bob')),ownBefore);
 }
});

test('담기 중복은 출처 또는 같은 영상의 같은 구간이며 사용자가 확인한 사본만 하나 더 생긴다',async()=>{
 const f=await visitSaveFixture();
 const current=await f.workspace.read(principal('bob'));
 const existing={title:'내 기록',url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',date:'2026-11-01',startSeconds:12,endSeconds:26};
 let target=addMoment(f.next,existing,f.next.moments[0].id,CLOCK);
 await f.workspace.write(principal('bob'),{state:{...current.state,trees:[target]},expectedRevision:1,clientKey:'own-scene'});
 assert.equal((await f.save({input:{expectedRevision:2}})).status,200,'끝 초가 다르면 담는다');
 target=addMoment(target,{...existing,endSeconds:27},f.next.moments[0].id,CLOCK);
 await f.workspace.write(principal('bob'),{state:{...current.state,trees:[target]},expectedRevision:3,clientKey:'same-scene'});
 const dup=await f.save({key:'dup',input:{expectedRevision:4}});
 assert.equal(dup.status,409);assert.equal(dup.body.error.code,'moment_already_present');
 assert.equal(dup.body.error.momentId,target.moments.at(-1).id);
 const accepted={key:'confirmed',input:{expectedRevision:4,allowDuplicate:true}};
 const [a,b]=await Promise.all([f.save(accepted),f.save(accepted)]);
 assert.equal(a.status,200);assert.equal(b.status,200);assert.deepEqual(a.body,b.body);
 assert.equal((await f.workspace.read(principal('bob'))).revision,5);
 assert.equal((await f.workspace.read(principal('bob'))).state.trees[0].moments.length,target.moments.length+1);
});

test('담기는 로그인·내 트리·단일 순간·계정별 요청 한도를 적용한다',async()=>{
 const f=await visitSaveFixture({rateLimiter:createRateLimiter({now:()=>Date.parse(CLOCK)})});
 assert.equal((await f.save({account:''})).status,401);
 assert.equal((await f.save({account:'carol'})).body.error.code,'account_changed');
 assert.equal((await f.save({account:'carol',input:{expectedSubject:'carol',expectedRevision:0}})).body.error.code,'target_tree_not_found');
 assert.equal((await f.save({input:{treeId:first.id}})).body.error.code,'target_tree_not_found');
 assert.equal((await f.save({input:{momentIds:[f.clip.id]}})).status,400);
 assert.equal((await f.save({key:''})).body.error.code,'invalid_client_key');
 assert.equal((await f.save({momentId:'missing'})).status,404);
 assert.equal((await f.save()).status,200);
 const limited=await f.save();assert.equal(limited.status,429);assert.equal(limited.headers['retry-after'],'10');
 assert.equal((await f.workspace.read(principal('alice'))).revision,2);
});

test('#1759 공개 순간 응답은 허용된 가져오기 출처만 내보낸다', () => {
 assert.ok(PUBLIC_MOMENT_FIELDS.includes('importedFrom'));
 const row={id:'m1',parentId:null,title:'순간',date:'2026-11-30',importedFrom:'backup'};
 assert.equal(projectPublicMoment(row,new Set(['m1'])).importedFrom,'backup');
 assert.equal('importedFrom' in projectPublicMoment({...row,importedFrom:'other'},new Set(['m1'])),false);
});

test('#1428: 작업공간 길 검증과 공개 투영은 나만 보기·길 동의·순간 참조를 지킨다', async () => {
 const source=createPath(first,{title:'공유 길',reflection:'공개할 감상',momentIds:[first.moments[0].id],public:true},CLOCK,()=> 'path-public');
 const withPrivate=createPath(source,{title:'비밀 길',reflection:'공개하지 않는 감상',momentIds:[first.moments[0].id]},CLOCK,()=> 'path-private');
 let visibility='public';
 const visibilityRepo={get:async()=>({visibility})};
 const {workspace,workspaceRepo,shareRepo,handle}=await setup({version:1,trees:[withPrivate,second]},null,{visibilityRepo});
 const stored=await workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 assert.equal(stored.doc.trees[0].paths.length,2, 'JSONB 작업공간 안의 두 길 저장');
 const invalid=structuredClone({version:1,trees:[withPrivate,second]});
 invalid.trees[0].paths[0].momentIds.push(second.moments[0].id);
 await assert.rejects(()=>workspace.write(principal('alice'),{state:invalid,expectedRevision:1,clientKey:'invalid-path'}),error=>error instanceof ApiError&&error.status===400&&error.code==='invalid_document');
 const publicId='p'.repeat(24);
 await shareRepo.create({productId:PRODUCT,subjectId:'alice',shareId:publicId,treeId:withPrivate.id,entryMomentId:first.moments[0].id,view:'book',momentCount:withPrivate.moments.length});
 const visible=await request(handle,'GET','/api/public/shares/'+publicId);
 assert.equal(visible.status,200);
 assert.equal(visible.body.tree.paths.length,1,'비공개 길 제외');
 const path=visible.body.tree.paths[0];
 assert.deepEqual(Object.keys(path).sort(),PUBLIC_PATH_FIELDS.slice().sort(),'공개 길은 허용 필드만');
 assert.equal(path.title,'공유 길');
 assert.equal(path.reflection,'공개할 감상');
 assert.deepEqual(path.momentIds,[first.moments[0].id]);
 assert.equal(visible.body.tree.moments[0].url,'','비공개 업로드 주소는 유지하지 않음');
 assert.equal(JSON.stringify(visible.body).includes('비밀 길'),false);
 assert.equal(JSON.stringify(visible.body).includes('공개하지 않는 감상'),false);
 const tampered=structuredClone(withPrivate);
 tampered.paths[0].momentIds.push(second.moments[0].id);
 assert.deepEqual(projectSharedTreeFromScan({state:{trees:[tampered]}},tampered.id,publicId).tree.paths[0].momentIds,[first.moments[0].id],'공개 응답에 없는 순간 ID 제거');
 visibility='private';
 for(const kind of ['shares','visits']){
   const linked=await request(handle,'GET','/api/public/'+kind+'/'+publicId);
   assert.equal(linked.status,200,'나만 보기 트리도 활성 링크로는 읽는다');
   assert.equal(linked.body.tree.paths.length,1,'공개로 표시한 길만 링크에 남긴다');assert.equal(JSON.stringify(linked.body).includes('비밀 길'),false);
 }
});

// #1924 57번: 메모리 대역의 공유 목록은 운영 저장소(shares-postgres.js)와 같이 기본 목록을 최신 50개에서 자른다.
// 살아 있는 행만 읽는 activeOnly는 운영과 같이 자르지 않는다(#1916 35번).
test('#1924 57번 메모리 공유 목록은 운영 저장소와 같이 기본 50개, activeOnly는 전부',async()=>{
 const repo=createMemoryShareRepo();
 for(let i=0;i<55;i+=1)await repo.create({productId:'p',subjectId:'owner',shareId:'s'+String(i).padStart(23,'0'),treeId:'t'+i,entryMomentId:'m',view:'book'});
 const listed=await repo.list({productId:'p',subjectId:'owner'});
 assert.equal(listed.length,50,'기본 목록은 최신 50개');
 assert.equal(listed[0].shareId,'s'+String(54).padStart(23,'0'),'최신 것부터');
 assert.equal((await repo.list({productId:'p',subjectId:'owner',activeOnly:true})).length,55,'살아 있는 행은 상한 없이 전부');
});

// #1924 42번: 트리 하나만 읽는 공개 사본(순간 ♡·댓글 요청)은 문서 전체를 읽는 공개 사본과 같은 결과다 — 동작을 고정한다.
test('#1924 42번 트리 하나만 읽는 공개 사본은 전체 읽기와 같은 결과·같은 오류다',()=>{
 const clock='2026-11-01T00:00:00.000Z';
 let first=createTree({subject:'윤슬',title:'첫 무대',note:'기록',emotion:'설렘',date:'2026-11-01',url:''},clock);
 first=addMoment(first,{type:'note',note:'이어지는 순간'},first.moments[0].id,clock);
 const second=createTree({subject:'다른기록',title:'둘째',note:'기록',emotion:'위로',date:'2026-11-02',url:''},clock);
 const broken={...createTree({subject:'깨진',title:'읽을 수 없음',note:'',emotion:'설렘',date:'2026-11-03',url:''},clock),moments:'깨짐'};
 // 같은 id의 앞 사본은 읽을 수 없고 뒤 사본은 읽힌다(전체 읽기는 뒤 사본을 쓴다).
 const shadowId=second.id;
 const doc={version:1,trees:[first,{...second,moments:'깨짐'},second,broken],prefs:{}};
 for(const id of [first.id,shadowId]){
  assert.deepEqual(projectSharedTreeOnly(doc,id,'pub'),projectSharedTree(doc,id,'pub'),id+' 같은 공개 사본');
 }
 for(const id of [broken.id,'없는트리']){
  assert.throws(()=>projectSharedTree(doc,id),error=>error.status===410);
  assert.throws(()=>projectSharedTreeOnly(doc,id),error=>error.status===410,id+' 같은 410');
 }
 assert.throws(()=>projectSharedTreeOnly({version:2,trees:[]},first.id),error=>error.status===500,'문서 뼈대가 어긋나면 같은 500');
});

// #2344: 비공개 표식 순간은 공개 투영에서 빠진다(표식 3종). 미디어 주소만 비공개인 순간은 남는다.
test('#2344 공개 투영은 비공개 표식 순간을 빼고 links·경로·표지를 남은 순간으로 맞춘다',()=>{
 const tree=createTree({subject:'윤슬',title:'첫 장면',note:'첫 한마디',emotion:'설렘',date:'2026-11-01',url:'https://example.com/public'},CLOCK);
 const vis=addMoment(tree,{title:'숨긴제목VIS',note:'숨긴한마디VIS',emotion:'설렘',date:'2026-11-02',url:'https://example.com/vis-secret'},tree.moments[0].id,CLOCK);
 const pub=addMoment(vis,{title:'숨긴제목PUB',note:'숨긴한마디PUB',emotion:'위로',date:'2026-11-03',url:'https://example.com/pub-secret'},vis.moments.at(-1).id,CLOCK);
 const priv=addMoment(pub,{title:'숨긴제목PRIV',note:'숨긴한마디PRIV',emotion:'기쁨',date:'2026-11-04',url:'https://example.com/priv-secret'},pub.moments.at(-1).id,CLOCK);
 const media=addMoment(priv,{title:'미디어순간',note:'미디어한마디',emotion:'설렘',date:'2026-11-05',url:'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg'},priv.moments.at(-1).id,CLOCK);
 const source=structuredClone(media);
 const ids={vis:source.moments[1].id,pub:source.moments[2].id,priv:source.moments[3].id,media:source.moments[4].id};
 Object.assign(source.moments[1],{visibility:'private',links:[source.moments[0].id,ids.pub]});
 Object.assign(source.moments[2],{public:false,links:[ids.priv]});
 Object.assign(source.moments[3],{private:true,links:[ids.media]});
 Object.assign(source.moments[0],{links:[ids.vis,ids.media]});
 Object.assign(source.moments[4],{links:[ids.priv,source.moments[0].id]});
 source.coverMomentId=ids.vis;
 source.paths=[{id:'path1',title:'공개길',reflection:'감상',momentIds:[source.moments[0].id,ids.vis,ids.pub,ids.media],createdAt:CLOCK,updatedAt:CLOCK,public:true},
  {id:'path2',title:'숨긴길',reflection:'',momentIds:[ids.priv],createdAt:CLOCK,updatedAt:CLOCK,public:false}];
 const {tree:projected}=projectSharedTree({version:1,trees:[source]},source.id,'pub');
 // 남은 순간은 첫 순간과 미디어 순간 둘뿐 — 개수는 보이는 순간 수와 같다.
 assert.deepEqual(projected.moments.map(m=>m.id),[source.moments[0].id,ids.media],'남은 순간');
 assert.equal(projected.moments.length,2,'보이는 순간 수');
 // 표식 순간들의 id·제목·한마디·주소가 응답 전체에 없다(id는 남은 순간에 없고 다른 값과 겹치지 않는다).
 const body=JSON.stringify(projected);
 const keptIds=new Set(projected.moments.map(m=>m.id));
 for(const [id,title,note,url] of [[ids.vis,'숨긴제목VIS','숨긴한마디VIS','example.com/vis-secret'],[ids.pub,'숨긴제목PUB','숨긴한마디PUB','example.com/pub-secret'],[ids.priv,'숨긴제목PRIV','숨긴한마디PRIV','example.com/priv-secret']]){
  assert.equal(keptIds.has(id),false,'남은 순간에 표식 id 없음');
  for(const value of [title,note,url])assert.equal(body.includes(value),false,'빠진 값 '+value);
 }
 // links와 공개 길의 momentIds는 남은 순간만 가리킨다.
 assert.deepEqual(projected.moments[0].links,[ids.media],'첫 순간 links');
 assert.deepEqual(projected.moments[1].links,[source.moments[0].id],'미디어 순간 links');
 assert.equal(projected.paths.length,1,'공개 길 하나');
 assert.deepEqual(projected.paths[0].momentIds,[source.moments[0].id,ids.media],'공개 길 momentIds');
 // 표지가 빠진 순간이었으면 비운다(화면이 첫 순간을 표지로 대신한다).
 assert.equal(projected.coverMomentId,'','표지 순간이 빠지면 빈 값');
 // 미디어 주소만 비공개인 순간은 남고 주소만 비어 있다(기존 규칙 유지).
 assert.equal(projected.moments[1].title,'미디어순간');
 assert.equal(projected.moments[1].url,'','미디어 주소는 비운다');
 assert.equal(body.includes('/api/media/'),false,'미디어 주소가 없다');
 // 저장본 원본은 바뀌지 않는다.
 assert.equal(source.moments.length,5,'저장본 순간 수는 그대로');
 assert.equal(source.moments[1].title,'숨긴제목VIS','저장본 제목은 그대로');
});

// #2344: shares·visits HTTP 응답에 표식 순간이 없고, 담은 복사가 막힌다.
test('#2344 공개 읽기 응답에 표식 순간이 없고 담기 복사도 막힌다',async()=>{
 const tree=createTree({subject:'윤슬',title:'첫 장면',note:'첫 한마디',emotion:'설렘',date:'2026-11-01',url:'https://example.com/public'},CLOCK);
 const grown=addMoment(tree,{title:'숨긴담기제목',note:'숨긴담기한마디',emotion:'설렘',date:'2026-11-02',url:'https://example.com/hidden'},tree.moments[0].id,CLOCK);
 const secret={...grown.moments.at(-1),visibility:'private'};
 const source={...grown,moments:[grown.moments[0],secret],coverMomentId:secret.id};
 const {handle,shareRepo,workspaceRepo}=await setup({version:1,trees:[source]});
 const shareId='2344probe2344probe2344';
 await shareRepo.create({productId:PRODUCT,subjectId:'alice',shareId,treeId:source.id,entryMomentId:source.moments[0].id,view:'book',momentCount:source.moments.length});
 const secretId=secret.id;
 for(const path of [`/api/public/shares/${shareId}`,`/api/public/visits/${shareId}`]){
  const read=await request(handle,'GET',path);
  assert.equal(read.status,200,path);
  const body=JSON.stringify(read.body);
  for(const value of [secretId,'숨긴담기제목','숨긴담기한마디','example.com/hidden'])assert.equal(body.includes(value),false,path+' 빠진 값 '+value);
  assert.equal(read.body.tree.moments.length,1,path+' 보이는 순간 수');
  if(read.body.visit)assert.equal(read.body.visit.momentCount,1,path+' 방문 순간 수');
 }
 // 담기 복사: 표식 순간은 투영본에 없어 404다.
 const saved=await handle({method:'POST',path:`/api/visits/${shareId}/moments/${secretId}/save`,headers:{account:'alice','content-type':'application/json','idempotency-key':'2344-save-key-0001'},body:JSON.stringify({treeId:source.id,expectedRevision:0,expectedSubject:'alice'})});
 assert.equal(saved.status,404,'표식 순간 담기 상태');
 assert.equal(saved.body.error.code,'moment_not_found','표식 순간 담기 코드');
 // 저장본에는 그대로 있다.
 const stored=await workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 assert.equal(stored.doc.trees[0].moments.length,2,'저장본 순간 수는 그대로');
});

// #2440: 나라 설정을 저장하면 활성 공유 행의 ownerCountryCode도 맞추고, 공개 응답에는 나라가 없다.
test('#2440 나라 저장 시 공유 행 동기화와 공개 응답에 나라 없음',async()=>{
 const {handle,workspace,workspaceRepo,shareRepo,service}=await setup({version:1,trees:[first],prefs:{country:'kr'}});
 const shareId='2440countrytest2440cou';
 const share=await shareRepo.create({productId:PRODUCT,subjectId:'alice',shareId,treeId:first.id,entryMomentId:first.moments[0].id,view:'book',momentCount:first.moments.length});
 assert.equal(share.ownerCountryCode||'','', '행 만들 때 나라를 넣지 않으면 비어 있다');
 // 저장 성공 뒤 동기화(afterSave)가 나라를 공유 행에 넣는다.
 await service.afterSave('alice');
 await service.waitForShowSync();
 const synced=await shareRepo.load({productId:PRODUCT,shareId});
 assert.equal(synced.ownerCountryCode,'kr','저장 뒤 공유 행 나라가 설정과 같다');
 // 나라를 비우면(미설정으로 저장) 공유 행도 비워진다.
 const stored=await workspaceRepo.load({productId:PRODUCT,subjectId:'alice'});
 const cleared={...stored.doc,prefs:{...(stored.doc.prefs||{}),country:''}};
 await workspace.write(principal('alice'),{state:cleared,expectedRevision:stored.revision,clientKey:'2440-clear-country'});
 await service.afterSave('alice');
 await service.waitForShowSync();
 const emptied=await shareRepo.load({productId:PRODUCT,shareId});
 assert.equal(emptied.ownerCountryCode||'','','미설정으로 저장하면 공유 행도 비워진다');
 // 공개 방문 응답에 나라 칸·값이 새지 않는다.
 const read=await request(handle,'GET','/api/public/visits/'+shareId);
 assert.equal(read.status,200);
 const body=JSON.stringify(read.body);
 assert.equal(body.includes('ownerCountryCode'),false,'공개 응답에 나라 칸 이름이 없다');
 assert.equal(body.includes('"country"'),false,'공개 응답에 country 칸이 없다');
 assert.equal(Object.hasOwn(read.body.visit,'country'),false);
 assert.equal(Object.hasOwn(read.body.visit,'ownerCountryCode'),false);
});
