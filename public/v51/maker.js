// #3184 #3213: 트리 만들어 줘(대화 안에서) · 골라서 모으기(따로 뜨는 창). 모양 · 차례 · 글은 확정 디자인 v7.12 의 maker.js · gather.js 그대로다.
//   말에서 누구 · 느낌 · 낱말을 규칙으로 읽고(maker-read.mjs) 내 순간 · 추천 트리 · 공개 순간에서 모은다. AI 를 부르지 않는다.
//   친구들이 일하는 줄은 정말 그 일을 하는 동안에만 움직인다(일부러 기다리게 하지 않는다).
//   디자인과 다른 것(정해진 것만): 유튜브는 저절로 찾지 않고 [유튜브에서 더 찾기]를 누른 때 한 번만 찾는다. 재생목록 주소는 한국어면 대화 안에서 펴고(디자인 11판), 다른 말이면 재생목록 담기 화면을 연다.
//   저장은 [n개로 트리 만들기]를 누른 때에만 한다. 남의 메모는 보지도 옮기지도 않는다. 이 파일은 쓸 때 받는다.
import { read, pick, seek, once, listUrl } from './maker-read.mjs';
import { crew, own, shelf, known, plant, call, end, word } from './hub.js';

const { el, button } = LT, { tints, mood, feelName } = Feel51, SHOW = 30, MOST = 60;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/maker.css'; l.onload = l.onerror = ok; document.head.append(l); });
const of = (r) => People.wide(r.m, r.t), match = People.inText, how = { whoOf: of, moodOf: (r) => mood(r.m), hit: Folks.hit };
const names = (text) => [...new Set([...People.near(), ...People.asked(text)])].map((id) => ({ id, call: call(id), full: People.name(id) }));
const near = (rows, q, least) => pick(rows, q, how, { people: match }, least), readIt = (text) => read(text, { names: names(text), match: People.asked, mine: new Set(own().flatMap(of)) });
const nameOf = (q) => { const w = q.who.slice(0, 3).map(call), a = q.both && w.length > 1 ? w.join(' × ') : w.join(', '), b = [...q.feels.slice(0, 2).map(feelName), ...q.words.map((x) => x.alt[0])].filter(Boolean).join(' · '); return ([a, b].filter(Boolean).join(' · ') || T('gt_name')) + (a && !b && w.length === 1 ? ' ' + T('mk_set') : ''); };
// 공개 순간: 부른 이름과 낱말만 보낸다. 회원이 바뀌었으면 null, 못 읽었으면 던진다.
async function openOnes(q) {
  const words = seek(q, call); if (!words.length) return []; const got = await Limo51.openRows(words); if (got === null) return null;
  return known(got).map((r) => ({ ...r, fields: { note: r.m.note, title: r.m.videoTitle, tree: r.t.name } }));
}
const quietKeys = (i) => i.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });

