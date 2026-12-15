import { listenOnSafePort } from './helpers/safe-port.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createPrivateMediaStore,createMediaHandler,startMediaTrashCleanup,MAX_MEDIA_BYTES,IMAGE_LIMIT_BYTES} from '../server/private-media.js';
import {projectPublicMoment} from '../server/public-projection.js';
import {createNodeHandler} from '../server/http.js';
import {createProxy} from '../functions/_lib/proxy.js';
import {createWorkspaceApi} from '../public/v41/api.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOasAAAAASUVORK5CYII=','base64');
const A={productId:'lovetree-4-0',subjectId:'upload-test-A'},B={...A,subjectId:'upload-test-B'};
async function setup(t,options={}){const directory=await mkdtemp(join(tmpdir(),'lt-media-'));t.after(()=>rm(directory,{recursive:true,force:true}));return {directory,store:createPrivateMediaStore({directory,...options})};}
test('original file name is stored for display and unsafe values are cleaned',async t=>{
 const {store}=await setup(t),named=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png,label:encodeURIComponent('내 무대 사진.png')});
 assert.equal(named.label,'내 무대 사진.png');
 const plain=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png});
 const rows=(await store.list(A)).items;
 assert.equal(rows.find(item=>item.id===plain.id).label,null);
 assert.equal(rows.find(item=>item.id===named.id).label,'내 무대 사진.png');
 const cross=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png,label:encodeURIComponent('..\\server\\secret.txt')});
 assert.equal(cross.label,'secret.txt');
 const tooLong=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png,label:'x'.repeat(200)});
 assert.equal(tooLong.label?.length,100);
 const ctrl=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png,label:encodeURIComponent('무\u0000대\u001f사\u007f진.png')});
 assert.equal(ctrl.label,'무대사진.png');
 await assert.rejects(store.put(A,{id:'../outside',mime:'image/png',bytes:png,label:'x' }),{status:400});
});
test('private media round trip, account/product isolation, restart and deletion',async t=>{
 const {directory,store}=await setup(t),id=randomUUID(),asset=await store.put(A,{id,mime:'image/png',bytes:png});
 assert.deepEqual((await store.get(A,asset.name)).bytes,png);
 await assert.rejects(store.get(B,asset.name),{status:404});
 await assert.rejects(store.get({...A,productId:'other'},asset.name),{status:404});
 assert.equal((await createPrivateMediaStore({directory}).list(A)).items[0].id,id);
 assert.equal((await store.list(B)).items.length,0);
 const {trashId}=await store.remove(A,asset.name);
 await assert.rejects(store.get(A,asset.name),{status:404});
 const reopened=createPrivateMediaStore({directory});
 const listed=await reopened.list(A);
 assert.equal(listed.usedBytes,png.length);
 assert.equal(listed.items.length,0);
 assert.equal(listed.usedItems,1);
 assert.equal((await reopened.listTrash(A)).items[0].trashId,trashId);
 assert.deepEqual((await reopened.listTrash(B)).items,[]);
 await assert.rejects(reopened.restore(B,trashId),{status:404});
 await assert.rejects(reopened.purge(B,trashId),{status:404});
 await reopened.restore(A,trashId);
 assert.deepEqual((await reopened.get(A,asset.name)).bytes,png);
});

test('media quarantine reserves quota, expires without account activity, and can be purged early',async t=>{
 let now=Date.parse('2026-12-15T00:00:00Z');
 const {store,directory}=await setup(t,{now:()=>now,quotaBytes:png.length,maxItems:1});
 const put=()=>store.put(A,{id:randomUUID(),mime:'image/png',bytes:png});
 const first=await put();
 const {trashId,expiresAt}=await store.remove(A,first.name);
 assert.equal(expiresAt,'2027-01-14T00:00:00.000Z');
 await assert.rejects(put(),{code:'media_quota'});
 await assert.rejects(store.put(A,{id:first.id,mime:'image/png',bytes:png}),{status:409});
 now=Date.parse(expiresAt)-1;
 assert.equal((await store.purgeExpired()).removed,0);
 assert.equal((await store.listTrash(A)).items.length,1);
 now++;
 assert.equal((await store.listTrash(A)).items.length,0);
 await assert.rejects(store.restore(A,trashId),{status:404});
 assert.equal((await store.purgeExpired()).removed,1);
 assert.equal((await readdir(join(directory,(await readdir(directory))[0]))).length,0);
 const next=await put();
 await store.purge(A,(await store.remove(A,next.name)).trashId);
 assert.equal((await store.list(A)).usedBytes,0);
});

