import {esc,photo} from '/v5/limone/views/kit.js';
import {mount,wide as pc,pocket,dragOrder} from './common.js';
import {calm,nameOf,show,focused,put,busyKeys,PLAY,STOP,PREV,NEXT} from './leaf.js';
// #3063: 5.1 의 LP(디자인 v7.3 lp.js · lpbig.js). 작은 화면은 판 받침, 전체 화면은 커버를 옆으로 넘겨 보는 것부터.
//   앞 · 다음은 넘기기만 한다. ▶ 나 가운데 커버를 눌러야 판이 돌고 영상이 나온다. 도는 것과 바늘은 진짜 재생기를 따른다(tree.js 의 --spin · --arm).
export const ARM=`<svg class="arm" viewBox="0 0 142 100" aria-hidden="true"><defs><linearGradient id="tube" x1="0" x2="1"><stop offset="0" stop-color="#8d8488"/><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#9c9297"/></linearGradient></defs><circle cx="118" cy="18" r="10.5" fill="#a95747"/><circle cx="118" cy="18" r="8.600" fill="#f6e7dc"/><circle cx="104" cy="91" r="2.600" fill="#9c4c3d"/><circle class="lamp" cx="104" cy="91" r="1.500"/><g class="swing" role="switch" tabindex="0" aria-checked="false"><path class="lpHit" d="M116 24V56Q115 66 107 80"/><path d="M118 4v10" stroke="url(#tube)" stroke-width="3"/><rect x="113.600" y="1" width="8.800" height="8" rx="2" fill="#3a3338"/><path d="M118 18V58Q118 66 115 72" fill="none" stroke="#5b4a4a55" stroke-width="2.800" transform="translate(1.800 1.800)"/><path d="M118 18V58Q118 66 115 72" fill="none" stroke="#d9cfd2" stroke-width="2.500" stroke-linecap="round"/><path d="M117.600 18V58Q117.600 66 114.700 71" fill="none" stroke="#fff" stroke-width=".8"/><g transform="rotate(22 115 72)"><rect x="112" y="70" width="6" height="10" rx="1.400" fill="#312b31"/><rect x="113.600" y="78.500" width="2.800" height="2.400" fill="#ffe143"/></g><circle cx="118" cy="18" r="4.600" fill="#fff9f4"/><circle cx="118" cy="18" r="2" fill="#c9bcb8"/></g><g class="lpVol" role="slider" tabindex="0" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100"><path class="lpHit" d="M136 58v28"/><path d="M130 58v28" stroke="#9c4c3d" stroke-width="3" stroke-linecap="round"/><path class="lpVolOn" d="M130 86v0" stroke="#ffe143" stroke-width="3" stroke-linecap="round"/><rect class="lpVolKnob" x="125" y="66" width="10" height="6" rx="2" fill="#f6e7dc" stroke="#9c4c3d" stroke-width=".7"/></g></svg>`;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wax='<div class="wax"></div>';
const keys='<div class="lpKeys"><button type="button" class="lpStep" data-d="-1">'+PREV+'</button><button type="button" class="lpMain">'+PLAY+'</button><button type="button" class="lpStep" data-d="1">'+NEXT+'</button></div>';
// ▶ 와 ❚❚: 틀던 것은 멈추고, 멈춘 것은 이어서, 아직이면 처음부터.
const toggle=start=>{if(TreePage.playing)TreePage.rest();else if(!TreePage.resume())start()};
function buttons(host,n,step,start){
 const main=host.querySelector('.lpMain'),steps=[...host.querySelectorAll('.lpStep')];
 steps.forEach(b=>{b.ariaLabel=T(+b.dataset.d<0?'previousMoment':'nextMoment');b.onclick=()=>step(+b.dataset.d)});main.onclick=()=>toggle(start);
 const full=pc()&&!!main.closest('.lpWide');
 if(full){
  steps[0].textContent='|◀';
  steps[1].textContent='▶|';
 }
 host.lit=(_,playing)=>{
  if(full)main.textContent=playing?'Ⅱ':'▶';
  else main.innerHTML=playing?STOP:PLAY;
  main.ariaLabel=T(playing?'pause':'play2');
  host.querySelector('.swing')?.setAttribute('aria-checked',String(!!playing));
 };
 return (at,free=false)=>steps.forEach(b=>{const off=!free&&(at+ +b.dataset.d<0||at+ +b.dataset.d>=n);if(off&&b===host.getRootNode().activeElement)put(main);b.disabled=off})
}
// #3181 바늘과 소리 단추(디자인 v7.4). 바늘을 끌어 판 위에 놓으면 재생, 판 밖으로 치우면 멈춤이다. 판의 바깥쪽 · 안쪽에 놓으면 그 구간의 앞쪽 · 뒤쪽부터 나온다.
//   자판: 바늘은 Enter · Space 로 내리고 올리며 ↓ 는 재생, ↑ 는 멈춤. 소리 단추는 화살표로 5씩.
const REST=7,EDGE=34,SPAN=14,ON=29;      // 쉬는 각도, 판의 바깥 가장자리, 안쪽까지의 폭, 이만큼 넘어오면 판 위(tree.css 의 --arm 과 같은 값)
export function arm(host,start,tie=null){
 const svg=host.querySelector('svg.arm'),swing=svg.querySelector('.swing'),vol=svg.querySelector('.lpVol'),knob=svg.querySelector('.lpVolKnob'),fill=svg.querySelector('.lpVolOn');
 const at=e=>{const m=svg.getScreenCTM();return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse()):{x:0,y:0}};
 const hold=(n,e,move,up)=>{e.preventDefault();e.stopPropagation();n.focus({preventScroll:true});try{n.setPointerCapture(e.pointerId)}catch{}
  n.onpointermove=move;n.onpointerup=n.onpointercancel=v=>{n.onpointermove=n.onpointerup=n.onpointercancel=null;up(v)}};
 const down=()=>{if(!TreePage.playing)toggle(start)},lift=()=>{if(TreePage.playing)TreePage.rest()};
 swing.setAttribute('aria-label',T('lpNeedle'));
 swing.onpointerdown=e=>{
  if(e.button)return;const turn=q=>Math.atan2(118-q.x,q.y-18)*180/Math.PI,from=turn(at(e)),groove=+getComputedStyle(svg).getPropertyValue('--groove')||0,base=TreePage.playing?EDGE+SPAN*groove:REST;let a=base,on=false;
  hold(swing,e,v=>{const d=turn(at(v))-from;if(!on&&Math.abs(d)<2)return;on=true;svg.classList.add('hand');a=clamp(base+d,0,EDGE+SPAN+2);svg.style.setProperty('--arm',a.toFixed(1)+'deg')},v=>{
   const free=()=>{svg.classList.remove('hand');svg.style.removeProperty('--arm')};
   if(v.type!=='pointerup'){free();return}
   if(!on){free();toggle(start);return}
   if(a<ON){lift();free();return}
   const f=clamp((a-EDGE)/SPAN,0,.8),go=()=>{const m=TreePage.now;if(m&&f>.04)TreePage.seek(m.start+((m.end>0?m.end:m.start+60)-m.start)*f)};
   const was=TreePage.playing;down();if(was){go();free();return}
   // 재생이 시작된 뒤에 놓은 자리로 옮긴다. 끝내 안 나오면 바늘을 제자리로 돌린다.
   let n=0;const wait=setInterval(()=>{const ok=TreePage.playing;if(!ok&&++n<50&&svg.isConnected)return;clearInterval(wait);if(ok)go();free()},120)
  })};
 swing.onkeydown=e=>{const k=e.key;if(!['Enter',' ','ArrowDown','ArrowUp'].includes(k))return;e.preventDefault();e.stopPropagation();if(e.repeat)return;k==='ArrowDown'?down():k==='ArrowUp'?lift():toggle(start)};
 vol.setAttribute('aria-label',T('volume'));
 const look=()=>{const v=Volume.now,y=86-28*v/100;knob.setAttribute('y',(y-3).toFixed(1));fill.setAttribute('d','M130 86V'+y.toFixed(1));vol.setAttribute('aria-valuenow',v);vol.setAttribute('aria-valuetext',v+'%')};
 const put=v=>{Volume.set(clamp(v,0,100));if(Volume.now>0)TreePage.hear?.()};
 vol.onpointerdown=e=>{if(e.button)return;const move=v=>put((86-at(v).y)/28*100);move(e);hold(vol,e,move,()=>{})};
 vol.onkeydown=e=>{const to={ArrowUp:Volume.now+5,ArrowRight:Volume.now+5,ArrowDown:Volume.now-5,ArrowLeft:Volume.now-5,PageUp:Volume.now+20,PageDown:Volume.now-20,Home:0,End:100}[e.key];if(to==null)return;e.preventDefault();e.stopPropagation();put(to)};
 const heard=()=>{if(svg.isConnected)look();else if(!tie)document.removeEventListener('ltvolume',heard)};if(tie)tie.on(document,'ltvolume',heard);else document.addEventListener('ltvolume',heard);look()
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
 const key=tree.key||tree.title,pk=pocket(o.mode),sign=JSON.stringify([key,tree.title,pk?'pk':o.mode,!!o.onOrder,tree.items.map(m=>[m.momentKey,m.id,m.label,pk?m.memo:0])]);
 host.leave=()=>{host.lpStop?.();host.lpSign='';host.lpSort=false};
 if(pk){phone(host,tree,o,sign);return}
 if(host.lpSign===sign&&host.querySelector('.lpKeys')){host.lpGo(o.selected||0,o,!!tree.items[o.selected||0]?.out);return}
 host.lpStop?.();
 const had=focused(host);host.lpSign=sign;host.nook=host.esc=null;
 (o.mode==='full'?wide:small)(host,tree,o,had)
}
// ---------- 휴대폰의 트리 화면(디자인 11판 lp.js): 판 받침 → 제목과 몇 번째 → 커버 플로우(한 칸 · 31도) ----------
function phone(host,tree,o,sign){
 const at=o.selected||0,was=host.lpSign===sign&&host.querySelector('.lpNow')?host.lpAt:undefined;host.lpOpt=o;if(was===at)return;
 const had=focused(host)&&!!host.getRootNode().activeElement.closest('.covers');host.lpStop?.();host.lpSign=sign;host.lpAt=at;host.lpSort=false;host.nook=host.esc=null;
 mount(host,tree,o,'lp',({tile,selected,rows,start,n})=>'<div class="deck"><div class="plate"><i></i><div class="disc">'+wax+tile(selected)+'<b></b></div><div class="shine"></div></div>'+ARM+'</div><div class="lpNow"><b>'+esc(rows[selected-start]?.label||'')+'</b><small>'+(selected+1)+' / '+n+'</small></div><div class="covers">'+rows.map((_,i)=>'<div class="cover">'+tile(start+i)+'</div>').join('')+'</div>',
 ({selected,start,rows,items,n})=>{
  const opt=()=>host.lpOpt,go=i=>opt().onPick(i),flip=i=>{if(TreePage.tree&&!TreePage.playing)show(items[i]);else go(i)};      // 넘기기만 한다. 판이나 커버를 눌러야 영상이 나온다
  const row=host.querySelector('.covers'),covers=[...row.children],r=rows.length,goal=selected-start,quick=calm,disc=host.querySelector('.disc'),plate=host.querySelector('.plate');
  host.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>go(+b.dataset.pick));
  // 다음 순간: 지금 LP 가 위로 날아가고 새 LP 가 아래에서 올라온다.
  if(was!==undefined&&items[was]&&!quick()){
   const old=disc.cloneNode(true),pic=old.querySelector('.node');pic.innerHTML=photo(items[was]);pic.tabIndex=-1;pic.removeAttribute('data-pick');old.setAttribute('aria-hidden','true');old.classList.add('old');disc.before(old);
   plate.classList.add('change');old.animate([{translate:'0 0',rotate:'0deg'},{translate:'0 -190%',rotate:'-16deg'}],{duration:510,easing:'cubic-bezier(.5,0,.8,.4)',fill:'forwards'}).onfinish=()=>old.remove();
   disc.animate([{translate:'0 200%'},{translate:'0 0'}],{duration:790,delay:200,easing:'cubic-bezier(.18,.78,.18,1)',fill:'backwards'}).onfinish=()=>plate.classList.remove('change')
  }
  arm(host,()=>go(selected));
  // 소리를 바꾸는 동안만 크기를 숫자로 보여 준다
  {const vol=host.querySelector('.lpVol'),word=document.createElementNS('http://www.w3.org/2000/svg','text');word.setAttribute('x','130');word.setAttribute('y','97');vol.append(word);let hush=0;const heard=()=>{if(!vol.isConnected){document.removeEventListener('ltvolume',heard);return}word.textContent=Volume.now;clearTimeout(hush);hush=setTimeout(()=>{word.textContent=''},1200)};document.addEventListener('ltvolume',heard)}
  host.lit=(_,playing)=>host.querySelector('.swing')?.setAttribute('aria-checked',String(!!playing));host.lit(false,TreePage.playing);
  let pos=goal,raf=0,moved=false,lock=0;host.lpStop=()=>cancelAnimationFrame(raf);
  const paint=()=>covers.forEach((el,i)=>{const d=i-pos,a=Math.abs(d),s=el.style;s.visibility=a>6.5?'hidden':'';s.transform='translateX('+(d*62+Math.sign(d)*Math.min(1,a)*14)+'%) translateZ('+-Math.min(6,a)*.4*el.offsetWidth+'px) rotateY('+-clamp(d,-2,2)*31+'deg) scale('+(1-Math.min(6,a)*.05)+')';s.zIndex=90-Math.round(a*9);s.opacity=a>4.5?Math.max(0,6-a):1});
  const slide=(to,ms=420)=>{const from=pos,t0=performance.now();cancelAnimationFrame(raf);const step=now=>{if(!row.isConnected)return;const t=Math.min(1,(now-t0)/(quick()?1:ms));pos=from+(to-from)*(1-(1-t)**4);paint();if(t<1)raf=requestAnimationFrame(step);else{opt().hold(false,true);if(to!==goal)flip(start+to)}};raf=requestAnimationFrame(step)};
  if(was!==undefined&&was>=start&&was<start+r){pos=was-start;paint();slide(goal,600)}else paint();
  host._ro?.disconnect();host._ro=new ResizeObserver(paint);host._ro.observe(row);
  // 커버를 꾹 눌렀다 끌면 순서가 바뀌고, 그냥 밀면 넘어간다
  dragOrder(row,'[data-pick]',{items,order:o.onOrder,hold:o.hold,press:true});
  row.onpointerdown=e=>{
   if(e.button||r<2||e.target.closest('.slip'))return;const x0=e.clientX,from=pos,one=covers[0].offsetWidth*.62;moved=false;
   const end=()=>{row.onpointermove=row.onpointerup=row.onpointercancel=null;if(moved)slide(clamp(Math.round(pos),0,r-1))};
   row.onpointermove=e=>{if(!e.buttons){end();return}const dx=e.clientX-x0;if(!moved){if(Math.abs(dx)<7)return;moved=true;cancelAnimationFrame(raf);opt().hold(true);try{row.setPointerCapture(e.pointerId)}catch{}}pos=clamp(from-dx/one,-.4,r-.6);paint()};
   row.onpointerup=row.onpointercancel=end
  };
  row.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
  row.addEventListener('wheel',e=>{e.preventDefault();const now=performance.now();if(now<lock||Math.abs(e.deltaY+e.deltaX)<8)return;lock=now+850;const to=clamp(Math.round(pos)+Math.sign(e.deltaY+e.deltaX),0,r-1);if(to!==Math.round(pos)){opt().hold(true);slide(to)}},{passive:false});
  // 판을 옆으로 밀면 앞뒤 순간
  const near=d=>{const to=opt().nextOf?.(selected,d)??selected+d;if(to>=0&&to<n)flip(to)};
  plate.style.touchAction='pan-y';let swiped=false;plate.addEventListener('click',e=>{if(swiped)e.stopPropagation()},true);
  plate.onpointerdown=e=>{if(e.button)return;const x0=e.clientX,up=ev=>{removeEventListener('pointerup',up,true);removeEventListener('pointercancel',up,true);const dx=ev.clientX-x0;if(ev.type!=='pointerup'||Math.abs(dx)<48)return;swiped=true;setTimeout(()=>{swiped=false},80);near(dx<0?1:-1)};addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true)};
  host.onkeydown=e=>arrows(e,near);if(had)put(covers[goal]?.querySelector('.node'))
 })}
