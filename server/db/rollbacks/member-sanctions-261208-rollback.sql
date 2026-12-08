-- #2351 3단계 되돌리기: 파괴적이다 — 제재 행과 이메일 차단 행이 사라진다. 백업 뒤에만 쓴다.
-- 처리 기록에 새 동작 행이 있으면 먼저 지운 뒤 써야 옛 허용값으로 좁힐 수 있다.
DROP TABLE IF EXISTS lovetree_community_member_sanctions;
DROP TABLE IF EXISTS lovetree_community_sanctioned_emails;
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment'));
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_target_type_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_target_type_check
  CHECK (target_type IN ('report','share','comment','moment'));
