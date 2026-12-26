// 확정 디자인 v7.12 의 LP(limone/views/lp.js · lpbig.js). 폭 761px 이상에서만 쓴다(shapes.js). 작은 판은 디자인 코드 그대로이고 재생 · 소리 · 자판을 5.1 에 이었다.
// 전체 보기는 5.1 의 커버 넘기기(../lp.js)를 디자인의 온 화면(pc-lpbig.css)으로 입힌다. 재생기는 트리 화면의 하나뿐이고 위에 아무것도 올리지 않는다.
import {mount,dragOrder} from '../common.js';
import {photo,lemon} from '/v5/limone/views/kit.js';
import {draw as wide,ARM,arm} from '../lp.js';
import {busyKeys,put} from '../leaf.js';
import {tied} from './keep.js';
// 소리 크기는 5.1 의 소리 막대(volume.js)와 같은 값을 쓴다.
const level=v=>{Volume.set(v);if(v>0)TreePage.hear?.()};
// LP. 원본: 35_LP플레이어 (톤암 850ms · 5.6초에 한 바퀴 · 멈추면 그 각도에 선다) + 39_LP커버플로우 (한 칸 · 31도 · LP 가 날아가고 다음 LP 가 올라옴)
// 도는 것과 바늘의 자리는 진짜 재생기를 따른다: 트리 페이지가 --spin · --arm · --groove 를 준다(tree.js).
const items0=t=>t.items.map(m=>[m.momentKey,m.id,m.label,m.memo]);
export function draw(host,tree,o){
 {const next=o.nextOf,n=tree.items.length;o={...o,nextOf:(i,d)=>next?.(i,d)??(i+d+n)%n}}      // 끝에서 넘기면 처음으로
 if(o.mode==='full'){
  host.lpTies?.drop();host.lpTies=null;const full=host.lpTies=tied();host.lpSmall=null;wide(host,tree,o);const prev=host.leave;host.leave=()=>{full.drop();host.lpTies=null;prev?.()};frame(host,tree,o,full);return}
 if(host.lpSign){host.lpStop?.();host.lpSign='';host.lpSort=false;host.nook=host.esc=host.lit=null}
 host.leave=()=>{host.lpTies?.drop();host.lpTies=null;host.lpSmall=null};
 const same=JSON.stringify([tree.key||tree.title,o.selected,!!o.onOrder,items0(tree)]);if(host.lpSmall?.sign===same&&host.querySelector('.lpGo')){Object.assign(host.lpSmall.o,o);host.lit?.(0,TreePage.playing);return}
 host.lpTies?.drop();host.lpTies=null;const ties=host.lpTies=tied();host.lpSmall={sign:same,o};
 const had=host.contains(host.getRootNode().activeElement)?host.getRootNode().activeElement:null,back=had?.matches('.lpGo')?'.lpGo':had?.matches('.swing,.lpVol')?'.'+had.classList[0]:had?.dataset.lp?'[data-lp="'+had.dataset.lp+'"]':had?.closest('.covers')?'.covers [aria-pressed=true]':'';
 const was=host.lpOf===tree?host.lpAt:undefined;{const k=tree.key||tree.name||'';if(host.lpKey!==k||host.lpPal==null){host.lpKey=k;host.lpPal=Math.floor(Math.random()*7)}}host.lpOf=tree;host.lpAt=o.selected;      // 7차(100번 5-2): 판 옆 리모네 친구는 열 때마다 랜덤(열린 동안은 그대로)
 mount(host,tree,o,'lp',({tile,selected,rows,start})=>'<div class="deck"><div class="plate"><i></i><div class="disc"><div class="wax"></div>'+tile(selected)+'<b></b></div><div class="shine"></div></div>'+ARM+'<div class="stuck">'+lemon(host.lpPal)+'</div></div>'+(host.closest('#samples')?'':'<div class="lpKeys"><button type="button" class="lpStep" data-lp="-1" aria-label="'+T('previousMoment')+'"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.500v14H6zM19 5v14L9 12z"/></svg></button><button type="button" class="lpGo lpMain" aria-label="'+T('play2')+'"></button><button type="button" class="lpStep" data-lp="1" aria-label="'+T('nextMoment')+'"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.500 5H18v14h-2.500zM5 5v14l10-7z"/></svg></button></div>')+'<div class="covers">'+rows.map((_,i)=>'<div class="cover">'+tile(start+i)+'</div>').join('')+'</div>',
 ({selected,start,rows,items,move})=>{
  const flip=i=>{if(o.nextOf&&typeof TreePage!=='undefined'&&TreePage.tree&&!TreePage.playing)TreePage.show(items[i].momentKey);else move(i)};      // 140번: 넘기기만. 영상은 재생을 눌러야 나온다
  const row=host.querySelector('.covers'),covers=[...row.children],r=rows.length,goal=selected-start,quick=matchMedia('(prefers-reduced-motion:reduce)').matches;
  // 다음 순간: 지금 LP 가 위로 날아가고 새 LP 가 아래에서 올라온다.
  if(was!==undefined&&was!==selected&&items[was]&&!quick){
   const disc=host.querySelector('.disc'),old=disc.cloneNode(true);old.querySelector('.node').innerHTML=photo(items[was]);old.classList.add('old');disc.before(old);
   const box=disc.parentNode;box.classList.add('change');old.animate([{translate:'0 0',rotate:'0deg'},{translate:'0 -190%',rotate:'-16deg'}],{duration:510,easing:'cubic-bezier(.5,0,.8,.4)',fill:'forwards'}).onfinish=()=>old.remove();
   disc.animate([{translate:'0 200%'},{translate:'0 0'}],{duration:790,delay:200,easing:'cubic-bezier(.18,.78,.18,1)',fill:'backwards'}).onfinish=()=>box.classList.remove('change')
  }
  // 30차(130번): 앞 · 재생/멈춤 · 다음. 판 가운데나 아래 커버를 눌러도 재생된다.
  let look;
  const go=host.querySelector('.lpGo');if(go){const P='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.500v15l13-7.500z"/></svg>',S='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';let last=null;
   look=()=>{if(!go.isConnected)return;const on=!!TreePage.playing;if(on!==last){last=on;go.innerHTML=on?S:P;go.ariaLabel=T(on?'pause':'play2')}};
   look();
   go.onclick=e=>{e.stopPropagation();if(TreePage.playing)TreePage.rest();else if(!TreePage.resume())o.onPick(selected)};
   host.querySelectorAll('[data-lp]').forEach(b=>{const to=o.nextOf?o.nextOf(selected,+b.dataset.lp):selected+ +b.dataset.lp;b.disabled=to<0||to>=items.length;b.onclick=e=>{e.stopPropagation();if(!b.disabled)flip(to)}})}
  const begin=()=>o.onPick(selected),vol=host.querySelector('.lpVol'),word=document.createElementNS('http://www.w3.org/2000/svg','text');
  // 소리를 바꾸는 동안에만 크기를 수로 보인다
  for(const [k,v] of [['x',130],['y',97],['text-anchor','middle'],['font-size',6.5],['font-weight',800],['fill','#9c4c3d']])word.setAttribute(k,v);vol.append(word);let hushed=0;
  const say=()=>{if(!vol.isConnected)return;word.textContent=Volume.now;clearTimeout(hushed);hushed=setTimeout(()=>{word.textContent=''},1200)};
  host.lit=(_,on)=>host.querySelector('.swing')?.setAttribute('aria-checked',String(!!on));
  const listen=active=>{
   arm(host,begin,active);
   active.on(document,'ltvolume',say);
   host.lit(0,TreePage.playing);
   if(look){
    look();
    active.every(250,look)
   }
  };
  // 오늘의 트리와 모양 모음은 각각 별도의 그림자 안에 있고, 트리는 떠날 때 직접 푼다.
  if(host.getRootNode().host?.matches('.growBox,.shrink'))ties.visible(host,listen);
  else listen(ties);
  host.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();const to=o.nextOf(selected,d);if(to>=0&&to<items.length)flip(to)};if(back)put(host.querySelector(back));
  let pos=goal,raf=0,moved=false;
  const paint=()=>covers.forEach((el,i)=>{const d=i-pos,a=Math.abs(d);el.style.visibility=a>6.5?'hidden':'';el.style.transform='translateX('+(d*62+Math.sign(d)*Math.min(1,a)*14)+'%) translateZ('+-Math.min(6,a)*.4*el.offsetWidth+'px) rotateY('+-Math.max(-2,Math.min(2,d))*31+'deg) scale('+(1-Math.min(6,a)*.05)+')';el.style.zIndex=90-Math.round(a*9);el.style.opacity=a>4.5?Math.max(0,6-a):1});
  function slide(to,ms=420){const from=pos,t0=performance.now();cancelAnimationFrame(raf);const step=now=>{if(!row.isConnected)return;const t=Math.min(1,(now-t0)/(quick?1:ms));pos=from+(to-from)*(1-(1-t)**4);paint();if(t<1)raf=requestAnimationFrame(step);else{o.hold(false,true);if(to!==goal)flip(start+to)}};raf=requestAnimationFrame(step)}
  if(was!==undefined&&was!==selected&&was>=start&&was<start+r){pos=was-start;paint();slide(goal,600)}else paint();
  host._ro=new ResizeObserver(paint);host._ro.observe(row);
  // 149번: 마우스로 끌면 순서가 바뀐다(손가락은 꾹 눌렀다 끌기). 넘기기는 누르기 · ‹ › · 휠 · 손가락으로 밀기
  if(!host.closest('#samples')&&!host.getRootNode().host?.closest?.('#samples'))dragOrder(row,'[data-pick]',{items,order:o.onOrder,hold:o.hold});
  row.onpointerdown=e=>{
   if(e.button||r<2||e.target.closest('.slip')||e.pointerType==='mouse'&&o.onOrder)return;const x0=e.clientX,from=pos,one=covers[0].offsetWidth*.62;moved=false;
   row.onpointermove=e=>{const dx=e.clientX-x0;if(!moved){if(Math.abs(dx)<7)return;moved=true;cancelAnimationFrame(raf);o.hold(true);try{row.setPointerCapture(e.pointerId)}catch{}}pos=Math.max(-.4,Math.min(r-.6,from-dx/one));paint()};
   row.onpointerup=row.onpointercancel=()=>{row.onpointermove=row.onpointerup=row.onpointercancel=null;if(moved)slide(Math.max(0,Math.min(r-1,Math.round(pos))))}
  };
  row.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
  // 7차(100번 5-2): 판 자체를 옆으로 밀면 앞뒤 순간(아래 커버를 고르는 것과 같다)
  const plate=host.querySelector('.plate');if(plate){let px=null;plate.style.touchAction='pan-y';
   plate.onpointerdown=e=>{if(e.button)return;px=e.clientX;const up=ev=>{removeEventListener('pointerup',up,true);removeEventListener('pointercancel',up,true);const dx=ev.type==='pointerup'&&px!=null?ev.clientX-px:0;px=null;if(Math.abs(dx)<48)return;const to=selected+(dx<0?1:-1);if(to>=0&&to<items.length)flip(to)};addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true)}}      // 다른 곳이 포인터를 잡아도 창에서 받는다
  let lock=0;row.addEventListener('wheel',e=>{e.preventDefault();const now=performance.now();if(now<lock||Math.abs(e.deltaY+e.deltaX)<8)return;lock=now+850;const to=Math.max(0,Math.min(r-1,Math.round(pos)+Math.sign(e.deltaY+e.deltaX)));if(to!==Math.round(pos)){o.hold(true);slide(to)}},{passive:false})
 })}
