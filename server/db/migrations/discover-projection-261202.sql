-- #1876 둘러보기용 공개 카드와 정렬 키. 기존 자료는 백필 도구가 채운다.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE TABLE IF NOT EXISTS lovetree_discover_projection (
  product_id text NOT NULL,
  share_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  workspace_revision bigint NOT NULL,
  visibility_at timestamptz NOT NULL,
  discover_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  activity_at timestamptz NOT NULL,
  card_json text NOT NULL,
  search_text text NOT NULL,
  emotions text[] NOT NULL,
  artist_keys text[] NOT NULL,
  artist_names jsonb NOT NULL,
  PRIMARY KEY (product_id, share_id),
  FOREIGN KEY (product_id, share_id) REFERENCES lovetree_shares (product_id, share_id) ON DELETE CASCADE,
  FOREIGN KEY (product_id, subject_id) REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS lovetree_discover_latest_idx
  ON lovetree_discover_projection (product_id, activity_at DESC, created_at DESC, share_id DESC);
CREATE INDEX IF NOT EXISTS lovetree_discover_owner_idx
  ON lovetree_discover_projection (product_id, subject_id, activity_at DESC, created_at DESC, share_id DESC);
CREATE INDEX IF NOT EXISTS lovetree_discover_emotions_idx
  ON lovetree_discover_projection USING gin (emotions);
CREATE INDEX IF NOT EXISTS lovetree_discover_artists_idx
  ON lovetree_discover_projection USING gin (artist_keys);
-- pg_trgm이 이미 다른 스키마에 설치됐으면 그 연산자 클래스를 쓴다.
DO $$
DECLARE
  trgm_schema text;
BEGIN
  SELECT n.nspname INTO STRICT trgm_schema
  FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pg_trgm';
  EXECUTE format('CREATE INDEX IF NOT EXISTS lovetree_discover_search_idx ON lovetree_discover_projection USING gin (search_text %I.gin_trgm_ops)', trgm_schema);
END
$$;
CREATE INDEX IF NOT EXISTS lovetree_discover_share_pick_idx
  ON lovetree_shares (product_id, subject_id, tree_id, created_at DESC, share_id DESC)
  WHERE status='active' AND moment_count>=3;

-- 주간 득표가 있는 공유의 정렬 키만 둔다. 이번 주에 0표인 공유는 최신순 색인에서 읽는다.
CREATE TABLE IF NOT EXISTS lovetree_discover_week_rank (
  product_id text NOT NULL,
  share_id text NOT NULL,
  week_start timestamptz NOT NULL,
  votes integer NOT NULL,
  votes_without_ai integer NOT NULL,
  activity_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (product_id, share_id, week_start),
  FOREIGN KEY (product_id, share_id) REFERENCES lovetree_discover_projection (product_id, share_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS lovetree_discover_popular_idx
  ON lovetree_discover_week_rank (product_id, week_start, votes DESC, activity_at DESC, created_at DESC, share_id DESC)
  WHERE votes>0;
CREATE INDEX IF NOT EXISTS lovetree_discover_real_popular_idx
  ON lovetree_discover_week_rank (product_id, week_start, votes_without_ai DESC, activity_at DESC, created_at DESC, share_id DESC)
  WHERE votes_without_ai>0;

-- 백필 도중에는 기존 조회를 쓴다. 완료 표시는 공개 카드가 0개인 제품에서도 유지한다.
CREATE TABLE IF NOT EXISTS lovetree_discover_ready (
  product_id text PRIMARY KEY
);
