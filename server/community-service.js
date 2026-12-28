import {createReportNotifier} from './ops-notify.js';
import {DELETED_COMMENT_SUBJECT} from './db/account-postgres.js';
import { logServerError } from './error-log.js';
import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {ApiError} from './errors.js';
import {assertViewerAllowed, shareBlockUnavailable} from './public-share-access.js';
import {readShareIds} from './share-batch.js';
import {parsePrincipal} from './principal.js';
import {createRateLimiter,retryAfterHeaders,rateRequest,trustedClientIp,REQUEST_RATE_LIMITS} from './rate-limit.js';
import {projectSharedTree,projectSharedTreeFromScan} from './share-service.js';
import {projectPublicStats,PUBLIC_REACTION_KINDS,loadAutoTagsForMoments} from './public-projection.js';
import {readStoredDocument} from './workspace-service.js';
import {artistTagsOf,createOpenTrees,publicEntry,publicTreeKey,searchField,searchLow} from './public-trees.js';
import {createTogether,createTurns} from './together.js';
import {HANDLE_PATTERN,RESERVED_HANDLES,characterField,characterOf,normalizeHandle} from './handles.js';
import {refreshStageIndex} from './stage-index-refresh.js';
import {sameMomentResult,sameMomentTrees} from './same-moment-service.js';
import {createPersonFans} from './person-fans.js';
import {personTest} from './person-names.js';
import {createSocialAccess} from './social-access.js';
import {isHiddenShare} from './hidden-share.js';
import {hiddenMomentIds,hiddenMomentIdsForTrees} from './hidden-moments.js';
import {SANCTION_KINDS,SANCTION_DEFAULT_DAYS,APPEAL_BODY_MAX,ADMIN_READ_KEY_HEADER,PUBLIC_HIDDEN_KINDS,assertCanWrite,assertNotWeaker,currentSanctionOf,effectiveSanction,emailHashOf} from './member-sanctions.js';
import {FOLLOW_DAILY_LIMIT,FOLLOW_LIMIT} from './db/follows-postgres.js';
import {publicFollowers} from './public-followers.js';
import {PEOPLE_PAGE,PEOPLE_PAGE_MAX,groupPeople,mixPeople,ownerRunPage} from './people-mix.js';
import {PROFILE_WRITE_LIMIT,publicBio,readBio,readRepresentativeTreeId} from './people-profile.js';
import {ROLE_TESTER,ROLE_UNKNOWN,ROLE_AI_CUSTOMER,isAiTesterRole,aiTesterFor} from './admin-roles.js';
import {koreaDay,koreaWeek} from './rank-spans.js';
import {commentAuthorIds,loadPublicHandles,publicComment} from './public-comment.js';
import {commentSecOf} from './comment-sec.js';
import {buildDiscoverSummary,DISCOVER_SHELF_LIMIT,DISCOVER_VIEWS,discoverCardFields,discoverGroupLists,discoverPreview,discoverViewFields} from './discover-card.js';
import {replyParentComment} from './comment-reply.js';
import {assertAiReviewTarget} from './ai-auto-moderation.js';
import {reportTargetKind} from './report-target-kind.js';
import {postKindOf,postPrefixOf,postStoreOf} from './post-kinds.js';
import {storyPages} from './story-pages.js';
import {createAiReactionGuard,createAiReactionSettingsReader,isAiReactionScope} from './ai-reaction-settings.js';
// 꼬리표 판정은 화면과 같은 한 벌 — 서버에 규칙을 복사하지 않는다(#627 3단계 '다른 팬 보기').
import {parseTag, tagKey} from '../public/v41/tags.mjs';
import {groupableAutoTags, cleanAutoTags} from '../public/v41/video-auto-tags.mjs';
import {isVerticalMoment,youtubeIdFrom,youtubeStageThumbUrl} from '../public/v41/youtube-id.mjs';
import {normalizeCountry} from '../public/v41/domain.mjs';
import {createYoutubeThumbSizeClient} from './youtube-oembed.js';
import {safePublicThumbnail} from '../public/v41/public-thumbnail.mjs';
import {orderTreeMoments} from '../public/v41/community-moments-order.mjs';
import {groupFanScenes,momentStartSeconds} from './scene-fan-picks.js';

export const REACTION_KINDS=PUBLIC_REACTION_KINDS;
function sharedTreeFrom(doc,share,hidden=null,autoTags=null){
 return projectSharedTree(doc,share.treeId,share.shareId,hidden??null,autoTags??null,share?.mode==='video').tree;
}
function preferListedShare(seen,row){
 if(!seen)return true;
 const seenVideo=seen.mode==='video',rowVideo=row.mode==='video';
 if(seenVideo!==rowVideo)return !rowVideo;
 if((seen.withMemo===true)!==(row.withMemo===true))return row.withMemo!==true;      // #3192: 메모를 담은 링크는 대표 주소로 고르지 않는다
 return String(row.createdAt||'')>String(seen.createdAt||'');
}
const isReactionKind=value=>typeof value==='string'&&REACTION_KINDS.includes(value);

