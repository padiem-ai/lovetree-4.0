import {esc,lemon,photo} from './kit.js';
import {mount} from './common.js';
// #3000 묶음 C: 기억조각상(2판 views/statue.js · 원본 62 의 원형 레일과 땅). 굴리거나 끌면 전시장이 옆으로 흐르고,
// 멈춘 자리의 순간이 앞에 선다. 바닥 띠는 굴러가는 만큼 함께 흐른다.
const accents=['#f0507f','#ffcb2e','#8d79e8','#58b08f','#ff9f43','#57b9d8'],speeds=[.10,.18,.24,.31];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const short=t=>{const a=Array.from(t||'');return a.length>11?a.slice(0,10).join('')+'…':a.join('')};
export function draw(host,tree,o){mount(host,tree,o,'statue',({rows,start,selected,mascot,items,n,slip})=>{
 const stops=rows.map((m,i)=>{const k=start+i;return '<button type="button" class="stop'+(k===selected?' active':'')+'" data-i="'+k+'" aria-label="'+esc(m.label||T('nthMoment',k+1))+'" aria-pressed="'+(k===selected)+'"><i></i><span>'+esc(short(m.label)||String(k+1))+'</span></button>'}).join('');
 const scenes=rows.map((m,i)=>{const k=start+i;return '<div class="scene'+(k===selected?' active':'')+'" data-pick="'+k+'" style="--a:'+accents[k%6]+'"><strong class="ghost">'+esc(short(m.label).replace('…',''))+'</strong><div class="film">'+photo(m,true)+'</div><div class="plinth"></div><div class="figure">'+lemon((tree.characterId+i)%6||0)+'</div><div class="note"><i></i><b>'+esc(m.label||'')+'</b></div>'+(slip(m)||'')+'</div>'}).join('');
 return '<div class="ring"></div><i class="station"></i><div class="rail">'+stops+'</div><div class="world">'+scenes+'</div><div class="ground">'+[4,3,2,1].map(k=>'<i class="t'+k+'"></i>').join('')+'</div>'
},({host:shape,start})=>{
 const area=shape.querySelector('.canvas'),ring=area.querySelector('.ring'),station=area.querySelector('.station'),world=area.querySelector('.world'),stops=[...area.querySelectorAll('.stop')],scenes=[...area.querySelectorAll('.scene')],lands=[...area.querySelectorAll('.ground i')];
 let phase=o.selected-start,target=phase,raf=0,last=0,drag=null,pos=null;
 function measure(){
  const W=area.clientWidth,H=area.clientHeight,phone=W<=560,stationY=phone?24:34,R=phone?Math.max(260,W*.78):Math.max(460,W*.6);
  pos={W,H,phone,R,cx:W/2,cy:stationY-R,step:phone?.30:.225,space:phone?W*.88:Math.min(W*.82,1180)};
  ring.style.cssText='width:'+R*2+'px;height:'+R*2+'px;left:'+(pos.cx-R)+'px;top:'+(pos.cy-R)+'px';station.style.cssText='left:'+pos.cx+'px;top:'+stationY+'px'
 }
 function render(){
  if(!pos)return;const {W,R,cx,cy,step,space}=pos;measure();
  stops.forEach((s,i)=>{const a=Math.PI/2+(phase-i)*pos.step,d=Math.abs(i-phase),vis=clamp(1-d*.18,0,1);s.style.transform='translate3d('+(cx+R*Math.cos(a))+'px,'+(cy+R*Math.sin(a))+'px,0) translate(-50%,-12px)';s.style.opacity=vis;s.style.visibility=vis&&d<1.5?'visible':'hidden';/* #3029: 무대 밖으로 벗어난 이름표(겹침·잘림)는 숨긴다 */s.classList.toggle('active',d<.24)});
  scenes.forEach((el,i)=>{const d=i-phase,ad=Math.abs(d);el.style.transform='translate3d('+(d*pos.space)+'px,0,0) scale('+clamp(1-ad*.035,.925,1)+')';el.style.opacity=clamp(1-ad*.48,.12,1);el.style.zIndex=String(10-Math.round(ad*2));el.classList.toggle('active',ad<.24);el.classList.toggle('far',ad>2.6);el.setAttribute('aria-pressed',i===o.selected-start)});
  lands.forEach((t,i)=>t.style.transform='translate3d('+(-(phase*W*speeds[i]%(W*1.2)))+'px,0,0)')
 }
 const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const wake=()=>{if(raf)return;last=performance.now();const tick=now=>{raf=0;if(!area.isConnected)return;const dt=Math.min(2.5,(now-last)/16.667||1);last=now;
   if(!drag){const delta=target-phase;phase+=calm?delta*Math.min(1,.32*dt):delta*.16*dt;phase=clamp(phase,0,Math.max(0,scenes.length-1));
    if(Math.abs(target-phase)<.003&&Math.abs(target-Math.round(target))<.003){phase=target=Math.round(target);render();return}}
   render();raf=requestAnimationFrame(tick)};raf=requestAnimationFrame(tick)};
 const pickPhase=i=>{target=i;wake()};
 area.addEventListener('wheel',e=>{if(scenes.length<2)return;e.preventDefault();const inc=clamp((Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX)*(pos?.phone?.0018:.0023),-.42,.42);target=clamp(target+inc,0,Math.max(0,scenes.length-1));wake()},{passive:false});
 area.addEventListener('pointerdown',e=>{if(e.button||e.target.closest('.stop,.slip'))return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastT:performance.now(),moved:false,at:phase};try{area.setPointerCapture(e.pointerId)}catch{}});
 area.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x;if(!drag.moved&&Math.abs(dx)<=9)return;drag.moved=true;
  const now=performance.now(),dp=-(e.clientX-drag.lastX)/pos.space;drag.lastX=e.clientX;drag.lastT=now;target=clamp(target+dp,0,Math.max(0,scenes.length-1));phase=target;render()});
 const end=e=>{if(!drag||e.pointerId!==drag.id)return;const {moved}=drag;drag=null;if(moved){target=Math.round(target);wake();return}if(e.type!=='pointerup')return;
  const hit=(e.target.closest?.('.scene')||null);const i=hit?+hit.dataset.pick-start:(e.target.closest?.('.stop')?+e.target.closest('.stop').dataset.i-start:-1);if(i>=0)o.onPick(start+i)};
 area.addEventListener('pointerup',end);area.addEventListener('pointercancel',end);
 stops.forEach(s=>s.onclick=e=>{e.stopPropagation();const i=+s.dataset.i;o.onPick(i)});
 measure();render();host.again=()=>{measure();render()};
 return {when:()=>{},lit:()=>{},grow:()=>{}}
})}
