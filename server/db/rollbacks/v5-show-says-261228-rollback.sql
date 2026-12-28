-- 되돌리기 문서(수동 실행. 자동 적용되지 않는다).
-- #3376 — 공연 속마음 표와 그 공감 표.
-- 대상: server/db/migrations/v5-show-says-261228.sql
-- 순서: 서버 코드는 표가 없어도 돈다(그 기능만 꺼짐으로 답한다). 이 파일은 언제든 실행할 수 있다.
-- 이 마이그레이션이 만든 표만 삭제한다. 다른 표는 건드리지 않는다.
-- 회원이 남긴 것이 사라지므로 백업 뒤에만 쓴다.

-- 삭제 전에 행 수를 본다(표가 있을 때만. 두 번 실행해도 안전).
DO $$
DECLARE
  t text;
  n bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['lovetree_v5_show_say_hearts', 'lovetree_v5_show_says'] LOOP
    IF to_regclass(t) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM %I', t) INTO n; RAISE NOTICE '% %', t, n;
    END IF;
  END LOOP;
END $$;

DROP TABLE IF EXISTS lovetree_v5_show_say_hearts;
DROP TABLE IF EXISTS lovetree_v5_show_says;

-- 확인: 0행이어야 한다.
SELECT table_name FROM information_schema.tables
 WHERE table_schema = current_schema() AND table_name IN ('lovetree_v5_show_say_hearts', 'lovetree_v5_show_says');
