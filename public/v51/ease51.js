// #3213 · #3215 쉽게 고르기: 확정 디자인 v7.12 의 ease.js(느낌 한꺼번에 고르기)와 tree.js 의 영상 바꾸기. 모양 · 차례 · 쓰는 법은 디자인 그대로다.
//   트리 화면(tree.js)은 고치지 않았다. 쓸 때 받아서 부른다: import('/v51/ease51.js').then((f) => f.feelAll(tree))
//   feelAll(tree)         느낌 한꺼번에 고르기. 느낌을 하나 고르고 영상을 콕콕 누른다. 고른 것은 모아서 한 번에 남긴다.
//   feelLeft(tree)        아직 느낌을 안 고른 순간의 수([느낌 고르기] 단추 옆의 숫자).
//   swapFilm(tree, 순간)   영상 바꾸기. 담기 창에서 고른 영상으로 새 순간을 만들어 그 자리에 갈아 끼운다. 자리와 함께 속마음 · 느낌 · 날짜 · 사람 · 꼬리표가 새 순간으로 가고, 댓글은 옮기지 않는다.
//   셋 다 내 트리에서만 된다. 남의 트리 · 손님 · 모아 보기에서는 아무것도 하지 않고 false(수는 0)를 돌려준다.
const { el, button } = LT, { glyphs, tints, feelName, mood, word } = Feel51, NONE = 5;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/ease51.css'; l.onload = l.onerror = ok; document.head.append(l); });
export const mine = (t) => !!(t && t.key && t.mine && !t.mix && Store.nick && Array.isArray(t.moments));
export const feelLeft = (t) => (mine(t) ? t.moments.filter((m) => !m.out && mood(m) >= NONE).length : 0);
const fresh = async (t) => { try { await Store.load(); if (TreePage.tree?.key === t.key) await TreePage.refresh(); } catch { /* 저장은 됐다. 화면은 다음에 열 때 맞는다 */ } };

