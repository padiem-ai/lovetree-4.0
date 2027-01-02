import test from 'node:test';
import assert from 'node:assert/strict';
import {createV5CoverService,createV5CoverHandler} from '../server/v5-cover-service.js';
import {createMemoryV5CoversRepo} from '../server/testing/memory-v5-covers-repo.js';
import {createTree} from '../src/domain.js';
import {handlerForPath} from '../server/route-handler.mjs';
import {ACCOUNT_USER_TABLES} from '../server/db/account-postgres.js';
import {createRateLimiter} from '../server/rate-limit.js';
import {ownCover} from '../public/v51/cover-export.mjs';
const productId='cover-test',origin='https://example.test',id='abcde123456',other='abcde123457';
const tree=createTree({subject:'시험',note:'시험',emotion:'설렘',date:'2026-01-01',url:'https://www.youtube.com/watch?v='+id},'2026-01-01T00:00:00.000Z');
function setup(missing=false){
 let out=false,hidden=false,removed=false,publicly=true;
 const repo=createMemoryV5CoversRepo({missing}),workspaceRepo={load:async({subjectId})=>subjectId==='a'&&!removed?{doc:{version:1,prefs:{},trees:[tree]}}:null},extrasRepo={get:async()=>({moments:{[tree.moments[0].id]:{out}}})},communityRepo={listHiddenMoments:async()=>hidden?[{subjectId:'a',treeId:tree.id,momentId:tree.moments[0].id}]:[]};
 const service=createV5CoverService({repo,workspaceRepo,extrasRepo,communityRepo,productId});
 const h=createV5CoverHandler({authenticate:async r=>r.headers.who?{productId,subjectId:r.headers.who}:null,service,productId,allowedOrigins:[origin]});
 const call=(method,body,who='a',from=origin,bound=who,exp=false)=>h({method,path:'/api/v5/cover',query:new URLSearchParams(exp?'export=1':''),headers:{who,origin:from,'content-type':'application/json','x-lovetree-subject':bound},body:JSON.stringify(body)});
 const candidate={videoId:id,id:tree.moments[0].id,item:{shareId:'share'}};
 const visible=()=>service.visible('a',[candidate],async()=>{if(!publicly||hidden||removed)throw Error('not public');return {share:{subjectId:'a',treeId:tree.id},moment:tree.moments[0]}});
 return {service,call,visible,hide:v=>hidden=v,remove:v=>removed=v,out:v=>out=v,publicly:v=>publicly=v};
}
test('#3376 배경은 주인 영상만, 본인 세션만, 높이와 길이 확인 및 초기화',async()=>{
 const x=setup();assert.equal(handlerForPath('/api/v5/cover'),'v5Cover');
 assert.ok(ACCOUNT_USER_TABLES.some(t=>t.table==='lovetree_v5_covers'));
 assert.equal((await x.call('GET',undefined,'')).status,401);
 for(const bad of [{id,y:101},{id,y:-1},{id,y:1.5},{id:other,y:34},{id,y:34,subjectId:'b'},{id:id+'x',y:34},{id:null,y:34}])assert.equal((await x.call('PUT',bad)).status,400);
 assert.equal((await x.call('PUT',{id:'x'.repeat(600),y:34})).status,413);
 assert.equal((await x.call('PUT',{id,y:34},'a','https://bad.test')).status,403);
 assert.equal((await x.call('PUT',{id,y:34},'b')).status,400);
 assert.equal((await x.call('PUT',{id,y:34},'a',origin,'b')).status,409);
 assert.deepEqual((await x.call('GET')).body,{subject:'a',cover:null,available:true});
 assert.equal((await x.call('PUT',{id,y:81})).status,200);
 assert.deepEqual((await x.call('GET')).body.cover,{id,y:81});
 assert.equal((await x.call('GET',null,'b')).body.cover,null);
 assert.deepEqual(await x.visible(),{id,y:81});
 x.publicly(false);assert.equal(await x.visible(),null);assert.deepEqual((await x.call('GET')).body.cover,{id,y:81});
 x.publicly(true);x.hide(true);assert.equal(await x.visible(),null);assert.equal((await x.call('GET')).body.cover,null);assert.equal((await x.call('PUT',{id,y:34})).status,400);
 x.hide(false);x.out(true);assert.equal(await x.visible(),null);assert.equal((await x.call('GET')).body.cover,null);
 x.out(false);x.remove(true);assert.equal(await x.visible(),null);assert.equal((await x.call('GET')).body.cover,null);assert.deepEqual((await x.call('GET',null,'a',origin,'a',true)).body.cover,{id,y:81});assert.equal((await x.call('GET',null,'b',origin,'a',true)).body.cover,null);
 assert.equal((await x.call('PUT',{id:null})).status,200);
 assert.equal((await x.call('GET')).body.cover,null);
});
test('#3376 아직 표가 없으면 기본 배경, 기록 내보내기는 내 배경만',async()=>{
 const x=setup(true);assert.deepEqual((await x.call('GET')).body,{subject:'a',cover:null,available:false});assert.equal((await x.call('PUT',{id,y:34})).status,503);
 const was=globalThis.fetch;try{globalThis.fetch=async(path,opts)=>{assert.equal(path,'/api/v5/cover?export=1');assert.equal(opts.credentials,'same-origin');return {ok:true,status:200,json:async()=>({subject:'a',cover:{id,y:30}})}};assert.deepEqual(await ownCover('a'),{id,y:30});
 globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({subject:'b',cover:{id,y:30}})});await assert.rejects(()=>ownCover('a'));
 globalThis.fetch=async()=>({ok:false,status:404});assert.equal(await ownCover('a'),null);globalThis.fetch=async()=>({ok:false,status:500});await assert.rejects(()=>ownCover('a'))}finally{globalThis.fetch=was}
});

test('#3376 배경 쓰기 속도 제한',async()=>{
 const x=setup(),limiter=createRateLimiter();
 const h=createV5CoverHandler({authenticate:async()=>({productId,subjectId:'a'}),service:x.service,productId,allowedOrigins:[origin],rateLimiter:limiter});
 const request={method:'PUT',path:'/api/v5/cover',headers:{origin,'content-type':'application/json','x-lovetree-subject':'a'},body:JSON.stringify({id,y:34})};
 for(let i=0;i<20;i++)assert.equal((await h(request)).status,200);
 assert.equal((await h(request)).status,429);
});
