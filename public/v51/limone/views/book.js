import {esc,photo} from '/v5/limone/views/kit.js';
import {mount,dragOrder} from './common.js';
import {calm,stamp,day,nameOf,show,focused,put,busyKeys} from './leaf.js';
// #3063: 5.1 의 그림책(디자인 v7.3 book.js). 종이가 세로 띠 열넷으로 휘며 넘어가는 숫자는 원본 그대로다.
//   작은 화면은 들어올 때마다 캐릭터 표지로 닫혀 있고, 전체 화면은 펼친 스케치북이다. 넘겨도 영상은 뜨지 않는다.
const N=14;
// 친구마다 표지 색이 다르다(LEMONS 차례).
const COVER=['#ffe058','#ffafbf','#c9b8f7','#ffc078','#c2de82','#9fe0d4','#a9cdf5'],SPINE=[56,48,52,46,54,50,56,46,52,48];
// 휴대폰에서는 알림을 책등 줄 바로 위에 띄운다. 판의 높이와 화면을 굴린 자리에 따라 책등 줄이 옮겨 다니므로 뜰 때마다 잰다.
document.getElementById('toast')?.addEventListener('beforetoggle',e=>{
 if(e.newState!=='open'||!document.documentElement.dataset.pbOpen)return;
 const row=document.getElementById('treeShape')?.lime?.el.querySelector('.pbSpines'),r=row?.getBoundingClientRect(),up=r?.height?innerHeight-r.top+4:0;
 document.documentElement.style.setProperty('--pb-toast',Math.round(up>92&&up<innerHeight-120?up:92)+'px')
});
export function draw(host,tree,o){
 const key=tree.key||tree.title,full=o.mode==='full',closed=!full&&host.pbOpen!==key;
 // 같은 책이면 다시 짓지 않는다. 다른 순간으로 갔으면 그 쪽으로 한 장 넘긴다.
 const sign=JSON.stringify([key,tree.title,o.mode,!!o.onOrder,tree.characterId,tree.items.map(m=>[m.momentKey,m.id,m.memo,m.label])]);
 if(host.pbSign===sign&&host.querySelector('.volume')){host.pbGo(o.selected||0,o);return}
 const had=focused(host);host.pbSign=sign;host.nook=null;
 host.leave=()=>{host.pbOpen='';host.pbSign='';delete document.documentElement.dataset.pbOpen};
 mount(host,tree,{...o,from:0},'pb',({items,selected,mascot,n})=>{
  const pic=i=>'<div class="pbBox"><button class="pbPic'+(items[i].vertical?' tall':'')+'" data-go="'+i+'" aria-label="'+esc(T('play2')+' · '+nameOf(items[i],i))+'">'+photo(items[i],true)+'</button></div>';
  const span=m=>m.whole?'':stamp(m.start)+' ~ '+stamp(m.end),go=i=>'<button class="pbGo" data-go="'+i+'">▶ '+esc(T('thisMoment'))+'</button>';
  const words=i=>{const m=items[i];return m.memo?'<p class="pbMemo">'+esc(m.memo)+'</p>':'<p class="pbMemo big">'+esc(full?'':m.label||tree.title)+'</p>'};
  const turn=n>1?'<button class="pbTurn">'+esc(T('turnThePage'))+'</button>':'';
  if(full){
   host.left=i=>{const m=items[i];return pic(i)+'<div class="pbCap"><b>'+esc(nameOf(m,i))+'</b><span><em>'+[day(m.at),span(m)].filter(Boolean).join(' · ')+'</em>'+go(i)+'</span></div>'};
   host.right=i=>{const to=(i+1)%n;return words(i)+(n>1?'<p class="pbNext">'+esc(T('shpNextUp',{t:nameOf(items[to],to)}))+'</p>':'')+'<div class="pbFoot"><small>'+(i+1)+' / '+n+'</small>'+turn+'</div>'}
  }else{
   host.left=i=>'<b class="pbWhen">'+(items[i].whole?'♥':stamp(items[i].start))+'</b>'+words(i)+'<i class="pbStick">'+mascot+'</i>';
   host.right=i=>pic(i)+'<div class="pbFoot"><small>'+(i+1)+' / '+n+'</small>'+go(i)+turn+'</div>'
  }
  return '<div class="pbRoom"><div class="pbTop"'+(full?' hidden':'')+'><button class="pbShut">‹ '+esc(T('shpCover'))+'</button></div><div class="pbDesk"><div class="volume'+(closed?' closed':'')+'"><div class="left pbP">'+host.left(selected)+'</div><div class="right pbP">'+host.right(selected)+'</div><section class="sheet" aria-hidden="true" hidden></section>'
   +(closed?'<button class="jacket" style="--cov:'+COVER[Number(tree.characterId)||0]+'" aria-label="'+esc(T('openTheBook'))+'"><span class="outer">'+mascot+'<b>'+esc(tree.title)+'</b><small>'+esc(T('momentsN',n))+'</small></span><span class="inner"></span></button>':'')
   +'</div></div><div class="pbSpines" role="group" aria-label="'+esc(T('shpSort'))+'">'+items.map((m,i)=>'<button data-pick="'+i+'" aria-pressed="'+(i===selected)+'" aria-label="'+esc((i+1)+' · '+nameOf(m,i))+'" style="--h:'+i*49%360+';--tall:'+SPINE[i%10]+'px"><i>'+photo(m)+'</i><b>'+(i+1)+'</b></button>').join('')+'</div><i class="pbLens" hidden></i></div>'
 },({selected,n,items})=>{
  const vol=host.querySelector('.volume'),L=vol.querySelector('.left'),R=vol.querySelector('.right'),sheet=vol.querySelector('.sheet'),row=host.querySelector('.pbSpines'),room=host.querySelector('.pbRoom'),quick=calm();
  if(closed)delete document.documentElement.dataset.pbOpen;else document.documentElement.dataset.pbOpen='1';      // #3288: 휴대폰 그림책이 펴져 있을 때 알림이 책등 줄을 덮지 않게 한다
  let opt=o,at=selected,base=selected,dir=0,to=0,p=0,moved=false,next=0,fast=false,strips=[],wide=0,face='L';
  const soft=t=>1-(1-t)**4,even=t=>t*t*(3-2*t);
  const run=(from,goal,ms,f,done,e=even)=>{const t0=performance.now(),step=now=>{if(!vol.isConnected)return;const t=Math.min(1,(now-t0)/(quick?1:ms));f(from+(goal-from)*e(t));if(t<1)requestAnimationFrame(step);else done()};requestAnimationFrame(step)};
  const hop=d=>opt.nextOf?.(at,d)??(at+d+n)%n,single=()=>host.clientWidth<=(innerWidth>760&&innerHeight>550?380:430);      // 넓은 화면의 트리 칸은 1366 에서 394 다. 디자인처럼 두 쪽으로 편다
  const lit=()=>row.querySelectorAll('[data-pick]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.pick===at));
  const near=()=>{const b=row.children[at];if(b)row.scrollTo({left:b.offsetLeft-row.clientWidth/2+b.offsetWidth/2,behavior:quick?'auto':'smooth'})};
  const settle=()=>{lit();near();if(at!==base){base=at;show(items[at])}};
  // 다시 쓴 면에 있던 초점은 [한 장 넘기기] 로 옮겨 둔다.
  let was=false;const inside=()=>{const a=host.getRootNode().activeElement;was||=!!a&&(L.contains(a)||R.contains(a))};
  const keep=f=>{inside();f();arm();if(was)put(R.querySelector('.pbTurn')?.getClientRects().length?R.querySelector('.pbTurn'):L.querySelector('[data-go]')||row.children[at]);was=false};

  // ---------- 종이 한 장 ----------
  function lay(v){
   p=v;const q=dir>0?p:1-p,arch=Math.sin(Math.PI*q),sw=wide/N;let x=0,z=0;
   strips.forEach((s,i)=>{
    const u=(i+.5)/N,wave=Math.sin(Math.PI*u),phi=-(Math.PI*q+dir*arch*.52*wave);
    s.style.transform='translate3d('+x.toFixed(2)+'px,'+(-arch*7*q).toFixed(2)+'px,'+z.toFixed(2)+'px) rotateY('+(phi*180/Math.PI).toFixed(2)+'deg)';
    s.style.setProperty('--dark',(arch*.15*Math.abs(Math.sin(phi))).toFixed(3));x+=sw*Math.cos(phi);z-=sw*Math.sin(phi)
   });
   vol.style.setProperty('--fall',arch.toFixed(3))
  }
  const clean=s=>s.replace(/ data-go="[^"]*"/g,'').replace(/<button/g,'<span').replace(/<\/button>/g,'</span>');
  function begin(d,goal=hop(d)){
   inside();dir=d;to=goal;opt.hold(true);wide=R.offsetWidth;const sw=wide/N,front=d>0?host.right(at):host.right(to),back=d>0?host.left(to):host.left(at);
   strips=Array.from({length:N},(_,i)=>{
    const s=document.createElement('div');s.className='strip';s.style.width=sw+1.4+'px';
    s.innerHTML='<div class="side"><div class="pbP paper r">'+clean(front)+'</div></div><div class="side back"><div class="pbP paper l">'+clean(back)+'</div></div>';
    const [a,b]=s.querySelectorAll('.paper');for(const e of [a,b])e.style.width=wide+'px';a.style.left=-i*sw+'px';b.style.left=1.4-(wide-(i+1)*sw)+'px';return s
   });
   sheet.replaceChildren(...strips);if(d>0)R.innerHTML=host.right(to);else L.innerHTML=host.left(to);sheet.hidden=false;lay(0)
  }
  // 넘기는 중에 또 누르면 줄을 세워 이어 넘긴다. 길게 누르는 동안에는 빨리 넘긴다.
  function end(go,ms){
   run(p,go?1:0,ms,lay,()=>{
    if(go)at=to;keep(()=>{L.innerHTML=host.left(at);R.innerHTML=host.right(at)});sheet.hidden=true;sheet.replaceChildren();vol.style.setProperty('--fall',0);
    if(go&&(next||fast)){const d=next||1;next=0;begin(d);end(true,fast?150:820);return}
    opt.hold(false,at!==base);settle()
   })
  }
  // 폰: 한 면씩 본다. 왼쪽 면 → 오른쪽 면 → 다음 순간의 왼쪽 면.
  const see=(d=0)=>{vol.toggleAttribute('data-single',single());vol.dataset.face=face;if(d&&!quick)(face==='L'?L:R).animate([{transform:'translateX('+d*26+'%)',opacity:.25},{transform:'none',opacity:1}],{duration:220,easing:'ease-out'})};
  const fill=()=>keep(()=>{L.innerHTML=host.left(at);R.innerHTML=host.right(at)});
  function step(d){
   const had=vol.contains(host.getRootNode().activeElement);
   if(d>0){if(face==='L')face='R';else{at=hop(1);face='L';fill();settle()}}
   else if(face==='R')face='L';else{at=hop(-1);face='R';fill();settle()}
   see(d);if(had)put((face==='L'?L:R).querySelector('button')||room.querySelector('.pbSide.go'))
  }
  const shut=()=>vol.classList.contains('closed');
  const turn=d=>{if(shut()||n<2&&!single())return;if(single()){step(d);return}if(!sheet.hidden){next=d;return}begin(d);end(true,820)};
  // 한 면씩 볼 때의 ‹ › 는 책 양옆에, 두 면일 때는 오른쪽 면의 [한 장 넘기기].
  const desk=host.querySelector('.pbDesk'),side=(d,t)=>{const b=document.createElement('button');b.className='pbSide'+(d>0?' go':'');b.textContent=d>0?'›':'‹';b.ariaLabel=T(t);b.onclick=()=>turn(d);return b};
  desk.prepend(side(-1,'previousPage'));desk.append(side(1,'nextPage'));
  see();host._pb?.disconnect();host._pb=new ResizeObserver(()=>{if(vol.isConnected&&sheet.hidden)see()});host._pb.observe(room);
  // 밖에서 다른 순간으로 갔다(이어 보기 · 번호).
  host.pbGo=(i,o2)=>{
   opt=o2;if(i===base)return;base=i;if(i===at)return;
   if(shut()||!sheet.hidden||quick||single()){at=i;fill();lit();near();return}
   begin(i>at?1:-1,i);end(true,820)
  };
  const jump=i=>{if(i===at||!sheet.hidden)return;if(quick||single()){at=i;face='L';fill();see();settle();return}begin(i>at?1:-1,i);end(true,820)};
  row.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>jump(+b.dataset.pick));

  // ---------- 잡아서 넘기기 · 사진을 길게 누르는 동안의 돋보기 ----------
  const glass=host.querySelector('.pbLens');let aim=null,gx=0,gy=0,raf=0,lens=null;
  function follow(){
   raf=0;if(!aim||glass.hidden||!lens?.isConnected)return;
   gx+=(aim[0]-gx)*.7;gy+=(aim[1]-gy)*.7;const r=lens.getBoundingClientRect(),a=room.getBoundingClientRect(),z=1.95,h=r.height*z,w=Math.max(r.width*z,h*16/9),half=glass.offsetWidth/2-5,s=glass.style;
   s.left=gx-a.left+'px';s.top=gy-a.top+'px';s.backgroundSize=w+'px '+h+'px';s.backgroundPosition=(half-(gx-r.left)*z-(w-r.width*z)/2)+'px '+(half-(gy-r.top)*z)+'px';raf=requestAnimationFrame(follow)
  }
  const magnify=(pic,x,y)=>{const img=pic.querySelector('img');if(!img?.naturalWidth)return;lens=pic;[gx,gy]=[x,y];aim=[x,y];glass.hidden=false;glass.style.backgroundImage='url('+img.currentSrc+')';raf||=requestAnimationFrame(follow)};
  vol.onpointerdown=e=>{
   if(e.button||!sheet.hidden||e.target.closest('.pbTurn,.pbGo,.jacket'))return;
   const x0=e.clientX,y0=e.clientY,one=single(),long=Math.min(260,R.offsetWidth*1.15),pic=e.target.closest('.pbPic');let last=x0,when=e.timeStamp,speed=0;moved=false;
   const timer=pic?setTimeout(()=>{magnify(pic,x0,y0);try{vol.setPointerCapture(e.pointerId)}catch{}},380):0;
   vol.onpointermove=e=>{
    if(!glass.hidden){aim=[e.clientX,e.clientY];return}
    const dx=e.clientX-x0;if(Math.hypot(dx,e.clientY-y0)>9)clearTimeout(timer);if(one||n<2)return;
    if(!moved){if(Math.abs(dx)<9)return;moved=true;try{vol.setPointerCapture(e.pointerId)}catch{}begin(dx<0?1:-1)}
    speed=(e.clientX-last)/Math.max(1,e.timeStamp-when);last=e.clientX;when=e.timeStamp;lay(Math.min(1,Math.max(0,-dir*dx/long)))
   };
   vol.onpointerup=vol.onpointercancel=e=>{
    vol.onpointermove=vol.onpointerup=vol.onpointercancel=null;clearTimeout(timer);
    if(!glass.hidden){glass.hidden=true;aim=null;moved=true;setTimeout(()=>{moved=false},80);return}
    const dx=e.clientX-x0,ok=e.type==='pointerup';
    if(one){if(ok&&Math.abs(dx)>36&&Math.abs(dx)>Math.abs(e.clientY-y0)){moved=true;turn(dx<0?1:-1);setTimeout(()=>{moved=false},80)}return}
    if(moved){const go=ok&&(p>=.34||-dir*speed>.45&&p>.06);end(go,go?430:300);setTimeout(()=>{moved=false},80)}
   }
  };
  vol.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false;return}const g=e.target.closest('[data-go]');if(g){e.stopPropagation();opt.onPick(+g.dataset.go)}},true);
  vol.oncontextmenu=e=>{if(e.target.closest('.pbPic'))e.preventDefault()};
  function arm(){
   const b=R.querySelector('.pbTurn');if(!b)return;
   b.onpointerdown=e=>{if(e.button)return;e.stopPropagation();const timer=setTimeout(()=>{fast=true;turn(1)},500),off=()=>{clearTimeout(timer);removeEventListener('pointerup',off);removeEventListener('pointercancel',off);if(fast){fast=false;moved=true;setTimeout(()=>{moved=false},80)}};addEventListener('pointerup',off);addEventListener('pointercancel',off)};
   b.onclick=()=>turn(1)
  }
  arm();

  // ---------- 표지: 끄는 만큼 열린다(45% 를 넘기면 끝까지) ----------
  const jacket=vol.querySelector('.jacket');
  if(jacket){
   let q=0,slid=false;
   const open=v=>{q=v;jacket.style.transform='translateZ('+Math.sin(Math.PI*v)*28+'px) rotateY('+-180*v+'deg)';vol.style.translate=single()?'':-25*(1-v)+'% 0';if(single())jacket.style.opacity=v>.5?String(2-2*v):'';vol.classList.toggle('opening',v>.004);jacket.classList.toggle('turned',v>.004)};open(0);
   const finish=go=>run(q,go?1:0,go?980*(1-q*.5):720,open,()=>{opt.hold(false);if(!go)return;const f=focused(host);host.pbOpen=key;document.documentElement.dataset.pbOpen='1';vol.classList.remove('closed','opening');vol.style.translate='';jacket.remove();near();if(matchMedia('(max-width:760px)').matches)setTimeout(()=>globalThis.Pal?.dodge?.(),0);if(f)put(R.querySelector('.pbTurn')?.getClientRects().length?R.querySelector('.pbTurn'):L.querySelector('button')||room.querySelector('.pbSide.go'))},soft);
   jacket.onpointerdown=e=>{
    if(e.button)return;const x0=e.clientX;slid=false;e.stopPropagation();
    jacket.onpointermove=e=>{const dx=Math.abs(e.clientX-x0);if(!slid){if(dx<6)return;slid=true;opt.hold(true);try{jacket.setPointerCapture(e.pointerId)}catch{}}open(Math.min(1,dx/220))};
    jacket.onpointerup=jacket.onpointercancel=e=>{jacket.onpointermove=jacket.onpointerup=jacket.onpointercancel=null;if(slid)finish(q>.45&&e.type==='pointerup')}
   };
   jacket.onclick=e=>{e.stopPropagation();if(slid){slid=false;return}opt.hold(true);put(jacket);finish(true)}
  }
  // [‹ 표지] · Esc: 다시 덮고 표지에 선다.
  const close=()=>{if(full||shut()||!sheet.hidden)return false;const f=focused(host);host.pbOpen='';host.pbSign='';draw(host,tree,{...opt,selected:at});if(f)put(host.querySelector('.jacket'));return true};
  room.querySelector('.pbShut').onclick=close;host.esc=close;

  // ---------- 책등: 길게 눌러 끌면 순서가 바뀐다. 글쇠는 Shift + ← → ----------
  row.scrollLeft=row.children[at].offsetLeft-row.clientWidth/2+22;
  dragOrder(row,'[data-pick]',{items,order:o.onOrder&&(k=>opt.onOrder(k)),hold:v=>opt.hold(v),press:true});
  let pulled=false;
  row.onpointerdown=e=>{if(e.button||e.pointerType==='touch')return;const x0=e.clientX,from=row.scrollLeft;pulled=false;
   const mv=e=>{const dx=e.clientX-x0;if(!pulled&&Math.abs(dx)<7)return;pulled=true;row.scrollLeft=from-dx},up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);if(pulled)setTimeout(()=>{pulled=false},60)};addEventListener('pointermove',mv);addEventListener('pointerup',up);addEventListener('pointercancel',up)};
  row.addEventListener('click',e=>{if(pulled){e.stopPropagation();pulled=false}},true);
  host.onkeydown=e=>{
   const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();
   const spine=e.target.closest?.('.pbSpines [data-pick]');
   if(e.shiftKey&&spine&&opt.onOrder){const i=+spine.dataset.pick,j=i+d;if(j<0||j>=n)return;const keys=items.map(m=>m.momentKey);[keys[i],keys[j]]=[keys[j],keys[i]];opt.onOrder(keys);put(host.querySelector('.pbSpines [data-pick="'+j+'"]'));return}
   turn(d)
  };
  if(had)put(host.querySelector('.jacket')||R.querySelector('.pbTurn'))
 })}