// ---------- 트리 만들어 줘 ----------
// 부탁하는 말의 보기: 내 순간에서 많이 나온 사람으로. 정말 모아지는 말만.
export async function hints() {
  const mine = own(), rows = [...mine, ...known(await shelf())], n = new Map(), two = new Map();
  for (const r of mine) { const w = of(r).filter((p) => !Folks.isGroup(p)); for (const p of w) n.set(p, (n.get(p) || 0) + 1); for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) { const k = [w[i], w[j]].sort().join('|'); two.set(k, (two.get(k) || 0) + 1); } }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).map((x) => x[0]), pair = top(two)[0]?.split('|').map(call), ps = top(n).map(call);
  return [pair && T('mk_hint2', { a: end(pair[0], '이랑', '랑'), b: end(pair[1], '이', '') }), ps[0] && T('mk_hintLaugh', { x: end(ps[0], '이가', '가') }), ps[1] && T('mk_hintCute', { x: end(ps[1], '이', '') }), T('mk_hintFlutter')].filter(Boolean).filter((w) => near(rows, readIt(w)).length);
}
let turn = 0;
// node: 대화 안의 자리. 새 창을 띄우지 않고 거기에 그린다.
export async function start(text, node) {
  await ready; const mark = ++turn, live = () => mark === turn && Ask51.holds(node), steps = el('div', 'mkSteps'), q = readIt(text), mine = known(own()), out = el('div', 'mkOut'); out.append(steps); node.replaceChildren(out);
  const step = (id, t) => { const l = crew(id, t); steps.append(l); Reach.say(l.textContent); return l; };
  step('glasses', T('mk_reading')).done(q.who.length || q.feels.length || q.words.length ? [q.who.map(call).join(' · ') || (q.words.length && !q.feels.length ? '' : T('mk_anyone')), q.both ? T('mk_together') : '', q.feels.map(feelName).join(' · '), q.words.map((w) => w.alt[0]).join(' · ')].filter(Boolean).join(' · ') : T('mk_noWho'));
  const some = q.who.length || q.feels.length || q.words.length, look = step('wave', T('mk_finding')); let far = [], failed = false; const rest = known(await shelf()); if (!live()) return;
  if (some) { try { far = await openOnes(q); if (far === null) return; } catch { failed = true; } } if (!live()) return;
  const all = [...mine, ...rest, ...far]; let rows = some ? near(all, q) : [];
  if (!rows.length && q.words.length) rows = q.who.length || q.feels.length ? near(all, { ...q, words: [] }) : near(all, q, Math.ceil(q.words.length / 2));      // 낱말까지 맞는 것이 없으면 누구와 느낌만 본다
  if (failed) look.done((rows.length ? T('mk_foundN', { n: rows.length }) + ' · ' : '') + T('hb_openFail'), rows.length > 0, () => void start(text, node)); else look.done(T(rows.length ? 'mk_foundN' : 'mk_foundNone', { n: rows.length }));
  const picked = once([...rows.filter((r) => r.mine), ...rows.filter((r) => !r.mine)]).slice(0, SHOW), weave = crew('phones', '');
  const board = show(out, picked, nameOf(q)), told = () => weave.done(board.count() ? T('mk_done') : T(q.who.length ? 'mk_none' : 'mk_more'), board.count() > 0);
  if (Store.nick && some) { const more = button('mkMore', T('mk_ytMore'), () => void youtube()); more.type = 'button'; steps.append(more);
    // 누른 때 한 번만. 모든 회원이 하루에 쓸 수 있는 수를 나눠 쓴다.
    const youtube = async () => {
      const l = crew('laugh', T('mk_ytOn')); if (more.isConnected) more.replaceWith(l); else steps.insertBefore(l, weave); Reach.say(l.textContent);
      const got = await FindAdd.ask([...q.who.map(People.name), ...q.feels.map((k) => T('mk_ytFeels').split('|')[k]).filter(Boolean), ...q.words.map((w) => w.alt[0])].join(' ')); if (!live()) return;
      if (got.state === 'fail' || got.state === 'login') { l.done(T(got.state === 'login' ? 'pleaseLogInAgain' : 'fa_fail'), false, got.state === 'fail' ? () => { l.remove(); void youtube(); } : null); return; }
      if (got.state === 'limit') { l.done(T('mk_ytFull'), false); return; }
      const fit = got.items.filter((x) => !board.has(x.videoId)).map((x) => ({ yt: true, mine: false, t: { key: '', name: T('mk_yt'), who: '' }, m: { id: x.videoId, momentKey: 'yt' + x.videoId, start: 0, hit: 0, end: 0, whole: true, out: false, note: '', memo: '', shape: '', vertical: false, videoTitle: x.title.slice(0, 64) } }))
        .filter((r) => { const w = of(r); return !q.who.length || (q.both ? q.who.every((p) => Folks.hit(p, w)) : q.who.some((p) => Folks.hit(p, w))); }).slice(0, SHOW - board.count());
      board.add(fit); l.done(T(fit.length ? 'mk_ytN' : 'mk_ytNone', { n: fit.length })); told(); bottom();
    }; }
  steps.append(weave); told(); const bottom = () => { const log = node.closest('.akLog'); if (log) log.scrollTop = log.scrollHeight; }; requestAnimationFrame(bottom);
}
// 고른 순간들: 그림을 누르면 빠지고 다시 누르면 들어온다
//   o.off 처음에 꺼 둘 것 · o.make(고른 것, 이름, 단추) 따로 심는 길
function show(out, rows, title, o = {}) {
  const grid = el('div', 'mkGrid'), foot = el('div', 'mkFoot'), name = el('input', 'wcSeek'), off = o.off || new Set(); let list = rows.slice();
  name.value = title; name.maxLength = 40; name.ariaLabel = T('mk_name'); name.autocomplete = 'off'; quietKeys(name); grid.setAttribute('role', 'group'); grid.ariaLabel = T('mk_done');
  const kept = () => list.filter((r) => !off.has(r.m.momentKey) && (r.mine || r.yt || Limo51.shows(r)));
  const make = button('yes', '', async () => { const l = kept(); if (!l.length) return; if (o.make) { await o.make(l, name.value.trim() || title, make); if (make.isConnected) count(); return; } if (!await plant(l, name.value.trim() || title, { memo: true, wait: (v) => { make.disabled = v; } })) count(); }), count = () => { const n = kept().length; make.textContent = T('mk_make', { n }); make.disabled = !n; };
  const one = (r) => {
    const k = r.m.momentKey, b = button('', '', () => { if (off.has(k)) off.delete(k); else off.add(k); b.classList.toggle('off', off.has(k)); b.setAttribute('aria-pressed', String(!off.has(k))); count(); });
    b.setAttribute('aria-pressed', String(!off.has(k))); b.classList.toggle('off', off.has(k)); const pic = Limo51.shot(r.m); if (r.yt) pic.loading = 'lazy'; b.append(pic, el('small', '', r.m.note || r.m.videoTitle || r.t.name)); if (r.yt) b.append(el('em', '', T('mk_yt'))); else if (!r.mine) Limo51.watch(b, r, () => { list = list.filter((x) => x !== r); count(); }); return b;
  };
  const draw = (l) => { if (!l.length) return; grid.append(...l.map(one)); if (!grid.isConnected) out.append(grid, foot); count(); };
  foot.append(name, make); draw(list);
  return { count: () => list.length, has: (id) => list.some((r) => r.m.id === id), add(l) { list = [...list, ...l]; draw(l); } };
}