// ---------- 전체 보기: 온 화면 · 순간의 색으로 바뀌는 바탕 · 몇 번째인지 · 닫기 · 영상 크게 ----------
const el=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;if(tag==='button')n.type='button';n.textContent=text;return n},two=n=>String(n).padStart(2,'0');
function frame(host,tree,o,ties){
 const box=host.querySelector('.lpWide'),items=tree.items,at=o.selected||0,m=items[at];if(!box||!m)return;
 if(!box.querySelector('.lpBack')){
  const back=el('div','lpBack'),shut=el('button','lpClose','✕'),count=el('div','lpCount'),card=el('div','lpCard'),foot=el('div','lpFoot'),words=el('div',''),off=el('button','lpShut','×'),base=el('div','lpAside'),big=el('button','lpBigBtn',T('videoBig')),hush=el('button','lpBigBtn obSound');
  back.append(new Image());back.firstChild.alt='';shut.ariaLabel=off.ariaLabel=T('close');count.append(el('strong',''),el('span',''));words.append(el('small',''),el('strong',''));foot.append(words,off);card.hidden=true;
  const room=host.getRootNode().host?.parentNode,mark=()=>{if(room)room.dataset.lp=box.classList.contains('large')?'large':box.classList.contains('sorting')?'sorting':''};new MutationObserver(mark).observe(box,{attributes:true,attributeFilter:['class']});mark();
  const large=v=>{box.classList.toggle('large',v);card.hidden=!v;box.querySelector('.lpTop').inert=box.querySelector('.lpKeys').inert=base.inert=v;put(v?off:big)};host.lpLarge=large;
  card.append(foot,...[-1,1].map(d=>{const b=el('button','lpStep2',d<0?'‹':'›');b.ariaLabel=T(d<0?'previousMoment':'nextMoment');b.dataset.d=d;b.onclick=()=>host.lpTurn(d);return b}));card.onclick=e=>{if(e.target===card)large(false)};off.onclick=()=>large(false);
  big.onclick=()=>large(true);let was=100;const say=()=>{if(!hush.isConnected)return;hush.textContent=T(Volume.now?'mute':'soundOn')};hush.onclick=()=>{if(Volume.now){was=Volume.now;level(0)}else level(was)};ties.on(document,'ltvolume',say);
  base.append(hush,big);box.querySelector('.lpDeck').append(base);box.prepend(back);box.append(count,shut,card);say();
  shut.onclick=()=>document.getElementById('seeBig')?.click();
  const esc0=host.esc;host.esc=()=>{if(box.classList.contains('large')){large(false);return true}return esc0?.()};
  // 점은 작아서 줄 전체를 누름 칸으로 쓴다: 누른 자리에서 가장 가까운 점으로 간다.
  const dots=box.querySelector('.lpDots');dots.onclick=e=>{const r=[...dots.children].map(b=>{const q=b.getBoundingClientRect();return Math.abs(q.left+q.width/2-e.clientX)});if(r.length&&!e.target.closest('button'))dots.children[r.indexOf(Math.min(...r))].click()}
 }
 host.lpTurn=d=>{const to=o.nextOf?.(at,d)??at+d;if(to>=0&&to<items.length)o.onPick(to)};
 const src='https://i.ytimg.com/vi/'+String(m.id||'').replace(/[^\w-]/g,'')+'/mqdefault.jpg',img=box.querySelector('.lpBack img');if(/^[\w-]{11}$/.test(m.id||'')){if(img.src!==src)img.src=src}else img.removeAttribute('src');
 box.querySelector('.lpCount strong').textContent=two(at+1);box.querySelector('.lpCount span').textContent='/ '+two(items.length);
 box.querySelector('.lpFoot small').textContent=tree.title||'';box.querySelector('.lpFoot strong').textContent=m.label||m.videoTitle||T('nthMoment',at+1);
 box.querySelectorAll('.lpStep2').forEach(b=>{const to=o.nextOf?.(at,+b.dataset.d)??at+ +b.dataset.d;b.disabled=to<0||to>=items.length});
 if(!box.classList.contains('decked')&&box.classList.contains('large'))host.lpLarge(false)
}
