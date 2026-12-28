// [순간] 화면(디자인 11판 moments.js). 주소 /v51/moments. 낱개 영상만 있다: 칩 한 줄 → 이어 보기 → 쇼츠 → 영상 → 지금 뜨는 순간 → 영상 → 비슷한 순간 → 영상.
//   처음 열 때 받는다. 차례는 공감과 내 취향으로 센다. 카드를 누르면 그 순간부터 이어서 튼다(/v51/reel). 전의 차례 · 나라 · 기간 · 찾기는 moments.js 에 남아 있다(화면에서는 부르지 않는다).
import {FW} from './flow11-words.js';
import * as F from './flow11.js';
const page=$('moments'),grid=$('mmGrid'),none=$('mmNone'),bar=$('mmChips'),{el,button}=LT,PAGE=24,keyOf=x=>x.t.key+' '+x.m.momentKey;
let all=[],list=[],tall=[],follows=new Set(),drawn=0,turn=0,loaded=0,owner='',rev=0,chip='',cs=[],rows={},failed=false,seed=Math.random()*1e9|0,held='';
Back51.keep('순간 칩',()=>chip,v=>{chip=held=String(v)});Back51.keep('순간 차례',()=>seed,v=>{seed=v|0});
const channel=()=>import('/v51/channel.js');let onAir=false;
const air=on=>{if(!on&&!onAir)return;onAir=on;void channel().then(m=>m.show(on))};
async function load(){
 await Safe.ready();rev=Safe.rev;
 const [got,given]=await Promise.all([F.pool(),F.shelf()]),pub=got.trees,others=pub.filter(t=>t.who!==Store.nick),every=[...Store.trees,...Store.got(),...given,...pub];
 follows=new Set(got.follows);
 all=[...given,...pub].flatMap(t=>F.shown(t).filter(m=>!Taste.forgets(m,t)).map(m=>({m,t,tall:!!m.vertical||TikTok51.is(m),likes:m.likes||0})));
 let r9=seed;const rnd=()=>{r9=r9+0x6D2B79F5|0;let v=Math.imul(r9^r9>>>15,1|r9);v=v+Math.imul(v^v>>>7,61|v)^v;return((v^v>>>14)>>>0)/4294967296};      // 거슬러 돌아오면 같은 차례로
 for(let i=all.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
 const want=Store.nick?Taste.keys():[];for(const x of all)x.s=Math.log2(1+x.likes)*.6+Math.min(3,want.filter(k=>F.fits(k,x.m,x.t)).length)*1.6;
 rows={near:F.nearRow(every,[...given,...others]),hot:Store.nick?await F.hotRow([...Store.trees,...pub]):null};loaded=performance.now();owner=Store.nick||''
}
const liveChips=()=>{const seen=Recent.clips(),n=k=>all.reduce((a,x)=>a+(F.fits(k,x.m,x.t)?1:0),0),a=[['',FW('all')],...(Store.nick?[['channel',FW('channel')]]:[]),...(follows.size?[['follow',FW('follow')]]:[]),...(all.some(x=>seen.has(x.m.id))?[['seen',FW('seen')]]:[])];return [...a,...F.tasteChips(n,11-a.length),['new',FW('fresh')]]};
function build(){
 cs=liveChips();if(!cs.some(c=>c[0]===chip))chip='';
 bar.className='bar11';bar.replaceChildren(F.chipRow(cs,()=>chip,k=>{chip=k;pour()}));const ch=bar.querySelector('[data-k=channel]');if(ch)void channel().then(m=>m.watch(ch));F.tip(bar)
}
const fitsNow=x=>!chip||(chip==='follow'?follows.has(x.t.who):chip==='new'?!!x.m.at:F.fits(chip,x.m,x.t));
const once=l=>{const s=new Set;return l.filter(x=>!s.has(x.m.id)&&s.add(x.m.id))};
function open(from,x,label){Reel.take(from);LT.go('/reel',{range:{kind:'cat',label,keys:from.map(keyOf),first:keyOf(x),fromGrid:true}})}
function watch(x){const up=tall.includes(x),t=cs.find(c=>c[0]===chip)?.[1];open(up?tall:list,x,up?LT.list(FW('shorts'),chip&&t):chip&&t||T('moments'))}
// 쇼츠 한 줄. 옆으로 넘기고, [모두 보기]는 위아래로 넘기는 화면
function shorts(){
 const s=el('section','short11'),h=el('header'),r=el('div','rail');h.append(el('h2','',FW('shorts')),button('more11',FW('more'),()=>watch(tall[0])));
 r.append(...tall.slice(0,16).map(x=>{const t=F.line(x)||x.t.name,b=button('','',()=>watch(x)),i=LT.pic(el('img'),x.m);i.alt='';b.append(i,el('b','',t));b.title=t;return b}));s.append(h,r);F.rail(r);return s
}
// 이어 보기: 방금 보던 낱개 영상. 보다 만 트리는 [트리]에 있다
function keep(){const at=Recent.clips(),l=once(all.filter(x=>at.has(x.m.id)).sort((a,b)=>at.get(b.m.id)-at.get(a.m.id))).slice(0,15);return F.row(T('keepWatching'),l.map(x=>Card.moment(x.m,x.t,()=>open(l,x,T('keepWatching')),{line:F.line(x)||x.t.name})))}
const near=()=>$('mmMore').getBoundingClientRect().top<innerHeight+700;
function more(){
 let guard=0;
 while(drawn<list.length&&near()&&guard++<8){
  const part=list.slice(drawn,drawn+PAGE),nodes=part.map(x=>{const b=Card.moment(x.m,x.t,()=>watch(x),{line:F.line(x)||x.t.name}),cell=el('div','mmCell'),dots=x.t.shelf?null:Safe.spot(x.t,x.m,skim,pour);b.title=LT.list(x.t.name,F.line(x));b.dataset.k=keyOf(x);cell.append(b);if(dots)cell.append(dots);return cell});
  if(!drawn){const cols=Math.max(1,getComputedStyle(grid).gridTemplateColumns.split(' ').length),k=cols*(innerWidth>760?2:3),put=(i,n)=>{if(n)nodes.splice(Math.min(nodes.length,i),0,n)};if(!chip){put(k*2,rows.near);put(k,rows.hot)}if(tall.length>3&&document.documentElement.dataset.shorts!=='hide')put(0,shorts());if(!chip&&Store.nick)put(0,keep())}
  drawn+=part.length;grid.append(...nodes);F.sharp()
 }
}
// 신고 · 차단한 것만 바로 뺀다. 보던 자리와 나머지 카드는 그대로 둔다
function skim(){
 const out=x=>!Safe.shows(x.t,x.m),gone=new Set([...list,...tall].filter(out).map(keyOf));if(!gone.size)return;all=all.filter(x=>!gone.has(keyOf(x)));
 const cut=list.slice(0,drawn).filter(out).length;list=list.filter(x=>!out(x));tall=tall.filter(x=>!out(x));drawn-=cut;for(const c of [...grid.querySelectorAll('.mmCell')])if(gone.has(c.firstChild.dataset.k))c.remove();if(!list.length)return pour();more()
}
const say=(...n)=>{none.style.cssText=n.length>1?'display:flex;flex-direction:column;align-items:center;gap:12px;padding:36px 0':'';none.hidden=!n.length;none.replaceChildren(...n)};
function pour(){
 const ch=chip==='channel';air(ch);drawn=0;grid.replaceChildren();page.scrollTop=0;if(ch){list=[];tall=[];say();return}
 const seen=Recent.clips(),line=['new','seen'].includes(chip),l=(chip==='seen'?all.filter(x=>seen.has(x.m.id)):all.filter(fitsNow)).filter(x=>Safe.shows(x.t,x.m)).sort(chip==='seen'?(a,b)=>seen.get(b.m.id)-seen.get(a.m.id):chip==='new'?(a,b)=>(b.m.at||0)-(a.m.at||0):(a,b)=>b.s-a.s);
 const mix=l=>{if(line)return l;const n=new Map;return l.map(x=>{const c=n.get(x.t.key)||0;n.set(x.t.key,c+1);return {x,s:x.s-c*.9}}).sort((a,b)=>b.s-a.s).map(o=>o.x)},wide=mix(l.filter(x=>!x.tall)),up=mix(l.filter(x=>x.tall)),by=x=>x.t.key;
 // 넓은 영상이 거의 없으면 세로 영상도 같이 편다(빈 화면이 되지 않게). 세로 영상이 쇼츠 한 줄을 만들지 못할 때도 같다
 if(chip==='seen'){list=once(l);tall=[]}else if(wide.length<4||up.length<4&&document.documentElement.dataset.shorts!=='hide'){list=F.spread(once(mix(l)),by);tall=[]}else{list=F.spread(once(wide),by);tall=F.spread(once(up),by)}
 say(...(list.length?[]:[el('span','',chip==='follow'?FW('noFollow'):T('noMomentsYet'))]));more()
}
page.addEventListener('scroll',more,{passive:true});addEventListener('resize',()=>{if(!page.hidden)more()});
export async function draw(force=false){
 const mark=++turn,nick=Store.nick||'';
 if(!force&&!failed&&all.length&&owner===nick&&rev===Safe.rev&&performance.now()-loaded<180000){if(liveChips().join()!==cs.join())build();if(chip==='channel')air(true);else if(!grid.firstChild)pour();else more();Taste.ask();return}      // 보고 돌아오면 칩만 새로
 if(owner!==nick){chip=held;held='';all=[];list=[];tall=[];rows={};grid.replaceChildren()}
 if(!grid.firstChild&&chip!=='channel')say(el('span','',T('loadingDots')));
 try{await F.ready;await load();failed=false}catch{if(mark!==turn||page.hidden)return;failed=true;say(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>void draw(true)));return}
 if(mark!==turn||page.hidden)return;build();pour();Taste.ask()
}
export const again=()=>{loaded=-1e9;if(!page.hidden)void draw()};
export function drop(){++turn;globalThis.Channel51?.stop()}
export function pick(k){chip=k;if(all.length&&!page.hidden){build();pour()}}
export const now=()=>list;
