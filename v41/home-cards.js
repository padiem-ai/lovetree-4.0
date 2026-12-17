// 첫 화면 카드 출처 모드 — 순수 계산과 저장만 담당한다.
// 2026-11-08 대표 지시: 사용자가 예시/인기/내 것만/섞어서를 고르고, 예시는 어떤 모드에서도 선명하다.
import {HOME_ORBIT_LIMIT, HOME_TEXT_LIMIT, HOME_PHOTO_MIN, homeMomentCards} from './home-moments.js';
import {t} from '../public/v41/i18n/index.mjs';

export const HOME_CARDS_KEY = 'lt41.homeCards';
export const HOME_CARD_MODES = ['example', 'popular', 'mine', 'mix'];
// #2801: 라벨은 읽을 때마다 화면 언어로 옮긴다(기본 한국어 값은 그대로).
const labelOf = mode => ({example: t('settings.homeCardsExample'), popular: t('settings.homeCardsPopular'), mine: t('settings.homeCardsMine'), mix: t('settings.homeCardsMix')})[mode];
export const HOME_CARD_LABELS = {get example() { return labelOf('example'); }, get popular() { return labelOf('popular'); }, get mine() { return labelOf('mine'); }, get mix() { return labelOf('mix'); }};
export const HOME_CARDS_POPULAR_MIN = 10;

const loggedInOnly = mode => mode === 'mine' || mode === 'mix';

export function normalizeHomeCardsMode(value) {
  return HOME_CARD_MODES.includes(value) ? value : '';
}

// 저장값이 없거나 막히면 로그인=섞어서, 로그아웃=예시. 로그아웃에 내 것만/섞어서가 남아 있으면 예시.
export function readHomeCardsMode(storage, {loggedIn = false} = {}) {
  let stored = '';
  try { stored = normalizeHomeCardsMode(storage?.getItem(HOME_CARDS_KEY)); } catch { stored = ''; }
  if (stored && !loggedIn && loggedInOnly(stored)) return 'example';
  return stored || (loggedIn ? 'mix' : 'example');
}

export function homeCardsMenu({loggedIn = false} = {}) {
  return HOME_CARD_MODES.filter(mode => loggedIn || !loggedInOnly(mode));
}

export function homeCardsLabel(mode) {
  return HOME_CARD_LABELS[normalizeHomeCardsMode(mode) || 'example'];
}

// 모드별 궤도 구성. exampleCount는 예시 카드 수(최대 40), cards는 내/공개 카드.
// youtube는 #330 판정 한 벌의 재사용 묶음({describe, auto})이다 — 내 기록(서버·소유자)의
// YouTube 순간을 썸네일 카드로 세운다(#340, 2026-11-10). mix-empty 3장 기준 자체는 그대로다.
export function homeCardsPlan({mode, loggedIn = false, context = null, popular = [], limit = HOME_ORBIT_LIMIT, origin = globalThis.location?.origin, youtube = null} = {}) {
  let effective = normalizeHomeCardsMode(mode) || (loggedIn ? 'mix' : 'example');
  if (!loggedIn && loggedInOnly(effective)) effective = 'example';
  if (effective === 'example') {
    return {mode: effective, kind: 'example', cards: [], examples: limit, note: null};
  }
  if (effective === 'popular') {
    const cards = (Array.isArray(popular) ? popular : []).slice(0, limit);
    const short = cards.length < HOME_CARDS_POPULAR_MIN;
    return {
      mode: effective,
      kind: 'popular',
      cards,
      examples: short ? limit - cards.length : 0,
      note: short ? t('home.popularFew') : '',
    };
  }
  // #1871: 글 카드는 사진·영상 카드가 limit장에 못 미칠 때 빈자리를 채우는 최대 HOME_TEXT_LIMIT장만 쓰므로 그만큼만 찾는다(결과는 같다).
  const {photos, memos} = homeMomentCards(context, limit, origin, youtube, {textLimit: HOME_TEXT_LIMIT, fillOnly: true});
  if (effective === 'mine') {
    const cards = [...photos, ...memos.slice(0, HOME_TEXT_LIMIT)].slice(0, limit);
    return {
      mode: effective,
      kind: cards.length ? 'mine' : 'mine-empty',
      cards,
      examples: 0,
      note: cards.length ? '' : t('home.mineEmptyNote'),
    };
  }
  // mix: 사진·영상 순간이 3장 미만이면 내 카드를 올리지 않고 예시만 보여 준다.
  // 2026-11-10(#340): YouTube 썸네일 카드도 이 3장 기준에 카드로 세어진다(#297 보류 — 기준 자체는 그대로).
  if (photos.length < HOME_PHOTO_MIN) {
    return {mode: effective, kind: 'mix-empty', cards: [], examples: limit, note: null};
  }
  const cards = [...photos, ...memos.slice(0, HOME_TEXT_LIMIT)].slice(0, limit);
  return {
    mode: effective,
    kind: 'mix',
    cards,
    examples: Math.max(0, limit - cards.length),
    note: t('home.mixNote'), // 261117 대표 검수: 밤 금빛·정원 분홍 — 테마마다 다르게 말하지 않고 테두리로 말한다
  };
}

// 2026-11-08 카드 메뉴 마우스 회귀: shadow DOM 안 클릭은 document 리스너에서 host로 retarget되어
// target만으로는 안쪽 클릭을 판정할 수 없다. composedPath가 있으면 실제 클릭 경로로 먼저 판정한다.
export function clickWithin(event, ...nodes) {
  const targets = nodes.filter(Boolean);
  if (!targets.length) return false;
  const path = typeof event?.composedPath === 'function' ? event.composedPath() : null;
  if (Array.isArray(path) && path.length) return targets.some(node => path.includes(node));
  return targets.some(node => typeof node.contains === 'function' && node.contains(event?.target));
}
