-- 새 자료가 있으면 되돌리지 않는다. 별도 승인 없이 자료를 삭제하지 않는다.
BEGIN;
DO $$
BEGIN
  IF to_regclass('lovetree_v5_tips') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM lovetree_v5_tips) THEN RAISE EXCEPTION '제보 자료가 남아 있습니다'; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM lovetree_v5_show_asks WHERE kind IN ('cover','play')) THEN RAISE EXCEPTION '새 신청 자료가 남아 있습니다'; END IF;
END $$;
DROP TABLE IF EXISTS lovetree_v5_tips;
ALTER TABLE lovetree_v5_show_asks DROP CONSTRAINT IF EXISTS lovetree_v5_show_asks_kind_check;
ALTER TABLE lovetree_v5_show_asks ADD CONSTRAINT lovetree_v5_show_asks_kind_check CHECK (kind IN ('open','sync'));
COMMIT;
