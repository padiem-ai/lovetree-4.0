-- #2824 사람 중심 둘러보기 — 되돌리기 초안(migration-draft.sql 의 짝).
-- 초안이다. 적용하지 않는다. 정식 파일은 구현 PR에서 server/db/rollbacks 에 낸다.
-- 순서: 이 표를 읽는 서버·화면 코드(C·D·E단계)를 먼저 되돌린 뒤 실행한다.
-- A·B단계(사람 묶기·사람 카드)는 이 표들이 없어도 자동 대표·자동 소개로 돈다.
-- 주의: 지우면 주인이 쓴 한마디와 대표 트리 선택이 사라진다. 필요하면 지우기 전에 표를 따로 떠 둔다.

-- ── E단계 되돌리기: 사람 요약 표(다시 만들 수 있는 요약이라 지워도 잃는 자료가 없다) ──
BEGIN;
DROP INDEX IF EXISTS lovetree_people_fresh_idx;
DROP INDEX IF EXISTS lovetree_people_latest_idx;
DROP TABLE IF EXISTS lovetree_people_projection;
COMMIT;

-- ── C단계 되돌리기: 사람 프로필 ─────────────────────────────────────────────
BEGIN;
DROP TABLE IF EXISTS lovetree_people_profiles;
COMMIT;

-- (선택 칸만 되돌릴 때)
-- ALTER TABLE lovetree_people_profiles
--   DROP CONSTRAINT IF EXISTS lovetree_people_profiles_name_len,
--   DROP COLUMN IF EXISTS public_name;

-- (나중 단계의 읽음 시각만 되돌릴 때)
-- ALTER TABLE lovetree_community_follows DROP COLUMN IF EXISTS seen_at;
