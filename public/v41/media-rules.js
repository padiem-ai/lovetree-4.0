// #1924 표 55: 미디어 링크 해석·표시 규칙의 정본 한 벌.
// 화면 클래식 스크립트(public/v41/media-preview.js)와 모듈(public/v41/media-rules.mjs → src/media.js)이
// 같은 이 파일을 쓴다. 규칙을 고칠 때는 이 파일만 고친다. 저장도 요청도 하지 않는 순수 계산이다.
// (이 파일은 클래식 스크립트라 모듈에서 부를 수 있게 globalThis.LTMediaRules 에 이름을 올린다 —
//  youtube-id.js ↔ youtube-id.mjs, local-date.js ↔ local-date.mjs 와 같은 방식.)
(() => {
/**
 * #14 링크·미디어의 첫 조각 — 사용자가 넣은 `url` 하나를 해석하는 유일한 자리.
 *
 * 러브버드 `js/utils/media.js`의 시간 파싱·시작 추출을 검증된 동작 그대로 옮겨왔다
 * (lovebud tests/contracts/editor-viewer-selected-moment-media-play-contract.test.cjs
 * 가 '83'→83, '1:23'→83, '1m23s'→83, 'invalid'→null 을 이미 견딘다). 도메인은
 * 러브버드의 신뢰 목록과 같은 규칙으로 정확히 맞춘다.
 *
 * 이 파일은 아무것도 저장하지 않고 아무 요청도 보내지 않는다. 썸네일·iframe·서버 수집은
 * 이번 범위가 아니고, 원본 문자열을 고치지 않는다 — 표시용 해석만 더한다.
 */

const MAX_START_SECONDS = 12 * 60 * 60;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
// #791: 틱톡 영상 번호(19자리 숫자)와 짧은 주소 호스트. 짧은 주소는 번호가 없어 서버 oEmbed로 얻는다.
const TIKTOK_HOSTS = new Set(['www.tiktok.com', 'tiktok.com', 'm.tiktok.com']);
const TIKTOK_SHORT_HOSTS = new Set(['vm.tiktok.com', 'vt.tiktok.com']);
const TIKTOK_VIDEO_RE = /\/video\/(\d{19})(?:[/?#]|$)/;
// #791 2단계: 비메오 호스트. 번호는 주소에 있어 서버 조회 없이 바로 얻는다(짧은 주소 없음).
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
const VIMEO_ID_RE = /^\d{1,15}$/;
const MAX_URL_LENGTH = 2048;
// #2985: 화면 문구는 사전(media.*)을 따른다. 사전이 없으면 지금의 한국어 문구 그대로다.
function tr(key, fallback, vars) {
  try {
    const api = globalThis.LT41_I18N || globalThis.window?.parent?.LT41_I18N;
    const value = api?.t?.(key, vars);
    if (typeof value === 'string' && value && value !== key) return value;
  } catch {}
  let text = fallback;
  if (vars) for (const [name, val] of Object.entries(vars)) text = text.split('{' + name + '}').join(String(val ?? ''));
  return text;
}

/** '83' · '1:23' · '1:02:03' · '1h2m3s' · 한국어 단위까지 → 초. 0 이하·형식 외는 null. */
function parseTimeToSeconds(value = '') {
  const normalized = String(value ?? '').trim()
    .replace(/초/g, 's')
    .replace(/분/g, 'm')
    .replace(/시간/g, 'h')
    .replace(/\s+/g, '');
  if (!normalized || normalized.startsWith('-')) return null;

  let seconds = null;
  if (/^\d+(?::\d{1,2}){1,2}$/.test(normalized)) {
    const parts = normalized.split(':').map((part) => Number(part));
    if (parts.some((part) => !Number.isFinite(part) || part < 0)) return null;
    if (parts.length === 2) seconds = parts[0] * 60 + parts[1];
    else if (parts.length === 3) seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (/^\d+$/.test(normalized)) {
    seconds = Number(normalized);
  } else {
    const time = normalized.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (time && (time[1] || time[2] || time[3])) seconds = Number(time[1] || 0) * 3600 + Number(time[2] || 0) * 60 + Number(time[3] || 0);
  }
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  seconds = Math.floor(seconds);
  if (seconds <= 0 || seconds > MAX_START_SECONDS) return null;
  return seconds;
}

/** 초 → 'm:ss'(1시간 미만) 또는 'h:mm:ss'. */
function formatStart(seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function startFrom(parsed) {
  const search = parsed.searchParams.get('t') || parsed.searchParams.get('start');
  const hash = new URLSearchParams((parsed.hash || '').replace(/^#/, ''));
  return parseTimeToSeconds(search || hash.get('t') || hash.get('start'));
}

/** watch/shorts/live/embed/youtu.be 형태만 YouTube로 본다. 재생목록만 있는 링크는 일반 링크. 임베드도 start= 시점을 살려 watch로 정규화한다. */
function youtubeVideoId(parsed) {
  const path = parsed.pathname || '';
  if (parsed.hostname === 'youtu.be') {
    const [id] = path.split('/').filter(Boolean);
    return id && VIDEO_ID.test(id) ? id : null;
  }
  if (path === '/watch') {
    const id = parsed.searchParams.get('v');
    return id && VIDEO_ID.test(id) ? id : null;
  }
  const single = path.match(/^\/(shorts|live|embed)\/([^/?#]+)/);
  if (single) return VIDEO_ID.test(single[2]) ? single[2] : null;
  return null;
}

/** 긴 틱톡 주소(@아이디/video/번호)에서 영상 번호만 뽑는다. 그 밖은 null. */
function tiktokVideoId(parsed) {
  if (!parsed || !TIKTOK_HOSTS.has(parsed.hostname)) return null;
  const match = TIKTOK_VIDEO_RE.exec(parsed.pathname || '');
  return match ? match[1] : null;
}

/**
 * 비메오 주소에서 영상 번호만 뽑는다. 모양: vimeo.com/<번호>, vimeo.com/<번호>/<해시>(미등록 공개 주소),
 * vimeo.com/channels/<이름>/<번호>, player.vimeo.com/video/<번호>. 그 밖은 null.
 */
function vimeoVideoId(parsed) {
  if (!parsed || !VIMEO_HOSTS.has(parsed.hostname)) return null;
  const segments = (parsed.pathname || '').split('/').filter(Boolean);
  if (parsed.hostname === 'player.vimeo.com') {
    return segments[0] === 'video' && VIMEO_ID_RE.test(segments[1] || '') ? segments[1] : null;
  }
  if (segments.length >= 1 && VIMEO_ID_RE.test(segments[0])) return segments[0];
  if (segments[0] === 'channels' && segments.length >= 3 && VIMEO_ID_RE.test(segments[2])) return segments[2];
  return null;
}

/**
 * 입력 링크를 표시용 정보로 바꾼다. 원본은 그대로 두고(`original`), 여는 주소만 계산한다.
 * kind: 'youtube' | 'tiktok' | 'vimeo' | 'link' | 'invalid' | 'none'
 */
function parseMomentLink(value = '') {
  const original = String(value ?? '').trim();
  if (!original) return { kind: 'none', original: '', label: '', openUrl: '' };

  let parsed = null;
  try { parsed = new URL(original); } catch { return { kind: 'invalid', original, label: tr('media.linkBadShape', '링크 형태를 알아듣지 못했어요.'), openUrl: '' }; }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || original.length > MAX_URL_LENGTH) {
    return { kind: 'invalid', original, label: tr('media.linkScheme', 'http 또는 https 링크만 사용할 수 있어요.'), openUrl: '' };
  }

  if (YOUTUBE_HOSTS.has(parsed.hostname)) {
    const videoId = youtubeVideoId(parsed);
    if (videoId) {
      const startSeconds = startFrom(parsed);
      const openUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}${startSeconds ? `&t=${startSeconds}s` : ''}`;
      // #393: /shorts/ 주소는 세로 영상(media-preview.js 와 같은 판정).
      const vertical = /^\/shorts\//.test(parsed.pathname || '');
      return {
        kind: 'youtube', original, videoId, startSeconds, vertical,
        openUrl,
        label: startSeconds ? tr('media.youtubeLinkStart', `YouTube 링크 · 시작 ${formatStart(startSeconds)}`, { time: formatStart(startSeconds) }) : tr('media.youtubeLink', 'YouTube 링크'),
        actionLabel: tr('media.openYouTube', 'YouTube에서 열기'),
        sourceLabel: 'YouTube ↗'
      };
    }
  }

  // #791: 긴 틱톡 주소는 바로 틱톡으로 본다. 짧은 주소(vm·vt)는 번호가 없어 서버 oEmbed로 얻으므로
  // 여기서는 일반 링크로 두고, 재생기 쪽이 서버 조회로 번호를 채울 때 kind를 바꾼다.
  const tiktokId = tiktokVideoId(parsed);
  if (tiktokId) {
    const startSeconds = startFrom(parsed);
    const userMatch = /^\/@([^/]+)\/video\//.exec(parsed.pathname || '');
    const user = userMatch ? userMatch[1] : 'x';
    return {
      kind: 'tiktok', original, videoId: tiktokId, startSeconds, vertical: true,
      openUrl: `https://www.tiktok.com/@${user}/video/${tiktokId}`,
      label: startSeconds ? tr('media.tiktokLinkStart', `TikTok 링크 · 시작 ${formatStart(startSeconds)}`, { time: formatStart(startSeconds) }) : tr('media.tiktokLink', 'TikTok 링크'),
      actionLabel: tr('media.openTikTok', 'TikTok에서 열기'),
      sourceLabel: 'TikTok ↗'
    };
  }

  if (TIKTOK_SHORT_HOSTS.has(parsed.hostname)) {
    return { kind: 'tiktok', original, videoId: '', startSeconds: null, vertical: true, openUrl: parsed.href, label: tr('media.tiktokLink', 'TikTok 링크'), actionLabel: tr('media.openTikTok', 'TikTok에서 열기'), sourceLabel: 'TikTok ↗' };
  }

  // #791 2단계: 비메오 주소는 번호를 바로 얻는다. 가로 영상이라 유튜브 가로 칸과 같은 모양으로 그린다.
  // 시작 위치는 유튜브와 같은 t=/start= 표시(?t=·#t=)를 읽는다.
  const vimeoId = vimeoVideoId(parsed);
  if (vimeoId) {
    const startSeconds = startFrom(parsed);
    const segments = (parsed.pathname || '').split('/').filter(Boolean);
    const unlistedHash = parsed.hostname !== 'player.vimeo.com' && VIMEO_ID_RE.test(segments[0] || '') && segments[1] && !VIMEO_ID_RE.test(segments[1]) ? segments[1] : '';
    return {
      kind: 'vimeo', original, videoId: vimeoId, startSeconds, vertical: false,
      openUrl: `https://vimeo.com/${vimeoId}${unlistedHash ? `/${unlistedHash}` : ''}${startSeconds ? `#t=${startSeconds}s` : ''}`,
      label: startSeconds ? tr('media.vimeoLinkStart', `Vimeo 링크 · 시작 ${formatStart(startSeconds)}`, { time: formatStart(startSeconds) }) : tr('media.vimeoLink', 'Vimeo 링크'),
      actionLabel: tr('media.openVimeo', 'Vimeo에서 열기'),
      sourceLabel: 'Vimeo ↗'
    };
  }

  return { kind: 'link', original, openUrl: parsed.href, label: parsed.hostname.replace(/^www\./, ''), actionLabel: tr('media.openOriginal', '원본 링크 열기') };
}

/** 저장된 값을 알아듣지 못할 때의 안내. 원본은 지우지 않는다는 점을 먼저 말한다. */
const UNRECOGNIZED_NOTE = '저장된 링크의 형태를 알아볼 수 없어요. 입력한 값은 그대로 두었습니다.';

/**
 * 화면 표시용 해석. 각 화면은 이 결과를 markup에 넣기만 하면 되고,
 * 원본 문자열에는 손대지 않는다. 값이 비어 있으면 null.
 */
function mediaLinkView(value = '') {
  const info = parseMomentLink(value);
  if (info.kind === 'none') return null;
  if (info.kind === 'invalid') return { kind: 'invalid', href: '', text: tr('media.unrecognizedNote', UNRECOGNIZED_NOTE) };
  const start = info.kind === 'youtube' && info.startSeconds ? ' · ' + tr('media.startAt', '시작 {time}', { time: formatStart(info.startSeconds) }) : '';
  return { kind: info.kind, href: info.openUrl, text: info.actionLabel + start };
}

/** 작성창의 실시간 안내. 저장 규칙(domain.js safeUrl)과 같은 것을 미리 알려준다. */
function describeLinkForField(value = '') {
  const info = parseMomentLink(value);
  if (info.kind === 'none') return { tone: 'idle', text: '' };
  if (info.kind === 'invalid') return { tone: 'warn', text: tr('media.invalidSaveWarning', `${info.label} 저장하려고 지우지는 않아요.`, { label: info.label }) };
  if (info.kind === 'youtube') return { tone: 'ok', text: info.startSeconds ? tr('media.saveYouTubeStart', `YouTube 링크로 저장해요 · 시작 ${formatStart(info.startSeconds)}`, { time: formatStart(info.startSeconds) }) : tr('media.saveYouTube', 'YouTube 링크로 저장해요') };
  if (info.kind === 'tiktok') return { tone: 'ok', text: info.startSeconds ? tr('media.saveTikTokStart', `TikTok 링크로 저장해요 · 시작 ${formatStart(info.startSeconds)}`, { time: formatStart(info.startSeconds) }) : tr('media.saveTikTok', 'TikTok 링크로 저장해요') };
  if (info.kind === 'vimeo') return { tone: 'ok', text: info.startSeconds ? tr('media.saveVimeoStart', `Vimeo 링크로 저장해요 · 시작 ${formatStart(info.startSeconds)}`, { time: formatStart(info.startSeconds) }) : tr('media.saveVimeo', 'Vimeo 링크로 저장해요') };
  return { tone: 'ok', text: tr('media.saveGeneric', `일반 링크로 저장해요 · ${info.label}`, { label: info.label }) };
}
globalThis.LTMediaRules = {
  MAX_START_SECONDS,
  MAX_URL_LENGTH,
  parseTimeToSeconds,
  formatStart,
  startFrom,
  youtubeVideoId,
  tiktokVideoId,
  vimeoVideoId,
  tiktokShortUrl: (parsed) => parsed && TIKTOK_SHORT_HOSTS.has(parsed.hostname) ? parsed.href : '',
  parseMomentLink,
  UNRECOGNIZED_NOTE,
  mediaLinkView,
  describeLinkForField
};
})();
