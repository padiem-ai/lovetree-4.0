const iso = value => (value instanceof Date ? value.toISOString() : value ? String(value) : null);
// DATE 칸(journal_date)은 DB의 'YYYY-MM-DD'를 그대로 내린다(#671 후속). node-postgres는 DATE를
// "현지 시각 자정" Date로 파싱하고, 여기서 toISOString()으로 바꾸면 한국 시각(+09:00)에서 하루가
// 밀렸다 — DB journal_date 2026-11-14가 화면에서 11-13으로 보였다. 현지 날짜를 읽어 되돌린다.
const dateText = value => {
  if (!value) return null;
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
};
const feedbackRow = value => value && ({
  id: Number(value.id),
  subjectId: value.subject_id || null,
  kind: value.kind || 'opinion',
  category: value.category,
  title: value.title || null,
  body: value.body,
  score: value.score === null || value.score === undefined ? null : Number(value.score),
  journalDate: dateText(value.journal_date),
  context: value.context && typeof value.context === 'object' ? value.context : {},
  status: value.status,
  memo: value.memo || null,
  issueNumber: value.issue_number || null,
  authorName: value.author_name || null,
  // #611 3번: 운영센터에서는 AI 고객임을 이름 앞에 알린다. 역할 한 칸만 읽는다.
  authorRole: value.author_role || null,
  replyCount: value.reply_count === undefined ? undefined : Number(value.reply_count || 0),
  createdAt: iso(value.created_at),
  updatedAt: iso(value.updated_at)
});
const replyRow = value => value && ({
  id: Number(value.id),
  postId: Number(value.post_id),
  authorType: value.author_type,
  authorSubjectId: value.author_subject_id || null,
  ...(value.ops_reply_id ? {opsReplyId:value.ops_reply_id,authorName:'운영센터'} : {}),
  body: value.body,
  // #678 후속: 고객 덧붙임 고치기·지우기(커뮤니티 댓글과 같은 방식). migration 전 기존 배포에서도
  // 읽기가 깨지지 않게 칸이 없으면 기본값('visible'·null)으로 채운다.
  status: value.status || 'visible',
  createdAt: iso(value.created_at),
  editedAt: iso(value.edited_at)
});

