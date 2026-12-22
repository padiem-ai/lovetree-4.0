-- #3063 이야기책 보내기: 보낸 때의 책을 그대로 보관하는 표 하나.
-- 다시 돌려도 같다(IF NOT EXISTS). 이미 있는 표는 잠그지 않는다. 운영에는 자동으로 적용하지 않는다.
-- 책(jsonb)에는 유튜브 구간·링크·고른 한마디와 메모만 둔다. 영상 파일·그림 파일·회원 번호·이메일은 넣지 않는다.
-- hidden_at: 운영자가 내린 시각. 비어 있으면 그대로 열린다. 칸이 이미 있으면 다시 더하지 않는다.
-- 계정 탈퇴 때 subject_id 기준으로 삭제한다(server/db/account-postgres.js). 워크스페이스보다 먼저 삭제하는 목록에 있다.
--
-- 적용 전 확인:
--   SELECT to_regclass('lovetree_v5_story_books') AS story_books;
--   결과가 비어 있어야 한다.
-- 적용 뒤 확인:
--   SELECT column_name, data_type
--     FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_story_books'
--    ORDER BY ordinal_position;
--   칸은 product_id, book_id, subject_id, tree_id, book, created_at, hidden_at 이다. email 칸은 없다.
--   SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'lovetree_v5_story_books';
CREATE TABLE IF NOT EXISTS lovetree_v5_story_books (
  product_id text NOT NULL,
  book_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  book jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz,
  PRIMARY KEY (product_id, book_id),
  CONSTRAINT lovetree_v5_story_books_id_len CHECK (book_id ~ '^sb\.[A-Za-z0-9_-]{43}$'),
  CONSTRAINT lovetree_v5_story_books_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_story_books_book_shape CHECK (
    jsonb_typeof(book) = 'object' AND octet_length(book::text) <= 65536
  )
);
CREATE INDEX IF NOT EXISTS lovetree_v5_story_books_owner_idx
  ON lovetree_v5_story_books (product_id, subject_id, created_at DESC);
ALTER TABLE lovetree_v5_story_books ADD COLUMN IF NOT EXISTS hidden_at timestamptz;
COMMENT ON TABLE lovetree_v5_story_books IS
  'LoveTree 5 story books sent as a snapshot (#3063). Later edits to the source tree do not change the row. No member id or email inside book. No media files.';
