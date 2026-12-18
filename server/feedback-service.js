import { logServerError } from './error-log.js';
import {ApiError} from './errors.js';
import {parsePrincipal} from './principal.js';
import {loadPublicHandles} from './public-comment.js';
import {createRateLimiter, rateRequest, REQUEST_RATE_LIMITS, retryAfterHeaders, trustedClientIp} from './rate-limit.js';
import {ROLE_ADMIN, ROLE_AI_CUSTOMER} from './admin-roles.js';
import {audienceForRole} from './ops-notify.js';
import {OPS_INGEST_PATH} from './proxy-proof.js';

/**
 * 고객 의견 창구 (#540) + 2차 관리자 게시판.
 *
 * 1차: 로그인·로그아웃 모두 의견을 받는다(개인정보 가림, 로그아웃 10분 3회).
 * 2차: AI 고객은 '오늘 사용 일지'를 게시판 글쓰기로 쓴다(하루 한 건, 다시 쓰면 고치기).
 *      관리자 화면은 게시판 — 목록·상세·답글(고객 답변/내부 메모)·페르소나.
 *  #1917 46(대표 결정 12-03): 사용 일지 쓰기·오늘 일지 읽기는 로그인한 모든 계정에 열린다(계정 종류로 막지 않는다).
 */
export const FEEDBACK_CATEGORIES = Object.freeze(['bug', 'inconvenient', 'feature', 'other']);
export const FEEDBACK_STATUSES = Object.freeze(['received', 'reviewing', 'fixed', 'later', 'closed']);
export const FEEDBACK_KINDS = Object.freeze(['opinion', 'journal']);
const CONTEXT_KEYS = Object.freeze(['screen', 'viewport', 'theme', 'version', 'loggedIn', 'treeId']);
const MAX_BODY = 2000;
const MAX_JOURNAL_BODY = 8000; // #596: 일지는 같은 날 2회차를 덧붙여 쓰므로 의견(2000)과 한도를 나눈다.
const MAX_TITLE = 120;
const MAX_MEMO = 2000;
const MAX_ISSUE = 40;
const MAX_REPLY = 4000;
const NO_STORE = {'cache-control':'no-store, max-age=0',pragma:'no-cache','x-content-type-options':'nosniff'};
// 일지 날짜(journal_date)는 한국 시각 기준으로 남긴다 — UTC 날짜로 쓰면 한국 시각 00:00~09:00 사이의
// 기록이 하루 전 날짜로 저장돼 '사용 일지 · 고객별 최근 기록'이 하루 이상 뒤처져 보인다. 오늘 일지 조회
// (feedback-postgres: journal_date=(now() AT TIME ZONE 'Asia/Seoul')::date)와 같은 기준이다.
const seoulDate = (ms) => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Seoul'}).format(new Date(ms));

const isCategory = value => typeof value === 'string' && FEEDBACK_CATEGORIES.includes(value);
const isStatus = value => typeof value === 'string' && FEEDBACK_STATUSES.includes(value);
const isKind = value => typeof value === 'string' && FEEDBACK_KINDS.includes(value);
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const firstLine = (text, max = MAX_TITLE) => String(text || '').split('\n').map(line => line.trim()).find(Boolean)?.slice(0, max) || '';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}/g;

/** 이메일·전화번호 꼴을 저장 전에 가린다. 원문은 남기지 않는다. */
export function maskPersonal(text) {
  return String(text)
    .replace(EMAIL, '[이메일]')
    .replace(PHONE, '[전화번호]');
}

// #1917 19번: 오류 기록에는 요청 머리·토큰이 섞여 들어올 수 있다. 무엇이 있었는지는 남기고 값은 가린다.
const SECRET_KEY = /(cookie|set-cookie|access[_-]?token|refresh[_-]?token|id[_-]?token|token|api[_-]?key|apikey|password|passwd|secret|session[_-]?id|padiem_session)/i;
export function maskSecrets(text) {
  let out = String(text ?? '');
  out = out.replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 [가림]');
  out = out.replace(/\b(authorization|auth)\s*[:=]\s*(?!Bearer\b)(?!\[가림\])[^\s;,]{1,200}/gi, '$1: [가림]');
  out = out.replace(/\b(gh[pousr]_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{10,})\b/g, '[가림]');
  out = out.replace(/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{4,}/g, '[가림]');
  out = out.replace(/([A-Za-z][\w-]*)\s*[:=]\s*("[^"]{0,200}"|'[^']{0,200}'|[^\s;,]{1,200})/g, (match, key) => (
    SECRET_KEY.test(key) ? key + '=[가림]' : match));
  return out;
}

