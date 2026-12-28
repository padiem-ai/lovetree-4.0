-- #3376 #3404 내 편집과 방송국의 공감, 내 춤의 표 셋.
-- 다시 돌려도 같다(IF NOT EXISTS). 이미 있는 표는 바꾸지 않는다. 운영에는 자동으로 적용하지 않는다. 대표 승인이 필요하다.
-- 이메일, 실명, IP, 영상 파일, 소리는 넣지 않는다.
-- 한 회원이 쌓을 수 있는 최대: 편집 200줄(줄마다 2KB 안쪽), 공감 5,000줄, 춤 20개이면서 합쳐 20MB(하나는 2.5MB 까지. 서버가 막는다).
-- 탈퇴 때 subject_id 기준으로 삭제한다(server/db/account-postgres.js). 워크스페이스 외래키 CASCADE 도 함께 걸려 있다.
--
-- 적용 전 확인:
--   SELECT to_regclass('lovetree_v5_edits') AS edits, to_regclass('lovetree_v5_edit_hearts') AS hearts, to_regclass('lovetree_v5_dances') AS dances;
--   셋 다 비어 있어야 한다.
-- 적용 뒤 확인:
--   SELECT table_name, count(*) FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name IN ('lovetree_v5_edits', 'lovetree_v5_edit_hearts', 'lovetree_v5_dances')
--    GROUP BY table_name ORDER BY table_name;
--   dances 13, edit_hearts 4, edits 11 이다.
--   SELECT tablename, tableowner FROM pg_tables WHERE tablename IN ('lovetree_v5_edits', 'lovetree_v5_edit_hearts', 'lovetree_v5_dances');
--   주인은 lovetree_owner 여야 한다(적용 때 SET ROLE lovetree_owner 를 먼저 한다).
-- 쌓인 크기를 보는 명령: SELECT pg_size_pretty(pg_total_relation_size('lovetree_v5_dances'));
-- 되돌리기: server/db/rollbacks/v5-edits-dances-261228-rollback.sql
CREATE TABLE IF NOT EXISTS lovetree_v5_edits (
  product_id text NOT NULL,
  edit_id text NOT NULL,
  subject_id text NOT NULL,
  stage_video text NOT NULL,
  title text NOT NULL DEFAULT '',
  song text NOT NULL DEFAULT '',
  cut text NOT NULL,
  open boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz,
  PRIMARY KEY (product_id, edit_id),
  CONSTRAINT lovetree_v5_edits_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_edits_id_check CHECK (edit_id ~ '^ed\.[A-Za-z0-9_-]{24}$'),
  CONSTRAINT lovetree_v5_edits_video_check CHECK (stage_video ~ '^[A-Za-z0-9_-]{11}$'),
  CONSTRAINT lovetree_v5_edits_text_len CHECK (char_length(title) <= 30 AND char_length(song) <= 60),
  CONSTRAINT lovetree_v5_edits_cut_check CHECK (char_length(cut) <= 1500 AND cut ~ '^[A-Za-z0-9_.~-]+$')
);
CREATE INDEX IF NOT EXISTS lovetree_v5_edits_owner_idx
  ON lovetree_v5_edits (product_id, subject_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_edits_open_idx
  ON lovetree_v5_edits (product_id, updated_at DESC) WHERE open AND hidden_at IS NULL;
COMMENT ON TABLE lovetree_v5_edits IS
  'LoveTree 5.1 member camera edits (#3376): which video at which second, no media files. Shown to other members only when open. Deleted with the account.';

CREATE TABLE IF NOT EXISTS lovetree_v5_edit_hearts (
  product_id text NOT NULL,
  edit_id text NOT NULL,
  subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, edit_id, subject_id),
  CONSTRAINT lovetree_v5_edit_hearts_edit_fk
    FOREIGN KEY (product_id, edit_id)
    REFERENCES lovetree_v5_edits (product_id, edit_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_edit_hearts_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lovetree_v5_edit_hearts_owner_idx
  ON lovetree_v5_edit_hearts (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_edit_hearts IS
  'Hearts on open LoveTree 5.1 camera edits (#3376). One row per member and edit. Deleted with the edit or the account.';

CREATE TABLE IF NOT EXISTS lovetree_v5_dances (
  product_id text NOT NULL,
  dance_id text NOT NULL,
  subject_id text NOT NULL,
  name text NOT NULL,
  video_id text NOT NULL DEFAULT '',
  people smallint NOT NULL,
  open boolean NOT NULL DEFAULT false,
  bytes integer NOT NULL,
  digest text NOT NULL,
  pack bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz,
  PRIMARY KEY (product_id, dance_id),
  CONSTRAINT lovetree_v5_dances_one UNIQUE (product_id, subject_id, digest),
  CONSTRAINT lovetree_v5_dances_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_dances_id_check CHECK (dance_id ~ '^dn\.[A-Za-z0-9_-]{24}$'),
  CONSTRAINT lovetree_v5_dances_name_len CHECK (char_length(name) BETWEEN 1 AND 40),
  CONSTRAINT lovetree_v5_dances_video_check CHECK (video_id ~ '^([A-Za-z0-9_-]{11})?$'),
  CONSTRAINT lovetree_v5_dances_people_check CHECK (people BETWEEN 1 AND 8),
  CONSTRAINT lovetree_v5_dances_pack_len CHECK (octet_length(pack) = bytes AND bytes BETWEEN 1 AND 2500000)
);
COMMENT ON TABLE lovetree_v5_dances IS
  'LoveTree 5.1 learned dances (#3376, #3404): joint movement numbers, characters and the video id only. No video, sound or pictures. Private unless open. Deleted with the account.';
