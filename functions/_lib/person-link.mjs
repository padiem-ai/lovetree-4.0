/**
 * /u/<공개 아이디> — 개인 페이지 공유 주소(#1443). /t/<공유 id>와 같은 자리에서 앱 주소로 넘긴다.
 *
 * - 사람이 열면 앱 주소(#u/<아이디>)로 302 를 보낸다. 있는지·공개 트리가 있는지·차단인지는 앱이 서버에 물어
 *   '없는 페이지'로 그린다 — 이 함수는 서버를 부르지 않는다.
 * - 링크 미리보기 봇에는 사이트 기본 카드(noindex)만 준다. 아이디·트리 제목·계정 정보는 카드에 적지 않는다.
 */
import { jsonError } from './proxy.js';
import { cardHtml } from './tree-preview.mjs';
import { personHandle } from '../../public/v41/person-route.mjs';
import { CARD_IMAGE_URL, PRODUCTION_HOST, SITE_TAGLINE, SITE_TITLE, appBasePath, appHomeUrl, isBotUserAgent } from './search-meta.mjs';

function personRedirectJs(handle) {
  return `location.replace(location.origin+(location.hostname==="lovetree.padiem.net"?"/":"/v41/")+"#u/${handle}")`;
}

export function createPersonLink() {
  return async function onRequest({ request }) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    const url = new URL(request.url);
    let raw = '';
    try { raw = decodeURIComponent(url.pathname.replace(/^\/u\/?/, '')); } catch { raw = ''; }
    const handle = personHandle(raw);
    const appHref = handle ? `${url.origin}${appBasePath(url.hostname)}#u/${handle}` : appHomeUrl(url);
    if (!isBotUserAgent(request.headers.get('user-agent') || '')) {
      return new Response(request.method === 'HEAD' ? null : '', { status: 302, headers: { location: appHref, 'cache-control': 'no-store' } });
    }
    const html = cardHtml({
      titleTag: `${SITE_TITLE} · ${SITE_TAGLINE}`,
      title: SITE_TITLE,
      description: SITE_TAGLINE,
      image: CARD_IMAGE_URL,
      defaultImage: true,
      canonical: `https://${PRODUCTION_HOST}/`,
      appHref,
      redirectJs: handle ? personRedirectJs(handle) : 'location.replace(location.origin+(location.hostname==="lovetree.padiem.net"?"/":"/v41/"))',
      noindex: true
    });
    const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers });
  };
}
