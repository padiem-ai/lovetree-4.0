// #3213 사람 고르기(FolkPick)와 언제 · 누구 적기(Record). 모양 · 차례 · 쓰는 법은 확정 디자인 v7.12 의 folks.js 그대로다. 쓸 때 받는다.
//   직접 적은 이름은 이 기기에만 둔다: 순간에 적을 때도 이름 책에 있는 번호만 계정에 남기고, 직접 적은 것은 이 기기에 따로 적는다(People.note).
import { landName } from '/v5/limone/world.js';

const { el, button } = LT;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/folks.css'; l.onload = l.onerror = ok; document.head.append(l); });

// on: 고른 번호의 목록(그 자리에서 바뀐다). near: 맨 앞에 보일 사람들(내가 담은 사람). land: 고른 나라(두 글자)
export function FolkPick(on, { land = '', near = [], changed = () => {} } = {}) {
  const w = el('div', 'fp'), top = el('div', 'fpOn'), inp = el('input', 'wcSeek'), box = el('div', 'fpBox'), code = String(land || '').toUpperCase(); let group = null;
  inp.type = 'search'; inp.placeholder = T('fp_seek'); inp.ariaLabel = T('fp_name'); inp.autocomplete = 'off'; inp.spellcheck = false; inp.maxLength = 20;
  const last = (id) => People.name(id), flip = (id) => { const i = on.indexOf(id); if (i < 0) on.push(id); else on.splice(i, 1); changed(); paint(); };
  const tile = (id, name = last(id)) => { const b = button('fpTile', '', () => flip(id)); b.append(el('span', '', name)); b.setAttribute('aria-pressed', String(on.includes(id))); return b; };
  const grid = (t, list) => { const s = el('section'), g = el('div', 'fpGrid'); if (!list.length) return s; if (t) s.append(el('h3', '', t)); g.append(...list); s.append(g); return s; };
  const door = (g) => { const n = g.kids.filter((k) => on.includes(k)).length + (on.includes(g.id) ? 1 : 0), b = button('fpTile door', '', () => { if (!g.kids.length) return flip(g.id); group = g; paint(); w.closest('.wcBody,.rcBody')?.scrollTo(0, 0); box.querySelector('.fpBack')?.focus({ preventScroll: true }); }); b.append(el('span', '', g.name)); if (g.kids.length) b.append(n ? el('em', '', String(n)) : el('i', '', '›')); b.setAttribute('aria-pressed', String(n > 0)); return b; };
  const take = () => { const id = Folks.add(inp.value); if (!id) return; if (!on.includes(id)) on.push(id); inp.value = ''; changed(); paint(); inp.focus({ preventScroll: true }); };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') return; e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const f = People.seek(inp.value.trim()); if (f.length === 1 && !on.includes(f[0])) { on.push(f[0]); inp.value = ''; changed(); paint(); } else take(); } });
  inp.oninput = () => { group = null; paint(); };
  function draw() {
    const q = inp.value.trim(); top.hidden = !on.length; top.replaceChildren(...on.map((id) => { const b = button('fpGot', last(id), () => flip(id), T('fp_out', { x: last(id) })); b.append(el('i', '', '✕')); return b; }));
    if (q) { const ids = People.seek(q).slice(0, 24), n = Folks.clean(q), same = ids.some((id) => last(id).toLowerCase() === n.toLowerCase()), b = button('fpAdd', '', take); b.append('“' + n + '” ', el('b', '', T('fp_put'))); b.classList.toggle('soft', ids.length > 0); box.replaceChildren(...(ids.length ? [grid('', ids.map((id) => tile(id)))] : []), ...(same || !n ? [] : [b])); return; }
    if (group) { const g = group, back = button('fpBack', '‹ ' + g.name, () => { group = null; paint(); }); box.replaceChildren(back, grid('', [tile(g.id, T('fp_all')), ...g.kids.map((k) => tile(k, last(k).split(' ').at(-1)))])); return; }
    const seen = new Set(), fresh = (l) => l.filter((id) => !seen.has(id) && seen.add(id)), mine = fresh([...near, ...Folks.own()].filter((id) => People.knows(id))).slice(0, 12), here = code && code !== 'KR' ? fresh(Folks.land(code)) : [], kr = fresh(Folks.land('KR'));
    box.replaceChildren(grid(T('fp_mine'), mine.map((id) => tile(id))), grid(here.length ? landName(code) : '', here.map((id) => tile(id))), grid(T('fp_groups'), Folks.groups.map(door)), grid(T('fp_korea'), kr.map((id) => tile(id))), grid(T('fp_world'), fresh(Folks.world()).map((id) => tile(id))), grid(T('fp_things'), fresh(Folks.things()).map((id) => tile(id))));
  }
  const paint = () => Reach.hold(w, draw, () => inp);
  w.append(inp, top, box); draw(); return w;
}

