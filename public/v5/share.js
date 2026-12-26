'use strict';
// #3000 묶음 F: 공유(2판 share.js 를 우리 v5 에 맞춰 새로 짬).
// 4.1 공유 행(lovetree_shares) 하나를 그대로 쓴다 — 새 공유 체계를 만들지 않는다(같은 shareId).
//   공유 창: 축하 모양(하트·별·나무) 고르기 · 미리보기 · 주소 복사 · 공유 취소.
//   공유 주소: /v5/tree?t=<shareId> — 받는 사람은 같은 주소로 연다(로그인 없이도 본다).
//   축하 모양은 서버 표 lovetree_v5_share_state 에 얹는다(form·n·days·template·skin·bare·at·looks …).
//   bare(메모 빼고 공유)면 메모성 값(보드 글·실 까닭·접기·핀)을 뺀 사본만 보낸다(서버도 한 번 더 거른다).
// #3135: 창을 여는 것만으로는 링크를 만들지도 공개로 바꾸지도 않는다. [링크 복사]나 앱 단추를 누른 때에만 만들고,
//  누르기 전에 이 트리가 모두에게 보여진다는 것을 알린다. 미리 보기 그림은 링크 없이 기기에서 그린다.
const Share=(()=>{
 const box=$('share'),dead=$('shareDead'),lost=$('shareFail');
 let now=null,mark=0,shareId='';
 const urlOf=id=>location.origin+'/v5/tree?t='+id;
 const enc=encodeURIComponent;
 const sanctionErr=e=>{const code=String(e?.code||'');if(code!=='member_write_restricted'&&code!=='account_suspended')return false;if(!e.signaled&&typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function')ServerApi.notifySanction(code,e?.status||403);return true};
 // 메모성 값(보드 글 · 실 까닭 · 접기 · 핀)을 뺀 사본
 const withoutDayNotes=looks=>{const a=looks&&typeof looks==='object'?looks:{};const {dayNotes,...rest}=a;return rest};
 const plainLooks=looks=>{const a=withoutDayNotes(looks);const {fold,pins,whys,...rest}=a;if(!rest.board)return rest;const b={...rest.board,words:[],ties:(rest.board.ties||[]).map(t=>({...t,why:''}))};return {...rest,board:b}};
 const showFail=text=>{if(!lost)return;lost.replaceChildren(text||'');lost.hidden=!text};
 const hideFail=()=>{if(!lost)return;lost.hidden=true;lost.replaceChildren()};
 const showLink=url=>{const row=$('shareLinkBox'),input=$('shareLinkUrl');if(!row||!input)return;input.value=String(url||'');row.hidden=!url};
 const hideLink=()=>showLink('');
 const current=w=>w&&w===now&&box.open;
 const plainShare=(tree,r)=>r&&r.treeId===tree.key&&r.status==='active'&&r.mode!=='video'&&!r.withMemo;
 // 축하 모양이 아닐 때의 미리보기 그림: 어두운 바탕에 이름과 순간 수.
 function card(tree,name){
  const cv=document.createElement('canvas'),p=cv.getContext('2d');cv.width=1200;cv.height=630;
  p.fillStyle='#17181d';p.fillRect(0,0,1200,630);
  const items=tree.moments.filter(m=>!m.out).slice(0,6);items.forEach((m,i)=>{p.fillStyle=['#ffd93d','#ff8fb0','#8fb8ff','#7fe0c8','#ffb35c','#b9a8ff'][i%6];p.globalAlpha=.85;p.beginPath();p.arc(150+i*170,250+(i%2)*70,34,0,7);p.fill()});p.globalAlpha=1;
  p.fillStyle='#fff';p.textAlign='center';p.textBaseline='middle';p.font='800 64px "Pretendard Variable",Pretendard,sans-serif';
  const line=Array.from(String(name||''));while(line.length&&p.measureText(line.join('')).width>1040)line.pop();p.fillText(line.join('')+(line.length<String(name||'').length?'…':''),600,470);
  p.fillStyle='#a2a2a2';p.font='600 30px "Pretendard Variable",Pretendard,sans-serif';p.fillText(T('momentsN',tree.moments.length),600,545);
  return cv
 }
 async function open(tree,{skin='',at='',form='',bare=null,persist=false}={}){
  if(!tree?.moments?.length||!tree.moments.some(m=>!m.out)){LT.toast(T('noPlayableMoments'));return}
  const id=++mark,items=tree.moments.filter(m=>!m.out),canShape=Cheer.sends(tree)||!!form;
  const f=form&&Cheer.marks(tree).at(-1)?form:'';
  const done=f?Cheer.marks(tree).at(-1):null,line=done?T('inNDays2',{n:done.k,d:done.days}):'',name=line||tree.name;
  // 메모와 보드에 적은 글은 트리의 메모를 공개했을 때만 함께 간다(#3192). 서버도 그 밖에는 뺀다.
  if(bare==null)bare=!tree.memoOpen;
  $('shareOpenNote').textContent=T('shareOpenNote');if(!(box.open&&now?.tree?.key===tree.key))$('shareOpenNote').hidden=true;
  hideFail();hideLink();
  $('shareName').textContent=name;$('sharePic').removeAttribute('src');
  $('shareForms').hidden=!canShape;$('formPick').hidden=!canShape;
  $('formPick').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.value===f));b.onclick=()=>{if(b.value!==f)open(tree,{skin,at,form:b.value,bare,persist:true})}});
  $('shareMore').hidden=true;box.querySelector('[data-share=more]').setAttribute('aria-expanded','false');
  box.querySelector('[data-share=revoke]').hidden=true;
  box.classList.add('busy');if(!box.open)box.showModal();
  const drawSkin=skin||tree.skin||'mind';
  const st={template:drawSkin,skin:drawSkin,bare:!!bare,looks:bare?plainLooks(tree.looks):withoutDayNotes(tree.looks)};
  if(f&&done){st.form=f;st.n=done.k;st.days=done.days}
  if(at)st.at=at;
  now={tree,skin,at,form:f,name,line,bare,url:'',pic:null,st,saved:false,sid:'',half:false,making:null};shareId='';void readOpen(tree);
  try{
   const cv=f?await Cheer.picture(tree,f,done?done.k:items.length,line||T('momentsN',items.length),1200,630):card(tree,name);
   if(id!==mark)return;
   now.pic=cv;$('sharePic').src=cv.toDataURL('image/jpeg',.86);
   // 받은 트리는 받은 주소 그대로 보낸다(내 공유를 새로 만들지 않는다).
   if(!tree.key){box.classList.remove('busy');return}
   if(!tree.mine){now.url=/^[A-Za-z0-9_-]{20,64}$/.test(tree.key)?urlOf(tree.key):'';box.classList.remove('busy');return}
   // #3135: 여는 것만으로는 링크를 만들지 않는다. 이미 나눈 살아 있는 메모 링크가 있으면 읽기만 해서 보여 준다.
   if(typeof account.listMyShares==='function'){
    try{
     const rows=await account.listMyShares();
     if(id!==mark)return;
     const hit=(Array.isArray(rows)?rows:[]).find(r=>plainShare(tree,r));
     if(hit&&/^[A-Za-z0-9_-]{20,64}$/.test(String(hit.id||''))){shareId=now.sid=String(hit.id);now.url=urlOf(shareId);box.querySelector('[data-share=revoke]').hidden=false}
    }catch{}
    if(id!==mark)return;
   }
   // 모양 고르기를 바꾼 것이면 이미 있는 링크의 공유 상태도 새 값으로 남긴다(없는 링크는 만들지 않는다).
   if(persist&&shareId){
    try{await account.saveShareState(shareId,st);now.saved=true}
    catch(e){if(id!==mark)return;if(sanctionErr(e)){box.close();return}showFail(T('sharePreviewFail'))}
    if(id!==mark)return;
   }
   box.classList.remove('busy')
  }catch(e){if(id===mark){box.classList.remove('busy');box.close();if(sanctionErr(e))return;LT.toast(T('pleaseTryAgain'))}}
 }
 // 공개 상태는 서버의 답만 믿는다(#3222). 안내는 '나만 보기'라는 답을 받은 내 트리에서만 보인다.
 // 답을 기다리는 사이 상태가 바뀌었으면 늦은 답은 버린다. 못 읽었으면 아무 말도 하지 않는다.
 const turns=new Map(),turn=key=>turns.get(key)||0;
 const sayOpen=on=>{$('shareOpenNote').hidden=!(on===false&&now?.tree?.key&&now.tree.mine)};
 async function readOpen(tree,force=false){
  if(!tree?.key||!tree.mine||typeof account.treeVisibility!=='function')return null;
  const at=turn(tree.key);let got=null;
  try{got=await account.treeVisibility(tree.key)}catch{}
  if(!['public','private'].includes(got?.visibility))return null;
  if(at!==turn(tree.key))return got;
  const on=got.visibility==='public';
  if(force||!!tree.open!==on)markOpen(tree,on);
  else if(now?.tree?.key===tree.key)sayOpen(on);
  return got
 }
 // 서버의 공개 상태를 화면에 맞춘다. 창을 닫았거나 다른 트리의 공유를 열었어도 그 트리를 보여 주는 곳은 모두 고친다.
 function markOpen(tree,on){
  tree.open=on;turns.set(tree.key,turn(tree.key)+1);if(now?.tree?.key===tree.key)sayOpen(on);
  if(typeof Store==='object')for(const t of Store.trees||[])if(t&&t.key===tree.key)t.open=on;
  const seen=typeof TreePage==='object'?TreePage?.tree:null;
  if(seen&&seen.key===tree.key){seen.open=on;const b=$('treeOpen');if(b){b.textContent=T(on?'public':'onlyMe');b.setAttribute('aria-pressed',String(on))}}
 }
 // 만들기가 실패로 끝나면 공개 상태를 짐작하지 않고 서버에서 읽는다(대답만 잃었을 수 있다).
 const syncOpen=tree=>readOpen(tree,true);
 function forget(w){
  w.sid='';w.url='';w.saved=false;w.half=false;
  if(w!==now)return;
  shareId='';box.querySelector('[data-share=revoke]').hidden=true;hideLink()
 }
 // 목록이나 도전 주소 캐시는 후보일 뿐이다. 활성 주소와 공개 상태는 같은 조회로 맞춘다.
 function applyAccess(tree,seen){
  if(!seen)return;
  markOpen(tree,seen.visibility==='public');
  if(now?.tree.key===tree.key&&now.sid&&!seen.activeShares.some(r=>r.id===now.sid&&plainShare(tree,r)))forget(now)
 }
 async function refreshAccess(tree){
  const seen=await account.treeAccess(tree.key).catch(()=>null);
  applyAccess(tree,seen);
  return seen
 }
 // 답이 만들어진 뒤에 다른 탭이 잠갔다면 새 값은 화면에만 쓴다. 이 누름으로 다시 보내지 않는다.
 async function withActive(tree,sid,deliver){
  const stamp=account.shareStamp(tree.key);
  const seen=await account.treeAccess(tree.key).catch(()=>null);
  if(seen&&typeof stamp==='string'&&stamp===account.shareStamp(tree.key)){
   applyAccess(tree,seen);
   const row=seen.activeShares.find(r=>r.id===sid);
   if(!row)return false;
   if(stamp===account.shareStamp(tree.key))return (await deliver(row))!==false
  }
  await refreshAccess(tree);
  return false
 }
 // 링크는 생겼는데 보던 모양을 못 남긴 것: 링크와 [공유 취소]를 그대로 두고, 저장만 다시 한다.
 function halfDone(w){
  const again=LT.el('button','',T('loadFailedRetry'));again.type='button';
  const retry=async()=>{again.disabled=true;if(await saveState(w)){if(w===now&&box.open){hideFail();hideLink()}LT.toast(T('shareLookSaved'))}};
  if(w!==now)return;
  if(!box.open){LT.toast(T('shareHalfDone'),[T('loadFailedRetry'),()=>void retry()]);return}
  again.onclick=()=>void retry();
  const held=lost.contains(document.activeElement);
  showLink(w.url);lost.replaceChildren(T('shareHalfDone')+' ',again);lost.hidden=false;
  if(held)again.focus({preventScroll:true})
 }
 // 공유 상태만 남긴다. 링크를 만들거나 공개 상태를 바꾸지 않는다.
 async function saveState(w){
  const sid=w.sid;if(!sid)return false;
  try{await account.saveShareState(sid,w.st||{});if(w.sid!==sid)return false;w.saved=true;w.half=false;return true}
  catch(e){
   if(sanctionErr(e)){if(w===now)box.close();return false}
   if(w.sid!==sid)return false;      // 그사이 취소한 링크
   const seen=await refreshAccess(w.tree);
   if(w!==now)return false;
   if(w.sid!==sid||!seen){w.url='';hideLink();showFail(T('shareSaveFail'))}
   else if(w.half)halfDone(w);else showFail(T('sharePreviewFail'));
   return false
  }
 }
 // [링크 복사]나 앱 단추를 누른 때에만 서버에 링크를 만들게 하고 트리를 공개로 바꾼다.
 // 만드는 동안 단추를 또 눌러도 링크를 하나 더 만들지 않는다.
 async function makeShare(w,t){
  hideFail();hideLink();turns.set(t.key,turn(t.key)+1);if(w===now)sayOpen(null);      // 만드는 동안에는 어느 쪽이라고 말하지 않는다
  let sid='';
  try{
   sid=await account.shareTree(t.key,undefined,{requirePublic:!!t.open});
   if(!sid)throw new Error('no_share')
  }catch(e){
   void syncOpen(t);
   if(w!==now)return '';
   if(sanctionErr(e)){box.close();return ''}
   // 실패했는데 된 것처럼 보이지 않는다: 링크 없음, 복사 안 함, 까닭을 창 안에 남긴다.
   showFail(T('shareSaveFail'));
   return ''
  }
  // 뒤이은 저장이 실패해도 번호와 주소를 버리지 않는다. 실제 공개 범위는 활성 조회에서 맞춘다.
  w.sid=sid;w.url=urlOf(sid);w.half=true;
  if(w===now){shareId=sid;const revokeBtn=box.querySelector('[data-share=revoke]');if(revokeBtn)revokeBtn.hidden=false}
  if(!await saveState(w))return '';
  if(!current(w)){await refreshAccess(t);return ''}
  return sid
 }
 // 방문자는 받은 주소를 그대로 보낸다. 내 주소는 저장·그림 준비까지 끝난 뒤에 확인한다.
 async function send(w,kind,deliver){
  if(!current(w)||w.revoking)return;
  const tree=w.tree;
  if(!tree.mine||!tree.key){if(w.url)await deliver(w);return}
  if(kind==='image'&&!w.url)return;
  if(!w.sid&&!w.making)w.making=makeShare(w,tree).finally(()=>{w.making=null});
  if(w.making&&(!await w.making||!current(w)))return;
  const sid=w.sid;
  if(kind==='link'&&!w.saved&&!await saveState(w))return;
  if(!current(w)||!sid||sid!==w.sid||w.revoking)return;
  const sent=await withActive(tree,sid,row=>{
   if(!current(w)||w.revoking||w.sid!==sid||!plainShare(tree,row))return false;
   w.url=urlOf(sid);
   return deliver(w)
  });
  if(!sent&&current(w)&&!w.revoking&&(!w.sid||w.sid===sid)){
   w.url='';hideLink();showFail(T('shareSaveFail'))
  }
 }
 async function copyText(text){
  try{
   if(!navigator.clipboard||typeof navigator.clipboard.writeText!=='function')throw new Error('no_clipboard');
   await navigator.clipboard.writeText(text);return true
  }catch{return false}
 }
 const copied=say=>{hideFail();hideLink();LT.toast(say||T('linkCopied'))};
 const blockedCopy=url=>{showLink(url);showFail(T('shareCopyBlocked'))};
 const blockedApp=url=>{showLink(url);showFail(T('shareAppBlocked'))};
 const out=url=>{try{const w=window.open(url,'_blank');if(w)try{w.opener=null}catch{};return !!w}catch{return false}};
 function openOut(make){
  return send(now,'app',w=>{
   if(out(make(w))){hideFail();hideLink()}else blockedApp(w.url)
  })
 }
 function copy(w,kind){
  return send(w,kind,async()=>{
   const url=w.url,ok=await copyText(url);
   if(!current(w)||w.url!==url)return;
   if(ok)copied(kind==='image'?T('imageSavedLinkCopied'):T('linkCopied'));else blockedCopy(url)
  })
 }
 // #3135: 공유를 취소하면 공개로 바뀌었던 트리를 [나만 보기]로 되돌릴지 묻는다. 처음 고른 것은 되돌리기다.
 // 남은 링크를 읽지 못했으면(unsure) 다른 링크가 있을 수 있다고 알리고, 되돌리기를 먼저 고르지 않는다.
 async function askRevert(tree,unsure=false){
  const asking=LT.ask(T(unsure?'revertUnsureAsk':'revertPrivateAsk'),{okLabel:T('revertPrivateDo'),cancelLabel:T('keepPublicDo')});
  $(unsure?'askNo':'askYes')?.focus();
  const ok=await asking;
  if(!ok)return false;
  try{
   await account.open(tree.key,false);
   markOpen(tree,false);
   return true
  }catch(e){
   const seen=await refreshAccess(tree);
   if(seen?.visibility==='private'&&!seen.activeShares.length)return true;
   throw e
  }
 }
 // 주인이 공유를 취소한다(4.1 공유 취소와 같은 길). 취소한 주소로 들어오면 안내가 뜬다.
 async function revoke(){
  const w=now,tree=w?.tree,sid=w?.sid;
  if(!sid||!current(w)||w.revoking)return;
  w.revoking=true;
  try{
   let checked;
   try{await account.revokeShare(sid)}catch(e){
    checked=await refreshAccess(tree);
    if(!checked){w.url='';if(current(w))hideLink();throw e}
    if(checked.activeShares.some(r=>r.id===sid))throw e
   }
   forget(w);
   if(!current(w))return;
   hideFail();hideLink();box.close();
   let remaining=false,unsure=false;
   if(checked)remaining=!!checked.activeShares.length;
   else if(tree?.key&&tree.mine&&typeof account.listMyShares==='function'){
    try{const rows=await account.listMyShares();remaining=(Array.isArray(rows)?rows:[]).some(r=>r&&r.treeId===tree.key&&r.status==='active');unsure=!remaining&&rows?.partial===true}catch{unsure=true}
   }
   if(w===now&&tree?.key&&tree.mine&&tree.open===true&&!remaining)await askRevert(tree,unsure);
   LT.toast(T('shareRevoked'))
  }
  catch(e){if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))}
  finally{w.revoking=false}
 }
 const acts={
  link:()=>copy(now,'link'),
  more:b=>{const m=$('shareMore');m.hidden=!m.hidden;b.setAttribute('aria-expanded',String(!m.hidden))},
  x:()=>openOut(p=>'https://x.com/intent/post?text='+enc(p.name||'')+'&url='+enc(p.url)),
  facebook:()=>openOut(p=>'https://www.facebook.com/sharer/sharer.php?u='+enc(p.url)),
  threads:()=>openOut(p=>'https://www.threads.net/intent/post?text='+enc(p.name+'\n'+p.url)),
  revoke:()=>revoke(),
  async image(b){
   const w=now;
   if(!w?.pic)return;b.disabled=true;
   try{
    const blob=await new Promise(r=>w.pic.toBlob(r,'image/png')),a=LT.el('a');
    if(!current(w))return;
    a.href=URL.createObjectURL(blob);a.download=String(w.name||'lovetree').replace(/[\\/:*?"<>|]/g,' ').trim()+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
    if(w.url)await copy(w,'image');
    else LT.toast(T('imageSavedOnly'))
   }catch{LT.toast(T('couldntMakeTheImage'))}finally{b.disabled=false}
  }
 };
 box.querySelectorAll('[data-share]').forEach(b=>{if(b.dataset.share==='revoke')b.hidden=true;b.onclick=()=>{const act=acts[b.dataset.share];if(act)void act(b)}});
 box.addEventListener('close',()=>{if(!box.hidden)$('shareMore').hidden=true;box.querySelector('[data-share=more]').setAttribute('aria-expanded','false')});
 // 받은 쪽: 공유 상태를 읽어 축하 모양이면 Cheer.receive 로 연다(로그인 없이도 읽는다 — 4.x 공개 규칙).
 async function view(tree,shareKey,pick){
  if(!tree||!shareKey)return null;
  let row=null;try{row=await account.shareState(shareKey)}catch{return null}
  if(row&&row.form)Cheer.receive(tree,row,m=>{const i=tree.moments.findIndex(x=>x.momentKey===m.momentKey);if(i>=0)pick(i)});
  return row
 }
 function deadBox(title,{line='',retry=null}={}){
  dead.querySelector('b').textContent=title||T('shareRevoked');
  const p=dead.querySelector('p');if(p){p.textContent=line||'';p.hidden=!line}
  const btn=$('shareDeadRetry');if(btn){btn.hidden=typeof retry!=='function';btn.onclick=()=>{dead.close();if(typeof retry==='function')retry()}}
  if(!dead.open)dead.showModal();
  if(typeof retry==='function'&&btn)btn.focus({preventScroll:true})
 }
 // 취소·비공개 등으로 볼 수 없을 때 안내
 function notice(title,line){deadBox(title||T('shareRevoked'),{line:line||T('shareRevokedNote')})}
 // #3135: 차단한 사이의 공유는 화면에서도 한 가지 말로만 막는다(누가 차단했는지 말하지 않는다).
 function unviewable(){deadBox(T('shareUnviewableTree'))}
 // 차단 여부를 읽지 못했을 때: 열지 않고 [다시 시도]를 보인다.
 function unavailable(retry){deadBox(T('shareUnavailable'),{retry})}
 $('shareDeadGo').onclick=()=>{dead.close();if(typeof LT.swap==='function')LT.swap('/');else location.href='/v5/'};
 return {open,revoke,view,notice,unviewable,unavailable,urlOf,plainLooks,withActive,refreshAccess,get url(){return now?.url||''},get shareId(){return shareId}}
})();
