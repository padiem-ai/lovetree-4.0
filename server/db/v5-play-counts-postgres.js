// #3000 묶음 E: 러브트리 5(/v5/) 놀이 수 저장소(표 lovetree_v5_play_counts).
// 한 사람·한 놀이·하루(UTC) 한 줄만 남긴다(PK) — 같은 날 다시 해도 수가 늘지 않는다.
// 공개 읽기는 놀이별 합계·오늘 수만 돌려주고 계정 키·공유 번호를 내보내지 않는다.
// 표가 아직 없는 구간에는 기록은 missing, 읽기는 빈 목록으로 알린다.
import { QUICK_COMMIT } from './quick-commit-sql.js';

export const V5_PLAY_COUNTS_TABLE = 'lovetree_v5_play_counts';
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_PLAY_COUNTS_TABLE);

export function createV5PlayCountsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    // 같은 사람·같은 놀이·같은 날 한 줄. 이미 있으면 바꾸지 않고 duplicate 로 알린다.
    async record({ productId, gameId, subjectId, day, shareId = '' }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_PLAY_COUNTS_TABLE} (product_id, game_id, day, subject_id, share_id)
           VALUES ($1, $2, $3::date, $4, $5)
           ON CONFLICT (product_id, game_id, day, subject_id) DO NOTHING
           RETURNING created_at, ${QUICK_COMMIT}`,
          [productId, gameId, day, subjectId, shareId || '']
        );
        return { missing: false, created: rows.length === 1, duplicate: rows.length === 0 };
      } catch (error) {
        if (missingTable(error)) return { missing: true, created: false, duplicate: false };
        throw error;
      }
    },
    // #3180: 편마다 해 본 사람(중복 없이). 계정 키는 서비스가 역할을 거르는 데만 쓰고 응답에 싣지 않는다.
    async packPlayers({ productId, packs }) {
      try {
        const { rows } = await pool.query(
          `SELECT game_id, subject_id FROM ${V5_PLAY_COUNTS_TABLE}
            WHERE product_id = $1 AND game_id = ANY($2::text[])
            GROUP BY game_id, subject_id`,
          [productId, packs]
        );
        return rows.map(row => ({ pack: row.game_id, subjectId: row.subject_id }));
      } catch (error) {
        if (missingTable(error)) return [];
        throw error;
      }
    },
    // 놀이별 전체·오늘 수(많은 순). gameId 를 주면 그 놀이 하나만.
    async counts({ productId, gameId = null, day }) {
      try {
        const { rows } = await pool.query(
          `SELECT game_id, count(*)::int AS total,
                  count(*) FILTER (WHERE day = $3::date)::int AS today
             FROM ${V5_PLAY_COUNTS_TABLE}
            WHERE product_id = $1 AND ($2::text IS NULL OR game_id = $2)
            GROUP BY game_id
            ORDER BY total DESC, game_id ASC`,
          [productId, gameId, day]
        );
        return rows.map(row => ({ game: row.game_id, total: Number(row.total), today: Number(row.today) }));
      } catch (error) {
        if (missingTable(error)) return [];
        throw error;
      }
    }
  };
}
