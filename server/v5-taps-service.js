// #3213 80-3: 세계 첫눈 — 한 영상에서 '반한 그 초'를 한 사람에 하나만 센다(11판 taps).
// 손님도 노는 놀이라 계정 대신 기기가 만든 무작위 visitor 만 둔다. 나라는 본인 공개 동의가 있을 때만 온다.
import { ApiError } from './errors.js';
import { rateRequest, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { jsonBody, originGuard, errorResponse, NO_STORE } from './v5-play-social-service.js';

export const V5_TAPS_LIMITS = Object.freeze({ bodyBytes: 2048, videoChars: 11, visitorChars: 64, secMax: 360000 });
const VIDEO = /^[\w-]{11}$/;
const VISITOR = /^[\w-]{8,64}$/;
const LAND = /^[A-Z]{2}$/;
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const invalidTap = () => new ApiError(400, 'invalid_tap', '반한 초를 확인해 주세요.');
const unavailable = () => new ApiError(503, 'v5_taps_unavailable', '반한 초를 잠시 셀 수 없어요.');

export function cleanTapInput(body) {
  if (!isPlainObject(body)) throw invalidTap();
  for (const key of Object.keys(body)) if (!['video', 'sec', 'visitor', 'land'].includes(key)) throw invalidTap();
  if (typeof body.video !== 'string' || !VIDEO.test(body.video)) throw invalidTap();
  const input = { video: body.video, sec: null, visitor: '', land: '' };
  if (body.sec !== undefined) {
    if (typeof body.sec !== 'number' || !Number.isFinite(body.sec) || body.sec < 0 || body.sec > V5_TAPS_LIMITS.secMax) throw invalidTap();
    if (typeof body.visitor !== 'string' || !VISITOR.test(body.visitor)) throw invalidTap();
    input.sec = Math.round(body.sec * 100) / 100;
    input.visitor = body.visitor;
    if (body.land !== undefined && body.land !== null && body.land !== '') {
      const land = typeof body.land === 'string' ? body.land.toUpperCase() : '';
      if (!LAND.test(land)) throw invalidTap();
      input.land = land;
    }
  }
  return input;
}

export function createV5TapsService({ repo, productId }) {
  async function counted(video) {
    const got = await repo.list({ productId, video });
    if (got.missing) throw unavailable();
    const rows = got.rows, secs = new Map(), lands = new Map();
    for (const row of rows) { const r = Math.round(row.sec); secs.set(r, (secs.get(r) || 0) + 1); }
    let top = null;
    for (const [sec, count] of secs) if (top === null || count > secs.get(top) || (count === secs.get(top) && sec < top)) top = sec;
    for (const row of rows) {
      if (!row.land) continue;
      const entry = lands.get(row.land) || [0, 0];
      entry[0] += 1;
      if (rows.length > 1 && Math.abs(Math.round(row.sec) - top) <= 1) entry[1] += 1;
      lands.set(row.land, entry);
    }
    return { n: rows.length, top, most: top === null ? 0 : secs.get(top), lands: [...lands].map(([code, [n, near]]) => [code, n, near]) };
  }
  return {
    async taps({ body }) {
      const input = cleanTapInput(body);
      if (input.sec !== null) {
        const saved = await repo.record({ productId, video: input.video, visitor: input.visitor, land: input.land, sec: input.sec, at: new Date().toISOString() });
        if (saved.missing) throw unavailable();
      }
      return counted(input.video);
    }
  };
}

export function createV5TapsHandler({ service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false }) {
  const requireOrigin = originGuard(allowedOrigins);
  const ipOf = request => trustedClientIp(request, clientIpTrusted);
  async function handle(request) {
    if (String(request?.path || '') !== '/api/taps') return null;
    const method = String(request?.method || 'POST').toUpperCase();
    if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    requireOrigin(request);
    await rateRequest(rateLimiter, { productId, scope: 'v5Taps', clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5Taps });
    const body = jsonBody(request, V5_TAPS_LIMITS.bodyBytes, () => new ApiError(413, 'tap_too_large', '보내는 값이 너무 커요.'));
    const out = await service.taps({ body });
    return { status: 200, body: out, headers: NO_STORE };
  }
  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) { return errorResponse(error, request, 'lovetree-v5-taps'); }
  };
}
