import {
  blockedPairSql, blockedWithViewerSql, discoverOptInSql, discoverShareCandidateSql, hiddenTreeSql, pendingDeletionOwnerSql, publicUnhiddenShareSql, publicUnhiddenTreeSql, suspendedOwnerSql, visibleSocialShareSql
} from './social-visibility-sql.js';
import { sanctionActionFor } from '../member-sanctions.js';
import { reportTargetKind } from '../report-target-kind.js';
import { DELETED_COMMENT_SUBJECT } from './account-postgres.js';
import { deletedCommentVisibleSql } from './comment-restore-sql.js';
import {lockFollowPair} from './follows-postgres.js';
import { countedActorSql, countedVoterSql, listedFollowerSql, rankingOwnerSql } from './ranking-policy-sql.js';
import { createDiscoverProjectionRepo } from './discover-projection-postgres.js';
import { ApiError } from '../errors.js';
import { createWorkspaceRepo } from './postgres.js';
import { createShareRepo } from './shares-postgres.js';
import { createTreeVisibilityRepo } from './tree-visibility-postgres.js';
import { latestHumanModerationAudit, lockComment, lockReportTarget, lockShareWorkspace, lockWorkspace, moderationTransaction } from './moderation-lock-postgres.js';
import { normalizeAiReactionSettings, normalizeHideAi } from '../ai-reaction-settings.js';
import { primeShareModeOrder, shareModeOrderSql } from './share-mode-sql.js';

const iso=value=>value instanceof Date?value.toISOString():value?String(value):null;
const shareRow=value=>{
 if(!value)return null;
 const mapped={shareId:value.share_id,subjectId:value.subject_id,treeId:value.tree_id,entryMomentId:value.entry_moment_id,view:value.initial_view,status:value.status,momentCount:Number(value.moment_count)||0,ownerCountryCode:value.owner_country_code||'',createdAt:iso(value.created_at)};
 if(value.mode==='video')mapped.mode='video';
 return mapped;
};
// #1098 2단계: 대상 칸(target_kind·moment_id)을 함께 내려준다. 기존 행(트리 단위)은 'tree'·빈 값이다.
const commentRow=value=>value&&({id:value.comment_id,shareId:value.share_id,subjectId:value.subject_id,body:value.body,sec:value.sec==null?null:Number(value.sec),status:value.status,deletedByRole:value.deleted_by_role??null,targetKind:value.target_kind||'tree',momentId:value.moment_id||'',parentId:value.parent_id||'',createdAt:iso(value.created_at),updatedAt:iso(value.updated_at),editedAt:value.edited_at?iso(value.edited_at):null});
const reportRow=value=>value&&({id:value.report_id,shareId:value.share_id,reporterSubjectId:value.reporter_subject_id,reason:value.reason,status:value.status,commentId:value.comment_id||null,momentId:value.moment_id||null,targetKind:reportTargetKind(value),createdAt:iso(value.created_at),resolvedAt:iso(value.resolved_at),hidden:value.is_hidden===true||value.hidden===true});
const sanctionRow=value=>value&&({id:Number(value.id),subjectId:value.subject_id,kind:value.kind,reason:value.reason||null,endsAt:iso(value.ends_at),emailHash:value.email_hash||null,createdBy:value.created_by,createdAt:iso(value.created_at)});
// #2351 3단계 보완: 이의 신청 행. 제재 종류는 목록에서만 함께 읽는다(sanction_kind).
const appealRow=value=>value&&({id:Number(value.id),subjectId:value.subject_id,sanctionId:Number(value.sanction_id),sanctionKind:value.sanction_kind||null,body:value.body,status:value.status,decisionReason:value.decision_reason||null,decidedBy:value.decided_by||null,decidedAt:iso(value.decided_at),createdAt:iso(value.created_at)});
const missingTable=error=>!!error&&(error.code==='42P01'||error.code==='42703');
const moderationAuditRow=value=>value&&({id:Number(value.id),productId:value.product_id,reportId:value.report_id||null,targetType:value.target_type,targetId:value.target_id,action:value.action,actorSubjectId:value.actor_subject_id,reason:value.reason||null,changedAt:iso(value.changed_at)});

// 두 둘러보기 경로에서 페이지에 붙이는 반응과 댓글 통계는 같은 SQL을 쓴다.
// #2351 3단계(대표 결정 12-10): 정지·영구 정지·강제 탈퇴 중인 회원이 남긴 공감·즐겨찾기는 남의 숫자에서 뺀다(풀리면 다시 센다).
// 공개 숨김과 같은 경계(suspendedOwnerSql)를 남긴 사람 칸에 건다. 내 것(favored·hearted·mine)은 그대로 본다.
const liveActorSql = alias => `NOT ${suspendedOwnerSql(`${alias}.product_id`, `${alias}.subject_id`)}`;
export const treeSummaryStatsSql = `(SELECT count(*)::int FROM lovetree_community_favorites fv WHERE fv.product_id=s.product_id AND fv.share_id=s.share_id AND ${liveActorSql('fv')}) AS fav_count,
      (SELECT count(*)::int FROM lovetree_community_comments WHERE product_id=s.product_id AND share_id=s.share_id AND target_kind='tree' AND status='visible') AS comment_count,
      (SELECT count(*)::int FROM lovetree_community_reactions rx WHERE rx.product_id=s.product_id AND rx.share_id=s.share_id AND rx.target_kind='tree' AND rx.kind='heart' AND ${liveActorSql('rx')}) AS heart_count,
      EXISTS(SELECT 1 FROM lovetree_community_favorites WHERE product_id=s.product_id AND share_id=s.share_id AND subject_id=$2::text) AS favored,
      EXISTS(SELECT 1 FROM lovetree_community_reactions WHERE product_id=s.product_id AND share_id=s.share_id AND subject_id=$2 AND target_kind='tree' AND kind='heart') AS hearted,
      (SELECT COALESCE(jsonb_object_agg(kind,kind_count),'{}'::jsonb) FROM (
        SELECT rk.kind, count(*)::int AS kind_count FROM lovetree_community_reactions rk
        WHERE rk.product_id=s.product_id AND rk.share_id=s.share_id AND rk.target_kind='tree' AND ${liveActorSql('rk')} GROUP BY rk.kind
      ) t) AS reactions_json,
      (SELECT COALESCE(array_agg(kind ORDER BY kind),'{}') FROM lovetree_community_reactions
        WHERE product_id=s.product_id AND share_id=s.share_id AND subject_id=$2 AND target_kind='tree') AS mine_kinds`;

const followedOwnersSql = `AND $2::text IS NOT NULL AND EXISTS(SELECT 1 FROM lovetree_community_follows f
  WHERE f.product_id=s.product_id AND f.follower_subject_id=$2 AND f.followee_subject_id=s.subject_id)`;

