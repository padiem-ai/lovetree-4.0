import { MSG, postViewMessage } from './frame-messages.mjs';
// #429 1부: 썸네일 내려가기·글 카드·최소 카드 공용 한 벌.
// 순서: [세로 원본 oardefault] → 저장된 썸네일 주소(mediaMetadata.thumbnail)
//      → hqdefault → mqdefault → 모두 회색(120×90)/실패면 글 카드 → 제목도 없으면 최소 카드.
// 썸네일 그림은 우리 서버에 복사하지 않고 주소만 다룬다(저작권 원칙).
import { userTitleText, formatDisplayDate } from './book-usability.mjs';
import { YOUTUBE_HOSTS, YTIMG_HOST, youtubeIdFrom, safeYoutubeThumb, youtubeStageThumbUrl, isVerticalMoment } from './youtube-id.mjs';
import { safeTiktokThumbnail, safeVimeoThumbnail } from './public-thumbnail.mjs';
import { t } from './i18n/index.mjs';
const said = (key, fallback) => { const text = t(key); return text && text !== key ? text : fallback; };

// 유튜브 영상 id 판정은 한 벌(public/v41/youtube-id.mjs)을 쓴다 — 예전 복사본은 지웠다.
// 예전에 여기 있던 이름 그대로 다시 내보낸다(쓰던 곳의 주소가 바뀌지 않게).
export { youtubeIdFrom, safeYoutubeThumb, youtubeStageThumbUrl, isVerticalMoment };

export const GRAY_THUMB_WIDTH = 120;
export const GRAY_THUMB_HEIGHT = 90;
export const VIDEO_UNAVAILABLE_TEXT = '영상을 볼 수 없어요';
export const ADD_TITLE_LABEL = '제목 달기';
const videoUnavailableText = () => said('media.videoUnavailable', VIDEO_UNAVAILABLE_TEXT);
const addTitleText = () => said('media.addTitle', ADD_TITLE_LABEL);

const PUBLIC_ORIGINS = new Set(['https://lovetree-4-0.pages.dev', 'https://lovetree.padiem.net']);
const PRIVATE_PHOTO_PATH = /^\/api\/media\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:png|jpg|gif|webp)$/i;
const EMOTION_TONES = { 설렘: 1, 그리움: 2, 위로: 3, 벅참: 4, 고마움: 5, 즐거움: 6 };

const trimText = (value) => (typeof value === 'string' ? value.trim() : '');
const emotionDisplay = (value) => { const text = trimText(value); return t(text || 'emotion.unpicked'); };
// A-15: 글자 막기 정본(html-escape.mjs) 한 벌 — 쓰던 이름은 그대로 다시 내보낸다.
import { escapeHtml } from './html-escape.mjs';
export { escapeHtml };

export function isVideoMoment(moment) {
  const url = trimText(moment?.url) || trimText(moment?.externalUrl);
  if (youtubeIdFrom(url)) return true;
  if (safeYoutubeThumb(moment?.mediaMetadata?.thumbnail || moment?.mediaMetadata?.thumbnailUrl)) return true;
  if (url) {
    try {
      const parsed = new URL(url, 'https://lovetree.local');
      if (/\.(?:mp4|webm|ogv)$/i.test(decodeURIComponent(parsed.pathname || ''))) return true;
    } catch { /* ignore */ }
  }
  return moment?.type === 'video' || moment?.kind === 'video' || moment?.youtubeThumb === true;
}

