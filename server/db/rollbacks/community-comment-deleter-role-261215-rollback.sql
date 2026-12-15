-- 서버 코드를 이전 버전으로 되돌린 뒤 수동 실행한다.
-- 이 열의 삭제자 역할 기록은 사라진다. 백업을 먼저 확인한다.
ALTER TABLE lovetree_community_comments DROP COLUMN IF EXISTS deleted_by_role;
