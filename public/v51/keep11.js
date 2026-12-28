// #3213 체험 기록을 계정에 맞춥니다(확정 디자인 11판 keep.js 의 합치기 규칙을 따릅니다).
// 이름이 겹치지 않게 파일은 keep11.js 이고, 기기에 둔 순간의 주인을 다루는 기존 /v51/keep.js 는 그대로 둡니다(주인 표시는 그 파일의 markOf 를 씁니다).
//
// 체험 화면은 지금처럼 이 기기의 저장소에 적으면 됩니다.
//   vip1633.stubs          끊은 티켓 {key:{at,last,n,m}}
//   vip1633.moments        체험에서 남긴 순간 배열 [{at,id,start,hit,end,feel,memo,line,seat,songAt}]
//   vip1633.seats          붙인 직캠 자리 {공연:{자리:{v,name}}}
//   vip1633.memos          그 안의 나만 보는 공연 속마음 {say|공연, feel|공연, at|공연}. 모두에게 보이는 것(open|공연)은 여기서 맞추지 않는다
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
// 나만 보는 공연 속마음은 메모 칸(vip1633.memos)에 다른 메모와 함께 있다. 모두에게 보이는 것은 서버의 다른 표에 있으므로 빼고,
// 보이기로 골랐지만 아직 한 번도 못 보낸 것(wait 가 '1')은 아직 나만 보는 글이라 넣는다.
const MEMO = 'vip1633.memos', SAY = ['say|', 'feel|', 'at|', 'open|', 'wait|'], SAY_MOST = 1000, SAY_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const shared = (o, key) => !!o['open|' + key] && o['wait|' + key] !== '1';
const says = {
  get() {
    const o = obj(raw(MEMO, {})), out = {};
    for (const name of Object.keys(o)) {
      const cut = name.indexOf('|'), key = name.slice(cut + 1);
      if (!key || !['say', 'feel'].includes(name.slice(0, cut)) || out[key] || shared(o, key)) continue;
      const text = String(o['say|' + key] || ''), feel = String(o['feel|' + key] || '');
      if (key.length > 200 || Array.from(text).length > 300 || SAY_BAD.test(text + key) || !text.trim() && !feel) continue;
      out[key] = { at: Number(o['at|' + key]) || 0, text, feel };
    }
    return out;
  },
  set(next) {
    const o = obj(raw(MEMO, {})), mine = says.get(), drop = (key) => { for (const kind of SAY) delete o[kind + key]; };
    for (const key of Object.keys(mine)) if (!(key in next)) drop(key);
    for (const [key, v] of Object.entries(next)) {
      const was = mine[key];
      if (was && was.text === v.text && was.feel === v.feel) { if (v.at) o['at|' + key] = String(v.at); continue; }
      // 이 기기에서는 모두에게 보이는 글인데 계정에는 나만 보는 글이 있다: 나중 것을 둔다
      if (!was && shared(o, key) && (Number(o['at|' + key]) || 0) >= v.at) continue;
      // 다른 기기에서 온 나만 보는 글이다. 보이기로 골라 둔 표시를 남기면 이 글이 모두에게 나간다
      drop(key); if (v.text) o['say|' + key] = v.text; if (v.feel) o['feel|' + key] = v.feel; if (v.at) o['at|' + key] = String(v.at);
    }
    return put(MEMO, o);
  },
  when: x => x?.at || 0,
  // 메모 칸의 주인은 다가가기의 표시(vip1633.owner)이고 치워 두고 되돌리는 일도 그쪽(vip/member.js)이 한다. 주인이 이 회원일 때만 맞춘다.
  // 주인이 없으면 이 회원의 것으로 적고 맞춘다. 치워 둔 것이 있으면 다가가기가 되돌린 뒤에 한다
  mine(mark) {
    const who = localStorage.getItem('vip1633.owner'); if (who) return who === mark;
    if (localStorage.getItem('vip1633.away.' + mark) !== null || !ServerApi.subject?.()) return false;
    localStorage.setItem('vip1633.owner', mark); return true;
  },
  // 끝을 넘으면 계정에 있던 것을 먼저 두고 나머지는 이 기기에만 둔다
  fit(all, far) {
    const keys = Object.keys(all); if (keys.length <= SAY_MOST) return all;
    keys.sort((a, b) => (b in far) - (a in far) || all[b].at - all[a].at); return Object.fromEntries(keys.slice(0, SAY_MOST).map(key => [key, all[key]]));
  }
};

