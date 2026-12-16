// 댓글 머리줄(작성자 표시 + 주인 칩, #1846 1단계). 주인 판단은 서버가 준 isOwner 값만 쓴다. 이름을 비교하지 않는다.
import {t} from './i18n/index.mjs';
import {personHandle,personHash} from './person-route.mjs';
// 구버전 응답에는 트리 카드의 주인 아이디를 쓰되, 새 응답의 빈 아이디는 '떠난 회원'으로 유지한다.
export function commentHead(comment,{lead='',tail='',ownerHandle=''}={}){
 const head=document.createElement('small');
 if(comment.deleted)return head;
 const hasAuthor=Object.hasOwn(comment,'authorHandle');
 const {authorLabel}=comment;
 const handle=comment.mine||authorLabel==='나'?'':personHandle(hasAuthor?comment.authorHandle:comment.isOwner?ownerHandle:'');
 if(hasAuthor&&comment.aiTester){
  const badge=document.createElement('span');
  badge.className='community-ai';badge.textContent=t('explore.commentAiMember');
  head.append(badge,' · ');
  lead='';
 }
 if(handle){
  const link=document.createElement('a');
  link.className='comment-owner-link';
  link.href=personHash(handle);
  link.textContent='@'+handle;
  if(lead)head.append(lead);
  head.append(link);
 }else{
  const label=authorLabel==='나'?t('discover.me'):authorLabel==='떠난 회원'?t('explore.commentFormerMember'):authorLabel;
  head.append(`${lead}${label}`);
 }
 if(comment.isOwner===true){
  const badge=document.createElement('span');
  badge.className='community-owner-badge';
  badge.setAttribute('role','img');
  badge.setAttribute('aria-label',t('explore.commentTreeOwnerAria'));
  badge.textContent=t('explore.commentTreeOwner');
  head.append(' ',badge);
 }
 head.append(tail);
 return head;
}
