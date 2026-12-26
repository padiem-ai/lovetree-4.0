// #3213 체험 기록 저장소(표 lovetree_v5_keeps).
// 5.1 전용 표다. 회원 번호마다 한 줄이고 내용은 여섯 칸짜리 json 문서다.
// 판 번호(rev)로 낙관적 잠금을 한다: 넣을 때 기대한 판과 지금 판이 다르면 쓰지 않고 지금 값과 판을 돌려준다.
// 표가 아직 없으면 읽기·쓰기 모두 missing 이다(서비스가 503 으로 답한다).
export const V5_KEEPS_TABLE = 'lovetree_v5_keeps';

const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missing = error => error?.code === '42P01' && String(error.message || '').includes(V5_KEEPS_TABLE);
const dataOf = value => {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  try { const parsed = JSON.parse(value || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; }
};
const rowOf = row => ({
  subjectId: row.subject_id,
  rev: Number(row.rev) || 0,
  data: dataOf(row.data),
  updatedAt: iso(row.updated_at)
});

export function createV5KeepsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  async function read({ productId, subjectId }) {
    try {
      const { rows } = await pool.query(
        `SELECT subject_id, rev, data, updated_at FROM ${V5_KEEPS_TABLE}
          WHERE product_id = $1 AND subject_id = $2`,
        [productId, subjectId]
      );
      return rows[0] ? { missing: false, ...rowOf(rows[0]) } : { missing: false, subjectId, rev: 0, data: {}, updatedAt: null };
    } catch (error) {
      if (missing(error)) return { missing: true, subjectId, rev: 0, data: {}, updatedAt: null };
      throw error;
    }
  }
  return {
    read,
    async save({ productId, subjectId, expectedRev, data }) {
      try {
        // 행이 없으면 expectedRev 가 0 일 때만 새로 넣는다. 기대한 판과 지금 판이 다르면 UPDATE 가 0행을 돌려준다.
        const { rows } = await pool.query(
          `INSERT INTO ${V5_KEEPS_TABLE} (product_id, subject_id, rev, data, updated_at)
           VALUES ($1, $2, 1, $3::jsonb, now())
           ON CONFLICT (product_id, subject_id) DO UPDATE
             SET rev = ${V5_KEEPS_TABLE}.rev + 1, data = EXCLUDED.data, updated_at = now()
             WHERE ${V5_KEEPS_TABLE}.rev = $4
           RETURNING subject_id, rev, data, updated_at`,
          [productId, subjectId, JSON.stringify(data), expectedRev]
        );
        if (rows[0]) return { missing: false, conflict: false, ...rowOf(rows[0]) };
        const current = await read({ productId, subjectId });
        if (current.missing) return { missing: true, conflict: false, subjectId, rev: 0, data: {}, updatedAt: null };
        return { missing: false, conflict: true, subjectId: current.subjectId, rev: current.rev, data: current.data, updatedAt: current.updatedAt };
      } catch (error) {
        if (missing(error)) return { missing: true, conflict: false, subjectId, rev: 0, data: {}, updatedAt: null };
        throw error;
      }
    }
  };
}
