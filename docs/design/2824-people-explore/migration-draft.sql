-- #2824 사람 중심 둘러보기 — DB 변경 초안.
-- 초안이다. 적용하지 않는다. server/db/migrations 에 넣지 않았다.
-- 대표 승인 뒤 구현 PR(C단계, 필요하면 E단계)에서 migrations·rollbacks·schema.sql·시험·
-- 계정 삭제 표 목록(server/db/account-postgres.js)과 함께 정식 파일로 옮기고, 적용은 CTO가 한다.
-- 칸 형식은 기존 표(lovetree_community_follows, lovetree_tree_discover) 관례를 따랐다. 옮길 때 schema.sql 과 다시 맞춘다.
-- 팔로우 표는 이미 있다(lovetree_community_follows, #1426). 새로 만들지 않는다.

-- ── C단계: 사람 프로필(대표 트리·한마디) ─────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS lovetree_people_profiles (
  product_id      TEXT        NOT NULL,
  subject_id      TEXT        NOT NULL,
  rep_tree_id     TEXT,                    -- 주인이 고른 대표 트리. 비었거나 지금 보일 수 없으면 자동 대표
  bio             TEXT,                    -- 한마디(60자). 본인이 쓴 경우만
  text_hidden_at  TIMESTAMPTZ,             -- 운영센터가 한마디를 숨긴 시각
  text_hidden_by  TEXT,                    -- 숨긴 운영자
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_people_profiles_bio_len CHECK (bio IS NULL OR char_length(bio) <= 60)
);

COMMENT ON TABLE lovetree_people_profiles IS
  'Owner-chosen public profile bits (#2824). Never store real names or contact details here.';

COMMIT;

-- (선택) 대표 결정 2에서 "공개 이름 칸"을 승인할 때만 더한다.
-- ALTER TABLE lovetree_people_profiles
--   ADD COLUMN IF NOT EXISTS public_name TEXT,
--   ADD CONSTRAINT lovetree_people_profiles_name_len CHECK (public_name IS NULL OR char_length(public_name) <= 20);

-- ── E단계(필요할 때만): 사람 요약 표 — 목록 속도용 ──────────────────────────
-- A단계 목록 p95 가 지금 트리 목록의 1.2배를 넘을 때 만든다.
-- 줄은 기존 refreshSubject(server/db/discover-projection-postgres.js)가 트리 줄을 고칠 때 같이 고친다.
-- 차단·보는 사람 가리기처럼 보는 사람마다 다른 조건은 여기 담지 않고 읽을 때 건다.
BEGIN;

CREATE TABLE IF NOT EXISTS lovetree_people_projection (
  product_id         TEXT        NOT NULL,
  subject_id         TEXT        NOT NULL,
  activity_at        TIMESTAMPTZ NOT NULL,  -- 보이는 트리 중 가장 최근 활동
  first_discover_at  TIMESTAMPTZ NOT NULL,  -- 둘러보기에 처음 나온 시각(새 사람 14일 계산). 한 번 정해지면 앞당기지 않는다
  tree_count         INTEGER     NOT NULL DEFAULT 0,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

CREATE INDEX IF NOT EXISTS lovetree_people_latest_idx
  ON lovetree_people_projection (product_id, activity_at DESC, subject_id DESC);

CREATE INDEX IF NOT EXISTS lovetree_people_fresh_idx
  ON lovetree_people_projection (product_id, first_discover_at DESC, subject_id DESC);

COMMIT;

-- 처음 채우기(초안): 지금 둘러보기 자료에서 사람별로 모은다.
-- INSERT INTO lovetree_people_projection (product_id, subject_id, activity_at, first_discover_at, tree_count)
-- SELECT product_id, subject_id, max(activity_at), min(discover_at), count(*)
--   FROM lovetree_discover_projection
--  GROUP BY product_id, subject_id
-- ON CONFLICT (product_id, subject_id) DO NOTHING;

-- ── 나중(1단계 밖): 새 순간 점용 읽음 시각 ───────────────────────────────────
-- ALTER TABLE lovetree_community_follows ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;

-- ── 참고: A단계 목록 쿼리 모양(표 추가 없음, 초안) ───────────────────────────
-- 기존 거름 조건(역할·숨김·정지·탈퇴 대기·차단·가리기)은 discover-postgres.js 의 것을 그대로 건다.
-- SELECT * FROM (
--   SELECT DISTINCT ON (p.subject_id) p.*
--     FROM lovetree_discover_projection p
--    WHERE p.product_id = $1 /* AND 기존 거름 조건 */
--    ORDER BY p.subject_id, p.activity_at DESC, p.created_at DESC, p.share_id DESC
-- ) person
--  ORDER BY person.activity_at DESC, person.subject_id DESC
--  LIMIT 13;
