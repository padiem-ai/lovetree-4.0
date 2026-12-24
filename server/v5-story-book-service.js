// #3063 이야기책 보내기. 보낸 때의 책을 표 lovetree_v5_story_books 에 그대로 보관한다.
// 그 뒤 원래 트리를 고쳐도 책은 바뀌지 않는다. 주소는 sb. 와 43자의 임의 값이라 짐작할 수 없다.
// 책에는 유튜브와 틱톡 구간(번호와 초), http 링크, 보내는 사람이 고른 순간의 한마디(note)와 메모, 표지 순간 번호(cover)만 담는다.
// 보내는 사람이 순간과 차례를 고르면(momentIds) 그 순간만 그 차례로 담는다. 고르지 않으면 트리 차례다.
// 탈락으로 표시한 순간(tree-extras 의 out)은 어느 쪽이든 담지 않는다.
// 영상 파일·그림 파일·회원 번호·이메일은 넣지 않는다. 새 길은 /api/v5/story-books 뿐이다.
// 한도(까닭은 STORY_LIMITS 주석):
//   · 책 하나 60000바이트, 순간 200개, 메모 2000자. 글과 번호만 담으므로 그림 파일을 넣을 자리가 없다.
//   · 계정당 30권. 한 줄이 책 전체의 사본이고, 목록은 개인 서가이며, 탈퇴 때 함께 삭제한다.
//   · 보내기는 계정당 한 시간에 6번. 보낼 때마다 사본과 공개 링크가 생긴다.
// 표가 아직 없으면 목록은 빈 배열, 보내기는 503. 서버가 먼저여도 프로세스는 죽지 않는다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { closedMemos, memoHeadFields } from './memo-heads.js';
import { assertViewerAllowed } from './public-share-access.js';
import { readStoredDocument } from './workspace-service.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { assertCanWrite, publicSanctionHidden } from './member-sanctions.js';
import { youtubeIdOf } from './v5-discovery-service.js';
import { normalizeMomentSource } from '../public/v41/domain.mjs';
import { tiktokVideoId } from './tiktok-oembed.js';
import { reportTargetKind } from './report-target-kind.js';

