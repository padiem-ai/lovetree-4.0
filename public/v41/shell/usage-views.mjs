// #2407 2단계: 화면 열기를 묶어서 서버에 알린다(기능별 합계만 센다, 실패해도 화면은 그대로 둔다).
// 1초 안 같은 화면의 중복 열기는 무시한다.
const VIEW_METRICS = new Set(['view_tree', 'view_board', 'view_book', 'view_map', 'view_shelf', 'view_explore']);

// 화면 파일 이름 → 세는 이름(셸 화면 목록과 같은 파일명을 쓴다). 그래프 보기는 지도 안 보기라 지도 열기로 센다.
const FILE_METRICS = {
  'track61-tree.html': 'view_tree',
  'track58-pinboard.html': 'view_board',
  'track59-sketchbook.html': 'view_book',
  'track56-network.html': 'view_map',
  'track60-graph.html': 'view_map',
  'track32-bookshelf.html': 'view_shelf'
};

export function metricForScreenFile(file) {
  return FILE_METRICS[file] || null;
}

// 로그인 판정은 셸 표식(document.body.dataset.member)을 그대로 쓴다.
function isLoggedIn() {
  return globalThis.document?.body?.dataset?.member === 'in';
}

let queue = [];
let timer = null;
const lastSentAt = new Map(); // metric -> 마지막으로 큐에 넣은 시각(ms)

function schedule() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; void flushUsageViews(); }, 800);
  timer.unref?.();
}

export function recordView(metric, nowMs = Date.now()) {
  if (!VIEW_METRICS.has(metric)) return false;
  if (!isLoggedIn()) return false;
  const last = lastSentAt.get(metric) || 0;
  if (nowMs - last < 1000) return false;
  lastSentAt.set(metric, nowMs);
  queue.push(metric);
  if (queue.length >= 20) void flushUsageViews();
  else schedule();
  return true;
}

export async function flushUsageViews() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!queue.length) return 0;
  if (!isLoggedIn()) { queue = []; return 0; }
  const items = queue;
  queue = [];
  const views = {};
  for (const metric of items) views[metric] = (views[metric] || 0) + 1;
  try {
    await fetch('/api/usage/views', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ views }),
      credentials: 'same-origin',
      keepalive: true
    });
  } catch { /* 세기 실패는 화면에 영향을 주지 않는다 */ }
  return items.length;
}
