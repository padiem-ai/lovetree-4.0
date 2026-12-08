-- #2382: 일반 탈퇴 30일 복구 기간. 더하기만 한다(다시 돌려도 안전).
-- 대기 행은 자료를 지우지 않고 숨기는 동안만 남는다. 30일이 지나면 기존 삭제 경로가 지운다.
CREATE TABLE IF NOT EXISTS lovetree_account_delete_pending (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  subject_hash char(64) NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_hash)
);
CREATE INDEX IF NOT EXISTS lovetree_account_delete_pending_requested_idx
  ON lovetree_account_delete_pending (product_id, requested_at, subject_hash);
