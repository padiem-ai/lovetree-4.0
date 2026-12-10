const iso = (value) => (value instanceof Date ? value.toISOString() : value === null || value === undefined ? null : String(value));

/**
 * 회원 등급의 PostgreSQL 저장소(#2528). 새 표는 없고 member-tiers-261209.sql 의 두 표를 쓴다.
 * 베타 표시 = lovetree_product_tiers 의 beta 행. 붙이기·떼기는 행 변경과 이력 한 줄을 한 트랜잭션에 쓴다.
 * 다른 등급(plus·pro·max)이 이미 있는 회원은 건드리지 않는다(conflict 로 돌려준다).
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

  return {
    async tierFor({ productId, subjectId }) {
      const { rows } = await pool.query(
        'SELECT tier, expires_at, granted_by, updated_at FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2',
        [productId, subjectId]
      );
      const row = rows[0];
      return row ? { tier: row.tier, expiresAt: iso(row.expires_at), grantedBy: row.granted_by, updatedAt: iso(row.updated_at) } : null;
    },

    async assignBeta({ productId, subjectId, actorSubjectId, reason = null }) {
      return transaction(async (client) => {
        const found = await client.query(
          'SELECT tier, expires_at FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2 FOR UPDATE',
          [productId, subjectId]
        );
        const existing = found.rows[0] ?? null;
        if (existing && existing.tier !== 'beta') return { ok: false, conflict: existing.tier };
        if (existing && existing.expires_at === null) return { ok: true, changed: false };
        await client.query(
          `INSERT INTO lovetree_product_tiers (product_id, subject_id, tier, granted_by, expires_at, created_at, updated_at)
           VALUES ($1, $2, 'beta', $3, NULL, now(), now())
           ON CONFLICT (product_id, subject_id)
           DO UPDATE SET tier = 'beta', granted_by = EXCLUDED.granted_by, expires_at = NULL, updated_at = now()`,
          [productId, subjectId, actorSubjectId]
        );
        await audit(client, { productId, subjectId, action: 'assign', previousTier: existing?.tier ?? null, tier: 'beta', actorSubjectId, reason });
        return { ok: true, changed: true };
      });
    },

    async revokeBeta({ productId, subjectId, actorSubjectId, reason = null }) {
      return transaction(async (client) => {
        const found = await client.query(
          'SELECT tier FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2 FOR UPDATE',
          [productId, subjectId]
        );
        const existing = found.rows[0] ?? null;
        if (!existing) return { ok: true, changed: false };
        if (existing.tier !== 'beta') return { ok: false, conflict: existing.tier };
        await client.query('DELETE FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2', [productId, subjectId]);
        await audit(client, { productId, subjectId, action: 'revoke', previousTier: 'beta', tier: null, actorSubjectId, reason });
        return { ok: true, changed: true };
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
