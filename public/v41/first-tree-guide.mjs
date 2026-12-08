// #2372: 처음 온 팬 안내 — 첫 트리와 순간 3개 담기까지의 순수 판정.
// 대상은 로그인한 회원 가운데 트리가 없거나 모든 트리의 순간 합이 0~2개인 사람.
// 화면은 이 판정만 쓰고, DOM·저장은 셸·첫 화면이 맡는다(docs/TESTING.md).

export const FIRST_TREE_GUIDE_TARGET = 3;
export const FIRST_TREE_GUIDE_SNOOZE_KEY = 'lt41.firstTreeGuide.snoozedUntil';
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

// 안내를 보여 줄지: 로그인 회원 + 순간 3개 미만 + '나중에' 숨김이 지난 사람만.
// 시각(now)은 주입받는다 — 시험이 7일 뒤를 직접 만들 수 있게 한다.
export function firstTreeGuideState({ owned = false, source = '', trees = [], snoozedUntil = 0, now = Date.now() } = {}) {
  const momentCount = totalMomentCount(trees);
  const snoozed = Number(snoozedUntil) > Number(now);
  const wanted = source === 'server' && owned === true && momentCount < FIRST_TREE_GUIDE_TARGET && !snoozed;
  return { wanted, momentCount, target: FIRST_TREE_GUIDE_TARGET, snoozed };
}

export function progressText(momentCount, target = FIRST_TREE_GUIDE_TARGET) {
  const count = Number(momentCount);
  const goal = Number(target) > 0 ? Number(target) : FIRST_TREE_GUIDE_TARGET;
  const shown = Number.isFinite(count) ? Math.max(0, Math.min(goal, count)) : 0;
  return `순간 ${shown}/${goal}`;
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
