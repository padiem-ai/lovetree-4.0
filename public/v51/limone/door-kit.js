// 대문의 시연마다 쓰는 것 셋: [다시 보기] · [멈춤] 단추, 멈춤을 아는 시계, 장면이 바뀔 때 나는 소리.
//   소리는 우리가 만든 짧은 음이다(음원 파일이 없다). 다가가기의 [소리 켜기] 와 같은 기억을 쓰고, 브라우저가 허락한 뒤(이 화면을 한 번 누른 뒤)에만 난다.
import {DW} from './door-words.js';
export const loud=()=>readLocal('tourSound')!=='0'&&(navigator.userActivation?.hasBeenActive??true);
let ac=null;const ctx=()=>{try{ac??=new (window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();return ac}catch{return null}};
const tone=(f0,f1,at,len,vol,type='sine')=>{const c=ctx();if(!c)return;const o=c.createOscillator(),g=c.createGain(),t=c.currentTime+at;o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+len*.7);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(g).connect(c.destination);o.start(t);o.stop(t+len+.03)};
const NOTE=[523,587,659,784,880,1047,1175,1319];
export const pop=(n=0)=>{if(!loud()||document.hidden)return;const f=NOTE[n%NOTE.length];tone(f*.62,f*1.25,0,.16,.16);tone(f*2,f*2.5,.05,.1,.045,'triangle')};      // 뿅
export const tick=()=>{if(!loud()||document.hidden)return;tone(1500,1100,0,.035,.05,'square')};      // 글자 톡톡
export const chime=()=>{if(!loud()||document.hidden)return;[0,2,4,5].forEach((k,i)=>tone(NOTE[k],NOTE[k]*1.005,i*.085,.42,.1))};      // 다 됐을 때
const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>',STOP=svg('<path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z" fill="currentColor"/>'),RUN=svg('<path d="M8 5v14l11-7z" fill="currentColor"/>'),AGAIN=svg('<path d="M5 12a7 7 0 1 0 2.300-5.200L5 9M5 4v5h5" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>');
const CSS='.kitC{display:flex;gap:6px}.kitC button{position:relative;display:grid;place-items:center;width:42px;height:42px;padding:0;border:0;border-radius:50%;background:color-mix(in srgb,var(--ink,#fffaf2) 10%,transparent);color:inherit;cursor:pointer}.kitC button:after{content:"";position:absolute;inset:-1px}.kitC button:hover{background:color-mix(in srgb,var(--ink,#fffaf2) 19%,transparent)}.kitC svg{width:19px;height:19px}.kitW{position:relative;width:min(100%,1180px);margin:0 auto}.kitW>.kitC{position:absolute;right:4px;top:-54px}@media(max-width:760px){.kitW>.kitC{position:static;justify-content:center;margin:0 0 10px}}';
// stage: 움직이는 칸. again: 처음부터 다시 돌리는 함수. host: 멈출 때 함께 멈출 움직임들이 있는 곳
export function kit(stage,again,{place=null,host=stage}={}){
 let held=false,lost=0,since=0;const box=document.createElement('div'),st=document.createElement('style');box.className='kitC';st.textContent=CSS;
 const mk=(t,h,f)=>{const b=document.createElement('button');b.type='button';b.innerHTML=h;b.title=t;b.setAttribute('aria-label',t);b.onclick=e=>{e.stopPropagation();f()};box.append(b);return b};
 const clock=()=>performance.now()-lost-(held?performance.now()-since:0),anims=()=>{try{return host.getAnimations({subtree:true})}catch{return []}};
 const hold=v=>{if(held===v)return;if(v)since=performance.now();else lost+=performance.now()-since;held=v;anims().forEach(a=>{try{v?a.playState==='running'&&a.pause():a.playState==='paused'&&a.play()}catch{}});stop.innerHTML=v?RUN:STOP;stop.title=v?DW('go'):DW('stop');stop.setAttribute('aria-label',stop.title)};
 mk(DW('again'),AGAIN,()=>{hold(false);again()});const stop=mk(DW('stop'),STOP,()=>hold(!held));
 if(place)place(box);else{const w=document.createElement('div');w.className='kitW';stage.before(w);w.append(box,stage)}box.append(st);
 return {clock,hold,get held(){return held},nap:async ms=>{const end=clock()+ms;for(;;){const d=end-clock();if(d<=0&&!held)return;await new Promise(r=>setTimeout(r,held?90:Math.min(Math.max(d,4),250)))}}}
}
