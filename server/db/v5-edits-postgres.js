// #3376 내 편집과 방송국(표 lovetree_v5_edits · lovetree_v5_edit_hearts). 영상이 아니라 "노래 몇 초에 어느 카메라"의 차례만 둔다.
import { inTurn, iso, postHearts, settled, tableMissing } from './v5-post-sql.js';

export const V5_EDITS_TABLE = 'lovetree_v5_edits';
export const V5_EDIT_HEARTS_TABLE = 'lovetree_v5_edit_hearts';
/** 신고와 자동 검사가 읽는 글: 이름과 노래 이름. 나만 보는 것은 주지 않는다. */
export const editText = row => row.open ? [row.title, row.song].filter(Boolean).join(' · ') : '';
const rowOf = row => {
  if (!row) return null;
  const out = { id: row.edit_id, subjectId: row.subject_id, stage: row.stage_video, title: row.title, song: row.song, cut: row.cut, open: row.open === true,
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at), hiddenAt: iso(row.hidden_at), hearts: Number(row.hearts) || 0, hearted: row.hearted === true };
  return { ...out, text: editText(out) };
};

export function createV5EditsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  const { countSql, mineSql, count, heart } = postHearts(pool, { posts: V5_EDITS_TABLE, hearts: V5_EDIT_HEARTS_TABLE, key: 'edit_id' });
  return {
    heart,
    mine: ({ productId, subjectId, stage = null, limit }) => settled(async () => ({
      rows: (await pool.query(`SELECT s.*, ${countSql} AS hearts FROM ${V5_EDITS_TABLE} s WHERE s.product_id=$1 AND s.subject_id=$2 AND ($3::text IS NULL OR s.stage_video=$3)
        ORDER BY s.updated_at DESC, s.edit_id LIMIT $4`, [productId, subjectId, stage, limit])).rows.map(rowOf)
    })),
    // 방송국: 열어 둔 것만 새것부터.
    casts: ({ productId, viewerSubjectId, stage = null, limit }) => settled(async () => ({
      rows: (await pool.query(`SELECT s.*, ${countSql} AS hearts, ${mineSql('$2')} AS hearted
        FROM (SELECT * FROM ${V5_EDITS_TABLE} WHERE product_id=$1 AND open AND hidden_at IS NULL AND ($3::text IS NULL OR stage_video=$3) ORDER BY updated_at DESC, edit_id LIMIT $4) s
        ORDER BY s.updated_at DESC, s.edit_id`, [productId, viewerSubjectId, stage, limit])).rows.map(rowOf)
    })),
    async find({ productId, id }) {
      try { return rowOf((await pool.query(`SELECT * FROM ${V5_EDITS_TABLE} WHERE product_id=$1 AND edit_id=$2`, [productId, id])).rows[0]); }
      catch (error) { if (tableMissing(error)) return null; throw error; }
    },
    add: ({ productId, id, subjectId, stage, title, song, cut, open, most }) => settled(() => inTurn(pool, { name: V5_EDITS_TABLE, productId, subjectId }, async client => {
      const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${V5_EDITS_TABLE} WHERE product_id=$1 AND subject_id=$2`, [productId, subjectId]);
      if (rows[0].n >= most) return { full: true };
      return { row: rowOf((await client.query(`INSERT INTO ${V5_EDITS_TABLE}(product_id, edit_id, subject_id, stage_video, title, song, cut, open) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [productId, id, subjectId, stage, title, song, cut, open])).rows[0]) };
    })),
    // 내 것만. 운영이 가린 것은 고치지 못한다.
    change: ({ productId, id, subjectId, title, cut, open }) => settled(async () => {
      const own = [productId, id, subjectId];
      const { rows } = await pool.query(`UPDATE ${V5_EDITS_TABLE} SET title=$4, cut=$5, open=$6, updated_at=now() WHERE product_id=$1 AND edit_id=$2 AND subject_id=$3 AND hidden_at IS NULL RETURNING *`, [...own, title, cut, open]);
      if (rows[0]) return { row: { ...rowOf(rows[0]), hearts: await count(productId, id) } };
      return (await pool.query(`SELECT 1 FROM ${V5_EDITS_TABLE} WHERE product_id=$1 AND edit_id=$2 AND subject_id=$3`, own)).rows[0] ? { hidden: true } : { gone: true };
    }),
    remove: ({ productId, subjectId, id }) => settled(async () => ({ removed: (await pool.query(`DELETE FROM ${V5_EDITS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND edit_id=$3`, [productId, subjectId, id])).rowCount > 0 })),
    async setHidden({ productId, id, hidden, at, text = null }) {
      const got = await settled(async () => ({ changed: (await pool.query(`UPDATE ${V5_EDITS_TABLE} SET hidden_at=CASE WHEN $3::boolean THEN $4::timestamptz END
        WHERE product_id=$1 AND edit_id=$2 AND (hidden_at IS NOT NULL)<>$3::boolean AND ($5::text IS NULL OR open AND concat_ws(' · ', NULLIF(title, ''), NULLIF(song, ''))=$5)`, [productId, id, hidden === true, at, text])).rowCount > 0 }));
      return got.missing ? { missing: true, changed: false } : got;
    }
  };
}
