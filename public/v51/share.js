'use strict';
// #3094 묶음 ㄱ: 공유창. /v5/share.js 를 갈라 8곳과 영상만/메모도 함께를 더한다.
// 공유 행과 공유 상태는 지금 서버 길을 그대로 쓴다. 메모 공개는 account.saveTreeExtras(바뀐 저장 길)로만 바꾼다.
const Share=(()=>{
 const box=$('share'),dead=$('shareDead'),lost=$('shareFail');
 let now=null,mark=0,shareId='',told='',wait=0;
 // 보내는 주소: 미리보기 카드(/t/)가 한마디를 설명으로 보여 주고, 사람은 바로 5.1 의 그 트리로 간다.
 const cardOf=id=>location.origin+'/t/'+id+'?v=51';
 const urlOf=id=>location.origin+'/v51/tree?t='+id;
 const enc=encodeURIComponent;
 const sanctionErr=e=>{const code=String(e?.code||'');if(code!=='member_write_restricted'&&code!=='account_suspended')return false;if(!e.signaled&&typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function')ServerApi.notifySanction(code,e?.status||403);return true};
 const phone=()=>matchMedia('(pointer:coarse)').matches&&typeof navigator.share==='function';
 const withoutDayNotes=looks=>{const a=looks&&typeof looks==='object'?looks:{};const {dayNotes,...rest}=a;return rest};
 const plainLooks=looks=>{const a=withoutDayNotes(looks);const {fold,pins,whys,...rest}=a;if(!rest.board)return rest;const b={...rest.board,words:[],ties:(rest.board.ties||[]).map(t=>({...t,why:''}))};return {...rest,board:b}};
 const noted=t=>!!(t&&t.mine&&(t.moments.some(m=>m.memo)||(t.looks&&t.looks.board&&t.looks.board.words&&t.looks.board.words.length)));
 const bareItems=tree=>tree.moments.filter(m=>!m.out).map(m=>({id:m.id,momentKey:m.momentKey,vertical:!!m.vertical,label:m.label||m.note||''}));
 async function open(tree,{skin='',at='',form='',bare=null,asked=false}={}){
  if(!tree?.moments?.length||!tree.moments.some(m=>!m.out)){LT.toast(T('noPlayableMoments'));return}
  clearTimeout(wait);
  const play=tree.play&&typeof Arcade!=='undefined'?Arcade.idOf(tree.play)||'':'';
  if(!tree.key&&!play)return;
  const id=++mark,items=tree.moments.filter(m=>!m.out),canShape=Cheer.sends(tree)||!!form;
  const f=form&&Cheer.marks(tree).at(-1)?form:'';
  const done=f?Cheer.marks(tree).at(-1):null,line=done?T('inNDays2',{n:done.k,d:done.days}):'',name=line||(play&&Arcade.displayName(tree.play))||tree.name;
  const has=noted(tree),pub=has&&tree.memoOpen===true;
  if(pub)bare=false;else if(bare==null)bare=true;
  // 고르는 칸에서 영상만(기본 선택 포함)일 때만 서버가 메모를 빼는 링크를 만든다. 칸이 없거나 메모도 함께면 지금 길이다.
  const video=has&&!pub&&!!bare;
  const memo=$('shareMemo'),bareBox=$('shareBare'),openNote=$('shareMemoOpen'),offBtn=$('shareMemoOff');
  if(memo)memo.hidden=!has;
  if(bareBox)bareBox.hidden=!has||pub;
  if(openNote)openNote.hidden=!pub;
  if(offBtn){offBtn.hidden=!pub;offBtn.onclick=async()=>{
    try{await account.saveTreeExtras(tree.key,{memoOpen:false});tree.memoOpen=false}
    catch(e){if(sanctionErr(e)){box.close();return}LT.toast(T('pleaseTryAgain'));return}
    open(tree,{skin,at,form:f,bare:true})
  }}
  if(bareBox)bareBox.querySelectorAll('button').forEach(b=>{
    const on=(b.value==='bare')===!!bare;b.setAttribute('aria-pressed',String(on));
    b.onclick=async()=>{
      if(on||pub)return;
      if(b.value!=='bare'){
        const yes=await LT.ask(T('memoWillBePublic'),{okLabel:T('ok2'),cancelLabel:T('cancel')});
        if(!yes)return;
        try{await account.saveTreeExtras(tree.key,{memoOpen:true});tree.memoOpen=true}
        catch(e){if(sanctionErr(e)){box.close();return}LT.toast(T('pleaseTryAgain'));return}
        open(tree,{skin,at,form:f,bare:false});return
      }
      open(tree,{skin,at,form:f,bare:true})
    }
  });
  $('shareOpenNote').hidden=!(tree.key&&tree.mine);
  lost.hidden=true;Invite.fill({play,tree,done});if(typeof Storybook==='object')Storybook.shared(tree);
  $('shareName').textContent=name;$('sharePic').removeAttribute('src');
  $('shareForms').hidden=!canShape;$('formPick').hidden=!canShape;
  $('formPick').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.value===f));b.onclick=()=>{if(b.value!==f)open(tree,{skin,at,form:b.value,bare,asked})}});
  const revokeBtn=box.querySelector('[data-share=revoke]');if(revokeBtn)revokeBtn.hidden=true;
  box.classList.add('busy');if(!box.open)box.showModal();
  const drawSkin=skin||tree.skin||'mind';
  now={tree,skin,at,form:f,name,line,bare:!!bare,url:'',pic:null,st:null};shareId='';
  try{
   // #3180: 끝난 편은 그 순간의 썸네일이 든 결과 그림으로. 못 그리면 전처럼 놀이 그림.
   const won=!f&&play&&globalThis.Packs51?await Packs51.art(tree).then(async s=>s&&(await import('/v51/limone/art/results.js')).resultArt(s,1200,630)).catch(()=>null):null;
   const cv=won||f&&await Cheer.picture(tree,f,done?done.k:items.length,line||T('momentsN',items.length),1200,630)||await ShareArt.draw({play,template:drawSkin,title:name,items:bareItems(tree),at:Math.max(0,items.findIndex(m=>m.momentKey===at))},1200,630);
   if(id!==mark)return;
   now.pic=cv;$('sharePic').src=cv.toDataURL('image/jpeg',.86);
   // 심지 않은 놀이는 그 놀이로, 받은 트리는 받은 주소 그대로 보낸다(내 공유를 새로 만들지 않는다).
   if(!tree.key){now.url=Invite.link(play,items[0],tree.play?.pack);box.classList.remove('busy');return}
   if(!tree.mine){now.url=/^[A-Za-z0-9_-]{20,64}$/.test(tree.key)?cardOf(tree.key):urlOf(tree.key);box.classList.remove('busy');return}
   const sid=await account.shareTree(tree.key,...(video?['video']:[]));
   // 링크를 만들면 서버가 트리를 공개로 바꾼다. 트리 화면의 단추가 [나만 보기]로 남아 있지 않게 한다.
   tree.open=true;if(typeof TreePage==='object'&&TreePage?.tree===tree){$('treeOpen').textContent=T('public');$('treeOpen').setAttribute('aria-pressed','true')}
   if(id!==mark)return;
   const st={template:drawSkin,skin:drawSkin,bare:!!bare,looks:bare?plainLooks(tree.looks):withoutDayNotes(tree.looks)};
   if(f&&done){st.form=f;st.n=done.k;st.days=done.days}
   if(at)st.at=at;
   told=Invite.said();
   await account.saveShareState(sid,told?{...st,playData:{about:told}}:st);
   if(id!==mark)return;
   shareId=sid;now.st=st;now.url=cardOf(sid);if(revokeBtn)revokeBtn.hidden=false;box.classList.remove('busy')
  }catch(e){if(id===mark){box.classList.remove('busy');box.close();if(sanctionErr(e))return;const said=video&&Number(e?.status)===503&&typeof e?.detail?.message==='string'?e.detail.message.trim():'';LT.toast(said||T('pleaseTryAgain'))}}
 }
 // 고친 한마디를 링크 미리보기의 설명에도 남긴다. 못 남겨도 함께 가는 글과 주소는 그대로다.
 async function tell(){
  clearTimeout(wait);const id=shareId,st=now?.st,say=Invite.said(),was=told;if(!id||!st||say===told)return;
  told=say;lost.hidden=true;
  try{await account.saveShareState(id,say?{...st,playData:{about:say}}:st)}
  catch(e){if(shareId!==id)return;if(told===say)told=was;if(sanctionErr(e)){box.close();return}
   if(!box.open){LT.toast(T('sharePreviewFail'),[T('loadFailedRetry'),()=>{void tell()}]);return}
   // 창이 떠 있으면 바깥 알림의 단추가 눌리지 않는다. 그 자리에서 알린다.
   const again=LT.el('button','',T('loadFailedRetry'));again.type='button';again.onclick=()=>{lost.hidden=true;$('shareText').focus();void tell()};
   lost.replaceChildren(T('sharePreviewFail')+' ',again);lost.hidden=false}
 }
 Invite.watch(()=>{clearTimeout(wait);wait=setTimeout(tell,1200)});
 box.addEventListener('close',()=>{void tell()});
 async function revoke(){
  if(!shareId)return;clearTimeout(wait);
  try{await account.revokeShare(shareId);shareId='';told='';if(now)now.url='';box.close();LT.toast(T('shareRevoked'))}
  catch(e){if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))}
 }
 const out=url=>window.open(url,'_blank','noopener,noreferrer');
 // 어디로 보내든 같은 글: 한마디(없으면 이름) 다음 줄에 주소.
 const pack=()=>{if(!now||!now.url)return null;const title=Invite.said()||now.name||'';return {name:now.name||'',title,url:now.url,text:title+'\n'+now.url}};
 async function copy(text,say){try{await navigator.clipboard.writeText(text);LT.toast(say||T('linkCopied'));return true}catch{LT.toast(T('couldntCopyTheLink'));return false}}
 const acts={
  link:()=>{const p=pack();if(p)copy(p.text)},
  kakao:()=>{const p=pack();if(!p)return;if(phone())navigator.share({title:p.name,text:p.title,url:p.url}).catch(()=>{});else copy(p.text,T('copiedPasteItInKakaotalk'))},
  x:()=>{const p=pack();if(p)out('https://x.com/intent/post?text='+enc(p.title)+'&url='+enc(p.url))},
  telegram:()=>{const p=pack();if(p)out('https://t.me/share/url?url='+enc(p.url)+'&text='+enc(p.title))},
  facebook:()=>{const p=pack();if(p)out('https://www.facebook.com/sharer/sharer.php?u='+enc(p.url)+'&quote='+enc(p.title))},
  threads:()=>{const p=pack();if(p)out('https://www.threads.net/intent/post?text='+enc(p.text))},
  line:()=>{const p=pack();if(p)out('https://social-plugins.line.me/lineit/share?url='+enc(p.url)+'&text='+enc(p.title))},
  email:()=>{const p=pack();if(p)location.href='mailto:?subject='+enc(p.name)+'&body='+enc(p.text)},
  revoke:()=>revoke(),
  async image(b){
   if(!now?.pic)return;b.disabled=true;
   try{
    const blob=await new Promise(r=>now.pic.toBlob(r,'image/png')),a=LT.el('a');
    a.href=URL.createObjectURL(blob);a.download=String(now.name||'lovetree').replace(/[\\/:*?"<>|]/g,' ').trim()+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
    if(now.url)copy(pack().text,T('imageSavedLinkCopied'));else LT.toast(T('imageSavedLinkCopied'))
   }catch{LT.toast(T('couldntMakeTheImage'))}finally{b.disabled=false}
  }
 };
 box.querySelectorAll('[data-share]').forEach(b=>{if(b.dataset.share==='revoke')b.hidden=true;b.onclick=()=>{if(b.dataset.share!=='revoke')void tell();acts[b.dataset.share]?.(b)}});
 async function view(tree,shareKey,pick){
  if(!tree||!shareKey)return null;
  let row=null;try{row=await account.shareState(shareKey)}catch{return null}
  if(row&&row.form)Cheer.receive(tree,row,m=>{const i=tree.moments.findIndex(x=>x.momentKey===m.momentKey);if(i>=0)pick(i)});
  return row
 }
 function notice(title,line){
  $('shareDead').querySelector('b').textContent=title||T('shareRevoked');
  $('shareDead').querySelector('p').textContent=line||T('shareRevokedNote');
  if(!dead.open)dead.showModal()
 }
 $('shareDeadGo').onclick=()=>{dead.close();if(typeof LT.swap==='function')LT.swap('/');else location.href='/v51/'};
 return {open,revoke,view,notice,urlOf,plainLooks,pack,get url(){return now?.url||''},get shareId(){return shareId}}
})();
