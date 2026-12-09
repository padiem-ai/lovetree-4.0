import { ApiError } from './errors.js';
import { YOUTUBE_VIDEO_ID, youtubeVideoId } from './youtube-oembed.js';

// YouTube Data API 공통 호출부 — 재생목록 가져오기(#822)·댓글 시간 후보(#1316)·자동 태그(#2369)가 같이 쓴다.
//
// - 키는 LT_YOUTUBE_API_KEY 환경 변수에서만 읽고, 헤더로만 보낸다. 키를 로그·오류·반환값에 넣지 않는다.
// - 호출은 videos.list, playlistItems.list, commentThreads.list 세 가지만 쓴다(search.list는 쓰지 않는다).
// - 하루 사용 단위 상한을 세고, 영상 정보는 영상 id별로 캐시한다(캐시 적중은 단위를 쓰지 않는다).
// - 호출할 때마다 종류별 요청·호출·단위·캐시 적중 수만 집계한다(영상 제목·댓글 원문·사용자 정보는 남기지 않는다).
//   집계 읽기는 usage()가 맡는다 — 관리자 사용량 화면(#2407)이 같은 값을 읽는다.
// - 키 없음·한도 초과·어떤 실패든 사용 흐름을 막지 않도록 같은 안내("지금은 불러올 수 없어요.")로 끝낸다.
//   응답 코드는 숨기지 않되 위로 올리는 오류에는 upstream 본문이나 키를 넣지 않는다(details.reason만 둔다).

const ENDPOINT_BASE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
const THUMBNAIL_HOST = /(?:^|\.)ytimg\.com$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{8,128}$/;
const BARE_PLAYLIST_ID = /^[A-Za-z0-9_-]{13,128}$/;

export const YOUTUBE_UNAVAILABLE_MESSAGE = '지금은 불러올 수 없어요.';
export const DEFAULT_DAILY_QUOTA_CAP = 10000;
export const DEFAULT_TIMEOUT_MS = 5000;
export const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const VIDEOS_BATCH = 50;
const MAX_PLAYLIST_ITEMS = 5000;
const MAX_TITLE = 200;
const MAX_CHANNEL = 120;
const MAX_COMMENT_TEXT = 2000;
const PLACEHOLDER_TITLES = new Set(['Deleted video', 'Private video']);

function unavailable(reason) {
  return new ApiError(503, 'youtube_unavailable', YOUTUBE_UNAVAILABLE_MESSAGE, { reason });
}

function safeText(value, max) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed ? trimmed.slice(0, max) : '';
}

function safeId(value) {
  const id = String(value ?? '').trim();
  return YOUTUBE_VIDEO_ID.test(id) ? id : null;
}

function safeThumbnailUrl(thumbnails) {
  if (!thumbnails || typeof thumbnails !== 'object') return '';
  for (const size of ['maxres', 'standard', 'high', 'medium', 'default']) {
    const raw = String(thumbnails[size]?.url ?? '').trim();
    if (!raw || raw.length > 2048) continue;
    let url;
    try { url = new URL(raw); } catch { continue; }
    if (url.protocol === 'https:' && THUMBNAIL_HOST.test(url.hostname)) return url.href;
  }
  return '';
}

function uploadDateOf(publishedAt) {
  return typeof publishedAt === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(publishedAt) ? publishedAt.slice(0, 10) : '';
}

function durationSecondsOf(value) {
  const match = typeof value === 'string' ? value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/) : null;
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  return Math.round(Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0));
}

