-- 되돌리기 문서(수동 실행 — 자동 적용되지 않는다).
-- PR: #3213 — 회원이 고른 캐릭터(칸 하나)
-- 대상: server/db/migrations/account-handles-character-261225.sql 이 더한 lovetree_account_handles.character_id.
-- 순서: 화면·서버 코드를 먼저 되돌린 뒤 아래 문단 순서대로 psql 에서 실행한다.
-- 원칙: 이 마이그레이션이 더한 칸 하나와 그 제약만 없앤다. 공개 아이디와 다른 칸은 건드리지 않는다.
--   파괴적이다 — 회원이 고른 캐릭터가 사라지므로 백업 뒤에만 쓴다.

-- 문단 0. 없애기 전에 고른 회원 수를 본다(character_id 칸이 있을 때만 — 두 번 실행 안전).
DO $$
DECLARE
  n bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'lovetree_account_handles' AND column_name = 'character_id') THEN
    SELECT count(*) INTO n FROM lovetree_account_handles WHERE character_id IS NOT NULL;
    RAISE NOTICE '캐릭터를_고른_회원 %', n;
  END IF;
END $$;

-- 문단 1. 제약과 칸을 없앤다.
ALTER TABLE lovetree_account_handles DROP CONSTRAINT IF EXISTS lovetree_account_handles_character_check;
ALTER TABLE lovetree_account_handles DROP COLUMN IF EXISTS character_id;

-- 검증: 칸이 없어졌는지 — 0행이어야 한다.
SELECT 1 FROM information_schema.columns
 WHERE table_schema = current_schema() AND table_name = 'lovetree_account_handles' AND column_name = 'character_id';
