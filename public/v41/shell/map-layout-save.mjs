import { MSG } from '../frame-messages.mjs';
import { normalizeMapLayout } from '../domain.mjs';

// #2622: 지도에서 옮긴 자리(보기별 비율 좌표)를 트리 작업 공간 문서에 저장한다.
// 보드 '내 배치'와 같은 길(작업 공간 문서의 트리 칸 + member.apply)을 쓰고, 새 표·마이그레이션은 없다.
// 화면이 보낸 값은 믿지 않고 여기서 다시 확인한다. layout이 null이면 자동 배치로 되돌린다(칸을 지운다).
// 성공하면 문서에 남은 자리(layout)를 그대로 돌려줘 화면이 그 자리로 다시 맞추게 한다.
export function handleMapLayout({ data, event, frame, deps }) {
  const reply = (ok, value) => {
    try {
      event.source?.postMessage({
        type: MSG.mapLayoutSaved, requestId: data.requestId, ok,
        ...(ok ? { layout: value ?? null } : { error: value })
      }, location.origin);
    } catch {}
  };
  const { $, getCurrent, getSource, getMember } = deps;
  let doc = null;
  try { doc = frame.contentDocument; } catch {}
  if (frame !== $('view') || frame.hidden || doc?.documentElement?.dataset?.v41Screen !== 'network' || getCurrent() !== 'track56-network.html') return;
  if (!Number.isSafeInteger(data.requestId)) return;
  const member = getMember();
  const tree = window.LT41?.tree;
  // 내 트리(서버 기록)에서 편집 연결이 있을 때만 저장한다. 방문·공유·예시 화면은 단추도 저장 길도 막힌다.
  if (getSource() !== 'server' || window.LT41?.visitReadOnly || !member?.snapshot().writable || !tree || tree.id !== data.treeId) {
    reply(false, '이 지도에서는 자리를 저장할 수 없어요.');
    return;
  }
  const layout = data.layout === null ? null : normalizeMapLayout(data.layout, new Set((tree.moments || []).map(moment => moment.id)));
  if (data.layout !== null && !layout) { reply(false, '지도 자리를 확인하지 못했어요.'); return; }
  try {
    member.apply('editMapLayout', { layout }, { treeId: tree.id });
    reply(true, window.LT41?.tree?.mapLayout || null);
  } catch (error) {
    reply(false, error?.message || '지도 자리를 저장하지 못했어요.');
  }
}
