// #3184 #3213: AI 창의 첫 화면과 답. 차례 · 글 · 고르는 법은 확정 디자인 v7.12 의 hub.js 와 ask.js(Local) 그대로다.
//   AI 를 부르지 않는다. 내가 담은 순간 · 추천 트리 · 공개 순간에서 글자와 느낌으로 찾고, 수는 세어서 말한다. 없으면 지어내지 않는다.
//   디자인과 다른 것(정해진 것만): 댓글에서는 찾지 않는다(공개 순간 찾기에 댓글이 없다) · 공개 순간의 느낌은 적힌 말에서 보일 때만 맞는 것으로 본다
//   · [내 이야기 엮기]는 지금 있는 이야기 엮기를 연다 · 메모와 메모에서 옮겨 온 한마디는 화면 안에서만 쓴다.
import { openNote } from '/v41/memo-heads.mjs';
import { asked, listUrl } from './maker-read.mjs';

const { el, button } = LT, { tints, mood, feelName } = Feel51, PLAN = 'lt5.hubPlan', VIDEO = /^[\w-]{11}$/, DAY = 864e5;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/hub.css'; l.onload = l.onerror = ok; document.head.append(l); });
let api = null; export const bind = (a) => { api = a; };

// ---------- 재료 ----------
const word = (k, x) => T(k, x);      // 이어 붙인 열쇠
export const own = () => Limo51.own().filter((r) => VIDEO.test(r.m.id));
export const shelf = async () => { await Limo51.shelfReady(); return Limo51.shelf().filter((r) => VIDEO.test(r.m.id) && !r.m.gone); };
export const known = (rows) => rows.filter((r) => !Store.nick || !Taste.forgets(r.m, r.t));      // '이건 잊어 줘' 한 것은 고르지 않는다
export const row = (r, reason = '') => ({ tree: r.t.name, moment: r.m, src: r, reason });
const mix = (a) => { const l = a.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const once = (rows) => { const seen = new Set(); return rows.filter((r) => !seen.has(r.m.id) && seen.add(r.m.id)); };
const of = (r) => People.wide(r.m, r.t), hit = (r, id) => Folks.hit(id, of(r)), likes = () => (Store.nick ? Taste.keys().filter((k) => k[0] === 'p').map((k) => k.slice(2)) : []);
export const call = People.call;
// 받침에 맞춰 붙인다: 여상이/산이, 정국을/뷔를
export const end = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 44032; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
const say = (k, x) => word('hb_' + k + '_' + (({ chat: 'chat', chic: 'chic' })[Store.nick && account.tasteNow()?.tone] || 'sweet'), x);

// 친구 한 줄: "라임이 순간을 찾는 중". 끝나면 그 자리에서 결과로 바뀐다. 정말 그 일을 하는 동안에만 움직인다.
export function crew(id, text) {
  const p = el('p', 'crLine on'), i = el('img'), s = el('span', '', end(T(Brand.nameKey(id)), '이', '가') + ' ' + text); i.src = LT.lemon(id); i.alt = '';
  p.append(i, s, el('i', 'crDots')); p.done = (x, ok = true, again = null) => { p.classList.remove('on'); p.classList.toggle('no', !ok); s.textContent = x; if (again) p.append(button('crAgain', T('loadFailedRetry'), again)); }; return p;
}

// ---------- 트리 만들어 줘 · 골라서 모으기(maker.js): 쓸 때 받는다 ----------
const maker = (act) => void import('/v51/maker.js').then(async (m) => { await m.ready; act(m); }, () => LT.toast(T('listLoadFailed'), [T('loadFailedRetry'), () => maker(act)]));
export const gather = (start) => { if (!Store.nick) { LT.login(T('in_gather')); return; } maker((m) => void m.gather(start)); };
async function makeTree() {
  if (!Store.nick) { LT.login(T('in_make')); return; }
  maker(async (m) => { const ex = await m.hints(); api.put(T('mk_title'), T('mk_ask'), [], ex.map((x) => [x, () => makeIt(x)])); api.make(); });
}
function makeIt(q) { maker((m) => { const node = el('div', 'mkIn'); api.inline(q, node); void m.start(q, node); }); }

// ---------- 고른 순간으로 트리 만들기: 단추를 누른 때에만 저장한다 ----------
// 메모는 옮기지 않는다. 메모의 첫머리가 옮겨 간 한마디도 비운다(새 트리에는 견줄 메모가 없어 나중에 가려지지 않는다).
const bare = (m) => ({ id: m.id, momentKey: newKey(), start: m.start || 0, hit: m.hit ?? m.start ?? 0, end: m.end || 0, whole: !!m.whole, out: false, note: openNote(m), memo: '', shape: m.shape || '', vertical: !!m.vertical, videoTitle: m.videoTitle || '' });
// memo: 내 순간의 메모와 적어 둔 사람을 함께 옮긴다(골라서 만드는 트리). 남의 것은 언제나 옮기지 않는다.
const whole = (m) => ({ ...bare(m), note: m.note || '', memo: m.memo || '', ...(m.ticks?.length ? { ticks: m.ticks } : {}), ...(m.people?.length ? { people: m.people } : {}), ...(m.at ? { at: m.at } : {}) });
// 내 순간과 추천 순간은 한 번에, 남의 공개 순간은 지금의 [담기]와 같은 길로 트리마다 한 번씩 담는다(어느 트리에서 왔는지가 그 길의 규칙대로 남는다).
// 담기는 10초에 다섯 번까지라, 한도에 걸리면 조금 기다렸다가 이어 담는다.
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
export async function plant(rows, name, { send = false, memo = false, wait = null } = {}) {
  if (growing) return false;
  if (!Store.nick) { later(rows, name, send); LT.login(T('in_plant')); return false; }
  growing = true; wait?.(true);
  try {
    const { key, left } = await grow(rows.slice(0, 60), name.slice(0, 40), memo);
    if (innerWidth <= 760) Ask51.close();
    LT.go('/tree?t=' + encodeURIComponent(key)); if (left) LT.toast(T('hb_left', { n: left }));
    if (send) for (let i = 0; i < 60; i++) { if (TreePage.tree?.key === key) { Share.open(TreePage.tree); break; } await new Promise((r) => setTimeout(r, 150)); }
    return true;
  } catch { LT.toast(T('pleaseTryAgain')); return false; } finally { growing = false; wait?.(false); }
}
const planted = (rows, name, text = T('hb_plant'), send = false) => [text, () => void plant(rows, name, { send })];
// 손님이 고른 것은 이 탭에만 적어 두었다가, 로그인하고 돌아오면 그대로 다시 보인다. 손님에게는 메모가 없다.
function later(rows, name, send) { try { sessionStorage.setItem(PLAN, JSON.stringify({ name, send, rows: rows.slice(0, 60).map((r) => ({ m: { ...bare(r.m), momentKey: r.m.momentKey }, t: { key: r.t.key, name: r.t.name, who: r.t.who || '', shelf: !!r.t.shelf } })) })); } catch { /* 저장소가 막혔으면 로그인만 한다 */ } }
export function resume() {
  let v = null; try { v = JSON.parse(sessionStorage.getItem(PLAN) || 'null'); sessionStorage.removeItem(PLAN); } catch { return; }
  const rows = (Array.isArray(v?.rows) ? v.rows : []).filter((r) => r?.m && r.t && VIDEO.test(r.m.id)).map((r) => ({ m: r.m, t: r.t, mine: false }));
  if (rows.length) api.put('', T('hb_resume'), rows.map((r) => row(r)), [planted(rows, String(v.name || T('myTree')), v.send ? T('hb_pitchSend') : T('hb_plant'), v.send === true)]);
}

// ---------- 순간 찾기: 내 순간 · 추천 트리 · 공개 순간 ----------
// 낱말이 둘 이상이면 둘은 맞아야 한다(loose 면 하나도 된다). 못 읽은 것(failed)과 없는 것을 가른다. 서버로 가는 것은 sent 의 낱말뿐이다.
const longs = (q) => { const l = q.words.filter((w) => w.who || w.alt[0].length > 1); return l.length ? { ...q, words: l } : q; };      // 한 글자 낱말(눈 · 비)은 다른 낱말이 없을 때만 본다
async function find(all, { loose = false, heart = false, skip = '', sent = null } = {}) {
  const q = longs(all);
  const words = sent || [...new Set(q.words.map((w) => String(w.alt[0] || '').trim()).filter(Boolean))].slice(0, 8); let far = [], failed = false;
  const near = [...own(), ...(await shelf())];
  if (words.length) { try { far = (await Limo51.openRows(words)) || []; } catch { failed = true; } }
  const pool = known([...near, ...far.map((r) => ({ ...r, fields: { note: r.m.note, title: r.m.videoTitle, tree: r.t.name } }))]).filter((r) => r.m.momentKey !== skip);
  const need = loose || q.words.length < 2 ? 1 : 2, got = Limo51.rank(q, pool).filter((r) => (r.hit >= need || r.n >= 12) && (!heart || r.why === 'memo' || r.why === 'note'));
  return { rows: got, failed };
}

// ---------- 할 수 있는 것 ----------
const feels = () => api.put(T('hb_feel'), T('hb_feelAsk'), [], [0, 1, 2, 3, 4].map((k) => [feelName(k), () => void feel(k), tints[k]]));
async function feel(k) {
  const n = feelName(k), like = likes(), me = known(own()).filter((r) => mood(r.m) === k), rest = mix(known(await shelf()).filter((r) => mood(r.m) === k)).sort((a, b) => like.some((p) => hit(b, p)) - like.some((p) => hit(a, p)));
  const rows = once([...mix(me).slice(0, 3), ...rest]).slice(0, 6);
  api.put(T('hb_feelNeed', { x: end(n, '이', '가') }), rows.length ? say('feel', { x: n }) : T('hb_feelNone'), rows.map((r) => row(r, r.mine ? T('hb_mineOne') : r.t.name)), rows.length > 1 ? [planted(rows, T('hb_feelTree', { x: n }))] : []);
}
// 날짜와 이름으로 정해서 하루 동안 바뀌지 않는다
async function today() {
  const mine = known(own()), have = new Set(mine.map((r) => r.m.id)), like = likes(), seed = [...(new Date().toDateString() + (Store.nick || ''))].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7), one = (a, k = 0) => (a.length ? a[(seed + k * 7) % a.length] : null);
  const pool = once(known(await shelf()).filter((r) => !have.has(r.m.id))), near = pool.filter((r) => like.some((p) => hit(r, p))), out = [], push = (r, why) => { if (r && !out.some((x) => x.moment.id === r.m.id)) out.push(row(r, why)); };
  const old = one(mine.filter((r) => r.m.at && Date.now() - r.m.at > 7 * DAY)); push(old, old ? T('hb_whyOld', { n: Math.floor((Date.now() - old.m.at) / DAY) }) : '');
  for (let i = 0; i < near.length && out.length < 2; i++) { const r = one(near, i), p = like.find((x) => hit(r, x)); push(r, T('hb_whyLike', { x: end(People.name(p), '을', '를') })); }
  for (let i = 0; i < 20 && out.length < 3; i++) push(one(pool, i + 3), T('hb_whyNew'));
  api.put(T('hb_todayQ'), out.length ? say('today') : T('hb_todayNone'), out);
}
async function same() {
  const mine = known(own()).filter((r) => r.m.memo || r.m.note).sort((a, b) => (b.m.at || 0) - (a.m.at || 0)), src = once(mine.length ? mine : mix(known(await shelf()))).slice(0, 4);
  api.put(T('hb_same'), T(mine.length ? 'hb_sameAsk' : 'hb_sameAskShelf'), src.map((r) => ({ ...row(r, r.m.memo || r.m.note), go: () => void pick(r) })));
}
// 사람 이름은 마음의 낱말로 치지 않는다. 서버로 가는 것은 한마디에서 고른 낱말뿐이고, 메모와 메모에서 옮겨 온 한마디는 화면 안에서만 쓴다.
const hearts = (text) => (text ? Limo51.split(text).words.filter((w) => !w.who) : []);
async function pick(r, asked1 = false) {
  const text = [r.m.memo, r.m.note].filter(Boolean).join(' '), words = hearts(text), sent = [...new Set(hearts(openNote(r.m)).map((w) => String(w.alt[0]).trim()).filter(Boolean))]; if (!asked1) api.busy('“' + text.slice(0, 24) + '”', true);
  const got = words.length ? await find({ words, phrase: '' }, { loose: true, heart: true, skip: r.m.momentKey, sent }) : { rows: [], failed: false };
  let rows = got.rows.filter((x) => x.m.id !== r.m.id).slice(0, 8), why = (x) => [x.text, x.t.name].find((v) => v && v !== (x.m.note || x.m.memo)) || '';
  if (!rows.length && mood(r.m) < 5) { rows = once(mix(known([...own(), ...(await shelf())]).filter((x) => mood(x.m) === mood(r.m) && x.m.id !== r.m.id))).slice(0, 6); why = () => T('hb_sameFeel'); }
  api.put('', (rows.length ? say('alike') : T('hb_alikeNone')) + (got.failed ? '\n' + T('hb_openFail') : ''), rows.map((x) => row(x, why(x))), [...(rows.length > 1 ? [planted(rows, openNote(r.m).slice(0, 20) || T('hb_sameTree'))] : []), ...(got.failed ? [[T('loadFailedRetry'), () => void pick(r, true)]] : [])], null, true);
}
async function pitch() {
  const all = known([...own(), ...(await shelf())]), ids = [...new Set([...likes(), ...all.flatMap(of)])].filter((id) => all.filter((r) => hit(r, id)).length >= 4).slice(0, 10);
  api.put(T('hb_pitch'), T(ids.length ? 'hb_pitchAsk' : 'hb_pitchNone'), [], ids.map((id) => [People.name(id), () => void five(id)]));
}
async function five(id) {
  const all = once(mix(known([...own(), ...(await shelf())]).filter((r) => hit(r, id)))), out = []; for (const k of [2, 1, 4, 0, 3]) { const r = all.find((x) => mood(x.m) === k && !out.includes(x)); if (r) out.push(r); } for (const r of all) if (out.length < 5 && !out.includes(r)) out.push(r);
  const rows = out.slice(0, 5), n = People.name(id); api.put(n, say('pitch'), rows.map((r) => row(r, feelName(mood(r.m)) || r.t.name)), [planted(rows, T('hb_pitchTree', { x: n }), T('hb_pitchSend'), true), [T('hb_pitchAgain'), () => void five(id)]]);
}
// 한 사람으로 볼 때(나의 공간의 [내가 빠진 사람]): 같은 통계를 그 사람의 순간만으로 센다. 막대 · 처음 · 날 수가 모두 내가 담은 것에서 나온다.
const barsOf = (n) => {
  const w = el('div', 'hbBars'), most = Math.max(...n);
  n.forEach((c, k) => { if (!c) return; const r = el('div'), b = el('i'); b.style.setProperty('--c', tints[k]); b.style.setProperty('--w', Math.max(6, c / most * 100) + '%'); r.append(el('span', '', feelName(k)), b, el('em', '', String(c))); w.append(r); });
  return w;
};
function fell(id) {
  const { list, days } = Space51.fell(id), x = call(id); if (!list.length) return look();
  const n = [0, 0, 0, 0, 0], by = new Map(); for (const r of list) { const k = mood(r.m); if (k < 5) n[k]++; const d = day(r.at); by.set(d, (by.get(d) || 0) + 1); }
  const [peak, most] = [...by].sort((a, b) => b[1] - a[1])[0], memos = list.filter((r) => r.m.memo).length, some = n.some(Boolean);
  const line = [T('hb_fell', { d: day(list[0].at), s: days > 1 ? T('hb_fellSpan', { n: days }) + ' ' : '', n: list.length }), most > 2 && T('hb_fellPeak', { d: peak, n: most }), memos && T('hb_fellMemo', { n: memos }), !some && T('hb_fellNone', { x: end(end(x, '이', ''), '은', '는') })].filter(Boolean).join(' ');
  api.put(T('hb_fellQ', { x: end(x, '이', ''), n: days }), line, list.slice(-6).reverse().map((r) => row(r, day(r.at))), [[T('hb_look'), () => look()]], some ? barsOf(n) : null, true);
}
export function look(id = '') {
  if (id) return fell(id);
  const ms = Limo51.own(); if (ms.length < 3) { api.put(T('hb_look'), T('hb_lookFew', { n: ms.length }), [], [[T('hb_lookAdd'), () => { if (innerWidth <= 760) Ask51.close(); if (Store.nick) Composer.open(); else LT.login(); }]]); return; }
  const n = [0, 0, 0, 0, 0], who = new Map(); for (const r of ms) { const k = mood(r.m); if (k < 5) n[k]++; for (const p of of(r)) who.set(p, (who.get(p) || 0) + 1); }
  const sum = n.reduce((a, b) => a + b, 0), most = Math.max(...n), top = n.indexOf(most), best = [...who].sort((a, b) => b[1] - a[1])[0], first = ms.slice().sort((a, b) => (a.m.at || 0) - (b.m.at || 0))[0], w = barsOf(n);
  const line = [sum ? T('hb_lookN', { n: ms.length, x: end(feelName(top), '이', '가') }) : T('hb_lookN0', { n: ms.length }), best && T('hb_lookWho', { x: People.name(best[0]), n: best[1] }), T('hb_lookFirst', { x: String(first.m.note || first.m.memo || first.m.videoTitle || '').slice(0, 24) })].filter(Boolean).join(' ');
  api.put(T('hb_look'), line, [], [], w, true);
}
// 보기로 내놓는 말은 정말 찾아지는 것만
async function words() {
  const like = likes()[0], p = like ? call(like) : call('yeosang'), rows = [...own(), ...(await shelf())], ok = [];
  for (const w of [T('hb_try0', { x: p }), ...T('hb_tries').split('|')]) { const q = longs(Limo51.split(w)); if (q.words.length && Limo51.rank(q, rows).some((r) => r.hit >= Math.min(2, q.words.length) || r.n >= 12)) ok.push(w); if (ok.length > 2) break; }
  api.put(T('hb_find'), T('hb_findHow'), [], ok.map((w) => ['“' + w + '”', () => api.say(w)])); api.write();
}

