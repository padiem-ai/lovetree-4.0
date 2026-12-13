import {createSyncController} from './sync-controller.mjs';
import {guardWorkspaceState,workspaceSkeletonOk} from './workspace-guard.mjs';
import {serializeState,diffStateByTree} from './state-serial.mjs';
import {phase} from './perf-phase.mjs';
import {buildOpenPreview} from './workspace-preview.mjs';
import {readTheme,THEME_KEY} from './header-state.mjs';
import {isVisitMode} from './visit-mode.mjs';
import {EMPTY_STATE,validateState,normalizePrefs,createTree,editTree,editTreeBlurbs,addMoment,editMoment,reparentMoment,removeMoment,undoMomentDelete,linkMoments,unlinkMoments,cacheMomentMediaMetadata,quickAdd,moveMoment,treeFromMoments,organizeMoments,undoOrganize,MAX_TREES,newId,updatePrefs,createPath,removePath,normalizeMemoryNotes} from './domain.mjs';
// Reuses 4.0 persistence, retries and revision conflicts; demo/file records cannot enter this session.
function sessionDraftStorage(){try{return globalThis.sessionStorage||null;}catch{return null;}}
function sessionCacheStorage(){try{return globalThis.localStorage||null;}catch{return null;}}
// 테마를 뺀 나머지 기록·설정이 같은지 견준다. 테마만 달라졌다면 전체 덮어쓰기는 필요 없다.
function sameWithoutTheme(a,b){
 const {theme:_a,...left}=a.prefs||{}, {theme:_b,...right}=b.prefs||{};
 return JSON.stringify({...a,prefs:left})===JSON.stringify({...b,prefs:right});
}
// #1815 보유 저장: 서버 확인본에 델타를 적용한 본문(테마 충돌 판정용)을 만든다.
// #1871: 트리 내용은 다시 검증하지 않는다 — 바뀐 트리는 세션이 이미 검증했고, 나머지는 서버가 준 원본 그대로다.
// 충돌 판정(resolveThemeConflict)은 쓰기 전에 이 본문을 가드·검증으로 다시 읽는다.
function stateAfterDelta(accountState, delta){
 if(!accountState||!delta||!delta.trees)return null;
 const removeIds=new Set(Array.isArray(delta.trees.remove)?delta.trees.remove:[]);
 const upsertById=new Map((Array.isArray(delta.trees.upsert)?delta.trees.upsert:[]).map(tree=>[tree.id,tree]));
 const remaining=accountState.trees.filter(tree=>!removeIds.has(tree.id));
 const merged=remaining.map(tree=>upsertById.get(tree.id)??tree);
 for(const tree of upsertById.values())if(!remaining.some(item=>item.id===tree.id))merged.push(tree);
 const byId=new Map(merged.map(tree=>[tree.id,tree]));
 const ordered=Array.isArray(delta.treeOrder)?delta.treeOrder.map(id=>byId.get(id)).filter(Boolean):merged;
 return {...accountState,version:1,trees:ordered,prefs:normalizePrefs(delta.prefs!==undefined&&delta.prefs!==null?delta.prefs:accountState.prefs)};
}
// #1871: 설정만 읽을 때는 문서 전체를 복제하지 않는다(트리 50개 계정에서 설정 한 번 읽는 데 0.1초가 넘게 들었다).
// prefs()가 없는 세션 모양은 예전처럼 state()로 읽는다.
export function memberPrefs(member){
 if(!member)return undefined;
 return typeof member.prefs==='function'?member.prefs():member.state?.().prefs;
}
function restoreDeletedMoment(current,entry){
 const before=entry.before,after=entry.after;
 if(!current||!before?.moments||!after?.moments)throw Error('복원할 수 없어요.');
 const afterIds=new Set(after.moments.map(m=>m.id));
 const removed=before.moments.filter(m=>!afterIds.has(m.id));
 if(removed.length!==1||current.moments.some(m=>m.id===removed[0].id))throw Error('복원할 수 없어요.');
 const target=removed[0],root=current.moments.find(m=>m.parentId===null);
 if(!root)throw Error('복원할 수 없어요.');
 const ids=new Set(current.moments.map(m=>m.id));
 const originalRoot=target.parentId===null;
 const successor=originalRoot?after.moments.find(m=>m.parentId===null):null;
 const currentSuccessor=successor&&current.moments.find(m=>m.id===successor.id);
 const restoreRoot=!!(currentSuccessor&&currentSuccessor.parentId===null&&currentSuccessor.relation===successor.relation);
 const parentId=restoreRoot?null:ids.has(target.parentId)?target.parentId:root.id;
 const restored={...target,parentId,links:(target.links||[]).filter(id=>ids.has(id))};
 const oldById=new Map(before.moments.map(m=>[m.id,m])),afterById=new Map(after.moments.map(m=>[m.id,m]));
 const moments=current.moments.map(m=>{
  const old=oldById.get(m.id),post=afterById.get(m.id);if(!old||!post)return m;
  let next=m;
  if(old.parentId===target.id&&m.parentId===post.parentId&&m.relation===post.relation&&(!originalRoot||restoreRoot||m.id!==root.id))next={...next,parentId:target.id,relation:old.relation};
  if(old.links?.includes(target.id)&&!post.links?.includes(target.id)&&JSON.stringify(m.links||[])===JSON.stringify(post.links||[]))next={...next,links:[...(next.links||[]),target.id]};
  return next;
 });
 moments.splice(Math.min(before.moments.findIndex(m=>m.id===target.id),moments.length),0,restored);
 let paths=current.paths;
 if(paths)paths=paths.map(path=>{
  const old=before.paths?.find(p=>p.id===path.id),post=after.paths?.find(p=>p.id===path.id);
  if(!old?.momentIds.includes(target.id)||!post||JSON.stringify(path.momentIds)!==JSON.stringify(post.momentIds))return path;
  return {...path,momentIds:old.momentIds};
 });
 return {...current,moments,...(paths?{paths}:{})};
}
export function createMemberSession({api,onState=()=>{},onStatus=()=>{},onGuard=()=>{},onQuarantinedCount=()=>{},navigate=()=>{},openTreeId=()=>undefined,afterPreview=async()=>{},delay,makeClientKey=()=>`v41-${newId()}`,schedule,cancelSchedule,draftStorage=sessionDraftStorage(),cacheStorage=sessionCacheStorage(),themeStorage=cacheStorage}){
 // #1871: 세션 문서 안에서 이미 검증을 마친 트리 객체. 도메인 함수는 바뀐 트리만 새 객체로 만들므로
 // 바뀌지 않은 트리는 다시 검증하지 않고 그대로 쓴다(저장 한 번에 문서 전체를 다시 검증하던 비용을 없앤다).
 // 세션 문서의 트리는 밖으로 나갈 때 복제되고 제자리에서 바뀌지 않는다.
 const known=new WeakSet();
 function validateReusing(value){
  if(!value||value.version!==1||!Array.isArray(value.trees)||value.trees.length>MAX_TREES)return validateState(value);
  const out=value.trees.map(tree=>known.has(tree)?tree:validateState({version:1,trees:[tree],prefs:undefined}).trees[0]);
  const ids=new Set();let inboxSeen=false;
  for(let i=0;i<out.length;i++){
   let tree=out[i];
   if(ids.has(tree.id))throw new Error('트리 데이터가 올바르지 않아요.');
   ids.add(tree.id);
   if(tree.inbox){if(inboxSeen){tree={...tree,inbox:false};out[i]=tree;}else inboxSeen=true;}
  }
  for(const tree of out)known.add(tree);
  return {...value,version:1,trees:out,prefs:normalizePrefs(value.prefs)};
 }
 // 읽어 들인 상태(가드·저장본·보관본)는 이미 트리마다 검증됐다. 설정만 정리해 그대로 세션 문서로 삼는다.
 function adoptValidated(value){
  for(const tree of value.trees)known.add(tree);
  return {...value,version:1,trees:value.trees,prefs:normalizePrefs(value.prefs)};
 }
 let document=EMPTY_STATE(),subject=null,bound=false,active=true,mismatch=false,themeMissing=false,migrateTheme=false;
 // 화면에 넘기는 세션 문서 사본. 걸린 시간은 구간 기록(clone)으로 남긴다.
 const snapshotDocument=()=>phase('clone',()=>structuredClone(document));
 let accountState=null,accountThemeMissing=false,themeIntent=null,firstThemeSave=false,deltaWrites=false;
 // #1815 보유 저장: 서버가 delta-writes를 알렸을 때만 patch를 단다. 알리지 않으면 속성이 없어
 // 동기화가 PATCH를 시도하지 않고 기존처럼 바로 PUT을 부른다(동기 호출 순서 유지).
 const wrappedPatch=async(delta,options)=>{
   if(!active||!bound||mismatch||!subject)return {ok:false,status:405,code:'method_not_allowed'};
   const merged=stateAfterDelta(accountState,delta);
   const result=await api.patch({...delta,expectedSubject:subject},options);
   if(result.ok&&merged){accountState=merged;accountThemeMissing=false;
     if(document.prefs.theme===accountState.prefs.theme)themeIntent=null;}
   return result;
 };
 // 전체 문서 읽기 응답을 세션에 반영한다(일반 읽기와 첫 열기 읽기가 같이 쓴다).
 const acceptRead=result=>{
   if(result.ok){if(subject&&subject!==result.subject){mismatch=true;bound=false;return {ok:false,status:401,code:'account_changed'};}
     subject=result.subject;bound=result.writeSubjectBound===true&&typeof subject==='string'&&!!subject;
     // #1879: 성공한 서버 읽기의 보관 개수만 화면 표시로 전한다(0개면 기존 표시를 거둔다).
     onQuarantinedCount(Number.isSafeInteger(result.quarantined)&&result.quarantined>0?result.quarantined:0);
     deltaWrites=result.deltaWrites===true;
     if(deltaWrites&&typeof api.patch==='function')wrapped.patch=wrappedPatch;else delete wrapped.patch;
     themeMissing=result.themeMissing===true||!Object.hasOwn(result.state?.prefs||{},'theme');
     // 원본을 그대로 보관한다. 일반 읽기는 기존 동기화의 트리별 보호 검사를 거쳐야 한다.
     accountState=result.state;accountThemeMissing=themeMissing;migrateTheme=false;
     if(themeMissing&&bound){
       // 보정한 테마는 서버가 아직 승인한 본문이 아니므로 같은 본문 판정에서 제외한다.
       result.serverStateSerial=null;
       try{migrateTheme=result.themeMissing===true&&themeStorage?.getItem(THEME_KEY)!=null;}catch{}
       result.state={...result.state,prefs:{...result.state.prefs,theme:readTheme(themeStorage)}};
     }else if(!themeMissing){try{themeStorage?.setItem(THEME_KEY,accountState.prefs.theme);}catch{}}
   }return result;};
 const wrapped={get:async()=>{const result=await api.get();if(!active)return {ok:false,status:401};return acceptRead(result);},
 put:async(body,options)=>{
   if(!active||!bound||mismatch||!subject)return {ok:false,status:401};
   const result=await api.put({...body,expectedSubject:subject},options);
   if(result.ok){accountState=validateState(body.state);accountThemeMissing=false;
     if(document.prefs.theme===body.state.prefs.theme)themeIntent=null;}
   return result;
 },logout:()=>api.logout()};
 // #1871: 첫 열기 읽기. 전체 문서가 오면 일반 읽기와 똑같이 다루고, 미리보기(트리 요약 + 고른 트리)가 오면
 // 보기 전용 상태로 만들어 돌려준다. openTreeId()가 undefined이면 이 화면은 미리보기를 쓰지 않는다(전체 읽기로 간다).
 if(typeof api.open==='function')wrapped.open=async()=>{
   let wanted;try{wanted=openTreeId();}catch{wanted=undefined;}
   if(wanted===undefined)return {ok:false,status:0,skipped:true};
   const result=await api.open(wanted);
   if(!active)return {ok:false,status:401};
   if(!result.ok)return result;
   if(result.state)return workspaceSkeletonOk(result.state)?acceptRead(result):{ok:false,status:0,skipped:true};
   // 계정이 바뀌었는지는 전체 읽기가 판정한다. 미리보기는 그리지 않는다.
   if(subject&&subject!==result.subject)return {ok:false,status:0,skipped:true};
   const state=result.summary===true&&result.open===true?buildOpenPreview({trees:result.trees,tree:result.tree,prefs:result.prefs}):null;
   if(!state)return {ok:false,status:0,skipped:true};
   // 계정에 테마가 아직 없으면 전체 읽기와 같이 이 기기의 테마로 그린다(미리보기와 본문의 테마가 다르지 않게).
   if(result.themeMissing===true){try{state.prefs={...state.prefs,theme:readTheme(themeStorage)};}catch{}}
   return {ok:true,preview:true,state};
 };
 // #2001: 저장본을 그리기 전의 계정 확인. 답은 identity()로 남겨 셸이 첫 열기 위치를 정할 때도 같은 규칙을 쓴다.
 let identity=null;
 if(typeof api.subject==='function')wrapped.subject=async()=>{const result=await api.subject();if(!active)return {ok:false,status:401};identity=result;return result;};
 // #1871: 개정만 확인하는 읽기. 계정이 다르면 요약으로 답하지 않은 것으로 돌려 전체 읽기가 계정 불일치를 판정하게 한다.
 if(typeof api.peekRevision==='function')wrapped.peekRevision=async()=>{const result=await api.peekRevision();if(!active)return {ok:false,status:401};if(result.ok&&subject&&result.subject!==subject)return {ok:false,status:200,summary:false};return result;};
 // 기존 동기화의 일반 기록 충돌은 건드리지 않는다. 한쪽만 기록을 바꿨고 나머지는
 // 테마 차이일 때만 계정 상태를 기준으로 안전하게 다시 쓴다.
 async function resolveThemeConflict({state}){
   if(!active||!bound||mismatch||!accountState)return null;
   const before=validateState(guardWorkspaceState(accountState).state),missingBefore=accountThemeMissing;
   const result=await api.get();
   if(!active||!result.ok||result.subject!==subject||result.writeSubjectBound!==true||
      !Number.isSafeInteger(result.revision)||result.revision<0)return null;
   const latest=validateState(guardWorkspaceState(result.state).state);
   const latestMissing=result.themeMissing===true||!Object.hasOwn(result.state?.prefs||{},'theme');
   const localRecordsChanged=!sameWithoutTheme(state,before);
   const serverRecordsChanged=!sameWithoutTheme(latest,before);
   const localThemeChanged=themeIntent!==null||state.prefs.theme!==before.prefs.theme;
   const serverThemeChanged=latestMissing!==missingBefore||latest.prefs.theme!==before.prefs.theme;
   if((!localThemeChanged&&!serverThemeChanged)||(localRecordsChanged&&serverRecordsChanged))return null;
   const initialTheme=themeIntent==='migration';
   let next=latest,retry=false;
   if(localRecordsChanged){
     // 서버의 기록은 그대로인데 테마만 앞섰다. 로컬 기록을 새 번호로 저장한다.
     const theme=initialTheme||!localThemeChanged?latest.prefs.theme:state.prefs.theme;
     next=validateState({...state,prefs:{...state.prefs,theme}});
     retry=true;
   }else if(localThemeChanged&&!initialTheme&&latest.prefs.theme!==state.prefs.theme){
     // 사용자가 직접 고른 테마는 최신 계정 기록 위에서 따로 다시 시도한다.
     next=validateState({...latest,prefs:{...latest.prefs,theme:state.prefs.theme}});
     retry=true;
   }
   return {revision:result.revision,state:next,quarantined:result.quarantined,retry,accepted:()=>{
     accountState=latest;accountThemeMissing=latestMissing;
     if(!retry)themeIntent=null;
     try{themeStorage?.setItem(THEME_KEY,next.prefs.theme);}catch{}
   }};
 }
 const sync=createSyncController({resolveRevisionConflict:resolveThemeConflict,serialize:serializeState,diffState:diffStateByTree,afterPreview,getState:()=>document,replaceState:s=>{if(!active)return;document=adoptValidated(s);onState(snapshotDocument());},onGuard,api:wrapped,draftStorage,cacheStorage,delay,makeClientKey,schedule,cancelSchedule,navigate:url=>navigate(url.startsWith('/auth/login')?'/auth/login?next=/v41/':url),onChange:s=>{if(active)onStatus({...s,writable:sync.snapshot().owned&&bound&&!mismatch,dirty:sync.snapshot().dirty});}});
 // 이슈 644 3번: 탭을 다시 보거나 창으로 돌아오면 최신 기록을 확인한다. 이 화면에서 고친 게 없을 때만
 // 조용히 최신 기록을 불러온다(띠 없음) — 확인 자체는 sync 컨트롤러의 check()가 판정한다. 4초에 한 번 넘지 않게 쉰다.
 let lastQuietCheck = 0;
 const quietCheck = () => {
   const at = Date.now();
   if (at - lastQuietCheck < 4000) return;
   lastQuietCheck = at;
   void sync.check();
 };
 // 숨김·닫힘 때 아직 서버에 못 보낸 바뀜을 즉시 보낸다(창 닫힘 유실 막음 — 운영센터 의견 #35).
 // 담은 직후 꼬리표 칩을 확정하고 900ms 저장 대기 안에 창을 닫으면(탭 닫기·앱 전환·휴대폰 화면 꺼짐)
 // 저장이 영영 사라졌다. keepalive로 보내므로 창이 닫혀도 요청은 끝까지 나간다.
 const onHide = () => active ? sync.flushOnHide() : false;
 const onVisible = () => {
   if (globalThis.document?.visibilityState === 'visible') { quietCheck(); return; }
   onHide();
 };
 globalThis.document?.addEventListener?.('visibilitychange', onVisible);
 globalThis.addEventListener?.('pagehide', onHide);
 globalThis.addEventListener?.('focus', quietCheck);
 function apply(action,input={},selection={},metaHint){
   // #1443 2단계: 방문 읽기 전용 신호 하나 — 화면 입구를 지나친 저장도 여기서 멈춘다.
   if(isVisitMode())throw Error('방문 중에는 기록을 저장할 수 없어요.');
   const snap=sync.snapshot();if(!active||!snap.owned||!bound||mismatch||['checking','login','conflict'].includes(sync.status().phase))throw Error('먼저 내 기록을 불러오고 저장 연결을 확인해 주세요.');
   // 계정 표시 설정(#347 후속): 나무 없이도 저장한다. 서버에는 상태 전체가 PUT된다.
   if(action==='setPrefs'){
     if(Object.hasOwn(input,'theme'))themeIntent=firstThemeSave?'migration':'user';
     document=validateReusing(updatePrefs(document,input));
     // #1001 (d): 설정 값은 이미 각 설정 메시지로 화면에 전달된다 — 화면을 다시 띄우지 않는다.
     onState(snapshotDocument(),undefined,{tree:true});
     sync.markLocalSave();
     return {prefs:document.prefs};
   }
   // #347 후속 B(#678 후속 갱신): 예전 YouTube 순간의 영상 제목을 한 번에 채운다 — 자동 제목('<도메인>에서 간직한 순간')은 영상 제목으로 바로잡리고, 고객이 직접 적은 제목은 그대로 둔다(domain cacheMomentMediaMetadata).
   if(action==='backfillTitles'){
     let next=document,changed=false;
     for(const item of (Array.isArray(input?.items)?input.items:[])){
       const tree=next.trees.find(t=>t.id===item?.treeId);
       if(!tree)continue;
       const grown=cacheMomentMediaMetadata(tree,item.momentId,item.url,item.mediaMetadata);
       if(grown!==tree){next={...next,trees:next.trees.map(t=>t.id===tree.id?grown:t)};changed=true;}
     }
     if(!changed)return {changed:false};
     document=validateReusing({...next,prefs:next.prefs});
     // #1001 (b)①: 자동 제목 보정은 같은 트리 안 내용 변경 — 모델만 갱신해 쉬운 추가 직후 이중 재적재를 막는다.
     onState(snapshotDocument(),undefined,{moment:true});
     sync.markLocalSave();
     return {changed:true};
   }
    if(action==='trashRestore'||action==='trashPurge'){
     const entry=(document.trash||[]).find(item=>item.id===input.trashId);
     if(!entry)throw Error('휴지통 항목을 찾을 수 없어요.');
     let trees=document.trees;
     if(action==='trashRestore'){
       if(entry.kind==='tree'){
         if(trees.some(tree=>tree.id===entry.tree.id))throw Error('복원할 수 없어요.');
         trees=[...trees];trees.splice(Math.min(entry.index,trees.length),0,entry.tree);
       }else if(entry.kind==='moment'){
         const current=trees.find(tree=>tree.id===entry.treeId);
         trees=trees.map(tree=>tree.id===entry.treeId?restoreDeletedMoment(current,entry):tree);
         if(!current)throw Error('복원할 수 없어요.');
       }else throw Error('복원할 수 없어요.');
     }
     document=validateReusing({...document,trees,trash:document.trash.filter(item=>item.id!==entry.id)});
     const restoredSelection=action==='trashRestore'&&entry.kind==='tree' ? {treeId:entry.tree.id,momentId:entry.tree.moments.find(m=>m.parentId===null)?.id||null} : selection;
     onState(snapshotDocument(),restoredSelection);sync.markLocalSave();return restoredSelection;
   }
   let trees=[...document.trees],trash=document.trash,tree=trees.find(t=>t.id===selection.treeId),momentId=selection.momentId,treeId=selection.treeId,pathId='',trashId='';
    // 4.1 기억 보드: 화면이 만든 순간·연결·배치를 통째로 받아 저장한다(셸은 iframe을 다시 그리지 않는다).
    if(action==='boardSync'){
      if(!tree)throw new Error('트리를 선택해 주세요.');
      const boardMoments=Array.isArray(input?.moments)?input.moments:[];
      if(!boardMoments.length)throw new Error('보드 기록을 확인해 주세요.');
      // #1044·#2356: 보드는 배치·모양·한마디만 바꾼다. 보드 목록에 없는 구간·만든 시각은 기존 순간 값을 지킨다.
      // #2356: 보드 자동 저장이 순간 전체를 다시 보내 그 사이 다른 입구(공용 수정 창·한마디·태그 줄 등)에서
      //   확정한 제목·감정·날짜·주소·연결·태그를 옛 사본 값으로 되돌릴 수 있었다(#2345는 태그만 막았다).
      //   이제 병합은 보드가 실제로 바꾸는 칸만 받아 바꾼다 — 배치(x·y·rot)·핀/카드 모양·색·한마디(note),
      //   그리고 보드가 새로 이은 연결(parentId·relation·links)만. 나머지 칸은 기존 순간 값을 그대로 둔다.
      //   태그 줄(tag-save)·태그 정리·담기 복사는 기존 순간에 keywords만 실어 보내므로 그대로 남는다.
      //   옛 화면이 전체 moments를 보내도 같은 규칙이 적용돼(다른 탭에 옛 화면이 열려 있어도) 안전하다.
      const before=new Map((tree.moments||[]).map(m=>[m.id,m]));
      const boardFields=['x','y','rot','pinStyle','cardStyle','color'];
      // 한마디(note): 빈 칸이면 보드가 바꾼 것이 아니므로 기존 값을 지킨다(보드 payload도 빈 칸을 싣지 않는다).
      // 부분 목록(바뀐 순간만 실은 payload)에서는 목록에 없는 기존 순간을 그대로 둔다 — 옛 모양(전체 목록)은 그대로 받는다.
      const byId=new Map(boardMoments.map(bm=>[bm.id,bm]));
      const mergedFor=bm=>{const old=before.get(bm.id);if(!old)return bm;const merged={...old};for(const key of boardFields)if(Object.hasOwn(bm,key))merged[key]=bm[key];if(Object.hasOwn(bm,'note')&&bm.note)merged.note=bm.note;if(Object.hasOwn(bm,'parentId')||Object.hasOwn(bm,'links')){if(Object.hasOwn(bm,'parentId'))merged.parentId=bm.parentId;if(Object.hasOwn(bm,'relation'))merged.relation=bm.relation;if(Object.hasOwn(bm,'links'))merged.links=bm.links;}if(Object.hasOwn(bm,'keywords')&&JSON.stringify(bm.keywords||[])!==JSON.stringify(old.keywords||[]))merged.keywords=bm.keywords;if(Object.hasOwn(bm,'dismissedTagSuggestions')&&JSON.stringify(bm.dismissedTagSuggestions||[])!==JSON.stringify(old.dismissedTagSuggestions||[]))merged.dismissedTagSuggestions=bm.dismissedTagSuggestions;if(Object.hasOwn(bm,'memoryNotes')){const memoryNotes=normalizeMemoryNotes(bm.memoryNotes);if(JSON.stringify(memoryNotes)!==JSON.stringify(old.memoryNotes||[])){if(memoryNotes.length)merged.memoryNotes=memoryNotes;else delete merged.memoryNotes;}}return merged;};
      const mergedMoments=[...(tree.moments||[]).map(m=>byId.has(m.id)?mergedFor(byId.get(m.id)):m),...boardMoments.filter(bm=>!before.has(bm.id))];
      const next=validateReusing({...document,version:1,trees:trees.map(t=>t.id===tree.id?{...t,updatedAt:new Date().toISOString(),moments:mergedMoments}:t),prefs:document.prefs});
      document=next;
      const chosen=next.trees.find(t=>t.id===treeId);
      momentId=chosen?.moments.some(m=>m.id===momentId)?momentId:(chosen?.moments.find(m=>m.parentId===null)?.id||momentId);
      onState(snapshotDocument(),{treeId,momentId},{board:true});
      sync.markLocalSave();
      return {treeId,momentId};
    }
    // #327(① 데이터 규칙): 빠른 추가·옮기기·새 트리로 정리는 상태 전체를 도메인 함수가 바꾼다.
   // #1439: 순간 정리의 옮기기·복사하기 한 번(organizeMoments)과 그 되돌리기(undoOrganize)도 같은 길이다.
   // 되돌리기에 쓸 기록(record)과 결과 숫자(summary)를 함께 돌려준다.
   if(action==='quickAdd'||action==='moveMoment'||action==='treeFromMoments'||action==='organizeMoments'||action==='undoOrganize'){
     const result=action==='quickAdd'?quickAdd(document,input)
       :action==='moveMoment'?moveMoment(document,selection.treeId,selection.momentId,input.toTreeId,input.parentId)
       :action==='organizeMoments'?organizeMoments(document,{mode:input.mode,fromTreeId:selection.treeId,momentIds:input.momentIds,toTreeIds:input.toTreeIds,skip:input.skip,newTreeName:input.newTreeName})
       :action==='undoOrganize'?undoOrganize(document,input.record)
       :treeFromMoments(document,selection.treeId,input.momentIds,{subject:input.subject});
     document=validateReusing(result.state);
     treeId=result.treeId;
     momentId=result.momentId??document.trees.find(t=>t.id===result.treeId)?.moments.find(m=>m.parentId===null)?.id??null;
     onState(snapshotDocument(),{treeId,momentId},metaHint);sync.markLocalSave();
     if(action==='organizeMoments')return {treeId,momentId,record:result.record,summary:result.summary};
     if(action==='undoOrganize')return {treeId,momentId,exact:result.exact};
     return {treeId,momentId};
   }
   if(action==='new'){if(trees.length>=MAX_TREES)throw Error(`트리는 ${MAX_TREES}개까지 만들 수 있어요.`);tree=createTree(input);trees.push(tree);treeId=tree.id;momentId=tree.moments[0].id;}
   else {if(!tree)throw Error('트리를 선택해 주세요.');let next;
    if(action==='add'){next=addMoment(tree,input,momentId);momentId=next.moments.at(-1).id;}
    else if(action==='editTree')next=editTree(tree,input);
    // #2501: 소개글 세 자리(트리 소개·책 첫 장 글·공유 한 줄)만 바꾼다 — 이름·표지는 건드리지 않는다.
    else if(action==='editTreeBlurbs')next=editTreeBlurbs(tree,input);
    else if(action==='edit')next=editMoment(tree,momentId,input);
    else if(action==='cacheMediaMetadata'){next=cacheMomentMediaMetadata(tree,momentId,input.url,input.mediaMetadata);if(next===tree)return {treeId,momentId,changed:false};}
    else if(action==='reparent')next=reparentMoment(tree,momentId,input.targetId,input.relation);
    else if(action==='delete'){const target=tree.moments.find(m=>m.id===momentId);next=removeMoment(tree,momentId);trashId=newId();trash=[...(trash||[]),{id:trashId,kind:'moment',deletedAt:new Date().toISOString(),title:target.title,treeId:tree.id,before:structuredClone(tree),after:structuredClone(next)}];momentId=next.moments.find(m=>m.id===target?.parentId)?.id||next.moments[0].id;}
    else if(action==='undoDelete'){next=undoMomentDelete(tree,input.record);momentId=input.momentId;}
    else if(action==='link')next=linkMoments(tree,momentId,input.targetId);
    else if(action==='unlink')next=unlinkMoments(tree,momentId,input.targetId);
    else if(action==='deleteTree'){trashId=newId();trash=[...(trash||[]),{id:trashId,kind:'tree',deletedAt:new Date().toISOString(),title:tree.title,tree:structuredClone(tree),index:trees.indexOf(tree)}];trees=trees.filter(t=>t.id!==tree.id);treeId=trees[0]?.id||null;momentId=trees[0]?.moments[0]?.id||null;}
    // #2237 단계 3: 길 목록(tree.paths)에 길을 더하거나 지운다. 순간·연결은 건드리지 않는다.
    else if(action==='pathCreate'){next=createPath(tree,input);pathId=next.paths.at(-1).id;}
    else if(action==='pathRemove')next=removePath(tree,input.pathId);
    else throw Error('지원하지 않는 작업이에요.');
    if(next)trees=trees.map(t=>t.id===tree.id?next:t);
   }
   if(trashId&&new TextEncoder().encode(JSON.stringify(trash)).byteLength>16*1024*1024)throw Error('휴지통 용량이 가득 찼어요.');
  document=validateReusing({...document,version:1,trees,prefs:document.prefs,...(trash!==undefined?{trash}:{})});
   // #984: 트리 편집(이름·표지)은 보드 저장과 같은 길 — 화면이 이미 자기 상태를 들고 있으므로 셸은 모델만
   // 갱신하고 화면을 다시 띄우지 않는다. 표지·이름은 lt41-trees-saved/renamed 알림이 바로 다시 그린다.
   // #1001 (a): 호출부가 metaHint를 주면 그 길로(한마디 저장={moment:true}) — 화면을 다시 띄우지 않아 답이 살아있는 문서에 도착한다.
   // #1001 (3): 같은 트리 안 순간 변경(고치기·삭제·이전 순간 바꾸기·연결·해제)도 모델 전용 — 책·지도가
   // lt41-moments-saved 알림을 받아 지금 펼침면·선택·열린 판을 그대로 다시 그린다(재적재 0). 트리 삭제·옮기기·새 트리는 그대로 재적재.
   const modelOnly=metaHint??(action==='editTree'||action==='editTreeBlurbs'?{tree:true}:(action==='edit'||action==='delete'||action==='reparent'||action==='link'||action==='unlink'||action==='cacheMediaMetadata'?{moment:true}:undefined));
   onState(snapshotDocument(),{treeId,momentId},modelOnly);sync.markLocalSave();return pathId?{treeId,momentId,pathId}:trashId?{treeId,momentId,trashId}:{treeId,momentId};
 }
 function hasMoment(treeId,momentId){
   return document.trees.find(tree=>tree.id===treeId)?.moments.some(moment=>moment.id===momentId)??false;
 }
 async function start(){await sync.start();if(active&&migrateTheme&&bound&&sync.status().phase==='synced'&&!sync.snapshot().dirty){migrateTheme=false;firstThemeSave=true;try{apply('setPrefs',{theme:document.prefs.theme});}finally{firstThemeSave=false;}}return sync.status();}
 return {start,apply,hasMoment,identity:()=>identity,act:name=>sync.act(name),flushOnHide:onHide,snapshot:()=>({...sync.snapshot(),subject,writable:sync.snapshot().owned&&bound&&!mismatch,phase:sync.status().phase}),state:()=>phase('state-clone',()=>structuredClone(document)),prefs:()=>structuredClone(document.prefs),dispose:()=>{active=false;bound=false;sync.dispose();globalThis.document?.removeEventListener?.('visibilitychange',onVisible);globalThis.removeEventListener?.('pagehide',onHide);globalThis.removeEventListener?.('focus',quietCheck);},status:()=>sync.status()};
}
