import {photo,esc} from '/v5/limone/views/kit.js';
import {lemon} from '../pals51.js';
import {wide,phoneSmall,pocket} from './common.js';
// 영상 벽(디자인 v7.3 144번 · 7차 100번 3-7): 원본 261125선택/12-3 리빙미디어스피어 버전3-84개.html 의 둥근 구 — 떠다니는 카드, 끌어서 돌리기.
// 움직임 숫자는 원본 그대로: 끌기 yaw += dx*.008 · pitch -= dy*.006(±1.2) · 놓은 뒤 관성 dx*.0017/dy*.0013 에 *.94 감쇠 · 따라가기 .075 ·
// 가만히 돌기 .00003*24 · 자리 vector(황금각 + i*.031) · 반지름 흔들림 .82+((i*17)%9)*.035 · 카메라 2.25r · 깊이 투명 72 · 흐림 (1-d)*1.45-.25 · 기울기 ((i*29)%24-12)+sin(frame*.004+i)*1.8 · 고른 카드 1.16배.
// 칸 크기만 이 모양 칸에 맞춰 줄였다(원본은 화면 전체). 카드 = 순간 썸네일, 89개까지(원본 개수). 가운데(고른) 카드가 재생된다: [전체 보기]에서는 그 카드 안에서 소리 없이(재생기는 하나).
// 5.1: 움직임 줄이기 · 데이터 절약에서는 끌어 멈춘 자리(자동 선택)도 틀지 않는다. 화면 밖이거나 창이 열려 있으면 멈춘다.
const MOST=89,DEPTH=72;
const autoOff=()=>{try{return (typeof reduced==='function'&&reduced())||!!navigator.connection?.saveData||matchMedia('(prefers-reduced-data: reduce)').matches}catch{return false}};
// 10차(103번 7): 원본 12-2 의 조절(Canvas · Card size · Diameter · Idle motion)을 단순하게 — 바탕 넷 · 카드 간격 · 도는 속도 · 퍼짐. 고른 값은 이 컴퓨터에 기억
const BGS=[['bgNight','radial-gradient(ellipse at top,#585b71,#1a1924 85%)'],['bgLight','radial-gradient(circle at 50% 45%,#ffffff,#eeece7 70%)'],['bgSky','radial-gradient(circle at 50% 40%,#f4f9ff,#d6e6f5 75%)'],['bgSand','radial-gradient(circle at 50% 40%,#fbf6ec,#e9dcc4 75%)'],['bgRose','radial-gradient(circle at 50% 40%,#fff1f4,#ffc9d6 78%)'],['bgMint','radial-gradient(circle at 50% 40%,#f3fff8,#c3e9d5 78%)'],['bgPlum','radial-gradient(ellipse at 50% 20%,#5a3152,#1d101a 80%)'],['bgSea','radial-gradient(ellipse at 50% 20%,#17475c,#07161f 80%)']],DARK=[0,6,7],BIG=28;      // BIG: 전체 화면에서 처음에 떠 있는 카드 수(순간이 적으면 같은 순간이 여러 번 돈다)
const nameBg=k=>T(k);
const SET=(()=>{let v={};try{v=JSON.parse(localStorage.getItem('lt.wallSet')||'{}')}catch{}return {bg:0,sbg:2,size:100,speed:24,spread:100,count:BIG,shape:0,corner:7,lit:100,...v}})();
const keepSet=()=>{try{localStorage.setItem('lt.wallSet',JSON.stringify(SET))}catch{}};
export function draw(host,tree,o){
 const items=tree.items,n=items.length,sel=Math.max(0,Math.min(n-1,o.selected||0)),cast=!!o.cast&&!pocket(o.mode);      // 휴대폰의 트리 화면에서는 재생기가 벽 밖의 카드에 있다(pocket51.js)
 const start=n>MOST?Math.min(n-MOST,Math.floor(sel/MOST)*MOST):0,full=o.mode==='full',base=Math.min(MOST,n),pk=pocket(o.mode),LITE=pk||!!window.Motion?.phone,count=pk?Math.min(base,n>MOST?30:Math.max(18,Math.min(24,base)))||base:full?Math.max(base,Math.min(MOST,SET.count)):base;      // LITE: 휴대폰은 가볍게 그린다(디자인 11판 wall.js). 휴대폰은 11판의 가벼운 배치를 쓴다. 같은 순간을 되풀이하지 않는다
 const pcw=wide(),bar=pcw||pk,sign=[tree.key||tree.title,n,items.map(m=>m.momentKey).join(),o.mode,cast,start,count,pcw,pk].join('|');      // pcw: 폭 761px 이상(디자인 v7.12) — [배경 · 모양] · [한눈에 보기] · [화면 가득]. 휴대폰의 트리 화면(pk)에는 앞의 둘(디자인 11판)
 const live=host._wall;if(live&&live.sign===sign&&live.alive()){live.opt=o;live.pick(sel);return}
 live?.stop();
 host.className='shape wall sphereWall '+(o.mode||'small')+(cast?' cast':'')+(o.onLook?' can':'')+(pk?' pocketWall':'');
 host.innerHTML='<div class="canvas"><div class="stage"><div class="sphere">'+Array.from({length:count},(_,k)=>{const i=start+k%base,m=items[i];return '<button class="node'+(m.vertical?' tall':'')+'" data-i="'+i+'" aria-label="'+esc(m.label||T('nthMoment',i+1))+'"><span class="media">'+photo(m)+'</span></button>'}).join('')+'</div></div><div class="stuck">'+lemon(tree.characterId||0)+'</div></div>';
 const area=host.querySelector('.canvas'),stage=host.querySelector('.stage'),nodes=[...host.querySelectorAll('.node')].map((el,k)=>({el,k,i:start+k%base,depth:0}));
 const vector=(i,c)=>{const golden=Math.PI*(3-Math.sqrt(5)),y=1-(i/Math.max(1,c-1))*2,ring=Math.sqrt(Math.max(0,1-y*y)),theta=golden*i+i*.031;return {x:Math.cos(theta)*ring,y,z:Math.sin(theta)*ring}};
 const keep=tree.wallSphere||={yaw:-.15,pitch:.04};
 let yaw=keep.yaw,pitch=keep.pitch,flatK=0,targetYaw=yaw,targetPitch=pitch,idle=0,selected=-1,hovered=false,dragging=false,moved=false,pid=null,sx0=0,sy0=0,lx=0,ly=0,vX=0,vY=0,down=-1,frame=0,raf=0,dead=false,settle=0,pausedByMe=false,boxOpen=false,fallback=false,shiftCx=null,tuneDirty=true,cardAt='';
 const slot=document.createElement('div');slot.className='slot';
 // 조절 칸(처음엔 닫힘): ⚙ 를 누르면 열린다
 const tune=document.createElement('div');tune.className='wallTune';tune.innerHTML=(bar?'<span class="wtRow"><button type="button" class="wtOpen">'+T('wallLook')+'</button><button type="button" class="wtFlat"></button>'+(pcw&&full&&document.fullscreenEnabled?'<button type="button" class="wtFill">'+T('wallFill')+'</button>':'')+'</span>':'<button type="button" class="wtOpen" aria-label="'+T('wallTune')+'">⚙</button>')+'<button type="button" class="wtPal">'+lemon(tree.characterId||0)+'<b>'+T('wallTry')+'</b></button><div class="wtBox" hidden><div class="wtBgs">'+BGS.map(([k,bg],i)=>'<button type="button" data-bg="'+i+'" aria-label="'+nameBg(k)+'" title="'+nameBg(k)+'" style="--sw:'+bg+'"></button>').join('')+'</div>'
  +[['size',T('wallGap'),60,140],['speed',T('wallSpeed'),0,100],['spread',T('wallSpread'),70,130]].map(([k,l,a,b])=>'<label><span>'+l+'</span><input type="range" data-k="'+k+'" min="'+a+'" max="'+b+'" value="'+SET[k]+'"></label>').join('').replace(/^/,'<div class="wtFull" style="display:'+(full?'grid':'none')+';gap:8px">')+[['count',T('wallCount'),Math.min(base,16),MOST],['corner',T('wallCorner'),0,60],['lit',T('wallLit'),60,130]].map(([k,l,a,b])=>'<label><span>'+l+'</span><input type="range" data-k="'+k+'" min="'+a+'" max="'+b+'" value="'+SET[k]+'"></label>').join('')+'<div class="wtShapes">'+[T('wallShapeLand'),T('wallShapeSquare'),T('wallShapeTall')].map((t,i)=>'<button type="button" data-shape="'+i+'">'+t+'</button>').join('')+'</div></div></div>';
 const openBtn=tune.querySelector('.wtOpen'),palEl=tune.querySelector('.wtPal'),boxEl=tune.querySelector('.wtBox');
 area.append(tune);const bgKey=full?'bg':'sbg';const paintBg=()=>{area.style.background=BGS[SET[bgKey]]?.[1]||'';area.classList.toggle('wallLight',!DARK.includes(SET[bgKey]));area.style.setProperty('--corner',(full?SET.corner:7)+'px');area.style.setProperty('--lit',full?SET.lit/100:1);tune.querySelectorAll('[data-shape]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.shape===SET.shape));tune.querySelectorAll('[data-bg]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.bg===SET[bgKey]))};paintBg();
 tune.addEventListener('pointerdown',e=>e.stopPropagation());tune.addEventListener('wheel',e=>e.stopPropagation());
 {const pal=palEl,say=t=>{pal.lastElementChild.textContent=t;if(typeof Pal!=='undefined')Pal.say(t)},told=()=>{try{return localStorage.getItem('lt.wallTold')==='1'}catch{return false}},flip=e=>{e.stopPropagation();boxEl.hidden=!boxEl.hidden;boxOpen=!boxEl.hidden;if(boxOpen){try{localStorage.setItem('lt.wallTold','1')}catch{}say(T('wallColor'))}tuneDirty=true;placeTune()};const lines=String(T('wallLines')).split('|');let k=0;pal.onclick=e=>{if(!told()&&boxEl.hidden){flip(e);return}e.stopPropagation();say(lines[k++%lines.length])};openBtn.onclick=bar?e=>{tune.classList.remove('hint');flip(e)}:flip;
  if(pk)area.addEventListener('pointerdown',()=>{if(boxEl.hidden)return;boxEl.hidden=true;boxOpen=false;tuneDirty=true});
  if(bar){
   if(!told()){tune.classList.add('hint');setTimeout(()=>{if(pk&&area.isConnected&&!told()){pal.lastElementChild.textContent=T('wallHint');tuneDirty=true;return}if(area.isConnected&&!told()&&full&&typeof Pal!=='undefined'&&Pal.layer?.isConnected&&!Pal.layer.hidden){try{localStorage.setItem('lt.wallTold','1')}catch{}Pal.say(T('wallHint'))}},1800)}
   const b=tune.querySelector('.wtFlat'),mark=()=>{b.textContent=T(host.wallFlat?'wallRound':'seeItAll');b.setAttribute('aria-pressed',!!host.wallFlat)};b.onclick=e=>{e.stopPropagation();host.wallFlat=!host.wallFlat;mark()};mark();
   const f=tune.querySelector('.wtFill');if(f)f.onclick=e=>{e.stopPropagation();if(document.fullscreenElement)document.exitFullscreen();else area.requestFullscreen().catch(()=>{})}
  }
  tune.querySelectorAll('input').forEach(r=>r.addEventListener('input',()=>{const q={size:'wallSayGap',speed:'wallSaySpeed',spread:'wallSaySpread'}[r.dataset.k];if(q)say(T(q))}));tune.querySelectorAll('[data-bg]').forEach(b=>b.addEventListener('click',()=>say(T('wallSayDrag'))))}
 tune.querySelectorAll('[data-bg]').forEach(b=>b.onclick=e=>{e.stopPropagation();SET[bgKey]=+b.dataset.bg;keepSet();paintBg()});
 tune.querySelectorAll('[data-shape]').forEach(b=>b.onclick=e=>{e.stopPropagation();SET.shape=+b.dataset.shape;keepSet();paintBg();tuneDirty=true});
 tune.querySelectorAll('input').forEach(r=>r.oninput=()=>{SET[r.dataset.k]=+r.value;keepSet();paintBg();if(r.dataset.k==='count'){clearTimeout(host.wallLater);const wasOpen=!boxEl.hidden;host.wallLater=setTimeout(()=>{if(wasOpen)host.wallOpen=true;if(typeof TreePage==='object'&&TreePage&&TreePage.tree&&TreePage.repaint)TreePage.repaint();else draw(host,tree,me.opt)},260)}});
 if(host.wallOpen){host.wallOpen=false;boxEl.hidden=false;boxOpen=true;tuneDirty=true}
 // 화면 밖이거나 창이 열려 있으면 멈추고, 돌아오면 우리가 멈춘 것만 다시 튼다.
 function watch(){
  if(dead||pocket(o.mode)||!area.isConnected||document.querySelector('#bigPop:not([hidden])'))return;      // #791: 가운데 작은 창의 재생기는 이 벽의 것이 아니다
  let blocked=!!document.hidden||!!document.querySelector('dialog[open],#bigPop:not([hidden]),#shapeMenu:not([hidden]),#momentMenu:not([hidden]),#atMenu:not([hidden])');
  if(!blocked){try{blocked=!!(typeof Arcade!=='undefined'&&Arcade&&Arcade.on)||!!(typeof Composer!=='undefined'&&Composer&&Composer.on)}catch{}}
  if(!blocked&&cast){const r=slot.getBoundingClientRect();blocked=!(r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth)}
  const playing=typeof TreePage==='object'&&TreePage&&TreePage.playing;
  if(blocked){if(playing){pausedByMe=true;TreePage.rest()}}
  else if(pausedByMe){pausedByMe=false;TreePage.resume()}
 }
 document.addEventListener('visibilitychange',watch);
 // 조절 칸·단추·안내 친구는 재생기(고른 카드)와 겹치지 않는 자리에 둔다. 자리가 없으면 재생기를 잠시 거두고 그림(썸네일)만 보인다.
 function placeTune(){
  if(dead||!area.isConnected)return;
  const W=area.clientWidth,H=area.clientHeight;if(!W||!H)return;
  const cr=area.getBoundingClientRect(),rel=el=>{const r=el.getBoundingClientRect();return {l:r.left-cr.left,t:r.top-cr.top,r:r.right-cr.left,b:r.bottom-cr.top,w:r.width,h:r.height}},hit=(a,b)=>!!a&&!!b&&Math.min(a.r,b.r)-Math.max(a.l,b.l)>.5&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>.5;
  const selEl=area.querySelector('.node.selected .media'),now=selEl?rel(selEl):null,isTight=full&&cast&&H<480;
  // 폭 760px 이하에서도 고른 카드는 가운데로 돌아오는 중일 수 있다: 재생기가 앉는 카드는 지금 자리와 멈출 자리를 함께 비킨다
  const cy0=isTight?H*.6:H*.5,sel=now&&cast&&!pcw?{l:Math.min(now.l,W/2-now.w/2),t:Math.min(now.t,cy0-now.h/2),r:Math.max(now.r,W/2+now.w/2),b:Math.max(now.b,cy0+now.h/2)}:now;
  // ⚙ 단추: 재생기와 겹치지 않는 모서리
  const gs=44,gc=[[10,10],[W-10-gs,10],[10,H-10-gs],[W-10-gs,H-10-gs],[10,H/2-gs/2],[W-10-gs,H/2-gs/2]];const free=s=>gc.find(([x,y])=>x>=0&&y>=0&&!hit({l:x,t:y,r:x+gs,b:y+gs},s));
  // 두 자리를 함께 비킬 데가 없으면 지금 자리만이라도 비킨다. 그럴 데도 없으면 카드가 지나갈 동안 단추를 감추고, 설정이 열려 있으면 재생기를 거둔다(거둔 동안은 처음 모서리)
  const phoneCast=cast&&!pcw;let gp=phoneCast&&fallback?null:free(sel)||free(now);if(!gp&&phoneCast&&boxOpen)fallback=true;
  openBtn.style.visibility=!gp&&phoneCast&&!fallback?'hidden':'';gp||=gc[0];
  if(!bar){openBtn.style.left=gp[0]+'px';openBtn.style.top=gp[1]+'px'}const gr=bar?rel(tune.querySelector('.wtRow')):{l:gp[0],t:gp[1],r:gp[0]+gs,b:gp[1]+gs};
  // 안내 친구: 설정이 열려 있거나 낮은 전체 보기면 접고, 아니면 재생기를 피해 놓는다.
  if(boxOpen||isTight||selEl?.closest('.canvas')?.classList.contains('tight')){palEl.hidden=true}
  else{
   palEl.hidden=false;const pw=palEl.offsetWidth||203,ph=palEl.offsetHeight||54,pc=[[gr.l,gr.b+6],[10,H-10-ph],[W-10-pw,H-10-ph],[W-10-pw,10],[10,10]];let pp=null;
   for(const [x,y] of pc){if(x<0||y<0||x+pw>W+.5||y+ph>H+.5)continue;const r={l:x,t:y,r:x+pw,b:y+ph};if(hit(r,sel)||hit(r,gr))continue;pp=[x,y];break}
   if(pp){palEl.hidden=false;palEl.style.left=pp[0]+'px';palEl.style.top=pp[1]+'px'}else palEl.hidden=true
  }
  if(bar){      // 고르는 칸은 단추 줄 아래에 열리고, 재생기와 겹치는 크기에서만 비켜 앉는다
   if(boxOpen&&area.classList.contains('tuning'))return;      // 거두었으면 닫을 때까지 그대로
   boxEl.style.cssText='';area.classList.remove('tuning');if(!boxOpen||!cast||!sel)return;
   // 고른 카드는 가운데로 돌아오는 중일 수 있다: 지금 자리와 멈출 자리를 함께 비킨다
   const at0=sel,w2=at0.w/2+8,h2=at0.h/2+8,rest={l:Math.min(at0.l,W/2-w2),t:Math.min(at0.t,H/2-h2),r:Math.max(at0.r,W/2+w2),b:Math.max(at0.b,H/2+h2)};if(!hit(rel(boxEl),rest))return;
   const bw=boxEl.offsetWidth,bh=boxEl.offsetHeight,at=[[10,H-10-bh],[W-10-bw,10],[W-10-bw,H-10-bh],[W-10-bw,(H-bh)/2]].find(([x,y])=>{const r={l:x,t:y,r:x+bw,b:y+bh};return y>=0&&!hit(r,rest)&&!hit(r,gr)});
   if(at)boxEl.style.cssText='position:absolute;left:'+(at[0]-10)+'px;top:'+(at[1]-10)+'px';else{area.classList.add('tuning');if(TreePage.playing)TreePage.rest()}
   return
  }
  if(!boxOpen){area.classList.remove('tuning','shift');fallback=false;shiftCx=null;boxEl.style.width='';boxEl.style.left='';boxEl.style.top='';return}
  // 설정 판: 재생기·⚙ 를 피하는 자리를 먼저 찾고, 없으면 한 번만(닫을 때까지) 그림 모드로 간다.
  if(!fallback){
   boxEl.style.width='';boxEl.style.left='';boxEl.style.top='';const bw=boxEl.offsetWidth||250,bh=boxEl.offsetHeight||114;
   const cands=[[10,gr.b+6],[10,H-10-bh],[W-10-bw,H-10-bh],[W-10-bw,10],[10,Math.max(10,(H-bh)/2)],[W-10-bw,Math.max(10,(H-bh)/2)],[(W-bw)/2,10],[(W-bw)/2,H-10-bh],[gr.r+6,10],[W-10-bw,gr.b+6],[gr.r+6,H-10-bh]];
   let chosen=null;
   for(const [x,y] of cands){const bx=Math.max(0,Math.min(W-bw,x)),by=Math.max(0,Math.min(H-bh,y)),r={l:bx,t:by,r:bx+bw,b:by+bh};if(r.l<-.5||r.t<-.5||r.r>W+.5||r.b>H+.5)continue;if(hit(r,sel)||hit(r,gr))continue;chosen=[bx,by];break}
   if(chosen){boxEl.style.left=chosen[0]+'px';boxEl.style.top=chosen[1]+'px';area.classList.remove('tuning','shift');shiftCx=null;return}
   fallback=true
  }
  if(full&&cast){
   // 전체 보기: 설정을 여는 동안 재생기 자리를 거두고 그 자리에는 카드 그림이 남는다.
   area.classList.add('tuning');area.classList.remove('shift');shiftCx=null;openBtn.style.left=openBtn.style.top='10px';const bw=Math.min(250,Math.max(120,W-74));boxEl.style.width=bw+'px';boxEl.style.left=Math.max(64,W-10-bw)+'px';boxEl.style.top='10px';
   if(typeof TreePage==='object'&&TreePage&&TreePage.playing&&typeof TreePage.rest==='function')TreePage.rest()
  }else{
   // 작은 보기: 배경색만 있는 좁은 판을 왼쪽에 두고 구를 오른쪽으로 옮겨 고른 카드 그림이 가리지 않게 한다.
   area.classList.add('shift');area.classList.remove('tuning');boxEl.style.width='168px';boxEl.style.left='10px';boxEl.style.top=(gr.b+6)+'px';const pr=10+168;const mid=pr+(W-pr)/2;
   // 휴대폰의 작은 판은 카드가 커서, 고른 카드의 지금 자리까지 보고 판에 닿지 않을 만큼 옮긴다.
   shiftCx=now&&phoneSmall(me.opt.mode,H)?Math.min(W,Math.max(mid,pr+6+now.w/2-((now.l+now.r)/2-(shiftCx??W/2)))):mid
  }
 }
 // 넘기기만 한다: 순간만 옮기고 틀지 않는다.
 const nav=i=>{const m=items[Math.max(0,Math.min(n-1,Math.round(i)))];if(typeof TreePage==='object'&&TreePage&&TreePage.tree&&TreePage.show)TreePage.show(m.momentKey);else me.opt.onPick?.(i)};
 const me={sign,opt:o,alive:()=>!dead&&area.isConnected,stop(){if(dead)return;dead=true;cancelAnimationFrame(raf);clearTimeout(host.wallLater);document.removeEventListener('visibilitychange',watch);if(host._wall===me)host._wall=null},pick};
 host._wall=me;
 host.cast=cast?{slot,on:false,grown:false,when(f){f()},lit(v){if(host.cast)host.cast.on=v;stage.classList.toggle('on',!!v)},grow(){}}:null;
 // 원본 focusFilm: 고른 카드를 정면으로 돌린다
 function pick(i){
  if(i===selected)return;selected=i;tuneDirty=true;const k=i-start;
  nodes.forEach(nd=>nd.el.classList.toggle('selected',nd.k===k));
  if(cast){const nd=nodes[k];if(nd)nd.el.querySelector('.media').append(slot)}
  if(k<0||k>=count)return;const v=vector(k,count);targetYaw=Math.atan2(v.x,v.z);const z1=v.x*Math.sin(targetYaw)+v.z*Math.cos(targetYaw);targetPitch=Math.atan2(v.y,z1);
  // 지금 각도에서 가장 가까운 쪽으로 돈다
  targetYaw=yaw+((targetYaw-yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;idle=0
 }
 stage.addEventListener('pointerdown',e=>{if(e.button)return;dragging=true;moved=false;pid=e.pointerId;sx0=lx=e.clientX;sy0=ly=e.clientY;vX=vY=0;const nd=e.target.closest('.node');down=nd?+nd.dataset.i:-1;stage.classList.add('dragging');try{stage.setPointerCapture(pid)}catch{}});
 stage.addEventListener('pointermove',e=>{hovered=e.pointerType==='mouse'&&!!e.target.closest?.('.node');if(!dragging||e.pointerId!==pid)return;const dx=e.clientX-lx,dy=e.clientY-ly;lx=e.clientX;ly=e.clientY;if(!moved&&Math.hypot(e.clientX-sx0,e.clientY-sy0)>5){moved=true;me.opt.hold?.(true)}if(!moved)return;targetYaw+=dx*.008;targetPitch-=dy*.006;targetPitch=Math.max(-1.2,Math.min(1.2,targetPitch));vX=dx*.0017;vY=dy*.0013;e.preventDefault()});
 const end=e=>{if(!dragging||e.pointerId!==pid)return;dragging=false;stage.classList.remove('dragging');try{stage.releasePointerCapture(pid)}catch{}
  if(moved){me.opt.hold?.(false);settle=performance.now()+700}      // 다 돌고 나면 정면에 온 카드를 고른다
  else if(down>=0){if(down!==selected||!host.cast?.on)me.opt.onPick?.(down);else if(cast&&!TreePage.playing&&typeof TreePage.resume==='function')TreePage.resume()}pid=null;down=-1};
 stage.addEventListener('pointerup',end);stage.addEventListener('pointercancel',end);stage.addEventListener('pointerleave',()=>{hovered=false});
 stage.addEventListener('click',e=>{if(!e.target.closest?.('.ttGo,.ttSee'))e.stopPropagation()},true);      // #791: 틱톡의 ▶ 와 [틱톡에서 보기] 는 누를 수 있게 둔다
 function front(){let best=null;for(const nd of nodes)if(!best||nd.depth>best.depth)best=nd;return best}
 function render(){
  if(dead||!area.isConnected){dead=true;return}raf=requestAnimationFrame(render);frame++;
  if(frame%8===0)watch();
  const W=area.clientWidth,H=area.clientHeight;if(!W||!H)return;const tight=full&&cast&&H<480;area.classList.toggle('tight',tight);
  const still=pk&&window.Motion?.calm;
  if(still){vX=vY=idle=0;yaw=targetYaw;pitch=targetPitch}
  else if(!dragging){targetYaw+=vX;targetPitch-=vY;vX*=.94;vY*=.94;if(!hovered&&!(host.cast?.on)&&!(bar&&host.wallFlat)&&!(boxOpen&&!pcw&&phoneSmall(me.opt.mode,H)))idle+=.00003*SET.speed}
  yaw+=(targetYaw+idle-yaw)*.075;pitch+=(targetPitch-pitch)*.075;keep.yaw=yaw;keep.pitch=pitch;
  if(settle&&performance.now()>settle&&Math.hypot(vX,vY)<.002){settle=0;const f=front();if(f&&f.i!==selected){if((pk&&window.Motion?.calm)||autoOff())nav(f.i);else me.opt.onPick?.(f.i)}}
  const live=!!host.cast?.on,flatTo=bar&&host.wallFlat?1:0;if(still)flatK=flatTo;else flatK+=(flatTo-flatK)*.12;if(Math.abs(flatTo-flatK)<.002)flatK=flatTo;
  if(LITE&&frame%2&&!dragging)return;      // 휴대폰은 두 장에 한 번 그린다
  // 한눈에 보기: 가장 크게 들어가는 줄 수를 고른다
  let row=1,cw=0,rh=0;const all=Math.min(count,base);if(flatK>0&&pk){const iw=W-32,ih=H-96,hs=[1.55,1,.68][SET.shape];let best=0;for(let c=1;c<=4;c++){const w=Math.min(iw/c,ih/Math.ceil(all/c)*hs);if(w>best){best=w;row=c}}cw=best;rh=best/hs}
  else if(flatK>0){const iw=W-32,ih=(full&&!document.fullscreenElement?Math.min(H,innerHeight-235):H)-96;let best=0;      // 235: 디자인의 전체 보기에서 판 밖(머리줄 · 게이지 · 아래 줄)이 쓰는 높이. 아래 줄이 없어 판이 더 높아도 칸 수와 크기는 디자인과 같다
   for(let c=2;c<=Math.min(16,all);c++){const w=Math.min(iw/c,ih/Math.ceil(all/c)*1.55);if(w>best){best=w;row=c}}cw=best;rh=best/1.55}
  const rows=Math.ceil(all/row),phone=W<760,radius=Math.min(W,H)*(phone?pk?.94:.7:.64)*.62*(full?SET.spread:100)/100,camera=radius*2.25,cx=shiftCx??W*.5,cy=tight?H*.6:H*.5,cyaw=Math.cos(yaw),syaw=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),fit=Math.max(.42,Math.min(1,Math.min(W,H)/620))*(full?SET.size:100)/100;
  nodes.forEach((nd,k)=>{
   const v=vector(k,count),radial=radius*(.82+((k*17)%9)*.035),x=v.x*radial,y=v.y*radial,z=v.z*radial,x1=x*cyaw-z*syaw,z1=x*syaw+z*cyaw,y1=y*cp-z1*sp,z2=y*sp+z1*cp,per=camera/Math.max(80,camera-z2),depth=Math.max(0,Math.min(1,(z2/radius+1)*.5));
   let px=cx+x1*per*(full?Math.max(1,Math.min(1.75,W/H*.78)):1),py=cy+y1*per;
   const on=k===selected-start,big=on&&cast&&!(flatK>.5&&!live),tall=nd.el.classList.contains('tall');
   const shape=full?SET.shape:0;let bw=(phone?pk?150:112:156)*fit*[1,.82,.68][shape],bh=bw/[1.55,1,.68][shape];if(!full){bw*=1;bh*=1}if(big){if(tight){bh=Math.min(tall?356:200,H-76);bw=tall?bh*9/16:bh*16/9}else if(tall){bw=200;bh=356}else{bw=356;bh=200}}else if(!pk&&!pcw&&!phoneSmall(me.opt.mode,H)){bw=Math.max(44,bw);bh=Math.max(44,bh)}
   let scale=big?1:Math.max(.3,per*(.76+depth*.24))*(on?1.16:1),minO=(100-DEPTH)/100,opacity=big?1:minO+depth*(1-minO),blur=big?0:Math.max(0,(1-depth)*1.45-.25),tilt=big?0:((k*29)%24-12)+Math.sin((still?0:frame*.004)+k)*1.8;
   if(flatK>0){const r=Math.floor(k/row),c=k%row,last=r===rows-1?all-r*row:row,gx=W/2+(c-(last-1)/2)*cw,gy=64+(H-96-rows*rh)/2+(r+.5)*rh,s2=big?1:Math.min(cw*.92/bw,rh*.92/bh),q=flatK;if(k<all){if(!big){px+=(gx-px)*q;py+=(gy-py)*q;scale+=(s2-scale)*q;tilt*=1-q;opacity+=(1-opacity)*q}}else opacity*=1-q;if(q>.1)blur=0}
   nd.depth=depth;const s=nd.el.style;s.width=(pk?bw.toFixed(1):bw)+'px';s.height=(pk?bh.toFixed(1):bh)+'px';
   // 투영을 마친 뒤에도 누름 칸이 44 이상이도록 그림 바깥에서만 늘린다.
   if(pk)s.setProperty('--hit',Math.ceil(44/Number(scale.toFixed(3)))+'px');
   s.transform='translate3d('+(px-bw/2).toFixed(1)+'px,'+(py-bh/2).toFixed(1)+'px,0) scale('+scale.toFixed(3)+') rotate('+tilt.toFixed(2)+'deg)';s.opacity=opacity.toFixed(pk?2:3);s.filter=blur>.01&&!LITE?'blur('+blur.toFixed(2)+'px)':'none';s.zIndex=big?2000:String(LITE?Math.round(depth*8)*100:Math.round(depth*1000));s.pointerEvents=(depth>.5||big||flatK>.5)&&opacity>.1?'auto':'none'
  })
  // 재생기가 앉은 카드가 움직이는 동안은 장마다, 멈추면 여덟 장에 한 번(폭 761px 이상은 늘 여덟 장에 한 번)
  const at=cast&&!pcw?nodes[selected-start]?.el.style:null,spot=at?[at.transform,at.width,at.height].join():'',going=spot!==cardAt;cardAt=spot;
  if(tuneDirty||going||frame%8===(LITE?2:1)){tuneDirty=false;placeTune()}
 }
 pick(sel);if(!tree.wallSphere.seen){tree.wallSphere.seen=1;yaw=targetYaw;pitch=targetPitch}
 raf=requestAnimationFrame(render);
 host._ro?.disconnect();
}
