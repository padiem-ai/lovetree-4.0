'use strict';
// #3063 보는 순서 · 날짜와 느낌 표시 · 고르지 않은 모양(디자인 v7.3 feel.js · palguide.js 의 Marks · shape.js 의 autoShape).
//   보는 순서: put 담은 차례 · day 담은 날짜순 · feel 느낌끼리. 앞 · 뒤와 이어 보기가 따르는 길만 바뀌고, 저장된 차례(moments)는 그대로다.
//   내 트리에서 고른 것은 이미 있는 looks 안(seeOrder)에 남고, 남의 트리에서는 보는 동안만이다.
const Order51=(()=>{
 const {el,button}=LT,{glyphs,tints,mood,feelName,feelWord,first,word,more,FEELS,ETC}=Feel51,WAYS=['put','day','feel'],here=new Map(),NONE=5;
 // 문구 열쇠는 통째로 적는다(사전에 있는지 시험이 본다).
 const LONG={put:'ord_put',day:'ord_day',feel:'ord_feel'},SHORT={put:'ordNow_put',day:'ordNow_day',feel:'ordNow_feel'};
 const kept=()=>wide()||Lang.now==='ko';      // 디자인 11판은 휴대폰에서도 [놓은 순서]라 적는다
 const idOf=t=>t?.key||t?.name||'',own=t=>!!t&&!!t.mine&&!t.mix,lang=()=>document.documentElement.lang||undefined;
 // 모양을 고르지 않은 트리(server-api 의 skinFree): 순간 15개까지 벚꽃, 16개부터 나무. 고른 모양은 그대로.
 const skin=t=>t?.skinFree?(Math.max(t.moments.length,t.shelf&&t.n||0)>15?'love':'blossom'):t?.skin||'mind';
 const kinds=t=>new Set(t.moments.map(mood).filter(k=>k<NONE)).size;
 // 날짜도 느낌도 없는 트리에는 고를 것이 없다. 서버가 주지 않은 값은 짐작하지 않는다.
 const able=t=>WAYS.filter(w=>w==='put'||(w==='day'?t.moments.some(m=>when2(t,m)):kinds(t)>0));
 const way=t=>{if(!t)return 'put';const w=here.get(idOf(t))||t.looks?.seeOrder;return able(t).includes(w)?w:'put'};
 // 느낌의 차례: 고른 것(looks.feelOrder)이 없으면 다섯 느낌의 차례. 느낌이 없는 순간은 맨 뒤
 const seqOf=t=>[...new Set([...(Array.isArray(t?.looks?.feelOrder)?t.looks.feelOrder.filter(k=>FEELS.includes(k)):[]),...FEELS])];
 const wide=()=>typeof TreeWide==='object'&&TreeWide.on();
 // route: 담은 차례(또는 이은 차례)의 순번들. 날짜나 느낌이 없는 순간은 맨 뒤에, 같은 것끼리는 원래 차례로.
 function sort(t,route){
  const w=way(t),ms=t.moments;if(w==='put')return route;
  const seq=seqOf(t),rank=w==='day'?i=>when2(t,ms[i])||Infinity:i=>{const k=seq.indexOf(mood(ms[i]));return k<0?NONE:k};
  return [...route].sort((a,b)=>{const x=rank(a),y=rank(b);return x===y?0:x<y?-1:1})
 }
 const day=ms=>ms?new Date(ms).toLocaleDateString(lang(),{year:'numeric',month:'long',day:'numeric'}):'';
 // 담은 날: 적어 둔 날(at)이 먼저, 없으면 내 트리에서만 담은 때(put). 남의 트리에는 서버가 담은 때를 주지 않으므로 비워 둔다(넓은 화면).
 const when2=(t,m)=>m?.at||(typeof TreeWide==='object'&&TreeWide.on()&&own(t)&&m?.put)||0;
 const small=ms=>{const d=new Date(ms),y=d.getFullYear();return (y===new Date().getFullYear()?'':String(y).slice(2)+'.')+(d.getMonth()+1)+'.'+String(d.getDate()).padStart(2,'0')};
 const dot=k=>{const i=el('i');i.style.background=tints[k];return i};

 // ---------- 지금 순간의 날짜와 느낌, 보는 순서 단추(영상 아래 한 줄) ----------
 const row=el('div'),when=el('i','odDay dayStamp'),feel=button('odChip','',()=>feels()),go=button('odChip','',()=>ways()),note=el('small','odNote');
 row.id='orderRow';feel.id='feelNow';go.id='orderGo';feel.type=go.type='button';note.setAttribute('role','status');row.append(when,feel,go,note);$('seeWords').after(row);
 let menu=null,from=null;
 // 넓은 화면의 큰 지도 아래줄에도 같은 순서 단추가 선다(디자인 v7.12 의 calm.js·feel.js). 한 벌의 창을 쓰므로 자리만 따로 받는다.
 const extra=[];
 function paintExtra(w){for(const e of extra){const k=kept()&&w==='put'?T('tw_put'):T(SHORT[w]);e.replaceChildren(k,el('b','odMore',wide()?'':'▾'));e.lastChild.setAttribute('aria-hidden','true');if(wide())e.lastChild.innerHTML=TreeWide.DOWN;e.ariaLabel=T('ordName')+' · '+(kept()&&w==='put'?T('tw_putLong'):T(LONG[w]));e.setAttribute('aria-expanded',String(from===e))}for(let i=extra.length-1;i>=0;i--)if(!extra[i].isConnected)extra.splice(i,1)}
 function shut(back=false){if(!menu)return;const a=from;menu.remove();menu=null;from=null;a.setAttribute('aria-expanded','false');for(const e of extra)e.setAttribute('aria-expanded','false');if(back)a.focus({preventScroll:true})}
 // 넓은 화면(treewide.js): 느낌은 이름 옆에, 보는 순서는 느낌 줄의 맨 앞에 선다. 좁은 화면에서는 이 한 줄로 돌아온다.
 function fit(v,bar){shut();if(v){$('seeLine').after(feel);bar.prepend(go);go.classList.add('ordGo')}else{when.after(feel,go);go.classList.remove('ordGo')}}
 // 이름 바꾸기는 느낌 단추 바로 아래나 위에 연다. 양쪽 다 짧으면 단추 옆의 빈 곳을 쓴다.
 function placeNames(at){
  const r=at.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  const right=innerWidth-w-10;
  let x=clamp(r.left,10,right),y=r.bottom+8;
  if(r.bottom+h+12>innerHeight)y=r.top-h-8;
  if(y<10){
   x=r.right+8<=right?r.right+8:r.left-w-8;
   y=clamp(r.top,10,Math.max(10,innerHeight-h-10));
  }
  menu.style.left=x+'px';
  menu.style.top=y+'px';
 }
 function pop(at,label,items){
  const again=from===at;shut();if(again)return;
  from=at;at.setAttribute('aria-expanded','true');menu=el('div','odMenu');menu.setAttribute('role','group');menu.ariaLabel=label;menu.append(...items);
  ($('see').classList.contains('fs')?$('see'):document.body).append(menu);
  if(wide()){
   if(menu.querySelector('.feelForm'))placeNames(at);
   else TreeWide.seat(menu,at);
   (menu.querySelector('[aria-pressed=true]')||menu.querySelector('button')).focus({preventScroll:true});
   return
  }
  const r=at.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  menu.style.left=clamp(r.left,8,Math.max(8,innerWidth-w-8))+'px';menu.style.top=(r.bottom+h+8>innerHeight?Math.max(8,r.top-h-6):r.bottom+6)+'px';
  (menu.querySelector('[aria-pressed=true]')||menu.firstChild).focus({preventScroll:true})
 }
 document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target)&&!from.contains(e.target))shut()},true);
 document.addEventListener('keydown',e=>{
  if(!menu)return;
  if(e.key==='Escape'){e.stopPropagation();e.preventDefault();shut(true);return}
  if(!menu.contains(e.target)||menu.querySelector('form'))return;
  const all=[...menu.querySelectorAll('button')],i=all.indexOf(document.activeElement),to={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:all.length-1}[e.key];
  if(e.key==='Tab'){e.preventDefault();shut(true);return}
  if(to===undefined)return;e.preventDefault();e.stopPropagation();all[(to+all.length)%all.length].focus()
 },true);
 let vw=innerWidth,vh=innerHeight;addEventListener('resize',()=>{if(innerWidth===vw&&innerHeight===vh)return;vw=innerWidth;vh=innerHeight;shut()});      // #3281: 크기가 그대로인 알림에는 열린 메뉴를 닫지 않는다
 const choice=(text,on,act,k=NONE)=>{const b=button('',text,()=>{shut(true);act()});b.type='button';if(k<NONE)b.prepend(dot(k));b.setAttribute('aria-pressed',String(on));return b};
 function ways(at=go){
  const t=TreePage.tree;if(!t)return;const cur=way(t);
  pop(at,T('ordName'),able(t).map(w=>choice(kept()&&w==='put'?T('tw_putLong'):T(LONG[w]),w===cur,()=>{
   if(TreePage.tree!==t)return;if(wide()&&w==='feel'){sequence(t,at);return}if(w===cur)return;here.set(idOf(t),w);if(own(t))TreePage.look({seeOrder:w});TreePage.repaint()
  })))
 }
 // [느낌끼리 이어서]: 트리에 있는 느낌이 나오고, 누른 차례대로 이어진다. 고른 차례는 looks.feelOrder 에 남는다(넓은 화면).
 function sequence(t,at=go){
  const have=seqOf(t).filter(k=>t.moments.some(m=>mood(m)===k));let on=have.slice(),fresh=true;const row=el('div','fdRow'),box=el('div','feelOrd');
  const save=()=>{
   const looks={seeOrder:'feel',feelOrder:on.concat(have.filter(k=>!on.includes(k)))};here.set(idOf(t),'feel');
   if(own(t))TreePage.look(looks);else t.looks={...t.looks,...looks};TreeWide.free();TreePage.repaint()
  };
  const draw=(focus=-1)=>{row.replaceChildren(...have.map(k=>{
   const n=on.indexOf(k),b=button('fo'+(n<0?' off':''),'',()=>{
    if(fresh){on=[];fresh=false}const i=on.indexOf(k);i<0?on.push(k):on.splice(i,1);if(on.length===have.length-1)on.push(have.find(x=>!on.includes(x)));
    if(on.length===have.length){save();fresh=true}draw(k)
   });
   b.type='button';b.dataset.k=k;b.style.setProperty('--c',tints[k]);b.append(el('b','',n<0?'':String(n+1)),feelName(k));b.setAttribute('aria-pressed',String(n>=0));return b
  }));if(focus!==-1)row.querySelector('[data-k="'+focus+'"]')?.focus({preventScroll:true})};
  draw();box.append(el('p','',T('tw_seq')),row);save();pop(at,T(LONG.feel),[box])
 }
 function feels(){
  const t=TreePage.tree,m=TreePage.now;if(!own(t)||!m)return;const cur=mood(m);
  const had=word(m),rows=glyphs.map((g,k)=>choice(feelName(k),k===cur&&!had,()=>TreePage.feel(m.momentKey,k===cur&&!had?'':g),k)),other=!!had||cur===ETC;
  rows.push(choice(other?feelWord(m):T('feelMore')+' ＋',other,()=>more(had,(s,w)=>TreePage.feel(m.momentKey,s,w)),other?cur:ETC));
  if(wide()){const b=button('feelEdit',T('nw_rename'),()=>rename(t));b.type='button';rows.push(b)}
  pop(feel,T('feelPick'),rows)
 }
 // 느낌 다섯의 이름을 이 트리에서만 바꾼다(looks.feelNames). 비우면 처음 이름으로 돌아가고, 같은 이름 둘은 두지 않는다.
 function rename(t){
  shut();const form=el('form','feelForm'),ins=glyphs.map((_,k)=>{const l=el('label'),i=el('input');i.value=feelName(k);i.maxLength=8;i.autocomplete='off';i.placeholder=i.ariaLabel=first(k);l.append(dot(k),i);return i}),done=button('yes',T('nw_save'));done.type='submit';
  form.append(...ins.map(i=>i.parentNode),el('small','',T('nw_where')),done);
  form.onsubmit=e=>{
   e.preventDefault();const names={},used=new Set;
   ins.forEach((i,k)=>{const v=i.value.replace(/[<>&"'\x60]/g,'').replace(/\s+/g,' ').trim(),n=v&&!used.has(v)?v:first(k);used.add(n);if(n!==first(k))names[k]=n});
   shut(true);if(TreePage.tree!==t)return;TreePage.look({feelNames:names});TreePage.repaint()
  };
  form.addEventListener('keydown',e=>{if(e.key!=='Escape'&&e.key!=='Tab')e.stopPropagation()});pop(feel,T('nw_rename'),[form]);ins[0].focus({preventScroll:true});ins[0].select()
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
  feel.replaceChildren(...(k<NONE?[dot(k),feelWord(m)]:[T('feelPick')]));feel.ariaLabel=mine?LT.list(T('feelPick'),k<NONE?feelWord(m):''):feelWord(m);
  if(mine&&wide())feel.insertAdjacentHTML('beforeend',TreeWide.DOWN);
  if(mine)feel.setAttribute('aria-expanded',String(from===feel));else feel.removeAttribute('aria-expanded');
  go.hidden=some.length<2||t.moments.length<2;go.replaceChildren(kept()&&w==='put'?T('tw_put'):T(SHORT[w]),el('b','odMore',wide()?'':'▾'));go.lastChild.setAttribute('aria-hidden','true');if(wide())go.lastChild.innerHTML=TreeWide.DOWN;      // 기호는 따로 둔다: 사전의 글이 한 덩어리로 남아야 번역을 기다리는 글로 센다
  go.ariaLabel=T('ordName')+' · '+(kept()&&w==='put'?T('tw_putLong'):T(LONG[w]));go.setAttribute('aria-expanded',String(from===go));paintExtra(w);
  const say=tried?T('triedNote'):'';if(note.textContent!==say)note.textContent=say;note.hidden=!tried;
  const lists=typeof Playlist==='object'&&Playlist.paint(t);if(lists&&!row.contains(Playlist.chips[0]))note.before(...Playlist.chips);      // #3105 목록에 담기 · 빼기(playlist.js)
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
 // 느낌 하나만 볼 때 그 느낌이 아닌 순간의 그림은 흐려진다(넓은 화면의 느낌 줄). 되돌릴 때는 우리가 흐리게 한 것만 푼다.
 function dim(t,roots){
  const k=wide()?TreeWide.only:-1,keep=new Set();
  if(t&&k!==-1){
   const by=new Map();t.moments.forEach((m,i)=>by.set(m.id,[...(by.get(m.id)||[]),i]));
   for(const r of roots)for(const im of r.querySelectorAll('img')){const i=whose(im,t,by);if(i<0||mood(t.moments[i])===k)continue;const b=im.closest('[data-pick],button')||im;if(b!==r){keep.add(b);if(!b.dataset.dim){b.dataset.dim='1';b.style.transition='opacity .25s';b.style.opacity='.16'}}}
  }
  for(const r of roots)r.querySelectorAll('[data-dim]').forEach(b=>{if(!keep.has(b)){delete b.dataset.dim;b.style.opacity=''}})
 }
 function put(){
  const t=TreePage.tree,w=way(t),roots=[host,host.lime?.box.isConnected?host.lime.el:null].filter(Boolean),keep=new Set();
  if(t&&w!=='put'){
   const by=new Map();t.moments.forEach((m,i)=>by.set(m.id,[...(by.get(m.id)||[]),i]));
   for(const r of roots)for(const im of r.querySelectorAll('img')){
    const i=whose(im,t,by);if(i<0)continue;
    const m=t.moments[i],k=mood(m),text=w==='day'?when2(t,m)?small(when2(t,m)):'':k<NONE?feelWord(m):'';if(!text)continue;
    // 자리를 차지하지 않는 감싸개(display:contents)면 그 바깥 칸에 붙인다. 접혀 있어 보이지 않는 그림은 건너뛴다.
    let box=im.closest('.frame,.thumb,.film')||im.closest('button,[data-pick]')||im.parentElement;while(box&&!box.offsetWidth&&box!==r&&!box.matches('button,[data-pick]'))box=box.parentElement;
    if(!box?.offsetWidth||box===r||keep.has(box))continue;keep.add(box);
    const tight=box.offsetWidth<72,big=wide(),sign=w+text+tight+big,had=box.querySelector(':scope>.odMark');if(had?.dataset.s===sign)continue;had?.remove();
    if(getComputedStyle(box).position==='static')box.style.position='relative';
    const b=el('i','odMark');b.dataset.s=sign;b.title=text;b.setAttribute('aria-hidden','true');b.style.cssText='position:absolute;left:50%;bottom:'+(tight?1:5)+'px;translate:-50% 0;z-index:7;display:flex;align-items:center;gap:4px;width:auto;height:auto;margin:0;padding:'+(tight?'1px 5px':'3px 8px')+';border:0;border-radius:10px;background:#fffdf8;color:#23211c;font-size:'+(tight?11:12.5)+'px;font-weight:780;font-style:normal;line-height:1.25;letter-spacing:-.03em;white-space:nowrap;pointer-events:none;text-shadow:none;box-shadow:0 1px 5px #0005';
    if(big&&host.dataset.shape==='path'){keep.delete(box);continue}      // 감정길에는 날짜와 느낌이 이미 적혀 있다
    if(big&&w==='day')b.style.cssText+=';padding:'+(tight?'1px 5px':'3px 9px')+';border-radius:11px;font-size:'+(tight?11:13)+'px;font-weight:800;bottom:'+(tight?-3:6)+'px;box-shadow:0 2px 8px #0004';
    if(big&&w==='feel'){      // 넓은 화면(디자인 v7.12 의 Marks): 느낌 색 테두리와 점
     const dot=el('i');b.style.cssText='position:absolute;inset:0;z-index:5;margin:0;width:auto;height:auto;box-sizing:border-box;border:'+(tight?3:5)+'px solid '+tints[k]+';border-radius:inherit;background:none;pointer-events:none';
     dot.style.cssText='position:absolute;box-sizing:border-box;margin:0;border-radius:50%;box-shadow:0 1px 5px #0005;background:'+tints[k]+';'+(tight?'right:-3px;top:-3px;width:13px;height:13px;border:2px solid #fff':'right:1px;top:1px;width:18px;height:18px;border:3px solid #fff');b.append(dot)
    }else if(w==='feel'){const d=el('i');d.style.cssText='flex:none;position:static;width:9px;height:9px;margin:0;border:0;border-radius:50%;background:'+tints[k];b.append(d);if(tight){b.style.padding='3px';b.style.borderRadius='50%'}else b.append(text)}else b.textContent=text;
    box.append(b)
   }
  }
  for(const r of roots)r.querySelectorAll('.odMark').forEach(b=>{if(!keep.has(b.parentElement))b.remove()});
  dim(t,roots)
 }
 return {skin,way,sort,able,paint,shut,fit,when:when2,ways,bind(at){extra.push(at);return at},get busy(){return !!menu}}
})();
