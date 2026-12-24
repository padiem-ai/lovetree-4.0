// #3135: 한꺼번에 몰릴 때 내 기록을 열고 저장하는 일을 먼저 지킨다.
// 1. 공개 읽기(둘러보기 · 순위 · 찾기 · 공유 링크)는 DB 연결을 모두 차지하지 못한다. 남은 자리는 내 기록 · 쓰기 · 나만 보기 전환이 쓴다.
// 2. 공개 읽기가 밀려 있으면(안에 든 것 여럿이 3초를 넘겼거나, 안에 든 수가 너무 많으면) 새로 온 것은 일을 시작하기 전에
//    '잠시 뒤 다시'로 바로 답한다. 유난히 느린 것 하나 때문에 모두를 막지는 않는다. 도중에 끊지 않으므로 반만 읽은 답이 나가지 않는다. 쓰기는 여기서 거절하지 않는다.
import { AsyncLocalStorage } from 'node:async_hooks';

export const OPEN_READ_CONNECTIONS = 8;
export const OPEN_READ_LIMIT = 800;
const LATE_MS = 3_000, LATE_COUNT = 20;
const RETRY_SECONDS = 3;
const lane = new AsyncLocalStorage();

const OPEN_POSTS = new Set(['/api/public/moment-search', '/api/share-flow']);
const OWN_COMMUNITY = /^\/api\/community\/(?:me|my-news|admin|follows)(?:\/|$)/;
const OPEN_V5 = /^\/api\/v5\/(?:share-state|play-counts|lovees|people|discoveries|cups)(?:\/|$)/;

export function isOpenRead({ method = 'GET', path = '', query = null } = {}) {
  if (method === 'POST') return OPEN_POSTS.has(path);
  if (method !== 'GET') return false;
  if (path.startsWith('/api/public/')) return true;
  if (path.startsWith('/api/community/')) return !OWN_COMMUNITY.test(path);
  if (path === '/api/v5/tree-extras') return !!query?.get?.('shareId');
  return OPEN_V5.test(path);
}

// pool.query 도 안에서 connect 를 부르므로 connect 한 곳에서 센다.
export function keepRoomForOwners(pool, { openReads = OPEN_READ_CONNECTIONS } = {}) {
  const connect = pool.connect.bind(pool), line = [];
  let using = 0;
  const enter = () => {
    if (using < openReads) { using += 1; return null; }
    return new Promise(resolve => line.push(resolve));
  };
  const leave = () => { const next = line.shift(); if (next) next(); else using -= 1; };
  async function take() {
    await enter();
    let client;
    try { client = await connect(); }
    catch (error) { leave(); throw error; }
    const release = client.release;
    let held = true;
    client.release = (...args) => {
      if (held) { held = false; leave(); }
      return release.apply(client, args);
    };
    return client;
  }
  pool.connect = callback => {
    if (!lane.getStore()) return callback ? connect(callback) : connect();
    const client = take();
    if (!callback) return client;
    client.then(found => callback(null, found, found.release), error => callback(error));
    return undefined;
  };
  return pool;
}

export function createCrowd({ limit = OPEN_READ_LIMIT, lateMs = LATE_MS, lateCount = LATE_COUNT, now = () => performance.now() } = {}) {
  const inside = new Map(); // 들어온 차례대로: 번호 -> 들어온 때
  let serial = 0;
  function behind() {
    if (inside.size >= limit) return true;
    if (inside.size < lateCount) return false;
    let seen = 0;
    for (const entered of inside.values()) { seen += 1; if (seen === lateCount) return now() - entered > lateMs; }
    return false;
  }
  return async function admit(request, next) {
    if (!isOpenRead(request)) return next(request);
    if (behind()) return {
      status: 503,
      body: { error: { code: 'server_busy', message: '지금 찾는 사람이 많아요. 잠시 뒤 다시 시도해 주세요.', retryAfterSeconds: RETRY_SECONDS } },
      headers: { 'cache-control': 'no-store', 'retry-after': String(RETRY_SECONDS) }
    };
    const ticket = serial += 1;
    inside.set(ticket, now());
    try { return await lane.run({ open: true }, () => next(request)); }
    finally { inside.delete(ticket); }
  };
}
