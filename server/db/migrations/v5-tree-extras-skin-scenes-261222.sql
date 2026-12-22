-- #3063 러브트리 5.1: 트리 전용 값 표(lovetree_v5_tree_extras)의 skin 허용 목록에 'blossom'(벚꽃)·'starry'(별밤)를 더한다(멱등).
-- Add only: 제약 하나만 바꾼다. 두 번 적용해도 같고, 두 값이 모두 들어 있는 표는 건드리지 않는다(하나만 있으면 다시 만든다). 기존 행은 그대로 둔다.
-- 바뀌는 것: lovetree_v5_tree_extras_skin_check CHECK (skin IN (... 'path', 'play', 'shorts')) -> (... 'path', 'play', 'shorts', 'blossom', 'starry')
-- 앞선 마이그레이션 v5-tree-extras-skin-path-261220 의 'path' 도 함께 넣는다(그 마이그레이션을 건너뛴 표도 맞춰진다).
-- 표가 아직 없으면(이 마이그레이션 전 상태) 아무 것도 하지 않고 지나간다.
-- 운영 DB 적용은 승인 뒤 별도로 한다.
DO $$
DECLARE
  def text;
BEGIN
  -- 표 이름은 search_path 로 찾는다(운영은 public, 시험은 임시 스키마에서 돈다).
  IF to_regclass('lovetree_v5_tree_extras') IS NULL THEN
    RAISE NOTICE 'lovetree_v5_tree_extras 테이블 없음 — 건너뜀';
    RETURN;
  END IF;

  -- 지금 제약 정의 글(따옴표 모양이 PostgreSQL 판마다 달라도 걸리게 낱말로 본다). 제약이 없으면 빈 글.
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
   WHERE conrelid = 'lovetree_v5_tree_extras'::regclass
     AND conname = 'lovetree_v5_tree_extras_skin_check';

  -- 두 값이 모두 있을 때만 이미 적용된 것으로 본다. 하나만 있거나 제약이 아예 없으면(손으로 지운 표) 다시 만든다.
  IF coalesce(def, '') NOT LIKE '%blossom%' OR coalesce(def, '') NOT LIKE '%starry%' THEN
    ALTER TABLE lovetree_v5_tree_extras
      DROP CONSTRAINT IF EXISTS lovetree_v5_tree_extras_skin_check;
    ALTER TABLE lovetree_v5_tree_extras
      ADD CONSTRAINT lovetree_v5_tree_extras_skin_check CHECK (
        skin IN ('', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board',
                 'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path', 'play', 'shorts',
                 'blossom', 'starry')
      );
    RAISE NOTICE 'lovetree_v5_tree_extras_skin_check: blossom·starry 허용으로 넓힘';
  END IF;
END $$;
