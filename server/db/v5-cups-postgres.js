// #3021 6번(취향 월드컵 작품): 러브트리 5(/v5/) 월드컵·참여 기록 저장소(표 lovetree_v5_cups · lovetree_v5_cup_plays).
// 5 전용 표다 — 4.1 은 읽지 않는다. 쓰기는 만든 사람(subject_id)만 허용한다(참여 기록은 로그인한 사람 누구나).
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 빈 목록, 쓰기는 missing 으로 알린다.
export const V5_CUPS_TABLE = 'lovetree_v5_cups';
export const V5_CUP_PLAYS_TABLE = 'lovetree_v5_cup_plays';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missing = (error, table) => error?.code === '42P01' && String(error.message || '').includes(table);
const COLUMNS = `product_id, cup_id, subject_id, title, topic, field, candidates, visibility, recommended, created_at, updated_at`;
const candidatesOf = value => Array.isArray(value) ? value : (() => { try { return JSON.parse(value || '[]'); } catch { return []; } })();

function cupOf(row) {
  return {
    cupId: row.cup_id, subjectId: row.subject_id, title: row.title, topic: row.topic || '',
    field: row.field || 'all', candidates: candidatesOf(row.candidates),
    visibility: row.visibility || 'private', recommended: row.recommended === true,
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at)
  };
}

export function createV5CupsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async create({ productId, cup }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_CUPS_TABLE}
             (product_id, cup_id, subject_id, title, topic, field, candidates, visibility, recommended)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
           ON CONFLICT (product_id, cup_id) DO NOTHING
           RETURNING ${COLUMNS}`,
          [productId, cup.cupId, cup.subjectId, cup.title, cup.topic || '', cup.field || 'all',
            JSON.stringify(cup.candidates || []), cup.visibility || 'private', cup.recommended === true]
        );
        if (rows[0]) return { created: true, missing: false, cup: cupOf(rows[0]) };
        const existing = await pool.query(`SELECT ${COLUMNS} FROM ${V5_CUPS_TABLE} WHERE product_id = $1 AND cup_id = $2`, [productId, cup.cupId]);
        return { created: false, missing: false, cup: existing.rows[0] ? cupOf(existing.rows[0]) : null };
      } catch (error) {
        if (missing(error, V5_CUPS_TABLE)) return { created: false, missing: true, cup: null };
        throw error;
      }
    },
    async find({ productId, cupId }) {
      try {
        const { rows } = await pool.query(`SELECT ${COLUMNS} FROM ${V5_CUPS_TABLE} WHERE product_id = $1 AND cup_id = $2`, [productId, cupId]);
        return rows[0] ? cupOf(rows[0]) : null;
      } catch (error) {
        if (missing(error, V5_CUPS_TABLE)) return null;
        throw error;
      }
    },
    async update({ productId, cupId, patch }) {
      try {
        const { rows } = await pool.query(
          `UPDATE ${V5_CUPS_TABLE} SET
             title = $3, topic = $4, field = $5, candidates = $6::jsonb, visibility = $7, recommended = $8, updated_at = now()
           WHERE product_id = $1 AND cup_id = $2
           RETURNING ${COLUMNS}`,
          [productId, cupId, patch.title, patch.topic || '', patch.field || 'all',
            JSON.stringify(patch.candidates || []), patch.visibility || 'private', patch.recommended === true]
        );
        return { missing: false, cup: rows[0] ? cupOf(rows[0]) : null };
      } catch (error) {
        if (missing(error, V5_CUPS_TABLE)) return { missing: true, cup: null };
        throw error;
      }
    },
    async remove({ productId, cupId }) {
      try {
        const { rowCount } = await pool.query(`DELETE FROM ${V5_CUPS_TABLE} WHERE product_id = $1 AND cup_id = $2`, [productId, cupId]);
        return { removed: (rowCount || 0) > 0 };
      } catch (error) {
        if (missing(error, V5_CUPS_TABLE)) return { removed: false };
        throw error;
      }
    },
    async listByVisibility({ productId, visibility, limit = 30 }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_CUPS_TABLE}
            WHERE product_id = $1 AND visibility = $2
            ORDER BY created_at DESC, cup_id DESC
            LIMIT $3`,
          [productId, visibility, limit]
        );
        return rows.map(cupOf);
      } catch (error) {
        if (missing(error, V5_CUPS_TABLE)) return [];
        throw error;
      }
    },
    async listByOwner({ productId, subjectId, limit = 100 }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_CUPS_TABLE}
            WHERE product_id = $1 AND subject_id = $2
            ORDER BY created_at DESC, cup_id DESC
            LIMIT $3`,
          [productId, subjectId, limit]
        );
        return rows.map(cupOf);
      } catch (error) {
        if (missing(error, V5_CUPS_TABLE)) return [];
        throw error;
      }
    },
    async countByOwner({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT count(*)::int AS n FROM ${V5_CUPS_TABLE} WHERE product_id = $1 AND subject_id = $2`,
          [productId, subjectId]
        );
        return Number(rows[0]?.n) || 0;
      } catch (error) {
        if (missing(error, V5_CUPS_TABLE)) return 0;
        throw error;
      }
    },
    // 참여 기록 한 줄(한 사람 한 월드컵). 다시 하면 우승·경로를 새 값으로 맞춘다 — 월드컵 원본 대진은 건드리지 않는다.
    async savePlay({ productId, cupId, subjectId, winner, path }) {
      try {
        const { rowCount } = await pool.query(
          `INSERT INTO ${V5_CUP_PLAYS_TABLE} (product_id, cup_id, subject_id, winner, path, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, now(), now())
           ON CONFLICT (product_id, cup_id, subject_id)
           DO UPDATE SET winner = EXCLUDED.winner, path = EXCLUDED.path, updated_at = now()`,
          [productId, cupId, subjectId, winner, JSON.stringify(Array.isArray(path) ? path : [])]
        );
        return { missing: false, created: (rowCount || 0) > 0 };
      } catch (error) {
        if (missing(error, V5_CUP_PLAYS_TABLE)) return { missing: true, created: false };
        throw error;
      }
    },
    // 월드컵별 참여 수 — 실제로 남은 줄만 센다(지어낸 수 없음).
    async playCounts({ productId, cupIds }) {
      const out = new Map(cupIds.map(id => [id, 0]));
      if (!cupIds.length) return out;
      try {
        const { rows } = await pool.query(
          `SELECT cup_id, count(*)::int AS n FROM ${V5_CUP_PLAYS_TABLE}
            WHERE product_id = $1 AND cup_id = ANY($2::text[])
            GROUP BY cup_id`,
          [productId, cupIds]
        );
        for (const row of rows) if (out.has(row.cup_id)) out.set(row.cup_id, Number(row.n) || 0);
      } catch (error) {
        if (!missing(error, V5_CUP_PLAYS_TABLE)) throw error;
      }
      return out;
    }
  };
}
