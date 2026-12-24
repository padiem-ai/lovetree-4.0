'use strict';
// #3063 5.1 나의 공간(디자인 v7.3 space.js): 머리(이름 · 팔로워 · 팔로우) · 내 트리와 책장 · 첫 담기.
// 나무 칸과 팔로우한 러비 줄은 5 와 함께 쓰는 /v5/space.js 가 그대로 그리고, 여기서는 그 위와 옆만 더한다.
const Space51=(()=>{
 const base=Space.draw,{el,button}=LT,page=$('space'),plots=$('plots'),mates=$('mates');
 const TONES=['#a84f5d','#4265a8','#906b5a','#6f8a76','#58728e','#8c6d83','#a06d59','#68748c'];
 let view=readLocal('spaceView')==='books'?'books':'trees',sort='recent',turn=0,visJob=0;
 const me=el('section'),bar=el('div'),shelf=el('div'),start=el('section');
 me.id='spMe';bar.id='spBar';shelf.id='spShelf';start.id='spStart';
 mates.before(me);mates.after(start,bar);plots.after(shelf);
 // ---------- 머리 ----------
 const face=button('spFace','',()=>LT.me(),T('loMe')),name=el('b','spName'),fans=button('spCount','',()=>folk('fans')),mine=button('spCount','',()=>folk('mine'));
 const pic=el('img');pic.alt='';face.append(pic);const words=el('div','spWords'),counts=el('div','spCounts');counts.append(fans,mine);words.append(name,counts);
 // 보낸 이야기책 목록(storybook.js). 트리를 모두 삭제해도 보낸 책은 남으므로 늘 보이는 머리에 둔다.
 const books=button('line small','',()=>Storybook.sent());books.id='spStory';
 // #3105 내 재생목록(playlist.js)
 const lists=button('line small','',()=>void Playlist.open());lists.id='spLists';const pickUp=button('line small','',()=>void Ask51.gather());pickUp.id='spGather';me.append(face,words,pickUp,Tidy.go,lists,books);      // 골라서 모으기: #3184(maker.js) ·      // Tidy.go: #3115 한꺼번에 정리(tidy.js)
 const count=(b,key,n)=>{b.replaceChildren(el('span','',T(key)),el('strong','',n===null?'–':String(n)));b.ariaLabel=T(key)+(n===null?'':' '+n)};
 // 별명이 있어야 남이 팔로우할 수 있다. 별명이 없거나 서버가 수를 주지 않으면 팔로워 칸을 두지 않는다.
 const named=()=>ServerApi.mode()==='server'&&!!Store.nick&&Store.nick!==T('me');
 function head(){
   const mark=++turn;pic.src=LT.lemon(Store.me?.characterId);name.textContent=Store.nick||'';books.textContent=T('sb_sentGo');lists.textContent=T('pl_title');pickUp.textContent=T('gt_title');pickUp.hidden=!Store.trees.length;Tidy.go.textContent=T('td_title');Tidy.go.hidden=!Tidy.on()||!Store.trees.length;
   if(!mine.firstChild)count(mine,'spFollowing',null);if(!fans.firstChild)count(fans,'spFollowers',null);
   fans.hidden=!named();
   account.follows().then(rows=>{if(mark===turn)count(mine,'spFollowing',rows.length)}).catch(()=>{if(mark===turn)count(mine,'spFollowing',null)});
   if(named())Lovee.person(Store.nick).then(d=>{if(mark!==turn)return;const n=d?.person.followerCount;fans.hidden=!Number.isFinite(n);if(!fans.hidden)count(fans,'spFollowers',n)}).catch(()=>{if(mark===turn)count(fans,'spFollowers',null)})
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
 // ---------- 내 트리 | 책장 ----------
 // #3183: '내 차례'는 4.1 책장과 같은 트리 차례(account.shelfOrder)를 쓴다. 그것을 쓰기로 한 것만 취향 칸에 남는다.
 const own=()=>ServerApi.mode()==='server',pickSort=k=>{const was=sort;sort=k;if(own()&&(k==='mine')!==(was==='mine'))Taste.put(v=>({...v,shelf:k==='mine'?'mine':''}),{silent:true}).catch(()=>{})};
 const order=()=>{const rows=Store.trees.slice();if(sort==='mine'){const at=new Map(account.shelfOrder().map((id,i)=>[id,i]));return rows.sort((a,b)=>(at.get(a.key)??1e9)-(at.get(b.key)??1e9))}return sort==='name'?rows.sort((a,b)=>a.name.localeCompare(b.name,Lang.now)):sort==='many'?rows.sort((a,b)=>b.moments.length-a.moments.length):rows};
 const group=(label,rows,now,set)=>{const s=el('span','swap');s.setAttribute('role','group');s.ariaLabel=label;s.append(...rows.map(([k,key])=>{const b=button('',T(key),()=>set(k));b.setAttribute('aria-pressed',String(k===now));return b}));return s};
 function paintBar(){
   const see=group(T('spView'),[['trees','spTrees'],['books','bookshelf']],view,k=>{view=k;storeLocal('spaceView',k);Reach.hold(bar,body)}),by=group(T('order'),[['recent','spRecent'],['name','spByName'],['many','spMany'],...(own()&&view==='books'||sort==='mine'?[['mine','spMine']]:[])],sort,k=>{pickSort(k);Reach.hold(bar,body)});
   by.classList.add('spSort');bar.replaceChildren(see,...Store.trees.length>1?[by]:[],...own()&&view==='books'&&Store.trees.length>1?[el('p','spHint',T('spMineSay'))]:[])
 }
 // 책을 옮기면 그때 보이던 차례가 내 차례가 된다. 저장하지 못하면 앞의 차례로 돌아간다.
 async function move(a,b,focus=false){
   if(a===b||!own())return;
   const ids=order().map(t=>t.key),[k]=ids.splice(a,1);ids.splice(b,0,k);
   try{await account.saveShelfOrder(ids);if(sort!=='mine')pickSort('mine')}catch{LT.toast(T('pleaseTryAgain'))}
   if(view!=='books'||page.hidden)return;body();if(focus)[...shelf.children].find(x=>x.dataset.key===k)?.focus()
 }
 sortable(shelf,{kids:'.spBook',done:(a,b)=>void move(a,b)});
 shelf.addEventListener('keydown',e=>{
   const at=[...shelf.children].indexOf(e.target.closest('.spBook')),to=at+({ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key]||0);
   if(!e.altKey||at<0||to===at)return;e.preventDefault();if(to>=0&&to<shelf.children.length)void move(at,to,true)
 });
 let read=false;Store.ready().then(()=>{if(!read&&own()&&Taste.mine?.shelf==='mine'){read=true;sort='mine';if(!page.hidden)body()}});
 // #3115: 담아 온 트리에는 이미 남겨 둔 출처를 작게 보여 준다.
 const sourceOf=t=>typeof Home==='object'&&Home&&typeof Home.fromText==='function'?Home.fromText(t):'';
 function paintSource(){
   const by=new Map(Store.trees.map(t=>[t.key,t]));
   for(const p of plots.querySelectorAll('.plot[data-key]')){
     const s=sourceOf(by.get(p.dataset.key));
     if(s&&!p.querySelector('.spFrom'))p.append(el('small','spFrom',s));
   }
 }
 function book(t,i){
   const b=button('spBook','',()=>LT.go('/tree?t='+t.key,{at:0,play:true})),cover=el('span','spCover'),m=t.cover?.id&&t.moments.find(m=>m.momentKey===t.cover.id)||t.moments.find(m=>!m.out)||t.moments[0];
   b.dataset.key=t.key;b.style.setProperty('--tone',TONES[[...t.key].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0)%TONES.length]);
   if(t.cover?.design)cover.dataset.design=t.cover.design;else{const img=LT.pic(el('img'),m);img.alt='';cover.append(img)}      // #3115: 트리 고치기(4.1 도 같은 칸)에서 고른 표지
   b.append(cover,el('strong','',t.name),el('small','',T('momentsN',t.moments.length)));
   const from=sourceOf(t);if(from)b.append(el('small','spFrom',from));
   return b
 }
 // #3135: 내 트리마다 공개인지 나만 보기인지 바로 보인다. 읽지 못했으면 '모른다'고 하고, 공개 상태는 읽기만 한다.
 async function paintVisibility(){
   const job=++visJob;
   const targets=()=>[...plots.querySelectorAll('.plot[data-key]'),...shelf.querySelectorAll('.spBook[data-key]')];
   for(const node of targets())node.querySelector('.spVis')?.remove();
   let open=null;
   try{
     const got=typeof account.treeVisibilityAll==='function'?await account.treeVisibilityAll():null;
     if(job!==visJob)return;
     if(got&&Array.isArray(got.public))open=new Set(got.public.filter(id=>typeof id==='string'));
   }catch{if(job!==visJob)return;open=null}
   if(job!==visJob)return;
   for(const node of targets()){
     const key=node.dataset.key;
     const state=open===null?'unknown':open.has(key)?'public':'private';
     const badge=el('small','spVis',T(state==='public'?'public':state==='private'?'onlyMe':'visUnknown'));
     badge.dataset.vis=state;
     node.append(badge);
   }
 }
 function body(){
   const any=!!Store.trees.length,books=any&&view==='books';
   start.hidden=any;bar.hidden=!any;plots.hidden=!any||books;shelf.hidden=!books;
   if(!any){shelf.replaceChildren();return first()}
   paintBar();const rows=order();
   if(books){shelf.replaceChildren(...rows.map(book));void paintVisibility()}
   else{
     shelf.replaceChildren();const by=new Map([...plots.children].filter(p=>p.dataset.key).map(p=>[p.dataset.key,p])),more=plots.querySelector('.plot.new');
     for(const t of rows){const p=by.get(t.key);if(!p)continue;p.querySelector('.spToday')?.remove();const n=Newly.of(t).length;if(n)p.append(el('small','spToday',T('todayN',n)));plots.insertBefore(p,more)}
     const bed=plots.querySelector('.bed');if(bed?.clientWidth)plots.style.setProperty('--s',bed.clientWidth/640);
     void paintVisibility()
   }
 }
 // ---------- 아직 트리가 없을 때: 빈 책장 대신 담는 두 길 ----------
 function first(){
   const way=(k,title,say,act)=>{const b=button('spWay','',act),i=el('i');i.innerHTML=icon(k);b.append(i,el('b','',T(title)),el('small','',T(say)));return b},ways=el('div','spWays');
   ways.append(way('youtube','spByLink','spByLinkSay',()=>Composer.open()),way('bookmark','br_title','spByMarkSay',()=>$('bringGo').click()));
   start.replaceChildren(el('h2','',T('spFirst')),el('p','',T('spFirstSay')),ways)
 }
 Space.draw=land=>{if(land)view='trees';base(land);paintSource();head();body()};
 // 공유로 공개 상태가 바뀌면 나의 공간이 떠 있을 때 표시를 다시 읽는다.
 const seen=()=>{if(!page.hidden)void paintVisibility()};
 return {draw:Space.draw,seen}
})();
