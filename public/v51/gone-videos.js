// 볼 수 없는 영상(비공개 · 지워짐 · 다른 사이트에서 막음) 미리 알기. 디자인 11판 dead.js 를 그대로 옮기고 장면 고르기(#3224)가 쓰던 것을 넓혔다.
//   유튜브의 공개된 길(oembed)에 번호만 물어본다. 열쇠도 할당량도 쓰지 않는다. 답은 이 기기에 적어 두고 7일 뒤에 다시 묻는다.
//   남의 트리에서는 빼고 보여 주고, 내 트리에서는 메모가 있으니 자리를 남기되 회색 그림 대신 "지금은 볼 수 없는 영상" 이라고 알려 준다.
const DAY = 864e5, today = () => Math.floor(Date.now() / DAY), YT = /^[\w-]{11}$/;
const box = (k) => { try { const v = JSON.parse(globalThis.localStorage?.getItem('lt72.' + k) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {} } };
const keep = (k, v) => { try { globalThis.localStorage?.setItem('lt72.' + k, JSON.stringify(v)); } catch {} };
const bad = new Map(), good = new Map(), asking = new Map();
for (const [i, [c, d]] of Object.entries(box('ytBad'))) if (today() - d < 7) bad.set(i, c);
for (const [i, d] of Object.entries(box('ytOk'))) if (today() - d < 7) good.set(i, d);
let timer = 0;
const save = () => { clearTimeout(timer); timer = setTimeout(() => { if (timer.unref) timer.unref(); keep('ytBad', Object.fromEntries([...bad].slice(-1500).map(([i, c]) => [i, [c, today()]]))); keep('ytOk', Object.fromEntries([...good].slice(-3000).map(([i]) => [i, today()]))); }, 900); };
const youtube = (m) => typeof m === 'object' && m !== null ? (!m.kind || m.kind === 'youtube') : true;
const has = (id) => bad.has(id);
// 5: 주소가 잘못됨 · 100: 지워짐 · 101/150: 다른 사이트에서 막음. 그 밖의 재생 오류는 잠깐일 수 있어 적지 않는다
// 짧은 사이에 잇달아 막히면 영상이 아니라 유튜브가 이 기기를 잠깐 쉬게 한 것이다(멀쩡한 영상도 101/150 이 온다).
//   그래서 1분 안에 넷 넘게 막히면 적지 않는다. 이미 적은 것도 그 1분 것은 되돌린다. 숫자로 된 주소에서는 원래 막히는 영상이 많아 아예 적지 않는다.
let burst = [];
const mark = (id, code = 1) => { if (!id || !YT.test(String(id))) return; good.delete(id); bad.set(id, code); save(); };
const failed = (id, code) => {
  if (code === 100) return mark(id, code);
  if (![101, 150].includes(code) || /^[\d.]+$/.test(String(globalThis.location?.hostname || ''))) return;
  const n = Date.now(); burst = burst.filter((x) => n - x[1] < 6e4); if (!burst.some((x) => x[0] === id)) burst.push([id, n]);
  if (burst.length > 4) { for (const [i] of burst) if ([101, 150].includes(bad.get(i))) bad.delete(i); save(); return; }
  mark(id, code);
};
function ask(id) {
  if (asking.has(id)) return asking.get(id);
  const p = (async () => {
    try {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D' + id, { credentials: 'omit', signal: c.signal });
      clearTimeout(t);
      if (r.ok) { good.set(id, today()); save(); } else if ([401, 403, 404].includes(r.status)) mark(id, r.status);
    } catch {} asking.delete(id);
  })();
  asking.set(id, p); return p;
}
// 번호들을 물어보고, 볼 수 없는 것의 모음을 준다. 틱톡과 유튜브가 아닌 순간은 묻지 않는다.
async function check(items) {
  const ids = items.map((x) => typeof x === 'string' ? x : x?.id);
  const l = [...new Set(items.filter((x) => youtube(x)).map((x) => typeof x === 'string' ? x : x?.id).filter((i) => YT.test(String(i || '')) && !bad.has(i) && !good.has(i)))];
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(8, l.length) }, async () => { while (k < l.length) await ask(l[k++]); }));
  return new Set(ids.filter(has));
}
// 남의 트리: 볼 수 있는 것만. 하나도 없으면 그대로 둔다
const prune = (t) => { if (t && !t.mine && Array.isArray(t.moments) && t.moments.some((m) => has(m.id))) { const l = t.moments.filter((m) => !has(m.id)); if (l.length) t.moments = l; } return t; };
// 내 트리: 표시만 한다(서버로 가지 않게 눈에 안 띄는 값으로)
const tag = (m, code) => { if (!m || !youtube(m) || m.out || !has(m.id)) return false; for (const [k, v] of [['gone', bad.get(m.id) || 1], ['out', true]]) try { Object.defineProperty(m, k, { value: v, enumerable: false, writable: true, configurable: true }); } catch {} return true; };
const own = (t) => { t?.moments?.forEach?.(tag); return t; };
// 연 뒤에 조금씩 확인한다. 트리 여는 것을 막지 않는다.
async function scan(t) {
  if (!t?.moments?.length) return;
  const at = Number(globalThis.TreePage?.at) || 0, g = Math.floor(at / 30) * 30;
  const l = [...t.moments.slice(g), ...t.moments.slice(0, g)].filter((m) => youtube(m) && YT.test(String(m.id || '')) && !bad.has(m.id) && !good.has(m.id)).slice(0, 70);
  if (l.length) await check(l);
  let n = 0; for (const m of t.moments) if (tag(m)) n += 1;
  if (n && globalThis.TreePage?.tree === t && !document.getElementById('treePage')?.hidden) globalThis.TreePage.repaint();
}
// 트리를 읽자마자: 남의 것은 빼고, 내 것은 표시만
const fit = (t) => t ? (t.mine ? own(t) : prune(t)) : t;
// 그림까지 사라진 것(비공개 · 지워짐). 다른 사이트에서 못 틀게만 막은 것은 그림이 그대로 있다
const gray = (id) => bad.has(id) && ![101, 150, 401].includes(bad.get(id));
const ART = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#e9e4d8"/><g transform="translate(112 34)"><path d="M44 18Q36-6 80-3 73 21 44 18" fill="#8dbf74"/><ellipse cx="48" cy="56" rx="46" ry="39" fill="#f3e3a0"/><g fill="none" stroke="#5a4a3a" stroke-width="3.600" stroke-linecap="round"><path d="M22 54q7 6 14 0M54 54q7 6 14 0M41 67q4 3 8 0"/></g><text x="98" y="22" font-family="sans-serif" font-size="24" font-weight="700" fill="#a89a80">z</text><text x="114" y="6" font-family="sans-serif" font-size="17" font-weight="700" fill="#b9ac94">z</text></g><text x="160" y="160" text-anchor="middle" font-family="Pretendard,sans-serif" font-size="16" font-weight="700" fill="#6d6353">지금은 볼 수 없는 영상</text></svg>').replace(/[()']/g, (c) => '%' + c.charCodeAt(0).toString(16));
// 나가면 이 기기의 기록을 지운다
const clear = () => { clearTimeout(timer); bad.clear(); good.clear(); try { globalThis.localStorage?.removeItem('lt72.ytBad'); globalThis.localStorage?.removeItem('lt72.ytOk'); } catch {} };
const api = { has, gray, fit, mark, failed, check, prune, own, scan, tag, clear, ART, youtube, get size() { return bad.size; } };
if (typeof globalThis === 'object') globalThis.Gone51 = api;
export { has, gray, fit, mark, failed, check, prune, own, scan, tag, clear, ART, youtube };
export const size = () => bad.size;
