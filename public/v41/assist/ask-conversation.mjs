// 대화의 경계는 객체 주소가 아니라 화면의 값이다. 비교용 선택·필터 원문은 이 안에서만 쓴다.
import { buildScreen, fitAsk, safeText } from './screen-context.mjs';

function snapshot(ctx, item) {
  let shot;
  try { shot = ctx.readScreen?.(item); } catch { /* 로딩·프레임 교체 */ }
  const key = JSON.stringify([
    ctx.subject, ctx.accountId, ctx.source, ctx.shareId, ctx.current, ctx.treeId, ctx.screenContextEnabled,
    item?.type, item?.id, item?.momentId, item?.section, shot?.screen, shot?.view, shot?.tab,
    shot?.selection, shot?.filters, shot?.filterKey, shot?.loading, shot?.failed,
    shot?.cards?.filter(c => c.selected).map(c => [c.code, c.shareId, c.treeId, c.momentId])
  ]);
  return { key, shot };
}

export function askConversation(getContext) {
  let previous, history = [], proof;
  function reset() {
    previous = undefined;
    history = [];
    proof = undefined;
  }
  function start(ctx, item, question) {
    const { key, shot } = snapshot(ctx, item);
    const enabled = ctx.screenContextEnabled === true;
    let stale = false;
    const changed = () => {
      if (!stale && key !== snapshot(getContext(), item).key) {
        stale = true;
        reset();
      }
      return stale;
    };
    async function request(signal) {
      let wire = {};
      if (enabled) {
        try {
          const own = shot?.needsShares || shot?.cards?.some(c => c.treeId);
          const shares = own ? await ctx.publicShares(signal) : null;
          if (!own || shares instanceof Map) wire = buildScreen(snapshot(ctx, item).shot, shares);
        } catch { /* 공개 목록을 못 읽으면 배경이나 예전 화면으로 대신하지 않는다. */ }
      }
      const stamp = JSON.stringify([key, wire.screen_refs, wire.screen_context]);
      if (previous !== stamp || (enabled && !wire.screen_context)) reset();
      previous = stamp;
      if (!enabled) return { question, item, history };
      return fitAsk({ question, item: null, history, ...wire, ...(proof ? { history_proof: proof } : {}) });
    }
    function remember(outcome) {
      if (enabled && (!safeText(question) || !safeText(outcome.text))) return reset();
      history = [...history, { role: 'user', content: question.trim() }, { role: 'assistant', content: outcome.text.slice(0, 1000) }].slice(-10);
      proof = outcome.historyProof;
    }
    return { changed, request, remember };
  }
  return { start, reset };
}
