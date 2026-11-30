SELECT count(*) AS notices FROM lovetree_notices;
SELECT count(*) AS receipts FROM lovetree_notice_receipts;
SELECT count(*) AS audit FROM lovetree_notice_audit;
DROP TABLE IF EXISTS lovetree_notice_receipts;
DROP TABLE IF EXISTS lovetree_notice_audit;
DROP TABLE IF EXISTS lovetree_notices;
SELECT 1 FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name IN ('lovetree_notices','lovetree_notice_receipts','lovetree_notice_audit');
