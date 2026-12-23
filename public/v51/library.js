'use strict';
// #3063 M1 러브트리 5.1 [내 영상].
// 기존 계정의 트리(Store.trees)와 순간을 그대로 읽는다. 새 표·새 API·새 재생기는 만들지 않는다.
// v6.17(112번) 처럼 처음에는 트리 묶음으로 보여 주고, [순간 전부] 로 순간 목록을 펼친다.
const Library=(()=>{
 const {el,button}=LT,host=$('personalVideos'),flow=$('flow'),nav=$('homeMode');
 let personal=readLocal('homeView')==='mine',flat=false,owner=null;
 function choose(on){
   personal=on;flat=false;storeLocal('homeView',on?'mine':'browse');flow.scrollTop=0;
   if(typeof Home==='object'&&Home)Home.draw()
 }
 nav.querySelectorAll('button').forEach(b=>b.onclick=()=>choose(b.dataset.view==='mine'));
 function draw(){
   if(!Store.nick)personal=false;
   const on=personal&&!!Store.nick;
   flow.classList.toggle('personal',on);
   nav.hidden=!Store.nick;host.hidden=!on;
   for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-pressed',String(on===(b.dataset.view==='mine')));
   if(owner!==Store.nick){owner=Store.nick;flat=false}
   host.replaceChildren();
   if(!on)return false;
   const trees=Store.trees.filter(t=>t.moments.some(m=>!m.out));
   const tools=el('div','libraryTools');
   const mode=button('line',flat?T('libraryByTree'):T('libraryAllMoments'),()=>{flat=!flat;draw()});
   tools.append(mode);
   const count=el('p','libraryCount');count.setAttribute('role','status');
   const grid=el('div','libraryGrid');
   host.append(tools,count,grid);
   // 담은 것이 하나도 없으면 펼칠 순간도 없다. 바로 담을 수 있는 단추를 둔다.
   if(!trees.length){
     mode.hidden=true;count.textContent=T('libraryEmpty');
     grid.append(button('yes',T('save'),()=>Composer.open()));
     return true
   }
   if(!flat){
     grid.classList.add('trees');
     count.textContent=T('libraryMyTrees',{n:trees.length});
     grid.replaceChildren(...trees.map(t=>Home.treeCard(t,false)));
     return true
   }
   const list=trees.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({t,m}))).sort((a,b)=>(Number(b.m.at)||0)-(Number(a.m.at)||0));
   count.textContent=list.length?T('librarySavedMoments',{n:list.length}):T('libraryEmpty');
   let drawn=0,moreBtn=null;
   const more=()=>{
     for(const {t,m} of list.slice(drawn,drawn+30)){
       const b=button('libraryItem','',()=>LT.go('/tree?t='+t.key,{at:m.momentKey,play:true}));
       const img=LT.pic(el('img'),m);img.alt='';img.loading='lazy';
       const copy=el('span','libraryCopy'),lead=t.name;
       copy.append(el('small','',LT.list(lead,m.whole?T('wholeVideo'):LT.time(m))),el('strong','',LT.line(m)||t.name));
       if(m.memo)copy.append(el('span','libraryExcerpt',m.memo));
       b.append(img,copy);grid.append(b);drawn++
     }
     if(drawn<list.length){
       if(!moreBtn){moreBtn=button('line fyMore','',()=>{moreBtn.remove();more()});moreBtn.textContent=T('readMore')}
       grid.append(moreBtn)
     }else if(moreBtn)moreBtn.remove()
   };
   more();
   return true
 }
 return {draw}
})();
