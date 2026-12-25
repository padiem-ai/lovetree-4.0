import { ROLE_TESTER } from '../admin-roles.js';
import { primeShareModeOrder } from './share-mode-sql.js';
import {
  blockedPairSql, blockedWithViewerSql, discoverOptInSql, discoverShareCandidateSql, publicUnhiddenShareSql, publicUnhiddenTreeSql
} from './social-visibility-sql.js';

// #3213 내 메뉴와 종: 내가 누른 마음 · 내가 쓴 댓글 · 팔로우한 러비가 심은 트리. 있는 표를 읽기만 한다.
// 볼 수 있는 트리인지는 다른 공개 읽기와 같은 조건(social-visibility-sql)이다. 트리에서 사라진 순간은 문서를 읽는 서비스가 뺀다.
const iso = value => (value instanceof Date ? value.toISOString() : value ? String(value) : null);
const STAMP = "'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"'";
const stampSql = column => `to_char(${column} AT TIME ZONE 'UTC', ${STAMP})`;
const role = (subject, name) => `EXISTS (SELECT 1 FROM lovetree_product_roles pr WHERE pr.product_id=$1 AND pr.subject_id=${subject} AND pr.role='${name}')`;
// 내가 안 보기로 한 트리와 러비(가림은 공개 아이디로도 맞춘다 — community-postgres 의 viewer_hidden_owner 와 같다)
const hiddenByMeSql = `EXISTS (SELECT 1 FROM lovetree_viewer_hides vh WHERE vh.product_id=$1 AND vh.subject_id=$2 AND ((vh.kind='tree' AND vh.item_id=s.share_id)
    OR (vh.kind='owner' AND (lower(vh.item_id)=lower(s.subject_id) OR EXISTS (SELECT 1 FROM lovetree_account_handles ha
      WHERE ha.product_id=s.product_id AND ha.subject_id=s.subject_id AND lower(ha.handle)=lower(vh.item_id))))))`;
const openToMeSql = `${publicUnhiddenShareSql} AND NOT ${blockedWithViewerSql('$1', 's.subject_id', '$2')} AND NOT ${hiddenByMeSql}`;
const openMomentSql = moment => `NOT EXISTS (SELECT 1 FROM lovetree_community_hidden_moments hm
    WHERE hm.product_id=s.product_id AND hm.subject_id=s.subject_id AND hm.tree_id=s.tree_id AND hm.moment_id=${moment})
  AND NOT EXISTS (SELECT 1 FROM lovetree_viewer_hides vm WHERE vm.product_id=$1 AND vm.subject_id=$2 AND vm.kind='moment' AND vm.item_id=${moment})`;

// $1 제품 · $2 나 · $3·$4 이어 읽을 자리 · $5 줄 수
const pageSql = inner => `SELECT mine.*, ${stampSql('mine.at')} AS stamp FROM (${inner}) mine
  WHERE $3::text IS NULL OR (mine.at, mine.id) < ($3::timestamptz, $4::text)
  ORDER BY mine.at DESC, mine.id DESC LIMIT $5`;

// 같은 트리의 같은 순간은 공유 주소가 여럿이어도 한 줄이다.
const HEARTS = pageSql(`SELECT DISTINCT ON (s.subject_id, s.tree_id, r.moment_id) (r.share_id || '|' || r.moment_id) COLLATE "C" AS id,
    r.share_id, r.moment_id, r.created_at AS at, s.subject_id AS owner_id, s.tree_id
  FROM lovetree_community_reactions r JOIN lovetree_shares s ON s.product_id=r.product_id AND s.share_id=r.share_id
  WHERE r.product_id=$1 AND r.subject_id=$2 AND r.target_kind='moment' AND r.kind='heart' AND ${openToMeSql} AND ${openMomentSql('r.moment_id')}
  ORDER BY s.subject_id, s.tree_id, r.moment_id, r.created_at DESC, r.share_id`);

// 답글은 부모가 화면에 나올 때만(가린 댓글 · 차단한 사이 · 시험 계정의 댓글 아래 것은 화면에도 없다)
const COMMENTS = pageSql(`SELECT c.comment_id COLLATE "C" AS id, c.share_id, c.moment_id, c.target_kind, c.body, c.created_at AS at, s.subject_id AS owner_id, s.tree_id
  FROM lovetree_community_comments c JOIN lovetree_shares s ON s.product_id=c.product_id AND s.share_id=c.share_id
  WHERE c.product_id=$1 AND c.subject_id=$2 AND c.status='visible' AND ${openToMeSql} AND ${openMomentSql('c.moment_id')}
    AND (c.parent_id IS NULL OR EXISTS (SELECT 1 FROM lovetree_community_comments up WHERE up.product_id=c.product_id AND up.comment_id=c.parent_id
      AND up.status IN ('visible','deleted') AND NOT ${blockedPairSql('$1', '$2', 'up.subject_id')} AND NOT ${role('up.subject_id', ROLE_TESTER)}))`);

// 심은 때 = 처음 공개한 때. 공개로 바꾼 때는 다시 공개하면 새 값이 되고, 공유 주소를 처음 만든 때는 남는다. 둘 가운데 이른 쪽을 쓴다.
const plantedSql = order => pageSql(`SELECT DISTINCT ON (s.subject_id, s.tree_id) s.share_id COLLATE "C" AS id, s.share_id, s.subject_id AS owner_id, s.tree_id,
    LEAST((SELECT min(v.updated_at) FROM lovetree_tree_visibility v WHERE v.product_id=s.product_id AND v.subject_id=s.subject_id AND v.tree_id=s.tree_id),
      (SELECT min(o.created_at) FROM lovetree_shares o WHERE o.product_id=s.product_id AND o.subject_id=s.subject_id AND o.tree_id=s.tree_id)) AS at
  FROM lovetree_community_follows f JOIN lovetree_shares s ON s.product_id=f.product_id AND s.subject_id=f.followee_subject_id
  WHERE f.product_id=$1 AND f.follower_subject_id=$2 AND ${discoverShareCandidateSql} AND ${discoverOptInSql()} AND ${publicUnhiddenTreeSql}
    AND NOT ${blockedWithViewerSql('$1', 's.subject_id', '$2')} AND NOT ${hiddenByMeSql} AND NOT ${role('s.subject_id', ROLE_TESTER)}
  ORDER BY s.subject_id, s.tree_id, ${order}s.created_at DESC, s.share_id DESC`);

export function createMyActsRepo(base, pool) {
  const page = async (sql, { productId, subjectId, before = null, limit }) => {
    const { rows } = await pool.query(sql, [productId, subjectId, before?.at ?? null, before?.id ?? null, limit]);
    return rows.map(row => ({
      id: row.id, shareId: row.share_id, momentId: row.moment_id || '', treeId: row.tree_id, ownerId: row.owner_id, at: iso(row.at), stamp: row.stamp,
      ...(row.body === undefined ? {} : { body: row.body })
    }));
  };
  return {
    ...base,
    listMyHearts: input => page(HEARTS, input),
    listMyComments: input => page(COMMENTS, input),
    listPlantedByFollows: async input => page(plantedSql(await primeShareModeOrder(pool)), input)
  };
}