export const V5_STORY_BOOKS_TABLE = 'lovetree_v5_story_books';
export const STORY_LIMITS = Object.freeze({
  // 글과 유튜브 번호만. 60000바이트면 짧은 순간 200개가 들어가고, 붙여 넣은 그림 데이터는 넘는다.
  bookBytes: 60000,
  moments: 200,
  // 트리 전용 메모와 같은 글자 수.
  memoChars: 2000,
  // 작업 기록 한마디와 같은 500 UTF-16. 실행본은 그 글을 인용으로 보여주고, 트리로 되돌릴 때 note 에 넣는다.
  noteChars: 500,
  title: 100,
  momentTitle: 80,
  link: 500,
  links: 8,
  // 개인 서가. 권마다 사본 하나. 서른 권이면 계정당 약 2MB 안에서 탈퇴 때 함께 삭제된다.
  perAccount: 30,
  list: 30,
  endMax: 12 * 60 * 60,
  // 요청 본문. 사본은 서버가 트리에서 만들므로 본문은 번호뿐이다. 120자 번호 200개가 순간과 메모로 두 번 실려도 들어간다(약 50KB).
  bodyBytes: 64 * 1024,
  reason: 500
});
const BOOK_ID = /^sb\.[A-Za-z0-9_-]{43}$/;
const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MOMENT_ID = /^[A-Za-z0-9_-]{1,120}$/;
const MEDIA_URL = /\.(?:jpe?g|png|gif|webp|avif|bmp|mp4|webm|mov|m4v)(?:[?#].*)?$/i;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function tidyRaw(value) {
  if (typeof value !== 'string') return '';
  const kept = Array.from(value).filter(ch => ch === '\n' || ch === '\u200d' || !UNPRINTABLE.test(ch)).join('').trim();
  if (/data:/i.test(kept)) return '';
  return kept;
}

function tidy(value, most) {
  return Array.from(tidyRaw(value)).slice(0, most).join('');
}

function tidyUtf16(value, most) {
  const kept = tidyRaw(value);
  if (kept.length <= most) return kept;
  let end = most;
  const code = kept.charCodeAt(end - 1);
  if (code >= 0xD800 && code <= 0xDBFF) end -= 1;
  return kept.slice(0, end);
}

// 고른 한마디. 작업 기록이 이미 500 UTF-16 에서 거절해도, 더 긴 글이 오면 지금 시각으로 채우지 않고 500 에서 자른다.
export function storyNoteOf(value) {
  return tidyUtf16(typeof value === 'string' ? value : '', STORY_LIMITS.noteChars);
}

const invalid = (message = '이야기책을 확인해 주세요.') => new ApiError(400, 'invalid_story', message);
const unavailable = () => new ApiError(503, 'story_store_unavailable', '이야기책을 잠시 저장할 수 없어요.');
const notFound = () => new ApiError(404, 'story_not_found', '이야기책을 찾을 수 없어요.');
const forbidden = () => new ApiError(403, 'story_forbidden', '보낸 사람만 할 수 있어요.');
const tooMany = () => new ApiError(409, 'too_many_story_books', '보낼 수 있는 이야기책 수를 넘었어요.');

function httpLink(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (text.length < 8 || text.length > STORY_LIMITS.link) return '';
  if (/^data:/i.test(text)) return '';
  if (!/^https?:\/\//i.test(text)) return '';
  if (MEDIA_URL.test(text)) return '';
  if (youtubeIdOf(text)) return '';
  return text;
}

function seconds(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > STORY_LIMITS.endMax) return 0;
  return Math.round(n * 100) / 100;
}

// #791 틱톡 순간의 영상 번호(19자리 글자). 짧은 주소만 있으면 빈 글자이고, 그런 순간은 예전처럼 링크로 싣는다.
function tiktokOf(moment) {
  const source = normalizeMomentSource(moment);
  if (source.platform === 'tiktok') return source.videoId;
  const url = String(moment?.url || '').trim();
  return /^https?:/i.test(url) ? tiktokVideoId(url) || '' : '';
}

function checkKeys(body, allowed) {
  if (!isPlainObject(body)) throw invalid();
  for (const key of Object.keys(body)) if (!allowed.includes(key)) throw invalid();
}

function publicBook(row) {
  const moments = Array.isArray(row.book?.moments) ? row.book.moments : [];
  const cover = typeof row.book?.cover === 'string' && moments.some(moment => moment?.id === row.book.cover) ? row.book.cover : '';
  return {
    bookId: row.bookId,
    title: row.book?.title || '',
    sentAt: row.createdAt,
    // 표지를 고르지 않은 책과 그 전에 보낸 책에는 이 칸이 없다.
    ...(cover ? { cover } : {}),
    moments
  };
}

function listItem(row) {
  return {
    bookId: row.bookId,
    title: row.book?.title || '',
    treeId: row.treeId,
    sentAt: row.createdAt,
    operatorHidden: !!row.hiddenAt
  };
}

async function ownerHidden(communityRepo, productId, subjectId) {
  return publicSanctionHidden(communityRepo, { productId, subjectId });
}

async function ownerPending(communityRepo, productId, subjectId) {
  if (!communityRepo || typeof communityRepo.isPendingDeletion !== 'function') return false;
  try {
    const fn = communityRepo.isPendingDeletion;
    const pending = fn.length >= 2
      ? await fn(productId, subjectId)
      : await fn({ productId, subjectId });
    return pending === true;
  } catch (error) {
    if (error && (error.code === '42P01' || error.code === '42703')) return false;
    throw error;
  }
}


export function createV5StoryBookService({
  repo, workspaceRepo, extrasRepo = null, communityRepo = null, productId,
  now = () => Date.now(), makeId = () => 'sb.' + randomBytes(32).toString('base64url')
}) {
  if (!repo || !productId) throw new Error('story book repo and productId are required');

  async function ownTree(subjectId, treeId) {
    if (typeof treeId !== 'string' || !TREE_ID.test(treeId)) throw invalid('트리를 확인해 주세요.');
    const stored = workspaceRepo?.load ? await workspaceRepo.load({ productId, subjectId }) : null;
    let state = null;
    try { state = stored ? readStoredDocument(stored.doc)?.state : null; } catch { state = null; }
    const tree = Array.isArray(state?.trees) ? state.trees.find(one => one && one.id === treeId) : null;
    if (!tree) throw notFound();
    return tree;
  }

  // order 가 있으면 그 순간만 그 차례로, 없으면 트리 차례로 담는다.
  function momentSnapshot(tree, extras, chosen, order) {
    const all = Array.isArray(tree.moments) ? tree.moments : [];
    const moments = order ? order.map(id => all.find(moment => moment && moment.id === id)) : all;
    const extraMoments = isPlainObject(extras?.moments) ? extras.moments : {}, memos = closedMemos(extras);
    const out = [];
    for (const moment of moments) {
      if (!moment || typeof moment.id !== 'string') continue;
      const extra = isPlainObject(extraMoments[moment.id]) ? extraMoments[moment.id] : {};
      if (extra.out === true) continue;
      const videoId = youtubeIdOf(moment.url || moment.externalUrl || '');
      const links = [];
      const pushLink = value => {
        const link = httpLink(value);
        if (link && !links.includes(link) && links.length < STORY_LIMITS.links) links.push(link);
      };
      if (Array.isArray(moment.links)) {
        for (const link of moment.links) {
          if (typeof link === 'string') pushLink(link);
          else if (isPlainObject(link)) pushLink(link.url || link.href || '');
        }
      }
      if (!videoId) pushLink(moment.url || moment.externalUrl || '');
      if (!videoId && !links.length) continue;
      const item = { id: moment.id };
      if (videoId) {
        const start = seconds(extra.start ?? moment.startSeconds ?? 0);
        let end = seconds(extra.end ?? moment.endSeconds ?? start);
        if (end < start) end = start;
        item.videoId = videoId;
        item.start = start;
        item.end = end;
        if (extra.whole === true) item.whole = true;
      }
      // 틱톡 구간은 작업 기록의 초만 쓴다. videoId 칸은 유튜브만 쓰므로 tiktok 칸에 따로 두고, 원본 주소는 links 에 그대로 남는다.
      const tiktok = videoId ? '' : tiktokOf(moment);
      if (tiktok) {
        const start = seconds(moment.startSeconds ?? 0);
        item.tiktok = tiktok;
        item.start = start;
        item.end = Math.max(start, seconds(moment.endSeconds ?? start));
        if (moment.startSeconds == null && moment.endSeconds == null) item.whole = true;
      }
      // #3192: 메모를 고르지 않은 순간의 제목이 메모에서 옮겨 간 것이면 싣지 않는다.
      const kept = chosen.has(moment.id) ? [] : memoHeadFields(moment, memos.get(moment.id));
      const title = kept.includes('title') ? '' : tidy(moment.title || '', STORY_LIMITS.momentTitle);
      if (title) item.title = title;
      item.links = links;
      if (chosen.has(moment.id)) {
        const memo = tidy(typeof extra.memo === 'string' ? extra.memo : '', STORY_LIMITS.memoChars);
        const note = storyNoteOf(moment.note);
        if (note && memo && note === memo) item.note = note;
        else {
          if (note) item.note = note;
          if (memo) item.memo = memo;
        }
      }
      out.push(item);
      if (out.length > STORY_LIMITS.moments) throw invalid('순간에 담을 수 있는 수를 넘었어요.');
    }
    if (!out.length) throw invalid('보낼 유튜브 구간이나 링크가 없어요.');
    return out;
  }

  async function buildBook(subjectId, body) {
    checkKeys(body, ['treeId', 'memoIds', 'momentIds', 'coverId']);
    const tree = await ownTree(subjectId, body.treeId);
    const memoIds = body.memoIds === undefined ? [] : body.memoIds;
    if (!Array.isArray(memoIds) || memoIds.length > STORY_LIMITS.moments) throw invalid('고른 메모를 확인해 주세요.');
    const ids = new Set((Array.isArray(tree.moments) ? tree.moments : []).map(moment => moment && moment.id).filter(id => typeof id === 'string'));
    const chosen = new Set();
    for (const id of memoIds) {
      if (typeof id !== 'string' || !MOMENT_ID.test(id) || !ids.has(id)) throw invalid('고른 메모를 확인해 주세요.');
      chosen.add(id);
    }
    let order = null;
    if (body.momentIds !== undefined) {
      if (!Array.isArray(body.momentIds) || !body.momentIds.length || body.momentIds.length > STORY_LIMITS.moments) throw invalid('고른 순간을 확인해 주세요.');
      for (const id of body.momentIds) {
        if (typeof id !== 'string' || !MOMENT_ID.test(id) || !ids.has(id)) throw invalid('고른 순간을 확인해 주세요.');
      }
      if (new Set(body.momentIds).size !== body.momentIds.length) throw invalid('같은 순간을 두 번 담을 수 없어요.');
      order = body.momentIds;
    }
    const extras = extrasRepo?.get ? await extrasRepo.get({ productId, subjectId, treeId: tree.id }) : null;
    const moments = momentSnapshot(tree, extras, chosen, order);
    const book = { title: tidy(tree.title || '', STORY_LIMITS.title), moments };
    if (body.coverId !== undefined) {
      // 표지는 이 책에 실제로 담긴 영상 순간이어야 한다. 그림이 없는 링크 순간은 표지가 될 수 없다.
      if (typeof body.coverId !== 'string' || !moments.some(moment => moment.id === body.coverId && moment.videoId)) throw invalid('표지로 고른 순간을 확인해 주세요.');
      book.cover = body.coverId;
    }
    if (Buffer.byteLength(JSON.stringify(book), 'utf8') > STORY_LIMITS.bookBytes) {
      throw new ApiError(413, 'story_too_large', '이야기책이 너무 커요.');
    }
    return { treeId: tree.id, book };
  }

  async function loadOpen(bookId, viewerSubjectId) {
    if (typeof bookId !== 'string' || !BOOK_ID.test(bookId)) throw notFound();
    const row = await repo.find({ productId, bookId });
    if (!row || row.hiddenAt) throw notFound();
    if (await ownerHidden(communityRepo, productId, row.subjectId)) throw notFound();
    if (await ownerPending(communityRepo, productId, row.subjectId)) throw notFound();
    // 차단한 사이면 공유 링크와 같은 답(404 share_unviewable), 차단 여부를 못 읽으면 로그인한 사람에게 열지 않는다(503).
    await assertViewerAllowed({ communityRepo, productId }, row.subjectId, viewerSubjectId);
    return row;
  }

  return {
    async send({ subjectId, body }) {
      await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
      const built = await buildBook(subjectId, body);
      const counted = await repo.countByOwner({ productId, subjectId });
      if (counted.missing) throw unavailable();
      if (counted.n >= STORY_LIMITS.perAccount) throw tooMany();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const bookId = makeId();
        if (!BOOK_ID.test(bookId)) throw new Error('story book id is not long enough');
        const saved = await repo.insert({ productId, bookId, subjectId, treeId: built.treeId, book: built.book });
        if (saved.missing) throw unavailable();
        if (saved.created && saved.row) return { book: publicBook(saved.row) };
      }
      throw unavailable();
    },
    async listMine({ subjectId }) {
      const listed = await repo.listByOwner({ productId, subjectId, limit: STORY_LIMITS.list });
      if (listed.missing) return { books: [] };
      return { books: listed.rows.map(listItem) };
    },
    async open({ bookId, viewerSubjectId = null }) {
      const row = await loadOpen(bookId, viewerSubjectId);
      return { book: publicBook(row) };
    },
    async remove({ subjectId, bookId }) {
      if (typeof bookId !== 'string' || !BOOK_ID.test(bookId)) throw notFound();
      const row = await repo.find({ productId, bookId });
      if (!row) throw notFound();
      if (row.subjectId !== subjectId) throw forbidden();
      const removed = await repo.remove({ productId, bookId, subjectId });
      if (removed.missing) throw unavailable();
      if (!removed.removed) throw notFound();
      return { deleted: true };
    },
    async report({ subjectId, bookId, reason, clientKey }) {
      const row = await loadOpen(bookId, subjectId);
      const text = tidy(typeof reason === 'string' ? reason : '', STORY_LIMITS.reason);
      if (!text) throw new ApiError(400, 'report_reason_required', '신고 이유를 입력해 주세요.');
      const key = typeof clientKey === 'string' && clientKey.trim() ? clientKey.trim().slice(0, 120) : makeId();
      if (!communityRepo || typeof communityRepo.createReport !== 'function') throw unavailable();
      const reportId = makeId();
      const saved = await communityRepo.createReport({
        productId, reportId, shareId: row.bookId, subjectId, reason: text, clientKey: key
      });
      return { id: saved.id, status: saved.status, targetKind: reportTargetKind(saved), createdAt: saved.createdAt };
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > STORY_LIMITS.bodyBytes) throw new ApiError(413, 'story_too_large', '보내는 값이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/story-books · /api/v5/story-books/<id> · /api/v5/story-books/<id>/reports 만 맡는다.
export function createV5StoryBookHandler({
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
  const clientKeyOf = request => {
    const header = request?.headers?.['idempotency-key'];
    return typeof header === 'string' ? header : '';
  };

  async function handle(request) {
    const path = String(request?.path || '');
    const method = String(request?.method || 'GET').toUpperCase();
    if (path !== '/api/v5/story-books' && !path.startsWith('/api/v5/story-books/')) return null;

    if (path === '/api/v5/story-books') {
      if (method === 'GET') {
        const who = await principal(request, true);
        await rateRequest(rateLimiter, { productId, scope: 'v5StoryRead', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5StoryRead });
        return { status: 200, body: await service.listMine({ subjectId: who.subjectId }), headers: NO_STORE };
      }
      if (method === 'POST') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5StorySend', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5StorySend });
        return { status: 201, body: await service.send({ subjectId: who.subjectId, body: jsonBody(request) }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }

    const rest = path.slice('/api/v5/story-books/'.length).split('/');
    const bookId = decodeURIComponent(rest[0] || '');
    if (rest.length === 1) {
      if (method === 'GET') {
        const who = await principal(request, false);
        await rateRequest(rateLimiter, { productId, scope: 'v5StoryRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5StoryRead });
        return { status: 200, body: await service.open({ bookId, viewerSubjectId: who?.subjectId ?? null }), headers: NO_STORE };
      }
      if (method === 'DELETE') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5StoryManage', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5StoryManage });
        return { status: 200, body: await service.remove({ subjectId: who.subjectId, bookId }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    if (rest.length === 2 && rest[1] === 'reports') {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request, true);
      requireOrigin(request);
      await rateRequest(rateLimiter, { productId, scope: 'v5StoryManage', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5StoryManage });
      const body = jsonBody(request);
      checkKeys(body, ['reason']);
      return { status: 201, body: await service.report({ subjectId: who.subjectId, bookId, reason: body.reason, clientKey: clientKeyOf(request) }), headers: NO_STORE };
    }
    throw notFound();
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-story-book] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
