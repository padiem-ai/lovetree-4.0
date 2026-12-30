'use strict';
// 메모 종이의 네 상태: 접힘(한 줄) · 펼침(세 줄) · 전부 · 뗌. 원본은 v7-1 의 감상 쪽지(app.js 376~415, 2972~3136)이고, 단추 글씨 대신 손으로 한다.
//   누르면 그 자리에서 쓴다. 접힌 귀퉁이를 누르면 펴고 접는다. 끌면 떨어진다.
//   다른 카드에 놓으면 그 카드에 붙고, 지도의 빈 곳에 놓으면 그 자리에 붙고, 서랍이나 바깥에 놓으면 서랍으로 간다.
// 접힘과 지도 위의 자리는 트리의 looks(fold · pins)에 남는다. 자리는 하트(가운데)를 기준으로 적는다.
const Memo=(()=>{
 const page=$('treePage'),box=$('memoTray'),tab=$('trayTab'),listBox=$('trayList');
 const phone=()=>innerWidth<=760;
 let carrying=false,writer=null,open=false,level=0;                // level: 폰의 판 0 손잡이만 · 1 반 · 2 끝까지
 // 종이를 옮기는 규칙(심기 전의 트리): serve.py 의 detach · attach · carry 와 같다.
 const at=(t,k)=>t.moments.find(m=>m.momentKey===k);
 const loosen=(t,m,key=newKey())=>{if(m.memo)t.loose.unshift({memoKey:key,text:m.memo,from:m.momentKey});m.memo=''};
 const rules={
   detach(t,from,key){loosen(t,at(t,from),key)},
   carry(t,from,to){const a=at(t,from),b=at(t,to),text=a.memo;loosen(t,b);b.memo=text;a.memo=''},
   attach(t,loose,to){const i=t.loose.findIndex(x=>x.memoKey===loose),[x]=t.loose.splice(i,1),m=at(t,to);loosen(t,m);m.memo=x.text},
   memo(t,key,text){at(t,key).memo=text},
   loose(t,key,text){t.loose=t.loose.map(x=>x.memoKey===key?{...x,text}:x).filter(x=>x.text)}
 };
 async function act(rule,a,b){
   const t=TreePage.tree,mixKey=t.mix&&TreePage.spot(a);
   if(t.mix)try{await account.change(mixKey,a,{memo:b});await Store.load()}catch{LT.toast(T('pleaseTryAgain'))}
   else await TreePage.change(key=>rule==='memo'?account.change(key,a,{memo:b}):account[rule](key,a,b),d=>{d.loose??=[];rules[rule](d,a,b)});
   await TreePage.refresh()
 }
 // ---------- 접고 펴기 ----------
 const fold=key=>TreePage.tree?.looks?.fold?.[key]||'';
 function setFold(key,v){const all={...TreePage.tree.looks?.fold};if(v)all[key]=v;else delete all[key];TreePage.look({fold:all});TreePage.repaint()}
 function pin(key,p){const all={...TreePage.tree.looks?.pins};if(p)all[key]=p;else delete all[key];TreePage.look({pins:all})}

 // ---------- 끌기 ---------- what: {from 또는 loose, text, node}
 function grab(e,what){
   if(e.button||carrying||!TreePage.can().edit)return;
   e.stopPropagation();e.preventDefault();
   const id=e.pointerId,x0=e.clientX,y0=e.clientY,r=what.node.getBoundingClientRect(),home=what.node.closest?.('#trayList');
   let ghost=null,to=null;
   const mark=next=>{if(to?.node===next?.node){to=next;return}to?.node?.classList.remove('landing');to=next;to?.node?.classList.add('landing')};
   const move=e=>{
     if(e.pointerId!==id)return;
     if(!ghost){
       if(Math.hypot(e.clientX-x0,e.clientY-y0)<6||!what.text||!TreePage.can().tray)return;
       carrying=true;ghost=LT.el('div','paper ghost',what.text);document.body.append(ghost);
       ghost.style.left=x0-Math.min(60,x0-r.left)+'px';ghost.style.top=y0-18+'px';what.node.classList.add('gone-from');
       try{page.setPointerCapture(id)}catch{}
       box.hidden=false;box.classList.add('catch');
       if(home&&(open||level))show(false);      // 서랍에서 꺼내 들면 서랍은 비켜 준다
     }
     ghost.style.translate=e.clientX-x0+'px '+(e.clientY-y0)+'px';
     mark(under(e.clientX,e.clientY,ghost))
   };
   const up=async e=>{
     if(e.pointerId!==id)return;
     for(const k of ['pointermove','pointerup','pointercancel'])removeEventListener(k,k==='pointermove'?move:up);
     if(!ghost){if(e.type==='pointerup')write(what);return}
     const goal=to;mark(null);ghost.remove();what.node.classList.remove('gone-from');box.classList.remove('catch');carrying=false;
     if(e.type==='pointercancel'||goal?.key&&goal.key===what.from){TreePage.repaint();return}
     if(goal?.key){if(what.loose)pin(what.loose,null);await act(what.from?'carry':'attach',what.from||what.loose,goal.key);return}
     const key=what.loose||newKey();
     if(goal?.spot)pin(key,goal.spot);else if(what.loose)pin(key,null);
     if(what.from)await act('detach',what.from,key);else TreePage.repaint();
     if(!goal?.spot){if(!phone())show(true);pulse()}
   };
   addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up)
 }
 // 손 아래에 있는 것: 카드 / 지도의 빈 곳 / 서랍. 영상이나 그 아래 종이에 놓으면 지금 보는 순간이다.
 function under(x,y,ghost){
   let el=document.elementFromPoint(x,y);
   if(el?.closest?.('#memoTray'))return {node:box};
   for(let inner;el?.shadowRoot&&(inner=el.shadowRoot.elementFromPoint(x,y))&&inner!==el;)el=inner;
   const card=el?.closest?.('[data-pick]')||el?.closest?.('.card[data-key]')?.querySelector('[data-pick]');
   if(card)return {key:TreePage.tree.moments[+card.dataset.pick]?.momentKey,node:card};
   if(el?.closest?.('#seeStage,#seg,#strip'))return {key:TreePage.now.momentKey,node:$('strip')};
   const spot=el&&Pins.spot($('treeShape'),el,ghost);
   return spot?{spot,node:ghost}:{node:box}
 }

 // ---------- 쓰기 ---------- 종이가 있던 자리에 쓰는 종이를 놓는다. 다른 곳을 누르거나 Enter 로 남기고(줄 바꿈은 Shift+Enter), Esc 로 그만둔다.
 function write({from='',loose='',text='',node}){
   if(writer||!from&&!loose)return;
   const r=node.getBoundingClientRect(),room=$('treeShape').getBoundingClientRect(),in2=r.left>=room.left-2&&r.right<=room.right+2&&r.top>=room.top-2&&r.bottom<=room.bottom+60,sheet=LT.el('div','paper writer'),input=LT.el('textarea');
   writer=sheet;input.value=text;input.maxLength=2000;input.rows=1;input.placeholder=T('note');input.ariaLabel=T('note');sheet.append(input);document.body.append(sheet);
   const from0=in2?room.left+6:10,to0=in2?room.right-6:innerWidth-10,w=Math.min(to0-from0,Math.max(240,r.width));
   sheet.style.cssText='width:'+w+'px;left:'+clamp(r.left,from0,to0-w)+'px;top:'+clamp(r.top,10,innerHeight-150)+'px';
   const grow=()=>{input.style.height='0';input.style.height=Math.min(150,input.scrollHeight)+'px'};
   input.oninput=grow;grow();input.focus();input.setSelectionRange(999,999);
   let over=false;
   const done=keep=>{
     if(over)return;over=true;writer=null;sheet.remove();
     const v=input.value.trim();
     if(keep&&v!==text){if(loose&&!v)pin(loose,null);act(loose?'loose':'memo',loose||from,v)}
   };
   input.onblur=()=>done(true);
   input.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();done(true)}if(e.key==='Escape'){e.stopPropagation();done(false)}}
 }
 const hand=(b,what)=>{what.node=b;b.onpointerdown=e=>{if(!e.target.closest('[data-own]'))grab(e,what)};b.onkeydown=e=>{if(e.target===b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();write(what)}};b.tabIndex=0;return b};
 // 영상 아래의 종이: 지금 보는 순간의 메모
 function paper(m,can){
   const text=m.memo||'';
   if(!can&&!text)return LT.el('p','noPaper',T('noNotesYet'));
   const b=LT.el('div','paper'+(text?'':' blank')),p=LT.el('p','',text||T('note')),key=m.momentKey,now=fold(key);
   b.append(p);b.dataset.fold=now;if(can)hand(b,{from:key,text});
   if(text){
     // 접힌 귀퉁이: 접힘 → 펼침 → (세 줄을 넘으면) 전부 → 접힘
     const ear=LT.button('ear','',()=>setFold(key,now==='x'?'':now==='o'?b.dataset.more?'x':'':'o'),now?T('fold'):T('unfold'));ear.dataset.own='';
     b.append(ear);requestAnimationFrame(()=>{const long=p.scrollHeight>p.clientHeight+2;if(now==='o'&&long)b.dataset.more='1';ear.hidden=!now&&!long})
   }
   return b
 }

 // ---------- 서랍(폰은 아래에서 올라오는 판) ----------
 const pulse=()=>{tab.classList.remove('pulse');void tab.offsetWidth;tab.classList.add('pulse')};
 const heights=()=>{
   const floor=innerHeight-(document.querySelector('#myhome.guest')?0:$('menu').offsetHeight),top=Math.max(64,$('seeStage').getBoundingClientRect().bottom+6),most=Math.max(47,floor-top);
   return [47,Math.min(Math.round(floor*.52),most),most]
 };
 function show(v){
   open=!!v&&!phone();level=phone()?Number(v)||0:0;
   const on=open||level>0;box.classList.toggle('open',on);tab.setAttribute('aria-expanded',on);
   box.style.height=phone()?heights()[level]+'px':''
 }
 let hold=null,slid=false;
 tab.onpointerdown=e=>{hold={y:e.clientY,h:box.offsetHeight};slid=false;try{tab.setPointerCapture(e.pointerId)}catch{}};
 tab.onpointermove=e=>{
   if(!hold||!phone()||!slid&&Math.abs(e.clientY-hold.y)<6)return;
   slid=true;box.classList.add('sliding');const h=heights();box.style.height=clamp(hold.h+hold.y-e.clientY,h[0],h[2])+'px'
 };
 tab.onpointerup=tab.onpointercancel=()=>{
   const was=hold;hold=null;box.classList.remove('sliding');if(!was||!slid)return;
   // 손을 놓으면 가장 가까운 단계에 붙는다.
   const h=heights(),now=box.offsetHeight;show(h.reduce((a,v,i)=>Math.abs(v-now)<Math.abs(h[a]-now)?i:a,0))
 };
 tab.onclick=()=>{if(slid){slid=false;return}show(phone()?(level+1)%3:!open)};
 function tray(tree){
   if(carrying)return;
   const all=tree.mine&&!tree.mix&&tree.loose||[],pins=tree.looks?.pins||{},list=all.filter(x=>pins[x.memoKey]?.m!==$('treeShape').dataset.shape);
   if(box.hidden!==!list.length){box.hidden=!list.length;if(!list.length)show(false)}
   page.classList.toggle('traying',!!list.length);
   $('trayCount').textContent=list.length;tab.ariaLabel=T('tornN',list.length);
   listBox.replaceChildren(...list.map(x=>{
     const m=at(tree,x.from),b=LT.el('article','tnote');
     if(m){
       // 어느 순간의 메모인지: 그림을 누르면 그 순간을 튼다.
       const head=LT.button('from','',()=>{if(phone())show(0);TreePage.play(m.momentKey)},T('playX',{x:LT.line(m)})),img=LT.pic(LT.el('img'),m);head.dataset.own='';
       img.alt='';head.append(img,LT.el('span','',m.note||m.videoTitle||''));b.append(head)
     }
     const acts=LT.el('span','tnActs'),here=LT.button('stickHere',T('stickHere'),e=>{e.stopPropagation();void stickHere(x)},T('stickHere')),del=LT.button('del',T('delete'),e=>{e.stopPropagation();void eraseLoose(x)},T('delete'));acts.dataset.own='';acts.append(here,del);
     b.append(LT.el('p','',x.text),acts);return hand(b,{loose:x.memoKey,text:x.text})
   }));
   if(phone()&&!hold)show(level)
 }
 // 서른 칸의 종이 자국도 같은 방법으로 잡는다.
 $('treeShape').addEventListener('pointerdown',e=>{const s=e.target.closest?.('.cell .slip');if(s)grab(e,{from:s.dataset.slip,text:s.title,node:s})},true);
 $('treeShape').addEventListener('click',e=>{if(e.target.closest?.('.cell .slip')){e.stopPropagation();e.preventDefault()}},true);
 // ---------- #3000 묶음 C: 쪽지(2판 notes.js 의 세 모양) ----------
 //   포스트잇(stick) · 편지지(letter) · 자막(sub). 한 줄 = 그 초에 남긴 한마디(ticks: [{line, t}]).
 //   3줄까지 보이고 접으면 쪽지가 접히며 영상이 커진다. 남의 트리는 공개한 메모만 보이고 쓰지 못한다.
 const NOTE_STYLES=['stick','letter','sub'],NOTE_KEYS={stick:'memoStick',letter:'memoLetter',sub:'memoSub'};
 const noteRows=m=>{const ticks=Array.isArray(m.ticks)?m.ticks:[],by=new Map(ticks.map(k=>[k.line,k]));return String(m.memo||'').split('\n').map((text,i)=>({i,text:text.trim(),t:by.has(i)?by.get(i).t:null,who:by.get(i)?.who||''})).filter(r=>r.text)};
 const stampOf=t=>{const v=Math.max(0,Math.floor(Number(t)||0));return Math.floor(v/60)+':'+String(v%60).padStart(2,'0')};
 // opt: {tree, m, canWrite, time(), onView(v), onFold(v), onAdd(text, t), onSeek(t), onAnniv()}
 function panel(opt){
  const {tree,m}=opt,view=NOTE_STYLES.includes(tree.looks?.memoView)?tree.looks.memoView:'letter';
  const folded=tree.looks?.memoFold==='off',rows=noteRows(m),w=!!opt.canWrite;
  const box=LT.el('div','notes '+view+(folded?' folded':rows.length>3?' three':''));
  box.dataset.noteView=view;
  // 세 모양 고르기 + 접기(접으면 영상이 커진다)
  const bar=LT.el('div','');bar.id='memoBar';
  NOTE_STYLES.forEach(v=>{
   const b=LT.button('',T(NOTE_KEYS[v]),()=>opt.onView(v),T(NOTE_KEYS[v]));
   b.type='button';b.dataset.noteStyle=v;b.setAttribute('aria-pressed',String(view===v));bar.append(b)
  });
  const fold=LT.button('memoFold',T(folded?'showMore':'close'),()=>opt.onFold(folded?'three':'off'),T(folded?'showMore':'close'));
  fold.type='button';fold.dataset.folded=String(folded);fold.setAttribute('aria-pressed',String(folded));bar.append(fold);
  // 줄: 초 단추(누르면 그 장면으로) + 한마디
  let lines=LT.el('ol','');
  if(rows.length){
   lines.append(...rows.slice(0,folded?1:3).map(r=>{
    const li=LT.el('li');li.dataset.line=String(r.i);
    const tick=r.t!=null
     ?Object.assign(LT.button('tick',stampOf(r.t),()=>opt.onSeek&&opt.onSeek(r.t),T('playFrom',stampOf(r.t))),{type:'button'})
     :LT.el('span','tick','·');
    li.append(tick,LT.el('span','txt',r.text));if(r.who)li.append(LT.el('span','said',r.who));
    if(w&&tree.mine&&!tree.mix&&typeof TreePage==='object'&&TreePage.can&&TreePage.can().tray){const off=LT.button('off',T('tearOff'),()=>{void tearLine(m.momentKey,r.i,li.getBoundingClientRect())},T('tearOff'));off.type='button';li.append(off)}
    return li
   }))
  }else{const li=LT.el('li','none-row');li.append(LT.el('span','txt',T('noNotesYet')));lines.append(li)}
  if(rows.length>3&&!folded){const more=LT.el('li','none-row');more.append(LT.el('span','txt','+'+(rows.length-3)));lines.append(more)}
  box.append(lines);
  if(w){
   const form=LT.el('form','');form.id='noteForm';
   const at=LT.el('span','at',stampOf(opt.time?opt.time():m.start||0)),input=LT.el('input');
   input.maxLength=200;input.autocomplete='off';input.spellcheck=false;input.placeholder=T('leaveAWord');input.ariaLabel=T('leaveAWord');
   const send=LT.el('button','',T('post2'));send.type='submit';
   let frozen=null;
   input.addEventListener('input',()=>{if(input.value.trim()){if(frozen==null)frozen=opt.time?opt.time():0}else frozen=null;at.textContent=stampOf(frozen??(opt.time?opt.time():0))});
   input.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.stopPropagation();input.value='';frozen=null;input.blur()}});
   box._tick=()=>{const t=frozen??(opt.time?opt.time():0);if(!input.value.trim())at.textContent=stampOf(t)};
   // 쓰던 줄을 지금 남긴다 — 모양 메뉴 · 모양 바꾸기가 부르면 저장을 기다린 뒤 바뀐다(수정목록 ②).
   input._commit=async()=>{
    const text=input.value.replace(/\s+/g,' ').trim();if(!text||!m)return false;
    const t=frozen??(opt.time?opt.time():0);
    if(await opt.onAdd(text,t)){input.value='';frozen=null;at.textContent=stampOf(opt.time?opt.time():t);return true}
    return false
   };
   form.onsubmit=e=>{e.preventDefault();input._commit()};
   form.append(at,input,send);box.append(form)
  }
  return wrap(box,bar);
 }
 function wrap(box,bar){const w=LT.el('div','notesWrap');w.append(bar,box);w._tick=box._tick;return w}
 // 그 순간의 메모를 바꿔 저장한다(자리 옮기기·떼기와 같은 길). ticks 는 [{line, t}] 모양 그대로.
 async function put(tree,m,text,ticks){
  const t=TreePage.tree;if(!t)return false;
  const clean=String(text||'').slice(0,2000);
  const part={memo:clean,ticks:Array.isArray(ticks)?ticks:[]};
  if(t.mix){try{await account.change(TreePage.spot(m.momentKey),m.momentKey,part);return true}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'));return false}}
  if(!t.mine){LT.toast(T('commentsOnlyPublic'));return false}
  if(!t.key){m.memo=clean;m.ticks=part.ticks;Store.edit(t,d=>{const x=d.moments.find(y=>y.momentKey===m.momentKey);if(x){x.memo=clean;x.ticks=part.ticks}});return true}
  try{
   // #3281: 5 의 메모는 트리 전용 값(순간 값)이다. 화면을 떠나며 남긴 글도 바로 서버에 닿게 그 길로 한 번만 보낸다.
   if(ServerApi.mode()==='server'&&typeof account.saveTreeExtrasStrict==='function'){
    const got=await account.saveTreeExtrasStrict(t.key,{moments:{[m.momentKey]:{memo:clean,ticks:part.ticks}}});
    if(!got)throw Error('save');
   }else await account.change(t.key,m.momentKey,part);
   m.memo=clean;m.ticks=part.ticks;Store.load().catch(()=>{});return true
  }
  catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'));return false}
 }
 // ---------- 한 줄 떼기 · 다시 붙이기 (142번) ----------
 const failToast=e=>{if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))};
 const serverMode=()=>typeof account==='object'&&typeof account.server==='function'&&account.server()&&typeof account.saveTreeExtrasStrict==='function';
 const synced=()=>{try{Store.load().catch(()=>{})}catch{}};
 const repaint=()=>{try{if(typeof TreePage==='object'&&TreePage.repaint)TreePage.repaint()}catch{}};
 async function serverPatch(t,patch){
  const got=await account.saveTreeExtrasStrict(t.key,patch);
  if(!got)throw Error('save');
  return got
 }
 function draftPatch(t,key,memo,ticks,loose){
  Store.edit(t,d=>{
   if(loose!==undefined)d.loose=loose;
   const x=at(d,key);if(x){if(memo!==undefined)x.memo=memo;if(ticks!==undefined)x.ticks=ticks}
  });
  if(loose!==undefined)t.loose=loose;
  const m=at(t,key);if(m){if(memo!==undefined)m.memo=memo;if(ticks!==undefined)m.ticks=ticks}
 }
 async function restoreTear(id,key,memo,ticks,loose0){
  const t=TreePage.tree;if(!t)return false;
  const m=at(t,key);if(!m)return false;
  const apply=()=>{t.loose=loose0.map(x=>({...x}));m.memo=memo;m.ticks=ticks};
  if(!t.key){draftPatch(t,key,memo,ticks,loose0.map(x=>({...x})));repaint();return true}
  if(serverMode()){
   try{await serverPatch(t,{loose:loose0,moments:{[key]:{memo,ticks}}});apply();synced();repaint();return true}
   catch(e){failToast(e);return false}
  }
  try{await account.loose(t.key,id,'');await account.change(t.key,key,{memo,ticks});apply();synced();repaint();return true}
  catch(e){failToast(e);return false}
 }
 // 한 줄만 떼어 서랍에 넣는다. 남은 줄의 초 표시(ticks)는 제 줄을 따라간다.
 async function tearLine(key,i,rect){
  const t=TreePage.tree;if(!t||!t.mine||t.mix)return false;
  const m=at(t,key);if(!m)return false;
  const memo=String(m.memo||''),ticks=Array.isArray(m.ticks)?m.ticks:[],lines=memo.split('\n'),text=lines[i];if(!text)return false;
  const loose0=Array.isArray(t.loose)?t.loose.map(x=>({...x})):[];
  const onlyOne=lines.filter(x=>x.trim()).length<2,id=newKey();
  const newLoose=[{memoKey:id,text:onlyOne?memo:text,from:key},...loose0];
  const newMemo=onlyOne?'':lines.filter((_,k)=>k!==i).join('\n');
  const newTicks=onlyOne?[]:ticks.filter(k=>k.line!==i).map(k=>({...k,line:k.line>i?k.line-1:k.line}));
  const apply=()=>{t.loose=newLoose;m.memo=newMemo;m.ticks=newTicks};
  if(!t.key){draftPatch(t,key,newMemo,newTicks,newLoose);repaint()}
  else if(serverMode()){
   try{await serverPatch(t,{loose:newLoose,moments:{[key]:{memo:newMemo,ticks:newTicks}}});apply();synced();repaint()}
   catch(e){failToast(e);return false}
  }else{
   try{
    await account.detach(t.key,key,id);
    await account.change(t.key,key,{memo:newMemo,ticks:newTicks});
    if(!onlyOne)await account.loose(t.key,id,text);
    apply();synced();repaint()
   }catch(e){failToast(e);return false}
  }
  LT.toast(T('noteOff'),[T('undo'),()=>{if(TreePage.tree===t)void restoreTear(id,key,memo,ticks,loose0)}],5000);
  return true
 }
 // 서랍의 메모를 지금 보는 순간의 지금 초에 붙인다. 있던 메모는 그대로 두고 그 아래에 이어진다.
 async function stickHere(x){
  const t=TreePage.tree,m=TreePage.now;if(!t||!m||!t.mine||t.mix)return false;
  const base=String(m.memo||'').replace(/\s+$/,''),line=base?base.split('\n').length:0,memo=(base?base+'\n':'')+x.text;
  if(memo.length>2000){LT.toast(T('memoIsFull'));return false}
  const ticks=[...(Array.isArray(m.ticks)?m.ticks:[]).filter(k=>k.line<line),{line,t:Math.max(0,Math.round((Number(TreePage.time)||m.start||0)*10)/10)}];
  const loose0=Array.isArray(t.loose)?t.loose:[],newLoose=loose0.filter(y=>y.memoKey!==x.memoKey),key=m.momentKey;
  const apply=()=>{t.loose=newLoose;m.memo=memo;m.ticks=ticks};
  if(!t.key){draftPatch(t,key,memo,ticks,newLoose)}
  else if(serverMode()){
   try{await serverPatch(t,{loose:newLoose,moments:{[key]:{memo,ticks}}});apply();synced()}
   catch(e){failToast(e);return false}
  }else{
   try{await account.change(t.key,key,{memo,ticks});await account.loose(t.key,x.memoKey,'');apply();synced()}
   catch(e){failToast(e);return false}
  }
  if(t.looks?.pins?.[x.memoKey])pin(x.memoKey,null);show(false);repaint();LT.toast(T('noteStuck'));
  return true
 }
 async function restoreLoose(loose0){
  const t=TreePage.tree;if(!t)return false;
  if(!t.key){draftPatch(t,'',undefined,undefined,loose0.map(x=>({...x})));repaint();return true}
  if(serverMode()){
   try{await serverPatch(t,{loose:loose0});t.loose=loose0.map(x=>({...x}));synced();repaint();return true}
   catch(e){failToast(e);return false}
  }
  return false
 }
 async function eraseLoose(x){
  const t=TreePage.tree;if(!t||!t.mine||t.mix)return false;
  const loose0=Array.isArray(t.loose)?t.loose.map(y=>({...y})):[],newLoose=loose0.filter(y=>y.memoKey!==x.memoKey);
  if(!t.key){draftPatch(t,'',undefined,undefined,newLoose);repaint()}
  else if(serverMode()){
   try{await serverPatch(t,{loose:newLoose});t.loose=newLoose;synced();repaint()}
   catch(e){failToast(e);return false}
  }else{
   try{await account.loose(t.key,x.memoKey,'');t.loose=newLoose;synced();repaint()}
   catch(e){failToast(e);return false}
  }
  LT.toast(T('noteGone'),[T('undo'),()=>{if(TreePage.tree===t)void restoreLoose(loose0)}],5000);
  return true
 }
 return {paper,tray,grab,write,put,panel,noteRows,tearLine,stickHere,shut:()=>show(false),get carrying(){return carrying},get busy(){return carrying||!!writer}}
})();

