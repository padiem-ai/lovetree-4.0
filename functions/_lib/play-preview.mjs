/**
 * /v51/door 미리보기 카드 — 놀이 편(?p=) · 놀이(?g=) · 그룹(?who=).
 *
 * - 사람이 열면 앱(/v51/)을 그대로 돌려준다. 카드 자료를 만들거나 서버를 부르지 않는다.
 * - 링크 미리보기 봇에는 화면이 쓰는 정적 자료(packs-index·packs-data·v5-play-packs)만으로
 *   제목과 첫 장면 그림을 만든다. 모르는 번호는 러브트리 기본 카드다.
 * - 주소의 글자는 찾는 열쇠로만 쓰고 HTML에 그대로 넣지 않는다. 카드 글은 모두 escape한다.
 */
import { jsonError } from './proxy.js';
import { cardHtml, previewLang, previewText } from './tree-preview.mjs';
import {
  CARD_IMAGE_URL, PRODUCTION_HOST, SEARCH_OPEN,
  isBotUserAgent, isSearchOpenHost
} from './search-meta.mjs';
import { youtubeStageThumbUrl } from '../../public/v41/youtube-id.mjs';
import { V5_PLAY_PACKS } from '../../server/v5-play-packs.js';
import { PACKS, WHO } from '../../public/v51/limone/packs-index.mjs';
import { ROWS } from '../../public/v51/limone/packs-data.mjs';
import { ROWS as MORE_ROWS } from '../../public/v51/limone/packs-more.mjs';
import { ROWS as FAN_ROWS } from '../../public/v51/limone/packs-fan.mjs';

const GAME_TITLES = {
  laugh: { ko: '어디까지 버텨?', en: 'Can you hold it in?', ja: 'どこまで耐える？', es: '¿Hasta dónde aguantas?', pt: 'Até onde você aguenta?', th: 'ทนได้แค่ไหน?' },
  cup: { ko: '취향 월드컵', en: 'World Cup of Crushes', ja: '世界の推しワールドカップ', es: 'Mundial de crushes', pt: 'Copa dos crushes', th: 'เวิลด์คัพคนในฝัน' },
  v: { ko: '영상 퀴즈', en: 'Video quiz', ja: '動画クイズ', es: 'Quiz de video', pt: 'Quiz de vídeo', th: 'ควิซวิดีโอ' },
  past: { ko: '추억 역주행', en: 'Memory rewind', ja: '思い出さかのぼり', es: 'Recuerdos en reversa', pt: 'Memórias ao contrário', th: 'ย้อนความทรงจำ' },
  stop: { ko: '어디서 멈출래?', en: 'Where will you stop?', ja: 'どこで止める？', es: '¿Dónde vas a parar?', pt: 'Onde você vai parar?', th: 'จะหยุดตรงไหน?' },
  yeo: { ko: '빠져든 하루', en: 'The day I fell', ja: '沼落ちした日', es: 'El día que caí', pt: 'O dia em que caí', th: 'วันที่ตกหลุมรัก' },
  binge: { ko: '어느새 밤샘', en: 'Up all night', ja: '気づけば徹夜', es: 'De vela sin querer', pt: 'Madrugada sem querer', th: 'เผลอดึกทั้งคืน' },
  first: { ko: '세계 첫눈', en: 'First sight worldwide', ja: '世界のひと目ぼれ', es: 'Flechazo mundial', pt: 'Primeira vista mundial', th: 'สบตาทั่วโลก' }
};
const GAME_IDS = new Set(Object.values(V5_PLAY_PACKS).map((item) => item.game));
const PACK_BY_ID = new Map(PACKS.map((pack) => [pack.p, pack]));
const GROUPS = new Set(Object.keys(WHO).filter((key) => !WHO[key].of));
const packsOfWho = (who) => [...PACKS.filter((pack) => pack.by === who), ...PACKS.filter((pack) => WHO[pack.by]?.of === who)];
const gameTitle = (game, lang) => (GAME_TITLES[game] && (GAME_TITLES[game][lang] || GAME_TITLES[game].ko)) || '';

