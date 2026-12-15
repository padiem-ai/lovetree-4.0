import {el,modalFocus} from './community-moment-dom.mjs';
import {createAddWait} from './moment-add-wait.mjs';
import {commentHead} from './community-comment-head.mjs';
// #1846 2단계: 답글(한 단계) 묶음·접기·쓰기 칸은 트리 댓글·판의 순간 목록과 같은 한 벌을 쓴다.
import {commentThreads,threadNodes} from './community-comment-thread.mjs';
import {attachTextTranslation} from './text-translation.mjs';
import {showCommentUndo} from './comment-undo.mjs';
import {momentItemKey} from './community-moments-media.mjs';
import {shareUrlFor,shareCopyFailure} from './share-link.mjs';
import {MSG} from './frame-messages.mjs';

export function createMomentDialogs({panel,historyLayers,isMember,requireLogin,notify,memberLogin,hasOwnTree,onStartRecord,onAddToTree,onOpenShare,addButton,commentsButton,current,api,when,handleOf,momentStats,paintCounts,resumeAfterComments}){
 // 담기 창 — 기존 트리 고르기 창이 따로 없어 이 보기 안에 작은 창을 둔다(트리 목록은 셸 모델을 쓴다).
 const addDialog=el('div','moments-add-dialog');addDialog.setAttribute('role','dialog');addDialog.setAttribute('aria-modal','true');addDialog.setAttribute('aria-label','어느 트리에 담을까요');addDialog.hidden=true;
 const addTitle=el('h3','moments-add-title','어느 트리에 담을까요');
 const addList=el('div','moments-add-list');
 const dismissAdd=()=>{if(historyLayers)historyLayers.dismiss('moment-add');else closeAdd();};
 const addClose=el('button','moments-add-close','×');addClose.type='button';addClose.setAttribute('aria-label','닫기');addClose.onclick=dismissAdd;
 addDialog.append(addTitle,addClose,addList);panel.append(addDialog);
 const addModal=modalFocus(addDialog,dismissAdd);
 function closeAdd(){if(addDialog.hidden)return;const restore=addModal.closing(addButton);addDialog.hidden=true;restore();}
 let pendingAdd=null;
 // #1918 14번: 로그인해도 계정 확인(작업 공간 읽기)이 끝나기 전에는 담을 트리 목록이 비어 있고, 그때 로그인 안내는
 // 로그인한 사람에게 아무것도 띄우지 않는다. 확인이 끝난 뒤 안내를 다시 띄우는 일은 moment-add-wait.mjs가 맡는다.
 const addWait=createAddWait({notify,requireLogin,memberLogin,openAdd:item=>openAddDialog(item)});
 function openAddDialog(item){
  pendingAdd=item;
  const trees=(globalThis.LT41?.trees||[]).filter(t=>t?.id&&t?.moments?.length);
   if(!trees.length){
    if(!isMember()){
     if(addWait.request(item))return;
     if(requireLogin){requireLogin('new-tree');return;}notify?.('로그인한 뒤 내 트리에 담을 수 있어요.');memberLogin?.();return;}
    // #1918 14번: 로그인했지만 담을 트리가 없으면 아무 반응이 없었다. 쉬운 말로 알리고 첫 트리를 만드는 길로 잇는다.
    const none=!hasOwnTree?.();
    notify?.(none?'아직 순간을 담을 내 트리가 없어요. 첫 트리를 만들면 담을 수 있어요.':'담을 수 있는 내 트리가 아직 없어요. 내 트리에 첫 순간을 남기면 담을 수 있어요.',none&&onStartRecord?{action:{label:'첫 트리 만들기',run:()=>onStartRecord()}}:undefined);
    return;
   }
  addList.replaceChildren(...trees.map(tree=>{
   const button=el('button','moments-add-option',tree.title||tree.subject||'트리');button.type='button';
   button.onclick=()=>{
    if(historyLayers)historyLayers.dismiss('moment-add');else closeAdd();
    const result=onAddToTree?.(pendingAdd,tree.id);
    if(result?.ok)notify?.('담았어요 · 트리 보기',{action:{label:'트리 보기',run:()=>onOpenShare?.({shareId:pendingAdd?.shareId,view:'book'})}});
    else notify?.(result?.reason==='login'?'로그인한 뒤 내 트리에 담을 수 있어요.':'담지 못했어요.');
     if(result?.reason==='login'){if(requireLogin)requireLogin('new-tree');else memberLogin?.();}
   };
   return button;
  }));
  const wasHidden=addDialog.hidden;
  addDialog.hidden=false;historyLayers?.open('moment-add',closeAdd);
  if(wasHidden)addModal.opened(addList.querySelector('button'));
 }
 // #1098 2단계: 순간 댓글 창 — 읽기·쓰기는 순간 단위 API(서버 #1136). 막히면 서버 응답 안내를 그대로 보여 주고,
 // 로그아웃(401)에는 트리 댓글과 같이 로그인 안내를 곁들인다. AI 명예회원 댓글은 트리 작성자 표시와 같은 방식으로 구분한다.
 const commentsDialog=el('div','moments-comments-dialog');commentsDialog.setAttribute('role','dialog');commentsDialog.setAttribute('aria-modal','true');commentsDialog.setAttribute('aria-label','순간 댓글');commentsDialog.hidden=true;
 const commentsTitle=el('h3','moments-comments-title','댓글');
 // #1918 12번: 댓글을 쓰는 동안에는 순간을 넘기지 않는다(키·자동 다음 모두). 창이 열린 동안 끝난 순간은 기억했다가 닫으면 넘긴다.
 let commentsTarget=null;
 const dismissComments=()=>{if(historyLayers)historyLayers.dismiss('moment-comments');else closeComments();};
 const closeComments=()=>{
  const wasOpen=!commentsDialog.hidden;
  const restore=wasOpen?commentsModal.closing(commentsButton):null;
  commentsDialog.hidden=true;panel.classList.remove('lt-comments-open');
  if(!wasOpen)return;
  restore();
  resumeAfterComments();
 };
 const commentsClose=el('button','moments-add-close','×');commentsClose.type='button';commentsClose.setAttribute('aria-label','닫기');commentsClose.onclick=dismissComments;
 const commentsNotice=el('p','moments-comments-notice');commentsNotice.setAttribute('role','status');commentsNotice.hidden=true;
 const commentsList=el('div','moments-comments-list');
 const commentsForm=el('form','community-comment-form');const commentsInput=el('textarea','');const commentsSubmit=el('button','community-mini','댓글 남기기');
 commentsInput.maxLength=1000;commentsInput.required=true;commentsInput.placeholder='이 순간에 남길 말을 적어 주세요.';commentsSubmit.type='submit';
  commentsForm.append(commentsInput,commentsSubmit);commentsInput.addEventListener('focus',()=>requireLogin?.());
  commentsDialog.append(commentsTitle,commentsClose,commentsNotice,commentsList,commentsForm);
 panel.append(commentsDialog);
 const commentsModal=modalFocus(commentsDialog,dismissComments);
 const whenOf=(value)=>{try{return when?when(value):String(value||'').slice(0,10);}catch{return '';}};
 const paintCommentsRow=(comment,{isReply=false}={})=>{
  const item=el('article','community-comment'+(isReply?' is-reply':''));const edited=comment.edited?' · 수정됨':'';
  item.append(commentHead(comment,{lead:comment.aiTester?'AI 명예회원 · ':'',tail:` · ${whenOf(comment.createdAt)}${edited}`,ownerHandle:handleOf(current())}));
  const bodyNode=el('p','',comment.body);
  item.append(bodyNode);
  // #2441: 공개 글 옆 '번역 보기'(본문 글자만 바꿔 보인다).
  attachTextTranslation({api,requireLogin,textNode:bodyNode,source:{kind:'comment',id:comment.id,shareId:current()?.shareId,text:comment.body}});
  if(comment.canDelete){
   const remove=el('button','community-link','삭제'),target=current();
   remove.type='button';
   remove.onclick=async()=>{
    remove.disabled=true;
    const answer=await api.removeComment(comment.id,{shareId:target.shareId,momentId:target.id});
    if(current()!==target)return;
    if(!answer.ok){remove.disabled=false;if(answer.code==='login_required')return;commentsNotice.textContent=answer.message||'댓글을 지우지 못했어요.';commentsNotice.hidden=false;return;}
    // 지운 부모라도 서버가 '지워진 댓글이에요' 자리 표시로 돌려준다 — 다시 읽어 그 아래 답글을 남긴다(#1846 2단계).
    await openComments();
    if(answer.canRestore&&current()===target&&commentsDialog.isConnected)showCommentUndo({host:commentsDialog,restore:()=>api.restoreComment(comment.id,{shareId:target.shareId,momentId:target.id}),onRestored:()=>openComments()});
   };
   const tools=el('div','community-comment-tools');
   tools.append(remove);item.append(tools);
  }
  return item;
 };
 const emptyComments=()=>el('p','community-muted','아직 댓글이 없어요. 첫 댓글을 남겨 보세요.');
 let commentsCache=[];
 // 답글 쓰기 칸 — 그 댓글 바로 아래에 열린다(권한·길이·횟수·로그인 안내는 보통 댓글과 같은 길).
 const paintCommentForm=(comment)=>{
  const form=el('form','community-comment-form'),input=el('textarea',''),submit=el('button','community-mini','답글 남기기');
  input.maxLength=1000;input.required=true;input.placeholder='이 댓글에 남길 답글을 적어 주세요.';submit.type='submit';
  form.append(input,submit);input.addEventListener('focus',()=>requireLogin?.());
  form.onsubmit=async event=>{
   event.preventDefault();submit.disabled=true;
   const target=commentsTarget&&current()===commentsTarget?commentsTarget:null;
   const answer=target?await api.momentComment(target.shareId,target.id,input.value,comment.id):{ok:false,status:0};
   submit.disabled=false;
   if(!answer.ok){if(answer.code==='login_required')return;commentsNotice.textContent=answer.message||'답글을 남기지 못했어요.';commentsNotice.hidden=false;return;}
   if(answer.comment&&answer.comment.body!=null){commentsCache=[...commentsCache,answer.comment];paintCommentRows(commentsCache);}
   else await openComments();
  };
  return form;
 };
 const paintCommentRows=(list)=>{
  const threads=commentThreads(list);
  const onRestore=async(comment,button)=>{const target=current();button.disabled=true;const answer=await api.restoreComment(comment.id,{shareId:target.shareId,momentId:target.id});if(answer.ok&&current()===target)await openComments();else if(!answer.ok){button.disabled=false;commentsNotice.textContent=answer.message||'댓글을 되살리지 못했어요.';commentsNotice.hidden=false;}};
  commentsList.replaceChildren(...(threads.length?threadNodes({threads,rowFor:paintCommentsRow,formFor:paintCommentForm,onRestore,requireLogin}):[emptyComments()]));
  const visibleCount=list.filter(comment=>!comment.deleted).length;
  commentsTitle.textContent=visibleCount>=3?`댓글 ${visibleCount}`:'댓글';
  momentStats.comments=visibleCount;paintCounts();
  // 상세 판 안 칩도 같은 수로 맞춘다 — 셸에서 쓴 댓글 수를 화면 쪽 반응 줄(#view)에 알린다.
  try{
   const done=current();
   const targetFrame=globalThis.document?.getElementById?.('view');
   if(done?.shareId&&done?.id&&targetFrame?.contentWindow)targetFrame.contentWindow.postMessage({type:MSG.momentStats,shareId:done.shareId,momentId:done.id,comments:momentStats.comments,hearts:momentStats.hearts,hearted:momentStats.hearted},globalThis.location.origin);
  }catch{}
 };
 async function openComments(){
  const item=current();if(!item||!item.shareId||!item.id||!api||typeof api.momentComments!=='function')return;
  // 쓰다 만 글은 그 순간에만 남긴다 — 다른 순간의 창을 열면 비운다(남은 글이 다음 순간에 달리던 일).
  const key=momentItemKey(item);
  if(commentsInput.dataset.ltDraftFor!==key){commentsInput.value='';commentsInput.dataset.ltDraftFor=key;}
  commentsTarget=item;
  const wasHidden=commentsDialog.hidden;
  commentsDialog.hidden=false;panel.classList.add('lt-comments-open');if(wasHidden)historyLayers?.open('moment-comments',closeComments);commentsNotice.hidden=true;
  if(wasHidden)commentsModal.opened(commentsClose);
  commentsTitle.textContent='댓글';
  commentsList.replaceChildren(el('p','community-muted','댓글을 불러오는 중…'));
  const answer=await api.momentComments(item.shareId,item.id,{includeDeleted:true});
  if(current()!==item){dismissComments();return;} // 넘겨 뒤 늦게 온 응답은 버린다
  if(!answer.ok){
   commentsNotice.textContent=(answer&&answer.message)||(answer.status===401?'로그인하면 댓글을 남길 수 있어요.':'댓글을 불러오지 못했어요.');
   commentsNotice.hidden=false;
   if(answer.status===401)memberLogin?.();
   commentsList.replaceChildren();
   return;
  }
  const list=Array.isArray(answer.comments)?answer.comments:[];
  commentsCache=list;paintCommentRows(list);
 }
 commentsForm.onsubmit=async event=>{
  event.preventDefault();commentsSubmit.disabled=true;
  // 창을 연 그 순간에만 단다(창이 열린 동안 넘어가지 않지만, 바뀌었으면 보내지 않는다).
  const item=commentsTarget&&current()===commentsTarget?commentsTarget:null;
  const answer=item?await api.momentComment(item.shareId,item.id,commentsInput.value):{ok:false,status:0,message:''};
  commentsSubmit.disabled=false;
   if(!answer.ok){
    if(answer.code==='login_required')return;
    commentsNotice.textContent=(answer&&answer.message)||(answer&&answer.status===401?'로그인하면 댓글을 남길 수 있어요.':'댓글을 남기지 못했어요.');
    commentsNotice.hidden=false;
    if(answer.status===401)memberLogin?.();
    return;
   }
  commentsInput.value='';commentsNotice.hidden=true;
  // 서버가 돌려 준 그 댓글을 그 자리에 더한다(POST 응답 {comment}) — 다시 읽어 오는 동안 목록이 깜빡이지 않게.
  if(answer.comment&&answer.comment.body!=null){commentsCache=[...commentsCache,answer.comment];paintCommentRows(commentsCache);}
  else await openComments();
 };
 // 공유: 공개 공유가 있는 순간은 /t/<shareId> 주소가 늘 있다 — 복사할 주소가 없으면 원본 영상 주소로 돌린다.
 async function copyShare(item){
  const url=item.shareId?shareUrlFor(item.shareId,item.view||'book'):(item.url||'');
  if(!url){notify?.('복사할 주소가 없어요.');return;}
  try{
   if(globalThis.navigator?.clipboard?.writeText)await navigator.clipboard.writeText(url);
   else{const box=el('textarea');box.value=url;document.body.append(box);box.select();document.execCommand?.('copy');box.remove();}
   notify?.('주소를 복사했어요');
  }catch{notify?.(shareCopyFailure());}
 }
 return {addDialog,commentsDialog,openAddDialog,openComments,closeComments,copyShare};
}
