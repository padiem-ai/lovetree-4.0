import { safePublicThumbnail } from '../public/v41/public-thumbnail.mjs';
import { normalizePrefs, normalizeMomentSource } from '../public/v41/domain.mjs';
import { youtubeIdFrom } from '../public/v41/youtube-id.mjs';
import { groupableAutoTags } from '../public/v41/video-auto-tags.mjs';

export const PUBLIC_REACTION_KINDS = Object.freeze(['heart', 'like', 'love', 'laugh', 'wow', 'sad', 'angry']);
export const PUBLIC_TREE_FIELDS = Object.freeze(['id', 'subject', 'title', 'openView', 'coverMomentId', 'coverDesign', 'coverMode', 'coverScene', 'createdAt', 'updatedAt', 'moments', 'paths']);
export const PUBLIC_MOMENT_FIELDS = Object.freeze(['id', 'parentId', 'title', 'note', 'emotion', 'date', 'url', 'mediaMetadata', 'startSeconds', 'endSeconds', 'relation', 'links', 'x', 'y', 'rot', 'pinStyle', 'cardStyle', 'color', 'keywords', 'importedFrom', 'createdAt', 'autoTags', 'platform', 'videoId']);
export const PUBLIC_PATH_FIELDS = Object.freeze(['id', 'title', 'reflection', 'momentIds', 'createdAt', 'updatedAt']);
export const PUBLIC_MEDIA_FIELDS = Object.freeze(['title', 'channel', 'source', 'thumbnail', 'vertical', 'width', 'height']);

export const PUBLIC_VISIT_PREFS = Object.freeze(['theme', 'dateStyle', 'titleDisplay', 'bookDisplay', 'shelfView', 'treeChipOrder']);
// 연결 까닭 가운데 고르는 값. 이 글과 같으면 영상만에도 남긴다. 그 밖은 주인이 적은 글이다.
export const VIDEO_RELATION_PRESETS = new Set(['이어', '같은 무대']);

export function stripVideoOwnerText(tree) {
  if (!tree || typeof tree !== 'object') return tree;
  for (const key of ['intro', 'bookOpening', 'shareLine']) delete tree[key];
  if (Array.isArray(tree.moments)) {
    for (const moment of tree.moments) {
      if (!moment || typeof moment !== 'object') continue;
      moment.note = '';
      const relation = typeof moment.relation === 'string' ? moment.relation.trim() : '';
      moment.relation = VIDEO_RELATION_PRESETS.has(relation) ? relation : '';
    }
  }
  if (Array.isArray(tree.paths)) {
    for (const path of tree.paths) if (path && typeof path === 'object') path.reflection = '';
  }
  return tree;
}

export function projectPublicVisitPrefs(value, shelfShareIds) {
  const prefs = normalizePrefs(value);
  prefs.treeChipOrder = prefs.treeChipOrder.filter(id => shelfShareIds.has(id)).map(id => shelfShareIds.get(id));
  return Object.fromEntries(PUBLIC_VISIT_PREFS.map(key => [key, prefs[key]]));
}

const text = value => typeof value === 'string' ? value : '';
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

// #2344: 순간 단위 비공개 표식. 제품에서는 만들 수 없으나, 저장본에 들어온 표식은 공개 투영에서 순간 자체를 뺀다.
// 미디어 주소 규칙(/api/media/)은 별도다 — 그 순간은 남기고 주소만 비운다(projectPublicMoment).
export function isPrivateMoment(moment) {
  return !!moment && (moment.visibility === 'private' || moment.public === false || moment.private === true);
}

export function isPrivateMediaUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  try { return new URL(value, 'https://lovetree.invalid').pathname.startsWith('/api/media/'); }
  catch { return true; }
}

function publicMediaMetadata(metadata, url) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return undefined;
  const out = {};
  for (const key of ['title', 'channel']) if (typeof metadata[key] === 'string') out[key] = metadata[key];
  if (!isPrivateMediaUrl(url)) {
    // 원본 출처는 보관용 값이다. 공개 출처는 실제 공개 링크에서만 얻는다.
    try { const parsed = new URL(url); if (['http:', 'https:'].includes(parsed.protocol) && parsed.hostname) out.source = parsed.hostname; } catch {}
  }
  const thumbnail = safePublicThumbnail(metadata.thumbnail);
  if (thumbnail) out.thumbnail = thumbnail;
  if (typeof metadata.vertical === 'boolean') out.vertical = metadata.vertical;
  for (const key of ['width', 'height']) {
    const value = number(metadata[key]);
    if (value !== null && value >= 0 && value <= 100000) out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

// #2369: 자동 태그는 공개 영상 정보로 만든 전역 태그다 — key·type·label 세 칸만 내보내고 그 밖은 버린다.
const AUTO_TAG_TYPES = new Set(['singer', 'song', 'stage']);
export function cleanPublicAutoTags(tags) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(tags) ? tags : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (Object.keys(item).sort().join(',') !== 'key,label,type') continue;
    const type = typeof item.type === 'string' ? item.type : '';
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    const label = typeof item.label === 'string' ? item.label.trim().replace(/\s+/g, ' ') : '';
    if (!AUTO_TAG_TYPES.has(type) || !new RegExp('^' + type + ':h[0-9a-f]{10}$').test(key)) continue;
    if (!label || label.length > 200 || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, type, label });
  }
  return out;
}

