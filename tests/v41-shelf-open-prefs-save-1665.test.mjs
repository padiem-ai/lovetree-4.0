import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSession} from '../public/v41/member-session.mjs';
import {EMPTY_STATE} from '../public/v41/domain.mjs';

test('#1665 서재 설정만 바뀌면 서버 PUT로 확인하고 같은 승인 본문은 재저장하지 않는다', async()=>{
  let server=EMPTY_STATE(),revision=0;
  const writes=[];
  const session=createMemberSession({
    api:{
      get:async()=>({ok:true,revision,state:structuredClone(server),subject:'shelf-settings-test',writeSubjectBound:true}),
      put:async body=>{writes.push(structuredClone(body));server=structuredClone(body.state);return {ok:true,revision:++revision};},
      logout:async()=>({ok:true})
    },
    cacheStorage:null,draftStorage:null,
    delay:()=>new Promise(()=>{}), // 900ms 자동 저장이 아직 완료되지 않은 빠른 사용자 전환
    makeClientKey:(()=>{let n=0;return()=>`shelf-pref-${++n}`;})()
  });
  await session.start();
  const before=session.state().prefs.shelfOpenMode;
  const other=before==='preview'?'direct':'preview';
  assert.equal(session.state().trees.length,0,'기록이 없는 계정의 설정만 변경한다');
  session.apply('setPrefs',{shelfOpenMode:other});
  assert.equal(session.state().prefs.shelfOpenMode,other);
  assert.equal(writes.length,1,'서재 설정을 바꾼 시점에 실제 PUT가 발생해야 한다');
  assert.equal(writes[0].state.prefs.shelfOpenMode,other,'PUT 본문이 변경한 설정을 포함해야 한다');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(session.status().phase,'synced');
  session.apply('setPrefs',{shelfOpenMode:before});
  assert.equal(writes.length,2,'서버가 승인한 다른 설정에서 되돌릴 때도 PUT를 보낸다');
  assert.equal(writes[1].state.prefs.shelfOpenMode,before);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(session.status().phase,'synced');
  await session.act('retry');
  assert.equal(writes.length,2,'마지막 승인 본문과 같은 상태는 다시 PUT하지 않는다');
  assert.equal(revision,2);
  session.dispose();
});

test('#1665 서재 설정 변경은 429 대기 중 예약을 우회하지 않고 최신 본문을 보관한다',async()=>{
  let writes=0, scheduled=0;
  const stored=new Map();
  const draftStorage={
    getItem:key=>stored.get(key)??null,
    setItem:(key,value)=>stored.set(key,String(value)),
    removeItem:key=>stored.delete(key),
    key:index=>[...stored.keys()][index]??null,
    get length(){return stored.size;}
  };
  const session=createMemberSession({
    api:{
      get:async()=>({ok:true,revision:0,state:EMPTY_STATE(),subject:'shelf-settings-test',writeSubjectBound:true}),
      put:async()=>{writes++;return {ok:false,status:429,code:'rate_limited',retryAfterSeconds:7};},
      logout:async()=>({ok:true})
    },
    cacheStorage:null,draftStorage,delay:()=>new Promise(()=>{}),
    schedule:(_fn,ms)=>{assert.equal(ms,7000);scheduled++;return scheduled;},
    cancelSchedule:()=>{}
  });
  await session.start();
  session.apply('setPrefs',{shelfOpenMode:'direct'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(writes,1,'첫 설정 변경은 즉시 PUT를 한 번 시도한다');
  assert.equal(session.status().phase,'throttled');
  assert.equal(scheduled,1,'Retry-After 예약이 유지된다');
  session.apply('setPrefs',{shelfOpenMode:'preview',titleDisplay:'mine'});
  assert.equal(session.status().phase,'throttled');
  assert.equal(writes,1,'대기 중 다른 설정을 선택해도 PUT를 앞당기지 않는다');
  assert.equal(scheduled,1,'429 재시도 예약 중복 없음');
  const pending=JSON.parse(draftStorage.getItem('lovetree.v41.pending-write:shelf-settings-test'));
  assert.equal(pending.state.prefs.shelfOpenMode,'preview');
  assert.equal(pending.state.prefs.titleDisplay,'mine');
  session.dispose();
});
