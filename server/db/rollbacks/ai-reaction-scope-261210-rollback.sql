-- #2249 rollback: destructive — 회원이 고른 받는 범위(scope)가 사라지고 모두 받기(all)로 돌아간다. receive_ai 는 그대로 둔다. 백업 뒤에만 쓴다.
ALTER TABLE lovetree_ai_reaction_prefs DROP COLUMN IF EXISTS scope;
