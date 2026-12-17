-- #2824 C단계 되돌리기: 파괴적이다 — 주인이 고른 대표 트리와 한마디가 사라진다. 백업 뒤에만 쓴다.
-- 화면·서버(C·D)를 먼저 되돌린 뒤 쓴다. 표가 없어도 A·B단계 기능(자동 대표·자동 소개)은 그대로 돈다.
-- 처리 기록에 한마디 숨김 행(hide_profile_text·restore_profile_text)이 있으면 먼저 지운 뒤 써야 옛 허용값으로 좁힐 수 있다.
DROP TABLE IF EXISTS lovetree_people_profiles;
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction','appeal_accepted','appeal_rejected'));
