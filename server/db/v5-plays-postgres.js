// #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록 저장소(표 lovetree_v5_plays).
// 표는 5 전용이다(4.1 은 읽지 않는다). 주인(subject_id)만 읽는다.
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 빈 목록, 쓰기는 missing 표시로 알린다 — 다른 화면이 죽지 않게.
export const V5_PLAYS_TABLE = 'lovetree_v5_plays';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_PLAYS_TABLE);

const LEGACY_COLUMNS = 'play_id, tree_id, game_id, game_version, mode, result, score, big, custom, turns, created_at';
const COLUMNS_NEW = `${LEGACY_COLUMNS}, made, genre, who, say, data, versus, source_share_id, source_kind`;
const COLUMNS = `${COLUMNS_NEW}, visibility`;
const newColumnsMissing = error => error?.code === '42703';

function playOf(row) {
  const play = {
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
  // #3000 묶음 E: 새 칸은 값이 있을 때만 싣는다 — 기존 줄·기존 놀이의 응답 모양을 그대로 둔다.
  if (row.made === true) play.made = true;
  if (row.genre) play.genre = row.genre;
  if (row.who) play.who = row.who;
  if (row.say) play.say = row.say;
  if (row.data && typeof row.data === 'object' && !Array.isArray(row.data) && Object.keys(row.data).length) play.data = row.data;
  if (row.versus) play.versus = row.versus;
  if (row.source_share_id) play.sourceShareId = row.source_share_id;
  if (row.source_kind) play.sourceKind = row.source_kind;
  // #3021: 공개 범위 — 늘 싣는다(기본 private, 기존 줄도 private).
  play.visibility = row.visibility === 'link' || row.visibility === 'public' ? row.visibility : 'private';
  return play;
}

export function createV5PlaysRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    // 한 판 저장. 같은 사람이 같은 client_key 로 다시 보내면 새 줄을 만들지 않는다(멱등).
    // 처음에 안 심은 판(tree_id NULL)으로 저장됐던 줄에 나중에 treeId 가 오면 그것만 붙인다(심기).
    // #3000 묶음 E: 새 칸 8개를 함께 저장한다. 마이그레이션 전(칸 없음 42703)에는 기존 칸만 저장한다.
    async save({ productId, subjectId, play }) {
      const legacyParams = [productId, play.playId, subjectId, play.clientKey, play.treeId ?? null, play.game, play.version,
        play.mode || '', play.result, play.score ?? null, play.big ?? null, play.custom === true,
        JSON.stringify(Array.isArray(play.turns) ? play.turns : []), play.made === true, play.genre || '', play.who || '',
        play.say || '', JSON.stringify(play.data && typeof play.data === 'object' && !Array.isArray(play.data) ? play.data : {}),
        play.versus || '', play.sourceShareId ?? null, play.sourceKind || '', play.visibility || 'private'];
      const saveRow = async (withNew, withVisibility = true) => {
        const inserted = withVisibility && withNew
          ? await pool.query(
            `INSERT INTO ${V5_PLAYS_TABLE}
               (product_id, play_id, subject_id, client_key, tree_id, game_id, game_version, mode, result, score, big, custom, turns,
                made, genre, who, say, data, versus, source_share_id, source_kind, visibility)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb,
                     $14, $15, $16, $17, $18::jsonb, $19, $20, $21, $22)
             ON CONFLICT (product_id, subject_id, client_key) DO NOTHING
             RETURNING ${COLUMNS}`,
            legacyParams
          )
          : withNew
          ? await pool.query(
            `INSERT INTO ${V5_PLAYS_TABLE}
               (product_id, play_id, subject_id, client_key, tree_id, game_id, game_version, mode, result, score, big, custom, turns,
                made, genre, who, say, data, versus, source_share_id, source_kind)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb,
                     $14, $15, $16, $17, $18::jsonb, $19, $20, $21)
             ON CONFLICT (product_id, subject_id, client_key) DO NOTHING
             RETURNING ${COLUMNS}`,
            legacyParams.slice(0, 21)
          )
          : await pool.query(
            `INSERT INTO ${V5_PLAYS_TABLE}
               (product_id, play_id, subject_id, client_key, tree_id, game_id, game_version, mode, result, score, big, custom, turns)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
             ON CONFLICT (product_id, subject_id, client_key) DO NOTHING
             RETURNING ${LEGACY_COLUMNS}`,
            legacyParams.slice(0, 13)
          );
        if (inserted.rows[0]) return { created: true, missing: false, play: playOf(inserted.rows[0]) };
        const existing = (await pool.query(
          `SELECT ${withNew ? (withVisibility ? COLUMNS : COLUMNS_NEW) : LEGACY_COLUMNS} FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND client_key = $3`,
          [productId, subjectId, play.clientKey]
        )).rows[0];
        if (!existing) return { created: false, missing: true, play: null };
        if (play.treeId && !existing.tree_id) {
          const bound = await pool.query(
            `UPDATE ${V5_PLAYS_TABLE} SET tree_id = $4
              WHERE product_id = $1 AND subject_id = $2 AND client_key = $3 AND tree_id IS NULL
              RETURNING ${withNew ? (withVisibility ? COLUMNS : COLUMNS_NEW) : LEGACY_COLUMNS}`,
            [productId, subjectId, play.clientKey, play.treeId]
          );
          if (bound.rows[0]) return { created: false, missing: false, play: playOf(bound.rows[0]) };
        }
        return { created: false, missing: false, play: playOf(existing) };
      };
      try {
        try { return await saveRow(true, true); }
        catch (error) {
          if (!newColumnsMissing(error)) throw error;
          try { return await saveRow(true, false); }
          catch (inner) {
            if (!newColumnsMissing(inner)) throw inner;
            return await saveRow(false, false);
          }
        }
      } catch (error) {
        if (missingTable(error)) return { created: false, missing: true, play: null };
        throw error;
      }
    },
    // 내 판 목록(최신순). treeId 를 주면 그 트리의 판만(0~1줄).
    async list({ productId, subjectId, treeId = null, limit = 20 }) {
      const listRows = async (withNew) => (await pool.query(
        `SELECT ${withNew === true ? COLUMNS : withNew === 'new' ? COLUMNS_NEW : LEGACY_COLUMNS}, client_key FROM ${V5_PLAYS_TABLE}
          WHERE product_id = $1 AND subject_id = $2 AND ($3::text IS NULL OR tree_id = $3)
          ORDER BY created_at DESC, play_id DESC
          LIMIT $4`,
        [productId, subjectId, treeId, limit]
      )).rows;
      try {
        let rows;
        try { rows = await listRows(true); }
        catch (error) {
          if (!newColumnsMissing(error)) throw error;
          try { rows = await listRows('new'); }
          catch (inner) {
            if (!newColumnsMissing(inner)) throw inner;
            rows = await listRows(false);
          }
        }
        // #2896: 목록은 본인 것만 주므로, 심지 않은 판을 다른 기기에서 이어 심을 때 같은 줄에 잇는 client_key 도 함께 준다.
        return rows.map(row => ({ ...playOf(row), clientKey: row.client_key || '' }));
      } catch (error) {
        if (missingTable(error)) return [];
        throw error;
      }
    },
    // #3180: 편 하나의 결과 — 한 사람에 가장 최근 한 줄. 결과를 세는 데 필요한 칸만 읽는다.
    async packResults({ productId, pack, limit = 5000 }) {
      try {
        const { rows } = await pool.query(
          `SELECT DISTINCT ON (subject_id) subject_id, big, turns, data -> 'rows' AS kept FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND game_id = $2
            ORDER BY subject_id, created_at DESC, play_id DESC
            LIMIT $3`,
          [productId, pack, limit]
        );
        return rows.map(row => ({ subjectId: row.subject_id, big: row.big === null || row.big === undefined ? null : Number(row.big),
          turns: Array.isArray(row.turns) ? row.turns : [], rows: Array.isArray(row.kept) ? row.kept : [] }));
      } catch (error) {
        if (newColumnsMissing(error) || missingTable(error)) return [];
        throw error;
      }
    },
    // #3180: 공유 번호로 받아서 한 판 — 공유마다 한 사람에 가장 최근 한 줄.
    async echoResults({ productId, shareIds, limit = 5000 }) {
      if (!shareIds?.length) return [];
      try {
        const { rows } = await pool.query(
          `SELECT DISTINCT ON (source_share_id, subject_id) source_share_id, subject_id, game_id, big, score, created_at FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND source_kind = 'dare' AND source_share_id = ANY($2::text[])
            ORDER BY source_share_id, subject_id, created_at DESC, play_id DESC
            LIMIT $3`,
          [productId, shareIds, limit]
        );
        return rows.map(row => ({ shareId: row.source_share_id, subjectId: row.subject_id, game: row.game_id,
          big: row.big === null || row.big === undefined ? null : Number(row.big), score: row.score === null || row.score === undefined ? null : Number(row.score), createdAt: iso(row.created_at) || '' }));
      } catch (error) {
        if (newColumnsMissing(error) || missingTable(error)) return [];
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
    // #3021: 공개 범위 바꾸기(올린 사람만 — 서비스가 먼저 확인한다).
    async setVisibility({ productId, subjectId, playId, visibility }) {
      try {
        const { rows } = await pool.query(
          `UPDATE ${V5_PLAYS_TABLE} SET visibility = $4
            WHERE product_id = $1 AND subject_id = $2 AND play_id = $3
            RETURNING ${COLUMNS}`,
          [productId, subjectId, playId, visibility]
        );
        return { missing: false, play: rows[0] ? playOf(rows[0]) : null };
      } catch (error) {
        if (newColumnsMissing(error)) return { missing: false, play: null };
        if (missingTable(error)) return { missing: true, play: null };
        throw error;
      }
    },
    // 공개(public) 판만 최신순 — 서비스가 4.x 공개 규칙으로 올린 사람을 한 번 더 거른다.
    async listPublic({ productId, limit = 30 }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS}, subject_id FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND visibility = 'public'
            ORDER BY created_at DESC, play_id DESC
            LIMIT $2`,
          [productId, limit]
        );
        return rows.map(row => ({ ...playOf(row), subjectId: row.subject_id }));
      } catch (error) {
        if (newColumnsMissing(error) || missingTable(error)) return [];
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
    // 워크스페이스에도 최근 삭제에도 없는 트리에 붙은 판을 없앤다. treeIds 가 비면 트리에 붙은 판을 모두 없앤다.
    // revision 을 주면 읽은 문서의 판이 그대로일 때만 한다(그사이 새로 심은 트리의 판을 건드리지 않게).
    async deleteForMissingTrees({ productId, subjectId, treeIds = [], revision = null }) {
      try {
        const ids = (Array.isArray(treeIds) ? treeIds : []).filter(id => typeof id === 'string' && id);
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_PLAYS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND tree_id IS NOT NULL
              AND NOT (tree_id = ANY($3::text[]))
              AND ($4::bigint IS NULL OR EXISTS (
                SELECT 1 FROM lovetree_workspaces w WHERE w.product_id = $1 AND w.subject_id = $2 AND w.revision = $4::bigint))`,
          [productId, subjectId, ids, revision]
        );
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
      }
    }
  };
}
