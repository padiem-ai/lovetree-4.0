// #3000 묶음 F: 러브트리 5(/v5/) 축하 모양 공유 상태(표 lovetree_v5_share_state)의 규칙과 핸들러.
// · 4.x 공유 행(lovetree_shares) 하나에 붙는다. 쓰기는 그 공유의 주인(공유 행 subject_id)이면서
//   자기 워크스페이스에 그 트리가 있을 때만. 공유가 취소됐으면 409.
// · 공개 읽기는 4.x 공개 규칙 그대로: 비공개(403)·숨김/제재/없는 공유(404)·취소(410)·차단(403)·탈퇴/지운 트리(404).
// · 값: form(heart/star/tree)·n·days(축하), template·skin·play·bare·playData·at·room·looks.
//   보드 글·실 까닭·접기/핀/까닭 같은 메모성 looks 는 트리의 메모를 공개했을 때만 남긴다. 그 밖에는 지운 사본만 저장하고 내보낸다.
// · #3192: memo:true 로 저장하면 그 링크에만 메모를 담는 열쇠(memoKey)를 만든다. 주인만 켤 수 있고, 열쇠는 주인에게만 돌려준다.
//   메모는 전용 값 읽기(/api/v5/tree-extras)가 열쇠를 가진 사람에게만 준다. 공유를 거두면 그 길이 먼저 410 으로 막힌다.
// · 표가 아직 없는 구간에는 읽기는 404, 쓰기는 503으로 알린다.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { ApiError } from './errors.js';
import { readStoredDocument } from './workspace-service.js';
import { loadPublicShare } from './public-share-access.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';

export const V5_SHARE_STATE_TABLE = 'lovetree_v5_share_state';
export const V5_SHARE_STATE_FORMS = Object.freeze(['', 'heart', 'star', 'tree']);
export const V5_SHARE_STATE_LIMITS = Object.freeze({
  playDataBytes: 20000, looksBytes: 120000, stateBytes: 120000, bodyBytes: 180 * 1024,
  nMax: 1000, daysMax: 99999
});
const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;
const TEMPLATE = /^([a-z0-9_-]{1,20})?$/;
const STAY_KEY = /^([A-Za-z0-9_-]{1,80})?$/;
const ROOM_KEY = /^([A-Za-z0-9_-]{11,64})?$/;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const KEYS = ['form', 'n', 'days', 'template', 'skin', 'play', 'bare', 'playData', 'at', 'room', 'looks'];

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const byteLength = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

const invalidState = (message = '공유 상태를 확인해 주세요.') => new ApiError(400, 'invalid_share_state', message);
const stateTooLarge = () => new ApiError(413, 'share_state_too_large', '공유 상태가 너무 커요.');
const unavailable = () => new ApiError(503, 'v5_share_state_unavailable', '공유 상태를 잠시 저장할 수 없어요.');

function rejectUnsafe(value, depth = 0) {
  if (depth > 8) throw invalidState();
  if (Array.isArray(value)) {
    if (value.length > 2000) throw invalidState();
    for (const item of value) rejectUnsafe(item, depth + 1);
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw invalidState();
      rejectUnsafe(item, depth + 1);
    }
    return;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  throw invalidState();
}

function withoutDayNotes(looks) {
  if (!isPlainObject(looks)) return {};
  const out = clone(looks);
  delete out.dayNotes;
  return out;
}

function bareLooks(looks) {
  if (!isPlainObject(looks)) return {};
  const out = withoutDayNotes(looks);
  delete out.fold; delete out.pins; delete out.whys; delete out.mv;
  if (isPlainObject(out.board)) {
    const board = { ...out.board, words: [] };
    if (Array.isArray(board.ties)) board.ties = board.ties.filter(isPlainObject).map(tie => ({ ...tie, why: '' }));
    out.board = board;
  }
  return out;
}

function publicState(row, memoOpen) {
  if (!row) return row;
  return { ...row, looks: memoOpen ? withoutDayNotes(row.looks) : bareLooks(row.looks) };
}

const MEMO_KEY = /^[A-Za-z0-9_-]{32,64}$/;
// 이 링크에 메모를 담았고 받은 열쇠가 맞는가.
export async function holdsMemoKey(repo, { productId, shareId, memoKey }) {
  if (typeof memoKey !== 'string' || !MEMO_KEY.test(memoKey) || typeof repo?.get !== 'function') return false;
  const kept = (await repo.get({ productId, shareId }))?.memoKey || '';
  const a = Buffer.from(memoKey), b = Buffer.from(kept);
  return a.length === b.length && timingSafeEqual(a, b);
}

