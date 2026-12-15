import { playbackItemOf, FALLBACK_SECONDS } from './playback-core.mjs';
import { isPrivateMoment } from './youtube-continue.mjs';

// #2251 2단계: 하이라이트 릴 목록. 책 이어 보기 재생열(playback-core)의 구간 규칙을 그대로 쓰고,
// 비공개 표식 순간과 유튜브가 아닌 영상은 추가로 뺀다. 구간이 없으면 시작부터 30초만 재생한다(상수는 한 곳에서 가져온다).
export const REEL_FALLBACK_SECONDS = FALLBACK_SECONDS;

// 보드가 저장한 순서(순위 y)와 옛 핀보드 자리(x·y)를 읽는 규칙 — board-model의 orderOfMoments·isPinboardSlot과 같다.
const ORDER_Y_BASE = -10000;
const GRID_MARGIN = 150;
const COL_PITCH = 300;

function isOrderY(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= ORDER_Y_BASE && number < ORDER_Y_BASE + 7000;
}

function isPinboardSlot(x) {
  const value = Number(x);
  if (!Number.isFinite(value)) return false;
  const col = Math.max(0, Math.round((value - GRID_MARGIN) / COL_PITCH));
  return Math.abs(value - (GRID_MARGIN + col * COL_PITCH)) <= 2;
}

function dateDescOrder(moments) {
  return [...moments].sort((a, b) => {
    const date = String(b?.date || '').localeCompare(String(a?.date || ''));
    if (date) return date;
    return (Number(b?.createdOrder) || 0) - (Number(a?.createdOrder) || 0);
  });
}

function savedBoardOrder(moments) {
  const list = moments.filter((moment) => moment && typeof moment.id === 'string');
  const ranked = [];
  const rest = [];
  for (const moment of list) {
    if (isOrderY(moment.y)) ranked.push({ id: moment.id, rank: Number(moment.y) - ORDER_Y_BASE, moment });
    else rest.push(moment);
  }
  if (ranked.length) {
    ranked.sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (let i = 0; i < ranked.length; i += 1) if (ranked[i].rank !== i) return null;
    return [...ranked.map((item) => item.id), ...dateDescOrder(rest).map((moment) => moment.id)];
  }
  const saved = list.filter((moment) => Number.isFinite(Number(moment.x)) && Number.isFinite(Number(moment.y)) && isPinboardSlot(moment.x));
  if (!saved.length) return null;
  saved.sort((a, b) => Number(a.y) - Number(b.y) || Number(a.x) - Number(b.x));
  const savedIds = new Set(saved.map((moment) => moment.id));
  return [...saved.map((moment) => moment.id), ...dateDescOrder(list.filter((moment) => !savedIds.has(moment.id))).map((moment) => moment.id)];
}

// 보드에 저장된 순서가 있으면 그 순서를 따르고, 없으면 들어온 순서(책 순서)를 그대로 쓴다.
export function orderReelMoments(moments) {
  if (!Array.isArray(moments)) return [];
  const order = savedBoardOrder(moments);
  if (!order) return moments.slice();
  const byId = new Map(moments.filter(Boolean).map((moment) => [String(moment.id), moment]));
  const ordered = order.map((id) => byId.get(String(id))).filter(Boolean);
  const placed = new Set(ordered.map((moment) => String(moment.id)));
  for (const moment of moments) {
    if (moment && !placed.has(String(moment.id))) ordered.push(moment);
  }
  return ordered;
}

export function buildReelItems(moments, describe, titleOf, dateOf) {
  if (!Array.isArray(moments)) return [];
  const items = [];
  for (const moment of orderReelMoments(moments)) {
    if (!moment || isPrivateMoment(moment)) continue;
    const item = playbackItemOf(moment, describe, titleOf, dateOf);
    if (!item || item.platform !== 'youtube') continue;
    const note = typeof moment.note === 'string' ? moment.note : (typeof moment.memo === 'string' ? moment.memo : '');
    items.push({ ...item, note });
  }
  return items;
}
