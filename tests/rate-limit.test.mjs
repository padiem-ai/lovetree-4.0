import test from 'node:test';
import assert from 'node:assert/strict';
import {createRateLimiter,rateRequest,REQUEST_RATE_LIMITS,retryAfterHeaders,trustedClientIp} from '../server/rate-limit.js';
import {ApiError} from '../server/errors.js';
import {createCrowd,isOpenRead,keepRoomForOwners} from '../server/crowd.js';
import {createTurns} from '../server/together.js';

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

test('#3135 IP 횟수 제한 열쇠는 비밀 값을 섞은 요약값이고 같은 IP 는 늘 같은 열쇠다',async()=>{
 const secret='s'.repeat(32),keys=[];
 let at=Date.parse('2026-12-24T23:59:58.000Z');
 const limiter=createRateLimiter({store:{rate:async input=>{keys.push(input);}},secret,now:()=>at,windowMs:10_000});
 const windows=[{limit:10,windowMs:10_000}];
 const hit=(ip,scope='public')=>rateRequest(limiter,{productId:'p',scope,clientIp:ip,ipWindows:windows});
 await hit('203.0.113.1');
 const first=keys.at(-1).key;
 assert.equal(first.includes('203.0.113.1'),false,'열쇠에 IP 원문이 없다');
 assert.match(first,/^p\|public\|ip\|[0-9a-f]{64}$/);
 await hit('203.0.113.1');
 assert.equal(keys.at(-1).key,first,'같은 IP 는 같은 열쇠');
 await hit('203.0.113.2');
 assert.notEqual(keys.at(-1).key,first,'다른 IP 는 다른 열쇠');
 await hit('203.0.113.1','other');
 assert.notEqual(keys.at(-1).key,first,'요청 종류마다 따로 센다');
 await rateRequest(limiter,{productId:'p',scope:'public',subjectId:'member',clientIp:'203.0.113.1',accountWindows:windows});
 assert.equal(keys.at(-1).key,'p|public|account|member','로그인한 회원은 전과 같다');
 at=Date.parse('2026-12-25T00:00:02.000Z');
 await hit('203.0.113.1');
 assert.equal(keys.at(-1).key,first,'날이 바뀌어도 같은 IP 는 같은 열쇠');
});

test('#3135 한 번에 여럿을 물으면 물은 수만큼 센다',async()=>{
 const at=0,limiter=createRateLimiter({now:()=>at});
 const read=cost=>rateRequest(limiter,{productId:'p',scope:'s',clientIp:'203.0.113.1',ipWindows:[{limit:60,windowMs:10_000}],...(cost?{cost}:{})});
 await read(24);await read(24);await read(11);await read();
 await assert.rejects(read,error=>error.status===429);
 const many=createRateLimiter({now:()=>at}),kept=[];
 await rateRequest(createRateLimiter({store:{rate:async input=>{kept.push(input.cost);}}}),{productId:'p',scope:'s',subjectId:'me',accountWindows:[{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}],cost:24});
 assert.deepEqual(kept,[24,24],'창마다 같은 수를 센다');
 await assert.rejects(()=>rateRequest(many,{productId:'p',scope:'s',subjectId:'me',accountWindows:[{limit:10,windowMs:10_000}],cost:11}),error=>error.status===429);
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

test('#3135 무거운 계산은 온 차례대로 하고, 일한 시간이 차면 다른 일을 끼워 준다',async()=>{
 let at=0;const turn=createTurns({sliceMs:40,now:()=>at}),seen=[];
 const work=(name,ms)=>turn(async()=>{at+=ms;seen.push(name);if(name==='c')throw new Error('실패');return name;});
 const all=Promise.allSettled([work('a',30),work('b',30),work('c',10),work('d',30)]);
 await new Promise(resolve=>setImmediate(resolve));seen.push('저장');
 const done=await all;
 assert.deepEqual(seen,['a','b','저장','c','d'],'40ms 를 넘기면 멈추고 다른 일을 받는다');
 assert.deepEqual(done.map(row=>row.value??row.reason.message),['a','b','실패','d'],'하나가 실패해도 다음 차례는 온다');
 assert.equal(await work('e',1),'e');
});

test('#3135 공개 읽기는 정한 수만 돌고 온 차례대로 기다리며, 줄이 밀리면 새 것은 시작하지 않고 바로 알리고 저장은 그대로 받는다',async()=>{
 let at=0;const admit=createCrowd({atOnce:2,waitMs:3000,longest:3,now:()=>at}),started=[],ends=new Map();
 const read=name=>admit(ask('GET','/api/public/moments'),()=>{started.push(name);return new Promise(resolve=>ends.set(name,()=>resolve({status:200,name})));});
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const a=read('a'),b=read('b'),c=read('c');
 await settle();assert.deepEqual(started,['a','b'],'둘만 돈다');
 at=2_900;const d=read('d');
 at=3_100;
 const refused=await read('e');
 assert.deepEqual([refused.status,refused.body.error.code,refused.headers['retry-after']],[503,'server_busy','3'],'맨 앞이 3초를 넘겨 기다렸다');
 assert.equal((await admit(ask('PATCH','/api/workspace'),async()=>({status:200}))).status,200,'저장은 줄을 서지 않는다');
 ends.get('b')();await b;await settle();
 assert.deepEqual(started,['a','b','c'],'온 차례대로 들어간다');
 const f=read('f'),g=read('g');
 assert.equal((await read('h')).status,503,'줄이 가득 찼다');
 for(const name of ['a','c','d','f','g']){ends.get(name)();await settle();}
 assert.deepEqual((await Promise.all([a,c,d,f,g])).map(answer=>answer.name),['a','c','d','f','g'],'줄에 선 것은 모두 답을 받는다');
 assert.deepEqual(started,['a','b','c','d','f','g'],'돌려보낸 것은 일을 시작하지 않았다');
 for(let i=0;i<3;i++)await assert.rejects(admit(ask('GET','/api/public/moments'),async()=>{throw new Error('끊김');}));
 for(let i=0;i<3;i++)assert.equal((await admit(ask('GET','/api/public/moments'),async()=>({status:200}))).status,200,'끝나거나 실패한 자리는 돌아온다');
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
