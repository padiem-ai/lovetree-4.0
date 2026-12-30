// 방송국과 내 방송이 함께 쓰는 것: 공연 자료, 고른 차례 읽기, 색 띠. 영상은 없다. "노래 몇 초에 어느 카메라"뿐이다.
import { open, seat } from './post9.js';

export const $ = (id) => document.getElementById(id);
export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; };
export const json = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
export const pic = (id, size = 'mqdefault') => 'url(https://i.ytimg.com/vi/' + id + '/' + size + '.jpg)';
const HUE = ['#ffcf4a', '#ff9dbb', '#9ad6ff', '#c9b6ff', '#baf0a0', '#ffb98a', '#8fe3d2', '#ff9b9b', '#ddd6c4', '#e6e06a', '#a9b8ff', '#f3a8e8', '#9fd3a8'];
/** 카메라마다 늘 같은 색이라 방송끼리 눈으로 견줄 수 있다. */
export const hue = (S, v) => HUE[Math.max(0, S.자리들.findIndex((x) => x.id === v)) % HUE.length];
export const nameOf = (S, v) => S.자리들.find((x) => x.id === v)?.자리 || '';
/** 공연만 읽는다(이해하기의 장면은 방송으로 찍지 않는다). 확인이 끝난 직캠도 자리다. */
export async function shows(onFail) {
  const [data, seats] = await Promise.all([json('/v51/vip/data.json'), open('seats')]), list = (data?.무대 || []).filter((m) => !m.종류);
  if (!data) onFail?.();
  seat(list, seats?.seats); return list;
}
export const stageOf = (list, v) => list.find((m) => m.자리들[0].id === v);
/** 0~영상.120~영상.300 (0.1초 단위). 예전 링크의 짧은 자리(f0 · b1)도 읽는다. */
export function parse(c, S) {
  const parts = String(c || '').split('.'), end = +parts.pop() / 10, l = [], full = S.자리들.find((x) => x.자리 === '전체'), mem = S.자리들.filter((x) => x.자리 !== '전체');
  for (const x of parts.slice(0, 80)) {
    const q = /^(\d{1,5})(?:~([\w-]{11})|([a-z]\d{1,2}))$/.exec(x); if (!q) continue;
    const v = q[2] || (q[3][0] === 'f' ? mem[+q[3].slice(1)]?.id : full?.id), t = +q[1] / 10, last = l.at(-1);
    if (v && S.자리들.some((z) => z.id === v) && (!last || t > last[0] && last[1] !== v)) l.push([t, v]);
  }
  return l.length && end > l.at(-1)[0] ? { l, end } : null;
}
export const code = (p) => [...p.l.map((x) => Math.round(x[0] * 10) + '~' + x[1]), Math.round(p.end * 10)].join('.');
const until = (p, k) => (k < p.l.length - 1 ? p.l[k + 1][0] : p.end);
/** 가장 오래 담은 카메라. */
export function longest(p) {
  const t = {}; p.l.forEach((x, k) => { t[x[1]] = (t[x[1]] || 0) + until(p, k) - x[0]; });
  return Object.keys(t).sort((a, b) => t[b] - t[a])[0];
}
export function seg(p, S, words) {
  const b = el('div', 'seg');
  p.l.forEach((x, k) => { const i = el('i', '', words ? nameOf(S, x[1]) : null); i.style.background = hue(S, x[1]); i.style.flex = Math.max(1, until(p, k) - x[0]) + ' 1 0'; b.append(i); });
  if (words) requestAnimationFrame(() => { for (const i of b.children) if (i.scrollWidth > i.clientWidth + 1) i.textContent = ''; });
  return b;
}
/** [안내]: 다가가기의 안내를 그대로 연다. 뒤로 가기는 안내만 닫는다. */
export function guide(button) {
  let g = null; button.onclick = async () => { if (document.documentElement.lang === 'ko') { void import('/v51/learn/learn.js').then(() => globalThis.Learn51.here(), () => {}); return; } g ??= await import('./guide.js').catch(() => null); g?.open(); };
  addEventListener('popstate', () => g?.pop());
}
