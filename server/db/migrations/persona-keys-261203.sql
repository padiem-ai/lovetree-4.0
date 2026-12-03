-- #2010: AI 고객 페르소나 키 로그인. Add only: 표 셋을 더한다(기존 표·행은 바꾸지 않는다).
-- 키 원문은 어디에도 저장하지 않는다 — 해시(SHA-256)와 구분용 앞 글자만 둔다. 세션 토큰도 해시만 둔다.
-- 키에는 만료가 없다. 끊으면 revoked_at 이 찍히고, 그 키로 만든 세션은 다음 요청부터 거절된다.
CREATE TABLE IF NOT EXISTS lovetree_persona_keys (
  key_id text PRIMARY KEY CHECK (key_id ~ '^pk_[0-9a-f]{16}$'),
  product_id text NOT NULL,
  subject_id text NOT NULL,
  key_hash char(64) NOT NULL UNIQUE CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  key_prefix text NOT NULL CHECK (length(key_prefix) BETWEEN 4 AND 16),
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_by text,
  revoked_at timestamptz,
  last_used_at timestamptz
);
CREATE INDEX IF NOT EXISTS lovetree_persona_keys_account_idx
  ON lovetree_persona_keys (product_id, subject_id);

-- 키로 받은 로그인 세션. 어느 키로 들어왔는지(key_id)를 남긴다. 만료는 일반 회원 로그인 유지 기간과 같다.
CREATE TABLE IF NOT EXISTS lovetree_persona_sessions (
  session_hash char(64) PRIMARY KEY CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  product_id text NOT NULL,
  subject_id text NOT NULL,
  key_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS lovetree_persona_sessions_key_idx
  ON lovetree_persona_sessions (key_id);
CREATE INDEX IF NOT EXISTS lovetree_persona_sessions_expiry_idx
  ON lovetree_persona_sessions (expires_at);

-- 키 로그인 기록: 언제, 어느 키, 어느 계정, 성공·실패. 보낸 곳은 IP 원문이 아니라 해시만 둔다.
-- 틀린 키 반복 막기가 이 표의 최근 실패를 센다. 90일 자동 삭제 대상(access-log-retention-postgres.js).
CREATE TABLE IF NOT EXISTS lovetree_persona_key_logins (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  key_id text,
  subject_id text,
  outcome text NOT NULL CHECK (outcome IN ('success', 'failure')),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 40),
  source_hash text NOT NULL CHECK (length(source_hash) BETWEEN 1 AND 64),
  logged_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_persona_key_logins_failure_idx
  ON lovetree_persona_key_logins (product_id, source_hash, logged_at DESC) WHERE outcome = 'failure';
CREATE INDEX IF NOT EXISTS lovetree_persona_key_logins_retention_idx
  ON lovetree_persona_key_logins (logged_at, id);
