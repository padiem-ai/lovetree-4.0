'use strict';
// #3063 보는 순서 · 날짜와 느낌 표시 · 고르지 않은 모양(디자인 v7.3 feel.js · palguide.js 의 Marks · shape.js 의 autoShape).
//   보는 순서: put 담은 차례 · day 담은 날짜순 · feel 느낌끼리. 앞 · 뒤와 이어 보기가 따르는 길만 바뀌고, 저장된 차례(moments)는 그대로다.
//   내 트리에서 고른 것은 이미 있는 looks 안(seeOrder)에 남고, 남의 트리에서는 보는 동안만이다.
const Order51=(()=>{
 const {el,button}=LT,{glyphs,tints,mood,feelName}=Feel51,WAYS=['put','day','feel'],here=new Map(),NONE=5;
 // 문구 열쇠는 통째로 적는다(사전에 있는지 시험이 본다).
 const LONG={put:'ord_put',day:'ord_day',feel:'ord_feel'},SHORT={put:'ordNow_put',day:'ordNow_day',feel:'ordNow_feel'};
 const idOf=t=>t?.key||t?.name||'',own=t=>!!t&&!!t.mine&&!t.mix,lang=()=>document.documentElement.lang||undefined;
 // 모양을 고르지 않은 트리(server-api 의 skinFree): 순간 15개까지 벚꽃, 16개부터 나무. 고른 모양은 그대로.
 const skin=t=>t?.skinFree?(t.moments.length>15?'love':'blossom'):t?.skin||'mind';
 const kinds=t=>new Set(t.moments.map(mood).filter(k=>k<NONE)).size;
 // 날짜도 느낌도 없는 트리에는 고를 것이 없다. 서버가 주지 않은 값은 짐작하지 않는다.
 const able=t=>WAYS.filter(w=>w==='put'||(w==='day'?t.moments.some(m=>m.at):kinds(t)>0));
 const way=t=>{if(!t)return 'put';const w=here.get(idOf(t))||t.looks?.seeOrder;return able(t).includes(w)?w:'put'};
 // route: 담은 차례(또는 이은 차례)의 순번들. 날짜나 느낌이 없는 순간은 맨 뒤에, 같은 것끼리는 원래 차례로.
 function sort(t,route){
  const w=way(t),ms=t.moments;if(w==='put')return route;
  const rank=w==='day'?i=>ms[i].at||Infinity:i=>mood(ms[i]);
  return [...route].sort((a,b)=>{const x=rank(a),y=rank(b);return x===y?0:x<y?-1:1})
 }
 const day=ms=>ms?new Date(ms).toLocaleDateString(lang(),{year:'numeric',month:'long',day:'numeric'}):'';
 const small=ms=>{const d=new Date(ms),y=d.getFullYear();return (y===new Date().getFullYear()?'':String(y).slice(2)+'.')+(d.getMonth()+1)+'.'+String(d.getDate()).padStart(2,'0')};
 const dot=k=>{const i=el('i');i.style.background=tints[k];return i};

 // ---------- 지금 순간의 날짜와 느낌, 보는 순서 단추(영상 아래 한 줄) ----------
 const row=el('div'),when=el('i','odDay dayStamp'),feel=button('odChip','',()=>feels()),go=button('odChip','',()=>ways()),note=el('small','odNote');
 row.id='orderRow';feel.id='feelNow';go.id='orderGo';feel.type=go.type='button';note.setAttribute('role','status');row.append(when,feel,go,note);$('seeWords').after(row);
 let menu=null,from=null;
 function shut(back=false){if(!menu)return;const a=from;menu.remove();menu=null;from=null;a.setAttribute('aria-expanded','false');if(back)a.focus({preventScroll:true})}
 function pop(at,label,items){
  const again=from===at;shut();if(again)return;
  from=at;at.setAttribute('aria-expanded','true');menu=el('div','odMenu');menu.setAttribute('role','group');menu.ariaLabel=label;menu.append(...items);
  ($('see').classList.contains('fs')?$('see'):document.body).append(menu);
  const r=at.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  menu.style.left=clamp(r.left,8,Math.max(8,innerWidth-w-8))+'px';menu.style.top=(r.bottom+h+8>innerHeight?Math.max(8,r.top-h-6):r.bottom+6)+'px';
  (menu.querySelector('[aria-pressed=true]')||menu.firstChild).focus({preventScroll:true})
 }
 document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target)&&!from.contains(e.target))shut()},true);
 document.addEventListener('keydown',e=>{
  if(!menu)return;
  if(e.key==='Escape'){e.stopPropagation();e.preventDefault();shut(true);return}
  if(!menu.contains(e.target))return;
  const all=[...menu.children],i=all.indexOf(document.activeElement),to={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:all.length-1}[e.key];
  if(e.key==='Tab'){e.preventDefault();shut(true);return}
  if(to===undefined)return;e.preventDefault();e.stopPropagation();all[(to+all.length)%all.length].focus()
 },true);
 addEventListener('resize',()=>shut());
 const choice=(text,on,act,k=NONE)=>{const b=button('',text,()=>{shut(true);act()});b.type='button';if(k<NONE)b.prepend(dot(k));b.setAttribute('aria-pressed',String(on));return b};
 function ways(){
  const t=TreePage.tree;if(!t)return;const cur=way(t);
  pop(go,T('ordName'),able(t).map(w=>choice(T(LONG[w]),w===cur,()=>{
   if(TreePage.tree!==t||w===cur)return;here.set(idOf(t),w);if(own(t))TreePage.look({seeOrder:w});TreePage.repaint()
  })))
 }
 function feels(){
  const t=TreePage.tree,m=TreePage.now;if(!own(t)||!m)return;const cur=mood(m);
  pop(feel,T('feelPick'),glyphs.map((g,k)=>choice(feelName(k),k===cur,()=>TreePage.feel(m.momentKey,k===cur?'':g),k)))
 }
 // 담은 날은 비스듬한 빨간 도장으로 찍힌다. 막 담은 순간이면 한 번 쿵(확정 디자인 v7.12 stamp.js).
 const inked=new Set(),short=ms=>{const d=new Date(ms),z=n=>String(n).padStart(2,'0');return String(d.getFullYear()).slice(2)+'.'+z(d.getMonth()+1)+'.'+z(d.getDate())};
 // 날짜를 고르지 않고 오늘 더 담은 순간은 서버가 적어 둔 담은 때(put)로 찍는다. 이 때는 주인에게만 온다.
 function stamp(t,m){
  const at=m.at||(typeof Newly==='object'&&Newly.of(t).includes(t.moments.indexOf(m))?m.put:0);when.hidden=!at;if(when.hidden)return;
  when.replaceChildren(el('b','',T('thatDay')),el('span','',short(at)));when.setAttribute('role','img');when.title=when.ariaLabel=T('thatDay')+' · '+day(at);
  if(Date.now()-Math.max(at,m.put||0)<20000&&!inked.has(m.momentKey)&&!reduced()){when.classList.remove('thud');void when.offsetWidth;when.classList.add('thud')}inked.add(m.momentKey)
 }
 function paint(t,m,tried){
  const k=mood(m),mine=own(t),w=way(t),some=able(t);
  if(from&&!menu?.isConnected)shut();
  stamp(t,m);
  feel.hidden=!mine&&k===NONE;feel.disabled=!mine;feel.classList.toggle('none',k===NONE);
  feel.replaceChildren(...(k<NONE?[dot(k),feelName(k)]:[T('feelPick')]));feel.ariaLabel=mine?LT.list(T('feelPick'),k<NONE?feelName(k):''):feelName(k);
  if(mine)feel.setAttribute('aria-expanded',String(from===feel));else feel.removeAttribute('aria-expanded');
  go.hidden=some.length<2||t.moments.length<2;go.replaceChildren(T(SHORT[w]),el('b','odMore','▾'));go.lastChild.setAttribute('aria-hidden','true');      // 기호는 따로 둔다: 사전의 글이 한 덩어리로 남아야 번역을 기다리는 글로 센다
  go.ariaLabel=T('ordName')+' · '+T(LONG[w]);go.setAttribute('aria-expanded',String(from===go));
  const say=tried?T('triedNote'):'';if(note.textContent!==say)note.textContent=say;note.hidden=!tried;
  const lists=typeof Playlist==='object'&&Playlist.paint(t);if(lists&&!row.contains(Playlist.chips[0]))go.after(...Playlist.chips);      // #3105 목록에 담기 · 빼기(playlist.js)
  row.hidden=when.hidden&&feel.hidden&&go.hidden&&note.hidden&&!lists;marks()
 }

 // ---------- 모든 모양의 카드에: 날짜순이면 담은 날, 느낌끼리면 느낌 색과 이름 ----------
 // 모양마다 그리는 법이 달라 그림(img)에서 거꾸로 그 순간을 찾는다. 어느 순간인지 하나로 정해지지 않으면 붙이지 않는다.
 const host=$('treeShape'),seen=new Set(),eye=new MutationObserver(l=>{if(l.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&!n.classList.contains('odMark'))||x.type==='attributes'))later()});
 let raf=0;
 const later=()=>{raf||=requestAnimationFrame(()=>{raf=0;put()})};
 function marks(){
  const root=host.lime?.box.isConnected?host.lime.el:null;
  for(const r of [host,root])if(r&&!seen.has(r)){seen.add(r);eye.observe(r,{childList:true,subtree:true,attributes:true,attributeFilter:['src','data-pick','class','hidden']})}
  later()
 }
 const video=s=>(/\/vi(?:_webp)?\/([\w-]{6,20})\//.exec(s)||[])[1]||'';
 function whose(im,t,by){
  const at=(sel,get)=>{const b=im.closest(sel);return b?get(b):undefined};
  const i=at('[data-pick]',b=>+b.dataset.pick)??at('[data-key]',b=>t.moments.findIndex(m=>m.momentKey===b.dataset.key))??at('[data-bud]',b=>+b.dataset.bud+(host.scene?.start||0))??at('.roadOne[data-i]',b=>+b.dataset.i)??at('.pbPic[data-go]',b=>+b.dataset.go);
  if(i!==undefined)return t.moments[i]?i:-1;
  const same=by.get(video(im.currentSrc||im.src||''))||[];return same.length===1?same[0]:-1
 }
 function put(){
  const t=TreePage.tree,w=way(t),roots=[host,host.lime?.box.isConnected?host.lime.el:null].filter(Boolean),keep=new Set();
  if(t&&w!=='put'){
   const by=new Map();t.moments.forEach((m,i)=>by.set(m.id,[...(by.get(m.id)||[]),i]));
   for(const r of roots)for(const im of r.querySelectorAll('img')){
    const i=whose(im,t,by);if(i<0)continue;
    const m=t.moments[i],k=mood(m),text=w==='day'?m.at?small(m.at):'':k<NONE?feelName(k):'';if(!text)continue;
    // 자리를 차지하지 않는 감싸개(display:contents)면 그 바깥 칸에 붙인다. 접혀 있어 보이지 않는 그림은 건너뛴다.
    let box=im.closest('.frame,.thumb,.film')||im.closest('button,[data-pick]')||im.parentElement;while(box&&!box.offsetWidth&&box!==r&&!box.matches('button,[data-pick]'))box=box.parentElement;
    if(!box?.offsetWidth||box===r||keep.has(box))continue;keep.add(box);
    const tight=box.offsetWidth<72,sign=w+text+tight,had=box.querySelector(':scope>.odMark');if(had?.dataset.s===sign)continue;had?.remove();
    if(getComputedStyle(box).position==='static')box.style.position='relative';
    const b=el('i','odMark');b.dataset.s=sign;b.title=text;b.setAttribute('aria-hidden','true');b.style.cssText='position:absolute;left:50%;bottom:'+(tight?1:5)+'px;translate:-50% 0;z-index:7;display:flex;align-items:center;gap:4px;width:auto;height:auto;margin:0;padding:'+(tight?'1px 5px':'3px 8px')+';border:0;border-radius:10px;background:#fffdf8;color:#23211c;font-size:'+(tight?11:12.5)+'px;font-weight:780;font-style:normal;line-height:1.25;letter-spacing:-.03em;white-space:nowrap;pointer-events:none;text-shadow:none;box-shadow:0 1px 5px #0005';
    if(w==='feel'){const d=el('i');d.style.cssText='flex:none;position:static;width:9px;height:9px;margin:0;border:0;border-radius:50%;background:'+tints[k];b.append(d);if(tight){b.style.padding='3px';b.style.borderRadius='50%'}else b.append(text)}else b.textContent=text;
    box.append(b)
   }
  }
  for(const r of roots)r.querySelectorAll('.odMark').forEach(b=>{if(!keep.has(b.parentElement))b.remove()})
 }
 return {skin,way,sort,able,paint,shut,get busy(){return !!menu}}
})();
