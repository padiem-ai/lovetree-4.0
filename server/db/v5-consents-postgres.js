// #3021: 러브트리 5(/v5/) 계정별 동의 저장소 — 나라 공개 동의(표 lovetree_v5_country_consents)와
// 닮은 러비 매칭 참여 동의·고른 트리(표 lovetree_v5_match_prefs).
// 5 전용 표다 — 4.1 은 읽지 않는다. 둘 다 계정(subject_id) 한 줄이며 기본은 꺼짐이다.
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 기본값(꺼짐·빈 목록), 쓰기는 missing 으로 알린다.
export const V5_COUNTRY_CONSENTS_TABLE = 'lovetree_v5_country_consents';
export const V5_MATCH_PREFS_TABLE = 'lovetree_v5_match_prefs';
const missing = (error, table) => error?.code === '42P01' && String(error.message || '').includes(table);
const listOf = value => Array.isArray(value) ? value.filter(item => typeof item === 'string' && item) : [];

export function createV5ConsentsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    // 나라 공개 동의 — 줄이 없으면 꺼짐(false).
    async countryPublicFor({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT country_public FROM ${V5_COUNTRY_CONSENTS_TABLE} WHERE product_id = $1 AND subject_id = $2`,
          [productId, subjectId]
        );
        return rows[0]?.country_public === true;
      } catch (error) {
        if (missing(error, V5_COUNTRY_CONSENTS_TABLE)) return false;
        throw error;
      }
    },
    async setCountryConsent({ productId, subjectId, on }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_COUNTRY_CONSENTS_TABLE} (product_id, subject_id, country_public, created_at, updated_at)
           VALUES ($1, $2, $3, now(), now())
           ON CONFLICT (product_id, subject_id)
           DO UPDATE SET country_public = EXCLUDED.country_public, updated_at = now()
           RETURNING country_public`,
          [productId, subjectId, on === true]
        );
        return { missing: false, on: rows[0]?.country_public === true };
      } catch (error) {
        if (missing(error, V5_COUNTRY_CONSENTS_TABLE)) return { missing: true, on: false };
        throw error;
      }
    },
    // 매칭에 참여하는 계정 목록(동의를 끈 계정은 빠진다). 매칭 계산은 아직 없다 — 저장·읽기만.
    async listMatchable({ productId, limit = 1000 }) {
      try {
        const { rows } = await pool.query(
          `SELECT subject_id, tree_ids FROM ${V5_MATCH_PREFS_TABLE}
            WHERE product_id = $1 AND match_on = true
            ORDER BY updated_at DESC, subject_id ASC
            LIMIT $2`,
          [productId, limit]
        );
        return rows.map(row => ({ subjectId: row.subject_id, treeIds: listOf(row.tree_ids) }));
      } catch (error) {
        if (missing(error, V5_MATCH_PREFS_TABLE)) return [];
        throw error;
      }
    },
    // 매칭 참여 동의 + 매칭에 쓸 내 트리 번호 목록. 줄이 없으면 꺼짐·빈 목록.
    async getMatchPrefs({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT match_on, tree_ids FROM ${V5_MATCH_PREFS_TABLE} WHERE product_id = $1 AND subject_id = $2`,
          [productId, subjectId]
        );
        if (!rows[0]) return { matchOn: false, treeIds: [] };
        return { matchOn: rows[0].match_on === true, treeIds: listOf(rows[0].tree_ids) };
      } catch (error) {
        if (missing(error, V5_MATCH_PREFS_TABLE)) return { matchOn: false, treeIds: [] };
        throw error;
      }
    },
    async saveMatchPrefs({ productId, subjectId, matchOn, treeIds }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_MATCH_PREFS_TABLE} (product_id, subject_id, match_on, tree_ids, created_at, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, now(), now())
           ON CONFLICT (product_id, subject_id)
           DO UPDATE SET match_on = EXCLUDED.match_on, tree_ids = EXCLUDED.tree_ids, updated_at = now()
           RETURNING match_on, tree_ids`,
          [productId, subjectId, matchOn === true, JSON.stringify(listOf(treeIds))]
        );
        return { missing: false, matchOn: rows[0]?.match_on === true, treeIds: listOf(rows[0]?.tree_ids) };
      } catch (error) {
        if (missing(error, V5_MATCH_PREFS_TABLE)) return { missing: true, matchOn: false, treeIds: [] };
        throw error;
      }
    },
  };
}
