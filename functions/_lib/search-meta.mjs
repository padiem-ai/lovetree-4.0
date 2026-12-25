/**
 * 검색 준비 공용 조각 — #541.
 *
 * - 운영 주소(lovetree.padiem.net)만 검색에 내보낸다. 개발 주소(*.pages.dev)는
 *   robots.txt 전면 차단(이 파일 createRobots)과 문서에 X-Robots-Tag noindex
 *   (functions/index.js · functions/v41/index.js) 두 겹으로 막는다.
 * - canonical·og:url·기본 카드 그림 주소는 운영 주소 기준으로 고정한다.
 * - 사람이 앱을 여는 공유 주소 형식은 public/v41/shell/messages.mjs shareUrlFor 와
 *   같은 규칙(운영 주소 루트, 그 밖은 /v41/)을 따른다.
 */
import { jsonError, upstreamOrigin, proxyProofHeaders } from './proxy.js';
// A-11: 기본 카드 그림 주소도 썸네일 정본 한 벌에서 가져온다(출력 문자열 그대로).
import { CARD_IMAGE_URL as CANONICAL_CARD_IMAGE_URL } from '../../public/v41/youtube-id.mjs';

export const PRODUCTION_HOST = 'lovetree.padiem.net';
// 기본 카드 그림. public/og/lovetree-card.png 로 배포되며 1200×630 이다.
export const CARD_IMAGE_PATH = '/og/lovetree-card.png';
export const CARD_IMAGE_URL = CANONICAL_CARD_IMAGE_URL;
export const SITE_TITLE = '러브트리';
export const SITE_TAGLINE = '좋아하는 순간을 모아 두는 곳';
// 서버 share-service 의 SHARE_ID 와 같은 형식 검사. 주소 형식이 밖이면 서버까지 가지 않는다.
export const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;

// A-15: 화면과 같은 글자 막기 정본 한 벌 — 쓰던 이름은 그대로 다시 내보낸다.
import { escapeHtml } from '../../public/v41/html-escape.mjs';
export { escapeHtml };

// 카드·메타에 들어갈 문장은 한 줄로 줄인다(개행 제거, 너무 길면 말줄임).
export function oneLine(value, max = 80) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, Math.max(1, max - 1)) + '…' : text;
}

export function isProductionHost(hostname) {
  return hostname === PRODUCTION_HOST;
}

// 검색 열기 스위치 — 서비스 시작 전이라 닫아 둔다(대표 결정 2026-11-14).
// false 동안은 운영 주소도 개발 주소처럼 robots 전면 차단·sitemap 404·문서 noindex 다.
// 링크 미리보기 카드(/t/<id>, 카톡·페이스북 등)는 검색과 별개라 그대로 나간다.
// 서비스를 열 때 이 한 줄만 true 로 바꾸고, 그 뒤 서치어드바이저·서치 콘솔에 등록한다.
export const SEARCH_OPEN = false;

export function isSearchOpenHost(hostname, searchOpen = SEARCH_OPEN) {
  return searchOpen === true && isProductionHost(hostname);
}

// 운영 주소는 루트(/)에서 4.1 앱을 serve 한다(functions/index.js). 나머지는 /v41/.
export function appBasePath(hostname) {
  return isProductionHost(hostname) ? '/' : '/v41/';
}

export function appHomeUrl(url) {
  return `${url.origin}${appBasePath(url.hostname)}`;
}

// 지금 공유 주소 형식(#share/<id>/<view>) — 기존 주소도 계속 열리게 유지한다(#541).
export function appShareUrl(url, shareId, view, reel = false) {
  const screen = reel ? 'book' : view;
  return `${url.origin}${appBasePath(url.hostname)}#share/${shareId}/${screen}${reel ? '?reel=1' : ''}`;
}

// 링크 미리보기·검색 봇만 골라 낸다. 사람(브라우저) UA 는 걸리지 않는다.
const BOT_UA = /(facebookexternalhit|facebot|twitterbot|discordbot|kakao|daumapps|daumaudi|slackbot|whatsapp|telegrambot|skypeuripreview|vkshare|pinterestbot|linkedinbot|embedly|googlebot|bingbot|applebot|duckduckbot|yandexbot|baiduspider|yeti|naverbot|seznambot|robot|crawler|spider|slurp)/i;

export function isBotUserAgent(ua) {
  return BOT_UA.test(String(ua || ''));
}

// robots.txt — 검색이 열린 운영 주소만 허용 + sitemap 안내, 그 밖은 전면 차단(#541).
export function createRobots({ searchOpen = SEARCH_OPEN } = {}) {
  return function onRequest({ request }) {
    const url = new URL(request.url);
    const body = isSearchOpenHost(url.hostname, searchOpen)
      ? `User-agent: *\nAllow: /\nSitemap: https://${PRODUCTION_HOST}/sitemap.xml\n`
      : 'User-agent: *\nDisallow: /\n';
    return new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' }
    });
  };
}

function dateOnly(value) {
  const text = String(value ?? '');
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : '';
}

