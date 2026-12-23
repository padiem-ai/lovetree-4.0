'use strict';
// #3063: /v51/trees — 트리 목록. 거르는 줄(sift.js)과 보는 모양 다섯(표지 · 서재 · 보드 · 지도 · 돌려 보기).
// 바탕은 5 의 공개 자료(account.browse)이고, 순서 · 나라 · 이번 주 표 · 즐겨찾기는 4.1 의 공개 목록 길(pool.js)에서 읽는다.
// 서버에 담은 날짜가 없어서 '새로'는 최근에 움직인 차례, '다시 피어난'은 조용해진 지 오래된 차례로 고른다.
const Browse=(()=>{
 const {el,button}=LT;
 const page=$('treesPage'),body=$('trBody'),form=$('trFind'),input=$('trSearch');
 const LOOKS=[['cover','covers'],['books','shelf'],['pins','board'],['map','map'],['ring','spin']];
 let turn=0,step=0,trees=[],more=[],follows=new Set(),sort='hot',span='all',scope='all',land='',mapLand='',words='',matches=Topic.query(''),failed=false,ui=null,when=null,rows=[],spin=0,at=0,watch=null;
 let look=LOOKS.some(([k])=>k===readLocal('treesLook'))?readLocal('treesLook'):'cover';
 const failBox=again=>{const d=el('div','brNone lvTrouble listTrouble');d.setAttribute('role','status');d.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),again));return d};
 const likesOf=t=>t.brief?t.hearts||0:(t.moments||[]).reduce((n,m)=>n+(m.likes||0),0);
 const saysOf=t=>t.brief?t.says||0:(t.moments||[]).reduce((n,m)=>n+(m.comments||0),0);
 if(form&&input){
   Topic.field(form,input);
   input.autocomplete='off';input.spellcheck=false;
   form.onsubmit=e=>{e.preventDefault();input.blur()};
   input.oninput=e=>{if(e.isComposing)return;const value=input.value.trim();if(words===value)return;words=value;matches=Topic.query(words);if(!page.hidden)draw()};
   input.oncompositionend=()=>input.oninput({})
 }
 function followBtn(who){
   const b=button('cardFollow','');b.dataset.who=who;
   const paint=(x,on)=>{x.textContent=on?T('following'):T('follow');x.setAttribute('aria-pressed',String(on));x.className='cardFollow '+(on?'line':'yes')};
   paint(b,follows.has(who));
   b.onclick=async e=>{
     e.stopPropagation();
     if(!Store.nick){LT.join({run:async()=>{await account.follow(who,true);return null}});return}
     const on=!follows.has(who);
     try{await account.follow(who,on);on?follows.add(who):follows.delete(who);document.querySelectorAll('.cardFollow').forEach(x=>{if(x.dataset.who===who)paint(x,follows.has(who))})}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
   };
   return b
 }
 // 즐겨찾기: 4.1 과 같은 서버 값
 function star(t){
   const b=button('trStar','',async()=>{
     if(b.disabled)return;b.disabled=true;const on=!Pool.starred(t.key);
     try{await Pool.star(t.key,on)}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
     b.disabled=false;paint();if(scope==='star'&&!page.hidden)draw()
   },T('favorites')+' · '+t.name);
   const paint=()=>b.setAttribute('aria-pressed',String(Pool.starred(t.key)));
   b.innerHTML='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800-4.200-4.100 5.800-.8Z"/></svg>';paint();return b
 }
 function card(t,i=0){
   const d=el('div','cover'+(i%2?' odd':'')),c=Card.tree(t);
   if(t.brief)c.querySelector('small').textContent=t.count?T('momentsN',t.count):'';
   d.append(c);
   const foot=el('div','coverFoot'),by=el('span','by'),face=el('img','face');
   face.src=LT.lemon(t.characterId||'wave');face.alt='';
   by.append(face,el('span','',t.who||''));foot.append(by);
   const others=t.who&&t.who!==Store.nick;
   if(others)foot.append(followBtn(t.who));
   d.append(foot);
   if(others&&Pool.live())d.append(star(t));
   const likes=likesOf(t),says=saysOf(t);
   if(likes||says){const info=el('div','coverInfo');if(likes)info.append(el('small','',T('cardHeartsN',likes)));if(says)info.append(el('small','',LT.talks(says)));d.append(info)}
   return d
 }
 async function load(){
   await Safe.ready();
   let got;
   try{got=await account.browse()}catch(e){failed=true;throw e}
   trees=(Array.isArray(got.trees)?got.trees:[]).filter(t=>t&&Array.isArray(t.moments)&&t.moments.some(m=>!m.out)&&Safe.shows(t));
   follows=new Set((Array.isArray(got.follows)?got.follows:[]).map(f=>f.who).filter(Boolean));
   failed=false;await Pool.favorites().catch(()=>{})
 }
 // 같은 러비는 한 화면에 셋까지(인기 차례).
 function spread(rows,cap=3,size=12){const out=[],rest=rows.slice();while(rest.length){const n=new Map;for(const t of out.slice(-(size-1)))n.set(t.who,(n.get(t.who)||0)+1);let i=rest.findIndex(t=>(n.get(t.who)||0)<cap);if(i<0)i=0;out.push(...rest.splice(i,1))}return out}
 const said=t=>matches(t.name,t.subject,t.who,...(t.moments||[]).filter(m=>!m.out).flatMap(m=>[LT.line(m),m.videoTitle||'',...(People.of(m,t)||[]).map(p=>People.name(p))]));
 const union=(a,b)=>{const seen=new Set(a.map(t=>t.key));return [...a,...b.filter(t=>!seen.has(t.key))]};
 const known=l=>l.map(t=>trees.find(x=>x.key===t.key)||t);
 // 지금 고른 순서와 나라에 맞는 트리들. 못 읽으면 던진다(화면이 다시 시도를 보인다).
 async function gather(){
   const week=sort==='hot'&&span==='week';let list;
   if(week||land)list=(await Pool.shares({sort:sort==='hot'?'popular':'latest',land})).rows;
   else list=(await Pool.shares({sort:'latest'}).catch(e=>{if(sort==='hot')return {rows:[]};throw e})).rows;
   const base=week?list.filter(t=>t.week>0):land?list:union(trees,list),times=new Map(list.map(t=>[t.key,t.at])),votes=new Map(list.map(t=>[t.key,t.week]));
   let out=week||land?known(base):base;
   if(scope==='star'){const miss=Pool.stars.filter(k=>!out.some(t=>t.key===k));if(!week&&!land)out=[...out,...(await Promise.all(miss.slice(0,24).map(k=>Pool.whole(k).catch(()=>null)))).filter(Boolean)]}
   await Pool.each(out.filter(t=>t.brief||t.counted===undefined&&!trees.includes(t)),t=>Pool.hearts(t).catch(()=>t));
   return out.map(t=>({t,at:times.get(t.key)||t.firstSavedAt||0,week:votes.get(t.key)||0}))
 }
 const score=x=>sort==='hot'&&span==='week'?x.week:likesOf(x.t);
 function pick(){
   let list=more.filter(({t})=>Safe.shows(t)&&(scope!=='follow'||follows.has(t.who))&&(scope!=='star'||Pool.starred(t.key))&&(!words||said(t)));
   if(sort==='new')return list.slice().sort((a,b)=>b.at-a.at);
   if(sort==='again')return list.filter(x=>likesOf(x.t)>0).sort((a,b)=>(a.at||Infinity)-(b.at||Infinity)||likesOf(b.t)-likesOf(a.t));
   const order=new Map(spread(list.slice().sort((a,b)=>score(b)-score(a)).map(x=>x.t)).map((t,i)=>[t.key,i]));
   list=list.slice().sort((a,b)=>order.get(a.t.key)-order.get(b.t.key));
   if(words)list.sort((a,b)=>Number(matches(b.t.name,b.t.subject))-Number(matches(a.t.name,a.t.subject)));
   return list
 }
 function build(){
   if(ui)return;
   const set=fn=>k=>{fn(k);refresh()};
   const who=Sift.drop(T('trees'),[['all',Sift.say('siftAll','all')],['follow',T('loveesIFollow')],['star',T('favorites')]],()=>scope,k=>{scope=k;scope==='star'?refresh():draw()});who.id='trWho';
   const where=Sift.lands(()=>land,set(k=>{land=k;mapLand=k}));where.id='trLand';
   when=Sift.drop(Sift.say('siftSpan','rankMore'),[['all',T('allTime')],['week',T('thisWeek')]],()=>span,set(k=>{span=k}));when.id='trSpan';
   const side=el('span','siftLooks');side.setAttribute('role','group');side.setAttribute('aria-label',Sift.say('siftLook','trees'));
   side.append(...LOOKS.map(([k,t])=>{const b=button('',T(t),()=>{if(look===k)return;look=k;storeLocal('treesLook',k);paint();draw()});b.dataset.k=k;return b}));
   const any=button('barAction randomReel',T('randomReel'),()=>{if(rows.length)Card.openTree(rows[Math.floor(Math.random()*rows.length)].t)},T('randomReel'));any.id='trRandom';
   ui=Sift.bar({sorts:[['hot',T('popular')],['new',T('sortNew')],['again',T('sortAgain')]],now:()=>sort,set:set(k=>{sort=k}),host:$('trSort'),form,go:any,drops:[who,where,when],side,count:$('trCount')});
   $('trTools').replaceChildren(ui.node);page.classList.add('sifted')
 }
 function paint(){
   if(!ui)return;ui.paint();when.hidden=sort!=='hot';
   ui.node.querySelectorAll('.siftLooks button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===look)));
   ui.tell(Sift.say(sort==='new'?'sayTrNew':sort==='again'?'sayTrAgain':span==='week'?'sayTrWeek':'sayTrHot',sort==='hot'&&span==='all'?'byHearts':''));
   $('trRandom').disabled=!rows.length
 }
 const emptySay=()=>words?T('nothingFound'):scope==='star'?T('noFavoriteTrees'):scope==='follow'&&!follows.size?T('youDontFollowAnyLovees'):sort==='hot'&&span==='week'?Sift.say('noTrWeek','noTrees'):sort==='again'?Sift.say('noTrAgain','noTrees'):trees.length||land?T('noTrees'):T('noPublicTreesYet');
 // 다시 그려도 누르던 단추에 초점을 돌려준다
 function hold(){const a=document.activeElement;if(!body.contains(a))return ()=>{};const key=a.className+' '+(a.ariaLabel||a.textContent);return ()=>[...body.querySelectorAll('button')].find(b=>b.className+' '+(b.ariaLabel||b.textContent)===key)?.focus({preventScroll:true})}
 function draw(){
   clearInterval(spin);watch?.disconnect();watch=null;
   const none=$('trNone'),count=$('trCount'),back=hold(),shown=pick();rows=shown;
   paint();
   // 이미 보이던 목록은 그대로 두고, 그 위에 다시 시도 안내를 남긴다. 처음부터 못 불러왔으면 빈 목록이라고 하지 않는다.
   const top=failed?[failBox(treesPage)]:[];
   if(none){none.hidden=failed||!!shown.length||look==='map'&&!words;none.textContent=none.hidden?'':emptySay()}
   if(count)count.textContent=failed&&!more.length?'':T('treesN',shown.length);
   body.className=look==='cover'?'cardGrid':'trLook '+look;
   if(!shown.length&&(look!=='map'||failed||words)){body.replaceChildren(...top);return}
   const front=sort==='hot'&&!words&&scope==='all'?Sift.front(shown,score):{rows:shown,n:0},list=front.rows.map(x=>x.t);
   if(look==='books')body.replaceChildren(...top,...list.map(book));
   else if(look==='map')map(top);
   else if(look==='ring')ring(list,top);
   else body.replaceChildren(...top,...list.map((t,i)=>Sift.pin(card(t,i),i,front.n)));
   back()
 }
 function book(t,i){
   const b=button('spine','',()=>Card.openTree(t),t.name),img=LT.pic(el('img'),Card.shown(t)[0]||{});img.alt='';b.title=t.name;b.dataset.c=i%7;b.dataset.h=i*3%5;
   b.append(img,el('span','',t.name));return b
 }
 // 지도: 트리가 많은 나라부터 이름을 쓴다. 이름이 겹칠 자리면 점만 남기고, 대거나 누르면 이름이 나온다.
 function map(top=[]){
   const box=el('div','trMap'),side=el('div','trMapSide'),pins=new Map(),mark=turn+' '+step;let list=null;body.replaceChildren(...top,box,side);
   side.append(el('p','brNone',T('loadingDots')));
   const here=()=>box.isConnected&&mark===turn+' '+step;
   function place(){
     const w=box.clientWidth,h=box.clientHeight;if(!w||!list)return;
     const m=Lands.world(w,h),svg=el('span','trInk'),held=box.contains(document.activeElement)?document.activeElement.dataset.land:'';svg.innerHTML='<svg viewBox="0 0 '+w+' '+h+'" aria-hidden="true">'+m.ink('currentColor',.22)+'</svg>';box.replaceChildren(svg);pins.clear();
     const most=list[0]?.[1]||1;
     for(const [c,n] of list){const p=m.at(c);if(!p)continue;const b=button('mapPin','',()=>fill(c),Lands.name(c)+' '+T('treesN',n));b.dataset.land=c;b.style.cssText='left:'+p[0]+'px;top:'+p[1]+'px;--d:'+Math.round(8+Math.sqrt(n/most)*(innerWidth<=760?8:14))+'px';b.append(el('i'),el('b','',Lands.name(c)+' '+Sift.num(n)));b.setAttribute('aria-pressed',String(c===mapLand));box.append(b);pins.set(c,b)}
     const kept=[...pins.values()].map(b=>b.firstChild.getBoundingClientRect()),edge=box.getBoundingClientRect();let named=0;
     for(const b of pins.values()){
       let ok=false;
       for(const way of named<14?['','up','east','west']:[]){b.className='mapPin '+way;const r=b.lastChild.getBoundingClientRect();if(r.left>=edge.left&&r.right<=edge.right&&r.top>=edge.top&&r.bottom<=edge.bottom&&!kept.some(k=>r.left<k.right+3&&k.left<r.right+3&&r.top<k.bottom+2&&k.top<r.bottom+2)){ok=true;kept.push(r);named++;break}}
       if(!ok)b.className='mapPin mute'
     }
     if(held)pins.get(held)?.focus({preventScroll:true})
   }
   async function fill(c){
     mapLand=c;pins.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===c)));
     const title=el('h2','',Lands.name(c));side.replaceChildren(title,el('p','brNone',T('loadingDots')));
     try{
       const got=await Pool.shares({sort:sort==='hot'?'popular':'latest',land:c});await Pool.each(got.rows,t=>Pool.hearts(t).catch(()=>t));if(!here()||mapLand!==c)return;
       const l=known(got.rows).filter(t=>(scope!=='follow'||follows.has(t.who))&&(scope!=='star'||Pool.starred(t.key))&&(!words||said(t)));
       title.append(el('small','',T('treesN',scope==='all'&&!words?got.total:l.length)));side.replaceChildren(title,...(l.length?l.map(card):[el('p','brNone',T('noTrees'))]))
     }catch{if(here()&&mapLand===c)side.replaceChildren(title,failBox(()=>fill(c)))}
   }
   async function open(){
     try{list=(await Pool.lands()).filter(([c])=>!land||c===land)}catch{if(here())side.replaceChildren(failBox(open));return}
     if(!here())return;
     const all=list.reduce((n,x)=>n+x[1],0);$('trCount').textContent=T('treesN',all);
     place();watch=new ResizeObserver(place);watch.observe(box);
     const first=list.some(([c])=>c===mapLand)?mapLand:list[0]?.[0];
     if(first)fill(first);else side.replaceChildren(el('p','brNone',T('noTreesOnTheMap')))
   }
   open()
 }
 // 돌려 보기: 둥글게 선 표지가 저절로 돌고, 끌거나 단추로 넘긴다. 움직임을 줄인 기기에서는 저절로 돌지 않는다.
 function ring(all,top=[]){
   const list=all.slice(0,24),n=list.length,stage=el('div','wheel'),cap=el('div','ringCap');at=Math.min(at,n-1);
   const items=list.map((t,i)=>{const b=button('','',()=>i===at?Card.openTree(t):go(i),t.name),img=LT.pic(el('img'),Card.shown(t)[0]||{});img.alt='';b.append(img);stage.append(b);return b});
   function go(i,auto=false){
     at=(i+n)%n;
     items.forEach((b,k)=>{let d=k-at;if(d>n/2)d-=n;if(d<-n/2)d+=n;const a=Math.abs(d);b.style.transform='translate(-50%,-50%) translateX('+Math.sign(d)*(a?46+a*17:0)+'%) translateZ('+-a*130+'px) rotateY('+-Math.sign(d)*Math.min(a*24,58)+'deg)';b.style.zIndex=50-a;b.classList.toggle('far',a>4);b.tabIndex=a?-1:0;if(a)b.setAttribute('aria-hidden','true');else b.removeAttribute('aria-hidden')});
     const c=card(list[at]);cap.replaceChildren(el('strong','',list[at].name),c.querySelector('.coverFoot'));if(!auto)rest()
   }
   const calm=()=>reduced()||stage.matches(':hover')||body.contains(document.activeElement)||document.hidden;
   const rest=()=>{clearInterval(spin);if(!reduced()&&n>1)spin=setInterval(()=>{if(!stage.isConnected||page.hidden){clearInterval(spin);return}if(!calm())go(at+1,true)},2600)};
   let from=null;stage.onpointerdown=e=>{from=e.clientX};stage.onpointerup=e=>{if(from!=null&&Math.abs(e.clientX-from)>40)go(at+(e.clientX<from?1:-1));from=null};
   body.replaceChildren(...top,button('ringGo prev','‹',()=>go(at-1),T('back')),stage,button('ringGo next','›',()=>go(at+1),T('next')),cap);go(at)
 }
 // 고른 것이 바뀌면 그에 맞는 목록을 다시 묻는다. 보이던 카드는 새것이 올 때까지 남긴다.
 async function refresh(){
   const mark=turn,own=++step;paint();
   try{const got=await gather();if(mark!==turn||own!==step)return;more=got;failed=false}catch{if(mark!==turn||own!==step)return;failed=true}
   draw()
 }
 async function treesPage(){
   const mark=++turn;
   build();
   if(input)input.value=words;
   failed=false;
   if(!more.length){
     const none=$('trNone'),count=$('trCount');if(none){none.hidden=false;none.textContent=T('loadingDots')}if(count)count.textContent='';body.replaceChildren()
   }
   paint();
   try{await load()}catch{if(mark!==turn)return;draw();return}
   if(mark!==turn)return;
   await refresh()
 }
 return {trees:treesPage,drop(){++turn;clearInterval(spin);watch?.disconnect();watch=null;Sift.close()},get rows(){return trees},sortTree:k=>{sort=k;refresh()},get treeSort(){return sort}}
})();