export function createFeedbackRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');
  return {
    // #1190: 같은 연결로 저장과 보낼 줄 넣기를 한 트랜잭션에 담는다.
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },

    async create({ productId, subjectId = null, kind = 'opinion', category, title = null, body, score = null, context = {}, journalDate = null }, client) {
      const { rows } = await (client || pool).query(
        `INSERT INTO lovetree_feedback (product_id, subject_id, kind, category, title, body, score, journal_date, context)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         RETURNING *`,
        [productId, subjectId, kind, category, title, body, score, journalDate, JSON.stringify(context || {})]
      );
      return feedbackRow(rows[0]);
    },

    async list({ productId, kind = '', status = '', category = '', before = null, limit = 100 }) {
      const where = ['f.product_id = $1'];
      const params = [productId];
      if (kind) { params.push(kind); where.push(`f.kind = $${params.length}`); }
      if (status) { params.push(status); where.push(`f.status = $${params.length}`); }
      if (category) { params.push(category); where.push(`f.category = $${params.length}`); }
      // #1917 46: 이어서 읽기 자리(작성 시각·글 번호)보다 뒤(더 오래된) 글만. 시각은 밀리초로 맞춰 비교한다.
      if (before) { params.push(before.createdAt, before.id); where.push('(date_trunc(' + "'milliseconds'" + ', f.created_at), f.id) < ($' + (params.length - 1) + '::timestamptz, $' + params.length + '::bigint)'); }
      const size = Math.max(1, Math.min(500, Number(limit) || 100));
      params.push(size);
      const { rows } = await pool.query(
        `SELECT f.*,
          (SELECT count(*)::int FROM lovetree_feedback_replies r WHERE r.product_id = f.product_id AND r.post_id = f.id) AS reply_count,
          (SELECT p.name FROM lovetree_ai_personas p WHERE p.product_id = f.product_id AND p.subject_id = f.subject_id) AS author_name,
          (SELECT r.role FROM lovetree_product_roles r WHERE r.product_id = f.product_id AND r.subject_id = f.subject_id) AS author_role
         FROM lovetree_feedback f
         WHERE ${where.join(' AND ')}
         ORDER BY date_trunc('milliseconds', f.created_at) DESC, f.id DESC LIMIT $${params.length}`,
        params
      );
      return rows.map(feedbackRow);
    },

    async listBySubject({ productId, subjectId, kind = '' }) {
      const params = [productId, subjectId];
      let sql = `SELECT f.*,
          (SELECT count(*)::int FROM lovetree_feedback_replies r WHERE r.product_id = f.product_id AND r.post_id = f.id) AS reply_count
         FROM lovetree_feedback f WHERE f.product_id = $1 AND f.subject_id = $2`;
      if (kind) { params.push(kind); sql += ` AND f.kind = $${params.length}`; }
      sql += ' ORDER BY f.created_at DESC, f.id DESC LIMIT 200';
      const { rows } = await pool.query(sql, params);
      return rows.map(feedbackRow);
    },

    // #1917 46: 일지 목록 쪽 나눔. 운영 날짜(없으면 만든 날의 한국 날짜)·만든 시각·글 번호 순으로 읽고, 자리(before) 뒤의 일지만 가져온다.
    async listJournals({ productId, before = null, limit = 100 }) {
      const size = Math.max(1, Math.min(500, Number(limit) || 100));
      const day = "COALESCE(f.journal_date, (f.created_at AT TIME ZONE 'Asia/Seoul')::date)";
      const params = [productId];
      let keyset = '';
      if (before) {
        params.push(before.day, before.createdAt, before.id);
        keyset = ` AND (${day}, date_trunc('milliseconds', f.created_at), f.id) < ($${params.length - 2}::date, $${params.length - 1}::timestamptz, $${params.length}::bigint)`;
      }
      params.push(size);
      const { rows } = await pool.query(
        `SELECT f.*,
          (SELECT count(*)::int FROM lovetree_feedback_replies r WHERE r.product_id = f.product_id AND r.post_id = f.id) AS reply_count,
          (SELECT p.name FROM lovetree_ai_personas p WHERE p.product_id = f.product_id AND p.subject_id = f.subject_id) AS author_name,
          (SELECT r.role FROM lovetree_product_roles r WHERE r.product_id = f.product_id AND r.subject_id = f.subject_id) AS author_role
         FROM lovetree_feedback f
         WHERE f.product_id = $1 AND f.kind = 'journal'${keyset}
         ORDER BY ${day} DESC, date_trunc('milliseconds', f.created_at) DESC, f.id DESC
         LIMIT $${params.length}`,
        params
      );
      return rows.map(feedbackRow);
    },

    async get({ productId, id }, client) {
      const numeric = Number(id);
      if (!Number.isSafeInteger(numeric) || numeric <= 0) return null;
      const { rows } = await (client || pool).query(
        `SELECT f.*,
          (SELECT count(*)::int FROM lovetree_feedback_replies r WHERE r.product_id = f.product_id AND r.post_id = f.id) AS reply_count,
          (SELECT p.name FROM lovetree_ai_personas p WHERE p.product_id = f.product_id AND p.subject_id = f.subject_id) AS author_name,
          (SELECT r.role FROM lovetree_product_roles r WHERE r.product_id = f.product_id AND r.subject_id = f.subject_id) AS author_role
         FROM lovetree_feedback f WHERE f.product_id = $1 AND f.id = $2${client ? ' FOR UPDATE OF f' : ''}`,
        [productId, numeric]
      );
      return rows[0] ? feedbackRow(rows[0]) : null;
    },

    async todayJournal({ productId, subjectId }) {
      const { rows } = await pool.query(
        `SELECT * FROM lovetree_feedback
          WHERE product_id = $1 AND subject_id = $2 AND kind = 'journal'
            AND journal_date = (now() AT TIME ZONE 'Asia/Seoul')::date
          ORDER BY id DESC LIMIT 1`,
        [productId, subjectId]
      );
      return feedbackRow(rows[0]);
    },

    async update({ productId, id, status, memo, issueNumber, title, body, score }, client) {
      const numeric = Number(id);
      if (!Number.isSafeInteger(numeric) || numeric <= 0) return null;
      const { rows } = await (client || pool).query(
        `UPDATE lovetree_feedback
            SET status = COALESCE($3, status),
                memo = COALESCE($4, memo),
                issue_number = COALESCE($5, issue_number),
                title = COALESCE($6, title),
                body = COALESCE($7, body),
                score = COALESCE($8, score),
                updated_at = now()
          WHERE product_id = $1 AND id = $2
          RETURNING *`,
        [productId, numeric, status ?? null, memo ?? null, issueNumber ?? null, title ?? null, body ?? null, score ?? null]
      );
      return rows[0] ? feedbackRow(rows[0]) : null;
    },

    async relinkAuthor({ productId, id, expectedSubjectId, toSubjectId }) {
      const numeric = Number(id);
      if (!Number.isSafeInteger(numeric) || numeric <= 0) return null;
      if (typeof toSubjectId !== 'string' || !toSubjectId) return null;
      const { rows } = await pool.query(
        `UPDATE lovetree_feedback
            SET subject_id = $3, updated_at = now()
          WHERE product_id = $1 AND id = $2 AND subject_id IS NOT DISTINCT FROM $4
          RETURNING *`,
        [productId, numeric, toSubjectId, expectedSubjectId ?? null]
      );
      return rows[0] ? feedbackRow(rows[0]) : null;
    },

    async claimIngestEvent({productId,eventKey},client) {
      const {rowCount}=await client.query(
        `INSERT INTO lovetree_feedback_ingest_events (product_id,event_key) VALUES ($1,$2)
         ON CONFLICT (product_id,event_key) DO NOTHING`,[productId,eventKey]);
      return rowCount===1;
    },

    async addReply({ productId, postId, authorType, authorSubjectId = null, body, opsReplyId = null, createdAt = null }, client) {
      const { rows } = await (client || pool).query(
        `INSERT INTO lovetree_feedback_replies (product_id, post_id, author_type, author_subject_id, body, ops_reply_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz,now())) RETURNING *`,
        [productId, Number(postId), authorType, authorSubjectId, body, opsReplyId, createdAt]
      );
      return replyRow(rows[0]);
    },

    async listReplies({ productId, postId }) {
      const { rows } = await pool.query(
        `SELECT * FROM lovetree_feedback_replies WHERE product_id = $1 AND post_id = $2 ORDER BY created_at ASC, id ASC`,
        [productId, Number(postId)]
      );
      return rows.map(replyRow);
    },

    async getReply({ productId, replyId }) {
      const numeric = Number(replyId);
      if (!Number.isSafeInteger(numeric) || numeric <= 0) return null;
      const { rows } = await pool.query(
        `SELECT * FROM lovetree_feedback_replies WHERE product_id = $1 AND id = $2`,
        [productId, numeric]
      );
      return rows[0] ? replyRow(rows[0]) : null;
    },

    // 고객이 자기 덧붙임을 고친다(커뮤니티 댓글 updateComment와 같은 방식 — visible이고 본인 것만).
    async updateReply({ productId, replyId, subjectId, body }) {
      const numeric = Number(replyId);
      if (!Number.isSafeInteger(numeric) || numeric <= 0) return null;
      const { rows } = await pool.query(
        `UPDATE lovetree_feedback_replies
            SET body = $4, edited_at = now()
          WHERE product_id = $1 AND id = $2 AND status = 'visible' AND author_subject_id = $3
          RETURNING *`,
        [productId, numeric, subjectId, body]
      );
      return rows[0] ? replyRow(rows[0]) : null;
    },

    // 고친 시각과 지운 표시를 남기는 지우기(댓글 deleteComment와 같은 방식 — status='deleted', 행은 남는다).
    async deleteReply({ productId, replyId, subjectId }) {
      const numeric = Number(replyId);
      if (!Number.isSafeInteger(numeric) || numeric <= 0) return null;
      const { rows } = await pool.query(
        `UPDATE lovetree_feedback_replies
            SET status = 'deleted', edited_at = now()
          WHERE product_id = $1 AND id = $2 AND status = 'visible' AND author_subject_id = $3
          RETURNING *`,
        [productId, numeric, subjectId]
      );
      return rows[0] ? replyRow(rows[0]) : null;
    },

    async getPersona({ productId, subjectId }) {
      const { rows } = await pool.query(
        'SELECT * FROM lovetree_ai_personas WHERE product_id = $1 AND subject_id = $2',
        [productId, subjectId]
      );
      if (!rows[0]) return null;
      return { productId, subjectId, name: rows[0].name, intro: rows[0].intro && typeof rows[0].intro === 'object' ? rows[0].intro : {}, updatedAt: iso(rows[0].updated_at) };
    },

    async upsertPersona({ productId, subjectId, name, intro = {} }) {
      const { rows } = await pool.query(
        `INSERT INTO lovetree_ai_personas (product_id, subject_id, name, intro, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, now())
         ON CONFLICT (product_id, subject_id) DO UPDATE SET name = EXCLUDED.name, intro = EXCLUDED.intro, updated_at = now()
         RETURNING *`,
        [productId, subjectId, name, JSON.stringify(intro || {})]
      );
      return { productId, subjectId, name: rows[0].name, intro: rows[0].intro && typeof rows[0].intro === 'object' ? rows[0].intro : {}, updatedAt: iso(rows[0].updated_at) };
    }
  };
}
