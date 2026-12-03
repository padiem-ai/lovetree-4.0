// 첫 화면 카드로 올릴 내 순간 고르기 — 순수 계산만 한다.
// 2026-11-08 대표 지시: 사진·영상 썸네일이 있는 순간만 카드로 쓰고, 글만 있는 순간은 최대 2장.
// 썸네일은 저장된 값 중 data: 이미지와 같은 출처 경로만 인정한다. 단 내 기록(서버 기록·로그인
// 소유자)의 YouTube 순간은 #330과 같은 판정(autoLoad)으로 ytimg 썸네일 카드를 처음부터 만든다
// (2026-11-10 CTO 결정, lovetree-4.0 #340) — 판정·주소는 LTMedia 한 벌을 재사용한다.
import { thumbnailCandidates } from '../public/v41/thumb-fallback.mjs';
// #368 3차: 첫 화면 순간 목록의 날짜 표기도 같은 한 벌(formatDisplayDate)을 따른다. 스타일은 프레임 속성(셸이 심는다).
import { formatDisplayDate } from '../public/v41/book-usability.mjs';
export const ltDateStyle = () => {
  try {
    const attr = document.documentElement.getAttribute('data-lt-date-style');
    if (attr) return attr;
    const cached = localStorage.getItem('lt41.dateStyle');
    if (cached) return cached;
  } catch {}
  return 'dot';
};
// 첫 화면(궤도)은 날짜 표기가 바뀌면 문서를 다시 띄워야 한다. 그런데 셸은 프레임이 뜰 때마다(1.6초 뒤 한 번 더)
// 같은 값을 lt41-date-style로 보낸다 — 받을 때마다 새로고침하면 끝없이 이어진다(2026-11-12 본 주소 사고, 초당 6회).
// 다시 띄우는 조건 둘: ① 지금 그려진 값과 다르다 ② 기기 미러(lt41.dateStyle)가 이미 그 값이다(다시 뜨면 새 값으로
// 그려진다는 보장). 저장소를 못 쓰는 창(mirror 없음)이나 셸이 계정 값을 아직 못 읽고 기본값을 보낸 경우는 그대로 둔다.
// #481 T6: 날짜 표기 판정은 셸과 같은 한 벌(public/v41/book-usability.mjs)을 쓴다 — 두 곳에 적지 않는다.
export { dateStyleOf, shouldReloadForDateStyle } from '../public/v41/book-usability.mjs';
export const HOME_ORBIT_LIMIT = 40;
export const HOME_TEXT_LIMIT = 2;
export const HOME_PHOTO_MIN = 3;

const text = value => (typeof value === 'string' ? value.trim() : '');
export const localImage = (value) => {
  const url = text(value);
  // 원본 데이터는 보존하되 첫 화면 카드에는 안전한 그림 형식만 표시한다.
  if (/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(url)) return url;
  return /^\/(?!\/)/.test(url) ? url : '';
};
const PUBLIC_ORIGINS = new Set(['https://lovetree-4-0.pages.dev', 'https://lovetree.padiem.net']);
const PRIVATE_MEDIA_PATH = /^\/api\/media\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(png|jpg|gif|webp|mp4|webm)$/i;

export function privateMediaKind(value, currentOrigin = globalThis.location?.origin) {
  const raw = text(value);
  if (!raw || !currentOrigin) return null;
  const canonical = globalThis.LTMedia?.describe?.(raw);
  if (canonical?.privateFile && (canonical.kind === 'photo' || canonical.kind === 'video')) {
    const href = canonical.loadUrl || canonical.openUrl;
    if (href) return {href, kind: canonical.kind};
  }
  let url;
  try { url = new URL(raw, currentOrigin); } catch { return null; }
  if (url.username || url.password || url.search || url.hash) return null;
  const sameOrigin = url.origin === currentOrigin;
  const officialAlias = !sameOrigin && PUBLIC_ORIGINS.has(currentOrigin) && PUBLIC_ORIGINS.has(url.origin);
  if (!sameOrigin && !officialAlias) return null;
  const match = PRIVATE_MEDIA_PATH.exec(url.pathname);
  if (!match) return null;
  const ext = match[1].toLowerCase();
  return {href: currentOrigin + url.pathname, kind: ext === 'mp4' || ext === 'webm' ? 'video' : 'photo'};
}
const stamp = (moment) => {
  const value = text(moment?.updatedAt) || text(moment?.createdAt);
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : 0;
};
const imageCandidates = moment => [
  moment?.mediaMetadata?.thumbnail,
  moment?.mediaMetadata?.poster,
  moment?.mediaMetadata?.image,
  moment?.attachment?.url,
  moment?.media?.url,
];
const mediaImage = (moment, currentOrigin) => {
  for (const value of imageCandidates(moment)) {
    const local = localImage(value);
    if (local) return local;
    const privateMedia = privateMediaKind(value, currentOrigin);
    if (privateMedia?.kind === 'photo') return privateMedia.href;
  }
  const privateMedia = privateMediaKind(moment?.url, currentOrigin);
  return privateMedia?.kind === 'photo' ? privateMedia.href : '';
};
const noteOf = moment => text(moment?.note) || text(moment?.memo) || text(moment?.whyNext) || text(moment?.title);

