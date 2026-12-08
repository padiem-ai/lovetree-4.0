-- #2351 2단계 rollback: destructive — 순간 신고(moment_id가 있는 행)의 대상 정보가 사라진다. 백업 뒤에만 쓴다.
DROP INDEX IF EXISTS lovetree_community_reports_moment_idx;
ALTER TABLE lovetree_community_reports DROP COLUMN IF EXISTS moment_id;
