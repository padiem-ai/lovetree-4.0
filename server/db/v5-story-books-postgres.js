// #3063 이야기책 사본 저장소(표 lovetree_v5_story_books).
// 5 전용 표다. 4.1 은 읽지 않는다. 표가 아직 없으면 읽기는 빈 결과, 쓰기는 missing 이다.
export const V5_STORY_BOOKS_TABLE = 'lovetree_v5_story_books';

const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missing = error => error?.code === '42P01' && String(error.message || '').includes(V5_STORY_BOOKS_TABLE);
const bookOf = value => {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value || '{}'); } catch { return {}; }
};

function rowOf(row) {
  return {
    bookId: row.book_id,
    subjectId: row.subject_id,
    treeId: row.tree_id,
    book: bookOf(row.book),
    createdAt: iso(row.created_at)
  };
}

export function createV5StoryBooksRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async insert({ productId, bookId, subjectId, treeId, book }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_STORY_BOOKS_TABLE} (product_id, book_id, subject_id, tree_id, book)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (product_id, book_id) DO NOTHING
           RETURNING book_id, subject_id, tree_id, book, created_at`,
          [productId, bookId, subjectId, treeId, JSON.stringify(book)]
        );
        return { created: !!rows[0], missing: false, row: rows[0] ? rowOf(rows[0]) : null };
      } catch (error) {
        if (missing(error)) return { created: false, missing: true, row: null };
        throw error;
      }
    },
    async find({ productId, bookId }) {
      try {
        const { rows } = await pool.query(
          `SELECT book_id, subject_id, tree_id, book, created_at
             FROM ${V5_STORY_BOOKS_TABLE} WHERE product_id = $1 AND book_id = $2`,
          [productId, bookId]
        );
        return rows[0] ? rowOf(rows[0]) : null;
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    async listByOwner({ productId, subjectId, limit = 30 }) {
      try {
        const { rows } = await pool.query(
          `SELECT book_id, subject_id, tree_id, book, created_at
             FROM ${V5_STORY_BOOKS_TABLE}
            WHERE product_id = $1 AND subject_id = $2
            ORDER BY created_at DESC, book_id DESC
            LIMIT $3`,
          [productId, subjectId, limit]
        );
        return { missing: false, rows: rows.map(rowOf) };
      } catch (error) {
        if (missing(error)) return { missing: true, rows: [] };
        throw error;
      }
    },
    async countByOwner({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT count(*)::int AS n FROM ${V5_STORY_BOOKS_TABLE} WHERE product_id = $1 AND subject_id = $2`,
          [productId, subjectId]
        );
        return { missing: false, n: Number(rows[0]?.n) || 0 };
      } catch (error) {
        if (missing(error)) return { missing: true, n: 0 };
        throw error;
      }
    },
    async remove({ productId, bookId, subjectId }) {
      try {
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_STORY_BOOKS_TABLE} WHERE product_id = $1 AND book_id = $2 AND subject_id = $3`,
          [productId, bookId, subjectId]
        );
        return { missing: false, removed: (rowCount || 0) > 0 };
      } catch (error) {
        if (missing(error)) return { missing: true, removed: false };
        throw error;
      }
    }
  };
}
