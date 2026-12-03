import { validateState, normalizePrefs } from './domain.mjs';
import { guardWorkspaceState } from './workspace-guard.mjs';

// #1871: 첫 열기 미리보기 상태. 서버가 먼저 준 '트리 요약 + 고른 트리 하나'로, 전체 문서가 오기 전 첫 화면을 그릴 상태를 만든다.
//   - 고른 트리는 전체 읽기와 같은 가드·검증을 거친 온전한 트리다.
//   - 나머지 트리는 요약으로 만든 '겉만 있는 트리'다. 표지·시작 순간만 담고 previewStub: true,
//     momentCount(실제 순간 수)를 달아 둔다. 서재는 이 값으로 책 표지와 순간 수를 그린다.
// 이 상태는 보기 전용이다. 서버 확인(전체 문서)이 끝나기 전이라 편집은 잠겨 있고, 전체 문서가 오면 통째로 바뀐다 —
// 저장 본문·기기 저장본으로는 나가지 않는다.
const objectOf = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : null);

function stubTree(summary) {
  const root = objectOf(summary.root), cover = objectOf(summary.cover);
  const moments = [];
  const first = root || cover;
  if (first) moments.push({ ...first, parentId: null, relation: '', links: [] });
  if (root && cover && cover.id !== root.id) moments.push({ ...cover, parentId: root.id, links: [] });
  const coverMomentId = typeof summary.coverMomentId === 'string' && moments.some(moment => moment.id === summary.coverMomentId) ? summary.coverMomentId : '';
  try {
    const checked = validateState({ version: 1, prefs: undefined, trees: [{
      id: summary.id, subject: summary.subject, title: summary.title, openView: summary.openView,
      coverMomentId, coverDesign: summary.coverDesign, ...(summary.coverMode ? { coverMode: summary.coverMode } : {}),
      ...(summary.coverScene ? { coverScene: summary.coverScene } : {}),
      inbox: summary.inbox === true, createdAt: summary.createdAt, updatedAt: summary.updatedAt, moments
    }] }).trees[0];
    const count = Number.isSafeInteger(summary.momentCount) && summary.momentCount >= 0 ? summary.momentCount : checked.moments.length;
    // lastDate: 서재 책 아래 줄(마지막 순간 날짜). 겉만 있는 트리는 순간이 둘뿐이라 서버가 센 값을 그대로 쓴다.
    return { ...checked, previewStub: true, momentCount: count, lastDate: typeof summary.lastDate === 'string' ? summary.lastDate : '' };
  } catch { return null; }
}

// 돌려주는 값: 미리보기 상태({ version, trees, prefs }) 또는 null(믿을 수 없는 응답 — 부른 쪽은 전체 읽기를 기다린다).
export function buildOpenPreview({ trees, tree, prefs } = {}) {
  if (!Array.isArray(trees) || !objectOf(tree)) return null;
  let full = null, cleanPrefs;
  try {
    const read = guardWorkspaceState({ version: 1, trees: [tree], prefs: undefined });
    if (read.unreadable) return null;
    full = read.state.trees[0] || null;
    cleanPrefs = normalizePrefs(prefs);
  } catch { return null; }
  if (!full) return null;
  const out = [], seen = new Set();
  let placed = false, inboxSeen = false;
  for (const summary of trees) {
    if (!objectOf(summary) || typeof summary.id !== 'string' || seen.has(summary.id)) continue;
    let next = summary.id === full.id ? full : stubTree(summary);
    if (!next) continue;
    if (next.inbox) { if (inboxSeen) next = { ...next, inbox: false }; else inboxSeen = true; }
    if (next.id === full.id) placed = true;
    seen.add(next.id);
    out.push(next);
  }
  // 요약 목록에 없는 트리는 그리지 않는다(요약과 트리가 서로 다른 계정·시점의 것일 수 있다).
  if (!placed) return null;
  return { version: 1, trees: out, prefs: cleanPrefs };
}
