// [순간]과 [트리]가 함께 쓰는 것(디자인 11판 moments.js · browse.js · home.js): 칩 한 줄, 옆으로 넘기는 줄, 이어 보기 · 비슷한 순간 · 지금 뜨는 순간 · 팔로우한 러비의 새 트리.
//   전의 회원 홈에 있던 줄이 여기로 왔다. 순간은 낱개 영상, 트리는 엮은 것이다. 두 화면 가운데 하나를 처음 열 때 받는다.
import {FW} from './flow11-words.js';
import {siteKey} from './shelf-star.js';
const {el,button}=LT,css=Object.assign(document.createElement('link'),{rel:'stylesheet',href:import.meta.resolve('/v51/flow11.css')});
export const ready=new Promise(ok=>{css.onload=css.onerror=ok;document.head.append(css)});
// 둘러보기의 트리: account.browse 는 한 러비의 트리를 하나만 받아 온다. 최근 공개 트리 가운데 빠진 것은 그 트리의 순간을 받아 잇는다
export async function pool(){
 if(!Store.nick)return {trees:[],follows:[]};
 // 설정 [나라]에서 고른 나라의 공개 트리도 함께 받아 표시(land)를 붙인다. 화면은 그것에 웃점을 줘 먼저 보인다(디자인 11판). 못 받으면 차례만 그대로다
 const land=await account.myCountry().catch(()=>''),home=land?Pool.shares({sort:'latest',land}).catch(()=>({rows:[]})):{rows:[]};
 const [got,recent,ours]=await Promise.all([account.browse(),Pool.shares({sort:'latest'}).catch(()=>({rows:[]})),home]),lands=new Set(ours.rows.map(t=>t.key)),near={rows:[...recent.rows,...ours.rows.filter(t=>!recent.rows.some(x=>x.key===t.key))]},trees=(Array.isArray(got.trees)?got.trees:[]).filter(t=>t&&Array.isArray(t.moments)),have=new Set(trees.map(t=>t.key)),more=near.rows.filter(t=>!have.has(t.key)),full=new Map();
 await Pool.each(more,async t=>{const f=await Pool.whole(t.key).catch(()=>null);if(f){await Pool.hearts(f).catch(()=>f);full.set(t.key,{...f,name:t.name,subject:t.subject})}});
 return {trees:[...trees,...more.map(t=>full.get(t.key)).filter(Boolean)].filter(t=>shown(t).length&&Safe.shows(t)).map(t=>lands.has(t.key)?{...t,land:true}:t),follows:new Set((Array.isArray(got.follows)?got.follows:[]).map(f=>f.who).filter(Boolean))}
}
export const shown=t=>(t.moments||[]).filter(m=>!m.out&&!globalThis.Gone51?.has?.(m.id)),latest=t=>Math.max(0,...(t.moments||[]).map(m=>Number(m.at)||0));
// 러브트리 추천 트리. 이름과 한마디가 한국어뿐이라 다른 말에는 넣지 않는다. 틱톡 그림은 끊기면 서버에 다시 묻게 되어 넣지 않는다
//   러브트리 친구들이 심은 트리(crew51.js)가 앞에 선다. 못 받아도 나머지는 보인다
export async function shelf(){
 if(Lang.now!=='ko')return [];const [,crew]=await Promise.all([Data51.all().catch(()=>{}),import('/v51/crew51.js').then(m=>m.load()).catch(()=>[])]);
 return [...crew,...SITE.trees.map((t,i)=>({...t,key:'s'+i,given:'s'+i,shelf:true,starKey:siteKey(t),name:t.title||t.name,who:'',moments:t.moments.filter(m=>/^[\w-]{11}$/.test(m.id||'')&&!TikTok51.is(m)&&!m.tt&&(!m.kind||m.kind==='youtube')).map(m=>m.at?{...m,at:0}:m)})).filter(t=>shown(t).length)]      // 달력 예시의 날짜는 올라온 날이 아니다
}
// 카드의 한 줄. 친구들의 속마음은 제목이 되지 않는다(트리 안에서 따로 보인다)
export const line=x=>x.t.crew?x.m.note||x.m.videoTitle:LT.line(x.m);
// 트리 이름 아래: 누구 · 무엇. 누르면 그 말로 찾는다
export function tagRow(t){
 const l=Lang.now==='ko'?Topic.tags(t):[];if(!l.length)return null;const r=el('div','tagRow');r.append(...l.map(x=>button('',x,e=>{e.stopPropagation();LT.go('/find?q='+encodeURIComponent(x))})));return r
}
// 분야: 트리 이름 · 주제 · 영상 제목 · 한마디에 든 말로 가른다. 내 취향(taste.js)의 아홉 분야보다 잘게 나눈 것이라 칩에서만 쓴다
const KPOP=/방탄|\bBTS\b|에이티즈|ATEEZ|에스파|aespa|아이브|\bIVE\b|아일릿|ILLIT|라이즈|RIIZE|리센느|RESCENE|엔믹스|NMIXX|하츠투하츠|블랙핑크|BLACKPINK|스키즈|스트레이키즈|stray ?kids|\bTXT\b|코르티스|CORTIS|세븐틴|뉴진스|아이돌|직캠|k-?pop|fancam/i;
const FIELDS=new Map(Object.entries({kpop:KPOP,music:/음악|노래|라이브|콘서트|연주|피아노|보컬|뮤직|\bmusic\b|\bsong\b|concert|\bM\/?V\b|official video|j-?pop|\bplaylist\b/i,drama:/드라마|영화|배우|명장면|넷플릭스|디즈니|티빙|웨이브|왓챠|\bnetflix\b|\bOTT\b|drama|movie|film|actor|디카프리오/i,fun:/예능|ㅋㅋ|웃긴|웃참|웃은|브이로그|vlog|funny/i,react:/리액션|\breact(s|ion|ions|ing)?\b/i,sport:/선수|야구|축구|배구|농구|골프|올림픽|olympic|sport|ronaldo|messi|\bNBA\b|\bF1\b/i,beauty:/패션|코디|스타일링|옷장|룩북|메이크업|화장품|화장법|피부|스킨케어|향수|네일|헤어 ?스타일|올리브영|뷰티|\bfashion\b|\boutfit|\bmakeup\b|skin ?care|\bbeauty\b|\blookbook\b/i,food:/먹방|요리|맛집|레시피|베이킹|디저트|mukbang|recipe|cooking/i,nature:/고양이|강아지|멍멍|야옹|판다|반려|바다|자연|\bcats?\b|\bdogs?\b|puppy|kitten|nature/i,asmr:/\bASMR\b|팅글|빗소리|장작/i,anime:/애니|웹툰|만화|지브리|\banime\b|\bmanga\b|ghibli/i,game:/게임|롤드컵|\bgame(play)?\b|esports|e스포츠|마인크래프트|닌텐도/i,travel:/여행|호캉스|캠핑|세계일주|\btravel\b|\btrip\b/i,tech:/아이폰|갤럭시|언박싱|노트북|신제품|로봇|우주|\btech\b|\biphone\b|unboxing|gadget/i,hobby:/뜨개|프라모델|레고|그림 ?그리기|인테리어|\bDIY\b|자동차|\bdiy\b|crafts?\b/i,study:/공부|강의|수업|영어|인공지능|lecture|study|lesson|chatgpt|language model|\bLLM\b/i,money:/투자|주식|경제|부동산|재테크|금리|환율|stock|invest|economy|finance/i}));
export const fits=(k,m,t)=>{const v=k.slice(2),f=k[0]==='f'&&FIELDS.get(v);if(!f)return Taste.fits(k,m,t);const say=[t.name,t.subject,m.videoTitle,m.note].filter(Boolean).join(' ');return f.test(say)&&!(v==='music'&&KPOP.test(say))};
const name=k=>k[0]==='f'&&FIELDS.has(k.slice(2))?FW(k.slice(2)):Taste.name(k);
// 칩: 내 취향이 먼저. 여섯이 안 되면 많은 분야로 채우고, 리액션은 늘 하나. n(열쇠): 그 화면에 있는 개수
export function tasteChips(n,room=8){
 const l=(Store.nick?Taste.keys():[]).filter(k=>k[0]!=='m'&&n(k)>0).slice(0,room),want=Math.min(6,room),re='f:react';
 if(l.length<want)l.push(...[...FIELDS.keys()].map(f=>'f:'+f).filter(k=>!['f:study','f:money'].includes(k)&&!l.includes(k)).map(k=>[k,n(k)]).filter(x=>x[1]>=4).sort((a,b)=>b[1]-a[1]).slice(0,want-l.length).map(x=>x[0]));
 if(!l.includes(re)&&n(re)>3)l.splice(Math.min(room-1,l.length),0,re);
 return l.slice(0,room).map(k=>[k,name(k)])
}
export function chipRow(cs,now,set){
 const row=el('nav','chips11');row.ariaLabel=FW('pick');
 row.append(...cs.map(([k,t])=>{const b=button('',t,()=>{if(now()===k)return;set(k);row.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});b.dataset.k=k;b.setAttribute('aria-pressed',String(k===now()));return b}));return row
}
// 처음 한 번만: 칩이 왜 바뀌는지
export function tip(bar){
 bar.parentElement?.querySelectorAll('.chipTip').forEach(x=>x.remove());if(!Store.nick||readLocal('chipTold')==='1'||!bar.isConnected)return;
 const w=el('p','chipTip'),off=()=>{storeLocal('chipTold','1');document.querySelectorAll('.chipTip').forEach(x=>x.remove())};
 w.append(el('span','',FW('tip')),button('',FW('tipGo'),()=>{off();Taste.open()}),button('',FW('tipOk'),off));bar.after(w)
}
// ---------- 옆으로 넘기는 줄 ----------
// 화면보다 길면 오른쪽에 흰 동그라미 [›] 가 보이고, 넘기면 왼쪽에 [‹] 도 나온다. 마우스로 끌어도 넘어가고, 손가락은 그대로 민다(휴대폰에는 화살표가 없다)
export function rail(r){
 const box=el('div','railBox'),go=d=>button('railGo '+(d<0?'prev':'next'),d<0?'‹':'›',()=>r.scrollBy({left:d*Math.max(200,r.clientWidth*.8),behavior:reduced()?'auto':'smooth'}),T(d<0?'back':'next')),prev=go(-1),next=go(1);r.before(box);box.append(r,prev,next);
 const fit=()=>{const max=r.scrollWidth-r.clientWidth;prev.hidden=max<8||r.scrollLeft<8;next.hidden=max<8||r.scrollLeft>max-8;const p=(r.querySelector('.vPic')||r.querySelector('img'))?.getBoundingClientRect(),o=box.getBoundingClientRect();if(p?.height&&r.querySelector('.vPic'))box.style.setProperty('--mid',Math.round(p.top-o.top+p.height/2)+'px')};
 r.addEventListener('scroll',fit,{passive:true});new ResizeObserver(fit).observe(r);fit();
 let from=null,moved=false;
 r.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&!e.button){from=[e.clientX,r.scrollLeft,e.pointerId];moved=false}});
 r.addEventListener('pointermove',e=>{if(!from||e.pointerId!==from[2])return;const dx=e.clientX-from[0];if(!moved&&Math.abs(dx)<8)return;if(!moved){moved=true;r.classList.add('dragging');try{r.setPointerCapture(e.pointerId)}catch{}}r.scrollLeft=from[1]-dx});
 const up=()=>{from=null;if(moved)setTimeout(()=>{moved=false;r.classList.remove('dragging')},0)};r.addEventListener('pointerup',up);r.addEventListener('pointercancel',up);
 r.addEventListener('click',e=>{if(moved){e.stopPropagation();e.preventDefault()}},true);r.addEventListener('dragstart',e=>e.preventDefault());return r
}
export function row(title,nodes,more){
 if(!nodes.length)return null;const s=el('section','row9h'),h=el('header'),r=el('div','rail');h.append(el('h2','',title));if(more)h.append(button('more11',more[0],more[1]));r.append(...nodes);s.append(h,r);rail(r);return s
}
const srcOf=t=>t.given?'g='+t.given:t.shelf?'g='+t.key:'t='+t.key;
export const seenAt=t=>{const i=Recent.list().findIndex(r=>r.k===srcOf(t));return i<0?99:i};
// 보다 만 트리: 이 기기에서 최근에 본 트리를 보던 순간부터. 어디까지 봤는지 줄로
export const keepTrees=every=>row(T('keepWatching'),Recent.list().map(r=>{
 const t=every.find(t=>srcOf(t)===r.k),ms=t?shown(t):[];if(!ms.length)return null;
 const i=Math.max(0,ms.findIndex(m=>m.momentKey===r.at)),b=Home.treeCard(t,{m:ms[i],act:()=>LT.go('/tree?'+r.k[0]+'='+encodeURIComponent(r.k.slice(2)),{at:ms[i].momentKey,play:true})}),g=el('i','goBar');
 g.append(el('i'));g.style.setProperty('--done',((i+1)/ms.length).toFixed(3));b.querySelector('.vPic').after(g);return b}).filter(Boolean).slice(0,15));
