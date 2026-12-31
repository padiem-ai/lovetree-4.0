// #3376 11판 motion.js 의 휴대폰 부분. 스타일보다 먼저 부른다(vip · agent · dance · pal · guess). 첫 화면(index.html)은 부르는 파일 수를 늘리지 않게 같은 코드를 문서 안에 적는다.
//   휴대폰이면 눈에 안 띄는 무거운 것(뒤 흐림 등)을 뺀다. 그래도 느리면(그림 한 장에 24ms 넘게) 이번 방문 동안 카메라가 나는 것까지 줄인다.
//   CSS 는 html[data-lite="1"] · @container style(--lite:1), JS 는 Motion.phone · Motion.slow 로 묻는다.
//   움직임 스위치(Motion.calm)는 다른 파일이 정한다. 어느 쪽이 먼저 불려도 Motion 하나에 함께 담긴다.
(()=>{
 'use strict';
 const R=document.documentElement,ask=q=>window.matchMedia(q).matches;
 const phone=ask('(pointer:coarse)')&&Math.min(screen.width,screen.height)<=600||ask('(max-width:760px)'),mem={get:()=>{try{return sessionStorage.getItem('lt72.slow')==='1'}catch{return false}},set(){try{sessionStorage.setItem('lt72.slow','1')}catch{}}};
 let slow=phone&&mem.get();const mark=()=>{R.dataset.lite=phone?'1':'';if(slow)R.dataset.slow='1';R.style.setProperty('--lite',phone?'1':'0')};mark();
 const add=m=>Object.defineProperties(m,{phone:{value:phone,enumerable:true,configurable:true},slow:{get:()=>slow,enumerable:true,configurable:true}});
 let M=add(window.Motion||{});Object.defineProperty(window,'Motion',{configurable:true,get:()=>M,set(v){if(v&&typeof v==='object')M=add(v)}});
 if(!phone||window.top!==window)return;
 let round=0;const sample=()=>{
  if(document.hidden){setTimeout(sample,3000);return}
  const gaps=[];let last=0;const step=t=>{if(last)gaps.push(t-last);last=t;if(gaps.length<70&&!document.hidden){requestAnimationFrame(step);return}
   gaps.sort((a,b)=>a-b);const mid=gaps[gaps.length>>1]||0,bad=gaps[Math.floor(gaps.length*.9)]||0;if(mid>24||bad>60){slow=true;mem.set();mark()}
   if(++round<4)setTimeout(sample,9000)};requestAnimationFrame(step)};
 addEventListener('load',()=>setTimeout(sample,2500))
})();
