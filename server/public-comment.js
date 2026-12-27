import {HANDLE_PATTERN,characterOf} from './handles.js';
import {DELETED_COMMENT_SUBJECT} from './db/account-postgres.js';

// #3213: 별명과 같은 물음에서 함께 읽은 캐릭터. 별명 묶음(Map)마다 따로 둔다: 별명이 없는 회원의 캐릭터는 없다.
const FACES=new WeakMap();
export const publicFace=(handles,subjectId)=>{const id=handles&&FACES.get(handles)?.get(subjectId);return id?{characterId:id}:{};};
// 별명 → 캐릭터 한 벌(별명만 줄지어 내보내는 응답에 곁들인다). 고른 사람이 없으면 빈 것이다.
export const publicFaces=(handles,subjectIds)=>{const out={};for(const id of subjectIds){const face=handles&&FACES.get(handles)?.get(id),handle=handles?.get(id);if(face&&handle)out[handle]=face;}return out;};

// 읽는 시점의 공개 아이디만 사용한다. 없거나 조회가 실패해도 다른 계정 정보로 대체하지 않는다.
export async function loadPublicHandles(handleRepo, productId, subjectIds) {
 const ids=[...new Set(subjectIds.filter(Boolean))];
 if(!ids.length||typeof handleRepo?.handlesFor!=='function')return new Map();
 try {
  const rows=await handleRepo.handlesFor({productId,subjectIds:ids});
  const faces=new Map(),out=new Map(ids.flatMap(id=>{
   const handle=rows.get(id)?.handle,ok=typeof handle==='string'&&(HANDLE_PATTERN.test(handle)||/^gardener-[0-9]{4}$/.test(handle)),face=ok&&characterOf(rows.get(id)?.characterId);
   if(face)faces.set(id,face);
   return ok?[[id,handle]]:[];
  }));
  FACES.set(out,faces);
  return out;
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
 return {id:row.id,parentId:row.parentId||'',deleted:removed,body:removed?'':row.body,sec:removed?null:row.sec==null?null:Number(row.sec),createdAt:row.createdAt,updatedAt:row.updatedAt,...(canRestore?{canRestore:true}:{}),
  edited,mine,canDelete:!removed&&(mine||canModerate),canEdit:mine,isOwner,authorHandle,...(authorHandle&&publicFace(handles,row.subjectId).characterId?{authorCharacterId:publicFace(handles,row.subjectId).characterId}:{}),
  authorLabel:removed?'':mine?'나':authorHandle?'@'+authorHandle:'떠난 회원',...(aiTester&&!removed?{aiTester:true}:{})};
}
