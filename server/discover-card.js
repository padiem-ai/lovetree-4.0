import { coverModeOf } from '../public/v41/domain.mjs';
import { parseTag, tagKey, isChannelLikeArtist } from '../public/v41/tags.mjs';
import { isVerticalMoment, youtubeIdFrom, youtubeStageThumbUrl } from '../public/v41/youtube-id.mjs';
import { safePublicThumbnail } from '../public/v41/public-thumbnail.mjs';
import { videoShelfCover } from './share-service.js';
import { isPrivateMediaUrl, isPrivateMoment, projectPublicMoment } from './public-projection.js';
import { DISCOVER_MIN_MOMENTS } from './db/social-visibility-sql.js';

export const DISCOVER_VIEWS = new Set(['tree', 'shelf', 'board', 'map']);
export const DISCOVER_SHELF_LIMIT = 4;
const BOARD_LIMIT = 4;
const MAP_POINT_LIMIT = 6;

const previewText = (value, limit) => Array.from(value.trim()).slice(0, limit).join('');
const previewVideoId = url => youtubeIdFrom(url) || null;

const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export function discoverCardFields(tree, share, view = null) {
  const entryMomentId = view && !tree.moments.some(moment => moment.id === share.entryMomentId)
    ? tree.moments[0]?.id ?? null : share.entryMomentId;
  const chosen = tree.moments.find(moment => moment.id === tree.coverMomentId)
    || tree.moments.find(moment => moment.id === entryMomentId)
    || tree.moments[0];
  const cover = chosen ? projectPublicMoment(chosen) : { id: '', title: tree.title };
  const youtubeId = youtubeIdFrom(cover.url || cover.externalUrl);
  const safeCoverThumbnail = safePublicThumbnail(cover.mediaMetadata?.thumbnail);
  const youtubeThumbnail = youtubeStageThumbUrl(youtubeId || youtubeIdFrom(safeCoverThumbnail), 'mqdefault')
    || safeCoverThumbnail;
  const isMomentCover = coverModeOf(tree) === 'moment';
  const coverUrl = isMomentCover ? cover.url || '' : '';
  const coverImageUrl = /\.(?:png|jpe?g|gif|webp|avif)(?:$|[?#])/i.test(coverUrl)
    ? safePublicThumbnail(coverUrl) : '';
  let type = youtubeId ? 'youtube' : cover.type || '';
  let vertical = ['video', 'youtube'].includes(type) && isVerticalMoment(cover);
  let thumbnailUrl = isMomentCover
    ? type === 'youtube' ? youtubeThumbnail : safeCoverThumbnail || coverImageUrl
    : '';
  // 명시 표지에서 공개할 그림이 없으면 첫 영상의 썸네일을 쓴다(#425, #887).
  if (!thumbnailUrl) {
    const firstVideo = tree.moments.find(moment => youtubeIdFrom(moment.url) && !isPrivateMediaUrl(moment.url));
    if (firstVideo) {
      thumbnailUrl = youtubeStageThumbUrl(youtubeIdFrom(firstVideo.url || firstVideo.externalUrl), 'mqdefault') || '';
      if (thumbnailUrl) {
        type = 'youtube';
        vertical = isVerticalMoment(firstVideo);
      }
    }
  }
  return {
    title: tree.title,
    subject: tree.subject,
    summary: clean(cover.note, 160),
    emotions: [...new Set(tree.moments.map(moment => moment.emotion).filter(Boolean))],
    momentCount: tree.moments.length,
    entryMomentId,
    view: share.view,
    cover: {
      momentId: cover.id, title: cover.title || tree.title, url: coverUrl,
      thumbnailUrl, type, vertical, emotion: cover.emotion || ''
    }
  };
}

function privateMoment(moment) {
  // #2344: 표식 판정은 공개 투영과 한 벌이다. 미리보기 규칙(미디어 주소만이어도 뺀다)은 그대로 둔다.
  return isPrivateMoment(moment)
    || isPrivateMediaUrl(moment.url) || isPrivateMediaUrl(moment.externalUrl)
    || isPrivateMediaUrl(moment.mediaMetadata?.thumbnail);
}

function mapPreview(moments) {
  const ids = new Set(moments.map(moment => moment.id));
  const connections = new Set();
  for (const { id, parentId, links } of moments) {
    for (const end of [parentId, ...links]) {
      if (end !== id && ids.has(end)) connections.add(id < end ? id + ':' + end : end + ':' + id);
    }
  }
  const placed = moments.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)).slice(0, MAP_POINT_LIMIT);
  const xs = placed.map(({ x }) => x), ys = placed.map(({ y }) => y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  const relative = (value, min, span) => span ? Math.round((value - min) / span * 100) / 100 : 0.5;
  return {
    momentCount: moments.length, connectionCount: connections.size,
    points: placed.map(({ x, y }) => ({ x: relative(x, left, width), y: relative(y, top, height) }))
  };
}

function discoverHiddenIds(hiddenMomentIds, share) {
  if (!hiddenMomentIds) return null;
  if (hiddenMomentIds instanceof Map) return hiddenMomentIds.get(`${share.subjectId}\0${share.treeId}`) || null;
  if (typeof hiddenMomentIds.has === 'function') return hiddenMomentIds;
  return null;
}

function discoverTree(scan, share, forPreview, hiddenMomentIds = null) {
  const source = scan?.state?.trees?.find(tree => tree.id === share.treeId);
  if (!source) return null;
  const hiddenIds = discoverHiddenIds(hiddenMomentIds, share);
  const isHidden = moment => !!hiddenIds && hiddenIds.has(moment.id);
  // #2344: 소개 기준 개수는 보이는(표식 없는) 순간 수다 — 원본 전체 개수로 세면 표식만 든 트리도 소개된다.
  // #2351: 관리자 숨김 순간도 같은 기준으로 뺀다.
  const visibleCount = source.moments.filter(moment => !isPrivateMoment(moment) && !isHidden(moment)).length;
  if (visibleCount < (forPreview ? DISCOVER_MIN_MOMENTS : 1)) return null;
  if (!forPreview) return hiddenIds?.size ? { ...source, moments: source.moments.filter(moment => !isHidden(moment)) } : source;

  // 공개 사본은 비공개 첨부 주소와 원본의 공개 표식을 지운다. 미리보기에서는 해당 순간 자체를 뺀다.
  const original = scan.originals?.get(share.treeId) ?? source;
  const privateIds = new Set(hiddenIds || []);
  for (const moment of original.moments) {
    if (privateMoment(moment)) privateIds.add(moment.id);
  }
  return privateIds.size
    ? { ...source, moments: source.moments.filter(moment => !privateIds.has(moment.id)) }
    : source;
}

export function discoverPreview(tree, view) {
  if (view === 'shelf') return { title: previewText(tree.title, 60), videoId: previewVideoId(videoShelfCover(tree)?.url) };
  if (view === 'board') return { moments: tree.moments.slice(0, BOARD_LIMIT).map(moment => ({
    videoId: previewVideoId(moment.url), emotion: previewText(moment.emotion, 12), note: previewText(moment.note, 80)
  })) };
  return view === 'map' ? mapPreview(tree.moments) : null;
}

export function buildDiscoverViews(scan, share, view = null, hiddenMomentIds = null) {
  const tree = discoverTree(scan, share, true, hiddenMomentIds);
  if (!tree) return null;
  const views = view ? [view] : ['shelf', 'board', 'map'];
  return { card: discoverCardFields(tree, share, true), previews: Object.fromEntries(views.map(name => [name, discoverPreview(tree, name)])) };
}

export function discoverViewFields(shareId, view, preview) {
  // public/v41/selection-location.mjs의 방문 화면 주소. 지도는 map 별칭을 쓴다.
  const visitUrl = shareId && DISCOVER_VIEWS.has(view) ? '#visit/' + encodeURIComponent(shareId) + '/' + view : null;
  return { visitUrl, preview: preview ?? null };
}

export function buildDiscoverSummary(scan, share, { view = null, includeSearch = true, deferCard = false, hiddenMomentIds = null } = {}) {
  const tree = discoverTree(scan, share, Boolean(view), hiddenMomentIds);
  if (!tree) return null;
  const card = deferCard && !includeSearch ? null : discoverCardFields(tree, share, view);
  const artistNames = new Map();
  const searchTerms = includeSearch ? [] : null;
  for (const [index, moment] of tree.moments.entries()) {
    if (searchTerms && index < 200) searchTerms.push(clean(moment.title, 120), clean(moment.mediaMetadata?.title, 120));
    for (const raw of Array.isArray(moment.keywords) ? moment.keywords : []) {
      const parsed = parseTag(raw);
      if (!parsed) continue;
      if (searchTerms && index < 200) searchTerms.push(parsed.value);
      if (parsed.kindId !== 'artist' || isChannelLikeArtist(parsed.value)) continue;
      const key = tagKey(parsed.value);
      if (!artistNames.has(key)) artistNames.set(key, parsed.value);
    }
  }
  const searchText = searchTerms
    ? (card.title + ' ' + card.subject + ' ' + card.summary + ' ' + searchTerms.filter(Boolean).join(' ')).toLocaleLowerCase('ko-KR')
    : '';
  return { card, searchText, artistNames, tree };
}

// JS의 부분 일치는 UTF-16 단위를 본다. 두 단위인 문자가 글자 상한에서 잘린 경우까지
// 대조할 수 있도록 그 단위들을 충돌 없는 유니코드 문자로 바꿔 PostgreSQL에 저장한다.
export function encodeDiscoverSearch(text) {
  return text.replace(/[\uD800-\uDFFF]/g, unit => String.fromCodePoint(0xF0000 + unit.charCodeAt(0) - 0xD800));
}

export function discoverGroupLists(all) {
  const byName = (a, b) => a.value.localeCompare(b.value, 'ko');
  return {
    groups: [...all].sort((a, b) => b.count - a.count || byName(a, b)).slice(0, 8),
    groupsAll: [...all].sort(byName).slice(0, 200)
  };
}
