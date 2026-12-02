import { createHash } from 'node:crypto';

const iso = (value) => (value instanceof Date ? value.toISOString() : value ? String(value) : null);
// #1917 47번: 서비스는 linkLabel·linkPath·startsAt·endsAt(카멜 이름)로 보내는데 여기서는 뱀 이름만
// 받아 네 값을 조용히 버렸다. 받은 이름을 칸 이름으로 옮겨 적는다.
const PATCH_COLUMNS = Object.freeze({
  kind: 'kind', priority: 'priority', title: 'title', body: 'body',
  linkLabel: 'link_label', linkPath: 'link_path', audience: 'audience', channels: 'channels',
  pinned: 'pinned', dismissible: 'dismissible', startsAt: 'starts_at', endsAt: 'ends_at'
});
const RECEIPT_FIELDS = new Set(['seen_at','dismissed_at','clicked_at']);

function notice(row) {
  if (!row) return null;
  return {
    id: row.id,
    productId: row.product_id,
    kind: row.kind,
    priority: row.priority,
    title: row.title,
    body: row.body,
    linkLabel: row.link_label || '',
    linkPath: row.link_path || '',
    audience: row.audience,
    channels: Array.isArray(row.channels) ? row.channels : JSON.parse(String(row.channels || '[]')),
    pinned: Boolean(row.pinned),
    dismissible: Boolean(row.dismissible),
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    status: row.status,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function receipt(row) {
  if (!row) return null;
  return { seenAt: iso(row.seen_at), dismissedAt: iso(row.dismissed_at), clickedAt: iso(row.clicked_at) };
}

export function actorHash(subjectId) {
  return createHash('sha256').update(String(subjectId || '')).digest('hex');
}

export function createNoticeRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');

  async function create({ productId, notice: input }) {
    const { rows } = await pool.query(
      `INSERT INTO lovetree_notices
        (id, product_id, kind, priority, title, body, link_label, link_path, audience, channels, pinned, dismissible, starts_at, ends_at, status, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,'draft',$15)
       RETURNING *`,
      [input.id, productId, input.kind, input.priority, input.title, input.body, input.linkLabel || null,
        input.linkPath || null, input.audience, JSON.stringify(input.channels), input.pinned, input.dismissible,
        input.startsAt || null, input.endsAt || null, input.createdBy]
    );
    return notice(rows[0]);
  }

  async function get({ productId, id }) {
    const { rows } = await pool.query('SELECT * FROM lovetree_notices WHERE product_id = $1 AND id = $2', [productId, id]);
    return notice(rows[0]);
  }

  async function list({ productId }) {
    const { rows } = await pool.query('SELECT * FROM lovetree_notices WHERE product_id = $1 ORDER BY pinned DESC, created_at DESC, id DESC', [productId]);
    return rows.map(notice);
  }

  async function patch({ productId, id, patch: fields }) {
    const entries = Object.entries(fields || {})
      .filter(([key]) => Object.prototype.hasOwnProperty.call(PATCH_COLUMNS, key))
      .map(([key, value]) => [PATCH_COLUMNS[key], value]);
    if (!entries.length) return get({ productId, id });
    const values = entries.map(([key, value]) => key === 'channels' ? JSON.stringify(value) : value);
    const set = entries.map(([key], index) => `${key} = $${index + 1}`).join(', ');
    const { rows } = await pool.query(
      `UPDATE lovetree_notices SET ${set}, updated_at = now() WHERE product_id = $${entries.length + 1} AND id = $${entries.length + 2} RETURNING *`,
      [...values, productId, id]
    );
    return notice(rows[0]);
  }

  async function setStatus({ productId, id, status, at }) {
    const { rows } = await pool.query(
      `UPDATE lovetree_notices SET status = $3, starts_at = COALESCE(starts_at, CASE WHEN $3 = 'live' THEN $4::timestamptz ELSE NULL END), updated_at = now()
        WHERE product_id = $1 AND id = $2 RETURNING *`,
      [productId, id, status, iso(at)]
    );
    return notice(rows[0]);
  }

  async function createReceipt({ productId, noticeId, subjectId }) {
    await pool.query(
      `INSERT INTO lovetree_notice_receipts (product_id, notice_id, subject_id) VALUES ($1,$2,$3)
       ON CONFLICT (product_id, notice_id, subject_id) DO NOTHING`,
      [productId, noticeId, subjectId]
    );
  }

  async function receiptFor({ productId, noticeId, subjectId }) {
    const { rows } = await pool.query(
      'SELECT seen_at, dismissed_at, clicked_at FROM lovetree_notice_receipts WHERE product_id = $1 AND notice_id = $2 AND subject_id = $3',
      [productId, noticeId, subjectId]
    );
    return receipt(rows[0]) || { seenAt: null, dismissedAt: null, clickedAt: null };
  }

  async function markReceipt({ productId, noticeId, subjectId, field, at }) {
    if (!RECEIPT_FIELDS.has(field)) throw new Error('허용되지 않은 영수 칸입니다.');
    await createReceipt({ productId, noticeId, subjectId });
    const { rows } = await pool.query(
      `UPDATE lovetree_notice_receipts SET ${field} = COALESCE(${field}, $4::timestamptz)
        WHERE product_id = $1 AND notice_id = $2 AND subject_id = $3
        RETURNING seen_at, dismissed_at, clicked_at`,
      [productId, noticeId, subjectId, iso(at)]
    );
    return receipt(rows[0]);
  }

  async function candidateSubjects({ productId }) {
    const { rows } = await pool.query(
      `SELECT DISTINCT subject_id FROM (
         SELECT subject_id FROM lovetree_workspaces WHERE product_id = $1
         UNION SELECT subject_id FROM lovetree_account_emails WHERE product_id = $1
         UNION SELECT subject_id FROM lovetree_product_roles WHERE product_id = $1
       ) candidates ORDER BY subject_id`,
      [productId]
    );
    return rows.map((row) => row.subject_id);
  }

  async function audit({ productId, noticeId, action, actor, detail }) {
    await pool.query(
      'INSERT INTO lovetree_notice_audit (product_id, notice_id, action, actor_hash, detail) VALUES ($1,$2,$3,$4,$5::jsonb)',
      [productId, noticeId, action, actorHash(actor), JSON.stringify(detail || {})]
    );
  }

  async function auditCount({ productId, noticeId = null }) {
    const { rows } = await pool.query(
      'SELECT count(*)::int AS count FROM lovetree_notice_audit WHERE product_id = $1 AND ($2::text IS NULL OR notice_id = $2)',
      [productId, noticeId]
    );
    return Number(rows[0]?.count || 0);
  }

  return { create, get, list, patch, setStatus, createReceipt, receiptFor, markReceipt, candidateSubjects, audit, auditCount };
}
