import {esc,photo} from '/v5/limone/views/kit.js';
import {mount} from './common.js';
import {calm,nameOf,show,focused,put,busyKeys,PLAY,STOP,PREV,NEXT} from './leaf.js';
// #3063: 5.1 의 LP(디자인 v7.3 lp.js · lpbig.js). 작은 화면은 판 받침, 전체 화면은 커버를 옆으로 넘겨 보는 것부터.
//   앞 · 다음은 넘기기만 한다. ▶ 나 가운데 커버를 눌러야 판이 돌고 영상이 나온다. 도는 것과 바늘은 진짜 재생기를 따른다(tree.js 의 --spin · --arm).
const ARM=`<svg class="arm" viewBox="0 0 142 100" aria-hidden="true"><defs><linearGradient id="tube" x1="0" x2="1"><stop offset="0" stop-color="#8d8488"/><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#9c9297"/></linearGradient></defs><circle cx="118" cy="18" r="10.5" fill="#a95747"/><circle cx="118" cy="18" r="8.600" fill="#f6e7dc"/><path d="M130 58v28" stroke="#9c4c3d" stroke-width="3" stroke-linecap="round"/><rect x="126.500" y="66" width="7" height="5" rx="1.500" fill="#f6e7dc"/><circle cx="104" cy="91" r="2.600" fill="#9c4c3d"/><circle class="lamp" cx="104" cy="91" r="1.500"/><g class="swing"><path d="M118 4v10" stroke="url(#tube)" stroke-width="3"/><rect x="113.600" y="1" width="8.800" height="8" rx="2" fill="#3a3338"/><path d="M118 18V58Q118 66 115 72" fill="none" stroke="#5b4a4a55" stroke-width="2.800" transform="translate(1.800 1.800)"/><path d="M118 18V58Q118 66 115 72" fill="none" stroke="#d9cfd2" stroke-width="2.500" stroke-linecap="round"/><path d="M117.600 18V58Q117.600 66 114.700 71" fill="none" stroke="#fff" stroke-width=".8"/><g transform="rotate(22 115 72)"><rect x="112" y="70" width="6" height="10" rx="1.400" fill="#312b31"/><rect x="113.600" y="78.500" width="2.800" height="2.400" fill="#ffe143"/></g><circle cx="118" cy="18" r="4.600" fill="#fff9f4"/><circle cx="118" cy="18" r="2" fill="#c9bcb8"/></g></svg>`;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wax='<div class="wax"></div>';
const keys='<div class="lpKeys"><button type="button" class="lpStep" data-d="-1">'+PREV+'</button><button type="button" class="lpMain">'+PLAY+'</button><button type="button" class="lpStep" data-d="1">'+NEXT+'</button></div>';
// ▶ 와 ❚❚: 틀던 것은 멈추고, 멈춘 것은 이어서, 아직이면 처음부터.
const toggle=start=>{if(TreePage.playing)TreePage.rest();else if(!TreePage.resume())start()};
function buttons(host,n,step,start){
 const main=host.querySelector('.lpMain'),steps=[...host.querySelectorAll('.lpStep')];
 steps.forEach(b=>{b.ariaLabel=T(+b.dataset.d<0?'previousMoment':'nextMoment');b.onclick=()=>step(+b.dataset.d)});main.onclick=()=>toggle(start);
 host.lit=(_,playing)=>{main.innerHTML=playing?STOP:PLAY;main.ariaLabel=T(playing?'pause':'play2')};
 return (at,free=false)=>steps.forEach(b=>{const off=!free&&(at+ +b.dataset.d<0||at+ +b.dataset.d>=n);if(off&&b===host.getRootNode().activeElement)put(main);b.disabled=off})
}
// 끌기 · 휠 · 글쇠로 넘기는 커버 줄. place(커버, 가운데에서 몇 칸) 가 자리를 정한다.
function flow(host,row,covers,at,{pitch,place,pick,hold}){
 let pos=at,raf=0,moved=false,lock=0;const n=covers.length;
 const paint=()=>covers.forEach((el,i)=>place(el,i-pos));
 const slide=(to,done)=>{cancelAnimationFrame(raf);const from=pos,t0=performance.now(),ms=calm()?1:460;const step=now=>{if(!row.isConnected)return;const t=Math.min(1,(now-t0)/ms);pos=from+(to-from)*(1-(1-t)**4);paint();if(t<1)raf=requestAnimationFrame(step);else done?.()};raf=requestAnimationFrame(step)};
 row.onpointerdown=e=>{
  if(e.button||n<2)return;const x0=e.clientX,from=pos;moved=false;
  row.onpointermove=e=>{const dx=e.clientX-x0;if(!moved){if(Math.abs(dx)<7)return;moved=true;cancelAnimationFrame(raf);hold(true);try{row.setPointerCapture(e.pointerId)}catch{}}pos=clamp(from-dx/pitch(),-.4,n-.6);paint()};
  row.onpointerup=row.onpointercancel=()=>{row.onpointermove=row.onpointerup=row.onpointercancel=null;if(!moved)return;setTimeout(()=>{moved=false},60);hold(false,true);const to=clamp(Math.round(pos),0,n-1);slide(to);pick(to,false)}
 };
 row.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
 row.addEventListener('wheel',e=>{const d=Math.sign(e.deltaY+e.deltaX),now=performance.now();if(!d||n<2)return;e.preventDefault();if(now<lock)return;lock=now+300;const to=clamp(Math.round(pos)+d,0,n-1);if(to!==Math.round(pos))pick(to,false)},{passive:false});
 host._ro?.disconnect();host._ro=new ResizeObserver(paint);host._ro.observe(row);paint();
 return {slide,paint}
}
export function draw(host,tree,o){
 const key=tree.key||tree.title,sign=JSON.stringify([key,tree.title,o.mode,!!o.onOrder,tree.items.map(m=>[m.momentKey,m.id,m.label])]);
 host.leave=()=>{host.lpSign='';host.lpSort=false};
 if(host.lpSign===sign&&host.querySelector('.lpKeys')){host.lpGo(o.selected||0,o,!!tree.items[o.selected||0]?.out);return}
 const had=focused(host);host.lpSign=sign;host.nook=host.esc=null;
 (o.mode==='full'?wide:small)(host,tree,o,had)
}
// ---------- 작은 화면: 판 받침 ----------
function small(host,tree,o,had){
 host.lpSort=false;
 mount(host,tree,{...o,from:0},'lpd',({items,selected,mascot})=>'<div class="lpRoom"><div class="lpStand"><div class="deck"><div class="plate"><i></i><button type="button" class="disc">'+wax+'<span class="lpArt">'+photo(items[selected])+'</span><b></b></button></div>'+ARM+'<div class="stuck">'+mascot+'</div></div></div>'+keys+'<div class="lpRow">'+items.map((m,i)=>'<button type="button" class="lpCov" data-i="'+i+'">'+photo(m)+'</button>').join('')+'</div></div>',
 ({items,selected,n})=>{
  let at=selected,opt=o;const disc=host.querySelector('.disc'),plate=host.querySelector('.plate'),row=host.querySelector('.lpRow'),covers=[...row.children],start=()=>opt.onPick(at);
  const pick=(i,go)=>{if(i<0||i>=n)return;if(i!==at){if(TreePage.tree)show(items[i]);else opt.onPick(i)}else if(go)toggle(start)};      // 대문의 오늘의 트리에는 열린 트리가 없다
  const near=d=>opt.nextOf?.(at,d)??at+d,step=buttons(host,n,d=>pick(near(d)),start);
  const reel=flow(host,row,covers,at,{hold:opt.hold,pick,pitch:()=>Math.max(48,covers[0].offsetWidth*.8),place(el,d){
   const a=Math.abs(d),w=el.offsetWidth||60;el.style.visibility=a>6.5||a*Math.max(48,w*.8)>row.clientWidth/2+w/2?'hidden':'';el.style.zIndex=90-Math.round(a*9);
   el.style.transform='translateX('+(d*Math.max(48,w*.8)+Math.sign(d)*Math.min(1,a)*w*.2)+'px) scale('+(1-Math.min(1,a)*.16)+')'}});
  const marks=()=>{step(at,opt.nextOf?.(at,1)!=null);disc.ariaLabel=T('play2')+' · '+nameOf(items[at],at);covers.forEach((c,i)=>{c.ariaLabel=(i+1)+' · '+nameOf(items[i],i);c.setAttribute('aria-pressed',i===at);c.tabIndex=i===at?0:-1})};
  covers.forEach((c,i)=>c.onclick=()=>pick(i,true));disc.onclick=()=>{if(disc.dataset.swiped)return;toggle(start)};
  // 판을 옆으로 밀면 앞뒤 순간
  plate.onpointerdown=e=>{if(e.button)return;const x0=e.clientX,up=ev=>{removeEventListener('pointerup',up,true);removeEventListener('pointercancel',up,true);const dx=ev.clientX-x0;if(ev.type!=='pointerup'||Math.abs(dx)<48)return;disc.dataset.swiped='1';setTimeout(()=>delete disc.dataset.swiped,80);pick(near(dx<0?1:-1))};addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true)};
  host.onkeydown=e=>arrows(e,d=>{const f=covers.includes(host.getRootNode().activeElement);pick(near(d));if(f)put(covers[at])});
  // 지금 판이 위로 날아가고 다음 판이 아래에서 올라온다.
  host.lpGo=(i,o2)=>{
   opt=o2;if(i===at)return;const old=calm()?null:disc.cloneNode(true);at=i;disc.querySelector('.lpArt').innerHTML=photo(items[i]);marks();reel.slide(i);if(!old)return;
   plate.querySelector('.old')?.remove();old.classList.add('old');old.tabIndex=-1;old.setAttribute('aria-hidden','true');disc.before(old);plate.classList.add('change');
   old.animate([{translate:'0 0',rotate:'0deg'},{translate:'0 -190%',rotate:'-16deg'}],{duration:510,easing:'cubic-bezier(.5,0,.8,.4)',fill:'forwards'}).onfinish=()=>old.remove();
   disc.animate([{translate:'0 200%'},{translate:'0 0'}],{duration:790,delay:200,easing:'cubic-bezier(.18,.78,.18,1)',fill:'backwards'}).onfinish=()=>plate.classList.remove('change')
  };
  marks();host.lit(false,TreePage.playing);if(had)put(host.querySelector('.lpMain'))
 })}
