-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3376 — 댓글의 초를 글과 따로 두기
-- 대상: server/db/migrations/community-comment-sec-261227.sql 을 적용한 DB를 적용 전 모양으로 되돌린다.
-- 원칙: 이 migration 은 칸 하나만 덧붙인다 — 되돌리면 새 댓글의 초는 사라지고 댓글 행은 그대로 남는다.
-- 되돌리기 전에 초가 있는 댓글 수를 확인하고 필요하면 백업한다. 두 번 실행해도 안전하다.

-- 문단 0. 지금 초가 있는 댓글이 몇 행인지 먼저 본다(칸이 있을 때만).
DO $$
DECLARE
  n bigint;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'lovetree_community_comments'
       AND column_name = 'sec'
  ) THEN
    SELECT count(*) INTO n FROM lovetree_community_comments WHERE sec IS NOT NULL;
    RAISE NOTICE '초가 있는 댓글행 %', n;
  END IF;
END $$;

-- 문단 1. 검사 제약을 지운다.
ALTER TABLE lovetree_community_comments DROP CONSTRAINT IF EXISTS lovetree_community_comments_sec_check;

-- 문단 2. 칸을 지운다(댓글 행은 그대로 남는다 — 행을 지우지 않는다).
ALTER TABLE lovetree_community_comments DROP COLUMN IF EXISTS sec;

-- 검증: 칸이 없어졌는지 확인(0행이면 되돌리기가 끝난 것이다).
SELECT column_name FROM information_schema.columns
 WHERE table_name = 'lovetree_community_comments' AND column_name = 'sec';