test('an upload reclaims expired quota before the next scheduled cleanup',async t=>{
 let now=Date.parse('2026-12-15T00:00:00Z');
 const {store}=await setup(t,{now:()=>now,quotaBytes:png.length,maxItems:1});
 const put=()=>store.put(A,{id:randomUUID(),mime:'image/png',bytes:png});
 const old=await put();
 const {expiresAt}=await store.remove(A,old.name);
 now=Date.parse(expiresAt);
 const next=await put();
 assert.equal((await store.list(A)).usedItems,1);
 assert.equal((await store.list(A)).usedBytes,png.length);
 assert.deepEqual((await store.get(A,next.name)).bytes,png);
 assert.equal((await store.purgeExpired()).removed,0);
});

test('cleanup runs on startup, reports failures, and retries without overlapping a scan',async t=>{
 let count=0,active=0,peak=0;
 let release,first,second;
 const held=new Promise(r=>release=r),started=new Promise(r=>first=r),retried=new Promise(r=>second=r);
 let failures=0;
 const stop=startMediaTrashCleanup({async purgeExpired(){
  count++;active++;peak=Math.max(peak,active);
  if(count===1){first();await held;active--;throw Error('scan failed');}
  active--;second();return {removed:1,failed:0};
 }},{intervalMs:10,onFailure:()=>failures++});
 t.after(()=>{release();return stop();});
 await started;
 await new Promise(resolve=>setTimeout(resolve,30));
 assert.equal(count,1);
 release();
 let timeout;
 try{await Promise.race([retried,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('cleanup did not retry')),1000);})]);}
 finally{clearTimeout(timeout);}
 await stop();
 assert.equal(failures,1);
 assert.equal(peak,1);
});

