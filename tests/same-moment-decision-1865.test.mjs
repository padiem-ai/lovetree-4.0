import test from 'node:test';
import assert from 'node:assert/strict';
import {sameMomentResult,sameMomentTrees} from '../server/same-moment-service.js';
import {createCommunityHandler} from '../server/community-service.js';
import {createRateLimiter} from '../server/rate-limit.js';
import {ApiError} from '../server/errors.js';

const video='https://youtu.be/AbC123xyZ_0';
const ref='s'.repeat(24);
const row=(subject,start=10,end=20,extra={})=>({
 focus_subject_id:'owner',focus_url:video,focus_start_seconds:10,focus_end_seconds:20,
 subject_id:subject,tree_id:'tree-'+subject,moment_id:'m-'+subject,share_id:ref,
 tree_title:'공개 트리',moment_url:video,start_seconds:start,end_seconds:end,
 title:'공개 순간',ai_tester:false,...extra
});
const repo=rows=>({candidates:async()=>rows});
const input={productId:'test',viewerSubjectId:'viewer',shareId:ref,momentId:'m0'};

test('#1865 decision: whole video or bookmark is never a matching moment',async()=>{
 const whole=[row('owner',null,null,{focus_start_seconds:null,focus_end_seconds:null}),row('other',null,null,{focus_start_seconds:null,focus_end_seconds:null})];
 assert.deepEqual(await sameMomentResult(repo(whole),input),{
  peopleCount:0,aiMemberCount:0,matchingMomentCount:0,
  overlap:{rule:'range_iou',threshold:0.5},representatives:[]
 });
 assert.deepEqual(await sameMomentTrees(repo(whole),input),{items:[],hasMore:false});
 const bookmark=[row('owner',10,null,{focus_end_seconds:null}),row('other',10,null,{focus_end_seconds:null})];
 assert.equal((await sameMomentResult(repo(bookmark),input)).peopleCount,0);
 const ranges=[row('owner'),row('whole',null,null),row('bookmark',10,null),row('half',10,15)];
 assert.equal((await sameMomentResult(repo(ranges),input)).peopleCount,1);
 assert.equal((await sameMomentResult(repo(ranges),input)).matchingMomentCount,1);
});

test('#1865 decision: 0, 1, 2, many, duplicate owners and AI-only are separate',async()=>{
 for(const n of [0,1,2,9]){
  const rows=[row('owner'),...Array.from({length:n},(_,i)=>row('human'+i))];
  const response=await sameMomentResult(repo(rows),input);
  assert.equal(response.peopleCount,n);
  assert.equal(response.matchingMomentCount,n);
  assert.equal(response.representatives.length,Math.min(5,n));
 }
 const rows=[row('owner'),row('viewer'),row('human'),row('human',10,15,{tree_id:'other-tree',share_id:'t'.repeat(24)}),
  row('ai',10,20,{ai_tester:true}),row('ai',10,15,{tree_id:'other-ai-tree',ai_tester:true})];
 const result=await sameMomentResult(repo(rows),input);
 assert.equal(result.peopleCount,1);
 assert.equal(result.aiMemberCount,1);
 assert.equal(result.matchingMomentCount,4);
 const trees=await sameMomentTrees(repo(rows),input);
 assert.equal(trees.items.length,4,'both public trees of the same fan and AI are navigable');
 assert.ok(trees.items.every(card=>Object.keys(card).sort().join(',')==='shareId,title'));
 for(const response of [result,trees]){
  const body=JSON.stringify(response);
  for(const hidden of ['subject_id','tree_id','human','owner','viewer','ai_tester'])assert.equal(body.includes(hidden),false);
 }
});

test('#1865 trees endpoint: unavailable and unlisted tree data stay private, bounded list',async()=>{
 const rows=[row('owner'),...Array.from({length:86},(_,i)=>row('fan'+i,10,20,{tree_title:'트리 '+i,share_id:('s'+i).padEnd(24,'x')}))];
 const out=await sameMomentTrees(repo(rows),input);
 assert.equal(out.items.length,80);
 assert.equal(out.hasMore,true);
 await assert.rejects(()=>sameMomentTrees(repo([]),input),err=>err instanceof ApiError&&err.status===404);
});

test('#1865 public GET and private tree list use the existing authentication and request quota',async()=>{
 const seen=[];
 const service={
  sameMoment:async input=>{seen.push(['count',input]);return {peopleCount:1,aiMemberCount:0};},
  sameMomentTrees:async input=>{seen.push(['trees',input]);return {items:[{shareId:ref,title:'공개 트리'}],hasMore:false};}
 };
 const limiter=createRateLimiter({now:()=>1000});
 const handler=createCommunityHandler({service,productId:'test',
  authenticate:async()=>{throw new ApiError(401,'unauthenticated','guest');},
  rateLimiter:limiter,clientIpTrusted:true});
 const path='/api/community/shares/'+ref+'/moments/m0/same-moment';
 const request=endpoint=>handler({path:endpoint,method:'GET',query:new URLSearchParams(),headers:{'x-lovetree-client-ip':'203.0.113.8'}});
 assert.equal((await request(path)).status,200);
 const trees=await request(path+'/trees');
 assert.equal(trees.status,200);
 assert.equal(trees.body.items[0].title,'공개 트리');
 assert.equal(trees.headers['cache-control'],'no-store, max-age=0');
 assert.deepEqual(seen.map(v=>v[0]),['count','trees']);
 for(let i=2;i<30;i++)assert.equal((await request(path)).status,200);
 assert.equal((await request(path+'/trees')).status,429,'both endpoints share the original read quota');
 assert.equal(seen.length,30);
});
