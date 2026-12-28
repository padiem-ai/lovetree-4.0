// 속마음의 모양과 종류. 확정 디자인 11판의 look12.js 를 가져와 우리 저장에 이었다(#3213).
//   모양 넷: stick 포스트잇 · letter 편지지 · sub 전광판 · tv 예능 자막. 전광판과 예능 자막은 영상 바로 아래에 나온다(재생기 위에는 아무것도 얹지 않는다).
//   남는 곳: looks.mv[순간] = [모양, 종류]. 고른 적이 없는 순간은 트리의 것(memoView · paper · led9 · tv9), 그것도 없으면 짧은 글은 포스트잇, 긴 글은 편지지.
//   새로 쓸 때의 모양은 이 기기의 memoLast 하나: 마지막에 고른 것.
//   누구의 것인가: 내 트리(Store)에 있는 순간만 고친다. 남의 것은 주인이 고른 그대로 보이고, 글은 서버가 준 것만 있다.
//   순간 화면 · 넓은 트리 · 담기 · 설정이 이 파일 하나를 쓴다(#3376). 첫 문서에는 넣지 않고 쓸 때만 받는다.
import '/v51/reel-words.js';
const { el, button } = LT;
export const VIEW = ['stick', 'letter', 'sub', 'tv'], under = (v) => v === 'sub' || v === 'tv', nameOf = (v) => T(`r12_${v}`);
const PAPERS = ['', 'pink', 'sky', 'mint', 'lilac', 'white', 'line', 'grid', 'flower', 'night'],
  KIND = { stick: PAPERS, letter: PAPERS, sub: ['', 'ice', 'lime', 'violet', 'red', 'rain'], tv: ['', 'heart', 'news', 'retro', 'think', 'shock'] },
  PRE = { stick: 'p', letter: 'p', sub: 'l', tv: 't' }, DEF = { stick: 'paper', letter: 'paper', sub: 'led9', tv: 'tv9' };
const ICON = {
  stick: '<path d="M5 4.500h14v9.500l-5.500 5.500H5Z"/><path d="M19 14h-5.500v5.500"/>', letter: '<rect x="3" y="5.500" width="18" height="13.500" rx="2"/><path d="m3.800 7 8.200 6.500L20.200 7"/>',
  sub: '<rect x="2.500" y="6.500" width="19" height="11" rx="2.500"/><path d="M7 12h.01M10.300 12h.01M13.700 12h.01M17 12h.01"/>', tv: '<path d="M5 8.500V5h14v3.500M12 5v14M9 19h6"/>',
  pen: '<path d="M4 20l1.200-4.300L16.600 4.300l3.100 3.100L8.300 18.800Z"/><path d="M14.500 6.400l3.100 3.100"/>', bin: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.9 12.500h9.200L17.500 7M10.300 11v5M13.700 11v5"/>'
};
export const svg = (k) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' + ICON[k] + '</svg>';
// 모양 · 종류의 모습은 이 파일을 받을 때 함께 온다. 첫 문서에는 없다.
export const ready = typeof document === 'undefined' ? Promise.resolve() : (() => {
  const had = document.querySelector('link[data-look12]');
  if (had && had.sheet) return Promise.resolve();
  return new Promise((ok) => {
    const l = had || document.createElement('link');
    if (!had) { l.rel = 'stylesheet'; l.href = '/v51/look12.css'; l.dataset.look12 = ''; }
    l.addEventListener('load', () => ok(), { once: true }); l.addEventListener('error', () => ok(), { once: true });
    if (!had) document.head.append(l);
  });
})();

