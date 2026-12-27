// 내 마음의 기록(18-12): 한 사람에게 빠진 날들. 모양 · 자리 · 글은 확정 디자인 v7.12 의 folks.js(Journey) 그대로다. 나의 공간에서 얼굴이나 [내 통계 보기]를 누를 때 받는다.
//   내 순간의 날짜 · 느낌 · 메모만 읽고 센다. 세는 것이지 짐작하지 않는다. 사람마다 세는 셈은 Space51.fell 한 벌이고 AI 창의 통계와 함께 쓴다.
//   자주 쓴 말은 메모에서 이 화면 안에서만 센다. 이 창이 서버에 묻는 것은 '러비들 사이에서 나는'의 사람 번호 하나뿐이고, 내 순간의 수는 보내지 않는다.
//   디자인과 다른 것: 갈 화면이 아직 없는 [느낌 고르기]는 없다
//   · 남의 느낌은 공개되지 않아 견주는 것은 러브트리가 골라 둔 순간뿐이다.
import { split } from './limo-find.mjs';

// 이 창에서만 쓰는 말. 첫 화면이 받지 않게 창을 열 때 함께 온다
for (const [k, s] of Object.entries({
 jr_title: "{x} 러비들 사이에서 나는",
 jr_zero: "공개한 트리가 있는 다른 {x} 러비가 아직 없어. 둘이 더 모이면 순위가 열려.",
 jr_one: "공개한 트리가 있는 {x} 러비가 아직 한 명이야. 둘이 더 모이면 순위가 열려.",
 jr_first: "{all}명 가운데 {x} 러비야!",
 jr_nth: "{all}명 가운데 {x} 순서로 {n}번째야",
 jr_best_n: "가장 많이 담은",
 jr_best_notes: "글을 가장 많이 남긴",
 jr_best_likes: "마음을 가장 많이 받은",
 jr_best_grow: "30개를 가장 빨리 모은",
 jr_best_days: "가장 오래 좋아한",
 jr_best_fans: "팔로워가 가장 많은",
 jr_days: "빠진 지",
 jr_grow: "30개를 모으기까지",
 jr_n: "담은 순간",
 jr_notes: "남긴 글",
 jr_likes: "받은 마음",
 jr_fans: "팔로워",
 jr_v_days: "{n}일째",
 jr_v_grow: "{n}일",
 jr_v_n: "{n}개",
 jr_v_notes: "{n}개",
 jr_v_likes: "{n}개",
 jr_v_fans: "{n}명",
 jr_left: "아직 {n}개 남았어",
 jr_rank: "{n}등",
 jr_yet: "아직",
 jr_aim: "순간 {n}개만 더 담으면 한 계단 올라가",
 jr_top: "가장 많이 담은 러비",
 jr_foot: "다른 러비는 공개한 순간만 세었어"
})) (globalThis.LT_LANG_FALLBACK?.ko || LANG)[k] ??= s;

const { el, button } = LT, { tints, mood, feelName } = Feel51, { fell, crowd } = Space51, call = People.call, DAY = 864e5;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/journey.css'; l.onload = l.onerror = ok; document.head.append(l); });
const d = el('dialog'); d.id = 'journey'; document.body.append(d);
let home = null, wake = null, then = null;
d.addEventListener('close', () => { d.replaceChildren(); const h = home, w = wake, f = then; home = wake = then = null; if (f) { f(); return; } if (h) Reach.back(h, true); w?.(); });
d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); addEventListener('popstate', () => { if (d.open) d.close(); });
const away = (f) => { then = f; d.close(); };

// ---------- 글과 날 ----------
const end = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 44032; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
const tongue = { ko: 'ko-KR', pt: 'pt-BR' }[Lang.now] || Lang.now, day0 = (t) => new Date(t).setHours(0, 0, 0, 0), md = (t) => { const x = new Date(t); return (x.getMonth() + 1) + '.' + x.getDate(); };
const say = (t) => { const k = Math.round((day0(Date.now()) - day0(t)) / DAY), x = new Date(t); return k === 0 ? T('jn_today') : k === 1 ? T('jn_yesterday') : x.toLocaleDateString(tongue, { ...(x.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), month: 'long', day: 'numeric' }); };
const line = (m) => String(m.memo || m.note || '').replace(/\s*\n\s*/g, ' ').trim(), topOf = (n) => (Math.max(...n) ? n.indexOf(Math.max(...n)) : -1);
// 두 번 넘게 쓴 말 다섯까지. 그 사람의 이름은 뺀다.
function wordsOf(g) {
  const skip = People.name(g.id).toLowerCase().split(' '), n = new Map();
  for (const x of g.list) for (const w of new Set(split(line(x.m)).words.map((a) => a.alt[0]))) if (w.length > 1 && !skip.some((s) => w.includes(s))) n.set(w, (n.get(w) || 0) + 1);
  return [...n].filter((x) => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0]);
}

