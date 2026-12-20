// #2566+#2626 1: 찾아서 추가 검색 — 서버 길(/api/youtube/search)만 부른다.
// 실패는 이유(reason)로만 나누고, 화면 문구는 i18n 사전(t())이 정한다.
import { VIDEO_ID_RE, safeYoutubeThumb } from './youtube-id.mjs';
import { findItemKind } from './find-kind.mjs';

export const YOUTUBE_SEARCH_MAX_QUERY = 200;
export const YOUTUBE_SEARCH_MAX_ITEMS = 8;

function cleanItem(raw) {
  const videoId = typeof raw?.videoId === 'string' ? raw.videoId.trim() : '';
  if (!VIDEO_ID_RE.test(videoId)) return null;
  const duration = Number(raw?.durationSeconds);
  const item = {
    videoId,
    title: typeof raw?.title === 'string' ? raw.title.trim().slice(0, 200) : '',
    channelTitle: typeof raw?.channelTitle === 'string' ? raw.channelTitle.trim().slice(0, 120) : '',
    thumbnailUrl: safeYoutubeThumb(raw?.thumbnailUrl),
    durationSeconds: Number.isSafeInteger(duration) && duration >= 0 ? duration : null,
    url: `https://www.youtube.com/watch?v=${videoId}`
  };
  item.kind = findItemKind(item);
  return item;
}

/** 길이 초 → 화면 글자(3:45 / 1:02:03). 모르면 빈 글자. */
export function formatVideoDuration(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) return '';
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export async function searchYoutubeVideos(query, { fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  const q = String(query ?? '').trim().replace(/\s+/g, ' ').slice(0, YOUTUBE_SEARCH_MAX_QUERY);
  if (!q) return { ok: false, reason: 'empty', items: [] };
  let res;
  try {
    res = await fetchImpl(`/api/youtube/search?q=${encodeURIComponent(q)}`, { headers: { accept: 'application/json' } });
  } catch {
    return { ok: false, reason: 'unavailable', items: [] };
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (res.status === 401) return { ok: false, reason: 'login', items: [] };
  const code = data?.error?.code;
  if (code === 'youtube_search_limit') return { ok: false, reason: 'limit', items: [] };
  if (!res.ok) return { ok: false, reason: 'unavailable', items: [] };
  const seen = new Set();
  const items = (Array.isArray(data?.items) ? data.items : [])
    .map(cleanItem)
    .filter(Boolean)
    .filter((item) => {
      if (seen.has(item.videoId)) return false;
      seen.add(item.videoId);
      return true;
    })
    .slice(0, YOUTUBE_SEARCH_MAX_ITEMS);
  return { ok: true, reason: '', items };
}
