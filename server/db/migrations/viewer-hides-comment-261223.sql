-- #3135: 신고한 댓글 가림을 서버 안 보기 기록(lovetree_viewer_hides)에 남긴다(대표 승인).
-- 새 표·새 칸은 없다. kind 제약에 'comment' 만 더한다. 있던 행은 바꾸지 않는다.
-- 두 번 적용해도 같다(제약을 삭제하고 같은 이름·같은 내용으로 다시 건다).
-- 운영에는 자동으로 적용하지 않는다.
ALTER TABLE lovetree_viewer_hides DROP CONSTRAINT IF EXISTS lovetree_viewer_hides_kind_check;
ALTER TABLE lovetree_viewer_hides
  ADD CONSTRAINT lovetree_viewer_hides_kind_check
  CHECK (kind IN ('tree','moment','owner','comment'));
