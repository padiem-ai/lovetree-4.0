-- #1190 되돌리기: 서식·이름은 서로 같은 표를 가리킨다(자동 이름 추측 없음).
-- 보내기 줄이 비어 있는지 먼저 확인한다(표가 있을 때만 — 되돌리기를 두 번 돌려도 안전하다).
DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.lovetree_feedback_outbox') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_feedback_outbox;
    RAISE NOTICE '남은_줄 %', n;
  END IF;
END $$;
DROP TABLE IF EXISTS lovetree_feedback_outbox;
SELECT 1 FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name = 'lovetree_feedback_outbox';