// ---------- 언제 · 누구 적기: 담은 날이 늘 그날은 아니다. 날짜와 나오는 사람을 고친다 ----------
const d = el('dialog'); d.id = 'record'; document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
let back = null, home = null;
d.addEventListener('close', () => { d.replaceChildren(); const f = back, h = home; back = home = null; f?.(); if (h) Reach.back(h, true); });
const z = (n) => String(n).padStart(2, '0'), ymd = (t) => { const x = new Date(t); return x.getFullYear() + '-' + z(x.getMonth() + 1) + '-' + z(x.getDate()); }, FROM = '1980-01-01';
// 날짜만 바꾼다. 시각은 그대로 두어 같은 날의 차례가 지켜진다
const onDay = (day, was) => { const [y, m, k] = day.split('-').map(Number), w = new Date(was); return Math.min(Date.now(), new Date(y, m - 1, k, w.getHours(), w.getMinutes(), w.getSeconds()).getTime()); };
export async function record({ at = Date.now(), people = [], near = [] }, done) {
  await ready; let land = ''; try { land = await Promise.race([account.myCountry(), new Promise((r) => setTimeout(r, 1500, ''))]); } catch { /* 나라를 못 읽으면 한국 이름부터 보인다 */ }
  let when = at; const on = people.filter((id) => People.knows(id)), head = el('header'), body = el('div', 'rcBody'), foot = el('footer'), days = el('div', 'rcDays'), date = el('input'), h2 = el('h2', '', T('rc_title'));
  h2.id = 'recordTitle'; h2.tabIndex = -1; d.setAttribute('aria-labelledby', h2.id); date.type = 'date'; date.min = FROM; date.max = ymd(Date.now()); date.ariaLabel = T('rc_date');
  const paint = () => { const t = ymd(when); date.value = t; days.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.d === t))); };
  for (const [k, t] of [[0, 'rc_today'], [1, 'rc_day1'], [2, 'rc_day2']]) { const x = new Date(); x.setDate(x.getDate() - k); const v = ymd(x), b = button('', T(t), () => { when = onDay(v, at); paint(); }); b.dataset.d = v; days.append(b); }
  date.onchange = () => { if (/^\d{4}-\d\d-\d\d$/.test(date.value) && date.value >= FROM && date.value <= date.max) when = onDay(date.value, at); paint(); }; days.append(date);
  head.append(h2, button('mnX', '✕', () => d.close(), T('close')));
  body.append(el('h3', '', T('rc_when')), days, el('h3', '', T('gt_who')), FolkPick(on, { land, near }));
  foot.append(button('yes', T('rc_save'), () => { d.close(); done({ at: when, people: on.slice(0, 6) }); })); paint(); d.replaceChildren(head, body, foot);
  if (!d.open) { home = Reach.mark(() => document.getElementById('seeMenu')); back = Limo51.hush(); d.showModal(); } body.scrollTop = 0; h2.focus({ preventScroll: true });
}
// 지금 보는 내 순간의 언제 · 누구. 트리에서의 차례는 그대로다
export function jot(t, m) {
  if (!t?.key || !t.mine || t.mix || !Store.nick || !m) return false;      // 내 트리에서만 연다
  const mates = [...new Set(t.moments.flatMap((x) => People.wide(x, t)))];
  void record({ at: m.at || Date.now(), people: People.wide(m, t), near: mates }, async (v) => {
    const save = v.people.filter((id) => !Folks.only(id)), here = v.people.filter((id) => Folks.only(id));
    try { await account.change(t.key, m.momentKey, { at: v.at, people: save }); People.note(m.momentKey, here); await Store.load(); if (TreePage.tree?.key === t.key) await TreePage.refresh(); LT.toast(T('rc_saved')); } catch { LT.toast(T('pleaseTryAgain')); }
  });
}
