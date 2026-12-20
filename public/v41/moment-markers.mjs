// #2814: 원본 영상을 전체로 볼 때 이 영상에서 담은 순간들의 구간을 재생바 아래 줄에 보여 준다.
// 계산(같은 영상 거르기·구간 목록·지금 재생 중인 구간)은 화면과 분리한 순수 함수로 둔다 —
// 다음 #2815(감상 중 '왜 좋았는지' 옆 판)도 같은 계산을 그대로 쓴다.
import { youtubeIdFrom, VIDEO_ID_RE } from './youtube-id.mjs';
import { formatTimecode, startFromUrl } from './domain.mjs';
import { isPrivateMoment } from './youtube-continue.mjs';
import { t, onLangChange } from './i18n/index.mjs';

function safeSeconds(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function normalizedUrlKey(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    // 보관한 개인 미디어는 주소 별칭이 달라도 같은 파일 경로면 같은 영상이다.
    if (pathname.startsWith('/api/media/')) return 'media:' + pathname;
    return parsed.origin + pathname;
  } catch {
    return '';
  }
}

function youtubeIdOfMoment(moment) {
  const fromUrl = youtubeIdFrom(moment?.url || moment?.externalUrl || '', { allowThumbnail: false });
  if (fromUrl) return fromUrl;
  const stored = String(moment?.videoId ?? '').trim();
  return VIDEO_ID_RE.test(stored) ? stored : '';
}

function targetOf({ url = '', videoId = '', platform = '' } = {}) {
  const kind = String(platform || '').trim().toLowerCase();
  const fromUrl = youtubeIdFrom(url, { allowThumbnail: false });
  const ytId = kind === 'youtube' || (!kind && fromUrl) ? (fromUrl || (VIDEO_ID_RE.test(String(videoId || '').trim()) ? String(videoId).trim() : '')) : '';
  return {
    kind,
    youtubeId: ytId,
    videoId: String(videoId ?? '').trim(),
    urlKey: normalizedUrlKey(url)
  };
}

/** 순간 하나가 대상 영상과 같은 영상인가. 유튜브는 기존 영상 ID 추출(youtubeIdFrom)을 그대로 쓴다. */
export function isMomentOfVideo(moment, target) {
  if (!moment || typeof moment !== 'object' || !target) return false;
  if (target.youtubeId) return youtubeIdOfMoment(moment) === target.youtubeId;
  if (target.kind === 'tiktok' || target.kind === 'vimeo') {
    if (moment.platform === target.kind && String(moment.videoId || '') === target.videoId && target.videoId) return true;
  }
  const key = normalizedUrlKey(moment.url || moment.externalUrl || '');
  return !!key && !!target.urlKey && key === target.urlKey;
}

/** 저장된 순간의 시작·끝만 그대로 읽는다. 끝이 없거나 시작보다 앞이면 열린 구간(끝 없음)이다. */
export function segmentRange(moment) {
  const start = safeSeconds(moment?.startSeconds) ?? startFromUrl(moment?.url || moment?.externalUrl || '') ?? 0;
  const rawEnd = safeSeconds(moment?.endSeconds);
  const end = rawEnd !== null && rawEnd > start ? rawEnd : null;
  return { start, end };
}

// #2815: 남의 공개 트리에서 빠져야 하는 숨긴 순간 표식.
function isHiddenPublicMoment(moment) {
  return !!moment && (moment.hidden === true || moment.hiddenMoment === true ||
    moment.visibility === 'hidden' || (moment.hiddenAt != null && moment.hiddenAt !== ''));
}

// #2815: 공개 트리에서는 비공개 표식이 붙은 마음 한마디 원문을 내보내지 않는다.
function isPrivateNote(moment) {
  return !!moment && (moment.notePublic === false || moment.memoPublic === false ||
    moment.notePrivate === true || moment.memoPrivate === true || moment.privateNote === true ||
    moment.noteVisibility === 'private' || moment.memoVisibility === 'private');
}

/**
 * 이 영상에서 담은 순간들의 구간 목록.
 * publicOnly(남의 공개 트리·공개 감상·로그아웃 방문)이면 비공개 표식이 있는 순간을 뺀다.
 * 같은 영상의 순간은 모두 남기며(겹쳐도 합치지 않는다) 시작 초 순서로 돌려준다.
 */
export function segmentsForVideo({
  moments = [],
  url = '',
  videoId = '',
  platform = '',
  publicOnly = false
} = {}) {
  const target = targetOf({ url, videoId, platform });
  if (!target.youtubeId && !target.urlKey) return [];
  const list = Array.isArray(moments) ? moments : [];
  const out = [];
  list.forEach((moment, order) => {
    if (!moment || typeof moment !== 'object') return;
    if (publicOnly && (isPrivateMoment(moment) || isHiddenPublicMoment(moment))) return;
    if (!isMomentOfVideo(moment, target)) return;
    const { start, end } = segmentRange(moment);
    const id = String(moment?.id ?? '').trim();
    const note = publicOnly && isPrivateNote(moment) ? '' : String(moment?.note ?? moment?.memo ?? '').trim();
    out.push({
      id,
      momentId: id,
      title: String(moment?.title ?? '').trim(),
      emotion: String(moment?.emotion ?? '').trim(),
      note,
      url: String(moment?.url || moment?.externalUrl || ''),
      start,
      end,
      order
    });
  });
  return out.sort((a, b) => a.start - b.start || (a.end ?? Number.POSITIVE_INFINITY) - (b.end ?? Number.POSITIVE_INFINITY) || a.order - b.order);
}

