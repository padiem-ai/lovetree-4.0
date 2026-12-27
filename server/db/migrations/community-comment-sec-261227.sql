-- #3376: 댓글 표(lovetree_community_comments)에 초를 두는 칸(sec)을 하나 더한다(대표 승인).
-- 초를 쓰지 않던 기존 댓글은 NULL 그대로이고, 초가 적힌 옛 댓글은 글 속 글자를 건드리지 않는다.
-- 0 이상의 유한한 수만 받는다(응용 코드가 먼저 검사하고, 표는 음수만 막는 검사를 둔다).
-- 다른 표·칸·색인은 만들지 않는다. 두 번 적용해도 같다. 운영에는 자동으로 적용하지 않는다.
DO $$
BEGIN
  IF to_regclass('public.lovetree_community_comments') IS NULL THEN
    RAISE NOTICE 'lovetree_community_comments 테이블 없음 — 건너뜀';
    RETURN;
  END IF;
  ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS sec double precision;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND conname = 'lovetree_community_comments_sec_check'
  ) THEN
    ALTER TABLE lovetree_community_comments
      ADD CONSTRAINT lovetree_community_comments_sec_check CHECK (sec IS NULL OR sec >= 0);
  END IF;
END
$$;

-- 검증: 전체 댓글 수와 초가 있는 댓글 수
SELECT count(*) AS total, count(*) FILTER (WHERE sec IS NOT NULL) AS with_sec
  FROM lovetree_community_comments;
