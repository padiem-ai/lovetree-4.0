-- #1918 3번 rollback: 열을 지운다. 가입 7일 미만에서 던졌던 표는 이후 순위에 다시 센다(되돌리기 전 확인).
ALTER TABLE lovetree_community_votes DROP COLUMN IF EXISTS counted;
