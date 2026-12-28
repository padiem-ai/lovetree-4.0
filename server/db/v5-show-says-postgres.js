// #3376 공연 속마음 저장소(표 lovetree_v5_show_says · lovetree_v5_show_say_hearts). 표가 아직 없으면 missing 이다.
import { countedSql, iso, noWorkspace, tableMissing } from './v5-post-sql.js';

export const V5_SHOW_SAYS_TABLE = 'lovetree_v5_show_says';
export const V5_SHOW_SAY_HEARTS_TABLE = 'lovetree_v5_show_say_hearts';

const rowOf = row => row && ({ id: row.say_id, subjectId: row.subject_id, showKey: row.show_key, text: row.body, feel: row.feel,
  createdAt: iso(row.created_at), updatedAt: iso(row.updated_at), hiddenAt: iso(row.hidden_at), hearts: Number(row.hearts) || 0, hearted: row.hearted === true });
const heartsSql = `(SELECT count(*)::int FROM ${V5_SHOW_SAY_HEARTS_TABLE} h WHERE h.product_id=s.product_id AND h.say_id=s.say_id AND ${countedSql('h')})`;

export function createV5ShowSaysRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  const heartsOf = async (productId, id) => Number((await pool.query(`SELECT ${heartsSql} AS hearts FROM ${V5_SHOW_SAYS_TABLE} s WHERE s.product_id=$1 AND s.say_id=$2`, [productId, id])).rows[0]?.hearts) || 0;
  return {
    async list({ productId, showKey, viewerSubjectId, limit }) {
      const columns = `s.*, ${heartsSql} AS hearts, EXISTS (SELECT 1 FROM ${V5_SHOW_SAY_HEARTS_TABLE} m WHERE m.product_id=s.product_id AND m.say_id=s.say_id AND m.subject_id=$3) AS hearted`;
      try {
        const [all, own] = await Promise.all([
          pool.query(`SELECT ${columns} FROM (SELECT * FROM ${V5_SHOW_SAYS_TABLE} WHERE product_id=$1 AND show_key=$2 AND hidden_at IS NULL AND subject_id<>$3
            ORDER BY created_at DESC, say_id DESC LIMIT $4) s ORDER BY s.created_at DESC, s.say_id DESC`, [productId, showKey, viewerSubjectId, limit]),
          pool.query(`SELECT ${columns} FROM ${V5_SHOW_SAYS_TABLE} s WHERE s.product_id=$1 AND s.show_key=$2 AND s.subject_id=$3`, [productId, showKey, viewerSubjectId])
        ]);
        return { missing: false, rows: all.rows.map(rowOf), mine: rowOf(own.rows[0]) || null };
      } catch (error) {
        if (tableMissing(error)) return { missing: true, rows: [], mine: null };
        throw error;
      }
    },
    async find({ productId, id }) {
      try { return rowOf((await pool.query(`SELECT * FROM ${V5_SHOW_SAYS_TABLE} WHERE product_id=$1 AND say_id=$2`, [productId, id])).rows[0]) || null; }
      catch (error) { if (tableMissing(error)) return null; throw error; }
    },
    // 공연마다 회원 한 줄. 운영이 가린 글은 고치지 못한다.
    async save({ productId, id, subjectId, showKey, text, feel, most }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_SHOW_SAYS_TABLE} (product_id, say_id, subject_id, show_key, body, feel)
           SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::text
            WHERE EXISTS (SELECT 1 FROM ${V5_SHOW_SAYS_TABLE} WHERE product_id=$1 AND subject_id=$3 AND show_key=$4)
               OR (SELECT count(*) FROM ${V5_SHOW_SAYS_TABLE} WHERE product_id=$1 AND subject_id=$3) < $7
           ON CONFLICT (product_id, show_key, subject_id) DO UPDATE SET body=EXCLUDED.body, feel=EXCLUDED.feel, updated_at=now()
             WHERE ${V5_SHOW_SAYS_TABLE}.hidden_at IS NULL
           RETURNING *`, [productId, id, subjectId, showKey, text, feel, most]);
        if (rows[0]) return { missing: false, row: { ...rowOf(rows[0]), hearts: rows[0].say_id === id ? 0 : await heartsOf(productId, rows[0].say_id) } };
        const own = await pool.query(`SELECT 1 FROM ${V5_SHOW_SAYS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND show_key=$3`, [productId, subjectId, showKey]);
        return own.rows[0] ? { missing: false, hidden: true } : { missing: false, full: true };
      } catch (error) {
        if (tableMissing(error)) return { missing: true };
        if (noWorkspace(error)) return { missing: false, noWorkspace: true };
        throw error;
      }
    },
    async remove({ productId, subjectId, showKey }) {
      try {
        const { rowCount } = await pool.query(`DELETE FROM ${V5_SHOW_SAYS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND show_key=$3`, [productId, subjectId, showKey]);
        return { missing: false, removed: rowCount > 0 };
      } catch (error) { if (tableMissing(error)) return { missing: true, removed: false }; throw error; }
    },
    async heart({ productId, id, subjectId, on, most }) {
      try {
        if (on) {
          await pool.query(`INSERT INTO ${V5_SHOW_SAY_HEARTS_TABLE} (product_id, say_id, subject_id) SELECT $1::text, $2::text, $3::text
            WHERE (SELECT count(*) FROM ${V5_SHOW_SAY_HEARTS_TABLE} WHERE product_id=$1 AND subject_id=$3) < $4 ON CONFLICT DO NOTHING`, [productId, id, subjectId, most]);
          const kept = await pool.query(`SELECT 1 FROM ${V5_SHOW_SAY_HEARTS_TABLE} WHERE product_id=$1 AND say_id=$2 AND subject_id=$3`, [productId, id, subjectId]);
          if (!kept.rows[0]) return { missing: false, full: true };
        } else await pool.query(`DELETE FROM ${V5_SHOW_SAY_HEARTS_TABLE} WHERE product_id=$1 AND say_id=$2 AND subject_id=$3`, [productId, id, subjectId]);
        return { missing: false, hearts: await heartsOf(productId, id) };
      } catch (error) {
        if (tableMissing(error)) return { missing: true };
        if (noWorkspace(error)) return { missing: false, noWorkspace: true };
        if (error?.code === '23503') return { missing: false, gone: true };
        throw error;
      }
    },
    // text 를 주면 그 글일 때만 가린다. 판단하는 사이 고쳐 쓴 글은 다시 본다.
    async setHidden({ productId, id, hidden, at, text = null }) {
      try {
        const { rowCount } = await pool.query(`UPDATE ${V5_SHOW_SAYS_TABLE} SET hidden_at=CASE WHEN $3::boolean THEN $4::timestamptz END
          WHERE product_id=$1 AND say_id=$2 AND (hidden_at IS NOT NULL)<>$3::boolean AND ($5::text IS NULL OR body=$5)`, [productId, id, hidden === true, at, text]);
        return { missing: false, changed: rowCount > 0 };
      } catch (error) { if (tableMissing(error)) return { missing: true, changed: false }; throw error; }
    }
  };
}
