// #3376 고른 것 저장소의 메모리 대역(server/db/v5-picks-postgres.js 와 같은 계약).
export function createMemoryV5PicksRepo({ missing = false, hasWorkspace = () => true } = {}) {
  let rows = [];
  const own = (row, q) => row.productId === q.productId && row.subjectId === q.subjectId && row.kind === q.kind;
  return {
    async mine(q) { return missing ? { missing } : { missing, items: rows.filter(row => own(row, q)).map(row => row.item).reverse() }; },
    async counts({ productId, kind, items }) {
      if (missing) return { missing };
      const counts = new Map();
      for (const row of rows) if (row.productId === productId && row.kind === kind && items.includes(row.item)) counts.set(row.item, (counts.get(row.item) || 0) + 1);
      return { missing, counts };
    },
    async add({ productId, subjectId, kind, item, most, only = false }) {
      if (missing) return { missing };
      if (!hasWorkspace(subjectId)) return { missing, noWorkspace: true };
      const q = { productId, subjectId, kind };
      if (only) rows = rows.filter(row => !own(row, q) || row.item === item);
      const mine = rows.filter(row => own(row, q));
      if (mine.some(row => row.item === item)) return { missing };
      if (!only && mine.length >= most) return { missing, full: true };
      rows.push({ ...q, item });
      return { missing };
    },
    async drop({ item = null, ...q }) { rows = rows.filter(row => !own(row, q) || (item !== null && row.item !== item)); return { missing }; }
  };
}