// #1530: a cold signed-in page can have member records before the media context
// is ready. Source alone must not turn an owned YouTube moment into a text card.
export function shouldAutoLoadHomeYoutube({ loggedIn = false, source = '', readOnly = false } = {}) {
  return loggedIn === true && readOnly !== true && !['share', 'visit', 'example', 'file'].includes(source);
}

export function cardOf(treeId, moment, currentOrigin, youtube = null) {
  const image = mediaImage(moment, currentOrigin);
  const video = !image && privateMediaKind(moment?.url, currentOrigin)?.kind === 'video';
  // #330 판정 재사용: 내 기록(서버 기록·로그인 소유자)만 YouTube 썸네일을 처음부터 카드로 쓴다.
  // 썸네일 주소는 LTMedia.describe의 loadUrl 한 벌에서 온다 — 새로 만들지 않는다(quick-add와 같은 규칙).
  const media = (!image && youtube?.auto) ? youtube.describe?.(text(moment?.url)) : null;
  const ytCandidates = (!image && youtube?.auto)
    ? thumbnailCandidates(moment, { autoLoad: true, currentOrigin }).filter(value => !/^data:image\/svg\+xml(?:;|,)/i.test(value))
    : [];
  const thumb = ytCandidates[0] || (media?.kind === 'youtube' && media.loadUrl ? media.loadUrl : '');
  const thumbCandidates = image ? [image] : ytCandidates;
  return {
    ...moment,
    key: `${treeId}/${text(moment?.id)}`,
    source: 'mine',
    treeId,
    id: text(moment?.id),
    title: text(moment?.title),
    date: text(formatDisplayDate(moment?.date, ltDateStyle())),
    rawDate: text(moment?.date || moment?.createdAt || ''),
    emotion: text(moment?.emotion),
    note: noteOf(moment),
    image: image || thumb,
    thumbCandidates,
    type: image ? 'photo' : (thumb || video) ? 'video' : 'memo',
    // 궤도 렌더러가 재생 표시를 붙일 때만 보는 표시자다. 저장 값이 보낸 같은 이름 값은 덮어쓴다.
    youtubeThumb: thumb ? true : false,
    // orbitRecords는 createdAt 내림차순이므로 최근 수정 순서를 그대로 옮긴다.
    createdAt: new Date(stamp(moment) || 0).toISOString(),
  };
}

// 카드 후보가 될 수 있는 순간(트리 안 순서대로, 같은 순간은 첫 것만)을 최근 순으로 늘어놓는다. 아직 판정(cardOf)은 하지 않는다.
// 최근 순서는 카드의 createdAt(= stamp를 날짜 글자로 쓴 값)을 다시 읽은 값과 같은 stamp로 정한다. 같으면 트리·순간 순서를 지킨다(안정 정렬).
function recentMoments(context) {
  const trees = Array.isArray(context?.trees) ? context.trees : (context?.tree ? [context.tree] : []);
  const list = [], seen = new Set();
  for (const tree of trees) {
    const treeId = text(tree?.id);
    if (!treeId || !Array.isArray(tree.moments)) continue;
    for (const moment of tree.moments) {
      const id = text(moment?.id);
      if (!id || !text(moment?.title)) continue;
      const key = `${treeId}/${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ treeId, moment, at: stamp(moment) });
    }
  }
  return list.sort((a, b) => b.at - a.at);
}

// 사진·영상 카드는 최근 순으로 limit장, 글 카드는 최근 순으로 최대 textLimit장(기본은 limit장).
// #1871: 예전에는 모든 순간을 cardOf로 판정한 뒤 정렬해 잘랐다(순간 15,000개에서 약 0.4초). 최근 순서를 먼저 정하고 필요한 만큼만 판정한다 —
// 결과(어떤 카드가 어떤 순서로 나오는지)는 같다. fillOnly는 글 카드를 사진·영상 카드가 limit장에 못 미칠 때 빈자리를 채우는 데만 쓸 때다:
// 사진·영상 카드가 limit장 차면 글 카드는 쓰이지 않으므로 더 찾지 않는다(첫 화면 궤도 구성이 이렇게 쓴다).
export function homeMomentCards(context, limit = HOME_ORBIT_LIMIT, currentOrigin = globalThis.location?.origin, youtube = null, { textLimit = limit, fillOnly = false } = {}) {
  const photos = [], memos = [];
  for (const { treeId, moment } of recentMoments(context)) {
    if (photos.length >= limit && (fillOnly || memos.length >= textLimit)) break;
    const card = cardOf(treeId, moment, currentOrigin, youtube);
    if (card.image) { if (photos.length < limit) photos.push(card); }
    else if (memos.length < textLimit) memos.push(card);
  }
  return { photos: photos.slice(0, limit), memos: memos.slice(0, Math.min(limit, textLimit)) };
}
