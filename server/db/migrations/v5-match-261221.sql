-- #3021 (동생 데이터 변경 목록 v1 7번 — 닮은 러비 매칭): 매칭 참여 동의와 고른 트리 목록만 먼저 둔다.
-- 대표 승인 12-20(2판 새 표 전부 승인) 범위. 다시 돌려도 안전하다.
-- [바뀔 수 있음] 표시가 있어 칸 이름을 고정하지 않고 확장 json(tree_ids) 한 칸으로 여유를 둔다 — 구조가 바뀌어도 이 칸 안에서 맞춘다.
-- ① lovetree_v5_match_prefs: 계정별 매칭 참여 동의(match_on, 기본 꺼짐)와 매칭에 쓸 내 트리 번호 목록(tree_ids jsonb, 최대 50개).
--    끄면 매칭 대상에서 빠진다. 비공개 트리·메모는 매칭에 쓰지 않는다(서버가 공개 트리 번호만 남긴다).
--    매칭 계산·결과 API 는 구조가 바뀔 수 있어 만들지 않는다 — 저장·읽기만.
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
