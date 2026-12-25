import { characterField } from '../handles.js';

// #3213: 캐릭터 칸(character_id)은 마이그레이션 전에는 없다. 줄을 통째로 읽어 그 칸만 꺼내면 칸이 없을 때 NULL 이라 질의가 실패하지 않는다.
const CHARACTER = "to_jsonb(h)->>'character_id' AS character_id";
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const row = value => value && ({
  handle: value.handle,
  source: value.source,
  createdAt: iso(value.created_at),
  changedAt: iso(value.changed_at),
  ...characterField(value.character_id)
});
const UNIQUE_VIOLATION = '23505';

export function createHandleRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');

  return {
    async get({ productId, subjectId }) {
      if (typeof productId !== 'string' || !productId || typeof subjectId !== 'string' || !subjectId) return null;
      const result = await pool.query(
        `SELECT handle, source, created_at, changed_at, ${CHARACTER}
           FROM lovetree_account_handles h
          WHERE product_id = $1 AND subject_id = $2`,
        [productId, subjectId]
      );
      return result.rowCount ? row(result.rows[0]) : null;
    },

    // 공개 목록·순간·공유 상세가 주인마다 한 번씩 묻지 않도록 한 번에 읽는다.
    async handlesFor({ productId, subjectIds }) {
      const ids = [...new Set((Array.isArray(subjectIds) ? subjectIds : []).filter(id => typeof id === 'string' && id))];
      const map = new Map();
      if (!productId || !ids.length) return map;
      const result = await pool.query(
        `SELECT subject_id, handle, ${CHARACTER}
           FROM lovetree_account_handles h
          WHERE product_id = $1 AND subject_id = ANY($2::text[])`,
        [productId, ids]
      );
      for (const value of result.rows) map.set(value.subject_id, { handle: value.handle, ...characterField(value.character_id) });
      return map;
    },

    // 공개 아이디 역조회는 서버 내부에서만 사용하며 subject_id를 응답으로 내보내지 않는다.
    async subjectForHandle({ productId, handle }) {
      if (!productId || !handle) return null;
      const result = await pool.query(
        'SELECT subject_id FROM lovetree_account_handles WHERE product_id=$1 AND lower(handle)=lower($2) LIMIT 1',
        [productId, handle]
      );
      return result.rows[0]?.subject_id || null;
    },

    // 계정 행(PK) 또는 핸들(대소문자 무시 unique)이 겹치면 null — 부르는 쪽이 다시 읽어 판단한다.
    async create({ productId, subjectId, handle, source, changedAt = null }) {
      try {
        const result = await pool.query(
          `INSERT INTO lovetree_account_handles (product_id, subject_id, handle, source, changed_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT DO NOTHING
           RETURNING handle, source, created_at, changed_at`,
          [productId, subjectId, handle, source, changedAt]
        );
        return result.rowCount ? row(result.rows[0]) : null;
      } catch (error) {
        if (error?.code === UNIQUE_VIOLATION) return null;
        throw error;
      }
    },

    // 다른 계정이 이미 쓰는 핸들이면 {conflict:true} — 서비스가 409와 대체 후보로 바꾼다.
    async change({ productId, subjectId, handle, changedAt }) {
      try {
        const result = await pool.query(
          `UPDATE lovetree_account_handles
              SET handle = $3, source = 'chosen', changed_at = $4
            WHERE product_id = $1 AND subject_id = $2
            RETURNING handle, source, created_at, changed_at`,
          [productId, subjectId, handle, changedAt]
        );
        return result.rowCount ? row(result.rows[0]) : null;
      } catch (error) {
        if (error?.code === UNIQUE_VIOLATION) return { conflict: true };
        throw error;
      }
    },

    // #3213: 고른 캐릭터를 내 공개 아이디 줄에 적는다. 칸이 아직 없으면(마이그레이션 전) missing, 줄이 없으면 found:false 로 알린다.
    async setCharacter({ productId, subjectId, characterId }) {
      try {
        const result = await pool.query(
          `UPDATE lovetree_account_handles SET character_id = $3
            WHERE product_id = $1 AND subject_id = $2
            RETURNING character_id`,
          [productId, subjectId, characterId]
        );
        return { missing: false, found: result.rowCount > 0, ...characterField(result.rows[0]?.character_id) };
      } catch (error) {
        if (error?.code === '42703') return { missing: true, found: false };
        throw error;
      }
    },

    // 아직 핸들이 없는 계정만, subject_id 오름차순 keyset으로 돌려준다(백필 재개용).
    async missingSubjectIds({ productId, after = null, limit = 200 }) {
      if (!productId) return [];
      const size = Math.max(1, Math.min(1000, Number(limit) || 200));
      const result = await pool.query(
        `WITH accounts AS (
           SELECT subject_id FROM lovetree_account_emails WHERE product_id = $1
           UNION SELECT subject_id FROM lovetree_workspaces WHERE product_id = $1
           UNION SELECT subject_id FROM lovetree_shares WHERE product_id = $1
           UNION SELECT subject_id FROM lovetree_product_roles WHERE product_id = $1
           UNION SELECT subject_id FROM lovetree_ai_personas WHERE product_id = $1
         )
         SELECT a.subject_id
           FROM accounts a
          WHERE ($2::text IS NULL OR a.subject_id > $2)
            AND NOT EXISTS (
              SELECT 1 FROM lovetree_account_handles h
               WHERE h.product_id = $1 AND h.subject_id = a.subject_id
            )
          ORDER BY a.subject_id
          LIMIT $3`,
        [productId, after, size]
      );
      return result.rows.map(value => value.subject_id);
    }
  };
}
