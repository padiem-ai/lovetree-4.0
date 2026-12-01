import test from 'node:test';
import assert from 'node:assert/strict';
import { stageKeyForMoment, stageKeyMatchScore } from '../src/stage-key.js';
import { sameMomentResult } from '../server/same-moment-service.js';
import { createSameMomentRepo } from '../server/db/same-moment-postgres.js';
import { createCommunityHandler } from '../server/community-service.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { ApiError } from '../server/errors.js';

const video = 'https://youtu.be/AbC123xyZ_0';
const otherVideo = 'https://youtu.be/XyZ123abc_1';
const shareId = 's'.repeat(24);
const focus = {
  focus_subject_id: 'focus-owner', focus_url: video,
  focus_start_seconds: 10, focus_end_seconds: 20
};
const candidate = (subject_id, start_seconds, end_seconds, extra = {}) => ({
  ...focus, subject_id, tree_id: 'tree-' + subject_id,
  moment_id: 'm-' + subject_id, share_id: shareId,
  moment_url: video, start_seconds, end_seconds, title: '공개 장면',
  ai_tester: false, ...extra
});
const from = rows => ({ candidates: async () => rows });

test('#1865 같은 영상 두 구간의 정확한 IoU 경계와 종류를 재사용한다', () => {
  const key = (url, startSeconds, endSeconds) => stageKeyForMoment({url,startSeconds,endSeconds});
  const reference = key(video,10,20);
  assert.equal(stageKeyMatchScore(key(video,10,15), reference), 0.5);
  assert.equal(stageKeyMatchScore(key(video,15,25), reference), 5/15);
  assert.equal(stageKeyMatchScore(key(video,20,30), reference), 0);
  assert.equal(stageKeyMatchScore(key(otherVideo,10,20),reference),0);
  assert.equal(stageKeyMatchScore(key(video,null,null),reference),0);
  assert.equal(stageKeyMatchScore(key(video,10,null),reference),0);
  assert.equal(stageKeyMatchScore(key(video,11,null),key(video,11,null)),1);
  assert.equal(stageKeyMatchScore(key(video,11,null),key(video,12,null)),0);
});

test('#1865 같은 주인의 여러 공개 트리는 한 사람, AI 명예회원은 별도 인원으로 센다', async () => {
  const rows = [
    candidate('focus-owner',10,20),
    candidate('focus-owner',10,20,{tree_id:'other-tree',moment_id:'another-moment'}),
    candidate('human-a',10,15,{title:'대표 1'}),
    candidate('human-a',10,20,{tree_id:'second-tree',moment_id:'second-moment'}),
    candidate('human-b',10,20,{title:'대표 2'}),
    candidate('viewer',10,20,{title:'조회자 자신의 장면'}),
    candidate('ai-honor',10,20,{ai_tester:true}),
    candidate('ai-honor',10,20,{tree_id:'second-ai-tree',moment_id:'second-ai-moment',ai_tester:true}),
    candidate('far',15,25),
    candidate('touching',20,30),
    candidate('other-angle',10,20,{moment_url:otherVideo})
  ];
  const input={productId:'test',viewerSubjectId:'viewer',shareId,momentId:'m0'};
  const result=await sameMomentResult(from(rows),input);
  assert.deepEqual(result,{
    peopleCount:2,aiMemberCount:1,matchingMomentCount:5,
    overlap:{rule:'range_iou',threshold:0.5},
    representatives:[
      {title:'대표 1',startSeconds:10,endSeconds:15},
      {title:'대표 2',startSeconds:10,endSeconds:20}
    ]
  });
  assert.equal(JSON.stringify(result).includes('human-a'),false);
  assert.equal(JSON.stringify(result).includes('ai-honor'),false);
  assert.equal(JSON.stringify(result).includes('share_id'),false);
});

test('#1865 대표 구간은 최대 5개이고, 초과한 공개 사람 수는 그대로 센다', async()=>{
  const rows=[candidate('focus-owner',10,20),...Array.from({length:12},(_,i)=>
    candidate('human-'+i,10,20,{title:'길게'.repeat(100)}))];
  const result=await sameMomentResult(from(rows),{productId:'test',shareId,momentId:'m0'});
  assert.equal(result.peopleCount,12);
  assert.equal(result.matchingMomentCount,12);
  assert.equal(result.representatives.length,5);
  assert.equal(result.representatives[0].title.length,100);
});

test('#1865 공개 원본이 없거나 조회 저장소가 없으면 실패 닫힘', async()=>{
  const args={productId:'test',shareId,momentId:'m0'};
  await assert.rejects(()=>sameMomentResult(from([]),args),e=>e instanceof ApiError&&e.status===404);
  await assert.rejects(()=>sameMomentResult(null,args),e=>e instanceof ApiError&&e.status===503);
});

test('#1865 저장소는 조회자 범위를 전달하고 조회 결과를 변형하지 않는다',async()=>{
  const calls=[];
  const source=candidate('another-owner',10,20);
  const db={query:async(_sql,params)=>{calls.push(params);return {rows:[source]};}};
  const repo=createSameMomentRepo(db);
  const result=await repo.candidates({productId:'test',viewerSubjectId:'viewer',shareId,momentId:'m0'});
  assert.deepEqual(result,[source]);
  assert.deepEqual(calls,[['test','viewer',shareId,'m0']]);
});

test('#1865 기존 비로그인 인증·요청 제한·404 경로를 유지한다',async()=>{
  const calls=[];
  const service={sameMoment:async args=>{calls.push(args);return {peopleCount:0,aiMemberCount:0,matchingMomentCount:0,overlap:{rule:'range_iou',threshold:0.5},representatives:[]};}};
  const limiter=createRateLimiter({now:()=>1000});
  const handler=createCommunityHandler({
    authenticate:async()=>{throw new ApiError(401,'unauthenticated','로그인 없음');},
    service,productId:'test',rateLimiter:limiter,clientIpTrusted:true
  });
  const request=()=>handler({path:'/api/community/shares/'+shareId+'/moments/m0/same-moment',
    method:'GET',query:new URLSearchParams(),headers:{'x-lovetree-client-ip':'203.0.113.8'}});
  const first=await request();
  assert.equal(first.status,200);
  assert.equal(first.headers['cache-control'],'no-store, max-age=0');
  assert.deepEqual(calls[0],{viewerSubjectId:null,shareId,momentId:'m0'});
  for(let i=1;i<30;i++)assert.equal((await request()).status,200);
  const rejected=await request();
  assert.equal(rejected.status,429);
  assert.ok(Number(rejected.headers['retry-after'])>0);
  assert.equal(calls.length,30);
});
