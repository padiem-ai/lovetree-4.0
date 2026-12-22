// #3063 이야기책 사본 저장소의 메모리 대역(server/db/v5-story-books-postgres.js 와 같은 계약).
export function createMemoryV5StoryBooksRepo({ now = () => new Date() } = {}) {
  const books = new Map();
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const idOf = (productId, bookId) => productId + '\0' + bookId;
  const pub = row => ({
    bookId: row.bookId, subjectId: row.subjectId, treeId: row.treeId,
    book: copy(row.book), createdAt: row.createdAt, hiddenAt: row.hiddenAt || null
  });
  return {
    async insert({ productId, bookId, subjectId, treeId, book }) {
      const key = idOf(productId, bookId);
      if (books.has(key)) return { created: false, missing: false, row: pub(books.get(key)) };
      const row = { productId, bookId, subjectId, treeId, book: copy(book), createdAt: new Date(now()).toISOString() };
      books.set(key, row);
      return { created: true, missing: false, row: pub(row) };
    },
    async find({ productId, bookId }) {
      const row = books.get(idOf(productId, bookId));
      return row ? pub(row) : null;
    },
    async listByOwner({ productId, subjectId, limit = 30 }) {
      const rows = [...books.values()]
        .filter(row => row.productId === productId && row.subjectId === subjectId)
        .sort((a, b) => (a.createdAt === b.createdAt ? (a.bookId < b.bookId ? 1 : -1) : (a.createdAt < b.createdAt ? 1 : -1)))
        .slice(0, limit)
        .map(pub);
      return { missing: false, rows };
    },
    async countByOwner({ productId, subjectId }) {
      let n = 0;
      for (const row of books.values()) if (row.productId === productId && row.subjectId === subjectId) n += 1;
      return { missing: false, n };
    },
    async setHidden({ productId, bookId, hidden, at }) {
      const row = books.get(idOf(productId, bookId));
      if (!row) return { missing: false, found: false, hidden: false, hiddenAt: null };
      row.hiddenAt = hidden ? (row.hiddenAt || at || new Date(now()).toISOString()) : null;
      return { missing: false, found: true, hidden: !!row.hiddenAt, hiddenAt: row.hiddenAt };
    },
    async remove({ productId, bookId, subjectId }) {
      const key = idOf(productId, bookId);
      const row = books.get(key);
      if (!row || row.subjectId !== subjectId) return { missing: false, removed: false };
      books.delete(key);
      return { missing: false, removed: true };
    }
  };
}
