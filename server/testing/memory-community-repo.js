import { ROLE_AI_CUSTOMER, ROLE_TESTER } from '../admin-roles.js';
import { DELETED_COMMENT_SUBJECT } from '../db/account-postgres.js';
import { normalizeAiReactionSettings, normalizeHideAi } from '../ai-reaction-settings.js';
import { effectiveSanction, sanctionActionFor, PUBLIC_HIDDEN_KINDS } from '../member-sanctions.js';
import { reportTargetKind } from '../report-target-kind.js';
import { DISCOVER_MIN_MOMENTS } from '../db/social-visibility-sql.js';
import { followNewsLineId } from '../db/my-news-postgres.js';

const compareText = (first, second) => {
  const a = String(first), b = String(second);
  return a < b ? -1 : a > b ? 1 : 0;
};
const compareTime = (a, b) => new Date(a).getTime() - new Date(b).getTime();
const newestShareFirst = (a, b) => compareTime(b.createdAt, a.createdAt) || compareText(b.shareId, a.shareId);
const preferDiscoverShare = (prev, row) => {
  if (!prev) return row;
  const prevVideo = prev.mode === 'video';
  const rowVideo = row.mode === 'video';
  if (prevVideo !== rowVideo) return rowVideo ? prev : row;
  if ((prev.withMemo === true) !== (row.withMemo === true)) return row.withMemo === true ? prev : row;      // #3192: 운영 share-mode-sql 과 같은 차례
  return newestShareFirst(row, prev) < 0 ? row : prev;
};

