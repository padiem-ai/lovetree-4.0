// 트리 골라서 재생(디자인 11판 space.js 의 PlayTrees): 내 트리 여러 그루를 골라 차례로나 섞어서 넘겨 본다. 누를 때 받는다. 글은 한국어뿐이다.
//   고른 것은 이 기기에 회원마다 따로 기억한다. 서버에는 아무것도 보내지 않는다.
const { el, button } = LT, shown = (t) => t.moments.filter((m) => !m.out);
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/playtrees11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
const spot = () => 'playTrees.' + (ServerApi.subject() || Store.nick);
export function open() {
  const ts = Store.trees.filter((t) => shown(t).length); if (!ts.length) return;
  const was = readJson(spot(), null), on = new Set(Array.isArray(was) ? was.filter((k) => ts.some((t) => t.key === k)) : []); if (!on.size) ts.forEach((t) => on.add(t.key));
  const d = el('dialog', 'ptBox'), list = el('div', 'ptList'), say = el('p', 'ptSay'), head = el('header'), row = el('div', 'ptRow'), title = el('h2', '', '트리 골라서 재생'), home = Reach.mark(() => $('mixGo'));
  const all = button('line small', '', () => { const full = on.size === ts.length; on.clear(); if (!full) ts.forEach((t) => on.add(t.key)); draw(); }), x = button('ptX', '✕', () => d.close(), T('close'));
  const go = (mix) => () => {
    const rows = ts.filter((t) => on.has(t.key)).flatMap((t) => shown(t).map((m) => ({ m, t }))), keys = rows.map(({ m, t }) => t.key + ' ' + m.momentKey); if (!keys.length) return;
    if (mix) for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
    storeLocal(spot(), JSON.stringify([...on])); d.close(); Reel.take(rows); LT.go('/reel', { range: { kind: 'cat', label: mix ? '내 트리 랜덤' : '내 트리', keys, first: keys[0], fromGrid: true } });
  };
  const one = button('line', '▶ 차례로', go(false)), two = button('yes', '랜덤 재생', go(true));
  const bs = ts.map((t) => { const b = button('ptOne', '', () => { on.has(t.key) ? on.delete(t.key) : on.add(t.key); draw(); }), i = LT.pic(el('img'), { ...shown(t)[0], thumb: true }), s = el('span'); i.alt = ''; s.append(el('b', '', t.name), el('small', '', T('momentsN', shown(t).length))); b.append(el('i', 'ptTick', '✓'), i, s); b.dataset.k = t.key; return b; });
  const draw = () => {
    bs.forEach((b) => b.setAttribute('aria-pressed', String(on.has(b.dataset.k)))); const n = ts.filter((t) => on.has(t.key)).reduce((a, t) => a + shown(t).length, 0);
    say.textContent = on.size ? '트리 ' + on.size + '그루 · 영상 ' + n + '개를 이어서 봐요' : '볼 트리를 골라 주세요'; all.textContent = on.size === ts.length ? '모두 빼기' : '모두 고르기'; one.disabled = two.disabled = !n;
  };
  title.id = 'ptTitle'; say.setAttribute('role', 'status'); d.setAttribute('aria-labelledby', 'ptTitle');
  head.append(title, all, x); list.append(...bs); row.append(one, two); d.append(head, list, say, row, button('ptAll', '한 화면에 모두 펼쳐 보기 ›', () => { d.close(); LT.go('/mix', { at: 0, play: true }); }));
  d.addEventListener('close', () => { d.remove(); if (LT.here() === '/space') Reach.back(home, true); }); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); draw(); document.body.append(d); d.showModal();
}
