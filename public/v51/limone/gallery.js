// 한 그루, 여러 모습(디자인 limone/branches.js 의 gallery). 대문과 놀이 화면이 같은 것을 쓴다.
// 그림은 새로 그리지 않는다. 트리 화면과 같은 보기(shapes.js)를 640×480 으로 그려 칸에 맞춰 줄인다. 가까이 온 칸만 그린다.
import {esc,photo} from '/v5/limone/views/kit.js';
import {sheet} from '/v5/limone/shapes.js';
import {views,look,motion,pcOn,viewOf,sheetsOf,cell,pcChange} from './shapes.js';
import {wide} from './views/common.js';
import './data51.js';
// ---------- 추천 트리의 차례(확정 디자인 v7.12 limone/data.js · picks2.js) ----------
// 5 와 함께 쓰는 site.js 는 그대로 둔다. 값은 SITE.trees 의 번호다. 번호는 나눈 주소와 댓글이 가리키므로 바꾸지 않고, 대문에 서는 차례만 여기서 정한다.
const at=id=>SITE.trees.findIndex(t=>t.boardId===id),run=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const DENY=1,BINGE=3;      // 옛 열하나 가운데 디자인에도 있는 둘
const ALL=[...run(at('p2_intro'),at('p2_atz7')),DENY,BINGE,...['tt_all','mx_bts','tt_girl','tt_boy','sc_shA','sc_shB','sc_lime','sc_sun','sc_flw','sc_blm','sc_vin','sc_mnA','sc_mnB','sc_brd','sc_cal','sc_lp','sc_book','sc_wall'].map(at)];
// 대문에 보이는 차례(디자인 11판): 케이팝 먼저, 한 팀이 몰리지 않게. 고전 영화와 팝은 뒤로
const FIRST=['p2_atz4','p2_rsc0','p2_atz3','p2_rsc1','p2_bts0','p2_rsc2','p2_drama','p2_atz0','p2_animal','p2_sport','p2_rsc4','p2_atz1'].map(at),BACK=[at('p2_movie'),at('p2_live'),at('p2_toon'),DENY];
export const PICKS=[...FIRST,...ALL.filter(i=>!FIRST.includes(i)&&!BACK.includes(i)),...BACK];
// 한 그루, 여러 모습의 칸마다 여는 예시
const EXAMPLE={blossom:at('p2_rsc0'),starry:BINGE,'love:0':at('sc_lime'),'love:1':at('sc_sun'),'love:2':at('sc_flw'),bloom:at('sc_blm'),vine:at('sc_vin'),'mind:ring':at('sc_mnA'),'mind:line':at('sc_mnB'),index:at('sc_shA'),statue:at('sc_shB'),board:at('sc_brd'),calendar:at('sc_cal'),lp:at('sc_lp'),book:at('sc_book'),shelf:at('sc_book'),wall:at('sc_wall'),'love:8':at('sc_shB'),'love:9':at('tt_girl'),list:at('tt_all')};
// 보드 예시의 실
const TIES=[[0,1,'같은 날 봤어'],[1,2,'이 표정 이어짐'],[0,3,'여기서 입덕'],[3,4,'다시 보기'],[4,5,'최애 순간']].map(([a,b,why])=>({a:'s-sc_brd00'+a,b:'s-sc_brd00'+b,why}));
// ---------- 칸 ----------
const trees=SITE.trees,W=640,H=480,ko=Lang.now==='ko';
// '모양:갈래' — 나무 0 라임 · 8 해 · 9 꽃 · 1 서른 순간 축하 · 2 서른 순간 별, 마인드맵 ring 가운데 · line 감정별
const LIST=['blossom','starry','love:0','love:8','love:9','bloom','vine','mind:ring','mind:line','index','board','calendar','lp','book','shelf','statue','wall','list','love:1','love:2'];
const PALS=['remi','rosie','luna','pangi','lime','moni','tori'];
// 갈래 이름은 한국어 사전에만 있는 것이 있어 다른 말에서는 모양 이름만 쓴다.
const WORD={'love:0':'door51_lime','love:8':'door51_sun','love:9':'door51_flower','love:1':'door51_thirtyTree','love:2':'door51_star','mind:ring':'door51_ring','mind:line':'door51_line'},ONLY_KO=['love:8','love:9','love:1','love:2'];
const nameOf=k=>WORD[k]&&(ko||!ONLY_KO.includes(k))?T(WORD[k]):SHAPES[k.split(':')[0]].name,cheers=k=>k==='love:1'||k==='love:2';
const lookOf=k=>{const [s,v]=k.split(':');return s==='love'?{variety:({8:1,9:2})[v]??+v}:s==='mind'?{way:v}:s==='board'?{board:{ties:TIES}}:{}};
const pick=k=>({t:trees[EXAMPLE[k]],i:EXAMPLE[k]});
const full=i=>Data51.full('s'+i);      // 추천 트리는 처음에 미리보기 세 순간뿐이라, 그리거나 열기 전에 순간 전체를 받는다
async function cheer(k){
 const p=pick(k),send=document.getElementById('cheerSend'),page=document.getElementById('cheer');await full(p.i);
 Cheer.open(p.t,T('n30ThisTreeIsFull'),m=>LT.go('/tree?g=s'+p.i,{at:p.t.moments.indexOf(m),play:true}));send.hidden=true;      // 예시라 보낼 것이 없다
 page.addEventListener('close',()=>{send.hidden=false},{once:true})
}
// 칸에서 입힌 갈래(마인드맵 가운데 · 감정별)는 그때만 쓴다.
export function plain(){for(const t of trees)delete t.looks}
function open(k){
 if(cheers(k))return void cheer(k);
 plain();const p=pick(k);trees[p.i].looks=lookOf(k);LT.go('/tree?g=s'+p.i,{at:0,play:true,wear:k.split(':')[0]})
}
// 컴퓨터 화면의 칸에는 느낌 값도 넘긴다(마인드맵의 가지 · 조각상의 점 색)
export const felt=t=>{const a=asTree(t);if(wide())a.items.forEach((m,i)=>{m.shape=t.moments[i]?.shape||''});return a};
async function paint(k,room){
 const p=pick(k),s=k.split(':')[0];await full(p.i);
 if(!room.isConnected)return;
 if(cheers(k)){
  const canvas=await Cheer.picture(p.t,k==='love:1'?'heart':'star',Math.min(30,p.t.moments.length),T('n30ThisTreeIsFull'),W,H);
  room.replaceChildren(canvas);
  return canvas
 }
 const el=document.createElement('div');
 if(views[s]&&pcOn(s)){      // 컴퓨터 화면: 디자인 v7.12 의 겉모양을 칸마다 따로 입힌다
  const inner=room.shadowRoot||room.attachShadow({mode:'open'}),box=document.createElement('div');inner.adoptedStyleSheets=[...sheetsOf(s),cell];box.className='shrink';box.append(el);inner.replaceChildren(box)
 }else room.replaceChildren(el);
 if(!views[s]){el.className='seat';SHAPES[s].draw(el,{...asTree(p.t),skin:s},{selected:0,onPick(){},mode:'small'});return el}
 viewOf(s)(el,{...felt(p.t),skin:s,characterId:Math.max(0,LEMONS.indexOf(p.t.characterId)),...lookOf(k)},{selected:s==='index'?1:0,onPick(){},hold(){},mode:'small',from:0,...(s==='shelf'?{books:trees.slice(0,5)}:{})})
 return el
}
const css=await sheet('/v5/limone/scene.css','/v51/limone/gallery51.css');
const dress=(host,inside)=>{const r=host.shadowRoot||host.attachShadow({mode:'open'});r.adoptedStyleSheets=[look,motion,css];r.innerHTML=inside;return r};
const scale=r=>r.querySelectorAll('.pic').forEach(p=>{if(p.clientWidth)p.style.setProperty('--scale',(p.clientWidth/W).toFixed(4))});
// more: 처음에는 여덟(휴대폰은 여섯) 칸만 두고 [모양 스무 가지 모두 보기] 로 펼친다(대문). 그 단추의 글이다
export function gallery(host,scroller,more=''){
 const r=dress(host,'<div class="views gallery">'+LIST.map((k,i)=>'<div class="view" data-view="'+k+'"><button type="button" aria-label="'+esc(T('door51_look',{x:nameOf(k)}))+'"><span class="pic"><span class="shrink" inert></span><img class="pal" data-src="/v5/limone/assets/'+PALS[i%7]+'_48.png" alt=""></span></button><b aria-hidden="true">'+esc(nameOf(k))+'</b></div>').join('')+'</div>');
 const grid=r.firstChild,cells=[...grid.children];
 const painted=new Map();
 if(more){
  const few=innerWidth<=760?6:8,b=document.createElement('button');b.type='button';b.className='galMore';b.textContent=more;cells.forEach((c,i)=>{if(i>=few)c.hidden=true});r.append(b);
  b.onclick=()=>{b.remove();cells.filter(c=>c.hidden).forEach((c,i)=>{c.classList.add('late');c.style.animationDelay=i*45+'ms';c.hidden=false});fit();cells[few].querySelector('button').focus({preventScroll:true})}
 }
 async function draw(target){
  const k=target.dataset.view,room=target.querySelector('.shrink'),since=performance.now();
  try{
   const el=await paint(k,room);
   if(el)painted.set(target,{room,el,desktop:wide()})
  }catch(err){
   console.warn(err);
   room.className='flat';
   room.innerHTML=photo(pick(k).t.moments[0])
  }
  // 그림이 다 온 뒤에 카드가 보인다(빈 틀을 보이지 않는다). 오래 걸리면 그대로 보인다.
  const ready=()=>[...(room.shadowRoot||room).querySelectorAll('img')].every(i=>{if(i.loading==='lazy')i.loading='eager';return i.complete});
  function wait(){
   if(!room.isConnected)return;
   if(ready()||performance.now()-since>6000)target.classList.add('ready');
   else setTimeout(wait,120)
  }
  wait()
 }
 const eye=new IntersectionObserver(list=>list.forEach(e=>{
  if(!e.isIntersecting)return;
  eye.unobserve(e.target);
  const face=e.target.querySelector('.pal');
  face.src=face.dataset.src;
  void draw(e.target)
 }),{root:scroller,rootMargin:'300px'});
 // 보이기 전에 미리 받지 않는다. 이미 그린 칸은 마인드맵의 느낌 색까지 새 배치에 맞춘다.
 function refresh(){
  for(const [target,{room,el,desktop}] of painted){
   if(desktop===wide())continue;
   painted.delete(target);
   el.scene?.sc.stop();
   el.leave?.();
   el.front?.drop?.();
   el._wall?.stop?.();
   el._ro?.disconnect();
   room.replaceWith(room.cloneNode(false));
   void draw(target)
  }
 }
 const fit=()=>{
  const w=host.clientWidth;
  if(!w){
   pcChange.removeEventListener('change',refresh);
   return
  }
  pcChange.addEventListener('change',refresh);
  grid.style.setProperty('--cols',w>=560?4:2);
  scale(r);
  refresh()
 };
 new ResizeObserver(fit).observe(host);fit();
 cells.forEach(c=>{eye.observe(c);c.querySelector('button').onclick=()=>open(c.dataset.view)})
}
// ---------- 같은 트리 하나를 여러 모양의 그림으로(대문의 door-easy.js). 위의 칸과 같은 그리기다 ----------
const fanLook=':host{display:block}.fanGrid{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));grid-auto-rows:1fr;gap:12px 14px;height:100%}.fanOne{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column;gap:5px}.fanPic{position:relative;flex:1;min-height:0;border-radius:16px;overflow:hidden;background:color-mix(in srgb,var(--ink) 8%,transparent);--scale:.4}.fanOne b{font-size:16px;font-weight:780;letter-spacing:-.045em;text-align:center}.fanPic .shrink{left:50%;top:50%;width:640px;height:480px;transform:translate(-50%,-50%) scale(var(--scale));transform-origin:50% 50%}@media(max-width:760px){.fanGrid{gap:8px}.fanOne b{font-size:14px}}';
export function pictures(host,kinds,t,cols){
 const r=dress(host,'<style>'+fanLook+'</style><div class="fanGrid" style="--cols:'+cols+'">'+kinds.map(()=>'<div class="fanOne"><span class="fanPic"><span class="shrink" inert></span></span><b></b></div>').join('')+'</div>');
 const cards=[...r.querySelectorAll('.fanOne')],fit=()=>cards.forEach(c=>{const p=c.firstChild;p.style.setProperty('--scale',Math.max(p.clientWidth/W,p.clientHeight/H).toFixed(3))});
 cards.forEach((c,i)=>{
  const k=kinds[i],s=k.split(':')[0],el=document.createElement('div'),box=c.querySelector('.shrink');c.lastChild.textContent=SHAPES[s].name;
  if(!views[s]){el.style.cssText='position:relative;width:640px;height:480px';box.append(el);SHAPES[s].draw(el,{...asTree(t),skin:s},{selected:0,onPick(){},mode:'small'});return}
  if(pcOn(s)){const seat=document.createElement('span'),inner=seat.attachShadow({mode:'open'});seat.style.cssText='display:block;width:640px;height:480px';inner.adoptedStyleSheets=[...sheetsOf(s),cell];inner.append(el);box.append(seat)}else box.append(el);
  viewOf(s)(el,{...felt(t),skin:s,characterId:Math.max(0,LEMONS.indexOf(t.characterId)),...lookOf(k)},{selected:s==='index'?1:0,onPick(){},hold(){},mode:'small',from:0})
 });
 new ResizeObserver(fit).observe(host);fit();return cards
}