// 첫 장면 그림: 편의 장면 목록(ROWS) 첫째를 유튜브 장면 썸네일 정본 주소로 만든다.
function sceneImage(packId) {
  const row = (ROWS[packId] || MORE_ROWS[packId] || FAN_ROWS[packId])?.[0];
  if (!row) return '';
  const stage = Number.isInteger(row.still) && row.still >= 1 && row.still <= 3 ? `mq${row.still}` : 'hqdefault';
  return youtubeStageThumbUrl(row.id, stage);
}

export function playCardFor(url, lang = 'en') {
  const text = previewText(lang);
  const p = url.searchParams.get('p') || '';
  const g = url.searchParams.get('g') || '';
  const w = url.searchParams.get('who') || '';
  const pack = p && Object.hasOwn(V5_PLAY_PACKS, p) ? PACK_BY_ID.get(p) : null;
  if (pack) {
    const game = V5_PLAY_PACKS[p].game;
    const owner = pack.t || WHO[pack.by]?.n || '';
    const gameName = gameTitle(game, lang);
    const title = [owner, gameName].filter(Boolean).join(' · ') || text.site;
    const search = '?p=' + encodeURIComponent(p);
    const image = sceneImage(p) || CARD_IMAGE_URL;
    return {
      title, description: text.tagline, image,
      canonical: `https://${PRODUCTION_HOST}/v51/door${search}`,
      appPath: `/v51/door${search}`
    };
  }
  if (g && GAME_IDS.has(g)) {
    const first = PACKS.find((item) => item.g === g);
    const title = gameTitle(g, lang) || text.site;
    const search = '?g=' + encodeURIComponent(g);
    const image = (first && sceneImage(first.p)) || CARD_IMAGE_URL;
    return {
      title, description: text.tagline, image,
      canonical: `https://${PRODUCTION_HOST}/v51/door${search}`,
      appPath: `/v51/door${search}`
    };
  }
  if (w && GROUPS.has(w) && packsOfWho(w).length) {
    const image = youtubeStageThumbUrl(WHO[w].face, 'hqdefault') || CARD_IMAGE_URL;
    const search = '?who=' + encodeURIComponent(w);
    return {
      title: WHO[w].n, description: text.tagline, image,
      canonical: `https://${PRODUCTION_HOST}/v51/door${search}`,
      appPath: `/v51/door${search}`
    };
  }
  return null;
}

function respondHtml(request, html, { status = 200, cache = 'public, max-age=60' } = {}) {
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff' };
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  return new Response(html, { status, headers });
}

// 사람에게는 앱 화면(/v51/)을 그대로 준다. 카드 만들기·서버 호출 없이 정적 문서만 넘긴다.
async function serveApp(request, env, url, next) {
  if (!env || !env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
    return typeof next === 'function' ? next() : new Response('', { status: 404 });
  }
  const asset = new URL('/v51/', url.origin);
  const response = await env.ASSETS.fetch(new Request(asset, { method: request.method, headers: request.headers }));
  if (!response.ok) return response;
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.set('cache-control', 'no-store');
  if (!isSearchOpenHost(url.hostname)) headers.set('x-robots-tag', 'noindex');
  return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers });
}

export function createPlayPreview({ searchOpen = SEARCH_OPEN } = {}) {
  return async function onRequest({ request, env, next }) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    const bot = isBotUserAgent(request.headers.get('user-agent') || '');
    if (!bot) return serveApp(request, env, url, next);

    const lang = previewLang(request, url);
    const text = previewText(lang);
    const card = playCardFor(url, lang);
    if (!card) {
      const html = cardHtml({
        titleTag: `${text.site} · ${text.tagline}`,
        title: text.site,
        description: text.tagline,
        image: CARD_IMAGE_URL,
        defaultImage: true,
        canonical: `https://${PRODUCTION_HOST}/v51/door`,
        appHref: `${url.origin}/v51/door`,
        redirectJs: 'location.replace(location.origin+"/v51/door")',
        noindex: true,
        lang
      });
      return respondHtml(request, html, { cache: 'no-store' });
    }
    const html = cardHtml({
      titleTag: `${card.title} · ${text.site}`,
      title: card.title,
      description: card.description,
      image: card.image,
      defaultImage: card.image === CARD_IMAGE_URL,
      canonical: card.canonical,
      appHref: `${url.origin}${card.appPath}`,
      redirectJs: `location.replace(location.origin+${JSON.stringify(card.appPath)})`,
      noindex: searchOpen !== true,
      lang
    });
    return respondHtml(request, html);
  };
}
