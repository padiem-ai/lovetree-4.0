// 순간 화면의 옆자리. 확정 디자인 11판의 reel12.js(ReelSide)를 가져와 우리 자료와 저장에 이었다(#3213).
//  ① 속마음: 오른쪽 위에 색테이프로 붙은 종이 한 장. 쇼츠도 가로 영상도 같은 자리라 펴고 접어도 다른 단추는 움직이지 않는다.
//     위에서부터 늘 같은 차례다: 머리 줄(누구의 속마음) → 모양 고르는 줄 → [종류 고르는 줄] → 글. 내 것에는 내 얼굴 · 연필 · 휴지통이 붙고, 고치기와 삭제는 그 종이 위에서 한다.
//     접은 채 · 편 채로 이 기기가 기억한다(reelMemo). 보는 러비는 접고 펴기만 한다. 주인이 고른 그대로 보인다.
//  ② [톡처럼 흐르기]: 댓글이 말풍선으로 흐른다. 넓은 화면에서 영상 오른쪽이 비었을 때만. 초가 적힌 댓글은 영상이 그 초에 닿을 때 나온다.
//  재생기 위에는 아무것도 얹지 않는다.
import * as Look from '/v51/look12.js';
const { el, button } = LT, HEAD = 54;
// 넓은 화면인가. 아니면(휴대폰 · 낮은 가로 화면) 속마음은 표시만 두고, 누르면 아래에서 올라오는 판에 그 모양 그대로 편다.
export const wide = matchMedia('(min-width:761px) and (min-height:601px)');
const flat = () => !wide.matches;
// 저장하지 못했거나 쓰다 만 글. 이 탭에만 두고 저장되면 비운다. 회원마다 따로다(keep.js 의 owner 규칙).
export const Unsent = (() => {
  const KEY = 'lt51.reelText', read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  return {
    get: (k) => { const v = read()[k]; return typeof v === 'string' ? v : ''; },
    set(k, v) { const all = read(); if (v) all[k] = v; else delete all[k]; try { if (Object.keys(all).length) sessionStorage.setItem(KEY, JSON.stringify(all)); else sessionStorage.removeItem(KEY); } catch {} }
  };
})();
// 댓글 앞의 초 규칙(timed·stamp·saidOf)과 한 줄 초 칩은 /v51/commentsec.js 한 곳에 있다(트리 화면과 함께 쓴다).
const { timed, stamp, saidOf, secondChip } = CommentSec;
export { timed, stamp, saidOf, secondChip };

