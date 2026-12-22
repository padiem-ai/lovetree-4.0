'use strict';
// #3094 묶음 ㄱ: 공유창. /v5/share.js 를 갈라 8곳과 영상만/메모도 함께를 더한다.
// 공유 행과 공유 상태는 지금 서버 길을 그대로 쓴다. 메모 공개는 account.saveTreeExtras(바뀐 저장 길)로만 바꾼다.
const Share=(()=>{
 const box=$('share'),dead=$('shareDead');
 let now=null,mark=0,shareId='';
 const urlOf=id=>location.origin+'/v51/tree?t='+id;
 const enc=encodeURIComponent;
 const sanctionErr=e=>{const code=String(e?.code||'');if(code!=='member_write_restricted'&&code!=='account_suspended')return false;if(!e.signaled&&typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function')ServerApi.notifySanction(code,e?.status||403);return true};
 const phone=()=>matchMedia('(pointer:coarse)').matches&&typeof navigator.share==='function';
 const plainLooks=looks=>{const a=looks&&typeof looks==='object'?looks:{};const {fold,pins,whys,...rest}=a;if(!rest.board)return rest;const b={...rest.board,words:[],ties:(rest.board.ties||[]).map(t=>({...t,why:''}))};return {...rest,board:b}};
 const noted=t=>!!(t&&t.mine&&(t.moments.some(m=>m.memo)||(t.looks&&t.looks.board&&t.looks.board.words&&t.looks.board.words.length)));
 const bareItems=tree=>tree.moments.filter(m=>!m.out).map(m=>({id:m.id,momentKey:m.momentKey,vertical:!!m.vertical,label:m.label||m.note||''}));
 async function open(tree,{skin='',at='',form='',bare=null,asked=false}={}){
  if(!tree?.moments?.length||!tree.moments.some(m=>!m.out)){LT.toast(T('noPlayableMoments'));return}
  const id=++mark,items=tree.moments.filter(m=>!m.out),canShape=Cheer.sends(tree)||!!form;
  const f=form&&Cheer.marks(tree).at(-1)?form:'';
  const done=f?Cheer.marks(tree).at(-1):null,line=done?T('inNDays2',{n:done.k,d:done.days}):'',name=line||tree.name;
  const has=noted(tree),pub=has&&tree.memoOpen===true;
  if(pub)bare=false;else if(bare==null)bare=true;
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
  $('shareName').textContent=name;$('sharePic').removeAttribute('src');
  $('shareForms').hidden=!canShape;$('formPick').hidden=!canShape;
  $('formPick').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.value===f));b.onclick=()=>{if(b.value!==f)open(tree,{skin,at,form:b.value,bare,asked})}});
  const revokeBtn=box.querySelector('[data-share=revoke]');if(revokeBtn)revokeBtn.hidden=true;
  box.classList.add('busy');if(!box.open)box.showModal();
  const drawSkin=skin||tree.skin||'mind';
  now={tree,skin,at,form:f,name,line,bare:!!bare,url:'',pic:null};shareId='';
  try{
   const cv=f?await Cheer.picture(tree,f,done?done.k:items.length,line||T('momentsN',items.length),1200,630):await ShareArt.draw({template:drawSkin,title:name,items:bareItems(tree),at:Math.max(0,items.findIndex(m=>m.momentKey===at))},1200,630);
   if(id!==mark)return;
   now.pic=cv;$('sharePic').src=cv.toDataURL('image/jpeg',.86);
   const sid=await account.shareTree(tree.key);
   if(id!==mark)return;
   const st={template:drawSkin,skin:drawSkin,bare:!!bare,looks:bare?plainLooks(tree.looks):(tree.looks&&typeof tree.looks==='object'?tree.looks:{})};
   if(f&&done){st.form=f;st.n=done.k;st.days=done.days}
   if(at)st.at=at;
   await account.saveShareState(sid,st);
   if(id!==mark)return;
   shareId=sid;now.url=urlOf(sid);if(revokeBtn)revokeBtn.hidden=false;box.classList.remove('busy')
  }catch(e){if(id===mark){box.classList.remove('busy');box.close();if(sanctionErr(e))return;LT.toast(T('pleaseTryAgain'))}}
 }
 async function revoke(){
  if(!shareId)return;
  try{await account.revokeShare(shareId);shareId='';if(now)now.url='';box.close();LT.toast(T('shareRevoked'))}
  catch(e){if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))}
 }
 const out=url=>window.open(url,'_blank','noopener,noreferrer');
 const pack=()=>now&&now.url?{title:now.name||'',url:now.url}:null;
 async function copy(text,say){try{await navigator.clipboard.writeText(text);LT.toast(say||T('linkCopied'));return true}catch{LT.toast(T('couldntCopyTheLink'));return false}}
 const acts={
  link:()=>{const p=pack();if(p)copy(p.url)},
  kakao:()=>{const p=pack();if(!p)return;if(phone())navigator.share({title:p.title,url:p.url}).catch(()=>{});else copy(p.url,T('copiedPasteItInKakaotalk'))},
  x:()=>{const p=pack();if(p)out('https://x.com/intent/post?text='+enc(p.title)+'&url='+enc(p.url))},
  telegram:()=>{const p=pack();if(p)out('https://t.me/share/url?url='+enc(p.url)+'&text='+enc(p.title))},
  facebook:()=>{const p=pack();if(p)out('https://www.facebook.com/sharer/sharer.php?u='+enc(p.url)+'&quote='+enc(p.title))},
  threads:()=>{const p=pack();if(p)out('https://www.threads.net/intent/post?text='+enc(p.title+'\n'+p.url))},
  line:()=>{const p=pack();if(p)out('https://social-plugins.line.me/lineit/share?url='+enc(p.url))},
  email:()=>{const p=pack();if(p)location.href='mailto:?subject='+enc(p.title)+'&body='+enc(p.title+'\n'+p.url)},
  revoke:()=>revoke(),
  async image(b){
   if(!now?.pic)return;b.disabled=true;
   try{
    const blob=await new Promise(r=>now.pic.toBlob(r,'image/png')),a=LT.el('a');
    a.href=URL.createObjectURL(blob);a.download=String(now.name||'lovetree').replace(/[\\/:*?"<>|]/g,' ').trim()+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
    if(now.url)copy(now.url,T('imageSavedLinkCopied'));else LT.toast(T('imageSavedLinkCopied'))
   }catch{LT.toast(T('couldntMakeTheImage'))}finally{b.disabled=false}
  }
 };
 box.querySelectorAll('[data-share]').forEach(b=>{if(b.dataset.share==='revoke')b.hidden=true;b.onclick=()=>acts[b.dataset.share]?.(b)});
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
