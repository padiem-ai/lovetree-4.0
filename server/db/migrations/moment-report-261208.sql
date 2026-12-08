-- #2351 2단계: 순간 자체 신고 — 신고 표에 moment_id 칸을 더한다.
-- 더하기만 한다. 기존 칸·값·행은 바꾸지 않고, 다시 돌려도 안전하다.
-- 대상 종류는 moment_id가 있으면 'moment', comment_id가 있으면 'comment'(순간 댓글 신고),
-- 둘 다 없으면 'share'(트리 신고)로 읽는다 — 새 대상 종류 칸은 만들지 않는다.
-- 같은 사람이 같은 순간을 여러 번 신고하면 한 번으로 센다(기존 트리 신고 규칙과 같은 유일 제약).
ALTER TABLE lovetree_community_reports
  ADD COLUMN IF NOT EXISTS moment_id text;
CREATE INDEX IF NOT EXISTS lovetree_community_reports_moment_idx
  ON lovetree_community_reports (product_id, share_id, moment_id);
