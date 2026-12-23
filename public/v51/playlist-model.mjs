// #3105 내 재생목록: 저장된 모양과 셈. 화면(playlist.js)과 가져오기(mydata.js)와 시험이 같은 것을 쓴다.
// 두는 곳: 작업 기록의 설정 칸 prefs.playlists = [{id, name, moments:[순간 번호 …]}]. 새 표나 칸은 없다.
//   · 서버와 4.1 의 normalizePrefs 는 모르는 설정을 모두 합쳐 16KB 까지 그대로 보존하고, 넘으면 그 칸을 버린다.
//     그래서 목록은 그보다 작은 12KB 에서 멈춘다. 넘칠 것은 보내기 전에 거절한다.
//   · 공개 화면으로 나가는 설정은 정해진 칸(PUBLIC_VISIT_PREFS)뿐이라 목록은 나가지 않는다.
// 목록은 순간 번호만 가리킨다. 트리를 옮긴 순간은 번호가 같아 따라가고, 삭제된 순간은 풀 때 조용히 빠진다.
export const LIMITS=Object.freeze({lists:20,moments:200,name:40,bytes:12*1024});
const ID=/^[A-Za-z0-9_-]{1,120}$/,plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
export const tidyName=v=>Array.from(String(v??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,LIMITS.name).join('');
export const bytesOf=lists=>new TextEncoder().encode(JSON.stringify(lists)).length;
// 저장된 것을 읽는다. 어긋난 것은 버리고 겹친 번호는 하나만 둔다.
export function clean(value){
 const out=[],ids=new Set();
 for(const row of Array.isArray(value)?value:[]){
  if(!plain(row)||typeof row.id!=='string'||!ID.test(row.id)||ids.has(row.id))continue;
  const name=tidyName(row.name);if(!name)continue;ids.add(row.id);
  out.push({id:row.id,name,moments:[...new Set((Array.isArray(row.moments)?row.moments:[]).filter(x=>typeof x==='string'&&ID.test(x)))].slice(0,LIMITS.moments)});
  if(out.length>=LIMITS.lists)break
 }
 return out
}
export class Full extends Error{constructor(kind){super('playlists_full');this.code='playlists_full';this.kind=kind}}
const fits=lists=>{if(lists.length>LIMITS.lists)throw new Full('lists');if(lists.some(l=>l.moments.length>LIMITS.moments))throw new Full('moments');if(bytesOf(lists)>LIMITS.bytes)throw new Full('bytes');return lists};
// ---------- 고치기. 저장이 부딪히면 새로 읽은 목록 위에 같은 일을 다시 하므로, 두 번 해도 결과가 같고 남이 더한 것을 지우지 않는다 ----------
export const create=({id,name,moments})=>value=>{const lists=clean(value);return lists.some(l=>l.id===id)?lists:fits([...lists,{id,name:tidyName(name),moments:[...new Set(moments)]}])};
const at=(id,change)=>value=>fits(clean(value).map(l=>l.id===id?change(l):l));
export const add=(id,keys)=>at(id,l=>({...l,moments:[...new Set([...l.moments,...keys])]}));
export const take=(id,keys)=>at(id,l=>({...l,moments:l.moments.filter(k=>!keys.includes(k))}));
export const drop=id=>value=>clean(value).filter(l=>l.id!==id);
// order 는 화면에서 본 차례. 그사이 다른 기기가 더한 순간은 뒤에 남고, 화면에서 보이지 않던(삭제된) 번호도 버리지 않는다.
const arrange=(have,order)=>{const known=new Set(have);const first=order.filter(k=>known.has(k)),seen=new Set(first);return [...first,...have.filter(k=>!seen.has(k))]};
export const reorder=(id,order)=>at(id,l=>({...l,moments:arrange(l.moments,order)}));
export const revise=(id,{name,order,out=[]})=>at(id,l=>({...l,name:tidyName(name)||l.name,moments:arrange(l.moments.filter(k=>!out.includes(k)),order)}));
// ---------- 보기 ----------
export function index(trees){const by=new Map();for(const t of trees)for(const m of t.moments)if(!by.has(m.momentKey))by.set(m.momentKey,{...m,home:{key:t.key,name:t.name}});return by}
export const resolve=(list,by)=>list.moments.map(k=>by.get(k)).filter(Boolean);
// ---------- 가져오기: 파일의 목록을 되살린다. maps 는 backup-file.mjs 가 돌려주는 번호 짝(파일 → 지금) ----------
// 이미 있는 목록은 지금 것을 그대로 둔다. 한도를 넘는 목록은 넣지 않고 몇 개인지 돌려준다.
export function adopt(current,incoming,maps=[]){
 let lists=clean(current),added=0,left=0;const to=new Map(maps.flatMap(m=>Object.entries(m.moments||{}))),had=new Set(lists.map(l=>l.id));
 for(const l of clean(incoming)){
  if(had.has(l.id))continue;
  const moments=[...new Set(l.moments.map(k=>to.get(k)).filter(Boolean))];
  if(!moments.length&&l.moments.length)continue;      // 가리키던 순간이 파일에도 없다
  try{lists=fits([...lists,{...l,moments}]);added++}catch{left++}
 }
 return {lists,added,left}
}