function countOf(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 공개 재생목록 주소나 재생목록 id에서 id만 뽑는다. 그 밖은 null. */
export function youtubePlaylistId(value = '') {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (BARE_PLAYLIST_ID.test(raw)) return raw;
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  if (parsed.username || parsed.password || parsed.protocol !== 'https:') return null;
  if (!YOUTUBE_HOSTS.has(parsed.hostname)) return null;
  const list = parsed.searchParams.get('list') ?? '';
  return PLAYLIST_ID.test(list) ? list : null;
}

/** videos.list 원본 항목에서 쓰는 필드만 남긴다. */
export function exposedVideo(item) {
  const videoId = safeId(item?.id);
  if (!videoId) return null;
  const snippet = item?.snippet ?? {};
  const publishedAt = typeof snippet.publishedAt === 'string' ? snippet.publishedAt : '';
  const tags = Array.isArray(snippet.tags)
    ? snippet.tags.filter((tag) => typeof tag === 'string' && tag.trim()).slice(0, 20).map((tag) => tag.trim().slice(0, 50))
    : [];
  return {
    videoId,
    title: safeText(snippet.title, MAX_TITLE),
    channelTitle: safeText(snippet.channelTitle, MAX_CHANNEL),
    publishedAt,
    uploadDate: uploadDateOf(publishedAt),
    thumbnailUrl: safeThumbnailUrl(snippet.thumbnails),
    durationSeconds: durationSecondsOf(item?.contentDetails?.duration),
    categoryId: safeText(snippet.categoryId, 20),
    tags,
    cached: false
  };
}

function exposedPlaylistItem(item) {
  const videoId = safeId(item?.snippet?.resourceId?.videoId ?? item?.contentDetails?.videoId);
  const title = safeText(item?.snippet?.title, MAX_TITLE);
  if (!videoId || PLACEHOLDER_TITLES.has(title)) return null;
  const position = Number(item?.snippet?.position);
  return {
    videoId,
    title,
    thumbnailUrl: safeThumbnailUrl(item?.snippet?.thumbnails),
    position: Number.isFinite(position) && position >= 0 ? Math.floor(position) : 0
  };
}

function exposedCommentThread(item) {
  const top = item?.snippet?.topLevelComment;
  const snippet = top?.snippet ?? {};
  return {
    commentId: safeText(top?.id ?? item?.id, 128),
    text: safeText(snippet.textOriginal ?? snippet.textDisplay, MAX_COMMENT_TEXT),
    likeCount: countOf(snippet.likeCount),
    publishedAt: typeof snippet.publishedAt === 'string' ? snippet.publishedAt : '',
    updatedAt: typeof snippet.updatedAt === 'string' ? snippet.updatedAt : '',
    totalReplyCount: countOf(item?.snippet?.totalReplyCount)
  };
}

export function createYoutubeDataClient({
  fetchImpl = (...args) => fetch(...args),
  timeoutMs = DEFAULT_TIMEOUT_MS,
  ttlMs = DEFAULT_CACHE_TTL_MS,
  dailyQuotaCap = DEFAULT_DAILY_QUOTA_CAP,
  now = () => Date.now(),
  apiKey
} = {}) {
  const cap = Number.isFinite(dailyQuotaCap) && dailyQuotaCap > 0 ? Math.floor(dailyQuotaCap) : DEFAULT_DAILY_QUOTA_CAP;
  const cache = new Map();
  let quotaDay = '';
  let quotaUsed = 0;
  const emptyUsage = () => ({
    videos: { requests: 0, calls: 0, units: 0, cacheHits: 0 },
    playlistItems: { requests: 0, calls: 0, units: 0, cacheHits: 0 },
    commentThreads: { requests: 0, calls: 0, units: 0, cacheHits: 0 }
  });
  let dailyUsage = emptyUsage();

  function rollQuotaDay() {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (day !== quotaDay) { quotaDay = day; quotaUsed = 0; dailyUsage = emptyUsage(); }
  }

  function recordRequest(kind) {
    rollQuotaDay();
    dailyUsage[kind].requests += 1;
  }

  function recordCall(kind) {
    dailyUsage[kind].calls += 1;
    dailyUsage[kind].units += 1;
  }

  function readCache(videoId) {
    const hit = cache.get(videoId);
    if (!hit) return null;
    if (hit.expiresAt <= now()) { cache.delete(videoId); return null; }
    return hit.value;
  }

  function remember(videoId, value) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(videoId, { expiresAt: now() + ttlMs, value });
  }

  async function request(endpoint, params) {
    const key = String(apiKey ?? process.env.LT_YOUTUBE_API_KEY ?? '').trim();
    if (!key) throw unavailable('no_key');
    rollQuotaDay();
    if (quotaUsed >= cap) throw unavailable('quota');
    quotaUsed += 1;
    recordCall(endpoint);

    const query = new URLSearchParams(params);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
    let response;
    try {
      response = await fetchImpl(`${ENDPOINT_BASE}/${endpoint}?${query}`, {
        headers: { accept: 'application/json', 'x-goog-api-key': key },
        redirect: 'error',
        signal: controller.signal
      });
    } catch {
      throw unavailable('unreachable');
    } finally {
      clearTimeout(timer);
    }
    if (!response?.ok) throw unavailable('upstream');
    let data;
    try { data = await response.json(); } catch { throw unavailable('format'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw unavailable('format');
    return data;
  }

  async function videos(ids) {
    if (!Array.isArray(ids)) return [];
    const wanted = [...new Set(ids.map(safeId).filter(Boolean))];
    if (!wanted.length) return [];
    recordRequest('videos');
    const found = new Map();
    const missing = [];
    for (const videoId of wanted) {
      const hit = readCache(videoId);
      if (hit) { found.set(videoId, { ...hit, cached: true }); dailyUsage.videos.cacheHits += 1; }
      else missing.push(videoId);
    }
    for (let i = 0; i < missing.length; i += VIDEOS_BATCH) {
      const chunk = missing.slice(i, i + VIDEOS_BATCH);
      const data = await request('videos', { part: 'snippet,contentDetails', id: chunk.join(','), maxResults: String(chunk.length) });
      for (const item of Array.isArray(data.items) ? data.items : []) {
        const value = exposedVideo(item);
        if (!value) continue;
        remember(value.videoId, value);
        if (chunk.includes(value.videoId)) found.set(value.videoId, value);
      }
    }
    return wanted.filter((videoId) => found.has(videoId)).map((videoId) => found.get(videoId));
  }

  async function playlistItemsPage({ playlistId, pageToken = '' } = {}) {
    const id = youtubePlaylistId(playlistId);
    if (!id) throw new ApiError(400, 'youtube_playlist', '재생목록 주소를 확인해 주세요.');
    recordRequest('playlistItems');
    const params = { part: 'snippet,contentDetails', playlistId: id, maxResults: '50' };
    const token = String(pageToken ?? '').trim();
    if (token) params.pageToken = token;
    const data = await request('playlistItems', params);
    const raw = Array.isArray(data.items) ? data.items : [];
    const items = raw.map(exposedPlaylistItem).filter(Boolean);
    return {
      playlistId: id,
      items,
      skipped: raw.length - items.length,
      nextPageToken: safeText(data.nextPageToken, 512),
      totalResults: countOf(data.pageInfo?.totalResults)
    };
  }

  async function playlistItems({ playlistId, limit = MAX_PLAYLIST_ITEMS } = {}) {
    const wanted = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), MAX_PLAYLIST_ITEMS) : MAX_PLAYLIST_ITEMS;
    const items = [];
    let skipped = 0;
    let totalResults = 0;
    let pageToken = '';
    let truncated = false;
    while (items.length < wanted) {
      const page = await playlistItemsPage({ playlistId, pageToken });
      totalResults = page.totalResults || totalResults;
      skipped += page.skipped;
      items.push(...page.items.slice(0, wanted - items.length));
      pageToken = page.nextPageToken;
      if (!pageToken) break;
      if (items.length >= wanted) truncated = true;
    }
    if (!pageToken) truncated = false;
    return { playlistId: youtubePlaylistId(playlistId), items, skipped, totalResults, truncated };
  }

  async function commentThreads({ videoId, pageToken = '', maxResults = 100, order = 'relevance' } = {}) {
    const id = safeId(videoId) ?? youtubeVideoId(videoId);
    if (!id) throw new ApiError(400, 'youtube_id', 'YouTube 영상 주소나 11자리 영상 id가 필요해요.');
    recordRequest('commentThreads');
    const count = Number.isFinite(maxResults) ? Math.min(100, Math.max(1, Math.floor(maxResults))) : 100;
    const params = {
      part: 'snippet',
      videoId: id,
      maxResults: String(count),
      order: order === 'time' ? 'time' : 'relevance',
      textFormat: 'plainText'
    };
    const token = String(pageToken ?? '').trim();
    if (token) params.pageToken = token;
    const data = await request('commentThreads', params);
    return {
      videoId: id,
      items: (Array.isArray(data.items) ? data.items : []).map(exposedCommentThread),
      nextPageToken: safeText(data.nextPageToken, 512),
      totalResults: countOf(data.pageInfo?.totalResults)
    };
  }

  return {
    videos,
    playlistItemsPage,
    playlistItems,
    commentThreads,
    quota() {
      rollQuotaDay();
      return { date: quotaDay, used: quotaUsed, cap, remaining: Math.max(0, cap - quotaUsed) };
    },
    // 오늘치 집계 읽기(#2407 관리자 사용량 화면용). 사본을 돌려줘 읽는 쪽이 안을 바꿔도 집계가 흔들리지 않는다.
    usage() {
      rollQuotaDay();
      return {
        date: quotaDay,
        totalUnits: quotaUsed,
        kinds: {
          videos: { ...dailyUsage.videos },
          playlistItems: { ...dailyUsage.playlistItems },
          commentThreads: { ...dailyUsage.commentThreads }
        }
      };
    },
    size: () => cache.size
  };
}

