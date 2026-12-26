-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3000 묶음 D — 러브트리 5 사람 모으기·빠졌다 표
-- 대상: server/db/migrations/v5-people-261220.sql 이 만든 표 둘(lovetree_v5_collects, lovetree_v5_falls).
-- 순서: 아래 문단 순서대로 psql 에서 실행한다. 화면·서버 코드를 먼저 되돌린 뒤에 쓴다.
-- 원칙: 이 마이그레이션이 만든 표만 삭제한다. 색인·제약은 표와 함께 사라지므로 이름을 따로 다룰 일이 없다.
--   파괴적이다 — 모으기·빠졌다 자료가 사라지므로 백업 뒤에만 쓴다.
--   원본 워크스페이스(lovetree_workspaces)·팔로우 표(lovetree_community_follows)·4.1 자료는 건드리지 않는다.

-- 문단 0. 삭제 전에 행 수를 본다(표가 있을 때만 — 되돌리기를 두 번 돌려도 안전하다).
DO $$
DECLARE
  a bigint;
  b bigint;
BEGIN
  IF to_regclass('public.lovetree_v5_collects') IS NOT NULL THEN
    SELECT count(*) INTO a FROM lovetree_v5_collects;
    RAISE NOTICE 'lovetree_v5_collects 행 %', a;
  END IF;
  IF to_regclass('public.lovetree_v5_falls') IS NOT NULL THEN
    SELECT count(*) INTO b FROM lovetree_v5_falls;
    RAISE NOTICE 'lovetree_v5_falls 행 %', b;
  END IF;
END $$;

-- 문단 1. 표를 삭제한다.
DROP TABLE IF EXISTS lovetree_v5_collects;
DROP TABLE IF EXISTS lovetree_v5_falls;

-- 검증: 표가 없어졌는지 — 이 질의는 0행이어야 한다.
SELECT table_name FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name IN ('lovetree_v5_collects', 'lovetree_v5_falls');
