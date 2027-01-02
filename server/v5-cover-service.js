// #3376 회원의 배경: 선택한 내 영상 번호와 높이만 둔다.
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { firstSaveError } from './first-save.js';
import { assertCanWrite } from './member-sanctions.js';
import { hiddenMomentIdsForTrees } from './hidden-moments.js';
import { readStoredDocument } from './workspace-service.js';
import { youtubeIdFrom } from '../public/v41/youtube-id.mjs';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
const NO_STORE={'cache-control':'no-store, max-age=0',pragma:'no-cache','x-content-type-options':'nosniff'};
const invalid=()=>new ApiError(400,'cover_invalid','배경으로 고른 영상과 자리를 확인해 주세요.');
const unavailable=()=>new ApiError(503,'cover_unavailable','아직 배경을 저장할 수 없어요.');
export function cleanCover(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['id','y'].includes(k)))throw invalid();
 if(body.id===null&&Object.keys(body).length===1)return null;
 if(typeof body.id!=='string'||! /^[A-Za-z0-9_-]{11}$/.test(body.id)||!Number.isInteger(body.y)||body.y<0||body.y>100)throw invalid();
 return {id:body.id,y:body.y};
}
export function createV5CoverService({repo,workspaceRepo,extrasRepo,communityRepo,productId}){
 const owned=async(subjectId,id)=>{
  const saved=await workspaceRepo.load({productId,subjectId});
  if(!saved)return false;
  const trees=readStoredDocument(saved.doc).state.trees.filter(t=>t.moments.some(m=>youtubeIdFrom(m.url||'')===id));
  const hidden=await hiddenMomentIdsForTrees(communityRepo,{productId,trees:trees.map(t=>({subjectId,treeId:t.id}))});
  for(const t of trees){
   const extras=await extrasRepo.get({productId,subjectId,treeId:t.id});
   if(t.moments.some(m=>youtubeIdFrom(m.url||'')===id&&!hidden.get(subjectId+'\0'+t.id)?.has(m.id)&&extras?.moments?.[m.id]?.out!==true))return true;
  }
  return false;
 };
 return {
  async read(subjectId,exportData=false){const got=await repo.read({productId,subjectId});if(got.missing)return {cover:null,available:false};return {cover:got.cover&&(exportData||await owned(subjectId,got.cover.id))?got.cover:null,available:true}},
  async save(subjectId,body){const cover=cleanCover(body);await assertCanWrite(communityRepo,{productId,subjectId,at:Date.now()});if(cover&&!await owned(subjectId,cover.id))throw invalid();const got=await repo.save({productId,subjectId,cover});if(got.missing)throw unavailable();if(got.noWorkspace)throw invalid();return {cover:got.cover,available:true}},
  async visible(subjectId,candidates,verify){
   const got=await repo.read({productId,subjectId});if(got.missing||!got.cover)return null;
   for(const c of candidates.filter(c=>c.videoId===got.cover.id)){
    try{const {share,moment}=await verify(c.item.shareId,c.id);if(share.subjectId!==subjectId||youtubeIdFrom(moment.url||'')!==got.cover.id)continue;const extras=await extrasRepo.get({productId,subjectId,treeId:share.treeId});if(extras?.moments?.[moment.id]?.out!==true)return got.cover}catch{/* 공개 자료를 확인하지 못하면 기본 배경 */}
   }
   return null;
  }
 };
}
export function createV5CoverHandler({authenticate,service,productId,rateLimiter=null,allowedOrigins=[],clientIpTrusted=false}){
 return async request=>{
  try{
   const who=parsePrincipal(await authenticate(request),productId),method=String(request.method||'GET').toUpperCase();
   const limit=method==='GET'?'v5CoverRead':'v5CoverWrite';
   if(!['GET','PUT'].includes(method))throw new ApiError(405,'method_not_allowed','이 요청은 지원하지 않아요.');
   if(method==='PUT'){const o=String(request.headers?.origin||'');if(!o||!(typeof allowedOrigins==='function'?allowedOrigins(o)===true:allowedOrigins.includes(o)))throw new ApiError(403,'origin_forbidden','허용되지 않은 요청 출처예요.')}
   await rateRequest(rateLimiter,{productId,scope:limit,subjectId:who.subjectId,clientIp:trustedClientIp(request,clientIpTrusted),...REQUEST_RATE_LIMITS[limit]});
   let body;
   if(method==='PUT'){
    if(!String(request.headers?.['content-type']||'').toLowerCase().startsWith('application/json'))throw new ApiError(415,'unsupported_media_type','JSON 요청만 사용할 수 있어요.');
    const raw=typeof request.body==='string'?request.body:String(request.body||'');if(Buffer.byteLength(raw)>512)throw new ApiError(413,'cover_too_large','배경 요청이 너무 커요.');
    try{body=JSON.parse(raw)}catch{throw invalid()}
    if(request.headers?.['x-lovetree-subject']!==who.subjectId)throw new ApiError(409,'session_moved','로그인이 바뀌었어요.');
   }
   return {status:200,headers:NO_STORE,body:{subject:who.subjectId,...(method==='GET'?await service.read(who.subjectId,request.query?.get?.('export')==='1'):await service.save(who.subjectId,body))}}
  }catch(caught){const e=firstSaveError(caught);if(e instanceof ApiError)return {status:e.status,body:{error:{code:e.code,message:e.message}},headers:retryAfterHeaders(NO_STORE,e)};console.error('[lovetree-v5-cover] request failed');return {status:500,body:{error:{code:'internal_error',message:'서버에서 처리하지 못했어요.'}},headers:NO_STORE}}
 };
}
