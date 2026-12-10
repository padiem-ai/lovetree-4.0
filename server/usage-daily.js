// #2407 2단계: 날짜별 사용량 세기. 개인 단위는 두지 않고 기능별 합계만 날짜별로 쌓는다.
// 세기는 메모리에서만 하고 잠시 뒤 한 번에 내보낸다 — 세는 일이 회원 흐름을 막지 않는다.
export const USAGE_METRICS = Object.freeze([
  'ai_assist',        // 도우미에게 묻기
  'explore_search',   // 둘러보기에서 검색하기
  'translate',        // 번역 요청(#2441이 들어오면 붙일 자리)
  'view_tree',
  'view_board',
  'view_book',
  'view_map',
  'view_shelf',
  'view_explore',
  'moment_add',       // 순간 담기
  'share_create',     // 공유 만들기
  'visibility_public', // 공개로 바꾸기
  // #2501 AI 도우미 2단계: 트리 정리·소개글. 이름 규칙은 기능 이름 + 끝맺음(_failed 창구·시간 실패, _unavailable 꺼짐·제안 없음, _limit 하루 한도)이다.
  'assist_tree_tidy',
  'assist_tree_tidy_failed',
  'assist_tree_tidy_unavailable',
  'assist_tree_tidy_limit',
  'assist_intro',
  'assist_intro_failed',
  'assist_intro_unavailable',
  'assist_intro_limit'
]);
const METRIC_SET = new Set(USAGE_METRICS);
export const VIEW_METRICS = Object.freeze(USAGE_METRICS.filter(metric => metric.startsWith('view_')));
const VIEW_SET = new Set(VIEW_METRICS);

// 한국 날짜(Asia/Seoul 고정 오프셋 +9) 'YYYY-MM-DD' — 경계는 한국 자정이다.
export function kstDay(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function shiftDay(day, deltaDays) {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

export function createUsageCounter({ repo = null, productId = '', now = () => new Date(), flushMs = 5000, onFlushError = null } = {}) {
  const pending = new Map(); // `${day}\0${metric}` -> count
  let timer = null;
  const schedule = () => {
    if (timer || !repo || !(flushMs > 0)) return;
    timer = setTimeout(() => { timer = null; void flush().catch(error => { try { onFlushError?.(error); } catch {} }); }, flushMs);
    timer.unref?.();
  };
  function record(metric, count = 1, at = now()) {
    if (!METRIC_SET.has(metric)) return 0;
    const n = Math.trunc(Number(count));
    if (!Number.isFinite(n) || n <= 0) return 0;
    const day = kstDay(at);
    const key = `${day}\0${metric}`;
    pending.set(key, (pending.get(key) || 0) + n);
    schedule();
    return n;
  }
  function recordViews(entries, at = now()) {
    const clean = {};
    for (const [metric, count] of Object.entries(entries || {})) {
      if (!VIEW_SET.has(metric)) continue;
      const n = Math.trunc(Number(count));
      if (!Number.isFinite(n) || n <= 0) continue;
      clean[metric] = Math.min(n, 1000);
    }
    for (const [metric, count] of Object.entries(clean)) record(metric, count, at);
    return clean;
  }
  async function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!repo || !pending.size) return 0;
    const entries = [...pending.entries()].map(([key, count]) => {
      const [day, metric] = key.split('\0');
      return { productId, day, metric, count };
    });
    pending.clear();
    await repo.incrementDaily(entries);
    return entries.length;
  }
  return { record, recordViews, flush, pendingCount: () => pending.size };
}
