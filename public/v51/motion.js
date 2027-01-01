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
})();

// 12판: 캐릭터는 늘 움직입니다. 어느 화면이든 리모네 그림이면 저절로 좌우·위아래로 움직입니다.
//   따로 정한 움직임이 있으면 그것이 먼저입니다(:where 라 힘이 가장 약합니다). transform 은 건드리지 않고 translate·rotate 만 씁니다.
(()=>{
 if(globalThis.ALIVE)return;
 const I=k=>':where(img[src*="/lemon/'+k+'"],img[src*="/cosmos/sit_'+k+'"],img[src*="/act/'+k+'"])',css=`
@keyframes alvBob{0%,100%{translate:0 2%;rotate:-3deg}50%{translate:0 -5%;rotate:3deg}}
@keyframes alvSide{0%,100%{translate:-4% 0;rotate:-5deg}50%{translate:4% 0;rotate:5deg}}
@keyframes alvHop{0%,56%,100%{translate:0 0;rotate:0deg}14%{translate:-2% -8%;rotate:-5deg}28%{translate:0 0;rotate:0deg}42%{translate:2% -6%;rotate:5deg}}
@keyframes alvWalk{0%,100%{translate:-5% 0;rotate:-3deg}25%{translate:0 -4%;rotate:2deg}50%{translate:5% 0;rotate:3deg}75%{translate:0 -4%;rotate:-2deg}}
@keyframes alvDoze{0%,100%{translate:0 1%;rotate:-6deg}50%{translate:0 -2%;rotate:4deg}}
:where(img[src*="/lemon/"]:not([src*="/film/"],[src*="/crew/"])){animation:alvBob 3.2s ease-in-out infinite}
${I('wave')}{animation:alvBob 2.9s ease-in-out infinite}${I('heart')}{animation:alvSide 3s ease-in-out infinite}${I('laugh')}{animation:alvHop 2.3s ease-in-out infinite}${I('glasses')}{animation:alvWalk 4.6s ease-in-out infinite}${I('phones')}{animation:alvSide 1.9s ease-in-out infinite}${I('rewind')}{animation:alvWalk 3.8s ease-in-out infinite}${I('sleep')}{animation:alvDoze 4.8s ease-in-out infinite}
@container style(--calm:1){:where(img[src*="/lemon/"]){animation:none!important}}
@media print{img{animation:none!important}}`;
 const s=new CSSStyleSheet();s.replaceSync(css);globalThis.ALIVE=s;
 const put=r=>{try{if(!r.adoptedStyleSheets.includes(s))r.adoptedStyleSheets=[...r.adoptedStyleSheets,s]}catch{}};
 put(document);
 // 따로 떨어진 방(그림자 뿌리)에도 같은 움직임을 넣는다
 const old=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=old.call(this,o);queueMicrotask(()=>put(r));return r}
})();
