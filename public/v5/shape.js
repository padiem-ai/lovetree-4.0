'use strict';
// 트리 모양이 끼워지는 자리. 화면은 언제나 drawShape() 만 부르고, 트리마다 고른 모양(skin)의 draw 로 넘긴다.
// 모양 하나 더하기: Limone.shape('board',{name:'기억보드',draw}) (connect.js)
//   draw(host, tree, {selected, onPick, onAdd, onOrder, onLook, mode})
//   selected = 지금 보는 순간의 전체 순번(0부터), onPick(전체 순번) = 그 순간으로, onAdd() = 담기 창(null 이면 + 를 숨긴다)
//   onOrder(순간 번호들) = 새 순서로, onLook({이름:값}) = 이 모양에 남길 것(보드의 자리와 글 …). 남의 트리에는 둘 다 없다
//   mode = 'small'(영상 옆) / 'full'(크게 보기)
// 칸의 크기가 바뀌면 이 파일이 draw 를 다시 부른다. host 의 안쪽은 모양이 마음대로 채운다.
// #3000 묶음 C: 2판 보기 15가지. [모양 바꾸기] 에 보이는 차례도 이 차례다.
const SHAPES={love:null,bloom:null,vine:null,list:null,mind:null,index:null,cells:null,board:null,calendar:null,lp:null,book:null,shelf:null,statue:null,wall:null,path:null};
const shapeOf=id=>SHAPES[id]?id:'love';
function drawShape(host,tree,{at,pick,add,order=null,look=null,mode='small',memo=null,tear=null,feel=null,full=null,grow=null,moving=null,seat=null,ask=null,anniversary=null}){
 const id=shapeOf(tree.skin),again=()=>{if(host.clientWidth&&host.clientHeight)SHAPES[id].draw(host,tree,{selected:at,onPick:pick,onAdd:add,onOrder:order,onLook:look,mode,onMemo:memo,onTear:tear,onFeel:feel,onFull:full,onGrow:grow,onMove:moving,onSeat:seat,ask,onAnniversary:anniversary})};
 if(host.dataset.shape!==id){host.replaceChildren();const on=['playing','spin'].filter(c=>host.classList.contains(c));host.className=['shape',...on].join(' ');host.dataset.shape=id}      // #3181: 보는 중에 모양을 바꿔도 판이 돌고 바늘이 내려와 있다
 host.again=again;
 if(!host.watch){
   host.watch=new ResizeObserver(()=>{const now=host.clientWidth+' '+host.clientHeight;if(now!==host.was){host.was=now;host.again()}});
   host.watch.observe(host)
 }
 again()
}

// 30개가 한 그루. 그루를 넘기는 것은 보는 일일 뿐이라 고른 순간은 그대로다.
const Grove={
 // 지금 펼 그루: 고른 순간이 바뀌면 그 순간이 있는 그루로 간다.
 at(host,tree,{selected,onAdd}){
   const n=tree.items.length,last=Math.floor((onAdd?n:n-1)/30),mark=tree.key+' '+selected+' '+n,had=host.grove;
   const g=had&&had.mark===mark?clamp(had.g,0,last):Math.floor(selected/30);
   host.grove={mark,g,last};return {g,last,from:g*30,items:tree.items.slice(g*30,g*30+30)}
 },
 // ‹ 2번째 그루 ›
 turn(host){
   const {g,last}=host.grove,box=LT.el('div','groves');
   box.hidden=!last;
   const step=d=>()=>{host.grove.g+=d;host.again()};
   const a=LT.button('','‹',step(-1),T('previousTree2')),b=LT.button('','›',step(1),T('nextTree2'));
   a.disabled=g===0;b.disabled=g===last;box.append(a,LT.el('b','',T('nthGrove',g+1)),b);return box
 }
};

