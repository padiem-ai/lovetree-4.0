import { lockWorkspace, moderationTransaction } from './moderation-lock-postgres.js';

// 트리 공개 상태 저장소 (2026-11-30 #1813: 새 트리는 나만 보기로 시작한다).
// 행이 없으면 나만 보기(비공개)다. 주인이 공개로 바꾼 트리만 'public' 행이 쌓인다.
// 나만 보기로 바꾸면 행을 지운다. 누구나 무료로 바꿀 수 있다 — 본인 트리만(#830).
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;

// #3213: 공개·소개 행이 없어도 같은 트리의 만들기·재사용·닫기가 같은 줄에 선다.
// 트리 잠금 → 필요하면 문서 잠금 → 미리보기·공유 행 순서. 반드시 트랜잭션 전용 연결에서 호출한다.
export function lockTreeShares(client, { productId, subjectId, treeId }) {
  return client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [JSON.stringify(['lovetree-tree-shares', productId, subjectId, treeId])]);
}

export async function writeTreeVisibility(client, { productId, subjectId, treeId, visibility }) {
  if (visibility === 'public') {
    await client.query(
      "INSERT INTO lovetree_tree_visibility (product_id, subject_id, tree_id, visibility) VALUES ($1,$2,$3,'public') ON CONFLICT (product_id, subject_id, tree_id) DO UPDATE SET visibility='public', updated_at=now()",
      [productId, subjectId, treeId]
    );
  } else {
    // 나만 보기는 기본값이므로 행을 지운다(행이 없으면 나만 보기다).
    await client.query(
      'DELETE FROM lovetree_tree_visibility WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3',
      [productId, subjectId, treeId]
    );
  }
  return visibility;
}

export function createTreeVisibilityRepo(pool) {
  return {
    async get({ productId, subjectId, treeId }) {
      const result = await pool.query(
        "SELECT updated_at FROM lovetree_tree_visibility WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND visibility='public'",
        [productId, subjectId, treeId]
      );
      const row = result.rows[0];
      return row ? { visibility: 'public', updatedAt: iso(row.updated_at) } : { visibility: 'private', updatedAt: null };
    },
    async getForModeration({ productId, subjectId, treeId }) {
      const { rows: [row] } = await pool.query(
        "SELECT xmin::text AS write_id,updated_at::text AS updated_at FROM lovetree_tree_visibility WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND visibility='public'",
        [productId, subjectId, treeId]
      );
      return row ? { visibility: 'public', version: `${row.write_id}:${row.updated_at}` } : { visibility: 'private' };
    },
    // 주어진 트리 가운데 공개 행이 있는 트리 id 집합.
    async publicTreeIds({ productId, subjectId, treeIds }) {
      if (!treeIds.length) return new Set();
      const result = await pool.query(
        "SELECT tree_id FROM lovetree_tree_visibility WHERE product_id=$1 AND subject_id=$2 AND tree_id=ANY($3::text[]) AND visibility='public'",
        [productId, subjectId, treeIds]
      );
      return new Set(result.rows.map(row => row.tree_id));
    },
    async set(input) {
      return moderationTransaction(pool, async client => {
        await lockTreeShares(client, input);
        await lockWorkspace(client, input.productId, input.subjectId);
        return writeTreeVisibility(client, input);
      });
    }
  };
}
