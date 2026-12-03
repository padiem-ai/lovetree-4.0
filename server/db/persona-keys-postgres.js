// #2010: AI 고객 페르소나 키·키 세션·키 로그인 기록의 PostgreSQL 저장소.
// 키 원문과 세션 토큰은 이 저장소에 오지 않는다 — 해시만 받는다. 목록·조회 결과에 해시를 싣지 않는다
// (findKey 만 견줄 해시를 돌려주고, 그 값은 서비스 안에서만 쓴다).
const iso = (value) => (value instanceof Date ? value.toISOString() : value === null || value === undefined ? null : String(value));
const KEY_COLUMNS = 'key_id, product_id, subject_id, key_prefix, created_by, created_at, revoked_by, revoked_at, last_used_at';
const keyRow = (row) => ({
  keyId: row.key_id, productId: row.product_id, subjectId: row.subject_id, keyPrefix: row.key_prefix,
  createdBy: row.created_by, createdAt: iso(row.created_at), revokedBy: row.revoked_by, revokedAt: iso(row.revoked_at), lastUsedAt: iso(row.last_used_at)
});

export function createPersonaKeyRepo(pool) {
  if (!pool || typeof pool.query !== 'function' || typeof pool.connect !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');

  return {
    async insertKey({ keyId, productId, subjectId, keyHash, keyPrefix, createdBy = null, at }) {
      const { rows } = await pool.query(
        `INSERT INTO lovetree_persona_keys (key_id, product_id, subject_id, key_hash, key_prefix, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz)
         RETURNING ${KEY_COLUMNS}`,
        [keyId, productId, subjectId, keyHash, keyPrefix, createdBy, at]
      );
      return keyRow(rows[0]);
    },

    async listKeys({ productId, subjectId = null }) {
      const { rows } = await pool.query(
        `SELECT ${KEY_COLUMNS} FROM lovetree_persona_keys
          WHERE product_id = $1 AND ($2::text IS NULL OR subject_id = $2)
          ORDER BY created_at DESC, key_id`,
        [productId, subjectId]
      );
      return rows.map(keyRow);
    },

    /** 로그인 때 견줄 해시까지 읽는다. 이 값은 서비스 밖으로 내보내지 않는다. */
    async findKey({ productId, keyId }) {
      const { rows } = await pool.query(
        `SELECT ${KEY_COLUMNS}, key_hash FROM lovetree_persona_keys WHERE product_id = $1 AND key_id = $2`,
        [productId, keyId]
      );
      return rows[0] ? { ...keyRow(rows[0]), keyHash: rows[0].key_hash } : null;
    },

    async touchKey({ productId, keyId, at }) {
      await pool.query('UPDATE lovetree_persona_keys SET last_used_at = $3::timestamptz WHERE product_id = $1 AND key_id = $2', [productId, keyId, at]);
    },

    /** 키를 끊고 그 키로 만든 세션을 한 묶음으로 지운다. 이미 끊은 키는 처음 끊은 때를 그대로 둔다. 없는 키는 null. */
    async revokeKey({ productId, keyId, revokedBy = null, at }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const updated = await client.query(
          `UPDATE lovetree_persona_keys
              SET revoked_by = CASE WHEN revoked_at IS NULL THEN $3 ELSE revoked_by END,
                  revoked_at = COALESCE(revoked_at, $4::timestamptz)
            WHERE product_id = $1 AND key_id = $2
            RETURNING ${KEY_COLUMNS}`,
          [productId, keyId, revokedBy, at]
        );
        if (!updated.rows[0]) { await client.query('ROLLBACK'); return null; }
        const ended = await client.query('DELETE FROM lovetree_persona_sessions WHERE product_id = $1 AND key_id = $2', [productId, keyId]);
        await client.query('COMMIT');
        return { row: keyRow(updated.rows[0]), sessionsEnded: ended.rowCount ?? 0 };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },

    async createSession({ sessionHash, productId, subjectId, keyId, expiresAt, at }) {
      // 끝난 세션은 새 세션을 만들 때 함께 치운다(따로 도는 정리 일을 두지 않는다).
      await pool.query('DELETE FROM lovetree_persona_sessions WHERE product_id = $1 AND expires_at <= $2::timestamptz', [productId, at]);
      await pool.query(
        `INSERT INTO lovetree_persona_sessions (session_hash, product_id, subject_id, key_id, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)`,
        [sessionHash, productId, subjectId, keyId, at, expiresAt]
      );
    },

    /** 살아 있는 세션만 돌려준다: 만료 전이고, 그 키가 끊기지 않았다. 키를 끊으면 다음 요청부터 여기서 빠진다. */
    async findSession({ productId, sessionHash, at }) {
      const { rows } = await pool.query(
        `SELECT s.subject_id, s.key_id, s.expires_at
           FROM lovetree_persona_sessions s
           JOIN lovetree_persona_keys k ON k.key_id = s.key_id AND k.product_id = s.product_id AND k.subject_id = s.subject_id
          WHERE s.product_id = $1 AND s.session_hash = $2 AND s.expires_at > $3::timestamptz AND k.revoked_at IS NULL`,
        [productId, sessionHash, at]
      );
      return rows[0] ? { subjectId: rows[0].subject_id, keyId: rows[0].key_id, expiresAt: iso(rows[0].expires_at) } : null;
    },

    async recordLogin({ productId, keyId = null, subjectId = null, outcome, reason, sourceHash, at }) {
      await pool.query(
        `INSERT INTO lovetree_persona_key_logins (product_id, key_id, subject_id, outcome, reason, source_hash, logged_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz)`,
        [productId, keyId, subjectId, outcome, reason, sourceHash, at]
      );
    },

    /** 같은 곳에서 온 최근 실패 시각(새것부터, limit 개까지). 틀린 키 반복 막기가 쓴다. */
    async recentFailureTimes({ productId, sourceHash, since, limit }) {
      const { rows } = await pool.query(
        `SELECT logged_at FROM lovetree_persona_key_logins
          WHERE product_id = $1 AND source_hash = $2 AND outcome = 'failure' AND logged_at > $3::timestamptz
          ORDER BY logged_at DESC LIMIT $4`,
        [productId, sourceHash, since, limit]
      );
      return rows.map((row) => iso(row.logged_at));
    }
  };
}
