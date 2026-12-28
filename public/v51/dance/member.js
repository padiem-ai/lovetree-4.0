// 따라 하기의 회원 층. 5.1 과 따로 열리는 쪽이라 회원인지만 가볍게 묻는다(GET /api/subject).
//   이 기기에 적는 것은 lt72.dance.* 의 고른 값과 내 춤(IndexedDB lt-dance, 움직임 숫자)이다. 서버에는 [공유]를 누른 춤만 보낸다.
//   나가기 · 회원 바뀜: 앞 회원이 고른 것을 비우고 새로 연다. 5.1 에서 나가면 /v51/keep.js 가 함께 비운다.
const OWNER = 'lt72.dance.owner', HINT = 'lovetree.v41.login-subject', LEFT = 'lt51.left';
const KEPT = ['lt72.dance.chars', 'lt72.dance.list'];      // 계정에 맞추는 것은 keep11.js 가 맡는다
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

let known;               // undefined 아직 모름 · '' 손님 · 그 밖은 회원 번호
let gone = false, settled = false, retry = 0;

// ---------- 누구인가 ---------- 회원 번호 · '' 손님 · null 지금은 알 수 없음
async function who() {
  const ask = () => fetch('/api/subject', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  try {
    let r = await ask();
    if (r.status === 401 && get(HINT)) { await fetch('/auth/refresh', { method: 'POST', credentials: 'same-origin' }).catch(() => null); r = await ask(); }
    if (r.status === 401 || r.status === 404) return '';
    if (!r.ok) return null;
    if (!(r.headers.get('content-type') || '').includes('json')) return '';      // 서버가 없는 미리 보기
    const id = (await r.json())?.subject;
    return typeof id === 'string' && id ? id : null;
  } catch { return null; }
}
// 회원 번호를 그대로 두지 않고 되돌릴 수 없는 표시만 적는다(keep.js 의 markOf 와 같은 셈)
async function tagOf(id) {
  if (!id) return '';
  try { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lt51 ' + id))); return Array.from(b.slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join(''); }
  catch { let h = 0x811c9dc5; for (const c of 'lt51 ' + id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return 'f' + h.toString(36); }
}
// 이 기기의 값을 지금 사람에게 맞춘다. 손님일 때 고른 것은 처음 로그인한 회원의 것이 된다
async function settle(id) {
  const now = await tagOf(id), was = get(OWNER) || ''; if (was === now) return;
  try {
    if (was) { for (const k of Object.keys(localStorage)) if (k.startsWith('lt72.dance.') && !KEPT.includes(k)) localStorage.removeItem(k); indexedDB.deleteDatabase('lt-dance'); }
    if (now) localStorage.setItem(OWNER, now);
  } catch { /* 저장할 수 없는 브라우저 */ }
}

// 스크립트를 차례로 받는다. 배포에서는 내용 해시 주소로 이어진다
export const urlOf = (path) => { try { return import.meta.resolve(path); } catch { return path; } };
export const script = (path) => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = urlOf(path); s.onload = ok; s.onerror = () => { s.remove(); bad(new Error(path)); }; document.body.append(s); });

// ---------- 나가기 · 회원 바뀜 ----------
async function moved(id) {
  if (gone) return; gone = true;
  await settle(id).catch(() => {});
  location.replace('/v51/dance/');
}
async function check() {
  if (gone || !settled) return;
  const id = await who(); if (gone) return;
  clearTimeout(retry);
  if (id === null) { retry = setTimeout(check, 4000); return; }
  if (id === known) return;
  if (known) { await moved(id); return; }
  const was = get(OWNER); known = id; if (was && was !== await tagOf(id)) { await moved(id); return; }
  await settle(id);
}
addEventListener('storage', (e) => {
  if (e.storageArea && e.storageArea !== localStorage) return;
  if ((e.key === null || e.key === LEFT) && known) { void moved(''); return; }      // 다른 탭에서 나갔다
  if (e.key === HINT && e.newValue !== known) void check();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(); });
for (const k of ['focus', 'online']) addEventListener(k, () => void check());
addEventListener('pageshow', (e) => { if (e.persisted) void check(); });

// ---------- 처음 ----------
// 앞 회원이 고른 것이 남아 있을 수 있으면 화면을 그리기 전에 누구인지 먼저 안다
export const owned = !!get(OWNER);
export const first = (async () => {
  const id = await who(); settled = true;
  if (id === null) { retry = setTimeout(check, 4000); return; }
  known = id; await settle(id);
})();
window.DanceMember = { script, urlOf, first, get gone() { return gone; }, get id() { return known; } };
