// 댓글 머리줄(작성자 표시 + 주인 칩, #1846 1단계). 주인 판단은 서버가 준 isOwner 값만 쓴다. 이름을 비교하지 않는다.
import {personHandle,personHash} from './person-route.mjs';
// #1443: 트리 주인이 쓴 댓글만 이미 공개된 주인 아이디(@아이디)를 개인 페이지 연결로 보인다. 다른 사람 아이디는 서버가 내려주지 않는다.
export function commentHead(comment,{lead='',tail='',ownerHandle=''}={}){
 const head=document.createElement('small');
 const owner=comment.isOwner===true&&comment.authorLabel!=='나'?personHandle(ownerHandle):'';
 if(owner){
  const link=document.createElement('a');
  link.className='comment-owner-link';
  link.href=personHash(owner);
  link.textContent='@'+owner;
  if(lead)head.append(lead);
  head.append(link);
 }else head.append(`${lead}${comment.authorLabel}`);
 if(comment.isOwner===true){
  const badge=document.createElement('span');
  badge.className='community-owner-badge';
  badge.setAttribute('role','img');
  badge.setAttribute('aria-label','트리 주인');
  badge.textContent='주인';
  head.append(' ',badge);
 }
 head.append(tail);
 return head;
}
