'use strict';
// #3185: 추천 트리 댓글 칸 — 리모네 일곱 친구가 돌아가며 남기는 말(words.json, 화면 자료).
// 서버 댓글 표에 넣지 않는다: 추천 트리 댓글 칸에만 보여 주고, 수에는 세지 않고, 사람 댓글이 되도록 안 만든다.
// 자료는 추천 트리를 열 때만 불러온다(load). 자료 못 읽으면 조용히 빈다(rowsFor 는 []).
const Words=(()=>{
 let all=null,loading=null;
 const idOf=who=>String(who||'').replace(/^lemon:/i,'');
 // 캐릭터 이름 · 얼굴 — 확정 디자인(v7.5) 그대로. 계정 단추의 작은 얼굴과 같은 표(FACE_FILE)를 쓴다. 이름 옆에 'AI'를 붙이지 않는다.
 const friend=who=>/^crew:(\w+):(.+)$/.exec(String(who||''));      // 러브트리 친구(crew51.js): 얼굴과 이름을 함께 들고 온다
 const nameOf=who=>{const f=friend(who);if(f)return f[2];const file=FACE_FILE[idOf(who)]||'';return file&&typeof T==='function'?(T(file)||file):file};
 const faceOf=who=>faceSmall(friend(who)?.[1]||idOf(who)||'wave');
 const told=new Set();
 async function load(key=''){
  if(!/^s\d{4,}$/.test(key))return book();
  await book();if(!told.has(key))try{const rows=await (await import('/v51/crew51.js')).says(key);if(!told.has(key)){told.add(key);all.push(...rows)}}catch{}      // 못 읽으면 조용히 빈다. 다시 열면 다시 묻는다
  return all
 }
 function book(){
  if(all)return Promise.resolve(all);   // 두 번째부터도 Promise — 추천 트리에서 추천 트리로 바로 넘어갈 때 .then 이 끊기지 않는다
  if(!loading)loading=fetch('/v51/words.json').then(d=>d.json()).then(rows=>{all=Array.isArray(rows)?rows.filter(r=>Array.isArray(r)&&r.length>=4&&r[0]&&r[1]):[];return all}).catch(()=>{loading=null;all=[];return all});
  return loading
 }
 // 이 순간의 줄: [트리, 순간, 누구, 글]. 트리 · 순간 번호는 디자인 대응표(46 트리)로 다시 맞췄다 — 옛 11 은 그 자리, 새 35 는 s11…s45(안 맞은 줄은 넣지 않았다).
 function rowsFor(treeKey,momentKey){
  if(!all||!treeKey||!momentKey)return [];
  return all.filter(r=>r[0]===treeKey&&r[1]===momentKey)
 }
 // 캐릭터 줄: 얼굴 + 이름 + 글. 단추 없음, 'AI' 없음, 회원 화면으로 이어지지 않는다.
 function li(r){
  const item=LT.el('li','wordRow');
  const face=LT.el('img','face');face.src=faceOf(r[2]);face.alt='';
  const box=LT.el('div');box.append(LT.el('b','',nameOf(r[2])),LT.el('p','',r[3]));
  item.append(face,box);
  return item
 }
 // 추천 트리 주인: 캐릭터로 보여 준다 — 이름과 얼굴만, 회원 화면으로 이어지지 않는다.
 function owner(box,tree){
  const id=tree.characterId||'wave';
  box.replaceChildren();
  if(tree.crew){const f=LT.el('img','whoFace');f.src=faceOf('lemon:'+id);f.alt='';box.append(LT.el('span','','러브트리 친구'),f,LT.el('span','',' · '+tree.crew));return}
  box.append(LT.el('span','',T('lovetreePick')));
  const face=LT.el('img','whoFace');face.src=faceOf('lemon:'+id);face.alt='';
  box.append(face,LT.el('span','',' · '+nameOf('lemon:'+id)));
  if(tree.who)box.append(LT.el('span','',' · '+tree.who));   // #3194: 누구의 순간인지 그대로 보여 준다 — 캐릭터 이름은 주인 자리에, 누구 것이인지는 뒤에
 }
 return {load,rowsFor,li,nameOf,faceOf,owner}
})();