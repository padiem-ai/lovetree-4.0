import {esc} from './kit.js';
import {mount} from './common.js';
// 책. 원본: 31_사람별기억책장 (setFlipProgress 264 · bindPageCorner 273) + 32 (표지를 끌어 펼침 684) + 59 (길게 눌러 빨리 229 · 돋보기 173)
// 종이는 세로 띠 열넷으로 휘며 손을 따라 넘어간다. 34% 를 넘기면 끝까지, 아니면 되돌아온다.
const N=14;
export function draw(host,tree,o){
 const sample=!!host.closest('#samples'),closed=!tree.opened&&!sample;
 mount(host,tree,o,'book',({items,selected,tile,mascot,rows,start,n})=>{
 host.left=i=>{const note=items[i].note||tree.title||'';return mascot+'<strong'+(Array.from(String(note)).length>160?' class="longRead"':'')+'>'+esc(note)+'</strong><small>— '+(i+1)+' —</small>'};
 host.right=i=>tile(i,'',true)+(n>1?'<button class="turn">'+esc(T('turnThePage'))+'</button>':'');
 return '<div class="volume'+(closed?' closed':'')+'"><div class="left">'+host.left(selected)+'</div><div class="right">'+host.right(selected)+'</div><section class="sheet" hidden></section>'+(closed?'<button class="jacket" aria-label="'+esc(T('openTheBook'))+'"><span class="outer">'+mascot+'<b>'+esc(tree.title)+'</b></span><span class="inner"></span></button>':'')+'</div><div class="books">'+rows.map((_,i)=>'<button data-pick="'+(start+i)+'" aria-pressed="'+(start+i===selected)+'" style="--h:'+(i*49%360)+'">'+(start+i+1)+'</button>').join('')+'</div><i class="lens" hidden></i>'
},({move,selected,n,items})=>{
 const vol=host.querySelector('.volume'),L=vol.querySelector('.left'),R=vol.querySelector('.right'),sheet=vol.querySelector('.sheet'),quick=matchMedia('(prefers-reduced-motion:reduce)').matches;
 let at=selected,dir=0,to=0,p=0,moved=false,next=0,fast=false,strips=[],wide=0;
 const ease={soft:t=>1-(1-t)**4,even:t=>t*t*(3-2*t)};
 const run=(from,goal,ms,f,done,e=ease.even)=>{const t0=performance.now(),step=now=>{if(!vol.isConnected)return;const t=Math.min(1,(now-t0)/(quick?1:ms));f(from+(goal-from)*e(t));if(t<1)requestAnimationFrame(step);else done()};requestAnimationFrame(step)};

 // ---------- 종이 한 장 ----------
 function put(v){
  p=v;const q=dir>0?p:1-p,arch=Math.sin(Math.PI*q),sw=wide/N;let x=0,z=0;
  strips.forEach((s,i)=>{
   const u=(i+.5)/N,wave=Math.sin(Math.PI*u),phi=-(Math.PI*q+dir*arch*.52*wave);
   s.style.transform='translate3d('+x.toFixed(2)+'px,'+(-arch*7*q).toFixed(2)+'px,'+z.toFixed(2)+'px) rotateY('+(phi*180/Math.PI).toFixed(2)+'deg)';
   s.style.setProperty('--dark',(arch*.15*Math.abs(Math.sin(phi))).toFixed(3));x+=sw*Math.cos(phi);z-=sw*Math.sin(phi)
  });
  vol.style.setProperty('--fall',arch.toFixed(3))
 }
 const clean=s=>s.replace(/ data-(pick|slip)="[^"]*"/g,'');
 function begin(d){
  dir=d;to=(at+d+n)%n;o.hold(true);wide=R.offsetWidth;const sw=wide/N,face=d>0?host.right(at):host.right(to),back=d>0?host.left(to):host.left(at);
  strips=Array.from({length:N},(_,i)=>{
   const s=document.createElement('div');s.className='strip';s.style.width=sw+1.4+'px';
   s.innerHTML='<div class="side"><div class="page r" style="width:'+wide+'px;left:'+-i*sw+'px">'+clean(face)+'</div></div><div class="side back"><div class="page l" style="width:'+wide+'px;left:'+-(wide-(i+1)*sw)+'px">'+clean(back)+'</div></div>';return s
  });
  sheet.replaceChildren(...strips);if(d>0)R.innerHTML=host.right(to);else L.innerHTML=host.left(to);sheet.hidden=false;put(0)
 }
 // 넘기는 중에 또 누르면 줄을 세워 이어 넘긴다. 길게 누르는 동안에는 빨리 넘긴다.
 function end(go,ms){
  run(p,go?1:0,ms,put,()=>{
   if(go){at=to;L.innerHTML=host.left(at);R.innerHTML=host.right(at)}
   else{L.innerHTML=host.left(at);R.innerHTML=host.right(at)}
   sheet.hidden=true;sheet.replaceChildren();vol.style.setProperty('--fall',0);
   if(go&&(next||fast)){const d=next||1;next=0;begin(d);end(true,fast?150:820);return}
   o.hold(false,at!==selected);if(at!==selected)move(at);else arm()
  })
 }
 const turn=d=>{if(!sheet.hidden){next=d;return}begin(d);end(true,820)};
 vol.onpointerdown=e=>{
  if(e.button||n<2||!sheet.hidden||e.target.closest('.slip,.turn,.jacket'))return;
  const x0=e.clientX,long=Math.min(260,R.offsetWidth*1.15);let last=x0,when=e.timeStamp,speed=0;moved=false;
  vol.onpointermove=e=>{
   const dx=e.clientX-x0;
   if(!moved){if(Math.abs(dx)<9)return;moved=true;glass.hidden=true;try{vol.setPointerCapture(e.pointerId)}catch{}begin(dx<0?1:-1)}
   speed=(e.clientX-last)/Math.max(1,e.timeStamp-when);last=e.clientX;when=e.timeStamp;put(Math.min(1,Math.max(0,-dir*dx/long)))
  };
  vol.onpointerup=vol.onpointercancel=e=>{vol.onpointermove=vol.onpointerup=vol.onpointercancel=null;if(!moved)return;const go=e.type==='pointerup'&&(p>=.34||-dir*speed>.45&&p>.06);end(go,go?430:300)}
 };
 vol.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
 function arm(){
  const b=R.querySelector('.turn');if(!b)return;
  b.onpointerdown=e=>{if(e.button)return;e.stopPropagation();const timer=setTimeout(()=>{fast=true;turn(1)},500);const off=()=>{clearTimeout(timer);removeEventListener('pointerup',off);removeEventListener('pointercancel',off);if(fast)fast=false;else if(e.type)turn(1)};addEventListener('pointerup',off);addEventListener('pointercancel',off)};
  b.onclick=e=>{if(!e.detail)turn(1)}
 }
 arm();

 // ---------- 표지: 끄는 만큼 열린다(45% 를 넘기면 끝까지) ----------
 const jacket=vol.querySelector('.jacket');
 if(jacket){
  const back=jacket.querySelector('.inner');back.innerHTML=clean(host.left(selected));let q=0,slid=false;
  const open=v=>{q=v;jacket.style.transform='translateZ('+Math.sin(Math.PI*v)*28+'px) rotateY('+-180*v+'deg)';vol.style.translate=-25*(1-v)+'% 0';/* #3029: 표지가 젖혀진 뒤에야 안쪽 면·오른쪽 장을 보인다 */vol.classList.toggle('opening',v>.004);jacket.classList.toggle('turned',v>.004)};open(0);
  const finish=go=>run(q,go?1:0,go?980*(1-q*.5):720,open,()=>{if(!go){o.hold(false);return}tree.opened=true;vol.classList.remove('closed');vol.style.translate='';jacket.remove();o.hold(false)},ease.soft);
  jacket.onpointerdown=e=>{
   if(e.button)return;const x0=e.clientX;slid=false;e.stopPropagation();
   jacket.onpointermove=e=>{const dx=Math.abs(e.clientX-x0);if(!slid){if(dx<6)return;slid=true;o.hold(true);try{jacket.setPointerCapture(e.pointerId)}catch{}}open(Math.min(1,dx/220))};
   jacket.onpointerup=jacket.onpointercancel=e=>{jacket.onpointermove=jacket.onpointerup=jacket.onpointercancel=null;if(slid)finish(q>.45&&e.type==='pointerup')}
  };
  jacket.onclick=e=>{e.stopPropagation();if(slid){slid=false;return}o.hold(true);finish(true)}
 }

 // ---------- 책장 ----------
 const shelf=host.querySelector('.books'),lit=shelf.querySelector('[aria-pressed=true]');shelf.scrollLeft=lit.offsetLeft-shelf.clientWidth/2;
 let pulled=false;
 shelf.onpointerdown=e=>{
  const book=e.target.closest('button');if(!book||e.button)return;
  const x0=e.clientX,y0=e.clientY,from=shelf.scrollLeft;pulled=false;
  shelf.onpointermove=e=>{
   const dx=e.clientX-x0,dy=e.clientY-y0;if(!pulled&&Math.hypot(dx,dy)<6)return;
   if(!pulled)try{shelf.setPointerCapture(e.pointerId)}catch{}
   pulled=true;if(Math.abs(dx)>Math.abs(dy)&&dy>-14)shelf.scrollLeft=from-dx;else{shelf.classList.add('open');book.style.transform='translateY('+Math.max(-90,Math.min(0,dy))+'px)'}
  };
  shelf.onpointerup=shelf.onpointercancel=e=>{
   shelf.onpointermove=shelf.onpointerup=shelf.onpointercancel=null;const up=e.clientY-y0<-26;
   if(pulled&&up&&e.type==='pointerup')book.animate([{transform:book.style.transform,opacity:1},{transform:'translateY(-150px) scale(1.5)',opacity:0}],{duration:quick?1:300,easing:'ease-in'}).onfinish=()=>move(+book.dataset.pick);
   else{book.style.transform='';shelf.classList.remove('open')}
  }
 };
 shelf.addEventListener('click',e=>{if(pulled){e.stopPropagation();pulled=false}},true);

 // ---------- 돋보기: 마우스일 때만. 렌즈가 손을 0.7 씩 따라온다 ----------
 const glass=host.querySelector('.lens');let aim=null,x=0,y=0,raf=0;
 function follow(){
  if(!aim||glass.hidden||!glass.isConnected){raf=0;return}
  x+=(aim[0]-x)*.7;y+=(aim[1]-y)*.7;
  const page=R.querySelector('.node');if(!page){raf=0;return}
  const r=page.getBoundingClientRect(),a=glass.parentNode.getBoundingClientRect(),z=1.95,h=r.height*z,w=Math.max(r.width*z,h*16/9),half=glass.offsetWidth/2-5;
  glass.style.left=x-a.left+'px';glass.style.top=y-a.top+'px';glass.style.backgroundSize=w+'px '+h+'px';glass.style.backgroundPosition=(half-(x-r.left)*z-(w-r.width*z)/2)+'px '+(half-(y-r.top)*z)+'px';raf=requestAnimationFrame(follow)
 }
 R.addEventListener('pointermove',e=>{
  const on=e.pointerType==='mouse'&&!e.buttons&&sheet.hidden&&!jacket?.isConnected&&e.target.closest('.node');if(!on){glass.hidden=true;return}
  if(glass.hidden){[x,y]=[e.clientX,e.clientY];glass.hidden=false;glass.style.backgroundImage='url('+R.querySelector('.node img').currentSrc+')'}
  aim=[e.clientX,e.clientY];raf||=requestAnimationFrame(follow)
 });
 R.addEventListener('pointerleave',()=>{glass.hidden=true})
})}
