// 확정 디자인 v7.12 의 그림책(limone/views/book.js) 그대로. 폭 761px 이상과 휴대폰의 트리 화면에서 쓴다(shapes.js). 5.1 은 재생기의 자리 · 메모 저장 · 자판만 이었다.
import {esc,mediaSrc} from '/v5/limone/views/kit.js';
import {mount,dragOrder,pocket} from '../common.js';
import {memoDraft,memoMember,tied} from './keep.js';
import {busyKeys,put as focusOn} from '../leaf.js';
const {mood,tints,feelName}=Feel51,warm=m=>{const src=m&&mediaSrc(m,true);if(src)new Image().src=src};
// 책. 원본: 31_사람별기억책장 (setFlipProgress 264 · bindPageCorner 273) + 32 (표지를 끌어 펼침 684) + 59 (길게 눌러 빨리 229 · 돋보기 173)
// 종이는 세로 띠 열넷으로 휘며 손을 따라 넘어간다. 34% 를 넘기면 끝까지, 아니면 되돌아온다.
// 종이의 앞면은 지금 오른쪽 쪽, 뒷면은 다음 왼쪽 쪽과 폭 · 여백 · 글자까지 같다. 다 넘어가면 그 위에서 스며들듯 바뀐다.
const N=14;
// 141번: 그림책 표지는 캐릭터(서재의 표지는 썸네일). 친구마다 표지 색이 다르다 — LEMONS 차례
const COVER=['#ffe058','#ffafbf','#c9b8f7','#ffc078','#c2de82','#9fe0d4','#a9cdf5'];
// 4판(지시서 95-10): 아래 책 목록은 책등. 순간 하나 = 얇은 책 한 권(위에 작은 썸네일, 아래 번호). 펼친 쪽의 책은 올라와 있다.
const SPINE=[56,48,52,46,54,50,56,46,52,48];
// 4판(지시서 95-5): 표지 = 첫 순간 썸네일 + 아래 띠(이름 · 순간 수) + 책등의 강조색 줄. 왼쪽 면 = 그 순간의 내 메모(줄 공책, 위에 그 초), 오른쪽 면 = 썸네일 + 구간 + [▶ 이 순간].
// 메모가 없으면 빈 줄 공책에 연필 단추 하나. 친구는 왼쪽 면 구석의 작은 스티커 하나. 폰에서는 한 면씩, 밀어서 넘긴다.
const stamp=t=>cutTime(Math.max(0,Math.floor(t))),PEN='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1.2-4.3L16.6 4.3l3.1 3.1L8.3 18.8Z"/><path d="M14.5 6.4l3.1 3.1"/></svg>';
const memoLines=text=>String(text||'').split('\n').map(s=>s.trim()).filter(Boolean).slice(0,9);
export function draw(host,tree,o){
 memoMember();
 {const next=o.nextOf,n=tree.items.length;o={...o,nextOf:(i,d)=>next?.(i,d)??(i+d+n)%n}}const own=!!o.onAnniversary;      // own: 메모는 주인만 고친다
 host.leave=()=>{if(host.bookPad)return;host.bookSign='';host.nook=null;host.bookTies?.drop();host.bookTies=null;const room=host.getRootNode().host?.parentNode;if(room)room.dataset.lp=''};
 const sample=!!host.closest('#samples'),ph=pocket(o.mode)&&!sample,closed=!tree.opened&&!sample&&o.mode!=='full',classic=!!o.classic;      // classic: 홈 "한 그루, 여러 모습." 칸(95-12) — 3판의 노랑 표지와 색 책등
 // 같은 책이면 다시 짓지 않는다. 다른 순간으로 갔으면 그 쪽으로 한 장 넘긴다.
 const sign=JSON.stringify([tree.key,tree.title,o.mode,o.from,!!o.onLook,classic,ph,tree.items.map(m=>[m.momentKey,m.id,m.note,m.memo,m.label,ph?TreePage.find(m.momentKey)?.comments:0])]);
 if(host.bookGo&&host.bookSign===sign&&host.querySelector('.volume')){host.bookGo(o.selected||0);host.bookTell?.();return}
 // 재생기가 사진 자리에 앉아 있던 책을 다시 짓는다(메모 저장 · 책등 차례 바꾸기): 새로 지은 책에도 자리를 둔다. 두지 않으면 재생기가 전체 보기에서 숨은 왼쪽 칸으로 옮겨 가 소리만 난다.
 const sat=!ph&&o.mode==='full'&&!!host.nook&&host.bookIn===(tree.key||tree.title);
 host.bookSign=sign;host.bookGo=host.bookTell=null;host.nook=null;host.bookTies?.drop();host.bookTies=null;
 mount(host,tree,o,'book',({items,selected,tile,mascot,rows,start,n})=>{
 host.left=i=>{const m=items[i],lines=memoLines(m.memo),t0=(m.ticks||[]).find(k=>k.line===0)?.t??(m.whole?0:m.hit??m.start);
  return '<div class="pad"><b class="when">'+stamp(t0)+'</b>'+lines.map(l=>'<p>'+esc(l)+'</p>').join('')+(own&&!sample?'<button class="pen" data-pen aria-label="'+esc(T('note'))+'">'+PEN+'</button>':'')+'</div><i class="stick">'+mascot+'</i><small>'+(i*2+1)+'</small>'};
 host.right=i=>{const m=items[i];return tile(i,'',true)+'<div class="foot"><em>'+(m.whole?'':stamp(m.start)+' ~ '+stamp(m.end))+'</em><button class="go" data-go="'+i+'">▶ '+T('thisMoment')+'</button></div><small>'+(i*2+2)+'</small>'+(n>1?'<button class="turn">'+T('turnThePage')+'</button>':'')};
 if(o.mode==='full'){const day=ms=>{if(!ms)return '';const d=new Date(ms);return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0')},memoOf=host.left;
  host.left=i=>{const m=items[i],k=mood(m);return (m.vertical?'<div class="bkTall">':'')+'<div class="bkPhoto k'+i%3+(m.vertical?' tall':'')+'">'+tile(i,'',true)+'</div><div class="bkCap"><b>'+esc(m.label||T('nthMoment',i+1))+'</b><em>'+[day(m.at),m.whole?'':stamp(m.start)+' ~ '+stamp(m.end)].filter(Boolean).join(' · ')+'</em><span>'+(k<5?'<i style="--c:'+tints[k]+'">'+esc(Feel51.feelWord(m))+'</i>':'')+'<button class="go" data-go="'+i+'">▶ '+T('thisMoment')+'</button></span></div>'+(m.vertical?'</div>':'')+'<small>'+(i*2+1)+'</small>'};
  host.right=i=>{const to=o.nextOf&&!sample?o.nextOf(i,1):(i+1)%n,nx=items[to];return '<div class="bkNote">'+memoOf(i).replace(/<i class="stick">[^]*$/,'')+'</div>'+(n>1&&to!==i?'<p class="bkNext">'+esc(T('shpNextUp',{t:nx.label||T('nthMoment',to+1)}))+'</p>':'')+'<small>'+(i*2+2)+'</small>'+(n>1?'<button class="turn">'+T('turnThePage')+'</button>':'')}}
 // 휴대폰의 트리 화면은 디자인 11판처럼 스크랩북 한 장에 영상 · 속마음 · 댓글을 놓는다.
 if(ph){host.left=()=>'';host.right=i=>{const m=items[i],k=mood(m),can=TreePage.tree?.mine&&!TreePage.tree.mix,d=m.at?new Date(m.at):null,memo=String(m.memo||'').trim(),said=TreePage.find(m.momentKey)?.comments||0,flow=said||can,pad=memo||can?'<div class="scPad'+(memo?'':' none')+'" role="button" tabindex="0" data-mine="'+esc(m.momentKey)+'"><b>'+esc(m.whole?T('fromTheStart2'):stamp(m.start))+'</b><p>'+esc(memo||T('pt_write'))+'</p></div>':said?'':'<div class="scPad none" role="button" tabindex="0" data-say><p>'+esc(T('pt_firstTalk'))+'</p></div>';
  return '<div class="scr s'+i%3+(m.vertical?' up':'')+(pad?'':' bare')+(flow?'':' mute')+'"><div class="scTop"><div class="scPhoto"><i class="tp a"></i><i class="tp b"></i>'+tile(i,'',true).replace('aria-pressed="false"','aria-pressed="true"')+'</div><div class="scSide">'+(d?'<b class="scDay"><small>'+d.getFullYear()+'</small>'+(d.getMonth()+1)+'.'+d.getDate()+'</b>':'')+(k<5?'<i class="scFeel" style="--c:'+tints[k]+'">'+esc(Feel51.feelWord(m))+'</i>':'')+'<svg class="scDoo" viewBox="0 0 60 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M30 26C18 17 15 11 19 7c4-4 9-1 11 4 2-5 7-8 11-4 4 4 1 10-11 19Z"/><path d="M18 52l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z"/><path d="M44 82c-6 0-6 8 0 8s6-8 0-8M44 90v14M44 98c4-5 8-5 9-3"/></svg></div></div>'+(pad||'<p class="scCap">'+esc(m.label||'')+'</p>')+'<i class="scFeed" data-feed></i>'+(n>1?'<button class="turn scCurl" aria-label="'+esc(T('turnThePage'))+'"></button>':'')+'<small class="scNo">'+(i+1)+'</small></div>'}}
 return '<div class="volume'+(closed?' closed':'')+'"><div class="left">'+host.left(selected)+'</div><div class="right">'+host.right(selected)+'</div><section class="sheet" hidden></section>'+(closed?'<button class="jacket classic" style="--cov:'+COVER[Number(tree.characterId)||0]+'" aria-label="'+T('openTheBook')+'">'+'<span class="outer">'+mascot+'<b>'+esc(tree.title)+'</b><small>'+T('momentsN',items.length)+'</small></span>'+'<span class="inner"></span></button>':'')+'</div>'+(classic?'<div class="books">'+rows.map((_,i)=>'<button data-pick="'+(start+i)+'" aria-pressed="'+(start+i===selected)+'" style="--h:'+(i*49%360)+'">'+(start+i+1)+'</button>').join('')+'</div>':'<div class="books spines">'+rows.map((m,i)=>'<button data-pick="'+(start+i)+'" aria-pressed="'+(start+i===selected)+'" aria-label="'+T('momentNo',start+i+1)+'" style="--h:'+(i*49%360)+';--tall:'+SPINE[i%10]+'px"><i style="background-image:url(&quot;'+esc(String(mediaSrc(m,false)||'').replace(/["\\()]/g,encodeURIComponent))+'&quot;)"></i><b>'+(start+i+1)+'</b></button>').join('')+'</div>')+(!classic&&!sample&&typeof MemoPages!=='undefined'&&items.some(m=>m.memo)?'<div class="reads"><button data-read="flow">'+esc((Lang.now==='ko'?'속마음만 읽기':T('memoOnly')))+'</button></div>':'')+'<i class="lens" hidden></i>'
},({move,selected,n,items})=>{
 host.querySelectorAll('[data-read]').forEach(b=>b.onclick=e=>{e.stopPropagation();MemoPages.open(b.dataset.read)});
 host.classList.toggle('ph11',ph);
 const flipTo=o.mode==='full'&&!sample&&typeof TreePage!=='undefined'?i=>{if(live){live=false;sit(true);o.onPick(i)}else TreePage.show(items[i].momentKey)}:i=>{if(TreePage.tree)TreePage.show(items[i].momentKey);else move(i)};if(o.mode==='full'&&!sample)host.querySelectorAll('.books [data-pick]').forEach(b=>b.onclick=()=>flipTo(+b.dataset.pick));
 const ties=host.bookTies=tied(),vol=host.querySelector('.volume'),L=vol.querySelector('.left'),R=vol.querySelector('.right'),sheet=vol.querySelector('.sheet'),quick=matchMedia('(prefers-reduced-motion:reduce)').matches;
 if(ph)sheet.inert=true;let live=false,at=selected,base=selected,dir=0,to=0,p=0,moved=false,next=0,fast=false,strips=[],wide=0,last=0;
 const ahead=()=>{for(const d of [1,-1,2])if(n>1)warm(items[(at+d+n*2)%n])};ahead();
 const ease={soft:t=>1-(1-t)**4,even:t=>t*t*(3-2*t)};
 const run=(from,goal,ms,f,done,e=ease.even)=>{const t0=performance.now(),step=now=>{if(!vol.isConnected)return;const t=Math.min(1,(now-t0)/(quick?1:ms));f(from+(goal-from)*e(t));if(t<1)requestAnimationFrame(step);else done()};requestAnimationFrame(step)};


 // ---------- 재생기(5.1): 트리 화면의 하나를 사진 자리에 앉힌다. 기울이지 않고, 200px 보다 작게 두지 않고, 위에 아무것도 올리지 않는다 ----------
 const canvas=host.querySelector('.canvas'),seat=document.createElement('div'),slot=document.createElement('div'),tools=document.createElement('div'),dim=document.createElement('button');
 seat.className='bkSeat';slot.className='bkSlot';tools.className='bkTools';dim.className='bkDim';dim.type='button';dim.hidden=seat.hidden=true;dim.ariaLabel=T('close');
 const grow=document.createElement('button'),vox=document.createElement('button');grow.type=vox.type='button';seat.append(tools,slot);tools.append(vox,grow);canvas.append(dim,seat);      // vox: 소리 단추. 이름을 hush 로 두면 돋보기가 쓰는 전역 hush(누름 한 번 삼키기, sort.js)를 가린다
 const place=()=>{if(seat.hidden)return;const im=L.querySelector('.bkPhoto .node');if(!im)return;let x=im.offsetWidth/2,y=im.offsetHeight/2;for(let e=im;e&&e!==canvas;e=e.offsetParent){x+=e.offsetLeft;y+=e.offsetTop}
  const up=im.offsetHeight>im.offsetWidth,w=Math.max(up?200:300,im.offsetWidth),h=up?Math.max(200,im.offsetHeight):Math.max(200,w*9/16);seat.style.cssText='left:'+Math.max(4,x-w/2).toFixed(1)+'px;top:'+Math.max(30,y-h/2).toFixed(1)+'px;width:'+w+'px;height:'+h+'px'};
 const large=v=>{const room=host.getRootNode().host?.parentNode;if(room)room.dataset.lp=v?'large':'';seat.classList.toggle('large',v);if(v){const h=Math.min(canvas.clientHeight-74,(canvas.clientWidth-60)*9/16);seat.style.setProperty('--big',Math.round(h)+'px')}dim.hidden=!v;grow.textContent=T(v?'close':'bookBig')};
 // 볼 수 없는 영상의 쪽에서는 자리만 숨긴다(자리는 남긴다): 다음 순간으로 넘어가 이어 틀 때 숨은 왼쪽 칸이 아니라 여기서 튼다.
 function sit(v){if(ph||o.mode!=='full'||sample)return;const show=v&&!items[at]?.out;seat.hidden=!show;host.nook=v?slot:null;if(show)place();else large(false)}
 const leaveSeat=()=>{if(host.nook&&!seat.hidden){live=TreePage.playing;TreePage.rest();seat.hidden=true}};
 // 57-2: 큰 메모장이 이 자리를 덮는 동안에는 멈춰 두고, 닫으면 덮기 전의 순간과 위치에서 사진 자리로 돌아와 이어 튼다.
 const padCover=()=>{if(host.bookPad)return;host.bookPad=true;host.padWas=TreePage.playing;host.padAt=TreePage.time;host.padKey=TreePage.now?.momentKey||items[at]?.momentKey;if(host.padWas)TreePage.rest();seat.hidden=true;large(false)};
 const padRestore=()=>{if(!host.bookPad)return;host.bookPad=false;const was=host.padWas;host.padWas=false;const key=TreePage.now?.momentKey||items[at]?.momentKey,c=items.find(x=>x.momentKey===key)||items[at];if(!c||c.out||!seat.isConnected)return;seat.hidden=false;host.nook=slot;live=was;place();if(was)TreePage.playAt(key,key===host.padKey?host.padAt:null)};
 host.padCover=ph?null:padCover;host.padRestore=ph?null:padRestore;if(host.padWas===undefined)host.padWas=false;
 const start=i=>{if(o.mode==='full')sit(!items[i]?.out);o.onPick(i)};      // 볼 수 없는 영상을 눌렀으면 전처럼 자리를 두지 않는다(가운데 창이 알려 준다)
 if(o.mode==='full'&&!sample)host.querySelectorAll('.bkPhoto .node,.scPhoto .node').forEach(b=>b.onclick=null);
 // 소리 단추: 소리 크기가 0 이거나 소리 없이 도는 중(저절로 시작한 재생)이면 [소리 켜기]
 const silent=()=>!Volume.now||!!TreePage.quiet,tell=()=>{if(!seat.isConnected){document.removeEventListener('ltvolume',tell);return}vox.textContent=T(silent()?'soundOn':'mute')};let loud=100;
 vox.onclick=()=>{if(silent()){if(!Volume.now)Volume.set(loud);TreePage.hear?.();tell()}else{loud=Volume.now;Volume.set(0)}};ties.on(document,'ltvolume',tell);tell();large(false);host.bookTell=tell;
 grow.onclick=()=>large(!seat.classList.contains('large'));dim.onclick=()=>large(false);host.esc=()=>{if(!seat.classList.contains('large'))return false;large(false);return true};
 host._seat?.disconnect();host._seat=new ResizeObserver(place);host._seat.observe(canvas);
 // 재생기는 보이는 자리에서만 돈다. 트리가 재생기를 켜거나 끌 때마다(host.lit) · 밖에서 다른 순간으로 올 때마다 맞춘다:
 //   책장이 넘어가는 동안 새 순간이 틀어지면 멈춰 두었다가 책장이 놓인 뒤 자리를 보이고 이어 튼다(live). 볼 수 없는 영상이면 자리만 숨기고, 틀지 않고 넘겼으면 자리를 거둔다.
 const on=()=>!!document.getElementById('treeShape')?.classList.contains('playing');
 const settle=()=>queueMicrotask(()=>{
  if(host.bookPad||!host.nook||!vol.isConnected)return;const here=on()&&!!slot.firstElementChild;      // here: 재생기가 이 자리에서 켜져 있다(가운데 창으로 옮겨 가 도는 것이 아니다)
  if(!sheet.hidden){if(here&&seat.hidden){live=true;TreePage.rest()}return}
  if(here){if(seat.hidden&&!items[at]?.out){seat.hidden=false;place()}}else if(on()||items[at]?.out||TreePage.now?.out)seat.hidden=true;else if(!live)sit(false)
 });
 host.lit=()=>{queueMicrotask(tell);settle()};if(sat)sit(true);
 // 들어오면 그 자리에서 바로 돈다 — 저절로 시작하는 재생이라 소리 없이(앞서 소리를 켰어도). 움직임 줄이기 · 데이터 절약에서는 누를 때까지 기다린다.
 if(!ph&&o.mode==='full'&&!sample&&TreePage.tree){const key=tree.key||tree.title;if(host.bookIn!==key){host.bookIn=key;const saver=quick||navigator.connection?.saveData||matchMedia('(prefers-reduced-data: reduce)').matches;if(!saver)setTimeout(()=>{if(vol.isConnected&&!host.bookPad&&sheet.hidden&&!host.nook&&!TreePage.playing&&!items[at]?.out){sit(true);TreePage.play(items[at].momentKey)}},420)}}else host.bookIn='';      // 12판: 그림책은 소리를 켠 채로 시작한다(사람이 꺼 뒀으면 꺼진 채)
 // 연필: 종이 위에서 바로 고친다. 바깥을 누르면 남고 Esc 는 그만둔다.
 function write(pad){
  const m=items[at];
  const draft=memoDraft(m.momentKey,tree.title,text=>paper(m,text));
  if(!draft)return;
  const t=document.createElement('textarea');
  t.className='bkWrite';
  t.maxLength=2000;
  t.value=draft.text;
  t.ariaLabel=T('note');
  pad.append(t);
  pad.classList.add('writing');
  o.hold(true);
  t.focus();
  t.setSelectionRange(t.value.length,t.value.length);
  const done=save=>{
   t.onblur=t.onkeydown=null;
   const text=t.value.trim();
   t.remove();
   pad.classList.remove('writing');
   o.hold(false);
   void draft.finish(save?text:null)
  };
  t.onblur=()=>done(true);t.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();done(false)}};t.onpointerdown=e=>e.stopPropagation()
 }
 // 다시 쓴 면에 있던 초점은 [한 장 넘기기]로 옮겨 둔다.
 let kept=false;const inside=()=>{const a=host.getRootNode().activeElement;kept||=!!a&&(L.contains(a)||R.contains(a))},refocus=()=>{if(kept)focusOn(R.querySelector('.turn')||L.querySelector('[data-go]')||R.querySelector('[data-go]')||R.querySelector('.scPhoto .node'));kept=false};
 // 글줄만 바꿔 누른 단추와 초점을 그대로 둔다. 다른 순간이나 새로 지은 책에는 손대지 않는다.
 function paper(m,text){
  m.memo=text;
  if(!vol.isConnected||items[at]!==m)return;
  const pen=vol.querySelector('.pad [data-pen]');
  if(!pen)return;
  pen.parentNode.querySelectorAll('p').forEach(p=>p.remove());
  for(const line of memoLines(text)){
   const p=document.createElement('p');
   p.textContent=line;
   pen.before(p)
  }
 }
 host.onkeydown=e=>{if(ph&&['Enter',' '].includes(e.key)&&e.target.closest('[data-mine],[data-say]')){e.preventDefault();e.stopPropagation();e.target.closest('[data-mine],[data-say]').click();return}const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey||vol.classList.contains('closed')&&!e.shiftKey)return;e.preventDefault();e.stopPropagation();
  const spine=e.target.closest?.('.books [data-pick]');      // 책등에서 Shift + ← → 는 차례를 옮긴다
  if(e.shiftKey&&spine&&o.onOrder){const i=+spine.dataset.pick,j=i+d;if(j<0||j>=n)return;const keys=items.map(m=>m.momentKey);[keys[i],keys[j]]=[keys[j],keys[i]];o.onOrder(keys);focusOn(host.querySelector('.books [data-pick="'+j+'"]'));return}
  if(!vol.classList.contains('closed'))turn(d)};

 // ---------- 종이 한 장 ----------
 function put(v){
  p=v;const q=dir>0?p:1-p,arch=Math.sin(Math.PI*q),sw=wide/N;let x=0,z=0;
  strips.forEach((s,i)=>{
   const u=(i+.5)/N,wave=Math.sin(Math.PI*u),phi=-(Math.PI*q+dir*arch*.52*wave);
   s.style.transform='translate3d('+x.toFixed(2)+'px,'+(-arch*7*q).toFixed(2)+'px,'+z.toFixed(2)+'px) rotateY('+(phi*180/Math.PI).toFixed(2)+'deg)';
   s.style.setProperty('--dark',(arch*.15*Math.abs(Math.sin(phi))).toFixed(3));x+=sw*Math.cos(phi);z-=sw*Math.sin(phi)
  });
  vol.style.setProperty('--fall',arch.toFixed(3))
 }
 const clean=s=>s.replace(/ data-(pick|slip)="[^"]*"/g,'');
 function begin(d,goal=hop(d)){
  inside();
  // 두 쪽의 폭과 여백을 잰 그대로 종이에 옮긴다.
  dir=d;to=goal;if(o.mode==='full'&&!sample&&typeof TreePage!=='undefined'){if(ph){live=live||TreePage.playing;TreePage.rest()}else leaveSeat()}o.hold(true);glass.hidden=true;const rs=getComputedStyle(R),ls=getComputedStyle(L),same=(s,left)=>'width:'+wide+'px;padding:'+[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft].join(' ')+';left:'+left+'px';wide=parseFloat(rs.width);const sw=wide/N,face=d>0?host.right(at):host.right(to),back=d>0?host.left(to):host.left(at);
  strips=Array.from({length:N},(_,i)=>{
   const s=document.createElement('div');s.className='strip';s.style.width=sw+1.4+'px';
   s.innerHTML='<div class="side"><div class="page r" style="'+same(rs,-i*sw)+'">'+clean(face)+'</div></div><div class="side back"><div class="page l" style="'+same(ls,1.4-(wide-(i+1)*sw))+'">'+clean(back)+'</div></div>';return s
  });
  sheet.replaceChildren(...strips);if(d>0)R.innerHTML=host.right(to);else L.innerHTML=host.left(to);sheet.hidden=false;put(0)
 }
 // 넘기는 중에 또 누르면 줄을 세워 이어 넘긴다. 길게 누르는 동안에는 빨리 넘긴다.
 function end(go,ms){
  run(p,go?1:0,ms,put,()=>{
   if(go)at=to;vol.style.setProperty('--fall',0);ahead();
   // 종이가 덮은 쪽만 새로 쓴다. 나머지 한쪽은 넘길 때 이미 그 쪽이다.
   if(go===dir>0)L.innerHTML=host.left(at);else R.innerHTML=host.right(at);
   const shut=()=>{if(fade!==last)return;sheet.hidden=true;sheet.replaceChildren();sheet.style.opacity='';o.hold(false,at!==base);if(at!==base){base=at;lit();flipTo(at)}else if(live){live=false;sit(true);if(!items[at]?.out&&!TreePage.resume())TreePage.play(items[at].momentKey)}arm()},fade=++last;
   if(go&&(next||fast)){const d=next||1;next=0;sheet.hidden=true;begin(d);end(true,fast?150:820);return}
   if(quick){shut();return}
   // 짧게 겹쳐 바뀐다: 새 쪽의 그림이 다 펴진 뒤에 종이가 옅어진다.
   const pic=(go===dir>0?L:R).querySelector('img'),melt=()=>{if(fade!==last||!sheet.isConnected)return;sheet.animate([{opacity:1},{opacity:0}],{duration:150,easing:'ease-out',fill:'forwards'}).onfinish=e=>{shut();e.target.cancel()}};
   Promise.race([pic?.decode?.().catch(()=>{}),new Promise(r=>setTimeout(r,220))]).then(melt)
  })
 }
 // 폰: 한 면씩 본다. 왼쪽 면(메모) → 오른쪽 면(썸네일) → 다음 순간의 왼쪽 면. 밀거나 [넘기기] 로 넘긴다.
 const hop=d=>o.nextOf&&!sample?o.nextOf(at,d):(at+d+n)%n;
 const single=()=>!ph&&!sample&&matchMedia('(max-width:760px)').matches;let face='L';
 const fill=()=>{inside();L.innerHTML=host.left(at);R.innerHTML=host.right(at);arm();ahead();lit();if(at!==base){base=at;flipTo(at)}};
 const show=(d=0)=>{vol.toggleAttribute('data-single',single());if(ph)delete vol.dataset.face;else vol.dataset.face=face;if(d&&!quick)(face==='L'?L:R).animate([{transform:'translateX('+d*26+'%)',opacity:.25},{transform:'none',opacity:1}],{duration:220,easing:'ease-out'})};
 function step(d){
  if(d>0){if(face==='L')face='R';else{at=hop(1);face='L';fill()}}
  else if(face==='R')face='L';else{at=hop(-1);face='R';fill()}
  show(d)
 }
 show();ties.query('(max-width:760px)',()=>{if(vol.isConnected)show()});
 const turn=d=>{if(ph&&n<2)return;if(single()){step(d);return}if(!sheet.hidden){next=d;return}begin(d);end(true,600)};
 const lit=()=>host.querySelectorAll('.books [data-pick]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.pick===at));
 // 밖에서 다른 순간으로 갔다(이어 보기 · 책장 · ‹ ›).
 host.bookGo=i=>{
  if(i===base)return;base=i;if(i===at)return;
  if(vol.classList.contains('closed')||!sheet.hidden||quick||single()||ph){inside();at=i;L.innerHTML=host.left(at);R.innerHTML=host.right(at);lit();arm();ahead();settle();return}
  begin(i>at?1:-1,i);end(true,600);host.querySelectorAll('.books [data-pick]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.pick===i));settle()
 };
 vol.onpointerdown=e=>{
  if(e.button||n<2||!sheet.hidden||e.target.closest('.slip,.turn,.jacket,.pen,.bkWrite,[data-go],[data-mine],[data-say]'))return;
  const x0=e.clientX,y0=e.clientY,long=Math.min(260,R.offsetWidth*1.15);let last=x0,when=e.timeStamp,speed=0;moved=false;
  if(single()){vol.onpointerup=vol.onpointercancel=v=>{vol.onpointerup=vol.onpointercancel=null;const dx=v.clientX-x0;if(v.type==='pointerup'&&Math.abs(dx)>36&&Math.abs(dx)>Math.abs(v.clientY-y0)){moved=true;step(dx<0?1:-1);setTimeout(()=>{moved=false},60)}};return}
  // 사진을 길게 누르고 있는 동안만 돋보기. 떼면 바로 사라진다.
  const pic=e.target.closest('.volume>div .node'),timer=pic?setTimeout(()=>{magnify(x0,y0);try{vol.setPointerCapture(e.pointerId)}catch{}},380):0;
  vol.onpointermove=e=>{
   if(!glass.hidden){aim=[e.clientX,e.clientY];return}
   const dx=e.clientX-x0;
   if(!moved){if(Math.abs(dx)<9){if(Math.abs(e.clientY-y0)>12)clearTimeout(timer);return}clearTimeout(timer);moved=true;try{vol.setPointerCapture(e.pointerId)}catch{}begin(dx<0?1:-1)}
   speed=(e.clientX-last)/Math.max(1,e.timeStamp-when);last=e.clientX;when=e.timeStamp;put(Math.min(1,Math.max(0,-dir*dx/long)))
  };
  vol.onpointerup=vol.onpointercancel=e=>{vol.onpointermove=vol.onpointerup=vol.onpointercancel=null;clearTimeout(timer);if(!glass.hidden){glass.hidden=true;aim=null;hush(vol);return}if(!moved)return;const go=e.type==='pointerup'&&(p>=.34||-dir*speed>.45&&p>.06);end(go,go?430:300)}
 };
 vol.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
 // [▶ 이 순간] · 연필(넘긴 뒤 새로 그린 면에서도 듣는다)
 vol.addEventListener('click',e=>{const g=e.target.closest('[data-go]'),p=e.target.closest('[data-pen]'),f=o.mode==='full'&&e.target.closest('.bkPhoto .node,.scPhoto .node');if(ph&&e.target.closest('[data-mine],[data-say]')){e.stopPropagation();const b=e.target.closest('[data-mine]');if(b)globalThis.Pocket51?.memo();else globalThis.Pocket51?.say();return}if(f){e.stopPropagation();start(+f.dataset.pick)}else if(g){e.stopPropagation();start(+g.dataset.go)}else if(p){e.stopPropagation();if(typeof NoteWide==='object'&&typeof NoteWide.openPad==='function'&&TreeWide.on())NoteWide.openPad(items[at].momentKey);else write(p.closest('.pad'))}});
 function arm(){
  refocus();
  const b=R.querySelector('.turn');if(!b)return;
  b.onpointerdown=e=>{if(e.button)return;e.stopPropagation();const timer=setTimeout(()=>{fast=true;turn(1)},500);const off=()=>{clearTimeout(timer);removeEventListener('pointerup',off);removeEventListener('pointercancel',off);if(fast)fast=false;else if(e.type)turn(1)};addEventListener('pointerup',off);addEventListener('pointercancel',off)};
  b.onclick=e=>{if(!e.detail)turn(1)}
 }
 arm();

 // ---------- 표지: 끄는 만큼 열린다(45% 를 넘기면 끝까지) ----------
 const jacket=vol.querySelector('.jacket');
 if(jacket){
  const back=jacket.querySelector('.inner');back.innerHTML=clean(host.left(selected));let q=0,slid=false;
  const open=v=>{q=v;vol.classList.toggle('opening',v>.004);jacket.style.transform='translateZ('+Math.sin(Math.PI*v)*28+'px) rotateY('+-180*v+'deg)';vol.style.translate=-25*(1-v)+'% 0'};open(0);
  const finish=go=>run(q,go?1:0,go?980*(1-q*.5):720,open,()=>{if(!go){o.hold(false);return}tree.opened=true;const f=host.contains(host.getRootNode().activeElement);vol.classList.remove('closed');vol.style.translate='';jacket.remove();if(f)focusOn(R.querySelector('.turn')||R.querySelector('[data-go]'));o.hold(false)},ease.soft);
  jacket.onpointerdown=e=>{
   if(e.button)return;const x0=e.clientX;slid=false;e.stopPropagation();
   jacket.onpointermove=e=>{const dx=Math.abs(e.clientX-x0);if(!slid){if(dx<6)return;slid=true;o.hold(true);try{jacket.setPointerCapture(e.pointerId)}catch{}}open(Math.min(1,dx/220))};
   jacket.onpointerup=jacket.onpointercancel=e=>{jacket.onpointermove=jacket.onpointerup=jacket.onpointercancel=null;if(slid)finish(q>.45&&e.type==='pointerup')}
  };
  jacket.onclick=e=>{e.stopPropagation();if(slid){slid=false;return}o.hold(true);finish(true)}
 }

 // ---------- 책장 ----------
 const shelf=host.querySelector('.books'),first=shelf.querySelector('[aria-pressed=true]');shelf.scrollLeft=first.offsetLeft-shelf.clientWidth/2;
 // 7차(100번 3-2): 책등을 길게 눌러 끌면 순서가 바뀐다([순서] 단추 대신)
 if(!sample)dragOrder(shelf,'[data-pick]',{items,order:o.onOrder,hold:o.hold,press:true});
 let pulled=false;
 shelf.onpointerdown=e=>{
  const book=e.target.closest('button');if(!book||e.button)return;
  const x0=e.clientX,y0=e.clientY,from=shelf.scrollLeft;pulled=false;
  shelf.onpointermove=e=>{
   const dx=e.clientX-x0,dy=e.clientY-y0;if(!pulled&&Math.hypot(dx,dy)<6)return;
   if(!pulled)try{shelf.setPointerCapture(e.pointerId)}catch{}
   pulled=true;if(Math.abs(dx)>Math.abs(dy)&&dy>-14)shelf.scrollLeft=from-dx;else{shelf.classList.add('open');book.style.transform='translateY('+Math.max(-90,Math.min(0,dy))+'px)'}
  };
  shelf.onpointerup=shelf.onpointercancel=e=>{
   shelf.onpointermove=shelf.onpointerup=shelf.onpointercancel=null;const up=e.clientY-y0<-26;
   if(pulled&&up&&e.type==='pointerup')book.animate([{transform:book.style.transform,opacity:1},{transform:'translateY(-150px) scale(1.5)',opacity:0}],{duration:quick?1:300,easing:'ease-in'}).onfinish=()=>move(+book.dataset.pick);
   else{book.style.transform='';shelf.classList.remove('open')}
  }
 };
 shelf.addEventListener('click',e=>{if(pulled){e.stopPropagation();pulled=false}},true);

 vol.oncontextmenu=e=>{if(e.target.closest('.node'))e.preventDefault()};

 // ---------- 돋보기: 길게 누르는 동안만. 렌즈가 손을 0.7 씩 따라온다 ----------
 const glass=host.querySelector('.lens');let aim=null,x=0,y=0,raf=0;
 function follow(){
  if(!aim||glass.hidden||!glass.isConnected){raf=0;return}
  x+=(aim[0]-x)*.7;y+=(aim[1]-y)*.7;
  const page=R.querySelector('.node')||L.querySelector('.node');if(!page){raf=0;return}
  const r=page.getBoundingClientRect(),a=glass.parentNode.getBoundingClientRect(),z=1.95,h=r.height*z,w=Math.max(r.width*z,h*16/9),half=glass.offsetWidth/2-5;
  glass.style.left=x-a.left+'px';glass.style.top=y-a.top+'px';glass.style.backgroundSize=w+'px '+h+'px';glass.style.backgroundPosition=(half-(x-r.left)*z-(w-r.width*z)/2)+'px '+(half-(y-r.top)*z)+'px';raf=requestAnimationFrame(follow)
 }
 function magnify(px,py){
  if(!sheet.hidden||jacket?.isConnected)return;
  x=px;y=py;aim=[px,py];glass.hidden=false;glass.style.backgroundImage='url('+(R.querySelector('.node img')||L.querySelector('.node img')).currentSrc+')';raf||=requestAnimationFrame(follow)
 }
})}
