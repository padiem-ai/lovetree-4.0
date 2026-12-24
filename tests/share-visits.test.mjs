import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createShareVisitsService, VISIT_WINDOW_MS } from '../server/share-visits-service.js';
import { createMemoryShareVisitsRepo } from '../server/testing/memory-share-visits-repo.js';
import { createShareHandler, createShareService } from '../server/share-service.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createTree } from '../src/domain.js';
import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { createAfterResponseQueue, createNodeHandler } from '../server/http.js';
import { listenOnSafePort } from './helpers/safe-port.mjs';
import { createShareVisitsRepo } from '../server/db/share-visits-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { ApiError } from '../server/errors.js';

const productId = 'visit-test', shareId = 'v'.repeat(24), subjectId = 'owner';
const start = Date.parse('2026-11-27T23:55:00Z');
const visitor = {trusted:true, authKnown:true, clientIp:'192.0.2.1'};
const scope = {productId,shareId};
export async function fixture(repo = createMemoryShareVisitsRepo()) {
  let at = start, hidden = false, privateTree = false;
  const shareRepo = createMemoryShareRepo(), workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({repo:workspaceRepo,productId});
  const tree = createTree({subject:'공개 기록',title:'방문 시험',note:'시험',emotion:'설렘',date:'2026-11-27',url:''},new Date(start).toISOString());
  await workspace.write({productId,subjectId},{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
  await shareRepo.create({...scope,subjectId,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book'});
  const visibilityRepo = {get:async()=>({visibility:privateTree?'private':'public'})};
  const communityRepo = {isHiddenShare:async()=>hidden,isBlocked:async()=>false};
  const visits = createShareVisitsService({repo,shareRepo,visibilityRepo,communityRepo,productId,secret:randomBytes(32).toString('hex'),now:()=>at});
  const service = createShareService({shareRepo,workspaceRepo,visibilityRepo,communityRepo,productId,visitCounts:visits});
  const handle = createShareHandler({service,productId,visitProxyTrusted:()=>true,authenticate:async request=>{
    if (!request.headers.cookie) throw new ApiError(401,'unauthenticated','로그인 필요');
    return {productId,subjectId};
  }});
  const get = headers=>handle({method:'GET',path:'/api/public/visits/'+shareId,headers:{'x-lovetree-client-ip':visitor.clientIp,...headers}});
  return {repo,visits,get,handle,shareRepo,advance:ms=>{at+=ms},hide:value=>{hidden=value},privatize:value=>{privateTree=value}};
}

async function waitFor(predicate, label) {
  const limit = performance.now() + 3_000;
  while (!(await predicate())) {
    if (performance.now() > limit) throw new Error('대기 시간 초과: ' + label);
    await sleep(5);
  }
}

async function waitForGate(gate, signal) {
  if (!signal) return gate;
  if (signal.aborted) throw signal.reason || Object.assign(new Error('뒤처리 취소'), {name: 'AbortError'});
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason || Object.assign(new Error('뒤처리 취소'), {name: 'AbortError'}));
    signal.addEventListener('abort', onAbort, {once: true});
  });
  try { return await Promise.race([gate, aborted]); }
  finally { signal.removeEventListener('abort', onAbort); }
}

async function startVisitServer(t, handle, options = {}) {
  const handler = createNodeHandler(handle, options), server = createServer(handler);
  await listenOnSafePort(server, '127.0.0.1', {port: Number(process.env.LT_TEST_PORT || 0)});
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await handler.closeAfterResponse();
  });
  return {handler, server, url: 'http://127.0.0.1:' + server.address().port + '/api/public/visits/' + shareId};
}

function createBlockingVisitPool(max = 10) {
  const waiting = [];
  let active = 0, maxActive = 0, visitActive = 0, maxVisitActive = 0, visits = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  function pump() {
    while (active < max && waiting.length) {
      active += 1;
      maxActive = Math.max(maxActive, active);
      waiting.shift()({
        async query(sql) {
          if (sql.startsWith('WITH')) {
            visitActive += 1;
            maxVisitActive = Math.max(maxVisitActive, visitActive);
            try {
              await gate;
              visits += 1;
              return {rows: [{visits}]};
            } finally { visitActive -= 1; }
          }
          if (sql.startsWith('SELECT visits')) return {rows: [{visits}]};
          if (sql === 'SELECT 1') return {rows: [{ok: 1}]};
          return {rows: []};
        },
        release() { active -= 1; pump(); }
      });
    }
  }
  const pool = {
    connect() { return new Promise(resolve => { waiting.push(resolve); pump(); }); },
    async query(sql, params) {
      const client = await pool.connect();
      try { return await client.query(sql, params); }
      finally { client.release(); }
    }
  };
  return {pool, release: () => release(), stats: () => ({active, maxActive, visitActive, maxVisitActive, visits, waiting: waiting.length})};
}

