import { ROLE_AI_CUSTOMER, ROLE_TESTER } from '../admin-roles.js';
import { normalizeHideAi } from '../ai-reaction-settings.js';
import { lockReportTarget } from './moderation-lock-postgres.js';
import { blockedPairSql, pendingDeletionOwnerSql, suspendedOwnerSql } from './social-visibility-sql.js';
import { reportTargetKind } from '../report-target-kind.js';
import { deletedCommentVisibleSql } from './comment-restore-sql.js';

const iso=value=>value instanceof Date?value.toISOString():value?String(value):null;
const commentRow=value=>value&&({id:value.comment_id,shareId:value.share_id,subjectId:value.subject_id,body:value.body,status:value.status,deletedByRole:value.deleted_by_role??null,targetKind:value.target_kind||'tree',momentId:value.moment_id||'',parentId:value.parent_id||'',createdAt:iso(value.created_at),updatedAt:iso(value.updated_at),editedAt:value.edited_at?iso(value.edited_at):null});
const reportRow=value=>value&&({id:value.report_id,shareId:value.share_id,reporterSubjectId:value.reporter_subject_id,reason:value.reason,status:value.status,commentId:value.comment_id||null,momentId:value.moment_id||null,targetKind:reportTargetKind(value),createdAt:iso(value.created_at),resolvedAt:iso(value.resolved_at),hidden:value.is_hidden===true||value.hidden===true});

