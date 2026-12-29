// #3213 체험 기록(다가가기 · 이해하기 · 따라 하기)을 회원 계정에 둔다.
// · 길은 /api/v5/keep 하나다. GET 은 내 것(없으면 빈 문서, 판 0), PUT 은 내 것 바꾸기다.
// · 주인만 읽고 쓴다(로그인한 회원 번호). 남의 것을 읽거나 바꾸는 길은 없다.
// · 판 번호(rev)가 어긋나면 409 와 지금 값(rev·data)을 돌려준다. 화면은 지금 값을 다시 받아 합친다.
// · 받는 내용은 여덟 칸만: stubs(끊은 티켓), moments(체험에서 남긴 순간), seats(붙인 자리), chars(내 캐릭터와 작은 그림),
//   dances(배운 춤 목록), taste(고른 취향), says(나만 보는 공연 속마음), hearts(친구 · 추천 트리 순간의 내 공감).
// · hearts 는 '트리 열쇠|순간 열쇠' 마다 누른 때(at) 하나다. 화면 파일에 든 트리라 서버에 순간이 없다. 수를 세지 않고 순위와 공감 수에도 넣지 않는다. 칸마다 3,000개까지, 문서 전체는 UTF-8 2,000,000바이트까지.
//   최근 본 것(me.seen · seenVip)과 찾은 말은 받지 않는다(모르는 칸은 400).
// · says 는 공연마다 하나, 글 300자, 1,000개까지다. 모두에게 보이는 속마음(lovetree_v5_show_says)과는 다른 자리이고 이 길 밖으로 나가지 않는다.
//   says 나 hearts 를 모르는 옛 화면은 그 칸 없이 문서 전체를 보낸다. 칸이 없으면 있던 것을 그대로 둔다. 비우려면 빈 칸({})을 보낸다.
// · 작은 그림(icon)은 data:image 안의 그림 자료만 받고, 풀었을 때 64KB까지다.
// · 표가 아직 없으면 읽기도 쓰기도 503(v5_keep_unavailable)으로 답한다. 다른 화면은 계속 돈다.
import { ApiError } from './errors.js';
import { firstSaveError } from './first-save.js';
import { parsePrincipal } from './principal.js';
import { V5_SAY_FEELS } from './v5-show-say-service.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';

export const V5_KEEPS_TABLE = 'lovetree_v5_keeps';
export const V5_KEEP_COLUMNS = Object.freeze(['stubs', 'moments', 'seats', 'chars', 'dances', 'taste', 'says', 'hearts']);
export const V5_KEEP_LIMITS = Object.freeze({
  entries: 3000,
  bytes: 2_000_000,
  bodyBytes: 2_100_000,
  iconBytes: 64 * 1024,
  text: 2000,
  shortText: 120,
  key: 300,
  says: 1000,
  sayText: 300,
  sayShow: 200
});
const FEELS = new Set(['', ...V5_SAY_FEELS]);
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const length = value => Array.from(value).length;

const invalid = (message = '체험 기록을 확인해 주세요.') => new ApiError(400, 'invalid_keep', message);
const tooLarge = () => new ApiError(413, 'keep_too_large', '체험 기록이 너무 커요.');
const unavailable = () => new ApiError(503, 'v5_keep_unavailable', '아직 체험 기록을 저장할 수 없어요.');
const conflict = (rev, data) => new ApiError(409, 'keep_conflict', '다른 기기에서 먼저 바꿨어요.', { rev, data });
const authRequired = () => new ApiError(401, 'auth_required', '로그인이 필요해요.');

function checkText(value, max, { required = false, allowEmpty = true } = {}) {
  if (value === undefined || value === null) {
    if (required) throw invalid();
    return;
  }
  if (typeof value !== 'string' || length(value) > max || CONTROL.test(value)) throw invalid();
  if (!allowEmpty && !value) throw invalid();
}

function checkNumber(value, { min = 0, max = Number.MAX_SAFE_INTEGER, integer = false, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw invalid();
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw invalid();
}

function checkKey(key, max, { newline = false, digits = false } = {}) {
  if (typeof key !== 'string' || !key || length(key) > max || CONTROL.test(key) || FORBIDDEN_KEYS.has(key)) throw invalid();
  if (digits) {
    if (!/^\d{1,16}$/.test(key)) throw invalid();
    return;
  }
  if (newline) {
    const parts = key.split('\n');
    if (parts.length !== 2 || !parts[0] || !parts[1]) throw invalid();
  } else if (key.includes('\n')) throw invalid();
}

function checkKeys(value, allowed) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw invalid();
}

