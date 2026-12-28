/**
 * /v51/guess/ 미리보기 카드 — 뮤비 한 장면 도전장(?q=영상 번호.… &t=0.1초 단위.… &n=이름).
 *
 * - 사람이 열면 놀이 문서를 그대로 돌려준다. 서버를 부르지 않는다.
 * - 링크 미리보기 봇에는 보낸 사람의 평균 초와 첫 문제의 장면 그림을 준다. 정답(노래 이름)은 적지 않는다.
 * - 영상 번호는 놀이의 노래 목록에 있는 것만 쓰고, 이름은 길이를 줄여 모두 escape 한다.
 */
import { jsonError } from './proxy.js';
import { cardHtml, previewText } from './tree-preview.mjs';
import { PRODUCTION_HOST, SEARCH_OPEN, isBotUserAgent, isSearchOpenHost } from './search-meta.mjs';
import { SONGS } from '../../public/v51/guess/songs.js';

const IDS = new Set(SONGS.map((x) => x[0]));
const MAX = 30, FIRST = 'wh5-sAwOX2s';      // 도전장이 아닐 때의 그림
const withSubject = (name) => { const c = name.charCodeAt(name.length - 1) - 44032; return name + (c >= 0 && c < 11172 && c % 28 ? '이' : '가'); };

export function guessCardFor(url) {
  const pick = (k) => url.searchParams.get(k) || '';
  const raw = pick('q').split('.').slice(0, 10), secs = pick('t').split('.'), ids = [], times = [];
  raw.forEach((id, i) => { if (IDS.has(id) && /^\d{1,4}$/.test(secs[i] || '')) { ids.push(id); times.push(Math.min(MAX, Number(secs[i]) / 10)); } });
  const who = [...pick('n').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 12).join('');
  const dare = ids.length >= 3, avg = dare ? times.reduce((a, b) => a + b, 0) / times.length : 0;
  return {
    title: dare ? `${who ? withSubject(who) : '친구가'} 평균 ${(Math.round(avg * 10 + 1e-6) / 10).toFixed(1)}초 만에 맞혔어요. 너는?` : '뮤비 한 장면, 몇 초 만에?',
    description: dare ? `뮤비 ${ids.length}장면, 누가 더 빨리 알아볼까요` : '장면을 보고 노래를 맞혀요. 정답은 뮤비로 나와요',
    image: `https://i.ytimg.com/vi/${dare ? ids[0] : FIRST}/hq1.jpg`,
    search: dare ? url.search : ''
  };
}

// 사람에게는 놀이 문서를 그대로 준다. 검색을 열기 전이거나 운영 주소가 아니면 검색에서 뺀다
async function serveGame(request, env, next) {
  if (typeof env?.ASSETS?.fetch !== 'function') return next();
  const page = await env.ASSETS.fetch(request); if (!page.ok || isSearchOpenHost(new URL(request.url).hostname)) return page;
  const headers = new Headers(page.headers); headers.set('x-robots-tag', 'noindex'); return new Response(page.body, { status: page.status, headers });
}

export async function onGuess({ request, env, next }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return jsonError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
  if (!isBotUserAgent(request.headers.get('user-agent') || '')) return serveGame(request, env, next);
  const url = new URL(request.url), card = guessCardFor(url), path = '/v51/guess/' + card.search;
  const html = cardHtml({
    titleTag: `${card.title} · ${previewText('ko').site}`, title: card.title, description: card.description, image: card.image,
    canonical: `https://${PRODUCTION_HOST}${path}`, appHref: url.origin + path,
    redirectJs: `location.replace(location.origin+${JSON.stringify(path).replace(/</g, '\\u003c')})`, noindex: SEARCH_OPEN !== true, lang: 'ko'
  });
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff' } });
}
