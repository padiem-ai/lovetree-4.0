-- #2824 C단계: 사람 프로필 표(대표 트리·한마디). 대표 승인 12-18 02:01. Add only: 표 하나를 더하고 처리 기록 허용값을 넓힌다(다시 돌려도 안전).
-- 한 사람 한 줄(기본 키 product_id, subject_id). 실명·연락처는 넣지 않는다 — 공개 표시는 공개 아이디(@핸들)뿐이다.
-- rep_tree_id: 주인이 고른 대표 트리(작업 문서의 트리 아이디). 비었거나 지금 둘러보기에 나올 수 없으면 읽을 때 자동 대표로 돌아간다.
-- bio: 한마디 60자. text_hidden_at·text_hidden_by: 운영센터가 한마디를 숨긴 시각과 운영자. 숨김은 운영센터만 푼다.
-- 계정 삭제 때 본인 줄을 지운다(server/db/account-postgres.js ACCOUNT_USER_TABLES).
CREATE TABLE IF NOT EXISTS lovetree_people_profiles (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  rep_tree_id text,
  bio text,
  text_hidden_at timestamptz,
  text_hidden_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_people_profiles_bio_len CHECK (bio IS NULL OR char_length(bio) <= 60)
);
COMMENT ON TABLE lovetree_people_profiles IS
  'Owner-chosen public profile bits (#2824). Never store real names or contact details here.';

-- 운영센터 한마디 숨김·되살림 처리 기록(대상 종류는 이미 있는 member, 대상 아이디는 그 사람의 계정 키).
ALTER TABLE lovetree_community_moderation_audit
  DROP CONSTRAINT IF EXISTS lovetree_community_moderation_audit_action_check;
ALTER TABLE lovetree_community_moderation_audit
  ADD CONSTRAINT lovetree_community_moderation_audit_action_check
  CHECK (action IN ('resolved','dismissed','hide_share','restore_share','hide_comment','hide_moment','restore_moment','restore_comment','warn_member','restrict_write','suspend_member','suspend_permanent','force_withdraw','lift_sanction','appeal_accepted','appeal_rejected','hide_profile_text','restore_profile_text'));
