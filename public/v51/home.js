'use strict';
// #3063 M1 러브트리 5.1 로그인 홈.
// 5(/v5/) 홈의 실제 자료(내 트리 · 최근 담은 순간 · 친구가 보낸 트리 · 아직 안 심은 놀이 · 러브트리 추천)를 그대로 쓰고,
// v6.17(112번) 모양만 얹는다: 맨 위 바로 재생 없음 · 줄마다 이유 한 줄 · 나를 위한 순간 · [내 영상] 은 Library 가 맡는다.
// 공개 줄(팔로우한 트리 · 나를 위한 순간)은 서버가 준 실제 공개 트리/순간만 쓰고, 자료가 없으면 줄을 숨긴다.
// 최근 본 트리(디자인 v7.12 home.js 의 Recent): 이 기기에만 두고 회원마다 따로 적는다. 남기는 것은 트리 번호 · 보던 순간 번호 · 때뿐이다.
//   들어오지 않았으면 읽지도 적지도 않는다. 트리 화면(tree.js)은 고치지 않고, 보는 순간이 바뀌어 다시 그려질 때 여기서 적는다.
const Recent=(()=>{
 const key=()=>Store.nick?'recent.'+(ServerApi.subject()||Store.nick):'';
 const list=()=>{const k=key(),v=k?readJson(k,[]):[];return Array.isArray(v)?v.filter(r=>r&&typeof r.k==='string'):[]};
 const keep=rows=>{const k=key();if(k)storeLocal(k,rows.length?JSON.stringify(rows.slice(0,24)):null)};
 function note(k,at){if(!k||!key())return;const rows=list();if(rows[0]?.k===k&&rows[0].at===(at||''))return;keep([{k,at:at||'',when:Date.now()},...rows.filter(r=>r.k!==k)])}
 function see(){
   if(typeof TreePage!=='object'||$('treePage').hidden||!/\/tree\/?$/.test(location.pathname))return;
   const t=TreePage.tree,m=TreePage.now,q=new URLSearchParams(location.search),k=q.get('g')?'g='+q.get('g'):t?.key&&q.get('t')===t.key?'t='+t.key:'';
   if(t&&m&&!t.mix&&!t.draft)note(k,m.momentKey)
 }
 const eye=new MutationObserver(see);for(const id of ['seeAt','seeLine','treeName'])eye.observe($(id),{childList:true,characterData:true,subtree:true});
 return {list,note,keep}
})();
const Home=(()=>{
 const flow=$('flow'),{el,button}=LT;
 let playsSeq=0,browseSeq=0,publicReady=false;
 const open=(t,i,play=true)=>LT.go(t.key?'/tree?t='+t.key:'/tree?g='+t.given,i==null?{play}:{at:i,play});
 const latest=t=>Math.max(0,...t.moments.map(m=>Number(m.at)||0));
 // #3115: 담아 온 트리는 이미 남겨 둔 출처(handle · title)만 작게 보여 준다.
 function fromText(t){
   const v=t?.visitSource;if(!v)return '';
   const who=String(v.handle||'').trim(),name=String(v.title||'').trim();
   if(who&&name)return T('fromTakenTree',{who,x:name});
   if(who)return T('fromTreeOf',{x:who});
   return name?T('fromTakenTreeTitle',{x:name}):'';
 }
 function treeCard(t,branch=true){
   const wrap=el('div','twig'),b=button('treeCard','',()=>open(t,0)),meta=el('span','',LT.list(T('treeCount',t.moments.length),LT.talks(Store.total(t)))),from=fromText(t);
   if(from)meta.append(el('small','treeFrom',from));
   b.append(LT.stack(t.moments.slice().reverse()),el('strong','',t.name),meta);
   wrap.append(b);
   if(branch&&t.mine)wrap.append(button('branch','+',()=>Composer.open({tree:t}),T('addToX',{x:t.name})));
   return wrap
 }
 function momentCard(t,m,idx){
   const b=button('momentCard','',()=>open(t,idx==null?t.moments.indexOf(m):idx)),img=LT.pic(el('img'),m),line=LT.line(m);
   const under=LT.list(m.memo&&m.memo!==line?m.memo:'',LT.talks(m.comments));
   img.alt='';b.append(img,el('strong','',line||t.name));if(under)b.append(el('span','',under));return b
 }
 function whyOf(id){
   const s=$(id);if(!s)return null;
   let w=s.querySelector('.laneWhy');
   if(!w){w=el('p','laneWhy');const h=s.querySelector('header');if(h)h.after(w);else s.prepend(w)}
   return w
 }
 function lane(id,nodes,whyText){
   const s=$(id);if(!s)return;
   s.hidden=!nodes.length;
   const rail=s.querySelector('.rail');if(rail)rail.replaceChildren(...nodes);
   const w=whyOf(id);if(w){w.textContent=nodes.length?(whyText||''):'';w.hidden=!nodes.length||!whyText}
 }
 function toggleLane(id,on,whyText){
   const s=$(id);if(!s)return;
   const show=!!on;s.hidden=!show;
   const w=whyOf(id);if(w){w.textContent=show?(whyText||''):'';w.hidden=!show||!whyText}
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
  const open=()=>LT.go(p.local?'/result':'/result?play='+encodeURIComponent(p.playId),{from:'home'});
  const b=button('unplantedCard','',open);
  const art=el('span','art'),img=el('img');img.src=LT.lemon(p.characterId);img.alt='';art.append(img);
  b.append(art,el('strong','',p.name),el('span','sub',p.result||T('notPlantedYet')),el('span','when',LT.list(when,T('notPlantedYet'))));
  return b
 }
 function pending(){
   const list=Store.unplanted?Store.unplanted():[],now=Date.now();
   const labels=list.map(p=>playedAt(p.createdAt,now)),seen={};
   for(const l of labels)if(l)seen[l]=(seen[l]||0)+1;
   lane('laneUnplanted',list.map((p,i)=>pendingCard(p,seen[labels[i]]>1?playedAt(p.createdAt,now,true):labels[i])),T('whyUnplantedPlays'));
 }
 document.querySelectorAll('.lane').forEach(s=>{
   const rail=s.querySelector('.rail'),head=s.querySelector('header');
   if(!rail||!head)return;
   const turn=el('span','turns');
   for(const [text,name,d] of [['‹',T('back'),-1],['›',T('next'),1]])
     turn.append(button('',text,()=>rail.scrollBy({left:d*rail.clientWidth*.8,behavior:'smooth'}),name));
   head.append(turn);
   const fit=()=>{turn.hidden=rail.scrollWidth<=rail.clientWidth+4};
   new ResizeObserver(fit).observe(rail);new MutationObserver(()=>requestAnimationFrame(fit)).observe(rail,{childList:true})
 });
 function hideForYou(){
   const s=$('laneForYou');if(!s)return;
   const g=s.querySelector('.cardGrid');if(g)g.replaceChildren();
   const w=s.querySelector('.laneWhy');if(w){w.textContent='';w.hidden=true}
   const more=s.querySelector('.fyMore');if(more){more.onclick=null;more.hidden=true}
   s.hidden=true
 }
 // 나를 위한 순간: 내 트리에서 많이 나온 사람 top 5 를 바탕으로 공개 순간을 비슷한 순간 6 · 새로운 순간 4 로 섞는다.
 // 공개 순간이 없으면 줄이 없다. 서버에 없는 인기(hot)·관심사·최근 본 줄은 만들지 않는다.
 function forYou(own,pub){
   const s=$('laneForYou');if(!s)return;
   const top=Taste.keys();      // 내 취향(taste.js): 손으로 고른 것 + 내 트리에서 센 것
   const seen=new Set(own.flatMap(t=>t.moments.map(m=>m.id))),all=[];
   for(const t of pub)for(const m of t.moments){
     if(m.out||seen.has(m.id)||Taste.forgets(m,t))continue;
     seen.add(m.id);
     all.push({t,m,i:t.moments.indexOf(m),near:top.some(k=>Taste.fits(k,m,t))})
   }
   for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
   const a=all.filter(x=>x.near),b=all.filter(x=>!x.near),mix=[];
   while(a.length||b.length){for(let k=0;k<6&&a.length;k++)mix.push(a.shift());for(let k=0;k<4&&b.length;k++)mix.push(b.shift())}
   if(!mix.length){hideForYou();return}
   const hand=Taste.saved().on,folks=top.filter(k=>k[0]==='p'),names=(hand.length?hand:folks.length?folks:top).slice(0,2).map(Taste.name);
   const reason=names.length?T(hand.length?'taste_forYou':'forYouWhyPeople',{x:names.join(' · ')}):T('forYouWhyMix');
   const w=s.querySelector('.laneWhy');if(w){w.textContent=reason;w.hidden=false}
   const grid=s.querySelector('.cardGrid'),more=s.querySelector('.fyMore');
   let drawn=0;
   const next=()=>{const chunk=mix.slice(drawn,drawn+24);grid.append(...chunk.map(x=>momentCard(x.t,x.m,x.i)));drawn+=chunk.length;if(more)more.hidden=drawn>=mix.length};
   grid.replaceChildren();if(more){more.textContent=T('readMore');more.onclick=next;more.hidden=false}
   s.hidden=false;next()
 }
 function fill(own,data){
   const pub=(Array.isArray(data.trees)?data.trees:[]).filter(t=>t&&Array.isArray(t.moments)&&t.moments.some(m=>!m.out));
   const keys=new Set(own.map(t=>t.key)),others=pub.filter(t=>t.who!==Store.nick&&!keys.has(t.key));
   const who=new Set((Array.isArray(data.follows)?data.follows:[]).map(f=>f.who));
   lane('laneFresh',others.filter(t=>who.has(t.who)).sort((a,b)=>latest(b)-latest(a)).slice(0,15).map(t=>treeCard(t)),T('whyFollowedTrees'));
   forYou(own,pub);Taste.paint(others);Taste.ask()
 }
 async function draw(){
   const mark=++browseSeq,me=!!Store.nick,own=Store.trees,got=Store.got();
   flow.classList.toggle('guest',!me);flow.classList.toggle('mine',me);
   if(typeof Library==='object'&&Library&&Library.draw()){
     if(typeof Hero!=='undefined')Hero.clear();
     return
   }
   lane('laneTrees',own.map(t=>treeCard(t)),T('whyMyTrees'));
   const rec=own.flatMap(t=>t.moments.map((m,i)=>({t,m,i})).reverse()).slice(0,30);
   lane('laneRecent',rec.map(({t,m,i})=>momentCard(t,m,i)),T('whyRecentMoments'));
   lane('laneGot',got.map(t=>treeCard(t)),T('whyGotTrees'));
   pending();
   // 다른 기기에서 끝낸 판도 서버 기록에서 다시 읽어 이 줄에 채운다(이 기기 초안은 바로 위에서 이미 그렸다).
   if(me&&Store.refreshPlays){const markP=++playsSeq;Store.refreshPlays().then(()=>{if(markP===playsSeq&&!$('myhome').hidden&&!flow.hidden)pending()})}
   $('resume').hidden=true;      // 112번: 맨 위 바로 재생 없음
   if(!me){
     // 손님의 첫 화면은 대문이다(app.js). 여기서는 나간 사람의 줄이 남지 않게 비우기만 한다.
     Taste.hide();if(typeof Hero!=='undefined')Hero.clear();$('heroSlot').hidden=true;
     toggleLane('lanePlay',false);
     lane('laneFresh',[],T('whyFollowedTrees'));
     hideForYou();
     $('empty').hidden=true;flow.scrollTop=0;return
   }
   // 내 트리가 아직 없는 사람에게는 놀이 배너와 놀이 줄을 먼저 보인다(디자인 105번).
   if(typeof Hero!=='undefined'){if(own.length)Hero.clear();else Hero.place($('heroSlot'))}
   if(own.length)$('heroSlot').hidden=true;
   $('empty').hidden=!!own.length;
   toggleLane('lanePlay',true,T('whyLovetreePick'));
   lane('laneFresh',[],T('whyFollowedTrees'));
   flow.scrollTop=0;
   if(!publicReady){const s=$('laneFresh'),rail=s&&s.querySelector('.rail');if(s&&rail){s.hidden=false;rail.replaceChildren(el('p','brNone lvLoading',T('loadingDots'))) }}
   let data=null;
   try{const gotData=await account.browse();data=gotData||{trees:[],follows:[]};publicReady=true}catch{}
   if(mark!==browseSeq||flow.hidden||$('myhome').hidden||!Store.nick)return;
   if(data)fill(own,data);
   else{Taste.paint(null);const s=$('laneFresh'),rail=s&&s.querySelector('.rail');if(s&&rail){s.hidden=false;const old=[...rail.children].filter(x=>x.id!=='homeFail');const box=el('div','brNone lvTrouble');box.id='homeFail';box.style.cssText='flex-direction:column;gap:10px;min-height:0;padding:12px 0;flex:none';box.setAttribute('role','status');box.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>Home.draw()));rail.replaceChildren(box,...old)}}
 }
 return {draw,treeCard,momentCard,playedAt,fromText,top(){flow.scrollTo({top:0,behavior:'smooth'});if(!$('empty').hidden)$('empty').querySelector('input').focus()}}
})();
