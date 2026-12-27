import {ApiError} from './errors.js';

// #3376: 댓글의 초. 비어 있으면(undefined·null) 초 없이 단 댓글이다.
// 0 이상의 유한한 수만 받는다. 디자인 11판의 number()와 같이 소수 둘째 자리까지 둔다.
export function commentSecOf(value){
 if(value==null)return null;
 if(typeof value!=='number'||!Number.isFinite(value)||value<0){
  throw new ApiError(400,'comment_sec_invalid','댓글의 초는 0 이상의 수여야 해요.');
 }
 const rounded=Math.round(value*100)/100;
 return Object.is(rounded,-0)?0:rounded;
}
