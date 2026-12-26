// #3213 80-3: 세계 첫눈 반한 초 저장소의 메모리 대역(server/db/v5-taps-postgres.js 와 같은 계약).
export function createMemoryV5TapsRepo() {
  const rows = new Map();
  const keyOf = ({ productId, video, visitor }) => [productId, video, visitor].join('\0');
  return {
    async record({ productId, video, visitor, land = '', sec, at }) {
      rows.set(keyOf({ productId, video, visitor }), { productId, video, visitor, land: land || '', sec, at });
      return { missing: false };
    },
    async list({ productId, video }) {
      return { missing: false, rows: [...rows.values()].filter(row => row.productId === productId && row.video === video).map(row => ({ land: row.land, sec: row.sec })) };
    },
    all: () => [...rows.values()].map(row => ({ ...row }))
  };
}
