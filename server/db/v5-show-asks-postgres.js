// #3376 공연 요청(표 lovetree_v5_show_asks): open 공연을 열어 달라 · sync 소리가 안 맞는 자리. 쓴 회원과 운영만 본다.
import { inTurn, iso, settled } from './v5-post-sql.js';

export const V5_SHOW_ASKS_TABLE = 'lovetree_v5_show_asks';
const rowOf = row => ({ id: row.ask_id, subjectId: row.subject_id, kind: row.kind, what: row.what, state: row.state, createdAt: iso(row.created_at) });

export function createV5ShowAsksRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    mine: ({ productId, subjectId, limit }) => settled(async () => ({
      rows: (await pool.query(`SELECT * FROM ${V5_SHOW_ASKS_TABLE} WHERE product_id=$1 AND subject_id=$2 ORDER BY created_at DESC, ask_id LIMIT $3`, [productId, subjectId, limit])).rows.map(rowOf)
    })),
    // 같은 말을 다시 보내면 먼저 것을 준다.
    add: ({ productId, id, subjectId, kind, what, perDay, most }) => settled(() => inTurn(pool, { name: V5_SHOW_ASKS_TABLE, productId, subjectId }, async client => {
      const old = await client.query(`SELECT * FROM ${V5_SHOW_ASKS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND kind=$3 AND what=$4`, [productId, subjectId, kind, what]);
      if (old.rows[0]) return { row: rowOf(old.rows[0]) };
      const { rows } = await client.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE created_at>now()-interval '1 day')::int AS today FROM ${V5_SHOW_ASKS_TABLE} WHERE product_id=$1 AND subject_id=$2`, [productId, subjectId]);
      if (rows[0].n >= most || rows[0].today >= perDay) return { full: true };
      return { row: rowOf((await client.query(`INSERT INTO ${V5_SHOW_ASKS_TABLE}(product_id, ask_id, subject_id, kind, what) VALUES ($1, $2, $3, $4, $5) RETURNING *`, [productId, id, subjectId, kind, what])).rows[0]) };
    })).catch(error => {
      if (error?.code === '23514' && error.constraint === 'lovetree_v5_show_asks_kind_check') return { missing: true };
      throw error;
    }),
    remove: ({ productId, subjectId, id }) => settled(async () => ({ removed: (await pool.query(`DELETE FROM ${V5_SHOW_ASKS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND ask_id=$3`, [productId, subjectId, id])).rowCount > 0 })),
    all: ({ productId, state, limit }) => settled(async () => ({
      rows: (await pool.query(`SELECT * FROM ${V5_SHOW_ASKS_TABLE} WHERE product_id=$1 AND state=$2 ORDER BY created_at DESC, ask_id LIMIT $3`, [productId, state, limit])).rows.map(rowOf)
    })),
    judge: ({ productId, id, state }) => settled(async () => ({ found: (await pool.query(`UPDATE ${V5_SHOW_ASKS_TABLE} SET state=$3 WHERE product_id=$1 AND ask_id=$2`, [productId, id, state])).rowCount > 0 }))
  };
}
