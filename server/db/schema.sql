-- 러브트리 4.0 워크스페이스 저장 (#13)
-- 소유자·revision·서버 저장 시각은 문서 바깥 메타데이터로 둔다.
-- 일반 PostgreSQL용. Neon 전용 드라이버를 assume 하지 않는다.

CREATE TABLE IF NOT EXISTS lovetree_workspaces (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  doc jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

CREATE TABLE IF NOT EXISTS lovetree_request_claims (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  client_key text NOT NULL,
  request_hash text NOT NULL,
  result_revision bigint,
  result_saved_at timestamptz,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, client_key),
  CHECK (char_length(client_key) BETWEEN 1 AND 128),
  CHECK (char_length(request_hash) = 64)
);
CREATE INDEX IF NOT EXISTS lovetree_request_claims_retention_idx
  ON lovetree_request_claims (claimed_at, product_id, subject_id, client_key);

-- 요청 횟수 제한은 여러 서버 인스턴스가 공유하는 고정 창 카운터다.
CREATE TABLE IF NOT EXISTS lovetree_rate_limits (
  product_id text NOT NULL,
  scope text NOT NULL,
  window_start timestamptz NOT NULL,
  count bigint NOT NULL DEFAULT 1 CHECK (count >= 1),
  PRIMARY KEY (product_id, scope, window_start)
);
CREATE INDEX IF NOT EXISTS lovetree_rate_limits_retention_idx
  ON lovetree_rate_limits (window_start, product_id, scope);

-- 공유 미리보기 토큰은 해시와 1회 소비 결과만 보관한다.
CREATE TABLE IF NOT EXISTS lovetree_share_previews (
  token_hash char(64) PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  request_hash char(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  result_share_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_share_previews_retention_idx
  ON lovetree_share_previews (expires_at, product_id, subject_id);

-- 로그인 상태의 단일 사용 소비(재시작·다중 인스턴스 대응). 값은 해시로만 두고 원본은 남기지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_login_states (
  state_hash char(64) PRIMARY KEY,
  expires_at timestamptz NOT NULL
);

-- 제품 역할(#67 관리자 기반). 키는 서버가 확인한 이 제품의 canonical subject다.
-- 공통 신원과 제품 권한을 분리한다 — 다른 제품의 역할은 여기로 전파되지 않는다.
-- 지정 계정 등록은 승인된 비공개 운영 절차에서 하고, 이 파일에는 주소·이메일·subject를 적지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_product_roles (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','ai_customer','tester')),
  granted_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

-- 부여·회수 이력. PADIEM migration 052의 감사 행과 같이 FK 없이 스스로 선다.
CREATE TABLE IF NOT EXISTS lovetree_product_role_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('assign', 'revoke')),
  previous_role text,
  role text,
  actor_subject_id text,
  reason text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_product_role_audit_retention_idx
  ON lovetree_product_role_audit (changed_at, id);

-- 회원 등급(member-tiers-261209.sql과 같은 모양). 표에 없는 계정은 free로 본다. 옛 beta 행은 코드가 max로 읽는다.
CREATE TABLE IF NOT EXISTS lovetree_product_tiers (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('beta', 'plus', 'pro', 'max')),
  granted_by text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

CREATE TABLE IF NOT EXISTS lovetree_product_tier_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('assign', 'revoke')),
  previous_tier text,
  tier text,
  actor_subject_id text,
  reason text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_product_tier_audit_retention_idx
  ON lovetree_product_tier_audit (changed_at, id);

-- 4.1 명시적 공유(#120). 개인 문서 자체는 복제하지 않고 소유자 문서의 트리 하나를 가리킨다.
-- 공개 읽기는 매 요청마다 최신 소유 문서에서 해당 트리만 투영하므로 취소·삭제가 즉시 반영된다.
CREATE TABLE IF NOT EXISTS lovetree_shares (
  product_id text NOT NULL,
  share_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  entry_moment_id text NOT NULL,
  initial_view text NOT NULL CHECK (initial_view IN ('book','board','network')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  discoverable boolean NOT NULL DEFAULT false,
  discoverable_at timestamptz,
  PRIMARY KEY (product_id, share_id),
  CHECK (char_length(share_id) BETWEEN 20 AND 64)
);
ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS discoverable boolean NOT NULL DEFAULT false;
ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS discoverable_at timestamptz;
CREATE INDEX IF NOT EXISTS lovetree_shares_owner_idx
  ON lovetree_shares (product_id, subject_id, created_at DESC);

-- 2026-11-30 새 트리는 나만 보기(#1813). 링크는 공유 행과 공개 행(lovetree_tree_visibility)이 함께 있을 때만 열린다.
-- origin: 'owner'=주인이 만든 링크, 'auto'=2026-11-30 이전 자동 공개 행(새로 만들지 않는다. 남은 활성 행은 migrations/tree-private-default-261130.sql 이 주인 행으로 바꾸거나 거둔다).
-- moment_count: 저장 성공 뒤 같은 훅에서 갱신되는 순간 수(직접 올린 사진만 있는 순간도 센다).
-- 둘러보기 조건은 moment_count>=최소 순간 수(DISCOVER_MIN_MOMENTS)이고, discoverable 열은 참조하지 않는다(되돌리기에 대비해 보존).
ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'owner';
ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS moment_count integer NOT NULL DEFAULT 0;
-- #2440: 주인 나라(둘러보기 지역 고르기 전용, 공개 응답에는 넣지 않는다). 기존 행은 NULL(미설정).
ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS owner_country_code text;
CREATE INDEX IF NOT EXISTS lovetree_shares_country_idx
  ON lovetree_shares (product_id, owner_country_code) WHERE status = 'active';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_shares_origin_check') THEN
    ALTER TABLE lovetree_shares ADD CONSTRAINT lovetree_shares_origin_check CHECK (origin IN ('owner','auto'));
  END IF;
END
$$;
-- 트리 하나에 자동 공개 행은 하나뿐이다.
CREATE UNIQUE INDEX IF NOT EXISTS lovetree_shares_auto_unique_idx
  ON lovetree_shares (product_id, subject_id, tree_id) WHERE origin = 'auto';

-- #3063: 공유 방식. 기본은 지금 방식(memo). 값은 memo 또는 video 만.
-- 기본값은 상수라 기존 행을 다시 쓰지 않는다. 메모 링크 수는 막지 않는다.
-- 영상만은 트리마다 살아 있는 링크 하나.
ALTER TABLE lovetree_shares ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'memo';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_shares_mode_check') THEN
    ALTER TABLE lovetree_shares ADD CONSTRAINT lovetree_shares_mode_check CHECK (mode IN ('memo', 'video'));
  END IF;
END
$$;
CREATE UNIQUE INDEX IF NOT EXISTS lovetree_shares_video_active_idx
  ON lovetree_shares (product_id, subject_id, tree_id)
  WHERE status = 'active' AND mode = 'video';

-- 트리 공개 상태(#1813, 2026-11-30). 행이 없으면 나만 보기(비공개)다. 공개로 바꾼 트리만 'public' 행이 쌓인다.
-- 'private' 행은 더 쓰지 않는다(나만 보기는 행을 지운다). 전환은 본인 트리만, 무료다(#830).
CREATE TABLE IF NOT EXISTS lovetree_tree_visibility (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  visibility text NOT NULL CHECK (visibility IN ('public','private')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, tree_id)
);

-- 트리 둘러보기 소개 표시(2026-11-16 대표 결정 — 기본 꺼짐, 고객이 켠다. 무료).
-- 행이 없으면 꺼짐이다(스파스 운용 — 켠 트리의 행만 쌓인다). 기존에 둘러보기에 나오던 트리는
-- migrations/tree-discover-optin-261116.sql 이 켜짐으로 채운다(고객 데이터는 바꾸지 않는다).
CREATE TABLE IF NOT EXISTS lovetree_tree_discover (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  discover boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, tree_id)
);

-- 기존 공유 행의 순간 수를 저장 문서에서 채운다(둘러보기 조건 moment_count>=최소 순간 수).
UPDATE lovetree_shares s
SET moment_count = c.cnt, updated_at = now()
FROM (
  SELECT w.product_id, w.subject_id, tree->>'id' AS tree_id, COALESCE(jsonb_array_length(tree->'moments'), 0) AS cnt
  FROM lovetree_workspaces w, jsonb_array_elements(w.doc->'trees') AS tree
) c
WHERE s.product_id = c.product_id AND s.subject_id = c.subject_id AND s.tree_id = c.tree_id
  AND s.moment_count <> c.cnt;

-- 4.1 discovery/community (#121). Reactions never mutate another member's workspace JSON.
CREATE TABLE IF NOT EXISTS lovetree_community_favorites (
  product_id text NOT NULL,
  share_id text NOT NULL,
  subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, share_id, subject_id)
);
CREATE INDEX IF NOT EXISTS lovetree_community_favorites_owner_idx
  ON lovetree_community_favorites (product_id, subject_id, created_at DESC);

-- 투표 기록(#824 대표 결정 2026-11-18, docs/METRICS.md). '담은 사람 수'를 이번 주로 세는 근원 표다.
-- 즐겨찾기 표는 해제 때 행을 지우므로(community-postgres.js setFavorite) 여기는 append-only로 남긴다 —
-- 해제·재담기를 반복해도 표는 하나다(1인 1표 영구). 대상은 두 벌이다:
--   target_kind='tree'  → 공개 트리 카드 투표(target_id = share_id, 1차 — 기존 담기 기반)
--   target_kind='stage' → 무대 영상 투표(target_id = lovetree_stages.stage_id, #792 4단계)
-- 구조는 처음부터 둘 다 담을 수 있게 잡았다(2차 때 표 구조 변경 없음). 투표 가능 시점(가입 7일) 검사는
-- 서비스 계층이 account_emails.created_at 으로 한다(이 표와 무관).
CREATE TABLE IF NOT EXISTS lovetree_community_votes (
  product_id text NOT NULL,
  target_kind text NOT NULL CHECK (target_kind IN ('tree','stage')),
  target_id text NOT NULL,
  subject_id text NOT NULL,
  voted_at timestamptz NOT NULL DEFAULT now(),
  -- #1918 3번: 던진 때 가입 7일이 지났는지. false면 표는 남고 순위·이번 주 수에서만 뺀다(기존 표는 true).
  counted boolean NOT NULL DEFAULT true,
  PRIMARY KEY (product_id, target_kind, target_id, subject_id)
);
CREATE INDEX IF NOT EXISTS lovetree_community_votes_week_idx
  ON lovetree_community_votes (product_id, target_kind, voted_at);

-- #792 4단계 ②. 공개 순간의 무대 배정과 현재 담기를 담는다. 기존 기록과 표는 백필하지 않는다.
-- registration_order는 #792 ①의 겹침 동률을 푸는 순번이다. 최초 공개자가 탈퇴해도 기준은 유지한다.
CREATE TABLE IF NOT EXISTS lovetree_stages (
  product_id text NOT NULL,
  stage_id text NOT NULL DEFAULT gen_random_uuid()::text CHECK (stage_id <> ''),
  registration_order integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  key_version smallint NOT NULL DEFAULT 1 CHECK (key_version = 1),
  platform text NOT NULL CHECK (platform = 'youtube'),
  video_id text COLLATE "C" NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  kind text NOT NULL,
  start_seconds integer,
  end_seconds integer,
  PRIMARY KEY (product_id, stage_id),
  UNIQUE NULLS NOT DISTINCT (product_id, key_version, platform, video_id, kind, start_seconds, end_seconds),
  UNIQUE (product_id, key_version, platform, video_id, kind, stage_id),
  CHECK (
    (kind = 'whole' AND start_seconds IS NULL AND end_seconds IS NULL) OR
    (kind = 'bookmark' AND start_seconds IS NOT NULL AND start_seconds BETWEEN 0 AND 43200 AND end_seconds IS NULL) OR
    (kind = 'range' AND start_seconds IS NOT NULL AND end_seconds IS NOT NULL
      AND start_seconds >= 0 AND start_seconds < end_seconds AND end_seconds <= 43200)
  )
);

-- 같은 입력의 배정은 하나다. 복합 외래 키가 다른 제품·영상·규칙·종류의 기준을 참조하는 것을 막는다.
CREATE TABLE IF NOT EXISTS lovetree_stage_assignments (
  product_id text NOT NULL,
  key_version smallint NOT NULL DEFAULT 1,
  platform text NOT NULL,
  video_id text COLLATE "C" NOT NULL,
  kind text NOT NULL,
  start_seconds integer,
  end_seconds integer,
  stage_id text NOT NULL,
  UNIQUE NULLS NOT DISTINCT (product_id, key_version, platform, video_id, kind, start_seconds, end_seconds),
  FOREIGN KEY (product_id, key_version, platform, video_id, kind, stage_id)
    REFERENCES lovetree_stages (product_id, key_version, platform, video_id, kind, stage_id),
  CHECK (
    (kind = 'whole' AND start_seconds IS NULL AND end_seconds IS NULL) OR
    (kind = 'bookmark' AND start_seconds IS NOT NULL AND start_seconds BETWEEN 0 AND 43200 AND end_seconds IS NULL) OR
    (kind = 'range' AND start_seconds IS NOT NULL AND end_seconds IS NOT NULL
      AND start_seconds >= 0 AND start_seconds < end_seconds AND end_seconds <= 43200)
  )
);

-- 기존 영구표가 가리키는 ID, 고정 기준 구간, 한 번 배정한 입력은 소속 순간이 모두 사라져도 보존한다.
CREATE OR REPLACE FUNCTION lovetree_keep_stage_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Registered stage keys and assignments are immutable' USING ERRCODE = '55000';
END;
$$;
CREATE OR REPLACE TRIGGER lovetree_stages_immutable
  BEFORE UPDATE OR DELETE ON lovetree_stages
  FOR EACH ROW EXECUTE FUNCTION lovetree_keep_stage_identity();
CREATE OR REPLACE TRIGGER lovetree_stage_assignments_immutable
  BEFORE UPDATE OR DELETE ON lovetree_stage_assignments
  FOR EACH ROW EXECUTE FUNCTION lovetree_keep_stage_identity();

-- 공개 소속은 원본 revision이 바뀌면 교체한다. 화면 집계는 현재 볼 수 있는 (소유자, 트리)를 한 번씩 센다.
CREATE TABLE IF NOT EXISTS lovetree_stage_moments (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  moment_id text NOT NULL,
  stage_id text NOT NULL,
  source_revision bigint NOT NULL CHECK (source_revision >= 1),
  PRIMARY KEY (product_id, subject_id, tree_id, moment_id),
  FOREIGN KEY (product_id, stage_id) REFERENCES lovetree_stages (product_id, stage_id),
  FOREIGN KEY (product_id, subject_id) REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lovetree_stage_moments_stage_idx
  ON lovetree_stage_moments (product_id, stage_id, subject_id, tree_id);

-- 현재 담기는 해제할 수 있다. 최초 표의 시각은 기존 lovetree_community_votes가 보관한다.
CREATE TABLE IF NOT EXISTS lovetree_stage_saves (
  product_id text NOT NULL,
  stage_id text NOT NULL,
  subject_id text NOT NULL,
  PRIMARY KEY (product_id, stage_id, subject_id),
  FOREIGN KEY (product_id, stage_id) REFERENCES lovetree_stages (product_id, stage_id)
);
CREATE INDEX IF NOT EXISTS lovetree_stage_saves_subject_idx
  ON lovetree_stage_saves (product_id, subject_id);

-- #1098 2단계(261122): 반응 표에 대상 종류(target_kind)와 순간 id(moment_id)를 덧붙인다.
-- 기존 행은 전부 'tree'(기존 트리 단위 반응)이고 moment_id 는 빈 값이다. 순간 반응은 target_kind='moment'
-- 이고 같은 (공유, 대상 순간, 사람, 종) 조합이 PK로 하나만 남는다(같은 요청 두 번 막기 — idempotency).
CREATE TABLE IF NOT EXISTS lovetree_community_reactions (
  product_id text NOT NULL,
  share_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('heart','like','love','laugh','wow','sad','angry')),
  target_kind text NOT NULL DEFAULT 'tree' CONSTRAINT lovetree_community_reactions_target_kind_check CHECK (target_kind IN ('tree','moment')),
  moment_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, share_id, subject_id, kind, moment_id),
  CONSTRAINT lovetree_community_reactions_target_pair_check CHECK ((target_kind = 'tree' AND moment_id = '') OR (target_kind = 'moment' AND moment_id <> ''))
);

-- Existing deployments created with kind IN ('heart') only. Re-applying
-- schema.sql on them leaves the old CHECK in place, so the wider allowlist
-- must be applied explicitly. The same statement lives in
-- server/db/migrations/community-reaction-kinds-261104.sql (not auto-applied).
DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'lovetree_community_reactions'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%heart%';
  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE lovetree_community_reactions DROP CONSTRAINT %I', constraint_name);
  END IF;
  ALTER TABLE lovetree_community_reactions
    ADD CONSTRAINT lovetree_community_reactions_kind_check
    CHECK (kind IN ('heart','like','love','laugh','wow','sad','angry'));
END
$$;

-- Existing deployments lack the moment-target columns (#1098 2단계). Re-applying
-- schema.sql on them upgrades in place; the same statements live in
-- server/db/migrations/community-moment-targets-261122.sql (not auto-applied).
-- 덧붙이기만 한다 — 기존 행은 그대로 'tree'가 되고 데이터는 옮기거나 지우지 않는다.
DO $$
BEGIN
  IF to_regclass('public.lovetree_community_reactions') IS NULL THEN
    RETURN;
  END IF;
  ALTER TABLE lovetree_community_reactions ADD COLUMN IF NOT EXISTS target_kind text NOT NULL DEFAULT 'tree';
  ALTER TABLE lovetree_community_reactions ADD COLUMN IF NOT EXISTS moment_id text NOT NULL DEFAULT '';
  ALTER TABLE lovetree_community_reactions DROP CONSTRAINT IF EXISTS lovetree_community_reactions_target_kind_check;
  ALTER TABLE lovetree_community_reactions
    ADD CONSTRAINT lovetree_community_reactions_target_kind_check CHECK (target_kind IN ('tree','moment'));
  ALTER TABLE lovetree_community_reactions DROP CONSTRAINT IF EXISTS lovetree_community_reactions_target_pair_check;
  ALTER TABLE lovetree_community_reactions
    ADD CONSTRAINT lovetree_community_reactions_target_pair_check
    CHECK ((target_kind = 'tree' AND moment_id = '') OR (target_kind = 'moment' AND moment_id <> ''));
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_reactions'::regclass
      AND conname = 'lovetree_community_reactions_pkey'
      AND pg_get_constraintdef(oid) NOT LIKE '%moment_id%'
  ) THEN
    EXECUTE 'ALTER TABLE lovetree_community_reactions DROP CONSTRAINT lovetree_community_reactions_pkey';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_reactions'::regclass
      AND conname = 'lovetree_community_reactions_pkey'
      AND pg_get_constraintdef(oid) LIKE '%moment_id%'
  ) THEN
    EXECUTE 'ALTER TABLE lovetree_community_reactions ADD CONSTRAINT lovetree_community_reactions_pkey PRIMARY KEY (product_id, share_id, subject_id, kind, moment_id)';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS lovetree_community_comments (
  product_id text NOT NULL,
  comment_id text NOT NULL,
  share_id text NOT NULL,
  subject_id text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  sec double precision,
  client_key text NOT NULL,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','deleted','hidden')),
  deleted_by_role text CHECK (deleted_by_role IN ('author','tree_owner')),
  target_kind text NOT NULL DEFAULT 'tree' CONSTRAINT lovetree_community_comments_target_kind_check CHECK (target_kind IN ('tree','moment')),
  moment_id text NOT NULL DEFAULT '',
  parent_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  PRIMARY KEY (product_id, comment_id),
  CONSTRAINT lovetree_community_comments_client_target_key UNIQUE (product_id, subject_id, client_key, target_kind, moment_id),
  CONSTRAINT lovetree_community_comments_target_pair_check CHECK ((target_kind = 'tree' AND moment_id = '') OR (target_kind = 'moment' AND moment_id <> '')),
  CONSTRAINT lovetree_community_comments_parent_self_check CHECK (parent_id IS NULL OR parent_id <> comment_id),
  CONSTRAINT lovetree_community_comments_sec_check CHECK (sec IS NULL OR sec >= 0),
  CONSTRAINT lovetree_community_comments_parent_fkey FOREIGN KEY (product_id, parent_id) REFERENCES lovetree_community_comments (product_id, comment_id)
);
-- 기존 삭제 기록은 NULL 그대로 둔다. 새 삭제만 역할을 기록한다.
ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS deleted_by_role text CHECK (deleted_by_role IN ('author','tree_owner'));
-- Existing deployments lack edited_at. The column is nullable so old rows
-- remain valid; the same ALTER lives in
-- server/db/migrations/community-comments-enhance-261104.sql (not auto-applied).
DO $$ BEGIN ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS edited_at timestamptz; END $$;
-- #3376(261227): 댓글의 초를 두는 칸. 비어 있으면(NULL) 초 없이 단 댓글이다. 기존 행과 초가 적힌 옛 댓글의 글은 건드리지 않는다.
-- 같은 문장이 server/db/migrations/community-comment-sec-261227.sql 에도 있다(기존 적용 DB용, 자동 적용 아님).
DO $$
BEGIN
  IF to_regclass('public.lovetree_community_comments') IS NULL THEN
    RETURN;
  END IF;
  ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS sec double precision;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND conname = 'lovetree_community_comments_sec_check'
  ) THEN
    ALTER TABLE lovetree_community_comments
      ADD CONSTRAINT lovetree_community_comments_sec_check CHECK (sec IS NULL OR sec >= 0);
  END IF;
END
$$;
-- #1846 2단계(261201): 답글의 부모 댓글 칸. 비어 있으면 일반 댓글이고, 기존 행은 전부 NULL 이라 그대로 보인다.
-- 같은 문장이 server/db/migrations/community-comment-replies-261201.sql 에도 있다(기존 적용 DB용, 자동 적용 아님).
DO $$
BEGIN
  IF to_regclass('public.lovetree_community_comments') IS NULL THEN
    RETURN;
  END IF;
  ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS parent_id text;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND conname = 'lovetree_community_comments_parent_self_check'
  ) THEN
    ALTER TABLE lovetree_community_comments
      ADD CONSTRAINT lovetree_community_comments_parent_self_check
      CHECK (parent_id IS NULL OR parent_id <> comment_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND conname = 'lovetree_community_comments_parent_fkey'
  ) THEN
    ALTER TABLE lovetree_community_comments
      ADD CONSTRAINT lovetree_community_comments_parent_fkey
      FOREIGN KEY (product_id, parent_id) REFERENCES lovetree_community_comments (product_id, comment_id);
  END IF;
END
$$;
CREATE INDEX IF NOT EXISTS lovetree_community_comments_parent_idx
  ON lovetree_community_comments (product_id, parent_id) WHERE parent_id IS NOT NULL;
-- #1098 2단계(261122): 댓글 표에도 대상 칸을 덧붙인다(기존 행은 'tree'). 같은 idempotency 키라도
-- 대상이 다르면(트리 댓글 vs 순간 댓글, 순간이 다르면) 다른 요청이므로 유일 제약도 대상까지 본다.
DO $$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.lovetree_community_comments') IS NULL THEN
    RETURN;
  END IF;
  ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS target_kind text NOT NULL DEFAULT 'tree';
  ALTER TABLE lovetree_community_comments ADD COLUMN IF NOT EXISTS moment_id text NOT NULL DEFAULT '';
  ALTER TABLE lovetree_community_comments DROP CONSTRAINT IF EXISTS lovetree_community_comments_target_kind_check;
  ALTER TABLE lovetree_community_comments
    ADD CONSTRAINT lovetree_community_comments_target_kind_check CHECK (target_kind IN ('tree','moment'));
  ALTER TABLE lovetree_community_comments DROP CONSTRAINT IF EXISTS lovetree_community_comments_target_pair_check;
  ALTER TABLE lovetree_community_comments
    ADD CONSTRAINT lovetree_community_comments_target_pair_check
    CHECK ((target_kind = 'tree' AND moment_id = '') OR (target_kind = 'moment' AND moment_id <> ''));
  -- 옛 유일 제약(3칸)은 자동 이름이 63자에 잘려('…_client_ke…') 이름 추측으로는 못 지운다 —
  -- 정의가 UNIQUE (product_id, subject_id, client_key) 인 것을 찾아 지운다(뒷수습 마이그레이션과 같은 방식).
  FOR constraint_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) ~ '^UNIQUE \(product_id, subject_id, client_key\)$'
  LOOP
    EXECUTE format('ALTER TABLE lovetree_community_comments DROP CONSTRAINT %I', constraint_name);
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lovetree_community_comments'::regclass
      AND conname = 'lovetree_community_comments_client_target_key'
  ) THEN
    EXECUTE 'ALTER TABLE lovetree_community_comments ADD CONSTRAINT lovetree_community_comments_client_target_key UNIQUE (product_id, subject_id, client_key, target_kind, moment_id)';
  END IF;
END
$$;
CREATE INDEX IF NOT EXISTS lovetree_community_comments_share_idx
  ON lovetree_community_comments (product_id, share_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_community_comments_moment_idx
  ON lovetree_community_comments (product_id, share_id, moment_id, created_at DESC);

-- #1098 3단계(261122): 내 소식 읽음 시각. 계정(제품+사람)마다 한 줄 — 목록을 연 시점까지 읽음으로 본다.
-- 같은 문장이 server/db/migrations/community-my-news-reads-261122.sql 에도 있다(기존 적용 DB용, 자동 적용 아님).
CREATE TABLE IF NOT EXISTS lovetree_community_my_news_reads (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

CREATE TABLE IF NOT EXISTS lovetree_community_reports (
  product_id text NOT NULL,
  report_id text NOT NULL,
  share_id text NOT NULL,
  reporter_subject_id text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  client_key text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  comment_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text,
  PRIMARY KEY (product_id, report_id),
  UNIQUE (product_id, reporter_subject_id, client_key)
);
-- #1098 2단계(261122): 순간 댓글 신고는 같은 신고 표·운영센터 길을 쓰고, 어떤 댓글인지 comment_id 로 붙인다.
-- 기존 신고(트리 신고)는 comment_id 없음(NULL) — 처리(숨기기)는 트리를 숨기던 기존 규칙 그대로다.
DO $$ BEGIN ALTER TABLE lovetree_community_reports ADD COLUMN IF NOT EXISTS comment_id text; END $$;
-- #2351 2단계: 순간 자체 신고는 moment_id 로 붙인다(마이그레이션 moment-report-261208와 같은 내용).
-- 대상 종류는 moment_id 있으면 'moment', comment_id 있으면 'comment'(순간 댓글), 둘 다 없으면 'share'(트리)이다.
DO $$ BEGIN ALTER TABLE lovetree_community_reports ADD COLUMN IF NOT EXISTS moment_id text; END $$;
CREATE INDEX IF NOT EXISTS lovetree_community_reports_moment_idx
  ON lovetree_community_reports (product_id, share_id, moment_id);

CREATE TABLE IF NOT EXISTS lovetree_community_blocks (
  product_id text NOT NULL,
  blocker_subject_id text NOT NULL,
  blocked_subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, blocker_subject_id, blocked_subject_id),
  CHECK (blocker_subject_id <> blocked_subject_id)
);

-- #1426 quiet follows. Only the follower can read this relationship; never expose totals.
CREATE TABLE IF NOT EXISTS lovetree_community_follows (
  product_id text NOT NULL,
  follower_subject_id text NOT NULL,
  followee_subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, follower_subject_id, followee_subject_id),
  CHECK (follower_subject_id <> followee_subject_id)
);
CREATE INDEX IF NOT EXISTS lovetree_community_follows_followee_idx
  ON lovetree_community_follows (product_id, followee_subject_id);

CREATE TABLE IF NOT EXISTS lovetree_community_hidden_shares (
  product_id text NOT NULL,
  share_id text NOT NULL,
  report_id text,
  hidden_by text NOT NULL,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, share_id)
);

CREATE TABLE IF NOT EXISTS lovetree_community_moderation_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  report_id text,
  target_type text NOT NULL DEFAULT 'report' CHECK (target_type IN ('report','share','comment')),
  target_id text,
  action text NOT NULL CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment')),
  actor_subject_id text NOT NULL,
  reason text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE lovetree_community_moderation_audit ALTER COLUMN report_id DROP NOT NULL;
ALTER TABLE lovetree_community_moderation_audit ADD COLUMN IF NOT EXISTS target_type text NOT NULL DEFAULT 'report';
ALTER TABLE lovetree_community_moderation_audit ADD COLUMN IF NOT EXISTS target_id text;
ALTER TABLE lovetree_community_moderation_audit DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit ADD CONSTRAINT lovetree_community_moderation_audit_action_check CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment'));
ALTER TABLE lovetree_community_moderation_audit DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_target_type_check;
ALTER TABLE lovetree_community_moderation_audit ADD CONSTRAINT lovetree_community_moderation_audit_target_type_check CHECK (target_type IN ('report','share','comment'));
CREATE INDEX IF NOT EXISTS lovetree_community_moderation_audit_retention_idx
  ON lovetree_community_moderation_audit (changed_at, id);
-- #2351 1단계: 사유 칸과 순간 대상·복원 동작을 더한다(마이그레이션 moderation-moment-hide-261208와 같은 내용).
ALTER TABLE lovetree_community_moderation_audit ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE lovetree_community_moderation_audit DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit ADD CONSTRAINT lovetree_community_moderation_audit_action_check CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment'));
ALTER TABLE lovetree_community_moderation_audit DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_target_type_check;
ALTER TABLE lovetree_community_moderation_audit ADD CONSTRAINT lovetree_community_moderation_audit_target_type_check CHECK (target_type IN ('report','share','comment','moment'));

-- #2351 1단계: 순간 하나를 숨긴 판정 표(트리 숨김 표와 같은 모양). 저장 문서에는 표식을 넣지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_community_hidden_moments (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  moment_id text NOT NULL,
  hidden_by text NOT NULL,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, tree_id, moment_id)
);
CREATE INDEX IF NOT EXISTS lovetree_community_hidden_moments_tree_idx
  ON lovetree_community_hidden_moments (product_id, subject_id, tree_id);

