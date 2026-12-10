const iso = (value) => (value instanceof Date ? value.toISOString() : value === null || value === undefined ? null : String(value));

/**
 * 회원 등급의 PostgreSQL 저장소(#2528). 새 표는 없고 member-tiers-261209.sql 의 두 표를 쓴다.
 * 등급 정하기는 lovetree_product_tiers 행을 바꾸고 이력 한 줄을 한 트랜잭션에 쓴다.
 * free는 행 없음이 뜻이라 등급을 내리면 행을 지운다. 옛 beta 행은 그대로 두고 코드가 max로 읽는다
 * (표의 tier 검사 제약은 beta·plus·pro·max를 이미 받으므로 바꾸지 않는다).
 */
export function createMemberTierRepo(pool) {
  if (!pool || typeof pool.query !== 'function' || typeof pool.connect !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');

  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = await work(client);
      await client.query('COMMIT');
      return out;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  const audit = (client, { productId, subjectId, action, previousTier, tier, actorSubjectId, reason }) => client.query(
    `INSERT INTO lovetree_product_tier_audit (product_id, subject_id, action, previous_tier, tier, actor_subject_id, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [productId, subjectId, action, previousTier, tier, actorSubjectId, reason]
  );

  const storedName = (tier) => (tier === 'beta' ? 'max' : tier);

  return {
    async tierFor({ productId, subjectId }) {
      const { rows } = await pool.query(
        'SELECT tier, expires_at, granted_by, updated_at FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2',
        [productId, subjectId]
      );
      const row = rows[0];
      return row ? { tier: row.tier, expiresAt: iso(row.expires_at), grantedBy: row.granted_by, updatedAt: iso(row.updated_at) } : null;
    },

    /** 등급을 정한다(free·plus·pro·max). 이미 그 등급이면 기록 없이 changed:false다. */
    async setTier({ productId, subjectId, tier, actorSubjectId, reason = null }) {
      return transaction(async (client) => {
        const found = await client.query(
          'SELECT tier, expires_at FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2 FOR UPDATE',
          [productId, subjectId]
        );
        const existing = found.rows[0] ?? null;
        const previousTier = existing?.tier ?? null;
        const nowTier = !existing ? 'free' : existing.expires_at !== null && Date.parse(existing.expires_at) <= Date.now() ? 'free' : storedName(existing.tier);
        if (nowTier === tier) return { ok: true, changed: false, previousTier };
        if (tier === 'free') {
          await client.query('DELETE FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2', [productId, subjectId]);
          await audit(client, { productId, subjectId, action: 'revoke', previousTier, tier: null, actorSubjectId, reason });
        } else {
          await client.query(
            `INSERT INTO lovetree_product_tiers (product_id, subject_id, tier, granted_by, expires_at, created_at, updated_at)
             VALUES ($1, $2, $3, $4, NULL, now(), now())
             ON CONFLICT (product_id, subject_id)
             DO UPDATE SET tier = EXCLUDED.tier, granted_by = EXCLUDED.granted_by, expires_at = NULL, updated_at = now()`,
            [productId, subjectId, tier, actorSubjectId]
          );
          await audit(client, { productId, subjectId, action: 'assign', previousTier, tier, actorSubjectId, reason });
        }
        return { ok: true, changed: true, previousTier };
      });
    },

    async historyOf({ productId, subjectId, limit = 10 }) {
      const { rows } = await pool.query(
        `SELECT action, previous_tier, tier, actor_subject_id, reason, changed_at
         FROM lovetree_product_tier_audit WHERE product_id = $1 AND subject_id = $2 ORDER BY id DESC LIMIT $3`,
        [productId, subjectId, limit]
      );
      return rows.map((row) => ({ action: row.action, previousTier: row.previous_tier, tier: row.tier, actorSubjectId: row.actor_subject_id, reason: row.reason, changedAt: iso(row.changed_at) }));
    }
  };
}
