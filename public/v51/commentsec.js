'use strict';
// #3376 댓글의 초 규칙 한 곳. 순간 화면(reel12.js)과 트리 화면(넓은 화면 · 휴대폰)이 함께 쓴다.
// 서버 댓글 칸(sec)에 초가 있으면 그것을, 없으면 옛 댓글의 글 앞 '0:42' 를 읽는다. 글은 초를 떼어 낸 나머지다.
// 한 줄짜리 댓글 칸 앞의 초 칩(디자인 timememo.js 의 chip)도 여기 둔다: 쓰기 시작한 초에 멈추고, 초를 누르면 지금 장면으로 다시 찍고, ✕ 를 누르면 초를 빼고 영상 전체에 단다.
const CommentSec=(()=>{
 const STAMP=/^((?:\d{1,2}:)?\d{1,3}:[0-5]\d)\s+(?=\S)/;
 function timed(text){const s=String(text||''),hit=STAMP.exec(s);if(!hit)return {sec:null,text:s};return {sec:hit[1].split(':').reduce((n,x)=>n*60+Number(x),0),text:s.slice(hit[0].length)}}
 function stamp(sec,text){return (Number.isFinite(sec)&&sec>=0?cutTime(Math.floor(sec))+' ':'')+text}
 function saidOf(r){const raw=r?.sec;return typeof raw==='number'&&Number.isFinite(raw)&&raw>=0?{sec:raw,text:String(r?.text||'')}:timed(r?.text)}
 function secondChip(input,{time,can}){
  const {el,button}=LT,b=button('tcSec','',()=>{all=false;at=nowSec();live();input.focus({preventScroll:true})}),box=el('span','tcBox'),x=button('tcOff','✕',()=>{all=true;at=null;live();input.focus({preventScroll:true})},T('r12_secOff'));box.append(b,x);
  let at=null,all=false,savedPh='';
  const nowSec=()=>Math.round((Number(time())||0)*10)/10,live=()=>{
   if(!box.isConnected)return;const ok=can();box.hidden=!ok;if(!ok)return;box.classList.toggle('all',all);x.hidden=all;
   if(all){const hint=T('r12_secAllPh');if(input.placeholder!==hint){savedPh=input.placeholder;input.placeholder=hint}}else if(savedPh){if(input.placeholder===T('r12_secAllPh'))input.placeholder=savedPh;savedPh=''}
   const s=all?T('r12_secAll'):cutTime(Math.max(0,Math.floor((at??Number(time()))||0)));if(b.textContent!==s){b.textContent=s;b.setAttribute('aria-label',all?T('r12_secAllSay'):T('r12_secAt',{x:s}))}b.classList.toggle('on',!all&&at!=null);
  };
  input.addEventListener('input',()=>{if(!input.value.trim())at=null;else if(!all&&at==null&&can())at=nowSec();live()});
  for(const n of [b,x])n.onpointerdown=e=>e.preventDefault();let beat=0;
  const start=()=>{if(!box.isConnected)return;live();if(!beat)beat=setInterval(()=>{if(!box.isConnected){clearInterval(beat);beat=0;return}live()},200)},stop=()=>{if(beat){clearInterval(beat);beat=0}};
  queueMicrotask(()=>{if(box.isConnected)start()});
  return {el:box,peek:()=>all||!can()?null:at??nowSec(),clear(){at=null;live()},start,stop};
 }
 return {timed,stamp,saidOf,secondChip};
})();
// 칩의 글(여섯 언어). 순간 화면의 reel-words.js 와 같은 열쇠·같은 글이고, 트리 화면에서도 보이게 먼저 얹는다.
{const CODES=['ko','en','ja','es','pt','th'],WORDS={
 r12_secAt:['{x}에 댓글 달기. 누르면 지금 장면으로 다시 찍기','Comment at {x}. Tap to use the current scene','{x} にコメント。押すと今のシーンに変わります','Comentar en {x}. Toca para usar la escena actual','Comentar em {x}. Toque para usar a cena atual','แสดงความเห็นที่ {x} แตะเพื่อใช้ฉากตอนนี้'],
 r12_secOff:['초 빼고 영상 전체에 댓글 달기','Comment on the whole video, without a time','時間なしで動画全体にコメント','Comentar todo el video, sin tiempo','Comentar o vídeo inteiro, sem tempo','แสดงความเห็นทั้งวิดีโอ ไม่ใส่เวลา'],
 r12_secAll:['영상 전체','Whole video','動画全体','Todo el video','Vídeo todo','ทั้งวิดีโอ'],
 r12_secAllPh:['영상 전체에 댓글','Comment on the whole video','動画全体にコメント','Comenta todo el video','Comente o vídeo todo','ความเห็นทั้งวิดีโอ'],
 r12_secAllSay:['영상 전체에 댓글 달기. 누르면 지금 장면에 달아요','Comment on the whole video. Tap to use the current scene','動画全体にコメント。押すと今のシーンにつけます','Comentar todo el video. Toca para usar la escena actual','Comentar o vídeo todo. Toque para usar a cena atual','ความเห็นทั้งวิดีโอ แตะเพื่อใช้ฉากตอนนี้']
},at=Math.max(0,CODES.indexOf(typeof Lang==='object'?Lang.now:'ko'));for(const [key,row] of Object.entries(WORDS))if(typeof LANG==='object'&&LANG[key]===undefined&&row[at])LANG[key]=row[at]}
