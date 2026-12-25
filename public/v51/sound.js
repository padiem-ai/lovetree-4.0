'use strict';
// #3094 묶음 ㄱ: 만지는 소리. 파일을 두지 않고 브라우저가 만든다.
// 처음 누르기 전에는 소리를 내지 않는다. 끄면 이 브라우저가 기억한다.
// 영상 요소는 읽지도 멈추지도 않는다.
const Sound=(()=>{
 const KEY='lt72.fx',SCALE=[523,587,659,784,880,1047,1175,1319,1568,1760];
 let ac=null,master=null,noise=null,dropAt=0,hitAt=0,run=0,armed=false,pass=false;
 const reduced=()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch{return false}};
 const on=()=>{try{const v=localStorage.getItem(KEY);if(v==='off')return false;if(v==='on')return true;return !reduced()}catch{return !reduced()}};
 function wake(){
  if(!armed||!pass&&!on())return false;
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;
  if(!ac){ac=new AC();master=ac.createGain();master.gain.value=.35;master.connect(ac.destination);
   const n=Math.round(ac.sampleRate*.055);noise=ac.createBuffer(1,n,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,2.6)}
  if(ac.state==='suspended')ac.resume().catch(()=>{});
  return ac.state==='running'
 }
 function side(x){const g=ac.createGain();if(x==null||!ac.createStereoPanner){g.connect(master);return g}const p=ac.createStereoPanner();p.pan.value=Math.max(-.7,Math.min(.7,(x/innerWidth-.5)*1.4));g.connect(p).connect(master);return g}
 function tone(from,to,long,loud,type,out,late=0){const t=ac.currentTime+late,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(from,t);o.frequency.exponentialRampToValueAtTime(Math.max(1,to),t+long*.6);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(loud,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+long);o.connect(g).connect(out);o.start(t);o.stop(t+long+.03)}
 const api={
  get on(){return on()},
  get made(){return run},
  get armed(){return armed},
  wake,
  set(v){try{localStorage.setItem(KEY,v?'on':'off')}catch{}if(v){if(armed){wake();setTimeout(()=>api.pop(4),40)}}else if(ac)ac.suspend().catch(()=>{})},
  pop(i=0,x){if(!wake())return;run++;const f=SCALE[Math.abs(i)%SCALE.length];tone(f*.62,f*1.25,.13,.05,'sine',side(x))},
  hit(speed=4,x){const now=performance.now();if(now-hitAt<75||!wake())return;hitAt=now;run++;const f=300+Math.min(360,speed*26);tone(f*1.5,f*.8,.12,.055,'triangle',side(x))},
  drop(speed=6,x){const now=performance.now();if(now-dropAt<90||!wake())return;dropAt=now;run++;const out=side(x),v=Math.min(80,speed);tone(430+v*4,760+v*5,.075,.03,'sine',out);const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain(),t=ac.currentTime;s.buffer=noise;f.type='bandpass';f.frequency.value=1250+v*13;f.Q.value=.72;g.gain.setValueAtTime(.012,t);g.gain.exponentialRampToValueAtTime(.0001,t+.05);s.connect(f).connect(g).connect(out);s.start(t)}
 };
 // 넓은 화면의 축하는 제 소리 단추를 따른다: 여기로 낸 소리만 전체 소리(KEY)를 묻지 않고 난다. 전체 소리의 값은 바꾸지 않는다.
 const own=f=>(...a)=>{pass=true;try{return f(...a)}finally{pass=false}};
 api.cheer={wake:own(wake),pop:own(api.pop),hit:own(api.hit),drop:own(api.drop)};
 for(const k of ['pointerdown','keydown'])addEventListener(k,()=>{armed=true;if(on())wake()},{capture:true,passive:true});
 const shape=$('treeShape');
 if(shape&&typeof MutationObserver==='function'){
  let n=shape.childElementCount;
  new MutationObserver(()=>{const next=shape.childElementCount;if(next>n)api.pop(next);n=next}).observe(shape,{childList:true});
 }
 const wave=e=>{if(!armed||reduced())return;if(e.movementX||e.movementY)api.drop(Math.hypot(e.movementX||0,e.movementY||0),e.clientX)};
 $('treePage')?.addEventListener('pointermove',wave,{passive:true});
 $('cheerSky')?.addEventListener('pointermove',e=>{if(typeof Cheer==='undefined'||!Cheer.wide)wave(e)},{passive:true});      // 넓은 화면의 축하는 제 소리 단추를 따른다(cheer.js)
 return api
})();
