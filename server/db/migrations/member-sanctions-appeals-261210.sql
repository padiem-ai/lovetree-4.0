-- #2351 3단계 보완: 제재 이의 신청 표와 처리 기록 허용값(이의 받아들임·거절). 더하기만 한다(다시 돌려도 안전).
-- 한 제재에 이의 신청은 한 번(유일 조건). 결정은 상태를 한 번만 바꾸고, 처리 기록은 moderation_audit에 같은 거래로 남긴다.
-- 제재 행처럼 1년 보관 뒤 매일 정리 작업이 지운다. 강제 탈퇴·일반 탈퇴로 지우지 않는다(제재 기록과 함께 남긴다).
-- 제재 행과 외래 키는 두지 않는다 — 두 표 모두 1년 정리로 따로 지워지고, 감사 행처럼 스스로 선다.
CREATE TABLE IF NOT EXISTS lovetree_community_sanction_appeals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  sanction_id bigint NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
  decision_reason text CHECK (decision_reason IS NULL OR char_length(decision_reason) <= 500),
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, sanction_id)
);
CREATE INDEX IF NOT EXISTS lovetree_community_sanction_appeals_list_idx
  ON lovetree_community_sanction_appeals (product_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_community_sanction_appeals_subject_idx
  ON lovetree_community_sanction_appeals (product_id, subject_id, id DESC);

-- 처리 기록 허용값을 넓힌다(같은 이름으로 다시 만들기).
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction','appeal_accepted','appeal_rejected'));
