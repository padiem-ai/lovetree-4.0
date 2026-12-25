'use strict';
// #3063 이야기책: 이야기 엮기(weave) · 책 보기(read) · 받은 책(receive, /v51/story?b=번호) · 보낸 책(sent).
// 서버에는 번호만 보낸다(server/v5-story-book-service.js): 트리, 넣을 순간(차례대로), 고른 메모, 표지. 책의 글과 영상은 서버가 저장된 트리에서 만든다.
const Storybook=(()=>{
 const {el,button}=LT,BASE='/api/v5/story-books',ID=/^sb\.[A-Za-z0-9_-]{43}$/;
 const WHY=[['hate','sfHate'],['sexual','sfSexual'],['privacy','sfPrivacy'],['spam','sfSpam'],['copyright','sfCopyright'],['other','sfOther']];
 const still=matchMedia('(prefers-reduced-motion: reduce)');
 const model=()=>import('/v51/storybook-model.mjs');
 const urlOf=id=>location.origin+'/v51/story?b='+encodeURIComponent(id);
 const day=t=>{const d=new Date(t);return Number.isFinite(d.getTime())?d.toLocaleDateString(document.documentElement.lang||'ko',{year:'numeric',month:'long',day:'numeric'}):''};
 const thumb=(src,cls='')=>{const m=src&&typeof src==='object'?src:{id:src,thumb:true};const i=LT.pic(el('img',cls),m);i.alt='';return i};
 const name=m=>m.title||T('sb_noTitle');
 const link=(cls,text,href)=>{const a=el('a',cls,text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a};

 // ---------- 서버와 말하기 ----------
 async function call(path,{method='GET',body,key='',wait=20000}={},fresh=false){
  const init={method,credentials:'same-origin',headers:{accept:'application/json'}};
  if(body!==undefined){init.headers['content-type']='application/json';init.body=JSON.stringify(body)}
  if(key)init.headers['idempotency-key']=key;
  if(typeof AbortSignal.timeout==='function')init.signal=AbortSignal.timeout(wait);
  let res,data=null;
  try{res=await fetch(path,init);if((res.headers.get('content-type')||'').includes('application/json'))data=await res.json()}
  catch{throw Object.assign(new Error('offline'),{status:0,code:'offline'})}
  if(res.status===401&&!fresh&&await fetch('/auth/refresh',{method:'POST',credentials:'same-origin'}).then(r=>r.ok,()=>false))return call(path,{method,body,key,wait},true);
  if(res.ok&&data)return data;
  const code=String(data?.error?.code||''),e=Object.assign(new Error('story'),{status:res.ok?0:res.status,code,wait:Number(data?.error?.retryAfterSeconds||res.headers.get('retry-after'))||0});
  ServerApi.notifySanction?.(code,res.status);
  throw e
 }
 const blocked=e=>e.code==='member_write_restricted'||e.code==='account_suspended';
 // 못 한 까닭을 서버가 알려 준 만큼만 적는다. 그 밖에는 화면마다의 말(other)을 쓴다.
 function reason(e,other){
  if(blocked(e))return T('sanctionBlocked');
  if(e.status===401)return T('sb_needLogin');
  if(e.status===429)return e.wait?T('sb_waitMin',Math.max(1,Math.ceil(e.wait/60))):T('sb_waitLater');
  if(!e.status)return T('sb_offline');
  return T(other)
 }

 // ---------- 창 ----------
 // 닫으면 브라우저가 연 단추로 초점을 돌려준다. Tab 은 창 안에서만 돈다.
 function sheet(id,label){
  const d=el('dialog','sb');d.id=id;d.setAttribute('aria-labelledby',label);document.body.append(d);
  d.addEventListener('keydown',e=>{
   if(e.key!=='Tab')return;
   const all=[...d.querySelectorAll('button,a[href],input,textarea')].filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length);
   if(!all.length){e.preventDefault();return}
   const on=document.activeElement,i=all.indexOf(on);
   if(e.shiftKey?i<=0:i===all.length-1){e.preventDefault();all.at(e.shiftKey?-1:0).focus()}
  });
  return d
 }
 const make=sheet('storyMake','smTitle'),read=sheet('storyRead','srTitle'),tell=sheet('storyTell','stTitle');
 function head(d,id,title,back=null){
  const h=el('header'),t=el('h2','',title);t.id=id;t.tabIndex=-1;
  if(back)h.append(button('sbIcon','‹',back,T('goBack')));
  const x=button('sbIcon','',()=>d.close(),T('close'));x.innerHTML=icon('close');
  h.append(t,x);return h
 }
 // 한 걸음을 그리고 제목으로 초점을 옮긴다(누른 단추가 사라져도 읽던 자리를 잃지 않게).
 function lay(d,id,title,back,body,foot=[]){
  cancelAnimationFrame(fillRaf);fillRaf=0;
  const b=el('div','sbBody'),f=el('footer','sbFoot');b.append(...body);f.append(...foot);
  d.replaceChildren(head(d,id,title,back),b,...(foot.length?[f]:[]));
  if(!d.open)d.showModal();
  d.querySelector('#'+id).focus({preventScroll:true})
 }
 const say=(cls,text)=>el('p',cls,text);
 const trouble=(text,again,...more)=>{const box=el('div','sbTrouble');box.setAttribute('role','alert');box.append(say('',text));const acts=el('div','sbActs');if(again)acts.append(button('line',T('loadFailedRetry'),again));acts.append(...more);if(acts.children.length)box.append(acts);return box};
 const loading=()=>{const p=say('sbSoft',T('loadingDots'));p.setAttribute('role','status');return p};
 async function copy(id,said){
  try{await navigator.clipboard.writeText(urlOf(id));said.textContent=T('linkCopied')}catch{said.textContent=T('couldntCopyTheLink')}
 }

 // ---------- 이야기 엮기 ----------
 let job=0,work=null,fillRaf=0;
 make.addEventListener('close',()=>{cancelAnimationFrame(fillRaf);fillRaf=0;++job;work=null});
 function weave(tree=null){
  if(!Store.nick){LT.login();return}
  LT.quiet();
  if(tree?.key)return void begin({key:tree.key,name:tree.name});
  const own=Store.trees.filter(t=>t.key&&t.mine!==false&&t.moments.length);
  lay(make,'smTitle',T('sb_pickTree'),null,own.length?[row(own.map(t=>{const li=el('li'),b=button('sbTree','',()=>begin({key:t.key,name:t.name}));b.append(thumb(t.moments[0]),el('b','',t.name),el('small','',T('momentsN',t.moments.length)));li.append(b);return li}))]:[say('sbSoft',T('sb_noTree'))],[button('line',T('sb_sentGo'),()=>sent())])
 }
 const row=items=>{const ul=el('ul','sbList');ul.append(...items);return ul};
 // 화면의 트리가 아니라 서버에 저장된 것을 읽는다. 책은 서버에 있는 것으로 만들어지기 때문이다.
 async function begin(t){
  const id=++job;work=null;
  lay(make,'smTitle',T('sb_title'),null,[loading()]);
  try{
   const [lib,ws,ex]=await Promise.all([model(),call('/api/workspace?features=bound-writes,delta-writes'),call('/api/v5/tree-extras?treeId='+encodeURIComponent(t.key))]);
   if(id!==job)return;
   const tree=(ws.state?.trees||[]).find(x=>x&&x.id===t.key);
   if(!tree){lay(make,'smTitle',T('sb_title'),null,[trouble(T('sb_treeGone'))]);return}
   const extras=ex.extras||null,full=lib.snapshot(tree,extras,tree.moments.map(m=>m.id));
   const order=full.moments.map(m=>m.id);
   work={t,lib,tree,extras,full,order,on:new Set(order.slice(0,lib.LIMITS.moments)),picked:new Set(),cover:'',busy:false};pickMemos()
  }catch(e){if(id===job)lay(make,'smTitle',T('sb_title'),null,[trouble(reason(e,'sb_loadFail'),()=>begin(t),...(e.status===401?[button('yes',T('logIn'),()=>LT.login())]:[]))])}
 }
 const words=m=>{const box=el('span','sbWords');if(m.note)box.append(el('span','sbNote',m.note));if(m.memo)box.append(el('span','sbMemo',m.memo));return box};
 const face=(m,i)=>{const f=el('span','sbFace');f.append(m.videoId?thumb(m.videoId):el('i','','↗'),el('b','',String(i+1)));return f};
 // 고르기: 책에 넣을 순간 · 차례 · 표지 · 메모를 한 목록에서 정한다. 줄은 한 번만 만들고 옮긴다(초점과 읽던 자리를 잃지 않게).
 function pickMemos(){
  const w=work,{full,lib}=w,most=lib.LIMITS.moments,by=new Map(full.moments.map(m=>[m.id,m])),n=full.moments.length;
  const notes=[...(full.left?[say('sbSoft',T('sb_leftOut',full.left))]:[]),...(full.outs?[say('sbSoft',T('sb_outs',full.outs))]:[])];
  if(!n){lay(make,'smTitle',T('sb_title'),null,[say('sbSoft',T('sb_nothing')),...notes],[button('line',T('sb_sentGo'),()=>sent())]);return}
  const count=say('sbCount',''),list=el('ol','sbList'),rows=new Map(),go=button('yes',T('sb_toPreview'),()=>preview());count.setAttribute('role','status');
  const apply=(r,id,at,i)=>{
   r.li.classList.toggle('off',at<0);r.num.textContent=at<0?'–':String(at+1);
   r.use.checked=at>=0;r.up.disabled=r.first.disabled=i===0;r.down.disabled=r.last.disabled=i===n-1;
   if(r.memo){r.memo.checked=w.picked.has(id);r.memoBox.hidden=at<0}
   if(r.face){r.face.hidden=at<0;r.face.setAttribute('aria-pressed',String(w.cover===id))}
   r.mark.hidden=w.cover!==id||at<0
  };
  const paintRows=()=>{
   const on=chosenOf(w),onBy=new Map(on.map((id,i)=>[id,i]));
   w.order.forEach((id,i)=>{const r=rows.get(id);if(r)apply(r,id,onBy.has(id)?onBy.get(id):-1,i)})
  };
  const paint=(word='')=>{
   const on=chosenOf(w),memos=memosOf(w).length;
   count.textContent=[word,on.length?T('sb_momentsPicked',{n:on.length,all:n}):T('sb_momentsNone'),on.length?memos?T('sb_pickedN',memos):T('sb_picked0'):''].filter(Boolean).join(' ');
   go.disabled=!on.length;paintRows()
  };
  const move=(id,to,b)=>{
   const i=w.order.indexOf(id),j=Math.max(0,Math.min(n-1,to(i)));if(i===j)return;
   w.order.splice(i,1);w.order.splice(j,0,id);const r=rows.get(id);
   let nextLi=null;for(let k=j+1;k<n;k++){const other=rows.get(w.order[k]);if(other){nextLi=other.li;break}}
   list.insertBefore(r.li,nextLi);paint(T('sb_movedTo',j+1));
   (b.disabled?[r.up,r.down].find(x=>!x.disabled):b).focus({preventScroll:true});r.li.scrollIntoView({block:'nearest'})
  };
  // 뺀 순간의 메모와 표지는 함께 풀린다. 다시 넣어도 메모는 다시 골라야 한다.
  const use=(id,yes)=>{
   if(yes&&w.on.size>=most){paint(T('sb_mostMoments',most));return}
   if(yes)w.on.add(id);else{w.on.delete(id);w.picked.delete(id);if(w.cover===id)w.cover=''}
   paint()
  };
  const tick=(cls,value,on,...inside)=>{const lab=el('label',cls),box=el('input');box.type='checkbox';box.value=value;box.onchange=()=>on(box.checked);lab.append(box,...inside);return [lab,box]};
  const makeRow=id=>{
   const m=by.get(id),nm=name(m),li=el('li','sbItem sbEdit'),f=face(m,0),text=el('div','sbText'),mark=el('em','sbMark',T('sb_cover')),acts=el('div','sbMoves');
   const [useBox,useIn]=tick('sbUse',id,yes=>use(id,yes),el('span','',T('sb_use')));useIn.setAttribute('aria-label',T('sb_use')+' · '+nm);
   const rowStep=(sign,key,to)=>{const b=button('sbMove',sign,()=>move(id,to,b),T(key)+' · '+nm);return b};
   const r={li,num:f.querySelector('b'),mark,use:useIn,first:rowStep('⇈','sb_first',()=>0),up:rowStep('↑','sb_up',i=>i-1),down:rowStep('↓','sb_down',i=>i+1),last:rowStep('⇊','sb_last',()=>n-1)};
   f.append(mark);text.append(el('b','sbName',nm));acts.append(useBox,r.first,r.up,r.down,r.last);
   if(m.videoId){r.face=button('sbCoverGo',T('sb_asCover'),()=>{w.cover=w.cover===id?'':id;paint()},T('sb_asCover')+' · '+nm);acts.append(r.face)}
   if(m.note||m.memo){
    const side=el('span','sbPickSay');side.append(el('em','',T('sb_pickOne')),words(m));
    [r.memoBox,r.memo]=tick('sbPick',id,yes=>{yes?w.picked.add(id):w.picked.delete(id);paint()},side)
   }else text.append(el('small','sbSoft',T('sb_noMemo')));
   li.append(f,text,acts,...(r.memoBox?[r.memoBox]:[]));rows.set(id,r);
   let nextLi=null;for(let k=w.order.indexOf(id)+1;k<n;k++){const other=rows.get(w.order[k]);if(other){nextLi=other.li;break}}
   list.insertBefore(li,nextLi);return r
  };
  const BATCH=24,first=n<=120?n:BATCH;
  for(let i=0;i<first;i++)makeRow(w.order[i]);
  const every=button('line small',T('sb_all'),()=>{w.order.forEach(id=>{if(w.on.size<most)w.on.add(id)});paint(w.on.size<n?T('sb_mostMoments',most):'')});
  const none=button('line small',T('sb_none'),()=>{w.on.clear();w.picked.clear();w.cover='';paint()});
  const back=button('line small',T('sb_treeOrder'),()=>{w.order=full.moments.map(m=>m.id);const shown=[];for(const id of w.order){const r=rows.get(id);if(r)shown.push(r.li)}list.append(...shown);paint(T('sb_treeOrdered'))});
  const tools=el('div','sbActs');tools.append(every,none,back);paint();
  const refill=()=>{
   fillRaf=0;if(work!==w||!list.isConnected)return;
   const on=chosenOf(w),onBy=new Map(on.map((id,i)=>[id,i])),orderAt=new Map(w.order.map((id,i)=>[id,i]));
   let added=0;
   for(const id of w.order){if(rows.has(id))continue;const r=makeRow(id);apply(r,id,onBy.has(id)?onBy.get(id):-1,orderAt.get(id));if(++added>=BATCH)break}
   if(rows.size<n)fillRaf=requestAnimationFrame(refill)
  };
  lay(make,'smTitle',T('sb_title'),null,[
   say('sbLead',T('sb_lead')),say('sbSoft',T('sb_orderNote')),
   ...(n>most?[say('sbOpen',T('sb_overMoments',{n,max:most}))]:[]),...notes,tools,count,list
  ],[button('line',T('sb_sentGo'),()=>sent({back:()=>{if(work===w)pickMemos()}})),go]);
  if(rows.size<n)fillRaf=requestAnimationFrame(refill)
 }
 const chosenOf=w=>w.order.filter(id=>w.on.has(id)),memosOf=w=>chosenOf(w).filter(id=>w.picked.has(id));
 const bookOf=w=>{const {title,moments,cover}=w.lib.snapshot(w.tree,w.extras,memosOf(w),{order:chosenOf(w),cover:w.cover});return {title,moments,...(cover?{cover}:{})}};
 function preview(error=null){
  const w=work,book=bookOf(w),n=book.moments.filter(m=>m.note||m.memo).length,big=w.lib.bytesOf(book)>w.lib.LIMITS.bookBytes;
  const open=el('div','sbOpen');open.append(el('b','',T('sb_openTitle')),el('span','',T('sb_openSay')));
  const list=el('ol','sbList');list.append(...book.moments.map((m,i)=>{
   const li=el('li','sbItem'),text=el('div','sbText');text.append(el('b','sbName',name(m)));
   if(m.note||m.memo)text.append(words(m));
   text.append(...m.links.map(u=>el('small','sbUrl',u)));const f=face(m,i);if(m.id===book.cover)f.append(el('em','sbMark',T('sb_cover')));li.append(f,text);return li
  }));
  const go=button('yes',T('sb_send'),()=>send());go.disabled=big||w.busy;go.id='smSend';
  const box=el('div','sbPaper');box.append(el('h3','',book.title||T('sb_book')),say('sbSoft',T('momentsN',book.moments.length)),list);
  lay(make,'smTitle',T('sb_previewTitle'),()=>{if(!w.busy)pickMemos()},[
   open,...(error?[error]:[]),...(big?[trouble(T('sb_tooBig'))]:[]),
   say('sbCount',n?T('sb_withMemo',n):T('sb_withoutMemo')),say('sbSoft',T('sb_copyNote')),
   button('line sbFlip',T('sb_flip'),()=>show({...book,sentAt:null},{kind:'preview'})),box
  ],[button('line',T('sb_rePick'),()=>{if(!w.busy)pickMemos()}),go])
 }
 async function send(){
  const w=work;if(!w||w.busy)return;
  if(!await Agree.ask()||work!==w||w.busy)return;      // #3182
  w.busy=true;const go=make.querySelector('#smSend'),seen=bookOf(w);go.disabled=true;go.textContent=T('sb_sending');
  // 미리 본 순간만 그 차례로 간다. 고른 메모나 표지가 없으면 그 칸을 아예 싣지 않는다.
  const memos=memosOf(w),body={treeId:w.t.key,momentIds:seen.moments.map(m=>m.id),...(memos.length?{memoIds:memos}:{}),...(seen.cover?{coverId:seen.cover}:{})};
  let got;
  try{got=(await call(BASE,{method:'POST',body,wait:45000})).book}
  catch(e){
   w.busy=false;
   if(work!==w){if(!blocked(e))LT.toast(T(e.status?'sb_sendFail':'sb_unsure'),[T('sb_sentGo'),()=>sent()]);return}
   const list=button('line',T('sb_sentGo'),()=>sent({back:()=>{if(work===w)preview()}}));
   const text=e.status===409?T('sb_full',w.lib.LIMITS.perAccount):e.status===413?T('sb_tooBig'):e.status===429?T('sb_often')+' '+reason(e):!e.status?T('sb_unsure'):e.status===400||e.status===404?T('sb_changed'):reason(e,'sb_sendFail');
   const redo=e.status===409||e.status===413||blocked(e)?null:e.status===400||e.status===404?()=>begin(w.t):()=>send();
   preview(trouble(text,redo,...(e.status===401?[button('yes',T('logIn'),()=>LT.login())]:[]),...([0,409].includes(e.status)?[list]:[])));
   make.querySelector('.sbTrouble')?.scrollIntoView({block:'nearest'});return
  }
  w.busy=false;
  if(work!==w){LT.toast(T('sb_done'),[T('sb_sentGo'),()=>sent()]);return}
  done(got,JSON.stringify([got.title,got.cover,got.moments])!==JSON.stringify([seen.title,seen.cover,seen.moments]))
 }
 function done(book,differs){
  const said=say('sbSaid','');said.setAttribute('role','status');
  const field=el('input','sbLink');field.readOnly=true;field.value=urlOf(book.bookId);field.setAttribute('aria-label',T('sb_linkLabel'));field.onfocus=()=>field.select();
  const acts=el('div','sbActs');acts.append(button('yes',T('copyLink'),()=>copy(book.bookId,said)),button('line',T('sb_openAgain'),()=>reopen(book.bookId)));
  lay(make,'smTitle',T('sb_done'),null,[...(differs?[trouble(T('sb_differs'))]:[]),say('sbLead',T('sb_doneSay')),field,acts,said,say('sbSoft',T('sb_doneNote'))],[button('line',T('sb_sentGo'),()=>sent())])
 }

 // ---------- 보낸 책 ----------
 async function sent({back=null,note=''}={}){
  if(!Store.nick){LT.login();return}
  LT.quiet();const id=++job;
  lay(make,'smTitle',T('sb_sentTitle'),back,[loading()]);
  let books;
  try{books=(await call(BASE)).books||[]}
  catch(e){if(id===job)lay(make,'smTitle',T('sb_sentTitle'),back,[trouble(reason(e,'sb_loadFail'),()=>sent({back}),...(e.status===401?[button('yes',T('logIn'),()=>LT.login())]:[]))]);return}
  if(id!==job)return;
  const said=say('sbSaid',note);said.setAttribute('role','status');
  lay(make,'smTitle',T('sb_sentTitle'),back,[
   say('sbCount',T('sb_sentN',{n:books.length,max:30})),
   ...(books.length>=30?[say('sbOpen',T('sb_full',30))]:[]),said,
   books.length?row(books.map(b=>{
    const li=el('li','sbSent'),acts=el('div','sbActs'),title=b.title||T('sb_book');
    li.append(el('b','sbName',title),el('small','sbSoft',T('sb_sentOn',day(b.sentAt))));
    if(b.operatorHidden)li.append(say('sbWarn',T('sb_hidden')));
    else acts.append(button('line',T('sb_openAgain'),()=>reopen(b.bookId),T('sb_openAgain')+' · '+title),button('line',T('copyLink'),()=>copy(b.bookId,said),T('copyLink')+' · '+title));
    const del=button('line sbDel',T('sb_del'),()=>remove(b,{back,del,said}),T('sb_del')+' · '+title);acts.append(del);
    li.append(acts);return li
   })):say('sbSoft',T('sb_sentNone')),
   ...(books.length?[say('sbSoft',T('sb_delNote'))]:[])
  ])
 }
 async function remove(b,{back,del,said}){
  if(!await LT.ask(T('sb_delAsk'),{title:b.title||T('sb_book'),okLabel:T('sb_del'),cancelLabel:T('cancel')}))return;
  del.disabled=true;const id=job;
  try{await call(BASE+'/'+encodeURIComponent(b.bookId),{method:'DELETE'})}
  catch(e){
   if(e.status===404){if(id===job)sent({back,note:T('sb_delGone')});return}
   del.disabled=false;if(id!==job)return;
   said.replaceChildren(trouble(reason(e,'sb_delFail'),()=>{said.replaceChildren();remove(b,{back,del,said})}));said.scrollIntoView({block:'nearest'});return
  }
  if(id===job)sent({back,note:T('sb_deleted')})
 }
 const reopen=id=>openBook(id,'mine');

 // ---------- 책 보기 ----------
 // 재생기는 하나만 만들어 쪽마다 다시 쓴다(player.js 가 유튜브 공식 재생기를 만든다).
 const slot=el('div','srSlot');
 let run=null,lib=null,player=null,timer=0,watch=0,after=null,seq=0;
 const quick=()=>readLocal('storyPace')!=='full',auto=()=>!run.held&&!still.matches,page=()=>run?.pages?.[run.at],onVideo=()=>page()?.m?.videoId||page()?.m?.tiktok;
 // #3181: 닫기를 시작하자마자 멈추고 재생기를 거둔다. 판을 닫은 뒤에 오는 close 이벤트만 기다리면 그 사이에도 소리와 재생기가 남는다.
 function stopRead(){
  ++seq;clearTimeout(timer);timer=0;clearTimeout(watch);watch=0;
  player?.drop();makePlayer.cool();run=null;read.replaceChildren();
 }
 const nativeClose=read.close.bind(read);
 read.close=(...a)=>{stopRead();if(read.open)nativeClose(...a)};
 read.addEventListener('cancel',()=>stopRead());      // Escape 는 close 이벤트보다 먼저 여기서 멈춘다
 read.addEventListener('close',()=>{
  if(read.open)return;
  stopRead();
  const next=after;after=null;
  if(LT.here().startsWith('/story'))LT.swap('/');
  next?.()
 });
 function frame(title,kind){
  const h=head(read,'srTitle',title||T('sb_book')),x=h.lastChild;
  if(kind==='got')x.before(button('srTell',T('sb_report'),()=>report(run.id),T('sb_reportThis')));
  const note=kind==='preview'?[say('srNote',T('sb_previewNote'))]:[];
  return [h,...note]
 }
 async function show(book,{kind,id=''}){
  const token=seq;LT.quiet();lib??=await model();
  if(token!==seq)return;      // 닫는 사이에 끝난 준비는 버린다
  run={book,kind,id,at:0,held:false,ended:false,started:false,failed:false,pages:[{k:'cover'},...book.moments.map((m,i)=>({k:'one',m,i})),{k:'end'}]};
  const body=el('div','srBody'),foot=el('footer','srFoot'),bar=el('div','srBar'),fill=el('i'),said=say('srSaid','');said.setAttribute('role','status');bar.append(fill);
  const pace=el('div','srPace');pace.setAttribute('role','group');pace.setAttribute('aria-label',T('sb_pace'));
  const paces=[['quick','sb_quick','sb_quickSay'],['full','sb_whole','sb_wholeSay']].map(([v,k,tip])=>{const b=button('',T(k),()=>{if((v==='quick')===quick())return;storeLocal('storyPace',v);press();if(page().k==='one')go(run.at)});b.title=T(tip);b.value=v;return b});
  const press=()=>paces.forEach(b=>b.setAttribute('aria-pressed',String((b.value==='quick')===quick())));press();pace.append(...paces);
  const back=button('srArrow','‹',()=>go(run.at-1),T('previousMoment2')),hold=button('srArrow srHold','',toggle),next=button('srArrow','›',()=>go(run.at+1),T('nextMoment')),turn=el('div','srTurn'),num=el('span','srNum');
  turn.append(back,hold,next);foot.append(bar,pace,num,turn);
  Object.assign(run,{body,back,hold,next,num,fill,said});
  read.dataset.kind=kind;read.replaceChildren(...frame(book.title,kind),body,said,foot);
  player??=makePlayer(slot,{end:ended,state:follow,fail:code=>{const r=run,at=run?.at;setTimeout(()=>{if(run&&run===r&&run.at===at)broke(code)},0)},focusBack:()=>run?.hold});
  if(!read.open)read.showModal();
  go(0);body.querySelector('button').focus({preventScroll:true})
 }
 function paintHold(){
  if(!run)return;const one=page().k==='one',going=one&&!run.held&&!run.ended&&!run.failed&&!player?.waiting;
  run.hold.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="'+(going?'M7 5h4v14H7zM13 5h4v14h-4z':'M8 5v14l11-7z')+'"/></svg>';
  run.hold.ariaLabel=run.hold.title=T(going?'sb_hold':run.ended?'sb_replay':'sb_resume');run.hold.disabled=!one||run.failed
 }
 function go(n){
  clearTimeout(timer);clearTimeout(watch);player.drop();
  run.at=Math.max(0,Math.min(run.pages.length-1,n));Object.assign(run,{ended:false,started:false,failed:false});
  const p=page(),v=el('div','srPage sr-'+p.k),total=run.book.moments.length;
  run.body.replaceChildren(v);run.body.scrollTop=0;({cover,one,end})[p.k](v,p);
  run.back.disabled=run.at===0;run.next.disabled=run.at===run.pages.length-1;
  run.num.textContent=p.k==='one'?(p.i+1)+' / '+total:'';run.fill.style.width=run.at/(run.pages.length-1)*100+'%';
  run.said.textContent=p.k==='one'?T('momentNo',p.i+1)+' · '+name(p.m):p.k==='end'?T('sb_end'):'';
  paintHold();
  if(!read.contains(document.activeElement)||document.activeElement.disabled||document.activeElement===read)(p.k==='cover'||p.k==='end'?v.querySelector('button'):run.next).focus({preventScroll:true});
  if(p.k==='one'&&!run.held)start()
 }
 function cover(v){
  const t=el('div','srTitle'),fan=el('div','srFan'),{cover:front}=run.book,films=run.book.moments.filter(m=>m.videoId),lead=films.find(m=>m.id===front),ids=lead?films.filter(m=>m!==lead).slice(0,4):films.slice(0,5);
  if(lead)ids.splice(2,0,lead);   // 고른 표지는 가운데 맨 앞. 고르지 않은 책은 앞쪽 영상 다섯 그대로
  t.append(el('h1','',run.book.title||T('sb_book')),say('',[T('momentsN',run.book.moments.length),run.book.sentAt?T('sb_sentOn',day(run.book.sentAt)):''].filter(Boolean).join(' · ')),button('srGo',T('sb_unfold'),()=>go(1)));
  if(still.matches)t.append(say('srSoft',T('sb_stillNote')));
  fan.append(...ids.map(m=>thumb(m.videoId,m===lead?'srFront':'')));v.append(t,fan);
  // #3181: 표지를 보는 동안 첫 쪽의 재생기 하나를 미리 준비한다(소리도 재생도 없다). [펼치기]를 누르면 그대로 옮겨 튼다.
  const m=run.pages[1]?.m;if(m?.videoId&&!navigator.connection?.saveData)void makePlayer.warm(lib.clipOf(m,quick()));else makePlayer.cool()
 }
 const tikStill=()=>{const i=LT.pic(el('img','srStill'),{kind:'tiktok'});i.alt='';return i};      // #791 책에는 그림 주소를 담지 않는다
 function one(v,{m}){
  const text=el('div','srText'),help=el('div','srHelp');text.append(el('h3','',name(m)));
  if(m.note)text.append(el('blockquote','',m.note));
  if(m.memo)text.append(el('blockquote',m.note||m.memo.length>90?'srMemo':'',m.memo));
  if(m.links.length){const box=el('div','srLinks');box.append(...m.links.map(u=>link('',u,u)));text.append(box)}
  help.setAttribute('role','status');text.append(help);
  if(m.videoId||m.tiktok){const stage=el('div','srStage'+(m.tiktok?' srTik':''));stage.append(m.tiktok?tikStill():thumb(m.videoId,'srStill'),slot);v.append(stage)}else v.classList.add('srBare');
  v.append(text)
 }
 function end(v){
  const box=el('div','srEnd');box.append(el('h2','',T('sb_end')),say('srSoft',T('sb_endSay',run.book.moments.length)));
  const acts=el('div','srActs');acts.append(button('srGo',T('sb_again'),()=>go(1)));
  if(run.kind==='got')acts.append(button('srLine',T('sb_mineToo'),()=>{if(!Store.nick){LT.login();return}after=()=>weave();read.close()}));
  if(run.kind==='preview')acts.append(button('srLine',T('sb_previewShut'),()=>read.close()));
  box.append(acts);v.append(box)
 }
 function start(){
  const p=page(),m=p.m;run.ended=false;run.failed=false;aid();
  if(!m.videoId&&!m.tiktok){if(auto())timer=setTimeout(ended,lib.readSeconds(m)*1000);paintHold();return}
  const at=run.at,r=run;clearTimeout(watch);
  watch=setTimeout(()=>{if(run===r&&run.at===at&&!run.started&&!run.held&&!run.failed)aid(T('sb_slow'),true)},12000);
  player.play(lib.clipOf(m,quick()));if(m.tiktok)clearTimeout(watch);paintHold()
 }
 // 도움말 자리: 멈춘 까닭과 할 수 있는 일을 영상 밖에 적는다.
 function aid(text='',again=false){
  const box=read.querySelector('.srHelp'),m=page().m;if(!box)return;box.replaceChildren();if(!text)return;
  const acts=el('div','srActs');
  if(again)acts.append(button('srLine',T('loadFailedRetry'),retry));
  if(again)acts.append(m.tiktok?link('srLine',T('openOriginalSite'),m.links.at(-1)):link('srLine',T('watchOnYoutube'),'https://www.youtube.com/watch?v='+encodeURIComponent(m.videoId)+'&t='+Math.floor(m.start||0)+'s'));
  if(again)acts.append(button('srLine',T('sb_skip'),()=>go(run.at+1)));
  box.append(say('',text),acts)
 }
 function retry(){
  // 유튜브의 재생기 파일을 받지 못했으면 그것부터 다시 받는다.
  if(!globalThis.YT?.Player){const s=el('script');s.src='https://www.youtube.com/iframe_api';document.head.append(s)}
  player.drop();run.held=false;run.started=false;start();run.hold.focus({preventScroll:true})
 }
 function broke(code){
  if(!onVideo())return;clearTimeout(watch);player.drop();run.failed=true;run.ended=false;
  aid(T(code===100?'sb_videoGone':code===101||code===150?'sb_videoOnly':'sb_videoFail'),true);paintHold()
 }
 function follow(){
  if(!run||!player||!onVideo()||run.failed)return;const s=player.state;
  if(s===1){clearTimeout(watch);if(!run.started){run.started=true;aid()}run.held=false;run.ended=false;clearTimeout(timer)}
  else if(s===2&&run.started&&!run.ended)run.held=true;
  paintHold()
 }
 function ended(){
  if(!run||page().k!=='one')return;run.ended=true;
  if(auto())timer=setTimeout(()=>go(run.at+1),250);
  else{if(onVideo())player.pause();aid(T('sb_turnNext'))}
  paintHold()
 }
 function toggle(){
  if(player?.press()){run.held=false;paintHold();return}      // #791 누르기를 기다리던 틱톡
  if(run.ended){run.held=false;clearTimeout(timer);start();return}
  if(run.held){run.held=false;aid();if(onVideo()&&player.ready)player.resume();else start()}
  else{run.held=true;clearTimeout(timer);clearTimeout(watch);if(onVideo())player.pause()}
  paintHold()
 }
 read.addEventListener('keydown',e=>{
  if(!run?.pages||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='ArrowRight')go(run.at+1);else if(e.key==='ArrowLeft')go(run.at-1);else return;
  e.preventDefault()
 });
 // 책 하나를 서버에서 읽어 연다. 없는 책 · 삭제된 책 · 볼 수 없는 책을 서버는 모두 같은 404 로 답하므로 더 짐작해 적지 않는다.
 async function openBook(id,kind){
  const mark=run={id,kind};
  const lines=(...a)=>{const b=el('div','srBody srWait');b.append(...a);read.dataset.kind='wait';read.replaceChildren(...frame('',''),b);if(!read.open)read.showModal();read.querySelector('#srTitle').focus({preventScroll:true})};
  const home=()=>button('line',kind==='got'?T('sb_home'):T('close'),()=>read.close());
  const gone=()=>lines(trouble(T('sb_notFound'),null,home()));
  if(!ID.test(id)){gone();return}
  lines(loading());
  try{const [{book},m]=await Promise.all([call(BASE+'/'+encodeURIComponent(id)),model()]);lib=m;if(run===mark)await show(book,{kind,id})}
  catch(e){
   if(run!==mark)return;
   // #3135: 차단한 사이의 책은 공유 링크와 같은 한 가지 말로 막고, 차단 여부를 못 읽으면 [다시 시도]를 보인다.
   if(e.status===404&&e.code==='share_unviewable'){lines(trouble(T('shareUnviewableTree'),null,home()));return}
   if(e.code==='share_unavailable'){lines(trouble(T('shareUnavailable'),()=>openBook(id,kind),home()));return}
   if(e.status===404)gone();else lines(trouble(reason(e,'sb_openFail'),()=>openBook(id,kind),home()))
  }
 }
 function receive(){
  const id=new URLSearchParams(location.search).get('b')||'';
  if(read.open&&run?.kind==='got'&&run.id===id)return;
  openBook(id,'got')
 }
 const drop=()=>{if(read.open)read.close()};

 // ---------- 신고 ----------
 function report(id){
  if(run?.pages&&page().k==='one'&&!run.held&&!run.ended&&!run.failed)toggle();
  if(!Store.nick){lay(tell,'stTitle',T('sb_reportThis'),null,[say('sbLead',T('sb_reportLogin'))],[button('line',T('close'),()=>tell.close()),button('yes',T('logIn'),()=>{tell.close();LT.login()})]);return}
  let pick='',busy=false;const key='story-'+newKey()+newKey();
  const list=el('div','sbWhy'),area=el('textarea');area.maxLength=500;area.rows=3;area.placeholder=T('sfOtherHint');area.setAttribute('aria-label',T('sfOtherHint'));area.hidden=true;
  const out=el('div');out.setAttribute('role','status');
  const go=button('yes',T('sfSend'),async()=>{
   if(busy)return;busy=true;sync();out.replaceChildren();
   try{await call(BASE+'/'+encodeURIComponent(id)+'/reports',{method:'POST',key,body:{reason:pick==='other'?area.value.trim():pick}});lay(tell,'stTitle',T('sb_reportThis'),null,[say('sbLead',T('sb_reported'))],[button('yes',T('close'),()=>tell.close())])}
   catch(e){busy=false;sync();out.replaceChildren(trouble(e.status===404?T('sb_notFound'):reason(e,'sb_reportFail'),e.status===404||blocked(e)?null:()=>go.click()))}
  });
  const sync=()=>{go.disabled=busy||!pick||pick==='other'&&!area.value.trim()};area.oninput=sync;sync();
  list.append(...WHY.map(([code,k])=>{const b=button('',T(k),()=>{pick=code;area.hidden=code!=='other';list.querySelectorAll('button').forEach(o=>o.setAttribute('aria-pressed',String(o===b)));if(code==='other')area.focus();sync()});b.setAttribute('aria-pressed','false');return b}));
  lay(tell,'stTitle',T('sb_reportThis'),null,[say('sbSoft',T('sfWhy')),list,area,out],[button('line',T('cancel'),()=>tell.close()),go])
 }

 // ---------- 들어가는 단추: 내 트리 머리줄 · 공유창 ----------
 let on=null,from=null;
 const treeGo=button('line small',T('sb_book'),()=>weave(on),T('sb_title'));treeGo.id='treeBook';treeGo.hidden=true;$('treeSend').after(treeGo);
 const shareGo=button('',T('sb_title'),()=>{const t=from;$('share').close();weave(t)});shareGo.id='shareBook';shareGo.hidden=true;$('share').append(shareGo);
 const own=t=>!!(t&&t.mine&&t.key&&!t.mix);
 return {weave,sent,receive,drop,
  entry(t){on=t;treeGo.hidden=!own(t)},
  shared(t){from=t;shareGo.hidden=!own(t)},
  get at(){return run?.at??-1}}
})();
