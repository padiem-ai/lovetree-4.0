// [트리] 화면(디자인 11판 browse.js). 주소 /v51/trees. 엮은 것만 있다: 칩 한 줄과 [골라서 이어 보기] → 보다 만 트리 → 팔로우한 러비의 새 트리 → 트리들.
//   처음 열 때 받는다. 전의 차례 · 나라 · 기간 · 찾기 · 보는 모양 다섯은 browse.js 에 남아 있다(화면에서는 부르지 않는다).
import {FW} from './flow11-words.js';
import * as F from './flow11.js';
import * as Shelf from './shelf-star.js';
const page=$('treesPage'),body=$('trBody'),tools=$('trTools'),none=$('trNone'),{el,button}=LT,PAGE=12;
let all=[],follows=new Set(),turn=0,loaded=0,owner='',rev=0,chip='',cs=[],open={n:0},rows=[],failed=false,held='';
Back51.keep('트리 칩',()=>chip,v=>{chip=held=String(v)});Back51.keep('트리 쪽',()=>open.n,v=>{open.n=Math.max(0,v|0)});
const div=(cls,...n)=>{const d=el('div',cls);d.append(...n);return d},likes=t=>(t.moments||[]).reduce((n,m)=>n+(m.likes||0),0),says=t=>(t.moments||[]).reduce((n,m)=>n+(m.comments||0),0),born=t=>{const l=[t.firstSavedAt,...(t.moments||[]).map(m=>m.at)].filter(x=>x>0);return l.length?Math.min(...l):0};
const starred=t=>t.shelf?Shelf.has(t):Pool.starred(t.key),canStar=t=>t.shelf?Shelf.live():!!t.who&&t.who!==Store.nick&&Pool.live(),person=who=>LT.go(who===Store.nick?'/space':'/lovee?n='+encodeURIComponent(who));
function star(t){
 const b=button('star trStar','',async e=>{      // trStar · vCard: 안내 친구(guide.js)가 짚는 이름
  e.stopPropagation();if(b.disabled)return;b.disabled=true;
  try{await(t.shelf?Shelf.flip(t):Pool.star(t.key,!Pool.starred(t.key)))}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
  b.disabled=false;paint();if(chip==='star'&&!page.hidden)list()
 },T('favorites')+' · '+t.name),paint=()=>b.setAttribute('aria-pressed',String(starred(t)));
 b.innerHTML='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.700 5.800 6.300.800-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.800Z"/></svg>';paint();return b
}
function card(t,i=0){
 const d=el('div','cover '+(i%2?'odd':'')),b=button('vCard','',()=>Card.openTree(t)),img=LT.pic(el('img'),F.shown(t)[0]||{}),who=t.who?button('by','',()=>person(t.who)):el('span','by'),say=LT.list(likes(t)&&T('heartsN',likes(t)),says(t)&&T('commentsN',says(t))),most=t.study?'':Feel51.top(F.shown(t),k=>Feel51.plain(t.looks?.feelNames?.[k])||Feel51.first(k))?.w||'';img.alt='';
 b.append(img,el('strong','',t.name));b.title=t.name;d.dataset.k=t.key;
 if(t.who){who.append(Lovee.avatar(t.who),el('span','',t.who===Store.nick?t.who:Sift.say('treeOf','',t.who)||t.who));who.title=t.who}else if(t.shelf){const f=el('img','face');f.src=LT.lemon(t.characterId);f.alt='';who.append(f);if(t.crew){if(t.room)who.append(el('span','',Sift.say('treeOf','',t.crew)||t.crew));who.title='러브트리 친구 · '+t.crew}}
 const tg=F.tagRow(t);d.append(b,...(tg?[tg]:[]),div('coverFoot',who,el('b','treeN',FW('count',{n:F.shown(t).length})),...(canStar(t)?[star(t)]:[])));if(most||say)d.append(div('coverInfo',...(most?[el('i','feel',most)]:[]),...(say?[el('small','',say)]:[])));return d
}
async function load(){
 await Safe.ready();rev=Safe.rev;const [got,given]=await Promise.all([F.pool(),F.shelf(),Store.nick?Pool.favorites().catch(()=>{}):0,Shelf.load(!!Store.nick&&Lang.now==='ko'&&Pool.live())]);
 follows=new Set(got.follows);all=[...given,...got.trees];
 loaded=performance.now();owner=Store.nick||''
}
const inTaste=(k,t)=>F.shown(t).some(m=>F.fits(k,m,t));
const liveChips=()=>{const n=k=>all.reduce((a,t)=>a+(inTaste(k,t)?1:0),0),a=[['',FW('all')],...(follows.size?[['follow',FW('follow')]]:[]),...(all.some(starred)?[['star',FW('star')]]:[]),...(all.some(t=>F.seenAt(t)<99)?[['seen',FW('seen')]]:[])];return [...a,...F.tasteChips(n,11-a.length),['new',FW('fresh')]]};
function build(){
 cs=liveChips();if(!cs.some(c=>c[0]===chip))chip='';const bar=div('bar11',F.chipRow(cs,()=>chip,k=>{chip=k;open.n=0;list()}),button('pick11',FW('go'),()=>Pick.open()));tools.replaceChildren(bar);F.tip(bar)
}
// 여러 트리를 골라 이어 보기: 카드를 누르면 골라지고, 아래 줄에서 차례로 · 섞어서. 하나도 안 고르면 보이는 트리 모두
const Pick=(()=>{
 const on=new Map(),box=div('pickBar11'),say=el('b',''),cards=()=>[...body.querySelectorAll('.cover[data-k]')],by=k=>all.find(t=>t.key===k),go=mix=>()=>{
  const from=(on.size?[...on.values()]:cards().map(c=>by(c.dataset.k)).filter(Boolean)).flatMap(t=>F.shown(t).map(m=>({m,t}))),ks=from.map(x=>x.t.key+' '+x.m.momentKey),label=FW(on.size?'pickedT':'allT');if(!ks.length)return;
  if(mix)for(let i=ks.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[ks[i],ks[j]]=[ks[j],ks[i]]}shut();Reel.take(from);LT.go('/reel',{range:{kind:'cat',label,keys:ks,first:ks[0],fromGrid:true}})};
 box.append(say,button('yes',FW('line'),go(false)),button('line',FW('mix'),go(true)),button('pickX','✕',()=>shut(),T('close')));box.setAttribute('role','group');box.ariaLabel=FW('go');
 const paint=()=>{const n=[...on.values()].reduce((a,t)=>a+F.shown(t).length,0);say.textContent=on.size?FW('picked',{t:on.size,n}):'';cards().forEach(c=>{const v=on.has(c.dataset.k);c.classList.toggle('on11',v);if(box.isConnected)c.querySelector('.vCard')?.setAttribute('aria-pressed',String(v));else c.querySelector('.vCard')?.removeAttribute('aria-pressed')})};
 function shut(){on.clear();body.classList.remove('picking11');box.remove();paint()}
 body.addEventListener('click',e=>{if(!box.isConnected)return;const c=e.target.closest('.cover[data-k]');if(!c)return;e.preventDefault();e.stopPropagation();const k=c.dataset.k;on.has(k)?on.delete(k):on.set(k,by(k));paint()},true);
 return {open(){if(box.isConnected)return shut();page.append(box);body.classList.add('picking11');list()},shut,paint,get on(){return box.isConnected}}
})();
function picks(){
 if(chip==='seen')return all.filter(t=>F.seenAt(t)<99).sort((a,b)=>F.seenAt(a)-F.seenAt(b));if(chip==='new')return all.slice().sort((a,b)=>born(b)-born(a));
 const want=Store.nick?Taste.keys():[],l=all.filter(t=>!chip||(chip==='follow'?follows.has(t.who):chip==='star'?starred(t):inTaste(chip,t))).map(t=>({t,s:Math.log2(1+likes(t))*.6+Math.min(3,want.filter(k=>inTaste(k,t)).length)*1.6+(t.land?2.5:0)})).sort((a,b)=>b.s-a.s||born(b.t)-born(a.t)).map(x=>x.t);
 // 같은 러비는 한 쪽에 셋까지. 넘치는 것은 다음 쪽으로
 const out=[],rest=l;let size=PAGE+3;while(rest.length){const n=new Map,now=[];for(let i=0;i<rest.length&&now.length<size;){const k=rest[i].who||rest[i].crew||rest[i].key,c=n.get(k)||0;if(c<3){n.set(k,c+1);now.push(...rest.splice(i,1))}else i++}if(now.length<size)now.push(...rest.splice(0,size-now.length));out.push(...now);size=PAGE}return out
}
function list(){
 rows=picks().filter(t=>t.shelf||Safe.shows(t));body.className='trees cover'+(Pick.on?' picking11':'');none.hidden=true;none.replaceChildren();
 if(!rows.length){const i=el('img','face');i.src=LT.lemon('wave');i.alt='';body.replaceChildren();none.hidden=false;none.replaceChildren(i,el('strong','',T('noTrees')));return}
 const cols=Math.max(1,getComputedStyle(body).gridTemplateColumns.split(' ').length);body.replaceChildren(Sift.pages(rows,card,cols*Math.max(3,Math.ceil(PAGE/cols)),open));
 F.sharp();if(!chip&&!Pick.on&&Store.nick)body.prepend(...[F.keepTrees([...Store.trees,...Store.got(),...all]),F.freshTrees(all.filter(t=>!t.shelf&&t.who!==Store.nick),follows)].filter(Boolean));Pick.paint()
}
export async function draw(force=false){
 const mark=++turn,nick=Store.nick||'';
 if(!force&&!failed&&all.length&&owner===nick&&rev===Safe.rev&&performance.now()-loaded<180000){build();list();return}
 if(owner!==nick){chip=held;held='';all=[];rows=[];Pick.shut();body.replaceChildren();tools.replaceChildren()}
 if(!body.firstChild||body.firstElementChild.matches('.ltLoad')){none.hidden=true;none.replaceChildren();body.className='';body.replaceChildren(LT.loader())}
 try{await F.ready;await load();failed=false}catch{if(mark!==turn||page.hidden)return;failed=true;none.hidden=true;const d=div('brNone lvTrouble listTrouble',el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>void draw(true)));d.setAttribute('role','status');body.querySelector('.listTrouble,.ltLoad')?.remove();body.prepend(d);return}
 if(mark!==turn||page.hidden)return;build();list()
}
export const again=()=>{loaded=-1e9;if(!page.hidden)void draw()};
export function drop(){++turn;Pick.shut()}
export const now=()=>rows;
