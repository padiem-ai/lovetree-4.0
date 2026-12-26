'use strict';
// 러브트리 5.1 — 내 권리: 제재 안내와 이의 신청 · AI 회원 반응 설정 · 안 보기로 한 것 목록.
// 4.1 이 쓰는 서버 길 그대로만 쓴다: /api/community/me/sanction, .../sanction/appeal, .../ai-reactions, .../viewer-hides.
const Rights=(()=>{
 const {el,button}=LT;
 const SANCTION='/api/community/me/sanction',APPEAL='/api/community/me/sanction/appeal',AI='/api/community/me/ai-reactions',HIDES='/api/community/me/viewer-hides';
 const KINDS=['warn','restrict_write','suspend','suspend_permanent','force_withdraw'];
 const SCREEN=['suspend','suspend_permanent','force_withdraw'];
 const KIND_LABEL={warn:T('rt_kind_warn'),restrict_write:T('rt_kind_restrict_write'),suspend:T('rt_kind_suspend'),suspend_permanent:T('rt_kind_suspend_permanent'),force_withdraw:T('rt_kind_force_withdraw')};
 const TITLE={warn:T('rt_title_warn'),restrict_write:T('rt_title_restrict_write'),suspend:T('rt_title_suspend'),suspend_permanent:T('rt_title_suspend_permanent'),force_withdraw:T('rt_title_force_withdraw')};
 const LEAD={suspend:T('rt_lead_suspend'),suspend_permanent:T('rt_lead_suspend_permanent')};
 const d=el('dialog');d.id='rightsDialog';d.className='rtDialog';d.setAttribute('aria-labelledby','rtTitle');document.body.append(d);
 let signalJob=null,signalHome=null,opener=null,viewJob=0,appealJob=0,checkSeq=0,autoStarted=false;
 let sanction=null,appealBusy=false,aiState={receiveAi:true,scope:'all'},aiBusy=false,hidesItems=[],hidesBusy=new Set(),closeAt=0,checkAt=0;
 const nativeClose=d.close.bind(d);
 d.close=function(){closeAt=performance.now();return nativeClose()};
 const langTag=()=>{try{return typeof Lang==='object'&&Lang.now?(Lang.now==='pt'?'pt-BR':Lang.now):'ko'}catch{return 'ko'}};
 function fmtDate(iso){
  const at=Date.parse(String(iso||''));if(!Number.isFinite(at))return '';
  try{return new Intl.DateTimeFormat(langTag(),{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(at))}catch{return new Date(at).toISOString().slice(0,16).replace('T',' ')}
 }
 function fmtWhen(at){
  const n=Number(at);if(!Number.isFinite(n))return '';
  try{return new Intl.DateTimeFormat(langTag(),{month:'long',day:'numeric'}).format(new Date(n))}catch{return ''}
 }
 async function request(path,opt={}){
  const method=opt.method||'GET',body=opt.body;
  try{
   const headers={accept:'application/json'};if(body!==undefined)headers['content-type']='application/json';
   const res=await fetch(path,{method,credentials:'same-origin',headers,...(body!==undefined?{body:JSON.stringify(body)}:{})});
   const data=await res.json().catch(()=>({}));
   return {ok:res.ok,status:res.status,code:data?.error?.code||'',data};
  }catch(error){return {ok:false,status:0,code:error?.name==='AbortError'?'timeout':'offline',data:null}}
 }
 function reasonOf(res,{generic,offline,auth,rate}){
  if(!res.status)return offline;
  if(res.status===401||res.status===403)return auth;
  if(res.status===429)return rate||generic;
  return generic
 }
 function head(title,closable=true){
  const hd=el('header','rtHead'),h=el('h2','',title);h.id='rtTitle';h.tabIndex=-1;hd.append(h);
  if(closable){const x=button('rtX','×',()=>d.close(),T('close'));x.innerHTML=icon('close');hd.append(x)}
  return hd
 }
 function showPanel(view,{mode='dialog',children=[],focus=true,focusEl=null}={}){
  d.dataset.view=view||'';d.dataset.mode=mode;d.replaceChildren(...children);
  if(!d.open)d.showModal();
  if(focus){const target=focusEl||d.querySelector('#rtTitle');if(target)try{target.focus({preventScroll:true})}catch{}}
 }
 function showLoading(title){
  showPanel('sanction',{children:[head(title,true),el('p','rtNote',T('loadingDots'))]})
 }
 function showMessage(title,msg){
  const acts=el('div','rtActions'),cl=button('rtBtn',T('close'),()=>d.close());cl.id='rtClose';acts.append(cl);
  showPanel('sanction',{children:[head(title,true),el('p','rtNote',msg),acts]})
 }
 d.addEventListener('cancel',e=>{if(d.dataset.mode==='screen'){e.preventDefault();return}closeAt=performance.now()});
 d.addEventListener('click',e=>{if(e.target===d&&d.dataset.mode!=='screen')d.close()});
 d.addEventListener('close',()=>{
  // 닫힌 바로 그 틈에 새 안내가 다시 열렸거나 새 확인이 시작됐으면(close 사건이 늦게 온 것) 새 창의 상태를 지우지 않는다.
  if(d.open)return;
  if(checkAt>closeAt){appealBusy=false;aiBusy=false;d.dataset.view='';d.dataset.mode='';return}
  viewJob++;appealJob++;appealBusy=false;aiBusy=false;checkSeq++;
  d.dataset.view='';d.dataset.mode='';
  const back=opener,home=signalHome;opener=signalHome=null;
  if(home&&!back){Reach.back(home,true);return}      // #3063 묶음 3: 거절 안내는 누르던 자리로
  if(back&&back.isConnected&&back.getClientRects().length)back.focus();
  else if(typeof Store==='object'&&Store.nick&&!(Reach.now()!==document.body&&Reach.seen(Reach.now()))){const go=document.getElementById('meGo');if(go&&go.getClientRects().length)go.focus()}
 });

 // ---------- 제재 안내와 이의 신청 ----------
 function sanctionRows(kind,reason,s){
  const until=iso=>{const t=fmtDate(iso);return t?T('rt_until_date',{date:t}):T('rt_until_permanent')};
  if(kind==='warn')return [
   {key:'what',label:T('rt_label_what'),value:T('rt_warn_no_block')},
   {key:'why',label:T('rt_label_why'),value:reason}
  ];
  if(kind==='restrict_write')return [
   {key:'what',label:T('rt_label_what'),value:T('rt_restrict_blocked')},
   {key:'why',label:T('rt_label_why'),value:reason},
   {key:'until',label:T('rt_label_until'),value:until(s.endsAt)},
   {key:'allowed',label:T('rt_label_allowed'),value:T('rt_restrict_allowed')}
  ];
  const blocked=kind==='force_withdraw'?T('rt_blocked_force_withdraw'):kind==='suspend'?T('rt_blocked_suspend'):T('rt_blocked_suspend_permanent');
  const untilValue=kind==='force_withdraw'
   ?(fmtDate(s.retainedUntil)?T('rt_until_retained',{date:fmtDate(s.retainedUntil)}):T('rt_until_permanent'))
   :kind==='suspend'?until(s.endsAt):T('rt_until_permanent');
  return [
   {key:'what',label:T('rt_label_what'),value:blocked},
   {key:'why',label:T('rt_label_why'),value:reason},
   {key:'until',label:T('rt_label_until'),value:untilValue}
  ]
 }
 function sanctionModel(s){
  if(!s||typeof s!=='object'||!KINDS.includes(String(s.kind||'')))return null;
  const kind=String(s.kind),reason=String(s.reason||'').trim()||T('rt_no_reason');
  const mode=SCREEN.includes(kind)?'screen':kind==='warn'?'warn':'restrict';
  const lead=kind==='force_withdraw'?T('rt_lead_force_withdraw',{date:fmtDate(s.retainedUntil)||T('rt_until_permanent')}):(LEAD[kind]||'');
  const appeal=s.appeal&&typeof s.appeal==='object'?s.appeal:null;
  let appealState='none',appealText='';
  if(appeal){
   if(appeal.status==='accepted'){appealState='accepted';appealText=T('rt_appeal_state_accepted')}
   else if(appeal.status==='rejected'){
    appealState='rejected';
    const why=[...String(appeal.decisionReason||'').trim()].slice(0,80).join('');
    appealText=why?T('rt_appeal_state_rejected_reason',{reason:why}):T('rt_appeal_state_rejected')
   }else{appealState='open';appealText=T('rt_appeal_state_open')}
  }
  return {id:Number(s.id)||0,kind,kindLabel:KIND_LABEL[kind],mode,title:TITLE[kind],lead,rows:sanctionRows(kind,reason,s),appealState,appealText,canAppeal:!appeal&&s.canAppeal===true}
 }
 function paintSanction(s,opt={}){
  const model=sanctionModel(s);if(!model)return;
  const hd=head(model.title,model.mode!=='screen');const kindTag=el('span','rtKind',model.kindLabel);hd.insertBefore(kindTag,hd.firstChild);
  const nodes=[hd];
  if(model.lead)nodes.push(el('p','rtLead',model.lead));
  const dl=el('dl','rtRows');
  for(const row of model.rows){const r=el('div','rtRow');r.dataset.row=row.key;r.append(el('dt','',row.label),el('dd','',row.value));dl.append(r)}
  nodes.push(dl);
  if(opt.notice){const n=el('p','rtErr',opt.notice);n.id='rtAppealErr';n.setAttribute('role','alert');nodes.push(n)}
  if(model.appealText){const p=el('p','rtAppealState',model.appealText);p.id='rtAppealState';p.setAttribute('role','status');p.dataset.appealState=model.appealState;nodes.push(p)}
  let ta=null;
  if(model.canAppeal){
   const sec=el('section','rtAppeal');sec.append(el('h3','',T('rt_appeal_title')),el('p','rtNote',T('rt_appeal_help')));
   const lab=el('label','rtField');ta=el('textarea');ta.id='rtAppealBody';ta.maxLength=1000;ta.rows=4;ta.placeholder=T('rt_appeal_placeholder');
   lab.append(el('span','',T('rt_appeal_label')),ta);
   const countRow=el('p','rtCount'),cnt=el('span','','0');cnt.id='rtAppealCount';countRow.append(cnt,el('span','',T('rt_appeal_count')));
   const err=el('p','rtErr');err.id='rtAppealErr';err.setAttribute('role','alert');
   ta.addEventListener('input',()=>{cnt.textContent=String(ta.value.length)});
   // 한글 조합 중 Enter 로 보내지 않는다(글 칸 Enter 는 줄바꿈).
   ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229))e.stopPropagation()});
   sec.append(lab,countRow,err);nodes.push(sec)
  }
  const acts=el('div','rtActions');
  if(model.mode==='screen'){
   const lo=button('rtBtn',T('logout'),async()=>{try{if(!await Store.out())return}catch{}try{d.close()}catch{}try{location.assign('/v51/')}catch{}});lo.id='rtLogout';acts.append(lo)
  }else{
   const cl=button('rtBtn',T('close'),()=>d.close());cl.id='rtClose';acts.append(cl)
  }
  if(model.canAppeal){const send=button('rtBtn primary',T('rt_appeal_submit'),()=>sendAppeal());send.id='rtAppealSend';acts.append(send)}
  nodes.push(acts);
  showPanel('sanction',{mode:model.mode,children:nodes,focus:false});
  if((opt.focus==='appeal'||opt.focus==='state')&&ta){ta.focus()}
  else if(opt.focus==='state'){const st=d.querySelector('#rtAppealState');if(st){st.tabIndex=-1;st.focus({preventScroll:true})}else{const h=d.querySelector('#rtTitle');if(h)h.focus({preventScroll:true})}}
  else{const h=d.querySelector('#rtTitle');if(h)h.focus({preventScroll:true})}
 }
 async function sendAppeal(){
  if(appealBusy||!sanction)return;
  const ta=d.querySelector('#rtAppealBody'),err=d.querySelector('#rtAppealErr'),btn=d.querySelector('#rtAppealSend');
  if(!ta||!btn)return;
  const text=ta.value.trim().slice(0,1000);
  if(!text){if(err)err.textContent=T('rt_appeal_empty');ta.focus();return}
  appealBusy=true;const job=++appealJob;
  btn.disabled=true;btn.textContent=T('rt_appeal_sending');if(err)err.textContent='';
  const res=await request(APPEAL,{method:'POST',body:{body:text,sanctionId:sanction.id}});
  if(job!==appealJob)return;
  appealBusy=false;
  if(res.ok&&res.status===201){
   sanction={...sanction,canAppeal:false,appeal:{...((sanction.appeal&&typeof sanction.appeal==='object')?sanction.appeal:{}),status:'open',createdAt:res.data?.appeal?.createdAt||null}};
   paintSanction(sanction,{focus:'state'});
   if(typeof LT.toast==='function')LT.toast(T('rt_appeal_sent'));
   return
  }
  if(res.status===409&&res.code==='appeal_exists'){
   const got=await request(SANCTION);if(job!==appealJob)return;
   const latest=got.ok&&got.data&&typeof got.data.sanction==='object'?got.data.sanction:null;
   sanction=latest||{...sanction,canAppeal:false,appeal:{status:'open'}};
   paintSanction(sanction,{notice:T('rt_appeal_exists')});
   return
  }
  if(res.status===409&&res.code==='sanction_changed'){
   if(err)err.textContent=T('rt_appeal_changed');
   const got=await request(SANCTION);if(job!==appealJob)return;
   const latest=got.ok&&got.data&&typeof got.data.sanction==='object'?got.data.sanction:null;
   if(latest&&sanctionModel(latest)){sanction=latest;paintSanction(latest,{notice:T('rt_appeal_changed')})}
   else if(btn){btn.disabled=false;btn.textContent=T('rt_appeal_submit')}
   return
  }
  if(btn){btn.disabled=false;btn.textContent=T('rt_appeal_submit')}
  if(err)err.textContent=reasonOf(res,{generic:T('rt_appeal_failed'),offline:T('rt_appeal_offline'),auth:T('rt_appeal_auth'),rate:T('rt_appeal_rate')});
  ta.focus()
 }
 const likelyMember=()=>typeof Store==='object'&&(!!Store.nick||/(?:^|;\s*)__Host-lovetree-shared=1(?:;|$)/.test(document.cookie));
 async function checkSanction({auto=false,force=false}={}){
  if(!likelyMember())return null;
  checkAt=performance.now();
  const seq=++checkSeq;
  if(!d.open){const home=auto?Reach.mark(()=>document.getElementById('meGo')):null;signalHome=home?.from?home:null}      // 저절로 뜨는 안내가 닫히면 있던 자리로
  if(!auto)showLoading(T('rt_menu_sanction'));
  const res=await request(SANCTION);
  if(seq!==checkSeq)return null;
  if(!res.ok){if(!auto)showMessage(T('rt_menu_sanction'),T('rt_sanction_load_fail'));return null}
  const s=res.data&&typeof res.data.sanction==='object'?res.data.sanction:null;
  if(!s||!sanctionModel(s)){sanction=null;if(!auto)showMessage(T('rt_menu_sanction'),T('rt_sanction_no'));return null}
  if(auto&&d.open&&d.dataset.view&&d.dataset.view!=='sanction')return null;
  sanction=s;paintSanction(s,{focus:force?'appeal':'title'});
  return s
 }
 // #3063 쓰기 거절 신호(server-api http · safe.js send) — 한 거절에 안내 창은 하나만 연다.
 // 이미 다른 창을 보고 있거나 제재 안내를 재는 중이면 그대로 둔다(쓰던 글도 지우지 않는다).
 function onSanctionSignal(){
  if(!likelyMember()||signalJob||d.open)return;
  signalJob=checkSanction({auto:true}).catch(()=>null).finally(()=>{signalJob=null});
 }
 addEventListener('lovetree:sanction',onSanctionSignal);

 // ---------- AI 회원의 반응 ----------
 function paintAi(opt={}){
  const hd=head(T('rt_ai_title'),true);
  const note=el('p','rtNote',T('rt_ai_desc'));
  const card=el('div','rtCard rtAiCard');
  const row=el('div','rtRowLine');const lab=el('div','rtLabel');lab.append(el('b','',T('rt_ai_label')));
  const sw=button('rtSwitch',aiState.receiveAi?T('rt_ai_on'):T('rt_ai_off'),()=>toggleAi());sw.id='rtAiSwitch';sw.setAttribute('role','switch');sw.setAttribute('aria-checked',String(aiState.receiveAi));sw.disabled=aiBusy;
  row.append(lab,sw);card.append(row);
  const scopeBox=el('div','rtScope');scopeBox.id='rtAiScope';scopeBox.hidden=!aiState.receiveAi;
  scopeBox.append(el('p','rtScopeLabel',T('rt_ai_scope')));
  const seg=el('div','rtSeg');seg.setAttribute('role','radiogroup');seg.setAttribute('aria-label',T('rt_ai_scope'));
  for(const [scope,labelKey] of [['all','rt_ai_scope_all'],['no_comments','rt_ai_scope_no_comments']]){
   const b=button('',T(labelKey),()=>chooseScope(scope));b.setAttribute('role','radio');b.setAttribute('aria-checked',String(aiState.scope===scope));b.dataset.scope=scope;b.disabled=aiBusy;seg.append(b)
  }
  scopeBox.append(seg,el('p','rtNote rtTiny',T('rt_ai_scope_desc')));
  card.append(scopeBox);
  const err=el('p','rtErr');err.id='rtAiErr';err.setAttribute('role','alert');if(opt.err)err.textContent=opt.err;
  const acts=el('div','rtActions');acts.append(button('rtBtn',T('close'),()=>d.close()));
  showPanel('ai',{children:[hd,note,card,err,acts]})
 }
 async function openAi(){
  if(!likelyMember())return;
  viewJob++;const job=viewJob;
  showPanel('ai',{children:[head(T('rt_ai_title'),true),el('p','rtNote',T('loadingDots'))]});
  const res=await request(AI);
  if(job!==viewJob||!d.open)return;
  if(!res.ok){showPanel('ai',{children:[head(T('rt_ai_title'),true),el('p','rtNote',T('rt_ai_load_fail')),(()=>{const a=el('div','rtActions');a.append(button('rtBtn',T('close'),()=>d.close()));return a})()]});return}
  aiState={receiveAi:res.data?.receiveAi!==false,scope:res.data?.scope==='no_comments'?'no_comments':'all'};
  paintAi()
 }
 async function saveAi(patch,body){
  if(aiBusy)return;
  const prev={...aiState},job=viewJob;
  aiState={...aiState,...patch};aiBusy=true;paintAi();
  const res=await request(AI,{method:'PUT',body});
  if(job!==viewJob||!d.open)return;
  aiBusy=false;
  if(res.ok){
   aiState={receiveAi:res.data?.receiveAi!==false,scope:res.data?.scope==='no_comments'?'no_comments':'all'};
   paintAi();
   if(typeof LT.toast==='function')LT.toast(T('settingsSaved'));
   return
  }
  aiState=prev;
  paintAi({err:reasonOf(res,{generic:T('rt_ai_changed'),offline:T('rt_ai_offline'),auth:T('rt_ai_auth')})})
 }
 function toggleAi(){if(!aiBusy)void saveAi({receiveAi:!aiState.receiveAi},{receiveAi:!aiState.receiveAi})}
 function chooseScope(scope){
  if(aiBusy||!['all','no_comments'].includes(scope)||scope===aiState.scope)return;
  void saveAi({scope},{scope})
 }

 // ---------- 안 보기로 한 것 ----------
 function paintHides(opt={}){
  const nodes=[head(T('rt_hides_title'),true),el('p','rtNote',T('rt_hides_note'))];
  if(opt.notice){const n=el('p','rtOk',opt.notice);n.id='rtHidesNotice';n.setAttribute('role','status');nodes.push(n)}
  if(opt.err){const e=el('p','rtErr',opt.err);e.id='rtHidesErr';e.setAttribute('role','alert');nodes.push(e)}
  for(const [kind,labelKey] of [['tree','rt_hides_tree'],['moment','rt_hides_moment'],['comment','rt_hides_comment'],['owner','rt_hides_owner']]){
   const rows=hidesItems.filter(r=>r&&r.kind===kind&&typeof r.id==='string'&&r.id);
   const sec=el('section','rtGroup');sec.dataset.kind=kind;
   const h3=el('h3');h3.append(el('span','',T(labelKey)),el('small','',String(rows.length)));sec.append(h3);
   if(!rows.length)sec.append(el('p','rtEmpty',T('rt_hides_empty_group')));
   else{
    const ul=el('ul','rtHideList');
    for(const row of rows){
     const key=kind+'/'+row.id,li=el('li','rtHideRow');li.dataset.kind=kind;li.dataset.id=row.id;
     const info=el('span','rtHideInfo');
     const title=kind==='owner'?'@'+row.id:(String(row.title||'').trim()||T('rt_hides_untitled'));
     info.append(el('b','',title));
     const when=fmtWhen(row.at);if(when)info.append(el('small','',T('rt_hides_when',{when})));
     const label=kind==='owner'?title:(title);
     const btn=button('rtBtn small',T('rt_hides_show'),()=>unhide(row,btn));btn.disabled=hidesBusy.has(key);btn.dataset.hideShow=key;
     btn.setAttribute('aria-label',T('rt_hides_show_aria',{label}));
     li.append(info,btn);ul.append(li)
    }
    sec.append(ul)
   }
   nodes.push(sec)
  }
  const acts=el('div','rtActions');acts.append(button('rtBtn',T('close'),()=>d.close()));nodes.push(acts);
  showPanel('hides',{children:nodes})
 }
 async function openHides(){
  if(!likelyMember())return;
  viewJob++;const job=viewJob;hidesBusy=new Set();
  showPanel('hides',{children:[head(T('rt_hides_title'),true),el('p','rtNote',T('loadingDots'))]});
  const res=await request(HIDES);
  if(job!==viewJob||!d.open)return;
  if(!res.ok){showPanel('hides',{children:[head(T('rt_hides_title'),true),el('p','rtNote',T('rt_hides_load_fail')),(()=>{const a=el('div','rtActions');a.append(button('rtBtn',T('close'),()=>d.close()));return a})()]});return}
  hidesItems=Array.isArray(res.data?.items)?res.data.items.filter(x=>x&&['tree','moment','comment','owner'].includes(x.kind)&&typeof x.id==='string'&&x.id):[];
  paintHides()
 }
 async function unhide(row,btn){
  const key=row.kind+'/'+row.id;if(hidesBusy.has(key))return;
  hidesBusy.add(key);const job=viewJob;
  // 낙관적 제거 없이 먼저 버튼만 잠근다 — 실패하면 줄이 그대로 남는다.
  if(btn)btn.disabled=true;
  const res=await request(HIDES+'/'+encodeURIComponent(row.kind)+'/'+encodeURIComponent(row.id),{method:'DELETE'});
  hidesBusy.delete(key);
  if(job!==viewJob||!d.open)return;
  if(res.ok){
   hidesItems=hidesItems.filter(x=>!(x.kind===row.kind&&x.id===row.id));
   if(typeof Safe==='object'&&typeof Safe.forgetHidden==='function')Safe.forgetHidden(row.kind,row.id);
   paintHides({notice:T('rt_hides_shown')});
   if(typeof LT.toast==='function')LT.toast(T('rt_hides_shown'));
   return
  }
  paintHides({err:reasonOf(res,{generic:T('rt_hides_failed'),offline:T('rt_hides_offline'),auth:T('rt_hides_auth')})})
 }

 // ---------- 메뉴와 시작 ----------
 function fromMenu(open){
  const op=document.activeElement;
  if(typeof Mine==='object'&&Mine.on)Mine.shut();
  opener=op&&op.id?op:document.getElementById('meGo');
  open()
 }
 function menu(){
  const card=el('div','mnCard');
  const lo=button('mnLi','',()=>fromMenu(()=>{viewJob++;const job=viewJob;checkSanction({auto:false}).catch(()=>{if(job===viewJob&&d.open)showMessage(T('rt_menu_sanction'),T('rt_sanction_load_fail'))})}));
  lo.id='rtMenuSanction';lo.dataset.rt='sanction';lo.append(el('span','',T('rt_menu_sanction')),el('em'));
  const ai=button('mnLi','',()=>fromMenu(()=>void openAi()));ai.id='rtMenuAi';ai.dataset.rt='ai';ai.append(el('span','',T('rt_menu_ai')),el('em'));
  const hi=button('mnLi','',()=>fromMenu(()=>void openHides()));hi.id='rtMenuHides';hi.dataset.rt='hides';hi.append(el('span','',T('rt_menu_hides')),el('em'));
  card.append(lo,ai,hi);
  return [el('h3','mnG',T('rt_title')),card]
 }
 function boot(){
  if(autoStarted)return;autoStarted=true;
  if(!likelyMember())return;
  // force_withdraw 는 다른 API 가 막혀 Store.nick 이 비어도 쿠키 표시로 회원임을 알아 이 길만 부른다.
  void checkSanction({auto:true}).catch(()=>{})
 }
 function waitUp(){
  if(document.documentElement.classList.contains('up')){setTimeout(boot,0);return}
  setTimeout(waitUp,80)
 }
 setTimeout(waitUp,0);
 return {menu,checkSanction,openAi,openHides,get open(){return d.open}};
})();