test('media trash serializes competing deletion and restore; a past trash receipt cannot purge a new one',async t=>{
 const {store}=await setup(t);
 const asset=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png});
 const [first,duplicate]=await Promise.all([store.remove(A,asset.name),store.remove(A,asset.name)]);
 assert.equal(first.trashId,duplicate.trashId);
 const [,second]=await Promise.all([store.restore(A,first.trashId),store.remove(A,asset.name)]);
 assert.notEqual(first.trashId,second.trashId);
 await assert.rejects(store.purge(A,first.trashId),{status:404});
 const [purged,restore]=await Promise.allSettled([store.purge(A,second.trashId),store.restore(A,second.trashId)]);
 assert.equal(purged.status,'fulfilled');
 assert.equal(restore.reason.status,404);
 await assert.rejects(store.get(A,asset.name),{status:404});
});
test('same request replay is idempotent; a different file conflicts, bounded quota serializes parallel uploads',async t=>{
 const {store}=await setup(t,{quotaBytes:png.length,maxItems:1}),id=randomUUID();
 await Promise.all([store.put(A,{id,mime:'image/png',bytes:png}),store.put(A,{id,mime:'image/png',bytes:png})]);
 assert.equal((await store.list(A)).items.length,1);
 const competing=await Promise.allSettled([store.put(B,{id:randomUUID(),mime:'image/png',bytes:png}),store.put(B,{id:randomUUID(),mime:'image/png',bytes:png})]);
 assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);assert.equal(competing.find(x=>x.status==='rejected').reason.code,'media_quota');
 await assert.rejects(store.put(A,{id,mime:'image/png',bytes:Buffer.concat([png,Buffer.from('x')])}),{status:409});
 await assert.rejects(store.put(A,{id:randomUUID(),mime:'image/png',bytes:png}),{status:413,code:'media_quota'});
});
test('type signatures, size limits and traversal are rejected without files',async t=>{
 const {store}=await setup(t);
 for(const [mime,bytes,code] of [['image/svg+xml',Buffer.from('<svg/>'),'media_type'],['image/png',Buffer.from('<html/>'),'media_signature'],['image/png',Buffer.alloc(IMAGE_LIMIT_BYTES+1),'media_size'],['video/mp4',Buffer.alloc(MAX_MEDIA_BYTES+1),'media_size']]){
 await assert.rejects(store.put(A,{id:randomUUID(),mime,bytes}),{code});}
 await assert.rejects(store.put(A,{id:'../outside',mime:'image/png',bytes:png}),{status:400});
 await assert.rejects(store.get(A,'../outside.png'),{status:404});assert.equal((await store.list(A)).usedBytes,0);
});
test('video bytes and MIME survive storage; corrupt/truncated files fail closed',async t=>{
 const {store,directory}=await setup(t),bytes=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(20)]);
 const asset=await store.put(A,{id:randomUUID(),mime:'video/mp4',bytes});
 assert.deepEqual(await store.get(A,asset.name),{mime:'video/mp4',bytes});
 const dir=join(directory,(await readdir(directory))[0]),path=join(dir,(await readdir(dir))[0]);const saved=await readFile(path);saved[saved.length-1]^=1;await writeFile(path,saved);
 await assert.rejects(store.get(A,asset.name),/checksum/);
});
test('a damaged asset is skipped: listing returns the rest and records the skipped count',async t=>{
 const {directory,store}=await setup(t),good=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png});
 const dir=join(directory,(await readdir(directory))[0]);
 // 올리기 경로로는 만들 수 없는, 머리 정보가 틀린 손상 파일 한 개를 심는다.
 await writeFile(join(dir,randomUUID()+'.asset'),Buffer.from('broken-header\nnot-an-asset'));
 const listed=await store.list(A);
 assert.equal(listed.items.length,1);assert.equal(listed.items[0].id,good.id);
 assert.equal(listed.damagedCount,1,'건너뛴 손상 파일 개수를 기록한다');
 // 올리기도 그대로 된다 — 손상 파일이 올리기 전체를 막지 않는다.
 const second=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png});
 assert.equal(second.id.length,36);
 assert.equal((await store.list(A)).items.length,2);
});
test('HTTP boundary authenticates, binds subject and origin; unknown route/method closed; unavailable is honest',async t=>{
 const {store}=await setup(t),authenticate=async r=>r.headers?.user==='A'?A:r.headers?.user==='B'?B:null;
 const handle=createMediaHandler({authenticate,productId:A.productId,store,publicOrigin:'https://front.test',uploadsEnabled:true});
 const request={method:'POST',path:'/api/media',headers:{user:'A',origin:'https://front.test','content-type':'image/png','x-lovetree-subject':A.subjectId,'x-lovetree-upload-id':randomUUID()},rawBody:png};
 assert.equal((await handle({...request,headers:{}})).status,401);
 assert.equal((await handle({...request,headers:{...request.headers,origin:'https://evil.test'}})).status,403);
 assert.equal((await handle({...request,headers:{...request.headers,'x-lovetree-subject':B.subjectId}})).status,401);
 const result=await handle(request);assert.equal(result.status,200);
 const path=new URL(result.body.url).pathname;
 assert.equal((await handle({method:'GET',path,headers:{user:'B'}})).status,404);
 assert.equal((await handle({method:'PUT',path,headers:{user:'A'}})).status,405);
 assert.equal((await handle({method:'GET',path:'/api/media/../anything',headers:{user:'A'}})).status,404);
 const unavailable=createMediaHandler({authenticate,productId:A.productId,store:null,publicOrigin:'https://front.test'});
 assert.equal((await unavailable({method:'GET',path:'/api/media',headers:{user:'A'}})).status,503);
 const get=await handle({method:'GET',path,headers:{user:'A'}});assert.equal(get.headers['cache-control'],'private, no-store');assert.deepEqual(get.binary,png);
});
test('real Node binary adapter + Pages proxy preserve upload/get/delete and cookie identity',async t=>{
 const {store}=await setup(t),handle=createMediaHandler({authenticate:async r=>r.headers.cookie==='test=A'?A:r.headers.cookie==='test=B'?B:null,productId:A.productId,store,publicOrigin:'https://front.test',uploadsEnabled:true});
 const server=createServer(createNodeHandler(handle));await listenOnSafePort(server, '127.0.0.1');t.after(()=>new Promise(r=>server.close(r)));
 const env={LOVETREE_API_ORIGIN:'http://127.0.0.1:'+server.address().port},proxy=createProxy();
 const request=(path,init={})=>proxy({request:new Request('https://front.test'+path,{...init,headers:{cookie:'test=A',origin:'https://front.test',...init.headers}}),env});
 const id=randomUUID(),uploaded=await request('/api/media',{method:'POST',headers:{'content-type':'image/png','x-lovetree-subject':A.subjectId,'x-lovetree-upload-id':id},body:png});
 assert.equal(uploaded.status,200);const asset=await uploaded.json();
 const downloaded=await request('/api/media/'+asset.name);assert.equal(downloaded.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),png);
 const other=await request('/api/media/'+asset.name,{headers:{cookie:'test=B'}});assert.equal(other.status,404);
 const tooBig=await request('/api/media',{method:'POST',headers:{'content-type':'video/mp4','x-lovetree-subject':A.subjectId,'x-lovetree-upload-id':randomUUID()},body:Buffer.alloc(MAX_MEDIA_BYTES+1)});assert.equal(tooBig.status,413);
 assert.equal((await request('/api/media/nope.png')).status,404);
 assert.equal((await request('/api/media',{method:'PUT'})).status,405);
 assert.equal((await request('/api/media/'+asset.name,{method:'DELETE',headers:{'x-lovetree-subject':A.subjectId}})).status,200);
 assert.equal((await request('/api/media/'+asset.name)).status,404);
 const trash='/api/media/trash';
 const listed=await request(trash);
 assert.equal(listed.status,200);
 const row=(await listed.json()).items[0];
 assert.equal(row.name,asset.name);
 const otherTrash=await request(trash,{headers:{cookie:'test=B'}});
 assert.deepEqual((await otherTrash.json()).items,[]);
 const action=(method,subject,headers={})=>request(trash+'/'+row.trashId,{method,headers:{'x-lovetree-subject':subject,...headers}});
 assert.equal((await action('PATCH',B.subjectId,{cookie:'test=B'})).status,404);
 assert.equal((await action('DELETE',B.subjectId,{cookie:'test=B'})).status,404);
 assert.equal((await action('PATCH',B.subjectId)).status,401);
 assert.equal((await action('PATCH',A.subjectId,{origin:'https://untrusted.test'})).status,403);
 assert.equal((await request(trash+'/'+row.trashId)).status,405);
 const refs=['one','two'].map(id=>({id,url:asset.url}));
 for(const moment of refs){
  assert.equal(projectPublicMoment(moment).url,'');
  assert.equal((await request(new URL(moment.url).pathname)).status,404);
 }
 const restore=await request(trash+'/'+row.trashId,{method:'PATCH',headers:{'x-lovetree-subject':A.subjectId}});
 assert.equal(restore.status,200);
 for(const moment of refs){
  assert.deepEqual(Buffer.from(await (await request(new URL(moment.url).pathname)).arrayBuffer()),png);
  assert.equal(projectPublicMoment(moment).url,'');
 }
 const reloaded=await request('/api/media/'+asset.name+'?lt-restored=1');
 assert.equal(reloaded.status,200);
 assert.deepEqual(Buffer.from(await reloaded.arrayBuffer()),png);
});
test('browser API keeps binary bytes and upload id, including cancellation',async()=>{
 const id=randomUUID();let sent;
 const api=createWorkspaceApi({fetchImpl:async(url,init)=>{sent={url,init};return new Response(png,{headers:{'content-type':'image/png'}});}});
 const read=await api.fetchMedia(id+'.png');assert.deepEqual(Buffer.from(await read.blob.arrayBuffer()),png);
 const uploader=createWorkspaceApi({fetchImpl:async(url,init)=>{sent={url,init};return Response.json({url:'https://front.test/api/media/'+id+'.png'});}});
 await uploader.uploadMedia(new Blob([png],{type:'image/png'}),A.subjectId,id);
 assert.equal(sent.init.headers['x-lovetree-upload-id'],id);assert.equal(sent.init.headers['x-lovetree-subject'],A.subjectId);
 const controller=new AbortController();controller.abort();
 const cancelled=createWorkspaceApi({fetchImpl:async(_,init)=>{init.signal.throwIfAborted();}});
 assert.equal((await cancelled.uploadMedia(new Blob([png]),A.subjectId,id,controller.signal)).code,'cancelled');
});

