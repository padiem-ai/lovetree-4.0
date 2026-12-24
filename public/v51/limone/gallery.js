// 한 그루, 여러 모습(대문의 16칸 · 디자인 119 · 120번의 차례). 칸마다 러브트리 추천 트리를 그 모양으로 그려 보이고, 누르면 그 트리가 그 모양으로 열린다.
// 그림은 새로 그리지 않는다. 트리 화면과 같은 보기(shapes.js)를 640×480 으로 그려 칸에 맞춰 줄인다. 가까이 온 칸만 그린다.
import {esc,photo} from '/v5/limone/views/kit.js';
import {sheet} from '/v5/limone/shapes.js';
import {views,look,motion} from './shapes.js';
const trees=SITE.trees,W=640,H=480;
const LIST=[['blossom'],['starry'],['love',{variety:0},'door51_lime'],['thirty',null,'door51_thirty'],['bloom'],['vine'],['mind',{way:'ring'},'door51_ring'],['mind',{way:'line'},'door51_line'],['index'],['board'],['calendar'],['lp'],['book'],['shelf'],['statue'],['wall']];
const PALS=['remi','rosie','luna','pangi','lime','moni','tori'],MANY=['statue','wall','shelf','book','lp','board','calendar'];
const nameOf=([k,,key])=>key?T(key):SHAPES[k].name;
// 영상이 많은 추천 트리를 순간이 많이 필요한 모양에 먼저 준다. 모자라면 다시 쓰되 첫 순간을 밀어 같은 그림이 나란히 서지 않게 한다.
// #3194: 새 35 트리 자료에는 전체 영상 수(t.rich)가 있다 — 미리보기 세 순간으로 세지 않는다.
const pick=(()=>{
 const rich=trees.map((t,i)=>({t,i,n:t.rich||new Set(t.moments.map(m=>m.id)).size})).sort((a,b)=>b.n-a.n),good=rich.filter(x=>x.n>=5),pool=good.length>3?good:rich,map=new Map();
 [...LIST].sort((a,b)=>MANY.includes(b[0])-MANY.includes(a[0])).forEach((x,j)=>map.set(x,{...pool[j%pool.length],from:Math.floor(j/pool.length)*2}));
 return x=>map.get(x)
})();
// 서른 순간 축하는 추천 트리들의 서로 다른 순간 서른 개로 보인다(개수를 지어내지 않는다).
const thirty=()=>{const had=new Set(),out=[];for(let k=0;out.length<30&&k<40;k++)for(const t of trees){const m=t.moments[k];if(m&&!had.has(m.momentKey)&&out.length<30){had.add(m.momentKey);out.push(m)}}return {name:T('door51_thirty'),moments:out,characterId:LEMONS[0]}};
function cheer(){
 const send=document.getElementById('cheerSend'),page=document.getElementById('cheer');
 Cheer.open(thirty(),T('door51_thirtySay'));send.hidden=true;      // 예시라 보낼 것이 없다
 page.addEventListener('close',()=>{send.hidden=false},{once:true})
}
// 칸에서 입힌 갈래(마인드맵 가운데 · 감정별)는 그때만 쓴다.
export function plain(){for(const t of trees)delete t.looks}
function open(x){
 if(x[0]==='thirty')return cheer();
 plain();const p=pick(x);if(x[1])trees[p.i].looks={...x[1]};
 LT.go('/tree?g=s'+p.i,{at:0,play:true,wear:x[0]})
}
async function paint(x,room){
 const p=pick(x),el=document.createElement('div');el.className='seat';room.replaceChildren(el);
 if(x[0]!=='thirty')await Data51.full('s'+p.i);   // #3194: 새 35 트리는 미리보기 세 순간뿐 — 칸에 그리기 전에 순간 전체를 받는다
 if(x[0]==='thirty'){el.replaceWith(await Cheer.picture(thirty(),'heart',30,T('n30ThisTreeIsFull'),W,H));return}
 const t={...p.t,moments:[...p.t.moments.slice(p.from),...p.t.moments.slice(0,p.from)]},shown={...asTree(t),skin:x[0],looks:{},...(x[1]||{})},opt={selected:x[0]==='index'?1:0,onPick(){},hold(){},mode:'small',from:0};
 if(views[x[0]])views[x[0]](el,{...shown,characterId:LEMONS.indexOf(t.characterId)},opt);else SHAPES[x[0]].draw(el,shown,opt)
}
const css=await sheet('/v5/limone/scene.css','/v51/limone/gallery51.css');
export function gallery(host,scroller){
 const root=host.attachShadow({mode:'open'});root.adoptedStyleSheets=[look,motion,css];
 root.innerHTML='<ul>'+LIST.map((x,i)=>'<li data-view="'+x[0]+'"><div class="pic" inert aria-hidden="true"><div class="shrink"></div><img class="pal" loading="lazy" src="/v5/limone/assets/'+PALS[i%7]+'_48.png" alt=""></div><button type="button" aria-label="'+esc(T('door51_look',{x:nameOf(x)}))+'"></button><b aria-hidden="true">'+esc(nameOf(x))+'</b></li>').join('')+'</ul>';
 const cells=[...root.querySelectorAll('li')];
 const eye=new IntersectionObserver(list=>list.forEach(async e=>{
  if(!e.isIntersecting)return;eye.unobserve(e.target);
  const x=LIST[cells.indexOf(e.target)],room=e.target.querySelector('.shrink');
  try{await paint(x,room)}catch(err){console.warn(err);room.className='flat';room.innerHTML=photo(pick(x).t.moments[0])}
  e.target.classList.add('ready')
 }),{root:scroller,rootMargin:'250px'});
 const fit=()=>cells.forEach(c=>{const p=c.firstChild;if(p.clientWidth)p.style.setProperty('--scale',(p.clientWidth/W).toFixed(4))});
 new ResizeObserver(fit).observe(host);fit();
 cells.forEach((c,i)=>{eye.observe(c);c.querySelector('button').onclick=()=>open(LIST[i])})
}
