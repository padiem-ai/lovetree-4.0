import { MSG } from '../frame-messages.mjs';
import { normalizeFlyStyle } from '../domain.mjs';

// #3016: 지도 '날아가며 보기' 스타일(지도 날기·시간 줄)을 트리 작업 공간 문서(tree.flyStyle)에 저장한다.
// 보드 '내 배치'·지도 배치(#2622)와 같은 길(작업 공간 문서의 트리 칸 + member.apply)을 쓰고, 새 표·마이그레이션은 없다.
// 화면이 보낸 값은 믿지 않고 여기서 다시 확인한다. 성공하면 문서에 남은 스타일을 그대로 돌려준다.
export function handleMapFlyStyle({ data, event, frame, deps }) {
  const reply = (ok, value) => {
    try {
      event.source?.postMessage({
        type: MSG.mapFlyStyleSaved, requestId: data.requestId, ok,
        ...(ok ? { style: value ?? 'map' } : { error: value })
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
  // 내 트리(서버 기록)에서 편집 연결이 있을 때만 저장한다. 방문·공유·예시 화면은 저장 길을 쓰지 않는다(기기에만 기억).
  if (getSource() !== 'server' || window.LT41?.visitReadOnly || !member?.snapshot().writable || !tree || tree.id !== data.treeId) {
    reply(false, '이 지도에서는 스타일을 저장할 수 없어요.');
    return;
  }
  const style = normalizeFlyStyle(data.style);
  if (!style) { reply(false, '날아가며 보기 스타일을 확인하지 못했어요.'); return; }
  try {
    member.apply('editFlyStyle', { style }, { treeId: tree.id });
    reply(true, normalizeFlyStyle(window.LT41?.tree?.flyStyle) || 'map');
  } catch (error) {
    reply(false, error?.message || '날아가며 보기 스타일을 저장하지 못했어요.');
  }
}
