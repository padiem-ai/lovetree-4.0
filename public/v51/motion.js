// #3376 11판과 같이 러브트리 설정이 움직임을 정한다. 기기의 절전 모드와는 분리한다.
(()=>{
 'use strict';
 const R=document.documentElement,K='lt72.calm',real=window.matchMedia.bind(window);
 let calm=false;try{calm=localStorage.getItem(K)==='1'}catch{}
 const paint=()=>{
  R.style.setProperty('--calm',calm?'1':'0');
  document.querySelectorAll('.mnSw[data-motion]').forEach(b=>b.setAttribute('aria-pressed',String(!calm)));
  dispatchEvent(new Event('lt-motion'))
 };
 window.matchMedia=q=>{
  if(!/prefers-reduced-motion/.test(q))return real(q);
  const no=/no-preference/.test(q),off=()=>{};
  return {media:q,get matches(){return no?!calm:calm},onchange:null,addEventListener:off,removeEventListener:off,addListener:off,removeListener:off,dispatchEvent:()=>false}
 };
 addEventListener('storage',e=>{if(e.key===K||e.key===null){calm=localStorage.getItem(K)==='1';paint()}});
 window.Motion={get calm(){return calm},set(v){calm=!!v;try{localStorage.setItem(K,calm?'1':'0')}catch{}paint()}};
 paint()
 // 캐릭터 움직임(alive.js)은 화면이 뜬 뒤 쉴 때 받는다. 못 받아도 화면은 그대로다
 const alive=()=>void import('/v51/alive.js').catch(()=>{});
 if(document.readyState==='complete')setTimeout(alive,0);else addEventListener('load',()=>setTimeout(alive,0),{once:true})
})();
