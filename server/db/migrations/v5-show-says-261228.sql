-- #3376 공연 속마음: 회원이 [모두에게 보이기]를 켠 것만 두는 표와 그 공감 표.
-- 다시 돌려도 같다(IF NOT EXISTS). 이미 있는 표는 바꾸지 않는다. 운영에는 자동으로 적용하지 않는다. 대표 승인이 필요하다.
-- [나만 보기] 속마음, 이메일, 실명, IP 는 넣지 않는다. hidden_at: 운영이 가린 시각.
-- 한 회원이 쌓을 수 있는 최대: 속마음 1,000줄(글 300자씩), 공감 5,000줄(서버가 막는다).
-- 탈퇴 때 subject_id 기준으로 삭제한다(server/db/account-postgres.js). 워크스페이스 외래키 CASCADE 도 함께 걸려 있다.
--
-- 적용 전 확인:
--   SELECT to_regclass('lovetree_v5_show_says') AS says, to_regclass('lovetree_v5_show_say_hearts') AS hearts;
--   둘 다 비어 있어야 한다.
-- 적용 뒤 확인:
--   SELECT table_name, column_name, data_type
--     FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name IN ('lovetree_v5_show_says', 'lovetree_v5_show_say_hearts')
--    ORDER BY table_name, ordinal_position;
--   says 는 product_id, say_id, subject_id, show_key, body, feel, created_at, updated_at, hidden_at 이다.
--   hearts 는 product_id, say_id, subject_id, created_at 이다.
--   SELECT tablename, tableowner FROM pg_tables WHERE tablename LIKE 'lovetree_v5_show_say%';
--   주인은 lovetree_owner 여야 한다(적용 때 SET ROLE lovetree_owner 를 먼저 한다).
-- 되돌리기: server/db/rollbacks/v5-show-says-261228-rollback.sql
CREATE TABLE IF NOT EXISTS lovetree_v5_show_says (
  product_id text NOT NULL,
  say_id text NOT NULL,
  subject_id text NOT NULL,
  show_key text NOT NULL,
  body text NOT NULL,
  feel text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz,
  PRIMARY KEY (product_id, say_id),
  CONSTRAINT lovetree_v5_show_says_one UNIQUE (product_id, show_key, subject_id),
  CONSTRAINT lovetree_v5_show_says_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_show_says_id_check CHECK (say_id ~ '^sy\.[A-Za-z0-9_-]{24}$'),
  CONSTRAINT lovetree_v5_show_says_show_len CHECK (char_length(show_key) BETWEEN 3 AND 200),
  CONSTRAINT lovetree_v5_show_says_body_len CHECK (char_length(body) BETWEEN 1 AND 300),
  CONSTRAINT lovetree_v5_show_says_feel_check CHECK (feel IN ('', '설렘', '웃음', '뭉클', '멋짐', '귀여움'))
);
CREATE INDEX IF NOT EXISTS lovetree_v5_show_says_show_idx
  ON lovetree_v5_show_says (product_id, show_key, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_show_says_owner_idx
  ON lovetree_v5_show_says (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_show_says IS
  'LoveTree 5.1 show notes a member chose to show to everyone (#3376). One row per member and show. Private notes are never stored. Deleted with the account.';

CREATE TABLE IF NOT EXISTS lovetree_v5_show_say_hearts (
  product_id text NOT NULL,
  say_id text NOT NULL,
  subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, say_id, subject_id),
  CONSTRAINT lovetree_v5_show_say_hearts_say_fk
    FOREIGN KEY (product_id, say_id)
    REFERENCES lovetree_v5_show_says (product_id, say_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_show_say_hearts_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lovetree_v5_show_say_hearts_owner_idx
  ON lovetree_v5_show_say_hearts (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_show_say_hearts IS
  'Hearts on LoveTree 5.1 show notes (#3376). One row per member and note. Deleted with the note or the account.';
