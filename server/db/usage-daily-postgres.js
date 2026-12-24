// #2407 2단계: 날짜별 사용량 합계 저장소. 행마다 product_id·day·metric·count만 둔다(개인 정보 없음).
import { QUICK_COMMIT } from './quick-commit-sql.js';

const UPSERT = `INSERT INTO lovetree_usage_daily (product_id, day, metric, count)
 VALUES ($1, $2, $3, $4)
 ON CONFLICT (product_id, day, metric)
 DO UPDATE SET count = lovetree_usage_daily.count + EXCLUDED.count
 RETURNING ${QUICK_COMMIT}`;

export function createUsageDailyRepo(pool) {
  return {
    async incrementDaily(entries) {
      for (const entry of entries || []) {
        const count = Math.trunc(Number(entry?.count));
        if (!entry?.productId || !entry?.day || !entry?.metric || !Number.isFinite(count) || count <= 0) continue;
        await pool.query(UPSERT, [entry.productId, entry.day, entry.metric, count]);
      }
    },
    async dailySeries({ productId, fromDay, toDay }) {
      const { rows } = await pool.query(
        `SELECT day, metric, count FROM lovetree_usage_daily
          WHERE product_id = $1 AND day >= $2 AND day <= $3 ORDER BY day, metric`,
        [productId, fromDay, toDay],
      );
      return rows.map(row => ({ day: row.day, metric: row.metric, count: Number(row.count) || 0 }));
    },
  };
}
