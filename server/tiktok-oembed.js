import { logServerError } from './error-log.js';
// TikTok oEmbed 프록시 — 영상 제목·올린 사람·썸네일·번호만 서버에서 안전하게 가져온다.
//
// - 실제 요청은 고정 호스트 `www.tiktok.com/oembed` 하나로만 나간다. 클라이언트는
//   긴 주소나 짧은 주소(vm·vt)를 줄 수 있고, 서버가 안에서 번호를 뽑는다.
// - 성공한 응답만 24시간 캐시한다. 실패는 캐시하지 않는다.
// - 돌려주는 필드는 화이트리스트(제목·올린 사람·썸네일·영상 번호·정식 주소)뿐이다.
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';

export const TIKTOK_VIDEO_ID = /^\d{19}$/;
const TIKTOK_HOSTS = new Set(['www.tiktok.com', 'tiktok.com', 'm.tiktok.com']);
const TIKTOK_SHORT_HOSTS = new Set(['vm.tiktok.com', 'vt.tiktok.com']);
const OEMBED_ENDPOINT = 'https://www.tiktok.com/oembed';
export const DEFAULT_TIMEOUT_MS = 3000;
export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const MAX_TITLE = 200;
const MAX_AUTHOR = 120;
const MAX_THUMBNAIL = 2048;
const UPSTREAM_ERRORS = {
  400: { code: 'tiktok_missing', message: '이 영상은 없어졌어요.' },
  401: { code: 'tiktok_embed_forbidden', message: '이 영상은 다른 곳에서 보여 줄 수 없어요.' },
  403: { code: 'tiktok_private', message: '이 영상은 비공개예요.' },
  404: { code: 'tiktok_not_found', message: '이 영상을 찾을 수 없어요.' }
};

/** 긴 주소나 평문 번호에서 영상 번호만 뽑는다. 짧은 주소는 서버 조회로 얻으므로 여기서 null. */
export function tiktokVideoId(value = '') {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (TIKTOK_VIDEO_ID.test(raw)) return raw;
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  if (parsed.username || parsed.password || parsed.protocol !== 'https:') return null;
  if (!TIKTOK_HOSTS.has(parsed.hostname)) return null;
  const match = /\/video\/(\d{19})(?:[/?#]|$)/.exec(parsed.pathname || '');
  return match ? match[1] : null;
}

/** 짧은 주소인지와 짧은 주소 원본을 돌려준다. */
export function tiktokShortUrl(value = '') {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password && TIKTOK_SHORT_HOSTS.has(parsed.hostname)) return parsed.href;
  } catch {}
  return '';
}

function safeText(value, max) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed ? trimmed.slice(0, max) : '';
}

function safeThumbnail(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > MAX_THUMBNAIL) return '';
  let url;
  try { url = new URL(raw); } catch { return ''; }
  return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
}

/** oEmbed 원본 응답에서 영상 번호를 뽑는다. 응답 html 속 data-video-id가 정본이다. */
export function tiktokIdFromOembed(data) {
  const html = typeof data?.html === 'string' ? data.html : '';
  const match = /data-video-id="(\d{19})"/.exec(html);
  if (match) return match[1];
  const url = typeof data?.url === 'string' ? data.url : '';
  const fromUrl = /\/video\/(\d{19})/.exec(url);
  return fromUrl ? fromUrl[1] : '';
}

/**
 * oEmbed 응답에서 정식 주소(https://www.tiktok.com/@사용자/video/번호)를 얻는다(#791).
 * 짧은 주소(vm·vt)를 담을 때 클라이언트가 이 주소로 순간의 주소를 바꿔 저장하면, 모든 화면이 번호를 주소에서 바로 읽는다.
 * 응답 html의 cite 값이 호스트·모양·번호가 모두 맞을 때만 쓰고, 아니면 빈 값이다.
 */
export function tiktokCanonicalFromOembed(videoId, data) {
  const html = typeof data?.html === 'string' ? data.html : '';
  const match = /cite="(https:\/\/www\.tiktok\.com\/@([A-Za-z0-9._]{1,64})\/video\/(\d{19}))"/.exec(html);
  return match && match[3] === videoId ? match[1] : '';
}

