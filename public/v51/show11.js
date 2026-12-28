// 최애 발표회(디자인 11판 pitch.js, #3376): 팬들이 하는 발표처럼, 하얀 화면에 한 장씩 눌러 넘기며 소개한다.
//   글과 사진은 내가 담은 순간 · 고른 느낌 · 적은 속마음에서만 온다(AI 를 쓰지 않는다). 글은 눌러서 고칠 수 있고, 고친 것은 이 기기에만 남으며 나가면 keep.js 가 비운다.
//   유튜브 규칙: 영상 위에는 아무것도 얹지 않는다. 발표하는 친구와 말풍선은 늘 화면 바깥이나 영상 옆에 선다. 재생기는 하나다.
import { sheet, hill, end } from './report-core.js';
import * as Scenes from './scenes11.js';
import { PitchWords as W } from './show11-words.js';
const { Gone } = Scenes, css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/show11.css') });
export const ready9 = Promise.all([new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); }), Scenes.ready9]);
const { el, button } = LT, { mood, tints } = Feel51, KEY = 'pitch11', INKS = [['paper', '하얀 화면'], ['board', '칠판'], ['color', '친구 색']];
// 전체 화면은 dialog 를 받지 않아, 창 안의 칸(#pitch)을 가득 채운다
const dlg = el('dialog'), box = el('section'); dlg.id = 'pitchBox'; dlg.setAttribute('aria-label', '최애 발표회'); box.id = 'pitch'; box.tabIndex = -1; dlg.append(box); document.body.append(dlg);
const film = el('div', 'ptFilm'), calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
let kind = 'fan', lang = 'ko', S = null, at = 0, step = 0, editing = false, P = null, timer = 0, screen, foot, who, bub, count, back = null;
const long = (t) => W.DATE[lang][0](t), said = Scenes.said, yt = (x) => /^[\w-]{11}$/.test(x.m.id) && (!x.m.kind || x.m.kind === 'youtube');
const look = () => (INKS.some((i) => i[0] === readLocal('pitchInk')) ? readLocal('pitchInk') : 'paper');
// 고친 글 · 뺀 장 · 더한 장 · 바꾼 영상: 사람마다, 말과 발표 종류마다
const book = () => { const v = readJson(KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }, key = () => S.id + (kind === 'fan' && lang === 'ko' ? '' : '.' + lang + '.' + kind);
const mine = () => { const v = book()[key()] || {}; return { text: v.text || {}, off: v.off || [], add: v.add || [], clip: v.clip || {} }; }, keep = (f) => { const v = mine(), b = book(); f(v); b[key()] = v; storeLocal(KEY, JSON.stringify(b)); };
const once = (l) => { const s = new Set(); return l.filter((x) => !s.has(x.m.id) && s.add(x.m.id)); }, spread = (l, n) => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor((i + 0.5) * l.length / n)])), rich = (l) => [...l].sort((a, b) => (b.m.memo ? 2 : 0) + (b.m.whole ? 0 : 1) - (a.m.memo ? 2 : 0) - (a.m.whole ? 0 : 1));