// 지도에 붙여 둔 메모. 마인드맵 · 러브트리는 가운데(하트)에서 잰 자리, 보드는 판의 백분율.
const Pins=(()=>{
 const maps={mind:['.field',520,422,1040,840],love:['.field',520,655,1040,840],board:['.pinboard',50,50,100,100]};
 return {
   // 놓은 자리
   spot(host,el,ghost){
     const id=host.dataset.shape,map=maps[id],area=map&&host.lime?.el.querySelector(map[0]);
     if(!area||!host.lime.el.contains(el)||el.closest('.zoom,.variant'))return null;
     const r=area.getBoundingClientRect(),g=ghost.getBoundingClientRect(),c=host.lime.el.querySelector('.canvas').getBoundingClientRect();
     const x=clamp(g.left+g.width/2,c.left+30,c.right-30),y=clamp(g.top+g.height/2,c.top+16,c.bottom-16);
     return {m:id,x:Math.round((x-r.left)/r.width*map[3]-map[1]),y:Math.round((y-r.top)/r.height*map[4]-map[2])}
   },
   draw(host,id,tree){
     const map=maps[id],area=map&&host.lime.el.querySelector(map[0]);if(!area)return;
     const unit=id==='board'?'%':'px';
     for(const x of tree.loose||[]){
       const p=tree.looks?.pins?.[x.memoKey];if(p?.m!==id)continue;
       const s=LT.el('em','slip pinned',x.text);s.dataset.slip='';s.dataset.loose=x.memoKey;
       s.style.left=map[1]+p.x+unit;s.style.top=map[2]+p.y+unit;area.append(s)
     }
   }
 }
})();