function videoState(row) {
  if (!row) return row;
  return { ...row, bare: true, looks: bareLooks(row.looks) };
}

function cleanState(raw) {
  if (!isPlainObject(raw)) throw invalidState();
  for (const key of Object.keys(raw)) if (!KEYS.includes(key)) throw invalidState();

  let form = '';
  if (raw.form !== undefined) {
    if (typeof raw.form !== 'string' || !V5_SHARE_STATE_FORMS.includes(raw.form)) throw invalidState();
    form = raw.form;
  }
  let n = null, days = null;
  if (form) {
    if (!Number.isInteger(raw.n) || raw.n < 1 || raw.n > V5_SHARE_STATE_LIMITS.nMax) throw invalidState();
    if (!Number.isInteger(raw.days) || raw.days < 1 || raw.days > V5_SHARE_STATE_LIMITS.daysMax) throw invalidState();
    n = raw.n; days = raw.days;
  } else if ((raw.n !== undefined && raw.n !== null) || (raw.days !== undefined && raw.days !== null)) {
    throw invalidState();
  }

  const template = raw.template === undefined ? '' : raw.template;
  const skin = raw.skin === undefined ? '' : raw.skin;
  if (typeof template !== 'string' || !TEMPLATE.test(template)) throw invalidState();
  if (typeof skin !== 'string' || !TEMPLATE.test(skin)) throw invalidState();
  if (raw.play !== undefined && typeof raw.play !== 'boolean') throw invalidState();
  if (raw.bare !== undefined && typeof raw.bare !== 'boolean') throw invalidState();
  const play = raw.play === true, bare = raw.bare === true;

  let playData = {};
  if (raw.playData !== undefined && raw.playData !== null) {
    if (!isPlainObject(raw.playData)) throw invalidState();
    rejectUnsafe(raw.playData);
    if (byteLength(raw.playData) > V5_SHARE_STATE_LIMITS.playDataBytes) throw stateTooLarge();
    playData = clone(raw.playData);
  }

  const at = raw.at === undefined ? '' : raw.at;
  const room = raw.room === undefined ? '' : raw.room;
  if (typeof at !== 'string' || !STAY_KEY.test(at)) throw invalidState();
  if (typeof room !== 'string' || !ROOM_KEY.test(room)) throw invalidState();

  let looks = {};
  if (raw.looks !== undefined && raw.looks !== null) {
    if (!isPlainObject(raw.looks)) throw invalidState();
    rejectUnsafe(raw.looks);
    if (byteLength(raw.looks) > V5_SHARE_STATE_LIMITS.looksBytes) throw stateTooLarge();
    looks = bare ? bareLooks(raw.looks) : withoutDayNotes(raw.looks);
  }
  if (byteLength({ at, room, looks }) > V5_SHARE_STATE_LIMITS.stateBytes) throw stateTooLarge();
  return { form, n, days, template, skin, play, bare, playData, at, room, looks };
}

function storedState(stored) {
  if (!stored) return null;
  try { return readStoredDocument(stored.doc)?.state || null; } catch { return null; }
}

