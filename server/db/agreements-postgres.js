// #3182: 동의 기록 저장소(표 lovetree_agreements). 더하기와 마지막 줄 읽기만 있다 — 고치는 길은 두지 않는다.
// 표가 아직 없는 구간(적용 전)에는 missing 으로 알리고, 서비스가 꺼진 것처럼 답한다.
export const AGREEMENTS_TABLE = 'lovetree_agreements';
const missing = error => error?.code === '42P01' && String(error.message || '').includes(AGREEMENTS_TABLE);
const rowOf = row => row ? {
  terms: row.terms_version, privacy: row.privacy_version, news: row.news === true, at: new Date(row.agreed_at).toISOString()
} : null;

export function createAgreementsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  const run = async (sql, values) => {
    try { return { missing: false, row: rowOf((await pool.query(sql, values)).rows[0]) }; }
    catch (error) {
      if (missing(error)) return { missing: true, row: null };
      throw error;
    }
  };
  return {
    latest: ({ productId, subjectId }) => run(
      `SELECT terms_version, privacy_version, news, agreed_at FROM ${AGREEMENTS_TABLE}
        WHERE product_id = $1 AND subject_id = $2 ORDER BY agreement_id DESC LIMIT 1`,
      [productId, subjectId]
    ),
    add: ({ productId, subjectId, terms, privacy, news }) => run(
      `INSERT INTO ${AGREEMENTS_TABLE} (product_id, subject_id, terms_version, privacy_version, news, age14)
       VALUES ($1, $2, $3, $4, $5, true)
       RETURNING terms_version, privacy_version, news, agreed_at`,
      [productId, subjectId, terms, privacy, news === true]
    )
  };
}
