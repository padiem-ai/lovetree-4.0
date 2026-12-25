import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { loadPublicHandles, publicFace } from './public-comment.js';
import { rateRequest, REQUEST_RATE_LIMITS } from './rate-limit.js';
import { safePublicThumbnail } from '../public/v41/public-thumbnail.mjs';
import { isVerticalMoment, youtubeIdFrom } from '../public/v41/youtube-id.mjs';

// #3213 내 메뉴의 [마음 누른 순간] · [내가 쓴 댓글]과 종의 [팔로우]. 로그인한 본인 것만 읽는다.
// 저장소가 볼 수 있는 트리의 줄만 고르고, 그 트리의 공개 투영(viewableTrees)에 아직 있는 순간만 남긴다.
// 요청으로 다른 사람을 고르는 자리는 없다. 댓글 글과 이름은 기록(log)에 남기지 않는다.
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
export const ACTS_PAGE = 20;
export const ACTS_COUNT_MAX = 200; // 이보다 많으면 '이상'으로 알린다.
const BATCH = 60;
const SCAN_MAX = 300; // 한 요청이 훑는 줄. 사라진 순간이 많아 못 채우면 채운 데까지만 주고 이어 읽게 한다.
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3,6}Z$/;
const BAD_CURSOR = () => new ApiError(400, 'invalid_cursor', '목록을 이어 불러오지 못했어요. 처음부터 다시 열어 주세요.');

export const encodeActsCursor = row => Buffer.from(JSON.stringify([row.stamp, row.id]), 'utf8').toString('base64url');
export function decodeActsCursor(cursor) {
  if (!cursor) return null;
  if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{12,600}$/.test(cursor)) throw BAD_CURSOR();
  let parts;
  try { parts = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')); } catch { throw BAD_CURSOR(); }
  if (!Array.isArray(parts) || parts.length !== 2 || typeof parts[0] !== 'string' || !STAMP.test(parts[0]) || Number.isNaN(Date.parse(parts[0]))
    || typeof parts[1] !== 'string' || !parts[1] || parts[1].length > 300 || parts[1].includes('\0')) throw BAD_CURSOR();
  return { at: parts[0], id: parts[1] };
}

const titleOf = tree => String(tree.title || tree.subject || '').slice(0, 120);
function pictureOf(moment) {
  if (!moment) return {};
  const videoId = youtubeIdFrom(moment.url || moment.externalUrl || '') || '';
  return { videoId, thumbnail: videoId ? '' : safePublicThumbnail(moment.mediaMetadata?.thumbnail) || '', vertical: isVerticalMoment(moment) === true };
}

export function createMyActsService({ communityRepo, viewableTrees, handleRepo = null, productId }) {
  // 최근 것부터 훑어 아직 볼 수 있는 줄만 want 개까지 모은다. next 는 이어 읽을 자리다(없으면 끝까지 읽었다).
  async function collect(list, subjectId, { before = null, want, scan = SCAN_MAX, keep }) {
    const found = [];
    let last = before, seen = 0;
    while (seen < scan) {
      const limit = Math.min(BATCH, scan - seen), rows = await list({ productId, subjectId, before: last, limit });
      const open = new Map((await viewableTrees([...new Set(rows.map(row => row.shareId))], subjectId)).map(entry => [entry.share.shareId, entry]));
      for (const row of rows) {
        seen += 1; last = { at: row.stamp, id: row.id };
        const entry = open.get(row.shareId), moment = entry && row.momentId ? entry.tree.moments.find(item => item.id === row.momentId) : null;
        if (!entry || (row.momentId && !moment)) continue;
        // 한 줄 더 있는 것을 보고서야 다음 쪽이 있다고 한다.
        if (found.length === want) return { found, next: found.at(-1).row };
        found.push({ row, item: keep(row, entry, moment) });
      }
      if (rows.length < limit) return { found, next: null };
    }
    return { found, next: { stamp: last.at, id: last.id } };
  }
  const base = (row, { tree }, moment, subjectId) => ({
    shareId: row.shareId, momentId: row.momentId, at: row.at, treeTitle: titleOf(tree), ...pictureOf(moment || tree.moments[0]),
    ...(row.ownerId === subjectId ? { treeId: row.treeId } : {}) // 내 트리면 내 화면으로 연다
  });
  const KINDS = {
    liked: { list: input => communityRepo.listMyHearts(input), keep: subjectId => (row, entry, moment) => ({ ...base(row, entry, moment, subjectId), title: String(moment.note || moment.title || '').slice(0, 200) }) },
    said: { list: input => communityRepo.listMyComments(input), keep: subjectId => (row, entry, moment) => ({ ...base(row, entry, moment, subjectId), commentId: row.id, text: row.body }) }
  };
  return {
    async counts(subjectId) {
      const count = async kind => {
        const { found, next } = await collect(KINDS[kind].list, subjectId, { want: ACTS_COUNT_MAX, scan: ACTS_COUNT_MAX + BATCH, keep: () => null });
        return { count: found.length, more: !!next };
      };
      const [liked, said] = await Promise.all([count('liked'), count('said')]);
      return { liked, said };
    },
    async list(subjectId, kind, cursor) {
      const { found, next } = await collect(KINDS[kind].list, subjectId, { before: decodeActsCursor(cursor), want: ACTS_PAGE, keep: KINDS[kind].keep(subjectId) });
      return { items: found.map(entry => entry.item), nextCursor: next ? encodeActsCursor(next) : null };
    },
    async planted(subjectId, cursor) {
      const { found, next } = await collect(input => communityRepo.listPlantedByFollows(input), subjectId, { before: decodeActsCursor(cursor), want: ACTS_PAGE,
        keep: (row, { tree }) => ({ ownerId: row.ownerId, item: { shareId: row.shareId, title: titleOf(tree), plantedAt: row.at, ...pictureOf(tree.moments.find(item => item.id === tree.coverMomentId) || tree.moments[0]) } }) });
      const handles = await loadPublicHandles(handleRepo, productId, found.map(entry => entry.item.ownerId));
      return { items: found.flatMap(({ item: { ownerId, item } }) => handles.has(ownerId) ? [{ ...item, owner: { handle: handles.get(ownerId), ...publicFace(handles, ownerId) } }] : []), nextCursor: next ? encodeActsCursor(next) : null };
    }
  };
}

const PATHS = { '/api/community/me/acts': 'counts', '/api/community/me/acts/liked': 'liked', '/api/community/me/acts/said': 'said', '/api/community/me/planted': 'planted' };
export function createMyActsHandler({ authenticate, service, productId, rateLimiter = null, fallback = null }) {
  return async request => {
    const path = String(request?.path || ''), what = Object.hasOwn(PATHS, path) ? PATHS[path] : '';
    if (!what) return fallback ? fallback(request) : null;
    try {
      if ((request.method || 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청을 지원하지 않아요.');
      let who;
      try { who = parsePrincipal(await authenticate(request), productId); }
      catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.'); }
      await rateRequest(rateLimiter, { productId, scope: 'my-acts', subjectId: who.subjectId, account: REQUEST_RATE_LIMITS.publicRead.account });
      const cursor = request.query?.get?.('cursor') || '';
      const body = what === 'counts' ? await service.counts(who.subjectId) : what === 'planted' ? await service.planted(who.subjectId, cursor) : await service.list(who.subjectId, what, cursor);
      return { status: 200, body, headers: NO_STORE };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: { ...NO_STORE, ...(error.headers || {}) } };
      console.error('[lovetree-my-acts] request failed', { path, code: error?.code });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
