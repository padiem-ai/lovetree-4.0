import {refreshUnauthorized, memberRefreshAllowed, guardVisitWrite} from './api.mjs';
import {loginPromptText} from './shell/login-prompt.mjs';
import {noticeIfWriteRestricted} from './write-restricted.mjs';

export function publicOwnerHandle(owner){
  const handle=typeof owner?.handle==='string'?owner.handle.trim().toLowerCase():'';
  return /^(?:[a-z0-9][a-z0-9_]{2,19}|gardener-[0-9]{4})$/.test(handle)?handle:'';
}
export const ownerExploreUrl=handle=>'#explore?owner='+encodeURIComponent(handle);

export function createCommunityApi({fetchImpl=(...args)=>fetch(...args),requireLogin=null,isMember=null}={}){
  async function call(path,init={}){
    const blocked=guardVisitWrite(path,init);
    if(blocked)return blocked;
    const method=String(init.method||'GET').toUpperCase();
    if(!['GET','HEAD','OPTIONS'].includes(method)&&requireLogin&&isMember&&!isMember()){
      requireLogin();
      return {ok:false,status:0,code:'login_required',message:loginPromptText()};
    }
   try{const request=()=>fetchImpl(path,{...init,credentials:'same-origin',headers:{accept:'application/json',...(init.body?{'content-type':'application/json'}:{}),...(init.headers||{})}});let response=await request();if(response.status===401)response=await refreshUnauthorized({fetchImpl,request,response,canRefresh:memberRefreshAllowed});const body=await response.json().catch(()=>({}));if(!response.ok){noticeIfWriteRestricted(body?.error?.code,{path});return {ok:false,status:response.status,code:body?.error?.code||'request_failed',message:body?.error?.message||''};}return {ok:true,status:response.status,...body};}catch(error){return {ok:false,status:0,code:error?.name==='AbortError'?'timeout':'offline',message:''};}}
 const key=prefix=>prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
 const stagePath=id=>'/api/community/stages/'+encodeURIComponent(id);
 const commentPath=(id,scope)=>{
  if(!scope)return '/api/community/comments/'+encodeURIComponent(id);
  const moment=scope.momentId?'/moments/'+encodeURIComponent(scope.momentId):'';
  return '/api/community/shares/'+encodeURIComponent(scope.shareId)+moment+'/comments/'+encodeURIComponent(id);
 };
 return {
  momentStage:(shareId,momentId)=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)+'/stage'),
  sameMoment:(shareId,momentId)=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)+'/same-moment'),
  sameMomentTrees:(shareId,momentId)=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)+'/same-moment/trees'),
  popularStages:()=>call('/api/community/stages/popular'),
  stageDetail:(id,{currentShareId,cursor}={})=>{
   const query=new URLSearchParams();
   if(currentShareId)query.set('currentShareId',currentShareId);
   if(cursor)query.set('cursor',cursor);
   return call(stagePath(id)+(query.size?'?'+query:''));
  },
  voteStage:(id,enabled)=>call(stagePath(id)+'/vote',{method:enabled?'PUT':'DELETE'}),
  discover:params=>call('/api/community/shares?'+new URLSearchParams(Object.fromEntries(Object.entries(params||{}).filter(([,v])=>v!==''&&v!=null)))),
  // #2824: 사람 단위 목록 — 사람당 대표 트리 한 장(scope=follow는 로그인한 사람만).
  people:params=>call('/api/community/people?'+new URLSearchParams(Object.fromEntries(Object.entries(params||{}).filter(([,v])=>v!==''&&v!=null)))),
  // #2440 2단계: 나라별 트리 수 목록(코드·개수만 — 개인의 나라는 없다).
  regions:()=>call('/api/community/regions'),
  // #1426: callers in the owner menu and settings can use these without exposing internal ids.
  follow:handle=>call('/api/community/follows/'+encodeURIComponent(handle),{method:'PUT'}),
  unfollow:handle=>call('/api/community/follows/'+encodeURIComponent(handle),{method:'DELETE'}),
  isFollowing:handle=>call('/api/community/follows/'+encodeURIComponent(handle)),
  myFavorites:()=>call('/api/community/me/favorites'),
  myFollows:()=>call('/api/community/me/follows'),
  // #2824 D: 설정 '내 프로필' — 한마디(60자)와 대표 트리. 저장은 로그인 전용이고, 서버가 모양·공개 여부를 다시 검사한다.
  myProfile:()=>call('/api/community/me/profile'),
  saveMyProfile:body=>call('/api/community/me/profile',{method:'PUT',body:JSON.stringify(body||{})}),
  // #1865 3단계: 내 트리의 공개 주소(로그인 전용). 내 화면의 같은 순간 공감 줄이 이 주소로 묻는다.
  myPublicTrees:()=>call('/api/community/me/public-trees'),
  // #2832: 도우미 문맥용 — 소개 여부·공유 링크 없이도 공개 상태인 내 트리를 읽는다.
  assistPublicTrees:()=>call('/api/community/me/public-trees',{headers:{'x-lt-assist':'1'}}),
  socialStats:id=>call('/api/community/shares/'+encodeURIComponent(id)+'/stats'),
  favorite:(id,enabled)=>call('/api/community/shares/'+encodeURIComponent(id)+'/favorite',{method:enabled?'PUT':'DELETE'}),
  react:(id,enabled,kind)=>kind?call('/api/community/shares/'+encodeURIComponent(id)+'/reaction'+(enabled?'':'?kind='+encodeURIComponent(kind)),{method:enabled?'PUT':'DELETE',body:enabled?JSON.stringify({kind}):undefined}):call('/api/community/shares/'+encodeURIComponent(id)+'/reaction',{method:enabled?'PUT':'DELETE'}),
  // #1918 15번: 댓글은 최신 50개씩 — before 는 받은 마지막 쪽의 nextBefore 시각이다.
  comments:(id,before='',{includeDeleted=false}={})=>{const q=new URLSearchParams();if(before)q.set('before',before);if(includeDeleted)q.set('includeDeleted','1');return call('/api/community/shares/'+encodeURIComponent(id)+'/comments'+(q.size?'?'+q:''));},
  // #1846 2단계: parentId가 있으면 그 댓글의 답글이다(한 단계 — 서버가 부모를 확인한다).
  comment:(id,body,parentId)=>call('/api/community/shares/'+encodeURIComponent(id)+'/comments',{method:'POST',headers:{'idempotency-key':key('comment')},body:JSON.stringify(parentId?{body,parentId}:{body})}),
  removeComment:(id,scope)=>call(commentPath(id,scope),{method:'DELETE'}),
  restoreComment:(id,scope)=>call(commentPath(id,scope)+'/restore',{method:'POST'}),
  // #1098 2단계: 순간 단위 ♡·댓글(서버 #1136의 순간 경로) — 통계 읽기·♡ 켜기/끄기·댓글 읽기/쓰기.
  // #1356: 순간 보기 세 가지 범위. '이 트리만'은 공개 조건에 shareId만 더하고, '내 순간'은 로그인 전용이다.
  publicMoments:({shareId='',owner='',scope='',exclude='',tag='',limit=12,orientation='',region=''}={})=>{
   const query=new URLSearchParams();
   query.set('limit',String(limit));
   if(shareId)query.set('shareId',String(shareId));
   if(owner)query.set('owner',String(owner));
   if(scope==='follow')query.set('scope','follow');
   if(exclude)query.set('exclude',String(exclude));
   if(tag)query.set('tag',String(tag));
   if(orientation)query.set('orientation',String(orientation));
   if(region)query.set('region',String(region));
   return call('/api/public/moments?'+query.toString());
  },
  myMoments:({exclude='',limit=12,orientation=''}={})=>{
   const query=new URLSearchParams();
   query.set('limit',String(limit));
   if(exclude)query.set('exclude',String(exclude));
   if(orientation)query.set('orientation',String(orientation));
   return call('/api/community/me/moments?'+query.toString());
  },
  publicShare:shareId=>call('/api/public/shares/'+encodeURIComponent(shareId)),
  // #1443 개인 페이지 — 공개 아이디로 그 사람의 공개 트리·최근 공개 순간을 읽는다(로그인 없이).
  person:handle=>call('/api/public/people/'+encodeURIComponent(handle)),
  // #2504 사람 페이지 '순간 모두 보기' — 공개 순간을 12개씩 이어 받는다(cursor는 서버가 준 표식 그대로).
  personMoments:(handle,cursor='')=>call('/api/public/people/'+encodeURIComponent(handle)+'/moments'+(cursor?'?'+new URLSearchParams({cursor}):'')),
  momentStatsList:shareId=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments'),
  momentStats:(shareId,momentId)=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)),
  momentReact:(shareId,momentId,enabled)=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)+'/reaction',{method:enabled?'PUT':'DELETE',body:enabled?JSON.stringify({kind:'heart'}):undefined}),
  momentComments:(shareId,momentId,{includeDeleted=false}={})=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)+'/comments'+(includeDeleted?'?includeDeleted=1':'')),
  momentComment:(shareId,momentId,body,parentId)=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)+'/comments',{method:'POST',headers:{'idempotency-key':key('moment-comment')},body:JSON.stringify(parentId?{body,parentId}:{body})}),
  editComment:(id,body,scope)=>call(commentPath(id,scope),{method:'PATCH',body:JSON.stringify({body})}),
  // #2441: 사용자 글 AI 번역 — 켜져 있는지(읽기)와 번역 요청(로그인 필요, 누를 때만). 요청에는 글 번호·종류·대상 언어만 싣는다.
  translationStatus:()=>call('/api/text-translations/status'),
  translateText:({kind,id,shareId,lang})=>call('/api/text-translations',{method:'POST',body:JSON.stringify({source_kind:kind,source_id:id,share_id:shareId,target_lang:lang})}),
  report:(id,reason)=>call('/api/community/shares/'+encodeURIComponent(id)+'/report',{method:'POST',headers:{'idempotency-key':key('report')},body:JSON.stringify({reason})}),
  // #2351 2단계: 순간 자체 신고 — 같은 신고 표에 moment_id로 붙는다(로그인 필수, 서버가 막는다).
  reportMoment:(shareId,momentId,reason)=>call('/api/community/shares/'+encodeURIComponent(shareId)+'/moments/'+encodeURIComponent(momentId)+'/report',{method:'POST',headers:{'idempotency-key':key('moment-report')},body:JSON.stringify({reason})}), // #2351 묶음 C: reason은 옛 문자열 또는 {code,detail} 객체
  block:id=>call('/api/community/shares/'+encodeURIComponent(id)+'/block',{method:'POST'}),
  // #1918 10번: 숨긴 공개자 목록과 풀기(공개 아이디로 찾는다).
  blocks:()=>call('/api/community/me/blocks'),
  unblockOwner:handle=>call('/api/community/me/blocks/'+encodeURIComponent(handle),{method:'DELETE'}),
  // #1918 40번: 회원의 그만 보기 목록(서버 저장).
  viewerHides:()=>call('/api/community/me/viewer-hides'),
  setViewerHide:(kind,id,{title='',at}={})=>call('/api/community/me/viewer-hides/'+encodeURIComponent(kind)+'/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify({title,at})}),
  removeViewerHide:(kind,id)=>call('/api/community/me/viewer-hides/'+encodeURIComponent(kind)+'/'+encodeURIComponent(id),{method:'DELETE'}),
  clearViewerHides:()=>call('/api/community/me/viewer-hides',{method:'DELETE'}),
  // #2246: AI 회원 반응 받기 설정(서버 저장, 기본 받음).
  aiReactions:()=>call('/api/community/me/ai-reactions'),
  setAiReactions:(receiveAi)=>call('/api/community/me/ai-reactions',{method:'PUT',body:JSON.stringify({receiveAi})}),
  // #2249: 받는 범위(all=모두 받기, no_comments=댓글은 빼기). 바뀐 칸만 보낸다.
  setAiReactionScope:(scope)=>call('/api/community/me/ai-reactions',{method:'PUT',body:JSON.stringify({scope})}),
  // #1098 3단계 내 소식 — #1159에서 만든 두 읽기 경로만 쓴다(새 서버 경로 없음). 목록을 열면 서버가 읽음 표시를 남긴다.
  myNews:()=>guardVisitWrite('/api/community/my-news',{method:'POST'}) || call('/api/community/my-news'),
  myNewsUnread:()=>call('/api/community/my-news/unread-count'),
  // #2711: 서재 새 반응 배치 집계 — cutoffs는 책마다 마지막으로 본 시각(기기 저장), 서버가 전역 읽음과 늦은 쪽을 쓴다.
  myNewsTreeCounts:(cutoffs)=>call('/api/community/my-news/tree-counts',{method:'POST',body:JSON.stringify({cutoffs:cutoffs||{}})})
 };
}
