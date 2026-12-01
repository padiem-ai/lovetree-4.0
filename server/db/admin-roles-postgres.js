import { refreshStageIndex } from '../stage-index-refresh.js';
import { ROLE_AI_CUSTOMER } from '../admin-roles.js';
import { createDiscoverProjectionRepo } from './discover-projection-postgres.js';

const iso = (value) => (value instanceof Date ? value.toISOString() : value === null || value === undefined ? null : String(value));

/**
 * 제품 역할의 PostgreSQL 저장소(#67). `server/admin-roles.js`가 요구하는 계약만 구현한다.
 * 질의는 전부 매개변수화 — 역할 자리에 들어올 수 있는 값은 서버가 확인한 canonical subject뿐이다.
 */
export function createAdminRoleRepo(pool, { stageIndex = null, discoverProjection = null } = {}) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');

  const projection = discoverProjection || (typeof pool.connect === 'function' ? createDiscoverProjectionRepo(pool) : null);
  const withOrder = (productId, work) => projection ? projection.transaction(productId,work) : work(pool,null);

  return {
    async roleFor({ productId, subjectId }) {
      const result = await pool.query(
        'SELECT product_id, subject_id, role, granted_by, updated_at FROM lovetree_product_roles WHERE product_id = $1 AND subject_id = $2',
        [productId, subjectId]
      );
      const row = result.rows[0];
      return row ? { productId: row.product_id, subjectId: row.subject_id, role: row.role, grantedBy: row.granted_by, updatedAt: iso(row.updated_at) } : null;
    },

    async rolesFor({ productId, subjectIds }) {
      const ids = [...new Set(subjectIds)];
      if (!ids.length) return new Map();
      // 요청한 계정을 기준으로 한 SQL 한 번: 역할 행 없음은 Map에 null로 명시한다.
      const { rows } = await pool.query(
        'SELECT requested.subject_id AS requested_subject_id, ' +
        'roles.product_id, roles.subject_id, roles.role, roles.granted_by, roles.updated_at ' +
        'FROM unnest($2::text[]) AS requested(subject_id) ' +
        'LEFT JOIN lovetree_product_roles AS roles ' +
        'ON roles.product_id = $1 AND roles.subject_id = requested.subject_id',
        [productId, ids]
      );
      return new Map(rows.map(row => [
        row.requested_subject_id,
        row.subject_id === null
          ? null
          : { productId: row.product_id, subjectId: row.subject_id, role: row.role, grantedBy: row.granted_by, updatedAt: iso(row.updated_at) }
      ]));
    },

    async assign({ productId, subjectId, role, grantedBy, reason = null, at }) {
      const saved = await withOrder(productId, async (client, order) => {
        const existing = await client.query(
          'SELECT role FROM lovetree_product_roles WHERE product_id = $1 AND subject_id = $2',
          [productId, subjectId]
        );
        const previousRole = existing.rows[0]?.role ?? null;
        const row = await client.query(
          `INSERT INTO lovetree_product_roles (product_id, subject_id, role, granted_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, now(), now())
           ON CONFLICT (product_id, subject_id)
           DO UPDATE SET role = EXCLUDED.role, granted_by = EXCLUDED.granted_by, updated_at = now()
           RETURNING product_id, subject_id, role, granted_by, updated_at`,
          [productId, subjectId, role, grantedBy]
        );
        const next = row.rows[0];
        await client.query(
          `INSERT INTO lovetree_product_role_audit (product_id, subject_id, action, previous_role, role, actor_subject_id, reason)
           VALUES ($1, $2, 'assign', $3, $4, $5, $6)`,
          [productId, subjectId, previousRole, next.role, grantedBy, reason]
        );
        if (order && previousRole !== next.role && (previousRole === ROLE_AI_CUSTOMER || next.role === ROLE_AI_CUSTOMER))
          await order.refreshRanks(await order.votesBySubject(subjectId));
        return next;
      });
      await refreshStageIndex(stageIndex, { productId, subjectId });
      return { subjectId: saved.subject_id, role: saved.role, grantedBy: saved.granted_by, updatedAt: iso(saved.updated_at) };
    },

    async revoke({ productId, subjectId, revokedBy }) {
      const previous = await withOrder(productId, async (client, order) => {
        const removed = await client.query(
          'DELETE FROM lovetree_product_roles WHERE product_id = $1 AND subject_id = $2 RETURNING role, updated_at',
          [productId, subjectId]
        );
        const old = removed.rows[0] ?? null;
        await client.query(
          `INSERT INTO lovetree_product_role_audit (product_id, subject_id, action, previous_role, role, actor_subject_id)
           VALUES ($1, $2, 'revoke', $3, NULL, $4)`,
          [productId, subjectId, old?.role ?? null, revokedBy]
        );
        if (order && old?.role === ROLE_AI_CUSTOMER)
          await order.refreshRanks(await order.votesBySubject(subjectId));
        return old;
      });
      if (previous) await refreshStageIndex(stageIndex, { productId, subjectId });
      return previous ? { subjectId, updatedAt: iso(previous.updated_at) } : null;
    },

    async list({ productId }) {
      const result = await pool.query(
        'SELECT subject_id, role, granted_by, updated_at FROM lovetree_product_roles WHERE product_id = $1 ORDER BY updated_at DESC LIMIT 200',
        [productId]
      );
      return result.rows.map((row) => ({ productId, subjectId: row.subject_id, role: row.role, grantedBy: row.granted_by, updatedAt: iso(row.updated_at) }));
    },

    async history({ productId, limit = 20 }) {
      const result = await pool.query(
        `SELECT subject_id, action, previous_role, role, actor_subject_id, changed_at
         FROM lovetree_product_role_audit WHERE product_id = $1 ORDER BY id DESC LIMIT $2`,
        [productId, limit]
      );
      return result.rows.map((row) => ({ productId, subjectId: row.subject_id, action: row.action, previousRole: row.previous_role, role: row.role, actorSubjectId: row.actor_subject_id, changedAt: iso(row.changed_at) }));
    }
  };
}