// ---------- 그림 ----------
// 날마다 본 영상: 네모 하나가 순간 하나, 색은 느낌. 두 달이 넘으면 달마다
function chart(g) {
  const w = el('div', 'jnChart'), month = g.days > 62, cols = [], first = g.list[0].at, last = g.list.at(-1).at;
  if (month) { let x = new Date(new Date(first).getFullYear(), new Date(first).getMonth(), 1); while (x <= last) { const y = x.getFullYear(), m = x.getMonth(); cols.push([x.toLocaleDateString(tongue, { month: 'short' }), g.list.filter((i) => { const t = new Date(i.at); return t.getFullYear() === y && t.getMonth() === m; })]); x = new Date(y, m + 1, 1); } }
  else for (let i = 0; i < g.days; i++) { const t = new Date(day0(first) + DAY / 2 + i * DAY); cols.push([md(t), g.by.get(day0(t)) || []]); }
  const most = Math.max(1, ...cols.map((c) => c[1].length)), step = Math.ceil(cols.length * 40 / (Math.min(innerWidth, 780) - 50)); w.style.setProperty('--h', Math.max(5, Math.min(22, 130 / most)) + 'px');
  w.append(...cols.map(([t, l], i) => {
    const c = el('div', 'jnCol' + (l.length ? '' : ' none')), s = el('span');
    if (month || most > 12) {
      const n = [0, 0, 0, 0, 0, 0]; for (const x of l) n[Math.min(5, mood(x.m))]++; c.classList.add('tower'); s.style.height = (l.length ? Math.max(8, l.length / most * 130) : 0) + 'px';
      s.append(...n.map((v, k) => [v, k < 5 ? tints[k] : '']).filter((x) => x[0]).map(([v, cl]) => { const b = el('i'); b.style.flex = String(v); if (cl) b.style.background = cl; return b; }));
    } else s.append(...l.map((x) => { const b = el('i'), k = mood(x.m); if (k < 5) b.style.background = tints[k]; return b; }));
    c.append(el('em', '', l.length ? String(l.length) : ''), s, el('small', '', i % step ? '' : t)); c.title = t + ' · ' + T('itemsN', l.length); return c;
  }));
  w.setAttribute('role', 'img'); w.ariaLabel = cols.filter((c) => c[1].length).map(([t, l]) => t + ' ' + l.length).join(', '); return w;
}
const pct = (n) => { const s = n.reduce((a, b) => a + b, 0); return n.map((c) => (s ? Math.round(c / s * 100) : 0)); };
// 느낌 띠: 전체를 100 으로 놓고 칸의 너비로 보인다
function strip(n) {
  const w = el('div', 'jnStrip'), p = pct(n), bar = el('div'), key = el('p');
  [0, 1, 2, 3, 4].filter((k) => n[k]).sort((a, b) => n[b] - n[a]).forEach((k) => { const s = el('i', '', p[k] >= 14 ? p[k] + '%' : ''), t = el('span', '', feelName(k) + ' ' + n[k]); s.style.cssText = '--c:' + tints[k] + ';flex:' + n[k]; t.style.setProperty('--c', tints[k]); bar.append(s); key.append(t); });
  bar.setAttribute('aria-hidden', 'true'); w.append(bar, key); return w;
}
// 둘을 견줄 때: 가운데 느낌 이름, 왼쪽과 오른쪽으로 뻗는 막대. 순간 수가 달라도 견줄 수 있게 비율로 보인다
function duel(a, b, na, nb) {
  const w = el('div', 'jnDuel'), A = pct(a), B = pct(b), most = Math.max(1, ...A, ...B), head = el('div', 'jnDuelTop'); head.append(el('b', '', na), el('span'), el('b', '', nb)); w.append(head);
  [0, 1, 2, 3, 4].filter((k) => a[k] || b[k]).sort((x, y) => B[y] + A[y] - A[x] - B[x]).forEach((k) => {
    const r = el('div', 'jnDuelRow' + (Math.abs(A[k] - B[k]) <= 8 ? ' near' : '')), side = (v, c) => { const s = el('span', c), i = el('i'); i.style.cssText = '--c:' + tints[k] + ';--w:' + Math.max(v ? 5 : 0, v / most * 100) + '%'; if (c === 'l') s.append(el('em', '', v + '%'), i); else s.append(i, el('em', '', v + '%')); return s; };
    r.append(side(A[k], 'l'), el('b', '', feelName(k)), side(B[k], 'r')); w.append(r);
  });
  return w;
}
const none = (id) => { const w = el('div', 'jnNo'); w.append(el('span', '', T('hb_fellNone', { x: end(end(call(id), '이', ''), '은', '는') }))); return w; };
const pic = (m) => { const i = LT.pic(el('img'), { ...m, thumb: true }); i.alt = ''; return i; };
function row(m, title, sub, act) {
  const b = button('jnRow', '', act), t = el('span'), k = mood(m), s = el('small', '', [k < 5 ? feelName(k) : '', sub].filter(Boolean).join(' · ')); if (k < 5) s.style.setProperty('--c', tints[k]);
  t.append(el('b', '', title), s); b.append(pic(m), t); return b;
}
const mineRow = (x) => row(x.m, line(x.m) || x.m.videoTitle || T('moments'), '', () => away(() => LT.go('/tree?t=' + encodeURIComponent(x.t.key), { at: x.m.momentKey, play: true })));
const sect = (t, ...n) => { const s = el('section'); s.append(el('h3', '', t), ...n.filter(Boolean)); return s; };
const face = (p, n, act) => { const b = button('jnFace', '', act), m = fell(p).list.at(-1)?.m; b.append(m ? pic(m) : el('i'), el('b', '', call(p)), el('small', '', T('itemsN', n))); return b; };

