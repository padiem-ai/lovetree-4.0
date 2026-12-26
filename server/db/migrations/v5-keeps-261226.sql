-- #3213 체험 기록(다가가기 · 이해하기 · 따라 하기)을 회원 계정에 두는 표 하나.
-- 다시 돌려도 같다(IF NOT EXISTS). 이미 있는 표는 잠그지 않는다. 운영에는 자동으로 적용하지 않는다.
-- 칸: 상품, 회원 번호, 판 번호, 내용(json), 고친 때. 내용에는 여섯 칸(끊은 티켓 · 체험에서 남긴 순간 ·
-- 붙인 자리 · 내 캐릭터와 작은 그림 · 배운 춤 목록 · 고른 취향)만 들어간다. 최근 본 것과 찾은 말은 넣지 않는다.
-- 탈퇴 때 subject_id 기준으로 삭제한다(server/db/account-postgres.js). 워크스페이스보다 먼저 삭제하는 목록에 있다.
--
-- 적용 전 확인:
--   SELECT to_regclass('lovetree_v5_keeps') AS keeps;
--   결과가 비어 있어야 한다.
-- 적용 뒤 확인:
--   SELECT column_name, data_type FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name = 'lovetree_v5_keeps'
--    ORDER BY ordinal_position;
--   칸은 product_id, subject_id, rev, data, updated_at 이다. 이메일 칸은 없다.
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
