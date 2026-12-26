-- 표가 있을 때만 세므로 되돌리기를 두 번 돌려도 안전하다.
DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.lovetree_notices') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_notices; RAISE NOTICE 'notices %', n;
  END IF;
  IF to_regclass('public.lovetree_notice_receipts') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_notice_receipts; RAISE NOTICE 'receipts %', n;
  END IF;
  IF to_regclass('public.lovetree_notice_audit') IS NOT NULL THEN
    SELECT count(*) INTO n FROM lovetree_notice_audit; RAISE NOTICE 'audit %', n;
  END IF;
END $$;
DROP TABLE IF EXISTS lovetree_notice_receipts;
DROP TABLE IF EXISTS lovetree_notice_audit;
DROP TABLE IF EXISTS lovetree_notices;
SELECT 1 FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name IN ('lovetree_notices','lovetree_notice_receipts','lovetree_notice_audit');
