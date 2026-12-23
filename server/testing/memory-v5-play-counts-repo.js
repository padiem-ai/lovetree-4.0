// #3000 묶음 E: 러브트리 5 놀이 수 저장소의 메모리 대역(server/db/v5-play-counts-postgres.js 와 같은 계약).
export function createMemoryV5PlayCountsRepo({ now = () => new Date() } = {}) {
  const rows = [];
  const keyOf = ({ productId, gameId, day, subjectId }) => [productId, gameId, day, subjectId].join('\0');
  return {
    async record({ productId, gameId, subjectId, day, shareId = '' }) {
      const key = keyOf({ productId, gameId, day, subjectId });
      if (rows.some(row => row.key === key)) return { missing: false, created: false, duplicate: true };
      rows.push({ key, productId, gameId, subjectId, day, shareId: shareId || '', createdAt: new Date(now()).toISOString() });
      return { missing: false, created: true, duplicate: false };
    },
    async packPlayers({ productId, packs }) {
      const seen = new Set();
      return rows.filter(row => row.productId === productId && packs.includes(row.gameId)).map(row => ({ pack: row.gameId, subjectId: row.subjectId }))
        .filter(row => { const key = row.pack + '\0' + row.subjectId; if (seen.has(key)) return false; seen.add(key); return true; });
    },
    async counts({ productId, gameId = null, day }) {
      const totals = new Map();
      for (const row of rows) {
        if (row.productId !== productId || (gameId !== null && row.gameId !== gameId)) continue;
        const entry = totals.get(row.gameId) || { game: row.gameId, total: 0, today: 0 };
        entry.total += 1;
        if (row.day === day) entry.today += 1;
        totals.set(row.gameId, entry);
      }
      return [...totals.values()].sort((a, b) => b.total - a.total || a.game.localeCompare(b.game));
    },
    // 시험용: 전체 줄 복사본.
    all: () => rows.map(row => ({ productId: row.productId, gameId: row.gameId, subjectId: row.subjectId, day: row.day, shareId: row.shareId, createdAt: row.createdAt }))
  };
}
