// #3213 체험 기록을 계정에 맞춥니다(확정 디자인 11판 keep.js 의 합치기 규칙을 따릅니다).
// 이름이 겹치지 않게 파일은 keep11.js 이고, 기기에 둔 순간의 주인을 다루는 기존 /v51/keep.js 는 그대로 둡니다(주인 표시는 그 파일의 markOf 를 씁니다).
//
// 체험 화면은 지금처럼 이 기기의 저장소에 적으면 됩니다.
//   vip1633.stubs          끊은 티켓 {key:{at,last,n,m}}
//   vip1633.moments        체험에서 남긴 순간 배열 [{at,id,start,hit,end,feel,memo,line,seat,songAt}]
//   vip1633.seats          붙인 직캠 자리 {공연:{자리:{v,name}}}
//   lt72.dance.chars       내 캐릭터 배열 [{id,name,look,icon}]
//   lt72.dance.list        배운 춤 목록 {at:{at,name,yt,dev}}
//   lt72.me.taste          고른 취향 {on:[],off:[]}
//
// 쓰는 법:
//   const Keep11 = await import('/v51/keep11.js');
//   await Keep11.sync();              // 처음 한 번 맞추고, 4초 안의 거듭 부름은 건너뜁니다.
//   ... 화면이 localStorage 에 적은 뒤 ...
//   await Keep11.sync(true);          // 바꾼 것을 바로 보내려면 fresh=true.
//   const dances = await Keep11.dances();   // 배운 춤(이 기기에서 배운 것 표시 here 포함).
// 서버는 GET/PUT /api/v5/keep 입니다. 판이 어긋나면 409 의 지금 값을 받아 다시 합칩니다.
// 손님일 때 만든 것은 처음 로그인한 회원의 것이 되고, 나가면 이 기기에서 비웁니다(lt:left).
// 올리지 않는 것: 최근 본 것(lt72.me.seen · seenVip)과 찾은 말, 춤의 움직임 숫자(IndexedDB lt-dance). 이 기기에만 둡니다.
import { markOf } from '/v51/keep.js';

const raw = (key, fallback) => { try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; } catch { return fallback; } };
const put = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
const obj = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const arr = value => Array.isArray(value) ? value : [];
const text = () => {
  const who = typeof Store === 'object' && Store ? Store.nick : '';
  return typeof who === 'string' ? who : '';
};

// 칸마다: 기기에서 읽어 {열쇠: 값} 으로, 다시 기기에 적기
const PARTS = {
  stubs: {
    get: () => obj(raw('vip1633.stubs', {})),
    set: o => put('vip1633.stubs', o),
    when: x => x?.last || x?.at || 0
  },
  moments: {
    get: () => Object.fromEntries(arr(raw('vip1633.moments', [])).filter(m => m?.at).map(m => [String(m.at), m])),
    set: o => put('vip1633.moments', Object.values(o).sort((a, b) => Number(a.at) - Number(b.at))),
    when: x => x?.at || 0
  },
  seats: {
    get() {
      const out = {};
      for (const [show, seats] of Object.entries(obj(raw('vip1633.seats', {})))) {
        for (const [seat, value] of Object.entries(obj(seats))) out[show + '\n' + seat] = value;
      }
      return out;
    },
    set(o) {
      const nested = {};
      for (const [key, value] of Object.entries(o)) {
        const at = key.lastIndexOf('\n');
        if (at <= 0 || at === key.length - 1) continue;
        (nested[key.slice(0, at)] ??= {})[key.slice(at + 1)] = value;
      }
      return put('vip1633.seats', nested);
    }
  },
  chars: {
    get: () => Object.fromEntries(arr(raw('lt72.dance.chars', [])).filter(c => c?.id).map(c => [String(c.id), c])),
    set: o => put('lt72.dance.chars', Object.values(o).slice(0, 24))
  },
  dances: {
    get: () => obj(raw('lt72.dance.list', {})),
    set: o => put('lt72.dance.list', o),
    when: x => x?.at || 0
  },
  taste: {
    get: () => { const value = raw('lt72.me.taste', null); return value ? { v: value } : {}; },
    set: o => {
      if (o.v) return put('lt72.me.taste', o.v);
      try { localStorage.removeItem('lt72.me.taste'); return true; } catch { return false; }
    }
  }
};

// 값의 해시. 서버의 jsonb 는 열쇠 차례를 바꾸므로 열쇠를 정렬해 견준다.
const canon = value => {
  if (Array.isArray(value)) return value.map(canon);
  if (value && typeof value === 'object') return Object.keys(value).sort().map(key => [key, canon(value[key])]);
  return value;
};
const mark = value => {
  const s = JSON.stringify(canon(value));
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + s.length.toString(36);
};
const marksByEntries = columns => Object.fromEntries(Object.entries(columns).map(([column, value]) =>
  [column, Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, mark(entry)]))]));
