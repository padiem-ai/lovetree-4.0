-- v5-tree-extras-skin-path-261220 되돌리기: skin 허용 목록에서 'path' 를 뺀 원래 제약으로 되돌린다(멱등).
-- skin='path' 인 행이 있으면 지우지 않고 오류로 멈춘다(그 행을 먼저 다른 모양으로 바꾼 뒤 다시 실행할 것).
-- 표가 없으면 아무 것도 하지 않는다. 서버 목록(server/v5-tree-extras-service.js)도 함께 되돌린다.
DO $$
DECLARE
  blocking_count bigint;
BEGIN
  IF to_regclass('public.lovetree_v5_tree_extras') IS NULL THEN
    RAISE NOTICE 'lovetree_v5_tree_extras 테이블 없음 — 건너뜀';
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.lovetree_v5_tree_extras'::regclass
       AND conname = 'lovetree_v5_tree_extras_skin_check'
       AND pg_get_constraintdef(oid) LIKE '%''path''%'
  ) THEN
    SELECT count(*) INTO blocking_count
      FROM public.lovetree_v5_tree_extras
     WHERE skin = 'path';
    IF blocking_count > 0 THEN
      RAISE EXCEPTION 'skin=path 행이 %건 있어 path 없는 CHECK로 되돌릴 수 없습니다. 그 행의 모양을 바꾼 뒤 다시 실행하세요.', blocking_count;
    END IF;
    ALTER TABLE public.lovetree_v5_tree_extras
      DROP CONSTRAINT IF EXISTS lovetree_v5_tree_extras_skin_check;
    ALTER TABLE public.lovetree_v5_tree_extras
      ADD CONSTRAINT lovetree_v5_tree_extras_skin_check CHECK (
        skin IN ('', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board',
                 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'play', 'shorts')
      );
    RAISE NOTICE 'lovetree_v5_tree_extras_skin_check: 되돌림(path 뺌)';
  END IF;
END $$;
