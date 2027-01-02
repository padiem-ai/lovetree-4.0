'use strict';
// 넓은 화면(761px 이상)의 메모: 확정 디자인 11판의 notes.js · look12.js · memobig.js · ease.js(느낌 한꺼번에 고르기)를 옮겼다. 좁은 화면은 /v5/memo.js 그대로다.
//   모양 넷(포스트잇 · 편지지 · 전광판 · 예능 자막)과 종류는 look12.js 한 벌을 쓴다(#3376). 고르면 그 순간에만 남고 [이 트리 모두]는 트리 전체에 남는다.
//   고치기와 삭제도 그 종이 위에서 한다. 저장하지 못하면 쓴 글은 칸에 그대로 둔다.
//   한 줄 = 그 초에 남긴 한마디(ticks 의 {line, t}). 저장하는 길은 지금의 메모와 같다(Memo.put).
//   유튜브 재생기 위에는 아무것도 얹지 않는다. 테이프 · 전광판 · 예능 자막은 재생기 바로 아래의 제자리를 차지한다.
const NoteWide=(()=>{
 const {el,button}=LT,on=()=>TreeWide.on(),page=$('treePage'),phoneLayout=matchMedia('(max-width:760px), (orientation:landscape) and (max-height:500px) and (min-width:560px)');
 const TAPE=['#f4ff4f','#ff7eb6','#7dff9b','#ffb257'],MOST=2000;
 const PEN='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1.200-4.300L16.600 4.300l3.100 3.100L8.300 18.800Z"/><path d="M14.500 6.400l3.100 3.100"/></svg>';
 const WIDE='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>';
 const box=el('section','letter');box.id='letter';box.ariaLabel=T('note');
 const by=el('p','ltBy'),slot=el('div','ltSlot'),list=el('ol','ltRows'),none=el('p','ltNone',T('nw_none')),form=el('form','ltWrite'),head=el('span','ltHead'),shapes=el('span','mkShapes'),tools=el('span','ltTools'),input=el('input'),big=button('ltBig','',()=>openPad(m.momentKey),T('writeBig')),send=el('button','ltSend');
 input.maxLength=200;input.autocomplete='off';input.spellcheck=false;send.type='submit';send.innerHTML=PEN;send.ariaLabel=T('note');big.type='button';big.innerHTML=WIDE;big.append(T('nw_pad'));shapes.setAttribute('role','group');shapes.ariaLabel=T('r12_shapes');
 // 모양 종류 고르는 판 · 고치기와 삭제 · 고치는 칸과 저장/취소
 const mkPop=el('div','mkPop'),mkDo=el('span','mkDo'),mkActs=el('span','mkActs'),mkTa=el('textarea','mkEdit');
 const pen=button('mkPen','',()=>void editStart(),T('r12_edit')),bin=button('mkBin','',()=>void wipeMemo(),T('r12_del'));
 pen.type=bin.type='button';pen.className='mkPen';bin.className='mkBin';mkDo.append(pen,bin);mkDo.hidden=true;mkPop.hidden=true;mkActs.hidden=true;
 mkTa.maxLength=MOST;mkTa.placeholder=T('r12_ph');mkTa.ariaLabel=T('r12_memo');mkTa.spellcheck=false;mkTa.hidden=true;
 const okB=button('on',T('commentSave'),()=>void saveEdit()),noB=button('',T('cancel'),()=>cancelEdit());okB.type=noB.type='button';mkActs.append(noB,okB);
 head.append(shapes,mkActs,tools);form.append(head,input,big,send);box.append(by,slot,list,none,form,mkPop,mkDo);list.after(mkTa);
 const rail=el('div'),sub=el('div');rail.id='tapeRail';sub.id='subLine';rail.hidden=sub.hidden=true;$('seeStage').after(rail,sub);
 const swap=$('say').querySelector('.swap');
 let tree=null,m=null,rows=[],view='letter',lit=-2,froze=null,sig='',shown=false,said9='\0',ui={open:false},editing='',editText='';
 // look12.js 는 이 화면을 처음 그릴 때에만 받는다(첫 문서의 크기는 그대로다).
 let Look=null,lookJob=null;
 const getLook=()=>lookJob??=import('/v51/look12.js').then(async got=>{await got.ready;Look=got;named();if(tree&&shown&&on())draw(tree,m,true);return got},err=>{lookJob=null;throw err});
 // 이 이름들은 look12.js 와 함께 오는 낱말이라, 받은 뒤에 다시 붙인다
 const named=()=>{if(Lang.now==='ko'&&!TreeWide.old)send.ariaLabel='속마음';shapes.ariaLabel=T('r12_shapes');pen.ariaLabel=pen.title=T('r12_edit');bin.ariaLabel=bin.title=T('r12_del');mkTa.placeholder=T('r12_ph');mkTa.ariaLabel=T('r12_memo')};
 // 저장하지 못했거나 쓰다 만 고친 글. 이 탭에만 두고, 저장하거나 그만두면 비운다.
 const Unsent=(()=>{const KEY='lt51.noteEdit',read=()=>{try{return JSON.parse(sessionStorage.getItem(KEY)||'{}')||{}}catch{return{}}};return{get:k=>{const v=read()[k];return typeof v==='string'?v:''},set(k,v){const all=read();if(v)all[k]=v;else delete all[k];try{if(Object.keys(all).length)sessionStorage.setItem(KEY,JSON.stringify(all));else sessionStorage.removeItem(KEY)}catch{}}}})();
 const eSlot=()=>(Store.nick||'')+'|'+(m?.momentKey||'');
 const own=()=>!!tree&&tree.mine&&!tree.mix,canWrite=()=>!!tree&&!tree.mix&&!tree.workKey&&(tree.mine||!tree.key);
 const rowsOf=x=>{const at=new Map((Array.isArray(x.ticks)?x.ticks:[]).map(k=>[k.line,k]));return String(x.memo||'').split('\n').map((text,i)=>({i,text:text.trim(),t:at.has(i)?at.get(i).t:null,who:at.get(i)?.who||''})).filter(r=>r.text)};
 // 시간 차례: 초를 찍지 않은 줄은 순간의 시작에 있는 것으로 본다.
 const tOf=r=>r.t??(m.whole?0:m.start||0),sorted=x=>rowsOf(x).map((r,n)=>({...r,n})).sort((a,b)=>(a.t??-1)-(b.t??-1)||a.n-b.n);
 // #3281: 모양 파일(look12.js)을 받기 전에도 글은 먼저 보여 준다. 기본 모양은 짧은 글 포스트잇 · 긴 글 편지지다.
 const plain=(t,m,memo)=>{const L=t?.looks||{},mv=m&&Array.isArray(L.mv?.[m.momentKey])?L.mv[m.momentKey]:null,ok=v=>v==='stick'||v==='letter'||v==='sub'||v==='tv';return [ok(mv?.[0])?mv[0]:ok(L.memoView)?L.memoView:memo.length>90||memo.split('\n').length>4?'letter':'stick','']};
 const tint=i=>TAPE[i%TAPE.length],stamp=t=>cutTime(Math.max(0,Math.floor(t))),keyOf=r=>String(Math.round(tOf(r)*10)/10)+'|'+r.i;
 // 떼어 둔 테이프는 내 트리에만 남는다. 남의 트리에서는 보는 동안만이다.
 const keep=part=>{if(own())TreePage.look(part);else tree.looks={...tree.looks,...part}};
 const peeled=()=>new Set((tree.looks?.tape?.[m.momentKey]||[]).map(String));
 function setPeeled(set){const tape={...(tree.looks?.tape||{})};if(set.size)tape[m.momentKey]=[...set];else delete tape[m.momentKey];keep({tape})}
 // 그 초로 간다. 아직 틀지 않았으면 이 순간을 튼다.
 const jump=t=>{if(TreePage.on)TreePage.seek(t);else TreePage.play(m.momentKey)};

 // ---------- 남기기 ----------
 async function add(text,t){
  text=String(text||'').replace(/\s+/g,' ').trim();if(!text||!m||!canWrite())return false;
  // 메모장이 이 순간을 펼쳐 두고 있으면 그 글의 끝에 잇는다. 쓰는 곳이 둘이면 뒤에 저장한 것이 앞의 것을 덮는다
  if(pad&&pad.key===m.momentKey){
   const p=pad,raw=p.text.replace(/\s+$/,''),at=raw?raw.length+1:0;if(at+text.length>MOST){LT.toast(T('memoIsFull'));return false}
   write(p,(raw?raw+'\n':'')+text,[...p.ticks.filter(x=>x.at<at),{at,t:Math.max(0,Math.round((Number(t)||0)*10)/10)}]);if(await savePad(p))TreePage.repaint();return true
  }
  const x=m,home=tree,base=String(x.memo||'').replace(/\s+$/,''),line=base?base.split('\n').length:0,memo=(base?base+'\n':'')+text;
  if(memo.length>MOST){LT.toast(T('memoIsFull'));return false}
  const wasEmpty=!String(x.memo||'').trim();
  const ok=await Memo.put(home,x,memo,[...(Array.isArray(x.ticks)?x.ticks:[]).filter(k=>k.line<line),{line,t:Math.max(0,Math.round((Number(t)||0)*10)/10)}]);
  if(ok&&TreePage.tree===home){
   if(wasEmpty&&Look)try{Look.first({t:home,m:x})}catch{}      // 처음 쓰는 순간은 마지막에 고른 모양으로
   TreePage.repaint();
   Reach.say(T('settingsSaved'))
  }
  return !!ok
 }
 // 비어 있으면 초가 재생을 따라가고, 쓰기 시작하면 그 초에 멈춘다.
 const time=()=>froze??(TreePage.on?TreePage.time:m?.start||0);
 input.addEventListener('input',()=>{if(input.value.trim()){if(froze==null)froze=time()}else froze=null});
 input.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing){input.value='';froze=null;input.blur()}e.stopPropagation()});
 let sending=null;
 const unsent=new Map(),here=()=>(tree?.key||'')+' '+(m?.momentKey||'');      // 못 남긴 줄은 그 순간의 것으로 둔다
 const commit=()=>sending||(sending=(async()=>{const text=input.value,t=time(),at=here();if(!text.trim())return false;input.value='';froze=null;if(await add(text,t))return true;if(here()!==at)unsent.set(at,[text,t]);else if(!input.value){input.value=text;froze=t}return false})().finally(()=>{sending=null}));
 form.addEventListener('submit',async e=>{e.preventDefault();if(await commit())input.focus({preventScroll:true})});

 // ---------- 메모를 모두에게 여는 것: 켜기 전에 한 번 묻는다. 처음 값은 나만 보기다 ----------
 const ask=el('dialog');ask.id='noteAsk';document.body.append(ask);ask.addEventListener('click',e=>{if(e.target===ask)ask.close()});
 async function setOpen(t,v){
  try{if(!await account.saveTreeExtrasStrict(t.key,{memoOpen:v}))throw Error('save');t.memoOpen=v;Store.load().catch(()=>{});LT.toast(T(v?'memoShown':'memoHidden'))}
  catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
  if(TreePage.tree===t)TreePage.repaint();if(pad&&pad.tree===t)paintOpen()
 }
 function toggleOpen(t){
  if(t.memoOpen){void setOpen(t,false);return}
  const no=button('line',T('cancel'),()=>ask.close()),yes=button('yes',T('nw_askYes'),()=>{ask.close();void setOpen(t,true)}),acts=el('div','naActs');acts.append(no,yes);
  ask.replaceChildren(el('h2','',T('nw_ask')),el('p','',T('nw_askSay')),acts);ask.showModal();no.focus()
 }

 // ---------- 그리기 ----------
 // 종류 판은 화면(창) 기준으로 띄워 모양 줄을 가리지 않게 한다(종이 상자가 overflow:hidden 이라 안에 두면 잘린다).
 function placePop(){
  if(mkPop.hidden)return;const r=shapes.getBoundingClientRect(),w=Math.max(220,Math.min(470,innerWidth-16));
  mkPop.style.width=w+'px';mkPop.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';
  const h=mkPop.offsetHeight||56;
  mkPop.style.top=(r.top-h-8>=8?r.top-h-8:Math.min(innerHeight-h-8,r.bottom+8))+'px';
 }
 addEventListener('resize',()=>{if(!mkPop.hidden)placePop()});
 document.addEventListener('pointerdown',e=>{if(!mkPop.hidden&&!mkPop.contains(e.target)&&!shapes.contains(e.target)){ui.open=false;mkPop.hidden=true;mkPop.replaceChildren()}},true);
 // 모양 · 종류를 고른 뒤: 다시 그리고, 누르던 단추 자리를 지킨다. 종이 색이 바뀌면 html[data-paper] 도 함께 맞춘다.
 function again(pick){
  if(tree&&m&&on()&&shown)draw(tree,m,true);
  try{if(typeof BigWide==='object'&&BigWide.sync)BigWide.sync(tree)}catch{}
  if(pick)box.querySelector('[data-pick="'+CSS.escape(pick)+'"]')?.focus({preventScroll:true});
 }
 function draw(t,now,show){
  if(!on()){out();return}
  // 쓰다 만 한 줄은 그 순간의 것이다. 다른 순간으로 가면 비운다(새로 읽은 같은 순간이면 그대로 둔다)
  const was=here();tree=t;m=now;shown=!!show;
  if(here()!==was){[input.value,froze]=unsent.get(here())||['',null];unsent.delete(here());if(editing&&editing!==m.momentKey){editing='';editText=''}}if(pad)follow(pad);
  page.classList.toggle('noted2',show);
  if(!show){const typing=form.contains(document.activeElement)&&document.activeElement.closest('.swap');$('say').prepend(swap);if(typing)swap.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});rail.hidden=sub.hidden=true;return}
  const ready=!!Look;if(!ready)void getLook().catch(()=>{});      // 모양 규칙(look12.js)을 받는 동안에도 글은 먼저 그린다
  if(ready){pen.innerHTML=Look.svg('pen');bin.innerHTML=Look.svg('bin')}
  if(box.parentElement!==$('paperSlot'))$('paperSlot').replaceChildren(box);
  if(swap.parentElement!==form){const back=swap.contains(document.activeElement);form.prepend(swap);if(back)swap.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})}
  const x={t,m},w=canWrite(),mine=own(),ed=!!editing&&editing===m.momentKey,memo=String(m.memo||'').trim();
  const [v,k]=ready?Look.lookOf(x,memo):plain(t,m,memo);
  view=v;rows=sorted(m);page.dataset.memo=v==='tv'?'sub':v;
  if(ready){Look.wear(box,v,k);Look.wear(sub,v,k)}else{box.dataset.view=v;delete box.dataset.paper;delete box.dataset.led;delete box.dataset.tv}
  sub.className='mkSub';said9='\0';
  box.classList.toggle('canDo',ready&&mine&&!!rows.length);box.classList.toggle('edit9',ready&&ed);
  const pick=ready&&shapes.contains(document.activeElement)?document.activeElement.dataset.pick:'',pick2=ready&&mkPop.contains(document.activeElement)?document.activeElement.dataset.pick:'';
  if(ready&&mine){const st=Look.picker(x,ui,ed?editText:memo);shapes.replaceChildren(...Look.shapes(st,again));if(ui.open){mkPop.hidden=false;mkPop.replaceChildren(Look.kinds(st,again));placePop()}else{mkPop.hidden=true;mkPop.replaceChildren()}}
  else{shapes.replaceChildren();mkPop.hidden=true;mkPop.replaceChildren()}      // 남의 트리이거나 모양 규칙을 받기 전: 주인이 고른 그대로 보이고 바꾸는 줄은 없다
  if(pick)shapes.querySelector('[data-pick="'+CSS.escape(pick)+'"]')?.focus({preventScroll:true});if(pick2)mkPop.querySelector('[data-pick="'+CSS.escape(pick2)+'"]')?.focus({preventScroll:true});
  tools.replaceChildren();
  if(mine&&t.key&&ServerApi.mode()==='server'){const b=button('ltOpen',T('note')+' · '+T(t.memoOpen?'public':'onlyMe'),()=>toggleOpen(t));b.type='button';b.setAttribute('aria-pressed',String(!!t.memoOpen));tools.append(b)}
  input.hidden=send.hidden=!w||ed;
  big.hidden=!(w&&TreePage.can().edit)||ed;
  mkActs.hidden=!ed||!ready;mkTa.hidden=!ed||!ready;mkDo.hidden=!ready||!mine||!rows.length||ed;
  if(ed&&ready){if(mkTa.dataset.for!==m.momentKey){mkTa.dataset.for=m.momentKey;mkTa.value=editText}}else{mkTa.removeAttribute('data-for');mkTa.value=''}
  input.placeholder=T(w&&!t.mine?'nw_toMine':'leaveAWord');input.ariaLabel=input.placeholder;
  // 남의 트리: 주인이 공개한 메모. 누구의 것인지 적는다
  by.hidden=w||!rows.length;if(!by.hidden){const who=typeof t.who==='string'?t.who:'',pal=who.startsWith('lemon:'),i=el('img');i.alt='';i.src=LT.lemon(t.characterId||(pal?who.slice(6):'wave'));const o=el('span','ltOwner');o.append(i,pal?'':who);by.replaceChildren(o)}
  none.hidden=w||!!rows.length;
  // 포스트잇은 줄 목록을 함께 보여 준다(남의 트리도 글을 읽을 수 있게). 전광판 · 예능 자막은 내 트리에서만 줄을 함께 보인다.
  list.hidden=(!rows.length||ed||(ready&&Look.under(v)&&!mine));lit=-2;      // 모양 파일을 받기 전에는 남의 전광판·자막 글도 줄로 먼저 보여 준다
  list.replaceChildren(...rows.map((r,i)=>{
   const li=el('li');li.dataset.line=String(r.i);
   if(r.t!=null){const b=button('ltTime',stamp(r.t),()=>{jump(tOf(r));mark(i,true)},T('playFrom',stamp(r.t)));b.type='button';li.append(b)}
   li.append(el('span','ltText',r.text));if(r.who)li.append(el('em','ltWho',r.who));
   if(mine&&TreePage.can().tray){const off=button('ltOff',T('tearOff'),()=>{void Memo.tearLine(m.momentKey,r.i,li.getBoundingClientRect())});off.type='button';li.append(off)}
   if(w&&TreePage.can().edit)li.addEventListener('dblclick',e=>{if(!e.target.closest('button'))openPad(m.momentKey)});return li
  }));
  if(!ready){rail.hidden=slot.hidden=true;sub.hidden=true;return}
  rail.hidden=slot.hidden=v!=='stick';sub.hidden=(v!=='sub'&&v!=='tv')||(!rows.length&&!ed);sig='';if(v!=='stick'){rail.replaceChildren();slot.replaceChildren()}
  live()
 }
 // 좁은 화면으로 돌아간다: 고르는 칸을 제자리에 두고 넓은 화면의 것은 거둔다
 function out(){
  page.classList.remove('noted2');delete page.dataset.memo;if(swap.parentElement!==$('say'))$('say').prepend(swap);swap.querySelector('[data-strip=flow]').hidden=false;
  if(box.isConnected)box.remove();rail.hidden=sub.hidden=true;editing='';editText='';mkTa.hidden=true;mkPop.hidden=true;if(pad)void closePad(true)
 }
 function mark(i,go=false){
  if(i===lit&&!go)return;lit=i;[...list.children].forEach((li,k)=>li.classList.toggle('now',k===i));
  const li=list.children[i];if(!li||!go&&list.scrollHeight<=list.clientHeight)return;
  const top=li.offsetTop-list.offsetTop;if(go||top<list.scrollTop||top+li.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTo({top:Math.max(0,top-list.clientHeight/2+li.offsetHeight/2),behavior:reduced()?'auto':'smooth'})
 }
 // 붙이기: 그 초가 되면 메모지가 붙고, 떼면 색 테이프만 남는다. 테이프를 누르면 그 장면으로 가며 다시 붙는다
 function tapes(cur){
  const gone=peeled(),r=cur>=0?rows[cur]:null,want=r&&!gone.has(keyOf(r))?keyOf(r):'',s=[...gone].join()+'>'+want+'>'+rows.length;if(s===sig)return;sig=s;
  rail.replaceChildren(...rows.map((x,i)=>{if(!gone.has(keyOf(x)))return null;const b=button('tape',stamp(tOf(x)),()=>{const g=peeled();g.delete(keyOf(x));setPeeled(g);sig='';jump(tOf(x));tapes(i)},LT.list(T('note'),stamp(tOf(x))));b.style.setProperty('--tc',tint(i));return b}).filter(Boolean));
  if(!want){slot.replaceChildren(el('p','stWait',T(!rows.length?'nw_first':gone.size>=rows.length?'nw_off':'nw_wait')));return}
  const note=button('stNote','',()=>{if(note.dataset.off)return;note.dataset.off='1';const end=()=>{const g=peeled();g.add(want);setPeeled(g);sig='';live()};if(reduced()){end();return}note.classList.add('peel');setTimeout(end,250)},LT.list(T('tearOff'),r.text));
  note.style.setProperty('--tc',tint(cur));note.append(el('i','',stamp(tOf(r))),el('span','',r.text),el('small','',T('tearOff')));slot.replaceChildren(note)
 }
 // 재생을 따라간다
 function live(){
  if(!Look||!box.isConnected||!m||$('paperSlot').hidden)return;const t=TreePage.on?TreePage.time:0;let cur=-1;rows.forEach((r,i)=>{if(tOf(r)<=t+.25)cur=i});
  if(view==='letter')mark(TreePage.on?cur:-1);
  else if(view==='sub'||view==='tv'){
   if(editing&&editing===m.momentKey)return;      // 고치는 동안에는 쓰고 있는 줄을 그대로 보여 준다(아래 oninput)
   const text=rows.length?Look.rowAt(rows,t,m.start||0):'';if(text!==said9){said9=text;Look.say(sub,text)}
  }
  else tapes(cur)
 }
 // ---------- 그 자리에서 고치고 삭제한다 ----------
 async function editStart(){
  if(!m||!tree||!own()||editing||!Look)return;
  if(input.value.trim())await commit();if(!m||!tree)return;
  const x={t:tree,m};editing=m.momentKey;editText=Unsent.get(eSlot())||String(m.memo||'');
  if(!String(m.memo||'').trim())Look.first(x);      // 처음 쓰는 순간은 마지막에 고른 모양으로
  draw(tree,m,true);mkTa.focus({preventScroll:true});mkTa.setSelectionRange(mkTa.value.length,mkTa.value.length)
 }
 function cancelEdit(){if(!editing)return;Unsent.set(eSlot(),'');editing='';editText='';if(tree&&m&&on()&&shown)draw(tree,m,true)}
 async function saveEdit(){
  if(!editing||!m||!tree||!Look)return false;
  const x={t:tree,m},v=Look.tidy(mkTa.value),was=String(m.memo||'').trim();editText=mkTa.value;
  if(v===was){Unsent.set(eSlot(),'');editing='';editText='';if(on())draw(tree,m,true);return true}
  const empty=!was;let ok=false;
  if(empty&&v)Look.first(x);
  ok=await Look.put(x,v,v?undefined:[]);
  if(ok){Unsent.set(eSlot(),'');editing='';editText='';if(tree&&m&&on()&&shown)draw(tree,m,true);try{if(typeof BigWide==='object'&&BigWide.sync)BigWide.sync(tree)}catch{}}
  else{Unsent.set(eSlot(),mkTa.value);LT.toast(T('r12_kept'))}      // 저장하지 못하면 쓴 글은 칸에 그대로 둔다
  return ok
 }
 async function wipeMemo(){
  if(!m||!tree||!own()||!Look)return;if(editing)return;
  if(input.value.trim())await commit();if(!m||!tree)return;
  const x={t:tree,m};Look.erase(x,()=>{if(tree&&m&&on()&&shown)draw(tree,m,true)})
 }
 mkTa.addEventListener('input',()=>{editText=mkTa.value;if(m)Unsent.set(eSlot(),mkTa.value);if(m&&!sub.hidden){const l=mkTa.value.slice(0,mkTa.selectionStart).split('\n').at(-1).trim();said9=l;Look?.say(sub,l,true)}});
 mkTa.addEventListener('keydown',e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();cancelEdit()}if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void saveEdit()}});

 // ---------- 메모장: 트리 자리에 펼쳐지는 큰 종이. 쓰는 동안 영상은 멈추지 않는다 ----------
 // 표시는 ticks 의 줄 번호로 남고, 쓰는 동안에는 글자 자리(at)로 들고 있다가 저장할 때 줄 번호로 바꾼다.
 const starts=s=>{const a=[0];for(let i=0;i<s.length;i++)if(s[i]==='\n')a.push(i+1);return a};
 function norm(raw){
  const src=String(raw||'').split('\n').map(s=>s.trim()),kept=[];let blank=0;src.forEach((s,i)=>{if(s){blank=0;kept.push(i)}else if(kept.length&&++blank<2)kept.push(i)});
  while(kept.length&&!src[kept.at(-1)])kept.pop();return {text:kept.map(i=>src[i]).join('\n').slice(0,MOST),map:new Map(kept.map((i,n)=>[i,n]))}
 }
 const whoIn=x=>x.who?{who:x.who}:{},toAt=(s,ticks)=>{const st=starts(s);return (ticks||[]).filter(x=>x.line<st.length).map(x=>({at:st[x.line],t:x.t,...whoIn(x)}))};
 const toLine=(raw,ticks)=>{const st=starts(raw),{map}=norm(raw),seen=new Set();return ticks.map(x=>({line:map.get(st.indexOf(x.at)),t:x.t,...whoIn(x)})).filter(x=>x.line!=null&&!seen.has(x.line)&&seen.add(x.line)).sort((a,b)=>a.line-b.line)};
 // 글이 바뀌면 표시도 제 줄을 따라간다. 줄 맨 앞이 없어진 표시는 없어진다.
 function shift(a,b,ticks){
  const n=Math.min(a.length,b.length);let p=0,s=0;while(p<n&&a[p]===b[p])p++;while(s<n-p&&a[a.length-1-s]===b[b.length-1-s])s++;
  const cut=a.length-s,d=b.length-a.length,used=new Set(),res=[];
  for(const x of ticks){let at=x.at;if(at>=cut)at+=d;else if(at>p)continue;at=at>0?b.lastIndexOf('\n',at-1)+1:0;if(at>=b.length||used.has(at))continue;used.add(at);res.push({...x,at})}
  return res.sort((x,y)=>x.at-y.at)
 }
 let pad=null;const kept=new Map();      // 화면을 떠나며 못 남긴 메모장의 글. 그 순간의 메모장을 다시 열면 돌아온다
 const idOf=p=>(p.tree.key||'')+' '+p.key;
 // 트리를 새로 읽거나 구간을 바꾸면 순간이 새 것으로 바뀐다. 번호로 지금의 순간을 다시 찾는다. 없어졌으면 false
 function hold(p){const t=TreePage.tree;if(!t||t!==p.tree&&(!t.key||t.key!==p.tree.key))return true;const x=TreePage.find(p.key);if(!x)return false;p.tree=t;p.m=x;return true}
 function write(p,text,ticks){p.text=text;p.ticks=ticks;p.ta.value=text;p.count.textContent=text.length+' / '+MOST;if(pad===p)drawPad()}
 const dirty=p=>norm(p.text).text!==p.base||!same(toLine(p.text,p.ticks),p.marks);
 // 메모장 밖에서 이 순간의 메모가 바뀌었을 때(떼기 · 여기에 붙이기 · 새로 읽기)
 function follow(p){
  const from=p.tree;if(!hold(p)||p.busy)return;const x=p.m,now=x.memo||'',old=p.base;if(now===old)return;
  if(from!==p.tree&&p.past.has(now)){x.memo=old;x.ticks=p.marks;return}      // 저장하기 전에 읽어 둔 옛 글이다
  const clean=!dirty(p);p.past.add(old);p.base=now;p.marks=x.ticks||[];
  if(clean){write(p,now,toAt(now,x.ticks));return}
  // 쓰던 글이 있으면 그 글을 살리고, 밖에서 뒤에 붙은 줄만 잇는다
  if(now.startsWith(old)){const raw=p.text.replace(/\s+$/,''),tail=now.slice(old.length).replace(/^\n/,''),at=raw.length+1,skip=now.length-tail.length;if(tail&&at+tail.length<=MOST)write(p,raw+'\n'+tail,[...p.ticks.filter(k=>k.at<at),...toAt(now,x.ticks).filter(k=>k.at>=skip).map(k=>({...k,at:k.at-skip+at}))])}
  queue(p)
 }
 const same=(a,b)=>JSON.stringify(a||[])===JSON.stringify(b||[]),lineAt=i=>i>0?pad.text.lastIndexOf('\n',i-1)+1:0;
 // 쓰기를 멈추면 0.7초 뒤에, 닫을 때는 바로 저장한다
 function queue(p=pad){p.said.textContent='';clearTimeout(p.later);p.later=setTimeout(()=>void savePad(p),700)}
 async function savePad(p){
  clearTimeout(p.later);p.later=0;if(p.busy){p.owed=true;return p.busy}
  if(!hold(p))return false;const part={memo:norm(p.text).text,ticks:toLine(p.text,p.ticks)};
  if(part.memo===(p.m.memo||'')&&same(part.ticks,p.m.ticks)){p.past.add(p.base);p.base=part.memo;p.marks=part.ticks;p.said.textContent=part.memo?T('savedMark'):'';return true}
  p.busy=(async()=>{if(TreePage.tree?.key!==p.tree.key){try{await account.change(p.tree.key,p.key,part);Object.assign(p.m,part);return true}catch{LT.toast(T('pleaseTryAgain'));return false}}return Memo.put(p.tree,p.m,part.memo,part.ticks)})();const ok=await p.busy;p.busy=null;
  if(ok){hold(p);Object.assign(p.m,part);p.past.add(p.base);p.base=part.memo;p.marks=part.ticks}      // 저장하는 사이 순간이 새 것으로 바뀌었어도 저장한 글이 남는다
  if(!ok)p.said.textContent=T('pleaseTryAgain');else if(!p.later)p.said.textContent=T('savedMark');if(p.owed){p.owed=false;return savePad(p)}return ok
 }
 function drawPad(){
  if(!pad)return;const {ta,mirror,rail:side,text,ticks}=pad;mirror.style.width=ta.clientWidth+'px';mirror.replaceChildren();let from=0;const marks=[];
  for(const x of ticks){mirror.append(text.slice(from,x.at));const i=el('i');mirror.append(i);marks.push([i,x]);from=x.at}mirror.append(text.slice(from)+'\u200b');
  side.replaceChildren(...marks.map(([i,x])=>{const b=button('tDot','',()=>{if(TreePage.now?.momentKey===pad.key&&TreePage.on)TreePage.seek(x.t);else TreePage.play(pad.key)},T('playFrom',stamp(x.t)));b.type='button';b.style.top=i.offsetTop+'px';return b}));
  side.style.translate='0 '+-ta.scrollTop+'px';caret()
 }
 function caret(){if(!pad)return;const v=pad.ticks.some(x=>x.at===lineAt(pad.ta.selectionStart));pad.tick.textContent=T(v?'unmarkLine':'markThisSecond');pad.tick.classList.toggle('on',v)}
 function tickLine(){
  if(!pad.text.trim())return;if(TreePage.now?.momentKey!==pad.key||!TreePage.on){TreePage.play(pad.key);return}      // 표시는 이 영상의 초여야 한다
  const at=lineAt(pad.ta.selectionStart),i=pad.ticks.findIndex(x=>x.at===at);if(i>=0)pad.ticks.splice(i,1);else{pad.ticks.push({at,t:Math.floor(TreePage.time)});pad.ticks.sort((a,b)=>a.at-b.at)}drawPad();queue()
 }
 function paintOpen(){const t=pad.tree,b=pad.open;b.hidden=!(t.key&&t.mine&&!t.mix&&ServerApi.mode()==='server');b.replaceChildren(el('span',t.memoOpen?'unseen':'',T('onlyMe')),el('span',t.memoOpen?'':'unseen',T('public')));b.setAttribute('aria-pressed',String(!!t.memoOpen));b.ariaLabel=LT.list(T('note'),T(t.memoOpen?'public':'onlyMe'))}
 function placePad(){
  if(!pad)return;const node=pad.node;
  if(!phoneLayout.matches){node.style.top=node.style.height=node.style.left=node.style.right='';return}
  const vv=window.visualViewport,end=Math.round(vv?vv.height+vv.offsetTop:innerHeight),card=document.getElementById('pkCard'),r=card?.getBoundingClientRect();
  const top=Math.round(r&&r.height>4?r.bottom+6:0);node.style.top=Math.max(0,top)+'px';node.style.height=Math.max(0,end-Math.max(0,top))+'px';
 }
 function openPad0(key){
  const t=TreePage.tree,x=t&&TreePage.find(key);if(!x||pad||(!on()&&!phoneLayout.matches)||!TreePage.can().edit)return;if(!tree)tree=t;if(!canWrite())return;
  const node=el('section','memoPad'),top=el('header','padHead'),body=el('div','padBody'),foot=el('footer','padFoot'),gut=el('div','padGutter'),open=button('padOpen','',()=>toggleOpen(t)),count=el('small','padCount'),ta=el('textarea'),mirror=el('div','padMirror'),side=el('div'),tick=button('padTick','',tickLine),said=el('small','padSaved');
  node.id='memoPad';node.ariaLabel=T('note');said.setAttribute('role','status');ta.maxLength=MOST;ta.value=x.memo||'';
  ta.placeholder=ta.ariaLabel=T('note');ta.spellcheck=false;mirror.setAttribute('aria-hidden','true');for(const b of [open,tick])b.type='button';
  pad={node,ta,mirror,rail:side,count,open,tick,said,tree:t,m:x,key,text:ta.value,ticks:toAt(ta.value,x.ticks),base:x.memo||'',marks:x.ticks||[],past:new Set(),later:0,busy:null,owed:false};
  top.append(el('i','padGrip'),open,count);gut.append(side);body.append(ta,mirror,gut);tick.onpointerdown=e=>e.preventDefault();foot.append(tick,said,button('padDone',T('doneWriting'),()=>void closePad()));node.append(top,body,foot);
  ta.oninput=()=>{const was=pad.text;pad.text=ta.value;pad.ticks=shift(was,pad.text,pad.ticks);count.textContent=pad.text.length+' / '+MOST;drawPad();queue()};ta.onscroll=()=>{side.style.translate='0 '+-ta.scrollTop+'px'};ta.onkeyup=ta.onclick=ta.onselect=caret;
  ta.onkeydown=e=>{if(e.key==='Escape'&&!e.isComposing){void closePad()}e.stopPropagation()};
  if(phoneLayout.matches){document.body.append(node);document.documentElement.classList.add('memoBig')}else{$('seeTree').append(node);$('seeTree').classList.add('memoOn')}
  page.classList.add('padOn');paintOpen();drawPad();placePad();requestAnimationFrame(placePad);ta.focus({preventScroll:true});ta.setSelectionRange(pad.text.length,pad.text.length);ta.scrollTop=ta.scrollHeight;caret();if(pad.text)said.textContent=T('savedMark');
  const left=kept.get(idOf(pad));if(left){kept.delete(idOf(pad));write(pad,left.text,left.ticks);queue()}
  if(input.value.trim()&&m?.momentKey===key)void commit()      // 한 줄 칸에 쓰던 글은 메모장에 잇는다
 }
 // 저장이 된 뒤에 종이를 닫는다. 못 남겼으면 종이와 글을 그대로 두고 알린다. 화면을 떠날 때(leaving)는 먼저 거두고, 못 남긴 글은 들고 있는다
 const fold=()=>{pad=null;$('seeTree').classList.remove('memoOn');page.classList.remove('padOn');document.documentElement.classList.remove('memoBig')};
 async function closePad0(leaving=false){
  if(!pad)return;const p=pad;if(leaving){fold();p.node.remove()}else if(p.closing)return;p.closing=true;
  let ok=true;do ok=await savePad(p);while(ok&&dirty(p));p.closing=false;
  if(!ok&&(leaving||!hold(p)))kept.set(idOf(p),{text:p.text,ticks:p.ticks});
  if(leaving||pad!==p||!ok&&hold(p))return;fold();p.node.remove();
  if(TreePage.tree===p.tree){TreePage.repaint();if(big.isConnected&&!big.hidden)big.focus({preventScroll:true})}
 }
 // 57-2: 그림책의 재생 자리(사진 자리)가 메모장에 덮이면 재생기를 멈추고, 저장하거나 닫으면 그 순간 그 위치의 사진 자리로 돌아와 이어 튼다. 초점은 연필로.
 const curBook=()=>{const l=$('treeShape').lime,el=l&&l.el;return el&&el.padCover?el:null};
 function openPad(key){
  const book=curBook();if(book)book.padCover();
  openPad0(key);
  if(!pad&&book)book.padRestore();
 }
 async function closePad(leaving=false){
  const book=curBook(),was=!!book?.bookPad;
  await closePad0(leaving);
  if(leaving&&book?.bookPad)book.bookPad=false;
  if(was&&!leaving&&!pad&&book?.bookPad){
   book.padRestore();
   const pen=book.querySelector('[data-pen]');if(pen)pen.focus({preventScroll:true});
   else if(big.isConnected&&!big.hidden)big.focus({preventScroll:true});
  }
 }
 addEventListener('resize',()=>{drawPad();placePad()});window.visualViewport?.addEventListener('resize',placePad);window.visualViewport?.addEventListener('scroll',placePad);

 // ---------- 떼어 둔 메모: 트리 아래의 노란 단추. 자리만 바꾸고 하는 일은 /v5/memo.js 그대로다 ----------
 const tray=$('memoTray'),home=document.createComment('');tray.before(home);const say=el('p','traySay',T('nw_traySay')),shut=button('trayShut','',()=>$('trayTab').click(),T('close')),name=el('span','trayName',T('nw_tray'));shut.type='button';shut.innerHTML=icon('close');
 function fit(){if(on()){$('seeMore').append(tray);$('trayCount').before(name)}else{home.after(tray);name.remove();say.remove();shut.remove();$('trayList').style.top=$('trayList').style.height='';out()}}
 function drawTray(){
  if(!on()||tray.hidden)return;const l=$('trayList');if(l.firstChild!==shut)l.prepend(shut,say);const s=$('treeShape');l.style.top=s.offsetTop+'px';l.style.height=s.offsetHeight+'px'
 }
 document.addEventListener('pointerdown',e=>{if(on()&&tray.classList.contains('open')&&!tray.contains(e.target))$('trayTab').click()});

 return {draw,open:toggleOpen,out,live,fit,tray:drawTray,commit,openPad,moved:(a,b,ticks)=>Array.isArray(ticks)&&ticks.length?toLine(b,shift(a,b,toAt(a,ticks))):[],near:t=>{if(view==='letter'&&rows.length&&box.isConnected){let best=0;rows.forEach((r,i)=>{if(Math.abs(tOf(r)-t)<Math.abs(tOf(rows[best])-t))best=i});mark(best,true)}},
  // 재생바의 메모 표시 색(붙이기일 때만 형광) 과 누르면 그 줄/테이프로: 디자인 11판 notes.js 의 tint · focus
  tint(t){if(!box.isConnected||view!=='stick')return '';const i=rows.findIndex(r=>Math.abs(tOf(r)-t)<.06);return i<0?'':tint(i)},
  focus(t){if(!box.isConnected)return;const i=rows.findIndex(r=>Math.abs(tOf(r)-t)<.06);if(i<0)return;if(view==='letter')mark(i,true);else if(view==='stick'){const g=peeled();if(g.delete(keyOf(rows[i]))){setPeeled(g);sig=''}live()}},
  get typing(){return box.isConnected&&!!input.value.trim()||!!pad||!!editing},
  // 쓰던 글: 폭이 넘나들 때 좁은 화면의 칸과 주고받는다. 화면이 먼저 좁아져 종이가 거둬졌어도 input 에 남은 글을 건넨다
  word(v){if(v==null)return input.value;input.value=v;froze=v.trim()?time():null},get padKey(){return pad?.key||''},drop(){input.value='';froze=null;editing='';editText='';ui.open=false;if(pad)void closePad(true);if(ask.open)ask.close();out();tree=m=null}}
})();
