-- v5-tree-extras-skin-scenes-261222 되돌리기: skin 허용 목록에서 'blossom'·'starry' 를 뺀 제약(path 까지 있는 목록)으로 되돌린다(멱등).
-- skin='blossom' 이나 'starry' 인 행이 있으면 지우지 않고 오류로 멈춘다(그 행을 먼저 다른 모양으로 바꾼 뒤 다시 실행할 것).
-- 표가 없으면 아무 것도 하지 않는다. 서버 목록(server/v5-tree-extras-service.js)과 public/v5/server-api.js 의 SKIN_OK 도 함께 되돌린다.
DO $$
DECLARE
  def text;
  blocking_count bigint;
BEGIN
  IF to_regclass('lovetree_v5_tree_extras') IS NULL THEN
    RAISE NOTICE 'lovetree_v5_tree_extras 테이블 없음 — 건너뜀';
    RETURN;
  END IF;

  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
   WHERE conrelid = 'lovetree_v5_tree_extras'::regclass
     AND conname = 'lovetree_v5_tree_extras_skin_check';

  IF coalesce(def, '') LIKE '%blossom%' OR coalesce(def, '') LIKE '%starry%' THEN
    SELECT count(*) INTO blocking_count
      FROM lovetree_v5_tree_extras
     WHERE skin IN ('blossom', 'starry');
    IF blocking_count > 0 THEN
      RAISE EXCEPTION 'skin=blossom/starry 행이 %건 있어 두 모양 없는 CHECK로 되돌릴 수 없습니다. 그 행의 모양을 바꾼 뒤 다시 실행하세요.', blocking_count;
    END IF;
    ALTER TABLE lovetree_v5_tree_extras
      DROP CONSTRAINT IF EXISTS lovetree_v5_tree_extras_skin_check;
    ALTER TABLE lovetree_v5_tree_extras
      ADD CONSTRAINT lovetree_v5_tree_extras_skin_check CHECK (
        skin IN ('', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board',
                 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path', 'play', 'shorts')
      );
    RAISE NOTICE 'lovetree_v5_tree_extras_skin_check: 되돌림(blossom·starry 뺌)';
  END IF;
END $$;
