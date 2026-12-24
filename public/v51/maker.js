// #3184: 트리 만들어 줘 · 골라서 모으기(디자인 v7.12 의 maker.js · gather.js). 창을 새로 띄우지 않고 AI 창의 대화 안에서 보여 준다.
//   말에서 누구 · 느낌 · 낱말을 규칙으로 읽고(maker-read.mjs) 내 순간 · 추천 트리 · 공개 순간에서 모은다. AI 를 부르지 않는다.
//   친구가 일하는 줄은 정말 기다리는 동안에만 움직인다. 유튜브는 저절로 찾지 않는다 — 회원이 [유튜브에서 더 찾기]를 누른 때 한 번만.
//   저장은 [n개로 트리 만들기]를 누른 때에만 한다. 남의 메모는 보지도 옮기지도 않는다. 이 파일은 쓸 때 받는다.
import { read, pick, seek, once, listUrl } from './maker-read.mjs';
import { put, picks, own, shelf, known, plant, open } from './hub.js';

const { el, button } = LT, { tints, mood, feelName, glyphs } = Feel51, MOST = 60, SHOW = 30, FEW = 12;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/maker.css'; l.onload = l.onerror = ok; document.head.append(l); });

const call = (id) => People.name(id).split(' ').at(-1), names = () => People.all().map((id) => ({ id, call: call(id), full: People.name(id) })), match = (text) => People.of({ videoTitle: text });
const how = { whoOf: (r) => People.of(r.m), moodOf: (r) => mood(r.m) };
const opt = { people: match }, near = (rows, q, least) => pick(rows, q, how, opt, least);
const callName = (q) => { const w = q.who.slice(0, 3).map(call), a = w.join(q.both ? ' × ' : ', '), b = [...q.feels.slice(0, 2).map(feelName), ...q.words.map((x) => x.alt[0])].join(' · '); return (a && !b ? T('hb_feelTree', { x: a }) : [a, b].filter(Boolean).join(' · ') || T('gt_name')).slice(0, 40); };
const live = (node) => Ask51.holds(node);
// 공개 순간: 부른 이름과 낱말만 보낸다. 회원이 바뀌었으면 null, 못 읽었으면 던진다.
async function openOnes(q) {
  const words = seek(q, call); if (!words.length) return [];
  const got = await Limo51.openRows(words); if (got === null) return null;
  return known(got).map((r) => ({ ...r, fields: { note: r.m.note, title: r.m.videoTitle, tree: r.t.name } }));
}

// 친구 한 줄: 기다리는 동안만 움직이고, 끝나면 그 자리에서 결과로 바뀐다.
function crew(host, face, text) {
  const p = el('p', 'mkCrew on'), i = el('img'), s = el('span', '', T('mk_line', { x: T(Brand.nameKey(face)), y: text })); i.src = LT.lemon(face); i.alt = '';
  p.append(i, s, el('i', 'mkDots')); host.append(p); Reach.say(s.textContent);
  return (said, again = null) => { p.classList.remove('on'); s.textContent = said; if (again) p.append(button('mkAgain', T('loadFailedRetry'), again)); };
}

