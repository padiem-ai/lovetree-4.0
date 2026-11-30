-- 2026-11-30 공개 아이디(핸들) 표. schema.sql과 같은 모양이며 기존 배포 DB에 더한다.
-- 기존 회원의 값은 이 파일에서 만들지 않는다 — scripts/backfill-handles.mjs --apply 로 한 번 채운다
-- (재개 가능, 만든 수·충돌 수만 기록). 신규 계정은 첫 로그인 때 ensureHandle이 만든다.
CREATE TABLE IF NOT EXISTS lovetree_account_handles (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  -- 직접 고른 아이디는 밑줄만, 시스템이 만든 gardener-4821 꼴은 하이픈을 쓴다.
  handle text NOT NULL CHECK (handle ~ '^[a-z0-9][a-z0-9_-]{2,19}$'),
  source text NOT NULL CHECK (source IN ('chosen','random')),
  created_at timestamptz NOT NULL DEFAULT now(),
  changed_at timestamptz,
  PRIMARY KEY (product_id, subject_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS lovetree_account_handles_handle_key
  ON lovetree_account_handles (product_id, lower(handle));
