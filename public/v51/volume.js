'use strict';
// #3181 소리 크기: 이 브라우저가 기억하고, 어느 화면의 재생기에나 같은 크기로 맞춘다(재생기는 /v5/player.js 의 makePlayer.level 을 읽는다).
//   막대는 트리 화면 · 가운데 작은 창 · ⋯ 안에 있고, LP 의 소리 단추도 같은 값을 움직인다. 바뀌면 document 에 ltvolume 을 알린다.
const Volume=(()=>{
 const KEY='vol',fix=v=>Math.max(0,Math.min(100,Math.round(Number(v)||0))),was=readLocal(KEY);
 let now=was==null||was===''?100:fix(was);
 makePlayer.level=()=>now;
 function set(v){
   now=fix(v);storeLocal(KEY,String(now));makePlayer.last?.volume();
   document.querySelectorAll('.volBar input').forEach(show);document.dispatchEvent(new Event('ltvolume'))
 }
 const show=i=>{i.value=String(now);i.setAttribute('aria-valuetext',now+'%');i.parentNode.style.setProperty('--v',now+'%')};
 // hear: 소리 없이 나오던 영상이면 소리를 켠다
 function bar(cls='',hear=()=>{}){
   const w=LT.el('label','volBar '+cls),i=LT.el('input');i.type='range';i.min='0';i.max='100';i.step='5';i.ariaLabel=i.title=T('volume');
   i.oninput=()=>{set(i.value);if(now>0)hear()};i.onkeydown=e=>{if(e.key!=='Escape'&&e.key!=='Tab')e.stopPropagation()};
   w.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/></svg>';w.append(LT.el('span','',T('volume')),i);show(i);return w
 }
 return {get now(){return now},set,bar}
})();
