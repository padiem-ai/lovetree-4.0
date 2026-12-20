-- #3021 (동생 데이터 변경 목록 v1 6번 — 취향 월드컵 작품): 월드컵 표와 참여 기록 표.
-- 대표 승인 12-20(2판 새 표 전부 승인) 범위. 다시 돌려도 안전하다.
-- 5 전용 표다 — 4.1 은 이 표들을 읽지 않는다. 실명·연락처는 넣지 않는다. 계정 삭제 때 subject_id 기준으로 지운다(server/db/account-postgres.js).
-- ① lovetree_v5_cups: 제목·자유 주제(topic)·분야(field: all|person|music|work|game|learn|life|etc)·후보 목록(candidates jsonb, 4~64개)·
--    만든 사람(subject_id)·공개 범위(private|link|public, 기본 private)·'러브트리 추천' 구분 칸(recommended — 운영 예시, 일반 사용자는 못 켬)·만든 때.
--    후보 하나는 트리 순간 참조(kind='moment': treeId·momentId·videoId·start·end) 또는 영상 링크+구간(kind='link': videoId·start·end)이며
--    화면·참여 기록이 가리키는 열쇠(key: c1..c64)를 함께 둔다.
-- ② lovetree_v5_cup_plays: 누가(subject_id)·어떤 월드컵(cup_id)·우승(winner 열쇠)·선택 경로(path jsonb, 열쇠 목록). 한 사람 한 월드컵 한 줄.
--    참여해도 월드컵 원본 대진(candidates)은 바뀌지 않는다. 수는 실제로 남은 줄만 센다.
CREATE TABLE IF NOT EXISTS lovetree_v5_cups (
  product_id text NOT NULL,
  cup_id text NOT NULL,
  subject_id text NOT NULL,
  title text NOT NULL,
  topic text NOT NULL DEFAULT '',
  field text NOT NULL DEFAULT 'all',
  candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
  visibility text NOT NULL DEFAULT 'private',
  recommended boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, cup_id),
  CONSTRAINT lovetree_v5_cups_id_len CHECK (cup_id ~ '^[A-Za-z0-9_-]{16,40}$'),
  CONSTRAINT lovetree_v5_cups_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_cups_field_check CHECK (field IN ('all', 'person', 'music', 'work', 'game', 'learn', 'life', 'etc')),
  CONSTRAINT lovetree_v5_cups_visibility_check CHECK (visibility IN ('private', 'link', 'public')),
  CONSTRAINT lovetree_v5_cups_title_len CHECK (char_length(title) BETWEEN 1 AND 80),
  CONSTRAINT lovetree_v5_cups_topic_len CHECK (char_length(topic) <= 80),
  CONSTRAINT lovetree_v5_cups_candidates_shape CHECK (
    jsonb_typeof(candidates) = 'array' AND jsonb_array_length(candidates) BETWEEN 4 AND 64
  )
);
CREATE INDEX IF NOT EXISTS lovetree_v5_cups_public_idx
  ON lovetree_v5_cups (product_id, visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_cups_owner_idx
  ON lovetree_v5_cups (product_id, subject_id, created_at DESC);
COMMENT ON TABLE lovetree_v5_cups IS
  'LoveTree 5 taste world cup works (#3021). Owner-only writes; public reads follow 4.x share rules. recommended is an operator-only label. Never store real names or contact details.';

CREATE TABLE IF NOT EXISTS lovetree_v5_cup_plays (
  product_id text NOT NULL,
  cup_id text NOT NULL,
  subject_id text NOT NULL,
  winner text NOT NULL,
  path jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, cup_id, subject_id),
  CONSTRAINT lovetree_v5_cup_plays_cup_fk
    FOREIGN KEY (product_id, cup_id)
    REFERENCES lovetree_v5_cups (product_id, cup_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_cup_plays_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_cup_plays_winner_len CHECK (winner ~ '^c[0-9]{1,2}$'),
  CONSTRAINT lovetree_v5_cup_plays_path_shape CHECK (
    jsonb_typeof(path) = 'array' AND jsonb_array_length(path) <= 128
  )
);
CREATE INDEX IF NOT EXISTS lovetree_v5_cup_plays_cup_idx
  ON lovetree_v5_cup_plays (product_id, cup_id);
CREATE INDEX IF NOT EXISTS lovetree_v5_cup_plays_subject_idx
  ON lovetree_v5_cup_plays (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_cup_plays IS
  'LoveTree 5 taste world cup plays (#3021). One row per account and cup; stores winner key and choice path only. Counts are real rows only.';
