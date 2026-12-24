/**
 * /t/<공유 id> — 공유 링크 미리보기 카드(#541, 1차).
 *
 * - 사람이 열면 지금 공유 주소 형식(#share/<id>/<view>)으로 302 를 보내고,
 *   링크 미리보기·검색 봇(카카오·페이스북·트위터·디스코드 등)에게는 og 메타가 담긴
 *   HTML 을 돌려준다. 봇 판정을 놓친 브라우저를 위해 HTML 안에 스크립트 넘기기를 한 겹 더 둔다.
 * - 카드 내용은 서버의 공개 공유 읽기(GET /api/public/shares/:id)에서 온다:
 *   제목 = 트리 제목, 설명 = '순간 N개 · 좋아하는 대상' + 첫 순간 제목 한 줄,
 *   그림 = 저장된 공개 썸네일, 첫 순간이 YouTube 면 i.ytimg.com hqdefault, 아니면 기본 카드 그림.
 * - 계정 이름·아이디·이메일·내부 id(트리·순간 id)는 HTML 어디에도 쓰지 않는다.
 *   직접 올린 사진(/api/media/)은 카드 그림으로 쓰지 않는다(#427 전까지).
 * - 취소·삭제·없는 공유는 '공유가 취소되었어요' 기본 카드(noindex)이고, 사람은 공유 주소로 보낸다
 *   (#1929: 앱이 '공유가 취소됐어요' 안내 화면을 보인다 — 첫 화면으로 보내면 이유를 알 수 없다).
 *   서버에 닿지 못했을 때는 중립 기본 카드(noindex)를 주고, 사람은 공유 주소로 보낸다(앱이 상태를 알려 준다).
 */
import { jsonError, upstreamOrigin, proxyProofHeaders } from './proxy.js';
// #1060: 썸네일 주소 글자는 화면과 같은 정본(youtube-id.mjs) 한 벌에서만 만든다.
import { youtubeIdFrom, youtubeStageThumbUrl } from '../../public/v41/youtube-id.mjs';
import { safePublicThumbnail } from '../../public/v41/public-thumbnail.mjs';
import {
  CARD_IMAGE_URL, PRODUCTION_HOST, SEARCH_OPEN, SHARE_ID, SITE_TAGLINE, SITE_TITLE,
  appHomeUrl, appShareUrl, escapeHtml, isBotUserAgent, isProductionHost, oneLine
} from './search-meta.mjs';

const VIEWS = new Set(['book', 'board', 'network']);
const CANCELED_TITLE = '공유가 취소되었어요';
const CANCELED_DESCRIPTION = '이 공유 주소는 더 이상 열리지 않아요. 러브트리에서 좋아하는 순간을 모아 새 공유 주소를 만들 수 있어요.';

