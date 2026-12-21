'use strict';
// #3000: 러브트리 5 언어. 2판 lang.js 를 옮겼다.
// 글: 화면의 모든 글은 limone/lang/ 의 다섯 파일에 있다. 여기서는 그 글을 꺼내 쓴다.
// T('열쇠',값): {n} 자리에 값, {x|이|가} 는 값 + 받침에 맞는 조사, {x#을|를} 은 조사만, ' || ' 앞은 하나일 때.
function josa(word,a,b){
  const c=String(word).replace(/[^0-9A-Za-z\uac00-\ud7a3]+$/,'').at(-1)||'',i=c.charCodeAt(0);
  const end=i>=0xac00&&i<=0xd7a3?(i-0xac00)%28:{0:21,1:8,3:16,6:1,7:8,8:8}[c]||0;
  return end&&!(end===8&&b==='\ub85c')?a:b
}
// 고른 언어에 없는 열쇠는 en → ko 순으로 대신 쓴다(새 문구는 한국어에만 먼저 들어온다). 그 두 사전은 index.html 이 LT_LANG_FALLBACK 에 남긴다.
// #3000: 대신 쓴 글은 LT_LANG_FALLBACK_USED 에 적어 둔다 — 시험이 '번역을 기다리는 글'과 '코드에 박힌 한글'을 가른다.
function fallbackUsed(text){
  try{const u=globalThis.LT_LANG_FALLBACK_USED||(globalThis.LT_LANG_FALLBACK_USED=[]);if(u.indexOf(text)<0)u.push(text)}catch{}
}
function pickText(key){
  let s=LANG[key];
  if(s===undefined||s===''){const f=globalThis.LT_LANG_FALLBACK;if(f){s=(f.en&&f.en[key])||(f.ko&&f.ko[key]);if(s!==undefined&&s!=='')fallbackUsed(s)}}
  return s
}
function T(key,v){
  let s=pickText(key);if(s===undefined||s==='')return key;
  const has=v&&typeof v==='object'?v:{n:v,x:v};
  if(s.includes(' || '))s=s.split(' || ')[+has.n===1?0:1];
  return s.replace(/\{(\w+)(?:([|#])([^|}]*)\|([^}]*))?\}/g,(_,k,kind,a,b)=>(kind==='#'?'':has[k]??'')+(kind?josa(has[k],a,b):''))
}
// #3000: 4.1(lt41.lang)과 v5(lt72.lang)의 언어 고르기를 잇는다.
// 같은 사람이 4.1에서 English 를 골랐으면 v5 도 English, v5 에서 고르면 4.1 도 바뀐다(4.1 이 아는 말일 때만 쓴다).
const Lang=(()=>{
  const CODES=['ko','en','ja','es','pt','th'],LT41_CODES=['ko','en','ja','es','pt','th'];
  const V5_KEY='lt72.lang',V41_KEY='lt41.lang';
  const html=document.documentElement,now=html.lang.slice(0,2),pop=document.getElementById('langPop');
  let shut=-1e9;   // 닫은 직후 250ms 안에는 다시 열지 않는다(처음에는 늘 열린다)
  // #3073: 언어 이름은 각 말로 적는다(번역하지 않는다). 지구본 그림으로 언어 단추임을 알아보게 한다.
  const OWN={ko:'한국어',en:'English',ja:'日本語',es:'Español',pt:'Português',th:'ไทย'};
  const GLOBE='<svg class="icon langGlobe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.6 3.2 14.4 0 18M12 3c-3.2 3.6-3.2 14.4 0 18"/></svg>';
  const name=k=>OWN[k]||code;
  // index.html 의 글
  for(const [at,put] of [['t',(e,s)=>e.textContent=s],['tl',(e,s)=>e.ariaLabel=s],['tp',(e,s)=>e.placeholder=s],['tt',(e,s)=>e.title=s]])
    document.querySelectorAll('[data-'+at+']').forEach(e=>put(e,T(e.getAttribute('data-'+at))));
  // 폰의 아래 메뉴는 한 칸이 좁아 짧은 말을 쓴다.
  if(innerWidth<=760)document.querySelectorAll('[data-t=menuSpace]').forEach(e=>e.textContent=T('menuSpaceS'));
  for(const [k,key] of [['talk','noTalkCss'],['why','whyNextCss'],['memo','memoCss']])html.style.setProperty('--say-'+k,JSON.stringify(T(key)));
  // 4.1 로 가는 단추는 지금 화면 언어를 늘 주소에 붙여 간다(?lang=, 한국어 포함).
  function carry41(){
    const all=[...document.querySelectorAll('a[data-to41]')];
    try{const door=document.getElementById('door')?.shadowRoot;if(door)all.push(...door.querySelectorAll('a[data-to41]'))}catch{}
    all.forEach(a=>{
      try{const u=new URL(a.getAttribute('href')||'/v41/',location.origin);if(LT41_CODES.includes(now))u.searchParams.set('lang',now);else u.searchParams.delete('lang');a.setAttribute('href',u.pathname+u.search+u.hash)}catch{}
    })
  }
  // 바꾸면 기억하고, 있던 자리 그대로 다시 연다.
  function pick(k){
    if(k===now){try{pop.hidePopover()}catch{}return}
    try{localStorage.setItem(V5_KEY,k);sessionStorage.removeItem(V5_KEY)}catch{}
    try{if(LT41_CODES.includes(k))localStorage.setItem(V41_KEY,k)}catch{}
    const u=new URL(location.href);u.searchParams.delete('lang');try{history.replaceState(history.state,'',u)}catch{}
    location.reload()
  }
  const rows=short=>CODES.map(k=>{const b=document.createElement('button');b.textContent=short?k.toUpperCase():name(k);b.lang=k;b.ariaLabel=name(k);b.setAttribute('aria-pressed',k===now);b.onclick=()=>pick(k);return b});
  if(pop){
    pop.addEventListener('toggle',e=>{if(e.newState==='closed')shut=performance.now()});
  }
  // 언어 고르기 단추: 홈·트리 머리줄(#langGo)과 대문(그림자 안). 대문은 나중에 그려지므로 wire() 를 다시 부를 수 있게 둔다.
  function wire(){
    const list=[...document.querySelectorAll('[data-lang-go]')];
    try{const door=document.getElementById('door')?.shadowRoot;if(door)list.push(...door.querySelectorAll('[data-lang-go]'))}catch{}
    list.forEach(b=>{
      b.innerHTML=GLOBE+'<span class="langName"></span>';
      const lab=b.querySelector('.langName');if(lab)lab.textContent=OWN[now]||code;
      b.ariaLabel=T('language')+' · '+(OWN[now]||code);
      b.onclick=()=>open(b)
    });
  }
  function open(by){
    if(!pop||performance.now()-shut<250)return;
    const r=by.getBoundingClientRect();pop.replaceChildren(...rows());pop.style.top=r.bottom+8+'px';
    // #3073: 단추가 화면 왼쪽에 있어도(좁은 머리줄) 판이 화면 밖으로 밀려나지 않게 오른쪽 자리를 가둔다.
    pop.style.right='10px';const w=pop.offsetWidth||170;pop.style.right=Math.min(Math.max(10,innerWidth-r.right),Math.max(10,innerWidth-w-10))+'px';
    try{pop.showPopover()}catch{}
  }
  const code=now.toUpperCase();
  // 4.1 의 사전 모듈(domain.mjs 가 함께 들여온다)이 html lang 을 자기 기본 말(ko)로 되돌려 놓는다 — v5 말로 지킨다.
  const want=now==='pt'?'pt-BR':now;
  try{if(html.lang!==want)html.lang=want;new MutationObserver(()=>{if(html.lang!==want)html.lang=want}).observe(html,{attributes:true,attributeFilter:['lang']})}catch{}
  wire();carry41();
  return {now,code,open,rows,wire,carry41,pick}
})();
