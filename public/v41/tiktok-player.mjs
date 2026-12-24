// #791: 틱톡 Embed Player 한 벌 — 공식 문서(https://developers.tiktok.com/doc/embed-player)의 주소·명령·신호를 이 파일만 안다.
// 순간 상세·크게 보기(media-preview.js)와 이어 보기(views/book/book-playback.mjs)가 같은 이 파일을 쓴다.
// - 재생기는 사용자가 재생을 누른 뒤에만 만든다(이 파일은 부르는 쪽이 정한 때에 iframe을 만들 뿐, 스스로 부르지 않는다).
// - 공식 재생기를 그대로 쓴다. 그 위에 아무것도 올리지 않는다.
// - 신호는 틱톡 출처(origin)와 이 iframe(source)에서 온 것만 받는다.
import { t } from './i18n/index.mjs';
import { TIKTOK_VIDEO_ID, isTiktokVideoId } from './moment-source.mjs';

export const TIKTOK_ORIGIN = 'https://www.tiktok.com';
export const TIKTOK_MARKER = 'x-tiktok-player';
// onStateChange 값(공식 문서): 0 끝남 · 1 재생 중 · 2 멈춤 · 3 불러오는 중. 유튜브 재생기와 같은 숫자다.
export const STATE_ENDED = 0;
export const STATE_PLAYING = 1;
export const STATE_PAUSED = 2;
export const STATE_BUFFERING = 3;
// 이 오류 값은 재생을 막지 않는 안내라 건너뛰지 않는다(#838 실영상 확인에서 정한 값).
const SOFT_ERRORS = new Set([1, 2005, 3002]);

export function tiktokEmbedUrl(videoId, { autoplay = false } = {}) {
  const id = String(videoId ?? '').trim();
  if (!TIKTOK_VIDEO_ID.test(id)) return '';
  return `${TIKTOK_ORIGIN}/player/v1/${id}${autoplay ? '?autoplay=1' : ''}`;
}

export function tiktokMessage(type, value) {
  return { [TIKTOK_MARKER]: true, type, value };
}

const numberOf = (value, key) => {
  const raw = typeof value === 'number' ? value : value?.[key];
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
};

/**
 * iframe 하나에 신호를 이어 준다.
 *  - 준비(onPlayerReady) → start가 있으면 seekTo(start), autoplay면 play
 *  - 현재 시각(onCurrentTime) → end가 있고 넘으면 pause하고 '끝남' 한 번
 *  - 상태(onStateChange)가 0이면 '끝남' 한 번
 *  - 오류(onPlayerError) → 막지 않는 값은 onSoftError(코드)로만 알리고, 나머지는 onError(코드)
 * '끝남'은 한 재생에 한 번만 알린다.
 */
export function bindTiktokFrame(frame, { start = 0, end = 0, autoplay = false, onReady = null, onTime = null, onState = null, onEnded = null, onError = null, onSoftError = null, win = globalThis.window } = {}) {
  let finished = false;
  let state = -1;
  let current = 0;
  let duration = 0;
  const send = (type, value) => {
    try { frame.contentWindow?.postMessage(tiktokMessage(type, value), TIKTOK_ORIGIN); } catch { /* 닫힌 틀 */ }
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    onEnded?.();
  };
  const onMessage = (event) => {
    if (event.source !== frame.contentWindow || event.origin !== TIKTOK_ORIGIN) return;
    const data = event.data;
    if (!data || data[TIKTOK_MARKER] !== true) return;
    if (data.type === 'onPlayerReady') {
      if (start > 0) send('seekTo', start);
      if (autoplay) send('play');
      onReady?.();
    } else if (data.type === 'onStateChange') {
      const next = numberOf(data.value, 'state');
      if (next === null) return;
      state = next;
      onState?.(next);
      if (next === STATE_ENDED) finish();
    } else if (data.type === 'onCurrentTime') {
      const now = numberOf(data.value, 'currentTime');
      if (now === null) return;
      current = now;
      const total = numberOf(data.value, 'duration');
      if (total !== null) duration = total;
      onTime?.(now, duration);
      if (end > 0 && now >= end && !finished) { send('pause', undefined); finish(); }
    } else if (data.type === 'onPlayerError' || data.type === 'onError') {
      const code = numberOf(data.value, 'errorCode');
      if (code !== null && SOFT_ERRORS.has(code)) { onSoftError?.(code); return; }
      onError?.(code);
    }
  };
  win.addEventListener('message', onMessage);
  return {
    send,
    play: () => send('play', undefined),
    pause: () => send('pause', undefined),
    seekTo: (seconds) => send('seekTo', seconds),
    state: () => state,
    currentTime: () => current,
    duration: () => duration,
    ended: () => finished,
    destroy: () => win.removeEventListener('message', onMessage)
  };
}

