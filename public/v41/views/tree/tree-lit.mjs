// #2237 단계 2 — 눌렀을 때(들어가기) 뿌리에서 고른 순간까지 금색 길을 그리는 계획. 화면(DOM)을 모르는 순수 함수만 둔다.
// 연출 값은 대표 확인 전 안이다(이슈 #2237 '정함' 4번). 한곳에서 바꾼다.
export const LIT_DRAW_MS = 800;       // 뿌리에서 고른 순간까지 선이 그려지는 시간(약 0.8초)
export const LIT_FORK_PAUSE_MS = 90;  // 갈림(자식 가지가 둘 이상인 마디)마다 잠깐 머무는 시간
export const LIT_BREATHE_MS = 600;    // 다 이어진 뒤 한 번 숨 쉬는 반짝임 — 초당 1.7번(3번을 넘지 않는다)
export const LIT_BREATHES = 2;        // 두 번 반짝인 뒤 은은하게 켜진 채 남는다(대표 결정 12-10: 3회→2회)
export const LIT_TOTAL_MS = LIT_DRAW_MS + LIT_BREATHE_MS * LIT_BREATHES;

/** 선 길이(점 목록). */
export function polyLength(points) {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return sum;
}

/** 선 위에서 길이 비율 t(0~1)에 있는 점. 💬 점을 가지 한가운데에 둘 때 쓴다. */
export function pointAlong(points, t = 0.5) {
  if (!points.length) return [0, 0];
  const goal = polyLength(points) * Math.max(0, Math.min(1, t));
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const step = Math.hypot(bx - ax, by - ay);
    if (walked + step >= goal && step > 0) {
      const k = (goal - walked) / step;
      return [ax + (bx - ax) * k, ay + (by - ay) * k];
    }
    walked += step;
  }
  return points[points.length - 1].slice();
}

/**
 * 뿌리에서 id 까지 이어진 가지(배치의 edge)를 뿌리 쪽부터 돌려준다.
 * byTo: 자식 id → 그 자식으로 들어오는 edge.
 */
export function pathEdges(id, byTo) {
  const list = [];
  const seen = new Set();
  for (let e = byTo.get(id); e && !seen.has(e.to); e = byTo.get(e.from)) { seen.add(e.to); list.push(e); }
  return list.reverse();
}

/**
 * 그리기 계획: 가지마다 시작 시각(at)과 걸리는 시간(dur, ms). 길이에 비례해 나누고,
 * 갈림 마디(forks[i] = i번째 가지가 갈림에서 시작한다)에서는 잠깐 머문 뒤 이어 그린다. 첫 가지(뿌리)에서는 머물지 않는다.
 * 머무는 시간의 합은 전체의 40%를 넘지 않는다.
 */
export function drawPlan(lengths, forks = [], { total = LIT_DRAW_MS, pause = LIT_FORK_PAUSE_MS } = {}) {
  const n = lengths.length;
  if (!n) return [];
  let stops = 0;
  for (let i = 1; i < n; i++) if (forks[i]) stops++;
  const hold = stops ? Math.min(pause, (total * 0.4) / stops) : 0;
  const drawTime = total - hold * stops;
  const sum = lengths.reduce((a, b) => a + Math.max(0, b || 0), 0);
  let at = 0;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i > 0 && forks[i]) at += hold;
    const dur = sum > 0 ? drawTime * Math.max(0, lengths[i] || 0) / sum : drawTime / n;
    out.push({ at, dur });
    at += dur;
  }
  return out;
}
