// 다가가기의 안내(디자인 11판 guide11.js 의 VIP 부분). [안내]를 처음 누를 때 받는다. 글은 words-ko.js 의 g_* 에 있다.
// 여는 동안에는 영상이 쉬고 재생기 칸이 비켜 준다: 재생기 위에는 아무것도 두지 않는다. 뒤로 가기는 안내만 닫는다.
const W = window.VW;
const LIST = [['ticket',3,true],['seat',3,true],['big',2,false],['mine',4,true],['pd',3,true],['gather',3,false],['sync',2,false],['keep',3,false],['light',1,true]];      // [열쇠, 순서의 수, 덧붙임이 있는가]
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const btn = (c, x, f) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; return b; };
let box = null, back = null, rest = null, own = 0;
function drop() {
  if (!box) return;
  box.remove(); box = null;
  for (const n of document.querySelectorAll('[data-g11]')) { n.inert = false; delete n.dataset.g11; }
  rest?.(); rest = null;
  try { back?.focus({ preventScroll: true }); } catch { /* 없어진 단추 */ }
}
// 닫는 단추 · 바깥 · Esc: 안내가 쓴 기록 한 칸을 거둔다. then 은 거둔 뒤에 한다
export function shut(then) {
  if (!box) return;
  drop();
  if (!history.state?.guide) { then?.(); return; }
  own += 1; if (then) addEventListener('popstate', () => setTimeout(then, 0), { once: true });
  history.back();
}
// 뒤로 가기가 왔을 때: 안내의 것이면 참(화면은 그대로 둔다)
export function pop() {
  if (own) { own -= 1; return true; }
  if (!box) return false;
  drop(); return true;
}
// act: {seat(): 내 직캠 자리 창 열기, hall: 지금 공연장인가}
export function open(act = {}) {
  if (box) return;
  back = document.activeElement; rest = window.vip?.veil() || null;
  const w = el('div'), h = el('header');
  box = el('div', 'g11'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', W('g_title'));
  h.append(el('h2', '', W('g_title')), btn('', W('ticket16'), () => shut())); w.append(h);
  for (const [k, n, more] of LIST) {
    const d = el('details'), m = el('summary'), o = el('ol'); d.name = 'g11'; d.dataset.k = k;
    m.append(el('b', '', W('g_' + k)), el('span', '', W('g_' + k + '_say')));
    for (let i = 1; i <= n; i += 1) { const l = el('li'); l.append(el('span', '', W('g_' + k + '_' + i))); o.append(l); }
    d.append(m, o); if (more) d.append(el('p', '', W('g_' + k + '_more')));
    if (k === 'mine' && act.hall && act.seat) d.append(btn('go', W('g_try'), () => shut(act.seat)));
    w.append(d);
  }
  box.append(w); box.onclick = (e) => { if (e.target === box) shut(); };
  for (const n of document.body.children) if (!n.inert && n.tagName !== 'SCRIPT') { n.inert = true; n.dataset.g11 = ''; }
  document.body.append(box);
  history.pushState({ ...history.state, guide: true }, '');
  requestAnimationFrame(() => box?.classList.add('in')); h.lastChild.focus({ preventScroll: true });
}
addEventListener('keydown', (e) => { if (!box) return; e.stopImmediatePropagation(); if (e.key === 'Escape') { e.preventDefault(); shut(); } }, true);
window.Guide11 = { open, shut, pop };