export function createV5ShareStateService({
  repo, workspaceRepo, shareRepo = null, visibilityRepo = null, communityRepo = null, extrasRepo = null, productId,
  makeKey = () => randomBytes(32).toString('base64url')
}) {
  // 트리의 메모를 공개해 두었는가. 읽을 길이 없으면 닫힌 것으로 본다.
  async function memoOpenOf(share) {
    if (typeof extrasRepo?.get !== 'function') return false;
    return (await extrasRepo.get({ productId, subjectId: share.subjectId, treeId: share.treeId }))?.memoOpen === true;
  }
  async function ownShare({ subjectId, shareId }) {
    if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) throw invalidState();
    if (!shareRepo) throw unavailable();
    const share = await shareRepo.load({ productId, shareId });
    if (!share) throw new ApiError(404, 'share_not_found', '공유 주소를 찾을 수 없어요.');
    if (share.subjectId !== subjectId) throw new ApiError(403, 'share_not_owner', '이 공유의 주인만 할 수 있어요.');
    if (share.status !== 'active') throw new ApiError(409, 'share_revoked', '취소된 공유는 바꿀 수 없어요.');
    const stored = workspaceRepo && typeof workspaceRepo.load === 'function'
      ? await workspaceRepo.load({ productId, subjectId }) : null;
    const state = storedState(stored);
    const tree = state && Array.isArray(state.trees) ? state.trees.find(item => item && item.id === share.treeId) : null;
    if (!tree) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
    return share;
  }

  return {
    // 주인 쓰기: 공유의 주인만, 자기 트리가 살아 있을 때만. 보낸 값 전체로 덮어쓴다(만들기·바꾸기 같은 길).
    async write({ subjectId, body }) {
      if (!isPlainObject(body)) throw invalidState();
      for (const key of Object.keys(body)) if (!['shareId', 'state', 'memo'].includes(key)) throw invalidState();
      if (body.memo !== undefined && body.memo !== true) throw invalidState();
      const share = await ownShare({ subjectId, shareId: body.shareId });
      const state = cleanState(body.state);
      const video = share.mode === 'video';
      if (video && body.memo) throw invalidState('영상만 보내는 링크에는 메모를 담을 수 없어요.');
      if (video) state.bare = true;
      const memoOpen = !video && await memoOpenOf(share);
      if (!memoOpen) state.looks = bareLooks(state.looks);
      const saved = await repo.save({ productId, shareId: body.shareId, subjectId, state, ...(body.memo ? { memoKey: makeKey() } : {}) });
      if (saved.missing) throw unavailable();
      const shareState = video ? videoState(saved.state) : publicState(saved.state, memoOpen);
      return { shareState: saved.state.memoKey ? { ...shareState, memoKey: saved.state.memoKey } : shareState };
    },
    // 공개 읽기: 4.x 공개 규칙(비공개·숨김·제재·차단·탈퇴 막힘, 취소 410).
    async readPublic({ shareId, viewerSubjectId = null }) {
      if (!shareRepo) throw unavailable();
      const share = await loadPublicShare(
        { shareRepo, communityRepo, visibilityRepo, productId }, String(shareId || ''), { viewerSubjectId }
      );
      const stored = workspaceRepo && typeof workspaceRepo.load === 'function'
        ? await workspaceRepo.load({ productId, subjectId: share.subjectId }) : null;
      const state = storedState(stored);
      const tree = state && Array.isArray(state.trees) ? state.trees.find(item => item && item.id === share.treeId) : null;
      if (!tree) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      const row = await repo.get({ productId, shareId: share.shareId });
      if (!row) throw new ApiError(404, 'share_state_not_found', '공유 상태를 찾을 수 없어요.');
      const owner = viewerSubjectId === share.subjectId;
      const shareState = share.mode === 'video' ? videoState(row) : publicState(row, await memoOpenOf(share));
      return { owner, shareState: owner && row.memoKey ? { ...shareState, memoKey: row.memoKey } : shareState };
    }
  };
}

function jsonBody(request, maxBytes) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw stateTooLarge();
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/share-state 만 맡는 핸들러.
export function createV5ShareStateHandler({
  authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false
}) {
  async function principal(request, required = true) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (!required && error instanceof ApiError && error.status === 401) return null;
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function'
      ? allowedOrigins(origin) === true
      : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  const ipOf = request => trustedClientIp(request, clientIpTrusted);

  async function handle(request) {
    const path = String(request?.path || '');
    if (path !== '/api/v5/share-state') return null;
    const method = String(request?.method || 'GET').toUpperCase();
    if (method === 'GET') {
      const who = await principal(request, false);
      await rateRequest(rateLimiter, {
        productId, scope: 'v5ShareStateRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ShareStateRead
      });
      const shareId = String(request?.query?.get?.('shareId') ?? '').trim();
      if (!shareId) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
      const out = await service.readPublic({ shareId, viewerSubjectId: who?.subjectId ?? null });
      return { status: 200, body: out, headers: NO_STORE };
    }
    if (method === 'PUT') {
      const who = await principal(request);
      requireOrigin(request);
      await rateRequest(rateLimiter, {
        productId, scope: 'v5ShareStateSave', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5ShareStateSave
      });
      const body = jsonBody(request, V5_SHARE_STATE_LIMITS.bodyBytes);
      const out = await service.write({ subjectId: who.subjectId, body });
      return { status: 200, body: out, headers: NO_STORE };
    }
    throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) {
      if (error instanceof ApiError) {
        return {
          status: error.status,
          body: { error: { code: error.code, message: error.message, ...(error.details || {}) } },
          headers: retryAfterHeaders(NO_STORE, error)
        };
      }
      console.error('[lovetree-v5-share-state] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
