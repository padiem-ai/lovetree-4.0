'use strict';
// #3094 묶음 ㄱ: 공유창. /v5/share.js 를 갈라 8곳과 영상만/메모도 함께를 더한다.
// #3135: 창을 여는 것만으로는 링크를 만들지도 공개로 바꾸지도 않는다. [링크 복사]나 앱 단추를 누른 때에만 만들고,
//  누르기 전에 이 트리가 모두에게 보여진다는 것을 알린다. 미리 보기 그림은 링크 없이 기기에서 그린다.
const Share=(()=>{
 const box=$('share'),dead=$('shareDead'),lost=$('shareFail');
 let now=null,mark=0,shareId='',told='',wait=0;
 // 보내는 주소: 미리보기 카드(/t/)가 한마디를 설명으로 보여 주고, 사람은 바로 5.1 의 그 트리로 간다.
 // key: 메모를 담은 링크의 열쇠(#3192). 주소의 # 뒤는 서버 기록과 미리보기 봇에 남지 않는다. 다시 보낼 때는 붙이지 않는다.
 const cardOf=(id,key='')=>location.origin+'/t/'+id+'?v=51'+(key?'#m='+key:'');
 const urlOf=id=>location.origin+'/v51/tree?t='+id;
 const enc=encodeURIComponent;
 const sanctionErr=e=>{const code=String(e?.code||'');if(code!=='member_write_restricted'&&code!=='account_suspended')return false;if(!e.signaled&&typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function')ServerApi.notifySanction(code,e?.status||403);return true};
 const phone=()=>matchMedia('(pointer:coarse)').matches&&typeof navigator.share==='function';
 const withoutDayNotes=looks=>{const a=looks&&typeof looks==='object'?looks:{};const {dayNotes,...rest}=a;return rest};
 const plainLooks=looks=>{const a=withoutDayNotes(looks);const {fold,pins,whys,...rest}=a;if(!rest.board)return rest;const b={...rest.board,words:[],ties:(rest.board.ties||[]).map(t=>({...t,why:''}))};return {...rest,board:b}};
 // 메모로 다루는 글: 순간 메모와 붙인 초 · 보드에 적은 글과 실의 까닭. 날짜 메모지는 주인만 보므로 어느 링크에도 담지 않는다.
 const noted=t=>{const b=t?.looks?.board;return !!(t&&t.mine&&(t.moments.some(m=>m.memo)||b?.words?.length||(b?.ties||[]).some(x=>x?.why)))};
 // 미리 보기 그림에는 메모에서 옮겨 간 한마디도 넣지 않는다. 그림은 링크보다 멀리 간다.
 const bareItems=(tree,openNote)=>tree.moments.filter(m=>!m.out).map(m=>({id:m.id,momentKey:m.momentKey,vertical:!!m.vertical,label:openNote({...m,note:m.label||m.note||''})}));
 // 창 안의 까닭·링크 보여 주기. 실패를 성공처럼 보이지 않기 위해 창 안에 그대로 남긴다.
 const showFail=text=>{if(!lost)return;lost.replaceChildren(text||'');lost.hidden=!text};
 const hideFail=()=>{if(!lost)return;lost.hidden=true;lost.replaceChildren()};
 const showLink=url=>{const row=$('shareLinkBox'),input=$('shareLinkUrl');if(!row||!input)return;input.value=String(url||'');row.hidden=!url};
 const hideLink=()=>{const row=$('shareLinkBox');if(row)row.hidden=true};
 async function open(tree,{skin='',at='',form='',bare=null,asked=false,persist=false}={}){
  if(!tree?.moments?.length||!tree.moments.some(m=>!m.out)){LT.toast(T('noPlayableMoments'));return}
  clearTimeout(wait);
  const play=tree.play&&typeof Arcade!=='undefined'?Arcade.idOf(tree.play)||'':'';
  if(!tree.key&&!play)return;
  const id=++mark,items=tree.moments.filter(m=>!m.out),canShape=Cheer.sends(tree)||!!form;
  const f=form&&Cheer.marks(tree).at(-1)?form:'';
  const done=f?Cheer.marks(tree).at(-1):null,line=done?done.days?T('inNDays2',{n:done.k,d:done.days}):T('momentCount',done.k):'',name=line||(play&&Arcade.displayName(tree.play))||tree.name;
  const has=noted(tree),pub=has&&tree.memoOpen===true;
  if(pub)bare=false;else if(bare==null)bare=true;
  // 고르는 칸에서 영상만(기본 선택 포함)이면 서버가 글을 빼는 링크를, 메모도 함께면 그 링크에만 메모를 담는 새 링크를 만든다(#3192).
  // 트리의 메모 공개(memoOpen)는 여기서 켜지 않는다. 전에 켜 둔 트리는 [메모 공개 끄기]로 끌 수 있다.
  const video=has&&!pub&&!!bare,withMemo=has&&!pub&&!bare,memoSay=$('shareMemoSay');
  if(memoSay){memoSay.hidden=!has||pub;memoSay.textContent=T(withMemo?'shareMemoLinkSay':'shareMemoLeftSay')}
  const memo=$('shareMemo'),bareBox=$('shareBare'),openNote=$('shareMemoOpen'),offBtn=$('shareMemoOff');
  if(memo)memo.hidden=!has;
  if(bareBox)bareBox.hidden=!has||pub;
  if(openNote)openNote.hidden=!pub;
  if(offBtn){offBtn.hidden=!pub;offBtn.onclick=async()=>{
    try{await account.saveTreeExtras(tree.key,{memoOpen:false});tree.memoOpen=false}
    catch(e){if(sanctionErr(e)){box.close();return}LT.toast(T('pleaseTryAgain'));return}
    open(tree,{skin,at,form:f,bare:true,persist:true})
  }}
  if(bareBox)bareBox.querySelectorAll('button').forEach(b=>{
    const on=(b.value==='bare')===!!bare;b.setAttribute('aria-pressed',String(on));
    b.onclick=()=>{if(!on&&!pub)open(tree,{skin,at,form:f,bare:b.value==='bare',persist:true})}
  });
  if(!(box.open&&now?.tree?.key===tree.key))$('shareOpenNote').hidden=true;
  hideFail();hideLink();Invite.fill({play,tree,done});if(typeof Storybook==='object')Storybook.shared(tree);
  $('shareName').textContent=name;$('sharePic').removeAttribute('src');
  $('shareForms').hidden=!canShape;$('formPick').hidden=!canShape;
  $('formPick').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.value===f));b.onclick=()=>{if(b.value!==f)open(tree,{skin,at,form:b.value,bare,asked,persist:true})}});
  const revokeBtn=box.querySelector('[data-share=revoke]');if(revokeBtn)revokeBtn.hidden=true;
  box.classList.add('busy');if(!box.open)box.showModal();
  const drawSkin=skin||tree.skin||'mind';
  const st={template:drawSkin,skin:drawSkin,bare:!!bare,looks:pub?withoutDayNotes(tree.looks):plainLooks(tree.looks)};
  // 날을 모르면 받는 화면도 며칠인지 말하지 않게 표시를 함께 보낸다. 서버의 칸은 1 이상만 받는다.
  delete st.looks?.noDays;if(f&&done){st.form=f;st.n=done.k;st.days=done.days||1;if(!done.days)st.looks={...st.looks,noDays:true}}
  if(at)st.at=at;
  now={tree,skin,at,form:f,name,line,bare:!!bare,video,withMemo,url:'',pic:null,st,saved:false,sid:'',half:false,making:null};shareId='';told='';void readOpen(tree);
  try{
   // #3180: 끝난 편은 그 순간의 썸네일이 든 결과 그림으로. 못 그리면 전처럼 놀이 그림.
   const won=!f&&play&&globalThis.Packs51?await Packs51.art(tree).then(async s=>s&&(await import('/v51/limone/art/results.js')).resultArt(s,1200,630)).catch(()=>null):null;
   const cv=won||f&&await Cheer.picture(tree,f,done?done.k:items.length,line||T('momentsN',items.length),1200,630)||await ShareArt.draw({play,template:drawSkin,title:name,items:bareItems(tree,await import('/v41/memo-heads.mjs').then(x=>x.openNote,()=>()=>'')),at:Math.max(0,items.findIndex(m=>m.momentKey===at)),who:LEMONS.indexOf(tree.characterId),looks:plainLooks(tree.looks)},1200,630);
   if(id!==mark)return;
   now.pic=cv;$('sharePic').src=cv.toDataURL('image/jpeg',.86);
   // 심지 않은 놀이는 그 놀이로, 받은 트리는 받은 주소 그대로 보낸다(내 공유를 새로 만들지 않는다).
   if(!tree.key){now.url=Invite.link(play,items[0],tree.play?.pack);box.classList.remove('busy');return}
   if(!tree.mine){now.url=/^[A-Za-z0-9_-]{20,64}$/.test(tree.key)?cardOf(tree.key):urlOf(tree.key);box.classList.remove('busy');return}
   // #3135: 여는 것만으로는 링크를 만들지 않는다. 이미 나눈 같은 방식의 살아 있는 링크가 있으면 읽기만 해서 보여 준다.
   if(typeof account.listMyShares==='function'){
    try{
     const rows=await account.listMyShares();
     if(id!==mark)return;
     const hit=(Array.isArray(rows)?rows:[]).find(r=>r&&r.treeId===tree.key&&r.status==='active'&&(r.mode==='video')===!!video&&(r.withMemo===true)===withMemo);
     // 메모를 담은 링크는 열쇠까지 읽어야 주소가 된다. 못 읽으면 단추를 누를 때 다시 읽는다.
     const key=hit&&withMemo?(await account.shareState(String(hit.id)))?.memoKey||'':'';
     if(id!==mark)return;
     if(hit&&/^[A-Za-z0-9_-]{20,64}$/.test(String(hit.id||''))){shareId=now.sid=String(hit.id);now.url=withMemo&&!key?'':cardOf(shareId,key);told=Invite.said();if(revokeBtn)revokeBtn.hidden=false}
    }catch{}
    if(id!==mark)return;
   }
   // 모양·메모 고르기를 바꾼 것이면 이미 있는 링크의 공유 상태도 새 값으로 남긴다(없는 링크는 만들지 않는다).
   if(persist&&shareId){
    try{told=Invite.said();await account.saveShareState(shareId,told?{...st,playData:{about:told}}:st);now.saved=true}
    catch(e){if(id!==mark)return;if(sanctionErr(e)){box.close();return}showFail(T('sharePreviewFail'))}
    if(id!==mark)return;
   }
   box.classList.remove('busy')
  }catch(e){if(id===mark){box.classList.remove('busy');box.close();if(sanctionErr(e))return;const said=video&&Number(e?.status)===503&&typeof e?.detail?.message==='string'?e.detail.message.trim():'';LT.toast(said||T('pleaseTryAgain'))}}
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
  if(typeof Space51==='object')Space51.seen();
 }
 // 만들기가 실패로 끝나면 공개 상태를 짐작하지 않고 서버에서 읽는다(대답만 잃었을 수 있다).
 const syncOpen=tree=>readOpen(tree,true);
 // 링크는 생겼는데 보던 모양을 못 남긴 것: 링크와 [공유 취소]를 그대로 두고, 저장만 다시 한다.
 function halfDone(w){
  const again=LT.el('button','',T('loadFailedRetry'));again.type='button';
  const retry=async()=>{again.disabled=true;if(await saveState(w)){if(w===now&&box.open){hideFail();hideLink()}LT.toast(T(w.withMemo?'shareMemoSaved':'shareLookSaved'))}};
  if(w!==now)return;
  // 메모를 못 담았으면 그 주소로는 메모가 보이지 않는다. 주소를 보이지 않고 저장부터 다시 하게 한다.
  const said=T(w.withMemo?'shareMemoHalf':'shareHalfDone');
  if(!box.open){LT.toast(said,[T('loadFailedRetry'),()=>void retry()]);return}
  again.onclick=()=>void retry();
  const held=lost.contains(document.activeElement);
  showLink(w.url);lost.replaceChildren(said+' ',again);lost.hidden=false;
  if(held)again.focus({preventScroll:true})
 }
 // 공유 상태만 남긴다. 링크를 만들거나 공개 상태를 바꾸지 않는다.
 async function saveState(w){
  const sid=w.sid;if(!sid)return false;
  try{told=Invite.said();const st=w.st||{};const got=await account.saveShareState(sid,told?{...st,playData:{about:told}}:st,{memo:w.withMemo});
   if(w.withMemo){if(!got?.memoKey)throw new Error('no_memo_key');w.url=cardOf(sid,got.memoKey)}
   w.saved=true;w.half=false;return true}
  catch(e){
   if(sanctionErr(e)){if(w===now)box.close();return false}
   if(w.sid!==sid)return false;      // 그사이 취소한 링크
   if(w.half)halfDone(w);else if(w===now)showFail(T('sharePreviewFail'));
   return false
  }
 }
 // [링크 복사]나 앱 단추를 누른 때에만 서버에 링크를 만들게 하고 트리를 공개로 바꾼다.
 // 만드는 동안 단추를 또 눌러도 링크를 하나 더 만들지 않는다.
 function ensureShared(){
  const w=now,t=w?.tree;
  if(!t||!t.key||!t.mine)return Promise.resolve(w?.url||'');
  if(w.sid&&w.url&&!w.making)return Promise.resolve(w.sid);
  return w.making||(w.making=(w.sid?saveState(w).then(ok=>ok&&w===now?w.sid:''):makeShare(w,t)).finally(()=>{w.making=null}))
 }
 async function makeShare(w,t){
  hideFail();hideLink();turns.set(t.key,turn(t.key)+1);if(w===now)sayOpen(null);      // 만드는 동안에는 어느 쪽이라고 말하지 않는다
  let sid='';
  try{
   sid=await account.shareTree(t.key,...(w.video?['video']:w.withMemo?['withMemo']:[]));
   if(!sid)throw new Error('no_share')
  }catch(e){
   void syncOpen(t);
   if(w!==now)return '';
   if(sanctionErr(e)){box.close();return ''}
   // 실패했는데 된 것처럼 보이지 않는다: 링크 없음, 복사 안 함, 까닭을 창 안에 남긴다.
   const said=w.video&&Number(e?.status)===503&&typeof e?.detail?.message==='string'?e.detail.message.trim():'';
   showFail(said||T('shareSaveFail'));
   return ''
  }
  // 여기부터 서버에는 링크가 있고 트리는 공개다. 뒤이은 저장이 실패해도 번호와 주소를 버리지 않는다.
  w.sid=sid;w.url=w.withMemo?'':cardOf(sid);w.half=true;markOpen(t,true);
  if(w===now){shareId=sid;const revokeBtn=box.querySelector('[data-share=revoke]');if(revokeBtn)revokeBtn.hidden=false}
  if(!await saveState(w))return '';
  return w===now?sid:''
 }
 // 이미 있는 링크로 보내기 전에 지금 창의 상태를 한 번 남긴다(여는 것만으로는 남기지 않는다).
 async function saveExisting(){
  const w=now;
  if(!w||!w.sid||w.saved)return true;
  return saveState(w)
 }
 async function packReady(){
  if(!now)return null;
  if(now.making||!now.url){const id=mark;const sid=await ensureShared();if(!sid||id!==mark)return null}
  return pack()
 }
 // 고친 한마디를 링크 미리보기의 설명에도 남긴다. 못 남겨도 함께 가는 글과 주소는 그대로다.
 async function tell(){
  clearTimeout(wait);const id=shareId,st=now?.st,say=Invite.said(),was=told;if(!id||!st||say===told)return;
  told=say;hideFail();
  try{await account.saveShareState(id,say?{...st,playData:{about:say}}:st)}
  catch(e){if(shareId!==id)return;if(told===say)told=was;if(sanctionErr(e)){box.close();return}
   if(!box.open){LT.toast(T('sharePreviewFail'),[T('loadFailedRetry'),()=>{void tell()}]);return}
   // 창이 떠 있으면 바깥 알림의 단추가 눌리지 않는다. 그 자리에서 알린다.
   const again=LT.el('button','',T('loadFailedRetry'));again.type='button';again.onclick=()=>{hideFail();$('shareText').focus();void tell()};
   lost.replaceChildren(T('sharePreviewFail')+' ',again);lost.hidden=false}
 }
 Invite.watch(()=>{clearTimeout(wait);wait=setTimeout(tell,1200)});
 box.addEventListener('close',()=>{void tell()});
 // #3135: 공유를 취소하면 공개로 바뀌었던 트리를 [나만 보기]로 되돌릴지 묻는다. 처음 고른 것은 되돌리기다.
 // 남은 링크를 읽지 못했으면(unsure) 다른 링크가 있을 수 있다고 알리고, 되돌리기를 먼저 고르지 않는다.
 async function askRevert(tree,unsure=false){
  const asking=LT.ask(T(unsure?'revertUnsureAsk':'revertPrivateAsk'),{okLabel:T('revertPrivateDo'),cancelLabel:T('keepPublicDo')});
  $(unsure?'askNo':'askYes')?.focus();
  const ok=await asking;
  if(!ok)return false;
  try{
   if(typeof account.setTreeVisibility==='function')await account.setTreeVisibility(tree.key,'private');
   else await account.open(tree.key,false);
   markOpen(tree,false);
   return true
  }catch(e){if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'));return false}
 }
 // 거두기 전에 먼저 묻는다(#3209). 그만두면 링크도 소개도 그대로다. 마지막 링크를 거두면 서버가 둘러보기 소개도 끄므로(#2990) 그때는 함께 알린다.
 let asking=false;
 async function revoke(){
  if(!shareId||asking)return;clearTimeout(wait);
  const w=now,tree=w?.tree,sid=shareId;asking=true;
  let sure=false;
  try{
   const own=!!(tree?.key&&tree.mine),[seen,rows]=await Promise.all([own&&typeof account.treeVisibility==='function'?account.treeVisibility(tree.key).catch(()=>null):null,own&&typeof account.listMyShares==='function'?account.listMyShares().catch(()=>null):null]);
   if(w!==now||shareId!==sid||!box.open)return;
   const more=(Array.isArray(rows)?rows:[]).some(r=>r&&r.treeId===tree.key&&r.status==='active'&&String(r.id)!==sid);
   const ask=LT.ask(T(seen?.discover===true&&!more?'revokeAskShown':'revokeAsk'),{okLabel:T('shareRevoke'),cancelLabel:T('revokeStay')});$('askNo')?.focus();
   sure=await ask
  }finally{asking=false}
  if(!sure||w!==now||shareId!==sid)return;
  try{
   await account.revokeShare(shareId);if(w){w.sid='';w.half=false}
   if(w===now){shareId='';told='';if(w)w.url=''}
   hideFail();hideLink();box.close();
   // 다른 활성 링크가 남아 있으면 그 링크가 그대로 열려야 하므로 공개를 유지한다.
   let remaining=false,unsure=false;
   if(tree?.key&&tree.mine&&typeof account.listMyShares==='function'){
    try{const rows=await account.listMyShares();remaining=(Array.isArray(rows)?rows:[]).some(r=>r&&r.treeId===tree.key&&r.status==='active');unsure=!remaining&&rows?.partial===true}catch{unsure=true}
   }
   if(tree?.key&&tree.mine&&tree.open===true&&!remaining)await askRevert(tree,unsure);
   LT.toast(T('shareRevoked'))
  }
  catch(e){if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))}
 }
 const out=url=>{try{const w=window.open(url,'_blank');if(w)try{w.opener=null}catch{};return !!w}catch{return false}};
 // 어디로 보내든 같은 글: 한마디(없으면 이름) 다음 줄에 주소.
 const pack=()=>{if(!now||!now.url)return null;const title=Invite.said()||now.name||'';return {name:now.name||'',title,url:now.url,text:title+'\n'+now.url}};
 async function copyText(text){
  try{
   if(!navigator.clipboard||typeof navigator.clipboard.writeText!=='function')throw new Error('no_clipboard');
   await navigator.clipboard.writeText(text);return true
  }catch{return false}
 }
 const copied=say=>{hideFail();hideLink();LT.toast(say||T('linkCopied'))};
 const blockedCopy=url=>{showLink(url);showFail(T('shareCopyBlocked'))};
 const blockedApp=url=>{showLink(url);showFail(T('shareAppBlocked'))};
 async function openOut(make){
  const p=await packReady();if(!p)return;
  const url=make(p);
  if(out(url)){hideFail();hideLink()}else blockedApp(p.url)
 }
 const acts={
  async link(){const p=await packReady();if(!p)return;if(!await saveExisting())return;if(await copyText(p.text))copied();else blockedCopy(p.url)},
  async kakao(){
   const p=await packReady();if(!p)return;
   if(phone()){
    try{await navigator.share({title:p.name,text:p.title,url:p.url});hideFail();hideLink()}
    catch(e){if(e?.name==='AbortError')return;blockedApp(p.url)}
   }else if(await copyText(p.text))copied(T('copiedPasteItInKakaotalk'));else blockedCopy(p.url)
  },
  x:()=>openOut(p=>'https://x.com/intent/post?text='+enc(p.title)+'&url='+enc(p.url)),
  telegram:()=>openOut(p=>'https://t.me/share/url?url='+enc(p.url)+'&text='+enc(p.title)),
  facebook:()=>openOut(p=>'https://www.facebook.com/sharer/sharer.php?u='+enc(p.url)+'&quote='+enc(p.title)),
  threads:()=>openOut(p=>'https://www.threads.net/intent/post?text='+enc(p.text)),
  line:()=>openOut(p=>'https://social-plugins.line.me/lineit/share?url='+enc(p.url)+'&text='+enc(p.title)),
  async email(){const p=await packReady();if(!p)return;hideFail();hideLink();location.href='mailto:?subject='+enc(p.name)+'&body='+enc(p.text)},
  revoke:()=>revoke(),
  async image(b){
   if(!now?.pic)return;b.disabled=true;
   try{
    const blob=await new Promise(r=>now.pic.toBlob(r,'image/png')),a=LT.el('a');
    a.href=URL.createObjectURL(blob);a.download=String(now.name||'lovetree').replace(/[\\/:*?"<>|]/g,' ').trim()+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
    if(now.url){if(await copyText(pack().text))copied(T('imageSavedLinkCopied'));else blockedCopy(now.url)}
    else LT.toast(T('imageSavedOnly'))
   }catch{LT.toast(T('couldntMakeTheImage'))}finally{b.disabled=false}
  }
 };
 box.querySelectorAll('[data-share]').forEach(b=>{if(b.dataset.share==='revoke')b.hidden=true;b.onclick=()=>{if(b.dataset.share!=='revoke')void tell();const act=acts[b.dataset.share];if(act)void act(b)}});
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
 function notice(title,line){deadBox(title||T('shareRevoked'),{line:line||T('shareRevokedNote')})}
 // #3135: 차단한 사이의 공유는 화면에서도 한 가지 말로만 막는다(누가 차단했는지 말하지 않는다).
 function unviewable(){deadBox(T('shareUnviewableTree'))}
 // 서버가 바쁘거나 연결이 안 되거나 차단 여부를 읽지 못했을 때: 볼 수 없는 트리라고 하지 않고 [다시 시도]를 보인다.
 function unavailable(retry){deadBox(T('cantOpenThisTree'),{retry})}
 $('shareDeadGo').onclick=()=>{dead.close();if(typeof LT.swap==='function')LT.swap('/');else location.href='/v51/'};
 return {open,syncOpen,revoke,view,notice,unviewable,unavailable,urlOf,plainLooks,pack,get url(){return now?.url||''},get shareId(){return shareId}}
})();
