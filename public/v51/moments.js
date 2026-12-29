'use strict';
// 앞 판의 화면이다. 지금 화면은 moments11.js 이고 이 파일은 부르지 않는다. 차례 · 나라 · 기간 · 찾기 · 보는 모양의 코드만 남겨 둔다(#3376).
// #3063 M2: /v51/moments — 순간 카드 목록 · 검색 · 거르기.
// v6.17 moments.js 의 카드 목록·검색·팔로우만 거르기를 5 의 공개 자료(account.browse)로 옮긴다.
// 거르는 줄은 sift.js 하나를 트리 · 러비와 함께 쓴다. 차례 · 기간 · 글은 확정 디자인 v7.12 의 moments.js 그대로다(#3213). 하루 · 한 주의 공감 수는 서버의 순위 길에서 읽는다.
// 카드를 누르면 /v51/reel 로 이어 본다. 나라나 순위에서 온 순간도 함께 넘겨 이어 본다.
// #2840·#3021: 실제 공개 순간이 있으면 예시 트리(레몬 친구들)는 섞지 않는다. 없을 때만 예시를 보인다.
const Moments=(()=>{
 const page=$('moments'),grid=$('mmGrid'),{el,button}=LT;
 let all=[],list=[],follows=[],drawn=0,turn=0,loaded=0,owner='',lastRandom='',rev=0,failed=false;
 const failState=()=>{const none=$('mmNone');if(!none)return;none.style.cssText='display:flex;flex-direction:column;align-items:center;gap:12px;padding:36px 0';none.hidden=false;none.replaceChildren(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>Moments.draw(true)))};
 const PAGE=24,keyOf=x=>x.t.key+' '+x.m.momentKey;
 let sort='hot',words='',matches=Topic.query(''),scope='all',land='',lent=null,span='all',ranks=new Map(),extra=[],bare=false,noRanks=false,ui=null,step=0,tops=0,channelOn=0,wantChannel=0;
 const ch=()=>import('/v51/channel.js');
 function leaveChannel(){if(!channelOn&&!wantChannel)return;channelOn=wantChannel=0;const b=$('mmChannel');if(b)b.setAttribute('aria-pressed','false');ch().then(m=>m.show(false))}
 function setChannel(on){channelOn=wantChannel=on?1:0;const b=$('mmChannel');if(b)b.setAttribute('aria-pressed',String(!!on));if(!on)return ch().then(m=>m.show(false));grid.replaceChildren();const n=$('mmNone');if(n){n.hidden=true;n.textContent=''}ch().then(m=>{m.show(true);if(b)m.watch(b)})}
 async function load(){
   await Safe.ready();rev=Safe.rev;
   const got=Store.nick?await account.browse():{trees:[],follows:[]};
   follows=Array.isArray(got.follows)?got.follows:[];
   const pub=(Array.isArray(got.trees)?got.trees:[]).filter(t=>t&&Array.isArray(t.moments));
   const real=pub.some(t=>t.moments.some(m=>!m.out&&!globalThis.Gone51?.has?.(m.id)));
   if(!real&&typeof Data51==='object')await Data51.all();   // #3194: 예시 카드는 순간 전체로 — 미리보기면 트리마다 세 장뿐이다
   const site=typeof SITE==='object'&&SITE&&Array.isArray(SITE.trees)?SITE.trees:[];
   const examples=real?[]:site.map((t,i)=>({...t,key:'s'+i,shelf:true,name:t.title||t.name,who:'lemon:'+t.characterId}));
   const trees=[...pub,...examples];
   all=trees.flatMap(t=>t.moments.filter(m=>!m.out&&!globalThis.Gone51?.has?.(m.id)).map(m=>({m,t,who:People.of(m),likes:m.likes||0})));
   for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
   ranks=new Map();extra=[];loaded=performance.now();owner=Store.nick||''
 }
 function build(){
   const bar=$('mmChips');
   if(!page.querySelector('h1')){const h=el('h1','mmTitle',T('moments'));page.prepend(h)}
   const form=el('form','mmFind');form.setAttribute('role','search');
   const input=el('input');input.type='search';input.id='mmFind';Topic.field(form,input);
   input.autocomplete='off';input.spellcheck=false;input.value=words;form.append(input);
   form.onsubmit=e=>{e.preventDefault();input.blur()};
   input.oninput=e=>{if(e.isComposing)return;const value=input.value.trim();if(words===value)return;words=value;matches=Topic.query(words);leaveChannel();page.scrollTop=0;pour()};
   input.oncompositionend=()=>input.oninput({});
   const who=Sift.drop(Sift.say('siftWhoMm','moments'),[['all',Sift.say('siftAll','all')],['follow',T('loveesIFollow'),Sift.say('siftFollowMm')],['liked',Sift.say('siftLiked','heart2'),Sift.say('siftLikedMm')]],()=>scope,k=>{scope=k;leaveChannel();pour()});who.id='mmWho';
   const where=Sift.lands(()=>land,k=>{land=k;turnTo()});where.id='mmLand';
   const when=Sift.drop(Sift.say('siftSpan','rankMore'),Sift.spans(),()=>span,k=>{span=k;turnTo()});when.id='mmSpan';
   const random=button('barAction randomReel',T('randomReel'),()=>watch(),Sift.say('sayMmRandom','randomReel'));
   random.id='mmRandom';
   ui=Sift.bar({sorts:[['hot',Sift.say('sortRank','sortHot')],['new',T('sortNew')],['again',T('sortAgain')]],now:()=>sort,set:k=>{sort=k;leaveChannel();turnTo()},id:'mmSort',form,go:random,drops:[who,where,when]});ui.when=when;
   const mine=button('mmChannel',T('ch_chip'),()=>setChannel(!channelOn));mine.id='mmChannel';mine.setAttribute('aria-pressed',String(!!channelOn));
   bar.className='mmBar';bar.replaceChildren(ui.node,mine);if(Store.nick)ch().then(m=>m.watch(mine));paint()
 }
 // 순서나 나라가 바뀌면 거기에 맞는 자료를 더 묻는다. 못 읽으면 보이던 카드를 두고 다시 시도를 보인다.
 async function turnTo(){
   leaveChannel();
   const own=++step,mark=turn;paint();
   try{await need();if(own!==step||mark!==turn||page.hidden)return;failed=false;pour()}catch{if(own!==step||mark!==turn||page.hidden)return;failed=true;failState()}
 }
 async function need(){
   if(land&&lent?.land!==land){const l=await Pool.inLand(land);lent={land,all:l.flatMap(t=>t.moments.map(m=>({m,t,who:People.of(m),likes:m.likes||0})))}}
   const k=rankOf();if(sort==='new'||ranks.has(k))return;
   let rows=[];
   try{rows=(await Pool.ranks('moments',k)).slice().sort((a,b)=>(Number(b.hearts)||0)-(Number(a.hearts)||0));noRanks=false}catch(e){if(e?.status!==404&&e?.status!==400){if(k==='all')return;throw e}noRanks=true}      // 순위 길이 없는 옛 서버
   const m=new Map(rows.map(r=>[r.shareId+' '+r.momentId,Number(r.hearts)||0])),have=new Set([...all,...extra].map(keyOf));
   // 순위에는 있는데 둘러보기 목록에 없는 순간은 그 트리에서 가져온다
   const miss=[...new Set(rows.filter(r=>!have.has(r.shareId+' '+r.momentId)).map(r=>String(r.shareId)))].slice(0,12),more=[];
   await Pool.each(miss,async key=>{const t=await Pool.whole(key).catch(()=>null);if(!t)return;await Pool.hearts(t).catch(()=>t);for(const x of t.moments)if(!have.has(key+' '+x.momentKey)&&m.has(key+' '+x.momentKey))more.push({m:x,t,who:People.of(x),likes:x.likes||0})});
   extra.push(...more);ranks.set(k,m)
 }
 const rankOf=()=>sort==='again'?'week':sort==='hot'?span:'all',liked=x=>bare?x.likes:rankOf()==='all'?ranks.get('all')?.get(keyOf(x))??x.likes:ranks.get(rankOf())?.get(keyOf(x))||0;
 const pool=()=>land?lent?.land===land?lent.all:[]:sort==='new'?all:[...all,...extra];
 function paint(){
   if(!ui)return;ui.paint();ui.when.hidden=sort!=='hot'||noRanks;
   ui.tell(sort==='new'?Sift.say('sayMmNew'):sort==='again'?Sift.say(bare?'sayMmBare':'sayMmAgain'):span==='today'?Sift.say('sayMmDay','today'):span==='week'?Sift.say('sayMmWeek','thisWeek'):Sift.say('sayMmHot','byHearts'));
   const random=$('mmRandom');if(random)random.disabled=!list.length
 }
 const said=x=>matches(x.t.name,x.t.subject,x.m.note,x.m.videoTitle,...x.who.map(p=>People.name(p)));
 const fits=x=>Safe.shows(x.t,x.m)&&(scope!=='follow'||follows.some(f=>f.who===x.t.who))&&(scope!=='liked'||x.m.liked)&&(!words||said(x));
 // 같은 러비는 한 화면에 셋까지. 넘치는 것은 다음 화면 앞으로(차례는 그대로).
 function spread(rows,cap=3,size=15){const out=[],rest=rows.slice();while(rest.length){const n=new Map;for(const x of out.slice(-(size-1)))n.set(x.t.who,(n.get(x.t.who)||0)+1);let i=rest.findIndex(x=>(n.get(x.t.who)||0)<cap);if(i<0)i=0;out.push(...rest.splice(i,1))}return out}
 function ordered(rows){
   if(sort==='new')return rows.slice().sort((a,b)=>(b.m.at||0)-(a.m.at||0));
   if(sort==='again'){
     const week=Date.now()-7*86400000,old=rows.filter(x=>x.m.at&&x.m.at<week),back=old.filter(x=>liked(x)>0);
     if(back.length||!old.length)return back.sort((a,b)=>liked(b)-liked(a));
     bare=true;return spread(old.filter(x=>x.likes>0).sort((a,b)=>b.likes-a.likes))
   }
   if(span!=='all')rows=rows.filter(x=>liked(x)>0);
   return spread(rows.slice().sort((a,b)=>liked(b)-liked(a)||(liked(a)>0?a.m.momentKey.localeCompare(b.m.momentKey):0)))
 }
 // 선택은 현재 순서대로, 랜덤은 검색과 필터를 통과한 순간만 섞는다.
 function watch(x){
   if(!list.length)return;
   // 나라나 순위에서 온 순간은 릴의 자료에 없으므로 함께 넘긴다
   Reel.take(list);const keys=list.map(keyOf);
   if(!x){
     for(let i=keys.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[keys[i],keys[j]]=[keys[j],keys[i]]}
     if(keys.length>1&&keys[0]===lastRandom)keys.push(keys.shift());
     lastRandom=keys[0]
   }
   LT.go('/reel',{range:{kind:'cat',label:x?T('moments'):T('randomReel'),keys,first:x?keyOf(x):keys[0],fromGrid:true}})
 }
 const near=()=>{const m=$('mmMore');return !m||m.getBoundingClientRect().top<innerHeight+700};
 function more(){
   let guard=0;
   while(drawn<list.length&&near()&&guard++<8){
     const from=drawn,part=list.slice(drawn,drawn+PAGE);drawn+=part.length;
     grid.append(...part.map((x,i)=>{
       const b=Card.moment(x.m,x.t,()=>watch(x),{line:LT.line(x.m)||x.t.name});
       b.title=LT.list(x.t.name,LT.line(x.m))||x.t.name;b.dataset.k=keyOf(x);
       const cell=el('div','mmCell'),dots=Safe.spot(x.t,x.m,skim,pour);cell.append(b);if(dots)cell.append(dots);return Sift.pin(cell,from+i,tops)
     }))
   }
 }
 // 신고·차단한 것만 지금 화면에서 바로 뺀다. 보던 자리와 나머지 카드는 그대로 둔다.
 function skim(){
   const out=new Set(list.filter(x=>!Safe.shows(x.t,x.m)).map(keyOf));if(!out.size)return;
   list=list.filter(x=>!out.has(keyOf(x)));
   for(const c of [...grid.children])if(out.has(c.firstChild.dataset.k))c.remove();
   drawn=grid.children.length;if(!list.length){pour();return}paint();more()
 }
 function pour(){
   if(channelOn){grid.replaceChildren();const box=$('mmNone');if(box){box.hidden=true;box.textContent=''}return}
   bare=false;list=ordered(pool().filter(fits));
   if(words&&sort==='hot')list.sort((a,b)=>Number(matches(b.t.name,b.t.subject))-Number(matches(a.t.name,a.t.subject)));
   tops=0;if(sort==='hot'&&!words&&scope==='all'&&ranks.has(span)){      // 순위를 못 읽었으면 카드만 두고 1 · 2 · 3 을 붙이지 않는다
     // 1 · 2 · 3 은 순위 화면과 같다: 같은 영상은 한 번, 수가 같으면 같은 차례
     const seen=new Set(),r=ranks.get(span),score=x=>noRanks?liked(x):r.get(keyOf(x))||0,f=Sift.front(list.filter(x=>score(x)>0&&!seen.has(x.m.id)&&seen.add(x.m.id)),score),top=f.rows.slice(0,f.n);list=[...top,...list.filter(x=>!top.includes(x))];tops=f.n
   }
   drawn=0;grid.replaceChildren();page.scrollTop=0;
   const none=!list.length,box=$('mmNone');box.style.cssText='';box.hidden=!none;
   box.textContent=none?scope==='follow'&&!follows.length?T('youDontFollowAnyLovees'):scope==='liked'?Sift.say('noMmLiked','noMomentsYet'):words?T('nothingFound'):sort==='hot'&&span!=='all'?Sift.say(span==='today'?'noMmDay':'noMmWeek','noMomentsYet'):sort==='again'?Sift.say('noMmAgain','noMomentsYet'):T('noMomentsYet'):'';if(none)bare=false;
   paint();more()
 }
 page.addEventListener('scroll',more,{passive:true});
 addEventListener('resize',()=>{if(!page.hidden)more()});
 return {
   async draw(force=false){
     const mark=++turn,nick=Store.nick||'';
     if(!force&&!failed&&all.length&&grid.firstChild&&owner===nick&&rev===Safe.rev&&performance.now()-loaded<180000){build();skim();more();return}
     if(owner!==nick){scope='all';ranks=new Map();extra=[];land='';lent=null;all=[];list=[];grid.replaceChildren()}
     const keep=!!grid.firstChild&&!!all.length&&owner===nick;
     build();
     const box=$('mmNone');failed=false;
     if(keep){box.hidden=true;box.style.cssText='';box.textContent=''}
     else{box.style.cssText='';box.hidden=false;box.textContent=T('loadingDots');grid.replaceChildren()}
     try{lent=null;await load();await need()}catch{
       if(mark!==turn||page.hidden)return;
       failed=true;build();failState();return
     }
     if(mark!==turn||page.hidden)return;build();pour();if(wantChannel)setChannel(true)
   },
   pick(name){if(name==='channel'){wantChannel=true;channelOn=true;if(ui)setChannel(true)}},
   drop(){++turn;globalThis.Channel51?.stop();Sift.close()},get list(){return list}
 }
})();
