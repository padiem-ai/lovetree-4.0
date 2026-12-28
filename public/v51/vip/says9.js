// 공연의 속마음 창: 위에 내 것, 아래에 레몬 친구들이 한 말. 처음 열 때 받는다.
//   캐릭터의 말이라고 밝힌다. 다른 러비의 말과 공감과 신고는 서버가 있어야 해서 아직 없다
const VW = window.VW, COLOR = { 설렘: '#ff98be', 웃음: '#ffb454', 뭉클: '#8aceff', 멋짐: '#c3a3ff', 귀여움: '#7fd69a' };
const NAME = { wave: VW('says1'), heart: VW('says2'), sleep: VW('says3'), laugh: VW('says4'), glasses: VW('says5'), phones: VW('says6'), rewind: VW('says7') };
const box = {}, el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; };
const face = (who) => { const i = el('img'); i.alt = ''; i.src = '/v5/lemon/' + who + '.png'; return i; };

export async function load(key) {
  let n = 0; for (let i = 0; i < key.length; i += 1) n = (n * 31 + key.charCodeAt(i)) % 16;
  box[n] ||= fetch('/v51/vip/says-' + n + '.json').then((r) => { if (!r.ok) throw new Error('says ' + r.status); return r.json(); }).catch(() => { delete box[n]; return {}; });
  return ((await box[n])[key] || []).filter((x) => NAME[x[0]]);
}

// 티켓북 안에 두 줄만 먼저, 나머지는 누르면
export function few(show, more) {
  const o = el('div', 'syFew');
  void load(show.key).then((l) => {
    if (!l.length) return; o.append(el('b', '', VW('says8', { n: l.length })));
    for (const [who, , text] of l.slice(0, 2)) { const p = el('p'); p.append(face(who), el('b', '', NAME[who]), el('span', '', text)); o.append(p); }
    const b = el('button', 'sayB', VW('says9')); b.onclick = more; o.append(b);
  });
  return o;
}

// 창: 위에 내 것, 아래에 모두의 말. 티켓북 · 공연장 · 공연이 끝난 화면이 함께 쓴다. mine 은 내 것을 쓰는 칸을 만들고, after 는 닫은 뒤에 부른다
export async function open(show, mine, after) {
  const l = await load(show.key);
  if (document.getElementById('says9')) return;
  const w = el('section'), c = el('div', 'syC'), x = el('button', 'syX', '✕'), list = el('div'), from = document.activeElement, own = mine();
  const shut = () => { if (w.contains(document.activeElement)) document.activeElement.blur(); w.remove(); removeEventListener('keydown', key, true); removeEventListener('popstate', shut); after?.(); from?.focus?.({ preventScroll: true }); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); shut(); return; }
    if (e.key !== 'Tab') return; const t = [...c.querySelectorAll('button,textarea')], at = t.indexOf(document.activeElement), to = e.shiftKey ? at - 1 : at + 1; if (at < 0 || to < 0 || to >= t.length) { e.preventDefault(); t.at(e.shiftKey ? -1 : 0).focus(); }
  };
  w.id = 'says9'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', VW('says10')); x.setAttribute('aria-label', VW('ticket16')); x.onclick = shut; w.onclick = (e) => { if (e.target === w) shut(); };
  addEventListener('keydown', key, true); addEventListener('popstate', shut); list.append(el('h3', '', VW('says8', { n: l.length })));
  for (const [who, feel, text] of l) {
    const o = el('article', 'syOne'), b = el('div'), h = el('p', 'syH'); h.append(el('b', '', NAME[who]), el('small', '', VW('says11')));
    if (COLOR[feel]) { const f = el('i', 'syF', feel); f.style.setProperty('--c', COLOR[feel]); h.append(f); } b.append(h, el('p', 'syT', text)); o.append(face(who), b); list.append(o);
  }
  c.append(x, el('h2', '', VW('says10')), el('p', 'syS', show.who + ' · ' + show.song + ' · ' + show.where), own, list); w.append(c); document.body.append(w); x.focus({ preventScroll: true });
}
