-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3000 묶음 E·F — 러브트리 5 놀이 표 확장·놀이 수·2인 방·축하 공유 상태
-- 대상: server/db/migrations/v5-plays-share-v2-261220.sql 이 더한 표 셋과 lovetree_v5_plays 의 새 칸 여덟.
-- 순서: 아래 문단 순서대로 psql 에서 실행한다. 화면·서버 코드를 먼저 되돌린 뒤에 쓴다.
-- 원칙: 이 마이그레이션이 더한 것만 지운다. lovetree_v5_plays 의 기존 칸·기존 줄과 4.1 자료는 건드리지 않는다.
--   파괴적이다 — 놀이 수·방·공유 상태와 새 놀이 칸 값이 사라지므로 백업 뒤에만 쓴다.

-- 문단 0. 삭제 전에 행 수를 본다(표가 있을 때만 — 되돌리기 두 번 실행 안전).
DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.lovetree_v5_play_counts') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_play_counts; RAISE NOTICE '놀이수행 %', n;
  END IF;
  IF to_regclass('public.lovetree_v5_rooms') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_rooms; RAISE NOTICE '방행 %', n;
  END IF;
  IF to_regclass('public.lovetree_v5_share_state') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_v5_share_state; RAISE NOTICE '공유상태행 %', n;
  END IF;
END $$;

-- 문단 1. 이 마이그레이션이 만든 표 셋을 지운다(색인·제약은 표와 함께 사라진다).
DROP TABLE IF EXISTS lovetree_v5_share_state;
DROP TABLE IF EXISTS lovetree_v5_rooms;
DROP TABLE IF EXISTS lovetree_v5_play_counts;

-- 문단 2. lovetree_v5_plays 에 더한 칸 여덟을 지운다(그 칸에 걸린 제약도 함께 사라진다).
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS made;
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS genre;
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS who;
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS say;
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS data;
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS versus;
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS source_share_id;
ALTER TABLE lovetree_v5_plays DROP COLUMN IF EXISTS source_kind;

-- 검증: 표 셋과 새 칸 여덟이 없어졌는지 — 두 질의 모두 0행이어야 한다.
SELECT 1 FROM information_schema.tables
 WHERE table_schema = current_schema()
   AND table_name IN ('lovetree_v5_play_counts', 'lovetree_v5_rooms', 'lovetree_v5_share_state');
SELECT 1 FROM information_schema.columns
 WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_plays'
   AND column_name IN ('made', 'genre', 'who', 'say', 'data', 'versus', 'source_share_id', 'source_kind');
