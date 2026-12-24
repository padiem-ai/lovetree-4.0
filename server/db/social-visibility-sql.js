// 공유 행의 별칭은 s다. 인자에는 호출 쿼리가 정한 열이나 바인딩 자리만 전달한다.
// 최소 순간 수는 화면 판정과 한 벌이다(public/v41/first-tree-guide.mjs).
import { DISCOVER_MIN_MOMENTS } from '../../public/v41/first-tree-guide.mjs';

export { DISCOVER_MIN_MOMENTS };
export const activeShareSql = "s.status='active'";
export const discoverMomentCountSql = `s.moment_count>=${DISCOVER_MIN_MOMENTS}`;
export const discoverShareCandidateSql = `${activeShareSql} AND ${discoverMomentCountSql}`;

const sameShareTreeSql = (alias, product) => `${alias}.product_id=${product}
  AND ${alias}.subject_id=s.subject_id AND ${alias}.tree_id=s.tree_id`;

const visibleTreeSql = "v.visibility='public'";
const discoverEnabledSql = 'd.discover=true';

export const publicTreeSql = `EXISTS (SELECT 1 FROM lovetree_tree_visibility v
  WHERE ${sameShareTreeSql('v', 's.product_id')} AND ${visibleTreeSql})`;

export function discoverOptInSql(product = 's.product_id') {
  return `EXISTS (SELECT 1 FROM lovetree_tree_discover d WHERE ${sameShareTreeSql('d', product)} AND ${discoverEnabledSql})`;
}

export const discoverTreeJoinsSql = `JOIN lovetree_tree_visibility v USING (product_id,subject_id,tree_id)
  JOIN lovetree_tree_discover d USING (product_id,subject_id,tree_id)`;
export const joinedDiscoverOptInSql = `${visibleTreeSql} AND ${discoverEnabledSql}`;

export function hiddenTreeKeysSql(product) {
  return `SELECT sibling.subject_id,sibling.tree_id FROM lovetree_community_hidden_shares h
    JOIN lovetree_shares sibling USING (product_id,share_id) WHERE h.product_id=${product}`;
}

export function hiddenTreeSql(product = 's.product_id', subject = 's.subject_id', tree = 's.tree_id') {
  // #3135: 바깥 줄에 기대지 않는 묶음으로 적어 숨긴 트리 목록을 질의마다 한 번만 만든다.
  // 바깥 줄마다 다시 읽으면 공개 트리 수 × 숨긴 트리 수만큼 걸린다(트리 5,000개에서 10초를 넘었다).
  return `(${product},${subject},${tree}) IN (SELECT h.product_id,sibling.subject_id,sibling.tree_id
    FROM lovetree_community_hidden_shares h JOIN lovetree_shares sibling USING (product_id,share_id))`;
}

export function blockedPairSql(product, first, second) {
  return `EXISTS(SELECT 1 FROM lovetree_community_blocks b WHERE b.product_id=${product}
    AND ((b.blocker_subject_id=${first} AND b.blocked_subject_id=${second})
      OR (b.blocker_subject_id=${second} AND b.blocked_subject_id=${first})))`;
}

// #3135: 보는 사람 하나와 차단한 사이인 주인을 빼는 조건. 보는 사람이 정해진 질의에서는 차단 표를 줄마다 훑지 않고 한 번만 읽는다.
export function blockedWithViewerSql(product, owner, viewer) {
  return `(${owner} IN (SELECT b.blocked_subject_id FROM lovetree_community_blocks b WHERE b.product_id=${product} AND b.blocker_subject_id=${viewer}
    UNION ALL SELECT b.blocker_subject_id FROM lovetree_community_blocks b WHERE b.product_id=${product} AND b.blocked_subject_id=${viewer}))`;
}

// #2351 3단계: 정지·영구 정지·강제 탈퇴 중인 회원의 공개 트리는 모두 빠진다(가장 최근 제재 행으로 판정).
export function suspendedOwnerSql(product = 's.product_id', subject = 's.subject_id') {
  return `EXISTS (SELECT 1 FROM lovetree_community_member_sanctions ms
    WHERE ms.product_id=${product} AND ms.subject_id=${subject}
      AND ms.id=(SELECT max(id) FROM lovetree_community_member_sanctions WHERE product_id=${product} AND subject_id=${subject})
      AND ms.kind IN ('suspend','suspend_permanent','force_withdraw')
      AND (ms.ends_at IS NULL OR ms.ends_at>now()))`;
}

// #2382: 일반 탈퇴 대기(30일 복구 기간) 중인 회원의 공개 트리도 모두 빠진다(같은 거름 방식).
export function pendingDeletionOwnerSql(product = 's.product_id', subject = 's.subject_id') {
  return `EXISTS (SELECT 1 FROM lovetree_account_delete_pending dp
    WHERE dp.product_id=${product} AND dp.subject_id=${subject})`;
}

export const publicUnhiddenTreeSql = `${publicTreeSql} AND NOT ${hiddenTreeSql()} AND NOT ${suspendedOwnerSql()} AND NOT ${pendingDeletionOwnerSql()}`;
export const publicUnhiddenShareSql = `${activeShareSql} AND ${publicUnhiddenTreeSql}`;

export function visibleSocialShareSql(actor) {
  return `${publicUnhiddenShareSql} AND NOT ${blockedPairSql('s.product_id', 's.subject_id', actor)}`;
}
