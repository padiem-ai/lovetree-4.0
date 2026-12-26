'use strict';
// #3063 M4a-2: 디자인 v6.17 의 detail.js 를 /v51/ 로 옮겼다. 바꾼 곳은 #3063 주석이 붙은 줄뿐이다.
// 화면 가득한 전체 지도(원본 시험판 v7-1 의 deepmap.js). 마인드맵 모양(limone/views/mind.js)에서 [크게 보기] 를 누르면 열린다.
// 재생기는 tree.js 의 것 하나뿐이다. 전체 지도에서는 slot() 이 지금 순간의 카드 자리를 알려 주고, 재생기가 그리로 옮겨 앉는다.
//   api: {pick(순번), order(번호들)|null, cut(순번)|null, full(참/거짓)}
const Detail=(()=>{
 // #3063 M4a-2: 감정 다섯 가지는 /v51/feel.js 의 것(/v5/ 전역 mood · theme 은 감정 셋이라 쓰지 않는다).
 const {mood,feelName,theme,glyphs,tints}=Feel51;
 // 폭 761px 이상은 확정 디자인 v7.12: 연 직후에는 카드만 보이고 순간을 누르면 가운데 큰 창에서 튼다. 번호 · 느낌 점 · 삭제 · 떼기가 있다. 휴대폰도 같고 카드만 두 줄로 내려간다. 눕힌 휴대폰은 전과 같다.
 const roomy=matchMedia('(min-width:761px) and (min-height:551px),(max-width:760px)'),wideMap=()=>roomy.matches;
 const map=$('mapAll'),NS='http://www.w3.org/2000/svg',KINDS=[['ring',T('mapRound')],['bundle',T('mapByFeel')],['story',T('mapInOrder')]];
 // 8차(101번 3): 아래 세 단추는 아이콘 + 두세 글자(둥글게 · 감정별 · 차례로). 고른 것은 그 트리 리모네 친구의 색.
 const KICON={ring:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/>',bundle:'<path d="M12 20V11M12 11 6 5M12 11l6-6M12 15l-5-3M12 15l5-3"/>',story:'<rect x="3" y="8" width="5" height="8" rx="1.5"/><rect x="10" y="8" width="5" height="8" rx="1.5"/><path d="M18 9l3 3-3 3"/>'},PAL={laugh:'#ffdbad',rewind:'#cedffd',sleep:'#e3dbff',glasses:'#ddefa1',phones:'#bfece7',wave:'#ffeb97',heart:'#ffd4d7'};      // limone/friends.js 의 친구 색(hex) 그대로
 const HEART='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.7s-7.7-4.7-9.4-9.6C1.4 7.6 3.5 4.3 7 4.3c2 0 3.6 1 5 2.9 1.4-1.9 3-2.9 5-2.9 3.5 0 5.6 3.3 4.4 6.8-1.7 4.900-9.400 9.600-9.400 9.600z"/></svg>';
 const feel=m=>feelName(mood(m)),name=(m,i)=>LT.line(m)||T('momentNo',i+1);
 const whyOf=(t,m)=>t.looks?.whys?.[m.momentKey]||t.looks?.board?.ties?.find(x=>x.b===m.momentKey)?.why||'';
 // 마인드맵에서 이은 선이 있으면 그 선을, 없으면 차례를 따라 잇는다. 첫 순간은 하트에서 나온다.
 const before=(t,i)=>{const links=t.looks?.links||[],k=t.moments[i].momentKey;return links.length?links.find(([,b])=>b===k)?.[0]||'':i?t.moments[i-1].momentKey:''};
 let now=null,open=false,kind='ring',z=1,fitted=true,moves=readLocal('mapMove')!=='0',L=null,shown=-1;
 const grove=at=>Math.floor(at/30)*30,dot=m=>{const s=LT.el('span',feel(m)?'md':'',feel(m));s.style.setProperty('--mc',theme(m));return s};
 const swap=(api,a,b)=>{const keys=now.t.moments.map(m=>m.momentKey),i=+a.dataset.pick,j=+b.dataset.pick;[keys[i],keys[j]]=[keys[j],keys[i]];api.order(keys)};

 // ---------- 전체 지도 ----------
 const top=LT.el('header','mapTop'),stage=LT.el('div','mapStage'),zoomer=LT.el('div','mapZoom'),canvas=LT.el('div','mapCanvas'),svg=document.createElementNS(NS,'svg'),heart=LT.button('mapHeart','',()=>{if(now.t.mine&&!now.t.mix)Cheer.open(now.t);else if(kind!=='story')fit()}),foot=LT.el('footer','mapFoot');
 const title=LT.el('h2'),count=LT.el('b','mapCount'),ways=LT.el('span','swap'),move=LT.button('line small','',()=>{moves=!moves;storeLocal('mapMove',moves?'1':'0');if(!moves)cards.forEach(c=>c.querySelectorAll('.fl').forEach(i=>i.classList.remove('show')));paintMove()});
 // 6판(그림 3): 맨 위 왼쪽 [← 원래 모양], 오른쪽 [✕]. 둥근 지도 · 가지 묶음 · 이어 보기는 아래 가운데 한 줄(처음 한 번 손가락이 짚는다).
 // 7차(100번 3-1): 지도가 화면을 덮어 아래 [모양 바꾸기]가 눌리지 않았다 → 지도 머리줄에 같은 단추(목록은 그 아래에 열림)
 const shapeBtn=LT.button('line small mapShape',T('changeView'),()=>now.api.shape?.(top));
 top.append(LT.button('line small mapBack','← '+T('originalShape'),()=>now.api.full(false)),title,count,LT.el('span','grow'),move,shapeBtn,LT.button('round mapShut','✕',()=>now.api.full(false),T('close')));
 const kinds=LT.el('span','swap'),pct=LT.button('line small pct','100%',()=>zoom(1));kinds.classList.add('mapKinds');kinds.append(...KINDS.map(([id,t])=>{const b=LT.button('',t,()=>{kind=id;z=1;fitted=true;kinds.classList.remove('hint');storeLocal('how.mapKinds','1');draw(true);now.api.seat?.()});b.dataset.kind=id;b.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+KICON[id]+'</svg><span>'+t+'</span>';return b}));
 const groves=LT.el('span','groves2'),back30=LT.button('line small','‹',()=>now.api.pick(grove(now.at)-30),T('previousTree2')),next30=LT.button('line small','›',()=>now.api.pick(grove(now.at)+30),T('nextTree3'));groves.append(back30,LT.el('b'),next30);
 // 넓은 화면의 큰 지도 아래줄에 느낌 줄이 선다(디자인 v7.12 의 calm.js). 같은 느낌만 보는 단추는 트리 화면과 한 값(TreeWide.only)을 쓴다.
 const feelBar=LT.el('nav','feelBar');feelBar.hidden=true;foot.prepend(feelBar);
 const zooms=[LT.button('line small zoomOnly',T('seeItAll'),()=>fit()),LT.button('line small zoomOnly','−',()=>zoom(z/1.2),T('smaller2')),pct,LT.button('line small zoomOnly','+',()=>zoom(z*1.2),T('bigger'))];pct.classList.add('zoomOnly');
 // 휴대폰: 아래에 느낌 줄. 누른 느낌의 순간만 또렷하다(디자인 calm.css 의 feelBar).
 let only=-1,onlyOf='';const feels=LT.el('nav','mapFeels');feels.hidden=true;feels.ariaLabel=T('ordName');
 function sift(){
   const ms=now.t.moments,id=now.t.key||now.t.name;if(onlyOf!==id){onlyOf=id;only=-1}
   const n=[0,0,0,0,0];for(const m of ms){const f=mood(m);if(f<5)n[f]++}if(only>=0&&!n[only])only=-1;
   feels.hidden=!matchMedia('(max-width:760px)').matches||ms.length<3||n.filter(Boolean).length<2;
   if(!feels.hidden)Reach.hold(feels,()=>feels.replaceChildren(...TreeWide.chips(n,ms.length,only,f=>{only=f;sift()})));
   else only=-1;
   const k=TreeWide.on()?TreeWide.only:only;      // 넓은 화면은 트리 화면의 느낌 줄과 한 값이다
   cards.forEach(c=>c.classList.toggle('away',k>=0&&mood(ms[+c.dataset.pick]||{})!==k))
 }
 foot.append(feels,kinds,groves,LT.el('span','grow'),...zooms);
 svg.setAttribute('class','mapLinks');heart.innerHTML='<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="rt" cx="50" cy="50" r="48.4"/><circle class="rp" cx="50" cy="50" r="48.4" pathLength="100"/></svg>'+HEART.replace('<svg','<svg class="hi"')+'<span class="hn"></span><span class="hc"></span>';
 canvas.append(svg,heart);zoomer.append(canvas);stage.append(zoomer);
 // 7차(100번 1-2): [이어 보기] 의 가운데 큰 카드 양옆(카드 바깥, 세로 가운데) ‹ ›
 const go=LT.el('div','mapGo');go.append(LT.button('round mapPrev','‹',()=>now.api.step?.(-1),T('previousMoment2')),LT.button('round mapNext','›',()=>now.api.step?.(1),T('nextMoment')));
 // 7차(100번 5-1 · 1-1): 둥근 지도 · 가지 묶음에서는 지도 배치를 그대로 두고(재생 카드를 키우지 않음) 지금 순간은 지도 옆 작은 칸에서 돈다(유튜브 최소 200 높이).
 //   칸을 누르거나 [⤢] 를 누를 때만 가운데 큰 창. ‹ › 는 앞뒤 순간. 폰은 지도 위에.
 const hint=LT.el('p','mapHint'),side=LT.el('aside','mapSide'),sideSlot=LT.el('div','mapSideSlot'),sideName=LT.el('b','mapSideName'),sideNo=LT.el('small','mapSideNo'),sideRow=LT.el('div','mapSideRow');
 sideRow.append(LT.button('round mapSidePrev','‹',()=>now.api.step?.(-1),T('previousMoment2')),sideNo,LT.button('round mapSideBig','⤢',()=>now.api.pick(now.at),T('watchBig')),LT.button('round mapSideNext','›',()=>now.api.step?.(1),T('nextMoment')));
 side.append(sideSlot,sideName,sideRow);
 const body=LT.el('div','mapBody');body.append(stage,go,side,hint);map.append(top,body,foot);
 const cards=new Map(),whys=new Map(),pills=new Map(),wide=new Set(),paintMove=()=>{move.textContent=T('moving')+' '+(moves?T('on'):T('off'));move.setAttribute('aria-pressed',moves)};paintMove();
 function card(m,i,at){
   const key=m.momentKey;let c=cards.get(key);
   if(!c){c=LT.el('article','dc');c.innerHTML='<div class="pic"><img alt=""><img class="fl" alt=""><img class="fl" alt=""><div class="seatIn"></div></div><div class="wd"><b></b><small></small></div><div class="dn"></div>';LT.pic(c.querySelector('img'),m,true);cards.set(key,c);canvas.append(c);c.onclick=e=>{if(!e.target.closest('button,.dn'))now.api.pick(+c.dataset.pick)};c.tabIndex=0;c.setAttribute('role','group');c.onkeydown=e=>{if(e.target===c&&(e.key==='Enter'||e.key===' ')){e.preventDefault();now.api.pick(+c.dataset.pick)}}}
   c.dataset.pick=i;c.classList.toggle('on',i===at);c.classList.toggle('tall',!!m.vertical);c.setAttribute('aria-current',i===at);c.ariaLabel=name(m,i);c.style.setProperty('--mc',theme(m));{const b=c.querySelector('.wd b');b.textContent=b.title=name(m,i)}
   const s=c.querySelector('.wd small');s.replaceChildren(...(now.api.feel&&mood(m)>4?[dots(m)]:[LT.el('span','',LT.time(m)||T('whole')),dot(m)]));if(now.api.cut&&now.t.moments.length>1){const x=LT.button('dx','×',()=>now.api.cut(+c.dataset.pick),T('deleteThisMoment'));s.append(x)}
   // 쪽지: 한 줄로 접혀 있다가 [펴기] 로 펴진다. 글을 누르면 고쳐 쓰고, 끌거나 [떼기] 를 누르면 서랍으로 간다.
   const n=c.querySelector('.dn'),can=now.api.memo;n.hidden=!m.memo;n.classList.toggle('open',wide.has(key));
   if(m.memo){const p=LT.el('p','',m.memo),b=LT.button('nb',wide.has(key)?T('fold'):T('unfold'),()=>{wide.has(key)?wide.delete(key):wide.add(key);draw()});n.replaceChildren(p,b);if(can){n.insertBefore(LT.button('nb',T('tearOff'),()=>void tear(key)),b);p.onpointerdown=e=>Memo.grab(e,{from:key,text:m.memo,node:n})}}
   return c
 }
 // 아직 느낌이 없는 순간: 카드에서 바로 색 점을 누른다
 function dots(m){const w=LT.el('span','feelDots');w.append(...[0,1,2,3,4].map(k=>{const b=LT.button('','',()=>now.api.feel(m.momentKey,glyphs[k]),feelName(k));b.title=feelName(k);b.style.setProperty('--c',tints[k]);b.append(LT.el('i',''));return b}));return w}
 // 메모를 통째로 떼어 서랍에 넣는다. 되돌리면 초 표시까지 그대로 돌아온다
 async function tear(key){
   const t=TreePage.tree,find=x=>x.moments.find(m=>m.momentKey===key),m=t&&find(t);if(!m?.memo)return;
   const id=newKey(),memo=m.memo,ticks=(m.ticks||[]).map(x=>({...x}));
   if(!await TreePage.change(k=>account.detach(k,key,id),d=>{(d.loose??=[]).unshift({memoKey:id,text:memo,from:key});const x=find(d);x.memo='';x.ticks=[]}))return;
   await TreePage.refresh();
   LT.toast(T('noteOff'),[T('undo'),async()=>{
     if(TreePage.tree?.key!==t.key||!await TreePage.change(k=>account.attach(k,id,key),d=>{d.loose=d.loose.filter(x=>x.memoKey!==id);const x=find(d);x.memo=memo;x.ticks=ticks}))return;
     await TreePage.refresh();const back=find(TreePage.tree);if(ticks.length&&back)await Memo.put(TreePage.tree,back,memo,ticks);TreePage.repaint()
   }])
 }
 function draw(fresh=false){
   if(!open||!now)return;const {t,at}=now,from=grove(at),ms=t.moments.slice(from,from+30),keys=new Set(ms.map(m=>m.momentKey)),W=stage.clientWidth,H=stage.clientHeight,phone=W<760;if(W<60)return;
   title.textContent=t.name;count.textContent=LT.count(t.moments.length);groves.hidden=t.moments.length<=30;groves.children[1].textContent=T('groveN',from/30+1);back30.disabled=!from;next30.disabled=from+30>=t.moments.length;
   kinds.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===kind));foot.querySelectorAll('.zoomOnly').forEach(b=>b.hidden=kind==='story');      // 10차(103번 1): [차례로] 에서는 [한눈에 보기] [− 100% +] 숨김
  drawFeelBar(t);
   go.hidden=kind!=='story';go.querySelector('.mapPrev').disabled=go.querySelector('.mapNext').disabled=t.moments.length<2;map.dataset.kind=kind;map.style.setProperty('--pal',PAL[t.characterId]||'#ffeb97');map.classList.toggle('phone',phone);
   for(const [k,c] of cards)if(!keys.has(k)){c.remove();cards.delete(k)}ms.forEach((m,i)=>card(m,from+i,at));sift();
   whys.forEach(w=>w.remove());whys.clear();if(kind==='ring')ms.forEach(m=>{const text=whyOf(t,m);if(text){const w=LT.el('span','why',text);w.style.setProperty('--mc',theme(m));canvas.append(w);whys.set(m.momentKey,w)}});
   const line=wideMap()?now.api.route?.()||[]:[],tied=!line.length||!!t.looks?.links?.length,row=ms.map((m,i)=>({m,i:from+i})).sort((a,b)=>line.indexOf(a.i)-line.indexOf(b.i)),rows=row.map(({m,i},n)=>({id:m.momentKey,note:m.memo||'',mood:feel(m),color:theme(m),tall:!!m.vertical,parent:tied?before(t,i):n?row[n-1].m.momentKey:''})),play=t.moments[at].momentKey;number();
   if(fresh)canvas.classList.add('instant');cards.forEach(c=>{c.hidden=false;if(phone&&kind!=='story')c.style.height=''});
   side.hidden=kind==='story'||wideMap();if(kind!=='story'){      // #3063 M4a-2: 지도 옆 작은 칸에서 지금 순간이 소리 없이 돈다(이어 보기는 가운데 큰 카드 안에서)
    const m=t.moments[at];sideName.textContent=name(m,at);sideNo.textContent=(at+1)+' / '+t.moments.length;side.querySelector('.mapSidePrev').disabled=side.querySelector('.mapSideNext').disabled=t.moments.length<2;side.classList.toggle('tall',!!m.vertical)}
   L=DeepMap.lay(rows,{kind,W,H,playing:kind==='story'?play:null,cards,whys,opened:wide,fold:folds[t.key],zoom:1,phone:phone&&kind!=='story',spread:wideMap(),key:t.key||'-'});hint.hidden=!(wideMap()&&kind==='bundle'&&t.moments.every(m=>mood(m)>4));hint.textContent=hint.hidden?'':T('mapNoFeel');      // #3063 M4a-2: 감정별 안내 문구와 동작은 고치는 중(B)이라 숨긴다
   cards.forEach((c,k)=>{const r=L.rects.get(k);c.hidden=!r;if(!r)return;c.style.width=r.w+'px';c.style.height=L.mobile?'':r.h+'px';c.style.transform='translate('+r.x.toFixed(1)+'px,'+r.y.toFixed(1)+'px)'});
   whys.forEach((w,k)=>{const b=L.bubbles.get(k);w.hidden=!b;if(b)w.style.transform='translate('+b.x+'px,'+b.y+'px)'});
   const rem=16,colorOf=k=>theme(ms.find(m=>m.momentKey===k.id)||ms.find(m=>feel(m)===k.key)||ms[0]);
   svg.setAttribute('width',L.W);svg.setAttribute('height',L.H);svg.innerHTML=L.links.map(k=>k.kind==='seq'?'<path class="seq" d="'+k.d+'" style="--mc:'+k.color+'"/>':'<path class="twig" d="'+DeepMap.twigShape(k.d,(k.w0||.28)*rem,k.w1!=null?k.w1*rem:2)+'" style="--mc:'+(k.color||colorOf(k))+'"/>').join('');
   heart.hidden=!L.heart;if(L.heart){const h=L.heart;heart.style.cssText='width:'+h.r*2+'px;height:'+h.r*2+'px;transform:translate('+(h.cx-h.r)+'px,'+(h.cy-h.r)+'px)';heart.querySelector('.hn').textContent=t.name;heart.querySelector('.hc').textContent=LT.count(t.moments.length);heart.querySelector('.rp').style.strokeDasharray=Math.min(100,(t.moments.length%30||30)/.3)+' 100'}
   pills.forEach(p=>p.remove());pills.clear();
   L.pills?.forEach((p,k)=>{if(!k&&wideMap())p.name=T('mapUnpicked');if(!k&&!p.name)return;const b=LT.button('mapPill'+(k?'':' none'),'',()=>{const s=new Set(folds[t.key]||DeepMap.folded(t.key||'-'));s.has(k)?s.delete(k):s.add(k);folds[t.key]=[...s];draw();Reach.put(pills.get(k))});b.append(LT.el('b','',p.name),LT.el('span','',p.count),LT.el('i','',p.folded?'+':'−'));b.style.cssText='width:'+p.w+'px;height:'+p.h+'px;transform:translate('+p.x+'px,'+p.y+'px);--mc:'+theme(ms.find(m=>feel(m)===k)||ms[0]);b.setAttribute('aria-expanded',!p.folded);canvas.append(b);pills.set(k,b)});
   scale();if(fresh||shown!==at){shown=at;reveal(play,fresh)}if(fresh)requestAnimationFrame(()=>canvas.classList.remove('instant'))
 }
 const folds={};
 // 재생 중인 카드의 재생기가 356×200 보다 작아지게는 줄이지 않는다.
 const least=()=>.3;      // 7차(5-1): 재생은 옆 칸에서 하므로 지도 카드 크기로 줄임 한도를 두지 않는다
 const whole=()=>Math.min(1,stage.clientWidth/L.W,stage.clientHeight/L.H);
 // 카드마다 보는 순서 번호(넓은 화면)
 function number(){const s=wideMap()&&(TreeWide.on()&&now?.api.seen?.()||now?.api.route?.())||[];for(const c of cards.values()){let n=c.querySelector('.mapNo');if(!n){n=LT.el('u','mapNo');c.append(n)}const p=s.indexOf(+c.dataset.pick);n.hidden=p<0;n.textContent=p+1;n.classList.toggle('one',p===0)}}
 // 느낌 줄: [놓은 순서 ▾] · 모두 n · 설렘 n … · 느낌 고르기 n. 고른 느낌은 TreeWide.only 하나를 트리 화면과 같이 쓴다.
 let sig='',ease=null,asked=false;
 function drawFeelBar(t){
  if(!TreeWide.on()){feelBar.hidden=true;return}
  if(!asked){asked=true;import('/v51/ease51.js').then(f=>{ease=f;sig='';if(open&&now)draw()},()=>{asked=false})}
  const only=TreeWide.only,id=t.key||t.given||t.name,n=[0,0,0,0,0];for(const m of t.moments){const f=mood(m);if(f<5)n[f]++}
  if(only>=0&&!n[only])TreeWide.setOnly(-1);
  const lack=ease?ease.feelLeft(t):0,key=[n,only,id,t.moments.length,lack,Feel51.glyphs.map((_,f)=>feelName(f))].join('|');
  if(sig===key){feelBar.hidden=t.moments.length<3;return}
  sig=key;feelBar.hidden=t.moments.length<3;feelBar.ariaLabel=T('ordName');
  const some=n.filter(Boolean).length,w=Order51.way(t),k={day:['ordNow_day','ord_day'],feel:['ordNow_feel','ord_feel'],put:['ordNow_put','ord_put']}[w],ord=LT.button('','',()=>now.api.ways?.(ord));
  ord.type='button';ord.className='ordGo';ord.replaceChildren(T(k[0]),LT.el('b','odMore',''));ord.lastChild.setAttribute('aria-hidden','true');ord.lastChild.innerHTML=TreeWide.DOWN;
  ord.ariaLabel=T('ordName')+' '+T(k[1]);ord.setAttribute('aria-expanded','false');if(now.api.bind)Order51.bind(ord);
  feelBar.replaceChildren(ord,...(some<2?[]:[-1,0,1,2,3,4]).filter(f=>f<0||n[f]).map(f=>{
   const b=LT.button('','',()=>{TreeWide.setOnly(only===f?-1:f);if(open&&now)draw()});b.type='button';if(f>=0){b.style.setProperty('--c',tints[f]);b.append(LT.el('i'))}
   b.append(f<0?T('tw_all'):feelName(f),LT.el('small','',String(f<0?t.moments.length:n[f])));b.setAttribute('aria-pressed',String(f===only));return b
  }));
  if(lack){const b=LT.button('','',()=>{TreePage.rest();void ease.feelAll(t)});b.type='button';b.className='feelMany';b.append(T('feelPick'),LT.el('small','',String(lack)));feelBar.append(b)}
 }
 function scale(){if(L.mobile||kind==='story')z=1;else if(fitted)z=Math.max(least(),whole());z=clamp(z,Math.max(.3,Math.min(least(),1)),2);zoomer.style.width=Math.max(L.W*z,0)+'px';zoomer.style.height=L.H*z+'px';canvas.style.cssText='width:'+L.W+'px;height:'+L.H+'px;scale:'+z;pct.textContent=Math.round(z*100)+'%'}
 function zoom(v){if(!L)return;const cx=(stage.scrollLeft+stage.clientWidth/2)/z,cy=(stage.scrollTop+stage.clientHeight/2)/z;fitted=false;z=v;scale();stage.scrollTo(cx*z-stage.clientWidth/2,cy*z-stage.clientHeight/2)}
 function fit(){fitted=true;if(L){scale();stage.scrollTo(0,0)}}
 function reveal(key,fast){const r=L.rects.get(key);if(r)stage.scrollTo({left:(r.x+r.w/2)*z-stage.clientWidth/2,top:r.h*z>stage.clientHeight?r.y*z-8:(r.y+r.h/2)*z-stage.clientHeight/2,behavior:fast||reduced()?'auto':'smooth'})}
 Reach.row(kinds);Reach.row(canvas,'.dc');
 new ResizeObserver(()=>{if(open)draw(true)}).observe(stage);
 // 빈 곳을 끌면 지도가 움직인다. 이어 보기에서는 앞뒤로 넘어간다.
 stage.addEventListener('pointerdown',e=>{
   if(e.button||e.target.closest('button,.dn'))return;const story=kind==='story';if(!story&&(e.pointerType==='touch'||e.target.closest('.dc')))return;
   const x=e.clientX,y=e.clientY,l=stage.scrollLeft,s=stage.scrollTop;stage.classList.add('drag');
   follow(e.pointerId,e=>{if(!story){stage.scrollLeft=l-e.clientX+x;stage.scrollTop=s-e.clientY+y}},e=>{stage.classList.remove('drag');const dx=e.clientX-x;if(story&&Math.abs(dx)>52&&e.type==='pointerup'){hush(stage);const i=now.at+(dx<0?1:-1);if(i>=0&&i<now.t.moments.length)now.api.pick(i)}})
 });
 swappable(canvas,{grip:'.dc .pic,.dc .wd',card:'.dc',skip:'button,.dn',can:()=>!!now?.api.order&&kind!=='story',done:(a,b)=>swap(now.api,a,b)});
 // 움직이기: 쉬는 카드의 그림이 그 영상의 장면으로 차례로 바뀐다(원본 2390 ~ 2458). 재생기는 하나뿐이다.
 let beat=0;
 setInterval(()=>{
   if(!open||!moves||document.hidden||reduced())return;beat++;let i=0;
   for(const c of cards.values()){if(i++%4!==beat%4||c.hidden||c.classList.contains('on'))continue;const fl=c.querySelectorAll('.fl'),m=now.t.moments[+c.dataset.pick],id=m&&(!m.kind||m.kind==='youtube')?m.id:'';c.step=((c.step||0)+1)%4;if(!c.step||!id){fl.forEach(f=>f.classList.remove('show'));continue}
     const next=fl[c.step%2],old=fl[(c.step+1)%2];next.onload=()=>{if(next.naturalWidth>120){next.classList.add('show');old.classList.remove('show')}};const url='https://i.ytimg.com/vi/'+id+'/hq'+c.step+'.jpg';if(next.src===url)next.onload();else next.src=url}
 },430);
 function show(v){
   if(v&&!wideMap()&&history.state?.big)v=false;      // 폭 761px 이상에서 [전체 보기]로 연 지도는 기록에 전체 보기(big)로도 남는다. 폭 760px 이하에서는 전처럼 모양의 전체 보기다
   // 지도를 닫아도 고른 느낌은 트리 화면의 느낌 줄과 한 값(TreeWide.only)이라 그대로 둔다(디자인 calm.js 의 FeelOnly.k).
   if(open===v)return;open=v;map.hidden=!v;shown=-1;if(!v){sig='';feelBar.hidden=true;}
   // 떼어 둔 쪽지 서랍은 지도 위에서도 쓴다.
   (v?foot:$('seeMore')).append($('memoTray'));
   // #3063 묶음 3: 열면 초점이 지도 안으로 들어가 안에서만 돌고, 닫으면 연 하트로(다시 그려졌으면 새 하트로) 돌아간다.
   if(v)Reach.cover(map,Reach.mark(()=>$('seeShape')),{inner:()=>[$('bigPop'),$('shapeMenu')].find(Reach.seen)});else Reach.uncover(map);
   if(v){z=1;fitted=true;kinds.classList.toggle('hint',readLocal('how.mapKinds')!=='1')}else cards.forEach((c,k)=>{c.remove();cards.delete(k)})
 }
 return {
   get open(){return open},get wide(){return wideMap()},show,
   // #3063 M4a-2: 재생기가 앉을 자리 — 둥글게 · 감정별은 지도 옆 작은 칸, 차례로는 가운데 큰 카드 안. 카드를 누르면 가운데 큰 창(소리 켬).
   slot(){if(!open||!now||wideMap())return null;if(kind==='story')return cards.get(now.t.moments[now.at]?.momentKey)?.querySelector('.seatIn')||null;return side.hidden?null:sideSlot},
     // 폭이 바뀌어 다시 그릴 때: [전체 보기]로 연 지도(기록에 big 과 map 이 함께 있다)는 좁아지면 거두고 다시 넓어지면 편다
     draw(t,at,api){now={t,at,api};{const whole=!!history.state?.big&&!!history.state.map;if(open&&whole&&!wideMap())show(false);else if(!open&&whole&&api.whole&&wideMap())show(true)}if(open)draw(!L||shown<0);else feelBar.hidden=true},
   drop(){show(false);now=null;L=null;sig='';feelBar.hidden=true}
 }
})();