// ---------- 장 만들기 ----------
function build(id) {
  const g = sheet(id), ko = lang === 'ko', nm = ko ? end(g.name, '이', '') : Folks.call(id, lang)[1], full = ko ? People.name(id) : Folks.call(id, lang)[0], K = W[lang][kind], [na, ns] = K.num(g), all = g.list.filter((x) => !x.m.out && yt(x)), L = all.filter((x) => !Gone.has(x.m.id)), T0 = L[0] || all[0];
  const out = [{ k: 'title', id: 'title', a: K.a, t: full, s: K.by(Store.nick) }, { k: 'say', id: 'when', t: K.when(g.first.at) }, ...(T0 ? [{ k: 'clip', id: 'first', t: K.first, x: T0 }] : []), { k: 'num', id: 'num', a: na, n: g.n, s: ns }], used = new Set(T0 ? [T0.m.id] : []);
  if (K.graph && g.since > 2 && g.active > 1) out.push({ k: 'graph', id: 'graph', t: K.graph, g });
  const feels = [0, 1, 2, 3, 4].filter((k) => g.feels[k]).sort((a, b) => g.feels[b] - g.feels[a]).slice(0, 3), strong = g.felt >= 3 && g.felt / g.n >= 0.15;
  if (strong) {
    out.push({ k: 'why', id: 'why', t: K.why(nm, feels.length), l: feels.map((k) => [K.w[k], ko ? g.feels[k] + '번' : '×' + g.feels[k], k]) });
    feels.forEach((k, i) => {
      const l = once(L.filter((x) => mood(x.m) === k)); if (!l.length) return; const r = rich(l.filter((x) => !used.has(x.m.id)))[0] || l[0], q = rich(l).find((x) => x.m.memo && x !== r); used.add(r.m.id); if (q) used.add('q' + said(q.m));
      out.push({ k: 'reason', id: 'r' + k, no: K.no(i + 1), t: K.w[k], c: tints[k], p: spread(l, 4), q: q ? said(q.m) : '' }, { k: 'clip', id: 'c' + k, t: K.clip, x: r });
    });
  } else { out.push({ k: 'say', id: 'mute', t: K.mute }); spread(once(L).filter((x) => !used.has(x.m.id)), 3).forEach((x, i) => out.push({ k: 'clip', id: 'v' + i, t: K.clip, x })); }
  const wall = g.best > 4 ? spread(once(g.peak[1].filter(yt)).filter((x) => !Gone.has(x.m.id)), 12) : []; if (wall.length) out.push({ k: 'wall', id: 'wall', t: K.wall(g.peak[1][0].at, g.best), p: wall });
  if (g.words.length > 1) out.push({ k: 'words', id: 'words', t: K.words, l: g.words.map((w) => w[0]) });
  const last = [...g.list].reverse().filter((x) => x.m.memo && !used.has('q' + said(x.m)) && !out.some((o) => o.k === 'clip' && o.x === x)).sort((a, b) => Math.min(60, said(b.m).length) - Math.min(60, said(a.m).length))[0]; if (last) out.push({ k: 'quote', id: 'quote', a: K.quote, t: said(last.m).slice(0, 160) });
  out.push({ k: 'end', id: 'end', t: K.end, s: K.bye(nm, g, Store.nick) }); return { g, out, nm };
}
function lay() {
  const v = mine(), l = [];
  for (const x of S.all) { if (x.k === 'clip') { x.x0 ??= x.x; x.x = v.clip[x.id] && Scenes.unpack(S.id, [v.clip[x.id]])?.[0] || x.x0; } if (!v.off.includes(x.id)) l.push(x); for (const a of v.add) if (a.after === x.id) l.push({ k: 'say', id: a.id, t: W.OWN[lang], own: true }); }
  S.list = l;
}

