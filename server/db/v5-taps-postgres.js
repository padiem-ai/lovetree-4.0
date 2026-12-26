// #3213 80-3: 세계 첫눈 반한 초 저장소(표 lovetree_v5_taps).
// 한 영상·한 손님(visitor)에 한 줄만 남기고 다시 누르면 그 줄을 바꾼다(PK).
// 표가 아직 없는 구간에는 기록은 missing, 읽기는 빈 목록으로 알린다.
export const V5_TAPS_TABLE = 'lovetree_v5_taps';
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_TAPS_TABLE);

export function createV5TapsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async record({ productId, video, visitor, land = '', sec, at }) {
      try {
        await pool.query(
          `INSERT INTO ${V5_TAPS_TABLE} (product_id, video_id, visitor, land, sec, at)
           VALUES ($1, $2, $3, $4, $5, $6::timestamptz)
           ON CONFLICT (product_id, video_id, visitor)
           DO UPDATE SET land = EXCLUDED.land, sec = EXCLUDED.sec, at = EXCLUDED.at`,
          [productId, video, visitor, land || '', sec, at]
        );
        return { missing: false };
      } catch (error) {
        if (missingTable(error)) return { missing: true };
        throw error;
      }
    },
    async list({ productId, video }) {
      try {
        const { rows } = await pool.query(
          `SELECT land, sec FROM ${V5_TAPS_TABLE} WHERE product_id = $1 AND video_id = $2`,
          [productId, video]
        );
        return { missing: false, rows: rows.map(row => ({ land: row.land || '', sec: Number(row.sec) })) };
      } catch (error) {
        if (missingTable(error)) return { missing: true, rows: [] };
        throw error;
      }
    }
  };
}