test('explicit frontend alias uploads share canonical storage; unlisted or malformed origins stay closed',async t=>{
 const {store}=await setup(t),primary='https://lovetree-4-0.pages.dev',alias='https://lovetree.padiem.net';
 const authenticate=async()=>A,handle=createMediaHandler({authenticate,productId:A.productId,store,publicOrigin:primary,additionalPublicOrigins:[alias],uploadsEnabled:true});
 const post=origin=>({method:'POST',path:'/api/media',headers:{origin,'content-type':'image/png','x-lovetree-subject':A.subjectId,'x-lovetree-upload-id':randomUUID()},rawBody:png});
 for(const origin of [primary,alias]){
  const result=await handle(post(origin));assert.equal(result.status,200);assert.equal(new URL(result.body.url).origin,origin);
  assert.deepEqual((await handle({method:'GET',path:new URL(result.body.url).pathname,headers:{}})).binary,png);
 }
 for(const origin of ['https://evil.test','https://lovetree.padiem.net.evil.test',undefined]){
  const result=await handle(post(origin));assert.equal(result.status,403);assert.equal(result.body.error.message,'이 화면에서 다시 요청해 주세요.');
 }
 const invalid=createMediaHandler({authenticate,productId:A.productId,store,publicOrigin:primary,additionalPublicOrigins:[alias+'/path']});
 assert.equal((await invalid(post(primary))).status,503);
 assert.equal((await store.list(A)).items.length,2);
});
test('#2022 업로드 설정이 꺼져 있으면(기본) 새 파일을 받지 않고 목록은 그대로 둔다',async t=>{
 const {store}=await setup(t),handle=createMediaHandler({authenticate:async()=>A,productId:A.productId,store,publicOrigin:'https://front.test'});
 const post={method:'POST',path:'/api/media',headers:{origin:'https://front.test','content-type':'image/png','x-lovetree-subject':A.subjectId,'x-lovetree-upload-id':randomUUID()},rawBody:png};
 const blocked=await handle(post);
 assert.equal(blocked.status,403,'기본값은 막힘이다');
 assert.equal(blocked.body.error.code,'upload_disabled');
 assert.ok(blocked.body.error.message.length>0,'사람이 읽을 안내가 함께 온다');
 assert.equal((await store.list(A)).items.length,0,'막힌 업로드는 아무것도 남기지 않는다');
 assert.equal((await handle({method:'GET',path:'/api/media',headers:{}})).status,200,'목록 보기는 그대로다');
 // 설정을 켜면 같은 요청이 지금처럼 저장된다(나중에 다시 열 길을 남긴다).
 const enabled=createMediaHandler({authenticate:async()=>A,productId:A.productId,store,publicOrigin:'https://front.test',uploadsEnabled:true});
 assert.equal((await enabled(post)).status,200);
 assert.equal((await store.list(A)).items.length,1);
});
test('#1549 미디어 올리기 쓰기 경로: 출처·주인 머리말 거부와 파일 형식 오류',async t=>{
 const {store}=await setup(t);
 const handle=createMediaHandler({authenticate:async r=>r.headers?.user==='A'?A:null,productId:A.productId,store,publicOrigin:'https://front.test',uploadsEnabled:true});
 const base={method:'POST',path:'/api/media',headers:{user:'A',origin:'https://front.test','content-type':'image/png','x-lovetree-subject':A.subjectId,'x-lovetree-upload-id':randomUUID()},rawBody:png};
 const noOrigin=await handle({...base,headers:{...base.headers,origin:undefined}});
 assert.equal(noOrigin.status,403);assert.equal(noOrigin.body.error.code,'media_origin');
 const wrongSubject=await handle({...base,headers:{...base.headers,'x-lovetree-subject':B.subjectId}});
 assert.equal(wrongSubject.status,401);assert.equal(wrongSubject.body.error.code,'account_changed');
 const badId=await handle({...base,headers:{...base.headers,'x-lovetree-upload-id':'../outside'}});
 assert.equal(badId.status,400);assert.equal(badId.body.error.code,'media_request_id');
 const badType=await handle({...base,headers:{...base.headers,'content-type':'image/svg+xml'},rawBody:Buffer.from('<svg/>')});
 assert.equal(badType.status,415,'현재는 지원하지 않는 형식을 415로 돌려준다');assert.equal(badType.body.error.code,'media_type');
 const badBytes=await handle({...base,headers:{...base.headers,'x-lovetree-upload-id':randomUUID()},rawBody:Buffer.from('<html/>')});
 assert.equal(badBytes.status,415);assert.equal(badBytes.body.error.code,'media_signature');
});

