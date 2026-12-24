'use strict';
// 끌어서 자리 바꾸기. 순서는 트리에 하나뿐이라 어느 모양에서 바꾸든 모든 모양과 이어 보기와 공유가 같은 순서다.
// 마우스는 바로, 폰은 0.4초 길게 눌러 든다. 들린 카드는 조금 커지고 그림자가 진다.
const PRESS=400;
// 0.2초에 미끄러져 새 자리로. change() 앞뒤의 자리를 재어 잇는다.
function glide(list,change,ms=200){
 const was=new Map(list().map(el=>[el,[el.offsetLeft,el.offsetTop]]));change();
 if(reduced())return;
 for(const el of list()){const b=was.get(el);if(!b)continue;const dx=b[0]-el.offsetLeft,dy=b[1]-el.offsetTop;if(dx||dy)el.animate([{translate:dx+'px '+dy+'px'},{translate:'0 0'}],{duration:ms,easing:'cubic-bezier(.2,.8,.2,1)'})}
}
function liftGhost(src,r,round,host=document.body){
 const g=LT.el('div','ghost lifted-card');g.style.cssText='width:'+r.width+'px;height:'+r.height+'px;left:'+r.left+'px;top:'+r.top+'px;border-radius:'+(round||'10px');
 const img=LT.el('img');img.alt='';img.src=src;g.append(img);host.append(g);navigator.vibrate?.(12);return g
}
// 놓는 손과 함께 끝나는 듣기
function follow(id,move,end){
 const go=e=>{if(e.pointerId===id)move(e)},stop=e=>{if(e.pointerId!==id)return;removeEventListener('pointermove',go);removeEventListener('pointerup',stop);removeEventListener('pointercancel',stop);end(e)};
 addEventListener('pointermove',go);addEventListener('pointerup',stop);addEventListener('pointercancel',stop);return stop
}
const hush=el=>{const no=e=>{e.stopPropagation();e.preventDefault()};el.addEventListener('click',no,{capture:true,once:true});setTimeout(()=>el.removeEventListener('click',no,true),60)},hushTap=hush;

// 끼워 넣기: 나란히 놓인 것(서른 칸, 필름 띠, 재생목록)을 끌어 다른 자리에 끼운다. 나머지는 한 칸씩 비켜 준다.
//   kids = 자리를 바꾸는 것의 선택자, done(옛 자리, 새 자리, 문), door(x, y) = 그 위에 놓으면 끼우지 않고 넘긴다, lift(참/거짓) = 들었다 / 놓았다
function sortable(grid,{kids,skip='.slip',done,door=()=>null,lift=()=>{}}){
 let up=false;
 const list=()=>[...grid.querySelectorAll(kids)];
 grid.addEventListener('contextmenu',e=>{if(e.target.closest(kids))e.preventDefault()});
 grid.addEventListener('touchmove',e=>{if(up)e.preventDefault()},{passive:false});
 grid.addEventListener('dragstart',e=>e.preventDefault());
 grid.addEventListener('pointerdown',e=>{
   const el=e.target.closest(kids);if(!el||e.button||up||e.target.closest(skip))return;
   const touch=e.pointerType==='touch',x0=e.clientX,y0=e.clientY,first=list().indexOf(el);let ghost=null,gate=null,timer=0,off=null,wait=0,edge=0;
   const begin=()=>{up=true;lift(true);ghost=liftGhost(el.querySelector('img')?.src||'data:,',(el.querySelector('.frame')||el).getBoundingClientRect(),'',grid.closest('dialog')||document.body);el.classList.add('lifted')};
   if(touch)timer=setTimeout(begin,PRESS);
   const move=e=>{
     const dx=e.clientX-x0,dy=e.clientY-y0;
     if(!ghost){if(Math.hypot(dx,dy)<7)return;if(touch){clearTimeout(timer);off(e);return}begin()}
     ghost.style.translate=dx+'px '+dy+'px';gate=door(e.clientX,e.clientY);if(gate)return;
     // 띠의 끝에 닿으면 저절로 굴러간다.
     const g=grid.getBoundingClientRect();clearInterval(edge);
     if(grid.scrollWidth>grid.clientWidth+4){const d=e.clientX<g.left+44?-1:e.clientX>g.right-44?1:0;if(d)edge=setInterval(()=>grid.scrollLeft+=d*9,16)}
     if(performance.now()<wait)return;
     const at=list(),px=e.clientX-g.left+grid.scrollLeft,py=e.clientY-g.top+grid.scrollTop;let best=null,far=1e9;
     for(const c of at){const d=Math.hypot(c.offsetLeft+c.offsetWidth/2-px,c.offsetTop+c.offsetHeight/2-py);if(d<far){far=d;best=c}}
     if(best&&best!==el&&far<Math.max(el.offsetWidth,el.offsetHeight)){wait=performance.now()+70;glide(list,()=>at.indexOf(el)<at.indexOf(best)?best.after(el):best.before(el))}
   };
   const end=e=>{
     clearTimeout(timer);clearInterval(edge);if(!ghost)return;
     ghost.remove();el.classList.remove('lifted');up=false;hush(grid);const now=list().indexOf(el);
     lift(false);done(first,e.type==='pointercancel'?first:now,gate)
   };
   off=follow(e.pointerId,move,end)
 })
}

