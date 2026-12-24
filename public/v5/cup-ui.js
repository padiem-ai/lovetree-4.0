'use strict';
// #3021 6번: 러브트리 5(3판) 취향 월드컵 작품 — 만들기·하기·목록 화면.
// 서버 층(#3030: /api/v5/cups·/plays)을 그대로 쓴다. 새 표 없음. 문구는 모두 T() 사전 열쇠만 쓴다.
// · 목록: 공개(분야별)·내 월드컵. 수는 서버가 센 실제 참여 기록만 보여 준다(지어낸 수 없음).
// · 만들기: 제목·주제·분야·후보 4~64개(내 트리 순간 또는 영상 링크+구간)·공개 범위(기본 나만 보기). 공개로 올릴 때 공개 아이디가 없으면 먼저 만든다.
// · 하기: 대진표(후보 순서 그대로)로 둘 중 하나 고르기 → 우승 → 결과. 영상 구간은 재생기로 재생한다. 원본 대진은 바뀌지 않는다.
// #3045: 내 월드컵은 공개 범위 바꾸기·고치기·지우기(확인 창)가 가능하다. 링크 후보는 이름(선택)을 받고, 비면 영상 제목을 채운다.
const CupUi=(()=>{
 const h=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const T=(k,v)=>typeof globalThis.T==='function'?globalThis.T(k,v):String(k);
 const pp=s=>String(Math.max(0,Math.floor(Number(s)||0))).padStart(2,'0');
 const fmt=s=>Math.floor(Math.max(0,Number(s)||0)/60)+':'+pp(Math.max(0,Number(s)||0)%60);
 const FIELDS=['all','person','music','work','game','learn','life','etc'];
 const fieldText=k=>({all:T('cupFieldAll'),person:T('cupFieldPerson'),music:T('cupFieldMusic'),work:T('cupFieldWork'),game:T('cupFieldGame'),learn:T('cupFieldLearn'),life:T('cupFieldLife'),etc:T('cupFieldEtc')})[k]||T('cupFieldEtc');
 const visText=k=>({private:T('cupVisPrivate'),link:T('cupVisLink'),public:T('cupVisPublic')})[k]||T('cupVisPrivate');
 function videoIdOf(value){
  const s=String(value||'').trim();
  if(!s)return '';
  try{
   if(/^[A-Za-z0-9_-]{6,20}$/.test(s))return s;
   const u=new URL(/^https?:\/\//i.test(s)?s:'https://'+s);
   const host=u.hostname.replace(/^www\./,'');
   if(host==='youtu.be')return (u.pathname.split('/')[1]||'').slice(0,20);
   if(host==='youtube.com'||host==='m.youtube.com'||host==='youtube-nocookie.com'){
    if(u.pathname==='/watch')return (u.searchParams.get('v')||'').slice(0,20);
    const parts=u.pathname.split('/').filter(Boolean);
    if(parts[0]==='shorts'||parts[0]==='embed'||parts[0]==='live')return String(parts[1]||'').slice(0,20);
   }
  }catch{}
  return '';
 }
 const rangeText=c=>Number(c.end)>Number(c.start)?T('cupClipRange',{a:fmt(c.start),b:fmt(c.end)}):fmt(c.start);
 const state={view:'list',tab:'public',field:'all',cup:null,cups:null,form:null,play:null,result:null,busy:false,extra:null};
 let box=null,headEl=null,bodyEl=null,film=null,playToken=0;

 function ensure(){
  if(box)return;
  box=document.createElement('dialog');box.id='cupBox';box.className='cupBox';box.setAttribute('aria-labelledby','cupHeadTitle');
  box.innerHTML='<button type="button" class="cupX" id="cupCloseX" aria-label="'+h(T('close'))+'">×</button><div class="cupHead" id="cupHead"></div><div class="cupBody" id="cupBody"></div>';
  document.body.append(box);
  headEl=box.querySelector('#cupHead');bodyEl=box.querySelector('#cupBody');
  box.querySelector('#cupCloseX').onclick=()=>close();
  box.addEventListener('close',()=>stopFilm());
 }
 function openBox(){ensure();if(!box.open)box.showModal();}
 function close(){stopFilm();state.form=null;if(box&&box.open)box.close();}
 function stopFilm(){playToken++;try{film?.drop?.()}catch{}film=null;}
 function frame(head,body){headEl.innerHTML=head;bodyEl.innerHTML=body||'';}
 function errText(e){const c=e&&String(e.message||'');if(c==='401')return T('logIn');return (e&&e.detail&&e.detail.message)||T('pleaseTryAgain');}

 // ---------- 목록 ----------
 async function openList(opts={}){
  ensure();state.view='list';state.cup=null;state.result=null;
  if(opts.tab)state.tab=opts.tab;
  if(opts.field)state.field=opts.field;
  openBox();await renderList();
 }
 async function renderList(){
  stopFilm();
  const tab=state.tab==='mine'?'mine':'public',field=tab==='public'&&FIELDS.includes(state.field)?state.field:'all';
  frame('<h2 id="cupHeadTitle">'+h(T('cupBrowseTitle'))+'</h2>'
   +'<div class="cupSeg" role="group" aria-label="'+h(T('cupBrowseTitle'))+'"><button type="button" id="cupTabPublic" aria-pressed="'+(tab==='public')+'">'+h(T('cupPublicTab'))+'</button><button type="button" id="cupTabMine" aria-pressed="'+(tab==='mine')+'">'+h(T('cupMineTab'))+'</button></div>',
   (tab==='public'?'<div class="cupFields" role="group" aria-label="'+h(T('cupField'))+'">'+FIELDS.map(f=>'<button type="button" class="cupFieldChip" data-field="'+f+'" aria-pressed="'+(field===f)+'">'+h(fieldText(f))+'</button>').join('')+'</div>':'')
   +'<p class="cupNote" id="cupListNote" role="status"></p><div id="cupList" class="cupList"></div>'
   +'<div class="cupFoot"><button type="button" class="cupBtn" id="cupNew">'+h(T('cupCreate'))+'</button><button type="button" class="cupBtn plain" id="cupDone">'+h(T('close'))+'</button></div>');
  headEl.querySelector('#cupTabPublic').onclick=()=>{state.tab='public';void renderList()};
  headEl.querySelector('#cupTabMine').onclick=()=>{state.tab='mine';void renderList()};
  bodyEl.querySelectorAll('.cupFieldChip').forEach(b=>b.onclick=()=>{state.field=b.dataset.field;void renderList()});
  const note=t=>{const n=bodyEl.querySelector('#cupListNote');if(n)n.textContent=t||''};
  bodyEl.querySelector('#cupNew').onclick=()=>openCreate();
  bodyEl.querySelector('#cupDone').onclick=()=>close();
  let cups=null,failed=false;
  try{ cups=await account.cupList(tab==='mine'?{scope:'mine'}:(field==='all'?{}:{field})); }
  catch(e){failed=true;note(errText(e));}
  const list=bodyEl.querySelector('#cupList');if(!list)return;
  if(failed){
   // #3063 처음부터 못 불러왔으면 빈 목록 문구 대신 다시 시도 안내를 남긴다.
   list.innerHTML='<p class="cupEmpty" role="status" style="display:flex;flex-direction:column;align-items:center;gap:10px"><span>'+h(T('listLoadFailed'))+'</span><button type="button" class="cupBtn" id="cupListRetry">'+h(T('loadFailedRetry'))+'</button></p>';
   const r=list.querySelector('#cupListRetry');if(r)r.onclick=()=>void renderList();
   return
  }
  state.cups=Array.isArray(cups)?cups:[];
  if(!cups.length){list.innerHTML='<p class="cupEmpty">'+h(tab==='mine'?T('cupEmptyMine'):T('cupEmptyPublic'))+'</p>';return}
  list.innerHTML=cups.map(c=>{
   const copyable=c.visibility==='public'||c.visibility==='link';
   const ai=c.aiTester===true?'<em class="cupAi">'+h(T('cupAiBadge'))+'</em>':'';
   return '<div class="cupCardRow"><button type="button" class="cupCard" data-cup="'+h(c.cupId)+'">'
    +'<span class="cupCardTop"><b>'+h(c.title)+'</b>'+(c.recommended===true?'<em class="cupRec">'+h(T('cupRecommended'))+'</em>':'')+ai+'</span>'
    +(c.topic?'<span class="cupTopic">'+h(c.topic)+'</span>':'')
    +'<span class="cupMeta">'+h(fieldText(c.field))+' · '+h(T('cupPlaysN',{n:Number(c.counts&&c.counts.plays)||0}))+(c.owner&&c.owner.handle?' · @'+h(c.owner.handle):'')+(tab==='mine'?' · '+h(visText(c.visibility)):'')+'</span>'
    +'</button>'
    +(tab==='mine'?'<div class="cupCardActs">'
     +'<select class="cupCardVis" data-vis="'+h(c.cupId)+'" aria-label="'+h(T('cupVisibility'))+'">'+['private','link','public'].map(k=>'<option value="'+k+'"'+(c.visibility===k?' selected':'')+'>'+h(visText(k))+'</option>').join('')+'</select>'
     +'<button type="button" class="cupActBtn" data-visapply="'+h(c.cupId)+'">'+h(T('cupVisChange'))+'</button>'
     +'<button type="button" class="cupActBtn" data-edit="'+h(c.cupId)+'">'+h(T('cupEdit'))+'</button>'
     +'<button type="button" class="cupActBtn" data-delete="'+h(c.cupId)+'">'+h(T('cupDelete'))+'</button>'
     +(copyable?'<button type="button" class="cupActBtn" data-copy="'+h(c.cupId)+'">'+h(T('cupCopyLink'))+'</button>':'')
     +'</div>':'')
    +'</div>';
  }).join('');
  list.querySelectorAll('[data-cup]').forEach(b=>b.onclick=()=>void openPlay(b.dataset.cup));
  list.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>copyLink(b.dataset.copy));
  list.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const c=(state.cups||[]).find(x=>x.cupId===b.dataset.edit);if(c)openCreate(c)});
  list.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{const c=(state.cups||[]).find(x=>x.cupId===b.dataset.delete);if(c)renderDeleteAsk(c)});
  list.querySelectorAll('[data-visapply]').forEach(b=>b.onclick=()=>{const id=b.dataset.visapply,row=b.closest('.cupCardActs'),sel=row&&row.querySelector('.cupCardVis');const c=(state.cups||[]).find(x=>x.cupId===id);if(c&&sel)void changeVisibility(c,sel.value)});
 }
 function copyLink(cupId){
  if(!cupId)return;
  const url=location.origin+'/v5/?cup='+encodeURIComponent(cupId);
  if(typeof LT!=='undefined'&&LT.copy)LT.copy(url);else try{navigator.clipboard.writeText(url)}catch{}
 }

 // ---------- 공개 범위 바꾸기 · 지우기 ----------
 async function changeVisibility(cup,next){
  const target=['private','link','public'].includes(next)?next:'private';
  if(!cup||cup.visibility===target)return;
  if(target==='public'){
   const info=await account.handleInfo().catch(()=>null);
   if(!info||!info.handle){ renderHandle(async()=>{await applyVisibility(cup,'public')},()=>{ if(state.view==='intro'&&state.cup)renderIntro(); else void renderList(); }); return; }
  }
  await applyVisibility(cup,target);
 }
 async function applyVisibility(cup,next){
  try{
   const saved=await account.cupUpdate(cup.cupId,{visibility:next});
   LT.toast(T('cupVisChanged'));
   if(state.cup&&state.cup.cupId===cup.cupId)state.cup=saved||{...state.cup,visibility:next};
   if(state.view==='intro'&&state.cup)renderIntro();
   else if(state.view==='list')await renderList();
  }catch(e){LT.toast(errText(e));}
 }
 function renderDeleteAsk(cup){
  stopFilm();
  frame('<h2 id="cupHeadTitle">'+h(T('cupDelete'))+'</h2>',
   '<p class="cupNote">'+h(T('cupDeleteAsk'))+'</p><p class="cupTopicBig">'+h(cup.title||'')+'</p>'
   +'<div class="cupFoot"><button type="button" class="cupBtn main" id="cupDeleteYes">'+h(T('cupDelete'))+'</button><button type="button" class="cupBtn plain" id="cupDeleteNo">'+h(T('cupCancel'))+'</button></div>');
  bodyEl.querySelector('#cupDeleteYes').onclick=async()=>{
   try{await account.cupRemove(cup.cupId);LT.toast(T('cupDeleted'));state.cup=null;await openList({tab:'mine'});}
   catch(e){LT.toast(errText(e));}
  };
  bodyEl.querySelector('#cupDeleteNo').onclick=()=>{if(state.view==='intro'&&state.cup)renderIntro();else void renderList();};
 }

 // ---------- 하나 보기(소개) ----------
 async function openPlay(idOrCup){
  ensure();state.view='intro';state.result=null;state.play=null;
  let cup=typeof idOrCup==='string'?null:idOrCup,z=String(typeof idOrCup==='string'?idOrCup:(idOrCup&&idOrCup.cupId)||'');
  openBox();
  if(!cup){try{cup=await account.cupRead(z)}catch{}}
  if(!cup){frame('<h2 id="cupHeadTitle">'+h(T('cupBrowseTitle'))+'</h2>','<p class="cupNote" role="status">'+h(T('cupNotFound'))+'</p><div class="cupFoot"><button type="button" class="cupBtn" id="cupDone">'+h(T('close'))+'</button></div>');bindSimpleClose();return}
  state.cup=cup;state.extra=null;
  renderIntro();
 }
 function bindSimpleClose(){const d=bodyEl.querySelector('#cupDone');if(d)d.onclick=()=>close();}
 function renderIntro(){
  const c=state.cup;if(!c)return;
  const mine=c.mine===true;
  const copyable=c.visibility==='public'||c.visibility==='link';
  const who=c.owner&&c.owner.handle;
  const ai=c.aiTester===true?'<em class="cupAi">'+h(T('cupAiBadge'))+'</em>':'';
  frame('<h2 id="cupHeadTitle">'+h(c.title)+'</h2>'
   +'<div class="cupBadges">'+(c.recommended===true?'<em class="cupRec">'+h(T('cupRecommended'))+'</em>':'')+ai+'<span class="cupFieldTag">'+h(fieldText(c.field))+'</span></div>',
   (c.topic?'<p class="cupTopicBig">'+h(c.topic)+'</p>':'')
   +(who?'<p class="cupOwner">'+h(T('cupOwner'))+' @'+h(who)+'</p>':'')
   +'<p class="cupMeta">'+h(T('cupIntroCount',{n:(c.candidates||[]).length}))+' · '+h(T('cupPlaysN',{n:Number(c.counts&&c.counts.plays)||0}))+'</p>'
   +(mine?'<div class="cupManage">'
    +'<div class="cupVisRow"><label for="cupVisSel">'+h(T('cupVisibility'))+'</label><select id="cupVisSel">'+['private','link','public'].map(k=>'<option value="'+k+'"'+(c.visibility===k?' selected':'')+'>'+h(visText(k))+'</option>').join('')+'</select><button type="button" class="cupBtn" id="cupVisApply">'+h(T('cupVisChange'))+'</button></div>'
    +'<div class="cupManageBtns"><button type="button" class="cupBtn" id="cupEditBtn">'+h(T('cupEdit'))+'</button><button type="button" class="cupBtn" id="cupDeleteBtn">'+h(T('cupDelete'))+'</button></div>'
    +'</div>':'')
   +'<div class="cupFoot">'
   +'<button type="button" class="cupBtn main" id="cupStart">'+h(T('cupStart'))+'</button>'
   +(copyable?'<button type="button" class="cupBtn" id="cupCopy">'+h(T('cupCopyLink'))+'</button>':'')
   +'<button type="button" class="cupBtn plain" id="cupToList">'+h(T('cupToCups'))+'</button>'
   +'<button type="button" class="cupBtn plain" id="cupDone">'+h(T('close'))+'</button></div>');
  bodyEl.querySelector('#cupStart').onclick=()=>startPlay();
  const cp=bodyEl.querySelector('#cupCopy');if(cp)cp.onclick=()=>copyLink(c.cupId);
  bodyEl.querySelector('#cupToList').onclick=()=>void openList();
  bodyEl.querySelector('#cupDone').onclick=()=>close();
  const va=bodyEl.querySelector('#cupVisApply');
  if(va)va.onclick=()=>void changeVisibility(c,bodyEl.querySelector('#cupVisSel')?.value||c.visibility);
  const eb=bodyEl.querySelector('#cupEditBtn');if(eb)eb.onclick=()=>openCreate(c);
  const db=bodyEl.querySelector('#cupDeleteBtn');if(db)db.onclick=()=>renderDeleteAsk(c);
 }

 // ---------- 만들기/고치기 ----------
 function formFromCup(cup){
  return {editId:cup.cupId,title:cup.title||'',topic:cup.topic||'',field:cup.field||'all',visibility:cup.visibility||'private',
   candidates:(cup.candidates||[]).map(c=>({key:c.key||'',kind:c.kind||'link',treeId:c.treeId||'',momentId:c.momentId||'',videoId:c.videoId||'',name:c.name||'',label:c.name||'',treeName:'',start:Number(c.start)||0,end:Number(c.end)||0})),
   showPicker:false,url:'',start:'',end:'',linkName:'',err:''};
 }
 function openCreate(cup=null){
  ensure();state.view='create';stopFilm();
  if(cup)state.cup=cup;
  state.form=cup?formFromCup(cup):{editId:'',title:'',topic:'',field:'all',visibility:'private',candidates:[],showPicker:false,url:'',start:'',end:'',linkName:'',err:''};
  openBox();renderCreate();
 }
 function syncForm(){
  const f=state.form;if(!f)return;
  const g=id=>bodyEl.querySelector('#'+id);
  if(g('cupTitle'))f.title=g('cupTitle').value;
  if(g('cupTopic'))f.topic=g('cupTopic').value;
  if(g('cupFieldSel'))f.field=g('cupFieldSel').value;
  if(g('cupUrl'))f.url=g('cupUrl').value;
  if(g('cupStartIn'))f.start=g('cupStartIn').value;
  if(g('cupEndIn'))f.end=g('cupEndIn').value;
  if(g('cupLinkName'))f.linkName=g('cupLinkName').value;
  const v=bodyEl.querySelector('.cupVis input:checked');if(v)f.visibility=v.value;
 }
 async function lookupTitle(videoId){
  try{
   const r=await fetch('/api/youtube/oembed?v='+encodeURIComponent(videoId),{credentials:'same-origin',headers:{accept:'application/json'}});
   if(!r.ok)return '';
   const j=await r.json();
   return typeof j?.title==='string'?j.title.trim().slice(0,80):'';
  }catch{return '';}
 }
 function fallbackNo(c,index){
  const m=/^c(\d+)$/.exec(String(c&&c.key||''));
  if(m)return Number(m[1]);
  return Number.isInteger(index)?index+1:1;
 }
 function candName(c,index){
  const name=String(c&&(c.name||c.label)||'').trim();
  if(name)return name;
  if(c&&c.kind==='moment')return T('cupMoment');
  return T('cupVideoLabel',{x:fallbackNo(c,index)});
 }
 function renderCreate(){
  stopFilm();
  const f=state.form;
  if(!Store.nick){
   frame('<h2 id="cupHeadTitle">'+h(T('cupCreate'))+'</h2>','<p class="cupNote" role="status">'+h(T('loginToPlay'))+'</p><div class="cupFoot"><button type="button" class="cupBtn main" id="cupGoLogin">'+h(T('logIn'))+'</button><button type="button" class="cupBtn plain" id="cupDone">'+h(T('close'))+'</button></div>');
   bodyEl.querySelector('#cupGoLogin').onclick=()=>{close();try{LT.login()}catch{}};
   bindSimpleClose();return;
  }
  const trees=Array.isArray(Store.trees)?Store.trees:[];
  const pickable=[];
  for(const tree of trees){for(const m of (tree.moments||[])){const id=String(m.id||'');if(!id)continue;if(!videoIdOf(id)||m.kind&&m.kind!=='youtube'&&/^\/v51(?:\/|$)/.test(location.pathname))continue;pickable.push({tree,m})}}
  const cands=f.candidates||[];
  const heading=T(f.editId?'cupEdit':'cupCreate');
  const candRows=cands.length?cands.map((c,i)=>{
   const label=candName(c,i);
   return '<li class="cupCandRow"><span class="cupCandNo">'+(i+1)+'</span><span class="cupCandText"><b>'+h(label)+'</b><small>'+h(c.kind==='moment'?(c.treeName?c.treeName+' · ':'')+fmt(c.start)+' – '+fmt(c.end):rangeText(c))+'</small></span><button type="button" class="cupCandX" data-remove="'+i+'">'+h(T('cupRemove'))+'</button></li>';
  }).join(''):'<li class="cupCandEmpty">'+h(T('cupPickEmpty'))+'</li>';
  const pickHtml=f.showPicker?('<div class="cupPicker" id="cupPicker"><h3>'+h(T('cupPickTitle'))+'</h3>'
   +(pickable.length?trees.map(tree=>{
    const rows=pickable.filter(x=>x.tree===tree);if(!rows.length)return '';
    return '<div class="cupTreeBlock"><b>'+h(tree.name||'')+'</b>'+rows.map(({tree:t,m})=>{
     const key=t.key+':'+m.momentKey;const on=cands.some(c=>c.kind==='moment'&&c.treeId===t.key&&c.momentId===m.momentKey);
     const label=String(m.note||m.videoTitle||'').trim()||T('cupMoment');
     return '<button type="button" class="cupPickRow" data-picktree="'+h(t.key)+'" data-pickmoment="'+h(m.momentKey)+'" data-label="'+h(label)+'" data-tree="'+h(t.name||'')+'" data-start="'+(Number(m.start)||0)+'" data-end="'+(Number(m.end)||0)+'" aria-pressed="'+on+'"><span>'+h(label)+'</span><small>'+fmt(m.start)+' – '+fmt(m.end)+'</small></button>';
    }).join('')+'</div>';
   }).join(''):'<p class="cupNote">'+h(T('cupPickEmpty'))+'</p>')+'</div>'):'';
  frame('<h2 id="cupHeadTitle">'+h(heading)+'</h2>',
   '<div class="cupForm">'
   +'<label>'+h(T('cupTitle'))+'<input id="cupTitle" maxlength="80" value="'+h(f.title)+'" autocomplete="off"></label>'
   +'<label>'+h(T('cupTopic'))+'<input id="cupTopic" maxlength="80" value="'+h(f.topic)+'" autocomplete="off"></label>'
   +'<label>'+h(T('cupField'))+'<select id="cupFieldSel">'+FIELDS.map(k=>'<option value="'+k+'"'+(f.field===k?' selected':'')+'>'+h(fieldText(k))+'</option>').join('')+'</select></label>'
   +'<fieldset class="cupVis"><legend>'+h(T('cupVisibility'))+'</legend>'+['private','link','public'].map(k=>'<label><input type="radio" name="cupVis" value="'+k+'"'+(f.visibility===k?' checked':'')+'> '+h(visText(k))+'</label>').join('')+'</fieldset>'
   +'<div class="cupCandHead"><b>'+h(T('cupCandCount',{n:cands.length}))+'</b><button type="button" class="cupBtn" id="cupTogglePicker" aria-expanded="'+!!f.showPicker+'">'+h(T('cupAddFromTree'))+'</button></div>'
   +pickHtml
   +'<div class="cupLinkRow">'
   +'<label class="cupLinkName"><span>'+h(T('cupLinkNameLabel'))+'</span><input id="cupLinkName" maxlength="80" placeholder="'+h(T('cupLinkNamePlaceholder'))+'" value="'+h(f.linkName||'')+'" autocomplete="off"></label>'
   +'<label class="cupLinkUrl"><span>'+h(T('youtubeLink'))+'</span><input id="cupUrl" maxlength="200" placeholder="'+h(T('cupLinkPlaceholder'))+'" value="'+h(f.url)+'" autocomplete="off"></label>'
   +'<label>'+h(T('cupStartLabel'))+'<input id="cupStartIn" inputmode="numeric" value="'+h(f.start)+'"></label><label>'+h(T('cupEndLabel'))+'<input id="cupEndIn" inputmode="numeric" value="'+h(f.end)+'"></label><button type="button" class="cupBtn" id="cupAddLink">'+h(T('cupAddLink'))+'</button></div>'
   +'<ul class="cupCands" id="cupCands">'+candRows+'</ul>'
   +'<p class="cupErr" id="cupErr" role="alert">'+h(f.err||'')+'</p>'
   +'</div>'
   +'<div class="cupFoot"><button type="button" class="cupBtn main" id="cupSubmit">'+h(T('cupSave'))+'</button><button type="button" class="cupBtn plain" id="cupDone">'+h(T('close'))+'</button></div>');
  const q=s=>bodyEl.querySelector(s);
  bodyEl.querySelector('#cupDone').onclick=()=>{state.form=null;close()};
  q('#cupTogglePicker').onclick=()=>{syncForm();f.showPicker=!f.showPicker;renderCreate()};
  q('#cupSubmit').onclick=()=>void submitCreate(false);
  q('#cupAddLink').onclick=()=>{
   syncForm();
   const id=videoIdOf(f.url);
   if(!id){f.err=T('cupBadLink');renderCreate();return}
   if(cands.length>=64){f.err=T('cupTooMany');renderCreate();return}
   const name=String(f.linkName||'').trim().slice(0,80);
   const s=Math.max(0,Number(f.start)||0),e=f.end===''||f.end===null?s:Math.max(s,Number(f.end)||s);
   const cand={kind:'link',videoId:id,name,start:s,end:e};
   cands.push(cand);
   f.url='';f.start='';f.end='';f.linkName='';f.err='';renderCreate();
   // 이름을 비워 두면 영상 제목(oEmbed)을 뒤에서 채운다 — 넣기 자체는 바로 되고, 채워지면 그 줄 이름만 바꾼다.
   if(!name)void lookupTitle(id).then(found=>{
    if(!found)return;
    cand.name=found;
    if(state.form===f&&state.view==='create'){
     const i=cands.indexOf(cand);
     const el=bodyEl.querySelectorAll('.cupCandRow b')[i];
     if(el)el.textContent=found;
    }
   });
  };
  bodyEl.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{syncForm();cands.splice(Number(b.dataset.remove),1);f.err='';renderCreate()});
  bodyEl.querySelectorAll('[data-picktree]').forEach(b=>b.onclick=()=>{
   syncForm();
   const treeId=b.dataset.picktree,momentId=b.dataset.pickmoment;
   const at=cands.findIndex(c=>c.kind==='moment'&&c.treeId===treeId&&c.momentId===momentId);
   if(at>=0){cands.splice(at,1);f.err='';renderCreate();return}
   if(cands.length>=64){f.err=T('cupTooMany');renderCreate();return}
   const start=Number(b.dataset.start)||0;const end=Math.max(start,Number(b.dataset.end)||start);
   cands.push({kind:'moment',treeId,momentId,label:b.dataset.label,treeName:b.dataset.tree,start,end});
   f.err='';renderCreate();
  });
 }
 async function submitCreate(skipHandle){
  if(state.busy)return;
  syncForm();const f=state.form;if(!f)return;
  const title=String(f.title||'').trim();
  if(!title){f.err=T('cupNeedTitle');renderCreate();return}
  if(f.candidates.length<4){f.err=T('cupTooFew');renderCreate();return}
  if(f.candidates.length>64){f.err=T('cupTooMany');renderCreate();return}
  state.busy=true;
  try{
   if(f.visibility==='public'&&!skipHandle){
    const info=await account.handleInfo().catch(()=>null);
    if(!info||!info.handle){state.busy=false;renderHandle(async()=>{renderCreate();await submitCreate(true)});return}
   }
   const payload={title,topic:String(f.topic||'').trim(),field:f.field,visibility:f.visibility,
    candidates:f.candidates.map(c=>c.kind==='moment'?{kind:'moment',treeId:c.treeId,momentId:c.momentId}:{kind:'link',videoId:c.videoId,name:String(c.name||'').slice(0,80),start:Number(c.start)||0,end:Number(c.end)||0})};
   const editId=f.editId||'';
   const saved=editId?await account.cupUpdate(editId,payload):await account.cupCreate(payload);
   state.busy=false;state.form=null;
   if(saved){LT.toast(T(editId?'cupUpdated':'cupSaved'));state.cup=saved;state.view='intro';renderIntro();return}
   f.err=T('pleaseTryAgain');renderCreate();
  }catch(e){state.busy=false;f.err=errText(e);renderCreate()}
 }
 // 공개 아이디가 없으면 발견 올리기와 같은 길(PUT /api/account/handle)로 먼저 만든다.
 function renderHandle(after=null,back=null){
  frame('<h2 id="cupHeadTitle">'+h(T('discoverNeedHandle'))+'</h2>',
   '<div class="cupForm"><label>'+h(T('discoverMakeHandle'))+'<input id="cupHandle" maxlength="20" placeholder="'+h(T('discoverHandlePlaceholder'))+'" autocomplete="off" autocapitalize="off" spellcheck="false"></label></div>'
   +'<p class="cupErr" id="cupErr" role="alert"></p>'
   +'<div class="cupFoot"><button type="button" class="cupBtn main" id="cupHandleGo">'+h(T('discoverMakeHandle'))+'</button><button type="button" class="cupBtn plain" id="cupBackCreate">'+h(T('close'))+'</button></div>');
  bodyEl.querySelector('#cupBackCreate').onclick=()=>{if(typeof back==='function')back();else renderCreate()};
  bodyEl.querySelector('#cupHandleGo').onclick=async()=>{
   const value=String(bodyEl.querySelector('#cupHandle').value||'').trim();
   if(!value)return;
   try{
    await account.setHandle(value);
    if(typeof after==='function'){await after();return}
    renderCreate();void submitCreate(true);
   }catch(e){bodyEl.querySelector('#cupErr').textContent=errText(e)}
  };
 }

 // ---------- 하기(대진) ----------
 function candLabel(c){
  if(!c)return '';
  const name=String(c.name||'').trim();
  if(name)return name;
  const cup=state.cup;
  if(cup&&cup.mine&&c.kind==='moment'){
   const tree=(Store.trees||[]).find(t=>t&&t.key===c.treeId);
   const m=tree&&(tree.moments||[]).find(x=>x&&x.momentKey===c.momentId);
   const label=m&&String(m.note||m.videoTitle||'').trim();
   if(label)return label;
   return T('cupMoment');
  }
  return T('cupVideoLabel',{x:fallbackNo(c,undefined)});
 }
 function startPlay(){
  const cup=state.cup;if(!cup||!Array.isArray(cup.candidates)||cup.candidates.length<2)return;
  stopFilm();
  const cands=cup.candidates.slice();
  state.view='play';state.result=null;
  state.play={byKey:new Map(cands.map(c=>[c.key,c])),roundKeys:cands.map(c=>c.key),winners:[],idx:0,path:[],roundNo:1};
  advanceMatch();
 }
 function advanceMatch(){
  const P=state.play;if(!P)return;
  for(;;){
   if(!P.roundKeys.length){finishPlay(P.path[P.path.length-1]||'');return}
   if(P.idx*2>=P.roundKeys.length){
    if(P.winners.length===1){finishPlay(P.winners[0]);return}
    if(P.winners.length>1){P.roundKeys=P.winners;P.winners=[];P.idx=0;P.roundNo++;continue}
    finishPlay(P.path[P.path.length-1]||'');return;
   }
   if(P.idx*2+1>=P.roundKeys.length){P.winners.push(P.roundKeys[P.idx*2]);P.idx++;continue}
   break;
  }
  renderMatch();
 }
 function renderMatch(){
  const P=state.play,cup=state.cup;if(!P||!cup)return;
  const len=P.roundKeys.length,k0=P.roundKeys[P.idx*2],k1=P.roundKeys[P.idx*2+1];
  const a=P.byKey.get(k0),b=P.byKey.get(k1);
  if(!a||!b){finishPlay(k0||'');return}
  const round=len<=2?T('cupRoundFinal'):T('cupRoundN',{n:len});
  const total=Math.floor(len/2),num=P.idx+1;
  frame('<h2 id="cupHeadTitle">'+h(cup.title)+'</h2><p class="cupRound">'+h(round)+' · '+num+' / '+total+'</p>',
   '<div class="cupScreen" id="cupScreen"></div><div class="cupRange" id="cupRange"></div>'
   +'<div class="cupPlayRow">'
   +'<button type="button" class="cupBtn cupPlayClip" data-play="0" aria-label="'+h(T('cupPlayClip'))+' '+h(candLabel(a))+'">▶ '+h(candLabel(a))+'</button>'
   +'<button type="button" class="cupBtn cupPlayClip" data-play="1" aria-label="'+h(T('cupPlayClip'))+' '+h(candLabel(b))+'">▶ '+h(candLabel(b))+'</button></div>'
   +'<div class="cupPair">'
   +'<button type="button" class="cupPick" data-pick="0"><b>'+h(candLabel(a))+'</b><small>'+h(rangeText(a))+'</small><em class="cupPickWarn" data-warn="0" hidden></em></button>'
   +'<em class="cupVs">VS</em>'
   +'<button type="button" class="cupPick" data-pick="1"><b>'+h(candLabel(b))+'</b><small>'+h(rangeText(b))+'</small><em class="cupPickWarn" data-warn="1" hidden></em></button></div>');
  bodyEl.querySelectorAll('[data-pick]').forEach(btn=>btn.onclick=()=>{
   const win=Number(btn.dataset.pick)===0?k0:k1;
   state.play.path.push(win);state.play.winners.push(win);state.play.idx++;
   stopFilm();advanceMatch();
  });
  bodyEl.querySelectorAll('[data-play]').forEach(btn=>btn.onclick=()=>{
   const idx=Number(btn.dataset.play)===1?1:0;
   playClip(idx===1?b:a,idx);
  });
  playClip(a,0);
 }
 function showCupWarn(idx){
  const el=bodyEl&&bodyEl.querySelector('[data-warn="'+idx+'"]');
  if(!el)return;
  el.textContent=T('thisVideoCantPlayHere');
  el.hidden=false;
 }
 function playClip(c,idx=0){
  if(!c)return;
  const screenEl=bodyEl.querySelector('#cupScreen');if(!screenEl)return;
  const rangeEl=bodyEl.querySelector('#cupRange');if(rangeEl)rangeEl.textContent=rangeText(c);
  stopFilm();
  try{
   const slot=document.createElement('div');slot.className='cupFilm';
   screenEl.replaceChildren(slot);screenEl.classList.add('on');
   if(typeof makePlayer!=='function')return;
   const player=makePlayer(slot,{quiet:()=>true,focusBack:()=>bodyEl?.querySelector('#cupDone')||bodyEl?.querySelector('#cupCloseX')||null,state(){},tick(){},end(){},fail(){if(film===player)showCupWarn(idx)}});
   film=player;
   player.play({id:c.videoId,start:Number(c.start)||0,end:Number(c.end)||0});
  }catch{}
 }
 async function finishPlay(winnerKey){
  const cup=state.cup,P=state.play;stopFilm();
  const winner=P&&P.byKey.get(winnerKey);
  state.result={winnerKey,winner,counts:null,loginNeeded:false,saved:false,error:''};
  if(Store.nick){
   try{
    const out=await account.cupPlay(cup.cupId,{winner:winnerKey,path:(P&&P.path)||[winnerKey]});
    state.result.saved=true;state.result.counts=out&&out.counts?out.counts:null;
   }catch(e){
    if(String(e&&e.message||'')==='401')state.result.loginNeeded=true;
    else state.result.error=errText(e);
   }
  }else state.result.loginNeeded=true;
  state.view='result';renderResult();
 }
 function renderResult(){
  const cup=state.cup,r=state.result;if(!cup||!r)return;
  const w=r.winner;
  frame('<h2 id="cupHeadTitle">'+h(T('cupChampion'))+'</h2>',
   '<p class="cupWinnerName">'+h(w?candLabel(w):'')+'</p>'
   +(w?'<p class="cupMeta">'+h(rangeText(w))+'</p>':'')
   +(r.loginNeeded?'<p class="cupNote" role="status">'+h(T('cupLoginToRecord'))+'</p>':'<p class="cupNote" role="status">'+h(T('cupPlayedSaved'))+(r.counts?' · '+h(T('cupPlaysN',{n:Number(r.counts.plays)||0})):'')+'</p>')
   +(r.error?'<p class="cupErr" role="alert">'+h(r.error)+'</p>':'')
   +'<div class="cupFoot">'+(r.loginNeeded?'<button type="button" class="cupBtn main" id="cupGoLogin">'+h(T('logIn'))+'</button>':'')
   +'<button type="button" class="cupBtn main" id="cupAgain">'+h(T('cupPlayAgain'))+'</button>'
   +'<button type="button" class="cupBtn plain" id="cupToList">'+h(T('cupToCups'))+'</button>'
   +'<button type="button" class="cupBtn plain" id="cupDone">'+h(T('close'))+'</button></div>');
  const gl=bodyEl.querySelector('#cupGoLogin');if(gl)gl.onclick=()=>{close();try{LT.login()}catch{}};
  bodyEl.querySelector('#cupAgain').onclick=()=>{if(state.cup)startPlay()};
  bodyEl.querySelector('#cupToList').onclick=()=>void openList();
  bodyEl.querySelector('#cupDone').onclick=()=>close();
 }

 return {openList,openCreate,openPlay,close,get open(){return !!(box&&box.open)}};
})();
globalThis.CupUi=CupUi;
