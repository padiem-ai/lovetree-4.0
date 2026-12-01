import {ApiError} from './errors.js';

// #1846 2단계 — 답글 부모 판정은 트리 댓글과 순간 댓글이 이 한 벌을 쓴다.
// 부모가 될 수 있는 것은 같은 대상(같은 트리 또는 같은 순간)의, 아직 보이는, 일반 댓글뿐이다.
// · 지워진·숨긴 부모에는 답글을 달 수 없다(화면은 지워진 부모를 '지워진 댓글이에요'로만 보여 준다).
// · 답글은 한 단계만이라 부모가 이미 답글이면 거절한다.
const ITEM_ID=/^[A-Za-z0-9_-]{1,80}$/;

export async function replyParentComment(communityRepo,productId,parentId,scope){
 const id=typeof parentId==='string'?parentId.trim():'';
 if(!id)return null;
 if(!ITEM_ID.test(id))throw new ApiError(404,'comment_not_found','답글을 달 댓글을 찾을 수 없어요.');
 const parent=await communityRepo.getComment({productId,commentId:id});
 if(!parent||parent.status!=='visible'||parent.shareId!==scope.shareId
  ||(parent.targetKind||'tree')!==scope.targetKind
  ||(parent.momentId||'')!==(scope.momentId||'')){
  throw new ApiError(404,'comment_not_found','답글을 달 수 없는 댓글이에요.');
 }
 if(parent.parentId)throw new ApiError(400,'reply_depth_not_allowed','답글에는 다시 답글을 달 수 없어요.');
 return parent;
}
