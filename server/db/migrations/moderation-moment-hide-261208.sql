-- #2351 1단계: 관리자 숨기기(순간·트리·댓글) — 신고 없이 바로 숨기고 되돌린다.
-- 더하기만 한다. 기존 칸·값·행은 바꾸지 않고, 다시 돌려도 안전하다.
-- 처리 기록 표: 사유 칸(reason)과 대상 종류 'moment', 동작 'hide_moment'·'restore_moment'·
-- 'restore_comment'를 더한다. 기록은 이 표에서 읽어 판정하지 않는다(기록 전용).
ALTER TABLE lovetree_community_moderation_audit
  ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved', 'dismissed', 'hide_share', 'restore_share', 'hide_comment', 'hide_moment', 'restore_moment', 'restore_comment'));
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_target_type_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_target_type_check
  CHECK (target_type IN ('report', 'share', 'comment', 'moment'));

-- 순간 숨김 판정 표. 트리 숨김(lovetree_community_hidden_shares)과 같은 모양이다.
-- 저장 문서에는 표식을 넣지 않으므로 주인 저장과 상관없다.
-- (product_id, subject_id, tree_id, moment_id)가 순간을 가리킨다.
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
