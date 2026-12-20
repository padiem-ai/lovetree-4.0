// #3021: 러브트리 5(/v5/) 발견 게시물·반응 저장소(표 lovetree_v5_discoveries · lovetree_v5_discovery_reactions).
// 5 전용 표다 — 4.1 은 읽지 않는다. 쓰기는 서비스가 올린 사람(subject_id)만 허용한다.
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 빈 목록, 쓰기는 missing 으로 알린다.
export const V5_DISCOVERIES_TABLE = 'lovetree_v5_discoveries';
export const V5_DISCOVERY_REACTIONS_TABLE = 'lovetree_v5_discovery_reactions';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missing = (error, table) => error?.code === '42P01' && String(error.message || '').includes(table);
const COLUMNS = `product_id, discovery_id, subject_id, source, tree_id, moment_id, video_id, start_sec, end_sec,
  title, subject_name, subject_type, reason, visibility, target_country, created_at, updated_at`;

function discoveryOf(row) {
  return {
    discoveryId: row.discovery_id, subjectId: row.subject_id, source: row.source,
    treeId: row.tree_id || '', momentId: row.moment_id || '', videoId: row.video_id || '',
    start: Number(row.start_sec) || 0, end: Number(row.end_sec) || 0,
    title: row.title, subjectName: row.subject_name || '', subjectType: row.subject_type || 'etc',
    reason: row.reason || '', visibility: row.visibility || 'private', targetCountry: row.target_country || '',
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at)
  };
}