// #3067: 링크 미리보기 카드 문구는 요청 언어(?lang → Accept-Language → 없으면 en)를 따른다.
// 화면(4.1·5)의 사전과 별개로 Pages 함수가 혼자 조립하므로 여섯 말 표를 이 파일에 둔다.
const PREVIEW_LANGS = ['ko', 'en', 'ja', 'es', 'pt', 'th'];
const PREVIEW_TEXT = {
  ko: {
    site: '러브트리', tagline: '좋아하는 순간을 모아 두는 곳', locale: 'ko_KR', htmlLang: 'ko',
    moments: (n) => `순간 ${n}개`, subject: (s) => `좋아하는 대상 ${s}`, ai: 'AI 명예회원',
    open: '러브트리에서 열기', canceledTitle: CANCELED_TITLE, canceledDesc: CANCELED_DESCRIPTION
  },
  en: {
    site: 'LoveTree', tagline: 'A place to gather your favorite moments', locale: 'en_US', htmlLang: 'en',
    moments: (n) => (n === 1 ? '1 moment' : `${n} moments`), subject: (s) => `Favorite subject ${s}`, ai: 'AI honorary member',
    open: 'Open in LoveTree', canceledTitle: 'This share link was canceled',
    canceledDesc: 'This share link no longer opens. Gather your favorite moments on LoveTree and create a new share link.'
  },
  ja: {
    site: 'LoveTree', tagline: '好きな瞬間を集めておく場所', locale: 'ja_JP', htmlLang: 'ja',
    moments: (n) => `瞬間 ${n}個`, subject: (s) => `好きな対象 ${s}`, ai: 'AI名誉会員',
    open: 'LoveTreeで開く', canceledTitle: '共有が取り消されました',
    canceledDesc: 'この共有リンクはもう開けません。LoveTreeで好きな瞬間を集めて新しい共有リンクを作れます。'
  },
  es: {
    site: 'LoveTree', tagline: 'Un lugar para guardar tus momentos favoritos', locale: 'es_ES', htmlLang: 'es',
    moments: (n) => (n === 1 ? '1 momento' : `${n} momentos`), subject: (s) => `Artista favorito ${s}`, ai: 'Miembro honorario de IA',
    open: 'Abrir en LoveTree', canceledTitle: 'Este enlace para compartir fue cancelado',
    canceledDesc: 'Este enlace para compartir ya no se abre. En LoveTree puedes reunir tus momentos favoritos y crear un enlace nuevo.'
  },
  pt: {
    site: 'LoveTree', tagline: 'Um lugar para guardar seus momentos favoritos', locale: 'pt_BR', htmlLang: 'pt-BR',
    moments: (n) => (n === 1 ? '1 momento' : `${n} momentos`), subject: (s) => `Artista favorito ${s}`, ai: 'Membro honorário de IA',
    open: 'Abrir no LoveTree', canceledTitle: 'Este link de compartilhamento foi cancelado',
    canceledDesc: 'Este link de compartilhamento não abre mais. No LoveTree você pode reunir seus momentos favoritos e criar um novo link.'
  },
  th: {
    site: 'LoveTree', tagline: 'ที่สำหรับเก็บช่วงเวลาที่คุณชอบ', locale: 'th_TH', htmlLang: 'th',
    moments: (n) => `${n} โมเมนต์`, subject: (s) => `สิ่งที่ชอบ ${s}`, ai: 'สมาชิกกิตติมศักดิ์ AI',
    open: 'เปิดใน LoveTree', canceledTitle: 'ลิงก์แชร์นี้ถูกยกเลิกแล้ว',
    canceledDesc: 'ลิงก์แชร์นี้เปิดไม่ได้อีกแล้ว คุณสามารถรวมช่วงเวลาที่ชอบใน LoveTree และสร้างลิงก์แชร์ใหม่ได้'
  }
};
const previewCode = (value) => {
  const code = String(value ?? '').trim().toLowerCase().slice(0, 2);
  return PREVIEW_LANGS.includes(code) ? code : '';
};
// 요청 언어: 주소의 ?lang → Accept-Language(앞에서부터 처음 아는 말) → 없으면 en.
export function previewLang(request, url) {
  const asked = previewCode(url?.searchParams?.get?.('lang'));
  if (asked) return asked;
  const header = String(request?.headers?.get?.('accept-language') || '');
  for (const part of header.split(',')) {
    const code = previewCode(part.split(';')[0]);
    if (code) return code;
  }
  return 'en';
}
export function previewText(lang) {
  return PREVIEW_TEXT[previewCode(lang) || 'en'] || PREVIEW_TEXT.en;
}

// 유튜브 영상 id 판정은 한 벌(public/v41/youtube-id.mjs)을 쓴다 — 예전엔 thumb-fallback.mjs 의
// youtubeIdFrom 과 같은 규칙의 복사본을 함수 묶음을 작게 유지하려고 여기 뒀는데, 작은 한 벌 모듈을
// 가져오는 쪽이 묶음도 작게 유지한다. 같은 판정은 tests/pages-search-preview.test.mjs 가 확인한다.
const youtubeVideoId = youtubeIdFrom;
export { youtubeVideoId };

// 저장 썸네일 검사·단계 주소 모두 정본(youtube-id.mjs)을 부른다(#1060).
// 공개 썸네일은 HTTPS 외부 이미지를 허용하고 비공개 업로드·위험 주소만 거른다.

// 카드 그림: 저장 썸네일 → 첫 순간 링크의 YouTube hqdefault → 기본 카드 그림.
// /api/media/ 사진은 어떤 경로로도 나가지 않게 safePublicThumbnail에서 막는다.
export function cardImageFor(moment) {
  if (!moment) return '';
  const saved = safePublicThumbnail(moment.mediaMetadata?.thumbnail);
  if (saved) return saved;
  const id = youtubeVideoId(moment.url);
  return id ? youtubeStageThumbUrl(id, 'hqdefault') : '';
}