// ---------- 내 것 ----------
// 둘러보기에 나온 내 공개 트리는 공개 번호로 온다. 내 이름의 트리이고 같은 순간이 내 기록에 있을 때만 내 것으로 본다.
export function ownTree(x) {
  if (!x || x.t.shelf || x.t.mix) return null;
  const has = (t) => t.moments.some((m) => m.momentKey === x.m.momentKey);
  if (x.t.mine) return Store.trees.find((t) => t.key === x.t.key && has(t)) || (x.t.key && typeof TreePage === 'object' && TreePage?.tree?.key === x.t.key && has(TreePage.tree) ? TreePage.tree : null) || null;
  return Store.nick && x.t.who === Store.nick ? Store.trees.find(has) || null : null;
}
// 트리 하나를 통째로(순간을 정하지 않고) 다룰 때의 내 트리. 심기 전 초안(key 없음)도 내 것으로 본다.
const ownOfTree = (t) => (!t || t.shelf || t.mix || !t.mine ? null : t.key ? (Store.trees.find((o) => o.key === t.key) || (typeof TreePage === 'object' && TreePage?.tree?.key === t.key ? TreePage.tree : null) || t) : t);
const targetOf = (x) => (x.m && x.m.momentKey !== undefined ? ownTree(x) : ownOfTree(x.t));
// 트리 화면에서는 지금 열린 트리(x.t)의 꾸미기가 가장 새롭다(다른 기기에서 바꿔 새로 연 값).
const treeOf = (x) => (x.t && x.t.mine && typeof TreePage === 'object' && TreePage?.tree === x.t ? x.t : ownTree(x) || x.t);
export const momOf = (x) => treeOf(x).moments?.find((m) => m.momentKey === x.m.momentKey) || x.m;
export const textOf = (x) => String(momOf(x).memo || '').trim();
export const wear = (n, v, k) => { n.dataset.view = v; for (const [d, on] of [['paper', !under(v)], ['led', v === 'sub'], ['tv', v === 'tv']]) if (on && k) n.dataset[d] = k; else delete n.dataset[d]; return n; };
const good = (a) => (Array.isArray(a) && VIEW.includes(a[0]) ? [a[0], KIND[a[0]].includes(a[1]) ? a[1] : ''] : null);
// 새로 쓸 때의 모양
const last = () => good((readLocal('memoLast') || '').split('|')), setLast = (v, k) => storeLocal('memoLast', v + '|' + (k || ''));
export function lookOf(x, t = textOf(x), fresh = false) {
  const L = treeOf(x).looks || {}, a = good(L.mv?.[x.m.momentKey]) || (fresh ? last() : null); if (a) return a;
  const v = VIEW.includes(L.memoView) ? L.memoView : t.length > 90 || t.split('\n').length > 4 ? 'letter' : 'stick'; return good([v, L[DEF[v]] || '']);
}

