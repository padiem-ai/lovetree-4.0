-- #1426 quiet follows. Add only: no existing table is changed.
-- An account is a product-scoped subject, not a public handle. Handles may change.
-- The 500-follow cap is enforced transactionally by the follow repository.
-- Accounts have no shared subject table: account deletion explicitly removes both directions.
CREATE TABLE IF NOT EXISTS lovetree_community_follows (
  product_id text NOT NULL,
  follower_subject_id text NOT NULL,
  followee_subject_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, follower_subject_id, followee_subject_id),
  CHECK (follower_subject_id <> followee_subject_id)
);

CREATE INDEX IF NOT EXISTS lovetree_community_follows_followee_idx
  ON lovetree_community_follows (product_id, followee_subject_id);