// #1917 19번: 화면이 보내는 최근 오류 기록(메시지·위치·시각, 최근 20건)을 크기 안에서만 저장한다.
// 상한은 지금 화면이 보내는 크기(report.mjs: 메시지 200자·위치 80자·20건 ≈ 7KB)에 맞춘다.
const MAX_ERRORS = 20;  // 화면이 보내는 최근 기록 건수와 같다
const MAX_ERROR_MESSAGE = 200;  // 화면이 보내는 메시지 길이
const MAX_ERROR_WHERE = 80;  // 화면이 보내는 위치 길이
const MAX_ERRORS_JSON = 8192;  // 저장하는 기록 전체 크기(글자)
function sanitizeRecentErrors(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const entry of input.slice(-MAX_ERRORS)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const message = maskSecrets(maskPersonal(clean(entry.message, MAX_ERROR_MESSAGE)));
    if (!message) continue;
    const where = maskSecrets(maskPersonal(clean(entry.where, MAX_ERROR_WHERE)));
    const at = typeof entry.at === 'string' && isIsoDateTime(entry.at) ? entry.at : '';
    out.push(at ? {message, where, at} : {message, where});
  }
  while (out.length > 1 && JSON.stringify(out).length > MAX_ERRORS_JSON) out.shift();
  return out;
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  try { return JSON.parse(typeof request.body === 'string' ? request.body : String(request.body || '')); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

function clientKey(request, proxyProofTrusted) {
  return trustedClientIp(request, proxyProofTrusted(request)) || 'anonymous';
}

function isIsoDateTime(value){
  if(typeof value!=='string')return false;
  const match=/^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!match||!Number.isFinite(Date.parse(value)))return false;
  const [,year,month,day]=match.map(Number);
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return year>0&&month>=1&&month<=12&&day>=1&&day<=days[month-1];
}

function validateOpsEvent(event) {
  const invalid=()=>{throw new ApiError(400,'invalid_event','운영센터 요청 형식을 확인해 주세요.');};
  if(!event||typeof event!=='object'||Array.isArray(event)||typeof event.eventKey!=='string'||event.eventKey.length<16||event.eventKey.length>128||/[^A-Za-z0-9_-]/.test(event.eventKey)||!Number.isSafeInteger(event.feedbackId)||event.feedbackId<=0)invalid();
  if(event.kind==='status'){
    if(!isStatus(event.status))invalid();
  }else if(event.kind==='reply'){
    if(typeof event.replyId!=='string'||!event.replyId.trim()||event.replyId.includes('\0')||typeof event.body!=='string'||!event.body.trim()||event.body.includes('\0')||[...event.body].length>2000||!isIsoDateTime(event.createdAt))invalid();
  }else invalid();
  return event;
}

function sanitizeContext(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const out = {};
  for (const key of CONTEXT_KEYS) {
    const value = source[key];
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 120);
    else if (typeof value === 'number' || typeof value === 'boolean') out[key] = value;
  }
  // #1917 19번: '최근 오류 기록 붙이기'를 켜고 보낸 기록을 저장한다(끄면 오지 않으므로 그대로 없음).
  const recentErrors = sanitizeRecentErrors(source.recentErrors);
  if (recentErrors.length) out.recentErrors = recentErrors;
  return out;
}

// #1917 46: 목록의 다음 쪽 자리. 최신 순(작성 시각, 글 번호)의 마지막 글을 가리킨다. 모양이 다르면 400으로 닫는다.
function encodeCursor(row){
  return Buffer.from(JSON.stringify([row.createdAt,String(row.id)]),'utf8').toString('base64url');
}
function decodeCursor(raw){
  if(!raw)return null;
  let value=null;
  try{value=JSON.parse(Buffer.from(String(raw),'base64url').toString('utf8'));}catch{value=null;}
  if(!Array.isArray(value)||value.length!==2||typeof value[0]!=='string'||!Number.isFinite(Date.parse(value[0]))||!/^\d{1,20}$/.test(String(value[1])))
    throw new ApiError(400,'cursor_invalid','이어서 볼 위치를 알 수 없어요. 목록을 처음부터 다시 불러 주세요.');
  return {createdAt:value[0],id:String(value[1])};
}
// #1917 46(일지 목록): 일지는 운영 날짜(없으면 만든 날의 한국 날짜)·만든 시각·글 번호 순이라 자리도 셋으로 잡는다.
function encodeJournalCursor(row){
  const day=row.journalDate||seoulDate(Date.parse(row.createdAt));
  return Buffer.from(JSON.stringify([day,row.createdAt,String(row.id)]),'utf8').toString('base64url');
}
function decodeJournalCursor(raw){
  if(!raw)return null;
  let value=null;
  try{value=JSON.parse(Buffer.from(String(raw),'base64url').toString('utf8'));}catch{value=null;}
  if(!Array.isArray(value)||value.length!==3||!/^\d{4}-\d{2}-\d{2}$/.test(String(value[0]))||typeof value[1]!=='string'||!Number.isFinite(Date.parse(value[1]))||!/^\d{1,20}$/.test(String(value[2])))
    throw new ApiError(400,'cursor_invalid','이어서 볼 위치를 알 수 없어요. 목록을 처음부터 다시 불러 주세요.');
  return {day:value[0],createdAt:value[1],id:String(value[2])};
}
function boardRow(row) {
  return {...row, displayTitle: row.title || firstLine(row.body)};
}

