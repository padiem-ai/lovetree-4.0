import { logServerError } from './error-log.js';
// TikTok oEmbed 프록시 — 영상 제목·올린 사람·썸네일·번호만 서버에서 안전하게 가져온다.
//
// - 실제 요청은 고정 호스트 `www.tiktok.com`의 oembed와 영상 페이지로만 나간다. 클라이언트는
//   긴 주소나 짧은 주소(vm·vt)를 줄 수 있고, 서버가 안에서 번호를 뽑는다.
// - 운영 oEmbed는 200을 주면서도 title·author_name·thumbnail_url을 담지 않는다(2026-12 실측).
//   제목·썸네일이 없을 때만 같은 호스트의 영상 페이지를 읽어 표지와 설명을 쓴다. 짧은 주소는
//   oEmbed가 400이라, 먼저 따라가 정식 주소에서 번호를 얻는다.
// - 제목을 얻은 성공 응답만 24시간 캐시한다. 실패나 빈 제목은 캐시하지 않는다.
// - 돌려주는 필드는 화이트리스트(제목·올린 사람·썸네일·영상 번호·정식 주소)뿐이다.
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { REQUEST_RATE_LIMITS, rateRequest, retryAfterHeaders } from './rate-limit.js';

export const TIKTOK_VIDEO_ID = /^\d{19}$/;
const TIKTOK_HOSTS = new Set(['www.tiktok.com', 'tiktok.com', 'm.tiktok.com']);
const TIKTOK_SHORT_HOSTS = new Set(['vm.tiktok.com', 'vt.tiktok.com']);
const OEMBED_ENDPOINT = 'https://www.tiktok.com/oembed';
const PAGE_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const REHYDRATION_SCRIPT = /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/;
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
  // 운영 oEmbed의 html에는 번호가 iframe 주소와 embed_product_id에만 남는다.
  const embedded = /embed_product_id"?\s*:\s*"?(\d{19})/.exec(html) || /\/player\/v1\/(\d{19})/.exec(html);
  if (embedded) return embedded[1];
  const url = typeof data?.url === 'string' ? data.url : '';
  const fromUrl = /\/video\/(\d{19})/.exec(url);
  return fromUrl ? fromUrl[1] : '';
}

/** 긴 주소에서 올린 사람 이름표(@사용자)를 뽑는다. 없으면 빈 값이다. */
export function tiktokAuthorFromWatchUrl(value = '') {
  try {
    const parsed = new URL(String(value ?? '').trim());
    const match = /^@([A-Za-z0-9._]{1,64})$/.exec((parsed.pathname || '').split('/').filter(Boolean)[0] || '');
    return match ? match[1] : '';
  } catch { return ''; }
}

/** 정식 주소에서 번호·올린 사람·정식 주소를 뽑는다(따라간 짧은 주소의 도착지 검증용). */
export function tiktokFromWatchUrl(value = '') {
  const videoId = tiktokVideoId(value);
  if (!videoId) return null;
  const author = tiktokAuthorFromWatchUrl(value);
  return { videoId, author, canonicalUrl: author ? `https://www.tiktok.com/@${author}/video/${videoId}` : '' };
}

/** HTML 엔티티를 최소한으로 되돌린다(메타 태그 검색용). */
function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => { try { return String.fromCodePoint(Number(code)); } catch { return _; } })
    .replace(/&amp;/g, '&');
}

