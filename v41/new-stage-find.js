// #2368 2단계: 순간 자세히 보기의 '새 무대 찾기' 순수 규칙 — 단추가 보일 조건과 서버로 보낼 제외 영상 목록.
import {youtubeIdFrom} from '../public/v41/youtube-id.mjs';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export const NEW_STAGE_EXCLUDE_LIMIT = 50;

/**
 * '새 무대 찾기' 단추는 로그인한 사람이 자기 순간을 볼 때만 보인다.
 * - 로그인 전(손님·예시)에는 보이지 않는다.
 * - 남의 비공개 순간(그리고 남의 공개 순간·예시)에는 보이지 않는다: 서버 /api/ai-assist/find는 로그인한 사람의
 *   내 문서에서만 moment_id를 찾으므로 남의 순간 번호로는 찾을 수 없다.
 */
export function canFindNewStage({loggedIn = false, source = '', moment = null, ownTree = false} = {}) {
  if (loggedIn !== true) return false;
  if (source !== 'server') return false;
  if (!moment || typeof moment !== 'object' || moment.example === true) return false;
  if (moment.source !== 'mine') return false;
  if (typeof moment.id !== 'string' || !moment.id) return false;
  return ownTree === true;
}

/** 이 순간의 영상 + 1단계 '같은 노래 다른 무대'에 이미 보이는 영상(중복·잘못된 id 제외, 순서 유지). */
export function newStageExcludeVideoIds(moment, shownVideoIds = [], limit = NEW_STAGE_EXCLUDE_LIMIT) {
  const out = [];
  const add = value => {
    const id = typeof value === 'string' ? value.trim() : '';
    if (!VIDEO_ID.test(id) || out.includes(id) || out.length >= limit) return;
    out.push(id);
  };
  add(youtubeIdFrom(moment?.url || moment?.externalUrl || ''));
  for (const value of Array.isArray(shownVideoIds) ? shownVideoIds : []) add(value);
  return out;
}
