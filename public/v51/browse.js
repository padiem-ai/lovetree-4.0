'use strict';
// #3063 M2: /v51/trees — 트리 목록의 정렬·검색·접근성.
// v6.17 browse.js 의 트리 목록 부분만 5 의 공개 자료(account.browse)로 옮긴다.
// 서버에 없는 기간·나라·보는 모양·즐겨찾기와 카테고리 줄은 M2 범위 밖이라 두지 않는다.
// 러비 목록(/lovees)과 사람 화면(/p/<이름>)은 5 의 Places 가 그대로 맡는다(M3).
const Browse=(()=>{
 const {el,button}=LT;
 const body=$('trBody'),form=$('trFind'),input=$('trSearch');
 let turn=0,trees=[],follows=new Set(),sort='hot',words='',matches=Topic.query(''),failed=false;
 const failBox=again=>{const d=el('div','brNone lvTrouble');d.style.cssText='grid-column:1/-1;flex-direction:column;gap:12px;min-height:0;padding:18px 0';d.setAttribute('role','status');d.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),again));return d};
 const likesOf=t=>(t.moments||[]).reduce((n,m)=>n+(m.likes||0),0);
 const saysOf=t=>(t.moments||[]).reduce((n,m)=>n+(m.comments||0),0);
 if(form&&input){
   Topic.field(form,input);
   input.autocomplete='off';input.spellcheck=false;
   form.onsubmit=e=>{e.preventDefault();input.blur()};
   input.oninput=e=>{if(e.isComposing)return;const value=input.value.trim();if(words===value)return;words=value;matches=Topic.query(words);if(!$('treesPage').hidden)draw()};
   input.oncompositionend=()=>input.oninput({})
 }
 function followBtn(who){
   const b=button('cardFollow','');b.dataset.who=who;
   const paint=(x,on)=>{x.textContent=on?T('following'):T('follow');x.setAttribute('aria-pressed',String(on));x.className='cardFollow '+(on?'line':'yes')};
   paint(b,follows.has(who));
   b.onclick=async e=>{
     e.stopPropagation();
     if(!Store.nick){LT.join({run:async()=>{await account.follow(who,true);return null}});return}
     const on=!follows.has(who);
     try{await account.follow(who,on);on?follows.add(who):follows.delete(who);document.querySelectorAll('.cardFollow').forEach(x=>{if(x.dataset.who===who)paint(x,follows.has(who))})}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
   };
   return b
 }
 function card(t,i=0){
   const d=el('div','cover'+(i%2?' odd':''));
   d.append(Card.tree(t));
   const foot=el('div','coverFoot'),by=el('span','by'),face=el('img','face');
   face.src=LT.lemon(t.characterId||'wave');face.alt='';
   by.append(face,el('span','',t.who||''));foot.append(by);
   if(t.who&&t.who!==Store.nick)foot.append(followBtn(t.who));
   d.append(foot);
   const likes=likesOf(t),says=saysOf(t);
   if(likes||says){const info=el('div','coverInfo');if(likes)info.append(el('small','',T('cardHeartsN',likes)));if(says)info.append(el('small','',LT.talks(says)));d.append(info)}
   return d
 }
 async function load(){
   await Safe.ready();
   let got;
   try{got=await account.browse()}catch(e){failed=true;throw e}
   trees=(Array.isArray(got.trees)?got.trees:[]).filter(t=>t&&Array.isArray(t.moments)&&t.moments.some(m=>!m.out)&&Safe.shows(t));
   follows=new Set((Array.isArray(got.follows)?got.follows:[]).map(f=>f.who).filter(Boolean));
   failed=false
 }
 // 같은 러비는 한 화면에 셋까지(인기 차례).
 function spread(rows,cap=3,size=12){const out=[],rest=rows.slice();while(rest.length){const n=new Map;for(const t of out.slice(-(size-1)))n.set(t.who,(n.get(t.who)||0)+1);let i=rest.findIndex(t=>(n.get(t.who)||0)<cap);if(i<0)i=0;out.push(...rest.splice(i,1))}return out}
 const said=t=>matches(t.name,t.subject,t.who,...(t.moments||[]).filter(m=>!m.out).flatMap(m=>[LT.line(m),m.videoTitle||'',...(People.of(m,t)||[]).map(p=>People.name(p))]));
 function pick(){
   const rows=trees.filter(t=>!words||said(t)),week=Date.now()-7*86400000;
   if(sort==='new')return rows.slice().sort((a,b)=>(b.firstSavedAt||0)-(a.firstSavedAt||0));
   if(sort==='again'){const old=rows.filter(t=>(t.firstSavedAt||0)<week),back=old.filter(t=>likesOf(t)>0);return (back.length?back:old.length?old:rows).slice().sort((a,b)=>likesOf(b)-likesOf(a))}
   const pop=spread(rows.slice().sort((a,b)=>likesOf(b)-likesOf(a)||(b.firstSavedAt||0)-(a.firstSavedAt||0)),3,12);
   if(words)pop.sort((a,b)=>Number(matches(b.name,b.subject))-Number(matches(a.name,a.subject)));
   return pop
 }
 function buildSort(){
   const host=$('trSort'),w=el('span','swap');w.setAttribute('role','group');w.setAttribute('aria-label',T('sortLabel'));
   [['hot',T('popular')],['new',T('sortNew')],['again',T('sortAgain')]].forEach(([k,text])=>{
     const b=button('',text,()=>{if(sort===k)return;sort=k;paint();draw()});b.dataset.k=k;w.append(b)
   });
   host.replaceChildren(w)
 }
 function paint(){
   const host=$('trSort');if(host)host.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===sort)))
 }
 function draw(){
   const rows=pick();
   paint();
   const none=$('trNone'),count=$('trCount');
   if(failed){
    // 이미 보이던 목록은 그대로 두고, 그 위에 다시 시도 안내를 남긴다. 처음부터 못 불러왔으면 빈 목록이라고 하지 않는다.
    if(none)none.hidden=true;
    if(count)count.textContent=trees.length?T('treesN',rows.length):'';
    body.replaceChildren(failBox(treesPage),...rows.map((t,i)=>card(t,i)));
    return
   }
   if(none){none.hidden=!!rows.length;none.textContent=rows.length?'':trees.length?T('nothingFound'):T('noPublicTreesYet')}
   if(count)count.textContent=T('treesN',rows.length);
   body.replaceChildren(...rows.map((t,i)=>card(t,i)))
 }
 async function treesPage(){
   const mark=++turn;
   if(!$('trSort').firstChild)buildSort();
   if(input)input.value=words;
   paint();
   failed=false;
   if(!trees.length){
     const none=$('trNone'),count=$('trCount');if(none){none.hidden=false;none.textContent=T('loadingDots')}if(count)count.textContent='';body.replaceChildren()
   }
   try{await load()}catch{}
   if(mark!==turn)return;
   draw()
 }
 return {trees:treesPage,drop(){++turn},get rows(){return trees},sortTree:k=>{sort=k;draw()},get treeSort(){return sort}}
})();
