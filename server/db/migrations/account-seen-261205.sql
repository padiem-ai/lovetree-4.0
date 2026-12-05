-- #2166: 인증된 요청에서 확인한 계정과 처음·마지막 시각을 기록한다.
CREATE TABLE IF NOT EXISTS lovetree_account_seen (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  PRIMARY KEY (product_id, subject_id),
  CHECK (last_seen_at >= first_seen_at)
);

CREATE INDEX IF NOT EXISTS lovetree_account_seen_first_idx
  ON lovetree_account_seen (product_id, first_seen_at DESC, subject_id);
