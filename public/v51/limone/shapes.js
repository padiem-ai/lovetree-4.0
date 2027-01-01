// #3063 M4a: 5.1 트리 화면의 보기 연결. 바꾼 보기(회전 카드 · M4a-2 의 마인드맵 · 나무 · 꽃 나무 · 밤 덩굴 · 재생목록 · 벚꽃 나무 · 별밤, M4b 의 보드 · 달력 · 길, v7.3 의 그림책 · 서재 · LP)만 /v51/ 것이고, 나머지 보기는 /v5/ 것을 그대로 불러 쓴다(복사하지 않는다).
// /v5/ 의 shapes.js 와 달리 `stage`(정면에 온 순간을 그 안에서 트는 보기)를 보기에 함께 적는다 — 공용 connect.js 의 Limone.shape 는 stage 를 받지 않아 SHAPES 에 직접 적는다.
import {NAMES,sheet} from '/v5/limone/shapes.js';
import {WIDE,wide,enableWide,pocket} from './views/common.js';
import {draw as mind} from './views/mind.js';
import {draw as love} from './views/love.js';
import {draw as index} from './views/index.js';
import {draw as board} from './views/board.js';
import {draw as lp} from './views/lp.js';
import {draw as calendar} from './views/calendar.js';
import {draw as book} from './views/book.js';
import {draw as wall} from './views/wall.js';
import {bloom} from './views/astratree.js';
import {vine} from './views/bloom.js';
import {draw as list} from './views/list.js';
import {draw as shelf} from './views/shelf.js';
import {draw as statue} from './views/statue.js';
import {register as registerPath} from './views/path.js';
import './views/scenes.js';      // #3063 M4a-2: 벚꽃 나무(blossom) · 별밤(starry) — SHAPES 에 직접 적는다(놀이의 끝 장면을 그대로 쓰는 모양)
export const views={love,bloom,vine,list,mind,index,board,lp,calendar,book,shelf,statue,wall};
// 정면에 온 것을 그 안에서 트는 보기: 트리 화면이 재생기를 이 안으로 옮긴다. 지금은 회전 카드만(나머지는 M4c).
export const STAGES=['index','statue','wall'];
// 넘기기와 틀기가 따로인 보기. 순간을 서른씩 나누지 않고 모두 보이고, 남의 트리에서도 내 화면에서만 순서를 바꿔 볼 수 있다.
const LEAFS=['book','shelf','lp'];
// 보기 겉모양은 /v5/ 것에 회전 카드(정면 재생) 규칙을 한 장 더 얹는다.
export const look=await sheet('/v5/limone/shape.css','/v5/limone/mind.css','/v5/limone/clean-shape.css','/v5/limone/shelf.css','/v51/limone/views51.css'),motion=await sheet('/v5/limone/motion.css','/v51/limone/index51.css','/v51/limone/board51.css','/v51/limone/calendar51.css','/v51/limone/books51.css','/v51/limone/lp51.css','/v51/limone/daynotes51.css','/v51/limone/statue51.css','/v51/limone/wall51.css','/v51/limone/astratree51.css','/v51/limone/phone11.css');
// 넓은 화면의 보기와 겉모양은 모두 준비된 뒤에만 함께 바꾼다.
const PC=new Set(['love','bloom','vine','statue','calendar','lp','index','book','shelf','board','list','wall']);
let pc=null,lpBig=null,room=null,pcViews={},getting=null;
export let cell=null;
export const pcChange=new EventTarget();
async function pcSheet(...names){
 const texts=await Promise.all(names.map(async name=>{
  const response=await fetch('/v51/limone/'+name+'.css');
  if(!response.ok)throw new Error(name);
  const text=await response.text();
  if(!text.trim()||text.trimStart().startsWith('<'))throw new Error(name);
  return text
 }));
 const css=new CSSStyleSheet();
 css.replaceSync(texts.join('\n'));
 return css
}
function fetchPc(){
 return getting??=Promise.all([
  pcSheet('pc-shape','pc-motion','pc-mind','pc-clean','pc-shelf','pc51'),
  pcSheet('pc-lpbig'),pcSheet('pc-shelfroom'),import('./views/pc/index.js'),
  pcSheet('gallery-cell51')
 ]).then(sheets=>{
  [pc,lpBig,room,pcViews,cell]=sheets;
  enableWide()
 },()=>{
  // 그릴 때마다 다시 받지 않는다. 다음에 넓어질 때만 새로 청한다.
  getting=null
 })
}
if(WIDE.matches)await fetchPc();
// 큰 지도의 겉모양과 휴대폰의 전체 보기 규칙: 첫 화면에는 필요 없어 여기서 한 번만 받는다. 못 받으면 다음에 폭이 바뀔 때 다시 청한다.
{const slim=matchMedia('(max-width:760px)'),had=new Set(),dress=()=>{
 const want=[...(slim.matches||WIDE.matches?['mapwide']:[]),...(slim.matches?['phone51']:[])].filter(n=>!had.has(n));if(!want.length)return;want.forEach(n=>had.add(n));
 pcSheet(...want).then(s=>{document.adoptedStyleSheets=[...document.adoptedStyleSheets,s]},()=>want.forEach(n=>had.delete(n)))
};TreeWide.watch(dress);dress()}
let active=wide();
WIDE.addEventListener('change',async()=>{
 if(WIDE.matches)await fetchPc();
 // 받는 동안 폭이 다시 바뀌어도 마지막 배치로 한 번만 바꾼다.
 if(active===wide())return;
 active=wide();
 pcChange.dispatchEvent(new Event('change'));
 // 좁아질 때는 TreeWide.watch 가 그린다. 또 그리면 옮긴 메모가 사라진다.
 if(active)TreePage.repaint()
});
export const pcOn=id=>wide()&&PC.has(id),viewOf=id=>pcOn(id)&&pcViews[id]||views[id],sheetsOf=id=>id==='shelf'?[look,motion,room]:[pc];
// 휴대폰의 트리 화면(pocket51.js)에서 달력과 그림책은 디자인 11판의 보기를 쓴다: 넓은 화면의 보기(views/pc)와 겉모양(pc-*.css)에 디자인 11판의 휴대폰 규칙(phone11b.css)을 얹는다. 그 모양을 휴대폰에서 처음 열 때만 받고, 받는 동안과 못 받았을 때는 앞서의 휴대폰 보기로 그린다.
const PH=new Set(['calendar','book']);let ph=null,phViews={},phGet=null;const phJobs={};
// 달력에서 빈 날을 골라 날짜 메모지를 보는 동안(calPick)에는 5.1 의 휴대폰 달력(메모지 편집기가 있는 앞서의 보기)으로 그린다. 순간이 있는 날을 누르면 고른 날이 비워져 디자인 11판의 보기로 돌아온다.
const phOn=(id,mode,el)=>!!ph&&!!phViews[id]&&pocket(mode)&&!(id==='calendar'&&el?.calPick);
function fetchPh(id){return phJobs[id]??=Promise.all([phGet??=pcSheet('pc-shape','pc-motion','pc-mind','pc-clean','pc-shelf','pc51','phone11b').catch(e=>{phGet=null;throw e}),id==='book'?import('./views/pc/book.js'):import('./views/pc/calendar.js')]).then(([sheet,view])=>{ph=sheet;phViews[id]=view.draw;if(TreePage.tree)TreePage.repaint()},()=>{delete phJobs[id]})}
function wear(root,id,mode,el){const to=phOn(id,mode,el)?[ph]:!pcOn(id)?[look,motion]:id==='lp'&&mode==='full'?[look,motion,lpBig]:sheetsOf(id),mine=[look,motion,pc,lpBig,room,ph],on=root.adoptedStyleSheets,now=on.filter(s=>mine.includes(s));if(now.length===to.length&&to.every(s=>now.includes(s)))return;root.adoptedStyleSheets=[...to,...on.filter(s=>!mine.includes(s))]}
const bags=new Map();       // 트리마다 하나: 확대한 자리, 나무의 빛깔처럼 보는 동안 남는 것
function stage(host){
 if(host.lime?.box.parentNode===host)return host.lime;
 const box=LT.el('div','limeBox'),pages=LT.el('div'),el=document.createElement('div'),root=box.attachShadow({mode:'open'});
 root.adoptedStyleSheets=[look,motion];root.append(el);host.replaceChildren(box,pages);
 // 메모 종이는 모양이 아니라 memo.js 가 받는다.
 root.addEventListener('pointerdown',e=>{const s=e.target.closest('[data-slip]');if(s)Memo.grab(e,{...(s.dataset.loose?{loose:s.dataset.loose}:{from:s.dataset.slip}),text:s.classList.contains('blank')?'':s.textContent,node:s})},true);
 root.addEventListener('click',e=>{if(e.target.closest('[data-slip]')){e.stopPropagation();e.preventDefault()}},true);
 // 손에 들고 있는 동안에는 다시 그리지 않는다. 놓은 뒤에 밀린 것을 한 번 그린다(soon: 바로 다른 순간으로 간다).
 const me={box,el,pages,was:'',held:false,late:false,hold(v,soon){me.held=v;if(!v&&me.late){me.late=false;if(!soon)host.again()}}};
 return host.lime=me
}
for(const [id,name] of Object.entries(NAMES))SHAPES[id]={name,stage:STAGES.includes(id),draw(host,tree,o){
 const at=stage(host);if(PH.has(id)&&!phViews[id]&&pocket(o.mode))fetchPh(id);
 // 달력의 고른 날: 비워지면 메모지 화면을 떠난다. 넓은 화면에서 날을 고른 채 좁아졌으면 그날의 메모지 화면을 그대로 잇는다.
 if(id==='calendar'){const e=at.el;if(e.calPick&&!e.calDay)e.calPick='';if(/ pc$/.test(at.kind||'')&&!pcOn(id)&&e.calDay)e.calPick=e.calDay}
 wear(at.box.shadowRoot,id,o.mode,at.el);at.box.classList.toggle('clean',typeof Clean!=='undefined'&&Clean.on());if(at.held){at.late=true;return}
 // 다른 모양으로 가거나 화면을 떠나면 펼친 책 · 재생기 자리 · 글쇠를 거둔다.
 const el=at.el,kind=id+(pcOn(id)?' pc':phOn(id,o.mode,el)?' ph':''); if(at.kind!==kind){if(/ ph$/.test(kind))el.calDay='';at.kind=kind;el._wall?.stop?.();el._wall=null;el.front?.drop?.();el.front=null;el.cast=null;el.leave?.();el.leave=el.nook=el.esc=el.lit=el.onkeydown=null}
 if(!at.gone){at.gone=new ResizeObserver(()=>{if(!el.clientWidth)el.leave?.()});at.gone.observe(el)}
 // 정면에서 트는 보기도 보통 때는 그림만 그린다. [전체 보기] 일 때만 재생기가 정면에 앉는다.
 if(STAGES.includes(id)){at.was=id;at.el.classList.remove('calm');viewOf(id)(at.el,{...tree,characterId:tree.who},{...o,cast:o.mode==='full'});o.onSeat?.();return}
 if(at.el.front){at.el.front.drop?.();at.el.front=at.el.cast=null}
 const {from}=Grove.at(host,tree,o),key=tree.key||tree.title;
 if(!bags.has(key))bags.set(key,{});
 const bag=Object.assign(bags.get(key),{variety:undefined,fold:undefined,pins:undefined},tree.looks,tree,{characterId:tree.who,round:{big:tree.big}});
 const was=[id,key,from,tree.items.length,o.mode].join(' ');
 if(id==='book'&&!at.was.startsWith([id,key].join(' ')+' '))bag.opened=false;      // 그림책에 들어올 때마다 표지부터
 at.el._ro?.disconnect();
 const pages=Grove.turn(host);if(LEAFS.includes(id)||host.id==='treeShape'&&tree.items.length>30)pages.hidden=true;at.pages.replaceWith(pages);at.pages=pages;host.classList.toggle('paged',!pages.hidden);
 (phOn(id,o.mode,at.el)?phViews[id]:viewOf(id))(at.el,bag,{...o,from,hold:at.hold});
 Pins.draw(host,id,tree);
 if(at.was===was)at.el.classList.add('calm');
 at.was=was
}};
registerPath();      // #3063 M4b: 감정이 변해 가는 길(/v5/ 의 길을 덮는다)
{const road=SHAPES.path,small=road.draw;road.draw=(host,tree,o)=>(wide()?pcViews.path:small)(host,tree,o)}      // #3213: 넓은 화면의 감정길은 views/pc/path.js
// 전체 보기의 꾸미기(dress.js): 그릴 때마다 지금 모양을 알려 준다. 꾸밀 수 없는 모양이면 단추가 숨는다.
if(typeof Dress==='object')for(const [id,s] of Object.entries(SHAPES))if(s){const plain=s.draw;s.draw=(host,tree,o)=>{plain(host,tree,o);Dress.seat(host,id,o.mode,tree,o.onLook)}}
// [모양 바꾸기] 차례: 디자인 v6.17 처럼 벚꽃 나무 · 별밤을 맨 앞에. 새 트리의 기본 모양은 그대로다(shapeOf 기본값 love).
{const first=['blossom','starry'],all=Object.entries(SHAPES);for(const [k] of all)delete SHAPES[k];for(const [k,v] of [...all.filter(([k])=>first.includes(k)),...all.filter(([k])=>!first.includes(k))])SHAPES[k]=v}
TreePage.repaint();