// ---------- 저장 ----------
// 고른 모양은 화면에 바로 입히고, 잠깐 모았다가 한 번에 보낸다. 보내기 전에 서버의 꾸미기를 새로 읽어 그 위에 이번에 고른 칸만 얹는다:
// 다른 기기가 고른 다른 순간의 모양을 옛 값으로 덮지 않는다. 못 읽으면 이 기기가 아는 값 위에 얹고, 못 보낸 것은 다음에 다시 보낸다(server-api.js).
const owed = new Map(), known = new Map();
// mv: 순간 몇 개의 모양. all: 이 트리의 순간 모양을 통째로(모두 바꾸기와 되돌리기). 그 밖은 트리의 칸.
function look(x, { mv = {}, all = null, ...part }) {
  const own = targetOf(x); if (!own) return;
  if (!own.key) {
    // 심기 전의 트리(초안): 이 브라우저에만 남긴다.
    if (!own.mine || own.mix) return;
    const next = { ...part, mv: { ...(all || own.looks?.mv), ...mv } };
    if (typeof TreePage === 'object' && TreePage.tree === own && typeof TreePage.look === 'function') TreePage.look(next);
    else own.looks = { ...own.looks, ...next };
    return;
  }
  const due = owed.get(own.key) || { part: {}, mv: {}, all: null };
  if (all) { due.all = all; due.mv = {}; } Object.assign(due.part, part); Object.assign(due.mv, mv);
  const live = typeof TreePage === 'object' && TreePage.tree && TreePage.tree.key === own.key && TreePage.tree !== own ? TreePage.tree : null;
  const src = live ? { ...own.looks, ...(live.looks || {}) } : own.looks;
  own.looks = { ...src, ...part, mv: { ...(all || src?.mv), ...mv } };
  known.set(own.key, own.looks);
  if (live) live.looks = own.looks;
  clearTimeout(due.timer); due.timer = setTimeout(() => void flush(own.key), 350); owed.set(own.key, due);
}
// hurry: 화면을 떠날 때. 새로 읽지 않고 바로 이 기기에 적어 두면, 못 보낸 것은 다음에 열 때 이어 보낸다.
export async function flush(only = '', hurry = false) {
  await Promise.all([...owed].filter(([key]) => !only || key === only).map(async ([key, due]) => {
    owed.delete(key); clearTimeout(due.timer);
    const now = hurry ? null : await ServerApi.extrasNow(key).catch(() => null), { dayNotes, ...rest } = now?.looks || Store.trees.find((t) => t.key === key)?.looks || known.get(key) || {};      // 날짜 메모지는 자기 칸으로만 보낸다
    const looks = { ...rest, ...due.part, mv: { ...(due.all || rest.mv), ...due.mv } };
    // 서버가 있으면 부분 저장 길로 바로 보낸다: 다른 기기에서 바꾼 다른 순간의 모양 위에 이번에 고른 칸만 얹는다.
    try { if (ServerApi.mode() === 'server' && typeof account.saveTreeExtrasStrict === 'function') await account.saveTreeExtrasStrict(key, { looks }); else await account.looks(key, looks); } catch { LT.toast(T('pleaseTryAgain')); }
  }));
}
addEventListener('pagehide', () => void flush('', true)); document.addEventListener('visibilitychange', () => { if (document.hidden) void flush('', true); });
export const choose = (x, v, k = '') => { setLast(v, k); look(x, { mv: { [x.m.momentKey]: [v, k] } }); };
function whole(x, v, k, then) {
  const L = treeOf(x).looks || {}, old = { memoView: L.memoView || '', [DEF[v]]: L[DEF[v]] || '', all: { ...L.mv } };
  look(x, { memoView: v, [DEF[v]]: k, all: {} });
  LT.toast(T('r12_wholeDone', { x: nameOf(v) }), [T('undo'), () => { look(x, old); then(); }]);
}
// 처음 쓰는 순간은 고른 적이 없으면 새로 쓸 때의 모양으로
export function first(x) { const p = last(), own = ownTree(x); if (p && own && !good(own.looks?.mv?.[x.m.momentKey])) look(x, { mv: { [x.m.momentKey]: p } }); }
export const tidy = (s) => String(s).replace(/[ \t]+$/gm, '').trim();
// 글: 다른 화면으로 가지 않고 그 자리에서 고치고 삭제한다. 저장하지 못하면 전 글로 되돌리고 거짓을 돌려준다 — 쓴 글은 부른 쪽이 들고 있다.
export async function put(x, text, ticks) {
  const own = ownTree(x), o = own && momOf(x); if (!o) return false;
  const old = { memo: textOf(x), ticks: o.ticks || [] }, next = { memo: text, ticks: ticks || NoteWide.moved(old.memo, text, old.ticks) };
  const wearAll = (v) => { for (const m of new Set([o, x.m])) { m.memo = v.memo; m.ticks = v.ticks; } };
  if (!own.key) {      // 심기 전의 트리(초안): 이 브라우저에만 남긴다
    wearAll(next);
    try { const ok = typeof Memo === 'object' && Memo.put ? await Memo.put(own, o, next.memo, next.ticks) : false; if (!ok) { wearAll(old); return false; } return true; }
    catch { wearAll(old); return false; }
  }
  wearAll(next); try { await account.change(own.key, x.m.momentKey, next); Store.load().catch(() => {}); return true; } catch { wearAll(old); return false; }
}
export async function erase(x, then = () => {}) {
  if (!textOf(x)) return; const o = momOf(x), memo = textOf(x), ticks = o.ticks || [], ok = await put(x, '', []); then();
  if (!ok) { LT.toast(T('pleaseTryAgain')); return; }
  LT.toast(T('r12_gone'), [T('undo'), async () => { if (!await put(x, memo, ticks)) LT.toast(T('pleaseTryAgain')); then(); }]);
}

