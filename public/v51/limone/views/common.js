import {icon,esc,photo} from '/v5/limone/views/kit.js';
import {lemon} from '../pals51.js';
// #3063 M4a-2: 디자인 v6.17 의 보기 공통(나무 loveDraw · 끌어 바꾸기 swap · dragOrder). 접근성 이름은 /v5/ 처럼 esc() 로 감싼다.
import {grown,marks} from './mind.js';
// 눕힌 휴대폰과 넓은 화면 묶음을 못 받은 경우에는 함께 쓰는 보기도 휴대폰 배치로 그린다.
export const WIDE=matchMedia('(min-width:761px) and (min-height:551px)');
let ready=false;
export function enableWide(){ready=true}
export const wide=()=>ready&&WIDE.matches;
// 휴대폰의 작은 판(폭 760px 이하, 높이 310px 부터)은 확정 디자인의 치수 그대로다. 눕힌 휴대폰의 낮은 판은 디자인이 따로 정하지 않아 앞서 맞춘 배치를 쓴다.
const PHONE=matchMedia('(max-width:760px)');
export const phoneSize=h=>h>=260&&PHONE.matches;      // 순간이 서른을 넘으면 그루를 넘기는 줄(42px)만큼 판이 낮다
export const phoneSmall=(mode,h)=>mode!=='full'&&phoneSize(h);
// 휴대폰의 트리 화면(디자인 11판, pocket51.js)인가. 그때 세로로 긴 판에서는 나무 · 꽃 나무 · 밤 덩굴이 위로 더 자란다(tall: 판의 높이 ÷ 폭)
export const pocket=mode=>mode==='full'&&PHONE.matches&&document.documentElement.classList.contains('pkOnly');
export const tall=(host,o)=>pocket(o.mode)&&host.clientHeight>host.clientWidth*1.15?(host.clientHeight-24)/host.clientWidth:0;
// 판의 크기가 달라지면 나무의 키를 다시 잰다
export function refit(host,kind,long,now,again){host._fit?.disconnect();if(!long&&!now())return;let t=0;host._fit=new ResizeObserver(()=>{clearTimeout(t);t=setTimeout(()=>{if(!host.isConnected||!host.clientWidth||!host.classList.contains(kind))return;if(Math.abs(now()-long)>24){host._fit.disconnect();again();host.classList.add('calm')}},60)});host._fit.observe(host)}
globalThis.Shape51={wide};
export function mount(host,tree,options,kind,html,init=()=>{}){
 const {selected=0,onPick,onAdd,mode='small'}=options;
 const items=tree.items,n=items.length,start=options.from??Math.floor(selected/30)*30,rows=items.slice(start,start+30);
 const move=i=>onPick((i+n)%n),can=!!onAdd&&rows.length<30,mascot=lemon(tree.characterId||0);
 // 메모가 있는 순간에는 작은 종이가 붙는다(memo.js 가 잡고 옮긴다).
 const slip=m=>m.memo?'<em class="slip" data-fold="'+(tree.fold?.[m.momentKey]||'')+'" data-slip="'+m.momentKey+'">'+esc(m.memo)+'</em>':'';
 const tile=(i,k='',big=false)=>'<button class="node '+k+'" data-pick="'+i+'" aria-label="'+esc(items[i].label||T('nthMoment',i+1))+'" aria-pressed="'+(i===selected)+'">'+photo(items[i],big)+'<u>'+(i+1)+'</u>'+slip(items[i])+'</button>';
 const plus=can?'<button class="bud" data-add aria-label="'+esc(T('saveOnAnEmptyBranch'))+'">+</button>':'';
 const ctx={host,tree,items,n,rows,start,selected,mode,tile,plus,mascot,move,slip,onAdd,onLook:options.onLook||(()=>{}),order:options.onOrder,hold:options.hold||(()=>{}),can:!!options.onLook};
 host.className='shape '+kind+' '+mode+(options.onLook?' can':'');
 host.innerHTML='<div class="canvas">'+html(ctx)+'</div>';
 host.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>move(+b.dataset.pick));
 host.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>onAdd());
 init(ctx)
}
export function pan({host,tree,mode,selected,start},free=false){
 const area=host.querySelector('.canvas'),surface=area.querySelector('.field'),key=mode+host.className.split(' ')[1]+':'+start;
 const pk=pocket(mode);treeState.has(tree)||treeState.set(tree,{});
 const bag=treeState.get(tree);
 const cache=bag[key]||{x:0,y:0,z:1};bag[key]=cache;
 function paint(){
 if(!area.clientWidth||!surface.offsetWidth)return;      // 아직 보이지 않으면 크기를 잴 수 없다
 const fit=Math.min(area.clientWidth/surface.offsetWidth,(free?area.clientHeight:Math.max(100,area.clientHeight-(mode==='full'?24:8)))/surface.offsetHeight);
 const z=free?Math.max(fit,.79)*cache.z:fit*cache.z;
 const place=(k,down)=>{surface.style.transform='translate(-50%,-50%) translate('+cache.x+'px,'+(cache.y+down)+'px) scale('+z*k+')'};
 const loose=pk&&cache.z<=1.02?0:42,maxX=Math.max(0,(surface.offsetWidth*z-area.clientWidth)/2)+loose,maxY=Math.max(0,(surface.offsetHeight*z-area.clientHeight)/2)+loose;
 cache.x=Math.min(Math.max(-maxX,cache.x),maxX);cache.y=Math.min(Math.max(-maxY,cache.y),maxY);
 
 // 휴대폰의 작은 판: 낮은 화면에서 색 고르는 줄이 맨 윗줄 순간을 덮으면 그만큼만 내린다. 아래가 모자라면 그만큼 줄인다. 안 덮으면 자리는 그대로다.
 const row=area.querySelector('.variant'),twigs=[...surface.querySelectorAll('.twig')];
 if(!phoneSmall(mode,area.clientHeight)){cache.k=1;cache.down=0}
 else if(row&&twigs.length&&cache.z===1&&!cache.x&&!cache.y){
  // 자라는 움직임이 끝난 자리로 잰다: 보이는 크기가 아니라 놓인 자리(가지의 가운데)로 셈한다.
  const W=area.clientWidth,H=area.clientHeight,l=row.offsetLeft,u=l+row.offsetWidth,v=row.offsetTop+row.offsetHeight+3,spots=twigs.map(t=>{const h=(t.firstElementChild?.offsetHeight||t.offsetHeight)/2*z*(t.classList.contains('bigfruit')?1.21:1),w=t.offsetWidth/2*z,x=W/2+(t.offsetLeft-surface.offsetWidth/2)*z,y=H/2+(t.offsetTop-surface.offsetHeight/2)*z;return {l:x-w,r:x+w,t:y-h,b:y+h}});
  const under=spots.filter(q=>q.l<u&&q.r>l&&q.t<v),need=under.length?Math.max(...under.map(q=>v-q.t)):0,top=Math.min(...spots.map(q=>q.t)),low=Math.max(...spots.map(q=>q.b)),slack=Math.max(0,H-4-low);
  cache.k=need>slack?Math.max(.7,1-(need-slack)/(low-top)):1;cache.down=need?Math.max(0,top+need-H/2-(top-H/2)*cache.k):0
 }
 place(cache.k||1,cache.down||0);surface.style.setProperty('--z',z);if(pk){const pc=area.querySelector('[data-z="0"]');if(pc)pc.textContent=Math.round(cache.z*100)+'%';area.style.touchAction=cache.z>1.02?'none':'pan-y'}
 }
 paint();const lit=surface.querySelector("[aria-pressed=true]");if(free&&lit&&cache.lit!==selected){cache.lit=selected;const r=lit.getBoundingClientRect(),a=area.getBoundingClientRect();cache.x+=a.left+a.width/2-r.left-r.width/2;cache.y+=a.top+a.height/2-r.top-r.height/2;paint()}host._ro?.disconnect();host._ro=new ResizeObserver(paint);host._ro.observe(area);
 let point,drag=false;
 // 휴대폰: 두 손가락으로 벌리면 그 자리를 붙잡고 커진다
 if(pk){
  const tips=new Map();let far=0;const grow=(v,x,y)=>{const was=cache.z,a=area.getBoundingClientRect();cache.z=Math.min(4,Math.max(.55,v));const k=cache.z/was,cx=x-a.left-a.width/2,cy=y-a.top-a.height/2;cache.x=cx-(cx-cache.x)*k;cache.y=cy-(cy-cache.y)*k;paint()},two=()=>{const [p,q]=[...tips.values()];return [Math.hypot(p.clientX-q.clientX,p.clientY-q.clientY),(p.clientX+q.clientX)/2,(p.clientY+q.clientY)/2]};
  area.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')return;if(e.isPrimary)tips.clear();tips.set(e.pointerId,e);if(tips.size===2){[far]=two();point=null;drag=true}},true);
  area.addEventListener('pointermove',e=>{if(!tips.has(e.pointerId))return;tips.set(e.pointerId,e);if(tips.size!==2)return;const [d,x,y]=two();point=null;if(far)grow(cache.z*d/far,x,y);far=d;e.stopPropagation()},true);
  for(const k of ['pointerup','pointercancel'])area.addEventListener(k,e=>{tips.delete(e.pointerId);far=0},true);
  area.addEventListener('touchmove',e=>{if(e.touches.length>1)e.preventDefault()},{passive:false})
 }
 area.onpointerdown=e=>{if(e.target.closest('.zoom,.slip,.dot,.tieHit'))return;point=[e.clientX,e.clientY,cache.x,cache.y];drag=false};
 area.onpointermove=e=>{if(!point)return;if(area.dataset.lift){point=null;return}const x=e.clientX-point[0],y=e.clientY-point[1];if(Math.hypot(x,y)>5){drag=true;area.setPointerCapture(e.pointerId);cache.x=point[2]+x;cache.y=point[3]+y;paint()}};
 area.onpointerup=area.onpointercancel=()=>point=null;
 area.addEventListener('click',e=>{if(drag){e.stopPropagation();drag=false}},true);
 area.querySelectorAll('[data-z]').forEach(b=>b.onclick=()=>{const v=+b.dataset.z;cache.z=v?Math.min(4,Math.max(.55,cache.z*v)):1;if(!v)cache.x=cache.y=0;paint()})
}
// 카드 몸통을 끌어 다른 카드에 놓으면 둘의 차례가 바뀐다. before(두 카드의 순번) 은 바꾸기 직전에 부른다.
export function swap({host,tree,order,hold},grip,card,before=()=>{},own=false){
 if(!order)return;const area=host.querySelector('.canvas'),at=el=>+(el.dataset.pick??el.querySelector('[data-pick]').dataset.pick);
 area.classList.add('swaps');
 swappable(area,{grip,card,own,hold,done(a,b){
  const i=at(a),j=at(b),keys=tree.items.map(m=>m.momentKey),was=new Map([...host.querySelectorAll('.node[data-pick]')].map(el=>[keys[+el.dataset.pick],el.getBoundingClientRect()]));
  before(i,j);[keys[i],keys[j]]=[keys[j],keys[i]];order(keys);
  // 바뀐 둘은 있던 자리에서 새 자리로 미끄러진다.
  for(const el of host.querySelectorAll('.node[data-pick]')){const k=keys[+el.dataset.pick],r=was.get(k),q=el.getBoundingClientRect();if(!r||Math.hypot(r.x-q.x,r.y-q.y)<3||reduced())continue;const z=q.width/el.offsetWidth||1;el.animate([{transform:'translate('+(r.x-q.x)/z+'px,'+(r.y-q.y)/z+'px)'},{transform:'none'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'})}
 }})
}
const treeState=new WeakMap();
export const zoom='<div class="zoom"><button data-z=".78" aria-label="'+esc(T('zoomOut'))+'">−</button><button data-z="0">'+esc(T('fit'))+'</button><button data-z="1.28" aria-label="'+esc(T('zoomIn'))+'">＋</button></div>';
// 나무: 줄기에서 가지가 올라가 순간이 달린다. 담을 때마다 새싹이 하나 붙고, 뒤에 담은 것이 늘수록 잎 → 꽃봉오리 → 꽃으로 자란다(마인드맵의 자람과 같은 그림).
export function loveDraw(host,t,o){
 mount(host,t,o,'love',({rows,start,mascot,plus,tree,tile})=>{
 const count=rows.length,extra=!!plus&&count<30,k=count+Number(extra),size=k>13?92:k>7?130:161,cx=520,cy=655,all=tree.items.length,full=all>=30,kind=tree.variety??(tree.characterId===1?2:tree.characterId===2?1:0);let lines='',nodes='';
 for(let i=0;i<k;i++){
 const cols=k<=3?k:k<=6?3:k<=12?4:k<=20?5:6,r=Math.floor(i/cols),num=Math.min(cols,k-r*cols),layers=Math.ceil(k/cols),ix=start+i;
 const x=cx+(i%cols-(num-1)/2)*Math.min(305,850/Math.max(1,num-1))+(r%2?20:-12),y=(layers===1?300:layers===2?176+r*280:126+r*(441/(layers-1)))+(i%2?26:-8);
 lines+='<path d="M'+cx+' '+cy+'C520 '+(y+105)+' '+(x+(cx-x)*.25)+' '+(y+195)+' '+x+' '+y+'" style="animation-delay:'+i*.017+'s"/>';
 nodes+='<div class="twig '+(ix===tree.round?.big?'bigfruit':'')+'" style="left:'+x+'px;top:'+y+'px;width:'+size+'px;--delay:'+i*.024+'s;--k:'+i%8+'">'+(i===count?plus:tile(ix)+'<svg class="mark" data-g="'+grown(all-1-ix,full)+'" viewBox="0 0 24 24" aria-hidden="true">'+marks[grown(all-1-ix,full)]+'</svg>')+'</div>'
 }
 return '<div class="field type'+kind+'"><svg viewBox="0 0 1040 840"><path class="trunk" d="M520 760Q482 605 520 470"/>'+lines+'</svg>'+nodes+'<div class="resident">'+mascot+'</div></div>'+zoom+'<div class="variant">'+[T('lime'),T('sun'),T('flower')].map((s,i)=>'<button data-type="'+i+'" aria-pressed="'+(i===kind)+'">'+s+'</button>').join('')+'</div>'
 },ctx=>{pan(ctx);swap(ctx,'.node[data-pick]','.node[data-pick]');host.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{t.variety=+b.dataset.type;ctx.onLook({variety:t.variety});loveDraw(host,t,o);host.classList.add('calm')})})
}
// 7차(100번 3-2 · 3-3): 한 줄(책꽂이의 책등 · 서재의 점 줄)을 끌어 순서를 바꾼다. 글 · 메뉴 없이 손으로만.
//   press: 길게 눌러야 들림(그 줄이 원래 끌어서 넘기는 줄일 때). 아니면 마우스는 7px 움직이면, 손가락은 길게 눌러야 들린다.
//   놓은 자리의 것 앞(오른쪽으로 끌면 뒤)에 끼워 넣고 order(새 차례의 번호들) 을 부른다.
export function dragOrder(row,sel,{items,order,hold=()=>{},press=false,index=el=>+el.dataset.pick}){
 if(!order||row.dataset.dragOrder)return;row.dataset.dragOrder='1';
 const root=row.getRootNode();
 row.addEventListener('pointerdown',e=>{
  const from=e.target.closest(sel);if(!from||e.button||!row.contains(from))return;
  const x0=e.clientX,y0=e.clientY,slow=press||e.pointerType==='touch';let lifted=false,over=null,timer=0;
  const lift=()=>{lifted=true;row.dataset.lift='1';hold(true);from.classList.add('lifted');from.style.pointerEvents='none';navigator.vibrate?.(10)};      // 끄는 것 밑을 보도록
  if(slow)timer=setTimeout(lift,400);
  const move=ev=>{
   const dx=ev.clientX-x0,dy=ev.clientY-y0;
   if(!lifted){if(Math.hypot(dx,dy)<7)return;if(slow){clearTimeout(timer);off();return}lift()}
   ev.preventDefault();ev.stopPropagation();from.style.translate=dx+'px '+dy*.25+'px';
   const hit=root.elementFromPoint(ev.clientX,ev.clientY)?.closest?.(sel),to=hit&&hit!==from&&row.contains(hit)?hit:null;
   if(to!==over){over?.classList.remove('aim');over=to;over?.classList.add('aim')}
  };
  const up=ev=>{
   clearTimeout(timer);off();if(!lifted)return;ev.stopPropagation();
   from.style.translate='';from.style.pointerEvents='';from.classList.remove('lifted');over?.classList.remove('aim');delete row.dataset.lift;
   const swallow=c=>{c.stopPropagation();c.preventDefault()};row.addEventListener('click',swallow,{capture:true,once:true});setTimeout(()=>row.removeEventListener('click',swallow,true),400);
   if(over&&ev.type==='pointerup'){const i=index(from),j=index(over),keys=items.map(m=>m.momentKey),[k]=keys.splice(i,1);keys.splice(j,0,k);hold(false,true);order(keys)}else hold(false)
  };
  const off=()=>{removeEventListener('pointermove',move,true);removeEventListener('pointerup',up,true);removeEventListener('pointercancel',up,true)};
  addEventListener('pointermove',move,true);addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true)
 },true);
 row.addEventListener('touchmove',e=>{if(row.dataset.lift)e.preventDefault()},{passive:false})
}