test('익명 방문과 날짜 경계 중복, 만료 정리 뒤 누적값 유지',async()=>{
  const f=await fixture();
  const first=await f.get({});
  assert.equal(first.status,200); assert.equal('visits' in first.body.stats,false,'방문 수는 공개 응답에서 뺀다');
  assert.equal(await f.repo.count(scope),0);
  await first.afterResponse();
  assert.equal(await f.repo.count(scope),1);
  assert.equal('visits' in first.body.stats,false);
  assert.equal(JSON.stringify(first.body).includes(visitor.clientIp),false);
  const owner=await f.get({cookie:'__Host-lovetree-access=fixture'});
  assert.equal('visits' in (owner.body.stats||{}),false);
  assert.equal(owner.afterResponse,undefined);
  assert.equal(owner.headers.etag,first.headers.etag,'방문 수를 빼면 주인과 방문자의 공개 응답이 같다');
  f.advance(10*60*1000);
  const cached=await f.get({'if-none-match':owner.headers.etag});
  assert.equal(cached.status,304); assert.equal(cached.headers.etag,owner.headers.etag);
  await cached.afterResponse();
  assert.equal(await f.repo.count(scope),1);
  f.advance(VISIT_WINDOW_MS);
  assert.equal(await f.visits.prune(),1);
  assert.equal(await f.visits.count(shareId),1);
  const next=await f.get({'if-none-match':owner.headers.etag});
  assert.equal(next.status,304); assert.equal(next.headers.etag,owner.headers.etag);
  await next.afterResponse();
  assert.equal(await f.repo.count(scope),2,'집계는 응답 뒤에 그대로 센다(공개 응답에만 안 보인다)');
  const updated=await f.get({'if-none-match':owner.headers.etag});
  assert.equal(updated.status,304); assert.equal(updated.headers.etag,owner.headers.etag,'공개 응답은 방문 수로 바뀌지 않는다');
});

