-- 회원 등급: 표에 없는 계정은 free로 본다. 행이 있는 계정만 지정된 등급을 갖는다. 옛 beta 행은 코드가 max로 읽는다.
-- 역할 표(lovetree_product_roles)는 운영 권한이고 이 표는 이용 범위다. 두 표는 섞지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_product_tiers (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('beta', 'plus', 'pro', 'max')),
  granted_by text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id)
);

-- 등급 지정·해제 이력. 역할 감사 표와 같은 모양으로 FK 없이 스스로 선다.
CREATE TABLE IF NOT EXISTS lovetree_product_tier_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  subject_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('assign', 'revoke')),
  previous_tier text,
  tier text,
  actor_subject_id text,
  reason text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_product_tier_audit_retention_idx
  ON lovetree_product_tier_audit (changed_at, id);
