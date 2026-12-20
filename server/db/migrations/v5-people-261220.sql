-- #3000 묶음 D: 러브트리 5(/v5/) 사람 모으기·빠졌다 표 둘(대표 승인 12-20). Add only(다시 돌려도 안전).
-- 5 전용 표다 — 4.1 은 이 표를 읽지 않는다. 실명·연락처는 넣지 않는다. 로그인한 주인(subject_id)만 쓰고,
-- 공개 읽기는 4.x 공개 규칙(공개 아이디가 있는 회원만·차단 양쪽·숨김·제재·탈퇴 제외)을 따른다.
-- 계정·작업공간 삭제 때 함께 지워지도록 (product_id, subject_id) → lovetree_workspaces 외래키(ON DELETE CASCADE).
-- person_id 는 화면의 고정 인물 이름표(예: karina)다. 24자 이하 소문자·숫자·밑줄·빼기만 받는다.
-- 하루 한 번[빠졌다]는 (주인, 사람, 날짜) 기본키로 한 번만 남는다 — 방문자 번호 같은 자기신고 신원은 저장하지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_v5_collects (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  person_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, person_id),
  CONSTRAINT lovetree_v5_collects_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_collects_person_len CHECK (person_id ~ '^[a-z0-9_-]{1,24}$')
);
CREATE INDEX IF NOT EXISTS lovetree_v5_collects_person_idx
  ON lovetree_v5_collects (product_id, person_id, created_at);
COMMENT ON TABLE lovetree_v5_collects IS
  'LoveTree 5 person collects (#3000). Owner-only writes; public list of collectors uses public handles only. Never store real names or contact details.';

CREATE TABLE IF NOT EXISTS lovetree_v5_falls (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  person_id text NOT NULL,
  day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, person_id, day),
  CONSTRAINT lovetree_v5_falls_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_falls_person_len CHECK (person_id ~ '^[a-z0-9_-]{1,24}$'),
  CONSTRAINT lovetree_v5_falls_day_range CHECK (day BETWEEN DATE '2020-01-01' AND DATE '2100-12-31')
);
CREATE INDEX IF NOT EXISTS lovetree_v5_falls_day_idx
  ON lovetree_v5_falls (product_id, day, person_id);
COMMENT ON TABLE lovetree_v5_falls IS
  'LoveTree 5 daily fell-for counts (#3000). One per account, person and day. Public reads are counts only (no identities). Never store real names or contact details.';
