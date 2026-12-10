// #1316 1단계(대표 11-26 방향 바꿈): 같은 영상에서 다른 팬들이 담은 시작 초를 가까운 것끼리 묶어 '몇 명'만 낸다.
// 유튜브 댓글·외부 호출 없이 러브트리 공개 순간만 재료로 쓰는 순수 계산이다(키·네트워크 없음).
//
// - 묶기: 시작 초를 오름차순으로 놓고, 남은 가장 이른 초부터 그 초 + 8초까지(양 끝 포함)를 한 묶음으로 한다.
//   0·8·16초처럼 사슬로 이어 붙이지 않는다 — 다음 묶음은 남은 첫 초에서 새로 시작한다.
// - 한 사람이 같은 묶음을 여러 순간·여러 트리에 담아도 가장 이른 초 한 표만 센다(다른 묶음에는 다시 셀 수 있다).
// - 서로 다른 사람 3명 이상인 묶음만, 사람 수 많은 순(같으면 이른 시각 순)으로 최대 5개.
// - 대표 시각은 사람마다 한 표씩 남긴 초의 중앙값(짝수면 앞쪽) — 화면의 초는 실제로 누군가 담은 값이다.
// - 돌려주는 칸은 startSeconds·fanCount 둘뿐이다. 누가 담았는지는 안에서 중복 제거에만 쓰고 내보내지 않는다.
import { MAX_RANGE_SECONDS, parseTimecode, startFromUrl } from '../src/moment-range.js';

export const SCENE_FAN_WINDOW_SECONDS = 8;
export const SCENE_MIN_FANS = 3;
export const SCENE_FAN_LIMIT = 5;

const hasValue = (value) => value !== undefined && value !== null && value !== '';
const wholeAtLeast = (value, min, fallback) => (Number.isSafeInteger(value) && value >= min ? value : fallback);

/**
 * 순간 하나의 시작 초. 저장한 시작(0 포함)이 먼저이고, 시간 칸이 없는 옛 기록만 주소의 t·start를 읽는다.
 * 0초(처음부터·끝만 지정)·없음·잘못된 값은 후보 재료가 아니므로 null.
 */
export function momentStartSeconds(moment) {
  const explicit = hasValue(moment?.startSeconds) ? parseTimecode(moment.startSeconds) : null;
  const start = explicit !== null ? explicit : startFromUrl(moment?.url || '');
  return Number.isSafeInteger(start) && start > 0 && start <= MAX_RANGE_SECONDS ? start : null;
}

/**
 * entries: [{subjectId, startSeconds}] — 같은 영상의 공개 순간에서 모은 값.
 * excludeSubjectId(보는 사람 본인)는 묶기 전에 뺀다 — 본인 시각이 묶음 경계·대표 초에 영향을 주지 않는다.
 * 영상 길이를 알면 길이 이상인 초는 뺀다.
 */
export function groupFanScenes(entries, {
  excludeSubjectId = null,
  durationSeconds = null,
  windowSeconds = SCENE_FAN_WINDOW_SECONDS,
  minFans = SCENE_MIN_FANS,
  limit = SCENE_FAN_LIMIT
} = {}) {
  const window = wholeAtLeast(windowSeconds, 0, SCENE_FAN_WINDOW_SECONDS);
  const need = wholeAtLeast(minFans, 1, SCENE_MIN_FANS);
  const most = wholeAtLeast(limit, 1, SCENE_FAN_LIMIT);
  const duration = Number.isSafeInteger(durationSeconds) && durationSeconds > 0 ? durationSeconds : null;
  const points = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const who = typeof entry?.subjectId === 'string' ? entry.subjectId : '';
    const at = entry?.startSeconds;
    if (!who || (excludeSubjectId && who === excludeSubjectId)) continue;
    if (!Number.isSafeInteger(at) || at <= 0 || at > MAX_RANGE_SECONDS) continue;
    if (duration !== null && at >= duration) continue;
    points.push({ who, at });
  }
  // 입력 순서가 달라도 같은 결과가 나오게 초 → 사람 순으로 고정한다.
  points.sort((a, b) => a.at - b.at || (a.who < b.who ? -1 : a.who > b.who ? 1 : 0));
  const groups = [];
  let i = 0;
  while (i < points.length) {
    const first = points[i].at;
    const earliest = new Map();
    while (i < points.length && points[i].at <= first + window) {
      if (!earliest.has(points[i].who)) earliest.set(points[i].who, points[i].at);
      i += 1;
    }
    if (earliest.size < need) continue;
    const times = [...earliest.values()].sort((a, b) => a - b);
    groups.push({ startSeconds: times[Math.floor((times.length - 1) / 2)], fanCount: times.length });
  }
  return groups
    .sort((a, b) => b.fanCount - a.fanCount || a.startSeconds - b.startSeconds)
    .slice(0, most);
}
