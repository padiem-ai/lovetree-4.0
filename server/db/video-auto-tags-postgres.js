import { SCOUT_CATALOG_VERSION } from '../scout-draft.js';

// #2369: 영상 id별 자동 태그 저장소. 한 번 묻고 결과를 함께 쓴다 — 회원 정보는 넣지 않는다.
// tags에는 창구가 돌려준 {key,type,label}만 저장한다(key는 후보 내용 해시 규칙: type:h + SHA-256 앞 10자리).
export const VIDEO_AUTO_TAG_RETRY_MS = 60000;

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const WIRE_TYPES = new Set(['singer', 'song', 'stage']);

function safeVideoId(value) {
  const videoId = typeof value === 'string' ? value.trim() : '';
  return VIDEO_ID_PATTERN.test(videoId) ? videoId : '';
}

const iso = (value) => (value instanceof Date ? value.toISOString() : (value ?? null));

/** 저장할 자동 태그만 남긴다 — 칸 셋·type·해시 key·label 길이를 계약대로 검사하고 key 중복은 뒤를 버린다. */
export function sanitizeVideoAutoTags(tags) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(tags) ? tags : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const keys = Object.keys(item).sort();
    if (keys.join(',') !== 'key,label,type') continue;
    const type = typeof item.type === 'string' ? item.type : '';
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    const label = typeof item.label === 'string' ? item.label.trim().replace(/\s+/g, ' ') : '';
    if (!WIRE_TYPES.has(type)) continue;
    if (!new RegExp('^' + type + ':h[0-9a-f]{10}$').test(key)) continue;
    if (!label || label.length > 200) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, type, label });
  }
  return out;
}

function mapRow(row) {
  if (!row) return null;
  return {
    videoId: row.video_id,
    tags: sanitizeVideoAutoTags(row.tags),
    status: row.status,
    attempts: Number(row.attempts) || 0,
    catalogVersion: row.catalog_version || '',
    nextAttemptAt: iso(row.next_attempt_at),
    checkedAt: iso(row.checked_at),
    updatedAt: iso(row.updated_at)
  };
}

const COLUMNS = 'video_id, tags, status, attempts, catalog_version, next_attempt_at, checked_at, updated_at';