/** 틱톡 주소(긴 주소·짧은 주소)의 영상 정보를 서버 oEmbed 프록시로 얻는다. 실패는 null — 부르는 쪽이 물러난다. */
export async function fetchTiktokVideo(url, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const value = String(url ?? '').trim();
  if (!value || typeof fetchImpl !== 'function') return null;
  try {
    const answer = await fetchImpl('/api/tiktok/oembed?url=' + encodeURIComponent(value), { headers: { accept: 'application/json' } });
    if (!answer?.ok) return null;
    const data = await answer.json();
    if (!isTiktokVideoId(data?.videoId)) return null;
    const text = (field) => (typeof data[field] === 'string' ? data[field].trim() : '');
    return { videoId: data.videoId, title: text('title'), authorName: text('authorName'), thumbnailUrl: text('thumbnailUrl') };
  } catch {
    return null;
  }
}

/**
 * 이어 보기용 재생기. 유튜브 재생기(YT.Player)와 같은 이름의 메서드를 가져 book-playback의 같은 흐름이 쓴다.
 * loadVideoById({ videoId, startSeconds, endSeconds })가 새 iframe을 만들고, 끝남(상태 0)·오류는 콜백으로 알린다.
 */
export function createTiktokQueuePlayer(host, { onStateChange = null, onError = null, doc = globalThis.document, win = globalThis.window } = {}) {
  let frame = null;
  let session = null;
  function teardown() {
    session?.destroy();
    session = null;
    frame?.remove();
    frame = null;
  }
  const player = {
    platform: 'tiktok',
    loadVideoById({ videoId, startSeconds = 0, endSeconds = 0 } = {}) {
      teardown();
      const src = tiktokEmbedUrl(videoId, { autoplay: true });
      if (!src) throw new Error('tiktok video id');
      frame = doc.createElement('iframe');
      frame.className = 'lt-tiktok-frame';
      frame.id = 'pbTiktokFrame';
      frame.src = src;
      frame.title = t('tiktok.frameTitle');
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.allowFullscreen = true;
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      host.replaceChildren(frame);
      session = bindTiktokFrame(frame, {
        start: startSeconds, end: endSeconds, autoplay: true, win,
        // '끝남'(상태 0)은 한 재생에 한 번만 알린다 — 상태 신호로도 오고 끝 시각 도달로도 오기 때문에 onEnded 한 길로만 보낸다.
        onState: (next) => { if (next !== STATE_ENDED) onStateChange?.({ data: next }); },
        onEnded: () => onStateChange?.({ data: STATE_ENDED }),
        onError: (code) => onError?.({ data: code })
      });
    },
    playVideo() { session?.play(); },
    pauseVideo() { session?.pause(); },
    seekTo(seconds) { session?.seekTo(seconds); },
    getPlayerState() { return session ? session.state() : -1; },
    getCurrentTime() { return session ? session.currentTime() : 0; },
    getIframe() { return frame; },
    destroy: teardown
  };
  return player;
}