export function createV5DiscoveriesRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async create({ productId, discovery }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_DISCOVERIES_TABLE}
             (product_id, discovery_id, subject_id, source, tree_id, moment_id, video_id, start_sec, end_sec,
              title, subject_name, subject_type, reason, visibility, target_country)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT (product_id, discovery_id) DO NOTHING
           RETURNING ${COLUMNS}`,
          [productId, discovery.discoveryId, discovery.subjectId, discovery.source, discovery.treeId || '', discovery.momentId || '',
            discovery.videoId || '', discovery.start || 0, discovery.end || 0, discovery.title, discovery.subjectName || '',
            discovery.subjectType || 'etc', discovery.reason || '', discovery.visibility || 'private', discovery.targetCountry || '']
        );
        if (rows[0]) return { created: true, missing: false, discovery: discoveryOf(rows[0]) };
        const existing = await pool.query(`SELECT ${COLUMNS} FROM ${V5_DISCOVERIES_TABLE} WHERE product_id = $1 AND discovery_id = $2`, [productId, discovery.discoveryId]);
        return { created: false, missing: false, discovery: existing.rows[0] ? discoveryOf(existing.rows[0]) : null };
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return { created: false, missing: true, discovery: null };
        throw error;
      }
    },
    async find({ productId, discoveryId }) {
      try {
        const { rows } = await pool.query(`SELECT ${COLUMNS} FROM ${V5_DISCOVERIES_TABLE} WHERE product_id = $1 AND discovery_id = $2`, [productId, discoveryId]);
        return rows[0] ? discoveryOf(rows[0]) : null;
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return null;
        throw error;
      }
    },
    async update({ productId, discoveryId, patch }) {
      try {
        const { rows } = await pool.query(
          `UPDATE ${V5_DISCOVERIES_TABLE} SET
             source = $3, tree_id = $4, moment_id = $5, video_id = $6, start_sec = $7, end_sec = $8,
             title = $9, subject_name = $10, subject_type = $11, reason = $12, visibility = $13,
             target_country = $14, updated_at = now()
           WHERE product_id = $1 AND discovery_id = $2
           RETURNING ${COLUMNS}`,
          [productId, discoveryId, patch.source, patch.treeId || '', patch.momentId || '', patch.videoId || '',
            patch.start || 0, patch.end || 0, patch.title, patch.subjectName || '', patch.subjectType || 'etc',
            patch.reason || '', patch.visibility || 'private', patch.targetCountry || '']
        );
        return { missing: false, discovery: rows[0] ? discoveryOf(rows[0]) : null };
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return { missing: true, discovery: null };
        throw error;
      }
    },
    async remove({ productId, discoveryId }) {
      try {
        const { rowCount } = await pool.query(`DELETE FROM ${V5_DISCOVERIES_TABLE} WHERE product_id = $1 AND discovery_id = $2`, [productId, discoveryId]);
        return { removed: (rowCount || 0) > 0 };
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return { removed: false };
        throw error;
      }
    },
    async listByVisibility({ productId, visibility, limit = 30 }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_DISCOVERIES_TABLE}
            WHERE product_id = $1 AND visibility = $2
            ORDER BY created_at DESC, discovery_id DESC
            LIMIT $3`,
          [productId, visibility, limit]
        );
        return rows.map(discoveryOf);
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return [];
        throw error;
      }
    },
    async listByOwner({ productId, subjectId, limit = 100 }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_DISCOVERIES_TABLE}
            WHERE product_id = $1 AND subject_id = $2
            ORDER BY created_at DESC, discovery_id DESC
            LIMIT $3`,
          [productId, subjectId, limit]
        );
        return rows.map(discoveryOf);
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return [];
        throw error;
      }
    },
    async countByOwner({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT count(*)::int AS n FROM ${V5_DISCOVERIES_TABLE} WHERE product_id = $1 AND subject_id = $2`,
          [productId, subjectId]
        );
        return Number(rows[0]?.n) || 0;
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return 0;
        throw error;
      }
    },
    // 반응 한 사람 한 번. 다시 넣으면 시점(sec)과 나라(동의가 있을 때만 값이 들어온다)를 그 값으로 맞춘다 — 나라 동의를 끄면 빈칸으로 지워진다.
    async addReaction({ productId, discoveryId, subjectId, kind, sec = null, country = '' }) {
      try {
        const { rowCount } = await pool.query(
          `INSERT INTO ${V5_DISCOVERY_REACTIONS_TABLE} (product_id, discovery_id, subject_id, kind, sec, country)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (product_id, discovery_id, subject_id, kind)
           DO UPDATE SET sec = EXCLUDED.sec, country = EXCLUDED.country`,
          [productId, discoveryId, subjectId, kind, sec === null || sec === undefined ? null : sec, country || '']
        );
        return { created: (rowCount || 0) > 0 };
      } catch (error) {
        if (missing(error, V5_DISCOVERY_REACTIONS_TABLE)) return { created: false, missing: true };
        throw error;
      }
    },
    // 지도용 집계: 공개 게시물의 대상 나라만 읽는다(서비스가 올린 사람 공개 규칙을 한 번 더 거른다).
    async countryRows({ productId, limit = 1000 }) {
      try {
        const { rows } = await pool.query(
          `SELECT subject_id, target_country FROM ${V5_DISCOVERIES_TABLE}
            WHERE product_id = $1 AND visibility = 'public'
            ORDER BY created_at DESC, discovery_id DESC
            LIMIT $2`,
          [productId, limit]
        );
        return rows.map(row => ({ subjectId: row.subject_id, targetCountry: row.target_country || '' }));
      } catch (error) {
        if (missing(error, V5_DISCOVERIES_TABLE)) return [];
        throw error;
      }
    },
    async removeReaction({ productId, discoveryId, subjectId, kind }) {
      try {
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_DISCOVERY_REACTIONS_TABLE}
            WHERE product_id = $1 AND discovery_id = $2 AND subject_id = $3 AND kind = $4`,
          [productId, discoveryId, subjectId, kind]
        );
        return { removed: (rowCount || 0) > 0 };
      } catch (error) {
        if (missing(error, V5_DISCOVERY_REACTIONS_TABLE)) return { removed: false };
        throw error;
      }
    },
    async reactionCounts({ productId, discoveryIds }) {
      const out = new Map(discoveryIds.map(id => [id, { fell: 0, saved: 0 }]));
      if (!discoveryIds.length) return out;
      try {
        const { rows } = await pool.query(
          `SELECT discovery_id, kind, count(*)::int AS n FROM ${V5_DISCOVERY_REACTIONS_TABLE}
            WHERE product_id = $1 AND discovery_id = ANY($2::text[])
            GROUP BY discovery_id, kind`,
          [productId, discoveryIds]
        );
        for (const row of rows) {
          const slot = out.get(row.discovery_id);
          if (slot && (row.kind === 'fell' || row.kind === 'saved')) slot[row.kind] = Number(row.n) || 0;
        }
      } catch (error) {
        if (!missing(error, V5_DISCOVERY_REACTIONS_TABLE)) throw error;
      }
      return out;
    },
    async reactionState({ productId, discoveryIds, subjectId }) {
      const out = new Map(discoveryIds.map(id => [id, { fell: false, saved: false }]));
      if (!subjectId || !discoveryIds.length) return out;
      try {
        const { rows } = await pool.query(
          `SELECT discovery_id, kind FROM ${V5_DISCOVERY_REACTIONS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND discovery_id = ANY($3::text[])`,
          [productId, subjectId, discoveryIds]
        );
        for (const row of rows) {
          const slot = out.get(row.discovery_id);
          if (slot && (row.kind === 'fell' || row.kind === 'saved')) slot[row.kind] = true;
        }
      } catch (error) {
        if (!missing(error, V5_DISCOVERY_REACTIONS_TABLE)) throw error;
      }
      return out;
    }
  };
}
