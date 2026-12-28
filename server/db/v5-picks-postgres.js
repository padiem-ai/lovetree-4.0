// #3376 회원이 고른 것(표 lovetree_v5_picks): next 다음 공연 투표 · pal 단짝 · star 추천 트리 즐겨찾기.
import { countedSql, inTurn, settled } from './v5-post-sql.js';

export const V5_PICKS_TABLE = 'lovetree_v5_picks';

export function createV5PicksRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    mine: ({ productId, subjectId, kind }) => settled(async () => ({
      items: (await pool.query(`SELECT item FROM ${V5_PICKS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND kind=$3 ORDER BY created_at DESC, item`, [productId, subjectId, kind])).rows.map(row => row.item)
    })),
    // 묻는 것만 센다. 시험 계정과 정지된 회원의 것은 빼고 센다.
    counts: ({ productId, kind, items }) => settled(async () => {
      const { rows } = await pool.query(`SELECT p.item, count(*)::int AS n FROM ${V5_PICKS_TABLE} p WHERE p.product_id=$1 AND p.kind=$2 AND p.item=ANY($3::text[]) AND ${countedSql('p')} GROUP BY p.item`, [productId, kind, items]);
      return { counts: new Map(rows.map(row => [row.item, row.n])) };
    }),
    // most 개까지. only 면 앞의 것을 거두고 하나만 남긴다.
    add: ({ productId, subjectId, kind, item, most, only = false }) => settled(() => inTurn(pool, { name: V5_PICKS_TABLE, productId, subjectId }, async client => {
      const own = [productId, subjectId, kind, item];
      if (only) await client.query(`DELETE FROM ${V5_PICKS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND kind=$3 AND item<>$4`, own);
      else {
        const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${V5_PICKS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND kind=$3 AND item<>$4`, own);
        if (rows[0].n >= most) return { full: true };
      }
      await client.query(`INSERT INTO ${V5_PICKS_TABLE}(product_id, subject_id, kind, item) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, own);
      return {};
    })),
    // item 이 없으면 그 종류를 모두 거둔다.
    drop: ({ productId, subjectId, kind, item = null }) => settled(async () => {
      await pool.query(`DELETE FROM ${V5_PICKS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND kind=$3 AND ($4::text IS NULL OR item=$4)`, [productId, subjectId, kind, item]);
      return {};
    })
  };
}