// ---------- 골라서 모으기: 여러 트리에 흩어진 순간에서 누구 · 느낌 · 낱말로 골라 새 트리를 만든다 ----------
const d = el('dialog'); d.id = 'gather'; document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
let sweep = 0, back = null, home = null;
d.addEventListener('close', () => { sweep++; d.replaceChildren(); const f = back, h = home; back = home = null; f?.(); if (h) Reach.back(h, true); });
export async function gather(first = []) {
  await ready; if (!Store.nick) { LT.login(T('in_gather')); return; }
  const mark = ++sweep, nick = Store.nick, o = { who: first.slice(), both: true, feels: [], words: '', wide: false }, off = new Set(), live = () => mark === sweep && d.open && Store.nick === nick; let rest = null, far = [], state = '', all = false, asked = 0, timer = 0;
  const head = el('header'), h2 = el('h2', '', word('gt_title')), body = el('div', 'rcBody'), foot = el('footer'), who = el('div', 'fpGrid'), both = el('span', 'swap gtSwap'), feels = el('div', 'gtFeels'), inp = el('input', 'wcSeek'), where = el('span', 'swap gtSwap'), tell = el('p', 'gtSay'), strip = el('div', 'gtStrip'), go = button('yes', T('gt_make'), () => void make());
  h2.id = 'gatherTitle'; d.setAttribute('aria-labelledby', h2.id); head.append(h2, button('mnX', '✕', () => d.close(), T('close'))); tell.setAttribute('role', 'status');
  inp.placeholder = T('gt_wordSay'); inp.ariaLabel = T('gt_word'); inp.maxLength = 30; inp.autocomplete = 'off'; quietKeys(inp); inp.oninput = () => { o.words = inp.value; off.clear(); clearTimeout(timer); timer = setTimeout(change, o.wide ? 350 : 0); };
  const query = () => ({ who: o.who, both: o.both && o.who.length > 1, feels: o.feels, words: Limo51.split(o.words).words }), any = () => o.who.length || o.feels.length || o.words.trim();
  const pool = () => (o.wide ? [...own(), ...(rest || []), ...far] : own()), found = () => near(pool(), query()), kept = () => found().filter((r) => !off.has(r.m.momentKey)).slice(0, MOST);
  // 바로 모으기(11판 gather.js): 아직 따로 모으지 않은 둘, 그리고 많이 고른 느낌
  const fast = (() => { const l = once(own()), n = new Map(), names = Store.trees.map((t) => t.name); for (const r of l) { const w = of(r); if (w.length > 1 && w.length < 4) for (let i = 0; i < w.length; i += 1) for (let j = i + 1; j < w.length; j += 1) { const k = [w[i], w[j]].sort().join('|'); n.set(k, (n.get(k) || 0) + 1); } }
    const two = [...n].filter(([k, c]) => c > 3 && !names.some((t) => k.split('|').every((p) => t.includes(call(p))))).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => ({ who: k.split('|'), feels: [] })), feel = [0, 1, 2, 3, 4].map((k) => [k, l.filter((r) => mood(r.m) === k).length]).filter((x) => x[1] > 3).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => ({ who: [], feels: [k] }));
    return [...two, ...feel].map((q) => ({ ...q, n: near(own(), { who: q.who, both: true, feels: q.feels, words: [] }).length })); })(), fastBox = el('div', 'gtQuick');
  const swap = (host, rows, on, act) => Reach.hold(host, () => host.replaceChildren(...rows.map(([v, t]) => { const b = button('', t, () => act(v)); b.setAttribute('aria-pressed', String(on === v)); return b; })));
  function paint() {
    fastBox.replaceChildren(...fast.map((q) => { const b = button('', q.who.length ? q.who.map(call).join(' × ') : T('gt_quickFeel', { x: feelName(q.feels[0]) }), () => { const on = b.getAttribute('aria-pressed') === 'true'; o.who = on ? [] : q.who.slice(); o.feels = on ? [] : q.feels.slice(); o.both = true; o.words = inp.value = ''; o.wide = false; off.clear(); change(); }); b.append(el('b', '', T('gt_quickN', { n: q.n }))); if (q.feels.length) b.style.setProperty('--c', tints[q.feels[0]]); b.setAttribute('aria-pressed', String(!o.wide && !o.words && o.who.slice().sort().join() === q.who.slice().sort().join() && o.feels.join() === q.feels.join())); return b; }));
    const n = new Map(o.who.map((p) => [p, 0])); for (const r of once(pool())) for (const p of of(r)) n.set(p, (n.get(p) || 0) + 1);
    const ps = [...n].sort((a, b) => o.who.includes(b[0]) - o.who.includes(a[0]) || b[1] - a[1]), few = all ? ps : ps.slice(0, 11);
    Reach.hold(who, () => { who.replaceChildren(...few.map(([p, c]) => { const b = button('fpTile', '', () => { const i = o.who.indexOf(p); if (i < 0) o.who.push(p); else o.who.splice(i, 1); off.clear(); change(); }); b.append(el('span', '', call(p)), el('small', '', String(c))); b.title = People.name(p); b.setAttribute('aria-pressed', String(o.who.includes(p))); return b; }), ...(ps.length > few.length ? [button('fpTile more', T('showMore'), () => { all = true; paint(); })] : [])); if (!ps.length) who.replaceChildren(el('p', 'gtNone', T('gt_noWho'))); });
    both.hidden = o.who.length < 2; swap(both, [[true, T('gt_both')], [false, T('gt_any')]], o.both, (v) => { o.both = v; off.clear(); change(); });
    Reach.hold(feels, () => feels.replaceChildren(...[0, 1, 2, 3, 4].map((k) => { const b = button('', '', () => { const i = o.feels.indexOf(k); if (i < 0) o.feels.push(k); else o.feels.splice(i, 1); off.clear(); change(); }); b.style.setProperty('--c', tints[k]); b.append(el('i'), feelName(k)); b.setAttribute('aria-pressed', String(o.feels.includes(k))); return b; })));
    swap(where, [[false, T('gt_mine')], [true, T('gt_wide')]], o.wide, (v) => { o.wide = v; off.clear(); change(); });
    const l = any() ? found() : [], k = any() ? kept() : [];
    tell.textContent = !any() ? T('gt_start') : state === 'wait' && !l.length ? end(T(Brand.nameKey('glasses')), '이', '가') + ' ' + T('gt_wait') : !l.length ? T(state === 'fail' ? 'hb_openFail' : 'gt_none') : T('gt_n', { n: k.length }) + (l.length > MOST ? ' ' + T('gt_most', { n: MOST }) : '') + (l.length > 1 ? ' · ' + T('gt_drop') : '') + (state === 'fail' ? ' · ' + T('hb_openFail') : '');
    if (state === 'fail') tell.append(' ', button('gtAgain', T('loadFailedRetry'), () => change()));
    const at = strip.scrollLeft;
    Reach.hold(strip, () => strip.replaceChildren(...l.slice(0, MOST).map((r) => { const b = button('', '', () => { const q = r.m.momentKey; if (off.has(q)) off.delete(q); else off.add(q); paint(); }), i = Limo51.shot(r.m), x = off.has(r.m.momentKey); b.ariaLabel = r.m.note || r.m.videoTitle || r.t.name; b.title = r.m.videoTitle || ''; b.append(i); b.classList.toggle('off', x); b.setAttribute('aria-pressed', String(!x)); return b; }))); strip.scrollLeft = at; strip.hidden = !l.length;
    go.disabled = !k.length; go.textContent = k.length ? T('mk_make', { n: k.length }) : T('gt_make');
  }
  // 화면 안의 것으로 바로 고르고, 공개 순간은 온 뒤에 이어 붙인다. 뺀 것은 그대로다.
  async function change() {
    clearTimeout(timer); const m = ++asked; far = []; state = o.wide && any() ? 'wait' : ''; paint(); if (!o.wide) return;
    if (!rest) { rest = known(await shelf()); if (!live() || m !== asked) return; paint(); } if (!any()) return;
    try { const got = await openOnes(query()); if (got === null || !live() || m !== asked) return; far = got; state = ''; } catch { if (!live() || m !== asked) return; state = 'fail'; } paint();
  }
  async function make() { const l = kept(); if (!l.length) return; const name = nameOf(query()); if (await plant(l, name, { memo: true, wait: (v) => { go.disabled = v; } })) { back = null; d.close(); if (innerWidth < 1500) Ask51.close(); } }
  const part = (t, ...x) => { const s = el('section'); s.setAttribute('role', 'group'); s.ariaLabel = t; s.append(el('h3', '', t), ...x); return s; };
  // 새 글은 한국어에만 둔다. 다른 말 화면은 이미 있던 글을 그대로 쓴다
  const ko = Lang.now === 'ko', say = (a, b) => T(ko ? a : b);
  body.append(el('p', 'jnLead', say('gt_lead', 'gt_say')), ...(fast.length ? [part(say('gt_quick', 'gt_title'), fastBox)] : []),
    part(say(fast.length ? 'gt_pick' : 'gt_ask', 'gt_who'), who, both), part(say('gt_feelOnly', 'gt_feel'), feels), part(say('gt_wordOnly', 'gt_word'), inp), part(say('gt_whereAsk', 'gt_where'), where)); foot.append(tell, strip, go);
  home = Reach.mark(() => document.querySelector('.hbStory[data-k=gather]'), () => document.getElementById('spGather')); d.replaceChildren(head, body, foot); if (!d.open) { back = Limo51.hush(); d.showModal(); } h2.tabIndex = -1; h2.focus({ preventScroll: true }); void change();
}

