// #1842 / #1845: 보는 사람의 기기에만 남기는 숨김 목록.
export const VIEWER_HIDE_KEY='lt41.viewerHide';
export const VIEWER_HIDE_LIMIT=500;
const validId=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const clean=values=>[...new Set((Array.isArray(values)?values:[]).filter(validId))].slice(-VIEWER_HIDE_LIMIT);
export function createViewerHide(getStorage=()=>globalThis.localStorage){
 let trees=[],moments=[],revision=0;
 try{const saved=JSON.parse(getStorage()?.getItem(VIEWER_HIDE_KEY)||'null');trees=clean(saved?.trees);moments=clean(saved?.moments);}catch{}
 const save=()=>{try{getStorage()?.setItem(VIEWER_HIDE_KEY,JSON.stringify({trees,moments}));}catch{}};
 const count=()=>trees.length+moments.length;
 function hide(kind,id){
  if(!validId(id)||!['tree','moment'].includes(kind))return null;
  const before={trees:[...trees],moments:[...moments]};
  if(kind==='tree')trees=clean([...trees.filter(value=>value!==id),id]);
  else moments=clean([...moments.filter(value=>value!==id),id]);
  const version=++revision;save();
  return ()=>{if(revision!==version)return false;trees=before.trees;moments=before.moments;revision++;save();return true;};
 }
 function clear(){trees=[];moments=[];revision++;save();}
 const hidesTree=id=>trees.includes(id);
 const hidesMoment=(item,scope='all')=>moments.includes(item?.id)||(scope!=='tree'&&hidesTree(item?.shareId));
 return {count,hide,clear,hidesTree,hidesMoment};
}
