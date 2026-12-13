// #2237 단계 3 — 길(뿌리에서 고른 순간까지 한 줄기) 계산. 화면(DOM)을 모르는 순수 함수만 둔다.
// 길 자료 모양은 domain.mjs(tree.paths)가 한 곳에서 정한다(대표 결정 12-12: 길 개수 무제한). 여기는 화면이 쓰는 계산만 한다.
// 끝 초가 없는 순간은 길 재생에서 영상 끝까지 본다(대표 결정 12-12 — 예전 60초 넘기기 규칙은 없다).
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

/** #2675·#2682: 길 표시 이름. 빈 제목(공백 포함)과 잘못 저장돼 남은 'undefined'·'null' 문자열(대소문자 차이 포함)은 이름 없음('')으로 본다 — 화면은 사전의 기본 이름으로 채운다. */
export function pathDisplayTitle(title) {
  const text = String(title ?? '').trim();
  const lower = text.toLowerCase();
  return !text || lower === 'undefined' || lower === 'null' ? '' : text;
}

/** 저장한 길 가운데 지금 트리에 있는 순간만, 저장한 순서대로. */
export function livePathIds(path, nodes) {
  return (Array.isArray(path?.momentIds) ? path.momentIds : []).map(String).filter((id) => nodes?.has?.(id));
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
 * 끝 초가 있으면 거기까지, 없으면 영상 끝까지(대표 결정 12-12).
 */
export function limitSeconds(item) {
  if (!item) return null;
  return item.end !== null && item.end !== undefined ? item.end : null;
}
