// #3000 묶음 F: 러브트리 5 축하 공유 상태 저장소의 메모리 대역(server/db/v5-share-state-postgres.js 와 같은 계약).
export function createMemoryV5ShareStateRepo({ now = () => new Date() } = {}) {
  const rows = [];
  const copy = value => JSON.parse(JSON.stringify(value ?? null));
  const keyOf = (productId, shareId) => productId + '\0' + shareId;
  const publicState = row => Object.defineProperty({
    shareId: row.shareId, form: row.form, n: row.n, days: row.days, template: row.template, skin: row.skin,
    play: row.play, bare: row.bare, playData: copy(row.playData), at: row.at, room: row.room,
    looks: copy(row.looks), createdAt: row.createdAt, updatedAt: row.updatedAt
  }, 'memoKey', { value: row.memoKey || '' });
  return {
    async memoShareIds({ productId, subjectId }) {
      return new Set(rows.filter(row => row.productId === productId && row.subjectId === subjectId && row.memoKey).map(row => row.shareId));
    },
    async get({ productId, shareId }) {
      const row = rows.find(item => item.key === keyOf(productId, shareId));
      return row ? publicState(row) : null;
    },
    async save({ productId, shareId, subjectId, state, memoKey = '' }) {
      const stamp = new Date(now()).toISOString();
      let row = rows.find(item => item.key === keyOf(productId, shareId));
      if (!row) {
        row = { key: keyOf(productId, shareId), productId, shareId, subjectId, createdAt: stamp };
        rows.push(row);
      }
      Object.assign(row, {
        subjectId, form: state.form || '', n: state.n ?? null, days: state.days ?? null,
        template: state.template || '', skin: state.skin || '', play: state.play === true, bare: state.bare === true,
        playData: copy(state.playData && typeof state.playData === 'object' ? state.playData : {}),
        at: state.at || '', room: state.room || '',
        looks: copy(state.looks && typeof state.looks === 'object' ? state.looks : {}),
        updatedAt: stamp, memoKey: row.memoKey || memoKey
      });
      return { missing: false, state: publicState(row) };
    },
    // 시험용: 전체 줄 복사본.
    all: () => rows.map(row => ({ ...publicState(row), productId: row.productId, subjectId: row.subjectId }))
  };
}
