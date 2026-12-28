// 다가가기의 회원 층. 이 화면은 5.1 과 따로 열리는 쪽이라 Store 와 ServerApi 가 없다.
//   첫 화면: 회원인지만 가볍게 묻는다(GET /api/subject). 이 기기에 회원의 것이 남아 있을 때만 그 답을 기다린다.
//   회원이거나 처음 담을 때: 5.1 의 저장 코드(store.js · server-api.js …)를 그대로 받아 쓴다. 담는 규칙은 하나뿐이다.
//   나가기 · 회원 바뀜: 다른 탭의 소식과 돌아온 때에 다시 묻고, 달라졌으면 화면의 것을 거두고 새로 연다.
const OWNER = 'vip1633.owner', HINT = 'lovetree.v41.login-subject', LEFT = 'lt51.left', AWAY = 'vip1633.away.', BYE = AWAY + 'bye';
const SYNCED = ['vip1633.stubs', 'vip1633.moments', 'vip1633.seats'];      // 계정에 맞추는 것은 keep11.js 가 맡는다
const get = (box, k) => { try { return box().getItem(k); } catch { return null; } };
const local = () => localStorage, tab = () => sessionStorage;
const read = (s) => { try { return JSON.parse(s); } catch { return null; } };
const rules = () => import('/v51/keep.js'), keep11 = () => import('/v51/keep11.js');

let known;               // undefined 아직 모름 · '' 손님 · 그 밖은 회원 번호
let gone = false;        // 회원이 바뀌어 새로 여는 중: 화면이 들고 있던 앞 회원의 것을 다시 적지 않는다
const say = (name) => dispatchEvent(new Event(name));

