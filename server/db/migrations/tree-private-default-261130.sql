-- 2026-11-30 #1813 새 트리는 나만 보기로 시작한다. 데이터만 바꾼다(스키마는 그대로 — CHECK 가 'public' 을 이미 허용한다).
-- 1) 공개 상태: 행이 없으면 나만 보기다. 'public' 행은 공개로 보는 트리만 가진다. 'private' 행은 그대로 둔다(나만 보기와 같다).
-- 2) 기존 자동 공유 행(origin='auto', 활성) 규칙(대표 결정 2026-11-30):
--    ① 같은 트리에 활성 주인 행이 있으면 자동 행을 거둔다(status='revoked', revoked_at=적용 시각).
--    ② 남은 자동 행 가운데 둘러보기 소개가 켜진 트리(lovetree_tree_discover.discover=true)는 주인 행으로 바꾼다
--       (origin='owner', updated_at=적용 시각). 둘러보기는 지금처럼 나온다.
--    ③ 나머지 활성 자동 행은 거둔다(status='revoked', revoked_at=적용 시각).
-- 3) 활성 공유 행이 남은 트리 가운데 'private' 행이 없던 트리에 'public' 행을 넣는다 — 지금까지 공개였던 트리는 계속 공개다.
-- 자동 행은 트리당 하나뿐이다(schema.sql 의 자동 행 유일 인덱스). 같은 트리를 두 번 바꾸지 않는다.
-- 다시 실행해도 같은 결과다(이미 바뀐 행은 조건에 걸리지 않고, 공개 행은 ON CONFLICT 로 건너뛴다).
--
-- 되돌리기(옛 코드로 되돌릴 때 함께, 적용 직후에만. T = 운영 적용 기록에 남긴 적용 시각):
--   a) DELETE FROM lovetree_tree_visibility WHERE visibility = 'public' AND updated_at = T;
--   b) UPDATE lovetree_shares SET origin = 'auto', updated_at = now() WHERE origin = 'owner' AND updated_at = T;
--   c) UPDATE lovetree_shares SET status = 'active', revoked_at = NULL WHERE status = 'revoked' AND revoked_at = T;
--   T 이후에 갱신된 행은 찾지 못한다. 'private' 행은 건드리지 않으므로 되돌려도 그대로 남는다.
-- 옛 코드의 기본(행이 없으면 공개)으로 돌아가므로, 되돌리기 뒤에는 옛 코드만 띄운다.

-- ① 같은 트리에 활성 주인 행이 있는 자동 행을 거둔다.
UPDATE lovetree_shares a
SET status = 'revoked', revoked_at = now(), updated_at = now()
WHERE a.origin = 'auto' AND a.status = 'active'
  AND EXISTS (
    SELECT 1 FROM lovetree_shares o
    WHERE o.product_id = a.product_id AND o.subject_id = a.subject_id AND o.tree_id = a.tree_id
      AND o.origin = 'owner' AND o.status = 'active'
  );

-- ② 남은 자동 행 가운데 둘러보기 소개가 켜진 트리는 주인 행으로 바꾼다(둘러보기 유지).
UPDATE lovetree_shares a
SET origin = 'owner', updated_at = now()
WHERE a.origin = 'auto' AND a.status = 'active'
  AND EXISTS (
    SELECT 1 FROM lovetree_tree_discover d
    WHERE d.product_id = a.product_id AND d.subject_id = a.subject_id AND d.tree_id = a.tree_id AND d.discover = true
  );

-- ③ 나머지 활성 자동 행은 거둔다.
UPDATE lovetree_shares
SET status = 'revoked', revoked_at = now(), updated_at = now()
WHERE origin = 'auto' AND status = 'active';

-- ④ 활성 공유 행이 남은 트리 가운데 'private' 행이 없던 트리에 공개 행을 넣는다.
INSERT INTO lovetree_tree_visibility (product_id, subject_id, tree_id, visibility)
SELECT DISTINCT s.product_id, s.subject_id, s.tree_id, 'public'::text
FROM lovetree_shares s
WHERE s.status = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM lovetree_tree_visibility v
    WHERE v.product_id = s.product_id AND v.subject_id = s.subject_id AND v.tree_id = s.tree_id AND v.visibility = 'private'
  )
ON CONFLICT (product_id, subject_id, tree_id) DO NOTHING;

