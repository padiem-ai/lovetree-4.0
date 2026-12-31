'use strict';
// 담기 창을 열거나 재생목록을 부를 때 받는 모듈이다(later.js · compose.js).
// #3193 러브트리 5.1 유튜브 재생목록 담기. 담기 칸(#address)에 붙인 유튜브 재생목록 주소를 알아보고,
// 고른 영상을 한 트리(새 트리 또는 있던 트리)에 나누어 담는다. 새 표는 만들지 않는다.
// · 4.1 의 /api/youtube/playlist 를 쓰고, 저장은 작업 공간(4.1 문서)에 날짜(올라온 날)와 importedFrom 을 남긴다.
// · 누른 때에만 저장한다. 한 트리에 1,000개까지(있던 트리는 그 순간과 합쳐 1,000개까지).
// · 목록이 길면 나누어 그리고, 썸네일은 보일 때만 받는다. 모두 고르기·고른 수는 아직 안 그린 줄까지 센다.
// · 나누어 담다 끊기면 담긴 수와 남은 수를 사실대로 알리고, 다시 하면 담긴 영상은 건너뛴다(두 번 담기지 않는다).
// · 주소를 여러 개(줄바꿈·빈칸) 붙이면 목록마다 트리 한 그루를 차례로 읽어 [심기] 때 한꺼번에 심는다(스무 개까지).
// · 손님은 지금 담기처럼 가입 창으로 잇고, 붙인 주소는 모두 이 탭에 남겨 로그인 뒤 그대로 이어 간다.
export const PlaylistImport=(()=>{
 const {el,button}=LT,MAX=1000,LIMIT=50,PENDING='lt51.playlistPending',MAX_LIST=20,SYNC_ROWS=200,CHUNK=60;
 const VT=/^[\w-]{11}$/,LIST=/^[A-Za-z0-9_-]{8,128}$/,DATE=/^\d{4}-\d{2}-\d{2}$/,YT_MK=/^yt([\w-]{11})$/;
 const cut=(v,n)=>Array.from(String(v??'')).slice(0,n).join('').trim();
 const tick=()=>new Promise(r=>setTimeout(r,0));
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const raf=typeof requestAnimationFrame==='function'?requestAnimationFrame:f=>setTimeout(f,0);
 const address=()=>document.getElementById('address');
 const dialog=el('dialog','pliBox');dialog.id='playlistImport';dialog.setAttribute('aria-labelledby','pliTitle');document.body.append(dialog);

 let state=fresh(),rows=new Map(),loadSeq=0,bypass=false,lastRaw='',openTimer=0,watch=null,rowObs=null,drawSeq=0,multiSeq=0;
 function fresh(){return {view:'idle',address:'',parsed:null,title:'',videos:[],found:0,remaining:0,existing:new Map(),picked:new Set(),target:'',name:'',lockedKey:'',createdNew:false,treeName:'',addedIds:new Set(),metaDirty:false,partial:false,undone:false,busy:false,error:'',unreadable:0,limited:false,saveTotal:0,progress:{done:0,total:0,title:'',wait:0},listen:[],items:[],multiRaw:'',over:false,skippedBad:0,saving:false,planted:[],drawn:0,rowsTotal:0}}
 function freshItem(p){return {key:p.key,raw:p.raw,url:p.url,list:p.list,name:'',title:'',nameTouched:false,status:'reading',wait:0,reason:'',error:'',videos:[],found:0,remaining:0,limited:false,unreadable:0,existing:new Map(),picked:new Set(),expanded:false,removed:false,done:false,metaDirty:false,planted:false,extraBuilt:false,treeKey:'',treeName:'',addedIds:new Set(),addedVideos:[],rows:new Map(),drawSeq:0,loader:null,refs:null,el:null}}
 const dropObservers=()=>{if(rowObs){rowObs.disconnect();rowObs=null}for(const it of state.items||[])if(it.loader){it.loader.disconnect();it.loader=null}};
 const clear=()=>{drawSeq++;multiSeq++;dropObservers();state=fresh();rows=new Map();watch=null;};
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
 // 담기 칸에 붙인 주소 하나에서 재생목록과 영상 번호를 읽는다. 유튜브가 아니거나 목록이 없으면 null.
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
 // 여러 주소를 줄바꿈·빈칸으로 나눈다. 목록 번호가 같은 주소는 한 번만 센다.
 function splitParts(raw){return String(raw??'').split(/\s+/).map(s=>s.trim()).filter(Boolean)}
 function parseMany(raw){
  const parts=splitParts(raw),out=[],seen=new Set();let bad=0;
  for(const t of parts){
   const p=parseYoutube(t);
   if(!p||p.invalid){bad++;continue}
   const key=p.list?'list:'+p.list:'url:'+p.url;
   if(seen.has(key))continue;
   seen.add(key);
   out.push({...p,raw:t,key});
  }
  return {items:out,bad,parts:parts.length};
 }
 // 붙인 글을 한 주소(1단계 화면) 또는 여러 주소(목록마다 카드)로 읽는다. 같은 목록 주소는 한 번만 센다.
 function parseInput(value){
  const raw=String(value??'').trim();
  if(!raw)return null;
  const parts=splitParts(raw);
  if(parts.length<=1){const parsed=parseYoutube(raw);return parsed?{kind:'single',raw,parsed}:null}
  const many=parseMany(raw);
  if(!many.items.length)return null;
  if(many.items.length===1)return {kind:'single',raw,parsed:many.items[0],items:many.items,over:false,bad:many.bad};
  return {kind:'multi',raw,items:many.items,over:many.items.length>MAX_LIST,bad:many.bad};
 }
 function thumbOf(id){return 'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'}
 const THUMB_FALLBACK='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><rect width="160" height="100" fill="#303234"/><path d="M64 30v40l36-20Z" fill="#f5f5f0"/></svg>');
 // 저장된 순간에서 영상 번호를 읽는다. 4.1 은 'yt'+영상 번호, 5 는 영상 번호를 쓴다.
 function videoIdOfMoment(m){
  if(!m||typeof m!=='object')return '';
  if(m.kind&&m.kind!=='youtube')return '';
  let id='';
  if(typeof m.videoId==='string'&&VT.test(m.videoId))id=m.videoId;
  if(!id&&typeof m.id==='string'){
   if(VT.test(m.id))id=m.id;
   else{const g=YT_MK.exec(m.id);if(g)id=g[1]}
  }
  if(!id&&typeof m.momentKey==='string'){
   if(VT.test(m.momentKey))id=m.momentKey;
   else{const g=YT_MK.exec(m.momentKey);if(g)id=g[1]}
  }
  if(!id&&typeof m.url==='string'){
   const g=/[?&]v=([\w-]{11})/.exec(m.url)||/youtu\.be\/([\w-]{11})/.exec(m.url)||/\/shorts\/([\w-]{11})/.exec(m.url);
   if(g)id=g[1];
  }
  return id;
 }
 function indexTrees(trees){
  const map=new Map();
  for(const t of Array.isArray(trees)?trees:[])for(const m of t?.moments||[]){
   const id=videoIdOfMoment(m);if(!id)continue;
   if(!map.has(id))map.set(id,String(t.name||T('pli_defaultName')));
  }
  return map;
 }
 const treeNameOf=key=>{const t=Store.trees.find(x=>x.key===key);return t?.name||''};
 const treeOf=key=>Store.trees.find(x=>x?.key===key)||null;
 // 썸네일은 보일 때만 받는다. 못 받으면 대신할 그림을 쓴다.
 function thumbLoader(root){
  const live=typeof IntersectionObserver==='function';
  let io=null;
  if(live)io=new IntersectionObserver(entries=>{for(const en of entries){if(!en.isIntersecting)continue;const img=en.target;io.unobserve(img);const src=img.dataset.src;if(src){delete img.dataset.src;img.src=src}}},{root,rootMargin:'160px'});
  return {
   observe(img){img.onerror=()=>{img.onerror=null;img.src=THUMB_FALLBACK};if(live)io.observe(img);else{const src=img.dataset.src;delete img.dataset.src;if(src)img.src=src}},
   disconnect(){if(io)io.disconnect()}
  };
 }
 function makeRow(v,o){
  const {existing,picked,busy,loader,onToggle,tile}=o;
  const li=el('li',''),label=el('label','pliRow'+(existing.has(v.id)?' is-existing':'')),box=el('input');box.type='checkbox';
  box.checked=picked.has(v.id);box.disabled=existing.has(v.id)||!!busy;
  const img=el('img','pliThumb');img.alt='';img.decoding='async';img.referrerPolicy='no-referrer';img.dataset.src=thumbOf(v.videoId);loader.observe(img);
  if(tile){      // 확정 디자인의 그림 칸: 누르면 빠지고 다시 누르면 들어온다
   if(existing.has(v.id))label.title=existing.get(v.id)?T('pli_existsIn',{x:existing.get(v.id)}):T('pli_exists');
   label.append(box,img,el('small','',v.title||T('pli_noTitle')),el('em','',T('mk_yt')));li.append(label)
  }else{
   const txt=el('span','pliText'),title=el('b','pliTitle',v.title||T('pli_noTitle')),meta=el('small','pliMeta',[fmtDate(v.date),fmtTime(v.durationSeconds),v.channelTitle].filter(Boolean).join(' · '));
   txt.append(title,meta);
   if(existing.has(v.id)){const badge=el('i','pliBadge',existing.get(v.id)?T('pli_existsIn',{x:existing.get(v.id)}):T('pli_exists'));meta.append(' ',badge)}
   label.append(box,img,txt);li.append(label);
  }
  box.onchange=()=>onToggle(v,box,label);
  return {li,box,label};
 }

 // ---------- 창 ----------
 function closeDialog(){if(dialog.open)try{dialog.close()}catch{}}
 function showDialog(){globalThis.FindAdd?.close();if(!dialog.open){try{dialog.showModal()}catch{dialog.setAttribute('open','')}}}
 function head(title){
  const h=el('header','pliHead'),h2=el('h2','',title);h2.id='pliTitle';h2.tabIndex=-1;
  const x=button('pliX','',()=>{if(!state.busy&&!state.saving)closeDialog()},T('close'));x.textContent='✕';
  h.append(h2,x);return h;
 }
 function alertBox(key,text){
  const p=el('p','pliMsg',text);p.setAttribute('role','alert');p.dataset.key=key;return p;
 }
 function focusHead(){const h=dialog.querySelector('h2');if(h)h.focus({preventScroll:true})}
 function render(){
  const v=state.view;
  if(v==='ask'||v==='loading'||v==='fail'){
   const body=el('div','pliBody'),out=el('div','pliSteps');body.append(askForm());
   if(v==='loading'){const l=crew('laugh',T('pl_open'));out.append(l);Reach.say(l.textContent)}
   if(v==='fail'){const l=crew('laugh',T('pl_open'));l.done(state.error,false);l.setAttribute('role','alert');l.classList.add('pliMsg');l.dataset.key='fail';out.append(l)}
   if(v!=='loading')body.append(...helpNodes());if(out.children.length)body.append(out);
   dialog.replaceChildren(head(T('pli_bring')),body);
   if(v==='ask'&&innerWidth>760)body.querySelector('#pliUrl').focus({preventScroll:true});else focusHead();return;
  }
  if(v==='choice'){renderChoice();return}
  if(v==='preview'){renderPreview();return}
  if(v==='saving'){renderSaving();return}
  if(v==='done'){renderDone();return}
  if(v==='multi'){renderMulti();return}
  if(v==='multiDone'){renderMultiDone();return}
 }
 // 확정 디자인 v7.12 의 maker.js: 주소 칸과 네 줄의 방법, 친구들이 일하는 줄
 function askForm(){
  const form=el('form','pliForm'),inp=el('input','wcSeek'),go=el('button','pliPrimary',T('pl_go'));go.type='submit';inp.id='pliUrl';inp.value=state.address||'';inp.placeholder=T('pl_ask');inp.setAttribute('aria-label',T('pl_ask'));inp.maxLength=3000;inp.autocomplete='off';inp.spellcheck=false;inp.inputMode='url';
  go.disabled=state.view==='loading';
  const run=()=>{const raw=inp.value.trim();if(!raw){inp.focus();return}const info=parseInput(raw);if(!info||info.kind==='single'&&!info.parsed.list){state.address=raw;state.view='fail';state.error=T('pl_notList');render();return}if(info.kind==='multi')startMulti(info);else void startList(info.raw,info.parsed)};
  form.onsubmit=e=>{e.preventDefault();if(!state.busy)run()};inp.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation()});
  inp.addEventListener('paste',()=>setTimeout(()=>{const info=parseInput(inp.value);if(info&&(info.kind==='multi'||info.parsed.list))run()},30));
  form.append(inp,go);return form;
 }
 // 11판의 자물쇠 안내 상자(제목 한 줄, 설명 두 줄). 새 글이 고른 말에 없으면(한국어에만 있는 글) 상자를 숨긴다.
 const lockKeys=['pl_lockTitle','pl_lock1','pl_lock2'];
 function lockBox(){
  const lang=globalThis.LANG;
  if(!lang||!lockKeys.every(k=>typeof lang[k]==='string'&&lang[k]))return null;
  const lock=el('div','mkLock');
  lock.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const w=el('div','');w.append(el('b','',T('pl_lockTitle')),el('span','',T('pl_lock1')),el('span','',T('pl_lock2')));
  lock.append(w);return lock;
 }
 const howList=()=>{const how=el('ol','mkHow');how.append(...['pl_how1','pl_how2','pl_how4'].map(k=>el('li','',T(k))));return how};
 const helpNodes=()=>{const lock=lockBox();return lock?[lock,howList()]:[howList()]};
 function crew(id,text){
  const name=T(Brand.nameKey(id)),c=name.charCodeAt(name.length-1)-44032,p=el('p','crLine on'),i=el('img'),s=el('span','',name+(c>=0&&c<11172&&c%28?'이':'가')+' '+text);i.src=LT.lemon(id);i.alt='';
  p.append(i,s,el('i','crDots'));p.done=(x,ok=true)=>{p.classList.remove('on');p.classList.toggle('no',!ok);s.textContent=x};return p;
 }
 function ask(){
  if(!Store.nick){LT.login();return}
  loadSeq++;clear();state.view='ask';showDialog();render();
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
  const {done,total,title,wait}=state.progress,pct=total?Math.round(done/total*100):0;
  const bar=el('div','pliBar');bar.setAttribute('role','progressbar');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(total));bar.setAttribute('aria-valuenow',String(done));
  const fill=el('i','');fill.style.width=pct+'%';bar.append(fill);
  const body=el('div','pliBody pliCenter');
  body.append(el('h3','pliSavingTitle',T('pli_saving')),bar,el('p','pliSavingNow',T('pli_savingNow',{a:done,b:total})));
  if(title)body.append(el('p','pliSay pliNow',title));
  if(wait)body.append(el('p','pliSavingNow',T('pli_m_wait')));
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
 function capInfo(){
  const key=state.lockedKey||state.target;
  if(!key)return {cap:MAX,used:0};
  const t=treeOf(key),used=t?t.moments.length:0;
  return {cap:Math.max(0,MAX-used),used};
 }
 function trimPicked(cap){
  if(state.picked.size<=cap)return false;
  const keep=new Set();
  for(const v of state.videos){if(state.picked.has(v.id)&&keep.size<cap)keep.add(v.id)}
  state.picked=keep;return true;
 }
 function capNoteText(){
  const {cap,used}=capInfo();
  const key=state.lockedKey||state.target;
  if(!key)return '';
  return cap>0?T('pli_treeCap',{a:used,n:cap}):T('pli_treeFull');
 }
 // ---------- 여러 목록: 목록마다 카드와 트리 한 그루 ----------
 function metaText(it){
  const base=it.remaining>0?T('pli_m_listMetaMore',{n:it.found,r:it.remaining}):T('pli_m_listMeta',{n:it.found});
  return it.unreadable>0?base+' '+T('pli_skipped',{n:it.unreadable}):base;
 }
 function refreshExisting(){
  const fresh=indexTrees(Store.trees);
  if(!state.existing)state.existing=new Map();
  state.existing.clear();
  for(const [k,v] of fresh)state.existing.set(k,v);
  for(const it of state.items)it.existing=state.existing;
  return state.existing;
 }
 function retryWait(res,data){
  const raw=data?.error?.details?.retryAfterSeconds??data?.error?.retryAfterSeconds??res?.headers?.get?.('retry-after')??0;
  const n=Math.ceil(Number(raw)||0);
  return Math.min(120,Math.max(1,n||1));
 }
 async function waitSeconds(sec,it,seq){
  for(let left=sec;left>0;left--){
   if(seq!==multiSeq)return false;
   it.wait=left;paintItem(it);
   await sleep(1000);
  }
  if(seq!==multiSeq)return false;
  it.wait=0;paintItem(it);
  return true;
 }
 async function fetchMultiList(url,it,seq){
  for(let attempt=0;attempt<3;attempt++){
   let res=null,data=null;
   try{
    res=await fetch('/api/youtube/playlist?url='+encodeURIComponent(url),{headers:{accept:'application/json'},credentials:'same-origin'});
    data=await res.json().catch(()=>null);
   }catch{return {ok:false,status:0,data:null}}
   if(seq!==multiSeq)return {ok:false,status:res.status,data:null,cancelled:true};
   if(res.status===429&&attempt<2){
    const secs=retryWait(res,data);
    if(!await waitSeconds(secs,it,seq))return {ok:false,status:429,data:null,cancelled:true};
    continue;
   }
   return {ok:res.ok,status:res.status,data};
  }
  return {ok:false,status:429,data:null};
 }
 function startMulti(info){
  loadSeq++;drawSeq++;dropObservers();const seq=++multiSeq;
  state=fresh();
  state.view='multi';state.address=info.raw;state.multiRaw=info.raw;state.over=!!info.over;state.skippedBad=info.bad||0;
  state.items=(info.items||[]).slice(0,MAX_LIST).map(p=>freshItem(p));
  showDialog();render();
  void readMulti(seq);
 }
 async function readMulti(seq){
  await storeReady();
  if(seq!==multiSeq)return;
  const existing=refreshExisting();
  for(const it of state.items){
   if(seq!==multiSeq)return;
   if(it.removed||it.status!=='reading')continue;
   it.existing=existing;paintItem(it);
   const got=await fetchMultiList(it.url,it,seq);
   if(seq!==multiSeq)return;
   if(it.removed){paintItem(it);paintMultiFoot();continue}
   if(!got.ok){
    const e=got.data?.error||{},reason=typeof e.details?.reason==='string'?e.details.reason:'';
    if(reason==='mix'){it.status='fail';it.error=T('pli_mix')}
    else if(reason==='not_found'){it.status='private';it.error=T('pli_m_privateSay')}
    else{it.status='fail';it.error=errorText(got.status,got.data)}
    it.done=true;it.wait=0;paintItem(it);paintMultiFoot();continue;
   }
   const data=got.data;
   if(!data||!Array.isArray(data.items)){
    it.status='fail';it.error=T('pli_unavailable');it.done=true;paintItem(it);paintMultiFoot();continue;
   }
   const {videos,readable,unreadable,remaining,truncated}=collectVideos(data);
   it.found=readable;it.unreadable=unreadable;it.remaining=remaining;it.limited=truncated||readable>MAX;
   it.videos=videos;it.existing=existing;
   if(!videos.length){
    it.status='fail';it.error=unreadable>0?T('pli_noneReadable',{n:unreadable}):T('pli_empty');
    it.done=true;paintItem(it);paintMultiFoot();continue;
   }
   it.title=cut(data.title,60);
   if(!it.nameTouched)it.name=it.title||T('pli_defaultName');
   it.picked=new Set(videos.filter(v=>!existing.has(v.id)).map(v=>v.id));
   it.status='ok';it.done=true;it.error='';
   paintItem(it);paintMultiFoot();
  }
  if(seq===multiSeq)paintMultiFoot();
 }
 function clearExtra(it){
  it.extraBuilt=false;it.drawSeq++;
  if(it.loader){it.loader.disconnect();it.loader=null}
  it.rows=new Map();
  const r=it.refs;if(r){if(r.extra)r.extra.replaceChildren();r.allBox=null;r.count=null}
 }
 function syncExpanded(it){
  const r=it.refs;if(!r||!r.allBox)return;
  const fresh=it.videos.filter(v=>!it.existing.has(v.id));
  const all=fresh.length>0&&it.picked.size===fresh.length;
  r.allBox.checked=all;r.allBox.indeterminate=it.picked.size>0&&!all;
  r.allBox.disabled=fresh.length===0||state.saving;
  r.count.textContent=T('pli_m_count',{n:it.picked.size});
 }
 function buildExtra(it,box){
  const tool=el('div','pliTool'),allWrap=el('label','pliAll'),allBox=el('input');allBox.type='checkbox';
  allWrap.append(allBox,el('span','',T('pli_pickAll')));
  const count=el('span','pliCount');count.setAttribute('role','status');
  tool.append(allWrap,count);
  const list=el('ul','plmList');list.dataset.drawn='0';
  const loader=thumbLoader(list);it.loader=loader;it.rows=new Map();
  const fresh=it.videos.filter(v=>!it.existing.has(v.id));
  const onToggle=(v,b)=>{
   if(state.saving){b.checked=it.picked.has(v.id);return}
   if(b.checked)it.picked.add(v.id);else it.picked.delete(v.id);
   if(it.error)it.error='';
   syncExpanded(it);paintMultiFoot();
  };
  const seq=++it.drawSeq;let at=0;
  function addChunk(){
   if(seq!==it.drawSeq)return;
   const step=it.videos.length<=SYNC_ROWS?it.videos.length:CHUNK;
   const end=Math.min(it.videos.length,at+step),frag=document.createDocumentFragment();
   for(;at<end;at++){
    const v=it.videos[at],row=makeRow(v,{existing:it.existing,picked:it.picked,busy:state.saving,loader,onToggle});
    frag.append(row.li);it.rows.set(v.id,row);
   }
   list.append(frag);
   if(at<it.videos.length)raf(addChunk);
   else list.dataset.drawn='1';
  }
  allBox.onchange=()=>{
   if(state.saving){allBox.checked=!allBox.checked;return}
   if(allBox.checked){for(const v of fresh)it.picked.add(v.id)}else it.picked.clear();
   for(const [id,row] of it.rows)row.box.checked=it.picked.has(id);
   if(it.error)it.error='';
   syncExpanded(it);paintMultiFoot();
  };
  addChunk();
  box.append(tool,list);
  it.refs.allBox=allBox;it.refs.count=count;
  syncExpanded(it);
 }
 function paintItem(it){
  const r=it.refs;if(!r)return;
  r.card.hidden=!!it.removed;
  if(it.removed){if(it.extraBuilt||it.loader)clearExtra(it);return}
  const st=it.status;
  let say='';
  if(st==='reading')say=T('pli_m_reading')+(it.wait>0?' · '+T('pli_m_waiting',{n:it.wait}):'');
  else if(st==='ok')say=T('pli_m_ok')+(it.title?' · '+it.title:'');
  else if(st==='private')say=T('pli_m_private');
  else say=T('pli_m_fail');
  r.status.textContent=say;
  r.meta.textContent=st==='ok'?metaText(it):cut(it.raw,140);
  r.say.hidden=!it.error;r.say.textContent=it.error||'';
  r.expand.hidden=st!=='ok';
  r.expand.disabled=state.saving||st!=='ok';
  r.expand.textContent=it.expanded?T('pli_m_collapse'):T('pli_m_expand');
  r.remove.disabled=state.saving;
  r.nameWrap.hidden=st!=='ok';
  r.nameInput.disabled=state.saving||st!=='ok';
  if(st==='ok'&&!it.nameTouched&&it.name&&r.nameInput.value!==it.name)r.nameInput.value=it.name;
  if(st==='ok'&&it.expanded&&!it.removed){
   r.extra.hidden=false;
   if(!it.extraBuilt){it.extraBuilt=true;buildExtra(it,r.extra)}else syncExpanded(it);
  }else if(it.extraBuilt||r.extra.childElementCount){clearExtra(it);r.extra.hidden=true}
  for(const [id,row] of it.rows)row.box.disabled=state.saving||it.existing.has(id);
 }
 function plantJobs(){
  return state.items.filter(it=>!it.removed&&it.status==='ok'&&!it.planted&&(it.picked.size>0||it.metaDirty));
 }
 function paintMultiFoot(){
  const f=state.refs?.multiFoot;if(!f)return;
  const reading=state.items.some(it=>!it.removed&&it.status==='reading');
  f.plant.disabled=state.saving||reading;
  f.plant.textContent=state.saving?T('pli_m_planting'):T('pli_m_plant');
  f.msg.hidden=!state.error;f.msg.textContent=state.error||'';
 }
 function renderMulti(){
  dropObservers();
  const body=el('div','pliBody pliMulti');
  body.append(el('p','pliSay',T('pli_m_hint')));
  if(state.over){const over=el('p','pliSay',T('pli_m_over'));over.setAttribute('role','status');body.append(over)}
  const items=el('div','plmItems');
  for(const it of state.items){
   if(it.removed)continue;
   const card=el('div','plmItem'),headRow=el('div','plmHead');
   const status=el('p','plmStatus');
   const expand=button('plmSm',T('pli_m_expand'),()=>{if(state.saving)return;it.expanded=!it.expanded;paintItem(it)});
   const remove=button('plmSm',T('pli_m_remove'),()=>{if(state.saving)return;it.removed=true;it.expanded=false;paintItem(it);paintMultiFoot()});
   headRow.append(status,expand,remove);
   const nameWrap=el('label','plmNameWrap');
   const nameLab=el('span','pliFieldLabel',T('pli_nameLabel'));
   const nameInput=el('input','pliName plmName');nameInput.type='text';nameInput.maxLength=60;nameInput.autocomplete='off';nameInput.placeholder=T('pli_namePlaceholder');
   nameInput.oninput=()=>{it.nameTouched=true;it.name=nameInput.value;if(it.error)it.error='';if(state.error)state.error='';paintMultiFoot()};
   nameInput.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')e.preventDefault()};
   nameWrap.append(nameLab,nameInput);nameWrap.hidden=true;
   const meta=el('p','plmMeta');
   const err=el('p','pliMsg plmErr');err.hidden=true;
   const extra=el('div','plmExtra');extra.hidden=true;
   card.append(headRow,nameWrap,meta,err,extra);
   items.append(card);
   it.el=card;it.extraBuilt=false;it.rows=new Map();
   it.refs={card,status,meta,say:err,expand,remove,nameWrap,nameInput,extra,allBox:null,count:null};
  }
  body.append(items);
  const foot=el('div','pliFoot');
  const msg=el('p','pliMsg');msg.id='plmMsg';msg.setAttribute('role','alert');msg.hidden=true;
  const plant=button('pliPrimary',T('pli_m_plant'),()=>{if(!state.saving)void plantAll()});plant.id='plmPlant';
  foot.append(msg,plant);
  dialog.replaceChildren(head(T('pli_m_title')),body,foot);
  state.refs={multiFoot:{plant,msg}};
  for(const it of state.items)if(!it.removed)paintItem(it);
  paintMultiFoot();
  focusHead();
 }
 function renderMultiDone(){
  dropObservers();
  const body=el('div','pliBody pliCenter');
  const ok=el('p','pliDoneTitle',T('pli_m_done',{n:state.planted.length}));ok.setAttribute('role','status');ok.tabIndex=-1;body.append(ok);
  body.append(el('p','pliSay',T('pli_m_doneHint')));
  if(state.planted.length){
   const ul=el('ul','plmDoneList');
   for(const p of state.planted)ul.append(el('li','',p.name));
   body.append(ul);
  }
  const foot=el('div','pliFoot');
  if(state.planted.length===1&&state.planted[0].key){
   const p=state.planted[0];
   foot.append(button('pliPrimary',T('pli_openTree'),()=>{state.busy=false;closeDialog();if(typeof Composer==='object'&&Composer?.shut)Composer.shut();LT.go('/tree?t='+encodeURIComponent(p.key))}));
  }
  foot.append(button('pliLine',T('close'),closeDialog));
  dialog.replaceChildren(head(T('pli_m_title')),body,foot);focusHead();
 }
 async function plantOne(it){
  const existing=it.existing;
  let key=it.treeKey||'';
  const name=cut(it.name.trim()||it.title||T('pli_defaultName'),60);
  if(!name)throw new Error('no_name');
  if(!it.treeName)it.treeName=name;
  const chosen=it.videos.filter(v=>it.picked.has(v.id)).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  if(!chosen.length)return;
  for(let i=0;i<chosen.length;i+=LIMIT){
   const slice=chosen.slice(i,i+LIMIT);
   const chunk=slice.filter(v=>!existing.has(v.id)&&!it.addedIds.has('yt'+v.videoId));
   for(const v of slice)if(!chunk.includes(v))it.picked.delete(v.id);
   if(!chunk.length)continue;
   const moments=chunk.map(momentOf);
   if(!key){
    const got=await account.save({name:it.treeName||name,moments,keepMine:true});
    key=String(got?.key||'');if(!key)throw new Error('no_key');
    it.treeKey=key;
   }else{
    await account.add(key,moments);
   }
   for(const v of chunk){it.addedIds.add('yt'+v.videoId);it.addedVideos.push(v);it.picked.delete(v.id);existing.set(v.id,it.treeName||name)}
   try{await repairMeta(key,chunk);it.metaDirty=false}catch(e){it.metaDirty=true;throw e}
   try{await Store.load()}catch{}
  }
 }
 // 끊긴 뒤: 이미 심긴 영상을 트리에서 다시 세어, 다시 할 때 건너뛴다
 function countKept(it){
  const tree=treeOf(it.treeKey);
  if(tree)for(const v of it.videos){const mk='yt'+v.videoId;if(tree.moments.some(m=>m.momentKey===mk||m.id===mk)){if(!it.addedIds.has(mk)){it.metaDirty=true;it.addedIds.add(mk);it.addedVideos.push(v);it.picked.delete(v.id)}}}
 }
 // ---------- AI 창이 쓰는 길(maker.js): 읽기와 심기만 하고, 그리는 것은 그쪽에서 한다 ----------
 async function readList(raw){
  const p=parseYoutube(raw);if(!p||p.invalid)return {error:T('pli_badUrl')};
  let ok=false,status=0,data=null;
  try{const res=await fetch('/api/youtube/playlist?url='+encodeURIComponent(p.url),{headers:{accept:'application/json'},credentials:'same-origin'});status=res.status;data=await res.json().catch(()=>null);ok=res.ok}catch{}
  if(!ok)return {error:errorText(status,data)};
  if(!data||!Array.isArray(data.items))return {error:T('pli_unavailable')};
  const got=collectVideos(data);if(!got.videos.length)return {error:got.unreadable>0?T('pli_noneReadable',{n:got.unreadable}):T('pli_empty')};
  return {item:Object.assign(freshItem(p),{title:cut(data.title,60),videos:got.videos,unreadable:got.unreadable,remaining:got.remaining,limited:got.truncated})};
 }
 // 고른 영상 번호로 새 트리 한 그루. 끊겼으면 던지고, 같은 item 으로 다시 부르면 남은 것만 잇는다
 async function plantList(it,ids,name){
  await storeReady();it.name=name;it.picked=new Set(ids.filter(id=>!it.addedIds.has('yt'+id)));
  try{if(it.metaDirty&&it.treeKey){await repairMeta(it.treeKey,it.addedVideos);it.metaDirty=false}await plantOne(it)}
  catch(e){try{await Store.load()}catch{}if(it.treeKey)countKept(it);throw e}
  return it.treeKey;
 }
 async function plantAll(){
  if(state.saving||state.view!=='multi')return;
  if(!plantJobs().length){state.error=T('pli_m_needOne');paintMultiFoot();return}
  state.saving=true;state.busy=true;state.error='';
  for(const it of state.items)if(!it.removed)paintItem(it);
  paintMultiFoot();
  await storeReady();
  refreshExisting();
  const jobs=plantJobs();
  for(const it of jobs){
   if(it.removed)continue;
   try{
    if(it.metaDirty&&it.treeKey){await repairMeta(it.treeKey,it.addedVideos);it.metaDirty=false}
    await plantOne(it);
    if(it.treeKey&&!state.planted.some(p=>p.key===it.treeKey))state.planted.push({key:it.treeKey,name:it.treeName||it.name||it.title||T('pli_defaultName')});
    it.planted=true;it.error='';
   }catch(err){
    try{await Store.load()}catch{}
    refreshExisting();
    if(it.treeKey){
     countKept(it);
     if(!state.planted.some(p=>p.key===it.treeKey))state.planted.push({key:it.treeKey,name:it.treeName||it.name||it.title||T('pli_defaultName')});
    }
    it.error=T('pli_m_saveFail');
    const remaining=plantJobs().filter(x=>x!==it).length+1;
    state.error=state.planted.length?T('pli_m_partial',{n:state.planted.length,m:remaining}):T('pli_m_saveFail');
    state.saving=false;state.busy=false;state.view='multi';render();return;
   }
   paintItem(it);paintMultiFoot();
  }
  state.saving=false;state.busy=false;state.view='multiDone';render();
 }
 // 새 트리면 [n개로 트리 만들기], 있는 트리의 이름을 골랐으면 [n개 담기]
 const saveText=()=>!state.picked.size?state.metaDirty?T('pli_retry'):T('mk_make',{n:0}):state.partial?T('pli_partialRetry',{n:state.picked.size}):T(state.target||state.lockedKey?'pli_save':'mk_make',{n:state.picked.size});
 function renderPreview(){
  dropObservers();
  const body=el('div','pliBody'),steps=el('div','pliSteps'),line=(id,text)=>{const l=crew(id,'');l.done(text);steps.append(l);return l};
  const had=state.videos.filter(v=>state.existing.has(v.id)).length,gone=state.unreadable>0?' · '+T('pl_gone',{n:state.unreadable}):'',left=state.remaining>0?' · '+T('pl_left',{n:state.remaining}):state.limited?' · '+T('pli_limitedMax'):'';
  line('laugh',T('pl_got',{n:state.videos.length})+gone+left).classList.add('pliSummary');
  line('phones',had?T('pl_had',{n:had}):T('mk_done')).setAttribute('role','status');
  body.append(askForm(),steps);
  if(state.error){const msg=alertBox('preview',state.error);msg.textContent=state.error;body.append(msg)}
  // 목록 — 길면 나누어 그린다. 고른 수와 모두 고르기는 아직 안 그린 줄까지 센다.
  const list=el('ul','pliList mkGrid');rows=new Map();list.dataset.drawn='0';
  const loader=thumbLoader(body);rowObs=loader;
  const seq=++drawSeq;
  let at=0;
  const onToggle=(v,box)=>{
   const cap=capInfo().cap;
   if(box.checked){
    if(state.picked.size>=cap&&!state.picked.has(v.id)){box.checked=false;state.error=cap<MAX?T('pli_pickCap',{n:cap}):T('pli_limitedPick')}
    else{state.picked.add(v.id);if(!state.partial)state.error=''}
   }else{state.picked.delete(v.id);if(!state.partial)state.error=''}
   sync();
  };
  function addChunk(){
   if(seq!==drawSeq)return;
   const step=state.videos.length<=SYNC_ROWS?state.videos.length:CHUNK;
   const end=Math.min(state.videos.length,at+step),frag=document.createDocumentFragment();
   for(;at<end;at++){
    const v=state.videos[at],r=makeRow(v,{existing:state.existing,picked:state.picked,busy:state.busy,loader,onToggle,tile:true});
    frag.append(r.li);rows.set(v.id,r);
   }
   list.append(frag);state.drawn=at;
   if(at<state.videos.length)raf(addChunk);
   else{list.dataset.drawn='1';state.drawn=state.videos.length;state.rowsTotal=state.videos.length}
  }
  addChunk();
  body.append(list);
  // 아래: 담을 트리 · 저장 · 되돌리기
  const foot=el('div','mkFoot pliMake');
  let nameInput=null;
  if(state.lockedKey){
   foot.append(el('p','pliTargetNote',state.partial?T('pli_partialTarget',{x:targetTreeName()}):T('pli_treeLabel')+' · '+targetTreeName()));
  }else{
   // 이름을 쓰면 있는 트리가 나온다(담기 창의 이름 칸과 같다). 있는 트리의 이름을 고르면 거기에 이어 담고, 아니면 새 트리다.
   const own=Store.trees.filter(t=>t?.key&&Array.isArray(t.moments)&&t.moments.length&&t.kind==='basic');
   const names=el('datalist');names.id='pliTrees';names.append(...own.map(t=>Object.assign(el('option'),{value:t.name})));
   nameInput=el('input','wcSeek pliName');nameInput.type='text';nameInput.maxLength=60;nameInput.autocomplete='off';nameInput.setAttribute('list','pliTrees');nameInput.setAttribute('aria-label',T('treeName'));nameInput.placeholder=T('pli_namePlaceholder');nameInput.value=state.name;
   nameInput.oninput=()=>{
    state.name=nameInput.value;const was=state.target;state.target=own.find(t=>t.name===state.name.trim())?.key||'';
    if(state.error&&!state.partial)state.error='';
    if(state.target!==was){const {cap,used}=capInfo();if(trimPicked(cap)){for(const [id,row] of rows)row.box.checked=state.picked.has(id);state.error=cap>0?T('pli_treeCap',{a:used,n:cap}):T('pli_treeFull')}}
    sync();
   };
   nameInput.onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter'&&!e.isComposing){e.preventDefault();void saveRun()}};
   foot.append(nameInput,names);
  }
  const capP=el('p','pliCap');capP.hidden=!capNoteText();capP.textContent=capNoteText();
  const save=button('pliPrimary','',()=>{if(!state.busy)void saveRun()});save.id='pliSave';
  const canSave=state.picked.size>0||state.metaDirty;
  save.disabled=!canSave||state.busy;
  save.textContent=saveText();
  foot.append(save,capP);
  if(state.addedIds.size)foot.append(button('pliLine',state.busy?T('pli_saving'):T('pli_undo'),()=>{if(!state.busy)void undo()},T('pli_undo')));
  body.append(foot);dialog.replaceChildren(head(T('pli_bring')),body);
  state.refs={save,capP};
  sync();focusHead();
  function sync(){
   const c=state.refs;if(!c)return;
   const cap=capInfo().cap;
   c.save.disabled=!(state.picked.size>0||state.metaDirty)||state.busy||state.picked.size>cap;
   c.save.textContent=saveText();
   for(const row of rows.values())row.label.classList.toggle('off',!row.box.checked);
   if(c.capP){const note=capNoteText();c.capP.hidden=!note;c.capP.textContent=note}
   const msg=body.querySelector('.pliMsg[data-key=preview]');
   if(state.error){if(msg)msg.textContent=state.error;else{const m=alertBox('preview',state.error);body.insertBefore(m,body.children[2]||null)}}
   else if(msg)msg.remove();
  }
 }

 // ---------- 불러오기 (한 목록) ----------
 const errorText=(status,data)=>{
  const e=data?.error||{},reason=typeof e.details?.reason==='string'?e.details.reason:'';
  if(reason==='mix')return T('pli_mix');
  if(reason==='not_found')return T('pl_private');
  if(reason==='quota')return T('pli_quota');
  if(status===401)return T('pli_login');
  if(status===400||e.code==='youtube_playlist')return T('pli_badUrl');
  return T('pl_fail');
 };
 // 서버가 돌려준 목록에서 담을 수 있는 영상만 추린다. 1,000개를 넘으면 앞의 1,000개만 두고 남은 수를 따로 센다.
 function collectVideos(data){
  const videos=[],seen=new Set();let readable=0;
  for(const item of Array.isArray(data?.items)?data.items:[]){
   const videoId=String(item?.videoId||'').trim(),date=String(item?.uploadDate||'').trim();
   if(!VT.test(videoId)||!validDate(date)||seen.has(videoId))continue;
   seen.add(videoId);readable++;
   if(videos.length>=MAX)continue;
   videos.push({
    id:videoId,videoId,
    title:cut(item?.title,200)||T('pli_noTitle'),
    channelTitle:cut(item?.channelTitle,120),
    thumbnailUrl:typeof item?.thumbnailUrl==='string'?item.thumbnailUrl:'',
    date,
    durationSeconds:Number.isFinite(item?.durationSeconds)&&item.durationSeconds>=0?Math.round(item.durationSeconds):null
   });
  }
  const missing=Math.max(0,Math.floor(Number(data?.missing)||0)),skipped=Math.max(0,Math.floor(Number(data?.skipped)||0));
  return {videos,readable,unreadable:missing+skipped,remaining:Math.max(0,readable-MAX),truncated:data?.truncated===true};
 }
 async function storeReady(){try{await Store.ready();await Store.load()}catch{}}
 async function startList(raw,parsed){
  const order=++loadSeq;
  multiSeq++;drawSeq++;dropObservers();
  state.address=raw;state.parsed=parsed;state.view='loading';state.error='';state.addedIds=new Set();state.lockedKey='';state.partial=false;state.metaDirty=false;state.undone=false;state.busy=false;state.target='';state.saveTotal=0;
  showDialog();render();
  let ok=false,data=null,status=0;
  try{
   const res=await fetch('/api/youtube/playlist?url='+encodeURIComponent(parsed.url),{headers:{accept:'application/json'},credentials:'same-origin'});
   status=res.status;data=await res.json().catch(()=>null);ok=res.ok;
  }catch{}
  if(order!==loadSeq)return;
  if(!ok){state.view='fail';state.error=errorText(status,data);render();return}
  if(!data||!Array.isArray(data.items)){state.view='fail';state.error=T('pli_unavailable');render();return}
  await storeReady();
  if(order!==loadSeq)return;
  const existing=indexTrees(Store.trees);
  const {videos,readable,unreadable,remaining,truncated}=collectVideos(data);
  state.unreadable=unreadable;
  if(!videos.length){
   state.view='fail';state.error=unreadable>0?T('pli_noneReadable',{n:unreadable}):T('pli_empty');render();return;
  }
  state.videos=videos;state.existing=existing;state.found=readable;state.remaining=remaining;
  state.picked=new Set(videos.filter(v=>!existing.has(v.id)).map(v=>v.id));
  state.title=cut(data.title,60);state.name=state.title||T('pli_defaultName');
  state.limited=truncated||readable>MAX;
  state.view='preview';state.error='';render();
 }

 // ---------- 저장 (나누어 담기) ----------
 const momentOf=v=>({momentKey:'yt'+v.videoId,id:v.videoId,start:0,hit:0,end:Number.isFinite(v.durationSeconds)?v.durationSeconds:0,whole:true,out:false,note:'',memo:'',shape:'',vertical:v.durationSeconds!==null&&v.durationSeconds>0&&v.durationSeconds<=60,videoTitle:cut(v.title,200)});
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
  await storeReady();
  state.existing=indexTrees(Store.trees);
  for(const id of [...state.picked])if(state.existing.has(id))state.picked.delete(id);
  // 있던 트리는 그 순간과 합쳐 1,000개까지 — 저장 직전에 최신 트리로 한 번 더 자른다.
  let key=state.lockedKey||state.target||'';
  if(key){
   const t=treeOf(key),room=Math.max(0,MAX-(t?t.moments.length:0));
   if(trimPicked(room)){state.busy=false;state.error=room>0?T('pli_pickCap',{n:room}):T('pli_treeFull');render();return}
  }
  const chosen=state.videos.filter(v=>state.picked.has(v.id)).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  if(chosen.length){
   state.picked=new Set(chosen.map(v=>v.id));
   if(!key){state.createdNew=true;state.treeName=name}
   else if(!state.treeName)state.treeName=state.target?treeNameOf(key):(state.createdNew?name:'');
   if(state.createdNew&&!state.treeName)state.treeName=name;
   const total=state.addedIds.size+chosen.length;
   state.saveTotal=total;
   state.view='saving';state.progress={done:state.addedIds.size,total,title:'',wait:0};render();await tick();
   let failed=null;
   if(key&&state.addedIds.size&&state.metaDirty){try{await repairMeta(key,state.videos.filter(v=>state.addedIds.has('yt'+v.videoId)));state.metaDirty=false}catch(e){failed=e}}
   if(!failed)try{
    for(let i=0;i<chosen.length;i+=LIMIT){
     const slice=chosen.slice(i,i+LIMIT);
     state.existing=indexTrees(Store.trees);
     const chunk=slice.filter(v=>!state.existing.has(v.id)&&!state.addedIds.has('yt'+v.videoId));
     for(const v of slice)if(!chunk.includes(v))state.picked.delete(v.id);
     if(!chunk.length)continue;
     state.progress={done:state.addedIds.size,total,title:chunk[0].title,wait:0};renderSaving();await tick();
     const moments=chunk.map(momentOf);
     if(!key){
      const got=await account.save({name:state.treeName||name,moments,keepMine:true});
      key=String(got?.key||'');if(!key)throw new Error('no_key');
      state.lockedKey=key;state.createdNew=true;
     }else{
      await account.add(key,moments);state.lockedKey=key;
     }
     for(const v of chunk){state.addedIds.add('yt'+v.videoId);state.picked.delete(v.id)}
     state.progress.done=state.addedIds.size;
     state.existing=indexTrees(Store.trees);
     try{await repairMeta(key,chunk);state.metaDirty=false}catch(e){state.metaDirty=true;throw e}
     try{await Store.load()}catch{}
     state.existing=indexTrees(Store.trees);
    }
   }catch(err){failed=err}
   if(failed){
    try{await Store.load()}catch{}
    state.existing=indexTrees(Store.trees);
    if(key){
     const tree=treeOf(key);
     if(tree)for(const v of chosen){
      const mk='yt'+v.videoId;
      if(tree.moments.some(m=>m.momentKey===mk||m.id===mk)){if(!state.addedIds.has(mk))state.metaDirty=true;state.addedIds.add(mk);state.picked.delete(v.id)}
     }
     if(!tree){try{const rec=await ServerApi.record(key);for(const v of chosen){const mk='yt'+v.videoId;if((rec?.moments||[]).some(m=>m.id===mk)){if(!state.addedIds.has(mk))state.metaDirty=true;state.addedIds.add(mk);state.picked.delete(v.id)}}}catch{}}
    }
    state.lockedKey=key||state.lockedKey;state.partial=state.addedIds.size>0;state.busy=false;
    if(!state.picked.size&&!state.metaDirty&&state.addedIds.size){await finishDone();return}
    state.view='preview';
    const total=state.saveTotal||state.addedIds.size;
    state.error=state.addedIds.size?(state.picked.size?T('pli_partial',{total,a:state.addedIds.size,b:state.picked.size}):T('pli_metaRetry',{total,a:state.addedIds.size})):T('pli_partialNone');
    render();return;
   }
  }else if(state.metaDirty&&key){
   state.view='saving';state.progress={done:state.addedIds.size,total:state.addedIds.size,title:'',wait:0};render();await tick();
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
  multiSeq++;drawSeq++;dropObservers();
  if(!Store.nick){store.write(raw);if(!document.getElementById('join')?.open)LT.login();return}
  if(parsed.invalid){state.address=raw;state.parsed=parsed;state.view='fail';state.error=T('pli_badUrl');showDialog();render();return}
  if(dialog.open&&state.address===raw&&(state.view==='preview'||state.view==='loading'||state.view==='choice'))return;
  state=Object.assign(fresh(),{address:raw,parsed});
  if(parsed.watch){state.view='choice';showDialog();render();return}
  void startList(raw,parsed);
 }
 function openInput(info){
  if(!Store.nick){store.write(info.raw);if(!document.getElementById('join')?.open)LT.login();return}
  if(info.kind==='multi'){startMulti(info);return}
  detect(info.parsed,info.raw);
 }
 function checkAddress(){
  if(bypass)return;const a=address();if(!a)return;
  const raw=a.value.trim(),info=parseInput(raw);
  if(!info)return;
  if(raw===lastRaw&&dialog.open)return;
  lastRaw=raw;
  if(!Store.nick){store.write(info.raw);if(!document.getElementById('join')?.open)LT.login();return}
  openInput(info);
 }
 document.addEventListener('input',e=>{
  if(bypass||e.target!==address())return;
  if(!parseInput(address().value))return;
  e.stopImmediatePropagation();e.stopPropagation();
  clearTimeout(openTimer);openTimer=setTimeout(()=>{lastRaw='';checkAddress()},0);
 },true);
 document.addEventListener('keydown',e=>{
  if(bypass||e.target!==address()||e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  if(!parseInput(address().value))return;
  e.preventDefault();e.stopImmediatePropagation();e.stopPropagation();
  clearTimeout(openTimer);openTimer=setTimeout(()=>{lastRaw='';checkAddress()},0);
 },true);
 document.addEventListener('paste',e=>{
  if(bypass||e.target!==address())return;
  let pasted='';
  try{pasted=typeof e.clipboardData?.getData==='function'?e.clipboardData.getData('text/plain'):''}catch{}
  if(pasted&&splitParts(pasted).length>1&&parseInput(pasted)){
   e.preventDefault();
   const a=address();a.value=pasted.trim().replace(/\s+/g,' ');
   bypass=true;try{a.dispatchEvent(new Event('input',{bubbles:true}))}finally{bypass=false}
   clearTimeout(openTimer);lastRaw='';openTimer=setTimeout(()=>checkAddress(),0);
   return;
  }
  setTimeout(()=>{if(!parseInput(address().value)||dialog.open)return;lastRaw='';checkAddress()},0);
 },true);
 function restorePending(){
  if(!Store.nick)return;
  const raw=store.read();if(!raw)return;
  const info=parseInput(raw);
  if(!info){store.clear();return}
  store.clear();
  const put=()=>setTimeout(()=>{const a=address();if(!a)return;a.value=raw;state=fresh();openInput(info)},40);
  if(typeof Composer==='object'&&!Composer.on)void Composer.open().then(ok=>ok&&put());else put();
 }
 dialog.addEventListener('cancel',e=>{if(state.busy){e.preventDefault();e.stopPropagation()}});
 dialog.addEventListener('close',()=>{if(!state.busy)clear()});
 try{const j=document.getElementById('join');if(j)j.addEventListener('close',()=>setTimeout(restorePending,30))}catch{}
 if(typeof Store==='object'&&Store.ready)Store.ready().then(()=>setTimeout(restorePending,30));

 return {
  parseYoutube,readList,plantList,ask,open:()=>{if(!Composer.on)Composer.open()},close:closeDialog,
  opened(){lastRaw='';},
  shut(){closeDialog();if(!state.busy)clear();else clear()},
  state:()=>state,
  get on(){return dialog.open}
 };
})();
globalThis.PlaylistImport=PlaylistImport;
$('listGo').onclick=()=>PlaylistImport.ask();

