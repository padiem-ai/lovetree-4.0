import { inTurn, settled } from './v5-post-sql.js';
export const V5_TIPS_TABLE = 'lovetree_v5_tips';
export function createV5TipsRepo(pool) {
  return { add: ({ productId, id, ref, kind, text, most }) => settled(() => inTurn(pool, { name: V5_TIPS_TABLE, productId, subjectId: '' }, async client => {
    const {rows} = await client.query(`SELECT count(*)::int AS n FROM ${V5_TIPS_TABLE} WHERE product_id=$1`, [productId]);
    if (rows[0].n >= most) return { full: true };
    await client.query(`INSERT INTO ${V5_TIPS_TABLE}(product_id, tip_id, ref, kind, text) VALUES ($1,$2,$3,$4,$5)`, [productId,id,ref,kind,text]);
    return {};
  })) };
}
