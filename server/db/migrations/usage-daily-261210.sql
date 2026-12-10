-- #2407 2단계: 날짜별 사용량 합계. 개인 단위 기록은 두지 않고 합계만 쌓는다(회원 id·이메일 없음).
-- day는 한국 날짜(Asia/Seoul) 'YYYY-MM-DD'다.
CREATE TABLE IF NOT EXISTS lovetree_usage_daily (
  product_id text NOT NULL,
  day text NOT NULL CHECK (day ~ '^\d{4}-\d{2}-\d{2}$'),
  metric text NOT NULL,
  count bigint NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (product_id, day, metric)
);
