'use strict';
// #3193 러브트리 5.1 재생목록 담기. 담기 칸(#address)에 붙인 유튜브 재생목록 주소를 알아보고,
// 고른 영상을 한 트리(새 트리 또는 있던 트리)에 나누어 담는다. 새 표는 만들지 않는다.
// · 4.1 의 /api/youtube/playlist 를 쓰고, 저장은 작업 공간(4.1 문서)에 날짜(올라온 날)와 importedFrom 을 남긴다.
// · 누른 때에만 저장한다. 나누어 담다 끊기면 담긴 수와 남은 수를 사실대로 알리고, 다시 하면 담긴 영상은 건너뛴다.
// · 손님은 지금 담기처럼 가입 창으로 잇고, 붙인 주소는 이 탭에 남겨 로그인 뒤 그대로 이어 간다.
const PlaylistImport=(()=>{
 const {el,button}=LT,MAX=200,LIMIT=50,PENDING='lt51.playlistPending';
 const VT=/^[\w-]{11}$/,LIST=/^[A-Za-z0-9_-]{8,128}$/,DATE=/^\d{4}-\d{2}-\d{2}$/;
 const cut=(v,n)=>Array.from(String(v??'')).slice(0,n).join('').trim();
 const tick=()=>new Promise(r=>setTimeout(r,0));
 const address=()=>document.getElementById('address');
 const composer=()=>document.getElementById('composer');
 const dialog=el('dialog','pliBox');dialog.id='playlistImport';dialog.setAttribute('aria-labelledby','pliTitle');document.body.append(dialog);

 let state=fresh(),rows=new Map(),loadSeq=0,bypass=false,lastRaw='',openTimer=0,watch=null;
 function fresh(){return {view:'idle',address:'',parsed:null,title:'',videos:[],existing:new Map(),picked:new Set(),target:'',name:'',lockedKey:'',createdNew:false,treeName:'',addedIds:new Set(),metaDirty:false,partial:false,undone:false,busy:false,error:'',unreadable:0,limited:false,progress:{done:0,total:0,title:''},listen:[]}}
 const clear=()=>{state=fresh();rows=new Map();watch=null;};
 const store = {
  read(){try{return sessionStorage.getItem(PENDING)||''}catch{return ''}},
  write(v){try{v?sessionStorage.setItem(PENDING,v):sessionStorage.removeItem(PENDING)}catch{}},
  clear(){try{sessionStorage.removeItem(PENDING)}catch{}}
 };
 const validDate=v=>{if(!DATE.test(String(v||'')))return false;const d=new Date(String(v)+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===String(v)};
 const fmtDate=v=>String(v).replace(/-/g,'.');
 function fmtTime(sec){
  if(!Number.isFinite(sec)||sec<0)return '';
  const s=Math.round(sec),h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;
  return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(r).padStart(2,'0');
 }
 // 담기 칸에 붙인 주소에서 재생목록과 영상 번호를 읽는다. 유튜브가 아니거나 목록이 없으면 null.
 function parseYoutube(raw){
  const text=String(raw??'').trim();if(!text||/\s/.test(text))return null;
  const withScheme=/^[a-z][a-z0-9+.-]*:\/\//i.test(text)?text:'https://'+text;
  let u;try{u=new URL(withScheme)}catch{return null}
  if(!/^https?:$/.test(u.protocol))return null;
  const host=u.hostname.replace(/^(www|m|music)\./,'');
  if(!['youtube.com','youtu.be','youtube-nocookie.com'].includes(host))return null;
  u.protocol='https:';
  const parts=u.pathname.split('/').filter(Boolean),list=u.searchParams.get('list')||'';
  let vid='';
  if(host==='youtu.be')vid=parts[0]||'';
  else if(['shorts','live','embed'].includes(parts[0]))vid=parts[1]||'';
  else vid=u.searchParams.get('v')||'';
  const video=VT.test(vid)?vid:'';
  const playlistPath=parts[0]==='playlist';
  if(LIST.test(list))return {url:u.href,list,video,watch:!!video,playlistPath};
  if(playlistPath)return {url:u.href,list:'',video:'',watch:false,playlistPath,invalid:true};
  return null;
 }
 function thumbOf(id){return 'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'}
 const THUMB_FALLBACK='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><rect width="160" height="100" fill="#303234"/><path d="M64 30v40l36-20Z" fill="#f5f5f0"/></svg>');
 function indexTrees(trees){
  const map=new Map();
  for(const t of Array.isArray(trees)?trees:[])for(const m of t?.moments||[]){
   if(!m||!VT.test(String(m.id||''))||(m.kind&&m.kind!=='youtube'))continue;
   if(!map.has(m.id))map.set(m.id,String(t.name||T('pli_defaultName')));
  }
  return map;
 }
 const treeNameOf=key=>{const t=Store.trees.find(x=>x.key===key);return t?.name||''};

 // ---------- 창 ----------
 function closeDialog(){if(dialog.open)try{dialog.close()}catch{}}
 function showDialog(){globalThis.FindAdd?.close();if(!dialog.open){try{dialog.showModal()}catch{dialog.setAttribute('open','')}}}
 function head(title){
  const h=el('header','pliHead'),h2=el('h2','',title);h2.id='pliTitle';h2.tabIndex=-1;
  const x=button('pliX','',()=>{if(!state.busy)closeDialog()},T('close'));x.innerHTML=icon('close');
  h.append(h2,x);return h;
 }
 function alertBox(key,text){
  const p=el('p','pliMsg',text);p.setAttribute('role','alert');p.dataset.key=key;return p;
 }
 function focusHead(){const h=dialog.querySelector('h2');if(h)h.focus({preventScroll:true})}
 function render(){
  const v=state.view;
  if(v==='loading'){
   const body=el('div','pliBody pliCenter');body.append(el('p','pliLoading',T('pli_loading')));
   dialog.replaceChildren(head(T('pli_title')),body);
   focusHead();return;
  }
  if(v==='fail'){
   const body=el('div','pliBody pliCenter'),msg=alertBox('fail',state.error);msg.textContent=state.error;
   const retry=button('pliLine',T('pli_retry'),()=>startList(state.address,state.parsed));
   const close=button('pliPrimary',T('close'),closeDialog);
   body.append(msg);
   const foot=el('div','pliFoot');foot.append(retry,close);
   dialog.replaceChildren(head(T('pli_title')),body,foot);focusHead();return;
  }
  if(v==='choice'){renderChoice();return}
  if(v==='preview'){renderPreview();return}
  if(v==='saving'){renderSaving();return}
  if(v==='done'){renderDone();return}
 }
 function renderChoice(){
  const body=el('div','pliBody pliCenter'),p=el('p','pliChoice',T('pli_choiceTitle')),hint=el('p','pliSay',T('pli_choiceHint'));
  const list=button('pliPrimary',T('pli_allList'),()=>{if(state.parsed)startList(state.address,state.parsed)});
  const one=button('pliLine',T('pli_thisOnly'),()=>onlyThis());
  body.append(p,hint);
  const foot=el('div','pliFoot');foot.append(list,one);
  dialog.replaceChildren(head(T('pli_title')),body,foot);focusHead();
 }
 function onlyThis(){
  const value=state.address;closeDialog();
  const a=address();if(!a)return;bypass=true;
  try{a.dispatchEvent(new Event('input',{bubbles:true}))}finally{bypass=false}
  if(a.value.trim()!==value)a.value=value;
 }
 function renderSaving(){
  const {done,total,title}=state.progress,pct=total?Math.round(done/total*100):0;
  const bar=el('div','pliBar');bar.setAttribute('role','progressbar');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(total));bar.setAttribute('aria-valuenow',String(done));
  const fill=el('i','');fill.style.width=pct+'%';bar.append(fill);
  const body=el('div','pliBody pliCenter');
  body.append(el('h3','pliSavingTitle',T('pli_saving')),bar,el('p','pliSavingNow',T('pli_savingNow',{a:done,b:total})));
  if(title)body.append(el('p','pliSay pliNow',title));
  dialog.replaceChildren(head(T('pli_title')),body);focusHead();
 }
 function renderDone(){
  const body=el('div','pliBody pliCenter');
  if(state.undone){
   const ok=el('p','pliDoneTitle',T('pli_undone'));ok.setAttribute('role','status');ok.tabIndex=-1;body.append(ok);
  }else{
   const ok=el('p','pliDoneTitle',T('pli_done',{n:state.done?.count||state.addedIds.size,x:state.done?.name||state.treeName||T('pli_defaultName')}));ok.setAttribute('role','status');ok.tabIndex=-1;body.append(ok);
   body.append(el('p','pliSay',T('pli_doneHint')),el('p','pliSay',T('pli_dateNote')));
  }
  if(state.error)body.append(alertBox('done',state.error));
  const foot=el('div','pliFoot');
  if(!state.undone&&state.done?.key){
   foot.append(button('pliPrimary',T('pli_openTree'),openTree));
   if(state.addedIds.size)foot.append(button('pliLine',state.busy?T('pli_saving'):T('pli_undo'),()=>{if(!state.busy)void undo()},T('pli_undo')));
  }
  foot.append(button('pliLine',T('close'),closeDialog));
  dialog.replaceChildren(head(T('pli_title')),body,foot);focusHead();
 }
 function openTree(){
  const key=state.done?.key;if(!key)return;
  state.busy=false;closeDialog();
  if(typeof Composer==='object'&&Composer?.shut)Composer.shut();
  LT.go('/tree?t='+encodeURIComponent(key));
 }
 function targetTreeName(){
  if(state.lockedKey)return state.treeName||treeNameOf(state.lockedKey)||T('pli_defaultName');
  if(state.target)return treeNameOf(state.target)||T('pli_defaultName');
  return state.name.trim()||T('pli_defaultName');
 }
 function renderPreview(){
  const body=el('div','pliBody pliPreview');
  const top=el('div','pliTop'),h3=el('h3','pliListTitle',state.title||T('pli_defaultName'));
  const sum=el('p','pliSummary',T('pli_found',{n:state.videos.length}));
  top.append(h3,sum);
  if(state.unreadable>0)top.append(el('p','pliSkipped',T('pli_skipped',{n:state.unreadable})));
  if(state.limited)top.append(el('p','pliLimited',T('pli_limited')));
  body.append(top);
  if(state.error){const msg=alertBox('preview',state.error);msg.textContent=state.error;body.append(msg)}
  // 고르기 줄
  const toolbar=el('div','pliTool'),allWrap=el('label','pliAll'),allBox=el('input');allBox.type='checkbox';allBox.id='pliAll';
  const fresh=state.videos.filter(v=>!state.existing.has(v.id));
  allBox.checked=fresh.length>0&&state.picked.size===fresh.length;allBox.indeterminate=state.picked.size>0&&state.picked.size<fresh.length;allBox.disabled=fresh.length===0||state.busy;
  allBox.onchange=()=>{
   if(allBox.checked){for(const v of fresh){if(state.picked.size>=MAX){state.error=T('pli_limitedPick');break}state.picked.add(v.id)}}
   else state.picked.clear();
   for(const [id,row] of rows)row.box.checked=state.picked.has(id);
   sync();
  };
  allWrap.append(allBox,el('span','',T('pli_pickAll')));
  const count=el('span','pliCount');count.setAttribute('role','status');
  toolbar.append(allWrap,count);body.append(toolbar);
  // 목록
  const list=el('ul','pliList');rows=new Map();
  for(const v of state.videos){
   const li=el('li',''),label=el('label','pliRow'+(state.existing.has(v.id)?' is-existing':'')),box=el('input');box.type='checkbox';
   box.checked=state.picked.has(v.id);box.disabled=state.existing.has(v.id)||state.busy;
   const img=el('img','pliThumb');img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.src=thumbOf(v.videoId);img.onerror=()=>{img.onerror=null;img.src=THUMB_FALLBACK};
   const txt=el('span','pliText'),title=el('b','pliTitle',v.title||T('pli_noTitle')),meta=el('small','pliMeta',[fmtDate(v.date),fmtTime(v.durationSeconds),v.channelTitle].filter(Boolean).join(' · '));
   txt.append(title,meta);
   if(state.existing.has(v.id)){const badge=el('i','pliBadge',state.existing.get(v.id)?T('pli_existsIn',{x:state.existing.get(v.id)}):T('pli_exists'));meta.append(' ',badge)}
   label.append(box,img,txt);li.append(label);list.append(li);
   rows.set(v.id,{box,row:label});
   box.onchange=()=>{
    if(box.checked){if(state.picked.size>=MAX&&!state.picked.has(v.id)){box.checked=false;state.error=T('pli_limitedPick')}else{state.picked.add(v.id);if(!state.partial)state.error=''}}
    else{state.picked.delete(v.id);if(!state.partial)state.error=''}
    sync();
   };
  }
  body.append(list);
  // 아래: 담을 트리 · 저장 · 되돌리기
  const foot=el('div','pliFoot');
  if(state.lockedKey){
   foot.append(el('p','pliTargetNote',state.partial?T('pli_partialTarget',{x:targetTreeName()}):T('pli_treeLabel')+' · '+targetTreeName()));
  }else{
   const lab=el('label','pliFieldLabel',T('pli_treeLabel'));lab.htmlFor='pliTree';
   const sel=el('select','pliSelect');sel.id='pliTree';
   const optNew=el('option','',T('pli_newTree'));optNew.value='';sel.append(optNew);
   const own=Store.trees.filter(t=>t?.key&&Array.isArray(t.moments)&&t.moments.length);
   if(own.length){const group=el('optgroup');group.label=T('pli_addExisting');for(const t of own){const o=el('option','',t.name||T('pli_defaultName'));o.value=t.key;group.append(o)}sel.append(group)}
   sel.value=own.some(t=>t.key===state.target)?state.target:'';
   const nameWrap=el('label','pliNameWrap'),nameLabel=el('span','pliFieldLabel',T('pli_nameLabel')),nameInput=el('input','pliName');
   nameInput.type='text';nameInput.maxLength=60;nameInput.autocomplete='off';nameInput.placeholder=T('pli_namePlaceholder');nameInput.value=state.name;
   nameInput.oninput=()=>{state.name=nameInput.value;if(state.error&&!state.partial)state.error=''};
   nameInput.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();void saveRun()}};
   sel.onchange=()=>{state.target=sel.value;nameWrap.hidden=!!state.target;if(!state.target&&!state.name)state.name=state.title||T('pli_defaultName');if(state.error&&!state.partial)state.error=''};
   nameWrap.hidden=!!state.target;nameWrap.append(nameLabel,nameInput);
   foot.append(lab,sel,nameWrap);
  }
  const save=button('pliPrimary','',()=>{if(!state.busy)void saveRun()});save.id='pliSave';
  const canSave=state.picked.size>0||state.metaDirty;
  save.disabled=!canSave||state.busy;
  save.textContent=state.picked.size?(state.partial?T('pli_partialRetry',{n:state.picked.size}):T('pli_save',{n:state.picked.size})):state.metaDirty?T('pli_retry'):T('pli_saveNone');
  foot.append(save);
  if(state.addedIds.size)foot.append(button('pliLine',state.busy?T('pli_saving'):T('pli_undo'),()=>{if(!state.busy)void undo()},T('pli_undo')));
  dialog.replaceChildren(head(T('pli_title')),body,foot);
  state.refs={allBox,count,save};
  sync();focusHead();
  function sync(){
   const c=state.refs;if(!c)return;
   const freshRows=state.videos.filter(v=>!state.existing.has(v.id));
   c.allBox.checked=freshRows.length>0&&state.picked.size===freshRows.length;c.allBox.indeterminate=state.picked.size>0&&state.picked.size<freshRows.length;c.allBox.disabled=freshRows.length===0||state.busy;
   c.count.textContent=T('pli_picked',{n:state.picked.size});
   c.save.disabled=!(state.picked.size>0||state.metaDirty)||state.busy;
   c.save.textContent=state.picked.size?(state.partial?T('pli_partialRetry',{n:state.picked.size}):T('pli_save',{n:state.picked.size})):state.metaDirty?T('pli_retry'):T('pli_saveNone');
   const msg=body.querySelector('.pliMsg[data-key=preview]');
   if(state.error){if(msg)msg.textContent=state.error;else{const m=alertBox('preview',state.error);body.insertBefore(m,body.children[1]||null)}}
   else if(msg)msg.remove();
  }
 }

 // ---------- 불러오기 ----------
 const errorText=(status,data)=>{
  const e=data?.error||{},reason=typeof e.details?.reason==='string'?e.details.reason:'';
  if(reason==='mix')return T('pli_mix');
  if(reason==='not_found')return T('pli_private');
  if(reason==='quota')return T('pli_quota');
  if(status===401)return T('pli_login');
  if(status===400||e.code==='youtube_playlist')return T('pli_badUrl');
  return T('pli_unavailable');
 };
 async function startList(raw,parsed){
  const token=++loadSeq;
  state.address=raw;state.parsed=parsed;state.view='loading';state.error='';state.addedIds=new Set();state.lockedKey='';state.partial=false;state.metaDirty=false;state.undone=false;state.busy=false;state.target='';
  showDialog();render();
  let ok=false,data=null,status=0;
  try{
   const res=await fetch('/api/youtube/playlist?url='+encodeURIComponent(parsed.url),{headers:{accept:'application/json'},credentials:'same-origin'});
   status=res.status;data=await res.json().catch(()=>null);ok=res.ok;
  }catch{}
  if(token!==loadSeq)return;
  if(!ok){
   state.view='fail';state.error=errorText(status,data);render();return;
  }
  if(!data||!Array.isArray(data.items)){state.view='fail';state.error=T('pli_unavailable');render();return}
  try{await Store.ready();await Store.load()}catch{}
  if(token!==loadSeq)return;
  const existing=indexTrees(Store.trees),videos=[],seen=new Set();
  for(const item of data.items){
   const videoId=String(item?.videoId||'').trim(),date=String(item?.uploadDate||'').trim();
   if(!VT.test(videoId)||!validDate(date)||seen.has(videoId))continue;
   seen.add(videoId);
   videos.push({
    id:videoId,videoId,
    title:cut(item?.title,200)||T('pli_noTitle'),
    channelTitle:cut(item?.channelTitle,120),
    thumbnailUrl:typeof item?.thumbnailUrl==='string'?item.thumbnailUrl:'',
    date,
    durationSeconds:Number.isFinite(item?.durationSeconds)&&item.durationSeconds>=0?Math.round(item.durationSeconds):null
   });
   if(videos.length>=MAX)break;
  }
  const missing=Math.max(0,Math.floor(Number(data.missing)||0)),skipped=Math.max(0,Math.floor(Number(data.skipped)||0));
  const unreadable=missing+skipped;
  state.unreadable=unreadable;
  if(!videos.length){
   state.view='fail';state.error=unreadable>0?T('pli_noneReadable',{n:unreadable}):T('pli_empty');render();return;
  }
  state.videos=videos;state.existing=existing;
  state.picked=new Set(videos.filter(v=>!existing.has(v.id)).map(v=>v.id));
  state.title=cut(data.title,60);state.name=state.title||T('pli_defaultName');
  state.limited=data.truncated===true||data.items.length>MAX;
  state.view='preview';state.error='';render();
 }

 // ---------- 저장 ----------
 const momentOf=v=>({momentKey:'yt'+v.videoId,id:v.videoId,start:0,hit:0,end:Number.isFinite(v.durationSeconds)?v.durationSeconds:0,whole:true,out:false,note:'',memo:'',shape:'',vertical:v.durationSeconds!==null&&v.durationSeconds>0&&v.durationSeconds<=60,videoTitle:cut(v.title,64)});
 async function repairMeta(key,videos){
  if(!videos.length)return;
  const byId=new Map(videos.map(v=>['yt'+v.videoId,v]));
  const safeImg=u=>typeof u==='string'&&/^https:\/\/i\.ytimg\.com\//.test(u)?cut(u,2048):'';
  await ServerApi.editRecord(key,tree=>{
   let changed=false;
   const moments=(tree.moments||[]).map(m=>{
    const v=byId.get(m.id);if(!v)return m;
    const before=m.mediaMetadata||{};
    const media={...before,title:cut(v.title,240)||before.title||m.title||''};
    if(v.channelTitle)media.channel=cut(v.channelTitle,160);
    const img=safeImg(v.thumbnailUrl);if(img)media.thumbnailUrl=img;
    const next={...m,date:v.date,importedFrom:'playlist',mediaMetadata:media};
    if(m.date!==next.date||m.importedFrom!==next.importedFrom||JSON.stringify(before)!==JSON.stringify(media))changed=true;
    return next;
   });
   return changed?{...tree,moments}:tree;
  });
 }
 async function finishDone(){
  state.picked=new Set();state.partial=false;state.metaDirty=false;state.busy=false;state.undone=false;state.error='';
  state.view='done';state.done={key:state.lockedKey,name:state.treeName||treeNameOf(state.lockedKey)||T('pli_defaultName'),count:state.addedIds.size};
  render();
 }
 async function saveRun(){
  if(state.busy||state.view!=='preview')return;
  const name=state.name.trim();
  if(!state.lockedKey&&!state.target){
   if(!name){state.error=T('pli_nameRequired');render();const i=dialog.querySelector('.pliName');if(i)i.focus();return}
   if(Array.from(name).length>60){state.error=T('pli_nameTooLong');render();return}
  }
  if(!state.picked.size&&!state.metaDirty){state.error=T('pli_pickNone');render();return}
  state.busy=true;state.error='';render();
  try{await Store.ready();await Store.load()}catch{}
  state.existing=indexTrees(Store.trees);
  for(const id of [...state.picked])if(state.existing.has(id))state.picked.delete(id);
  const chosen=state.videos.filter(v=>state.picked.has(v.id)).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  let key=state.lockedKey||state.target||'';
  if(chosen.length){
   state.picked=new Set(chosen.map(v=>v.id));
   if(!key){state.createdNew=true;state.treeName=name}
   else if(!state.treeName)state.treeName=state.target?treeNameOf(key):(state.createdNew?name:'');
   if(state.createdNew&&!state.treeName)state.treeName=name;
   const total=state.addedIds.size+chosen.length;
   state.view='saving';state.progress={done:state.addedIds.size,total,title:''};render();await tick();
   let failed=null;
   if(key&&state.addedIds.size&&state.metaDirty){try{await repairMeta(key,state.videos.filter(v=>state.addedIds.has('yt'+v.videoId)));state.metaDirty=false}catch(e){failed=e}}
   if(!failed)try{
    for(let i=0;i<chosen.length;i+=LIMIT){
     const chunk=chosen.slice(i,i+LIMIT);
     state.progress={done:state.addedIds.size,total,title:chunk[0].title};renderSaving();await tick();
     const moments=chunk.map(momentOf);
     if(!key){
      const got=await account.save({name:state.treeName||name,moments});
      key=String(got?.key||'');if(!key)throw new Error('no_key');
      state.lockedKey=key;state.createdNew=true;
     }else{
      await account.add(key,moments);state.lockedKey=key;
     }
     for(const v of chunk){state.addedIds.add('yt'+v.videoId);state.picked.delete(v.id)}
     state.progress.done=state.addedIds.size;
     try{await repairMeta(key,chunk);state.metaDirty=false}catch(e){state.metaDirty=true;throw e}
     try{await Store.load()}catch{}
     state.existing=indexTrees(Store.trees);
    }
   }catch(err){failed=err}
   if(failed){
    try{await Store.load()}catch{}
    state.existing=indexTrees(Store.trees);
    if(key){
     const tree=Store.trees.find(t=>t.key===key);
     if(tree)for(const v of chosen){
      const mk='yt'+v.videoId;
      if(tree.moments.some(m=>m.momentKey===mk)){if(!state.addedIds.has(mk))state.metaDirty=true;state.addedIds.add(mk);state.picked.delete(v.id)}
     }
     // 응답을 잃었어도 서버에 담긴 것이 있으면 사실대로 센다.
     if(!tree){try{const rec=await ServerApi.record(key);for(const v of chosen){const mk='yt'+v.videoId;if((rec?.moments||[]).some(m=>m.id===mk)){if(!state.addedIds.has(mk))state.metaDirty=true;state.addedIds.add(mk);state.picked.delete(v.id)}}}catch{}}
    }
    state.lockedKey=key||state.lockedKey;state.partial=state.addedIds.size>0;state.busy=false;
    if(!state.picked.size&&!state.metaDirty&&state.addedIds.size){await finishDone();return}
    state.view='preview';
    state.error=state.addedIds.size?(state.picked.size?T('pli_partial',{a:state.addedIds.size,b:state.picked.size}):T('pli_metaRetry',{a:state.addedIds.size})):T('pli_partialNone');
    render();return;
   }
  }else if(state.metaDirty&&key){
   state.view='saving';state.progress={done:state.addedIds.size,total:state.addedIds.size,title:''};render();await tick();
   try{await repairMeta(key,state.videos.filter(v=>state.addedIds.has('yt'+v.videoId)));state.metaDirty=false;try{await Store.load()}catch{};state.existing=indexTrees(Store.trees)}catch{state.busy=false;state.view='preview';state.error=T('pli_fail');render();return}
   state.busy=false;await finishDone();return;
  }
  state.busy=false;await finishDone();
 }
 async function undo(){
  if(state.busy||!state.addedIds.size||!state.lockedKey)return;
  state.busy=true;state.error='';render();
  const key=state.lockedKey,ids=new Set(state.addedIds);
  try{
   const tree=await ServerApi.record(key).catch(()=>null);
   if(tree){
    const has=new Set((tree.moments||[]).map(m=>m.id)),allOurs=[...ids].every(id=>has.has(id));
    if(state.createdNew&&allOurs&&has.size===ids.size)await ServerApi.removeRecord(key);
    else await ServerApi.editRecord(key,t=>({...t,moments:(t.moments||[]).filter(m=>!ids.has(m.id)).map(m=>({...m,links:(m.links||[]).filter(x=>!ids.has(x))}))}));
   }
   try{await Store.load()}catch{}
   state.existing=indexTrees(Store.trees);
   state.addedIds=new Set();state.picked=new Set();state.metaDirty=false;state.partial=false;state.undone=true;state.error='';state.busy=false;
   state.view='done';state.done={...state.done,count:0};render();
  }catch{state.busy=false;state.error=T('pli_undoFail');render()}
 }

 // ---------- 담기 칸 주소 알아보기 ----------
 function detect(parsed,raw){
  if(!Store.nick){store.write(raw);if(!document.getElementById('join')?.open)LT.login();return}
  if(parsed.invalid){state.address=raw;state.parsed=parsed;state.view='fail';state.error=T('pli_badUrl');showDialog();render();return}
  if(dialog.open&&state.address===raw&&(state.view==='preview'||state.view==='loading'||state.view==='choice'))return;
  state=Object.assign(fresh(),{address:raw,parsed});
  if(parsed.watch){state.view='choice';showDialog();render();return}
  void startList(raw,parsed);
 }
 function checkAddress(){
  if(bypass)return;const a=address();if(!a)return;
  const raw=a.value.trim(),parsed=parseYoutube(raw);
  if(!parsed)return;
  if(raw===lastRaw&&dialog.open)return;
  lastRaw=raw;
  if(!Store.nick){store.write(raw);if(!document.getElementById('join')?.open)LT.login();return}
  detect(parsed,raw);
 }
 document.addEventListener('input',e=>{
  if(bypass||e.target!==address())return;
  const parsed=parseYoutube(address().value);if(!parsed)return;
  e.stopImmediatePropagation();e.stopPropagation();
  clearTimeout(openTimer);openTimer=setTimeout(()=>{lastRaw='';checkAddress()},0);
 },true);
 document.addEventListener('keydown',e=>{
  if(bypass||e.target!==address()||e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  const parsed=parseYoutube(address().value);if(!parsed)return;
  e.preventDefault();e.stopImmediatePropagation();e.stopPropagation();
  clearTimeout(openTimer);openTimer=setTimeout(()=>{lastRaw='';checkAddress()},0);
 },true);
 document.addEventListener('paste',e=>{
  if(bypass||e.target!==address())return;
  setTimeout(()=>{const parsed=parseYoutube(address().value);if(!parsed||dialog.open)return;lastRaw='';checkAddress()},0);
 },true);
 function restorePending(){
  if(!Store.nick)return;
  const raw=store.read();if(!raw)return;
  const parsed=parseYoutube(raw);
  if(!parsed){store.clear();return}
  store.clear();
  if(typeof Composer==='object'&&!Composer.on)Composer.open();
  setTimeout(()=>{const a=address();if(!a)return;a.value=raw;state=fresh();detect(parsed,raw)},40);
 }
 dialog.addEventListener('cancel',e=>{if(state.busy){e.preventDefault();e.stopPropagation()}});
 dialog.addEventListener('close',()=>{if(!state.busy)clear()});
 try{const j=document.getElementById('join');if(j)j.addEventListener('close',()=>setTimeout(restorePending,30))}catch{}
 if(typeof Store==='object'&&Store.ready)Store.ready().then(()=>setTimeout(restorePending,30));

 return {
  parseYoutube,open:()=>{if(!Composer.on)Composer.open()},close:closeDialog,
  opened(){lastRaw='';},
  shut(){closeDialog();if(!state.busy)clear();else clear()},
  state:()=>state,
  get on(){return dialog.open}
 };
})();
globalThis.PlaylistImport=PlaylistImport;
