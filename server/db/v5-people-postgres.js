// #3000 묶음 D: 러브트리 5(/v5/) 사람 모으기·빠졌다 저장소(표 lovetree_v5_collects · lovetree_v5_falls).
// 표는 5 전용이다(4.1 은 읽지 않는다). 주인(subject_id)만 쓰고, 공개 읽기는 서비스가 4.x 공개 규칙으로 거른다.
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 빈 값, 쓰기는 missing 표시로 알린다 — 다른 화면이 죽지 않게.
export const V5_COLLECTS_TABLE = 'lovetree_v5_collects';
export const V5_FALLS_TABLE = 'lovetree_v5_falls';

const missingTable = (error, table) => error?.code === '42P01' && String(error.message || '').includes(table);

export function createV5PeopleRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    // 내가 모으는 사람들(최근에 모은 것부터).
    async listCollects({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT person_id FROM ${V5_COLLECTS_TABLE}
            WHERE product_id = $1 AND subject_id = $2
            ORDER BY created_at DESC, person_id ASC`,
          [productId, subjectId]
        );
        return rows.map(row => row.person_id);
      } catch (error) {
        if (missingTable(error, V5_COLLECTS_TABLE)) return [];
        throw error;
      }
    },
    async addCollect({ productId, subjectId, personId }) {
      try {
        await pool.query(
          `INSERT INTO ${V5_COLLECTS_TABLE} (product_id, subject_id, person_id, created_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (product_id, subject_id, person_id) DO NOTHING`,
          [productId, subjectId, personId]
        );
        return { missing: false };
      } catch (error) {
        if (missingTable(error, V5_COLLECTS_TABLE)) return { missing: true };
        throw error;
      }
    },
    async removeCollect({ productId, subjectId, personId }) {
      try {
        await pool.query(
          `DELETE FROM ${V5_COLLECTS_TABLE} WHERE product_id = $1 AND subject_id = $2 AND person_id = $3`,
          [productId, subjectId, personId]
        );
        return { missing: false };
      } catch (error) {
        if (missingTable(error, V5_COLLECTS_TABLE)) return { missing: true };
        throw error;
      }
    },
    // 이 사람을 모으는 계정들(공개 아이디는 서비스가 붙이고, 차단·숨김·제재는 서비스가 거른다).
    async collectorsOf({ productId, personId, limit = 200 }) {
      try {
        const { rows } = await pool.query(
          `SELECT subject_id, created_at FROM ${V5_COLLECTS_TABLE}
            WHERE product_id = $1 AND person_id = $2
            ORDER BY created_at DESC, subject_id ASC
            LIMIT $3`,
          [productId, personId, limit]
        );
        return rows.map(row => ({ subjectId: row.subject_id, createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || '') }));
      } catch (error) {
        if (missingTable(error, V5_COLLECTS_TABLE)) return [];
        throw error;
      }
    },
    // 하루 한 번[빠졌다]: (주인, 사람, 날짜)가 이미 있으면 새로 만들지 않는다.
    async addFall({ productId, subjectId, personId, day }) {
      try {
        const { rowCount } = await pool.query(
          `INSERT INTO ${V5_FALLS_TABLE} (product_id, subject_id, person_id, day, created_at)
           VALUES ($1, $2, $3, $4::date, now())
           ON CONFLICT (product_id, subject_id, person_id, day) DO NOTHING`,
          [productId, subjectId, personId, day]
        );
        return { missing: false, created: rowCount === 1 };
      } catch (error) {
        if (missingTable(error, V5_FALLS_TABLE)) return { missing: true, created: false };
        throw error;
      }
    },
    // 그날 사람별 [빠졌다] 수(많은 순).
    async fallsOn({ productId, day, limit = 20 }) {
      try {
        const { rows } = await pool.query(
          `SELECT person_id, count(*)::int AS n FROM ${V5_FALLS_TABLE}
            WHERE product_id = $1 AND day = $2::date
            GROUP BY person_id
            ORDER BY n DESC, person_id ASC
            LIMIT $3`,
          [productId, day, limit]
        );
        return rows.map(row => ({ personId: row.person_id, n: Number(row.n) || 0 }));
      } catch (error) {
        if (missingTable(error, V5_FALLS_TABLE)) return [];
        throw error;
      }
    },
    async fallCount({ productId, personId, day }) {
      try {
        const { rows } = await pool.query(
          `SELECT count(*)::int AS n FROM ${V5_FALLS_TABLE}
            WHERE product_id = $1 AND person_id = $2 AND day = $3::date`,
          [productId, personId, day]
        );
        return Number(rows[0]?.n) || 0;
      } catch (error) {
        if (missingTable(error, V5_FALLS_TABLE)) return 0;
        throw error;
      }
    }
  };
}
