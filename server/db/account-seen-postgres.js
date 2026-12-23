import { subjectHash } from '../account-service.js';
import { lockStageVoterAccount } from './account-postgres.js';

// 기존 로그인 기록의 계정과 새로 관측한 계정을 운영 목록과 집계에서 같은 뜻으로 모은다.
export const ACCOUNT_IDENTITIES_SQL = `
  SELECT subject_id FROM lovetree_account_seen WHERE product_id = $1
  UNION
  SELECT subject_id FROM lovetree_account_emails WHERE product_id = $1
`;

const RECORD_SEEN_SQL = `
INSERT INTO lovetree_account_seen (product_id, subject_id, first_seen_at, last_seen_at)
SELECT $1, $2, $3::timestamptz, $3::timestamptz
WHERE NOT EXISTS (
  SELECT 1 FROM lovetree_account_deletions WHERE product_id = $1 AND subject_hash = $4
)
ON CONFLICT (product_id, subject_id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at
WHERE lovetree_account_seen.last_seen_at <= EXCLUDED.last_seen_at - interval '24 hours'
RETURNING last_seen_at`;

const RECENT_SQL = `
SELECT a.subject_id, h.handle, e.email, r.role,
       LEAST(s.first_seen_at, e.created_at) AS first_seen_at,
       GREATEST(s.last_seen_at, e.updated_at) AS last_seen_at
FROM (${ACCOUNT_IDENTITIES_SQL}) a
LEFT JOIN lovetree_account_seen s ON s.product_id = $1 AND s.subject_id = a.subject_id
LEFT JOIN lovetree_account_emails e ON e.product_id = $1 AND e.subject_id = a.subject_id
LEFT JOIN lovetree_account_handles h ON h.product_id = $1 AND h.subject_id = a.subject_id
LEFT JOIN lovetree_product_roles r ON r.product_id = $1 AND r.subject_id = a.subject_id
WHERE ($2::text IS NULL OR lower(e.email) = lower($2))
  AND ($3::timestamptz IS NULL OR LEAST(s.first_seen_at, e.created_at) >= $3)
ORDER BY first_seen_at DESC, a.subject_id
LIMIT $4::integer`;

const DAILY_SQL = `
SELECT (
  SELECT count(*) FROM lovetree_account_seen s
  WHERE s.product_id = $1 AND s.first_seen_at >= $2 AND s.first_seen_at < $3
    AND NOT EXISTS (
      SELECT 1 FROM lovetree_account_emails e
      WHERE e.product_id = s.product_id AND e.subject_id = s.subject_id AND e.created_at < $2
    )
) AS new_accounts, (
  SELECT count(*) FROM lovetree_account_emails
  WHERE product_id = $1 AND ((updated_at >= $2 AND updated_at < $3) OR (created_at >= $2 AND created_at < $3))
) AS email_writes`;

const iso = value => value instanceof Date ? value.toISOString() : (value ?? null);

export function createAccountSeenRepo(pool) {
  return {
    async recordSeen({ productId, subjectId, seenAt }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // 탈퇴와 같은 계정 잠금을 쓴다. 인증 직후 탈퇴해도 이 표에 행이 다시 생기지 않는다.
        await lockStageVoterAccount(client, { productId, subjectId });
        const written = await client.query(RECORD_SEEN_SQL, [productId, subjectId, seenAt, subjectHash(subjectId)]);
        const row = written.rows[0] ?? (await client.query(
          'SELECT last_seen_at FROM lovetree_account_seen WHERE product_id = $1 AND subject_id = $2',
          [productId, subjectId]
        )).rows[0];
        await client.query('COMMIT');
        return iso(row?.last_seen_at);
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },

    // 가입이 정말 처음인지만 본다. 시각만 돌려주고 이메일·회원 번호는 호출한 쪽에 다시 적지 않는다.
    async firstSeenAt({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          'SELECT first_seen_at FROM lovetree_account_seen WHERE product_id = $1 AND subject_id = $2',
          [productId, subjectId]
        );
        return iso(rows[0]?.first_seen_at);
      } catch (error) {
        if (error?.code === '42P01' || error?.code === '42703') return null;
        throw error;
      }
    },

    async listRecent({ productId, email = null, since = null, limit = null }) {
      const { rows } = await pool.query(RECENT_SQL, [productId, email, since, limit]);
      return rows.map(row => ({
        subjectId: row.subject_id,
        handle: row.handle ?? null,
        email: row.email ?? null,
        role: row.role ?? null,
        firstSeenAt: iso(row.first_seen_at),
        lastSeenAt: iso(row.last_seen_at)
      }));
    },

    async subjectsForPrefix({ productId, prefix }) {
      const { rows } = await pool.query(
        `SELECT subject_id FROM (${ACCOUNT_IDENTITIES_SQL}) a
         WHERE left(subject_id, 12) = $2 ORDER BY subject_id LIMIT 2`,
        [productId, prefix]
      );
      return rows.map(row => row.subject_id);
    },

    async activityBetween({ productId, start, end }) {
      const { rows: [row] } = await pool.query(DAILY_SQL, [productId, start, end]);
      return { newAccounts: Number(row.new_accounts), emailWrites: Number(row.email_writes) };
    }
  };
}