-- #2351 3단계: 회원 제재 상태와 강제 탈퇴 이메일 차단(마이그레이션 member-sanctions-261208와 같은 내용).
CREATE TABLE IF NOT EXISTS lovetree_community_member_sanctions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('warn','restrict_write','suspend','suspend_permanent','force_withdraw','lift')),
  reason text,
  ends_at timestamptz,
  email_hash char(64),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_community_member_sanctions_subject_idx
  ON lovetree_community_member_sanctions (product_id, subject_id, id DESC);
CREATE TABLE IF NOT EXISTS lovetree_community_sanctioned_emails (
  product_id text NOT NULL,
  email_hash char(64) NOT NULL,
  blocked_by text NOT NULL,
  blocked_at timestamptz NOT NULL DEFAULT now(),
  lifted_at timestamptz,
  lifted_by text,
  PRIMARY KEY (product_id, email_hash)
);
-- #2351 3단계 보완: 제재 이의 신청(마이그레이션 member-sanctions-appeals-261210와 같은 내용).
CREATE TABLE IF NOT EXISTS lovetree_community_sanction_appeals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  sanction_id bigint NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
  decision_reason text CHECK (decision_reason IS NULL OR char_length(decision_reason) <= 500),
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, sanction_id)
);
CREATE INDEX IF NOT EXISTS lovetree_community_sanction_appeals_list_idx
  ON lovetree_community_sanction_appeals (product_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_community_sanction_appeals_subject_idx
  ON lovetree_community_sanction_appeals (product_id, subject_id, id DESC);
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction','appeal_accepted','appeal_rejected'));
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_target_type_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_target_type_check
  CHECK (target_type IN ('report','share','comment','moment','member'));

-- #2382: 일반 탈퇴 30일 복구 기간. 자료는 지우지 않고 숨긴다. 30일이 지나면 기존 삭제 경로가 지운다.
CREATE TABLE IF NOT EXISTS lovetree_account_delete_pending (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  subject_hash char(64) NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_hash)
);
CREATE INDEX IF NOT EXISTS lovetree_account_delete_pending_requested_idx
  ON lovetree_account_delete_pending (product_id, requested_at, subject_hash);

