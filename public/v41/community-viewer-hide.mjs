// #1842 / #1845 / #1864 / #1918 40번: 보는 사람의 숨김 목록.
// 저장 키는 하나(lt41.viewerHide)이고, 옛 모양({trees:[id],moments:[id]})도 그대로 읽는다.
// 로그아웃 방문자의 목록은 지금처럼 이 기기에만 둔다(개수 상한 500개).
// 회원은 서버 목록이 원본이다(#1918 40번): 기기가 바뀌어도 같고, 개수로 조용히 버리지 않는다.
// 회원 목록을 받은 뒤에는 이 기기 저장값을 읽지도 쓰지도 않는다 — 같은 기기의 다른 계정이나 로그아웃 뒤에 섞이지 않게.
export const VIEWER_HIDE_KEY='lt41.viewerHide';
export const VIEWER_HIDE_LIMIT=500;
const validId=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const handleKey=value=>{const text=String(value??'').trim().toLowerCase();return text.length>0&&text.length<=64?text:'';};
const titleOf=value=>typeof value==='string'?value.trim().slice(0,120):'';
// 항목 한 줄: {id, title?, at?}. 옛 저장값은 문자열(id)뿐이었다.
const entryOf=value=>{
 if(typeof value==='string')return validId(value)?{id:value}:null;
 if(!value||typeof value!=='object')return null;
 const id=typeof value.id==='string'?value.id:(typeof value.handle==='string'?value.handle:'');
 if(!validId(id))return null;
 const entry={id};
 const title=titleOf(value.title);
 if(title)entry.title=title;
 if(Number.isFinite(value.at))entry.at=value.at;
 return entry;
};
const dedupe=values=>{
 const seen=new Set(),out=[];
 for(const value of Array.isArray(values)?values:[]){
  const entry=entryOf(value);
  if(!entry||seen.has(entry.id))continue;
  seen.add(entry.id);out.push(entry);
 }
 return out;
};
const clean=values=>dedupe(values).slice(-VIEWER_HIDE_LIMIT);
const FIELD={tree:'trees',moment:'moments',owner:'owners'};
// 회원 목록 한 벌 — 같은 화면의 여러 창이 함께 쓴다. 서버 응답을 받은 뒤에만 채운다.
const shared={api:null,lists:null,pending:null,loaded:false};
const broadcast=()=>{try{globalThis.dispatchEvent?.(new Event('lt41:viewer-hide'));}catch{}};
const splitRemote=items=>{
 const lists={trees:[],moments:[],owners:[]};
 for(const row of Array.isArray(items)?items:[]){
  const field=FIELD[row?.kind];
  const entry=field?entryOf({id:row.id,title:row.title,at:row.at}):null;
  if(entry)lists[field].push(entry);
 }
 return lists;
};
// 회원 목록을 서버에서 한 번 읽는다(같은 api면 한 번만). 로그아웃 방문자는 401이라 조용히 false다.
export function ensureViewerHideMember(api){
 if(!shared.api)shared.api=api;
 const use=shared.api;
 if(!use)return Promise.resolve(false);
 if(!shared.pending)shared.pending=Promise.resolve()
  .then(()=>use.viewerHides())
  .then(res=>{
   if(!res||!res.ok){shared.pending=Promise.resolve(false);return false;}
   shared.lists=splitRemote(res.items);
   shared.loaded=true;
   broadcast();
   return true;
  })
  .catch(()=>{shared.pending=null;return false;});
 return shared.pending;
}
// 서버 쓰기가 실패하면 서버 목록을 다시 읽어 화면을 서버 기준으로 맞춘다.
function resyncMember(){
 if(!shared.api)return;
 shared.pending=null;
 ensureViewerHideMember(shared.api);
}
export function createViewerHide(getStorage=()=>globalThis.localStorage,{api=null}={}){
 let trees=[],moments=[],owners=[],revision=0;
 const read=()=>{
  try{
   const saved=JSON.parse(getStorage()?.getItem(VIEWER_HIDE_KEY)||'null');
   trees=clean(saved?.trees);moments=clean(saved?.moments);owners=clean(saved?.owners);
  }catch{trees=[];moments=[];owners=[];}
 };
 read();
 const save=()=>{try{getStorage()?.setItem(VIEWER_HIDE_KEY,JSON.stringify({trees,moments,owners}));}catch{}};
 const bucket=kind=>kind==='tree'?trees:kind==='moment'?moments:kind==='owner'?owners:null;
 const write=(kind,next)=>{if(kind==='tree')trees=next;else if(kind==='moment')moments=next;else owners=next;};
 const keyOf=(kind,id)=>kind==='owner'?handleKey(id):(validId(id)?id:'');
 const has=(list,key)=>list.some(row=>row.id===key);
 // 지금 보이는 목록 — 회원 목록이 있으면 그것(받기 전에는 방금 누른 숨김만 담은 임시 목록), 없으면 이 기기 목록.
 const view=()=>shared.lists||{trees,moments,owners};
 const count=()=>{const v=view();return v.trees.length+v.moments.length+v.owners.length;};
 // 회원 표시가 있는데 회원 목록을 아직 못 받았다.
 const memberReady=()=>!!shared.loaded&&!!shared.api;
 const waitingMember=()=>!!api&&!shared.loaded&&globalThis.document?.body?.dataset?.member==='in';
 // 받은 뒤 서버에 쓴다. 받지 못하면(게스트) 임시 목록을 버리고 이 기기에 쓴다.
 const afterMemberList=(run,fallback)=>{
  ensureViewerHideMember(api).then(ok=>{
   if(ok&&shared.loaded){run();broadcast();}
   else{shared.lists=null;fallback();broadcast();}
  });
 };
 // 임시 목록: 회원 목록을 기다리는 동안 누른 숨김을 바로 보이게 한다(받은 뒤 서버 목록에 다시 붙인다).
 const provisional=()=>{if(!shared.lists)shared.lists={trees:[],moments:[],owners:[]};return shared.lists;};
 function remoteHide(kind,key,{title,at}){
  const field=FIELD[kind],list=shared.lists[field];
  const prev=list.find(row=>row.id===key)||null;
  const text=titleOf(title);
  const entry={id:key};
  if(text)entry.title=text;
  if(Number.isFinite(at))entry.at=at;
  shared.lists[field]=[...list.filter(row=>row.id!==key),entry];
  shared.api.setViewerHide(kind,key,{title:text,at:Number.isFinite(at)?at:Date.now()}).then(res=>{if(!res?.ok)resyncMember();},()=>resyncMember());
  return ()=>{
   if(!shared.lists)return false;
   if(prev){
    shared.lists[field]=[...shared.lists[field].filter(row=>row.id!==key),prev];
    shared.api.setViewerHide(kind,key,{title:prev.title||'',at:prev.at}).then(res=>{if(!res?.ok)resyncMember();},()=>resyncMember());
   }else{
    shared.lists[field]=shared.lists[field].filter(row=>row.id!==key);
    shared.api.removeViewerHide(kind,key).then(res=>{if(!res?.ok)resyncMember();},()=>resyncMember());
   }
   return true;
  };
 }
 function localHide(kind,key,{title,at}){
  const list=bucket(kind);
  const before={trees:[...trees],moments:[...moments],owners:[...owners]};
  const entry={id:key};
  const text=titleOf(title);
  if(text)entry.title=text;
  if(Number.isFinite(at))entry.at=at;
  write(kind,clean([...list.filter(row=>row.id!==key),entry]));
  const version=++revision;save();
  return ()=>{
   if(revision!==version)return false;
   trees=before.trees;moments=before.moments;owners=before.owners;
   revision++;save();return true;
  };
 }
 function hide(kind,id,{title='',at=Date.now()}={}){
  const list=bucket(kind),key=keyOf(kind,id);
  if(!list||!key)return null;
  const opts={title,at};
  if(memberReady())return remoteHide(kind,key,opts);
  if(waitingMember()){
   const field=FIELD[kind],temp=provisional();
   temp[field]=[...temp[field].filter(row=>row.id!==key),{id:key,...(titleOf(title)?{title:titleOf(title)}:{}),...(Number.isFinite(at)?{at}:{})}];
   afterMemberList(()=>remoteHide(kind,key,opts),()=>localHide(kind,key,opts));
   return ()=>false;
  }
  return localHide(kind,key,opts);
 }
 function remoteForget(kind,key){
  if(!has(shared.lists[FIELD[kind]],key))return false;
  shared.lists[FIELD[kind]]=shared.lists[FIELD[kind]].filter(row=>row.id!==key);
  revision++;
  shared.api.removeViewerHide(kind,key).then(res=>{if(!res?.ok)resyncMember();},()=>resyncMember());
  return true;
 }
 function localForget(kind,key){
  const list=bucket(kind);
  if(!has(list,key))return false;
  write(kind,list.filter(row=>row.id!==key));
  revision++;save();return true;
 }
 // #1864: 하나씩 다시 보기 — 저장 목록에서 그 한 줄만 뺀다.
 function forget(kind,id){
  const key=keyOf(kind,id);
  if(!FIELD[kind]||!key)return false;
  if(memberReady())return remoteForget(kind,key);
  if(waitingMember()){afterMemberList(()=>remoteForget(kind,key),()=>localForget(kind,key));return true;}
  return localForget(kind,key);
 }
 function clear(){
  const remoteClear=()=>{shared.lists={trees:[],moments:[],owners:[]};revision++;shared.api.clearViewerHides().then(res=>{if(!res?.ok)resyncMember();},()=>resyncMember());};
  const localClear=()=>{trees=[];moments=[];owners=[];revision++;save();};
  if(memberReady()){remoteClear();return;}
  if(waitingMember()){afterMemberList(remoteClear,localClear);return;}
  localClear();
 }
 // 같은 기기의 다른 화면(설정)이 목록을 바꾼 뒤 다시 읽는다. 회원 목록은 공유 한 벌이라 읽을 것이 없다.
 function refresh(){if(!shared.lists)read();revision++;}
 const hidesTree=id=>has(view().trees,id);
 const hidesOwner=handle=>{const key=handleKey(handle);return !!key&&has(view().owners,key);};
 const hidesMoment=(item,scope='all')=>has(view().moments,item?.id)||(scope!=='tree'&&hidesTree(item?.shareId))||hidesOwner(item?.owner?.handle);
 // 설정 목록에 보여 줄 줄 — 종류·아이디·제목·뺀 시각.
 const entries=()=>{const v=view();return [
  ...v.owners.map(row=>({kind:'owner',...row})),
  ...v.moments.map(row=>({kind:'moment',...row})),
  ...v.trees.map(row=>({kind:'tree',...row}))
 ];};
 return {count,hide,forget,clear,refresh,hidesTree,hidesMoment,hidesOwner,entries,isMemberList:()=>!!shared.loaded};
}
