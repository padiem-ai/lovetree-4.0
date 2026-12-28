// #3376 공연 요청 저장소의 메모리 대역(server/db/v5-show-asks-postgres.js 와 같은 계약).
export function createMemoryV5ShowAsksRepo({ missing = false, now = () => new Date(), hasWorkspace = () => true } = {}) {
  let rows = [];
  const at = () => new Date(now()).toISOString(), copy = list => list.map(({ productId: _p, ...row }) => row);
  return {
    async mine({ productId, subjectId, limit }) { return missing ? { missing } : { missing, rows: copy(rows.filter(row => row.productId === productId && row.subjectId === subjectId).reverse().slice(0, limit)) }; },
    async add({ productId, id, subjectId, kind, what, perDay, most }) {
      if (missing) return { missing };
      if (!hasWorkspace(subjectId)) return { missing, noWorkspace: true };
      const own = rows.filter(row => row.productId === productId && row.subjectId === subjectId), old = own.find(row => row.kind === kind && row.what === what);
      if (old) return { missing, row: copy([old])[0] };
      if (own.length >= most || own.filter(row => Date.parse(row.createdAt) > Date.parse(at()) - 86_400_000).length >= perDay) return { missing, full: true };
      rows.push({ productId, id, subjectId, kind, what, state: 'wait', createdAt: at() });
      return { missing, row: copy(rows.slice(-1))[0] };
    },
    async remove({ productId, subjectId, id }) { const n = rows.length; rows = rows.filter(row => !(row.productId === productId && row.subjectId === subjectId && row.id === id)); return { missing, removed: rows.length < n }; },
    async all({ productId, state, limit }) { return missing ? { missing } : { missing, rows: copy(rows.filter(row => row.productId === productId && row.state === state).reverse().slice(0, limit)) }; },
    async judge({ productId, id, state }) { const row = rows.find(item => item.productId === productId && item.id === id); if (row) row.state = state; return { missing, found: !!row }; }
  };
}
