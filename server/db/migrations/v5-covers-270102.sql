-- #3376: 나의 공간 배경. 회원당 영상 번호와 높이 한 줄.
CREATE TABLE IF NOT EXISTS lovetree_v5_covers (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  video_id text NOT NULL,
  position_y integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id),
  CONSTRAINT lovetree_v5_covers_workspace_fk
    FOREIGN KEY (product_id, subject_id)
    REFERENCES lovetree_workspaces (product_id, subject_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_v5_covers_video_check CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  CONSTRAINT lovetree_v5_covers_y_check CHECK (position_y BETWEEN 0 AND 100)
);
COMMENT ON TABLE lovetree_v5_covers IS 'LoveTree 5.1 account background video id and vertical crop. Deleted with account.';
