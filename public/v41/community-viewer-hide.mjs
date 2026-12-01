// #1842 / #1845 / #1864: 보는 사람의 기기에만 남기는 숨김 목록.
// 저장 키는 하나(lt41.viewerHide)이고, 옛 모양({trees:[id],moments:[id]})도 그대로 읽는다.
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
const clean=values=>{
 const seen=new Set(),out=[];
 for(const value of Array.isArray(values)?values:[]){
  const entry=entryOf(value);
  if(!entry||seen.has(entry.id))continue;
  seen.add(entry.id);out.push(entry);
 }
 return out.slice(-VIEWER_HIDE_LIMIT);
};
export function createViewerHide(getStorage=()=>globalThis.localStorage){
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
 const count=()=>trees.length+moments.length+owners.length;
 function hide(kind,id,{title='',at=Date.now()}={}){
  const list=bucket(kind),key=keyOf(kind,id);
  if(!list||!key)return null;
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
 // #1864: 하나씩 다시 보기 — 저장 목록에서 그 한 줄만 뺀다.
 function forget(kind,id){
  const list=bucket(kind),key=keyOf(kind,id);
  if(!list||!key||!has(list,key))return false;
  write(kind,list.filter(row=>row.id!==key));
  revision++;save();return true;
 }
 function clear(){trees=[];moments=[];owners=[];revision++;save();}
 // 같은 기기의 다른 화면(설정)이 목록을 바꾼 뒤 다시 읽는다.
 function refresh(){read();revision++;}
 const hidesTree=id=>has(trees,id);
 const hidesOwner=handle=>{const key=handleKey(handle);return !!key&&has(owners,key);};
 const hidesMoment=(item,scope='all')=>has(moments,item?.id)||(scope!=='tree'&&hidesTree(item?.shareId))||hidesOwner(item?.owner?.handle);
 // 설정 목록에 보여 줄 줄 — 종류·아이디·제목·뺀 시각.
 const entries=()=>[
  ...owners.map(row=>({kind:'owner',...row})),
  ...moments.map(row=>({kind:'moment',...row})),
  ...trees.map(row=>({kind:'tree',...row}))
 ];
 return {count,hide,forget,clear,refresh,hidesTree,hidesMoment,hidesOwner,entries};
}
