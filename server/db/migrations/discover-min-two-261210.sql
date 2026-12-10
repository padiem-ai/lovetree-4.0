-- #2372: 둘러보기 소개 최소 순간 수를 3개에서 2개로 내린다(2026-12-10 대표 결정).
-- 적용 순서: 새 술어(>=2) 색인을 먼저 만들고, 옛 색인을 지운 뒤 이름을 맞춘다.
-- 부분 색인이라 대상은 활성 공유 중 순간 2개 이상인 행뿐이다. 재실행해도 안전하다.
-- 되돌리기: server/db/rollbacks/discover-min-two-261210-rollback.sql
CREATE INDEX IF NOT EXISTS lovetree_discover_share_pick_two_idx
  ON lovetree_shares (product_id, subject_id, tree_id, created_at DESC, share_id DESC)
  WHERE status='active' AND moment_count>=2;
DROP INDEX IF EXISTS lovetree_discover_share_pick_idx;
ALTER INDEX lovetree_discover_share_pick_two_idx RENAME TO lovetree_discover_share_pick_idx;
