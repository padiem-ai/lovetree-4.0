-- #3063: 방식 칸과 영상만 부분 유일 색인을 되돌린다.
-- 자동 행 색인(lovetree_shares_auto_unique_idx)은 남긴다.
-- 이 칸을 읽는 코드를 되돌린 뒤 쓴다.
DROP INDEX IF EXISTS lovetree_shares_video_active_idx;
ALTER TABLE lovetree_shares DROP CONSTRAINT IF EXISTS lovetree_shares_mode_check;
ALTER TABLE lovetree_shares DROP COLUMN IF EXISTS mode;