// ---------- 누구인가 ---------- 회원 번호 · '' 손님 · null 지금은 알 수 없음
async function who() {
  const ask = () => fetch('/api/subject', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  try {
    let r = await ask();
    if (r.status === 401 && get(local, HINT)) { await fetch('/auth/refresh', { method: 'POST', credentials: 'same-origin' }).catch(() => null); r = await ask(); }
    if (r.status === 401 || r.status === 404) return '';
    if (!r.ok) return null;
    if (!(r.headers.get('content-type') || '').includes('json')) return '';      // 서버가 없는 미리 보기
    const id = (await r.json())?.subject;
    return typeof id === 'string' && id ? id : null;
  } catch { return null; }
}
// 이 기기의 값을 지금 사람에게 맞춘다. 주인이 다르면 치워 두고, 같은 회원이 돌아오면 되돌린다. 참이면 화면이 다시 읽어야 한다.
async function settle(id) {
  const { tagOf, vipKeys } = await rules(), now = await tagOf(id), was = get(local, OWNER) || '', here = get(tab, OWNER) || '';
  let fresh = false;
  try {
    if (was !== now) {
      if (was) {
        const mine = {};
        for (const k of vipKeys(localStorage)) if (!SYNCED.includes(k) && k !== OWNER) { mine[k] = localStorage.getItem(k); localStorage.removeItem(k); }
        localStorage.setItem(AWAY + was, JSON.stringify(mine)); localStorage.removeItem('lt72.seenVip'); localStorage.removeItem(OWNER); fresh = true;
      }
      if (now) {
        const back = read(localStorage.getItem(AWAY + now)) || {};
        for (const [k, v] of Object.entries(back)) {
          const a = read(v), b = read(localStorage.getItem(k));      // 손님일 때 만든 것은 처음 로그인한 회원의 것
          localStorage.setItem(k, b === null ? v : JSON.stringify(Array.isArray(a) && Array.isArray(b) ? [...a, ...b] : { ...a, ...b })); fresh = true;
        }
        localStorage.removeItem(AWAY + now); localStorage.setItem(OWNER, now);
      }
    }
    if (here && here !== now) { for (const k of vipKeys(sessionStorage)) sessionStorage.removeItem(k); sessionStorage.removeItem('lt72.vipFrom'); fresh = true; }
    if (now) sessionStorage.setItem(OWNER, now);
  } catch { /* 저장할 수 없는 브라우저 */ }
  if (!id && get(local, 'lt72.keep11.owner')) { (await keep11()).asGuest(); fresh = true; }
  return fresh;
}

// ---------- 5.1 의 저장 코드 ---------- 한 번만 받는다. 받지 못하면 다음에 다시 받는다
const WORDS = { ko: '/v5/limone/lang/ko.js', en: '/v5/limone/lang/en.js', ja: '/v5/limone/lang/ja.js', es: '/v5/limone/lang/es.js', pt: '/v5/limone/lang/pt.js', th: '/v5/limone/lang/th.js' };
const LIB = ['/v5/lang.js', '/v5/site.js', '/v5/sample-api.js', '/v5/server-api.js', '/v5/account.js', '/v5/compose/base.js', '/v5/compose/glue.js', '/v5/store.js', '/v51/agree.js'];
export const urlOf = (path) => { try { return import.meta.resolve(path); } catch { return path; } };      // 배포에서는 내용 해시 주소로 이어진다
const got = new Set();
export async function script(path) {
  if (got.has(path)) return;
  await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = urlOf(path); s.onload = ok; s.onerror = () => { s.remove(); bad(new Error(path)); }; document.body.append(s); });
  got.add(path);
}
// 저장 코드가 화면에서 찾는 이름. 이 화면에 있는 만큼만 채운다
function stand() {
  if (globalThis.LT) return;
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const button = (c, x, f, name) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; if (name) b.ariaLabel = name; return b; };
  globalThis.LT = { el, button, toast: (t) => window.vip?.tell(String(t)), ask: async (t) => confirm(t), line: (m) => m.note || m.memo || '', go: (path, opt) => location.assign('/v51' + ({ friends: '/play', trees: '/trees' }[opt?.part] || path)) };
  globalThis.MyData ??= { links: { terms: 'https://auth.padiem.net/terms', privacy: 'https://auth.padiem.net/privacy#lovetree' } }; globalThis.Composer ??= { on: false };
  const css = el('link'); css.rel = 'stylesheet'; css.href = '/v51/agree.css'; document.head.append(css);
}
let lib = null, loadedAt = 0, loading = null;
// 여러 곳에서 함께 불러도 한 번만 읽는다: 겹쳐 읽으면 앞의 것은 빈 채로 끝난다
const load = () => (loading ??= Store.load().then(() => { loadedAt = Date.now(); }).finally(() => { loading = null; }));
const code = () => (lib ??= (async () => {
  stand(); const { lang } = await import('/v51/vip/words.js');
  await script(WORDS[lang]); globalThis.LT_LANG_FALLBACK ??= { ko: globalThis.LANG };
  for (const path of LIB) await script(path);
  // 약관을 묻는 창이 뜨는 동안에도 재생기 위에는 아무것도 두지 않는다
  let rest = null; const d = document.getElementById('agree');
  if (d) new MutationObserver(() => { if (d.open && !rest) rest = window.vip?.veil() || (() => {}); else if (!d.open && rest) { rest(); rest = null; } }).observe(d, { attributes: true, attributeFilter: ['open'] });
})().catch((e) => { lib = null; throw e; }));
// 지금 사람의 트리를 새로 읽은 Store. 서버가 답하지 않으면 던진다: 손님으로 여겨 담았다고 말하지 않는다
async function open() {
  if (gone) throw new Error('moved');
  await code(); if (!Store.nick || Date.now() - loadedAt > 3000) await load();
  if (gone || ServerApi.trouble()) throw new Error('503');
  if (known && !Store.nick) throw new Error('401');
  return Store;
}