/** oEmbed 원본 응답에서 표시에 쓰는 필드만 남긴다. */
export function exposedMetadata(videoId, data) {
  return {
    videoId,
    title: safeText(data?.title, MAX_TITLE),
    authorName: safeText(data?.author_name, MAX_AUTHOR),
    thumbnailUrl: safeThumbnail(data?.thumbnail_url),
    canonicalUrl: tiktokCanonicalFromOembed(videoId, data)
  };
}

export function createTiktokOembedClient({ fetchImpl = (...args) => fetch(...args), timeoutMs = DEFAULT_TIMEOUT_MS, ttlMs = DEFAULT_TTL_MS, now = () => Date.now() } = {}) {
  const cache = new Map();

  function read(key) {
    const hit = cache.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= now()) { cache.delete(key); return null; }
    return hit.value;
  }

  function remember(key, value) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, { expiresAt: now() + ttlMs, value });
  }

  async function fetchOembed(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
    try {
      const response = await fetchImpl(`${OEMBED_ENDPOINT}?url=${encodeURIComponent(url)}&format=json`, { headers: { accept: 'application/json' }, redirect: 'error', signal: controller.signal });
      if (!response.ok) {
        const upstream = UPSTREAM_ERRORS[response.status];
        if (upstream) throw new ApiError(response.status, upstream.code, upstream.message);
        throw new ApiError(502, 'tiktok_metadata', '영상 정보를 불러오지 못했어요.');
      }
      try { return await response.json(); } catch { throw new ApiError(502, 'tiktok_metadata', '영상 정보 형식을 알아보지 못했어요.'); }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, 'tiktok_unreachable', '영상 정보를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async metadata(input) {
      const directId = tiktokVideoId(input);
      const shortUrl = directId ? '' : tiktokShortUrl(input);
      if (!directId && !shortUrl) throw new ApiError(400, 'tiktok_id', 'TikTok 영상 주소가 필요해요.');
      const cacheKey = directId || shortUrl;
      const cached = read(cacheKey);
      if (cached) return { ...cached, cached: true };

      const watchUrl = directId ? `https://www.tiktok.com/@x/video/${directId}` : shortUrl;
      const data = await fetchOembed(watchUrl);
      const videoId = directId || tiktokIdFromOembed(data);
      if (!videoId) throw new ApiError(502, 'tiktok_metadata', '영상 번호를 알아보지 못했어요.');
      const value = exposedMetadata(videoId, data);
      remember(cacheKey, value);
      if (cacheKey !== videoId) remember(videoId, value);
      return { ...value, cached: false };
    },
    size: () => cache.size
  };
}

export function createTiktokOembedHandler({ authenticate, productId, client, fetchImpl, timeoutMs, ttlMs, now } = {}) {
  const resolved = client ?? createTiktokOembedClient({ fetchImpl, timeoutMs, ttlMs, now });
  const effectiveTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : DEFAULT_TTL_MS;
  const headers = { 'cache-control': `private, max-age=${Math.floor(effectiveTtl / 1000)}`, 'x-content-type-options': 'nosniff' };
  const errorHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

  return async function request(request) {
    try {
      parsePrincipal(await authenticate(request ?? {}), productId);
      if (String(request?.path ?? '') !== '/api/tiktok/oembed') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((request?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const value = String(request?.query?.get?.('url') ?? '').trim() || String(request?.query?.get?.('v') ?? '').trim();
      if (!value || (!tiktokVideoId(value) && !tiktokShortUrl(value))) throw new ApiError(400, 'tiktok_id', 'TikTok 영상 주소가 필요해요.');

      return { status: 200, body: await resolved.metadata(value), headers };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: errorHeaders };
      logServerError(error, 'lovetree-tiktok');
      return { status: 502, body: { error: { code: 'tiktok_unreachable', message: '영상 정보를 불러오지 못했어요.' } }, headers: errorHeaders };
    }
  };
}
