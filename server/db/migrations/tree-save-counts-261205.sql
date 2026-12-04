-- #1323: 공개 트리 하나에 대한 누적 담기 횟수만 보관한다.
-- 누가 담았는지와 담기 요청 식별자는 저장하지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_tree_save_counts (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tree_id text NOT NULL,
  save_count bigint NOT NULL DEFAULT 0 CHECK (save_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, tree_id)
);
