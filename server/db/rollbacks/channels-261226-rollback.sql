-- #3213 내 채널 되돌리기. 두 번 돌려도 오류가 없다. 백업 뒤에만 쓴다.
-- 따라가기, 영상, 알림, 채널 줄이 사라진다.

DROP TABLE IF EXISTS lovetree_channel_videos;
DROP TABLE IF EXISTS lovetree_channel_follows;
DROP TABLE IF EXISTS lovetree_channel_alerts;
DROP TABLE IF EXISTS lovetree_channels;
