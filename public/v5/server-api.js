// 러브트리 5 (2 연결): 4.x 서버에 붙는 층. account.js 의 call(method,data) 약속을 sample-api.js 와 똑같이 지킨다.
// - 로그인·세션은 4.x 그대로(/auth/login · /auth/logout · /api/account). 별명 입력은 쓰지 않는다.
// - 트리는 4.1 이 읽는 같은 워크스페이스(/api/workspace)에 4.1 형식으로 저장한다. 같은 계정이면 4.1 과 5 에서 같은 트리가 보인다.
// - 둘러보기는 공개 순간(/api/public/moments)만, 남의 트리는 공개 링크(/api/public/shares/<id>)로만 연다.
// - 4.x 에 칸이 없는 5 전용 값(멈춤 지점·모양·세로·메모·서랍·보기 모양)은 이 기기의 localStorage 에만 둔다.
// 바꾸는 일의 규칙(값 다듬기·권한)은 샘플 층(SampleApi.run)을 그대로 쓰고, 바뀐 트리만 4.1 형식으로 옮겨 서버에 보낸다.
'use strict';
const ServerApi=(()=>{
 const YT=/(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/;
 const SHARE=/^[A-Za-z0-9_-]{20,64}$/;
 // #3192: 메모를 담은 링크의 열쇠는 주소의 # 뒤로 온다. 화면이 읽자마자 주소에서 걷어 이 탭에만 두므로, 주소창을 복사하거나 다시 보내면 메모가 빠진다.
 const MEMO_HASH=/^#m=([A-Za-z0-9_-]{32,64})$/,MEMO_AT='lt5.linkMemo';
 const memoKeys=(()=>{
  let kept={};
  try{const v=JSON.parse(sessionStorage.getItem(MEMO_AT)||'{}');if(v&&typeof v==='object'&&!Array.isArray(v))kept=v}catch{}
  try{
   const hit=MEMO_HASH.exec(location.hash||'');
   if(hit){
    const id=new URLSearchParams(location.search).get('t')||'';
    history.replaceState(history.state,'',location.pathname+location.search);
    if(SHARE.test(id)){kept={...kept,[id]:hit[1]};sessionStorage.setItem(MEMO_AT,JSON.stringify(kept))}
   }
  }catch{}
  return kept
 })();
 const NEXT_KEY='lt5.next';
 // #3073: 공용 로그인 화면이 지금 화면 언어로 뜨게 lang=xx 를 붙인다(lang.js 의 Lang.now, 여섯 말만).
 const LOGIN_LANGS=['ko','en','ja','es','pt','th'];
 const loginLang=()=>{try{return typeof Lang==='object'&&LOGIN_LANGS.includes(Lang.now)?Lang.now:''}catch{return ''}};
 const LEMONS=['wave','heart','sleep','laugh','glasses','phones'];
 // 샘플 규칙이 돌아가는 쪽에서 쓰는 이름. 서버 모드에서 남과 비교하는 일은 없으므로 한 이름이면 된다.
 const ME='me';
 let mode='';        // '' 아직 모름 · 'server' · 'none'(4.x 서버가 없다 → 샘플 층)
 let trouble='';     // '' 정상 · 'server'(5xx·계약 밖 응답) · 'offline'(연결 실패) — 화면은 빈 대신 다시 시도·로그인 안내를 보여 준다(#3067)
 let me=null;        // {name, characterId}
 let doc=null;       // {revision, subject, trees}
 let domain=null;
 let shares=null;    // 내 공개 트리: treeId → shareId (4.1 이 알려 준다)
 let shareVideo=null; // 그 주소가 영상만일 때의 treeId. shareFor 가 돌려주는 값은 바꾸지 않는다.
 let writesBlocked=false; // 다른 탭에서 나갔거나 회원이 바뀐 뒤 이 탭이 다시 확인되기 전에는 저장하지 않는다

 class Stop extends Error{constructor(status){super(String(status));this.status=status}}
 const fail=status=>new Stop(status);

 // ---------- 서버와 말하기 ----------
 let refreshing=null;
 // #3063 쓰기 제한·정지 거절은 화면이 한 곳에서 안내하도록 신호를 한 번 보낸다. 조용한 요청은 보내지 않는다.
 const SANCTION_CODES=new Set(['member_write_restricted','account_suspended']);
 function notifySanction(code,status=403){
  const value=String(code||'');if(!SANCTION_CODES.has(value))return false;
  try{
   if(typeof globalThis.dispatchEvent==='function'&&typeof CustomEvent==='function')globalThis.dispatchEvent(new CustomEvent('lovetree:sanction',{detail:{code:value,status:Number(status)||403}}));
  }catch{}
  return true
 }
 async function refresh(){
  refreshing??=fetch('/auth/refresh',{method:'POST',credentials:'same-origin'}).then(r=>r.ok).catch(()=>false).finally(()=>{refreshing=null});
  return refreshing;
 }
 // #3135: 5.1 의 읽기가 '지금 붐빈다'(503 server_busy)는 답을 받으면, 서버가 알려 준 만큼(조금씩 다르게) 기다렸다가 저절로 한 번만 다시 묻는다.
 // 쓰기에는 쓰지 않는다. 기다리는 동안 다른 화면으로 갔으면 다시 묻지 않는다.
 const spot=()=>String(location.pathname||'').replace(/\/+$/,'')+(String(location.search||'').match(/[?&](?:t|g|n|b|play)=[^&]*/g)||[]).join('');
 async function patient(send){
  const from=spot(),res=await send();
  if(!FIVE_ONE()||res.status!==503||typeof res.clone!=='function')return res;
  const error=(await res.clone().json().catch(()=>null))?.error;
  if(error?.code!=='server_busy')return res;
  const seconds=Math.min(10,Math.max(1,Number(res.headers.get('retry-after'))||Number(error.retryAfterSeconds)||3));
  await new Promise(done=>setTimeout(done,seconds*1000*(1+Math.random()*.5)));
  return spot()===from?send():res;
 }
 let playsHeld=null;   // #3135: 막 받은 내 놀이 기록 한 벌. 무엇이든 쓰면 버린다.
async function http(path,{method='GET',body,retry=true,first=true,headers={},silent=false,keepalive=false,beforeSend}={}){
  if(writesBlocked&&method!=='GET'){const e=fail(401);e.code='session_moved';throw e}
  // #3182: 5.1 은 처음 담거나 쓰기 전에 약관 동의를 한 번 묻는다(/v51/agree.js). 5 에는 Agree 가 없어 그대로 지나간다.
  if(globalThis.Agree&&!await globalThis.Agree.gate(path,{method,body,silent}))throw Object.assign(fail(503),{code:'agreement_needed'});
  const init={method,credentials:'same-origin',headers:{accept:'application/json',...headers}};
  if(body!==undefined){init.headers['content-type']='application/json';init.body=JSON.stringify(body)}
  // 이탈 직전의 구간 저장도 이어 보낸다. 큰 트리는 전송 한도 때문에 일반 저장을 유지한다.
  if(keepalive&&(typeof Blob!=='function'?String(init.body??'').length<=20000:new Blob([init.body]).size<=65536))init.keepalive=true;
  let res;
  // 5.1 담기는 순간과 메모를 보내고 목록을 다시 읽어야 끝난다. 응답이 끊겨도 창을 계속 잠가 두지 않는다.
  if(FIVE_ONE()&&typeof Composer==='object'&&Composer.saving&&typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'){
   const write=(method==='PATCH'&&path==='/api/workspace')||(method==='PUT'&&path==='/api/v5/tree-extras');
   const read=method==='GET'&&['/api/workspace','/api/v5/tree-extras','/api/community/me/public-trees',
    '/api/community/moment-stats','/api/v5/plays','/api/account/handle'].includes(path.split('?')[0]);
   if(write||read)init.signal=AbortSignal.timeout(15000);
  }
  if(method!=='GET')playsHeld=null;
  beforeSend?.(); // 약관 확인을 기다렸거나 다시 보내는 경우에도 전송 직전에 검사한다.
  try{res=method==='GET'?await patient(()=>fetch(path,init)):await fetch(path,init)}catch{throw fail(503)}finally{if(method!=='GET')playsHeld=null}
  // 4.1 과 같이: 접속 열쇠가 끝났으면 한 번만 새로 받아 다시 묻는다.
  if(res.status===401&&retry&&path.startsWith('/api/')&&await refresh())return http(path,{method,body,retry:false,first,headers,silent,keepalive,beforeSend});
  const type=res.headers.get('content-type')||'';
  const data=type.includes('application/json')?await res.json().catch(()=>null):null;
  if(init.signal?.aborted)throw fail(503);
  // #3376 처음 저장하는 회원: 빈 기록을 먼저 만들고 같은 것을 한 번만 다시 보낸다(5.1).
  if(first&&FIVE_ONE()&&method!=='GET'&&res.status===409&&data?.error?.code==='workspace_required'){
   const made=await import('/v51/first-record.mjs').then(m=>m.firstRecord({silent})).catch(()=>0);
   if(made){if(doc&&!doc.revision)doc.revision=made;return http(path,{method,body,retry,first:false,headers,silent,keepalive,beforeSend})}
  }
  if(!res.ok){const e=fail(res.status);e.code=data?.error?.code||'';e.detail=data?.error||null;if(!silent&&SANCTION_CODES.has(e.code)){e.signaled=true;notifySanction(e.code,res.status)}throw e}
  // #3213: 남의 별명이 오는 공개 응답에서 함께 온 캐릭터를 기억한다(5.1). 내 기록처럼 큰 답은 훑지 않는다.
  if(data&&FIVE_ONE()&&/^\/api\/(?:community|public|v5\/(?:lovees|people|kin))(?:[/?]|$)/.test(path))learn(data);
  return data;
 }

 // 로컬 정적 미리 보기(파일 열기·localhost)인가 — 여기서는 서버가 없으면 조용히 샘플 층으로 간다.
 const localPreview=()=>{try{const h=String(location.hostname||'');return location.protocol==='file:'||h===''||h==='localhost'||h==='127.0.0.1'||h==='::1'||h==='[::1]'}catch{return false}};
 // 이 주소 뒤에 4.x 서버가 있는가. JSON 으로 답하면 있다(로그인 안 했으면 401 JSON). 미리 보기 서버처럼 HTML 이나 404 면 없다.
 // #3067: 5xx(게이트웨이 502 포함)나 연결 실패는 '서버 없음'이 아니라 '지금 응답 못 함'이다 — trouble 에 남겨 화면이 빈 채 남지 않게 한다.
 async function probe(){
  if(mode)return mode==='server'&&!trouble;
  try{
   const signal=(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')?AbortSignal.timeout(15000):undefined;
   const res=await fetch('/api/account',{credentials:'same-origin',headers:{accept:'application/json'},...(signal?{signal}:{})});
   const json=(res.headers.get('content-type')||'').includes('application/json');
   if(json&&[200,401,403].includes(res.status)){
    mode='server';trouble='';
    if(globalThis.Agree)globalThis.Agree.hint(res.status===200&&(await res.json().catch(()=>null))?.agreement===true);
    me=res.status===200?await person():null;
    return true;
   }
   mode='none';
   trouble=(res.status>=500||json)?'server':'';
  }catch{
   mode='none';trouble=localPreview()?'':'offline';
  }
  return false;
 }
 async function person(){
  let handle='',got=null;
  try{got=await http('/api/account/handle');handle=got?.handle||''}catch{}
  myHandle=handle;if(got&&FIVE_ONE())syncFace(handle,got.characterId);
  return {name:handle||T('me'),characterId:lemon()};
 }
 // ---------- #3213 캐릭터(5.1): 고른 것은 서버에 두고, 남의 것은 서버가 별명과 나란히 준 것만 쓴다 ----------
 // faces: 별명 → 캐릭터. 서버가 준 것만 기억하고, 고르지 않은 러비는 여기에 없다(화면은 이름 첫 글자를 보인다).
 const FACES=[...LEMONS,'rewind'],pickable=()=>FIVE_ONE()?FACES:LEMONS,faces=new Map(),FACE_OWNER='lt72.faceOwner';
 let myFace='',myHandle='';
 const localFace=()=>{try{const v=localStorage.getItem('lt5.lemon');return FACES.includes(v)?v:''}catch{return ''}};
 const keepFace=(handle,id)=>{myFace=id;try{localStorage.setItem('lt5.lemon',id);localStorage.setItem(FACE_OWNER,handle)}catch{}faces.set(handle.toLowerCase(),id)};
 function learn(v,depth=0){
  if(!v||typeof v!=='object'||depth>7)return;
  if(Array.isArray(v)){for(const x of v)learn(x,depth+1);return}
  const note=(h,c)=>{if(typeof h==='string'&&h&&FACES.includes(c))faces.set(h.toLowerCase(),c)};
  note(v.handle,v.characterId);note(v.authorHandle,v.authorCharacterId);
  if(v.faces&&typeof v.faces==='object'&&!Array.isArray(v.faces))for(const h of Object.keys(v.faces))note(h,v.faces[h]);
  for(const k of Object.keys(v))if(v[k]&&typeof v[k]==='object')learn(v[k],depth+1)
 }
 // 로그인하면 서버의 것을 받는다. 이 기기에만 있던 전의 고른 값은 한 번 올린다. 이 기기의 값이 다른 회원이 고른 것이면 올리지도 보이지도 않는다.
 function syncFace(handle,face){
  if(!handle)return;
  if(FACES.includes(face))return keepFace(handle,face);
  let owner='';try{owner=localStorage.getItem(FACE_OWNER)||''}catch{}
  const mine=localFace();
  if(owner&&owner!==handle){myFace=LEMONS[0];return}
  myFace=mine;
  if(mine&&!owner)http('/api/v5/character',{method:'PUT',body:{characterId:mine},silent:true}).then(()=>keepFace(handle,mine),()=>{})
 }

 // ---------- 이 기기에만 두는 5 전용 값 ----------
 const extraKey=()=>'lt5.extra.'+(doc?.subject||'');
 function extras(key=extraKey()){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v&&typeof v==='object'&&v.trees?v:{trees:{}}}catch{return {trees:{}}}}
 function setExtras(v,key=extraKey()){try{localStorage.setItem(key,JSON.stringify(v));return true}catch{return false}}
 function lemon(){if(FIVE_ONE()&&myFace)return myFace;try{const v=localStorage.getItem('lt5.lemon');return pickable().includes(v)?v:LEMONS[0]}catch{return LEMONS[0]}}

 // ---------- #3000 묶음 C: 트리 전용 값(표 lovetree_v5_tree_extras)과 주고받기 ----------
 // 기기 캐시(extras())는 그대로 두고, 서버가 답하면 서버 값으로 캐시를 채운다(서버 우선). 쓰기는 보낸 뒤 서버에도 알린다.
 // #3093: 기다리는 동안 바뀐 값을 옛 답으로 덮지 않으려고, 같은 기기 칸에 트리마다 두 가지를 더 적는다(탭끼리도 보인다).
 //  · rev[트리]    : 기기에서 고치거나 서버에 보내기를 마칠 때마다 바뀌는 표시. 물어본 사이에 바뀌었으면 그 답은 옛것일 수 있다.
 //  · unsent[트리] : 고쳤지만 서버가 아직 받지 않은 칸 {n, body}. 새로 고쳐도 남아 다시 보내고, 서버 답 위에 얹는다.
 const pulled=new Set(),pulling=new Map(),bare=new Set();   // bare: 서버에 아직 줄이 없는 트리
 let stampSeq=0;
 const stamp=()=>Date.now().toString(36)+'-'+(++stampSeq)+'-'+Math.random().toString(36).slice(2,8);
 // 바뀐 칸만 얹는다. 순간 값은 순간마다 칸별로 합친다(null 이면 지운다).
 function patchExtras(base,part){
  const out={...(base||{}),...(part||{})};
  if(part?.moments&&typeof part.moments==='object'){
   const ms={...(base?.moments||{})};
   for(const [k,m] of Object.entries(part.moments)){if(m===null)delete ms[k];else if(m&&typeof m==='object')ms[k]={...(ms[k]||{}),...m}}
   out.moments=ms;
  }
  return out;
 }
 // 고치기 전과 뒤(extrasOf 모양)를 견줘 바뀐 칸만 고른다. 구간(start·hit·end·whole)은 한 벌로 다닌다.
 function changedExtras(was,now){
  const part={},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const k of Object.keys(now))if(k!=='moments'&&!same(was[k],now[k]))part[k]=now[k];
  const ms={};
  for(const [k,m] of Object.entries(now.moments||{})){
   const old=was.moments?.[k];
   if(!old){ms[k]=m;continue}
   const row={};for(const f of Object.keys(m))if(!same(old[f],m[f]))row[f]=m[f];
   if(old.feel&&!m.feel)row.feel='';      // 낱말을 뺀 것도 보낸다
   if(['start','hit','end','whole'].some(f=>f in row))for(const f of ['start','hit','end','whole'])row[f]=m[f];
   if(Object.keys(row).length)ms[k]=row;
  }
  for(const k of Object.keys(was.moments||{}))if(!(k in (now.moments||{})))ms[k]=null;
  if(Object.keys(ms).length)part.moments=ms;
  return part;
 }
 function markUnsent(all,id,body){
  if(!body)return;
  const n=stamp();
  all.unsent={...(all.unsent||{}),[id]:{n,body:patchExtras(all.unsent?.[id]?.body,body)}};
  all.rev={...(all.rev||{}),[id]:n};
 }
 // 기기에서 고친 칸을 최신 기기 값에 얹고 '아직 안 보냄'으로 적는다(읽기와 쓰기 사이에 기다림이 없다).
 // 기기 칸에 적지 못했으면(저장 공간 없음) 보낼 값을 돌려준다.
 // 어느 칸을 마지막으로 고친 것이 어느 저장인지 센다. 늦게 온 답이 그 뒤에 고친 칸을 옛 값으로 되돌리지 않게 한다(#3281).
 const touch=new Map();let touchN=0;
 const cells=part=>[...Object.keys(part||{}).filter(k=>k!=='moments').map(k=>[k]),...Object.entries(part?.moments||{}).flatMap(([k,m])=>m&&typeof m==='object'?Object.keys(m).map(f=>['moments',k,f]):[['moments',k]])];
 const touched=(id,part)=>{const n=++touchN;for(const c of cells(part))touch.set(JSON.stringify([id,...c]),n);return n};
 function lastTouched(id,part,n){
  const out={};
  for(const c of cells(part)){
   if(touch.get(JSON.stringify([id,...c]))!==n)continue;
   if(c.length===1)out[c[0]]=part[c[0]];
   else{out.moments??={};if(c.length===2)out.moments[c[1]]=part.moments[c[1]];else(out.moments[c[1]]??={})[c[2]]=part.moments[c[1]][c[2]]}
  }
  return out
 }
 function keepExtras(id,part){
  touched(id,part);
  const all=extras(),had=!!all.trees[id]?.kind;
  all.trees[id]=patchExtras(all.trees[id],part);
  // 서버에 줄이 없거나 처음 올리기 전이면 기기 값을 통째로, 아니면 바뀐 칸만 보낸다 — 다른 기기가 고친 칸을 옛 값으로 덮지 않게.
  let imported=false;try{imported=localStorage.getItem('lt5.extrasImported.'+(doc?.subject||''))==='1'}catch{}
  const whole=bare.has(id)||(had&&!pulled.has(id)&&!imported);
  const body=serverExtrasOf(whole?all.trees[id]:part);
  markUnsent(all,id,body);
  return setExtras(all)?null:body;
 }
 function serverExtrasOf(e){
  if(!e||typeof e!=='object')return null;
  const out={};
  if(typeof e.kind==='string'&&e.kind)out.kind=e.kind;
  // 서버가 받는 모양 이름만 보낸다(서버 V5_TREE_SKINS 와 같은 목록 — 'path'(길)도 12-20 에, 5.1 의 'blossom'(벚꽃)·'starry'(별밤)도 12-22 에 들어갔다).
  // /v5/ 는 두 모양을 그리지 못해 'love' 로 보여 주지만, 저장된 값은 그대로 다시 보내 덮지 않는다.
  const SKIN_OK=['love','bloom','vine','list','mind','index','cells','board','calendar','lp','book','shelf','statue','wall','path','play','shorts','blossom','starry'];
  if(typeof e.skin==='string'&&(e.skin===''||SKIN_OK.includes(e.skin)))out.skin=e.skin;
  if(typeof e.genre==='string')out.genre=e.genre;
  if(typeof e.memoOpen==='boolean')out.memoOpen=e.memoOpen;
  if(typeof e.memoTake==='boolean')out.memoTake=e.memoTake;
  if('anniversaryDate' in e)out.anniversaryDate=e.anniversaryDate||null;
  const stay=typeof e.stayMomentKey==='string'?e.stayMomentKey:(typeof e.stay==='string'?e.stay:'');
  if(stay)out.stayMomentKey=stay;
  if(e.play&&typeof e.play==='object'&&!Array.isArray(e.play))out.play=e.play;
  if(e.looks&&typeof e.looks==='object'&&!Array.isArray(e.looks))out.looks=e.looks;
  if(Array.isArray(e.loose)){const loose=e.loose.map(x=>({memoKey:String(x?.memoKey||''),text:String(x?.text||''),from:String(x?.from||'')})).filter(x=>x.text);out.loose=loose}
  if(e.moments&&typeof e.moments==='object'&&!Array.isArray(e.moments)){
   const ms={};
   for(const [k,m] of Object.entries(e.moments)){
    if(!m||typeof m!=='object'||Array.isArray(m))continue;
    const row={};for(const f of ['start','hit','end','whole','out','memo','ticks','shape','feel','vertical','people','year','at'])if(m[f]!==undefined)row[f]=m[f];
    if(Object.keys(row).length)ms[k]=row
   }
   if(Object.keys(ms).length)out.moments=ms
  }
  return Object.keys(out).length?out:null
 }
 function fromServerExtras(x,local){
  const base=local&&typeof local==='object'?{...local}:{};
  if(!x)return base;
  if(x.kind)base.kind=x.kind;
  if(typeof x.skin==='string'&&x.skin)base.skin=x.skin;
  else if(x.skin===''&&base.skin==='mind')base.skin='';      // #3063: 서버에는 고른 모양이 없다. 기기의 mind 는 고르지 않은 트리에 채워 두던 값이다
  base.genre=x.genre||'';base.memoOpen=x.memoOpen===true;base.memoTake=x.memoTake===true;
  if('anniversaryDate' in x)base.anniversaryDate=x.anniversaryDate||null;
  base.stayMomentKey=x.stayMomentKey||'';if(base.stayMomentKey)base.stay=base.stayMomentKey;
  if('looks' in x)base.looks=x.looks&&typeof x.looks==='object'?x.looks:{};
  if('loose' in x)base.loose=Array.isArray(x.loose)?x.loose:[];
  if(x.play)base.play=x.play;
  if(x.moments&&typeof x.moments==='object'){base.moments={...(base.moments||{})};for(const [k,m] of Object.entries(x.moments))if(m&&typeof m==='object')base.moments[k]={...(base.moments[k]||{}),...m}}
  return base
 }
 // 내 트리들의 서버 값을 읽어 기기 캐시에 반영한다. 실패하면 기기 값 그대로.
 // 이미 묻고 있는 트리는 다시 묻지 않는다. 다만 기기에 값이 없는 트리는 그 답을 함께 기다린다.
 async function pullExtras(ids){
  const jobs=[];
  for(const id of ids){
   if(!id||pulled.has(id))continue;
   const on=pulling.get(id);
   if(on){if(!extras().trees[id]?.kind)jobs.push(on);continue}
   const job=pullOne(id).catch(()=>{}).finally(()=>{pulling.delete(id)});
   pulling.set(id,job);jobs.push(job);
  }
  await Promise.all(jobs)
 }
 async function pullOne(id){
  const subject=doc.subject,key=extraKey();
  for(let turn=0;turn<3;turn++){
   const rev=extras(key).rev?.[id];
   const got=(await http('/api/v5/tree-extras?treeId='+encodeURIComponent(id)))?.extras||null;
   if(!me||(doc&&doc.subject!==subject)||pulled.has(id))return;
   // #3093: 답을 받은 뒤 최신 기기 값을 다시 읽어 이 트리만 합친다.
   const all=extras(key),mine=all.trees[id],moved=all.rev?.[id]!==rev;
   settle(all,key,id,got);
   if(!got){
    bare.add(id);
    // 줄이 없던 트리를 그사이 고쳤으면 바뀐 칸만 갔을 수 있다 — 기기 값을 통째로 보낸다.
    if(moved&&mine){markUnsent(all,id,serverExtrasOf(mine));setExtras(all,key);void sendExtras(id,null,{silent:true}).catch(()=>{})}
    return;
   }
   bare.delete(id);
   if(moved)continue;        // 기다리는 동안(이 탭·다른 탭) 바뀌었다 — 옛 답일 수 있어 버리고 다시 묻는다
   const next=patchExtras(fromServerExtras(over(all,id,got),mine),all.unsent?.[id]?.body);
   // 기기에만 있고 서버 줄에는 없는 순간 값(예: 옮겨 온 순간)은 서버에도 올린다.
   const here=new Set((doc?.trees.find(t=>t.id===id)?.moments||[]).map(m=>m.id)),only={};
   for(const [k,m] of Object.entries(mine?.moments||{}))if(here.has(k)&&!got.moments?.[k])only[k]=m;
   const extra=serverExtrasOf({moments:only}),before=JSON.stringify(mine);
   all.trees[id]=next;markUnsent(all,id,extra);
   if(extra||JSON.stringify(next)!==before)setExtras(all,key);
   pulled.add(id);
   if(extra)void sendExtras(id,null,{silent:true}).catch(()=>{});
   return;
  }
 }
 // 기기에 값이 없는 트리를 고치거나 열기 전에 서버 값을 먼저 받는다 — 빈 기본값이 서버 값을 덮지 않게.
 async function extrasReady(id){
  if(!id||pulled.has(id)||bare.has(id)||extras().trees[id]?.kind||!(doc?.trees||[]).some(t=>t.id===id))return;
  await pullExtras([id])
 }
 // 같은 트리에 보내는 일은 탭이 여럿이어도 한 줄로 선다 — 먼저 보낸 옛 값이 나중에 닿지 않게.
 function oneAtATime(name,work){
  const locks=typeof navigator==='object'&&navigator?navigator.locks:null;
  if(!locks?.request)return work();
  let got=false;
  const signal=(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')?AbortSignal.timeout(8000):undefined;
  return locks.request(name,signal?{signal}:{},()=>{got=true;return work()}).catch(e=>{if(got)throw e;return work()})
 }
 const lanes=new Map();
 function inLane(lane,work){
  const run=(lanes.get(lane)||Promise.resolve()).then(()=>oneAtATime(lane,work));
  const rest=run.then(()=>{},()=>{}).then(()=>{if(lanes.get(lane)===rest)lanes.delete(lane)});
  lanes.set(lane,rest);
  return run
 }
 // 아직 안 보낸 칸을 서버에 보낸다. 서버가 거절하면 오류를 올린다. 429·503·연결 실패는 표시가 남아 다음에 다시 보낸다.
 function sendExtras(id,direct=null,opt={}){
  const key=extraKey(),silent=opt?.silent===true;
  return inLane(key+' '+id,()=>sendNow(key,id,direct,silent))
 }
 async function sendNow(key,id,direct,silent=false){
  const row=extras(key).unsent?.[id],body=row?row.body:direct;
  if(!body||!me)return;
  const put=x=>http('/api/v5/tree-extras',{method:'PUT',body:{treeId:String(id),extras:x},...(silent?{silent:true}:{})}).then(got=>{rowAt.set(String(id),got?.extras?.updatedAt||'');return got});
  const done=()=>{
   const all=extras(key);
   if(!row||all.unsent?.[id]?.n!==row.n)return;   // 그사이 또 고쳤으면 표시를 남긴다
   delete all.unsent[id];all.rev={...(all.rev||{}),[id]:stamp()};setExtras(all,key)
  };
  try{
   try{await put(body)}
   catch(e){
    // 보내기 전에 지운 순간이 섞여 있으면 서버가 통째로 거절한다 — 남은 순간만 다시 보낸다.
    const here=new Set((doc?.trees.find(t=>t.id===id)?.moments||[]).map(m=>m.id));
    const left=Object.entries(body.moments||{}).filter(([k])=>here.has(k)),stay=!body.stayMomentKey||here.has(body.stayMomentKey);
    if(e.status!==400||!here.size||(stay&&left.length===Object.keys(body.moments||{}).length))throw e;
    const less={...body,moments:Object.fromEntries(left)};
    if(!left.length)delete less.moments;
    if(!stay)delete less.stayMomentKey;
    if(Object.keys(less).length)await put(less);
   }
   bare.delete(id);done()
  }catch(e){
   // 다시 보내도 받지 않을 값: 이 화면에서는 기기 값을 그대로 두고, 다음에 열 때 서버 값을 따른다.
   if([400,403,404,413].includes(e.status)){pulled.add(id);done()}
   throw e
  }
 }
 // ---------- 고른 꾸미기(looks) ----------
 // 꾸미기를 통째로 보내면 서버도 통째로 바꾼다. 이 기기가 아는 looks 를 그대로 보내면 다른 기기가 바꾼 다른 칸(다른 순간의 모양)이 사라진다(#3376).
 // 그래서 고른 칸만 picks[트리]={n,cells,out,at} 에 적어 두고 그 칸만 보낸다(서버의 lookCells).
 //  · cells : 아직 서버에 닿지 않은 칸 → [고른 값, 고르기 전에 이 기기가 알던 값]. 순간의 모양은 'mv 순간', 순간의 모양 전부는 'mv', 그 밖은 칸 이름. null 은 없는 것
 //  · 방금 고른 칸은 그대로 보낸다. 한 번 보내 본 칸과 지난번에 못 보낸 칸은 알던 값을 함께 보내, 그사이 서버의 그 칸이 바뀌었으면 서버가 버린다.
 //  · out   : 보냈지만 답을 보지 못한 칸(떠나며 보냈거나 보내는 중에 닫혔다). at 은 그때 알던 서버 줄의 때다. 다시 열었을 때 줄이 그대로면 닿지 않은 것이라 다시 보내고,
 //            바뀌었으면 닿았거나 그 뒤에 누가 고친 것이라 버린다 — 다른 기기가 일부러 되돌린 값을 옛 값으로 덮지 않는다.
 const MV='mv ',same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
 const owes=p=>!!p&&Object.keys(p.cells||{}).length>0,setOf=cells=>Object.fromEntries(Object.entries(cells).map(([c,[v]])=>[c,v]));
 const cellOf=(looks,c)=>(c==='mv'?looks?.mv&&{...looks.mv}:c.startsWith(MV)?looks?.mv?.[c.slice(MV.length)]:looks?.[c])??null;
 function laid(looks,set){
  const out={...looks};if('mv' in set)out.mv={...set.mv};
  for(const [c,v] of Object.entries(set)){
   if(c==='mv')continue;
   const mv=c.startsWith(MV),box=mv?{...out.mv}:out,k=mv?c.slice(MV.length):c;
   if(v===null)delete box[k];else box[k]=v;
   if(mv)out.mv=box
  }
  return out
 }
 const lost=new Map(),fresh=new Map(),rowAt=new Map(),retry=new Map();   // lost: 기기에 적지 못해 이 화면이 들고 있는 {p: picks, looks: 그때의 꾸미기} · fresh: 방금 골라 아직 보내 보지 않은 칸 · rowAt: 마지막으로 본 서버 줄의 때
 const picksOf=(all,id,key=extraKey())=>lost.has(key+' '+id)?lost.get(key+' '+id).p:all.picks?.[id]||null;
 const over=(all,id,row)=>{const p=picksOf(all,id);return row&&owes(p)?{...row,looks:laid(row.looks||{},setOf(p.cells))}:row};
 // picks 를 기기에 적는다. 적을 자리가 없으면(저장 공간) 이 화면이 들고 있다가 보낸다.
 function keepPicks(all,key,id,p){
  const {[id]:_,...rest}=all.picks||{};
  if(owes(p))rest[id]=p;
  if(Object.keys(rest).length)all.picks=rest;else delete all.picks;
  if(setExtras(all,key))lost.delete(key+' '+id);else lost.set(key+' '+id,{p:owes(p)?p:null,looks:all.trees[id]?.looks})
 }
 // 방금 읽은 서버 줄(row)에 비추어, 답을 보지 못한 칸을 가린다.
 function settle(all,key,id,row){
  const p=picksOf(all,id,key);rowAt.set(id,row?.updatedAt||'');
  if(!p?.out)return p;
  const cells={...p.cells};if((p.at||'')!==(row?.updatedAt||''))for(const c of p.out)delete cells[c];
  const next={n:p.n,cells};keepPicks(all,key,id,next);return next
 }
 const readRow=id=>http('/api/v5/tree-extras?treeId='+encodeURIComponent(id)).then(got=>got?.extras||null);
 // 고른 칸을 고르자마자 적는다. 곧바로 떠나도 남고, 다시 열면 이 기기에서는 바로 보인다.
 function pickLooks(treeId,{part={},mv={},all=null}={}){
  if(!me||!doc)return;
  const id=String(treeId??''),key=extraKey(),box=extras(key),old=picksOf(box,id,key)||{cells:{}},cells={...old.cells},now={};
  let looks=lost.get(key+' '+id)?.looks||box.trees[id]?.looks||{};
  const one=(c,v)=>{now[c]=[v??null,cells[c]?cells[c][1]:cellOf(looks,c)]};
  if(all){for(const c of Object.keys(cells))if(c.startsWith(MV))delete cells[c];one('mv',{...all});looks=laid(looks,{mv:all})}      // 순간마다 고른 것은 전부 바꾸기로 갈음한다
  for(const [k,v] of Object.entries(part))one(k,v);
  for(const [k,v] of Object.entries(mv))one(MV+k,v);
  const out=(old.out||[]).filter(c=>!(c in now)),first=fresh.get(key+' '+id)||new Set();
  for(const c of Object.keys(now))first.add(c);
  fresh.set(key+' '+id,first);
  if(box.trees[id])box.trees[id]={...box.trees[id],looks:laid(looks,setOf(now))};
  box.rev={...(box.rev||{}),[id]:stamp()};
  keepPicks(box,key,id,{n:stamp(),cells:{...cells,...now},...(out.length?{out,at:old.at}:{})})
 }
 // 못 보냈으면 화면이 열려 있는 동안 뜸을 늘려 가며 다시 보낸다. 부른 쪽에는 오류를 알린다.
 function sendPicks(treeId){
  const id=String(treeId??''),key=extraKey();
  return inLane(key+' '+id,()=>layNow(key,id)).catch(e=>{layLater(key,id,5000);throw e})
 }
 function layLater(key,id,ms){
  clearTimeout(retry.get(id));
  retry.set(id,setTimeout(()=>void inLane(key+' '+id,()=>layNow(key,id)).catch(()=>layLater(key,id,Math.min(ms*2,60000))),ms))
 }
 // 한 번에 보낼 것: 방금 고른 칸은 그대로, 나머지는 알던 값과 함께(skip: 이미 보내는 중인 칸).
 function batch(key,id,p,skip=[]){
  const first=fresh.get(key+' '+id),set={},was={};
  for(const [c,[v,old]] of Object.entries(p.cells)){if(skip.includes(c))continue;set[c]=v;if(!first?.has(c))was[c]=old}
  return {set,was,names:Object.keys(set),body:{lookCells:Object.keys(was).length?{set,was}:{set}}}
 }
 let cellsOff=false;   // 칸만 바꾸기를 모르는 옛 서버
 async function putCells(key,id,{set,body}){
  const put=x=>http('/api/v5/tree-extras',{method:'PUT',body:{treeId:id,extras:x},keepalive:true}).then(got=>got?.extras||null);
  const whole=looks=>{const {dayNotes,...rest}=laid(looks||{},set);return rest};      // 날짜 메모지는 자기 칸으로만 보낸다
  // 서버에 아직 줄이 없는 트리는 기기 값을 함께 보낸다(keepExtras 와 같다).
  const first=()=>{const mine=extras(key).trees[id];return serverExtrasOf({...mine,looks:whole(mine?.looks)})};
  if(bare.has(id))return put(first());
  if(!cellsOff)try{return await put(body)}catch(e){if(e.status!==400)throw e}
  // 옛 서버는 400 으로 거절한다. 전처럼 서버 값을 읽어 그 위에 얹어 통째로 보낸다.
  const row=await readRow(id),got=await put(row?{looks:whole(row.looks)}:first());
  cellsOff=true;return got
 }
 async function layNow(key,id){
  if(!me||key!==extraKey())return;
  if(extras(key).unsent?.[id])await sendNow(key,id,null,true).catch(()=>{});
  let p=picksOf(extras(key),id,key);
  if(p?.out){
   // 다른 화면이 보내다 닫혔다. 서버 줄을 읽어 닿았는지 가린다.
   const row=await readRow(id),all=extras(key);p=settle(all,key,id,row);
   if(row&&all.trees[id]){all.trees[id]={...all.trees[id],looks:over(all,id,row).looks||{}};setExtras(all,key)}
  }
  if(!owes(p))return;
  const sent=batch(key,id,p);
  fresh.delete(key+' '+id);
  keepPicks(extras(key),key,id,{...p,out:sent.names,at:rowAt.get(id)||''});      // 보내는 중에 닫히면 닿았는지 알 수 없다
  // 보내는 사이에 또 고른 칸은 남긴다. gone: 보낸 값 그대로인 칸을 뺀다
  const left=(gone,got)=>{
   const all=extras(key),now=picksOf(all,id,key)||{cells:{}},cells={};
   for(const [c,v] of Object.entries(now.cells)){const mine=sent.names.includes(c),still=mine&&same(v[0],sent.set[c]);if(!(gone&&still))cells[c]=gone&&mine?[v[0],sent.set[c]]:v}
   if(got&&all.trees[id]){all.trees[id]={...all.trees[id],looks:laid(got.looks||{},setOf(cells))};all.rev={...(all.rev||{}),[id]:stamp()}}
   keepPicks(all,key,id,{n:now.n,cells})
  };
  let got;
  try{got=await putCells(key,id,sent)}
  catch(e){left([400,403,404,413].includes(e.status));throw e}      // 다시 보내도 받지 않을 값은 버리고, 그 밖에는 남겨 두었다가 다시 보낸다
  rowAt.set(id,got?.updatedAt||'');bare.delete(id);left(true,got)
 }
 // 화면을 떠날 때: 아직 보내지 않은 칸을 바로 보낸다. 답은 보지 못하므로 out 에 적어 두고, 다음에 열 때 닿았는지 가린다.
 function leavePicks(){
  if(!me||!doc||cellsOff||typeof navigator==='object'&&navigator.onLine===false)return;
  const key=extraKey(),all=extras(key),held=[...lost.keys()].filter(k=>k.startsWith(key+' ')).map(k=>k.slice(key.length+1));
  for(const id of new Set([...Object.keys(all.picks||{}),...held])){
   const p=picksOf(all,id,key);if(!owes(p)||bare.has(id))continue;
   const sent=batch(key,id,p,p.out);if(!sent.names.length)continue;
   void http('/api/v5/tree-extras',{method:'PUT',body:{treeId:id,extras:sent.body},keepalive:true,silent:true}).catch(()=>{});
   all.picks={...all.picks,[id]:{...p,out:[...(p.out||[]),...sent.names],at:p.out?p.at:rowAt.get(id)||''}}
  }
  setExtras(all,key)
 }
 if(typeof addEventListener==='function')addEventListener('pagehide',leavePicks);


 // 워크스페이스를 읽을 때마다: 처음 로그인 때 기기 값을 한 번 올리고(import), 아직 안 읽은 트리의 서버 값을 캐시로 채운다.
 let importingFor='';
 async function syncExtras(){
  if(!doc||!me)return;
  if(importingFor!==doc.subject){importingFor=doc.subject;try{await importLocalExtras()}catch{}}
  const ids=(doc.trees||[]).map(t=>t.id),waiting=extras().unsent||{};
  for(const id of ids)if(waiting[id])void sendExtras(id,null,{silent:true}).catch(()=>{});   // 지난번에 못 보낸 칸
  await pullExtras(ids);
  // 지난번에 못 보낸 꾸미기의 칸: 서버 줄을 읽은 뒤에 보내고, 서버가 버린 칸이 화면에 남지 않게 답을 기다린다.
  await Promise.all(ids.filter(id=>owes(picksOf(extras(),id))).map(id=>sendPicks(id).catch(()=>{})))
 }

 // ---------- 워크스페이스 ----------
 async function domainReady(){domain??=await import('/v41/domain.mjs');return domain}
 let wrote=0;                // 워크스페이스에 쓴 횟수
 async function load(){
  const mark=wrote,ask=()=>http('/api/workspace?features=bound-writes,delta-writes');
  let got=await ask();
  if(mark!==wrote)got=await ask();   // #3093: 읽는 동안 저장이 끝났으면 옛 문서일 수 있다 — 한 번 더 읽는다
  doc={revision:got.revision,subject:got.subject,trees:Array.isArray(got.state?.trees)?got.state.trees:[],
   trash:Array.isArray(got.state?.trash)?got.state.trash:[],
   prefs:got.state?.prefs&&typeof got.state.prefs==='object'&&!Array.isArray(got.state.prefs)?got.state.prefs:{}};
  try{if(typeof got.subject==='string'&&got.subject)localStorage.setItem('lovetree.v41.login-subject',got.subject)}catch{}
  shares=null;                // 공개 주소 목록도 새로 읽는다
  await syncExtras();
  return doc;
 }
 async function ready(){if(!me)throw fail(401);return doc||load()}
 let clientSeq=0;
 const clientKey=()=>'v5-'+(crypto.randomUUID?.()||Date.now().toString(36)+'-'+(++clientSeq));
 async function write(upsert,remove=[],keepalive=false,attemptKey=''){
  // 4.1 과 같은 검사를 먼저 돌려, 서버가 받지 않을 모양은 보내지 않는다.
  const d=await domainReady();
  try{d.validateState({version:1,trees:upsert,prefs:{}})}catch{throw fail(400)}
  const got=await http('/api/workspace',{method:'PATCH',keepalive,body:{expectedRevision:doc.revision,clientKey:attemptKey||clientKey(),expectedSubject:doc.subject,trees:{upsert,remove}}});
  wrote++;doc.revision=got.revision;
  const ids=new Set(upsert.map(t=>t.id));
  doc.trees=[...doc.trees.filter(t=>!ids.has(t.id)&&!remove.includes(t.id)),...upsert];
  doc.trash=null;                // 삭제한 것이 최근 삭제로 갔을 수 있다: 볼 때 새로 읽는다
 }

 // ---------- 4.1 반응: 댓글 · 마음(공감) · 팔로우 ----------
 // 내 트리의 공개 주소. 4.1 의 순간 댓글·마음은 공개 트리의 공개 주소(shareId)로만 오간다.
 async function publicShares(){
  if(shares)return shares;
  const map=new Map();
  const video=new Set();
  try{
   const got=await http('/api/community/me/public-trees');
   for(const row of Array.isArray(got?.trees)?got.trees:[]){
    if(row&&typeof row.treeId==='string'&&SHARE.test(String(row.shareId||''))){
     map.set(row.treeId,row.shareId);
     if(row.mode==='video')video.add(row.treeId);
    }
   }
   shares=map;
   shareVideo=video;
  }catch{}
  return map;
 }
 function listedVideo(treeKey){
  return !!(shares&&shareVideo&&shareVideo.has(treeKey));
 }
 async function shareFor(treeKey){
  if(typeof treeKey!=='string'||!treeKey)return '';
  const mine=await publicShares();
  if(mine.has(treeKey))return mine.get(treeKey);
  if((doc?.trees||[]).some(t=>t.id===treeKey))return '';  // 공유하지 않은 내 트리 — 공개 주소가 없다
  return SHARE.test(treeKey)?treeKey:'';                   // 남의 공개 트리는 트리 번호가 곧 공개 주소다
 }
 // #3135: 5.1 은 같은 순간에 나온 트리마다의 물음을 모아 한 번에 묻는다(스물넷까지). 트리가 하나면 지금 길로 묻는다.
 // 이 길이 없는 서버거나 실패하면 하나씩 묻는다. 서버가 바쁘다고 하면(server_busy) 더 묻지 않는다.
 function gather(once,one,giveUp=()=>false){
  let line=new Map(),missing=false;
  async function send(rows){
   if(rows.length>1&&!missing){
    try{
     const got=await once(rows.map(r=>r.id));
     if(got)return rows.forEach(r=>{try{r.done(got(r.id))}catch(e){r.fail(e)}});
     missing=true;
    }catch(e){
     if(e?.code==='server_busy'||giveUp(e))return rows.forEach(r=>r.fail(e));
     if(e?.status===404)missing=true;
    }
   }
   let i=0;
   await Promise.all(Array.from({length:Math.min(6,rows.length)},async()=>{while(i<rows.length){const r=rows[i++];await one(r.id).then(r.done,r.fail)}}))
  }
  return id=>{
   if(!line.size)Promise.resolve().then(()=>{const all=[...line.values()];line=new Map();for(let i=0;i<all.length;i+=24)void send(all.slice(i,i+24))});
   let row=line.get(id);
   if(!row){row={id};row.answer=new Promise((done,fail)=>{row.done=done;row.fail=fail});line.set(id,row)}
   return row.answer;
  }
 }
 const listOf=ids=>ids.map(encodeURIComponent).join(',');
 const statsAsk=id=>http('/api/community/shares/'+encodeURIComponent(id)+'/moments');
 const statsTogether=gather(async ids=>{
  const got=(await http('/api/community/moment-stats?shareIds='+listOf(ids)))?.shares;
  return got&&typeof got==='object'?id=>{if(!Array.isArray(got[id]))throw fail(404);return {stats:got[id]}}:null;
 },statsAsk);
 const momentStats=id=>FIVE_ONE()?statsTogether(id):statsAsk(id);
 const momentLines=new Map();
 function treeMoments(id,{limit=12,orientation=''}={}){
  const look=orientation?'orientation='+orientation+'&':'',one=x=>http('/api/public/moments?'+look+'limit='+limit+'&shareId='+encodeURIComponent(x));
  if(!FIVE_ONE())return one(id);
  const key=look+limit;
  if(!momentLines.has(key))momentLines.set(key,gather(async ids=>{
   const got=await http('/api/public/moments?'+look+'each='+limit+'&shareIds='+listOf(ids));
   // 옛 서버는 shareIds 를 모르고 아무 순간이나 준다. each 를 되돌려 준 답만 이 길의 답이다.
   return Number.isInteger(got?.each)&&Array.isArray(got.items)?x=>({items:got.items.filter(it=>it?.shareId===x)}):null;
  },one,e=>e?.status===429));   // 하나씩 물어도 같은 한도에 걸린다
  return momentLines.get(key)(id);
 }
 // 순간마다의 4.1 공개 숫자(마음·댓글 수, 내가 마음을 눌렀는지)를 5 모양에 붙인다.
 async function withStats(tree,shareId){
  if(!tree||!shareId||!tree.moments.length)return tree;
  try{
   const got=await momentStats(shareId);
   const by=new Map((Array.isArray(got?.stats)?got.stats:[]).map(s=>[s.momentId,s]));
   tree.moments=tree.moments.map(m=>{
    const s=by.get(m.momentKey);
    return s?{...m,comments:Number.isFinite(s.comments)?s.comments:m.comments,likes:Number.isFinite(s.hearts)?s.hearts:m.likes,liked:!!s.hearted}:m;
   });
  }catch(e){/* 숫자를 못 읽어도 트리는 연다 */
   if(e?.code==='community_blocked')tree.barred=true;      // 나와 주인 사이에 차단이 있다(어느 쪽이 했는지는 알려 주지 않는다)
  }
  return tree;
 }
 async function followList(){
  if(!me)return [];
  const got=await http('/api/community/me/follows');
  return (Array.isArray(got?.items)?got.items:[]).map(row=>({who:row.handle,characterId:LEMONS[0]})).filter(f=>typeof f.who==='string'&&f.who);
 }

 // ---------- 4.1 트리 ↔ 5 트리 ----------
 const videoOf=m=>{const hit=typeof m?.url==='string'&&m.url.match(YT);return hit?hit[1]:''};
 function walk(moments){
  // 부모를 따라 펼친 순서(시작 순간부터, 같은 부모 아래는 저장된 차례대로).
  const kids=new Map(),out=[],seen=new Set();
  for(const m of moments){const k=m.parentId??null;if(!kids.has(k))kids.set(k,[]);kids.get(k).push(m)}
  const stack=[...(kids.get(null)||[])].reverse();
  while(stack.length){const m=stack.pop();if(seen.has(m.id))continue;seen.add(m.id);out.push(m);stack.push(...(kids.get(m.id)||[]).slice().reverse())}
  for(const m of moments)if(!seen.has(m.id))out.push(m);
  return out;
 }
 const cut=(v,most)=>Array.from(typeof v==='string'?v:'').slice(0,most).join('');
 // 4.1 마음 한마디는 500자, 메모는 서버 한도 2000자. 화면에서 짧게 보이는 것은 보여 주는 곳만 줄인다.
 const NOTE_MOST=500,MEMO_MOST=2000;
 // 4.1 이나 5.1 에서 사람이 적은 제목. 4.1 이 자동으로 붙인 제목(auto-title.mjs 의 AUTO_TITLE, 한마디 첫 줄)은 영상 제목보다 앞세우지 않는다.
 const AUTO_TITLE=/^(?:(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?에서 간직한 순간|Moment from \S+|유튜브 영상|YouTube video|비메오 영상|Vimeo video|틱톡 영상|TikTok video)$/i;
 function ownTitle(m){const t=String(m.title||'').trim();return t&&!AUTO_TITLE.test(t)&&!String(m.note||'').trim().startsWith(t.replace(/(…|\.{3})$/,''))?t:''}
 // #3115: 5.1 느낌(shape)을 4.1 감정으로 옮긴다. 4.1 여섯 감정에 뜻이 분명히 같은 것만 그 말로, 나머지는 느낌 이름 그대로 적는다(4.1 은 12자까지 받는다).
 const FEEL_EMOTION={하트:'설렘',별:'즐거움',물방울:'뭉클',멋짐:'멋짐',귀여움:'귀여움'};
 function urlTitle(url){try{const host=new URL(url).hostname.replace(/^www\./,'');if(host==='youtube.com'||host.endsWith('.youtube.com')||host==='youtu.be')return '유튜브 영상';if(host==='vimeo.com')return '비메오 영상';if(host==='tiktok.com'||host.endsWith('.tiktok.com'))return '틱톡 영상';return host?host+'에서 간직한 순간':''}catch{return ''}}
 function emotionOf(m,base,oldShape){
  const shape=typeof m?.shape==='string'?m.shape.trim():'';
  // #3209: 5.1 에서 고른 느낌을 풀면 그 느낌에서 옮겨 적은 감정도 푼다. 4.1 에서 따로 고른 감정은 둔다.
  if(!shape)return oldShape&&base?.emotion===(FEEL_EMOTION[oldShape]||oldShape)?'':base?.emotion??'';
  // 4.1 에서 사람이 고른 감정은 5.1 에서 느낌을 바꾸지 않은 저장(이름·차례·메모 등)에서 그대로 둔다.
  if(base&&shape===oldShape&&typeof base.emotion==='string')return base.emotion;
  const mapped=FEEL_EMOTION[shape]||shape;
  return mapped.length<=12&&!/[\u0000-\u001f]/.test(mapped)?mapped:base?.emotion??''
 }
 function syntheticId(key){let h=2166136261;for(let i=0;i<String(key).length;i++){h^=String(key).charCodeAt(i);h=Math.imul(h,16777619)}return 'n'+((h>>>0).toString(36).padStart(10,'0').slice(-10))}
 // #3115: 유튜브가 아닌 순간의 종류 — 직접 올린 사진·영상(/api/media/…), 다른 사이트 사진·영상·링크, 글만 있는 순간.
 function mediaInfoOf(m){
  const raw=typeof m?.url==='string'?m.url.trim():'';
  if(!raw)return {kind:'text'};
  let path=raw.split(/[?#]/)[0],host='';
  try{const u=new URL(raw,typeof location!=='undefined'&&location?.origin?location.origin:'https://lovetree.invalid');path=u.pathname||path;host=u.hostname.toLowerCase().replace(/^www\./,'')}catch{return {kind:'text'}}
  const low=path.toLowerCase(),ext=(low.split('/').pop()||'').split('.').pop()||'';
  const privateMedia=path.startsWith('/api/media/');
  const isHttp=/^https?:\/\//i.test(raw);
  const openUrl=isHttp&&!privateMedia?raw:'';
  if(privateMedia){const kind=/^(mp4|webm)$/.test(ext)?'video':/^(png|jpe?g|gif|webp)$/.test(ext)?'photo':'link';return {kind,url:raw,private:true}}
  if(!isHttp)return {kind:'text'};
  const platform=String(m?.platform||'').toLowerCase();
  if(platform==='tiktok'||/(^|\.)(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)$/.test(host))return {kind:'tiktok',url:raw,openUrl,platform:'tiktok',videoId:String(m?.videoId||''),site:'TikTok'};
  if(platform==='vimeo'||/(^|\.)vimeo\.com$/.test(host)||host==='player.vimeo.com')return {kind:'vimeo',url:raw,openUrl,platform:'vimeo',videoId:String(m?.videoId||''),site:'Vimeo'};
  if(/^(png|jpe?g|gif|webp|avif)$/.test(ext))return {kind:'photo',url:raw,openUrl,site:host};
  if(/^(mp4|webm|ogv|mov)$/.test(ext))return {kind:'video',url:raw,openUrl,site:host};
  return {kind:'link',url:raw,openUrl,site:host};
 }
 function posterOf(m,publicView=false){const src=typeof m?.mediaMetadata?.thumbnail==='string'?m.mediaMetadata.thumbnail.trim():'';if(!src)return '';if(publicView){try{if(new URL(src,'https://lovetree.invalid').pathname.startsWith('/api/media/'))return ''}catch{return ''}}return /^https?:\/\//i.test(src)||src.startsWith('/api/media/')?src:''}
 // #3209: 유튜브 제목은 100자까지다. 순간 제목은 80자까지라 줄여 저장했으면 온전한 영상 제목으로 보여, 심거나 옮겨 담을 때 제목이 잘리지 않는다.
 const TITLE_MOST=()=>FIVE_ONE()?100:64;
 function seenTitle(m,yt){
  const own=ownTitle(m),film=String(m.mediaMetadata?.title||'').trim(),short=/^(.{40,})…$/s.exec(own)?.[1].trimEnd();
  const full=FIVE_ONE()&&yt&&short&&film.startsWith(short)?film:own||film||(AUTO_TITLE.test(String(m.title||'').trim())?'':m.title);
  return cut(full,yt?TITLE_MOST():64)
 }
 // 4.1 규칙은 순간 제목 80자, 영상 제목 240자까지 받는다. 넘을 때만 말줄임표를 붙여 맞춘다.
 function fitTitle(v,most){const t=String(v||'').replace(/\s+/g,' ').trim();if(t.length<=most)return t;let out='';for(const c of t){if(out.length+c.length>=most)break;out+=c}return out+'…'}
 function toV5Moment(m,e={},publicView=false){
  const yt=videoOf(m);
  const tail={out:!!e.out,note:cut(m.note,NOTE_MOST),memo:cut(e.memo,MEMO_MOST),
   keywords:Array.isArray(m.keywords)?m.keywords.filter(x=>typeof x==='string').slice(0,12):[],
   shape:typeof e.shape==='string'&&e.shape?e.shape:'',...(typeof e.feel==='string'&&e.feel&&e.shape?{feel:cut(e.feel,8)}:{}),vertical:typeof e.vertical==='boolean'?e.vertical:(m.mediaMetadata?.vertical===true||/\/shorts\//.test(m.url||'')),
   videoTitle:seenTitle(m,yt),liked:!!e.liked,
   // #3000 묶음 C: 쪽지 줄별 시각 · 사람 · 연도 · 담은 날
   ticks:Array.isArray(e.ticks)?e.ticks:[],...(Array.isArray(e.people)?{people:e.people}:{}),...(Number.isInteger(e.year)?{year:e.year}:{}),...(Number.isFinite(e.at)?{at:e.at}:{}),...(putOf(m,e)?{put:putOf(m,e)}:{})};
  if(!yt){
   const key=String(m?.id||'');if(!key)return null;
   const info=mediaInfoOf(m);if(publicView&&info.private){info.kind='text';delete info.url;delete info.openUrl}const row={momentKey:key,id:syntheticId(key),kind:info.kind,start:0,hit:0,end:0,whole:true,...tail};
   if(info.url)row.url=info.url;
   if(info.openUrl)row.openUrl=info.openUrl;
   if(info.platform)row.platform=info.platform;
   if(info.videoId)row.videoId=info.videoId;
   if(info.site)row.site=info.site;
   if(info.private)row.private=true;
   const poster=posterOf(m,publicView);if(poster)row.poster=poster;
   if(info.kind==='tiktok'&&FIVE_ONE())Object.assign(row,rangeOf(m,e),{videoId:tiktokIdOf(m),vertical:true,media:mediaOf(m)});      // #791: 5.1 은 틱톡도 정한 초부터 정한 초까지 튼다
   return row
  }
  return {momentKey:m.id,id:yt,...rangeOf(m,e),...tail};
 }
 // 틱톡 영상 번호(19자리 글자). 칸이 없으면 긴 주소에서 읽는다. 짧은 주소뿐이면 빈 글자다.
 function tiktokIdOf(m){const id=String(m?.videoId||'');return /^\d{19}$/.test(id)?id:/\/video\/(\d{19})(?:[/?#]|$)/.exec(String(m?.url||''))?.[1]||''}
 // 새로 담은 틱톡의 제목: 화면에서 줄인 영상 제목이면 원래 제목을 4.1 처럼 80자까지, 사람이 적은 제목이면 그대로.
 function tikTitle(m){const full=m.media?.title||'',seen=m.videoTitle||'';return full&&full.startsWith(seen.replace(/…$/,''))?full.length>80?full.slice(0,79)+'…':full:seen}
 const mediaOf=m=>({title:cut(m?.mediaMetadata?.title,200),channel:cut(m?.mediaMetadata?.channel,120),thumbnail:posterOf(m)});
 const isTik=m=>!videoOf(m)&&mediaInfoOf(m).kind==='tiktok',isFilm=m=>!!videoOf(m)||isTik(m);
 function rangeOf(m,e){
  const s=Number.isInteger(m.startSeconds)?m.startSeconds:null,en=Number.isInteger(m.endSeconds)?m.endSeconds:null;
  let start,hit,end,whole=false;
  // 이 기기에 남긴 소수점 구간이 서버 값과 맞으면 그것을, 다르면(4.1 에서 고쳤으면) 서버 값을 쓴다.
  const keep=e&&Number.isFinite(e.start)&&Number.isFinite(e.end)&&(e.whole?s===null&&en===null:Math.floor(e.start)===(s??0)&&Math.max(Math.floor(e.start)+1,Math.ceil(e.end))===en);
  if(keep){({start,end}=e);whole=!!e.whole;hit=Number.isFinite(e.hit)&&e.hit>=start&&(e.hit<end||whole)?e.hit:start}
  else if(s===null&&en===null){start=hit=end=0;whole=true}
  else{start=s??0;end=en!==null&&en>start?en:start+60;hit=start}
  return {start,hit,end,whole};
 }

 // #3063: 더 담은 때(#3133 moment.put). 서버 값을 읽기 전(방금 담은 순간)에는 서버가 그 값으로 쓰는 만든 시각을 본다. 보내는 칸(extrasOf · serverExtrasOf)에는 넣지 않는다.
 function putOf(m,e){return Number.isFinite(e?.put)?e.put:Date.parse(m?.createdAt||'')||0}
 function branched(moments){
  const n=new Map();
  for(const m of moments||[]){const p=m.parentId??null;n.set(p,(n.get(p)||0)+1)}
  for(const c of n.values())if(c>1)return true;
  return false
 }
 // 가지가 있을 때만 보는 차례(looks.shown)를 적용한다. 없는 번호는 건너뛰고, 새로 생긴 순간은 뒤에 붙인다.
 // shown 을 적을 때의 4.1 차례(shownFrom)와 지금 차례가 다르면, 4.1 이 순서를 바꾼 것이므로 옛 차례를 버린다.
 // shownFrom 이 없는 옛 기록은 지금처럼 보는 차례를 유지한다.
 function shownMoments(moments,looks,base){
  const saved=looks&&typeof looks==='object'&&!Array.isArray(looks)&&Array.isArray(looks.shown)?looks.shown:[];
  if(!saved.length)return moments;
  const from=Array.isArray(looks.shownFrom)?looks.shownFrom:null;
  if(from&&!base.some(ids=>sameOrder(from,ids)))return moments;
  const by=new Map(moments.map(m=>[m.momentKey,m])),out=[],seen=new Set();
  for(const id of saved){
   if(typeof id!=='string'||seen.has(id))continue;
   const m=by.get(id);if(!m)continue;
   seen.add(id);out.push(m)
  }
  for(const m of moments)if(!seen.has(m.momentKey))out.push(m);
  return out
 }
 // 4.1 에서도 고치는 표지(domain.mjs coverModeOf 와 같은 차례): {id} 순간의 장면 · {design} 디자인 · null 첫 순간. 보이는 데만 쓰고 저장에는 넣지 않는다.
 function coverOf(t){
  const m=(t.moments||[]).find(x=>x.id===t.coverMomentId),mode=t.coverMode||(m?.type==='photo'&&m.image?'moment':t.coverDesign?'design':m?'moment':'basic');
  return mode==='design'&&t.coverDesign?{design:t.coverDesign}:(mode==='moment'||mode==='photo')&&m?{id:m.id}:null
 }
 // 5.1(/v51/)에서만: 공개한 느낌을 남의 트리에도 보인다.
 const FIVE_ONE=()=>typeof location!=='undefined'&&/^\/v51(?:\/|$)/.test(location.pathname||'');
 // skinFree: 주인이 모양을 고른 적이 없다(서버 답의 모양 칸이 비었거나 줄이 없다). 답을 받지 못했으면 붙이지 않는다.
 function toV5(tree,ex={},publicView=false){
  const em=ex.moments||{};
  const walked=walk(tree.moments||[]);
  // 틱톡을 함께 세기 전(유튜브만)에 적은 차례도 그대로 알아본다.
  const base=[videoOf,isFilm].map(f=>walked.filter(m=>f(m)).map(m=>m.id));
  let moments=walked.map(m=>toV5Moment(m,em[m.id],publicView)).filter(Boolean);
  if(branched(tree.moments))moments=shownMoments(moments,ex.looks,base);
  if(!moments.length)return null;
  const out={name:cut(tree.title||tree.subject,64)||T('myTree'),kind:ex.kind||'basic',skin:ex.skin||'mind',...(ex.skin===''||!ex.skin&&(pulled.has(tree.id)||bare.has(tree.id))?{skinFree:true}:{}),firstSavedAt:Date.parse(tree.createdAt)||0,moments,loose:Array.isArray(ex.loose)?ex.loose:[]};
  const cover=coverOf(tree);if(cover)out.cover=cover;
  if(ex.looks)out.looks=ex.looks;
  if(ex.play)out.play=ex.play;
  if(ex.open)out.open=true;
  // #3000 묶음 C: 트리 전용 칸
  if(ex.genre)out.genre=ex.genre;
  if(ex.memoOpen)out.memoOpen=true;
  if(ex.memoTake)out.memoTake=true;
  if(ex.anniversaryDate)out.anniversaryDate=ex.anniversaryDate;
  if(ex.stayMomentKey)out.stayMomentKey=ex.stayMomentKey;
  // #3115: 담아 온 트리이면 이미 남겨 둔 출처(handle · title)만 작게 보이도록 싣는다.
  if(tree.visitSource&&typeof tree.visitSource==='object'){
   const handle=cut(tree.visitSource.handle,80).trim(),title=cut(tree.visitSource.title,80).trim();
   if(handle||title)out.visitSource={handle,title};
  }
  return out;
 }
 const sameOrder=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
 // 보는 차례는 이미 있는 looks 안에만 둔다. 한도를 넘으면 적지 않는다(서버 규칙은 바꾸지 않는다).
 // shownFrom 은 그 차례를 적을 때의 4.1 걸음 차례다. 새 표·새 칸은 없다.
 function rememberShown(v5,ids,branch,from){
  const looks=v5.looks&&typeof v5.looks==='object'&&!Array.isArray(v5.looks)?{...v5.looks}:{};
  if(branch){looks.shown=ids.slice();looks.shownFrom=from.slice()}
  else if(!Array.isArray(looks.shown)&&!Array.isArray(looks.shownFrom))return;
  else{delete looks.shown;delete looks.shownFrom}
  if(JSON.stringify(looks).length>120000)return;
  v5.looks=looks
 }
 function toV41(v5,old,extra,loadedIds){
  // 5 의 트리를 4.1 형식으로. 4.1 에만 있는 값(감정·날짜·연결·표지·지도 배치·유튜브가 아닌 순간)은 그대로 둔다.
  const clock=new Date().toISOString(),today=clock.slice(0,10);
  const before=old?.moments||[],byId=new Map(before.map(m=>[m.id,m]));
  const v5keys=new Set(v5.moments.map(m=>m.momentKey));
  const film=FIVE_ONE()?isFilm:videoOf;      // #791: 5.1 에서는 틱톡도 유튜브처럼 차례와 구간을 고친다
  const shownBefore=walk(before).filter(m=>film(m)).map(m=>m.id);
  // 유튜브가 아닌 순간도 5.1 이 읽는다. 5.1 이 모르는 사이에 빠진 것만 hidden 으로 남겨 그대로 보존한다. 알고 있던 것(loadedIds)이 빠졌으면 삭제한 것이다.
  const hidden=before.filter(m=>!videoOf(m)&&!v5keys.has(m.id)&&!loadedIds?.includes(m.id));
  const ids=v5.moments.map(m=>m.momentKey);
  const keep=new Set([...ids,...hidden.map(m=>m.id)]);
  // 한 줄은 차례를 바꾸면 그 줄로 다시 잇는다. 가지가 있으면 부모는 그대로 두고 보는 차례만 따로 기억한다.
  const kept=shownBefore.filter(id=>keep.has(id));
  const ytIds=v5.moments.filter(m=>byId.has(m.momentKey)&&film(byId.get(m.momentKey))).map(m=>m.momentKey);
  const order=sameOrder(kept,ytIds);
  const branch=branched(before);
  const em=extra&&extra.moments||{};
  const upTo=id=>{let p=byId.get(id)?.parentId??null;while(p&&!keep.has(p))p=byId.get(p)?.parentId??null;return p};
  const moments=v5.moments.map((m,i)=>{
   const base=byId.get(m.momentKey)||null;
   const baseVideo=base?videoOf(base):'';
   const nonVideoBase=!!base&&!film(base),tik=!base&&m.kind==='tiktok';
   const same=base?(baseVideo?baseVideo===m.id:true):false;
   const url=same?base.url:tik?m.url:(m.vertical?'https://www.youtube.com/shorts/':'https://www.youtube.com/watch?v=')+m.id;
   const loaded=base?toV5Moment(base,em[m.momentKey]||{}):null;
   const sameRange=!!(loaded&&loaded.start===m.start&&loaded.hit===m.hit&&loaded.end===m.end&&!!loaded.whole===!!m.whole);
   const parentId=!base?(i?ids[i-1]:null):(nonVideoBase?(base.parentId===null?null:(keep.has(base.parentId)?base.parentId:upTo(m.momentKey))):(branch||order?upTo(m.momentKey):(i?ids[i-1]:null)));
   const oldShape=typeof em[m.momentKey]?.shape==='string'?em[m.momentKey].shape.trim():'';
   const rec={...(base||{}),id:m.momentKey,url,
    // #3115: 새 순간의 제목에 한마디를 넣지 않는다 — 영상 제목이 비면 주소에서 만든 자동 제목을 쓴다.
    title:same&&base?base.title:(fitTitle(tik?tikTitle(m):m.videoTitle,80)||urlTitle(url)),
    note:base&&cut(base.note,NOTE_MOST)===cut(m.note,NOTE_MOST)?base.note:cut(m.note,NOTE_MOST),
    emotion:emotionOf(m,base,oldShape),date:base?.date||today,relation:base?.relation??'',
    links:(base?.links||[]).filter(x=>keep.has(x)),createdAt:base?.createdAt||clock,
    parentId};
   if(!same){delete rec.platform;delete rec.videoId;delete rec.mediaMetadata}
   // 같은 영상인데 영상 정보가 없으면 순간 제목으로 새로 만들지 않는다.
   if(!rec.mediaMetadata&&(m.videoTitle||m.vertical)&&(!base||!same))rec.mediaMetadata={title:fitTitle(m.videoTitle,240),...(m.vertical?{vertical:true}:{})};
   // #791 새로 담은 틱톡은 4.1 의 tiktokSaveFields 와 같은 칸으로 남긴다.
   if(tik){
    if(m.videoId)Object.assign(rec,{platform:'tiktok',videoId:m.videoId});
    rec.mediaMetadata={vertical:true,source:new URL(url).hostname,...Object.fromEntries(['title','channel','thumbnail'].filter(k=>m.media?.[k]).map(k=>[k,m.media[k]]))}
   }
   // 유튜브가 아닌 순간은 4.1 원본 칸(구간 포함)을 그대로 둔다. 5.1 이 바꾸지 않는 값을 지우지 않는다.
   if(!nonVideoBase){
    delete rec.startSeconds;delete rec.endSeconds;
    if(sameRange){
     if(Object.prototype.hasOwnProperty.call(base,'startSeconds'))rec.startSeconds=base.startSeconds;
     if(Object.prototype.hasOwnProperty.call(base,'endSeconds'))rec.endSeconds=base.endSeconds;
    }else if(!m.whole){rec.startSeconds=Math.floor(m.start);rec.endSeconds=Math.max(rec.startSeconds+1,Math.ceil(m.end))}
   }
   return rec;
  });
  const rest=hidden.map(m=>({...m,parentId:upTo(m.id),links:(m.links||[]).filter(x=>keep.has(x))}));
  const all=[...moments,...rest];
  // 시작 순간은 하나: 부모 없는 순간이 여럿이면 첫 순간 아래로 잇는다.
  const root=all.find(m=>m.parentId===null)||all[0];
  root.parentId=null;
  for(const m of all)if(m!==root&&m.parentId===null)m.parentId=root.id;
  // 화면은 64자만 보여도, 그 앞부분이 같으면 작업 기록의 긴 이름을 유지한다.
  const title=old&&cut(old.title,64)===cut(v5.name,64)?old.title:(cut(v5.name,100)||T('myTree'));
  const tree=old?{...old}:{id:'',subject:cut(title,60),openView:undefined,coverMomentId:'',coverDesign:'',inbox:false,createdAt:clock};
  Object.assign(tree,{title,moments:all,updatedAt:clock});
  if(!all.some(m=>m.id===tree.coverMomentId))tree.coverMomentId='';
  // #3115: 없어진 순간은 4.1 재생목록에서도 뺀다(4.1 removeMoment 와 같은 규칙) — 남겨 두면 저장이 거절되어 순간을 삭제할 수 없다.
  const has=new Set(all.map(m=>m.id));
  if(Array.isArray(tree.paths)&&tree.paths.some(x=>x.momentIds.some(id=>!has.has(id))))tree.paths=tree.paths.map(x=>x.momentIds.every(id=>has.has(id))?x:{...x,momentIds:x.momentIds.filter(id=>has.has(id)),updatedAt:clock});
  if(loadedIds&&!sameOrder(loadedIds,ids))rememberShown(v5,ids,branched(all),walk(all).filter(m=>film(m)).map(m=>m.id));
  return tree;
 }

 function extrasOf(v5){
  const moments={};
  for(const m of v5.moments){
   const row={start:m.start,hit:m.hit,end:m.end,whole:!!m.whole,out:!!m.out,shape:m.shape||'',vertical:!!m.vertical,memo:m.memo||'',liked:!!m.liked};
   if(m.feel&&m.shape)row.feel=m.feel;
   if(Array.isArray(m.ticks)&&m.ticks.length)row.ticks=m.ticks;
   if(Array.isArray(m.people)&&m.people.length)row.people=m.people;
   if(Number.isInteger(m.year))row.year=m.year;
   if(Number.isFinite(m.at))row.at=m.at;
   moments[m.momentKey]=row
  }
  const out={kind:v5.kind||'basic',skin:v5.skinFree?'':v5.skin||'mind',loose:v5.loose||[],moments};
  if(v5.looks)out.looks=v5.looks;
  if(v5.play)out.play=v5.play;
  if(v5.open)out.open=true;
  if(v5.genre)out.genre=v5.genre;
  if(v5.memoOpen)out.memoOpen=true;
  if(v5.memoTake)out.memoTake=true;
  if(v5.anniversaryDate)out.anniversaryDate=v5.anniversaryDate;
  if(v5.stayMomentKey)out.stayMomentKey=v5.stayMomentKey;
  return out;
 }
 // #2950: 나만 보기 트리에는 공개 주소가 없어 4.1 반응 저장소에 넣을 수 없다 — 내 마음은 기기 값(extras.liked)으로 읽는다.
 const decorate=(key,tree,mine,who)=>({...tree,key,who,mine,characterId:mine?lemon():LEMONS[0],
  moments:tree.moments.map(({put,...m})=>({...m,...(mine&&put?{put}:{}),comments:0,likes:m.liked?1:0,liked:!!m.liked}))});      // 더 담은 때는 내 트리에만

 // ---------- 일 ----------
 const MINE=new Set(['save','add','change','order','rename','remove','restore','looks','look','loose','detach','attach','carry']);
 // 모양(look·looks)은 4.1 문서에 없는 5 전용 값이다 — 워크스페이스를 쓰지 않고 기기에 바로 적어, 곧바로 새로 고쳐도 남는다(#3093).
 const ONLY_EXTRAS=new Set(['look','looks']);
 let changing=Promise.resolve();
 async function change(method,p){
  let job;
  if(ONLY_EXTRAS.has(method))job=changeNow(method,p);
  else{job=changing.then(()=>changeNow(method,p));changing=job.then(()=>{},()=>{})}   // 잇달아 고친 것은 누른 차례대로
  const {answer,send}=await job;
  // #3000 묶음 C: 바뀐 트리의 전용 값을 서버 표에도 보낸다(실패해도 기기 값과 '안 보냄' 표시가 남는다).
  await Promise.all(send.map(([id,direct])=>sendExtras(id,direct,{silent:true}).catch(()=>{})));
  return answer
 }
 async function changeNow(method,p,again=true){
  await ready();
  // 한 번 누름의 표. 응답이 끊겨 다시 보낼 때만 같은 표를 쓴다. 저장이 확인되면 다음 누름은 새 표다.
  const attempt=p.clientKey||clientKey();
  if(!again&&method==='add'){
   const tree=doc.trees.find(t=>t.id===p.treeKey);
   const keys=(Array.isArray(p.moments)?p.moments:[]).map(m=>m&&m.momentKey).filter(Boolean);
   if(tree&&keys.length&&keys.every(k=>tree.moments.some(m=>m.id===k)))return {answer:{key:tree.id},send:[]};
  }
  if(method!=='save')await extrasReady(p.treeKey);
  const ex=extras();
  const db=SampleApi.blank();
  const before={};
  // 새로 심기는 트리가 필요 없고, 나머지는 그 트리 하나만 샘플 규칙에 올린다.
  const target=method==='save'?null:doc.trees.find(t=>t.id===p.treeKey);
  if(method!=='save'){
   const v5=target&&toV5(target,ex.trees[target.id]);
   if(!v5)throw fail(404);
   db.trees[target.id]={name:ME,data:v5,at:0};
   before[target.id]=JSON.stringify(v5);
  }
  // 도전 링크(놀이)는 아직 4.x 에 잇지 않았다.
  const answer=SampleApi.run(db,ME,method,method==='save'?{...p,dare:'',visitor:''}:p);
  const upsert=[],kept={};
  for(const [key,row] of Object.entries(db.trees)){
   if(before[key]===JSON.stringify(row.data))continue;
   const old=doc.trees.find(t=>t.id===key)||null;
   const prev=before[key]?JSON.parse(before[key]):null;
   const tree=toV41(row.data,old,ex.trees[key],prev?prev.moments.map(m=>m.momentKey):null);
   if(!old)tree.id=key;
   upsert.push(tree);kept[key]=before[key]?changedExtras(extrasOf(JSON.parse(before[key])),extrasOf(row.data)):extrasOf(row.data);
  }
  const send=[];
  if(upsert.length){
   const range=method==='change'&&FIVE_ONE()&&(p.change.start!=null||p.change.end!=null);
   // #3281: 떠나며 남긴 메모도 화면이 바로 바뀌어도 서버에 닿게 한다(작은 저장은 keepalive, 64KB 넘으면 http 가 거른다).
   const keep=range||(method==='change'&&p.change&&('memo' in p.change||'ticks' in p.change));
   try{if(!ONLY_EXTRAS.has(method))await write(upsert,[],keep,attempt)}
   catch(e){
    // 다른 기기(4.1 포함)가 먼저 저장했으면 새로 읽어 한 번 더 한다. 같은 표로 다시 보내 순간을 새로 만들지 않는다.
    if(again&&e.status===409&&(e.code==='revision_conflict'||e.code==='client_key_conflict')){
     await load();
     // 답을 못 받은 앞의 저장이 그사이 닿았으면 같은 순간으로 트리를 또 만들지 않는다.
     const keys=method==='save'?new Set((p.tree?.moments||[]).map(m=>m.momentKey)):null,had=keys&&doc.trees.find(t=>t.moments.some(m=>keys.has(m.id)));
     return had?{answer:{key:had.id},send:[]}:changeNow(method,{...p,clientKey:attempt},false)
    }
    throw e;
   }
   // #3093: 저장을 기다리는 동안 바뀐 다른 칸을 덮지 않게, 이번에 바뀐 칸만 최신 기기 값에 얹는다.
   for(const [key,part] of Object.entries(kept))send.push([key,keepExtras(key,part)]);
  }
  return {answer,send}
 }
 async function mineList(){
  await load();
  const map=await publicShares(),ex=extras();   // 기다린 뒤 최신 기기 값을 읽는다
  const rows=(await Promise.all([...doc.trees].sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)))
   .map(t=>{const v=toV5(t,ex.trees[t.id]);return v?withStats(decorate(t.id,v,true,me.name),map.get(t.id)||''):null}))).filter(Boolean);
  return withPlays(rows);
 }
 async function oneTree(key){
  if(me){const t=(doc||await load()).trees.find(x=>x.id===key);if(t){await extrasReady(t.id);const v=toV5(t,extras().trees[t.id]);if(!v)throw fail(404);
   const tree=decorate(t.id,v,true,me.name);
   // 문서를 떠날 때는 검사 모듈을 새로 받기 늦다. 미리 읽지 못하면 저장할 때 다시 읽고 검사한다.
   if(FIVE_ONE())void domainReady().catch(()=>{});
   // #2897: 공개 상태는 서버 값이 기준이다 — 4.1 에서 공개해 둔 트리가 v5 에서 '나만 보기'로 보이지 않게.
   try{
    const state=await getTreeVisibility(t.id);
    tree.open=state?.visibility==='public';
    if(FIVE_ONE()&&['public','private'].includes(state?.visibility)){
     tree.discover=state.discover;
     tree.linked=state.activeShares.length>0
    }
   }catch{}
   // #2884 ①: 이 기기에 판 요약이 없으면 서버에 저장된 내 판(다른 기기에서 심은 것)을 붙인다.
   if(!tree.play){try{const rows=await plays({treeId:t.id,limit:1});if(rows[0])tree.play=playOf(rows[0])}catch{}}
   return withStats(tree,await shareFor(t.id))}}
  if(typeof key!=='string'||!SHARE.test(key))throw fail(404);
  // 남의 트리는 주인이 만든 공개 링크로만 연다(비공개 순간은 서버가 이미 뺐다).
  const got=await http('/api/public/shares/'+encodeURIComponent(key));
  const v=got?.tree&&toV5(got.tree,{},true);
  if(!v)throw fail(404);
  // #3034 3): 공유된 트리에 붙은 놀이(공개 범위 public·link 일 때만 서버가 싣는다) — 결과 문구와 도전에 쓴다.
  if(got?.play)v.play=playOf(got.play);
  // #3000 묶음 C: 남의 공개 트리도 shareId 로 전용 값(모양 · 배경 · 공개한 메모)을 읽는다. 서버가 memoOpen 이 아니면 메모를 빼고 준다.
  try{
   const memoKey=typeof memoKeys[key]==='string'?memoKeys[key]:'',got2=await http('/api/v5/tree-extras?shareId='+encodeURIComponent(key),memoKey?{headers:{'x-lt-memo-key':memoKey}}:{}),ex=got2&&got2.extras;
   if(ex){
    if(ex.skin)v.skin=ex.skin;else v.skinFree=true;
    if(ex.genre)v.genre=ex.genre;
    v.memoOpen=ex.memoOpen===true;v.memoTake=ex.memoTake===true;if(ex.linkMemo===true)v.linkMemo=true;
    if(ex.anniversaryDate)v.anniversaryDate=ex.anniversaryDate;
    if(ex.looks&&typeof ex.looks==='object')v.looks={...(v.looks||{}),...ex.looks};
    if(ex.moments&&typeof ex.moments==='object')v.moments=v.moments.map(m=>{const x=ex.moments[m.momentKey];if(!x)return m;
     return {...m,...(typeof x.memo==='string'?{memo:cut(x.memo,MEMO_MOST)}:{}),...(Array.isArray(x.ticks)?{ticks:x.ticks}:{}),...(Number.isFinite(x.at)?{at:x.at}:{}),...(FIVE_ONE()&&typeof x.shape==='string'&&x.shape?{shape:x.shape,...(typeof x.feel==='string'&&x.feel?{feel:cut(x.feel,8)}:{})}:{})}})
   }else if(got2)v.skinFree=true;
  }catch{}
  return withStats(decorate(key,v,false,got.share?.owner?.handle||''),key);
 }
 async function browse(){
  // 둘러보기: 트리 순서와 범위는 4.x 사람 목록(#2828 규칙: 사람당 카드 한 장, 새 사람 자리, AI 명예회원 상한)이 정하고,
  // 각 트리의 순간은 공개 순간 목록에서 채운다(주인이 공개하고 소개를 켠 트리의 순간만 서버가 준다).
  // 사람 목록이 없는 서버면 공개 순간만으로 같은 링크끼리 묶는다.
  const trees=new Map();
  // 공개 목록은 방향을 적지 않는다. 쇼츠 주소이거나 서버가 세로 그림(oar)을 고른 순간이 세로다.
  const tallOf=it=>/\/shorts\//.test(it.url||'')||/\/oar[^/]*$/.test(it.thumbnail||'');
  const take=got=>{
   for(const it of Array.isArray(got?.items)?got.items:[]){
    if(!SHARE.test(it?.shareId||''))continue;
    const videoId=typeof it.videoId==='string'&&/^[\w-]{11}$/.test(it.videoId)?it.videoId:'';
    // #791: 공개 순간 목록은 종류를 적지 않는다. 5.1 은 주소가 틱톡이면 틱톡 순간으로 알아본다.
    const type=it.kind||(!videoId&&FIVE_ONE()&&isTik(it)?'tiktok':'');
    if(!videoId&&!type)continue;
    const s=Number.isInteger(it.startSeconds)?it.startSeconds:null,en=Number.isInteger(it.endSeconds)?it.endSeconds:null;
    const whole=s===null&&en===null,start=whole?0:s??0,end=whole?0:(en!==null&&en>start?en:start+60);
    if(!trees.has(it.shareId))trees.set(it.shareId,{key:it.shareId,name:cut(it.treeTitle,64)||T('lovetree'),kind:'basic',skin:'mind',who:it.owner?.handle||'',mine:false,characterId:LEMONS[0],loose:[],moments:[]});
    const tree=trees.get(it.shareId);
    if(!tree.moments.some(m=>m.momentKey===String(it.id))){
     const keywords=Array.isArray(it.keywords)?it.keywords.filter(x=>typeof x==='string').slice(0,12):[];
     if(videoId){tree.moments.push({momentKey:String(it.id),id:videoId,start,hit:start,end,whole,out:false,note:cut(it.note,160),memo:'',shape:'',vertical:!FIVE_ONE()||tallOf(it),videoTitle:cut(it.title,TITLE_MOST()),comments:0,likes:0,liked:false,keywords,...(FIVE_ONE()?{at:Date.parse(it.createdAt||'')||0}:{})});continue}
     // #3115: 공개 목록에 유튜브가 아닌 순간이 오면 종류·주소·그림을 그대로 살려 카드에 싣는다(주소가 비면 글 순간으로).
     const raw=typeof it.url==='string'?it.url.trim():'';
     const safe=raw&&/^https?:\/\//i.test(raw)&&new URL(raw,'https://lovetree.invalid').pathname.startsWith('/api/media/')===false?raw:'';
     const kind=String(type||'text'),thumb=typeof it.thumbnail==='string'&&/^https?:\/\//i.test(it.thumbnail)?it.thumbnail:'';
     tree.moments.push({momentKey:String(it.id),id:syntheticId(String(it.id)),kind,url:safe,openUrl:safe,site:(()=>{try{return new URL(safe).hostname.replace(/^www\./,'')}catch{return ''}})(),poster:thumb,start:0,hit:0,end:0,whole:true,out:false,note:cut(it.note,160),memo:'',shape:'',vertical:false,videoTitle:cut(it.title,64),comments:0,likes:0,liked:false,keywords,
      ...(kind==='tiktok'&&FIVE_ONE()?{...rangeOf(it,{}),videoId:tiktokIdOf(it),vertical:true}:{})})
    }
   }
  };
  // #3063 옛 서버(사람 목록 길 없음, 404)만 null 로 두고, 그 밖의 실패는 목록 화면이 정직하게 알리도록 그대로 올린다.
  // #3213 24-1: 5.1 의 목록에는 가로로 담은 순간도 나온다. 5 가 부르는 값은 그대로다(세로만).
  const all=FIVE_ONE()?'&orientation=all':'';
  const [people,feed]=await Promise.all([http('/api/community/people?limit=12').catch(e=>{if(e.status===404)return null;throw e}),http('/api/public/moments?limit=30'+all)]);
  take(feed);
  const cards=Array.isArray(people?.items)?people.items.filter(p=>SHARE.test(p?.card?.shareId||'')):null;
  const follows=await followList().catch(()=>[]);
  const out=[];
  if(!cards){
   out.push(...trees.values());
  }else{
   // 사람 카드의 트리가 공개 순간 목록에 아직 없으면 그 트리의 순간만 따로 묻는다.
   await Promise.all(cards.filter(p=>!trees.has(p.card.shareId)).map(p=>treeMoments(p.card.shareId,FIVE_ONE()?{orientation:'all'}:{}).then(take,()=>null)));
   for(const p of cards){
    const tree=trees.get(p.card.shareId);
    if(!tree||!tree.moments.length)continue;
    out.push({...tree,name:cut(p.card.title,64)||tree.name,who:p.owner?.handle||tree.who});
   }
  }
  return {trees:await Promise.all(out.map(t=>withStats(t,SHARE.test(t.key)?t.key:''))),shelf:{},follows};
 }
 // 다른 창에서는 값이 달라졌는지만 본다. 계정이나 주소 정보는 남기지 않는다.
 function shareStamp(treeKey){try{return globalThis.localStorage?.getItem('lt:share-close:'+treeKey)||''}catch{return ''}}
 function markClose(treeKey){try{globalThis.localStorage?.setItem('lt:share-close:'+treeKey,Date.now()+':'+Math.random())}catch{}}
 function shareGuard(treeKey){
  const mark=shareStamp(treeKey);
  return ()=>{if(shareStamp(treeKey)!==mark)throw fail(409)};
 }
 async function open(p){
  // #2897: 공개·둘러보기 소개는 서버 값(4.1 과 같은 자리)에 저장한다.
  //  켜기 = 공개 + 공개 링크 + 둘러보기 소개. 끄기 = 나만 보기(비공개) + 둘러보기 소개 끄기.
  const on=p.on===true,check=on&&shareGuard(p.treeKey);
  await ready();
  const tree=doc.trees.find(t=>t.id===p.treeKey);
  if(!tree)throw fail(404);
  if(!on){
   const id=encodeURIComponent(tree.id),mark=()=>markClose(tree.id);
   let result;
   try{result=await http(`/api/trees/${id}/visibility`,{method:'PUT',body:{visibility:'private',closeLinks:true},beforeSend:mark})}
   finally{mark();shares=null}
   if(result?.treeId!==tree.id||result.visibility!=='private'||result.discover!==false||
      !Number.isSafeInteger(result.closedLinks)||result.closedLinks<0)throw fail(503);
  }else{
   check();
   await shareTree(tree.id,undefined,{list:true});
   check();
  }
  const all=extras();all.trees[tree.id]={...(all.trees[tree.id]||{}),open:on};setExtras(all);
  shares=null;   // 새 공개 주소가 생겼을 수 있다 — 다음에 다시 읽는다.
  return true;
 }
 function enter(){
  // 4.x 로그인으로 보낸다. 돌아올 자리는 이 탭에만 적어 둔다(로그인 주소의 next 에는 그 판의 첫 화면만 싣는다).
  // #3063 M0: 5.1 미리 보기(/v51/)에서 들어와도 돌아올 자리를 적어 둔다(back 이 /v51/ 도 받는다).
  try{const here=location.pathname+location.search;if(here.startsWith('/v5/')||here.startsWith('/v51/'))sessionStorage.setItem(NEXT_KEY,here)}catch{}
  const lang=loginLang();
  location.assign('/auth/login?next='+encodeURIComponent(location.pathname.startsWith('/v51')?'/v51/':'/v5/')+(lang?'&lang='+lang:''));
  return new Promise(()=>{});
 }
 async function leave(){
  // #3050: 4.1 로그아웃과 같은 서버 길(POST /auth/logout)로 나가고, 로그인 표시·캐시를 비운다.
  const subject=doc?.subject||'';
  await fetch('/auth/logout',{method:'POST',credentials:'same-origin',headers:{accept:'application/json'}}).catch(()=>{});
  me=null;doc=null;shares=null;pulled.clear();bare.clear();rowAt.clear();fresh.clear();
  try{
   localStorage.removeItem('lovetree.v41.login-subject');
   for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith('lovetree.v41.workspace-cache:'))localStorage.removeItem(k)}
   if(subject){localStorage.removeItem('lt5.extra.'+subject);localStorage.removeItem('lt5.extrasImported.'+subject);localStorage.removeItem('lt5.keep.'+subject)}
   localStorage.removeItem('lt72.pendingPlay');
  }catch{}
  try{sessionStorage.removeItem(NEXT_KEY)}catch{}
  return null;
 }

 // ---------- 댓글 · 마음 · 팔로우 (4.1 과 같은 공개 경로) ----------
 function commentRow(c,shareId,momentKey){
  const removed=c?.deleted===true;
  const mine=!removed&&c?.mine===true;
  return {id:c?.id||'',parentId:String(c?.parentId||''),deleted:removed,
   who:removed?'':(c?.authorHandle||(mine?(me?.name||T('me')):String(c?.authorLabel||'').replace(/^@/,''))),
   text:typeof c?.body==='string'?c.body:'',sec:typeof c?.sec==='number'&&Number.isFinite(c.sec)&&c.sec>=0?c.sec:null,mine,edited:!removed&&c?.edited===true,
   canEdit:!removed&&c?.canEdit===true,canDelete:!removed&&c?.canDelete===true,canRestore:c?.canRestore===true,
   authorHandle:c?.authorHandle||'',authorLabel:c?.authorLabel||'',aiTester:c?.aiTester===true,isOwner:c?.isOwner===true,
   createdAt:c?.createdAt||'',updatedAt:c?.updatedAt||'',shareId,momentId:momentKey};
 }
 async function comments(p){
  if(me)await ready();
  const shareId=await shareFor(p.treeKey);
  // 내 공개 주소를 읽지 못한 것이면 댓글이 없는 것이 아니다(#3135).
  if(!shareId&&!shares&&FIVE_ONE()&&(doc?.trees||[]).some(t=>t.id===p.treeKey))throw fail(503);
  if(!shareId)return [];
  const q=p.includeDeleted===true?'?includeDeleted=1':'';
  const got=await http('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(p.momentKey)+'/comments'+q);
  const rows=(Array.isArray(got?.comments)?got.comments:[]).filter(c=>c&&(p.includeDeleted===true||!c.deleted))
   .slice().sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||String(a.id||'').localeCompare(String(b.id||'')));
  // #2953: 4.1 댓글 머리줄(역할 표시 · 공개 아이디 · 주인 칩)과 번역 단추가 쓰는 값을 그대로 넘긴다.
  return rows.map(c=>commentRow(c,shareId,p.momentKey));
 }
 let commentSlip=null;
 async function comment(p){
  await ready();
  const shareId=await shareFor(p.treeKey);
  if(!shareId)throw fail(404);
  const body={body:String(p.text??'')};
  if(p.parentId)body.parentId=String(p.parentId);
  if(p.sec!==undefined)body.sec=p.sec;
  // 같은 글의 다시 보내기는 같은 키. 글·초를 바꾸거나 저장이 확인되면 새 키.
  const sig=[p.treeKey,p.momentKey,body.parentId||'',body.body,p.sec===undefined?'':String(p.sec)].join('\u0001');
  if(!commentSlip||commentSlip.sig!==sig)commentSlip={sig,key:clientKey()};
  const idem=commentSlip.key;
  let got;
  try{got=await http('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(p.momentKey)+'/comments',
   {method:'POST',body,headers:{'idempotency-key':idem}})}
  catch(e){if(e.status&&e.status<500)commentSlip=null;throw e}
  commentSlip=null;
  const row=got?.comment;
  if(!row?.id)return {id:''};
  return commentRow({...row,mine:true,body:row.body??String(p.text??'')},shareId,p.momentKey);
 }
 async function editComment(p){
  await ready();
  const shareId=await shareFor(p.treeKey);
  if(!shareId)throw fail(404);
  const got=await http('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(p.momentKey)+'/comments/'+encodeURIComponent(String(p.id??'')),
   {method:'PATCH',body:{body:String(p.text??'')}});
  return got?.comment?commentRow(got.comment,shareId,p.momentKey):null;
 }
 async function uncomment(p){
  await ready();
  await http('/api/community/comments/'+encodeURIComponent(String(p.id??'')),{method:'DELETE'});
  return true;
 }
 async function restoreComment(p){
  await ready();
  const got=await http('/api/community/comments/'+encodeURIComponent(String(p.id??''))+'/restore',{method:'POST'});
  return got?.comment||null;
 }
 async function like(p){
  // 친구 · 추천 트리(s0 · s1000 …)의 순간은 서버에 없다. 5.1 은 내 체험 기록에 남긴다
  if(FIVE_ONE()&&/^s(\d{1,2}|\d{4,})$/.test(p.treeKey))return (await import('/v51/hearts51.js')).flip(p.treeKey,p.momentKey,p.on===true);
  await ready();
  const on=p.on===true,mineTree=()=>FIVE_ONE()&&(doc?.trees||[]).some(t=>t.id===p.treeKey);
  let shareId=await shareFor(p.treeKey);
  // #3135: 공개 주소 목록을 못 읽으면 한 번 다시 읽어 보고, 그래도 못 읽으면 저장하지 않은 채 실패로 알려 화면이 누르기 전으로 되돌리게 한다.
  if(!shareId&&!shares&&mineTree()){
   shareId=await shareFor(p.treeKey);
   if(!shareId&&!shares)throw fail(503);
  }
  // #2950: 나만 보기 트리(공개 주소 없음)에서 누른 마음은 4.1 반응 저장소에 넣을 수 없다 — 이 기기에 '내 마음'으로 남긴다.
  if(!shareId){
   const tree=(doc?.trees||[]).find(t=>t.id===p.treeKey);
   if(!tree||!tree.moments.some(m=>m.id===p.momentKey))throw fail(404);
   const all=extras(),t=all.trees[p.treeKey]||{};
   t.moments={...(t.moments||{})};
   t.moments[p.momentKey]={...(t.moments[p.momentKey]||{}),liked:on};
   all.trees[p.treeKey]=t;setExtras(all);
   return {likes:on?1:0};
  }
  const got=await http('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(p.momentKey)+'/reaction',
   {method:on?'PUT':'DELETE',...(on?{body:{kind:'heart'}}:{})});
  return {likes:Number.isFinite(got?.hearts)?got.hearts:0};
 }
 async function follow(p){
  await ready();
  const who=String(p.who??'');
  if(!who)throw fail(400);
  await http('/api/community/follows/'+encodeURIComponent(who),{method:p.on===true?'PUT':'DELETE'});
  return followList();
 }

 function stripUnsentMoment(all,id,momentKey){
  const slot=all.unsent?.[id],row=slot?.body?.moments?.[momentKey];
  if(!row||typeof row!=='object')return;
  const next={...row};delete next.memo;delete next.ticks;
  all.unsent={...all.unsent,[id]:{...slot,body:{...slot.body,moments:{...slot.body.moments,[momentKey]:next}}}};
 }
 function alignUnsentLoose(all,id){
  const slot=all.unsent?.[id];
  if(!slot?.body||!('loose' in slot.body)||!Array.isArray(all.trees[id]?.loose))return;
  all.unsent={...all.unsent,[id]:{...slot,body:{...slot.body,loose:all.trees[id].loose}}};
 }
 // #2954: 순간 하나를 내 다른 트리로 옮긴다 — 4.1 순간 옮기기와 같은 길(도메인 moveMoment → 워크스페이스 PATCH, 새 표·마이그레이션 없음).
 // 원래 트리가 메모를 열지 않았으면 서버가 저장 안에서 메모를 가른 뒤의 값을 다시 읽는다.
 // 그 메모를 받는 트리로 다시 보내면, 메모를 연 트리에 방금 뺀 글이 도로 붙는다.
 async function move(p){
  await ready();
  const from=(doc?.trees||[]).find(t=>t.id===p.treeKey),to=(doc?.trees||[]).find(t=>t.id===p.toKey);
  if(!from||!to||from.id===to.id)throw fail(404);
  const d=await domainReady();
  let moved;
  try{moved=d.moveMoment({version:1,trees:doc.trees,prefs:{}},from.id,String(p.momentKey||''),to.id,undefined,new Date().toISOString())}
  catch{throw fail(400)}
  const after=moved.state.trees,ids=[from.id,to.id];
  const upsert=after.filter(t=>ids.includes(t.id)),remove=ids.filter(id=>!after.some(t=>t.id===id));
  const prior=extras(),src=prior.trees[from.id],row=src?.moments?.[p.momentKey];
  const sourceClosed=!!row&&src.memoOpen!==true;
  const memoText=typeof row?.memo==='string'?row.memo:'';
  await write(upsert,remove);
  // #3379: 기기 사본의 속마음 모양(looks.mv)도 옮긴 순간을 따라간다.
  {const got=extras(),s0=got.trees[from.id],t0=got.trees[to.id]||{};
   const movedLook=s0?.looks?.mv&&Object.hasOwn(s0.looks.mv,p.momentKey)?s0.looks.mv[p.momentKey]:undefined;
   if(movedLook!==undefined){
    t0.looks={...(t0.looks||{}),mv:{...(t0.looks?.mv||{}),[p.momentKey]:movedLook}};
    s0.looks={...s0.looks,mv:{...s0.looks.mv}};delete s0.looks.mv[p.momentKey];
    got.trees[to.id]=t0;setExtras(got)
   }}
  const all=extras();
  if(sourceClosed){
   const read=async id=>{try{return (await http('/api/v5/tree-extras?treeId='+encodeURIComponent(id)))?.extras||null}catch{return null}};
   const srcLeft=after.some(t=>t.id===from.id);
   const gotSrc=srcLeft?await read(from.id):null,gotDst=await read(to.id);
   const slip=list=>!!memoText.trim()&&Array.isArray(list)&&list.some(x=>x&&x.from===p.momentKey&&x.text===memoText);
   const parked=slip(gotSrc?.loose)||(!srcLeft&&slip(gotDst?.loose));
   const dst=all.trees[to.id]||{},ms={...(dst.moments||{})},liked=ms[p.momentKey]?.liked??row.liked;
   const serverMoment=gotDst?.moments?.[p.momentKey];
   if(serverMoment&&typeof serverMoment==='object')ms[p.momentKey]={...serverMoment};
   else{const copy={...row};delete copy.memo;delete copy.ticks;ms[p.momentKey]=copy}
   if(serverMoment&&typeof serverMoment==='object'){
    if(!('memo' in serverMoment))delete ms[p.momentKey].memo;
    if(!('ticks' in serverMoment))delete ms[p.momentKey].ticks;
   }
   if(liked)ms[p.momentKey].liked=liked;
   dst.moments=ms;
   if(Array.isArray(gotDst?.loose))dst.loose=gotDst.loose;
   if(typeof gotDst?.memoOpen==='boolean')dst.memoOpen=gotDst.memoOpen;
   all.trees[to.id]=dst;
   if(srcLeft&&all.trees[from.id]){
    const s=all.trees[from.id];
    if(s.moments){s.moments={...s.moments};delete s.moments[p.momentKey]}
    if(Array.isArray(gotSrc?.loose))s.loose=gotSrc.loose;
   }
   if(!srcLeft)delete all.trees[from.id];
   stripUnsentMoment(all,to.id,p.momentKey);
   if(Array.isArray(gotSrc?.loose))alignUnsentLoose(all,from.id);
   if(Array.isArray(gotDst?.loose))alignUnsentLoose(all,to.id);
   setExtras(all);
   if(parked&&typeof T==='function'&&typeof LT==='object'&&LT&&typeof LT.toast==='function')LT.toast(T('memoKeptAside'));
   return {key:to.id};
  }
  const dst=all.trees[to.id]||{},liveSrc=all.trees[from.id];
  if(row){
   dst.moments={...(dst.moments||{})};dst.moments[p.momentKey]=row;
   if(liveSrc?.moments){liveSrc.moments={...liveSrc.moments};delete liveSrc.moments[p.momentKey]}
   all.trees[to.id]=dst;
  }
  if(!after.some(t=>t.id===from.id))delete all.trees[from.id];
  setExtras(all);
  if(row){const direct=keepExtras(to.id,{moments:{[p.momentKey]:row}});await sendExtras(to.id,direct).catch(()=>{})}
  return {key:to.id};
 }
 // #3379: 순간 하나와 새 트리를 한 번의 작업 기록 저장으로 함께 만든다(도메인 treeFromMoments → PATCH upsert·remove).
 // 실패하면 서버가 아무것도 쓰지 않으므로 순간은 원래 자리에 남고 빈 트리도 생기지 않는다.
 async function moveToNewTree(p){
  await ready();
  const d=await domainReady();
  const from=(doc?.trees||[]).find(t=>t.id===p.treeKey);
  const momentKey=String(p.momentKey||''),name=String(p.name??'').trim();
  if(!from||!momentKey)throw fail(404);
  let made;
  try{made=d.treeFromMoments({version:1,trees:doc.trees,prefs:{}},from.id,[momentKey],{subject:name},new Date().toISOString())}
  catch{throw fail(400)}
  const after=made.state.trees.map(t=>t.id===made.treeId?{...t,title:name}:t),ids=[from.id,made.treeId];
  const upsert=after.filter(t=>ids.includes(t.id)),remove=ids.filter(id=>!after.some(t=>t.id===id));
  await write(upsert,remove);
  // 기기 사본도 옮긴 순간의 값과 속마음 모양을 옮긴다(서버가 같은 저장에서 옮긴 값과 같은 모양).
  const all=extras(),src=all.trees[from.id],dst=all.trees[made.treeId]||{};
  const row=src?.moments?.[momentKey];
  if(row){dst.moments={...(dst.moments||{}),[momentKey]:row};src.moments={...src.moments};delete src.moments[momentKey]}
  const movedLook=src?.looks?.mv&&Object.hasOwn(src.looks.mv,momentKey)?src.looks.mv[momentKey]:undefined;
  if(movedLook!==undefined){dst.looks={...(dst.looks||{}),mv:{...(dst.looks?.mv||{}),[momentKey]:movedLook}};src.looks={...src.looks,mv:{...src.looks.mv}};delete src.looks.mv[momentKey]}
  if(row||movedLook!==undefined)all.trees[made.treeId]=dst;
  if(!after.some(t=>t.id===from.id))delete all.trees[from.id];
  setExtras(all);
  if(row){const direct=keepExtras(made.treeId,{moments:{[momentKey]:row}});await sendExtras(made.treeId,direct).catch(()=>{})}
  return {key:made.treeId,name};
 }
 // #2953: 댓글 번역 — 4.1 과 같은 서버 창구(POST /api/text-translations)를 쓴다. 켜져 있는지는 status 로 묻는다.
 async function translationStatus(){
  try{return (await http('/api/text-translations/status'))?.enabled===true}catch{return false}
 }
 async function translate(p){
  await ready();
  return await http('/api/text-translations',{method:'POST',body:{source_kind:'comment',source_id:String(p.id||''),share_id:String(p.shareId||''),target_lang:(typeof Lang==='object'&&Lang.now)||'ko'}});
 }
 // ---------- 5 놀이 기록(#2884 ①): 5 전용 표(lovetree_v5_plays) ----------
 // 서버가 준 판 한 줄을 5 화면이 쓰는 play 모양으로 바꾼다(기기 저장 extras 의 play 와 같은 칸).
 // #3180: 편 번호(laugh-bts · scene-bts)로 저장한 판은 어느 놀이인지와 편을 나눠 준다.
 const packIn=game=>{const m=/^(laugh|cup|v|scene|past|stop|yeo|binge|first)-[a-z0-9]+$/.exec(String(game||''));return m?{id:m[1]==='scene'?'v':m[1],pack:m[0]}:{id:game}};
 const playOf=p=>p?({...packIn(p.game),version:p.version,mode:p.mode,turns:Array.isArray(p.turns)?p.turns:[],
   ...(p.score===null||p.score===undefined?{}:{score:p.score}),...(p.big===null||p.big===undefined?{}:{big:p.big}),
   result:p.result,custom:!!p.custom,
   // #3180 직접 만든 놀이: 공유한 트리의 판(byHand)이나 내 기록(sourceKind made)
   ...(p.byHand===true||p.sourceKind==='made'?{byHand:true,...(Array.isArray(p.quiz||p.data?.quiz)?{data:{quiz:p.quiz||p.data.quiz}}:{})}:{})}):null;
 async function savePlay(p){
  await ready();
  const body={clientKey:String(p.clientKey||''),game:String(p.game||''),version:Number.isInteger(p.version)?p.version:1,
   mode:typeof p.mode==='string'?p.mode:'',result:String(p.result||''),score:Number.isInteger(p.score)?p.score:null,
   big:Number.isInteger(p.big)?p.big:null,custom:p.custom===true,turns:Array.isArray(p.turns)?p.turns:[]};
  if(p.treeId)body.treeId=String(p.treeId);
  const got=await http('/api/v5/plays',{method:'POST',body});
  return playOf(got?.play);
 }
 async function plays(q={}){
  await ready();
  if(q.echo){const got=await http('/api/v5/plays?scope=echo');return Array.isArray(got?.echo)?got.echo:[]}      // #3180 친구 결과
  const params=new URLSearchParams();
  if(q.treeId)params.set('treeId',String(q.treeId));
  if(q.limit)params.set('limit',String(q.limit));
  const query=params.toString();
  const ask=async()=>{const got=await http('/api/v5/plays'+(query?'?'+query:''));return Array.isArray(got?.plays)?got.plays:[]};
  // #3135: 5.1 은 화면을 열며 같은 목록을 세 곳(트리 목록 · 안 심은 놀이 · 홈)에서 묻는다. 10초 안에 받은 답은 나눠 쓴다. 실패와 다른 사람의 답은 남기지 않는다.
  if(!FIVE_ONE()||query!=='limit=50')return ask();
  const who=doc?.subject||'';
  if(playsHeld?.who===who&&Date.now()-playsHeld.at<10000)return [...await playsHeld.rows];
  const held={who,at:Date.now(),rows:ask()};playsHeld=held;
  try{return [...await held.rows]}catch(e){if(playsHeld===held)playsHeld=null;throw e}
 }
 // 목록의 내 트리들에 서버가 기억하는 판 요약을 붙인다(다른 기기에서 심은 트리도 결과가 보이게).
 async function withPlays(rows){
  if(!rows.some(t=>t&&t.mine&&!t.play))return rows;
  let list=[];try{list=await plays({limit:50})}catch{return rows}
  const byTree=new Map(list.filter(p=>p&&p.treeId).map(p=>[p.treeId,playOf(p)]));
  for(const t of rows)if(t&&!t.play&&byTree.has(t.key))t.play=byTree.get(t.key);
  return rows;
 }
 // ---------- 5 트리 전용 값(#3000 묶음 C): 서버 표 lovetree_v5_tree_extras ----------
 // 내 트리는 ?treeId=, 공개 트리는 ?shareId= 로 읽는다. 쓰기는 주인(로그인)만.
 async function readTreeExtras(q={}){
  const shareId=typeof q.shareId==='string'?q.shareId:'';
  if(shareId){
   const got=await http('/api/v5/tree-extras?shareId='+encodeURIComponent(shareId));
   return got?.extras??null;
  }
  await ready();
  const treeId=typeof q.treeId==='string'?q.treeId:String(q.treeId??'');
  const got=await http('/api/v5/tree-extras?treeId='+encodeURIComponent(treeId));
  return got?.extras??null;
 }
 // 보낸 칸만 바뀌는 부분 저장. 순간 값(moments)은 키별로 합쳐지고 null 이면 지운다.
 async function saveTreeExtras(treeId,part){
  await ready();
  const extras=part&&typeof part==='object'&&!Array.isArray(part)?part:{};
  const got=await http('/api/v5/tree-extras',{method:'PUT',body:{treeId:String(treeId??''),extras}});
  return got?.extras??null;
 }
 // 기기에만 있던 5 전용 값을 서버로 옮길 모양으로 다듬는다(열림 상태 open 과 내 마음 liked 는 기기 전용이라 뺀다).
 function deviceExtrasForServer(one,treeMomentIds){
  if(!one||typeof one!=='object'||Array.isArray(one))return null;
  const out={};
  if(typeof one.kind==='string'&&one.kind)out.kind=one.kind;
  if(typeof one.skin==='string'&&one.skin)out.skin=one.skin;
  if(typeof one.genre==='string'&&one.genre)out.genre=one.genre;
  if(typeof one.memoOpen==='boolean')out.memoOpen=one.memoOpen;
  if(typeof one.memoTake==='boolean')out.memoTake=one.memoTake;
  if(typeof one.anniversaryDate==='string'||one.anniversaryDate===null)out.anniversaryDate=one.anniversaryDate;
  const stay=typeof one.stayMomentKey==='string'?one.stayMomentKey:(typeof one.stay==='string'?one.stay:'');
  if(stay&&(!treeMomentIds||treeMomentIds.has(stay)))out.stayMomentKey=stay;
  if(one.play&&typeof one.play==='object'&&!Array.isArray(one.play))out.play=one.play;
  if(one.looks&&typeof one.looks==='object'&&!Array.isArray(one.looks))out.looks=one.looks;
  if(Array.isArray(one.loose)&&one.loose.length){
   const loose=one.loose.map(x=>({memoKey:String(x?.memoKey||''),text:String(x?.text||''),from:String(x?.from||'')})).filter(x=>x.text);
   if(loose.length)out.loose=loose;
  }
  if(one.moments&&typeof one.moments==='object'&&!Array.isArray(one.moments)){
   const ms={};
   for(const [k,m] of Object.entries(one.moments)){
    if(!m||typeof m!=='object'||Array.isArray(m))continue;
    if(treeMomentIds&&!treeMomentIds.has(k))continue;
    const row={};
    for(const f of ['start','hit','end','whole','out','memo','ticks','shape','feel','vertical','people','year','at'])if(m[f]!==undefined)row[f]=m[f];
    if(Object.keys(row).length)ms[k]=row;
   }
   if(Object.keys(ms).length)out.moments=ms;
  }
  return Object.keys(out).length?out:null;
 }
 // 처음 로그인 때 한 번만: 기기에만 있던 값을 서버로 올린다. 서버 값이 있으면 서버가 이긴다(서버 값 유지).
 async function importLocalExtras(){
  const empty={imported:[],skipped:[],ignored:[],invalid:[],done:false};
  if(!me)return empty;
  await ready();
  const subject=doc?.subject||'';
  const flag='lt5.extrasImported.'+subject;
  let done=false;try{done=!!subject&&localStorage.getItem(flag)==='1'}catch{}
  if(done)return {...empty,done:true};
  const local=extras(),trees={};
  const treeMoments=new Map((doc?.trees||[]).map(t=>[t.id,new Set((t.moments||[]).map(m=>m&&m.id).filter(Boolean))]));
  for(const [treeId,one] of Object.entries(local?.trees||{})){
   const clean=deviceExtrasForServer(one,treeMoments.get(treeId));
   if(clean)trees[treeId]=clean;
  }
  // 기기에 올릴 값이 없으면 '올렸다' 표시를 남기지 않는다 — 나중에 생긴 기기 값도 처음 한 번은 올라가게.
  if(!Object.keys(trees).length)return {...empty,done:true};
  const got=await http('/api/v5/tree-extras/import',{method:'POST',body:{trees},silent:true});
  if(subject){try{localStorage.setItem(flag,'1')}catch{}}
  return {imported:Array.isArray(got?.imported)?got.imported:[],skipped:Array.isArray(got?.skipped)?got.skipped:[],
   ignored:Array.isArray(got?.ignored)?got.ignored:[],invalid:Array.isArray(got?.invalid)?got.invalid:[],done:true};
 }
 // ---------- 5 사람: 러비 목록 · 사람 화면 · 모으기 · 빠졌다 (#3000 묶음 D, 5 전용 경로) ----------
 // 공개 읽기는 로그인 없이도 된다. 쓰기(모으기·빠졌다)는 로그인한 본인만 — 4.1 팔로우와 다른 표를 쓴다.
 async function loveesList(){
  const got=await http('/api/v5/lovees');
  return (Array.isArray(got?.lovees)?got.lovees:[]).map(r=>({who:String(r?.handle||''),followers:Number(r?.followers)||0,trees:Number(r?.trees)||0})).filter(r=>r.who);
 }
 async function personPage(p){
  const got=await http('/api/v5/people?person='+encodeURIComponent(String(p?.person??'')));
  return {person:String(got?.person||''),on:got?.on===true,fallsToday:Number(got?.fallsToday)||0,
   collectors:(Array.isArray(got?.collectors)?got.collectors:[]).map(c=>({who:typeof c?.handle==='string'?c.handle:''})).filter(c=>c.who)};
 }
 async function collectSet(p){
  await ready();
  const got=await http('/api/v5/collects',{method:'PUT',body:{person:String(p?.person??''),on:p?.on===true}});
  return {person:String(got?.person||''),on:got?.on===true,people:Array.isArray(got?.people)?got.people:[]};
 }
 async function collectList(){
  if(!me)return [];
  const got=await http('/api/v5/collects');
  return Array.isArray(got?.people)?got.people:[];
 }
 async function fellAdd(p){
  await ready();
  const got=await http('/api/v5/falls',{method:'POST',body:{person:String(p?.person??'')}});
  return {person:String(got?.person||''),n:Number(got?.n)||0,created:got?.created===true};
 }
 async function fellToday(){
  const got=await http('/api/v5/falls');
  return (Array.isArray(got?.rows)?got.rows:[]).map(r=>({person:String(r?.personId||''),n:Number(r?.n)||0})).filter(r=>r.person&&r.n>0);
 }
 // ---------- 새 소식 · 가져가기 (4.1 과 같은 길) ----------
 // 내 소식: 4.1 '내 소식' 목록(GET /api/community/my-news)을 5 소식 모양으로 옮긴다.
 //  · 4.1 과 같이 목록을 부르는 순간 서버가 '여기까지 읽음'을 남긴다 — 그래서 온 줄은 모두 읽음이다.
 //  · 안 읽은 수는 목록을 열지 않고 newsUnread(GET /api/community/my-news/unread-count)로만 센다.
 async function news(q={}){
  await ready();
  const got=await http('/api/community/my-news'+(q.v51?'?v51=1':''));
  const trees=new Map((doc?.trees||[]).map(t=>[t.id,t]));
  const out=[];
  for(const [nth,line] of (Array.isArray(got?.lines)?got.lines:[]).entries()){
   // #3135 알림 문구와 시각만 전달한다. 트리나 작성자가 있는 소식이 아니다.
   if(q.v51&&(line?.kind==='sanction'||line?.kind==='report')&&line.lastBody){
    out.push({id:String(line.id),kind:line.kind,at:Date.parse(line.lastAt),read:true,nth,line:String(line.lastBody)});
    continue;
   }
   // #3376 5.1 발견 반응 소식: 11판처럼 사람 수(n)·제목(title)·영상 번호(video)·발견 번호(discoveryId)를 싣는다.
   if(q.v51&&line?.kind==='discovery'){
    out.push({id:String(line.id),kind:'discovery',at:Date.parse(line.lastAt)||Date.now(),read:true,nth,
     n:Number(line.count)||0,title:String(line.title||''),video:String(line.video||''),discoveryId:String(line.discoveryId||''),
     source:String(line.source||''),treeId:String(line.treeId||''),momentId:String(line.momentId||'')});
    continue;
   }
   const kind={heart:'like',favorite:'take',comment:'comment',reply:'reply',...(q.v51?{follow:'follow'}:{})}[line?.kind];      // #3213 팔로우 소식은 5.1 만 받는다
   if(!kind)continue;
   const who=Array.isArray(line.actorHandles)&&line.actorHandles[0]?String(line.actorHandles[0]):T('someoneAlt');
   const at=Date.parse(line.lastAt)||Date.now();
   if(kind==='reply'){
    out.push({id:String(line.id),kind,who,at,read:true,treeKey:SHARE.test(line.shareId||'')?line.shareId:'',momentKey:line.momentId||'',commentId:String(line.commentId||''),title:'',line:cut(line.lastBody,64),video:'',...(q.v51?{nth}:{})});
    continue;
   }
   const own=trees.get(line.treeId)||null;
   const title=cut(own?.title||own?.subject,64)||T('myTree');
   const m=own&&line.momentId?(own.moments||[]).find(x=>x.id===line.momentId)||null:null;
   out.push({id:String(line.id),kind,who,at,read:true,treeKey:own?own.id:(SHARE.test(line.shareId||'')?line.shareId:''),momentKey:line.momentId||'',commentId:String(line.commentId||''),title,
    line:cut(m?.note||m?.title,64)||'',video:(own&&videoOf(m||(own.moments||[])[0]||{}))||'',...(q.v51?{nth,many:Number(line.count)||1}:{})});
  }
  return out;
 }
 async function newsUnread(q={}){
  if(!me)return 0;
  if(q.v51){const got=await http('/api/community/my-news/unread-count?kinds=1&v51=1');return {total:Number(got?.unreadCount)||0,kinds:got?.kinds||null}}      // #3213 5.1 만 종류별로 묻고, 못 읽으면 0 이라 하지 않고 던진다
  try{const got=await http('/api/community/my-news/unread-count');return Number.isFinite(got?.unreadCount)?got.unreadCount:0}catch{return 0}
 }
 // 가져가기: 남의 공개 트리를 4.1 방문 화면과 같은 저장 길로 내 워크스페이스에 담는다.
 //  · 트리째(새 트리 또는 내 트리에) = POST /api/visits/<shareId>/tree/save
 //  · 한 트리의 순간 여럿(momentKeys) = 같은 tree/save 한 번(순간마다 따로 보내면 담기 한도에 걸린다)
 //  · 순간 하나(내 트리에) = POST /api/visits/<shareId>/moments/<momentId>/save
 let takeSlip=null;
 async function take(p){
  await ready();
  const shareId=String(p.treeKey??'');
  if(!SHARE.test(shareId))throw fail(404);
  const into=typeof p.into==='string'&&p.into?p.into:'';
  const momentKey=typeof p.momentKey==='string'&&p.momentKey?p.momentKey:'';
  const some=Array.isArray(p.momentKeys)?[...new Set(p.momentKeys.filter(k=>typeof k==='string'&&k))]:[];
  // 같은 담기의 다시 보내기는 같은 키. 성공하거나 담는 대상을 바꾸면 새 키(일부러 한 번 더 담으면 두 개).
  const sig=[shareId,into,momentKey,some.join(',')].join('\u0001');
  if(!takeSlip||takeSlip.sig!==sig)takeSlip={sig,key:clientKey()};
  const key=takeSlip.key;
  let got;
  try{
   if(into&&momentKey){
    got=await http('/api/visits/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentKey)+'/save',
     {method:'POST',body:{expectedSubject:doc.subject,expectedRevision:doc.revision,treeId:into,allowDuplicate:true},headers:{'idempotency-key':key}});
   }else{
    const body={expectedSubject:doc.subject,expectedRevision:doc.revision,allowDuplicate:true};
    if(into)body.treeId=into;
    if(momentKey||some.length)body.momentIds=momentKey?[momentKey]:some;
    got=await http('/api/visits/'+encodeURIComponent(shareId)+'/tree/save',{method:'POST',body,headers:{'idempotency-key':key}});
   }
  }catch(e){if(e.status&&e.status<500&&e.status!==429)takeSlip=null;throw e}
  takeSlip=null;
  const saved=String(got?.treeId||'');
  if(!saved)throw fail(500);
  doc=null;await load();
  return {key:saved,copied:Number.isFinite(got?.copied)?got.copied:(momentKey?1:0),skipped:Array.isArray(got?.skipped)?got.skipped:[]};
 }

 // account.js 의 call(method,data) 와 같은 약속: 성공하면 JSON 값, 실패하면 Error(상태 번호).
 async function call(method,data={}){
  const p=JSON.parse(JSON.stringify(data??{}));
  try{
   if(method==='current'){await probe();if(me&&!me.name)me=await person();return me?{...me,characterId:lemon()}:null}
   if(method==='enter')return enter();
   if(method==='leave')return leave();
   if(method==='lemon'){if(!me)throw fail(401);if(!pickable().includes(p.characterId))throw fail(400);      // 일곱째(rewind)는 5.1 만 고른다
    // #3213: 5.1 은 서버에 저장한다. 저장할 길이나 칸이 아직 없는 서버면 전처럼 이 기기에만 두고 다음 로그인 때 올린다.
    //   그 밖의 실패(제재 · 횟수 · 연결)는 바꾸지 않고 올려 화면이 알린다: 저장되지 않은 얼굴을 저장된 것처럼 보이지 않는다.
    if(FIVE_ONE()&&mode==='server'){try{await http('/api/v5/character',{method:'PUT',body:{characterId:p.characterId}});if(myHandle)keepFace(myHandle,p.characterId)}catch(e){if(e?.code!=='v5_character_unavailable'&&e?.status!==404)throw e;myFace=p.characterId}}
    try{localStorage.setItem('lt5.lemon',p.characterId)}catch{}return true}
   if(method==='list')return me?mineList():[];
   if(method==='tree')return oneTree(p.treeKey);
   if(method==='browse')return browse();
   if(method==='open')return open(p);
   if(MINE.has(method))return await change(method,p);
   if(method==='comments')return await comments(p);
   if(method==='comment')return await comment(p);
   if(method==='editComment')return await editComment(p);
   if(method==='uncomment')return await uncomment(p);
   if(method==='restoreComment')return await restoreComment(p);
   if(method==='like')return await like(p);
   if(method==='move')return await move(p);
  if(method==='moveToNewTree')return await moveToNewTree(p);
   if(method==='translateStatus')return await translationStatus();
   if(method==='translate')return await translate(p);
   if(method==='follows')return await followList();
   if(method==='follow')return await follow(p);
   if(method==='savePlay')return await savePlay(p);
   if(method==='plays')return await plays(p);
   if(method==='news')return await news(p);
   if(method==='channels'){const w=['url','off','seen'].some(k=>k in p&&p[k]!==''&&p[k]!=null);return http('/api/v5/channels',w?{method:'POST',body:p}:{})}
   if(method==='newsUnread')return await newsUnread(p);
   if(method==='take')return await take(p);
  if(method==='lovees')return await loveesList();
  if(method==='person')return await personPage(p);
  if(method==='collect')return await collectSet(p);
  if(method==='collects')return await collectList();
  if(method==='crush')return await fellAdd(p);
  if(method==='crushes')return await fellToday();
   // 4.1 은 목록을 여는 순간 읽음이다(줄별 읽음 쓰기가 없다) — 5 쪽 목록 표시만 바꾼다.
   if(method==='read')return true;
   // 놀이·방은 4.1 서버에 저장 자리가 없다 — 5 기기 안에만 둔다.
   throw fail(501);
  }catch(error){
   if(error instanceof Stop){const e=Error(String(error.status));e.code=error.code||'';e.status=error.status;e.signaled=error.signaled===true;throw e}
   throw error;
  }
 }
 // #3000 묶음 E·F: 아래는 새 함수만 더한다 — 기존 call·savePlay·plays 등은 그대로 둔다.
// 2판 새 놀이 7종의 확장 값(made·genre·who·say·data·versus·sourceShareId·sourceKind)까지 저장한다.
 async function savePlayFull(p){
  await ready();
  const body={clientKey:String(p.clientKey||''),game:String(p.game||''),version:Number.isInteger(p.version)?p.version:1,
   mode:typeof p.mode==='string'?p.mode:'',result:String(p.result||''),score:Number.isInteger(p.score)?p.score:null,
   big:Number.isInteger(p.big)?p.big:null,custom:p.custom===true,turns:Array.isArray(p.turns)?p.turns:[]};
  if(p.treeId)body.treeId=String(p.treeId);
  if(p.made===true)body.made=true;
  if(typeof p.genre==='string'&&p.genre)body.genre=p.genre;
  if(typeof p.who==='string'&&p.who)body.who=p.who;
  if(typeof p.say==='string'&&p.say)body.say=p.say;
  if(p.data&&typeof p.data==='object'&&!Array.isArray(p.data)&&Object.keys(p.data).length)body.data=p.data;
  if(typeof p.versus==='string'&&p.versus)body.versus=p.versus;
  if(typeof p.sourceShareId==='string'&&p.sourceShareId)body.sourceShareId=p.sourceShareId;
  if(typeof p.sourceKind==='string'&&p.sourceKind)body.sourceKind=p.sourceKind;
  if(p.visibility==='link')body.visibility='link';      // #3180 보내려고 만든 놀이
  const got=await http('/api/v5/plays',{method:'POST',body});
  const row=got?.play;
  if(!row)return null;
  return {...playOf(row),
   ...(row.made===true?{made:true}:{}),...(row.genre?{genre:row.genre}:{}),...(row.who?{who:row.who}:{}),
   ...(row.say?{say:row.say}:{}),...(row.data&&Object.keys(row.data).length?{data:row.data}:{}),
   ...(row.versus?{versus:row.versus}:{}),...(row.sourceShareId?{sourceShareId:row.sourceShareId}:{}),
   ...(row.sourceKind?{sourceKind:row.sourceKind}:{})};
 }
 // 놀이 수: 공개 합계 읽기·오늘 한 번 세기(같은 사람·같은 놀이·같은 날은 서버가 한 줄만 남긴다).
 async function playCounts(q={}){
  // #3180: 편은 따로 읽는다 — 해 본 사람 수(packs)와 편 하나의 다른 사람들 결과(pack). 다섯 사람이 안 되면 서버가 주지 않는다.
  if(q&&q.packs){const got=await http('/api/v5/play-counts?packs=1');return Array.isArray(got?.packs)?got.packs:[]}
  if(q&&q.pack){const got=await http('/api/v5/play-counts?pack='+encodeURIComponent(String(q.pack)));return got?.result||null}
  const game=q&&q.game?String(q.game):'';
  const got=await http('/api/v5/play-counts'+(game?'?game='+encodeURIComponent(game):''));
  return {games:Array.isArray(got?.games)?got.games:[],today:String(got?.today||'')};
 }
 async function countPlay(game,shareId=''){
  await ready();
  const body={game:String(game||'')};
  if(shareId)body.shareId=String(shareId);
  return await http('/api/v5/play-counts',{method:'POST',body,silent:true});
 }
 // 세계 첫눈: 한 영상에서 반한 초를 한 사람에 하나 보내고, 서버가 센 세계 최다 초를 받는다.
 async function taps(video, tap={}){
  const body={video:String(video||'')},src=tap&&typeof tap==='object'?tap:{};
  if(typeof src.sec==='number'&&Number.isFinite(src.sec)){body.sec=src.sec;body.visitor=String(src.visitor||'');if(typeof src.land==='string'&&/^[A-Za-z]{2}$/.test(src.land))body.land=src.land.toUpperCase()}
  const got=await http('/api/taps',{method:'POST',body,silent:true});
  return {n:Number(got?.n)||0,top:typeof got?.top==='number'?got.top:null,most:Number(got?.most)||0,lands:Array.isArray(got?.lands)?got.lands:[]};
 }
 // #3034 4): 로그인 전에 방 상태만 본다(open·full·closed·expired). 방 내용은 오지 않는다.
 async function roomPeek(key){
  try{const got=await http('/api/v5/rooms?key='+encodeURIComponent(String(key||'')));return got?.room?.state||''}catch{return ''}
 }
 // 2인 방: 만들기({game})·들어가기({key})·차례({key,rev,turn})·나가기({key,leave:true}). visitor 자기신고는 보내지 않는다.
 async function room(fields={}){
  await ready();
  const src=fields&&typeof fields==='object'&&!Array.isArray(fields)?fields:{};
  const body={};
  if(src.key){body.key=String(src.key);if(src.leave===true)body.action='leave';else if(src.turn!==undefined)body.action='turn';else body.action='join'}
  else{body.action='create';body.game=String(src.game||'')}
  if(src.rev!==undefined)body.rev=Number(src.rev);
  if(src.turn!==undefined)body.turn=src.turn;
  if(src.bye===true)body.bye=true;
  const got=await http('/api/v5/rooms',{method:'POST',body});
  return got?.room??got;
 }
 // 축하 공유 상태: 주인 쓰기(PUT)·공개 읽기(GET, 4.x 공개 규칙).
 async function shareState(shareId){
  const got=await http('/api/v5/share-state?shareId='+encodeURIComponent(String(shareId??'')));
  return got?.shareState??null;
 }
 // memo: 그 링크에만 메모를 담는다(#3192). 답에 실린 memoKey 를 주소의 # 뒤에 붙여 보낸다. 주인에게만 온다.
 async function saveShareState(shareId,state,{memo=false}={}){
  await ready();
  const src=state&&typeof state==='object'&&!Array.isArray(state)?state:{};
  const got=await http('/api/v5/share-state',{method:'PUT',body:{shareId:String(shareId??''),state:src,...(memo?{memo:true}:{})}});
  return got?.shareState??null;
 }
 // #3213: 주인의 트리 하나에서 살아 있는 주소와 공개 상태를 함께 읽는다.
 // 방식이 다르면 새로 만들되, 기존 주소를 바탕으로 한 요청은 그 주소가 살아 있을 때만 반영한다.
 async function shareTree(treeKey,mode,{requirePublic=false,expectedId='',anchor='',list=false}={}){
  const check=shareGuard(treeKey);
  await ready();
  const tree=doc.trees.find(t=>t.id===treeKey);
  if(!tree)throw fail(404);
  const video=mode==='video',withMemo=mode==='withMemo';
  const before=await treeAccess(treeKey),rows=before.activeShares;
  check();
  const prior=anchor?rows.find(r=>r.id===anchor):rows[0];
  if(anchor&&!prior||requirePublic&&before.visibility!=='public'&&!prior)throw fail(409);
  const hit=list?prior:rows.find(r=>(!expectedId||r.id===expectedId)&&
   (r.mode==='video')===video&&(r.withMemo===true)===withMemo);
  let shareId=hit?.id||'';
  if(expectedId&&expectedId!==shareId)throw fail(409);
  const first=before.visibility==='private'&&!prior;
  let made=false;
  if(!shareId){
   const view='book';
   const body={treeId:tree.id,view};
   if(video)body.mode='video';
   const {preview}=await http('/api/shares/preview',{method:'POST',body,beforeSend:check});
   const order={treeId:tree.id,view,previewToken:String(preview?.previewToken||'')};
   if(video)order.mode='video';
   if(prior)order.shareId=prior.id;
   const got=await http('/api/shares',{method:'POST',body:order,beforeSend:check});
   shareId=String(got?.share?.id||'');
   if(!SHARE.test(shareId))throw fail(500);
   made=!video||got?.videoCreated===true;
  }
  // #2729: 예전 비공개+링크를 복사할 때는 공개 상태를 바꾸지 않는다.
  const opening=first||list&&before.visibility==='private';
  try{
   if(opening){
    if(before.discover)await setTreeDiscover(treeKey,false,undefined,check);
    await setTreeVisibility(treeKey,'public',shareId,check);
   }
   if(list)await setTreeDiscover(treeKey,true,shareId,check);
  }catch(e){
   shares=null;
   check();
   // 쓰기가 실패했고, 다시 읽어도 이번 주소 하나만 있을 때에만 이전 상태로 돌린다.
   if(opening){
    const seen=await treeAccess(treeKey).catch(()=>null);
    check();
    if(list&&seen?.visibility==='public'&&seen.discover&&seen.activeShares.some(r=>r.id===shareId))return shareId;
    if(seen?.activeShares.length===1&&seen.activeShares[0].id===shareId&&!seen.discover&&(made||prior)){
     if(seen.visibility==='public')await setTreeVisibility(treeKey,'private',undefined,check).catch(()=>{});
     if(made)await revokeShare(shareId).catch(()=>{});
    }
   }
   throw e
  }
  // 쓰기가 끝난 뒤 조회만 실패한 것은 취소 사유가 아니다. 다른 창에서 이미 전달했을 수 있다.
  shares=null;
  const after=await treeAccess(treeKey);
  check();
  if(!after.activeShares.some(r=>r.id===shareId)||opening&&after.visibility!=='public'||
     list&&!after.discover||first&&!list&&after.discover)throw fail(409);
  return shareId
 }
 // 서버의 대표 주소 순서: 최신순 목록에서 일반 주소, 메모를 담은 주소, 영상만 순서로 고른다.
 function preferredShare(rows){
  return (rows.find(r=>r.mode!=='video'&&!r.withMemo)||rows.find(r=>r.mode!=='video')||rows[0])?.id;
 }
 // #3034: 이미 있는 내 트리의 공유 번호만 읽는다(공유를 만들거나 공개로 바꾸지 않는다).
 async function shareOf(treeKey){
  if(typeof treeKey!=='string'||!treeKey)return '';
  if(!FIVE_ONE()&&me&&(await ready()).trees.some(t=>t.id===treeKey)){
   return preferredShare((await treeAccess(treeKey)).activeShares)||'';
  }
  return (await shareFor(treeKey))||''
 }
 // #3034: 내 놀이 기록의 공개 범위 바꾸기(public·link·private). 도전 링크 확인에서 놀이 결과를 link 로 올릴 때 쓴다.
 async function savePlayVisibility(playId,visibility){
  await ready();
  const got=await http('/api/v5/plays',{method:'PATCH',body:{playId:String(playId||''),visibility:String(visibility||'')}});
  return got?.play||null
 }
 // #3135 읽기만 하는 길: 내 공유 목록 전 페이지, 내 트리 공개 상태 일괄, 트리 하나 공개 상태, 공개 상태만 바꾸기.
 // 링크를 만들거나 공유 상태를 쓰지 않는다 — 공유 창을 열거나 나의 공간을 그릴 때 부른다.
 async function listMyShares(){
  await ready();
  const all=[];
  let cursor='';
  for(let page=0;page<10;page++){
   const got=await http('/api/shares'+(cursor?'?cursor='+encodeURIComponent(cursor):''));
   if(FIVE_ONE()&&!Array.isArray(got?.shares))throw fail(503);
   for(const row of Array.isArray(got?.shares)?got.shares:[])if(row)all.push(row);
   cursor=typeof got?.nextCursor==='string'?got.nextCursor:'';
   if(!cursor)break;
  }
  if(cursor)all.partial=true;      // 끝까지 읽지 못했다: 여기 없다고 남은 링크가 없는 것은 아니다
  return all;
 }
 async function treeVisibilityAll(){
  await ready();
  return http('/api/trees/visibility',{silent:true});
 }
 async function getTreeVisibility(treeKey,detailed=FIVE_ONE()){
  await ready();
  const state=await http('/api/trees/'+encodeURIComponent(String(treeKey||''))+'/visibility'+(detailed?'?active=1':''),{silent:true});
  if(detailed&&(state?.treeId!==treeKey||!['private','public'].includes(state.visibility)||typeof state.discover!=='boolean'||
     !Array.isArray(state.activeShares)||state.activeShares.some(r=>r?.treeId!==treeKey||r.status!=='active'||r.revokedAt||
      typeof r.id!=='string'||!SHARE.test(r.id))))throw fail(503);
  return state;
 }
 async function treeAccess(treeKey){
  const check=shareGuard(treeKey);
  const {visibility,discover,activeShares}=await getTreeVisibility(treeKey,true);
  check();
  // 댓글·마음은 공개 목록의 주소만 쓴다. 달라졌으면 그 목록을 다음에 다시 받는다.
  if(shares&&shares.get(treeKey)!==(visibility==='public'?preferredShare(activeShares):undefined))shares=null;
  return {visibility,discover,activeShares};
 }
 // 이미 나눈 주소는 그대로 두고 둘러보기 목록에서만 넣고 뺀다.
 async function setTreeDiscover(treeKey,discover,shareId,beforeSend){
  await ready();
  return http('/api/trees/'+encodeURIComponent(treeKey)+'/discover',{method:'PUT',body:{discover,shareId},beforeSend});
 }
 async function setTreeVisibility(treeKey,visibility,shareId,beforeSend){
  await ready();
  const vis=visibility==='public'?'public':'private';
  await http('/api/trees/'+encodeURIComponent(String(treeKey||''))+'/visibility',{method:'PUT',body:{visibility:vis,shareId},beforeSend});
  beforeSend?.();
  const all=extras();all.trees[treeKey]={...(all.trees[treeKey]||{}),open:vis==='public'};setExtras(all);
  shares=null;
  return vis;
 }
 // 주인이 공유를 취소한다(4.1 공유 취소와 같은 길). 취소한 공유 주소는 볼 수 없다.
 async function revokeShare(shareId){
  await ready();
  await http('/api/shares/'+encodeURIComponent(String(shareId||'')),{method:'DELETE'});
  shares=null;
  return true
 }
 // ---------- 5 발견 게시물·세계 첫눈(#3021 3·5번): 5 전용 표 lovetree_v5_discoveries ----------
 // 공개 목록(기본) 또는 내 목록(scope:'mine'). 응답 항목은 서버 모양 그대로 돌려준다.
 async function discoveries(q={}){
  const mine=q?.scope==='mine';
  if(mine)await ready();
  const params=new URLSearchParams();
  if(mine)params.set('scope','mine');
  if(!mine&&q?.country)params.set('country',String(q.country));
  if(q?.limit)params.set('limit',String(q.limit));
  const query=params.toString();
  const got=await http('/api/v5/discoveries'+(query?'?'+query:''));
  return Array.isArray(got?.discoveries)?got.discoveries:[];
 }
 async function discovery(id){
  const got=await http('/api/v5/discoveries/'+encodeURIComponent(String(id??'')));
  return got?.discovery??null;
 }
 // 만들기(번호 없음)·고치기(discoveryId 있음). source:'moment'(treeId·momentId) 또는 'link'(videoId·start·end).
 // targetCountry 는 올린 사람이 고르는 대상의 나라(두 글자 나라 코드, 빈칸 가능) — 위치로 추측하지 않는다.
 async function saveDiscovery(p={}){
  await ready();
  const src=p&&typeof p==='object'&&!Array.isArray(p)?p:{};
  const body={};
  for(const key of ['source','treeId','momentId','videoId','url','start','end','title','subjectName','subjectType','reason','visibility','targetCountry'])if(src[key]!==undefined)body[key]=src[key];
  const id=src.discoveryId?String(src.discoveryId):'';
  const got=await http('/api/v5/discoveries'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body});
  return got?.discovery??null;
 }
 async function removeDiscovery(id){
  await ready();
  return await http('/api/v5/discoveries/'+encodeURIComponent(String(id??'')),{method:'DELETE'});
 }
 // 반응: kind 'fell'(나도 빠졌어)·'saved'(저장), on 기본 켬. sec 는 '반했어' 시점(초, 선택).
 // 반응한 사람의 나라는 본인 공개 동의(saveCountryConsent)가 있을 때만 서버가 저장한다.
 async function reactDiscovery(id,p={}){
  await ready();
  const src=p&&typeof p==='object'&&!Array.isArray(p)?p:{};
  const body={kind:String(src.kind||''),on:src.on!==false};
  if(src.sec!==undefined&&src.sec!==null)body.sec=src.sec;
  return await http('/api/v5/discoveries/'+encodeURIComponent(String(id??''))+'/reactions',{method:'POST',body});
 }
 // 세계 첫눈 지도용 공개 집계: 공개 게시물만, 나라별 수(빈 나라는 빠진다).
 async function discoveryCountries(){
  const got=await http('/api/v5/discoveries/countries');
  return {countries:Array.isArray(got?.countries)?got.countries:[],total:Number(got?.total)||0};
 }
 // ---------- 5 취향 월드컵 작품(#3021 6번): 5 전용 표 lovetree_v5_cups · lovetree_v5_cup_plays ----------
 async function cups(q={}){
  const mine=q?.scope==='mine';
  if(mine)await ready();
  const params=new URLSearchParams();
  if(mine)params.set('scope','mine');
  // #3021 6번: 분야별 공개 목록 — field 값이 있으면 서버가 그 분야만 고른다.
  if(!mine&&q?.field&&q.field!=='all')params.set('field',String(q.field));
  if(q?.limit)params.set('limit',String(q.limit));
  const query=params.toString();
  const got=await http('/api/v5/cups'+(query?'?'+query:''));
  return Array.isArray(got?.cups)?got.cups:[];
 }
 async function cup(id){
  const got=await http('/api/v5/cups/'+encodeURIComponent(String(id??'')));
  return got?.cup??null;
 }
 // 만들기(번호 없음)·고치기(cupId 있음). 후보는 4~64개, 각 후보는 순간 참조(moment) 또는 링크+구간(link).
 async function saveCup(p={}){
  await ready();
  const src=p&&typeof p==='object'&&!Array.isArray(p)?p:{};
  const body={};
  for(const key of ['title','topic','field','candidates','visibility','recommended'])if(src[key]!==undefined)body[key]=src[key];
  const id=src.cupId?String(src.cupId):'';
  const got=await http('/api/v5/cups'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body});
  return got?.cup??null;
 }
 async function removeCup(id){
  await ready();
  return await http('/api/v5/cups/'+encodeURIComponent(String(id??'')),{method:'DELETE'});
 }
 // 참여 기록: 우승(후보 열쇠)·선택 경로(열쇠 목록). 월드컵 원본 대진은 바뀌지 않는다.
 async function playCup(id,p={}){
  await ready();
  const src=p&&typeof p==='object'&&!Array.isArray(p)?p:{};
  const body={winner:String(src.winner||'')};
  if(Array.isArray(src.path))body.path=src.path.map(x=>String(x));
  return await http('/api/v5/cups/'+encodeURIComponent(String(id??''))+'/plays',{method:'POST',body});
 }
 // ---------- 5 계정별 동의(#3021 5·7번): 나라 공개·닮은 러비 매칭 참여(기본 꺼짐) ----------
 async function countryConsent(){
  await ready();
  const got=await http('/api/v5/country-consent');
  return got?.on===true;
 }
 async function saveCountryConsent(on){
  await ready();
  const got=await http('/api/v5/country-consent',{method:'PUT',body:{on:on===true}});
  return got?.on===true;
 }
 // 닮은 러비 매칭: 참여 동의와 매칭에 쓸 내 공개 트리 번호 목록. 견준 결과는 kin 이 읽는다.
 async function matchPrefs(){
  await ready();
  const got=await http('/api/v5/match-prefs');
  return {matchOn:got?.matchOn===true,treeIds:Array.isArray(got?.treeIds)?got.treeIds.filter(x=>typeof x==='string'):[]};
 }
 async function saveMatchPrefs(p={}){
  await ready();
  const src=p&&typeof p==='object'&&!Array.isArray(p)?p:{};
  const body={};
  if(src.matchOn!==undefined)body.matchOn=src.matchOn===true;
  if(src.treeIds!==undefined)body.treeIds=Array.isArray(src.treeIds)?src.treeIds.map(String):src.treeIds;
  const got=await http('/api/v5/match-prefs',{method:'PUT',body});
  return {matchOn:got?.matchOn===true,treeIds:Array.isArray(got?.treeIds)?got.treeIds.filter(x=>typeof x==='string'):[]};
 }
 // #3213 닮은 러비(5.1): 참여를 켠 러비끼리 겹친 초. 서버가 센 것만 받는다.
 async function kin(){
  await ready();
  const got=await http('/api/v5/kin');
  return {on:got?.on===true,trees:Number(got?.trees)||0,people:(Array.isArray(got?.people)?got.people:[]).filter(p=>p&&typeof p.handle==='string'&&Array.isArray(p.moments)&&p.moments.length)};
 }
 // 로그인하고 돌아왔을 때, 떠나기 전 자리(이 탭에 적어 둔 것)를 한 번만 돌려준다.
 function back(){try{const v=sessionStorage.getItem(NEXT_KEY);sessionStorage.removeItem(NEXT_KEY);return v&&(v.startsWith('/v5/')||v.startsWith('/v51/'))?v:''}catch{return ''}}
 // 트리 전용 값: 내 트리는 treeId, 남의 공개 트리는 shareId. 쓰기는 주인만(로그인).
 async function readExtras(q={}){
  if(typeof q.shareId==='string'&&q.shareId)return readTreeExtras({shareId:q.shareId});
  await ready();await syncExtras();return (extras().trees[String(q.treeId??'')])||null
 }
 async function saveExtras(treeId,part){
  await ready();
  const id=String(treeId??''),direct=keepExtras(id,part&&typeof part==='object'&&!Array.isArray(part)?part:{});
  const next=extras().trees[id]||null;
  await sendExtras(id,direct);   // 사용자가 직접 누른 저장: 서버가 거절하면 오류를 올린다(기기 값은 남는다)
  return next
 }
 // 한 번에 성공/실패가 정해져야 하는 저장(메모 한 줄 떼기·붙이기): 서버에 먼저 보내고 성공한 뒤에만 기기 캐시를 바꾼다.
 // 거절되면 기기 값과 화면을 건드리지 않는다.
 async function saveExtrasStrict(treeId,part){
  await ready();
  const id=String(treeId??''),extra=part&&typeof part==='object'&&!Array.isArray(part)?part:{};
  const key=extraKey(),all=extras(key),mark=all.unsent?.[id]?.n,rev=all.rev?.[id],turn=touched(id,extra),pending=all.unsent?.[id]?.body,body=pending?patchExtras(pending,extra):extra;
  const got=await http('/api/v5/tree-extras',{method:'PUT',body:{treeId:id,extras:body},keepalive:true});
  const row=got?.extras??null;
  if(row){
   rowAt.set(id,row.updatedAt||'');
   const here=extras(key),local=here.trees[id];
   // 보내는 사이에 이 트리를 또 고쳤으면(느낌 등) 이 답은 옛 것일 수 있다. 이번에 보낸 칸만 얹고, 안 보낸 표시는 남긴다.
   const left0=here.unsent?.[id],moved=here.rev?.[id]!==rev||!!left0&&left0.n!==mark;
   if(moved){
    const mine=lastTouched(id,extra,turn);here.trees[id]=patchExtras(local,mine);
    if(left0)here.unsent={...here.unsent,[id]:{...left0,body:patchExtras(left0.body,mine)}};
   }else here.trees[id]=fromServerExtras(over(here,id,row),local);
   if(!moved&&here.unsent&&here.unsent[id]){const left={...here.unsent};delete left[id];if(Object.keys(left).length)here.unsent=left;else delete here.unsent}
   here.rev={...(here.rev||{}),[id]:stamp()};setExtras(here,key);pulled.add(id);bare.delete(id)
  }
  return row
 }
 // #3115 한꺼번에 정리하기(tidy-model.mjs). run 은 지금 작업 기록을 받아 새 기록과 손댄 순간을 돌려주는 함수다.
 // 작업 기록은 한 번에 저장하고, 다른 기기가 먼저 저장했으면 새 기록 위에 같은 일을 다시 한다.
 // shown: 서버가 알려 준, 남에게 공개한 트리 번호들.
 async function records(){await ready();const shown=[...(await publicShares()).keys()];return {trees:JSON.parse(JSON.stringify(doc.trees)),shown}}
 function tidy(run,undone=null){const job=changing.then(()=>tidyNow(run,undone));changing=job.then(()=>{},()=>{});return job}
 async function tidyNow(run,undone){
  await ready();const d=await domainReady();
  for(let turn=0;;turn++){
   const was={version:1,trees:doc.trees,prefs:doc.prefs||{}},out=run(d,was);if(!out.done.length)return {...out,rows:[]};
   const before=new Map(was.trees.map(t=>[t.id,JSON.stringify(t)])),upsert=out.state.trees.filter(t=>before.get(t.id)!==JSON.stringify(t)),live=new Set(out.state.trees.map(t=>t.id)),remove=was.trees.filter(t=>!live.has(t.id)).map(t=>t.id);
   // 5 의 값(메모 · 느낌 · 구간)을 먼저 받아 둔다. 받지 못했으면 메모를 가렸는지 모르므로 하지 않는다.
   const ids=[...new Set([...upsert.map(t=>t.id),...remove])].filter(id=>before.has(id));await pullExtras(ids);if(ids.some(id=>!pulled.has(id)&&!bare.has(id)))throw Object.assign(fail(503),{code:'values_unread'});
   const ex=JSON.parse(JSON.stringify(extras().trees));
   try{await write(upsert,remove)}catch(e){if(turn<3&&e.status===409&&e.code==='revision_conflict'){await load();continue}throw e}
   return {...out,...await tidyValues(out,ex,undone)}
  }
 }
 // 순간을 따라가는 5 의 값. 메모를 가린 트리의 메모는 메모를 공개한 트리로 가지 않는다(옮기기는 서버가 같은 규칙으로 원래 트리의 떼어 둔 메모에 남긴다).
 async function tidyValues(out,ex,undone){
  const row=(tree,id)=>ex[tree]?.moments?.[id]||null,shut=(from,to)=>ex[from]?.memoOpen!==true&&ex[to]?.memoOpen===true,bare2=r=>{const {memo,ticks,...rest}=r;return rest};
  const parts=new Map(),add=(tree,part)=>{const had=parts.get(tree)||{};parts.set(tree,{...had,...part,moments:{...(had.moments||{}),...(part.moments||{})}})},rows=[];let hidden=0,unsent=0;
  const hop=async moves=>{      // 서버가 작업 기록과 함께 값을 옮겼다. 기기의 값도 옮기고 서버 답으로 맞춘다
   const all=extras();
   for(const {from,to,id} of moves){const src=all.trees[from]?.moments?.[id];if(!src)continue;const keep=shut(from,to)?bare2(src):src;all.trees[to]={...(all.trees[to]||{}),moments:{...(all.trees[to]?.moments||{}),[id]:{...keep,...(all.trees[to]?.moments?.[id]||{})}}};const left={...all.trees[from].moments};delete left[id];all.trees[from]={...all.trees[from],moments:left}}
   setExtras(all);const ids=[...new Set(moves.flatMap(m=>[m.from,m.to]))].filter(id=>doc.trees.some(t=>t.id===id));ids.forEach(id=>{pulled.delete(id);bare.delete(id)});await pullExtras(ids)
  };
  if(out.mode==='move'){
   for(const x of out.done){const r=row(x.tree,x.id),kept=!!r?.memo&&shut(x.tree,x.to);if(kept)hidden++;rows.push({...x,row:r,kept})}
   await hop(out.done.map(x=>({from:x.tree,to:x.to,id:x.id})))
  }else if(out.mode==='copy'){
   for(const x of out.done){const r=row(x.tree,x.id);if(!r)continue;const kept=!!r.memo&&shut(x.tree,x.to);if(kept)hidden++;const {liked,...plain}=shut(x.tree,x.to)?bare2(r):r;add(x.to,{moments:{[x.now]:plain}})}
  }else if(out.mode==='cut')for(const x of out.done)rows.push({...x,row:row(x.tree,x.id)});
  else if(out.mode==='undo'&&undone){
   const back=new Set(out.done.map(x=>x.tree+' '+x.id)),mine=(undone.rows||[]).filter(x=>back.has(x.tree+' '+x.id)&&x.row);
   if(undone.mode==='move')await hop(out.done.map(x=>({from:x.to,to:x.tree,id:x.id})));
   if(undone.mode==='cut'&&mine.length){
    // 삭제한 동안 서버가 값을 지켰다. 그사이 다른 화면이 고쳤을 수 있으니 서버 것을 새로 받고, 서버에 없는 값만 이 기기 것으로 올린다(pullOne).
    const all=extras();for(const x of mine){const t=all.trees[x.tree]||{};all.trees[x.tree]={...t,moments:{[x.id]:x.row,...(t.moments||{})}}}setExtras(all);
    const ids=[...new Set(mine.map(x=>x.tree))];ids.forEach(again);await pullExtras(ids);unsent+=mine.filter(x=>!pulled.has(x.tree)&&!bare.has(x.tree)).length
   }
   for(const x of mine){
    if(undone.mode==='cut'){if(bare.has(x.tree))add(x.tree,{moments:{[x.id]:x.row}});continue}
    // 원래 트리에 떼어 두었던 메모를 순간에 다시 붙인다. 그사이 새로 쓴 메모가 있으면 그것을 지킨다.
    const now=extras().trees[x.tree]||{};if(!x.kept||now.moments?.[x.id]?.memo)continue;
    let gone=false;const loose=(parts.get(x.tree)?.loose||now.loose||[]).filter(l=>gone||l.from!==x.id||l.text!==x.row.memo||!(gone=true));add(x.tree,{moments:{[x.id]:{...(now.moments?.[x.id]||{}),memo:x.row.memo,...(x.row.ticks?{ticks:x.row.ticks}:{})}},loose})
   }
  }
  for(const [id,part] of parts){const n=Object.keys(part.moments).length;try{await sendExtras(id,keepExtras(id,part))}catch{unsent+=n}}
  return {rows,hidden,unsent}
 }
 // #3182 약관 동의: 내 상태 읽기와 동의하기.
 const agreement=()=>http('/api/agreement');
 const agree=body=>http('/api/agreement',{method:'POST',body});
 // #3021 5번: 내 나라(계정 설정 prefs.country) 읽기·저장. 위치로는 절대 짐작하지 않고 사용자가 고른 값만 둔다.
 async function myCountry(){
  await ready();
  const code=String(doc?.prefs?.country||'').toLowerCase();
  return /^[a-z]{2}$/.test(code)?code:'';
 }
 async function saveMyCountry(code){
  await ready();
  const raw=String(code??'').trim().toLowerCase();
  const clean=/^[a-z]{2}$/.test(raw)?raw:'';
  const send=async()=>{
   const prefs={...(doc?.prefs||{})};
   if(clean)prefs.country=clean;else delete prefs.country;
   const got=await http('/api/workspace',{method:'PATCH',body:{expectedRevision:doc.revision,clientKey:clientKey(),expectedSubject:doc.subject,trees:{upsert:[],remove:[]},prefs}});
   wrote++;doc.revision=got.revision;doc.prefs=prefs;
   return clean;
  };
  try{return await send()}catch(e){if(e.status===409&&e.code==='revision_conflict'){await load();return await send()}throw e}
 }
 // #3105 내 재생목록(prefs.playlists). 고치는 일(change)은 목록을 받아 새 목록을 돌려주는 함수다.
 // 다른 기기가 먼저 저장했으면 새로 읽은 목록 위에 같은 일을 다시 한다. 트리 저장과도 한 줄로 선다(저장 번호 하나를 함께 쓴다).
 async function playlists(){await ready();return copyOf(doc?.prefs?.playlists??[])}
 const inTurn=work=>{const job=changing.then(work);changing=job.then(()=>{},()=>{});return job};
 const changePlaylists=change=>inTurn(()=>putPref('playlists',[],change));
 // 설정 칸 하나를 고친다. none 은 비었을 때의 값이고, 비면 그 칸을 두지 않는다.
 async function putPref(key,none,change,silent=false){
  await ready();const d=await domainReady(),empty=v=>JSON.stringify(v)===JSON.stringify(none);
  for(let turn=0;;turn++){
   const was=doc.prefs?.[key]??none,next=change(copyOf(was)),prefs={...(doc.prefs||{})};
   if(empty(next))delete prefs[key];else prefs[key]=next;
   if(JSON.stringify(next)===JSON.stringify(was))return next;
   // 서버와 같은 정리를 먼저 돌려, 말없이 버려질 크기면 보내지 않는다.
   if(!empty(next)&&JSON.stringify(d.normalizePrefs(prefs)[key])!==JSON.stringify(next))throw Object.assign(fail(413),{code:key+'_full'});
   try{
    const got=await http('/api/workspace',{method:'PATCH',body:{expectedRevision:doc.revision,clientKey:clientKey(),expectedSubject:doc.subject,trees:{upsert:[],remove:[]},prefs},silent});
    wrote++;doc.revision=got.revision;doc.prefs=prefs;return next
   }catch(e){if(turn<3&&e.status===409&&e.code==='revision_conflict'){await load();continue}throw e}
  }
 }
 // #3183 내 취향(prefs.taste). 읽기는 이미 받은 작업 공간에서 바로 한다. silent: 화면 뒤에서 옮기는 것.
 const tasteNow=()=>me&&doc?.prefs?.taste?copyOf(doc.prefs.taste):null;
 const changeTaste=(change,{silent=false}={})=>inTurn(()=>putPref('taste',{},change,silent));
 // #3183 책장의 차례 = 4.1 책장과 같은 트리 차례. 따로 저장하지 않는다. 그사이 생긴 트리는 뒤에 붙는다.
 const shelfOrder=()=>(doc?.trees||[]).map(t=>t.id);
 const saveShelfOrder=ids=>inTurn(async()=>{
  await ready();
  for(let turn=0;;turn++){
   const have=shelfOrder(),first=[...new Set(ids)].filter(id=>have.includes(id)),treeOrder=[...first,...have.filter(id=>!first.includes(id))];
   if(sameOrder(have,treeOrder))return treeOrder;
   try{
    const got=await http('/api/workspace',{method:'PATCH',body:{expectedRevision:doc.revision,clientKey:clientKey(),expectedSubject:doc.subject,trees:{upsert:[],remove:[]},treeOrder}});
    wrote++;doc.revision=got.revision;doc.trees=treeOrder.map(id=>doc.trees.find(t=>t.id===id));return treeOrder
   }catch(e){if(turn<3&&e.status===409&&e.code==='revision_conflict'){await load();continue}throw e}
  }
 });
 // #3021 7번: 매칭에 쓸 내 트리 목록 — 서버 공개 상태(visibility)를 기준으로 공개한 트리만 open:true 로 알려 준다.
 async function matchTrees(){
  await ready();
  const rows=await Promise.all((doc?.trees||[]).map(async t=>{
   let open=false;
   try{open=(await http('/api/trees/'+encodeURIComponent(t.id)+'/visibility'))?.visibility==='public'}catch{}
   return {id:t.id,name:cut(t.title||t.subject,64)||T('myTree'),open};
  }));
  return rows.sort((a,b)=>Number(b.open)-Number(a.open)||a.name.localeCompare(b.name));
 }
 // #3021: 발견 게시물 '뭐야, 이 사람? / 뭐야, 이거?' — 공개 목록·내 목록·읽기·올리기·고치기·지우기·반응.
 // q.country(두 글자 코드)를 주면 그 대상 나라의 공개 발견만 받는다.
 async function discoverList(q={}){
  const mine=!!(q&&q.mine);
  const params=new URLSearchParams();
  if(mine)params.set('scope','mine');
  else{if(q&&q.country)params.set('country',String(q.country));if(q&&q.limit)params.set('limit',String(q.limit))}
  const query=params.toString();
  const got=await http('/api/v5/discoveries'+(query?'?'+query:''));
  return Array.isArray(got?.discoveries)?got.discoveries:[]
 }
 async function discoverRead(id){return (await http('/api/v5/discoveries/'+encodeURIComponent(String(id??''))))?.discovery??null}
 async function discoverCreate(p){await ready();return (await http('/api/v5/discoveries',{method:'POST',body:p}))?.discovery??null}
 async function discoverUpdate(id,p){await ready();return (await http('/api/v5/discoveries/'+encodeURIComponent(String(id??'')),{method:'PUT',body:p}))?.discovery??null}
 async function discoverRemove(id){await ready();return await http('/api/v5/discoveries/'+encodeURIComponent(String(id??'')),{method:'DELETE'})}
 async function discoverReact(id,kind,on){await ready();return await http('/api/v5/discoveries/'+encodeURIComponent(String(id??''))+'/reactions',{method:'POST',body:{kind:String(kind??''),on:on!==false}})}
 // 4.x 공개 아이디 — 공개 글이 처음 올라갈 때 없으면 같은 길(PUT /api/account/handle)로 만든다.
 async function handleInfo(){try{return await http('/api/account/handle')}catch{return null}}
 async function setHandle(value){await ready();return await http('/api/account/handle',{method:'PUT',body:{handle:String(value||'')}})}
 // ---------- #3115 기록을 지키는 화면(v51/care*.js): 4.1 문서를 그대로 읽고, 고친 칸만 바꾼다 ----------
 const inLine=work=>{const job=changing.then(work);changing=job.then(()=>{},()=>{});return job};
 const copyOf=v=>JSON.parse(JSON.stringify(v));
 const stale=(e,turn)=>turn<2&&e.status===409&&e.code==='revision_conflict';
 function mustBeIn(){if(!me)throw fail(401)}
 // 지금 서버에 있는 그대로의 트리 하나(5.1 이 모르는 4.1 의 칸도 모두 들어 있다).
 const record=treeId=>inLine(async()=>{mustBeIn();await load();const t=doc.trees.find(x=>x.id===treeId);if(!t)throw fail(404);return copyOf(t)});
 // fn(트리, domain) 이 고친 트리를 돌려준다. 다른 화면이 먼저 저장했으면 새로 읽은 트리에 fn 을 다시 돌린다.
 const editRecord=(treeId,fn)=>inLine(async()=>{
  await ready();const d=await domainReady();
  for(let turn=0;;turn++){
   const old=doc.trees.find(x=>x.id===treeId);if(!old)throw fail(404);
   const next=fn(copyOf(old),d);
   if(JSON.stringify(next)===JSON.stringify(old))return next;
   next.updatedAt=new Date().toISOString();
   try{await write([next]);return copyOf(next)}catch(e){if(!stale(e,turn))throw e;await load()}
  }
 });
 const removeRecord=treeId=>inLine(async()=>{
  await ready();
  for(let turn=0;;turn++){
   if(!doc.trees.some(x=>x.id===treeId))throw fail(404);
   try{await write([],[treeId]);shares=null;return true}catch(e){if(!stale(e,turn))throw e;await load()}
  }
 });
 const trashList=()=>inLine(async()=>{mustBeIn();await load();return copyOf(doc.trash)});
 const trashAction=(kind,id)=>inLine(async()=>{
  await ready();const row=(doc.trash||[]).find(x=>x.id===id),home=row?.treeId||row?.tree?.id;
  for(let turn=0;;turn++){
   try{
    const got=await http('/api/workspace',{method:'PATCH',body:{expectedRevision:doc.revision,clientKey:clientKey(),expectedSubject:doc.subject,trashAction:{kind,id}}});
    wrote++;if(kind==='restore'&&home)again(home);await load();return {notice:got?.restoreNotice||''}
   }catch(e){if(!stale(e,turn))throw e;await load()}
  }
 });
 // 되돌리기는 트리를 삭제 전 모습으로 다시 저장하는 일이라, 서버의 최근 삭제에는 돌아온 것이 한 벌 더 남는다(4.1 에서도 보인다). 그것만 골라 뺀다.
 // want(항목, 지금 문서) 가 참인 것만. 문서 번호를 함께 보내므로 그사이 다시 삭제된 것을 없애는 일은 없다. 빼지 못한 항목의 번호를 돌려준다.
 // 한 번의 저장으로 PURGE_MOST(서버 MAX_TRASH_PURGE 와 같다)개까지 뺀다. 여러 번호를 모르는 옛 서버(400)면 하나씩 most 개만 빼고 나머지는 부르는 쪽(care.js)이 천천히 잇는다.
 const PURGE_MOST=200;
 const sweepTrash=(want,most=4)=>inLine(async()=>{
  await ready();if(!doc.trash)await load();let turn=0,n=0,single=false;
  for(;;){
   const rest=doc.trash.filter(x=>want(x,doc));if(!rest.length||single&&n>=most)return rest.map(x=>x.id);
   const some=new Set(rest.slice(0,single?1:PURGE_MOST)),ids=[...some].map(x=>x.id),left=()=>doc.trash.filter(x=>!some.has(x));
   try{
    const got=await http('/api/workspace',{method:'PATCH',body:{expectedRevision:doc.revision,clientKey:clientKey(),expectedSubject:doc.subject,trashAction:single?{kind:'purge',id:ids[0]}:{kind:'purge',ids}}});
    wrote++;n++;doc.revision=got.revision;doc.trash=left()
   }catch(x){if(x.status===404)doc.trash=left();else if(x.status===400&&!single)single=true;else if(stale(x,turn++))await load();else return rest.map(y=>y.id)}
  }
 });
 // 되돌린 트리의 5 값은 서버가 지키고 있었다. 이 화면이 전에 읽은 것으로 여기지 않고 새로 묻는다.
 function again(id){pulled.delete(id);bare.delete(id)}
 // 트리를 삭제하면 함께 바뀌는 것: 살아 있는 공유 링크 수 · 재생목록 수 · 따로 남는 이야기책 수(못 읽은 것은 null).
 async function treeTies(treeId){
  const t=await record(treeId);
  const [open,books]=await Promise.all([treeAccess(treeId).catch(()=>null),http('/api/v5/story-books?treeId='+encodeURIComponent(treeId)).catch(()=>null)]);
  return {moments:t.moments.length,paths:(t.paths||[]).length,
   shares:open?.activeShares.length??null,books:books?(books.books||[]).filter(b=>!b.treeId||b.treeId===treeId).length:null}
 }
 // 서버에 있는 5 전용 값에 아직 못 보낸 칸을 얹은 것. 서버를 읽지 못하면 오류를 올린다(기기 값으로 얼버무리지 않는다).
 async function extrasNow(treeId){
  await ready();
  if(extras().unsent?.[treeId])await sendExtras(treeId,null,{silent:true}).catch(()=>{});
  const got=await readTreeExtras({treeId}),wait=extras().unsent?.[treeId]?.body;
  return got?patchExtras(over(extras(),treeId,got),wait):cachedExtras(treeId)
 }
 // 이 기기가 알던 값. 평소에는 보내지 않는 더 담은 때(put)도 되살릴 때는 함께 넣는다.
 function cachedExtras(treeId){
  const e=extras().trees[treeId],out=serverExtrasOf(e);
  for(const [k,m] of Object.entries(e?.moments||{}))if(out&&Number.isFinite(m?.put)){out.moments??={};out.moments[k]={...out.moments[k],put:m.put}}
  return out
 }
 function resetSession(){mode='';trouble='';me=null;doc=null;shares=null;shareVideo=null;playsHeld=null;pulled.clear();bare.clear();rowAt.clear();fresh.clear()}
 function setBlocked(on){writesBlocked=!!on}
 return Object.freeze({call,probe,patient,momentStats,treeMoments,agreement,agree,tasteNow,changeTaste,shelfOrder,saveShelfOrder,back,mode:()=>mode,subject:()=>doc?.subject||'',resetSession,setBlocked,record,editRecord,removeRecord,trashList,trashAction,sweepTrash,treeTies,extrasNow,cachedExtras,pickLooks,sendPicks,trouble:()=>trouble,notifySanction,readTreeExtras,saveTreeExtras,importLocalExtras,readExtras,saveExtras,saveExtrasStrict,
  savePlayFull,playCounts,countPlay,taps,room,roomPeek,shareState,saveShareState,shareStamp,shareTree,shareOf,savePlayVisibility,revokeShare,listMyShares,treeVisibilityAll,getTreeVisibility,treeAccess,setTreeVisibility,setTreeDiscover,
discoverList,discoverRead,discoverCreate,discoverUpdate,discoverRemove,discoverReact,handleInfo,setHandle,
  discoveries,discovery,saveDiscovery,removeDiscovery,reactDiscovery,discoveryCountries,
  cups,cup,saveCup,removeCup,playCup,countryConsent,saveCountryConsent,matchPrefs,saveMatchPrefs,kin,learnFaces:learn,face:handle=>faces.get(String(handle||'').toLowerCase())||'',
  myCountry,saveMyCountry,matchTrees,playlists,changePlaylists,records,tidy});
})();
