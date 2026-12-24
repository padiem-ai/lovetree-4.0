'use strict';
// 알림 종: 실제로 일어난 일만. 적는 것은 서버 한 곳이라 같은 일은 한 번만 남고, 읽음도 하나다.
// #3094 묶음 ㄴ: 5.1 은 종 안에 [전체 · 공지] 두 칸을 둔다. 공지는 내 메뉴와 같은 4.1 새 소식 자료(mymenu.js 의 Notices)다.
// 놀이 쪽의 "내 트리 소식" 은 Limone.news 로 같은 목록을 쓴다.
const News=(()=>{
 const bell=$('bell'),pop=$('bellPop'),watchers=new Set();
 let list=[],last=0,had=0,tab='all',loading=false,failed=false;
 // #3063 묶음 3: 종을 열면 초점이 목록 안으로, Esc 로 닫으면 연 종으로(lang.js 의 Reach).
 const hide=()=>{pop.hidden=true;Reach.gone(pop)};
 pop.setAttribute('role','dialog');pop.ariaLabel=T('alerts');
 for(const [k,x] of [['haspopup','dialog'],['controls','bellPop'],['expanded','false']])bell.setAttribute('aria-'+k,x);
 bell.insertAdjacentHTML('afterbegin',icon('bell'));
 const what={
   comment:n=>T('newsComment',{who:n.who,x:n.line||n.title}),
   like:n=>T('newsLike',{who:n.who,x:n.line||n.title}),
   take:n=>T('newsTake',{who:n.who,x:n.title}),
   more:n=>T('newsMore',{who:n.who,x:n.title}),
   follow:n=>T('newsFollow',{who:n.who}),
   reply:n=>T('newsReply',{who:n.who}),
   dare:n=>n.who?T('newsDare',{who:n.who,x:n.title}):T('newsDareFriend',{x:n.title})
 };
 // 하루 한 번: 오늘 온 소식은 목록에서 '새 소식' 굵게 표시하지 않는다.
 const daily=()=>readLocal('news')==='daily';
 const fresh=n=>!n.read&&(!daily()||n.at<new Date().setHours(0,0,0,0));
 // 안 읽은 수: 종의 숫자. 서버(4.1)는 unread-count 로만 세고 목록을 열 때 읽음으로 남긴다.
 let unread=0;
 function paint(){
   const n=unread;if(n>had&&!bell.hidden){Reach.say(T('alerts')+' '+n);bell.firstElementChild.animate([0,-16,13,-7,0].map(d=>({transform:'rotate('+d+'deg)'})),{duration:700,easing:'ease-in-out'})}had=n;
   bell.hidden=!Store.nick;$('bellCount').hidden=!n;$('bellCount').textContent=n>99?'99+':n;
   bell.ariaLabel=T('alerts')+(n?' '+n:'');Door.news(n);
   if(!pop.hidden&&tab==='all')draw();
   watchers.forEach(f=>f(list))
 }
 async function look(force=true){
   if(!Store.nick){list=[];unread=0;hide();paint();return}
   if(!force&&Date.now()-last<8000)return;
   last=Date.now();
   if(!pop.hidden){loading=true;failed=false;if(!list.length)draw()}
   try{
     if(!pop.hidden){
       // 알림 창을 연 순간: 목록을 읽는다(4.1 은 이 때 서버에 읽음 시각을 남긴다).
       const rows=await account.news();if(Store.nick&&!pop.hidden){list=rows;unread=0;loading=false;failed=false;paint()}
       else if(Store.nick){list=rows;unread=0;loading=false;failed=false}
     }else{
       const n=await account.newsUnread();if(Store.nick){unread=Number(n)||0;paint()}
     }
   }catch{
     if(!pop.hidden&&Store.nick){loading=false;failed=true;draw();Reach.say(T('listLoadFailed'))}
   }
 }
 async function read(ids=null){
   list=list.map(n=>!ids||ids.includes(n.id)?{...n,read:true}:n);paint();
   try{await account.read(ids);const n=await account.newsUnread();unread=Number(n)||0;paint()}catch{LT.toast(T('pleaseTryAgain'))}
 }
 const draw=()=>Reach.hold(pop,fill);
 function fill(){
   const head=LT.el('header');head.append(LT.el('h3','',T('alerts')));
   const tabs=LT.el('div','bellTabs');tabs.setAttribute('role','group');tabs.ariaLabel=T('alerts');
   for(const [k,t] of [['all','all'],['notice','notices']]){const b=LT.button('',T(t),()=>{tab=k;draw();pop.querySelector('.bellTabs [aria-pressed=true]').focus()});b.setAttribute('aria-pressed',String(tab===k));tabs.append(b)}
   if(tab==='notice'){const box=LT.el('div','bellNotices');pop.replaceChildren(head,tabs,box);Notices.fill(box);return}
   if(list.some(n=>!n.read))head.append(LT.button('plain',T('readAll'),()=>read()));
   const rows=list.map(n=>{
     const b=LT.button('news'+(fresh(n)?' new':''),'',()=>{hide();read([n.id]);if(n.kind==='follow'){LT.lovee(n.who);return}const opt={};if(n.momentKey)opt.at=n.momentKey;if((n.kind==='comment'||n.kind==='reply')&&n.commentId)opt.comment=n.commentId;LT.go('/tree?t='+n.treeKey,opt);if(n.momentKey)TreePage.twinkle()});
     const t=LT.el('span');t.append(LT.el('b','',what[n.kind](n)),LT.el('small','',LT.ago(n.at)));
     const img=n.video?LT.pic(LT.el('img'),{id:n.video}):Object.assign(LT.el('img','face'),{src:LT.lemon(n.characterId)});img.alt='';b.append(img,t);return b
   });
   const foot=LT.el('footer');
   for(const [v,text] of [['now',T('rightAway')],['daily',T('onceADay')]]){
     const b=LT.button('',text,()=>{storeLocal('news',v);paint()});b.setAttribute('aria-pressed',daily()===(v==='daily'));foot.append(b)
   }
   const fail=()=>{const d=LT.el('div','brNone');d.style.cssText='flex-direction:column;gap:10px;min-height:120px;padding:14px 0';d.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>look(true)));return d};
   const body=rows.length?rows:[failed?fail():loading?LT.el('p','bellNone',T('loadingDots')):LT.el('p','',T('noNewsYet'))];
   pop.replaceChildren(head,tabs,...(failed&&rows.length?[fail()]:[]),...body,foot)
 }
 // from: 누른 종(홈의 종 또는 대문의 종)
 let anchor=null;
 const toggle=from=>{
   if(!pop.hidden){hide();return}
   anchor=from;const r=from.getBoundingClientRect();pop.style.top=r.bottom+8+'px';pop.style.right=Math.max(12,Math.min(innerWidth-r.right-60,innerWidth-372))+'px';
   tab='all';draw();pop.hidden=false;Reach.small(pop,from,hide);
   // 목록이 재생기를 덮으면 영상을 멈춘다.
   const a=pop.getBoundingClientRect(),b=$('seeStage').getBoundingClientRect();
   if(b.width&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)LT.quiet();
   look()
 };
 bell.onclick=()=>toggle(bell);
 document.addEventListener('pointerdown',e=>{if(!pop.contains(e.target)&&!(anchor&&e.composedPath().includes(anchor)))hide()});
 setInterval(()=>{if(!document.hidden)look(false)},15000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)look(false)});
 return {look,read,toggle,list:()=>list.slice(),watch(f){watchers.add(f);f(list);return ()=>watchers.delete(f)}}
})();
