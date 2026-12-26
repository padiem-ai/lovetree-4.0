-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3021 — 러브트리 5 놀이 작품 공개 범위 + 발견 게시물·반응
-- 대상: server/db/migrations/v5-discovery-261221.sql 이 더한 표 둘과 lovetree_v5_plays.visibility 칸 하나.
-- 순서: 아래 문단 순서대로 psql 에서 실행한다. 화면·서버 코드를 먼저 되돌린 뒤에 쓴다.
-- 원칙: 이 마이그레이션이 더한 것만 지운다. lovetree_v5_plays 의 다른 칸·기존 줄과 4.1 자료는 건드리지 않는다.
--   파괴적이다 — 발견 게시물·반응과 고른 공개 범위 값이 사라지므로 백업 뒤에만 쓴다.

-- 문단 0. 삭제 전에 행 수를 본다(표가 있을 때만 — 되돌리기 두 번 실행 안전).
DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.lovetree_v5_discoveries') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_discoveries; RAISE NOTICE '발견게시물행 %', n;
  END IF;
  IF to_regclass('public.lovetree_v5_discovery_reactions') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_discovery_reactions; RAISE NOTICE '발견반응행 %', n;
  END IF;
END $$;

-- 문단 1. 이 마이그레이션이 만든 표 둘을 지운다(색인·제약은 표와 함께 사라진다).
DROP TABLE IF EXISTS lovetree_v5_discovery_reactions;
DROP TABLE IF EXISTS lovetree_v5_discoveries;

-- 문단 2. lovetree_v5_plays 에 더한 칸 하나를 지운다(그 칸에 걸린 제약도 함께 사라진다).
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS visibility;

-- 검증: 표 둘과 새 칸 하나가 없어졌는지 — 두 질의 모두 0행이어야 한다.
SELECT 1 FROM information_schema.tables
 WHERE table_schema = current_schema()
   AND table_name IN ('lovetree_v5_discoveries', 'lovetree_v5_discovery_reactions');
SELECT 1 FROM information_schema.columns
 WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_plays' AND column_name = 'visibility';