// ---------- 작은 화면: 판 받침 ----------
function small(host,tree,o,had){
 host.lpSort=false;
 mount(host,tree,{...o,from:0},'lpd',({items,selected,mascot})=>'<div class="lpRoom"><div class="lpStand"><div class="deck"><div class="plate"><i></i><button type="button" class="disc">'+wax+'<span class="lpArt">'+photo(items[selected])+'</span><b></b></button></div>'+ARM+'<div class="stuck">'+mascot+'</div></div></div>'+keys+'<div class="lpRow"></div></div>',
 ({items,selected,n})=>{
  // 트리의 눕힌 화면에만 받침 크기를 맞춘다. 대문이나 모양 모음의 작은 판은 그대로다.
  host.classList.toggle('lpTree',host.getRootNode().host?.parentElement?.id==='treeShape');
  let at=selected,opt=o,fillRaf=0,stopped=false;const sign=host.lpSign,disc=host.querySelector('.disc'),plate=host.querySelector('.plate'),row=host.querySelector('.lpRow'),covers=new Array(n),start=()=>opt.onPick(at);
  host.lpStop=()=>{cancelAnimationFrame(fillRaf);fillRaf=0;stopped=true};
  const pick=(i,go)=>{if(i<0||i>=n)return;ensure(i);if(i!==at){if(TreePage.tree)show(items[i]);else opt.onPick(i)}else if(go)toggle(start)};      // 대문의 오늘의 트리에는 열린 트리가 없다
  const near=d=>opt.nextOf?.(at,d)??at+d,step=buttons(host,n,d=>pick(near(d)),start);
  const reel=flow(host,row,covers,at,{hold:opt.hold,pick,pitch:()=>Math.max(48,(covers[at]?.offsetWidth||covers.find(Boolean)?.offsetWidth||60)*.8),place(el,d){
   const a=Math.abs(d),w=el.offsetWidth||60;el.style.visibility=a>6.5||a*Math.max(48,w*.8)>row.clientWidth/2+w/2?'hidden':'';el.style.zIndex=90-Math.round(a*9);
   el.style.transform='translateX('+(d*Math.max(48,w*.8)+Math.sign(d)*Math.min(1,a)*w*.2)+'px) scale('+(1-Math.min(1,a)*.16)+')'}});
  const markCover=(c,i)=>{c.ariaLabel=(i+1)+' · '+nameOf(items[i],i);c.setAttribute('aria-pressed',String(i===at));c.tabIndex=i===at?0:-1};
  const marks=()=>{step(at,opt.nextOf?.(at,1)!=null);disc.ariaLabel=T('play2')+' · '+nameOf(items[at],at);covers.forEach((c,i)=>markCover(c,i))};
  const addCover=i=>{
   if(covers[i])return;const c=document.createElement('button');c.type='button';c.className='lpCov';c.dataset.i=String(i);c.innerHTML=photo(items[i]);c.onclick=()=>pick(i,true);
   let j=i+1;while(j<n&&!covers[j])j++;if(j<n)row.insertBefore(c,covers[j]);else row.append(c);
   covers[i]=c;markCover(c,i);return c
  };
  function ensure(i){if(i<0||i>=n)return;if(!covers[i]){addCover(i);reel.paint()}}
  const addInitial=()=>{
   const lo=Math.max(0,at-8),hi=Math.min(n-1,at+8);
   if(n<=120){for(let i=0;i<n;i++)addCover(i);return}
   for(let i=lo;i<=hi;i++)addCover(i);
   let a=lo-1,b=hi+1;
   const batch=()=>{
    fillRaf=0;if(stopped||host.lpSign!==sign||!row.isConnected)return;
    for(let k=0;k<24&&a>=0;k--)addCover(a--);
    for(let k=0;k<24&&b<n;k++)addCover(b++);
    reel.paint();
    if(a>=0||b<n)fillRaf=requestAnimationFrame(batch)
   };
   if(a>=0||b<n)fillRaf=requestAnimationFrame(batch)
  };
  addInitial();reel.paint();
  disc.onclick=()=>{if(disc.dataset.swiped)return;toggle(start)};
  // 판을 옆으로 밀면 앞뒤 순간
  plate.onpointerdown=e=>{if(e.button)return;const x0=e.clientX,up=ev=>{removeEventListener('pointerup',up,true);removeEventListener('pointercancel',up,true);const dx=ev.clientX-x0;if(ev.type!=='pointerup'||Math.abs(dx)<48)return;disc.dataset.swiped='1';setTimeout(()=>delete disc.dataset.swiped,80);pick(near(dx<0?1:-1))};addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true)};
  host.onkeydown=e=>arrows(e,d=>{const f=covers.includes(host.getRootNode().activeElement);pick(near(d));if(f)put(covers[at])});
  // 지금 판이 위로 날아가고 다음 판이 아래에서 올라온다.
  host.lpGo=(i,o2)=>{
   if(i<0||i>=n)return;opt=o2;ensure(i);if(i===at)return;const old=calm()?null:disc.cloneNode(true);at=i;disc.querySelector('.lpArt').innerHTML=photo(items[i]);marks();reel.slide(i);if(!old)return;
   plate.querySelector('.old')?.remove();old.classList.add('old');old.tabIndex=-1;old.setAttribute('aria-hidden','true');disc.before(old);plate.classList.add('change');
   old.animate([{translate:'0 0',rotate:'0deg'},{translate:'0 -190%',rotate:'-16deg'}],{duration:510,easing:'cubic-bezier(.5,0,.8,.4)',fill:'forwards'}).onfinish=()=>old.remove();
   disc.animate([{translate:'0 200%'},{translate:'0 0'}],{duration:790,delay:200,easing:'cubic-bezier(.18,.78,.18,1)',fill:'backwards'}).onfinish=()=>plate.classList.remove('change')
  };
  arm(host,start);marks();host.lit(false,TreePage.playing);if(had)put(host.querySelector('.lpMain'))
 })}
