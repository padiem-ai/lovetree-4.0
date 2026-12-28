// #3376 내 춤 저장소의 메모리 대역(server/db/v5-dances-postgres.js 와 같은 계약).
export function createMemoryV5DancesRepo({ missing = false, now = () => new Date(), hasWorkspace = () => true } = {}) {
  let rows = [];
  const at = () => new Date(now()).toISOString(), here = (row, q) => row.productId === q.productId && row.id === q.id;
  const view = row => { if (!row) return null; const { pack: _pack, digest: _digest, ...rest } = row; return { ...rest, text: row.open ? row.name : '' }; };
  const own = (productId, subjectId) => rows.filter(row => row.productId === productId && row.subjectId === subjectId);
  return {
    async mine({ productId, subjectId, limit }) { return missing ? { missing } : { missing, rows: own(productId, subjectId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit).map(view) }; },
    async find(q) { return missing ? null : view(rows.find(row => here(row, q))); },
    async pack(q) { return rows.find(row => here(row, q))?.pack || null; },
    async add({ most, mostBytes, ...row }) {
      if (missing) return { missing };
      if (!hasWorkspace(row.subjectId)) return { missing, noWorkspace: true };
      const mine = own(row.productId, row.subjectId), old = mine.find(item => item.digest === row.digest);
      if (old?.hiddenAt) return { missing, hidden: true };
      if (old) { Object.assign(old, { name: row.name, open: row.open, updatedAt: at() }); return { missing, row: view(old) }; }
      if (mine.length >= most || mine.reduce((sum, item) => sum + item.bytes, row.pack.length) > mostBytes) return { missing, full: true };
      rows.push({ ...row, bytes: row.pack.length, createdAt: at(), updatedAt: at(), hiddenAt: null });
      return { missing, row: view(rows.at(-1)) };
    },
    async change({ subjectId, name = null, open = null, ...q }) {
      if (missing) return { missing };
      const row = rows.find(item => here(item, q) && item.subjectId === subjectId);
      if (!row) return { missing, gone: true };
      if (row.hiddenAt) return { missing, hidden: true };
      Object.assign(row, { name: name ?? row.name, open: open ?? row.open, updatedAt: at() });
      return { missing, row: view(row) };
    },
    async remove({ subjectId, ...q }) { const n = rows.length; rows = rows.filter(row => !(here(row, q) && row.subjectId === subjectId)); return { missing, removed: rows.length < n }; },
    async setHidden({ hidden, at: when, text = null, ...q }) {
      const row = rows.find(item => here(item, q)), changed = !!row && !!row.hiddenAt !== (hidden === true) && (text === null || (row.open && row.name === text));
      if (changed) row.hiddenAt = hidden ? when : null;
      return { missing, changed };
    }
  };
}
