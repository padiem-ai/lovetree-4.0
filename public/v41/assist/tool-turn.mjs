import { catalog, toolsFor } from './tool-catalog.mjs';
import { frameHasDraft } from './tool-frames.mjs';
import { checkCall, intentCall } from './tool-policy.mjs';

function visibleCards(shot) {
  if (!shot || shot.failed || shot.loading) return [];
  return shot.cards.filter(card => card && card.visible !== false);
}

function resolve(tool, arg, shot, refs, shares, ctx) {
  if (!tool.target) return {};
  if (tool.target === 'current_tree') return ctx.treeId ? { treeId: ctx.treeId, title: ctx.treeTitle } : null;
  const ref = refs.find(item => item.id === arg && item.type === tool.target);
  if (arg !== 'selected' && !ref) return null;
  const matches = visibleCards(shot).filter(card => {
    if (card.type !== tool.target) return false;
    if (arg === 'selected') return card.selected === true;
    if (card.visibility === 'private' || card.public === false || card.isPublic === false) return false;
    const shareId = card.treeId ? shares?.get(card.treeId) : card.shareId;
    return shareId === ref.shareId && card.momentId === ref.momentId;
  });
  if (matches.length !== 1) return null;
  const { treeId, shareId, momentId, title } = matches[0];
  if (tool.write && (!treeId || treeId !== ctx.treeId)) return null;
  if (tool.target === 'moment' && !momentId) return null;
  return { treeId, shareId, momentId, title };
}

// 별칭표·선택·판 번호는 이 요청의 클로저에만 둔다. 대화 저장소에는 글만 남긴다.
export function toolTurn({ ctx, getContext, shot, item, shares, payload, changed }) {
  const tools = toolsFor(payload.screen_context, ctx).filter(({ name }) => {
    const tool = catalog.find(entry => entry.name === name);
    if (shot.auxiliary) return tool.file === shot.auxiliary || name === 'open_screen';
    return !tool.file;
  });
  if (!tools.length) return null;
  payload.tool_names = tools.map(tool => tool.name);
  const screenAtAsk = shot.screen;
  const auxiliaryAtAsk = shot.auxiliary;
  const activeModal = () => ctx.toolHost?.$?.('view')?.ownerDocument?.querySelector?.('dialog:modal');
  const modal = activeModal();
  const member = ctx.toolHost?.member;
  const publicAtAsk = shares instanceof Map ? new Map(shares) : null;
  const refs = payload.screen_refs;
  function offer(raw) {
    const call = checkCall(tools, raw);
    if (!call) return null;
    const tool = catalog.find(entry => entry.name === call.name);
    const resolveNow = screen => resolve(tool, call.arguments.target, screen, refs, publicAtAsk, ctx);
    const target = resolveNow(shot);
    if (!target) return null;
    const key = JSON.stringify(target);
    const treeId = target.treeId;
    const shared = publicAtAsk?.get(treeId);
    // 다른 트리로 옮길 때는 목적지가 공개일 수 있어 처음부터 두 번 확인한다.
    const grade = tool.write && (shared || call.name === 'move_moment') ? 3 : tool.grade ?? 1;
    function valid() {
      const now = getContext();
      if (!now.toolExecutionEnabled || !now.screenContextEnabled || !now.subject || now.subject !== ctx.subject ||
          now.toolHost?.member !== member || now.treeId !== ctx.treeId || now.revision !== ctx.revision ||
          now.owned !== ctx.owned || now.writable !== ctx.writable || changed()) return false;
    // #2961: 새 트리 만들기는 지금 트리의 공유 상태를 다시 확인할 대상이 없다 — 트리가 하나도 없는 첫 화면에서도 제안할 수 있다.
      if (tool.write && (!member || !now.owned || !now.writable || !Number.isSafeInteger(now.revision) || (!publicAtAsk && tool.name !== 'create_tree'))) return false;
      try {
        if (activeModal() !== modal || (tool.write && modal)) return false;
        if (frameHasDraft(now.toolHost?.$?.('view')?.contentDocument)) return false;
        const current = now.readScreen(item);
        return !!current && !current.loading && !current.failed && current.screen === screenAtAsk &&
          current.auxiliary === auxiliaryAtAsk && JSON.stringify(resolveNow(current)) === key;
      } catch { return false; }
    }
    async function check() {
      if (!valid() || !await getContext().confirmTools()) return false;
      if (treeId && publicAtAsk) {
        const current = await ctx.publicShares(AbortSignal.timeout(5000));
        if (!(current instanceof Map) || current.get(treeId) !== shared) return false;
      }
      return valid();
    }
    return valid() ? { tool, call, target, grade, valid, check, host: ctx.toolHost } : null;
  }
  // #2862: 이 질문에 선언한 도구 안에서만 질문 낱말로 고른 호출. 대상 확인은 offer가 다시 한다.
  offer.intent = text => intentCall(tools, text);
  return offer;
}
