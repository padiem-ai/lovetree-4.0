CREATE TABLE IF NOT EXISTS lovetree_notices (
  id text PRIMARY KEY,
  product_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('service','maintenance','terms','account','feature','guide')),
  priority text NOT NULL CHECK (priority IN ('info','important','critical')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 40),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000 AND body !~ '[<>]'),
  link_label text,
  link_path text,
  audience text NOT NULL CHECK (char_length(audience) BETWEEN 1 AND 500),
  channels jsonb NOT NULL DEFAULT '["list"]'::jsonb CHECK (channels ? 'list'),
  pinned boolean NOT NULL DEFAULT false,
  dismissible boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','ended')),
  created_by char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, id),
  CHECK ((link_label IS NULL) = (link_path IS NULL)),
  CHECK (link_path IS NULL OR (link_path LIKE '/%' AND link_path NOT LIKE '//%')),
  CHECK (NOT (channels ? 'banner') OR ends_at IS NOT NULL),
  CHECK (dismissible OR priority = 'critical'),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS lovetree_notice_receipts (
  product_id text NOT NULL,
  notice_id text NOT NULL,
  subject_id text NOT NULL,
  seen_at timestamptz,
  dismissed_at timestamptz,
  clicked_at timestamptz,
  PRIMARY KEY (product_id, notice_id, subject_id),
  FOREIGN KEY (product_id, notice_id) REFERENCES lovetree_notices (product_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lovetree_notice_receipts_subject_idx
  ON lovetree_notice_receipts (product_id, subject_id);
CREATE TABLE IF NOT EXISTS lovetree_notice_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL,
  notice_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('create','patch','live','end')),
  actor_hash char(64) NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lovetree_notice_audit_retention_idx
  ON lovetree_notice_audit (changed_at, id);
SELECT want.column_name
  FROM (VALUES ('id'),('product_id'),('kind'),('priority'),('title'),('body'),('link_label'),('link_path'),('audience'),('channels'),('pinned'),('dismissible'),('starts_at'),('ends_at'),('status'),('created_by'),('created_at'),('updated_at')) AS want(column_name)
 WHERE NOT EXISTS (
   SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'lovetree_notices' AND c.column_name = want.column_name);
SELECT want.column_name
  FROM (VALUES ('product_id'),('notice_id'),('subject_id'),('seen_at'),('dismissed_at'),('clicked_at')) AS want(column_name)
 WHERE NOT EXISTS (
   SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'lovetree_notice_receipts' AND c.column_name = want.column_name);
