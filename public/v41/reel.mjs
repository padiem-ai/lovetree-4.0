import { playbackItemOf, FALLBACK_SECONDS } from './playback-core.mjs';
import { isPrivateMoment } from './youtube-continue.mjs';

// #2251 2단계: 하이라이트 릴 목록. 책 이어 보기 재생열(playback-core)의 구간 규칙을 그대로 쓰고,
// 비공개 표식 순간만 추가로 뺀다. 구간이 없으면 시작부터 30초만 재생한다(상수는 한 곳에서 가져온다).
export const REEL_FALLBACK_SECONDS = FALLBACK_SECONDS;

export function buildReelItems(moments, describe, titleOf, dateOf) {
  if (!Array.isArray(moments)) return [];
  const items = [];
  for (const moment of moments) {
    if (!moment || isPrivateMoment(moment)) continue;
    const item = playbackItemOf(moment, describe, titleOf, dateOf);
    if (!item) continue;
    const note = typeof moment.note === 'string' ? moment.note : (typeof moment.memo === 'string' ? moment.memo : '');
    items.push({ ...item, note });
  }
  return items;
}
