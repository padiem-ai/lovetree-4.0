// #3213 · #3215 쉽게 고르기: 확정 디자인 v7.12 의 ease.js(느낌 한꺼번에 고르기)와 tree.js 의 영상 바꾸기. 모양 · 차례 · 쓰는 법은 디자인 그대로다.
//   트리 화면(tree.js)은 고치지 않았다. 쓸 때 받아서 부른다: import('/v51/ease51.js').then((f) => f.feelAll(tree))
//   feelAll(tree)         느낌 한꺼번에 고르기. 느낌을 하나 고르고 영상을 콕콕 누른다. 고른 것은 모아서 한 번에 남긴다.
//   feelLeft(tree)        아직 느낌을 안 고른 순간의 수([느낌 고르기] 단추 옆의 숫자).
//   swapFilm(tree, 순간)   영상 바꾸기. 담기 창에서 고른 영상으로 이 순간의 영상만 바꾼다. 순간의 번호가 그대로라 한마디 · 메모 · 느낌 · 날짜 · 사람 · 댓글이 남는다.
//   셋 다 내 트리에서만 된다. 남의 트리 · 손님 · 모아 보기에서는 아무것도 하지 않고 false(수는 0)를 돌려준다.
const { el, button } = LT, { glyphs, tints, feelName } = Feel51, NONE = 5;
export const ready = new Promise((ok) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/v51/ease51.css'; l.onload = l.onerror = ok; document.head.append(l); });
export const mine = (t) => !!(t && t.key && t.mine && !t.mix && Store.nick && Array.isArray(t.moments));
export const feelLeft = (t) => (mine(t) ? t.moments.filter((m) => !m.out && !glyphs.includes(m.shape)).length : 0);
const fresh = async (t) => { try { await Store.load(); if (TreePage.tree?.key === t.key) await TreePage.refresh(); } catch { /* 저장은 됐다. 화면은 다음에 열 때 맞는다 */ } };

// ---------- 느낌 한꺼번에 고르기 ----------
// 4.1 이 읽는 감정 칸에 적는 말(server-api.js 의 #3115 와 같다). 느낌을 빼면 그 느낌에서 온 감정만 비우고, 4.1 에서 따로 고른 감정은 그대로 둔다.
const FEEL41 = { 하트: '설렘', 별: '즐거움', 물방울: '뭉클', 멋짐: '멋짐', 귀여움: '귀여움' };
// 저장: 문서는 한꺼번에 정리가 쓰는 길(account.tidy)로 한 번에 쓰고, 5 의 값(느낌)은 그 트리의 값으로 한 번에 보낸다. part: { 순간 번호: 느낌 }, old: 그 전의 느낌
async function keep(key, part, old) {
  const ids = Object.keys(part);
  if (ServerApi.mode() !== 'server') { for (const k of ids) await account.change(key, k, { shape: part[k] }); return; }
  await account.tidy((d, s) => {
    const done = [], trees = s.trees.map((t) => {
      if (t.id !== key) return t; let hit = false;
      const moments = t.moments.map((m) => { const v = part[m.id]; if (v === undefined) return m; const e = v ? FEEL41[v] : old[m.id] && m.emotion === FEEL41[old[m.id]] ? '' : m.emotion; if (e === undefined || e === m.emotion) return m; hit = true; done.push({ tree: key, id: m.id }); return { ...m, emotion: e }; });
      return hit ? { ...t, moments, updatedAt: new Date().toISOString() } : t;
    });
    return { mode: 'feel', wanted: ids.length, done, state: { ...s, trees } };
  });
  await account.saveTreeExtras(key, { moments: Object.fromEntries(ids.map((k) => [k, { shape: part[k] }])) });
}
const d = el('dialog'); d.id = 'feelAll'; document.body.append(d); let leave = null;
d.addEventListener('click', (e) => { if (e.target === d) leave?.(); }); d.addEventListener('cancel', (e) => { e.preventDefault(); leave?.(); });
export async function feelAll(t = TreePage.tree) {
  if (!mine(t) || d.open) return false; await ready; if (d.open) return false;
  let brush = 0, timer = 0, line = Promise.resolve(true), failed = false, saved = false;
  const todo = new Map(), was = new Map(t.moments.map((m) => [m.momentKey, glyphs.includes(m.shape) ? m.shape : ''])), now = new Map(was), kOf = (m) => { const i = glyphs.indexOf(now.get(m.momentKey)); return i < 0 ? NONE : i; };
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
    const b = button('', '', () => { const k = kOf(m); set(m, k === brush ? -1 : brush); dress(); count(); }), i = LT.pic(el('img'), { ...m, thumb: true }), g = el('em'), s = el('small', '', LT.line(m) || T('momentNo', n + 1));
    const dress = () => { const k = kOf(m); b.classList.toggle('has', k < NONE); b.style.setProperty('--c', k < NONE ? tints[k] : 'transparent'); g.textContent = k < NONE ? feelName(k) : ''; b.setAttribute('aria-pressed', String(k < NONE)); };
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
// 저장은 영상 가위(cut51.js)와 같은 길이다: 지금 순간을 고치는 길(ServerApi.editRecord)로 문서의 그 칸만 바꾸고, 소수점 초와 쿵한 자리는 5 의 값에 둔다.
const KEPT = ['startSeconds', 'endSeconds', 'url', 'title', 'mediaMetadata', 'platform', 'videoId'];
const cell = (doc, key) => { const m = doc.moments.find((x) => x.id === key); if (!m) throw Object.assign(Error('404'), { status: 404 }); return m; };
const spanOf = (m) => ({ start: +m.start || 0, hit: +m.hit || 0, end: +m.end || 0, whole: !!m.whole, vertical: !!m.vertical, out: !!m.out });
function film(x, m, domain) {
  const st = Math.floor(+m.start || 0), old = x.mediaMetadata?.title || '', own = !!old && !!x.title && x.title.slice(0, 60) !== old.slice(0, 60);      // 사람이 따로 적은 제목은 둔다
  delete x.startSeconds; delete x.endSeconds;      // 영상 전체로 담은 순간은 문서에 구간을 적지 않는다(server-api.js 의 구간 규칙)
  if (!m.whole) { x.startSeconds = st; x.endSeconds = Math.max(st + 1, Math.ceil(+m.end || 0)); }
  x.url = (m.vertical ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + m.id; delete x.platform; delete x.videoId;
  if (m.videoTitle || m.vertical) { x.mediaMetadata = {}; if (m.videoTitle) x.mediaMetadata.title = m.videoTitle; if (m.vertical) x.mediaMetadata.vertical = true; } else delete x.mediaMetadata;
  if (!own) x.title = m.videoTitle || domain.suggestMomentTitle({ url: x.url });
}
// 유튜브 영상인 내 순간만 바꾼다(담기 창이 이 길에서는 유튜브만 받는다)
export const canSwap = (t, m) => mine(t) && ServerApi.mode() === 'server' && !!m && !m.kind && t.moments.some((x) => x.momentKey === m.momentKey);
export function swapFilm(t = TreePage.tree, old = TreePage.now) {
  if (!canSwap(t, old)) return false;
  TreePage.rest(); Composer.open({ one: (m) => setTimeout(() => void put(t, old, m), 360) }); return true;
}
export async function put(t, old, m) {
  if (!canSwap(t, old) || !m?.id || m.kind) return false; const key = old.momentKey; let was = null;
  try { await ServerApi.editRecord(t.key, (doc, domain) => { const x = cell(doc, key); was = JSON.parse(JSON.stringify(Object.fromEntries(KEPT.filter((k) => x[k] !== undefined).map((k) => [k, x[k]])))); film(x, m, domain); return doc; }); }
  catch { LT.toast(T('pleaseTryAgain')); return false; }
  await account.saveTreeExtras(t.key, { moments: { [key]: { ...spanOf(m), out: false } } }).catch(() => {});      // 못 보내면 이 기기에 남았다가 다음에 간다
  await fresh(t); LT.toast(T('videoChanged'), [T('undo'), () => void undo(t, old, was)], 5000); return true;
}
async function undo(t, old, was) {
  try { await ServerApi.editRecord(t.key, (doc) => { const x = cell(doc, old.momentKey); for (const k of KEPT) if (k in was) x[k] = was[k]; else delete x[k]; return doc; }); }
  catch { LT.toast(T('couldntUndo')); return; }
  await account.saveTreeExtras(t.key, { moments: { [old.momentKey]: spanOf(old) } }).catch(() => {});
  await fresh(t); LT.toast(T('ct_undone'));
}