// ---------- 고른 순간들: 그림을 누르면 빠지고, 다시 누르면 들어온다 ----------
// more: 유튜브에서 더 찾을 말. 회원이고 순간이 모자랄 때만 단추가 나온다.
export function board(room, rows, name, { q = null } = {}) {
  const box = el('div', 'mkBox'), grid = el('div', 'mkGrid'), foot = el('div', 'mkFoot'), title = el('input', 'mkName'), off = new Set(), had = new Set(rows.map((r) => r.m.id)); let list = rows.slice(), youtube = null;
  grid.setAttribute('role', 'group'); grid.ariaLabel = T('mk_grid'); title.value = name; title.maxLength = 40; title.autocomplete = 'off'; title.ariaLabel = T('mk_name'); title.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  const kept = () => list.filter((r) => !off.has(r.m.momentKey) && (r.mine || r.yt || Limo51.shows(r))).slice(0, MOST);
  const make = button('akYes', '', () => plant(kept(), title.value.trim() || name, false, make, { memo: true, board: true }));
  const count = () => { const n = kept().length; make.textContent = T('mk_make', { n }); make.disabled = !n; };
  const draw = () => { Reach.hold(grid, drawGrid, () => title); count(); };
  function drawGrid() {
    const apart = Limo51.apart(list);
    grid.replaceChildren(...list.map((r) => {
      const k = r.m.momentKey, text = apart.get(r) || Limo51.head(r), from = r.yt ? T('mk_yt') : r.mine ? T('limo_mine') : r.t.shelf ? T('lovetreePick') : r.t.who || T('sfUnnamed');
      const b = button('mkOne', '', () => { if (off.has(k)) off.delete(k); else off.add(k); b.setAttribute('aria-pressed', String(!off.has(k))); count(); });
      b.setAttribute('aria-pressed', String(!off.has(k))); b.append(Limo51.shot(r.m), el('b', '', text), el('small', r.yt ? 'mkYt' : '', from));
      if (!r.mine && !r.yt) Limo51.watch(b, r, () => { list = list.filter((x) => x !== r); count(); });
      return b;
    }));
  }
  draw(); box.append(grid);
  const can = Store.nick && q && (q.who.length || q.words.length || q.feels.length);
  if (can && rows.length < FEW) {
    const steps = el('div', 'mkSteps'), search = async () => {
      youtube.hidden = true; steps.replaceChildren(); const done = crew(steps, 'laugh', T('mk_ytOn'));
      const got = await FindAdd.ask([...q.who.map(People.name), ...q.words.map((w) => w.alt[0]), ...q.feels.map(feelName)].join(' ')); if (!live(room)) return;
      if (got.state === 'fail') { done(T('fa_fail'), search); return; }
      if (got.state !== 'ok' && got.state !== 'empty') { done(T(got.state === 'limit' ? 'fa_limit' : 'pleaseLogInAgain')); return; }
      const fit = got.items.filter((x) => !had.has(x.videoId)).map((x) => ({ yt: true, mine: false, t: { key: '', name: x.channelTitle, who: '' }, m: { id: x.videoId, momentKey: 'yt' + x.videoId, start: 0, hit: 0, end: 0, whole: true, out: false, note: '', memo: '', shape: '', vertical: false, videoTitle: x.title.slice(0, 64) } }))
        .filter((r) => { const who = People.of(r.m); return !q.who.length || (q.both ? q.who.every((p) => who.includes(p)) : q.who.some((p) => who.includes(p))); }).slice(0, SHOW - list.length);
      done(T(fit.length ? 'mk_ytN' : 'mk_ytNone', { n: fit.length })); if (fit.length) { list = [...list, ...fit]; draw(); if (!foot.isConnected) box.append(foot); }
    };
    youtube = button('mkMore', T('mk_ytMore'), search); box.append(youtube, steps);
  }
  foot.append(title, make); if (list.length) box.append(foot);
  room.append(box); return { set(next) { list = next; draw(); } };      // 뺀 것과 고친 이름은 그대로 둔다
}

