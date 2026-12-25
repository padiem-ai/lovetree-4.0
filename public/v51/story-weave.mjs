// 이야기 엮기의 셈(확정 디자인 v7.12 의 story.js). 날짜 · 사람 · 느낌으로만 고르고 AI 를 부르지 않는다. 화면과 서버를 모른다.
//   담은 날이 적혀 있지 않은 순간은 날짜를 지어내지 않고 맨 뒤에 둔다(at 0). 자주 쓴 말은 여기, 이 기기 안에서만 센다.
const DAY = 864e5;
export const FULL = 2000, VOL = 24;
export const ymd = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
const film = (m) => !m.kind || m.kind === 'youtube' || m.kind === 'tiktok' && !!m.videoId;
// 영상이 없는 순간은 원본 링크가 있는 것만(전부터 책에 담겼다). 올린 파일과 글만 있는 순간은 담지 않는다
const page1 = (m) => film(m) || ['link', 'vimeo', 'tiktok'].includes(m.kind) && !!m.openUrl;

// 고른 기간의 처음과 끝
function when(o, now) {
  if (o.days === 'pick') return [o.from ? new Date(o.from + 'T00:00').getTime() : 0, o.to ? new Date(o.to + 'T23:59:59').getTime() : Infinity];
  if (o.days === 'year') return [new Date(new Date(now).getFullYear(), 0, 1).getTime(), Infinity];
  return [o.days ? new Date(ymd(now - (o.days - 1) * DAY) + 'T00:00').getTime() : 0, Infinity];
}
// 내 트리에 흩어진 순간을 날짜 차례로 모은다. 같은 영상의 같은 자리는 하나로 친다
export function pool(trees, o, { whoOf, now = Date.now() }) {
  const seen = new Set(), [lo, hi] = when(o, now), all = !lo && hi === Infinity;
  return trees.filter((t) => !o.tree || t.key === o.tree)
    .flatMap((t) => t.moments.filter((m) => !m.out && page1(m)).map((m) => ({ m, tree: t.key, who: whoOf(m, t), at: Number.isFinite(m.at) && m.at > 0 ? m.at : 0 })))
    .filter((x) => x.at ? x.at >= lo && x.at <= hi : all).sort((a, b) => (a.at || Infinity) - (b.at || Infinity) || 0)
    .filter((x) => { const k = x.m.id + ' ' + x.m.start; if (seen.has(k)) return false; seen.add(k); return true; });
}
export const names = (list) => { const n = new Map(); for (const x of list) for (const p of x.who) n.set(p, (n.get(p) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]); };
// who: null 은 가장 많이 담은 한 사람, [] 는 모두
export const pickWho = (o, list) => { if (o.who) return o.who; const n = names(list); return n[0] ? [n[0][0]] : []; };
// 몇 장면만: 고르게 나눈 뒤 칸마다 메모가 있는 것 → 느낌을 정한 것 → 초를 짚은 것 차례
export function gather(trees, o, how) {
  const list = pool(trees, o, how), who = pickWho(o, list), all = who.length ? list.filter((x) => who.some((p) => how.hit(p, x.who))) : list;
  const n = Math.min(o.n || FULL, FULL, all.length), worth = (x) => (x.m.memo ? 4 : 0) + (how.mood(x.m) < 5 ? 2 : 0) + (x.m.whole ? 0 : 1), items = [];
  for (let k = 0; k < n; k++) {
    const part = all.slice(Math.floor(k * all.length / n), Math.floor((k + 1) * all.length / n)), best = part.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    items.push({ ...page(best, how), alts: part.filter((x) => x !== best).sort((a, b) => worth(b) - worth(a)).slice(0, 12).map((x) => page(x, how)) });
  }
  return { who, all, items };
}
const page = (x, how) => ({ m: x.m, tree: x.tree, at: x.at, feel: how.mood(x.m), memo: x.m.memo || '', film: film(x.m), ...(film(x.m) ? {} : { links: [x.m.openUrl] }) });
// 많으면 여러 권으로 나눈다(모두를 골랐을 때만)
export function volumes(items, n) {
  const nv = !n && items.length > 30 ? Math.ceil(items.length / VOL) : 1;
  return Array.from({ length: nv }, (_, k) => parts(items.slice(Math.floor(k * items.length / nv), Math.floor((k + 1) * items.length / nv))));
}
// 장 나누기: 날짜 차례의 넷으로. 날짜를 모르는 순간이 섞이면 장을 나누지 않는다(-1)
export const parts = (items) => { const dated = items.every((x) => x.at); return items.map((x, i) => ({ ...x, part: !dated ? -1 : items.length < 4 ? 0 : Math.min(3, Math.floor(i * 4 / items.length)) })); };
export const ends = (items) => { const d = items.map((x) => x.at).filter(Boolean); return d.length ? [Math.min(...d), Math.max(...d)] : null; };
// 며칠 동안의 이야기인가: ['year' | 'months' | 'days', 수]
export function span(items) { const e = ends(items); if (!e) return null; const d = Math.round((e[1] - e[0]) / DAY) + 1; return d >= 330 ? ['year', Math.round(d / 365) || 1] : d >= 45 ? ['months', Math.round(d / 30)] : ['days', d]; }
// 여러 번 적은 말 하나. 나오는 사람 이름은 뺀다
export function often(items, who = '') {
  const texts = items.map((x) => x.memo || ''), seen = new Map();
  for (const t of texts) for (const w of t.replace(/[^가-힣a-zA-Z ]+/g, ' ').split(' ').filter((w) => w.length > 1 && !(who && w.startsWith(who)))) {
    for (let n = Math.min(w.length, 20); n > 1; n--) { const k = w.slice(0, n); if (!seen.has(k)) seen.set(k, texts.filter((t) => t.includes(k)).length); }
  }
  const best = [...seen].filter(([k, n]) => n > 1 && !/^(그|이|저|진짜|너무|오늘|이렇|하니|있다|다들)/.test(k)).sort((a, b) => b[1] * 10 + b[0].length - a[1] * 10 - a[0].length)[0];
  return best ? { word: best[0], at: texts.map((t, i) => (t.includes(best[0]) ? i : -1)).filter((i) => i >= 0) } : null;
}
// 짧게(처음 값): 자른 구간은 20초까지 그대로. 더 길면 마음이 움직인 때 4초 앞부터 15초쯤, 남은 것이 4초도 안 되면 끝까지. 통째로 담은 것은 45초를 넘을 때만 앞의 25초(길이는 틀어 봐야 안다)
export const LONG = 45, HEAD = 25;
export function short(x, quick) {
  const m = x.m, real = !m.whole && m.end > m.start, own = { start: m.start || 0, end: real ? m.end : 0, cut: false };
  if (!quick || x.long || !real || m.end - m.start <= 20) return own;
  const want = Math.max(15, Math.min(20, 8 + (x.memo || '').length / 8)), start = Math.max(m.start, Math.min((m.hit || m.start) - 4, m.end - want));
  let end = start + want; if (m.end - end < 4) end = m.end;
  return { start, end, cut: start !== m.start || end !== m.end };
}
// 다 보는 데 걸리는 시간(초). 통째로 담은 것은 길이를 모르므로 25초 · 30초로 어림한다
export const seconds = (items, quick) => items.reduce((a, x) => { const c = short(x, quick); return a + (c.end ? c.end - c.start : quick ? 24 : 30); }, 0);
