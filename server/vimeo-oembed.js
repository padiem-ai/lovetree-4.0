import { logServerError } from './error-log.js';
// Vimeo oEmbed 프록시 — 영상 제목·올린 사람·썸네일·번호만 서버에서 안전하게 가져온다(#791 2단계).
//
// - 실제 요청은 고정 호스트 `vimeo.com/api/oembed.json` 하나로만 나간다. 클라이언트는 주소나 평문 번호를 줄 수 있고,
//   서버가 안에서 번호를 뽑는다(짧은 주소가 없어 번호는 항상 주소에서 얻는다).
// - 성공한 응답만 24시간 캐시한다. 실패는 캐시하지 않는다.
// - 돌려주는 필드는 화이트리스트(제목·올린 사람·썸네일·영상 번호·정식 주소)뿐이다.
// - 비공개·암호 영상은 upstream 401/403으로 오고, 클라이언트는 그 코드를 보고 담지 않는다(공개 영상만 담기).
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { REQUEST_RATE_LIMITS, rateRequest, retryAfterHeaders } from './rate-limit.js';

export const VIMEO_VIDEO_ID = /^\d{1,15}$/;
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
const OEMBED_ENDPOINT = 'https://vimeo.com/api/oembed.json';
export const DEFAULT_TIMEOUT_MS = 3000;
export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const MAX_TITLE = 200;
const MAX_AUTHOR = 120;
const MAX_THUMBNAIL = 2048;
const UPSTREAM_ERRORS = {
  401: { code: 'vimeo_private', message: '이 영상은 비공개예요.' },
  403: { code: 'vimeo_embed_forbidden', message: '이 영상은 다른 곳에서 보여 줄 수 없어요.' },
  404: { code: 'vimeo_not_found', message: '이 영상을 찾을 수 없어요.' }
};

/** 주소나 평문 번호에서 영상 번호만 뽑는다. 모양이 맞지 않으면 null. */
export function vimeoVideoId(value = '') {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (VIMEO_VIDEO_ID.test(raw)) return raw;
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  if (parsed.username || parsed.password || parsed.protocol !== 'https:') return null;
  if (!VIMEO_HOSTS.has(parsed.hostname)) return null;
  const segments = (parsed.pathname || '').split('/').filter(Boolean);
  if (parsed.hostname === 'player.vimeo.com') {
    return segments[0] === 'video' && VIMEO_VIDEO_ID.test(segments[1] || '') ? segments[1] : null;
  }
  if (segments.length >= 1 && VIMEO_VIDEO_ID.test(segments[0])) return segments[0];
  if (segments[0] === 'channels' && segments.length >= 3 && VIMEO_VIDEO_ID.test(segments[2])) return segments[2];
  return null;
}

/** oEmbed 조회에 쓸 정식 주소. 미등록 공개 주소(/번호/해시)는 해시를 살린다. 번호가 없으면 빈 값이다. */
export function vimeoWatchUrl(value = '') {
  const videoId = vimeoVideoId(value);
  if (!videoId) return '';
  try {
    const parsed = new URL(String(value ?? '').trim());
    // 재생 주소(player.vimeo.com/video/번호?h=해시)의 해시도 경로 해시와 같이 살린다 — 잃으면 미등록 영상이 403으로 온다.
    const hash = parsed.searchParams.get('h') || '';
    if (/^[A-Za-z0-9_-]{1,64}$/.test(hash)) return `https://vimeo.com/${videoId}/${hash}`;
    const segments = (parsed.pathname || '').split('/').filter(Boolean);
    if (VIMEO_VIDEO_ID.test(segments[0] || '') && segments[1] && !VIMEO_VIDEO_ID.test(segments[1])) {
      return `https://vimeo.com/${videoId}/${segments[1]}`;
    }
  } catch {}
  return `https://vimeo.com/${videoId}`;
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

/** oEmbed 원본 응답에서 표시에 쓰는 필드만 남긴다. 정식 주소는 검증된 번호로만 만든다. */
export function exposedMetadata(videoId, data) {
  return {
    videoId,
    title: safeText(data?.title, MAX_TITLE),
    authorName: safeText(data?.author_name, MAX_AUTHOR),
    thumbnailUrl: safeThumbnail(data?.thumbnail_url),
    canonicalUrl: `https://vimeo.com/${videoId}`
  };
}

export function createVimeoOembedClient({ fetchImpl = (...args) => fetch(...args), timeoutMs = DEFAULT_TIMEOUT_MS, ttlMs = DEFAULT_TTL_MS, now = () => Date.now() } = {}) {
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
      // 기본 UA를 그대로 두면 데이터센터 주소에서 봇으로 막혀 403이 올 수 있다(비공개와 구별이 안 간다) — 브라우저 UA로 묻는다.
      const response = await fetchImpl(`${OEMBED_ENDPOINT}?url=${encodeURIComponent(url)}&format=json`, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }, redirect: 'error', signal: controller.signal });
      if (!response.ok) {
        const upstream = UPSTREAM_ERRORS[response.status];
        if (upstream) throw new ApiError(response.status, upstream.code, upstream.message);
        throw new ApiError(502, 'vimeo_metadata', '영상 정보를 불러오지 못했어요.');
      }
      try { return await response.json(); } catch { throw new ApiError(502, 'vimeo_metadata', '영상 정보 형식을 알아보지 못했어요.'); }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, 'vimeo_unreachable', '영상 정보를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async metadata(input) {
      const videoId = vimeoVideoId(input);
      const watchUrl = videoId ? vimeoWatchUrl(input) : '';
      if (!videoId || !watchUrl) throw new ApiError(400, 'vimeo_id', 'Vimeo 영상 주소가 필요해요.');
      const cached = read(videoId);
      if (cached) return { ...cached, cached: true };

      const data = await fetchOembed(watchUrl);
      const value = exposedMetadata(videoId, data);
      remember(videoId, value);
      return { ...value, cached: false };
    },
    size: () => cache.size
  };
}

export function createVimeoOembedHandler({ authenticate, productId, client, fetchImpl, timeoutMs, ttlMs, now, rateLimiter = null } = {}) {
  const resolved = client ?? createVimeoOembedClient({ fetchImpl, timeoutMs, ttlMs, now });
  const effectiveTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : DEFAULT_TTL_MS;
  const headers = { 'cache-control': `private, max-age=${Math.floor(effectiveTtl / 1000)}`, 'x-content-type-options': 'nosniff' };
  const errorHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

  return async function request(request) {
    try {
      const principal = parsePrincipal(await authenticate(request ?? {}), productId);
      if (String(request?.path ?? '') !== '/api/vimeo/oembed') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((request?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const value = String(request?.query?.get?.('url') ?? '').trim() || String(request?.query?.get?.('v') ?? '').trim();
      if (!value || !vimeoVideoId(value)) throw new ApiError(400, 'vimeo_id', 'Vimeo 영상 주소가 필요해요.');
      await rateRequest(rateLimiter, { productId, scope: 'oembed', subjectId: principal.subjectId, ...REQUEST_RATE_LIMITS.oembed });

      return { status: 200, body: await resolved.metadata(value), headers };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(errorHeaders, error) };
      logServerError(error, 'lovetree-vimeo');
      return { status: 502, body: { error: { code: 'vimeo_unreachable', message: '영상 정보를 불러오지 못했어요.' } }, headers: errorHeaders };
    }
  };
}
