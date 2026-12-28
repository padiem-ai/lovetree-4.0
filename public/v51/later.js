'use strict';
// 처음 화면에 필요 없는 두 가지, 이야기책(storybook.js)과 유튜브 재생목록 담기(playlist-import.js)를 쓸 때 받는다.
// 여기에는 부르는 이름과, 다른 화면에 붙는 단추만 둔다. 부르는 쪽은 전과 같다.
const Storybook=(()=>{
 const {button}=LT,later=(path,name)=>{let job=null;return()=>job??=import(path).then(m=>m[name]).catch(e=>{job=null;throw e})},lost=()=>{LT.toast(T('pleaseTryAgain'))};

 // ---------- 유튜브 재생목록 담기: 받으면 playlist-import.js 가 이 이름을 제 것으로 바꾼다. 담기 창은 본문과 함께 받는다(compose.js) ----------
 const list=later('/v51/playlist-import.js','PlaylistImport'),ofList=k=>(...a)=>list().then(p=>p[k](...a));
 globalThis.PlaylistImport={load:list,readList:ofList('readList'),plantList:ofList('plantList'),open(){if(!Composer.on)Composer.open()},get on(){return false}};
 $('listGo').onclick=()=>void list().then(p=>p.ask(),lost);
 // 손님이 붙인 주소는 이 탭에 남아 있다가 로그인하고 돌아오면 이어진다. 남은 것이 있을 때만 받는다
 try{if(sessionStorage.getItem('lt51.playlistPending'))void list().catch(()=>{})}catch{}

 // ---------- 이야기책 ----------
 const load=later('/v51/storybook.js','Storybook');let book=null,seq=0;
 // 받는 사이에 다른 것을 부르거나 다른 주소로 가면 앞의 것은 열지 않는다. 같은 화면이 다시 그려지는 것(drop)은 떠난 것이 아니다
 const call=k=>(...a)=>{const my=++seq,at=location.pathname,same=()=>my===seq&&at===location.pathname;return book?book[k](...a):load().then(b=>{book=b;if(same())return b[k](...a)},()=>{if(same())lost()})};
 if(/\/story\/?$/.test(location.pathname))void load().catch(()=>{});      // 받은 책의 주소로 바로 열었다: 회원 확인을 기다리는 동안 함께 받는다
 // 화면이 선 뒤 한가할 때 미리 받아 두어, 처음 누를 때 기다리지 않게 한다. 데이터를 아끼는 기기에서는 누를 때 받는다
 addEventListener('load',()=>{const t=setInterval(()=>{
  if(!document.documentElement.classList.contains('up'))return;clearInterval(t);if(navigator.connection?.saveData)return;
  (globalThis.requestIdleCallback||setTimeout)(()=>{void list().catch(()=>{});if(Store.nick)void load().catch(()=>{})})
 },500)});
 // 들어가는 단추: 내 트리 머리줄 · 공유창
 const own=t=>!!(t&&t.mine&&t.key&&!t.mix),weave=call('weave');let on=null,from=null;
 const treeGo=button('line small',T('sb_book'),()=>weave(on),T('sb_title'));treeGo.id='treeBook';treeGo.hidden=true;$('treeSend').after(treeGo);
 const shareGo=button('',T('sb_title'),()=>{const t=from;$('share').close();weave(t)});shareGo.id='shareBook';shareGo.hidden=true;$('share').append(shareGo);
 return {weave,mine:call('mine'),sent:call('sent'),receive:call('receive'),drop(){book?.drop()},
  entry(t){on=t;treeGo.hidden=!own(t)},shared(t){from=t;shareGo.hidden=!own(t)},get at(){return book?.at??-1}}
})();
