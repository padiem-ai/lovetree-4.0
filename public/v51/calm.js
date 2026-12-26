'use strict';
// #3094 묶음 ㄴ(디자인 v6.24 calm.js): 휴대폰 아래 메뉴 다섯(홈 · 트리 · 담기 · 놀이 · 나의 공간)과 [트리] 안의 큰 글씨 탭(트리 · 순간 · 러비).
// 모양은 calm.css 에 있다. 느낌별로 보기와 영상 옆 색은 트리 묶음에서 한다.
const Calm=(()=>{
 const root=document.documentElement,phone=matchMedia('(max-width:760px)'),menu=$('menu'),home=menu.previousElementSibling,door=$('door'),mine=$('myhome');
 const item=k=>menu.querySelector('[data-do='+k+']'),KEYS=[['trees','trees'],['browse','menuBrowse'],['lovees','menuLovees'],['rank','ranking']];
 const tabs=LT.el('nav');tabs.id='lookTabs';tabs.ariaLabel=T('trees');Reach.row(tabs);
 tabs.append(...KEYS.map(([k,t])=>{const b=LT.button('',T(t),()=>item(k).click());b.type='button';b.dataset.k=k;return b}));mine.append(tabs);
 // 휴대폰에서는 메뉴를 문서 맨 뒤에 둔다. 아래 고정이라 그림은 같고, 머리줄보다 나중에 읽힌다.
 function place(){
   const out=phone.matches,held=menu.contains(document.activeElement)?document.activeElement:null;
   if(out){if(menu.parentNode!==document.body||menu.nextElementSibling)document.body.append(menu)}else if(menu.parentNode===document.body)home.after(menu);
   item('space').querySelector('span').textContent=T(out?'menuSpaceS':'menuSpace');held?.focus({preventScroll:true})
 }
 function paint(){
   const route=LT.here().split('?')[0],inDoor=!door.hidden&&mine.hidden;      // 손님 첫 화면의 대문은 [홈]이다
   item('games').classList.toggle('now',inDoor||route==='/play'||['plays','door'].includes(LT.lit));      // 놀이에서 들어간 트리 · 사람 · 러비 화면에서도 켜진 채로 남는다(app.js 의 lit)
   // 릴(/reel)도 순간의 큰 글씨 탭에 둔다. 목록에서 이어 보는 동안 아래 메뉴의 [트리] 안 [순간]이 켜져 있다.
   const lookRoute=route==='/reel'?'/moments':route;
   const now=menu.querySelector('.now')?.dataset.do||'',look=['/trees','/moments','/lovees','/rank'].includes(lookRoute)&&KEYS.some(([k])=>k===now)?now:'';
   if(look)root.dataset.looks=look;else delete root.dataset.looks;
   menu.hidden=door.hidden&&mine.hidden;
   // 휴대폰에서는 순간 · 러비 단추가 [트리] 안에 있으니, 그때 '지금 화면'은 [트리]다.
   const shown=phone.matches&&KEYS.some(([k])=>k===now)?'trees':now;
   menu.querySelectorAll('button').forEach(b=>{if(b.dataset.do===shown)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
   tabs.querySelectorAll('button').forEach(b=>{if(b.dataset.k===look)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')})
 }
 // 손님의 언어 단추: 지금 말 두 글자(디자인 v7.12). 읽는 이름에는 그 말의 이름을 함께 둔다.
 const lang=$('langGo'),langName=Lang.rows().find(b=>b.lang===Lang.now)?.ariaLabel||'';
 lang.textContent=Lang.code;lang.ariaLabel=[T('language'),langName,Lang.code].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');lang.onclick=()=>Lang.open(lang);
 // 넓은 머리줄: 말이 길거나 글꼴이 넓어 메뉴가 넘치면 여백 → 글자 로고 → 글자 크기 순으로 한 단씩 좁힌다(글자는 14px 아래로 줄이지 않는다).
 const bar=$('homeTop');
 // 넓은 화면: 메뉴 글자 묶음을 화면 한가운데에 세운다. 앞 빈자리(sift.css 의 ::before)를 실제 위치에서 한 번에 맞춘다.
 // 오른쪽 단추 글자 폭이 말·글꼴마다 다르므로 폭을 재서 맞춘다(맞출 때마다 다시 재지 않는다).
 let pad=-1;
 function seat(){
   if(innerWidth<1000){if(pad!==-1){pad=-1;bar.style.removeProperty('--menuPad')}return}
   const bs=menu.querySelectorAll('button');if(!bs.length)return;
   const cur=parseFloat(getComputedStyle(menu,'::before').width)||0,a=bs[0].getBoundingClientRect(),z=bs[bs.length-1].getBoundingClientRect();
   const want=Math.max(0,Math.round(cur+innerWidth-a.left-z.right));
   if(want!==pad){pad=want;bar.style.setProperty('--menuPad',want+'px')}
 }
 // 휴대폰 머리줄이 오른쪽으로 넘치는지: 줄 안에 선 것 가운데 맨 끝이 오른쪽 여백을 넘었는가.
 const spill=()=>Math.max(...[...bar.children].filter(e=>e.getClientRects().length&&!['absolute','fixed'].includes(getComputedStyle(e).position)).map(e=>e.getBoundingClientRect().right))>bar.getBoundingClientRect().right-parseFloat(getComputedStyle(bar).paddingRight)+.5;
 // 휴대폰 아래 메뉴: 글자를 크게 키워 이름이 칸을 넘을 때만, 다 보일 때까지 글자를 줄이고 [담기]의 노란 칸을 낮춘다.
 function label(){
   const cells=[...menu.querySelectorAll('button')].map(b=>[b,b.querySelector('span')]).filter(([b,s])=>s&&s.getClientRects().length);
   for(const [b,s] of cells){s.style.removeProperty('font-size');b.firstElementChild.style.removeProperty('height')}
   if(!phone.matches||!cells.length)return;
   const box=e=>e.getBoundingClientRect(),past=([b,s])=>box(s).bottom-box(b.firstElementChild).top-box(b).height;
   const over=()=>cells.some(c=>!c[0].classList.contains('add')&&past(c)>.5||c[1].scrollWidth>c[1].clientWidth+1);
   const first=parseFloat(getComputedStyle(cells[0][1]).fontSize),least=first>12?12:6;
   for(let size=first;size>least&&over();){size=Math.max(least,size-1);for(const [,s] of cells)s.style.setProperty('font-size',size+'px','important')}
   for(const c of cells)if(past(c)>.5){const i=c[0].firstElementChild;i.style.setProperty('height',Math.max(20,Math.floor(box(i).height-past(c)-2))+'px')}
 }
 function fit(){
   delete bar.dataset.tight;delete tabs.dataset.tight;
   const [box,over]=phone.matches?[tabs,tabs]:[bar,menu];
   for(let n=1;n<7&&over.scrollWidth>over.clientWidth;n++)box.dataset.tight=n;
   if(phone.matches)for(let n=1;n<3&&spill();n++)bar.dataset.tight=n;
   label();
   seat()
 }
 // 휴대폰의 큰 글씨 탭은 [트리]에 들어올 때 비로소 보이므로 함께 지켜본다.
 const sizes=new ResizeObserver(fit);sizes.observe(bar);sizes.observe(tabs);menu.querySelectorAll('span').forEach(s=>sizes.observe(s));
 // 글꼴이 늦게 오거나(글자 폭이 바뀜) 오른쪽 단추(AI · 알림)가 뒤늦게 붙어도 다시 맞춘다 — 머리줄 폭은 그대로여서 bar 만 봐서는 모른다.
 sizes.observe(menu);menu.querySelectorAll('button').forEach(b=>sizes.observe(b));document.fonts?.addEventListener?.('loadingdone',fit);
 // [AI] 단추(ask.js)는 늦게 종 앞에 붙는다. 디자인의 차례는 AI · 돋보기 · 종이다.
 const order=()=>{const ai=$('aiGo'),find=$('findGo');if(ai&&ai.nextElementSibling!==find)find.before(ai)};order();
 new MutationObserver(()=>{order();fit()}).observe(bar,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 new MutationObserver(fit).observe(mine,{attributes:true,attributeFilter:['class','hidden']});document.fonts?.ready.then(fit);
 const watch=new MutationObserver(paint);
 watch.observe(menu,{subtree:true,attributes:true,attributeFilter:['class']});for(const e of [door,mine])watch.observe(e,{attributes:true,attributeFilter:['hidden']});
 phone.addEventListener('change',()=>{place();paint();typing();fit()});

 // 자판이 올라오면(글 쓰는 칸 + 화면 높이가 크게 줄어듦) 아래 메뉴를 잠깐 치운다.
 let full=innerHeight,wide=innerWidth;
 const writes=e=>!!e&&(e.isContentEditable||e.tagName==='TEXTAREA'||e.tagName==='INPUT'&&!['button','checkbox','radio','range','file','submit','color'].includes(e.type));
 const deep=()=>{let e=document.activeElement;while(e?.shadowRoot?.activeElement)e=e.shadowRoot.activeElement;return e};
 function typing(){
   if(innerWidth!==wide){wide=innerWidth;full=innerHeight}
   const vv=visualViewport,tall=Math.min(innerHeight,vv?vv.height*vv.scale:innerHeight),on=writes(deep());
   if(!on)full=Math.max(full,innerHeight);
   root.classList.toggle('typing',phone.matches&&on&&full-tall>120);
   // 담기 창에서 쓰던 칸(메모 · 한마디)이 자판에 가리지 않게 보이는 자리로 굴린다.
   if(on&&full-tall>120)requestAnimationFrame(()=>{const e=deep();if(writes(e)&&e.closest('#writer'))e.scrollIntoView({block:'nearest'})})
 }
 visualViewport?.addEventListener('resize',typing);addEventListener('resize',typing);
 document.addEventListener('focusin',typing);document.addEventListener('focusout',()=>setTimeout(typing,0));
 place();paint();
 return {paint,fit}
})();
