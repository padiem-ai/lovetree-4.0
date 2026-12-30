// 댓글 머리줄(작성자 표시 + 주인 칩, #1846 1단계). 주인 판단은 서버가 준 isOwner 값만 쓴다. 이름을 비교하지 않는다.
import {t} from './i18n/index.mjs';
import {renderCommentHead} from './comment-head-view.mjs';

export function commentHead(comment,options){
 return renderCommentHead(t,comment,options);
}
