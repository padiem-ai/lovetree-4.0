// #3021: 러브트리 5 발견 게시물·반응 저장소의 메모리 대역(server/db/v5-discoveries-postgres.js 와 같은 계약).
export function createMemoryV5DiscoveriesRepo({ now = () => new Date() } = {}) {
  const rows = new Map(), reactions = new Map();   // key: productId\0discoveryId ; reactions key: product\0discovery\0subject\0kind
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const idOf = (productId, discoveryId) => productId + '\0' + discoveryId;
  const rKey = (productId, discoveryId, subjectId, kind) => [productId, discoveryId, subjectId, kind].join('\0');
  const publicRow = row => ({
    discoveryId: row.discoveryId, subjectId: row.subjectId, source: row.source, treeId: row.treeId, momentId: row.momentId,
    videoId: row.videoId, start: row.start, end: row.end, title: row.title, subjectName: row.subjectName,
    subjectType: row.subjectType, reason: row.reason, visibility: row.visibility, targetCountry: row.targetCountry || '',
    createdAt: row.createdAt, updatedAt: row.updatedAt
  });
  const sorted = list => [...list].sort((a, b) => (a.createdAt === b.createdAt ? (a.discoveryId < b.discoveryId ? 1 : -1) : (a.createdAt < b.createdAt ? 1 : -1)));
  // #3043: 실제 표의 구간 칸(start_sec·end_sec)은 integer 다 — 소수를 넣으면 PostgreSQL 이 22P02 로 거절한다. 대역도 같은 규칙을 지킨다.
  const wholeSeconds = value => {
    const n = Number(value ?? 0);
    if (!Number.isInteger(n)) { const error = new Error('invalid input syntax for type integer: "' + value + '"'); error.code = '22P02'; throw error; }
    return n;
  };
  return {
    async create({ productId, discovery }) {
      const key = idOf(productId, discovery.discoveryId);
      if (rows.has(key)) return { created: false, missing: false, discovery: publicRow(rows.get(key)) };
      wholeSeconds(discovery.start); wholeSeconds(discovery.end);
      const stamp = new Date(now()).toISOString();
      const row = { ...copy(discovery), productId, createdAt: stamp, updatedAt: stamp };
      rows.set(key, row);
      return { created: true, missing: false, discovery: publicRow(row) };
    },
    async find({ productId, discoveryId }) {
      const row = rows.get(idOf(productId, discoveryId));
      return row ? publicRow(row) : null;
    },
    async update({ productId, discoveryId, patch }) {
      const row = rows.get(idOf(productId, discoveryId));
      if (!row) return { missing: false, discovery: null };
      wholeSeconds(patch.start); wholeSeconds(patch.end);
      Object.assign(row, copy(patch), { updatedAt: new Date(now()).toISOString() });
      return { missing: false, discovery: publicRow(row) };
    },
    async remove({ productId, discoveryId }) {
      const key = idOf(productId, discoveryId);
      if (!rows.has(key)) return { removed: false };
      rows.delete(key);
      for (const k of [...reactions.keys()]) if (k.startsWith(productId + '\0' + discoveryId + '\0')) reactions.delete(k);
      return { removed: true };
    },
    // 공개 후보: visibility 로 거른 최신순(서비스가 4.x 공개 규칙으로 한 번 더 거른다).
    async listByVisibility({ productId, visibility, limit = 30 }) {
      return sorted([...rows.values()].filter(row => row.productId === productId && row.visibility === visibility)).slice(0, limit).map(publicRow);
    },
    // 내 목록: 올린 사람의 것 전부(비공개 포함) 최신순.
    async listByOwner({ productId, subjectId, limit = 100 }) {
      return sorted([...rows.values()].filter(row => row.productId === productId && row.subjectId === subjectId)).slice(0, limit).map(publicRow);
    },
    async countByOwner({ productId, subjectId }) {
      let n = 0;
      for (const row of rows.values()) if (row.productId === productId && row.subjectId === subjectId) n += 1;
      return n;
    },
    // 반응 한 사람 한 번. 다시 넣으면 시점(sec)과 나라를 그 값으로 맞춘다(나라 동의를 끄면 빈칸이 된다).
    async addReaction({ productId, discoveryId, subjectId, kind, sec = null, country = '' }) {
      const key = rKey(productId, discoveryId, subjectId, kind);
      const had = reactions.has(key);
      const before = had ? reactions.get(key) : null;
      reactions.set(key, {
        productId, discoveryId, subjectId, kind,
        sec: sec === null || sec === undefined ? null : sec,
        country: country || '',
        createdAt: before?.createdAt || new Date(now()).toISOString()
      });
      return { created: !had };
    },
    // 지도용 집계: 공개 게시물의 대상 나라만(서비스가 올린 사람 공개 규칙을 한 번 더 거른다).
    async countryRows({ productId, limit = 1000 }) {
      return sorted([...rows.values()].filter(row => row.productId === productId && row.visibility === 'public'))
        .slice(0, limit).map(row => ({ subjectId: row.subjectId, targetCountry: row.targetCountry || '' }));
    },
    async removeReaction({ productId, discoveryId, subjectId, kind }) {
      return { removed: reactions.delete(rKey(productId, discoveryId, subjectId, kind)) };
    },
    // 게시물별 반응 수 — 실제로 남은 줄만 센다(지어낸 수 없음).
    async reactionCounts({ productId, discoveryIds }) {
      const wanted = new Set(discoveryIds), out = new Map();
      for (const d of discoveryIds) out.set(d, { fell: 0, saved: 0 });
      for (const row of reactions.values()) {
        if (row.productId !== productId || !wanted.has(row.discoveryId)) continue;
        const slot = out.get(row.discoveryId);
        if (slot && (row.kind === 'fell' || row.kind === 'saved')) slot[row.kind] += 1;
      }
      return out;
    },
    async reactionState({ productId, discoveryIds, subjectId }) {
      const wanted = new Set(discoveryIds), out = new Map();
      for (const d of discoveryIds) out.set(d, { fell: false, saved: false });
      if (!subjectId) return out;
      for (const row of reactions.values()) {
        if (row.productId !== productId || row.subjectId !== subjectId || !wanted.has(row.discoveryId)) continue;
        const slot = out.get(row.discoveryId);
        if (slot && (row.kind === 'fell' || row.kind === 'saved')) slot[row.kind] = true;
      }
      return out;
    },
    all: () => ({ discoveries: [...rows.values()].map(publicRow), reactions: [...reactions.values()].map(copy) })
  };
}