// ---------- 보고 있는 순간에서 ----------
const here = () => (!$('treePage').hidden && TreePage.tree && TreePage.now ? { m: TreePage.now, t: TreePage.tree, mine: !!TreePage.tree.mine } : null);
const saidHere = (m) => Limo51.own().filter((r) => r.m.id === m.id && (r.m.memo || r.m.note));
function said() { const x = here(); if (!x) return; const rows = saidHere(x.m); api.put(T('hb_said'), T(rows.length ? 'hb_saidSay' : 'hb_saidNone'), rows.map((r) => row(r, r.m.memo || r.m.note))); }
function alike() { const x = here(); if (!x) return; api.busy(T('hb_alike')); void pick(x, true); }

// ---------- 찾던 말 적어 두기: 이 기기에만. 생기면 열 때 한 번 알려 준다 ----------
const WAIT = () => 'limoWait.' + (Store.nick || ''), waits = () => { const v = readJson(WAIT(), []); return Array.isArray(v) ? v.filter((w) => typeof w === 'string') : []; }, keepWait = (v) => storeLocal(WAIT(), JSON.stringify(v.slice(-12)));
const wait = (w) => { if (!waits().includes(w)) keepWait([...waits(), w.slice(0, 120)]); };
function wanted() { const l = waits(); api.put(T('hb_wanted'), T(l.length ? 'hb_wantedSay' : 'hb_wantedNone'), [], l.length ? [...l.map((w) => [w, () => api.say(w)]), [T('hb_wantedDrop'), () => { keepWait([]); api.home(); }], [T('hb_wantedMore'), () => void makeTree()]] : []); }
// 친구 머리 위의 점(limo.js): 적어 둔 말 가운데 하나라도 이제 있는지만 본다. 알리는 것은 창을 열 때 한다.
export async function came() { for (const w of waits()) { const q = Limo51.split(w); if (q.words.length && (await find(q)).rows.length) return true; } return false; }
let looking = false;
export async function news() {
  if (looking) return; looking = true; const nick = Store.nick;
  try { for (const w of waits()) { const q = Limo51.split(w); if (!q.words.length) continue; const { rows } = await find(q); if (Store.nick !== nick || !Ask51.on) return; if (rows.length) { keepWait(waits().filter((x) => x !== w)); api.put('', T('hb_came', { x: w }), rows.slice(0, 8).map((r) => row(r)), [], null, true); } } } finally { looking = false; }
}

