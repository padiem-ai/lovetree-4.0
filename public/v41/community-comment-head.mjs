// 댓글 머리줄(작성자 표시 + 주인 칩, #1846 1단계). 주인 판단은 서버가 준 isOwner 값만 쓴다. 이름을 비교하지 않는다.
export function commentHead(comment,{lead='',tail=''}={}){
 const head=document.createElement('small');
 head.append(`${lead}${comment.authorLabel}`);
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
