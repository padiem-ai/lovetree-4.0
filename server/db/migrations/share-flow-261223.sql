-- #3135 공유로 온 흐름. 날짜·판·단계·손님/회원·공유 번호의 개수만 더한다.
-- 회원 번호, 이메일, IP, 브라우저 정보, 그것을 바꾼 해시는 두지 않는다. 사람별 줄은 없다.
-- 다시 적용해도 같다(IF NOT EXISTS). 이미 있는 행을 고치는 UPDATE 는 없다.
-- 운영에는 이 변경에서 적용하지 않는다. 표가 없으면 서버는 세지 않을 뿐 죽지 않는다.
--
-- 적용 전:
--   SELECT to_regclass('lovetree_share_flow') AS share_flow;
--   결과가 비어 있어야 한다.
-- 적용 뒤, 그리고 한 번 더 적용한 뒤(이미 있는 숫자는 그대로):
--   SELECT count(*) AS n FROM lovetree_share_flow;
CREATE TABLE IF NOT EXISTS lovetree_share_flow (
  product_id text NOT NULL,
  day date NOT NULL,
  surface text NOT NULL,
  step text NOT NULL,
  audience text NOT NULL,
  share_id text NOT NULL DEFAULT '',
  count bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, day, surface, step, audience, share_id),
  CONSTRAINT lovetree_share_flow_surface_check CHECK (surface IN ('v41', 'v5', 'v51')),
  CONSTRAINT lovetree_share_flow_step_check CHECK (step IN ('open', 'play_done', 'signup', 'return_7d')),
  CONSTRAINT lovetree_share_flow_audience_check CHECK (audience IN ('guest', 'member')),
  CONSTRAINT lovetree_share_flow_share_check CHECK (share_id = '' OR char_length(share_id) BETWEEN 20 AND 64),
  CONSTRAINT lovetree_share_flow_count_check CHECK (count >= 0)
);
COMMENT ON TABLE lovetree_share_flow IS
  '공유로 온 흐름의 합계(#3135). 회원 번호, 이메일, IP, 브라우저 정보, 그 해시는 없다.';
