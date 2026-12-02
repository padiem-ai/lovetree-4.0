-- #1918 3번(2026-12-02 CTO 결정): 즐겨찾기(담기)는 가입 첫날부터 저장한다. 가입 7일이 안 된 때 던진 표는
-- counted=false로 남아 '많이 담긴 순'·'이번 주 N명'에 세지 않는다. 판정은 던진 때 기준이다(7일이 지나도 그대로).
-- Add only: 열 하나를 더한다. 기존 표는 모두 기본값 true(옛 7일 게이트를 통과한 표)라 읽기 값이 바뀌지 않는다.
-- 무대 투표(target_kind='stage')의 7일 게이트는 이 열과 무관하다.
ALTER TABLE lovetree_community_votes ADD COLUMN IF NOT EXISTS counted boolean NOT NULL DEFAULT true;