export const freshTrees=(others,who)=>row(FW('newTrees'),others.filter(t=>who.has(t.who)).sort((a,b)=>latest(b)-latest(a)).slice(0,15).map(t=>Home.treeCard(t)));
// 마지막에 본 순간과 같은 사람이 나오는 다른 순간. 다섯이 안 되면 줄이 없다
export function nearRow(every,pool){
 const last=Recent.list()[0],t=last&&every.find(t=>srcOf(t)===last.k),m=t&&(shown(t).find(m=>m.momentKey===last.at)||shown(t)[0]),who=m?People.wide(m,t):[],seen=new Set(m?[m.id]:[]),got=[];
 if(who.length)for(const t of pool)for(const m of shown(t)){if(got.length>=15||seen.has(m.id)||Taste.forgets(m,t)||!People.wide(m,t).some(p=>who.includes(p)))continue;seen.add(m.id);got.push(Home.momentCard(t,m))}
 return got.length>=5?row(FW('near'),got):null
}
// 지금 뜨는 순간: 서버 순위(이번 주, 열 개가 안 되면 모든 기간) 그대로의 차례. 내용은 이미 받은 트리에서만 찾는다
export async function hotRow(every){
 const by=new Map();for(const t of every)if(!t.shelf)for(const m of shown(t))if(!by.has(m.momentKey))by.set(m.momentKey,{t,m});
 const real=async span=>(await Pool.ranks('moments',span).catch(()=>[])).filter(r=>r?.hearts>0).map(r=>by.get(String(r.momentId))).filter(x=>x&&(x.t.mine||Safe.shows(x.t,x.m)));
 let l=await real('week');if(l.length<10)l=await real('all');return row(T('risingMoments'),l.slice(0,15).map(x=>Home.momentCard(x.t,x.m)))
}
// 같은 트리나 같은 러비가 줄줄이 나오지 않게: 이어 보이는 size 칸에 cap 까지
export function spread(rows,who,cap=3,size=15){
 const rest=rows.slice(),out=[];while(rest.length){const n=new Map;for(const x of out.slice(-(size-1)))n.set(who(x),(n.get(who(x))||0)+1);let i=-1;for(let j=0;j<rest.length&&j<400;j++)if((n.get(who(rest[j]))||0)<cap){i=j;break}out.push(...rest.splice(Math.max(0,i),1))}return out
}
// ---------- 휴대폰: 한 줄에 몇 개씩 볼지 ----------
const WAY=[['1','per1','<rect x="3.500" y="4" width="17" height="10" rx="2"/><path d="M4 19h11"/>'],['2','per2','<rect x="3.500" y="5" width="7.500" height="6" rx="1.500"/><rect x="13" y="5" width="7.500" height="6" rx="1.500"/><rect x="3.500" y="14" width="7.500" height="6" rx="1.500"/><rect x="13" y="14" width="7.500" height="6" rx="1.500"/>'],['3','per3','<path d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01" stroke-width="4.600"/>']];
// 크게 볼 때는 큰 그림으로(작은 그림을 늘리면 흐리다)
export const sharp=()=>{if(document.documentElement.dataset.per==='1'&&innerWidth<=760)document.querySelectorAll('#mmGrid img[src$="/mqdefault.jpg"],#trBody img[src$="/mqdefault.jpg"]').forEach(i=>{i.src=i.src.replace('/mqdefault.','/hqdefault.')})};
{
 const tabs=document.getElementById('lookTabs'),box=el('div',''),paint=()=>{const per=WAY.some(w=>w[0]===readLocal('perRow'))?readLocal('perRow'):'2';document.documentElement.dataset.per=per;box.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.n===per)));sharp()};
 box.id='perBox';box.setAttribute('role','group');box.ariaLabel=FW('per');
 for(const [n,k,d] of WAY){const b=button('','',()=>{storeLocal('perRow',n);paint()},FW(k));b.dataset.n=n;b.title=FW(k);b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'+d+'</svg>';box.append(b)}
 tabs?.append(box);paint()
}