const SHARE_ID=/^[A-Za-z0-9_-]{20,64}$/;
const ITEM_ID=/^[A-Za-z0-9_-]{1,80}$/;
const IDEMPOTENCY=/^[A-Za-z0-9._:-]{8,128}$/;
const NO_STORE={'cache-control':'no-store, max-age=0',pragma:'no-cache','x-content-type-options':'nosniff'};
// '다른 팬 보기' 응답의 개수 제한(#627 3단계) — 요청 파라미터로 늘리지 않는다.
const TAG_MOMENT_LIMIT=30;
const FAN_PICKS_LIMIT=12;
// #2521 2단계 B: 추가할 만한 영상 후보 — 같은 노래 다른 무대는 #2368 상한(6) 안에서, 전체는 최대 8개.
const MORE_VIDEO_LIMIT=8;
const MORE_SONG_LIMIT=6;
// #1025 1단계 '순간' 보기 — 한 번에 내려주는 세로 순간 상한(요청으로 늘리지 않는다).
const MOMENT_FEED_LIMIT=30;
// #3063 리모네 순간 찾기 — 낱말 수·글자 수·결과 수 상한을 요청으로 늘리지 않는다.
const MOMENT_SEARCH_WORDS_MAX=8;
const MOMENT_SEARCH_WORD_CHARS=40;
const MOMENT_SEARCH_TOTAL_CHARS=160;
const MOMENT_SEARCH_RESULTS_MAX=24;
// #3063: 순위 응답 상한과 허용 기간 — 요청으로 늘리지 않는다.
const RANK_LIMIT=100;
const PUBLIC_SHARE_SCAN=400;
const RANK_SPANS={moments:new Set(['all','today','week']),trees:new Set(['today']),lovees:new Set(['today','week'])};
const rankText=(a,b)=>a<b?-1:a>b?1:0;
const rankClock=()=>typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now();
const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
// #2351 묶음 C(대표 결정 D5): 순간 신고 이유 선택지. 기존 reason 칸(500자)에 코드+설명을 함께 저장한다 —
// 모양은 'moment-report:v1:<code>' + (설명 있으면 '\n'+설명). 옛 자유 글 신고는 이 앞머리가 없어 그대로 읽힌다.
const MOMENT_REPORT_REASONS=new Set(['copyright','hate','sexual','spam','privacy','other']);
const MOMENT_REPORT_PREFIX='moment-report:v1:';
function encodeMomentReportReason(code,detail=''){
 const text=detail?MOMENT_REPORT_PREFIX+code+'\n'+detail:MOMENT_REPORT_PREFIX+code;
 return text;
}
function decodeMomentReportReason(value){
 const text=typeof value==='string'?value:'';
 if(!text.startsWith(MOMENT_REPORT_PREFIX))return null;
 const rest=text.slice(MOMENT_REPORT_PREFIX.length);
 const nl=rest.indexOf('\n');
 const code=nl<0?rest:rest.slice(0,nl);
 if(!MOMENT_REPORT_REASONS.has(code))return null;
 return {code,detail:nl<0?'':rest.slice(nl+1)};
}
// #1918 40번: 그만 보기 항목의 종류와 아이디 검사 — 기록자 아이디는 소문자, 나머지는 있는 그대로(길이만 본다).
const VIEWER_HIDE_KINDS=new Set(['tree','moment','owner','comment']);
function viewerHideKey(kind,value){
  if(!VIEWER_HIDE_KINDS.has(kind))throw new ApiError(400,'invalid_hide_kind','숨길 종류가 올바르지 않아요.');
  const key=kind==='owner'?String(value??'').trim().toLowerCase():String(value??'').trim();
  if(!key||key.length>(kind==='owner'?64:256))throw new ApiError(400,'invalid_hide_id','숨길 항목을 알 수 없어요.');
  return key;
}
// #1443 1단계 개인 페이지 — 트리 목록은 둘러보기 주인 목록(#1873)을 쪽 단위로 이어 읽고, 최근 순간은 6개만 준다.
// 개인 페이지: 첫 응답은 최근 순간 6개, '순간 모두 보기'는 12개씩 이어 받는다(3열·2열 격자에 모두 맞는 수).
const PERSON_TREE_PAGES=5,PERSON_MOMENT_LIMIT=6,PERSON_MOMENT_PAGE=12,PERSON_MOMENT_PAGE_MAX=24;
const PERSON_VIEWS=new Set(['book','board','network']);
// 없는 아이디·공개 트리 0개·차단·옛 아이디·시험 계정이 모두 같은 답이어야 한다(차단 사실을 드러내지 않는다).
const personNotFound=()=>new ApiError(404,'person_not_found','없는 페이지예요.');
const personMomentOrder=(a,b)=>b.at.localeCompare(a.at)||b.date.localeCompare(a.date)||b.id.localeCompare(a.id);
const encodePersonCursor=entry=>Buffer.from(JSON.stringify([entry.at,entry.date,entry.id]),'utf8').toString('base64url');
function decodePersonCursor(value){
 if(typeof value!=='string'||!value||value.length>240||!/^[A-Za-z0-9_-]+$/.test(value))return null;
 try{
  const row=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
  return Array.isArray(row)&&row.length===3&&row.every(part=>typeof part==='string'&&part.length<=100)?{at:row[0],date:row[1],id:row[2]}:null;
 }catch{return null;}
}
const kstDate=value=>{const at=Date.parse(String(value||''));return Number.isFinite(at)?new Date(at+9*60*60*1000).toISOString().slice(0,10):'';};
// 응답 칸은 여기 허용 목록으로만 만든다 — 카드·트리에 새 칸이 생겨도 개인 페이지로 새어 나가지 않는다.
function personTree(card,tree,lastMomentDate=''){
 return {
  shareId:card.shareId,
  title:String(tree?.title??card.title??''),
  subject:String(tree?.subject??card.subject??''),
  momentCount:tree?tree.moments.length:Number(card.momentCount)||0,
  view:PERSON_VIEWS.has(card.view)?card.view:'book',
  lastMomentDate,
  cover:{thumbnailUrl:String(card.cover?.thumbnailUrl||''),type:String(card.cover?.type||''),vertical:card.cover?.vertical===true}
 };
}
function publicMomentKind(moment){
 const raw=String(moment?.url||'').trim();
 if(!raw||!/^https?:\/\//i.test(raw))return 'text';
 let u;try{u=new URL(raw)}catch{return 'text'}
 const path=u.pathname.toLowerCase(),ext=(path.split('/').pop()||'').split('.').pop()||'',host=u.hostname.toLowerCase().replace(/^www\./,''),platform=String(moment?.platform||'').toLowerCase();
 if(platform==='tiktok'||/(^|\.)(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)$/.test(host))return 'tiktok';
 if(platform==='vimeo'||/(^|\.)vimeo\.com$/.test(host)||host==='player.vimeo.com')return 'vimeo';
 if(/^(png|jpe?g|gif|webp|avif)$/.test(ext))return 'photo';
 if(/^(mp4|webm|ogv|mov)$/.test(ext))return 'video';
 return 'link';
}
function personMoment(moment,tree,shareId){
 const videoId=youtubeIdFrom(moment.url||'');
 const row={
  shareId,
  momentId:moment.id,
  title:String(moment.title||''),
  treeTitle:String(tree.title||''),
  date:String(moment.date||''),
  thumbnail:safePublicThumbnail(moment.mediaMetadata?.thumbnail||'')||(videoId?youtubeStageThumbUrl(videoId,'mqdefault'):'')||'',
  vertical:isVerticalMoment(moment)
 };
 // #3115: 유튜브가 아닌 공개 순간은 종류와 공개 주소를 함께 내려 사람 화면에서도 깨지지 않게 보여 준다.
 if(!videoId&&moment.url){const kind=publicMomentKind(moment);if(kind!=='text'){row.kind=kind;row.url=String(moment.url);}}
 return row;
}
// 세로 순간 한 줄 모양 — 공개 목록(moments)과 내 순간(myMoments)이 같은 모양을 쓴다.
function feedMomentItem(moment,tree,shareId,aiTester,videoId,owner=null){
 return {
  ...(owner?{owner}:{}),
  id:moment.id,
  videoId,
  shareId,
  treeTitle:tree.title,
  title:moment.title,
  url:moment.url||'',
  thumbnail:safePublicThumbnail(moment.mediaMetadata?.thumbnail||'')||(videoId?youtubeStageThumbUrl(videoId,isVerticalMoment(moment)?'oardefault':'hqdefault'):'')||'',
  note:moment.note||'',
  emotion:moment.emotion||'',
  date:moment.date||'',
  keywords:Array.isArray(moment.keywords)?moment.keywords.slice(0,12):[],
  startSeconds:Number.isSafeInteger(moment.startSeconds)&&moment.startSeconds>=0?moment.startSeconds:null,
  endSeconds:Number.isSafeInteger(moment.endSeconds)&&moment.endSeconds>Number(moment.startSeconds||0)?moment.endSeconds:null,
  aiTester
 };
}
// 2단계 칩: 세로 순간에서 가수 꼬리표를 센다(순간당 한 번, 채널성 이름 제외) — discover의 같은 규칙.
function countArtists(artists,groupCounts){
 for(const [key,value] of artists){
  const rec=groupCounts.get(key);
  if(rec)rec.count+=1;else groupCounts.set(key,{value,count:1});
 }
}
const countArtistTags=(keywords,groupCounts)=>countArtists(artistTagsOf(keywords),groupCounts);
function jsonBody(request){
 if(!String(request?.headers?.['content-type']||'').toLowerCase().startsWith('application/json'))throw new ApiError(415,'unsupported_media_type','JSON 요청만 사용할 수 있어요.');
 try{return JSON.parse(typeof request.body==='string'?request.body:String(request.body||''));}
 catch{throw new ApiError(400,'invalid_json','요청 형식을 읽을 수 없어요.');}
}
function clientKey(request){const value=String(request?.headers?.['idempotency-key']||'');if(!IDEMPOTENCY.test(value))throw new ApiError(400,'idempotency_key_required','안전한 중복 방지 키가 필요해요.');return value;}
// #2440 2단계: 고른 지역의 트리 수가 이 값보다 적으면 '적은 지역'으로 보고 전 세계를 이어 붙인다(기준은 여기 한 곳).
const REGION_FEW_MIN_TREES=3;
const REGION_TOTALS_TTL_MS=30000;
// #3376: 회원의 짧은 글 신고에는 그 글과 숨김 여부를 붙인다. 운영자가 글을 보고 정한다.
async function attachPostReports(stores,productId,rows){
 return Promise.all(rows.map(async row=>{
  if(!postKindOf(row.shareId)||row.commentId||row.momentId)return row;
  const post=await postStoreOf(stores,row.shareId)?.find({productId,id:row.shareId});
  return post?{...row,hidden:!!post.hiddenAt,post:{missing:false,text:post.text,...(post.stage&&post.video?{stage:post.stage,video:post.video,gap:post.gap}:{})}}:{...row,post:{missing:true}};
 }));
}
async function attachStoryReports(repo,productId,rows){
 if(!repo||typeof repo.find!=='function')return rows;
 const out=[];
 for(const row of rows){
  if(row.targetKind!=='story'){out.push(row);continue;}
  let book=null;
  try{book=await repo.find({productId,bookId:row.shareId});}
  catch(error){
   if(error&&(error.code==='42P01'||error.code==='42703'))book=null;
   else throw error;
  }
  if(!book){out.push({...row,story:{missing:true}});continue;}
  const operatorHidden=!!book.hiddenAt;
  const moments=storyPages(book.book);
  // 누구의 이야기인지(who)는 보낸 사람이 적어 보낸 글이라 운영자도 함께 본다. 적지 않은 책에는 칸이 없다.
  const who=typeof book.book?.who==='string'?book.book.who:'';
  out.push({...row,hidden:operatorHidden,story:{missing:false,title:book.book?.title||'',...(who?{who}:{}),moments,operatorHidden}});
 }
 return out;
}
export function createCommunityService({communityRepo,shareRepo,workspaceRepo,visibilityRepo=null,productId,admin=null,accountService=null,stageIndex=null,stageVoteRepo=null,sameMomentRepo=null,now=()=>Date.now(),makeId=()=>randomUUID(),signupAtFor=null,random=Math.random,validateDocument=readStoredDocument,rateLimiter=null,handleRepo=null,discoverListing=null,followRepo=null,profileRepo=null,readVisit=null,opsNotify=null,autoModeration=null,videoAutoTagsRepo=null,aiReactionSettings=null,unlimited=null,storyBooksRepo=null,shareStateRepo=null,hasRealCustomers=false,openTrees=null,postStores=null}){
 // 속도 제한은 공용 한 벌(server/rate-limit.js)로 — 커뮤니티 창구는 1분 창을 쓴다(#1073 B-19).
 const limiter=rateLimiter||createRateLimiter({now});
 const rate=(subjectId,kind,limit=20)=>limiter.rate([productId,'community',kind,subjectId].join('\0'),limit);
 const isPublicOwnerHandle=handle=>(HANDLE_PATTERN.test(handle)||/^gardener-[0-9]{4}$/.test(handle))&&!RESERVED_HANDLES.has(handle);
 async function resolvePublicOwner(handle){
  if(!isPublicOwnerHandle(handle))return null;
  return await handleRepo?.subjectForHandle?.({productId,handle})||null;
 }
 function blockRef(blockerSubjectId,blockedSubjectId){
  return createHash('sha256').update(String(blockerSubjectId),'utf8').update('\0').update(String(blockedSubjectId),'utf8').digest('hex');
 }
 function sameRef(left,right){
  const a=Buffer.from(left),b=Buffer.from(right);
  return a.length===b.length&&timingSafeEqual(a,b);
 }
 const followTargetNotFound=()=>new ApiError(404,'follow_target_not_found','공개 아이디를 찾을 수 없어요.');
 // #3135: 내가 차단한 사람이면 차단 안내를, 나를 차단한 사람이면 없는 공개 아이디와 같은 답을 준다.
 async function followRefusal(subjectId,followeeSubjectId){
  const mine=await communityRepo.listBlockedSubjects({productId,blockerSubjectId:subjectId});
  return mine.includes(followeeSubjectId)?new ApiError(403,'follow_blocked','차단 관계에서는 팔로우할 수 없어요.'):followTargetNotFound();
 }
 async function blockedSubjectForRef(subjectId,ref){
  const ids=await communityRepo.listBlockedSubjects({productId,blockerSubjectId:subjectId});
  return ids.find(id=>sameRef(blockRef(subjectId,id),ref))||null;
 }
 // #2440 2단계: 지역 값 해석 — 'mine'(보는 사람 나라 설정)·나라 코드·전 세계(''·all·모르는 값).
 // 나라 코드는 서버에서만 필터로 쓰고 응답에는 싣지 않는다(목록은 개수와 코드만, 개인 나라는 아니다).
 async function regionCountryOf(region,viewerSubjectId){
  const raw=String(region||'').trim();
  if(raw==='mine'){
   let viewerCountry='';
   if(viewerSubjectId&&workspaceRepo){
    const stored=await workspaceRepo.load({productId,subjectId:viewerSubjectId}).catch(()=>null);
    viewerCountry=normalizeCountry(readStoredDocument(stored?.doc)?.state?.prefs?.country);
   }
   return viewerCountry?{code:viewerCountry}:{code:'',needsCountry:true};
  }
  const code=normalizeCountry(raw.toLowerCase());
  return {code};
 }
 // #2440 2단계: 나라별 공개 트리 수(서버가 센다). 짧은 캐시로 고르기 목록과 적은 지역 판정을 함께 쓴다.
 let regionTotalsCache=null;
 async function regionTotals(){
  const at=now();
  if(regionTotalsCache&&at-regionTotalsCache.at<REGION_TOTALS_TTL_MS)return regionTotalsCache.map;
  const totals=new Map();
  try{
   if(typeof discoverListing?.countByCountry==='function'){
    for(const row of await discoverListing.countByCountry({productId})){
     const code=normalizeCountry(row?.code);
     if(code)totals.set(code,Math.max(0,Number(row?.count)||0));
    }
   }else if(typeof communityRepo?.listDiscoverableSummaries==='function'){
    const entries=await communityRepo.listDiscoverableSummaries({productId,viewerSubjectId:null,limit:100000});
    for(const entry of entries||[]){
     const code=normalizeCountry(entry?.share?.ownerCountryCode);
     if(code)totals.set(code,(totals.get(code)||0)+1);
    }
   }else if(typeof communityRepo?.listDiscoverable==='function'){
    const shares=await communityRepo.listDiscoverable({productId,viewerSubjectId:null});
    for(const share of shares||[]){
     const code=normalizeCountry(share?.ownerCountryCode);
     if(code)totals.set(code,(totals.get(code)||0)+1);
    }
   }
  }catch{totals.clear();}
  regionTotalsCache={at,map:totals};
  return totals;
 }
 async function regionFewOf(code){
  if(!code)return false;
  const totals=await regionTotals();
  return (totals.get(code)||0)<REGION_FEW_MIN_TREES;
 }
 // #1071: 역할 조회 실패를 '역할 없음'과 구분한 '모름'으로 받는다. 주인당 한 번만 묻고,
 // 모름이면 공개 거름에서 닫고 기록을 한 줄 남긴다(목록·다른 팬 보기·세로 순간이 같은 규칙).
 async function listedRole(subjectId,cache=new Map()){
  if(cache.has(subjectId))return cache.get(subjectId);
  // 동시에 여러 트리를 그려도 같은 주인 조회는 한 번만 시작한다.
  const pending=(async()=>{
   let role;
   try{role=admin?await admin.roleFor({productId,subjectId},{unknownOnFailure:true}):null;}
   catch{role=ROLE_UNKNOWN;}
   if(role===ROLE_UNKNOWN)console.warn('[lovetree-community] 역할을 읽지 못해 공개 목록에서 제외');
   return role;
  })();
  cache.set(subjectId,pending);
  return pending;
 }
 const ownerIds=shares=>[...new Set(shares.map(share=>share.subjectId))];
 // 2026-11-30: 공개 응답의 주인 표시는 공개 아이디(handle) 하나뿐이다. 요청 안에서 주인별로 한 번만 읽는다.
 const faces=new WeakMap(); // 별명 묶음(cache) → Map(회원 → 캐릭터)
 async function primeHandles(subjectIds,cache){
  if(!handleRepo||typeof handleRepo.handlesFor!=='function')return;
  const ids=[...new Set((subjectIds||[]).filter(id=>typeof id==='string'&&id&&!cache.has(id)))];
  if(!ids.length)return;
  let found;
  try{found=await handleRepo.handlesFor({productId,subjectIds:ids});}catch{return;}
  for(const id of ids){
   const handle=found instanceof Map?(found.get(id)?.handle||''):'',face=handle&&characterOf(found.get(id)?.characterId);
   cache.set(id,handle);
   if(face){if(!faces.has(cache))faces.set(cache,new Map());faces.get(cache).set(id,face);}
  }
 }
 // #3213: 별명과 같은 물음에서 읽은 캐릭터. 별명을 내보내는 자리에만 나란히 싣고, 고르지 않은 회원은 칸이 없다.
 const faceOf=(subjectId,cache)=>{const id=cache&&faces.get(cache)?.get(subjectId);return id?{characterId:id}:{};};
 const ownerOf=(subjectId,cache)=>{
  const handle=cache?.get(subjectId)||'';
  return handle?{handle,...faceOf(subjectId,cache)}:null;
 };
 // 공개 후보의 계정 자료는 요청 안에서만 일괄 읽는다. 다음 요청은 최신 공개 판정을 사용한다.
 async function primeRoles(shares,cache){
  if(typeof admin?.rolesFor!=='function')return;
  const ids=ownerIds(shares).filter(id=>!cache.has(id));
  if(!ids.length)return;
  let roles;
  try{roles=await admin.rolesFor({productId,subjectIds:ids},{unknownOnFailure:true});}
  catch{return;} // 단건의 기존 오류 판정으로 돌아간다.
  for(const id of ids){
   // null은 저장소가 확인한 '역할 없음', 누락된 키는 확인 실패로 공개하지 않는다.
   const role=roles instanceof Map&&roles.has(id)?roles.get(id):ROLE_UNKNOWN;
   if(role===ROLE_UNKNOWN)console.warn('[lovetree-community] 역할을 읽지 못해 공개 목록에서 제외');
   cache.set(id,role);
  }
 }
 async function primeDocuments(shares,cache,project=stored=>stored){
  if(typeof workspaceRepo?.loadMany!=='function')return;
  const ids=ownerIds(shares).filter(id=>!cache.has(id));
  if(ids.length<2)return; // 단일 계정은 기존 단건 조회를 그대로 쓴다.
  const docs=await workspaceRepo.loadMany({productId,subjectIds:ids});
  for(const id of ids)cache.set(id,project(docs.get(id)??null));
 }
 // #2846: 공개 목록의 비싼 파생값(문서 검증·요약·미리보기)만 문서 revision과 숨김 순간·보기 옵션에 묶어 짧게 재사용한다.
 // 공개 여부·역할·차단·숨김·정지 판정은 매 요청 저장소에서 새로 읽으므로, 문서·숨김이 바뀌면 키가 달라져 바로 반영된다.
 const DISCOVER_DERIVED_TTL_MS=30_000;
 const DISCOVER_SCAN_MAX=600;
 const DISCOVER_SUMMARY_MAX=400;
 const discoverScanCache=new Map(); // productId\0subjectId\0revision -> {scan,until}
 const discoverSummaryCache=new WeakMap(); // scan -> Map(summaryKey -> {summary,until})
 const discoverDerived=new WeakMap(); // summary -> {cards,previews}
 // #3063: 순위 순간 목록과 순간 찾기도 같은 문서 판·짧은 보관을 따른다. 저장하는 것은 공개 투영의 순간 칸뿐이고,
 // 보는 사람에 따라 달라지는 차단·가림·역할·공개 아이디는 매 요청 새로 고른 공개 목록에서 나온다.
 const publicTreeCache=new WeakMap(); // scan -> Map(treeId\0mode\0hiddenIds -> {value,until})
 function cacheKeyOf(subjectId,revision){
  return productId+'\0'+subjectId+'\0'+Number(revision);
 }
 function scanCacheGet(subjectId,revision){
  if(revision===undefined||revision===null||!Number.isFinite(Number(revision)))return null;
  const key=cacheKeyOf(subjectId,revision);
  const hit=discoverScanCache.get(key);
  if(!hit)return null;
  if(now()>=hit.until){discoverScanCache.delete(key);return null;}
  return hit;
 }
 function scanCacheSet(subjectId,revision,scan){
  if(revision===undefined||revision===null||!Number.isFinite(Number(revision)))return;
  const key=cacheKeyOf(subjectId,revision);
  if(discoverScanCache.size>=DISCOVER_SCAN_MAX)discoverScanCache.delete(discoverScanCache.keys().next().value);
  discoverScanCache.set(key,{scan,until:now()+DISCOVER_DERIVED_TTL_MS});
 }
 function scanForStored(subjectId,stored,revisions){
  const revision=stored?.revision;
  if(revisions&&revision!==undefined&&revision!==null)revisions.set(subjectId,revision);
  if(!stored)return null;
  const hit=scanCacheGet(subjectId,revision);
  if(hit)return hit.scan;
  const scan=validateDocument(stored.doc);
  scanCacheSet(subjectId,revision,scan);
  return scan;
 }
 async function primeDiscoverDocuments(shares,cache,revisions){
  if(typeof workspaceRepo?.loadMany!=='function')return;
  const ids=ownerIds(shares).filter(id=>!cache.has(id));
  if(ids.length<2)return; // 단일 계정은 기존 단건 조회를 그대로 쓴다.
  const docs=await workspaceRepo.loadMany({productId,subjectIds:ids});
  for(const id of ids)cache.set(id,scanForStored(id,docs.get(id)??null,revisions));
 }
 function hiddenIdsKey(share,hiddenMomentIds){
  if(!hiddenMomentIds)return '';
  const set=hiddenMomentIds instanceof Map?hiddenMomentIds.get(share.subjectId+'\0'+share.treeId)
   :typeof hiddenMomentIds.has==='function'?hiddenMomentIds:null;
  return set?[...set].map(String).sort().join('\u0001'):'';
 }
 function discoverSummaryKey(share,options){
  return [share.treeId,share.mode==='video'?'video':'memo',share.entryMomentId||'',share.view||'',options.view||'',options.includeSearch?1:0,options.deferCard?1:0,hiddenIdsKey(share,options.hiddenMomentIds)].join('\0');
 }
 function derivedOf(summary){
  let derived=discoverDerived.get(summary);
  if(!derived){derived={cards:new Map(),previews:new Map()};discoverDerived.set(summary,derived);}
  return derived;
 }
 function cardFieldsOf(summary,share,view){
  if(summary.card)return summary.card;
  const derived=derivedOf(summary),key=view||'';
  if(derived.cards.has(key))return derived.cards.get(key);
  const card=discoverCardFields(summary.tree,share,view);
  derived.cards.set(key,card);
  return card;
 }
 function previewOf(summary,view){
  const derived=derivedOf(summary);
  if(derived.previews.has(view))return derived.previews.get(view);
  const preview=discoverPreview(summary.tree,view);
  derived.previews.set(view,preview);
  return preview;
 }
 // 숨긴 순간 id는 후보 조회가 함께 내려 준 경우 그대로 쓰고, 없으면 기존 일괄 조회로 읽는다.
 async function hiddenByTreeFor(shares){
  if(shares.every(share=>Array.isArray(share.hiddenMomentIds))){
   const separator=String.fromCharCode(0);
   return new Map(shares.map(share=>[share.subjectId+separator+share.treeId,new Set(share.hiddenMomentIds)]));
  }
  return hiddenMomentIdsForTrees(communityRepo,{productId,trees:shares.map(share=>({subjectId:share.subjectId,treeId:share.treeId}))});
 }
 // #3135: 기록이 바뀐 사람만 다시 읽는다. 표식을 읽을 수 없는 저장소(시험용 메모리)는 전처럼 매번 문서를 읽는다.
 const publicTrees=openTrees||createOpenTrees({workspaceRepo,productId});
 async function publicTreesFor(shares,hiddenByTree){
  if(publicTrees)return publicTrees.read(shares,hiddenByTree);
  const docs=new Map(),revisions=new Map(),out=new Map();
  await primeDiscoverDocuments(shares,docs,revisions);
  for(const share of shares){
   let scan=docs.get(share.subjectId);
   if(scan===undefined){
    scan=scanForStored(share.subjectId,await workspaceRepo.load({productId,subjectId:share.subjectId}),revisions);
    docs.set(share.subjectId,scan);
   }
   const key=publicTreeKey(share);
   let entry=null;
   if(scan)try{entry=publicTreeFor(scan,share,hiddenByTree.get(key)||null,hiddenIdsKey(share,hiddenByTree));}catch{entry=null;} // 문서에서 사라진 트리는 건너뛴다
   out.set(key,entry);
  }
  return out;
 }
 // #3135: 공개 후보 목록과 거기에 딸린 역할 · 공개 아이디 · 트리. 같은 사람이 같은 범위를 동시에 물으면 한 번만 읽는다.
 // 보는 사람이 키에 들어가므로 차단 · 가림이 다른 사람과 섞이지 않는다. 손님끼리만 한 답을 나눠 쓴다.
 const together=createTogether(),turn=createTurns();
 const once=work=>{let result=null;return ()=>result||(result=work());};
 function publicScope({viewerSubjectId=null,treeShareId=null,treeShareIds=null,ownerSubjectId=null,followOnly=false,countryCode='',asVideo=false}={}){
  const key=JSON.stringify(['scope',viewerSubjectId,treeShareIds??treeShareId,ownerSubjectId,followOnly===true,countryCode||'',asVideo]);
  return together(key,async()=>{
   const listed=await communityRepo.listPublicTagShares({productId,viewerSubjectId,limit:PUBLIC_SHARE_SCAN,treeShareId,...(treeShareIds?{treeShareIds}:{}),ownerSubjectId,followOnly,countryCode});
   const shares=asVideo?listed.map(share=>({...share,mode:'video'})):listed,roles=new Map();
   await primeRoles(shares,roles);
   // 이 목록에 함께 탄 물음끼리, 내용까지 같은 계산은 한 번만 한다.
   const done=new Map(),same=(name,work)=>{if(!done.has(name))done.set(name,turn(work));return done.get(name);};
   return {
    shares,roles,same,
    handles:once(async()=>{const handles=new Map();await primeHandles(ownerIds(shares),handles);return handles;}),
    trees:once(async()=>publicTreesFor(shares,await hiddenByTreeFor(shares))),
    pending:once(()=>pendingOwners(ownerIds(shares)))
   };
  });
 }
 async function pendingOwners(subjectIds){
  if(!subjectIds.length)return new Set();
  if(typeof communityRepo.pendingDeletions==='function')return communityRepo.pendingDeletions({productId,subjectIds});
  const out=new Set();
  for(const subjectId of subjectIds)if(await rankOwnerPending(subjectId))out.add(subjectId);
  return out;
 }
 // #3063: 공개 순위와 순간 찾기가 함께 쓰는 공개 투영 캐시 — 문서 판(scan)마다 30초 보관한다.
 // 저장하는 것은 공개 순간의 칸과 투영 순간뿐이고, 보는 사람에 따라 달라지는 차단·가림·역할·공개 아이디는 매 요청 새로 고른다.
 function publicTreeFor(scan,share,hiddenSet,hiddenKey){
  const key=[share.treeId,share.mode==='video'?'video':'memo',hiddenKey].join('\0');
  let byKey=publicTreeCache.get(scan);
  if(byKey){
   const hit=byKey.get(key);
   if(hit){
    if(now()<hit.until)return hit.value;
    byKey.delete(key);
   }
  }
  const value=publicEntry(scan,share,hiddenSet);
  if(!byKey){byKey=new Map();publicTreeCache.set(scan,byKey);}
  if(byKey.size>=DISCOVER_SUMMARY_MAX)byKey.delete(byKey.keys().next().value);
  byKey.set(key,{value,until:now()+DISCOVER_DERIVED_TTL_MS});
  return value;
 }
 // 낱말 쪽 준비는 물음마다 한 번만 한다. 짧은 영문·숫자는 낱말 경계를 보고, 나머지는 빈칸을 뺀 글에서 찾는다.
 function searchMatcher(word){
  const w=searchLow(word),flat=w.replace(/\s+/g,'');
  if(!w)return ()=>false;
  if(!/^[a-z0-9]{1,3}$/.test(w))return field=>field.flat.includes(flat);
  const edge=new RegExp('(?:^|[^a-z0-9])'+w+'(?=$|[^a-z0-9])');
  return field=>field.flat.includes(flat)&&edge.test(searchLow(field.text));
 }
 function searchWordsOf(input){
  if(!Array.isArray(input)||input.length<1||input.length>MOMENT_SEARCH_WORDS_MAX)throw new ApiError(400,'invalid_search','찾을 낱말을 확인해 주세요.');
  const words=[],seen=new Set();let total=0;
  for(const raw of input){
   if(typeof raw!=='string')throw new ApiError(400,'invalid_search','찾을 낱말을 확인해 주세요.');
   const word=raw.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
   const flat=word.replace(/\s+/g,'');
   if(!word||!flat||word.length>MOMENT_SEARCH_WORD_CHARS)throw new ApiError(400,'invalid_search','찾을 낱말을 확인해 주세요.');
   total+=word.length;
   if(total>MOMENT_SEARCH_TOTAL_CHARS)throw new ApiError(400,'invalid_search','찾을 낱말을 확인해 주세요.');
   if(seen.has(flat))continue;
   seen.add(flat);words.push(word);
  }
  if(!words.length)throw new ApiError(400,'invalid_search','찾을 낱말을 확인해 주세요.');
  return words;
 }
 // #3063: 화면(limo-find.mjs)과 같은 느슨한 규칙 — 낱말 하나라도 맞으면 보여 주고, 많이 맞은 것 · 무거운 곳(한마디 5 · 꼬리표 5 · 제목 2 · 트리 이름 1)에서 맞은 것이 위로 온다.
 function searchFieldsMatch({note,tags,titles},tree,matchers,phrase){
  let hits=0,weight=0;
  for(const has of matchers){
   const fieldWeight=has(note)||has(tags)?5:has(titles)?2:has(tree)?1:0;
   if(fieldWeight){hits+=1;weight+=fieldWeight;}
  }
  if(phrase.length>2&&(note.flat.includes(phrase)||titles.flat.includes(phrase))){weight+=8;if(!hits)hits=1;}
  return {hits,weight};
 }
 async function runMomentSearch({words:input,viewerSubjectId=null}){
  const words=searchWordsOf(input);
  const scope=await publicScope({viewerSubjectId}),shares=await rankShares(scope,viewerSubjectId);
  if(!shares.length)return {items:[]};
  const trees=await scope.trees(),handles=await scope.handles(),roles=scope.roles;
  const hiddenTrees=new Set(),hiddenMoments=new Set(),hiddenOwners=new Set();
  if(viewerSubjectId&&typeof communityRepo.listViewerHides==='function'){
   for(const row of await communityRepo.listViewerHides({productId,subjectId:viewerSubjectId})||[]){
    if(row?.kind==='tree'&&row.id)hiddenTrees.add(String(row.id));
    else if(row?.kind==='moment'&&row.id)hiddenMoments.add(String(row.id));
    else if(row?.kind==='owner'&&row.id)hiddenOwners.add(String(row.id).toLowerCase());
   }
  }
  return scope.same(JSON.stringify(['find',words]),async()=>{
  // #3063: 화면과 같이 낱말 하나라도 맞으면 찾는다(일부만 맞아도 보여 주고 많이 맞은 것이 위로).
  const found=[],matchers=words.map(searchMatcher),phrase=words.join('').replace(/\s+/g,'');
  for(const share of shares){
   if(hiddenTrees.has(String(share.shareId)))continue;
   const handle=handles.get(share.subjectId)||'';
   if(handle&&hiddenOwners.has(handle.toLowerCase()))continue;
   const cached=trees.get(publicTreeKey(share));
   if(!cached)continue;
   const role=admin?await listedRole(share.subjectId,roles):null;
   const aiTester=isAiTesterRole(role);
   const owner=ownerOf(share.subjectId,handles),treeField=searchField(cached.treeTitle);
   for(const entry of cached.moments){
    if(!entry.videoId)continue; // 공개 순간 목록과 같이 영상 순간만 찾는다.
    if(hiddenMoments.has(String(entry.moment.id)))continue;
    const match=searchFieldsMatch(entry.find,treeField,matchers,phrase);
    if(!match.hits)continue;
    found.push({shareId:share.shareId,momentId:String(entry.moment.id),share,entry,match,aiTester,owner,treeTitle:cached.treeTitle});
   }
  }
  found.sort((a,b)=>b.match.hits-a.match.hits||b.match.weight-a.match.weight||String(a.shareId).localeCompare(String(b.shareId))||a.momentId.localeCompare(b.momentId));
  return {
   items:found.slice(0,MOMENT_SEARCH_RESULTS_MAX).map(row=>feedMomentItem(
    row.entry.moment,{title:row.treeTitle},row.shareId,row.aiTester,row.entry.videoId,row.owner
   ))
  };
  });
 }
 // 목록·집계·명예회원 표시는 같은 요청 내 역할 판정을 재사용한다.
 function hiddenOwnerLookup(roleCache=new Map()){
  if(!admin)return async()=>false;
  return async subjectId=>{
   const role=await listedRole(subjectId,roleCache);
   return role===ROLE_TESTER||role===ROLE_UNKNOWN;
  };
 }
 let totalsCache=null;
 // 이번 주의 시작(월요일 0시, KST — #824 결정 4 '주 = 월~일 KST'). KST는 UTC+9 고정이라 서머타임
 // 보정이 없다. 주 규칙은 여기 한 곳에서만 계산한다 — SQL·화면에 복제하지 않는다.
 function votingWeek(at=now()){
  return koreaWeek(at);
 }
 async function oldEnoughToVote(subjectId,at=now()){
  const signedUpAt=await signupAtFor?.({productId,subjectId});
  const age=signedUpAt ? at-new Date(signedUpAt).getTime() : NaN;
  return age >= 7*24*60*60*1000;
 }
 const tooNew=()=>new ApiError(403,'vote_too_new','가입하고 7일이 지나면 투표할 수 있어요.');
  // #1918 3번: 담기 표가 '많이 담긴 순'·'이번 주 N명'에 세지는지 — 던진 때의 가입 경과로 정한다.
  // 가입 연결이 없는 조립(기존 시험)은 센다. 무대 투표의 7일 게이트(publicStage 쪽)와는 별개다.
  const countsForRanking=async subjectId=>!signupAtFor||await oldEnoughToVote(subjectId);
 function publicStage(result){
  if(!result)throw new ApiError(404,'stage_not_found','공개 무대를 찾을 수 없어요.');
  return result;
 }
 const {activeShare,publicMoment}=createSocialAccess({shareRepo,communityRepo,workspaceRepo,visibilityRepo,productId,openTrees:publicTrees});
 // 운영자 판정 — 역할 조회는 필요한 경우에만 한다.
 // 신고 저장 뒤 운영 알림(#2039). 신고한 사람의 종류로 대상층을 정하고, 뒤에서 보낸다.
 const notifyReportSaved=createReportNotifier({opsNotify,admin,productId});
// #2246·#2249: 받는 쪽(공유 주인)이 막은 종류를 AI 고객이 남기려 하면 서버가 거절한다(화면 숨김이 아니다).
// 설정은 서비스들이 나눠 쓰는 한 벌(만료·저장 시 비우기 포함)로 읽는다.
const aiSettingsReader=aiReactionSettings||createAiReactionSettingsReader({communityRepo,productId,now});
const aiGuard=createAiReactionGuard({reader:aiSettingsReader,roleFor:async subjectId=>admin?await admin.roleFor({productId,subjectId}):null});
const assertAiReactionsAllowed=(ownerSubjectId,actorSubjectId,kind)=>aiGuard.assert(ownerSubjectId,actorSubjectId,kind);
// 이미 받은 AI 반응 중 숨길 종류(지우지 않는다) — 저장소 hideAi 인자로 내려간다.
const hideAiFor=ownerSubjectId=>aiGuard.hideFor(ownerSubjectId);
const isAdminSubject=async subjectId=>!!subjectId&&!!admin&&await admin.roleFor({productId,subjectId})==='admin';
 async function reportableTreeComment(subjectId,shareId,commentId){
  let target;
  try{
   target=await commentTarget(commentId,subjectId,{shareId,momentId:''});
  }catch(error){
   if(error instanceof ApiError&&[403,404,410].includes(error.status))throw commentMissing();
   throw error;
  }
  return visibleTreeComment(subjectId,target);
 }
 async function visibleTreeComment(subjectId,{comment,share}){
  if((comment.targetKind??'tree')!=='tree')throw commentMissing();
  // 목록과 같은 가림·차단 판정을 원댓글과 답글에 적용한다. 첫 쪽 밖의 댓글도 직접 찾는다.
  const rows=await communityRepo.listComments({productId,shareId:comment.shareId,viewerSubjectId:subjectId,
   hideAi:await hideAiFor(share.subjectId),limit:1,focus:comment});
  const visible=rows.find(row=>row.id===comment.id&&row.status==='visible');
  if(!visible||await publicAuthorHidden(visible.subjectId,share.subjectId))throw commentMissing();
  return visible;
 }
 async function commentTarget(commentId,viewer,scope) {
  if(!ITEM_ID.test(commentId))throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
  const comment=await communityRepo.getComment({productId,commentId});
  if(!comment||comment.status!=='visible'||(scope&&(scope.shareId!==comment.shareId||scope.momentId!==(comment.momentId||''))))throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
  const share=comment.targetKind==='moment'
   ? (await publicMoment(comment.shareId,comment.momentId,viewer,'comment_blocked')).share
   : await activeShare(comment.shareId,viewer,'comment_blocked');
  return {comment,share};
 }
 async function readDiscoverSummary(share,docScanCache,summaryOptions,revisions=null){
  // #1067: 같은 주인의 문서는 요청마다 한 번만 읽고 검증한다.
  if(!docScanCache.has(share.subjectId)){
   const pending=(async()=>{
    const stored=await workspaceRepo.load({productId,subjectId:share.subjectId});
    return scanForStored(share.subjectId,stored,revisions);
   })();
   docScanCache.set(share.subjectId,pending);
  }
  const scan=await docScanCache.get(share.subjectId);
  if(!scan)return null;
  const key=discoverSummaryKey(share,summaryOptions);
  let byKey=discoverSummaryCache.get(scan);
  if(byKey){
   const hit=byKey.get(key);
   if(hit){
    if(now()<hit.until)return hit.summary;
    byKey.delete(key);
   }
  }
  const summary=buildDiscoverSummary(scan,share,summaryOptions);
  if(!byKey){byKey=new Map();discoverSummaryCache.set(scan,byKey);}
  if(byKey.size>=DISCOVER_SUMMARY_MAX)byKey.delete(byKey.keys().next().value);
  byKey.set(key,{summary,until:now()+DISCOVER_DERIVED_TTL_MS});
  return summary;
 }
 const rankTimings={momentShares:0,momentHearts:0,treeVotes:0,loveeFollows:0,loveeShares:0};
 async function rankOwnerPending(subjectId){
  if(typeof communityRepo.isPendingDeletion!=='function')return false;
  const read=communityRepo.isPendingDeletion;
  const value=read.length>=2?read(productId,subjectId):await read({productId,subjectId});
  return !!(await value);
 }
 // 공개 순간 목록에 실을 순간을 고른다. ordered: 트리를 정해 물었을 때(화면과 같은 차례, 순간마다 한 장면).
 async function pickMoments({shares,trees,roles,ordered,orientation,seen,matchesTag=()=>true,selectedCountry=''}){
  const found=[],groupCounts=new Map();
  let regionShareCount=0;
  for(const share of shares){
   const listed=trees.get(publicTreeKey(share));
   if(!listed)continue;
   const role=admin?await listedRole(share.subjectId,roles):null;
   if(role===ROLE_TESTER||role===ROLE_UNKNOWN)continue;
   if(selectedCountry&&share.ownerCountryCode!==selectedCountry)continue;
   regionShareCount+=1;
   const aiTester=isAiTesterRole(role);
   // #1918 36번: '이 트리 순간만 보기'(shareId)는 화면과 같은 트리 길 순서(orderTreeMoments)로 준다 — 섞으면 묶음마다
   // 순서가 달라져 화면이 이미 본 순간 사이에 새 순간을 끼워 넣었다. 전체·주인·팔로우 범위는 그대로 무작위다.
   const byId=ordered?new Map(listed.moments.map(entry=>[entry.moment,entry])):null;
   for(const entry of byId?orderTreeMoments(listed.tree.moments).map(moment=>byId.get(moment)):listed.moments){
    const {moment,vertical,videoId}=entry;
    // 비율 고르기(#2271): portrait(기본 — 매개가 없으면 지금까지와 같이 세로만)·landscape(가로 영상만)·all(세로·가로 모두).
    // 사진·글 순간은 세 판정에서 모두 지금까지와 같이 내보내지 않는다.
    if(orientation==='portrait'?!vertical:(orientation==='landscape'?!!(videoId&&!vertical):!(vertical||videoId)))continue;
    // #2627: 트리 범위에서는 같은 영상이어도 순간마다 한 장면이다 — 중복 키를 순간 아이디로 본다. 전체·주인·팔로우 피드는 영상 기준을 그대로 둔다.
    if(ordered){
     if(seen.has(moment.id))continue;
     seen.add(moment.id);
    }else{
     const id=videoId||moment.id;
     if(seen.has(id)||seen.has(moment.id))continue;
     seen.add(id);seen.add(moment.id);
    }
    countArtists(entry.artists,groupCounts);
    if(!matchesTag(moment))continue;
    found.push({moment,videoId,share,aiTester,tree:listed.tree});
   }
  }
  const groups=[...groupCounts.values()].sort((a,b)=>b.count-a.count||String(a.value).localeCompare(String(b.value),'ko')).slice(0,6);
  return {found,groups,regionShareCount};
 }
 const publicMomentItem=(row,shareId,handles)=>({...feedMomentItem(row.moment,row.tree,shareId,row.aiTester,row.videoId,ownerOf(row.share.subjectId,handles)),createdAt:String(row.moment.createdAt||'')});
 // 공개 순위가 훑는 트리 — 공개 목록(listPublicTagShares)과 같은 조건에 탈퇴 대기·역할 거름을 더한다.
 async function rankShares(scope,viewerSubjectId){
  const pending=await scope.pending(),out=[];
  for(const share of scope.shares){
   if(viewerSubjectId&&share.subjectId===viewerSubjectId)continue;
   if(pending.has(share.subjectId))continue;
   const role=admin?await listedRole(share.subjectId,scope.roles):null;
   if(role===ROLE_TESTER||role===ROLE_UNKNOWN)continue;
   if(hasRealCustomers&&role===ROLE_AI_CUSTOMER)continue;
   out.push(share);
  }
  return out;
 }
 const rankPublicShares=async viewerSubjectId=>rankShares(await publicScope({viewerSubjectId}),viewerSubjectId);
 function rankBounds(span){
  if(span==='all')return {since:null,until:null};
  return span==='today'?koreaDay(now()):koreaWeek(now());
 }
 async function rankMoments({viewerSubjectId,span}){
  let started=rankClock();
  const scope=await publicScope({viewerSubjectId}),shares=await rankShares(scope,viewerSubjectId);
  const trees=await scope.trees(),handles=await scope.handles();
  const byShare=new Map(shares.map(share=>[share.shareId,share]));
  rankTimings.momentShares=rankClock()-started;
  started=rankClock();
  // 마음 수와 표 수는 누가 보아도 같다.
  const rows=await together('hearts\0'+span,()=>communityRepo.rankMomentHearts({productId,...rankBounds(span)}));
  rankTimings.momentHearts=rankClock()-started;
  return scope.same('hearts '+span,async()=>{
  const items=[];
  for(const row of rows){
   if(!(row.hearts>0))continue;
   const share=byShare.get(row.shareId),entry=share&&trees.get(publicTreeKey(share));
   if(!entry?.has(row.momentId))continue;
   const handle=handles.get(share.subjectId)||'';
   items.push({shareId:row.shareId,momentId:row.momentId,hearts:row.hearts,...(handle?{handle,...faceOf(share.subjectId,handles)}:{})});
  }
  items.sort((a,b)=>b.hearts-a.hearts||rankText(a.shareId,b.shareId)||rankText(a.momentId,b.momentId));
  return {items:items.slice(0,RANK_LIMIT)};
  });
 }
 async function rankTrees({viewerSubjectId,span}){
  let started=rankClock();
  const shares=await rankPublicShares(viewerSubjectId);
  const allowed=new Set(shares.map(share=>share.shareId));
  const rows=await together('votes\0'+span,()=>communityRepo.rankTreeVotes({productId,...rankBounds(span)}));
  rankTimings.treeVotes=rankClock()-started;
  const items=[];
  for(const row of rows)if(row.votes>0&&allowed.has(row.shareId))items.push({shareId:row.shareId,votes:row.votes});
  items.sort((a,b)=>b.votes-a.votes||rankText(a.shareId,b.shareId));
  return {items:items.slice(0,RANK_LIMIT)};
 }
 async function rankLovees({viewerSubjectId,span}){
  if(!viewerSubjectId){rankTimings.loveeShares=0;rankTimings.loveeFollows=0;return {items:[]};}
  let started=rankClock();
  const shares=await rankPublicShares(viewerSubjectId);
  const treesByOwner=new Map();
  for(const share of shares)treesByOwner.set(share.subjectId,(treesByOwner.get(share.subjectId)||0)+1);
  rankTimings.loveeShares=rankClock()-started;
  started=rankClock();
  const rows=await communityRepo.rankFollowCounts({productId,...rankBounds(span),viewerSubjectId});
  rankTimings.loveeFollows=rankClock()-started;
  const followersByOwner=new Map(rows.map(row=>[row.subjectId,row.followers]));
  const owners=[...treesByOwner.keys()].filter(subjectId=>(followersByOwner.get(subjectId)||0)>0);
  const handles=new Map();
  await primeHandles(owners,handles);
  const items=[];
  for(const subjectId of owners){
   const handle=handles.get(subjectId)||'';
   if(!handle)continue;
   const followers=followersByOwner.get(subjectId)||0;
   const trees=treesByOwner.get(subjectId)||0;
   if(!(followers>0)||!(trees>0))continue;
   items.push({handle,followers,trees,...faceOf(subjectId,handles)});
  }
  items.sort((a,b)=>b.followers-a.followers||b.trees-a.trees||rankText(a.handle,b.handle));
  return {items:items.slice(0,RANK_LIMIT)};
 }
 // #3213: 한 사람을 담은 다른 러비들. 누가 몇 등인지가 아니라 수의 모음(큰 것부터)만 주고, 별명은 가장 많이 담은 넷에만 붙인다.
 // 내 순간의 수는 받지 않는다. 내 것은 공개한 순간이 받은 마음과 팔로워 수만 나에게 알려 준다.
 // 마음 수와 팔로워 수는 누가 보아도 같은 전체 셈이라 1분 동안 함께 쓴다(볼 수 있는 트리인지는 물을 때마다 새로 고른다).
 const fans=createPersonFans(),counts=new Map();
 function counted(name,read){
  const had=counts.get(name),at=now();
  if(had&&at-had.at<60_000&&at>=had.at)return had.rows;
  const rows=read();counts.set(name,{at,rows});
  rows.catch(()=>{if(counts.get(name)?.rows===rows)counts.delete(name);});
  return rows;
 }
 async function rankPersonFans({viewerSubjectId,person}){
  const test=personTest(person);
  if(!test)throw new ApiError(404,'person_not_found','사람을 찾을 수 없어요.');
  const [scope,own]=await Promise.all([publicScope({viewerSubjectId}),publicScope({ownerSubjectId:viewerSubjectId})]);
  const away=new Set(scope.shares.flatMap(share=>share.viewerHiddenOwnerItems||[]).map(item=>String(item).toLowerCase()));
  const shares=(await rankShares(scope,viewerSubjectId)).filter(share=>!share.viewerHiddenTree&&!share.viewerHiddenOwner);
  const [trees,handles,mine,heartRows,followRows]=await Promise.all([scope.trees(),scope.handles(),own.trees(),
   counted('hearts',()=>communityRepo.rankMomentHearts({productId,...rankBounds('all')})),counted('follows',()=>communityRepo.rankFollowCounts({productId,...rankBounds('all')}))]);
  const hearts=new Map(heartRows.map(row=>[row.shareId+'\0'+row.momentId,row.hearts])),follows=new Map(followRows.map(row=>[row.subjectId,row.followers])),byOwner=new Map(),at=now();
  for(const share of shares){
   const handle=handles.get(share.subjectId)||'';
   if(!handle||away.has(handle.toLowerCase()))continue;
   if(!byOwner.has(share.subjectId))byOwner.set(share.subjectId,{handle,face:faceOf(share.subjectId,handles),list:[]});
   byOwner.get(share.subjectId).list.push({share,entry:trees.get(publicTreeKey(share))});
  }
  const rows=[];
  for(const [subjectId,{handle,face,list}] of byOwner){const got=fans.sum(list,person,test,hearts,at);if(got)rows.push({handle,face,...got,fans:follows.get(subjectId)||0});}
  // 둘이 모이기 전에는 수를 주지 않는다(한 사람의 수가 그대로 드러난다).
  if(rows.length<2)return {others:rows.length,rows:null,me:null,top:[]};
  const me=fans.sum(own.shares.filter(share=>share.subjectId===viewerSubjectId).map(share=>({share,entry:mine.get(publicTreeKey(share))})),person,test,hearts,at);
  return {others:rows.length,rows:Object.fromEntries(['days','grow','n','notes','likes','fans'].map(key=>[key,rows.map(row=>row[key]).filter(value=>key!=='grow'||value>0).sort((a,b)=>b-a)])),
   me:{likes:me?.likes||0,fans:follows.get(viewerSubjectId)||0},
   top:rows.sort((a,b)=>b.n-a.n||rankText(a.handle,b.handle)).slice(0,4).map(({handle,n,face})=>({handle,n,...face}))};
 }
 const memoShareIds=async subjectId=>typeof shareStateRepo?.memoShareIds==='function'?shareStateRepo.memoShareIds({productId,subjectId}):new Set();
 const service={
  rankTimings,
  // #3135: 서버가 뜨면 공개 트리를 미리 읽어 둔다. 처음 온 사람들이 함께 기다리지 않게 한다.
  async warmUp(){if(publicTrees)await (await publicScope()).trees();},
  // #3063 리모네 순간 찾기 — 공개 순간의 한마디·영상 제목·꼬리표·트리 이름에서 낱말을 찾는다.
  async searchMoments(input={}){
   return runMomentSearch(input);
  },
  // #3063: 순위 — 순간의 마음(전체·오늘·이번 주), 트리의 오늘 표, 러비의 기간별 팔로워.
  async ranks({viewerSubjectId=null,kind='moments',span='all'}={}){
   if(!Object.prototype.hasOwnProperty.call(RANK_SPANS,kind)||!RANK_SPANS[kind].has(span))throw new ApiError(400,'invalid_rank','순위 종류나 기간이 올바르지 않아요.');
   if(kind==='moments')return rankMoments({viewerSubjectId,span});
   if(kind==='trees')return rankTrees({viewerSubjectId,span});
   return rankLovees({viewerSubjectId,span});
  },
  // #3213: 5.1 기록 창 — 한 사람을 담은 러비들. 로그인한 사람이 자기 창에서만 묻는다.
  async personFans({viewerSubjectId,person}={}){return rankPersonFans({viewerSubjectId,person});},
  async momentStage({viewerSubjectId,shareId,momentId}){
   return publicStage(await stageVoteRepo.resolveMoment({productId,viewerSubjectId,shareId,momentId}));
  },
  async sameMoment({viewerSubjectId,shareId,momentId}){
   return sameMomentResult(sameMomentRepo,{productId,viewerSubjectId,shareId,momentId});
  },
  async sameMomentTrees({viewerSubjectId,shareId,momentId}){
   return sameMomentTrees(sameMomentRepo,{productId,viewerSubjectId,shareId,momentId});
  },
  // #1865 3단계(대표 결정 2026-12-03): 로그인한 주인이 자기 트리의 공개 주소를 읽는다. 내 화면은 이 주소로
  // 같은 순간 공감 숫자를 묻는다. 공개 트리(공유가 살아 있고 공개 상태이며 운영 숨김이 아닌 트리)만 준다.
  // 응답은 내 트리 id와 공개 주소뿐이다 — 제목·순간·다른 계정·나만 보기 트리는 넣지 않는다.
  // #3063: 그 주소가 영상만일 때만 mode 'video' 를 더한다. 메모 주소의 칸은 그대로다.
  async myPublicTrees(subjectId){
   const newest=new Map(),memoIds=await memoShareIds(subjectId);
   for(const listed of await shareRepo.list({productId,subjectId,activeOnly:true})){
    const row=memoIds.has(listed?.shareId)?{...listed,withMemo:true}:listed;
    if(row?.subjectId!==subjectId||row.status!=='active'||!SHARE_ID.test(String(row.shareId||''))||!ITEM_ID.test(String(row.treeId||'')))continue;
    const seen=newest.get(row.treeId);
    if(preferListedShare(seen,row))newest.set(row.treeId,row);
   }
   if(!newest.size)return {trees:[]};
   const publicIds=typeof visibilityRepo?.publicTreeIds==='function'
    ?await visibilityRepo.publicTreeIds({productId,subjectId,treeIds:[...newest.keys()]}):null;
   const trees=[];
   for(const [treeId,row] of newest){
    const open=publicIds?publicIds.has(treeId)
     :!visibilityRepo||(await visibilityRepo.get({productId,subjectId,treeId})).visibility==='public';
    if(!open||await isHiddenShare(communityRepo,{productId,shareId:row.shareId,subjectId,treeId}))continue;
    const listed={treeId,shareId:row.shareId,url:'/t/'+row.shareId};
    if(row.mode==='video')listed.mode='video';
    trees.push(listed);
   }
   return {trees};
  },
  // #2832: 도우미 문맥용 내 공개 트리 — 공개(visibility=public)면 소개(discover)나 공유 링크 유무와 무관하게 쓴다.
  // 살아 있는 공유 주소가 있으면 그 주소를, 없으면 트리 id 자체를 읽기 별칭으로 돌려준다. 비공개·숨김·남의 트리는 넣지 않는다.
  async assistPublicTrees(subjectId){
   const newest=new Map();
   let rows=[];
   try{rows=await shareRepo.list({productId,subjectId,activeOnly:true});}catch{rows=[];}
   const memoIds=await memoShareIds(subjectId);
   for(const listed of Array.isArray(rows)?rows:[]){
    const row=memoIds.has(listed?.shareId)?{...listed,withMemo:true}:listed;
    if(row?.subjectId!==subjectId||row.status!=='active'||!SHARE_ID.test(String(row.shareId||''))||!ITEM_ID.test(String(row.treeId||'')))continue;
    const seen=newest.get(row.treeId);
    if(preferListedShare(seen,row))newest.set(row.treeId,row);
   }
   let ownIds=[];
   try{
    const stored=typeof workspaceRepo?.load==='function'?await workspaceRepo.load({productId,subjectId}):null;
    const scan=stored?validateDocument(stored.doc):null;
    ownIds=(scan?.state?.trees||[]).map(tree=>tree?.id).filter(id=>typeof id==='string'&&ITEM_ID.test(id));
   }catch{ownIds=[];}
   const ids=[...new Set([...newest.keys(),...ownIds])];
   if(!ids.length)return {trees:[]};
   const publicIds=typeof visibilityRepo?.publicTreeIds==='function'
    ?await visibilityRepo.publicTreeIds({productId,subjectId,treeIds:ids}):null;
   const trees=[];
   for(const treeId of ids){
    const row=newest.get(treeId);
    const open=publicIds?publicIds.has(treeId)
     :!visibilityRepo||(await visibilityRepo.get({productId,subjectId,treeId})).visibility==='public';
    if(!open||await isHiddenShare(communityRepo,{productId,shareId:row?.shareId||treeId,subjectId,treeId}))continue;
    trees.push({treeId,shareId:row?.shareId||treeId});
   }
   return {trees};
  },
  async stageDetail({viewerSubjectId,stageId,currentShareId,afterShareId}){
   if((currentShareId&&!SHARE_ID.test(currentShareId))||(afterShareId&&!SHARE_ID.test(afterShareId))){
    throw new ApiError(400,'invalid_stage_page','공개 트리 목록의 주소를 확인해 주세요.');
   }
   return publicStage(await stageVoteRepo.detail({productId,viewerSubjectId,stageId,currentShareId,afterShareId,...votingWeek()}));
  },
  async popularStages(viewerSubjectId){
   const week=votingWeek();
   const items=await stageVoteRepo.popular({productId,viewerSubjectId,...week});
   return {weekStart:week.since,weekEndExclusive:week.until,items};
  },
  async voteStage(subjectId,stageId,enabled){
   await rate(subjectId,'stage-vote',40);
   const requestedAt=now();
   const scope={productId,stageId,...votingWeek(requestedAt)};
   if(enabled && !await oldEnoughToVote(subjectId,requestedAt)){
    // 공개 근거가 사라진 무대는 가입 시각에 관계없이 같은 404를 돌려준다.
    publicStage(await stageVoteRepo.detail({...scope,viewerSubjectId:subjectId}));
    throw tooNew();
   }
   const result=await stageVoteRepo.setVote({...scope,subjectId,enabled,votedAt:new Date(requestedAt).toISOString()});
   if(enabled)return publicStage(result);
  },
  // #3135: 사이트맵이 받는 공개 트리 번호와 고친 때. 들어가고 빠지는 조건은 둘러보기 목록의 손님 조건과 같다.
  // 감정·가수 묶음과 전체 개수는 세지 않는다. 색인 목록(discoverListing)을 쓰고, 못 쓰면 discover 의 손님 길과
  // 같은 후보 질의·역할 거름·요약 검증을 거친다.
  async sitemapShares({limit=1000,cursor=''}={}){
   const size=Math.max(1,Math.min(5000,Math.trunc(Number(limit))||1000));
   const key=typeof cursor==='string'&&cursor.length<=64&&!cursor.includes('\0')&&cursor.isWellFormed()?cursor:'';
   if(typeof discoverListing?.sitemap==='function'){
    const found=await discoverListing.sitemap({productId,limit:size,cursor:key});
    if(found)return found;
   }
   const scope={productId,viewerSubjectId:null,ownerSubjectId:null,followOnly:false,countryCode:''};
   const candidates=typeof communityRepo.listDiscoverableSummaries==='function'
    ?await communityRepo.listDiscoverableSummaries({...scope,limit:5000,sort:'latest',weekSince:null,weekUntil:null})
    :(await communityRepo.listDiscoverable({productId,viewerSubjectId:null,limit:5000,ownerSubjectId:null,followOnly:false,countryCode:''})).map(entry=>entry?.share?entry:{share:entry});
   const roleCache=new Map(),docScanCache=new Map(),revisions=new Map(),hidden=hiddenOwnerLookup(roleCache);
   const shares=candidates.map(entry=>entry?.share).filter(Boolean);
   const hiddenByTree=await hiddenByTreeFor(shares);
   const list=[];
   for(const share of shares){
    if(await hidden(share.subjectId))continue;
    const hiddenMomentIds=hiddenByTree.get(share.subjectId+String.fromCharCode(0)+share.treeId)||null;
    const summary=await readDiscoverSummary(share,docScanCache,{view:null,includeSearch:false,deferCard:true,hiddenMomentIds},revisions);
    if(!summary)continue;
    list.push({shareId:share.shareId,createdAt:String(share.createdAt||'')});
   }
   list.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.shareId.localeCompare(a.shareId));
   let rest=list;
   if(key){const at=list.findIndex(item=>item.shareId===key);rest=at<0?[]:list.slice(at+1);}
   const page=rest.slice(0,size);
   return {items:page.map(item=>({shareId:item.shareId,updatedAt:item.createdAt})),nextCursor:rest.length>size?page.at(-1).shareId:null};
  },
  // 첫 화면 둘러보기 숫자(261116 PR 2) — 공개 집계(로그인 없이 읽는다). 서버에서 1분 메모리 캐시를 두고,
  // 응답 헤더에도 cache-control: max-age=60을 실어 브라우저·중간 단계가 같은 한도로 재활용하게 한다.
  async discoverTotals(){
   const at=now();
   if(totalsCache&&at-totalsCache.at<60_000)return totalsCache.value;
   let value;
   if(typeof communityRepo.listDiscoverableSummaries==='function'){
    // 목록을 고르는 같은 함수로 센다 — 공개·소개 켬·순간 최소 수 이상·숨김·비공개 제외와
    // 시험 계정·역할 모름 거름이 첫 화면 숫자에도 그대로 적용된다.
    const rows=await communityRepo.listDiscoverableSummaries({productId,viewerSubjectId:null,limit:240});
    const roleCache=new Map();
    await primeRoles(rows.map(row=>row.share),roleCache);
    const hidden=hiddenOwnerLookup(roleCache);
    const seen=new Set();
    let trees=0,moments=0;
    for(const row of rows){
     if(await hidden(row.share.subjectId))continue;
     const key=row.share.subjectId+'|'+row.share.treeId;
     if(seen.has(key))continue;
     seen.add(key);trees+=1;
     moments+=Number(row.share.momentCount||0);
    }
    value={trees,moments};
   }else if(typeof communityRepo.discoverTotals==='function'){
    value=await communityRepo.discoverTotals({productId});
   }else value={trees:0,moments:0};
   totalsCache={at,value};
   return value;
  },
  // #2990: 이 트리가 지금 둘러보기 목록에 실제로 나오는지 — 목록(discover)과 같은 후보 조회·역할 거름·요약 검증을 그대로 쓴다.
  // 서재의 '둘러보기에 보임' 표시는 이 값이 참일 때만 그린다(소개를 켜 두어도 공개 전·순간 부족·운영 숨김·시험 계정이면 빠진다).
  async discoverListed({subjectId,treeId}={}){
   if(typeof subjectId!=='string'||!subjectId||typeof treeId!=='string'||!treeId)return false;
   // #678 후속·#1071: 목록과 같은 주인 거름(시험 계정·역할 모름)을 먼저 본다.
   if(await hiddenOwnerLookup()(subjectId))return false;
   const scope={productId,viewerSubjectId:null,limit:1000,ownerSubjectId:subjectId,followOnly:false,countryCode:''};
   const candidates=typeof communityRepo.listDiscoverableSummaries==='function'
    ? await communityRepo.listDiscoverableSummaries(scope)
    : (await communityRepo.listDiscoverable(scope)).map(share=>({share,saveCount:share.saveCount}));
   const share=candidates.find(entry=>entry?.share?.treeId===treeId)?.share;
   if(!share)return false;
   // 문서를 읽어 요약을 만들 수 있어야 목록의 카드가 된다(깨진 문서·격리 트리는 빠진다).
   const docScanCache=new Map(),revisions=new Map();
   await primeDiscoverDocuments([share],docScanCache,revisions);
   const summary=await readDiscoverSummary(share,docScanCache,{view:null,includeSearch:false,deferCard:true,hiddenMomentIds:await hiddenByTreeFor([share])},revisions);
   return !!summary;
  },
  // #3001(#1426 변경): 팔로워 수·목록은 공개 아이디만 내보낸다. 차단(양쪽)·숨김·제재·탈퇴·역할 모름은 거른다.
  // #2840: a follow appears in the followee's my-news as a follow line (public handle only) and goes away on unfollow.
  // #3001: 봇(ai_customer)은 공개 트리가 없어도 공개 아이디가 있으면 팔로우를 받는다 — 맞팔로우·알림은 만들지 않는다.
  async followHandle(subjectId,publicHandle){
   await rate(subjectId,'quiet-follow-write',20);
   if(!followRepo)throw new ApiError(503,'follow_unavailable','팔로우를 사용할 수 없어요.');
   const handle=normalizeHandle(publicHandle),followeeSubjectId=await resolvePublicOwner(handle);
   if(!followeeSubjectId)throw followTargetNotFound();
   if(followeeSubjectId===subjectId)throw new ApiError(400,'cannot_follow_self','나를 팔로우할 수 없어요.');
   if(await communityRepo.isBlocked({productId,blockerSubjectId:subjectId,blockedSubjectId:followeeSubjectId}))
    throw await followRefusal(subjectId,followeeSubjectId);
   // The same discoverability and role checks used by the public tree explorer.
   const shares=await communityRepo.listDiscoverable({productId,viewerSubjectId:subjectId,ownerSubjectId:followeeSubjectId,limit:1});
   const followeeRole=admin?await listedRole(followeeSubjectId):null;
   const bot=isAiTesterRole(followeeRole);
   const hidden=followeeRole===ROLE_TESTER||followeeRole===ROLE_UNKNOWN;
   // #2904: 이 사람이 먼저 나를 팔로우했으면(맞팔로우) 공개 트리가 없어도 팔로우를 받는다 — 새 팔로워 줄에서 온 사람과 이어질 수 있게.
   // 반대 방향이 없으면 지금처럼 공개 트리가 있는 사람만 따른다. 봇은 맞팔로우를 만들지 않는다(#3001).
   const followBack=!bot&&!shares.length&&await followRepo.isFollowing({productId,followerSubjectId:followeeSubjectId,followeeSubjectId:subjectId}).catch(()=>false);
   if((!shares.length&&!followBack&&!bot)||hidden)
    throw new ApiError(404,'follow_target_not_public','둘러볼 수 있는 공개 트리가 없어요.');
   // #2528: 팔로우 수 한도는 무제한 회원(관리자·AI 고객·베타 표시)을 건너뛴다. 쓰기 속도 제한(rate)은 모두에게 그대로다.
   const open=unlimited?await unlimited.isUnlimited(subjectId).catch(()=>false):false;
   const result=await followRepo.follow({productId,followerSubjectId:subjectId,followeeSubjectId,unlimited:open,followBack,bot});
   if(result.blocked)throw await followRefusal(subjectId,followeeSubjectId);
   if(result.limitReached)throw new ApiError(429,'follow_limit_reached',`팔로우는 ${FOLLOW_LIMIT}명까지만 할 수 있어요.`);
   // #2824 결정 6: 최근 24시간에 새로 팔로우한 수가 상한이면 내일 다시 하게 안내한다.
   if(result.dailyLimitReached)throw new ApiError(429,'follow_daily_limit_reached',`팔로우는 하루에 ${FOLLOW_DAILY_LIMIT}명까지만 할 수 있어요. 내일 다시 해 주세요.`);
   if(result.unavailable)throw new ApiError(404,'follow_target_not_public','둘러볼 수 있는 공개 트리가 없어요.');
   discoverListing?.invalidateCounts();
   return {following:true,createdAt:result.createdAt};
  },
  async unfollowHandle(subjectId,publicHandle){
   await rate(subjectId,'quiet-follow-write',20);
   if(!followRepo)throw new ApiError(503,'follow_unavailable','팔로우를 사용할 수 없어요.');
   const followeeSubjectId=await resolvePublicOwner(normalizeHandle(publicHandle));
   if(followeeSubjectId){
    await followRepo.unfollow({productId,followerSubjectId:subjectId,followeeSubjectId});
    discoverListing?.invalidateCounts();
   }
   return {following:false};
  },
  async myFollows(subjectId){
   await rate(subjectId,'quiet-follow-read',60);
   if(!followRepo)throw new ApiError(503,'follow_unavailable','팔로우를 사용할 수 없어요.');
   return {items:await followRepo.list({productId,followerSubjectId:subjectId})};
  },
  async followingHandle(subjectId,publicHandle){
   await rate(subjectId,'quiet-follow-read',60);
   if(!followRepo)throw new ApiError(503,'follow_unavailable','팔로우를 사용할 수 없어요.');
   const followeeSubjectId=await resolvePublicOwner(normalizeHandle(publicHandle));
   return {following:!!followeeSubjectId&&await followRepo.isFollowing({productId,followerSubjectId:subjectId,followeeSubjectId})};
  },
  async discover({query='',emotion='',artistGroup='',cursor='',limit=12,viewerSubjectId=null,sort='latest',ownerHandle='',followOnly=false,view=null,viewBundle=false,region='',people=null}={}){
   if(view!==null&&!DISCOVER_VIEWS.has(view))throw new ApiError(400,'invalid_discover_view','둘러보기 방식을 확인해 주세요.');
   const q=clean(query,80).toLocaleLowerCase('ko-KR'),tag=clean(emotion,12),artistKey=tagKey(clean(artistGroup,24)),size=Math.max(1,Math.min(24,Number(limit)||12));
   // #824 결정 2: sort='popular'면 이번 주 표 수 내림차순. 모르는 값은 기본(latest)으로 돌린다.
   const sortKey=sort==='popular'?'popular':'latest';
   // #1843: 공개 아이디로 서버 안에서만 주인을 찾는다. 외부 응답에는 내부 계정 ID가 없다.
   const owner=normalizeHandle(ownerHandle),ownerRequested=!!String(ownerHandle||'').trim();
   const ownerInfo=treeCount=>({handle:owner,treeCount,exploreUrl:'#explore?owner='+encodeURIComponent(owner)});
   if(followOnly&&!viewerSubjectId)return {items:[],nextCursor:null,totalVisible:0,groups:[],groupsAll:[],...(ownerRequested?{owner:ownerInfo(0)}:{})};
   const noOwnerTrees=()=>({items:[],nextCursor:null,totalVisible:0,groups:[],groupsAll:[],owner:ownerInfo(0)});
   if(ownerRequested&&!isPublicOwnerHandle(owner))return noOwnerTrees();
   // #2440: 지역 고르기 — mine은 보는 사람 나라 설정이 있어야 한다(없으면 빈 목록 + needsCountry로 안내).
   // 2단계: 나라 코드도 그대로 고를 수 있다. 고른 값은 서버 필터로만 쓰고 응답에 싣지 않는다.
   const resolvedRegion=await regionCountryOf(region,viewerSubjectId);
   if(resolvedRegion.needsCountry)return {items:[],nextCursor:null,totalVisible:0,groups:[],groupsAll:[],needsCountry:true,...(ownerRequested?{owner:ownerInfo(0)}:{})};
   const selectedCountry=resolvedRegion.code;
   const regionFew=await regionFewOf(selectedCountry);
   const {since,until}=votingWeek();
   // #2824 A: 사람 목록(people — 서비스 안에서만 넘긴다)과 좁힌 목록(검색·가수·감정)은 순서를 다시 짠다.
   // 좁힌 목록은 트리 단위 그대로이고 같은 사람이 연달아 2장·한 쪽 3장을 넘지 않게 미룬다. 한 사람만 보는 목록은 그대로 둔다.
   const narrowed=!people&&!ownerRequested&&!!(q||tag||artistKey);
   const pageCursor=typeof cursor==='string'&&cursor.length<=64&&!cursor.includes('\0')&&cursor.isWellFormed()?cursor:'';
   const byVotes=rows=>sortKey==='popular'?[...rows].sort((a,b)=>b.votes-a.votes):rows;
   const arrange=people?people.arrange:narrowed?rows=>ownerRunPage(byVotes(rows),{limit:Math.trunc(size),cursor:pageCursor}):null;
   if(discoverListing){
    const scope={productId,viewerSubjectId,followOnly,sort:sortKey,weekSince:since,ownerHandle:ownerRequested?owner:'',
     query:q,emotion:tag,artistKey,cursor:typeof cursor==='string'&&cursor.length<=64&&!cursor.includes('\0')&&cursor.isWellFormed()?cursor:'',limit:Math.trunc(size),view,viewBundle:view==='tree'&&viewBundle,countryCode:selectedCountry};
    let found=null;
     if(!arrange)found=await discoverListing.list(scope);
     else if(typeof discoverListing.treeRows==='function'){
      // 조건에 맞는 트리의 가벼운 줄(60초 보관)로 순서를 정한 뒤, 고른 트리의 카드만 읽는다.
      const rows=await discoverListing.treeRows(scope);
      if(rows){
       const picked=await arrange(rows);
       found=await discoverListing.list({...scope,cursor:'',limit:Math.max(1,picked.shareIds.length),shareIds:picked.shareIds,counts:!people});
       if(found)found={...found,nextCursor:picked.nextCursor,...(people?{picked}:{})};
      }
     }else if(!people)found=await discoverListing.list(scope);
    if(found){
     const {ownerTreeCount,...response}=found;
     // 담긴 횟수는 색인 목록 질의가 한 번에 내려 준다(#1323) — 페이지마다 따로 묻지 않는다.
     return {...response,...(selectedCountry?{regionFew}:{}),
       ...(ownerRequested?{owner:ownerInfo(ownerTreeCount)}:{})};
    }
   }
   const ownerSubjectId=ownerRequested?await resolvePublicOwner(owner):null;
   if(ownerRequested&&!ownerSubjectId)return noOwnerTrees();
   // #611 3번: AI 명예회원 배지 비트 — 이번 한 번의 둘러보기 조회에서는 같은 주인이면 한 번만 묻는다.
   // #678 후속: 역할을 한 번만 물어 두고(주인당 한 번) 그 값으로 배지와 시험 계정 거름을 함께 판정한다.
   const roleCache=new Map();
   const docScanCache=new Map();
   const discoverRevisions=new Map();
   const handleCache=new Map();
   const roleOf=admin?async subjectId=>listedRole(subjectId,roleCache):null;
   const aiTesterLookup=roleOf?async subjectId=>isAiTesterRole(await roleOf(subjectId)):null;
   // #1273 5번: 집계(discoverTotals)와 같은 주인 거름을 쓴다(#1071 시험 계정·역할 모름 포함).
   const isHiddenLookup=hiddenOwnerLookup(roleCache);
   async function prepareCandidates(shares){
    await primeRoles(shares,roleCache);
    const allowed=await Promise.all(shares.map(async share=>!await isHiddenLookup(share.subjectId)));
    await primeDiscoverDocuments(shares.filter((_,i)=>allowed[i]),docScanCache,discoverRevisions);
    return allowed;
   }
   const scope={productId,viewerSubjectId,limit:240,ownerSubjectId,followOnly,countryCode:selectedCountry};
   const candidates=typeof communityRepo.listDiscoverableSummaries==='function'
    ? await communityRepo.listDiscoverableSummaries({...scope,sort:sortKey,weekSince:since,weekUntil:until})
    : (await communityRepo.listDiscoverable(scope)).map(share=>({share,saveCount:share.saveCount}));
   const shares=candidates.map(entry=>entry.share);
   const allowed=await prepareCandidates(shares);
   await primeHandles(shares.map(share=>share.subjectId),handleCache);
   // #2351: 숨긴 순간은 한 번의 조회로 묶어 요약에 넘긴다.
   const hiddenByTree=await hiddenByTreeFor(shares);
   const summaryOptions={view,includeSearch:!!q,deferCard:true,hiddenMomentIds:hiddenByTree};
   const summaries=await Promise.all(candidates.map(async (entry,i)=>{
    // 시험 계정·역할 모름 트리는 둘러보기 목록·검색에서 뺀다(#678 후속·#1071).
    if(!allowed[i])return null;
    const summary=await readDiscoverSummary(entry.share,docScanCache,summaryOptions,discoverRevisions);
    return summary?{...entry,summary}:null;
   }));
   const entries=summaries.filter(Boolean);
   const baseEntries=[];
   let ownerTreeCount=0;
   for(const entry of entries){
    const {share,summary}=entry;
    if(selectedCountry&&share.ownerCountryCode!==selectedCountry)continue;
    if(ownerRequested){
     if(ownerOf(share.subjectId,handleCache)?.handle!==owner)continue;
     ownerTreeCount+=1;
    }
    if(q&&!summary.searchText.includes(q))continue;
    if(tag&&!summary.tree.moments.some(moment=>moment.emotion===tag))continue;
    baseEntries.push(entry);
   }
   const matched=artistKey?baseEntries.filter(entry=>entry.summary.artistNames.has(artistKey)):baseEntries;
   let page,next,picked=null;
   if(arrange){
    // 색인 목록이 없는 길에서도 같은 계산으로 고른다 — 후보 요약을 다시 읽지 않고 이 쪽의 카드만 만든다.
    const time=value=>Date.parse(value)||0;
    const rows=await Promise.all(matched.map(async entry=>({
     subjectId:entry.share.subjectId,handle:ownerOf(entry.share.subjectId,handleCache)?.handle||'',shareId:entry.share.shareId,
     activityAt:time(entry.lastActivityAt||entry.share.createdAt),createdAt:time(entry.share.createdAt),
     discoverAt:time(entry.share.discoverAt||entry.share.createdAt),votes:Number(entry.stats?.weeklyFavorites)||0,
     ai:aiTesterLookup?await aiTesterLookup(entry.share.subjectId):false
    })));
    picked=await arrange(rows);
    const byShare=new Map(matched.map(entry=>[entry.share.shareId,entry]));
    page=picked.shareIds.map(id=>byShare.get(id)).filter(Boolean);
    next=picked.nextCursor;
   }else{
    const start=cursor?Math.max(0,matched.findIndex(entry=>entry.share.shareId===cursor)+1):0;
    page=matched.slice(start,start+size);
    next=start+size<matched.length?page.at(-1)?.share.shareId||null:null;
   }
   const shelves=view==='shelf'||(view==='tree'&&viewBundle)?new Map():null;
   if(shelves){
    for(const {share} of page)shelves.set(share.subjectId,[]);
    for(const {share,summary} of entries){
     const shelf=shelves.get(share.subjectId);
     if(shelf&&shelf.length<DISCOVER_SHELF_LIMIT)shelf.push({shareId:share.shareId,preview:previewOf(summary,'shelf')});
    }
   }
   // 공개 목록의 필터와 집계는 후보 전체를 보고, 표지·반응·미리보기는 이 쪽의 카드에만 붙인다.
   const items=await Promise.all(page.map(async ({share,summary,stats,lastActivityAt,saveCount})=>{
    const fields=cardFieldsOf(summary,share,view);
    const currentStats=stats||await communityRepo.stats({productId,shareId:share.shareId,viewerSubjectId});
    const card={
     shareId:share.shareId,...fields,saveCount:saveCount||0,
     lastActivityAt:lastActivityAt||share.createdAt,stats:projectPublicStats(currentStats)
    };
    if(aiTesterLookup&&await aiTesterLookup(share.subjectId))card.aiTester=true;
    const owner=ownerOf(share.subjectId,handleCache);if(owner)card.owner=owner;
    if(view){
     const preview=view==='shelf'?{trees:shelves.get(share.subjectId).map(entry=>entry.preview)}:previewOf(summary,view);
     Object.assign(card,discoverViewFields(share.shareId,view,preview));
    }
    // #2318: 트리 보기 카드의 미리보기 순환(트리→보드→지도)에 쓸 보드·지도 미리보기를 함께 싣는다.
    // 보드 보기 응답에서는 이미 preview에 보드가 있으므로, 트리 보기일 때만 더한다.
    if(!view||view==='tree'){
     const siblings=shelves?.get(share.subjectId)||[];
     const own=previewOf(summary,'shelf');
     const shelf=[own,...siblings.filter(entry=>entry.shareId!==share.shareId).map(entry=>entry.preview)].filter(Boolean).slice(0,DISCOVER_SHELF_LIMIT);
     card.previews={board:previewOf(summary,'board'),map:previewOf(summary,'map'),...(shelves&&viewBundle?{shelf:{trees:shelf}}:{})};
    }
    return card;
   }));
   // #784 '그룹 찾기' 창 + 칩 순서: 최종 결과가 아니라 가수 필터를 적용하기 전 목록을 센다 —
   // 그룹을 고른 뒤 목록이 비어도 개수(상태)가 사라지지 않기 위함이다. 개수 = 공개 트리 수
   // (한 트리가 한 그룹을 여러 순간 가져도 한 번). groups는 칩용 상위 8, groupsAll은 찾기 창용 전체
   // (가나다순, 상한 200). 내 그룹은 화면(getArtistGroups)이 합친다.
   const byKey=new Map();
   for(const {summary} of baseEntries){
    for(const [key,name] of summary.artistNames){
     const rec=byKey.get(key);
     if(rec){
     rec.count+=1;
     // #784: 같은 가수의 영문 대소문자 표기는 공개 목록 정렬과 무관하게 같은 이름으로 보인다.
     // 한국어 로캘과 대문자 우선 비교를 명시해 운영체제마다 결과를 바꾸지 않는다.
     if(String(name).localeCompare(String(rec.group),'ko',{sensitivity:'variant',caseFirst:'upper'})<0)rec.group=name;
    }else byKey.set(key,{group:name,count:1});
    }
   }
   const all=[...byKey.values()].map(({group,count})=>({value:group,count}));
   return {items,nextCursor:next,totalVisible:matched.length,...discoverGroupLists(all),...(selectedCountry?{regionFew}:{}),...(ownerRequested?{owner:ownerInfo(ownerTreeCount)}:{}),...(people&&picked?{picked}:{})};
  },
  // #2440 2단계: 트리가 하나 이상 있는 나라 목록(코드와 개수만 — 개인의 나라는 아니다).
  async discoverRegions(){
   const totals=await regionTotals();
   const countries=[...totals.entries()].filter(([,count])=>count>0).map(([code,count])=>({code,count})).sort((a,b)=>b.count-a.count||a.code.localeCompare(b.code));
   return {countries,totalTrees:countries.reduce((sum,country)=>sum+country.count,0)};
  },
  // #627 3단계 '다른 팬 보기': 같은 꼬리표('종류:값')를 담은 공개 순간(공유 상태 active·비공개 아님)을 찾는다.
  // 화면은 아직 만들지 않는다(회차 진행 중 — 서버 규칙만). 판정은 화면과 같은 한 벌(public/v41/tags.mjs의
  // parseTag·tagKey)로 표기 차이('Super Shy'와 'super shy.')를 하나로 묶는다. 개수 제한·순서(무대 날짜 최신 먼저)는
  // 여기서 정하고, 비공개 미디어 주소 거름은 공개 읽기 경로(projectSharedTree)를 그대로 쓴다.
  async tagMoments({tag='',viewerSubjectId=null}={}){
   const parsed=parseTag(clean(tag,28));
   if(!parsed||parsed.kindId===null||!parsed.value)throw new ApiError(400,'tag_invalid','태그 형식을 확인해 주세요(종류:값).');
   const valueKey=tagKey(parsed.value);
   const matches=(raw)=>{const p=parseTag(raw);return !!p&&p.kindId===parsed.kindId&&tagKey(p.value)===valueKey;};
   // 공개 공유 행을 스캔한 뒤(최근 것부터 상한 400행) 문서에서 순간을 걸러 낸다 — 지금 규모(수십~수백 트리)에서
   // 충분하다. 공개 트리가 수천 개가 되면 파생 꼬리표 표(moments_tags)+색인으로 SQL에서 바로 걸러 내야 한다.
   const scope=await publicScope({viewerSubjectId}),shares=scope.shares;
   // #3115: 보는 사람이 안 보기로 가린 트리·순간·사람도 다른 러비 목록에서 뺀다(차단은 listPublicTagShares 가 이미 뺀다).
   // 저장소가 공개 후보 조회 한 번에 가림 정보를 함께 주면 그대로 쓰고, 없을 때만 따로 읽는다.
   const hiddenTrees=new Set(),hiddenMoments=new Set(),hiddenOwners=new Set(),ownerHideItems=new Set();
   if(viewerSubjectId){
    let embedded=false;
    for(const share of shares){
     if(Object.prototype.hasOwnProperty.call(share,'viewerHiddenTree')||Object.prototype.hasOwnProperty.call(share,'viewerHiddenOwner')||Object.prototype.hasOwnProperty.call(share,'viewerHiddenMoments')||Object.prototype.hasOwnProperty.call(share,'viewerHiddenOwnerItems'))embedded=true;
     if(share.viewerHiddenTree)hiddenTrees.add(String(share.shareId));
     if(share.viewerHiddenOwner)hiddenOwners.add(String(share.subjectId).toLowerCase());
     if(Array.isArray(share.viewerHiddenMoments))for(const id of share.viewerHiddenMoments)if(id)hiddenMoments.add(String(id));
     if(Array.isArray(share.viewerHiddenOwnerItems))for(const item of share.viewerHiddenOwnerItems){const id=String(item||'').trim().toLowerCase();if(id)ownerHideItems.add(id)}
    }
    if(!embedded&&shares.length&&typeof communityRepo.listViewerHides==='function'){
     for(const row of await communityRepo.listViewerHides({productId,subjectId:viewerSubjectId})||[]){
      const id=String(row?.id||'');
      if(!id)continue;
      if(row.kind==='tree')hiddenTrees.add(id);
      else if(row.kind==='moment')hiddenMoments.add(id);
      else if(row.kind==='owner')ownerHideItems.add(id.toLowerCase());
     }
    }
    // 주인 가림은 직접 적은 계정 번호와 공개 아이디 둘 다 맞춘다. 가림이 있을 때만 공개 아이디를 묻는다.
    for(const share of shares){const subject=String(share.subjectId).toLowerCase();if(ownerHideItems.has(subject))hiddenOwners.add(subject)}
    if(ownerHideItems.size){
     const handleCache=new Map();
     await primeHandles(shares.map(share=>share.subjectId),handleCache);
     for(const [subjectId,handle] of handleCache)if(ownerHideItems.has(String(handle||'').toLowerCase()))hiddenOwners.add(String(subjectId).toLowerCase());
    }
   }
   const roles=scope.roles,trees=await scope.trees(),items=[];
   for(const share of shares){
    if(hiddenTrees.has(String(share.shareId))||share.viewerHiddenTree)continue;
    if(hiddenOwners.has(String(share.subjectId).toLowerCase())||share.viewerHiddenOwner)continue;
    const tree=trees.get(publicTreeKey(share))?.tree;
    if(!tree)continue; // 문서에서 사라진 트리는 건너뛴다
    if(!tree.moments.length)continue;
    // #678 후속: 역할을 주인당 한 번만 물어 두고, 시험 계정(tester 역할) 트리는 '다른 팬 보기' 목록에서
    // 뺀다(공유 링크 직접 열기 /t/<id>는 그대로). AI 명예회원 배지는 같은 판정으로 한 비트만 내린다.
    const role=admin?await listedRole(share.subjectId,roles):null;
    if(role===ROLE_TESTER||role===ROLE_UNKNOWN)continue;
    const aiTester=isAiTesterRole(role);
    for(const moment of tree.moments){
     if(hiddenMoments.has(String(moment.id)))continue;
     if(!Array.isArray(moment.keywords)||!moment.keywords.some(matches))continue;
     items.push({
      shareId:share.shareId,
      link:'/t/'+share.shareId,
      treeTitle:tree.title,
      title:moment.title,
      url:moment.url||'',
      thumbnail:safePublicThumbnail(moment.mediaMetadata?.thumbnail||'')||'',
      date:moment.date||'',
      aiTester
     });
    }
   }
   items.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(a.shareId).localeCompare(String(b.shareId)));
   return {tag:parsed.raw,items:items.slice(0,TAG_MOMENT_LIMIT)};
  },
  // #818 1단계: 순간 하나와 같은 노래로 묶인 다른 공개 순간의 무대(영상)를 많이 담긴 순으로 돌려준다(읽기 전용).
  // 묶음 규칙은 단순하게 둔다 — 노래 꼬리표('노래:값')가 있으면 그 값(tagKey)으로 묶고, 없으면 제목의
  // '가수 - 곡명' 뒤쪽을 곡명으로 본다. 같은 영상 id는 당연히 같은 무대다. 공개 트리만 세고, 같은 사람의
  // 중복은 한 번으로 센다. 담은 사람 정보(subjectId·handle)는 응답에 넣지 않는다.
  async fanPicks({momentId='',shareId='',videoId='',tag='',excludeVideoId='',viewerSubjectId=null,limit=FAN_PICKS_LIMIT}={}){
   const want=Number.isFinite(Number(limit))?Math.max(1,Math.min(FAN_PICKS_LIMIT,Math.floor(Number(limit)||FAN_PICKS_LIMIT))):FAN_PICKS_LIMIT;
   const songTagOf=m=>{
    if(!Array.isArray(m?.keywords))return '';
    for(const raw of m.keywords){const p=parseTag(raw);if(p?.kindId==='song')return tagKey(p.value);}
    return '';
   };
   const titleSongOf=m=>{
    const t=String(m?.title||'').trim();
    const dash=t.split(/\s*-\s*/);
    return dash.length>1?tagKey(dash.slice(1).join(' - ')):'';
   };
   const keyOf=m=>songTagOf(m)||titleSongOf(m);
   const videoOf=m=>youtubeIdFrom(m?.url||m?.externalUrl||'')||'';
   const wantVideo=String(videoId||'').trim();
   const excludeVideo=String(excludeVideoId||'').trim();
   const wantKey=tag?tagKey(tag):'';
   // 기준 순간을 찾는다(shareId+momentId가 있으면 그 순간, 없으면 videoId·tag로 바로 묶는다).
   let baseKey=wantKey, baseVideo=wantVideo;
   if((momentId||shareId)&&!wantKey&&!wantVideo){
    // #2351: 기준 순간을 찾는 단계도 숨긴 순간을 빼고 찾는다(트리 투영이 이미 뺐다).
    const scope=await publicScope({viewerSubjectId}),trees=await scope.trees();
    outer:
    for(const share of scope.shares){
     if(shareId&&share.shareId!==shareId)continue;
     const tree=trees.get(publicTreeKey(share))?.tree;
     if(!tree)continue;
     const found=tree.moments.find(m=>m.id===momentId);
     if(found){baseKey=keyOf(found);baseVideo=videoOf(found);break outer;}
    }
   }
   if(!baseKey&&!baseVideo)return {items:[]};
   const scope=await publicScope({viewerSubjectId}),{shares,roles}=scope,trees=await scope.trees();
   // 영상별: 담긴 사람 수(사람만)·AI 명예회원 담긴 수·대표 순간.
   const byVideo=new Map();
   for(const share of shares){
    const tree=trees.get(publicTreeKey(share))?.tree;
    if(!tree)continue;
    if(!tree.moments.length)continue;
    const role=admin?await listedRole(share.subjectId,roles):null;
    if(role===ROLE_TESTER||role===ROLE_UNKNOWN)continue;
    const aiTester=isAiTesterRole(role);
    for(const moment of tree.moments){
     const vid=videoOf(moment);
     if(!vid)continue;
     if(excludeVideo&&vid===excludeVideo)continue; // 지금 보는 순간 자신과 같은 영상은 뺀다.
     if(baseVideo&&vid===baseVideo)continue; // 기준 영상 자체는 빼지 않는다 — 아래에서 묶음 비교로 거른다.
     const sameSong=baseKey?keyOf(moment)===baseKey:false;
     const sameVideo=baseVideo?vid===baseVideo:false;
     if(!sameSong&&!sameVideo)continue;
     let rec=byVideo.get(vid);
     if(!rec){rec={videoId:vid,owners:new Set(),aiOwners:new Set(),title:moment.title||'',url:moment.url||'',thumbnail:safePublicThumbnail(moment.mediaMetadata?.thumbnail||'')||youtubeStageThumbUrl(vid,'mqdefault')||'',date:moment.date||'',shareId:share.shareId,momentId:moment.id};byVideo.set(vid,rec);}
     if(aiTester)rec.aiOwners.add(share.subjectId);else rec.owners.add(share.subjectId);
     if(!rec.title&&moment.title)rec.title=moment.title;
     if(String(moment.date||'')>String(rec.date||''))rec.date=moment.date||'';
    }
   }
   const items=[...byVideo.values()]
    .map(r=>({videoId:r.videoId,title:r.title,url:r.url,thumbnail:r.thumbnail,date:r.date,shareId:r.shareId,momentId:r.momentId,fanCount:r.owners.size,aiCount:r.aiOwners.size}))
    .filter(r=>r.fanCount>0||r.aiCount>0)
    .sort((a,b)=>b.fanCount-a.fanCount||b.aiCount-a.aiCount||String(b.date||'').localeCompare(String(a.date||''))||String(a.videoId).localeCompare(String(b.videoId)))
    .slice(0,want);
   return {items};
  },
  // #2368 1단계: 같은 노래의 다른 공개 순간을 순간 단위로 돌려준다(새 표·새 마이그레이션 없음).
  // 묶음 자격은 자동 태그와 같다 — 곡명 꼬리표가 영상 제목에 낱말로 들어 있을 때만 묶는
  // groupableAutoTags를 그대로 쓰고, 기준 순간의 공개 자동 태그 중 노래 태그 key로 묶는다.
  // 응답에는 주인 아이디(handle)만 넣는다 — 이메일·이름·내부 아이디는 넣지 않는다.
  async sameSongMoments({momentId='',shareId='',videoId='',excludeVideoId='',viewerSubjectId=null,excludeOwnerSubjectId='',limit=6}={}){
   const want=Number.isFinite(Number(limit))?Math.max(1,Math.min(6,Math.floor(Number(limit)||6))):6;
   const videoOf=m=>youtubeIdFrom(m?.url||m?.externalUrl||'')||'';
   const wantedVideo=String(videoId||'').trim();
   const excludedVideo=String(excludeVideoId||'').trim();
   const shares=await communityRepo.listPublicTagShares({productId,viewerSubjectId,limit:400});
   const docs=new Map(),roles=new Map(),handles=new Map();
   await primeDocuments(shares,docs);
   await primeRoles(shares,roles);
   await primeHandles(ownerIds(shares),handles);
   const hiddenByTree=await hiddenByTreeFor(shares);
   const packs=[];
   for(const share of shares){
    let stored=docs.get(share.subjectId);
    if(stored===undefined){stored=await workspaceRepo.load({productId,subjectId:share.subjectId});docs.set(share.subjectId,stored);}
    if(!stored)continue;
    let tree;
    try{
     const scan=readStoredDocument(stored.doc);
     const sourceTree=scan?.state?.trees?.find(t=>t.id===share.treeId);
     const autoTags=await loadAutoTagsForMoments(videoAutoTagsRepo, sourceTree?.moments||[]);
     tree=sharedTreeFrom(stored.doc,share,hiddenByTree.get(`${share.subjectId}\0${share.treeId}`),autoTags);
    }catch{continue;}
    if(!tree.moments.length)continue;
    packs.push({share,tree});
   }
   // 기준 순간의 노래 태그 key와 기준 영상 id를 찾는다.
   let songKeys=new Set(), baseVideo=wantedVideo;
   if((momentId||shareId)&&!wantedVideo){
    for(const pack of packs){
     if(shareId&&pack.share.shareId!==shareId)continue;
     const found=pack.tree.moments.find(m=>m.id===momentId);
     if(!found)continue;
     baseVideo=videoOf(found);
     const title=String(found.mediaMetadata?.title||found.title||'');
     for(const tag of groupableAutoTags(cleanAutoTags(found.autoTags), title)) if(tag.type==='song') songKeys.add(tag.key);
     break;
    }
   }
   if(!songKeys.size)return {items:[]};
   const items=[];
   for(const pack of packs){
    const role=admin?await listedRole(pack.share.subjectId,roles):null;
    if(role===ROLE_TESTER||role===ROLE_UNKNOWN)continue;
    const aiTester=isAiTesterRole(role);
    for(const moment of pack.tree.moments){
     if(momentId&&moment.id===momentId)continue;
     if(excludeOwnerSubjectId&&pack.share.subjectId===excludeOwnerSubjectId)continue;
     const vid=videoOf(moment);
     if(!vid||vid===baseVideo||vid===excludedVideo)continue;
     const title=String(moment.mediaMetadata?.title||moment.title||'');
     const mine=groupableAutoTags(cleanAutoTags(moment.autoTags), title).filter(t=>t.type==='song');
     if(!mine.some(t=>songKeys.has(t.key)))continue;
     const owner=ownerOf(pack.share.subjectId,handles);
     items.push({
      shareId:pack.share.shareId,
      momentId:moment.id,
      videoId:vid,
      title:moment.title||'',
      date:moment.date||'',
      thumbnail:safePublicThumbnail(moment.mediaMetadata?.thumbnail||'')||youtubeStageThumbUrl(vid,'mqdefault')||'',
      owner:owner||null,
      aiTester
     });
    }
   }
   items.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(a.shareId).localeCompare(String(b.shareId)));
   return {items:items.slice(0,want)};
  },
  // #1316 1단계(대표 11-26 방향 바꿈): 같은 영상에서 다른 팬들이 담은 시작 초를 묶어 '몇 명'만 돌려준다(읽기 전용·새 표 없음).
  // 재료는 #818·#2368과 같은 공개 조회 — 둘러보기 소개를 켠 공개 트리(비공개·운영 숨김·제재·탈퇴 대기·양방향 차단·본인 제외)를
  // 공개 사본(projectSharedTree: 비공개 순간·숨긴 순간 제외)으로 읽는다. 시험 계정·역할 모름은 늘 빼고,
  // AI 명예회원(ai_customer)은 includeAi(LT_SCENE_PICKS_INCLUDE_AI=1, 시험·확인용 — 기본 꺼짐)일 때만 센다.
  // 응답에는 대표 초와 사람 수만 넣는다 — 누가 담았는지(subjectId·handle)는 넣지 않는다.
  async sceneFanPicks({videoId='',viewerSubjectId=null,includeAi=false,durationSeconds=null}={}){
   const vid=String(videoId||'').trim();
   if(!/^[A-Za-z0-9_-]{11}$/.test(vid))return {items:[]};
   const scope=await publicScope({viewerSubjectId}),{shares,roles}=scope,trees=await scope.trees();
   const entries=[];
   for(const share of shares){
    if(viewerSubjectId&&share.subjectId===viewerSubjectId)continue;
    const role=admin?await listedRole(share.subjectId,roles):null;
    if(role===ROLE_TESTER||role===ROLE_UNKNOWN)continue;
    if(isAiTesterRole(role)&&includeAi!==true)continue;
    const tree=trees.get(publicTreeKey(share))?.tree;
    if(!tree)continue;
    for(const moment of tree.moments){
     if((youtubeIdFrom(moment.url||'')||'')!==vid)continue;
     const startSeconds=momentStartSeconds(moment);
     if(startSeconds!==null)entries.push({subjectId:share.subjectId,startSeconds});
    }
   }
   return {items:groupFanScenes(entries,{excludeSubjectId:viewerSubjectId,durationSeconds})};
  },
  // #2521 2단계 B: 이 트리에 추가할 만한 영상 후보 — AI 호출 없이 서버 규칙으로만 고른다(읽기 전용).
  // 1) 같은 노래 다른 무대: #2368과 같은 묶음 자격(자동 태그 노래 key)인 다른 사람 공개 순간.
  // 2) 팬이 많이 담은 장면: #2516과 같은 묶기(8초 창·서로 다른 사람 3명 이상)를 같은 노래·가수 태그가 닿는 영상에 적용한다.
  // 이미 이 트리에 담은 영상은 두 출처에서 모두 빼고, 본인·시험 계정·AI 명예회원 공개분도 뺀다(장면 쪽 기본 판정과 동일).
  // 영상 길이는 저장본에 없어 묻지 않는다 — #2516도 길이를 모르면 팬 장면을 그대로 낸다(유튜브 호출 없음).
  // 응답에는 영상 정보와 장면 초·사람 수만 넣는다 — 누가 담았는지는 넣지 않는다. 트리가 없으면 null(호출 쪽이 404로 답한다).
  async moreVideoCandidates({subjectId=null,treeId=''}={}){
   const wantTree=String(treeId||'').trim();
   if(!subjectId||!wantTree)return null;
   const videoOf=m=>youtubeIdFrom(m?.url||m?.externalUrl||'')||'';
   let ownTree=null;
   try{
    const stored=await workspaceRepo.load({productId,subjectId});
    ownTree=readStoredDocument(stored?.doc)?.state?.trees?.find(t=>t.id===wantTree)||null;
   }catch{ownTree=null;}
   if(!ownTree)return null;
   const treeVideos=new Set();
   for(const m of Array.isArray(ownTree.moments)?ownTree.moments:[]){const v=videoOf(m);if(v)treeVideos.add(v);}
   if(!treeVideos.size)return {candidates:[]};
   const ownTags=await loadAutoTagsForMoments(videoAutoTagsRepo,ownTree.moments||[]);
   const songKeys=new Set(),singerKeys=new Set();
   for(const tags of ownTags.values())for(const t of tags){
    if(t.type==='song')songKeys.add(t.key);
    else if(t.type==='singer')singerKeys.add(t.key);
   }
   if(!songKeys.size&&!singerKeys.size)return {candidates:[]};
   const shares=await communityRepo.listPublicTagShares({productId,viewerSubjectId:subjectId,limit:400});
   const docs=new Map(),roles=new Map();
   await primeDocuments(shares,docs);
   await primeRoles(shares,roles);
   const hiddenByTree=await hiddenByTreeFor(shares);
   const songItems=[],sceneByVideo=new Map();
   for(const share of shares){
    if(share.subjectId===subjectId)continue;
    const role=admin?await listedRole(share.subjectId,roles):null;
    if(role===ROLE_TESTER||role===ROLE_UNKNOWN)continue;
    if(isAiTesterRole(role))continue;
    let stored=docs.get(share.subjectId);
    if(stored===undefined){stored=await workspaceRepo.load({productId,subjectId:share.subjectId});docs.set(share.subjectId,stored);}
    if(!stored)continue;
    let tree;
    try{
     const scan=readStoredDocument(stored.doc);
     const sourceTree=scan?.state?.trees?.find(t=>t.id===share.treeId);
     const autoTags=await loadAutoTagsForMoments(videoAutoTagsRepo,sourceTree?.moments||[]);
     tree=sharedTreeFrom(stored.doc,share,hiddenByTree.get(`${share.subjectId}\0${share.treeId}`),autoTags);
    }catch{continue;}
    if(!tree.moments.length)continue;
    for(const moment of tree.moments){
     const vid=videoOf(moment);
     if(!vid||treeVideos.has(vid))continue;
     const mine=groupableAutoTags(cleanAutoTags(moment.autoTags),String(moment.mediaMetadata?.title||moment.title||''));
     const songHit=mine.some(t=>t.type==='song'&&songKeys.has(t.key));
     const singerHit=!songHit&&mine.some(t=>t.type==='singer'&&singerKeys.has(t.key));
     if(!songHit&&!singerHit)continue;
     const base={
      videoId:vid,
      title:String(moment.mediaMetadata?.title||moment.title||''),
      channel:String(moment.mediaMetadata?.channel||''),
      thumbnail:safePublicThumbnail(moment.mediaMetadata?.thumbnail||'')||youtubeStageThumbUrl(vid,'mqdefault')||'',
      url:String(moment.url||`https://www.youtube.com/watch?v=${vid}`)
     };
     if(songHit)songItems.push({...base,kind:'same_song',date:moment.date||'',shareId:share.shareId});
     let rec=sceneByVideo.get(vid);
     if(!rec){rec={entries:[],...base};sceneByVideo.set(vid,rec);}
     else{
      if(!rec.title&&base.title)rec.title=base.title;
      if(!rec.channel&&base.channel)rec.channel=base.channel;
      if(!rec.thumbnail&&base.thumbnail)rec.thumbnail=base.thumbnail;
      if(!rec.url&&base.url)rec.url=base.url;
     }
     const startSeconds=momentStartSeconds(moment);
     if(startSeconds!==null)rec.entries.push({subjectId:share.subjectId,startSeconds});
    }
   }
   // 1) 같은 노래 다른 무대: #2368과 같은 최신순으로 영상 중복을 걷어 최대 6개.
   songItems.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(a.shareId).localeCompare(String(b.shareId))||String(a.videoId).localeCompare(String(b.videoId)));
   const candidates=[],seenVideos=new Set();
   for(const item of songItems){
    if(candidates.length>=MORE_SONG_LIMIT)break;
    if(seenVideos.has(item.videoId))continue;
    seenVideos.add(item.videoId);
    const{date,shareId,...rest}=item;
    candidates.push(rest);
   }
   // 2) 팬이 많이 담은 장면: 영상별 묶기(#2516)를 그대로 쓰고 사람 수 많은 순으로 전체 최대 8개까지 채운다.
   // 1)에서 이미 고른 영상은 장면으로 다시 내지 않는다(같은 영상이 카드에 두 번 보이지 않게).
   const fanScenes=[];
   for(const [vid,rec] of sceneByVideo){
    if(seenVideos.has(vid))continue;
    for(const pick of groupFanScenes(rec.entries,{excludeSubjectId:subjectId})){
     fanScenes.push({kind:'fan_scene',videoId:vid,...pick,title:rec.title,channel:rec.channel,thumbnail:rec.thumbnail,url:rec.url});
    }
   }
   fanScenes.sort((a,b)=>b.fanCount-a.fanCount||a.startSeconds-b.startSeconds||String(a.videoId).localeCompare(String(b.videoId)));
   for(const item of fanScenes){
    if(candidates.length>=MORE_VIDEO_LIMIT)break;
    candidates.push(item);
   }
   return {candidates};
  },
  // #1025 1단계: 공개 순간 중 '세로 영상'만 무작위로 내려준다.
  // 공개 판정은 공개 읽기 경로(listPublicTagShares + projectSharedTree)를 그대로 쓰고,
  // 세로 판정도 화면과 같은 한 벌(isVerticalMoment)을 쓴다 — 서버에 규칙을 복사하지 않는다.
  // 이미 본 영상 id(youtube id)는 요청에서 받아 제외한다(세션 동안 같은 영상 반복 0).
  async moments({limit=MOMENT_FEED_LIMIT,exclude=[],tag='',viewerSubjectId=null,shareId=null,ownerHandle=null,followOnly=false,orientation='portrait',region=''}={}){
   if(followOnly&&!viewerSubjectId)return {items:[],total:0,groups:[]};
   // #2440 2단계: 랜덤 순간도 고른 지역의 트리 안에서만 뽑는다(트리·주인 지정 보기는 지역을 적용하지 않는다).
   const resolvedRegion=shareId!==null||ownerHandle!==null?{code:''}:await regionCountryOf(region,viewerSubjectId);
   if(resolvedRegion.needsCountry)return {items:[],total:0,groups:[],needsCountry:true};
   const selectedCountry=resolvedRegion.code;
   // #1356 '이 트리만': 공개 조건은 전체와 같고 트리 조건만 더한다. 형식이 틀리면 빈 목록(없는 트리와 같은 답).
   if(shareId!==null&&!SHARE_ID.test(String(shareId)))return {items:[],total:0,groups:[]};
   const ownerSubjectId=ownerHandle===null?null:await resolvePublicOwner(normalizeHandle(ownerHandle));
   if(ownerHandle!==null&&!ownerSubjectId)return {items:[],total:0,groups:[]};
   const want=Number.isFinite(Number(limit))?Math.max(1,Math.min(MOMENT_FEED_LIMIT,Math.floor(Number(limit)||MOMENT_FEED_LIMIT))):MOMENT_FEED_LIMIT;
   const seen=new Set((Array.isArray(exclude)?exclude:[]).map(x=>String(x||'').trim()).filter(Boolean));
   const parsedTag=tag?parseTag(clean(tag,28)):null;
   const tagValue=parsedTag?.kindId!==null&&parsedTag?.kindId!==undefined?tagKey(parsedTag.value):null;
   const matchesTag=moment=>!tagValue||(Array.isArray(moment.keywords)&&moment.keywords.some(raw=>{const p=parseTag(raw);return !!p&&p.kindId===parsedTag.kindId&&tagKey(p.value)===tagValue;}));
   // '이 트리만'을 로그인한 사람이 열 때 차단한 사이면 빈 목록 대신 공유 읽기와 같은 답(share_unviewable)을 준다.
   let namedShare=null;
   if(shareId!==null){
    try{namedShare=await shareRepo.load({productId,shareId:String(shareId)});}catch{throw shareBlockUnavailable();}
    if(namedShare&&viewerSubjectId)await assertViewerAllowed({communityRepo,productId},namedShare.subjectId,viewerSubjectId);
    if(namedShare?.status!=='active')return {items:[],total:0,groups:[]};
   }
   const scopedVideo=namedShare?.mode==='video';
   const scope=await publicScope({viewerSubjectId,treeShareId:shareId,ownerSubjectId,followOnly,countryCode:selectedCountry,asVideo:scopedVideo});
   const {shares,roles}=scope,trees=await scope.trees(),handleCache=await scope.handles();
   const pick=()=>pickMoments({shares,trees,roles,ordered:shareId!==null,orientation,seen,matchesTag,selectedCountry});
   // 이미 본 것을 뺄 일이 없으면 고르는 일은 함께 탄 물음끼리 한 번만 한다. 섞기는 물음마다 따로 한다.
   const {found:picked,groups,regionShareCount}=shareId!==null?await pick():seen.size?await turn(pick)
    :await scope.same(JSON.stringify(['moments',orientation,parsedTag?.kindId??null,tagValue]),pick);
   const found=[...picked];
   // Fisher-Yates — 무작위 순서지만 같은 배열 안에서 중복은 없다. random 은 시험에서 고정할 수 있다.
   if(shareId===null)for(let i=found.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[found[i],found[j]]=[found[j],found[i]];}
   // 답에 싣는 것만 줄 모양으로 만든다.
   const items=found.slice(0,want).map(row=>publicMomentItem(row,scopedVideo?String(shareId):row.share.shareId,handleCache));
   return {items,total:found.length,groups,...(selectedCountry?{regionFew:regionShareCount<REGION_FEW_MIN_TREES}:{})};
  },
  // #3135: 트리 여럿의 공개 순간을 한 번에 준다. 트리마다 moments({shareId}) 로 물은 답을 물은 차례로 이은 것과 같다.
  // 볼 수 있는지는 같은 질의(listPublicTagShares)가 물음마다 새로 고른다. 볼 수 없는 트리는 까닭 없이 빠진다.
  async momentsOfShares({shareIds,each=MOMENT_FEED_LIMIT,viewerSubjectId=null,orientation='portrait'}){
   const want=Math.max(1,Math.min(MOMENT_FEED_LIMIT,Math.floor(Number(each))||MOMENT_FEED_LIMIT));
   if(!shareIds.length)return {items:[],each:want};
   const named=typeof shareRepo.loadMany==='function'?await shareRepo.loadMany({productId,shareIds})
    :new Map((await Promise.all(shareIds.map(shareId=>shareRepo.load({productId,shareId})))).filter(Boolean).map(share=>[share.shareId,share]));
   // 영상만 나눈 공유로 물으면 한마디와 메모를 뺀 투영을 써야 하므로 따로 고른다.
   const answers=new Map();
   await Promise.all([true,false].map(async asVideo=>{
    // 같은 트리의 주소를 같이 물어도, 거둔 번호에는 새 주소의 답을 붙이지 않는다.
    const ids=shareIds.filter(id=>named.get(id)?.status==='active'&&(named.get(id).mode==='video')===asVideo);
    if(!ids.length)return;
    const {shares,roles,trees:readTrees,handles}=await publicScope({viewerSubjectId,treeShareIds:ids,asVideo});
    const trees=await readTrees(),handleCache=await handles(),byTree=new Map(shares.map(share=>[publicTreeKey(share),share]));
    for(const id of ids){
     const share=byTree.get(publicTreeKey(named.get(id)));
     if(!share)continue;
     const {found}=await turn(()=>pickMoments({shares:[share],trees,roles,ordered:true,orientation,seen:new Set()}));
     answers.set(id,found.slice(0,want).map(row=>publicMomentItem(row,asVideo?id:share.shareId,handleCache)));
    }
   }));
   return {items:shareIds.flatMap(id=>answers.get(id)||[]),each:want};
  },
  // #1356 2단계 '내 순간': 로그인한 본인 작업공간의 세로 영상 순간만 최신순으로 준다.
  // 비공개 트리의 순간도 본인 것이면 넣는다. 공개 조건·숨김·차단은 적용하지 않는다. 타인 지정 인자는 받지 않는다.
  // 세로 판정(isVerticalMoment)·한 줄 모양(feedMomentItem)·칩 규칙(countArtistTags)은 공개 목록과 같은 한 벌을 쓴다.
  async myMoments(subjectId,{limit=MOMENT_FEED_LIMIT,exclude=[],orientation='portrait'}={}){
   const want=Number.isFinite(Number(limit))?Math.max(1,Math.min(MOMENT_FEED_LIMIT,Math.floor(Number(limit)||MOMENT_FEED_LIMIT))):MOMENT_FEED_LIMIT;
   const seen=new Set((Array.isArray(exclude)?exclude:[]).map(x=>String(x||'').trim()).filter(Boolean));
   const stored=await workspaceRepo.load({productId,subjectId});
   const scan=stored?validateDocument(stored.doc):null;
   if(!scan)return {items:[],total:0,groups:[]};
   const shareOf=new Map();
   for(const row of await shareRepo.list({productId,subjectId})){if(row.status==='active'&&!shareOf.has(row.treeId))shareOf.set(row.treeId,row.shareId);}
   const aiTester=await aiTesterFor({admin,productId,subjectId});
   const groupCounts=new Map(),found=[];
   for(const source of scan.state.trees){
    const tree=projectSharedTreeFromScan(scan,source.id).tree;
    for(const moment of tree.moments){
     // 비율 고르기(#2271) — 공개 목록과 같은 판정이다(기본 portrait).
     const vertical=isVerticalMoment(moment);
     const momentVideoId=youtubeIdFrom(moment.url||moment.externalUrl||'');
     if(orientation==='portrait'?!vertical:(orientation==='landscape'?!!(momentVideoId&&!vertical):!(vertical||momentVideoId)))continue;
     const videoId=momentVideoId;
     if(seen.has(videoId||moment.id)||seen.has(moment.id))continue;
     countArtistTags(moment.keywords,groupCounts);
     found.push(feedMomentItem(moment,tree,shareOf.get(source.id)||null,aiTester,videoId));
    }
   }
   // 최신순(무대 날짜). 같은 날짜는 트리 순서를 그대로 둔다(Array.prototype.sort는 안정 정렬).
   found.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
   const groups=[...groupCounts.values()].sort((a,b)=>b.count-a.count||String(a.value).localeCompare(String(b.value),'ko')).slice(0,6);
   return {items:found.slice(0,want),total:found.length,groups};
  },
  // 담기 = 트리 투표(#824 대표 결정). 켤 때만 두 일을 한다:
   // ① 즐겨찾기 행 + 투표 표 기록 — 표는 append-only(1인 1표 영구, 재담기도 새 표 아님).
   // ② #1918 3번(2026-12-02 CTO 결정): 가입 첫날부터 담기는 저장한다. 가입 7일이 안 된 때 던진 표는
   //    counted=false로 남아 '많이 담긴 순'·'이번 주 N명'에 세지 않는다(던진 때 기준 — 7일이 지나도 그대로).
   //    가입일을 못 읽으면(행 없음·미연결) 보수적으로 세지 않는다. signupAtFor 가 아예 연결되지 않은 조립은 센다.
   // 해제는 자유 — 즐겨찾기 행만 지고, 표는 남는다.
   async favorite(subjectId,shareId,enabled){
    const share=await activeShare(shareId,subjectId,'community_blocked');await rate(subjectId,'favorite',40);
    if(enabled){await assertCanWrite(communityRepo,{productId,subjectId,at:now()});await assertAiReactionsAllowed(share.subjectId,subjectId,'favorite');}
    let counted=null;
    if(enabled){
     counted=await countsForRanking(subjectId);
     await communityRepo.setFavorite({productId,shareId,subjectId,enabled:true});
     await communityRepo.recordVote({productId,targetKind:'tree',targetId:shareId,subjectId,counted});
   }else{
    await communityRepo.setFavorite({productId,shareId,subjectId,enabled:false});
   }
   const hideAi=await hideAiFor(share.subjectId);
   const stats=await communityRepo.stats({productId,shareId,viewerSubjectId:subjectId,hideAi});
   const voted=await communityRepo.hasVoted({productId,targetKind:'tree',targetId:shareId,subjectId});
   const weeklyFavorites=(await communityRepo.weeklyVoteCounts({productId,targetKind:'tree',...votingWeek()}))[shareId]||0;
   // counted: 이번 담기가 순위·이번 주 수에 세지는지(해제 때는 null). 화면이 가입 7일 안내를 고르는 데 쓴다.
   return {...projectPublicStats(stats),voted,weeklyFavorites,counted};
  },
  async favorites(subjectId){return communityRepo.listFavorites({productId,subjectId});},
  // #2246·#2249: AI 반응 받기 설정(본인 것만). 행이 없으면 기본(받음·모두 받기)이다.
  async aiReactionSettings(subjectId){return aiSettingsReader.get(subjectId);},
  // 바뀐 칸만 보낸다. 저장하면 그 회원의 설정 캐시를 바로 비운다.
  async setAiReactionSettings(subjectId,patch){return aiSettingsReader.save(subjectId,patch);},
  async react(subjectId,shareId,enabled,kind='heart'){
   const share=await activeShare(shareId,subjectId,'reaction_blocked');
   if(!isReactionKind(kind))throw new ApiError(400,'reaction_kind_invalid','지원하지 않는 반응이에요.');
   await rate(subjectId,'reaction',40);
   if(enabled){await assertCanWrite(communityRepo,{productId,subjectId,at:now()});await assertAiReactionsAllowed(share.subjectId,subjectId,'reaction');}
   await communityRepo.setReaction({productId,shareId,subjectId,kind,enabled});
   // #824 결정 7: 담기·공감 응답 모양을 같게 — 화면이 카드를 다시 그릴 때 이번 주 표 수가 사라지지 않게 한다.
   const hideAi=await hideAiFor(share.subjectId);
   const stats=await communityRepo.stats({productId,shareId,viewerSubjectId:subjectId,hideAi});
   const voted=await communityRepo.hasVoted({productId,targetKind:'tree',targetId:shareId,subjectId});
   const weeklyFavorites=(await communityRepo.weeklyVoteCounts({productId,targetKind:'tree',...votingWeek()}))[shareId]||0;
   return {...projectPublicStats(stats),voted,weeklyFavorites};},
  async socialStats(shareId,viewerSubjectId){
   const share=await activeShare(shareId,viewerSubjectId);
   const hideAi=await hideAiFor(share.subjectId);
   return projectPublicStats(await communityRepo.stats({productId,shareId,viewerSubjectId,hideAi}));
  },
  async comments(shareId,viewerSubjectId){
   return (await service.commentsPage(shareId,viewerSubjectId)).comments;
  },
  // #1918 15번: 댓글은 최신 50개씩 나눠 준다. nextBefore 를 주면 그 시각보다 오래된 댓글을 '이전 댓글 더 보기'로 이어 받는다.
  async commentsPage(shareId,viewerSubjectId,{before='',includeDeleted=false}={}){
   const share=await activeShare(shareId,viewerSubjectId);
   // 삭제 단추는 작성자 말고도 그 트리의 주인과 운영자에게 보인다.
   const canModerate=!!viewerSubjectId&&(share.subjectId===viewerSubjectId||await isAdminSubject(viewerSubjectId));
   // 쪽 경계는 (작성 시각, 댓글 번호) 짝이다 — 같은 시각의 댓글이 쪽 사이에서 빠지지 않게 한다.
   const [at='',cid=''] = typeof before==='string' ? before.split('|') : [];
   const cursorAt=at&&Number.isFinite(Date.parse(at))?new Date(at).toISOString():null;
   const cursorId=cursorAt&&/^[A-Za-z0-9_-]{1,80}$/.test(cid)?cid:null;
   const hideAi=await hideAiFor(share.subjectId);
   const rows=await communityRepo.listComments({productId,shareId,limit:50,before:cursorId?cursorAt:null,beforeId:cursorId,hideAi,viewerSubjectId,deletedAfter:includeDeleted?new Date(now()-30*24*60*60*1000).toISOString():null});
   const handles=await loadPublicHandles(handleRepo,productId,commentAuthorIds(rows));
   const parents=rows.filter(row=>!row.parentId);
   const oldest=parents.at(-1)||null;
   return {comments:rows.map(row=>publicComment(row,viewerSubjectId,{handles,canModerate,ownerId:share.subjectId,at:now()})),nextBefore:parents.length>=50&&oldest?`${oldest.createdAt}|${oldest.id}`:null};
  },
  async comment(subjectId,shareId,body,key,parentId=null,sec=null){
   const share=await activeShare(shareId,subjectId,'comment_blocked');
   await assertAiReactionsAllowed(share.subjectId,subjectId,'comment');
   await assertCanWrite(communityRepo,{productId,subjectId,at:now()});
   await rate(subjectId,'comment',12);
   const text=clean(body,1000);
   if(!text)throw new ApiError(400,'comment_empty','댓글을 입력해 주세요.');
   const when=commentSecOf(sec);
   // #1846 2단계: 답글은 같은 트리의 보이는 일반 댓글에만, 한 단계만 붙는다(권한·길이·횟수·숨김 규칙은 그대로).
   const parent=await replyParentComment(communityRepo,productId,parentId,{shareId,targetKind:'tree',momentId:''});
   const commentId=makeId();
   const row=await communityRepo.createComment({productId,commentId,shareId,subjectId,body:text,clientKey:key,parentId:parent?.id||null,sec:when});
   if(row.shareId!==shareId||(row.parentId||'')!==(parent?.id||''))throw new ApiError(409,'idempotency_conflict','다른 댓글에 사용한 요청이에요.');
   if(row.id===commentId)autoModeration?.reviewComment(row);
   const handles=await loadPublicHandles(handleRepo,productId,commentAuthorIds([row]));
   return publicComment(row,subjectId,{handles,ownerId:share.subjectId,aiTester:await aiTesterFor({admin,productId,subjectId})});
  },
  async updateComment(subjectId,commentId,body,scope){
   await rate(subjectId,'comment',12);
   const {comment,share}=await commentTarget(commentId,subjectId,scope);
   if(comment.subjectId!==subjectId)throw new ApiError(403,'comment_forbidden','이 댓글을 수정할 수 없어요.');
   const text=clean(body,1000);
   if(!text)throw new ApiError(400,'comment_empty','댓글을 입력해 주세요.');
   const row=await communityRepo.updateComment({productId,commentId,subjectId,body:text});
   if(!row)throw new ApiError(403,'comment_forbidden','이 댓글을 수정할 수 없어요.');
   // #2351 4단계: 고친 댓글은 내용 해시가 달라지므로 새 판단이다. 저장 응답은 기다리지 않는다.
   autoModeration?.reviewComment(row);
   const handles=await loadPublicHandles(handleRepo,productId,commentAuthorIds([row]));
   return publicComment(row,subjectId,{handles,ownerId:share.subjectId,aiTester:await aiTesterFor({admin,productId,subjectId})});
  },
  async deleteComment(subjectId,commentId,scope){
   const {comment,share}=await commentTarget(commentId,subjectId,scope);
   await rate(subjectId,'comment',12);
   // 지울 수 있는 사람은 셋이다. 작성자와 그 트리의 주인은 'deleted'(주인이 지운 것은 쓴 사람에게 알리지 않는다),
   // 운영자는 'hidden'과 감사 기록('hide_comment')을 남긴다. 작성자나 주인이면서 운영자이기도 한 사람은 앞의 경우로 본다.
   // 그 밖의 사람은 저장소가 null을 돌려주어 403이다.
   const asAdmin=comment.subjectId!==subjectId&&share.subjectId!==subjectId&&await isAdminSubject(subjectId);
   const row=await communityRepo.deleteComment({productId,commentId,subjectId,admin:asAdmin});
   if(!row)throw new ApiError(403,'comment_forbidden','이 댓글을 지울 수 없어요.');
   return {deleted:true,canRestore:!asAdmin};
  },
  async restoreDeletedComment(subjectId,commentId,scope){
   await rate(subjectId,'comment',12);
   if(!ITEM_ID.test(commentId))throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
   const comment=await communityRepo.getComment({productId,commentId});
   if(!comment||(scope&&(scope.shareId!==comment.shareId||scope.momentId!==(comment.momentId||''))))throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
   if(comment.subjectId===DELETED_COMMENT_SUBJECT)throw new ApiError(403,'comment_forbidden','이 댓글을 되살릴 수 없어요.');
   if(comment.status==='hidden')throw new ApiError(403,'comment_forbidden','운영자가 숨긴 댓글은 되살릴 수 없어요.');
   const share=comment.targetKind==='moment'
    ? (await publicMoment(comment.shareId,comment.momentId,subjectId,'comment_blocked')).share
    : await activeShare(comment.shareId,subjectId,'comment_blocked');
   const allowed=comment.status==='visible'
    ? (comment.subjectId===subjectId||share.subjectId===subjectId)
    : (comment.deletedByRole==='author'?comment.subjectId===subjectId:share.subjectId===subjectId);
   if(!allowed)throw new ApiError(403,'comment_forbidden','이 댓글을 되살릴 수 없어요.');
   const handles=await loadPublicHandles(handleRepo,productId,commentAuthorIds([comment]));
   const shape=async row=>publicComment(row,subjectId,{handles,ownerId:share.subjectId,aiTester:await aiTesterFor({admin,productId,subjectId})});
   if(comment.status==='visible')return shape(comment);
   await assertCanWrite(communityRepo,{productId,subjectId,at:now()});
   // 지운 시각은 삭제 때 남은 updated_at이다 — 지워진 댓글은 고칠 수 없어 그 뒤로 바뀌지 않는다.
   const limitMs=30*24*60*60*1000,deletedAt=Date.parse(comment.updatedAt||'');
   if(!Number.isFinite(deletedAt)||now()-deletedAt>limitMs)throw new ApiError(403,'comment_restore_expired','되살릴 수 있는 기간이 지났어요.');
   const row=await communityRepo.restoreDeletedComment({productId,commentId,subjectId,deletedAfter:new Date(now()-limitMs).toISOString()});
   if(!row)throw new ApiError(403,'comment_restore_expired','되살릴 수 있는 기간이 지났어요.');
   return shape(row);
  },
  async report(subjectId,shareId,reason,key){const share=await activeShare(shareId,subjectId,'community_blocked');if(share.subjectId===subjectId)throw new ApiError(400,'cannot_report_own_tree','내 트리는 신고할 수 없어요.');await rate(subjectId,'report',6);const raw=typeof reason==='string'?reason.trim():'';if(raw.length>500)throw new ApiError(400,'report_reason_required','신고 이유를 입력해 주세요.');const text=clean(reason,500);if(!text)throw new ApiError(400,'report_reason_required','신고 이유를 입력해 주세요.');const reportId=makeId();const row=await communityRepo.createReport({productId,reportId,shareId,subjectId,reason:text,clientKey:key});notifyReportSaved(subjectId,row.id);if(row.id===reportId)autoModeration?.reviewReport(row);return {id:row.id,status:row.status,createdAt:row.createdAt};},
  async reportTreeComment(subjectId,shareId,commentId,reason,key){
   await rate(subjectId,'report',6);
   const comment=await reportableTreeComment(subjectId,shareId,commentId);
   if(comment.subjectId===subjectId)throw new ApiError(400,'cannot_report_own_comment','내 댓글은 신고할 수 없어요.');
   const text=typeof reason==='string'?reason.trim():'';
   if(!text||text.length>500)throw new ApiError(400,'report_reason_required','신고 이유를 입력해 주세요.');
   const reportId=makeId();
   const row=await communityRepo.createReport({productId,reportId,shareId,subjectId,commentId,reason:text,clientKey:key});
   if(row.shareId!==shareId||row.commentId!==commentId)throw new ApiError(409,'idempotency_conflict','다른 신고에 사용한 요청이에요.');
   if(row.id===reportId){
    notifyReportSaved(subjectId,row.id);
    autoModeration?.reviewReport(row);
   }
   return {id:row.id,status:row.status,createdAt:row.createdAt};
  },
  // #2351 2단계: 순간 자체 신고 — 같은 신고 표에 moment_id로 붙는다. 같은 사람이 같은 순간을
  // 여러 번 신고해도 client_key 유일 제약으로 한 번으로 셈(기존 트리 신고 규칙과 같다).
  // 로그인한 누구나 쓸 수 있고, 남의 순간일 때만 화면에 보인다(서버는 내 순간 신고도 받지 않는다).
  async reportMoment(subjectId,shareId,momentId,reason,key){
   await rate(subjectId,'moment-report',6);
   if(!ITEM_ID.test(String(momentId||'')))throw new ApiError(404,'moment_not_found','순간을 찾을 수 없어요.');
   // #2351 묶음 C: 문자열이면 옛 자유 글 그대로, 객체 {code,detail}이면 선택지 코드+설명을 기존 reason 칸에 저장한다.
   let text='';
   if(reason&&typeof reason==='object'){
    const code=typeof reason.code==='string'?reason.code.trim():'';
    if(!MOMENT_REPORT_REASONS.has(code))throw new ApiError(400,'report_reason_invalid','신고 이유를 골라 주세요.');
    const detailRaw=typeof reason.detail==='string'?reason.detail.trim():(typeof reason.text==='string'?reason.text.trim():'');
    if(code==='other'&&!detailRaw)throw new ApiError(400,'report_reason_required','기타를 골랐을 때는 설명을 꼭 적어 주세요.');
    text=encodeMomentReportReason(code,detailRaw);
    if(text.length>500)throw new ApiError(400,'report_reason_required','신고 설명은 500자까지만 적을 수 있어요.');
   }else{
    const raw=typeof reason==='string'?reason.trim():'';
    if(raw.length>500)throw new ApiError(400,'report_reason_required','신고 이유를 입력해 주세요.');
    text=clean(reason,500);
    if(!text)throw new ApiError(400,'report_reason_required','신고 이유를 입력해 주세요.');
   }
   const {share}=await publicMoment(shareId,momentId,subjectId,'community_blocked');
   if(share.subjectId===subjectId)throw new ApiError(400,'cannot_report_own_moment','내 순간은 신고할 수 없어요.');
   const reportId=makeId();
   const row=await communityRepo.createReport({productId,reportId,shareId,subjectId,reason:text,clientKey:key,momentId});
   notifyReportSaved(subjectId,row.id);
   if(row.id===reportId)autoModeration?.reviewReport(row);
   return {id:row.id,status:row.status,createdAt:row.createdAt};
  },
  async block(subjectId,shareId){const share=await activeShare(shareId);if(share.subjectId===subjectId)throw new ApiError(400,'cannot_block_self','내 공개 트리는 차단할 수 없어요.');await communityRepo.blockOwner({productId,blockerSubjectId:subjectId,blockedSubjectId:share.subjectId});return {blocked:true};},
  // #1918 10번: 차단은 되돌릴 수 있다. 풀면 차단 기록만 지운다(끊긴 팔로우는 되살리지 않는다).
  async unblock(subjectId,shareId){const share=await activeShare(shareId);await communityRepo.unblockOwner({productId,blockerSubjectId:subjectId,blockedSubjectId:share.subjectId});return {blocked:false};},
  // 내가 숨긴 공개자 목록. 별명이 있으면 지금처럼 handle 만 두고, 없으면 화면이 이름 없는 러비로 그릴 표시와 풀기 열쇠를 더한다.
  // 열쇠는 차단한 사람과 막힌 사람을 한 방향으로 묶은 값이라 내부 회원 번호가 아니고, 다른 사람의 목록과는 다르다.
  async blockedOwners(subjectId){
   const subjectIds=await communityRepo.listBlockedSubjects({productId,blockerSubjectId:subjectId});
   const found=handleRepo?.handlesFor?await handleRepo.handlesFor({productId,subjectIds}):new Map();
   const items=subjectIds.map(id=>{
    const row=found instanceof Map?found.get(id):found?.[id],handle=row?.handle||'';
    if(handle)return {handle,...characterField(row.characterId)};      // #3213 고른 회원만 별명 곁에 캐릭터를 더한다
    return {unnamed:true,ref:blockRef(subjectId,id)};
   });
   return {items};
  },
  async unblockHandle(subjectId,token){
   const raw=typeof token==='string'?token:'';
   const target=/^[0-9a-f]{64}$/.test(raw)?await blockedSubjectForRef(subjectId,raw):await resolvePublicOwner(raw);
   if(!target)throw new ApiError(404,'owner_not_found','그 기록자를 찾을 수 없어요.');
   await communityRepo.unblockOwner({productId,blockerSubjectId:subjectId,blockedSubjectId:target});
   return {blocked:false};
  },
  // #1918 40번: 회원의 '그만 보기' 목록은 서버에 둔다(기기가 바뀌어도 같다). 개수로 조용히 버리지 않는다.
  async viewerHides(subjectId){return {items:await communityRepo.listViewerHides({productId,subjectId})};},
  async setViewerHide(subjectId,kind,itemId,{title='',at=null}={}){
   const key=viewerHideKey(kind,itemId);
   await communityRepo.upsertViewerHide({productId,subjectId,kind,itemId:key,title:clean(title,120),hiddenAt:new Date(Number.isFinite(at)?at:now()).toISOString()});
   return {ok:true};
  },
  async removeViewerHide(subjectId,kind,itemId){
   await communityRepo.deleteViewerHide({productId,subjectId,kind,itemId:viewerHideKey(kind,itemId)});
   return {ok:true};
  },
  async clearViewerHides(subjectId){await communityRepo.clearViewerHides({productId,subjectId});return {ok:true};},
  async reports(principal){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   const rows=await communityRepo.listReports({productId,limit:100});
   const handles=await loadPublicHandles(handleRepo,productId,rows.map(row=>row.commentAuthorSubjectId));
   const mapped=rows.map(row=>{
    const {id,shareId,reason,status,commentId,momentId,targetKind,createdAt,resolvedAt,hidden}=row;
    const handle=handles.get(row.commentAuthorSubjectId)||'';
    const decoded=decodeMomentReportReason(reason);
     return {id,shareId,reason,status,commentId,momentId,targetKind,createdAt,resolvedAt,hidden,...(decoded?{reportReasonCode:decoded.code,reportReasonDetail:decoded.detail}:{}),
     ...(commentId?{commentAuthorHandle:handle,commentAuthorLabel:row.commentDeleted?'':handle?'@'+handle:'떠난 회원'}:{})};
   });
   return attachPostReports(postStores,productId,await attachStoryReports(storyBooksRepo,productId,mapped));
  },
  // #2351 4단계: 자동 판단 목록도 사람의 기존 숨기기·복원 경로와 같은 권한을 쓴다.
  async aiReviews(principal){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(!autoModeration)throw new ApiError(503,'moderation_unavailable','자동 판단 기능을 사용할 수 없어요.');
   return autoModeration.listReviews();
  },
  async resolveAiReview(principal,targetType,targetId,{action,reason}={}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(!autoModeration)throw new ApiError(503,'moderation_unavailable','자동 판단 기능을 사용할 수 없어요.');
   assertAiReviewTarget(targetType,targetId);
   // #2351 묶음 A: keep(지금 상태 그대로 닫기)·hide(숨기기)·restore(되돌리기)를 같은 관리자 길에서 받는다.
    if(!['keep','hide','restore'].includes(action))throw new ApiError(400,'moderation_status_invalid','처리 상태를 확인해 주세요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   const row=await autoModeration.resolveReview({targetType,targetId,actorSubjectId:principal.subjectId,reason:note,action});
   if(!row)throw new ApiError(404,'ai_review_not_found','확인할 판단을 찾을 수 없어요.');
   return row;
  },
  async moderate(principal,reportId,{status,visibility,reason}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(!['resolved','dismissed'].includes(status))throw new ApiError(400,'moderation_status_invalid','처리 상태를 확인해 주세요.');
   if(!['hidden','visible'].includes(visibility))throw new ApiError(400,'moderation_visibility_invalid','공개 상태를 확인해 주세요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   // #3063: 이야기책 신고는 같은 처리 길이다. 책을 내리고, 트리나 다른 공유는 숨기지 않는다.
   const currentStory=await communityRepo.getReport?.({productId,reportId});
   // #3376: 회원의 짧은 글 신고는 그 글만 가리거나 되돌린다.
   if(currentStory&&postKindOf(currentStory.shareId)&&!currentStory.commentId&&!currentStory.momentId){
    const id=currentStory.shareId,store=postStoreOf(postStores,id);
    if(!store||typeof communityRepo.moderateStoryReport!=='function')throw new ApiError(503,'moderation_unavailable','숨기기 기능을 사용할 수 없어요.');
    const hidden=visibility==='hidden',changed=await store.setHidden({productId,id,hidden,at:new Date(now()).toISOString()});
    if(changed.changed)await communityRepo.recordAiModerationAudit?.({productId,targetType:'comment',targetId:id,action:hidden?'hide_comment':'restore_comment',actorSubjectId:principal.subjectId,reason:note||null});
    const row=await communityRepo.moderateStoryReport({productId,reportId,status,visibility,actorSubjectId:principal.subjectId,reason:note||null,prefix:postPrefixOf(id)});
    if(!row)throw new ApiError(404,'report_not_found','신고를 찾을 수 없어요.');
    return {id:row.id,status:row.status,hidden:!!(await store.find({productId,id}))?.hiddenAt,resolvedAt:row.resolvedAt};
   }
   if(currentStory&&reportTargetKind(currentStory)==='story'){
    if(typeof communityRepo.moderateStoryReport!=='function')throw new ApiError(503,'moderation_unavailable','숨기기 기능을 사용할 수 없어요.');
    let operatorHidden=false;
    if(storyBooksRepo&&typeof storyBooksRepo.setHidden==='function'){
     const changed=await storyBooksRepo.setHidden({productId,bookId:currentStory.shareId,hidden:visibility==='hidden',at:new Date(now()).toISOString()});
     operatorHidden=changed?.hidden===true;
    }
    const storyRow=await communityRepo.moderateStoryReport({productId,reportId,status,visibility,actorSubjectId:principal.subjectId,reason:note||null});
    if(!storyRow)throw new ApiError(404,'report_not_found','신고를 찾을 수 없어요.');
    return {id:storyRow.id,status:storyRow.status,hidden:operatorHidden,resolvedAt:storyRow.resolvedAt};
   }
   // #2351 2단계: 순간 신고(moment_id 있음)는 같은 운영센터 길에서 그 순간만 숨긴다 — 트리는 숨기지 않는다.
   if(typeof communityRepo.moderateMomentReport==='function'){
    const current=await communityRepo.getReport?.({productId,reportId});
    if(current&&current.momentId&&!current.commentId){
     if(visibility==='visible'){
      try{await this.hideMomentDirect(principal,current.shareId,current.momentId,{hidden:false,reason:note||null})}
      catch(error){
       // 처리하는 사이 주인이 순간을 없앴으면 되돌릴 대상이 없다. 신고 처리는 그대로 기록한다.
       if(!(error instanceof ApiError&&error.status===404&&error.code==='moment_not_found'))throw error;
      }
     }
     const momentRow=await communityRepo.moderateMomentReport({productId,reportId,status,visibility,actorSubjectId:principal.subjectId,reason:note||null});
     if(!momentRow)throw new ApiError(404,'report_not_found','신고를 찾을 수 없어요.');
     await refreshStageIndex(stageIndex,{productId,shareId:current.shareId},shareRepo);
     return {id:momentRow.id,status:momentRow.status,hidden:momentRow.hidden,resolvedAt:momentRow.resolvedAt};
    }
   }
   // #1098 2단계: 순간 댓글 신고(comment_id 있음)는 같은 운영센터 길에서 그 댓글만 숨긴다 — 트리는 숨기지 않는다.
   if(typeof communityRepo.moderateMomentCommentReport==='function'){
    const current=await communityRepo.getReport?.({productId,reportId});
    if(current&&current.commentId){
     if(visibility==='visible'&&typeof communityRepo.restoreHiddenComment==='function')await communityRepo.restoreHiddenComment({productId,commentId:current.commentId,actorSubjectId:principal.subjectId,reason:note||null});
     const momentRow=await communityRepo.moderateMomentCommentReport({productId,reportId,status,visibility,actorSubjectId:principal.subjectId,reason:note||null});
     if(!momentRow)throw new ApiError(404,'report_not_found','신고를 찾을 수 없어요.');
     return {id:momentRow.id,status:momentRow.status,hidden:momentRow.hidden,resolvedAt:momentRow.resolvedAt};
    }
   }
   const row=await communityRepo.moderateReport({productId,reportId,status,visibility,actorSubjectId:principal.subjectId,reason:note||null});
   if(!row)throw new ApiError(404,'report_not_found','신고를 찾을 수 없어요.');
   await refreshStageIndex(stageIndex,{productId,shareId:row.shareId},shareRepo);
   return {id:row.id,status:row.status,hidden:row.hidden,resolvedAt:row.resolvedAt};
  },
  // #2351 1단계: 신고 없이 관리자가 바로 숨기기·되돌리기. 권한은 기존 관리자 확인을 그대로 쓴다
  // (AI 테스터 역할·주인·일반 회원은 403). 사유는 최대 500자, 처리 기록 행에 남긴다.
  async hideTreeDirect(principal,shareId,{hidden,reason}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(typeof hidden!=='boolean')throw new ApiError(400,'moderation_visibility_invalid','숨김 여부를 확인해 주세요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   if(typeof communityRepo.setShareHidden!=='function')throw new ApiError(503,'moderation_unavailable','숨기기 기능을 사용할 수 없어요.');
   const row=await communityRepo.setShareHidden({productId,shareId,hidden,actorSubjectId:principal.subjectId,reason:note||null});
   if(!row)throw new ApiError(404,'share_not_found','공유 주소를 찾을 수 없어요.');
   await refreshStageIndex(stageIndex,{productId,shareId},shareRepo);
   return {targetType:'share',targetId:shareId,hidden:row.hidden,changed:row.changed};
  },
  async hideMomentDirect(principal,shareId,momentId,{hidden,reason}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(typeof hidden!=='boolean')throw new ApiError(400,'moderation_visibility_invalid','숨김 여부를 확인해 주세요.');
   if(!ITEM_ID.test(String(momentId||'')))throw new ApiError(404,'moment_not_found','순간을 찾을 수 없어요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   if(typeof communityRepo.setMomentHidden!=='function')throw new ApiError(503,'moderation_unavailable','숨기기 기능을 사용할 수 없어요.');
   // 공유 행에서 주인·트리를 찾는다 — 없는 공유는 순간을 찾을 수 없는 것과 같은 답이다.
   const share=await shareRepo.load({productId,shareId});
   if(!share||share.status!=='active')throw new ApiError(404,'moment_not_found','순간을 찾을 수 없어요.');
   const stored=await workspaceRepo.load({productId,subjectId:share.subjectId});
   if(!stored)throw new ApiError(404,'moment_not_found','순간을 찾을 수 없어요.');
   let found=false;
   try{
    const tree=sharedTreeFrom(stored.doc,share);
    found=tree.moments.some(moment=>moment.id===momentId);
   }catch{found=false;}
   if(!found)throw new ApiError(404,'moment_not_found','순간을 찾을 수 없어요.');
   const row=await communityRepo.setMomentHidden({productId,subjectId:share.subjectId,treeId:share.treeId,momentId,hidden,actorSubjectId:principal.subjectId,reason:note||null});
   // #2351 후속: 공유 행 개수를 남은 공개 순간 수로 다시 맞춰 후보 자격·합계가 부풀지 않게 한다.
   if(row?.changed&&typeof shareRepo.updateMomentCount==='function'){
    const visible=await hiddenMomentIds(communityRepo,{productId,subjectId:share.subjectId,treeId:share.treeId});
    try{
     const tree=sharedTreeFrom(stored.doc,share,visible);
     await shareRepo.updateMomentCount({productId,subjectId:share.subjectId,treeId:share.treeId,momentCount:tree.moments.length});
    }catch{/* 개수 맞추기는 실패해도 숨김 판정을 되돌리지 않는다 */}
   }
   await refreshStageIndex(stageIndex,{productId,shareId},shareRepo);
   return {targetType:'moment',targetId:momentId,hidden:row.hidden,changed:row.changed};
  },
  async restoreCommentDirect(principal,commentId,{reason}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(!ITEM_ID.test(String(commentId||'')))throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   if(typeof communityRepo.restoreHiddenComment!=='function')throw new ApiError(503,'moderation_unavailable','댓글 복구 기능을 사용할 수 없어요.');
   const row=await communityRepo.restoreHiddenComment({productId,commentId,actorSubjectId:principal.subjectId,reason:note||null});
   if(!row)throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
   return {targetType:'comment',targetId:commentId,hidden:false};
  },
  async hideCommentDirect(principal,commentId,{hidden,reason}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(typeof hidden!=='boolean')throw new ApiError(400,'moderation_visibility_invalid','숨김 여부를 확인해 주세요.');
   if(!ITEM_ID.test(String(commentId||'')))throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   if(hidden===false){
    if(typeof communityRepo.restoreHiddenComment!=='function')throw new ApiError(503,'moderation_unavailable','댓글 복구 기능을 사용할 수 없어요.');
    const row=await communityRepo.restoreHiddenComment({productId,commentId,actorSubjectId:principal.subjectId,reason:note||null});
    if(!row)throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
    return {targetType:'comment',targetId:commentId,hidden:false};
   }
   // 댓글 숨김은 기존 관리자 숨김(deleteComment admin)을 그대로 쓴다. 사유는 저장소가 행에 남긴다.
   const comment=await communityRepo.getComment({productId,commentId});
   if(!comment||comment.status!=='visible')throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
   const share=comment.targetKind==='moment'
    ? (await publicMoment(comment.shareId,comment.momentId,principal.subjectId,'comment_blocked')).share
    : await activeShare(comment.shareId,principal.subjectId,'comment_blocked');
   const row=await communityRepo.deleteComment({productId,commentId,subjectId:principal.subjectId,admin:true,reason:note||null});
   if(!row)throw new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
   void share;
   return {targetType:'comment',targetId:commentId,hidden:true};
  },
  // #2351 3단계: 회원 제재 걸기·풀기·이력 — 관리자만(기존 관리자 확인 재사용). 제재는 사람만 건다(AI 자동 제재 없음).
  async sanctionMember(principal,subjectId,{kind,reason,days,confirm}={}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(!SANCTION_KINDS.includes(kind))throw new ApiError(400,'sanction_kind_invalid','제재 종류를 확인해 주세요.');
   if(typeof subjectId!=='string'||!subjectId||subjectId.length>128)throw new ApiError(400,'sanction_target_invalid','회원을 확인해 주세요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   let overrideDays=null;
   if(days!==undefined&&days!==null&&days!==''){
    overrideDays=Number(days);
    if(!Number.isSafeInteger(overrideDays)||overrideDays<1||overrideDays>3650)throw new ApiError(400,'sanction_days_invalid','기간을 확인해 주세요.');
   }
   if(typeof communityRepo.applySanction!=='function')throw new ApiError(503,'moderation_unavailable','제재 기능을 사용할 수 없어요.');
   const atMs=now();
   // #2351 3단계 보완: 겹친 제재 — 살아 있는 제재보다 가벼운 단계는 409(먼저 풀고 다시 건다). 같은 단계는 새 기간으로 바꾼다.
   if(typeof communityRepo.listSanctions==='function'){
    const history=await communityRepo.listSanctions({productId,subjectId});
    assertNotWeaker(effectiveSanction(history[0]||null,atMs),kind);
   }
   const effectiveDays=overrideDays??SANCTION_DEFAULT_DAYS[kind];
   const endsAt=effectiveDays?new Date(atMs+effectiveDays*86400000).toISOString():null;
   let email=null,emailHash=null;
   if(kind==='force_withdraw'){
    const targetRole=await admin.roleFor({productId,subjectId});
    if((targetRole==='admin'||targetRole==='ai_customer'||targetRole==='tester')&&confirm!==true)
     throw new ApiError(400,'sanction_confirm_required','관리자·시험 계정은 한 번 더 확인한 뒤 강제 탈퇴할 수 있어요.');
    email=accountService?.emailForSubject?await accountService.emailForSubject(subjectId):null;
    // 재가입 막기 해시는 계정 서비스 한 벌(서버 비밀값 HMAC)로 만든다 — 차단 행과 제재 행이 같은 값을 갖는다.
    emailHash=email?(accountService?.sanctionEmailHash?accountService.sanctionEmailHash(email):emailHashOf(email)):null;
   }
   const row=await communityRepo.applySanction({productId,subjectId,kind,reason:note||null,endsAt,emailHash,actorSubjectId:principal.subjectId,at:new Date(atMs).toISOString()});
   if(!row)throw new ApiError(503,'moderation_unavailable','제재 기능을 사용할 수 없어요.');
   // #2351 보완(대표 결정): 강제 탈퇴는 바로 지우지 않는다 — 자료는 90일 보관하고 매일 정리 작업이 지운다. 그 안에는 제재를 풀 수 있다.
   let retainedUntil = null;
   if (kind === 'force_withdraw') {
     retainedUntil = new Date(atMs + 90 * 86400000).toISOString();
     if (email && accountService?.blockSanctionedEmail)
       await accountService.blockSanctionedEmail({ email, emailHash, blockedBy: principal.subjectId, at: new Date(atMs).toISOString() });
   }
   return { subjectId: row.subjectId, kind: row.kind, reason: row.reason, endsAt: row.endsAt, createdAt: row.createdAt, withdrawn: false, retainedUntil };
  },
  async liftSanction(principal,subjectId,{reason}={}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(typeof communityRepo.applySanction!=='function'||typeof communityRepo.listSanctions!=='function')throw new ApiError(503,'moderation_unavailable','제재 기능을 사용할 수 없어요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   const atMs=now();
   const history=await communityRepo.listSanctions({productId,subjectId});
   const latest=history[0]||null;
   const active=effectiveSanction(latest,atMs);
   if(!active)return {subjectId,lifted:false,previousKind:latest?.kind||null};
   const row=await communityRepo.applySanction({productId,subjectId,kind:'lift',reason:note||null,endsAt:null,emailHash:latest.emailHash||null,actorSubjectId:principal.subjectId,at:new Date(atMs).toISOString()});
   if(active.kind==='force_withdraw'&&latest.emailHash&&accountService?.liftSanctionedEmailByHash)
    await accountService.liftSanctionedEmailByHash({emailHash:latest.emailHash,liftedBy:principal.subjectId,at:new Date(atMs).toISOString()});
   return {subjectId,lifted:true,previousKind:active.kind,endsAt:row?.endsAt??null};
  },
  async memberSanctions(principal,subjectId){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(typeof communityRepo.listSanctions!=='function')return {current:null,history:[],emailBlocked:false};
   const history=await communityRepo.listSanctions({productId,subjectId});
   const current=effectiveSanction(history[0]||null,now());
   const forced=history.find(row=>row.kind==='force_withdraw');
   let emailBlocked=false;
   if(forced?.emailHash&&accountService?.isSanctionedEmailByHash)emailBlocked=await accountService.isSanctionedEmailByHash({emailHash:forced.emailHash})===true;
   return {current,history,emailBlocked};
  },
  // #2351 3단계 보완: 회원 본인의 지금 제재(본인 것만, 요청 인자로 다른 회원을 고르지 못한다). 화면 안내가 이 값으로 그린다.
  // 처리자·이메일 해시는 내보내지 않는다. 경고도 살아 있는 동안 돌려준다(화면은 경고를 막는 안내로 쓰지 않는다).
  async mySanction(subjectId){
   if(typeof communityRepo.listSanctions!=='function')return {sanction:null};
   const history=await communityRepo.listSanctions({productId,subjectId});
   const active=effectiveSanction(history[0]||null,now());
   if(!active)return {sanction:null};
   const appeal=typeof communityRepo.appealForSanction==='function'?await communityRepo.appealForSanction({productId,sanctionId:active.id}):null;
   return {sanction:{
    id:active.id,kind:active.kind,reason:active.reason||null,startsAt:active.createdAt,endsAt:active.endsAt||null,
    // 강제 탈퇴는 90일 보관 뒤 지운다(sanctionMember·정리 작업과 같은 90일) — 화면이 지워지는 날을 알린다.
    retainedUntil:active.kind==='force_withdraw'?new Date(Date.parse(active.createdAt)+90*86400000).toISOString():null,
    appeal:appeal?{status:appeal.status,createdAt:appeal.createdAt,decidedAt:appeal.decidedAt||null,decisionReason:appeal.decisionReason||null}:null,
    canAppeal:!appeal&&typeof communityRepo.createAppeal==='function'
   }};
  },
  // 이의 신청 — 지금 살아 있는 제재 하나에 한 번만(표의 유일 조건이 같은 일을 한 번 더 지킨다).
  async appealSanction(subjectId,{body,sanctionId}={}){
   const text=typeof body==='string'?body.trim():'';
   if(!text||text.length>APPEAL_BODY_MAX)throw new ApiError(400,'appeal_body_invalid','이의 신청 내용은 1~1000자로 적어 주세요.');
   if(typeof communityRepo.createAppeal!=='function'||typeof communityRepo.listSanctions!=='function')throw new ApiError(503,'moderation_unavailable','이의 신청을 받을 수 없어요.');
   await rate(subjectId,'sanction-appeal',5);
   const history=await communityRepo.listSanctions({productId,subjectId});
   const active=effectiveSanction(history[0]||null,now());
   if(!active)throw new ApiError(404,'sanction_not_found','이의 신청할 제재가 없어요.');
   // #2351 대표 결정 D6(12-13): 다른 제재에 낸 이의 신청을 지금 제재 것으로 바꾸지 않는다 — 제재가 바뀌었으면 다시 열어 주세요.
   if(sanctionId!==undefined&&sanctionId!==null&&Number(sanctionId)!==active.id)throw new ApiError(409,'sanction_changed','제재가 바뀌었어요. 다시 열어 주세요.');
   const row=await communityRepo.createAppeal({productId,subjectId,sanctionId:active.id,body:text,at:new Date(now()).toISOString()});
   if(!row)throw new ApiError(409,'appeal_exists','이 제재에는 이미 이의 신청을 보냈어요.');
   return {appeal:{id:row.id,status:row.status,createdAt:row.createdAt}};
  },
  // 운영센터 '제재' 탭 — 지금 살아 있는 제재(경고·해제 제외)와 이의 신청 목록. 관리자만.
  async sanctionOverview(principal){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(typeof communityRepo.listActiveSanctions!=='function')return {current:[],appeals:[]};
   const at=new Date(now()).toISOString();
   const [current,appeals]=await Promise.all([
    communityRepo.listActiveSanctions({productId,at,limit:200}),
    typeof communityRepo.listAppeals==='function'?communityRepo.listAppeals({productId,limit:200}):[]
   ]);
   const subjectIds=[...new Set([...current,...appeals].map(row=>row.subjectId))];
   let handles=new Map();
   if(subjectIds.length&&typeof handleRepo?.handlesFor==='function'){try{handles=await handleRepo.handlesFor({productId,subjectIds});}catch{handles=new Map();}}
   const handleOf=id=>handles.get(id)?.handle||'';
   const openBySanction=new Map(appeals.filter(row=>row.status==='open').map(row=>[row.sanctionId,row.id]));
   return {
    current:current.map(row=>({id:row.id,subjectId:row.subjectId,handle:handleOf(row.subjectId),kind:row.kind,reason:row.reason||null,endsAt:row.endsAt||null,createdAt:row.createdAt,createdBy:row.createdBy,openAppealId:openBySanction.get(row.id)||null})),
    appeals:appeals.map(row=>({id:row.id,subjectId:row.subjectId,handle:handleOf(row.subjectId),sanctionId:row.sanctionId,sanctionKind:row.sanctionKind||null,body:row.body,status:row.status,createdAt:row.createdAt,decidedAt:row.decidedAt||null,decidedBy:row.decidedBy||null,decisionReason:row.decisionReason||null}))
   };
  },
  // 이의 신청 처리 — 받아들이면 그 제재를 기존 풀기 한 벌로 풀고, 거절하면 사유를 남긴다(사유 필수). 결정은 한 번뿐.
  async decideAppeal(principal,appealId,{accept,reason}={}){
   if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
   if(typeof accept!=='boolean')throw new ApiError(400,'appeal_decision_invalid','받아들일지 거절할지 골라 주세요.');
   const note=typeof reason==='string'?reason.trim():'';
   if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
   if(!accept&&!note)throw new ApiError(400,'appeal_reason_required','거절 사유를 적어 주세요.');
   if(typeof communityRepo.getAppeal!=='function'||typeof communityRepo.decideAppeal!=='function')throw new ApiError(503,'moderation_unavailable','이의 신청 기능을 사용할 수 없어요.');
   const id=Number(appealId);
   const appeal=Number.isSafeInteger(id)&&id>0?await communityRepo.getAppeal({productId,appealId:id}):null;
   if(!appeal)throw new ApiError(404,'appeal_not_found','이의 신청을 찾을 수 없어요.');
   if(appeal.status!=='open')throw new ApiError(409,'appeal_decided','이미 처리한 이의 신청이에요.');
   let lifted=false;
   if(accept){
    // 먼저 풀고 나서 결정을 남긴다 — 결정 저장이 실패해도 다시 누르면 풀기는 빈 동작이고 결정만 남는다.
    const history=await communityRepo.listSanctions({productId,subjectId:appeal.subjectId});
    const active=effectiveSanction(history[0]||null,now());
    if(active&&active.id===appeal.sanctionId)lifted=(await service.liftSanction(principal,appeal.subjectId,{reason:note})).lifted===true;
   }
   const row=await communityRepo.decideAppeal({productId,appealId:id,status:accept?'accepted':'rejected',reason:note||null,actorSubjectId:principal.subjectId,at:new Date(now()).toISOString()});
   if(!row)throw new ApiError(409,'appeal_decided','이미 처리한 이의 신청이에요.');
   return {appeal:{id:row.id,status:row.status,decidedAt:row.decidedAt,decisionReason:row.decisionReason||null},lifted};
  }
 };
 // #1443 1단계 개인 페이지. 공개·소개·숨김·양쪽 차단·시험 계정 판단은 둘러보기 주인 목록(#1873)을 그대로 쓴다.
 // 순간은 그 목록에 오른 공유 트리의 공개 사본(허용 목록 투영)에서만 고른다. 방문 기록은 남기지 않는다.
 async function loadPerson({handle:requested='',viewerSubjectId=null}={}){
  const handle=normalizeHandle(requested);
  if(!isPublicOwnerHandle(handle))throw personNotFound();
  const ownerSubjectId=await resolvePublicOwner(handle);
  if(!ownerSubjectId)throw personNotFound();
  const cards=[];
  let cursor='',listedCount=0,more=false;
  for(let page=0;page<PERSON_TREE_PAGES;page+=1){
   const found=await service.discover({ownerHandle:handle,viewerSubjectId,limit:24,cursor});
   listedCount=Number(found.owner?.treeCount)||0;
   cards.push(...found.items);
   more=!!found.nextCursor;
   if(!more)break;
   cursor=found.nextCursor;
  }
  // #2904: 공개 트리가 없어도 팔로우로 이어진 사람에게는 기본 프로필(아이디·한마디)을 보여 준다.
  // 이어진 사이가 아니면 지금처럼 같은 404다 — 계정이 있는지 없는지가 드러나지 않게 한다.
  if(!cards.length)return await personWithoutTrees({handle,ownerSubjectId,viewerSubjectId});
  const rows=await Promise.all(cards.map(card=>shareRepo.load({productId,shareId:card.shareId})));
  const stored=await workspaceRepo.load({productId,subjectId:ownerSubjectId});
  const scan=stored?validateDocument(stored.doc):null;
  // #2351: 개인 페이지 순간도 숨긴 순간을 뺀다(한 번의 조회로 묶는다).
  const personHidden=await hiddenMomentIdsForTrees(communityRepo,{productId,trees:rows.filter(row=>row&&row.subjectId===ownerSubjectId&&row.status==='active').map(row=>({subjectId:row.subjectId,treeId:row.treeId}))});
  const trees=[],candidates=[];
  let lastAt='',lastTreeAt='';
  cards.forEach((card,i)=>{
   let treeLastAt='';
   const row=rows[i];
   let tree=null;
   if(scan&&row&&row.subjectId===ownerSubjectId&&row.status==='active'){
    try{tree=projectSharedTreeFromScan(scan,row.treeId,card.shareId,personHidden.get(`${ownerSubjectId}\0${row.treeId}`),null,row.mode==='video').tree;}catch{tree=null;}
   }
   if(tree&&tree.updatedAt>lastTreeAt)lastTreeAt=tree.updatedAt;
   for(const moment of tree?.moments||[]){
    const at=moment.createdAt||'';
    if(at>lastAt)lastAt=at;
    if(at>treeLastAt)treeLastAt=at;
    candidates.push({at,date:moment.date||'',id:String(moment.id||''),item:personMoment(moment,tree,card.shareId)});
   }
   trees.push(personTree(card,tree,kstDate(treeLastAt||tree?.updatedAt)));
  });
  candidates.sort(personMomentOrder);
  // 쪽을 다 읽었으면 실제 받은 수가 정답이다(공개 수 집계는 1분 캐시라 방금 바뀐 공개 상태를 늦게 볼 수 있다).
  const person={handle:cards[0].owner?.handle||handle,...(cards[0].owner?.characterId?{characterId:cards[0].owner.characterId}:{}),treeCount:more?Math.max(cards.length,listedCount):cards.length,lastMomentDate:kstDate(lastAt||lastTreeAt)};
  // 순간 수는 이 사람의 공개 트리에서 지금 읽을 수 있는 공개 순간의 수다(숨긴 순간·나만 보기는 이미 빠져 있다).
  person.momentCount=candidates.length;
  if(cards.some(card=>card.aiTester===true))person.aiTester=true;
  // #2824 C: 한마디(본인이 썼고 숨기지 않았을 때)와 주인이 고른 대표 트리(지금 이 페이지에 보일 때만, 아니면 null).
  const profile=await readProfile(ownerSubjectId);
  person.bio=publicBio(profile);
  person.representativeShareId=await chosenShareId(ownerSubjectId,profile,new Set(cards.map(card=>card.shareId)));
  await attachPersonFollowers(person,ownerSubjectId,viewerSubjectId);
  return {person,trees,candidates};
 }
 // #3001: 팔로워 수·공개 아이디 목록 — 공개 규칙은 public-followers 한 벌이 정한다.
 async function attachPersonFollowers(person,ownerSubjectId,viewerSubjectId){
  const info=await publicFollowers({productId,followRepo,communityRepo,admin,followeeSubjectId:ownerSubjectId,viewerSubjectId});
  if(info){person.followerCount=info.count;person.followers=info.handles;if(Object.keys(info.faces||{}).length)person.faces=info.faces;}
  return person;
 }
 // #2904: 공개 트리 0개인 사람. 보는 사람과 팔로우로 이어졌을 때만(내가 팔로우함·상대가 나를 팔로우함·나 자신)
 // 아이디와 공개 한마디만 준다. 차단·시험 계정·역할 모름은 지금처럼 404다(공개 정보만 내보낸다).
 // #3001: 봇(ai_customer)은 공개 트리가 없어도 누구나 프로필·팔로워 수를 보고 팔로우할 수 있다.
 async function personWithoutTrees({handle,ownerSubjectId,viewerSubjectId}){
  const ownerRole=admin?await listedRole(ownerSubjectId):null;
  if(ownerRole===ROLE_TESTER||ownerRole===ROLE_UNKNOWN)throw personNotFound();
  // #3135: 탈퇴 대기인 사람은 팔로우로 이어진 사람에게도 없는 사람과 같다. 취소하면 다시 보인다.
  if(await rankOwnerPending(ownerSubjectId))throw personNotFound();
  const bot=isAiTesterRole(ownerRole);
  if(bot){
   if(viewerSubjectId&&viewerSubjectId!==ownerSubjectId&&await communityRepo.isBlocked({productId,blockerSubjectId:viewerSubjectId,blockedSubjectId:ownerSubjectId}))throw personNotFound();
  }else{
   if(!viewerSubjectId)throw personNotFound();
   if(viewerSubjectId!==ownerSubjectId){
    if(!followRepo)throw personNotFound();
    const read=async(followerSubjectId,followeeSubjectId)=>followRepo.isFollowing({productId,followerSubjectId,followeeSubjectId}).catch(()=>false);
    const related=await read(viewerSubjectId,ownerSubjectId)||await read(ownerSubjectId,viewerSubjectId);
    if(!related)throw personNotFound();
   }
  }
  const profile=await readProfile(ownerSubjectId);
  const face=characterOf((await handleRepo?.handlesFor?.({productId,subjectIds:[ownerSubjectId]}).catch(()=>null))?.get?.(ownerSubjectId)?.characterId);
  const person={handle,...(face?{characterId:face}:{}),treeCount:0,lastMomentDate:'',momentCount:0,bio:publicBio(profile),representativeShareId:null};
  if(bot)person.aiTester=true;
  await attachPersonFollowers(person,ownerSubjectId,viewerSubjectId);
  return {person,trees:[],candidates:[]};
 }
 // 개인 페이지 순간은 새 표 없이 공개 사본에서 (만든 때, 날짜, 아이디) 순서로 놓고, 마지막으로 준 순간 뒤부터 이어 준다.
 function personMomentPage(candidates,cursor,size){
  const after=cursor?decodePersonCursor(cursor):null;
  if(cursor&&!after)throw new ApiError(400,'invalid_cursor','순간을 이어서 불러오지 못했어요.');
  const start=after?candidates.findIndex(entry=>personMomentOrder(entry,after)>0):0;
  const rest=start<0?[]:candidates.slice(start);
  const items=rest.slice(0,size);
  return {moments:items.map(entry=>entry.item),nextCursor:rest.length>size&&items.length?encodePersonCursor(items.at(-1)):''};
 }
 async function authorRole(subjectId){
  return admin?await listedRole(subjectId):null;
 }
 // 댓글 목록·사람 페이지에서 빠지는 글쓴이. 정지·탈퇴 대기·역할 조회 실패는 있는지 없는지 같은 404로 닫는다.
 async function publicAuthorHidden(subjectId,treeOwnerId=null){
  if(!subjectId||subjectId===DELETED_COMMENT_SUBJECT)return true;
  if(typeof communityRepo.isPendingDeletion==='function'){
   const read=communityRepo.isPendingDeletion;
   const pending=read.length>=2?read(productId,subjectId):await read({productId,subjectId});
   if(pending)return true;
  }
  if(typeof communityRepo.isPublicSuspendedOwner==='function'){
   if(communityRepo.isPublicSuspendedOwner(productId,subjectId))return true;
  }else{
   const sanction=await currentSanctionOf(communityRepo,{productId,subjectId,at:now()});
   if(sanction&&PUBLIC_HIDDEN_KINDS.has(sanction.kind))return true;
  }
  const role=await authorRole(subjectId);
  if(treeOwnerId&&isAiTesterRole(role))return (await hideAiFor(treeOwnerId)).comments;
  return role===ROLE_UNKNOWN;
 }
 async function blockedByMe(subjectId,otherId){
  const ids=await communityRepo.listBlockedSubjects({productId,blockerSubjectId:subjectId});
  return Array.isArray(ids)&&ids.includes(otherId);
 }
 const commentMissing=()=>new ApiError(404,'comment_not_found','댓글을 찾을 수 없어요.');
 // 트리 재차단에서만 내가 작성자를 막은 사실을 빼고, 목록에서 빠진 개인 가림과 다른 차단은 다시 확인한다.
 async function recheckTreeBlock(subjectId,comment,share){
  await visibleTreeComment(null,{comment,share});
  const hides=await communityRepo.listViewerHides({productId,subjectId});
  if(hides.some(({kind,id})=>kind==='comment'&&(id===comment.id||id===comment.parentId)))throw commentMissing();
  if(await blockedByMe(comment.subjectId,subjectId))throw commentMissing();
  const parent=comment.parentId?await communityRepo.getComment({productId,commentId:comment.parentId}):null;
  if(comment.parentId&&!parent)throw commentMissing();
  for(const blockedSubjectId of new Set([share.subjectId,parent?.subjectId])){
   if(blockedSubjectId&&blockedSubjectId!==comment.subjectId&&await communityRepo.isBlocked({productId,blockerSubjectId:subjectId,blockedSubjectId}))throw commentMissing();
  }
 }
 // 볼 수 있는 댓글의 글쓴이를 지금 차단(blockOwner)으로 막는다. 못 보는 댓글은 모두 같은 404다.
 service.blockComment=async function blockComment(subjectId,commentId){
  if(!ITEM_ID.test(String(commentId||'')))throw commentMissing();
  const comment=await communityRepo.getComment({productId,commentId});
  if(!comment||comment.status!=='visible')throw commentMissing();
  const role=await authorRole(comment.subjectId);
  if(await publicAuthorHidden(comment.subjectId))throw commentMissing();
  if((comment.targetKind==='moment')&&role===ROLE_TESTER)throw commentMissing();
  const alreadyBlocked=comment.subjectId!==subjectId&&await blockedByMe(subjectId,comment.subjectId);
  if(alreadyBlocked&&comment.targetKind==='moment')return {blocked:true};
  let share;
  try{
   share=comment.targetKind==='moment'
    ?(await publicMoment(comment.shareId,comment.momentId,subjectId,'comment_blocked')).share
    :await activeShare(comment.shareId,alreadyBlocked?null:subjectId,'comment_blocked');
  }catch(error){
   if(error instanceof ApiError)throw commentMissing();
   throw error;
  }
  if(alreadyBlocked){
   await recheckTreeBlock(subjectId,comment,share);
   return {blocked:true};
  }
  if(comment.targetKind==='moment'){
   if(await communityRepo.isBlocked({productId,blockerSubjectId:subjectId,blockedSubjectId:comment.subjectId}))throw commentMissing();
   const hide=await hideAiFor(share.subjectId);
   if(hide?.comments&&isAiTesterRole(role))throw commentMissing();
  }else await visibleTreeComment(subjectId,{comment,share});
  if(comment.subjectId===subjectId)throw new ApiError(400,'cannot_block_self','나를 차단할 수 없어요.');
  await communityRepo.blockOwner({productId,blockerSubjectId:subjectId,blockedSubjectId:comment.subjectId});
  return {blocked:true};
 };
 // 사람 페이지에 공개된 별명으로 막는다. 페이지가 없는 페이지로 답하는 경우는 같은 404다.
 service.blockPerson=async function blockPerson(subjectId,requested){
  const handle=normalizeHandle(requested);
  if(!isPublicOwnerHandle(handle))throw personNotFound();
  const ownerSubjectId=await resolvePublicOwner(handle);
  if(!ownerSubjectId)throw personNotFound();
  if(ownerSubjectId===subjectId)throw new ApiError(400,'cannot_block_self','나를 차단할 수 없어요.');
  const role=await authorRole(ownerSubjectId);
  if(role===ROLE_TESTER||await publicAuthorHidden(ownerSubjectId))throw personNotFound();
  if(await blockedByMe(subjectId,ownerSubjectId))return {blocked:true};
  try{await service.person({handle,viewerSubjectId:subjectId});}
  catch(error){if(error instanceof ApiError&&error.status===404)throw personNotFound();throw error;}
  await communityRepo.blockOwner({productId,blockerSubjectId:subjectId,blockedSubjectId:ownerSubjectId});
  return {blocked:true};
 };
 service.person=async function person(options={}){
  const {person,trees,candidates}=await loadPerson(options);
  const page=personMomentPage(candidates,'',PERSON_MOMENT_LIMIT);
  return {person,trees,moments:page.moments,...(page.nextCursor?{momentsCursor:page.nextCursor}:{})};
 };
 // #2504: 사람 페이지 '순간 모두 보기' — 같은 공개 규칙으로 읽은 순간을 쪽으로 나눠 준다(새 표 없음, 방문 기록 없음).
 service.personMoments=async function personMoments({handle='',cursor='',limit=PERSON_MOMENT_PAGE,viewerSubjectId=null}={}){
  const size=Math.min(PERSON_MOMENT_PAGE_MAX,Math.max(1,Math.trunc(Number(limit))||PERSON_MOMENT_PAGE));
  const {person,candidates}=await loadPerson({handle,viewerSubjectId});
  const page=personMomentPage(candidates,typeof cursor==='string'?cursor:'',size);
  return {handle:person.handle,momentCount:person.momentCount,moments:page.moments,nextCursor:page.nextCursor};
 };
 // #2824 C단계: 사람 프로필(한마디·대표 트리). 표가 없거나 읽지 못하면 자동 대표·자동 소개로 둔다(목록이 죽지 않게).
 async function readProfile(subjectId){
  if(!profileRepo||!subjectId)return null;
  try{return await profileRepo.get({productId,subjectId});}
  catch(error){logServerError(error,'lovetree-people-profile');return null;}
 }
 // 주인이 고른 트리의 살아 있는 공유 가운데 지금 보이는 것(visible) 하나. 못 고르면 null(자동 대표).
 async function chosenShareId(subjectId,profile,visible){
  if(!profile?.repTreeId||!visible?.size)return null;
  const shares=await shareRepo.list({productId,subjectId,activeOnly:true}).catch(()=>[]);
  return shares.find(share=>share.treeId===profile.repTreeId&&visible.has(share.shareId))?.shareId||null;
 }
 async function withOwnerProfiles(people,rows){
  if(!profileRepo||!people.length)return people;
  let profiles;
  try{profiles=await profileRepo.loadMany({productId,subjectIds:people.map(person=>person.subjectId)});}
  catch(error){logServerError(error,'lovetree-people-profile');return people;}
  const visibleOf=new Map();
  for(const row of rows){
   if(!profiles.has(row.subjectId))continue;
   const set=visibleOf.get(row.subjectId)||new Set();
   set.add(row.shareId);visibleOf.set(row.subjectId,set);
  }
  return Promise.all(people.map(async person=>{
   const profile=profiles.get(person.subjectId);
   if(!profile)return person;
   const chosen=await chosenShareId(person.subjectId,profile,visibleOf.get(person.subjectId));
   return {...person,bio:publicBio(profile),...(chosen?{shareId:chosen,representative:'owner'}:{})};
  }));
 }
 // 주인이 지금 둘러보기에 내놓은 트리(트리 아이디 → 카드). 공개·소개 켬·숨김 아님·순간 수 조건은 둘러보기(discover) 그대로다.
 async function exploreTreesOf(subjectId){
  const found=new Map();
  let handle='';
  try{handle=(await handleRepo?.handlesFor?.({productId,subjectIds:[subjectId]}))?.get?.(subjectId)?.handle||'';}catch{handle='';}
  if(!handle)return found;
  const cards=[];
  let cursor='';
  for(let page=0;page<PERSON_TREE_PAGES;page+=1){
   const res=await service.discover({ownerHandle:handle,viewerSubjectId:null,limit:24,cursor});
   cards.push(...res.items);
   if(!res.nextCursor)break;
   cursor=res.nextCursor;
  }
  if(!cards.length)return found;
  const treeOf=new Map((await shareRepo.list({productId,subjectId,activeOnly:true})).map(share=>[share.shareId,share.treeId]));
  for(const card of cards){
   const treeId=treeOf.get(card.shareId);
   if(treeId&&!found.has(treeId))found.set(treeId,{treeId,shareId:card.shareId,title:typeof card.title==='string'?card.title:''});
  }
  return found;
 }
 // 내 프로필 응답: 저장한 한마디(숨김 여부 포함)와 대표 트리, 대표로 고를 수 있는 트리 목록.
 async function myProfileView(subjectId,profile){
  const choices=await exploreTreesOf(subjectId);
  const repTreeId=profile?.repTreeId||null;
  return {
   bio:profile?.bio||null,bioHidden:!!profile?.textHiddenAt,
   representativeTreeId:repTreeId,representativeActive:!!(repTreeId&&choices.has(repTreeId)),
   choices:[...choices.values()]
  };
 }
 service.myProfile=async function myProfile(subjectId){
  await rate(subjectId,'people-profile-read',60);
  return myProfileView(subjectId,await readProfile(subjectId));
 };
 service.saveMyProfile=async function saveMyProfile(subjectId,body){
  await rate(subjectId,'people-profile-write',PROFILE_WRITE_LIMIT);
  if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError(400,'profile_invalid','저장할 내용을 확인해 주세요.');
  const bio=readBio(body.bio),repTreeId=readRepresentativeTreeId(body.representativeTreeId);
  if(bio===undefined&&repTreeId===undefined)throw new ApiError(400,'profile_invalid','저장할 내용을 확인해 주세요.');
  if(!profileRepo)throw new ApiError(503,'profile_unavailable','프로필을 저장할 수 없어요.');
  // 글쓰기 제한·정지 중에는 저장하지 않는다(대표 트리만 바꾸는 것도 같다).
  await assertCanWrite(communityRepo,{productId,subjectId,at:now()});
  if(repTreeId){
   const choices=await exploreTreesOf(subjectId);
   if(!choices.has(repTreeId))throw new ApiError(400,'profile_tree_not_public','둘러보기에 나오는 내 트리만 대표로 고를 수 있어요.');
  }
  const saved=await profileRepo.save({productId,subjectId,bio,repTreeId});
  if(saved?.missing)throw new ApiError(503,'profile_unavailable','프로필을 저장할 수 없어요.');
  discoverListing?.invalidateCounts?.();
  return myProfileView(subjectId,saved);
 };
 // 운영센터: 한마디 숨김·되살림(관리자 전용, 처리 기록을 같은 거래로 남긴다).
 service.profileTextState=async function profileTextState(principal,subjectId){
  if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
  const profile=await readProfile(subjectId);
  return {subjectId,bio:profile?.bio||null,hidden:!!profile?.textHiddenAt,hiddenAt:profile?.textHiddenAt||null};
 };
 service.setProfileTextHidden=async function setProfileTextHidden(principal,subjectId,{hidden,reason}={}){
  if(!admin||await admin.roleFor(principal)!=='admin')throw new ApiError(403,'admin_forbidden','관리자 권한이 필요해요.');
  if(typeof hidden!=='boolean')throw new ApiError(400,'moderation_visibility_invalid','숨김 여부를 확인해 주세요.');
  const note=typeof reason==='string'?reason.trim():'';
  if(note.length>500)throw new ApiError(400,'moderation_reason_invalid','사유는 500자까지만 적을 수 있어요.');
  if(!profileRepo)throw new ApiError(503,'moderation_unavailable','숨기기 기능을 사용할 수 없어요.');
  const result=await profileRepo.setTextHidden({productId,subjectId,hidden,actorSubjectId:principal.subjectId,reason:note||null});
  if(result?.missing)throw new ApiError(503,'moderation_unavailable','숨기기 기능을 사용할 수 없어요.');
  if(!result?.found)throw new ApiError(404,'profile_not_found','프로필을 찾을 수 없어요.');
  return {targetType:'member',targetId:subjectId,hidden,changed:!!result.changed};
 };
 // #2824 A: 사람 중심 둘러보기 — 사람당 한 장(대표 트리는 자동), 새 사람 자리, AI 명예회원 상한.
 // 공개 조건은 트리 목록(discover)과 같은 길을 그대로 지난다. 응답의 사람 표시는 공개 아이디(owner.handle)뿐이고
 // 한마디(bio)는 C단계 전까지 항상 null이다. following은 로그인한 사람에게만 싣는다.
 service.people=async function people({cursor='',limit=PEOPLE_PAGE,viewerSubjectId=null,sort='latest',followOnly=false,view=null,viewBundle=false,region=''}={}){
  const size=Math.min(PEOPLE_PAGE_MAX,Math.max(1,Math.trunc(Number(limit))||PEOPLE_PAGE));
  const popular=sort==='popular';
  const mode=followOnly?'follow':popular?'popular':'latest';
  const empty=()=>({items:[],nextCursor:null,counts:{people:0}});
  if(followOnly&&!viewerSubjectId)return empty();
  // 보는 사람이 그만 보기로 가린 사람·트리(회원은 서버 목록) — 그 사람에게만 뺀다.
  const hiddenTrees=new Set(),hiddenOwners=new Set();
  if(viewerSubjectId&&typeof communityRepo.listViewerHides==='function'){
   for(const row of await communityRepo.listViewerHides({productId,subjectId:viewerSubjectId})||[]){
    if(row?.kind==='tree')hiddenTrees.add(String(row.id));
    else if(row?.kind==='owner')hiddenOwners.add(String(row.id).toLowerCase());
   }
  }
  const at=now();
  const arrange=async rows=>{
   const visible=hiddenTrees.size||hiddenOwners.size
    ?rows.filter(row=>!hiddenTrees.has(row.shareId)&&!(row.handle&&hiddenOwners.has(row.handle.toLowerCase())))
    :rows;
   const mixed=mixPeople(groupPeople(visible,{popular}),{limit:size,now:at,cursor:typeof cursor==='string'?cursor:'',mode});
   // #2824 C: 고른 사람들의 프로필만 읽어(기본 키) 주인이 고른 대표 트리가 지금 보이면 그것으로 바꾼다.
   // 순서·커서는 자동 대표로 정한 그대로 둔다 — 대표를 바꿔도 다음 쪽에 같은 사람이 다시 나오지 않는다.
   const people=await withOwnerProfiles(mixed.people,visible);
   return {shareIds:people.map(person=>person.shareId),nextCursor:mixed.nextCursor,people,total:mixed.total};
  };
  const found=await service.discover({limit:size,viewerSubjectId,sort:popular?'popular':'latest',followOnly,view,viewBundle,region,people:{arrange}});
  if(found.needsCountry)return {...empty(),needsCountry:true};
  const picked=found.picked;
  if(!picked)return empty();
  // 팔로우 범위는 모두 팔로우한 사람이다. 전체 범위는 내 팔로우 목록(공개 아이디)과 견준다.
  const followed=!viewerSubjectId||followOnly||!followRepo?null
   :new Set((await followRepo.list({productId,followerSubjectId:viewerSubjectId})).map(row=>row.handle));
  const cards=new Map(found.items.map(item=>[item.shareId,item]));
  const items=[];
  for(const person of picked.people){
   const card=cards.get(person.shareId);
   if(!card)continue; // 고른 뒤 그 사이에 내려간 트리 — 이 쪽에서만 빠진다.
   const handle=card.owner?.handle||person.handle||null;
   items.push({
    owner:{handle,aiTester:!!person.ai,...(card.owner?.characterId?{characterId:card.owner.characterId}:{})},bio:person.bio||null,treeCount:person.treeCount,
    lastActivityAt:new Date(person.lastActivityAt).toISOString(),fresh:!!person.fresh,
    ...(viewerSubjectId?{following:followOnly||!!(handle&&followed?.has(handle))}:{}),
    representative:person.representative==='owner'?'owner':'auto',card
   });
  }
  return {items,nextCursor:picked.nextCursor,counts:{people:picked.total},...(found.regionFew!==undefined?{regionFew:found.regionFew}:{})};
 };
 // #1443 2단계: 공개 아이디 하나의 공개 방문은 먼저 이 사람의 공개·차단 규칙으로 찾아 읽는다.
 // optional readVisit는 운영 share-service와의 순환 import를 피하려고 index에서 주입한다.
 service.readOwnerVisit=async function readOwnerVisit({handle:requested='',viewer={}}={}){
  const handle=normalizeHandle(requested);
  if(!isPublicOwnerHandle(handle))throw personNotFound();
  const subjectId=await resolvePublicOwner(handle);
  if(!subjectId)throw personNotFound();
  const viewerSubjectId=typeof viewer.subjectId==='string'?viewer.subjectId:null;
  let blocked=false;
  if(viewerSubjectId){
   try{blocked=await communityRepo.isBlocked({productId,blockerSubjectId:viewerSubjectId,blockedSubjectId:subjectId})===true
     ||await communityRepo.isBlocked({productId,blockerSubjectId:subjectId,blockedSubjectId:viewerSubjectId})===true;}
   catch{throw shareBlockUnavailable();}
  }
  if(blocked)throw personNotFound();
  const found=await service.discover({ownerHandle:handle,viewerSubjectId,limit:24});
  const first=found.items?.[0];
  if(!first||typeof readVisit!=='function')throw personNotFound();
  const answer=await readVisit({shareId:first.shareId,visitor:viewer});
  return {answer,handle,shareId:first.shareId};
 };
 return service;
}

export function createCommunityHandler({authenticate,service,productId,rateLimiter=null,clientIpTrusted=false,onUsage=null}){
 const thumbSizeClient=createYoutubeThumbSizeClient();
 // #2407 3단계: 검색 개수만 넘긴다(검색어 원문은 넘기지 않는다). 실패해도 응답을 막지 않는다.
 const emitUsage=(metric)=>{try{onUsage?.(metric);}catch{/* 무시 */}};
 const publicRead=(who,request,scope,cost=1)=>rateRequest(rateLimiter,{productId,scope,cost,subjectId:who?.subjectId??null,
  clientIp:trustedClientIp(request,clientIpTrusted),
  accountWindows:REQUEST_RATE_LIMITS.publicRead.account,ipWindows:REQUEST_RATE_LIMITS.publicRead.ip});
 const selfWrite=who=>rateRequest(rateLimiter,{productId,scope:'self-write',subjectId:who.subjectId,...REQUEST_RATE_LIMITS.selfWrite});
 async function principal(request,required=true){
  try{return parsePrincipal(await authenticate(request),productId);}
  catch(error){if(!required&&error instanceof ApiError&&error.status===401)return null;if(error instanceof ApiError)throw error;throw new ApiError(503,'auth_unavailable','로그인 연결에 문제가 생겼어요.');}
 }
 async function handle(request){
  const path=String(request?.path||''),method=request?.method||'GET',query=request?.query||new URLSearchParams();
  if(path==='/api/community/stages/popular'&&method==='GET'){
   const who=await principal(request,false);
   return {status:200,body:await service.popularStages(who?.subjectId??null),headers:NO_STORE};
  }
  const momentStage=path.match(/^\/api\/community\/shares\/([A-Za-z0-9_-]{20,64})\/moments\/([A-Za-z0-9_-]{1,80})\/stage$/);
  if(momentStage&&method==='GET'){
   const who=await principal(request,false);
   return {status:200,body:await service.momentStage({viewerSubjectId:who?.subjectId??null,shareId:momentStage[1],momentId:momentStage[2]}),headers:NO_STORE};
  }
  const sameMoment=path.match(/^\/api\/community\/shares\/([A-Za-z0-9_-]{20,64})\/moments\/([A-Za-z0-9_-]{1,80})\/same-moment(\/trees)?$/);
  if(sameMoment&&method==='GET'){
   const who=await principal(request,false);
   await rateRequest(rateLimiter,{productId,scope:'same-moment-read',subjectId:who?.subjectId??null,
    clientIp:trustedClientIp(request,clientIpTrusted),
    accountWindows:REQUEST_RATE_LIMITS.visitRead.account,ipWindows:REQUEST_RATE_LIMITS.visitRead.ip});
   return {status:200,body:await (sameMoment[3]?service.sameMomentTrees:service.sameMoment)({viewerSubjectId:who?.subjectId??null,
    shareId:sameMoment[1],momentId:sameMoment[2]}),headers:NO_STORE};
  }  const stageDetail=path.match(/^\/api\/community\/stages\/([A-Za-z0-9_-]{1,80})$/);
  if(stageDetail&&method==='GET'){
   const who=await principal(request,false);
   return {status:200,body:await service.stageDetail({viewerSubjectId:who?.subjectId??null,stageId:stageDetail[1],
    currentShareId:query.get('currentShareId'),afterShareId:query.get('cursor')}),headers:NO_STORE};
  }
  const stageVote=path.match(/^\/api\/community\/stages\/([A-Za-z0-9_-]{1,80})\/vote$/);
  if(stageVote&&(method==='PUT'||method==='DELETE')){
   const who=await principal(request);
   const result=await service.voteStage(who.subjectId,stageVote[1],method==='PUT');
   return {status:method==='PUT'?200:204,body:result,headers:NO_STORE};
  }
  // #1426: private follow APIs. Only the authenticated viewer can read their own list/status.
  if(path==='/api/community/me/follows'&&method==='GET'){
   const who=await principal(request);
   return {status:200,body:await service.myFollows(who.subjectId),headers:NO_STORE};
  }
  // #2824 C: 내 프로필(한마디·대표 트리) — 로그인한 본인 것만 읽고 바꾼다.
  if(path==='/api/community/me/profile'&&method==='GET'){
   const who=await principal(request);
   return {status:200,body:{profile:await service.myProfile(who.subjectId)},headers:NO_STORE};
  }
  if(path==='/api/community/me/profile'&&method==='PUT'){
   const who=await principal(request),body=jsonBody(request);
   return {status:200,body:{profile:await service.saveMyProfile(who.subjectId,body)},headers:NO_STORE};
  }
  const follow=path.match(/^\/api\/community\/follows\/([A-Za-z0-9_-]{3,20})$/);
  if(follow&&['GET','PUT','DELETE'].includes(method)){
   const who=await principal(request),handle=follow[1];
   const body=method==='GET'?await service.followingHandle(who.subjectId,handle)
    :method==='PUT'?await service.followHandle(who.subjectId,handle)
    :await service.unfollowHandle(who.subjectId,handle);
   return {status:200,body,headers:NO_STORE};
  }
  // #1443 2단계 방문하기 — 사람 아이디로 공개 트리의 방문 데이터를 읽는다.
  const ownerVisit=path.match(/^\/api\/public\/people\/([^/]+)\/visit$/);
  if(ownerVisit&&method==='GET'){
   const who=await principal(request,false);
   await rateRequest(rateLimiter,{productId,scope:'owner-visit-read',subjectId:who?.subjectId??null,
    clientIp:trustedClientIp(request,clientIpTrusted),
    accountWindows:REQUEST_RATE_LIMITS.visitRead.account,ipWindows:REQUEST_RATE_LIMITS.visitRead.ip});
   let handle='';
   try{handle=decodeURIComponent(ownerVisit[1]);}catch{handle='';}
   const result=await service.readOwnerVisit({handle,viewer:who?.subjectId?{subjectId:who.subjectId}: {}});
   return {status:200,body:result.answer.body,headers:NO_STORE};
  }
  // #1443 개인 페이지 — 로그인 없이 읽는다. 로그인했으면 차단 관계를 양쪽으로 적용한다. 없는 페이지는 모두 같은 404다.
  // #2504: 사람 페이지 '순간 모두 보기' — 로그인 없이 읽고, 없는 사람은 사람 페이지와 같은 404다.
  const personMoments=path.match(/^\/api\/public\/people\/([^/]+)\/moments$/);
  if(personMoments&&method==='GET'){
   const who=await principal(request,false);
   await rateRequest(rateLimiter,{productId,scope:'person-read',subjectId:who?.subjectId??null,
    clientIp:trustedClientIp(request,clientIpTrusted),
    accountWindows:REQUEST_RATE_LIMITS.visitRead.account,ipWindows:REQUEST_RATE_LIMITS.visitRead.ip});
   let handle='';
   try{handle=decodeURIComponent(personMoments[1]);}catch{handle='';}
   return {status:200,body:await service.personMoments({handle,cursor:String(query.get('cursor')||''),limit:query.get('limit')||'',viewerSubjectId:who?.subjectId??null}),headers:NO_STORE};
  }
  const person=path.match(/^\/api\/public\/people\/([^/]+)$/);
  if(person&&method==='GET'){
   const who=await principal(request,false);
   await rateRequest(rateLimiter,{productId,scope:'person-read',subjectId:who?.subjectId??null,
    clientIp:trustedClientIp(request,clientIpTrusted),
    accountWindows:REQUEST_RATE_LIMITS.visitRead.account,ipWindows:REQUEST_RATE_LIMITS.visitRead.ip});
   let handle='';
   try{handle=decodeURIComponent(person[1]);}catch{handle='';}
   return {status:200,body:await service.person({handle,viewerSubjectId:who?.subjectId??null}),headers:NO_STORE};
  }
  // #627 3단계 '다른 팬 보기' — 공개 경로라 로그인 없이도 부른다. 로그인했으면 자기 트리·차단 관계를 뺀다.
  if(path==='/api/public/tag-moments'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'public-tag-moments');return {status:200,body:await service.tagMoments({tag:String(query.get('tag')||''),viewerSubjectId:who?.subjectId||null}),headers:NO_STORE};}
  // #818 1단계: 같은 노래의 다른 무대 추천(읽기 전용·공개만). 담은 사람 정보는 응답에 넣지 않는다.
  if(path==='/api/public/fan-picks'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'public-fan-picks');return {status:200,body:await service.fanPicks({momentId:String(query.get('momentId')||''),shareId:String(query.get('shareId')||''),videoId:String(query.get('videoId')||''),tag:String(query.get('tag')||''),excludeVideoId:String(query.get('excludeVideoId')||''),viewerSubjectId:who?.subjectId||null,limit:query.get('limit')||FAN_PICKS_LIMIT}),headers:NO_STORE};}
  // #2368 1단계: 같은 노래의 다른 공개 순간(읽기 전용·공개만). 응답에는 주인 아이디(handle)만 넣는다.
  if(path==='/api/public/same-song-moments'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'public-same-song-moments');return {status:200,body:await service.sameSongMoments({momentId:String(query.get('momentId')||''),shareId:String(query.get('shareId')||''),videoId:String(query.get('videoId')||''),excludeVideoId:String(query.get('excludeVideoId')||''),viewerSubjectId:who?.subjectId||null,limit:query.get('limit')||6}),headers:NO_STORE};}
  // 세로 실측은 서버가 대신 한다 — 가로 영상의 oardefault 404가 화면 콘솔에 남지 않는다.
  const thumbSize=path.match(/^\/api\/public\/youtube-thumb\/([A-Za-z0-9_-]{11})$/);
  if(thumbSize&&method==='GET'){
   try{return {status:200,body:await thumbSizeClient.measure(thumbSize[1]),headers:{...NO_STORE,'cache-control':'public, max-age=3600'}};}
   catch(error){if(error instanceof ApiError)return {status:error.status,body:{error:{code:error.code,message:error.message}},headers:NO_STORE};throw error;}
  }
  // #3063 리모네 순간 찾기 — 공개 순간을 글자로 찾는다. 로그인 없이도 읽고, 찾는 말은 주소·기록에 남기지 않는다(본문).
  if(path==='/api/public/moment-search'&&method==='POST'){
   const who=await principal(request,false);
   await publicRead(who,request,'public-moment-search');
   if(typeof request.body==='string'&&request.body.length>4096)throw new ApiError(400,'invalid_search','찾을 낱말을 확인해 주세요.');
   const body=jsonBody(request);
   return {status:200,body:await service.searchMoments({words:body?.words,viewerSubjectId:who?.subjectId||null}),headers:NO_STORE};
  }
  // #1025: 공개 세로 순간 무작위 조회(로그인 없이도 부른다). exclude=쉼표로 구분한 본 영상 id.
  // #3135: 트리 여럿을 한 번에 묻는 길. 횟수는 물은 트리 수만큼 세어 하나씩 물을 때와 같다.
  if(path==='/api/public/moments'&&method==='GET'&&query.has('shareIds')){
   const {asked,shareIds}=readShareIds(query.get('shareIds')),who=await principal(request,false);
   await publicRead(who,request,'public-moments',asked);
   return {status:200,body:await service.momentsOfShares({shareIds,each:query.get('each')||MOMENT_FEED_LIMIT,viewerSubjectId:who?.subjectId||null,orientation:query.get('orientation')||'portrait'}),headers:NO_STORE};
  }
  if(path==='/api/public/moments'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'public-moments');return {status:200,body:await service.moments({limit:query.get('limit')||MOMENT_FEED_LIMIT,exclude:String(query.get('exclude')||'').split(',').map(x=>x.trim()).filter(Boolean),tag:String(query.get('tag')||''),viewerSubjectId:who?.subjectId||null,shareId:query.get('shareId'),ownerHandle:query.get('owner'),followOnly:query.get('scope')==='follow',orientation:query.get('orientation')||'portrait',region:query.get('region')||''}),headers:NO_STORE};}
  // #3063: 공개 순위 — 순간 마음·트리 표·러비 팔로워. 공개 읽기와 같은 한도·로그인 없이 읽기.
  if(path==='/api/community/ranks'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'community-ranks');return {status:200,body:await service.ranks({viewerSubjectId:who?.subjectId??null,kind:String(query.get('kind')||'moments'),span:String(query.get('span')||'all')}),headers:NO_STORE};}
  if(path==='/api/community/person-fans'&&method==='GET'){const who=await principal(request);await publicRead(who,request,'community-person-fans');return {status:200,body:await service.personFans({viewerSubjectId:who.subjectId,person:String(query.get('person')||'').slice(0,40)}),headers:NO_STORE};}
  if(path==='/api/community/stats'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'community-stats');return {status:200,body:await service.discoverTotals(),headers:{...NO_STORE,'cache-control':'public, max-age=60'}};}
  // #3135: 사이트맵용 공개 트리 번호와 고친 때(손님 읽기). 들어가고 빠지는 조건은 둘러보기 목록과 같다.
  if(path==='/api/community/sitemap-shares'&&method==='GET'){
   const who=await principal(request,false);await publicRead(who,request,'community-sitemap-shares');
   return {status:200,body:await service.sitemapShares({limit:query.get('limit')??undefined,cursor:query.get('cursor')||''}),headers:NO_STORE};
  }
  if(path==='/api/community/shares'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'community-shares');const body=await service.discover({query:query.get('q')||'',emotion:query.get('emotion')||'',artistGroup:query.get('artist')||'',cursor:query.get('cursor')||'',limit:query.get('limit')||12,viewerSubjectId:who?.subjectId||null,sort:query.get('sort')||'latest',ownerHandle:query.get('owner')||'',followOnly:query.get('scope')==='follow',view:query.get('view'),viewBundle:query.get('viewBundle')==='1',region:query.get('region')||''});
   // #2407 3단계: 검색은 q가 있을 때만, 결과 없음은 커서 없는 첫 페이지의 빈 목록에서만 센다.
   if(String(query.get('q')||'').trim()){emitUsage('explore_search');if(!(query.get('cursor')||'')&&Array.isArray(body?.items)&&body.items.length===0)emitUsage('explore_search_empty');}
   return {status:200,body,headers:NO_STORE};}
  // #2824 A: 사람 목록 — 전체 범위는 로그인 없이도 읽고, 팔로우 범위(scope=follow)는 로그인해야 한다.
  if(path==='/api/community/people'&&method==='GET'){
   const followOnly=query.get('scope')==='follow';
   const who=await principal(request,followOnly);
   await publicRead(who,request,'community-people');
   const body=await service.people({cursor:String(query.get('cursor')||''),limit:query.get('limit')||'',viewerSubjectId:who?.subjectId||null,sort:query.get('sort')||'latest',followOnly,view:query.get('view'),viewBundle:query.get('viewBundle')==='1',region:query.get('region')||''});
   return {status:200,body,headers:NO_STORE};
  }
  // #2440 2단계: 나라별 트리 수 목록(코드·개수만 내려 준다 — 개인의 나라는 없다).
  if(path==='/api/community/regions'&&method==='GET'){const who=await principal(request,false);await publicRead(who,request,'community-regions');return {status:200,body:await service.discoverRegions(),headers:NO_STORE};}
  // #1865 3단계: 내 트리의 공개 주소 — 로그인 전용, 본인 것만(요청 인자로 다른 계정을 고르지 못한다).
  if(path==='/api/community/me/public-trees'&&method==='GET'){
   const who=await principal(request);
   const assist=String(request?.headers?.['x-lt-assist']||'')==='1'&&typeof service.assistPublicTrees==='function';
   return {status:200,body:await (assist?service.assistPublicTrees(who.subjectId):service.myPublicTrees(who.subjectId)),headers:NO_STORE};
  }
  // #1356 2단계 '내 순간': 로그인 전용. 본인 작업공간의 세로 순간만 준다(타인 지정 인자는 무시).
  if(path==='/api/community/me/moments'&&method==='GET'){const who=await principal(request);return {status:200,body:await service.myMoments(who.subjectId,{limit:query.get('limit')||MOMENT_FEED_LIMIT,exclude:String(query.get('exclude')||'').split(',').map(x=>x.trim()).filter(Boolean),orientation:query.get('orientation')||'portrait'}),headers:NO_STORE};}
  if(path==='/api/community/me/blocks'&&method==='GET'){const who=await principal(request);return {status:200,body:await service.blockedOwners(who.subjectId),headers:NO_STORE};}
  const commentBlock=path.match(/^\/api\/community\/comments\/([A-Za-z0-9_-]{1,80})\/block$/);
  if(commentBlock&&method==='POST'){const who=await principal(request);await selfWrite(who);return {status:200,body:await service.blockComment(who.subjectId,commentBlock[1]),headers:NO_STORE};}
  const personBlock=path.match(/^\/api\/community\/people\/([^/]+)\/block$/);
  if(personBlock&&method==='POST'){const who=await principal(request);await selfWrite(who);let handle='';try{handle=decodeURIComponent(personBlock[1]);}catch{handle='';}return {status:200,body:await service.blockPerson(who.subjectId,handle),headers:NO_STORE};}
  // #1918 10번: 숨긴 공개자 풀기 — 공개 아이디로 찾는다.
  const blockedOwner=path.match(/^\/api\/community\/me\/blocks\/([^/]+)$/);
  if(blockedOwner&&method==='DELETE'){const who=await principal(request);await selfWrite(who);let handle='';try{handle=decodeURIComponent(blockedOwner[1]);}catch{handle='';}return {status:200,body:await service.unblockHandle(who.subjectId,handle),headers:NO_STORE};}
  // #1918 40번: 회원의 그만 보기 목록(서버 저장). 기기 목록을 한 번에 더하는 길도 둔다.
  if(path==='/api/community/me/viewer-hides'&&method==='GET'){const who=await principal(request);return {status:200,body:await service.viewerHides(who.subjectId),headers:NO_STORE};}
  if(path==='/api/community/me/viewer-hides'&&method==='DELETE'){const who=await principal(request);await selfWrite(who);return {status:200,body:await service.clearViewerHides(who.subjectId),headers:NO_STORE};}
  const viewerHide=path.match(/^\/api\/community\/me\/viewer-hides\/([^/]+)\/([^/]+)$/);
  if(viewerHide&&(method==='PUT'||method==='DELETE')){
   const who=await principal(request);await selfWrite(who);let itemId='';try{itemId=decodeURIComponent(viewerHide[2]);}catch{itemId='';}
   if(method==='DELETE')return {status:200,body:await service.removeViewerHide(who.subjectId,viewerHide[1],itemId),headers:NO_STORE};
   const body=jsonBody(request);return {status:200,body:await service.setViewerHide(who.subjectId,viewerHide[1],itemId,{title:typeof body?.title==='string'?body.title:'',at:Number(body?.at)}),headers:NO_STORE};
  }
  if(path==='/api/community/me/favorites'&&method==='GET'){const who=await principal(request);return {status:200,body:{shareIds:await service.favorites(who.subjectId)},headers:NO_STORE};}
  // #2246·#2249: AI 회원 반응 받기 설정(로그인 전용, 본인 것만). 기본값은 받음·모두 받기다.
  // PUT은 {receiveAi?, scope?} — 바뀐 칸만 보내면 되고 둘 중 하나는 있어야 한다(옛 화면의 {receiveAi}만도 그대로 된다).
  if(path==='/api/community/me/ai-reactions'&&method==='GET'){const who=await principal(request);const settings=await service.aiReactionSettings(who.subjectId);return {status:200,body:{receiveAi:settings.receiveAi,scope:settings.scope},headers:NO_STORE};}
  if(path==='/api/community/me/ai-reactions'&&(method==='PUT'||method==='POST')){
   const who=await principal(request),body=jsonBody(request);
   await selfWrite(who);
   const hasReceive=body&&Object.hasOwn(body,'receiveAi'),hasScope=body&&Object.hasOwn(body,'scope');
   if((!hasReceive&&!hasScope)||(hasReceive&&typeof body.receiveAi!=='boolean')||(hasScope&&!isAiReactionScope(body.scope)))throw new ApiError(400,'ai_reaction_pref_invalid','받기 설정을 확인해 주세요.');
   const settings=await service.setAiReactionSettings(who.subjectId,{...(hasReceive?{receiveAi:body.receiveAi}:{}),...(hasScope?{scope:body.scope}:{})});
   return {status:200,body:{receiveAi:settings.receiveAi,scope:settings.scope},headers:NO_STORE};
  }
  const treeCommentReport=path.match(/^\/api\/community\/shares\/([A-Za-z0-9_-]{20,64})\/comments\/([A-Za-z0-9_-]{1,80})\/report$/);
  if(treeCommentReport&&method==='POST'){
   const who=await principal(request);
   const [,shareId,commentId]=treeCommentReport;
   const report=await service.reportTreeComment(who.subjectId,shareId,commentId,jsonBody(request).reason,clientKey(request));
   return {status:201,body:{report},headers:NO_STORE};
  }
  // #2351 2단계: 순간 자체 신고(로그인 필수). 순간 댓글 신고 경로는 순간 핸들러가 먼저 맡는다.
  const momentReport=path.match(/^\/api\/community\/shares\/([A-Za-z0-9_-]{20,64})\/moments\/([A-Za-z0-9_-]{1,80})\/report$/);
  if(momentReport&&method==='POST'){const who=await principal(request),body=jsonBody(request);return {status:201,body:{report:await service.reportMoment(who.subjectId,momentReport[1],momentReport[2],body.reason,clientKey(request))},headers:NO_STORE};}
  if(path==='/api/community/admin/reports'&&method==='GET'){const who=await principal(request);return {status:200,body:{reports:await service.reports(who)},headers:NO_STORE};}
  if(path==='/api/community/admin/ai-reviews'&&method==='GET'){const who=await principal(request);return {status:200,body:{reviews:await service.aiReviews(who)},headers:NO_STORE};}
  const aiReview=path.match(/^\/api\/community\/admin\/ai-reviews\/(share|moment|comment)\/((?:[a-z]{2}\.)?[A-Za-z0-9_-]{1,128})\/resolve$/);
  if(aiReview&&method==='POST'){const who=await principal(request),body=jsonBody(request);return {status:200,body:{review:await service.resolveAiReview(who,aiReview[1],aiReview[2],body)},headers:NO_STORE};}
  const moderate=path.match(/^\/api\/community\/admin\/reports\/([^/]+)$/);
  if(moderate&&method==='PATCH'){const who=await principal(request),body=jsonBody(request);return {status:200,body:{report:await service.moderate(who,moderate[1],body)},headers:NO_STORE};}
  // #2351 1단계: 신고 없이 바로 숨기기·되돌리기(관리자 전용). 본문은 {hidden:boolean, reason?:string(500자 이하)}.
  const directMoment=path.match(/^\/api\/community\/admin\/shares\/([A-Za-z0-9_-]{20,64})\/moments\/([A-Za-z0-9_-]{1,80})\/visibility$/);
  if(directMoment&&method==='PATCH'){const who=await principal(request),body=jsonBody(request);return {status:200,body:{moderation:await service.hideMomentDirect(who,directMoment[1],directMoment[2],body)},headers:NO_STORE};}
  const directShare=path.match(/^\/api\/community\/admin\/shares\/([A-Za-z0-9_-]{20,64})\/visibility$/);
  if(directShare&&method==='PATCH'){const who=await principal(request),body=jsonBody(request);return {status:200,body:{moderation:await service.hideTreeDirect(who,directShare[1],body)},headers:NO_STORE};}
  const directComment=path.match(/^\/api\/community\/admin\/comments\/([A-Za-z0-9_-]{1,80})\/visibility$/);
  if(directComment&&method==='PATCH'){const who=await principal(request),body=jsonBody(request);return {status:200,body:{moderation:await service.hideCommentDirect(who,directComment[1],body)},headers:NO_STORE};}
  // #2351 3단계 보완: 보기 전용 관리자 키(#2508 사용량 읽기 키)는 커뮤니티 관리자 경로를 하나도 열지 않는다 — 늘 403.
  if(path.startsWith('/api/community/admin/')&&request?.headers?.[ADMIN_READ_KEY_HEADER])throw new ApiError(403,'admin_read_only_key','보기 전용 키로는 이 관리자 기능을 쓸 수 없어요.');
  // #2824 C: 운영센터 한마디 숨김·되살림. 본문은 {hidden:boolean, reason?:string(500자 이하)}.
  const profileVisibility=path.match(/^\/api\/community\/admin\/people\/([A-Za-z0-9_-]{1,128})\/profile-visibility$/);
  if(profileVisibility&&method==='GET'){const who=await principal(request);return {status:200,body:{profile:await service.profileTextState(who,profileVisibility[1])},headers:NO_STORE};}
  if(profileVisibility&&method==='PUT'){const who=await principal(request),body=jsonBody(request);return {status:200,body:{moderation:await service.setProfileTextHidden(who,profileVisibility[1],body)},headers:NO_STORE};}
  if(path==='/api/community/admin/sanctions'&&method==='GET'){const who=await principal(request);return {status:200,body:{sanctions:await service.sanctionOverview(who)},headers:NO_STORE};}
  const appealDecide=path.match(/^\/api\/community\/admin\/sanction-appeals\/([0-9]{1,18})\/decide$/);
  if(appealDecide&&method==='POST'){const who=await principal(request),body=jsonBody(request);return {status:200,body:await service.decideAppeal(who,appealDecide[1],body),headers:NO_STORE};}
  // 회원 본인의 제재·이의 신청(로그인 필수, 본인 것만).
  if(path==='/api/community/me/sanction'&&method==='GET'){const who=await principal(request);return {status:200,body:await service.mySanction(who.subjectId),headers:NO_STORE};}
  if(path==='/api/community/me/sanction/appeal'&&method==='POST'){const who=await principal(request),body=jsonBody(request);return {status:201,body:await service.appealSanction(who.subjectId,body),headers:NO_STORE};}
  const memberSanctionLift=path.match(/^\/api\/community\/admin\/members\/([A-Za-z0-9_-]{1,128})\/sanctions\/lift$/);
  if(memberSanctionLift&&method==='POST'){const who=await principal(request),body=jsonBody(request);return {status:200,body:{sanction:await service.liftSanction(who,memberSanctionLift[1],body)},headers:NO_STORE};}
  const memberSanction=path.match(/^\/api\/community\/admin\/members\/([A-Za-z0-9_-]{1,128})\/sanctions$/);
  if(memberSanction&&method==='POST'){const who=await principal(request),body=jsonBody(request);return {status:201,body:{sanction:await service.sanctionMember(who,memberSanction[1],body)},headers:NO_STORE};}
  if(memberSanction&&method==='GET'){const who=await principal(request);return {status:200,body:{sanctions:await service.memberSanctions(who,memberSanction[1])},headers:NO_STORE};}
  const comments=path.match(/^\/api\/community\/shares\/([^/]+)\/comments$/);
  if(comments){if(method==='GET'){const who=await principal(request,false);const page=await service.commentsPage(comments[1],who?.subjectId||null,{before:query.get('before')||'',includeDeleted:query.get('includeDeleted')==='1'});return {status:200,body:{comments:page.comments,nextBefore:page.nextBefore},headers:NO_STORE};}if(method==='POST'){const who=await principal(request),body=jsonBody(request);return {status:201,body:{comment:await service.comment(who.subjectId,comments[1],body.body,clientKey(request),body.parentId,body.sec)},headers:NO_STORE};}}
  const socialStats=path.match(/^\/api\/community\/shares\/([A-Za-z0-9_-]{20,64})\/stats$/);
  if(socialStats&&method==='GET'){
   const who=await principal(request,false);
   return {status:200,body:{stats:await service.socialStats(socialStats[1],who?.subjectId||null)},headers:NO_STORE};
  }
  const commentItem=path.match(/^\/api\/community\/(?:shares\/([A-Za-z0-9_-]{20,64})\/(?:moments\/([A-Za-z0-9_-]{1,80})\/)?)?comments\/([A-Za-z0-9_-]{1,80})$/);
  if(commentItem&&(method==='PATCH'||method==='DELETE')){
   const who=await principal(request);
   const [,shareId,momentId='',commentId]=commentItem,scope=shareId?{shareId,momentId}:null;
   const body=method==='DELETE'?await service.deleteComment(who.subjectId,commentId,scope)
    : {comment:await service.updateComment(who.subjectId,commentId,jsonBody(request).body,scope)};
   return {status:200,body,headers:NO_STORE};
  }
  const commentRestore=path.match(/^\/api\/community\/(?:shares\/([A-Za-z0-9_-]{20,64})\/(?:moments\/([A-Za-z0-9_-]{1,80})\/)?)?comments\/([A-Za-z0-9_-]{1,80})\/restore$/);
  if(commentRestore&&method==='POST'){
   const who=await principal(request);
   const [,shareId,momentId='',commentId]=commentRestore,scope=shareId?{shareId,momentId}:null;
   return {status:200,body:{comment:await service.restoreDeletedComment(who.subjectId,commentId,scope)},headers:NO_STORE};
  }
  const action=path.match(/^\/api\/community\/shares\/([^/]+)\/(favorite|reaction|report|block)$/);
  if(action){const who=await principal(request),[,shareId,kind]=action;if(kind==='favorite'&&(method==='PUT'||method==='DELETE'))return {status:200,body:{stats:await service.favorite(who.subjectId,shareId,method==='PUT')},headers:NO_STORE};if(kind==='reaction'&&(method==='PUT'||method==='DELETE')){let reactionKind='heart';if(method==='PUT'){try{const body=jsonBody(request);reactionKind=(body&&typeof body==='object'&&typeof body.kind==='string'&&body.kind.trim()!==''?body.kind.trim():'heart');}catch{reactionKind='heart';}}else{const q=String(request?.query?.get?.('kind')||'').trim();reactionKind=q||'heart';}return {status:200,body:{stats:await service.react(who.subjectId,shareId,method==='PUT',reactionKind)},headers:NO_STORE};}if(kind==='report'&&method==='POST'){const body=jsonBody(request);return {status:201,body:{report:await service.report(who.subjectId,shareId,body.reason,clientKey(request))},headers:NO_STORE};}if(kind==='block'&&method==='POST'){await selfWrite(who);return {status:200,body:await service.block(who.subjectId,shareId),headers:NO_STORE};}if(kind==='block'&&method==='DELETE'){await selfWrite(who);return {status:200,body:await service.unblock(who.subjectId,shareId),headers:NO_STORE};}}
  throw new ApiError(404,'not_found','요청을 찾을 수 없어요.');
 }
 return async request=>{try{return await handle(request);}catch(error){if(error instanceof ApiError)return {status:error.status,body:{error:{code:error.code,message:error.message,...(error.details||{})}},headers:retryAfterHeaders(NO_STORE,error)};logServerError(error,'lovetree-community');return {status:500,body:{error:{code:'internal_error',message:'서버에서 처리하지 못했어요.'}},headers:NO_STORE};}};
}
