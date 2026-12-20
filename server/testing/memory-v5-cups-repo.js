// #3021 6번(취향 월드컵 작품): 월드컵·참여 기록 저장소의 메모리 대역(server/db/v5-cups-postgres.js 와 같은 계약).
export function createMemoryV5CupsRepo({ now = () => new Date() } = {}) {
  const cups = new Map();    // key: productId\0cupId
  const plays = new Map();   // key: productId\0cupId\0subjectId
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const cupKey = (productId, cupId) => productId + '\0' + cupId;
  const playKey = (productId, cupId, subjectId) => [productId, cupId, subjectId].join('\0');
  const publicCup = row => ({
    cupId: row.cupId, subjectId: row.subjectId, title: row.title, topic: row.topic || '',
    field: row.field || 'all', candidates: copy(row.candidates) || [],
    visibility: row.visibility || 'private', recommended: row.recommended === true,
    createdAt: row.createdAt, updatedAt: row.updatedAt
  });
  const sorted = list => [...list].sort((a, b) => (a.createdAt === b.createdAt ? (a.cupId < b.cupId ? 1 : -1) : (a.createdAt < b.createdAt ? 1 : -1)));
  return {
    async create({ productId, cup }) {
      const key = cupKey(productId, cup.cupId);
      if (cups.has(key)) return { created: false, missing: false, cup: publicCup(cups.get(key)) };
      const stamp = new Date(now()).toISOString();
      const row = { ...copy(cup), productId, createdAt: stamp, updatedAt: stamp };
      cups.set(key, row);
      return { created: true, missing: false, cup: publicCup(row) };
    },
    async find({ productId, cupId }) {
      const row = cups.get(cupKey(productId, cupId));
      return row ? publicCup(row) : null;
    },
    async update({ productId, cupId, patch }) {
      const row = cups.get(cupKey(productId, cupId));
      if (!row) return { missing: false, cup: null };
      Object.assign(row, copy(patch), { updatedAt: new Date(now()).toISOString() });
      return { missing: false, cup: publicCup(row) };
    },
    async remove({ productId, cupId }) {
      const key = cupKey(productId, cupId);
      if (!cups.has(key)) return { removed: false };
      cups.delete(key);
      for (const k of [...plays.keys()]) if (k.startsWith(productId + '\0' + cupId + '\0')) plays.delete(k);
      return { removed: true };
    },
    // 공개 후보: visibility 로 거른 최신순(서비스가 4.x 공개 규칙으로 한 번 더 거른다).
    async listByVisibility({ productId, visibility, limit = 30 }) {
      return sorted([...cups.values()].filter(row => row.productId === productId && row.visibility === visibility)).slice(0, limit).map(publicCup);
    },
    async listByOwner({ productId, subjectId, limit = 100 }) {
      return sorted([...cups.values()].filter(row => row.productId === productId && row.subjectId === subjectId)).slice(0, limit).map(publicCup);
    },
    async countByOwner({ productId, subjectId }) {
      let n = 0;
      for (const row of cups.values()) if (row.productId === productId && row.subjectId === subjectId) n += 1;
      return n;
    },
    async savePlay({ productId, cupId, subjectId, winner, path }) {
      const key = playKey(productId, cupId, subjectId);
      const had = plays.has(key);
      const stamp = new Date(now()).toISOString();
      plays.set(key, {
        productId, cupId, subjectId, winner,
        path: Array.isArray(path) ? copy(path) : [],
        createdAt: had ? plays.get(key).createdAt : stamp, updatedAt: stamp
      });
      return { missing: false, created: true };
    },
    async playCounts({ productId, cupIds }) {
      const wanted = new Set(cupIds), out = new Map(cupIds.map(id => [id, 0]));
      for (const row of plays.values()) if (row.productId === productId && wanted.has(row.cupId)) out.set(row.cupId, (out.get(row.cupId) || 0) + 1);
      return out;
    },
    all: () => ({ cups: [...cups.values()].map(publicCup), plays: [...plays.values()].map(copy) })
  };
}
