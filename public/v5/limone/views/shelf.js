import {esc,lemon} from './kit.js';
import {mount} from './common.js';
// #3000 묶음 C: 서재(2판 views/shelf.js 를 우리 v5 에 맞춰 새로 짬).
//   책장에 내 트리들이 꽂혀 있고(남의 트리는 그 트리 한 권), 가운데 책을 누르면 앞으로 나와 펼쳐진다.
//   수정목록 ⑥ 고침: 회색 표지·흑백 그림을 따뜻한 색 표지로, 카드에 순간 + 메모를 함께, 재생 단추는 썸네일 한 곳만.
const TONES=[['#c2593f','#ffd9a8'],['#2f6b5f','#c8f0de'],['#b8862f','#ffeeb5'],['#6a4a8a','#e6d6ff'],['#8a3d5c','#ffd6e4']];
const idOf=m=>String(m?.id||'').replace(/[^\w-]/g,'');
const dayShort=ms=>{if(!ms)return '';const d=new Date(ms);return String(d.getFullYear()).slice(2)+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0')};
// 펼쳐 둔 책은 트리마다 기억한다 — 전체 보기 · 다른 모양을 다녀와도 열린 책과 고른 순간이 그대로다(수정목록 ②).
const OPENED=new Map();
const volOf=t=>({key:t.key||'',title:t.name||t.title||'',n:(t.moments||t.items||[]).length,id:idOf((t.moments||t.items||[]).find(m=>!m.out)||(t.moments||t.items||[])[0])});
function unfold(host,tree,o,back,idx){
 let box=host.querySelector(':scope>.shelfOpen');
 if(!box){
  box=document.createElement('div');box.className='shelfOpen';
  box.innerHTML='<div class="sv"></div><button class="sb-back" type="button"></button>';
  host.append(box);box.querySelector('.sb-back').textContent='← '+T('studyRoom');
  box.querySelector('.sb-back').onclick=e=>{e.stopPropagation();OPENED.delete(tree.key||tree.title);back()}
 }
 const items=tree.items||[],n=items.length,sv=box.querySelector('.sv');if(!n){sv.replaceChildren();return}
 const sel=Math.max(0,Math.min(n-1,o.selected||0));const remember=OPENED.get(tree.key||tree.title);
 if(!remember||!remember.picked)box.svFrom=sel;
 const i=box.svFrom??sel;box.svFrom=sel;
 const [cover,accent]=TONES[idx%TONES.length];
 const sign=JSON.stringify([tree.key||tree.title,n,o.mode]);
 // 점을 누르면 카드만 바뀐다(위 재생기는 그대로). 다시 그리지 않고 그 자리에서 바꾼다.
 function pickFrom(k){
  OPENED.set(tree.key||tree.title,{picked:true,idx});
  const m=items[k];if(!m)return;box.dataset.sel=String(k);
  sv.querySelectorAll('.svDot').forEach((b,j)=>{b.classList.toggle('on',j===k);b.setAttribute('aria-pressed',j===k)});
  const id=idOf(m),img=sv.querySelector('.svImg');img.innerHTML='<img src="https://i.ytimg.com/vi/'+id+'/hqdefault.jpg" alt="" draggable="false" onerror="this.src=\'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg\'">';
  sv.querySelector('.svPic').classList.toggle('tall',!!m.vertical);
  sv.querySelector('.svNo').textContent=(k===0?'♥ ':'')+String(k+1).padStart(2,'0')+' / '+String(n).padStart(2,'0')+(m.at?' · '+dayShort(m.at):'');
  const name=m.label||m.videoTitle||'',nameEl=sv.querySelector('.svName');nameEl.textContent=name;nameEl.classList.toggle('longRead',Array.from(name).length>160);
  const words=sv.querySelector('.svWords');let memo=words.querySelector('.svMemo');
  if(m.memo){if(!memo){memo=document.createElement('p');memo.className='svMemo';words.append(memo)}memo.textContent=m.memo}else memo?.remove();
  sv.querySelector('.svCard').classList.toggle('playing',k===sel);
  sv.querySelector('.svDot.on')?.scrollIntoView({block:'nearest',inline:'center',behavior:'smooth'});
 }
 if(box.svSign!==sign||box.dataset.sel!==String(i)){
  box.dataset.sel=String(i);const m=items[i],id=idOf(m),name=m.label||m.videoTitle||'';
  const dots=items.map((x,k)=>'<button type="button" class="svDot'+(k===i?' on':'')+(k===sel?' now':'')+'" data-i="'+k+'" aria-label="'+esc(x.label||T('nthMoment',k+1))+'" aria-pressed="'+(k===i)+'"><b>'+(k===0?'♥':String(k+1).padStart(2,'0'))+'</b></button>').join('');
  sv.innerHTML='<div class="svCover" style="--cover:'+cover+';--accent:'+accent+'"><div class="cover-face"><div class="cover-gloss"></div><span class="cover-number">VOLUME '+String(idx+1).padStart(2,'0')+'</span>'+(id?'<i class="cover-pic" style="background-image:url(https://i.ytimg.com/vi/'+id+'/mqdefault.jpg)"></i>':'')+'<strong class="cover-title">'+esc(tree.title||'')+'</strong><small class="cover-subtitle">'+T('momentsN',n)+'</small></div></div>'
   +'<div class="svSide"><div class="svDots" role="list">'+dots+'</div>'
   +'<div class="svCard'+(i===sel?' playing':'')+'"><button type="button" class="svPic'+(m.vertical?' tall':'')+'" aria-label="'+esc(T('play2'))+'">'+'<span class="svImg"><img src="https://i.ytimg.com/vi/'+id+'/hqdefault.jpg" alt="" draggable="false" onerror="this.src=\'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg\'"></span><i class="svPlay" aria-hidden="true">▶</i></button>'
   +'<div class="svWords"><small class="svNo">'+(i===0?'♥ ':'')+String(i+1).padStart(2,'0')+' / '+String(n).padStart(2,'0')+(m.at?' · '+dayShort(m.at):'')+'</small><b class="svName'+(Array.from(name).length>160?' longRead':'')+'">'+esc(name)+'</b>'+(m.memo?'<p class="svMemo">'+esc(m.memo)+'</p>':'')+'</div></div></div>';
  box.svSign=sign;
  sv.querySelectorAll('.svDot').forEach(b=>b.onclick=e=>{e.stopPropagation();pickFrom(+b.dataset.i)});
  // 재생은 썸네일 한 곳(.svPic)만 — 2판의 '이 순간 보기'(.svGo) 단추는 없다.
  sv.querySelector('.svPic').onclick=e=>{e.stopPropagation();o.onPick?.(+box.dataset.sel)}
  sv.querySelector('.svDots').addEventListener('wheel',e=>{const d=e.currentTarget;if(d.scrollWidth>d.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();d.scrollLeft+=e.deltaY}},{passive:false})
 }
 box.svPick=o.onPick;
}
export function draw(host,tree,o){
 const sample=!!host.closest('#samples');
 const raw=!sample&&typeof TreePage!=='undefined'?TreePage.tree:null;
 let vols=[];
 if(raw?.key&&raw.mine&&typeof Store!=='undefined')vols=Store.trees.filter(t=>t.key&&t.moments.length).map(volOf);
 if(!vols.some(v=>v.key===(tree.key||'')))vols=[volOf({key:tree.key||'',title:tree.title,moments:tree.items}),...vols];
 vols=vols.slice(0,24);
 const here=Math.max(0,vols.findIndex(v=>v.key===(tree.key||'')));
 const sign=JSON.stringify([o.mode,tree.key||tree.title,vols.map(v=>[v.key,v.n])]);
 if(host.shelfSign===sign&&host.querySelector('.sh-stage')){
  const kept=OPENED.get(tree.key||tree.title);
  if(kept){unfold(host,tree,o,host.shelfBack||(()=>{host.querySelector(':scope>.shelfOpen')?.remove();OPENED.delete(tree.key||tree.title);host.shelfAgain?.()}),kept.idx)}
  else host.querySelector(':scope>.shelfOpen')?.remove();
  return
 }
 host.shelfSign=sign;host.selSet=o.selected;
 const book=(v,i)=>'<article class="book-slot" data-index="'+i+'" tabindex="0" role="button" aria-label="'+esc(v.title)+'" style="--cover:'+TONES[i%TONES.length][0]+'"><div class="ground-shadow"></div><div class="book-model"><div class="book-core"><div class="back-cover"></div><div class="page-block"></div><div class="page-edge"></div><div class="spine"></div><div class="front-cover-hinge"><div class="cover-face"><div class="cover-gloss"></div><span class="cover-number">VOLUME '+String(i+1).padStart(2,'0')+'</span>'+(v.id?'<i class="cover-pic" style="background-image:url(https://i.ytimg.com/vi/'+v.id+'/mqdefault.jpg)"></i>':'')+'<strong class="cover-title">'+esc(v.title)+'</strong><small class="cover-subtitle">'+T('momentsN',v.n)+'</small></div><div class="cover-inside"><div class="inside-label"><b>'+esc(v.title)+'</b></div></div></div></div></div></article>';
 mount(host,tree,o,'shelf',()=>'<div class="sh-stage"><i class="ambient-orb"></i><button class="hot-zone hot-left" type="button" aria-label="'+T('prevBook')+'"></button><button class="hot-zone hot-right" type="button" aria-label="'+T('nextBook')+'"></button><section class="shelf-world"><div class="shelf-back"></div><div class="shelf-glow"></div><div class="shelf-plank"></div><div class="book-rail">'+vols.map(book).join('')+'</div></section>'+(vols.length?'<div class="shelfFoot"><button type="button" class="shelfOpenBtn">'+T('pictureBook')+'</button></div>':'')+'</div>',()=>{
  const stage=host.querySelector('.sh-stage'),rail=stage.querySelector('.book-rail'),els=[...rail.children],n=vols.length,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st={selected:here,busy:false,ptr:null,wheel:0};
  const set=(el,x,y,z,r,s)=>{el.style.setProperty('--sx',x+'px');el.style.setProperty('--sy',y+'px');el.style.setProperty('--sz',z+'px');el.style.setProperty('--sr',r+'deg');el.style.setProperty('--ss',s)};
  function fit(){const c=host.querySelector('.canvas'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;const W=Math.max(620,Math.min(1000,Math.round(520*w/h))),s=Math.min(w/W,h/520);stage.style.width=W+'px';stage.style.transform='translate(-50%,-50%) scale('+s.toFixed(4)+')';stage.style.setProperty('--sh',s.toFixed(4))}   // --sh: 판이 줄어든 만큼 [그림책] 을 화면 44px 로 되돌린다(#3029 후속)
  host.shelfFit=fit;fit();
  const offset=i=>{let d=i-st.selected;if(d>n/2)d-=n;if(d<-n/2)d+=n;return d};
  function layout(immediate){els.forEach((el,i)=>{const d=offset(i);el.classList.remove('side-left','side-right','hidden-side','far','is-selected');let x=0,y=0,z=0,r=0,s=.78;
    if(d===0){x=0;y=-24;z=70;r=0;s=1.03;el.classList.add('is-selected')}else if(d===-1){x=-285;y=12;z=-85;r=23;s=.79;el.classList.add('side-left')}else if(d===1){x=285;y=12;z=-85;r=-23;s=.79;el.classList.add('side-right')}else{el.classList.add('hidden-side');if(Math.abs(d)>2)el.classList.add('far');x=d<0?-510:510;y=28;z=-190;r=d<0?38:-38;s=.62}
    set(el,x,y,z,r,s);if(immediate)el.style.transition='none'});if(immediate)requestAnimationFrame(()=>els.forEach(e=>{e.style.transition=''}));host.shelfSel=st.selected}
  const rotate=d=>{if(st.busy||n<2)return;st.busy=true;st.selected=((st.selected+d)%n+n)%n;layout(false);setTimeout(()=>{st.busy=false},reduced?20:670)};
  const open=()=>{if(n<1)return;OPENED.set(tree.key||tree.title,{idx:st.selected});unfold(host,tree,o,()=>{host.querySelector(':scope>.shelfOpen')?.remove();OPENED.delete(tree.key||tree.title)},st.selected)};
  host.shelfBack=()=>{host.querySelector(':scope>.shelfOpen')?.remove();OPENED.delete(tree.key||tree.title)};
  els.forEach(el=>{
   el.addEventListener('click',e=>{e.stopPropagation();const i=+el.dataset.index;if(i===st.selected)open();else if(!st.busy&&n>1){st.busy=true;st.selected=i;layout(false);setTimeout(()=>{st.busy=false},reduced?20:670)}});
   el.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();e.stopPropagation();const i=+el.dataset.index;if(i===st.selected)open();else if(!st.busy&&n>1){st.busy=true;st.selected=i;layout(false);setTimeout(()=>{st.busy=false},reduced?20:670)}})
  });
  stage.querySelector('.hot-left').onclick=e=>{e.stopPropagation();rotate(-1)};stage.querySelector('.hot-right').onclick=e=>{e.stopPropagation();rotate(1)};
  stage.querySelectorAll('.hot-zone').forEach(b=>{b.hidden=n<2});
  stage.addEventListener('wheel',e=>{if(n<2||e.target.closest('.shelfOpen'))return;e.preventDefault();const now=Date.now();if(now-st.wheel<520)return;st.wheel=now;rotate(e.deltaY>0||e.deltaX>0?1:-1)},{passive:false});
  // 책장을 한 번 누르면 펼친다(2판의 [그림책] 단추 자리).
  stage.querySelector('.shelfOpenBtn')?.addEventListener('click',e=>{e.stopPropagation();if(!OPENED.get(tree.key||tree.title))open();else host.shelfBack()});
  layout(true);
  const kept=OPENED.get(tree.key||tree.title);
  if(kept){host.shelfSel=kept.idx;st.selected=kept.idx;layout(true);setTimeout(()=>{if(host.isConnected)unfold(host,tree,o,host.shelfBack,kept.idx)},0)}
 })
}
