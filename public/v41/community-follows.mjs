import {createCommunityApi,publicOwnerHandle} from './community-api.mjs';
import {askAppConfirm} from './confirm.mjs';
import {t} from './i18n/index.mjs';

export const NO_FOLLOWS='아직 팔로우한 사람이 없어요.';

export function createCommunityFollows({getViewer,accountApi,requireLogin,isChecking=()=>false}){
 const api=createCommunityApi();
 const records=new Map(),bindings=new WeakMap(),listeners=new Set();
 let viewer='',ownHandlePromise=null,pending=false;
 function emit(kind){for(const listener of listeners)listener(kind);}
 function checkingNow(nextViewer){return !nextViewer&&!!isChecking();}
 // #2948: 로그인 상태를 확인하는 동안(getViewer가 아직 빈 값)은 손님으로 단정하지 않는다.
 // 확인이 끝나면(로그인/비로그인 확정) 그때 다시 읽어 단추를 정상 동작시킨다.
 function refreshViewer(){
  const next=getViewer()||'';
  const nextPending=checkingNow(next);
  if(next===viewer&&nextPending===pending)return;
  const viewerChanged=next!==viewer;
  const wasPending=pending;
  viewer=next;
  pending=nextPending;
  if(viewerChanged)ownHandlePromise=null;
  if(pending){
   for(const record of records.values())paint(record);
   if(viewerChanged)emit('viewer');
   return;
  }
  if(wasPending){
   for(const record of records.values()){
    record.following=null;record.resolved=false;record.eligible=false;record.reading=false;record.pending=false;
   }
   for(const record of records.values()){paint(record);read(record);}
   if(viewerChanged)emit('viewer');
   return;
  }
  for(const record of records.values()){
   for(const button of record.buttons)button.hidden=true;
  }
  records.clear();
  if(viewerChanged)emit('viewer');
 }
 function detach(button){
  bindings.get(button)?.record.buttons.delete(button);
  bindings.delete(button);
  button.hidden=true;
  button.onclick=null;
 }
 function setBusy(button,busy){
  if(busy)button.setAttribute?.('aria-busy','true');
  else button.removeAttribute?.('aria-busy');
 }
 function paint(record){
  for(const button of record.buttons){
   if(!button.isConnected){detach(button);continue;}
   const {label,followingLabel}=bindings.get(button);
   if(pending){
    button.hidden=false;
    button.disabled=true;
    button.textContent=label;
    setBusy(button,true);
    continue;
   }
   setBusy(button,false);
   button.hidden=!record.eligible||typeof record.following!=='boolean';
   button.textContent=record.following?followingLabel:label;
   button.disabled=record.pending;
  }
 }
 function readOwnHandle(){
  if(!ownHandlePromise){
   const request=accountApi.handle();
   ownHandlePromise=request;
   void request.then(result=>{if(!result.ok&&ownHandlePromise===request)ownHandlePromise=null;});
  }
  return ownHandlePromise;
 }
 function read(record){
  if(pending||record.reading||record.resolved)return;
  record.reading=true;
  const {handle}=record;
  const signedIn=!!viewer;
  const count=record.count;
  void Promise.all([
   count===undefined?api.discover({owner:handle,limit:1}):null,
   signedIn?readOwnHandle():null
  ]).then(async ([publicTrees,own])=>{
   if(records.get(handle)!==record)return;
   if(publicTrees?.ok&&publicTrees.owner?.handle===handle&&Number.isSafeInteger(publicTrees.owner.treeCount)){
    record.count=publicTrees.owner.treeCount;
   }
   if(record.count===undefined||signedIn&&!own?.ok)return;
   // #2904: 공개 트리가 없는 사람의 기본 프로필에서만 맞팔로우를 받는다(allowNoTrees — 서버가 팔로우로 이어진 사람에게만 그 응답을 준다).
   if(record.count<=0&&!record.allowNoTrees||publicOwnerHandle(own)===handle){record.resolved=true;return;}
   const status=signedIn?await api.isFollowing(handle):{ok:true,following:false};
   if(records.get(handle)!==record||!status.ok||typeof status.following!=='boolean')return;
   record.following=status.following;
   record.eligible=true;record.resolved=true;
  }).finally(()=>{record.reading=false;if(records.get(handle)===record)paint(record);});
 }
 function bind(button,handle,{treeCount,label,followingLabel,confirmUnfollow=false,notice,allowNoTrees=false,onChange=null}){
  refreshViewer();
  detach(button);
  if(!handle)return;
  let record=records.get(handle);
  if(!record){
   record={handle,buttons:new Set(),count:treeCount,eligible:false,following:null,resolved:false,pending:false,reading:false,allowNoTrees};
   records.set(handle,record);
  }else if(treeCount!==undefined&&record.count!==treeCount){
   record.count=treeCount;record.resolved=false;record.allowNoTrees=allowNoTrees;
   if(treeCount<=0)record.eligible=false;
  }else if(treeCount===undefined)record.allowNoTrees=allowNoTrees;
  record.buttons.add(button);
  bindings.set(button,{record,label,followingLabel,onChange});
  button.onclick=async()=>{
   if(pending||record.pending||!record.eligible||records.get(handle)!==record)return;
   const loginHost=button.closest('.moments-owner-menu,[data-login-host]');
   if(!getViewer()){requireLogin(loginHost);return;}
   notice.textContent='';
   record.pending=true;paint(record);
   try{
    if(record.following&&confirmUnfollow&&!await askAppConfirm(t('person.unfollowConfirm')))return;
    if(records.get(handle)!==record||viewer!==getViewer())return;
    const answer=await (record.following?api.unfollow(handle):api.follow(handle));
    if(records.get(handle)!==record||viewer!==getViewer())return;
    if(!answer.ok){
     if(answer.status===401){requireLogin(loginHost);return;}
     if(answer.code==='cannot_follow_self'||answer.code==='follow_target_not_public'||answer.code==='follow_target_not_found')record.eligible=false;
     notice.textContent=answer.message||t('person.followChangeFailed');
     return;
    }
    record.following=answer.following===true;
    emit('follow');
    // #3022: 사람 페이지처럼 팔로워 수·목록을 함께 보여 주는 화면이 저장 직후 다시 읽을 수 있게 알린다.
    try{onChange?.({handle,following:record.following});}catch{}
   }finally{record.pending=false;paint(record);}
  };
  paint(record);
  if(!pending)read(record);
 }
 // #2130: 로그인한 사람의 공개 아이디 — 팔로우와 같은 한 번 읽기를 함께 쓴다(요청 1회). 로그아웃이면 null.
 return {bind,detach,refreshViewer,isMember:()=>!!getViewer(),onChange:listener=>listeners.add(listener),
  ownHandle: async () => { if(!getViewer()) return null; const answer = await readOwnHandle(); return answer?.ok ? String(answer.handle || '') : ''; }};
}
