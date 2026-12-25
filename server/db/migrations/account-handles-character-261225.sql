-- #3213: 회원이 고른 캐릭터(리모네 친구 일곱 가운데 하나)를 계정의 공개 아이디 줄에 새 칸으로 둔다. 대표 승인 12-25.
-- 더하기만 한다: 있던 줄은 NULL(아직 고르지 않음) 그대로이고 다른 칸은 건드리지 않는다. 다시 돌려도 안전하다.
-- 탈퇴하면 공개 아이디 줄과 함께 삭제된다(계정 삭제 목록에 이미 있는 표다).
ALTER TABLE lovetree_account_handles ADD COLUMN IF NOT EXISTS character_id text;
ALTER TABLE lovetree_account_handles DROP CONSTRAINT IF EXISTS lovetree_account_handles_character_check;
ALTER TABLE lovetree_account_handles ADD CONSTRAINT lovetree_account_handles_character_check
  CHECK (character_id IS NULL OR character_id IN ('wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind'));
