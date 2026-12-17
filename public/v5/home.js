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
   b.append(LT.stack(t.moments.slice().reverse()),LT.el('strong','',t.name),LT.el('span','',LT.list('순간 '+t.moments.length,LT.talks(Store.total(t)))));
   wrap.append(b);
   if(t.mine)wrap.append(LT.button('branch','+',()=>Composer.open({tree:t}),t.name+'에 더 담기'));
   return wrap
 }
 function lane(id,nodes){
   const s=$(id);s.hidden=!nodes.length;s.querySelector('.rail').replaceChildren(...nodes)
 }
 document.querySelectorAll('.lane').forEach(s=>{
   const rail=s.querySelector('.rail'),head=s.querySelector('header');
   if(!rail)return;
   const turn=LT.el('span','turns');
   for(const [text,name,d] of [['‹','앞으로',-1],['›','뒤로',1]])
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
   $('lanePlay').hidden=!own.length&&!got.length;
   tree=own[0]||null;at=tree?tree.moments.length-1:0;
   $('resume').hidden=!tree;$('empty').hidden=!!tree;flow.scrollTop=0;
   if(tree)paint()
 }
 return {draw,top(){flow.scrollTo({top:0,behavior:'smooth'});if(!$('empty').hidden)$('empty').querySelector('input').focus()}}
})();
