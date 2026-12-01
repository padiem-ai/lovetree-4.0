-- 적용 DB 마이그레이션(이 파일만 단독 적용은 하지 않는다).
-- PR: #1846 2단계 — 댓글에 답글(한 단계)
-- 적용 순서: 기존 적용 DB에서 이 파일을 psql로 1회 실행 또는 scripts/apply-schema.mjs --apply 로 확인
-- 내용: 댓글 표(lovetree_community_comments)에 부모 댓글 칸(parent_id)을 덧붙인다.
--   · NULL 허용 — 비어 있으면 지금까지처럼 일반 댓글이다. 기존 행은 전부 NULL 이라 모양이 바뀌지 않는다.
--   · 같은 표의 (product_id, comment_id)를 가리킨다. 운영 코드의 댓글 지우기는 행을 남기는 soft delete
--     (status='deleted')라서 참조가 끊기지 않는다 — ON DELETE 동작은 두지 않는다(행을 실제로 지우는 길이 생기면
--     다른 마이그레이션으로 정한다).
--   · 부모 댓글로 답글을 찾는 색인을 둔다(부분 색인 — 일반 댓글 행은 색인에 들지 않는다).
--   · 답글은 한 단계만이다. 그 규칙은 서버(server/comment-reply.js)가 지키고, 표에는 자기 자신을
--     부모로 두지 못하게 하는 검사만 둔다.
-- 주의: PostgreSQL에는 ALTER TABLE IF NOT EXISTS 문법이 없다 — 테이블 존재는 to_regclass() 로 먼저 본다.

-- 1) 부모 댓글 칸 덧붙이기(기존 행은 NULL)
DO $$
BEGIN
  IF to_regclass('public.lovetree_community_comments') IS NULL THEN
    RAISE NOTICE 'lovetree_community_comments 테이블 없음 — 건너뜀';
    RETURN;
  END IF;
  ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS parent_id text;
  RAISE NOTICE 'lovetree_community_comments: parent_id 덧붙이기 완료';
END
$$;

-- 2) 부모 참조(같은 표의 id) + 자기 자신 금지 검사
DO $$
BEGIN
  IF to_regclass('public.lovetree_community_comments') IS NULL THEN
    RETURN;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND conname = 'lovetree_community_comments_parent_fkey'
  ) THEN
    ALTER TABLE lovetree_community_comments
      ADD CONSTRAINT lovetree_community_comments_parent_fkey
      FOREIGN KEY (product_id, parent_id) REFERENCES lovetree_community_comments (product_id, comment_id);
    RAISE NOTICE 'lovetree_community_comments: parent_id 부모 참조 추가';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND conname = 'lovetree_community_comments_parent_self_check'
  ) THEN
    ALTER TABLE lovetree_community_comments
      ADD CONSTRAINT lovetree_community_comments_parent_self_check
      CHECK (parent_id IS NULL OR parent_id <> comment_id);
    RAISE NOTICE 'lovetree_community_comments: 자기 자신을 부모로 두지 못하게 하는 검사 추가';
  END IF;
END
$$;

-- 3) 부모 댓글로 답글을 찾는 색인
CREATE INDEX IF NOT EXISTS lovetree_community_comments_parent_idx
  ON lovetree_community_comments (product_id, parent_id) WHERE parent_id IS NOT NULL;

-- 검증: 전체 댓글 중 답글이 몇 행인지(적용 전에는 parent_id 칸이 없어 이 문장이 실패한다)
SELECT count(*) AS 전체댓글, count(*) FILTER (WHERE parent_id IS NOT NULL) AS 답글
  FROM lovetree_community_comments;
