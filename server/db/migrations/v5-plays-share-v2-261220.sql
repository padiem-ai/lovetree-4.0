-- #3000 묶음 E·F: 러브트리 5(/v5/) 놀이 표 확장·놀이 수·2인 방·축하 공유 상태(대표 승인 12-20).
-- Add only: 칸·표·색인만 더한다(다시 돌려도 안전). 5 전용 표다 — 4.1 은 이 표들을 읽지 않는다.
-- 실명·연락처는 넣지 않는다. 계정 삭제 때 subject_id 기준으로 지운다(server/db/account-postgres.js ACCOUNT_USER_TABLES).
-- ① lovetree_v5_plays 칸 확장: 2판 새 놀이 7종(past·person·whothis·first·faces·cup·kin)이 저장하는 값.
--    기존 줄은 기본값(made=false·genre=''·who=''·say=''·data={}·versus=''·source_share_id=NULL·source_kind='') 그대로 남는다.
-- ② lovetree_v5_play_counts: 같은 사람·같은 놀이·같은 날 한 줄(PK)만 남겨 쓰기 한도로 수를 부풀리지 못한다. 공개 읽기는 합계만 준다.
-- ③ lovetree_v5_rooms: 2인 방. 방 코드는 서버가 18바이트 난수(24자 base64url)로 만든다. 24시간 만료·호스트당 활성 5개 상한.
-- ④ lovetree_v5_share_state: 4.x 공유 행(lovetree_shares) 하나에 붙는 5 전용 축하 모양·놀이 상태. 공유 행을 지우면 함께 지운다.
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS made boolean NOT NULL DEFAULT false;
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS genre text NOT NULL DEFAULT '';
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS who text NOT NULL DEFAULT '';
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS say text NOT NULL DEFAULT '';
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS versus text NOT NULL DEFAULT '';
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS source_share_id text;
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS source_kind text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_genre_len' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_genre_len CHECK (char_length(genre) <= 24);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_who_len' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_who_len CHECK (char_length(who) <= 24);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_say_len' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_say_len CHECK (char_length(say) <= 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_versus_len' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_versus_len CHECK (char_length(versus) <= 60);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_data_shape' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_data_shape
      CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 24000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_source_share_len' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_source_share_len
      CHECK (source_share_id IS NULL OR source_share_id ~ '^[A-Za-z0-9_-]{20,64}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_source_kind_check' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_source_kind_check
      CHECK (source_kind IN ('', 'play', 'dare', 'made'));
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS lovetree_v5_play_counts (
  product_id text NOT NULL,
  game_id text NOT NULL,
  day date NOT NULL,
  subject_id text NOT NULL,
  share_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, game_id, day, subject_id),
  CONSTRAINT lovetree_v5_play_counts_game CHECK (game_id ~ '^[a-z0-9-]{1,24}$'),
  CONSTRAINT lovetree_v5_play_counts_share_len CHECK (share_id = '' OR share_id ~ '^[A-Za-z0-9_-]{20,64}$')
);
CREATE INDEX IF NOT EXISTS lovetree_v5_play_counts_subject_idx
  ON lovetree_v5_play_counts (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_play_counts IS
  'LoveTree 5 play counts (#3000). One row per (game, UTC day, player) — repeat plays do not inflate totals. Public reads return totals only.';

CREATE TABLE IF NOT EXISTS lovetree_v5_rooms (
  product_id text NOT NULL,
  room_key text NOT NULL,
  game_id text NOT NULL,
  host_subject_id text NOT NULL,
  guest_subject_id text,
  turn integer NOT NULL DEFAULT 0,
  data jsonb NOT NULL DEFAULT '{"turns":[],"done":false}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  closed_at timestamptz,
  PRIMARY KEY (product_id, room_key),
  CONSTRAINT lovetree_v5_rooms_key_len CHECK (room_key ~ '^[A-Za-z0-9_-]{20,64}$'),
  CONSTRAINT lovetree_v5_rooms_game_check CHECK (game_id IN ('duo', 'duel', 'talk')),
  CONSTRAINT lovetree_v5_rooms_turn_range CHECK (turn BETWEEN 0 AND 6),
  CONSTRAINT lovetree_v5_rooms_guest_diff CHECK (guest_subject_id IS NULL OR guest_subject_id <> host_subject_id),
  CONSTRAINT lovetree_v5_rooms_data_shape CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 65536),
  CONSTRAINT lovetree_v5_rooms_expiry CHECK (expires_at > created_at),
  CONSTRAINT lovetree_v5_rooms_host_len CHECK (char_length(host_subject_id) BETWEEN 1 AND 128),
  CONSTRAINT lovetree_v5_rooms_guest_len CHECK (guest_subject_id IS NULL OR char_length(guest_subject_id) BETWEEN 1 AND 128)
);
CREATE INDEX IF NOT EXISTS lovetree_v5_rooms_host_active_idx
  ON lovetree_v5_rooms (product_id, host_subject_id, expires_at) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS lovetree_v5_rooms_guest_idx
  ON lovetree_v5_rooms (product_id, guest_subject_id) WHERE guest_subject_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lovetree_v5_rooms_expiry_idx
  ON lovetree_v5_rooms (expires_at);
