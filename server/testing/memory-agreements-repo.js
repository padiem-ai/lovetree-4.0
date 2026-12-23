// #3182: 동의 기록 저장소의 메모리 대역(server/db/agreements-postgres.js 와 같은 계약).
export function createMemoryAgreementsRepo({ now = () => new Date() } = {}) {
  const rows = [];
  const view = ({ terms, privacy, news, at }) => ({ terms, privacy, news, at });
  return {
    // 표가 없는 구간을 흉내 낼 때 true 로 둔다.
    missing: false,
    async latest({ productId, subjectId }) {
      if (this.missing) return { missing: true, row: null };
      const row = rows.findLast(item => item.productId === productId && item.subjectId === subjectId);
      return { missing: false, row: row ? view(row) : null };
    },
    async add({ productId, subjectId, terms, privacy, news }) {
      if (this.missing) return { missing: true, row: null };
      const row = { productId, subjectId, terms, privacy, news: news === true, age14: true, at: new Date(now()).toISOString() };
      rows.push(row);
      return { missing: false, row: view(row) };
    },
    all: () => rows.map(row => ({ ...row }))
  };
}
