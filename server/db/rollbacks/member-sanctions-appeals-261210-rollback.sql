-- #2351 3단계 보완 되돌리기: 파괴적이다 — 이의 신청 행이 사라진다. 백업 뒤에만 쓴다.
-- 처리 기록에 이의 결정 행(appeal_accepted·appeal_rejected)이 있으면 먼저 지운 뒤 써야 옛 허용값으로 좁힐 수 있다.
DROP TABLE IF EXISTS lovetree_community_sanction_appeals;
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction'));
