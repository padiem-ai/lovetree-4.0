'use strict';
// #3094 공유창. /v5/share.js 에서 갈라졌다
// #3135: 창을 여는 것만으로는 링크를 만들지도 공개로 바꾸지도 않는다. [링크 복사]나 앱 단추를 누른 때에만 만들고,
//  누르기 전에 주소를 아는 사람에게 보인다는 것을 알린다. 미리 보기 그림은 링크 없이 기기에서 그린다.
const Share=(()=>{
 const box=$('share'),dead=$('shareDead'),lost=$('shareFail');
 const revokeBtn=box.querySelector('[data-share=revoke]');
 // #3376 블로그에 붙이기: 코드 붙여 넣기(글 안에서) · 주소 붙여 넣기(그림 카드). 값은 디자인 11판 point.js 그대로다.
 const Blog=(()=>{
  const d=$('blogBox');
  d.addEventListener('click',e=>{if(e.target===d)d.close()});
  const copy=async(b,text)=>{try{await navigator.clipboard.writeText(text);d.querySelectorAll('.bbGo').forEach(x=>{x.textContent=x.dataset.t});b.textContent=T('blogCopied')}catch{LT.toast(T('couldntCopyTheLink'))}};
  const part=(name,where,how,label,text)=>{const s=LT.el('section'),b=LT.button('yes bbGo',label,()=>void copy(b,text));b.type='button';b.dataset.t=label;s.append(LT.el('h3','',name),LT.el('p','bbWhere',where),LT.el('p','bbHow',how),b);return s};
  function open(url,code){
   const h=LT.el('header'),h2=LT.el('h2','',T('blogPaste'));h2.id='blogTitle';
   h.append(h2,LT.button('mnX','✕',()=>d.close(),T('close')));
   // 이야기책과 저장하지 않은 놀이는 글 안에 넣을 트리가 없다. 빈 코드를 복사하지 않게 주소만 보인다
   d.replaceChildren(h,...(code?[part(T('blog_inTitle'),T('blog_inWhere'),T('blog_inHow'),T('blog_code'),code)]:[]),part(T('blog_cardTitle'),T('blog_cardWhere'),T('blog_cardHow'),T('blog_link'),url));
   if(!d.open)d.showModal()
  }
  return {open}
 })();
 // 블로그에 붙이는 화면(/v51/tree?t=번호&embed=1): 영상과 트리만. 누르면 러브트리에서 이어 본다. 디자인 11판 ease.js 그대로다.
 if(/^\/v51\/tree/.test(location.pathname)&&new URLSearchParams(location.search).has('embed')){
  document.documentElement.dataset.embed='1';
  const t=new URLSearchParams(location.search).get('t')||'',go=document.createElement('a');
  go.id='embedGo';go.textContent=T('embedGo');go.href='/v51/tree'+(t?'?t='+encodeURIComponent(t):'');go.target='_blank';go.rel='noopener';
  document.body.append(go)
 }
 let now=null,wait=0;
 const current=w=>w===now&&box.open;
 const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{20,64}$/.test(id);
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
 const hideLink=()=>showLink('');
 async function open(tree,{skin='',at='',form='',bare=null,asked=false,persist=false}={}){
  if(!tree?.moments?.length||!tree.moments.some(m=>!m.out)){LT.toast(T('noPlayableMoments'));return}
  clearTimeout(wait);
  const play=tree.play&&typeof Arcade!=='undefined'?Arcade.idOf(tree.play)||'':'';
  // #3376 남의 트리에서만 [이 순간만] · [트리 통째로] 를 보인다. 내 트리 · 놀이 · 조합 트리에는 없다.
  const takeBox=$('shareTake');
  if(takeBox)takeBox.hidden=!(tree.key&&!tree.mine&&!tree.mix&&!tree.draft&&!play&&!$('treePage').hidden&&typeof TreePage==='object'&&TreePage.tree===tree);
  if(!tree.key&&!play)return;
  if(play&&Lang.now==='ko')box.classList.add('playShare');
  else box.classList.remove('playShare');
  const items=tree.moments.filter(m=>!m.out),canShape=Cheer.sends(tree)||!!form;
  const f=form&&Cheer.marks(tree).at(-1)?form:'';
  const done=f?Cheer.marks(tree).at(-1):null,line=done?done.days?T('inNDays2',{n:done.k,d:done.days}):T('momentCount',done.k):'',name=line||(play&&Arcade.displayName(tree.play))||tree.name;
  const has=noted(tree),pub=has&&tree.memoOpen===true;
  if(pub)bare=false;else if(bare==null)bare=true;
  // 고르는 칸에서 영상만(기본 선택 포함)이면 서버가 글을 빼는 링크를, 메모도 함께면 그 링크에만 메모를 담는 새 링크를 만든다(#3192).
  // 트리의 메모 공개(memoOpen)는 여기서 켜지 않는다. 전에 켜 둔 트리는 [메모 공개 끄기]로 끌 수 있다.
  const video=has&&!pub&&!!bare,withMemo=has&&!pub&&!bare,memoSay=$('shareMemoSay');
  if(memoSay){memoSay.hidden=!has||pub;memoSay.textContent=T(withMemo?'shareMemoLinkSay':'shareMemoLeftSay')}
  // 공유 창의 낱말은 이제 한국어 사전이 디자인 11판의 '속마음'으로 준다(따로 바꿔 주지 않는다)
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
  if(!(box.open&&now?.tree?.key===tree.key))sayRange(null);
  hideFail();hideLink();Invite.fill({play,tree,done});if(typeof Storybook==='object')Storybook.shared(tree);
  $('shareName').textContent=name;$('sharePic').removeAttribute('src');
  $('shareSave').hidden=false;$('shareForms').hidden=!canShape;$('formPick').hidden=!canShape;
  $('formPick').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.value===f));b.onclick=()=>{if(b.value!==f)open(tree,{skin,at,form:b.value,bare,asked,persist:true})}});
  if(revokeBtn){
   revokeBtn.hidden=true;
   revokeBtn.disabled=true
  }
  box.classList.add('busy');if(!box.open)box.showModal();
  const drawSkin=skin||tree.skin||'mind';
  const st={template:drawSkin,skin:drawSkin,bare:!!bare,looks:pub?withoutDayNotes(tree.looks):plainLooks(tree.looks)};
  // 날을 모르면 받는 화면도 며칠인지 말하지 않게 표시를 함께 보낸다. 서버의 칸은 1 이상만 받는다.
  delete st.looks?.noDays;if(f&&done){st.form=f;st.n=done.k;st.days=done.days||1;if(!done.days)st.looks={...st.looks,noDays:true}}
  if(at)st.at=at;
  const w=now={tree,skin,at,form:f,name,line,bare:!!bare,video,withMemo,url:'',pic:null,st,
   saved:false,sid:'',told:'',half:false,loading:true,ready:false,making:null,sending:0};
  // 범위 조회가 늦어도 미리보기는 먼저 연다. 실제 전송 전에는 반드시 답을 확인한다.
  w.opening=readOpen(tree,w).then(state=>{
   w.anchor=state?.activeShares?.[0]?.id||'';
   w.ready=true;
   return state
  });
  try{
   // #3180: 끝난 편은 그 순간의 썸네일이 든 결과 그림으로. 못 그리면 전처럼 놀이 그림.
   const won=!f&&play&&globalThis.Packs51?await Packs51.art(tree).then(async s=>s&&(await import('/v51/limone/art/results.js')).resultArt(s,1200,630)).catch(()=>null):null;
   const cv=won||f&&await Cheer.picture(tree,f,done?done.k:items.length,line||T('momentsN',items.length),1200,630)||await ShareArt.draw({play,template:drawSkin,title:name,items:bareItems(tree,await import('/v41/memo-heads.mjs').then(x=>x.openNote,()=>()=>'')),at:Math.max(0,items.findIndex(m=>m.momentKey===at)),who:LEMONS.indexOf(tree.characterId),looks:plainLooks(tree.looks)},1200,630);
   if(!current(w))return;
   now.pic=cv;$('sharePic').src=cv.toDataURL('image/jpeg',.86);
   // 심지 않은 놀이는 그 놀이로, 받은 트리는 받은 주소 그대로 보낸다(내 공유를 새로 만들지 않는다).
   if(!tree.key){now.url=Invite.link(play,items[0],tree.play?.pack);box.classList.remove('busy');return}
   if(!tree.mine){now.url=/^[A-Za-z0-9_-]{20,64}$/.test(tree.key)?cardOf(tree.key):urlOf(tree.key);box.classList.remove('busy');return}
   // #3135: 여는 것만으로는 링크를 만들지 않는다. 이미 나눈 같은 방식의 살아 있는 링크가 있으면 읽기만 해서 보여 준다.
   if(typeof account.listMyShares==='function'){
    try{
     const list=await account.listMyShares();
     const rows=list.partial?(await w.opening)?.activeShares||[]:list;
     if(!current(w))return;
     const hit=rows.find(r=>matchesShare(w,r));
     // 메모를 담은 링크는 열쇠까지 읽어야 주소가 된다. 못 읽으면 단추를 누를 때 다시 읽는다.
     if(hit){
      w.sid=hit.id;
      w.told=Invite.said();
      const key=withMemo?(await account.shareState(hit.id))?.memoKey:'';
      void w.opening.then(()=>{
       if(current(w)&&w.sid===hit.id&&canRead(tree)&&!busy.has(tree.key)&&(!withMemo||key))w.url=cardOf(hit.id,key)
      });
     }
    }catch{}
    if(!current(w))return;
   }
   // 모양·메모 고르기를 바꾼 것이면 이미 있는 링크의 공유 상태도 새 값으로 남긴다(없는 링크는 만들지 않는다).
   if(persist&&w.sid)await w.opening;
   if(!current(w))return;
   if(persist&&w.sid&&!busy.has(tree.key)){
    setBusy(tree,true);
    try{
     w.told=Invite.said();
     await account.saveShareState(w.sid,withText(w,w.told));
     w.saved=true
    }catch(e){
     if(!current(w))return;
     if(sanctionErr(e)){box.close();return}
     showFail(T('sharePreviewFail'))
    }finally{setBusy(tree,false)}
    if(!current(w))return;
   }
   box.classList.remove('busy')
  }catch(e){
   if(!current(w))return;
   box.classList.remove('busy');
   box.close();
   if(sanctionErr(e))return;
   const said=video&&Number(e?.status)===503&&typeof e?.detail?.message==='string'?e.detail.message.trim():'';
   LT.toast(said||T('pleaseTryAgain'))
  }finally{
   w.loading=false;
   if(w===now)paintRevoke()
  }
 }
 // #3376: 이미 만든 주소 하나(이야기책)를 이 창으로 보낸다. 서버에 새로 남기는 것은 없다. 그림은 보여 주기만 하고 저장하는 단추는 두지 않는다.
 async function link({url,name,draw,say=[],note=''}){
  box.classList.remove('playShare');
  clearTimeout(wait);hideFail();hideLink();sayRange(null);Invite.fill({story:say});if(typeof Storybook==='object')Storybook.shared(null);
  for(const id of ['shareMemo','shareForms','formPick','shareSave','shareTake'])$(id).hidden=true;
  const w=now={tree:{moments:[]},name,url,pic:null,sid:'',told:'',ready:true,loading:false,sending:0};paintRevoke();
  $('shareName').textContent=name;$('sharePic').removeAttribute('src');if(note)showFail(note);
  box.classList.add('busy');if(!box.open)box.showModal();
  const cv=await Promise.resolve().then(draw).catch(()=>null);if(!current(w))return;
  if(cv)$('sharePic').src=cv.toDataURL('image/jpeg',.86);box.classList.remove('busy')
 }
 // 열람 권한과 둘러보기 소개는 별개다. 둘 중 하나를 못 읽으면 공개로 짐작하지 않는다.
 const turns=new Map(),turn=key=>turns.get(key)||0;
 const names={private:'onlyMe',link:'treeLinkOnly',public:'public',unknown:'visUnknown'};
 const label=state=>T(names[state]);
 function rangeOf(v){
   if(v?.visibility==='private')return v.activeShares?.length?'link':'private';
   if(v?.visibility!=='public'||typeof v.discover!=='boolean')return 'unknown';
   return v.discover?'public':'link'
 }
 const treeRange=t=>typeof t.discover!=='boolean'?'unknown':t.open?(t.discover?'public':'link'):t.linked?'link':'private';
 const canRead=t=>t.linked===true&&typeof t.discover==='boolean';
 const busy=new Set();
 function paintRevoke(){
   if(!revokeBtn)return;
   revokeBtn.hidden=!now?.sid;
   revokeBtn.disabled=!!now?.loading||busy.has(now?.tree.key)
 }
 // 같은 트리의 확인부터 쓰기·복구까지 다른 공유나 취소가 끼어들지 않게 한다.
 function setBusy(tree,on){
   const key=tree.key;
   if(on)busy.add(key);
   else busy.delete(key);
   turns.set(key,turn(key)+1);
   if(now?.tree.key===key)paintRevoke();
   if(typeof TreePage==='object'&&TreePage.tree?.key===key)paintRange(TreePage.tree)
 }
 function sayRange(state){
   const line=$('shareRange');
   line.hidden=!state||!now?.tree?.mine;
   if(!line.hidden&&state==='link')line.replaceChildren(label(state),' · ',T('treeLinkHint'));
   else line.textContent=line.hidden?'':label(state);
   $('shareOpenNote').hidden=!(state==='private'&&now?.tree?.key&&now.tree.mine)
 }
 function paintRange(t){
   const b=$('treeOpen'),state=treeRange(t);
   b.textContent=label(state);
   b.dataset.other=label('public');
   b.title=state==='link'?T('treeLinkHint'):T('cupVisChange');
   b.setAttribute('aria-pressed',state!=='private'&&state!=='unknown');
   b.setAttribute('aria-busy',busy.has(t.key));
   b.setAttribute('aria-disabled',busy.has(t.key));
   if($('treeRanges').matches(':popover-open'))closeRanges(false)
 }
 function markOpen(tree,v){
   const state=rangeOf(v),key=tree.key;
   turns.set(key,turn(key)+1);
   const update=t=>{
     if(t?.key!==key)return;
     if(state!=='unknown')t.open=v.visibility==='public';
     t.linked=!!v?.activeShares?.length;
     t.discover=state==='unknown'?null:v.discover
   };
   update(tree);
   if(typeof Store==='object')for(const t of Store.trees||[])update(t);
   if(now?.tree?.key===key){
     update(now.tree);
     sayRange(state);
     if(!canRead(now.tree)||now.sid&&!v.activeShares.some(r=>r.id===now.sid)){
       if(state!=='unknown'){
        now.sid='';
        now.half=false;
        now.anchor=v.activeShares[0]?.id||'';
        paintRevoke()
       }
       now.url='';
       hideLink()
     }
   }
   const seen=typeof TreePage==='object'?TreePage.tree:null;
   if(seen?.mine&&seen.key===key){update(seen);paintRange(seen)}
   if(typeof Space51==='object')Space51.seen()
 }
 async function readRange(key){
   try{
     const got=await (account.treeAccess||account.treeVisibility)(key);
     if(got?.treeId!=null&&got.treeId!==key)return null;
     return typeof got?.discover==='boolean'&&Array.isArray(got.activeShares)?got:null
   }catch{return null}
 }
 async function readOpen(tree,w){
   if(!tree?.key||!tree.mine)return null;
   const key=tree.key,at=turn(key)+1;
   turns.set(key,at);
   const got=await readRange(key);
   if(at!==turn(key)||busy.has(key)||(w&&!current(w)))return got;
   markOpen(tree,got);
   return got
 }
 const syncOpen=tree=>readOpen(tree);

 function matchesShare(w,r){
   return r?.treeId===w.tree.key&&r.status==='active'&&validId(r.id)&&
     (r.mode==='video')===w.video&&((r.withMemo===true)===w.withMemo||w.half&&w.withMemo)
 }
 async function writeRange(key,before,to){
   if(to==='private')return account.open(key,false);
   const id=before.activeShares[0]?.id;
   if(to==='public'){
     if(before.visibility==='public'&&id)return account.setTreeDiscover(key,true,id);
     return account.shareTree(key,undefined,{list:true,anchor:id})
   }
   if(before.visibility==='public')return account.setTreeDiscover(key,false);
   return account.shareTree(key)
 }
 async function changeRange(tree,to){
   const key=tree.key;
   if(busy.has(key)||!tree.mine||!key)return;
   setBusy(tree,true);
   const before=await readRange(key),from=rangeOf(before);
   let after=before,error,Books=null,closing=[];
   try{
     if(TreePage.tree!==tree)return;
     // 첫 조회에 실패하면 범위는 바꾸지 않고, 화면에 보일 값만 다시 읽는다.
     if(from==='unknown')after=await readRange(key);
     else if(from!==to){
       if(to==='public'&&Lang.now==='ko'&&readLocal('openAsked')!=='1'&&(!await (await import('/v51/openask.js')).ask(tree)||TreePage.tree!==tree))return;
       if(to==='private'){
         // 책 때문에 나만 보기가 막히지 않는다: 못 받으면 전처럼 묻는다.
         Books=await import('/v51/closebooks.mjs').catch(()=>null);
         const tie=Books?await Books.ties(key):{books:[],posts:false};
         if(TreePage.tree!==tree)return;
         if(before.activeShares.length||tie.books?.length!==0){
           const said=Books?await Books.ask(tie):await LT.ask(T('treeCloseLinksAsk'),{okLabel:T('onlyMe'),cancelLabel:T('cancel')})&&{books:[]};
           if(!said||TreePage.tree!==tree){after=await readRange(key);return}
           closing=said.books
         }
       }
       await writeRange(key,before,to);
       after=await readRange(key)
     }
   }catch(e){
     error=e;
     // 쓰기 전 실패인지 응답만 잃은 것인지 다시 읽는다. 화면에서 되돌리는 쓰기는 하지 않는다.
     after=await readRange(key)
   }finally{
     setBusy(tree,false);
     markOpen(tree,after)
   }
   if(closing.length&&rangeOf(after)==='private'){
     const left=await Books.close(key,closing);
     if(left){LT.toast(T('closeBooksLeft',left),[T('sb_sentGo'),()=>void Storybook.sent()]);return}
   }
   if(TreePage.tree?.key!==key)return;
   if(from!=='unknown'&&rangeOf(after)===to)LT.toast(T(to==='public'?tree.moments.length<2&&LANG.openOneYet?'openOneYet':'itShowsInExplore':to==='link'?'treeLinkHint':'onlyYouCanSeeThis'));
   else if(!sanctionErr(error))LT.toast(T('pleaseTryAgain'))
 }
 const menu=$('treeRanges');
 // 휴대폰은 [나만 보기]가 트리 메뉴 ⋯ 안에 있어, 창은 그 메뉴 단추에 붙고 닫으면 그리로 돌아간다
 const rangeSeat=()=>{const b=$('treeOpen');return [b,$('pkMore'),$('treeCare')].find(x=>x?.getClientRects().length)||b};
 function closeRanges(focus=true){
   if(menu.matches(':popover-open')){Reach.gone(menu);menu.hidePopover()}
   $('treeOpen').setAttribute('aria-expanded','false');
   if(focus)rangeSeat().focus({preventScroll:true})
 }
 function showRanges(tree){
   if(!tree?.mine||!tree.key||busy.has(tree.key))return;
   if(menu.matches(':popover-open'))return closeRanges();
   const b=$('treeOpen'),current=treeRange(tree);
   menu.replaceChildren();
   for(const state of ['private','link','public']){
     const option=LT.button('',label(state),()=>{
       closeRanges();
       if(TreePage.tree===tree)void changeRange(tree,state)
     });
     option.dataset.range=state;
     option.setAttribute('aria-pressed',state===current);
     menu.append(option);
     if(state==='link'){
       const hint=LT.el('small','',T('treeLinkHint'));
       hint.id='treeRangeHint';
       option.setAttribute('aria-describedby',hint.id);
       menu.append(hint)
     }
   }
   const seat=rangeSeat(),r=seat.getBoundingClientRect();
   menu.showPopover();
   menu.style.setProperty('--range-x',Math.max(8,Math.min(innerWidth-8,r.right)-menu.offsetWidth)+'px');
   menu.style.setProperty('--range-y',Math.max(8,Math.min(innerHeight-menu.offsetHeight-8,r.bottom+6))+'px');
   b.setAttribute('aria-expanded','true');
   Reach.small(menu,seat,()=>closeRanges(false),menu.querySelector('[aria-pressed=true]'))
 }
 menu.addEventListener('toggle',()=>{
   if(!menu.matches(':popover-open'))Reach.gone(menu)
 });
 window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))closeRanges(false)});
 window.addEventListener('popstate',()=>closeRanges(false));
 // 링크는 생겼는데 보던 모양을 못 남긴 것: 링크와 [공유 취소]를 그대로 두고, 저장만 다시 한다.
 function halfDone(w){
  const again=LT.el('button','',T('loadFailedRetry'));again.type='button';
  const retry=async()=>{
   if(w!==now||busy.has(w.tree.key))return;
   again.disabled=true;
   setBusy(w.tree,true);
   try{
    const said=box.open?Invite.said():w.told;
    if(!await saveState(w,said)||w!==now)return;
    if(box.open){hideFail();hideLink()}
    LT.toast(T(w.withMemo?'shareMemoSaved':'shareLookSaved'))
   }finally{setBusy(w.tree,false)}
  };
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
 const withText=(w,said)=>said?{...w.st,playData:{about:said}}:w.st;
 async function saveState(w,said){
  const sid=w.sid;
  if(!sid)return false;
  w.told=said;
  try{
   const got=await account.saveShareState(sid,withText(w,said),{memo:w.withMemo});
   if(w.sid!==sid)return false;
   if(w.withMemo){
    if(!got?.memoKey)throw new Error('no_memo_key');
    w.url=cardOf(sid,got.memoKey)
   }
   w.saved=true;
   w.half=false;
   return true
  }catch(e){
   if(w!==now||w.sid!==sid)return false;
   if(sanctionErr(e)){box.close();return false}
   if(e?.code==='share_revoked'||e?.code==='share_not_found'){
    w.sid='';
    w.url='';
    w.half=false;
    hideLink();
    showFail(T('shareSaveFail'))
   }else if(w.half)halfDone(w);
   else showFail(T('sharePreviewFail'));
   return false
  }
 }
 // 서버가 답을 만든 뒤에도 다른 탭이 잠글 수 있다. 이 응답의 표식을 실제 전달까지 함께 가져간다.
 async function readShare(t,sid){
  const stamp=account.shareStamp?.(t.key);
  const seen=await readRange(t.key);
  if(typeof stamp!=='string'||stamp!==account.shareStamp(t.key))throw new Error('share_changed');
  markOpen(t,seen);
  if(!seen||!validId(sid))throw new Error('unknown_share');
  const row=seen.activeShares.find(r=>r.id===sid);
  if(!row)throw new Error('share_revoked');
  return {row,stamp}
 }
 // 보이는 주소라도 그 사이 잠그거나 거뒀을 수 있다. 다시 보낼 때는 같은 방식과 번호를 확인한다.
 async function confirmShare(w){
  const checked=await readShare(w.tree,w.sid);
  if(!matchesShare(w,checked.row))throw new Error('share_changed');
  if(!w.withMemo)w.url=cardOf(w.sid);
  return checked
 }
 // 도전도 같은 트리의 범위 변경·공유 취소와 겹치지 않게 한다. 기존 주소도 복사 직전에 확인한다.
 async function dare(t,here){
  if(!t?.mine||!t.key||busy.has(t.key)||box.open)return;
  const key=t.key,dialog=now,live=()=>here()&&now===dialog&&!box.open;
  setBusy(t,true);
  try{
   const [rows,existing,before]=await Promise.all([account.plays({treeId:key}),account.treeShare(key),readRange(key)]);
   if(!live())return;
   const from=rangeOf(before);
   if(treeRange(t)!==from)markOpen(t,before);
   if(from==='unknown')throw new Error('unknown_visibility');
   const play=rows.find(r=>r?.treeId===key),playPrivate=play?.visibility==='private';
   let sid=before.activeShares.find(r=>r.id===existing)?.id||before.activeShares[0]?.id;
   if(from==='private'||!sid||playPrivate){
    const ok=await LT.ask(T(playPrivate?'darePublicAskPlay':'darePublicAsk'),{okLabel:T('dareMakePublic'),cancelLabel:T('cancel')});
    if(!ok||!live())return;
    if(from==='private'||!sid)sid=await account.shareTree(key,undefined,{requirePublic:from!=='private'});
    else await readShare(t,sid);
    if(!validId(sid))throw new Error('no_share');
    if(playPrivate&&live()){
     const saved=await account.setPlayVisibility(play.playId,'link');
     if(saved?.playId!==play.playId||saved.treeId!==key||saved.visibility!=='link')throw new Error('play_not_shared')
    }
   }
   const checked=await readShare(t,sid);
   if(!live())return;
   if(checked.stamp!==account.shareStamp(key))throw new Error('share_changed');
   await LT.copy(Limone.playLink(sid))
  }catch(e){
   markOpen(t,await readRange(key));
   if(live()&&!sanctionErr(e))LT.toast(T('pleaseTryAgain'))
  }finally{setBusy(t,false)}
 }
 // 같은 방식의 주소를 재확인한다. 처음이거나 다른 방식일 때만 만든다.
 async function makeShare(w,said,kind){
  const t=w.tree,from=treeRange(t);
  hideFail();
  hideLink();
  try{
   if(from==='unknown')throw new Error('unknown_visibility');
   if(w.sid&&canRead(t)){
    const checked=await confirmShare(w);
    if(w.url&&!w.half&&(kind!=='link'||w.saved)){
     if(said===w.told)return checked;
     await tell(w,said)
    }else if(!await saveState(w,said))return false
   }else{
    if(kind==='image')return false;
    sayRange(null);
    const mode=w.video?'video':w.withMemo?'withMemo':undefined;
    const sid=w.sid||from!=='private'
     ?await account.shareTree(t.key,mode,{expectedId:w.sid,anchor:w.anchor,requirePublic:from!=='private'})
     :await account.shareTree(t.key,...(mode?[mode]:[]));
    if(!validId(sid))throw new Error('no_share');
    // 주소가 생긴 뒤 범위 확인만 실패해도 같은 번호로 거두거나 다시 저장할 수 있다.
    w.sid=sid;
    w.anchor=sid;
    w.half=true;
    if(w===now)paintRevoke();
    markOpen(t,await readRange(t.key));
    if(!canRead(t))throw new Error('unknown_visibility');
    w.url=w.withMemo?'':cardOf(sid);
    // 주소를 만든 창이 닫혔어도 그 창의 한마디와 모양은 끝까지 저장한다.
    if(!await saveState(w,said))return false
   }
   // 상태 저장은 나만 보기에서도 된다. 저장하는 동안 잠그거나 거둔 주소는 내보내지 않는다.
   if(!current(w))return false;
   return await confirmShare(w)
  }catch(e){
   w.url='';
   markOpen(t,await readRange(t.key));
   if(!current(w))return false;
   if(sanctionErr(e)){box.close();return false}
   const reason=w.video&&Number(e?.status)===503&&typeof e?.detail?.message==='string'?e.detail.message.trim():'';
   showFail(reason||T('shareSaveFail'));
   return false
  }
 }
 // 같은 창에서 연달아 누른 앱은 한 번의 확인·만들기를 기다린다. 복사까지 끝나야 취소할 수 있다.
 async function send(kind,deliver){
  const w=now;
  if(!w||!current(w)||w.loading)return;
  const said=Invite.said(),t=w.tree;
  if(!t.key||!t.mine){
   const p=pack(w,said);
   if(p)await deliver(p,w);
   return
  }
  // 누른 뒤에야 나만 보기 안내가 나왔다면 그 누름은 공개 동의가 아니다.
  const warned=w.ready&&!$('shareOpenNote').hidden;
  await w.opening;
  if(!current(w))return;
  if(!w.making){
   if(busy.has(t.key)&&!w.sending)return;
   if(!warned&&treeRange(t)==='private'){
    sayRange('private');
    showFail(T('pleaseTryAgain'));
    return
   }
   clearTimeout(wait);
   if(!w.sending)setBusy(t,true);
   w.making=makeShare(w,said,kind).finally(()=>{w.making=null})
  }
  w.sending++;
  try{
   const checked=await w.making;
   if(!checked||!current(w)||w.sid!==checked.row.id)return;
   const p=pack(w,said);
   if(checked.stamp!==account.shareStamp(t.key)){
    w.url='';
    hideLink();
    markOpen(t,await readRange(t.key));
    if(current(w))showFail(T('shareSaveFail'));
    return
   }
   if(p)await deliver(p,w)
  }finally{
   w.sending--;
   if(!w.sending)setBusy(t,false)
  }
 }
 // 고친 한마디를 링크 미리보기의 설명에도 남긴다. 못 남겨도 함께 가는 글과 주소는 그대로다.
 async function tell(w,say){
  if(!w||w!==now||!w.sid||say===w.told||w.half)return;
  const id=w.sid,was=w.told;
  w.told=say;
  hideFail();
  try{await account.saveShareState(id,withText(w,say))}
  catch(e){
   if(w!==now||w.sid!==id||w.told!==say)return;
   w.told=was;
   if(sanctionErr(e)){box.close();return}
   if(!box.open){LT.toast(T('sharePreviewFail'),[T('loadFailedRetry'),()=>void tell(w,say)]);return}
   // 창이 떠 있으면 바깥 알림의 단추가 눌리지 않는다. 그 자리에서 알린다.
   const again=LT.el('button','',T('loadFailedRetry'));
   again.type='button';
   again.onclick=()=>{if(current(w)){$('shareText').focus();void tell(w,Invite.said())}};
   lost.replaceChildren(T('sharePreviewFail')+' ',again);
   lost.hidden=false
  }
 }
 Invite.watch(()=>{
  clearTimeout(wait);
  const w=now,say=Invite.said();
  wait=setTimeout(()=>void tell(w,say),1200)
 });
 box.addEventListener('close',()=>{
  if(box.open)return;
  clearTimeout(wait);
  if(!now?.making)void tell(now,Invite.said())
 });
 // #3135: 공유를 취소하면 공개로 바뀌었던 트리를 [나만 보기]로 되돌릴지 묻는다. 처음 고른 것은 되돌리기다.
 // 남은 링크를 읽지 못했으면(unsure) 다른 링크가 있을 수 있다고 알리고, 되돌리기를 먼저 고르지 않는다.
 async function askRevert(tree,unsure=false){
  const asking=LT.ask(T(unsure?'revertUnsureAsk':'revertPrivateAsk'),{okLabel:T('revertPrivateDo'),cancelLabel:T('keepPublicDo')});
  $(unsure?'askNo':'askYes')?.focus();
  if(await asking)await account.open(tree.key,false)
 }
 // 거두기 전에 먼저 묻는다(#3209). 그만두면 링크도 소개도 그대로다. 마지막 링크를 거두면 서버가 둘러보기 소개도 끄므로(#2990) 그때는 함께 알린다.
 async function revoke(){
  const w=now,tree=w?.tree,sid=w?.sid;
  if(!sid||!current(w)||w.loading||busy.has(tree.key))return;
  clearTimeout(wait);
  setBusy(tree,true);
  try{
   const seen=await readRange(tree.key);
   const ids=seen?.activeShares.map(r=>r.id);
   if(!current(w)||w.sid!==sid)return;
   const more=ids&&[...ids].some(id=>id!==sid);
   const ask=LT.ask(T(seen?.discover===true&&!more?'revokeAskShown':'revokeAsk'),{okLabel:T('shareRevoke'),cancelLabel:T('revokeStay')});
   $('askNo')?.focus();
   if(!await ask||!current(w)||w.sid!==sid)return;
   let remaining;
   try{await account.revokeShare(sid)}catch(e){
    // DELETE 응답만 끊겼으면 다시 쓰지 않고, 이 번호가 사라진 것을 확인한 뒤 취소를 마친다.
    remaining=await readRange(tree.key);
    if(!remaining||remaining.activeShares.some(r=>r.id===sid)){
     markOpen(tree,remaining);
     throw e
    }
   }
   w.sid='';
   w.told='';
   w.half=false;
   w.url='';
   if(current(w)){
    hideFail();
    hideLink();
    box.close()
   }
   // 다른 활성 링크가 남아 있으면 그 링크가 그대로 열려야 하므로 공개를 유지한다.
   remaining??=await readRange(tree.key);
   if(remaining)markOpen(tree,remaining);
   let error;
   if(w===now&&tree.open===true&&!remaining?.activeShares.length){
    try{await askRevert(tree,!remaining)}catch(e){error=e}
   }
   // 나만 보기 PUT도 응답만 끊길 수 있다. 다시 쓰지 않고 실제 범위로 결과를 판단한다.
   const after=await readRange(tree.key);
   markOpen(tree,after);
   if(error&&rangeOf(after)!=='private')throw error;
   if(w===now)LT.toast(T('shareRevoked'))
  }catch(e){
   if(w===now&&!sanctionErr(e))LT.toast(T('pleaseTryAgain'))
  }finally{setBusy(tree,false)}
 }
 const out=url=>{try{const w=window.open(url,'_blank');if(w)try{w.opener=null}catch{};return !!w}catch{return false}};
 // 어디로 보내든 같은 글: 한마디(없으면 이름) 다음 줄에 주소.
 function pack(w=now,said=Invite.said()){
  if(!w||!current(w)||!w.url)return null;
  if(w.tree.mine&&w.tree.key&&!canRead(w.tree))return null;
  const title=said||w.name||'';
  return {name:w.name||'',title,url:w.url,text:title+'\n'+w.url}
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
 async function copy(p,w,message){
  const ok=await copyText(p.text);
  if(!current(w))return;
  if(ok)copied(message);
  else blockedCopy(p.url)
 }
 const openOut=make=>p=>{
  if(out(make(p))){hideFail();hideLink()}
  else blockedApp(p.url)
 };
 const acts={
  link:copy,
  async kakao(p,w){
   if(!phone())return copy(p,w,T('copiedPasteItInKakaotalk'));
   try{
    await navigator.share({title:p.name,text:p.title,url:p.url});
    if(current(w)){hideFail();hideLink()}
   }catch(e){if(current(w)&&e?.name!=='AbortError')blockedApp(p.url)}
  },
  x:openOut(p=>'https://x.com/intent/post?text='+enc(p.title)+'&url='+enc(p.url)),
  telegram:openOut(p=>'https://t.me/share/url?url='+enc(p.url)+'&text='+enc(p.title)),
  facebook:openOut(p=>'https://www.facebook.com/sharer/sharer.php?u='+enc(p.url)+'&quote='+enc(p.title)),
  threads:openOut(p=>'https://www.threads.net/intent/post?text='+enc(p.text)),
  line:openOut(p=>'https://social-plugins.line.me/lineit/share?url='+enc(p.url)+'&text='+enc(p.title)),
  email(p){
   hideFail();
   hideLink();
   location.href='mailto:?subject='+enc(p.name)+'&body='+enc(p.text)
  },
  // #3376 블로그에 붙이기: 글 안에 넣는 코드는 영상과 트리만 보이는 화면(embed=1)을 연다.
  // 나만 보기 트리는 send() 가 먼저 "공유를 켜야 한다"고 알리고 저절로 공개하지 않는다.
  html(p){Blog.open(p.url,iframeCode(now))}
 };
 // 붙일 곳의 번호: 내 트리는 방금 만든 공유 번호, 남의 트리는 그 트리의 공유 번호다.
 function embedId(w){const k=w?.sid||(!w?.tree?.mine&&validId(w?.tree?.key)?w.tree.key:'');return validId(k)?k:''}
 function iframeCode(w){
  const id=embedId(w);if(!id)return '';
  return '<iframe src="'+location.origin+'/v51/tree?t='+id+'&embed=1" title="'+String(w.name||'').replace(/[<>&"]/g,'')+'" width="100%" height="640" style="max-width:760px;border:0;border-radius:18px" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>'
 }
 async function image(b){
  const w=now;
  if(!w?.pic||!current(w))return;
  b.disabled=true;
  try{
   const blob=await new Promise(r=>w.pic.toBlob(r,'image/png'));
   if(!current(w))return;
   const a=LT.el('a');
   a.href=URL.createObjectURL(blob);
   a.download=String(w.name||'lovetree').replace(/[\\/:*?"<>|]/g,' ').trim()+'.png';
   document.body.append(a);
   a.click();
   a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),20000);
   if(w.url)await send('image',p=>copy(p,w,T('imageSavedLinkCopied')));
   else LT.toast(T('imageSavedOnly'))
  }catch{if(current(w))LT.toast(T('couldntMakeTheImage'))}
  finally{b.disabled=false}
 }
 // #3376 남의 트리에서 내 트리로 담기. 담는 길은 5.1 에 이미 있는 것을 그대로 쓴다:
 //   이 순간만 = 방문 저장의 순간 하나(account.take · [이 트리에 담기] 와 같은 길), 통째로 = [내 걸로 만들기](LT.take).
 //   손님이면 로그인을 먼저 묻고, 같은 순간을 두 번 눌러도(잠금) 한 번만 담긴다(서버의 한 번 표).
 async function takeOne(t){
  if(!Store.nick){box.close();LT.login(T('loginToKeep'));return}
  const m=typeof TreePage==='object'?TreePage.now:null;
  if(!m?.momentKey||busy.has(t.key))return;
  setBusy(t,true);
  try{
   const got=await account.take(t.key,{momentKey:m.momentKey});
   await Store.load().catch(()=>{});
   if(box.open)box.close();
   LT.toast(T('saved'),[T('viewIt'),()=>LT.go('/tree?t='+encodeURIComponent(got.key))])
  }catch(e){if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))}
  finally{setBusy(t,false)}
 }
 const takeTree=()=>{const t=now?.tree;return t?.key&&!t.mine&&!t.mix&&!t.draft&&!t.play?t:null};
 $('takeNow')?.addEventListener('click',()=>{const t=takeTree();if(t)void takeOne(t)});
 $('takeAll')?.addEventListener('click',()=>{const t=takeTree();box.close();if(!t)return;if(Store.nick)LT.take(t);else LT.login(T('loginToKeep'))});
 // #3376 블로그에 붙이기: 모두에게 공개했거나 링크로 공유한 트리에서만 된다.
 // 나만 보는 트리면 먼저 공유를 켜야 한다고 알리고, 링크도 공개도 저절로 만들지 않는다.
 async function blog(){
  const w=now;
  if(!w||!current(w)||w.loading)return;
  const t=w.tree;
  if(t.key&&t.mine){
   await w.opening;
   if(!current(w))return;
   const state=treeRange(t);
   if(state!=='public'&&state!=='link'){sayRange(state);showFail(T('blogNeedShare'));return}
  }
  await send('html',acts.html)
 }
 box.querySelectorAll('[data-share]').forEach(b=>{
  const kind=b.dataset.share;
  if(kind==='revoke'){
   b.hidden=true;
   b.onclick=()=>void revoke()
  }else if(kind==='image')b.onclick=()=>void image(b);
  else if(kind==='html')b.onclick=()=>void blog();
  else if(acts[kind])b.onclick=()=>void send(kind,acts[kind])
 });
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
 return {open,link,syncOpen,rangeOf,label,paintRange,showRanges,dare,revoke,view,notice,unviewable,unavailable,urlOf,plainLooks,pack,get url(){return now?.url||''},get shareId(){return now?.sid||''}}
})();