async function fetchJson(fetcher, url, timeoutMs, extraHeaders = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(0, timeoutMs));
  try {
    const response = await fetcher(url, { method: 'GET', headers: { accept: 'application/json', ...extraHeaders }, signal: controller.signal });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`upstream_${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

// sitemap 에 나열할 공유의 조건은 이 함수 한 곳에서만 정한다(#541).
// 지금: '둘러보기에 공개된 공유'만 — 서버의 두 길이 모두 둘러보기 목록(discover)의 손님 조건으로 거른다.
// #3135: 공개 트리가 많아도 사이트맵에 다 들어가게 5,000 으로 올렸다.
// 화면 쪽 함수가 한 번 실행될 때 바깥으로 부를 수 있는 횟수는 요금제에 따라 50번까지일 수 있어,
// 번호와 고친 때만 한 번에 주는 새 길(GET /api/community/sitemap-shares)을 쓴다. 한 번 실행에 10번까지 부른다.
// 새 길이 404 면(서버가 아직 옛 판일 때) 옛 길(GET /api/community/shares)로 돌아가되 두 길의 횟수를 합쳐 40번을 넘기지 않는다.
// 둘째 쪽부터 실패하면 그때까지 받은 것으로 사이트맵을 내고(일부만 담김 → cache-control no-store),
// 첫 쪽부터 실패하면 503 이다.
export const SITEMAP_MAX_ENTRIES = 5000;
export const SITEMAP_MAX_REQUESTS = 10;
export const SITEMAP_FALLBACK_MAX_REQUESTS = 40;
const SITEMAP_PAGE = 1000;
// 옛 길(둘러보기 목록)이 한 쪽에 받는 크기(server/community-service.js).
const SITEMAP_LEGACY_PAGE = 24;
const upstreamNotFound = (error) => error instanceof Error && error.message === 'upstream_404';

export async function collectSitemapShares({ fetcher = (...args) => fetch(...args), origin, timeoutMs = 10_000, maxEntries = SITEMAP_MAX_ENTRIES, maxRequests = SITEMAP_MAX_REQUESTS, maxFallbackRequests = SITEMAP_FALLBACK_MAX_REQUESTS, headers = {} } = {}) {
  const entries = [];
  const seen = new Set();
  let requests = 0;
  let partial = false;
  const done = () => {
    const out = entries.slice(0, maxEntries);
    if (partial) out.partial = true;
    out.requests = requests;
    return out;
  };
  const limitNew = Math.max(1, Math.trunc(Number(maxRequests) || SITEMAP_MAX_REQUESTS));
  const limitAll = Math.max(1, Math.trunc(Number(maxFallbackRequests) || SITEMAP_FALLBACK_MAX_REQUESTS));
  let cursor = '';
  let legacy = false;
  // 새 길(GET /api/community/sitemap-shares)이 먼저다. 서버가 옛 판(첫 부름 404)일 때만 옛 길(GET /api/community/shares)로 간다.
  while (entries.length < maxEntries) {
    const fresh = !legacy;
    if (requests >= (fresh ? limitNew : limitAll)) { partial = true; break; }
    const size = fresh ? Math.min(SITEMAP_PAGE, maxEntries - entries.length) : SITEMAP_LEGACY_PAGE;
    const query = new URLSearchParams({ limit: String(size) });
    if (cursor) query.set('cursor', cursor);
    const url = `${origin}/api/community/${fresh ? 'sitemap-shares' : 'shares'}?${query}`;
    requests += 1;
    let body;
    try {
      body = await fetchJson(fetcher, url, timeoutMs, headers);
    } catch (error) {
      // 첫 부름이 404 면 서버가 아직 이 길을 모르는 판이다 — 옛 길로 바꿔 이어 가른다.
      if (fresh && requests === 1 && upstreamNotFound(error)) { legacy = true; cursor = ''; continue; }
      if (requests === 1 || (legacy && requests === 2)) throw error;
      partial = true;
      break;
    }
    for (const item of Array.isArray(body?.items) ? body.items : []) {
      if (!item || !SHARE_ID.test(String(item.shareId || ''))) continue;
      const shareId = String(item.shareId);
      // 쪽을 넘기는 사이에 차례가 바뀌면 같은 공유가 두 쪽에 올 수 있다 — 사이트맵에는 한 번만 담는다.
      if (seen.has(shareId)) continue;
      seen.add(shareId);
      entries.push({ shareId, lastmod: dateOnly(fresh ? item.updatedAt : item.createdAt) });
    }
    const next = typeof body?.nextCursor === 'string' && body.nextCursor ? body.nextCursor : '';
    if (!next) break;
    cursor = next;
  }
  return done();
}

// sitemap.xml — 검색이 열린 운영 주소에서만 내보낸다. 그 밖은 404 로 끊는다.
export function createSitemap({ fetcher = (...args) => fetch(...args), timeoutMs = 10_000, searchOpen = SEARCH_OPEN } = {}) {
  return async function onRequest({ request, env }) {
    const url = new URL(request.url);
    if (!isSearchOpenHost(url.hostname, searchOpen)) return jsonError(404, 'not_found', '이 주소에는 사이트맵이 없어요.');
    const origin = upstreamOrigin(env);
    if (!origin) return jsonError(503, 'storage_unavailable', '서버 저장 주소가 설정되지 않았어요.');
    let entries;
    try {
      entries = await collectSitemapShares({ fetcher, origin, timeoutMs, headers: proxyProofHeaders(env) });
    } catch {
      return jsonError(503, 'sitemap_unavailable', '사이트맵을 만들지 못했어요.');
    }
    const urls = entries.map((entry) => {
      const lastmod = entry.lastmod ? `\n    <lastmod>${entry.lastmod}</lastmod>` : '';
      return `  <url>\n    <loc>https://${PRODUCTION_HOST}/t/${escapeHtml(entry.shareId)}</loc>${lastmod}\n  </url>`;
    });
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
    return new Response(xml, {
      status: 200,
      // 일부만 담겼으면(둘째 쪽부터 실패·횟수 상한) 중간 캐시에 남기지 않는다.
      headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': entries.partial ? 'no-store' : 'public, max-age=600' }
    });
  };
}
