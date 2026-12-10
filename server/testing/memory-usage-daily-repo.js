// #2407 2단계 시험용 가짜 저장소 — 실제 표와 같은 합산 규칙(행은 합계만, 개인 칸 없음).
export function createMemoryUsageDailyRepo() {
  const rows = new Map(); // `${productId}\0${day}\0${metric}` -> count
  return {
    rows,
    async incrementDaily(entries) {
      for (const entry of entries || []) {
        const count = Math.trunc(Number(entry?.count));
        if (!entry?.productId || !entry?.day || !entry?.metric || !Number.isFinite(count) || count <= 0) continue;
        const key = `${entry.productId}\0${entry.day}\0${entry.metric}`;
        rows.set(key, (rows.get(key) || 0) + count);
      }
    },
    async dailySeries({ productId, fromDay, toDay }) {
      const out = [];
      for (const [key, count] of rows) {
        const [pid, day, metric] = key.split('\0');
        if (pid !== productId || day < fromDay || day > toDay) continue;
        out.push({ day, metric, count });
      }
      return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.metric < b.metric ? -1 : 1));
    },
  };
}