// 서른 칸: 끌어서 순서를 바꾼다(폰은 길게 눌러서). 그루를 넘기는 단추에 놓으면 그 그루로 간다.
SHAPES.cells={name:T('thirtyCells'),draw(host,tree,o){
 if(host.lifting)return;
 const {g,from,items}=Grove.at(host,tree,o),grid=LT.el('div','cells');
 grid.append(...Array.from({length:30},(_,i)=>{
   const item=items[i],k=from+i;
   if(item){
     const b=LT.button('cell','',()=>o.onPick(k),item.label||T('momentsN',k+1)),img=LT.pic(LT.el('img'),{id:item.id,thumb:true});
     img.alt='';b.append(img);b.dataset.pick=k;b.setAttribute('aria-pressed',k===o.selected);
     if(item.memo){const s=LT.el('em','slip');s.dataset.slip=item.momentKey;s.title=item.memo;b.append(s)}
     return b
   }
   return i===items.length&&o.onAdd?LT.button('cell next','+',o.onAdd,T('saveMore')):LT.el('span','cell')
 }));
 const turn=Grove.turn(host);host.replaceChildren(grid,turn);
 if(o.onOrder)lift(host,grid,turn,tree,o,g)
}};
function lift(host,grid,turn,tree,o,g){
 grid.classList.add('can');
 grid.addEventListener('contextmenu',e=>e.preventDefault());
 grid.addEventListener('touchmove',e=>{if(host.lifting)e.preventDefault()},{passive:false});
 grid.onpointerdown=e=>{
   const cell=e.target.closest('[data-pick]');
   if(!cell||e.button||host.lifting||e.target.closest('.slip'))return;
   const id=e.pointerId,touch=e.pointerType==='touch',x0=e.clientX,y0=e.clientY,r=cell.getBoundingClientRect(),first=[...grid.children],was=first.indexOf(cell);
   let ghost=null,door=null,timer=0;
   const begin=()=>{
     host.lifting=true;ghost=cell.cloneNode(true);ghost.className='cell ghost';ghost.style.cssText='width:'+r.width+'px;height:'+r.height+'px;left:'+r.left+'px;top:'+r.top+'px';
     document.body.append(ghost);cell.classList.add('lifted');try{grid.setPointerCapture(id)}catch{}
     if(touch)navigator.vibrate?.(15)
   };
   if(touch)timer=setTimeout(begin,320);
   const move=e=>{
     if(e.pointerId!==id)return;
     const dx=e.clientX-x0,dy=e.clientY-y0;
     if(!ghost){if(Math.hypot(dx,dy)<7)return;if(touch){end(e);return}begin()}
     ghost.style.translate=dx+'px '+dy+'px';
     const over=document.elementFromPoint(e.clientX,e.clientY);
     door=turn.hidden?null:over?.closest('.groves button:not(:disabled)')||null;
     turn.querySelectorAll('button').forEach(b=>b.classList.toggle('landing',b===door));
     // 가장 가까운 칸 자리로 비켜 준다.
     const full=[...grid.children].filter(c=>c.dataset.pick!==undefined);
     let best=null,far=1e9;
     for(const c of full){const b=c.getBoundingClientRect(),d=Math.hypot(b.left+b.width/2-e.clientX,b.top+b.height/2-e.clientY);if(d<far){far=d;best=c}}
     if(!door&&best&&best!==cell&&far<Math.max(r.width,r.height)){
       const a=full.indexOf(cell),b=full.indexOf(best);
       if(a<b)best.after(cell);else best.before(cell)
     }
   };
   const end=e=>{
     if(e.pointerId!==id)return;
     clearTimeout(timer);removeEventListener('pointermove',move);removeEventListener('pointerup',end);removeEventListener('pointercancel',end);
     if(!ghost)return;
     ghost.remove();cell.classList.remove('lifted');host.lifting=false;
     grid.addEventListener('click',e=>{e.stopPropagation();e.preventDefault()},{capture:true,once:true});setTimeout(()=>host.again(),0);
     if(e.type==='pointercancel')return;
     const all=tree.items.map(m=>m.momentKey),[key]=all.splice(+cell.dataset.pick,1);
     if(door){const to=door===turn.firstChild?g*30-1:Math.min(all.length,(g+1)*30);all.splice(to,0,key);host.grove.g=Math.floor(to/30)}
     else{
       const now=[...grid.children].filter(c=>c.dataset.pick!==undefined).indexOf(cell);
       if(now===was)return;
       all.splice(g*30+now,0,key)
     }
     o.onOrder(all)
   };
   addEventListener('pointermove',move);addEventListener('pointerup',end);addEventListener('pointercancel',end)
 };
}