// ---------- 담기 ----------
const same = (a, b) => a.id === b.id && Math.abs(a.hit - b.hit) < 1.5;
const holds = (key) => { const d = read(get(local, 'lt72.draft')); return !!d?.moments?.some((m) => m.momentKey === key); };
// 이름이 같은 내 트리에 이어 담고, 없으면 새 트리를 만든다. 이미 있는 장면이면 담지 않는다. 담긴 것을 다시 읽어 확인한 뒤에만 답한다
async function save(name, x) {
  const s = await open();
  if (!s.nick) {
    const d = s.draft() || { name, skin: '', skinFree: true, moments: [], looks: {}, loose: [] }, old = d.moments.find((y) => same(x, y));
    if (!old) { s.setDraft({ ...d, moments: [...d.moments, x] }); if (!holds(x.momentKey)) throw new Error('full'); }
    return { guest: true, had: !!old, url: '/v51/new', momentKey: (old || x).momentKey };
  }
  const t = s.trees.find((y) => y.kind === 'basic' && !y.play && !y.copied && y.name === name), old = t?.moments.find((y) => same(x, y));
  if (old) return { had: true, key: t.key, url: '/v51/tree?t=' + encodeURIComponent(t.key), momentKey: old.momentKey };
  const key = await s.put({ key: t?.key, name, fresh: false, skin: '' }, [x]);
  loadedAt = Date.now();
  if (!s.trees.some((y) => y.moments.some((m) => m.momentKey === x.momentKey))) throw new Error('503');
  return { key, url: '/v51/tree?t=' + encodeURIComponent(key), momentKey: x.momentKey };
}
// 여러 장면을 한 번에. 이름이 같은 내 트리(또는 key 의 트리)에 없는 것만 잇는다. 같은 규칙으로 다시 읽어 확인한다
async function saveAll(name, xs, key = '') {
  const s = await open(), lack = (have) => { const out = []; for (const x of xs) if (![...have, ...out].some((y) => same(x, y))) out.push(x); return out; };
  if (!s.nick) {
    const d = s.draft() || { name, skin: '', skinFree: true, moments: [], looks: {}, loose: [] }, more = lack(d.moments);
    if (more.length) { s.setDraft({ ...d, moments: [...d.moments, ...more] }); if (!holds(more.at(-1).momentKey)) throw new Error('full'); }
    return { guest: true, url: '/v51/new', n: d.moments.length + more.length };
  }
  const t = s.trees.find((y) => y.kind === 'basic' && !y.play && !y.copied && (key ? y.key === key : y.name === name)); if (key && !t) throw new Error('404');
  const more = lack(t?.moments || []), at = (k) => '/v51/tree?t=' + encodeURIComponent(k); if (!more.length) return { key: t.key, url: at(t.key), n: t.moments.length };
  const saved = await s.put({ key: t?.key, name: t?.name || name, fresh: !t, skin: '' }, more); loadedAt = Date.now();
  const now = s.trees.find((y) => y.key === saved); if (!now || !more.every((x) => now.moments.some((m) => m.momentKey === x.momentKey))) throw new Error('503');
  return { key: saved, url: at(saved), n: now.moments.length };
}
const trees = async () => { const s = await open(); return s.nick ? s.trees.filter((y) => y.kind === 'basic' && !y.play && !y.copied) : []; };
// [소리가 안 맞아요]: 의견 보내기와 같은 곳에 남긴다
async function report(text) {
  await first; if (!known) throw new Error('401');
  const r = await fetch('/api/feedback', { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ category: 'bug', body: text, context: {} }) });
  if (!r.ok) throw new Error(String(r.status));
}
// 담은 뒤에 쓴 한 줄. 손님일 때 담고 그사이 로그인했으면 심긴 순간을 찾아 적는다
async function line(saved, text) {
  if (!saved?.momentKey || !text) return false;
  const s = await open(), has = (m) => m.momentKey === saved.momentKey;
  if (!s.nick) {
    const d = s.draft(); if (!d?.moments.some(has)) return false;
    s.setDraft({ ...d, moments: d.moments.map((m) => (has(m) ? { ...m, note: text } : m)) });
    return !!s.draft()?.moments.some((m) => has(m) && m.note === text) && holds(saved.momentKey);
  }
  const t = s.trees.find((y) => y.moments.some(has)); if (!t) return false;
  await account.change(t.key, saved.momentKey, { note: text }); return true;
}

