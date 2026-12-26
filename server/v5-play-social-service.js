// #3000 묶음 E: 러브트리 5(/v5/) 놀이 수와 2인 방의 서버 규칙·핸들러.
// · 놀이 수(lovetree_v5_play_counts): 같은 로그인 사람·같은 놀이·같은 날(UTC) 한 번만 센다(PK).
//   쓰기는 로그인+Origin+한도, 읽기는 공개(합계·오늘 수만, 계정 키 없음).
// · 2인 방(lovetree_v5_rooms): 서버가 24자 이상 난수 방 코드를 만든다. 로그인한 두 사람만, 차단한 사이는 거절.
//   하루(24시간) 만료, 호스트당 활성 방 5개 상한, 차례는 rev 가 같을 때만 바뀐다. 방의 순간에는 메모를 넣지 않는다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { V5_SOLO_GAMES } from './v5-play-service.js';
import { V5_PLAY_PACKS, packOf } from './v5-play-packs.js';

export const V5_PLAY_COUNTS_TABLE = 'lovetree_v5_play_counts';
export const V5_ROOMS_TABLE = 'lovetree_v5_rooms';
export const V5_COUNT_GAMES = Object.freeze([...V5_SOLO_GAMES, 'duo', 'duel', 'talk']);
export const V5_ROOM_GAMES = Object.freeze(['duo', 'duel', 'talk']);
export const V5_PLAY_COUNT_LIMITS = Object.freeze({ bodyBytes: 4096, shareChars: 64 });
export const V5_ROOM_LIMITS = Object.freeze({
  keyBytes: 18, keyLength: 24, ttlMs: 24 * 60 * 60 * 1000, pruneAfterMs: 7 * 24 * 60 * 60 * 1000,
  maxActivePerHost: 5, maxTurns: 6, bodyBytes: 32 * 1024, label: 20, note: 160, title: 64,
  shape: 8, people: 6, peopleChars: 24, itemBytes: 6000, dataBytes: 32 * 1024
});

export const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;
const ROOM_KEY = /^[A-Za-z0-9_-]{24,64}$/;
const ITEM_ID = /^[A-Za-z0-9_-]{1,64}$/;
const KEY_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const byteLength = value => Buffer.byteLength(JSON.stringify(value), 'utf8');
const utcDay = date => date.toISOString().slice(0, 10);

function tidy(value, most) {
  if (typeof value !== 'string') return '';
  const kept = Array.from(value).filter(ch => ch === '\u200d' || !UNPRINTABLE.test(ch)).join('').trim();
  return Array.from(kept).slice(0, most).join('');
}

// ---------- 놀이 수 ----------
const invalidCount = () => new ApiError(400, 'invalid_play_count', '놀이 수 기록을 확인해 주세요.');
const countUnavailable = () => new ApiError(503, 'v5_play_counts_unavailable', '놀이 수를 잠시 셀 수 없어요.');

export function cleanPlayCountInput(body) {
  if (!isPlainObject(body)) throw invalidCount();
  for (const key of Object.keys(body)) if (key !== 'game' && key !== 'shareId') throw invalidCount();
  if (typeof body.game !== 'string' || !(V5_COUNT_GAMES.includes(body.game) || packOf(body.game))) throw invalidCount();
  let shareId = '';
  if (body.shareId !== undefined && body.shareId !== null && body.shareId !== '') {
    if (typeof body.shareId !== 'string' || !SHARE_ID.test(body.shareId)) throw invalidCount();
    shareId = body.shareId;
  }
  return { game: body.game, shareId };
}

// ---------- 놀이의 편(#3180): 해 본 사람 수와 다른 사람들의 결과 ----------
// 한 사람은 편마다 한 번만 센다. 시험 계정 · AI 고객 · 역할을 읽지 못한 계정은 뺀다(공개 놀이 목록과 같은 규칙).
// 다섯 사람이 안 되면 수도 결과도 내보내지 않는다. 계정 키는 이 파일 밖으로 나가지 않는다.
export const V5_PACK_ENOUGH = 5;
const PACK_CACHE_MS = 60_000;
const HIDDEN_ROLES = ['tester', 'ai_customer', 'unknown'];
const whole = (value, below) => Number.isInteger(value) && value >= 0 && value < below;

