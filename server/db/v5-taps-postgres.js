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
    // 한 영상의 초를 표에서 묶어 센다(모든 줄을 읽어 오지 않는다). 반올림은 화면층(Math.round)과 같게 floor(sec+0.5). 가장 많은 초는 동점이면 작은 초, 나라별 가까운 수는 사람이 둘 이상일 때만 센다.
    async summary({ productId, video }) {
      try {
        const { rows } = await pool.query(
          `WITH taps AS (
             SELECT land, floor(sec + 0.5)::int AS s FROM ${V5_TAPS_TABLE} WHERE product_id = $1 AND video_id = $2
           ), totals AS (
             SELECT count(*)::int AS n FROM taps
           ), secs AS (
             SELECT s, count(*)::int AS c FROM taps GROUP BY s
           ), top AS (
             SELECT s, c FROM secs ORDER BY c DESC, s ASC LIMIT 1
           ), lands AS (
             SELECT land, count(*)::int AS n,
               count(*) FILTER (WHERE (SELECT n FROM totals) > 1 AND abs(s - (SELECT s FROM top)) <= 1)::int AS near
             FROM taps WHERE land <> '' GROUP BY land ORDER BY land
           )
           SELECT (SELECT n FROM totals) AS n,
             (SELECT s FROM top) AS top,
             COALESCE((SELECT c FROM top), 0) AS most,
             COALESCE((SELECT json_agg(json_build_array(land, n, near) ORDER BY land) FROM lands), '[]'::json) AS lands`,
          [productId, video]
        );
        const row = rows[0] || {};
        const lands = Array.isArray(row.lands) ? row.lands : (typeof row.lands === 'string' ? JSON.parse(row.lands) : []);
        return { missing: false, n: Number(row.n) || 0, top: row.top == null ? null : Number(row.top), most: Number(row.most) || 0, lands: lands.map(([code, n, near]) => [code, Number(n) || 0, Number(near) || 0]) };
      } catch (error) {
        if (missingTable(error)) return { missing: true, n: 0, top: null, most: 0, lands: [] };
        throw error;
      }
    }
  };
}