// 서버 공개 공유 읽기(200 본문 {share, tree})에서 카드 내용을 뽑는다.
// 첫 순간은 공유가 처음 열리는 순간(entryMomentId)이 기준 — 둘러보기 카드(community-service card())와 같은 순서다.
export function shareCardFromRead(read, lang = 'en') {
  const text = previewText(lang);
  const tree = read && typeof read === 'object' ? read.tree || {} : {};
  const share = read && typeof read === 'object' ? read.share || {} : {};
  const moments = Array.isArray(tree.moments) ? tree.moments.filter(Boolean) : [];
  const entry = moments.find((moment) => moment.id === share.entryMomentId)
    || moments.find((moment) => moment.parentId === null)
    || moments[0]
    || null;
  const title = oneLine(tree.title, 80) || text.site;
  const subject = oneLine(tree.subject, 40);
  // #3067: 설명·사이트 이름·지역 표시도 요청 언어로 만든다(전에는 한국어로 박혀 있었다).
  const parts = [text.moments(moments.length)];
  if (subject) parts.push(text.subject(subject));
  const firstTitle = entry ? oneLine(entry.title, 60) : '';
  if (firstTitle) parts.push(`“${firstTitle}”`);
  // #611 3번: AI 명예회원 기록은 미리보기 카드 문구에도 'AI 명예회원'으로 알린다(계정 정보는 여전히 넣지 않는다).
  if (read && typeof read === 'object' && read.aiTester === true) parts.push(text.ai);
  const description = oneLine(parts.join(' · '), 160);
  const image = cardImageFor(entry) || CARD_IMAGE_URL;
  return { title, description, image, view: VIEWS.has(share.view) ? share.view : 'book' };
}

function homeRedirectJs() {
  return 'location.replace(location.origin+(location.hostname==="lovetree.padiem.net"?"/":"/v41/"))';
}

function shareRedirectJs(shareId, view, reel = false) {
  const screen = reel ? 'book' : view;
  return `location.replace(location.origin+(location.hostname==="lovetree.padiem.net"?"/":"/v41/")+"#share/${shareId}/${screen}${reel ? '?reel=1' : ''}")`;
}

// 봇에게 줄 HTML. og:url·canonical 은 운영 주소 기준(#541)으로 고정한다.
export function cardHtml({ titleTag, title, description, image, canonical, appHref, redirectJs, noindex = false, defaultImage = false, lang = 'ko' }) {
  const text = previewText(lang);
  const robots = noindex ? '\n<meta name="robots" content="noindex">' : '';
  // 크기 표시는 기본 카드 그림(1200×630)에만 붙인다. YouTube 썸네일은 480×360 이라 크기를 적지 않는다.
  const dimensions = defaultImage ? '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : '';
  return `<!doctype html>
<html lang="${escapeHtml(text.htmlLang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(titleTag)}</title>
<meta name="description" content="${escapeHtml(description)}">${robots}
<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta property="og:image" content="${escapeHtml(image)}">${dimensions}
<meta property="og:site_name" content="${escapeHtml(text.site)}">
<meta property="og:locale" content="${escapeHtml(text.locale)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(image)}">
</head><body>
<main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p><p><a rel="nofollow" href="${escapeHtml(appHref)}">${escapeHtml(text.open)}</a></p></main>
<script>${redirectJs}</script>
</body></html>`;
}

function respondHtml(request, html, { status = 200, cache = 'public, max-age=60' } = {}) {
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff' };
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  return new Response(html, { status, headers });
}

function respondRedirect(request, location) {
  const headers = { location, 'cache-control': 'no-store' };
  return new Response(request.method === 'HEAD' ? null : '', { status: 302, headers });
}

async function readShare(fetcher, url, request, timeoutMs, extraHeaders) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(0, timeoutMs));
  try {
    const clientIp = request.headers.get('cf-connecting-ip');
    const authorization = request.headers.get('authorization');
    const cookie = request.headers.get('cookie');
    // 쿠키를 모두 넘겨 세션 종류와 상관없이 서버가 차단한 사이를 판정하게 한다.
    const response = await fetcher(url, {
      method: 'GET',
      headers: {
        accept: 'application/json', ...extraHeaders,
        ...(clientIp ? { 'x-lovetree-client-ip': clientIp } : {}),
        ...(authorization ? { authorization } : {}),
        ...(cookie ? { cookie } : {})
      },
      signal: controller.signal,
      redirect: 'manual'
    });
    if (response.ok) {
      const type = String(response.headers.get('content-type') || '').toLowerCase();
      if (!type.includes('application/json')) {
        await response.body?.cancel().catch(() => {});
        return { canceled: false };
      }
      return { canceled: false, read: await response.json() };
    }
    await response.body?.cancel().catch(() => {});
    // 취소(410 share_revoked)·삭제·없음(404)·빈 트리(422)는 같은 취소 카드로 취급한다.
    return { canceled: response.status === 404 || response.status === 410 || response.status === 422 };
  } finally {
    clearTimeout(timer);
  }
}

