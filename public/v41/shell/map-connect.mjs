import { MSG } from '../frame-messages.mjs';
import { parentCandidates, linksOf, relatedMoments, MAX_LINKS } from '../domain.mjs';

// #1096: 지도 '잇기'가 보낸 연결 바꾸기를 셸이 맡는다. 저장은 예전부터 있던 길(reparent·link·unlink)을 그대로 쓰고,
// 순간 변경 전용 갱신({moment:true})이라 화면을 다시 띄우지 않는다. 화면이 보낸 값은 믿지 않고 여기서 다시 확인한다.
const ACTIONS = new Set(['reparent', 'link', 'unlink']);
export function mapConnectCheck(tree, data) {
  const moment = tree.moments.find(m => m.id === data.momentId);
  const target = tree.moments.find(m => m.id === data.targetId);
  if (!moment || !target) return 'notfound';
  if (moment.id === target.id) return 'self';
  if (data.action === 'reparent') {
    if (moment.parentId === null) return 'root';
    if (!parentCandidates(tree, moment.id).some(m => m.id === target.id)) return 'cycle';
    if (typeof data.relation === 'string' && data.relation.trim().length > 100) return 'reason';
    return '';
  }
  const linked = relatedMoments(tree, moment.id).some(m => m.id === target.id);
  if (data.action === 'link') {
    if (linked) return 'linked';
    if (linksOf(moment).length >= MAX_LINKS || linksOf(target).length >= MAX_LINKS) return 'max';
    return '';
  }
  return linked ? '' : 'notfound';
}

export function handleMapConnect({ data, event, frame, deps }) {
  const reply = (ok, code) => { try { event.source?.postMessage({ type: MSG.mapConnectResult, requestId: data.requestId, ok, ...(code ? { code } : {}) }, location.origin); } catch {} };
  const { $, getCurrent, getSource, getMember } = deps;
  // 지금 눈앞의 지도 화면에서 온 요청만 받는다(전환 중인 옛 문서·다른 화면은 저장하지 못한다).
  let doc = null;
  try { doc = frame.contentDocument; } catch {}
  if (frame !== $('view') || frame.hidden || doc?.documentElement?.dataset?.v41Screen !== 'network' || getCurrent() !== 'track56-network.html') return;
  if (!Number.isSafeInteger(data.requestId) || !ACTIONS.has(data.action)) return;
  const member = getMember();
  const tree = window.LT41?.tree;
  if (getSource() !== 'server' || window.LT41?.visitReadOnly || !member?.snapshot().writable || !tree || tree.id !== data.treeId) { reply(false, 'readonly'); return; }
  const code = mapConnectCheck(tree, data);
  if (code) { reply(false, code); return; }
  try {
    const input = { targetId: data.targetId };
    if (data.action === 'reparent') input.relation = typeof data.relation === 'string' ? data.relation.trim() : '';
    member.apply(data.action, input, { treeId: tree.id, momentId: data.momentId }, { moment: true, preserveSelection: true });
    reply(true);
  } catch { reply(false, 'failed'); }
}