/** #2369: 트리 순간의 영상 id들로 끝난 자동 태그만 한 번에 읽는다. 표가 없거나 비면 빈 지도다.
 *  #2369 후속: 읽는 자리에서 같은 노래 묶음 자격을 거른다 — 영상 제목(미디어 제목 우선, 없으면 순간 제목)에
 *  정규화한 곡명이 들어 있는 노래 태그만 남긴다. 저장된 태그는 바꾸지 않는다. */
export async function loadAutoTagsForMoments(repo, moments) {
  const out = new Map();
  if (!repo || typeof repo.getMany !== 'function') return out;
  const titleById = new Map();
  for (const moment of Array.isArray(moments) ? moments : []) {
    const id = youtubeIdFrom(moment?.url || moment?.externalUrl || '');
    if (!id || titleById.has(id)) continue;
    const title = text(moment?.mediaMetadata?.title) || text(moment?.title);
    if (title) titleById.set(id, title);
    else titleById.set(id, '');
  }
  const ids = [...titleById.keys()];
  if (!ids.length) return out;
  try {
    const rows = await repo.getMany(ids);
    for (const id of ids) {
      const row = rows?.get?.(id);
      if (row?.status !== 'done') continue;
      const tags = groupableAutoTags(cleanPublicAutoTags(row.tags), titleById.get(id) || '');
      if (tags.length) out.set(id, tags);
    }
  } catch { /* 자동 태그는 없어도 공개 읽기는 그대로 둔다 */ }
  return out;
}

export function projectPublicMoment(moment, momentIds, autoTags = null) {
  const out = {
    id: text(moment?.id),
    parentId: moment?.parentId === null ? null : text(moment?.parentId),
    title: text(moment?.title),
    note: text(moment?.note),
    emotion: text(moment?.emotion),
    date: text(moment?.date),
    url: isPrivateMediaUrl(moment?.url) ? '' : text(moment?.url),
    relation: text(moment?.relation),
    links: Array.isArray(moment?.links)
      ? [...new Set(moment.links.filter(id => typeof id === 'string' && (!momentIds || momentIds.has(id))))]
      : [],
    createdAt: text(moment?.createdAt)
  };
  const metadata = publicMediaMetadata(moment?.mediaMetadata, moment?.url);
  if (metadata) out.mediaMetadata = metadata;
  for (const key of ['startSeconds', 'endSeconds']) {
    const value = moment?.[key];
    if (Number.isSafeInteger(value) && value >= 0) out[key] = value;
  }
  // #791: 틱톡 순간의 출처 칸(번호가 온전할 때만 둘이 함께 나간다).
  Object.assign(out, normalizeMomentSource(moment));
  for (const key of ['x', 'y', 'rot']) {
    const value = number(moment?.[key]);
    if (value !== null) out[key] = value;
  }
  for (const key of ['pinStyle', 'cardStyle', 'color']) if (typeof moment?.[key] === 'string') out[key] = moment[key];
  const keywords = Array.isArray(moment?.keywords)
    ? [...new Set(moment.keywords.filter(value => typeof value === 'string' && value.length > 0 && value.length <= 24 && !/[\u0000-\u001f]/.test(value)))].slice(0, 20)
    : [];
  if (keywords.length) out.keywords = keywords;
  const cleanedAutoTags = cleanPublicAutoTags(autoTags);
  if (cleanedAutoTags.length) out.autoTags = cleanedAutoTags;
  if (moment?.importedFrom === 'bookmark' || moment?.importedFrom === 'backup' || moment?.importedFrom === 'playlist') out.importedFrom = moment.importedFrom;
  return out;
}

// #3135: 이미 만든 공개 트리에 자동 태그만 붙인 새 사본. 받은 트리는 고치지 않는다.
export function withAutoTags(tree, autoTagsByVideoId) {
  if (!autoTagsByVideoId?.size) return tree;
  return { ...tree, moments: tree.moments.map(moment => {
    const autoTags = cleanPublicAutoTags(autoTagsByVideoId.get(youtubeIdFrom(moment.url || '')));
    return autoTags.length ? { ...moment, autoTags } : moment;
  }) };
}