// ---------- 화면 셋: 사람 고르기 · 한 사람 · 둘 비교 ----------
function put(title, back, body) {
  const h = el('header'), t = el('h2', '', title); t.id = 'journeyTitle'; t.tabIndex = -1; d.setAttribute('aria-labelledby', t.id); if (back) h.append(button('jnBack', '‹', back, T('goBack')));
  h.append(t, button('mnX', '✕', () => d.close(), T('close'))); d.replaceChildren(h, body); if (!d.open) { home = Reach.mark(() => document.querySelector('.jnAll')); wake = Limo51.hush(); d.showModal(); } body.scrollTop = 0; t.focus({ preventScroll: true });
}
export function open(id = '') {
  if (!Store.nick) return; const ps = crowd(); if (id) { page(id); return; }
  if (!ps.length) { LT.toast(T('jn_noWho')); return; } if (ps.length === 1) { page(ps[0][0]); return; }
  const b = el('div', 'jnBody'), g = el('div', 'jnWho'); g.append(...ps.slice(0, 24).map(([p, n]) => face(p, n, () => page(p, () => open())))); b.append(el('p', 'jnLead', T('jn_pick')), g); put(T('jn_title'), null, b);
}
function page(id, back = null) {
  const g = fell(id), x = end(call(id), '이', ''), n = g.list.length; if (!n) { LT.toast(T('jn_none', { x })); return; }
  const b = el('div', 'jnBody'), k = topOf(g.feels), facts = el('dl', 'jnFacts'), acts = el('div', 'jnActs'), words = wordsOf(g), [when, most] = [g.peak[0], g.peak[1].length];
  const fact = (a, v) => { if (!v) return; const w = el('div'); w.append(el('dt', '', a), el('dd', '', v)); facts.append(w); };
  fact(T('jn_first'), say(g.list[0].at)); fact(T('jn_peak'), most > 1 ? md(when) + ' · ' + T('itemsN', most) : ''); fact(T('jn_feel'), k < 0 ? '' : feelName(k) + ' ' + g.feels[k]); fact(T('jn_words'), words.join(', '));
  const show = (file) => void import('/v51/' + file + '.mjs').then((m) => m.open(id), () => LT.toast(T('listLoadFailed')));
  if (n > 2) acts.append(button('yes', T('mv_open'), () => away(() => show('movie'))));
  if (n > 1) acts.append(button('line', T('st_see'), () => away(() => void Storybook.mine(id))));
  acts.append(button('line', T('bg_open'), () => show('brag')));
  acts.append(button('line', T('jn_gather'), () => away(() => void import('/v51/maker.js').then((m) => m.gather([id]), () => LT.toast(T('listLoadFailed')))))); if (crowd().some(([p]) => p !== id)) acts.append(button('line', T('jn_versus'), () => pick(id, back)));
  const lead = [T('hb_fell', { d: say(g.list[0].at), s: g.days > 1 ? T('hb_fellSpan', { n: g.days }) + ' ' : '', n }), most > 2 && T('hb_fellPeak', { d: say(when), n: most }), g.memos && T('hb_fellMemo', { n: g.memos })].filter(Boolean).join(' ');
  b.append(el('p', 'jnTell', lead), k >= 0 ? sect(T('gt_feel'), strip(g.feels)) : none(id), sect(T(g.days > 62 ? 'jn_months' : 'jn_days'), chart(g)), facts, acts);
  const slot = el('div'); b.append(slot); void rivals(id, g, slot);
  // 그날그날: 열네 날씩
  const log = el('div', 'jnLog'), all = [...g.by], more = button('jnMore', T('readMore'), () => fill()); let shown = 0;
  function fill() { const part = all.slice(shown, shown + 14); log.append(...part.map(([t, l]) => { const s = el('section', 'jnDay'), no = Math.round((t - day0(g.list[0].at)) / DAY) + 1; s.append(el('h4', '', say(t)), el('small', '', no === 1 ? T('jn_first') : T('jn_nth', no)), ...l.map(mineRow)); return s; })); shown += part.length; more.hidden = shown >= all.length; }
  fill(); b.append(sect(T('jn_log'), log, more)); void others(id, g, b); put(T('hb_fellQ', { x, n: g.days }), back, b);
}
// ---------- 같은 사람에게 빠진 러비들 사이에서 나는 ----------
// 다른 러비의 것은 서버가 공개한 순간만 센 수이고, 내 것은 이 화면에서 센다(내 순간의 수는 보내지 않는다). 받은 마음과 팔로워만 서버의 수다.
const RV = [['days', 1], ['grow', -1], ['n', 1], ['notes', 1], ['likes', 1], ['fans', 1]], BEST = ['n', 'notes', 'likes', 'grow', 'days', 'fans'];
async function rivals(id, g, slot) {
  if (Folks.only(id)) return;      // 직접 적은 이름은 이 기기에만 있다
  let got = null; try { got = await Pool.fans(id); } catch { /* 못 읽으면 자리를 만들지 않는다 */ } if (!got || !slot.isConnected) return;
  const x = end(call(id), '이', ''), s = el('section', 'rvBox'), now = Date.now(), gap = (a, b) => Math.round((day0(b) - day0(a)) / DAY) + 1, at = (i) => g.list[i].at; s.append(el('h3', '', T('jr_title', { x })));
  if (!got.rows) { s.append(el('p', 'rvSay', T(got.others ? 'jr_one' : 'jr_zero', { x }))); slot.replaceWith(s); return; }
  const mine = { n: g.list.length, days: gap(at(0), now), grow: g.list.length >= 30 ? gap(at(0), at(29)) : 0, notes: g.list.filter((i) => i.m.memo || i.m.note).length, likes: got.me.likes, fans: got.me.fans };
  const rows = RV.map(([k, way]) => {
    const o = got.rows[k], me = mine[k], name = T(`jr_${k}`); if (k === 'grow' && !me) return { k, name, none: T('jr_left', { n: 30 - mine.n }) }; if (!me && !o.some(Boolean)) return null;
    return { k, name, me, o, all: o.length + 1, rank: 1 + o.filter((v) => (way > 0 ? v > me : v < me)).length, up: Math.min(...o.filter((v) => v > me)) };
  }).filter(Boolean), best = rows.filter((r) => r.rank && r.me).sort((a, b) => a.rank - b.rank || BEST.indexOf(a.k) - BEST.indexOf(b.k))[0];
  if (best) s.append(el('p', 'rvSay', T(best.rank === 1 ? 'jr_first' : 'jr_nth', { all: best.all, x: T(`jr_best_${best.k}`), n: best.rank })));
  const w = el('div', 'rvRows'); w.append(...rows.map((r) => {
    const e = el('div', 'rvRow'); if (r.none) { e.append(el('b', '', r.name), el('span', 'rvNone', r.none)); return e; }
    const l = el('span', 'rvLine'), v = [...r.o, r.me], lo = Math.min(...v), hi = Math.max(...v), put = (q, c = '') => { const i = el('i', c); i.style.left = (hi === lo ? 50 : 4 + (r.k === 'grow' ? hi - q : q - lo) / (hi - lo) * 92) + '%'; l.append(i); };
    l.setAttribute('aria-hidden', 'true'); r.o.slice(0, 60).forEach((q) => put(q)); put(r.me, 'me');
    e.append(el('b', '', r.name), el('strong', '', T(`jr_v_${r.k}`, { n: r.me })), l, el('em', r.rank === 1 && r.me ? 'top' : '', r.me ? T('jr_rank', { n: r.rank }) : T('jr_yet'))); return e;
  })); s.append(w);
  const aim = rows.find((r) => r.k === 'n'); if (aim?.rank > 1) s.append(el('p', 'rvAim', T('jr_aim', { n: aim.up - aim.me + 1 })));
  const top = el('div', 'rvTop'); top.append(...got.top.map((p) => { const b = button('', '', () => away(() => LT.go('/lovee?n=' + encodeURIComponent(p.handle)))), i = Lovee.avatar(p.handle); b.append(i, el('span', '', p.handle), el('small', '', T('itemsN', p.n))); return b; }));
  s.append(el('p', 'rvWho', T('jr_top')), top, el('p', 'rvFoot', T('jr_foot'))); slot.replaceWith(s);
}
// 러브트리가 골라 둔 순간과 견준다. 추천 트리의 말은 한국어뿐이라 한국어 화면에서만 나온다.
async function others(id, g, b) {
  if (Lang.now !== 'ko') return; await Limo51.shelfReady(); if (!b.isConnected) return;
  const use = Limo51.shelf().filter((r) => Folks.hit(id, People.wide(r.m, r.t))); if (use.length < 3) return;
  const n = [0, 0, 0, 0, 0]; for (const r of use) { const k = mood(r.m); if (k < 5) n[k]++; } const a = topOf(n), k = topOf(g.feels); if (a < 0) return;
  const ids = new Map(g.list.map((x) => [x.m.id, x])), same = use.filter((r) => ids.has(r.m.id) && (r.m.note || mood(r.m) < 5)).slice(0, 3);
  const s = sect(T('jn_shelf'), k >= 0 && el('p', 'jnSame', a === k ? T('jn_shelfSame', { x: feelName(a) }) : T('jn_shelfOther', { a: feelName(k), b: feelName(a) })), k >= 0 ? duel(g.feels, n, T('jn_me'), T('lovetreePick')) : strip(n));
  for (const r of same) { const f = mood(r.m); s.append(row(r.m, T(f < 5 && f === mood(ids.get(r.m.id).m) ? 'jn_sameHeart' : 'jn_otherHeart'), r.m.note, () => away(() => LT.go('/tree?g=' + encodeURIComponent(r.t.key), { at: r.m.momentKey, play: true })))); }
  b.append(s);
}
function pick(id, back) {
  const b = el('div', 'jnBody'), w = el('div', 'jnWho'); w.append(...crowd().filter(([p]) => p !== id).slice(0, 24).map(([p, n]) => face(p, n, () => versus(id, p, back)))); b.append(el('p', 'jnLead', T('jn_with', { x: end(end(call(id), '이', ''), '과', '와') })), w); put(T('jn_versus'), () => page(id, back), b);
}
function versus(a, c, back) {
  const A = fell(a), C = fell(c), wa = wordsOf(A), wc = wordsOf(C), w = el('div', 'jnTwo'), b = el('div', 'jnBody'), ka = topOf(A.feels), kc = topOf(C.feels), both = wa.filter((x) => wc.includes(x)), of = (p) => end(end(call(p), '이', ''), '은', '는');
  w.append(...[[A, wa], [C, wc]].map(([g, words]) => { const s = el('section'), m = g.list[0].m; s.append(pic(m), el('h3', '', call(g.id)), el('p', 'jnLead', T('sp_days', g.days) + ' · ' + T('momentsN', g.list.length)), el('small', '', T('jn_start')), el('p', 'jnFirst', say(g.list[0].at) + (line(m) ? '\n“' + line(m).slice(0, 60) + '”' : ''))); if (words.length) s.append(el('small', '', T('jn_words')), el('p', 'jnFirst', words.join(', '))); return s; }));
  if (ka >= 0 && kc >= 0) b.append(el('p', 'jnSame', ka === kc ? T('jn_bothSame', { x: feelName(ka) }) : T('jn_bothOther', { a: of(a), fa: feelName(ka), b: of(c), fb: feelName(kc) })));
  b.append(w, ka >= 0 && kc >= 0 ? duel(A.feels, C.feels, call(a), call(c)) : none(ka < 0 ? a : c)); if (both.length) b.append(el('p', 'jnSame', T('jn_bothWords', { x: both.join(', ') }))); put(call(a) + ' · ' + call(c), () => pick(a, back), b);
}
