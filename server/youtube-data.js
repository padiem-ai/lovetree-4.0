import { ApiError } from './errors.js';
import { YOUTUBE_VIDEO_ID, youtubeVideoId } from './youtube-oembed.js';

// YouTube Data API 공통 호출부 — 재생목록 가져오기(#822)·장면 후보의 설명 챕터(#1316)·자동 태그(#2369)가 같이 쓴다.
//
// - 키는 LT_YOUTUBE_API_KEY 환경 변수에서만 읽고, 헤더로만 보낸다. 키를 로그·오류·반환값에 넣지 않는다.
// - 호출은 videos.list, playlistItems.list, playlists.list(목록 이름), commentThreads.list와 검색용 search.list만 쓴다.
// - 하루 사용 단위 상한을 세고, 영상 정보는 영상 id별로, 검색 결과는 낱말별로 캐시한다(캐시 적중은 단위를 쓰지 않는다).
//   단위 셈은 호출 종류마다 다르다(search.list 100단위, 그 밖은 1단위) — ENDPOINT_UNITS가 정한다.
//   하루 기준은 태평양 시간(America/Los_Angeles) 자정이다 — 구글 한도가 그 시간에 새로 시작한다. 기본 상한은
//   9000단위이고 LT_YOUTUBE_DAILY_CAP 환경 변수로 낮추거나 올릴 수 있다. quota()·usage()는 다음 리셋 시각
//   (resetsAt, ISO 시각)을 같이 돌려준다.
// - 구글이 한도 초과(403 quotaExceeded 등)로 답하면 그날은 더 호출하지 않고 quota 상태로 둔다.
// - 호출할 때마다 종류별 요청·호출·단위·캐시 적중 수만 집계한다(영상 제목·댓글 원문·사용자 정보는 남기지 않는다).
//   집계 읽기는 usage()가 맡는다 — 관리자 사용량 화면(#2407)이 같은 값을 읽는다.
// - 키 없음·한도 초과·어떤 실패든 사용 흐름을 막지 않도록 같은 안내("지금은 불러올 수 없어요.")로 끝낸다.
//   응답 코드는 숨기지 않되 위로 올리는 오류에는 upstream 본문이나 키를 넣지 않는다(details.reason만 둔다).
// - 단 재생목록을 공개로 읽을 수 없다는 구글 답(없는 목록·잘못된 id·비공개)은 404 youtube_playlist로 나누고
//   details.reason에 not_found(믹스 RD…는 mix)만 둔다 — 화면이 주소를 고치라고 알릴 수 있게 한다(#822).

const ENDPOINT_BASE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
const THUMBNAIL_HOST = /(?:^|\.)ytimg\.com$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{8,128}$/;
const BARE_PLAYLIST_ID = /^[A-Za-z0-9_-]{13,128}$/;

export const YOUTUBE_UNAVAILABLE_MESSAGE = '지금은 불러올 수 없어요.';
export const DEFAULT_DAILY_QUOTA_CAP = 9000;
export const DEFAULT_TIMEOUT_MS = 5000;
export const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const SEARCH_UNITS_PER_CALL = 100;
// #3184: 한 번에 받는 결과 수. search.list 는 몇 개를 받아도 100단위이고, 길이 채우기도 50개까지 한 번(1단위)이라 쓰는 양은 같다.
export const SEARCH_MAX_RESULTS = 25;
const ENDPOINT_UNITS = Object.freeze({ search: SEARCH_UNITS_PER_CALL });
const MAX_CACHE_ENTRIES = 500;
const VIDEOS_BATCH = 50;
const MAX_PLAYLIST_ITEMS = 5000;
const MAX_TITLE = 200;
const MAX_CHANNEL = 120;
const MAX_COMMENT_TEXT = 2000;
const MAX_DESCRIPTION = 5000;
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
    // #1316: 설명 원문은 호출부 안에서만 챕터 추출에 쓰고, 후보 응답·캐시에는 챕터만 남긴다.
    description: safeText(snippet.description, MAX_DESCRIPTION),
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

