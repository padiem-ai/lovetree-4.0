import { coverModeOf } from '../public/v41/domain.mjs';
import { parseTag, tagKey, isChannelLikeArtist } from '../public/v41/tags.mjs';
import { isVerticalMoment, youtubeIdFrom, youtubeStageThumbUrl } from '../public/v41/youtube-id.mjs';
import { safePublicThumbnail } from '../public/v41/public-thumbnail.mjs';
import { videoShelfCover } from './share-service.js';
import { isPrivateMediaUrl, isPrivateMoment, projectPublicMoment, stripVideoOwnerText } from './public-projection.js';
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

// #2543: 지도는 저장된 자리를 우선하고, 자리가 없는 순간은 연결(parentId·links)을 따라 자동으로
// 놓는다(BFS 나무 배치, 일부만 있으면 중심 둘레). 점이 하나뿐이면 가운데 점 하나다. 선은 실제 양 끝
// 점 번호(edges)로 잇는다.
function mapPreview(moments) {
  const connections = new Set();
  const indexById = new Map(moments.map((moment, index) => [moment?.id, index]));
  const adjacency = moments.map(() => []);
  const addConnection = (a, b) => {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || a < 0 || b < 0) return;
    const key = a < b ? a + ':' + b : b + ':' + a;
    if (connections.has(key)) return;
    connections.add(key);
    adjacency[a].push(b);
    adjacency[b].push(a);
  };
  moments.forEach((moment, index) => {
    const parent = indexById.get(moment?.parentId);
    if (parent !== undefined) addConnection(index, parent);
    for (const targetId of (Array.isArray(moment?.links) ? moment.links : [])) {
      const target = indexById.get(targetId);
      if (target !== undefined) addConnection(index, target);
    }
  });
  const bfsOrder = start => {
    const order = [];
    const seen = new Set();
    const queue = [start];
    while (queue.length) {
      const current = queue.shift();
      if (current < 0 || seen.has(current)) continue;
      seen.add(current);
      order.push(current);
      for (const next of adjacency[current]) if (!seen.has(next)) queue.push(next);
    }
    for (let i = 0; i < moments.length; i++) if (!seen.has(i)) order.push(i);
    return order;
  };
  const storedAt = index => {
    const moment = moments[index];
    const x = Number(moment?.x);
    const y = Number(moment?.y);
    return Number.isFinite(x) && Number.isFinite(y) ? {x, y} : null;
  };
  const storedIndexes = moments.map((_, index) => index).filter(index => storedAt(index));
  let chosen;
  let points;
  if (moments.length === 1) {
    chosen = [0];
    points = [{x: 0.5, y: 0.5}];
  } else if (storedIndexes.length) {
    // 저장된 점은 종전 상대 배치 그대로 두고(고른 점들 사이의 상대 위치), 나머지는 연결 순서로 남은 자리를 둘레에 채운다.
    const stored = storedIndexes.slice(0, MAP_POINT_LIMIT).map(index => storedAt(index));
    const left = Math.min(...stored.map(point => point.x));
    const top = Math.min(...stored.map(point => point.y));
    const width = Math.max(...stored.map(point => point.x)) - left;
    const height = Math.max(...stored.map(point => point.y)) - top;
    const relative = (value, min, span) => span ? Math.round((value - min) / span * 100) / 100 : 0.5;
    const byIndex = new Map(storedIndexes.slice(0, MAP_POINT_LIMIT).map((index, order) => [index, {
      x: relative(stored[order].x, left, width), y: relative(stored[order].y, top, height)
    }]));
    const rest = bfsOrder(storedIndexes[0]).filter(index => !byIndex.has(index));
    chosen = [...storedIndexes, ...rest].slice(0, MAP_POINT_LIMIT);
    const autoSlot = new Map(rest.slice(0, Math.max(0, MAP_POINT_LIMIT - storedIndexes.length))
      .map((index, slot, slots) => [index, slot * (Math.PI * 2 / slots.length)]));
    points = chosen.map(index => {
      if (byIndex.has(index)) return byIndex.get(index);
      const angle = autoSlot.get(index) ?? 0;
      return {x: Math.round((0.5 + Math.cos(angle) * 0.3) * 100) / 100, y: Math.round((0.5 + Math.sin(angle) * 0.3) * 100) / 100};
    });
  } else {
    // 저장된 자리가 하나도 없으면 연결을 따라 깊이별(BFS) 나무 모양으로 놓는다.
    chosen = bfsOrder(0).slice(0, MAP_POINT_LIMIT);
    const depth = new Map();
    const layers = [];
    const queue = [0];
    depth.set(0, 0);
    while (queue.length) {
      const current = queue.shift();
      const level = depth.get(current);
      (layers[level] ||= []).push(current);
      for (const next of adjacency[current]) {
        if (!depth.has(next)) { depth.set(next, level + 1); queue.push(next); }
      }
    }
    for (const start of chosen) {
      if (depth.has(start)) continue;
      const base = layers.length;
      const localLayers = [];
      const localQueue = [start];
      depth.set(start, base);
      while (localQueue.length) {
        const current = localQueue.shift();
        const level = depth.get(current) - base;
        (localLayers[level] ||= []).push(current);
        for (const next of adjacency[current]) {
          if (!depth.has(next)) { depth.set(next, base + level + 1); localQueue.push(next); }
        }
      }
      localLayers.forEach((layer, offset) => { layers[base + offset] = [...(layers[base + offset] || []), ...layer]; });
    }
    const maxDepth = layers.length - 1;
    const byIndex = new Map();
    layers.forEach((layer, level) => {
      const y = maxDepth === 0 ? 0.5 : 0.18 + 0.64 * (level / maxDepth);
      layer.forEach((index, position) => {
        byIndex.set(index, {x: Math.round(((position + 1) / (layer.length + 1)) * 100) / 100, y: Math.round(y * 100) / 100});
      });
    });
    points = chosen.map(index => byIndex.get(index) || {x: 0.5, y: 0.5});
    // #2543 후속: 한 줄로 이어진 트리는 세로로 뭉치지 않게 가로로 펼치고, 어떤 모양이든 칸 대부분을 쓰게 맞춘다.
    if (layers.every(layer => layer.length <= 1) && points.length >= 2) {
      points = points.map((_, order) => ({x: Math.round((0.06 + 0.88 * (order / (points.length - 1))) * 100) / 100, y: 0.5}));
    } else if (points.length >= 2) {
      const stretch = (values, lo, hi) => {
        const min = Math.min(...values), max = Math.max(...values), span = max - min;
        return span ? values.map(value => Math.round((lo + (hi - lo) * (value - min) / span) * 100) / 100) : values;
      };
      const xs = stretch(points.map(point => point.x), 0.08, 0.92);
      const ys = stretch(points.map(point => point.y), 0.12, 0.88);
      points = points.map((_, order) => ({x: xs[order], y: ys[order]}));
    }
  }
  const pointIndex = new Map(chosen.map((index, order) => [index, order]));
  const edges = [...connections]
    .map(key => key.split(':').map(Number))
    .filter(([a, b]) => pointIndex.has(a) && pointIndex.has(b))
    .map(([a, b]) => ({from: pointIndex.get(a), to: pointIndex.get(b)}));
  return {momentCount: moments.length, connectionCount: connections.size, points, edges};
}

