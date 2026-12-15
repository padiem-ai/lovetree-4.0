import {HANDLE_PATTERN} from './handles.js';
import {DELETED_COMMENT_SUBJECT} from './db/account-postgres.js';

// 읽는 시점의 공개 아이디만 사용한다. 없거나 조회가 실패해도 다른 계정 정보로 대체하지 않는다.
export async function loadPublicHandles(handleRepo, productId, subjectIds) {
 const ids=[...new Set(subjectIds.filter(Boolean))];
 if(!ids.length||typeof handleRepo?.handlesFor!=='function')return new Map();
 try {
  const rows=await handleRepo.handlesFor({productId,subjectIds:ids});
  return new Map(ids.flatMap(id=>{
   const handle=rows.get(id)?.handle;
   return typeof handle==='string'&&(HANDLE_PATTERN.test(handle)||/^gardener-[0-9]{4}$/.test(handle))?[[id,handle]]:[];
  }));
 } catch {return new Map();}
}

export const commentAuthorIds=rows=>rows.filter(row=>row.status!=='deleted').map(row=>row.subjectId);

// 지워진 부모는 자리만 남긴다. 권한과 AI·주인 표시는 원본 행에서 판단하되 신원은 공개 아이디만 보낸다.
export function publicComment(row,viewer,{handles,canModerate=false,ownerId=null,aiTester=row.aiTester===true,at=Date.now()}={}){
 const removed=row.status==='deleted';
 const mine=!removed&&!!viewer&&row.subjectId===viewer;
 const isOwner=!removed&&!!ownerId&&row.subjectId===ownerId;
 const edited=!removed&&!!(row.editedAt||(row.updatedAt&&row.createdAt&&String(row.updatedAt)>String(row.createdAt)));
 const authorHandle=removed?'':handles?.get(row.subjectId)||'';
 const deletedAt=Date.parse(row.updatedAt||'');
 const canRestore=removed&&Number.isFinite(deletedAt)&&at-deletedAt<=30*24*60*60*1000&&row.subjectId!==DELETED_COMMENT_SUBJECT&&!!viewer&&(row.deletedByRole==='author'?row.subjectId===viewer:(!row.deletedByRole||row.deletedByRole==='tree_owner')&&ownerId===viewer);
 return {id:row.id,parentId:row.parentId||'',deleted:removed,body:removed?'':row.body,createdAt:row.createdAt,updatedAt:row.updatedAt,...(canRestore?{canRestore:true}:{}),
  edited,mine,canDelete:!removed&&(mine||canModerate),canEdit:mine,isOwner,authorHandle,
  authorLabel:removed?'':mine?'나':authorHandle?'@'+authorHandle:'떠난 회원',...(aiTester&&!removed?{aiTester:true}:{})};
}
