-- 댓글 삭제자의 역할만 기록한다. 기존 행은 NULL로 그대로 둔다.
-- 재실행해도 같은 열을 다시 만들지 않는다.
ALTER TABLE lovetree_community_comments
  ADD COLUMN IF NOT EXISTS deleted_by_role text
  CHECK (deleted_by_role IN ('author', 'tree_owner'));
