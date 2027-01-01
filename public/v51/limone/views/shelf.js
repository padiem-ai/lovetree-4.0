import {esc,mediaSrc,mediaKind,mediaPlaceholder} from '/v5/limone/views/kit.js';
import {mount,wide as pc,pocket} from './common.js';
import {openbook,TONES} from './openbook.js';
import {openbookPhone} from './openbook-phone.js';
import {calm,idOf,focused,put,busyKeys} from './leaf.js';
// #3063: 5.1 의 서재(디자인 v7.3 shelf.js). 진열과 여는 숫자(±285 · 23도 · 670ms, 앞으로 720ms, 표지 -170도 980ms)는 원본 그대로다.
//   가운데 책을 누르면 앞으로 나와 표지가 열리고 펼친 책(openbook.js)이 된다. [‹ 서재] 나 Esc 로 책장에 돌아온다.
//   전체 화면에서는 아래 칸에 내 책이 모두 꽂혀 있다. 다른 트리의 책이면 그 트리로 가서 바로 펼친다.
const W1=1000,W2=620,H=520,one=t=>{const list=t.moments||t.items,m=list.find(x=>!x.out)||list[0];return {key:t.key||'',name:t.name||t.title||'',n:list.length,id:idOf(m),m}};
let pending='',big=false;      // 옮겨 가서 펼칠 책 · 전체 화면에서 골랐는지
export function draw(host,tree,o){
 const raw=TreePage.tree,meKey=tree.key||'',id=meKey||tree.title,full=o.mode==='full',phone=pocket(o.mode);
 // 남의 트리와 아직 심지 않은 트리는 그 책 한 권만 꽂는다.
 let vols=raw?.key&&raw.key===meKey&&raw.mine&&!raw.mix?Store.trees.filter(t=>t.key&&t.moments.length).map(one):[];
 if(o.books&&pc())vols=o.books.map((t,i)=>({...one(t),key:'s'+i}));      // 대문의 칸: 옆에 추천 책이 꽂혀 있다(디자인 v7.12)
 if(!vols.some(v=>v.key===meKey))vols=[one({...tree,name:tree.title}),...vols];
 const here=vols.findIndex(v=>v.key===meKey),tones=phone?['#a84f5d','#4265a8','#906b5a','#6f8a76','#58728e','#8c6d83','#a06d59','#68748c']:TONES;
 host.leave=()=>{host.obOn='';host.shSign='';host.obSign='';host.obPhoneSign='';host.shSel=undefined};
 if(pending){if(pending===meKey){host.obOn=id;if(big&&!full)setTimeout(()=>{if(TreePage.tree?.key===meKey)document.getElementById('seeBig').click()},60)}pending='';big=false}
 // 책장으로 돌아오면 그 책 앞에 선다.
 const back=()=>{const f=focused(host);host.obOn='';host.shSign='';TreePage.repaint();if(f)put(host.querySelector('.is-selected'))};
 if(host.obOn===id){if(phone)openbookPhone(host,tree,o,back,tones[tree.title.length%tones.length]);else openbook(host,tree,o,back,here);return}
 const sign=JSON.stringify([o.mode,id,vols,pc(),phone]);
 if(host.shSign===sign&&host.querySelector('.sh-stage')){host.shFit?.();return}
 const had=focused(host);host.shSign=sign;host.nook=host.esc=host.lit=null;
 const book=(v,i)=>'<article class="book-slot" data-index="'+i+'" role="button" aria-label="'+esc(v.name+' · '+T('momentsN',v.n))+'" style="--cover:'+tones[i%tones.length]+'"><div class="ground-shadow"></div><div class="book-model"><div class="book-core"><div class="back-cover"></div><div class="page-block"></div><div class="page-edge"></div><div class="spine"></div><div class="front-cover-hinge"><div class="cover-face"><div class="cover-gloss"></div><span class="cover-number" aria-hidden="true">VOLUME '+String(i+1).padStart(2,'0')+'</span>'+(v.m?'<span class="cover-art"><img src="'+esc(mediaSrc(v.m,true))+'" data-fb="'+esc(mediaPlaceholder(mediaKind(v.m)))+'" onerror="this.onerror=null;this.src=this.dataset.fb" alt="" loading="lazy" draggable="false"></span>':'')+'<i class="cover-rule"></i></div><div class="cover-inside">'+(phone?'<div class="inside-label"><b>'+esc(v.name)+'</b></div>':'')+'</div></div></div></div></article>';
 const row=full&&(vols.length>1||phone);
 mount(host,tree,{...o,from:0},'lb',()=>'<div class="lbRoom'+(row?' rows':'')+'"><div class="lbView"><div class="sh-stage">'+(pc()||phone?'<i class="ambient-orb"></i>':'')+'<button class="hot-zone hot-left" type="button" aria-label="'+esc(T('prevBook'))+'"></button><button class="hot-zone hot-right" type="button" aria-label="'+esc(T('nextBook'))+'"></button><section class="shelf-world"><div class="shelf-back"></div><div class="shelf-glow"></div><div class="shelf-plank"></div><div class="book-rail">'+vols.map(book).join('')+'</div></section></div></div><p class="lbName" aria-live="polite"></p>'
  +(row?'<div class="shRow">'+(pc()||phone?'<i class="shPot" aria-hidden="true"><svg viewBox="0 0 60 90"><path d="M30 60C28 40 14 34 10 16c16 2 21 14 21 26 1-16 8-28 20-32 1 18-9 28-19 34" fill="#8cbf78"/><path d="M15 56h30l-4 32H19Z" fill="#d98a63"/><rect x="12" y="52" width="36" height="9" rx="3" fill="#e79f78"/></svg></i>':'')+'<div class="shBooks">'+vols.map((v,i)=>'<button type="button" class="shSpine" data-v="'+i+'" aria-label="'+esc(v.name+' · '+T('momentsN',v.n))+'" style="--cover:'+tones[i%tones.length]+';--t:'+(pc()||phone?[100,114,90,108,96]:[108,120,100,114,104])[i%5]+'px;--w:'+(pc()||phone?38+Math.min(24,v.n):44+Math.min(20,v.n))+'px"><b>'+esc(v.name)+'</b><small>'+v.n+'</small></button>').join('')+'</div></div>':'')+'</div>',()=>{
  if(phone)host.classList.add('shelfPhone');
  const stage=host.querySelector('.sh-stage'),view=host.querySelector('.lbView'),rail=stage.querySelector('.book-rail'),els=[...rail.children],n=vols.length,reduced=calm();
  const st={mode:'SHELF',selected:host.shSel<n?host.shSel:here,busy:false,ptr:null,wheel:0};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),set=(el,...v)=>['--sx','--sy','--sz','--sr','--ss'].forEach((k,i)=>el.style.setProperty(k,v[i]+['px','px','px','deg',''][i]));
  function fit(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;const W=clamp(Math.round(H*w/h),W2,W1),s=Math.min(w/W,h/H)*(phone?1.34:1);stage.style.width=W+'px';stage.style.transform='translate(-50%,-50%) scale('+s.toFixed(4)+')';stage.style.setProperty('--sh',s.toFixed(4));if(phone)stage.style.setProperty('--edge',Math.max(0,(W*s-w)/2/s)+'px')}
  host.shFit=fit;fit();host._sh?.disconnect();host._sh=new ResizeObserver(fit);host._sh.observe(view);
  const offset=i=>{let d=i-st.selected;if(d>n/2)d-=n;if(d<-n/2)d+=n;return d};
  function layout(now){
   els.forEach((el,i)=>{const d=offset(i);el.classList.remove('side-left','side-right','hidden-side','far','is-selected','is-focused');
    if(!d){el.classList.add('is-selected');set(el,0,-24,70,0,1.03)}
    else if(d===-1){el.classList.add('side-left');set(el,-285,12,-85,23,.79)}
    else if(d===1){el.classList.add('side-right');set(el,285,12,-85,-23,.79)}
    else{el.classList.add('hidden-side');if(Math.abs(d)>2)el.classList.add('far');set(el,d<0?-510:510,28,-190,d<0?38:-38,.62)}
    el.tabIndex=d?-1:0;if(now)el.style.transition='none'});
   if(now)requestAnimationFrame(()=>els.forEach(e=>{e.style.transition=''}));
   host.shSel=st.selected;host.querySelector('.lbName').textContent=LT.list(vols[st.selected].name,T('momentsN',vols[st.selected].n));
   host.querySelectorAll('.shSpine').forEach((b,i)=>{b.setAttribute('aria-pressed',i===st.selected);if(i===st.selected){const r=b.parentNode;r.scrollTo({left:b.offsetLeft-r.clientWidth/2+b.offsetWidth/2,behavior:now||reduced?'auto':'smooth'})}})
  }
  function goTo(i){if(st.busy||st.mode!=='SHELF'||i===st.selected)return;const f=els.includes(host.getRootNode().activeElement);st.busy=true;st.selected=i;layout(false);if(f)put(els[i]);setTimeout(()=>{st.busy=false},reduced?20:670)}
  const rotate=d=>{if(n>1)goTo(((st.selected+d)%n+n)%n)};
  function open(direct=false){
   if(st.busy||st.mode!=='SHELF')return;st.busy=true;st.mode='OPENING';st.direct=direct;o.hold(true);put(els[st.selected]);
   const el=els[st.selected];host.querySelector('.lbRoom').classList.add('opening');stage.classList.add('focus-mode');el.classList.add('is-focused');els.forEach((x,i)=>{if(i!==st.selected)x.classList.add('hidden-side')});set(el,0,-30,150,-6,1.08);
   setTimeout(()=>{
    if(!el.isConnected){o.hold(false);return}set(el,118,-30,150,-1,.94);const t0=performance.now();
    const step=now=>{if(!el.isConnected){o.hold(false);return}const t=reduced?1:Math.min(1,(now-t0)/980);el.style.setProperty('--coverAngle',-170*(1-(1-t)**4)+'deg');if(t<1)requestAnimationFrame(step);else enter(vols[st.selected])};requestAnimationFrame(step)
   },reduced?1:720)
  }
  function enter(v){
   host.shSign='';host.shSel=undefined;o.hold(false,true);if(!host.clientWidth)return;      // 여는 사이에 화면을 떠났다
   if(v.key===meKey){host.obOn=id;TreePage.repaint();if(phone&&st.direct)globalThis.Pocket51?.shelfOpened();return}
   pending=v.key;big=full;LT.go('/tree?t='+encodeURIComponent(v.key),{wear:'shelf'})
  }
  const act=(i,direct=false)=>{if(i===st.selected)open(direct);else goTo(i)};
  const down=e=>{if(e.button||st.busy||st.mode!=='SHELF')return;st.ptr={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}};
  view.onpointerdown=e=>{if(!e.target.closest('button'))down(e)};
  view.onpointermove=e=>{const p=st.ptr;if(!p||p.id!==e.pointerId)return;const dx=e.clientX-p.x;if(!p.moved&&Math.abs(dx)>=10){p.moved=true;try{view.setPointerCapture(e.pointerId)}catch{}}if(p.moved)rail.style.transform='translateX('+clamp(dx*.32,-62,62)+'px)'};
  view.onpointerup=view.onpointercancel=e=>{const p=st.ptr;if(!p||p.id!==e.pointerId)return;st.ptr=null;rail.style.transform='';if(!p.moved)return;st.drag=Date.now();const dx=e.clientX-p.x;if(e.type==='pointerup'&&Math.abs(dx)>42)rotate(dx<0?1:-1)};
  els.forEach((el,i)=>{el.onclick=e=>{if(Date.now()-(st.drag||0)>120)act(i,e.isTrusted)};el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();act(i,e.isTrusted)}}});
  stage.querySelector('.hot-left').onclick=()=>rotate(-1);stage.querySelector('.hot-right').onclick=()=>rotate(1);stage.querySelectorAll('.hot-zone').forEach(b=>{b.hidden=n<2});
  view.addEventListener('wheel',e=>{if(n<2)return;e.preventDefault();const now=Date.now();if(now-st.wheel<520)return;st.wheel=now;rotate(e.deltaY>0||e.deltaX>0?1:-1)},{passive:false});
  host.querySelectorAll('.shSpine').forEach(b=>b.onclick=e=>act(+b.dataset.v,e.isTrusted));
  host.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();rotate(d)};
  layout(true);if(had)put(els[st.selected])
 })
}
