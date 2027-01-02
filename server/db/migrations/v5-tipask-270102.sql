-- 기존 v5-small-261228.sql 적용 뒤 실행한다. 운영 자료를 수정하지 않는 추가 표와 갈래 확장.
BEGIN;
ALTER TABLE lovetree_v5_show_asks DROP CONSTRAINT IF EXISTS lovetree_v5_show_asks_kind_check;
ALTER TABLE lovetree_v5_show_asks ADD CONSTRAINT lovetree_v5_show_asks_kind_check CHECK (kind IN ('open', 'sync', 'cover', 'play'));
CREATE TABLE IF NOT EXISTS lovetree_v5_tips (
  product_id text NOT NULL,
  tip_id text NOT NULL,
  ref text NOT NULL,
  kind text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, tip_id),
  CHECK (tip_id ~ '^tp\.[A-Za-z0-9_-]{24}$'),
  CHECK (kind IN ('who', 'word', 'dead', 'etc', 'want')),
  CHECK (char_length(ref) <= 60 AND (kind = 'want' OR char_length(ref) > 0)),
  CHECK (char_length(text) <= 200 AND (kind NOT IN ('etc','want') OR char_length(text) > 0))
);
COMMENT ON TABLE lovetree_v5_tips IS '놀이 제보: 보낸 사람과 기기를 연결하지 않는다';
COMMIT;
