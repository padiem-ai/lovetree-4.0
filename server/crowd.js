// #3135: 한꺼번에 몰릴 때 내 기록을 열고 저장하는 일을 먼저 지킨다.
// 1. 공개 읽기(둘러보기 · 순위 · 찾기 · 공유 링크)는 DB 연결을 모두 차지하지 못한다. 남은 자리는 내 기록 · 쓰기 · 나만 보기 전환이 쓴다.
// 2. 공개 읽기는 한 번에 정한 수만 돌고 나머지는 온 차례대로 기다린다. 다 받아 조금씩 번갈아 하면 모두가 늦게 끝난다.
// 3. 맨 앞이 3초 넘게 기다렸으면 새로 온 것은 일을 시작하기 전에 '잠시 뒤 다시'로 바로 답한다. 줄에 선 것은 차례가 온다.
//    도중에 끊지 않으므로 반만 읽은 답이 나가지 않는다. 쓰기는 여기서 거절하지 않는다.
import { AsyncLocalStorage } from 'node:async_hooks';

export const OPEN_READ_CONNECTIONS = 8;
export const OPEN_READS_AT_ONCE = 200;
export const OPEN_READ_WAIT_MS = 3_000;
export const OPEN_READ_LINE = 1_000;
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

export function createCrowd({ atOnce = OPEN_READS_AT_ONCE, waitMs = OPEN_READ_WAIT_MS, longest = OPEN_READ_LINE, now = () => performance.now() } = {}) {
  const line = new Set(); // 온 차례대로 선 줄
  let running = 0;
  const busy = () => ({
    status: 503,
    body: { error: { code: 'server_busy', message: '지금 찾는 사람이 많아요. 잠시 뒤 다시 시도해 주세요.', retryAfterSeconds: RETRY_SECONDS } },
    headers: { 'cache-control': 'no-store', 'retry-after': String(RETRY_SECONDS) }
  });
  function leave() {
    const [first] = line;
    if (first) { line.delete(first); first.start(); } else running -= 1;
  }
  return async function admit(request, next) {
    if (!isOpenRead(request)) return next(request);
    if (running < atOnce) running += 1;
    else {
      const [first] = line;
      if (line.size >= longest || (first && now() - first.since > waitMs)) return busy();
      await new Promise(resolve => { line.add({ since: now(), start: resolve }); });
    }
    try { return await lane.run({ open: true }, () => next(request)); }
    finally { leave(); }
  };
}
