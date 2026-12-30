'use strict';
// 뒤로 가기(디자인 11판 back.js). app.js 보다 먼저 듣는다. 대문의 시연 칸(iframe) 안에서는 하지 않는다.
// 하나: 창(dialog)이 떠 있으면 그 창만 닫는다. 창을 열 때 기록 한 칸(dlg)을 더한다.
//   ✕ 로 닫을 때는 아무 데도 가지 않고 칸을 둔다. 다음 창이 그 칸을 이어 쓰고, [뒤로]는 빈 칸을 건너뛴다.
//   (닫으며 칸을 거두면, 바로 이어 연 주소를 그 뒤로 가기가 끊는다)
(()=>{
 if(window!==top)return;
 const open=()=>[...document.querySelectorAll('dialog[open]')],raw=HTMLDialogElement.prototype.showModal,dlg=()=>!!history.state?.dlg;let on=dlg();
 for(const k of ['pushState','replaceState']){const go=history[k];history[k]=function(...a){go.apply(this,a);on=dlg()}}
 const order=new WeakMap();
 let serial=0;
 HTMLDialogElement.prototype.showModal=function(){
  const shown=this.open;
  raw.call(this);if(this.getRootNode()!==document)return;
  if(!shown)order.set(this,++serial);
  // ⋯ 메뉴가 쓰던 칸이 맨 위에 있으면(tree.js 가 곧 거둔다) 그 칸을 이어 쓴다
  const {momentMenu,...st}=history.state||{};if(!st.dlg)history[momentMenu?'replaceState':'pushState']({...st,dlg:1},'',location.href)
 };
 addEventListener('popstate',e=>{
  const was=on,l=open();on=dlg();
  if(typeof TreePage==='object'&&TreePage.menuDue)return;      // 메뉴가 제 칸을 거두는 소식이다
  if(l.length){if(on)return;
   // 화면은 그대로 두게 app.js 에 알린다(shut51). 창마다 제 뒤처리(낭독 멈춤 · 재생기 거두기)는 이 소식을 듣고 한다
   e.shut51=true;
   l.sort((a,b)=>(order.get(a)||0)-(order.get(b)||0)).at(-1).close();
   // 여러 창이 한 칸을 같이 쓴다. 남은 창에도 같은 주소에서 한 칸을 돌려준다.
   if(open().length&&!dlg())history.pushState({...history.state,dlg:1},'',location.href);
   return
  }
  // 위에서 빈 칸으로 내려왔으면 그 바탕까지, 빈 칸에서 떠났으면(바탕은 같은 화면이다) 그 앞까지 한 걸음 더
  if(on||was){on=false;e.stopImmediatePropagation();history.back()}
 });
})();
// 둘: 돌아오면 보던 높이 그대로. 화면마다 스크롤한 칸의 높이를 적어 두고 돌아올 때만 되돌린다. 손이 닿으면 그만둔다
(()=>{
 if(window!==top)return;const K='lt72.at',here=()=>location.pathname+location.search;let all={},want=null,until=0,held=0,cur=here(),timer=0;try{all=JSON.parse(sessionStorage.getItem(K)||'{}')||{}}catch{}
 const keep=()=>{clearTimeout(timer);timer=setTimeout(()=>{try{sessionStorage.setItem(K,JSON.stringify(all))}catch{}},250)};
 addEventListener('scroll',e=>{const n=e.target,id=n===document?'':n.id;if(want||n!==document&&(!id||/^(rl|pk|see|side)/.test(id)||n.closest?.('dialog,#treePage,#reel')||n.clientHeight<innerHeight*.5))return;(all[here()]??={})[id]=n===document?scrollY:n.scrollTop;keep()},{capture:true,passive:true});
 const put=()=>{if(!want)return;if(performance.now()>until){want=null;return}let ok=true;
  for(const [id,y] of Object.entries(want)){if(!id){if(Math.abs(scrollY-y)>2){ok=false;scrollTo(0,y)}continue}const n=document.getElementById(id);if(n&&n.clientHeight&&Math.abs(n.scrollTop-y)>2){ok=false;n.scrollTop=y}}      // 아직 그만큼 길지 않으면 끝까지 내려가 다음 쪽이 이어지게 한다
  // 목록이 늦게 올 수 있다: 제자리에 온 뒤로 3초만 붙들고, 그때까지는 20초를 기다린다
  if(!ok)held=0;else if(!held)held=performance.now();else if(performance.now()-held>3000){want=null;return}setTimeout(put,90)};
 const go=()=>{want={...all[here()]};if(!Object.values(want).some(y=>y>4)){want=null;return}until=performance.now()+20000;held=0;put()};
 for(const k of ['touchstart','wheel','pointerdown','keydown'])addEventListener(k,()=>{want=null},{capture:true,passive:true});
 addEventListener('popstate',e=>{if(e.shut51)return;cur=here();go()});
 addEventListener('pageshow',()=>{if(performance.getEntriesByType('navigation')[0]?.type==='back_forward')setTimeout(go,60)});
 // 앞으로 새로 들어간 화면은 맨 위부터
 const push=history.pushState;history.pushState=function(s,t,u){push.call(this,s,t,u);if(!s?.dlg&&here()!==cur){want=null;delete all[here()]}cur=here()};
 addEventListener('lt:left',()=>{clearTimeout(timer);all={};want=null;try{sessionStorage.removeItem(K)}catch{}});
})();
// 셋: 고르던 칩과 차례도 그대로. 나갈 때 적어 두고 거슬러 돌아왔을 때만 되돌린다. Back51.keep(이름, 읽기, 되돌리기)
globalThis.Back51=(()=>{const K='lt72.sel',L=[];let was={},left=false;try{if(performance.getEntriesByType('navigation')[0]?.type==='back_forward')was=JSON.parse(sessionStorage.getItem(K)||'{}')||{}}catch{}
 addEventListener('lt:left',()=>{left=true;try{sessionStorage.removeItem(K)}catch{}});
 addEventListener('pagehide',()=>{if(window!==top||left)return;try{sessionStorage.setItem(K,JSON.stringify(Object.fromEntries(L.map(([k,g])=>[k,g()]))))}catch{}});
 return{keep(k,get,put){L.push([k,get]);if(was[k]!=null)try{put(was[k])}catch{}}}})();
