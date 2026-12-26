-- #3213 내 채널. 대표 승인. 표 네 개만 더한다. 있는 표는 바꾸지 않는다.
-- 다시 돌려도 같다. 운영 반영은 백업 뒤에 CTO가 한다.
-- 되돌리기: server/db/rollbacks/channels-261226-rollback.sql
-- 채널 줄은 여러 회원이 따라가도 하나다. 회원 번호는 따라가기와 알림에만 둔다.

CREATE TABLE IF NOT EXISTS lovetree_channels (
  product_id text NOT NULL,
  channel_id text NOT NULL,
  title text NOT NULL DEFAULT '',
  last_read_at timestamptz,
  status text NOT NULL DEFAULT 'ok',
  fail_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, channel_id),
  CONSTRAINT lovetree_channels_id_check CHECK (channel_id ~ '^UC[A-Za-z0-9_-]{22}$'),
  CONSTRAINT lovetree_channels_title_len CHECK (char_length(title) <= 80),
  CONSTRAINT lovetree_channels_status_check CHECK (status IN ('ok', 'unavailable')),
  CONSTRAINT lovetree_channels_fail_check CHECK (fail_count >= 0 AND fail_count <= 10000)
);
COMMENT ON TABLE lovetree_channels IS
  'Followed YouTube channels (#3213). One row per channel. No member id, email, or real name.';

CREATE TABLE IF NOT EXISTS lovetree_channel_follows (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  channel_id text NOT NULL,
  followed_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, subject_id, channel_id),
  CONSTRAINT lovetree_channel_follows_channel_fk
    FOREIGN KEY (product_id, channel_id)
    REFERENCES lovetree_channels (product_id, channel_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_channel_follows_id_check CHECK (channel_id ~ '^UC[A-Za-z0-9_-]{22}$')
);
CREATE INDEX IF NOT EXISTS lovetree_channel_follows_channel_idx
  ON lovetree_channel_follows (product_id, channel_id);
COMMENT ON TABLE lovetree_channel_follows IS
  'Which member follows which channel (#3213). Deleted with the account.';

CREATE TABLE IF NOT EXISTS lovetree_channel_videos (
  product_id text NOT NULL,
  channel_id text NOT NULL,
  video_id text NOT NULL,
  title text NOT NULL DEFAULT '',
  published_at timestamptz,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  vertical boolean NOT NULL DEFAULT false,
  unavailable boolean NOT NULL DEFAULT false,
  PRIMARY KEY (product_id, channel_id, video_id),
  CONSTRAINT lovetree_channel_videos_channel_fk
    FOREIGN KEY (product_id, channel_id)
    REFERENCES lovetree_channels (product_id, channel_id) ON DELETE CASCADE,
  CONSTRAINT lovetree_channel_videos_id_check CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  CONSTRAINT lovetree_channel_videos_title_len CHECK (char_length(title) <= 200)
);
CREATE INDEX IF NOT EXISTS lovetree_channel_videos_published_idx
  ON lovetree_channel_videos (product_id, channel_id, published_at DESC);
COMMENT ON TABLE lovetree_channel_videos IS
  'Recent public videos for a followed channel (#3213). At most 300 per channel. No member id.';

CREATE TABLE IF NOT EXISTS lovetree_channel_alerts (
  product_id text NOT NULL,
  subject_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  last_alert_at timestamptz,
  PRIMARY KEY (product_id, subject_id)
);
CREATE INDEX IF NOT EXISTS lovetree_channel_alerts_due_idx
  ON lovetree_channel_alerts (product_id, last_alert_at)
  WHERE enabled;
COMMENT ON TABLE lovetree_channel_alerts IS
  'Per-member daily channel alert switch (#3213). Deleted with the account.';
