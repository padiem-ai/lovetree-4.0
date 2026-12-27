// [놀이] 화면(디자인 v7.12 plays.js). 주소는 /v51/play, 분야는 /v51/play?c=이름. 손님도 본다.
//   놀이 상자 일곱 → 누구랑 놀까요? → 놀이 열두 장 → 한 그루, 여러 모습. 분야 화면은 칩 줄과 그 분야의 놀이만.
//   예전 주소 /v51/door?p= · ?g= · ?who= · ?play= 와 새 주소의 같은 물음은 편(packs.js)과 놀이판이 그대로 연다.
import {PACKS,WHO} from './packs-index.mjs';
import {gallery} from './gallery.js';
import {boxes,cards,cats,catName} from './playcard.js';
import {sheet} from '/v5/limone/shapes.js';
document.adoptedStyleSheets=[...document.adoptedStyleSheets,await sheet('/v51/limone/playcard51.css','/v51/plays.css')];
const {el,button}=LT,page=document.getElementById('plays'),chipRow=document.getElementById('plChips'),body=document.getElementById('plBody'),ENOUGH=5;
let built='',turn=0;
const cur=()=>cats.find(c=>c.id===new URLSearchParams(location.search).get('c'))||null;
function chips(c){
 chipRow.replaceChildren(...[{id:'',name:T('all')},...cats.map(x=>({id:x.id,name:catName(x)}))].map(x=>{
  const b=button('',x.name,()=>{const to=x.id?'/play?c='+x.id:'/play';if(LT.here()!==to)LT.go(to)});b.dataset.c=x.id;b.setAttribute('aria-pressed',String(x.id===(c?.id||'')));return b}))
}
// ---------- 카드 줄: 화면보다 길면 [‹] [›] 가 나온다. 마우스로 끌어도 넘어간다(디자인 card.js 의 rail) ----------
export function rail(r){
 const box=el('div','railBox');r.before(box);box.append(r);
 const go=d=>button('railGo '+(d<0?'prev':'next'),d<0?'‹':'›',()=>r.scrollBy({left:d*Math.max(200,r.clientWidth*.8),behavior:reduced()?'auto':'smooth'}),T(d<0?'back':'next')),prev=go(-1),next=go(1);box.append(prev,next);
 const fit=()=>{
  const max=r.scrollWidth-r.clientWidth;prev.hidden=max<8||r.scrollLeft<8;next.hidden=max<8||r.scrollLeft>max-8;
  const p=r.querySelector('.vPic'),a=p?.getBoundingClientRect(),o=box.getBoundingClientRect();if(a?.height)box.style.setProperty('--mid',Math.round(a.top-o.top+a.height/2)+'px')
 };
 r.addEventListener('scroll',fit,{passive:true});new ResizeObserver(fit).observe(r);new MutationObserver(()=>requestAnimationFrame(fit)).observe(r,{childList:true});fit();
 let from=null,moved=false;
 r.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&!e.button){from=[e.clientX,r.scrollLeft,e.pointerId];moved=false}});
 r.addEventListener('pointermove',e=>{
  if(!from||e.pointerId!==from[2])return;const dx=e.clientX-from[0];if(!moved&&Math.abs(dx)<8)return;
  if(!moved){moved=true;r.classList.add('dragging');try{r.setPointerCapture(e.pointerId)}catch{}}r.scrollLeft=from[1]-dx
 });
 const up=()=>{from=null;if(moved)setTimeout(()=>{moved=false;r.classList.remove('dragging')},0)};
 r.addEventListener('pointerup',up);r.addEventListener('pointercancel',up);
 r.addEventListener('click',e=>{if(moved){e.stopPropagation();e.preventDefault()}},true);r.addEventListener('dragstart',e=>e.preventDefault())
}
function lane(cls,title,...inside){const s=el('section','lane'+(cls?' '+cls:'')),h=el('header');h.append(el('h2','',title));s.append(h,...inside);return s}
// 체험(?c=cam): 다가가기 · 따라 하기. 그 화면을 처음 열 때 받는다(near.js)
let near=null;
async function cam(mark){
 chipRow.hidden=true;document.title=T('menuNear');if(built==='cam')return;
 try{near??=await import('./near.js')}catch{LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>draw()]);return}
 if(mark!==turn)return;built='cam';near.mount(body);page.scrollTop=0
}
// ---------- 누구랑 놀까요?: 많이 한 그룹부터. 수는 서버가 센 것만 더하고(다섯 사람이 안 되는 편은 서버가 주지 않는다), 없으면 자료의 차례이고 표도 없다 ----------
const mine=w=>PACKS.filter(p=>p.by===w||WHO[p.by]?.of===w);
function groups(){
 const r=el('div','rail'),s=lane('plWho',T('pk_with'),r);
 const fill=people=>{
  const all=Object.entries(WHO).filter(([k,w])=>!w.of&&mine(k).length).map(([k,w],i)=>({k,w,i,n:mine(k).reduce((a,p)=>a+(people.get(p.p)||0),0)})).sort((a,b)=>b.n-a.n||a.i-b.i);
  r.replaceChildren(...all.map((x,i)=>{
   const b=button('pkWho','',()=>Packs51.lobby('',x.k)),im=el('img'),f=el('span'),box=el('u');b.dataset.who=x.k;im.alt='';im.draggable=false;im.src=Packs51.src({id:x.w.face});
   f.append(im);box.append(f);if(x.n>=ENOUGH&&i<3)box.append(el('i','',String(i+1)));b.append(box,el('b','',x.w.n),el('small','',T('pk_games',mine(x.k).length)));return b}))
 };
 fill(new Map());rail(r);
 account.playCounts({packs:true}).then(l=>{const got=new Map((Array.isArray(l)?l:[]).map(x=>[x?.pack,Number(x?.people)||0]));if(got.size&&s.isConnected)fill(got)}).catch(()=>{});
 return s
}
// ---------- 친구들이 해 봤어요: 내가 보낸 놀이를 받아서 한 사람들의 수(서버 기록). 없거나 못 읽으면 줄이 없다 ----------
async function echo(mark){
 const who=body.querySelector('.plWho');if(!who||!Store.nick)return;
 let list=[];try{list=await account.plays({echo:true})}catch{return}
 if(mark!==turn||!who.isConnected)return;body.querySelector('.plEcho')?.remove();
 const rows=(Array.isArray(list)?list:[]).map(x=>({x,t:Store.trees.find(t=>t.key===x.treeId)})).filter(({x,t})=>t&&x.people>0);if(!rows.length)return;
 const r=el('div','rail'),s=lane('plEcho',T('pk_echo'),r);
 r.append(...rows.map(({x,t})=>{
  const said=x.game==='laugh'?LT.list(x.held?T('pk_echoHeld',x.held):'',x.top?T('pk_echoTop',{n:x.top.at,a:x.top.people}):''):x.game==='v'?T('pk_echoBest',x.best||0):'';
  const b=button('pkEcho','',()=>LT.go('/tree?t='+encodeURIComponent(t.key))),im=LT.pic(el('img'),{...t.moments[0],thumb:true}),w=el('span');im.alt='';w.append(el('b','',T('playedN',{n:x.people})),el('small','',t.name));if(said)w.append(el('em','',said));b.append(im,w);return b}));
 who.before(s);rail(r)
}
export function draw(){
 const mark=++turn,inCam=new URLSearchParams(location.search).get('c')==='cam';page.classList.toggle('camOn',inCam);if(inCam)return void cam(mark);
 const c=cur(),sign=(c?.id||'all')+'|'+(Store.nick||'');
 chips(c);chipRow.hidden=!c;document.title=c?catName(c):T('plays');
 if(built!==sign){
  built=sign;
  if(c){const g=el('div','rail');body.replaceChildren(lane('',catName(c),g));g.append(...cards(c.ids));rail(g)}
  else{
   const all=el('div','plCards'),looks=el('div','shapeGrid');all.append(...cards(cats.flatMap(x=>x.ids)));
   body.replaceChildren(boxes(),...(Packs51.has('laugh')?[groups()]:[]),lane('plEvery',T('plays'),all),lane('plShapes',T('oneTreeManyLooks'),looks));
   gallery(looks,page)
  }
  page.scrollTop=0
 }
 if(!c)void echo(mark)
}
