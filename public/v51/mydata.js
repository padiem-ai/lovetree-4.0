'use strict';
// 러브트리 5.1 — 내 자료와 도움: 의견 보내기(4.1 과 같은 /api/feedback) · 기록 내보내기(4.1 백업과 같은 모양) · 약관 링크 · 탈퇴 안내.
const MyData=(()=>{
 const {el,button}=LT;
 const PRIVACY='https://auth.padiem.net/privacy#lovetree',TERMS='https://auth.padiem.net/terms';
 const CATS=[['bug','md_fb_bug'],['inconvenient','md_fb_inconvenient'],['feature','md_fb_feature'],['other','md_fb_other']];
 const CTX=[['screen','md_fb_screen'],['viewport','md_fb_viewport'],['theme','md_fb_theme'],['version','md_fb_version'],['loggedIn','md_fb_loggedIn'],['treeId','md_fb_treeId'],['recentErrors','md_fb_recentErrors']];
 const errors=[];
 const clean=(v,n)=>String(v??'').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g,'메일').replace(/\s+/g,' ').trim().slice(0,n);
 function noteError(message,where){
  const text=clean(message,200);if(!text)return;
  errors.push({message:text,where:clean(where||'화면',80),at:new Date().toISOString()});
  if(errors.length>20)errors.splice(0,errors.length-20);
 }
 addEventListener('error',e=>{if(e?.message)noteError(e.message,'화면')});
 addEventListener('unhandledrejection',e=>{const r=e?.reason;noteError(r?.message||String(r||''),'화면')});

 // ---------- 의견 보내기 ----------
 const d=el('dialog');d.id='myFeedback';d.setAttribute('aria-labelledby','myFbTitle');document.body.append(d);
 const head=el('header','mdHead'),title=el('h2','',T('md_fb_title'));title.id='myFbTitle';
 const closeX=button('mdX','×',()=>d.close(),T('close'));closeX.innerHTML=icon('close');
 head.append(title,closeX);
 const note=el('p','mdNote',T('md_fb_note'));
 const form=el('form');form.noValidate=true;
 const catLab=el('label','mdField'),cat=el('select');cat.id='myFbCategory';cat.name='category';
 const pick=el('option','',T('md_fb_pick'));pick.value='';pick.selected=true;cat.append(pick,...CATS.map(([v,k])=>{const o=el('option','',T(k));o.value=v;return o}));
 catLab.append(el('span','',T('md_fb_category')),cat);
 const bodyLab=el('label','mdField'),body=el('textarea');body.id='myFbBody';body.name='body';body.maxLength=2000;body.rows=5;body.placeholder=T('md_fb_placeholder');
 bodyLab.append(el('span','',T('md_fb_body')),body);
 const countRow=el('p','mdCount'),count=el('span','','0');count.id='myFbCount';countRow.append(count,el('span','',T('md_fb_count')));
 const ctxBox=el('fieldset','mdCtx');ctxBox.id='myFbCtx';
 const err=el('p','mdErr');err.id='myFbErr';err.setAttribute('role','alert');
 const acts=el('div','mdActs');
 const cancel=button('mdBtn',T('cancel'),()=>d.close());cancel.type='button';
 const send=button('mdBtn primary',T('send'),null);send.id='myFbSend';send.type='submit';
 acts.append(cancel,send);
 let busy=false,jobSeq=0,opening=null,values={};
 form.append(catLab,bodyLab,countRow,ctxBox,err,acts);
 const done=el('section','mdDone');done.id='myFbDone';done.hidden=true;
 const doneHead=el('strong','',T('md_fb_done')),doneNo=el('p','mdNote');doneNo.id='myFbNo';doneNo.hidden=true;
 const doneNote=el('p','mdNote',T('md_fb_done_note'));
 const doneClose=button('mdBtn primary',T('close'),()=>d.close());doneClose.type='button';
 done.append(doneHead,doneNo,doneNote,doneClose);
 d.append(head,note,form,done);

 function ctxValues(){
  const tree=typeof TreePage==='object'&&TreePage?TreePage.tree:null;
  const treeId=Store.nick&&tree&&tree.mine&&tree.key?String(tree.key):'';
  const out={
   screen:location.pathname+location.search,
   viewport:innerWidth+'x'+innerHeight,
   theme:document.documentElement.dataset.theme==='light'?'light':'dark',
   version:'5.1',
   loggedIn:!!Store.nick
  };
  if(treeId)out.treeId=treeId;
  if(errors.length)out.recentErrors=errors.map(x=>({...x}));
  return out
 }
 function ctxText(key,val){
  if(key==='loggedIn')return val?T('md_fb_logged_yes'):T('md_fb_logged_no');
  if(key==='recentErrors')return T('md_fb_errors_n',{n:val.length});
  return String(val)
 }
 function drawContext(){
  values=ctxValues();
  ctxBox.replaceChildren(el('legend','',T('md_fb_context')));
  for(const [key,labelKey] of CTX){
   if(!(key in values))continue;
   const label=el('label'),input=el('input');input.type='checkbox';input.dataset.ctx=key;input.checked=true;
   const text=el('span'),name=el('b','',T(labelKey)),val=el('small','',ctxText(key,values[key]));
   text.append(name,val);label.append(input,text);ctxBox.append(label)
  }
 }
 function checkedContext(){
  const out={};
  for(const box of d.querySelectorAll('[data-ctx]'))if(box.checked&&values[box.dataset.ctx]!==undefined)out[box.dataset.ctx]=values[box.dataset.ctx];
  return out
 }
 function reasonOf(status,code){
  if(!status)return code==='timeout'?T('md_fb_timeout'):T('md_fb_offline');
  if(status===401||status===403)return T('md_fb_auth');
  if(status===429)return T('md_fb_rate');
  if(status>=500)return T('md_fb_server');
  return T('md_fb_fail')
 }
 const paintCount=()=>{count.textContent=String(body.value.length)};
 body.addEventListener('input',paintCount);
 // 한글 조합 중 Enter 는 보내기가 아니다(입력 칸의 Enter 는 줄바꿈).
 form.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229)&&e.target!==body)e.preventDefault()});
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(busy)return;
  const category=cat.value,text=body.value.trim();
  if(!category){err.textContent=T('md_fb_err_pick');cat.focus();return}
  if(!text){err.textContent=T('md_fb_err_body');body.focus();return}
  busy=true;jobSeq+=1;const job=jobSeq;
  send.disabled=true;err.textContent='';send.textContent=T('md_fb_sending');
  const payload={category,body:text,context:checkedContext()};
  let result;
  try{
   const res=await fetch('/api/feedback',{method:'POST',credentials:'same-origin',headers:{accept:'application/json','content-type':'application/json'},body:JSON.stringify(payload)});
   const data=await res.json().catch(()=>({}));
   result=res.ok?{ok:true,status:res.status,id:data?.id}:{ok:false,status:res.status,code:data?.error?.code||''}
   if(!res.ok&&['member_write_restricted','account_suspended'].includes(result.code)&&typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function')ServerApi.notifySanction(result.code,res.status);
  }catch(error){result={ok:false,status:0,code:error?.name==='AbortError'?'timeout':'offline'}}
  if(job!==jobSeq)return;
  busy=false;send.disabled=false;send.textContent=T('send');
  if(!result.ok){err.textContent=['member_write_restricted','account_suspended'].includes(result.code)?T('sanctionBlocked'):reasonOf(result.status,result.code);return}
  form.hidden=true;done.hidden=false;
  const id=Number(result.id),hasId=Number.isSafeInteger(id)&&id>0;
  doneNo.hidden=!hasId;doneNo.textContent=hasId?T('md_fb_received',{id}):'';
  doneClose.focus();
  if(typeof LT.toast==='function')LT.toast(T('md_fb_sent'))
 });
 function openFeedback(opener){
  opening=opener||document.activeElement;
  jobSeq+=1;busy=false;
  form.hidden=false;done.hidden=true;form.reset();err.textContent='';paintCount();
  send.disabled=false;send.textContent=T('send');
  drawContext();
  if(!d.open)d.showModal();
  body.focus()
 }
 d.addEventListener('close',()=>{
  jobSeq+=1;busy=false;
  const back=opening;opening=null;
  if(back&&back.isConnected&&back.getClientRects().length)back.focus();
  else if(typeof Store==='object'&&Store.nick){const go=document.getElementById('meGo');if(go&&go.getClientRects().length)go.focus()}
 });

 // ---------- 기록 내보내기 ----------
 let exporting=false,stopExport=false;
 async function readWorkspace(){
  const ask=()=>fetch('/api/workspace?features=bound-writes,delta-writes',{credentials:'same-origin',headers:{accept:'application/json'}});
  let res=await ask();
  if(res.status===401){
   const refreshed=await fetch('/auth/refresh',{method:'POST',credentials:'same-origin'}).catch(()=>null);
   if(refreshed&&refreshed.ok)res=await ask();
  }
  return res
 }
 // 계정에 둔 나만 보는 공연 속마음(/api/v5/keep). 본인만 읽는다. 아직 저장하지 않는 서버면 비어 있고, 읽지 못하면 빠진 채로 받았다고 하지 않는다
 async function ownSays(){
  const res=await fetch('/api/v5/keep',{credentials:'same-origin',headers:{accept:'application/json'}});
  if(res.status===503||res.status===404)return [];
  if(!res.ok)throw new Error('keep');
  return Object.entries((await res.json())?.data?.says||{}).map(([show,x])=>({show,text:x.text,feel:x.feel,at:x.at?new Date(x.at).toISOString():''}))
 }
 async function exportRecords(trigger,statusEl=null){
  if(exporting)return;
  if(typeof Store!=='object'||!Store.nick){if(typeof LT.toast==='function')LT.toast(T('md_export_login'));return}
  exporting=true;const status=statusEl||document.getElementById('mdExportNote');
  if(trigger)trigger.disabled=true;
  if(status)status.textContent=T('md_exporting');
  try{
   const res=await readWorkspace();
   if(!res.ok)throw new Error('workspace');
   const answer=await res.json();
   if(!answer||!answer.state)throw new Error('workspace');
   // 4.1 이 읽어 들이는 그대로(같은 domain·guard) — 5 의 축약 변환을 쓰지 않는다.
   const {guardWorkspaceState}=await import('/v41/workspace-guard.mjs');
   const {backupFileFromRead, fetchOwnExtras, fileContainsPrivateMemo}=await import('/v41/backup-file.mjs');
   const read=guardWorkspaceState(answer.state);
   if(read.unreadable)throw new Error('unreadable');
   const ids=(read.state.trees||[]).map(tree=>tree&&tree.id).filter(id=>typeof id==='string'&&id);
   stopExport=false;
   mountStop(ids.length>120,status);
   const loaded=await fetchOwnExtras(ids, fetch, {
    signal:{get aborted(){return stopExport}},
    onProgress({done,total,waiting}){
     const show=total>120||waiting;
     mountStop(show,status);
     if(status&&show)status.textContent=T('md_export_progress',{done,total});
    }
   });
   mountStop(false);
   const file=backupFileFromRead(read.state, loaded);
   if(!file){
    if(status)status.textContent=T('md_export_note');
    return;
   }
   const agreed=await Agree.mine();if(agreed)file.agreement=agreed;      // #3182 내 동의 기록. 되가져올 때는 읽지 않는다
   const said=await ownSays();if(said.length)file.showSays=said;      // 나만 보는 공연 속마음. 되가져올 때는 읽지 않는다
   if((said.length||fileContainsPrivateMemo(file))&&!window.confirm(T('md_export_private'))){
    if(status)status.textContent=T('md_export_note');
    return;
   }
   const url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='lovetree-draft.json';a.click();
   setTimeout(()=>URL.revokeObjectURL(url),0);
   const skipped=(Number.isSafeInteger(answer.quarantined)&&answer.quarantined>0?answer.quarantined:0)||(read.skipped?.length||0);
   let line=T('md_export_done')+(skipped?' '+T('md_export_skipped',{n:skipped}):'');
   if(loaded.failed)line+=' '+T('md_export_extras_failed',{n:loaded.failed});
   if(status)status.textContent=line;
   if(typeof LT.toast==='function')LT.toast(loaded.failed?line:T('md_export_done'))
  }catch{
   if(status)status.textContent=T('md_export_fail');
   if(typeof LT.toast==='function')LT.toast(T('md_export_fail'))
  }finally{
   exporting=false;if(trigger)trigger.disabled=false;
   mountStop(false);
  }
 }

 // 내보내는 중이 아니면 단추를 두지 않는다. hidden 만 켜면 메뉴 검사에서 누를 수 없는 단추로 잡힌다.
 let stopHost=null;
 function mountStop(show,host=null){
  const cur=document.getElementById('mdExportStop');
  if(!show){if(cur)cur.remove();stopHost=null;return}
  const at=host||document.getElementById('mdExportNote');
  if(cur){if(at&&at!==stopHost){at.after(cur);stopHost=at}return}
  const stop=button('mdStop',T('md_export_stop'),()=>{stopExport=true});
  stop.id='mdExportStop';stop.type='button';
  stopHost=at;
  if(at)at.after(stop);
 }

 // ---------- 계정 탈퇴 (#3115) ----------
 // 4.1 설정·api.mjs 와 같은 서버 길(/api/account · /api/account/delete · /api/account/restore)과 같은 확인 단계를 쓴다.
 const wd=el('dialog');wd.id='myWithdraw';wd.setAttribute('aria-labelledby','wdTitle');document.body.append(wd);
 const wdHead=el('header','mdHead'),wdTitle=el('h2','',T('md_wd_title'));wdTitle.id='wdTitle';
 const wdX=button('mdX','×',()=>wd.close(),T('close'));wdX.innerHTML=icon('close');wdHead.append(wdTitle,wdX);
 const wdLoading=el('p','mdNote',T('md_wd_loading'));wdLoading.id='wdLoading';
 const wdInfoErr=el('p','mdErr',T('md_wd_info_failed'));wdInfoErr.id='wdInfoErr';wdInfoErr.setAttribute('role','alert');
 const wdInfoRetry=button('mdBtn','',()=>loadWithdraw(),T('md_wd_retry'));wdInfoRetry.id='wdInfoRetry';wdInfoRetry.type='button';
 const wdInfoBox=el('div','wdState');wdInfoBox.append(wdInfoErr,wdInfoRetry);wdInfoBox.hidden=true;
 const wdTip=el('section','wdBox wdTip');
 const wdTipNote=el('p','mdNote',T('md_wd_export_tip'));
 const wdExport=button('mdBtn',T('md_wd_export_btn'),()=>exportRecords(wdExport,wdExportNote));wdExport.id='wdExport';wdExport.type='button';
 const wdExportNote=el('p','mdNote','');wdExportNote.id='wdExportNote';wdExportNote.setAttribute('role','status');
 wdTip.append(wdTipNote,wdExport,wdExportNote);
 const wdPendingBox=el('div','wdState');wdPendingBox.id='wdPending';wdPendingBox.hidden=true;
 const wdPendingNote=el('p','mdNote',T('md_wd_pending_now'));
 const wdRestoreErr=el('p','mdErr','');wdRestoreErr.id='wdRestoreErr';wdRestoreErr.setAttribute('role','alert');
 const wdRestore=button('mdBtn primary',T('md_wd_restore'),()=>restoreNow());wdRestore.id='wdRestore';wdRestore.type='button';
 wdPendingBox.append(wdPendingNote,wdRestoreErr,wdRestore);
 const wdForm=el('form');wdForm.id='wdForm';wdForm.noValidate=true;
 wdForm.append(el('p','mdNote',T('md_wd_summary')));
 const wdWhat=el('section','wdBox');wdWhat.append(el('h3','',T('md_wd_what_title')));
 const wdWhatList=el('ul','wdList');for(const s of [T('md_wd_what_1'),T('md_wd_what_2'),T('md_wd_what_3'),T('md_wd_what_4')])wdWhatList.append(el('li','',s));wdWhat.append(wdWhatList);
 const wdKeep=el('section','wdBox');wdKeep.append(el('h3','',T('md_wd_keep_title')));
 const wdKeepList=el('ul','wdList');for(const s of [T('md_wd_keep_1'),T('md_wd_keep_2'),T('md_wd_keep_3'),T('md_wd_keep_4')])wdKeepList.append(el('li','',s));wdKeep.append(wdKeepList);
 const wdStateNote=el('p','mdNote wdStateNote','');wdStateNote.id='wdStateNote';wdStateNote.hidden=true;
 const wdErr=el('p','mdErr','');wdErr.id='wdErr';wdErr.setAttribute('role','alert');
 const wdConfirmLab=el('label','mdField');
 const wdConfirmLabel=el('span');wdConfirmLabel.id='wdConfirmLabel';
 const wdConfirmLead=el('span','',T('md_wd_confirm_lead'));
 const wdConfirmKind=el('strong','');wdConfirmKind.id='wdConfirmKind';
 const wdConfirmAfter=el('span','',T('md_wd_confirm_after'));
 wdConfirmLabel.append(wdConfirmLead,wdConfirmKind,wdConfirmAfter);
 const wdConfirm=el('input');wdConfirm.id='wdConfirm';wdConfirm.type='text';wdConfirm.autocomplete='off';wdConfirm.autocapitalize='off';wdConfirm.spellcheck=false;wdConfirm.disabled=true;wdConfirm.setAttribute('aria-labelledby','wdConfirmLabel');wdConfirm.setAttribute('aria-describedby','wdHint');
 wdConfirmLab.append(wdConfirmLabel,wdConfirm);
 const wdHint=el('p','mdNote','');wdHint.id='wdHint';
 const wdActs=el('div','mdActs');
 const wdCancel=button('mdBtn',T('cancel'),()=>wd.close());wdCancel.id='wdCancel';wdCancel.type='button';
 const wdDelete=button('mdBtn primary',T('md_wd_run'),null);wdDelete.id='wdDelete';wdDelete.type='submit';wdDelete.disabled=true;
 wdActs.append(wdCancel,wdDelete);
 wdForm.append(wdWhat,wdKeep,wdStateNote,wdErr,wdConfirmLab,wdHint,wdActs);
 const wdDoneBox=el('div','mdDone');wdDoneBox.id='wdDone';wdDoneBox.hidden=true;
 const wdDoneText=el('p','wdDoneText','');wdDoneText.id='wdDoneText';
 const wdDoneBtn=button('mdBtn primary',T('close'),()=>wd.close());wdDoneBtn.id='wdDoneOk';wdDoneBtn.type='button';
 wdDoneBox.append(wdDoneText,wdDoneBtn);
 const wdBody=el('div','wdBody');wdBody.append(wdLoading,wdInfoBox,wdPendingBox,wdForm,wdDoneBox);
 wd.append(wdHead,wdTip,wdBody);

 let wdApi=null,wdJob=0,wdOpenedBy=null,wdExpected=null,wdBusy=false,wdConfirming=false,wdAfter='';
 function setWdView(view){
  wdLoading.hidden=view!=='loading';wdInfoBox.hidden=view!=='error';wdPendingBox.hidden=view!=='pending';wdForm.hidden=view!=='form';wdDoneBox.hidden=view!=='done';wdTip.hidden=view!=='form';
 }
 function wdErrorText(answer,fallbackKey){
  if(answer&&answer.message)return String(answer.message);
  const status=Number(answer&&answer.status)||0;
  if(status===0)return T(answer&&answer.code==='timeout'?'md_wd_timeout':'md_wd_offline');
  if(status===401||status===403)return T('md_wd_auth');
  if(status===429)return T('md_wd_rate');
  if(status>=500)return T('md_wd_server');
  return T(fallbackKey)
 }
 function wdMatches(){
  const typed=wdConfirm.value.trim();
  if(!wdExpected||!typed)return false;
  return wdExpected.kind==='email'?typed.toLowerCase()===wdExpected.value:typed===wdExpected.value
 }
 function paintWdMatch(){wdDelete.disabled=wdBusy||wdConfirming||!wdMatches()}
 wdConfirm.addEventListener('input',paintWdMatch);
 async function loadWithdraw(){
  const job=++wdJob;
  wdExpected=null;wdBusy=false;wdConfirming=false;wdApi=null;
  wdConfirm.value='';wdConfirm.disabled=true;wdDelete.disabled=true;wdDelete.textContent=T('md_wd_run');
  wdErr.textContent='';wdRestoreErr.textContent='';wdRestore.disabled=false;wdRestore.textContent=T('md_wd_restore');
  wdDoneText.textContent='';wdAfter='';
  setWdView('loading');
  let api=null,answer=null;
  try{api=(await import('/v41/api.mjs')).createWorkspaceApi();answer=await api.account()}catch{answer=null}
  if(job!==wdJob||!wd.open)return;
  if(!api){setWdView('error');try{wdInfoRetry.focus({preventScroll:true})}catch{};return}
  wdApi=api;
  if(!answer||!answer.ok){setWdView('error');try{wdInfoRetry.focus({preventScroll:true})}catch{};return}
  if(answer.pendingDeletion===true){setWdView('pending');try{wdRestore.focus({preventScroll:true})}catch{};return}
  if(answer.deleted===true&&answer.pendingUnlink!==true&&answer.pendingFinal!==true){wdDoneText.textContent=T('md_wd_already');setWdView('done');try{wdDoneBtn.focus({preventScroll:true})}catch{};return}
  const byEmail=answer.confirmKind==='email';
  wdExpected=byEmail?{kind:'email',value:String(answer.email||'').trim().toLowerCase()}:{kind:'phrase',value:'탈퇴합니다'};
  wdConfirmKind.textContent=T(byEmail?'md_wd_confirm_email':'md_wd_confirm_phrase');
  wdConfirmAfter.textContent=T(byEmail?'md_wd_confirm_after_email':'md_wd_confirm_after');
  wdHint.textContent=T(byEmail?'md_wd_hint_email':'md_wd_hint_phrase');
  const finalOnly=answer.pendingFinal===true,pending=answer.pendingUnlink===true&&!finalOnly;
  if(finalOnly){wdStateNote.textContent=T('md_wd_almost')+' '+T(byEmail?'md_wd_final_hint_email':'md_wd_final_hint_phrase');wdDelete.textContent=T('md_wd_final_btn')}
  else if(pending){wdStateNote.textContent=T('md_wd_not_done')+' '+T(byEmail?'md_wd_hint_pending_email':'md_wd_hint_pending_phrase');wdDelete.textContent=T('md_wd_continue')}
  else wdDelete.textContent=T('md_wd_run');
  wdStateNote.hidden=!(finalOnly||pending);
  setWdView('form');
  wdConfirm.disabled=false;paintWdMatch();
  try{wdConfirm.focus({preventScroll:true})}catch{}
 }
 async function restoreNow(){
  const api=wdApi;if(!api||wdRestore.disabled)return;
  const job=wdJob;
  wdRestore.disabled=true;wdRestoreErr.textContent='';wdRestore.textContent=T('md_wd_restoring');
  let answer=null;try{answer=await api.restoreAccount()}catch{answer=null}
  if(job!==wdJob||!wd.open)return;
  wdRestore.disabled=false;wdRestore.textContent=T('md_wd_restore');
  if(!answer||!answer.ok||answer.restored!==true){wdRestoreErr.textContent=wdErrorText(answer,'md_wd_restore_failed');return}
  wdAfter='/v51/'+location.search;
  try{await Store.load()}catch{}
  if(!wd.open){location.assign(wdAfter);return}
  wdDoneText.textContent=T('md_wd_restored');setWdView('done');
  if(typeof LT.toast==='function')LT.toast(T('md_wd_restored'));
  try{wdDoneBtn.focus({preventScroll:true})}catch{}
 }
 async function finishWithdraw(message){
  wdJob+=1;wdConfirming=false;wdBusy=false;
  wdAfter='/v51/'+location.search;
  try{await Store.leave()}catch{}
  if(!wd.open){location.assign(wdAfter);return}
  wdDoneText.textContent=message;setWdView('done');
  try{wdDoneBtn.focus({preventScroll:true})}catch{}
 }
 wdForm.addEventListener('submit',async e=>{
  e.preventDefault();
  if(wdBusy||wdConfirming||!wdExpected||!wdMatches())return;
  const typed=wdConfirm.value.trim(),api=wdApi;
  if(!api)return;
  wdConfirming=true;paintWdMatch();
  let go=false;
  try{go=await LT.ask(T('md_wd_confirm_body'),{title:T('md_wd_title'),okLabel:T('md_wd_confirm_ok'),cancelLabel:T('cancel')})}catch{}
  wdConfirming=false;
  if(!wd.open)return;
  if(!go){paintWdMatch();try{wdConfirm.focus({preventScroll:true})}catch{};return}
  const job=wdJob;
  wdBusy=true;paintWdMatch();
  wdErr.textContent='';wdDelete.textContent=T('md_wd_deleting');
  let answer=null;
  try{answer=await api.deleteAccount(typed)}catch{answer=null}
  if(job!==wdJob||!wd.open){wdBusy=false;return}
  wdBusy=false;
  if(!answer||!answer.ok){
   wdErr.textContent=wdErrorText(answer,'md_wd_failed');
   wdDelete.textContent=answer&&answer.code==='shared_account_final_pending'?T('md_wd_final_btn'):T('md_wd_retry');
   paintWdMatch();
   try{wdConfirm.focus({preventScroll:true})}catch{}
   return
  }
  await finishWithdraw(answer.pendingDeletion===true?T('md_wd_pending'):(answer.commonAccountDeleted?T('md_wd_withdrawn_common'):T('md_wd_withdrawn_kept')));
 });
 // 탈퇴 대기 중에 다시 로그인하면 서버가 다른 길을 모두 막아 손님처럼 보인다. 내 메뉴에 갈 수 없으니 되살리는 창을 바로 연다.
 function openPending(){
  wdOpenedBy=null;wdJob+=1;wdAfter='';
  if(!wd.open)wd.showModal();
  loadWithdraw()
 }
 function openWithdraw(opener){
  wdOpenedBy=opener||document.activeElement;wdJob+=1;wdAfter='';
  if(typeof Store!=='object'||!Store.nick){
   wdExpected=null;wdBusy=false;wdConfirming=false;setWdView('done');wdDoneText.textContent=T('md_wd_login');
   if(!wd.open)wd.showModal();
   try{wdDoneBtn.focus({preventScroll:true})}catch{};
   return
  }
  if(!wd.open)wd.showModal();
  loadWithdraw();
 }
 wd.addEventListener('close',()=>{
  wdJob+=1;wdBusy=false;wdConfirming=false;
  const after=wdAfter;wdAfter='';const back=wdOpenedBy;wdOpenedBy=null;
  if(after){location.assign(after);return}
  if(back&&back.isConnected&&back.getClientRects().length)back.focus();
  else if(typeof Store==='object'&&Store.nick){const go=document.getElementById('meGo');if(go&&go.getClientRects().length)go.focus()}
 });

 // ---------- 기록 가져오기 (#3115) ----------
 // 읽기·검증·합치기·5 값 묶음은 4.1 backup-file.mjs 의 같은 함수를 쓴다.
 const im=el('dialog');im.id='myImport';im.setAttribute('aria-labelledby','imTitle');document.body.append(im);
 const imHead=el('header','mdHead'),imTitle=el('h2','',T('md_imp_title'));imTitle.id='imTitle';
 const imX=button('mdX','×',()=>im.close(),T('close'));imX.innerHTML=icon('close');imHead.append(imTitle,imX);
 const imNote=el('p','mdNote',T('md_imp_note'));
 const imFieldLab=el('label','mdField');imFieldLab.append(el('span','',T('md_imp_pick_label')));
 const imFile=el('input');imFile.type='file';imFile.id='mdImportFile';imFile.accept='application/json,.json';
 imFieldLab.append(imFile);
 const imReadNote=el('p','mdNote','');imReadNote.id='mdImportReadNote';imReadNote.setAttribute('role','status');
 const imPreview=el('p','mdPrev','');imPreview.id='mdImportPreview';imPreview.hidden=true;
 const imKeep=el('p','mdNote',T('md_imp_keep_note'));imKeep.id='mdImportKeep';imKeep.hidden=true;
 const imErr=el('p','mdErr','');imErr.id='mdImportErr';imErr.setAttribute('role','alert');
 const imWorking=el('p','mdNote','');imWorking.id='mdImportWorking';imWorking.hidden=true;imWorking.setAttribute('role','status');
 const imActs=el('div','mdActs');
 const imCancel=button('mdBtn',T('cancel'),()=>im.close());imCancel.id='mdImportCancel';imCancel.type='button';
 const imRun=button('mdBtn primary',T('md_imp_run'),()=>runImport());imRun.id='mdImportRun';imRun.type='button';imRun.disabled=true;
 imActs.append(imCancel,imRun);
 const imResult=el('div','mdDone');imResult.id='mdImportDone';imResult.hidden=true;
 const imResultText=el('div','mdDoneLines');imResultText.id='mdImportResult';
 const imDoneClose=button('mdBtn primary',T('close'),()=>im.close());imDoneClose.id='mdImportClose';imDoneClose.type='button';
 imResult.append(imResultText,imDoneClose);
 im.append(imHead,imNote,imFieldLab,imReadNote,imPreview,imKeep,imErr,imWorking,imActs,imResult);

 let imLib=null,imDomain=null,imOpenedBy=null,imDoc=null,imParsed=null,imBusy=false,imReadSeq=0,imAfter='';
 async function loadBackupTools(){
  if(!imLib)imLib=await import('/v41/backup-file.mjs');
  if(!imDomain)imDomain=await import('/v41/domain.mjs');
  return {lib:imLib,validateState:imDomain.validateState}
 }
 function resetImport(){
  imDoc=null;imParsed=null;imFile.value='';imPreview.hidden=true;imPreview.textContent='';imKeep.hidden=true;
  imErr.textContent='';imReadNote.textContent='';imWorking.hidden=true;imResult.hidden=true;imResultText.replaceChildren();
  imRun.hidden=false;imRun.disabled=true;imRun.textContent=T('md_imp_run');imCancel.disabled=false;imFile.disabled=false;imActs.hidden=false;imFieldLab.hidden=false;
 }
 async function postExtras(trees){
  const send=()=>fetch('/api/v5/tree-extras/import',{method:'POST',credentials:'same-origin',headers:{accept:'application/json','content-type':'application/json'},body:JSON.stringify({trees})});
  let res=await send();
  if(res.status===401){
   const refreshed=await fetch('/auth/refresh',{method:'POST',credentials:'same-origin'}).catch(()=>null);
   if(refreshed&&refreshed.ok)res=await send();
  }
  return res
 }
 function importErrorText(error){
  const status=Number(error&&error.status)||0;
  if(error&&error.stage==='put'&&error.message)return String(error.message);
  if(status===0)return T('md_imp_offline');
  if(status===401||status===403)return T('md_imp_auth');
  if(status===429)return T('md_imp_rate');
  if(status>=500)return T('md_imp_server');
  return T('md_imp_failed')
 }
 function showImportResult(info){
  const {addedTrees,skippedTrees,addedMoments,totalExtras,extras,left,lists}=info;
  imResultText.replaceChildren();
  const addLine=text=>{const p=el('p','mdNote','');p.textContent=text;imResultText.append(p)};
  if(addedTrees>0)addLine(T('md_imp_added',{trees:addedTrees,moments:addedMoments}));
  else addLine(T('md_imp_none',{skipped:skippedTrees}));
  if(addedTrees>0&&skippedTrees>0)addLine(T('md_imp_skipped',{skipped:skippedTrees}));
  if(lists?.added>0)addLine(T('pl_imported',{n:lists.added}));
  if(lists?.left>0)addLine(T('pl_importLeft',{n:lists.left}));
  if(totalExtras>0){
   if(left>0)addLine(T('md_imp_partial',{extras:extras?extras.imported:0,left}));
   else if(extras&&extras.imported>0)addLine(T('md_imp_extras_ok',{n:extras.imported}));
   else if(extras&&extras.skipped>0)addLine(T('md_imp_extras_skipped',{n:extras.skipped}));
  }
  imWorking.hidden=true;imFieldLab.hidden=true;imPreview.hidden=true;imKeep.hidden=true;imReadNote.textContent='';imErr.textContent='';imActs.hidden=true;
  imResult.hidden=false;
  imAfter=(addedTrees>0||lists?.added>0||(extras&&extras.imported>0))?'/v51/'+location.search:'';
  try{imDoneClose.focus({preventScroll:true})}catch{}
 }
 async function runImport(){
  if(imBusy||!imDoc)return;
  if(typeof Store!=='object'||!Store.nick){imErr.textContent=T('md_imp_login');return}
  imBusy=true;
  if(!await Agree.ask()){imBusy=false;return}      // #3182
  const job=++imReadSeq;
  imErr.textContent='';imReadNote.textContent='';imWorking.hidden=false;imWorking.textContent=T('md_imp_working');
  imRun.disabled=true;imRun.textContent=T('md_imp_working');imCancel.disabled=true;imFile.disabled=true;imResult.hidden=true;imResultText.replaceChildren();
  const doc=imDoc,parsed=imParsed;
  try{
   let res;
   try{res=await readWorkspace()}catch{throw Object.assign(new Error('read'),{stage:'read',status:0})}
   if(!res.ok)throw Object.assign(new Error('read'),{stage:'read',status:res.status});
   let answer=null;try{answer=await res.json()}catch{}
   if(!answer||!answer.state||!Number.isSafeInteger(answer.revision)||!answer.subject)throw Object.assign(new Error('read'),{stage:'read',status:0});
   const {guardWorkspaceState}=await import('/v41/workspace-guard.mjs');
   const {lib}=await loadBackupTools();
   const read=guardWorkspaceState(answer.state);
   if(read.unreadable)throw Object.assign(new Error('read'),{stage:'read',status:0});
   const adopted=lib.adoptBackupTrees(read.state,doc);
   const added=adopted.maps.filter(m=>!m.skipped),skippedTrees=adopted.maps.length-added.length;
   // #3105 재생목록: 파일의 목록을 새 순간 번호로 이어 되살린다. 지금 있는 목록은 그대로 둔다.
   const {adopt}=await import('/v51/playlist-model.mjs'),lists=adopt(read.state.prefs?.playlists,doc.prefs?.playlists,adopted.maps);
   adopted.state.prefs={...adopted.state.prefs};if(lists.lists.length)adopted.state.prefs.playlists=lists.lists;else delete adopted.state.prefs.playlists;
   const addedTrees=added.length,addedMoments=added.reduce((n,m)=>n+Object.keys(m.moments||{}).length,0);
   if(addedTrees>0||lists.added>0){
    let api=null;try{api=(await import('/v41/api.mjs')).createWorkspaceApi()}catch{}
    if(!api)throw Object.assign(new Error('put'),{stage:'put',status:0});
    const clientKey='v5-import-'+(crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
    let put=null;
    try{put=await api.put({state:adopted.state,expectedRevision:answer.revision,clientKey,expectedSubject:answer.subject})}catch{put=null}
    if(!put||!put.ok)throw Object.assign(new Error('put'),{stage:'put',status:put?.status??0,message:put?.message||'',code:put?.code||''});
   }
   let totalExtras=0,left=0,extras=null;
   const bundle=lib.readV5Bundle(parsed);
   const ready=lib.prepareExtrasImport(lib.remapV5Bundle(bundle,adopted.maps),adopted.state);
   const packed=lib.chunkExtrasPayloads(ready.trees);
   totalExtras=Object.keys(ready.trees).length+ready.invalid.length+packed.invalid.length;
   if(totalExtras>0){
    const posted=await lib.importExtrasChunks(packed.chunks,postExtras);
    extras=posted;left=Math.max(0,totalExtras-(posted.imported+posted.skipped));
   }
   try{await Store.load()}catch{}
   if(job!==imReadSeq||!im.open)return;
   imBusy=false;
   showImportResult({addedTrees,skippedTrees,addedMoments,totalExtras,extras,left,lists});
  }catch(error){
   if(job!==imReadSeq||!im.open)return;
   imBusy=false;imWorking.hidden=true;imFile.disabled=false;imCancel.disabled=false;
   imErr.textContent=importErrorText(error);
   imRun.disabled=false;imRun.textContent=T('md_imp_retry');
   try{imRun.focus({preventScroll:true})}catch{}
  }
 }
 imFile.addEventListener('change',async()=>{
  const f=imFile.files&&imFile.files[0];if(!f)return;
  const job=++imReadSeq;
  imDoc=null;imParsed=null;imPreview.hidden=true;imKeep.hidden=true;imErr.textContent='';imReadNote.textContent='';imResult.hidden=true;imResultText.replaceChildren();imWorking.hidden=true;imRun.textContent=T('md_imp_run');imRun.disabled=true;imActs.hidden=false;
  if(f.size>167772160){imErr.textContent=T('md_imp_too_big');return}
  imReadNote.textContent=T('md_imp_reading');
  let doc=null,parsed=null,trees=0,moments=0;
  try{
   parsed=JSON.parse(await f.text());
   const {lib,validateState}=await loadBackupTools();
   doc=lib.readBackupDocument(parsed);
   if(!doc)throw new Error('bad');
   const checked=validateState(doc);
   trees=checked.trees.length;
   moments=checked.trees.reduce((n,t)=>n+(Array.isArray(t.moments)?t.moments.length:0),0);
  }catch{
   if(job===imReadSeq&&im.open){imReadNote.textContent='';imErr.textContent=T('md_imp_bad');imDoc=null;imParsed=null}
   return
  }
  if(job!==imReadSeq||!im.open)return;
  imDoc=doc;imParsed=parsed;imReadNote.textContent='';
  imPreview.textContent=T('md_imp_preview',{trees,moments});imPreview.hidden=false;imKeep.hidden=!trees;
  if(!trees){imErr.textContent=T('md_imp_empty');imRun.disabled=true;return}
  imRun.disabled=false;try{imRun.focus({preventScroll:true})}catch{}
 });
 function openImport(opener){
  imOpenedBy=opener||document.activeElement;imReadSeq+=1;imBusy=false;imAfter='';
  resetImport();
  if(!im.open)im.showModal();
  try{imFile.focus({preventScroll:true})}catch{}
 }
 im.addEventListener('close',()=>{
  imReadSeq+=1;imBusy=false;
  const after=imAfter;imAfter='';const back=imOpenedBy;imOpenedBy=null;
  if(after){location.assign(after);return}
  if(back&&back.isConnected&&back.getClientRects().length)back.focus();
  else if(typeof Store==='object'&&Store.nick){const go=document.getElementById('meGo');if(go&&go.getClientRects().length)go.focus()}
 });
 // ---------- 내 메뉴의 '내 자료와 도움' ----------
 function menu(){
  const card=el('div','mnCard');
  const fb=button('mnLi','',()=>{if(typeof Mine==='object'&&Mine.on)Mine.shut();openFeedback(fb)});
  fb.id='mdFeedbackBtn';fb.dataset.md='feedback';fb.append(el('span','',T('md_feedback')),el('em'));
  const exp=button('mnLi','',()=>exportRecords(exp));
  exp.id='mdExport';exp.dataset.md='export';exp.append(el('span','',T('md_export')),el('em'));
  const imp=button('mnLi','',()=>{if(typeof Mine==='object'&&Mine.on)Mine.shut();openImport(imp)});
  imp.id='mdImport';imp.dataset.md='import';imp.append(el('span','',T('md_imp_open')),el('em'));
  const info=el('div','mdBlock'),infoNote=el('p','mdNote',T('md_export_note'));infoNote.id='mdExportNote';
  info.append(infoNote,el('p','mdNote mdWarn',T('md_export_missing')));
  card.append(fb,exp,imp,info);
  return [el('h3','mnG',T('md_title')),card]
 }
 // 탈퇴는 설정 맨 아래 줄이다. 약관은 [도움말]의 [약관과 정책]에 있다.
 function legal(){
  const card=el('div','mnCard'),text=el('span');
  const go=button('mnLi mnPlay','',()=>{if(typeof Mine==='object'&&Mine.on)Mine.shut();openWithdraw(go)});
  go.id='mdWithdrawGo';go.type='button';text.append(el('b','',T('md_wd_go')),el('small','',T('md_wd_note')));go.append(text,el('em'));
  card.append(go);return [card]
 }

 // ---------- 손님 첫 화면 아래 ----------
 function guestFooter(){
  const flow=document.getElementById('flow');if(!flow)return;
  const foot=el('footer','mdFoot');foot.id='myDataFoot';
  const fb=button('mdFootBtn',T('md_feedback'),()=>openFeedback(fb));
  const pr=el('a','mdFootLink',T('md_privacy'));pr.href=PRIVACY;pr.target='_blank';pr.rel='noopener';
  const te=el('a','mdFootLink',T('md_terms'));te.href=TERMS;te.target='_blank';te.rel='noopener';
  foot.append(fb,pr,te);flow.append(foot)
 }
 guestFooter();
 return {links:{terms:TERMS,privacy:PRIVACY},menu,legal,openFeedback,openPending,exportRecords,get open(){return d.open}}
})();
