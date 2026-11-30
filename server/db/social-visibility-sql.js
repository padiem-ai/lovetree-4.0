// Queries join the target share as s. actor is a SQL column or bind parameter.
export function visibleSocialShareSql(actor) {
  return `s.status='active'
    AND NOT EXISTS (
      SELECT 1 FROM lovetree_tree_visibility v
      WHERE v.product_id=s.product_id AND v.subject_id=s.subject_id AND v.tree_id=s.tree_id AND v.visibility='private')
    AND NOT EXISTS (
      SELECT 1 FROM lovetree_shares sibling JOIN lovetree_community_hidden_shares h
        ON h.product_id=sibling.product_id AND h.share_id=sibling.share_id
      WHERE sibling.product_id=s.product_id AND sibling.subject_id=s.subject_id AND sibling.tree_id=s.tree_id)
    AND NOT EXISTS (
      SELECT 1 FROM lovetree_community_blocks b WHERE b.product_id=s.product_id
        AND ((b.blocker_subject_id=s.subject_id AND b.blocked_subject_id=${actor})
          OR (b.blocker_subject_id=${actor} AND b.blocked_subject_id=s.subject_id)))`;
}
