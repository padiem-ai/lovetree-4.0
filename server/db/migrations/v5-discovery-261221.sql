-- #3021 (동생 데이터 변경 목록 v1 3·4번): 러브트리 5(/v5/) 놀이 작품 공개 범위 + 발견 게시물·반응.
-- 대표 승인 12-20(2판 새 표 전부 승인) 범위. 새 표 둘과 lovetree_v5_plays 칸 하나(visibility)만 더한다(다시 돌려도 안전).
-- 5 전용 표다 — 4.1 은 이 표들을 읽지 않는다. 실명·연락처는 넣지 않는다. 계정 삭제 때 subject_id 기준으로 지운다(server/db/account-postgres.js).
-- ① lovetree_v5_plays.visibility: 'private'(기본)·'link'·'public'. 기존 줄은 모두 private 로 남는다.
--    공개('public')만 목록·순위·검색·매칭·지도에 나오고 'link' 는 링크로만 연다. 공개 읽기는 4.x 공개 규칙을 따른다.
-- ② lovetree_v5_discoveries: 발견 게시물 '뭐야, 이 사람? / 뭐야, 이거?' — 트리 순간 참조(source='moment') 또는 영상 링크+구간(source='link').
--    제목·대상 이름(빈칸 가능)·대상 종류(person|ai|study|music|game|etc)·추천 이유·올린 사람·공개 범위·만든 때.
--    대상 나라 칸은 5번(세계 첫눈) 단계에서 더한다 — 여기서는 넣지 않는다.
-- ③ lovetree_v5_discovery_reactions: 공감('fell' = 나도 빠졌어)·저장('saved') 한 사람 한 번(PK). 공유 수는 세지 않는다(기존 공유 흐름).
ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'private';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_plays_visibility_check' AND conrelid = 'lovetree_v5_plays'::regclass) THEN
    ALTER TABLE lovetree_v5_plays ADD CONSTRAINT lovetree_v5_plays_visibility_check CHECK (visibility IN ('private', 'link', 'public'));
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS lovetree_v5_discoveries (
  product_id text NOT NULL,
  discovery_id text NOT NULL,
  subject_id text NOT NULL,
  source text NOT NULL,
  tree_id text NOT NULL DEFAULT '',
  moment_id text NOT NULL DEFAULT '',
  video_id text NOT NULL DEFAULT '',
  start_sec integer NOT NULL DEFAULT 0,
  end_sec integer NOT NULL DEFAULT 0,
  title text NOT NULL,
  subject_name text NOT NULL DEFAULT '',
  subject_type text NOT NULL DEFAULT 'etc',
  reason text NOT NULL DEFAULT '',
  visibility text NOT NULL DEFAULT 'private',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, discovery_id),
  CONSTRAINT lovetree_v5_discoveries_id_len CHECK (discovery_id ~ '^[A-Za-z0-9_-]{16,40}$'),
  CONSTRAINT lovetree_v5_discoveries_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_discoveries_source_check CHECK (source IN ('moment', 'link')),
  CONSTRAINT lovetree_v5_discoveries_visibility_check CHECK (visibility IN ('private', 'link', 'public')),
  CONSTRAINT lovetree_v5_discoveries_type_check CHECK (subject_type IN ('person', 'ai', 'study', 'music', 'game', 'etc')),
  CONSTRAINT lovetree_v5_discoveries_title_len CHECK (char_length(title) BETWEEN 1 AND 80),
  CONSTRAINT lovetree_v5_discoveries_name_len CHECK (char_length(subject_name) <= 24),
  CONSTRAINT lovetree_v5_discoveries_reason_len CHECK (char_length(reason) <= 200),
  CONSTRAINT lovetree_v5_discoveries_video_len CHECK (video_id = '' OR video_id ~ '^[A-Za-z0-9_-]{6,20}$'),
  CONSTRAINT lovetree_v5_discoveries_video_required CHECK (source <> 'link' OR video_id <> ''),
  CONSTRAINT lovetree_v5_discoveries_ref_shape CHECK (source <> 'moment' OR (tree_id <> '' AND moment_id <> '')),
  CONSTRAINT lovetree_v5_discoveries_tree_len CHECK (tree_id = '' OR char_length(tree_id) BETWEEN 1 AND 80),
  CONSTRAINT lovetree_v5_discoveries_moment_len CHECK (moment_id = '' OR char_length(moment_id) BETWEEN 1 AND 120),
  CONSTRAINT lovetree_v5_discoveries_range CHECK (start_sec >= 0 AND end_sec >= start_sec AND end_sec <= 43200)
);
CREATE INDEX IF NOT EXISTS lovetree_v5_discoveries_public_idx
  ON lovetree_v5_discoveries (product_id, visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_discoveries_owner_idx
  ON lovetree_v5_discoveries (product_id, subject_id, created_at DESC);
COMMENT ON TABLE lovetree_v5_discoveries IS
  'LoveTree 5 discovery posts (#3021). Owner-only writes; public reads follow 4.x share rules. Never store real names or contact details.';

CREATE TABLE IF NOT EXISTS lovetree_v5_discovery_reactions (
  product_id text NOT NULL,
  discovery_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, discovery_id, subject_id, kind),
  CONSTRAINT lovetree_v5_discovery_reactions_kind_check CHECK (kind IN ('fell', 'saved')),
  CONSTRAINT lovetree_v5_discovery_reactions_discovery_fk
    FOREIGN KEY (product_id, discovery_id)
    REFERENCES lovetree_v5_discoveries (product_id, discovery_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lovetree_v5_discovery_reactions_subject_idx
  ON lovetree_v5_discovery_reactions (product_id, subject_id);
COMMENT ON TABLE lovetree_v5_discovery_reactions IS
  'LoveTree 5 discovery reactions (#3021). One row per account, post and kind (fell/saved). Public reads return counts only.';
