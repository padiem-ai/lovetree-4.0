// 나의 공간의 맨 위 메뉴와 "누구로 할까?" 창(디자인 11판 report.js 의 menu · choose). 나의 공간을 열 때 받는다.
//   위 셋은 내 것을 바로 보여 주는 칸, 아래 넷은 눌러서 하는 칸이다. 셈은 성적표와 같은 것(report-core.js)을 쓴다. 글은 한국어뿐이다.
import { d, show, call, people, fields, own, sheet, to9, words, lastOf, ymd } from './report-core.js';
const { el, button } = LT, DAY = 864e5, lost = () => LT.toast(T('listLoadFailed'));
const link = (href) => { const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve(href) }); const p = new Promise((ok) => { l.onload = l.onerror = ok; }); document.head.append(l); return p; };
export const ready = link('/v51/spmenu11.css');
let report = null; const dressed = () => (report ??= import('/v51/report11.js').then((m) => m.ready));      // 고르는 창은 성적표와 같은 창이다
const P = {
  report: '<path d="M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10Z"/>',
  log: '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10.500h16M8.500 3v4M15.500 3v4"/>',
  versus: '<path d="M12 4v16M7 20h10M4.500 7.500 12 6l7.500 1.500M4.500 7.500 2.500 13a2.600 2.600 0 0 0 4 0ZM19.500 7.500l-2 5.500a2.600 2.600 0 0 0 4 0Z"/>',
  pitch: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8.500 20h7M8 12.500l3-3 2 2 3.500-3.500"/>',
  movie: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.500 9.200v5.600l4.500-2.800Z"/>',
  pair: '<circle cx="9" cy="12" r="5.600"/><circle cx="15" cy="12" r="5.600"/>',
  story: '<path d="M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500ZM12 6.500V20"/>'
};
const spot = (k) => () => document.querySelector('#spFun11 [data-k=' + k + ']'), home = (k) => () => Reach.put(spot(k)());
const play = (file, k) => (id) => void import('/v51/' + file + '.js').then(async (m) => { await m.ready9; await m.open(id, { back: home(k) }); }).catch(lost);
const MENU = [
  ['내 마음 보기', [['report', '성적표', () => Space51.record()], ['log', '기록', () => Space51.record('', 'log')], ['versus', '최애 비교', () => Space51.record('', 'versus')]]],
  ['꺼내서 즐기기', [
    ['pitch', '최애 발표회', () => choose('pitch', '최애 발표회', 2, play('show11', 'pitch')), '눌러 넘기며 소개해요'],
    ['movie', '뮤비', () => choose('movie', '뮤비', 3, play('movie11', 'movie')), '가만히 두면 흘러가요'],
    ['story', '이야기책', () => choose('story', '이야기책', 2, (id) => void Storybook.mine(id)), '속마음을 읽고 친구에게 보내요'],
    ['pair', '최애 조합', () => void Ask51.gather(), '둘이 함께 나온 순간만 골라 엮어요']
  ]]
];
// 누구로 할지 먼저 고르는 창(발표회 · 뮤비 · 이야기책이 함께 쓴다). 한 사람뿐이면 묻지 않는다
export async function choose(k, title, few, go) {
  const who = Store.nick; if (!who) { LT.login('들어오면 볼 수 있어요'); return; }
  const ps = people().filter((p) => p[1] >= few); if (!ps.length) { LT.toast('한 사람의 순간이 ' + few + '개는 있어야 해요'); return; } if (ps.length === 1) { go(ps[0][0]); return; }
  try { await dressed(); } catch { lost(); return; } if (Store.nick !== who || d.open) return;
  const head = el('header', 'rpHead'), b = el('div', 'jnBody'), w = el('div', 'jnWho');
  w.append(...ps.slice(0, 30).map(([p, n]) => { const x = button('jnFace', '', () => { d.close(); go(p); }), i = LT.pic(el('img'), { ...lastOf(p).m, thumb: true }); i.alt = ''; x.append(i, el('b', '', call(p)), el('small', '', n + '개')); return x; }));
  head.append(el('h2', '', title), button('mnX', '✕', () => d.close(), T('close'))); b.append(el('p', 'jnLead', '누구로 할까?'), w); d.replaceChildren(head, b); LT.quiet?.(); show(spot(k));
}
// 담은 것이 있을 때만 있다. 수는 그릴 때마다 다시 센다
export function draw(page) {
  let w = document.getElementById('spFun11'); const ps = people().length ? people() : fields(); if (!Store.nick || !ps.length) { w?.remove(); return; }
  if (!w) {
    w = el('nav', ''); w.id = 'spFun11';
    for (const [t, l] of MENU) { const s = el('section', ''), r = el('div', ''); s.append(el('h2', '', t), r); for (const [k, a, f, c] of l) { const b = button('', '', f), i = el('i', ''), x = el('span', ''); b.type = 'button'; b.dataset.k = k; i.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + P[k] + '</svg>'; x.append(el('b', '', a), el('small', '', c || '')); b.append(i, x); r.append(b); } w.append(s); }
  }
  const W = words(); Space51.called(W.folk); const of = (k, q) => w.querySelector('[data-k=' + k + '] ' + q), say = (k, t) => { of(k, 'small').textContent = t; };
  for (const k of ['versus', 'pitch', 'pair']) { of(k, 'b').textContent = W[k][0]; say(k, W[k][1]); }
  const l = own(), now = ymd(Date.now()), day = l.filter((x) => ymd(x.at) === now).length, mon = l.filter((x) => ymd(x.at).slice(0, 7) === now.slice(0, 7)).length, ago = Math.max(0, Math.floor((Date.now() - l.at(-1).at) / DAY));
  say('report', to9(sheet(ps[0][0])) + ' ' + ps[0][1] + '번 멈췄어요'); say('log', day ? '오늘 ' + day + '개 담았어요' : mon ? '이번 달 ' + mon + '개 담았어요' : ago + '일 전에 담았어요'); if (ps[1]) say('versus', call(ps[0][0]) + ' ' + ps[0][1] + ' · ' + call(ps[1][0]) + ' ' + ps[1][1]);
  if (!w.isConnected) (page.querySelector(':scope>.nudge9') || page.querySelector(':scope>header')).after(w);
}
