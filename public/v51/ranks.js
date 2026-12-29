'use strict';
// #3063: /v51/rank — 순위. 칸 · 기간 · 칩 · 카드 · 글은 확정 디자인 v7.12 의 ranks.js 그대로다(#3213).
//   수는 서버에 쌓인 그대로다. 없으면 적지 않는다(지어낸 수 없음). 순간은 서버의 순위 길, 트리는 그 트리의 순간이 받은 공감을 더한 수다.
//   러브트리 추천은 받은 수 없이 제 칸에만 보인다(#2840 · #3021: 실제 순간과 섞지 않는다).
const Ranks=(()=>{
 const {el,button}=LT,page=$('rankPage'),FIRST=13,STEP=12,WEEK=7*864e5;
 const TABS=[['now','rkNow'],['gems','rkGems'],['again','rkAgain'],['plays','plays'],['trees','trees'],['lands','rkLands']],SPAN=[['today','today'],['week','thisWeek'],['all','rkAll']];
 const KPOP=/방탄|\bBTS\b|에이티즈|ATEEZ|에스파|aespa|아이브|\bIVE\b|아일릿|ILLIT|라이즈|RIIZE|리센느|RESCENE|엔믹스|NMIXX|하츠투하츠|블랙핑크|BLACKPINK|스키즈|스트레이 ?키즈|stray ?kids|\bTXT\b|코르티스|CORTIS|세븐틴|뉴진스|아이돌|직캠|k-?pop|fancam/i;
 // 분야: 트리 이름 · 주제 · 영상 제목 · 한마디에 든 말로 가른다. K팝에 든 것은 음악에 다시 넣지 않는다
 const FIELDS=[['kpop','rkKpop','',KPOP],['music','rkMusic','discoverTypeMusic',/음악|노래|라이브|콘서트|연주|피아노|보컬|뮤직|\bmusic\b|\bsong\b|concert|\bM\/?V\b|official video/i],['drama','rkDrama','',/드라마|영화|배우|명장면|drama|movie|film|actor|디카프리오/i],['fun','rkFun','',/예능|ㅋㅋ|웃긴|웃참|웃은|브이로그|vlog|먹방|요리|여행|funny|리액션|reaction/i],['sport','rkSport','',/선수|야구|축구|배구|농구|골프|올림픽|olympic|sport|ronaldo|messi/i],['game','rkGame','discoverTypeGame',/애니|게임|지브리|\banime\b|\bgame(play)?\b|ghibli/i],['nature','rkNature','',/고양이|강아지|멍멍|야옹|판다|바다|자연|\bcats?\b|\bdogs?\b|puppy|kitten|nature/i],['study','rkStudy','discoverTypeStudy',/공부|강의|수업|영어|인공지능|lecture|study|lesson|chatgpt|language model|\bLLM\b/i],['money','rkMoney','',/투자|주식|경제|부동산|재테크|금리|환율|stock|invest|economy|finance/i]];
 let tab='now',span='week',field='',person='',land='',shown=FIRST,turn=0,step=0,got={},failed=false,follow=null,places=null,noRanks=false,twin=new Set();
 const say=(k,spare='')=>Sift.say(k,spare),mom=()=>['now','gems','again'].includes(tab),spanOf=()=>tab==='gems'?'all':tab==='again'?'week':span,key=()=>tab==='plays'?'plays':(mom()?'moments ':tab+' '+(tab==='lands'?land+' ':''))+spanOf();
 const words=x=>[x.t.name,x.t.subject,x.m.videoTitle,x.m.note].filter(Boolean).join(' '),folk=x=>People.of(x.m,x.t);
 const inField=(x,k)=>{const f=FIELDS.find(f=>f[0]===k),s=words(x);return !!f&&f[3].test(s)&&!(k==='music'&&KPOP.test(s))};
 const fit=(x,f=field,p=person)=>(!f||inField(x,f))&&(!p||folk(x).includes(p));
 // ---------- 자료 ----------
 async function counted(k){
   try{const rows=await Pool.ranks('moments',k);noRanks=false;return rows.filter(r=>r.hearts>0)}catch(e){if(e?.status!==404&&e?.status!==400)throw e;noRanks=true;return []}      // 순위 길이 없는 옛 서버: 다른 기간의 수로 채우지 않는다
 }
 async function read(){
   if(tab==='plays')return await Packs51.ranked();      // #3180 다섯 사람이 넘게 해 본 놀이만 온다
   const k=spanOf();
   if(mom()){
     const items=(await counted(k)).slice(0,60),trees=new Map(),out=[];
     await Pool.each([...new Set(items.map(r=>String(r.shareId||'')))],async id=>{const t=await Pool.whole(id).catch(()=>null);if(t)trees.set(id,t)});
     for(const r of items){const t=trees.get(String(r.shareId||'')),m=t?.moments.find(x=>x.momentKey===String(r.momentId||''));if(m&&!globalThis.Gone51?.has?.(m.id))out.push({m,t,likes:r.hearts,people:0})}
     return out.sort((x,y)=>y.likes-x.likes||x.m.momentKey.localeCompare(y.m.momentKey))
   }
   const where=tab==='lands'?land:'';if(tab==='lands'&&!where)return [];
   const [a,b]=await Promise.all([Pool.shares({sort:'popular',land:where}),Pool.shares({sort:'latest',land:where})]),rows=new Map([...a.rows,...b.rows].map(t=>[t.key,t]));
   // 표지의 초는 목록에 없어 첫 쪽의 트리만 그 순간을 읽어 온다
   const dress=async l=>{await Pool.each(l.slice(0,FIRST).filter(x=>x.t.brief),async x=>{const f=await Pool.whole(x.t.key).catch(()=>null),c=Card.shown(x.t)[0];x.c=f?.moments.find(m=>m.momentKey===c?.momentKey)||f?.moments.find(m=>m.id===c?.id)});return l};
   if(k==='all'){
     let bad=0;await Pool.each([...rows.values()],t=>Pool.hearts(t).catch(()=>{bad++}));if(rows.size&&bad===rows.size)throw new Error('ranks');
     return dress([...rows.values()].map(t=>({t,tree:true,likes:t.hearts||0})).filter(x=>x.likes>0).sort((x,y)=>y.likes-x.likes))
   }
   const sum=new Map();for(const r of await counted(k))sum.set(String(r.shareId),(sum.get(String(r.shareId))||0)+r.hearts);
   if(!where)await Pool.each([...sum.keys()].filter(id=>!rows.has(id)).slice(0,24),async id=>{const t=await Pool.whole(id).catch(()=>null);if(t)rows.set(id,t)});
   return dress([...rows.values()].filter(t=>sum.has(t.key)).map(t=>({t,tree:true,likes:sum.get(t.key)})).sort((x,y)=>y.likes-x.likes))
 }
 // 같은 자리에서 멈춘 사람 수: 보이는 줄만 묻는다. 못 읽으면 적지 않는다.
 async function stops(k){
   const rows=list().slice(0,shown).filter(x=>x.m&&!x.free&&!x.asked);if(!rows.length||!Pool.live())return;const mark=turn;let more=false;
   await Pool.each(rows,async x=>{x.asked=true;try{const r=await fetch('/api/community/shares/'+encodeURIComponent(x.t.key)+'/moments/'+encodeURIComponent(x.m.momentKey)+'/same-moment',{credentials:'same-origin',headers:{accept:'application/json'}});if(!r.ok)return;const n=Number((await r.json())?.peopleCount)||0;if(n>1){x.people=n;more=true}}catch{}},4);
   if(more&&mark===turn&&k===key())paint()
 }
 // 한 화면에 같은 영상은 한 번
 const once=l=>{const s=new Set();return l.filter(x=>!s.has(x.m.id)&&s.add(x.m.id))};
 // 한 사람이 한 쪽을 다 채우지 않게: 한 쪽에 세 개까지, 넘치면 다음 쪽 앞으로
 const spread=l=>{const out=[],rest=l.slice();let size=FIRST;while(rest.length){const n=new Map(),now=[];for(let i=0;i<rest.length&&now.length<size;){const k=folk(rest[i])[0]||rest[i].m.id,c=n.get(k)||0;if(c<3){n.set(k,c+1);now.push(...rest.splice(i,1))}else i++}if(now.length<size)now.push(...rest.splice(0,size-now.length));out.push(...now);size=STEP}return out};
 function all(){
   let l=(got[key()]||[]).filter(x=>x.play||(Safe.shows(x.t,x.m)&&!(x.m&&globalThis.Gone51?.has?.(x.m.id))));if(!mom())return l;
   if(tab==='gems')l=l.filter(x=>!x.m.whole).sort((a,b)=>a.likes-b.likes||(a.m.at||0)-(b.m.at||0));
   if(tab==='again')l=l.filter(x=>(x.m.at||0)>0&&x.m.at<Date.now()-WEEK);
   return once(l)
 }
 const list=()=>{const l=all();return !mom()?l:person?l.filter(x=>fit(x)):spread(l.filter(x=>fit(x)))};
 const given=()=>(typeof SITE==='object'&&Array.isArray(SITE?.trees)?SITE.trees:[]).flatMap((t,i)=>(t.moments||[]).filter(m=>!m.out&&!m.gone&&!globalThis.Gone51?.has?.(m.id)).map(m=>({m,t:{...t,key:'s'+i,shelf:true,name:t.title||t.name},likes:0,people:0,free:true})));
 // ---------- 그림 ----------
 const open=x=>x.play?Packs51.hello(x.play):LT.go(Card.way(x.t),x.tree?{play:true}:{at:x.m.momentKey,play:true});
 // 이름이 똑같은 순간이 여럿이면 영상 제목으로 가른다
 const name=x=>{if(x.play)return x.name;if(x.tree)return x.t.name;const n=LT.line(x.m)||'';return (twin.has(n)&&x.m.videoTitle)||n||x.m.videoTitle||x.t.name};
 const HEART='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(/<path.*/.exec(icon('heart'))?.[0]||'</svg>');
 const heart=n=>{const s=el('span','rkHeart');if(tab==='plays')return s;s.innerHTML=HEART;if(n>0)s.append(Sift.num(n));return s};
 const sub=x=>x.play?LT.list(say('rkPlayed')?T('rkPlayed',{n:x.score}):T('playedN',{n:x.score}),x.sub):LT.list(T(say('rkMoments')?'rkMoments':'momentsN',x.t.count||Card.shown(x.t).length),x.t.who);
 const stop=n=>{const s=el('span','rkStop');if(n>1){const [a,b='']=(say('rkStopped')?T('rkStopped','\u0001'):'').split('\u0001');if(b||a)s.append(a,el('b','',n+(document.documentElement.lang==='ko'?'명':'')),b)}return s};
 // 그림 한 칸: 오른쪽 아래에 멈춘 초
 function shot(x,big=false){
   const p=el('span','rkShot');
   if(x.play){const i=el('img');i.src=Packs51.src(x.pic,big);i.alt='';p.append(i);return p}
   const m=x.m||x.c||Card.shown(x.t)[0]||{},i=LT.pic(el('img'),big?m:{...m,thumb:true},big);i.alt='';p.append(i);
   if(!m.whole&&(m.hit>0||m.start>0))p.append(el('b','',cutTime(Math.floor(m.hit||m.start))));return p
 }
 const said=(x,i)=>LT.list(i<0?T('lovetreePick'):String(i+1),name(x),x.m?x.t.name:sub(x),x.likes>0?T('heartsN',x.likes):'');
 function card(x,i){
   const b=button('rkTopOne n'+(i+1),'',()=>open(x),said(x,i)),w=el('span','rkWords');b.dataset.f='rk '+i;
   w.append(el('strong','',name(x)),x.people>1?stop(x.people):el('span','rkStop',x.m?x.t.name:sub(x)));
   b.append(shot(x,true));if(x.m)b.append(Card.bar(x.m));b.append(el('em','',String(i+1)),w,heart(x.likes));return b
 }
 function line(x,i){
   const b=button('rkLine'+(i<0?' free':''),'',()=>open(x),said(x,i));b.dataset.f=i<0?'free '+x.t.key+' '+x.m.momentKey:'rk '+i;
   b.append(el('em','',i<0?'':String(i+1)),shot(x),el('strong','',name(x)),x.m?stop(x.people):el('span','rkStop',sub(x)),i<0?el('span'):heart(x.likes));return b
 }
 const chip=(f,text,on,run,face)=>{const b=button('rkChip','',run);b.dataset.f=f;if(face){const i=LT.pic(el('img'),{...face,thumb:true});i.alt='';b.append(i)}b.append(text);b.setAttribute('aria-pressed',String(on));return b};
 const set=(title,rows,label=true)=>{const s=el('span','rkSet');s.setAttribute('role','group');s.setAttribute('aria-label',title);s.append(...(label?[el('small','',title)]:[]),...rows);return s};
 function trouble(){const d=el('div','brNone lvTrouble listTrouble');d.setAttribute('role','status');d.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>load()));return d}
 const again=fn=>()=>{fn();shown=FIRST;paint();stops(key())};
 function paint(){
   const rows=all(),known=!!got[key()],held=page.contains(document.activeElement)?document.activeElement.dataset.f||'':'',box=el('div','rkPage'),head=el('header','rkHead'),y=page.scrollTop;
   head.append(el('h1','',T('ranking')));
   if(!['gems','again','plays'].includes(tab)&&!noRanks){
     const s=el('span','rkSpan');s.setAttribute('role','group');s.setAttribute('aria-label',say('siftSpan','rankMore'));
     s.append(...SPAN.map(([k,t])=>{const b=button('',k==='all'?say(t,'allTime'):T(t),()=>{if(span===k)return;span=k;shown=FIRST;load()});b.dataset.f='s '+k;b.setAttribute('aria-pressed',String(k===span));return b}));head.append(s)
   }
   const tabs=el('nav','rkTabs');tabs.ariaLabel=T('ranking');
   tabs.append(...TABS.filter(([k])=>k==='plays'?!!globalThis.Packs51?.has('laugh'):k!=='lands'||!!places?.length).map(([k,t])=>{const b=button('',say(t,k==='lands'?'country':'moments'),()=>{if(tab===k)return;tab=k;shown=FIRST;field=person='';if(k==='lands'&&!places.some(c=>c===land))land=places[0]||'';load()});b.dataset.f='t '+k;b.dataset.k=k;b.setAttribute('aria-pressed',String(k===tab));return b}));
   box.append(head,tabs);
   let l=rows;twin=new Set();
   if(mom()){
     // 칩은 고르면 무엇이라도 나오는 것만
     const pool=[...rows,...given()],F=FIELDS.map(([k,t,s])=>[k,say(t,s)]).filter(([k,t])=>t&&pool.some(x=>fit(x,k,'')));if(field&&!F.some(f=>f[0]===field))field='';
     const n=new Map();for(const x of rows)for(const p of folk(x))n.set(p,(n.get(p)||0)+1);const ps=[...n].sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]);if(person&&!ps.includes(person))person='';
     const bar=el('div','rkChips');
     bar.append(set(T('cupField'),[chip('f all',T('all'),!field&&!person,again(()=>{field=person=''})),...F.map(([k,t])=>chip('f '+k,t.replaceAll(' ',''),k===field,again(()=>{field=k===field?'':k;person=''})))]));
     if(ps.length)bar.append(set(T('people'),ps.map(id=>chip('p '+id,People.name(id),id===person,again(()=>{person=id===person?'':id;field=''}),rows.find(x=>folk(x).includes(id)).m))));
     box.append(bar);l=list();const seen=new Set();for(const x of l){const k=LT.line(x.m)||'';if(seen.has(k))twin.add(k);seen.add(k)}
   }else if(tab==='lands'){const bar=el('div','rkChips');bar.append(set(T('country'),(places||[]).map(c=>chip('l '+c,Lands.name(c),c===land,()=>{if(land===c)return;land=c;shown=FIRST;load()})),false));box.append(bar)}
   if(failed)box.append(trouble());
   if(l.length){const top=el('div','rkTop3');top.dataset.n=Math.min(3,l.length);top.append(...l.slice(0,3).map(card));box.append(top)}
   else if(!failed)box.append(known?none():Object.assign(el('p','brNone',T('loadingDots')),{role:'status'}));
   const rest=l.slice(3,shown);if(rest.length){const o=el('div','rkRows');o.append(...rest.map((x,i)=>line(x,i+3)));box.append(o)}
   if(l.length>shown){const m=button('rkMoreGo',T('showMore'),()=>{const n=shown;shown+=STEP;paint();page.querySelector('[data-f="rk '+n+'"]')?.focus({preventScroll:true});stops(key())});m.dataset.f='more';box.append(m)}
   if(mom()&&known){
     const ids=new Set(l.map(x=>x.m.id)),free=once(given().filter(x=>fit(x)&&!ids.has(x.m.id)));
     if(free.length){const k=new Date().getDate()*7%free.length,o=el('section','rkFree');o.append(el('small','',T('lovetreePick')),...[...free.slice(k),...free.slice(0,k)].slice(0,l.length<4?6:3).map(x=>line(x,-1)));box.append(o)}
   }
   const slid=[...page.querySelectorAll('.rkTabs,.rkSet')].map(e=>e.scrollLeft);      // 옆으로 밀어 둔 자리를 지킨다
   page.replaceChildren(box);page.scrollTop=y;[...page.querySelectorAll('.rkTabs,.rkSet')].forEach((e,i)=>{if(slid[i])e.scrollLeft=slid[i]});
   if(held)[...page.querySelectorAll('[data-f]')].find(b=>b.dataset.f===held)?.focus({preventScroll:true})
 }
 function none(){const d=el('div','rkNone'),i=el('img');i.src=LT.lemon('wave');i.alt='';d.setAttribute('role','status');const more=say(tab==='plays'?'rkNonePlaysHow':'rkNoneHearts');d.append(i,el('strong','',say(tab==='again'?'rkNoneAgain':tab==='plays'?'rkNonePlays':'rkNone','noRank')));if(more)d.append(el('span','',more));return d}
 // 트리가 있는 나라: 한 번만 묻는다(칸을 보일지와 고를 나라)
 async function lands(){
   if(places||!Pool.live())return;const mark=turn;
   try{const r=await fetch('/api/community/regions',{credentials:'same-origin',headers:{accept:'application/json'}}),d=r.ok?await r.json():null;places=(Array.isArray(d?.countries)?d.countries:[]).map(c=>[String(c?.code||'').toUpperCase(),Number(c?.count)||0]).filter(([c,n])=>/^[A-Z]{2}$/.test(c)&&n>0).sort((a,b)=>b[1]-a[1]).map(x=>x[0])}catch{return}
   if(places.length&&mark===turn)paint()
 }
 // 못 읽으면 보이던 순위를 두고 다시 시도를 보인다. 같은 칸을 다시 고르면 있던 것을 먼저 보인다.
 async function load(){
   const own=++step,mark=turn,k=key();failed=false;paint();
   try{await Safe.ready();if(typeof Data51==='object')await Data51.all().catch(()=>{});const rows=await read();if(own!==step||mark!==turn)return;got[k]=rows}catch{if(own!==step||mark!==turn)return;failed=true}
   paint();if(!failed)stops(k);lands()
 }
 return {draw(){++turn;shown=FIRST;if(follow!==Store.nick){follow=Store.nick;got={};places=null}document.title=T('ranking')+' · LoveTree';load()},drop(){++turn;Sift.close()},get tab(){return tab}}
})();
