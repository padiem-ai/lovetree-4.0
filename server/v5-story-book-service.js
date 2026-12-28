// #3063 이야기책 보내기. 보낸 때의 책을 표 lovetree_v5_story_books 에 그대로 보관한다.
// 그 뒤 원래 트리를 고쳐도 책은 바뀌지 않는다. 주소는 sb. 와 43자의 임의 값이라 짐작할 수 없다.
// 책에는 구간·링크·고른 메모와 표지를 담는다. 원본 짝은 관리자 가림을 확인하는 데만 쓰고 응답에서 뺀다.
// 보내는 사람이 순간과 차례를 고르면(momentIds) 그 순간만 그 차례로 담는다. 고르지 않으면 트리 차례다.
// 탈락으로 표시한 순간(tree-extras 의 out)은 어느 쪽이든 담지 않는다.
// 영상 파일·그림 파일·회원 번호·이메일은 넣지 않는다. 새 길은 /api/v5/story-books 뿐이다.
// 엮은 책(#3213 73-9):
//   · 요청이 moments 로 (트리 번호, 순간 번호) 짝을 보내면 여러 트리의 순간을 새 트리 없이 한 권으로 만든다.
//     짝은 모두 보낸 사람 본인의 트리에 있어야 한다. 책 안의 순간 번호는 m1, m2 … 로 새로 매긴다(트리마다 번호가 겹칠 수 있다).
//     treeId 로 보내는 전의 요청도 그대로 받고, 그 책도 책 안의 번호만 공개한다. 두 가지를 한 요청에 섞을 수 없다.
//   · 엮은 제목(title) · 누구의 이야기인지(who) · 표지(art: 모양 번호와 사진으로 고른 순간)를 받아 사본에 둔다. 그림은 받지 않고, 받는 기기가 다시 그린다.
//     who 는 받은 책이 자주 쓴 말을 고를 때 그 이름으로 시작하는 낱말을 빼는 데 쓴다(확정 디자인의 story.who).
//   · 짝으로 만든 책에는 순간마다 느낌(shape) · 세로(vertical) · 담은 날(at)을 보낸 사람의 트리 전용 값에서 읽어 넣는다. 요청으로는 받지 않는다.
//     treeId 로 보내는 전의 요청의 책에는 넣지 않는다. 날짜와 느낌을 그리는 화면이 나오기 전에 그 값이 먼저 나가지 않게 하려는 것이다.
// 한도(까닭은 STORY_LIMITS 주석):
//   · 책 하나 60000바이트, 순간 200개, 메모 2000자. 글과 번호만 담으므로 그림 파일을 넣을 자리가 없다.
//   · 계정당 30권. 한 줄이 책 전체의 사본이고, 목록은 개인 서가이며, 탈퇴 때 함께 삭제한다.
//   · 보내기는 계정당 한 시간에 6번. 보낼 때마다 사본과 공개 링크가 생긴다.
// 표가 아직 없으면 목록은 빈 배열, 보내기는 503. 서버가 먼저여도 프로세스는 죽지 않는다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { firstSaveError } from './first-save.js';
import { closedMemos, memoHeadFields } from './memo-heads.js';
import { assertViewerAllowed } from './public-share-access.js';
import { readStoredDocument } from './workspace-service.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { assertCanWrite, publicSanctionHidden } from './member-sanctions.js';
import { createReportNotifier } from './ops-notify.js';
import { youtubeIdOf } from './v5-discovery-service.js';
import { normalizeMomentSource } from '../public/v41/domain.mjs';
import { tiktokVideoId } from './tiktok-oembed.js';
import { reportTargetKind } from './report-target-kind.js';
import { V5_MOMENT_SHAPES } from './v5-tree-extras-service.js';
import { storyPages } from './story-pages.js';

export { storyPages };

