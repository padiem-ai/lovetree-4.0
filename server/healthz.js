// #2151: 서버 안에서 직접 연결한 감시 요청만 인증 절차를 거치지 않는다.
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const PROXY_HEADER = /^(?:forwarded|x-forwarded-.+|x-real-ip|via|cf-connecting-ip|true-client-ip|x-lovetree-proxy-proof|x-lovetree-client-ip)$/i;

// remoteAddress는 HTTP 머리글이 아니라 node:http가 받은 소켓 주소다.
export function isDirectHealthzRequest(request) {
  if (request?.method !== 'GET' || request?.path !== '/healthz') return false;
  if (!LOOPBACK.has(request?.remoteAddress)) return false;
  return !Object.keys(request?.headers ?? {}).some(name => PROXY_HEADER.test(name));
}

// 2초 제한보다 앞서 DB 확인을 끝내고 응답을 직렬화할 여유를 남긴다.
export const HEALTHZ_DB_TIMEOUT_MS = 1_800;

export function withLocalHealthz(next, { query, timeoutMs = HEALTHZ_DB_TIMEOUT_MS } = {}) {
  if (typeof next !== 'function' || typeof query !== 'function') throw new TypeError('healthz handlers required');

  return async request => {
    if (request?.path !== '/healthz') return next(request);
    // 거절된 감시 요청도 원래 경로로 보내지 않아 불필요한 기록을 남기지 않는다.
    if (!isDirectHealthzRequest(request)) return { status: 403, body: { ok: false } };

    let timer;
    try {
      const deadline = new Promise(resolve => {
        timer = setTimeout(() => resolve(false), timeoutMs);
        timer.unref?.();
      });
      const checked = Promise.resolve()
        .then(() => query({ text: 'SELECT 1', query_timeout: timeoutMs }))
        .then(() => true, () => false);
      const ready = await Promise.race([checked, deadline]);
      return ready
        ? { status: 200, body: { ok: true, db: true, status: 'ok' } }
        : { status: 503, body: { ok: false, status: 'fail' } };
    } finally {
      clearTimeout(timer);
    }
  };
}