// #2351 1단계: 관리자가 숨긴 순간도 공개 투영에서 뺀다. 판정 표(lovetree_community_hidden_moments)를
// 읽는 쪽이 id 집합으로 넘긴다 — 이 함수는 동기 그대로 둔다. 집합이 없으면 아무것도 숨기지 않는다.
export function isHiddenMoment(moment, hiddenIds) {
  return !!moment && !!hiddenIds && typeof hiddenIds.has === 'function' && hiddenIds.has(moment.id);
}

export function projectPublicTree(source, hiddenMomentIds, autoTagsByVideoId = null) {
  // #2344: 비공개 표식 순간은 공개 사본에서 뺀다. 남은 것만으로 id 집합을 만들어 links·경로를 함께 거른다.
  // #2351: 관리자 숨김 순간도 같은 자리에서 뺀다.
  const moments = (Array.isArray(source?.moments) ? source.moments : [])
    .filter(moment => !isPrivateMoment(moment) && !isHiddenMoment(moment, hiddenMomentIds));
  const momentIds = new Set(moments.map(moment => moment?.id).filter(id => typeof id === 'string'));
  // 표지 순간의 id는 남긴 순간에만 둔다 — 빠진 순간 id가 남으면 화면이 없는 표지를 찾는다.
  const keptCoverMomentId = momentIds.has(text(source?.coverMomentId)) ? text(source?.coverMomentId) : '';
  const tree = {
    id: text(source?.id),
    subject: text(source?.subject),
    title: text(source?.title),
    openView: text(source?.openView),
    coverMomentId: keptCoverMomentId,
    coverDesign: text(source?.coverDesign),
    createdAt: text(source?.createdAt),
    updatedAt: text(source?.updatedAt),
    moments: moments.map(moment => projectPublicMoment(
      moment,
      momentIds,
      autoTagsByVideoId?.get?.(youtubeIdFrom(moment?.url || moment?.externalUrl || '')) || null
    ))
  };
  if (typeof source?.coverMode === 'string') tree.coverMode = source.coverMode;
  // #2017: 표지 장면 번호(1~3)만 그대로 내보낸다. 표지 순간이 공개 쪽에서 그릴 수 없으면 화면이 자동 표지로 대신한다.
  if (Number.isInteger(source?.coverScene) && source.coverScene >= 1 && source.coverScene <= 3) tree.coverScene = source.coverScene;
  // 본인 문서의 경로 전체를 내보내지 않는다. 공개 동의한 길과 공개 순간 id만 허용한다.
  // 활성 링크가 없거나 취소된 트리는 공유 접근 검사(loadPublicShare)에서 먼저 막는다.
  if (Array.isArray(source?.paths)) {
    tree.paths = source.paths.filter(path => path?.public === true).map(path => ({
      id: text(path.id),
      title: text(path.title),
      reflection: text(path.reflection),
      momentIds: path.momentIds.filter(id => momentIds.has(id)),
      createdAt: text(path.createdAt),
      updatedAt: text(path.updatedAt)
    }));
  }
  // 보안 점검 2026-12-18: 공개 응답의 출처에는 공개 아이디·제목만 싣는다. 담아 온 원본의 공유 주소(shareId)를
  // 공개로 내보내면, 비공개 트리의 살아 있는 링크로 담아 둔 사본을 공개했을 때 본 누구나 그 링크로 원본 비공개 트리를 열 수 있다.
  const provenance = source?.visitSource;
  if (provenance && typeof provenance.shareId === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(provenance.shareId)) {
    tree.visitSource = {handle:typeof provenance.handle === 'string' ? provenance.handle : '', title:typeof provenance.title === 'string' ? provenance.title : ''};
  }
  return tree;
}

export function projectPublicStats(stats = {}) {
  const out = {
    favorites: number(stats?.favorites) ?? 0,
    hearts: number(stats?.hearts) ?? 0,
    comments: number(stats?.comments) ?? 0,
    favored: stats?.favored === true,
    hearted: stats?.hearted === true,
    reactions: Object.fromEntries(PUBLIC_REACTION_KINDS.map(kind => [kind, number(stats?.reactions?.[kind]) ?? 0])),
    mine: Array.isArray(stats?.mine) ? stats.mine.filter(kind => PUBLIC_REACTION_KINDS.includes(kind)) : []
  };
  if (Object.hasOwn(stats || {}, 'weeklyFavorites')) out.weeklyFavorites = number(stats?.weeklyFavorites) ?? 0;
  return out;
}

export function projectPublicMomentStats(stats = {}) {
  return {
    hearts: number(stats?.hearts) ?? 0,
    aiHearts: number(stats?.aiHearts) ?? 0,
    comments: number(stats?.comments) ?? 0,
    hearted: stats?.hearted === true
  };
}
