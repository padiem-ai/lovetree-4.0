import {createCommunityApi,publicOwnerHandle} from './community-api.mjs';
import {askAppConfirm} from './confirm.mjs';
import {t} from './i18n/index.mjs';

export const NO_FOLLOWS='아직 팔로우한 사람이 없어요.';

export function createCommunityFollows({getViewer,accountApi,requireLogin}){
 const api=createCommunityApi();
 const records=new Map(),bindings=new WeakMap(),listeners=new Set();
 let viewer='',ownHandlePromise=null;
 function emit(kind){for(const listener of listeners)listener(kind);}
 function refreshViewer(){
  const next=getViewer()||'';
  if(next===viewer)return;
  viewer=next;ownHandlePromise=null;
  for(const record of records.values()){
   for(const button of record.buttons)button.hidden=true;
  }
  records.clear();
  emit('viewer');
 }
 function detach(button){
  bindings.get(button)?.record.buttons.delete(button);
  bindings.delete(button);
  button.hidden=true;
  button.onclick=null;
 }
 function paint(record){
  for(const button of record.buttons){
   if(!button.isConnected){detach(button);continue;}
   const {label,followingLabel}=bindings.get(button);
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
  if(record.reading||record.resolved)return;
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
 function bind(button,handle,{treeCount,label,followingLabel,confirmUnfollow=false,notice,allowNoTrees=false}){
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
  bindings.set(button,{record,label,followingLabel});
  button.onclick=async()=>{
   if(record.pending||!record.eligible||records.get(handle)!==record)return;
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
   }finally{record.pending=false;paint(record);}
  };
  paint(record);
  read(record);
 }
 // #2130: 로그인한 사람의 공개 아이디 — 팔로우와 같은 한 번 읽기를 함께 쓴다(요청 1회). 로그아웃이면 null.
 return {bind,detach,refreshViewer,isMember:()=>!!getViewer(),onChange:listener=>listeners.add(listener),
  ownHandle: async () => { if(!getViewer()) return null; const answer = await readOwnHandle(); return answer?.ok ? String(answer.handle || '') : ''; }};
}
