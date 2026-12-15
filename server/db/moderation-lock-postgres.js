// 댓글은 자기 행, 트리·순간은 본문을 실제 저장하는 소유자의 문서 행을 잠근다.
export async function lockComment(client, productId, commentId) {
  const result = await client.query(
    'SELECT 1 FROM lovetree_community_comments WHERE product_id=$1 AND comment_id=$2 FOR UPDATE',
    [productId, commentId]
  );
  return result.rowCount > 0;
}

export async function lockWorkspace(client, productId, subjectId, { noKeyUpdate = false } = {}) {
  const query = noKeyUpdate
    ? 'SELECT 1 FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=$2 FOR NO KEY UPDATE'
    : 'SELECT 1 FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=$2 FOR UPDATE';
  const result = await client.query(query, [productId, subjectId]);
  return result.rowCount > 0;
}

export async function lockShareWorkspace(client, productId, shareId) {
  const result = await client.query(`SELECT 1 FROM lovetree_shares s
    JOIN lovetree_workspaces w USING (product_id,subject_id)
    WHERE s.product_id=$1 AND s.share_id=$2 FOR UPDATE OF w`, [productId, shareId]);
  return result.rowCount > 0;
}

export async function lockReportTarget(client, productId, reportId, kind) {
  if (kind === 'comment') {
    await client.query(`SELECT 1 FROM lovetree_community_reports r
      JOIN lovetree_community_comments c USING (product_id,comment_id)
      WHERE r.product_id=$1 AND r.report_id=$2 FOR UPDATE OF c`, [productId, reportId]);
    return;
  }
  await client.query(`SELECT 1 FROM lovetree_community_reports r
    JOIN lovetree_shares s USING (product_id,share_id)
    JOIN lovetree_workspaces w USING (product_id,subject_id)
    WHERE r.product_id=$1 AND r.report_id=$2 FOR UPDATE OF w`, [productId, reportId]);
}

export async function moderationTransaction(pool, work) {
  // 읽기 전용 SQL 대역은 연결을 제공하지 않는다. 실제 저장소는 항상 전용 연결을 사용한다.
  if (typeof pool.connect !== 'function') return work(pool);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function latestHumanModerationAudit(client, { productId, targetType, targetId, subjectId, treeId, actorSubjectId }) {
  const { rows } = await client.query(`SELECT a.id,a.action,a.changed_at,a.actor_subject_id
    FROM lovetree_community_moderation_audit a
    LEFT JOIN lovetree_community_reports r
      ON r.product_id=a.product_id AND r.report_id=a.report_id AND a.target_type='report'
    WHERE a.product_id=$1 AND a.actor_subject_id<>$6 AND (
      (a.target_type=$2 AND a.target_id=$3 AND $2<>'share')
      OR (a.target_type='share' AND $2='share' AND EXISTS (
        SELECT 1 FROM lovetree_shares s WHERE s.product_id=$1 AND s.subject_id=$4 AND s.tree_id=$5
          AND s.share_id=a.target_id))
      OR ($2='comment' AND r.comment_id=$3)
      OR ($2 IN ('moment','share') AND r.comment_id IS NULL AND EXISTS (
        SELECT 1 FROM lovetree_shares s WHERE s.product_id=$1 AND s.share_id=r.share_id
          AND s.subject_id=$4 AND s.tree_id=$5
          AND (($2='moment' AND r.moment_id=$3) OR ($2='share' AND r.moment_id IS NULL))))
    ) ORDER BY a.id DESC LIMIT 1`, [productId, targetType, targetId, subjectId, treeId, actorSubjectId]);
  const row = rows[0];
  return row ? { id: String(row.id), action: row.action, actorSubjectId: row.actor_subject_id, changedAt: row.changed_at } : null;
}