// 맞바꾸기: 흩어져 놓인 카드(지도, 보드)를 다른 카드 위에 놓으면 둘의 순서가 바뀐다.
//   grip = 잡는 곳, card = 놓일 카드, hold(참/거짓), done(잡은 카드, 놓인 카드)
//   own = 잡는 곳이 번호처럼 따로 있는 손잡이라 폰에서도 바로 든다, still(카드) = 움직이지 않고 길게 눌렀다
function swappable(area,{grip,card,skip='.slip,.dot',own=false,can=()=>true,hold=()=>{},still=null,done}){
 const root=area.getRootNode();
 area.addEventListener('contextmenu',e=>{if(e.target.closest(grip))e.preventDefault()});
 let pressed=false;
 area.addEventListener('touchmove',e=>{if(area.dataset.lift||pressed)e.preventDefault()},{passive:false});
 area.addEventListener('dragstart',e=>e.preventDefault());
 area.addEventListener('pointerdown',e=>{
   const g=e.target.closest(grip);if(!g||e.button||area.dataset.lift||!can()&&!still||e.target.closest(skip))return;
   const from=g.closest(card),touch=e.pointerType==='touch'&&!own,x0=e.clientX,y0=e.clientY;let ghost=null,to=null,timer=0,off=null,held=false;
   if(!touch)e.stopPropagation();          // 카드를 잡으면 지도는 움직이지 않는다
   const begin=()=>{area.dataset.lift='1';hold(true);const f=from.querySelector('.frame')||from;ghost=liftGhost(f.querySelector('img').src,f.getBoundingClientRect(),getComputedStyle(f).borderRadius);from.classList.add('lifted')};
   if(still)timer=setTimeout(()=>{held=pressed=true;navigator.vibrate?.(12);still(from)},PRESS+60);else if(touch)timer=setTimeout(begin,PRESS);
   const move=e=>{
     const dx=e.clientX-x0,dy=e.clientY-y0;
     if(!ghost){if(Math.hypot(dx,dy)<7)return;clearTimeout(timer);if(!can()||touch&&!held){off(e);return}if(held)still(null);begin()}
     ghost.style.translate=dx+'px '+dy+'px';
     const over=root.elementFromPoint(e.clientX,e.clientY)?.closest?.(card),next=over&&over!==from&&area.contains(over)?over:null;
     if(next!==to){to?.classList.remove('aim');to=next;to?.classList.add('aim')}
   };
   const end=e=>{
     clearTimeout(timer);pressed=false;if(!ghost){if(held)hush(area);return}
     ghost.remove();from.classList.remove('lifted');to?.classList.remove('aim');delete area.dataset.lift;hush(area);
     if(to&&e.type==='pointerup'){hold(false,true);done(from,to)}else hold(false)
   };
   off=follow(e.pointerId,move,end)
 },true)
}

// 필름 띠: 끌어서 놓을 자리가 없는 모양(회전 카드, 책, 달력, LP …)에서 [순서] 를 누르면 아래에 펼쳐진다.
const Film={
 get on(){return !$('film').hidden},
 shut(){$('film').hidden=true;$('film').replaceChildren();$('seeOrder').setAttribute('aria-pressed',false)},
 draw(items,at,{pick,order}){
   const row=LT.el('div','reelRow'),keep=$('film').firstChild?.scrollLeft;
   row.append(...items.map((m,i)=>{const b=LT.button('shot','',()=>pick(i),m.label||T('momentNo',i+1)),img=LT.pic(LT.el('img'),m.kind&&m.kind!=='youtube'?m:{id:m.id,thumb:true});img.alt='';b.append(img,LT.el('u','',i+1));b.setAttribute('aria-pressed',i===at);return b}));
   $('film').replaceChildren(row);$('film').hidden=false;$('seeOrder').setAttribute('aria-pressed',true);
   const on=row.children[at];row.scrollLeft=keep??on.offsetLeft-row.clientWidth/2+on.offsetWidth/2;
   sortable(row,{kids:'.shot',done(a,b){if(a===b)return;const keys=items.map(m=>m.momentKey),[k]=keys.splice(a,1);keys.splice(b,0,k);order(keys)}})
 }
};
