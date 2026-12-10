-- #2440: 나라 칸과 색인을 되돌린다. 이 칸을 읽는 코드부터 되돌린 뒤 쓴다.
DROP INDEX IF EXISTS lovetree_shares_country_idx;
ALTER TABLE lovetree_shares DROP COLUMN IF EXISTS owner_country_code;