test('#2875 방문 응답은 로그인한 방문자의 내 공감·즐겨찾기 표시를 돌려주고 익명에게는 남기지 않는다',async()=>{
  const clock=new Date(start).toISOString();
  const shareRepo=createMemoryShareRepo(),workspaceRepo=createMemoryWorkspaceRepo();
  const workspace=createWorkspaceService({repo:workspaceRepo,productId});
  const tree=createTree({subject:'공개 기록',title:'방문 시험',note:'시험',emotion:'설렘',date:'2026-11-27',url:''},clock);
  const share=await shareRepo.create({productId,subjectId,shareId,treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book'});
  await workspace.write({productId,subjectId},{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed-2875'});
  const personal={favorites:2,hearts:2,comments:1,favored:true,hearted:true,mine:['heart'],reactions:{heart:2,like:0,love:0,laugh:0,wow:0,sad:0,angry:0}};
  const calls=[];
  // 목록·집계 모두 방문자 id를 받는지 기록하고, 로그인한 방문자에게는 personal을, 익명에게도 같은 값을 돌려주어 응답에서 개인 상태를 지우는지 본다.
  const communityRepo={isHiddenShare:async()=>false,isBlocked:async()=>false,
    listDiscoverableSummaries:async({viewerSubjectId})=>{calls.push(['list',viewerSubjectId]);return [{share,stats:personal}];},
    stats:async({viewerSubjectId})=>{calls.push(['stats',viewerSubjectId]);return personal;}};
  const visibilityRepo={get:async()=>({visibility:'public'})};
  const makeService=discover=>createShareService({shareRepo,workspaceRepo,visibilityRepo,discoverRepo:{get:async()=>({discover})},communityRepo,productId});
  const signed=await makeService(true).readVisit(shareId,{trusted:true,authKnown:true,subjectId:'visitor'});
  assert.deepEqual(calls[0],['list','visitor']);
  assert.equal(signed.body.stats.hearted,true,'로그인한 방문자의 공감 표시');
  assert.equal(signed.body.stats.favored,true,'로그인한 방문자의 즐겨찾기 표시');
  assert.deepEqual(signed.body.stats.mine,['heart']);
  assert.equal(signed.body.stats.hearts,2,'전체 공감 수는 그대로');
  calls.length=0;
  const anon=await makeService(true).readVisit(shareId,{trusted:true,authKnown:true});
  assert.deepEqual(calls[0],['list',null]);
  assert.equal(anon.body.stats.hearted,false,'익명 방문에는 개인 공감 표시를 남기지 않는다');
  assert.equal(anon.body.stats.favored,false);
  assert.deepEqual(anon.body.stats.mine,[]);
  assert.equal(anon.body.stats.hearts,2);
  calls.length=0;
  const fallback=await makeService(false).readVisit(shareId,{trusted:true,authKnown:true,subjectId:'visitor'});
  assert.deepEqual(calls[0],['stats','visitor'],'소개 목록을 못 쓰는 길도 방문자 id로 내 상태를 묻는다');
  assert.equal(fallback.body.stats.hearted,true);
  assert.deepEqual(fallback.body.stats.mine,['heart']);
});

test('주인·숨김·취소 공유는 세지 않고 나만 보기 트리의 활성 링크 방문은 센다',async()=>{
  const f=await fixture();
  assert.equal('visits' in (await f.get({cookie:'__Host-lovetree-access=fixture'})).body.stats,false);
  f.hide(true); assert.equal((await f.get({})).status,404); assert.equal(await f.repo.count(scope),0);
  f.hide(false); f.privatize(true); const linked=await f.get({}); assert.equal(linked.status,200); await linked.afterResponse(); assert.equal(await f.repo.count(scope),1);
  f.privatize(false); await f.shareRepo.revoke({...scope,subjectId});
  assert.equal((await f.get({})).status,410); assert.equal(await f.repo.count(scope),1);
});

test('집계 저장 실패에도 방문 읽기 성공',async()=>{
  const f=await fixture({record:async()=>{throw Error('시험 실패')},count:async()=>{throw Error('시험 실패')}});
  const response=await f.get({}); assert.equal(response.status,200); assert.equal('visits' in response.body.stats,false);
  await response.afterResponse(); // 집계 실패도 응답 뒤에 흡수한다.
});

test('방문 자료의 칼럼과 되돌리기 범위',()=>{
  const sql=readFileSync(new URL('../server/db/migrations/share-visits-261127.sql',import.meta.url),'utf8');
  const schema=readFileSync(new URL('../server/db/schema.sql',import.meta.url),'utf8');
  assert.ok(schema.includes(sql.trim()));
  const cols=table=>sql.match(new RegExp('CREATE TABLE IF NOT EXISTS '+table+' \\(([\\s\\S]*?)\\n\\);'))[1].split('\n').map(line=>line.trim().split(' ')[0]).filter(x=>x && !['PRIMARY','FOREIGN'].includes(x));
  assert.deepEqual(cols('lovetree_share_visits'),['product_id','share_id','visits']);
  assert.deepEqual(cols('lovetree_share_visit_dedup'),['product_id','share_id','visitor_hash','expires_at']);
});

test('300밀리초 방문 집계는 실제 HTTP 응답 완료를 막지 않는다', async t=>{
  const repo=createMemoryShareVisitsRepo(), realRecord=repo.record;
  let started, finished;
  const begin=new Promise(r=>started=r), done=new Promise(r=>finished=r);
  repo.record=async input=>{started();await sleep(300);const count=await realRecord(input);finished();return count;};
  const f=await fixture(repo);
  const server=createServer(createNodeHandler(f.handle));
  await listenOnSafePort(server,'127.0.0.1',{port:Number(process.env.LT_TEST_PORT||0)});
  t.after(()=>new Promise(r=>server.close(r)));
  const at=performance.now();
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/public/visits/'+shareId,{headers:{'x-lovetree-client-ip':visitor.clientIp}});
  const body=await response.json(), elapsed=performance.now()-at;
  await begin;
  assert.equal(response.status,200);assert.equal('visits' in body.stats,false);
  assert.equal(await repo.count(scope),0,'응답 본문이 집계 완료보다 앞서야 한다');
  t.diagnostic('응답 '+Math.round(elapsed)+'밀리초 / 집계 지연 300밀리초');
  await done;
  assert.equal(await repo.count(scope),1);
});

test('같은 공유의 동시 50개 방문과 중복 방문을 정확히 센다',async()=>{
  const f=await fixture();
  const visitors=Array.from({length:50},(_,i)=>({'x-lovetree-client-ip':'192.0.2.'+(i+1)}));
  const replies=await Promise.all(visitors.flatMap(headers=>[f.get(headers),f.get(headers)]));
  assert.ok(replies.every(r=>r.status===200&&!('visits' in r.body.stats)));
  await Promise.all(replies.map(r=>r.afterResponse()));
  assert.equal(await f.repo.count(scope),50);
  f.advance(VISIT_WINDOW_MS);
  const again=await Promise.all(visitors.map(h=>f.get(h)));
  await Promise.all(again.map(r=>r.afterResponse()));
  assert.equal(await f.repo.count(scope),100);
});

test('자정 전후 집계 실행 순서가 뒤집혀도 한 번만 센다',async()=>{
  const f=await fixture();
  const before=await f.get({});
  f.advance(10*60*1000);
  const after=await f.get({});
  await after.afterResponse();
  await before.afterResponse();
  assert.equal(await f.repo.count(scope),1);
});

test('서재 공개 여부 일괄 확인과 응답 뒤 집계의 질의 수 상한',async t=>{
  const clock=new Date(start).toISOString(), trees=Array.from({length:26},(_,i)=>createTree({
    subject:'시험 '+i,title:'시험 트리 '+i,note:'',emotion:'설렘',date:'2026-11-27',url:''
  },clock));
  const shares=trees.map((tree,i)=>({productId,subjectId,shareId:i===0?shareId:'s'+String(i).padStart(23,'0'),treeId:tree.id,entryMomentId:tree.moments[0].id,status:'active',view:'book'}));
  const calls=[];
  const hit=(name,result)=>{calls.push(name);return result;};
  const shareRepo={load:async()=>hit('공유 조회',shares[0])};
  const workspaceRepo={load:async()=>hit('문서 조회',{doc:{version:1,trees,prefs:{}},revision:1})};
  const visibilityRepo=createTreeVisibilityRepo({query:async(sql,params)=>{
    // 2026-11-30(#1813): 공개 행(public)이 있는 트리만 공개다. 1·2번만 나만 보기로 둔다.
    if(sql.includes('ANY')) {
      assert.equal(params[0],productId);assert.equal(params[1],subjectId);
      assert.equal(params[2].length,25);
      return hit('공개 여부 일괄',{rows:trees.slice(3).map(tree=>({tree_id:tree.id}))});
    }
    assert.equal(params[2],trees[0].id);
    return hit('공개 여부 단건',{rows:[{updated_at:null}]});
  }});
  const discoverRepo={get:async()=>hit('소개 확인',{discover:true})};
  const summaries=shares.map(share=>({share}));
  const communityRepo={isHiddenShare:async()=>hit('숨김 확인',false),isBlocked:async()=>false,
    listDiscoverableSummaries:async()=>hit('후보 조회',summaries),
    stats:async()=>{hit('반응 집계 1');hit('반응 집계 2');return {};}};
  const admin={roleFor:async()=>hit('역할 조회',null)};
  const repo=createShareVisitsRepo({
    query:async()=>hit('저장된 방문 수 조회',{rows:[{visits:7}]}),
    connect:async()=>({query:async sql=>hit(sql.startsWith('WITH')?'원자적 집계':sql.startsWith('SELECT')?'방문자 잠금':sql,{rows:[{visits:8}]}),release(){}})
  });
  const visitCounts=createShareVisitsService({repo,shareRepo,visibilityRepo,communityRepo,productId,secret:randomBytes(32).toString('hex'),now:()=>start});
  const service=createShareService({shareRepo,workspaceRepo,visibilityRepo,discoverRepo,communityRepo,admin,visitCounts,productId});
  const response=await service.readVisit(shareId,visitor);
  assert.equal(response.body.shelf.length,24);
  assert.ok(!response.body.shelf.some(item=>[shares[1].shareId,shares[2].shareId].includes(item.shareId)));
  assert.equal('visits' in response.body.stats,false);
  assert.equal(calls.length,9);
  assert.equal(calls.filter(n=>n==='공개 여부 단건').length,0,'링크 읽기에는 트리 공개 상태를 묻지 않는다');
  assert.equal(calls.filter(n=>n==='공개 여부 일괄').length,1);
  await response.afterResponse();
  assert.equal(calls.length,13);
  assert.deepEqual(calls.slice(9),['BEGIN','방문자 잠금','원자적 집계','COMMIT']);

  const stats={favorites:2,hearts:3,comments:4,reactions:{heart:3},favored:true,hearted:true,mine:['heart'],weeklyFavorites:7};
  summaries[0]={share:shares[0],stats};
  calls.length=0;
  const reused=await service.readVisit(shareId,visitor);
  assert.equal(calls.length,7,'방문 트리와 공유 주소가 같으면 후보의 집계를 재사용한다');
  assert.deepEqual(reused.body.stats,{
    favorites:2,hearts:3,comments:4,favored:false,hearted:false,mine:[],
    reactions:{heart:3,like:0,love:0,laugh:0,wow:0,sad:0,angry:0}
  });
  summaries[0]={share:{...shares[0],shareId:'a'.repeat(24)},stats};
  calls.length=0;
  const alias=await service.readVisit(shareId,visitor);
  assert.equal(calls.length,9,'다른 공유 주소의 집계는 쓰지 않는다');
  assert.deepEqual(alias.body.stats,response.body.stats);
  t.diagnostic('서재 24권 응답 9회, 뒤처리 4회, 합계 13회');
});

// #3135: 전에는 여섯을 넘으면 버렸다(25번 가운데 19). 버리지 않게 바꾸면서, 줄이 끝없이 늘지 않는다는 뜻은
// '자리를 넘긴 요청은 센 뒤에 답을 받는다'로 지킨다. 답을 기다리는 요청 수만큼만 더 쌓인다.
test('밀린 방문은 버리지 않고 센 뒤에 답하고, 다른 DB 요청을 막지 않는다', async t=>{
  const blocked = createBlockingVisitPool(), repo = createShareVisitsRepo(blocked.pool), logs = [];
  const f = await fixture(repo);
  const {handler, url} = await startVisitServer(t, f.handle, {afterResponseQueueLimit: 4, afterResponseLog: line => logs.push(line)});
  try {
    let answered = 0;
    const responses = Array.from({length: 25}, (_, index) => fetch(url, {
      headers: {connection: 'close', 'x-lovetree-client-ip': '203.0.113.' + (index + 1)}
    }).then(async response => { await response.text(); answered += 1; return response.status; }));
    await waitFor(() => answered === 6 && handler.afterResponseStats().queued === 23, '여섯은 답하고 열아홉은 센 뒤를 기다림');
    await sleep(50);
    const limited = handler.afterResponseStats();
    assert.equal(answered, 6, '자리를 넘긴 요청은 아직 답을 받지 않는다');
    assert.equal(limited.active, 2);
    assert.equal(limited.dropped, 0);
    assert.equal(blocked.stats().visitActive, 2);
    assert.equal(blocked.stats().waiting, 0);
    assert.deepEqual((await blocked.pool.query('SELECT 1')).rows, [{ok: 1}], '다른 요청은 집계 대기 때문에 막히지 않는다');
    assert.equal(blocked.stats().maxActive, 3);

    blocked.release();
    assert.deepEqual(await Promise.all(responses), Array(25).fill(200));
    await waitFor(async () => await repo.count(scope) === 25, '스물다섯을 모두 셈');
    assert.equal(blocked.stats().maxVisitActive, 2);
    assert.deepEqual(logs, []);
  } finally {
    blocked.release();
    await handler.closeAfterResponse();
  }
});

test('#3135 한꺼번에 온 450번 방문을 모두 세고, 같은 사람은 두 번 세지 않는다', async t=>{
  const memory = createMemoryShareVisitsRepo(), repo = {...memory, record: async (...args) => { await sleep(5); return memory.record(...args); }};
  const f = await fixture(repo);
  const {handler, server, url} = await startVisitServer(t, f.handle);
  let sent = 0, arrived = 0;
  server.on('request', () => { arrived += 1; });
  const visit = async index => {
    sent += 1;
    const response = await fetch(url, {headers: {connection: 'close', 'x-lovetree-client-ip': `198.51.${100 + (index >> 8)}.${index & 255}`}});
    await response.text();
    return response.status;
  };
  // 운영체제가 한 번에 받는 새 연결 수를 넘지 않게 75명씩 바로 이어서 보낸다. 앞사람의 답은 기다리지 않는다.
  let most = 0;
  for (let round = 0; round < 2; round += 1) {
    const answers = [];
    for (let index = 0; index < 450; index += 1) {
      answers.push(visit(index));
      if (index % 75 === 74) { await waitFor(() => arrived === sent, '보낸 요청이 모두 닿음'); most = Math.max(most, handler.afterResponseStats().queued); }
    }
    assert.deepEqual(await Promise.all(answers), Array(450).fill(200));
  }
  assert.ok(most > 4, '전에 버리던 자리(4)보다 많이 밀린다');
  await handler.closeAfterResponse();
  assert.equal(await repo.count(scope), 450);
  assert.equal(handler.afterResponseStats().dropped, 0);
});

test('#3135 서버를 내릴 때 남은 방문을 마저 세고, DB 가 멈춰 있으면 끝없이 기다리지 않는다', async()=>{
  const counted = [], queue = createAfterResponseQueue({concurrency: 1});
  for (let index = 0; index < 20; index += 1) queue.enqueue(async () => { await sleep(1); counted.push(index); });
  assert.ok(counted.length < 20);
  await queue.close();
  assert.equal(counted.length, 20);
  assert.equal(queue.stats().dropped, 0);

  const logs = [], stuck = createAfterResponseQueue({concurrency: 1, closeMs: 20, log: line => logs.push(line)});
  for (let index = 0; index < 3; index += 1) stuck.enqueue(() => new Promise(() => {}));
  await stuck.close();
  assert.equal(stuck.stats().active, 0);
  assert.equal(stuck.stats().queued, 0);
  assert.equal(stuck.stats().dropped, 3, '세지 못한 것은 수로 남긴다');
  assert.equal(logs.length, 1);
});

test('35분 차이 방문을 역순으로 처리해도 누적 2회', async t=>{
  const firstAt = Date.parse('2026-11-28T12:00:00Z');
  const repo = createMemoryShareVisitsRepo(), realRecord = repo.record;
  let releaseFirst, firstStartedResolve, holdFirst = true, firstCompleted = false;
  const firstGate = new Promise(resolve => { releaseFirst = resolve; });
  const firstStarted = new Promise(resolve => { firstStartedResolve = resolve; });
  repo.record = async (input, {signal} = {}) => {
    if (holdFirst && input.now.getTime() === firstAt) {
      holdFirst = false;
      firstStartedResolve();
      await waitForGate(firstGate, signal);
    }
    const result = await realRecord(input);
    if (input.now.getTime() === firstAt) firstCompleted = true;
    return result;
  };
  const f = await fixture(repo);
  f.advance(firstAt - start);
  const {handler, url} = await startVisitServer(t, f.handle);
  try {
    const first = await fetch(url, {headers: {connection: 'close', 'x-lovetree-client-ip': visitor.clientIp}});
    assert.equal(first.status, 200);
    await first.text();
    await firstStarted;
    f.advance(VISIT_WINDOW_MS + 5 * 60 * 1000);
    const second = await fetch(url, {headers: {connection: 'close', 'x-lovetree-client-ip': visitor.clientIp}});
    assert.equal(second.status, 200);
    await second.text();
    await waitFor(async () => await repo.count(scope) === 1, '나중 방문 먼저 집계');
    releaseFirst();
    await waitFor(() => firstCompleted, '늦은 첫 방문 집계');
    assert.equal(await repo.count(scope), 2);
    t.diagnostic('35분 간격 방문 2회의 기대 누적값 2, 실제 누적값 2');
  } finally {
    releaseFirst();
    await handler.closeAfterResponse();
  }
});

test('뒤처리 취소는 PostgreSQL 클라이언트를 파기해 연결을 붙잡지 않는다', async()=>{
  let queryStartedResolve, released;
  const queryStarted = new Promise(resolve => { queryStartedResolve = resolve; });
  const pending = new Promise(() => {});
  const client = {
    async query(sql) {
      if (sql.startsWith('WITH')) { queryStartedResolve(); await pending; }
      return {rows: []};
    },
    release(error) { released = error; }
  };
  const repo = createShareVisitsRepo({connect: async () => client});
  const controller = new AbortController();
  const recording = repo.record({
    productId, shareId, hashes: ['a'.repeat(64)], now: new Date(start),
    expiresAt: new Date(start + VISIT_WINDOW_MS), signal: controller.signal
  });
  await queryStarted;
  controller.abort();
  await assert.rejects(recording, {name: 'AbortError'});
  assert.equal(released?.name, 'AbortError');
});

test('신호를 무시하는 뒤처리도 시간 상한에서 실행 자리를 비운다', async()=>{
  const logs = [], started = [];
  const queue = createAfterResponseQueue({concurrency: 1, maxQueue: 1, timeoutMs: 20, log: line => logs.push(line)});
  queue.enqueue(() => { started.push(1); return new Promise(() => {}); });
  queue.enqueue(() => { started.push(2); });
  await waitFor(() => started.length === 2, '신호 무시 뒤 다음 작업 시작');
  assert.equal(queue.stats().active, 0);
  assert.equal(queue.stats().queued, 0);
  assert.equal(logs.filter(line => line.includes('시간 상한')).length, 1);
  await queue.close();
  assert.equal(queue.stats().active, 0);
});

test('자리를 넘긴 요청도 앞의 일이 시간 상한에 걸리면 답을 받는다', async t=>{
  const started = [], logs = [];
  const handle = async () => ({status: 200, body: {ok: true}, afterResponse: ({signal}) => {
    started.push(signal);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}));
  }});
  const {handler, url} = await startVisitServer(t, handle, {
    afterResponseConcurrency: 1, afterResponseQueueLimit: 1, afterResponseTimeoutMs: 100, afterResponseLog: line => logs.push(line)
  });
  const answers = await Promise.all(Array.from({length: 3}, () => fetch(url, {headers: {connection: 'close'}})));
  assert.ok(answers.every(answer => answer.status === 200));
  await Promise.all(answers.map(answer => answer.text()));
  await handler.closeAfterResponse();
  const closed = handler.afterResponseStats();
  assert.equal(closed.active, 0);
  assert.equal(closed.queued, 0);
  assert.equal(closed.closed, true);
  assert.equal(started.length, 3);
  assert.ok(started.every(signal => signal.aborted));
  assert.equal(logs.filter(line => line.includes('시간 상한')).length, 3);
});

// #1924 42번: 방문 읽기는 주인 문서를 한 번만 검증한다 — 전에는 서재 후보 트리마다 문서 전체를 다시 검증했다(24권이면 25번).
test('#1924 42번 서재 24권 방문 읽기도 주인 문서 검증은 한 번이다',async()=>{
  const { readStoredDocument } = await import('../server/workspace-service.js');
  const clock=new Date(start).toISOString(), trees=Array.from({length:26},(_,i)=>createTree({
    subject:'시험 '+i,title:'시험 트리 '+i,note:'',emotion:'설렘',date:'2026-11-27',url:''
  },clock));
  // 문서의 트리마다 순간 목록을 읽은 횟수를 센다(검증이 트리를 읽는 횟수).
  let reads=0;
  const counted=trees.map(tree=>{const {moments,...rest}=tree;const copy={...rest};Object.defineProperty(copy,'moments',{enumerable:true,get(){reads+=1;return moments;}});return copy;});
  const doc={version:1,trees:counted,prefs:{}};
  readStoredDocument(doc);
  const once=reads;reads=0;
  assert.ok(once>0,'검증은 트리의 순간 목록을 읽는다');
  const shares=trees.map((tree,i)=>({productId,subjectId,shareId:i===0?shareId:'s'+String(i).padStart(23,'0'),treeId:tree.id,entryMomentId:tree.moments[0].id,status:'active',view:'book'}));
  const service=createShareService({productId,
    shareRepo:{load:async()=>shares[0]},
    workspaceRepo:{load:async()=>({doc,revision:1})},
    visibilityRepo:{get:async()=>({visibility:'public'}),publicTreeIds:async({treeIds})=>new Set(treeIds)},
    discoverRepo:{get:async()=>({discover:true})},
    communityRepo:{isHiddenShare:async()=>false,isBlocked:async()=>false,listDiscoverableSummaries:async()=>shares.map(share=>({share})),stats:async()=>({})}});
  const response=await service.readVisit(shareId,visitor);
  assert.equal(response.body.shelf.length,24,'서재 24권');
  assert.equal(reads,once,`주인 문서 검증 1번(순간 목록 읽기 ${reads}회, 한 번 검증은 ${once}회)`);
});
