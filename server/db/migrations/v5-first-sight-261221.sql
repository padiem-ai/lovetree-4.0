-- #3021 (동생 데이터 변경 목록 v1 5번 — 세계 첫눈): 대상 나라·반했어 시점·반응한 사람 나라 공개 동의.
-- 대표 승인 12-20(2판 새 표 전부 승인) 범위. 다시 돌려도 안전하다.
-- 5 전용 표다 — 4.1 은 이 표들을 읽지 않는다. 실명·연락처는 넣지 않는다. 계정 삭제 때 subject_id 기준으로 지운다(server/db/account-postgres.js).
-- ① lovetree_v5_discoveries.target_country: 올린 사람이 고르는 대상의 나라(ISO 3166-1 alpha-2 소문자 두 글자, 빈칸 허용).
--    이용자 위치로 추측하지 않는다. 올린 사람 자기 나라와 다른 칸이다(4.x owner_country_code 와 같은 소문자 규격).
-- ② lovetree_v5_discovery_reactions.sec: '반했어'(fell) 시점(초). 안 주면 NULL. 기존 taps 방식이 없어 반응 줄에 둔다.
-- ③ lovetree_v5_discovery_reactions.country: 반응한 사람의 나라. 본인 공개 동의(lovetree_v5_country_consents.country_public)가
--    있을 때만 저장한다. 동의가 없으면 빈칸으로 남기고 응답에도 싣지 않는다.
-- ④ lovetree_v5_country_consents: 계정별 '내 나라 공개' 동의(기본 꺼짐).
ALTER TABLE lovetree_v5_discoveries ADD COLUMN IF NOT EXISTS target_country text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_discoveries_country_check' AND conrelid = 'lovetree_v5_discoveries'::regclass) THEN
    ALTER TABLE lovetree_v5_discoveries ADD CONSTRAINT lovetree_v5_discoveries_country_check
      CHECK (target_country = '' OR target_country ~ '^[a-z]{2}$');
  END IF;
END
$$;

ALTER TABLE lovetree_v5_discovery_reactions ADD COLUMN IF NOT EXISTS sec integer;
ALTER TABLE lovetree_v5_discovery_reactions ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_discovery_reactions_sec_range' AND conrelid = 'lovetree_v5_discovery_reactions'::regclass) THEN
    ALTER TABLE lovetree_v5_discovery_reactions ADD CONSTRAINT lovetree_v5_discovery_reactions_sec_range
      CHECK (sec IS NULL OR sec BETWEEN 0 AND 43200);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_discovery_reactions_country_check' AND conrelid = 'lovetree_v5_discovery_reactions'::regclass) THEN
    ALTER TABLE lovetree_v5_discovery_reactions ADD CONSTRAINT lovetree_v5_discovery_reactions_country_check
      CHECK (country = '' OR country ~ '^[a-z]{2}$');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS lovetree_v5_country_consents (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  country_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_v5_country_consents_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE
);
COMMENT ON TABLE lovetree_v5_country_consents IS
  'LoveTree 5 country public consent (#3021 world first sight). Off by default; reactor country is stored only when on. Never derive country from location.';
