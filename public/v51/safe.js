'use strict';
// 신고·차단. 남의 트리 이름 옆, 남의 댓글, 순간, 러비 카드에서 연다.
// 서버에 있는 커뮤니티 길만 쓴다. 신고를 지우는 길은 없어서, 다시 보기는 가림만 푼다.
const Safe=(()=>{
 const {el,button}=LT;
 // [서버가 받는 까닭, 보이는 말]. 말과 차례는 확정 디자인 v7.12 의 safe.js(rude · adult · private · spam · copy · etc)이고, 서버로 가는 값은 전과 같다.
 const WHY=[['hate','sfHate'],['sexual','sfSexual'],['privacy','sfPrivacy'],['spam','sfSpam'],['copyright','sfCopyright'],['other','sfOther']];
 const DOTS='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg>';
 const d=el('dialog','');d.id='safe';document.body.append(d);
 d.addEventListener('click',e=>{if(e.target===d)d.close()});
 const oops=e=>{if(['member_write_restricted','account_suspended'].includes(String(e?.code||''))){try{d.close()}catch{}return}LT.toast(T('pleaseTryAgain'))};
 const me=()=>String(Store.nick||'').toLowerCase();
 const whoOf=w=>String(w||'').trim().toLowerCase();
 const hides={tree:new Set(),moment:new Set(),owner:new Set(),comment:new Set()},blocked=new Set();
 const commentKey='lt51.safeComments';
 let comments=new Set();
 try{comments=new Set(JSON.parse(sessionStorage.getItem(commentKey)||'[]').filter(x=>typeof x==='string'))}catch{}
 const saveComments=()=>{try{sessionStorage.setItem(commentKey,JSON.stringify([...comments]))}catch{}};
 // #3135: 손님이 누른 신고를 적어 두고, 로그인해 같은 자리로 돌아오면 그 신고 창을 다시 연다(자동 전송 없음).
 const PENDING='lt51.safePending',PEND_FIELDS=['kind','shareId','momentId','commentId','who','handle','text'];
 function savePending(x){
  try{
   let path=location.pathname+location.search;
   if(/^\/v51?\/tree\/?$/.test(location.pathname)){
    const u=new URL(location.href),mid=x.momentId||globalThis.TreePage?.now?.momentKey||'';
    if(mid){u.searchParams.set('m',mid);path=u.pathname+u.search;history.replaceState(history.state,'',path)}
   }
   const row={at:Date.now(),path,scroll:Math.round(Number(scrollY)||0)};
   for(const k of PEND_FIELDS)if(typeof x[k]==='string'&&x[k])row[k]=x[k];
   sessionStorage.setItem(PENDING,JSON.stringify(row));
  }catch{}
 }
 function pending(){
  try{const raw=sessionStorage.getItem(PENDING);if(!raw)return null;const row=JSON.parse(raw);
   if(!row||typeof row!=='object'||!row.kind||Date.now()-Number(row.at||0)>30*60*1000){sessionStorage.removeItem(PENDING);return null}
   return row
  }catch{return null}
 }
 function clearPending(){try{sessionStorage.removeItem(PENDING)}catch{}}
 function samePending(row,x){
  return !!row&&row.kind===x.kind&&String(row.shareId||'')===String(x.shareId||'')&&String(row.momentId||'')===String(x.momentId||'')
   &&(x.kind!=='comment'||String(row.commentId||'')===String(x.commentId||''))&&(x.kind!=='lovee'||String(row.who||'')===String(x.who||''));
 }
 function maybe(x){
  if(!Store.nick)return false;
  const row=pending();if(!samePending(row,x))return false;
  clearPending();
  setTimeout(()=>{try{scrollTo(0,Number(row.scroll)||0)}catch{}},0);
  open(x,true);return true;
 }
 // 별명 없는 사람의 트리는 이름으로 못 가리므로 이 화면에서는 트리 번호로 뺀다. rev 는 가림·차단이 바뀔 때마다 커진다(목록을 새로 받을 때를 안다).
 const gone=new Set();let hidP=null,rev=0;
 // 별명이 없으면 이름으로 내 것을 가릴 수 없다 — 내가 공개한 트리의 공개 번호로 가린다(못 읽으면 null, 그때는 ⋯ 를 두지 않는다).
 let ours=null;
 async function takeOurs(){
  const list=Store.trees||[],ids=new Set();
  for(const t of list){const id=await account.treeShare(t.key);if(id)ids.add(id)}   // 공개 번호표는 첫 물음에서 한 번만 받는다
  ours=ids
 }
 function takeHides(body){
  hides.tree.clear();hides.moment.clear();hides.owner.clear();hides.comment.clear();
  let dropped=false;
  for(const it of body?.items||[]){
   const id=String(it?.id||'');
   if(it?.kind==='tree'&&id)hides.tree.add(id);
   else if(it?.kind==='moment'&&id)hides.moment.add(id);
   else if(it?.kind==='owner'&&id)hides.owner.add(id.toLowerCase());
   else if(it?.kind==='comment'&&id){hides.comment.add(id);if(comments.delete(id))dropped=true}
  }
  if(dropped)saveComments();
 }
 let unnamed=0;      // 내가 차단한 별명 없는 사람 수
 function takeBlocks(body){
  blocked.clear();unnamed=0;
  for(const it of body?.items||[]){if(it?.unnamed)unnamed++;const h=whoOf(it?.handle);if(h)blocked.add(h)}
 }
 // 안 보기와 차단 목록을 둘 다 읽어야 안다고 본다(known). 못 읽은 것을 '가린 것 없음'으로 여기지 않고, 다음에 부르면 다시 읽는다.
 let sure=false;
 const known=()=>!Store.nick||sure||(typeof ServerApi==='object'&&ServerApi.mode()==='none');
 function ready(){
  if(!Store.nick)return Promise.resolve();
  hidP??=Promise.all([
   send('/api/community/me/viewer-hides','GET').then(b=>{takeHides(b);return true}).catch(()=>false),
   send('/api/community/me/blocks','GET').then(b=>{takeBlocks(b);return true}).catch(()=>false),
   Store.nick===T('me')?takeOurs().catch(()=>{}):null
  ]).then(([a,b])=>{if(a&&b)sure=true;else hidP=null});
  return hidP
 }
 const requestKey=()=> 'safe-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
 async function send(path,method,body,key){
  const headers={accept:'application/json'};
  if(body)headers['content-type']='application/json';
  if(method==='POST')headers['idempotency-key']=key||requestKey();
  const res=await fetch(path,{method,credentials:'same-origin',headers,...(body?{body:JSON.stringify(body)}:{})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){const err=new Error('safe');err.status=res.status;err.code=data?.error?.code||'';if(typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function'&&ServerApi.notifySanction(err.code,res.status))err.signaled=true;throw err}
  return data
 }
 function head(title,back){
  const h=el('header');
  if(back)h.append(button('mnBack','‹',back,T('goBack')));
  h.append(el('h2','',title),button('mnX','✕',()=>d.close(),T('close')));
  return h
 }
 // 차단하는 길: 댓글은 댓글 번호로, 러비는 별명으로, 트리와 순간은 공개 주소로.
 const blockWay=x=>x.kind==='comment'&&x.commentId?'/api/community/comments/'+encodeURIComponent(x.commentId)+'/block'
  :x.kind==='lovee'&&x.who?'/api/community/people/'+encodeURIComponent(x.who)+'/block'
  :x.shareId?'/api/community/shares/'+encodeURIComponent(x.shareId)+'/block':'';
 // 댓글의 이름 칸은 별명이 아닐 수 있다('떠난 회원'). 별명을 아는 때에만 이름을 부른다.
 const nameOf=x=>String((x.kind==='comment'?x.handle:x.who)||'').trim();
 // 이름을 넣은 새 글은 한국어에만 있다. 다른 말에서는 그 말로 된 전의 글을 쓴다.
 const named=(k,old,who)=>who&&Lang.now==='ko'?T(k,who):T(old);
 function first(x){
  const box=el('div','sfBody');
  const row=(title,say,fn,cls='')=>{
   const b=button('sfRow'+cls,'',fn),w=el('span');
   w.append(el('b','',title),el('small','',say));
   b.append(w,el('i','','›'));
   return b
  };
  const reportTitle={tree:T('sfReport_tree'),moment:T('sfReport_moment'),comment:T('sfReport_comment'),lovee:T('sfReport_lovee')}[x.kind]||T('sfReportBlock');
  // 신고는 공개 트리의 주소로만 간다. 차단은 댓글 번호나 별명으로도 된다.
  if(x.shareId)box.append(row(reportTitle,x.text||x.who||'',()=>why(x)));else box.append(el('p','sfSay',T('sfNoPublic')));
  const who=nameOf(x);if(blockWay(x))box.append(row(named('sfBlockX','sfBlock',who),T('sfBlockShort'),()=>block(x),' stop'));
  d.replaceChildren(head(T('sfReportBlock')),box)
 }
 // 창을 닫아도 전송은 이어진다. 새 창이나 다른 화면에는 앞 신고의 결과를 적용하지 않는다.
 const sending=new Set(),unconfirmed=new Map();
 function onScreen(x,box){
  const focus=()=>Reel.on?Reel.now?.m?.momentKey:TreePage.now?.momentKey;
  const other=()=>document.querySelector('dialog[open]:not(#safe)');
  const panel=()=>Reel.on?document.querySelector('#rlPanel:not([hidden]) > :first-child'):null;
  const url=location.href,moment=focus(),dialog=other(),head=panel();
  return ()=>x.sameMember()&&d.contains(box)&&location.href===url&&focus()===moment&&other()===dialog&&panel()===head
 }
 function why(x){
  let pick='';
  const box=el('div','sfBody'),list=el('div','sfWhy'),go=button('yes sfGo',T('sfSend'),submit);
  const say=el('p','sfSay',T('sfWhy'));
  const input=el('input','sfDetail');input.type='text';input.maxLength=x.kind==='moment'?450:500;input.placeholder=T('sfOtherHint');input.setAttribute('aria-label',T('sfOtherHint'));input.hidden=true;
  const sync=()=>{go.disabled=x.done||sending.has(x)||!pick||(pick==='other'&&!input.value.trim())};
  input.oninput=sync;
  async function submit(){
   if(x.done||sending.has(x)||go.disabled||!x.sameMember()||!d.open||!d.contains(box))return;
   const note=pick==='other'?input.value.trim():'';
   sending.add(x);
   sync();
   input.disabled=true;
   for(const b of list.children)b.disabled=true;
   try{await report(x,pick,note,box)}
   finally{
    sending.delete(x);
    input.disabled=x.done;
    for(const b of list.children)b.disabled=x.done;
    sync()
   }
  }
  sync();
  list.append(...WHY.map(([code,key])=>{
   const b=button('',T(key),()=>{
    pick=code;input.hidden=code!=='other';if(code==='other')input.focus();
    list.querySelectorAll('button').forEach(o=>o.setAttribute('aria-pressed',o===b?'true':'false'));
    sync()
   });
   b.setAttribute('aria-pressed','false');
   return b
  }));
  box.append(say,list,input,go);
  const reportTitle={tree:T('sfReport_tree'),moment:T('sfReport_moment'),comment:T('sfReport_comment'),lovee:T('sfReport_lovee')}[x.kind]||T('sfReportBlock');
  d.replaceChildren(head(reportTitle,()=>{
   if(x.done||sending.has(x))return;
   if(!x.uncertain){first(x);return}
   // 접수를 확인하지 못하고 이전 단계로 돌아가면 새 창을 연다. 같은 내용은 원래 번호로 확인한다.
   d.close();
   open(x,true)
  }),box)
 }
 const commentTitle=text=>String(text||'').replace(/\s+/g,' ').trim().slice(0,120);
 async function hide(x,kind,id,title=''){
  await send('/api/community/me/viewer-hides/'+encodeURIComponent(kind)+'/'+encodeURIComponent(id),'PUT',{title:String(title||'').trim().slice(0,120),at:Date.now()});
  if(!x.sameMember())return;
  if(kind==='tree')hides.tree.add(id);
  else if(kind==='moment')hides.moment.add(id);
  else if(kind==='owner')hides.owner.add(whoOf(id));
  else if(kind==='comment'){hides.comment.add(id);if(comments.delete(id))saveComments()}
 }
 async function unhide(kind,id,sameMember){
  await send('/api/community/me/viewer-hides/'+encodeURIComponent(kind)+'/'+encodeURIComponent(id),'DELETE');
  if(sameMember&&!sameMember())return;
  if(kind==='tree')hides.tree.delete(id);
  else if(kind==='moment')hides.moment.delete(id);
  else if(kind==='owner')hides.owner.delete(whoOf(id));
  else if(kind==='comment'){hides.comment.delete(id);if(comments.delete(id))saveComments()}
 }
 function told(stillHere,again){
  LT.toast(T('sfSent'),[T('sfShowAgain'),async()=>{try{await again()}catch(e){if(stillHere())oops(e)}}])
 }
 async function report(x,code,note,box){
  const sameScreen=onScreen(x,box);
  const current=()=>sameScreen()&&(!x.reel||Reel.now===x.reel);
  const ownsDialog=()=>x.sameMember()&&d.open&&d.contains(box);
  // 응답을 못 받은 신고만 이 탭에 기억한다. 화면과 그때의 동작은 남기지 않는다.
  const id=JSON.stringify([ServerApi.subject(),Store.nick,x.kind,x.shareId,x.momentId,x.commentId,x.kind==='lovee'?x.who:'',code,note]);
  const key=x.uncertain?x.key:unconfirmed.get(id)||x.key;
  const share='/api/community/shares/'+encodeURIComponent(x.shareId);
  const moment=share+'/moments/'+encodeURIComponent(x.momentId);
  const commentParent=x.momentId?moment:share;
  const path=x.kind==='moment'?moment:x.kind==='comment'?commentParent+'/comments/'+encodeURIComponent(x.commentId):share;
  const reason=x.kind==='moment'?{code,detail:note}:code==='other'?note:code;
  try{await send(path+'/report','POST',{reason},key)}
  catch(e){
   if(!e.status){
    x.uncertain=true;
    x.key=key;
    unconfirmed.set(id,key)
   }
   if(ownsDialog()||current())oops(e);
   return
  }
  x.done=true;
  for(const [pending,sent] of unconfirmed)if(sent===key)unconfirmed.delete(pending);
  const acceptedHere=ownsDialog();
  if(acceptedHere)d.close();
  const showResult=()=>current()||(acceptedHere&&x.sameMember()&&d.contains(box)&&!d.open);
  // 여기부터는 신고가 저장된 뒤의 내 화면 가리기다.
  if(!x.sameMember())return;
  try{
   if(x.kind==='comment'){
    // #3135: 서버 안 보기 기록을 남긴다. 제약이 아직 넓어지지 않은 서버면 신고는 그대로 두고 이 탭에서만 가린다.
    try{await hide(x,'comment',x.commentId,commentTitle(x.text))}
    catch{
     if(!x.sameMember())return;
     comments.add(x.commentId);
     saveComments()
    }
   }
   else if(x.kind==='moment')await hide(x,'moment',x.momentId,x.text);
   else{
    await hide(x,'tree',x.shareId,x.text);
    if(x.kind==='lovee'&&x.who&&x.sameMember())await hide(x,'owner',x.who);
   }
  }catch{
   if(showResult())LT.toast(T('sfSentHideFail'));
   return
  }
  if(!showResult())return;
  const refresh=current();
  if(refresh)x.after?.();
  const stillHere=onScreen(x,box);
  told(stillHere,async()=>{
   if(!x.sameMember())return;
   if(x.kind==='comment')await unhide('comment',x.commentId,x.sameMember);
   else if(x.kind==='moment')await unhide('moment',x.momentId,x.sameMember);
   else{
    await unhide('tree',x.shareId,x.sameMember);
    if(x.kind==='lovee'&&x.who&&x.sameMember())await unhide('owner',x.who,x.sameMember);
   }
   if(refresh&&stillHere())x.again?.()
  });
 }
 async function block(x){
  const way=blockWay(x);if(!way)return;
  d.close();
  const yes=await LT.ask(T('sfBlockAsk'),{okLabel:T('sfBlock'),cancelLabel:T('cancel')});
  if(!yes){first(x);if(!d.open)d.showModal();return}
  try{await send(way,'POST')}
  catch(e){oops(e);return}
  // 댓글의 이름 칸은 별명이 아닐 수 있다('떠난 회원') — 별명일 때만 이름으로 가린다.
  const who=whoOf(x.kind==='comment'?x.handle:x.who);if(who)blocked.add(who);else if(x.kind!=='comment')gone.add(x.shareId);
  // 되돌리기는 차단만 푼다. 끊긴 팔로우는 돌아오지 않아 그렇게 적는다. 별명을 모르는 사람은 내 메뉴의 차단한 러비에서 푼다.
  const name=nameOf(x);rev++;LT.toast(named('sfBlockedX','sfBlocked',name),name?[T('sfUnblock'),async()=>{
   try{await send('/api/community/me/blocks/'+encodeURIComponent(name),'DELETE')}catch(e){oops(e);return}
   blocked.delete(who);rev++;(x.again||x.after)?.()
  }]:null);
  // #3135: 이름 없는 사람은 이름으로 미리 거를 수 없다 — 댓글 목록을 서버에서 다시 읽어 같은 사람의 다른 댓글까지 가린다. 식별 값은 새로 내보내지 않는다.
  if(x.kind==='comment'&&!who)(x.blocked||x.again||x.after)?.();else (x.blocked||x.after)?.()
 }
 function open(x,resumed=false){
  if(!Store.nick){if(!resumed)savePending(x);LT.login();return}
  if(!x||x.mine||whoOf(x.who)===me())return;
  for(const flow of sending)if(flow.sameMember()&&samePending(flow,x))return;
  const nick=Store.nick,subject=ServerApi.subject();
  const sameMember=()=>Store.nick===nick&&ServerApi.subject()===subject;
  // 이 창이 가리키는 순간과 접수 번호는 배경 재생이나 재시도에 따라 바뀌지 않는다.
  first({...x,sameMember,reel:x.reel||(Reel.on?Reel.now:null),key:requestKey(),done:false,uncertain:false});
  if(!d.open)d.showModal()
 }
 function dot(cls,read,fn){
  const b=button('sfDots '+cls,'',e=>{e?.stopPropagation?.();fn()},read||T('sfReportBlock'));
  b.innerHTML=DOTS;b.title=T('sfReportBlock');
  return b
 }
 function tree(t){
  let b=document.getElementById('safeTree');
  const show=others(t);
  const target=()=>({kind:'tree',shareId:b.tree.key,who:b.tree.who,text:b.tree.name,after:()=>LT.go('/'),again:()=>LT.go('/tree?t='+encodeURIComponent(b.tree.key))});
  if(!b){
   b=dot('sfTree',T('sfReport_tree'),()=>open(target()));
   b.id='safeTree';
   const who=document.getElementById('treeWho');if(who)who.after(b)
  }
  b.hidden=!show;b.tree=t;
  if(show)maybe(target());
 }
 function moment(t,m){
  let b=document.getElementById('safeMoment');
  const show=others(t)&&!!m?.momentKey;
  const target=()=>{const now=b.moment,tree=b.tree;return {kind:'moment',shareId:tree.key,momentId:now.momentKey,who:tree.who,text:now.note||tree.name,after:()=>{if(globalThis.TreePage)TreePage.repaint()},again:()=>LT.go('/tree?t='+encodeURIComponent(tree.key))}};
  if(!b){
   b=dot('',T('sfReport_moment'),()=>open(target()));
   b.id='safeMoment';
   const acts=document.getElementById('seeActs');if(acts)acts.append(b)
  }
  b.hidden=!show;b.tree=t;b.moment=m;
  if(show)maybe(target());
 }
 function comment(li,r,again){
  if(!li||!r||r.mine||!r.id||whoOf(r.who)===me())return;
  const x={kind:'comment',shareId:r.shareId,momentId:r.momentId,commentId:r.id,who:r.who,handle:r.authorHandle,text:r.text,
   after:again,again,blocked:()=>{li.remove();again?.()}};
  if(comments.has(r.id)){li.hidden=true;return}
  const b=dot('',T('sfReport_comment'),()=>open(x));
  li.append(b);maybe(x);
 }
 // 남의 공개 순간인가: 예시 트리와 내 것은 아니다. 별명이 없는 사람의 것도 남의 것이다.
 const others=t=>!!t&&!t.mine&&!t.mix&&!t.shelf&&!!t.key&&(t.who?whoOf(t.who)!==me():Store.nick!==T('me')||!!ours&&!ours.has(t.key));
 // 순간 카드와 릴에 다는 ⋯. 내 것이면 만들지 않는다.
 function spot(t,m,after,again){
  if(!others(t)||!m?.momentKey)return null;
  const x={kind:'moment',shareId:t.key,momentId:m.momentKey,who:t.who,text:m.note||m.videoTitle||t.name,after,again};
  const d=dot('sfSpot',T('sfReportBlock')+' · '+(m.note||m.videoTitle||t.name||''),()=>open(x));
  maybe(x);return d
 }
 // 신고하거나 차단해 가린 것인가
 const shows=(t,m)=>!(hides.tree.has(t.key)||gone.has(t.key)||m&&hides.moment.has(m.momentKey)||hides.owner.has(whoOf(t.who))||blocked.has(whoOf(t.who)));
 function lovee(card,x){
  if(!card||!x)return;
  const who=whoOf(x.who),share=(x.ts&&x.ts[0]&&x.ts[0].key)||'';
  if(!who||who===me())return;
  if(hides.owner.has(who)||blocked.has(who)){card.hidden=true;return}
  const top=card.querySelector('.loveeTop')||card;
  const target={kind:'lovee',shareId:share,who:x.who,text:x.who,after:()=>LT.go(LT.here())};
  top.append(dot('lvDots',T('sfReport_lovee'),()=>open(target)));
  maybe(target);
 }
 // 설정 → 차단한 러비(디자인 v7.12 safe.js 의 list): 칸 하나와 그 아래 설명 한 줄
 function blockedList(){
  if(!Store.nick)return [];
  const card=el('div','mnCard');card.id='safeBlocks';card.append(el('p','mnNone',T('loadingDots')));
  send('/api/community/me/blocks','GET').then(got=>{
   takeBlocks(got);ServerApi.learnFaces(got);      // #3213 별명과 함께 온 캐릭터(없으면 첫 글자)
   const rows=got?.items||[];
   card.replaceChildren(...(rows.length?rows.map(r=>{
    // 별명이 없는 사람은 서버가 준 열쇠(ref)로 푼다. 열쇠는 화면에 보이지 않는다.
    const line=el('div','sfLine'),who=r.unnamed?T('sfUnnamed'):r.handle,key=r.unnamed?r.ref:r.handle;
    const b=button('line small',T('sfUnblock'),async()=>{
     b.disabled=true;
     try{await send('/api/community/me/blocks/'+encodeURIComponent(key),'DELETE');if(r.handle)blocked.delete(whoOf(r.handle));else unnamed=Math.max(0,unnamed-1);gone.clear();rev++;line.remove();if(!card.children.length)card.append(el('p','mnNone',T('sfNoneBlocked')))}
     catch(e){oops(e);b.disabled=false}
    });
    line.append(Lovee.avatar(who),el('b','',who),b);return line
   }):[el('p','mnNone',T('sfNoneBlocked'))]))
  }).catch(()=>card.replaceChildren(el('p','mnNone',T('pleaseTryAgain'))));
  return [card,el('p','sfHint',Lang.now==='ko'?T('mine51_blockSay'):T('sfUnblockHint'))]
 }
 return {
  ready,get known(){return known()},get unnamed(){return unnamed>0||gone.size>0},open,tree,moment,comment,lovee,spot,shows,get rev(){return rev},blocked:blockedList,
  pending:()=>{const row=pending();return row?{...row}:null},clearPending,
  hidesTree:id=>hides.tree.has(id),
  hidesMoment:id=>hides.moment.has(id),
  hidesComment:id=>hides.comment.has(id)||comments.has(id),
  hidesWho:who=>{const h=whoOf(who);return !!h&&(hides.owner.has(h)||blocked.has(h))},
  showTree:id=>unhide('tree',id),
  showMoment:id=>unhide('moment',id),
  forgetHidden:(kind,id)=>{
   if(kind==='comment'){const local=comments.delete(id);if(local)saveComments();if(hides.comment.delete(id)||local)rev++;return}
   const set=kind==='tree'?hides.tree:kind==='moment'?hides.moment:kind==='owner'?hides.owner:null;if(set&&set.delete(kind==='owner'?whoOf(id):id))rev++
  }
 }
})();

// #3135: 댓글 삭제 되돌리기 띠. 4.1 comment-undo.mjs 와 같은 10초, 마우스·초점이 안에 있으면 남은 시간을 멈춘다.
globalThis.CommentUndo=(()=>{
 const {el,button}=LT;
 function show(host,restore,onRestored){
  if(!host||typeof restore!=='function')return ()=>{};
  const bar=el('div','community-comment-undo');bar.setAttribute('role','status');
  const text=el('span','',T('commentUndoNotice'));
  const go=button('',T('undo'),()=>{},T('undo'));
  bar.append(text,go);host.append(bar);
  let done=false,timer=null,remain=10000,started=0,hover=false,focus=false;
  const stop=()=>{if(timer!=null){clearTimeout(timer);timer=null;remain=Math.max(0,remain-(Date.now()-started))}};
  const dismiss=()=>{if(done)return;done=true;stop();bar.remove()};
  const start=()=>{if(done||timer!=null||hover||focus)return;started=Date.now();timer=setTimeout(dismiss,remain)};
  bar.addEventListener('mouseenter',()=>{hover=true;stop()});
  bar.addEventListener('mouseleave',()=>{hover=false;start()});
  bar.addEventListener('focusin',()=>{focus=true;stop()});
  bar.addEventListener('focusout',e=>{if(e.relatedTarget&&bar.contains(e.relatedTarget))return;focus=false;start()});
  go.onclick=async()=>{
   if(done||go.disabled)return;
   go.disabled=true;
   let answer=null;
   try{answer=await restore()}catch{answer={ok:false}}
   if(done)return;
   if(answer&&answer.ok){dismiss();onRestored?.(answer.comment)}
   else{go.disabled=false;text.textContent=T('commentUndoFailed')}
  };
  start();return dismiss
 }
 return {show}
})();
