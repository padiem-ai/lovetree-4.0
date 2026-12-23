-- #3182 동의 기록. 누가 어느 판에 언제 동의했는지 한 줄씩 더하기만 한다. 고치는 문장은 서버에 없다.
-- 나이와 생년월일은 두지 않는다. '만 14세 이상' 확인(age14)만 있고, 참이 아닌 줄은 표가 거절한다.
-- 작업 공간 줄이 생기기 전에 동의할 수 있어 lovetree_workspaces 를 가리키는 제약은 두지 않는다. 탈퇴 정리는 account-postgres.js 가 맡는다.
-- 다시 적용해도 같다(IF NOT EXISTS). 운영에는 승인 뒤에 따로 적용한다. 표가 없으면 서버는 묻지 않고 지금처럼 돈다.
--
-- 적용 전: SELECT to_regclass('lovetree_agreements'); 결과가 비어 있어야 한다.
-- 적용 뒤, 그리고 한 번 더 적용한 뒤: SELECT count(*) AS n FROM lovetree_agreements; 숫자가 그대로여야 한다.
CREATE TABLE IF NOT EXISTS lovetree_agreements (
  agreement_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  terms_version text NOT NULL,
  privacy_version text NOT NULL,
  news boolean NOT NULL DEFAULT false,
  age14 boolean NOT NULL,
  agreed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lovetree_agreements_age14_check CHECK (age14),
  CONSTRAINT lovetree_agreements_terms_check CHECK (char_length(terms_version) BETWEEN 1 AND 40),
  CONSTRAINT lovetree_agreements_privacy_check CHECK (char_length(privacy_version) BETWEEN 1 AND 40)
);
CREATE INDEX IF NOT EXISTS lovetree_agreements_subject_idx
  ON lovetree_agreements (product_id, subject_id, agreement_id DESC);
COMMENT ON TABLE lovetree_agreements IS
  '약관·처리방침·새 소식 받기 동의와 만 14세 이상 확인(#3182). 더하기만 한다. 나이, 생년월일, 이메일, IP 는 없다.';
