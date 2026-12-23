// #3115 한꺼번에 정리하기의 셈. 규칙은 4.1 의 것(domain.mjs 의 moveMoment · removeMoment, tag-model.mjs, quick-intake.mjs)을 받아 쓴다(d · tm).
// 한 번의 일은 작업 기록 하나를 받아 새 기록을 돌려준다. 저장은 한 번이라 반만 저장되는 일은 없고, 넣지 못한 순간은 까닭마다 센다.
//   gone 그사이 사라짐 · last 트리에 하나 남은 순간 · same 받는 트리에 이미 있음 · full 받는 트리가 가득 참
// record 는 손댄 트리의 앞뒤 모습이다. undo 가 이것으로 한 번에 되돌린다.
export const print=v=>Array.isArray(v)?'['+v.map(print).join()+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+print(v[k])).join()+'}':JSON.stringify(v??null);
const copyOf=v=>JSON.parse(JSON.stringify(v)),treeOf=(s,id)=>s.trees.find(t=>t.id===id),has=(t,id)=>!!t&&t.moments.some(m=>m.id===id);
const put=(s,tree)=>({...s,trees:s.trees.map(t=>t.id===tree.id?tree:t)});
function finish(d,was,next,ids,more){
 const state=d.validateState({version:1,trees:next.trees,prefs:was.prefs}),pack=(s,id)=>{const index=s.trees.findIndex(t=>t.id===id);return {id,index,tree:index<0?null:copyOf(s.trees[index])}};
 return {state,record:{ids,before:ids.map(id=>pack(was,id)),after:ids.map(id=>pack(state,id)),done:more.done,mode:more.mode},...more}
}
const none=(wanted,mode)=>({mode,wanted,done:[],gone:0,last:0,same:0,full:0});
// items: [{tree, id}]. to: {id} 또는 새 트리 {id, name}. isSame(트리, 순간) 이 참이면 건너뛴다.
export function place(d,state,{mode,items,to,isSame=()=>false},clock=new Date().toISOString(),makeId=d.newId){
 const out=none(items.length,mode);let next=state;
 if(!to.name&&!treeOf(state,to.id))throw Object.assign(new Error('no_target'),{code:'tidy_target'});
 for(const {tree,id} of items){
  const from=treeOf(next,tree),m=from?.moments.find(x=>x.id===id);if(!m||tree===to.id){out.gone++;continue}
  const target=treeOf(next,to.id);
  if(target&&isSame(target,m)){out.same++;continue}
  if(mode==='move'&&from.moments.length<2){out.last++;continue}
  if(target&&target.moments.length>=d.MAX_MOMENTS){out.full++;continue}
  if(mode==='move'&&has(target,id)){out.same++;continue}
  if(!target){      // 새 트리는 첫 순간과 함께 만든다. 빈 트리는 저장하지 않는다
   const first=mode==='move'?{...m,parentId:null,relation:'',links:[]}:{...m,id:makeId(),parentId:null,relation:'',links:[],createdAt:clock,copiedFrom:m.copiedFrom||m.id};
   if(mode==='move')next=put(next,d.removeMoment(from,id,clock));
   next={...next,trees:[...next.trees,{id:to.id,subject:Array.from(to.name).slice(0,60).join(''),title:to.name,openView:'tree',coverMomentId:'',coverDesign:'',inbox:false,createdAt:clock,updatedAt:clock,moments:[first]}]};
   out.done.push({tree,id,to:to.id,now:first.id});continue
  }
  if(mode==='move'){next=d.moveMoment(next,tree,id,to.id,undefined,clock).state;out.done.push({tree,id,to:to.id,now:id});continue}
  const root=target.moments.find(x=>x.parentId===null),made={...m,id:makeId(),parentId:root.id,links:[],createdAt:clock,copiedFrom:m.copiedFrom||m.id};
  next=put(next,{...target,updatedAt:clock,moments:[...target.moments,made]});out.done.push({tree,id,to:to.id,now:made.id})
 }
 return out.done.length?finish(d,state,next,[...new Set([...out.done.map(x=>x.tree),to.id])],out):{...out,state,record:null}
}
export function cut(d,state,items,clock=new Date().toISOString()){
 const out=none(items.length,'cut');let next=state;
 for(const {tree,id} of items){
  const from=treeOf(next,tree);if(!has(from,id)){out.gone++;continue}
  if(from.moments.length<2){out.last++;continue}
  next=put(next,d.removeMoment(from,id,clock));out.done.push({tree,id})
 }
 return out.done.length?finish(d,state,next,[...new Set(out.done.map(x=>x.tree))],out):{...out,state,record:null}
}
// ---------- 겹친 순간: 같은 영상이 둘 이상. exact 는 구간까지 같은 것 ----------
export function doubles(trees,videoKey){
 const by=new Map();
 for(const t of trees)for(const m of t.moments){const k=videoKey(m.url);if(!k)continue;if(!by.has(k))by.set(k,[]);by.get(k).push({tree:t.id,name:t.title,id:m.id,m,cut:(m.startSeconds??'')+'~'+(m.endSeconds??'')})}
 return [...by].filter(([,rows])=>rows.length>1).map(([key,rows])=>({key,rows,exact:new Set(rows.map(r=>r.cut)).size<rows.length})).sort((a,b)=>b.exact-a.exact||b.rows.length-a.rows.length)
}
// ---------- 꼬리표: 고른 트리들의 것을 하나로 모아 보이고, 그 트리들에서 함께 바꾼다 ----------
export function tags(tm,trees){
 const by=new Map();
 for(const t of trees)for(const g of tm.tagInventory(t)){const had=by.get(g.key);if(had)had.count+=g.count;else by.set(g.key,{key:g.key,raw:g.raw,value:g.value,kindId:g.kindId,label:g.label,count:g.count})}
 return [...by.values()].sort((a,b)=>b.count-a.count||a.raw.localeCompare(b.raw))
}
// into: {value} 새 이름 또는 {group} 합칠 꼬리표. 24자를 넘거나 비었거나 같으면 error 를 돌려준다.
export function retag(d,tm,state,{scope,key,into},clock=new Date().toISOString()){
 const out=none(0,'tag');let next=state,error='';
 for(const t of state.trees){
  if(scope&&!scope.includes(t.id))continue;const g=tm.tagInventory(t).find(x=>x.key===key);if(!g)continue;
  const got=into.group?tm.mergedMoments(t,g,into.group):tm.renamedMoments(t,g,into.value);if(got.error){error=got.error;break}
  got.moments.forEach((m,i)=>{if(m!==t.moments[i])out.done.push({tree:t.id,id:m.id})});next=put(next,{...t,updatedAt:clock,moments:got.moments})
 }
 out.wanted=out.done.length;if(error)return {...out,done:[],error,state,record:null};
 return out.done.length?finish(d,state,next,[...new Set(out.done.map(x=>x.tree))],out):{...out,state,record:null}
}
// ---------- 되돌리기 ----------
// 그 뒤로 아무도 손대지 않았으면 그 전 모습 그대로 돌린다. 손댄 것이 있으면 그것은 지키고 이 일로 바뀐 것만 거둔다.
export function undo(d,state,record,clock=new Date().toISOString()){
 const same=record.after.every(a=>{const c=treeOf(state,a.id);return a.tree?!!c&&print(c)===print(a.tree):!c}),all=record.done;
 if(same){
  let trees=state.trees.filter(t=>!record.before.some(b=>b.id===t.id&&!b.tree));trees=trees.map(t=>{const b=record.before.find(x=>x.id===t.id);return b?copyOf(b.tree):t});
  return {mode:'undo',state:d.validateState({version:1,trees,prefs:state.prefs}),done:all,left:0,exact:true}
 }
 let next=state;const done=[],pairs=record.ids.map(id=>[id,record.before.find(b=>b.id===id).tree,record.after.find(a=>a.id===id).tree]);
 const back=x=>{      // 원래 트리의 원래 자리(앞 순간 다음, 있던 부모 아래)로
  const was=pairs.find(([id])=>id===x.tree)?.[1],home=treeOf(next,x.tree),old=was?.moments.find(m=>m.id===x.id);if(!home||!old||has(home,x.id))return null;
  const root=home.moments.find(m=>m.parentId===null).id,order=was.moments.map(m=>m.id),before=order.slice(0,order.indexOf(x.id)).reverse().find(id=>has(home,id));
  return {home,old,parentId:old.parentId&&has(home,old.parentId)?old.parentId:root,at:before?home.moments.findIndex(m=>m.id===before)+1:home.moments.length}
 };
 const seat=(spot,m)=>{const moments=spot.home.moments.slice();moments.splice(spot.at,0,{...m,parentId:spot.parentId,relation:spot.old.relation||'',links:(spot.old.links||[]).filter(id=>has(spot.home,id))});return put(next,{...spot.home,updatedAt:clock,moments})};
 for(const x of all){
  if(record.mode==='tag'){
   const [,b,a]=pairs.find(([id])=>id===x.tree),t=treeOf(next,x.tree),m=t?.moments.find(y=>y.id===x.id),was=b.moments.find(y=>y.id===x.id),made=a.moments.find(y=>y.id===x.id);
   if(!m||print(m.keywords)!==print(made.keywords))continue;const fixed={...m};if(was.keywords)fixed.keywords=was.keywords;else delete fixed.keywords;
   next=put(next,{...t,updatedAt:clock,moments:t.moments.map(y=>y.id===m.id?fixed:y)});done.push(x);continue
  }
  if(record.mode==='cut'){const spot=back(x);if(spot){next=seat(spot,spot.old);done.push(x)}continue}
  const t=treeOf(next,x.to),m=t?.moments.find(y=>y.id===x.now);if(!m)continue;const spot=record.mode==='move'?back(x):null;if(record.mode==='move'&&!spot)continue;
  if(t.moments.length>1)next=put(next,d.removeMoment(t,x.now,clock));else if(record.before.some(b=>b.id===x.to&&!b.tree))next={...next,trees:next.trees.filter(y=>y.id!==x.to)};else continue;
  if(spot)next=seat({...spot,home:treeOf(next,x.tree)},m);done.push(x)
 }
 return {mode:'undo',state:d.validateState({version:1,trees:next.trees,prefs:state.prefs}),done,left:all.length-done.length,exact:false}
}
