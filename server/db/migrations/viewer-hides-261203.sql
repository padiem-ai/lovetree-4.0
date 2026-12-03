-- #1918 40번: 회원의 '그만 보기' 목록을 서버에 둔다(기기가 바뀌어도 같다). Add only: 표 하나를 더한다.
-- 행 하나 = 항목 하나(트리·순간·기록자). 개수로 조용히 버리지 않는다 — 상한을 두지 않는다(대표 방침 #1960).
-- 로그아웃 방문자의 목록은 지금처럼 기기(localStorage)에만 둔다.
CREATE TABLE IF NOT EXISTS lovetree_viewer_hides (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tree','moment','owner')),
  item_id text NOT NULL CHECK (length(item_id) BETWEEN 1 AND 256),
  title text NOT NULL DEFAULT '' CHECK (length(title) <= 120),
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, kind, item_id)
);