// ---------- 느낌 한꺼번에 고르기 ----------
// 4.1 이 읽는 감정 칸에 적는 말(server-api.js 의 #3115 와 같다). 느낌을 빼면 그 느낌에서 온 감정만 비우고, 4.1 에서 따로 고른 감정은 그대로 둔다.
const FEEL41 = { 하트: '설렘', 별: '즐거움', 물방울: '뭉클', 멋짐: '멋짐', 귀여움: '귀여움', 마음: '마음' };
// 저장: 문서는 한꺼번에 정리가 쓰는 길(account.tidy)로 한 번에 쓰고, 5 의 값(느낌)은 그 트리의 값으로 한 번에 보낸다. part: { 순간 번호: 느낌 }, old: 그 전의 느낌
async function keep(key, part, old) {
  const ids = Object.keys(part);
  if (ServerApi.mode() !== 'server') { for (const k of ids) await account.change(key, k, { shape: part[k], feel: '' }); return; }
  await account.tidy((d, s) => {
    const done = [], trees = s.trees.map((t) => {
      if (t.id !== key) return t; let hit = false;
      const moments = t.moments.map((m) => { const v = part[m.id]; if (v === undefined) return m; const e = v ? FEEL41[v] : old[m.id] && m.emotion === FEEL41[old[m.id].split('|')[0]] ? '' : m.emotion; if (e === undefined || e === m.emotion) return m; hit = true; done.push({ tree: key, id: m.id }); return { ...m, emotion: e }; });
      return hit ? { ...t, moments, updatedAt: new Date().toISOString() } : t;
    });
    return { mode: 'feel', wanted: ids.length, done, state: { ...s, trees } };
  });
  await account.saveTreeExtras(key, { moments: Object.fromEntries(ids.map((k) => [k, { shape: part[k], feel: '' }])) });
}
const d = el('dialog'); d.id = 'feelAll'; document.body.append(d); let leave = null;
d.addEventListener('click', (e) => { if (e.target === d) leave?.(); }); d.addEventListener('cancel', (e) => { e.preventDefault(); leave?.(); });
export async function feelAll(t = TreePage.tree) {
  if (!mine(t) || d.open) return false; await ready; if (d.open) return false;
  let brush = 0, timer = 0, line = Promise.resolve(true), failed = false, saved = false;
  // 낱말이 붙은 순간은 '색|낱말'로 적어 둔다: 같은 색을 눌러도 바뀐 것으로 보고, 보내면 낱말이 비워진다
  const todo = new Map(), was = new Map(t.moments.map((m) => [m.momentKey, mood(m) < NONE ? m.shape + (word(m) ? '|' + word(m) : '') : ''])), was0 = new Map(was), now = new Map(was), kOf = (m) => { const v = now.get(m.momentKey); return v === was0.get(m.momentKey) ? mood(m) : glyphs.includes(v) ? glyphs.indexOf(v) : NONE; };
  const rows = () => t.moments.filter((m) => !m.out), lack = () => rows().filter((m) => kOf(m) >= NONE); let all = !lack().length;
  const head = el('header'), bar = el('div', 'faBrush'), say = el('p', 'faSay'), grid = el('div', 'faGrid'), foot = el('footer'), only = el('span', 'swap faWhich'), h2 = el('h2', '', T('feelPick'));
  const rest = button('line faRest', '', () => fill()), done = button('yes', T('fe_done'), async () => { if (await flush()) d.close(); });
  h2.id = 'feelAllTitle'; h2.tabIndex = -1; d.setAttribute('aria-labelledby', h2.id); say.setAttribute('role', 'status');
  const set = (m, k) => { const key = m.momentKey, v = k < 0 ? '' : glyphs[k]; now.set(key, v); if (v === was.get(key)) todo.delete(key); else todo.set(key, v); clearTimeout(timer); timer = setTimeout(send, 900); };
  // 하나하나 보내지 않고 모아서 한 번에 남긴다. 못 남기면 고른 것을 그대로 두고 알린다. 보내는 사이에 다시 누른 것은 이어서 보낸다
  const owe = (keys) => { for (const k of keys) if (now.get(k) === was.get(k)) todo.delete(k); else todo.set(k, now.get(k)); };
  const send = () => (line = line.then(async () => {
    clearTimeout(timer); if (!todo.size) return true; const part = Object.fromEntries(todo), keys = Object.keys(part), old = Object.fromEntries(keys.map((k) => [k, was.get(k)])); todo.clear();
    try { await keep(t.key, part, old); for (const k of keys) was.set(k, part[k]); owe(keys); saved = true; failed = false; if (grid.isConnected) count(); return true; }
    catch { owe(keys); failed = true; if (grid.isConnected) count(); LT.toast(T('pleaseTryAgain')); return false; }
  }));
  // 가고 있는 것을 기다리고, 남은 것이 없을 때까지 보낸다
  const flush = async () => { do { if (!await send()) return false; } while (todo.size); return true; };
  const tile = (m, n) => {
    const b = button('', '', () => { const k = kOf(m), had = now.get(m.momentKey).includes('|'); set(m, k === brush && !had ? -1 : brush); dress(); count(); }), i = LT.pic(el('img'), { ...m, thumb: true }), g = el('em'), s = el('small', '', LT.line(m) || T('momentNo', n + 1));
    const dress = () => { const k = kOf(m); b.classList.toggle('has', k < NONE); b.style.setProperty('--c', k < NONE ? tints[k] : 'transparent'); g.textContent = k < NONE ? now.get(m.momentKey) === was0.get(m.momentKey) && word(m) || feelName(k) : ''; b.setAttribute('aria-pressed', String(k < NONE)); };
    i.alt = ''; b.dataset.key = m.momentKey; b.append(i, g, s); dress(); return b;
  };
  bar.append(...[0, 1, 2, 3, 4].map((k) => { const b = button('', feelName(k), () => { brush = k; count(); }); b.style.setProperty('--c', tints[k]); b.prepend(el('i')); return b; }));
  only.append(...[[false, T('fe_todo')], [true, T('fp_all')]].map(([v, x]) => button('', x, () => { all = v; paint(); })));
  function count() {
    const n = lack().length; say.textContent = failed ? T('fe_fail') : n ? T('fe_say', { x: feelName(brush), n }) : T('fe_all'); say.classList.toggle('faBad', failed); rest.hidden = n < 2; rest.textContent = T('fe_rest', { n, x: feelName(brush) });
    [...bar.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === brush))); [...only.children].forEach((b, k) => b.setAttribute('aria-pressed', String(all === !!k)));
  }
  function paint() { grid.replaceChildren(...t.moments.map((m, n) => [m, n]).filter(([m]) => !m.out && (all || was.get(m.momentKey) === '' || kOf(m) >= NONE)).map(([m, n]) => tile(m, n))); count(); }
  function fill() {
    const l = lack(); for (const m of l) set(m, brush); paint();
    LT.toast(T('fe_filled', { n: l.length }), [T('undo'), () => { for (const m of l) set(m, -1); if (grid.isConnected) paint(); else void flush().then((ok) => ok && fresh(t)); }], 5000);
  }
  // 닫기: 남길 것을 먼저 남긴다. 못 남겼으면 닫지 않는다. 그 뒤에 한 번 더 닫으면 못 남긴 것은 두고 닫는다
  leave = async () => { if (failed && todo.size) { clearTimeout(timer); todo.clear(); d.close(); return; } if (await flush()) d.close(); };
  head.append(h2, button('mnX', '✕', () => leave(), T('close'))); foot.append(only, rest, done); paint(); d.replaceChildren(head, bar, say, grid, foot);
  const home = Reach.mark(() => document.getElementById('seeMenu')), back = Limo51.hush();
  d.onclose = () => { clearTimeout(timer); leave = null; d.replaceChildren(); back?.(); Reach.back(home, true); void flush().then(() => saved && fresh(t)); };      // 다른 길로 닫혀도 남은 것은 보낸다
  d.showModal(); grid.scrollTop = 0; h2.focus({ preventScroll: true }); return true;
}

