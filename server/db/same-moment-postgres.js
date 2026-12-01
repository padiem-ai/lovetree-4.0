import { visibleStageMomentsSql } from './stage-visibility-sql.js';

// One statement keeps the requested moment and all candidates on the same visibility snapshot.
// Each candidate must still satisfy current public tree, discover, hidden, block and revision rules.
export function createSameMomentRepo(pool) {
  return {
    async candidates({ productId, viewerSubjectId = null, shareId, momentId }) {
      const { rows } = await pool.query(`
        WITH visible AS MATERIALIZED (
          SELECT v.*, st.video_id, st.platform, st.key_version
          FROM (${visibleStageMomentsSql()}) v
          JOIN lovetree_stages st ON st.product_id=$1 AND st.stage_id=v.stage_id
        ), focus AS (
          SELECT v.* FROM visible v
          JOIN lovetree_shares alias ON alias.product_id=$1
            AND alias.subject_id=v.subject_id AND alias.tree_id=v.tree_id
          WHERE alias.share_id=$3 AND alias.status='active' AND v.moment_id=$4
          ORDER BY v.share_id COLLATE "C", v.moment_id COLLATE "C" LIMIT 1
        )
        SELECT v.subject_id, v.tree_id, v.moment_id, v.share_id, v.ai_tester,
          v.moment_url, v.start_seconds, v.end_seconds, v.title,
          f.subject_id AS focus_subject_id, f.moment_url AS focus_url,
          f.start_seconds AS focus_start_seconds, f.end_seconds AS focus_end_seconds
        FROM focus f
        JOIN visible v ON v.video_id=f.video_id AND v.platform=f.platform
          AND v.key_version=f.key_version
        ORDER BY v.subject_id COLLATE "C", v.tree_id COLLATE "C", v.moment_id COLLATE "C"
      `, [productId, viewerSubjectId, shareId, momentId]);
      return rows;
    }
  };
}