export function createTreePreview({ fetcher = (...args) => fetch(...args), timeoutMs = 10_000, searchOpen = SEARCH_OPEN } = {}) {
  return async function onRequest({ request, env }) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    const shareId = url.pathname.replace(/^\/t\/?/, '');
    const reel = url.searchParams.get('reel') === '1';
    // #3063: 러브트리 5.1 이 보낸 주소(?v=51)는 5.1 의 그 트리로 가고, 카드 설명은 보낸 사람이 적은 한마디를 쓴다.
    const v51 = url.searchParams.get('v') === '51';
    const shareHref = (view) => v51 ? `${url.origin}/v51/tree?t=${shareId}` : appShareUrl(url, shareId, view, reel);
    const shareJs = (view) => v51 ? `location.replace(location.origin+"/v51/tree?t=${shareId}"+location.hash)` : shareRedirectJs(shareId, view, reel);
    const shareCanonical = `https://${PRODUCTION_HOST}/t/${shareId}${v51 ? '?v=51' : ''}`;
    const bot = isBotUserAgent(request.headers.get('user-agent') || '');
    // 로그인 머리말이 실린 요청의 카드는 캐시에 저장하지 않는다(다른 사람에게 그대로 나가지 않게).
    const cardCache = (request.headers.get('cookie') || request.headers.get('authorization')) ? 'no-store, max-age=0' : undefined;
    const cardHtmlResponse = (html) => respondHtml(request, html, cardCache ? { cache: cardCache } : {});
    // #3067: 카드 문구·og:site_name·og:locale 는 요청 언어를 따른다(?lang → Accept-Language → 없으면 en).
    const lang = previewLang(request, url);
    const text = previewText(lang);
    const canceled = () => respondHtml(request, cardHtml({
      titleTag: `${text.canceledTitle} · ${text.site}`,
      title: text.canceledTitle,
      description: text.canceledDesc,
      image: CARD_IMAGE_URL,
      defaultImage: true,
      canonical: `https://${PRODUCTION_HOST}${url.pathname}`,
      appHref: appHomeUrl(url),
      redirectJs: homeRedirectJs(),
      noindex: true,
      lang
    }), { cache: 'no-store' });

    // 주소 형식이 밖이면 서버까지 가지 않는다 — 취소 카드와 같은 취급.
    if (!SHARE_ID.test(shareId)) {
      return bot ? canceled() : respondRedirect(request, appHomeUrl(url));
    }

    const origin = upstreamOrigin(env);
    if (!origin) {
      const html = cardHtml({
        titleTag: `${text.site} · ${text.tagline}`,
        title: text.site,
        description: text.tagline,
        image: CARD_IMAGE_URL,
        defaultImage: true,
        canonical: `https://${PRODUCTION_HOST}${url.pathname}`,
        appHref: shareHref('book'),
        redirectJs: shareJs('book'),
        noindex: true,
        lang
      });
      return bot ? respondHtml(request, html, { cache: 'no-store' }) : respondRedirect(request, shareHref('book'));
    }

    let read = null;
    let about = '';
    let canceledShare = false;
    const ask = (path) => readShare(fetcher, origin + path, request, timeoutMs, proxyProofHeaders(env));
    try {
      const [answer, state] = await Promise.all([
        ask(`/api/public/shares/${shareId}`),
        // 한마디를 못 읽어도 카드는 전처럼 나간다.
        v51 && bot ? ask(`/api/v5/share-state?shareId=${shareId}`).catch(() => null) : null
      ]);
      const said = state?.read?.shareState?.playData?.about;
      about = typeof said === 'string' ? oneLine(said, 120) : '';
      read = answer.read || null;
      canceledShare = answer.canceled === true;
    } catch {
      canceledShare = false;
    }

    if (read) {
      const card = shareCardFromRead(read, lang);
      if (bot) {
        const html = cardHtml({
          titleTag: `${card.title} · ${text.site}`,
          title: card.title,
          description: about || card.description,
          image: card.image,
          defaultImage: card.image === CARD_IMAGE_URL,
          canonical: shareCanonical,
          appHref: shareHref(card.view),
          redirectJs: shareJs(card.view),
          // 검색을 열기 전에는 공유 카드도 noindex(링크 미리보기는 그대로 보인다).
          noindex: searchOpen !== true,
          lang
        });
        return cardHtmlResponse(html);
      }
      return respondRedirect(request, shareHref(card.view));
    }
    if (canceledShare) {
      return bot ? canceled() : respondRedirect(request, shareHref('book'));
    }
    // 서버에 닿지 못했거나 예상 밖 응답 — 중립 기본 카드(noindex)를 주고, 사람은 공유 주소로 보낸다.
    const html = cardHtml({
      titleTag: `${text.site} · ${text.tagline}`,
      title: text.site,
      description: text.tagline,
      image: CARD_IMAGE_URL,
      defaultImage: true,
      canonical: shareCanonical,
      appHref: shareHref('book'),
      redirectJs: shareJs('book'),
      noindex: true,
      lang
    });
    return bot ? respondHtml(request, html, { cache: 'no-store' }) : respondRedirect(request, shareHref('book'));
  };
}
