import test from 'node:test';
import assert from 'node:assert/strict';
import {createRateLimiter,rateRequest,REQUEST_RATE_LIMITS,retryAfterHeaders,trustedClientIp} from '../server/rate-limit.js';
import {ApiError} from '../server/errors.js';
import {createCrowd,isOpenRead,keepRoomForOwners} from '../server/crowd.js';

const START=Date.parse('2026-11-22T12:00:00.000Z');

test('창 안에서 한도를 넘으면 429를 던지고, 창이 지나면 다시 기록된다',()=>{
 let at=START;
 const limiter=createRateLimiter({now:()=>at});
 for(let count=0;count<3;count+=1)limiter.rate('sub:alice',3);
 assert.throws(()=>limiter.rate('sub:alice',3),error=>error instanceof ApiError&&error.status===429&&error.code==='rate_limited');
 at=START+59_999;
 assert.throws(()=>limiter.rate('sub:alice',3),error=>error.status===429);
 at=START+60_000;
 limiter.rate('sub:alice',3);
 assert.equal(limiter.hits.get('sub:alice').length,1,'창이 지나면 오래 기록은 버리고 이번 요청만 남는다');
});

test('기록마다 안내 문구를 바꿔 쓸 수 있다(의견 창구의 문구)',()=>{
 let at=START;
 const limiter=createRateLimiter({now:()=>at,windowMs:10*60_000});
 const notice='같은 곳에서 10분에 3번까지 보낼 수 있어요. 잠시 뒤 다시 시도해 주세요.';
 limiter.rate('ip:203.0.113.9',1,notice);
 assert.throws(()=>limiter.rate('ip:203.0.113.9',1,notice),error=>error.message===notice);
});

test('다른 키 요청 때 창이 지나 빈 목록이 된 키는 Map에서 지워진다',()=>{
 let at=START;
 const limiter=createRateLimiter({now:()=>at});
 limiter.rate('sub:alice',3);
 limiter.rate('sub:bob',3);
 assert.equal(limiter.hits.size,2);
 at=START+60_000; // 창이 지났다
 limiter.rate('sub:carol',3); // 아무 요청이든 오면 지난 기록을 치운다
 assert.equal(limiter.hits.has('sub:alice'),false);
 assert.equal(limiter.hits.has('sub:bob'),false);
 assert.equal(limiter.hits.size,1);
});

test('판정: 창이 지난 뒤 Map 크기 0',()=>{
 let at=START;
 const limiter=createRateLimiter({now:()=>at});
 limiter.rate('sub:alice',3);
 limiter.rate('sub:alice',3);
 limiter.rate('sub:alice',3);
 assert.equal(limiter.hits.size,1);
 at=START+60_000; // 창이 지났고 새 요청은 아직 없다
 limiter.prune();
 assert.equal(limiter.hits.size,0,'빈 목록은 키 삭제 — 창이 지나면 Map이 비는다');
});

test('저장 요청은 짧은 묶음과 분당 한도를 함께 세고 Retry-After를 준다',async()=>{
 let at=START;
 const limiter=createRateLimiter({now:()=>at});
 for(let index=0;index<15;index+=1)await rateRequest(limiter,{productId:'p',scope:'workspace-put',subjectId:'member',...REQUEST_RATE_LIMITS.workspace});
 await assert.rejects(()=>rateRequest(limiter,{productId:'p',scope:'workspace-put',subjectId:'member',...REQUEST_RATE_LIMITS.workspace}),error=>
   error instanceof ApiError&&error.status===429&&error.details.retryAfterSeconds>0&&error.details.retryAfterSeconds<=10);
 at=START+10_000;
 await rateRequest(limiter,{productId:'p',scope:'workspace-put',subjectId:'member',...REQUEST_RATE_LIMITS.workspace});
});

test('900ms 간격 자동 저장 1분은 한도에 걸리지 않는다',async()=>{
 let at=START;
 const limiter=createRateLimiter({now:()=>at});
 for(let index=0;index<67;index+=1){
  await rateRequest(limiter,{productId:'p',scope:'workspace-put',subjectId:'member',...REQUEST_RATE_LIMITS.workspace});
  at+=901;
 }
});

test('IP는 프록시 증명이 있을 때만 쓰고 429 머리말을 만든다',()=>{
 const request={headers:{'x-lovetree-client-ip':'203.0.113.9'}};
 assert.equal(trustedClientIp(request,false),null);
 assert.equal(trustedClientIp(request,true),'203.0.113.9');
 const error=new ApiError(429,'rate_limited','잠시 뒤 다시 시도해 주세요.',{retryAfterSeconds:7});
 assert.deepEqual(retryAfterHeaders({'cache-control':'no-store'},error),{'cache-control':'no-store','retry-after':'7'});
});

