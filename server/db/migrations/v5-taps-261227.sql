-- #3213 80-3: 세계 첫눈에서 반한 그 초(11판 taps). 5 전용 표다 — 4.1 은 이 표를 읽지 않는다.
-- 손님도 노는 놀이라 계정 키 대신 기기가 만든 무작위 visitor(8~64자)만 둔다. 실명·연락처·IP 는 넣지 않는다.
-- 나라는 본인 공개 동의가 있을 때만 클라이언트가 보낸 두 글자 코드(대문자)를 둔다. 다시 돌려도 안전하다.
CREATE TABLE IF NOT EXISTS lovetree_v5_taps (
  product_id text NOT NULL,
  video_id text NOT NULL,
  visitor text NOT NULL,
  land text NOT NULL DEFAULT '',
  sec double precision NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, video_id, visitor)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_video_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_video_check CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_visitor_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_visitor_check CHECK (visitor ~ '^[A-Za-z0-9_-]{8,64}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_land_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_land_check CHECK (land = '' OR land ~ '^[A-Z]{2}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lovetree_v5_taps_sec_check' AND conrelid = 'lovetree_v5_taps'::regclass) THEN
    ALTER TABLE lovetree_v5_taps ADD CONSTRAINT lovetree_v5_taps_sec_check CHECK (sec >= 0 AND sec <= 360000);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS lovetree_v5_taps_video_idx
  ON lovetree_v5_taps (product_id, video_id);

COMMENT ON TABLE lovetree_v5_taps IS '러브트리 5.1 세계 첫눈: 영상마다 손님이 누른 반한 초 한 줄(손님은 무작위 기기 번호)';
