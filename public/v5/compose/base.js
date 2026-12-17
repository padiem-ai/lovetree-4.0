'use strict';
// 참여트리의 도구 부분(글쓰기 · 그림 · 시간).
const $=id=>document.getElementById(id);
const glyphs=['하트','별','물방울'];
const mood=m=>Math.max(0,glyphs.indexOf(m.shape));
const theme=m=>tints[mood(m)];
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const box=(el,x,y,w,h)=>Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
const at=(el,x,y)=>Object.assign(el.style,{left:x+'px',top:y+'px'});
const iconPaths={
 pause:'<g fill="currentColor" stroke="none"><rect x="5" y="3" width="5" height="18" rx="1.6"/><rect x="14" y="3" width="5" height="18" rx="1.6"/></g>',
 prev:'<path fill="currentColor" stroke="none" d="M20 5q0-2-2-1L7 11q-1.5 1 0 2l11 7q2 1 2-1Z"/><path stroke-width="3" d="M5 5v14"/>',
 next:'<path fill="currentColor" stroke="none" d="M4 5q0-2 2-1l11 7q1.5 1 0 2L6 20q-2 1-2-1Z"/><path stroke-width="3" d="M19 5v14"/>',
 send:'<path d="M3 10 21 3l-7 18-3.5-7.5L3 10Zm7.5 3.5L21 3"/>',
 bookmark:'<path d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4Z"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 4q0-2 2-1l14 8q1.5 1 0 2L7 21q-2 1-2-1Z"/>',
 plus:'<path d="M4 12h16M12 4v16"/>',
 close:'<path d="M6 6l12 12M6 18L18 6"/>',
 replay:'<path d="M3 4v6h6M3 10a9 9 0 1 1 .75 6"/>',
 link:'<path d="M9 15l6-6M8 9l-3 3a5 5 0 007 7l3-3M16 15l3-3a5 5 0 00-7-7L9 8"/>',
 check:'<path d="M4 12l5 5L20 6"/>',
 youtube:'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M22.7 6.8a3 3 0 00-2.1-2.2C19 4.1 15 4 12 4s-7 .1-8.6.6A3 3 0 001.3 6.8a27 27 0 000 10.4 3 3 0 002.1 2.2c1.6.5 5.6.6 8.6.6s7-.1 8.6-.6a3 3 0 002.1-2.2 27 27 0 000-10.4ZM10 15.8V8.2l6.4 3.8Z"/>'
};
const icon=k=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+iconPaths[k]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));

// YouTube thumbnail URLs only. New moments can only supply a validated video ID.
function picture(el,m){
 const base='https://i.ytimg.com/vi/'+m.id+'/';
 const thumb=m.thumb||'maxresdefault';
 const fallback=()=>{
   el.onload=el.onerror=null;
   el.classList.remove('sceneStill');
   if(thumb!=='hqdefault')el.src=base+'hqdefault.jpg'
 };
 el.classList.toggle('sceneStill',/^hq[123]$/.test(thumb));
 el.onerror=fallback;
 el.onload=()=>{if(el.naturalWidth<=120)fallback()};
 el.src=base+thumb+'.jpg';
 el.style.objectPosition='50% 50%';
 el.classList.toggle('short',!!m.vertical);
}
