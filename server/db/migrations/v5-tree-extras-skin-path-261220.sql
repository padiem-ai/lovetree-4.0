-- #3000 묶음 C: 러브트리 5 트리 전용 값 표(lovetree_v5_tree_extras)의 skin 허용 목록에 'path'(길 보기)를 더한다(멱등).
-- Add only: 제약 하나만 바꾼다. 두 번 적용해도 같고, 이미 'path' 가 들어 있는 표는 건드리지 않는다. 기존 행은 그대로 둔다.
-- 바뀌는 것: lovetree_v5_tree_extras_skin_check CHECK (skin IN (... 'wall', 'play', 'shorts') -> (... 'wall', 'path', 'play', 'shorts')
-- 표가 아직 없으면(이 마이그레이션 전 상태) 아무 것도 하지 않고 지나간다.
-- 운영 DB 적용은 대표 승인 뒤 별도로 한다.
DO $$
BEGIN
  -- 표 이름은 search_path 로 찾는다(운영은 public, 시험은 임시 스키마에서 돈다).
  IF to_regclass('lovetree_v5_tree_extras') IS NULL THEN
    RAISE NOTICE 'lovetree_v5_tree_extras 테이블 없음 — 건너뜀';
    RETURN;
  END IF;

  -- 이미 'path' 가 들어 있는지: 제약 정의 글(따옴표 모양이 PostgreSQL 판마다 달라도 걸리게 낱말로 본다).
  -- 제약이 아예 없으면(손으로 지운 표) 이 기회에 만든다.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'lovetree_v5_tree_extras'::regclass
       AND conname = 'lovetree_v5_tree_extras_skin_check'
       AND pg_get_constraintdef(oid) LIKE '%path%'
  ) THEN
    ALTER TABLE lovetree_v5_tree_extras
      DROP CONSTRAINT IF EXISTS lovetree_v5_tree_extras_skin_check;
    ALTER TABLE lovetree_v5_tree_extras
      ADD CONSTRAINT lovetree_v5_tree_extras_skin_check CHECK (
        skin IN ('', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board',
                 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path', 'play', 'shorts')
      );
    RAISE NOTICE 'lovetree_v5_tree_extras_skin_check: path 허용으로 넓힘';
  END IF;
END $$;
