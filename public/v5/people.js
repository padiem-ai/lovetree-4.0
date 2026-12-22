'use strict';
// 사람 이름표(2판 people.js 와 같은 21명)와 화면 셋:
//   · 트리 목록   /trees   (인기 · 새로 · 다시 피어난, 카드마다 팔로우)
//   · 러비 목록   /lovees  (팔로워 많은 순 · 새로 온 순 · 팔로우 중, 순위)
//   · 사람 화면   /p/<이름> (모으기 · 빠졌다 · 순간 · 같이 나온 사람 · 담긴 트리 · 모으는 러비)
// 수는 서버에 적힌 그대로이고, 없는 화면은 만들지 않는다(빈 칸에는 안내 한 줄).
const People=(()=>{
 // [주소에 쓰는 이름, 화면에 쓰는 이름, 영상 제목에서 찾는 꼴]
 const LIST=[
  ['karina','에스파 카리나',[/카리나/,/\bKARINA\b/i]],
  ['woni','리센느 원이',[/(^|[^가-힣])원이/,/\bWONI\b/i]],
  ['minami','리센느 미나미',[/(^|[^가-힣])미나미/]],
  ['wonyoung','아이브 장원영',[/장원영/,/\bWONYOUNG\b/i]],
  ['wonhee','아일릿 원희',[/(^|[^가-힣])원희/,/\bWONHEE\b/i]],
  ['sullyoon','엔믹스 설윤',[/설윤/,/\bSULLYOON\b/i]],
  ['ian','하츠투하츠 이안',[/하츠투하츠 이안/,/Hearts2Hearts IAN/i]],
  ['wonbin','라이즈 원빈',[/(^|[^가-힣])원빈/,/\bWONBIN\b/i]],
  ['yeosang','에이티즈 여상',[/(^|[^가-힣])여상/,/\bYEOSANG\b/i]],
  ['san','에이티즈 산',[/에이티즈 산/,/최산/,/ATEEZ SAN/i,/자기소개 - 산/]],
  ['jungkook','방탄소년단 정국',[/(^|[^가-힣])정국/,/\bJung ?Kook\b/i]],
  ['v','방탄소년단 뷔',[/(^|[^가-힣])뷔/,/\bV(?='s|’s| Makes| ")/,/&V\b/,/"V"/,/\bBTS V\b/]],
  ['suga','슈가',[/슈가/,/\bSUGA\b/i]],
  ['jimin','방탄소년단 지민',[/(^|[^가-힣])지민/,/\bJimin\b/i]],
  ['rm','RM',[/김남준/,/알엠/,/\(RM\)/]],
  ['iu','아이유',[/아이유/]],
  ['dicaprio','레오나르도 디카프리오',[/디카프리오/,/DiCaprio/i]],
  ['werner','베르너 슈라이어',[/Werner Schreyer/i]],
  ['delon','알랭 드롱',[/Alain Delon/i]],
  ['phoenix','리버 피닉스',[/River Phoenix/i]],
  ['pitt','브래드 피트',[/Brad Pitt/i]]
 ];
 const by=new Map(LIST.map(([id,name,find])=>[id,{id,name,find}]));
 const name=id=>by.get(id)?.name||'';
 const has=id=>by.has(id);
 const match=text=>{const s=String(text||'');return s?LIST.filter(([, ,find])=>find.some(r=>r.test(s))).map(x=>x[0]):[]};
 // 이 순간에 나오는 사람들: 영상 제목과 한마디에서 찾는다
 const of=m=>match([m.videoTitle,m.note].filter(Boolean).join(' · '));
 // 한 사람의 순간: 같은 영상의 같은 자리는 하나로 치고, 몇 번 담겼는지(n)를 센다.
 function momentsOf(id,all){
  const seen=new Map();
  for(const x of all){if(!x.who.includes(id))continue;const k=x.m.id+' '+Math.round((x.m.hit||x.m.start||0)/3),had=seen.get(k);
   if(had){if(x.t)had.n+=1}else seen.set(k,{...x,n:x.t?1:0})}
  return [...seen.values()]
 }
 return {name,has,of,momentsOf,all:()=>LIST.map(x=>x[0])};
})();

const Places=(()=>{
 let turn=0,follows=new Set(),trees=[],sort='hot',lvSort='followers',personId='',collecting=false;
 const who2=t=>t&&t.who?String(t.who):'';
 const likesOf=t=>(t.moments||[]).reduce((n,m)=>n+(m.likes||0),0);
 const saysOf=t=>(t.moments||[]).reduce((n,m)=>n+(m.comments||0),0);
 const faceOf=t=>LT.lemon(t.characterId||'wave');
 const wait=()=>{const p=LT.el('p','brNone lvLoading',T('loadingDots'));p.setAttribute('role','status');return p};
 // #3063 못 불러오면 빈 목록이라고 하지 않고 다시 시도하게 한다.
 const trouble=(again,inline=false)=>{const d=LT.el('div','brNone lvTrouble');d.style.cssText='flex-direction:column;gap:12px;'+(inline?'grid-column:1/-1;min-height:0;padding:14px 0':'min-height:180px;padding:20px 0');d.setAttribute('role','status');d.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),again));return d};
 const head=(a)=>{const b=LT.el('button',a._cls||'');return b};
 function swap(rows,now,set){
  const w=LT.el('span','swap');
  rows.forEach(([k,text])=>{const b=LT.button('',text,()=>set(k));b.setAttribute('aria-pressed',k===now);w.append(b)});
  return w
 }
 function card(t,i=0){
  const d=LT.el('div','cover'+(i%2?' odd':''));
  const b=LT.button('','',()=>LT.go('/tree?t='+encodeURIComponent(t.key)));
  const img=LT.pic(LT.el('img'),t.moments[0]);img.alt='';
  b.append(img,LT.el('strong','',t.name));
  d.append(b);
  const foot=LT.el('div','coverFoot'),who=LT.el('span','by');
  const face=LT.el('img','face');face.src=faceOf(t);face.alt='';who.append(face,LT.el('span','',who2(t)));
  foot.append(who);
  if(who2(t)&&who2(t)!==Store.nick)foot.append(followBtn(who2(t)));
  d.append(foot);
  const likes=likesOf(t),says=saysOf(t);
  if(likes||says){const info=LT.el('div','coverInfo');if(likes)info.append(LT.el('small','',T('cardHeartsN',likes)));if(says)info.append(LT.el('small','',LT.talks(says)));d.append(info)}
  return d
 }
 // 팔로우 단추: 로그인 안 했으면 로그인으로, 했으면 4.x 팔로우와 같은 길(account.follow)
 // #3060 A-4: 작게(small) = 러비 목록 카드의 이름 옆 단추 — 보이는 높이 28px·누름 칸 44px, 팔로잉이면 회색(people.css 아니라 browse.css 의 .smallFollow)
 function followBtn(who,small=false){
  const b=LT.button('','');b.dataset.who=who;
  const paint=(el,on)=>{el.textContent=on?T('following'):T('follow');el.setAttribute('aria-pressed',on?'true':'false');el.className=small?'cardFollow smallFollow':'cardFollow '+(on?'line':'yes')};
  paint(b,follows.has(who));
  b.onclick=async e=>{e.stopPropagation();
   if(!Store.nick){LT.join({run:async()=>{await account.follow(who,true);return null}});return}
   const on=!follows.has(who);
   try{await account.follow(who,on);on?follows.add(who):follows.delete(who);
    document.querySelectorAll('.cardFollow').forEach(x=>{if(x.dataset.who===who)paint(x,follows.has(who))});
   }catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
  };
  return b
 }
 async function catalog(){
  // #3063 오류를 삼키지 않는다 — 실패하면 이미 보이던 trees·follows 는 그대로 둔다.
  const got=await account.browse();
  trees=(Array.isArray(got.trees)?got.trees:[]).filter(t=>t&&Array.isArray(t.moments)&&t.moments.some(m=>!m.out));
  follows=new Set((Array.isArray(got.follows)?got.follows:[]).map(f=>f.who).filter(Boolean));
  return trees
 }
 // ---------- 트리 목록 ----------
 function pickTrees(){
  const rows=trees.slice();
  if(sort==='new')return rows.sort((a,b)=>(b.firstSavedAt||0)-(a.firstSavedAt||0));
  if(sort==='again'){
   const week=Date.now()-7*86400000,old=rows.filter(t=>(t.firstSavedAt||0)<week),back=old.filter(t=>likesOf(t)>0);
   return (back.length?back:old.length?old:rows).sort((a,b)=>likesOf(b)-likesOf(a));
  }
  return rows.sort((a,b)=>likesOf(b)-likesOf(a)||(b.firstSavedAt||0)-(a.firstSavedAt||0));
 }
 function drawTrees(failed=false){
  const $sort=document.getElementById('trSort'),body=document.getElementById('trBody');
  $sort.replaceChildren(swap([['hot',T('popular')],['new',T('sortNew')],['again',T('sortAgain')]],sort,k=>{sort=k;drawTrees()}));
  const rows=pickTrees();
  if(failed){body.replaceChildren(trouble(treesPage),...rows.map((t,i)=>card(t,i)));return}
  if(!rows.length){body.replaceChildren(LT.el('p','brNone',T('noPublicTreesYet')));return}
  body.replaceChildren(...rows.map((t,i)=>card(t,i)));
 }
 async function treesPage(){
  const mark=++turn,body=document.getElementById('trBody');
  if(!trees.length)body.replaceChildren(wait());
  try{await catalog()}catch{if(mark!==turn)return;drawTrees(true);return}
  if(mark!==turn)return;drawTrees();[...document.querySelectorAll('#trSort .swap button')].forEach(b=>b.setAttribute('aria-pressed',b.textContent===(sort==='hot'?T('popular'):sort==='new'?T('sortNew'):T('sortAgain'))))
 }
 // ---------- 러비 목록 ----------
 async function loveesPage(){
  const mark=++turn,body=document.getElementById('lvBody'),$sort=document.getElementById('lvSort');
  // #3075: 열자마자 '불러오는 중'을 보이고, 대문 목록(catalog)을 기다리지 않고 /api/v5/lovees 를 바로 부른다.
  $sort.replaceChildren();
  const had=!!body.querySelector('.loveeCard2');
  body.querySelectorAll('.lvTrouble').forEach(x=>x.remove());
  if(!had)body.replaceChildren(wait());
  let rows=null,byWho=new Map(),all=[];
  const build=()=>{
   byWho.clear();for(const t of trees)byWho.set(who2(t),[...(byWho.get(who2(t))||[]),t]);
   all=rows.map(r=>({who:r.who,fans:r.followers,trees:r.trees,ts:byWho.get(r.who)||[],since:Math.min(...(byWho.get(r.who)||[]).map(t=>t.firstSavedAt||0).concat([Date.now()]))}));
  };
  const score=x=>x.fans+x.ts.reduce((n,t)=>n+likesOf(t),0);
  const draw=()=>{
   const list=all.filter(x=>lvSort!=='mine'||follows.has(x.who)).sort((a,b)=>lvSort==='new'?b.since-a.since:score(b)-score(a)||b.fans-a.fans||b.trees-a.trees);
   $sort.replaceChildren(swap([['followers',T('byFollowers')],['new',T('newcomers')],['mine',T('following')]],lvSort,k=>{lvSort=k;draw()}));
   body.classList.remove('lvRank');
   if(!list.length){body.replaceChildren(LT.el('p','brNone',all.length?T('searchLoveesEmpty'):T('noLoveesYet')));return}
   // #3060 A-4: 러비 목록의 큰 순위 숫자는 뺀다(정렬은 그대로 팔로워 순). [팔로우]는 이름 옆 작은 단추.
   const nodes=list.map(x=>{
    const d=LT.el('div','loveeCard2');
    const b=LT.button('loveeHead','',()=>LT.toast(People.name(x.who)||x.who));
    const t=LT.el('span'),av=LT.el('i','avatar',(x.who[0]||'?').toUpperCase());
    t.append(LT.el('b','',x.who),LT.el('small','',LT.list(T('followersN',x.fans),T('treesN',x.trees))));
    b.append(av,t);
    const top=LT.el('div','loveeTop');top.append(b);
    if(x.who&&x.who!==Store.nick)top.append(followBtn(x.who,true));
    d.append(top);
    const c=LT.el('div','loveeCovers');
    c.append(...x.ts.slice(0,3).map(tr=>{const k=LT.button('','',()=>LT.go('/tree?t='+encodeURIComponent(tr.key)),tr.name);const img=LT.pic(LT.el('img'),(tr.moments.find(m=>!m.out)||tr.moments[0]));img.alt='';k.append(img);return k}));
    if(x.ts.length)d.append(c);
    return d
   });
   body.replaceChildren(...nodes);
  };
  try{
   const treesPromise=catalog();
   rows=await account.lovees();if(mark!==turn)return;
   build();draw();
   // 사람 목록을 먼저 그린 뒤, 대문 목록이 오면 덮개 그림·정렬에 쓰는 값을 채워 한 번 더 그린다.
   await treesPromise;if(mark!==turn)return;
   build();draw()
  }catch{
   if(mark!==turn)return;
   body.querySelectorAll('.lvTrouble').forEach(x=>x.remove());
   if(had&&body.querySelector('.loveeCard2'))body.append(trouble(loveesPage,true));
   else body.replaceChildren(trouble(loveesPage))
  }
 }
 // ---------- 사람 화면 ----------
 let personOn=false,allMoments=[],personInfo=null;
 async function refreshPerson(){
  const info=await account.person(personId).catch(()=>({on:false,fallsToday:0,collectors:[]}));
  personInfo=info;personOn=info.on===true;
  const btn=document.getElementById('pnCollect');
  btn.textContent=personOn?T('collecting'):T('collectPerson');btn.className='small '+(personOn?'line':'yes');btn.setAttribute('aria-pressed',personOn?'true':'false');
  document.getElementById('pnFalls').textContent=T('fellToday')+' '+info.fallsToday;
  const box=document.getElementById('pnLovees'),rail=box.querySelector('.rail');
  const rows=(info.collectors||[]).map(c=>c.who).filter(Boolean);
  box.hidden=!rows.length;
  rail.replaceChildren(...rows.map(h=>{const s=LT.el('span','pnLovee');s.append(LT.el('b','',h));return s}));
  return info
 }
 async function personPage(id){
  const mark=++turn;personId=String(id||'').toLowerCase();
  if(!People.has(personId)){LT.toast(T('personNotFound'));LT.swap('/lovees');return}
  document.getElementById('pnName').textContent=People.name(personId);document.title=People.name(personId)+' · LoveTree';
  document.getElementById('pnFalls').textContent='';
  const tr=document.getElementById('pnTrouble');if(tr)tr.hidden=true;
  try{await catalog()}catch{
   if(mark!==turn)return;
   let box=document.getElementById('pnTrouble');
   if(!box){box=LT.el('div','brNone lvTrouble');box.id='pnTrouble';box.style.cssText='flex-direction:column;gap:12px;min-height:0;padding:18px 0';box.setAttribute('role','status');document.getElementById('pnEmpty').parentNode.insertBefore(box,document.getElementById('pnEmpty'))}
   box.replaceChildren(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>personPage(id)));box.hidden=false;return
  }
  if(mark!==turn)return;
  allMoments=trees.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({t,m,who:People.of(m)})));
  const list=People.momentsOf(personId,allMoments).sort((a,b)=>!!b.t-!!a.t);
  document.getElementById('pnEmpty').hidden=list.length>0;
  const rail=document.getElementById('pnRail');
  rail.replaceChildren(...list.slice(0,30).map(x=>{
   const b=LT.button('momentCard','',()=>x.t?LT.go('/tree?t='+encodeURIComponent(x.t.key),{at:x.m.momentKey,play:true}):null,LT.line(x.m)||x.t?.name||'');
   const img=LT.pic(LT.el('img'),x.m);img.alt='';b.append(img,LT.el('strong','',LT.line(x.m)||x.m.videoTitle||T('moments')),LT.el('span','',x.t?.name||''));
   return b
  }));
  // 같이 나온 사람
  const pals=[...new Set(allMoments.filter(x=>x.who.includes(personId)).flatMap(x=>x.who))].filter(p=>p!==personId);
  const withBox=document.getElementById('pnWith'),withRail=withBox.querySelector('.rail');
  withBox.hidden=!pals.length;
  withRail.replaceChildren(...pals.map(p=>LT.button('pnFace','',()=>LT.go('/p/'+p),People.name(p))));
  [...withRail.children].forEach((b,i)=>{const img=LT.pic(LT.el('img'),(People.momentsOf(pals[i],allMoments)[0]||{m:{id:''}}).m);img.alt='';b.append(img,LT.el('span','',People.name(pals[i])))});
  // 이 사람이 담긴 트리
  const seen=new Map();for(const x of allMoments)if(x.who.includes(personId)&&x.t)seen.set(x.t.key,x.t);
  const treesBox=document.getElementById('pnTrees'),treesRail=treesBox.querySelector('.rail');
  treesBox.hidden=!seen.size;
  treesRail.replaceChildren(...[...seen.values()].map((t,i)=>card(t,i)));
  await refreshPerson()
 }
 async function onCollect(){
  if(!Store.nick){LT.join({run:async()=>{await account.collect(personId,true);return null}});return}
  try{await account.collect(personId,!personOn);await refreshPerson()}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
 }
 async function onFall(){
  if(!Store.nick){LT.join({run:async()=>{await account.crush(personId);return null}});return}
  try{await account.crush(personId);await refreshPerson();LT.toast(T('fellNow'))}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
 }
 function mount(){
  const back=document.getElementById('pnBack');if(back)back.onclick=()=>history.state?.inside?history.back():LT.go('/lovees');
  const c=document.getElementById('pnCollect');if(c)c.onclick=onCollect;
  const f=document.getElementById('pnFall');if(f)f.onclick=onFall;
 }
 return {trees:treesPage,lovees:loveesPage,person:personPage,mount,drop(){++turn},sortTree:k=>{sort=k},get treeSort(){return sort}}
})();
