'use strict';
// #3063: /v51/rank — 순위(디자인 v7.3 ranks.js). 순간 · 트리 · 러비 세 칸, 1~3위 큰 그림, 4위부터 줄, 분야와 사람 칩.
//   수는 서버에 쌓인 그대로다. 받은 것이 없으면 순위에 올리지 않고, 자료가 적으면 적은 대로 말한다. 외모를 점수로 매기지 않는다.
//   트리의 [이번 주]는 서버가 세는 이번 주 표다. 순간의 하루 · 한 주 수는 서버에 없어 기간을 두지 않는다.
const Ranks=(()=>{
 const {el,button}=LT,page=$('rankPage'),FIRST=13,STEP=12,CAP=3;
 const KPOP=/방탄|\bBTS\b|에이티즈|ATEEZ|에스파|aespa|아이브|\bIVE\b|아일릿|ILLIT|라이즈|RIIZE|리센느|RESCENE|엔믹스|NMIXX|하츠투하츠|블랙핑크|BLACKPINK|스트레이 ?키즈|stray ?kids|\bTXT\b|코르티스|CORTIS|세븐틴|뉴진스|아이돌|직캠|k-?pop|fancam/i;
 // 분야: 트리 이름 · 주제 · 영상 제목 · 한마디에 든 말로 가른다
 const FIELDS=[['kpop','rkKpop','',KPOP],['music','rkMusic','discoverTypeMusic',/음악|노래|라이브|콘서트|연주|피아노|보컬|뮤직|\bmusic\b|\bsong\b|concert|\bM\/?V\b|official video/i],['drama','rkDrama','',/드라마|영화|배우|명장면|drama|movie|film|actor|디카프리오/i],['fun','rkFun','',/예능|ㅋㅋ|웃긴|웃참|브이로그|vlog|먹방|요리|여행|funny|리액션|reaction/i],['sport','rkSport','',/선수|야구|축구|배구|농구|골프|올림픽|olympic|sport|ronaldo|messi/i],['game','rkGame','discoverTypeGame',/애니|게임|지브리|\banime\b|\bgame(play)?\b|ghibli/i],['nature','rkNature','',/고양이|강아지|멍멍|야옹|판다|바다|자연|\bcats?\b|\bdogs?\b|puppy|kitten|nature/i],['study','rkStudy','discoverTypeStudy',/공부|강의|수업|영어|인공지능|lecture|study|lesson/i],['money','rkMoney','',/투자|주식|경제|부동산|재테크|금리|환율|stock|invest|economy|finance/i]];
 let tab='moments',span='all',land='',field='',person='',pages=1,turn=0,step=0,got={},failed=false,follow=null;
 // 탭마다 서버가 세는 기간. trees 의 week·all 은 지금처럼 공개 목록 수로 세고, 나머지는 서버 순위 길을 읽는다.
 const SPANS={plays:[['all','allTime']],moments:[['all','allTime'],['today','today'],['week','thisWeek']],trees:[['week','thisWeek'],['today','today'],['all','allTime']],lovees:[['week','thisWeek'],['today','today']]};
 // 길이 없는 옛 서버(404)나 모르는 기간(400)이면 그 기간 단추를 보이지 않는다.
 const gone=new Set();let noRanks=false;      // 순위 길 자체가 없는 옛 서버(404)
 const serverSpan=(t,k)=>t!=='plays'&&!(t==='trees'&&(k==='week'||k==='all'));
 const spansOf=t=>SPANS[t].filter(([k])=>!gone.has(t+':'+k)&&!(noRanks&&serverSpan(t,k)));
 const words=x=>[x.t.name,x.t.subject,x.m?.videoTitle,x.m?.note].filter(Boolean).join(' ');
 const inField=(x,k)=>{const f=FIELDS.find(f=>f[0]===k),s=words(x);return !!f&&f[3].test(s)&&!(k==='music'&&KPOP.test(s))};
 const folk=x=>x.m?People.of(x.m,x.t):[];
 const key=()=>tab==='plays'?'plays':tab==='moments'?'moments '+span:tab==='lovees'?'lovees '+span:'trees '+span+' '+land;
 // 서버 순위 길이 없으면(404·400) 그 기간을 적어 두고 아무것도 돌려주지 않는다 — 다른 기간의 수로 채우지 않는다.
 async function curl(kind,k){
   try{return await Pool.ranks(kind,k)}
   catch(e){if(e&&e.status===404){noRanks=true;return null}if(e&&e.status===400){gone.add(kind+':'+k);return null}throw e}
 }
 async function read(){
   if(tab==='plays')return await Packs51.ranked();      // #3180 놀이의 편: 해 본 사람이 많은 차례(다섯 사람이 넘은 편만)
   if(tab==='moments'){
     const items=await curl('moments',span);
     if(!items)return [];
     const out=[];
     for(const it of items.slice(0,60)){
       if(!(it.hearts>0))continue;
       const t=await Pool.whole(String(it.shareId||'')).catch(()=>null);if(!t)continue;
       const m=t.moments.find(x=>x.momentKey===String(it.momentId||''));if(!m)continue;
       out.push({m,t:{...t,name:t.name},likes:it.hearts})
     }
     return out.sort((x,y)=>y.likes-x.likes||x.m.momentKey.localeCompare(y.m.momentKey))
   }
   if(tab==='lovees'){
     const items=await curl('lovees',span);
     if(!items)return [];
     return items.filter(r=>r&&r.handle&&r.followers>0&&!Safe.hidesWho(r.handle)).sort((a,b)=>b.followers-a.followers||b.trees-a.trees||String(a.handle).localeCompare(String(b.handle))).map(r=>({who:r.handle,score:r.followers,trees:r.trees,lovee:true}))
   }
   if(span==='today'){
     const items=await curl('trees','today');
     if(!items)return [];
     const out=[];
     for(const it of items){
       if(!(it.votes>0))continue;
       const t=await Pool.whole(String(it.shareId||'')).catch(()=>null);if(!t)continue;
       out.push({t,tree:true,score:it.votes})
     }
     return out.sort((x,y)=>y.score-x.score)
   }
   const a=await Pool.shares({sort:'popular',land}),rows=span==='week'?a.rows:[...new Map([...a.rows,...(await Pool.shares({sort:'latest',land})).rows].map(t=>[t.key,t])).values()];
   if(span==='week')return rows.filter(t=>t.week>0).map(t=>({t,tree:true,score:t.week})).sort((x,y)=>y.score-x.score);
   let bad=0;await Pool.each(rows,t=>Pool.hearts(t).catch(()=>{bad++}));if(rows.length&&bad===rows.length)throw new Error('ranks');
   return rows.filter(t=>t.hearts>0).map(t=>({t,tree:true,score:t.hearts})).sort((x,y)=>y.score-x.score)
 }
 // 한 사람은 한 쪽에 셋까지. 넘치는 것은 다음 쪽으로 넘긴다 — 쪽이 덜 차도 같은 사람으로 채우지 않는다.
 function leaf(rows){
   const out=[];let rest=rows.slice(),size=FIRST;
   while(rest.length){const n=new Map(),now=[],next=[];for(const x of rest){const ks=x.play?[x.play]:x.lovee?[x.who]:['who '+(x.t.who||x.t.key),...(person?[]:folk(x).slice(0,1))];if(now.length<size&&ks.every(k=>(n.get(k)||0)<CAP)){ks.forEach(k=>n.set(k,(n.get(k)||0)+1));now.push(x)}else next.push(x)}out.push(now);rest=next;size=STEP}
   return out
 }
 const open=x=>x.play?Packs51.hello(x.play):x.lovee?Places.find(x.who):LT.go(Card.way(x.t),x.tree?{play:true}:{at:x.m.momentKey,play:true});
 const name=x=>x.play?x.name:x.lovee?x.who:x.tree?x.t.name:LT.line(x.m)||x.t.name;
 const sub=x=>x.play?x.sub:x.lovee?T('treesN',x.trees):x.tree?LT.list(x.t.count?T('momentsN',x.t.count):'',x.t.who):LT.list(x.t.name,x.t.who);
 const HEART='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 20.500s-7.600-4.600-9.200-9.400C1.600 7.700 3.700 4.500 7 4.500c2 0 3.700 1 5 2.900 1.300-1.900 3-2.900 5-2.900 3.300 0 5.400 3.200 4.200 6.600-1.600 4.800-9.200 9.400-9.200 9.400Z"/></svg>';
 const STAR='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 3.600 2.600 5.300 5.800.8-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.8Z"/></svg>';
 function mark(x){const s=el('span','rkHeart');if(x.play){s.textContent=T('playedN',{n:x.score});return s}if(x.lovee){s.textContent=T('followersN',x.score);return s}const n=el('b','',Sift.num(x.m?x.likes:x.score));s.innerHTML=x.tree&&span==='week'?STAR:HEART;s.append(n);return s}
 // 그림: 순간은 멈춘 자리의 초를 적는다. 러비는 그 러비가 멈춘 장면 하나(없으면 이름 첫 글자).
 function shot(x,big=false){
   const p=el('span','rkShot'),put=m=>{const i=LT.pic(el('img'),m,big);i.alt='';p.prepend(i)};
   if(x.lovee){p.append(el('i','rkFirst',(x.who[0]||'?').toUpperCase()));Pool.byOwner(x.who).then(l=>{const t=l[0];if(t)put(t.moments[0])}).catch(()=>{});return p}
   if(x.play){const i=el('img');i.src=Packs51.src(x.pic,big);i.alt='';p.append(i);return p}
   const m=x.m||x.t.moments[0];put(m);if(x.m&&!m.whole&&m.start>0)p.append(el('b','',cutTime(Math.floor(m.start))));return p
 }
 const said=(x,i)=>LT.list(String(i+1),name(x),sub(x),x.play?T('playedN',{n:x.score}):x.lovee?T('followersN',x.score):x.tree&&span==='week'?Sift.say('rkVotes','thisWeek',x.score):x.tree&&span==='today'?Sift.say('rkVotesToday','cardHeartsN',x.score):T('cardHeartsN',x.m?x.likes:x.score));
 function big(x,i){const b=button('rkTopOne n'+(i+1),'',()=>open(x),said(x,i)),w=el('span','rkWords');b.dataset.f='rk '+i;w.append(el('strong','',name(x)),el('span','rkStop',sub(x)));b.append(shot(x,true));if(x.m)b.append(Card.bar(x.m));b.append(el('em','',String(i+1)),w,mark(x));return b}
 function line(x,i){const b=button('rkLine','',()=>open(x),said(x,i));b.dataset.f='rk '+i;b.append(el('em','',String(i+1)),shot(x),el('strong','',name(x)),el('span','rkStop',sub(x)),mark(x));return b}
 const chip=(f,text,on,run,face)=>{const b=button('rkChip','',run);b.dataset.f=f;if(face){const i=LT.pic(el('img'),{...face,thumb:true});i.alt='';b.append(i)}b.append(el('span','',text));b.setAttribute('aria-pressed',String(on));return b};
 function chips(all){
   const fs=FIELDS.map(([k,t,s])=>[k,Sift.say(t,s)]).filter(([k,t])=>t&&all.some(x=>inField(x,k))),n=new Map();for(const x of all)for(const p of folk(x))n.set(p,(n.get(p)||0)+1);
   const ps=[...n].sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]);
   if(field&&!fs.some(f=>f[0]===field))field='';if(person&&!ps.includes(person))person='';
   if(!fs.length&&!ps.length)return null;
   const box=el('div','rkChips'),row=(title,list)=>{const s=el('div','rkSet');s.setAttribute('role','group');s.setAttribute('aria-label',title);s.append(el('small','',title),...list);return s},set=(f,p)=>()=>{field=f;person=p;pages=1;paint()};
   if(fs.length)box.append(row(T('cupField'),[chip('f all',T('all'),!field&&!person,set('','')),...fs.map(([k,t])=>chip('f '+k,t,k===field,set(k===field?'':k,'')))]));
   if(ps.length)box.append(row(T('people'),ps.map(id=>chip('p '+id,People.name(id),id===person,set('',id===person?'':id),all.find(x=>folk(x).includes(id)).m))));
   return box
 }
 function trouble(){const d=el('div','brNone lvTrouble listTrouble');d.setAttribute('role','status');d.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>load(true)));return d}
 function paint(){
   const all=(got[key()]||[]).filter(x=>x.play?true:x.lovee?!Safe.hidesWho(x.who):Safe.shows(x.t,x.m)),known=!!got[key()],held=page.contains(document.activeElement)?document.activeElement.dataset.f||'':'',box=el('div','rkPage'),head=el('header','rkHead'),y=page.scrollTop;
   head.append(el('h1','',T('ranking')));
   if(tab==='trees'){
     const where=Sift.lands(()=>land,c=>{land=c;pages=1;load()});where.id='rkLand';where.dataset.f='land';head.append(where)
   }
   const spanList=spansOf(tab);
   if(spanList.length&&SPANS[tab].length>1){
     const s=el('span','rkSpan');s.setAttribute('role','group');s.setAttribute('aria-label',Sift.say('siftSpan','rankMore'));
     s.append(...spanList.map(([k,key])=>{const b=button('',T(key),()=>{if(span===k)return;span=k;pages=1;load()});b.dataset.f='s '+k;b.setAttribute('aria-pressed',String(k===span));return b}));head.append(s)
   }
   const tabs=el('nav','rkTabs');tabs.ariaLabel=T('ranking');
   tabs.append(...[['moments',T('moments')],['trees',T('trees')],['lovees',T('lovees')],...(globalThis.Packs51?.has('laugh')?[['plays',T('plays')]]:[])].map(([k,t])=>{const b=button('',t,()=>{if(tab===k)return;tab=k;span=spansOf(k)[0]?.[0]||'all';pages=1;field=person='';load()});b.dataset.f='t '+k;b.dataset.k=k;b.setAttribute('aria-pressed',String(k===tab));return b}));
   box.append(head,tabs);
   const tell=tab==='plays'?T('pk_rkSay'):tab==='moments'?Sift.say(span==='today'?'sayRkMomentsToday':span==='week'?'sayRkMomentsWeek':'sayRkMoments','sayRkMoments')
     :tab==='lovees'?Sift.say(span==='week'?'sayRkLoveesWeek':'sayRkLoveesToday','sayRkLovees')
     :Sift.say(span==='today'?'sayRkTreesToday':span==='week'?'sayRkWeek':'sayRkTrees',span==='week'?'thisWeeksTopTrees':'byHearts');
   if(tell)box.append(el('p','siftSay',tell));
   if(tab==='moments'&&all.length){const c=chips(all);if(c)box.append(c)}
   if(failed)box.append(trouble());
   const list=all.filter(x=>(!field||inField(x,field))&&(!person||folk(x).includes(person))),book=leaf(list),shown=book.slice(0,pages).flat();
   if(shown.length){
     const top=el('div','rkTop3');top.dataset.n=Math.min(3,shown.length);top.append(...shown.slice(0,3).map(big));box.append(top);
     if(shown.length>3){const o=el('div','rkRows');o.append(...shown.slice(3).map((x,i)=>line(x,i+3)));box.append(o)}
     if(pages<book.length){const m=button('line rkMoreGo',T('showMore'),()=>{const n=shown.length;pages++;paint();page.querySelector('[data-f="rk '+n+'"]')?.focus({preventScroll:true})});m.dataset.f='more';box.append(m)}
     else if(shown.length<4&&!field&&!person){const few=Sift.say('rkFew');if(few)box.append(el('p','rkFew',few))}
   }else if(!failed)box.append(known?none():Object.assign(el('p','brNone',T('loadingDots')),{role:'status'}));
   page.replaceChildren(box);page.scrollTop=y;
   if(held)[...page.querySelectorAll('[data-f]')].find(b=>b.dataset.f===held)?.focus({preventScroll:true})
 }
 function none(){const d=el('div','rkNone'),i=el('img');i.src=LT.lemon('wave');i.alt='';d.setAttribute('role','status');const more=tab==='plays'?T('pk_rkNone'):Sift.say(span==='today'?'rkNoneToday':tab==='lovees'?'rkNoneLovees':tab==='trees'&&span==='week'?'rkNoneWeek':'rkNoneHearts');d.append(i,el('strong','',Sift.say('rkNone','noRank')));if(more)d.append(el('span','',more));return d}
 // 못 읽으면 보이던 순위를 두고 다시 시도를 보인다. 같은 칸을 다시 고르면 있던 것을 먼저 보인다.
 async function load(){
   const own=++step,mark=turn,k=key();failed=false;paint();
   try{await Safe.ready();const rows=await read();if(own!==step||mark!==turn)return;got[k]=rows}catch{if(own!==step||mark!==turn)return;failed=true}
   // 기간 길이가 없는 옛 서버면 그 기간 단추를 숨기고, 남은 기간으로 다시 읽는다.
   const left=spansOf(tab);if(left.length&&!left.some(([k])=>k===span)){span=left[0][0];return load()}
   paint()
 }
 return {draw(){++turn;pages=1;if(follow!==Store.nick){follow=Store.nick;got={}}document.title=T('ranking')+' · LoveTree';load()},drop(){++turn;Sift.close()},get tab(){return tab}}
})();