export function createCommunityRepo(pool, { hasRealCustomers = false, discoverProjection = null, targetLocked = false } = {}){
 const countedVoter = countedVoterSql(hasRealCustomers);
 const projection = discoverProjection || (typeof pool.connect==='function' ? createDiscoverProjectionRepo(pool) : null);
 const orderedWrite = (productId, work) => projection ? projection.transaction(productId,work) : work(pool,null);
 const targetWrite = (lock, work) => targetLocked ? work(pool) : moderationTransaction(pool, async client => {
  await lock(client);
  return work(client);
 });
 const commentWrite = (productId, commentId, work) => targetWrite(
  client => lockComment(client, productId, commentId),
  async client => work(client, await projection?.orderFor(client, productId))
 );
 return {
  async withModerationTarget({productId,targetType,targetId,subjectId}, work){
   const result=await moderationTransaction(pool, async client => {
    const commentLocked=targetType!=='comment'||await lockComment(client,productId,targetId);
    // 댓글을 먼저 잡고 부모의 공개 상태도 보호한다. 색인 외래 키 읽기는 막지 않는다.
    const locked=commentLocked&&await lockWorkspace(client,productId,subjectId,{noKeyUpdate:targetType==='comment'});
    const communityRepo=createCommunityRepo(client,{hasRealCustomers,discoverProjection:projection,targetLocked:true});
    return work({locked, communityRepo, workspaceRepo:createWorkspaceRepo(client),
     shareRepo:createShareRepo(client), visibilityRepo:createTreeVisibilityRepo(client)});
   });
   if(result?.changed)projection?.invalidateCounts();
   return result;
  },
  latestHumanModerationAudit(scope){return latestHumanModerationAudit(pool,scope);},
  // 첫 화면 둘러보기 숫자(261116 PR 2) — 둘러보기에 소개된 트리 수와 그 순간 수(공개 집계, 읽기만).
  // 둘러보기 목록(listDiscoverableSummaries)과 같은 규칙(active·3개 이상·discover 켬·숨김·비공개 제외)을
  // 그대로 쓰고, 카드를 만들지 않고 두 숫자만 센다. 시험 계정 거름은 서비스 계층 역할 판정(#678 후속)이 맡는다.
  async discoverTotals({productId}){
   await primeShareModeOrder(pool);
   const {rows}=await pool.query(
    `WITH picked AS (
       -- 트리 id는 계정끼리 겹칠 수 있다(복원 기록) — (계정, 트리)로 묶어 한 행을 고른다(B-08).
       SELECT DISTINCT ON (s.subject_id, s.tree_id) s.*
       FROM lovetree_shares s
       WHERE s.product_id=$1 AND ${discoverShareCandidateSql}
         AND ${discoverOptInSql()}
       ORDER BY s.subject_id, s.tree_id, ${shareModeOrderSql()}s.created_at DESC,s.share_id DESC
     )
     SELECT count(*)::int AS trees, COALESCE(sum(s.moment_count),0)::int AS moments
     FROM picked s
     WHERE ${publicUnhiddenTreeSql}`,
    [productId]
   );
   const row=rows[0]||{};
   return {trees:Number(row.trees||0),moments:Number(row.moments||0)};
  },
  async listDiscoverableSummaries({productId,viewerSubjectId=null,limit=240,sort='latest',weekSince=null,weekUntil=null,ownerSubjectId=null,followOnly=false,countryCode=''}){
   await primeShareModeOrder(pool);
   const followedSql=followOnly?followedOwnersSql:'';
   // #824 결정 1·2: 카드 stats에 이번 주 표 수(week_votes)를 더고, sort='popular'면 그 내림차순으로 정렬한다.
   // 집계 대상은 picked(공개·소개 켬·숨김·비공개 제외)로 한정 — 삭제·비공개된 트리의 표는 집계에서 빠지고 표 행은 남는다.
   const weekSelect=weekSince?`,
      (SELECT count(*)::int FROM lovetree_community_votes v
       WHERE v.product_id=s.product_id AND v.target_kind='tree' AND v.target_id=s.share_id
         AND v.counted AND v.voted_at >= $5 AND ($6::timestamptz IS NULL OR v.voted_at < $6) AND ${countedVoter}) AS week_votes`:'';
   const baseOrder="COALESCE((SELECT max(created_at) FROM lovetree_community_comments WHERE product_id=s.product_id AND share_id=s.share_id AND target_kind='tree' AND status='visible'), s.created_at) DESC, s.created_at DESC, s.share_id DESC";
   const orderSql=(sort==='popular'&&weekSince)?`week_votes DESC, ${baseOrder}`:baseOrder;
   const rankOwners = sort === 'popular';
   const params=weekSince?[productId,viewerSubjectId,limit,ownerSubjectId,weekSince,weekUntil]:[productId,viewerSubjectId,limit,ownerSubjectId];
   // #2440: 지역 고르기 — 나라가 있으면 그 주인 공유만 고른다(서버 내부 전용 조건).
   const countryClause=countryCode?`AND s.owner_country_code=$${params.length+1}`:'';
   if(countryCode)params.push(countryCode);
   // 숨긴 순간 id도 같은 조회에서 함께 내려 준다 — 판정만 따로 묻지 않는다(#2351).
   const hiddenSelect=`, (SELECT COALESCE(jsonb_agg(h.moment_id ORDER BY h.moment_id),'[]'::jsonb) FROM lovetree_community_hidden_moments h WHERE h.product_id=s.product_id AND h.subject_id=s.subject_id AND h.tree_id=s.tree_id) AS hidden_moment_ids`;
   const runQuery=withHidden=>pool.query(
    `WITH picked AS (
       -- 트리 id는 계정끼리 겹칠 수 있다(복원 기록) — (계정, 트리)로 묶어 한 행을 고른다(B-08).
       SELECT DISTINCT ON (s.subject_id, s.tree_id) s.*
       FROM lovetree_shares s
       ${rankOwners ? 'LEFT JOIN lovetree_product_roles owner_role USING (product_id, subject_id)' : ''}
       WHERE s.product_id=$1 AND ${discoverShareCandidateSql}
         AND ($4::text IS NULL OR s.subject_id=$4)
         ${countryClause}
         ${followedSql}
         ${rankOwners ? 'AND ' + rankingOwnerSql(hasRealCustomers) : ''}
         AND ${discoverOptInSql()}
       ORDER BY s.subject_id, s.tree_id, ${shareModeOrderSql()}s.created_at DESC,s.share_id DESC
     )
     SELECT s.*${weekSelect},
      (SELECT max(created_at) FROM lovetree_community_comments WHERE product_id=s.product_id AND share_id=s.share_id AND target_kind='tree' AND status='visible') AS last_activity_at,
      (SELECT count(*)::int FROM lovetree_community_reactions rc WHERE rc.product_id=s.product_id AND rc.share_id=s.share_id AND rc.target_kind='tree' AND ${liveActorSql('rc')}) AS reacts_count,
      -- 담긴 횟수(#1323): 목록 질의 한 번에 내려 보낸다 — 트리마다 따로 묻지 않는다.
      (SELECT c.save_count FROM lovetree_tree_save_counts c
        WHERE (c.product_id,c.subject_id,c.tree_id)=(s.product_id,s.subject_id,s.tree_id)) AS save_count,
      ${treeSummaryStatsSql}${withHidden?hiddenSelect:''}
     FROM picked s
     WHERE ${publicUnhiddenTreeSql}
       AND ($2::text IS NULL OR NOT ${blockedPairSql('s.product_id', '$2', 's.subject_id')})
     ORDER BY ${orderSql} LIMIT $3`,
    params
   );
   // migration 적용 전 구간(표 없음 42P01·칸 없음 42703)에서는 숨김 칸 없이 다시 묻는다.
   let rows;
   try{({rows}=await runQuery(true));}
   catch(error){if(!(error&&(error.code==='42P01'||error.code==='42703')))throw error;({rows}=await runQuery(false));}
   return rows.map(row=>{
    const share={...shareRow(row),hiddenMomentIds:Array.isArray(row.hidden_moment_ids)?row.hidden_moment_ids.filter(id=>typeof id==='string'):[]};
    const reactions={heart:0,like:0,love:0,laugh:0,wow:0,sad:0,angry:0};
    if(row.reactions_json&&typeof row.reactions_json==='object')for(const [kind,n] of Object.entries(row.reactions_json))if(Object.prototype.hasOwnProperty.call(reactions,kind))reactions[kind]=Number(n)||0;
    const stats={favorites:Number(row.fav_count||0),hearts:Number(row.heart_count||0),comments:Number(row.comment_count||0),favored:!!row.favored,hearted:!!row.hearted,weeklyFavorites:Number(row.week_votes||0),reactions,mine:Array.isArray(row.mine_kinds)?row.mine_kinds.filter(Boolean):[]};
    return {share,stats,lastActivityAt:row.last_activity_at?iso(row.last_activity_at):share.createdAt,saveCount:Number(row.save_count||0)};
   });
  },
  async listDiscoverable({productId,viewerSubjectId=null,limit=240,ownerSubjectId=null,followOnly=false,countryCode=''}){
   await primeShareModeOrder(pool);
   const followedSql=followOnly?followedOwnersSql:'';
   const {rows}=await pool.query(
    `WITH picked AS (
       -- 트리 id는 계정끼리 겹칠 수 있다(복원 기록) — (계정, 트리)로 묶어 한 행을 고른다(B-08).
       SELECT DISTINCT ON (s.subject_id, s.tree_id) s.*
       FROM lovetree_shares s
       WHERE s.product_id=$1 AND ${discoverShareCandidateSql}
         AND ($4::text IS NULL OR s.subject_id=$4)
         AND ($5::text IS NULL OR s.owner_country_code=$5)
         ${followedSql}
         AND ${discoverOptInSql()}
       ORDER BY s.subject_id, s.tree_id, ${shareModeOrderSql()}s.created_at DESC,s.share_id DESC
     )
     SELECT s.*,
      (SELECT c.save_count FROM lovetree_tree_save_counts c
        WHERE (c.product_id,c.subject_id,c.tree_id)=(s.product_id,s.subject_id,s.tree_id)) AS save_count
     FROM picked s
     WHERE ${publicUnhiddenTreeSql}
       AND ($2::text IS NULL OR NOT ${blockedPairSql('s.product_id', '$2', 's.subject_id')})
     ORDER BY s.created_at DESC,s.share_id DESC LIMIT $3`,
    [productId,viewerSubjectId,limit,ownerSubjectId,countryCode||null]
   );
   return rows.map(row=>({...shareRow(row),saveCount:Number(row.save_count||0)}));
  },
  // #627 3단계 '다른 팬 보기': 태그 검색이 훑을 공개 공유 행(active·비공개 아님·숨김 없음·차단 없음·요청자 아님).
  // 트리당 한 행(auto 우선)만 고른다. 2026-11-16 대표 결정: 소개 켜짐 + 순간 최소 수 이상만 훑는다
  // (둘러보기 목록과 같은 조건 — 꺼둔 트리의 순간은 다른 팬 보기에도 나오지 않는다).
  // 공개 판정은 공유 읽기 경로(read())와 같게 active+비공개만 본다. 차단은 양방향(isBlocked과 같게)으로 뺀다.
  // treeShareIds: 고른 트리 여럿만 본다. 트리 하나(treeShareId)와 조건이 같다.
  async listPublicTagShares({productId,viewerSubjectId=null,limit=400,treeShareId=null,treeShareIds=null,ownerSubjectId=null,followOnly=false,countryCode=''}){
   await primeShareModeOrder(pool);
   const followedSql=followOnly?followedOwnersSql:'';
   // #3135: 트리 하나만 볼 때는 고르기 전에 그 트리로 좁힌다. 모든 공개 트리를 고른 뒤 하나만 남기지 않는다.
   const picks=treeShareIds??treeShareId,[pickType,pickIs]=treeShareIds?['text[]','=ANY($4::text[])']:['text','=$4'];
   const pickedTreeSql=picks===null?'':`AND (s.subject_id,s.tree_id) ${treeShareIds?'IN':'='} (SELECT t.subject_id,t.tree_id FROM lovetree_shares t WHERE t.product_id=$1 AND t.share_id${pickIs} AND t.status='active')`;
   // 숨긴 순간 id도 같은 조회에서 함께 내려 준다 — 판정만 따로 묻지 않는다(#2351). 고른 줄에만 붙인다.
   const hiddenSelect=`, (SELECT COALESCE(jsonb_agg(h.moment_id ORDER BY h.moment_id),'[]'::jsonb) FROM lovetree_community_hidden_moments h WHERE h.product_id=s.product_id AND h.subject_id=s.subject_id AND h.tree_id=s.tree_id) AS hidden_moment_ids`;
   // #3115: 보는 사람이 가린 트리·순간·사람도 같은 조회에서 내려 별도 조회를 만들지 않는다(주인 가림은 공개 아이디로도 맞춘다).
   const viewerSelect=viewerSubjectId?`, EXISTS(SELECT 1 FROM lovetree_viewer_hides vh WHERE vh.product_id=s.product_id AND vh.subject_id=$2 AND vh.kind='tree' AND vh.item_id=s.share_id) AS viewer_hidden_tree,
     EXISTS(SELECT 1 FROM lovetree_viewer_hides vh WHERE vh.product_id=s.product_id AND vh.subject_id=$2 AND vh.kind='owner' AND (lower(vh.item_id)=lower(s.subject_id) OR EXISTS (SELECT 1 FROM lovetree_account_handles ha WHERE ha.product_id=s.product_id AND ha.subject_id=s.subject_id AND lower(ha.handle)=lower(vh.item_id)))) AS viewer_hidden_owner,
     (SELECT COALESCE(jsonb_agg(vh.item_id ORDER BY vh.item_id),'[]'::jsonb) FROM lovetree_viewer_hides vh WHERE vh.product_id=s.product_id AND vh.subject_id=$2 AND vh.kind='moment') AS viewer_hidden_moments`:'';
   const runQuery=withHidden=>pool.query(
    `WITH chosen AS (WITH picked AS (
       SELECT DISTINCT ON (s.subject_id,s.tree_id) s.*
       FROM lovetree_shares s
       WHERE s.product_id=$1 AND ${discoverShareCandidateSql}
         ${pickedTreeSql}
         AND ($5::text IS NULL OR s.subject_id=$5)
         AND ($6::text IS NULL OR s.owner_country_code=$6)
         ${followedSql}
         AND ${discoverOptInSql()}
       ORDER BY s.subject_id,s.tree_id, ${shareModeOrderSql()}s.created_at DESC,s.share_id DESC
     )
     SELECT s.* FROM picked s
     -- #2614: 한 트리를 골라 보는 범위($4 지정)에서는 주인 본인도 그 트리를 본다(전체 피드의 본인 제외는 범위 없음일 때만).
     WHERE ($2::text IS NULL OR s.subject_id<>$2 OR $4::${pickType} IS NOT NULL)
       AND ${publicUnhiddenShareSql} AND ($2::text IS NULL OR NOT ${blockedWithViewerSql('$1','s.subject_id','$2')})
       AND ($4::${pickType} IS NULL OR EXISTS (
         SELECT 1 FROM lovetree_shares t
         WHERE t.product_id=s.product_id AND t.share_id${pickIs} AND t.status='active' AND t.subject_id=s.subject_id AND t.tree_id=s.tree_id
       ))
     ORDER BY s.created_at DESC,s.share_id DESC LIMIT $3)
     SELECT s.*${withHidden?hiddenSelect+viewerSelect:''} FROM chosen s ORDER BY s.created_at DESC,s.share_id DESC`,
    [productId,viewerSubjectId,limit,picks,ownerSubjectId,countryCode||null]
   );
   // migration 적용 전 구간(표 없음 42P01·칸 없음 42703)에서는 부가 칸 없이 다시 묻는다.
   let rows;
   try{({rows}=await runQuery(true));}
   catch(error){if(!(error&&(error.code==='42P01'||error.code==='42703')))throw error;({rows}=await runQuery(false));}
   return rows.map(row=>{const item={...shareRow(row),hiddenMomentIds:Array.isArray(row.hidden_moment_ids)?row.hidden_moment_ids.filter(id=>typeof id==='string'):[]};if(viewerSubjectId){item.viewerHiddenTree=row.viewer_hidden_tree===true;item.viewerHiddenOwner=row.viewer_hidden_owner===true;item.viewerHiddenMoments=Array.isArray(row.viewer_hidden_moments)?row.viewer_hidden_moments.filter(id=>typeof id==='string'):[];}return item;});
  },
  // #3135: 공유 여럿 가운데 이 사람이 볼 수 있는 것만 한 번에 고른다. 하나씩 볼 때(loadPublicShare)와 같은 조건이다:
  // 거둔 공유 · 나만 보기 · 운영 숨김 · 제재 · 탈퇴 대기 · 양쪽 차단을 뺀다. 왜 빠졌는지는 돌려주지 않는다.
  async listViewableShares({productId,shareIds,viewerSubjectId=null}){
   const {rows}=await pool.query(
    `SELECT s.*, (SELECT COALESCE(jsonb_agg(h.moment_id),'[]'::jsonb) FROM lovetree_community_hidden_moments h WHERE h.product_id=s.product_id AND h.subject_id=s.subject_id AND h.tree_id=s.tree_id) AS hidden_moment_ids
     FROM lovetree_shares s
     WHERE s.product_id=$1 AND s.share_id=ANY($2::text[]) AND ${publicUnhiddenShareSql}
       AND ($3::text IS NULL OR NOT ${blockedWithViewerSql('$1','s.subject_id','$3')})`,
    [productId,shareIds,viewerSubjectId]
   );
   return rows.map(row=>({...shareRow(row),hiddenMomentIds:row.hidden_moment_ids}));
  },
  // #1544: 운영 숨김 판정 — 둘러보기·무대와 같은 (제품, 주인, 트리) 기준이다.
  // 주어진 주소가 직접 숨겨졌거나, 같은 트리의 다른 주소가 숨겨졌으면 숨김이다.
  async isHiddenShare({productId,shareId,subjectId,treeId}){
   // #2351 3단계: 정지·영구 정지·강제 탈퇴 중인 주인도 숨김과 같이 본다(같은 조회 안에서 판정해 횟수를 늘리지 않는다).
   // #3135: 탈퇴 대기인 주인도 같다. 목록(publicUnhiddenShareSql)과 하나씩 읽는 길의 답이 어긋나지 않게 한다. 대기를 취소하면 다시 보인다.
   const hidden=`EXISTS (SELECT 1 FROM lovetree_community_hidden_shares h WHERE h.product_id=$1 AND h.share_id=$2) OR ${hiddenTreeSql('$1', '$3', '$4')}`;
   const suspended=suspendedOwnerSql('$1', '$3'),pending=pendingDeletionOwnerSql('$1', '$3');
   // 제재 표나 탈퇴 대기 표가 없는(적용 전) 구간에서는 있는 판정만으로 묻는다.
   const steps=[[hidden,suspended,pending],[hidden,suspended],[hidden]];
   for(const step of steps){
    try{
     const {rows}=await pool.query(`SELECT 1 WHERE ${step.join(' OR ')}`,[productId,shareId,subjectId,treeId]);
     return rows.length>0;
    }catch(error){if(!missingTable(error)||step===steps.at(-1))throw error;}
   }
   return false;
  },
  async stats({productId,shareId,viewerSubjectId=null,hideAi=false}){
   // #2246·#2249: 주인(받는 쪽)이 막은 종류는 AI 고객 몫을 세지 않는다(공감·담기·댓글을 따로 거른다). 역할 조인으로 거른다.
   const hide=normalizeHideAi(hideAi);
   const aiJoin=(alias,on)=>on?`LEFT JOIN lovetree_product_roles __ar ON __ar.product_id=${alias}.product_id AND __ar.subject_id=${alias}.subject_id`:'';
   const aiOk=on=>on?` AND (__ar.role IS DISTINCT FROM 'ai_customer')`:'';
   const {rows}=await pool.query(
    `SELECT
      (SELECT count(*)::int FROM lovetree_community_favorites f ${aiJoin('f',hide.favorites)} WHERE f.product_id=$1 AND f.share_id=$2 AND ${liveActorSql('f')}${aiOk(hide.favorites)}) AS favorites,
      (SELECT count(*)::int FROM lovetree_community_reactions r ${aiJoin('r',hide.reactions)} WHERE r.product_id=$1 AND r.share_id=$2 AND r.target_kind='tree' AND r.kind='heart' AND ${liveActorSql('r')}${aiOk(hide.reactions)}) AS hearts,
      (SELECT count(*)::int FROM lovetree_community_comments c ${aiJoin('c',hide.comments)} WHERE c.product_id=$1 AND c.share_id=$2 AND c.target_kind='tree' AND c.status='visible'${aiOk(hide.comments)}
        AND NOT EXISTS (SELECT 1 FROM lovetree_viewer_hides h WHERE h.product_id=c.product_id AND h.subject_id=$3::text AND h.kind='comment' AND h.item_id=c.comment_id)) AS comments,
      EXISTS(SELECT 1 FROM lovetree_community_favorites WHERE product_id=$1 AND share_id=$2 AND subject_id=$3) AS favored,
      EXISTS(SELECT 1 FROM lovetree_community_reactions WHERE product_id=$1 AND share_id=$2 AND subject_id=$3 AND target_kind='tree' AND kind='heart') AS hearted`,
    [productId,shareId,viewerSubjectId]
   );
   const row=rows[0]||{};
   const counts=await pool.query(
    `SELECT r.kind,count(*)::int AS n FROM lovetree_community_reactions r ${aiJoin('r',hide.reactions)} WHERE r.product_id=$1 AND r.share_id=$2 AND r.target_kind='tree' AND ${liveActorSql('r')}${aiOk(hide.reactions)} GROUP BY r.kind`,
    [productId,shareId]
   );
   const reactions={heart:0,like:0,love:0,laugh:0,wow:0,sad:0,angry:0};
   for(const r of counts.rows)reactions[r.kind]=Number(r.n);
   let mine=[];
   if(viewerSubjectId){
    const mineRows=await pool.query(
     `SELECT kind FROM lovetree_community_reactions WHERE product_id=$1 AND share_id=$2 AND subject_id=$3 AND target_kind='tree' ORDER BY kind`,
     [productId,shareId,viewerSubjectId]
    );
    mine=mineRows.rows.map(r=>r.kind);
   }
   return {favorites:Number(row.favorites||0),hearts:Number(row.hearts||0),comments:Number(row.comments||0),favored:!!row.favored,hearted:!!row.hearted,reactions,mine};
  },
  async setFavorite({productId,shareId,subjectId,enabled}){
   if(enabled) await pool.query(`INSERT INTO lovetree_community_favorites(product_id,share_id,subject_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[productId,shareId,subjectId]);
   else await pool.query(`DELETE FROM lovetree_community_favorites WHERE product_id=$1 AND share_id=$2 AND subject_id=$3`,[productId,shareId,subjectId]);
  },
  async listFavorites({productId,subjectId}){
   const {rows}=await pool.query(`SELECT f.share_id FROM lovetree_community_favorites f
    JOIN lovetree_shares s ON s.product_id=f.product_id AND s.share_id=f.share_id
    WHERE f.product_id=$1 AND f.subject_id=$2 AND ${visibleSocialShareSql('f.subject_id')}
    ORDER BY f.created_at DESC LIMIT 200`,[productId,subjectId]);
   return rows.map(row=>row.share_id);
  },
  // 투표 기록(#824 대표 결정). append-only — 이미 표가 있으면 아무것도 하지 않고 '이미 있다'로 돌려 준다
  // (1인 1표 영구: 해제·재담기를 반복해도 새 표로 세지 않는다). 대상 종류는 'tree'(공개 트리 카드)와
  // 'stage'(무대 영상 — #792 4단계와 함께) 둘 다 받는다.
  async recordVote({productId,targetKind,targetId,subjectId,counted=true}){
    // counted=false는 가입 7일이 안 된 때 던진 담기 표다(#1918 3번) — 표는 남지만 순위·이번 주 수에서 뺀다.
    const record=async (client,order)=>{
     const {rowCount}=await client.query(
      `INSERT INTO lovetree_community_votes(product_id,target_kind,target_id,subject_id,counted) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [productId,targetKind,targetId,subjectId,counted!==false]
     );
     if(rowCount===1)await order?.refreshRanks([targetId]);
     return {recorded:rowCount===1};
    };
    return targetKind==='tree' ? orderedWrite(productId,record) : record(pool,null);
  },
  async hasVoted({productId,targetKind,targetId,subjectId}){
   const {rows}=await pool.query(
    `SELECT EXISTS(SELECT 1 FROM lovetree_community_votes WHERE product_id=$1 AND target_kind=$2 AND target_id=$3 AND subject_id=$4) AS voted`,
    [productId,targetKind,targetId,subjectId]
   );
   return !!rows[0]?.voted;
  },
  // 주 경계(월~일 KST)는 서비스가 전달한다. 시작을 포함하고 다음 주 시작은 제외한다.
  async weeklyVoteCounts({productId,targetKind,since,until=null}){
   const {rows}=await pool.query(
    `SELECT v.target_id, count(*)::int AS n FROM lovetree_community_votes v
      WHERE v.product_id=$1 AND v.target_kind=$2 AND v.voted_at >= $3
        AND v.counted AND ($4::timestamptz IS NULL OR v.voted_at < $4) AND ${countedVoter}
      GROUP BY v.target_id`,
    [productId,targetKind,since,until]
   );
   const counts={};
   for(const row of rows)counts[row.target_id]=Number(row.n);
   return counts;
  },
  // #3063: 순위가 쓰는 기간별 합계 — 새 표·칸·색인 없이 기존 반응·투표·팔로우 표만 읽는다.
  // 기간은 서비스가 한국 시각 경계로 넘긴다. 기여자 거름은 ranking-policy-sql 한 벌을 따르고,
  // 정지·탈퇴 대기 기여자의 몫은 공개 목록과 같이 뺀다.
  async rankMomentHearts({productId,since=null,until=null}){
   const {rows}=await pool.query(
    `SELECT x.share_id, x.moment_id, count(*)::int AS n
       FROM lovetree_community_reactions x
      WHERE x.product_id=$1 AND x.target_kind='moment' AND x.kind='heart'
        AND ($2::timestamptz IS NULL OR x.created_at >= $2)
        AND ($3::timestamptz IS NULL OR x.created_at < $3)
        AND NOT ${suspendedOwnerSql('x.product_id', 'x.subject_id')}
        AND NOT ${pendingDeletionOwnerSql('x.product_id', 'x.subject_id')}
        AND ${countedActorSql(hasRealCustomers, 'x', 'subject_id')}
      GROUP BY x.share_id, x.moment_id`,
    [productId,since,until]
   );
   return rows.map(row=>({shareId:row.share_id,momentId:row.moment_id,hearts:Number(row.n)||0}));
  },
  async rankTreeVotes({productId,since=null,until=null}){
   const {rows}=await pool.query(
    `SELECT v.target_id, count(*)::int AS n
       FROM lovetree_community_votes v
      WHERE v.product_id=$1 AND v.target_kind='tree' AND v.counted
        AND ($2::timestamptz IS NULL OR v.voted_at >= $2)
        AND ($3::timestamptz IS NULL OR v.voted_at < $3)
        AND NOT ${suspendedOwnerSql('v.product_id', 'v.subject_id')}
        AND NOT ${pendingDeletionOwnerSql('v.product_id', 'v.subject_id')}
        AND ${countedActorSql(hasRealCustomers, 'v', 'subject_id')}
      GROUP BY v.target_id`,
    [productId,since,until]
   );
   return rows.map(row=>({shareId:row.target_id,votes:Number(row.n)||0}));
  },
  // #3135: 팔로워 수는 팔로워 목록과 같은 사람을 센다 — 공개 아이디가 없는 팔로워와 시험 계정은 세지 않는다(listedFollowerSql).
  // 기간으로 자르는 것과 운영 플래그가 켜졌을 때 명예회원 몫을 빼는 것은 순위 정책 그대로다.
  async rankFollowCounts({productId,since=null,until=null,viewerSubjectId=null}){
   const {rows}=await pool.query(
    `SELECT f.followee_subject_id, count(*)::int AS n
       FROM lovetree_community_follows f
      WHERE f.product_id=$1
        AND ($2::timestamptz IS NULL OR f.created_at >= $2)
        AND ($3::timestamptz IS NULL OR f.created_at < $3)
        AND NOT ${blockedPairSql('f.product_id', 'f.follower_subject_id', 'f.followee_subject_id')}
        AND NOT ${suspendedOwnerSql('f.product_id', 'f.follower_subject_id')}
        AND NOT ${pendingDeletionOwnerSql('f.product_id', 'f.follower_subject_id')}
        AND ($4::text IS NULL OR NOT ${blockedWithViewerSql('f.product_id', 'f.follower_subject_id', '$4')})
        AND ${listedFollowerSql('f', 'follower_subject_id')}
        AND ${countedActorSql(hasRealCustomers, 'f', 'follower_subject_id')}
      GROUP BY f.followee_subject_id`,
    [productId,since,until,viewerSubjectId||null]
   );
   return rows.map(row=>({subjectId:row.followee_subject_id,followers:Number(row.n)||0}));
  },
  async setReaction({productId,shareId,subjectId,enabled,kind='heart'}){
   // 트리 단위 행만 다룬다(대상 칸 기본값 'tree'·moment_id='') — 순간 반응 행은 moment-community-postgres.js 가 맡는다.
   if(enabled) await pool.query(`INSERT INTO lovetree_community_reactions(product_id,share_id,subject_id,kind) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[productId,shareId,subjectId,kind]);
   else await pool.query(`DELETE FROM lovetree_community_reactions WHERE product_id=$1 AND share_id=$2 AND subject_id=$3 AND kind=$4 AND moment_id=''`,[productId,shareId,subjectId,kind]);
  },
  // #3135: 여러 사람의 탈퇴 대기를 한 번에 묻는다.
  async pendingDeletions({productId,subjectIds}){
   try{
    const {rows}=await pool.query('SELECT subject_id FROM lovetree_account_delete_pending WHERE product_id=$1 AND subject_id=ANY($2::text[])',[productId,subjectIds]);
    return new Set(rows.map(row=>row.subject_id));
   }catch(error){
    if(missingTable(error))return new Set();
    throw error;
   }
  },
  async isPendingDeletion({productId,subjectId}){
   try{
    const {rows}=await pool.query(`SELECT 1 FROM lovetree_account_delete_pending WHERE product_id=$1 AND subject_id=$2 LIMIT 1`,[productId,subjectId]);
    return rows.length>0;
   }catch(error){
    if(error&&(error.code==='42P01'||error.code==='42703'))return false;
    throw error;
   }
  },
  async isBlocked({productId,blockerSubjectId,blockedSubjectId}){
   const {rows}=await pool.query(
    `SELECT ${blockedPairSql('$1', '$2', '$3')} AS blocked`,
    [productId,blockerSubjectId,blockedSubjectId]
   );
   return !!(rows[0]?.blocked);
  },
  async listComments({productId,shareId,limit=50,before=null,beforeId=null,hideAi=false,viewerSubjectId=null,deletedAfter=null,focus=null}){
   // 트리 단위 댓글만 — 순간 댓글(대상 칸 'moment')은 moment-community-postgres.js listMomentComments 가 맡는다.
   // #1846 2단계: 일반 댓글(부모 없음)은 지금처럼 최신순으로 고르되, 지워진 부모라도 답글이 남아 있으면
   // 자리 표시로 함께 준다. 답글은 고른 부모들의 것만 오래된 순으로 붙이고, 부모 없는 답글은 내보내지 않는다.
   // #2246: hideAi면 ai_customer 댓글을 빼고, 지워진 부모의 존재 판정도 보이는 답글 기준으로 한다.
   const hideComments=normalizeHideAi(hideAi).comments;
   const aiJoin = `LEFT JOIN lovetree_product_roles __ar ON __ar.product_id=c.product_id AND __ar.subject_id=c.subject_id`;
   const aiOk = hideComments ? ` AND __ar.role IS DISTINCT FROM 'ai_customer'` : '';
   const {rows:parents}=await pool.query(
    `SELECT c.*, (__ar.role = 'ai_customer') AS ai_tester FROM lovetree_community_comments c ${aiJoin}
      WHERE c.product_id=$1 AND c.share_id=$2 AND c.target_kind='tree' AND c.parent_id IS NULL
        AND ($8::text IS NULL OR c.comment_id=$8)
        AND (c.status='visible' OR ${deletedCommentVisibleSql('c','$6','$7')} OR (c.status='deleted' AND EXISTS(
          SELECT 1 FROM lovetree_community_comments r
           WHERE r.product_id=c.product_id AND r.parent_id=c.comment_id AND (r.status='visible' OR ${deletedCommentVisibleSql('r','$6','$7')})
             AND NOT ${blockedPairSql('$1','$6::text','r.subject_id')})))
        AND NOT ${blockedPairSql('$1','$6::text','c.subject_id')}
        AND NOT EXISTS (SELECT 1 FROM lovetree_viewer_hides h WHERE h.product_id=c.product_id AND h.subject_id=$6::text AND h.kind='comment' AND h.item_id=c.comment_id)
        AND NOT ${suspendedOwnerSql('c.product_id', 'c.subject_id')} AND NOT ${pendingDeletionOwnerSql('c.product_id', 'c.subject_id')}${aiOk}
        AND ($4::timestamptz IS NULL OR (c.created_at, c.comment_id) < ($4::timestamptz, $5::text))
      ORDER BY c.created_at DESC, c.comment_id DESC LIMIT $3`,
    [productId,shareId,limit,before,beforeId,viewerSubjectId,deletedAfter,focus?.parentId||focus?.id||null]
   );
   const ids=parents.map(row=>row.comment_id);
   if(!ids.length)return [];
   const aiJoinR = `LEFT JOIN lovetree_product_roles __ar ON __ar.product_id=r.product_id AND __ar.subject_id=r.subject_id`;
   const {rows:replies}=await pool.query(
    `SELECT r.*, (__ar.role = 'ai_customer') AS ai_tester FROM lovetree_community_comments r ${aiJoinR}
      WHERE r.product_id=$1 AND r.share_id=$2 AND r.target_kind='tree'
        AND r.parent_id=ANY($3::text[]) AND (r.status='visible' OR ${deletedCommentVisibleSql('r','$4','$5')})
        AND ($6::text IS NULL OR r.comment_id=$6)
        AND NOT ${blockedPairSql('$1','$4::text','r.subject_id')}
        AND NOT EXISTS (SELECT 1 FROM lovetree_viewer_hides h WHERE h.product_id=r.product_id AND h.subject_id=$4::text AND h.kind='comment' AND h.item_id=r.comment_id)
        AND NOT ${suspendedOwnerSql('r.product_id', 'r.subject_id')} AND NOT ${pendingDeletionOwnerSql('r.product_id', 'r.subject_id')}${aiOk}
      ORDER BY r.created_at ASC`,
    [productId,shareId,ids,viewerSubjectId,deletedAfter,focus?.id||null]
   );
   return [...parents,...replies].map(row=>({...commentRow(row),...(row.ai_tester?{aiTester:true}:{})}));
  },
  // #2246·#2249: AI 반응 받기 설정 — 행이 없으면 기본(받음·모두 받기). scope 칸은 migration(ai-reaction-scope-261210)
  // 뒤에만 있다. 칸이 없는 설치(42703)에서는 받음/안 받음만 읽고 범위는 모두 받기로 본다.
  async getAiReactionSettings({productId,subjectId}){
   let rows;
   try{({rows}=await pool.query(`SELECT receive_ai,scope FROM lovetree_ai_reaction_prefs WHERE product_id=$1 AND subject_id=$2`,[productId,subjectId]));}
   catch(error){
    if(error?.code!=='42703')throw error;
    ({rows}=await pool.query(`SELECT receive_ai FROM lovetree_ai_reaction_prefs WHERE product_id=$1 AND subject_id=$2`,[productId,subjectId]));
   }
   return normalizeAiReactionSettings(rows.length?{receiveAi:rows[0].receive_ai,scope:rows[0].scope}:null);
  },
  // 바뀐 칸만 보낸다(undefined는 그대로 둔다). 새 행이면 안 보낸 칸은 기본값이다.
  async setAiReactionSettings({productId,subjectId,receiveAi,scope}){
   const receive=receiveAi===undefined?null:receiveAi===true;
   const range=scope===undefined?null:String(scope);
   let rows;
   try{
    ({rows}=await pool.query(
     `INSERT INTO lovetree_ai_reaction_prefs(product_id,subject_id,receive_ai,scope,updated_at) VALUES($1,$2,COALESCE($3::boolean,true),COALESCE($4::text,'all'),now())
      ON CONFLICT(product_id,subject_id) DO UPDATE SET receive_ai=COALESCE($3::boolean,lovetree_ai_reaction_prefs.receive_ai),
        scope=COALESCE($4::text,lovetree_ai_reaction_prefs.scope),updated_at=now()
      RETURNING receive_ai,scope`,[productId,subjectId,receive,range]));
   }catch(error){
    if(error?.code!=='42703')throw error;
    // migration 전: 범위는 저장할 칸이 없다. 받음/안 받음만 이전 방식으로 저장한다.
    if(range!==null)throw new ApiError(503,'ai_reaction_scope_unavailable','받는 범위는 아직 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.');
    ({rows}=await pool.query(
     `INSERT INTO lovetree_ai_reaction_prefs(product_id,subject_id,receive_ai,updated_at) VALUES($1,$2,COALESCE($3::boolean,true),now())
      ON CONFLICT(product_id,subject_id) DO UPDATE SET receive_ai=COALESCE($3::boolean,lovetree_ai_reaction_prefs.receive_ai),updated_at=now()
      RETURNING receive_ai`,[productId,subjectId,receive]));
   }
   return normalizeAiReactionSettings({receiveAi:rows[0].receive_ai,scope:rows[0].scope});
  },
  // 운영센터: 안 받음 행 수와, 받으면서 댓글은 빼기인 행 수. 행이 없는 회원은 받음·모두 받기다.
  async aiReactionPrefCounts({productId}){
   let rows;
   try{({rows}=await pool.query(`SELECT receive_ai,scope,count(*)::int AS n FROM lovetree_ai_reaction_prefs WHERE product_id=$1 GROUP BY receive_ai,scope`,[productId]));}
   catch(error){
    if(error?.code!=='42703')throw error;
    ({rows}=await pool.query(`SELECT receive_ai,count(*)::int AS n FROM lovetree_ai_reaction_prefs WHERE product_id=$1 GROUP BY receive_ai`,[productId]));
   }
   let on=0,off=0,noComments=0;
   for(const r of rows){
    const n=Number(r.n);
    if(!r.receive_ai)off+=n;else{on+=n;if(r.scope==='no_comments')noComments+=n;}
   }
   return {on,off,noComments};
  },
  async createComment(input){
   return moderationTransaction(pool,async client=>{
    const args=[input.productId,input.commentId,input.shareId,input.subjectId,input.body,input.clientKey,input.parentId||null];
    const legacy=()=>client.query(
     `INSERT INTO lovetree_community_comments(product_id,comment_id,share_id,subject_id,body,client_key,target_kind,moment_id,parent_id)
      VALUES($1,$2,$3,$4,$5,$6,'tree','',$7)
      ON CONFLICT(product_id,subject_id,client_key,target_kind,moment_id) DO UPDATE SET client_key=EXCLUDED.client_key
      RETURNING *`,args);
    let result;
    if(input.sec==null){
     result=await legacy();
    }else{
     // #3376: 초 칸이 아직 없는 배포(42703)에서도 댓글 쓰기가 멈추지 않게 초 없이 한 번 더 넣는다.
     await client.query('SAVEPOINT lt_comment_sec');
     try{
      result=await client.query(
       `INSERT INTO lovetree_community_comments(product_id,comment_id,share_id,subject_id,body,client_key,target_kind,moment_id,parent_id,sec)
        VALUES($1,$2,$3,$4,$5,$6,'tree','',$7,$8)
        ON CONFLICT(product_id,subject_id,client_key,target_kind,moment_id) DO UPDATE SET client_key=EXCLUDED.client_key
        RETURNING *`,[...args,input.sec]);
      await client.query('RELEASE SAVEPOINT lt_comment_sec');
     }catch(error){
      await client.query('ROLLBACK TO SAVEPOINT lt_comment_sec');
      if(error?.code!=='42703')throw error;
      result=await legacy();
     }
    }
    const rows=result.rows;
    const order=await projection?.orderFor(client,input.productId);
    await order?.refreshActivity([rows[0].share_id]);
    return commentRow(rows[0]);
   }).then(row=>{projection?.invalidateCounts();return row;});
  },
  async getComment({productId,commentId}){
   const {rows}=await pool.query(`SELECT * FROM lovetree_community_comments WHERE product_id=$1 AND comment_id=$2`,[productId,commentId]);
   return commentRow(rows[0]);
  },
  async getModerationComment({productId,commentId}){
   const {rows:[row]}=await pool.query(`SELECT *,updated_at::text AS exact_updated_at
     FROM lovetree_community_comments WHERE product_id=$1 AND comment_id=$2`,[productId,commentId]);
   return row?{...commentRow(row),revision:row.exact_updated_at}:null;
  },
  async updateComment({productId,commentId,subjectId,body}){
   return targetWrite(client=>lockComment(client,productId,commentId),async client=>{
    const {rows}=await client.query(`UPDATE lovetree_community_comments SET body=$4,updated_at=clock_timestamp(),edited_at=clock_timestamp() WHERE product_id=$1 AND comment_id=$2 AND status='visible' AND subject_id=$3 RETURNING *`,[productId,commentId,subjectId,body]);
    return commentRow(rows[0]);
   });
  },
  async deleteComment({productId,commentId,subjectId,admin=false,reason=null}){
   return commentWrite(productId,commentId,async (client,order)=>{
    const {rows}=admin
     ? await client.query(`UPDATE lovetree_community_comments SET status='hidden',updated_at=now()
       WHERE product_id=$1 AND comment_id=$2 AND status='visible' RETURNING *`,[productId,commentId])
     : await client.query(`UPDATE lovetree_community_comments SET status='deleted',deleted_by_role=CASE WHEN subject_id=$3 THEN 'author' ELSE 'tree_owner' END,updated_at=now() WHERE product_id=$1 AND comment_id=$2 AND status='visible'
       AND (subject_id=$3 OR EXISTS (SELECT 1 FROM lovetree_shares s WHERE s.product_id=$1
         AND s.share_id=lovetree_community_comments.share_id AND s.subject_id=$3)) RETURNING *`,[productId,commentId,subjectId]);
    const row=rows[0];
    if(!row)return null;
    if(admin)await client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id)
      VALUES($1,'comment',$2,'hide_comment',$3)`,[productId,commentId,subjectId]);
    // #2351: 직접 숨기기(deleteComment admin 경유)도 사유를 받으면 행에 남긴다 — 없으면 옛 모양 그대로다.
    if(admin&&reason)await client.query(`UPDATE lovetree_community_moderation_audit SET reason=$4
      WHERE id=(SELECT max(id) FROM lovetree_community_moderation_audit WHERE product_id=$1 AND target_type='comment' AND target_id=$2 AND action='hide_comment' AND actor_subject_id=$3)`,
      [productId,commentId,subjectId,reason]);
    // #2441: 작성자·주인이 지운 댓글의 번역은 같은 처리(같은 트랜잭션)에서 바로 지운다. 운영 숨김(admin)은 지우지 않는다 —
    // 숨김은 읽을 때 현재 상태를 다시 확인하고 30일 뒤 정리한다. 번역 표가 아직 없는 배포 구간(42P01)에서도 댓글 삭제는 그대로 되게 SAVEPOINT 로 감싼다.
    if(!admin){
     const purgeTranslations=async()=>{
      await client.query(`DELETE FROM lovetree_text_translations WHERE product_id=$1 AND source_kind='comment' AND source_id=$2`,[productId,commentId]);
      await client.query(`DELETE FROM lovetree_text_language_detections WHERE product_id=$1 AND source_kind='comment' AND source_id=$2`,[productId,commentId]);
     };
     if(projection){
      // 투영이 있으면 orderedWrite 가 BEGIN…COMMIT 한 트랜잭션을 준다 — SAVEPOINT 로 감싸 표가 없을 때도 이 트랜잭션이 깨지지 않게 한다.
      await client.query('SAVEPOINT lt_translation_purge');
      try{await purgeTranslations();await client.query('RELEASE SAVEPOINT lt_translation_purge');}
      catch(error){await client.query('ROLLBACK TO SAVEPOINT lt_translation_purge');if(error?.code!=='42P01')throw error;}
     }else{
      // 투영이 없으면(시험·단독 저장소) 트랜잭션 없이 pool 로 돈다 — 표가 없으면 건너뛴다.
      try{await purgeTranslations();}catch(error){if(error?.code!=='42P01')throw error;}
     }
    }
    if(row.target_kind==='tree')await order?.refreshActivity([row.share_id]);
    return commentRow(row);
   }).then(row=>{if(!targetLocked)projection?.invalidateCounts();return row;});
  },
  // 지운 역할과 현재 트리 주인을 갱신 조건에 함께 넣어 경합 중에도 권한을 지킨다.
  async restoreDeletedComment({productId,commentId,subjectId,deletedAfter}){
   return orderedWrite(productId,async (client,order)=>{
    const {rows}=await client.query(`UPDATE lovetree_community_comments SET status='visible',deleted_by_role=NULL,updated_at=now()
      WHERE product_id=$1 AND comment_id=$2 AND status='deleted' AND updated_at>=$4::timestamptz AND subject_id <> '${DELETED_COMMENT_SUBJECT}'
      AND ((deleted_by_role='author' AND subject_id=$3) OR
        ((deleted_by_role='tree_owner' OR deleted_by_role IS NULL) AND EXISTS
         (SELECT 1 FROM lovetree_shares s WHERE s.product_id=$1 AND s.share_id=lovetree_community_comments.share_id AND s.subject_id=$3))) RETURNING *`,[productId,commentId,subjectId,deletedAfter]);
    const row=rows[0];
    if(!row)return null;
    if(row.target_kind==='tree')await order?.refreshActivity([row.share_id]);
    return commentRow(row);
   });
  },
  async createReport(input){
   // #2351 2단계: 순간 신고는 moment_id를 함께 넣는다. 칸이 없는 배포 구간(42703)에서는
   // 옛 모양으로 다시 넣어 신고 자체는 살린다(순간 대상 정보는 적용 뒤부터 붙는다).
   const run=async withMoment=>{
    const base=`INSERT INTO lovetree_community_reports(product_id,report_id,share_id,reporter_subject_id,reason,client_key,comment_id${withMoment?',moment_id':''})
     VALUES($1,$2,$3,$4,$5,$6,$7${withMoment?',$8':''})
     ON CONFLICT(product_id,reporter_subject_id,client_key) DO UPDATE SET client_key=EXCLUDED.client_key
     RETURNING *`;
    const args=[input.productId,input.reportId,input.shareId,input.subjectId,input.reason,input.clientKey,input.commentId||null];
    if(withMoment)args.push(input.momentId||null);
    const {rows}=await pool.query(base,args);
    return reportRow(rows[0]);
   };
   try{return await run(!!input.momentId);}
   catch(error){
    if(input.momentId&&error&&(error.code==='42703'||error.code==='42P01'))return run(false);
    throw error;
   }
  },
  async blockOwner({productId,blockerSubjectId,blockedSubjectId}){
   // #1426: blocking physically drops follows in both directions, atomically.
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    await lockFollowPair(client,{productId,first:blockerSubjectId,second:blockedSubjectId});
    await client.query(`INSERT INTO lovetree_community_blocks(product_id,blocker_subject_id,blocked_subject_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[productId,blockerSubjectId,blockedSubjectId]);
    await client.query(`DELETE FROM lovetree_community_follows WHERE product_id=$1 AND
      ((follower_subject_id=$2 AND followee_subject_id=$3) OR (follower_subject_id=$3 AND followee_subject_id=$2))`,[productId,blockerSubjectId,blockedSubjectId]);
    await client.query('COMMIT');
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
   finally{client.release();}
   projection?.invalidateCounts();
  },
  // #1918 10번: 차단 풀기 — 차단 기록만 지운다. 끊긴 팔로우는 되살리지 않는다.
  async unblockOwner({productId,blockerSubjectId,blockedSubjectId}){
   await pool.query(`DELETE FROM lovetree_community_blocks WHERE product_id=$1 AND blocker_subject_id=$2 AND blocked_subject_id=$3`,[productId,blockerSubjectId,blockedSubjectId]);
   projection?.invalidateCounts();
  },
  async listBlockedSubjects({productId,blockerSubjectId}){
   const {rows}=await pool.query(`SELECT blocked_subject_id FROM lovetree_community_blocks WHERE product_id=$1 AND blocker_subject_id=$2 ORDER BY created_at DESC`,[productId,blockerSubjectId]);
   return rows.map(row=>row.blocked_subject_id);
  },
  // #1918 40번: 회원의 그만 보기 목록(서버 저장). 개수 상한을 두지 않는다.
  async listViewerHides({productId,subjectId}){
   const {rows}=await pool.query(`SELECT kind,item_id,title,hidden_at FROM lovetree_viewer_hides WHERE product_id=$1 AND subject_id=$2 ORDER BY hidden_at DESC`,[productId,subjectId]);
   return rows.map(row=>({kind:row.kind,id:row.item_id,title:row.title||'',at:new Date(row.hidden_at).getTime()}));
  },
  async upsertViewerHide({productId,subjectId,kind,itemId,title,hiddenAt}){
   await pool.query(`INSERT INTO lovetree_viewer_hides(product_id,subject_id,kind,item_id,title,hidden_at) VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(product_id,subject_id,kind,item_id) DO UPDATE SET title=EXCLUDED.title, hidden_at=EXCLUDED.hidden_at`,[productId,subjectId,kind,itemId,title,hiddenAt]);
  },
  async deleteViewerHide({productId,subjectId,kind,itemId}){
   await pool.query(`DELETE FROM lovetree_viewer_hides WHERE product_id=$1 AND subject_id=$2 AND kind=$3 AND item_id=$4`,[productId,subjectId,kind,itemId]);
  },
  async clearViewerHides({productId,subjectId}){
   await pool.query(`DELETE FROM lovetree_viewer_hides WHERE product_id=$1 AND subject_id=$2`,[productId,subjectId]);
  },
  async listReports({productId,limit=100}){
   // 순간 댓글 신고(comment_id 있음)는 트리 숨김이 아니라 그 댓글의 숨김 상태를 숨김 여부로 내려준다(#1098 2단계).
   // #2351 2단계: 순간 신고(moment_id 있음)는 그 순간이 숨겨졌는지를 숨김 여부로 내려준다.
   // moment_id 칸이 없는 배포 구간에서는 옛 질의로 다시 묻는다.
   const columns=`r.*, CASE WHEN c.status <> 'deleted' THEN c.subject_id END AS comment_author, c.status='deleted' AS comment_deleted`;
   const join=`FROM lovetree_community_reports r LEFT JOIN lovetree_community_comments c ON c.product_id=r.product_id AND c.comment_id=r.comment_id`;
   const project=row=>({...reportRow(row),commentAuthorSubjectId:row.comment_author,commentDeleted:row.comment_deleted===true});
   const withMoment=`SELECT ${columns},CASE
     WHEN r.comment_id IS NOT NULL THEN c.status='hidden'
     WHEN r.moment_id IS NOT NULL THEN EXISTS(SELECT 1 FROM lovetree_community_hidden_moments h WHERE h.product_id=r.product_id AND h.moment_id=r.moment_id AND h.subject_id IN (SELECT subject_id FROM lovetree_shares s WHERE s.product_id=r.product_id AND s.share_id=r.share_id) AND h.tree_id IN (SELECT tree_id FROM lovetree_shares s WHERE s.product_id=r.product_id AND s.share_id=r.share_id))
     ELSE EXISTS(SELECT 1 FROM lovetree_community_hidden_shares h WHERE h.product_id=r.product_id AND h.share_id=r.share_id) END AS is_hidden ${join} WHERE r.product_id=$1 ORDER BY r.created_at DESC LIMIT $2`;
   try{
    const {rows}=await pool.query(withMoment,[productId,limit]);
    return rows.map(project);
   }catch(error){
    if(error&&(error.code==='42703'||error.code==='42P01')){
     const {rows}=await pool.query(`SELECT ${columns},CASE WHEN r.comment_id IS NOT NULL THEN c.status='hidden' ELSE EXISTS(SELECT 1 FROM lovetree_community_hidden_shares h WHERE h.product_id=r.product_id AND h.share_id=r.share_id) END AS is_hidden ${join} WHERE r.product_id=$1 ORDER BY r.created_at DESC LIMIT $2`,[productId,limit]);
     return rows.map(project);
    }
    throw error;
   }
  },
  // 트리·순간 댓글 신고는 같은 경로다. 복원은 restoreHiddenComment가 맡는다.
  async moderateMomentCommentReport({productId,reportId,status,visibility,actorSubjectId,reason=null}){
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    await lockReportTarget(client,productId,reportId,'comment');
    // 탈퇴 처리와 같은 잠금 순서: 댓글 → 순위 → 신고 행. 실제로 숨긴 트리 댓글만 순위에 반영한다.
    const changed=visibility==='hidden'?await client.query(
     `UPDATE lovetree_community_comments c SET status='hidden',updated_at=now()
       FROM lovetree_community_reports r
       WHERE r.product_id=$1 AND r.report_id=$2 AND c.product_id=r.product_id
         AND c.comment_id=r.comment_id AND c.status='visible'
       RETURNING c.comment_id,c.share_id,c.target_kind`,
     [productId,reportId]
    ):null;
    const comment=changed?.rows[0];
    const order=comment?.target_kind==='tree'?await projection?.orderFor(client,productId):null;
    const {rows}=await client.query(
     `UPDATE lovetree_community_reports SET status=$3,resolved_at=now(),resolved_by=$4
       WHERE product_id=$1 AND report_id=$2 AND comment_id IS NOT NULL RETURNING *`,
     [productId,reportId,status,actorSubjectId]
    );
    const report=rows[0];
    if(!report||(comment&&comment.comment_id!==report.comment_id)){await client.query('ROLLBACK');return null;}
    await client.query(
     `INSERT INTO lovetree_community_moderation_audit(product_id,report_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,$2,'report',$2,$3,$4,$5)`,
     [productId,reportId,status,actorSubjectId,reason]
    );
    let hidden=changed?.rowCount>0;
    if(hidden){
     await client.query(
      `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
       VALUES($1,'comment',$2,'hide_comment',$3,$4)`,
      [productId,report.comment_id,actorSubjectId,reason]
     );
     await order?.refreshActivity([comment.share_id]);
    }else{
     const state=await client.query(`SELECT status FROM lovetree_community_comments WHERE product_id=$1 AND comment_id=$2`,[productId,report.comment_id]);
     hidden=state.rows[0]?.status==='hidden';
    }
    await client.query('COMMIT');
    if(order)projection.invalidateCounts();
    return {id:report.report_id,status:report.status,hidden,resolvedAt:iso(report.resolved_at)};
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  },
  // #2351 2단계: 순간 신고 처리 — 숨기면 그 순간만, 보이기는 순간 댓글 복원과 같이 두지 않고 숨기기만 한다.
  // (보이기로 되돌리는 길은 1단계 직접 API(PATCH .../visibility)가 맡는다.)
  async moderateMomentReport({productId,reportId,status,visibility,actorSubjectId,reason}){
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
   await lockReportTarget(client,productId,reportId,'moment');
    const {rows}=await client.query(
     `UPDATE lovetree_community_reports SET status=$3,resolved_at=now(),resolved_by=$4
       WHERE product_id=$1 AND report_id=$2 AND moment_id IS NOT NULL AND comment_id IS NULL RETURNING *`,
     [productId,reportId,status,actorSubjectId]
    );
    if(!rows[0]){await client.query('ROLLBACK');return null;}
    const report=rows[0];
    await client.query(
     `INSERT INTO lovetree_community_moderation_audit(product_id,report_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,$2,'report',$2,$3,$4,$5)`,
     [productId,reportId,status,actorSubjectId,reason||null]
    );
    let hidden=false;
    if(visibility==='hidden'){
     const shareRows=await client.query(`SELECT subject_id,tree_id FROM lovetree_shares WHERE product_id=$1 AND share_id=$2`,[productId,report.share_id]);
     const share=shareRows.rows[0];
     if(share){
      const changed=await client.query(
       `INSERT INTO lovetree_community_hidden_moments(product_id,subject_id,tree_id,moment_id,hidden_by)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
       [productId,share.subject_id,share.tree_id,report.moment_id,actorSubjectId]
      );
      hidden=true;
      if(changed.rowCount)await client.query(
       `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
        VALUES($1,'moment',$2,'hide_moment',$3,$4)`,
       [productId,report.moment_id,actorSubjectId,reason||null]
      );
     }
    }else{
     const shareRows=await client.query(`SELECT subject_id,tree_id FROM lovetree_shares WHERE product_id=$1 AND share_id=$2`,[productId,report.share_id]);
     const share=shareRows.rows[0];
     if(share){
      const state=await client.query(
       `SELECT 1 FROM lovetree_community_hidden_moments WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND moment_id=$4`,
       [productId,share.subject_id,share.tree_id,report.moment_id]);
      hidden=state.rows.length>0;
     }
    }
    await client.query('COMMIT');
    projection?.invalidateCounts();
    return {id:report.report_id,status:report.status,hidden,resolvedAt:iso(report.resolved_at)};
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  },
  // #3063: 이야기책 신고는 같은 신고 표와 감사 기록을 쓰되, 공유 숨김 표에는 넣지 않는다.
  // prefix: 번호의 앞 세 글자. 회원의 짧은 글(#3376) 신고도 같은 길로 처리한다.
  async moderateStoryReport({productId,reportId,status,visibility,actorSubjectId,reason,prefix='sb.'}){
   void visibility;
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    await client.query(`SELECT 1 FROM lovetree_community_reports WHERE product_id=$1 AND report_id=$2 FOR UPDATE`,[productId,reportId]);
    const {rows}=await client.query(
     `UPDATE lovetree_community_reports SET status=$3,resolved_at=now(),resolved_by=$4
       WHERE product_id=$1 AND report_id=$2 AND left(share_id,3)=$5 AND comment_id IS NULL AND moment_id IS NULL
       RETURNING *`,
     [productId,reportId,status,actorSubjectId,prefix]
    );
    if(!rows[0]){await client.query('ROLLBACK');return null;}
    await client.query(
     `INSERT INTO lovetree_community_moderation_audit(product_id,report_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,$2,'report',$2,$3,$4,$5)`,
     [productId,reportId,status,actorSubjectId,reason||null]
    );
    await client.query('COMMIT');
    return reportRow(rows[0]);
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  },
  async moderateReport({productId,reportId,status,visibility,actorSubjectId,reason=null}){
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
   await lockReportTarget(client,productId,reportId,'share');
    const {rows}=await client.query(`UPDATE lovetree_community_reports SET status=$3,resolved_at=now(),resolved_by=$4 WHERE product_id=$1 AND report_id=$2 RETURNING *`,[productId,reportId,status,actorSubjectId]);
    if(!rows[0]){await client.query('ROLLBACK');return null;}
    await client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,report_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,$2,'report',$2,$3,$4,$5)`,[productId,reportId,status,actorSubjectId,reason]);
    let hidden;
    if(visibility==='hidden'){
     const changed=await client.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,report_id,hidden_by) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[productId,rows[0].share_id,reportId,actorSubjectId]);
     hidden=true;if(changed.rowCount)await client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,report_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,$2,'share',$4,'hide_share',$3,$5)`,[productId,reportId,actorSubjectId,rows[0].share_id,reason]);
    }else{
     const changed=await client.query(`DELETE FROM lovetree_community_hidden_shares WHERE product_id=$1 AND share_id=$2`,[productId,rows[0].share_id]);
     hidden=false;if(changed.rowCount)await client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,report_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,$2,'share',$4,'restore_share',$3,$5)`,[productId,reportId,actorSubjectId,rows[0].share_id,reason]);
    }
    await client.query('COMMIT');
    projection?.invalidateCounts();
    return reportRow({...rows[0],is_hidden:hidden});
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  },
  // 한 권의 원본을 같은 시점에 확인한다. 가림 표 오류를 빈 목록으로 바꾸지 않는다.
  async storyHiddenSources({productId,subjectId,treeIds}){
   const {rows}=await pool.query(
    `SELECT t.tree_id, NULL::text AS moment_id FROM unnest($3::text[]) AS t(tree_id)
      WHERE ${hiddenTreeSql('$1::text','$2::text','t.tree_id')}
     UNION ALL
     SELECT tree_id,moment_id FROM lovetree_community_hidden_moments
      WHERE product_id=$1 AND subject_id=$2 AND tree_id=ANY($3::text[])`,
    [productId,subjectId,treeIds]);
   return rows.map(row=>({treeId:row.tree_id,momentId:row.moment_id}));
  },
  // #2351 1단계: 순간 숨김 판정 읽기 — 트리 목록 한 번 조회. 표가 없는 배포 구간(42P01)에서는 빈 목록.
  async listHiddenMoments({productId,trees=[]}){
   const wanted=[...new Map((Array.isArray(trees)?trees:[])
     .filter(tree=>tree&&typeof tree.subjectId==='string'&&typeof tree.treeId==='string')
     .map(tree=>[`${tree.subjectId}\0${tree.treeId}`,tree])).values()];
   if(!wanted.length)return [];
   try{
    const {rows}=await pool.query(
     `SELECT subject_id,tree_id,moment_id FROM lovetree_community_hidden_moments
       WHERE product_id=$1 AND (subject_id,tree_id) IN (SELECT unnest($2::text[]),unnest($3::text[]))`,
     [productId,wanted.map(tree=>tree.subjectId),wanted.map(tree=>tree.treeId)]);
    return rows.map(row=>({subjectId:row.subject_id,treeId:row.tree_id,momentId:row.moment_id}));
   }catch(error){
    if(error&&(error.code==='42P01'||error.code==='42703'))return [];
    throw error;
   }
  },
  async listHiddenMomentCounts({productId,subjectId,treeIds=[]}){
   const ids=[...new Set((Array.isArray(treeIds)?treeIds:[]).filter(id=>typeof id==='string'))];
   if(!ids.length)return [];
   try{
    const {rows}=await pool.query(
     `SELECT tree_id,count(*)::int AS count FROM lovetree_community_hidden_moments
       WHERE product_id=$1 AND subject_id=$2 AND tree_id=ANY($3::text[]) GROUP BY tree_id`,
     [productId,subjectId,ids]);
    return rows.map(row=>({treeId:row.tree_id,count:Number(row.count)||0}));
   }catch(error){
    if(error&&(error.code==='42P01'||error.code==='42703'))return [];
    throw error;
   }
  },
  // #2351 1단계: 신고 없이 트리 숨기기·보이기 — 기존 hidden_shares 판정을 그대로 쓰고 처리 기록에 사유를 남긴다.
  // #2351 후속(트리 숨김 전체): 판정은 읽는 쪽에서 (product_id, subject_id, tree_id)로 본다. 숨길 때는
  // 지금 주소 한 행만 넣고, 복원할 때는 그 트리의 행을 모두 지운다 — 새로 만든 주소도 막히고 함께 열린다.
  async setShareHidden({productId,shareId,hidden,actorSubjectId,reason=null}){
   const result=await targetWrite(client=>lockShareWorkspace(client,productId,shareId),async client=>{
    const {rows}=await client.query(`SELECT share_id,subject_id,tree_id FROM lovetree_shares WHERE product_id=$1 AND share_id=$2`,[productId,shareId]);
    if(!rows[0])return null;
    const share=rows[0];
    let changed;
    if(hidden){
     changed=await client.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[productId,shareId,actorSubjectId]);
    }else{
     changed=await client.query(
      `DELETE FROM lovetree_community_hidden_shares h USING lovetree_shares s
       WHERE h.product_id=$1 AND h.share_id=s.share_id AND s.product_id=$1
         AND s.subject_id=$2 AND s.tree_id=$3`,
      [productId,share.subject_id,share.tree_id]);
    }
    if(changed.rowCount)await client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,'share',$2,$3,$4,$5)`,
     [productId,shareId,hidden?'hide_share':'restore_share',actorSubjectId,reason||null]);
    return {shareId,subjectId:share.subject_id,treeId:share.tree_id,hidden:!!hidden,changed:changed.rowCount>0};
   });
   if(!targetLocked)projection?.invalidateCounts();
   return result;
  },
  // #2351 1단계: 순간 하나 숨기기·보이기 — 판정 표와 처리 기록을 같은 거래로 남긴다.
  async setMomentHidden({productId,subjectId,treeId,momentId,hidden,actorSubjectId,reason=null}){
   const result=await targetWrite(client=>lockWorkspace(client,productId,subjectId),async client=>{
    let changed;
    if(hidden){
     changed=await client.query(`INSERT INTO lovetree_community_hidden_moments(product_id,subject_id,tree_id,moment_id,hidden_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [productId,subjectId,treeId,momentId,actorSubjectId]);
    }else{
     changed=await client.query(`DELETE FROM lovetree_community_hidden_moments WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND moment_id=$4`,
      [productId,subjectId,treeId,momentId]);
    }
    if(changed.rowCount)await client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason) VALUES($1,'moment',$2,$3,$4,$5)`,
     [productId,momentId,hidden?'hide_moment':'restore_moment',actorSubjectId,reason||null]);
    // #2351 후속: 판정이 바뀐 뒤 같은 거래에서 공유 행 개수를 다시 센다. 비공개 표식까지 빼는 규칙은
    // 저장 훅(share-service)과 같은 한 벌을 쓰되, 여기서는 투영 없이 문서 순간 수에서 판정 행만 뺀다.
    if(changed.rowCount){
     const counted=await client.query(
      `SELECT COALESCE(count(*) FILTER (
         WHERE COALESCE(m->>'visibility','')<>'private'
           AND COALESCE(m->>'public','')<>'false'
           AND COALESCE(m->>'private','')<>'true'
           AND NOT EXISTS (SELECT 1 FROM lovetree_community_hidden_moments h
             WHERE h.product_id=$1 AND h.subject_id=$2 AND h.tree_id=$3 AND h.moment_id=(m->>'id')))
       ,0)::int AS n
       FROM lovetree_workspaces w
       CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(w.doc->'trees')='array' THEN w.doc->'trees' ELSE '[]'::jsonb END) t(tree_doc)
       CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(t.tree_doc->'moments')='array' THEN t.tree_doc->'moments' ELSE '[]'::jsonb END) m
       WHERE w.product_id=$1 AND w.subject_id=$2 AND t.tree_doc->>'id'=$3`,
      [productId,subjectId,treeId]);
     await client.query(`UPDATE lovetree_shares SET moment_count=$4, updated_at=now()
       WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND status='active'`,
      [productId,subjectId,treeId,Number(counted.rows[0]?.n||0)]);
    }
    return {subjectId,treeId,momentId,hidden:!!hidden,changed:changed.rowCount>0};
   });
   if(!targetLocked)projection?.invalidateCounts();
   return result;
  },
  // #2351 1단계: 관리자 숨김 댓글을 보이기로 되돌린다. hidden이 아니면 null(되돌릴 것이 없음).
  async restoreHiddenComment({productId,commentId,actorSubjectId,reason=null}){
   return commentWrite(productId,commentId,async (client,order)=>{
    const {rows}=await client.query(`UPDATE lovetree_community_comments SET status='visible',updated_at=now()
      WHERE product_id=$1 AND comment_id=$2 AND status='hidden' RETURNING *`,[productId,commentId]);
    const row=rows[0];
    if(!row)return null;
    await client.query(`INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,'comment',$2,'restore_comment',$3,$4)`,[productId,commentId,actorSubjectId,reason||null]);
    if(row.target_kind==='tree')await order?.refreshActivity([row.share_id]);
    return commentRow(row);
   }).then(row=>{if(!targetLocked)projection?.invalidateCounts();return row;});
  },
  // #2351 4단계: AI 판단 시작을 감사 표에 예약한다. 제품·KST 날짜별 잠금 안에서 세므로
  // 동시 요청과 재시작이 겹쳐도 실제 AI 호출 수가 하루 상한을 넘지 않는다.
  async reserveAiModerationAttempt({productId,targetType,targetId,actorSubjectId,reason,dayStart,dayEnd,dailyLimit}){
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[productId+'|'+dayStart]);
    const counted=await client.query(
     `SELECT count(*)::int AS n FROM lovetree_community_moderation_audit
       WHERE product_id=$1 AND actor_subject_id=$2 AND changed_at>=$3::timestamptz AND changed_at<$4::timestamptz
        AND reason LIKE '%"source":"ai_auto"%' AND reason LIKE '%"state":"judging"%'`,
     [productId,actorSubjectId,dayStart,dayEnd]
    );
    if(Number(counted.rows[0]?.n||0)>=dailyLimit){await client.query('ROLLBACK');return {reserved:false};}
    const inserted=await client.query(
     `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
       VALUES($1,$2,$3,'dismissed',$4,$5) RETURNING id,changed_at`,
     [productId,targetType,targetId,actorSubjectId,reason]
    );
    await client.query('COMMIT');
    return {reserved:true,id:Number(inserted.rows[0].id),changedAt:iso(inserted.rows[0].changed_at)};
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  },
  // #2407: 오늘 자동 검토 예약 횟수 읽기 — 예약할 때 세는 그 조건 그대로 센다(쓰기는 하지 않는다).
  async countAiModerationAttempts({productId,actorSubjectId,dayStart,dayEnd}){
   const {rows}=await pool.query(
    `SELECT count(*)::int AS n FROM lovetree_community_moderation_audit
      WHERE product_id=$1 AND actor_subject_id=$2 AND changed_at>=$3::timestamptz AND changed_at<$4::timestamptz
       AND reason LIKE '%"source":"ai_auto"%' AND reason LIKE '%"state":"judging"%'`,
    [productId,actorSubjectId,dayStart,dayEnd]
   );
   return Number(rows[0]?.n||0);
  },
  async recordAiModerationAudit({productId,targetType,targetId,action,actorSubjectId,reason=null}){
   const {rows}=await pool.query(
    `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING id,changed_at`,
    [productId,targetType,targetId,action,actorSubjectId,reason]
   );
   return {id:Number(rows[0].id),changedAt:iso(rows[0].changed_at)};
  },
  async latestModerationAudit({productId,targetType,targetId}){
   const {rows}=await pool.query(
    `SELECT * FROM lovetree_community_moderation_audit
      WHERE product_id=$1 AND target_type=$2 AND target_id=$3 ORDER BY changed_at DESC,id DESC LIMIT 1`,
    [productId,targetType,targetId]
   );
   return moderationAuditRow(rows[0]);
  },
  async latestAiModerationAudit({productId,targetType,targetId,actorSubjectId}){
   const {rows}=await pool.query(
    `SELECT * FROM lovetree_community_moderation_audit
      WHERE product_id=$1 AND target_type=$2 AND target_id=$3 AND actor_subject_id=$4
      ORDER BY changed_at DESC,id DESC LIMIT 1`,
    [productId,targetType,targetId,actorSubjectId]
   );
   return moderationAuditRow(rows[0]);
  },
  async listLatestAiModerationAudits({productId,actorSubjectId,limit=100}){
   const {rows}=await pool.query(
    `WITH latest AS (
       SELECT DISTINCT ON (target_type,target_id) * FROM lovetree_community_moderation_audit
        WHERE product_id=$1 AND target_type IN ('share','moment','comment') AND target_id IS NOT NULL
        ORDER BY target_type,target_id,changed_at DESC,id DESC
     ) SELECT * FROM latest WHERE actor_subject_id=$2 ORDER BY changed_at DESC,id DESC LIMIT $3`,
    [productId,actorSubjectId,limit]
   );
   return rows.map(moderationAuditRow);
  },
  // #2351 3단계: 회원 제재 판정 읽기 — 가장 최근 행 한 줄. 표가 없는 구간에서는 null(제재 없음).
  async currentSanction({productId,subjectId}){
   try{
    const {rows}=await pool.query(
     `SELECT * FROM lovetree_community_member_sanctions WHERE product_id=$1 AND subject_id=$2 ORDER BY id DESC LIMIT 1`,
     [productId,subjectId]);
    return rows[0]?sanctionRow(rows[0]):null;
   }catch(error){
    if(error&&(error.code==='42P01'||error.code==='42703'))return null;
    throw error;
   }
  },
  async listSanctions({productId,subjectId}){
   try{
    const {rows}=await pool.query(
     `SELECT * FROM lovetree_community_member_sanctions WHERE product_id=$1 AND subject_id=$2 ORDER BY id DESC`,
     [productId,subjectId]);
    return rows.map(sanctionRow);
   }catch(error){
    if(error&&(error.code==='42P01'||error.code==='42703'))return [];
    throw error;
   }
  },
  // 제재 한 행과 처리 기록을 같은 거래로 남긴다. 강제 탈퇴 이메일 해시는 제재 행에 함께 남긴다.
  async applySanction({productId,subjectId,kind,reason=null,endsAt=null,emailHash=null,actorSubjectId,at=null}){
   const action=sanctionActionFor(kind);
   if(!action)return null;
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    const {rows}=await client.query(
     `INSERT INTO lovetree_community_member_sanctions(product_id,subject_id,kind,reason,ends_at,email_hash,created_by,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,COALESCE($8::timestamptz,now())) RETURNING *`,
     [productId,subjectId,kind,reason||null,endsAt,emailHash,actorSubjectId,at]);
    await client.query(
     `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,'member',$2,$3,$4,$5)`,
     [productId,subjectId,action,actorSubjectId,reason||null]);
    await client.query('COMMIT');
    return sanctionRow(rows[0]);
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  },
  // #2351 3단계 보완: 지금 살아 있는 제재 목록 — 회원마다 가장 최근 행이 경고·해제가 아니고 기간 안인 것만(판정과 같은 규칙).
  async listActiveSanctions({productId,at=null,limit=200}){
   try{
    const {rows}=await pool.query(
     `SELECT * FROM (
        SELECT DISTINCT ON (subject_id) * FROM lovetree_community_member_sanctions
         WHERE product_id=$1 ORDER BY subject_id,id DESC
      ) latest
      WHERE kind NOT IN ('lift','warn') AND (ends_at IS NULL OR ends_at>COALESCE($2::timestamptz,now()))
      ORDER BY created_at DESC,id DESC LIMIT $3`,
     [productId,at,limit]);
    return rows.map(sanctionRow);
   }catch(error){if(missingTable(error))return [];throw error;}
  },
  async appealForSanction({productId,sanctionId}){
   try{
    const {rows}=await pool.query(`SELECT * FROM lovetree_community_sanction_appeals WHERE product_id=$1 AND sanction_id=$2`,[productId,sanctionId]);
    return rows[0]?appealRow(rows[0]):null;
   }catch(error){if(missingTable(error))return null;throw error;}
  },
  // 한 제재에 한 번 — 같은 제재에 두 번째 글은 null(유일 조건이 막는다).
  async createAppeal({productId,subjectId,sanctionId,body,at=null}){
   try{
    const {rows}=await pool.query(
     `INSERT INTO lovetree_community_sanction_appeals(product_id,subject_id,sanction_id,body,created_at)
      VALUES($1,$2,$3,$4,COALESCE($5::timestamptz,now()))
      ON CONFLICT (product_id,sanction_id) DO NOTHING RETURNING *`,
     [productId,subjectId,sanctionId,body,at]);
    return rows[0]?appealRow(rows[0]):null;
   }catch(error){if(missingTable(error))throw new ApiError(503,'moderation_unavailable','이의 신청을 받을 수 없어요.');throw error;}
  },
  async getAppeal({productId,appealId}){
   try{
    const {rows}=await pool.query(`SELECT * FROM lovetree_community_sanction_appeals WHERE product_id=$1 AND id=$2`,[productId,appealId]);
    return rows[0]?appealRow(rows[0]):null;
   }catch(error){if(missingTable(error))return null;throw error;}
  },
  // 목록 — 기다리는 것 먼저, 그다음 최신 순. subjectId를 주면 그 회원 것만(내 소식의 결과 줄).
  async listAppeals({productId,subjectId=null,limit=200}){
   try{
    const {rows}=await pool.query(
     `SELECT a.*,s.kind AS sanction_kind FROM lovetree_community_sanction_appeals a
       LEFT JOIN lovetree_community_member_sanctions s ON s.product_id=a.product_id AND s.id=a.sanction_id
      WHERE a.product_id=$1 AND ($2::text IS NULL OR a.subject_id=$2)
      ORDER BY (a.status='open') DESC,a.created_at DESC,a.id DESC LIMIT $3`,
     [productId,subjectId,limit]);
    return rows.map(appealRow);
   }catch(error){if(missingTable(error))return [];throw error;}
  },
  // 결정은 한 번 — 기다리는 행만 바꾸고, 같은 거래로 처리 기록(누가·언제·왜)을 남긴다.
  async decideAppeal({productId,appealId,status,reason=null,actorSubjectId,at=null}){
   const action=status==='accepted'?'appeal_accepted':status==='rejected'?'appeal_rejected':null;
   if(!action)return null;
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    const {rows}=await client.query(
     `UPDATE lovetree_community_sanction_appeals
         SET status=$3,decision_reason=$4,decided_by=$5,decided_at=COALESCE($6::timestamptz,now())
       WHERE product_id=$1 AND id=$2 AND status='open' RETURNING *`,
     [productId,appealId,status,reason||null,actorSubjectId,at]);
    if(!rows[0]){await client.query('ROLLBACK');return null;}
    await client.query(
     `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,'member',$2,$3,$4,$5)`,
     [productId,rows[0].subject_id,action,actorSubjectId,reason||null]);
    await client.query('COMMIT');
    return appealRow(rows[0]);
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  }
 };
}
