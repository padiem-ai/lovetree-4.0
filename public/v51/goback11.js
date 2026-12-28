'use strict';
// 체험 화면(다가가기 · 따라 하기)에서 나가면 들어오기 바로 전에 있던 그 자리로(디자인 11판 motion.js 의 goHome9).
// 새로 여는 것이 아니라 지나온 길을 거슬러 간다: [뒤로]를 또 눌러도 체험 화면으로 되돌아오지 않는다. 지나온 길이 없으면 to 로 간다.
globalThis.GoBack11=to=>{
 try{
  const l=navigation.entries();
  for(let i=navigation.currentEntry.index-1;i>=0;i--){
   const u=new URL(l[i].url);if(u.origin!==location.origin||/^\/v51\/(vip|dance|agent)\//.test(u.pathname))continue;
   const r=navigation.traverseTo(l[i].key),miss=()=>{location.href=to};r.committed.catch(miss);r.finished.catch(()=>{});return
  }
 }catch{}
 location.href=to
};
