// #3000 묶음 D: 사람 모으기·빠졌다 메모리 저장소 — 운영(v5-people-postgres.js)과 같은 약속.
const keyOf = (...parts) => parts.join('\u0000');

export function createMemoryV5PeopleRepo({ now = () => new Date().toISOString() } = {}) {
  const collects = new Map();   // product|person -> Map(subject -> createdAt)
  const falls = new Map();      // product|day|person -> Set(subject)

  return {
    async listCollects({ productId, subjectId }) {
      const out = [];
      for (const [scope, rows] of collects) {
        const [product, person] = scope.split('\u0000');
        if (product !== productId) continue;
        if (rows.has(subjectId)) out.push([person, rows.get(subjectId)]);
      }
      return out.sort((a, b) => String(b[1]).localeCompare(String(a[1])) || a[0].localeCompare(b[0])).map(([person]) => person);
    },
    async addCollect({ productId, subjectId, personId }) {
      const scope = keyOf(productId, personId);
      if (!collects.has(scope)) collects.set(scope, new Map());
      const rows = collects.get(scope);
      if (!rows.has(subjectId)) rows.set(subjectId, now());
      return { missing: false };
    },
    async removeCollect({ productId, subjectId, personId }) {
      collects.get(keyOf(productId, personId))?.delete(subjectId);
      return { missing: false };
    },
    async collectorsOf({ productId, personId, limit = 200 }) {
      const rows = collects.get(keyOf(productId, personId)) || new Map();
      return [...rows.entries()]
        .sort((a, b) => String(b[1]).localeCompare(String(a[1])) || a[0].localeCompare(b[0]))
        .slice(0, limit)
        .map(([subjectId, createdAt]) => ({ subjectId, createdAt }));
    },
    async addFall({ productId, subjectId, personId, day }) {
      const scope = keyOf(productId, day, personId);
      if (!falls.has(scope)) falls.set(scope, new Set());
      const rows = falls.get(scope);
      if (rows.has(subjectId)) return { missing: false, created: false };
      rows.add(subjectId);
      return { missing: false, created: true };
    },
    async fallsOn({ productId, day, limit = 20 }) {
      const out = [];
      for (const [scope, rows] of falls) {
        const [product, onDay, person] = scope.split('\u0000');
        if (product !== productId || onDay !== day) continue;
        if (rows.size) out.push({ personId: person, n: rows.size });
      }
      return out.sort((a, b) => b.n - a.n || a.personId.localeCompare(b.personId)).slice(0, limit);
    },
    async fallCount({ productId, personId, day }) {
      return falls.get(keyOf(productId, day, personId))?.size || 0;
    }
  };
}
