-- #3135 rollback: kind 제약을 tree·moment·owner 로 되돌린다.
-- comment 행이 하나라도 남아 있으면 되돌리지 않고 멈춘다(어떤 행도 조용히 삭제하지 않는다).
-- 되돌리려면 comment 행을 먼저 백업하고 삭제한 뒤 다시 실행한다. 두 번 실행해도 같다.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM lovetree_viewer_hides WHERE kind = 'comment') THEN
    RAISE EXCEPTION 'lovetree_viewer_hides 에 comment 행이 남아 있어 되돌릴 수 없어요 — comment 행을 먼저 백업하고 삭제한 뒤 다시 실행하세요.';
  END IF;
END
$$;
ALTER TABLE lovetree_viewer_hides DROP CONSTRAINT IF EXISTS lovetree_viewer_hides_kind_check;
ALTER TABLE lovetree_viewer_hides
  ADD CONSTRAINT lovetree_viewer_hides_kind_check
  CHECK (kind IN ('tree','moment','owner'));
