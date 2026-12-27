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
// #3063 묶음 3: 창의 초점과 화면 읽기. 5 와 5.1 이 함께 쓴다.
//   small  — 작은 목록(종 · 언어): 열면 안으로, Tab 으로 나가면 닫히고, Esc 는 연 단추로.
//   cover  — 덮는 창(담기 · 전체 지도 · 휴대폰의 묻기): 안에서만 돌고 뒤 화면은 읽히지 않는다. when() 이 거짓이면(넓은 화면의 묻기) 가두지 않고 연 단추 자리의 차례에 끼운다.
const Reach=(()=>{
  const FIELD='textarea,select,[contenteditable=true],input:not([type=checkbox]):not([type=radio]):not([type=button])';
  // 뒤 화면을 가릴 때도 남겨 두는 것: 위에 뜨는 창과 알림.
  const ABOVE='script,style,link,dialog,datalist,[popover],#bellPop,#shapeMenu,#bigPop,#said';
  const $id=id=>document.getElementById(id);
  const now=()=>{let e=document.activeElement;while(e&&e.shadowRoot&&e.shadowRoot.activeElement)e=e.shadowRoot.activeElement;return e};
  const seen=e=>!!e&&e.isConnected&&!e.disabled&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
  const every=b=>[...b.querySelectorAll('*')].flatMap(e=>e.shadowRoot?[e,...every(e.shadowRoot)]:[e]);
  const list=(...boxes)=>boxes.flatMap(every).filter(e=>e.tabIndex>=0&&e.matches('button,a[href],input,textarea,select,summary,[tabindex]')&&seen(e));
  const put=e=>{if(e)e.focus({preventScroll:true})};
  // 휴대폰처럼 자판이 화면에 올라오는 곳: 글 쓰는 칸에 저절로 초점을 두지 않는다.
  const quiet=()=>innerWidth<=760||matchMedia('(hover:none) and (pointer:coarse)').matches;
  // 연 자리를 적어 둔다. 그 단추가 다시 그려졌으면 같은 단추를, 끝내(last) 나오지 않으면 가장 가까운 자리를 찾는다.
  let recent=null;              // 마지막 초점. 누른 단추가 저장하는 동안 잠기면 초점이 비므로 그 단추를 기억한다
  const mark=(...spare)=>trace(now()===document.body&&recent?.isConnected?recent:now(),spare);
  function trace(from,spare=[]){
    const e=from===document.body?null:from,label=e&&(e.ariaLabel||e.textContent),up=[],path=location.pathname;
    for(let p=e&&(e.parentNode||e.host);p&&p!==document.body&&p!==document;p=p.parentNode||p.host)up.push(p);
    return Object.assign(last=>{
      if(seen(e))return e;
      if(location.pathname!==path)return null;
      for(const p of up){
        if(!p.isConnected)continue;
        const all=list(p),same=all.find(x=>x.tagName===e.tagName&&x.className===e.className&&(x.ariaLabel||x.textContent)===label);
        if(same)return same;
        if(last&&p.id!=='myhome'&&all.length&&all.length<=12)return all[0]
      }
      return last&&spare.map(f=>f()).find(seen)||null
    },{from:e,roots:up.filter(p=>p instanceof ShadowRoot),path})
  }
  // 닫은 뒤 화면이 (느린 기기에서는 한참 뒤에, 여러 번) 다시 그려지며 연 단추가 새것으로 바뀔 수 있다. 시각을 정해 두지 않고 다시 그려질 때마다 본다.
  // 지켜보는 것은 늘 하나다: 다른 창을 열거나, 초점이 다른 곳으로 가거나, 누르면 끝난다 — 먼저 닫은 창이 나중에 닫은 창의 초점을 가져가지 않는다.
  let after=null;               // {find, own: 우리가 둔 자리, near: 연 단추가 없어 가까운 자리에 둔 때, late}
  function forget(){if(!after)return;after.eye.disconnect();clearTimeout(after.timer);cancelAnimationFrame(after.frame);after=null}
  function look(){
    const me=after;if(!me)return;me.frame=0;
    if(location.pathname!==me.find.path)return forget();
    const open=[...document.querySelectorAll('dialog[open]')],inside=e=>!open.length||!!e&&open.some(d=>d.contains(e));
    if(!document.hasFocus())return;
    const a=now(),lost=!a||a===document.body||!seen(a);
    if(!lost&&a!==me.own)return forget();
    if(!lost&&!me.near)return;
    const home=me.find(),to=home||(lost&&me.late?me.find(true):null);
    // 연 단추가 이만큼 내내 나오지 않을 때만 가까운 자리에 둔다. 나중에 나오면 그리로 옮긴다.
    if(home){clearTimeout(me.timer);me.timer=0;me.late=false}else if(lost)me.timer||=setTimeout(()=>{me.late=true;look()},800);
    if(to&&to!==a&&inside(to)){me.own=to;me.near=!home;put(to)}
  }
  function back(find,gentle){      // gentle: 이미 다른 자리에 있으면 그대로 둔다(브라우저가 스스로 돌려놓는 dialog 용)
    forget();
    const me=after={find,own:null,near:false,late:false,timer:0,frame:0,eye:new MutationObserver(()=>{me.frame||=requestAnimationFrame(look)})};
    for(const r of [document.body,...find.roots])me.eye.observe(r,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','class','style','disabled']});
    const home=find(),a=now();if(home&&(a===home||!gentle||a===document.body||!seen(a))){me.own=home;if(home!==a)put(home)}
    look()
  }
  // [다시 시도] 는 누르는 순간 사라진다. 또 실패해 새 [다시 시도] 가 나오면 그리로, 목록이 나오면 그 목록의 처음으로 간다.
  function again(b){
    const same=trace(b),up=[];for(let p=b.parentNode;p&&p!==document;p=p.parentNode||p.host)if(p.getClientRects)up.push(p);
    const near=()=>{for(const p of up){const x=p.isConnected&&list(p).find(x=>!x.matches(FIELD));if(x)return x}return null};      // 빈 목록이면 그 화면의 첫 단추
    back(Object.assign(last=>same()||(last?near():null),{roots:same.roots,path:same.path}));after.again=true
  }
  let pop=null;                 // 열려 있는 작은 목록 {box, by, find, shut}. 연 단추가 다시 그려졌으면 opener() 가 새것을 준다
  const opener=()=>pop.by.isConnected?pop.by:pop.by=pop.find()||pop.by;
  const covers=[],hid=new Set();
  const wide=(by,v)=>{if(by)by.setAttribute('aria-expanded',String(v))};
  function small(box,by,shut,first){forget();pop={box,by,find:trace(by),shut};wide(by,true);put(first||list(box)[0])}
  function gone(box){if(pop&&pop.box===box){wide(opener(),false);pop=null}}
  const leave=(home,on)=>{const {box,find,shut}=pop,by=opener();shut();gone(box);if(on)put(by);else if(home)back(find)};      // on: Tab 으로 나가는 중 — 두고 바로 다음 차례로 간다
  const top=()=>covers[covers.length-1],active=()=>covers.filter(c=>c.when()).pop();
  function shade(){
    hid.forEach(e=>e.removeAttribute('aria-hidden'));hid.clear();
    const c=active();if(!c)return;
    for(let p=c.box;p&&p!==document.body;p=p.parentElement)for(const s of p.parentElement.children)
      if(s!==p&&!s.hasAttribute('aria-hidden')&&!s.matches(ABOVE)&&!covers.slice(covers.indexOf(c)).some(o=>o.box===s)){s.setAttribute('aria-hidden','true');hid.add(s)}
  }
  function cover(box,home,{first=null,when=()=>true,inner=()=>null}={}){
    forget();const i=covers.findIndex(c=>c.box===box);if(i>=0)covers.splice(i,1);
    covers.push({box,home,when,inner});put(first||list(box)[0]);shade()
  }
  function uncover(box){const i=covers.findIndex(c=>c.box===box);if(i<0)return;const [c]=covers.splice(i,1);shade();back(c.home)}
  // 화살표 · Home · End. 글을 쓰는 칸 안에서는 막지 않는다.
  function roam(e,all){
    const a=now(),i=all.indexOf(a);if(i<0||e.ctrlKey||e.metaKey||e.altKey||a.matches(FIELD))return;
    const to={ArrowDown:i+1,ArrowRight:i+1,ArrowUp:i-1,ArrowLeft:i-1,Home:0,End:all.length-1}[e.key];if(to===undefined)return;
    e.preventDefault();e.stopImmediatePropagation();all[(to+all.length)%all.length].focus()
  }
  const row=(box,pick)=>box.addEventListener('keydown',e=>roam(e,pick?list(box).filter(x=>x.matches(pick)):list(box)));
  // 안을 다시 그려도 초점은 같은 단추(없어졌으면 그 차례)에 남는다.
  function hold(box,draw,spare){
    const a=now(),was=box.contains(a)?list(box):[],i=was.indexOf(a),text=a&&a.textContent;draw();
    if(i<0||seen(a)||after?.again&&after.own===a)return;
    const all=list(box);put(all.find(x=>x.className===a.className&&x.textContent===text)||all[Math.min(i,all.length-1)]||(spare&&spare()))
  }
  function tab(e){
    const a=now(),back=e.shiftKey,stop=x=>{e.preventDefault();put(x)};
    if(pop&&seen(pop.box)){
      const all=list(pop.box),i=all.indexOf(a);
      if(i<0)return a===opener()&&back?leave(false):stop(all[back?all.length-1:0]);
      if(back&&i===0){e.preventDefault();leave(true)}else if(!back&&i===all.length-1)leave(true,true);      // 연 단추에서 다음 차례로 이어진다
      return
    }
    const c=top();if(!c||!seen(c.box))return;
    if(!c.when()){
      // 옆 창: 안의 것을 연 단추 자리에 끼우고, 창에 가려 보이지 않는 것은 건너뛴다. 아래에 덮는 창이 있으면 그 안과 이 창만 오간다.
      const under=active(),r=c.box.getBoundingClientRect(),own=list(c.box),by=c.home(true);
      // 단추만 한 것은 창에 조금이라도 걸치면 가려진 것으로 친다(메뉴 글자가 길면 반쯤 묻힌 채 초점을 받았다). 본문의 넓은 것은 가운데가 보이면 간다 — 화면은 자리를 반올림해 그리므로 1px 여유를 둔다.
      // 그 밖에도 실제로 보이지 않으면(화면 밖·옆으로 밀린 칸에 가림·다른 것이 덮음) 건너뛴다 — 가려진 채 초점을 받으면 어디에 있는지 알 수 없다.
      // 단추는 가운데 한 점만 보지 않고 가장자리까지 찍어 본다: 일부만 창에 묻힌 채 초점을 받으면 안 된다.
      const CTRL='button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]';
      const spot=(x,y)=>{let h=document.elementFromPoint(x,y);while(h?.shadowRoot){const d=h.shadowRoot.elementFromPoint(x,y);if(!d||d===h)break;h=d}return h};
      const shown=e=>{
        const q=e.getBoundingClientRect(),w=q.width,h=q.height,x=q.left+w/2,y=q.top+h/2;
        if(x<0||y<0||x>innerWidth||y>innerHeight)return false;
        const pts=[[x,y]];
        if(e.matches(CTRL)){
          if(q.left<-0.5||q.top<-0.5||q.right>innerWidth+0.5||q.bottom>innerHeight+0.5)return false;
          const d=Math.min(w,h)*0.25;      // 둥근 모서리 안쪽만 찍는다
          pts.push([q.left+d,y],[q.right-d,y],[x,q.top+d],[x,q.bottom-d]);
        }
        for(const [px,py] of pts){const g=spot(px,py);if(!g||!(g===e||e.contains(g)))return false}
        return true
      };
      // 창 안에 있는 칸은 그 창에 가려진 것으로 보지 않는다.
      const hidden=e=>{if(c.box.contains(e))return false;const q=e.getBoundingClientRect(),x=q.left+q.width/2,lap=Math.min(q.right,r.right)-Math.max(q.left,r.left);return lap>1&&(e.matches(CTRL)||q.width<=160||x>r.left-1&&x<r.right+1)||!shown(e)};
      const page=list(under?under.box:document.body).filter(e=>!c.box.contains(e)),at=page.indexOf(by)+1||page.length;
      const before=page.slice(0,at).filter(e=>!hidden(e)),after=page.slice(at).filter(e=>!hidden(e));
      const all=[...before,...own,...after],i=all.indexOf(a);
      if(!own.length)return;
      // 지금 초점이 있던 칸이 다시 그려져 사라졌으면(i<0) 가는 방향의 바깥 자리로 나간다 — 뒤로 가는데 창 안 첫 칸으로 돌아오지 않는다.
      const out=back?(before.at(-1)||(under?after.at(-1)||all[all.length-1]:null)):(after[0]||own[0]);
      const to=i<0||a===document.body?out:all[i+(back?-1:1)]||(under?all[back?all.length-1:0]:null);
      if(to){e.preventDefault();to.focus()}else if(!back)put(own[own.length-1]);      // 화면의 끝: 창 다음, 브라우저 쪽으로 나간다
      return
    }
    const over=c.inner(),toast=$id('toast'),all=list(...[over||c.box,toast].filter(Boolean)),i=all.indexOf(a);
    if(!all.length)return;
    if(i<0)stop(all[back?all.length-1:0]);else if(back&&i===0)stop(all[all.length-1]);else if(!back&&i===all.length-1)stop(all[0])
  }
  if(document.body){      // 화면 없이 사전만 읽을 때는 듣지 않는다
  addEventListener('keydown',e=>{
    // 한글을 조합하는 중의 Esc 는 글자의 것이다. 창을 닫지 않는다.
    if(e.key==='Escape'&&(e.isComposing||e.keyCode===229)){e.stopImmediatePropagation();return}
    if(['Tab','Home','End'].includes(e.key)||e.key?.startsWith('Arrow')||['Enter',' '].includes(e.key)&&!now()?.matches(FIELD))document.documentElement.dataset.keys='1';
    // 다시 그려지는 틈에 누른 키도 제자리에서 이어진다. 가까운 자리에서 키를 누르면 그 자리를 쓰는 것이다.
    if(after){look();if(after&&(e.key==='Tab'||after.near))forget()}
    if(document.querySelector('dialog[open]'))return;
    if(e.key==='Tab'){tab(e);return}
    if(!pop||!seen(pop.box))return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();leave(true)}else roam(e,list(pop.box))
  },true);
  addEventListener('pointerdown',()=>{recent=null;forget();delete document.documentElement.dataset.keys},true);
  addEventListener('click',e=>{const b=now();if(document.documentElement.dataset.keys&&b?.tagName==='BUTTON'&&e.composedPath().includes(b)&&b.textContent===T('loadFailedRetry'))again(b)},true);
  addEventListener('focusin',e=>{const path=e.composedPath();recent=path[0];if(after&&path[0]!==after.own)forget();if(pop&&!path.includes(pop.box)&&!path.includes(opener())&&!path.some(x=>['rightsDialog','sanctionNotice'].includes(x.id)))leave(false)},true);
  addEventListener('resize',shade)
  }
  // 새 답 · 새 알림을 한 번만 읽어 준다. 읽은 글은 곧 걷어 본문과 두 번 읽히지 않게 한다.
  const said=document.createElement('div');let telling=0;said.id='said';said.setAttribute('role','status');
  Object.assign(said.style,{position:'fixed',width:'1px',height:'1px',overflow:'hidden',clipPath:'inset(50%)',pointerEvents:'none'});
  document.body?.append(said);
  function say(text){clearTimeout(telling);said.textContent='';if(text)telling=setTimeout(()=>{said.textContent=text;telling=setTimeout(()=>{said.textContent=''},5000)},60)}
  return {now,seen,list,put,quiet,mark,back,small,gone,cover,uncover,row,hold,say}
})();
// #3000: 4.1(lt41.lang)과 v5(lt72.lang)의 언어 고르기를 잇는다.
// 같은 사람이 4.1에서 English 를 골랐으면 v5 도 English, v5 에서 고르면 4.1 도 바뀐다(4.1 이 아는 말일 때만 쓴다).
const Lang=(()=>{
  const CODES=['ko','en','ja','es','pt','th'],LT41_CODES=['ko','en','ja','es','pt','th'];
  const V5_KEY='lt72.lang',V41_KEY='lt41.lang';
  const html=document.documentElement,now=html.lang.slice(0,2),pop=document.getElementById('langPop');
  let shut=-1e9,keyed=false;   // 눌러서 닫은 직후 250ms 안에는 다시 열지 않는다(처음과, 자판으로 닫은 뒤에는 늘 열린다)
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
    pop.setAttribute('role','dialog');pop.ariaLabel=T('language');
    pop.addEventListener('toggle',e=>{if(e.newState==='closed'){shut=keyed?-1e9:performance.now();keyed=false;Reach.gone(pop)}});
  }
  // 언어 고르기 단추: 홈·트리 머리줄(#langGo)과 대문(그림자 안). 대문은 나중에 그려지므로 wire() 를 다시 부를 수 있게 둔다.
  function wire(){
    const list=[...document.querySelectorAll('[data-lang-go]')];
    try{const door=document.getElementById('door')?.shadowRoot;if(door)list.push(...door.querySelectorAll('[data-lang-go]'))}catch{}
    list.forEach(b=>{
      b.innerHTML=GLOBE+'<span class="langName"></span>';
      const lab=b.querySelector('.langName');if(lab)lab.textContent=OWN[now]||code;
      b.ariaLabel=T('language')+' · '+(OWN[now]||code);
      b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');
      b.onclick=()=>open(b)
    });
  }
  function open(by){
    if(!pop||performance.now()-shut<250)return;
    const r=by.getBoundingClientRect();pop.replaceChildren(...rows());pop.style.top=r.bottom+8+'px';
    // #3073: 단추가 화면 왼쪽에 있어도(좁은 머리줄) 판이 화면 밖으로 밀려나지 않게 오른쪽 자리를 가둔다.
    pop.style.right='10px';const w=pop.offsetWidth||170;pop.style.right=Math.min(Math.max(10,innerWidth-r.right),Math.max(10,innerWidth-w-10))+'px';
    try{pop.showPopover()}catch{return}
    Reach.small(pop,by,()=>{keyed=true;try{pop.hidePopover()}catch{}},pop.querySelector('[aria-pressed=true]'))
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
    // 휴대폰의 5.1 트리 화면은 쓰던 댓글을 접어 둔다. 속마음 칸(#pkNote)은 저절로 저장한다.
    const kept=f=>f.id==='sayText'&&document.documentElement.classList.contains('pkOnly');
    return [...typed].some(f=>f.value.trim()&&(f.getClientRects().length||kept(f))&&!f.matches('.brFind')&&!f.closest('.writer,#pkNote'))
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
    // #3115: 판 고르기에서 직접 고른 판을 이 브라우저에 기억한다(다음 '/' 진입 때 그 판).
    try{localStorage.setItem('lt72.ver',v)}catch{}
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
      // #3063 묶음 3: Tab 으로 나가면 닫히고, 화살표 · Home · End 로 판을 옮겨 다닌다.
      Reach.row(d,'a');
      d.addEventListener('keydown',e=>{if(e.key!=='Tab')return;const all=Reach.list(d),i=all.indexOf(Reach.now());if(e.shiftKey?i<=0:i===all.length-1){if(e.shiftKey)e.preventDefault();d.close()}});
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
