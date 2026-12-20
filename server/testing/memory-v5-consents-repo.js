// #3021: 러브트리 5 계정별 동의 저장소의 메모리 대역(server/db/v5-consents-postgres.js 와 같은 계약).
// 나라 공개 동의와 닮은 러비 매칭 참여 동의·고른 트리 목록을 계정 한 줄로 들고 있다.
export function createMemoryV5ConsentsRepo({ now = () => new Date() } = {}) {
  const countries = new Map();   // key: productId\0subjectId -> boolean
  const match = new Map();       // key: productId\0subjectId -> { matchOn, treeIds, updatedAt }
  const keyOf = (productId, subjectId) => productId + '\0' + subjectId;
  const listOf = value => Array.isArray(value) ? value.filter(item => typeof item === 'string' && item) : [];
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const stamp = () => new Date(now()).toISOString();
  return {
    async countryPublicFor({ productId, subjectId }) {
      return countries.get(keyOf(productId, subjectId)) === true;
    },
    async setCountryConsent({ productId, subjectId, on }) {
      const value = on === true;
      countries.set(keyOf(productId, subjectId), value);
      return { missing: false, on: value };
    },
    async listMatchable({ productId, limit = 1000 }) {
      return [...match.entries()]
        .filter(([key, row]) => key.startsWith(productId + '\0') && row.matchOn === true)
        .sort((a, b) => (a[1].updatedAt === b[1].updatedAt ? (a[0] < b[0] ? -1 : 1) : (a[1].updatedAt < b[1].updatedAt ? 1 : -1)))
        .slice(0, limit)
        .map(([key, row]) => ({ subjectId: key.slice(productId.length + 1), treeIds: [...row.treeIds] }));
    },
    async getMatchPrefs({ productId, subjectId }) {
      const row = match.get(keyOf(productId, subjectId));
      return row ? { matchOn: row.matchOn === true, treeIds: [...row.treeIds] } : { matchOn: false, treeIds: [] };
    },
    async saveMatchPrefs({ productId, subjectId, matchOn, treeIds }) {
      const row = { matchOn: matchOn === true, treeIds: listOf(treeIds), updatedAt: stamp() };
      match.set(keyOf(productId, subjectId), row);
      return { missing: false, matchOn: row.matchOn, treeIds: [...row.treeIds] };
    },
    all: () => ({ countries: Object.fromEntries(countries), match: Object.fromEntries([...match.entries()].map(([key, row]) => [key, copy(row)])) })
  };
}
