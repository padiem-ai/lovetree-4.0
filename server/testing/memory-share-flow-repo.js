// #3135 메모리 합계. 사람별 줄은 없다.
const keyOf = row => [row.day, row.surface, row.step, row.audience, row.shareId || ''].join('\0');

export function createMemoryShareFlowRepo() {
  const rows = new Map();
  function list() {
    return [...rows.entries()].map(([key, count]) => {
      const [day, surface, step, audience, shareId] = key.split('\0');
      return { day, surface, step, audience, shareId, count };
    });
  }
  return {
    async add(row) {
      const key = keyOf(row);
      rows.set(key, (rows.get(key) || 0) + 1);
      return true;
    },
    async totals({ since, until }) {
      const sums = new Map();
      for (const row of list()) {
        if (row.day < since || row.day > until) continue;
        const key = row.surface + '\0' + row.step;
        sums.set(key, (sums.get(key) || 0) + row.count);
      }
      return [...sums.entries()].map(([key, count]) => {
        const [surface, step] = key.split('\0');
        return { surface, step, count };
      });
    },
    async topOpens({ since, until, limit = 10 }) {
      const sums = new Map();
      for (const row of list()) {
        if (row.day < since || row.day > until || row.step !== 'open' || !row.shareId) continue;
        sums.set(row.shareId, (sums.get(row.shareId) || 0) + row.count);
      }
      return [...sums.entries()]
        .map(([shareId, count]) => ({ shareId, count }))
        .sort((a, b) => b.count - a.count || a.shareId.localeCompare(b.shareId))
        .slice(0, limit);
    },
    async fold(shareIds) {
      const drop = new Set(shareIds);
      const moved = [];
      for (const row of list()) {
        if (!drop.has(row.shareId)) continue;
        moved.push(row);
        rows.delete(keyOf(row));
      }
      for (const row of moved) {
        const key = keyOf({ ...row, shareId: '' });
        rows.set(key, (rows.get(key) || 0) + row.count);
      }
      return moved.length;
    },
    async rowsFor() { return list().sort((a, b) => keyOf(a).localeCompare(keyOf(b))); }
  };
}
