-- #2351 3단계: 회원 제재 상태와 강제 탈퇴 이메일 차단. 더하기만 한다(다시 돌려도 안전).
-- 제재 행은 덧붙이기만 하고 기존 행은 고치지 않는다. 지금 상태는 회원별 가장 최근 행으로 판정한다.
CREATE TABLE IF NOT EXISTS lovetree_community_member_sanctions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('warn','restrict_write','suspend','suspend_permanent','force_withdraw','lift')),
  reason text,
  ends_at timestamptz,
  email_hash char(64),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_community_member_sanctions_subject_idx
  ON lovetree_community_member_sanctions (product_id, subject_id, id DESC);

-- 강제 탈퇴한 이메일을 다시 맡지 않는 차단 표. 풀면 lifted_at만 채운다(행은 남긴다).
CREATE TABLE IF NOT EXISTS lovetree_community_sanctioned_emails (
  product_id text NOT NULL,
  email_hash char(64) NOT NULL,
  blocked_by text NOT NULL,
  blocked_at timestamptz NOT NULL DEFAULT now(),
  lifted_at timestamptz,
  lifted_by text,
  PRIMARY KEY (product_id, email_hash)
);

-- 처리 기록 허용값을 넓힌다(같은 이름으로 다시 만들기).
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction'));
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_target_type_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_target_type_check
  CHECK (target_type IN ('report','share','comment','moment','member'));
