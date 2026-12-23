import {esc,mediaSrc,mediaKind,mediaPlaceholder} from '/v5/limone/views/kit.js';
import {mount} from './common.js';
import {calm,idOf,day,nameOf,show,focused,put,busyKeys,PLAY} from './leaf.js';
// #3063: 서재에서 연 책 — 펼친 두 쪽(디자인 v7.3 openbook.js). 쪽 넘김 숫자(.82초 · 43% 에서 92도)는 원본 그대로다.
//   왼쪽은 그 순간의 사진과 ▶, 오른쪽은 날짜 · 메모 · 이름. 전체 화면에서는 재생기가 왼쪽 쪽 안에 앉는다.
export const TONES=['#a84f5d','#4265a8','#906b5a','#5d7664','#58728e','#8c6d83','#a06d59','#5e6b82'];
const pic=m=>'<img src="'+esc(mediaSrc(m,true))+'" data-fb="'+esc(mediaPlaceholder(mediaKind(m)))+'" onerror="this.onerror=null;this.src=this.dataset.fb" alt="" draggable="false">';
const leftOf=m=>'<span class="obPic'+(m.vertical?' tall':'')+'">'+pic(m)+'<i class="obTri">'+PLAY+'</i></span>';
const rightOf=(m,i,n)=>'<small>'+esc([day(m.at),(i+1)+' / '+n].filter(Boolean).join(' · '))+'</small><p class="obMemo">'+esc(m.memo||m.label||'')+'</p>'+(m.memo||!m.label?'<span class="obVid">'+esc(nameOf(m,i))+'</span>':'');
export function openbook(host,tree,o,back,tone=0){
 const items=tree.items,n=items.length,full=o.mode==='full',sel=Math.max(0,Math.min(n-1,o.selected||0));
 const sign=JSON.stringify([tree.key||tree.title,o.mode,items.map(m=>[m.momentKey,m.memo,m.label])]);
 if(host.obSign===sign&&host.querySelector('.ob')){host.obGo(sel,o,!!items[sel].out);return}
 const had=focused(host);host.obSign=sign;host.nook=null;
 mount(host,tree,{...o,from:0},'lb',()=>'<div class="ob" style="--cover:'+TONES[tone%TONES.length]+'"><div class="obTop"><button type="button" class="obBack">‹ '+esc(T('studyRoom'))+'</button>'
  +(n>1?'<nav class="obNums" aria-label="'+esc(T('thisTree'))+'">'+items.map((m,i)=>'<button type="button" data-i="'+i+'" aria-label="'+esc((i+1)+' · '+nameOf(m,i))+'"><span>'+(i?i+1:'♥')+'</span></button>').join('')+'</nav>':'')+'</div>'
  +'<div class="obDesk"><div class="obBook"><div class="obPage left"><button type="button" class="obPlay"></button><span class="obSlot" hidden></span></div><div class="obPage right"><div class="obR"></div></div>'
  +'<div class="obSheet" aria-hidden="true"><div class="obFace front"></div><div class="obFace back"></div></div>'
  +(n>1?'<button type="button" class="obGo prev" aria-label="'+esc(T('previousPage'))+'">‹</button><button type="button" class="obGo next" aria-label="'+esc(T('nextPage'))+'">›</button>':'')+'</div></div></div>',()=>{
  const q=s=>host.querySelector(s),book=q('.obBook'),sheet=q('.obSheet'),play=q('.obPlay'),right=q('.obR'),slot=q('.obSlot');
  let at=sel,busy=0,opt=o;
  const seat=v=>{host.nook=v?slot:null;slot.hidden=!v;play.hidden=v};
  const marks=()=>{play.ariaLabel=T('play2')+' · '+nameOf(items[at],at);host.querySelectorAll('.obNums button').forEach((b,k)=>b.setAttribute('aria-pressed',k===at));
   const row=q('.obNums'),b=row?.children[at];if(b)row.scrollLeft=b.offsetLeft-row.clientWidth/2+b.offsetWidth/2;const a=q('.obGo.prev'),z=q('.obGo.next');if(a){const free=opt.nextOf?.(at,1)!=null;a.disabled=!free&&!at;z.disabled=!free&&at===n-1}};
  const paint=()=>{play.innerHTML=leftOf(items[at]);right.innerHTML=rightOf(items[at],at,n);marks()};
  function turn(to){
   if(to===at||to<0||to>=n)return;const fwd=to>at,was=at;at=to;clearTimeout(busy);sheet.className='obSheet';
   if(calm()||host.nook){paint();return}      // 영상이 앉아 있는 동안에는 그 위로 종이가 지나가지 않는다
   const f=sheet.querySelector('.front'),b=sheet.querySelector('.back'),r=i=>'<div class="obR">'+rightOf(items[i],i,n)+'</div>',l=i=>'<div class="obPlay">'+leftOf(items[i])+'</div>';
   if(fwd){f.innerHTML=r(was);b.innerHTML=l(to);right.innerHTML=rightOf(items[to],to,n)}else{f.innerHTML=l(was);b.innerHTML=r(to);play.innerHTML=leftOf(items[to])}
   marks();void sheet.offsetWidth;sheet.className='obSheet '+(fwd?'turn-next':'turn-prev');busy=setTimeout(()=>{sheet.className='obSheet';f.replaceChildren();b.replaceChildren();paint()},820)
  }
  // 쪽을 넘기면 틀던 영상은 멈추고, 지금 순간도 함께 옮겨 간다.
  const near=d=>opt.nextOf?.(at,d)??at+d;      // 고른 보는 순서
  const page=i=>{if(i<0||i>=n||i===at)return;seat(false);show(items[i])};
  play.onclick=()=>{if(full&&!items[at].out)seat(true);opt.onPick(at)};
  q('.obGo.prev')?.addEventListener('click',()=>page(near(-1)));q('.obGo.next')?.addEventListener('click',()=>page(near(1)));
  host.querySelectorAll('.obNums button').forEach(b=>b.onclick=()=>page(+b.dataset.i));
  let x0=null;book.onpointerdown=e=>{x0=e.button?null:e.clientX};book.onpointerup=e=>{if(x0===null)return;const dx=e.clientX-x0;x0=null;if(Math.abs(dx)>42){page(near(dx<0?1:-1));book.dataset.swiped='1';setTimeout(()=>delete book.dataset.swiped,80)}};
  book.addEventListener('click',e=>{if(book.dataset.swiped){e.stopPropagation();delete book.dataset.swiped}},true);
  host.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();page(near(d))};
  host.obGo=(i,o2,out)=>{opt=o2;if(out)seat(false);turn(i)};
  const leave=()=>{if(host.nook){seat(false);show(items[at])}back();return true};
  q('.obBack').onclick=leave;host.esc=leave;paint();if(had)put(play)
 })
}
