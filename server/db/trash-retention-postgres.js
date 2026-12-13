export const TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// Accept only the canonical form produced by Date#toISOString. Date.parse alone
// normalizes impossible dates, which must never cause unknown data to be deleted.
function expired(entry, cutoff) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.deletedAt !== 'string') return false;
  const value = entry.deletedAt;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value && time <= cutoff;
}

export async function deleteExpiredWorkspaceTrash(pool, { productId, now = new Date(), batchSize = 100, maxBatches = 4 } = {}) {
  if (!pool || typeof pool.connect !== 'function') throw new TypeError('PostgreSQL pool is required');
  if (typeof productId !== 'string' || !productId) throw new TypeError('productId is required');
  const current = new Date(now);
  if (!Number.isFinite(current.getTime())) throw new RangeError('now must be a valid date');
  for (const [name, n, max] of [['batchSize', batchSize, 500], ['maxBatches', maxBatches, 20]]) {
    if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new RangeError(`invalid ${name}`);
  }
  const cutoff = current.getTime() - TRASH_RETENTION_DAYS * DAY_MS;
  const seed = current.toISOString().slice(0, 10);
  let cursor = '';
  const total = { scanned: 0, updated: 0, removed: 0 };
  for (let batch = 0; batch < maxBatches; batch++) {
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query('BEGIN');
      // Daily rotation prevents a fixed prefix of unexpired/malformed documents
      // from permanently starving the rest; work is bounded, not deadline exact.
      const { rows } = await client.query(`SELECT subject_id, doc, revision, md5(subject_id || $2) AS scan_key
        FROM lovetree_workspaces
        WHERE product_id = $1 AND jsonb_typeof(doc->'trash') = 'array'
          AND doc->'trash' <> '[]'::jsonb AND md5(subject_id || $2) > $3
        ORDER BY md5(subject_id || $2), subject_id LIMIT $4 FOR UPDATE SKIP LOCKED`,
      [productId, seed, cursor, batchSize]);
      let updated = 0, removed = 0;
      for (const row of rows) {
        const trash = row.doc?.trash;
        if (!Array.isArray(trash)) continue;
        const kept = trash.flatMap((entry, index) => expired(entry, cutoff) ? [] : [index]);
        const count = trash.length - kept.length;
        if (!count) continue;
        // Rebuild from PostgreSQL's original JSONB, not the JS-decoded document:
        // decoding and reserializing would corrupt large JSON numbers.
        const result = await client.query(`UPDATE lovetree_workspaces SET doc = jsonb_set(doc, '{trash}',
          COALESCE((SELECT jsonb_agg(item.value ORDER BY item.ordinality)
            FROM jsonb_array_elements(doc->'trash') WITH ORDINALITY AS item(value, ordinality)
            WHERE (item.ordinality - 1) = ANY($3::int[])), '[]'::jsonb)), revision = revision + 1
          WHERE product_id = $1 AND subject_id = $2 AND revision = $4`,
        [productId, row.subject_id, kept, row.revision]);
        if (result.rowCount !== 1) throw new Error('workspace trash revision conflict');
        updated++; removed += count;
      }
      await client.query('COMMIT');
      committed = true;
      total.scanned += rows.length; total.updated += updated; total.removed += removed;
      if (rows.length < batchSize) break;
      cursor = rows[rows.length - 1].scan_key;
    } finally {
      if (!committed) await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  }
  return total;
}
