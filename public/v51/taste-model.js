'use strict';
// #3183 내 취향의 저장 모양과 한도. 화면(taste.js)과 시험이 같은 것을 쓴다.
// 두는 곳: 작업 공간의 설정 칸 prefs.taste 하나. 새 표나 칸은 없다. 내보내기와 탈퇴는 작업 공간과 함께 간다.
//   · 공개 화면으로 나가는 설정은 정해진 칸(PUBLIC_VISIT_PREFS)뿐이라 취향은 나가지 않는다.
//   · 모르는 설정은 서버가 모두 합쳐 16KB 까지 보존한다. 재생목록이 12KB 를 쓰므로 취향은 3.5KB 에서 멈춘다.
//   · 나라는 여기 두지 않는다. 지금 있는 prefs.country 와 나라 공개 동의를 그대로 쓴다.
// { friend, tone, on, off, forget, memo, shelf, asked } — 고르지 않은 칸은 두지 않는다. memo 는 켠 때만 true 로 남는다.
globalThis.TasteModel=(()=>{
 const LIMITS=Object.freeze({on:40,off:60,forget:40,key:64,bytes:3584});
 const FRIENDS=['','wave','heart','sleep','laugh','glasses','phones','rewind'],TONES=['chat','sweet','chic'];
 const good=k=>typeof k==='string'&&k.length<=LIMITS.key&&/^[pfm]:[^\p{Cc}\p{Cf}]+$/u.test(k);
 const list=(v,most)=>[...new Set((Array.isArray(v)?v:[]).filter(good))].slice(0,most);
 function clean(value){
  const v=value&&typeof value==='object'&&!Array.isArray(value)?value:{},out={};
  if(FRIENDS.includes(v.friend))out.friend=v.friend;
  if(TONES.includes(v.tone))out.tone=v.tone;
  for(const k of ['on','off','forget']){const rows=list(v[k],LIMITS[k]);if(rows.length)out[k]=rows}
  if(v.memo===true)out.memo=true;
  if(v.shelf==='mine')out.shelf='mine';
  if(v.asked===true)out.asked=true;
  return out
 }
 // 한도를 넘으면 말없이 자르지 않고 알린다.
 function fit(value){
  for(const k of ['on','off','forget'])if(Array.isArray(value[k])&&new Set(value[k]).size>LIMITS[k])throw Object.assign(new Error('taste_full'),{code:'taste_full'});
  const out=clean(value);
  if(new TextEncoder().encode(JSON.stringify(out)).length>LIMITS.bytes)throw Object.assign(new Error('taste_full'),{code:'taste_full'});
  return out
 }
 const edit=(rows,add=[],drop=[])=>[...new Set([...(rows||[]).filter(k=>!drop.includes(k)),...add])];
 return {LIMITS,clean,fit,edit}
})();
