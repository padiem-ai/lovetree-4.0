-- #2440: 공유 행에 주인 나라(ISO 앞두 자리 소문자)를 둔다. 둘러보기 지역 고르기(region=mine) 전용이며 공개 응답에는 넣지 않는다.
-- 기존 행은 NULL 그대로 둔다(미설정). 값 형식(^[a-z]{2}$)은 앱층에서 검증한다.
ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS owner_country_code text;
CREATE INDEX IF NOT EXISTS lovetree_shares_country_idx
  ON lovetree_shares (product_id, owner_country_code) WHERE status = 'active';
