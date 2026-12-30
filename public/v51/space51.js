'use strict';
// 러브트리 5.1 나의 공간. 모양 · 자리 · 쓰는 법은 확정 디자인 v7.12 의 space.js · days.js · card.js(Loader) · library.js 그대로다(#3213 #3215).
//   머리 한 줄(얼굴 · 이름 · 팔로워 · 팔로우 · 트리 수 · 프로필 고치기) → 칸 셋(내 트리 · 담은 순간 · 최근 본) → 나무 · 서재 · 카드.
//   그 아래에 그날 다시 → 내가 빠진 사람 → 모으는 사람. 폴더는 이 기기에 회원마다 따로 두는 이름표이고 트리는 그대로다.
//   디자인에 없는 기능(한꺼번에 정리 · 내 재생목록 · 최근 삭제 · 보낸 이야기책 · 북마크 가져오기 · 러브트리 4.1)은 [⋯] 하나에 모아 둔다. 디자인을 받을 때까지의 임시 자리다.
//   메모 찾기는 이 화면 안에서만 한다. 메모는 어떤 요청에도 넣지 않는다.
const Space51=(()=>{
 // 디자인에 없어 화면에서 내린 단추의 스위치는 treewide.js 의 old 다(space51.css 의 [data-more])
 const ko=Lang.now==='ko',spare=()=>TreeWide.old;
 const {el,button}=LT,page=$('space'),plots=$('plots'),days=$('byDays'),bar=$('spaceBar'),mates=$('mates'),menu=$('spMenu'),more=$('spMore'),{mood,tints,feelName}=Feel51;
 const TONES=['#a84f5d','#4265a8','#906b5a','#6f8a76','#58728e','#8c6d83','#a06d59','#68748c'],BARE='#8fbf78';
 const pick=(k,list,d)=>list.includes(readLocal(k))?readLocal(k):d,own=()=>ServerApi.mode()==='server';
 let fold='',tab=pick('spaceTab',['recent','trees','moments',...(Lang.now==='ko'?['near']:[])],'trees'),msort=pick('spaceMoments',['day','recent','name'],'day'),rack=readLocal('plotSort')==='shelf',sort=pick('spaceSort',['recent','name','many'],'recent'),term='',notes=false,turn=0,heads=0,who='';
 const shown=t=>t.moments.filter(m=>!m.out&&!globalThis.Gone51?.has?.(m.id)),when=m=>m.at||m.put||0,latest=t=>Math.max(0,...t.moments.map(when)),go=(t,m)=>LT.go('/tree?t='+encodeURIComponent(t.key),m?{at:m.momentKey,play:true}:{play:true});
 const pic=m=>{const i=LT.pic(el('img'),{...m,thumb:true});i.alt='';i.loading='lazy';return i};
 // ---------- 머리 ----------
 const me=el('div'),face=button('spFace','',()=>LT.me()),photo=el('img'),words=el('div'),name=el('b','spName'),counts=el('p'),fans=button('spCount','',()=>folk('fans')),mine=button('spCount','',()=>folk('mine')),grown=el('span'),fix=button('line small spEdit','',()=>LT.me());
 me.id='spMe';photo.alt='';face.append(photo);counts.append(fans,mine,grown);words.append(name,counts);me.append(face,words,fix);page.querySelector('header').prepend(me);
 // 별명이 있어야 남이 팔로우할 수 있다. 별명이 없거나 서버가 수를 주지 않으면 팔로워 칸을 두지 않는다. 읽지 못한 수는 – 로 둔다.
 const named=()=>own()&&!!Store.nick&&Store.nick!==T('me');
 function head(){
   const mark=++heads,live=()=>mark===heads;
   photo.src=LT.lemon(Store.me?.characterId);face.ariaLabel=fix.textContent=T('sp_edit');name.textContent=Store.nick||'';grown.textContent=T('treesN',Store.trees.length);
   if(who!==Store.nick){who=Store.nick;fans.textContent=T('followersN','·');mine.textContent=T('sp_follow','·');term='';notes=false}
   fans.hidden=!named();
   account.follows().then(rows=>{if(live()){mine.textContent=T('sp_follow',rows.length);mates.hidden=true;mates.replaceChildren()}}).catch(()=>{if(live()){mine.textContent=T('sp_follow','–');lost()}});
   void collected(mark);
   if(named())Lovee.person(Store.nick).then(d=>{if(!live())return;const n=d?.person.followerCount;fans.hidden=!Number.isFinite(n);if(!fans.hidden)fans.textContent=T('followersN',n)}).catch(()=>{if(live())fans.textContent=T('followersN','–')})
 }
 // 실패했을 때의 줄은 지금 것을 그대로 둔다(08-4).
 function lost(){
   const fail=el('div','brNone lvTrouble matesFail');fail.style.cssText='flex-direction:row;flex-wrap:wrap;gap:10px;min-height:0;padding:8px 0';fail.setAttribute('role','status');
   fail.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>Space.draw()));mates.hidden=false;mates.replaceChildren(fail)
 }
 // ---------- 팔로워 · 팔로우 목록 창 ----------
 const d=el('dialog');d.id='spFolk';document.body.append(d);d.addEventListener('click',e=>{if(e.target===d)d.close()});
 function folk(kind){
   const title=el('strong','',T(kind==='fans'?'spFollowers':'spFollowing')),x=button('x','',()=>d.close(),T('close')),list=el('div','spList');x.innerHTML=icon('close');title.id='spFolkTitle';
   d.setAttribute('aria-labelledby','spFolkTitle');d.replaceChildren(x,title,list);
   const load=async()=>{
     list.replaceChildren(el('p','spSay',T('loadingDots')));
     try{
       let all,total;
       if(kind==='fans'){const p=(await Lovee.person(Store.nick))?.person;all=p?.followers||[];total=p?.followerCount??all.length}
       else{all=(await account.follows()).map(f=>f.who);total=all.length}
       const rows=all.filter(w=>!Safe.hidesWho(w));
       list.replaceChildren(...rows.length?rows.map(w=>{const b=button('spRow','',()=>{d.close();Lovee.go(w)});b.append(Lovee.avatar(w),el('span','',w));return b}):[el('p','spSay',T(kind==='fans'?'spNoFans':'spNoFollow'))]);
       if(total>all.length)list.append(el('p','spSay',T('spSome',all.length)))
     }catch{const f=el('div','spSay');f.setAttribute('role','status');f.append(el('p','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),load));list.replaceChildren(f)}
   };
   if(!d.open)d.showModal();void load()
 }
 // ---------- [⋯]: 자리마다의 [⋯] 메뉴 ----------
 const books=button('','',()=>Storybook.sent()),lists=button('','',()=>void Playlist.open());
 const forget=button('','',()=>void clearRecent()),folder=button('','',()=>newFolder());      // 디자인은 폴더를 만드는 창만 있고 여는 단추가 없다
 books.id='spStory';lists.id='spLists';forget.id='spForget';folder.id='spFolder';menu.prepend(Tidy.go,lists,books);
 const clearRecent=async()=>{const was=Recent.list();if(!was.length)return;if(!await LT.ask(T('sp_recentAsk'),{title:T('sp_recentCut'),okLabel:T('delete'),cancelLabel:T('cancel')}))return;Recent.keep([]);draw();LT.toast(T('sp_recentGone'),[T('undo'),()=>{Recent.keep(was);draw()}])};
 const popBtn=id=>{const b=button('round','⋯',()=>{});b.id=id;b.type='button';b.setAttribute('aria-haspopup','true');b.setAttribute('aria-expanded','false');b.ariaLabel=b.title=T('showMore');return b};
 const treeMore=popBtn('spTreeMore'),recentMore=popBtn('spRecentMore');
 const treeMenu=el('div','spPop'),recentMenu=el('div','spPop');treeMenu.id='spTreeMenu';recentMenu.id='spRecentMenu';
 treeMenu.setAttribute('role','group');treeMenu.ariaLabel=T('newFolder');recentMenu.setAttribute('role','group');recentMenu.ariaLabel=T('sp_recentCut');
 treeMenu.append(folder);recentMenu.append(forget);treeMenu.hidden=recentMenu.hidden=true;page.append(treeMenu,recentMenu);
 const shut=()=>{if(menu.hidden)return;menu.hidden=true;more.setAttribute('aria-expanded','false');Reach.gone(menu)};
 const pops=[];
 function morePop(btn,box){
   const closeOne=()=>{if(box.hidden)return;box.hidden=true;Reach.gone(box);btn.setAttribute('aria-expanded','false')};
   pops.push(closeOne);
   btn.onclick=e=>{
     e.stopPropagation();if(!box.hidden){closeOne();return}
     shut();for(const f of pops)if(f!==closeOne)f();
     for(const b of box.children){b.classList.remove('line','small');b.classList.add('menuItem')}
     box.hidden=false;btn.setAttribute('aria-expanded','true');
     const r=btn.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight;box.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';box.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+6))+'px';Reach.small(box,btn,closeOne)
   };
   box.addEventListener('click',e=>{if(e.target.closest('.menuItem')){closeOne();Reach.put(btn)}},true);
   box.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeOne();Reach.put(btn)}});
   document.addEventListener('pointerdown',e=>{if(!box.contains(e.target)&&!btn.contains(e.target))closeOne()});
   addEventListener('resize',closeOne);addEventListener('popstate',closeOne);
   return closeOne
 }
 const shutTree=morePop(treeMore,treeMenu),shutRecent=morePop(recentMore,recentMenu);
 let menuScroll=0;
 more.onclick=e=>{
   e.stopPropagation();if(!menu.hidden){shut();return}
   for(const f of pops)f();
   for(const b of menu.children){b.classList.remove('line','small');b.classList.add('menuItem')}
   menu.hidden=false;more.setAttribute('aria-expanded','true');
   menuScroll=page.scrollTop;
   const r=more.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;menu.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';menu.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+6))+'px';Reach.small(menu,more,shut)
 };
 // 고르면 먼저 닫고 초점을 [⋯]에 둔다: 열린 창을 닫으면 이 단추로 돌아온다.
 menu.addEventListener('click',e=>{if(e.target.closest('.menuItem')){shut();Reach.put(more)}},true);
 menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();shut();Reach.put(more)}});
 document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!more.contains(e.target))shut()});addEventListener('resize',shut);addEventListener('popstate',shut);
 // 공개 표시가 붙으면서 생긴 앞선 스크롤 알림이 메뉴를 연 뒤에 올 수 있다.
 page.addEventListener('scroll',()=>{
   if(!treeMenu.hidden)shutTree();if(!recentMenu.hidden)shutRecent();
   if(!menu.hidden&&Math.abs(page.scrollTop-menuScroll)>40)shut()      // 머리줄의 글이 늦게 와서 조금 밀린 것은 굴린 것이 아니다
 },{passive:true});
 $('spGather').onclick=()=>void Ask51.gather();$('mixGo').onclick=()=>ko&&!TreeWide.old?void import('/v51/playtrees11.js').then(async m=>{await m.ready;m.open()},()=>LT.toast(T('listLoadFailed'))):LT.go('/mix',{at:0,play:true});if(ko&&!TreeWide.old){$('mixGo').removeAttribute('data-t');$('mixGo').textContent='▶ 트리 골라서 재생'}
 // ---------- 빈 화면과 불러오는 동안(디자인 card.js 의 Loader) ----------
 const first=()=>{const box=el('div','ltEmpty'),im=el('img');im.src='/v5/lemon/wave.png';im.alt='';im.draggable=false;box.append(im,button('yes',T('save2'),()=>Composer.open({fresh:true})));return box};
 function loading(){
   const box=el('div','ltLoad'),host=el('span','llFace'),dots=el('span','llDots'),ids=['heart','sleep','laugh','glasses','rewind','phones','wave'];box.setAttribute('role','status');box.ariaLabel=T('loadingNow');
   const imgs=ids.map((n,i)=>{const im=el('img');im.src='/v5/lemon/'+n+'.png';im.alt='';im.draggable=false;im.hidden=i>0;return im}),ds=ids.map((_,i)=>el('i',i?'':'on'));host.append(...imgs);dots.append(...ds);box.append(host,dots);
   if(!reduced()){let k=0,live=false;const t=setInterval(()=>{if(box.isConnected)live=true;else if(live){clearInterval(t);return}imgs[k].hidden=true;ds[k].className='';k=(k+1)%7;imgs[k].hidden=false;ds[k].className='on'},1000)}
   return box
 }
 // ---------- 내 트리: 나무 ----------
 const LOCK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
 const lock=()=>{const i=el('i','lockMark');i.setAttribute('role','img');i.ariaLabel=i.title=T('onlyMe');i.innerHTML=LOCK;return i};
 // 나무 그림(/v5/plant.js)의 줄기와 테두리에 5.1 의 느낌 색을 입힌다. 둘이서 한 놀이의 두 줄기는 두 사람의 색이라 그대로 둔다.
 function art(t){
   const a=Planting.art(t,true);if(a.classList.contains('twin'))return a;const cards=a.querySelectorAll(':scope>i');
   a.arcs.forEach((x,i)=>{const k=mood(t.moments[i]),c=k<5?tints[k]:BARE;x.color=c;x.path.setAttribute('stroke',c);cards[i]?.style.setProperty('--c',c)});return a
 }
 const source=t=>Home.fromText(t);
 function garden(ts,land){
   const add=button('plot new','',()=>Composer.open({fresh:true})),box=el('span','bed');box.append(el('b','','+'));add.append(box,el('strong','',T('newTree')));
   plots.replaceChildren(...ts.map(t=>{
     const n=t.moments.length,b=button('plot','',()=>go(t)),slot=el('span','bed');if(t.key!==land)slot.append(art(t));b.dataset.key=t.key;
     b.append(slot,el('strong','',t.name),el('span','full',n<=30?n+' / 30':LT.count(n)+' · '+T('groveN',Math.ceil(n/30))));
     const said=LT.talks(Store.total(t)),from=source(t);if(said)b.append(el('small','',said));if(from)b.append(el('small','spFrom',from));return b
   }),add);
   fit();void locks()
 }
 const fit=()=>{const s=plots.querySelector('.bed');if(s?.clientWidth)plots.style.setProperty('--s',s.clientWidth/640)};
 // 주소를 만들었다고 목록에 실린 것은 아니다. 공개 여부는 일괄 응답, 소개는 내 공유 목록에서 읽는다.
 let asked=0;
 async function locks(){
   const job=++asked;
   const set=await account.treeVisibilityAll().catch(()=>null);
   if(job!==asked)return;
   const open=Array.isArray(set?.public)?new Set(set.public):null;
   const linked=Array.isArray(set?.linked)?new Set(set.linked):null;
   const rows=open?.size?await account.listMyShares().catch(()=>null):[];
   if(job!==asked)return;
   const listed=new Map();
   for(const r of rows||[])if(r.status==='active'&&typeof r.discover==='boolean')listed.set(r.treeId,r.discover);
   for(const p of plots.querySelectorAll('.plot[data-key]')){
     const key=p.dataset.key;
     let state='unknown';
     if(open&&linked&&!open.has(key))state=linked.has(key)?'link':'private';
     else if(open&&listed.has(key))state=listed.get(key)?'public':'link';
     else if(open&&rows)state=Share.rangeOf(await account.treeVisibility(key).catch(()=>null));
     if(job!==asked)return;
     p.querySelectorAll('.lockMark,.spVis').forEach(x=>x.remove());
     p.dataset.vis=state;
     if(state==='private')p.querySelector('strong').prepend(lock());
     const badge=el('small','spVis',Share.label(state));
     if(state==='link')badge.title=T('treeLinkHint');
     p.append(badge)
   }
 }
 // ---------- 내 트리: 서재 ----------
 const coverOf=t=>t.cover?.id&&t.moments.find(m=>m.momentKey===t.cover.id&&!m.out&&!globalThis.Gone51?.has?.(m.id))||shown(t)[0];
 const room=()=>{const wide=plots.clientWidth||innerWidth;return [wide<560?6:Math.max(4,Math.floor((wide-60)/150)),innerWidth>760].join()};
 let laid='',again=0;addEventListener('resize',()=>{clearTimeout(again);again=setTimeout(()=>{if(tab==='trees'&&rack&&!page.hidden&&plots.querySelector('.spShelf')&&room()!==laid)draw()},80)});      // 너비가 바뀌면 한 단에 꽂는 수를 다시 센다
 function shelf(ts){
   laid=room();const box=el('div','spShelf'),PER=+laid.split(',')[0];
   for(let i=0;i<ts.length;i+=PER){const row=el('div','spShelfRow');row.append(...ts.slice(i,i+PER).map((t,k)=>{
     const b=button('spBook','',()=>go(t),t.name),cover=el('span','spCover'),tone=TONES[(i+k)%TONES.length];b.dataset.key=t.key;b.style.setProperty('--cover',tone);b.style.setProperty('--tone',tone);
     if(own())b.setAttribute('aria-description',T('spMineSay'));
     cover.append(el('i','spGloss'),pic(coverOf(t)),el('b','',t.name),el('small','',String(shown(t).length)));if(t.cover?.design)cover.dataset.design=t.cover.design;      // #3115: 트리 고치기에서 고른 표지 무늬
     b.append(el('span','spSpine'),cover);return b
   }));box.append(row)}
   nook(box,ts,PER);
   if(own())sortable(box,{kids:'.spBook[data-key]',done:(a,b)=>void move(a,b,ts)});
   box.addEventListener('keydown',e=>{const all=[...box.querySelectorAll('.spBook[data-key]')],at=all.indexOf(e.target.closest('.spBook')),to=at+({ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key]||0);if(!own()||!e.altKey||at<0||to===at)return;e.preventDefault();if(to>=0&&to<all.length)void move(at,to,ts,true)});
   return box
 }
 // 빈 자리: 지어내지 않고 내가 담은 순간만 쓴다. 느낌이나 사람이 넷 넘게 모였는데 아직 그 책이 없으면 [엮어 볼까?]로 보여 주고, 누르면 그 트리가 생긴다.
 function nook(box,ts,per){
   const mineAll=ts.flatMap(t=>shown(t).map(m=>({m,t}))),names=ts.map(t=>t.name).join(' ');let row=box.lastElementChild;
   const add=button('spBook spNew','',()=>Composer.open({fresh:true}),T('newTree'));add.append(el('b','','+'),el('span','',T('newTree')));
   let used=row?row.children.length:per;if(used>=per){row=el('div','spShelfRow');box.append(row);used=0}
   row.append(add);let left=per-used-1;if(left<2||innerWidth<=760)return;
   const uniq=l=>{const s=new Set;return l.filter(x=>!s.has(x.m.id)&&s.add(x.m.id))},can=mineAll.filter(x=>!x.m.kind||x.m.kind==='youtube'),ideas=[];
   for(let k=0;k<5;k++){const l=uniq(can.filter(x=>mood(x.m)===k));if(l.length>=4&&l.length<can.length)ideas.push({name:T('sp_weaveX',feelName(k)),list:l})}
   const by=new Map();for(const x of can)for(const p of People.wide(x.m,x.t))by.set(p,[...(by.get(p)||[]),x]);
   for(const [p,l0] of by){const l=uniq(l0),n=People.name(p),last=n.split(' ').at(-1);if(l.length>=4&&!names.includes(last)&&!ts.some(t=>l0.length>=t.moments.length&&l0.every(x=>x.t===t)))ideas.push({name:T('sp_weaveX',n),list:l})}
   const some=ideas.filter(i=>!names.includes(i.name)).sort((a,b)=>b.list.length-a.list.length).slice(0,Math.min(3,left-1)),host=el('div','spNook');
   const fan=ms=>{const f=el('span','spFan');f.append(...ms.slice(0,3).map(pic));return f},ghost=(title,ms,n,act)=>{const b=button('spBook spGhost','',act,title+' · '+T('itemsN',n));b.append(fan(ms),el('b','',title),el('span','',T('itemsN',n)));return b};
   if(some.length){const g=el('div','spIdeas');g.append(el('small','',T('sp_weave')),...some.map(i=>{const b=ghost(i.name,i.list.map(x=>x.m),i.list.length,()=>void weave(b,i));return b}));host.append(g);left-=some.length}
   // 내 순간으로 엮을 책이 모자라면 내 취향에 맞는 추천 트리를 옆에 세워 둔다
   const spare=Math.min(3-some.length,left-2);
   if(spare>0){
     const keys=Taste.keys(),fits=t=>keys.filter(k=>t.moments.some(m=>Taste.fits(k,m,{...t,shelf:true}))).length,rec=SITE.trees.map((t,i)=>({t,i,n:fits(t)})).filter(x=>!names.includes(x.t.name)&&x.t.moments.length>2).sort((a,b)=>b.n-a.n||a.i-b.i).slice(0,spare);
     if(rec.length){const g=el('div','spIdeas');g.append(el('small','',T('sp_try')),...rec.map(({t,i})=>ghost(t.name,t.moments,t.n||t.moments.length,()=>LT.go('/tree?g=s'+i,{play:true}))));host.append(g);left-=rec.length}
   }
   if(left>=2&&mineAll.length){const n=new Date(),x=mineAll[(n.getFullYear()*372+n.getMonth()*31+n.getDate())%mineAll.length],f=button('spFrame','',()=>go(x.t,x.m),T('sp_today')),p=LT.pic(el('img'),x.m);p.alt='';f.append(p,el('span','',T('sp_today')));host.append(f)}
   if(host.children.length)row.append(host)
 }
 // 새 트리는 사본이다. 내 메모는 옮기지 않는다(메모를 새 요청에 싣지 않기로 한 것).
 async function weave(b,i){
   if(b.disabled)return;b.disabled=true;
   try{
     const {key}=await account.save({name:i.name,kind:'basic',skin:'mind',moments:i.list.slice(0,30).map(({m})=>({id:m.id,start:m.start||0,hit:m.hit??m.start??0,end:m.end||0,whole:!!m.whole,out:false,note:m.note||'',memo:'',shape:m.shape||'',...(Feel51.word(m)?{feel:Feel51.word(m)}:{}),vertical:!!m.vertical,videoTitle:m.videoTitle||'',momentKey:newKey()}))});
     await Store.load();LT.go('/tree?t='+encodeURIComponent(key))
   }catch{b.disabled=false;LT.toast(T('pleaseTryAgain'))}
 }
 // #3183: [내 차례]는 4.1 책장과 같은 트리 차례(account.shelfOrder)다. 책을 옮기면 그때 보이던 차례가 내 차례가 된다. 저장하지 못하면 앞의 차례로 돌아간다.
 const pickSort=k=>{const was=sort;sort=k;if(k!=='mine')storeLocal('spaceSort',k);if(own()&&(k==='mine')!==(was==='mine'))Taste.put(v=>({...v,shelf:k==='mine'?'mine':''}),{silent:true}).catch(()=>{})};
 async function move(a,b,ts,focus=false){
   if(a===b)return;
   const ids=ts.map(t=>t.key),[k]=ids.splice(a,1);ids.splice(b,0,k);
   // 폴더 안에서 옮기면 폴더의 책끼리만 자리를 바꾸고 다른 책의 자리는 그대로다
   let i=0;const next=fold?order(Store.trees.slice()).map(t=>ids.includes(t.key)?ids[i++]:t.key):[...ids,...Store.trees.map(t=>t.key).filter(x=>!ids.includes(x))];
   try{await account.saveShelfOrder(next);if(sort!=='mine')pickSort('mine')}catch{LT.toast(T('pleaseTryAgain'))}
   if(tab!=='trees'||!rack||page.hidden)return;draw();if(focus)[...plots.querySelectorAll('.spBook[data-key]')].find(x=>x.dataset.key===k)?.focus()
 }
 let read=false;Store.ready().then(()=>{if(!read&&own()&&Taste.mine?.shelf==='mine'){read=true;sort='mine';if(!page.hidden)draw()}});
 function order(ts){
   if(sort==='mine'){const at=new Map(account.shelfOrder().map((id,i)=>[id,i]));return ts.sort((a,b)=>(at.get(a.key)??1e9)-(at.get(b.key)??1e9))}
   return sort==='name'?ts.sort((a,b)=>a.name.localeCompare(b.name,Lang.now)):sort==='many'?ts.sort((a,b)=>shown(b).length-shown(a).length):ts.sort((a,b)=>latest(b)-latest(a))
 }
 // ---------- 폴더 ----------
 const nest=()=>'folders.'+(ServerApi.subject()||Store.nick),folders=()=>{const v=readJson(nest(),[]);return Array.isArray(v)?v.filter(f=>f&&f.id&&typeof f.name==='string'&&Array.isArray(f.keys)):[]},keepFolders=v=>storeLocal(nest(),v.length?JSON.stringify(v):null);
 // 폴더를 만들고 채우는 창은 누를 때 받는다(spfolder.js)
 const folderAct=k=>void import('/v51/spfolder.js').then(m=>m[k]({folders,keepFolders,shown,pic,more,fold,open(id){tab='trees';fold=id;draw()},again(){if(!page.hidden)draw()}}),()=>LT.toast(T('listLoadFailed'))),newFolder=()=>folderAct('make'),fillFolder=()=>folderAct('fill');
 // ---------- 1년 전 오늘(디자인 11판 tidy.js 의 YearAgo): 다른 해의 오늘과 같은 날짜가 있는 날에만. 셋까지, 없으면 줄도 없다 ----------
 // 자리는 디자인의 차례다: 머리 · 메뉴 · 1년 전 오늘 · 내가 빠진 사람 · 칸 줄 · 나무 · 날짜별 · 알림 · 모으는 사람
 const againRow=el('section','lane'),againBody=el('div'),fellHead=el('h2','jnHead'),fellGo=button('line small jnAll','',()=>record()),fellRow=el('div'),pals=el('div'),DAY=864e5,againTitle=el('h2');
 againRow.id='againRow';againBody.id='againBody';fellRow.id='jnRow';pals.id='pals';{const h=el('header');h.append(againTitle);againRow.append(h,againBody)}page.querySelector(':scope>header').after(againRow,fellHead,fellRow);days.after(mates,pals);againRow.hidden=fellHead.hidden=fellRow.hidden=pals.hidden=true;
 const say=m=>String(m.memo||'').split('\n')[0].trim()||m.note||'';
 let dayJob=null;      // 그리는 일은 그날이 있을 때만 받는 yearago11.js 에 있다
 function sameDay(ts){
   const now=new Date(),y=now.getFullYear(),rows=[];
   for(const t of ts)for(const m of shown(t)){if(!m.at)continue;const d=new Date(m.at);if(d.getFullYear()>=y||d.getMonth()!==now.getMonth()||d.getDate()!==now.getDate())continue;rows.push({t,m,year:d.getFullYear()})}
   againRow.hidden=true;dayJob=rows.length?import('/v51/yearago11.js').then(async m=>{await m.ready;if(ts===Store.trees&&!page.hidden)m.draw({rows,y,say,go,tongue,ko,againRow,againTitle,againBody})},()=>{}):null
 }
 // ---------- 내가 빠진 사람: 내가 담은 순간에서 센다. 누르면 그 사람의 기록 창(journey.js)이 열린다. AI 창의 통계도 사람은 여기서 센 것을 쓴다 ----------
 // 성적표 창(report11.js). 글이 한국어뿐이라 다른 말의 화면은 전의 기록 창을 그대로 쓴다
 const record=(id='',tab='report')=>void (Lang.now==='ko'?import('/v51/report11.js'):import('/v51/journey.js')).then(async j=>{await j.ready;j.open(id,tab)},()=>LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>record(id,tab)]));
 const atOf=m=>when(m)||Date.now(),day0=t=>new Date(t).setHours(0,0,0,0);
 function kept(ts=Store.trees){const seen=new Set();return ts.flatMap(t=>t.moments.filter(m=>(!m.out&&!globalThis.Gone51?.has?.(m.id))||m.memo).map(m=>({m,t,at:atOf(m),mine:true}))).filter(x=>{const k=x.m.id+' '+x.m.start;return !seen.has(k)&&seen.add(k)}).sort((a,b)=>a.at-b.at)}
 const span=l=>l.length?Math.round((day0(l.at(-1).at)-day0(l[0].at))/DAY)+1:0;
 const crowd=()=>{const by=new Map();for(const x of kept())for(const p of People.wide(x.m,x.t))by.set(p,(by.get(p)||0)+1);return [...by].sort((a,b)=>b[1]-a[1])};      // [[사람, 순간 수]] 많은 차례
 function fell(id){
   const list=kept().filter(x=>Folks.hit(id,People.wide(x.m,x.t))),feels=Feel51.zero(),by=new Map();
   for(const x of list){const k=mood(x.m),d=day0(x.at);if(k<5)feels[k]++;by.set(d,[...(by.get(d)||[]),x])}
   return {id,list,days:span(list),feels,by,peak:[...by].sort((a,b)=>b[1].length-a[1].length)[0],memos:list.filter(x=>x.m.memo).length}
 }
 // 얼굴(디자인 11판 faceOf): 그 사람만 나온 순간 → 제목에 이름이 있는 순간 → 아직 안 쓴 순간
 function faceOf(list,p,used){
   const l=list.slice().reverse(),n=People.name(p).split(' ').at(-1),x=l.find(x=>People.wide(x.m,x.t).length===1&&!used.has(x.m.id))||l.find(x=>(x.m.videoTitle||'').includes(n)&&!used.has(x.m.id))||l.find(x=>!used.has(x.m.id))||l[0];used.add(x.m.id);return x.m
 }
 let folk11='내가 빠진 사람';      // 담은 것이 사람이 아닌 쪽으로 많으면 이름이 다르다(report-core.js 의 words). 메뉴가 뜰 때 알려 준다
 const called=w=>{folk11=w;if(ko&&fellHead.firstChild)fellHead.firstChild.data=w};
 function people(){
   const top=crowd().slice(0,12);fellHead.replaceChildren(ko?folk11:T('sp_fell'),ko?el('small','','누르면 성적표가 나와요'):fellGo);fellGo.textContent=T('hb_look');fellHead.hidden=fellRow.hidden=!top.length;const used=new Set;
   fellRow.replaceChildren(...top.map(([p])=>{const {list}=fell(p),b=button('jnFace','',()=>record(p)),m=faceOf(list,p,used),i=pic(m);if(m.vertical&&(!m.kind||m.kind==='youtube'))i.classList.add('tallFace');b.append(i,el('b','',ko?People.name(p).split(' ').at(-1):People.call(p)),el('small','',ko?'순간 '+list.length:T('momentsN',list.length)));return b}))
 }
 // ---------- 모으는 사람: 누르면 그 사람 화면. 못 읽으면 줄을 두지 않는다 ----------
 async function collected(mark){
   if(!own()||!Store.nick){pals.hidden=true;return}
   let ids=[];try{ids=(await account.collects()).filter(id=>People.has(id))}catch{return}
   if(mark!==heads)return;const all=[...SITE.trees.map(t=>({...t,shelf:true})),...Store.trees].flatMap(t=>shown(t).map(m=>({m,t})));pals.hidden=!ids.length;
   pals.replaceChildren(el('b','',T('peopleICollect')),...ids.map(id=>{const b=button('pal','',()=>LT.go('/p/'+id)),x=all.find(x=>People.wide(x.m,x.t).includes(id));if(x)b.append(pic(x.m));b.append(People.name(id));return b}))
 }
 // ---------- 담은 순간: 날짜별(디자인 days.js) · 최근 · 이름 ----------
 const tongue={ko:'ko-KR',en:'en-US',es:'es-ES',pt:'pt-BR',ja:'ja-JP',th:'th-TH'}[Lang.now]||Lang.now;
 const dayName=ms=>new Date(ms).toLocaleDateString(tongue,{...(new Date(ms).getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{}),month:'long',day:'numeric',weekday:'short'}),clock=ms=>new Date(ms).toLocaleTimeString(tongue,{hour:'numeric',minute:'2-digit'});
 function shot({t,m,i}){
   const b=button('dayShot','',()=>go(t,m),LT.line(m)||T('momentNo',i+1));let hold=0;b.append(pic(m),el('small','',clock(when(m))));
   // 담은 시각은 올리거나 길게 누르면 보인다.
   b.addEventListener('contextmenu',e=>e.preventDefault());b.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')hold=setTimeout(()=>{b.classList.add('timed');hush(b);setTimeout(()=>b.classList.remove('timed'),2200)},450)});for(const n of ['pointerup','pointercancel','pointermove'])b.addEventListener(n,()=>clearTimeout(hold));
   return b
 }
 function byDay(ts){
   const by=new Map();for(const x of ts.flatMap(t=>t.moments.map((m,i)=>({t,m,i}))).filter(x=>when(x.m)).sort((a,b)=>when(b.m)-when(a.m))){const k=new Date(when(x.m)).toDateString();by.set(k,[...(by.get(k)||[]),x])}
   days.replaceChildren(...[...by.values()].map(rows=>{const s=el('section','daySet'),h=el('h4','',dayName(when(rows[0].m))),r=el('div','dayRow');h.append(el('small','',String(rows.length)));r.append(...rows.map(shot));s.append(h,r);return s}))
 }
 const put=(nodes,none=first)=>{const l=nodes.length?nodes:[none()];plots.classList.toggle('bare',!nodes.length&&none===first);plots.classList.toggle('cards',!!nodes.length||none!==first);plots.replaceChildren(...l)};
 const unseen=()=>{if(!ko)return first();void import('/v51/nearlog.js');const e=el('div','my11None');e.append(el('b','','아직 본 것이 없어요'),el('p','','순간이나 트리를 보면 여기에 차례대로 남아요'),button('yes','순간 보러 가기',()=>LT.go('/moments')));return e};
 function moments(ts){
   const on=!!term.trim()||notes,has=Topic.query(term);plots.hidden=!on&&msort==='day';days.hidden=!plots.hidden;
   if(plots.hidden){byDay(ts);return}
   const word=x=>x.m.note||x.m.videoTitle||'',ms=ts.flatMap(t=>shown(t).filter(m=>(!notes||m.memo?.trim())&&(!term.trim()||has(t.name,m.note,m.memo,m.videoTitle))).map(m=>({t,m})));
   if(msort==='name')ms.sort((a,b)=>word(a).localeCompare(word(b),Lang.now));else ms.sort((a,b)=>when(b.m)-when(a.m));
   put(ms.length?ms.slice(0,300).map(x=>Card.moment(x.m,x.t,()=>go(x.t,x.m),{line:word(x)})):[el('p','spNone',T('nothingFound'))])
 }
 // ---------- 최근 본: 이 기기의 기록. 남의 트리는 지금도 공개된 것만 서버에 물어 보여 준다 ----------
 async function recent(){
   const mark=turn,rows=Recent.list(),far=rows.filter(r=>r.k.startsWith('t=')&&!Store.trees.some(t=>'t='+t.key===r.k)),got=new Map();
   plots.classList.remove('bare');plots.classList.add('cards');if(far.length){plots.replaceChildren(loading());let bad=0;await Pool.each(far,async r=>{try{const t=await Pool.whole(r.k.slice(2));if(t)got.set(r.k,t)}catch{bad++}});if(mark!==turn)return;
     if(bad===rows.length){const f=el('div','brNone lvTrouble');f.style.cssText='grid-column:1/-1;flex-direction:column;gap:10px';f.setAttribute('role','status');f.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>draw()));plots.replaceChildren(f);return}}
   if(rows.some(r=>/^g=s\d{4,}$/.test(r.k)))try{const m=await import('/v51/crew51.js');await m.load();if(mark!==turn)return;for(const r of rows)if(/^g=s\d{4,}$/.test(r.k))got.set(r.k,m.one(r.k.slice(2)))}catch{}      // 러브트리 친구가 심은 트리
   const find=k=>got.has(k)?got.get(k):k.startsWith('t=')?Store.trees.find(t=>'t='+t.key===k)||got.get(k):Store.given(k.slice(2));
   put(rows.map(r=>{const t=find(r.k),ms=t?shown(t):[];if(!ms.length)return null;const m=ms.find(m=>m.momentKey===r.at)||ms[0];return Home.signed(Card.tree(t,{m,act:()=>LT.go('/tree?'+r.k[0]+'='+encodeURIComponent(r.k.slice(2)),{at:m.momentKey,play:true})}),t)}).filter(Boolean),unseen)
 }
 // ---------- 칸 셋과 그 줄 ----------
 const swap=(list,now,set,label)=>{const s=el('span','swap');s.setAttribute('role','group');s.ariaLabel=label;s.append(...list.map(([k,t])=>{const b=button('',t,()=>set(k));b.setAttribute('aria-pressed',String(k===now));return b}));return s};
 function bars(){
   // 셋이 헷갈리지 않게, 고른 것이 무엇인지 한 줄로(디자인 11판)
   const what=ko?[el('p','spWhat',{trees:'순간을 엮어 만든 것',moments:'내 트리에 든 순간을 모두 펼친 것. 누르면 그 트리에서 나와요',recent:'담지 않아도 내가 본 것. 이 기기에만 남아요',near:'티켓, 배운 춤, 내 캐릭터가 모이는 곳'}[tab])]:[];
   const row=el('div','spRow'),rows=[row,...what],set=(k,f)=>v=>{f(v);if(k)storeLocal(k,v);draw()};
   row.append(swap([['trees',T('myTree')],['moments',T('savedMoments')],['recent',T('recentlyViewed')],...(Lang.now==='ko'?[['near','체험']]:[])],tab,set('spaceTab',v=>{tab=v}),T('spView')));
   if(tab==='recent'&&Recent.list().length){recentMore.hidden=false;row.append(recentMore)}else recentMore.hidden=true;
   if(tab==='trees'){
     const side=el('span','spSide');side.append(swap([['recent',T('sortRecent')],['name',T('name')],['many',T('sortMany')],...(own()&&rack&&spare()||sort==='mine'?[['mine',T('spMine')]]:[])],sort,k=>{pickSort(k);draw()},T('order')),swap([['tree',T('trees')],['shelf',T('studyRoom')]],rack?'shelf':'tree',set('plotSort',k=>{rack=k==='shelf'}),T('spView')));
     if(Store.trees.length){treeMore.hidden=false;side.append(treeMore)}else treeMore.hidden=true;row.append(side)
   }
   if(tab==='moments')row.append(swap([['day',T('byDay')],['recent',T('sortRecent')],['name',T('name')]],msort,set('spaceMoments',k=>{msort=k}),T('order')));
   if(tab==='moments'&&Store.trees.length){
     const f=el('label','reviewSearch spFind'),i=el('input'),only=button('line small',ko?'속마음 있는 것만':T('note'),()=>{notes=!notes;only.setAttribute('aria-pressed',String(notes));moments(Store.trees)}),line=el('div','spFindRow');
     i.type='search';i.autocomplete='off';i.value=term;i.maxLength=100;Topic.field(f,i);i.placeholder=i.ariaLabel=ko?'순간, 트리, 속마음 찾기':T('sp_find');f.append(i);only.setAttribute('aria-pressed',String(notes));i.oninput=()=>{term=i.value;moments(Store.trees)};line.append(f,only);rows.push(line)
   }
   const fs=folders();if(tab==='trees'&&fs.length){
     const nav=el('nav','spFolders'),chip=(id,n)=>{const b=button('',n,()=>{fold=id;draw()});b.setAttribute('aria-pressed',String(fold===id));return b};nav.ariaLabel=T('sp_folders');nav.append(chip('',T('all')),...fs.map(f=>chip(f.id,f.name)));rows.push(nav);
     if(fold){const acts=el('div','spActs');acts.append(button('line',T('putTrees'),fillFolder),button('line',T('sp_folderCut'),()=>{keepFolders(folders().filter(f=>f.id!==fold));fold='';draw()}));rows.push(acts)}
   }
   return rows
 }
 // 아직 안 심은 놀이: 심지 않은 결과를 다시 찾는 유일한 길이라 [내 트리]의 맨 아래에 둔다. 없으면 자리도 없다(디자인에 없는 줄)
 const wait=el('section','lane'),waitRail=el('div','rail');let playsAt=0;
 {const h=el('header');h.append(el('h2','',T('laneUnplanted')));wait.id='spWait';wait.hidden=true;wait.append(h,el('p','laneWhy',T('whyUnplantedPlays')),waitRail);days.after(wait)}
 function waiting(){
   const list=tab==='trees'||!Store.trees.length?Home.waiting():[];wait.hidden=!list.length;waitRail.replaceChildren(...list);
   // 다른 기기에서 끝낸 판도 보이게 1분이 지난 뒤 다시 오면 다시 묻는다
   if(Store.nick&&Date.now()-playsAt>60000){playsAt=Date.now();const was=Store.nick;Store.refreshPlays().then(()=>{if(!page.hidden&&Store.nick===was)waiting()},()=>{})}
 }
 function draw(land=''){
   paint(land);waiting()
 }
 function paint(land){
   ++turn;const ts=Store.trees;$('mixGo').hidden=$('spGather').hidden=!ts.length;Tidy.go.textContent=T('td_title');Tidy.go.hidden=!Tidy.on()||!ts.length;books.textContent=T('sb_sentGo');lists.textContent=T('pl_title');forget.textContent=T('sp_recentCut');forget.hidden=!Recent.list().length;folder.textContent=T('newFolder');folder.hidden=!ts.length;treeMore.hidden=!ts.length;recentMore.hidden=!Recent.list().length;sameDay(ts);people();
   const f=folders().find(f=>f.id===fold);if(!f||land)fold='';
   if(land){tab='trees';rack=false}
   plots.hidden=false;days.hidden=true;days.replaceChildren();
   if(!ts.length&&!Recent.list().length&&tab!=='near'){bar.hidden=true;plots.classList.remove('cards');plots.classList.add('bare');plots.replaceChildren(first());return}
   if(!ts.length&&tab!=='near')tab='recent';
   bar.hidden=false;Reach.hold(bar,()=>bar.replaceChildren(...bars()));
   if(tab==='near'){const mark=turn,box=el('div','my11Box');plots.classList.remove('bare','cards');plots.replaceChildren(loading());void import('/v51/nearlog.js').then(async m=>{await m.draw(box);if(mark===turn&&tab==='near')plots.replaceChildren(box)},()=>{if(mark===turn)plots.replaceChildren(el('p','spNone',T('listLoadFailed')))});return}
   if(tab==='recent')return void recent();if(tab==='moments')return moments(ts);
   plots.classList.remove('bare','cards');const rows=order(ts.filter(t=>!fold||f.keys.includes(t.key)));if(!rows.length){put([]);return}
   if(rack)plots.replaceChildren(shelf(rows.filter(t=>shown(t).length)));else garden(rows,land)
 }
 // 한 줄 알림(nudge11.js): 담은 것이 있을 때만 받아서, 할 말이 있으면 머리 아래에 한 줄
 const tell=()=>{if(Lang.now==='ko'&&Store.trees.length)return import('/v51/nudge11.js').then(async m=>{await m.ready;if(!page.hidden&&Store.nick)m.space()},()=>{});else page.querySelector('.nudge9')?.remove()};
 // 맨 위 메뉴(spmenu11.js): 담은 것이 있을 때만 받는다. 글이 한국어뿐이라 다른 말의 화면에는 없다
 const fun=()=>{if(Lang.now==='ko'&&Store.trees.length)return import('/v51/spmenu11.js').then(async m=>{await m.ready;if(!page.hidden&&Store.nick)m.draw(page)},()=>{});else $('spFun11')?.remove()};
 // 메뉴와 한 줄 알림이 늦게 끼어들어 아래가 약 350px 밀리지 않게, 둘이 정해질 때까지(길어도 2초) 자리만 잡아 둔다
 let settling=0;
 function settle(jobs){
   if($('spFun11')||!jobs.some(Boolean))return;const mark=++settling,done=()=>{if(mark===settling)page.classList.remove('settling')};
   page.classList.add('settling');const late=setTimeout(done,2000);void Promise.allSettled(jobs).then(()=>{clearTimeout(late);done()})
 }
 Space.draw=land=>{shut();head();draw(land);settle([fun(),tell(),dayJob])};
 // 공유로 공개 상태가 바뀌면 나의 공간이 떠 있을 때 표시를 다시 읽는다.
 const seen=()=>{if(!page.hidden&&tab==='trees'&&!rack)void locks()};
 // 내 메뉴의 [내 체험]: 나의 공간의 [체험] 칸으로 간다
 const near=()=>{tab='near';storeLocal('spaceTab','near');if(LT.here()==='/space')draw();else LT.go('/space')};
 return {draw:Space.draw,called,seen,fell,crowd,record,near}
})();
