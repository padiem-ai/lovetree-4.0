import {getLang,t} from './i18n/index.mjs';
// #1846 2단계 — 댓글에 답글(한 단계) 그리기. 트리 댓글·순간 댓글(판의 순간 목록·쇼츠 댓글 창)이 같은 한 벌을 쓴다.
// · 답글은 부모 댓글 바로 아래에 들여 써서 보인다. 답글에는 t('explore.replyAction') 단추를 두지 않는다(한 단계).
// · 답글이 많으면 처음 몇 개만 보이고 '답글 N개 더 보기'로 편다.
// · 지워진 부모는 '지워진 댓글이에요' 자리 표시로 남고, 그 아래 답글은 그대로 보인다(부모에는 답글을 달 수 없다).
// · t('explore.replyAction')을 누르면 그 댓글 바로 아래에 쓰기 칸이 열린다. 로그인 안내는 지금 댓글 쓰기와 같은 requireLogin 한 벌을 쓴다.
export const REPLY_PREVIEW_COUNT=3;

export function commentErrorMessage(answer,fallback){
 if(getLang()==='ko')return answer?.message||fallback;
 return answer?.code==='comment_empty'?t('explore.commentRequired'):fallback;
}

export function commentThreads(list){
 const top=[],byParent=new Map();
 for(const row of Array.isArray(list)?list:[]){
  if(!row||!row.id)continue;
  const parent=row.parentId||'';
  if(!parent){top.push(row);continue;}
  if(!byParent.has(parent))byParent.set(parent,[]);
  byParent.get(parent).push(row);
 }
 const threads=top.map(comment=>({comment,replies:byParent.get(comment.id)||[]}));
 // 부모가 목록 밖인 답글(서버는 부모를 늘 함께 준다 — 방어적으로)은 일반 댓글처럼 보여 준다.
 for(const [parent,replies] of byParent)if(!top.some(row=>row.id===parent))threads.push(...replies.map(comment=>({comment,replies:[]})));
 return threads;
}

function deletedRow(){
 const row=document.createElement('article');
 row.className='community-comment is-deleted';
 const note=document.createElement('p');
 note.className='community-muted';
 note.textContent=t('explore.commentDeleted');
 row.append(note);
 return row;
}

function toolsBox(row){
 const box=document.createElement('div');
 box.className='community-comment-tools';
 row.append(box);
 return box;
}

function repliesGroup(replies,rowFor,visibleReplies,onRestore){
 const group=document.createElement('div');
 group.className='community-replies';
 let expanded=false;
 const paint=()=>{
  const shown=expanded?replies:replies.slice(0,visibleReplies);
  const parts=shown.map(comment=>comment.deleted===true?deletedRowWithRestore(comment,onRestore):rowFor(comment,{isReply:true}));
  if(!expanded&&replies.length>visibleReplies){
   const more=document.createElement('button');
   more.type='button';more.className='community-link community-replies-more';
   more.textContent=t('explore.moreReplies', {count:replies.length-visibleReplies});
   more.setAttribute('aria-expanded','false');
   more.onclick=()=>{expanded=true;paint();};
   parts.push(more);
  }
  group.replaceChildren(...parts);
 };
 paint();
 return group;
}

function deletedRowWithRestore(comment,onRestore){
 const row=deletedRow();
 if(comment.canRestore===true&&onRestore){
  const button=document.createElement('button');
  button.type='button';button.className='community-link';button.textContent=t('explore.commentRestore');
  button.onclick=()=>onRestore(comment,button);
  toolsBox(row).append(button);
 }
 return row;
}

// threads: commentThreads(list) 결과. rowFor(comment,{isReply})는 그 사이트의 댓글 한 줄을 만든다.
// formFor(comment,{close})는 그 댓글에 다는 답글 쓰기 칸을 만든다(보내기·안내는 그 사이트가 맡는다).
export function threadNodes({threads,rowFor,formFor,onRestore=null,requireLogin=null,visibleReplies=REPLY_PREVIEW_COUNT}){
 const nodes=[];
 for(const thread of Array.isArray(threads)?threads:[]){
  const comment=thread.comment,replies=Array.isArray(thread.replies)?thread.replies:[];
  const deleted=comment.deleted===true;
  const row=deleted?deletedRowWithRestore(comment,onRestore):rowFor(comment,{isReply:false});
  nodes.push(row);
  if(!deleted){
   const slot=document.createElement('div');
   slot.className='community-reply-slot';slot.hidden=true;
   nodes.push(slot);
   const tools=row.querySelector('.community-comment-tools')||toolsBox(row);
   const button=document.createElement('button');
   button.type='button';button.className='community-link community-reply-open';button.textContent=t('explore.replyAction');
   button.setAttribute('aria-expanded','false');
   button.onclick=()=>{
    if(!slot.hidden){slot.hidden=true;slot.replaceChildren();button.setAttribute('aria-expanded','false');return;}
    // 로그아웃이면 보통 댓글과 같은 길을 간다: requireLogin 안내를 띄우고 칸은 연 뒤, 보내기는 api의 회원 확인에서 막는다.
    requireLogin?.();
    slot.hidden=false;button.setAttribute('aria-expanded','true');
    const form=formFor(comment,{close:()=>{slot.hidden=true;slot.replaceChildren();button.setAttribute('aria-expanded','false');}});
    slot.replaceChildren(form);
    form.querySelector?.('textarea')?.focus?.();
   };
   tools.append(button);
  }
  if(replies.length)nodes.push(repliesGroup(replies,rowFor,visibleReplies,onRestore));
 }
 return nodes;
}