function arrows(e,step){const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();step(d)}
// ---------- 전체 화면: 커버 넘겨 보기 → 판 → 순서 바꾸기 ----------
function wide(host,tree,o,had){
 mount(host,tree,{...o,from:0},'lpd',({items,n})=>'<div class="lpWide"><div class="lpTop"><span class="lpSide"><button type="button" class="lpCoverGo">‹ '+esc(T('shpLpCovers'))+'</button>'+(o.onOrder&&n>1?'<button type="button" class="lpSortGo"></button>':'')+'</span><p class="lpHead" aria-live="polite"><small></small><b></b></p><span class="lpSide end"><button type="button" class="lpTone" aria-label="'+esc(T('shpLight'))+'">◐</button></span></div>'
  +'<div class="lpMid"><div class="lpFlow">'+items.map((m,i)=>'<button type="button" class="lpCover" data-i="'+i+'"><i></i><span>'+photo(m,true).replace('<img ','<img loading="lazy" ')+'<b>'+esc(nameOf(m,i))+'</b></span></button>').join('')+'</div>'
  +'<div class="lpDeck"><button type="button" class="lpDisc">'+wax+'<span class="lpArt"></span><b></b></button><div class="lpSeat"><button type="button" class="lpShow"></button><span class="lpSlot" hidden></span></div></div><div class="lpGrid"></div></div>'
  +keys+'<div class="lpDots"'+(n>24||n<2?' hidden':'')+'>'+items.map((_,i)=>'<button type="button" data-i="'+i+'" aria-label="'+esc(T('momentNo',i+1))+'"></button>').join('')+'</div></div>',
 ({items,selected,n})=>{
  const q=s=>host.querySelector(s),box=q('.lpWide'),mid=q('.lpMid'),row=q('.lpFlow'),covers=[...row.children],slot=q('.lpSlot'),face=q('.lpShow'),disc=q('.lpDisc'),grid=q('.lpGrid'),sort=q('.lpSortGo');
  let at=selected,opt=o,deck=false,held=-1,size=200;
  const start=()=>{turnTo(true);if(!items[at].out)seat(true);opt.onPick(at)};
  const seat=v=>{host.nook=v?slot:null;slot.hidden=!v;face.hidden=v};
  const pick=(i,go)=>{if(i<0||i>=n)return;if(i===at){if(go)start();return}seat(false);show(items[i])};
  const near=d=>opt.nextOf?.(at,d)??at+d,step=buttons(host,n,d=>pick(near(d)),start);  // 자리와 각도는 원본 그대로(330 짜리 커버에서 한 칸 205 · 깊이 128 · 31도), 칸에 맞춰 함께 줄인다.
  const measure=()=>{const w=mid.clientWidth,h=mid.clientHeight;size=Math.max(96,Math.min(330,h*.8,w*(w<560?.6:.31)));box.style.setProperty('--cv',size.toFixed(1)+'px')};
  const reel=flow(host,row,covers,at,{hold:opt.hold,pick,pitch:()=>size*.62,place(el,d){
   const a=Math.abs(d),k=size/330,s=el.style;if(!d||el===covers[0])measure();s.visibility=a>(size<130?2.6:3.6)?'hidden':'';s.zIndex=20-Math.round(a*3);s.opacity=Math.max(.08,1-a*.23);
   s.transform='translate(-50%,-50%) translate3d('+(d*205*k).toFixed(1)+'px,'+(a*7).toFixed(1)+'px,'+(-a*128*k).toFixed(1)+'px) rotateY('+(-clamp(d,-2.4,2.4)*31).toFixed(1)+'deg) scale('+(1-Math.min(.28,a*.085)).toFixed(3)+')';el.classList.toggle('on',a<.48)}});
  const fill=()=>{
   const m=items[at];q('.lpHead small').textContent=host.lpSort?T('shpSort'):LT.list(tree.title,(at+1)+' / '+n);q('.lpHead b').textContent=host.lpSort?T('shpSortHint'):nameOf(m,at);
   step(at,opt.nextOf?.(at,1)!=null);covers.forEach((c,i)=>{c.ariaLabel=(i+1)+' · '+nameOf(items[i],i);c.setAttribute('aria-pressed',i===at);c.tabIndex=i===at?0:-1});
   host.querySelectorAll('.lpDots button').forEach((b,i)=>b.setAttribute('aria-pressed',i===at));
   disc.querySelector('.lpArt').innerHTML=photo(m);disc.ariaLabel=face.ariaLabel=T('play2')+' · '+nameOf(m,at);face.innerHTML=photo(m,true)+'<i>'+PLAY+'</i>';q('.lpSeat').classList.toggle('tall',!!m.vertical)
  };
  function modes(){
   box.classList.toggle('decked',deck&&!host.lpSort);box.classList.toggle('sorting',!!host.lpSort);row.inert=deck||!!host.lpSort;q('.lpDeck').inert=!deck||!!host.lpSort;grid.hidden=!host.lpSort;
   q('.lpCoverGo').hidden=!deck||!!host.lpSort;if(sort){sort.hidden=deck;sort.textContent=T(host.lpSort?'shpSortDone':'shpSort');sort.setAttribute('aria-pressed',!!host.lpSort)}q('.lpKeys').inert=!!host.lpSort;fill()
  }
  function turnTo(v){if(deck===v)return;const f=focused(host);deck=v;modes();if(v&&f)put(q('.lpMain'))}
  // [‹ 커버] · Esc: 판을 멈추고 커버로 돌아가 가운데 커버에 선다.
  const back=()=>{seat(false);turnTo(false);show(items[at]);put(covers[at]);return true};
  q('.lpCoverGo').onclick=back;disc.onclick=()=>toggle(start);face.onclick=start;covers.forEach((c,i)=>c.onclick=()=>pick(i,true));
  host.querySelectorAll('.lpDots button').forEach(b=>b.onclick=()=>pick(+b.dataset.i));
  // 순서 바꾸기: 끌어서 다른 커버 위에 놓거나, 두 개를 차례로 누르거나, 글쇠 ← → 로 옮긴다.
  const trade=(a,b)=>{if(a===b||b<0||b>=n)return;const keys=items.map(m=>m.momentKey);[keys[a],keys[b]]=[keys[b],keys[a]];const top=grid.scrollTop;opt.onOrder(keys);const g=host.querySelector('.lpGrid');g.scrollTop=top;put(g.children[b])};
  const tiles=()=>{held=-1;grid.replaceChildren(...items.map((m,i)=>{const b=document.createElement('button');b.type='button';b.className='lpTile';b.dataset.i=i;b.ariaLabel=(i+1)+' · '+nameOf(m,i);b.innerHTML=photo(m)+'<em>'+(i+1)+'</em><b>'+esc(nameOf(m,i))+'</b>';
   b.onclick=()=>{if(held<0){held=i;b.setAttribute('aria-pressed',true)}else if(held===i){held=-1;b.setAttribute('aria-pressed',false)}else trade(held,i)};return b}))};
  const sorting=v=>{host.lpSort=v;if(v)tiles();modes();put(v?grid.children[at]:sort)};
  if(sort){sort.onclick=()=>sorting(!host.lpSort);swappable(grid,{grip:'.lpTile',card:'.lpTile',hold:v=>opt.hold(v),done:(a,b)=>trade(+a.dataset.i,+b.dataset.i)})}else host.lpSort=false;
  host.onkeydown=e=>arrows(e,d=>{
   if(host.lpSort){const t=e.target.closest?.('.lpTile');if(t)trade(+t.dataset.i,+t.dataset.i+d);return}
   const f=covers.includes(host.getRootNode().activeElement);pick(near(d));if(f)put(covers[at])});
  host.esc=()=>{if(host.lpSort)sorting(false);else if(deck)back();else return false;return true};
  const light=()=>readLocal('lpLight')!=='0',tone=()=>{box.classList.toggle('light',light());q('.lpTone').setAttribute('aria-pressed',light())};
  q('.lpTone').onclick=()=>{storeLocal('lpLight',light()?'0':'1');tone()};
  host.lpGo=(i,o2,out)=>{
   opt=o2;if(out)seat(false);if(i===at)return;const d=i>at?1:-1;at=i;fill();reel.slide(i);
   if(deck&&!calm())disc.animate([{translate:'0 '+d*160+'%',opacity:0},{translate:'0 0',opacity:1}],{duration:620,easing:'cubic-bezier(.18,.78,.18,1)'})
  };
  tone();if(host.lpSort)tiles();modes();reel.paint();host.lit(false,TreePage.playing);if(had&&!host.lpSort)put(covers[at])
 })}
