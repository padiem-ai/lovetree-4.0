-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #1846 2단계 — 댓글에 답글(한 단계)
-- 대상: server/db/migrations/community-comment-replies-261201.sql 을 적용한 DB를 적용 전 모양으로 되돌린다.
-- 원칙: 이 migration 은 칸만 덧붙인다 — 되돌리면 답글 행은 지워지지 않고 지금까지처럼 일반 댓글로 남는다.
--   화면에서는 답글이 부모와 묶이지 않고 한 줄로 풀린다. 되돌리기 전에 답글 수를 확인하고 필요하면 백업한다.

-- 문단 0. 지금 답글이 몇 행인지 먼저 본다(parent_id 칸이 있을 때만 — 되돌리기를 두 번 돌려도 안전하다).
DO $$
DECLARE
  n bigint;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'lovetree_community_comments'
       AND column_name = 'parent_id'
  ) THEN
    SELECT count(*) INTO n FROM lovetree_community_comments WHERE parent_id IS NOT NULL;
    RAISE NOTICE '답글행 %', n;
  END IF;
END $$;

-- 문단 1. 답글 색인을 지운다.
DROP INDEX IF EXISTS lovetree_community_comments_parent_idx;

-- 문단 2. 검사·참조 제약을 지운다.
ALTER TABLE lovetree_community_comments DROP CONSTRAINT IF EXISTS lovetree_community_comments_parent_self_check;
ALTER TABLE lovetree_community_comments DROP CONSTRAINT IF EXISTS lovetree_community_comments_parent_fkey;

-- 문단 3. 칸을 지운다(답글 행은 일반 댓글로 남는다 — 행을 지우지 않는다).
ALTER TABLE lovetree_community_comments DROP COLUMN IF EXISTS parent_id;

-- 검증: 칸이 없어졌는지 확인(0행이면 되돌리기가 끝난 것이다).
SELECT column_name FROM information_schema.columns
 WHERE table_name = 'lovetree_community_comments' AND column_name = 'parent_id';