function checkImage(value) {
  if (value === undefined || value === null || value === '') return;
  if (typeof value !== 'string' || value.length > 200_000) throw invalid();
  const decoded = (kind, payload, isBase64 = true) => {
    if (isBase64) {
      if (!/^[A-Za-z0-9+/]+=*$/.test(payload)) throw invalid();
      const bytes = Buffer.from(payload, 'base64');
      if (bytes.length > V5_KEEP_LIMITS.iconBytes) throw invalid();
      if (kind === 'png' && !(bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a)) throw invalid();
      if ((kind === 'jpeg' || kind === 'jpg') && !(bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) throw invalid();
      if (kind === 'webp' && !(bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP')) throw invalid();
      return kind === 'svg+xml' ? bytes.toString('utf8') : null;
    }
    let text;
    try { text = decodeURIComponent(payload); } catch { throw invalid(); }
    if (Buffer.byteLength(text, 'utf8') > V5_KEEP_LIMITS.iconBytes) throw invalid();
    return text;
  };
  let m = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,(.*)$/s.exec(value);
  if (m) {
    const text = decoded(m[1], m[2]);
    if (m[1] === 'svg+xml') checkSvgText(text);
    return;
  }
  m = /^data:image\/svg\+xml(?:;charset=[^,]+)?,(.*)$/s.exec(value);
  if (!m) throw invalid();
  checkSvgText(decoded('svg+xml', m[1], false));
}

function checkSvgText(text) {
  const lower = String(text || '').trim().toLowerCase();
  if (!lower.startsWith('<svg') && !lower.startsWith('<?xml') && !lower.startsWith('<!doctype svg')) throw invalid();
  if (!lower.includes('<svg') || /<script\b|on[a-z]+\s*=/.test(lower)) throw invalid();
}

function checkColumn(column, value) {
  if (!isPlainObject(value)) throw invalid();
  const entries = Object.entries(value);
  if (entries.length > (column === 'says' ? V5_KEEP_LIMITS.says : V5_KEEP_LIMITS.entries)) throw invalid();
  for (const [key, row] of entries) {
    if (FORBIDDEN_KEYS.has(key)) throw invalid();
    if (!isPlainObject(row)) throw invalid();
    if (column === 'stubs') {
      checkKey(key, V5_KEEP_LIMITS.key);
      checkKeys(row, ['at', 'last', 'n', 'm']);
      checkNumber(row.at, { required: true });
      checkNumber(row.last);
      checkNumber(row.n, { required: true, integer: true });
      checkNumber(row.m, { required: true, integer: true, min: 1, max: 4 });
    } else if (column === 'moments') {
      checkKey(key, 16, { digits: true });
      checkKeys(row, ['at', 'id', 'start', 'hit', 'end', 'feel', 'memo', 'line', 'seat', 'songAt']);
      checkNumber(row.at, { required: true });
      checkText(row.id, 200, { required: true, allowEmpty: false });
      checkNumber(row.start); checkNumber(row.hit); checkNumber(row.end); checkNumber(row.songAt, { max: 1e8 });
      checkText(row.feel, 40);
      checkText(row.memo, V5_KEEP_LIMITS.text);
      checkText(row.line, V5_KEEP_LIMITS.text);
      checkText(row.seat, V5_KEEP_LIMITS.shortText);
    } else if (column === 'seats') {
      checkKey(key, V5_KEEP_LIMITS.key, { newline: true });
      checkKeys(row, ['v', 'name']);
      checkText(row.v, 64, { required: true, allowEmpty: false });
      checkText(row.name, V5_KEEP_LIMITS.shortText);
    } else if (column === 'chars') {
      checkKey(key, 64);
      checkKeys(row, ['id', 'name', 'look', 'icon', 'v']);
      checkText(row.id, 64);
      checkText(row.name, 40);
      if (row.look !== undefined) {
        if (!isPlainObject(row.look) || Object.keys(row.look).length > 30) throw invalid();
        for (const part of Object.values(row.look)) checkText(part, 40);
      }
      checkImage(row.icon);
      if (row.v !== undefined) checkNumber(row.v, { min: 0, max: 10, integer: true });
    } else if (column === 'dances') {
      checkKey(key, 16, { digits: true });
      checkKeys(row, ['at', 'name', 'yt', 'dev']);
      checkNumber(row.at, { required: true });
      checkText(row.name, 100);
      checkText(row.yt, 500);
      checkText(row.dev, 40);
    } else if (column === 'says') {
      checkKey(key, V5_KEEP_LIMITS.sayShow);
      checkKeys(row, ['at', 'text', 'feel']);
      checkNumber(row.at, { required: true });
      checkText(row.text, V5_KEEP_LIMITS.sayText, { required: true });
      if (!FEELS.has(row.feel) || (!row.text.trim() && !row.feel)) throw invalid();
    } else if (column === 'hearts') {
      checkKey(key, V5_KEEP_LIMITS.key);
      checkKeys(row, ['at']);
      checkNumber(row.at, { required: true });
    } else if (column === 'taste') {
      checkKey(key, 1);
      if (key !== 'v') throw invalid();
      checkKeys(row, ['on', 'off']);
      for (const side of ['on', 'off']) {
        if (row[side] === undefined) continue;
        if (!Array.isArray(row[side]) || row[side].length > V5_KEEP_LIMITS.entries) throw invalid();
        for (const item of row[side]) checkText(item, 120, { required: true, allowEmpty: false });
      }
    }
  }
}

// 받는 내용을 검사해 그대로 돌려준다(값을 고쳐 쓰지 않는다).
export function checkKeepData(value) {
  if (!isPlainObject(value)) throw invalid();
  for (const key of Object.keys(value)) if (!V5_KEEP_COLUMNS.includes(key)) throw invalid('모르는 칸은 받지 않아요.');
  let bytes;
  try { bytes = Buffer.byteLength(JSON.stringify(value), 'utf8'); } catch { throw invalid(); }
  if (bytes > V5_KEEP_LIMITS.bytes) throw tooLarge();
  for (const column of V5_KEEP_COLUMNS) if (has(value, column)) checkColumn(column, value[column]);
  return value;
}

export function createV5KeepService({ repo, productId, now = () => Date.now() } = {}) {
  if (!repo || typeof repo.read !== 'function' || typeof repo.save !== 'function') throw new Error('v5 keep repo is required');
  return {
    async read({ subjectId }) {
      if (!subjectId) throw authRequired();
      const got = await repo.read({ productId, subjectId });
      if (got.missing) throw unavailable();
      return { data: isPlainObject(got.data) ? got.data : {}, rev: Number(got.rev) || 0 };
    },
    async save({ subjectId, body }) {
      if (!subjectId) throw authRequired();
      if (!isPlainObject(body)) throw invalid();
      checkKeys(body, ['data', 'rev']);
      if (typeof body.rev !== 'number' || !Number.isInteger(body.rev) || body.rev < 0) throw invalid('판 번호를 확인해 주세요.');
      let data = checkKeepData(body.data);
      const absent = ['says', 'hearts'].filter((column) => !has(data, column));
      if (absent.length) {
        const held = await repo.read({ productId, subjectId });
        if (held.missing) throw unavailable();
        const kept = Number(held.rev) === body.rev ? absent.filter((column) => isPlainObject(held.data?.[column])) : [];
        if (kept.length) {
          data = { ...data, ...Object.fromEntries(kept.map((column) => [column, held.data[column]])) };
          if (Buffer.byteLength(JSON.stringify(data), 'utf8') > V5_KEEP_LIMITS.bytes) throw tooLarge();
        }
      }
      const got = await repo.save({ productId, subjectId, expectedRev: body.rev, data });
      if (got.missing) throw unavailable();
      if (got.conflict) throw conflict(Number(got.rev) || 0, isPlainObject(got.data) ? got.data : {});
      return { data: isPlainObject(got.data) ? got.data : data, rev: Number(got.rev) || 0 };
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > V5_KEEP_LIMITS.bodyBytes) throw tooLarge();
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/keep 만 맡는다. 읽기(GET)·바꾸기(PUT) 모두 로그인한 주인만.
export function createV5KeepHandler({ authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false }) {
  async function principal(request) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function' ? allowedOrigins(origin) === true : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  async function handle(request) {
    if (String(request?.path || '').split('?')[0] !== '/api/v5/keep') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    const method = String(request?.method || 'GET').toUpperCase();
    const limit = name => ({ productId, scope: name, clientIp: trustedClientIp(request, clientIpTrusted), ...REQUEST_RATE_LIMITS[name] });
    if (method === 'GET') {
      const who = await principal(request);
      await rateRequest(rateLimiter, { ...limit('v5KeepRead'), subjectId: who.subjectId });
      return { status: 200, body: await service.read({ subjectId: who.subjectId }), headers: NO_STORE };
    }
    if (method !== 'PUT') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    const who = await principal(request);
    requireOrigin(request);
    await rateRequest(rateLimiter, { ...limit('v5KeepWrite'), subjectId: who.subjectId });
    return { status: 200, body: await service.save({ subjectId: who.subjectId, body: jsonBody(request) }), headers: NO_STORE };
  }
  return async (request) => {
    try { return await handle(request); }
    catch (caught) {
      const error = firstSaveError(caught);
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-keep] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