// ---------- 글: 고치기를 켜면 그 자리에서 바로 고친다 ----------
const words = (tag, cls, g, f, t) => {
  const v = mine().text[g.id + '.' + f], w = el(tag, cls, v ?? t); w.dataset.f = f;
  if (editing) { w.contentEditable = 'plaintext-only'; w.spellcheck = false; w.setAttribute('role', 'textbox'); w.oninput = () => keep((x) => { x.text[g.id + '.' + f] = w.textContent.slice(0, 200); }); w.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter' && !e.isComposing) { e.preventDefault(); w.blur(); } }; }
  return w;
};
const photo = (x, i = 0) => { const f = el('figure', 'ptPic'), p = el('img'); p.alt = ''; p.src = 'https://i.ytimg.com/vi/' + x.m.id + '/mqdefault.jpg'; if (x.m.vertical) f.classList.add('up'); f.style.setProperty('--i', i); p.onerror = () => f.remove(); p.onload = () => { if (p.naturalWidth <= 120) f.remove(); }; f.append(p); return f; };
const brag = (id) => void import('/v51/brag11.js').then(async (m) => { await m.ready; m.open(id); }, () => LT.toast(T('listLoadFailed')));
const VIEW = {
  title(v, g) { v.append(words('p', 'ptSmall', g, 'a', g.a), words('h1', 'ptHuge', g, 't', g.t), words('p', 'ptBy', g, 's', g.s)); },
  say(v, g) { v.append(words('h2', 'ptSay' + (g.t.length > 22 ? ' ptMuch' : ''), g, 't', g.t)); },
  num(v, g) {
    const n = el('b', 'ptNum', '0'), t0 = performance.now(), run = () => { if (!n.isConnected) return; const k = calm() ? 1 : Math.min(1, (performance.now() - t0) / 1100); n.textContent = Math.round(g.n * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(run); };
    const near = g.s.length < 4, u = words(near ? 'span' : 'p', near ? 'ptUnit' : 'ptSmall', g, 's', g.s), w = el('div'); w.append(n, ...(near ? [u] : [])); v.append(words('p', 'ptSmall', g, 'a', g.a), w, ...(near ? [] : [u])); requestAnimationFrame(run);
  },
  why(v, g) { const l = el('ol', 'ptWhy'); v.append(words('h2', 'ptHead', g, 't', g.t), l); l.append(...g.l.map(([w, n, k], i) => { const x = el('li', 'ptStep'); x.style.setProperty('--c', tints[k]); x.append(el('i', '', String(i + 1)), words('b', '', g, 'l' + i, w), el('span', '', n)); return x; })); },
  reason(v, g) { const p = el('div', 'ptPics n' + g.p.length), h = words('h2', 'ptHead', g, 't', g.t), t = el('div', 'ptTop'); h.style.setProperty('--c', g.c); h.classList.add('ptMark'); t.append(el('small', '', g.no), h); p.append(...g.p.map(photo)); v.append(t, p); talk(g.q); },
  clip(v, g) { const s = el('div', 'ptSlot' + (g.x.m.vertical ? ' up' : '')); v.append(words('h2', 'ptHead', g, 't', g.t), s, el('small', 'ptDate', long(g.x.at))); v.classList.toggle('side', !!g.x.m.vertical); talk(said(g.x.m)); play(g, s); },
  wall(v, g) { const p = el('div', 'ptWall'), n = g.p.length; p.style.setProperty('--n', n < 5 ? 2 : n < 7 ? 3 : n < 9 ? 4 : n < 11 ? 5 : 4); p.append(...g.p.map(photo)); v.append(words('h2', 'ptHead', g, 't', g.t), p); },
  graph(v, g) { v.append(words('h2', 'ptHead', g, 't', g.t), hill(g.g, ...W.HILL[lang], W.DATE[lang][1])); },
  words(v, g) { const w = el('div', 'ptWords'); v.append(words('h2', 'ptHead', g, 't', g.t), w); w.append(...g.l.map((t, i) => { const b = words('b', 'ptPop', g, 'l' + i, t); b.style.setProperty('--i', i); return b; })); },
  quote(v, g) { v.append(words('p', 'ptSmall', g, 'a', g.a), words('blockquote', g.t.length > 60 ? 'ptMuch' : '', g, 't', g.t)); },
  end(v, g) { const a = el('div', 'ptActs'), id = S.id, B = W.END[lang]; a.append(...(lang === 'ko' ? [button('yes', '성적표 자랑하기', () => brag(id))] : []), button(lang === 'ko' ? 'line' : 'yes', B[0], () => pick()), button('line', B[1], () => go(0))); v.append(words('h1', 'ptSay', g, 't', g.t), words('p', 'ptBy', g, 's', g.s), a); }
};
// 친구의 말풍선: 그 순간에 내가 적은 속마음
const talk = (t) => { const s = String(t || '').slice(0, 110); bub.textContent = s; bub.hidden = !s; };

// ---------- 영상: 재생기는 하나 ----------
const clip = (m) => { const real = !m.whole && m.end > m.start, s = m.start || 0; return { ...m, start: s, hit: s, end: real ? Math.min(m.end, s + 25) : s + 20, whole: false }; };
function play(g, s) {
  clearTimeout(timer); s.append(film); P ??= makePlayer(film, { focusBack: () => box, state() {}, end() {}, fail: (c) => { const g = S?.list[at]; if (g?.k === 'clip') Gone.failed(g.x.m.id, c); setTimeout(gone, 0); }, tick() { if (P?.playing()) clearTimeout(timer); } });
  void P.play(clip(g.x.m)); timer = setTimeout(gone, 8000);
}
// 볼 수 없는 영상: 같은 느낌의 다른 순간으로 한 번씩 바꾼다. 더 없으면 그 장을 뺀다
function gone() {
  clearTimeout(timer); const g = S?.list[at]; if (!g || g.k !== 'clip' || box.dataset.k !== 'clip' || P?.playing()) return; S.dead.add(g.x.m.id); const k = mood(g.x.m);
  const n = S.g.list.find((x) => !x.m.out && yt(x) && !Gone.has(x.m.id) && !S.dead.has(x.m.id) && !S.all.some((y) => y.x === x) && (k > 4 || mood(x.m) === k));
  if (n && S.dead.size < 6) { g.x = n; go(at, true); } else { S.all = S.all.filter((x) => x !== g); lay(); LT.toast('볼 수 없는 영상이라 그 장은 넘어갔어요'); go(Math.min(at, S.list.length - 1), true); }
}
const rest = () => { clearTimeout(timer); P?.drop(); };

// ---------- 넘기기 ----------
export function go(i, again) {
  if (!S?.list) return; rest(); at = Math.max(0, Math.min(S.list.length - 1, i)); step = 0; const g = S.list[at], v = el('div', 'ptPage pt-' + g.k), lose = screen.contains(document.activeElement); box.dataset.k = g.k; talk(''); screen.replaceChildren(v); VIEW[g.k](v, g);
  const st = [...v.querySelectorAll('.ptStep')]; if (editing || calm()) st.forEach((x) => x.classList.add('on')); count.textContent = (at + 1) + ' / ' + S.list.length; foot.style.setProperty('--w', (at + 1) / S.list.length * 100 + '%'); box.classList.toggle('editing', editing); S.off.hidden = !editing || at === 0 || g.k === 'end'; S.clipB.hidden = g.k !== 'clip';
  if (!again && !calm()) { who.classList.remove('hop'); void who.offsetWidth; who.classList.add('hop'); } if (lose || !box.contains(document.activeElement)) box.focus({ preventScroll: true });
}
export function next() { if (!S || box.dataset.k === 'pick') return; const l = [...screen.querySelectorAll('.ptStep:not(.on)')]; if (l.length) { l[0].classList.add('on'); globalThis.Sound?.pop?.(step++); return; } if (at < S.list.length - 1) go(at + 1); }
export function prev() { if (!S || box.dataset.k === 'pick') return; if (at) go(at - 1); else pick(); }
// 어떤 발표로, 어느 말로 할지 고르는 화면
export function pick() {
  rest(); talk(''); editing = false; S.pen.textContent = '글 고치기'; S.pen.setAttribute('aria-pressed', 'false'); box.classList.remove('editing'); box.dataset.k = 'pick'; const v = el('div', 'ptPage pt-pick'), w = el('div', 'ptKinds'), l = el('div', 'ptLang');
  l.append(...['ko', 'en', 'ja'].map((k) => { const b = button('', W.NAME[k], () => { storeLocal('pitchLang', lang = k); pick(); screen.querySelector('.ptLang [aria-pressed=true]').focus({ preventScroll: true }); }); b.lang = k; b.setAttribute('aria-pressed', String(k === lang)); return b; }));
  w.append(...Object.entries(W[lang]).map(([k, x]) => { const b = button('', '', () => { set(k); go(0); }); b.dataset.kind = k; b.append(el('small', '', x.name), el('b', '', x.say)); return b; }));
  v.append(l, el('h2', 'ptHead', W.ASK[lang]), w); screen.lang = lang; screen.dataset.foot = ''; screen.replaceChildren(v); S.off.hidden = S.pen.hidden = S.inks.hidden = true; S.head.textContent = end(S.g.name, '이', '') + ' 발표회';
}
export function set(k, l = lang) {
  kind = W[l][k] ? k : 'fan'; lang = l; storeLocal('pitchKind', kind); box.dataset.kind = kind; S.dead = new Set(); const b = build(S.id); S.g = b.g; S.all = b.out; S.nm = b.nm; S.head.textContent = W[lang][kind].name; screen.lang = lang; screen.dataset.foot = W[lang][kind].foot || ''; S.pen.hidden = false; S.inks.hidden = kind !== 'fan'; lay();
}
const ink = (k) => { box.dataset.ink = k; storeLocal('pitchInk', k); };
// 부르는 곳: open(사람 번호). o.kind 를 주면 고르는 화면 없이 바로 그 발표로 연다
export async function open(id, o = {}) {
  if (!Store.nick) { LT.login(); return false; } const g = sheet(id); if (!g || g.n < 2) { LT.toast('순간이 둘은 있어야 발표할 수 있어요'); return false; } await ready9; if (dlg.open) return false;
  back = o.back || null; S = { id, dead: new Set(), g }; editing = false;
  const lemon = Store.me?.characterId || Brand.now, top = el('header'), pen = S.pen = button('ptBtn', '글 고치기', () => { editing = !editing; pen.textContent = editing ? '다 고쳤어요' : '글 고치기'; pen.setAttribute('aria-pressed', String(editing)); go(at, true); if (editing) LT.toast('글을 눌러 바로 고쳐요. 이 기기에만 남아요'); }), face = el('img'); pen.setAttribute('aria-pressed', 'false'); face.alt = ''; face.src = LT.lemon(lemon);
  screen = el('div', 'ptScreen'); who = el('div', 'ptWho'); bub = el('p', 'ptBub'); bub.hidden = true; who.append(bub, face); count = el('span', 'ptCount', ''); foot = el('footer'); S.off = el('span', 'ptEdit'); S.head = el('b', '', '');
  S.off.append(
    button('ptBtn', '뒤에 한 장 더하기', () => { const g = S.list[at], n = { id: 'own' + Date.now().toString(36), after: g.own ? mine().add.find((a) => a.id === g.id)?.after || 'title' : g.id }; keep((v) => v.add.push(n)); lay(); go(S.list.findIndex((x) => x.id === n.id)); screen.querySelector('[data-f=t]')?.focus(); }),
    button('ptBtn', '이 장 빼기', () => { const g = S.list[at]; keep((v) => { if (g.own) v.add = v.add.filter((a) => a.id !== g.id); else v.off.push(g.id); }); lay(); go(Math.min(at, S.list.length - 1)); }),
    S.clipB = button('ptBtn', '영상 바꾸기', () => { const g = S.list[at]; if (g?.k !== 'clip') return; rest(); const x = Scenes.item(g.x.t ? g.x : { m: g.x.m, t: { key: g.x.tree }, at: g.x.at }); Scenes.edit({ id: S.id, kind: 'pt', items: [{ ...x, cut: g.x.cut }], n: 1, sizes: [1], least: 1, title: '이 장에 넣을 장면', done(l) { if (!S) return; keep((v) => { v.clip[g.id] = Scenes.pack(l)[0]; }); lay(); go(at, true); } }); }),
    button('ptBtn', '처음대로', () => { const b = book(); delete b[key()]; storeLocal(KEY, JSON.stringify(b)); lay(); go(0); }));
  const inks = S.inks = el('span', 'ptInks'); inks.append(...INKS.map(([k, t]) => { const x = button('', '', () => { ink(k); inks.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === x))); }, t); x.dataset.k = k; x.title = t; x.setAttribute('aria-pressed', String(k === look())); return x; }));
  top.append(S.head, S.off, button('ptBtn ptOther', '다른 발표로', () => pick()), pen, inks, button('ptBtn ptFull', '화면 가득', () => void (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.())?.catch?.(() => {})), button('ptBtn ptX', '✕', close, T('close'))); foot.append(button('ptGo', '‹', prev, '앞 장'), count, button('ptGo', '›', next, '다음 장'), el('i'));
  const stage = el('div', 'ptStage'); stage.append(screen, who); box.replaceChildren(top, stage, foot); box.style.setProperty('--pal', Brand.color(lemon)); ink(look()); screen.onclick = (e) => { if (editing || e.target.closest('button,a,.ptSlot')) return; next(); };
  LT.quiet(); dlg.showModal(); const l = readLocal('pitchLang'), was = readLocal('pitchKind'); lang = W.NAME[l] ? l : 'ko'; kind = W.ko[was] ? was : 'fan'; if (o.kind) { set(o.kind, o.lang || lang); go(0); } else pick(); box.focus({ preventScroll: true }); void sure(id); return true;
}
// 볼 수 없는 영상을 미리 알아본다. 있으면 그것을 빼고 다시 만든다
async function sure(id) {
  for (let k = 0; k < 4; k++) { if (S?.id !== id) return; const me = S, l = (S.all || build(id).out).filter((x) => x.k === 'clip').map((x) => x.x.m.id), bad = await Gone.check(l); if (!bad.size || S !== me) return; if (S.all && at === 0 && !editing) { const chosen = box.dataset.k !== 'pick'; if (chosen) { set(kind); go(0); } } }
}
export function close() { if (dlg.open) dlg.close(); }
dlg.addEventListener('cancel', (e) => { if (document.fullscreenElement) { e.preventDefault(); void document.exitFullscreen(); } });
dlg.addEventListener('close', () => { if (dlg.open) return; clearTimeout(timer); if (document.fullscreenElement === box) void document.exitFullscreen(); P?.drop(); S = null; editing = false; box.replaceChildren(); delete box.dataset.k; const f = back; back = null; f?.(); });
addEventListener('popstate', close);
dlg.addEventListener('keydown', (e) => {
  if (!S || e.target.isContentEditable || e.altKey || e.ctrlKey || e.metaKey) return; if (['ArrowRight', ' ', 'Enter', 'PageDown'].includes(e.key)) { if (e.key !== 'ArrowRight' && e.key !== 'PageDown' && e.target.closest?.('button')) return; next(); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) prev(); else return; e.preventDefault();
});
export const live = { get at() { return at; }, get list() { return S?.list; }, get kind() { return box.dataset.k; }, get playing() { return !!P?.playing(); } };
