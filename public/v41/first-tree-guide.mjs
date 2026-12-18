// #2372: 처음 온 팬 안내 — 첫 트리와 순간 2개 담기까지의 순수 판정.
// 대상은 로그인한 회원 가운데 트리가 없거나 모든 트리의 순간 합이 0~1개인 사람.
// 화면은 이 판정만 쓰고, DOM·저장은 셸·첫 화면이 맡는다(docs/TESTING.md).
// 최소 순간 수(DISCOVER_MIN_MOMENTS)는 둘러보기 소개 기준과 한 벌이다 —
// 서버 SQL(server/db/social-visibility-sql.js)과 셸 내 소식(public/v41/shell/notice.mjs)이 같은 값을 가져다 쓴다.

import { t } from './i18n/index.mjs';

export const DISCOVER_MIN_MOMENTS = 2;
export const FIRST_TREE_GUIDE_TARGET = DISCOVER_MIN_MOMENTS;
export const FIRST_TREE_GUIDE_SNOOZE_KEY = 'lt41.firstTreeGuide.snoozedUntil';
export const FIRST_TREE_GUIDE_NOTICE_KEY = 'lt41.firstTreeGuide.createdNotifiedAt';
export const FIRST_TREE_GUIDE_MS = 7 * 24 * 60 * 60 * 1000;

// 모든 트리의 순간 합. 트리가 없으면 0. 모르는 값은 0으로 본다.
export function totalMomentCount(trees) {
  if (!Array.isArray(trees)) return 0;
  let total = 0;
  for (const tree of trees) {
    const moments = tree?.moments;
    if (Array.isArray(moments)) total += moments.length;
  }
  return Math.max(0, total);
}

// 안내를 보여 줄지: 로그인 회원 + 순간 최소 수 미만 + '나중에' 숨김이 지난 사람만.
// 시각(now)은 주입받는다 — 시험이 7일 뒤를 직접 만들 수 있게 한다.
// candidateTreeId: 기준 이상 순간을 담은 트리 가운데 순간이 가장 많은 트리(같은 수면 앞쪽) —
// '첫 트리가 생겼어요' 알림의 대상이다. 없으면 빈 글자.
export function firstTreeGuideState({ owned = false, source = '', trees = [], snoozedUntil = 0, now = Date.now() } = {}) {
  const momentCount = totalMomentCount(trees);
  const snoozed = Number(snoozedUntil) > Number(now);
  const wanted = source === 'server' && owned === true && momentCount < FIRST_TREE_GUIDE_TARGET && !snoozed;
  let candidateTreeId = '';
  let candidateCount = 0;
  if (Array.isArray(trees)) {
    for (const tree of trees) {
      const count = Array.isArray(tree?.moments) ? tree.moments.length : 0;
      if (count >= FIRST_TREE_GUIDE_TARGET && count > candidateCount && typeof tree?.id === 'string' && tree.id) {
        candidateTreeId = tree.id;
        candidateCount = count;
      }
    }
  }
  return { wanted, momentCount, target: FIRST_TREE_GUIDE_TARGET, snoozed, candidateTreeId };
}

export function progressText(momentCount, target = FIRST_TREE_GUIDE_TARGET) {
  const count = Number(momentCount);
  const goal = Number(target) > 0 ? Number(target) : FIRST_TREE_GUIDE_TARGET;
  const shown = Number.isFinite(count) ? Math.max(0, Math.min(goal, count)) : 0;
  return t('firstTree.progress', { shown, goal });
}

export function readSnoozedUntil(storage) {
  try {
    const raw = storage?.getItem?.(FIRST_TREE_GUIDE_SNOOZE_KEY);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

// '나중에': 지금부터 7일 동안 숨긴다. 저장소가 막히면 값을 돌려주되 저장 성공으로 주장하지 않는다.
export function snoozeFirstTreeGuide(storage, now = Date.now()) {
  const until = Number(now) + FIRST_TREE_GUIDE_MS;
  try {
    storage?.setItem?.(FIRST_TREE_GUIDE_SNOOZE_KEY, String(until));
    return { until, stored: true };
  } catch {
    return { until, stored: false };
  }
}

// 순간 뒤에는 안내를 다시 보지 않는다: 숨김을 지난 값으로 지운다.
export function clearFirstTreeGuideSnooze(storage) {
  try {
    storage?.removeItem?.(FIRST_TREE_GUIDE_SNOOZE_KEY);
    return true;
  } catch {
    return false;
  }
}

// 첫 트리 생김 알림을 이미 보냈으면 다시 보내지 않는다: 보낸 시각을 기기에 남긴다(숨김과 같은 저장 방식).
export function readFirstTreeGuideNotified(storage) {
  try {
    const value = Number(storage?.getItem?.(FIRST_TREE_GUIDE_NOTICE_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function markFirstTreeGuideNotified(storage, now = Date.now()) {
  const at = Number(now);
  try {
    storage?.setItem?.(FIRST_TREE_GUIDE_NOTICE_KEY, String(at));
    return { at, stored: true };
  } catch {
    return { at, stored: false };
  }
}

// 알림을 띄울지: 셸이 직전에 본 순간 합(prevCount)이 기준 미만이었다가 지금 기준 이상이 되고,
// 기준 이상 순간을 담은 트리가 있으며, 아직 알린 적이 없을 때만. 셸을 처음 켠 뒤 첫 판정
// (prevCount=null)은 기준선만 정하고 알리지 않는다 — 이미 기준 이상인 계정이 다시 들어올 때
// 알리지 않기 위해서다.
export function firstTreeNoticeDue({ prevCount = null, state = null, notifiedAt = 0, owned = null, source = '' } = {}) {
  // #2933: 내 트리 알림은 로그인한 내 서버 작업공간에서만 판단한다. 방문(share)·예시·로그아웃은 대상이 아니다.
  if (owned !== null && owned !== true) return false;
  if (source && source !== 'server') return false;
  if (prevCount === null || prevCount === undefined) return false;
  const prev = Number(prevCount);
  const target = Number(state?.target) > 0 ? Number(state.target) : FIRST_TREE_GUIDE_TARGET;
  const count = Number(state?.momentCount);
  if (!Number.isFinite(prev) || !Number.isFinite(count)) return false;
  if (!(prev < target && count >= target)) return false;
  if (typeof state?.candidateTreeId !== 'string' || !state.candidateTreeId) return false;
  if (Number(notifiedAt) > 0) return false;
  return true;
}