// ---------- 고르는 줄 ---------- st = {now:[모양,종류], ui:{open}, set(모양,종류), was(모양), all(모양,종류,다시)}. 지금 모양을 한 번 더 누르면 종류가 나온다
const kept = {};
export const picker = (x, ui, text, fresh) => ({ now: lookOf(x, text, fresh), ui, set: (v, k) => choose(x, v, k), was: (v) => kept[v] ?? treeOf(x).looks?.[DEF[v]] ?? '', all: (v, k, go) => whole(x, v, k, go) });
export const of = picker;
export function shapes(st, go) {
  const [v0, k0] = st.now;
  return VIEW.map((v) => {
    const b = button('', '', () => { if (v === v0) st.ui.open = !st.ui.open; else { kept[v0] = k0; st.set(v, st.was(v)); } go('shape:' + v); });
    b.innerHTML = svg(v); b.append(el('span', '', nameOf(v))); b.dataset.pick = 'shape:' + v; b.title = b.ariaLabel = v === v0 ? T('r12_kinds', { x: nameOf(v) }) : T('r12_to', { x: nameOf(v) }); b.setAttribute('aria-pressed', v === v0); return b;
  });
}
export function kinds(st, go) {
  const [v, k0] = st.now, box = el('div', 'rmKinds');
  box.append(...KIND[v].map((k) => { const b = button('rmSw', '', () => { st.set(v, k); go('kind:' + k); }); wear(b, v, k); if (under(v)) b.append(el('b', '', T('r12_sample'))); b.dataset.pick = 'kind:' + k; b.title = b.ariaLabel = T(`r12_${PRE[v]}_${k}`); b.setAttribute('aria-pressed', k === k0); return b; }));
  const all = button('rmAll', T('r12_whole'), () => { st.all(v, k0, go); go('all'); }); all.dataset.pick = 'all'; box.append(all); return box;
}

