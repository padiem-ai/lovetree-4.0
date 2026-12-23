-- #3063: 공유 행에 방식 칸을 더한다. 기본은 지금 방식(memo). 값은 memo 또는 video 만.
-- 기본값은 상수라 표를 새로 쓰지 않는다. 행을 고치는 UPDATE 는 없다.
-- 메모 링크 수는 막지 않는다. 영상만은 트리마다 살아 있는 링크 하나(부분 유일 색인).
-- 자동 행 색인(lovetree_shares_auto_unique_idx)은 바꾸지 않는다.
-- 두 번 적용해도 같다.
-- 서버는 칸이 있는지 처음 한 번만 보고 기억한다. 순서는 표 적용 → 서버 다시 시작.
-- 운영에는 이 파일만으로 적용하지 않는다. 적용은 따로 정한다.
--
-- 적용 앞: 이미 있는 링크의 수와 상태가 그대로인지 적는다.
-- SELECT status, count(*) AS n FROM lovetree_shares GROUP BY status ORDER BY status;
-- 적용 뒤: 같은 질의의 status 와 n 이 적용 앞과 같다.

ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'memo';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_shares_mode_check') THEN
    ALTER TABLE lovetree_shares
      ADD CONSTRAINT lovetree_shares_mode_check CHECK (mode IN ('memo', 'video'));
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS lovetree_shares_video_active_idx
  ON lovetree_shares (product_id, subject_id, tree_id)
  WHERE status = 'active' AND mode = 'video';
