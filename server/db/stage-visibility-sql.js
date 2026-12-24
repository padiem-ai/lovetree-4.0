import { ROLE_AI_CUSTOMER } from '../admin-roles.js';
import { rankingOwnerSql } from './ranking-policy-sql.js';
import {
  blockedPairSql, DISCOVER_MIN_MOMENTS, discoverShareCandidateSql, discoverTreeJoinsSql, hiddenTreeSql, joinedDiscoverOptInSql, pendingDeletionOwnerSql, suspendedOwnerSql
} from './social-visibility-sql.js';

// 현재 공개된 원본과 소개 동의가 판단 기준이다. 영구 무대와 저장된 소속만으로 공개할 수 없다.
// 소유자 동기화와 개인화된 공개 읽기는 각각 두 번째 매개변수에 계정을 전달한다.
export function eligibleStageTreesSql({ ownerParam = false, viewerParam = false, forRanking = false, hasRealCustomers = false } = {}) {
  const visibleRole = rankingOwnerSql(forRanking && hasRealCustomers);
  return `SELECT picked.product_id, picked.subject_id, picked.tree_id, picked.share_id,
           picked.ai_tester, w.revision AS source_revision, t.tree_doc
    FROM (
      SELECT DISTINCT ON (s.subject_id, s.tree_id)
             s.product_id, s.subject_id, s.tree_id, s.share_id,
             COALESCE(owner_role.role = '${ROLE_AI_CUSTOMER}', false) AS ai_tester
      FROM lovetree_shares s
      ${discoverTreeJoinsSql}
      LEFT JOIN lovetree_product_roles owner_role USING (product_id, subject_id)
      WHERE s.product_id = $1 AND ${discoverShareCandidateSql}
        AND ${joinedDiscoverOptInSql} AND ${visibleRole}
        ${ownerParam ? 'AND s.subject_id = $2' : ''}
        AND NOT ${hiddenTreeSql()}
        AND NOT ${suspendedOwnerSql()} AND NOT ${pendingDeletionOwnerSql()}
        ${viewerParam ? `AND NOT ${blockedPairSql('s.product_id', '$2', 's.subject_id')}` : ''}
      ORDER BY s.subject_id, s.tree_id, s.created_at DESC, s.share_id DESC
    ) picked
    JOIN lovetree_workspaces w USING (product_id, subject_id)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(w.doc->'trees') = 'array' THEN w.doc->'trees' ELSE '[]'::jsonb END
    ) AS t(tree_doc)
    WHERE w.doc->'version' = '1'::jsonb AND t.tree_doc->>'id' = picked.tree_id
      AND CASE WHEN jsonb_typeof(t.tree_doc->'moments') = 'array' THEN jsonb_array_length(t.tree_doc->'moments') >= ${DISCOVER_MIN_MOMENTS} ELSE false END`;
}

// #3192: 나만 보는 메모가 있는 순간인가. 메모의 첫머리가 제목으로 옮겨 갔을 수 있어, 영상 제목이 없으면 트리 이름을 보인다.
const closedMemoSql = `EXISTS (
        SELECT 1 FROM lovetree_v5_tree_extras x
        WHERE x.product_id = m.product_id AND x.subject_id = m.subject_id AND x.tree_id = m.tree_id
          AND ((NOT x.memo_open AND COALESCE(x.extra #>> ARRAY['moments', m.moment_id, 'memo'], '') <> '')
            OR jsonb_path_exists(x.extra, '$.loose[*] ? (@.from == $id)', jsonb_build_object('id', m.moment_id)))
      )`;

// 소속 revision과 현재 공개 순간을 함께 확인한다. 표현에 필요한 제목·주소·구간만 투영한다.
// #2344: 비공개 표식 순간은 무대에서도 뺀다(공개 투영의 isPrivateMoment와 같은 판정).
export function visibleStageMomentsSql({ forRanking = false, hasRealCustomers = false } = {}) {
  const eligible = eligibleStageTreesSql({ viewerParam: true, forRanking, hasRealCustomers });
  return `SELECT m.stage_id, m.subject_id, m.tree_id, m.moment_id, m.source_revision, e.share_id, e.ai_tester,
      e.tree_doc->>'title' AS tree_title, p.moment->>'url' AS moment_url,
      p.moment->'startSeconds' AS start_seconds, p.moment->'endSeconds' AS end_seconds,
      COALESCE(NULLIF(p.moment #>> '{mediaMetadata,title}',''), CASE WHEN NOT ${closedMemoSql} THEN NULLIF(p.moment->>'title','') END, e.tree_doc->>'title') AS title
    FROM (${eligible}) e
    JOIN lovetree_stage_moments m USING (product_id, subject_id, tree_id, source_revision)
    CROSS JOIN LATERAL (
      SELECT t.moment FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(e.tree_doc->'moments')='array' THEN e.tree_doc->'moments' ELSE '[]'::jsonb END
      ) AS t(moment) WHERE t.moment->>'id'=m.moment_id LIMIT 1
    ) p
    WHERE COALESCE(p.moment->>'visibility', '') <> 'private'
      AND COALESCE(p.moment->>'public', '') <> 'false'
      AND COALESCE(p.moment->>'private', '') <> 'true'
      AND NOT EXISTS (
        SELECT 1 FROM lovetree_community_hidden_moments hm
        WHERE hm.product_id = m.product_id AND hm.subject_id = m.subject_id
          AND hm.tree_id = m.tree_id AND hm.moment_id = m.moment_id
      )`;
}

// 서버 내부 결과. 소유자 키는 같은 로컬 tree_id를 사용하는 계정을 구분하는 데 쓴다.
export async function listVisibleStageMoments(db, { productId, viewerSubjectId = null, stageId = null, forRanking = false, hasRealCustomers = false }) {
  const { rows } = await db.query(`
    SELECT stage_id, subject_id, tree_id, moment_id, source_revision, share_id, ai_tester
    FROM (${visibleStageMomentsSql({ forRanking, hasRealCustomers })}) visible
    WHERE $3::text IS NULL OR stage_id=$3
    ORDER BY stage_id, subject_id, tree_id, moment_id`,
    [productId, viewerSubjectId, stageId]);
  return rows;
}
