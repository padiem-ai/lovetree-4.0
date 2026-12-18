// #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록 저장소(표 lovetree_v5_plays).
// 표는 5 전용이다(4.1 은 읽지 않는다). 주인(subject_id)만 읽는다.
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 빈 목록, 쓰기는 missing 표시로 알린다 — 다른 화면이 죽지 않게.
export const V5_PLAYS_TABLE = 'lovetree_v5_plays';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_PLAYS_TABLE);

const COLUMNS = 'play_id, tree_id, game_id, game_version, mode, result, score, big, custom, turns, created_at';

function playOf(row) {
  return {
    playId: row.play_id,
    treeId: row.tree_id || null,
    game: row.game_id,
    version: Number(row.game_version),
    mode: row.mode || '',
    result: row.result,
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    big: row.big === null || row.big === undefined ? null : Number(row.big),
    custom: !!row.custom,
    turns: Array.isArray(row.turns) ? row.turns : [],
    createdAt: iso(row.created_at)
  };
}

export function createV5PlaysRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    // 한 판 저장. 같은 사람이 같은 client_key 로 다시 보내면 새 줄을 만들지 않는다(멱등).
    // 처음에 안 심은 판(tree_id NULL)으로 저장됐던 줄에 나중에 treeId 가 오면 그것만 붙인다(심기).
    async save({ productId, subjectId, play }) {
      try {
        const inserted = await pool.query(
          `INSERT INTO ${V5_PLAYS_TABLE}
             (product_id, play_id, subject_id, client_key, tree_id, game_id, game_version, mode, result, score, big, custom, turns)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
           ON CONFLICT (product_id, subject_id, client_key) DO NOTHING
           RETURNING ${COLUMNS}`,
          [productId, play.playId, subjectId, play.clientKey, play.treeId ?? null, play.game, play.version,
            play.mode || '', play.result, play.score ?? null, play.big ?? null, play.custom === true,
            JSON.stringify(Array.isArray(play.turns) ? play.turns : [])]
        );
        if (inserted.rows[0]) return { created: true, missing: false, play: playOf(inserted.rows[0]) };
        const existing = (await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND client_key = $3`,
          [productId, subjectId, play.clientKey]
        )).rows[0];
        if (!existing) return { created: false, missing: true, play: null };
        if (play.treeId && !existing.tree_id) {
          const bound = await pool.query(
            `UPDATE ${V5_PLAYS_TABLE} SET tree_id = $4
              WHERE product_id = $1 AND subject_id = $2 AND client_key = $3 AND tree_id IS NULL
              RETURNING ${COLUMNS}`,
            [productId, subjectId, play.clientKey, play.treeId]
          );
          if (bound.rows[0]) return { created: false, missing: false, play: playOf(bound.rows[0]) };
        }
        return { created: false, missing: false, play: playOf(existing) };
      } catch (error) {
        if (missingTable(error)) return { created: false, missing: true, play: null };
        throw error;
      }
    },
    // 내 판 목록(최신순). treeId 를 주면 그 트리의 판만(0~1줄).
    async list({ productId, subjectId, treeId = null, limit = 20 }) {
      try {
        // #2896: 목록은 본인 것만 주므로, 심지 않은 판을 다른 기기에서 이어 심을 때 같은 줄에 잇는 client_key 도 함께 준다.
        const { rows } = await pool.query(
          `SELECT ${COLUMNS}, client_key FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND ($3::text IS NULL OR tree_id = $3)
            ORDER BY created_at DESC, play_id DESC
            LIMIT $4`,
          [productId, subjectId, treeId, limit]
        );
        return rows.map(row => ({ ...playOf(row), clientKey: row.client_key || '' }));
      } catch (error) {
        if (missingTable(error)) return [];
        throw error;
      }
    },
    // 안 심은 판(트리로 심지 않은 판)을 지난 날수만큼 정리한다.
    async pruneUnplanted({ days = 30 } = {}) {
      try {
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_PLAYS_TABLE}
            WHERE tree_id IS NULL AND created_at < now() - ($1::int * interval '1 day')`,
          [days]
        );
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
      }
    },
    // 계정당 안 심은 판을 최근 keep 개만 남긴다(오래된 것부터 지운다).
    async trimUnplanted({ productId, subjectId, keep = 100 }) {
      try {
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND tree_id IS NULL
              AND play_id NOT IN (
                SELECT play_id FROM ${V5_PLAYS_TABLE}
                 WHERE product_id = $1 AND subject_id = $2 AND tree_id IS NULL
                 ORDER BY created_at DESC, play_id DESC
                 LIMIT $3)`,
          [productId, subjectId, keep]
        );
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
      }
    },
    // 트리에 붙은 판이 하나라도 있는가 — 트리 삭제 훅이 워크스페이스를 읽을지 먼저 가리는 값싼 확인.
    async hasPlanted({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT EXISTS (SELECT 1 FROM ${V5_PLAYS_TABLE}
                           WHERE product_id = $1 AND subject_id = $2 AND tree_id IS NOT NULL) AS planted`,
          [productId, subjectId]
        );
        return !!rows[0]?.planted;
      } catch (error) {
        if (missingTable(error)) return false;
        throw error;
      }
    },
    // 워크스페이스에 더 이상 없는 트리에 붙은 판을 지운다(트리 삭제 훅). treeIds 가 비면 트리에 붙은 판을 모두 지운다.
    async deleteForMissingTrees({ productId, subjectId, treeIds = [] }) {
      try {
        const ids = (Array.isArray(treeIds) ? treeIds : []).filter(id => typeof id === 'string' && id);
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND tree_id IS NOT NULL
              AND NOT (tree_id = ANY($3::text[]))`,
          [productId, subjectId, ids]
        );
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
      }
    }
  };
}