const same = (a, b) => {
  const x = marksByEntries(a ?? {}), y = marksByEntries(b ?? {});
  const key = Object.keys(x);
  return key.length === Object.keys(y).length && key.every(k => x[k] === y[k]);
};

// 디자인 keep.js 의 join: 지난번에 맞춘 모습(base)과 견줘 이 기기에서 바뀐 것과 서버에서 바뀐 것을 각각 옮긴다.
// 지운 것도 지운 대로 간다. 둘 다 바뀌면 when 이 있는 칸은 나중 것, 없는 칸은 이 기기 것.
export function join(mine, base, far, when) {
  const out = {};
  for (const key of new Set([...Object.keys(mine), ...Object.keys(far)])) {
    const l = key in mine ? mark(mine[key]) : '';
    const r = key in far ? mark(far[key]) : '';
    const b = base[key] || '';
    const pick = l === r ? mine[key]
      : l === b ? far[key]
      : r === b ? mine[key]
      : l && r ? (when && when(far[key]) > when(mine[key]) ? far[key] : mine[key])
      : mine[key] ?? far[key];
    if (pick !== undefined) out[key] = pick;
  }
  return out;
}

// ---------- 배운 춤: 이 기기의 IndexedDB(움직임 숫자)는 올리지 않고 이름과 유튜브 주소만 목록으로 ----------
const dev = () => {
  let value = raw('lt72.dev', '');
  if (!value) { value = Math.random().toString(36).slice(2, 9); put('lt72.dev', value); }
  return value;
};
const here = () => new Promise(done => {
  let request;
  try { request = indexedDB.open('lt-dance', 1); } catch { return done([]); }
  request.onupgradeneeded = () => request.transaction.abort();
  request.onerror = () => done([]);
  request.onsuccess = () => {
    const db = request.result;
    try {
      const query = db.transaction('d').objectStore('d').getAll();
      query.onsuccess = () => { db.close(); done((query.result || []).map(x => ({ at: x.at, name: x.name || '춤', yt: x.yt || '' }))); };
      query.onerror = () => { db.close(); done([]); };
    } catch { db.close(); done([]); }
  };
});
async function mergeDances() {
  const local = await here(), me = dev(), list = obj(raw('lt72.dance.list', {})), have = new Set(local.map(x => String(x.at)));
  // 이 기기에서 배운 뒤 이 기기에서 없어진 춤은 목록에서도 지운다. 다른 기기에서 배운 춤은 그대로 둔다.
  for (const key of Object.keys(list)) if (list[key].dev === me && !have.has(key)) delete list[key];
  for (const entry of local) list[String(entry.at)] = { ...entry, dev: me };
  put('lt72.dance.list', list);
  return Object.values(list).map(x => ({ ...x, here: x.dev === me })).sort((a, b) => Number(b.at) - Number(a.at));
}
export async function dances() { return mergeDances(); }

