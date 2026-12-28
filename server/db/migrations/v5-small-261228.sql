-- #3376 작은 것들: 고른 것(투표 · 단짝 · 즐겨찾기), 공연 요청, 직캠 추천의 표 셋.
-- 다시 돌려도 같다(IF NOT EXISTS). 이미 있는 표는 바꾸지 않는다. 운영에는 자동으로 적용하지 않는다. 대표 승인이 필요하다.
-- 이메일, 실명, IP, 영상 파일은 넣지 않는다.
-- 한 회원이 쌓을 수 있는 최대: 고른 것 504줄(투표 3 · 단짝 1 · 즐겨찾기 500), 공연 요청 500줄, 직캠 추천 300줄(서버가 막는다).
-- 탈퇴 때 subject_id 기준으로 삭제한다(server/db/account-postgres.js). 워크스페이스 외래키 CASCADE 도 함께 걸려 있다.
--
-- 적용 전 확인:
--   SELECT to_regclass('lovetree_v5_picks') AS picks, to_regclass('lovetree_v5_show_asks') AS asks, to_regclass('lovetree_v5_fan_seats') AS seats;
--   셋 다 비어 있어야 한다.
-- 적용 뒤 확인:
--   SELECT table_name, column_name, data_type
--     FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name IN ('lovetree_v5_picks', 'lovetree_v5_show_asks', 'lovetree_v5_fan_seats')
--    ORDER BY table_name, ordinal_position;
--   칸은 5 · 7 · 12 개다.
--   SELECT tablename, tableowner FROM pg_tables WHERE tablename IN ('lovetree_v5_picks', 'lovetree_v5_show_asks', 'lovetree_v5_fan_seats');
--   주인은 lovetree_owner 여야 한다(적용 때 SET ROLE lovetree_owner 를 먼저 한다).
-- 되돌리기: server/db/rollbacks/v5-small-261228-rollback.sql
CREATE TABLE IF NOT EXISTS lovetree_v5_picks (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL,
  item text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, kind, item),
  CONSTRAINT lovetree_v5_picks_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_picks_kind_check CHECK (kind IN ('next', 'pal', 'star')),
  CONSTRAINT lovetree_v5_picks_item_len CHECK (char_length(item) BETWEEN 1 AND 64)
);
CREATE INDEX IF NOT EXISTS lovetree_v5_picks_count_idx
  ON lovetree_v5_picks (product_id, kind, item) WHERE kind <> 'star';
COMMENT ON TABLE lovetree_v5_picks IS
  'LoveTree 5.1 member picks (#3376): next show votes, pal, starred recommended trees. Only counts are shown to others. Deleted with the account.';

CREATE TABLE IF NOT EXISTS lovetree_v5_show_asks (
  product_id text NOT NULL,
  ask_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL,
  what text NOT NULL,
  state text NOT NULL DEFAULT 'wait',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, ask_id),
  CONSTRAINT lovetree_v5_show_asks_one UNIQUE (product_id, subject_id, kind, what),
  CONSTRAINT lovetree_v5_show_asks_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_show_asks_id_check CHECK (ask_id ~ '^ak\.[A-Za-z0-9_-]{24}$'),
  CONSTRAINT lovetree_v5_show_asks_kind_check CHECK (kind IN ('open', 'sync')),
  CONSTRAINT lovetree_v5_show_asks_what_len CHECK (char_length(what) BETWEEN 2 AND 200),
  CONSTRAINT lovetree_v5_show_asks_state_check CHECK (state IN ('wait', 'ok'))
);
CREATE INDEX IF NOT EXISTS lovetree_v5_show_asks_state_idx
  ON lovetree_v5_show_asks (product_id, state, created_at DESC);
COMMENT ON TABLE lovetree_v5_show_asks IS
  'LoveTree 5.1 show requests to the operators (#3376). Seen by the sender and operators only. Deleted with the account.';

CREATE TABLE IF NOT EXISTS lovetree_v5_fan_seats (
  product_id text NOT NULL,
  seat_id text NOT NULL,
  subject_id text NOT NULL,
  stage_video text NOT NULL,
  seat_video text NOT NULL,
  title text NOT NULL DEFAULT '',
  song text NOT NULL DEFAULT '',
  gap double precision NOT NULL DEFAULT 0,
  own boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'wait',
  created_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz,
  PRIMARY KEY (product_id, seat_id),
  CONSTRAINT lovetree_v5_fan_seats_one UNIQUE (product_id, stage_video, seat_video),
  CONSTRAINT lovetree_v5_fan_seats_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_fan_seats_id_check CHECK (seat_id ~ '^fs\.[A-Za-z0-9_-]{24}$'),
  CONSTRAINT lovetree_v5_fan_seats_video_check CHECK (stage_video ~ '^[A-Za-z0-9_-]{11}$' AND seat_video ~ '^[A-Za-z0-9_-]{11}$' AND stage_video <> seat_video),
  CONSTRAINT lovetree_v5_fan_seats_text_len CHECK (char_length(title) <= 14 AND char_length(song) <= 60),
  CONSTRAINT lovetree_v5_fan_seats_gap_check CHECK (gap > -7200 AND gap < 14400),
  CONSTRAINT lovetree_v5_fan_seats_state_check CHECK (state IN ('wait', 'ok', 'no'))
);
CREATE INDEX IF NOT EXISTS lovetree_v5_fan_seats_state_idx
  ON lovetree_v5_fan_seats (product_id, state, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_fan_seats_owner_idx
  ON lovetree_v5_fan_seats (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_fan_seats IS
  'LoveTree 5.1 fan cam suggestions for a show video (#3376). Video ids only, no media files. Shown to others only after an operator approves. Deleted with the account.';
