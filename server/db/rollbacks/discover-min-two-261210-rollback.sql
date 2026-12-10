-- #2372 되돌리기: 둘러보기 소개 최소 순간 수를 2개에서 3개로 되돌린다.
-- 적용 순서: 옛 술어(>=3) 색인을 먼저 만들고, 지금 색인을 지운 뒤 이름을 맞춘다.
CREATE INDEX IF NOT EXISTS lovetree_discover_share_pick_three_idx
  ON lovetree_shares (product_id, subject_id, tree_id, created_at DESC, share_id DESC)
  WHERE status='active' AND moment_count>=3;
DROP INDEX IF EXISTS lovetree_discover_share_pick_idx;
ALTER INDEX lovetree_discover_share_pick_three_idx RENAME TO lovetree_discover_share_pick_idx;
