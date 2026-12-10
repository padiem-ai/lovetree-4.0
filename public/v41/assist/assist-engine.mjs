// #2501: 도우미 엔진 — 제안 단추를 누르면 요청하고(최대 70초 기다림), 답을 카드나 안내 한 줄로 대화에 남긴다.
// 판과 작은 대화창은 이 엔진·이 기록 하나를 같이 쓴다. 저장은 사용자가 카드의 '한 번에 저장'을 눌렀을 때만 일어난다.
import { A2UI_VERSION } from './a2ui-model.mjs';
import { ASSIST_WAIT_MS, screenOf } from './assist-features.mjs';

export function createAssistEngine({ store, registry, a2ui, getContext, t, waitMs = ASSIST_WAIT_MS, fetchImpl, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let running = null; // { messageId, controller }
  let surfaceSerial = Date.now();
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch { /* 무시 */ } } };

  /** 기록에 있는 카드의 표면이 아직 렌더러에 없으면(새로 고침 뒤 복원) 메시지와 칸 상태로 다시 만든다. */
  function ensureSurface(message) {
    const surface = message?.surface;
    if (!surface || a2ui.has(surface.id)) return;
    a2ui.process(surface.messages);
    if (surface.model) a2ui.process([{ version: A2UI_VERSION, updateDataModel: { surfaceId: surface.id, value: surface.model } }]);
  }

  function noticeFor(status, feature) {
    if (status === 'nothing') return t('assist.nothing.' + (feature.id === 'intro' ? 'intro' : 'tidy'));
    return t('assist.notice.' + status);
  }

  function suggestions() {
    const ctx = getContext();
    const screen = screenOf(ctx.current);
    return registry.list().map((feature) => ({ feature, availability: feature.available(ctx), relevance: feature.relevance?.(screen) ?? 0 }))
      .sort((a, b) => b.relevance - a.relevance || (a.feature.order ?? 100) - (b.feature.order ?? 100));
  }

  async function run(featureId) {
    const feature = registry.get(featureId);
    if (!feature || running) return false;
    const ctx = getContext();
    const availability = feature.available(ctx);
    if (!availability.ok) return false;
    store.add({ role: 'user', kind: 'text', text: feature.userText() });
    const pending = store.add({ role: 'assistant', kind: 'pending', featureId });
    const controller = new AbortController();
    running = { messageId: pending.id, controller };
    emit();
    const timer = setTimer(() => controller.abort('timeout'), waitMs);
    let outcome;
    try { outcome = await feature.request(ctx, { signal: controller.signal, ...(fetchImpl ? { fetchImpl } : {}) }); }
    catch { outcome = { status: 'failed' }; }
    clearTimer(timer);
    running = null;
    const done = { kind: 'text', role: 'assistant', featureId, state: 'notice' };
    if (outcome.status === 'ok' || outcome.status === 'partial') {
      const card = feature.card(outcome, getContext(), ++surfaceSerial);
      if (card) {
        a2ui.process(card.messages);
        store.update(pending.id, { kind: 'card', featureId, state: 'open', partial: outcome.status === 'partial', payload: card.payload, surface: { id: card.surfaceId, messages: card.messages, model: structuredCloneSafe(a2ui.model(card.surfaceId)) } });
        emit();
        return true;
      }
      outcome = { status: 'unavailable' };
    }
    store.update(pending.id, { ...done, text: noticeFor(outcome.status, feature) });
    emit();
    return true;
  }

  function cancel() { running?.controller.abort('cancel'); }

  /** 카드 안 버튼이 보낸 A2UI action. save는 기능이 저장하고, cancel은 아무것도 바꾸지 않는다. */
  async function act(messageId, action) {
    const message = store.get(messageId);
    if (!message || message.kind !== 'card' || message.state !== 'open') return { ok: false };
    const feature = registry.get(message.featureId);
    const finish = (text, state) => {
      a2ui.remove(message.surface.id);
      store.update(messageId, { kind: 'text', state, text, surface: null, payload: null });
      emit();
    };
    if (action.name === 'cancel') { finish(t('assist.card.cancelled'), 'cancelled'); return { ok: true, cancelled: true }; }
    if (action.name !== 'save' || !feature) return { ok: false };
    const ctx = getContext();
    let result;
    try { result = await feature.apply(action.context, { payload: message.payload, ctx }); } catch { result = { ok: false, error: 'failed' }; }
    if (!result.ok) {
      // 저장하지 못했다 — 카드는 그대로 두고 이유를 한 줄 덧붙인다(체크한 상태를 잃지 않는다).
      store.add({ role: 'assistant', kind: 'text', state: 'notice', text: t(result.error === 'readonly' ? 'assist.reason.readonly' : 'assist.card.saveFailed') });
      emit();
      return { ok: false };
    }
    finish(feature.savedText(result), 'saved');
    return { ok: true, saved: result.count };
  }

  return {
    run, cancel, act, suggestions, ensureSurface,
    isRunning: () => running !== null,
    runningMessageId: () => running?.messageId || null,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
}

function structuredCloneSafe(value) { try { return structuredClone(value); } catch { return undefined; } }