/** 영상 페이지(정적 데이터)에서 요청한 영상과 같은 번호의 제목·올린 사람·표지를 꺼낸다. */
export function pageMetadataFromHtml(html, videoId) {
  const text = String(html || '');
  const empty = { title: '', authorName: '', thumbnailUrl: '' };
  if (!text || !TIKTOK_VIDEO_ID.test(String(videoId || ''))) return empty;
  const matched = REHYDRATION_SCRIPT.exec(text);
  if (matched) {
    try {
      const data = JSON.parse(matched[1]);
      const item = data?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
      if (item && String(item.id) === String(videoId)) {
        const video = item.video || {};
        return {
          title: safeText(item.desc, MAX_TITLE),
          authorName: safeText(item.author?.uniqueId || item.author?.nickname, MAX_AUTHOR),
          thumbnailUrl: safeThumbnail(video.originCover || video.cover || video.dynamicCover)
        };
      }
      return empty;
    } catch { /* 아래 메타 태그로 물러난다 */ }
  }
  const ogTitle = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/.exec(text)
    || /<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:title["']/.exec(text);
  return { ...empty, title: safeText(decodeHtmlEntities(ogTitle?.[1] || ''), MAX_TITLE) };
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

  // 짧은 주소는 oEmbed가 받지 못하므로(400), 한 번만 따라가 정식 주소에서 번호를 얻는다.
  // 도착지 호스트가 틱톡 계열이고 번호 모양이 맞을 때만 받아들인다(열린 리다이렉트 방지).
  async function resolveShort(shortUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
    try {
      const response = await fetchImpl(shortUrl, {
        headers: { accept: 'text/html', 'user-agent': PAGE_USER_AGENT },
        redirect: 'manual',
        signal: controller.signal
      });
      const location = response?.headers?.get?.('location') || '';
      if (!location || !(response.status >= 300 && response.status < 400)) return null;
      let target;
      try { target = new URL(location, shortUrl); } catch { return null; }
      if (!TIKTOK_HOSTS.has(target.hostname) && !TIKTOK_SHORT_HOSTS.has(target.hostname)) return null;
      return tiktokFromWatchUrl(target.href);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // oEmbed가 제목·표지를 주지 않을 때만 정본 영상 페이지를 읽는다. 실패하면 빈 값으로
  // 두고 링크 저장은 막지 않는다(화면 쪽 기본 제목으로 물러난다). 페이지 크기에는 상한을 둔다.
  async function fetchPageMetadata(videoId, author = '') {
    const handle = /^[A-Za-z0-9._]{1,64}$/.test(author) ? author : 'tiktok';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
    try {
      const response = await fetchImpl(`https://www.tiktok.com/@${handle}/video/${videoId}`, {
        headers: { accept: 'text/html', 'user-agent': PAGE_USER_AGENT },
        redirect: 'follow',
        signal: controller.signal
      });
      if (!response?.ok || typeof response.text !== 'function') return { title: '', authorName: '', thumbnailUrl: '' };
      const finalUrl = String(response.url || '');
      if (finalUrl) {
        try {
          const parsed = new URL(finalUrl);
          if (!TIKTOK_HOSTS.has(parsed.hostname) || !parsed.pathname.includes(`/video/${videoId}`)) return { title: '', authorName: '', thumbnailUrl: '' };
        } catch { return { title: '', authorName: '', thumbnailUrl: '' }; }
      }
      const length = Number(response.headers?.get?.('content-length'));
      if (Number.isFinite(length) && length > MAX_PAGE_BYTES) return { title: '', authorName: '', thumbnailUrl: '' };
      const html = await response.text();
      return String(html || '').length > MAX_PAGE_BYTES ? { title: '', authorName: '', thumbnailUrl: '' } : pageMetadataFromHtml(html, videoId);
    } catch {
      return { title: '', authorName: '', thumbnailUrl: '' };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async metadata(input) {
      let videoId = tiktokVideoId(input);
      let author = videoId ? tiktokAuthorFromWatchUrl(input) : '';
      let canonicalUrl = videoId && author ? `https://www.tiktok.com/@${author}/video/${videoId}` : '';
      const shortUrl = videoId ? '' : tiktokShortUrl(input);
      if (!videoId && !shortUrl) throw new ApiError(400, 'tiktok_id', 'TikTok 영상 주소가 필요해요.');
      // 짧은 주소로 캐시된 답이 있으면 해석부터 다시 하지 않는다.
      const earlyHit = read(videoId || shortUrl);
      if (earlyHit) return { ...earlyHit, cached: true };
      if (!videoId) {
        const resolved = await resolveShort(shortUrl);
        if (resolved) { videoId = resolved.videoId; author = resolved.author; canonicalUrl = resolved.canonicalUrl; }
      }
      const cacheKey = videoId || shortUrl;
      const cached = read(cacheKey);
      if (cached) return { ...cached, cached: true };

      const watchUrl = canonicalUrl || (videoId ? `https://www.tiktok.com/@${author || 'x'}/video/${videoId}` : shortUrl);
      const data = await fetchOembed(watchUrl);
      videoId = videoId || tiktokIdFromOembed(data);
      if (!videoId) throw new ApiError(502, 'tiktok_metadata', '영상 번호를 알아보지 못했어요.');
      const value = exposedMetadata(videoId, data);
      if (canonicalUrl) value.canonicalUrl = canonicalUrl;
      if (!value.authorName && author) value.authorName = safeText(author, MAX_AUTHOR);
      if (!value.title || !value.thumbnailUrl) {
        const page = await fetchPageMetadata(videoId, author);
        if (!value.title && page.title) value.title = page.title;
        if (!value.authorName && page.authorName) value.authorName = page.authorName;
        if (!value.thumbnailUrl && page.thumbnailUrl) value.thumbnailUrl = page.thumbnailUrl;
      }
      // 제목 없는 답을 오래 캐시하면 그 사이 실제 제목이 생겨도 한동안 비어 보인다 — 제목이 있을 때만 담는다.
      if (value.title) {
        remember(cacheKey, value);
        if (shortUrl && cacheKey !== shortUrl) remember(shortUrl, value);
        if (cacheKey !== videoId) remember(videoId, value);
      }
      return { ...value, cached: false };
    },
    size: () => cache.size
  };
}

export function createTiktokOembedHandler({ authenticate, productId, client, fetchImpl, timeoutMs, ttlMs, now, rateLimiter = null } = {}) {
  const resolved = client ?? createTiktokOembedClient({ fetchImpl, timeoutMs, ttlMs, now });
  const effectiveTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : DEFAULT_TTL_MS;
  const headers = { 'cache-control': `private, max-age=${Math.floor(effectiveTtl / 1000)}`, 'x-content-type-options': 'nosniff' };
  const errorHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

  return async function request(request) {
    try {
      const principal = parsePrincipal(await authenticate(request ?? {}), productId);
      if (String(request?.path ?? '') !== '/api/tiktok/oembed') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((request?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const value = String(request?.query?.get?.('url') ?? '').trim() || String(request?.query?.get?.('v') ?? '').trim();
      if (!value || (!tiktokVideoId(value) && !tiktokShortUrl(value))) throw new ApiError(400, 'tiktok_id', 'TikTok 영상 주소가 필요해요.');
      await rateRequest(rateLimiter, { productId, scope: 'oembed', subjectId: principal.subjectId, ...REQUEST_RATE_LIMITS.oembed });

      return { status: 200, body: await resolved.metadata(value), headers };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(errorHeaders, error) };
      logServerError(error, 'lovetree-tiktok');
      return { status: 502, body: { error: { code: 'tiktok_unreachable', message: '영상 정보를 불러오지 못했어요.' } }, headers: errorHeaders };
    }
  };
}
