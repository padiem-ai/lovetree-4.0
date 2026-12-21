'use strict';
// 로그인 홈: 들어오자마자 내 영상. 무엇을 누르든 트리 페이지의 그 순간으로 바로 간다.
const Home=(()=>{
 const flow=$('flow');
 let tree=null,at=0;
 const open=(t,i,play=true)=>LT.go(t.key?'/tree?t='+t.key:'/tree?g='+t.given,{at:i,play});
 function paint(){
   const m=tree.moments[at],line=LT.line(m),thumbs=$('nowThumbs');
   LT.pic($('still').firstElementChild,m,true);$('now').querySelector('.friend').src=LT.lemon(tree.characterId);
   $('nowLine').textContent=line||tree.name;
   $('nowMemo').textContent=m.memo&&m.memo!==line?m.memo:'';
   $('nowTree').textContent=LT.list(line?tree.name:'',LT.time(m),LT.talks(m.comments));
   thumbs.hidden=tree.moments.length<2;
   thumbs.replaceChildren(...tree.moments.map((x,i)=>{
     const b=LT.button(i===at?'on':'','',()=>open(tree,i),LT.line(x)||String(i+1)),img=LT.pic(LT.el('img'),x);
     img.alt='';b.append(img);return b
   }));
   const on=thumbs.children[at];if(on)thumbs.scrollLeft=on.offsetLeft-thumbs.clientWidth/2
 }
 $('still').onclick=$('playNow').onclick=()=>open(tree,at);
 $('sendThis').onclick=()=>LT.send(tree.key);

 function card(t){
   const wrap=LT.el('div','twig'),b=LT.button('treeCard','',()=>open(t,0));
   b.append(LT.stack(t.moments.slice().reverse()),LT.el('strong','',t.name),LT.el('span','',LT.list(T('treeCount',t.moments.length),LT.talks(Store.total(t)))));
   wrap.append(b);
   if(t.mine)wrap.append(LT.button('branch','+',()=>Composer.open({tree:t}),T('addToX',{x:t.name})));
   return wrap
 }
 function lane(id,nodes){
   const s=$(id);if(!s)return;s.hidden=!nodes.length;s.querySelector('.rail').replaceChildren(...nodes)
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
 // 카드가 같은 놀이 두 판도 구분되도록 언제 한 판인지와 결과를 함께 보여 준다.
 function pendingCard(p,when=playedAt(p.createdAt)){
  const open=()=>LT.go(p.local?'/result':'/result?play='+encodeURIComponent(p.playId),{from:'home'});
  const b=LT.button('unplantedCard','',open);
  const art=LT.el('span','art'),img=LT.el('img');img.src=LT.lemon(p.characterId);img.alt='';art.append(img);
  b.append(art,LT.el('strong','',p.name),LT.el('span','sub',p.result||T('notPlantedYet')),LT.el('span','when',LT.list(when,T('notPlantedYet'))));
  return b
 }
 let playsSeq=0;
 function pending(){
   const list=Store.unplanted?Store.unplanted():[],now=Date.now();
   const labels=list.map(p=>playedAt(p.createdAt,now)),seen={};
   for(const l of labels)if(l)seen[l]=(seen[l]||0)+1;
   lane('laneUnplanted',list.map((p,i)=>pendingCard(p,seen[labels[i]]>1?playedAt(p.createdAt,now,true):labels[i])));
 }
 document.querySelectorAll('.lane').forEach(s=>{
   const rail=s.querySelector('.rail'),head=s.querySelector('header');
   if(!rail)return;
   const turn=LT.el('span','turns');
   for(const [text,name,d] of [['‹',T('back'),-1],['›',T('next'),1]])
     turn.append(LT.button('',text,()=>rail.scrollBy({left:d*rail.clientWidth*.8,behavior:'smooth'}),name));
   head.append(turn);
   const fit=()=>{turn.hidden=rail.scrollWidth<=rail.clientWidth+4};
   new ResizeObserver(fit).observe(rail);new MutationObserver(()=>requestAnimationFrame(fit)).observe(rail,{childList:true})
 });
 // 마지막에 담은 순간이 위에 크게 온다.
 function draw(){
   const own=Store.trees,got=Store.got();
   lane('laneTrees',own.map(card));
   lane('laneRecent',own.flatMap(t=>t.moments.map((m,i)=>({t,m,i})).reverse()).slice(0,30).map(({t,m,i})=>{
     const b=LT.button('momentCard','',()=>open(t,i)),img=LT.pic(LT.el('img'),m),line=LT.line(m);
     const under=LT.list(m.memo&&m.memo!==line?m.memo:'',LT.talks(m.comments));
     img.alt='';b.append(img,LT.el('strong','',line||t.name));if(under)b.append(LT.el('span','',under));return b
   }));
   lane('laneGot',got.map(card));
   pending();
   // 다른 기기에서 끝낸 판도 서버 기록에서 다시 읽어 이 줄에 채운다(이 기기 초안은 바로 위에서 이미 그렸다).
   if(Store.nick&&Store.refreshPlays){const mark=++playsSeq;Store.refreshPlays().then(()=>{if(mark===playsSeq&&!$('myhome').hidden&&!flow.hidden)pending()})}
   // #3000 묶음 B 나머지: 로그인 안 한 첫 화면은 게스트 홈 — hero 와 러브트리 추천 놀이 줄을 함께 보여 준다. 로그인 홈은 그대로다.
   const guest=!Store.nick;
   if(guest){
    if(typeof Hero!=='undefined')Hero.place($('heroSlot'));else $('heroSlot').hidden=true;
    $('lanePlay').hidden=!(typeof SITE!=='undefined'&&SITE.plays&&SITE.plays.length);
   }else{
    if(typeof Hero!=='undefined')Hero.clear();
    $('lanePlay').hidden=!own.length&&!got.length;
   }
   tree=own[0]||null;at=tree?tree.moments.length-1:0;
   $('resume').hidden=!tree;$('empty').hidden=guest||!!tree;flow.scrollTop=0;
   if(tree)paint()
 }
 return {draw,playedAt,top(){flow.scrollTo({top:0,behavior:'smooth'});if(!$('empty').hidden)$('empty').querySelector('input').focus()}}
})();
