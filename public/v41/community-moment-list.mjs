// #1098 2단계: 공개 트리 판의 순간 목록 — 판 위쪽(한 줄 정보·단추)은 트리 숫자(1단계)를 그대로 두고,
// 이 목록의 순간 카드는 그 순간의 ♡ 수·댓글 수를 보인다. ♡ 누르기·댓글 쓰기는 순간 단위 API(서버 #1136)로 간다.
// · 순간 반응은 ♡ 하나다(다른 종은 트리 반응의 일 — 순간과 섞지 않는다).
// · 공개 숫자 규칙(#824 결정 7)을 그대로 — 3 미만 숫자는 보이지 않는다. 시험 계정 몫은 서버가 이미 뺀다.
// · AI 명예회원 댓글은 트리 작성자 표시와 같은 방식으로 작성자 이름 옆 'AI 명예회원' 머리말로 구분한다 — ♡ 단추에는 수만 둔다.
// · 쓸 수 없을 때(비공개·로그아웃·횟수 제한)는 안내를 보여 주고 화면이 깨지지 않게 한다 —
//   로그아웃(401)에는 트리 댓글과 같은 t('explore.loginNewWindow') 안내를 곁들인다.
// · 응답 모양이 다르면(예전 모의 응답 등) 조용히 숨는다 — 판의 나머지 검사(겹침·넘침)를 흔들지 않게.
import {t} from './i18n/index.mjs';
import {memberLoginUrl} from './member-entry.mjs';
import {commentHead} from './community-comment-head.mjs';
// #1846 2단계: 답글(한 단계) 묶음·접기·쓰기 칸은 트리 댓글·쇼츠 댓글과 같은 한 벌을 쓴다.
import {commentErrorMessage,commentThreads,threadNodes} from './community-comment-thread.mjs';
import {attachTextTranslation} from './text-translation.mjs';
import {showCommentUndo} from './comment-undo.mjs';
import {readTheme} from './header-state.mjs';
import {MSG} from './frame-messages.mjs';

const IMPORT_LABELS={bookmark:t('explore.importedBookmark'),backup:t('explore.importedBackup')};
const importLabel=value=>IMPORT_LABELS[value]||'';
const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node;};

const loginHref=()=>{try{return memberLoginUrl(readTheme(typeof globalThis!=='undefined'?globalThis.localStorage:null));}catch{return '';}}; 
// 서버 응답 안내를 그대로 보여 주되, 빈 안내(네트워크 끊김 등)에는 기본 문구로 대신해 화면이 텅 비지 않게 한다.
const serverMessage=(answer,fallback)=>answer?.code==='login_required'?'':(answer&&answer.message)||(answer&&answer.status===401?t('explore.loginGeneric'):fallback);
const commentMessage=(answer,key)=>answer?.code==='login_required'?'':commentErrorMessage(answer,t(answer?.status===401?'explore.loginGeneric':key));
function authNotice(){const notice=el('p','community-auth-notice community-muted',t('explore.commentLoginRetained'));const login=el('a','community-link',t('explore.loginNewWindow'));login.href=loginHref();login.target='_blank';login.rel='noopener noreferrer';notice.append(login);return notice;}

