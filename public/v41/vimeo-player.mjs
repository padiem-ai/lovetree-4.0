// #791 2단계: 비메오 재생 한 벌 — 공식 재생기(player.vimeo.com)의 postMessage(Player API)만 쓴다.
// 틱톡 한 벌(tiktok-player.mjs)과 같은 인터페이스(bind·대기열)로 맞춘다. 번호는 주소에서 늘 얻으므로 짧은 주소 풀기는 없다.
// 시작·끝 초를 유튜브·틱톡과 같은 규칙으로 지킨다: ready 뒤 시작 초로 이동, 끝 초에서 멈춘다.
import { t } from './i18n/index.mjs';

export const VIMEO_ORIGIN = 'https://player.vimeo.com';

/** 플레이어 iframe 주소. autoplay를 줄 때만 붙인다. */
export function vimeoEmbedUrl(videoId, { autoplay = false } = {}) {
  const id = String(videoId ?? '').trim();
  if (!/^\d{1,15}$/.test(id)) return '';
  return `https://player.vimeo.com/video/${id}${autoplay ? '?autoplay=1' : ''}`;
}

function finiteSeconds(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function parseMessageData(data) {
  if (typeof data === 'string') {
    try { return JSON.parse(data); } catch { return null; }
  }
  return data && typeof data === 'object' ? data : null;
}

/**
 * 프레임 한 개에 Player API를 붙인다. {startSeconds,endSeconds,autoplay,onReady,onTime,onState,onEnded,onError}를 받는다.
 * onState는 유튜브 IFrame API와 같은 숫자(1 재생·2 일시정지·3 버퍼링)를 준다. 반환값은 해제·명령이 있는 세션이다.
 */
export function bindVimeoFrame(frame, { startSeconds = 0, endSeconds = 0, autoplay = false, onReady, onTime, onState, onEnded, onError } = {}) {
  const start = Math.max(0, Number(startSeconds) || 0);
  const end = Math.max(0, Number(endSeconds) || 0);
  let destroyed = false;
  let seeked = false;
  let finished = false;
  let errored = false;
  let current = 0;
  let durationSec = 0;
  let state = -1;

  function send(method, value) {
    if (destroyed || !frame?.contentWindow) return;
    try {
      frame.contentWindow.postMessage(JSON.stringify(value === undefined ? { method } : { method, value }), VIMEO_ORIGIN);
    } catch {}
  }
  function finish() {
    if (finished || destroyed) return;
    finished = true;
    send('pause');
    onEnded?.();
  }
  function listener(event) {
    if (destroyed || event.origin !== VIMEO_ORIGIN || event.source !== frame?.contentWindow) return;
    const data = parseMessageData(event.data);
    if (!data || typeof data.event !== 'string') return;
    if (data.event === 'ready') {
      if (start > 0 && !seeked) { seeked = true; send('setCurrentTime', start); }
      if (autoplay) send('play');
      onReady?.();
      return;
    }
    if (data.event === 'play') { state = 1; onState?.(1); return; }
    if (data.event === 'pause') { state = 2; onState?.(2); return; }
    if (data.event === 'bufferstart') { state = 3; onState?.(3); return; }
    if (data.event === 'timeupdate') {
      const seconds = finiteSeconds(data.data?.seconds);
      const duration = finiteSeconds(data.data?.duration);
      if (seconds !== null) current = seconds;
      if (duration !== null) durationSec = duration;
      if (seconds !== null) onTime?.(seconds, duration ?? durationSec);
      if (end > 0 && seconds !== null && seconds >= end) finish();
      return;
    }
    if (data.event === 'ended') { finish(); return; }
    if (data.event === 'error') {
      if (errored) return;
      errored = true;
      onError?.(data.data?.code ?? null);
    }
  }

  globalThis.addEventListener?.('message', listener);
  return {
    play() { send('play'); },
    pause() { send('pause'); },
    seekTo(seconds) {
      const value = finiteSeconds(seconds);
      if (value !== null) send('setCurrentTime', value);
    },
    getCurrentTime() { return current; },
    getDuration() { return durationSec; },
    getPlayerState() { return state; },
    destroy() {
      destroyed = true;
      globalThis.removeEventListener?.('message', listener);
    }
  };
}

/**
 * 책 이어 보기가 쓰는 대기열 재생기. 틱톡 대기열과 같은 loadVideoById·playVideo·pauseVideo·seekTo 형태를 준다.
 * onStateChange는 유튜브식 {data}를, onError는 {data: 코드|null}를 준다.
 */
export function createVimeoQueuePlayer(host, { onStateChange = () => {}, onError = () => {}, doc = globalThis.document, win = globalThis.window } = {}) {
  let frame = null;
  let session = null;
  let currentVideoId = '';

  const loadVideoById = ({ videoId, startSeconds = 0, endSeconds = 0 } = {}) => {
    if (session) { session.destroy(); session = null; }
    const id = String(videoId ?? '').trim();
    currentVideoId = id;
    const next = doc.createElement('iframe');
    next.className = 'lt-vimeo-frame';
    next.id = 'pbVimeoFrame';
    next.title = t('vimeo.frameTitle');
    next.src = vimeoEmbedUrl(id, { autoplay: true });
    next.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; encrypted-media');
    next.setAttribute('allowfullscreen', '');
    host.replaceChildren(next);
    frame = next;
    session = bindVimeoFrame(next, {
      startSeconds, endSeconds, autoplay: true,
      onState: (playerState) => onStateChange({ data: playerState }),
      onEnded: () => onStateChange({ data: 0 }),
      onError: (code) => onError({ data: code })
    });
    return true;
  };

  return {
    platform: 'vimeo',
    loadVideoById,
    playVideo() { session?.play(); },
    pauseVideo() { session?.pause(); },
    seekTo(seconds) { session?.seekTo(seconds); },
    getCurrentTime() { return session?.getCurrentTime() || 0; },
    getDuration() { return session?.getDuration() || 0; },
    destroy() {
      session?.destroy();
      session = null;
      frame?.remove();
      frame = null;
      currentVideoId = '';
    },
    getVideoId() { return currentVideoId; }
  };
}