/** search.list 항목에서 후보에 쓸 것만 남긴다(길이는 videos.list로 채운다). */
function exposedSearchItem(item) {
  const videoId = safeId(item?.id?.videoId ?? item?.id);
  if (!videoId) return null;
  const snippet = item?.snippet ?? {};
  return {
    videoId,
    title: safeText(snippet.title, MAX_TITLE),
    channelTitle: safeText(snippet.channelTitle, MAX_CHANNEL),
    thumbnailUrl: safeThumbnailUrl(snippet.thumbnails)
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

// ---- 태평양 시간 하루 기준 ----
// 구글 한도는 태평양 시간 자정에 새로 시작하므로 날짜 판정과 리셋 시각을 모두 그 기준으로 낸다.
// Intl 포맷 하나로 벽시계를 읽고, 다음 자정의 UTC 시각은 오프셋을 두 번 맞춰 구한다(서머타임 전환일도 맞는다).
const PACIFIC_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

function pacificParts(t) {
  const out = {};
  for (const part of PACIFIC_PARTS.formatToParts(new Date(t))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

function pacificDayKeyOf(t) {
  const p = pacificParts(t);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function pacificMidnightUtcMs(year, month, day) {
  const wall = Date.UTC(year, month - 1, day);
  let utc = wall;
  for (let i = 0; i < 3; i += 1) {
    const p = pacificParts(utc);
    const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utc;
    const next = wall - offset;
    if (next === utc) break;
    utc = next;
  }
  return utc;
}

function nextPacificResetMs(t) {
  const p = pacificParts(t);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  return pacificMidnightUtcMs(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

function envDailyCap() {
  const n = Number(process.env.LT_YOUTUBE_DAILY_CAP);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

/** 구글 오류 답에서 이유 낱말(error.errors[].reason·error.details[].reason)만 읽는다. 본문은 위로 올리지 않는다. */
async function upstreamReasons(response) {
  let data;
  try { data = await response.json(); } catch { return []; }
  const error = data?.error ?? {};
  const entries = [...(Array.isArray(error.errors) ? error.errors : []), ...(Array.isArray(error.details) ? error.details : [])];
  return entries.map((entry) => (typeof entry?.reason === 'string' ? entry.reason : '')).filter(Boolean);
}

/** 구글 한도 초과 답인지(403 quotaExceeded·dailyLimitExceeded, 429). */
function isQuotaExceeded(status, reasons) {
  if (status === 429) return true;
  return status === 403 && (reasons.includes('quotaExceeded') || reasons.includes('dailyLimitExceeded'));
}

// 재생목록을 공개로 읽을 수 없다는 구글 답(#822): 없는 목록(404 playlistNotFound)·받지 않는 id(400 invalid…)·
// 비공개 목록(403 playlistItemsNotAccessible)·읽기를 지원하지 않는 목록(playlistOperationUnsupported).
// 키 문제는 목록 탓이 아니므로 빼고 upstream으로 둔다.
const PLAYLIST_UNREADABLE_REASONS = new Set(['playlistNotFound', 'playlistItemsNotAccessible', 'playlistOperationUnsupported', 'invalid', 'invalidValue', 'invalidParameter']);
const KEY_PROBLEM_REASONS = new Set(['keyInvalid', 'keyExpired', 'API_KEY_INVALID', 'API_KEY_EXPIRED']);

function isPlaylistUnreadable(status, reasons) {
  if (reasons.some((reason) => KEY_PROBLEM_REASONS.has(reason))) return false;
  return status === 404 || reasons.some((reason) => PLAYLIST_UNREADABLE_REASONS.has(reason));
}

// 믹스(list=RD…)는 유튜브가 영상마다 그때그때 만드는 목록이라 API로 읽을 수 없다 — 따로 알린다.
function playlistUnreadable(playlistId) {
  const reason = String(playlistId ?? '').startsWith('RD') ? 'mix' : 'not_found';
  return new ApiError(404, 'youtube_playlist', '재생목록 주소를 확인해 주세요.', { reason });
}

export function createYoutubeDataClient({
  fetchImpl = (...args) => fetch(...args),
  timeoutMs = DEFAULT_TIMEOUT_MS,
  ttlMs = DEFAULT_CACHE_TTL_MS,
  dailyQuotaCap,
  now = () => Date.now(),
  apiKey,
  // #2407 3단계: 날짜별 합계(lovetree_usage_daily)에 이름만 넘긴다. 세기 실패가 호출을 막지 않는다.
  onUsage = null
} = {}) {
  const cap = (Number.isFinite(dailyQuotaCap) && dailyQuotaCap > 0 ? Math.floor(dailyQuotaCap) : null)
    ?? envDailyCap()
    ?? DEFAULT_DAILY_QUOTA_CAP;
  const cache = new Map();
  const searchCache = new Map();
  let quotaDay = '';
  let quotaUsed = 0;
  let quotaBlocked = false;
  const emptyUsage = () => ({
    videos: { requests: 0, calls: 0, units: 0, cacheHits: 0 },
    playlistItems: { requests: 0, calls: 0, units: 0, cacheHits: 0 },
    playlists: { requests: 0, calls: 0, units: 0, cacheHits: 0 },
    commentThreads: { requests: 0, calls: 0, units: 0, cacheHits: 0 },
    search: { requests: 0, calls: 0, units: 0, cacheHits: 0 }
  });
  let dailyUsage = emptyUsage();

  function rollQuotaDay() {
    const day = pacificDayKeyOf(now());
    if (day !== quotaDay) { quotaDay = day; quotaUsed = 0; quotaBlocked = false; dailyUsage = emptyUsage(); }
  }

  function resetsAt() {
    return new Date(nextPacificResetMs(now())).toISOString();
  }

  function recordRequest(kind) {
    rollQuotaDay();
    dailyUsage[kind].requests += 1;
  }

  // #2407 3단계: 개수만 넘긴다(제목·댓글 원문·영상 id는 넘기지 않는다). 세기 실패를 삼킨다.
  function emitUsage(metric, count = 1) {
    try { onUsage?.(metric, count); } catch { /* 세기 실패가 호출을 막지 않는다 */ }
  }

  const KIND_UNITS_METRIC = { videos: 'youtube_units_videos', playlistItems: 'youtube_units_playlist', playlists: 'youtube_units_playlist', commentThreads: 'youtube_units_comments', search: 'youtube_units_search' };

  function recordCall(kind) {
    const units = ENDPOINT_UNITS[kind] ?? 1;
    dailyUsage[kind].calls += 1;
    dailyUsage[kind].units += units;
    emitUsage('youtube_units', units);
    emitUsage(KIND_UNITS_METRIC[kind], units);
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

  function readSearchCache(query) {
    const hit = searchCache.get(query);
    if (!hit) return null;
    if (hit.expiresAt <= now()) { searchCache.delete(query); return null; }
    return hit.value;
  }

  function rememberSearch(query, value) {
    if (searchCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = searchCache.keys().next().value;
      if (oldest !== undefined) searchCache.delete(oldest);
    }
    searchCache.set(query, { expiresAt: now() + ttlMs, value });
  }

  async function request(endpoint, params) {
    const key = String(apiKey ?? process.env.LT_YOUTUBE_API_KEY ?? '').trim();
    if (!key) { emitUsage('youtube_failed'); throw unavailable('no_key'); }
    rollQuotaDay();
    const units = ENDPOINT_UNITS[endpoint] ?? 1;
    if (quotaBlocked || quotaUsed + units > cap) { emitUsage('youtube_quota'); throw unavailable('quota'); }
    quotaUsed += units;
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
      emitUsage('youtube_failed');
      throw unavailable('unreachable');
    } finally {
      clearTimeout(timer);
    }
    if (!response?.ok) {
      const status = response?.status;
      const reasons = response ? await upstreamReasons(response) : [];
      if (isQuotaExceeded(status, reasons)) { quotaBlocked = true; emitUsage('youtube_quota'); throw unavailable('quota'); }
      if (endpoint === 'playlistItems' && isPlaylistUnreadable(status, reasons)) throw playlistUnreadable(params.playlistId);
      emitUsage('youtube_failed');
      throw unavailable('upstream');
    }
    let data;
    try { data = await response.json(); } catch { emitUsage('youtube_failed'); throw unavailable('format'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { emitUsage('youtube_failed'); throw unavailable('format'); }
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
      if (hit) { found.set(videoId, { ...hit, cached: true }); dailyUsage.videos.cacheHits += 1; emitUsage('youtube_cache_hits'); }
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

  // #3193: 재생목록 이름 하나만 읽는다. 하루 한도와 집계는 다른 호출과 같은 한 곳(request)에서 센다.
  // 읽지 못하면 오류를 그대로 올린다 — 목록 미리보기는 이름을 잃어도 목록은 돌려줘야 하므로 부르는 쪽이 삼킨다.
  async function playlistTitle(playlistId) {
    const id = youtubePlaylistId(playlistId);
    if (!id) throw new ApiError(400, 'youtube_playlist', '재생목록 주소를 확인해 주세요.');
    recordRequest('playlists');
    const data = await request('playlists', { part: 'snippet', fields: 'items(id,snippet/title)', id, maxResults: '1' });
    const items = Array.isArray(data.items) ? data.items : [];
    const item = items.find((row) => row && row.id === id) || items[0] || null;
    return safeText(item?.snippet?.title, MAX_TITLE);
  }

  // #2566: 낱말 검색(search.list 100단위) → 길이 채우기(videos.list 한 번, 캐시 적중분은 호출 없음).
  // 같은 낱말(다듬어 같아진 낱말) 결과는 캐시에서 돌려줘 구글을 다시 부르지 않는다.
  async function searchVideos(query) {
    const q = safeText(query, 200).replace(/\s+/g, ' ');
    if (!q) throw new ApiError(400, 'youtube_search_query', '검색할 낱말을 넣어 주세요.');
    recordRequest('search');
    const hit = readSearchCache(q);
    if (hit) {
      dailyUsage.search.cacheHits += 1;
      emitUsage('youtube_cache_hits');
      return hit.map((item) => ({ ...item }));
    }
    const data = await request('search', { part: 'snippet', type: 'video', maxResults: String(SEARCH_MAX_RESULTS), q });
    const seen = new Set();
    const found = [];
    for (const item of Array.isArray(data.items) ? data.items : []) {
      const value = exposedSearchItem(item);
      if (!value || seen.has(value.videoId)) continue;
      seen.add(value.videoId);
      found.push(value);
      if (found.length >= SEARCH_MAX_RESULTS) break;
    }
    let details = new Map();
    if (found.length) {
      try {
        details = new Map((await videos(found.map((item) => item.videoId))).map((video) => [video.videoId, video]));
      } catch { details = new Map(); }
    }
    const items = found.map((item) => {
      const detail = details.get(item.videoId);
      return {
        videoId: item.videoId,
        title: detail?.title || item.title,
        channelTitle: detail?.channelTitle || item.channelTitle,
        thumbnailUrl: detail?.thumbnailUrl || item.thumbnailUrl,
        durationSeconds: detail?.durationSeconds ?? null,
        url: `https://www.youtube.com/watch?v=${item.videoId}`
      };
    });
    rememberSearch(q, items);
    return items.map((item) => ({ ...item }));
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
    playlistTitle,
    commentThreads,
    searchVideos,
    quota() {
      rollQuotaDay();
      return {
        date: quotaDay,
        used: quotaUsed,
        cap,
        remaining: quotaBlocked ? 0 : Math.max(0, cap - quotaUsed),
        blocked: quotaBlocked,
        resetsAt: resetsAt()
      };
    },
    // 오늘치 집계 읽기(#2407 관리자 사용량 화면용). 사본을 돌려줘 읽는 쪽이 안을 바꿔도 집계가 흔들리지 않는다.
    usage() {
      rollQuotaDay();
      return {
        date: quotaDay,
        totalUnits: quotaUsed,
        blocked: quotaBlocked,
        resetsAt: resetsAt(),
        kinds: {
          videos: { ...dailyUsage.videos },
          playlistItems: { ...dailyUsage.playlistItems },
          playlists: { ...dailyUsage.playlists },
          commentThreads: { ...dailyUsage.commentThreads },
          search: { ...dailyUsage.search }
        }
      };
    },
    size: () => cache.size
  };
}

