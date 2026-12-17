import {mount,zoom} from './common.js';
// 영상 벽: 끝이 없다. 어느 쪽으로 끌어도 이어지고, 놓으면 미끄러지다 천천히 흐른다.
export function draw(host,tree,o){mount(host,tree,o,'wall',({mascot})=>'<div class="endless"></div><div class="stuck">'+mascot+'</div>'+zoom,({rows,start,tile,selected,mode,move})=>{
 const area=host.querySelector('.canvas'),field=host.querySelector('.endless'),r=rows.length,at=tree.wallAt||={x:0,y:0,z:1,lit:-1},calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
 let cells=[],W=0,H=0,cw=0,ch=0,cols=0,lines=0,vx=0,vy=0,hover=false,held=false,moved=false,goal=null,tiltX=0,tiltY=0,before=performance.now();
 const wrap=(v,s)=>((v+s/2)%s+s)%s-s/2;
 function build(){
  W=area.clientWidth;H=area.clientHeight;if(!W||!H)return;
  const s=Math.min(1.1,Math.max(.5,Math.min(W/(mode==='full'?1050:640),H/(mode==='full'?560:430))))*at.z;
  cw=324*s;ch=222*s;cols=Math.max(3,Math.ceil(W/cw)+2);if(r>1&&cols%r===0)cols++;lines=Math.max(3,Math.ceil(H/ch)+2,Math.ceil(r/cols));
  field.style.setProperty('--w',300*s+'px');
  field.innerHTML=Array.from({length:cols*lines},(_,k)=>tile(start+k%r)).join('');
  cells=[...field.children].map((el,k)=>({el,i:start+k%r,x:(k%cols-(cols-1)/2)*cw,y:(Math.floor(k/cols)-(lines-1)/2)*ch}));
  cells.forEach(c=>{c.el.onclick=()=>move(c.i)});paint()
 }
 function paint(){
  for(const c of cells){
   const x=wrap(c.x+at.x,cols*cw),y=wrap(c.y+at.y,lines*ch),nx=x/(W*.55),ny=y/(H*.7);
   c.el.style.transform='translate(-50%,-50%) translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,'+(-Math.abs(nx)*120-Math.abs(ny)*26).toFixed(1)+'px) rotateY('+(-nx*13+tiltY).toFixed(2)+'deg) rotateX('+(ny*2.3+tiltX).toFixed(2)+'deg)';
   c.el.style.opacity=Math.max(.35,1-Math.hypot(nx,ny*.75)*.2).toFixed(2)
  }
 }
 // 보는 순간이 바뀌면 가장 가까운 그 칸을 가운데로 데려온다.
 function focus(jump){
  let best=null,far=1e9;
  for(const c of cells)if(c.i===selected){const x=wrap(c.x+at.x,cols*cw),y=wrap(c.y+at.y,lines*ch),d=Math.hypot(x,y);if(d<far){far=d;best=[at.x-x,at.y-y]}}
  if(!best)return;vx=vy=0;if(jump)[at.x,at.y]=best;else goal=best
 }
 build();if(at.lit!==selected||at.lit<0){focus(at.lit<0);at.lit=selected}paint();
 host._ro=new ResizeObserver(()=>{if(area.clientWidth!==W||area.clientHeight!==H){build();focus(true);paint()}});host._ro.observe(area);
 area.onpointerdown=e=>{
  if(e.button||e.target.closest('.zoom,.slip'))return;
  const x0=e.clientX,y0=e.clientY;let last=[x0,y0];held=true;moved=false;goal=null;
  area.onpointermove=e=>{
   if(!moved&&Math.hypot(e.clientX-x0,e.clientY-y0)<6)return;
   if(!moved){moved=true;o.hold(true);try{area.setPointerCapture(e.pointerId)}catch{}}
   const dx=e.clientX-last[0],dy=e.clientY-last[1];last=[e.clientX,e.clientY];at.x+=dx;at.y+=dy;vx=dx*.9;vy=dy*.9;paint()
  };
  area.onpointerup=area.onpointercancel=()=>{area.onpointermove=area.onpointerup=area.onpointercancel=null;held=false;if(moved)o.hold(false)}
 };
 area.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
 area.addEventListener('wheel',e=>{e.preventDefault();goal=null;vx-=e.deltaX*.06;vy-=e.deltaY*.06},{passive:false});
 area.addEventListener('pointerover',e=>{hover=e.pointerType==='mouse'&&!!e.target.closest('.node')});area.addEventListener('pointerleave',()=>{hover=false;tiltX=tiltY=0});
 area.addEventListener('mousemove',e=>{const a=area.getBoundingClientRect();tiltY=((e.clientX-a.left)/a.width-.5)*5;tiltX=((e.clientY-a.top)/a.height-.5)*-4});
 host.querySelectorAll('[data-z]').forEach(b=>b.onclick=()=>{const v=+b.dataset.z;at.z=v?Math.min(2.2,Math.max(.6,at.z*v)):1;build();focus(true);paint()});
 (function flow(now){
  if(!field.isConnected)return;requestAnimationFrame(flow);
  const dt=Math.min(40,(now||before)-before)/16.7;before=now||before;
  if(held||document.hidden||!W||document.querySelector('dialog[open]')||globalThis.Arcade?.on||globalThis.Composer?.on)return;
  if(goal){const x=goal[0]-at.x,y=goal[1]-at.y;at.x+=x*.14*dt;at.y+=y*.14*dt;if(Math.hypot(x,y)<.6)goal=null}
  else{
   vx*=.95**dt;vy*=.95**dt;at.x+=vx*dt;at.y+=vy*dt;
   if(!hover&&!calm&&Math.hypot(vx,vy)<.2){at.x-=.22*dt;at.y-=.1*dt}else if(Math.hypot(vx,vy)<.02)return
  }
  paint()
 })(before)
})}
