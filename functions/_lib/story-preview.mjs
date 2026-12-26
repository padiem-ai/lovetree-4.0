/**
 * /v51/story?b=<책 번호> — 이야기책 링크 미리보기 카드.
 *
 * - 사람이 열면 앱 문서(/v51/)를 그대로 돌려준다. 카드 자료를 만들거나 서버를 부르지 않는다.
 * - 링크 미리보기 봇에는 공개 책 읽기(GET /api/v5/story-books/<번호>)의 공개 자료로
 *   책 제목 · 순간 수 · 표지 그림만 담은 카드를 준다. 메모·한마디·보낸 사람 이름·순간 제목은 쓰지 않는다.
 * - 카드 틀과 그림 고르기(cardHtml · cardImageFor)는 공유 미리보기(tree-preview.mjs)의 것을 그대로 쓴다.
 * - 표지 그림: 책의 cover 순간 → art.photos 의 첫 순간 → 책의 첫 유튜브 순간 → 기본 카드 그림.
 * - 없는 책·거둔 책·가린 책·서버 오류·시간 초과는 제목과 그림이 없는 기본 카드(no-store)다.
 * - 서버에는 검증한 책 번호만 보내고 쿠키·로그인 정보·다른 쿼리 값은 넘기지 않는다.
 */
import { jsonError, upstreamOrigin, proxyProofHeaders } from './proxy.js';
import { cardHtml, cardImageFor, previewLang, previewText } from './tree-preview.mjs';
import { CARD_IMAGE_URL, PRODUCTION_HOST, isBotUserAgent, isSearchOpenHost, oneLine } from './search-meta.mjs';

// 책 주소의 번호 모양(public/v51/storybook.js · server/v5-story-book-service.js 와 같다).
export const STORY_ID = /^sb\.[A-Za-z0-9_-]{43}$/;
// 제목이 빈 책에 화면이 쓰는 기본 이름(public/v51/storybook.js 의 T('sb_book')).
const BOOK_FALLBACK_TITLE = '이야기책';
// 책을 거둔 뒤 우리 쪽 캐시가 기본 카드로 바뀌는 시간(초). 5분 안에 바뀌도록 짧게 둔다.
const CARD_CACHE = 'public, max-age=60';

function youtubeUrlOf(moment) {
  const id = moment && typeof moment.videoId === 'string' ? moment.videoId : '';
  return id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : '';
}

// 책 순간 하나의 카드 그림은 공유 미리보기의 cardImageFor 에 맡긴다(유튜브 hqdefault).
function momentImage(moment) {
  if (!moment) return '';
  return cardImageFor({ url: youtubeUrlOf(moment) });
}

function coverImageOf(book, moments) {
  const byId = new Map();
  for (const moment of moments) if (typeof moment.id === 'string' && !byId.has(moment.id)) byId.set(moment.id, moment);
  // 1) 책의 cover 순간
  if (typeof book.cover === 'string' && byId.has(book.cover)) {
    const image = momentImage(byId.get(book.cover));
    if (image) return image;
  }
  // 2) art.photos 의 첫 순간
  const photos = Array.isArray(book.art?.photos) ? book.art.photos : [];
  for (const id of photos) {
    if (typeof id !== 'string') continue;
    const image = momentImage(byId.get(id));
    if (image) return image;
  }
  // 3) 책의 첫 유튜브 순간
  for (const moment of moments) {
    const image = momentImage(moment);
    if (image) return image;
  }
  return '';
}

// 공개 책 읽기의 book 에서 카드에 쓸 값만 뽑는다.
// 제목 · 순간 수 · 표지 그림 외의 값(메모·한마디·보낸 사람·순간 제목·링크)은 읽지 않는다.
export function storyCardFor(book, lang = 'en') {
  if (!book || typeof book !== 'object' || Array.isArray(book)) return null;
  const text = previewText(lang);
  const moments = Array.isArray(book.moments) ? book.moments.filter((moment) => moment && typeof moment === 'object') : [];
  const title = oneLine(typeof book.title === 'string' ? book.title : '', 80) || BOOK_FALLBACK_TITLE;
  const description = oneLine(text.moments(moments.length), 160);
  const image = coverImageOf(book, moments) || CARD_IMAGE_URL;
  return { title, description, image };
}

async function discard(response) {
  try { await response?.body?.cancel?.(); } catch {}
}