function discoverHiddenIds(hiddenMomentIds, share) {
  if (!hiddenMomentIds) return null;
  if (hiddenMomentIds instanceof Map) return hiddenMomentIds.get(`${share.subjectId}\0${share.treeId}`) || null;
  if (typeof hiddenMomentIds.has === 'function') return hiddenMomentIds;
  return null;
}

function withoutVideoNotes(tree, share) {
  if (share?.mode !== 'video' || !tree || typeof tree !== 'object') return tree;
  const copy = {
    ...tree,
    moments: Array.isArray(tree.moments) ? tree.moments.map(moment => moment && typeof moment === 'object' ? { ...moment } : moment) : [],
    paths: Array.isArray(tree.paths) ? tree.paths.map(path => path && typeof path === 'object' ? { ...path } : path) : tree.paths
  };
  return stripVideoOwnerText(copy);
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
  if (!forPreview) return withoutVideoNotes(hiddenIds?.size ? { ...source, moments: source.moments.filter(moment => !isHidden(moment)) } : source, share);

  // 공개 사본은 비공개 첨부 주소와 원본의 공개 표식을 지운다. 미리보기에서는 해당 순간 자체를 뺀다.
  const original = scan.originals?.get(share.treeId) ?? source;
  const privateIds = new Set(hiddenIds || []);
  for (const moment of original.moments) {
    if (privateMoment(moment)) privateIds.add(moment.id);
  }
  return withoutVideoNotes(privateIds.size
    ? { ...source, moments: source.moments.filter(moment => !privateIds.has(moment.id)) }
    : source, share);
}

export function discoverPreview(tree, view) {
  if (view === 'shelf') {
    const cover = videoShelfCover(tree);
    const scene = Number(/\/mq([123])\.jpg(?:[?#]|$)/.exec(cover?.thumbnailUrl || '')?.[1] || 0);
    return { title: previewText(tree.title, 60), videoId: previewVideoId(cover?.url), scene };
  }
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