export function mountMomentList({section,host,api,shareId,when,countLabel,selectedMoments=null,requireLogin=null,ownerHandle='',openMomentId=''}){
 if(!section||!host||!api||typeof api.publicShare!=='function'||!shareId)return;
 const token={current:0};
 // #1443: 주인이 쓴 댓글의 @아이디 연결 — 판을 연 곳이 아는 주인 아이디, 없으면 공개 공유 읽기의 주인 아이디.
 let shareOwner=ownerHandle;
 async function load(){
  const my=++token.current;
  const treeRequest=selectedMoments?{ok:true,tree:{moments:selectedMoments}}:api.publicShare(shareId);
  const singleId=selectedMoments?.length===1?selectedMoments[0]?.id:null;
  let statsRequest;
  if(singleId)statsRequest=api.momentStats?.(shareId,singleId);
  else if(selectedMoments?.length!==0)statsRequest=api.momentStatsList?.(shareId);
  const [answer,statsAnswer]=await Promise.all([treeRequest,statsRequest]);
  if(my!==token.current||!host.isConnected)return;
  if(!shareOwner&&answer?.share?.owner?.handle)shareOwner=answer.share.owner.handle;
  const tree=answer&&answer.ok?answer.tree:null;
  const moments=tree&&Array.isArray(tree.moments)?tree.moments.filter(m=>m&&m.id):[];
  if(!moments.length){
   if(answer&&answer.ok===false&&answer.message){host.replaceChildren(el('p','community-muted',answer.message));section.hidden=false;}
   return; // 모양이 다른 응답(모의 응답 등)은 조용히 숨긴다
  }
  const statsById=new Map();
  if(statsAnswer?.ok){
   if(singleId)statsById.set(singleId,statsAnswer);
   else if(Array.isArray(statsAnswer.stats))for(const stats of statsAnswer.stats)statsById.set(stats.momentId,stats);
  }
  paint(moments.map(moment=>({moment,stats:statsById.get(moment.id)})));
  section.hidden=false;
  // #1929: 주인이 내 소식의 댓글 줄로 들어오면 그 순간의 댓글 묶음을 바로 펴 둔다(읽으려고 한 번 더 누르지 않게).
  const target=openMomentId?[...host.querySelectorAll('.community-moment')].find(node=>node.dataset.momentId===openMomentId):null;
  const toggle=target?.querySelector('.community-moment-comments-toggle');
  if(toggle){await toggle.onclick?.();target.scrollIntoView?.({block:'nearest'});}
 }
 function paint(rows){
  host.replaceChildren(...rows.map(({moment,stats})=>row(moment,stats)));
 }
 // 한 순간 카드 — 제목·날짜 + ♡ 단추(그 순간 수) + 댓글 단추(그 순간 수) + 눌렀을 때 댓글 묶음.
 function row(moment,stats){
  const state={hearts:Number(stats&&Number.isFinite(stats.hearts)?stats.hearts:0),aiHearts:Number(stats&&Number.isFinite(stats.aiHearts)?stats.aiHearts:0),comments:Number(stats&&Number.isFinite(stats.comments)?stats.comments:0),hearted:!!(stats&&stats.hearted),loaded:!!stats};
  const article=el('article','community-moment');article.dataset.momentId=moment.id;
  const head=el('div','community-moment-head');
  head.append(el('span','community-moment-title',moment.title||t('explore.untitledListMoment')));
  if(moment.date)head.append(el('small','community-moment-date',when(moment.date)));
  const source=importLabel(moment.importedFrom);if(source)head.append(el('span','community-moment-source',source));
  const actions=el('div','community-moment-actions');
  const heart=el('button','community-mini community-moment-heart');
  heart.type='button';heart.dataset.communityAction='moment-heart';heart.dataset.momentId=moment.id;
  heart.setAttribute('aria-pressed',String(state.hearted));
  const note=el('p','community-moment-note');note.setAttribute('role','status');note.hidden=true;
  const showNote=(text,withLogin)=>{note.textContent=text;if(withLogin)note.append(authNotice());note.hidden=false;};
  const paintHeart=()=>{heart.textContent='';
   heart.append(el('span','community-moment-heart-glyph',state.hearted?'♥':'♡'));
   // 공개 숫자 규칙(#824 결정 7) — 3 이상일 때만 숫자를 남긴다(라벨이 아니라 수만: 아이콘과 겹치지 않게).
   const count=state.loaded&&state.hearts>=3?String(state.hearts):'';
   if(count)heart.append(el('span','community-moment-count',count));
   heart.setAttribute('aria-pressed',String(state.hearted));};
  paintHeart();
  heart.onclick=async()=>{
   // #2925: 누르자마자 눌림·수·하트를 바꾸고, 서버가 실패하면 원래대로 되돌린다.
   const prev={hearted:state.hearted,hearts:state.hearts,aiHearts:state.aiHearts};
   const enabled=heart.getAttribute('aria-pressed')!=='true';
   state.hearted=enabled;
   state.hearts=Math.max(0,prev.hearts+(enabled?1:-1));
   paintHeart();
   let answer;
   try{answer=await api.momentReact(shareId,moment.id,enabled);}catch{answer={ok:false,status:0,code:'offline',message:''};}
   if(answer.code==='login_required'||!answer.ok||!Number.isFinite(answer.hearts)){
    state.hearted=prev.hearted;state.hearts=prev.hearts;state.aiHearts=prev.aiHearts;paintHeart();
    if(answer.code!=='login_required')showNote(serverMessage(answer,t('explore.reactFailed')),answer.status===401);
    return;
   }
   state.hearts=Number(answer.hearts);state.aiHearts=Number.isFinite(answer.aiHearts)?Number(answer.aiHearts):0;state.hearted=!!answer.hearted;paintHeart();notifyStats();note.hidden=true;
  };
  const toggle=el('button','community-mini community-moment-comments-toggle');
  toggle.type='button';toggle.dataset.communityAction='moment-comments';toggle.dataset.momentId=moment.id;
  const paintToggle=(expanded)=>{toggle.textContent='';toggle.append(el('span','community-moment-comments-label',countLabel(t('explore.comments'),state.comments)));toggle.setAttribute('aria-expanded',String(expanded));};
  // 셸에서 쓴 댓글·반응 수를 상세 판 칩에 알린다 — 화면 쪽 반응 줄(#view)이 낡은 수를 보이지 않게.
  const notifyStats=()=>{try{const f=globalThis.document?.getElementById?.('view');if(f?.contentWindow)f.contentWindow.postMessage({type:MSG.momentStats,shareId,momentId:moment.id,comments:state.comments,hearts:state.hearts,hearted:state.hearted},globalThis.location.origin);}catch{}};
  paintToggle(false);
  const box=el('div','community-moment-comments');box.hidden=true;
  const commentHost=el('div','community-comment-host');
  let commentRows=[];
  // 댓글 한 줄 — 답글도 같은 모양이고, '답글' 단추는 부모 댓글에만 붙는다(한 단계).
  const commentRowFor=(comment,{isReply=false}={})=>{
   const item=el('article','community-comment'+(isReply?' is-reply':''));
   const edited=comment.edited?t('explore.editedSuffix'):'';
   item.append(commentHead(comment,{lead:comment.aiTester?t('explore.aiMemberLead'):'',tail:` · ${when(comment.createdAt)}${edited}`,ownerHandle:shareOwner}));
   const bodyNode=el('p','',comment.body);
   item.append(bodyNode);
   // #2441: 공개 글 옆 '번역 보기'(본문 글자만 바꿔 보인다).
   attachTextTranslation({api,requireLogin,textNode:bodyNode,source:{kind:'comment',id:comment.id,shareId,text:comment.body}});
   if(comment.canDelete){
    // #1929: 트리 댓글과 같은 단추 줄(.community-comment-tools) 안에 둔다 — 줄 밖에 두면 삭제만 가로로 늘어난다.
    const tools=el('div','community-comment-tools');
    const remove=el('button','community-link',t('explore.deleteComment'));
    remove.type='button';
    remove.onclick=async()=>{
     remove.disabled=true;
     const answer=await api.removeComment(comment.id,{shareId,momentId:moment.id});
      if(!answer.ok){remove.disabled=false;if(answer.code!=='login_required')showNote(commentMessage(answer,'explore.commentDeleteFailed'),answer.status===401);return;}
     // 지운 부모라도 서버가 '지워진 댓글이에요' 자리 표시로 돌려준다 — 화면에서 행만 지우지 않고 다시 읽는다(#1846 2단계).
     await reloadComments();
     if(answer.canRestore&&box.isConnected)showCommentUndo({host:box,restore:()=>api.restoreComment(comment.id,{shareId,momentId:moment.id}),onRestored:()=>reloadComments()});
    };
    tools.append(remove);
    item.append(tools);
   }
   return item;
  };
  // 답글 쓰기 칸 — 그 댓글 바로 아래에 열린다(권한·길이·횟수·로그인 안내는 보통 댓글과 같은 길).
  const commentFormFor=(comment)=>{
   const write=el('form','community-comment-form'),input=el('textarea',''),submit=el('button','community-mini',t('explore.replySubmit'));
   input.maxLength=1000;input.required=true;input.placeholder=t('explore.replyPlaceholder');input.setAttribute('aria-label',t('explore.replyInputAria'));submit.type='submit';
   write.append(input,submit);input.addEventListener('focus',()=>requireLogin?.());
   write.onsubmit=async event=>{
    event.preventDefault();submit.disabled=true;
    const answer=await api.momentComment(shareId,moment.id,input.value,comment.id);
    submit.disabled=false;
    if(!answer.ok){if(answer.code==='login_required')return;showNote(commentMessage(answer,'explore.replyFailed'),answer.status===401);return;}
    if(answer.comment&&answer.comment.body!=null){commentRows=[...commentRows,answer.comment];paintComments(commentRows);state.comments=commentRows.filter(comment=>!comment.deleted).length;paintToggle(true);notifyStats();}
   };
   return write;
  };
  const paintComments=(list)=>{
   const threads=commentThreads(list);
   const onRestore=async(comment,button)=>{button.disabled=true;const answer=await api.restoreComment(comment.id,{shareId,momentId:moment.id});if(answer.ok)await reloadComments();else{button.disabled=false;showNote(commentMessage(answer,'explore.commentRestoreFailed'),answer.status===401);}};
   commentHost.replaceChildren(...(threads.length?threadNodes({threads,rowFor:commentRowFor,formFor:commentFormFor,onRestore,requireLogin}):[el('p','community-muted',t('explore.commentEmpty'))]));
  };
  // 삭제·답글 뒤에는 서버 목록을 다시 읽는다 — 지운 부모는 자리 표시로 오고 그 아래 답글이 남는다.
  const reloadComments=async()=>{
   const answer=await api.momentComments(shareId,moment.id,{includeDeleted:true});
   if(!answer.ok||!Array.isArray(answer.comments)){showNote(commentMessage(answer,'explore.commentsFailed'),answer.status===401);return false;}
   commentRows=answer.comments;paintComments(commentRows);state.comments=commentRows.filter(comment=>!comment.deleted).length;paintToggle(!box.hidden);notifyStats();box.dataset.loaded='1';return true;
  };
  const write=el('form','community-comment-form');const input=el('textarea','');const submit=el('button','community-mini',t('explore.momentCommentSubmit'));
  input.maxLength=1000;input.required=true;input.placeholder=t('explore.momentCommentPlaceholder');input.setAttribute('aria-label',t('explore.momentCommentInputAria'));submit.type='submit';
  write.append(input,submit);input.addEventListener('focus',()=>requireLogin?.());
  box.append(commentHost,write); // 댓글 그릇과 쓰기 칸을 펼침 묶음 안에 붙인다 — 이 줄이 없으면 토글이 열려도 목록이 빈 채로 남는다
  write.onsubmit=async event=>{
   event.preventDefault();submit.disabled=true;
   const answer=await api.momentComment(shareId,moment.id,input.value);
   submit.disabled=false;
   if(!answer.ok){
    if(answer.code==='login_required')return;
    note.textContent=commentMessage(answer,'explore.commentPostFailed');
    if(answer.status===401)note.append(authNotice());
    note.hidden=false;return;
   }
   input.value='';note.hidden=true;
   // 서버가 돌려 준 그 댓글을 그 자리에 더한다(POST 응답 {comment}) — 트리 댓글 묶음과는 섞이지 않는다.
   if(answer.comment&&answer.comment.body!=null){commentRows=[...commentRows,answer.comment];paintComments(commentRows);state.comments=commentRows.filter(comment=>!comment.deleted).length;paintToggle(!box.hidden);notifyStats();}
  };
  toggle.onclick=async()=>{
   const open=box.hidden;
   if(open&&!box.dataset.loaded){if(!await reloadComments())return;}
   box.hidden=!open;paintToggle(!box.hidden);
  };
  actions.append(heart,toggle);
  article.append(head,actions,note,box);
  return article;
 }
 void load();
 return {load};
}
