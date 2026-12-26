-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3021 — 러브트리 5 취향 월드컵 작품(표 둘)
-- 대상: server/db/migrations/v5-cups-261221.sql 이 만든 lovetree_v5_cups · lovetree_v5_cup_plays.
-- 순서: 아래 문단 순서대로 psql 에서 실행한다. 화면·서버 코드를 먼저 되돌린 뒤에 쓴다.
-- 원칙: 이 마이그레이션이 만든 표 둘만 지운다. 다른 표·4.1 자료는 건드리지 않는다.
--   파괴적이다 — 만든 월드컵과 참여 기록이 사라지므로 백업 뒤에만 쓴다.

-- 문단 0. 삭제 전에 행 수를 본다(표가 있을 때만 — 되돌리기 두 번 실행 안전).
DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.lovetree_v5_cups') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_cups; RAISE NOTICE '월드컵행 %', n;
  END IF;
  IF to_regclass('public.lovetree_v5_cup_plays') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_cup_plays; RAISE NOTICE '참여기록행 %', n;
  END IF;
END $$;

-- 문단 1. 참여 기록을 먼저 지우고, 이 마이그레이션이 만든 월드컵 표를 지운다(색인·제약은 표와 함께 사라진다).
DROP TABLE IF EXISTS lovetree_v5_cup_plays;
DROP TABLE IF EXISTS lovetree_v5_cups;

-- 검증: 표 둘이 없어졌는지 — 두 질의 모두 0행이어야 한다.
SELECT 1 FROM information_schema.tables
 WHERE table_schema = current_schema() AND table_name IN ('lovetree_v5_cups', 'lovetree_v5_cup_plays');