// 저장된 판 한 줄 → 결과 하나. 웃참은 웃은 장면(-1 은 끝까지), 월드컵은 우승한 장면, 퀴즈는 다 맞혔는지(1·0). 읽을 수 없으면 null.
export function packOutcome(pack, row) {
  const kept = Array.isArray(row?.rows) ? row.rows : [];
  if (pack.game === 'laugh') {
    if (row.big === null || row.big === undefined) return -1;
    return whole(kept[row.big], pack.rows) ? kept[row.big] : null;
  }
  if (pack.game === 'cup') return whole(kept[0], pack.rows) ? kept[0] : null;
  if (pack.game === 'v') {
    const answers = (Array.isArray(row?.turns) ? row.turns : []).filter(turn => typeof turn?.correct === 'boolean');
    return answers.length ? Number(answers.every(turn => turn.correct)) : null;
  }
  return null;
}

export function createV5PlayCountService({ repo, productId, now = () => new Date(), playRepo = null, admin = null }) {
  const cache = new Map();
  async function cached(key, make) {
    const at = now().getTime(), had = cache.get(key);
    if (had && at - had.at < PACK_CACHE_MS && at >= had.at) return had.value;
    const value = make();
    cache.set(key, { at, value });
    try { return await value; } catch (error) { if (cache.get(key)?.value === value) cache.delete(key); throw error; }
  }
  async function shownSubjects(ids) {
    const all = [...new Set(ids)];
    if (!admin) return new Set(all);
    const shown = new Set();
    for (let i = 0; i < all.length; i += 500) {
      const part = all.slice(i, i + 500);
      let roles = new Map();
      if (typeof admin.rolesFor === 'function') roles = await admin.rolesFor({ productId, subjectIds: part }, { unknownOnFailure: true });
      else for (const id of part) { try { roles.set(id, await admin.roleFor({ productId, subjectId: id })); } catch { roles.set(id, 'unknown'); } }
      for (const id of part) if (roles.has(id) && !HIDDEN_ROLES.includes(roles.get(id))) shown.add(id);
    }
    return shown;
  }
  return {
    // 편마다 해 본 사람 수(많은 순). 다섯 사람이 넘은 편만.
    async packs() {
      return cached('packs', async () => {
        const rows = (await repo.packPlayers({ productId, packs: Object.keys(V5_PLAY_PACKS) })).filter(row => packOf(row.pack));
        const shown = await shownSubjects(rows.map(row => row.subjectId)), people = new Map();
        for (const row of rows) if (shown.has(row.subjectId)) people.set(row.pack, (people.get(row.pack) || 0) + 1);
        return { packs: [...people].filter(([, n]) => n >= V5_PACK_ENOUGH).map(([pack, n]) => ({ pack, people: n })).sort((a, b) => b.people - a.people || a.pack.localeCompare(b.pack)) };
      });
    },
    // 편 하나의 다른 사람들 결과: 센 사람 수와 웃참의 끝까지 간 수 · 가장 많은 하나 · 퀴즈의 다 맞힌 수만.
    async pack(id) {
      const pack = packOf(id);
      if (!pack) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
      return cached('pack ' + id, async () => {
        const rows = playRepo?.packResults ? await playRepo.packResults({ productId, pack: id }) : [];
        const shown = await shownSubjects(rows.map(row => row.subjectId)), tally = new Map();
        let done = 0;
        for (const row of rows) {
          if (!shown.has(row.subjectId)) continue;
          const outcome = packOutcome(pack, row);
          if (outcome === null) continue;
          done += 1; tally.set(outcome, (tally.get(outcome) || 0) + 1);
        }
        if (done < V5_PACK_ENOUGH) return { pack: id, result: null };
        if (pack.game === 'v') return { pack: id, result: { people: done, all: tally.get(1) || 0 } };
        const best = [...tally].filter(([outcome]) => outcome >= 0).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
        return { pack: id, result: { people: done, ...(pack.game === 'laugh' ? { held: tally.get(-1) || 0 } : {}), ...(best ? { top: { row: best[0], people: best[1] } } : {}) } };
      });
    },
    // 같은 사람이 같은 놀이를 같은 날(UTC) 여러 번 보내도 표에는 한 줄만 남는다.
    async record({ subjectId, body }) {
      const input = cleanPlayCountInput(body);
      const day = utcDay(now());
      const saved = await repo.record({ productId, gameId: input.game, subjectId, day, shareId: input.shareId });
      if (saved.missing) throw countUnavailable();
      return { counted: saved.created === true, duplicate: saved.duplicate === true, game: input.game };
    },
    // 공개 수치: 놀이별 전체·오늘 수만. 계정 키·공유 번호는 내보내지 않는다.
    async list({ game = null }) {
      let wanted = null;
      if (game !== undefined && game !== null && game !== '') {
        if (typeof game !== 'string' || !V5_COUNT_GAMES.includes(game)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
        wanted = game;
      }
      const day = utcDay(now());
      // 편은 다섯 사람 규칙이 있는 packs() 로만 내보낸다.
      const games = (await repo.counts({ productId, gameId: wanted, day })).filter(row => !packOf(row.game));
      return { games, today: day };
    }
  };
}

// ---------- 2인 방 ----------
const invalidRoom = (message = '방 요청을 확인해 주세요.') => new ApiError(400, 'invalid_room', message);
const roomTooLarge = () => new ApiError(413, 'room_too_large', '방에 보내는 값이 너무 커요.');
const roomUnavailable = () => new ApiError(503, 'v5_rooms_unavailable', '방을 잠시 열 수 없어요.');
const roomNotFound = () => new ApiError(404, 'room_not_found', '방을 찾을 수 없어요.');
const roomClosed = () => new ApiError(410, 'room_closed', '닫힌 방이에요.');
const roomExpired = () => new ApiError(410, 'room_expired', '방 시간이 끝났어요.');
const roomLimit = () => new ApiError(409, 'room_limit', '만들 수 있는 방 수를 넘었어요.');
const roomBlocked = () => new ApiError(403, 'room_blocked', '차단한 사이는 같은 방에 들어갈 수 없어요.');
const roomFull = () => new ApiError(403, 'room_full', '이미 두 사람이 있는 방이에요.');
const roomForbidden = () => new ApiError(403, 'room_forbidden', '방 참가자만 할 수 있어요.');
const roomDone = () => new ApiError(409, 'room_done', '이미 끝난 방이에요.');
const roomStale = () => new ApiError(409, 'room_stale', '차례가 바뀌었어요. 다시 불러와 주세요.');
const notYourTurn = () => new ApiError(409, 'room_not_your_turn', '지금은 상대 차례예요.');

function cleanKey(value) {
  if (typeof value !== 'string' || !ROOM_KEY.test(value)) throw invalidRoom('방 번호를 확인해 주세요.');
  return value;
}

function cleanTurnItem(raw, { nowMs, used }) {
  if (!isPlainObject(raw)) throw invalidRoom();
  if (typeof raw.id !== 'string' || !ITEM_ID.test(raw.id)) throw invalidRoom();
  const start = raw.start, hit = raw.hit, end = raw.end;
  for (const value of [start, hit, end]) if (typeof value !== 'number' || !Number.isFinite(value)) throw invalidRoom();
  const whole = raw.whole === true, out = raw.out === true;
  if (!(start >= 0 && start <= hit) || end > 360000 || !(hit < end || (whole && start === hit && end === 0))) throw invalidRoom();
  let momentKey = typeof raw.momentKey === 'string' && KEY_SHAPE.test(raw.momentKey) ? raw.momentKey : '';
  while (!momentKey || used.has(momentKey)) momentKey = randomBytes(8).toString('base64url');
  used.add(momentKey);
  const item = {
    momentKey, id: raw.id,
    start: Math.round(start * 100) / 100, hit: Math.round(hit * 100) / 100, end: Math.round(end * 100) / 100,
    whole, out,
    note: tidy(raw.note, V5_ROOM_LIMITS.note),
    videoTitle: tidy(raw.videoTitle, V5_ROOM_LIMITS.title),
    shape: tidy(raw.shape, V5_ROOM_LIMITS.shape),
    vertical: raw.vertical === true
  };
  // 원본 clean_moment 는 memo·ticks 까지 저장했다 — 여기서는 넣지 않는다(상대에게 메모가 가지 않게).
  if (Array.isArray(raw.people)) {
    const people = raw.people.filter(person => typeof person === 'string')
      .map(person => tidy(person, V5_ROOM_LIMITS.peopleChars)).filter(Boolean).slice(0, V5_ROOM_LIMITS.people);
    if (people.length) item.people = people;
  }
  if (Number.isInteger(raw.year) && raw.year >= 1900 && raw.year <= 2100) item.year = raw.year;
  item.at = Number.isSafeInteger(raw.at) && raw.at > 1500000000000 && raw.at <= nowMs ? raw.at : nowMs;
  if (byteLength(item) > V5_ROOM_LIMITS.itemBytes) throw roomTooLarge();
  return item;
}

function cleanTurn(raw, { nowMs, used, rev }) {
  if (!isPlainObject(raw)) throw invalidRoom();
  for (const key of Object.keys(raw)) if (!['item', 'label', 'end'].includes(key)) throw invalidRoom();
  const label = tidy(raw.label, V5_ROOM_LIMITS.label);
  if (raw.item !== undefined && raw.item !== null) {
    const item = cleanTurnItem(raw.item, { nowMs, used });
    return { entry: { item, label }, end: raw.end === true };
  }
  if (raw.end !== true || rev < 1) throw invalidRoom();
  return { entry: { label, end: true }, end: true };
}

function roomView(room, role) {
  return {
    key: room.roomKey,
    game: room.game,
    role,
    rev: room.turn,
    paired: !!room.guestSubjectId,
    done: room.data.done === true,
    turns: clone(room.data.turns || []),
    bye: Array.isArray(room.data.bye) ? room.data.bye.filter(x => x === 0 || x === 1) : [],
    expiresAt: room.expiresAt
  };
}

function actionOf(body) {
  if (!isPlainObject(body)) throw invalidRoom();
  for (const key of Object.keys(body)) {
    if (!['action', 'key', 'game', 'rev', 'turn', 'leave', 'bye'].includes(key)) throw invalidRoom('허용되지 않은 값이에요.');
  }
  if (body.bye !== undefined && typeof body.bye !== 'boolean') throw invalidRoom();
  if (body.action !== undefined) {
    if (typeof body.action !== 'string' || !['create', 'join', 'state', 'turn', 'leave'].includes(body.action)) throw invalidRoom();
    return body.action;
  }
  if (body.leave !== undefined) {
    if (body.leave !== true) throw invalidRoom();
    return 'leave';
  }
  if (body.turn !== undefined) return 'turn';
  if (body.key !== undefined && body.key !== '') return 'join';
  return 'create';
}

export function createV5RoomService({
  repo, communityRepo = null, productId, now = () => new Date(),
  makeKey = () => randomBytes(V5_ROOM_LIMITS.keyBytes).toString('base64url')
}) {
  async function blockedBetween(first, second) {
    if (!communityRepo || typeof communityRepo.isBlocked !== 'function') return false;
    return await communityRepo.isBlocked({ productId, blockerSubjectId: first, blockedSubjectId: second }) === true;
  }
  async function loaded(key) {
    const found = await repo.get({ productId, roomKey: key });
    if (found.missing) throw roomUnavailable();
    if (!found.room) throw roomNotFound();
    return found.room;
  }
  function checkLive(room, atMs) {
    if (room.closedAt) throw roomClosed();
    if (Date.parse(room.expiresAt) <= atMs) throw roomExpired();
  }
  function roleOf(room, subjectId) {
    if (subjectId === room.hostSubjectId) return 0;
    if (room.guestSubjectId && subjectId === room.guestSubjectId) return 1;
    return -1;
  }

  return {
    async act({ subjectId, body }) {
      const action = actionOf(body);
      const atDate = now();
      const atMs = atDate.getTime();
      const at = atDate.toISOString();

      if (action === 'create') {
        if (typeof body.game !== 'string' || !V5_ROOM_GAMES.includes(body.game)) throw invalidRoom('놀이를 확인해 주세요.');
        if (body.key !== undefined && body.key !== '') throw invalidRoom();
        const counted = await repo.countActiveHosted({ productId, hostSubjectId: subjectId, at });
        if (counted.missing) throw roomUnavailable();
        if (counted.count >= V5_ROOM_LIMITS.maxActivePerHost) throw roomLimit();
        const expiresAt = new Date(atMs + V5_ROOM_LIMITS.ttlMs).toISOString();
        let room = null;
        for (let attempt = 0; attempt < 3 && !room; attempt += 1) {
          const roomKey = String(makeKey());
          if (!ROOM_KEY.test(roomKey)) throw roomUnavailable();
          const saved = await repo.create({
            productId, roomKey, gameId: body.game, hostSubjectId: subjectId,
            data: { turns: [], done: false, bye: [] }, at, expiresAt
          });
          if (saved.missing) throw roomUnavailable();
          room = saved.room;
        }
        if (!room) throw roomUnavailable();
        return { room: roomView(room, 0) };
      }

      const key = cleanKey(body.key);

      if (action === 'leave') {
        const room = await loaded(key);
        checkLive(room, atMs);
        const role = roleOf(room, subjectId);
        if (role < 0) throw roomForbidden();
        const closed = await repo.close({ productId, roomKey: key, at });
        if (closed.missing) throw roomUnavailable();
        if (!closed.room) {
          const again = await loaded(key);
          if (again.closedAt) throw roomClosed();
          throw roomUnavailable();
        }
        return { left: true, key };
      }

      if (action === 'join' || action === 'state') {
        let room = await loaded(key);
        checkLive(room, atMs);
        let role = roleOf(room, subjectId);
        if (role < 0) {
          // 차단한 사이는 빈 자리도 못 들어간다(양방향 차단 판정).
          if (await blockedBetween(room.hostSubjectId, subjectId)) throw roomBlocked();
          if (room.guestSubjectId) throw roomFull();
          const joined = await repo.joinGuest({ productId, roomKey: key, guestSubjectId: subjectId, at });
          if (joined.missing) throw roomUnavailable();
          if (joined.room) {
            room = joined.room;
            role = 1;
          } else {
            room = await loaded(key);
            checkLive(room, atMs);
            role = roleOf(room, subjectId);
            if (role < 0) throw roomFull();
          }
        }
        if (role === 1 && await blockedBetween(room.hostSubjectId, subjectId)) throw roomBlocked();
        // 11판: 먼저 나간 사람을 적어 두고, 그 사람이 다시 들어오면 지운다(부드러운 한 줄 알림용).
        const was = Array.isArray(room.data.bye) ? room.data.bye : [], bye = was.filter(x => x !== role);
        if (body.bye === true && role >= 0 && !bye.includes(role)) bye.push(role);
        if (bye.length !== was.length || bye.some((x, i) => x !== was[i])) {
          const data = { ...clone(room.data), bye };
          if (typeof repo.updateData === 'function') {
            const saved = await repo.updateData({ productId, roomKey: key, data, at });
            if (saved?.missing) throw roomUnavailable();
            if (saved?.room) room = saved.room;
          }
        }
        return { room: roomView(room, role) };
      }

      // turn
      const room = await loaded(key);
      checkLive(room, atMs);
      const role = roleOf(room, subjectId);
      if (role < 0) throw roomForbidden();
      if (room.guestSubjectId && await blockedBetween(room.hostSubjectId, room.guestSubjectId)) throw roomBlocked();
      if (!Number.isInteger(body.rev) || body.rev < 0 || body.rev !== room.turn) throw roomStale();
      if (room.data.done) throw roomDone();
      if (room.turn >= V5_ROOM_LIMITS.maxTurns) throw roomDone();
      if (room.turn % 2 !== role) throw notYourTurn();
      const turns = clone(room.data.turns || []);
      const used = new Set(turns.map(turn => turn?.item?.momentKey).filter(Boolean));
      const cleaned = cleanTurn(body.turn, { nowMs: atMs, used, rev: room.turn });
      turns.push(cleaned.entry);
      if (turns.length > V5_ROOM_LIMITS.maxTurns) throw invalidRoom();
      const nextTurn = room.turn + 1;
      const data = { turns, done: cleaned.end || nextTurn >= V5_ROOM_LIMITS.maxTurns, bye: (Array.isArray(room.data.bye) ? room.data.bye : []).filter(x => x !== role) };
      if (byteLength(data) > V5_ROOM_LIMITS.dataBytes) throw roomTooLarge();
      const updated = await repo.updateTurn({ productId, roomKey: key, rev: room.turn, nextTurn, data, at });
      if (updated.missing) throw roomUnavailable();
      if (!updated.room) {
        const again = await loaded(key);
        checkLive(again, atMs);
        throw roomStale();
      }
      return { room: roomView(updated.room, role) };
    },
    // #3034 4): 로그인 전에 방 상태만 본다 — 방 내용은 내리지 않고 open·full·closed·expired 만 알린다.
    async peek({ key: rawKey }) {
      const key = cleanKey(rawKey);
      const room = await loaded(key);
      const atMs = now().getTime();
      let state = 'open';
      if (room.closedAt) state = 'closed';
      else if (Date.parse(room.expiresAt) <= atMs) state = 'expired';
      else if (room.guestSubjectId) state = 'full';
      return { room: { state } };
    },
    // 7일 넘게 만료된 방 정리(15분 타이머가 부른다).
    async prune() {
      return repo.pruneExpired({ before: new Date(now().getTime() - V5_ROOM_LIMITS.pruneAfterMs).toISOString() });
    }
  };
}

// ---------- 핸들러 공통 ----------
export function jsonBody(request, maxBytes, tooLarge) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw tooLarge();
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

function principalReader(authenticate, productId) {
  return async function principal(request, required = true) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (!required && error instanceof ApiError && error.status === 401) return null;
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  };
}

