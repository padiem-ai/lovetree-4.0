-- #2372: 둘러보기 소개 최소 순간 수를 3개에서 2개로 내린다(2026-12-10 대표 결정).
-- 부분 인덱스의 술어만 다시 만든다 — 행 데이터는 바꾸지 않는다. 재실행해도 안전하다.
DROP INDEX IF EXISTS lovetree_discover_share_pick_idx;
CREATE INDEX lovetree_discover_share_pick_idx
  ON lovetree_shares (product_id, subject_id, tree_id, created_at DESC, share_id DESC)
  WHERE status='active' AND moment_count>=2;
