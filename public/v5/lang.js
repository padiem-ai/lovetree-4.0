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
// #3063 M0: 판 고르기(4.1 · 5 · 5.1) — 5/5.1 머리줄의 4.1 단추 옆에 붙는다. 넓은 화면은 작은 알약 셋, 좁은 화면(≤640)은 '판' 단추 하나와 시트.
const Ver=(()=>{
  const cur=()=>location.pathname==='/v51'||location.pathname.startsWith('/v51/')?'51':'5';
  // #3115: 보던 트리·순간을 다른 판으로 옮긴다. 주소에는 이미 쓰는 번호(내 트리 번호 · 공개 번호 · 예시 번호 · 순간 번호)만 싣는다.
  const shown=id=>{const e=document.getElementById(id);return !!e&&!e.hidden};
  const where=()=>location.pathname.replace(/^\/v51?(?=\/|$)/,'')||'/';
  function seen(){
    const path=where(),q=new URLSearchParams(location.search);
    if(path==='/moments'||path==='/reel'){
      const x=typeof Reel==='object'&&shown('reel')?Reel.now:null;
      return x?{key:x.t.key,given:!!x.t.shelf,m:x.m.momentKey,mine:mineKey(x.t.key)}:null
    }
    if(path!=='/tree')return null;
    if(q.get('g'))return {key:q.get('g'),given:true,m:nowKey()||q.get('m')||''};
    const t=typeof TreePage==='object'?TreePage.tree:null;
    if(t&&t.key)return {key:t.key,m:nowKey(),mine:!!t.mine};
    const key=q.get('t')||'';                       // 아직 부르는 중이거나 열리지 않은 트리: 주소에 있던 번호만 그대로 넘긴다
    return key?{key,m:q.get('m')||'',mine:mineKey(key)}:null
  }
  const nowKey=()=>(typeof TreePage==='object'&&TreePage.now&&TreePage.now.momentKey)||'';
  const mineKey=key=>typeof Store==='object'&&!!Store.nick&&Store.trees.some(t=>t.key===key);
  const enc=encodeURIComponent;
  // 4.1 에는 내 트리는 내 트리 화면으로, 남의 공개 트리는 방문 책으로 간다. 옮길 것이 없으면 첫 화면.
  function to41(s){
    const head='/v41/?'+(s&&!s.given&&s.mine?'account=1&':'')+'lang='+Lang.now;
    if(!s||s.given)return head;
    if(s.mine)return head+'#my/tree?tree='+enc(s.key)+(s.m?'&moment='+enc(s.m):'');
    return /^[A-Za-z0-9_-]{20,64}$/.test(s.key)?head+'#visit/'+enc(s.key)+'/book'+(s.m?'?moment='+enc(s.m):''):head
  }
  function href(v){
    let s=null;try{s=seen()}catch{}
    if(v==='41')return to41(s);
    const base=v==='5'?'/v5':'/v51',q=new URLSearchParams();let path=where();
    if(s){path='/tree';q.set(s.given?'g':'t',s.key);if(s.m)q.set('m',s.m)}
    else{
      if(path==='/reel')path='/moments';            // 릴 주소는 5.1 에만 있다
      if(path==='/door')path='/';                   // 대문은 그 판의 첫 화면이다
      const old=new URLSearchParams(location.search);for(const k of ['k','play','cup'])if(old.get(k))q.set(k,old.get(k))
    }
    q.set('lang',Lang.now);return base+path+'?'+q
  }
  // 저장하지 않은 글: 직접 친 글이 화면의 칸에 남아 있으면 판을 바꾸기 전에 먼저 묻는다.
  // 찾기 칸과, 칸을 벗어날 때 저장하는 트리 메모(.writer)는 세지 않는다.
  const typed=new Set();
  const wireTyped=()=>document.addEventListener('input',e=>{const f=e.composedPath()[0];if(f instanceof HTMLTextAreaElement||f instanceof HTMLInputElement&&['text','url'].includes(f.type))typed.add(f)},true);
  function unsaved(){
    for(const f of typed)if(!f.isConnected)typed.delete(f);
    return [...typed].some(f=>f.value.trim()&&f.getClientRects().length&&!f.matches('.brFind')&&!f.closest('.writer'))
  }
  async function leave(to){
    if(unsaved()&&!await LT.ask(T('verUnsaved'),{okLabel:T('verGo'),cancelLabel:T('cancel')}))return;
    // 뒤로 돌아왔을 때 보던 순간이 다시 열리게 지금 순간을 주소에 적어 둔다.
    const m=where()==='/tree'?nowKey():'';
    if(m){const u=new URL(location.href);u.searchParams.set('m',m);history.replaceState(history.state,'',u.pathname+u.search+u.hash)}
    location.assign(to)
  }
  const linkOf=e=>e.composedPath().find(x=>x instanceof HTMLAnchorElement&&(x.dataset.ver||x.dataset.to41!==undefined));
  const verOf=a=>a.dataset.ver||'41';
  // 새 탭으로 열기(가운데 단추·길게 누르기)에도 지금 보는 곳의 주소가 실리게 누르기 직전에 맞춘다.
  let wired=false;
  function wire(){
  if(wired)return;wired=true;wireTyped();
  for(const kind of ['pointerdown','focusin'])document.addEventListener(kind,e=>{const a=linkOf(e);if(a)a.href=href(verOf(a))},true);
  document.addEventListener('click',e=>{
    const a=linkOf(e);if(!a)return;
    const v=verOf(a),to=href(v);a.href=to;
    if(v!==cur()&&(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey))return;
    e.preventDefault();
    const d=document.getElementById('verSheet');if(d&&d.open)d.close();
    if(v!==cur())leave(to)
  },true);
  }
  const rows=()=>[['41','4.1',T('to41go'),T('to41goLabel')],['5','5',T('ver5Name'),T('ver5Label')],['51','5.1',T('ver51Name'),T('ver51Label')]];
  function sheet(){
    let d=document.getElementById('verSheet');
    if(!d){
      d=document.createElement('dialog');d.id='verSheet';d.setAttribute('aria-label',T('verPick'));
      const head=document.createElement('div');head.className='verSheetHead';
      const title=document.createElement('strong');title.textContent=T('verPick');
      const shut=document.createElement('button');shut.type='button';shut.className='verShut';shut.textContent='×';shut.setAttribute('aria-label',T('close'));
      shut.onclick=()=>d.close();
      head.append(title,shut);
      const list=document.createElement('div');list.className='verRows';
      for(const [v,short,name,label] of rows()){
        const a=document.createElement('a');a.href=href(v);a.dataset.ver=v;a.textContent=name;a.setAttribute('aria-label',label);
        if(v===cur())a.setAttribute('aria-current','page');
        list.append(a);
      }
      d.append(head,list);
      d.addEventListener('pointerdown',e=>{d._down=e.target===d});
      d.addEventListener('click',e=>{if(d._down&&e.target===d)d.close();d._down=false});
      document.body.append(d);
    }
    if(!d.open)d.showModal();
    return d;
  }
  function nav(){
    const wrap=document.createElement('nav');wrap.className='verSwitch';wrap.setAttribute('aria-label',T('verPick'));
    for(const [v,short,name,label] of rows()){
      const a=document.createElement('a');a.href=href(v);a.dataset.ver=v;a.textContent=short;a.setAttribute('aria-label',label);
      if(v===cur())a.setAttribute('aria-current','page');
      wrap.append(a);
    }
    const open=document.createElement('button');open.type='button';open.className='verOpen';
    // 새 말 '판' 은 ko 사전에만 있다 — 다른 말에서는 번역 대기로 세지 않도록 지금 판 숫자를 보여 준다.
    open.textContent=Lang.now==='ko'?T('verShort'):(cur()==='51'?'5.1':cur()==='5'?'5':'4.1');
    open.setAttribute('aria-label',T('verPick'));open.setAttribute('aria-haspopup','dialog');open.setAttribute('aria-controls','verSheet');open.setAttribute('aria-expanded','false');
    open.onclick=()=>{const d=sheet();open.setAttribute('aria-expanded','true');d.addEventListener('close',()=>open.setAttribute('aria-expanded','false'),{once:true})};
    wrap.append(open);
    return wrap;
  }
  // 주소가 바뀐 뒤(로그인에서 /v51/ 로 돌아오는 등)에도 현재 판 표시를 맞춘다.
  function mark(box){
    const c=cur();
    for(const a of box.querySelectorAll('a[data-ver]')){
      if(a.dataset.ver===c)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
      a.href=href(a.dataset.ver);
    }
  }
  function sync(){
    document.querySelectorAll('.verSwitch').forEach(mark);
    const d=document.getElementById('verSheet');if(d)mark(d);
  }
  function mount(root){
    wire();
    const scope=root&&root.querySelectorAll?root:document;
    for(const a of [...scope.querySelectorAll('a[data-to41]')]){
      if(a.nextElementSibling&&a.nextElementSibling.classList&&a.nextElementSibling.classList.contains('verSwitch'))continue;
      let box=nav();
      if(a.closest('nav')){   // 대문처럼 이미 <nav> 안이면 nav 를 겹치지 않는다
        const span=document.createElement('span');span.className=box.className;span.setAttribute('role','group');span.setAttribute('aria-label',T('verPick'));
        while(box.firstChild)span.append(box.firstChild);
        box=span;
      }
      a.after(box);
    }
    sync();
  }
  return {mount,sync,cur,href};
})();