test('#2528 보관 개수·용량 한도는 일반 회원에게만 걸리고 파일 하나의 크기는 모두에게 걸린다',async t=>{
 const {store}=await setup(t,{maxItems:2,quotaBytes:png.length*2});
 for(let i=0;i<2;i+=1)await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png});
 await assert.rejects(store.put(A,{id:randomUUID(),mime:'image/png',bytes:png}),{status:413,code:'media_quota'});
 const open=await store.put(A,{id:randomUUID(),mime:'image/png',bytes:png,unlimited:true});
 assert.ok(open.id,'무제한 회원은 개수·용량 한도를 지나간다');
 const listed=await store.list(A,{unlimited:true});
 assert.deepEqual([listed.quotaBytes,listed.maxItems,listed.unlimited,listed.items.length],[null,null,true,3],'화면이 따를 값은 서버가 비워 알린다');
 const normal=await store.list(A);
 assert.deepEqual([normal.maxItems,normal.quotaBytes,'unlimited' in normal],[2,png.length*2,false]);
 await assert.rejects(store.put(A,{id:randomUUID(),mime:'image/png',bytes:Buffer.concat([png,Buffer.alloc(IMAGE_LIMIT_BYTES)]),unlimited:true}),{status:413,code:'media_size'});
});
test('#2528 보관 파일 창구는 판정 도구가 무제한이라고 답한 회원에게만 한도를 비워 알린다',async()=>{
 const seen=[];
 const store={list:async(principal,options={})=>{seen.push([principal.subjectId,options.unlimited===true]);return {items:[],usedBytes:0,quotaBytes:options.unlimited?null:100,maxItems:options.unlimited?null:2};}};
 const unlimited={isUnlimited:async subjectId=>subjectId===A.subjectId};
 const make=who=>createMediaHandler({authenticate:async()=>who,productId:A.productId,store,publicOrigin:'https://front.test',unlimited});
 const open=await make(A)({path:'/api/media',method:'GET',headers:{}});
 const plain=await make(B)({path:'/api/media',method:'GET',headers:{}});
 assert.deepEqual([open.body.quotaBytes,open.body.maxItems],[null,null]);
 assert.deepEqual([plain.body.quotaBytes,plain.body.maxItems],[100,2]);
 assert.deepEqual(seen,[[A.subjectId,true],[B.subjectId,false]]);
 const broken=createMediaHandler({authenticate:async()=>A,productId:A.productId,store,publicOrigin:'https://front.test',unlimited:{isUnlimited:async()=>{throw new Error('저장소 오류');}}});
 assert.equal((await broken({path:'/api/media',method:'GET',headers:{}})).body.maxItems,2,'판정을 못 읽으면 일반 회원 한도로 닫는다');
});