// ---------- 재생목록 주소: 대화 안에서 편다(한국어). 이미 담은 영상은 꺼 두고, 누른 때에만 심는다 ----------
export async function unfold(text, node) {
  await ready; const mark = ++turn, live = () => mark === turn && Ask51.holds(node), steps = el('div', 'mkSteps'), out = el('div', 'mkOut'); out.append(steps); node.replaceChildren(out);
  const step = (id, t) => { const l = crew(id, t); steps.append(l); Reach.say(l.textContent); return l; }, low = () => { const log = node.closest('.akLog'); if (log) log.scrollTop = log.scrollHeight; };
  if (new Set([...text.matchAll(/[?&]list=([\w-]+)/g)].map((m) => m[1])).size > 1) { step('laugh', '주소를 보는 중').done('재생목록은 한 번에 하나씩 가져와. 하나만 남겨 줘', false); return; }
  const l = step('laugh', '재생목록을 펼치는 중'), got = await PlaylistImport.readList(listUrl(text)); if (!live()) return;
  if (got.error) { l.done(got.error, false, () => void unfold(text, node)); requestAnimationFrame(low); return; }
  const it = got.item, n = it.videos.length, left = it.remaining; l.done('재생목록에서 ' + n + '개 가져왔어' + (it.unreadable ? ' · 볼 수 없는 ' + it.unreadable + '개는 뺐어' : '') + (left ? ' · 뒤의 ' + left + '개는 아직 못 가져왔어' : it.limited ? ' · 뒤에 더 있는 것은 아직 못 가져왔어' : ''));
  const rows = it.videos.map((v) => ({ yt: true, mine: false, t: { key: '', name: word('mk_yt'), who: '' }, m: { id: v.id, momentKey: 'yt' + v.id, start: 0, hit: 0, end: 0, whole: true, out: false, note: '', memo: '', shape: '', vertical: false, videoTitle: v.title } })), had = new Set(own().map((r) => r.m.id)), off = new Set(rows.filter((r) => had.has(r.m.id)).map((r) => r.m.momentKey));
  if (off.size === rows.length) off.clear();
  step('phones', '').done('다 엮었어. ' + (off.size ? '이미 담은 ' + off.size + '개는 꺼 뒀어' : '빼고 싶은 건 눌러 줘'));
  show(out, rows, (it.title || '재생목록').slice(0, 40), { off, async make(l, name, go) {
    const all = l.length, tell = () => { go.textContent = Math.min(all, it.addedIds.size) + ' / ' + all + ' 심는 중'; }, timer = setInterval(tell, 300), nick = Store.nick; go.disabled = true; tell();
    try { const key = await PlaylistImport.plantList(it, l.map((r) => r.m.id), name); if (!key || Store.nick !== nick) return; if (innerWidth <= 760) Ask51.close(); LT.go('/tree?t=' + encodeURIComponent(key), { at: 0, play: true }); }
    catch { LT.toast(T('pleaseTryAgain')); } finally { clearInterval(timer); }
  } });
  requestAnimationFrame(low);
}
// ---------- 재생목록 주소(다른 말): 지금 있는 재생목록 담기 화면을 연다 ----------
export function playlist(text) {
  const url = listUrl(text); Ask51.close(); const put = () => { const a = document.getElementById('address'); a.value = url; a.dispatchEvent(new Event('input', { bubbles: true })); };
  if (Composer.on) put(); else void Composer.open().then((ok) => ok && put());
}
