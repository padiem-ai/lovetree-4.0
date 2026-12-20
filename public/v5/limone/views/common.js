import {lemon,icon,esc,photo} from './kit.js';
export function mount(host,tree,options,kind,html,init=()=>{}){
 const {selected=0,onPick,onAdd,mode='small'}=options;
 const items=tree.items,n=items.length,start=options.from??Math.floor(selected/30)*30,rows=items.slice(start,start+30);
 const move=i=>onPick((i+n)%n),can=!!onAdd&&rows.length<30,mascot=lemon(tree.characterId||0);
 // 메모가 있는 순간에는 작은 종이가 붙는다(memo.js 가 잡고 옮긴다).
 const slip=m=>m.memo?'<em class="slip" data-fold="'+(tree.fold?.[m.momentKey]||'')+'" data-slip="'+m.momentKey+'">'+esc(m.memo)+'</em>':'';
 const tile=(i,k='',big=false)=>'<button class="node '+k+'" data-pick="'+i+'" aria-label="'+esc(items[i].label||T('nthMoment',i+1))+'" aria-pressed="'+(i===selected)+'">'+photo(items[i],big)+'<u>'+(i+1)+'</u>'+slip(items[i])+'</button>';
 const plus=can?'<button class="bud" data-add aria-label="'+esc(T('saveOnAnEmptyBranch'))+'">+</button>':'';
 const ctx={host,tree,items,n,rows,start,selected,mode,tile,plus,mascot,move,slip,onAdd,onLook:options.onLook||(()=>{}),can:!!options.onLook};
 host.className='shape '+kind+' '+mode+(options.onLook?' can':'');
 host.innerHTML='<div class="canvas">'+html(ctx)+'</div>';
 host.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>move(+b.dataset.pick));
 host.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>onAdd());
 init(ctx)
}
export function pan({host,tree,mode,selected,start},free=false){
 const area=host.querySelector('.canvas'),surface=area.querySelector('.field'),key=mode+host.className.split(' ')[1]+':'+start;
 treeState.has(tree)||treeState.set(tree,{});
 const bag=treeState.get(tree);
 const cache=bag[key]||{x:0,y:0,z:1};bag[key]=cache;
 function paint(){
 if(!area.clientWidth||!surface.offsetWidth)return;      // 아직 보이지 않으면 크기를 잴 수 없다
 const fit=Math.min(area.clientWidth/surface.offsetWidth,(free?area.clientHeight:Math.max(100,area.clientHeight-(mode==='full'?24:8)))/surface.offsetHeight);
 const z=free?Math.max(fit,.79)*cache.z:fit*cache.z;
 const maxX=Math.max(0,(surface.offsetWidth*z-area.clientWidth)/2)+42,maxY=Math.max(0,(surface.offsetHeight*z-area.clientHeight)/2)+42;
 cache.x=Math.min(Math.max(-maxX,cache.x),maxX);cache.y=Math.min(Math.max(-maxY,cache.y),maxY);
 surface.style.transform='translate(-50%,-50%) translate('+cache.x+'px,'+cache.y+'px) scale('+z+')';surface.style.setProperty('--z',z)
 }
 paint();const lit=surface.querySelector("[aria-pressed=true]");if(free&&lit&&cache.lit!==selected){cache.lit=selected;const r=lit.getBoundingClientRect(),a=area.getBoundingClientRect();cache.x+=a.left+a.width/2-r.left-r.width/2;cache.y+=a.top+a.height/2-r.top-r.height/2;paint()}host._ro?.disconnect();host._ro=new ResizeObserver(paint);host._ro.observe(area);
 let point,drag=false;
 area.onpointerdown=e=>{if(e.target.closest('.zoom,.slip'))return;point=[e.clientX,e.clientY,cache.x,cache.y];drag=false};
 area.onpointermove=e=>{if(!point)return;const x=e.clientX-point[0],y=e.clientY-point[1];if(Math.hypot(x,y)>5){drag=true;area.setPointerCapture(e.pointerId);cache.x=point[2]+x;cache.y=point[3]+y;paint()}};
 area.onpointerup=area.onpointercancel=()=>point=null;
 area.addEventListener('click',e=>{if(drag){e.stopPropagation();drag=false}},true);
 area.querySelectorAll('[data-z]').forEach(b=>b.onclick=()=>{const v=+b.dataset.z;cache.z=v?Math.min(4,Math.max(.55,cache.z*v)):1;if(!v)cache.x=cache.y=0;paint()})
}
const treeState=new WeakMap();
export const zoom='<div class="zoom"><button data-z=".78" aria-label="'+esc(T('zoomOut'))+'">−</button><button data-z="0">'+esc(T('fit'))+'</button><button data-z="1.28" aria-label="'+esc(T('zoomIn'))+'">＋</button></div>';
export function mapDraw(host,t,o,mind){
 mount(host,t,o,mind?'mind':'love',({rows,start,selected,mascot,plus,tree,tile})=>{
 const count=rows.length,extra=!!plus&&count<30,k=count+Number(extra),big=k>13;
 const size=big?92:k>7?130:mind&&k<6?205:161;
 const cx=520,cy=mind?422:655;let lines='',nodes='',lit='';
 for(let i=0;i<k;i++){
 let x,y,mid;
 if(mind){
 const inner=k>10?Math.floor(k*.36):0,inset=i<inner;
 const a=(i-(inset?0:inner))*2*Math.PI/(inset?inner:k-inner)-Math.PI/2+(inset?.23:0);
 x=cx+Math.cos(a)*(inset?230:411);y=cy+Math.sin(a)*(inset?174:313);
 mid='Q'+cx+' '+(cy+(y-cy)*.58)+' '+x+' '+y;
 }else{
 const cols=k<=3?k:k<=6?3:k<=12?4:k<=20?5:6;
 const r=Math.floor(i/cols),num=Math.min(cols,k-r*cols),layers=Math.ceil(k/cols);
 x=cx+(i%cols-(num-1)/2)*Math.min(305,850/Math.max(1,num-1))+(r%2?20:-12);
 y=layers===1?300:layers===2?176+r*280:126+r*(441/(layers-1));y+=i%2?26:-8;
 mid='C520 '+(y+105)+' '+(x+(cx-x)*.25)+' '+(y+195)+' '+x+' '+y
 }
 const ix=start+i,large=ix===tree.round?.big,d='M'+cx+' '+cy+mid;
 // 마인드맵은 1.3초에 펼쳐진다: 선이 먼저 닿고 그 끝에서 카드가 톡 펴진다(안쪽 고리 → 바깥 고리).
 const in1=k>10?Math.floor(k*.36):0,from=!in1?.15+.5*i/k:i<in1?.15+.12*i/in1:.44+.22*(i-in1)/(k-in1),at=((from+.15)*1.3).toFixed(3)+'s';
 lines+=mind?'<path class="ray'+(ix===selected&&i<count?' lit':'')+'" pathLength="1" d="'+d+'" style="--from:'+(from*1.3).toFixed(3)+'s"/>':'<path d="'+d+'" style="animation-delay:'+i*.017+'s"/>';
 if(mind&&ix===selected&&i<count)lit='<path class="flow" d="'+d+'"/><path class="comet" pathLength="1" d="'+d+'"/>';
 nodes+='<div class="twig '+(large?'bigfruit':'')+'" style="left:'+x+'px;top:'+y+'px;width:'+size+'px;--delay:'+i*.024+'s;--at:'+at+';--k:'+i%8+'">'+(i===count?plus:tile(ix))+'</div>'
 }
 return '<div class="field type'+(tree.variety??(tree.characterId===1?2:tree.characterId===2?1:0))+'"><svg viewBox="0 0 1040 840">'+(!mind?'<path class="trunk" d="M520 760Q482 605 520 470"/>':'')+lines+lit+'</svg>'+nodes+'<div class="resident">'+mascot+'</div></div>'+zoom+'<div class="variant">'+(mind?'': [T('lime'),T('sun'),T('flower')].map((s,i)=>'<button data-type="'+i+'" aria-pressed="'+(i===(tree.variety??(tree.characterId===1?2:tree.characterId===2?1:0)))+'">'+s+'</button>').join(''))+'</div>'
 },ctx=>{pan(ctx);host.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{t.variety=+b.dataset.type;ctx.onLook({variety:t.variety});mapDraw(host,t,o,mind);host.classList.add('calm')})})
}
