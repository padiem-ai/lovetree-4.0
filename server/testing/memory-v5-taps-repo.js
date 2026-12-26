// #3213 80-3: 세계 첫눈 반한 초 저장소의 메모리 대역(server/db/v5-taps-postgres.js 와 같은 계약).
export function createMemoryV5TapsRepo() {
  const rows = new Map();
  const keyOf = ({ productId, video, visitor }) => [productId, video, visitor].join('\0');
  return {
    async record({ productId, video, visitor, land = '', sec, at }) {
      rows.set(keyOf({ productId, video, visitor }), { productId, video, visitor, land: land || '', sec, at });
      return { missing: false };
    },
    async summary({ productId, video }) {
      const list = [...rows.values()].filter(row => row.productId === productId && row.video === video);
      const secs = new Map(), lands = new Map();
      for (const row of list) { const s = Math.round(row.sec); secs.set(s, (secs.get(s) || 0) + 1); }
      let top = null;
      for (const [sec, count] of secs) if (top === null || count > secs.get(top) || (count === secs.get(top) && sec < top)) top = sec;
      for (const row of list) {
        if (!row.land) continue;
        const entry = lands.get(row.land) || [0, 0];
        entry[0] += 1;
        if (list.length > 1 && Math.abs(Math.round(row.sec) - top) <= 1) entry[1] += 1;
        lands.set(row.land, entry);
      }
      return { missing: false, n: list.length, top, most: top === null ? 0 : secs.get(top), lands: [...lands].sort((a, b) => a[0].localeCompare(b[0])).map(([code, [n, near]]) => [code, n, near]) };
    },
    all: () => [...rows.values()].map(row => ({ ...row }))
  };
}
