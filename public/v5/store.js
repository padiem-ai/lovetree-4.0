'use strict';
// 내 트리와 초안. 저장은 account.js 로만 나가고, 심기 전의 초안과 받은 링크만 이 브라우저에 둔다.
const Store=(()=>{
 const NAME=T('myTree');
 let me=null,trees=[],serverPlays=[],loadSeq=0;
 // #3034 5): 첫 불러오기가 끝났는지 — 대문에서 바로 놀이를 눌러도 로그인 여부를 먼저 기다린다.
 let loadedOnce=false;const loadWaiters=[];
 // #2896: 서버에 남은 내 놀이 기록. treeId 가 없는 줄(아직 안 심은 판)은 홈의 '아직 안 심은 놀이'에 쓴다.
 async function refreshPlays(){
   if(!me){serverPlays=[];return serverPlays}
   try{const rows=await account.plays({limit:50});serverPlays=Array.isArray(rows)?rows.filter(p=>p&&!p.treeId):[]}
   catch{serverPlays=[]}
   return serverPlays
 }
 // 기기에 두는 값의 주인(mark). 5 와 5.1 이 한 규칙(/v51/keep.js)을 쓴다.
 const OWNED=/^\/v51?(?:\/|$)/.test(location.pathname||''),keep=()=>import('/v51/keep.js');
 let mark='';
 const goodDraft=v=>!!v&&Array.isArray(v.moments)&&v.moments.length>0&&v.moments.every(m=>m&&validId(m.id)&&validId(m.momentKey));
 const held=()=>{const v=readJson('drafts',[]);return Array.isArray(v)?v.filter(x=>x&&x.id&&x.owner&&goodDraft(x)):[]};
 const setHeld=list=>storeLocal('drafts',list.length?JSON.stringify(list):null);
 const own=(all=false)=>mark?held().filter(x=>x.owner===mark&&(all||!x.wait)):[];
 const kit={load:()=>load(),trees:()=>trees,mark:()=>mark,held,setHeld,own,goodDraft,basic:n=>basic(n),replant:()=>replant(),retry:()=>pendingPlay()&&retryPlay()};

 // 다중 탭: 다른 탭에서 나갔거나 회원이 바뀌면 이 탭은 앞 회원의 것을 더 보여 주지도, 저장하지도 않는다.
 // 쓰던 글은 keep.js 의 주인 표시(away)로 이 회원 몫에 치워 두었다가 같은 회원이 돌아오면 되돌린다.
 const LEFT='lt51.left';
 let detached=null,sessionJob=null;
 function captureWriting(){
   try{
     const fields={};
     for(const el of document.querySelectorAll('input[id],textarea[id]')){
       if(!el.getClientRects().length&&!(el.id==='sayText'&&document.documentElement.classList.contains('pkOnly')))continue;      // 휴대폰의 5.1 트리 화면은 쓰던 댓글을 접어 둔다
       const type=String(el.type||'').toLowerCase();
       if(['password','hidden','checkbox','radio','file','submit','button','range','color','date'].includes(type))continue;
       if(el.readOnly||el.disabled||!el.value)continue;
       fields[el.id]=el.value;
     }
     const ask=typeof Ask51!=='undefined'&&Ask51.on?{size:Ask51.size||'big'}:null,composer=typeof Composer!=='undefined'&&!!Composer.on;
     if(!Object.keys(fields).length&&!ask&&!composer)return null;
     const rel=location.pathname.replace(/^\/v51?(?=\/|$)/,'')+location.search;
     const snap={path:rel,fields,ask,composer};
     sessionStorage.setItem('lt72.host.wrote',JSON.stringify(snap));
     return snap;
   }catch{return null}
 }
 function applyWriting(snap,{navigate=false}={}){
   if(!snap)return;
   try{
     const rel=location.pathname.replace(/^\/v51?(?=\/|$)/,'')+location.search;
     const fill=()=>{for(const [id,v] of Object.entries(snap.fields||{})){const el=document.getElementById(id);if(!el||el.value===v)continue;if(el.closest('#composer')&&(typeof Composer==='undefined'||!Composer.on))continue;el.value=v;try{el.dispatchEvent(new Event('input',{bubbles:true}))}catch{}}};
     const finish=()=>{fill();setTimeout(fill,0);if(snap.fields?.askInput){let n=0;const retry=()=>{const el=document.getElementById('askInput');if(!el){if(n++<20)setTimeout(retry,25);return}if(el.value!==snap.fields.askInput){el.value=snap.fields.askInput;try{el.dispatchEvent(new Event('input',{bubbles:true}))}catch{}}};retry()}};
     if(snap.ask?.size&&typeof Ask51!=='undefined'&&Ask51.open&&navigate){if(Ask51.rearm)Ask51.rearm();Ask51.open(snap.ask.size)}
     if(snap.composer&&typeof Composer!=='undefined'&&!Composer.on)Composer.open({});
     if(navigate&&snap.path&&snap.path!==rel&&typeof LT!=='undefined'&&LT.swap){
       LT.swap(snap.path);
       if(/^\/tree(?:\?|$)/.test(snap.path)&&typeof TreePage!=='undefined'){
         const t0=Date.now();
         const wait=()=>{if(Date.now()-t0>5000)return finish();if(TreePage.tree)return finish();setTimeout(wait,30)};
         wait();return;
       }
     }
     finish();
   }catch{}
 }
 function restoreWriting({navigate=false}={}){
   let snap=null;
   try{const raw=sessionStorage.getItem('lt72.host.wrote');if(raw){sessionStorage.removeItem('lt72.host.wrote');snap=JSON.parse(raw)}}catch{}
   applyWriting(snap,{navigate});
   try{
     const said=sessionStorage.getItem('lt5.askSaid');
     if(said&&me&&typeof Ask51!=='undefined'&&Ask51.open){sessionStorage.removeItem('lt5.askSaid');Ask51.open('big');const inp=document.getElementById('askInput');if(inp){inp.value=said;inp.dispatchEvent(new Event('input',{bubbles:true}))}}
   }catch{}
 }
 function clearWriting(){
   try{for(const el of document.querySelectorAll('input[id],textarea[id]')){const type=String(el.type||'').toLowerCase();if(['password','hidden','checkbox','radio','file','submit','button','range','color','date'].includes(type))continue;if(el.value)el.value=''}}catch{}
 }
 function cleanupScreens(closeDialogs=true){
   clearWriting();
   try{if(typeof Find!=='undefined')Find.wipe()}catch{}
   try{if(typeof Ask51!=='undefined'&&Ask51.away)Ask51.away()}catch{}
   try{if(typeof Composer!=='undefined')Composer.shut()}catch{}
   try{if(typeof Planting!=='undefined')Planting.shut()}catch{}
   try{if(typeof Arcade!=='undefined'&&Arcade.shut)Arcade.shut()}catch{}
   try{if(typeof TreePage!=='undefined')TreePage.drop()}catch{}
   if(closeDialogs)try{document.querySelectorAll('dialog[open]').forEach(d=>d.close())}catch{}
 }
 // 회원 번호를 읽는다: 글자 = 그 회원, '' = 로그인이 풀림(401), null = 지금은 알 수 없음(서버 오류·연결 실패). ask.js 와 같은 함수를 쓴다.
 async function readWho(){
   const ask=()=>fetch('/api/subject',{credentials:'same-origin',cache:'no-store',headers:{accept:'application/json'}});
   try{
     let r=await ask();
     // 접속 열쇠가 끝난 것뿐이면 공용 길이 한 번 새로 받는다. 그래도 401 이면 로그인이 풀린 것이다.
     if(r.status===401){try{await (typeof account==='object'&&account.handleInfo?account.handleInfo():ServerApi.handleInfo?.())}catch{} r=await ask()}
     if(r.status===401)return '';
     if(!r.ok)return null;
     const id=(await r.json().catch(()=>null))?.subject;
     return typeof id==='string'&&id?id:null
   }catch{return null}
 }
 // 답을 알 수 없을 때만 잠깐 뒤에 다시 묻는다(연결이 돌아오면 저절로 되돌아오게).
 let unknownRetry=0;
 let loadCount=0;const loadWatchers=[];
 const waitLoads=()=>loadCount?new Promise(r=>loadWatchers.push(r)):Promise.resolve();
 const releaseLoads=()=>{if(!loadCount)loadWatchers.splice(0).forEach(r=>r())};
 const armUnknown=()=>{if(!unknownRetry)unknownRetry=setTimeout(()=>{unknownRetry=0;void subjectRecheck(true)},1200)};
 const clearUnknown=()=>{clearTimeout(unknownRetry);unknownRetry=0};
 async function sessionChanged(known){
   if(!loadedOnce)return;
   if(sessionJob)return sessionJob;
   sessionJob=(async()=>{
     if(me||mark){
       const oldMark=mark,oldSubject=ServerApi.subject?.()||'';
       captureWriting();
       ServerApi.setBlocked?.(true);
       cleanupScreens();
       const k=keep();
       me=null;trees=[];serverPlays=[];mark='';
       try{if(typeof LT!=='undefined'&&LT.swap)LT.swap('/')}catch{}
       detached={mark:oldMark,subject:oldSubject};
       const rules=await k.catch(()=>null);
       if(rules)rules.settle(kit,true);
     }
     ServerApi.resetSession?.();
     const subject=known===undefined?await readWho():known;
     if(subject===null){armUnknown();return}      // 알 수 없음: 앞 회원의 것은 이미 가렸고, 돌아오면 다시 묻는다
     clearUnknown();
     if(subject){
       await load();
       if(mark)ServerApi.setBlocked?.(false);
       const same=!!detached&&!!mark&&mark===detached.mark;
       if(same)restoreWriting({navigate:true});
       else{try{if(typeof LT!=='undefined'&&LT.swap)LT.swap('/');if(typeof LT!=='undefined'&&LT.show)LT.show()}catch{}}
       detached=null;
     }else{
       try{if(typeof LT!=='undefined'&&LT.show)LT.show()}catch{}
     }
   })().catch(()=>{}).finally(()=>{sessionJob=null});
   return sessionJob;
 }
 async function subjectRecheck(){
   if(!loadedOnce||sessionJob||document.visibilityState==='hidden')return;
   // #3281: 자료를 받는 동안에는 지금 회원을 알 수 없다. 받은 뒤의 값과 견준다.
   if(loadCount)await waitLoads();
   if(sessionJob||document.visibilityState==='hidden')return;
   const old=ServerApi.subject?.()||'';
   const now=await readWho();
   if(now===null){if(detached)armUnknown();return}      // 알 수 없음이면 아무것도 바꾸지 않는다
   clearUnknown();
   if(loadCount)await waitLoads();                      // 묻는 사이에 자료를 다시 받기 시작했으면 그 답까지 기다린다
   if(sessionJob||document.visibilityState==='hidden')return;
   const cur=ServerApi.subject?.()||'';
   if(now!==old&&now!==cur)void sessionChanged(now);      // 자료를 받아 지금 회원을 알게 됐으면 바뀐 것이 아니다
   try{if(typeof Ask51!=='undefined'&&Ask51.on)void Ask51.confirm?.()}catch{}
 }
 window.addEventListener('storage',e=>{
   if(!e||(e.storageArea&&e.storageArea!==localStorage))return;
   const k=e.key||'';
   if(e.key===null||k===LEFT)return void sessionChanged();
   if(k==='lovetree.v41.login-subject'&&e.oldValue!==e.newValue){
     if(e.newValue&&me&&ServerApi.subject?.()===e.newValue)return;
     return void sessionChanged();
   }
   if(k.startsWith('lt5.extra.')&&e.oldValue&&!e.newValue)return void sessionChanged();
 });
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')subjectRecheck()});
 window.addEventListener('focus',subjectRecheck);
 window.addEventListener('pageshow',e=>{if(e.persisted)subjectRecheck()});
 window.addEventListener('online',()=>void subjectRecheck());

 async function load(){
   loadCount++;
   try{
     // #2995: 늦게 끝난 옛 불러오기가 새 목록을 빈 목록으로 덮어쓰지 않는다.
     const seq=++loadSeq,rules=keep().catch(()=>null);
     const who=await account.current();
     const list=who?await account.list():[],k=await rules,sign=k?await k.markOf(who):'';
     if(seq!==loadSeq)return trees;
     me=who;trees=list;mark=sign;
     k?.settle(kit,!who&&!ServerApi.trouble?.());
     if(sign){ServerApi.setBlocked?.(false);if(!detached)restoreWriting({navigate:false})}
     await refreshPlays();
     if(me&&pendingPlay())void retryPlay()
   }finally{loadedOnce=true;loadCount--;releaseLoads();loadWaiters.splice(0).forEach(r=>r())}
 }
 // #3034 5): 첫 불러오기가 끝나면 풀린다(이미 끝났으면 바로).
 const ready=()=>loadedOnce?Promise.resolve():new Promise(r=>loadWaiters.push(r));
 async function enter(name){
   me=await account.enter(name);
   const loose=gotAll()[''];
   if(Array.isArray(loose)&&loose.length){setGot(list=>[...loose,...list.filter(h=>!loose.includes(h))]);setGot(()=>[],'')}
   await load()
 }
 async function leave(){
   cleanupScreens(false);ServerApi.setBlocked?.(true);
   await account.leave();if(mark)(await keep()).forget(kit);me=null;mark='';trees=[];serverPlays=[];detached=null;
   try{localStorage.setItem(LEFT,String(Date.now()))}catch{}
 }
 // [나가기]. 머무르면 false
 let going=null;
 const out=()=>going??=(async()=>{if(mark&&!await(await keep()).out(kit))return false;await Store.leave();return true})().finally(()=>{going=null});
 async function lemon(characterId){await account.lemon(characterId);await load()}

 // 초안: 심기 전의 트리 하나
 function draft(){
   const v=mark?own()[0]:readJson('draft',null);
   if(!goodDraft(v)||OWNED&&!mark&&!v.guest)return null;
   return {kind:'basic',name:v.name||NAME,skin:v.skin||'mind',...(v.skin===''?{skinFree:true}:{}),moments:v.moments,looks:v.looks||{},loose:v.loose||[],draft:true,mine:true,key:'',who:'',characterId:'wave'}
 }
 function setDraft(v){
   const d=v&&v.moments.length?{name:v.name,skin:v.skinFree?'':v.skin,moments:v.moments,looks:v.looks,loose:v.loose}:null;
   if(!mark)return storeLocal('draft',d?JSON.stringify(OWNED?{...d,guest:true}:d):null);
   const id=own()[0]?.id||newKey(),rest=held(),i=rest.findIndex(x=>x.id===id);
   if(d)rest.splice(i<0?rest.length:i,i<0?0:1,{...d,id,owner:mark});else if(i>=0)rest.splice(i,1);
   setHeld(rest)
 }
 // 방금 끝낸 놀이: 심기 전까지 이 브라우저에 하나만 둔다.
 function result(){
   const v=readJson('result',null);
   if(OWNED&&v&&(mark?v.owner!==mark||v.wait:!v.guest))return null;
   return v?.play&&v.moments?.length?{loose:[],looks:{},...v,draft:true,made:true,mine:true,key:'',who:''}:null
 }
 const setResult=v=>storeLocal('result',v?JSON.stringify({kind:'play',name:v.name,skin:v.skin,characterId:v.characterId,moments:v.moments.map(({momentKey,id,start,hit,end,whole,out,note,memo,shape,vertical,videoTitle})=>({momentKey,id,start,hit,end,whole:!!whole,out:!!out,note:note||'',memo:memo||'',shape:glyphs.includes(shape)?shape:glyphs[0],vertical:!!vertical,videoTitle:videoTitle||''})),looks:v.looks,loose:v.loose,play:v.play,dare:v.dare,versus:v.versus,sourceShareId:v.sourceShareId||'',sourceKind:v.sourceKind||'',clientKey:v.clientKey||newPlayKey(),createdAt:v.createdAt||new Date().toISOString(),...(OWNED?mark?{owner:mark}:{guest:true}:{})}):null);
 // 심기 전의 트리(초안 · 놀이 결과)를 고친다.
 function edit(tree,change){const v=tree.made?result():draft();change(v);if(tree.made)setResult(v);else setDraft(v)}

 // ---------- 혼자 놀이 기록(#2884 ①): 로그인했으면 서버에도 남긴다 ----------
 // 한 번용 열쇠 — 같은 판을 두 번 보내도 서버에는 한 줄이다(결과 초안에 함께 둔다).
 const newPlayKey=()=>'v5play-'+(crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 // 못 보낸 판 한 칸 — 다음에 같은 열쇠로 다시 보낸다(lt72.pendingPlay).
 const pendingPlay=()=>{const v=readJson('pendingPlay',null);return OWNED&&v&&v.owner!==mark?null:v};
 const setPendingPlay=v=>storeLocal('pendingPlay',v?JSON.stringify(OWNED?{...v,owner:mark}:v):null);
 // 결과 초안(result) + 트리 번호 → 서버에 보낼 판 기록.
 // #3000 묶음 E: 2판 새 놀이 7종의 확장 값(made·genre·who·say·data·versus·source)을 함께 보낸다.
 const playRecord=(d,treeId)=>{const p=d.play||{};
   const rec={clientKey:d.clientKey||'',treeId:treeId||null,game:p.pack||p.id||'',version:Number.isInteger(p.version)?p.version:1,
   mode:p.mode||'',result:p.result||'',score:Number.isInteger(p.score)?p.score:null,
   big:Number.isInteger(p.big)?p.big:null,custom:!!p.custom,turns:Array.isArray(p.turns)?p.turns:[]};
   if(p.made===true)rec.made=true;
   if(typeof p.genre==='string'&&p.genre)rec.genre=p.genre;
   if(typeof p.who==='string'&&p.who)rec.who=p.who;
   if(typeof p.say==='string'&&p.say)rec.say=p.say;
   if(p.data&&typeof p.data==='object'&&!Array.isArray(p.data)&&Object.keys(p.data).length)rec.data=p.data;
   if(typeof p.versus==='string'&&p.versus)rec.versus=p.versus;
   if(typeof d.sourceShareId==='string'&&d.sourceShareId)rec.sourceShareId=d.sourceShareId;
   if(typeof d.sourceKind==='string'&&d.sourceKind)rec.sourceKind=d.sourceKind;
   return rec};
 // 로그인했을 때만 보낸다. 실패하면 pendingPlay 에 두고(기기 저장은 그대로 남음) 다음에 다시 보낸다.
 // #3063 제재 거절(member_write_restricted · account_suspended)은 다시 보내지 않는다 — 화면이 안내 창을 띄운다.
 const SANCTION_STOP=code=>code==='member_write_restricted'||code==='account_suspended';
 async function keepPlay(d,treeId){
   if(!me||!d?.play?.id)return false;
   const rec=playRecord(d,treeId);
   try{const saved=await account.savePlayFull(rec);const p=pendingPlay();if(p&&p.clientKey===rec.clientKey)setPendingPlay(null);return !!saved}
   catch(e){const p=pendingPlay();if(p&&p.clientKey===rec.clientKey)setPendingPlay(null);if(!SANCTION_STOP(String(e?.code||'')))setPendingPlay(rec);return false}
 }
 // 방금 끝낸 판(arcade.finish)을 서버에 남긴다. 트리 번호는 심을 때 붙는다(plantResult).
 const saveResult=()=>keepPlay(result(),null);
 async function retryPlay(){
   const p=pendingPlay();if(!p||!me)return false;
   try{await account.savePlayFull(p);setPendingPlay(null);return true}catch(e){if(SANCTION_STOP(String(e?.code||'')))setPendingPlay(null);return false}
 }
 // #2896: 홈의 '아직 안 심은 놀이' 목록 — 이 기기의 결과 초안 하나 + 서버에 남은 안 심은 판(다른 기기 것 포함).
 // #2917: 언제 한 판인지 — 이 기기 초안에도 시각을 남기고, 옛 초안은 같은 clientKey 의 서버 기록 시각을 빌린다.
 function unplanted(){
   const local=result(),out=[];
   if(local){
     const row=local.clientKey&&serverPlays.find(p=>p&&p.clientKey===local.clientKey);
     out.push({local:true,playId:'',clientKey:local.clientKey||'',name:local.name,result:local.play?.result||'',characterId:local.characterId||'wave',createdAt:local.createdAt||row?.createdAt||''});
   }
   for(const p of serverPlays){
     if(!p||p.treeId)continue;
     if(local&&p.clientKey&&p.clientKey===local.clientKey)continue;
     const tree=globalThis.Arcade?.restore?globalThis.Arcade.restore(p):null;
     if(!tree)continue;
     out.push({local:false,playId:p.playId,clientKey:p.clientKey,name:tree.name,result:tree.play.result,characterId:tree.characterId,createdAt:tree.createdAt||p.createdAt||''});
   }
   return out;
 }
 // #2896: 다른 기기에서 끝내 서버에만 남은 결과를 /v5/result?play=<playId> 로 연다.
 async function playResult(playId){
   if(!playId)return null;
   const local=result();
   let row=serverPlays.find(p=>p&&p.playId===playId);
   if(!row){await refreshPlays();row=serverPlays.find(p=>p&&p.playId===playId)}
   if(!row||row.treeId)return null;
   if(local&&row.clientKey&&row.clientKey===local.clientKey)return local;
   await globalThis.Packs51?.prepare?.(row.game);      // #3180: 편으로 한 판이면 그 편의 장면을 먼저 받는다
   return globalThis.Arcade?.restore?globalThis.Arcade.restore(row):null;
 }

 const basic=(name)=>trees.find(t=>t.kind==='basic'&&!t.play&&!t.copied&&t.name===name);
 function freeName(){
   let name=NAME;
   for(let n=2;trees.some(t=>t.name===name);n++)name=NAME+' '+n;
   return name
 }
 // 순간을 트리에 더한다. 번호가 없으면 이름이 같은 내 트리에, 그것도 없으면 새 트리에. 트리 번호를 돌려준다.
 async function put({key,name,fresh,skin,clientKey},moments){
   const same=key||(!fresh&&basic(name||NAME)?.key);
   const stamp=typeof clientKey==='string'?clientKey:'';
   const done=same?await account.add(same,moments,stamp):await account.save({name:name||(fresh?freeName():NAME),skin,moments,...(stamp?{clientKey:stamp}:{})});
   await load();return done.key
 }
 // 초안을 심는다. 방금 담은 순간이 at 이다.
 // replant: 열 때 · 동의한 직후 · 연결이 돌아왔을 때 저절로 다시 심기
 let planting=null;
 const replant=()=>planting??=(async()=>own().length?(await keep()).replant(kit):null)().catch(()=>null).finally(()=>{planting=null});
 async function plantDraft(){
   if(OWNED)return (await keep()).plant(kit,draft()?.moments.at(-1).momentKey);
   const d=draft(),at=d.moments.at(-1).momentKey,same=basic(d.name);
   let key=same?.key;
   if(same)await account.add(key,d.moments);else key=(await account.save({name:d.name,skin:d.skinFree?'':d.skin,moments:d.moments,looks:d.looks,loose:d.loose})).key;
   await load();setDraft(null);return {path:'/tree?t='+key,at}
 }
 // 놀이 결과를 심는다. 도전 링크로 온 판이면 보낸 사람의 종에 알린다.
 // #2896: tree 를 주면 다른 기기에서 연(서버 기록으로 되살린) 결과를 그대로 심는다. 같은 clientKey 로 보내 서버의 그 줄에 treeId 만 붙는다.
 async function plantResult(tree=null){
   const d=tree?.made?tree:result();if(!d)throw new Error('no_result');
   const {key}=await account.save({name:d.name,kind:'play',skin:d.skin,moments:d.moments,looks:d.looks,loose:d.loose,play:{...d.play,versus:d.versus||undefined}},d.dare||'',globalThis.Arcade?.visitor?.()||'');
   await keepPlay(d,key);
   await load();
   const local=result();
   if(!tree||(local&&local.clientKey===d.clientKey))setResult(null);
   return {path:'/tree?t='+key,at:d.play.big??undefined}
 }
 // 받은 트리를 내 공간에 심는다.
 async function take(t){
   const {key}=t.key?await account.take(t.key):await account.save({name:t.name,kind:t.kind,skin:t.skin,moments:t.moments.map(m=>({...m,momentKey:newKey()}))});
   if(t.given)setGot(list=>list.filter(h=>idOf(h)!==t.given));
   await load();return key
 }

 // 예전 링크로 받은 트리: 별명별로 이 브라우저에 둔다.
 const gotAll=()=>{const v=readJson('got',{});return v&&typeof v==='object'&&!Array.isArray(v)?v:{}};
 function setGot(change,who=me?.name||''){
   const all=gotAll();all[who]=change(Array.isArray(all[who])?all[who]:[]).slice(0,30);
   storeLocal('got',JSON.stringify(all))
 }
 const idOf=hash=>{let h=0x811c9dc5;for(const c of hash)h=Math.imul(h^c.charCodeAt(0),0x01000193)>>>0;return h.toString(36)};
 const dress=(v,given)=>({...v,key:'',given,mine:false,who:v.who||'',characterId:v.characterId||'wave',loose:[]});
 const got=()=>(Array.isArray(gotAll()[me?.name||''])?gotAll()[me?.name||'']:[]).map(h=>{const v=decodeTree(h);return v&&dress(v,idOf(h))}).filter(Boolean);
 function give(hash){
   if(!decodeTree(hash))return '';
   setGot(list=>[hash,...list.filter(h=>h!==hash)]);return idOf(hash)
 }
 // 대문의 트리는 s0, s1 …
 function given(id){
   const n=/^s(\d+)$/.exec(id),pick=n&&SITE.trees[n[1]];
   return pick?{...dress(pick,id),shelf:true}:got().find(t=>t.given===id)||null
 }
 // 내가 담은 순간을 모두 섞은 것. 댓글과 마음은 원래 트리를 따라간다.
 function mix(){
   const all=trees.flatMap(t=>t.moments.map(m=>({...m,home:{key:t.key,name:t.name}})));
   for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
   return all.length?{kind:'mix',mix:true,mine:true,key:'',name:T('shuffleAll'),who:'',skin:'mind',characterId:me.characterId,moments:all,loose:[]}:null
 }
 const total=t=>t.moments.reduce((n,m)=>n+(m.comments||0),0);
 return {load,ready,enter,leave,readWho,lemon,draft,setDraft,result,setResult,edit,freeName,put,plantDraft,replant,out,plantResult,take,got,give,given,mix,total,saveResult,retryPlay,refreshPlays,unplanted,playResult,tabChanged:()=>sessionChanged(),
   get nick(){return me?.name||''},get me(){return me},get trees(){return trees}}
})();