// #1917 2번: 글쓴이에게 가는 응답에서 운영자 전용 칸을 뺀다.
// - 운영 메모(memo): 언제나 뺀다.
// - 계정 역할(authorRole): 운영센터 목록이 이름 앞에 'AI 명예회원'을 붙이는 표시용 칸이다.
// - 이슈 번호(issueNumber): 글쓴이 화면(public/v41/feedback-board.mjs)이 상태가 '고침'·'닫힘'일 때만
//   '이슈 N'과 새 소식 연결을 보여 준다. 서버도 같은 조건에서만 보낸다.
const AUTHOR_HIDDEN_FIELDS = Object.freeze(['memo', 'authorRole']);
const AUTHOR_ISSUE_STATUSES = Object.freeze(['fixed', 'closed']);
function authorRow(row) {
  const item = boardRow(row);
  for (const key of AUTHOR_HIDDEN_FIELDS) delete item[key];
  if (!AUTHOR_ISSUE_STATUSES.includes(item.status)) delete item.issueNumber;
  return item;
}

// #678 후속: 덧붙임을 고객에게 내려 줄 때의 모양 — 커뮤니티 댓글의 publicComment와 같은 방식
// (mine·edited·canEdit·canDelete). 답변자 신원(subject)과 고친 시각 값은 고객에게 내리지 않는다
// (고쳤는지 여부만 알리고, 시각은 운영센터 상세의 응답이 그대로 가진다).
function publicFollowup(row,viewer){
  const mine=!!viewer&&row.authorSubjectId===viewer;
  return {id:row.id,body:row.body,createdAt:row.createdAt,edited:!!row.editedAt,mine,canEdit:mine,canDelete:mine};
}