// ---------- 트리 만들어 줘 ----------
// 보기는 정말 모아지는 말만.
async function hints() {
  const mine = own(), rows = [...mine, ...(await shelf())], n = new Map(), two = new Map();
  for (const r of mine.length ? mine : rows) { const w = People.of(r.m); for (const p of w) n.set(p, (n.get(p) || 0) + 1); for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) { const k = [w[i], w[j]].sort().join('|'); two.set(k, (two.get(k) || 0) + 1); } }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).map((x) => x[0]), pair = top(two)[0]?.split('|').map(call), ps = top(n).map(call), out = [];
  for (const w of [pair && T('mk_hint2', { a: pair[0], b: pair[1] }), ps[0] && T('mk_hintLaugh', { x: ps[0] }), ps[1] && T('mk_hintCute', { x: ps[1] }), T('mk_hintFlutter')].filter(Boolean)) if (near(rows, readIt(w)).length) out.push(w);
  return out;
}
const readIt = (text) => read(text, { names: names(), match, mine: new Set(own().flatMap((r) => People.of(r.m))) });
export async function ask(expect) {
  const room = open(T('mk_title')); put(room, T('mk_ask')); expect(); const ex = await hints(); if (!live(room)) return;
  if (ex.length) room.append(picks(ex.map((x) => [x, () => make(x)])));
}
export async function make(text) {
  await ready; const q = readIt(text), room = open(text), steps = el('div', 'mkSteps');
  if (!q.who.length && !q.feels.length && !q.words.length) { put(room, T('mk_more')); const ex = await hints(); if (live(room) && ex.length) room.append(picks(ex.map((x) => [x, () => make(x)]))); return; }
  put(room, T('mk_read', { x: callName(q) })); room.append(steps);
  const mine = own(), ownOnes = near(mine, q); let done = crew(steps, 'wave', T('mk_shelfOn'));
  const rest = known(await shelf()); if (!live(room)) return; const shelfOnes = near(rest, q); done(T(Store.nick ? 'mk_shelfN' : 'mk_shelfG', { n: shelfOnes.length, m: ownOnes.length }));
  done = crew(steps, 'glasses', T('mk_openOn')); let far = [], failed = false;
  try { far = await openOnes(q); if (far === null) return; } catch { failed = true; } if (!live(room)) return;
  const openIt = near(far, q); done(failed ? T('hb_openFail') : T('mk_openN', { n: openIt.length }), failed ? () => make(text) : null);
  let rows = once([...ownOnes, ...shelfOnes, ...openIt]).slice(0, SHOW), used = q; const all = [...mine, ...rest, ...(far || [])];
  // 적은 낱말을 다 담은 것이 없으면 반 넘게 담은 것부터 고르고, 그렇게 말한다.
  if (!rows.length && q.words.length > 1) { rows = near(all, q, Math.ceil(q.words.length / 2)).slice(0, SHOW); if (rows.length) put(room, T('mk_half')); }
  // 사람이나 느낌은 맞는데 낱말까지 맞는 것이 없으면, 낱말을 빼고 고르고 그렇게 말한다.
  if (!rows.length && q.words.length && (q.who.length || q.feels.length)) { used = { ...q, words: [] }; rows = near(all, used).slice(0, SHOW); if (rows.length) put(room, T('mk_loose', { x: q.words.map((w) => w.alt[0]).join(' · ') })); }
  if (rows.length) put(room, T('mk_done', { n: rows.length })); else if (!failed) put(room, T(q.both ? 'mk_noneBoth' : 'mk_none'));
  board(room, rows, callName(used), { q });
  if (q.both && !rows.length) room.append(picks([[T('gt_any'), () => gather({ ...q, both: false })]]));
}