/** 지금 시점이 그 순간의 구간 안인가. 시작은 포함, 끝은 제외. 끝이 없으면 시작부터 영상 끝까지다. */
export function segmentContains(segment, seconds) {
  const time = Number(seconds);
  if (!segment || !Number.isFinite(time)) return false;
  if (time < segment.start) return false;
  return segment.end === null || segment.end === undefined || time < segment.end;
}

/** 지금 재생 중인 구간 전부(구간이 겹치면 겹친 구간 모두). */
export function segmentsAt(segments, seconds) {
  return Array.isArray(segments) ? segments.filter(segment => segmentContains(segment, seconds)) : [];
}

/** 지금 재생 중인 구간 하나(옆 판 #2815용 — 겹치면 가장 늦게 시작한 구간, 같으면 먼저 담은 순간). */
export function activeSegmentAt(segments, seconds) {
  const active = segmentsAt(segments, seconds);
  if (!active.length) return null;
  return active.reduce((best, item) => item.start > best.start || (item.start === best.start && item.order < best.order) ? item : best, active[0]);
}

/** 화면(iframe 포함)의 지금 트리 문맥. 내 트리는 모두, 공개 감상·방문·예시는 공개 순간만. */
export function viewerMomentContext(win = globalThis) {
  let demo = null;
  let shell = null;
  try { demo = win?.LTDEMO || null; } catch {}
  try { shell = win?.LT41 || null; } catch {}
  if (!shell) {
    try { if (win?.parent && win.parent !== win) shell = win.parent.LT41 || null; } catch {}
  }
  const moments = Array.isArray(demo?.moments)
    ? demo.moments
    : (Array.isArray(shell?.tree?.moments) ? shell.tree.moments : []);
  const source = String(demo?.source || shell?.source || '');
  const publicOnly = !!(demo?.visitReadOnly === true || shell?.visitReadOnly === true || source === 'share' || source === 'example');
  return { moments, publicOnly, source };
}

/** 지금 화면 문맥의 순간들로 대상 영상의 구간 목록을 만든다. */
export function segmentsForViewer(target, win = globalThis) {
  const { moments, publicOnly } = viewerMomentContext(win);
  return segmentsForVideo({ moments, publicOnly, ...(target || {}) });
}

/** 구간 글자: '0:42–1:08' 또는 끝이 없으면 사전의 '0:42부터'/'from 0:42'. */
export function segmentRangeText(segment) {
  const from = formatTimecode(segment?.start ?? 0);
  const end = safeSeconds(segment?.end);
  if (end !== null && end > Number(segment?.start ?? 0)) return `${from}–${formatTimecode(end)}`;
  return t('media.rangeFrom', { from });
}

/**
 * 재생바 바로 아래 줄에 그릴 구간 단추들을 host 안에 만든다.
 * 단추는 실제 button이라 Tab 초점·Enter/Space 누름이 그대로 동작하고, 읽기 이름(aria-label)에 제목과 구간이 들어간다.
 * onSeek(segment)는 단추를 누를 때 불린다(플레이어 이동은 부르는 쪽이 맡는다).
 */
export function createMomentMarkerBar(host, { segments = [], onSeek = () => {}, currentTime = null, doc = host?.ownerDocument || globalThis.document } = {}) {
  if (!host || !doc) return { element: host, setCurrentTime() {}, getCurrentTime: () => null, destroy() {} };
  const list = Array.isArray(segments) ? segments.slice() : [];
  let time = Number.isFinite(Number(currentTime)) ? Number(currentTime) : null;
  let buttons = [];
  let titleNode = null;
  let destroyed = false;

  const titleOf = segment => segment.title || t('markers.untitled');
  const paint = () => {
    for (const { button, segment } of buttons) {
      const active = time !== null && segmentContains(segment, time);
      button.classList.toggle('is-current', active);
      if (active) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      const range = segmentRangeText(segment);
      const label = t('markers.gotoAria', { title: titleOf(segment), range });
      button.setAttribute('aria-label', active ? `${label} · ${t('markers.nowPlaying')}` : label);
      const rangeNode = button.querySelector?.('.lt-moment-marker-range');
      if (rangeNode) rangeNode.textContent = range;
      const titleText = button.querySelector?.('.lt-moment-marker-title');
      if (titleText) titleText.textContent = titleOf(segment);
    }
  };

  const build = () => {
    if (!host.replaceChildren) return;
    host.replaceChildren();
    buttons = [];
    if (!list.length) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    host.classList.add('lt-moment-markers');
    host.setAttribute('role', 'group');
    host.setAttribute('aria-label', t('markers.groupAria'));
    titleNode = doc.createElement('span');
    titleNode.className = 'lt-moment-markers-title';
    titleNode.textContent = t('markers.title');
    const row = doc.createElement('div');
    row.className = 'lt-moment-markers-list';
    for (const segment of list) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'lt-moment-marker';
      button.dataset.ltMarker = '1';
      button.dataset.momentId = segment.id;
      button.dataset.start = String(segment.start);
      if (segment.end !== null) button.dataset.end = String(segment.end);
      const title = doc.createElement('span');
      title.className = 'lt-moment-marker-title';
      title.textContent = titleOf(segment);
      const range = doc.createElement('span');
      range.className = 'lt-moment-marker-range';
      range.textContent = segmentRangeText(segment);
      button.append(range, title);
      button.addEventListener('click', event => {
        event?.preventDefault?.();
        onSeek(segment);
      });
      row.append(button);
      buttons.push({ button, segment });
    }
    host.append(titleNode, row);
    paint();
  };

  build();
  const offLanguage = typeof onLangChange === 'function' ? onLangChange(() => { if (!destroyed) build(); }) : () => {};

  return {
    element: host,
    setCurrentTime(seconds) {
      if (destroyed) return;
      const next = Number(seconds);
      time = Number.isFinite(next) && next >= 0 ? next : null;
      paint();
    },
    getCurrentTime() { return time; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      offLanguage();
      host.replaceChildren?.();
      host.classList.remove('lt-moment-markers');
      host.hidden = true;
    }
  };
}