-- #2382: 일반 탈퇴 이메일 해시 90일 보관(탈퇴·재가입 반복 확인용, 마이그레이션 account-delete-email-hash-261209와 같은 내용).
-- 이메일 원문은 넣지 않고 해시만 남긴다. 강제 탈퇴 차단 표와는 섞지 않는다 — 이 표는 막는 용도가 아니다.
CREATE TABLE IF NOT EXISTS lovetree_account_delete_email_hashes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  email_hash char(64) NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_account_delete_email_hashes_lookup_idx
  ON lovetree_account_delete_email_hashes (product_id, email_hash, requested_at);

-- 2026-11-03 계정 탈퇴. 남기는 기록은 사용자 id 해시와 시각뿐이다(이메일·subject 원문 저장 금지).
-- 이 행이 있으면 그 계정의 옛 세션은 인증 경계에서 거부되고, 저장·공유·커뮤니티 데이터는 남지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_account_deletions (
  product_id text NOT NULL,
  subject_hash char(64) NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_hash)
);

-- 2026-11-11 계정 이메일. 공통 로그인 토큰 교환 응답의 사용자 정보(profile.email)를
-- 로그인 콜백이 검증된 access 토큰의 account_id와 함께 이 표에 모아 둔다(서버끼리만 쓰는
-- 내부 경로 /internal/account/email, 공개 프록시 목록 밖). 확인·복구에 쓰고, 삭제 시 함께 지운다.
-- 2026-11-15 (#655 2차): created_at = 러브트리 첫 로그인 시각(가입일). upsert 는 이 칸을 갱신하지
-- 않는다 — 두 번째 로그인부터는 updated_at 만 바뀐다. 기존 행 채우기는 migrations 쪽에서 했다.
CREATE TABLE IF NOT EXISTS lovetree_account_emails (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  email text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

-- #2166: 인증된 요청에서 확인한 계정과 처음·마지막 시각을 기록한다.
CREATE TABLE IF NOT EXISTS lovetree_account_seen (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  PRIMARY KEY (product_id, subject_id),
  CHECK (last_seen_at >= first_seen_at)
);

CREATE INDEX IF NOT EXISTS lovetree_account_seen_first_idx
  ON lovetree_account_seen (product_id, first_seen_at DESC, subject_id);

-- 2026-11-30 공개 아이디(핸들). 공개 화면에는 이 값만 내보내고 이메일·실명·내부 id는 내보내지 않는다.
--   source: chosen=직접 골랐다, random=gardener-4821 꼴로 받았다. changed_at은 직접 고른 마지막 시각이다.
--   대소문자 무시 unique는 lower(handle) 색인이 맡고, 모양은 CHECK가 막는다. 기존 회원은
--   scripts/backfill-handles.mjs 로 채운다(마이그레이션은 표만 만든다).
CREATE TABLE IF NOT EXISTS lovetree_account_handles (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  -- 직접 고른 아이디는 밑줄만, 시스템이 만든 gardener-4821 꼴은 하이픈을 쓴다.
  handle text NOT NULL CHECK (handle ~ '^[a-z0-9][a-z0-9_-]{2,19}$'),
  source text NOT NULL CHECK (source IN ('chosen','random')),
  created_at timestamptz NOT NULL DEFAULT now(),
  changed_at timestamptz,
  PRIMARY KEY (product_id, subject_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS lovetree_account_handles_handle_key
  ON lovetree_account_handles (product_id, lower(handle));
-- #3213: 회원이 고른 캐릭터(마이그레이션 account-handles-character-261225 와 같은 내용). NULL 은 아직 고르지 않음이다.
ALTER TABLE lovetree_account_handles ADD COLUMN IF NOT EXISTS character_id text;
ALTER TABLE lovetree_account_handles DROP CONSTRAINT IF EXISTS lovetree_account_handles_character_check;
ALTER TABLE lovetree_account_handles ADD CONSTRAINT lovetree_account_handles_character_check
  CHECK (character_id IS NULL OR character_id IN ('wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind'));

-- Short-lived replay IDs for signed cross-service deletion calls. No account identifier is stored.
CREATE TABLE IF NOT EXISTS lovetree_account_delete_rpc_requests (
  service_id text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS lovetree_account_delete_rpc_requests_expiry_idx
  ON lovetree_account_delete_rpc_requests (expires_at);

-- 2026-11-14 고객 의견 창구 (#540). 로그인·로그아웃 모두 보낼 수 있고, 로그아웃이면 subject_id를 비운다.
-- 개인 정보(이메일·전화번호 꼴)는 저장 전에 가린다. 화면 그림 첨부는 2차로 미룬다.
-- 상태: 받음(received) / 확인 중(reviewing) / 고침(fixed) / 다음에(later) / 닫음(closed — 목록 기본에서 숨긴다, #564).
-- 종류: 이상해요(bug) / 불편해요(inconvenient) / 기능 제안(feature) / 그 밖에(other).
CREATE TABLE IF NOT EXISTS lovetree_feedback (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text,
  kind text NOT NULL DEFAULT 'opinion' CHECK (kind IN ('opinion','journal')),
  category text NOT NULL CHECK (category IN ('bug','inconvenient','feature','other')),
  title text,
  body text NOT NULL CHECK ((kind = 'journal' AND char_length(body) BETWEEN 1 AND 8000) OR (kind <> 'journal' AND char_length(body) BETWEEN 1 AND 2000)),
  score smallint CHECK (score IS NULL OR (score BETWEEN 1 AND 5)),
  journal_date date,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','reviewing','fixed','later','closed')),
  memo text,
  issue_number text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_feedback_recent_idx
  ON lovetree_feedback (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_feedback_status_idx
  ON lovetree_feedback (product_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_feedback_kind_idx
  ON lovetree_feedback (product_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_feedback_journal_idx
  ON lovetree_feedback (product_id, subject_id, journal_date);

-- 게시판 답글. 고객에게 보이는 답변(customer)과 내부 메모(internal).
-- status·edited_at: 고객이 자기 덧붙임을 고치거나 지울 때 쓴다(커뮤니티 댓글과 같은 방식 —
-- 지우기는 실제 삭제가 아니라 status='deleted'. 기존 행은 기본 'visible').
CREATE TABLE IF NOT EXISTS lovetree_feedback_replies (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  post_id bigint NOT NULL,
  author_type text NOT NULL CHECK (author_type IN ('customer','internal')),
  author_subject_id text,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  ops_reply_id text
);
CREATE INDEX IF NOT EXISTS lovetree_feedback_replies_post_idx
  ON lovetree_feedback_replies (product_id, post_id, created_at);

-- #1211: 운영센터에서 받은 일 키를 처리 결과와 같은 거래로 저장한다.
CREATE TABLE IF NOT EXISTS lovetree_feedback_ingest_events (
  product_id text NOT NULL,
  event_key text NOT NULL CHECK (event_key ~ '^[A-Za-z0-9_-]{16,128}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id,event_key)
);

-- #1190: 공용 운영센터로 보낼 줄. 의견 id·종류·일 키를 묶어 같은 일을 두 번 넣지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_feedback_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  feedback_id bigint NOT NULL,
  event_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('new','append','status')),
  payload jsonb NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, feedback_id, kind, event_key)
);
CREATE INDEX IF NOT EXISTS lovetree_feedback_outbox_due_idx
  ON lovetree_feedback_outbox (status, next_attempt_at) WHERE status = 'pending';

-- AI 고객 페르소나 소개. 관리자가 쓰고 고친다.
CREATE TABLE IF NOT EXISTS lovetree_ai_personas (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  name text NOT NULL,
  intro jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

-- 운영센터 고객 열람 기록(261116 대표 결정). 관리자가 고객 자세히 판을 열 때마다 한 줄.
-- 90일 자동 삭제 대상(access-log-retention-postgres.js 의 ACCESS_LOG_RETENTION_TARGETS).
-- 자세한 것은 server/db/migrations/admin-customer-views-261116.sql 과 같다.
CREATE TABLE IF NOT EXISTS lovetree_admin_customer_views (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  customer_subject_id text NOT NULL,
  admin_subject_id text NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_admin_customer_views_retention_idx
  ON lovetree_admin_customer_views (viewed_at, id);
CREATE INDEX IF NOT EXISTS lovetree_admin_customer_views_customer_idx
  ON lovetree_admin_customer_views (product_id, customer_subject_id, viewed_at DESC);

-- 자세한 것은 server/db/migrations/persona-keys-261203.sql 과 같다.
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

-- #1163(#1068 2단계): 보임 쪽 공유 동기화 실패 표식 — 계정당 한 줄. 보임 동기화가 저장 응답 뒤에
-- 실패하면 표식을 남기고, 표식이 있는 계정은 다음 저장·조회 요청에서 보임 동기화를 다시 시도해
-- 성공하면 해제한다. (server/db/migrations/share-show-pending-261122.sql 과 같은 모양.)
CREATE TABLE IF NOT EXISTS lovetree_share_show_pending (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

-- #1443: 공유별 누적 방문 수와 단기 중복 방지 자료를 분리한다.
CREATE TABLE IF NOT EXISTS lovetree_share_visits (
  product_id text NOT NULL,
  share_id text NOT NULL,
  visits bigint NOT NULL DEFAULT 0 CHECK (visits >= 0),
  PRIMARY KEY (product_id, share_id),
  FOREIGN KEY (product_id, share_id) REFERENCES lovetree_shares (product_id, share_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS lovetree_share_visit_dedup (
  product_id text NOT NULL,
  share_id text NOT NULL,
  visitor_hash text NOT NULL CHECK (visitor_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (product_id, share_id, visitor_hash),
  FOREIGN KEY (product_id, share_id) REFERENCES lovetree_shares (product_id, share_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lovetree_share_visit_dedup_expiry_idx
  ON lovetree_share_visit_dedup (expires_at);

CREATE TABLE IF NOT EXISTS lovetree_notices (
  id text PRIMARY KEY,
  product_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('service','maintenance','terms','account','feature','guide')),
  priority text NOT NULL CHECK (priority IN ('info','important','critical')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 40),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000 AND body !~ '[<>]'),
  link_label text,
  link_path text,
  audience text NOT NULL CHECK (char_length(audience) BETWEEN 1 AND 500),
  channels jsonb NOT NULL DEFAULT '["list"]'::jsonb CHECK (channels ? 'list'),
  pinned boolean NOT NULL DEFAULT false,
  dismissible boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','ended')),
  created_by char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, id),
  CHECK ((link_label IS NULL) = (link_path IS NULL)),
  CHECK (link_path IS NULL OR (link_path LIKE '/%' AND link_path NOT LIKE '//%')),
  CHECK (NOT (channels ? 'banner') OR ends_at IS NOT NULL),
  CHECK (dismissible OR priority = 'critical'),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS lovetree_notice_receipts (
  product_id text NOT NULL,
  notice_id text NOT NULL,
  subject_id text NOT NULL,
  seen_at timestamptz,
  dismissed_at timestamptz,
  clicked_at timestamptz,
  PRIMARY KEY (product_id, notice_id, subject_id),
  FOREIGN KEY (product_id, notice_id) REFERENCES lovetree_notices (product_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lovetree_notice_receipts_subject_idx
  ON lovetree_notice_receipts (product_id, subject_id);
CREATE TABLE IF NOT EXISTS lovetree_notice_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  notice_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('create','patch','live','end')),
  actor_hash char(64) NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_notice_audit_retention_idx
  ON lovetree_notice_audit (changed_at, id);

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
  WHERE status='active' AND moment_count>=2;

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

-- #1918 40번: 회원의 '그만 보기' 목록(서버 저장). 행 하나 = 항목 하나(트리·순간·기록자·댓글). 개수 상한은 두지 않는다.
-- #3135: 댓글 종류를 더한다(마이그레이션 viewer-hides-comment-261223.sql 과 같은 내용). 있던 행은 바꾸지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_viewer_hides (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL,
  item_id text NOT NULL CHECK (length(item_id) BETWEEN 1 AND 256),
  title text NOT NULL DEFAULT '' CHECK (length(title) <= 120),
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, kind, item_id),
  CONSTRAINT lovetree_viewer_hides_kind_check CHECK (kind IN ('tree','moment','owner','comment'))
);
ALTER TABLE lovetree_viewer_hides DROP CONSTRAINT IF EXISTS lovetree_viewer_hides_kind_check;
ALTER TABLE lovetree_viewer_hides
  ADD CONSTRAINT lovetree_viewer_hides_kind_check
  CHECK (kind IN ('tree','moment','owner','comment'));

-- #1323: 공개 트리 하나에 대한 누적 담기 횟수만 보관한다. 누가 담았는지는 저장하지 않는다.
-- 기존 설치는 migrations/tree-save-counts-261205.sql 로 같은 표를 만든다.
CREATE TABLE IF NOT EXISTS lovetree_tree_save_counts (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  save_count bigint NOT NULL DEFAULT 0 CHECK (save_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, tree_id)
);

-- #2246: AI 회원 반응 받기 설정. 행이 없으면 기본 받음(true)이다.
-- 기존 설치는 migrations/ai-reactions-261208.sql 로 같은 표를 만든다.
CREATE TABLE IF NOT EXISTS lovetree_ai_reaction_prefs (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  receive_ai boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);
-- #2249(아이디어 2): 받는 범위(all 모두 받기 · no_comments 댓글은 빼기). 기존 설치는 migrations/ai-reaction-scope-261210.sql 로 같은 칸을 더한다.
ALTER TABLE lovetree_ai_reaction_prefs
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'all'
  CHECK (scope IN ('all', 'no_comments'));

-- #2369: 영상 id별 자동 태그 결과. 창구(scout_draft)는 영상마다 한 번만 묻고 결과를 모두가 같이 쓴다.
-- tags에는 창구가 돌려준 {key,type,label}만 저장한다(key는 후보 내용 해시 규칙). 회원 정보는 넣지 않는다.
-- 기존 migrations/video-auto-tags-261209.sql 과 같은 표를 만든다.
CREATE TABLE IF NOT EXISTS lovetree_video_auto_tags (
  video_id text NOT NULL,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'unavailable')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  catalog_version text NOT NULL DEFAULT '',
  next_attempt_at timestamptz,
  checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id)
);

CREATE INDEX IF NOT EXISTS lovetree_video_auto_tags_due_idx
  ON lovetree_video_auto_tags (status, next_attempt_at);

-- #2441: 사용자 글 AI 번역 — 공개 글 언어 판별·공용 번역 캐시·하루 사용량. 원문은 저장하지 않는다.
-- 기존 설치는 migrations/text-translations-261210.sql 로 같은 표를 만든다(운영 DB 반영은 대표 승인 뒤).
-- 공개 글의 AI 언어 판별 캐시. 원문 자체는 저장하지 않는다(글 종류·번호·내용 해시만).
-- 1단계 코드는 아직 이 표를 쓰지 않는다 — 글자 규칙으로 판별되지 않는 글을 AI로 판별하는 단계(#2441 설계 §2.3)에서 쓴다.
CREATE TABLE IF NOT EXISTS lovetree_text_language_detections (
  product_id text NOT NULL,
  author_subject_id text NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('tree_title','moment_title','moment_note','comment')),
  source_id text NOT NULL,
  source_hash char(64) NOT NULL,
  detector_version text NOT NULL DEFAULT 'b14-detect-v1',
  source_language text NOT NULL CHECK (source_language ~ '^[a-z]{2,3}$'),
  confidence numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, author_subject_id, source_kind, source_id, source_hash, detector_version),
  CHECK (
    (source_language = 'und' AND confidence IS NULL)
    OR (source_language <> 'und' AND confidence >= 0 AND confidence <= 1)
  )
);
CREATE INDEX IF NOT EXISTS lovetree_text_language_source_idx
  ON lovetree_text_language_detections (product_id, author_subject_id, source_kind, source_id);

-- 같은 원문·대상 언어·번역 버전은 한 번만 만들고 모두가 같이 쓴다(공용 번역 캐시).
-- pending 은 번역을 만드는 중인 줄(60초 임대)이고, ready 가 되면 번역문이 들어간다.
CREATE TABLE IF NOT EXISTS lovetree_text_translations (
  product_id text NOT NULL,
  author_subject_id text NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('tree_title','moment_title','moment_note','comment')),
  source_id text NOT NULL,
  source_hash char(64) NOT NULL,
  target_lang text NOT NULL CHECK (target_lang ~ '^[a-z]{2,3}$'),
  translator_version text NOT NULL DEFAULT 'b14-translate-v1',
  source_language text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready')),
  translated_text text,
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, translator_version),
  CHECK (char_length(source_hash) = 64),
  CHECK (char_length(translated_text) BETWEEN 1 AND 4000 OR translated_text IS NULL),
  CHECK (
    (status = 'pending' AND translated_text IS NULL AND lease_expires_at IS NOT NULL)
    OR (status = 'ready' AND translated_text IS NOT NULL AND source_language IS NOT NULL AND lease_expires_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS lovetree_text_translations_source_idx
  ON lovetree_text_translations (product_id, author_subject_id, source_kind, source_id);

-- KST 날짜를 서비스가 계산해 넣는다. pending+used 로 동시 요청의 상한을 검사한다.
-- subject_hash 는 계정 번호의 SHA-256 요약값이다(계정 번호 원문은 넣지 않는다). 새 번역 호출만 센다 — 저장된 번역을 읽는 것은 세지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_translation_daily_usage (
  product_id text NOT NULL,
  usage_day date NOT NULL,
  scope text NOT NULL CHECK (scope IN ('site','requester')),
  subject_hash text NOT NULL DEFAULT '',
  pending_calls integer NOT NULL DEFAULT 0 CHECK (pending_calls >= 0),
  used_calls integer NOT NULL DEFAULT 0 CHECK (used_calls >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, usage_day, scope, subject_hash),
  CHECK (
    (scope = 'site' AND subject_hash = '')
    OR (scope = 'requester' AND char_length(subject_hash) = 64)
  )
);

-- #2407 2단계: 날짜별 사용량 합계. 개인 단위 기록은 두지 않고 합계만 쌓는다(회원 id·이메일 없음).
-- day는 한국 날짜(Asia/Seoul) 'YYYY-MM-DD'다. 기존 migrations/usage-daily-261210.sql 과 같은 모양이다.
CREATE TABLE IF NOT EXISTS lovetree_usage_daily (
  product_id text NOT NULL,
  day text NOT NULL CHECK (day ~ '^\d{4}-\d{2}-\d{2}$'),
  metric text NOT NULL,
  count bigint NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (product_id, day, metric)
);

-- #2824 C단계: 사람 프로필(대표 트리·한마디) 표와 한마디 숨김 처리 기록 허용값(마이그레이션 people-profiles-261218과 같은 내용).
-- 실명·연락처는 넣지 않는다. 대표 트리가 지금 둘러보기에 나올 수 없으면 읽을 때 자동 대표로 돌아간다(저장값은 남긴다).
CREATE TABLE IF NOT EXISTS lovetree_people_profiles (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  rep_tree_id text,
  bio text,
  text_hidden_at timestamptz,
  text_hidden_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_people_profiles_bio_len CHECK (bio IS NULL OR char_length(bio) <= 60)
);
COMMENT ON TABLE lovetree_people_profiles IS
  'Owner-chosen public profile bits (#2824). Never store real names or contact details here.';
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction','appeal_accepted','appeal_rejected','hide_profile_text','restore_profile_text'));

-- #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록 표(마이그레이션 v5-plays-261218과 같은 내용). 5 전용 — 4.1 은 읽지 않는다.
-- 실명·연락처는 넣지 않는다. 주인(subject_id)만 읽는다. 탈퇴 때 subject_id 로 지운다(ACCOUNT_USER_TABLES).
-- tree_id: 결과를 심은 워크스페이스 트리 번호(NULL = 안 심음, 30일 뒤 정리). client_key: 한 번용 열쇠(같은 판을 두 번 보내도 한 줄).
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

-- #3000 묶음 E·F: 2판 새 놀이 7종이 저장하는 값(마이그레이션 v5-plays-share-v2-261220과 같은 내용).
-- 기존 줄은 기본값 그대로 남는다. data 상한 API 20,000바이트·표 CHECK 24,000바이트.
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

-- #3000 묶음 C: 러브트리 5(/v5/) 트리 전용 값 표(마이그레이션 v5-tree-extras-261220과 같은 내용). 5 전용 — 4.1 은 읽지 않는다.
-- 실명·연락처는 넣지 않는다. 주인(subject_id)만 쓰고, 공개 읽기는 4.x 공개 규칙으로 거른다.
-- 트리별 표가 없으므로 (product_id, subject_id) → lovetree_workspaces 외래키(ON DELETE CASCADE)로 계정·작업공간 삭제 때 함께 지운다.
-- 트리 하나만 지우면 워크스페이스 저장 뒤처리(workspace-after-commit)가 없는 tree_id 줄을 지운다.
-- 기념일은 날짜 칸(anniversary_date). 확장용 json 한 칸(extra)에 kind·play·looks·loose·moments 를 담는다(API 상한 512KiB, CHECK 1MiB).
CREATE TABLE IF NOT EXISTS lovetree_v5_tree_extras (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  skin text NOT NULL DEFAULT '',
  genre text NOT NULL DEFAULT '',
  memo_open boolean NOT NULL DEFAULT false,
  memo_take boolean NOT NULL DEFAULT false,
  anniversary_date date,
  stay_moment_key text NOT NULL DEFAULT '',
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, tree_id),
  CONSTRAINT lovetree_v5_tree_extras_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_tree_extras_tree_len CHECK (tree_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  CONSTRAINT lovetree_v5_tree_extras_skin_check CHECK (
    skin IN ('', 'love', 'bloom', 'vine', 'list', 'mind', 'index', 'cells', 'board',
             'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'path', 'play', 'shorts',
             'blossom', 'starry')
  ),
  CONSTRAINT lovetree_v5_tree_extras_genre_check CHECK (
    genre IN ('', 'night', 'romance', 'thriller', 'comedy', 'fantasy', 'music')
  ),
  CONSTRAINT lovetree_v5_tree_extras_memo_take CHECK (NOT memo_take OR memo_open),
  CONSTRAINT lovetree_v5_tree_extras_stay_len CHECK (stay_moment_key ~ '^([A-Za-z0-9_-]{1,80})?$'),
  CONSTRAINT lovetree_v5_tree_extras_anniversary CHECK (
    anniversary_date IS NULL OR anniversary_date BETWEEN DATE '1900-01-01' AND DATE '2100-12-31'
  ),
  CONSTRAINT lovetree_v5_tree_extras_extra_shape CHECK (
    jsonb_typeof(extra) = 'object' AND octet_length(extra::text) <= 1048576
  )
);
COMMENT ON TABLE lovetree_v5_tree_extras IS
  'LoveTree 5 per-tree extras (#3000). Owner-only writes; public reads follow 4.x share rules. Never store real names or contact details.';

-- #3000 묶음 E·F: 놀이 수·2인 방·축하 공유 상태(마이그레이션 v5-plays-share-v2-261220과 같은 내용).
-- 5 전용 표다. 계정 삭제 때 subject_id 기준으로 지운다(ACCOUNT_USER_TABLES).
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

-- #3000 묶음 D: 러브트리 5(/v5/) 사람 모으기·빠졌다 표 둘(마이그레이션 v5-people-261220 과 같은 내용). 5 전용 — 4.1 은 읽지 않는다.
-- 5 전용 표다 — 4.1 은 이 표를 읽지 않는다. 실명·연락처는 넣지 않는다. 로그인한 주인(subject_id)만 쓰고,
-- 공개 읽기는 4.x 공개 규칙(공개 아이디가 있는 회원만·차단 양쪽·숨김·제재·탈퇴 제외)을 따른다.
-- 계정·작업공간 삭제 때 함께 지워지도록 (product_id, subject_id) → lovetree_workspaces 외래키(ON DELETE CASCADE).
-- person_id 는 화면의 고정 인물 이름표(예: karina)다. 24자 이하 소문자·숫자·밑줄·빼기만 받는다.
-- 하루 한 번[빠졌다]는 (주인, 사람, 날짜) 기본키로 한 번만 남는다 — 방문자 번호 같은 자기신고 신원은 저장하지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_v5_collects (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  person_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, person_id),
  CONSTRAINT lovetree_v5_collects_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_collects_person_len CHECK (person_id ~ '^[a-z0-9_-]{1,24}$')
);
CREATE INDEX IF NOT EXISTS lovetree_v5_collects_person_idx
  ON lovetree_v5_collects (product_id, person_id, created_at);
COMMENT ON TABLE lovetree_v5_collects IS
  'LoveTree 5 person collects (#3000). Owner-only writes; public list of collectors uses public handles only. Never store real names or contact details.';

CREATE TABLE IF NOT EXISTS lovetree_v5_falls (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  person_id text NOT NULL,
  day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, person_id, day),
  CONSTRAINT lovetree_v5_falls_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_falls_person_len CHECK (person_id ~ '^[a-z0-9_-]{1,24}$'),
  CONSTRAINT lovetree_v5_falls_day_range CHECK (day BETWEEN DATE '2020-01-01' AND DATE '2100-12-31')
);
CREATE INDEX IF NOT EXISTS lovetree_v5_falls_day_idx
  ON lovetree_v5_falls (product_id, day, person_id);
COMMENT ON TABLE lovetree_v5_falls IS
  'LoveTree 5 daily fell-for counts (#3000). One per account, person and day. Public reads are counts only (no identities). Never store real names or contact details.';


-- #3021: 놀이 공개 범위 + 발견 게시물·반응(마이그레이션 v5-discovery-261221과 같은 내용).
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

-- #3021 5번(세계 첫눈): 대상 나라·반했어 시점·반응한 사람 나라 공개 동의(마이그레이션 v5-first-sight-261221 과 같은 내용).
ALTER TABLE lovetree_v5_discoveries ADD COLUMN IF NOT EXISTS target_country text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_discoveries_country_check' AND conrelid = 'lovetree_v5_discoveries'::regclass) THEN
    ALTER TABLE lovetree_v5_discoveries ADD CONSTRAINT lovetree_v5_discoveries_country_check
      CHECK (target_country = '' OR target_country ~ '^[a-z]{2}$');
  END IF;
END
$$;

ALTER TABLE lovetree_v5_discovery_reactions ADD COLUMN IF NOT EXISTS sec integer;
ALTER TABLE lovetree_v5_discovery_reactions ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_discovery_reactions_sec_range' AND conrelid = 'lovetree_v5_discovery_reactions'::regclass) THEN
    ALTER TABLE lovetree_v5_discovery_reactions ADD CONSTRAINT lovetree_v5_discovery_reactions_sec_range
      CHECK (sec IS NULL OR sec BETWEEN 0 AND 43200);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_discovery_reactions_country_check' AND conrelid = 'lovetree_v5_discovery_reactions'::regclass) THEN
    ALTER TABLE lovetree_v5_discovery_reactions ADD CONSTRAINT lovetree_v5_discovery_reactions_country_check
      CHECK (country = '' OR country ~ '^[a-z]{2}$');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS lovetree_v5_country_consents (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  country_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_v5_country_consents_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE
);
COMMENT ON TABLE lovetree_v5_country_consents IS
  'LoveTree 5 country public consent (#3021 world first sight). Off by default; reactor country is stored only when on. Never derive country from location.';

-- #3021 6번(취향 월드컵 작품): 월드컵 표와 참여 기록 표(마이그레이션 v5-cups-261221 과 같은 내용).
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

-- #3063: 이야기책 사본(마이그레이션 v5-story-books-261223 과 같은 내용).
CREATE TABLE IF NOT EXISTS lovetree_v5_story_books (
  product_id text NOT NULL,
  book_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  book jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz,
  PRIMARY KEY (product_id, book_id),
  CONSTRAINT lovetree_v5_story_books_id_len CHECK (book_id ~ '^sb\.[A-Za-z0-9_-]{43}$'),
  CONSTRAINT lovetree_v5_story_books_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_story_books_book_shape CHECK (
    jsonb_typeof(book) = 'object' AND octet_length(book::text) <= 65536
  )
);
CREATE INDEX IF NOT EXISTS lovetree_v5_story_books_owner_idx
  ON lovetree_v5_story_books (product_id, subject_id, created_at DESC);
ALTER TABLE lovetree_v5_story_books ADD COLUMN IF NOT EXISTS hidden_at timestamptz;
COMMENT ON TABLE lovetree_v5_story_books IS
  'LoveTree 5 story books sent as a snapshot (#3063). Later edits to the source tree do not change the row. No member id or email inside book. No media files.';

-- #3213: 체험 기록(마이그레이션 v5-keeps-261226 과 같은 내용).
CREATE TABLE IF NOT EXISTS lovetree_v5_keeps (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  rev bigint NOT NULL DEFAULT 0,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_v5_keeps_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_keeps_data_shape CHECK (
    jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 2200000
  ),
  CONSTRAINT lovetree_v5_keeps_rev_range CHECK (rev >= 0)
);
COMMENT ON TABLE lovetree_v5_keeps IS
  'LoveTree 5.1 experience records kept per account (#3213): tickets, kept moments, seats, characters with a small icon, learned dances and chosen taste. No browsing history or search words.';

-- #3021 7번(닮은 러비 매칭): 매칭 참여 동의와 고른 트리 목록(마이그레이션 v5-match-261221 과 같은 내용).
CREATE TABLE IF NOT EXISTS lovetree_v5_match_prefs (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  match_on boolean NOT NULL DEFAULT false,
  tree_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_v5_match_prefs_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_match_prefs_trees_shape CHECK (
    jsonb_typeof(tree_ids) = 'array' AND jsonb_array_length(tree_ids) <= 50
  )
);
CREATE INDEX IF NOT EXISTS lovetree_v5_match_prefs_on_idx
  ON lovetree_v5_match_prefs (product_id) WHERE match_on;
COMMENT ON TABLE lovetree_v5_match_prefs IS
  'LoveTree 5 similar-lovey matching consent (#3021). Off by default; stores public tree ids only, never memo. No matching calculation here.';

-- #3135 공유로 온 흐름. 날짜·판·단계·손님/회원·공유 번호의 개수만 더한다.
-- 회원 번호, 이메일, IP, 브라우저 정보, 그것을 바꾼 해시는 없다. 사람별 줄은 없다.
CREATE TABLE IF NOT EXISTS lovetree_share_flow (
  product_id text NOT NULL,
  day date NOT NULL,
  surface text NOT NULL,
  step text NOT NULL,
  audience text NOT NULL,
  share_id text NOT NULL DEFAULT '',
  count bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, day, surface, step, audience, share_id),
  CONSTRAINT lovetree_share_flow_surface_check CHECK (surface IN ('v41', 'v5', 'v51')),
  CONSTRAINT lovetree_share_flow_step_check CHECK (step IN ('open', 'play_done', 'signup', 'return_7d')),
  CONSTRAINT lovetree_share_flow_audience_check CHECK (audience IN ('guest', 'member')),
  CONSTRAINT lovetree_share_flow_share_check CHECK (share_id = '' OR char_length(share_id) BETWEEN 20 AND 64),
  CONSTRAINT lovetree_share_flow_count_check CHECK (count >= 0)
);
COMMENT ON TABLE lovetree_share_flow IS
  '공유로 온 흐름의 합계(#3135). 회원 번호, 이메일, IP, 브라우저 정보, 그 해시는 없다.';

-- #3182 동의 기록(마이그레이션 agreements-261224 와 같은 내용). 더하기만 하고, 나이와 생년월일은 두지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_agreements (
  agreement_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  terms_version text NOT NULL,
  privacy_version text NOT NULL,
  news boolean NOT NULL DEFAULT false,
  age14 boolean NOT NULL,
  agreed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lovetree_agreements_age14_check CHECK (age14),
  CONSTRAINT lovetree_agreements_terms_check CHECK (char_length(terms_version) BETWEEN 1 AND 40),
  CONSTRAINT lovetree_agreements_privacy_check CHECK (char_length(privacy_version) BETWEEN 1 AND 40)
);
CREATE INDEX IF NOT EXISTS lovetree_agreements_subject_idx
  ON lovetree_agreements (product_id, subject_id, agreement_id DESC);
COMMENT ON TABLE lovetree_agreements IS
  '약관·처리방침·새 소식 받기 동의와 만 14세 이상 확인(#3182). 더하기만 한다. 나이, 생년월일, 이메일, IP 는 없다.';

-- #3213 내 채널(마이그레이션 channels-261226 과 같은 내용). 표 네 개만 더한다.
CREATE TABLE IF NOT EXISTS lovetree_channels (
  product_id text NOT NULL,
  channel_id text NOT NULL,
  title text NOT NULL DEFAULT '',
  last_read_at timestamptz,
  status text NOT NULL DEFAULT 'ok',
  fail_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, channel_id),
  CONSTRAINT lovetree_channels_id_check CHECK (channel_id ~ '^UC[A-Za-z0-9_-]{22}$'),
  CONSTRAINT lovetree_channels_title_len CHECK (char_length(title) <= 80),
  CONSTRAINT lovetree_channels_status_check CHECK (status IN ('ok', 'unavailable')),
  CONSTRAINT lovetree_channels_fail_check CHECK (fail_count >= 0 AND fail_count <= 10000)
);
COMMENT ON TABLE lovetree_channels IS
  'Followed YouTube channels (#3213). One row per channel. No member id, email, or real name.';

CREATE TABLE IF NOT EXISTS lovetree_channel_follows (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  channel_id text NOT NULL,
  followed_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, channel_id),
  CONSTRAINT lovetree_channel_follows_channel_fk
    FOREIGN KEY (product_id, channel_id)
    REFERENCES lovetree_channels (product_id, channel_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_channel_follows_id_check CHECK (channel_id ~ '^UC[A-Za-z0-9_-]{22}$')
);
CREATE INDEX IF NOT EXISTS lovetree_channel_follows_channel_idx
  ON lovetree_channel_follows (product_id, channel_id);
COMMENT ON TABLE lovetree_channel_follows IS
  'Which member follows which channel (#3213). Deleted with the account.';

CREATE TABLE IF NOT EXISTS lovetree_channel_videos (
  product_id text NOT NULL,
  channel_id text NOT NULL,
  video_id text NOT NULL,
  title text NOT NULL DEFAULT '',
  published_at timestamptz,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  vertical boolean NOT NULL DEFAULT false,
  unavailable boolean NOT NULL DEFAULT false,
  PRIMARY KEY (product_id, channel_id, video_id),
  CONSTRAINT lovetree_channel_videos_channel_fk
    FOREIGN KEY (product_id, channel_id)
    REFERENCES lovetree_channels (product_id, channel_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_channel_videos_id_check CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  CONSTRAINT lovetree_channel_videos_title_len CHECK (char_length(title) <= 200)
);
CREATE INDEX IF NOT EXISTS lovetree_channel_videos_published_idx
  ON lovetree_channel_videos (product_id, channel_id, published_at DESC);
COMMENT ON TABLE lovetree_channel_videos IS
  'Recent public videos for a followed channel (#3213). At most 300 per channel. No member id.';

CREATE TABLE IF NOT EXISTS lovetree_channel_alerts (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  last_alert_at timestamptz,
  PRIMARY KEY (product_id, subject_id)
);
CREATE INDEX IF NOT EXISTS lovetree_channel_alerts_due_idx
  ON lovetree_channel_alerts (product_id, last_alert_at)
  WHERE enabled;
COMMENT ON TABLE lovetree_channel_alerts IS
  'Per-member daily channel alert switch (#3213). Deleted with the account.';

-- #3213 80-3 세계 첫눈 반한 초(마이그레이션 v5-taps-261227 과 같은 내용).
-- #3213 80-3: 세계 첫눈에서 반한 그 초(11판 taps). 5 전용 표다 — 4.1 은 이 표를 읽지 않는다.
-- 손님도 노는 놀이라 계정 키 대신 기기가 만든 무작위 visitor(8~64자)만 둔다. 실명·연락처·IP 는 넣지 않는다.
-- 나라는 본인 공개 동의가 있을 때만 클라이언트가 보낸 두 글자 코드(대문자)를 둔다. 다시 돌려도 안전하다.
CREATE TABLE IF NOT EXISTS lovetree_v5_taps (
  product_id text NOT NULL,
  video_id text NOT NULL,
  visitor text NOT NULL,
  land text NOT NULL DEFAULT '',
  sec double precision NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, video_id, visitor)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_video_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_video_check CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_visitor_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_visitor_check CHECK (visitor ~ '^[A-Za-z0-9_-]{8,64}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_land_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_land_check CHECK (land = '' OR land ~ '^[A-Z]{2}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_sec_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_sec_check CHECK (sec >= 0 AND sec <= 360000);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS lovetree_v5_taps_video_idx
  ON lovetree_v5_taps (product_id, video_id);

COMMENT ON TABLE lovetree_v5_taps IS '러브트리 5.1 세계 첫눈: 영상마다 손님이 누른 반한 초 한 줄(손님은 무작위 기기 번호)';

-- #3376 공연 속마음(마이그레이션 v5-show-says-261228 과 같은 내용).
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

-- #3376 작은 것들(마이그레이션 v5-small-261228 과 같은 내용).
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

-- #3376 #3404 내 편집과 방송국의 공감, 내 춤(server/db/migrations/v5-edits-dances-261228.sql 과 같다).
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

-- #3376: 나의 공간 배경. 회원당 영상 번호와 높이 한 줄.
CREATE TABLE IF NOT EXISTS lovetree_v5_covers (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  video_id text NOT NULL,
  position_y integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_v5_covers_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_covers_video_check CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  CONSTRAINT lovetree_v5_covers_y_check CHECK (position_y BETWEEN 0 AND 100)
);
COMMENT ON TABLE lovetree_v5_covers IS 'LoveTree 5.1 account background video id and vertical crop. Deleted with account.';