export function originGuard(allowedOrigins) {
  return function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function'
      ? allowedOrigins(origin) === true
      : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  };
}

export function errorResponse(error, request, label) {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      body: { error: { code: error.code, message: error.message, ...(error.details || {}) } },
      headers: retryAfterHeaders(NO_STORE, error)
    };
  }
  console.error(`[${label}] request failed`, { path: request?.path, method: request?.method });
  return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
}

// /api/v5/play-counts 만 맡는 핸들러.
export function createV5PlayCountHandler({
  authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false
}) {
  const principal = principalReader(authenticate, productId);
  const requireOrigin = originGuard(allowedOrigins);
  const ipOf = request => trustedClientIp(request, clientIpTrusted);

  async function handle(request) {
    const path = String(request?.path || '');
    if (path !== '/api/v5/play-counts') return null;
    const method = String(request?.method || 'GET').toUpperCase();
    if (method === 'GET') {
      const who = await principal(request, false);
      await rateRequest(rateLimiter, {
        productId, scope: 'v5CountRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CountRead
      });
      const query = request?.query, pack = query?.get?.('pack');
      const out = pack ? await service.pack(pack) : query?.get?.('packs') === '1' ? await service.packs() : await service.list({ game: query?.get?.('game') ?? null });
      return { status: 200, body: out, headers: NO_STORE };
    }
    if (method === 'POST') {
      const who = await principal(request);
      requireOrigin(request);
      await rateRequest(rateLimiter, {
        productId, scope: 'v5CountWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CountWrite
      });
      const body = jsonBody(request, V5_PLAY_COUNT_LIMITS.bodyBytes, () => new ApiError(413, 'play_count_too_large', '보내는 값이 너무 커요.'));
      const out = await service.record({ subjectId: who.subjectId, body });
      return { status: out.counted ? 201 : 200, body: out, headers: NO_STORE };
    }
    throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) { return errorResponse(error, request, 'lovetree-v5-play-count'); }
  };
}

