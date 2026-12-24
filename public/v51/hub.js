// #3184: AI 창의 첫 화면(디자인 v7.12 의 hub.js). 내 친구 · 할 수 있는 것 여섯 · 지금 보는 순간에서 할 일 · 아래에 사용법과 새 소식과 약관.
//   AI 를 부르지 않는다. 담은 순간과 추천 트리와 공개 순간에서 규칙으로 고르고, 수는 세어서 말한다. 없으면 없다고 하고, 못 읽었으면 [다시 시도]를 둔다.
//   이 파일과 hub.css 는 창을 처음 열 때 받는다(ask.js 의 loadHub). 찾기와 줄 그리기는 limo.js 의 것을 그대로 쓴다.
import { openNote } from '/v41/memo-heads.mjs';
import { asked, listUrl } from './maker-read.mjs';

const { el, button } = LT, { tints, mood, feelName } = Feel51, KEY = 'lt5.hubPlan', VIDEO = /^[\w-]{11}$/;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/hub.css'; l.onload = l.onerror = ok; document.head.append(l); });

const word = (k, x) => T(k, x);      // 이어 붙인 열쇠

// ---------- 재료 ----------
export const own = () => Limo51.own().filter((r) => VIDEO.test(r.m.id));
export const shelf = async () => { await Limo51.shelfReady(); return Limo51.shelf().filter((r) => VIDEO.test(r.m.id) && !r.m.gone); };
export const known = (rows) => rows.filter((r) => !Store.nick || !Taste.forgets(r.m, r.t));      // '이건 잊어 줘' 한 것은 고르지 않는다
const mix = (a) => { const l = a.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const once = (rows) => { const seen = new Set(); return rows.filter((r) => !seen.has(r.m.id) && seen.add(r.m.id)); };
const likes = () => (Store.nick ? Taste.keys().filter((k) => k[0] === 'p').map((k) => k.slice(2)) : []);
const because = (r, reason) => ({ ...r, reason });
const short = (id) => People.name(id).split(' ').at(-1);
// 고른 말투(내 취향). 고르지 않았으면 다정하게.
const say = (k, x) => word('hb_' + k + '_' + (({ chat: 'chat', chic: 'chic' })[Store.nick && account.tasteNow()?.tone] || 'sweet'), x);

// 트리 만들어 줘 · 골라서 모으기(maker.js)는 쓸 때 받는다. 받지 못하면 그렇게 말하고 다시 시도하게 한다.
let expecting = false;      // [트리 만들어 줘]를 누른 뒤의 첫 말은 그 부탁으로 읽는다
const maker = (act, title = T('mk_title')) => void import('/v51/maker.js').then(async (m) => { await m.ready; act(m); }, () => put(open(title), T('listLoadFailed'), acts([[T('loadFailedRetry'), () => maker(act, title)]])));
const makeTree = () => maker((m) => void m.ask(() => { expecting = true; focusInput(); }));
export const gather = () => { expecting = false; maker((m) => void m.gather(), T('gt_title')); };

// ---------- 답 놓기 ----------
const acts = (rows) => { const w = el('div', 'akActs'); w.append(...rows.map(([text, act, main]) => { const b = button(main ? 'akYes' : '', text, act); return b; })); return w; };
export const picks = (rows) => { const w = el('div', 'hbPick'); w.append(...rows.map(([text, act, tint]) => { const b = button('', text, act); if (tint) b.style.setProperty('--c', tint); return b; })); return w; };
export function put(room, text, ...more) {
  const w = el('div', 'lmSay'); w.append(el('p', '', text), ...more.filter(Boolean)); room.append(w); Reach.say(text); return w;
}
export const open = (q) => { expecting = false; return Ask51.place(q); };
const busyIn = (room) => { const p = el('p', 'hbWait', T('limo_wait')); room.append(p); return () => p.remove(); };

// ---------- 고른 순간으로 트리 만들기: 단추를 누른 때에만 저장한다 ----------
// 메모는 옮기지 않는다. 메모의 첫머리가 옮겨 간 한마디도 비운다(새 트리에는 견줄 메모가 없어 나중에 가려지지 않는다).
const bare = (m) => ({ id: m.id, momentKey: newKey(), start: m.start || 0, hit: m.hit ?? m.start ?? 0, end: m.end || 0, whole: !!m.whole, out: false, note: openNote(m), memo: '', shape: m.shape || '', vertical: !!m.vertical, videoTitle: m.videoTitle || '' });
// 내 순간과 추천 순간은 한 번에, 남의 공개 순간은 지금의 [담기]와 같은 길로 트리마다 한 번씩 담는다(어느 트리에서 왔는지가 그 길의 규칙대로 남는다).
// 담기는 10초에 다섯 번까지라, 한도에 걸리면 조금 기다렸다가 이어 담는다.
// memo: 내 순간의 메모와 적어 둔 사람을 함께 옮긴다(골라서 만드는 트리). 남의 것은 언제나 옮기지 않는다.
const whole = (m) => ({ ...bare(m), note: m.note || '', memo: m.memo || '', ...(m.ticks?.length ? { ticks: m.ticks } : {}), ...(m.people?.length ? { people: m.people } : {}), ...(m.at ? { at: m.at } : {}) });
async function grow(rows, name, memo) {
  const mine = rows.filter((r) => r.mine || r.t.shelf || r.yt), others = rows.filter((r) => !mine.includes(r)); let key = '', left = 0;
  if (mine.length) key = (await account.save({ name, kind: 'basic', skin: 'mind', moments: mine.map((r) => (memo && r.mine ? whole(r.m) : bare(r.m))) })).key;
  const by = new Map(); for (const r of others) by.set(r.t.key, [...(by.get(r.t.key) || []), r.m.momentKey]);
  for (const [from, momentKeys] of by) for (let turn = 0; ; turn++) {
    try {
      const got = await account.take(from, { momentKeys, ...(key ? { into: key } : {}) });
      if (!key) { key = got.key; await account.rename(key, name).catch(() => {}); }
      break;
    } catch (e) {
      if (e?.status === 429 && turn < 3) { await new Promise((r) => setTimeout(r, 10500)); continue; }
      left += momentKeys.length; if (!key && left === others.length) throw e; break;
    }
  }
  await Store.load(); return { key, left };
}
let growing = false;
export async function plant(rows, name, send, b, { memo = false, board = false } = {}) {
  if (growing) return;
  if (!Store.nick) { later(rows, name, send, board); LT.login(); return; }
  growing = true; const was = b?.textContent; if (b) { b.disabled = true; b.textContent = T('hb_growing'); }
  try {
    const { key, left } = await grow(rows.slice(0, 60), name.slice(0, 40), memo);
    if (innerWidth <= 760 || innerHeight <= 500) Ask51.close();
    if (b) b.textContent = T('hb_grown'); LT.go('/tree?t=' + encodeURIComponent(key)); if (left) LT.toast(T('hb_left', { n: left }));
    if (send) for (let i = 0; i < 60; i++) { if (TreePage.tree?.key === key) { Share.open(TreePage.tree); break; } await new Promise((r) => setTimeout(r, 150)); }
  } catch { LT.toast(T('pleaseTryAgain')); if (b) { b.disabled = false; b.textContent = was; } } finally { growing = false; }
}
const planted = (rows, name, text = T('hb_plant'), send = false) => { let b = null; const w = acts([[text, () => plant(rows, name, send, b), true]]); b = w.firstChild; return w; };
// 손님이 고른 것은 이 탭에만 적어 두었다가, 로그인하고 돌아오면 그대로 다시 보인다. 손님에게는 메모가 없다.
export function later(rows, name, send, board = false) { try { sessionStorage.setItem(KEY, JSON.stringify({ name, send, board, rows: rows.slice(0, 60).map((r) => ({ m: { ...bare(r.m), momentKey: r.m.momentKey }, t: { key: r.t.key, name: r.t.name, who: r.t.who || '', shelf: !!r.t.shelf } })) })); } catch { /* 저장소가 막혔으면 로그인만 한다 */ } }
export function resume() {
  let v = null; try { v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch { return; }
  const rows = (Array.isArray(v?.rows) ? v.rows : []).filter((r) => r?.m && r.t && VIDEO.test(r.m.id)).map((r) => ({ m: r.m, t: r.t, mine: false }));
  if (!rows.length) return;
  if (v.board) { maker((m) => { const room = open(''); put(room, T('hb_resume')); m.board(room, rows, String(v.name || T('myTree'))); }); return; }
  put(open(''), T('hb_resume'), Limo51.list(rows), planted(rows, String(v.name || T('myTree')), v.send ? T('hb_pitchSend') : T('hb_plant'), v.send === true));
}

// ---------- 여섯 ----------
// 보기로 내놓는 말은 정말 찾아지는 것만.
async function words() {
  const room = open(T('hb_find')), done = busyIn(room), rows = [...own(), ...(await shelf())], who = likes()[0], tries = [who && T('hb_try0', { x: short(who) }), ...T('hb_tries').split('|')].filter(Boolean), ok = [];
  for (const w of tries) { const q = Limo51.split(w); if (q.words.length && Limo51.rank(q, rows).length) ok.push(w); if (ok.length > 3) break; }
  done(); put(room, T('hb_findHow'), ok.length ? picks(ok.map((w) => [w, () => Limo51.look(w)])) : null); focusInput();
}
const focusInput = () => { if (!Reach.quiet()) document.getElementById('askInput').focus({ preventScroll: true }); };
const feels = () => put(open(T('hb_feel')), T('hb_feelAsk'), picks([0, 1, 2, 3, 4].map((k) => [feelName(k), () => feel(k), tints[k]])));
async function feel(k) {
  const n = feelName(k), room = open(T('hb_feelNeed', { x: n })), done = busyIn(room), like = likes(), fits = (r) => mood(r.m) === k;
  const mine = known(own().filter(fits)), rest = known((await shelf()).filter(fits)), near = (r) => (People.of(r.m).some((p) => like.includes(p)) ? 1 : 0);
  const rows = once([...mix(mine).slice(0, 3), ...mix(rest).sort((a, b) => near(b) - near(a))]).slice(0, 6);
  done(); if (!rows.length) { put(room, T('hb_feelNone')); return; }
  put(room, say('feel', { x: n }), Limo51.list(rows, undefined, { few: 6 }), rows.length > 1 ? planted(rows, T('hb_feelTree', { x: n })) : null);
}
// 하루 동안은 같은 셋이다. 고른 까닭을 한 줄로 적는다.
async function today() {
  const room = open(T('hb_today')), done = busyIn(room), like = likes(), mine = known(own()), have = new Set(own().map((r) => r.m.id)), pool = once(known((await shelf()).filter((r) => !have.has(r.m.id)))), out = [];
  const seed = [...(new Date().toDateString() + (Store.nick || ''))].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7), at = (a, k) => a[(seed + k * 7) % a.length], push = (r, why) => { if (r && !out.some((x) => x.m.id === r.m.id)) out.push(because(r, why)); };
  const old = mine.filter((r) => Date.now() - (r.m.at || Date.now()) > 6048e5), was = old.length ? at(old, 0) : null;
  if (was) push(was, T('hb_whyOld', { n: Math.floor((Date.now() - was.m.at) / 864e5) }));
  const near = pool.filter((r) => People.of(r.m).some((p) => like.includes(p))), field = Store.nick ? Taste.keys().filter((k) => k[0] === 'f') : [], kin = pool.filter((r) => field.some((k) => fitsField(k, r)));
  for (let i = 0; i < near.length && out.length < 2; i++) { const r = at(near, i); push(r, T('hb_whyLike', { x: People.name(People.of(r.m).find((p) => like.includes(p))) })); }
  for (let i = 0; i < kin.length && out.length < 2; i++) { const r = at(kin, i); push(r, T('hb_whyField', { x: Taste.name(field.find((k) => fitsField(k, r))) })); }
  for (let i = 0; i < pool.length && out.length < 3; i++) push(at(pool, i + 3), T('hb_whyNew'));
  done(); put(room, out.length ? say('today') : T('hb_todayNone'), out.length ? Limo51.list(out) : null);
}
const fitsField = (k, r) => Taste.fits(k, r.m, r.t);
// 같은 마음: 내가 쓴 말에서 낱말을 골라 찾고, 없으면 같은 느낌으로 찾는다.
async function same() {
  const room = open(T('hb_same')), mine = own().filter((r) => r.m.memo || r.m.note).sort((a, b) => (b.m.at || 0) - (a.m.at || 0)), src = once(mine.length ? mine : mix(await shelf()).filter((r) => r.m.note)).slice(0, 4);
  if (!src.length) { put(room, T('hb_sameNone')); return; }
  put(room, T(mine.length ? 'hb_sameAsk' : 'hb_sameAskShelf'), Limo51.list(src.map((r) => ({ ...r, text: r.m.memo || r.m.note })), undefined, { go: (r) => alike(r) }));
}
// 흔한 말과 사람 이름은 마음의 낱말로 치지 않는다.
const PLAIN = /^(오늘|어제|내일|진짜|정말|너무|완전|계속|처음|다시|매일|여기|항상|그냥|이래|이렇|그렇|보고|봤|보는|나는|나도|내가|네가|우리|있다|있어|없다|같다|같아|하는|하고|되는|그리고|하지만|그래서|때문|the|and|for|you|this|that|with)/;
const hearts = (text) => (text ? Limo51.split(text).words.filter((w) => !w.who && w.alt[0].length > 1 && !PLAIN.test(w.alt[0])).slice(0, 5) : []);
async function alike(x) {
  const line = String(x.m.memo || x.m.note || '').replace(/\s+/g, ' ').trim(), room = open(line ? '“' + line.slice(0, 24) + (line.length > 24 ? '…' : '') + '”' : T('hb_alike')), done = busyIn(room);
  const all = known([...own(), ...(await shelf())]).filter((r) => r.m.id !== x.m.id), words = hearts([x.m.memo, x.m.note].filter(Boolean).join(' '));
  const near = words.length ? Limo51.rank({ words, phrase: '' }, all).filter((r) => r.why === 'memo' || r.why === 'note') : [];
  // 서버로 가는 것은 한마디에서 고른 낱말뿐이다. 메모와, 메모에서 옮겨 온 한마디는 화면 안에서만 쓴다.
  const sent = [...new Set(hearts(openNote(x.m)).map((w) => String(w.alt[0]).trim()))]; let far = [], failed = false;
  if (sent.length) { try { far = (await Limo51.openRows(sent)) || []; } catch { failed = true; } }
  // 많이 맞은 것이 위로 온다: 공개 순간도 같은 잣대로 줄을 세운다.
  const open51 = known(far).filter((r) => r.m.id !== x.m.id).map((r) => ({ ...r, fields: { note: r.m.note } }));
  let rows = once(words.length ? Limo51.rank({ words, phrase: '' }, [...near, ...open51]) : []).slice(0, 8), feeling = false;
  if (!rows.length && mood(x.m) < 5) { rows = once(mix(all.filter((r) => mood(r.m) === mood(x.m)))).slice(0, 6); feeling = rows.length > 0; }
  done();
  const again = failed ? acts([[T('loadFailedRetry'), () => alike(x)]]) : null;
  if (!rows.length) { put(room, T(failed ? 'limo_fail' : 'hb_alikeNone'), again); return; }
  put(room, feeling ? T('hb_alikeFeel', { x: feelName(mood(x.m)) }) : say('alike'), Limo51.list(rows, feeling ? undefined : { words }, { few: 6 }), rows.length > 1 ? planted(rows, openNote(x.m).slice(0, 20) || T('hb_same')) : null);
  if (failed) put(room, T('hb_openFail'), again);
}
async function pitch() {
  const room = open(T('hb_pitch')), done = busyIn(room), all = known([...own(), ...(await shelf())]), n = new Map();
  for (const r of once(all)) for (const p of People.of(r.m)) n.set(p, (n.get(p) || 0) + 1);
  const first = likes(), ids = [...n].filter(([, c]) => c > 3).sort((a, b) => first.includes(b[0]) - first.includes(a[0]) || b[1] - a[1]).map(([p]) => p).slice(0, 10);
  done(); put(room, T(ids.length ? 'hb_pitchAsk' : 'hb_pitchNone'), ids.length ? picks(ids.map((p) => [People.name(p), () => five(p)])) : null);
}
// 다섯 장면의 차례: 뭉클 · 웃음 · 귀여움 · 설렘 · 멋짐. 없는 느낌은 다른 장면으로 채운다.
async function five(id) {
  const name = People.name(id), room = open(name), done = busyIn(room), all = once(mix(known([...own(), ...(await shelf())]).filter((r) => People.of(r.m).includes(id)))), out = [];
  for (const k of [2, 1, 4, 0, 3]) { const r = all.find((x) => mood(x.m) === k && !out.includes(x)); if (r) out.push(r); }
  for (const r of all) if (out.length < 5 && !out.includes(r)) out.push(r);
  const rows = out.slice(0, 5); done();
  const w = put(room, say('pitch', { n: rows.length }), Limo51.list(rows.map((r) => (mood(r.m) < 5 ? because(r, feelName(mood(r.m))) : r))), planted(rows, T('hb_pitchTree', { x: name, n: rows.length }), T('hb_pitchSend'), true));
  if (all.length > rows.length) w.lastChild.append(button('', T('hb_pitchAgain'), () => five(id)));
}
// 내 통계: 세어서 나온 수만 쓴다.
function look() {
  const room = open(T('hb_look')), rows = Limo51.own();
  if (rows.length < 3) { put(room, T('hb_lookFew', { n: rows.length }), acts([[T('hb_lookAdd'), () => { if (!Store.nick) { LT.login(); return; } Ask51.close(); Composer.open(); }]])); return; }
  const n = [0, 0, 0, 0, 0], who = new Map(); for (const r of rows) { const k = mood(r.m); if (k < 5) n[k]++; for (const p of People.of(r.m)) who.set(p, (who.get(p) || 0) + 1); }
  const top = Math.max(...n), best = [...who].sort((a, b) => b[1] - a[1]), dated = rows.filter((r) => r.m.at).sort((a, b) => a.m.at - b.m.at)[0], bars = el('div', 'hbBars');
  n.forEach((c, k) => { if (!c) return; const line = el('div'), bar = el('i'); bar.style.setProperty('--c', tints[k]); bar.style.setProperty('--w', Math.max(6, c / top * 100) + '%'); line.append(el('span', '', feelName(k)), bar, el('em', '', String(c))); bars.append(line); });
  const lines = [T('hb_lookN', { n: rows.length, t: Store.trees.length }), top && T('hb_lookFeel', { x: n.flatMap((c, k) => (c === top ? [feelName(k)] : [])).join(' · '), n: top }), best.length && T('hb_lookWho', { x: People.name(best[0][0]), n: best[0][1] }), dated && LT.days(dated.m.at)].filter(Boolean), list = el('ul', 'hbFacts');
  list.append(...lines.map((x) => el('li', '', x)));
  put(room, T('hb_lookHead'), list, top ? bars : null, dated ? firstOf(dated) : null, best.length ? picks(best.slice(0, 4).map(([p]) => [T('hb_lookSee', { x: short(p) }), () => { if (innerWidth <= 760) Ask51.close(); LT.go('/p/' + encodeURIComponent(p)); }])) : null);
}
const firstOf = (r) => { const w = el('div', 'hbFirst'); w.append(el('small', '', T('hb_lookFirst')), Limo51.list([r])); return w; };

// ---------- 보고 있는 순간에서 ----------
const here = () => (!$('treePage').hidden && TreePage.tree && TreePage.now ? { m: TreePage.now, t: TreePage.tree, mine: !!TreePage.tree.mine } : null);
const saidHere = (m) => Limo51.own().filter((r) => r.m.id === m.id && (r.m.memo || r.m.note));
function said() { const x = here(); if (!x) return; const rows = saidHere(x.m); put(open(T('hb_said')), T(rows.length ? 'hb_saidSay' : 'hb_saidNone'), rows.length ? Limo51.list(rows.map((r) => ({ ...r, text: r.m.memo || r.m.note }))) : null); }

const CARDS = [['find', words, 'glasses'], ['feel', feels, 'heart'], ['same', same, 'rewind'], ['today', today, 'wave'], ['pitch', pitch, 'laugh'], ['look', look, 'phones']];
// 적은 말로 부르는 것: 재생목록 주소 · 트리 만들어 줘 · 통계.
export function wants(text) { const was = expecting; expecting = false; if (listUrl(text)) { maker((m) => m.playlist(text)); return true; } if (was || asked(text)) { maker((m) => void m.make(text)); return true; } if (/통계/.test(text) && !/어떻게|방법/.test(text)) { look(); return true; } return false; }

export function front({ resume: back = null, chips = [] } = {}) {
  expecting = false;
  const w = el('div', 'hub'), keys = Store.nick ? Taste.keys() : [], some = [...keys.filter((k) => k[0] === 'p').slice(0, 2), ...keys.filter((k) => k[0] === 'm').slice(0, 1), ...keys.filter((k) => k[0] === 'f').slice(0, 1)].map(Taste.name), top = el('div', 'hbTop'), pal = el('img'), t = el('span');
  pal.src = Brand.src(Brand.now); pal.alt = ''; t.append(el('b', '', T('hb_hi')), el('small', '', !Store.nick ? T('hb_guest') : some.length ? T('hb_know', { x: some.join(' · ') }) : T('hb_dontKnow'))); top.append(pal, t);
  if (Store.nick) top.append(button('hbFix', T(some.length ? 'hb_fix' : 'hb_tell'), () => Taste.open()));
  const row = el('div', 'hbHere'), x = here();
  if (x && VIDEO.test(x.m.id)) { const a = button('', T('hb_alike'), () => { const now = here(); if (now) void alike(now); }); a.dataset.k = 'alike'; row.append(a); if (saidHere(x.m).length) { const b = button('', T('hb_said'), said); b.dataset.k = 'said'; row.append(b); } }
  row.append(...chips); if (back) { const b = button('', T('hb_back'), back); b.dataset.k = 'back'; row.append(b); } row.hidden = !row.childElementCount;
  const g = el('div', 'hbCards'); g.append(...CARDS.map(([k, act, face]) => { const b = button('', '', () => void act()), i = el('img'), s = el('span'); i.src = LT.lemon(face); i.alt = ''; s.append(el('b', '', word('hb_' + k)), el('small', '', word('hb_' + k + 'Say'))); b.dataset.k = k; b.append(i, s); return b; }));
  const two = el('div', 'hbTwo'); two.append(...[['mk_title', 'mk_say', makeTree, 'make'], ['gt_title', 'gt_say', gather, 'gather']].map(([k, s, act, key]) => { const b = button('', '', act); b.dataset.k = key; b.append(el('b', '', T(k)), el('small', '', T(s))); return b; }));
  const foot = el('nav', 'hbFoot'), link = (k, act) => button('', T(k), act), out = (k, href) => { const a = el('a', '', T(k)); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }; foot.ariaLabel = T('hb_foot');
  const news = link('hb_news', () => Mine.open('notice')); Notices.fresh().then((on) => { if (on) { news.classList.add('fresh'); news.ariaLabel = T('hb_news') + ' · ' + T('noticeNew'); } }, () => {});
  foot.append(link('hb_guide', () => Guide51.open()), link('howTo', () => Mine.open('use')), news, out('md_terms', MyData.links.terms), out('md_privacy', MyData.links.privacy), link('hb_ask', () => (Store.nick ? MyData.openFeedback() : LT.login())), link('limo_tuck', () => Limo51.tuck()));
  w.append(top, row, g, two, foot, el('p', 'hbNote', T('hb_note'))); return w;
}