// #1098 2단계 — 순간 단위 ♡·댓글 저장소(덧붙이기).
// 기존 community 저장소를 그대로 받아 위에 얹는다: 기존 메서드(트리 단위)는 한 줄도 바꾸지 않고 그대로 두고,
// 순간 단위 메서드만 여기 둔다. 같은 표(반응·댓글·신고)의 대상 칸(target_kind·moment_id)을 쓰는 것이 규칙이다.
// · 순간 반응은 ♡(heart) 하나 — 종류 검사는 서비스 계층이 맡는다.
// · 공개 숫자는 시험 계정(tester)을 빼고, AI 명예회원(ai_customer) 몫은 aiHearts로 함께 센다.
export function createMomentCommunityRepo(base, pool, { hasRealCustomers = false } = {}){
 void hasRealCustomers; // 운영 플래그 자리 — 순간 숫자는 tester만 빼면 되므로 지금은 쓰지 않는다.
 async function momentStatsForIds({shareId,momentIds,...scope}){
  return (await momentStatsForShares({...scope,shares:[{shareId,momentIds}]})).get(shareId);
 }
 // #3135: 공유 여럿의 순간 숫자를 한 번에 센다. 트리가 달라도 순간 번호가 같을 수 있으므로 늘 (공유, 순간) 짝으로 센다.
 async function momentStatsForShares({productId,shares,viewerSubjectId=null,hideAi=false}){
  const out=new Map(shares.map(({shareId})=>[shareId,new Map()])),shareCol=[],momentCol=[];
  for(const {shareId,momentIds} of shares)for(const momentId of momentIds){shareCol.push(shareId);momentCol.push(momentId);}
  if(!momentCol.length)return out;
  const aiTester = `'${ROLE_TESTER}'`;
  const aiCustomer = `'${ROLE_AI_CUSTOMER}'`;
  // #2246·#2249: 주인이 막은 종류만 ai_customer 몫을 뺀다 — 공감을 막으면 hearts·aiHearts, 댓글을 막으면 comments.
  const hide = normalizeHideAi(hideAi);
  // #2351 3단계(대표 결정 12-10): 정지·영구 정지·강제 탈퇴 회원의 ♡는 숫자에서 뺀다(공개 숨김과 같은 경계, 풀리면 다시 센다).
  // 내가 누른 표시(hearted)는 그대로 본다.
  const live = `NOT ${suspendedOwnerSql('x.product_id', 'x.subject_id')}`;
  const heartsExpr = hide.reactions
    ? `count(*) FILTER (WHERE r.role IS DISTINCT FROM ${aiTester} AND r.role IS DISTINCT FROM ${aiCustomer} AND ${live})::int`
    : `count(*) FILTER (WHERE r.role IS DISTINCT FROM ${aiTester} AND ${live})::int`;
  const aiHeartsExpr = hide.reactions ? `0` : `count(*) FILTER (WHERE r.role = ${aiCustomer} AND ${live})::int`;
  const commentsCond = hide.comments
    ? `AND r.role IS DISTINCT FROM ${aiTester} AND r.role IS DISTINCT FROM ${aiCustomer}`
    : `AND r.role IS DISTINCT FROM ${aiTester}`;
  const {rows}=await pool.query(
   `WITH reactions AS (
      SELECT x.share_id, x.moment_id,
        ${heartsExpr} AS hearts,
        ${aiHeartsExpr} AS ai_hearts,
        bool_or(x.subject_id = $4) AS hearted
      FROM lovetree_community_reactions x
      LEFT JOIN lovetree_product_roles r USING (product_id, subject_id)
      WHERE x.product_id=$1 AND x.share_id=ANY($5::text[]) AND x.moment_id=ANY($3::text[])
        AND x.target_kind='moment' AND x.kind='heart'
      GROUP BY x.share_id, x.moment_id
    ), comments AS (
      SELECT c.share_id, c.moment_id, count(*)::int AS total
      FROM lovetree_community_comments c
      LEFT JOIN lovetree_product_roles r USING (product_id, subject_id)
      WHERE c.product_id=$1 AND c.share_id=ANY($5::text[]) AND c.moment_id=ANY($3::text[])
        AND c.target_kind='moment' AND c.status='visible' ${commentsCond}
        AND NOT EXISTS (SELECT 1 FROM lovetree_viewer_hides h WHERE h.product_id=c.product_id AND h.subject_id=$4::text AND h.kind='comment' AND h.item_id=c.comment_id)
      GROUP BY c.share_id, c.moment_id
    )
    SELECT ids.share_id, ids.moment_id, reactions.hearts, reactions.ai_hearts, reactions.hearted, comments.total AS comments
    FROM unnest($2::text[],$3::text[]) AS ids(share_id,moment_id)
    LEFT JOIN reactions USING (share_id,moment_id)
    LEFT JOIN comments USING (share_id,moment_id)`,
   [productId,shareCol,momentCol,viewerSubjectId,[...out.keys()]]
  );
  for(const row of rows)out.get(row.share_id).set(row.moment_id,{
   hearts:Number(row.hearts||0),aiHearts:Number(row.ai_hearts||0),comments:Number(row.comments||0),hearted:!!row.hearted
  });
  return out;
 }
 return {
  ...base,
  momentStatsForIds,
  momentStatsForShares,
  async momentStats({momentId,...scope}){
   return (await momentStatsForIds({...scope,momentIds:[momentId]})).get(momentId);
  },
  async setMomentReaction({productId,shareId,momentId,subjectId,enabled,kind='heart'}){
   if(enabled) await pool.query(
    `INSERT INTO lovetree_community_reactions(product_id,share_id,subject_id,kind,target_kind,moment_id)
     VALUES($1,$2,$3,$4,'moment',$5)
     ON CONFLICT (product_id,share_id,subject_id,kind,moment_id) DO NOTHING`,
    [productId,shareId,subjectId,kind,momentId]
   );
   else await pool.query(
    `DELETE FROM lovetree_community_reactions
      WHERE product_id=$1 AND share_id=$2 AND subject_id=$3 AND kind=$4 AND target_kind='moment' AND moment_id=$5`,
    [productId,shareId,subjectId,kind,momentId]
   );
  },
  async listMomentComments({productId,shareId,momentId,limit=50,hideAi=false,viewerSubjectId=null,deletedAfter=null}){
   // #1846 2단계: 일반 댓글(최신순) + 고른 부모들의 답글(오래된 순). 지워진 부모라도 답글이 남아 있으면
   // 자리 표시로 함께 준다(부모 없는 답글은 내보내지 않는다). 시험 계정(tester) 거름은 부모·답글 모두 같다.
   // #2246·#2249: 댓글을 막은 주인이면 ai_customer 댓글도 뺀다.
   const aiOk = normalizeHideAi(hideAi).comments ? ` AND r.role IS DISTINCT FROM '${ROLE_AI_CUSTOMER}'` : '';
   const {rows:parents}=await pool.query(
    `SELECT c.*, r.role AS author_role
       FROM lovetree_community_comments c
       LEFT JOIN lovetree_product_roles r ON r.product_id=c.product_id AND r.subject_id=c.subject_id
      WHERE c.product_id=$1 AND c.share_id=$2 AND c.moment_id=$3 AND c.target_kind='moment' AND c.parent_id IS NULL
        AND r.role IS DISTINCT FROM '${ROLE_TESTER}'${aiOk}
        AND NOT ${blockedPairSql('$1','$5::text','c.subject_id')}
        AND NOT EXISTS (SELECT 1 FROM lovetree_viewer_hides h WHERE h.product_id=c.product_id AND h.subject_id=$5::text AND h.kind='comment' AND h.item_id=c.comment_id)
        AND NOT ${suspendedOwnerSql('c.product_id', 'c.subject_id')} AND NOT ${pendingDeletionOwnerSql('c.product_id', 'c.subject_id')}
        AND (c.status='visible' OR ${deletedCommentVisibleSql('c','$5','$6')} OR (c.status='deleted' AND EXISTS(
          SELECT 1 FROM lovetree_community_comments d
           WHERE d.product_id=c.product_id AND d.parent_id=c.comment_id AND (d.status='visible' OR ${deletedCommentVisibleSql('d','$5','$6')})
             AND NOT ${blockedPairSql('$1','$5::text','d.subject_id')})))
      ORDER BY c.created_at DESC LIMIT $4`,
    [productId,shareId,momentId,limit,viewerSubjectId,deletedAfter]
   );
   const ids=parents.map(row=>row.comment_id);
   if(!ids.length)return [];
   const {rows:replies}=await pool.query(
    `SELECT c.*, r.role AS author_role
       FROM lovetree_community_comments c
       LEFT JOIN lovetree_product_roles r ON r.product_id=c.product_id AND r.subject_id=c.subject_id
      WHERE c.product_id=$1 AND c.share_id=$2 AND c.moment_id=$3 AND c.target_kind='moment'
        AND c.parent_id=ANY($4::text[]) AND (c.status='visible' OR ${deletedCommentVisibleSql('c','$5','$6')})
        AND NOT ${suspendedOwnerSql('c.product_id', 'c.subject_id')} AND NOT ${pendingDeletionOwnerSql('c.product_id', 'c.subject_id')}
        AND r.role IS DISTINCT FROM '${ROLE_TESTER}'${aiOk}
        AND NOT ${blockedPairSql('$1','$5::text','c.subject_id')}
        AND NOT EXISTS (SELECT 1 FROM lovetree_viewer_hides h WHERE h.product_id=c.product_id AND h.subject_id=$5::text AND h.kind='comment' AND h.item_id=c.comment_id)
      ORDER BY c.created_at ASC`,
    [productId,shareId,momentId,ids,viewerSubjectId,deletedAfter]
   );
   return [...parents,...replies].map(row=>({...commentRow(row),aiTester:row.author_role===ROLE_AI_CUSTOMER}));
  },
  async createMomentComment(input){
   const {rows}=await pool.query(
    `INSERT INTO lovetree_community_comments(product_id,comment_id,share_id,moment_id,subject_id,body,client_key,target_kind,parent_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,'moment',$8)
     ON CONFLICT(product_id,subject_id,client_key,target_kind,moment_id) DO UPDATE SET client_key=EXCLUDED.client_key
     RETURNING *`,
    [input.productId,input.commentId,input.shareId,input.momentId,input.subjectId,input.body,input.clientKey,input.parentId||null]
   );
   return commentRow(rows[0]);
  },
  async getReport({productId,reportId}){
   const {rows}=await pool.query(`SELECT * FROM lovetree_community_reports WHERE product_id=$1 AND report_id=$2`,[productId,reportId]);
   return reportRow(rows[0]);
  },
  // 순간 댓글 신고의 운영센터 처리 — 같은 신고 표·감사 기록(moderation_audit) 길을 쓰되,
  // 숨기기는 트리(공유)가 아니라 그 댓글만 숨긴다. 댓글 복구는 트리 댓글과 같이 두지 않는다(숨기기만).
  async moderateMomentCommentReport({productId,reportId,status,visibility,actorSubjectId,reason=null}){
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
   await lockReportTarget(client,productId,reportId,'comment');
    const {rows}=await client.query(
     `UPDATE lovetree_community_reports SET status=$3,resolved_at=now(),resolved_by=$4
       WHERE product_id=$1 AND report_id=$2 AND comment_id IS NOT NULL RETURNING *`,
     [productId,reportId,status,actorSubjectId]
    );
    if(!rows[0]){await client.query('ROLLBACK');return null;}
    const report=rows[0];
    await client.query(
     `INSERT INTO lovetree_community_moderation_audit(product_id,report_id,target_type,target_id,action,actor_subject_id,reason)
      VALUES($1,$2,'report',$2,$3,$4,$5)`,
     [productId,reportId,status,actorSubjectId,reason]
    );
    let hidden=false;
    if(visibility==='hidden'){
     const changed=await client.query(
      `UPDATE lovetree_community_comments SET status='hidden',updated_at=now()
        WHERE product_id=$1 AND comment_id=$2 AND status='visible' RETURNING comment_id`,
      [productId,report.comment_id]
     );
     hidden=true;
     if(changed.rowCount)await client.query(
      `INSERT INTO lovetree_community_moderation_audit(product_id,target_type,target_id,action,actor_subject_id,reason)
       VALUES($1,'comment',$2,'hide_comment',$3,$4)`,
      [productId,report.comment_id,actorSubjectId,reason]
     );
    }else{
     const state=await client.query(`SELECT status FROM lovetree_community_comments WHERE product_id=$1 AND comment_id=$2`,[productId,report.comment_id]);
     hidden=state.rows[0]?.status==='hidden';
    }
    await client.query('COMMIT');
    return {id:report.report_id,status:report.status,hidden,resolvedAt:iso(report.resolved_at)};
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  }
 };
}
