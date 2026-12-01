import { visibleStageMomentsSql } from './stage-visibility-sql.js';

// Start from the requested public moment. Only index members of its YouTube video
// are candidates; the current public conditions and source revision still decide
// which of those members can actually be counted.
export function createSameMomentRepo(pool) {
  return {
    async candidates({ productId, viewerSubjectId = null, shareId, momentId }) {
      const { rows } = await pool.query(`
        WITH focus AS MATERIALIZED (
          SELECT v.*, st.video_id, st.platform, st.key_version
          FROM (${visibleStageMomentsSql()}) v
          JOIN lovetree_stages st ON st.product_id=$1 AND st.stage_id=v.stage_id
          JOIN lovetree_shares alias ON alias.product_id=$1
            AND alias.subject_id=v.subject_id AND alias.tree_id=v.tree_id
          WHERE alias.share_id=$3 AND alias.status='active' AND v.moment_id=$4
          ORDER BY v.share_id COLLATE "C", v.moment_id COLLATE "C" LIMIT 1
        ), candidate_members AS MATERIALIZED (
          SELECT m.subject_id, m.tree_id, m.moment_id, m.stage_id, m.source_revision
          FROM focus f
          JOIN lovetree_stages st ON st.product_id=$1
            AND st.video_id=f.video_id AND st.platform=f.platform AND st.key_version=f.key_version
          JOIN lovetree_stage_moments m ON m.product_id=$1 AND m.stage_id=st.stage_id
        ), visible_candidates AS MATERIALIZED (
          SELECT v.* FROM (${visibleStageMomentsSql()}) v
          JOIN candidate_members c ON c.subject_id=v.subject_id AND c.tree_id=v.tree_id
            AND c.moment_id=v.moment_id AND c.stage_id=v.stage_id
            AND c.source_revision=v.source_revision
        )
        SELECT v.subject_id, v.tree_id, v.moment_id, v.share_id, v.ai_tester,
          v.moment_url, v.start_seconds, v.end_seconds, v.title, v.tree_title,
          f.subject_id AS focus_subject_id, f.moment_url AS focus_url,
          f.start_seconds AS focus_start_seconds, f.end_seconds AS focus_end_seconds
        FROM focus f CROSS JOIN visible_candidates v
        ORDER BY v.subject_id COLLATE "C", v.tree_id COLLATE "C", v.moment_id COLLATE "C"
      `, [productId, viewerSubjectId, shareId, momentId]);
      return rows;
    }
  };
}
