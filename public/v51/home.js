'use strict';
// 홈은 대문이다(디자인 11판, #3376). 아래 Home 의 줄들은 전의 회원 홈으로 코드만 남아 있고 부르지 않는다. 지금 쓰는 것은 Recent 와 카드 만들기, 맨 아래의 [순간] · [트리] 받기다.
// 러브트리 5.1 로그인 홈. 줄의 차례 · 카드 · 까닭 글 · 빈 화면은 디자인 11판의 home.js 그대로다(#3376).
//   이어 보기(컴퓨터는 맨 앞 칸이 쇼츠) → (트리가 없으면 담기 칸이 맨 위, 놀이 배너) → 쇼츠(폰) → 취향 칩(taste.js) → 내 트리(폰) → 팔로우한 트리 → 비슷한 순간 → 지금 뜨는 순간 → 나를 위한 순간 여덟 → 친구가 보낸 트리.
//   맨 아래의 [아직 안 심은 놀이]는 디자인에 없지만, 심지 않은 결과를 다시 찾는 유일한 길이라 자료가 있을 때만 남긴다.
// 보여 줄 것이 없는 줄은 없다(빈 줄 · 지어낸 카드 없음). 공개 줄은 한 번 받은 공개 트리와 순위로만 채우고 따로 더 묻지 않는다.
// 최근 본 트리(디자인 v7.12 home.js 의 Recent): 이 기기에만 두고 회원마다 따로 적는다. 남기는 것은 트리 번호 · 보던 순간 번호 · 때뿐이다.
//   들어오지 않았으면 읽지도 적지도 않는다. 트리 화면(tree.js)은 고치지 않고, 보는 순간이 바뀌어 다시 그려질 때 여기서 적는다.
const Recent=(()=>{
 const key=()=>Store.nick?'recent.'+(ServerApi.subject()||Store.nick):'';
 const list=()=>{const k=key(),v=k?readJson(k,[]):[];return Array.isArray(v)?v.filter(r=>r&&typeof r.k==='string'):[]};
 // 비우면 방금 본 낱개 영상도 함께 비운다. 바로 되돌리면 같이 돌아온다
 const keep=rows=>{const k=key(),s=k.replace('recent.','seen.');if(!k)return;storeLocal(k,rows.length?JSON.stringify(rows.slice(0,24)):null);if(!rows.length){gone=readLocal(s);storeLocal(s,null)}else if(gone&&!readLocal(s)){storeLocal(s,gone);gone=null}};
 // 방금 본 낱개 영상(6초 넘게): [순간]의 이어 보기와 [최근 본]이 쓴다. 이 기기에만 여든 개까지, 남기는 것은 영상 번호와 때뿐이다
 let gone=null,wait='',timer=0;
 const clips=()=>{const k=key().replace('recent.','seen.'),v=k?readJson(k,[]):[];return new Map((Array.isArray(v)?v:[]).filter(x=>Array.isArray(x)&&typeof x[0]==='string'))};
 function look(m){if(!key()||!m||m.out||!m.id||m.id===wait)return;clearTimeout(timer);wait=m.id;timer=setTimeout(()=>{wait='';if(document.hidden||!key())return;storeLocal(key().replace('recent.','seen.'),JSON.stringify([[m.id,Date.now()],...[...clips()].filter(x=>x[0]!==m.id)].slice(0,80)))},6000)}
 function note(k,at){if(!k||!key())return;const rows=list();if(rows[0]?.k===k&&rows[0].at===(at||''))return;keep([{k,at:at||'',when:Date.now()},...rows.filter(r=>r.k!==k)])}
 function see(){
   if(typeof TreePage!=='object'||$('treePage').hidden||!/\/tree\/?$/.test(location.pathname))return;
   const t=TreePage.tree,m=TreePage.now,q=new URLSearchParams(location.search),k=q.get('g')?'g='+q.get('g'):t?.key&&q.get('t')===t.key?'t='+t.key:'';
   if(t&&m&&!t.mix&&!t.draft)note(k,m.momentKey);if(m){look(m);if(t)Seen.look(m,t);else Seen.cancel()}else Seen.cancel()
 }
 const eye=new MutationObserver(see);for(const id of ['seeAt','seeLine','treeName'])eye.observe($(id),{childList:true,characterData:true,subtree:true});
 return {list,note,keep,clips,look}
})();
const Home=(()=>{
 const flow=$('flow'),{el,button}=LT,shown=t=>(t.moments||[]).filter(m=>!m.out);
 let playsAt=Date.now(),playsSeq=0,browseSeq=0;
 const latest=t=>Math.max(0,...t.moments.map(m=>Number(m.at)||0)),shelf=()=>Lang.now==='ko'?SITE.trees.map((t,i)=>({...t,key:'s'+i,shelf:true,moments:t.moments.filter(m=>/^[\w-]{11}$/.test(m.id||'')&&!TikTok51.is(m)&&!m.tt&&(!m.kind||m.kind==='youtube'))})).filter(t=>t.moments.length):[];      // 틱톡 그림은 끊기면 서버에 다시 묻게 되어 홈의 추천에는 넣지 않는다. 추천 트리의 이름과 한마디는 한국어뿐이라 다른 말의 홈에는 넣지 않는다
 const go=(t,m)=>LT.go(t.key?Card.way(t):'/tree?g='+encodeURIComponent(t.given),m?{at:m.momentKey,play:true}:{play:true});
 // #3115: 담아 온 트리는 이미 남겨 둔 출처(handle · title)만 작게 보여 준다.
 function fromText(t){
   const v=t?.visitSource;if(!v)return '';
   const who=String(v.handle||'').trim(),name=String(v.title||'').trim();
   if(who&&name)return T('fromTakenTree',{who,x:name});
   if(who)return T('fromTreeOf',{x:who});
   return name?T('fromTakenTreeTitle',{x:name}):'';
 }
 // 카드(card.js)에 담은 러비 이름을 작게 적는다. 디자인처럼 내 트리에는 내 이름이 붙고, [내 트리] 줄에서만 뺀다. 추천 트리의 who 는 나오는 사람이라 적지 않는다.
 function signed(b,t){const by=t.shelf||t.given||!t.key?'':(t.mine?Store.nick:t.who)||'';if(by)b.querySelector('small').append(el('span','byLovee',by));return b}
 const treeCard=(t,{m=null,act=null,bare=false}={})=>{const b=Card.tree(t,{m,act:act||(()=>go(t))});return bare?b:signed(b,t)};
 const momentCard=(t,m)=>Card.moment(m,t,()=>go(t,m),{line:LT.line(m)});
 function lane(id,nodes,why=''){
   const s=$(id);s.hidden=!nodes.length;s.querySelector('.rail').replaceChildren(...nodes);
   let w=s.querySelector('.laneWhy');if(!w){w=el('p','laneWhy');s.querySelector('header').after(w)}w.textContent=nodes.length?why:'';w.hidden=!nodes.length||!why
 }
 // #2917: 짧은 시각 표시 — 방금 · 오늘 14:05 · 어제 14:05 · 12월 17일 14:05
 // 같은 분에 끝난 두 판은 글자가 같아지므로 그때만 초까지 붙인다.
 function playedAt(iso,now=Date.now(),precise=false){
  const t=Date.parse(iso);if(!Number.isFinite(t))return '';
  const d=new Date(t),n=new Date(now),pad=x=>String(x).padStart(2,'0'),hm=pad(d.getHours())+':'+pad(d.getMinutes()),tail=precise?':'+pad(d.getSeconds()):'';
  const day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
  const diff=Math.round((day(n)-day(d))/864e5);
  if(!precise&&now-t<60e3&&now-t>-3600e3)return T('justNow');
  if(diff===0)return T('todayAt',{t:hm+tail});
  if(diff===1)return T('yesterdayAt',{t:hm+tail});
  let date='';try{date=new Intl.DateTimeFormat(Lang.now==='pt'?'pt-BR':Lang.now,{month:'long',day:'numeric'}).format(d)}catch{date=(d.getMonth()+1)+'/'+d.getDate()}
  return T('dateAt',{x:date,t:hm+tail});
 }
 // #2896·#2917: 아직 안 심은 놀이 — 누르면 그 결과 화면(이 기기 초안 또는 서버 기록으로 되살린 결과)이 열린다.
 function pendingCard(p,when=playedAt(p.createdAt)){
  const open=()=>LT.go(p.local?'/result':'/result?play='+encodeURIComponent(p.playId),{from:LT.here()==='/space'?'space':'home'});
  const b=button('unplantedCard','',open);
  const art=el('span','art'),img=el('img');img.src=LT.lemon(p.characterId);img.alt='';art.append(img);
  b.append(art,el('strong','',p.name),el('span','sub',p.result||T('notPlantedYet')),el('span','when',LT.list(when,T('notPlantedYet'))));
  return b
 }
 // 나의 공간의 [아직 안 심은 놀이]도 이 카드를 쓴다
 function waiting(){
   const list=Store.unplanted?Store.unplanted():[],now=Date.now();
   const labels=list.map(p=>playedAt(p.createdAt,now)),seen={};
   for(const l of labels)if(l)seen[l]=(seen[l]||0)+1;
   return list.map((p,i)=>pendingCard(p,seen[labels[i]]>1?playedAt(p.createdAt,now,true):labels[i]))
 }
 const pending=()=>lane('laneUnplanted',waiting(),T('whyUnplantedPlays'));
 // 줄마다 제목 옆에 ‹ › 가 있고 한 번에 한 쪽씩 넘어간다. 다 보이면 화살표는 없다.
 document.querySelectorAll('#flow .lane').forEach(s=>{
   const r=s.querySelector('.rail');if(!r)return;
   const nav=el('span','laneNav'),gap=()=>parseFloat(getComputedStyle(r).columnGap)||0,step=d=>button('',d<0?'‹':'›',()=>r.scrollBy({left:d*(r.clientWidth+gap()),behavior:reduced()?'auto':'smooth'}),T(d<0?'back':'next')),a=step(-1),b=step(1);
   nav.append(a,b);s.querySelector('header').append(nav);
   const fit=()=>{const max=r.scrollWidth-r.clientWidth;nav.hidden=max<8;a.disabled=r.scrollLeft<8;b.disabled=r.scrollLeft>max-8};
   r.addEventListener('scroll',fit,{passive:true});new ResizeObserver(fit).observe(r);new MutationObserver(()=>requestAnimationFrame(fit)).observe(r,{childList:true});fit()
 });
 $('startCard').querySelector('button').onclick=()=>Composer.open();
 function hideForYou(){const s=$('laneForYou');s.hidden=true;s.querySelector('.cardGrid').replaceChildren()}
 // 나를 위한 순간: 내 취향에 맞는 순간 여섯에 새로운 순간 넷을 섞는다. 홈은 내 오늘이라 여덟 개만 두고, 끝없이 둘러보는 곳은 [순간]이다.
 function forYou(own,pool){
   const s=$('laneForYou'),top=Taste.keys(),seen=new Set(own.flatMap(t=>t.moments.map(m=>m.id))),all=[];
   for(const t of pool)for(const m of shown(t)){if(seen.has(m.id)||Taste.forgets(m,t))continue;seen.add(m.id);all.push({t,m,near:top.some(k=>Taste.fits(k,m,t))})}
   for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
   const a=all.filter(x=>x.near),b=all.filter(x=>!x.near),mix=[];while(a.length||b.length){for(let k=0;k<6&&a.length;k++)mix.push(a.shift());for(let k=0;k<4&&b.length;k++)mix.push(b.shift())}
   if(!mix.length)return hideForYou();
   const names=top.slice(0,3).map(Taste.name),w=s.querySelector('.laneWhy'),grid=s.querySelector('.cardGrid'),more=s.querySelector('.fyMore');
   w.textContent=names.length?T('hm_forYou',{x:names.join(', ')+(top.length>3?' …':'')}):T('forYouWhyMix');w.hidden=false;
   grid.replaceChildren(...mix.slice(0,8).map(x=>momentCard(x.t,x.m)));more.hidden=mix.length<=8;more.onclick=()=>LT.go('/moments');s.hidden=false
 }
 // 이어 보기: 이 기기에서 최근에 본 트리(보던 순간부터, 어디까지 봤는지 줄로). 이미 받은 자료에 있는 것만 보인다.
 function keep(every){
   lane('laneKeep',Recent.list().map(r=>{
     const t=every.find(t=>(t.given?'g='+t.given:t.shelf?'g='+t.key:'t='+t.key)===r.k),ms=t?shown(t):[];if(!ms.length)return null;
     const i=Math.max(0,ms.findIndex(m=>m.momentKey===r.at)),b=treeCard(t,{m:ms[i],act:()=>LT.go('/tree?'+r.k[0]+'='+encodeURIComponent(r.k.slice(2)),{at:ms[i].momentKey,play:true})}),g=el('i','goBar');
     g.append(el('i'));g.style.setProperty('--done',((i+1)/ms.length).toFixed(3));b.querySelector('.vPic').after(g);return b
   }).filter(Boolean).slice(0,15),T('hm_whyKeep'))
 }
 // 방금 본 순간과 비슷한: 마지막에 본 순간과 같은 사람이 나오는 다른 순간. 셋이 안 되면 줄이 없다.
 function near(every,pool){
   const last=Recent.list()[0],t=last&&every.find(t=>(t.given?'g='+t.given:t.shelf?'g='+t.key:'t='+t.key)===last.k),m=t&&(shown(t).find(m=>m.momentKey===last.at)||shown(t)[0]),who=m?People.wide(m,t):[],seen=new Set(m?[m.id]:[]),got=[];
   if(who.length)for(const t of pool)for(const m of shown(t)){if(got.length>=15||seen.has(m.id)||Taste.forgets(m,t)||!People.wide(m,t).some(p=>who.includes(p)))continue;seen.add(m.id);got.push(momentCard(t,m))}
   lane('laneNear',got.length>=3?got:[],T('hm_whyNear'))
 }
 // 지금 뜨는 순간: 서버 순위(마음을 받은 수) 그대로의 차례. 순간의 내용은 이미 받은 트리에서만 찾는다(더 묻지 않는다).
 function hot(rank,every){
   const by=new Map();for(const t of every)for(const m of shown(t))if(!t.shelf&&!by.has(m.momentKey))by.set(m.momentKey,{t,m});
   lane('laneHot',(rank||[]).filter(r=>r?.hearts>0).map(r=>by.get(String(r.momentId))).filter(x=>x&&(x.t.mine||Safe.shows(x.t,x.m))).slice(0,15).map(x=>momentCard(x.t,x.m)),T('hm_whyHot'))
 }
 function fill(own,data,rank){
   const keys=new Set(own.map(t=>t.key)),others=(Array.isArray(data.trees)?data.trees:[]).filter(t=>t&&Array.isArray(t.moments)&&shown(t).length&&t.who!==Store.nick&&!keys.has(t.key));
   const who=new Set((Array.isArray(data.follows)?data.follows:[]).map(f=>f.who)),pool=[...shelf(),...others],every=[...own,...Store.got(),...pool];
   lane('laneFresh',others.filter(t=>who.has(t.who)).sort((a,b)=>latest(b)-latest(a)).slice(0,15).map(t=>treeCard(t)),T('whyFollowedTrees'));
   keep(every);near(every,pool);hot(rank,every);forYou(own,pool);Taste.paint(pool);Taste.ask();shorts(pool);
   if(own.length)void deepen(browseSeq,others)
 }
 // 쇼츠 칸(home11.js). 못 받으면 칸이 없다
 function shorts(pool){const mark=browseSeq;void import('/v51/home11.js').then(async m=>{await m.ready;if(mark===browseSeq&&Store.nick&&!flow.hidden)m.shorts(pool)},()=>{})}
 // 추천 트리는 처음에 앞 세 순간만 와 있다. 홈을 다 그린 뒤 나머지(정적 파일 하나)를 받아 취향 줄만 다시 센다. 그 사이 줄을 만졌으면 그대로 둔다.
 async function deepen(mark,others){
   if(Lang.now!=='ko'||typeof Data51!=='object'||SITE.trees.every(t=>!t.boardId||t.full))return;
   try{await Data51.all()}catch{return}
   const row=$('laneLike');if(mark===browseSeq&&!flow.hidden&&Store.nick&&!row.contains(document.activeElement)&&!row.querySelector('.rail').scrollLeft&&!$('likes').contains(document.activeElement))Taste.paint([...shelf(),...others])
 }
 async function draw(){
   const mark=++browseSeq,me=!!Store.nick,own=Store.trees;
   flow.classList.toggle('guest',!me);flow.classList.toggle('mine',me);
   $('resume').hidden=true;$('empty').hidden=true;$('startCard').hidden=!me||!!own.length;
   pending();
   if(!me){
     // 손님의 첫 화면은 대문이다(app.js). 여기서는 나간 사람의 줄이 남지 않게 비우기만 한다.
     Taste.hide();Hero.clear();$('goShorts')?.remove();$('heroSlot').hidden=true;for(const id of ['laneKeep','laneTrees','laneFresh','laneNear','laneHot','laneGot'])lane(id,[]);hideForYou();flow.scrollTop=0;return
   }
   lane('laneTrees',own.slice(0,20).map(t=>treeCard(t,{bare:true})),T('hm_whyTrees'));lane('laneGot',Store.got().map(t=>treeCard(t)),T('whyGotTrees'));
   if(own.length){Hero.clear();$('heroSlot').hidden=true}else void Hero.place($('heroSlot'));
   flow.scrollTop=0;
   // 다른 기기에서 끝낸 판도 서버 기록에서 다시 읽는다. 처음 열 때는 방금 읽은 것을 쓰고, 1분이 지난 뒤 홈에 오면 다시 묻는다.
   if(Date.now()-playsAt>60000){playsAt=Date.now();const m=++playsSeq;Store.refreshPlays().then(()=>{if(m===playsSeq&&!$('myhome').hidden&&!flow.hidden)pending()})}
   let data=null,rank=null;
   try{[data,rank]=await Promise.all([account.browse(),Pool.ranks('moments','all').catch(()=>null)])}catch{}
   if(mark!==browseSeq||flow.hidden||$('myhome').hidden||!Store.nick)return;
   if(data)return fill(own,data,rank);
   // 못 받았을 때의 줄은 지금 것을 그대로 둔다(08-4).
   keep([...own,...Store.got(),...shelf()]);Taste.paint(null);
   const s=$('laneFresh'),box=el('div','brNone lvTrouble');s.hidden=false;box.id='homeFail';box.style.cssText='flex-direction:column;gap:10px;min-height:0;padding:12px 0;flex:none';box.setAttribute('role','status');
   box.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>Home.draw()));s.querySelector('.rail').replaceChildren(box)
 }
 // 취향이나 가림이 바뀌면 [순간]과 [트리]를 다음에 볼 때 새로 센다. 회원의 홈은 대문이라 위의 draw 는 부르지 않는다(#3376)
 const again=()=>{Moments.again();Browse.again()};
 return {draw,again,treeCard,signed,momentCard,playedAt,waiting,fromText,top(){flow.scrollTo({top:0,behavior:'smooth'})}}
})();
// [순간]과 [트리]의 본문(moments11.js · trees11.js)은 처음 열 때 받는다. 첫 문서에는 이 얇은 겉만 둔다.
const Late11=(page,none,get)=>{
 let m=null,job=null,turn=0,want='';
 const load=()=>job??=get().then(x=>m=x).catch(e=>{job=null;throw e});
 return {
  async draw(force){const mark=++turn;if(m)return m.draw(force);const n=$(none);n.hidden=false;n.textContent=T('loadingDots');
   try{await load()}catch{if(mark===turn&&!$(page).hidden)n.replaceChildren(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>this.draw(force)));return}
   if(want){m.pick?.(want);want=''}if(mark===turn&&!$(page).hidden)return m.draw(force)},
  trees(){return this.draw(true)},get rows(){return m?.now()||[]},again(){m?.again()},drop(){++turn;m?.drop()},pick(k){m?m.pick?.(k):want=k},get list(){return m?.now()||[]}}
};
const Moments=Late11('moments','mmNone',()=>import('/v51/moments11.js')),Browse=Late11('treesPage','trNone',()=>import('/v51/trees11.js'));