// #1098 3단계 — 내 소식의 하루 묶음은 한국 날짜(Asia/Seoul) 기준이다. KST는 UTC+9 고정(서머타임 없음)이라
// 9시간을 더한 UTC 날짜가 곧 서울 날짜다(feedback-service의 seoulDate·#824 주 경계와 같은 기준).
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const seoulDay = (value) => new Date(new Date(value).getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
// #2249: 주인이 막은 종류의 AI 소식만 뺀다(공감=heart, 담기=favorite, 댓글=comment·reply).
// #2840: 팔로우는 반응·담기·댓글이 아니라 '안 받음'(셋 다 숨김)일 때만 숨긴다.
const hiddenNewsEvent = (hideAi, event) => {
  if (!event.isAi) return false;
  const hide = normalizeHideAi(hideAi);
  if (event.kind === 'follow') return hide.reactions && hide.favorites && hide.comments;
  return event.kind === 'heart' ? hide.reactions : event.kind === 'favorite' ? hide.favorites : hide.comments;
};
// #2840: 팔로우 줄은 사람마다 한 줄(하루 묶음이 아니다) — 끊었다 다시 팔로우해도 한 줄이다.
const newsLineId = (event, v51 = false) => event.kind === 'follow'
  ? followNewsLineId(event.actor)
  : v51 && event.kind === 'discovery'
    ? 'discovery|' + event.discoveryId
    : [seoulDay(event.createdAt), event.kind, event.targetKind, event.shareId, event.momentId || '-'].join('|');

const isReportNews = (row, productId, subjectId) => row.productId === productId && row.reporterSubjectId === subjectId
  && (row.status === 'resolved' || row.status === 'dismissed') && row.resolvedAt != null;

export function createMemoryCommunityRepo({isPrivateTree=null,isDiscoverOn=null,hasRealCustomers=false,roleFor=null,isFollowed=null,onBlock=null,saveCounts=null,now=()=>new Date().toISOString()}={}){
 const favorites=new Set(),reactionSet=new Set(),comments=new Map(),reports=new Map(),blocks=new Set(),hiddenShares=new Set(),hiddenMoments=new Set(),audits=[],votes=new Map(),viewerHides=new Map(),sanctions=[],appeals=[],aiReactionPrefs=new Map(),followNews=new Map(),pendingDeletions=new Set();
 let dropFollows=null,followHandles=null;
 const isBlockedPair=(productId,first,second)=>!!first&&(blocks.has(key(productId,first,second))||blocks.has(key(productId,second,first)));
 // #1098 3단계: 소식은 '언제 남겨졌는지'가 필요하다 — 담기·반응 묶음은 칸만 있으므로 남긴 시각을 곁에 둔다
 // (기존 묶음의 성질은 그대로 — 해제하면 칸과 시각을 함께 없앤다).
 const favoriteTimes=new Map(),reactionTimes=new Map(),momentReactionTimes=new Map(),newsReads=new Map();
 const discoveryNews=new Map();
 // #1098 2단계: 순간 단위 반응은 별도 묶음 — 트리 단위 숫자(reactionSet)와 절대 섞이지 않게 한다.
 // 키는 product\0share\0moment\0subject\0kind. 순간 반응 종류는 ♡(heart) 하나다.
 const momentReactions=new Set();
 async function momentStatsForShares({shares,...scope}){
  return new Map(await Promise.all(shares.map(async one=>[one.shareId,await momentStatsForIds({...scope,...one})])));
 }
 async function momentStatsForIds({productId,shareId,momentIds,viewerSubjectId=null,hideAi=false}){
  const hide=normalizeHideAi(hideAi);
  const statsById=new Map(momentIds.map(id=>[id,{hearts:0,aiHearts:0,comments:0,hearted:false}]));
  if(!statsById.size)return statsById;
  const scope=key(productId,shareId)+'\0';
  const role=async subjectId=>roleFor?await roleFor({productId,subjectId}):null;
  for(const reaction of momentReactions){
   if(!reaction.startsWith(scope))continue;
   const [,,momentId,subjectId,kind='heart']=reaction.split('\0');
   const stats=statsById.get(momentId);
   if(!stats||kind!=='heart')continue;
   if(viewerSubjectId&&subjectId===viewerSubjectId)stats.hearted=true;
   // #2351 3단계: 정지·영구 정지·강제 탈퇴 회원의 ♡는 숫자에서 뺀다(PostgreSQL과 같은 경계).
   if(isPublicSuspendedOwner(productId,subjectId))continue;
   const accountRole=await role(subjectId);
   if(accountRole===ROLE_TESTER)continue;
   if(accountRole===ROLE_AI_CUSTOMER){if(!hide.reactions){stats.hearts+=1;stats.aiHearts+=1;}continue;}
   stats.hearts+=1;
  }
  for(const comment of comments.values()){
   if(comment.productId!==productId||comment.shareId!==shareId||comment.targetKind!=='moment'||comment.status!=='visible')continue;
   const stats=statsById.get(comment.momentId);
   if(!stats)continue;
   if(viewerSubjectId&&viewerHides.has(key(productId,viewerSubjectId,'comment',comment.id)))continue;
   const cr=await role(comment.subjectId);
   if(cr===ROLE_TESTER)continue;
   if(cr===ROLE_AI_CUSTOMER&&hide.comments)continue;
   stats.comments+=1;
  }
  return statsById;
 }
 const key=(...parts)=>parts.join('\0'),copy=value=>structuredClone(value);
 // #2351 3단계: 가장 최근 제재 행이 정지·영구 정지·강제 탈퇴이고 아직 기간 안이면 공개에서 뺀다.
 const isPublicSuspendedOwner=(productId,subjectId)=>{
  if(!sanctions.length)return false;
  const rows=sanctions.filter(row=>row.productId===productId&&row.subjectId===subjectId);
  const latest=rows.at(-1)||null;
  const active=effectiveSanction(latest,Date.parse(now()));
  return !!active&&PUBLIC_HIDDEN_KINDS.has(active.kind);
 };
 const reactionKeys=()=>[...reactionSet];
 // #538: 둘러보기 후보는 활성 공유 행 가운데 moment_count>=DISCOVER_MIN_MOMENTS(직접 올린 사진만 있는 순간도 센다)이고,
 // 2026-11-16 대표 결정으로 '둘러보기 소개'가 켜진 트리만이다(기본 꺼짐 — 고객이 켠다). 켠 트리는
 // 트리당 최신 행 하나를 뽑는다. isDiscoverOn 이 없으면(예전 모형) 켜짐으로 본다 — 기존 시험 호환.
 // 숨김은 행이 아니라 트리 단위로 판단한다(어느 행이 숨겨져도 그 트리는 둘러보기에서 내려간다).
 const candidates=async function*(productId,viewerSubjectId,forRanking=false,ownerSubjectId=null,followOnly=false){
  if(followOnly&&(!viewerSubjectId||!isFollowed))return;
  const picked=new Map();
  for(const row of (this.shares||[])){
   if(row.productId!==productId||row.status!=='active')continue;
   if(ownerSubjectId&&row.subjectId!==ownerSubjectId)continue;
   if(followOnly&&!await isFollowed(productId,viewerSubjectId,row.subjectId))continue;
   if(Number(row.momentCount??0)<DISCOVER_MIN_MOMENTS)continue;
   if(isDiscoverOn&&!await isDiscoverOn(productId,row.subjectId,row.treeId))continue;
   if(forRanking && roleFor){
    const role=await roleFor({productId,subjectId:row.subjectId});
    if(role===ROLE_TESTER || (hasRealCustomers && role===ROLE_AI_CUSTOMER))continue;
   }
   // 트리 id는 계정끼리 겹칠 수 있다(복원 기록) — 계정과 트리로 묶고 시각, 공유 아이디 순으로 최신 행을 고른다.
   const treeKey=key(row.subjectId,row.treeId);
   const prev=picked.get(treeKey);
   picked.set(treeKey,preferDiscoverShare(prev,row));
  }
  for(const row of picked.values()){
   let hiddenAny=false;
   // 숨김도 (계정, 트리) 범위로만 판정한다 — 한 계정의 숨김이 같은 tree_id의 다른 계정에 번지지 않게(B-08).
   if(hiddenShares.size)for(const other of (this.shares||[]))if(other.productId===productId&&other.subjectId===row.subjectId&&other.treeId===row.treeId&&hiddenShares.has(key(productId,other.shareId))){hiddenAny=true;break;}
   if(hiddenAny)continue;
   if(isPublicSuspendedOwner(productId,row.subjectId)||pendingDeletions.has(key(productId,row.subjectId)))continue;
   if(isPrivateTree&&await isPrivateTree(productId,row.subjectId,row.treeId))continue;
   if(blocks.has(key(productId,viewerSubjectId,row.subjectId))||blocks.has(key(productId,row.subjectId,viewerSubjectId)))continue;
   yield row;
  }
 };
 const self={};
 return {
  queryCount:0,
  roleFor:roleFor?async ({productId,subjectId})=>roleFor({productId,subjectId}):null,
  isPublicSuspendedOwner:(productId,subjectId)=>isPublicSuspendedOwner(productId,subjectId),
  isPendingDeletion:(productId,subjectId)=>pendingDeletions.has(key(productId,subjectId)),
  setPendingDeletion({productId,subjectId,pending=true}){const value=key(productId,subjectId);if(pending)pendingDeletions.add(value);else pendingDeletions.delete(value);},
  async listDiscoverable({productId,viewerSubjectId,ownerSubjectId=null,followOnly=false,countryCode=''}){this.queryCount+=1;const out=[];for await(const row of candidates.call(this,productId,viewerSubjectId,false,ownerSubjectId,followOnly))if(!countryCode||row.ownerCountryCode===countryCode)out.push(copy(row));return out;},
  async listDiscoverableSummaries({productId,viewerSubjectId,limit=240,sort='latest',weekSince=null,weekUntil=null,ownerSubjectId=null,followOnly=false,countryCode=''}){
   this.queryCount+=1;
   const filtered=[];
   for await(const row of candidates.call(this,productId,viewerSubjectId,sort==='popular',ownerSubjectId,followOnly))if(!countryCode||row.ownerCountryCode===countryCode)filtered.push(row);
   // #1323: 담긴 횟수는 목록 한 번에 묶어 내려 보낸다 — PostgreSQL 목록 질의와 같은 동작이다.
   const saveCountsForTrees=saveCounts?.getTreeSaveCountsForTrees
    ? await saveCounts.getTreeSaveCountsForTrees({productId,keys:filtered.map(row=>({subjectId:row.subjectId,treeId:row.treeId}))})
    : null;
   const weekCounts=weekSince?await this.weeklyVoteCounts({productId,targetKind:'tree',since:weekSince,until:weekUntil}):{};
   // #2846: 카드 목록마다 전체 반응·담기·댓글을 다시 훑지 않도록 한 번 묶어 둔다(PostgreSQL 목록 질의와 같은 결과).
   const reactionByShare=new Map();
   for(const value of reactionSet){
    const first=value.indexOf('\0'),second=value.indexOf('\0',first+1);
    if(first<0||second<0)continue;
    const prefix=value.slice(0,second+1);
    let list=reactionByShare.get(prefix);
    if(!list){list=[];reactionByShare.set(prefix,list);}
    list.push(value);
   }
   const favoriteByShare=new Map();
   for(const value of favorites){
    const first=value.indexOf('\0'),second=value.indexOf('\0',first+1);
    if(first<0||second<0)continue;
    const prefix=value.slice(0,second+1);
    let list=favoriteByShare.get(prefix);
    if(!list){list=[];favoriteByShare.set(prefix,list);}
    list.push(value.slice(second+1));
   }
   const commentsByShare=new Map();
   for(const comment of comments.values()){
    if(comment.productId!==productId||comment.status!=='visible'||comment.targetKind==='moment')continue;
    const shareKey=key(comment.productId,comment.shareId);
    let rec=commentsByShare.get(shareKey);
    if(!rec){rec={count:0,last:null};commentsByShare.set(shareKey,rec);}
    rec.count+=1;
    if(rec.last===null||compareTime(comment.createdAt,rec.last)>0)rec.last=comment.createdAt;
   }
   const out=filtered.map(share=>{
    const prefix=key(productId,share.shareId)+'\0';
    // #2351 3단계: 숫자는 정지 중이 아닌 회원 것만 센다. 내 표시(mine·favored·hearted)는 그대로.
    const allReqs=reactionByShare.get(prefix)||[];
    const reqs=allReqs.filter(v=>!isPublicSuspendedOwner(productId,v.split('\0')[2]));
    let heartCount=0;
    const reactions={heart:0,like:0,love:0,laugh:0,wow:0,sad:0,angry:0};
    const mine=[];
    for(const v of reqs){
     const parts=v.split('\0');
     if(parts[3]==='heart')heartCount+=1;
     const kind=parts[3]||'heart';
     if(Object.prototype.hasOwnProperty.call(reactions,kind))reactions[kind]+=1;
    }
    for(const v of allReqs){
     const parts=v.split('\0');
     if(viewerSubjectId&&parts[2]===viewerSubjectId)mine.push(parts[3]||'heart');
    }
    mine.sort();
    const commentRec=commentsByShare.get(key(productId,share.shareId));
    const lastActivityAt=commentRec?.last??share.createdAt;
    const weekFavorites=weekCounts[share.shareId]||0;
    const favSubjects=favoriteByShare.get(prefix)||[];
    let favoriteCount=0;
    for(const subjectId of favSubjects)if(!isPublicSuspendedOwner(productId,subjectId))favoriteCount+=1;
    return {share:{...share},lastActivityAt,saveCount:saveCountsForTrees?.get(key(share.subjectId,share.treeId))||0,stats:{favorites:favoriteCount,hearts:heartCount,comments:commentRec?.count||0,favored:favorites.has(key(productId,share.shareId,viewerSubjectId)),hearted:reactionSet.has(key(productId,share.shareId,viewerSubjectId,'heart')),weeklyFavorites:weekFavorites,reactions,mine}};
   });
   const rankByVotes=sort==='popular'&&weekSince;
   out.sort((a,b)=>{
    const voteDifference=rankByVotes?b.stats.weeklyFavorites-a.stats.weeklyFavorites:0;
    return voteDifference||compareTime(b.lastActivityAt,a.lastActivityAt)||newestShareFirst(a.share,b.share);
   });
   return out.slice(0,limit??undefined);
  },
  seedShares(rows){this.shares=rows.map(copy);},
  seedComments(rows){for(const row of rows)comments.set(key(row.productId,row.id),copy(row));},
  // #1544: 운영 숨김 판정 — 둘러보기 후보 판정(candidates)과 같은 (제품, 주인, 트리) 기준이다.
  async isHiddenShare({productId,shareId,subjectId,treeId}){
   if(hiddenShares.has(key(productId,shareId)))return true;
   if(isPublicSuspendedOwner(productId,subjectId)||pendingDeletions.has(key(productId,subjectId)))return true;
   return (this.shares||[]).some(row=>row.productId===productId&&row.subjectId===subjectId&&row.treeId===treeId&&hiddenShares.has(key(productId,row.shareId)));
  },
  async storyHiddenSources({productId,subjectId,treeIds}){
   const trees=treeIds.map(treeId=>({treeId,subjectId}));
   const rows=await this.listHiddenMoments({productId,trees});
   for(const treeId of treeIds){
    if(await this.isHiddenShare({productId,subjectId,treeId}))rows.push({treeId,momentId:null});
   }
   return rows;
  },
  // #2351 1단계: 순간 숨김 판정 — PostgreSQL 저장소와 같은 모양(트리 목록 한 번 조회).
  async listHiddenMoments({productId,trees=[]}){
   const wanted=new Map(trees.map(tree=>[key(tree.subjectId,tree.treeId),tree]));
   const rows=[];
   for(const value of hiddenMoments){
    const [p,subjectId,treeId,momentId]=value.split('\0');
    if(p!==productId||!wanted.has(key(subjectId,treeId)))continue;
    rows.push({subjectId,treeId,momentId});
   }
   return rows;
  },
  async listHiddenMomentCounts({productId,subjectId,treeIds=[]}){
   const wanted=new Set(treeIds),counts=new Map();
   for(const value of hiddenMoments){
    const [p,s,t]=value.split('\0');
    if(p!==productId||s!==subjectId||!wanted.has(t))continue;
    counts.set(t,(counts.get(t)||0)+1);
   }
   return [...counts.entries()].map(([treeId,count])=>({treeId,count}));
  },
  // 신고 없이 바로 숨기기·되돌리기(관리자 전용 판정은 서비스가 맡는다).
  async setShareHidden({productId,shareId,hidden,actorSubjectId,reason=null}){
   const share=(this.shares||[]).find(row=>row.productId===productId&&row.shareId===shareId)||null;
   // #2351 후속(트리 숨김 전체): 복원하면 그 트리의 숨김 행을 모두 지운다. 판정은 isHiddenShare가 트리 키로 본다.
   const siblings=share?(this.shares||[]).filter(row=>row.productId===productId&&row.subjectId===share.subjectId&&row.treeId===share.treeId).map(row=>key(productId,row.shareId)):[key(productId,shareId)];
   const k=key(productId,shareId),changed=hidden?!hiddenShares.has(k):siblings.some(v=>hiddenShares.has(v));
   if(hidden)hiddenShares.add(k);else for(const v of siblings)hiddenShares.delete(v);
   if(changed)audits.push({productId,targetType:'share',targetId:shareId,action:hidden?'hide_share':'restore_share',actorSubjectId,reason:reason||null});
   return share?{shareId,subjectId:share.subjectId,treeId:share.treeId,hidden,changed}:null;
  },
  async setMomentHidden({productId,subjectId,treeId,momentId,hidden,actorSubjectId,reason=null}){
   const k=key(productId,subjectId,treeId,momentId),changed=hidden?!hiddenMoments.has(k):hiddenMoments.has(k);
   if(hidden)hiddenMoments.add(k);else hiddenMoments.delete(k);
   // #2351 후속: 운영 저장소와 같은 거래에서 공유 행 개수를 다시 맞춘다(후보 자격·합계가 부풀지 않게).
   if(changed)for(const row of this.shares||[])if(row.productId===productId&&row.subjectId===subjectId&&row.treeId===treeId&&row.status==='active')row.momentCount=Math.max(0,Number(row.momentCount||0)+(hidden?-1:1));
   if(changed)audits.push({productId,targetType:'moment',targetId:momentId,action:hidden?'hide_moment':'restore_moment',actorSubjectId,reason:reason||null});
   return {subjectId,treeId,momentId,hidden,changed};
  },
  async restoreHiddenComment({productId,commentId,actorSubjectId,reason=null}){
   const row=comments.get(key(productId,commentId));
   if(!row||row.status!=='hidden')return null;
   row.status='visible';row.updatedAt=now();
   audits.push({productId,targetType:'comment',targetId:commentId,action:'restore_comment',actorSubjectId,reason:reason||null});
   return copy(row);
  },
  // #2351 4단계: PostgreSQL 예약·최신 감사 조회와 같은 모양의 메모리 저장소.
  async reserveAiModerationAttempt({productId,targetType,targetId,actorSubjectId,reason,dayStart,dayEnd,dailyLimit}){
   const start=Date.parse(dayStart),end=Date.parse(dayEnd);
   const used=audits.filter(row=>row.productId===productId&&row.actorSubjectId===actorSubjectId&&Date.parse(row.changedAt||now())>=start&&Date.parse(row.changedAt||now())<end)
    .filter(row=>{try{const data=JSON.parse(row.reason||'{}');return data.source==='ai_auto'&&data.state==='judging';}catch{return false;}}).length;
   if(used>=dailyLimit)return {reserved:false};
   const changedAt=now();
   const row={id:audits.length+1,productId,targetType,targetId,action:'dismissed',actorSubjectId,reason,changedAt};
   audits.push(row);
   return {reserved:true,id:row.id,changedAt};
  },
  // #2407: 오늘 자동 검토 예약 횟수 읽기 — 예약할 때 세는 조건과 같은 뜻으로 센다.
  async countAiModerationAttempts({productId,actorSubjectId,dayStart,dayEnd}){
   const start=Date.parse(dayStart),end=Date.parse(dayEnd);
   return audits.filter(row=>row.productId===productId&&row.actorSubjectId===actorSubjectId&&Date.parse(row.changedAt||now())>=start&&Date.parse(row.changedAt||now())<end)
    .filter(row=>{try{const data=JSON.parse(row.reason||'{}');return data.source==='ai_auto'&&data.state==='judging';}catch{return false;}}).length;
  },
  async recordAiModerationAudit({productId,targetType,targetId,action,actorSubjectId,reason=null}){
   const row={id:audits.length+1,productId,targetType,targetId,action,actorSubjectId,reason,changedAt:now()};
   audits.push(row);
   return {id:row.id,changedAt:row.changedAt};
  },
  async latestHumanModerationAudit({productId,targetType,targetId,subjectId,treeId,actorSubjectId}){
   const matchesShare=shareId=>shareId===targetId&&targetType==='share'||(this.shares||[]).some(row=>
    row.productId===productId&&row.shareId===shareId&&row.subjectId===subjectId&&row.treeId===treeId);
   const row=audits.findLast(value=>{
    if(value.productId!==productId||value.actorSubjectId===actorSubjectId)return false;
    if(value.targetType===targetType&&(targetType==='share'?matchesShare(value.targetId):value.targetId===targetId))return true;
    if(!value.reportId)return false;
    const report=reports.get(key(productId,value.reportId));
    if(!report)return false;
    if(targetType==='comment')return report.commentId===targetId;
    if(report.commentId||!matchesShare(report.shareId))return false;
    return targetType==='moment'?report.momentId===targetId:!report.momentId;
   });
   return row?{...copy(row),id:audits.indexOf(row)+1}:null;
  },
  async latestModerationAudit({productId,targetType,targetId}){
   const row=audits.findLast(value=>value.productId===productId&&value.targetType===targetType&&value.targetId===targetId);
   return row?copy(row):null;
  },
  async latestAiModerationAudit({productId,targetType,targetId,actorSubjectId}){
   const row=audits.findLast(value=>value.productId===productId&&value.targetType===targetType&&value.targetId===targetId&&value.actorSubjectId===actorSubjectId);
   return row?copy(row):null;
  },
  async listLatestAiModerationAudits({productId,actorSubjectId,limit=100}){
   const latest=new Map();
   for(const row of audits){
    if(row.productId!==productId||!['share','moment','comment'].includes(row.targetType)||!row.targetId)continue;
    latest.set(key(row.targetType,row.targetId),row);
   }
   return [...latest.values()].filter(row=>row.actorSubjectId===actorSubjectId)
    .sort((a,b)=>String(b.changedAt||'').localeCompare(String(a.changedAt||''))||Number(b.id||0)-Number(a.id||0))
    .slice(0,limit).map(copy);
  },
  // #2351 3단계: 제재 행 읽기·넣기 — PostgreSQL 저장소와 같은 모양.
  async currentSanction({productId,subjectId}){
   const rows=sanctions.filter(row=>row.productId===productId&&row.subjectId===subjectId);
   return rows.length?copy(rows.at(-1)):null;
  },
  async listSanctions({productId,subjectId}){
   return sanctions.filter(row=>row.productId===productId&&row.subjectId===subjectId).reverse().map(copy);
  },
  async applySanction({productId,subjectId,kind,reason=null,endsAt=null,emailHash=null,actorSubjectId,at=null}){
   const action=sanctionActionFor(kind);
   if(!action)return null;
   const row={id:sanctions.length?Math.max(...sanctions.map(value=>value.id))+1:1,productId,subjectId,kind,reason:reason||null,endsAt:endsAt||null,emailHash:emailHash||null,createdBy:actorSubjectId,createdAt:at||now()};
   sanctions.push(row);
   audits.push({productId,targetType:'member',targetId:subjectId,action,actorSubjectId,reason:reason||null});
   return copy(row);
  },
  // #2351 3단계 보완: 살아 있는 제재 목록·이의 신청 — PostgreSQL 저장소와 같은 모양.
  async listActiveSanctions({productId,at=null,limit=200}){
   const atMs=Date.parse(at||now());
   const latest=new Map();
   for(const row of sanctions)if(row.productId===productId)latest.set(row.subjectId,row);
   return [...latest.values()].filter(row=>row.kind!=='lift'&&row.kind!=='warn'&&(!row.endsAt||Date.parse(row.endsAt)>atMs))
    .sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||b.id-a.id).slice(0,limit).map(copy);
  },
  async appealForSanction({productId,sanctionId}){
   const row=appeals.find(item=>item.productId===productId&&item.sanctionId===sanctionId);
   return row?copy(row):null;
  },
  async createAppeal({productId,subjectId,sanctionId,body,at=null}){
   if(appeals.some(item=>item.productId===productId&&item.sanctionId===sanctionId))return null;
   const row={id:appeals.length?Math.max(...appeals.map(item=>item.id))+1:1,productId,subjectId,sanctionId,body,status:'open',decisionReason:null,decidedBy:null,decidedAt:null,createdAt:at||now()};
   appeals.push(row);
   return copy(row);
  },
  async getAppeal({productId,appealId}){
   const row=appeals.find(item=>item.productId===productId&&item.id===Number(appealId));
   return row?copy(row):null;
  },
  async listAppeals({productId,subjectId=null,limit=200}){
   const kindOf=id=>sanctions.find(row=>row.productId===productId&&row.id===id)?.kind||null;
   return appeals.filter(item=>item.productId===productId&&(!subjectId||item.subjectId===subjectId))
    .sort((a,b)=>Number(b.status==='open')-Number(a.status==='open')||String(b.createdAt).localeCompare(String(a.createdAt))||b.id-a.id)
    .slice(0,limit).map(item=>({...copy(item),sanctionKind:kindOf(item.sanctionId)}));
  },
  async decideAppeal({productId,appealId,status,reason=null,actorSubjectId,at=null}){
   const action=status==='accepted'?'appeal_accepted':status==='rejected'?'appeal_rejected':null;
   const row=appeals.find(item=>item.productId===productId&&item.id===Number(appealId));
   if(!action||!row||row.status!=='open')return null;
   Object.assign(row,{status,decisionReason:reason||null,decidedBy:actorSubjectId,decidedAt:at||now()});
   audits.push({productId,targetType:'member',targetId:row.subjectId,action,actorSubjectId,reason:reason||null});
   return copy(row);
  },
  auditRows(){return audits.map(copy);},
  // #627 3단계: 태그 검색이 훑을 공개 공유 행 — active, 사람×트리당 한 행(auto 우선), 숨김·비공개·
  // 차단(양방향)·요청자 본인을 뺀다. 2026-11-16 대표 결정: 소개 켜짐 + 순간 최소 수 이상만 훑는다
  // (둘러보기 목록과 같은 조건). isDiscoverOn 이 없으면(예전 모형) 켜짐으로 본다.
  async listPublicTagShares({productId,viewerSubjectId,limit=400,treeShareId=null,treeShareIds=null,ownerSubjectId=null,followOnly=false,countryCode=''}){
   if(followOnly&&(!viewerSubjectId||!isFollowed))return [];
   const picked=new Map();
   // #1356 '이 트리만': 주어진 공유가 속한 (계정, 트리) 한 쌍만 남긴다. 없는 공유면 아무것도 남기지 않는다.
   const picks=treeShareIds??(treeShareId===null?null:[treeShareId]);
   const target=picks&&new Set((this.shares||[]).filter(r=>r.productId===productId&&r.status==='active'&&picks.includes(r.shareId)).map(r=>key(r.subjectId,r.treeId)));
   for(const row of (this.shares||[])){
    if(row.productId!==productId||row.status!=='active')continue;
    if(target&&!target.has(key(row.subjectId,row.treeId)))continue;
    if(ownerSubjectId!==null&&row.subjectId!==ownerSubjectId)continue;
    if(countryCode&&row.ownerCountryCode!==countryCode)continue;
    if(followOnly&&!await isFollowed(productId,viewerSubjectId,row.subjectId))continue;
    if(Number(row.momentCount??0)<DISCOVER_MIN_MOMENTS)continue;
    if(isDiscoverOn&&!await isDiscoverOn(productId,row.subjectId,row.treeId))continue;
    const pk=key(row.subjectId,row.treeId);
    const prev=picked.get(pk);
    if(!prev||(prev.mode==='video'&&row.mode!=='video')||((prev.mode==='video')===(row.mode==='video')&&prev.withMemo===true&&row.withMemo!==true))picked.set(pk,row);
   }
   const owners=[...picked.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
   // #3115: 보는 사람이 가린 트리·순간·사람은 서버 조회 한 번에 함께 내려 서비스가 따로 묻지 않게 한다.
   const viewerOwnerItems=viewerSubjectId?[...new Set([...viewerHides.values()].filter(v=>v.productId===productId&&v.subjectId===viewerSubjectId&&v.kind==='owner').map(v=>String(v.itemId||'').toLowerCase()).filter(Boolean))]:[];
   const viewerMomentIds=viewerSubjectId?[...new Set([...viewerHides.values()].filter(v=>v.productId===productId&&v.subjectId===viewerSubjectId&&v.kind==='moment').map(v=>String(v.itemId||'')).filter(Boolean))]:[];
   const viewerTreeIds=new Set(viewerSubjectId?[...viewerHides.values()].filter(v=>v.productId===productId&&v.subjectId===viewerSubjectId&&v.kind==='tree').map(v=>String(v.itemId||'')).filter(Boolean):[]);
   const out=[];
   for(const row of owners){
    if(out.length>=limit)break;
    let hiddenAny=false;
    // 숨김도 (계정, 트리) 범위로만 판정한다 — 한 계정의 숨김이 같은 tree_id의 다른 계정에 번지지 않게(B-08).
    for(const other of (this.shares||[]))if(other.productId===productId&&other.subjectId===row.subjectId&&other.treeId===row.treeId&&hiddenShares.has(key(productId,other.shareId))){hiddenAny=true;break;}
    if(hiddenAny)continue;
    if(isPublicSuspendedOwner(productId,row.subjectId)||pendingDeletions.has(key(productId,row.subjectId)))continue;
    if(isPrivateTree&&await isPrivateTree(productId,row.subjectId,row.treeId))continue;
    // #2614: 한 트리를 골라 보는 범위(treeShareId 지정)에서는 주인 본인도 그 트리를 본다 — 전체 피드에서 본인 트리를 거르는 규칙은 범위를 고르지 않을 때만 적용한다.
    if(viewerSubjectId&&row.subjectId===viewerSubjectId&&!target)continue;
    if(viewerSubjectId&&(blocks.has(key(productId,viewerSubjectId,row.subjectId))||blocks.has(key(productId,row.subjectId,viewerSubjectId))))continue;
    const item=copy(row);
    if(viewerSubjectId){
     item.viewerHiddenTree=viewerTreeIds.has(row.shareId);
     item.viewerHiddenOwnerItems=viewerOwnerItems;
     item.viewerHiddenMoments=viewerMomentIds;
    }
    out.push(item);
   }
   return out;
  },
  async stats({productId,shareId,viewerSubjectId,hideAi=false}){
   const prefix=key(productId,shareId)+'\0';
   const hide=normalizeHideAi(hideAi);
   const isAi=async(subjectId,hidden)=>hidden&&roleFor?await roleFor({productId,subjectId})===ROLE_AI_CUSTOMER:false;
   const reqsAll=reactionKeys().filter(v=>v.startsWith(prefix));
   const reqs=[];
   // #2351 3단계: 정지 중인 회원이 남긴 것은 숫자에서 뺀다(내 표시 mine은 아래에서 따로 본다).
   for(const v of reqsAll){if(isPublicSuspendedOwner(productId,v.split('\0')[2]))continue;if(await isAi(v.split('\0')[2],hide.reactions))continue;reqs.push(v);}
   const favAll=[...favorites].filter(v=>v.startsWith(prefix));
   const favs=[];
   for(const v of favAll){if(isPublicSuspendedOwner(productId,v.split('\0')[2]))continue;if(await isAi(v.split('\0')[2],hide.favorites))continue;favs.push(v);}
   const heartCount=reqs.filter(v=>v.split('\0')[3]==='heart').length;
   const reactions={heart:0,like:0,love:0,laugh:0,wow:0,sad:0,angry:0};
   for(const v of reqs){const kind=v.split('\0')[3]||'heart';if(Object.prototype.hasOwnProperty.call(reactions,kind))reactions[kind]+=1;}
   // 내 표시는 정지 거름을 받지 않는다(PostgreSQL의 mine 질의와 같게) — AI 거름은 지금처럼 둔다.
   const mine=reqsAll.filter(v=>reqs.includes(v)||isPublicSuspendedOwner(productId,v.split('\0')[2])).filter(v=>viewerSubjectId&&v.split('\0')[2]===viewerSubjectId).map(v=>v.split('\0')[3]||'heart').sort();
   let commentCount=0;
   for(const v of comments.values()){
    if(v.productId!==productId||v.shareId!==shareId||v.status!=='visible'||v.targetKind==='moment')continue;
    if(viewerSubjectId&&viewerHides.has(key(productId,viewerSubjectId,'comment',v.id)))continue;
    if(await isAi(v.subjectId,hide.comments))continue;
    commentCount+=1;
   }
   return {favorites:favs.length,hearts:heartCount,comments:commentCount,favored:favorites.has(key(productId,shareId,viewerSubjectId)),hearted:reactionSet.has(key(productId,shareId,viewerSubjectId,'heart')),reactions,mine};
  },
  async setFavorite({productId,shareId,subjectId,enabled}){const value=key(productId,shareId,subjectId);if(enabled){favorites.add(value);favoriteTimes.set(value,now());}else{favorites.delete(value);favoriteTimes.delete(value);}},
  // 투표 기록(#824) — append-only 메모리 모형. 이미 있으면 새 표로 세지 않는다(1인 1표 영구).
  async recordVote({productId,targetKind,targetId,subjectId,votedAt:at,counted=true}){const value=key(productId,targetKind,targetId,subjectId);if(votes.has(value))return {recorded:false};votes.set(value,{productId,targetKind,targetId,subjectId,votedAt:at||now(),counted:counted!==false});return {recorded:true};},
  async hasVoted({productId,targetKind,targetId,subjectId}){return votes.has(key(productId,targetKind,targetId,subjectId));},
  async weeklyVoteCounts({productId,targetKind,since,until=null}){
   const counts={},start=new Date(since).getTime(),end=until===null?Infinity:new Date(until).getTime();
   for(const row of votes.values()){
    const at=new Date(row.votedAt).getTime();
    if(row.productId!==productId || row.targetKind!==targetKind || !(at>=start && at<end))continue;
    if(row.counted===false)continue; // #1918 3번: 가입 7일 미만에서 던진 표는 이번 주 수에 세지 않는다
    if(hasRealCustomers && roleFor && await roleFor({productId,subjectId:row.subjectId})===ROLE_AI_CUSTOMER)continue;
    counts[row.targetId]=(counts[row.targetId]||0)+1;
   }
   return counts;
  },
  // #3063: 순위 기간 합계 — PostgreSQL 저장소와 같은 규칙(기간·제재·탈퇴 대기·차단·AI 정책).
  async rankMomentHearts({productId,since=null,until=null}){
   const start=since?Date.parse(since):-Infinity,end=until?Date.parse(until):Infinity;
   const counts=new Map();
   for(const value of momentReactions){
    const [p,shareId,momentId,subjectId,kind='heart']=value.split('\0');
    if(p!==productId||kind!=='heart')continue;
    const at=Date.parse(momentReactionTimes.get(value)??'');
    if(!Number.isFinite(at)||at<start||at>=end)continue;
    if(isPublicSuspendedOwner(productId,subjectId))continue;
    if(pendingDeletions.has(key(productId,subjectId)))continue;
    if(hasRealCustomers&&roleFor&&await roleFor({productId,subjectId})===ROLE_AI_CUSTOMER)continue;
    const group=key(shareId,momentId);
    counts.set(group,(counts.get(group)||0)+1);
   }
   return [...counts].map(([group,hearts])=>{const [shareId,momentId]=group.split('\0');return {shareId,momentId,hearts};});
  },
  async rankTreeVotes({productId,since=null,until=null}){
   const start=since?Date.parse(since):-Infinity,end=until?Date.parse(until):Infinity;
   const counts={};
   for(const row of votes.values()){
    if(row.productId!==productId||row.targetKind!=='tree'||row.counted===false)continue;
    const at=Date.parse(row.votedAt);
    if(!(at>=start&&at<end))continue;
    if(isPublicSuspendedOwner(productId,row.subjectId))continue;
    if(pendingDeletions.has(key(productId,row.subjectId)))continue;
    if(hasRealCustomers&&roleFor&&await roleFor({productId,subjectId:row.subjectId})===ROLE_AI_CUSTOMER)continue;
    counts[row.targetId]=(counts[row.targetId]||0)+1;
   }
   return Object.entries(counts).map(([shareId,votes])=>({shareId,votes}));
  },
  async rankFollowCounts({productId,since=null,until=null,viewerSubjectId=null}){
   const start=since?Date.parse(since):-Infinity,end=until?Date.parse(until):Infinity;
   const counts={};
   for(const [value,createdAt] of followNews){
    const [p,follower,followee]=value.split('\0');
    if(p!==productId)continue;
    const at=Date.parse(createdAt);
    if(!(at>=start&&at<end))continue;
    if(isBlockedPair(productId,follower,followee))continue;
    if(viewerSubjectId&&isBlockedPair(productId,viewerSubjectId,follower))continue;
    if(isPublicSuspendedOwner(productId,follower))continue;
    if(pendingDeletions.has(key(productId,follower)))continue;
    // #3135: 팔로워 목록과 같은 사람을 센다 — 공개 아이디가 없는 팔로워와 시험 계정은 세지 않는다(PostgreSQL 의 listedFollowerSql).
    if(!(await followHandles?.handlesFor({productId,subjectIds:[follower]}))?.get(follower)?.handle)continue;
    const role=roleFor?await roleFor({productId,subjectId:follower}):null;
    if(role===ROLE_TESTER)continue;
    if(hasRealCustomers&&role===ROLE_AI_CUSTOMER)continue;
    counts[followee]=(counts[followee]||0)+1;
   }
   return Object.entries(counts).map(([subjectId,followers])=>({subjectId,followers}));
  },
  async listFavorites({productId,subjectId}){
   const ids=[];
   for(const share of this.shares||[]){
    if(share.productId!==productId||!favorites.has(key(productId,share.shareId,subjectId)))continue;
    if(await this.visibleSocialShare(share,subjectId))ids.push(share.shareId);
   }
   return ids;
  },
  // #3213 내가 누른 마음 · 쓴 댓글 · 팔로우한 러비가 심은 트리(my-acts-postgres.js 와 같은 모양). 볼 수 있는지는 서비스가 하나씩 묻는다.
  async actsPage(rows,{before=null,limit}){
   const after=(a,b)=>compareTime(b.at,a.at)||compareText(b.id,a.id),mark=before&&{at:before.at,id:before.id};
   return rows.map(row=>({...row,at:new Date(row.at).toISOString()})).filter(row=>!mark||after(mark,row)<0).sort(after).slice(0,limit).map(row=>({...row,stamp:row.at}));
  },
  async openShareTo(share,subjectId){return !!share&&!this.isPendingDeletion(share.productId,share.subjectId)&&!viewerHides.has(key(share.productId,subjectId,'tree',share.shareId))&&await this.visibleSocialShare(share,subjectId);},
  async listMyHearts({productId,subjectId,...page}){
   const best=new Map();
   for(const [value,at] of momentReactionTimes){
    const [p,shareId,momentId,who,kind]=value.split('\0'),share=(this.shares||[]).find(s=>s.productId===p&&s.shareId===shareId);
    if(p!==productId||who!==subjectId||(kind||'heart')!=='heart'||!await this.openShareTo(share,subjectId)||viewerHides.has(key(p,subjectId,'moment',momentId)))continue;
    const same=key(share.subjectId,share.treeId,momentId),row={id:shareId+'|'+momentId,shareId,momentId,treeId:share.treeId,ownerId:share.subjectId,at};
    if(!best.has(same)||compareTime(at,best.get(same).at)>0)best.set(same,row);
   }
   return this.actsPage([...best.values()],page);
  },
  async listMyComments({productId,subjectId,...page}){
   const rows=[];
   for(const c of comments.values()){
    if(c.productId!==productId||c.subjectId!==subjectId||c.status!=='visible')continue;
    const share=(this.shares||[]).find(s=>s.productId===productId&&s.shareId===c.shareId),up=c.parentId?comments.get(key(productId,c.parentId)):null;
    if(c.parentId&&(!up||!['visible','deleted'].includes(up.status)||isBlockedPair(productId,subjectId,up.subjectId)))continue;
    if(!await this.openShareTo(share,subjectId)||viewerHides.has(key(productId,subjectId,'moment',c.momentId||'')))continue;
    rows.push({id:c.id,shareId:c.shareId,momentId:c.momentId||'',treeId:share.treeId,ownerId:share.subjectId,at:c.createdAt,body:c.body});
   }
   return this.actsPage(rows,page);
  },
  async listPlantedByFollows({productId,subjectId,...page}){
   const first=new Map(),picked=[];
   for(const s of this.shares||[]){const tree=key(s.productId,s.subjectId,s.treeId);if(!first.has(tree)||compareTime(s.createdAt,first.get(tree))<0)first.set(tree,s.createdAt);}
   for await(const s of candidates.call(this,productId,subjectId,false,null,true)){
    if(!await this.openShareTo(s,subjectId)||await roleFor?.({productId,subjectId:s.subjectId})===ROLE_TESTER)continue;
    picked.push({id:s.shareId,shareId:s.shareId,momentId:'',treeId:s.treeId,ownerId:s.subjectId,at:first.get(key(s.productId,s.subjectId,s.treeId))});
   }
   return this.actsPage(picked,page);
  },
  async visibleSocialShare(share,actor){
   return share.status==='active' && !await this.isHiddenShare(share)
    && !isPublicSuspendedOwner(share.productId,share.subjectId)
    && !await isPrivateTree?.(share.productId,share.subjectId,share.treeId)
    && !await this.isBlocked({productId:share.productId,blockerSubjectId:actor,blockedSubjectId:share.subjectId});
  },
  async setReaction({productId,shareId,subjectId,enabled,kind='heart'}){const value=key(productId,shareId,subjectId,kind);if(enabled){reactionSet.add(value);reactionTimes.set(value,now());}else{reactionSet.delete(value);reactionTimes.delete(value);}},
  async isBlocked({productId,blockerSubjectId,blockedSubjectId}){return isBlockedPair(productId,blockerSubjectId,blockedSubjectId);},
  // #1846 2단계: 일반 댓글(최신순) + 그 부모의 답글(오래된 순). 지워진 부모라도 답글이 남아 있으면 자리 표시로 준다.
  async listComments({productId,shareId,limit,before=null,beforeId=null,hideAi=false,viewerSubjectId=null,deletedAfter=null,focus=null}){
   // 쪽 경계와 정렬은 같은 비교(코드 단위)를 쓴다 — PostgreSQL 의 (created_at, comment_id) 행 비교와 같은 뜻.
   let rows=[...comments.values()].filter(v=>v.productId===productId&&v.shareId===shareId&&(v.targetKind||'tree')!=='moment'&&!isBlockedPair(productId,viewerSubjectId,v.subjectId)&&!(viewerSubjectId&&viewerHides.has(key(productId,viewerSubjectId,'comment',v.id))));
   if(focus)rows=rows.filter(v=>v.id===focus.id||v.id===focus.parentId);
   if(roleFor)rows=await Promise.all(rows.map(async v=>({...v,...(await roleFor({productId,subjectId:v.subjectId})===ROLE_AI_CUSTOMER?{aiTester:true}:{})})));
   if(normalizeHideAi(hideAi).comments)rows=rows.filter(v=>!v.aiTester);
   const recoverable=v=>v.status==='deleted'&&!!deletedAfter&&v.updatedAt>=deletedAfter&&v.subjectId!==DELETED_COMMENT_SUBJECT&&!!viewerSubjectId&&(v.deletedByRole==='author'?v.subjectId===viewerSubjectId:(v.deletedByRole==null||v.deletedByRole==='tree_owner')&&(this.shares||[]).some(s=>s.productId===productId&&s.shareId===shareId&&s.subjectId===viewerSubjectId));
   const parents=rows.filter(v=>!v.parentId&&(v.status==='visible'||recoverable(v)||(v.status==='deleted'&&rows.some(r=>r.parentId===v.id&&(r.status==='visible'||recoverable(r)))))
    &&!isPublicSuspendedOwner(productId,v.subjectId)&&!pendingDeletions.has(key(productId,v.subjectId)))
    .filter(v=>!before||String(v.createdAt)<String(before)||(String(v.createdAt)===String(before)&&String(v.id)<String(beforeId||'')))
    .sort((a,b)=>compareText(b.createdAt,a.createdAt)||compareText(b.id,a.id)).slice(0,limit);
   const ids=new Set(parents.map(v=>v.id));
   return [...parents,...rows.filter(v=>v.parentId&&ids.has(v.parentId)&&(v.status==='visible'||recoverable(v))&&!isPublicSuspendedOwner(productId,v.subjectId)&&!pendingDeletions.has(key(productId,v.subjectId)))].map(copy);
  },
  async getComment({productId,commentId}){const row=comments.get(key(productId,commentId));return row?copy(row):null;},
  async updateComment({productId,commentId,subjectId,body}){const row=comments.get(key(productId,commentId));if(!row||row.status!=='visible'||row.subjectId!==subjectId)return null;row.body=body;row.updatedAt=now();row.editedAt=row.updatedAt;return copy(row);},
  async createComment(input){const existing=[...comments.values()].find(v=>v.productId===input.productId&&v.subjectId===input.subjectId&&v.clientKey===input.clientKey&&(v.targetKind??'tree')==='tree');if(existing)return copy(existing);const at=now(),row={id:input.commentId,...input,parentId:input.parentId||'',sec:input.sec??null,status:'visible',deletedByRole:null,createdAt:at,updatedAt:at,editedAt:null};comments.set(key(input.productId,input.commentId),row);return copy(row);},
  // 지울 수 있는 사람은 PostgreSQL 저장소와 같다 — 작성자, 그 공유 행의 주인(둘 다 'deleted'), admin 표시가 붙은 운영자('hidden'과 감사 기록).
  // 주인은 다른 메서드와 같이 seedShares로 넣은 공유 행의 subjectId로 가린다(운영의 lovetree_shares.subject_id에 해당).
  async deleteComment({productId,commentId,subjectId,admin=false,reason=null}){
   const row=comments.get(key(productId,commentId));
   if(!row||row.status!=='visible')return null;
   const isOwner=(this.shares||[]).some(share=>share.productId===productId&&share.shareId===row.shareId&&share.subjectId===subjectId);
   if(!admin&&row.subjectId!==subjectId&&!isOwner)return null;
   row.status=admin?'hidden':'deleted';row.deletedByRole=admin?null:(row.subjectId===subjectId?'author':'tree_owner');row.updatedAt=now();
   if(admin)audits.push({productId,targetType:'comment',targetId:commentId,action:'hide_comment',actorSubjectId:subjectId,reason:reason||null});
   return copy(row);
  },
  // 지운 역할에 맞는 작성자 또는 트리 주인만 복원한다. 옛 NULL 기록은 주인만 복원한다.
  async restoreDeletedComment({productId,commentId,subjectId,deletedAfter}){
   const row=comments.get(key(productId,commentId));
   if(!row||row.subjectId===DELETED_COMMENT_SUBJECT||row.status!=='deleted'||row.updatedAt<deletedAfter)return null;
   const isOwner=(this.shares||[]).some(share=>share.productId===productId&&share.shareId===row.shareId&&share.subjectId===subjectId);
   if(row.deletedByRole==='author'?row.subjectId!==subjectId:!isOwner)return null;
   row.status='visible';row.deletedByRole=null;row.updatedAt=now();
   return copy(row);
  },
  async createReport(input){const existing=[...reports.values()].find(v=>v.productId===input.productId&&v.subjectId===input.subjectId&&v.clientKey===input.clientKey);if(existing)return copy(existing);const row={id:input.reportId,shareId:input.shareId,reporterSubjectId:input.subjectId,subjectId:input.subjectId,reason:input.reason,clientKey:input.clientKey,productId:input.productId,commentId:input.commentId??null,momentId:input.momentId??null,status:'open',createdAt:now(),resolvedAt:null,hidden:false};reports.set(key(input.productId,input.reportId),row);return {...copy(row),targetKind:reportTargetKind(row)};},
  async blockOwner({productId,blockerSubjectId,blockedSubjectId}){
   blocks.add(key(productId,blockerSubjectId,blockedSubjectId));
   // 운영 저장소는 차단과 같은 거래에서 양방향 팔로우를 지운다. 소식 줄도 표에 없으므로 함께 지운다.
   followNews.delete(key(productId,blockerSubjectId,blockedSubjectId));
   followNews.delete(key(productId,blockedSubjectId,blockerSubjectId));
   if(dropFollows)await dropFollows({productId,first:blockerSubjectId,second:blockedSubjectId});
   await onBlock?.(productId,blockerSubjectId,blockedSubjectId);
  },
  bindBlockFollowDrop(fn){dropFollows=typeof fn==='function'?fn:null;},
  // #3135: 팔로우 저장소가 쓰는 공개 아이디 저장소를 받아 둔다. 순위의 팔로워 수가 공개 아이디 없는 팔로워를 세지 않게 한다(운영은 아이디 표를 바로 읽는다).
  bindFollowHandles(repo){followHandles=typeof repo?.handlesFor==='function'?repo:null;},
  async unblockOwner({productId,blockerSubjectId,blockedSubjectId}){blocks.delete(key(productId,blockerSubjectId,blockedSubjectId));},
  async listBlockedSubjects({productId,blockerSubjectId}){return [...blocks].map(v=>v.split('\0')).filter(([p,b])=>p===productId&&b===blockerSubjectId).map(([,,blocked])=>blocked);},
  // #2246: AI 반응 받기 설정 — 행이 없으면 기본 받음(true).
  // #2246: AI 반응 받기 설정 — 행이 없으면 기본 받음(true).
  async getAiReactionSettings({productId,subjectId}){return normalizeAiReactionSettings(aiReactionPrefs.get(key(productId,subjectId)));},
  async setAiReactionSettings({productId,subjectId,receiveAi,scope}){const next=normalizeAiReactionSettings({...normalizeAiReactionSettings(aiReactionPrefs.get(key(productId,subjectId))),...(receiveAi===undefined?{}:{receiveAi}),...(scope===undefined?{}:{scope})});aiReactionPrefs.set(key(productId,subjectId),next);return {...next};},
  async aiReactionPrefCounts({productId}){let on=0,off=0,noComments=0;for(const [k,v] of aiReactionPrefs){if(!k.startsWith(productId+'\0'))continue;if(!v.receiveAi)off+=1;else{on+=1;if(v.scope==='no_comments')noComments+=1;}}return {on,off,noComments};},
  async listViewerHides({productId,subjectId}){return [...viewerHides.values()].filter(v=>v.productId===productId&&v.subjectId===subjectId).sort((a,b)=>b.at-a.at).map(v=>({kind:v.kind,id:v.itemId,title:v.title,at:v.at}));},
  async upsertViewerHide({productId,subjectId,kind,itemId,title,hiddenAt}){viewerHides.set(key(productId,subjectId,kind,itemId),{productId,subjectId,kind,itemId,title,at:new Date(hiddenAt).getTime()});},
  async deleteViewerHide({productId,subjectId,kind,itemId}){viewerHides.delete(key(productId,subjectId,kind,itemId));},
  async clearViewerHides({productId,subjectId}){for(const [k,v] of viewerHides)if(v.productId===productId&&v.subjectId===subjectId)viewerHides.delete(k);},
  async listReports({productId,limit}){return [...reports.values()].filter(v=>v.productId===productId).slice(0,limit).map(row=>{const hidden=row.commentId?(comments.get(key(productId,row.commentId))?.status==='hidden'):row.momentId?hiddenMoments.has(key(productId,(this.shares||[]).find(s=>s.shareId===row.shareId)?.subjectId||'',(this.shares||[]).find(s=>s.shareId===row.shareId)?.treeId||'',row.momentId)):hiddenShares.has(key(productId,row.shareId));const comment=row.commentId?comments.get(key(productId,row.commentId)):null;return {...copy(row),targetKind:reportTargetKind(row),hidden,commentAuthorSubjectId:comment?.status!=='deleted'?comment?.subjectId:null,commentDeleted:comment?.status==='deleted'};});},
  async moderateStoryReport({productId,reportId,status,actorSubjectId,reason,prefix='sb.'}){const row=reports.get(key(productId,reportId));if(!row||row.commentId||row.momentId||!String(row.shareId).startsWith(prefix))return null;row.status=status;row.resolvedAt=now();audits.push({productId,reportId,targetType:'report',targetId:reportId,action:status,actorSubjectId,reason:reason||null});return copy(row);},
  async moderateReport({productId,reportId,status,visibility,actorSubjectId,reason=null}){
   const row=reports.get(key(productId,reportId));
   if(!row)return null;
   row.status=status;
   row.resolvedAt=now();
   audits.push({productId,reportId,action:status,actorSubjectId,reason});
   const hiddenKey=key(productId,row.shareId),wasHidden=hiddenShares.has(hiddenKey);
   if(visibility==='hidden')hiddenShares.add(hiddenKey);
   else hiddenShares.delete(hiddenKey);
   if(wasHidden!==(visibility==='hidden'))audits.push({productId,reportId,action:visibility==='hidden'?'hide_share':'restore_share',actorSubjectId,reason});
   row.hidden=visibility==='hidden';
   return copy(row);
  },
  // ===== #1098 2단계 — 순간 단위 ♡·댓글(러브버드 규칙) =====
  // 반응 종류는 ♡ 하나(서비스 계층이 막는다), 같은 요청 두 번은 한 칸(묶음의 성질), 숫자는 시험 계정(tester)을 빼고
  // AI 명예회원(ai_customer) 비트를 함께 내려준다.
  async setMomentReaction({productId,shareId,momentId,subjectId,enabled,kind='heart'}){const value=key(productId,shareId,momentId,subjectId,kind);if(enabled){momentReactions.add(value);momentReactionTimes.set(value,now());}else{momentReactions.delete(value);momentReactionTimes.delete(value);}},
  momentStatsForIds,
  momentStatsForShares,
  async momentStats({momentId,...scope}){
   return (await momentStatsForIds({...scope,momentIds:[momentId]})).get(momentId);
  },
  // #1846 2단계: 일반 댓글(최신순) + 그 부모의 답글(오래된 순). 지워진 부모라도 답글이 남아 있으면 자리 표시로 준다.
  async listMomentComments({productId,shareId,momentId,limit=50,hideAi=false,viewerSubjectId=null,deletedAfter=null}){
   let all=[...comments.values()].filter(v=>v.productId===productId&&v.shareId===shareId&&v.momentId===momentId&&v.targetKind==='moment'&&!isBlockedPair(productId,viewerSubjectId,v.subjectId)&&!(viewerSubjectId&&viewerHides.has(key(productId,viewerSubjectId,'comment',v.id))));
   if(normalizeHideAi(hideAi).comments&&roleFor){const kept=[];for(const v of all){if(await roleFor({productId,subjectId:v.subjectId})===ROLE_AI_CUSTOMER)continue;kept.push(v);}all=kept;}
   const withPublicAuthor=async (ordered,max=Infinity)=>{
    const rows=[];
    for(const row of ordered){
     if(rows.length>=max)break;
     const role=await roleFor?.({productId,subjectId:row.subjectId});
     if(role!==ROLE_TESTER&&!isPublicSuspendedOwner(productId,row.subjectId)&&!pendingDeletions.has(key(productId,row.subjectId)))rows.push({...copy(row),aiTester:role===ROLE_AI_CUSTOMER});
    }
    return rows;
   };
   const recoverable=v=>v.status==='deleted'&&!!deletedAfter&&v.updatedAt>=deletedAfter&&v.subjectId!==DELETED_COMMENT_SUBJECT&&!!viewerSubjectId&&(v.deletedByRole==='author'?v.subjectId===viewerSubjectId:(v.deletedByRole==null||v.deletedByRole==='tree_owner')&&(this.shares||[]).some(s=>s.productId===productId&&s.shareId===shareId&&s.subjectId===viewerSubjectId));
   const parentRows=all.filter(v=>!v.parentId&&(v.status==='visible'||recoverable(v)||(v.status==='deleted'&&all.some(r=>r.parentId===v.id&&(r.status==='visible'||recoverable(r))))))
    .sort((a,b)=>compareTime(b.createdAt,a.createdAt));
   const parents=await withPublicAuthor(parentRows,limit??Infinity);
   const ids=new Set(parents.map(v=>v.id));
   const replies=all.filter(v=>v.parentId&&ids.has(v.parentId)&&(v.status==='visible'||recoverable(v)))
    .sort((a,b)=>compareTime(a.createdAt,b.createdAt));
   return [...parents,...(await withPublicAuthor(replies))];
  },
  async createMomentComment(input){
   const existing=[...comments.values()].find(v=>v.productId===input.productId&&v.subjectId===input.subjectId&&v.clientKey===input.clientKey&&v.targetKind==='moment'&&v.momentId===input.momentId);
   if(existing)return copy(existing);
   // 시각은 한 번만 잰다. 두 번 재면 흐르는 시계에서 만든 때와 고친 때가 달라져, 고치지 않은 댓글에 "수정됨"이 붙는다.
   const at=now(),row={id:input.commentId,...input,parentId:input.parentId||'',sec:input.sec??null,targetKind:'moment',status:'visible',deletedByRole:null,createdAt:at,updatedAt:at,editedAt:null};
   comments.set(key(input.productId,input.commentId),row);
   return copy(row);
  },
  async getReport({productId,reportId}){const row=reports.get(key(productId,reportId));return row?copy(row):null;},
  // 순간 댓글 신고는 트리 신고와 같은 신고 표·운영센터 길로 처리한다 — 숨기면 트리가 아니라 그 댓글만 숨겨진다.
  async moderateMomentCommentReport({productId,reportId,status,visibility,actorSubjectId,reason=null}){
   const row=reports.get(key(productId,reportId));
   if(!row||!row.commentId)return null;
   row.status=status;row.resolvedAt=now();
   audits.push({productId,reportId,targetType:'report',targetId:reportId,action:status,actorSubjectId,reason});
   const comment=comments.get(key(productId,row.commentId));
   let hidden=!!comment&&comment.status==='hidden';
   if(visibility==='hidden'&&comment&&comment.status==='visible'){
    comment.status='hidden';comment.updatedAt=now();hidden=true;
    audits.push({productId,targetType:'comment',targetId:row.commentId,action:'hide_comment',actorSubjectId,reason});
   }
   row.hidden=hidden;
   return copy(row);
  },
  // #2351 2단계: 순간 신고 처리(메모리) — PostgreSQL 저장소와 같은 모양.
  async moderateMomentReport({productId,reportId,status,visibility,actorSubjectId,reason=null}){
   const row=reports.get(key(productId,reportId));
   if(!row||!row.momentId||row.commentId)return null;
   row.status=status;row.resolvedAt=now();
   audits.push({productId,reportId,targetType:'report',targetId:reportId,action:status,actorSubjectId,reason:reason||null});
   const share=(this.shares||[]).find(s=>s.productId===productId&&s.shareId===row.shareId);
   let hidden=false;
   if(share){
    const k=key(productId,share.subjectId,share.treeId,row.momentId);
    hidden=hiddenMoments.has(k);
    if(visibility==='hidden'&&!hidden){
     hiddenMoments.add(k);hidden=true;
     audits.push({productId,targetType:'moment',targetId:row.momentId,action:'hide_moment',actorSubjectId,reason:reason||null});
    }
   }
   row.hidden=hidden;
   return copy(row);
  },
 // ===== #1098 3단계 — 내 소식(목록·안 읽은 수·읽음 시각) =====
 // 표(server/db/my-news-postgres.js)와 같은 규칙을 메모리에서 그대로 흉내 낸다: 내(계정) 공유 행에 남은
 // ♡(heart)·댓글·담기를 하루(KST)·종류·대상으로 묶고, 자기 것·시험 계정·숨김·삭제 댓글은 빼며,
 // AI 명예회원(ai_customer) 몫은 aiCount 로 구분한다.
 // #2840: 팔로우 표(lovetree_community_follows)의 메모리 사본 — 팔로우 저장소가 쓰고 소식이 읽는다.
 noteFollowNews({productId,followerSubjectId,followeeSubjectId,createdAt}){followNews.set(key(productId,followerSubjectId,followeeSubjectId),createdAt);},
 // #3021: 발견 게시물 반응('fell') 소식 — 메모리 사본. PostgreSQL 은 표에서 바로 읽는다.
 noteDiscoveryNews({productId,actor,owner,discoveryId,kind,createdAt,title='',videoId='',source='link',treeId='',momentId=''}){if(kind==='fell'&&actor!==owner)discoveryNews.set(key(productId,discoveryId,actor),{productId,actor,owner,discoveryId,kind,createdAt,title,videoId,source,treeId,momentId});},
 updateDiscoveryNews({productId,discoveryId,title='',videoId='',source='link',treeId='',momentId=''}){for(const row of discoveryNews.values())if(row.productId===productId&&row.discoveryId===discoveryId){row.title=title;row.videoId=videoId;row.source=source;row.treeId=treeId;row.momentId=momentId;}},
 removeDiscoveryNews({productId,actor,discoveryId}){if(actor===undefined){for(const k of [...discoveryNews.keys()]){const row=discoveryNews.get(k);if(row.productId===productId&&row.discoveryId===discoveryId)discoveryNews.delete(k)}}else discoveryNews.delete(key(productId,discoveryId,actor));},
 removeFollowNews({productId,followerSubjectId,followeeSubjectId}){followNews.delete(key(productId,followerSubjectId,followeeSubjectId));},
 async listNewsEvents({productId,subjectId,targets}){
  const role=async actor=>roleFor?await roleFor({productId,subjectId:actor}):null;
  const shares=new Map((this.shares||[]).filter(row=>row.productId===productId).map(row=>[row.shareId,row]));
  const events=[];
  const push=async row=>{
   const share=shares.get(row.shareId);
   if(!share||row.actor===subjectId||isBlockedPair(productId,subjectId,row.actor)||!await this.visibleSocialShare(share,row.actor))return;
   // #2351 3단계: 정지 중인 회원이 남긴 ♡·댓글·담기는 소식에 세지 않는다(PostgreSQL과 같은 경계).
   // #3135: 탈퇴 대기인 회원이 남긴 것도 같다(취소하면 다시 보인다).
   if(isPublicSuspendedOwner(productId,row.actor)||pendingDeletions.has(key(productId,row.actor)))return;
   const replyToMe=row.kind==='reply'&&row.replyTo===subjectId;
   const ownNews=share.subjectId===subjectId&&row.kind!=='reply'
    && !(row.kind==='comment'&&row.replyTo===subjectId)
    && Object.hasOwn(targets,share.treeId)
    && (row.targetKind!=='moment'||targets[share.treeId].includes(row.momentId));
   if(!replyToMe&&!ownNews)return;
   // 남의 트리에서 내 댓글에 달린 답글은 해당 트리의 공개·차단 경계도 확인한다.
   if(replyToMe&&!await this.visibleSocialShare(share,subjectId))return;
   const actorRole=await role(row.actor);
   if(actorRole===ROLE_TESTER)return;
   events.push({...row,treeId:share.treeId,ownerId:share.subjectId,isAi:actorRole===ROLE_AI_CUSTOMER});
  };
  for(const [value,at] of favoriteTimes){const [p,shareId,actor]=value.split('\0');if(p===productId)await push({shareId,actor,kind:'favorite',targetKind:'tree',momentId:'',body:null,createdAt:at});}
  for(const [value,at] of reactionTimes){const [p,shareId,actor,kind]=value.split('\0');if(p===productId&&kind==='heart')await push({shareId,actor,kind:'heart',targetKind:'tree',momentId:'',body:null,createdAt:at});}
  for(const [value,at] of momentReactionTimes){const [p,shareId,momentId,actor,kind]=value.split('\0');if(p===productId&&(kind||'heart')==='heart')await push({shareId,actor,kind:'heart',targetKind:'moment',momentId,body:null,createdAt:at});}
  for(const row of comments.values()){
   if(row.productId!==productId||row.status!=='visible')continue;
   const parent=row.parentId?comments.get(key(productId,row.parentId)):null;
   if(row.parentId&&(!parent||!['visible','deleted'].includes(parent.status)))continue;
   const base={shareId:row.shareId,actor:row.subjectId,targetKind:row.targetKind??'tree',momentId:row.momentId??'',body:row.body,createdAt:row.createdAt,replyTo:parent?.subjectId||null,commentId:row.id};
   await push({...base,kind:'comment'});
   if(parent&&!parent.parentId)await push({...base,kind:'reply'});
  }
  // #2840: 나를 팔로우한 사람마다 한 줄 — 차단·시험 계정·정지 회원은 기존 소식과 같은 경계로 거른다.
  // #3001: 봇(ai_customer)에게는 팔로우 알림을 보내지 않는다.
  const followeeIsBot=await role(subjectId)===ROLE_AI_CUSTOMER;
  for(const [value,at] of followNews){
   const [p,follower,followee]=value.split('\0');
   if(p!==productId||followee!==subjectId||follower===subjectId||followeeIsBot)continue;
   if(isBlockedPair(productId,subjectId,follower)||isPublicSuspendedOwner(productId,follower)||pendingDeletions.has(key(productId,follower)))continue;
   const actorRole=await role(follower);
   if(actorRole===ROLE_TESTER)continue;
   events.push({shareId:'',actor:follower,kind:'follow',targetKind:'member',momentId:'',body:null,createdAt:at,treeId:'',ownerId:subjectId,isAi:actorRole===ROLE_AI_CUSTOMER});
  }
  // #3021: 내 발견 게시물에 남은 다른 사람의 '나도 빠졌어' — 자기 글·차단·제재·시험 계정은 뺀다.
  for(const row of discoveryNews.values()){
   if(row.productId!==productId||row.owner!==subjectId||row.actor===subjectId)continue;
   if(isBlockedPair(productId,subjectId,row.actor)||isPublicSuspendedOwner(productId,row.actor)||pendingDeletions.has(key(productId,row.actor)))continue;
   const actorRole=await role(row.actor);
   if(actorRole===ROLE_TESTER)continue;
   events.push({shareId:'',actor:row.actor,kind:'discovery',targetKind:'discovery',momentId:'',body:null,createdAt:row.createdAt,treeId:'',ownerId:subjectId,isAi:actorRole===ROLE_AI_CUSTOMER,discoveryId:row.discoveryId,discoveryTitle:row.title||'',discoveryVideo:row.videoId||'',discoverySource:row.source||'link',discoveryTreeId:row.treeId||'',discoveryMomentId:row.momentId||''});
  }
  return events;
 },
 async reportNewsTimes({productId,subjectId,limit=50}){
  return [...reports.values()].filter(row=>isReportNews(row,productId,subjectId))
   .map(row=>row.resolvedAt).sort((a,b)=>Date.parse(b)-Date.parse(a)).slice(0,limit);
 },
 async unreadReportNewsCount({productId,subjectId,after=null}){
  const cutoff=after===null?null:Date.parse(after);
  let count=0;
  for(const row of reports.values()){
   if(isReportNews(row,productId,subjectId)&&(cutoff===null||Date.parse(row.resolvedAt)>cutoff))count++;
  }
  return count;
 },
 async listMyNewsLines({productId,subjectId,limit=50,targets,hideAi=false,v51=false}){
  let events=await this.listNewsEvents({productId,subjectId,targets});
  events=events.filter(e=>!hiddenNewsEvent(hideAi,e)).sort((a,b)=>compareTime(b.createdAt,a.createdAt)||compareText(a.actor,b.actor));
  const lines=new Map();
  for(const event of events){
   const id=newsLineId(event,v51);
   const discovery=v51&&event.kind==='discovery';
   const line=lines.get(id)??{id,day:discovery?'':seoulDay(event.createdAt),kind:event.kind,targetKind:event.targetKind,shareId:event.shareId,treeId:discovery?(event.discoveryTreeId||''):event.treeId,momentId:discovery?(event.discoveryMomentId||''):(event.momentId||''),count:0,aiCount:0,lastAt:event.createdAt,lastBody:null,commentId:'',actorSubjectIds:new Set(),...(discovery?{discoveryId:event.discoveryId,title:event.discoveryTitle||'',video:event.discoveryVideo||'',source:event.discoverySource||'link'}:{})};
   line.actorSubjectIds.add(event.actor);
   line.count+=1;
   if(event.isAi)line.aiCount+=1;
   if(String(event.createdAt)>=String(line.lastAt)){line.lastAt=event.createdAt;if(event.kind==='comment'||event.kind==='reply'){line.lastBody=event.body;line.commentId=event.commentId||'';}}
   lines.set(id,line);
  }
  return [...lines.values()]
   .sort((a,b)=>String(b.lastAt).localeCompare(String(a.lastAt))||String(b.day).localeCompare(String(a.day))||a.kind.localeCompare(b.kind)||a.targetKind.localeCompare(b.targetKind)||a.shareId.localeCompare(b.shareId)||a.momentId.localeCompare(b.momentId)||a.id.localeCompare(b.id))
   .slice(0,limit).map(line=>copy({...line,actorSubjectIds:[...line.actorSubjectIds]}));
 },
 async unreadNewsCount(input){return Object.values(await this.unreadNewsByKind(input)).reduce((sum,n)=>sum+n,0);},
 async unreadNewsByKind({productId,subjectId,after=null,targets,hideAi=false,v51=false}){
  let events=await this.listNewsEvents({productId,subjectId,targets});
  events=events.filter(e=>!hiddenNewsEvent(hideAi,e));
  const cutoff=after?Date.parse(after):null;
  const ids=new Map();
  for(const event of events){
   if(cutoff!==null&&!(Date.parse(event.createdAt)>cutoff))continue;
   ids.set(newsLineId(event,v51),event.kind);
  }
  const byKind={};for(const kind of ids.values())byKind[kind]=(byKind[kind]||0)+1;
  return byKind;
 },
 // #2711: 트리별 새 반응 사건 수 — PostgreSQL(my-news-postgres.js treeNewsCounts)과 같은 모양.
 async treeNewsCounts({productId,subjectId,afterByTree=null,targets,hideAi=false}){
  let events=await this.listNewsEvents({productId,subjectId,targets});
  events=events.filter(e=>!hiddenNewsEvent(hideAi,e));
  const trees={};
  for(const event of events){
   if(event.ownerId!==subjectId)continue;
   const raw=afterByTree?.[event.treeId];
   if(raw){const cutoff=Date.parse(raw);if(Number.isFinite(cutoff)&&!(Date.parse(event.createdAt)>cutoff))continue;}
   const bucket=event.kind==='heart'?'heart':event.kind==='favorite'?'favorite':(event.kind==='comment'||event.kind==='reply')?'comment':null;
   if(!bucket)continue;
   const entry=trees[event.treeId]||(trees[event.treeId]={heart:0,comment:0,favorite:0});
   entry[bucket]+=1;
  }
  return trees;
 },
 async markNewsRead({productId,subjectId,at}){
  const value=key(productId,subjectId),next=String(at),prev=newsReads.get(value);
  if(!prev||Date.parse(next)>=Date.parse(prev))newsReads.set(value,next);
  return newsReads.get(value)??null;
 },
 async lastNewsReadAt({productId,subjectId}){return newsReads.get(key(productId,subjectId))??null;},
  inspect(){return {favorites:[...favorites],reactions:[...reactionSet],momentReactions:[...momentReactions],comments:[...comments.values()].map(copy),reports:[...reports.values()].map(copy),blocks:[...blocks],hiddenShares:[...hiddenShares],hiddenMoments:[...hiddenMoments],audits:audits.map(copy),newsReads:[...newsReads.entries()].map(([value,at])=>({value,at}))};}
 };
}
