import {mount} from './common.js';
import {photo} from './kit.js';
// LP. 원본: 35_LP플레이어 (톤암 850ms · 5.6초에 한 바퀴 · 멈추면 그 각도에 선다) + 39_LP커버플로우 (한 칸 · 31도 · LP 가 날아가고 다음 LP 가 올라옴)
// 도는 것과 바늘의 자리는 진짜 재생기를 따른다: 트리 페이지가 --spin · --arm · --groove 를 준다(tree.js).
export function draw(host,tree,o){
 const was=host.lpOf===tree?host.lpAt:undefined;host.lpOf=tree;host.lpAt=o.selected;
 mount(host,tree,o,'lp',({tile,selected,mascot,rows,start})=>'<div class="deck"><div class="plate"><i></i><div class="disc"><div class="wax"></div>'+tile(selected)+'<b></b></div><div class="shine"></div></div><svg class="arm" viewBox="0 0 142 100" aria-hidden="true"><defs><linearGradient id="tube" x1="0" x2="1"><stop offset="0" stop-color="#8d8488"/><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#9c9297"/></linearGradient></defs><circle cx="118" cy="18" r="10.5" fill="#a95747"/><circle cx="118" cy="18" r="8.600" fill="#f6e7dc"/><path d="M130 58v28" stroke="#9c4c3d" stroke-width="3" stroke-linecap="round"/><rect x="126.500" y="66" width="7" height="5" rx="1.500" fill="#f6e7dc"/><circle cx="104" cy="91" r="2.600" fill="#9c4c3d"/><circle class="lamp" cx="104" cy="91" r="1.500"/><g class="swing"><path d="M118 4v10" stroke="url(#tube)" stroke-width="3"/><rect x="113.600" y="1" width="8.800" height="8" rx="2" fill="#3a3338"/><path d="M118 18V58Q118 66 115 72" fill="none" stroke="#5b4a4a55" stroke-width="2.800" transform="translate(1.800 1.800)"/><path d="M118 18V58Q118 66 115 72" fill="none" stroke="#d9cfd2" stroke-width="2.500" stroke-linecap="round"/><path d="M117.600 18V58Q117.600 66 114.700 71" fill="none" stroke="#fff" stroke-width=".8"/><g transform="rotate(22 115 72)"><rect x="112" y="70" width="6" height="10" rx="1.400" fill="#312b31"/><rect x="113.600" y="78.500" width="2.800" height="2.400" fill="#ffe143"/></g><circle cx="118" cy="18" r="4.600" fill="#fff9f4"/><circle cx="118" cy="18" r="2" fill="#c9bcb8"/></g></svg><div class="stuck">'+mascot+'</div></div><div class="covers">'+rows.map((_,i)=>'<div class="cover">'+tile(start+i)+'</div>').join('')+'</div>',
 ({selected,start,rows,items,move})=>{
  const row=host.querySelector('.covers'),covers=[...row.children],r=rows.length,goal=selected-start,quick=matchMedia('(prefers-reduced-motion:reduce)').matches;
  // 다음 순간: 지금 LP 가 위로 날아가고 새 LP 가 아래에서 올라온다.
  if(was!==undefined&&was!==selected&&items[was]&&!quick){
   const disc=host.querySelector('.disc'),old=disc.cloneNode(true);old.querySelector('.node').innerHTML=photo(items[was]);old.classList.add('old');disc.before(old);
   const box=disc.parentNode;box.classList.add('change');old.animate([{translate:'0 0',rotate:'0deg'},{translate:'0 -190%',rotate:'-16deg'}],{duration:510,easing:'cubic-bezier(.5,0,.8,.4)',fill:'forwards'}).onfinish=()=>old.remove();
   disc.animate([{translate:'0 200%'},{translate:'0 0'}],{duration:790,delay:200,easing:'cubic-bezier(.18,.78,.18,1)',fill:'backwards'}).onfinish=()=>box.classList.remove('change')
  }
  let pos=goal,raf=0,moved=false;
  const paint=()=>covers.forEach((el,i)=>{
   const d=i-pos,a=Math.abs(d),w=el.offsetWidth||1,shrink=1-Math.min(6,a)*.05,turn=Math.min(2,a)*31*Math.PI/180,flat=Math.cos(turn)*shrink;
   // #3029 후속: 좁은 칸에서는 표지가 겹쳐 너무 작아진다 — 앞 세 장만 두고 칸 사이를 44px 이상 벌려 누름 칸을 지킨다.
   const narrow=w<64,pitch=Math.max(w*.62,narrow?44:0),lean=w*.14,seen=a<(narrow?2.4:6.5),shift=narrow?-pitch*Math.min(Math.max(r-1,0),2)/2:0;
   el.style.visibility=seen?'':'hidden';
   el.style.transform='translateX('+(shift+d*pitch+Math.sign(d)*Math.min(1,a)*lean)+'px) translateZ('+-Math.min(6,a)*.4*w+'px) rotateY('+-Math.max(-2,Math.min(2,d))*31+'deg) scale('+shrink+')';
   el.style.zIndex=90-Math.round(a*9);el.style.opacity=a>4.5?Math.max(0,6-a):1;
   // 돌아선 만큼(cos) · 줄어든 만큼(scale) 작게 그려지는 몫까지 넓혀, 보이는 표지의 누름 칸이 44px 이상이 되게 한다.
   const needW=46/Math.max(.2,flat),needH=46/Math.max(.2,shrink);
   el.style.setProperty('--hitw',needW>w?Math.ceil(needW)+'px':'0px');el.style.setProperty('--hith',needH>w?Math.ceil(needH)+'px':'0px');
  });
  function slide(to,ms=420){const from=pos,t0=performance.now();cancelAnimationFrame(raf);const step=now=>{if(!row.isConnected)return;const t=Math.min(1,(now-t0)/(quick?1:ms));pos=from+(to-from)*(1-(1-t)**4);paint();if(t<1)raf=requestAnimationFrame(step);else{o.hold(false,true);if(to!==goal)move(start+to)}};raf=requestAnimationFrame(step)}
  if(was!==undefined&&was!==selected&&was>=start&&was<start+r){pos=was-start;paint();slide(goal,600)}else paint();
  host._ro=new ResizeObserver(paint);host._ro.observe(row);
  row.onpointerdown=e=>{
   if(e.button||r<2||e.target.closest('.slip'))return;const x0=e.clientX,from=pos,one=covers[0].offsetWidth*.62;moved=false;
   row.onpointermove=e=>{const dx=e.clientX-x0;if(!moved){if(Math.abs(dx)<7)return;moved=true;cancelAnimationFrame(raf);o.hold(true);try{row.setPointerCapture(e.pointerId)}catch{}}pos=Math.max(-.4,Math.min(r-.6,from-dx/one));paint()};
   row.onpointerup=row.onpointercancel=()=>{row.onpointermove=row.onpointerup=row.onpointercancel=null;if(moved)slide(Math.max(0,Math.min(r-1,Math.round(pos))))}
  };
  row.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
  let lock=0;row.addEventListener('wheel',e=>{e.preventDefault();const now=performance.now();if(now<lock||Math.abs(e.deltaY+e.deltaX)<8)return;lock=now+850;const to=Math.max(0,Math.min(r-1,Math.round(pos)+Math.sign(e.deltaY+e.deltaX)));if(to!==Math.round(pos)){o.hold(true);slide(to)}},{passive:false})
 })}
