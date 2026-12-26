// #3213 체험 기록 표의 메모리 대역(server/db/v5-keeps-postgres.js 와 같은 계약).
export function createMemoryV5KeepsRepo({ now = () => new Date(), missing = false } = {}) {
  const rows = new Map();
  const keyOf = (productId, subjectId) => productId + '\0' + subjectId;
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const out = row => row ? { subjectId: row.subjectId, rev: row.rev, data: copy(row.data), updatedAt: row.updatedAt } : null;
  return {
    async read({ productId, subjectId }) {
      if (missing) return { missing: true, subjectId, rev: 0, data: {}, updatedAt: null };
      const row = rows.get(keyOf(productId, subjectId));
      return row ? { missing: false, ...out(row) } : { missing: false, subjectId, rev: 0, data: {}, updatedAt: null };
    },
    async save({ productId, subjectId, expectedRev, data }) {
      if (missing) return { missing: true, conflict: false, subjectId, rev: 0, data: {}, updatedAt: null };
      const k = keyOf(productId, subjectId), row = rows.get(k), current = row?.rev || 0;
      if (current !== expectedRev) {
        return { missing: false, conflict: true, subjectId, rev: current, data: row ? copy(row.data) : {}, updatedAt: row?.updatedAt || null };
      }
      const next = { productId, subjectId, rev: current + 1, data: copy(data), updatedAt: new Date(now()).toISOString() };
      rows.set(k, next);
      return { missing: false, conflict: false, ...out(next) };
    }
  };
}
