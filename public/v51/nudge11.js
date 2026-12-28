// 한 줄 알림(디자인 11판 nudge.js): 좋은 기능을 몰라서 못 쓰지 않게, 친구가 한 줄씩만 알려 준다.
//   창을 띄우지 않는다. 화면 맨 위에 한 줄, 내 기록에서 센 진짜 숫자로. 한 번에 하나, 해 보거나 닫으면 다시 나오지 않고 다음 것은 여섯 시간 뒤에.
//   여기 있는 것은 모두 지금 되는 기능이다.
const { el, button } = LT, WAIT = 6 * 36e5, KO = {
  report: '{who} {n}번 멈췄어. 얼마나 빠졌는지 성적표로 볼래?', reportGo: '성적표 보기',
  band: '성적표를 게시글 맨 위에 붙이는 띠로 만들 수 있어. 글자로도 돼', bandGo: '띠 만들기',
  subjects: '좋아하는 게 {n}가지나 되네. 과목표로 한눈에 봐', subjectsGo: '과목표 보기',
  pair: '{a} × {b}, 둘이 함께 나온 순간만 한 그루로 모아 볼까?', pairGo: '모아 보기',
  story: '네가 적은 속마음 {n}개가 책 한 권이 돼. 친구에게 보내도 돼', storyGo: '이야기책 만들기',
  near: '가장 가까운 자리에서 볼래? 티켓은 손으로 끊어. 끊은 건 여기 [체험] 에 모여', nearGo: '공연 고르기',
  movie: '네 순간이 뮤비가 돼. 속마음이 가사처럼 나와', movieGo: '뮤비 보기',
  find: '이름, 느낌, 속마음에 적은 말까지 다 찾아 줄게. 찾은 다음엔 몇 개만 골라 달라고 해도 돼', findGo: '알겠어',
  off: '그만 보기'
};
export const keys = Object.keys(KO);
const say = (k, v = {}) => (KO[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/nudge11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
const done = () => { const v = readJson('nudged', {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }, end = (k) => storeLocal('nudged', JSON.stringify({ ...done(), [k]: Date.now() }));
// 내가 담은 순간에서 센다: 사람마다, 둘이 함께 나온 순간마다
function counts() {
  const one = new Map(), two = new Map(), seen = new Set(); let memos = 0;
  for (const t of Store.trees) for (const m of t.moments) {
    if (m.out || seen.has(m.id + ' ' + m.start)) continue; seen.add(m.id + ' ' + m.start); if (m.memo) memos++;
    const ps = People.of(m, t); for (const p of ps) one.set(p, (one.get(p) || 0) + 1);
    if (ps.length < 4) for (const [i, a] of ps.entries()) for (const b of ps.slice(i + 1)) { const k = [a, b].sort().join('|'); two.set(k, (two.get(k) || 0) + 1); }
  }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0] || ['', 0]; return { one: top(one), two: top(two), memos };
}
const last = (id) => People.name(id).split(' ').at(-1);
const SPACE = [
  (c) => (!c.top || c.top[1] < 5 ? null : ['report', { who: c.to, n: c.top[1] }, () => Space51.record(c.top[0])]),
  (c) => (!c.top || c.top[1] < 5 ? null : ['band', {}, () => void import('/v51/brag11.js').then(async (m) => { await m.ready; m.open(c.top[0]); }, () => LT.toast(T('listLoadFailed')))]),
  (c) => { if (c.two[1] < 2) return null; const w = c.two[0].split('|'); return ['pair', { a: last(w[0]), b: last(w[1]) }, () => void Ask51.gather(w)]; },
  (c) => (c.fields.length < 2 ? null : ['subjects', { n: c.fields.length }, () => Space51.record(c.fields[0][0], 'subjects')]),
  (c) => (c.memos < 5 ? null : ['story', { n: c.memos }, () => void Storybook.weave()]),
  (c) => (c.one[1] < 3 || c.main !== 'star' ? null : ['near', {}, () => { storeLocal('near', '0'); LT.go('/play?c=cam'); }]),
  (c) => (c.one[1] < 3 ? null : ['movie', {}, () => void import('/v51/movie11.js').then((m) => m.open(c.one[0]), () => LT.toast(T('listLoadFailed')))])
];
export function row(words, go, act, off, name = say('off')) {
  const w = el('div', 'nudge9'), i = el('img'); i.alt = ''; i.src = LT.lemon(Brand.now);
  const stop = () => { off(); w.remove(); }; w.append(i, el('p', '', words), button('nudgeGo', go, () => { stop(); act(); }), button('nudgeX', '✕', stop, name)); return w;
}
const free = () => Date.now() - Math.max(0, ...Object.values(done()).map(Number).filter(Number.isFinite)) >= WAIT;
function line(list, core, shut = () => {}) {
  const had = done(); if (Lang.now !== 'ko' || !Store.nick || list === SPACE && !free()) return null;
  const c = list === SPACE ? counts() : null; if (c) { c.fields = core.fields(); c.main = core.main(); c.top = core.people()[0] || c.fields[0]; c.to = c.top && core.to9(core.sheet(c.top[0])); } for (const f of list) { const x = f(c); if (x && !had[x[0]]) return row(say(x[0], x[1]), say(x[0] + 'Go'), x[2], () => { end(x[0]); shut(); }); } return null;
}
// 나의 공간: 머리 바로 아래. 이미 떠 있으면 그대로 둔다
let busy = false;
export async function space() {
  const find = () => (document.querySelector('#space>.nudge9') ? null : document.querySelector('#space>header')); if (busy || !find() || Lang.now !== 'ko' || !Store.nick || !free()) return;
  busy = true; const core = await import('/v51/report-core.js').catch(() => null); busy = false; const head = find(); if (!core || !head) return;      // 수는 성적표와 같은 셈으로
  const w = line(SPACE, core); if (w) head.after(w);
}
// 찾기의 첫 화면 맨 위. 놓는 일은 find.js 가 한다. shut: 닫거나 알겠다고 했을 때
export const find = (shut) => line([() => ['find', {}, () => {}]], null, shut);
