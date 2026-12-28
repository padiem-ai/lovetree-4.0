'use strict';
// 앞 판의 화면이다. 지금 화면은 trees11.js 이고 이 파일은 부르지 않는다. 차례 · 나라 · 기간 · 찾기 · 보는 모양의 코드만 남겨 둔다(#3376).
// #3063: /v51/trees — 트리 목록. 거르는 줄(sift.js)과 보는 모양 다섯(표지 · 서재 · 보드 · 지도 · 돌려 보기). 모양 · 차례 · 글은 확정 디자인 v7.12 의 browse.js 그대로다(#3213).
// 바탕은 5 의 공개 자료(account.browse)이고, 나라 · 즐겨찾기는 4.1 의 공개 목록 길(pool.js)에서, 하루 · 한 주의 공감은 순간의 순위 길에서 읽어 트리마다 더한다.
// 심은 때는 서버가 따로 주지 않아 그 트리에 가장 먼저 담은 순간의 때로 센다.
const Browse=(()=>{
 const {el,button}=LT;
 const page=$('treesPage'),body=$('trBody'),form=$('trFind'),input=$('trSearch');
 const LOOKS=[['cover','covers'],['books','shelf'],['pins','board'],['map','map'],['ring','spin']];
 const PAGE=12;
 let turn=0,step=0,trees=[],more=[],follows=new Set(),sort='hot',span='all',scope='all',land='',mapLand='',words='',matches=Topic.query(''),failed=false,ui=null,when=null,small=null,rows=[],spin=0,at=0,watch=null,bare=false,noRanks=false,sums=null,open={n:0};
 let look=LOOKS.some(([k])=>k===readLocal('treesLook'))?readLocal('treesLook'):'cover';
 const failBox=again=>{const d=el('div','brNone lvTrouble listTrouble');d.setAttribute('role','status');d.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),again));return d};
 const likesOf=t=>t.brief?t.hearts||0:(t.moments||[]).reduce((n,m)=>n+(m.likes||0),0);
 const saysOf=t=>t.brief?t.says||0:(t.moments||[]).reduce((n,m)=>n+(m.comments||0),0);
 if(form&&input){
   Topic.field(form,input);
   input.autocomplete='off';input.spellcheck=false;
   form.onsubmit=e=>{e.preventDefault();input.blur()};
   input.oninput=e=>{if(e.isComposing)return;const value=input.value.trim();if(words===value)return;words=value;matches=Topic.query(words);open.n=0;if(!page.hidden)draw()};
   input.oncompositionend=()=>input.oninput({})
 }
 // 즐겨찾기: 4.1 과 같은 서버 값
 function star(t){
   const b=button('star trStar','',async e=>{      // trStar · vCard: 안내 친구(guide.js)가 짚는 이름
     e.stopPropagation();if(b.disabled)return;b.disabled=true;const on=!Pool.starred(t.key);
     try{await Pool.star(t.key,on)}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
     b.disabled=false;paint();if(scope==='star'&&!page.hidden)draw()
   },T('favorites')+' · '+t.name);
   const paint=()=>b.setAttribute('aria-pressed',String(Pool.starred(t.key)));
   b.innerHTML='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.700 5.800 6.300.800-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.800Z"/></svg>';paint();return b
 }
 const row=(cls,...nodes)=>{const d=el('div',cls);d.append(...nodes);return d};
 const person=who=>LT.go(who===Store.nick?'/space':'/lovee?n='+encodeURIComponent(who));
 const meta=t=>LT.list(likesOf(t)&&T('heartsN',likesOf(t)),saysOf(t)&&T('commentsN',saysOf(t)));
 // 주인의 얼굴: 고른 캐릭터나 이름 첫 글자(#3213). 별명이 없으면 얼굴도 없다.
 function card(t,i=0){
   const d=el('div','cover '+(i%2?'odd':'')),b=button('vCard','',()=>Card.openTree(t)),img=LT.pic(el('img'),Card.shown(t)[0]||{});img.alt='';
   b.append(img,el('strong','',t.name));b.title=t.name;d.style.setProperty('--k',i);
   const who=t.who?button('by','',()=>person(t.who)):el('span','by');who.append(...(t.who?[Lovee.avatar(t.who)]:[]),el('span','',t.who===Store.nick?t.who:t.who?Sift.say('treeOf','',t.who)||t.who:''));if(t.who)who.title=t.who;
   d.append(b,row('coverFoot',who,...(t.who&&t.who!==Store.nick&&Pool.live()?[star(t)]:[])));
   const say=meta(t);if(say)d.append(row('coverInfo',el('small','',say)));
   return d
 }
 async function load(){
   await Safe.ready();
   let got;
   try{got=await account.browse()}catch(e){failed=true;throw e}
   trees=(Array.isArray(got.trees)?got.trees:[]).filter(t=>t&&Array.isArray(t.moments)&&t.moments.some(m=>!m.out)&&Safe.shows(t));
   follows=new Set((Array.isArray(got.follows)?got.follows:[]).map(f=>f.who).filter(Boolean));
   sums=null;failed=false;await Pool.favorites().catch(()=>{})
 }
 // 같은 러비는 한 쪽에 셋까지(인기 차례). 넘치는 것은 다음 쪽으로.
 function spread(list,who,cap=3){const out=[],rest=list.slice();let size=PAGE+3;
   while(rest.length){const n=new Map,now=[];for(let i=0;i<rest.length&&now.length<size;){const k=who(rest[i]),c=n.get(k)||0;if(c<cap){n.set(k,c+1);now.push(...rest.splice(i,1))}else i++}
     if(now.length<size)now.push(...rest.splice(0,size-now.length));out.push(...now);size=PAGE}
   return out}
 const said=t=>matches(t.name,t.subject,t.who,...(t.moments||[]).filter(m=>!m.out).flatMap(m=>[LT.line(m),m.videoTitle||'',...(People.of(m,t)||[]).map(p=>People.name(p))]));
 const union=(a,b)=>{const seen=new Set(a.map(t=>t.key));return [...a,...b.filter(t=>!seen.has(t.key))]};
 const known=l=>l.map(t=>trees.find(x=>x.key===t.key)||t);
 const rankOf=()=>sort==='again'?'week':sort==='hot'?span:'all';
 const planted=t=>Math.min(...[t.firstSavedAt,...(t.moments||[]).map(m=>m.at)].filter(x=>x>0));
 // 하루 · 한 주에 받은 공감: 순간의 순위를 트리마다 더한다
 async function need(k){
   if(k==='all'){return new Map()}
   if(sums?.has(k))return sums.get(k);
   let got=[];
   try{got=await Pool.ranks('moments',k);noRanks=false}catch(e){if(e?.status!==404&&e?.status!==400)throw e;noRanks=true}      // 순위 길이 없는 옛 서버
   const m=new Map();for(const r of got)m.set(String(r.shareId),(m.get(String(r.shareId))||0)+(Number(r.hearts)||0));
   (sums??=new Map()).set(k,m);return m
 }
 // 지금 고른 순서와 나라에 맞는 트리들. 못 읽으면 던진다(화면이 다시 시도를 보인다).
 async function gather(){
   const k=rankOf(),sum=await need(k);
   const list=(await Pool.shares({sort:'latest',land}).catch(e=>{if(sort==='hot'&&!land)return {rows:[]};throw e})).rows;
   let out=land?known(list):union(trees,list);
   if(scope==='star'&&!land){const miss=Pool.stars.filter(k=>!out.some(t=>t.key===k));out=[...out,...(await Promise.all(miss.slice(0,24).map(k=>Pool.whole(k).catch(()=>null)))).filter(Boolean)]}
   if(k!=='all'&&!land){const miss=[...sum.keys()].filter(k=>!out.some(t=>t.key===k)).slice(0,12);out=[...out,...(await Promise.all(miss.map(k=>Pool.whole(k).catch(()=>null)))).filter(Boolean)]}
   await Pool.each(out.filter(t=>t.brief||t.counted===undefined&&!trees.includes(t)),t=>Pool.hearts(t).catch(()=>t));
   if(sort!=='hot')await Pool.each(out.filter(t=>t.brief&&!t.born),async t=>{const f=await Pool.whole(t.key).catch(()=>null);if(f)t.born=planted(f)});
   const last=new Map(list.map(t=>[t.key,t.at]));
   return out.map(t=>{const born=t.born||planted(t);return {t,at:Number.isFinite(born)?born:last.get(t.key)||0,sum:sum.get(t.key)||0}})
 }
 const koName=x=>document.documentElement.lang==='ko'&&/[\uac00-\ud7a3]/.test(x.t.name||'')?1:0;
 const hearts=x=>rankOf()==='all'||bare?likesOf(x.t):x.sum;
 function pick(){
   bare=false;
   let list=more.filter(({t})=>Safe.shows(t)&&(scope!=='follow'||follows.has(t.who))&&(scope!=='star'||Pool.starred(t.key))&&(!words||said(t)));
   if(sort==='new')return list.sort((a,b)=>b.at-a.at||koName(b)-koName(a));
   if(sort==='again'){
     const week=Date.now()-7*86400000,old=list.filter(x=>x.at&&x.at<week),back=old.filter(x=>hearts(x)>0);
     if(back.length||!old.length)return back.sort((a,b)=>hearts(b)-hearts(a));
     bare=true;const l=old.filter(x=>likesOf(x.t)>0).sort((a,b)=>likesOf(b.t)-likesOf(a.t));if(!l.length)bare=false;return l
   }
   if(span!=='all')list=list.filter(x=>hearts(x)>0);
   const popular=spread(list.sort((a,b)=>koName(b)-koName(a)||hearts(b)-hearts(a)||b.at-a.at),x=>x.t.who);
   if(words)popular.sort((a,b)=>Number(matches(b.t.name,b.t.subject))-Number(matches(a.t.name,a.t.subject)));
   return popular
 }
 function build(){
   if(ui)return;
   const set=fn=>k=>{fn(k);open.n=0;refresh()};
   const who=Sift.drop(Sift.say('siftWhoTr','trees'),[['all',Sift.say('siftAll','all')],['follow',T('loveesIFollow'),Sift.say('siftFollowTr')],['star',T('favorites'),Sift.say('siftStarTr')]],()=>scope,k=>{scope=k;open.n=0;scope==='star'?refresh():draw()});who.id='trWho';
   const where=Sift.lands(()=>land,set(k=>{land=k;mapLand=k}));where.id='trLand';
   when=Sift.drop(Sift.say('siftSpan','rankMore'),Sift.spans(),()=>span,set(k=>{span=k}));when.id='trSpan';
   const turnTo=k=>{if(look===k)return;look=k;open.n=0;storeLocal('treesLook',k);paint();draw()};
   small=Sift.drop(Sift.say('siftLook','trees'),LOOKS.map(([k,t])=>[k,T(t)]),()=>look,turnTo,'look');small.id='trLook';
   const side=el('span','siftLooks');side.setAttribute('role','group');side.setAttribute('aria-label',Sift.say('siftLook','trees'));
   side.append(...LOOKS.map(([k,t])=>{const b=button('',T(t),()=>turnTo(k));b.dataset.k=k;return b}));
   const any=button('barAction randomReel',T('randomReel'),()=>{if(rows.length)Card.openTree(rows[Math.floor(Math.random()*rows.length)].t)},Sift.say('sayTrRandom','randomReel'));any.id='trRandom';
   $('trSort').remove();
   ui=Sift.bar({sorts:[['hot',Sift.say('sortRank','popular')],['new',T('sortNew')],['again',T('sortAgain')]],now:()=>sort,set:set(k=>{sort=k}),id:'trSort',form,go:any,drops:[who,where,when,small],side});
   $('trTools').replaceChildren(ui.node);page.classList.add('sifted')
 }
 function paint(){
   if(!ui)return;ui.paint();small.paint();when.hidden=sort!=='hot'||noRanks;
   ui.node.querySelectorAll('.siftLooks button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===look)));
   ui.tell(sort==='new'?Sift.say('sayTrNew'):sort==='again'?Sift.say(bare?'sayTrBare':'sayTrAgain'):span==='today'?Sift.say('sayTrDay','today'):span==='week'?Sift.say('sayTrWeek','thisWeek'):Sift.say('sayTrHot','byHearts'));
 }
 const emptySay=()=>scope==='star'?T('noFavoriteTrees'):scope==='follow'&&!follows.size?T('youDontFollowAnyLovees'):words?T('noTrees'):sort==='hot'&&span!=='all'?Sift.say(span==='today'?'noTrDay':'noTrWeek','noTrees'):sort==='again'?Sift.say('noTrAgain','noTrees'):T('noTrees');
 const nobody=text=>{const i=el('img','face');i.src=LT.lemon('wave');i.alt='';return [i,el('strong','',text)]};
 // 다시 그려도 누르던 단추에 초점을 돌려준다
 function hold(){const a=document.activeElement;if(!body.contains(a))return ()=>{};const key=a.className+' '+(a.ariaLabel||a.textContent);return ()=>[...body.querySelectorAll('button')].find(b=>b.className+' '+(b.ariaLabel||b.textContent)===key)?.focus({preventScroll:true})}
 function draw(){
   clearInterval(spin);watch?.disconnect();watch=null;
   const none=$('trNone'),back=hold(),shown=pick();rows=shown;
   paint();
   // 이미 보이던 목록은 그대로 두고, 그 위에 다시 시도 안내를 남긴다. 처음부터 못 불러왔으면 빈 목록이라고 하지 않는다.
   const top=failed?[failBox(treesPage)]:[];
   none.hidden=failed||!!shown.length;none.replaceChildren(...(none.hidden?[]:nobody(emptySay())));
   body.className='trees '+look;
   if(!shown.length){body.replaceChildren(...top);return}
   const front=sort==='hot'&&!words&&scope==='all'&&look==='cover'?Sift.front(shown,hearts):{rows:shown,n:0},list=front.rows.map(x=>x.t);
   // 첫 쪽은 줄이 꽉 차게(화면이 넓으면 더 많이)
   const cols=Math.max(1,getComputedStyle(body).gridTemplateColumns.split(' ').length),size=look==='books'?Math.max(PAGE,Math.floor((body.clientWidth-48)/68)*2-3):cols*Math.max(3,Math.ceil(PAGE/cols));
   if(look==='books')body.replaceChildren(...top,Sift.pages(list,book,size,open));
   else if(look==='map')map(top);
   else if(look==='ring')ring(list,top);
   else body.replaceChildren(...top,Sift.pages(list,(t,i)=>Sift.pin(card(t,i),i,front.n),size,open));
   back()
 }
 // 서재의 책: 디자인은 그 트리의 친구 얼굴과 색을 쓴다. 남의 트리의 친구를 서버가 주지 않아 얼굴은 비워 두고 색만 차례로 돌린다.
 function book(t,i){
   const b=button('spine','',()=>Card.openTree(t),t.name),img=LT.pic(el('img','front'),Card.shown(t)[0]||{});img.alt='';b.title=t.name;
   b.style.cssText='--c:'+['#ffe143','#ffd4d7','#e3dbff','#cedffd','#ffdbad','#ddefa1','#bfece7'][i%7]+';--h:'+(198+i*37%62)+'px;--w:'+(50+i*13%26)+'px';
   b.append(el('span','',t.name),img);return b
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
     for(const [c,n] of list){const p=m.at(c);if(!p)continue;const b=button('mapPin','',()=>fill(c),Lands.name(c)+' '+T('treesN',n));b.dataset.land=c;b.style.cssText='left:'+p[0]+'px;top:'+p[1]+'px;--d:'+Math.round(10+Math.sqrt(n/most)*18)+'px';b.append(el('i'),el('b','',Lands.name(c)+' '+Sift.num(n)));b.setAttribute('aria-pressed',String(c===mapLand));box.append(b);pins.set(c,b)}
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
       title.append(el('small','',LT.list(Sift.say({hot:'mapHot',new:'mapNew',again:'mapAgain'}[sort]),T('treesN',scope==='all'&&!words?got.total:l.length))));side.replaceChildren(title,...(l.length?[Sift.pages(l,card,6)]:[el('p','soft',T('noTrees'))]));side.scrollTop=0
     }catch{if(here()&&mapLand===c)side.replaceChildren(title,failBox(()=>fill(c)))}
   }
   async function open(){
     try{list=(await Pool.lands()).filter(([c])=>!land||c===land)}catch{if(here())side.replaceChildren(failBox(open));return}
     if(!here())return;
     place();watch=new ResizeObserver(place);watch.observe(box);
     const first=list.some(([c])=>c===mapLand)?mapLand:list[0]?.[0];
     if(first)fill(first);else side.replaceChildren(el('p','soft',T('noTreesOnTheMap')))
   }
   open()
 }
 // 돌려 보기: 둥글게 선 표지가 저절로 돌고, 끌거나 단추로 넘긴다. 움직임을 줄인 기기에서는 저절로 돌지 않는다.
 function ring(all,top=[]){
   const list=all.slice(0,24),n=list.length,stage=el('div','wheel'),cap=el('div','ringCap');at=Math.min(at,n-1);
   const items=list.map((t,i)=>{const b=button('','',()=>i===at?Card.openTree(t):go(i),t.name),img=LT.pic(el('img'),Card.shown(t)[0]||{});img.alt='';b.append(img);stage.append(b);return b});
   function go(i,auto=false){
     at=(i+n)%n;
     items.forEach((b,k)=>{let d=k-at;if(d>n/2)d-=n;if(d<-n/2)d+=n;const a=Math.abs(d);b.style.transform='translate(-50%,-50%) translateX('+Math.sign(d)*(a?46+a*17:0)+'%) translateZ('+-a*130+'px) rotateY('+-Math.sign(d)*Math.min(a*24,58)+'deg)';b.style.zIndex=50-a;b.style.opacity=a>4?0:1;b.classList.toggle('far',a>4);b.tabIndex=a?-1:0;if(a)b.setAttribute('aria-hidden','true');else b.removeAttribute('aria-hidden')});
     const t=list[at],c=card(t);cap.replaceChildren(el('strong','',t.name),c.querySelector('.coverFoot'),el('small','',meta(t)));if(!auto)rest()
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
     const none=$('trNone');none.hidden=false;none.textContent=T('loadingDots');body.replaceChildren()
   }
   paint();
   try{await load()}catch{if(mark!==turn)return;draw();return}
   if(mark!==turn)return;
   await refresh()
 }
 return {trees:treesPage,drop(){++turn;clearInterval(spin);watch?.disconnect();watch=null;Sift.close()},get rows(){return trees},sortTree:k=>{sort=k;refresh()},get treeSort(){return sort}}
})();
