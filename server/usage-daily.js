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
  'assist_intro_limit',
  // #2521 2단계 A: 분류 점검(tree_review)도 같은 이름 규칙으로 센다.
  'assist_tree_review',
  'assist_tree_review_failed',
  'assist_tree_review_unavailable',
  'assist_tree_review_limit',
  // #2521 2단계 B: 추가할 만한 영상 찾기(AI 호출 없이 서버 규칙). 호출 한 번에 하나씩 센다.
  'assist_more_videos',
  'assist_more_videos_failed',
  // #2407 3단계: 묶음별로 빠진 숫자를 같은 표에 metric 이름만 더해 센다(새 표·migration 없음).
  // 사람: 접속 기록이 실제로 쓰인 날만 센다(24시간 쓰로틀 그대로 — 일별 고유 방문자 근사).
  'visitors',
  // AI: 도우미 실패·꺼짐, 스카우트 결과 나누기, 댓글 자동 검토 호출·꺼짐·한도.
  'ai_assist_failed',
  'ai_assist_unavailable',
  'scout_ok',
  'scout_partial',
  'scout_unavailable',
  'scout_timeout',
  'scout_failed',
  'ai_moderation',
  'ai_moderation_unavailable',
  'ai_moderation_limit',
  // 번역(#2441 병합 뒤): 새 번역·캐시 적중·한도(로컬 429+창구 limited)·꺼짐·그 밖 실패.
  'translate_ok',
  'translate_cached',
  'translate_limited',
  'translate_unavailable',
  'translate_failed',
  // YouTube API: 실제 호출 단위(종류별 포함)·캐시 적중·한도 걸림·그 밖 실패.
  'youtube_units',
  'youtube_units_videos',
  'youtube_units_playlist',
  'youtube_units_comments',
  'youtube_units_search',
  'youtube_search',       // #2566: 쉬운 추가 검색 횟수(낱말·결과는 세지 않는다)
  'youtube_cache_hits',
  'youtube_quota',
  'youtube_failed',
  // 검색: 결과 없음(빈 목록) 횟수 — 검색어 원문은 세지 않는다.
  'explore_search_empty',
  // 가져오기: 재생목록 가져오기 성공·실패.
  'playlist_import',
  'playlist_import_failed'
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
