// 대문의 음악(디자인 11판 limone/music.js). 칸마다 다른 곡이고, 칸을 옮기면 앞 곡이 스러지고 새 곡이 피어난다. 다가가기 · 이해하기 · 따라 하기에서는 물러나고 그 영상의 소리가 나온다.
//   곡은 모두 디자인이 새로 지었다(가락과 짜임을 새로 만들고, 북은 CC0 소리 모음, 악기는 MIT 소리 글꼴로 녹음). 출처는 /v51/music/README.md 에 있다.
//   브라우저는 한 번 누르기 전에는 소리를 막는다. 그래서 처음 누르는 순간부터 흐르고, 음악 파일도 그때 받는다. 끄면 이 브라우저가 기억한다(lt72.bgm).
import {DW} from './door-words.js';
const PADS=.25,VOL=.26,BPM={hello:[102,16],easy:[118,32],chan:[88,8],card:[110,16],move:[122,16],trees:[132,16],moment:[120,16],styles:[96,16],'pw-who':[124,8],'pw-cup':[100,8],'pw-laugh':[112,8],'pw-v':[128,8],'pw-past':[90,8],'pw-talk':[116,8],'pw-say':[96,8],'pw-mv':[126,8]},PLAY9={whothis:'pw-who',cup:'pw-cup',laugh:'pw-laugh',v:'pw-v',past:'pw-past',talk:'pw-talk',say:'pw-say',mv:'pw-mv'},songOf=id=>id==='plays'?PLAY9[document.documentElement.dataset.play9]||'pw-who':SONG[id]||'',beatOf=n=>60/BPM[n][0],lenOf=n=>240/BPM[n][0]*BPM[n][1],HUSH=new Set(['who','vip','eye','follow','mine']),SONG={hello:'hello',easy:'easy',chan:'chan',card:'card',move:'move',trees:'trees',moment:'moment',styles:'styles'};
export function music({root,host,free}){
 const saver=!!navigator.connection?.saveData,on=()=>readLocal('bgm')!=='0',world=root.firstElementChild,secs=[...root.querySelectorAll('section')].filter(s=>s.id),kept=new Map;
 let ac=null,out=null,look=null,now='',live=null,t0=0,beat=-1,turn=0;
 const able=()=>navigator.userActivation?.hasBeenActive??true,ok=()=>on()&&!saver&&able()&&!document.hidden&&!host.hidden&&host.isConnected&&free()&&!document.querySelector('dialog[open]');
 const b=document.createElement('button');b.type='button';b.className='bgm9';b.innerHTML='<i></i><i></i><i></i><i></i>';const face=()=>{const v=on();b.classList.toggle('off',!v);b.setAttribute('aria-pressed',v);b.title=DW(v?'bgmOff':'bgmOn');b.setAttribute('aria-label',b.title)};
 b.onclick=e=>{e.stopPropagation();storeLocal('bgm',on()?'0':'1');face();step()};world.append(b);face();
 const ctx=()=>{if(!ac){const A=window.AudioContext||window.webkitAudioContext;if(!A)return null;ac=new A();out=ac.createGain();out.gain.value=VOL;look=ac.createAnalyser();look.fftSize=64;look.smoothingTimeConstant=.7;out.connect(look).connect(ac.destination)}if(ac.state==='suspended')ac.resume().catch(()=>{});return ac};
 const load=n=>{if(!kept.has(n))kept.set(n,fetch('/v51/music/'+n+'.m4a').then(r=>{if(!r.ok)throw new Error(String(r.status));return r.arrayBuffer()}).then(a=>new Promise((y,x)=>ac.decodeAudioData(a,y,x))).catch(()=>{kept.delete(n);return null}));return kept.get(n)};
 const quiet=(s,sec=.7)=>{if(!s)return;const t=ac.currentTime;s.g.gain.cancelScheduledValues(t);s.g.gain.setValueAtTime(s.g.gain.value,t);s.g.gain.linearRampToValueAtTime(0,t+sec);try{s.n.stop(t+sec+.05)}catch{}};
 async function play(name){
  const me=++turn;if(!ctx())return;const buf=await load(name);if(!buf||me!==turn||!ok())return;
  const at=ac.currentTime,go=at+(live?.32:.04),n=ac.createBufferSource(),g=ac.createGain();n.buffer=buf;n.loop=true;n.loopStart=PADS;n.loopEnd=PADS+lenOf(name);g.gain.setValueAtTime(0,at);g.gain.setValueAtTime(0,go);g.gain.linearRampToValueAtTime(1,go+(live?.7:.9));n.connect(g).connect(out);n.start(go,PADS);
  if(live){const old=live;quiet(old,.75)}live={n,g,name};t0=go;beat=-1;
  // 다음 칸의 곡을 미리 받아 둔다
  const i=secs.findIndex(s=>s.id===now);for(const s of secs.slice(i+1,i+3))if(songOf(s.id))load(songOf(s.id));if(now==='plays'){const l=Object.values(PLAY9),k=l.indexOf(name);load(l[(k+1)%l.length])}
 }
 // 단추가 시연 칸(그 안의 재생기)에 걸치면 비켜 준다: 재생기 위에는 아무것도 두지 않는다
 const seat=()=>{const w=b.hidden;if(w){b.style.visibility='hidden';b.hidden=false}const r=b.getBoundingClientRect();if(w){b.hidden=true;b.style.visibility=''}return r},over=()=>{const s=root.getElementById('tour'),q=s?.shadowRoot?.querySelector('.tourStage')?.getBoundingClientRect();if(!q?.width)return false;const r=seat();return r.left<q.right&&r.right>q.left&&r.top<q.bottom&&r.bottom>q.top};
 const where=()=>{const H=host.getBoundingClientRect(),y=H.top+H.height*.45;return secs.find(s=>{const r=s.getBoundingClientRect();return r.height>10&&r.top<=y&&r.bottom>y})?.id||''};
 function step(){
  now=where();b.hidden=HUSH.has(now)||host.hidden||over();const want=ok()&&!HUSH.has(now)&&!(now==='moment'&&document.documentElement.dataset.film9)?songOf(now):'';
  if(!want){if(live){++turn;quiet(live,.6);live=null}return}
  if(live?.name!==want&&step.ask!==want){step.ask=want;play(want).finally(()=>{step.ask=''})}
 }
 // 박자마다: 막대가 뛰고, 첫 화면의 일곱 친구가 차례로 통통
 const bars=[...b.children],kids=[...root.querySelectorAll('#family .buddy')],D=new Uint8Array(32),calm=matchMedia('(prefers-reduced-motion:reduce)');
 (function frame(){requestAnimationFrame(frame);if(!live||!ac||host.hidden)return;look.getByteFrequencyData(D);bars.forEach((x,i)=>{x.style.transform='scaleY('+(.18+Math.min(1,D[[1,4,9,17][i]]/[235,200,170,150][i])*.82).toFixed(2)+')'});
  const k=Math.floor((ac.currentTime-t0)/beatOf(live.name));if(k!==beat&&k>=0){beat=k;if(now==='hello'&&!calm.matches){const f=kids[k%kids.length]?.querySelector('.lemon');f?.animate([{transform:'none'},{transform:'translateY(-9px) scale(1.05,.97)',offset:.35},{transform:'none'}],{duration:Math.min(520,beatOf(live.name)*900),easing:'ease-out',composite:'add'})}}})();
 for(const n of ['pointerup','keydown'])addEventListener(n,()=>setTimeout(step,0),{capture:true,passive:true});host.addEventListener('scroll',()=>{if(!step.w)step.w=setTimeout(()=>{step.w=0;step()},140)},{passive:true});document.addEventListener('visibilitychange',step);setInterval(step,500);
 return {step,get now(){return live?.name||''}}
}
