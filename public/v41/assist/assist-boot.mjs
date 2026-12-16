// #2501: 도우미 조립 — 기록·엔진·A2UI 그리기·판/작은 창을 한 벌로 묶는다. 셸(shell/assist-runtime.mjs)이 한 번 부른다.
import { createA2uiRenderer } from './a2ui-render.mjs';
import { createAssistStore } from './assist-store.mjs';
import { createAssistEngine } from './assist-engine.mjs';
import { fetchAiAssistStatus } from '../ai-assist.mjs';
import { readScreen, publicShares } from './screen-reader.mjs';
import { createAssistUi } from './assist-ui.mjs';
import { createFeatureRegistry, createTidyFeature, createIntroFeature, createFindFeature, createMoreVideosFeature } from './assist-features.mjs';
import { createTreeCheckFeature } from './tree-check.mjs';
import { createTreeReviewFeature } from './tree-review.mjs';

/** features: 이 자리에서 더 붙일 기능(registerFeature) — 기본은 트리 정리·소개글. */
export function createAssist({ document = globalThis.document, getContext, t, storage = null, subject = '', toggleButton = null, extraFeatures = [], onProblem = () => {}, fetchImpl, onPanelClose = null } = {}) {
  const store = createAssistStore({ storage, subject });
  const registry = createFeatureRegistry([createTidyFeature({ t }), createIntroFeature({ t }), createFindFeature({ t, fetchImpl }), createTreeCheckFeature({ t }), createTreeReviewFeature({ t }), createMoreVideosFeature({ t }), ...extraFeatures]);
  const state = { engine: null };
  const a2ui = createA2uiRenderer({
    document,
    onProblem,
    // 카드 안 버튼 → 엔진. 표면 번호로 그 카드가 든 말풍선을 찾는다.
    onAction: (action) => {
      const message = store.list().find((item) => item.surface?.id === action.surfaceId);
      if (message) void state.engine.act(message.id, action);
    },
    // 입력 칸 상태는 화면을 다시 그리지 않고 기록에만 남긴다(새로 고침·판/작은 창 오갈 때 체크 상태 유지).
    onModel: (surfaceId, model) => {
      const message = store.list().find((item) => item.surface?.id === surfaceId);
      if (message) store.update(message.id, { surface: { ...message.surface, model } }, { silent: true });
    }
  });
  const askContext = () => {
    const ctx = getContext();
    if (!ctx.screenContextEnabled) return ctx;
    async function confirmTools() {
      const status = await fetchAiAssistStatus((url, init) => (fetchImpl ?? globalThis.fetch)(url, {
        ...init, cache: 'no-store', signal: AbortSignal.timeout(5000)
      }));
      return status.toolExecutionEnabled === true;
    }
    return { ...ctx, publicShares, confirmTools, readScreen: item => readScreen(ctx, item, document, t) };
  };
  const engine = createAssistEngine({ store, registry, a2ui, getContext: askContext, t, ...(fetchImpl ? { fetchImpl } : {}) });
  state.engine = engine;
  const ui = createAssistUi({ document, store, engine, a2ui, getContext, t, toggleButton, onPanelClose });
  return { store, registry, engine, a2ui, ui, registerFeature: (feature) => { registry.register(feature); ui.render(); } };
}
