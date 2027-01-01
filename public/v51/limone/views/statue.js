import {photo,lemon} from '/v5/limone/views/kit.js';
import {wide as pc,phoneSize,pocket} from './common.js';
import {front,wide,head,title,esc} from './front.js';
// 기억조각상(디자인 v7.3 144번). 원본: 261125선택/62_기억조각상_원형레일전시.html — 자리 계산 render, 감속 tick(88), 굴리기 onWheel(89), 끌기와 놓기의 숫자를 그대로 옮겼다.
// 굴리면 전시장이 옆으로 흐르고, 원형 레일의 점이 따라 돈다. 멈추면 가장 가까운 순간 앞에 선다.
// 5.1: 넘기기(휠 · 끌기 · 레일 점)는 순간만 옮기고 틀지 않는다(TreePage.show). 장면을 눌러야 재생된다.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),accents=['#f0507f','#ffcb2e','#8d79e8','#58b08f','#ff9f43','#57b9d8'],speeds=[.10,.18,.24,.31];
const short=t=>{const a=Array.from(t||'');return a.length>11?a.slice(0,10).join('')+'…':a.join('')};
// 5판(95-13): 썸네일 안의 검은 띠(위아래 · 양옆)와 흰 띠를 잘라 내고 그림만 틀에 채운다. 띠는 작은 캔버스에 그려 가장자리 줄을 읽어 찾는다.
const bars=new Map();
function trim(img){
 const key=img.currentSrc||img.src,put=v=>{if('objectViewBox' in img.style)img.style.objectViewBox=v||''};
 if(!key)return;if(bars.has(key)){put(bars.get(key));return}
 const im=new Image();im.crossOrigin='anonymous';
 im.onload=()=>{let v='';try{
  const W=96,H=Math.max(24,Math.round(96*im.naturalHeight/im.naturalWidth)),c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0,W,H);const d=g.getImageData(0,0,W,H).data;
  const kind=(x,y,dx,dy,n)=>{let k=0,l=0;for(let i=0;i<n;i++){const p=((y+dy*i)*W+x+dx*i)*4,u=(d[p]+d[p+1]+d[p+2])/3;if(u<28)k++;else if(u>234)l++}return k>=n*.97?1:l>=n*.97?2:0};
  const run=(f,max)=>{const a=[0,0,0];let t=f(0);if(!t)return a;let n=0;while(n<max&&f(n)===t)n++;a[t]=n;return a};
  const T=run(i=>kind(0,i,1,0,W),H*.3),B=run(i=>kind(0,H-1-i,1,0,W),H*.3),L=run(i=>kind(i,0,0,1,H),W*.3),R=run(i=>kind(W-1-i,0,0,1,H),W*.3);
  // 검은 띠는 마주 보는 두 쪽에 같이 있을 때만(어두운 장면을 띠로 잘못 보지 않게). 흰 띠는 한쪽만 있어도 자른다.
  const both=(a,b)=>{const m=Math.min(a[1],b[1]);a[1]=b[1]=m>=2?m:0};both(T,B);both(L,R);
  const cut=(a,of)=>{const n=Math.max(a[1],a[2]);return n?((n+1)/of*100).toFixed(1)+'%':'0'};
  if([T,B,L,R].some(a=>a[1]||a[2]))v='inset('+cut(T,H)+' '+cut(R,W)+' '+cut(B,H)+' '+cut(L,W)+')'
 }catch{}bars.set(key,v);put(v)};
 im.src=key
}
export function draw(host,tree,o){const made=front(host,tree,o,'statue',me=>'<div class="ring"></div><i class="station"></i><div class="rail">'+me.items.map((m,i)=>'<button class="stop" data-i="'+i+'" aria-label="'+esc(short(m.label)||String(i+1))+'"><i style="--c:'+(typeof Feel51!=='undefined'?Feel51.theme(m):'#cfc6b4')+'"></i></button>').join('')+'</div><div class="world"></div>'+(o.cast?'<div class="live"><div class="slot"></div></div>'+head:'')+(pocket(me.opt.mode)?'<div class="stFeed" data-feed></div>':'')+'<div class="ground">'+[4,3,2,1].map(k=>'<i class="t'+k+'"></i>').join('')+'</div>',me=>{
 const {area,items,n,live}=me,max=n-1,world=area.querySelector('.world'),ring=area.querySelector('.ring'),station=area.querySelector('.station'),stops=[...area.querySelectorAll('.stop')],lands=[...area.querySelectorAll('.ground i')],scenes=new Map(),calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches,cast=()=>host.cast;
 let phase=me.at,target=me.at,velocity=0,cur=me.at,drag=null,last=0,raf=0,snap=0,pausedHere=false,M={};
 // 넘기기만 한다: 순간만 옮기고 재생기는 틀지 않는다(장면을 누르면 재생).
 const nav=i=>{i=clamp(Math.round(i),0,max);if(i===cur)return;if(typeof TreePage==='object'&&TreePage&&TreePage.tree&&TreePage.show)TreePage.show(items[i].momentKey);else me.opt.onPick?.(i)};
 // 휴대폰의 트리 화면(디자인 11판): 유리 덮개와 나무 받침 안에 순간이 서고, 아래에 메모 종이가 붙는다. 재생기도 같은 자리에 앉는다
 const pk=()=>M.phone&&pocket(me.opt.mode),mineNow=()=>!!TreePage.tree?.mine&&!TreePage.tree.mix,under=m=>String(m.memo||'').trim()||mineNow();
 const paper=(m,i)=>{const t=String(m.memo||'').trim()||(mineNow()?T('pt_write'):TreePage.tree?.moments[i]?.comments?'':T('pt_firstTalk'));return t?'<button type="button" class="note memo'+(String(m.memo||'').trim()?'':' none')+'"><b>'+esc(t)+'</b></button>':''};
 function size(m){if(pk()){const {W,H}=M,up=!!m.vertical,top=up?98:146,room=H-top-(under(m)?146:112),h=up?Math.max(200,Math.min(room,(W-24)*16/9)):Math.max(200,(W-32)*9/16);return {h,w:up?Math.max(200,h*9/16):Math.min(W,h*16/9),top}}
  const {W,H}=M,full=me.opt.mode==='full',small=full&&H<480,top=small?Math.max(46,H*.16):Math.max(M.phone?58:70,H*(M.phone?.14:.13)),room=H-top-(M.phone?150:48);
  // 5.1 전체 보기는 캔버스가 낮아도 장면과 이름표가 함께 들어오게 줄인다.
  if(small){const edge=phoneSize(H)?4:24,h=Math.max(80,Math.min(H-top-56,m.vertical?(W-24)*16/9:(W-edge)*9/16));      // 폭 360 에서도 재생기가 200px 아래로 줄지 않게 휴대폰은 가장자리를 4px 만 남긴다
    return {h,w:m.vertical?h*9/16:Math.min(W-Math.min(edge,16),h*16/9),top}}
  // 6판(95-13 ② 추천 A 확인): 아치 액자는 영상 비율과 상관없이 3:4(240×320 비율), 위는 반원. 그림은 틀에 채운다.
  if(M.arch){const h=Math.max(200,Math.min(room,M.phone?(W-40)*4/3:460)),w=h*.75;return {h,w,top}}
  if(M.round&&M.design){const d=Math.max(110,Math.min(W*.66,H-top-(M.phone?84:92)));return {h:d,w:d,top}}      // 디자인 v7.12
   if(M.round){const g=M.ground??84,d=Math.max(96,Math.min(W*.66,H-top-(M.phone?Math.max(98,g+54):92)));return {h:d,w:d,top}}
  const h=m.vertical?Math.max(200,Math.min(room,W*16/9)):Math.max(200,Math.min(room,(M.phone?W*.92:W*.56)*9/16));return {h,w:m.vertical?Math.max(200,h*9/16):Math.min(W,h*16/9),top}}
 function measure(){
  area.classList.remove('arch');      // 7차(100번 3-6): [아치 액자] 를 뺐다      // 5판: ② 흑백 아치 액자
  const W=area.clientWidth,H=area.clientHeight,phone=W<=560,stationY=phone?24:30,R=phone?Math.max(286,W*.76):Math.max(690,W*.62),design=pc()||phoneSize(H),ground=phone?design?84:Math.min(84,Math.max(30,H*.2)):30;
  M={round:me.opt.mode!=='full',design,arch:area.classList.contains('arch'),W,H,phone,R,ground,cx:W/2,cy:stationY-R,step:phone?.30:.225,space:me.opt.mode!=='full'?W*.8:phone?W*.72:Math.min(W*.385,720)};area.classList.toggle('round',M.round);
  area.style.setProperty('--ground',(pk()?44:ground)+'px');
  ring.style.cssText='width:'+R*2+'px;height:'+R*2+'px;left:'+(M.cx-R)+'px;top:'+(M.cy-R)+'px';station.style.cssText='left:'+M.cx+'px;top:'+stationY+'px'
 }
 const make=(m,i)=>{const el=document.createElement('div');el.className='scene';el.dataset.pick=i;el.style.setProperty('--a',accents[i%6]);
  el.innerHTML='<strong class="ghost">'+esc(short(m.label).replace('…',''))+'</strong>'+(pk()?'<div class="dome"><i data-n="'+(i+1)+'"></i></div>':'')+'<div class="film'+(pk()&&m.vertical?' up':'')+'">'+photo(m,true)+'</div><div class="plinth"></div><div class="figure">'+lemon((tree.characterId+i)%6||0)+'</div>'+(pk()&&TreePage.tree?paper(m,i):'<div class="note"><i></i><b>'+esc(m.label||'')+'</b></div>');const nt=el.querySelector('.note.memo');if(nt)nt.onclick=()=>{if(i!==cur)me.pick(i);else host.write?.()};const im=el.querySelector('.film img');if(im){im.addEventListener('load',()=>trim(im));if(im.complete&&im.naturalWidth)trim(im)}return el};
 function render(){
  const {W,R,cx,cy,step,space,H}=M,near=clamp(Math.round(phase),0,max);
  stops.forEach((s,i)=>{const a=Math.PI/2+(phase-i)*step,d=Math.abs(i-phase),vis=clamp(1-d*.18,0,1);s.style.transform='translate3d('+(cx+R*Math.cos(a))+'px,'+(cy+R*Math.sin(a))+'px,0) translate(-50%,-12px)';s.style.opacity=vis;s.style.visibility=vis?'visible':'hidden';s.classList.toggle('active',d<.24)});
  for(let i=Math.max(0,near-2);i<=Math.min(max,near+2);i++)if(!scenes.has(i)){const el=make(items[i],i);scenes.set(i,el);world.append(el);place(el,items[i])}
  for(const [i,el] of scenes){const d=i-phase,ad=Math.abs(d);if(ad>3){el.remove();scenes.delete(i);continue}
   el.style.transform='translate3d('+d*space+'px,0,0) scale('+(M.round?clamp(1-ad*.3,.5,1):clamp(1-ad*.5,.36,1))+')';el.style.setProperty('--r',Math.min(1,ad).toFixed(3));el.style.opacity=M.round?clamp(1-ad*.6,.1,1):clamp(1-ad*.22,.3,1);el.style.zIndex=10-Math.round(ad*2);el.classList.toggle('active',ad<.24);el.setAttribute('aria-pressed',i===cur)}
  if(live&&!cast()?.grown)live.style.transform='translate3d('+(cur-phase)*space+'px,0,0)';
  lands.forEach((t,i)=>t.style.transform='translate3d('+-(phase*W*speeds[i]%(W*1.2))+'px,0,0)')
 }
 function place(el,m){const s=size(m),f=el.querySelector('.film');f.style.cssText='width:'+s.w+'px;height:'+s.h+'px;top:'+s.top+'px';el.style.setProperty('--w',s.w+'px');el.style.setProperty('--h',s.h+'px');el.style.setProperty('--t',s.top+'px');el.style.setProperty('--b',s.top+s.h+'px')}
 // 손으로 잠깐 멈춘 것만 다시 튼다. 다른 순간으로 고르는 도중에는 앞 영상을 다시 틀지 않는다.
 const off=()=>{if(!me.moving){pausedHere=true;me.leave();me.opt.onMove?.(false)}};
 function settle(){
  phase=target;velocity=0;render();const i=clamp(Math.round(target),0,max);
  if(i!==cur){nav(i);return}
  if(me.moving){me.land();if(pausedHere){pausedHere=false;me.opt.onMove?.(true)}}
 }
 function tick(now){
  raf=0;const dt=Math.min(2.5,(now-last)/16.667||1);last=now;if(!area.isConnected)return;
  if(!drag){
   const delta=target-phase;
   if(pk()&&window.Motion?.calm){velocity=0;phase=target}else if(calm()){velocity=0;phase+=delta*Math.min(1,.32*dt)}else{velocity+=delta*.075*dt;velocity*=.80**dt;velocity=clamp(velocity,-.16,.16);phase+=velocity*dt}
   phase=clamp(phase,0,max);if(phase<=0&&velocity<0||phase>=max&&velocity>0)velocity*=.2;
   if(Math.abs(target-phase)<.0025&&Math.abs(velocity)<.002&&target===Math.round(target)){settle();return}
  }
  render();run()
 }
 const run=()=>{if(!raf){raf=requestAnimationFrame(tick)}},wake=()=>{if(!raf){last=performance.now();run()}};
 const rest=ms=>{clearTimeout(snap);snap=setTimeout(()=>{target=clamp(Math.round(target),0,max);wake()},calm()?70:ms)};
 area.addEventListener('wheel',e=>{
  if(n<2)return;e.preventDefault();if(cast()?.grown)return;
  const raw=Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX,inc=clamp(raw*(M.phone?.0018:.0023),-.42,.42);
  off();target=clamp(target+inc,0,max);velocity+=inc*.22;rest(175);wake()
 },{passive:false});
 area.addEventListener('pointerdown',e=>{if(cast()?.grown){if(!e.target.closest('.growTop,.live,.turns'))cast().grow(false);return}if(e.button||e.target.closest('.stop,.note.memo'))return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.clientX,at:performance.now(),moved:false};velocity=0;clearTimeout(snap);area.classList.add('dragging');try{area.setPointerCapture(e.pointerId)}catch{}});
 area.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=9)return;
  if(!drag.moved){drag.moved=true;drag.last=e.clientX;off()}
  const now=performance.now(),dp=-(e.clientX-drag.last)/M.space;target=clamp(target+dp,0,max);phase=target;velocity=clamp(dp*(16.667/Math.max(8,now-drag.at)),-.15,.15);drag.last=e.clientX;drag.at=now;render()
 });
 const end=e=>{
  if(!drag||e.pointerId!==drag.id)return;const {moved}=drag;drag=null;area.classList.remove('dragging');
  if(moved){target=clamp(target+velocity*1.8,0,max);rest(125);wake();return}
  if(e.type!=='pointerup')return;const el=host.getRootNode().elementsFromPoint(e.clientX,e.clientY).map(x=>x.closest?.('.scene')).find(Boolean);if(!el)return;
  const i=+el.dataset.pick;if(i!==cur)me.pick(i);else if(pk()){if(!TreePage.playing)me.opt.onPick(i)}else if(cast())cast().grow(true);else me.opt.onPick(i)
 };
 area.addEventListener('pointerup',end);area.addEventListener('pointercancel',end);
 stops.forEach((s,i)=>s.onclick=()=>nav(i));
 measure();
 return {
  go(i,now){cur=i;pausedHere=false;me.leave();target=i;title(area,items[i]);this.seat(live);if(now||Math.abs(phase-i)<.003){phase=i;velocity=0;render();me.land();return}wake()},
  fit(){measure();for(const [i,el] of scenes)place(el,items[i]);render();this.seat(live)},
  drop(){cancelAnimationFrame(raf);clearTimeout(snap)},
  seat(el){
   // 메모 종이의 키와 그 아래로 댓글이 흐르는 자리
   const fd=area.querySelector('.stFeed'),m0=items[cur];if(fd&&m0){const q=size(m0),nt=scenes.get(cur)?.querySelector('.note.memo');if(nt){nt.style.height='';if(!m0.vertical){const room=M.H-q.top-q.h-46-40,talk=TreePage.tree?.moments[cur]?.comments||mineNow(),h=Math.max(56,Math.round(talk?Math.min(room*.42,nt.offsetHeight+34):room));nt.style.height=h+'px';nt.firstElementChild.style.webkitLineClamp=String(Math.max(1,Math.floor((h-24)/25)))}}
    const y=q.top+q.h+50+(nt?nt.offsetHeight+10:0);fd.style.cssText='left:'+(m0.vertical&&!nt?72:14)+'px;right:14px;top:'+y+'px;height:'+Math.max(0,M.H-y-(m0.vertical?14:34))+'px'}
   if(!el)return;const m=items[cur],s=cast()?.grown?wide(area,m):size(m);el.style.cssText='left:'+(M.W-s.w)/2+'px;top:'+s.top+'px;width:'+s.w+'px;height:'+s.h+'px'}
 }
});
 // 디자인 v7.12: 전체 보기를 열면 가운데 그림에서 바로 소리 없이 돈다(앞서 소리를 켰어도 저절로 시작할 때는 소리 없이: play 의 둘째 값). 움직임 줄이기 · 데이터 절약에서는 누를 때까지 기다린다.
 if(made&&o.cast&&!pocket(o.mode)&&(pc()||phoneSize(made.area.clientHeight))&&TreePage.tree&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&!navigator.connection?.saveData&&!matchMedia('(prefers-reduced-data: reduce)').matches)setTimeout(()=>{const m=TreePage.tree&&TreePage.now;if(m&&made.area.isConnected&&host.cast&&!TreePage.playing&&!m.out)TreePage.play(m.momentKey,true)},420)
}