export function ReelSide({ card, page, film, slide, close, now, isMine, memoOf, face }) {
  const $1 = (id) => document.getElementById(id), { svg, under, wear, lookOf } = Look;
  const note = el('div', ''), tape = el('i', 'rnTape'), chip = button('', '', () => toggle()), pen = button('rnPen', '', () => write(), T('r12_edit')), bin = button('rnPen rnBin', '', () => wipe(), T('r12_del')), memo = el('div', ''), sub = el('p', ''), flow = el('div', '');
  note.id = 'rlNote'; chip.id = 'rlFold'; memo.id = 'rlMemo'; sub.id = 'rlSub'; flow.id = 'rlFlow'; pen.innerHTML = svg('pen'); bin.innerHTML = svg('bin'); pen.title = T('r12_edit'); bin.title = T('r12_del');
  chip.setAttribute('aria-controls', 'rlMemo'); flow.setAttribute('role', 'log'); flow.setAttribute('aria-live', 'off'); flow.setAttribute('aria-label', T('liveComments'));
  note.append(chip, pen, bin, memo, tape); note.hidden = memo.hidden = sub.hidden = flow.hidden = true; card.append(sub, flow, note);
  let cur = null, said = [], at = 0, turn = 0, lineAt = '', writing = false, draft = '', leave = null, saving = false;
  const opened = () => { const v = readLocal('reelMemo'); return v == null ? TalkWay.way === 'line' && !flat() : v === '1'; },      // 댓글을 영상 아래로 흘리면 오른쪽에는 속마음이 펴진다
     text = (x) => (writing && x === cur ? draft : memoOf(x)), slot = (x) => 'm:' + x.m.momentKey;
  const rows = (x) => Look.rowsOf(text(x), Look.momOf(x).ticks || x.m.ticks);
  const look = (x) => lookOf(x, text(x), writing && x === cur), view = (x) => look(x)[0], ui = { open: false }, picker = (x) => Look.picker(x, ui, text(x), writing && x === cur);
  const label = (x) => isMine(x) ? T('r12_mine') : x.t.person ? T('r12_of', { x: x.t.person }) : T('r12_memo');
  const again = (pick) => { draw(); if (pick && !memo.hidden) memo.querySelector('[data-pick="' + CSS.escape(pick) + '"]')?.focus({ preventScroll: true }); };      // 다시 그려도 자판의 자리는 그대로다
  function toggle(v = !opened()) {
    if (writing) return; if (cur && isMine(cur) && !memoOf(cur)) { write(); return; }
    if (small && cur && !under(view(cur))) { sheet(); return; } if (opened() === v) return;
    const had = note.contains(document.activeElement), back = () => { if (had) chip.focus({ preventScroll: true }); };
    if (!v && !memo.hidden && !reduced()) unfold(true, () => { storeLocal('reelMemo', '0'); draw(); back(); });
    else { storeLocal('reelMemo', v ? '1' : '0'); draw(); back(); if (v && !memo.hidden && !reduced()) unfold(false); }
  }
  // 고치기와 삭제: 다른 화면으로 가지 않고 그 종이 위에서. 저장하지 못하면 쓴 글을 그대로 둔 채 칸을 다시 연다.
  async function save(x, v) {
    saving = true; Unsent.set(slot(x), v); const job = Look.put(x, v); if (cur?.m === x.m && !writing) draw(); const ok = await job; saving = false;
    if (ok) { if (Unsent.get(slot(x)) === v) Unsent.set(slot(x), ''); } else LT.toast(T('r12_kept'));
    if (cur?.m === x.m && !writing) { if (ok) draw(); else if (!flat() && !small) write(v); else draw(); }
    return ok;
  }
  function write(words = null) {
    const x = cur; if (!x || !isMine(x) || writing || saving) return; if (small || flat()) { sheet(true); return; }
    writing = true; draft = words ?? (Unsent.get(slot(x)) || memoOf(x)); storeLocal('reelMemo', '1'); leave = () => done(true); draw(); const ta = memo.querySelector('textarea'); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  function done(keep) {
    if (!writing) return; const x = cur, v = Look.tidy(draft), had = note.contains(document.activeElement);
    if (keep && v && !memoOf(x)) Look.first(x);
    writing = false; leave = null; if (keep && v && v !== memoOf(x)) void save(x, v); else { Unsent.set(slot(x), ''); if (keep && !v) void wipe(x); } draw(); if (had) (pen.hidden ? chip : pen).focus({ preventScroll: true });
  }
  const wipe = (x = cur, then = () => {}) => Look.erase(x, () => { if (cur?.m === x.m && !writing) { const had = note.contains(document.activeElement); draw(); if (had) chip.focus({ preventScroll: true }); } then(); });
  // 지도 접기: 머리 줄 아래를 가로로 셋으로 나눠 위 칸에 아래 칸을 매단다. 테이프가 붙은 머리 줄은 꼼짝하지 않고 아래만 펴진다.
  let busy = 0;
  function unfold(back, then = () => {}) {
    const me = ++busy, w = memo.offsetWidth, h = memo.offsetHeight - HEAD; if (h < 8) { then(); return; }
    const N = 3, part = h / N, root = el('div', 'rnFold'); root.setAttribute('aria-hidden', 'true'); root.inert = true; root.style.cssText = 'width:' + w + 'px;height:' + h + 'px;top:' + HEAD + 'px'; note.classList.add('move'); let host = root; const D = back ? 300 : 640, A = [-88, 172, -172];
    for (let i = 0; i < N; i++) {
      const s = el('div', 'rnPart'), v = el('div', 'rnView'), c = memo.cloneNode(true), shade = el('i', ''); c.removeAttribute('id'); c.className = 'rnCopy ' + memo.className; c.style.cssText = 'width:' + w + 'px;height:' + (h + HEAD) + 'px;margin-top:' + -(HEAD + i * part) + 'px'; v.append(c, shade); s.style.cssText = 'height:' + part + 'px;top:' + (i ? part : 0) + 'px'; s.append(v); host.append(s); host = s;
      const to = [{ transform: 'rotateX(' + A[i] + 'deg)' }, { transform: 'rotateX(' + -A[i] * .1 + 'deg)', offset: .62 }, { transform: 'rotateX(' + A[i] * .035 + 'deg)', offset: .82 }, { transform: 'rotateX(0deg)' }], o = { duration: D, delay: back ? 0 : i * 70, fill: 'both', easing: back ? 'cubic-bezier(.5,0,.9,.5)' : 'cubic-bezier(.2,.75,.3,1)' };
      s.animate(back ? [{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(' + A[i] + 'deg)' }] : to, o); shade.animate(back ? [{ opacity: 0 }, { opacity: i % 2 ? .5 : .28 }] : [{ opacity: i % 2 ? .55 : .3 }, { opacity: 0 }], o);
    }
    for (const a of memo.querySelectorAll('p')) root.querySelectorAll('.rnCopy p').forEach((q) => { q.scrollTop = a.scrollTop; });
    memo.after(root); memo.style.visibility = 'hidden'; setTimeout(() => { root.remove(); memo.style.visibility = ''; if (me === busy) note.classList.remove('move'); if (me === busy || back) then(); }, D + (back ? 10 : N * 70 + 20));
  }
  function body(x) {
    const me = isMine(x), [v] = look(x), kids = [];
    if (me) { const bar = el('div', 'rmBar'), s = el('span', 'rmShapes'); s.setAttribute('role', 'group'); s.ariaLabel = T('r12_shapes'); s.append(...Look.shapes(picker(x), again)); bar.append(s, ...(writing ? [] : [button('rmFold', T('r12_fold'), () => toggle(false))])); kids.push(bar); if (writing || ui.open) kids.push(Look.kinds(picker(x), again)); }
    if (writing) {
      let ta = memo.querySelector('textarea');
      if (!ta) {
        ta = el('textarea', ''); ta.maxLength = 2000; ta.placeholder = T('r12_ph'); ta.ariaLabel = T('r12_memo'); ta.value = draft;
        ta.oninput = () => { draft = ta.value; Unsent.set(slot(x), draft); fit(ta); lineAt = '\0'; caption(); };
        ta.onkeydown = (e) => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Escape') done(false); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) done(true); };
      }
      const acts = el('span', 'rmActs'); acts.append(button('', T('cancel'), () => done(false)), button('rmSave', T('commentSave'), () => done(true))); kids.push(ta, acts); const from = document.activeElement, stay = from === ta || !memo.contains(from); memo.replaceChildren(...kids); fit(ta); if (stay) ta.focus({ preventScroll: true }); return;
    }
    if (!under(v)) { const p = el('p', '', memoOf(x)); p.dir = 'auto'; kids.push(p); const ends = () => { const rolls = p.scrollHeight > p.clientHeight + 4; memo.classList.toggle('more', rolls); if (rolls) p.tabIndex = 0; memo.classList.toggle('end', p.scrollTop + p.clientHeight >= p.scrollHeight - 6); }; p.onscroll = ends; requestAnimationFrame(ends); }
    if (!me) { const acts = el('span', 'rmActs'); acts.append(button('rmFold', T('r12_fold'), () => toggle(false))); kids.push(acts); }
    memo.replaceChildren(...kids);
  }
  const fit = (ta) => { ta.style.height = '0'; ta.style.height = Math.max(64, ta.scrollHeight) + 'px'; };
  function draw() {
    const x = cur, me = !!x && isMine(x), blank = me && !memoOf(x) && !!Store.nick, has = !!x && (!!memoOf(x) || blank), [v, k] = has ? look(x) : ['stick', ''], on = has && (writing || opened() && !blank) && !flat();
    page.classList.toggle('hasMemo', has && !blank); page.dataset.memo = on ? under(v) ? 'sub' : v : ''; note.hidden = !has || flat(); memo.hidden = !on || small && !writing || under(v) && !me; sub.hidden = !on || !under(v); lineAt = '\0';
    if (!has || flat()) { memo.replaceChildren(); sub.replaceChildren(); roomy(); return; }
    note.classList.toggle('mine', me); note.classList.toggle('blank', blank && !writing); note.classList.toggle('small', small); note.classList.toggle('open', !memo.hidden); note.classList.toggle('lit', on); note.classList.toggle('under', under(v)); pen.hidden = !me || writing || small; bin.hidden = pen.hidden || blank;      // 좁으면 고치기와 삭제는 판에서 한다
    let n = 0; for (const c of String(x.t.key || x.t.name)) n = (n * 31 + c.codePointAt(0)) >>> 0; note.dataset.tape = n % 6;
    for (const q of [note, chip, memo, sub]) wear(q, v, k);
    const f = me ? face() : el('i', ''); f.classList.add('rnFace'); if (!me) f.innerHTML = svg(v);
    chip.replaceChildren(f, el('b', '', blank && !writing ? T('r12_write') : label(x)), ...(me && !blank && !Look.ownTree(x)?.memoOpen ? [el('small', '', T('r12_onlyMe'))] : [])); chip.title = on ? T('r12_foldTip') : under(v) ? T('r12_seeAs', { x: Look.nameOf(v) }) : T('r12_openTip'); chip.setAttribute('aria-expanded', on);
    if (!memo.hidden) body(x); else memo.replaceChildren(); if (!sub.hidden) caption(); roomy(); seat();
  }
  // 종이의 자리는 창 크기만 보고 정한다. 쇼츠든 가로 영상이든, 접든 펴든, 글이 길든 짧든 왼쪽 끝과 윗변과 너비가 같다.
  let small = false;
  const column = () => { const c = card.getBoundingClientRect(), h = c.height - 34, tall = c.width / 2 + h * .5625 / 2, rt = Math.max(392, Math.min(470, innerWidth * .33)), wideAt = 118 + Math.min(c.width - 118 - rt, (h - 66) * 1.7778), l = Math.max(tall, wideAt) + 92; return { c, l, edge: tall + 10, w: Math.min(270, c.width - 26 - l) }; };
  function seat() {
    if (note.hidden) return; const up = $1('rlPanel').hidden; note.style.visibility = up ? '' : 'hidden'; if (!up) return; const { c, l, w, edge } = column(), was = small, st = $1('rlSteps')?.getBoundingClientRect(); small = w < 150;
    const left = Math.max(edge, Math.min(l, c.width - Math.max(130, w) - 12)), W = Math.min(Math.max(130, w), c.width - 12 - left), css = 'left:' + left.toFixed(0)      // 좁아도 재생기 위로 올라가지 않는다
      + 'px;top:22px;--nw:' + W.toFixed(0) + 'px;--nh:' + Math.max(66, Math.min(c.height * .42, (st?.height ? st.top - c.top : c.height * .5) - 22 - 150)).toFixed(0) + 'px'; if (note.dataset.css !== css) { note.dataset.css = css; note.style.cssText = css; } if (was !== small) draw();
  }
  // 전광판과 예능 자막: 초가 적힌 줄은 그 초에, 적히지 않은 글은 줄마다 차례로. 쓰는 동안에는 쓰고 있는 줄이 바로 보인다.
  function caption() {
    if (!cur || sub.hidden) return; const r = rows(cur); if (!r.length && !writing) return; const now2 = writing ? r.at(-1)?.text || '' : Look.rowAt(r, film().time || 0, +cur.clip.start || 0);
    if (now2 === lineAt) return; const typed = writing && lineAt !== '\0'; lineAt = now2; Look.say(sub, now2, typed || writing);
  }
  // 휴대폰: 속마음이 있다는 표시만 작은 줄에. 누르면 아래에서 그 모양 그대로 올라온다. 내 것은 여기서 모양과 종류를 고르고, 고치고, 삭제한다.
  function sheet(start = false) {
    const x = now(); if (!x || !memoOf(x) && !(start && isMine(x))) return; const me = isMine(x), p = el('div', 'rlMemoBig'), row = el('div', 'rlViews'), kb = el('div', ''), act = el('div', 'rlMemoActs'); let ta = null; row.hidden = act.hidden = !me; row.setAttribute('role', 'group'); row.ariaLabel = T('r12_shapes');
    const shut = () => close(), fill = (pick) => {
      const said2 = ta ? ta.value : memoOf(x), [v, k] = lookOf(x, said2, !!ta); wear(p, v, k); const t = el('p', '', memoOf(x)); t.dir = 'auto'; p.replaceChildren(ta || t); if (!me) return; const st = Look.picker(x, ui, said2, !!ta);
      row.replaceChildren(...Look.shapes(st, fill)); kb.replaceChildren(...(ta || ui.open ? [Look.kinds(st, fill)] : [])); if (pick) $1('rlPanel').querySelector('[data-pick="' + CSS.escape(pick) + '"]')?.focus({ preventScroll: true });
      act.replaceChildren(...(ta ? [button('', T('cancel'), () => { ta = null; Unsent.set(slot(x), ''); if (memoOf(x)) fill(); else shut(); }), button('on', T('commentSave'), async () => { const s = Look.tidy(ta.value), first = s && !memoOf(x); if (first) Look.first(x); ta.readOnly = true; const ok = s === memoOf(x) || await save(x, s); if (!ta) return; ta.readOnly = false; if (!ok) return; ta = null; if (!p.isConnected) return; if (s) fill(); else shut(); })]
        : [button('', T('editWord'), edit), button('', T('delete'), () => wipe(x, () => { if (!p.isConnected) return; if (memoOf(x)) fill(); else shut(); }))]));
    }, edit = () => { ta = el('textarea', ''); ta.value = Unsent.get(slot(x)) || memoOf(x); ta.maxLength = 2000; ta.placeholder = T('r12_ph'); ta.ariaLabel = T('r12_memo'); ta.oninput = () => Unsent.set(slot(x), ta.value); ta.onkeydown = (e) => e.stopPropagation(); fill(); ta.focus(); };
    ui.open = false; fill(); slide('memo', label(x), row, kb, p, act); if (start) edit();
  }
  // ---------- 댓글 보기 ---------- 네 가지(talkwide.js 의 TalkWay). 트리 · 설정과 같은 기억이라 어디서 골라도 같이 바뀐다.
  const FLOW = () => T('comment') + ' · ' + TalkWay.nameOf(TalkWay.way), sw = el('div', ''), swB = button('on9', FLOW(), () => { if (pop) popShut(); else popOpen(); }); sw.id = 'rlFlowSw'; sw.hidden = true; swB.setAttribute('aria-expanded', 'false'); sw.append(swB); card.append(sw);
  // 단추 바로 위에 뜬다
  let pop = null; const popShut = (back = false) => { if (!pop) return; pop.remove(); pop = null; swB.setAttribute('aria-expanded', 'false'); if (back) swB.focus({ preventScroll: true }); };
  const popOpen = () => { pop = el('div', 'rlTwPop'); pop.append(TalkWay.menu(() => popShut(true))); card.append(pop); const c = card.getBoundingClientRect(), b = swB.getBoundingClientRect(); pop.style.right = Math.max(12, c.right - b.right) + 'px'; pop.style.bottom = c.bottom - b.top + 8 + 'px'; swB.setAttribute('aria-expanded', 'true'); clearPop(); };
  // 재생기 위에는 뜨지 않는다. 걸치면 재생기 오른쪽으로 비켜선다
  const clearPop = () => { const c = card.getBoundingClientRect(), a = pop.getBoundingClientRect(), s = $1('rlSlot').getBoundingClientRect(); if (a.left >= s.right || a.right <= s.left || a.top >= s.bottom || a.bottom <= s.top) return; pop.style.left = s.right - c.left + 10 + 'px'; pop.style.width = 'auto'; if (c.right - s.right - 10 - parseFloat(pop.style.right) < 250) pop.style.right = '12px'; };
  addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target) && !swB.contains(e.target)) popShut(); }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { e.stopPropagation(); e.preventDefault(); popShut(true); } }, true);
  const anew = () => { delete flow.dataset.tw; restart(); };
  TalkWay.on(() => { swB.textContent = FLOW(); anew(); if (cur) draw(); run(); });
  // 휴대폰은 보는 것이 먼저라, 고른 적이 없으면 비워 둔다
  const flowing = () => flat() ? !!TalkWay.picked && TalkWay.picked !== 'off' : TalkWay.way !== 'off';
  // 가로 영상: 댓글이 흐르거나 속마음이 있으면 오른쪽에 자리를 낸다. 끄면 영상이 그만큼 커진다.
  // 남의 속마음을 아직 모르면(x.asking) 자리를 먼저 비워 둔다 — 글이 뒤늦게 와도 영상이 움직이지 않는다.
  const broad = () => !card.classList.contains('tall'), roomy = () => page.classList.toggle('sideOn', !!cur && broad() && !flat() && (flowing() || !note.hidden || !!cur.asking));
  function room() {
    const free = !page.hidden && !!cur && said.length > 0 && $1('rlPanel').hidden;
    // 휴대폰: 영상 칸을 그만큼 줄여 영상과 아래 글 사이에 자리를 낸다
    if (flat()) {
      const on = free && flowing(), h = on ? { line: 42, chat: 96, all: Math.round(innerHeight * .32) }[TalkWay.way] : 0; if (page.dataset.twh !== String(h)) { page.dataset.twh = h; page.style.setProperty('--twh', h + 'px'); }
      if (!on) return null; const f = $1('rlFoot').getBoundingClientRect(), c = card.getBoundingClientRect(); return { l: 10, w: c.width - 20, b: c.bottom - Math.min(f.top, $1('rlStage').getBoundingClientRect().bottom) + 3, h: h - 6 };
    }
    // 흐르게: 가로 영상 바로 아래, 제목 오른쪽부터 영상 끝까지
    if (TalkWay.way === 'line' && broad() && free && !$1('rlHint')) {
      const c = card.getBoundingClientRect(), st = $1('rlStage').getBoundingClientRect(), f = $1('rlFoot').getBoundingClientRect(), w = $1('rlWho').getBoundingClientRect(), l = Math.max(w.right + 22, st.left + st.width * .24) - c.left, rw = st.right - c.left - l;
      if (rw >= 360) return { l, w: rw, b: Math.round(c.bottom - (f.top + f.height / 2) - 19), h: 38, strip: true };
    }
    if (!free || $1('rlHint')) return null; const { c, l } = column(), r = c.width - 100, nb = note.hidden ? 0 : Math.max(note.getBoundingClientRect().bottom, memo.hidden ? 0 : memo.getBoundingClientRect().bottom) - c.top + 18;
    if (r - l >= 150) return { l, w: Math.min(340, r - l), b: 20, h: Math.min(broad() ? 900 : 470, c.height * (broad() ? 1 : .7) - 34, c.height - 20 - Math.max(nb, 16)) };
    if (l > c.width - 142) return null; return { l, w: 130, b: 104, h: 0 };      // 흐를 자리가 없으면 켜는 단추만. 그 자리도 없으면 두지 않는다(옆 단추와 겹친다)
  }
  let shown = new Set(), reach = 0, prev = null, born = 0, last = null;
  const restart = () => { shown = new Set(); reach = film().time || 0; at = 0; last = null; flow.replaceChildren(); };
  async function load(x) {
    const me = ++turn; said = []; prev = null; anew(); if (!x || !x.t.shelf && !(x.m.comments > 0)) return; let list = [];
    // 추천 트리와 친구들의 트리: 친구들이 주고받은 말(words.js). 댓글이 아니라 화면 자료라 수에는 세지 않는다
    if (x.t.shelf) { try { await Words.load(x.t.key); list = Words.rowsFor(x.t.key, x.m.momentKey).map((r, i) => ({ id: 'w' + i, who: Words.nameOf(r[2]), friend: r[2], text: r[3] })); } catch { return; } }
    else try { list = await account.comments(x.t.key, x.m.momentKey); } catch { return; }
    if (me !== turn) return; list = list.filter((r) => r && !r.deleted && !Safe.hidesComment(r.id) && !Safe.hidesWho(r.authorHandle)).map((r) => ({ ...r, ...saidOf(r) }));
    const s0 = +x.clip.start || 0, e0 = +x.clip.end || 1e9, sec = (r) => (r.sec != null && r.sec <= e0 ? Math.max(s0, r.sec) : null), out = [];
    for (const r of list.filter((r) => !r.parentId).slice(-30)) { const t = sec(r); out.push({ ...r, t, back: false }); list.filter((q) => q.parentId === r.id).slice(0, 3).forEach((q) => out.push({ ...q, t: sec(q) ?? t, back: true })); }
    said = [...out.filter((r) => r.t != null).sort((a, b) => a.t - b.t), ...out.filter((r) => r.t == null)]; born = performance.now();
  }
  // 지금 나올 말풍선 하나. 초가 적힌 댓글은 영상이 그 초에 닿으면, 안 적힌 것은 그 사이사이에 하나씩. 답글은 앞말을 따라간다.
  function due(clock) {
    const t = film().time || 0; if (clock - born < 500 || !said.length) return null;
    if (prev != null && t < prev - 1.2) { const s0 = +cur.clip.start || 0; if (t < s0 + 2) { if (shown.size >= said.length || !shown.size) restart(); } else { flow.replaceChildren(); last = null; said.forEach((r) => { if (r.t != null && r.t > t) shown.delete(r); }); reach = t; } }      // 처음으로 돌아가면 처음부터, 뒤로 옮기면 그 초부터 다시
    else if (prev != null && t > prev + 3) said.forEach((r) => { if (r.t != null && r.t > prev && r.t < t - 1.5) shown.add(r); });      // 건너뛴 자리의 말은 쏟아 내지 않는다
    prev = t; reach = Math.max(reach, t); const gap = clock - at, a = said.find((r) => !shown.has(r) && r.t != null && r.t <= reach + .15); if (a) return gap > 1000 ? a : null;
    const b = said.find((r) => !shown.has(r) && r.t == null); return b && gap > (b.back ? 1500 : 2300) ? b : null;
  }
  // 말풍선을 누르면 댓글 판이 열린다. 자판과 화면 읽기에는 댓글 단추가 같은 일을 하므로 말풍선마다 멈추지 않는다.
  function bubble(r) {
    const side = r.mine ? 1 : last ? last.who === r.who ? last.side : 1 - last.side : 0; last = { who: r.who, side };
    const w = el('div', 'rfRow' + (r.mine ? ' me' : side ? ' alt' : '')), t = el('div', 'rfWho'), b = el('div', 'rfSay', r.text.replace(/\s+/g, ' ').trim()); b.dir = 'auto'; b.onclick = () => $1('rl_talk').click(); b.title = T('r12_seeTalk');
    t.append(el('small', '', (r.mine ? T('r12_me') : r.who) + (r.sec != null ? ' · ' + cutTime(Math.floor(r.sec)) : '')), b); w.append(face(r), t); return w;
  }
  function run() {
    if (document.hidden) return; caption(); const q = room(), on = !!q && (flat() || q.strip || q.h > 90) && flowing(); page.classList.toggle('strip9', !!q?.strip); if (!flat() && !page.hidden) { roomy(); seat(); } { const off = !q || flat(); if (sw.hidden !== off) { sw.hidden = off; if (off) popShut(); } } if (flow.hidden === on) flow.hidden = !on; if (!q) return;
    sw.style.cssText = q.strip ? 'left:' + (q.l + q.w - swB.offsetWidth).toFixed(0) + 'px;bottom:' + (q.b + 2).toFixed(0) + 'px' : 'left:' + q.l.toFixed(0) + 'px;width:' + q.w.toFixed(0) + 'px;bottom:' + q.b.toFixed(0) + 'px'; if (swB.getAttribute('aria-pressed') !== String(on)) swB.setAttribute('aria-pressed', on); if (!on) return; if (q.strip) q.w -= swB.offsetWidth + 14; else if (!flat()) { q.b += 44; q.h -= 44; }
    flow.style.cssText = 'left:' + q.l.toFixed(0) + 'px;width:' + q.w.toFixed(0) + 'px;bottom:' + q.b.toFixed(0) + 'px;height:' + q.h.toFixed(0) + 'px';
    { const way = TalkWay.way, k = cur.m.momentKey + cur.t.key, open = () => $1('rl_talk').click(), o = { face };
      if (way === 'line') { flow.style.height = '44px'; flow.style.bottom = (q.b - 2).toFixed(0) + 'px'; TalkWay.line(flow, said, k, film().playing(), open, o); return; }
      if (way === 'all') { TalkWay.list(flow, said, k, open, null, o); return; } }
    if (!film().on) return; const clock = performance.now(), r = due(clock); if (!r) return;
    at = clock; shown.add(r); const w = bubble(r); flow.append(w); while (flow.childElementCount > 1 && flow.scrollHeight > flow.clientHeight + 2) flow.firstChild.remove();
    if (reduced()) return; const h = w.offsetHeight + 9; for (const c of flow.children) c.animate([{ translate: '0 ' + h + 'px' }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.22,.8,.24,1)' }); w.animate([{ opacity: 0, scale: .9 }, { opacity: 1, scale: 1 }], { duration: 300, easing: 'ease-out' });
  }
  setInterval(run, 300); addEventListener('resize', () => { if (cur && !page.hidden && !writing) draw(); });
  // 댓글 판 머리에도 같은 네 가지. 넓은 화면에서 고르면 판이 닫히고 바로 옆에 나온다.
  const swap = () => TalkWay.menu((k) => { if (!flat() && k !== 'off') { close(); run(); } });
  return {
    get writing() { return writing || ui.open && !memo.hidden; }, sheet, swap, draw, seat, reload() { if (cur) load(cur); },
    // 다른 순간으로 가면 쓰던 글은 저장한다
    paint(x) { const same = cur && x && cur.m === x.m; if (!same) { leave?.(); ui.open = false; } else if (writing) return; cur = x; draw(); if (!same) load(x); },
    leave() { leave?.(); void Look.flush(); }
  };
}
