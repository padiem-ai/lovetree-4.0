// #3376 러비들이 멈춘 초: 영상 여럿을 담은 공개 트리를 공개 순간 색인(lovetree_stages · lovetree_stage_moments)에서 찾는다. 읽기만 한다. 새 표는 없다.
// 정확한 초는 닮은 러비 찾기의 stops 로 읽고, 볼 수 있는 트리인지는 서비스가 공개 목록 질의로 다시 확인한다.
import { discoverOptInSql, discoverShareCandidateSql, publicUnhiddenTreeSql } from './social-visibility-sql.js';
import { createV5KinRepo } from './v5-kin-postgres.js';
import { tableMissing } from './v5-post-sql.js';
import { ROLE_AI_CUSTOMER, ROLE_TESTER } from '../admin-roles.js';

export function createV5StopsRepo(pool) {
  const { stops } = createV5KinRepo(pool);
  return {
    stops,
    // 가까운 순간이 많은 트리부터 trees 개까지. rows: 한 물음이 모으는 색인 줄의 한도.
    async candidates({ productId, videoIds, trees, rows: scan, perTree }) {
      try {
        const { rows } = await pool.query(
          `WITH met AS MATERIALIZED (
             SELECT m.subject_id, m.tree_id, m.moment_id FROM lovetree_stages st
             JOIN lovetree_stage_moments m ON m.product_id = $1 AND m.stage_id = st.stage_id
             WHERE st.product_id = $1 AND st.key_version = 1 AND st.platform = 'youtube' AND st.video_id = ANY($2::text[]) AND st.kind <> 'whole'
             LIMIT $4
           ), found AS (
             SELECT subject_id, tree_id, count(DISTINCT moment_id) AS n, (array_agg(DISTINCT moment_id))[1:$5] AS moment_ids FROM met GROUP BY subject_id, tree_id
           ), seen AS (
             SELECT DISTINCT ON (c.subject_id, c.tree_id) c.*, s.share_id
             FROM found c JOIN lovetree_shares s ON s.product_id = $1 AND s.subject_id = c.subject_id AND s.tree_id = c.tree_id
             WHERE ${discoverShareCandidateSql} AND ${discoverOptInSql()} AND ${publicUnhiddenTreeSql}
               AND NOT EXISTS (SELECT 1 FROM lovetree_product_roles r WHERE r.product_id = $1 AND r.subject_id = s.subject_id AND r.role IN ('${ROLE_TESTER}', '${ROLE_AI_CUSTOMER}'))
             ORDER BY c.subject_id, c.tree_id, s.share_id
           )
           SELECT * FROM seen ORDER BY n DESC, subject_id COLLATE "C", tree_id COLLATE "C" LIMIT $3`,
          [productId, videoIds, trees, scan, perTree]
        );
        return rows.map(row => ({ subjectId: row.subject_id, treeId: row.tree_id, shareId: row.share_id, momentIds: row.moment_ids }));
      } catch (error) { if (tableMissing(error)) return []; throw error; }
    }
  };
}
