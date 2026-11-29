import test from 'node:test';
import assert from 'node:assert/strict';
import {readViewCache,readViewPreference,writeViewPreference,mirrorAccountViewPreferences,legacyViewPreferences} from '../public/v41/shell/view-preference-cache.mjs';
import {normalizePrefs} from '../public/v41/domain.mjs';

function store(values={}){
  const data=new Map(Object.entries(values));
  const writes=[];
  return {data,writes,getItem:key=>data.get(key)??null,
    setItem:(key,value)=>{writes.push([key,String(value)]);data.set(key,String(value));},
    removeItem:key=>{writes.push([key,null]);data.delete(key);}};
}
const prefs={dateStyle:'long',homeMoment:{mode:'random'},homeCards:'mine',boardTheme:'night'};
const stale={'lt41.dateStyle':'dash','lt41.homeMoment':'{"mode":"last"}','lt41.homeCards':'popular','lt41.boardTheme':'paper'};
function owner(p,apply=()=>{}){
 return {snapshot:()=>({owned:true}),state:()=>({prefs:p}),apply};
}

test('#1696 서버 설정이 캐시와 달라도 계정이 정본이고, 네 가지 캐시를 갱신한다',()=>{
 const s=store(stale);
 const account=owner(prefs);
 for(const name of ['dateStyle','homeMoment','homeCards','boardTheme']){
   assert.notEqual(JSON.stringify(readViewCache(s,name,{owned:true})),JSON.stringify(readViewPreference(account,s,name)));
 }
 mirrorAccountViewPreferences(s,prefs);
 assert.equal(s.getItem('lt41.dateStyle'),'long');
 assert.equal(JSON.parse(s.getItem('lt41.homeMoment')).mode,'random');
 assert.equal(s.getItem('lt41.homeCards'),'mine');
 assert.equal(s.getItem('lt41.boardTheme'),'night');
 assert.equal(s.writes.length,4,'계정 반영은 한 공용 기록 함수로 네 항목만 쓴다');
});

test('#1696 다른 기기에서 바꾼 값을 받으면 다시 캐시에 반영한다',()=>{
 const s=store();
 mirrorAccountViewPreferences(s,prefs);
 const remote={...prefs,dateStyle:'dash',homeMoment:{mode:'day'},homeCards:'mix',boardTheme:'paper'};
 mirrorAccountViewPreferences(s,remote);
 assert.equal(s.getItem('lt41.dateStyle'),'dash');
 assert.equal(JSON.parse(s.getItem('lt41.homeMoment')).mode,'day');
 assert.equal(s.getItem('lt41.homeCards'),'mix');
 assert.equal(s.getItem('lt41.boardTheme'),'paper');
});

test('#1696 하나의 저장 길: 계정 apply를 먼저 하고 성공한 값만 캐시에 쓴다',()=>{
 const s=store(stale),calls=[];
 const account=owner(prefs,(type,patch)=>{
   calls.push([type,patch]);
   if(patch.homeCards==='example')throw Error('save failed');
 });
 assert.equal(writeViewPreference(account,s,'dateStyle','dash'),'dash');
 assert.equal(s.getItem('lt41.dateStyle'),'dash');
 assert.deepEqual(calls[0],['setPrefs',{dateStyle:'dash'}]);
 assert.throws(()=>writeViewPreference(account,s,'homeCards','example'),/save failed/);
 assert.equal(s.getItem('lt41.homeCards'),'popular','기존 기기 값은 실패 시 바뀌지 않는다');
 assert.equal(writeViewPreference(account,s,'boardTheme','auto'),'auto');
 assert.equal(s.getItem('lt41.boardTheme'),null,'자동은 캐시 키를 지운다');
});

test('#1696 구계정은 없는 필드만 기기 선택을 계정으로 옮기고, 기존 계정값은 손대지 않는다',()=>{
 const s=store(stale);
 const patch=legacyViewPreferences({dateStyle:'long',homeMoment:{mode:'random'}},s);
 assert.deepEqual(patch,{homeCards:'popular',boardTheme:'paper'});
 assert.deepEqual(legacyViewPreferences({...prefs},s),{});
});

test('#1718 정규화한 구계정도 아직 저장하지 않은 두 설정은 기기 선택을 계정으로 옮긴다',()=>{
  const s=store(stale);
  const accountPrefs=normalizePrefs({dateStyle:'long',homeMoment:{mode:'random'}});
  assert.deepEqual(legacyViewPreferences(accountPrefs,s),{homeCards:'popular',boardTheme:'paper'});
});

test('#1696 로그아웃은 예전처럼 기기 값을 읽고 바꾸며 계정 API는 호출하지 않는다',()=>{
 const s=store(stale),guest=null;
 assert.equal(readViewPreference(guest,s,'dateStyle'),'dash');
 assert.equal(readViewPreference(guest,s,'homeCards'),'popular');
 assert.equal(readViewPreference(guest,s,'boardTheme'),'paper');
 assert.equal(readViewPreference(guest,s,'homeMoment').mode,'last');
 writeViewPreference(guest,s,'boardTheme','night');
 assert.equal(s.getItem('lt41.boardTheme'),'night');
});

test('#1696 구계정에 기기 선택이 없으면 기본값을 불필요하게 새로 저장하지 않는다',()=>{
 const s=store();
 assert.deepEqual(legacyViewPreferences({dateStyle:'dot',homeMoment:{mode:'last'}},s),{},
   '저장한 선택이 없는 계정은 불필요한 setPrefs·화면 다시 그리기를 하지 않는다');
});
