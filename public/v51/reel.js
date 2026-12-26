'use strict';
// #3063 M2: /v51/reel — 넘겨 보는 화면. 첫 문서에는 이 얇은 겉만 둔다. 본문(reel-view.js)과 모양(reel12.css)은 순간 화면을 처음 열 때 받는다(#3213).
// 다른 화면이 쓰는 아이콘과 이름, 넘겨줄 순간(take)은 본문을 받기 전에도 된다.
const Reel=(()=>{
 Object.assign(iconPaths,{
  leaf:'<path d="M12 21v-9M12 14C6 14 4 10 4 5c5 0 8 3 8 9ZM12 11c0-5 3-7 8-7 0 5-3 8-8 8"/>',share:'<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/>',more:'<path d="M12 5v14M5 12h14"/>',
  play:'<path d="M8 5v14l11-7Z" fill="currentColor" stroke="none"/>',pause:'<path d="M7 5h3v14H7Zm7 0h3v14h-3Z" fill="currentColor" stroke="none"/>',
  loud:'<path d="M4 10v4h4l5 4V6L8 10ZM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>',hush:'<path d="M4 10v4h4l5 4V6L8 10ZM17 9.500l5 5m0-5-5 5"/>',up:'<path d="M6 15l6-6 6 6"/>',down:'<path d="M6 9l6 6 6-6"/>',out:'<path d="M9 5h10v10M19 5 6 18"/>'
 });
 const names=[T('remi'),T('rosie'),T('luna'),T('pangi'),T('lime'),T('moni'),T('tori')],page=$('reel');
 const still={playing:()=>false,pause(){},resume(){},drop(){},time:0,on:false};
 let guests=[],view=null,job=null,turn=0;
 const get=()=>job??=import('/v51/reel-view.js').then(async m=>{await m.ready();view??=m.view({names,lent:()=>guests});page.classList.add('kit')}).catch(e=>{job=null;throw e});
 const say=(...nodes)=>{const box=$('rlDone');$('rlCard').classList.add('empty');box.hidden=false;box.replaceChildren(...nodes)};
 async function draw(to=null){
   if(view)return view.draw(to);const mark=++turn;say(LT.el('span','',T('loadingDots')));
   try{await get()}catch{if(mark===turn&&!page.hidden){const p=LT.el('p','',T('listLoadFailed'));p.setAttribute('role','status');say(p,LT.button('yes',T('loadFailedRetry'),()=>draw(to)))}return}
   if(mark===turn&&!page.hidden)return view.draw(to)
 }
 return {
   draw,
   person(owner){const label=owner.startsWith('lemon:')?names[LEMONS.indexOf(owner.slice(6))]:owner;LT.go('/reel',{range:{kind:'who',key:owner,label}})},
   name:owner=>owner.startsWith('lemon:')?names[LEMONS.indexOf(owner.slice(6))]:owner,
   take(rows){guests=rows.map(({m,t})=>({m,t}))},
   drop(){++turn;view?.drop()},rest(){view?.rest()},get on(){return !page.hidden},get now(){return view?.now},get list(){return view?.list||[]},get film(){return view?.film||still}}
})();
