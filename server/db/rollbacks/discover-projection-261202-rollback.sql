-- 조회는 완료 표시와 표가 사라지면 기존 방식으로 돌아간다.
DROP TABLE IF EXISTS lovetree_discover_ready;
DROP TABLE IF EXISTS lovetree_discover_week_rank;
DROP TABLE IF EXISTS lovetree_discover_projection;
DROP INDEX IF EXISTS lovetree_discover_share_pick_idx;
-- pg_trgm은 다른 색인도 쓸 수 있어 유지한다.
