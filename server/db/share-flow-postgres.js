// #3135 공유로 온 흐름. 합계만 두고, 사람별 줄과 회원 번호·이메일·IP·브라우저 정보는 쓰지 않는다.
import { QUICK_COMMIT } from './quick-commit-sql.js';

const UPSERT = `INSERT INTO lovetree_share_flow (product_id, day, surface, step, audience, share_id, count)
VALUES ($1, $2::date, $3, $4, $5, $6, 1)
ON CONFLICT (product_id, day, surface, step, audience, share_id)
DO UPDATE SET count = lovetree_share_flow.count + 1
RETURNING ${QUICK_COMMIT}`;

const missing = error => error?.code === '42P01' || error?.code === '42703';

export function createShareFlowRepo(pool) {
  return {
    async add({ productId, day, surface, step, audience, shareId }) {
      try {
        await pool.query(UPSERT, [productId, day, surface, step, audience, shareId || '']);
        return true;
      } catch (error) {
        if (missing(error)) return false;
        throw error;
      }
    },
    async totals({ productId, since, until }) {
      try {
        const { rows } = await pool.query(
          `SELECT surface, step, COALESCE(SUM(count), 0)::bigint AS n
             FROM lovetree_share_flow
            WHERE product_id = $1 AND day >= $2::date AND day <= $3::date
            GROUP BY surface, step`,
          [productId, since, until]
        );
        return rows.map(row => ({ surface: row.surface, step: row.step, count: Number(row.n) || 0 }));
      } catch (error) {
        if (missing(error)) return [];
        throw error;
      }
    },
    async topOpens({ productId, since, until, limit = 10 }) {
      try {
        const { rows } = await pool.query(
          `SELECT share_id, COALESCE(SUM(count), 0)::bigint AS n
             FROM lovetree_share_flow
            WHERE product_id = $1 AND day >= $2::date AND day <= $3::date
              AND step = 'open' AND share_id <> ''
            GROUP BY share_id
            ORDER BY n DESC, share_id
            LIMIT $4`,
          [productId, since, until, limit]
        );
        return rows.map(row => ({ shareId: row.share_id, count: Number(row.n) || 0 }));
      } catch (error) {
        if (missing(error)) return [];
        throw error;
      }
    },
    async rowsFor({ productId }) {
      const { rows } = await pool.query(
        `SELECT day::text AS day, surface, step, audience, share_id, count::bigint AS count
           FROM lovetree_share_flow WHERE product_id = $1 ORDER BY day, surface, step, audience, share_id`,
        [productId]
      );
      return rows.map(row => ({
        day: row.day, surface: row.surface, step: row.step, audience: row.audience,
        shareId: row.share_id, count: Number(row.count) || 0
      }));
    }
  };
}

// 탈퇴 트랜잭션 안에서만 부른다. 표가 없으면 질의를 하지 않아 탈퇴가 취소되지 않는다.
export async function foldShareFlowForSubject(client, productId, subjectId) {
  const present = await client.query(`SELECT to_regclass('lovetree_share_flow') AS name`);
  if (!present.rows[0]?.name) return 0;
  const shares = await client.query(
    `SELECT share_id FROM lovetree_shares WHERE product_id = $1 AND subject_id = $2`,
    [productId, subjectId]
  );
  const ids = shares.rows.map(row => row.share_id).filter(id => typeof id === 'string' && id);
  if (!ids.length) return 0;
  await client.query(
    `INSERT INTO lovetree_share_flow (product_id, day, surface, step, audience, share_id, count)
     SELECT product_id, day, surface, step, audience, '', SUM(count)::bigint
       FROM lovetree_share_flow
      WHERE product_id = $1 AND share_id = ANY($2::text[])
      GROUP BY product_id, day, surface, step, audience
     ON CONFLICT (product_id, day, surface, step, audience, share_id)
     DO UPDATE SET count = lovetree_share_flow.count + EXCLUDED.count`,
    [productId, ids]
  );
  const deleted = await client.query(
    `DELETE FROM lovetree_share_flow WHERE product_id = $1 AND share_id = ANY($2::text[])`,
    [productId, ids]
  );
  return deleted.rowCount;
}