/** data: 이미지, 같은 출처 경로, 공식 별칭의 내 보관 사진 주소만 돌려준다. */
export function localOrPrivatePhoto(moment, currentOrigin = globalThis.location?.origin) {
  const check = (value) => {
    const raw = trimText(value);
    if (!raw) return '';
    if (/^data:image\//i.test(raw)) return raw;
    if (/^\/(?!\/)/.test(raw)) {
      if (/^\/api\/media\/.+\.(?:mp4|webm|ogv)$/i.test(raw)) return '';
      return raw;
    }
    if (!currentOrigin) return '';
    let parsed;
    try { parsed = new URL(raw, currentOrigin); } catch { return ''; }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return '';
    const sameOrigin = parsed.origin === currentOrigin;
    const officialAlias = !sameOrigin && PUBLIC_ORIGINS.has(currentOrigin) && PUBLIC_ORIGINS.has(parsed.origin);
    if (!sameOrigin && !officialAlias) return '';
    return PRIVATE_PHOTO_PATH.test(parsed.pathname) ? currentOrigin + parsed.pathname : '';
  };
  const candidates = [
    moment?.image,
    moment?.mediaMetadata?.thumbnail,
    moment?.mediaMetadata?.poster,
    moment?.mediaMetadata?.image,
    moment?.attachment?.url,
    moment?.media?.url,
    moment?.url,
    moment?.externalUrl,
  ];
  for (const value of candidates) {
    const hit = check(value);
    if (hit) return hit;
  }
  return '';
}

/**
 * 썸네일 후보 주소 목록.
 * 1) 내 사진/로컬 그림이 있으면 그 주소부터
 * 2) 내 기록(autoLoad=true)의 YouTube면: [세로 원본 oardefault] → 저장된 썸네일(oEmbed) → hqdefault → mqdefault
 * 3) autoLoad=false 를 넘긴 기록(트리 화면의 예시·파일 기록)이나 비YouTube 링크는 외부 요청 0([])
 */
/** 트리 화면이 카드 그림을 처음부터 보일 기록인가. 내 기록과 공개 감상(방문·공유)은 보이고, 예시·파일 기록은 그대로 누를 때만 요청한다(#327).
 *  #1443(#1943 13번): 방문은 주인 화면 그대로 구경하는 것이라 책·보드·지도·서재처럼 트리 카드에도 그림을 보인다. */
export const treeThumbAutoLoad = (source) => source === 'server' || source === 'share';

export function thumbnailCandidates(moment, { vertical = null, autoLoad = true, currentOrigin = globalThis.location?.origin } = {}) {
  const local = localOrPrivatePhoto(moment, currentOrigin);
  if (!autoLoad) return local ? [local] : [];
  const savedRaw = safeYoutubeThumb(moment?.mediaMetadata?.thumbnail || moment?.mediaMetadata?.thumbnailUrl);
  const url = trimText(moment?.url) || trimText(moment?.externalUrl);
  const videoId = youtubeIdFrom(url) || youtubeIdFrom(savedRaw);
  const isVert = vertical === null ? isVerticalMoment(moment) : !!vertical;
  // 저장 주소가 가로 영상의 oardefault면 없는 주소라 404가 남는다 — hqdefault로 바꾼다.
  const saved = savedRaw && videoId && !isVert && /\/oardefault\.(?:jpg|webp)(?:[?#]|$)/i.test(savedRaw)
    ? youtubeStageThumbUrl(videoId, 'hqdefault')
    : savedRaw;
  const list = local ? [local] : [];
  if (videoId && isVert) list.push(youtubeStageThumbUrl(videoId, 'oardefault'));
  if (saved) list.push(saved);
  // #791: 저장된 틱톡 썸네일(oEmbed, 허용 호스트만). 틱톡은 영상 번호로 그림 주소를 만들 수 없어 저장된 값이 유일한 후보다.
  const tiktokSaved = safeTiktokThumbnail(moment?.mediaMetadata?.thumbnail || moment?.mediaMetadata?.thumbnailUrl);
  if (tiktokSaved) list.push(tiktokSaved);
  // #791 2단계: 저장된 비메오 썸네일(oEmbed, 허용 호스트만)도 같은 자리에 둔다.
  const vimeoSaved = safeVimeoThumbnail(moment?.mediaMetadata?.thumbnail || moment?.mediaMetadata?.thumbnailUrl);
  if (vimeoSaved) list.push(vimeoSaved);
  if (videoId) {
    list.push(youtubeStageThumbUrl(videoId, 'hqdefault'));
    list.push(youtubeStageThumbUrl(videoId, 'mqdefault'));
  }
  return [...new Set(list.filter(Boolean))];
}

/** YouTube 기본 회색 "..." 그림(120×90) 또는 깨진 그림(0) 판정. */
export function isGrayThumbnail({ naturalWidth = 0, naturalHeight = 0 } = {}) {
  const w = Number(naturalWidth);
  const h = Number(naturalHeight);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return true;
  return w === GRAY_THUMB_WIDTH && h === GRAY_THUMB_HEIGHT;
}

/** 오래된 유튜브 4:3 썸네일의 저장용 띠만 빼고, 원본 비율의 파일은 그대로 쓴다. */
export function videoThumbnailSource(img, moment, src = img.currentSrc || img.src) {
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  if (!width || !height) return null;
  const vertical = height > width || (typeof moment === 'boolean' ? moment : isVerticalMoment(moment));
  const padded = safeYoutubeThumb(src) && /\/(?:hqdefault|sddefault)\.(?:jpg|webp)(?:[?#]|$)/i.test(src)
    && Math.abs(width / height - 4 / 3) < .02;
  if (!padded) return [0, 0, width, height];
  const contentWidth = vertical ? height * 9 / 16 : width;
  const contentHeight = vertical ? height : width * 9 / 16;
  return [(width - contentWidth) / 2, (height - contentHeight) / 2, contentWidth, contentHeight];
}

export function drawVideoThumbnail(ctx, image, source, width, height, fit = 'contain') {
  const [, , sw, sh] = source;
  const scale = (fit === 'cover' ? Math.max : Math.min)(width / sw, height / sh);
  const dw = sw * scale, dh = sh * scale;
  ctx.drawImage(image, ...source, (width - dw) / 2, (height - dh) / 2, dw, dh);
}

export function makeVideoThumbnailBackdrop(image, source, reduced = false, detail = 24) {
  const [, , width, height] = source;
  const canvas = image.ownerDocument.createElement('canvas');
  const scale = (reduced ? 1 : detail) / Math.max(width, height);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, ...source, 0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

// 캔버스로 그리는 궤도 카드와 지도 점에도 같은 색의 흐린 대체 배경을 쓴다.
export function drawVideoFallbackBackdrop(ctx, width, height, theme) {
  ctx.fillStyle = theme.getPropertyValue('--lt-stage').trim();
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.globalAlpha = .45;
  const radius = Math.max(width, height) * .7;
  for (const [x, y, tone] of [[.36, .32, '--lt-violet'], [.74, .8, '--lt-gold']]) {
    const glow = ctx.createRadialGradient(width * x, height * y, 0, width * x, height * y, radius);
    glow.addColorStop(0, theme.getPropertyValue(tone).trim());
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

const videoThumbnails = new WeakMap();
const thumbnailFallbacks = new WeakMap();
const thumbnailResults = new WeakMap();
const managedPosters = new WeakSet();
const heldPrivatePhotos = new WeakMap();
const reloadedPrivatePhotos = new WeakMap();
const trashedPrivatePhotos = new Set();
const mountedShadowRoots = new Set();
let photoReload = 0;

function privatePhotoUrl(value) {
  const origin = globalThis.location?.origin;
  const normalized = localOrPrivatePhoto({url:value}, origin);
  if (!normalized) return '';
  try {
    const url = new URL(normalized, origin);
    return url.origin === origin && !url.search && !url.hash && PRIVATE_PHOTO_PATH.test(url.pathname) ? url.href : '';
  } catch { return ''; }
}

// #2823: 휴지통으로 옮긴 자산을 가리키는 사진 자리는 서버에 묻기 전에 보관 상태로 둔다.
// 브라우저가 이미 디코딩해 둔 같은 주소 그림을 메모리 캐시에서 다시 보여 주지 않게 한다.
function trashedPrivateSource(value) {
  if (!trashedPrivatePhotos.size) return '';
  const source = privatePhotoUrl(value);
  if (!source) return '';
  const name = source.slice(source.lastIndexOf('/') + 1);
  return trashedPrivatePhotos.has(name) ? source : '';
}

function holdPrivatePhoto(img, src) {
  if (!heldPrivatePhotos.has(img)) heldPrivatePhotos.set(img, {src, hidden:img.hidden});
  clearVideoThumbnail(img);
  clearThumbnailFallback(img);
  img.hidden = true;
  img.removeAttribute('src');
}

function releasePrivatePhoto(img) {
  const held = heldPrivatePhotos.get(img);
  if (!held) return;
  heldPrivatePhotos.delete(img);
  img.hidden = held.hidden;
}

// Keep the same image slot so a photo restored while the view is open can reappear.
export function refreshPrivatePhoto(name, restored) {
  if (!name) return;
  if (restored) trashedPrivatePhotos.delete(name);
  else trashedPrivatePhotos.add(name);
  const reload = restored ? String(++photoReload) : '';
  for (const root of [globalThis.document, ...mountedShadowRoots]) {
    for (const img of root?.querySelectorAll('img') || []) {
      const held = heldPrivatePhotos.get(img);
      const raw = img.getAttribute('src');
      const reloaded = reloadedPrivatePhotos.get(img);
      const source = held?.src || (reloaded && reloaded.request === raw ? reloaded.source : privatePhotoUrl(raw));
      if (!source.endsWith('/' + name)) continue;
      if (!restored) { holdPrivatePhoto(img, source); continue; }
      releasePrivatePhoto(img);
      delete img.dataset.ltThumbState;
      delete img.dataset.ltThumbSettled;
      delete img.dataset.ltThumbStarted;
      img.dataset.ltCandIndex = '0';
      // A different URL replaces a pre-restore request whose 404 may still be in flight.
      const url = new URL(source);
      url.searchParams.set('lt-restored', reload);
      const request = url.href;
      reloadedPrivatePhotos.set(img, {source, request});
      img.src = request;
    }
  }
}

function clearThumbnailFallback(img) {
  thumbnailFallbacks.get(img)?.remove();
  thumbnailFallbacks.delete(img);
  if (img.classList?.contains('lt-video-thumb-missing')) img.parentElement?.classList.remove('lt-video-thumb');
  img.classList?.remove('lt-video-thumb-missing');
}

function showThumbnailFallback(img, host = img.parentElement) {
  if (!img.ownerDocument?.createElement || !host) return false;
  const cover = img.ownerDocument.createElement('span');
  cover.className = 'lt-video-thumb-fallback';
  cover.setAttribute('role', 'img');
  cover.setAttribute('aria-label', said('media.thumbFailedAria', '썸네일을 불러오지 못했어요'));
  const icon = img.ownerDocument.createElement('span');
  icon.textContent = '▶';
  cover.append(icon);
  host.classList.add('lt-video-thumb');
  host.prepend(cover);
  thumbnailFallbacks.set(img, cover);
  img.classList.add('lt-video-thumb-missing');
  return true;
}

/** 이미 만들어진 이미지도 마크업으로 만든 이미지와 같은 후보 처리에 연결한다. */
export function setThumbnailCandidates(img, candidates, { video = false, vertical = false, onResult } = {}) {
  releasePrivatePhoto(img);
  reloadedPrivatePhotos.delete(img);
  clearVideoThumbnail(img);
  clearThumbnailFallback(img);
  thumbnailResults.delete(img);
  delete img.dataset.ltThumbState;
  delete img.dataset.ltThumbSettled;
  delete img.dataset.ltThumbStarted;
  if (!candidates.length) {
    for (const attr of ['ltCandidates', 'ltCandIndex', 'ltFallbackMode', 'ltThumbVideo', 'ltThumbVertical']) {
      delete img.dataset[attr];
    }
    img.removeAttribute('src');
    return;
  }
  if (!managedPosters.has(img)) {
    managedPosters.add(img);
    img.addEventListener('load', () => applyThumbOutcome(img, {
      naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight
    }));
    img.addEventListener('error', () => applyThumbOutcome(img, {error: true}));
  }
  img.dataset.ltCandidates = JSON.stringify(candidates);
  img.dataset.ltCandIndex = '0';
  img.dataset.ltFallbackMode = 'poster';
  if (video) img.dataset.ltThumbVideo = '';
  else delete img.dataset.ltThumbVideo;
  if (vertical) img.dataset.ltThumbVertical = '';
  else delete img.dataset.ltThumbVertical;
  if (onResult) thumbnailResults.set(img, onResult);
  const trashed = trashedPrivateSource(candidates[0]);
  if (trashed) { holdPrivatePhoto(img, trashed); return; }
  img.src = candidates[0];
}

export function clearVideoThumbnail(img) {
  const previous = videoThumbnails.get(img);
  if (!previous) return;
  previous.backdrop.remove();
  previous.foreground?.remove();
  previous.host.classList.remove('lt-video-thumb');
  img.classList.remove('lt-video-thumb-image', 'lt-video-thumb-source');
  videoThumbnails.delete(img);
}

export function paintVideoThumbnail(img, { vertical = false, force = false } = {}) {
  const host = img.parentElement;
  const src = img.currentSrc || img.src;
  if (!host || !img.ownerDocument || isGrayThumbnail(img) || !(force || safeYoutubeThumb(src))) {
    clearVideoThumbnail(img);
    return;
  }
  clearThumbnailFallback(img);
  const previous = videoThumbnails.get(img);
  if (previous?.src === src && previous.host === host && previous.vertical === vertical) return;
  clearVideoThumbnail(img);
  const source = videoThumbnailSource(img, vertical, src);
  const reduced = img.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion:reduce)').matches;
  const detail = vertical && host.classList.contains('recent-media') ? 96 : 24;
  const backdrop = makeVideoThumbnailBackdrop(img, source, reduced, detail);
  backdrop.className = 'lt-video-thumb-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  host.classList.add('lt-video-thumb');
  img.classList.add('lt-video-thumb-image');
  img.before(backdrop);
  let foreground;
  if (source[0] || source[1]) {
    foreground = img.ownerDocument.createElement('canvas');
    const [, , width, height] = source;
    const scale = Math.min(1, 720 / Math.max(width, height));
    foreground.width = Math.max(1, Math.round(width * scale));
    foreground.height = Math.max(1, Math.round(height * scale));
    foreground.className = 'lt-video-thumb-foreground';
    foreground.setAttribute('aria-hidden', 'true');
    const ctx = foreground.getContext('2d');
    drawVideoThumbnail(ctx, img, source, foreground.width, foreground.height);
    img.after(foreground);
    img.classList.add('lt-video-thumb-source');
  }
  videoThumbnails.set(img, { host, src, vertical, backdrop, foreground });
}

/** 현재 후보 결과(오류 또는 크기)로 다음 단계(유지 / 다음 주소 재시도 / 글·최소 카드 내려감)를 정한다. */
export function nextThumbnailStep(candidates, index = 0, { error = false, naturalWidth = 0, naturalHeight = 0 } = {}) {
  const list = Array.isArray(candidates) ? candidates.filter(Boolean) : [];
  const at = Math.max(0, Number.isInteger(index) ? index : Number(index) || 0);
  if (!list.length) return { status: 'fallback', src: '', index: 0 };
  if (!error && at < list.length && !isGrayThumbnail({ naturalWidth, naturalHeight })) {
    return { status: 'ok', src: list[at], index: at };
  }
  if (at + 1 < list.length) {
    return { status: 'retry', src: list[at + 1], index: at + 1 };
  }
  return { status: 'fallback', src: '', index: list.length };
}

export function siteNameOf(value) {
  const raw = trimText(value);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    const host = parsed.hostname.toLowerCase();
    if (YOUTUBE_HOSTS.has(host) || YTIMG_HOST.test(host)) return 'YouTube';
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function emotionToneOf(emotion) {
  const value = trimText(emotion);
  if (!value) return 1;
  if (EMOTION_TONES[value]) return EMOTION_TONES[value];
  let hash = 0;
  for (const ch of value) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return (hash % 6) + 1;
}

/** 처음부터 썸네일 후보가 없을 때 글 카드·최소 카드로 그려야 하는지 판정한다(일반 사용자 메모는 기존 종이 유지). */
export function needsFallbackCard(moment, { autoLoad = true, currentOrigin = globalThis.location?.origin } = {}) {
  if (thumbnailCandidates(moment, { autoLoad, currentOrigin }).length > 0) return false;
  const url = trimText(moment?.url) || trimText(moment?.externalUrl);
  if (url) return true;
  const mine = userTitleText(moment);
  const video = trimText(moment?.mediaMetadata?.title);
  const channel = trimText(moment?.mediaMetadata?.channel || moment?.mediaMetadata?.authorName);
  const note = trimText(moment?.note) || trimText(moment?.memo);
  return !mine && !video && !channel && !note;
}

/**
 * 모든 썸네일이 회색/실패이거나 썸네일이 없을 때의 카드 정보.
 * - 제목(사용자 제목 → 저장된 영상 제목·채널)이 있으면 글 카드(kind: 'text')
 * - 제목도 없으면 최소 카드(kind: 'minimal', 사이트 이름 + 저장 날짜 + 감정 색 + "제목 달기")
 */
export function fallbackCardData(moment, { writable = false, videoUnavailable = null, dateStyle } = {}) {
  const mine = userTitleText(moment);
  const video = trimText(moment?.mediaMetadata?.title);
  const channel = trimText(moment?.mediaMetadata?.channel || moment?.mediaMetadata?.authorName);
  const rawEmotion = trimText(moment?.emotion);
  const tone = emotionToneOf(rawEmotion);
  const emotion = emotionDisplay(rawEmotion);
  const date = formatDisplayDate(moment?.date || moment?.createdAt || '', dateStyle);
  const url = trimText(moment?.url) || trimText(moment?.externalUrl);
  const rawSource = trimText(moment?.domain) || trimText(moment?.source);
  const siteName = siteNameOf(url)
    || (rawSource && !/예시|기록|보관함/.test(rawSource) ? rawSource.replace(/^www\./i, '') : '')
    || said('media.linkFallback', '링크');
  const isVideo = videoUnavailable !== null ? !!videoUnavailable : isVideoMoment(moment);

  if (mine || video || channel) {
    const title = mine || video || channel;
    const sub = mine
      ? [video, channel].filter(Boolean).join(' · ')
      : (video ? channel : '');
    return {
      kind: 'text',
      title,
      sub,
      emotion,
      tone,
      date,
      siteName,
      notice: isVideo ? videoUnavailableText() : '',
      canAddTitle: false,
    };
  }

  return {
    kind: 'minimal',
    title: '',
    sub: '',
    emotion,
    tone,
    date,
    siteName,
    notice: isVideo ? videoUnavailableText() : '',
    canAddTitle: !!writable,
  };
}

/** 글 카드·최소 카드 공통 마크업. <button> 안에도 안전하게 들어가도록 제목 달기는 role="button"을 쓴다. */
export function fallbackCardMarkup(moment, {
  writable = false,
  videoUnavailable = null,
  variant = 'card',
  momentId = '',
  treeId = '',
  dateStyle,
} = {}) {
  const info = fallbackCardData(moment, { writable, videoUnavailable, dateStyle });
  const id = trimText(momentId) || trimText(moment?.id);
  const tid = trimText(treeId) || trimText(moment?.treeId);
  const action = info.canAddTitle && id
    ? `<span class="lt-fallback-action" role="button" tabindex="0" data-lt-title-edit="${escapeHtml(id)}"${tid ? ` data-lt-tree-id="${escapeHtml(tid)}"` : ''}>${escapeHtml(addTitleText())}</span>`
    : '';
  if (info.kind === 'text') {
    return `<div class="lt-fallback-card lt-fallback-text" data-lt-fallback="text" data-lt-variant="${escapeHtml(variant)}" data-tone="${info.tone}">` +
      `<span class="lt-fallback-head"><span class="lt-fallback-emotion">${escapeHtml(info.emotion)}</span>${info.date ? `<span class="lt-fallback-date">${escapeHtml(info.date)}</span>` : ''}</span>` +
      `<strong class="lt-fallback-title">${escapeHtml(info.title)}</strong>` +
      (info.sub ? `<span class="lt-fallback-sub">${escapeHtml(info.sub)}</span>` : '') +
      (info.notice ? `<small class="lt-fallback-notice">${escapeHtml(info.notice)}</small>` : '') +
      `</div>`;
  }
  return `<div class="lt-fallback-card lt-fallback-minimal" data-lt-fallback="minimal" data-lt-variant="${escapeHtml(variant)}" data-tone="${info.tone}">` +
    `<span class="lt-fallback-head"><strong class="lt-fallback-site">${escapeHtml(info.siteName)}</strong><span class="lt-fallback-emotion">${escapeHtml(info.emotion)}</span></span>` +
    (info.date ? `<span class="lt-fallback-date">${escapeHtml(info.date)}</span>` : '') +
    (info.notice ? `<small class="lt-fallback-notice">${escapeHtml(info.notice)}</small>` : '') +
    action +
    `</div>`;
}

/** #1435: 첫 화면 영상 카드에서 썸네일이 전부 실패했을 때의 표지. 회색·흐림 없이 트리 색과 첫 글자만 쓴다. */
export function recentVideoFallbackMarkup(moment) {
  const title = userTitleText(moment) || trimText(moment?.mediaMetadata?.title) || trimText(moment?.mediaMetadata?.channel) || said('board.momentFallback', '순간');
  const tone = emotionToneOf(trimText(moment?.emotion));
  const letter = Array.from(title)[0] || '';
  return `<span class="lt-recent-fallback" data-tone="${tone}" aria-hidden="true"><span class="lt-recent-fallback-letter">${escapeHtml(letter)}</span><strong class="lt-recent-fallback-title">${escapeHtml(title)}</strong></span>`;
}

/** <img> 태그에 붙일 내려가기 속성 문자열. */
export function thumbFallbackAttrs(moment, {
  candidates = null,
  mode = 'card',
  writable = false,
  videoUnavailable = null,
  variant = 'card',
  momentId = '',
  treeId = '',
  autoLoad = true,
  vertical = null,
  dateStyle,
} = {}) {
  const list = Array.isArray(candidates) ? candidates.filter(Boolean) : thumbnailCandidates(moment, { autoLoad, vertical });
  if (!list.length) return '';
  let fallbackHtml = '';
  if (mode === 'card') {
    fallbackHtml = fallbackCardMarkup(moment, { writable, videoUnavailable, variant, momentId, treeId, dateStyle });
  } else if (mode === 'thumb-slot') {
    const tone = emotionToneOf(moment?.emotion);
    fallbackHtml = isVideoMoment(moment)
      ? recentVideoFallbackMarkup(moment)
      : `<span class="lt-thumb-tone" data-tone="${tone}" aria-hidden="true"></span>`;
  } else if (mode === 'recent-video') {
    // #1695: 영상 썸네일이 모두 실패한 경우도 다른 화면과 같은 공용 대체 카드를 쓴다.
    fallbackHtml = `<span class="lt-recent-fallback">${fallbackCardMarkup(moment, { writable, videoUnavailable:true,
      variant:'orbit', momentId, treeId, dateStyle })}</span>`;
  }
  return ` data-lt-candidates="${escapeHtml(JSON.stringify(list))}" data-lt-cand-index="0" data-lt-fallback-mode="${escapeHtml(mode)}"` +
    (isVideoMoment(moment) ? ' data-lt-thumb-video' : '') +
    ((vertical ?? isVerticalMoment(moment)) ? ' data-lt-thumb-vertical' : '') +
    (fallbackHtml ? ` data-lt-fallback-html="${escapeHtml(fallbackHtml)}"` : '');
}

/** 표지(책장·트리 드롭다운·이어 읽기) <img>에 붙일 내려가기 속성. 모두 실패하면 <img>를 치워 색 표지만 남긴다. */
export function coverFallbackAttrs(momentOrCandidates) {
  const list = Array.isArray(momentOrCandidates)
    ? momentOrCandidates.filter(Boolean)
    : thumbnailCandidates(momentOrCandidates, { autoLoad: true });
  if (!list.length) return '';
  return ` data-lt-candidates="${escapeHtml(JSON.stringify(list))}" data-lt-cand-index="0" data-lt-fallback-mode="cover"` +
    (isVideoMoment(momentOrCandidates) ? ' data-lt-thumb-video' : '') +
    (isVerticalMoment(momentOrCandidates) ? ' data-lt-thumb-vertical' : '');
}

function parseCandidates(img) {
  try {
    const raw = img?.getAttribute?.('data-lt-candidates') || img?.dataset?.ltCandidates || '';
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

function showRecentThumbnail(recent) {
  if (!recent) return;
  recent.dataset.recentState = 'ready';
  recent.querySelector?.('.lt-recent-fallback')?.remove?.();
}

export function applyThumbOutcome(img, outcome = {}) {
  if (!img || heldPrivatePhotos.has(img)) return null;
  const candidates = parseCandidates(img);
  if (!candidates.length) return null;
  const trashed = trashedPrivateSource(img.getAttribute?.('src') || img.src) || trashedPrivateSource(candidates[0]);
  if (trashed) {
    holdPrivatePhoto(img, trashed);
    return { status: 'fallback', src: '', index: 0 };
  }
  const mode = img.getAttribute?.('data-lt-fallback-mode') || img.dataset?.ltFallbackMode || 'card';
  const video = img.hasAttribute?.('data-lt-thumb-video') || candidates.some(safeYoutubeThumb);
  const vertical = img.hasAttribute?.('data-lt-thumb-vertical');
  const recent = mode === 'recent-video' ? img.closest?.('.recent-media') : null;
  // #1530: a late successful load can arrive after a cold-load failure already
  // displayed the title fallback. Only accept a real thumbnail for this img.
  if (img.dataset?.ltThumbSettled === '1') {
    const src = img.currentSrc || img.src;
    const at = candidates.indexOf(src);
    if (!recent || outcome.error || at < 0 || isGrayThumbnail(outcome)) return null;
    if (img.dataset) img.dataset.ltThumbState = 'ok';
    paintVideoThumbnail(img, { vertical, force: video });
    showRecentThumbnail(recent);
    return { status: 'ok', src, index: at };
  }
  const index = Number(img.getAttribute?.('data-lt-cand-index') ?? img.dataset?.ltCandIndex ?? 0) || 0;
  const step = nextThumbnailStep(candidates, index, outcome);
  if (step.status === 'ok') {
    if (img.dataset?.ltThumbState === 'ok') return step;
    if (img.dataset) img.dataset.ltThumbState = 'ok';
    paintVideoThumbnail(img, { vertical, force: video });
    showRecentThumbnail(recent);
    thumbnailResults.get(img)?.(step);
    return step;
  }
  if (step.status === 'retry') {
    clearVideoThumbnail(img);
    if (img.setAttribute) img.setAttribute('data-lt-cand-index', String(step.index));
    if (img.dataset) img.dataset.ltCandIndex = String(step.index);
    // 다음 후보는 새 시계로 산다 — 시작한 뒤부터 8초(#679 수리).
    if (img.dataset) delete img.dataset.ltThumbStarted;
    if (img.dataset) img.dataset.ltThumbState = 'pending';
    const trashedNext = trashedPrivateSource(step.src);
    if (trashedNext) {
      holdPrivatePhoto(img, trashedNext);
      return { status: 'fallback', src: '', index: step.index };
    }
    img.src = step.src;
    return step;
  }
  const privateSource = privatePhotoUrl(candidates[0]);
  if (privateSource) {
    holdPrivatePhoto(img, privateSource);
    return step;
  }
  if (img.dataset) {
    img.dataset.ltThumbSettled = '1';
    img.dataset.ltThumbState = 'failed';
  }
  clearVideoThumbnail(img);
  if (mode === 'poster') {
    if (video) showThumbnailFallback(img);
    thumbnailResults.get(img)?.(step);
    return step;
  }
  if (recent) {
    recent.dataset.recentState = 'failed';
    if (video) showThumbnailFallback(img);
    // #1435: 실패한 영상은 빈 칸으로 두지 않고 표지와 제목을 같은 자리에 그린다.
    // #1695: 모든 후보가 404면 같은 칸에 영상 아이콘도 보인다 — 덮개는 마지막 후보 실패 뒤에만 붙인다.
    const html = img.getAttribute?.('data-lt-fallback-html') || img.dataset?.ltFallbackHtml || '';
    if (html && !recent.querySelector?.('.lt-recent-fallback')) recent.insertAdjacentHTML('beforeend', html);
    const status = recent.querySelector?.('.recent-video-status');
    if (status) status.hidden = true;
    return step;
  }
  const html = img.getAttribute?.('data-lt-fallback-html') || img.dataset?.ltFallbackHtml || '';
  if (mode === 'cover') {
    if (video && showThumbnailFallback(img)) return step;
    if (img.id === 'coverMedia') {
      img.hidden = true;
      img.removeAttribute?.('src');
      img.removeAttribute?.('data-lt-candidates');
    } else {
      img.remove?.();
    }
    return step;
  }
  if (mode === 'thumb-slot') {
    const row = img.closest?.('[data-lt-moment-row]');
    const badge = row?.querySelector?.('[data-lt-row-unavailable]');
    if (badge) badge.hidden = false;
    // #1480: 작은 칸은 기존 .lt-recent-fallback 표지로 교체하고 깨진 <img>를 지운다.
    // 새 ▶ 덮개를 먼저 붙여 끝내면 표지가 생기지 않고 깨진 그림이 남는다.
    // 261117 대표 검수: 섬네일이 없으면(불러오기 실패) 빈 자리도 남기지 않는다 — 슬롯째로 지워
    // 줄 왼쪽을 맞춘다(섬네일이 있으면 지금처럼 자리를 유지한다).
    const indexSlot = img.closest?.('.index-row-thumb');
    if (indexSlot) indexSlot.remove();
    else {
      // 작은 썸네일 칸은 그림이 실패하면 기존 대체 표지로 교체한다.
      const slot = img.closest?.('.cleanup-moment-thumb-slot, .journey-thumb, .branch-thumb');
      if (slot && html) slot.insertAdjacentHTML('beforeend', html);
      img.remove?.();
    }
    return step;
  }
  const host = img.closest?.('[data-lt-thumb-host]') || img.parentElement;
  const card = img.closest?.('.card');
  if (card) {
    card.classList?.add?.('lt-has-fallback');
    card.querySelector?.('.playGlyph')?.remove?.();
  }
  if (host && html) {
    host.innerHTML = html;
    if (video) showThumbnailFallback(img, host);
  } else if (!video || !showThumbnailFallback(img)) {
    img.remove?.();
  }
  return step;
}

// #638: 책이 무거웠던 가장 큰 원인 — 외부 썸네일 요청이 응답 없이 매달리면 error 이벤트가 오지 않아
// 내려가기 사슬이 멈추고 장이 그려지지 않은 채로 남는다. 매달린 후보는 8초 뒤 실패로 간주해 다음 후보로 진행한다.
// #679 수리(2026-11-16): loading="lazy" 그림은 화면 밖이면 불러오기를 시작하지 않은 채 complete=false로 남는다.
// '아직 시작하지 않은 그림'을 매달린 요청으로 잘못 세면 살아 있는 영상의 첫 화면 카드까지
// '영상을 볼 수 없어요' 글 카드로 바뀌었다. 그래서 lazy 그림은 화면 안에 들어온 뒤부터만 시계를 시작하고,
// 시계가 시작된 그림은 뒤늦게 화면을 벗어나도 매달림 판정을 계속한다(책의 원래 문제는 그대로 막는다).
// eager 그림은 화면 자리와 무관하게 불러오기를 시작하므로 예전 규칙(#638) 그대로 둔다.
const THUMB_PENDING_TIMEOUT_MS = 8000;

/**
 * 매달린 썸네일 요청을 훑는다(#638). mountThumbFallback이 2초마다 부르고, 시험은 직접 불러 시각을 넣는다.
 */
export function sweepPendingThumbs(root, now = Date.now()) {
  if (!root?.querySelectorAll) return;
  const imgs = root.querySelectorAll('img[data-lt-candidates]');
  for (const img of imgs) {
    if (img.complete || img.dataset?.ltThumbSettled === '1' || img.dataset?.ltFallbackMode === 'recent-video') continue;
    const started = Number(img.dataset?.ltThumbStarted || 0);
    if (!started) {
      const lazy = String(img.loading || img.getAttribute?.('loading') || '') === 'lazy';
      if (lazy && !inViewport(img)) continue; // 아직 불러오기를 시작하지 않은 lazy 그림 — 매달린 요청이 아니다.
      if (img.dataset) img.dataset.ltThumbStarted = String(now);
      continue;
    }
    if (now - started >= THUMB_PENDING_TIMEOUT_MS) applyThumbOutcome(img, { error: true });
  }
}

// 화면 안 판정. 크기를 알 수 없는 환경(오래된 환경·가짜 그림)은 원래 동작(#638)을 유지하기 위해 안에 있다고 본다.
function inViewport(img) {
  const rect = img.getBoundingClientRect?.();
  if (!rect) return true;
  const view = img.ownerDocument?.defaultView || globalThis.window;
  const w = Number(view?.innerWidth) || 0;
  const h = Number(view?.innerHeight) || 0;
  if (!w || !h) return true;
  return rect.bottom > 0 && rect.top < h && rect.right > 0 && rect.left < w;
}

const mountedRoots = new WeakSet();

/**
 * 문서 또는 ShadowRoot에 썸네일 내려가기와 "제목 달기" 동작을 한 번 붙인다.
 * 캡처 단계 load/error + 이미 완료된 캐시 이미지 즉시 판정 + MutationObserver를 함께 쓴다.
 */
export function mountThumbFallback(root = globalThis.document, { onEditTitle = null, isReadOnly = null } = {}) {
  if (!root || typeof root.addEventListener !== 'function') return () => {};
  if (mountedRoots.has(root)) return () => {};
  mountedRoots.add(root);
  if (root.host) mountedShadowRoots.add(root);

  const inspectComplete = (scope) => {
    if (!scope?.querySelectorAll) return;
    if (trashedPrivatePhotos.size) {
      for (const img of scope.querySelectorAll('img[src*="/api/media/"]')) {
        if (heldPrivatePhotos.has(img)) continue;
        const trashed = trashedPrivateSource(img.getAttribute?.('src') || img.currentSrc || img.src);
        if (trashed) holdPrivatePhoto(img, trashed);
      }
    }
    const imgs = scope.querySelectorAll('img[data-lt-candidates]');
    for (const img of imgs) {
      if (heldPrivatePhotos.has(img) || managedPosters.has(img) || !img.complete || img.dataset?.ltThumbSettled === '1') continue;
      if (img.naturalWidth === 0) applyThumbOutcome(img, { error: true });
      else applyThumbOutcome(img, { error: false, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight });
    }
  };

  const onLoad = (event) => {
    const img = event?.target;
    if (!img) return;
    if (trashedPrivatePhotos.size) {
      const trashed = trashedPrivateSource(img.getAttribute?.('src') || img.currentSrc || img.src);
      if (trashed) { holdPrivatePhoto(img, trashed); return; }
    }
    if (managedPosters.has(img) || !img.getAttribute?.('data-lt-candidates')) return;
    applyThumbOutcome(img, { error: false, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight });
  };

  const onError = (event) => {
    const img = event?.target;
    if (!img) return;
    if (trashedPrivatePhotos.size) {
      const trashed = trashedPrivateSource(img.getAttribute?.('src') || img.currentSrc || img.src);
      if (trashed) { holdPrivatePhoto(img, trashed); return; }
    }
    if (managedPosters.has(img) || !img.getAttribute?.('data-lt-candidates')) return;
    applyThumbOutcome(img, { error: true });
  };

  const triggerEdit = (target, event) => {
    if (!target) return;
    event?.preventDefault?.();
    event?.stopPropagation?.();
    event?.stopImmediatePropagation?.();
    const readOnly = typeof isReadOnly === 'function'
      ? isReadOnly()
      : (globalThis.LTDEMO?.readOnly === true || globalThis.window?.parent?.LT41?.source === 'share');
    if (readOnly) return;
    const momentId = target.getAttribute?.('data-lt-title-edit') || target.dataset?.ltTitleEdit || '';
    const treeId = target.getAttribute?.('data-lt-tree-id') || target.dataset?.ltTreeId || '';
    if (!momentId) return;
    if (typeof onEditTitle === 'function') {
      onEditTitle({ momentId, treeId });
      return;
    }
    try {
      if (globalThis.window?.parent && globalThis.window.parent !== globalThis.window) {
        if (!treeId && !postViewMessage({ type: MSG.select, id: momentId })) return;
        globalThis.window.parent.postMessage({ type: MSG.write, mode: 'edit', treeId, momentId, focusTitle: true }, globalThis.location.origin);
      }
    } catch { /* ignore cross-window failure */ }
  };

  const onClick = (event) => {
    const btn = event?.target?.closest?.('[data-lt-title-edit]');
    if (!btn) return;
    triggerEdit(btn, event);
  };

  const onKeyDown = (event) => {
    if (event?.key !== 'Enter' && event?.key !== ' ') return;
    const btn = event?.target?.closest?.('[data-lt-title-edit]');
    if (!btn) return;
    triggerEdit(btn, event);
  };

  root.addEventListener('load', onLoad, true);
  root.addEventListener('error', onError, true);
  root.addEventListener('click', onClick, true);
  root.addEventListener('keydown', onKeyDown, true);

  let observer = null;
  const observeTarget = root.documentElement || root;
  if (typeof MutationObserver === 'function' && observeTarget) {
    observer = new MutationObserver(() => inspectComplete(root));
    try { observer.observe(observeTarget, { childList: true, subtree: true }); } catch { observer = null; }
  }
  // #638: 책이 무거웠던 가장 큰 원인 — 외부 썸네일 요청이 응답 없이 매달리면 error 이벤트가 오지 않아
  // 내려가기 사슬이 멈추고 장이 그려지지 않은 채로 남는다. 매달린 후보는 8초 뒤 실패로 간주해 다음 후보로 진행한다.
  // #679 수리: sweep 대상과 시계 시작은 sweepPendingThumbs(위)가 정한다 — lazy 미시작 그림은 제외.
  const sweepTimer = typeof setInterval === 'function' ? setInterval(() => sweepPendingThumbs(root), 2000) : null;
  // 시험(Node)에서 이 타이머가 프로세스를 붙잡아 npm test가 끝나지 않았다 — 붙잡지 않게 한다.
  sweepTimer?.unref?.();
  if (sweepTimer) { try { sweepPendingThumbs(root); } catch { /* ignore */ } }
  inspectComplete(root);

  return () => {
    mountedRoots.delete(root);
    mountedShadowRoots.delete(root);
    if (sweepTimer) clearInterval(sweepTimer);
    root.removeEventListener?.('load', onLoad, true);
    root.removeEventListener?.('error', onError, true);
    root.removeEventListener?.('click', onClick, true);
    root.removeEventListener?.('keydown', onKeyDown, true);
    observer?.disconnect?.();
  };
}

const api = {
  GRAY_THUMB_WIDTH,
  GRAY_THUMB_HEIGHT,
  VIDEO_UNAVAILABLE_TEXT,
  ADD_TITLE_LABEL,
  safeYoutubeThumb,
  safeTiktokThumbnail,
  safeVimeoThumbnail,
  youtubeIdFrom,
  youtubeStageThumbUrl,
  isVerticalMoment,
  isVideoMoment,
  paintVideoThumbnail,
  clearVideoThumbnail,
  videoThumbnailSource,
  makeVideoThumbnailBackdrop,
  drawVideoFallbackBackdrop,
  drawVideoThumbnail,
  localOrPrivatePhoto,
  thumbnailCandidates,
  isGrayThumbnail,
  nextThumbnailStep,
  siteNameOf,
  emotionToneOf,
  needsFallbackCard,
  fallbackCardData,
  fallbackCardMarkup,
  thumbFallbackAttrs,
  coverFallbackAttrs,
  applyThumbOutcome,
  setThumbnailCandidates,
  refreshPrivatePhoto,
  sweepPendingThumbs,
  mountThumbFallback,
};

if (typeof globalThis !== 'undefined') {
  globalThis.LTThumbFallback = api;
}