// ---------- 서버 길: /api/v5/keep (로그인 쿠키 · 출처는 브라우저가 붙인다) ----------
const jsonOf = async response => {
  const type = response.headers.get('content-type') || '';
  return type.includes('application/json') ? response.json().catch(() => null) : null;
};
const failed = (response, body) => {
  const error = Object.assign(Error(String(response.status)), { status: response.status });
  if (body?.error) { error.code = body.error.code || ''; error.detail = body.error; }
  return error;
};
async function readKeep() {
  const response = await fetch('/api/v5/keep', { credentials: 'same-origin', headers: { accept: 'application/json' } });
  const body = await jsonOf(response);
  if (!response.ok) throw failed(response, body);
  return body;
}
async function saveKeep(data, rev) {
  const payload = { data, rev: Number(rev) || 0 };
  if (globalThis.Agree && typeof Agree.gate === 'function') await Agree.gate('/api/v5/keep', { method: 'PUT', body: payload });
  const send = async () => {
    const response = await fetch('/api/v5/keep', {
      method: 'PUT', credentials: 'same-origin',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return [response, await jsonOf(response)];
  };
  let [response, body] = await send();
  // 기록을 한 번도 저장하지 않은 회원: 빈 기록을 먼저 만들고 이어서 한 번만 다시 보낸다(#3376).
  if (body?.error?.code === 'workspace_required' && await (await import('/v51/first-record.mjs')).firstRecord({ silent: true })) [response, body] = await send();
  if (!response.ok) throw failed(response, body);
  return body;
}

// ---------- 주인 ----------
const OWNER = 'lt72.keep11.owner';
const LEFT = 'lt72.keep11.left.';
const BASE = 'lt72.keep11.base.';
const REV = 'lt72.keep11.rev.';
const snapshot = () => Object.fromEntries(Object.entries(PARTS).map(([key, part]) => [key, part.get()]));
const restore = stored => { const saved = obj(stored); for (const [key, part] of Object.entries(PARTS)) part.set(obj(saved[key])); };
function clearAll() {
  for (const part of Object.values(PARTS)) part.set({});
  try {
    for (const key of [...Object.keys(localStorage)]) if (key.startsWith('lt72.keep11.')) localStorage.removeItem(key);
  } catch {}
}
async function switchOwner(mark) {
  const was = raw(OWNER, '');
  if (was === mark) return;
  if (was) {
    // 다른 회원이 쓰던 기기: 그 회원의 기기 값을 옆에 치워 두고 새 회원 것으로 바꾼다.
    put(LEFT + was, snapshot());
    for (const part of Object.values(PARTS)) part.set({});
  }
  const mine = raw(LEFT + mark, null);
  // 치워 둔 것을 되돌린다. 그사이 손님으로 만든 것이 있으면 그것도 이 회원의 것이 된다.
  if (mine) { const now = snapshot(); restore(Object.fromEntries(Object.keys(PARTS).map(key => [key, { ...obj(obj(mine)[key]), ...now[key] }]))); try { localStorage.removeItem(LEFT + mark); } catch {} }
  put(OWNER, mark);
}

// 로그인이 풀려 손님이 된 것이 확인됐을 때: 그 회원의 것을 치워 두고 손님에게 보이지 않는다. 같은 회원이 돌아오면 되돌린다.
export function asGuest() {
  const was = raw(OWNER, '');
  if (!was) return;
  put(LEFT + was, snapshot());
  for (const part of Object.values(PARTS)) part.set({});
  try { localStorage.removeItem(OWNER); } catch {}
  last = 0;
}
// 기다리는 동안 다른 탭에서 나갔거나 회원이 바뀌었으면 받은 것을 이 기기에 적지 않는다.
const gone = mark => raw(OWNER, '') !== mark;

// ---------- 맞추기 ----------
let busy = null, last = 0;
async function work() {
  const who = text();
  if (!who) return { synced: false, guest: true };
  await mergeDances();
  const mark = await markOf({ name: who });
  if (!mark) return { synced: false };
  await switchOwner(mark);
  let remote;
  try { remote = await readKeep(); } catch (error) { return { synced: false, offline: true, status: error?.status || 0 }; }
  if (!remote || typeof remote !== 'object' || gone(mark)) return { synced: false };
  let far = obj(remote.data), rev = Number(remote.rev) || 0;
  const baseKey = BASE + mark, revKey = REV + mark;
  const base = obj(raw(baseKey, {}));
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = {};
    let up = false;
    for (const [key, part] of Object.entries(PARTS)) {
      const mine = part.get(), f = obj(far[key]);
      const merged = join(mine, obj(base[key]), f, part.when);
      next[key] = merged;
      if (!same(merged, mine)) part.set(merged);
      if (!same(merged, f)) up = true;
    }
    if (!up) {
      put(baseKey, marksByEntries(next));
      put(revKey, rev);
      last = Date.now();
      return { synced: true, rev, changed: false };
    }
    try {
      const saved = await saveKeep(next, rev);
      if (!saved || typeof saved !== 'object' || gone(mark)) return { synced: false };
      const returned = obj(saved.data);
      for (const [key, part] of Object.entries(PARTS)) {
        const value = obj(returned[key]);
        if (!same(value, part.get())) part.set(value);
        next[key] = value;
      }
      rev = Number(saved.rev) || rev + 1;
      put(baseKey, marksByEntries(next));
      put(revKey, rev);
      last = Date.now();
      return { synced: true, rev, changed: true };
    } catch (error) {
      if (gone(mark)) return { synced: false };
      if (error && error.status === 409 && error.detail && typeof error.detail.rev === 'number') {
        // 다른 기기가 먼저 바꿨다. 지금 값을 받아 다시 합친다.
        far = obj(error.detail.data);
        rev = Number(error.detail.rev) || 0;
        continue;
      }
      return { synced: false, offline: true, status: error?.status || 0 };
    }
  }
  return { synced: false, busy: true };
}
export const sync = (fresh = false) => busy || (!fresh && Date.now() - last < 4000
  ? Promise.resolve()
  : (busy = work().catch(() => ({ synced: false })).finally(() => { busy = null; })));

if (typeof addEventListener === 'function') {
  addEventListener('pageshow', event => { if (event.persisted) void sync(); });
  addEventListener('lt:left', () => { clearAll(); last = 0; });
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', () => { if (text()) void sync(document.hidden); });
}
export default { sync, join, dances };
