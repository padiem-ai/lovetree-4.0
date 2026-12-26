// 폭 761px 이상의 보기(views/pc)에서 메모를 5.1 의 저장에 잇는다. 줄마다 적힌 초(ticks)는 글이 같은 줄을 따라간다.
const follow=(was,now,ticks)=>{
 const a=String(was||'').split('\n'),b=now.split('\n'),out=[];let from=0;
 for(const k of Array.isArray(ticks)?ticks:[]){const text=a[k.line];if(text===undefined)continue;let i=b.indexOf(text,from);if(i<0&&a.length===b.length)i=k.line;if(i>=0){out.push({...k,line:i});from=i+1}}
 return out
};
export async function memoPut(key,text){
 const t=TreePage.tree,m=TreePage.find(key);if(!t||!m||text===(m.memo||''))return true;
 const ok=await Memo.put(t,m,text,text?follow(m.memo,text,m.ticks):[]);if(ok&&TreePage.tree===t)TreePage.repaint();
 return ok
}
// #3281 그림책과 달력은 같은 순간을 고친다. 화면을 바꿔도 쓰던 글은 이 문서에서만 보관한다.
const drafts=new Map();
let owner;
// 두 화면을 다 떠난 동안에도 로그아웃하면 앞 회원의 글을 버린다.
const accountWatch=new MutationObserver(memoMember);
export function memoMember(){
 const who=Store.nick;
 if(owner!==who){
  drafts.clear();
  accountWatch.disconnect();
  owner=who
 }
 return who
}
function forget(id){
 drafts.delete(id);
 if(!drafts.size)accountWatch.disconnect()
}
export function memoDraft(key,title,paint){
 const page=TreePage.tree,who=memoMember();
 if(!page)return null;
 const id=JSON.stringify([who,page.key||title,key]);
 const original=TreePage.find(key),was=original?.memo||'';
 const latest=()=>(TreePage.tree===page?TreePage.find(key):original)?.memo||'';
 async function finish(text){
  if(memoMember()!==who)return false;
  // 빈 글도 저장할 수 있으므로 취소와 구분한다.
  if(text===null){
   forget(id);
   paint(latest());
   return false
  }
  if(TreePage.tree!==page)return false;
  if(text===was&&!drafts.has(id)){
   paint(latest());
   return false
  }
  // 뒤에 다시 저장하거나 그만둔 글은 앞 시도의 응답이 바꾸지 않는다.
  const attempt={text};
  if(!drafts.size)accountWatch.observe(document.getElementById('myhome'),{attributeFilter:['class']});
  drafts.set(id,attempt);
  paint(text);
  const ok=await memoPut(key,text);
  if(memoMember()!==who||drafts.get(id)!==attempt)return false;
  const saved=latest();
  if(ok||saved!==was)forget(id);
  if(!ok)paint(saved);
  return ok
 }
 return {text:drafts.get(id)?.text??was,finish}
}
// #3281: 넓은 화면 보기를 다시 짓거나 떠날 때 풀어야 하는 것(듣기 · 확인)을 한곳에 모은다. 파일마다 다른 방식을 만들지 않는다.
export function tied(){
 const offs=[];
 return {
  on(target,type,fn,opt){target.addEventListener(type,fn,opt);offs.push(()=>target.removeEventListener(type,fn,opt))},
  query(query,fn){const m=matchMedia(query);m.addEventListener('change',fn);offs.push(()=>m.removeEventListener('change',fn))},
  every(ms,fn){const id=setInterval(fn,ms);offs.push(()=>clearInterval(id));return id},
  // 대문은 같은 칸을 남겨 둔 채 숨겼다가 다시 보인다. 화면에 들어온 동안만 따로 묶어 둔다.
  visible(el,start){
   let active=null;
   const stop=()=>{
    active?.drop();
    active=null
   };
   const sync=()=>{
    if(document.hidden||!el.isConnected)return stop();
    if(!active){
     active=tied();
     start(active)
    }
   };
   const leave=()=>{
    document.removeEventListener('visibilitychange',sync);
    stop()
   };
   const eye=new IntersectionObserver(entries=>{
    if(!el.isConnected||!entries.at(-1).isIntersecting){
     leave();
     if(!el.isConnected)eye.disconnect();
     return
    }
    document.addEventListener('visibilitychange',sync);
    sync()
   });
   eye.observe(el);
   offs.push(()=>{
    eye.disconnect();
    eye.takeRecords();
    leave()
   })
  },
  drop(){for(const off of offs.splice(0))off()}
 };
}
