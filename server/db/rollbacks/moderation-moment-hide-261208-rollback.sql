-- #2351 1단계 rollback: destructive — 순간 숨김 판정 행과 처리 기록의 새 동작 행이 사라진다. 백업 뒤에만 쓴다.
-- CHECK 허용값을 옛 모양으로 되돌리려면 먼저 hide_moment/restore_moment/restore_comment 행을 지운 뒤 써야 한다.
DROP TABLE IF EXISTS lovetree_community_hidden_moments;
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved', 'dismissed', 'hide_share', 'restore_share', 'hide_comment'));
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_target_type_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_target_type_check
  CHECK (target_type IN ('report', 'share', 'comment'));
ALTER TABLE lovetree_community_moderation_audit
  DROP COLUMN IF EXISTS reason;
