import {MW} from './music12-words.js';
import {WK} from './work51-words.js';
// [순간] 화면(디자인 11판 moments.js). 주소 /v51/moments. 낱개 영상만 있다: 칩 한 줄 → 이어 보기 → 쇼츠 → 영상 → 지금 뜨는 순간 → 영상 → 비슷한 순간 → 영상.
//   처음 열 때 받는다. 차례는 공감과 내 취향으로 센다. 카드를 누르면 그 순간부터 이어서 튼다(/v51/reel). 전의 차례 · 나라 · 기간 · 찾기는 moments.js 에 남아 있다(화면에서는 부르지 않는다).
import {FW} from './flow11-words.js';
import * as F from './flow11.js';
const page=$('moments'),grid=$('mmGrid'),none=$('mmNone'),bar=$('mmChips'),{el,button}=LT,PAGE=24,WAIT=4000,keyOf=x=>x.t.key+' '+x.m.momentKey;
let all=[],list=[],tall=[],follows=new Set(),drawn=0,turn=0,loaded=0,owner='',rev=0,chip='',cs=[],rows={},failed=false,seed=Math.random()*1e9|0,held='';
Back51.keep('순간 칩',()=>chip,v=>{chip=held=String(v)});Back51.keep('순간 차례',()=>seed,v=>{seed=v|0});
const channel=()=>import('/v51/channel.js');let onAir=false;
const air=on=>{if(!on&&!onAir)return;onAir=on;void channel().then(m=>m.show(on))};
const soon=()=>new Promise(ok=>setTimeout(ok,WAIT)),cards=t=>F.shown(t).filter(m=>!Taste.forgets(m,t)).map(m=>({m,t,tall:!!m.vertical||TikTok51.is(m),likes:m.likes||0}));
const current=(mark,nick)=>mark===turn&&!page.hidden&&(Store.nick||'')===nick;
async function load(mark,nick){
 await Safe.ready();
 if(!current(mark,nick))return false;
 const rv=Safe.rev;
 // 다른 러비들의 것이 늦으면 친구들 것으로 먼저 편다. 늦게 온 것은 보던 카드를 밀지 않고 다음에 다시 담을 때 쓴다
 const job=F.pool();void job.catch(()=>{});
 const shelved=F.shelf(),first=await Promise.race([job,shelved.then(l=>l.length?soon():job)]);
 if(!current(mark,nick))return false;
 const given=await shelved;
 if(!current(mark,nick))return false;
 const got=first||{trees:[],follows:[]},pub=got.trees,others=pub.filter(t=>t.who!==nick),every=[...Store.trees,...Store.got(),...given,...pub];
 const nextFollows=new Set(got.follows),nextAll=[...given,...pub].flatMap(cards);
 let r9=seed;const rnd=()=>{r9=r9+0x6D2B79F5|0;let v=Math.imul(r9^r9>>>15,1|r9);v=v+Math.imul(v^v>>>7,61|v)^v;return((v^v>>>14)>>>0)/4294967296};      // 거슬러 돌아오면 같은 차례로
 for(let i=nextAll.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[nextAll[i],nextAll[j]]=[nextAll[j],nextAll[i]]}
 const want=Store.nick?Taste.keys():[];const rank=x=>x.s=Math.log2(1+x.likes)*.6+Math.min(3,want.filter(k=>F.fits(k,x.m,x.t)).length)*1.6+(x.t.land?2.5:0);nextAll.forEach(rank);
 const hot=Store.nick&&first?await Promise.race([F.hotRow([...Store.trees,...pub]),soon()]):null;
 if(!current(mark,nick))return false;
 follows=nextFollows;all=nextAll;rows={near:F.nearRow(every,[...given,...others]),hot};rev=rv;loaded=first?performance.now():-1e9;owner=nick;failed=false;
 if(!first)void job.then(l=>{
  if(!current(mark,nick)||Safe.rev!==rv)return;
  follows=new Set(l.follows);const more=l.trees.flatMap(cards);more.forEach(rank);all.push(...more)
 },()=>{
  if(!current(mark,nick)||Safe.rev!==rv)return;
  failed=true;failView()
 }).catch(()=>{});
 return true
}
// 한국어 화면의 큰 갈래 넷(디자인 13판): 전체 · 사람 · 작품 · 음악 · 취미. 칩은 [열쇠, 이름, 갈래]이고, 갈래를 누르면 아래 줄이 그 갈래의 칩으로 바뀐다.
// 작품은 별도 목록에서 읽어 엮으며 추천 트리의 꼬리표는 바꾸지 않는다.
const KIN={'':'전체',who:'사람',work:'작품',song:'음악',fun:'취미'},FUN=['sport','beauty','food','travel','nature','game','hobby','study','tech','asmr','money'].map(k=>'f:'+k);
const ko=()=>Lang.now==='ko',someone=x=>People.here(x.m,x.t).length>0,playful=x=>FUN.some(k=>F.fits(k,x.m,x.t));
function kinChips(base,n){
 const mine=F.tasteChips(n,12),keys=Store.nick?Taste.keys():[],fav=k=>{const i=keys.indexOf(k);return i<0?99:i},f=(k,g,name,min=3)=>n(k)>=min?[[k,name||FW(k.slice(2)),g]]:[];
 const who=[...mine.filter(c=>c[0][0]==='p').slice(0,6).map(c=>[...c,'who']),...f('f:kpop','who','아이돌',1),...f('f:fun','who','예능',1),...f('f:react','who','리액션',1)];
 return [...base.map(c=>[...c,'']),
  ...(all.some(someone)?[['g:who','모두','who']]:[]),...who,
  ['tv9',WK('workDrama'),'work'],['film9',WK('workFilm'),'work'],['ai9',WK('workAi'),'work'],...(chip==='bl9'?[['bl9','BL','work']]:[]),...f('f:anime','work'),
  ['stage9',MW('stage'),'song'],['song9',MW('song'),'song'],...f('f:music','song','음악 영상'),
  ...(all.some(playful)?[['g:fun','모두','fun']]:[]),...FUN.filter(k=>n(k)>=3).sort((a,b)=>fav(a)-fav(b)).map(k=>[k,k==='f:study'?'공부 · 언어 · AI':FW(k.slice(2)),'fun'])]
}
const liveChips=()=>{const seen=Recent.clips(),counted=new Map,n=k=>counted.get(k)??counted.set(k,all.reduce((a,x)=>a+(F.fits(k,x.m,x.t)?1:0),0)).get(k),a=[['',FW('all')],...(Store.nick?[['channel',FW('channel')]]:[]),...(follows.size?[['follow',FW('follow')]]:[]),...(all.some(x=>seen.has(x.m.id))?[['seen',FW('seen')]]:[])];return ko()?kinChips([...a,['new',FW('fresh')]],n):[...a,...F.tasteChips(n,11-a.length),['new',FW('fresh')]]};
function build(){
 cs=liveChips();if(!cs.some(c=>c[0]===chip))chip='';
 bar.className='bar11';
 if(ko()){
  const top=el('nav','kin9'),box=el('div','kinBox');top.ariaLabel='갈래';box.append(top,el('nav','chips11'));
  top.append(...Object.entries(KIN).flatMap(([g,t])=>{const first=cs.find(c=>c[2]===g);if(!g||first){const b=button('',t,()=>stay(g?first[0]:''));b.dataset.g=g;if(!g)b.dataset.k='';return [b]}return []}));
  box.addEventListener('keydown',arrows);bar.replaceChildren(box);kinShow();
  if(document.documentElement.dataset.shorts!=='hide'){const b=button('short9',FW('shorts'),shortsNow);b.title='쇼츠만 위아래로 넘겨 보기';bar.append(b)}
 }else{bar.replaceChildren(F.chipRow(cs,()=>chip,k=>stay(k)));watching()}
 F.tip(bar)
}
const watching=()=>{const ch=bar.querySelector('[data-k=channel]');if(ch)void channel().then(m=>m.watch(ch))};
const group=()=>cs.find(c=>c[0]===chip)?.[2]||'';
// 갈래 단추는 그대로 두고 아래 줄만 갈래가 달라질 때 바꾼다(누른 단추의 글쇠 자리가 남는다)
function kinShow(){
 const g=group(),box=bar.querySelector('.kinBox');if(!box)return;
 box.firstChild.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.g===g)));
 if(box.lastChild.dataset.g===g)return;
 const row=F.chipRow(cs.filter(c=>c[2]===g&&c[0]),()=>chip,k=>stay(k));row.dataset.g=g;box.lastChild.replaceWith(row);watching()
}
function arrows(e){
 const step={ArrowLeft:-1,ArrowRight:1}[e.key],b=e.target.closest('button');if(!step||!b||e.altKey||e.ctrlKey||e.metaKey)return;
 const next=step<0?b.previousElementSibling:b.nextElementSibling;e.preventDefault();e.stopPropagation();next?.focus()
}
// 고른 칩의 이름. [모두]는 갈래 이름으로 부른다
const chipName=()=>{const c=cs.find(c=>c[0]===chip);return c&&(c[0].startsWith('g:')?KIN[c[2]]:c[1])};
const fitsNow=x=>!chip||(chip==='follow'?follows.has(x.t.who):chip==='new'?!!x.m.at:chip==='g:who'?someone(x):chip==='g:fun'?playful(x):F.fits(chip,x.m,x.t));
// [쇼츠]: 고른 칩의 세로 영상만 위아래로 넘겨 본다. 아무 칩도 안 골랐으면 모든 쇼츠
function shortsNow(){
 if(HALL[chip])return LT.toast(T('noMomentsYet'));
 if(!chip)return LT.go('/reel?shorts',{range:{kind:Taste.keys().length?'taste':'all',short:true,fromGrid:true}});
 const seen=Recent.clips(),l=F.spread(once(all.filter(x=>x.tall&&(chip==='seen'?seen.has(x.m.id):chip!=='channel'&&fitsNow(x))&&Safe.shows(x.t,x.m)).sort((a,b)=>b.s-a.s)),x=>x.t.key);
 if(!l.length)return LT.toast('여기에는 아직 쇼츠가 없어요');
 open(l,l[0],LT.list(FW('shorts'),chipName()))
}
const once=l=>{const s=new Set;return l.filter(x=>!s.has(x.m.id)&&s.add(x.m.id))};
function open(from,x,label){Reel.take(from);LT.go('/reel',{range:{kind:'cat',label,keys:from.map(keyOf),first:keyOf(x),fromGrid:true}})}
// 첫 쪽의 열 개: 3 · 6 · 9번째는 회원이 공개한 순간, 나머지는 친구들의 것. 회원의 것이 셋이 안 되면 있는 만큼만, 하나도 없으면 그대로다.
const member=x=>!x.t.shelf&&x.t.who!==Store.nick;
function three(l){const who=new Set,out=[];for(const x of l){const k=x.t.who||x.t.key;if(out.length<3&&!who.has(k)){who.add(k);out.push(x)}}for(const x of l)if(out.length<3&&!out.includes(x))out.push(x);return out}
function seat(l){
 const picks=three(l.filter(member));if(!picks.length||!l.some(x=>x.t.shelf))return l;
 const ids=new Set(picks.map(x=>x.m.id)),rest=l.filter(x=>!ids.has(x.m.id)),head=rest.filter(x=>x.t.shelf).slice(0,10-picks.length);
 picks.forEach((x,i)=>head.splice(Math.min(head.length,2+i*3),0,x));const used=new Set(head);return [...head,...rest.filter(x=>!used.has(x))]
}
function watch(x){const up=tall.includes(x),t=chipName();open(up?tall:list,x,up?LT.list(FW('shorts'),chip&&t):chip&&t||T('moments'))}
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
 while(drawn<list.length&&(!drawn||near())&&guard++<8){      // 첫 묶음은 늘 편다(누른 칩 자리를 잡느라 목록 끝이 화면 밖에 있을 수 있다)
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
// 12판: 누른 칩이 손 아래 그대로 있게 — 칩 줄의 위 자리를 재고 목록의 최소 높이를 잡아 두고 세 번 맞춘다.
// 사람이 그 사이 손으로 밀면 맞추지 않는다. 화면에 처음 들어올 때와 다른 까닭으로 새로 그릴 때는 맨 위에서 시작한다
const HALL={tv9:'tv',film9:'film',ai9:'ai',bl9:'bl',stage9:'stage',song9:'song'};
let stayNo=0;
function stay(k){
 if(chip===k)return;const mine=++stayNo;
 const y=bar.getBoundingClientRect().top;let moved=false;const stop=()=>{moved=true};
 grid.style.minHeight='140dvh';
 page.addEventListener('wheel',stop,{passive:true,once:true});page.addEventListener('touchstart',stop,{passive:true,once:true});
 chip=k;kinShow();pour();
 const fix=()=>{if(moved||mine!==stayNo)return;const d=bar.getBoundingClientRect().top-y;if(Math.abs(d)>1)page.scrollTop+=d};
 fix();requestAnimationFrame(fix);setTimeout(()=>{fix();if(mine===stayNo)grid.style.minHeight='';page.removeEventListener('wheel',stop);page.removeEventListener('touchstart',stop)},450)
}
const say=(...n)=>{none.style.cssText=n.length>1?'display:flex;flex-direction:column;align-items:center;gap:12px;padding:36px 0':'';none.hidden=!n.length;none.replaceChildren(...n)};
const failView=()=>say(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>void draw(true)));
function pour(){
 const ch=chip==='channel';air(ch);drawn=0;grid.replaceChildren();page.scrollTop=0;if(ch){list=[];tall=[];say();return}
 if(HALL[chip]){
  list=[];tall=[];say();const k=chip,s=el('section','hall12');s.append(el('p','',T('loadingDots')));grid.append(s);
  const here=()=>chip===k&&grid.contains(s);
  void (k==='stage9'||k==='song9'?import('/v51/music12-ui.js'):import('/v51/hall51.js')).then(m=>m.hall(HALL[k])).then(h=>{if(here())s.replaceWith(h)},()=>{if(here())s.replaceChildren(el('p','',T('listLoadFailed')),button('line',T('loadFailedRetry'),pour))});return
 }
 const seen=Recent.clips(),line=['new','seen'].includes(chip),l=(chip==='seen'?all.filter(x=>seen.has(x.m.id)):all.filter(fitsNow)).filter(x=>Safe.shows(x.t,x.m)).sort(chip==='seen'?(a,b)=>seen.get(b.m.id)-seen.get(a.m.id):chip==='new'?(a,b)=>(b.m.at||0)-(a.m.at||0):(a,b)=>b.s-a.s);
 const mix=l=>{if(line)return l;const n=new Map;return l.map(x=>{const c=n.get(x.t.key)||0;n.set(x.t.key,c+1);return {x,s:x.s-c*.9}}).sort((a,b)=>b.s-a.s).map(o=>o.x)},wide=mix(l.filter(x=>!x.tall)),up=mix(l.filter(x=>x.tall)),by=x=>x.t.key;
 // 넓은 영상이 거의 없으면 세로 영상도 같이 편다(빈 화면이 되지 않게). 세로 영상이 쇼츠 한 줄을 만들지 못할 때도 같다
 if(chip==='seen'){list=once(l);tall=[]}else if(wide.length<4||up.length<4&&document.documentElement.dataset.shorts!=='hide'){list=F.spread(once(mix(l)),by);tall=[]}else{list=F.spread(once(wide),by);tall=F.spread(once(up),by)}
 if(!chip)list=seat(list);
 say(...(list.length?[]:[el('span','',chip==='follow'?FW('noFollow'):T('noMomentsYet'))]));more()
}
page.addEventListener('scroll',more,{passive:true});addEventListener('resize',()=>{if(!page.hidden)more()});
export async function draw(force=false){
 const mark=++turn,nick=Store.nick||'';
 if(!force&&!failed&&all.length&&owner===nick&&rev===Safe.rev&&performance.now()-loaded<180000){if(liveChips().join()!==cs.join())build();if(chip==='channel')air(true);else if(!grid.firstChild)pour();else more();Taste.ask();return}      // 보고 돌아오면 칩만 새로
 if(owner!==nick){chip=held;held='';all=[];list=[];tall=[];rows={};follows=new Set();grid.replaceChildren()}
 if(!grid.firstChild&&chip!=='channel')say(el('span','',T('loadingDots')));
 try{await F.ready;if(!(await load(mark,nick)))return}catch{if(!current(mark,nick))return;failed=true;failView();return}
 if(!current(mark,nick)||failed)return;build();pour();Taste.ask()
}
export const again=()=>{loaded=-1e9;if(!page.hidden)void draw()};
export function drop(){++turn;globalThis.Channel51?.stop()}
export function pick(k){const changed=chip!==k;chip=k;if(owner!==(Store.nick||''))held=k;else if(all.length&&!page.hidden){build();pour()}else if(changed&&HALL[k])grid.replaceChildren()}      // 처음 그리기 전에 고른 칸도 지킨다
export const now=()=>list;
