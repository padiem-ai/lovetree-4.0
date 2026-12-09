-- #2369: 영상 id별 자동 태그 결과. 창구(scout_draft)는 영상마다 한 번만 묻고 결과를 모두가 같이 쓴다.
-- tags에는 창구가 돌려준 {key,type,label}만 저장한다(key는 후보 내용 해시 규칙). 회원 정보는 넣지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_video_auto_tags (
  video_id text NOT NULL,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'unavailable')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  catalog_version text NOT NULL DEFAULT '',
  next_attempt_at timestamptz,
  checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id)
);

CREATE INDEX IF NOT EXISTS lovetree_video_auto_tags_due_idx
  ON lovetree_video_auto_tags (status, next_attempt_at);