// /api/v5/rooms 만 맡는 핸들러.
export function createV5RoomHandler({
  authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false
}) {
  const principal = principalReader(authenticate, productId);
  const requireOrigin = originGuard(allowedOrigins);
  const ipOf = request => trustedClientIp(request, clientIpTrusted);

  async function handle(request) {
    const path = String(request?.path || '');
    if (path !== '/api/v5/rooms') return null;
    const method = String(request?.method || 'GET').toUpperCase();
    // #3034 4): 방 상태 보기(GET ?key=)는 로그인 전에도 된다 — 방 내용 없이 찼는지만.
    if (method === 'GET') {
      await rateRequest(rateLimiter, {
        productId, scope: 'v5RoomPeek', clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5RoomPeek
      });
      const out = await service.peek({ key: request?.query?.get?.('key') ?? '' });
      return { status: 200, body: out, headers: NO_STORE };
    }
    if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    const who = await principal(request);
    requireOrigin(request);
    await rateRequest(rateLimiter, {
      productId, scope: 'v5Room', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5Room
    });
    const body = jsonBody(request, V5_ROOM_LIMITS.bodyBytes, roomTooLarge);
    const out = await service.act({ subjectId: who.subjectId, body });
    return { status: 200, body: out, headers: NO_STORE };
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) { return errorResponse(error, request, 'lovetree-v5-room'); }
  };
}