// ---------- 영상 바로 아래의 글씨 ---------- 초가 적힌 줄은 그 초에, 적히지 않은 글은 줄마다 차례로
export const rowsOf = (text, ticks) => String(text || '').split('\n').map((s, i) => ({ text: s.trim(), t: (ticks || []).find((k) => k.line === i)?.t ?? null })).filter((r) => r.text);
export const rowAt = (r, t, start = 0) => { const timed = r.filter((a) => a.t != null), a = timed.length ? timed.filter((b) => b.t <= t + .15).at(-1) : r[Math.floor(Math.max(0, t - start) / 4) % r.length]; return a ? a.text : ''; };
let tone = 3;
export function say(n, text, typing = false) {
  if (!typing) tone = (tone + 1) % 4;
  const b = el('b', '', text), box = el('span', ''); box.append(b); n.replaceChildren(box); n.classList.toggle('dim', !text); if (!text) return;
  if (n.dataset.view === 'tv') {
    b.dataset.tone = tone;
    requestAnimationFrame(() => {
      const k = n.clientWidth / (b.offsetWidth + 16); if (k < 1) { const z = parseFloat(getComputedStyle(b).fontSize) * k; b.style.fontSize = Math.max(17, z) + 'px'; if (z < 17) b.style.whiteSpace = 'normal'; }
      if (reduced() || typing) return; const s = n.dataset.tv;
      if (s === 'shock') b.animate([{ transform: 'scale(1.9)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: .3 }, ...[5, -5, 4, -3, 2, 0].map((d) => ({ transform: 'translateX(' + d + 'px)' }))], { duration: 520 });
      else if (s === 'news') b.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 320, easing: 'ease-out' });
      else if (s === 'think') b.animate([{ transform: 'translateY(14px) scale(.8)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'ease-out' });
      else b.animate([{ transform: 'scale(.55) rotate(-4deg)', opacity: 0 }, { transform: 'scale(1.12) rotate(1deg)', opacity: 1, offset: .6 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
    });
    return;
  }
  requestAnimationFrame(() => {
    const over = b.offsetWidth - box.clientWidth; if (reduced() || typing) return;
    b.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: Math.min(900, 260 + text.length * 26), easing: 'linear' });
    if (over > 4) b.animate([{ transform: 'none' }, { transform: 'none', offset: .18 }, { transform: 'translateX(' + -(over + 10) + 'px)', offset: .86 }, { transform: 'translateX(' + -(over + 10) + 'px)' }], { duration: Math.max(3600, over * 16 + 2200), iterations: Infinity });
  });
}

// ---------- 새로 쓸 때의 모양 (담기 · 설정) ----------
export { KIND };
export const fresh = (ui) => ({ now: last() || ['stick', ''], ui, set: (v, k) => setLast(v, k), was: (v) => kept[v] ?? '' });
let picked = false;
// 담기 창에서 담은 순간: 고른 모양이 있으면 그것, 아니면 지난번에 고른 모양(first)으로 남는다.
export const done = (x) => { const p = last(), v = picked; picked = false; return v && p ? choose(x, ...p) : first(x); };
// 설정: 새로 쓸 때의 모양 고르는 줄 · [지금 있는 속마음도 모두] · 되돌리기
export function setting() {
  const w = el('div', 'mnMemo'), row = el('div', 'mkShapes'), kb = el('div', ''), see = el('div', 'mkSee'), ui = { open: true };
  let sure = false, last = null;
  row.setAttribute('role', 'group'); row.ariaLabel = T('r12_shapes');
  const all = button('line small', T('r12_settingAll'), () => void wholeAll()), said = el('p', 'mkTip', ''), und = button('line small', T('undo'), () => { if (!last) return; const was = last; last = null; for (const [t, o] of was) look({ t, m: {} }, { memoView: o.memoView, [DEF[o.v]]: o[o.def], all: o.mv }); said.hidden = und.hidden = true; paint(); });
  said.setAttribute('role', 'status'); said.hidden = und.hidden = true; und.type = 'button';
  function paint() {
    sure = false; const st = fresh(ui), [v, k] = st.now; ui.open = true;
    const at0 = document.activeElement, had = at0 && w.contains(at0) ? at0.dataset.pick : '';
    row.replaceChildren(...shapes(st, paint)); kb.replaceChildren(kinds(st, paint));
    see.className = 'mkSee' + (under(v) ? ' mkSub' : ''); wear(see, v, k);
    if (under(v)) say(see, T('r12_settingSample'), true); else see.replaceChildren(el('p', '', T('r12_settingSample')));
    all.textContent = T('r12_settingAll');
    if (had) w.querySelector('[data-pick="' + CSS.escape(had) + '"]')?.focus({ preventScroll: true });
  }
  async function wholeAll() {
    if (!sure) { sure = true; all.textContent = T('r12_settingSure'); return; }
    sure = false; const [v, k] = fresh(ui).now, was = Store.trees.map((t) => [t, { v, def: DEF[v], memoView: t.looks?.memoView || '', [DEF[v]]: t.looks?.[DEF[v]] || '', mv: t.looks?.mv || {} }]);
    for (const [t] of was) look({ t, m: {} }, { memoView: v, [DEF[v]]: k, all: {} });
    last = was.map(([t, o]) => [t, o]); paint();
    said.textContent = T('r12_allDone', { x: nameOf(v) }); said.hidden = false; und.hidden = false;      // 설정 창 안에서 바로 누를 수 있는 되돌리기
  }
  paint(); w.append(el('b', '', T('r12_settingHead')), row, kb, see, el('p', 'mkTip', T('r12_settingTip')), all, said, und); return w;
}
// 담기 창: 속마음 칸 아래에도 같은 줄. 여기서 고르면 그 순간에, 안 고르면 지난번 모양으로 남는다. 모양 파일을 받은 뒤에 붙인다.
void ready.then(() => {
  const ta = typeof document !== 'undefined' && document.getElementById('memo');
  if (ta && !ta.dataset.look12) {
    ta.dataset.look12 = '1'; const w = el('div', 'mkIn'), row = el('span', 'mkShapes'), kb = el('div', ''), ui = { open: false };
    row.setAttribute('role', 'group'); row.ariaLabel = T('r12_shapes');
    const fill = () => { const at0 = document.activeElement, had = at0 && w.contains(at0) ? at0.dataset.pick : ''; const st = { ...fresh(ui), set(v, k) { picked = true; setLast(v, k); } }; row.replaceChildren(...shapes(st, fill)); kb.replaceChildren(...(ui.open ? [kinds(st, fill)] : [])); if (had) w.querySelector('[data-pick="' + CSS.escape(had) + '"]')?.focus({ preventScroll: true }); };
    w.append(row, kb); ta.after(w); fill(); ta.addEventListener('focus', fill); if (ta.getClientRects().length) dispatchEvent(new Event('resize'));      // #3281: 숨은 담기 창(#memo)에 붙일 때는 화면 잡을 깨우지 않는다 — 열린 순서 메뉴 등이 닫히지 않게
  }
});
