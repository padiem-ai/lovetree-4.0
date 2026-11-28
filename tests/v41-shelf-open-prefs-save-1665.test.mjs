import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSession} from '../public/v41/member-session.mjs';
import {EMPTY_STATE} from '../public/v41/domain.mjs';

function deferredDelays(){
  const waits=[];
  const delay=(ms,signal)=>new Promise(resolve=>{
    const pending={ms,signal,release:resolve};
    waits.push(pending);
    if(signal?.aborted)resolve();
    else signal?.addEventListener('abort',resolve,{once:true});
  });
  return {delay,waits};
}
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));

function makeSession({delay,put,schedule,cancelSchedule,draftStorage=null}={}){
  let revision=0,server=EMPTY_STATE();
  const writes=[];
  const session=createMemberSession({
    api:{
      get:async()=>({ok:true,revision,state:structuredClone(server),
        subject:'shelf-settings-test',writeSubjectBound:true}),
      put:async body=>{
        writes.push(structuredClone(body));
        if(put)return put(body,writes.length);
        server=structuredClone(body.state);
        return {ok:true,revision:++revision};
      },
      logout:async()=>({ok:true})
    },
    cacheStorage:null,draftStorage,delay,schedule,cancelSchedule,
    makeClientKey:(()=>{let n=0;return()=>`pref-test-${++n}`;})()
  });
  return {session,writes,getRevision:()=>revision,getServer:()=>server};
}

test('#1665: 빠르게 A→B→A로 되돌리면 미완료 900ms 저장을 취소하고 PUT 0회',async()=>{
  const {delay,waits}=deferredDelays();
  const {session,writes}=makeSession({delay});
  await session.start();
  const before=JSON.stringify(session.state());
  const a=session.state().prefs.shelfOpenMode;
  const b=a==='direct'?'preview':'direct';
  session.apply('setPrefs',{shelfOpenMode:b});
  assert.notEqual(JSON.stringify(session.state()),before,'B로 실제 변경');
  assert.equal(writes.length,0,'900ms 도달 전 PUT 금지');
  session.apply('setPrefs',{shelfOpenMode:a});
  assert.equal(JSON.stringify(session.state()),before,'서버 승인 본문과 다시 같음');
  assert.equal(session.status().phase,'synced');
  for(const wait of waits){assert.equal(wait.ms,900);wait.release();}
  await nextTurn();
  assert.equal(writes.length,0,'원상복구됐으므로 서버에 중간 상태를 쓰지 않음');
  assert.equal(session.snapshot().dirty,false);
  session.dispose();
});

test('#1665: 설정만 B에 멈추면 900ms 뒤 서버 PUT와 응답까지 완료한다 (서재·테마·날짜·이름)',async()=>{
  const checks=[
    {name:'shelfOpenMode',patch:p=>({shelfOpenMode:p.shelfOpenMode==='direct'?'preview':'direct'})},
    {name:'theme',patch:p=>({theme:p.theme==='night'?'garden':'night'})},
    {name:'dateStyle',patch:p=>({dateStyle:p.dateStyle==='dash'?'dot':'dash'})},
    {name:'displayName',patch:p=>({displayName:p.displayName==='검증 이름'?'다른 이름':'검증 이름'})}
  ];
  for(const check of checks){
    const {delay,waits}=deferredDelays();
    const {session,writes,getRevision,getServer}=makeSession({delay});
    await session.start();
    const before=JSON.stringify(session.state());
    const patch=check.patch(session.state().prefs);
    session.apply('setPrefs',patch);
    const expected=JSON.stringify(session.state());
    assert.notEqual(expected,before,`${check.name}: 실제 변경이어야 함`);
    assert.equal(writes.length,0,`${check.name}: 900ms 전 미전송`);
    assert.equal(waits.length,1,`${check.name}: 정확히 하나의 자동 저장`);
    assert.equal(waits[0].ms,900,`${check.name}: 기존 지연값 유지`);
    waits[0].release();
    await nextTurn();
    assert.equal(writes.length,1,`${check.name}: 900ms 완료 시 PUT 1회`);
    assert.equal(JSON.stringify(writes[0].state),expected,`${check.name}: PUT 전체 본문`);
    assert.equal(JSON.stringify(getServer()),expected,`${check.name}: 서버 승인값`);
    assert.equal(getRevision(),1,`${check.name}: 서버 개정 +1`);
    assert.equal(session.status().phase,'synced',`${check.name}: 저장 완료 표시`);
    await session.act('retry');
    assert.equal(writes.length,1,`${check.name}: 승인된 같은 본문 재전송 없음`);
    session.dispose();
  }
});

test('#1665: 429 대기 중 설정을 고쳐도 PUT가 앞질러 나가지 않고 보관한다',async()=>{
  const {delay,waits}=deferredDelays();
  const pending=new Map(),scheduleJobs=[];
  const draftStorage={
    getItem:key=>pending.get(key)??null,
    setItem:(key,value)=>pending.set(key,String(value)),
    removeItem:key=>pending.delete(key),
    key:index=>[...pending.keys()][index]??null,
    get length(){return pending.size}
  };
  const {session,writes}=makeSession({
    delay,draftStorage,
    put:()=>({ok:false,status:429,code:'rate_limited',retryAfterSeconds:7}),
    schedule:(fn,ms)=>{scheduleJobs.push({fn,ms});return scheduleJobs.length;},
    cancelSchedule:()=>{}
  });
  await session.start();
  session.apply('setPrefs',{shelfOpenMode:'direct'});
  assert.equal(writes.length,0,'첫 설정 변경도 900ms 지연');
  assert.equal(waits.length,1);
  waits[0].release();
  await nextTurn();
  assert.equal(writes.length,1,'900ms 뒤 429 응답을 받음');
  assert.equal(session.status().phase,'throttled');
  assert.equal(scheduleJobs.length,1);
  assert.equal(scheduleJobs[0].ms,7000);
  session.apply('setPrefs',{shelfOpenMode:'preview',titleDisplay:'mine'});
  assert.equal(writes.length,1,'429 재시도 전에 자동 PUT 금지');
  assert.equal(scheduleJobs.length,1,'예약 중복 없음');
  const saved=JSON.parse(draftStorage.getItem('lovetree.v41.pending-write:shelf-settings-test'));
  assert.equal(saved.state.prefs.shelfOpenMode,'preview');
  assert.equal(saved.state.prefs.titleDisplay,'mine');
  session.dispose();
});
