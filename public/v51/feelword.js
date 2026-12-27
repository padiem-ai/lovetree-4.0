// 다른 마음(디자인 11판 feelword.js): 느낌은 다섯만이 아니다. 몰입, 희열, 분노, 공포처럼 낱말을 고르거나 직접 적는다.
//   낱말마다 가까운 색이 정해져 있다. 다섯 색 어디에도 맞지 않는 것과 직접 적은 말은 여섯째 색 '마음'(번호 ETC)이다. 창을 처음 열 때 받는다.
import './feelword-words.js';
const { el, button } = LT, { ETC, tints, mood, first, shapeOf, word, plain } = Feel51;
// 낱말은 저장되는 값이라 화면 말과 상관없이 하나다.
export const ROWS = [['신나는', [['희열', 1], ['환희', 1], ['통쾌함', 1], ['신남', 1], ['뿌듯함', 1]]], ['빠져드는', [['몰입', 3], ['소름', 3], ['감탄', 3], ['긴장', 3], ['놀람', 3]]], ['잔잔한', [['위로', 2], ['고마움', 2], ['그리움', 2], ['슬픔', 2], ['편안함', 4]]], ['거센', [['분노', ETC], ['공포', ETC], ['답답함', ETC], ['창피함', ETC], ['허탈함', ETC]]]];
const BOOK = new Map(ROWS.flatMap((r) => r[1]));
export const clean = (s) => plain(String(s || '').normalize('NFC').replace(/\|/g, ' '));
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/feelword.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
// 내가 써 본 낱말: 많이 쓴 차례
export const used = () => { const n = new Map(); for (const t of Store.trees) for (const m of t.moments) { const w = word(m); if (!w || m.out) continue; const o = n.get(w) || { w, k: mood(m), n: 0 }; o.n++; n.set(w, o); } return [...n.values()].sort((a, b) => b.n - a.n); };
export const kOf = (w) => { const i = [0, 1, 2, 3, 4].find((k) => first(k) === w); return i ?? BOOK.get(w) ?? used().find((x) => x.w === w)?.k ?? ETC; };
// 고르면 done(색 이름, 낱말). 다섯 가운데 하나의 이름을 적으면 그 느낌으로 돌린다
export function open(cur, done) {
  document.getElementById('feelMore')?.remove();
  const d = el('dialog'), home = Reach.mark(), pick = (w) => { w = clean(w); if (!w) return; const k = kOf(w), base = first(k) === w; d.close(); done(shapeOf(k), base ? '' : w); };
  const chip = (w, k) => { const b = button('', w, () => pick(w)); b.type = 'button'; b.style.setProperty('--c', tints[k]); b.prepend(el('i')); b.setAttribute('aria-pressed', String(w === cur)); return b; };
  const head = el('header'), title = el('h2', '', T('fw_ask')), mine = used().filter((x) => !BOOK.has(x.w)).slice(0, 8), form = el('form'), inp = el('input'), go = button('yes', T('fw_go')), x = button('mnX', '✕', () => d.close(), T('close'));
  d.id = 'feelMore'; title.id = 'feelMoreTitle'; d.setAttribute('aria-labelledby', title.id); x.type = 'button'; head.append(title, x);
  inp.maxLength = 8; inp.placeholder = inp.ariaLabel = T('fw_free'); inp.autocomplete = 'off'; go.type = 'submit'; form.append(inp, go); form.onsubmit = (e) => { e.preventDefault(); pick(inp.value); };
  const row = (t, l) => { const s = el('section'), w = el('div'); w.append(...l.map(([a, k]) => chip(a, k))); s.append(el('h3', '', t), w); return s; };
  d.append(head, ...(mine.length ? [row(T('fw_mine'), mine.map((x) => [x.w, x.k]))] : []), ...ROWS.map(([t, l]) => row(t, l)), form);
  d.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); }); d.onclose = () => { d.remove(); Reach.back(home, true); }; d.onclick = (e) => { if (e.target === d) d.close(); };
  document.body.append(d); d.showModal(); if (innerWidth < 761) { d.tabIndex = -1; d.focus(); }
}
