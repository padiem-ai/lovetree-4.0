// 상자: 에이전트가 찾는 영상 이만여 개. 한 덩어리로 받으면 무거워서 나눠 받는다.
//   head.json  상자마다의 수와 판. 에이전트를 열 때 받는 것은 이것뿐이다
//   text.json  찾는 데 쓰는 글(이름 · 제목 · 자리 · 날짜 · 갈래). 시킬 말을 적기 시작하거나 처음 찾을 때 한 번
//   0.json …   영상 번호와 초. 1,024개씩이고, 고른 영상이 든 조각만 그때 받는다
// 줄: [영상 번호, 누구, 제목, 자리, 처음 초, 끝 초, 길이, 날짜, 갈래, 세로, 묶음(0 공연 · 1 경기 · 2 순간)]
import { ears } from './ears.js';
const HERE = '/v51/agent/box/';
const read = async (name) => { const r = await fetch(HERE + name); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
let heading = null, opening = null;
export const boxHead = () => (heading ??= read('head.json').catch((e) => { heading = null; throw e; }));
export const openBox = () => (opening ??= (async () => {
  const h = await boxHead(), d = await read('text.json?v=' + h.v), rows = d.title.map((t, i) => ['', d.who[i], t, d.seat[i], 0, 0, 0, d.day[i], d.kind[i], Number(d.tall[i]), Number(d.group[i])]), n = rows.length, parts = new Map();
  const part = (k) => { if (!parts.has(k)) parts.set(k, read(k + '.json?v=' + d.v).then((l) => l.forEach((x, j) => { const r = rows[k * d.size + j]; if (r) [r[0], r[4], r[5], r[6]] = x; })).catch((e) => { parts.delete(k); throw e; })); return parts.get(k); };
  return {
    n, count: d.count, ears: ears(rows), row: (i) => rows[i],
    // 고른 줄의 영상 번호와 초를 채운다. 받지 못하면 던진다
    fill: async (list) => { await Promise.all([...new Set(list.filter((i) => i < n && !rows[i][0]).map((i) => Math.floor(i / d.size)))].map(part)); return list.map((i) => rows[i]); },
    // 유튜브에서 찾아온 것을 잠깐 더한다(찾기에는 쓰지 않는다)
    add: (row) => rows.push(row) - 1
  };
})().catch((e) => { opening = null; throw e; }));