// ---------- 적은 말에 답하기: 세기 · 쓰는 법 · 순간 찾기. 지어내지 않는다 ----------
// miss: 여기서는 답할 수 없다 — AI 가 켜져 있으면 AI 에게 넘긴다.
// 쓰는 법의 글은 디자인 그대로(al_)다. 5.1 에 없는 기능을 말하는 줄만 지금 글을 두거나 뺐다.
const WAY = [[/북마크/, 'al_bring'], [/놀이|게임|월드컵|퀴즈/, 'al_play'], [/차단|신고/, 'al_safe'], [/이야기|책으로|엮/, 'al_story'], [/공유|보내/, 'al_share'], [/느낌|감정|메모/, 'al_feel'], [/순서|차례|전체 ?보기|모양/, 'al_see'], [/담|추가|넣|올리|저장/, 'al_save']];
const MORE = [[/지우|삭제|없애/, 'ak_q_del'], [/되돌|취소|실수/, 'ak_q_undo'], [/어둡|밝|테마|배경/, 'ak_q_light'], [/공개|비공개|나만/, 'ak_q_open'], [/팔로/, 'ak_q_follow'], [/안 ?(나와|나오|보여|틀|재생)|까맣|까만/, 'ak_q_black']];
const steps = (k) => word(k).split('|').map((s, i) => (i + 1) + '. ' + s).join('\n'), day = (ms) => new Date(ms).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
const deep = (s) => /(분석|요약|정리)해|글로 ?써|편지.*써|이야기.*(써|지어)|설명해|비교해|왜 ?(좋아|빠)/.test(s) || s.length > 80;
const howTo = () => [T('howTo'), () => Mine.open('use')];
function guide(s) {
  const flat = s.replace(/ /g, ''); for (const id of Object.keys(SHAPES)) { const n = SHAPES[id]?.name, k = word('al_pal_' + id) !== 'al_pal_' + id ? 'al_pal_' + id : 'pal_' + id; if (n && n.length > 1 && flat.includes(n.replace(/ /g, '')) && word(k) && word(k) !== k) return { content: T('al_shape', { x: n }) + '\n' + steps(k) }; }
  const m = MORE.find(([r]) => r.test(s)); if (m) return { content: word(m[1]) };
  const w = WAY.find(([r]) => r.test(s)); return w ? { content: '**' + word(w[1] + 'T') + '**\n' + steps(w[1]), acts: [howTo()] } : null;
}
// 가져오는 길. 찾던 말에서 '찾아 줘' 같은 부탁은 빼고 유튜브에 넘긴다. 유튜브는 새 창에서 사람이 찾는다.
const bring = (s) => [[T('findOnYoutube'), () => window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(s.replace(/(좀 )?(찾아|보여|틀어|모아) ?(줘|주세요|줄래)?[.!?]*$/, '').trim() || s), '_blank', 'noopener')], [T('al_list'), () => (Store.nick ? PlaylistImport.open() : LT.login())]];
export async function answer(text) {
  const s = text.replace(/\s+/g, ' ').trim(), mine = own(), q = Limo51.split(s), who = q.words.find((w) => w.who)?.who, name = who ? call(who) : '', set = who ? mine.filter((r) => hit(r, who)) : mine;
  const how = /(어떻게|어떡|어디|방법|하려면|싶은데|싶어|뭐야|뭔가요|왜|안 ?(돼|되|나와|나오|보여))/.test(s), seek = /(찾아|보여 ?줘|틀어|있어\??$|장면|순간들)/.test(s) && !/(어떻게|방법)/.test(s);
  if (/몇 ?(개|번|명)|얼마나/.test(s)) {
    if (/트리/.test(s) && !who) return { content: T('al_trees', { n: Store.trees.length }) + '\n' + Store.trees.slice(0, 8).map((t) => '- ' + t.name + ' · ' + T('al_n', { n: t.moments.length })).join('\n') };
    if (/메모/.test(s)) return { content: (name ? T('al_among', { x: name }) + ' ' : '') + T('al_memos', { n: set.filter((r) => r.m.memo).length, m: set.length }) };
    if (/오늘/.test(s)) { const d = new Date(); d.setHours(0, 0, 0, 0); const l = set.filter((r) => (r.m.put || r.m.at) >= +d); return { content: T('al_today', { x: name ? T('al_todayWho', { x: name }) + ' ' : '', n: l.length }), rows: l.map((r) => row(r)) }; }
    return { content: name ? T('al_countWho', { x: name, n: set.length }) : T('al_count', { n: set.length }), rows: who ? set.slice(-3).reverse().map((r) => row(r)) : [] };
  }
  if (/(언제|며칠|처음).*(빠|담|좋아|시작)|처음 ?담/.test(s)) { const f = set.filter((r) => r.m.at).sort((a, b) => a.m.at - b.m.at)[0]; return f ? { content: T('al_first', { x: name ? T('al_todayWho', { x: name }) : T('al_moment'), d: day(f.m.at), n: Math.floor((Date.now() - f.m.at) / DAY) + 1 }), rows: [row(f)] } : { content: T('al_noFirst') }; }
  if (/(가장|제일|많이).*(담|좋아|멈|누구|사람|느낌)|누구를? 좋아|내 취향/.test(s)) {
    if (!mine.length) return { content: T('al_noTaste') }; const p = new Map(), f = [0, 0, 0, 0, 0]; for (const r of known(mine)) { for (const x of of(r)) p.set(x, (p.get(x) || 0) + 1); const k = mood(r.m); if (k < 5) f[k]++; }
    const ps = [...p].sort((a, b) => b[1] - a[1]).slice(0, 4), fs = f.map((n, k) => [k, n]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { content: [T('al_taste', { n: mine.length }), ps.length && '- ' + T('al_tasteWho') + ': ' + ps.map(([x, n]) => '**' + People.name(x) + '** ' + T('al_ea', { n })).join(', '), fs.length && '- ' + T('al_tasteFeel') + ': ' + fs.map(([k, n]) => feelName(k) + ' ' + T('al_times', { n })).join(', ')].filter(Boolean).join('\n') };
  }
  if (how && !seek) { const g = guide(s); if (g) return g; }
  if (deep(s)) return { content: T('al_deep'), miss: true };
  if (q.words.length) {
    const { rows, failed } = await find(q), miss = failed ? '\n' + T('hb_openFail') : '', again = failed ? [[T('loadFailedRetry'), () => api.say(text)]] : [];
    if (rows.length) { const a = rows.filter((r) => r.mine), b = rows.filter((r) => !r.mine); return { content: (a.length ? T('al_found', { n: a.length }) + (b.length ? ' ' + T('al_foundMore', { n: b.length }) : '') : T('al_foundOut', { n: b.length })) + miss, rows: [...a, ...b].map((r) => row(r)), acts: failed ? again : rows.length < 4 ? bring(s) : [] }; }
    if (failed) return { content: T('limo_fail'), acts: again };
  }
  const g = guide(s); if (g) return g;
  if (!seek && !who) return { content: T('ak_cant'), miss: true };
  // 없으면 지어내지 않고, 가져오는 길을 알려 준다
  wait(s); return { content: T('al_none'), acts: [...bring(s), [T('al_wanted'), wanted]] };
}
// 답하기 전에 가로채는 것: 통계 · 재생목록 주소 · 트리 만들어 줘. making 은 [트리 만들어 줘]를 누른 뒤의 첫 말이다.
export function wants(text, making) {
  if (/통계|기록 ?보기/.test(text) && !/어떻게|방법/.test(text)) { look(); return true; }
  if (!Store.nick) return false;
  if (listUrl(text)) { maker((m) => m.playlist(text)); return true; }
  if (making || asked(text)) { makeIt(text); return true; }
  return false;
}
export function forget() { looking = false; document.querySelector('dialog#gather[open]')?.close(); }

// ---------- 첫 화면 ----------
const CARDS = [['find', words, 'glasses'], ['feel', feels, 'heart'], ['same', same, 'rewind'], ['today', today, 'wave'], ['pitch', pitch, 'laugh'], ['look', look, 'phones']];
export function draw() {
  const w = el('div', 'hub'), keys = Store.nick ? Taste.keys() : [], names = (c, n) => keys.filter((k) => k[0] === c).slice(0, n).map(Taste.name).filter(Boolean), some = [...names('p', 2), ...names('m', 1), ...names('f', 1)], top = el('div', 'hbTop'), pal = el('img'), t = el('span');
  pal.src = LT.lemon(Brand.now); pal.alt = ''; t.append(el('b', '', T(Brand.nameKey(Brand.now))), el('small', '', some.length ? T('hb_know', { x: some.join(' · ') }) : T('hb_dontKnow')));
  top.append(pal, t, button('hbFix', T(some.length ? 'hb_fix' : 'hb_tell'), () => { if (!Store.nick) { LT.login(); return; } Taste.welcome(() => { if (Ask51.on && document.querySelector('#askLog .hub')) api.home(); }); }));
  const line = el('div', 'hbHere'), x = here(), n = waits().length, back = api.last(), one = (k, text, act) => { const b = button('', text, act); b.dataset.k = k; line.append(b); };
  if (x && VIDEO.test(x.m.id)) { one('alike', T('hb_alike'), alike); if (saidHere(x.m).length) one('said', T('hb_said'), said); } if (n) one('wanted', T('hb_wantedN', { n }), wanted); if (back) one('back', T('hb_back'), back); line.hidden = !line.childElementCount;
  const mk = button('hbMake', '', () => void makeTree()), mi = el('img'), ms = el('span'); mi.src = LT.lemon('glasses'); mi.alt = ''; ms.append(el('b', '', T('mk_title')), el('small', '', T('mk_say'))); mk.append(mi, ms); mk.dataset.k = 'make';
  const g = el('div', 'hbCards'); g.append(...CARDS.map(([k, act, img]) => { const b = button('', '', () => void act()), i = el('img'), s = el('span'); i.src = LT.lemon(img); i.alt = ''; s.append(el('b', '', word('hb_' + k)), el('small', '', word('hb_' + k + 'Say'))); b.dataset.k = k; b.append(i, s); return b; }));
  const two = el('div', 'hbTwo'); two.append(...[['story', () => { if (innerWidth <= 760) Ask51.close(); Storybook.weave(); }], ['gather', () => gather()]].map(([k, act]) => { const b = button('hbStory', '', act); b.dataset.k = k; b.append(el('b', '', word(k === 'story' ? 'hb_story' : 'gt_title')), el('small', '', word(k === 'story' ? 'hb_storySay' : 'gt_say'))); return b; }));
  const foot = el('nav', 'hbFoot'), link = (k, act) => { const b = button('', T(k), act); foot.append(b); return b; }; foot.ariaLabel = T('hb_foot');
  link('hb_guide', () => { if (innerWidth < 1200) Ask51.close(); Guide51.open(); }); link('howTo', () => Mine.open('use')); const fresh = link('hb_news', () => Mine.open('notice')); link('hb_policy', () => Mine.open('policy')); const ask = link('hb_ask', () => (Store.nick ? MyData.openFeedback(ask) : LT.login()));
  Notices.fresh().then((on) => { if (on) { fresh.classList.add('fresh'); fresh.ariaLabel = T('hb_news') + ' · ' + T('noticeNew'); } }, () => {});
  w.append(top, line, mk, g, two, foot, el('p', 'hbNote', T('hb_note'))); return w;
}
