'use strict';
// #3063 M2: 카드 두 가지(순간·트리). v6.17 card.js 의 카드 모양 중 목록에 쓰는 둘만 옮긴다.
//   순간 = 썸네일 + 그 아래 얇은 재생바(담은 구간 노랑 + 쿵 점) + 한 줄 + 작은 회색 글(트리 이름)
//   트리 = 뒤에 카드 두 장이 겹쳐 보이는 썸네일 + 이름 + 작은 회색 글(순간 n)
// 그림을 못 받아도 카드를 지우지 않는다(빈 칸·검은 칸을 두지 않고 이름은 남긴다).
const Card=(()=>{
 const {el,button}=LT;
 const shown=t=>(t.moments||[]).filter(m=>!m.out);
 const way=t=>t.shelf?'/tree?g='+encodeURIComponent(t.key):'/tree?t='+encodeURIComponent(t.key);
 function openTree(t,opt={}){
   const play=opt.play!==false,q={play};
   if(opt.at!=null)q.at=opt.at;
   LT.go(way(t),q);
 }
 function face(b,m){
   const p=el('span','vPic'),img=LT.pic(el('img'),m||{});img.alt='';
   p.append(img);b.append(p);if(m&&m.id)b.dataset.vid=m.id;
   b.classList.add('in');return p
 }
 // 얇은 재생바: 담은 구간(노랑)과 쿵 한 자리(점). 통째로 담은 것은 줄 전체가 노랗다.
 function bar(m){
   const i=el('i','mBar');
   if(m.whole||!(m.end>m.start)){i.classList.add('all');return i}
   const len=m.end-m.start,a=m.start-len/2,all=len*2,sel=el('i','sel'),dot=el('i','hit'),h=Math.min(m.end,Math.max(m.start,m.hit>0?m.hit:m.start));
   sel.style.left='25%';sel.style.width='50%';dot.style.left=(h-a)/all*100+'%';i.append(sel,dot);return i
 }
 function tree(t,{m=null,act=null,cls=''}={}){
   const b=button('vCard pile'+(cls?' '+cls:''),'',act||(()=>openTree(t)));
   face(b,m||shown(t)[0]||(t.moments||[])[0]);
   b.append(el('strong','',t.name||''),el('small','',T('momentsN',shown(t).length)));
   return b
 }
 function moment(m,t,act,{line=''}={}){
   const b=button('vCard mCard','',act||(()=>openTree(t,{at:m.momentKey})));
   face(b,m);b.append(bar(m));
   if(t&&t.shelf)b.append(el('em','pickTag',T('lovetreePick')));
   if(line)b.append(el('strong','',line));
   b.append(el('small','',t&&t.name?t.name:''));return b
 }
 return {moment,tree,bar,openTree,way,shown}
})();