const PARTS = {
  says,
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
const same = (a, b) => mark(a ?? {}) === mark(b ?? {});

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
// 나만 보는 속마음은 다른 메모와 함께 다가가기가 치워 둔다. 여기서 옮기면 다른 회원의 메모에 섞일 수 있다
const MINE = Object.entries(PARTS).filter(([key]) => key !== 'says');
const snapshot = () => Object.fromEntries(MINE.map(([key, part]) => [key, part.get()]));
const restore = stored => { const saved = obj(stored); for (const [key, part] of MINE) part.set(obj(saved[key])); };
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
    for (const [, part] of MINE) part.set({});
  }
  const mine = raw(LEFT + mark, null);
  // 치워 둔 것을 되돌린다. 그사이 손님으로 만든 것이 있으면 그것도 이 회원의 것이 된다.
  if (mine) { const now = snapshot(); restore(Object.fromEntries(MINE.map(([key]) => [key, { ...obj(obj(mine)[key]), ...now[key] }]))); try { localStorage.removeItem(LEFT + mark); } catch {} }
  put(OWNER, mark);
}

// 로그인이 풀려 손님이 된 것이 확인됐을 때: 그 회원의 것을 치워 두고 손님에게 보이지 않는다. 같은 회원이 돌아오면 되돌린다.
export function asGuest() {
  const was = raw(OWNER, '');
  if (!was) return;
  put(LEFT + was, snapshot());
  for (const [, part] of MINE) part.set({});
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
  // 서버가 이 칸을 모르거나 받지 않으면 빼고 보낸다. 티켓과 순간은 그대로 맞춘다
  let parts = Object.entries(PARTS).filter(([, part]) => !part.mine || part.mine(mark));
  const kept = next => ({ ...base, ...marksByEntries(next) });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = {}, here = {};
    let up = false;
    for (const [key, part] of parts) {
      // 계정에 속마음 칸이 통째로 없으면 삭제한 것이 아니라 아직 올린 적이 없는 것이다
      const mine = part.get(), f = obj(far[key]), b = key === 'says' && !far.says ? {} : obj(base[key]);
      here[key] = join(mine, b, f, part.when);
      next[key] = part.fit ? part.fit(here[key], f) : here[key];
      if (!same(here[key], mine)) part.set(here[key]);
      if (!same(next[key], f)) up = true;
    }
    if (!up) {
      put(baseKey, kept(next));
      put(revKey, rev);
      last = Date.now();
      return { synced: true, rev, changed: false };
    }
    try {
      const saved = await saveKeep(next, rev);
      if (!saved || typeof saved !== 'object' || gone(mark)) return { synced: false };
      const returned = obj(saved.data);
      for (const [key, part] of parts) {
        const value = obj(returned[key]), now = part.get(), extra = Object.fromEntries(Object.entries(here[key]).filter(([k]) => !(k in next[key])));
        // 보내는 사이 이 기기에서 또 고쳤으면 덮지 않는다. 다음에 맞출 때 간다
        if (same(now, here[key]) && !same({ ...value, ...extra }, now)) part.set({ ...value, ...extra });
        next[key] = value;
      }
      rev = Number(saved.rev) || rev + 1;
      put(baseKey, kept(next));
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
      if ((error?.status === 400 || error?.status === 413) && parts.some(([key]) => key === 'says')) { parts = parts.filter(([key]) => key !== 'says'); continue; }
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
