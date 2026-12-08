-- #2382: 일반 탈퇴 이메일 해시 90일 보관(탈퇴·재가입 반복 확인용). 더하기만 한다(다시 돌려도 안전).
-- 이메일 원문은 넣지 않고 해시만 남긴다. 강제 탈퇴 차단 표(sanctioned_emails)와는 섞지 않는다 — 이 표는 막는 용도가 아니다.
CREATE TABLE IF NOT EXISTS lovetree_account_delete_email_hashes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  email_hash char(64) NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_account_delete_email_hashes_lookup_idx
  ON lovetree_account_delete_email_hashes (product_id, email_hash, requested_at);