// 공개 책 읽기. 실패(응답 없음·비정상 상태·JSON 아님·시간 초과)는 모두 null 이다.
async function readBook(fetcher, url, timeoutMs, extraHeaders) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('story_preview_timeout'));
    }, Math.max(0, timeoutMs));
  });
  timeout.catch(() => {});
  try {
    const response = await Promise.race([
      Promise.resolve().then(() => fetcher(url, {
        method: 'GET',
        // 쿠키·로그인 정보·클라이언트 주소는 넘기지 않는다. 보내는 것은 형식과 내부 출처 증명뿐이다.
        headers: { accept: 'application/json', ...extraHeaders },
        signal: controller.signal,
        redirect: 'manual'
      })),
      timeout
    ]);
    if (!response || !response.ok) {
      await discard(response);
      return null;
    }
    const type = String(response.headers?.get?.('content-type') || '').toLowerCase();
    if (!type.includes('application/json')) {
      await discard(response);
      return null;
    }
    const read = await Promise.race([response.json(), timeout]);
    const book = read && typeof read === 'object' && !Array.isArray(read) ? read.book : null;
    return book && typeof book === 'object' && !Array.isArray(book) ? book : null;
  } finally {
    clearTimeout(timer);
  }
}

function respondHtml(request, html, { status = 200, cache = CARD_CACHE } = {}) {
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff' };
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  return new Response(html, { status, headers });
}

// 사람에게는 앱 화면(/v51/)을 그대로 준다. 카드 만들기·서버 호출 없이 정적 문서만 넘긴다.
async function serveApp(request, env, url, next) {
  try {
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      const asset = new URL('/v51/', url.origin);
      const response = await env.ASSETS.fetch(new Request(asset, { method: request.method, headers: request.headers }));
      if (response.ok) {
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.set('cache-control', 'no-store');
        if (!isSearchOpenHost(url.hostname)) headers.set('x-robots-tag', 'noindex');
        return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers });
      }
      if (typeof next === 'function') return next();
      return response;
    }
  } catch {
    // 앱 문서를 못 가져와도 다음 처리(정적 파일)로 넘겨 책이 열리게 한다.
  }
  return typeof next === 'function' ? next() : new Response('', { status: 404 });
}

export function createStoryPreview({ fetcher = (...args) => fetch(...args), timeoutMs = 3_000 } = {}) {
  return async function onRequest({ request, env, next }) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    const bot = isBotUserAgent(request.headers.get('user-agent') || '');
    if (!bot) return serveApp(request, env, url, next);

    const lang = previewLang(request, url);
    const text = previewText(lang);
    // 제목과 그림이 없는 기본 카드. 검색에는 나오지 않는다.
    const defaultCard = (appPath = '/v51/story') => respondHtml(request, cardHtml({
      titleTag: `${text.site} · ${text.tagline}`,
      title: text.site,
      description: text.tagline,
      image: CARD_IMAGE_URL,
      defaultImage: true,
      canonical: `https://${PRODUCTION_HOST}/v51/story`,
      appHref: `${url.origin}${appPath}`,
      redirectJs: `location.replace(location.origin+${JSON.stringify(appPath)})`,
      noindex: true,
      lang
    }), { cache: 'no-store' });

    try {
      const bookId = url.searchParams.get('b') || '';
      // 번호 모양이 밖이면 서버에 묻지 않고 기본 카드로 끝낸다.
      if (!STORY_ID.test(bookId)) return defaultCard();
      const appPath = `/v51/story?b=${bookId}`;
      const origin = upstreamOrigin(env);
      if (!origin) return defaultCard(appPath);

      let book = null;
      try {
        book = await readBook(fetcher, `${origin}/api/v5/story-books/${bookId}`, timeoutMs, proxyProofHeaders(env));
      } catch {
        book = null;
      }
      const card = storyCardFor(book, lang);
      if (!card) return defaultCard(appPath);

      const html = cardHtml({
        titleTag: `${card.title} · ${text.site}`,
        title: card.title,
        description: card.description,
        image: card.image,
        defaultImage: card.image === CARD_IMAGE_URL,
        canonical: `https://${PRODUCTION_HOST}${appPath}`,
        appHref: `${url.origin}${appPath}`,
        redirectJs: `location.replace(location.origin+${JSON.stringify(appPath)})`,
        // 책 링크 카드는 검색에 나오지 않는다.
        noindex: true,
        lang
      });
      return respondHtml(request, html);
    } catch {
      return defaultCard();
    }
  };
}