// ---------- 계정에 맞추기 ---------- 티켓 · 순간 · 붙인 자리 · 나만 보는 속마음. 다른 기기의 것이 들어오면 화면이 다시 읽게 알린다
const shape = () => SYNCED.map((k) => get(local, k)).join('\n'), said = () => get(local, 'vip1633.memos');
let job = Promise.resolve();
function sync(fresh) {
  job = job.then(async () => {
    await first; if (!known || gone) return;
    await code(); if (!Store.nick) await load(); if (!Store.nick || gone) return;
    const was = shape(), had = said(); await (await keep11()).sync(!!fresh); if (gone) return; if (said() !== had) say('vip:says'); if (shape() !== was) say('vip:fresh');
  }).catch(() => {});
  return job;
}

// ---------- 나가기 · 회원 바뀜 ----------
let retry = 0, leaving = false;      // leaving: 로그인이 풀린 것이 아니라 [나가기]를 눌렀다
async function moved(id) {
  if (gone) return; gone = true;
  document.documentElement.classList.add('gone9'); window.vip?.stop();
  // 나간 회원의 것은 치워 두지 않고 삭제한다. 다른 탭이 비운 뒤에 이 화면이 한 번 더 적은 것도 함께다
  if (leaving) try { const { tagOf, dropVip } = await rules(); dropVip(await tagOf(known)); } catch { /* 저장할 수 없는 브라우저 */ }
  await settle(id).catch(() => {});
  // 새로 열 때까지 사이에 늦게 적힌 것도 새 화면이 한 번 더 비운다
  if (leaving) try { const { tagOf } = await rules(); sessionStorage.setItem(BYE, await tagOf(known)); } catch { /* 저장할 수 없는 브라우저 */ }
  location.replace(/^\/v51\/agent\//.test(location.pathname) ? '/v51/agent/' : '/v51/vip/?list=1');
}
async function check() {
  if (gone || known === undefined && !settled) return;
  const id = await who(); if (gone) return;
  clearTimeout(retry);
  if (id === null) { retry = setTimeout(check, 4000); return; }
  if (id === known) return;
  if (known) { await moved(id); return; }
  // 손님이 로그인했다: 지금까지 만든 것은 이 회원의 것이 되고, 보던 화면은 그대로 둔다
  known = id; leaving = false; if (await settle(id)) say('vip:fresh'); say('vip:me'); void sync(true);
}
addEventListener('storage', (e) => {
  if (e.storageArea && e.storageArea !== localStorage) return;
  if (e.key === null || e.key === LEFT || e.key === HINT && e.newValue === null) leaving = true;      // 로그인 표시는 나갈 때만 지워진다
  if ((e.key === null || e.key === LEFT) && known) { void moved(''); return; }      // 다른 탭에서 나갔다
  if (e.key === HINT && e.newValue !== known) void check();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(); });
for (const k of ['focus', 'online']) addEventListener(k, () => void check());
addEventListener('pageshow', (e) => { if (e.persisted) void check(); });
addEventListener('lt:left', () => { leaving = true; if (known) void moved(''); });

// ---------- 처음 ----------
let settled = false;
const bye = get(tab, BYE);
const first = (async () => {
  if (bye !== null) try { sessionStorage.removeItem(BYE); (await rules()).dropVip(bye); } catch { /* 저장할 수 없는 브라우저 */ }
  const id = await who();
  if (id === null) { retry = setTimeout(check, 4000); known = undefined; settled = true; return false; }
  known = id; const fresh = id || bye !== null || get(local, OWNER) || get(tab, OWNER) || get(local, 'lt72.keep11.owner') ? await settle(id) : false; settled = true; return fresh;
})();
// 앞 회원의 것이 남아 있을 수 있으면 화면을 그리기 전에 누구인지 먼저 안다
export const owned = !!(bye !== null || get(local, OWNER) || get(tab, OWNER) || get(local, 'lt72.keep11.owner'));
export { first };
window.VipMember = {
  save, saveAll, trees, report, line, sync, get gone() { return gone; }, get id() { return known; },
  async me() { await first; if (!known) return null; await code(); if (!Store.nick) await load(); return Store.nick ? { name: Store.nick, characterId: Store.me.characterId } : null; }
};
