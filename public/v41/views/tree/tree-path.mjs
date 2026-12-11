// #2237 단계 3 — 길(뿌리에서 고른 순간까지 한 줄기) 계산. 화면(DOM)을 모르는 순수 함수만 둔다.
// 길 자료 모양과 한도(한 트리에 길 20개, 대표 결정 12-10)는 domain.mjs(tree.paths, MAX_PATHS)가 한 곳에서 정한다. 여기는 화면이 쓰는 계산만 한다.
// 끝 초가 없는 순간은 길 재생에서 이 시간만 보고 다음으로 넘어간다(대표 결정 12-10). '끝까지 보기'를 켜면 영상 끝까지 본다.
export const NO_END_ADVANCE_SECONDS = 60;
// 영상을 싣고 이 시간 안에 재생이 시작되지 않으면 '재생할 수 없는 영상'으로 보고 안내한 뒤 다음 순간으로 넘어간다(CTO 추천값 12-11, 대표 확인 전 — 이 상수 하나로 바꾼다).
export const START_WAIT_SECONDS = 10;

/** 뿌리에서 id까지 순간 id 목록(뿌리 먼저). nodes: id → { parent }. 없는 id면 빈 목록. */
export function chainIds(id, nodes) {
  const list = [];
  const seen = new Set();
  for (let at = nodes?.get?.(String(id)); at && !seen.has(String(at.id)); at = at.parent) {
    seen.add(String(at.id));
    list.push(String(at.id));
  }
  return list.reverse();
}

/** 저장한 길 가운데 지금 트리에 있는 순간만, 저장한 순서대로. */
export function livePathIds(path, nodes) {
  return (Array.isArray(path?.momentIds) ? path.momentIds : []).map(String).filter((id) => nodes?.has?.(id));
}

/** 한도 판정: 새 길을 더할 수 있는지. */
export function pathRoom(paths, limit) {
  const count = Array.isArray(paths) ? paths.length : 0;
  return { ok: count < limit, count, limit };
}

const whole = (value) => { const n = Number(value); return Number.isSafeInteger(n) && n >= 0 ? n : null; };

/**
 * 순간 하나 → 재생 항목. YouTube가 아니면 unavailable(건너뜀).
 * end: 저장된 끝 초(시작보다 커야 한다). 없으면 null — 얼마나 볼지는 limitSeconds가 정한다.
 */
export function playItemOf(moment, describe, titleOf = (m) => m?.title || '') {
  if (!moment) return null;
  let info = null;
  try { info = describe?.(moment.externalUrl || moment.url || ''); } catch { info = null; }
  const id = String(moment.id);
  const base = { id, title: titleOf(moment), start: 0, end: null, videoId: '', openUrl: '', vertical: false, unavailable: true };
  if (!info) return base;
  const openUrl = info.openUrl || '';
  if (info.kind !== 'youtube' || !info.videoId) return { ...base, openUrl };
  const start = whole(moment.startSeconds) ?? 0;
  const rawEnd = whole(moment.endSeconds);
  return { ...base, videoId: info.videoId, start, end: rawEnd !== null && rawEnd > start ? rawEnd : null, openUrl, unavailable: false };
}

/** 길의 순간 id 순서 → 재생 항목 목록(지금 트리에 없는 순간은 이미 빠져 있다). */
export function playItems(ids, findMoment, describe, titleOf) {
  return ids.map((id) => playItemOf(findMoment(String(id)), describe, titleOf)).filter(Boolean);
}

/**
 * 이 항목을 보다가 다음으로 넘어가는 영상 시각(초). null이면 영상이 끝날 때까지 본다.
 * 끝 초가 있으면 거기까지, 없으면 '끝까지 보기'가 꺼진 동안 시작 초에서 60초 뒤.
 */
export function limitSeconds(item, watchToEnd = false) {
  if (!item) return null;
  if (item.end !== null && item.end !== undefined) return item.end;
  return watchToEnd ? null : item.start + NO_END_ADVANCE_SECONDS;
}