// ---------- 골라서 모으기 ----------
export async function gather(start = {}) {
  await ready; const o = { who: [], feels: [], both: true, text: '', wide: !Store.nick, ...start }, room = Ask51.place(T('gt_title'), 'gather'), form = el('div', 'gtForm'), say = el('p', 'gtSay'), out = el('div'), warn = el('div', 'hbPick'); let far = [], state = '', turn = 0, all = false, timer = 0, panel = null, rest = [];
  if (start.words?.length) o.text = start.words.map((w) => w.alt[0]).join(' ');
  say.setAttribute('role', 'status');
  const who = el('div', 'hbPick'), both = el('div', 'hbPick'), feel = el('div', 'hbPick'), where = el('div', 'hbPick'), word = el('input', 'mkName');
  word.maxLength = 30; word.autocomplete = 'off'; word.value = o.text; word.placeholder = T('gt_wordSay'); word.ariaLabel = T('gt_word'); word.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  word.oninput = () => { o.text = word.value; clearTimeout(timer); timer = setTimeout(change, 350); };
  const part = (label, ...x) => { const s = el('section'), h = el('h3', '', label); s.setAttribute('role', 'group'); s.ariaLabel = label; s.append(h, ...x); return s; };
  form.append(part(T('gt_who'), who, both), part(T('gt_feel'), feel), part(T('gt_word'), word), part(T('gt_where'), where)); room.append(form, say, warn, out);
  const toggle = (host, rows) => { const at = [...host.children].indexOf(document.activeElement); host.replaceChildren(...rows.map(([text, on, act, tint]) => { const b = button('', text, act); if (on !== null) b.setAttribute('aria-pressed', String(on)); if (tint) b.style.setProperty('--c', tint); return b; })); if (at >= 0) (host.children[at] || host.lastElementChild)?.focus({ preventScroll: true }); };
  const query = () => ({ who: o.who, both: o.both && o.who.length > 1, feels: o.feels, words: Limo51.split(o.text).words.filter((w) => !w.who).concat(Limo51.split(o.text).words.filter((w) => w.who)).slice(0, 4) });
  const pool = () => (o.wide ? [...own(), ...rest, ...far] : own());
  function paint(late = false) {
    const n = new Map(o.who.map((p) => [p, 0])); for (const r of once(pool())) for (const p of People.of(r.m)) n.set(p, (n.get(p) || 0) + 1);
    const ps = [...n].sort((a, b) => o.who.includes(b[0]) - o.who.includes(a[0]) || b[1] - a[1]), few = all ? ps : ps.slice(0, 8);
    toggle(who, [...few.map(([p, c]) => [call(p) + ' ' + c, o.who.includes(p), () => { o.who = o.who.includes(p) ? o.who.filter((x) => x !== p) : [...o.who, p]; change(); }]), ...(ps.length > few.length ? [[T('showMore'), null, () => { all = true; paint(); }]] : [])]);
    if (!ps.length) who.replaceChildren(el('p', 'gtNone', T('gt_noWho')));
    both.hidden = o.who.length < 2; toggle(both, [[T('gt_both'), o.both, () => { o.both = true; change(); }], [T('gt_any'), !o.both, () => { o.both = false; change(); }]]);
    toggle(feel, glyphs.map((_, k) => [feelName(k), o.feels.includes(k), () => { o.feels = o.feels.includes(k) ? o.feels.filter((x) => x !== k) : [...o.feels, k]; change(); }, tints[k]]));
    toggle(where, [...(Store.nick ? [[T('gt_mine'), !o.wide, () => { o.wide = false; change(); }]] : []), [T('gt_wide'), o.wide, () => { o.wide = true; change(); }]]);
    const q = query(), some = q.who.length || q.feels.length || q.words.length, rows = some ? near(pool(), q).slice(0, MOST) : [];
    say.textContent = !some ? T('gt_start') : state === 'wait' ? T('limo_wait') : rows.length ? T('gt_found', { n: rows.length }) : T(state === 'fail' ? 'hb_openFail' : 'gt_none');
    warn.replaceChildren(...(state === 'fail' ? [button('', T('loadFailedRetry'), change)] : [])); warn.hidden = state !== 'fail'; if (state === 'fail' && rows.length) say.textContent += ' ' + T('hb_openFail');
    if (late && panel && rows.length) { panel.set(rows); return; }
    out.replaceChildren(); panel = null;
    if (rows.length) panel = board(out, rows, callName(q));
  }
  // 고른 것이 바뀌면 화면 안의 것으로 바로 다시 고르고, 공개 순간은 뒤에 이어 붙인다.
  async function change() {
    clearTimeout(timer); const mark = ++turn, q = query(), some = q.who.length || q.feels.length || q.words.length; far = []; state = o.wide && some ? 'wait' : ''; paint();
    if (!o.wide) return;
    if (!rest.length) { rest = known(await shelf()); if (mark !== turn || !live(room)) return; paint(true); }
    if (!some) return;
    try { const got = await openOnes(q); if (got === null || mark !== turn || !live(room)) return; far = got; state = ''; } catch { if (mark !== turn || !live(room)) return; state = 'fail'; }
    paint(true);
  }
  void change();
}

// ---------- 재생목록 주소: 지금 있는 재생목록 담기 화면을 연다 ----------
export function playlist(text) {
  const url = listUrl(text); Ask51.close(); if (!Composer.on) Composer.open();
  setTimeout(() => { const a = document.getElementById('address'); a.value = url; a.dispatchEvent(new Event('input', { bubbles: true })); }, 40);
}
