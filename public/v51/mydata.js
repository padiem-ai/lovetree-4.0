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
 async function exportRecords(trigger){
  if(exporting)return;
  if(typeof Store!=='object'||!Store.nick){if(typeof LT.toast==='function')LT.toast(T('md_export_login'));return}
  exporting=true;const status=document.getElementById('mdExportNote');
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
   mountStop(ids.length>120);
   const loaded=await fetchOwnExtras(ids, fetch, {
    signal:{get aborted(){return stopExport}},
    onProgress({done,total,waiting}){
     const show=total>120||waiting;
     mountStop(show);
     if(status&&show)status.textContent=T('md_export_progress',{done,total});
    }
   });
   mountStop(false);
   const file=backupFileFromRead(read.state, loaded);
   if(!file){
    if(status)status.textContent=T('md_export_note');
    return;
   }
   if(fileContainsPrivateMemo(file)&&!window.confirm(T('md_export_private'))){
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
 function mountStop(show){
  const cur=document.getElementById('mdExportStop');
  if(!show){if(cur)cur.remove();return}
  if(cur)return;
  const stop=button('mdStop',T('md_export_stop'),()=>{stopExport=true});
  stop.id='mdExportStop';stop.type='button';
  const note=document.getElementById('mdExportNote');
  if(note)note.after(stop);
 }
 // ---------- 내 메뉴의 '내 자료와 도움' ----------
 function extLink(href,text,id){
  const a=el('a','mnLi');a.href=href;a.target='_blank';a.rel='noopener';a.id=id;
  a.append(el('span','',text),el('em'));return a
 }
 function menu(){
  const card=el('div','mnCard');
  const fb=button('mnLi','',()=>{if(typeof Mine==='object'&&Mine.on)Mine.shut();openFeedback(fb)});
  fb.id='mdFeedbackBtn';fb.dataset.md='feedback';fb.append(el('span','',T('md_feedback')),el('em'));
  const exp=button('mnLi','',()=>exportRecords(exp));
  exp.id='mdExport';exp.dataset.md='export';exp.append(el('span','',T('md_export')),el('em'));
  const info=el('div','mdBlock'),infoNote=el('p','mdNote',T('md_export_note'));infoNote.id='mdExportNote';
  info.append(infoNote,el('p','mdNote mdWarn',T('md_export_missing')));
  card.append(fb,exp,info);
  return [el('h3','mnG',T('md_title')),card]
 }
 // 약관과 탈퇴는 내 메뉴 맨 아래에 따로 선다.
 function legal(){
  const card=el('div','mnCard');card.append(extLink(PRIVACY,T('md_privacy'),'mdPrivacy'),extLink(TERMS,T('md_terms'),'mdTerms'));
  const wd=el('div','mnCard mdWithdraw');
  const lang=typeof Lang==='object'&&Lang.now?Lang.now:'ko';
  const link=el('a','mdWLink');link.id='mdWithdrawLink';link.href='/v41/?lang='+encodeURIComponent(lang)+'&account=1#settings/handle';link.textContent=T('md_withdraw_link');
  wd.append(el('p','mdNote',T('md_withdraw_note')),link);
  return [card,wd]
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
 return {menu,legal,openFeedback,exportRecords,get open(){return d.open}}
})();
