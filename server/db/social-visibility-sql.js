// 공유 행의 별칭은 s다. 인자에는 호출 쿼리가 정한 열이나 바인딩 자리만 전달한다.
export const DISCOVER_MIN_MOMENTS = 3;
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
  return `EXISTS (${hiddenTreeKeysSql(product)} AND sibling.subject_id=${subject} AND sibling.tree_id=${tree})`;
}

export function blockedPairSql(product, first, second) {
  return `EXISTS(SELECT 1 FROM lovetree_community_blocks b WHERE b.product_id=${product}
    AND ((b.blocker_subject_id=${first} AND b.blocked_subject_id=${second})
      OR (b.blocker_subject_id=${second} AND b.blocked_subject_id=${first})))`;
}

export const publicUnhiddenTreeSql = `${publicTreeSql} AND NOT ${hiddenTreeSql()}`;
export const publicUnhiddenShareSql = `${activeShareSql} AND ${publicUnhiddenTreeSql}`;

export function visibleSocialShareSql(actor) {
  return `${publicUnhiddenShareSql} AND NOT ${blockedPairSql('s.product_id', 's.subject_id', actor)}`;
}