// ---------- 영상 바꾸기 ----------
// 확정 디자인 v7.12 의 tree.js(swapFilm)와 같은 차례다: 담기 창에서 고른 영상으로 새 순간을 만들어 그 자리에 갈아 끼운다.
//   새 순간에는 담기 창이 준 것(영상 · 구간 · 영상 제목 · 담기 창에서 적은 한마디)과, 옛 순간에서 옮긴 다섯 가지가 있다:
//     속마음(memo) · 느낌(shape · feel) · 날짜(at · year) · 사람(people) · 꼬리표(keywords).
//   시작 · 쿵 · 끝 초는 새 영상에서 고른 값을 쓰고, 속마음 글에 붙은 옛 영상의 초 표시(ticks)는 옛 영상의 것이라 넘기지 않는다.
//   댓글은 옮기지 않는다(순간 번호가 새로 생기므로 옛 댓글은 옛 순간에 남는다). 그래서 댓글이 있는 순간이면 바꾸기 전에 한 번 알린다.
//   속마음의 공개 상태(tree.memoOpen)는 건드리지 않는다 — 나만 보던 속마음은 바꾼 뒤에도 계속 나만 본다.
//   옛 순간은 순간을 삭제할 때와 같은 길로 빼므로 [최근 삭제]에 남는다.
//   알림의 [되돌리기]를 누르면 옛 순간이 같은 번호로 제자리에 돌아오고(속마음 · 댓글 · 마음도 그대로) 새 순간이 빠진다. 바꾸기 전에 다시 묻지 않는다(디자인과 같다).
const care = () => typeof Care51 === 'object' && Care51.on();
// 순간 하나를 뺀다: 트리 화면의 순간 삭제와 같은 차례다(사본을 남기고 → 빼고 → 뺐다고 적는다)
async function drop(t, key) { const c = care(); if (c && !await Care51.before(t.key, key)) return false; await account.remove(t.key, key); if (c) Care51.gone(key); return true; }
const seen = (t) => (TreePage.tree?.key === t.key ? TreePage.tree : null);      // 지금 그 트리를 보고 있을 때만
// 유튜브 영상인 내 순간만 바꾼다(담기 창이 이 길에서는 유튜브만 받는다)
export const canSwap = (t, m) => mine(t) && ServerApi.mode() === 'server' && !!m && !m.kind && t.moments.some((x) => x.momentKey === m.momentKey);
const SINCE = 1500000000000;      // 담은 날(at)이 될 수 있는 가장 이른 때(서버 규칙과 같다)
// 옛 순간에서 새 순간으로 옮기는 다섯 가지. 초 표시(ticks)는 옛 영상의 초라 옮기지 않는다.
function carry(old) {
  const out = {};
  if (typeof old.memo === 'string' && old.memo) out.memo = old.memo;
  if (old.shape) { out.shape = old.shape; const w = word(old); if (w) out.feel = w; }
  if (Number.isFinite(old.at) && old.at > SINCE) out.at = old.at;
  if (Array.isArray(old.people) && old.people.length) out.people = old.people.slice(0, 6);
  if (Number.isInteger(old.year)) out.year = old.year;
  return out;
}
// 꼬리표는 5.1 값(extras)이 아니라 4.1 작업 기록의 keywords 라, 그 순간 하나만 콕 집어 옮긴다.
const tags = (key, id, words) => ServerApi.editRecord(key, (tree) => { const m = tree.moments.find((x) => x.id === id); if (m) m.keywords = words.filter((x) => typeof x === 'string').slice(0, 12); return tree; });
export function swapFilm(t = TreePage.tree, old = TreePage.now) {
  if (!canSwap(t, old)) return false;
  if (Number(old.comments) > 0) LT.toast(T('swap_noComments'));      // 댓글은 새 영상으로 옮겨지지 않는다: 바꾸기 전에 한 번 알린다
  TreePage.rest(); Composer.open({ one: (m) => setTimeout(() => void put(t, old, m), 360), swap: true }); return true;
}
const busy = new Set();      // 같은 순간을 두 번 빠르게 눌러도 한 번만 저장한다
// next 를 넘기면 그 순간 번호를 그대로 다시 쓴다(재시도). 고른 영상을 다시 고르지 않아도 된다.
export function put(t, old, m, next = null) {
  const live = seen(t), i = live ? live.moments.findIndex((x) => x.momentKey === old.momentKey) : -1;
  if (!canSwap(t, old) || i < 0 || !m?.id || m.kind) return Promise.resolve(false);
  const slot = t.key + '\u0001' + old.momentKey;
  if (busy.has(slot)) return Promise.resolve(false);
  busy.add(slot);
  return swap(t, old, m, next || { ...m, ...carry(old), momentKey: newKey() }, i).finally(() => busy.delete(slot));
}
async function swap(t, old, m, next, i) {
  let made = !!seen(t)?.moments.some((x) => x.momentKey === next.momentKey);      // 앞선 시도가 이미 넣었는지
  try {
    if (care() && !made && !await Care51.before(t.key, old.momentKey)) return false;
    if (!made) { await account.restore(t.key, next, i); made = true; }      // 자리와 함께 속마음 · 느낌 · 날짜 · 사람이 간다
    if (Array.isArray(old.keywords) && old.keywords.length) await tags(t.key, next.momentKey, old.keywords);
    await account.remove(t.key, old.momentKey);
    if (care()) Care51.gone(old.momentKey);
  } catch {
    // 저장에 실패하면 옛 순간이 그대로 남는다: 넣은 새 순간을 다시 뺀다. 고른 영상은 그대로 두고 [다시 시도]로 이어 간다
    // 다만 서버는 옛 순간을 이미 뺐는데 답만 끊겼을 수 있다. 그때 새 순간까지 빼면 둘 다 없어지므로, 서버의 것을 다시 읽어 옛 순간이 있을 때만 뺀다
    await fresh(t);
    const now = seen(t) || (Store.trees || []).find((x) => x.key === t.key), has = (k) => !!now?.moments?.some((x) => x.momentKey === k);
    if (!made || has(old.momentKey) || !has(next.momentKey)) {
      if (made && has(old.momentKey)) { try { await account.remove(t.key, next.momentKey); } catch { /* 남으면 두 순간이 함께 보이고, [다시 시도]가 이어 간다 */ } await fresh(t); }
      LT.toast(T('pleaseTryAgain'), [T('tryAgain'), () => void put(t, old, m, next)]); return false;
    }
    if (care()) Care51.gone(old.momentKey);
  }
  await fresh(t); if (seen(t)) TreePage.play(next.momentKey);
  LT.toast(T('videoChanged'), [T('undo'), () => void undo(t, old, next, i)], 5000); return true;
}
async function undo(t, old, next, i) {
  if (!seen(t)) return;
  try {
    if (care()) { if (!await Care51.undoMoment(t.key, old.momentKey)) return; }
    else { const { home, comments, likes, liked, ...plain } = old; await account.restore(t.key, plain, i); }
    await drop(t, next.momentKey);
  } catch { LT.toast(T('couldntUndo')); }
  await fresh(t); if (seen(t)) TreePage.play(old.momentKey);
}