export function createVideoAutoTagsRepo(pool, { catalogVersion = SCOUT_CATALOG_VERSION } = {}) {
  const version = typeof catalogVersion === 'string' && catalogVersion ? catalogVersion : SCOUT_CATALOG_VERSION;
  return {
    async get(videoId) {
      const id = safeVideoId(videoId);
      if (!id) return null;
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM lovetree_video_auto_tags WHERE video_id = $1`, [id]
      );
      return mapRow(rows[0]);
    },

    async getMany(videoIds) {
      const ids = [...new Set((Array.isArray(videoIds) ? videoIds : []).map(safeVideoId).filter(Boolean))];
      const out = new Map();
      if (!ids.length) return out;
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM lovetree_video_auto_tags WHERE video_id = ANY($1::text[])`, [ids]
      );
      for (const row of rows) out.set(row.video_id, mapRow(row));
      return out;
    },

    /** 행이 없으면 대기 행을 만들고, 카탈로그가 바뀐 행은 다시 묻도록 대기 상태로 되돌린다. */
    async ensurePending(videoId, { catalogVersion: wanted = version, now = new Date() } = {}) {
      const id = safeVideoId(videoId);
      if (!id) return null;
      await pool.query(
        `INSERT INTO lovetree_video_auto_tags (video_id, catalog_version, updated_at)
         VALUES ($1, $2, $3) ON CONFLICT (video_id) DO NOTHING`,
        [id, wanted, now]
      );
      const { rows } = await pool.query(
        `UPDATE lovetree_video_auto_tags
         SET status = 'pending', tags = '[]'::jsonb, attempts = 0,
             next_attempt_at = NULL, checked_at = NULL, catalog_version = $2, updated_at = $3
         WHERE video_id = $1 AND catalog_version <> $2
         RETURNING ${COLUMNS}`,
        [id, wanted, now]
      );
      if (rows[0]) return mapRow(rows[0]);
      const { rows: found } = await pool.query(
        `SELECT ${COLUMNS} FROM lovetree_video_auto_tags WHERE video_id = $1`, [id]
      );
      return mapRow(found[0]);
    },

    async saveResult({ videoId, tags, catalogVersion: wanted = version, now = new Date() } = {}) {
      const id = safeVideoId(videoId);
      if (!id) return null;
      const clean = sanitizeVideoAutoTags(tags);
      const { rows } = await pool.query(
        `INSERT INTO lovetree_video_auto_tags (video_id, tags, status, catalog_version, checked_at, updated_at)
         VALUES ($1, $2::jsonb, 'done', $3, $4, $4)
         ON CONFLICT (video_id) DO UPDATE SET
           tags = EXCLUDED.tags, status = 'done', catalog_version = EXCLUDED.catalog_version,
           checked_at = EXCLUDED.checked_at, next_attempt_at = NULL, updated_at = EXCLUDED.updated_at
         RETURNING ${COLUMNS}`,
        [id, JSON.stringify(clean), wanted, now]
      );
      return mapRow(rows[0]);
    },

    /** 실패하면 대기 시각을 남긴다(기본 1분 뒤). 시험이 지나면 다시 묻는다. */
    async recordFailure({ videoId, catalogVersion: wanted = version, now = new Date(), retryAfterMs = VIDEO_AUTO_TAG_RETRY_MS } = {}) {
      const id = safeVideoId(videoId);
      if (!id) return null;
      const retryMs = Number.isFinite(retryAfterMs) && retryAfterMs >= 0 ? retryAfterMs : VIDEO_AUTO_TAG_RETRY_MS;
      const nextAttemptAt = new Date(new Date(now).getTime() + retryMs);
      const { rows } = await pool.query(
        `INSERT INTO lovetree_video_auto_tags (video_id, status, attempts, catalog_version, next_attempt_at, updated_at)
         VALUES ($1, 'unavailable', 1, $2, $3, $4)
         ON CONFLICT (video_id) DO UPDATE SET
           status = 'unavailable', attempts = lovetree_video_auto_tags.attempts + 1,
           next_attempt_at = EXCLUDED.next_attempt_at, updated_at = EXCLUDED.updated_at
         RETURNING ${COLUMNS}`,
        [id, wanted, nextAttemptAt, now]
      );
      return mapRow(rows[0]);
    },

    /** 지금 물어야 할 행만 순서대로 돌려준다 — 대기 행, 재시도 시각이 지난 실패 행, 카탈로그가 바뀐 행.
     *  실패를 거듭한 행(attempts 3 초과)은 카탈로그가 바뀌어 대기 상태로 되돌아오기 전까지 다시 묻지 않는다. */
    async listDue({ now = new Date(), limit = 2, catalogVersion: wanted = version } = {}) {
      const wantedLimit = Number.isInteger(limit) && limit >= 1 && limit <= 50 ? limit : 2;
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM lovetree_video_auto_tags
         WHERE catalog_version <> $2
            OR status = 'pending'
            OR (status = 'unavailable' AND attempts <= 3 AND next_attempt_at <= $1)
         ORDER BY (next_attempt_at IS NOT NULL), next_attempt_at, updated_at, video_id
         LIMIT $3::integer`,
        [now, wanted, wantedLimit]
      );
      return rows.map(mapRow);
    },
  };
}

const SITE_TAG_TYPE_KO = { singer: '가수', song: '노래' };

/**
 * #823: 사이트 전체 가수·노래 태그 이름만 모은다 — 자동 태그 표의 끝난 행과 공개 트리 순간 태그.
 * 회원 정보는 넣지 않고 태그 이름 {key,type,label}만 돌려준다. 원래 key(가수:이름)로 되돌려 합친다.
 */
export async function loadSiteTagRows(pool, { limit = 2000 } = {}) {
  const wanted = Number.isInteger(limit) && limit >= 1 && limit <= 10000 ? limit : 2000;
  const byKey = new Map();
  const push = (type, label) => {
    const ko = SITE_TAG_TYPE_KO[type] || (type === '가수' || type === '노래' ? type : null);
    const name = typeof label === 'string' ? label.trim() : '';
    if (!ko || !name || name.length > 24) return;
    const key = ko + ':' + name;
    if (!byKey.has(key)) byKey.set(key, { key, type: ko, label: name });
  };
  const { rows: autoRows } = await pool.query(
    `SELECT DISTINCT tag->>'type' AS type, tag->>'label' AS label
     FROM lovetree_video_auto_tags, jsonb_array_elements(tags) AS tag
     WHERE status = 'done' AND tag->>'type' IN ('singer', 'song') LIMIT $1::integer`,
    [wanted]
  );
  for (const row of autoRows) push(row.type, row.label);
  const { rows: momentRows } = await pool.query(
    `SELECT DISTINCT kw AS label
     FROM lovetree_workspaces w
     JOIN lovetree_tree_visibility v
       ON v.product_id = w.product_id AND v.subject_id = w.subject_id AND v.visibility = 'public'
     , jsonb_array_elements(w.doc->'trees') AS tree
     , jsonb_array_elements(tree->'moments') AS moment
     , jsonb_array_elements_text(moment->'keywords') AS kw
     WHERE tree->>'id' = v.tree_id
       AND (moment->>'visibility' IS DISTINCT FROM 'private')
       AND (kw LIKE '가수:%' OR kw LIKE '노래:%')
     LIMIT $1::integer`,
    [wanted]
  );
  for (const row of momentRows) {
    const text = String(row.label || '');
    const sep = text.indexOf(':');
    if (sep > 0) push(text.slice(0, sep), text.slice(sep + 1));
  }
  return [...byKey.values()];
}
