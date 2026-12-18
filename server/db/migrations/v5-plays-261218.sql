-- #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록 표(대표 승인 12-18 16:52 — 표 lovetree_v5_plays, 보관: 안 심은 판 30일·계정당 100개).
-- Add only: 표·색인만 더한다(다시 돌려도 안전). 5 전용 표다 — 4.1 은 이 표를 읽지 않는다.
-- 실명·연락처는 넣지 않는다. 주인(subject_id)만 읽는다. 계정 삭제 때 subject_id 로 지운다(server/db/account-postgres.js ACCOUNT_USER_TABLES).
-- tree_id: 결과를 심은 워크스페이스 트리 번호. NULL = 아직 안 심음(30일 뒤 정리). client_key: 화면이 만든 한 번용 열쇠(같은 판을 두 번 보내도 한 줄).
-- turns: 차례 배열 [{at, choice?, correct?, note?, label?}] 최대 60개·8,000자.
CREATE TABLE IF NOT EXISTS lovetree_v5_plays (
  product_id text NOT NULL,
  play_id text NOT NULL,
  subject_id text NOT NULL,
  client_key text NOT NULL,
  tree_id text,
  game_id text NOT NULL,
  game_version integer NOT NULL DEFAULT 1,
  mode text NOT NULL DEFAULT '',
  result text NOT NULL,
  score integer,
  big integer,
  custom boolean NOT NULL DEFAULT false,
  turns jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, play_id),
  CONSTRAINT lovetree_v5_plays_key_len CHECK (char_length(client_key) BETWEEN 1 AND 64),
  CONSTRAINT lovetree_v5_plays_game CHECK (game_id ~ '^[a-z0-9-]{1,24}$' AND game_version BETWEEN 1 AND 999),
  CONSTRAINT lovetree_v5_plays_mode_len CHECK (char_length(mode) <= 8),
  CONSTRAINT lovetree_v5_plays_result_len CHECK (char_length(result) BETWEEN 1 AND 60),
  CONSTRAINT lovetree_v5_plays_big_range CHECK (big IS NULL OR big BETWEEN 0 AND 99),
  CONSTRAINT lovetree_v5_plays_tree_len CHECK (tree_id IS NULL OR char_length(tree_id) BETWEEN 1 AND 80),
  CONSTRAINT lovetree_v5_plays_turns_shape CHECK (
    jsonb_typeof(turns) = 'array' AND jsonb_array_length(turns) <= 60 AND length(turns::text) <= 8000)
);
CREATE UNIQUE INDEX IF NOT EXISTS lovetree_v5_plays_client_idx
  ON lovetree_v5_plays (product_id, subject_id, client_key);
CREATE INDEX IF NOT EXISTS lovetree_v5_plays_owner_idx
  ON lovetree_v5_plays (product_id, subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_plays_tree_idx
  ON lovetree_v5_plays (product_id, subject_id, tree_id) WHERE tree_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lovetree_v5_plays_unplanted_idx
  ON lovetree_v5_plays (created_at) WHERE tree_id IS NULL;
COMMENT ON TABLE lovetree_v5_plays IS
  'LoveTree 5 solo play results (#2884). Owner-only. Never store real names or contact details.';
