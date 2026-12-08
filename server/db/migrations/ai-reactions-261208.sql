-- #2246: AI 회원 반응 받기 설정. 행이 없으면 기본 받음(true)이다.
-- 끄면(안 받음) 서버가 AI 고객 계정의 공감·댓글·답글·담기를 거절하고, 이미 받은 AI 반응은 숨긴다(지우지 않는다).
CREATE TABLE IF NOT EXISTS lovetree_ai_reaction_prefs (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  receive_ai boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);
