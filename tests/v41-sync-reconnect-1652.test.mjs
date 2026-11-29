import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberSession} from '../public/v41/member-session.mjs';
import {EMPTY_STATE} from '../public/v41/domain.mjs';

function storage() {
  const items=new Map();
  return {getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,String(v)),
    removeItem:k=>items.delete(k),key:i=>[...items.keys()][i]??null,get length(){return items.size}};
}
const KEY='lovetree.v41.pending-write:member-A';
const fields={subject:'기록',title:'저장 확인',note:'메모',date:'2026-11-28',emotion:'설렘',url:''};

async function lateSuccessfulWrite({sameState=true}={}) {
  const draftStorage=storage();let server=EMPTY_STATE(),revision=0,release;const writes=[];
  const api={
    get:async()=>({ok:true,revision,state:structuredClone(server),subject:'member-A',writeSubjectBound:true}),
    put:body=>{writes.push(body);return new Promise(resolve=>{
      release=()=>{server=structuredClone(body.state);revision++;
        if(!sameState){server={...server,prefs:{...server.prefs,displayName:'다른 기록'}};}
        resolve({ok:true,revision});
      };
    });},
    logout:async()=>({ok:true})
  };
  let n=0;
  const newSession=()=>createMemberSession({api,draftStorage,cacheStorage:null,
    delay:()=>new Promise(()=>{}),makeClientKey:()=>`key-${++n}`});
  const old=newSession();await old.start();old.apply('new',fields);
  const sending=old.act('retry');old.flushOnHide();
  const before=draftStorage.getItem(KEY);
  assert.ok(before,'닫기 전 로컬 보관본 생성');
  old.dispose();release();await sending;
  assert.equal(draftStorage.getItem(KEY),before,'종료된 세션은 늦은 응답으로 보관본을 변경하지 않음');
  const draftBeforeReconnect=JSON.parse(before).state;
  const next=newSession();await next.start();
  return {next,draftStorage,draftBeforeReconnect,server,revision,writes};
}

test('#1652 확인된 서버 본문과 동일한 보관본은 재접속 시 충돌 없이 정리한다',async()=>{
  const {next,draftStorage,draftBeforeReconnect,server,revision,writes}=await lateSuccessfulWrite();
  assert.equal(JSON.stringify(server),JSON.stringify(draftBeforeReconnect));
  assert.equal(next.status().phase,'synced','동일 본문은 불필요한 충돌이 아니다');
  assert.equal(draftStorage.getItem(KEY),null,'확인 후에만 보관본 정리');
  assert.equal(writes.length,1,'중복 저장 금지');
  assert.equal(revision,1,'불필요한 개정 금지');
  next.dispose();
});

test('#1652 서버 본문이 다른 경우 보관본을 임의 삭제하거나 자동 덮어쓰지 않는다',async()=>{
  const {next,draftStorage,writes}=await lateSuccessfulWrite({sameState:false});
  assert.equal(next.status().phase,'conflict','본문이 다를 때는 기존 충돌 보호 유지');
  assert.ok(draftStorage.getItem(KEY),'서로 다른 보관본 유지');
  assert.equal(writes.length,1,'자동 덮어쓰기 없음');
  next.dispose();
});