// ---- #3135: 넘칠 때는 내 기록과 쓰기가 먼저다 ----
const ask=(method,path,query='')=>({method,path,query:new URLSearchParams(query)});
test('#3135 공개 읽기만 뒤로 미룰 수 있고 저장 · 쓰기 · 내 것 읽기 · 나만 보기 전환은 넣지 않는다',()=>{
 for(const [method,path,query] of [
  ['GET','/api/community/shares'],['GET','/api/community/ranks'],['GET','/api/community/people'],['GET','/api/community/shares/abc/moments'],
  ['GET','/api/public/moments'],['GET','/api/public/shares/abc'],['POST','/api/public/moment-search'],['POST','/api/share-flow'],
  ['GET','/api/v5/tree-extras','shareId=abc'],['GET','/api/v5/play-counts'],['GET','/api/v5/share-state']
 ])assert.equal(isOpenRead(ask(method,path,query)),true,method+' '+path);
 for(const [method,path,query] of [
  ['GET','/api/workspace'],['PUT','/api/workspace'],['PATCH','/api/workspace'],['GET','/api/account'],['POST','/api/account/delete'],['GET','/healthz'],
  ['PUT','/api/trees/t/visibility'],['DELETE','/api/shares/abc'],['PUT','/api/community/shares/abc/block'],['POST','/api/community/shares/abc/moments/m/comments'],
  ['GET','/api/community/me/public-trees'],['GET','/api/community/my-news'],['GET','/api/community/my-news/unread-count'],['GET','/api/community/admin/reports'],
  ['GET','/api/v5/tree-extras','treeId=t'],['GET','/api/v5/plays'],['PUT','/api/v5/share-state']
 ])assert.equal(isOpenRead(ask(method,path,query)),false,method+' '+path);
});

test('#3135 안에 든 공개 읽기가 넘치면 새 것은 시작하지 않고 바로 알리고, 저장은 그대로 받는다',async()=>{
 const admit=createCrowd({limit:2}),started=[];let open;const gate=new Promise(resolve=>{open=resolve;});
 const slow=async request=>{started.push(request.path);await gate;return {status:200};};
 const inside=[admit(ask('GET','/api/public/moments'),slow),admit(ask('GET','/api/community/ranks'),slow)];
 const refused=await admit(ask('GET','/api/community/shares'),slow);
 assert.deepEqual([refused.status,refused.body.error.code,refused.headers['retry-after']],[503,'server_busy','3']);
 assert.equal((await admit(ask('PATCH','/api/workspace'),async()=>({status:200}))).status,200);
 assert.deepEqual(started,['/api/public/moments','/api/community/ranks'],'거절한 것은 일을 시작하지 않는다');
 open();await Promise.all(inside);
 await assert.rejects(admit(ask('GET','/api/public/moments'),async()=>{throw new Error('끊김');}));
 for(let i=0;i<3;i++)assert.equal((await admit(ask('GET','/api/public/moments'),async()=>({status:200}))).status,200,'끝나거나 실패한 자리는 돌아온다');
});

test('#3135 여럿이 밀렸을 때만 돌려보내고, 느린 것 하나로는 막지 않으며, 밀린 것이 풀리면 다시 받는다',async()=>{
 let at=0;const admit=createCrowd({limit:100,lateMs:3000,lateCount:3,now:()=>at}),open=[],read=ask('GET','/api/public/moments');
 const slow=()=>admit(read,()=>new Promise(resolve=>open.push(()=>resolve({status:200})))),quick=async()=>(await admit(read,async()=>({status:200}))).status;
 const first=slow();at=10_000;
 const rest=[slow(),slow(),slow()];
 assert.equal(await quick(),200,'오래된 것 하나만 있으면 받는다');
 at=13_001;
 assert.equal(await quick(),503,'셋이 3초를 넘겼다');
 open[1]();open[2]();await Promise.all(rest.slice(0,2));
 assert.equal(await quick(),200);
 open[0]();open[3]();await Promise.all([first,rest[2]]);
});

test('#3135 공개 읽기가 몰려도 DB 연결을 남겨 두고, 받은 연결은 꼭 돌려준다',async()=>{
 const waiting=[];let free=3,fail=false;
 const client=()=>{let out=true;const one={release(){if(!out)return;out=false;if(waiting.length)waiting.shift()(client());else free++;}};return one;};
 const pool={connect(callback){
  const got=fail?Promise.reject(new Error('연결 못 함')):free>0?(free--,Promise.resolve(client())):new Promise(resolve=>waiting.push(resolve));
  if(!callback)return got;
  got.then(found=>callback(null,found,found.release),callback);
 }};
 keepRoomForOwners(pool,{openReads:2});
 const admit=createCrowd(),held=[],read=()=>admit(ask('GET','/api/public/moments'),async()=>{held.push(await pool.connect());return {status:200};});
 const reads=[read(),read(),read(),read()];
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(held.length,2,'공개 읽기는 둘까지만 쓴다');
 const mine=await pool.connect();mine.release();
 held[0].release();held[0].release();held[1].release();
 await Promise.all(reads);
 assert.equal(held.length,4);held[2].release();held[3].release();
 fail=true;
 for(let i=0;i<3;i++)await assert.rejects(admit(ask('GET','/api/public/moments'),()=>pool.connect()),/연결 못 함/);
 fail=false;
 const viaCallback=()=>admit(ask('GET','/api/public/moments'),()=>new Promise((resolve,reject)=>pool.connect((error,found,release)=>error?reject(error):resolve(release))));
 const releases=await Promise.all([viaCallback(),viaCallback()]);
 releases.forEach(release=>release());
 assert.equal(free,3,'모두 돌려받았다');
});