function arrows(e,step){const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();step(d)}
// ---------- 전체 화면: 커버 넘겨 보기 → 판 → 순서 바꾸기 ----------
function wide(host,tree,o,had){
 mount(host,tree,{...o,from:0},'lpd',({items,n})=>'<div class="lpWide"><div class="lpTop"><span class="lpSide"><button type="button" class="lpCoverGo">‹ '+esc(T('shpLpCovers'))+'</button>'+(o.onOrder&&n>1?'<button type="button" class="lpSortGo"></button>':'')+'</span><p class="lpHead" aria-live="polite"><small></small><b></b></p><span class="lpSide end"><button type="button" class="lpTone" aria-label="'+esc(T('shpLight'))+'">◐</button></span></div>'
  +'<div class="lpMid"><div class="lpFlow"></div>'
  +'<div class="lpDeck"><button type="button" class="lpDisc">'+wax+'<span class="lpArt"></span><b></b></button><div class="lpSeat"><button type="button" class="lpShow"></button><span class="lpSlot" hidden></span></div></div><div class="lpGrid"></div></div>'
  +keys+'<div class="lpDots"'+(n>24||n<2?' hidden':'')+'>'+(n<=24&&n>=2?items.map((_,i)=>'<button type="button" data-i="'+i+'" aria-label="'+esc(T('momentNo',i+1))+'"></button>').join(''):'')+'</div></div>',
 ({items,selected,n})=>{
  const q=s=>host.querySelector(s),box=q('.lpWide'),mid=q('.lpMid'),row=q('.lpFlow'),covers=new Array(n),slot=q('.lpSlot'),face=q('.lpShow'),disc=q('.lpDisc'),grid=q('.lpGrid'),sort=q('.lpSortGo');
  let at=selected,opt=o,deck=false,held=-1,size=200,fillRaf=0,stopped=false;const sign=host.lpSign;
  host.lpStop=()=>{cancelAnimationFrame(fillRaf);fillRaf=0;stopped=true};
  const start=()=>{turnTo(true);if(!items[at].out)seat(true);opt.onPick(at)};
  const seat=v=>{host.nook=v?slot:null;slot.hidden=!v;face.hidden=v};
  const pick=(i,go)=>{if(i<0||i>=n)return;ensure(i);if(i===at){if(go)start();return}seat(false);show(items[i])};
  const near=d=>opt.nextOf?.(at,d)??at+d,step=buttons(host,n,d=>pick(near(d)),start);  // 자리와 각도는 원본 그대로(330 짜리 커버에서 한 칸 205 · 깊이 128 · 31도), 칸에 맞춰 함께 줄인다.
  const measure=()=>{const w=mid.clientWidth,h=mid.clientHeight;size=pc()?Math.min(330,innerWidth*.31,innerHeight*.46):Math.max(96,Math.min(330,h*.8,w*(w<560?.6:.31)));box.style.setProperty('--cv',size.toFixed(1)+'px')};
  const reel=flow(host,row,covers,at,{hold:opt.hold,pick,pitch:()=>pc()?185:size*.62,place(el,d){
   const a=Math.abs(d),k=pc()?Math.min(1.25,innerHeight/760):size/330,s=el.style;if(!d||el===covers[0])measure();s.visibility=a>(size<130?2.6:3.6)?'hidden':'';if(pc())s.filter='saturate('+(1-Math.min(3,a)*.12)+') brightness('+(1-Math.min(3,a)*.08)+')';s.zIndex=20-Math.round(a*3);s.opacity=Math.max(.08,1-a*.23);
   s.transform='translate(-50%,-50%) translate3d('+(d*205*k).toFixed(1)+'px,'+(a*7).toFixed(1)+'px,'+(-a*128*k).toFixed(1)+'px) rotateY('+(-clamp(d,-2.4,2.4)*31).toFixed(1)+'deg) scale('+(1-Math.min(.28,a*.085)).toFixed(3)+')';el.classList.toggle('on',a<.48)}});
  const markCover=(c,i)=>{c.ariaLabel=(i+1)+' · '+nameOf(items[i],i);c.setAttribute('aria-pressed',String(i===at));c.tabIndex=i===at?0:-1};
  const addCover=i=>{
   if(covers[i])return;const c=document.createElement('button');c.type='button';c.className='lpCover';c.dataset.i=String(i);
   c.innerHTML='<i></i><span>'+photo(items[i],true).replace('<img ','<img loading="lazy" ')+'<b>'+esc(nameOf(items[i],i))+'</b></span>';
   c.onclick=()=>pick(i,true);
   let j=i+1;while(j<n&&!covers[j])j++;if(j<n)row.insertBefore(c,covers[j]);else row.append(c);
   covers[i]=c;markCover(c,i);return c
  };
  function ensure(i){if(i<0||i>=n)return;if(!covers[i]){addCover(i);reel.paint()}}
  const fill=()=>{
   const m=items[at];q('.lpHead small').textContent=host.lpSort?T(pc()?'shpSortHint':'shpSort'):LT.list(tree.title,(at+1)+' / '+n);q('.lpHead b').textContent=host.lpSort?T(pc()?'shpSort':'shpSortHint'):nameOf(m,at);
   step(at,opt.nextOf?.(at,1)!=null);covers.forEach((c,i)=>markCover(c,i));
   host.querySelectorAll('.lpDots button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===at)));
   disc.querySelector('.lpArt').innerHTML=photo(m);disc.ariaLabel=face.ariaLabel=T('play2')+' · '+nameOf(m,at);face.innerHTML=photo(m,true)+'<i>'+PLAY+'</i>';q('.lpSeat').classList.toggle('tall',!!m.vertical)
  };
  const addInitial=()=>{
   const lo=Math.max(0,at-8),hi=Math.min(n-1,at+8);
   if(n<=120){for(let i=0;i<n;i++)addCover(i);return}
   for(let i=lo;i<=hi;i++)addCover(i);
   let a=lo-1,b=hi+1;
   const batch=()=>{
    fillRaf=0;if(stopped||host.lpSign!==sign||!row.isConnected)return;
    for(let k=0;k<24&&a>=0;k--)addCover(a--);
    for(let k=0;k<24&&b<n;k++)addCover(b++);
    reel.paint();
    if(a>=0||b<n)fillRaf=requestAnimationFrame(batch)
   };
   if(a>=0||b<n)fillRaf=requestAnimationFrame(batch)
  };
  measure();addInitial();reel.paint();
  function modes(){
   box.classList.toggle('decked',deck&&!host.lpSort);box.classList.toggle('sorting',!!host.lpSort);row.inert=deck||!!host.lpSort;q('.lpDeck').inert=!deck||!!host.lpSort;grid.hidden=!host.lpSort;
   q('.lpCoverGo').hidden=!deck||!!host.lpSort;if(sort){sort.hidden=deck;sort.textContent=T(host.lpSort?'shpSortDone':'shpSort');sort.setAttribute('aria-pressed',!!host.lpSort)}q('.lpKeys').inert=!!host.lpSort;fill()
  }
  function turnTo(v){if(deck===v)return;const f=focused(host);deck=v;modes();if(v&&f)put(q('.lpMain'))}
  // [‹ 커버] · Esc: 판을 멈추고 커버로 돌아가 가운데 커버에 선다.
  const back=()=>{seat(false);turnTo(false);ensure(at);show(items[at]);put(covers[at]);return true};
  q('.lpCoverGo').onclick=back;disc.onclick=()=>toggle(start);face.onclick=start;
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
   if(i<0||i>=n)return;opt=o2;if(out)seat(false);ensure(i);if(i===at)return;const d=i>at?1:-1;at=i;fill();reel.slide(i);
   if(deck&&!calm())disc.animate([{translate:'0 '+d*160+'%',opacity:0},{translate:'0 0',opacity:1}],{duration:620,easing:'cubic-bezier(.18,.78,.18,1)'})
  };
  tone();if(host.lpSort)tiles();modes();reel.paint();host.lit(false,TreePage.playing);if(had&&!host.lpSort)put(covers[at])
 })}
