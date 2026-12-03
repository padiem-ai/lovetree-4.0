import { coverModeOf } from '../src/domain.js';
import { parseTag, tagKey, isChannelLikeArtist } from '../public/v41/tags.mjs';
import { isVerticalMoment, youtubeIdFrom, youtubeStageThumbUrl } from '../public/v41/youtube-id.mjs';
import { safePublicThumbnail } from '../public/v41/public-thumbnail.mjs';
import { projectSharedTreeFromScan } from './share-service.js';

const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function cardFields(tree, share) {
  const cover = tree.moments.find(moment => moment.id === tree.coverMomentId)
    || tree.moments.find(moment => moment.id === share.entryMomentId)
    || tree.moments[0];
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
    const firstVideo = tree.moments.find(moment => youtubeIdFrom(moment.url || moment.externalUrl));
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
    artistNames: [],
    entryMomentId: share.entryMomentId,
    view: share.view,
    cover: {
      momentId: cover.id, title: cover.title || tree.title, url: coverUrl,
      thumbnailUrl, type, vertical, emotion: cover.emotion || ''
    }
  };
}

export function buildDiscoverSummary(scan, share) {
  let tree;
  try { tree = projectSharedTreeFromScan(scan, share.treeId).tree; }
  catch { return null; }
  if (!tree.moments.length) return null;
  const card = cardFields(tree, share);
  const artistNames = new Map();
  const searchTerms = [];
  for (const [index, moment] of tree.moments.entries()) {
    if (index < 200) searchTerms.push(clean(moment.title, 120), clean(moment.mediaMetadata?.title, 120));
    for (const raw of Array.isArray(moment.keywords) ? moment.keywords : []) {
      const parsed = parseTag(raw);
      if (!parsed) continue;
      if (index < 200) searchTerms.push(parsed.value);
      if (parsed.kindId !== 'artist' || isChannelLikeArtist(parsed.value)) continue;
      const key = tagKey(parsed.value);
      if (!artistNames.has(key)) artistNames.set(key, parsed.value);
    }
  }
  const searchTermsText = searchTerms.filter(Boolean).join(' ');
  card.artistNames = [...artistNames.values()].map(name => [name, name]);
  const searchText = (card.title + ' ' + card.subject + ' ' + card.summary + ' ' + searchTermsText).toLocaleLowerCase('ko-KR');
  return { card, searchTermsText, searchText, artistNames };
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
