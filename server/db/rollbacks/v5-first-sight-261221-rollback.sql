-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3021 — 러브트리 5 세계 첫눈(대상 나라·반했어 시점·반응한 사람 나라 공개 동의)
-- 대상: server/db/migrations/v5-first-sight-261221.sql 이 더한 칸 셋과 표 하나.
-- 순서: 아래 문단 순서대로 psql 에서 실행한다. 화면·서버 코드를 먼저 되돌린 뒤에 쓴다.
-- 원칙: 이 마이그레이션이 더한 것만 지운다. 발견 게시물·반응의 다른 칸과 4.1 자료는 건드리지 않는다.
--   파괴적이다 — 대상 나라·반했어 시점·반응 나라 값이 사라지므로 백업 뒤에만 쓴다.

-- 문단 0. 삭제 전에 행 수를 본다(표·칸이 있을 때만 — 되돌리기 두 번 실행 안전).
DO $$
DECLARE
  n bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_discoveries' AND column_name = 'target_country') THEN
    SELECT count(*) INTO n FROM lovetree_v5_discoveries WHERE target_country <> '';
    RAISE NOTICE '대상나라있음 %', n;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_discovery_reactions' AND column_name = 'country') THEN
    SELECT count(*) INTO n FROM lovetree_v5_discovery_reactions WHERE country <> '';
    RAISE NOTICE '반응나라이음 %', n;
  END IF;
  IF to_regclass('public.lovetree_v5_country_consents') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_country_consents;
    RAISE NOTICE '나라공개동의행 %', n;
  END IF;
END $$;

-- 문단 1. 이 마이그레이션이 만든 표 하나를 지운다(색인·제약은 표와 함께 사라진다).
DROP TABLE IF EXISTS lovetree_v5_country_consents;

-- 문단 2. 발견 게시물·반응에 더한 칸 셋을 지운다(그 칸에 걸린 제약도 함께 사라진다).
ALTER TABLE lovetree_v5_discovery_reactions DROP COLUMN IF EXISTS country;
ALTER TABLE lovetree_v5_discovery_reactions DROP COLUMN IF EXISTS sec;
ALTER TABLE lovetree_v5_discoveries DROP COLUMN IF EXISTS target_country;

-- 검증: 표 하나와 새 칸 셋이 없어졌는지 — 세 질의 모두 0행이어야 한다.
SELECT 1 FROM information_schema.tables
 WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_country_consents';
SELECT 1 FROM information_schema.columns
 WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_discoveries' AND column_name = 'target_country';
SELECT 1 FROM information_schema.columns
 WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_discovery_reactions' AND column_name IN ('sec', 'country');
