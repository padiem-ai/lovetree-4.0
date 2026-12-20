-- #3000 묶음 C: 러브트리 5(/v5/) 트리 전용 값 표(tree_extras, 대표 승인 12-20).
-- Add only: 표 하나만 더한다(다시 돌려도 안전). 5 전용 표다 — 4.1 은 이 표를 읽지 않는다.
-- 실명·연락처는 넣지 않는다. 주인(subject_id)만 쓰고, 읽기는 4.x 공개 규칙(비공개·숨김·제재·차단·탈퇴 막힘)을 따른다.
-- 트리 번호(tree_id)는 워크스페이스 문서(lovetree_workspaces.doc) 안 trees 배열의 id 다. 트리별 표가 없으므로
--   (product_id, subject_id) → lovetree_workspaces 외래키(ON DELETE CASCADE)로 계정 삭제·작업공간 삭제 때 함께 지우고,
--   트리 하나만 지울 때는 서버가 워크스페이스 저장 뒤처리(workspace-after-commit)에서 없는 tree_id 줄을 지운다.
-- 정해진 칸: skin·genre·memo_open·memo_take·anniversary_date(날짜 칸)·stay_moment_key.
-- 확장용 json 한 칸(extra): kind·play·looks·loose·moments 를 담는다. API 상한 512KiB, 표 CHECK 는 1MiB 여유.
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
             'calendar', 'lp', 'book', 'shelf', 'statue', 'wall', 'play', 'shorts')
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
