// 따라 하기의 안내(디자인 11판 guide11.js 의 따라 하기 부분). [안내]를 처음 누를 때 받는다. 글은 words-ko.js 의 g_* 에 있다.
// 뒤로 가기는 안내만 닫는다.
import { VW } from './words.js';

const LIST = [['learn', 3, 'more'], ['back', 3], ['look', 3], ['view', 3], ['play', 5], ['send', 1]];      // [열쇠, 순서의 수, 덧붙이는 말]
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
let box = null, back = null;
function drop() {
  if (!box) return;
  box.remove(); box = null;
  for (const n of document.querySelectorAll('[data-g11]')) { n.inert = false; delete n.dataset.g11; }
  try { back?.focus({ preventScroll: true }); } catch { /* 없어진 단추 */ }
}
// 닫는 단추 · 바깥 · Esc: 안내가 쓴 기록 한 칸을 거둔다
function shut() { if (!box) return; drop(); if (history.state?.guide) history.back(); }
export function open() {
  if (box) return;
  back = document.activeElement;
  const w = el('div'), h = el('header'), x = el('button', '', VW('close'));
  box = el('div', 'g11'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', VW('g_title'));
  x.type = 'button'; x.onclick = shut; h.append(el('h2', '', VW('g_title')), x); w.append(h);
  for (const [k, n, more] of LIST) {
    const d = el('details'), m = el('summary'), o = el('ol'); d.name = 'g11'; d.dataset.k = k;
    m.append(el('b', '', VW('g_' + k)), el('span', '', VW('g_' + k + '_say')));
    for (let i = 1; i <= n; i += 1) { const l = el('li'); l.append(el('span', '', VW('g_' + k + '_' + i))); o.append(l); }
    d.append(m, o); if (more) d.append(el('p', '', VW('g_' + k + '_more'))); w.append(d);
  }
  box.append(w); box.onclick = (e) => { if (e.target === box) shut(); };
  for (const n of document.body.children) if (!n.inert && n.tagName !== 'SCRIPT') { n.inert = true; n.dataset.g11 = ''; }
  document.body.append(box);
  history.pushState({ ...history.state, guide: true }, '');
  requestAnimationFrame(() => box?.classList.add('in')); x.focus({ preventScroll: true });
}
addEventListener('popstate', drop);
addEventListener('keydown', (e) => { if (!box) return; e.stopImmediatePropagation(); if (e.key === 'Escape') { e.preventDefault(); shut(); } }, true);
