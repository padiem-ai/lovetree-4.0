-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3000 묶음 C — 러브트리 5 트리 전용 값 표
-- 대상: server/db/migrations/v5-tree-extras-261220.sql 이 만든 표 하나(lovetree_v5_tree_extras).
-- 순서: 아래 문단 순서대로 psql 에서 실행한다. 화면·서버 코드를 먼저 되돌린 뒤에 쓴다.
-- 원칙: 이 마이그레이션이 만든 표만 삭제한다. 색인·제약은 표와 함께 사라지므로 이름을 따로 다룰 일이 없다.
--   파괴적이다 — 트리 전용 값이 사라지므로 백업 뒤에만 쓴다.
--   원본 워크스페이스(lovetree_workspaces)와 4.1 자료는 건드리지 않는다.

-- 문단 0. 삭제 전에 행 수를 본다(표가 있을 때만 — 되돌리기 두 번 실행 안전).
DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.lovetree_v5_tree_extras') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_tree_extras; RAISE NOTICE '트리전용값행 %', n;
  END IF;
END $$;

-- 문단 1. 표를 삭제한다.
DROP TABLE IF EXISTS lovetree_v5_tree_extras;

-- 검증: 표가 없어졌는지 — 이 질의는 0행이어야 한다.
SELECT 1 FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name = 'lovetree_v5_tree_extras';
