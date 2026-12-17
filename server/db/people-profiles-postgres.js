// #2824 C단계: 사람 프로필(대표 트리·한마디) 저장소. 한 사람 한 줄(product_id, subject_id).
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 빈 값으로 두고(자동 대표·자동 소개 그대로),
// 쓰기만 missing 표시로 알린다 — 목록과 사람 페이지가 죽지 않게.
export const PEOPLE_PROFILE_TABLE = 'lovetree_people_profiles';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(PEOPLE_PROFILE_TABLE);

function profile(row) {
  return {
    subjectId: row.subject_id,
    repTreeId: row.rep_tree_id || null,
    bio: row.bio || null,
    textHiddenAt: iso(row.text_hidden_at),
    updatedAt: iso(row.updated_at)
  };
}

export function createPeopleProfileRepo(pool) {
  if (!pool || typeof pool.query !== 'function' || typeof pool.connect !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async get({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT subject_id, rep_tree_id, bio, text_hidden_at, updated_at FROM ${PEOPLE_PROFILE_TABLE}
            WHERE product_id = $1 AND subject_id = $2`, [productId, subjectId]);
        return rows[0] ? profile(rows[0]) : null;
      } catch (error) {
        if (missingTable(error)) return null;
        throw error;
      }
    },
    // 목록·사람 페이지가 한 번에 읽는다(기본 키로 고른 사람 수만큼).
    async loadMany({ productId, subjectIds }) {
      const ids = [...new Set((subjectIds || []).filter(id => typeof id === 'string' && id))];
      const found = new Map();
      if (!ids.length) return found;
      try {
        const { rows } = await pool.query(
          `SELECT subject_id, rep_tree_id, bio, text_hidden_at, updated_at FROM ${PEOPLE_PROFILE_TABLE}
            WHERE product_id = $1 AND subject_id = ANY($2::text[])`, [productId, ids]);
        for (const row of rows) found.set(row.subject_id, profile(row));
      } catch (error) {
        if (!missingTable(error)) throw error;
      }
      return found;
    },
    // 주인이 바꾼 칸만 쓴다(undefined는 그대로 둔다). 운영센터 숨김 표시는 주인이 바꾸지 못한다.
    async save({ productId, subjectId, bio, repTreeId }) {
      const setBio = bio !== undefined, setRep = repTreeId !== undefined;
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${PEOPLE_PROFILE_TABLE} (product_id, subject_id, rep_tree_id, bio, updated_at)
           VALUES ($1, $2, $3, $4, now())
           ON CONFLICT (product_id, subject_id) DO UPDATE SET
             rep_tree_id = CASE WHEN $5 THEN EXCLUDED.rep_tree_id ELSE ${PEOPLE_PROFILE_TABLE}.rep_tree_id END,
             bio = CASE WHEN $6 THEN EXCLUDED.bio ELSE ${PEOPLE_PROFILE_TABLE}.bio END,
             updated_at = now()
           RETURNING subject_id, rep_tree_id, bio, text_hidden_at, updated_at`,
          [productId, subjectId, setRep ? repTreeId : null, setBio ? bio : null, setRep, setBio]);
        return profile(rows[0]);
      } catch (error) {
        if (missingTable(error)) return { missing: true };
        throw error;
      }
    },
    // 운영센터 한마디 숨김·되살림. 바뀐 때만 처리 기록을 같은 거래로 남긴다.
    async setTextHidden({ productId, subjectId, hidden, actorSubjectId, reason = null }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          `SELECT text_hidden_at FROM ${PEOPLE_PROFILE_TABLE} WHERE product_id = $1 AND subject_id = $2 FOR UPDATE`,
          [productId, subjectId]);
        if (!rows[0]) { await client.query('COMMIT'); return { found: false }; }
        const was = !!rows[0].text_hidden_at;
        if (was !== hidden) {
          await client.query(
            `UPDATE ${PEOPLE_PROFILE_TABLE} SET text_hidden_at = CASE WHEN $3 THEN now() ELSE NULL END,
               text_hidden_by = CASE WHEN $3 THEN $4 ELSE NULL END
             WHERE product_id = $1 AND subject_id = $2`, [productId, subjectId, hidden, actorSubjectId]);
          await client.query(
            `INSERT INTO lovetree_community_moderation_audit(product_id, target_type, target_id, action, actor_subject_id, reason)
             VALUES ($1, 'member', $2, $3, $4, $5)`,
            [productId, subjectId, hidden ? 'hide_profile_text' : 'restore_profile_text', actorSubjectId, reason || null]);
        }
        await client.query('COMMIT');
        return { found: true, changed: was !== hidden };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        if (missingTable(error)) return { found: false, missing: true };
        throw error;
      } finally {
        client.release();
      }
    }
  };
}
