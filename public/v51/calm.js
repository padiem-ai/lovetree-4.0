'use strict';
// #3376 디자인 11판 [설정] → [재생]의 두 스위치: 움직임과 하트 효과 · 사진이 움직이게.
// 기기에서 움직임 줄이기를 켜 둔 사람에게는 스위치와 상관없이 움직임이 늘어나지 않는다. 값은 이 기기에만 둔다.
const Motion=(()=>{
 const R=document.documentElement,real=window.matchMedia.bind(window),sys=real('(prefers-reduced-motion: reduce)');
 let want=readLocal('calm')==='1';
 const calm=()=>!!(sys.matches||want);
 const paint=()=>{
  R.style.setProperty('--calm',calm()?'1':'0');
  document.querySelectorAll('.mnSw[data-motion]').forEach(b=>b.setAttribute('aria-pressed',String(!calm())));
  dispatchEvent(new Event('lt-motion'))
 };
 // CSS 는 --calm 으로, JS 의 reduced() 는 matchMedia 로 함께 묻는다(11판 motion.js와 같은 갈래).
 window.matchMedia=q=>{
  if(!/prefers-reduced-motion/.test(q))return real(q);
  const no=/no-preference/.test(q),off=()=>{};
  return {media:q,get matches(){return no?!calm():calm()},onchange:null,addEventListener:off,removeEventListener:off,addListener:off,removeListener:off,dispatchEvent:()=>false}
 };
 sys.addEventListener?.('change',paint);
 addEventListener('storage',e=>{if(e.key==='lt72.calm'){want=e.newValue==='1';paint()}});
 paint();
 return {get calm(){return calm()},get asks(){return sys.matches},set(v){want=!!v;storeLocal('calm',want?'1':'0');paint()}}
})();
// 트리 모양 안의 멈춘 사진을 영상 장면처럼 살짝 움직인다(11판 live.js). 세로·양옆 검은 띠 영상은 첫 그림에 둔다.
const Live=(()=>{
 const ID=/\/vi(?:_webp)?\/([\w-]{11})\//,on=()=>!Motion.calm&&readLocal('live')!=='0',state=new WeakMap();let turn=0;
 const roots=()=>{const h=$('treeShape');return h?[h,h.lime?.el].filter(Boolean):[]};
 const pad=document.createElement('canvas');pad.width=32;pad.height=18;
 const ink=pad.getContext('2d',{willReadFrequently:true});
 const barred=i=>{try{
  ink.drawImage(i,0,0,32,18);const d=ink.getImageData(0,0,32,18).data,lum=(x,y)=>{const k=(y*32+x)*4;return d[k]*.3+d[k+1]*.6+d[k+2]*.1};
  let dark=true;for(const x of [1,2,29,30])for(let y=3;y<15;y++)if(lum(x,y)>24){dark=false;break}if(dark)return true;
  const step=[];for(let x=0;x<31;x++){let n=0;for(let y=2;y<16;y++)n+=Math.abs(lum(x,y)-lum(x+1,y));step.push(n/14)}
  const mid=step.slice().sort((a,b)=>a-b)[15],l=Math.max(step[9],step[10],step[11]),r=Math.max(step[19],step[20],step[21]);
  return Math.min(l,r)>Math.max(9,mid*2.4)
 }catch{return false}};
 const load=src=>new Promise((ok,no)=>{
  const i=new Image();i.crossOrigin='anonymous';const t=setTimeout(()=>{i.onload=i.onerror=null;no()},4000);
  i.onload=()=>{clearTimeout(t);i.naturalWidth>130&&!barred(i)?ok():no()};i.onerror=()=>{clearTimeout(t);no()};i.src=src
 });
 // 자리와 크기는 그대로이고 그림 안에서만 천천히 다가가고 물러난다
 function drift(im,k){
  if(im.liveMove)return;
  const a=[2,7][k%2],b=[7,2][k%2],opt={duration:4200+k%5*500,direction:'alternate',iterations:Infinity,easing:'ease-in-out'};
  im.liveMove=CSS.supports?.('object-view-box','inset(1%)')
   ?im.animate([{objectViewBox:'inset(1% 1% 1% 1%)'},{objectViewBox:'inset(5% '+a+'% 5% '+b+'%)'}],opt)
   :im.animate([{transform:'scale(1)'},{transform:'scale(1.08) translate('+((a-b)/4)+'%, '+((b-a)/4)+'%)'}],opt)
 }
 function stop(){
  for(const r of roots())for(const im of r.querySelectorAll('img')){
   im.liveMove?.cancel();im.liveMove=null;
   const s=state.get(im);if(s&&im.src!==s.base&&ID.test(im.src))im.src=s.base
  }
 }
 async function next(im,s){
  s.busy=true;const n=s.at%4+1,big=im.clientWidth>230?'hq':'mq',src=n===4?s.base:'https://i.ytimg.com/vi/'+s.id+'/'+big+n+'.jpg';
  try{await load(src);if(im.isConnected&&on()&&ID.exec(im.src)?.[1]===s.id){im.src=src;s.at=n}}
  catch{s.off=true;if(im.isConnected&&ID.exec(im.src)?.[1]===s.id)im.src=s.base}
  s.busy=false
 }
 function tick(){
  turn++;if(document.hidden||typeof TreePage==='undefined'||!TreePage.tree||$('treePage').hidden||!on()||document.querySelector('dialog[open]'))return;
  const list=[];for(const r of roots()){if(r.querySelector('[data-lift]'))return;for(const im of r.querySelectorAll('img'))list.push(im)}
  let k=0,moved=0;
  for(const im of list){
   const id=ID.exec(im.currentSrc||im.src)?.[1];if(!id||im.closest('.palLayer,.mesh,.strip'))continue;
   const b=im.getBoundingClientRect();if(b.width<34||b.bottom<0||b.top>innerHeight||b.right<0||b.left>innerWidth)continue;
   if(++k>44)break;
   let s=state.get(im);if(!s||s.id!==id){s={id,base:im.src,at:0,tall:im.naturalHeight>im.naturalWidth};state.set(im,s);drift(im,k)}
   if(s.off||s.tall||s.busy||moved>=9||(turn+k*2)%3)continue;moved++;next(im,s)
  }
 }
 setInterval(tick,520);
 addEventListener('lt-motion',()=>{if(!on())stop()});
 addEventListener('storage',e=>{
  if(e.key==='lt72.live'){document.querySelectorAll('.mnSw[data-live]').forEach(b=>b.setAttribute('aria-pressed',String(e.newValue!=='0'&&!Motion.calm)));if(e.newValue==='0'||Motion.calm)stop()}
 });
 return {get on(){return on()},barred,set(v){storeLocal('live',v?'1':'0');if(!v||Motion.calm)stop()},stop}
})();
// #3094 묶음 ㄴ(디자인 v6.24 calm.js): 휴대폰 아래 메뉴 여섯(홈 · 순간 · 체험 · 놀이 · 담기 · 나의 공간)과 [순간] 안의 큰 글씨 탭 둘: 순간(한 장면) · 트리(순간을 엮은 것). 러비와 순위는 메뉴에 없고 주소로만 연다(디자인 11판).
// 모양은 calm.css 에 있다. 느낌별로 보기와 영상 옆 색은 트리 묶음에서 한다.
const Calm=(()=>{
 const root=document.documentElement,phone=matchMedia('(max-width:760px)'),menu=$('menu'),home=menu.previousElementSibling,door=$('door'),mine=$('myhome');
 const item=k=>menu.querySelector('[data-do='+k+']'),KEYS=[['browse','menuBrowse'],['trees','trees']];
 const tabs=LT.el('nav');tabs.id='lookTabs';tabs.ariaLabel=T('menuBrowse');Reach.row(tabs);
 tabs.append(...KEYS.map(([k,t])=>{const b=LT.button('',T(t),()=>item(k).click());b.type='button';b.dataset.k=k;return b}));mine.append(tabs);
 // 휴대폰에서는 메뉴를 문서 맨 뒤에 둔다. 아래 고정이라 그림은 같고, 머리줄보다 나중에 읽힌다.
 function place(){
   const out=phone.matches,held=menu.contains(document.activeElement)?document.activeElement:null;
   if(out){if(menu.parentNode!==document.body||menu.nextElementSibling)document.body.append(menu)}else if(menu.parentNode===document.body)home.after(menu);
   item('space').querySelector('span').textContent=T(out?'menuSpaceS':'menuSpace');held?.focus({preventScroll:true})
 }
 function paint(){
   const route=LT.here().split('?')[0],inDoor=!door.hidden&&mine.hidden;      // 손님 첫 화면의 대문은 [홈]이다
   const near=LT.here()==='/play?c=cam';item('near').classList.toggle('now',near);
   item('games').classList.toggle('now',!near&&(inDoor||route==='/play'||LT.lit==='plays'));      // 놀이에서 들어간 트리 · 사람 · 러비 화면에서도 켜진 채로 남는다(app.js 의 lit)
   // 릴(/reel)도 순간의 큰 글씨 탭에 둔다. 목록에서 이어 보는 동안 아래 메뉴의 [트리] 안 [순간]이 켜져 있다.
   const lookRoute=route==='/reel'?'/moments':route;
   const now=menu.querySelector('.now')?.dataset.do||'',look=['/trees','/moments'].includes(lookRoute)&&KEYS.some(([k])=>k===now)?now:'';
   if(look)root.dataset.looks=look;else delete root.dataset.looks;
   menu.hidden=door.hidden&&mine.hidden;
   // 휴대폰에서는 [트리]가 [순간] 안에 있으니, 그때 '지금 화면'은 [순간]이다.
   const shown=phone.matches&&KEYS.some(([k])=>k===now)?'browse':now;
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
 // 휴대폰 아래 메뉴: 글자를 크게 키워 이름이 칸을 넘을 때만 bigtext.js 가 맞춘다.
 let big=null;
 const label=()=>{big?.(menu,phone.matches);if(!big&&phone.matches&&[...menu.querySelectorAll('span')].some(s=>s.getBoundingClientRect().bottom>innerHeight+.5||s.scrollWidth>s.clientWidth+1)){big=()=>{};import('/v51/bigtext.js').then(m=>{big=m.fit;label()},()=>{big=null})}};
 // 가운데에 띄운 메뉴(880~999)는 줄이 넘치는지로는 모른다. 옆의 것과 겹치면 줄 안으로 되돌려 좁힌다.
 const bump=()=>{if(getComputedStyle(menu).position!=='absolute')return false;const m=menu.getBoundingClientRect();return [...bar.children].some(e=>{if(e===menu||!e.getClientRects().length||getComputedStyle(e).position==='absolute')return false;const r=e.getBoundingClientRect();return r.left<m.right-.5&&r.right>m.left+.5})};
 function fit(){
   delete bar.dataset.tight;delete tabs.dataset.tight;
   const [box,over]=phone.matches?[tabs,tabs]:[bar,menu];
   for(let n=1;n<7&&(over.scrollWidth>over.clientWidth||!phone.matches&&bump());n++)box.dataset.tight=n;
   if(phone.matches)for(let n=1;n<3&&spill();n++)bar.dataset.tight=n;
   label();
   seat()
 }
 // 휴대폰의 큰 글씨 탭은 [트리]에 들어올 때 비로소 보이므로 함께 지켜본다.
 const sizes=new ResizeObserver(fit);sizes.observe(bar);sizes.observe(tabs);menu.querySelectorAll('span').forEach(s=>sizes.observe(s));
 // 글꼴이 늦게 오거나(글자 폭이 바뀜) 오른쪽 단추(AI · 알림)가 뒤늦게 붙어도 다시 맞춘다 — 머리줄 폭은 그대로여서 bar 만 봐서는 모른다.
 sizes.observe(menu);menu.querySelectorAll('button').forEach(b=>sizes.observe(b));document.fonts?.addEventListener?.('loadingdone',fit);
 // [AI] 단추(ask.js)는 늦게 종 앞에 붙는다. 디자인의 차례는 AI · 돋보기 · 종이다.
 const order=()=>{const ai=$('aiGo'),next=$('agentGo')||$('findGo');if(ai&&ai.nextElementSibling!==next)next.before(ai)};order();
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
