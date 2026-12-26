-- 되돌리기 문서(수동 실행. 자동 적용되지 않는다).
-- PR: #3063 — 이야기책 사본 표 lovetree_v5_story_books.
-- 대상: server/db/migrations/v5-story-books-261223.sql
-- 순서: 화면과 서버 코드를 먼저 되돌린 뒤에 이 파일을 실행한다.
-- 이 마이그레이션이 만든 표만 삭제한다. 다른 표는 건드리지 않는다.
-- 보관한 글이 사라지므로 백업 뒤에만 쓴다.

-- 삭제 전에 행 수를 본다(표가 있을 때만 — 되돌리기 두 번 실행 안전).
DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.lovetree_v5_story_books') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_story_books; RAISE NOTICE 'story_books %', n;
  END IF;
END $$;

DROP TABLE IF EXISTS lovetree_v5_story_books;

-- 확인: 0행이어야 한다.
SELECT 1 FROM information_schema.tables
 WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_story_books';
