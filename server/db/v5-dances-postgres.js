// #3376 내 춤(표 lovetree_v5_dances): 움직임 숫자 · 캐릭터 · 영상 번호만. 목록은 묶음(pack)을 읽지 않는다.
import { inTurn, iso, settled, tableMissing } from './v5-post-sql.js';

export const V5_DANCES_TABLE = 'lovetree_v5_dances';
const COLUMNS = 'dance_id, subject_id, name, video_id, people, open, bytes, created_at, updated_at, hidden_at';
/** 신고와 자동 검사가 읽는 글은 이름뿐이다. 나만 보는 것은 주지 않는다. */
const rowOf = row => row ? { id: row.dance_id, subjectId: row.subject_id, name: row.name, video: row.video_id, people: row.people, open: row.open === true, bytes: row.bytes,
  createdAt: iso(row.created_at), updatedAt: iso(row.updated_at), hiddenAt: iso(row.hidden_at), text: row.open === true ? row.name : '' } : null;

export function createV5DancesRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    mine: ({ productId, subjectId, limit }) => settled(async () => ({
      rows: (await pool.query(`SELECT ${COLUMNS} FROM ${V5_DANCES_TABLE} WHERE product_id=$1 AND subject_id=$2 ORDER BY updated_at DESC, dance_id LIMIT $3`, [productId, subjectId, limit])).rows.map(rowOf)
    })),
    async find({ productId, id }) {
      try { return rowOf((await pool.query(`SELECT ${COLUMNS} FROM ${V5_DANCES_TABLE} WHERE product_id=$1 AND dance_id=$2`, [productId, id])).rows[0]); }
      catch (error) { if (tableMissing(error)) return null; throw error; }
    },
    async pack({ productId, id }) { return (await pool.query(`SELECT pack FROM ${V5_DANCES_TABLE} WHERE product_id=$1 AND dance_id=$2`, [productId, id])).rows[0]?.pack || null; },
    // 같은 춤을 다시 보내면 같은 자리다(이름과 열기만 바뀐다).
    add: ({ productId, id, subjectId, name, video, people, open, pack, digest, most, mostBytes }) => settled(() => inTurn(pool, { name: V5_DANCES_TABLE, productId, subjectId }, async client => {
      const old = (await client.query(`SELECT dance_id, hidden_at FROM ${V5_DANCES_TABLE} WHERE product_id=$1 AND subject_id=$2 AND digest=$3`, [productId, subjectId, digest])).rows[0];
      if (old?.hidden_at) return { hidden: true };
      if (old) return { row: rowOf((await client.query(`UPDATE ${V5_DANCES_TABLE} SET name=$3, open=$4, updated_at=now() WHERE product_id=$1 AND dance_id=$2 RETURNING ${COLUMNS}`, [productId, old.dance_id, name, open])).rows[0]) };
      const { rows } = await client.query(`SELECT count(*)::int AS n, COALESCE(sum(bytes), 0)::bigint AS size FROM ${V5_DANCES_TABLE} WHERE product_id=$1 AND subject_id=$2`, [productId, subjectId]);
      if (rows[0].n >= most || Number(rows[0].size) + pack.length > mostBytes) return { full: true };
      return { row: rowOf((await client.query(`INSERT INTO ${V5_DANCES_TABLE}(product_id, dance_id, subject_id, name, video_id, people, open, bytes, digest, pack)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${COLUMNS}`, [productId, id, subjectId, name, video, people, open, pack.length, digest, pack])).rows[0]) };
    })),
    // 내 것만. 주지 않은 칸은 그대로 둔다. 운영이 가린 것은 고치지 못한다.
    change: ({ productId, id, subjectId, name = null, open = null }) => settled(async () => {
      const own = [productId, id, subjectId];
      const { rows } = await pool.query(`UPDATE ${V5_DANCES_TABLE} SET name=COALESCE($4::text, name), open=COALESCE($5::boolean, open), updated_at=now()
        WHERE product_id=$1 AND dance_id=$2 AND subject_id=$3 AND hidden_at IS NULL RETURNING ${COLUMNS}`, [...own, name, open]);
      if (rows[0]) return { row: rowOf(rows[0]) };
      return (await pool.query(`SELECT 1 FROM ${V5_DANCES_TABLE} WHERE product_id=$1 AND dance_id=$2 AND subject_id=$3`, own)).rows[0] ? { hidden: true } : { gone: true };
    }),
    remove: ({ productId, subjectId, id }) => settled(async () => ({ removed: (await pool.query(`DELETE FROM ${V5_DANCES_TABLE} WHERE product_id=$1 AND subject_id=$2 AND dance_id=$3`, [productId, subjectId, id])).rowCount > 0 })),
    async setHidden({ productId, id, hidden, at, text = null }) {
      const got = await settled(async () => ({ changed: (await pool.query(`UPDATE ${V5_DANCES_TABLE} SET hidden_at=CASE WHEN $3::boolean THEN $4::timestamptz END
        WHERE product_id=$1 AND dance_id=$2 AND (hidden_at IS NOT NULL)<>$3::boolean AND ($5::text IS NULL OR open AND name=$5)`, [productId, id, hidden === true, at, text])).rowCount > 0 }));
      return got.missing ? { missing: true, changed: false } : got;
    }
  };
}