export const V5_STORY_BOOKS_TABLE = 'lovetree_v5_story_books';
export const STORY_LIMITS = Object.freeze({
  // 글과 유튜브 번호만. 60000바이트면 짧은 순간 200개가 들어가고, 붙여 넣은 그림 데이터는 넘는다.
  // 표의 제약(lovetree_v5_story_books_book_shape)은 PostgreSQL 이 jsonb 를 글로 바꾼 길이 65536 을 잰다. 그 글은 칸 이름 뒤와 쉼표 뒤에
  // 빈칸이 하나씩 붙는다. 순간 200개가 칸 열둘을 모두 가져도 4813바이트 늘 뿐이라, 이 한도 안의 책은 제약 안이다.
  bookBytes: 60000,
  moments: 200,
  // 트리 전용 메모와 같은 글자 수.
  memoChars: 2000,
  // 작업 기록 한마디와 같은 500 UTF-16. 실행본은 그 글을 인용으로 보여주고, 트리로 되돌릴 때 note 에 넣는다.
  noteChars: 500,
  title: 100,
  // 누구의 이야기인지. 사람 이름 칸과 같은 24자.
  who: 24,
  momentTitle: 80,
  link: 500,
  links: 8,
  // 개인 서가. 권마다 사본 하나. 서른 권이면 계정당 약 2MB 안에서 탈퇴 때 함께 삭제된다.
  perAccount: 30,
  list: 30,
  // 표지 모양은 넷(0~3), 사진으로 고르는 순간은 셋까지(public/v51/storyart.mjs).
  artCovers: 4,
  artPhotos: 3,
  // 책의 옷 다섯(public/v51/storylook.mjs). 옷을 고르지 않은 책에는 이 값이 없다.
  looks: Object.freeze(['letter', 'film', 'mag', 'cook', 'study']),
  // 한 권에 섞을 수 있는 트리 수. 트리마다 전용 값을 한 번씩 읽으므로 한도를 둔다.
  // 화면이 한 권에 담는 순간은 서른까지라(public/v51/story-weave.mjs 의 volumes) 트리도 서른을 넘지 않는다.
  trees: 30,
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

// 엮은 제목과 누구의 이야기인지. 트리 제목과 같은 검사(글, 빈 글 아님, 정한 글자 수까지)를 하고,
// 책에 실리는 트리 제목처럼 보이지 않는 글자를 뺀다. 한 줄로 둔다.
function wovenText(value, most, message) {
  if (typeof value !== 'string' || !value.trim() || value.length > most) throw invalid(message);
  const text = tidy(value.replace(/\s*\n\s*/g, ' '), most);
  if (!text) throw invalid(message);
  return text;
}

// 표지: 모양 번호와, 사진으로 고른 순간(요청이 담으려 한 차례에서의 자리, 0부터). 그림은 받지 않는다.
// 사진은 coverId 와 같은 조건이다: 이 책에 실제로 담긴 영상 순간만. slots 는 자리마다 책 안 번호(담기지 않은 자리는 빈 글자).
function wovenArt(value, slots, moments) {
  checkKeys(value, ['cover', 'photos']);
  if (!Number.isInteger(value.cover) || value.cover < 0 || value.cover >= STORY_LIMITS.artCovers) throw invalid('표지를 확인해 주세요.');
  const places = value.photos === undefined ? [] : value.photos;
  if (!Array.isArray(places) || places.length > STORY_LIMITS.artPhotos) throw invalid('표지에 넣을 사진을 확인해 주세요.');
  const photos = [];
  for (const place of places) {
    const id = Number.isInteger(place) && place >= 0 && place < slots.length ? slots[place] : '';
    if (!id || photos.includes(id) || !moments.some(moment => moment.id === id && moment.videoId)) throw invalid('표지에 넣을 사진을 확인해 주세요.');
    photos.push(id);
  }
  return { cover: value.cover, photos };
}

// #3135 from은 보낸 사람의 트리:순간이다. 트리 번호에 ':'가 올 수 없다.
// 200쪽 사본 한도 안에서 책 번호는 배열 순서로 복원하고 영상 칸은 짧게 보관한다.
function storedMoment(treeId, momentId, { videoId, start, end, whole, ...rest }) {
  return { from: treeId + ':' + momentId, v: videoId, s: start, e: end, w: whole, ...rest };
}

async function visiblePages(communityRepo, productId, subjectId, book) {
  const moments = Array.isArray(book?.moments) ? book.moments : [];
  if (!moments.some(m => has(m, 'from'))) return moments;
  try {
    const trees = new Set();
    for (const { from } of moments) {
      const [treeId, momentId] = from.split(':');
      if (!TREE_ID.test(treeId) || !momentId) throw notFound();
      trees.add(treeId);
    }
    const rows = await communityRepo.storyHiddenSources({ productId, subjectId, treeIds: [...trees] });
    const hidden = new Set(), hiddenTrees = new Set();
    for (const { treeId, momentId } of rows) {
      if (!trees.has(treeId)) throw notFound();
      if (!momentId) hiddenTrees.add(treeId);
      else hidden.add(treeId + ':' + momentId);
    }
    // 여러 트리로 엮은 책은 가린 트리의 쪽만 뺀다. 남는 쪽이 없으면 아래에서 닫는다.
    for (const item of moments) {
      if (!has(item, 'from')) continue;
      const [treeId] = item.from.split(':');
      if (hiddenTrees.has(treeId)) hidden.add(item.from);
    }
    const pages = storyPages(book, hidden);
    if (pages.length) return pages;
  } catch {
    // 확인할 수 없는 사본도 책 자체를 가렸을 때와 같은 안내를 보낸다.
  }
  throw notFound();
}

function publicBook(row, moments) {
  const cover = typeof row.book?.cover === 'string' && moments.some(moment => moment?.id === row.book.cover) ? row.book.cover : '';
  const art = storedArt(row.book?.art, moments);
  return {
    bookId: row.bookId,
    title: row.book?.title || '',
    sentAt: row.createdAt,
    // 표지를 고르지 않은 책과 그 전에 보낸 책에는 이 칸이 없다.
    ...(cover ? { cover } : {}),
    // 누구의 이야기인지와 표지(모양과 사진). 보낸 사람이 함께 보낸 책에만 있다.
    ...(typeof row.book?.who === 'string' && row.book.who ? { who: row.book.who } : {}),
    ...(art ? { art } : {}),
    // 보낸 사람이 입힌 옷. 모르는 이름은 내보내지 않는다(기본 책으로 열린다).
    ...(STORY_LIMITS.looks.includes(row.book?.look) ? { look: row.book.look } : {}),
    moments
  };
}

// 사본에 둔 표지 값을 그대로 내보내되, 모양 번호가 범위 밖이거나 책에 없는 순간을 가리키면 내보내지 않는다.
function storedArt(art, moments) {
  if (!isPlainObject(art) || !Number.isInteger(art.cover) || art.cover < 0 || art.cover >= STORY_LIMITS.artCovers) return null;
  const photos = Array.isArray(art.photos) ? art.photos : [];
  if (photos.length > STORY_LIMITS.artPhotos || photos.some(id => typeof id !== 'string' || !moments.some(moment => moment?.id === id))) return null;
  return { cover: art.cover, photos: [...photos] };
}

function listItem(row) {
  return {
    bookId: row.bookId,
    title: row.book?.title || '',

    sentAt: row.createdAt,
    operatorHidden: !!row.hiddenAt
  };
}

async function ownerHidden(communityRepo, productId, subjectId) {
  return publicSanctionHidden(communityRepo, { productId, subjectId });
}

export function createV5StoryBookService({
  repo, workspaceRepo, extrasRepo = null, communityRepo = null, productId, admin = null, opsNotify = null,
  now = () => Date.now(), makeId = () => 'sb.' + randomBytes(32).toString('base64url')
}) {
  if (!repo || !productId) throw new Error('story book repo and productId are required');
  const notifyReportSaved = createReportNotifier({ admin, opsNotify, productId });

  // 보낸 사람의 작업 기록에서 트리들을 찾는다. 남의 트리 번호와 없는 번호는 같은 답(404)이다.
  async function ownTrees(subjectId, treeIds) {
    for (const treeId of treeIds) if (typeof treeId !== 'string' || !TREE_ID.test(treeId)) throw invalid('트리를 확인해 주세요.');
    const stored = workspaceRepo?.load ? await workspaceRepo.load({ productId, subjectId }) : null;
    let state = null;
    try { state = stored ? readStoredDocument(stored.doc)?.state : null; } catch { state = null; }
    const all = Array.isArray(state?.trees) ? state.trees : [];
    const found = new Map();
    for (const treeId of treeIds) {
      const tree = all.find(one => one && one.id === treeId);
      if (!tree) throw notFound();
      found.set(treeId, tree);
    }
    return found;
  }

  // 순간 하나의 사본(번호는 부르는 쪽이 붙인다). 탈락으로 표시했거나 영상도 링크도 없으면 null.
  // chosen: 이 순간의 글(메모, 메모가 없으면 한마디)을 함께 보내기로 골랐는가. memos: 이 순간의 나만 보는 글(메모에서 옮겨 간 제목을 가린다).
  // woven: 짝으로 만드는 책인가. 그 책에만 느낌 · 세로 · 담은 날을 넣는다.
  function momentItem(moment, extra, memos, chosen, woven) {
    if (extra.out === true) return null;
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
    if (!videoId && !links.length) return null;
    const item = {};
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
    const kept = chosen ? [] : memoHeadFields(moment, memos);
    const title = kept.includes('title') ? '' : tidy(moment.title || '', STORY_LIMITS.momentTitle);
    if (title) item.title = title;
    item.links = links;
    if (chosen) {
      // #3213: 받은 책의 쪽은 메모가 있으면 메모만 적는다. 그 쪽이 보여 주지 않는 한마디는 사본에도 넣지 않는다.
      // 메모가 없는 순간의 한마디는 그 자리에 보이므로 싣는다. 둘이 같은 글이면 전처럼 한마디 한 칸에만 둔다.
      const memo = tidy(typeof extra.memo === 'string' ? extra.memo : '', STORY_LIMITS.memoChars);
      const note = storyNoteOf(moment.note);
      if (note && memo && note === memo) item.note = note;
      else if (memo) item.memo = memo;
      else if (note) item.note = note;
    }
    if (!woven) return item;
    // 느낌 · 세로 · 담은 날. 메모를 고르지 않은 순간에도 넣는다. 보낸 사람의 책이 쓰는 값과 같다(public/v5/server-api.js 의 toV5Moment):
    // 느낌은 다섯 가운데 하나일 때만, 세로는 틱톡이면 늘 세로이고 그 밖에는 5 에서 정한 값이 먼저이며 없으면 영상 정보와 쇼츠 주소,
    // 담은 날은 적어 둔 것만(없으면 지어내지 않는다).
    if (V5_MOMENT_SHAPES.includes(extra.shape)) item.shape = extra.shape;
    const vertical = item.tiktok
      ? true
      : typeof extra.vertical === 'boolean'
        ? extra.vertical
        : moment.mediaMetadata?.vertical === true || /\/shorts\//.test(String(moment.url || ''));
    if (vertical) item.vertical = true;
    if (Number.isSafeInteger(extra.at) && extra.at > 0) item.at = extra.at;
    return item;
  }

  // order 가 있으면 그 순간만 그 차례로, 없으면 트리 차례로 담는다.
  function momentSnapshot(tree, extras, chosen, order) {
    const all = Array.isArray(tree.moments) ? tree.moments : [];
    const moments = order ? order.map(id => all.find(moment => moment && moment.id === id)) : all;
    const extraMoments = isPlainObject(extras?.moments) ? extras.moments : {}, memos = closedMemos(extras);
    // slots: 담으려 한 차례의 자리마다 책 안 번호(담기지 않은 자리는 빈 글자). 표지 사진의 자리를 번호로 바꿀 때 쓴다.
    const out = [], slots = [];
    for (const moment of moments) {
      const extra = moment && typeof moment.id === 'string' && isPlainObject(extraMoments[moment.id]) ? extraMoments[moment.id] : {};
      const item = moment && typeof moment.id === 'string' ? momentItem(moment, extra, memos.get(moment.id), chosen.has(moment.id), false) : null;
      slots.push(item ? 'm' + (out.length + 1) : '');
      if (!item) continue;
      out.push(storedMoment(tree.id, moment.id, item));
      if (out.length > STORY_LIMITS.moments) throw invalid('순간에 담을 수 있는 수를 넘었어요.');
    }
    if (!out.length) throw invalid('보낼 유튜브 구간이나 링크가 없어요.');
    return { moments: out, slots };
  }

  // 엮은 제목 · 누구의 이야기인지 · 옷 · 표지를 사본에 둔다. 두 요청이 함께 쓴다.
  function dress(book, body, slots) {
    if (body.look !== undefined) {
      if (!STORY_LIMITS.looks.includes(body.look)) throw invalid('책의 옷을 확인해 주세요.');
      book.look = body.look;
    }
    if (body.title !== undefined) book.title = wovenText(body.title, STORY_LIMITS.title, '제목을 확인해 주세요.');
    if (body.who !== undefined) book.who = wovenText(body.who, STORY_LIMITS.who, '누구의 이야기인지 확인해 주세요.');
    if (body.art !== undefined) {
      book.art = wovenArt(body.art, slots, storyPages(book));
      // 새 칸을 모르는 화면은 cover 칸으로 앞에 세울 그림을 고른다. 사진으로 고른 첫 순간을 거기에도 적는다.
      if (book.art.photos.length) book.cover = book.art.photos[0];
    }
  }

  function tooLarge(book) {
    if (Buffer.byteLength(JSON.stringify(book), 'utf8') > STORY_LIMITS.bookBytes) throw new ApiError(413, 'story_too_large', '이야기책이 너무 커요.');
  }

  async function buildBook(subjectId, body) {
    if (isPlainObject(body) && has(body, 'moments')) return buildWoven(subjectId, body);
    checkKeys(body, ['treeId', 'memoIds', 'momentIds', 'coverId', 'title', 'who', 'art', 'look']);
    // 표지는 한 가지 길로만 고른다.
    if (body.coverId !== undefined && body.art !== undefined) throw invalid('표지로 고른 순간을 확인해 주세요.');
    const tree = (await ownTrees(subjectId, [body.treeId])).get(body.treeId);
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
    const { moments, slots } = momentSnapshot(tree, extras, chosen, order);
    const book = { title: tidy(tree.title || '', STORY_LIMITS.title), moments };
    dress(book, body, slots);
    if (body.coverId !== undefined) {
      // 표지는 이 책에 실제로 담긴 영상 순간이어야 한다. 그림이 없는 링크 순간은 표지가 될 수 없다.
      if (typeof body.coverId !== 'string') throw invalid('표지로 고른 순간을 확인해 주세요.');
      const index = moments.findIndex(m => m.from === tree.id + ':' + body.coverId && m.v);
      if (index < 0) throw invalid('표지로 고른 순간을 확인해 주세요.');
      book.cover = 'm' + (index + 1);
    }
    tooLarge(book);
    return { treeId: tree.id, book };
  }

  // 엮은 책: (트리 번호, 순간 번호) 짝을 보낸 차례대로 담는다. memo 가 참인 짝만 글(메모, 메모가 없으면 한마디)을 함께 보낸다.
  async function buildWoven(subjectId, body) {
    checkKeys(body, ['moments', 'title', 'who', 'art', 'look']);
    const pairs = body.moments;
    if (!Array.isArray(pairs) || !pairs.length || pairs.length > STORY_LIMITS.moments) throw invalid('고른 순간을 확인해 주세요.');
    const seen = new Set();
    for (const pair of pairs) {
      // 짝에는 번호와 메모 고르기, 그리고 이 책에서만 자른 구간(start · end)이 온다. 날짜 · 느낌 · 세로 같은 값은 요청으로 받지 않는다.
      checkKeys(pair, ['treeId', 'momentId', 'memo', 'start', 'end']);
      if ((pair.start !== undefined || pair.end !== undefined) && !(Number.isFinite(pair.start) && Number.isFinite(pair.end) && pair.start >= 0 && pair.end - pair.start >= 0.1 && pair.end <= STORY_LIMITS.endMax)) throw invalid('장면의 구간을 확인해 주세요.');
      if (typeof pair.treeId !== 'string' || !TREE_ID.test(pair.treeId)) throw invalid('트리를 확인해 주세요.');
      if (typeof pair.momentId !== 'string' || !MOMENT_ID.test(pair.momentId)) throw invalid('고른 순간을 확인해 주세요.');
      if (pair.memo !== undefined && typeof pair.memo !== 'boolean') throw invalid('고른 메모를 확인해 주세요.');
      const key = pair.treeId + ' ' + pair.momentId;
      if (seen.has(key)) throw invalid('같은 순간을 두 번 담을 수 없어요.');
      seen.add(key);
    }
    const treeIds = [...new Set(pairs.map(pair => pair.treeId))];
    if (treeIds.length > STORY_LIMITS.trees) throw invalid('한 권에 섞을 수 있는 트리 수를 넘었어요.');
    const trees = await ownTrees(subjectId, treeIds);
    const found = pairs.map(pair => {
      const tree = trees.get(pair.treeId);
      const moment = (Array.isArray(tree.moments) ? tree.moments : []).find(one => one && one.id === pair.momentId);
      if (!moment) throw invalid('고른 순간을 확인해 주세요.');
      return moment;
    });
    // 트리마다 전용 값을 한 번씩 읽는다. 구간 · 탈락 · 메모 · 느낌 · 세로 · 담은 날과, 메모에서 옮겨 간 제목을 가릴 나만 보는 글이 거기 있다.
    const values = new Map();
    await Promise.all([...trees.keys()].map(async treeId => {
      const extras = extrasRepo?.get ? await extrasRepo.get({ productId, subjectId, treeId }) : null;
      values.set(treeId, { moments: isPlainObject(extras?.moments) ? extras.moments : {}, memos: closedMemos(extras) });
    }));
    // 책 안의 번호는 담긴 차례로 새로 매긴다. slots 는 요청의 자리마다 그 번호(책에 담기지 않은 자리는 빈 글자)다.
    const moments = [], slots = [];
    let first;
    pairs.forEach((pair, index) => {
      const moment = found[index], own = values.get(pair.treeId);
      const extra = isPlainObject(own.moments[moment.id]) ? own.moments[moment.id] : {};
      const item = momentItem(moment, extra, own.memos.get(moment.id), pair.memo === true, true);
      if (!item) { slots.push(''); return; }
      // 책에서만 자른 구간은 유튜브 순간에만 쓴다. 트리의 순간은 그대로다.
      if (pair.end !== undefined && item.videoId) { item.start = seconds(pair.start); item.end = seconds(pair.end); delete item.whole; }
      first ??= trees.get(pair.treeId);
      const id = 'm' + (moments.length + 1);
      moments.push(storedMoment(pair.treeId, moment.id, item));
      slots.push(id);
    });
    if (!moments.length) throw invalid('보낼 유튜브 구간이나 링크가 없어요.');
    const book = { title: tidy(first.title || '', STORY_LIMITS.title), moments };
    dress(book, body, slots);
    tooLarge(book);
    return { treeId: first.id, book };
  }

  async function loadOpen(bookId, viewerSubjectId) {
    if (typeof bookId !== 'string' || !BOOK_ID.test(bookId)) throw notFound();
    const row = await repo.find({ productId, bookId });
    if (!row || row.hiddenAt) throw notFound();
    if (await ownerHidden(communityRepo, productId, row.subjectId)) throw notFound();
    // 차단한 사이면 공유 링크와 같은 답(404 share_unviewable), 차단 여부를 못 읽으면 로그인한 사람에게 열지 않는다(503).
    await assertViewerAllowed({ communityRepo, productId }, row.subjectId, viewerSubjectId);
    const pages = await visiblePages(communityRepo, productId, row.subjectId, row.book);
    return { row, pages };
  }

  return {
    async send({ subjectId, body }) {
      await assertCanWrite(communityRepo, { productId, subjectId, at: now() });
      const built = await buildBook(subjectId, body);
      const counted = await repo.countByOwner({ productId, subjectId });
      if (counted.missing) throw unavailable();
      if (counted.n >= STORY_LIMITS.perAccount) throw tooMany();
      const pages = await visiblePages(communityRepo, productId, subjectId, built.book);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const bookId = makeId();
        if (!BOOK_ID.test(bookId)) throw new Error('story book id is not long enough');
        const saved = await repo.insert({ productId, bookId, subjectId, treeId: built.treeId, book: built.book });
        if (saved.missing) throw unavailable();
        if (saved.created && saved.row) return { book: publicBook(saved.row, pages) };
      }
      throw unavailable();
    },
    async listMine({ subjectId, treeId = null }) {
      const listed = await repo.listByOwner({ productId, subjectId, limit: STORY_LIMITS.list });
      if (listed.missing) return { books: [] };
      return { books: listed.rows.filter(row => !treeId || row.treeId === treeId).map(listItem) };
    },
    async open({ bookId, viewerSubjectId = null }) {
      const { row, pages } = await loadOpen(bookId, viewerSubjectId);
      return { book: publicBook(row, pages), mine: row.subjectId === viewerSubjectId };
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
      const { row } = await loadOpen(bookId, subjectId);
      if (row.subjectId === subjectId) throw new ApiError(400, 'cannot_report_own_story', '내 이야기책은 신고할 수 없어요.');
      const text = tidy(typeof reason === 'string' ? reason : '', STORY_LIMITS.reason);
      if (!text) throw new ApiError(400, 'report_reason_required', '신고 이유를 입력해 주세요.');
      const key = typeof clientKey === 'string' && clientKey.trim() ? clientKey.trim().slice(0, 120) : makeId();
      if (!communityRepo || typeof communityRepo.createReport !== 'function') throw unavailable();
      const reportId = makeId();
      const saved = await communityRepo.createReport({
        productId, reportId, shareId: row.bookId, subjectId, reason: text, clientKey: key
      });
      if (saved.id === reportId) notifyReportSaved(subjectId, saved.id);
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
        const treeId = request.query?.get?.('treeId');
        return { status: 200, body: await service.listMine({ subjectId: who.subjectId, treeId }), headers: NO_STORE };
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
    } catch (caught) {
      const error = firstSaveError(caught);
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-story-book] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