COMMENT ON TABLE lovetree_v5_rooms IS
  'LoveTree 5 two-player rooms (#3000). Server-generated 24-char keys, 24h expiry, max 5 active rooms per host, no memo fields.';

CREATE TABLE IF NOT EXISTS lovetree_v5_share_state (
  product_id text NOT NULL,
  share_id text NOT NULL,
  subject_id text NOT NULL,
  form text NOT NULL DEFAULT '',
  n integer,
  days integer,
  template text NOT NULL DEFAULT '',
  skin text NOT NULL DEFAULT '',
  play boolean NOT NULL DEFAULT false,
  bare boolean NOT NULL DEFAULT false,
  play_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, share_id),
  CONSTRAINT lovetree_v5_share_state_share_fk
    FOREIGN KEY (product_id, share_id)
    REFERENCES lovetree_shares (product_id, share_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_share_state_share_len CHECK (share_id ~ '^[A-Za-z0-9_-]{20,64}$'),
  CONSTRAINT lovetree_v5_share_state_subject_len CHECK (char_length(subject_id) BETWEEN 1 AND 128),
  CONSTRAINT lovetree_v5_share_state_form_check CHECK (form IN ('', 'heart', 'star', 'tree')),
  CONSTRAINT lovetree_v5_share_state_n_range CHECK (n IS NULL OR n BETWEEN 1 AND 1000),
  CONSTRAINT lovetree_v5_share_state_days_range CHECK (days IS NULL OR days BETWEEN 1 AND 99999),
  CONSTRAINT lovetree_v5_share_state_celebration CHECK (
    (form = '' AND n IS NULL AND days IS NULL)
    OR (form <> '' AND n IS NOT NULL AND days IS NOT NULL)
  ),
  CONSTRAINT lovetree_v5_share_state_template_len CHECK (template ~ '^([a-z0-9_-]{1,20})?$'),
  CONSTRAINT lovetree_v5_share_state_skin_len CHECK (skin ~ '^([a-z0-9_-]{1,20})?$'),
  CONSTRAINT lovetree_v5_share_state_play_shape CHECK (
    jsonb_typeof(play_json) = 'object' AND octet_length(play_json::text) <= 24000
  ),
  CONSTRAINT lovetree_v5_share_state_state_shape CHECK (
    jsonb_typeof(state) = 'object' AND octet_length(state::text) <= 131072
  )
);
CREATE INDEX IF NOT EXISTS lovetree_v5_share_state_subject_idx
  ON lovetree_v5_share_state (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_share_state IS
  'LoveTree 5 celebration/play share state (#3000). Linked to lovetree_shares; owner-only writes; public reads follow 4.x share rules.';