let youtubeFrameSeq = 0;
/**
 * 유튜브 iframe 하나에 현재 시각 듣기(infoDelivery)와 구간 이동 명령(seekTo+playVideo)을 붙인다.
 * 시험의 가짜 재생기와 실제 유튜브 모두 같은 postMessage 형식(IFrame API)을 쓴다.
 */
export function youtubeMarkerBridge(frame, { origin = '', onTime = () => {}, win = globalThis } = {}) {
  if (!frame?.contentWindow) return { send() {}, seekAndPlay() {}, cleanup() {} };
  const id = frame.id || (`lt-marker-yt-${++youtubeFrameSeq}`);
  if (!frame.id) frame.id = id;
  let destroyed = false;
  let tries = 0;
  let timer = 0;
  let heard = false;
  const post = payload => {
    if (destroyed || !frame.contentWindow) return;
    try { frame.contentWindow.postMessage(JSON.stringify(payload), origin); } catch {}
  };
  const send = (func, args = []) => post({ event: 'command', func, args });
  const subscribe = () => {
    post({ event: 'listening', id, channel: 'widget' });
    send('addEventListener', ['onStateChange']);
  };
  const stopTimer = () => { if (timer) { clearInterval(timer); timer = 0; } };
  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    stopTimer();
    frame.removeEventListener?.('load', onLoad);
    win.removeEventListener?.('message', onMessage);
  };
  let loaded = false;
  const onLoad = () => { loaded = true; tries = 0; subscribe(); };
  const onMessage = event => {
    if (destroyed) return;
    if (!frame.isConnected) { cleanup(); return; }
    if (event.source !== frame.contentWindow) return;
    if (origin && event.origin !== origin) return;
    let data = event.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return; } }
    if (!data || typeof data !== 'object') return;
    if (data.event === 'infoDelivery') {
      const time = Number(data.info?.currentTime);
      if (Number.isFinite(time) && time >= 0) { heard = true; onTime(time); }
    }
  };
  win.addEventListener?.('message', onMessage);
  frame.addEventListener?.('load', onLoad);
  timer = win.setInterval?.(() => {
    if (destroyed) { stopTimer(); return; }
    if (!frame.isConnected) { cleanup(); return; }
    if (!loaded) return;
    if (heard || tries++ >= 32) { stopTimer(); return; }
    subscribe();
  }, 250) || 0;
  return {
    send,
    seekAndPlay(seconds) {
      const start = Math.max(0, Math.floor(Number(seconds) || 0));
      send('seekTo', [start, true]);
      send('playVideo', []);
    },
    cleanup
  };
}

/** HTML5 video 요소 하나에 현재 시각 듣기와 구간 이동을 붙인다. */
export function videoMarkerBridge(video, { onTime = () => {}, win = globalThis } = {}) {
  if (!video?.addEventListener) return { seekAndPlay() {}, cleanup() {} };
  const tick = () => {
    const time = Number(video.currentTime);
    if (Number.isFinite(time) && time >= 0) onTime(time);
  };
  video.addEventListener('timeupdate', tick);
  video.addEventListener('seeked', tick);
  video.addEventListener('play', tick);
  return {
    seekAndPlay(seconds) {
      try {
        video.currentTime = Math.max(0, Number(seconds) || 0);
        const played = video.play?.();
        if (played && typeof played.catch === 'function') played.catch(() => {});
      } catch {}
      tick();
    },
    cleanup() {
      video.removeEventListener?.('timeupdate', tick);
      video.removeEventListener?.('seeked', tick);
      video.removeEventListener?.('play', tick);
    }
  };
}