export function createFeedbackService({feedbackRepo,productId,admin=null,opsNotify=null,outbox=null,nameOf=null,handleRepo=null,proxyProofTrusted=()=>false,now=()=>Date.now()}={}){
  if(!feedbackRepo)throw new Error('feedbackRepo가 필요합니다.');
  // 속도 제한은 공용 한 벌(server/rate-limit.js)로 — 의견 창구는 10분 창을 쓴다(#1073 B-19).
  const limiter=createRateLimiter({now,windowMs:10*60_000});
  const rate=(key,limit,message)=>limiter.rate(key,limit,message);
  async function roleOf(principal){return principal&&admin?await admin.roleFor(principal):null;}
  async function notifyAudience(principal){if(!opsNotify)return null;try{return audienceForRole(await roleOf(principal));}catch{return null;}}
  function notifySaved(kind,sourceId,audience){if(opsNotify&&audience)void opsNotify.notify({kind,audience,sourceId}).catch(()=>{});}
  async function isAdmin(principal){return await roleOf(principal)===ROLE_ADMIN;}
  async function requireAdmin(principal){if(!await isAdmin(principal))throw new ApiError(403,'admin_forbidden','관리자만 볼 수 있어요.');}
  async function isAiCustomer(principal){return await roleOf(principal)===ROLE_AI_CUSTOMER;}
  function requirePrincipal(principal){if(!principal)throw new ApiError(401,'unauthenticated','로그인이 필요해요.');return principal;}

  // #1190: 저장과 보낼 줄 넣기를 같은 트랜잭션에 담는다. 보낼 값에 이메일·소개는 넣지 않는다.
  // 보낸 사람 닉네임(운영센터 표시용). nameOf가 없거나(받는 쪽이 아직 모름) 비어 있으면 보내지 않는다.
  // 이메일·소개는 보내지 않는다. 60자까지만, 제어 문자는 뺀다.
  async function accountNameOf(subjectId){
    if(!nameOf||!subjectId)return '';
    try{
      const raw=String(await nameOf(subjectId)||'').replace(/[\u0000-\u001f\u007f]/g,'').trim();
      return raw.slice(0,60);
    }catch{return '';}
  }
  function outboxEvent(event, {feedbackId,body='',status='',append=null,isAiCustomer=false,accountSubjectId=null,accountName='',category='',title='',createdAt='',eventKey=''}={}) {
    const payload={event,feedbackId:Number(feedbackId),body,status,append,isAiCustomer,accountSubjectId,category,title,createdAt};
    if(accountName)payload.accountName=accountName;
    return {
      productId,
      feedbackId:Number(feedbackId),
      eventKey:eventKey || (event==='new'?'new':`${event}:${status}:${createdAt}`),
      kind:event,
      payload
    };
  }
  async function saveWithOutbox(work,events){
    const run=async client=>{
      const result=await work(client);
      if(!outbox?.enqueue)return result;
      const list=await events(result);
      for(const item of [].concat(list||[]))if(item)await outbox.enqueue(item,client);
      return result;
    };
    return typeof feedbackRepo.transaction==='function'?feedbackRepo.transaction(run):run();
  }

  return {
   categories:FEEDBACK_CATEGORIES,
   statuses:FEEDBACK_STATUSES,
   kinds:FEEDBACK_KINDS,

   // 받음 기록과 쓰기는 한 거래로 묶고 정방향 보내기 함수를 거치지 않는다.
   async ingestOpsEvent(input){
    const event=validateOpsEvent(input);
    return feedbackRepo.transaction(async client=>{
      if(!await feedbackRepo.claimIngestEvent({productId,eventKey:event.eventKey},client))return {ok:true,duplicate:true};
      const post=await feedbackRepo.get({productId,id:event.feedbackId},client);
      if(!post||post.kind!=='opinion')throw new ApiError(404,'feedback_not_found','의견을 찾을 수 없어요.');
      if(event.kind==='reply'){
        await feedbackRepo.addReply({productId,postId:post.id,authorType:'customer',body:maskPersonal(event.body),opsReplyId:event.replyId,createdAt:event.createdAt},client);
      }else{
        await feedbackRepo.update({productId,id:post.id,status:event.status},client);
      }
      return {ok:true};
    });
   },

   /** 1차: 의견 보내기(로그인·로그아웃). */
   async submit({principal=null,request,category,body,context}={}){
    if(!isCategory(category))throw new ApiError(400,'category_invalid','어떤 의견인지 골라 주세요.');
    const text=clean(body,MAX_BODY);
    if(!text)throw new ApiError(400,'body_required','의견을 입력해 주세요.');
    const subjectId=principal&&typeof principal.subjectId==='string'?principal.subjectId:null;
    if(subjectId)rate('sub:'+subjectId,20,'잠시 뒤 다시 보내 주세요.');
    else rate('ip:'+clientKey(request,proxyProofTrusted),3,'같은 곳에서 10분에 3번까지 보낼 수 있어요. 잠시 뒤 다시 시도해 주세요.');
    const masked=maskPersonal(text);
    const isAi=await isAiCustomer(principal);
    const accountName=await accountNameOf(subjectId);
    const audience=await notifyAudience(principal);
    const row=await saveWithOutbox(
      client=>feedbackRepo.create({productId,subjectId,kind:'opinion',category,title:firstLine(masked),body:masked,context:sanitizeContext(context)},client),
      saved=>outboxEvent('new',{feedbackId:saved.id,body:masked,status:saved.status,isAiCustomer:isAi,accountSubjectId:subjectId,accountName,category,title:saved.title,createdAt:saved.createdAt})
    );
    notifySaved('feedback_new','fb-'+row.id,audience);
    // #1273 6번: 보낸 직후 '내 의견' 목록에 같은 글을 바로 넣을 수 있게 저장된 값을 함께 돌려준다.
    return {id:row.id,status:row.status,createdAt:row.createdAt,kind:row.kind,category:row.category,title:row.title,body:row.body};
   },

   /** 2차: 사용 일지(게시판 글쓰기). 로그인한 모든 계정이 쓴다. 하루 한 건, 다시 쓰면 고친다. */
   async createJournal({principal,title,body,score}={}){
    requirePrincipal(principal);
    const text=clean(title,MAX_TITLE);
    if(!text)throw new ApiError(400,'title_required','제목을 입력해 주세요.');
    const content=clean(body,MAX_JOURNAL_BODY);
    if(!content)throw new ApiError(400,'body_required','오늘 사용한 내용을 적어 주세요.');
    // #2244: 점수는 꼭 고른다 — 점수 없는 일지는 받지 않는다. 이미 점수 없이 저장된 옛 일지는 읽기 그대로 두고,
    // 고칠 때 점수를 넣게 한다(점수 없는 고치기 요청도 400).
    if(score===undefined||score===null||score==='')throw new ApiError(400,'score_required','다시 올 점수를 골라 주세요.');
    const value=Number(score);
    if(!Number.isInteger(value)||value<1||value>5)throw new ApiError(400,'score_invalid','다시 올 점수는 1~5로 골라 주세요.');
    rate('journal:'+principal.subjectId,20,'잠시 뒤 다시 시도해 주세요.');
    const masked=maskPersonal(content);
    // 알림 대상은 글쓴이 종류를 따른다(의견과 같다): 시험 계정은 알리지 않고, 나머지는 같은 규칙으로 알린다.
    const audience=await notifyAudience(principal);
    const today=await feedbackRepo.todayJournal({productId,subjectId:principal.subjectId});
    if(today){
     const row=await feedbackRepo.update({productId,id:today.id,title:text,body:masked,score:value});
     notifySaved('feedback_append','fb-'+row.id,audience);
     return {id:row.id,status:row.status,updated:true,createdAt:row.createdAt};
    }
    const row=await feedbackRepo.create({productId,subjectId:principal.subjectId,kind:'journal',category:'other',title:text,body:masked,score:value,journalDate:seoulDate(now())});
    notifySaved('feedback_new','fb-'+row.id,audience);
    return {id:row.id,status:row.status,updated:false,createdAt:row.createdAt};
   },

   /** 내 일지(오늘). 로그인한 모든 계정이 고치려고 읽는다(#1917 46). */
   async myJournal({principal}={}){
    requirePrincipal(principal);
    const row=await feedbackRepo.todayJournal({productId,subjectId:principal.subjectId});
    return row?authorRow(row):null;
   },

   /** 내 글(의견·일지). 의견은 고객용 답글·상태를 함께 본다. */
   async myPosts({principal}={}){
    requirePrincipal(principal);
    const posts=await feedbackRepo.listBySubject({productId,subjectId:principal.subjectId});
    const out=[];
    for(const post of posts){
     const item=authorRow(post);
     if(item.kind==='opinion'){
      const replies=await feedbackRepo.listReplies({productId,postId:item.id});
      // #611 4번: 고객이 직접 덧붙인 줄과 운영센터 답글을 구분한다(mine).
      // 답변자 신원은 고객에게 내리지 않는다 — 본인 글인지 여부만 알린다.
      // #678 후속: 고객이 지운 덧붙임(status='deleted')은 목록에서 뺀다(커뮤니티 댓글과 같은 방식).
      // 고칠 수 있는지(mine·canEdit·canDelete)와 고쳤는지(edited)는 댓글의 publicComment처럼 알린다.
      item.replies=replies.filter(reply=>reply.authorType==='customer'&&reply.status!=='deleted')
        .map(reply=>({...publicFollowup(reply,principal.subjectId),authorType:reply.authorType,...(reply.opsReplyId?{authorName:'운영센터'}:{})}));
     }else{
      item.replies=[];
     }
     out.push(item);
    }
    return out;
   },

   /** #611 4번: 고객이 자기 의견 아래에 짧게 덧붙인다. 상태가 고침·닫음이면 '다시 열림'으로 바뀐다. */
   async append({principal,id,body}={}){
    requirePrincipal(principal);
    const post=await feedbackRepo.get({productId,id});
    // 본인 의견인지, 남의 글·일지인지는 밖으로 알리지 않는다(없는 것과 같이 404).
    if(!post||post.subjectId!==principal.subjectId||post.kind!=='opinion')throw new ApiError(404,'feedback_not_found','글을 찾을 수 없어요.');
    const text=clean(body,MAX_BODY);
    if(!text)throw new ApiError(400,'body_required','덧붙일 말을 입력해 주세요.');
    await rateRequest(limiter,{productId,scope:'board-followup',subjectId:principal.subjectId,...REQUEST_RATE_LIMITS.boardFollowup});
    const isAi=await isAiCustomer(principal);
    const accountName=await accountNameOf(principal.subjectId);
    const audience=await notifyAudience(principal);
    const result=await saveWithOutbox(async client=>{
     const reply=await feedbackRepo.addReply({productId,postId:post.id,authorType:'customer',authorSubjectId:principal.subjectId,body:maskPersonal(text)},client);
     let status=post.status;
     if(status==='fixed'||status==='closed'){
      const reopened=await feedbackRepo.update({productId,id:post.id,status:'reviewing',memo:null,issueNumber:null,title:null,body:null,score:null},client);
      status=reopened?.status||'reviewing';
     }
     return {reply,status};
    },({reply,status})=>[
     outboxEvent('append',{feedbackId:post.id,body:reply.body,status,append:reply.body,isAiCustomer:isAi,accountSubjectId:principal.subjectId,accountName,createdAt:reply.createdAt,eventKey:'reply:'+reply.id}),
     status!==post.status?outboxEvent('status',{feedbackId:post.id,body:post.body,status,isAiCustomer:isAi,accountSubjectId:principal.subjectId,accountName,createdAt:reply.createdAt}):null
    ]);
    notifySaved('feedback_append','fb-'+result.reply.id,audience);
    return {id:result.reply.id,postId:post.id,status:result.status,createdAt:result.reply.createdAt};
   },

   /** #678 후속: 고객이 자기 덧붙임을 고친다(커뮤니티 댓글 updateComment와 같은 방식).
    *  본인 덧붙임만 — 덧붙임 작성 계정 = 요청 계정 = 글 작성 계정. 운영센터 답변도 authorType은
    *  'customer'이지만 author_subject_id가 다르므로 여기서 걸린다. 글자 수 제한은 붙이기와 같다(2000).
    *  내용이 바뀌었으므로 상태가 고침·닫음이면 붙이기와 같이 '다시 열림'으로 바뀐다. */
   async updateFollowup({principal,id,replyId,body}={}){
    requirePrincipal(principal);
    const post=await feedbackRepo.get({productId,id});
    // 본인 의견인지, 남의 글·일지인지는 밖으로 알리지 않는다(없는 것과 같이 404 — append와 같은 원칙).
    if(!post||post.subjectId!==principal.subjectId||post.kind!=='opinion')throw new ApiError(404,'feedback_not_found','글을 찾을 수 없어요.');
    const current=await feedbackRepo.getReply?.({productId,replyId});
    if(!current||current.status!=='visible'||current.postId!==post.id)throw new ApiError(404,'followup_not_found','덧붙일 말을 찾을 수 없어요.');
    if(current.authorSubjectId!==principal.subjectId)throw new ApiError(403,'followup_forbidden','이 덧붙일 말을 고칠 수 없어요.');
    const text=clean(body,MAX_BODY);
    if(!text)throw new ApiError(400,'body_required','덧붙일 말을 입력해 주세요.');
    await rateRequest(limiter,{productId,scope:'board-followup',subjectId:principal.subjectId,...REQUEST_RATE_LIMITS.boardFollowup});
    const row=await feedbackRepo.updateReply({productId,replyId:current.id,subjectId:principal.subjectId,body:maskPersonal(text)});
    if(!row)throw new ApiError(403,'followup_forbidden','이 덧붙일 말을 고칠 수 없어요.');
    if(post.status==='fixed'||post.status==='closed'){
     const reopened=await feedbackRepo.update({productId,id:post.id,status:'reviewing',memo:null,issueNumber:null,title:null,body:null,score:null});
     return {...publicFollowup(row,principal.subjectId),status:reopened?.status||'reviewing'};
    }
    return {...publicFollowup(row,principal.subjectId),status:post.status};
   },

   /** #678 후속: 고객이 자기 덧붙임을 지운다(커뮤니티 댓글 deleteComment와 같은 방식 —
    *  실제 삭제가 아니라 status='deleted'로 남긴다. 운영센터 상세에는 '고객이 지움'으로 보인다). */
   async deleteFollowup({principal,id,replyId}={}){
    requirePrincipal(principal);
    const post=await feedbackRepo.get({productId,id});
    if(!post||post.subjectId!==principal.subjectId||post.kind!=='opinion')throw new ApiError(404,'feedback_not_found','글을 찾을 수 없어요.');
    const current=await feedbackRepo.getReply?.({productId,replyId});
    if(!current||current.status!=='visible'||current.postId!==post.id)throw new ApiError(404,'followup_not_found','덧붙일 말을 찾을 수 없어요.');
    if(current.authorSubjectId!==principal.subjectId)throw new ApiError(403,'followup_forbidden','이 덧붙일 말을 지울 수 없어요.');
    await rateRequest(limiter,{productId,scope:'board-followup',subjectId:principal.subjectId,...REQUEST_RATE_LIMITS.boardFollowup});
    const row=await feedbackRepo.deleteReply({productId,replyId:current.id,subjectId:principal.subjectId});
    if(!row)throw new ApiError(403,'followup_forbidden','이 덧붙일 말을 지울 수 없어요.');
    return {deleted:true,id:row.id};
   },

   /** 관리자 목록(최신 순). 종류·상태·종류(의견/일지) 거르기. */
   async listPage(principal,{kind='',status='',category='',before='',limit=100}={}){
    await requireAdmin(principal);
    if(kind&&!isKind(kind))throw new ApiError(400,'kind_invalid','종류 값을 확인해 주세요.');
    if(status&&!isStatus(status))throw new ApiError(400,'status_invalid','상태 값을 확인해 주세요.');
    if(category&&!isCategory(category))throw new ApiError(400,'category_invalid','종류 값을 확인해 주세요.');
    // #1917 46: 한 쪽씩 읽는다. 다음 쪽이 있으면 nextCursor 를 before 로 넘겨 이어서 읽는다(상한 없음).
    const cursor=decodeCursor(before);
    const size=Math.max(1,Math.min(200,Number(limit)||100));
    const rows=await feedbackRepo.list({productId,kind,status,category,before:cursor,limit:size+1});
    const page=rows.slice(0,size);
    const handles=await loadPublicHandles(handleRepo,productId,page.map(row=>row.subjectId));
    return {rows:page.map(row=>({...boardRow(row),authorHandle:handles.get(row.subjectId)||'',anonymous:!row.subjectId})),nextCursor:rows.length>size?encodeCursor(page[page.length-1]):null};
   },
   async list(principal,opts={}){return (await this.listPage(principal,opts)).rows;},

   /** 관리자 상세: 글 + 답글 + 글쓴이 페르소나. */
   async get(principal,id){
    await requireAdmin(principal);
    const row=await feedbackRepo.get({productId,id});
    if(!row)throw new ApiError(404,'feedback_not_found','글을 찾을 수 없어요.');
    const rows=await feedbackRepo.listReplies({productId,postId:row.id});
    const handles=await loadPublicHandles(handleRepo,productId,[row.subjectId]);
    const replies=rows.map(({authorSubjectId,...reply})=>{
     const fromCustomer=reply.authorType==='customer'&&!!authorSubjectId&&authorSubjectId===row.subjectId;
     return {...reply,fromCustomer,...(fromCustomer&&reply.status!=='deleted'?{authorHandle:handles.get(authorSubjectId)||''}:{})};
    });
    const persona=row.subjectId?await feedbackRepo.getPersona({productId,subjectId:row.subjectId}):null;
    return {...boardRow(row),authorHandle:handles.get(row.subjectId)||'',anonymous:!row.subjectId,replies,persona};
   },

   /** 관리자 답글. 고객 답변(customer) / 내부 메모(internal). 일지는 내부 메모만. */
   async reply(principal,id,{authorType='internal',body}={}){
    await requireAdmin(principal);
    if(!['customer','internal'].includes(authorType))throw new ApiError(400,'author_type_invalid','답글 종류를 확인해 주세요.');
    const post=await feedbackRepo.get({productId,id});
    if(!post)throw new ApiError(404,'feedback_not_found','글을 찾을 수 없어요.');
    if(post.kind==='journal'&&authorType==='customer')throw new ApiError(400,'journal_internal_only','사용 일지에는 내부 메모만 남길 수 있어요.');
    const text=clean(body,MAX_REPLY);
    if(!text)throw new ApiError(400,'body_required','답글을 입력해 주세요.');
    const reply=await feedbackRepo.addReply({productId,postId:post.id,authorType,authorSubjectId:principal.subjectId,body:maskPersonal(text)});
    return reply;
   },

   /** 관리자 상태·메모·연결 이슈 번호 변경. */
   async update(principal,id,patch={}){
    await requireAdmin(principal);
    const status=patch.status===undefined?'':patch.status;
    if(status&&!isStatus(status))throw new ApiError(400,'status_invalid','상태 값을 확인해 주세요.');
    let memo,issue,pint,title,pbody,pscore;
    if(patch.memo!==undefined){memo=typeof patch.memo==='string'?patch.memo.slice(0,MAX_MEMO):'';}
    if(patch.issueNumber!==undefined){
     const raw=clean(patch.issueNumber,MAX_ISSUE);
     if(raw&&!/^[0-9A-Za-z#._-]{1,40}$/.test(raw))throw new ApiError(400,'issue_number_invalid','이슈 번호 모양을 확인해 주세요.');
     pint=raw;
    }
    if(patch.title!==undefined)title=clean(patch.title,MAX_TITLE);
    if(patch.body!==undefined)pbody=clean(patch.body,MAX_BODY);
    if(patch.score!==undefined&&patch.score!==null&&patch.score!==''){pscore=Number(patch.score);if(!Number.isInteger(pscore)||pscore<1||pscore>5)throw new ApiError(400,'score_invalid','점수는 1~5로 주세요.');}
    const row=await saveWithOutbox(
     client=>feedbackRepo.update({productId,id,status:status||null,memo,issueNumber:pint,title,pbody,score:pscore},client),
     async saved=>{
      if(!status||!saved)return null;
      const events=[];
      // 상태 수신은 대상 의견이 이미 있어야 하므로, 누락된 최초 전송을 같은 거래에서 먼저 채운다.
      if(saved.kind==='opinion'){
       const isAi=await roleOf({productId,subjectId:saved.subjectId}).catch(()=>null)===ROLE_AI_CUSTOMER;
       events.push(outboxEvent('new',{feedbackId:saved.id,body:saved.body,status:saved.status,isAiCustomer:isAi,accountSubjectId:saved.subjectId,accountName:await accountNameOf(saved.subjectId),category:saved.category,title:saved.title||firstLine(saved.body),createdAt:saved.createdAt}));
      }
      events.push(outboxEvent('status',{feedbackId:saved.id,body:saved.body,status:saved.status,accountSubjectId:saved.subjectId,createdAt:saved.updatedAt}));
      return events;
     }
    );
    if(!row)throw new ApiError(404,'feedback_not_found','글을 찾을 수 없어요.');
    return boardRow(row);
   },

   /** 관리자: 사용 일지(#596) — 일지만 운영 날짜 최신 순으로 한 쪽씩 읽는다(#1917 46: 상한 없이 다음 쪽 자리로 이어 읽는다). 상태·본문은 여기서 바꾸지 않는다. */
   async adminJournals(principal,{before='',limit=100}={}){
    await requireAdmin(principal);
    const cursor=decodeJournalCursor(before);
    const size=Math.max(1,Math.min(200,Number(limit)||100));
    const rows=await feedbackRepo.listJournals({productId,before:cursor,limit:size+1});
    const page=rows.slice(0,size);
    return {rows:page.map(boardRow),nextCursor:rows.length>size?encodeJournalCursor(page[page.length-1]):null};
   },

   /** 관리자: 글쓴이(AI 고객) 페르소나 소개. */
   async persona(principal,subjectId){
    await requireAdmin(principal);
    const row=await feedbackRepo.getPersona({productId,subjectId});
    return row||{productId,subjectId,name:'',intro:{},updatedAt:null};
   },

   async savePersona(principal,subjectId,{name,intro}={}){
    await requireAdmin(principal);
    const cleanName=clean(name,MAX_TITLE);
    if(!cleanName)throw new ApiError(400,'name_required','이름을 입력해 주세요.');
    const cleanIntro=intro&&typeof intro==='object'&&!Array.isArray(intro)?intro:{};
    return feedbackRepo.upsertPersona({productId,subjectId,name:cleanName,intro:cleanIntro});
   }
  };
}

export function createFeedbackHandler({authenticate,service,productId}){
 async function optionalPrincipal(request){
  try{return parsePrincipal(await authenticate(request),productId);}
  catch(error){if(error instanceof ApiError&&error.status===401)return null;if(error instanceof ApiError)throw error;throw new ApiError(503,'auth_unavailable','로그인 연결에 문제가 생겼어요.');}
 }
 async function requiredPrincipal(request){
  const who=await optionalPrincipal(request);
  if(!who)throw new ApiError(401,'unauthenticated','로그인이 필요해요.');
  return who;
 }
 async function handle(request){
  const path=String(request?.path||''),method=request?.method||'GET',query=request?.query||new URLSearchParams();
  if(path===OPS_INGEST_PATH&&method==='POST'){
   const bytes=request.rawBody??Buffer.from(request.body||'','utf8');
   if(request.bodyTooLarge||bytes.length>8192)throw new ApiError(400,'invalid_body','요청 본문 크기를 확인해 주세요.');
   let event;
   try {event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
   catch {throw new ApiError(400,'invalid_json','요청 형식을 읽을 수 없어요.');}
   return {status:200,body:await service.ingestOpsEvent(event),headers:NO_STORE};
  }
  if(path==='/api/feedback'&&method==='POST'){
   const who=await optionalPrincipal(request);
   const body=jsonBody(request);
   return {status:201,body:await service.submit({principal:who,request,category:body?.category,body:body?.body,context:body?.context}),headers:NO_STORE};
  }
  if(path==='/api/board'&&method==='POST'){
   const who=await requiredPrincipal(request);
   const body=jsonBody(request);
   return {status:201,body:await service.createJournal({principal:who,title:body?.title,body:body?.body,score:body?.score}),headers:NO_STORE};
  }
  if(path==='/api/board/mine'&&method==='GET'){
   const who=await requiredPrincipal(request);
   return {status:200,body:{posts:await service.myPosts({principal:who})},headers:NO_STORE};
  }
  const followup=path.match(/^\/api\/board\/mine\/([^/]+)\/followup$/);
  if(followup&&method==='POST'){
   const who=await requiredPrincipal(request);
   const body=jsonBody(request);
   return {status:201,body:{followup:await service.append({principal:who,id:decodeURIComponent(followup[1]),body:body?.body})},headers:NO_STORE};
  }
  // #678 후속: 고객이 자기 덧붙임을 고치거나 지운다(커뮤니티 댓글 경로와 같은 모양).
  const followupItem=path.match(/^\/api\/board\/mine\/([^/]+)\/followup\/([^/]+)$/);
  if(followupItem&&method==='PATCH'){
   const who=await requiredPrincipal(request);
   const body=jsonBody(request);
   return {status:200,body:{followup:await service.updateFollowup({principal:who,id:decodeURIComponent(followupItem[1]),replyId:decodeURIComponent(followupItem[2]),body:body?.body})},headers:NO_STORE};
  }
  if(followupItem&&method==='DELETE'){
   const who=await requiredPrincipal(request);
   return {status:200,body:await service.deleteFollowup({principal:who,id:decodeURIComponent(followupItem[1]),replyId:decodeURIComponent(followupItem[2])}),headers:NO_STORE};
  }
  if(path==='/api/board/journal/today'&&method==='GET'){
   const who=await requiredPrincipal(request);
   return {status:200,body:{journal:await service.myJournal({principal:who})},headers:NO_STORE};
  }
  if(path==='/api/admin/feedback'&&method==='GET'){
   const who=await requiredPrincipal(request);
   const page=await service.listPage(who,{kind:query.get('kind')||'',status:query.get('status')||'',category:query.get('category')||'',before:query.get('before')||'',limit:Number(query.get('limit'))||undefined});
   return {status:200,body:{feedback:page.rows,nextCursor:page.nextCursor},headers:NO_STORE};
  }
  if(path==='/api/admin/journals'&&method==='GET'){
   const who=await requiredPrincipal(request);
   const page=await service.adminJournals(who,{before:query.get('before')||'',limit:Number(query.get('limit'))||undefined});
   return {status:200,body:{journals:page.rows,nextCursor:page.nextCursor},headers:NO_STORE};
  }
  const item=path.match(/^\/api\/admin\/feedback\/([^/]+)$/);
  if(item&&method==='GET'){
   const who=await requiredPrincipal(request);
   return {status:200,body:{feedback:await service.get(who,decodeURIComponent(item[1]))},headers:NO_STORE};
  }
  if(item&&method==='PATCH'){
   const who=await requiredPrincipal(request);
   const body=jsonBody(request);
   return {status:200,body:{feedback:await service.update(who,decodeURIComponent(item[1]),body)},headers:NO_STORE};
  }
  const reply=path.match(/^\/api\/admin\/feedback\/([^/]+)\/reply$/);
  if(reply&&method==='POST'){
   const who=await requiredPrincipal(request);
   const body=jsonBody(request);
   return {status:201,body:{reply:await service.reply(who,decodeURIComponent(reply[1]),{authorType:body?.authorType,body:body?.body})},headers:NO_STORE};
  }
  const persona=path.match(/^\/api\/admin\/persona\/([^/]+)$/);
  if(persona){
   const who=await requiredPrincipal(request);
   if(method==='GET')return {status:200,body:{persona:await service.persona(who,decodeURIComponent(persona[1]))},headers:NO_STORE};
   if(method==='PUT'){const body=jsonBody(request);return {status:200,body:{persona:await service.savePersona(who,decodeURIComponent(persona[1]),{name:body?.name,intro:body?.intro})},headers:NO_STORE};}
  }
  throw new ApiError(404,'not_found','요청을 찾을 수 없어요.');
 }
 return async request=>{try{return await handle(request);}catch(error){if(error instanceof ApiError)return {status:error.status,body:{error:{code:error.code,message:error.message,...(error.details||{})}},headers:error.code==='rate_limited'?retryAfterHeaders(NO_STORE,error):NO_STORE};logServerError(error,'lovetree-feedback');return {status:500,body:{error:{code:'internal_error',message:'서버에서 처리하지 못했어요.'}},headers:NO_STORE};}};
}
