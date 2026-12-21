// #2501: 도우미 엔진 — 질문과 제안 요청을 한 번에 하나씩 보내고 글과 카드를 대화에 남긴다.
// 판과 작은 대화창은 이 엔진·이 기록 하나를 같이 쓴다. 저장은 사용자가 카드의 '한 번에 저장'을 눌렀을 때만 일어난다.
import { askConversation } from './ask-conversation.mjs';
import { claimsTool, isTidyRequest } from './tool-policy.mjs';
import { A2UI_VERSION } from './a2ui-model.mjs';
import { ASSIST_WAIT_MS, BLURB_FIELD, BLURB_ORDER, screenOf } from './assist-features.mjs';
import { streamAiAssist } from '../ai-assist.mjs';
import { TREE_BLURB_LIMITS } from '../domain.mjs';
import { isHomeRecommendationQuestion, recommendationTextForContext } from './recommendation.mjs';

const ASSIST_ASK_SLOW_MS = 10_000; // #2641: 첫 답이 늦으면 보류 문구에 오래 걸린다는 안내를 더한다.
const ASSIST_CARD_SLOW_SEC = 5; // #2936: 카드형 기능(분류 점검·트리 정리 등)이 5초를 넘으면 '트리를 살펴보는 중…'으로 바꾼다.
// #2977: 일반 창구 중간 이벤트가 첫 글자 전까지 붙잡혀도 기다리는 동안 단계가 넘어가게 하는 시간 기준.
// 마지막 '답 쓰는 중'은 시간으로 지어내지 않고 실제 첫 글자(onText)가 왔을 때만 넣는다.
const ASSIST_ASK_CHOOSE_SEC = 2;
const ASSIST_ASK_TOOL_SEC = 4;

// #2961: 저장 기록에는 내부 도구 이름을 남기지 않고 공개 단계 이름만 남긴다(화면은 이 값을 짧은 이름표로 바꾼다).
const STEP_TOOL_NAMES = Object.freeze({
  create_tree: 'createTree', add_moment: 'addMoment', edit_moment: 'editMoment', move_moment: 'moveMoment',
  link_moments: 'linkMoments', create_path: 'createPath', trash_moment: 'trashMoment',
  open_write: 'openWrite', open_screen: 'openScreen', open_first_journey: 'openFirstJourney',
  open_tree_panel: 'openTreePanel', open_guide: 'openGuide', open_feedback: 'openFeedback', tree_tidy: 'treeTidy'
});
const stepTool = (name) => STEP_TOOL_NAMES[String(name || '')] || '';

// #2961: 질문 하나의 진행 단계를 짧은 줄 목록으로 쌓는다. 같은 단계는 두 번 넣지 않고, 도구 이름이 늦게 와도 그 줄을 채운다.
// #2977: 중간 이벤트가 늦게 와도 화면→고르기→도구→쓰기 순서를 지킨다(늦은 도구 알림은 쓰기 줄 앞에 끼운다).
function addProgressStep(steps, stage, meta = {}) {
  const list = Array.isArray(steps) ? [...steps] : [];
  const has = (key) => list.some((step) => step.key === key);
  const insertBefore = (key, step) => {
    const at = list.findIndex((item) => item.key === key);
    if (at < 0) return false;
    list.splice(at, 0, step);
    return true;
  };
  if (stage === 'accepted' || stage === 'waiting') {
    if (!has('screen')) list.unshift({ key: 'screen' });
  } else if (stage === 'model_started') {
    if (!has('choose')) {
      const step = { key: 'choose' };
      if (!insertBefore('tool', step) && !insertBefore('write', step)) list.push(step);
    }
  } else if (stage === 'rank_fallback') {
    if (!has('retry')) {
      const step = { key: 'retry' };
      if (!insertBefore('tool', step) && !insertBefore('write', step)) list.push(step);
    }
  } else if (stage === 'tool_selected') {
    const tool = stepTool(meta.tool);
    const at = list.findIndex((step) => step.key === 'tool');
    if (at >= 0) {
      if (tool && !list[at].tool) list[at] = { ...list[at], tool };
    } else {
      const step = { key: 'tool', ...(tool ? { tool } : {}) };
      if (!insertBefore('write', step)) list.push(step);
    }
  } else if (stage === 'writing') {
    if (!has('write')) list.push({ key: 'write' });
  }
  return list;
}

export function createAssistEngine({ store, registry, a2ui, getContext, t, waitMs = ASSIST_WAIT_MS, fetchImpl, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id), now = () => Date.now(), setTick = (fn, ms) => setInterval(fn, ms), clearTick = (id) => clearInterval(id) }) {
  let running = null; // { messageId, controller }
  const conversation = askConversation(getContext);
  let surfaceSerial = Date.now();
  let proposal = null;
  let generation = 0;
  function dismissTool() {
    generation++;
    proposal = null;
  }
  function propose(turn, outcome, stamp, messageId, quiet = false) {
    if (generation !== stamp) return false;
    const offer = outcome.toolCall && turn.propose(outcome.toolCall);
    if (!offer) {
      if (!quiet && (outcome.toolCall || outcome.invalidTool)) store.add({ role: 'assistant', kind: 'text', text: t('assist.tool.stale') });
      return false;
    }
    const current = () => generation === stamp && store.list().at(-1)?.id === messageId;
    proposal = { ...offer, current, valid: () => current() && offer.valid(),
      check: async () => current() && await offer.check() && current() };
    return true;
  }
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch { /* 무시 */ } } };

  // 진행 줄: 지금 아는 단계(stage)와 지난 초(elapsedSec)를 pending에 쌓고, 끝나면 완료 초를 돌려준다.
  // #2936: slowStage가 있으면 5초가 지난 뒤부터 그 단계(예: '트리를 살펴보는 중…')로 바꾼다.
  // #2977: onTick이 있으면 1초마다 지금까지 쌓인 단계와 지난 초를 넘겨 단계를 시간 기준으로 넘길 수 있게 한다.
  function startProgress(pending, stage, slowStage = '', onTick = null) {
    const startedAt = now();
    store.update(pending.id, { stage, elapsedSec: 0, startedAt });
    const timer = setTick(() => {
      const elapsedSec = Math.max(0, Math.floor((now() - startedAt) / 1000));
      const patch = { elapsedSec };
      if (slowStage && elapsedSec >= ASSIST_CARD_SLOW_SEC) patch.stage = slowStage;
      if (onTick) {
        const nextSteps = onTick(store.get(pending.id), elapsedSec);
        if (nextSteps) patch.steps = nextSteps;
      }
      store.update(pending.id, patch);
    }, 1000);
    return () => { clearTick(timer); return Math.max(0, Math.floor((now() - startedAt) / 1000)); };
  }

  /** 기록에 있는 카드의 표면이 아직 렌더러에 없으면(새로 고침 뒤 복원) 메시지와 칸 상태로 다시 만든다. */
  function ensureSurface(message) {
    const surface = message?.surface;
    if (!surface || a2ui.has(surface.id)) return;
    a2ui.process(surface.messages);
    if (surface.model) a2ui.process([{ version: A2UI_VERSION, updateDataModel: { surfaceId: surface.id, value: surface.model } }]);
  }

  const AI_FAILURE_STATUSES = new Set(['unavailable', 'failed', 'timeout']);
  function noticeFor(status, feature, data) {
    if (status === 'nothing') {
      // 점검할 순간은 있었는데 고칠 곳을 찾지 못한 경우(considered>0)는 순간이 없는 경우와 가른다.
      if (feature.id === 'tree_review' && Number(data?.considered) > 0) return t('assist.nothing.reviewEmpty');
      // #2983: 정리할 순간은 있었는데(considered>0) 검사 뒤 붙일 태그를 찾지 못한 경우는 순간이 없는 경우와 가른다.
      if (feature.id === 'tree_tidy' && Number(data?.considered) > 0) return t('assist.nothing.tidyEmpty');
      return t('assist.nothing.' + (feature.id === 'intro' ? 'intro' : feature.id === 'tree_review' ? 'review' : feature.id === 'more_videos' ? 'more' : 'tidy'));
    }
    if (AI_FAILURE_STATUSES.has(status)) return t('assist.error.aiUnavailable');
    return t('assist.notice.' + status);
  }

  function suggestions() {
    const ctx = getContext();
    const screen = screenOf(ctx.current);
    return registry.list().map((feature) => ({ feature, availability: feature.available(ctx), relevance: feature.relevance?.(screen) ?? 0 }))
      .sort((a, b) => b.relevance - a.relevance || (a.feature.order ?? 100) - (b.feature.order ?? 100));
  }

  function putCard(pending, featureId, card, partial, doneSec) {
    a2ui.process(card.messages);
    store.update(pending.id, { kind: 'card', featureId, state: 'open', partial, ...(doneSec === undefined ? {} : { doneSec }), payload: card.payload, surface: { id: card.surfaceId, messages: card.messages, model: structuredCloneSafe(a2ui.model(card.surfaceId)) } });
  }

  async function run(featureId, contextOverride = {}, { fromAsk = false } = {}) {
    const feature = registry.get(featureId);
    if (!feature || running) return false;
    const ctx = { ...getContext(), ...(contextOverride || {}) };
    const availability = feature.available(ctx);
    if (!availability.ok) return false;
    dismissTool();
    if (!fromAsk) store.add({ role: 'user', kind: 'text', text: feature.userText() });
    const pending = store.add({ role: 'assistant', kind: 'pending', featureId });
    const finishProgress = startProgress(pending, 'proposal', 'reviewing');
    const controller = new AbortController();
    running = { messageId: pending.id, controller };
    emit();
    const timer = setTimer(() => controller.abort('timeout'), waitMs);
    let outcome;
    try { outcome = await feature.request(ctx, { signal: controller.signal, ...(fetchImpl ? { fetchImpl } : {}) }); }
    catch { outcome = { status: 'failed' }; }
    clearTimer(timer);
    const doneSec = finishProgress();
    running = null;
    const done = { kind: 'text', role: 'assistant', featureId, state: 'notice' };
    if (outcome.status === 'ok' || outcome.status === 'partial') {
      const card = feature.card(outcome, ctx, ++surfaceSerial);
      if (card) {
        putCard(pending, featureId, card, outcome.status === 'partial', doneSec);
        emit();
        return true;
      }
      outcome = feature.id === 'tree_review' || feature.id === 'more_videos'
        ? { status: 'nothing', data: outcome.data }
        : { status: 'unavailable' };
    }
    store.update(pending.id, { ...done, text: noticeFor(outcome.status, feature, outcome.data), ...(AI_FAILURE_STATUSES.has(outcome.status) ? { retryFeature: featureId, retryLabel: 'assist.error.retry' } : {}) });
    if (feature.id === 'more_videos' && outcome.status === 'nothing') {
      const availability = registry.get('find')?.available?.(ctx);
      if (availability?.ok && !availability.hidden) {
        store.add({ role: 'assistant', kind: 'next-action', nextAction: { mode: 'find', scope: 'tree' }, labelKey: 'assist.more.findCta' });
      }
    }
    emit();
    return true;
  }

  async function ask(question, item = null) {
    if (running || !question.trim()) return { status: 'invalid' };
    dismissTool();
    const stamp = generation;
    const ctx = getContext();
    // 순간 수는 화면에서 미리 판정하지 않는다. 서버 거절만 needsMoment 안내로 돌려준다.
    const turn = conversation.start(ctx, item, question);
    const controller = new AbortController();
    const pending = store.add({ role: 'assistant', kind: 'pending', featureId: 'ask', question, steps: [{ key: 'screen' }] });
    // #2977: 중간 이벤트가 없어도 기다린 시간만큼 화면→고르기→도구 확인 줄을 쌓는다(쓰기 줄은 실제 첫 글자 때만).
    const finishProgress = startProgress(pending, 'waiting', '', (current, elapsedSec) => {
      if (!current || current.kind !== 'pending') return null;
      const steps = Array.isArray(current.steps) ? current.steps : [{ key: 'screen' }];
      if (steps.some((step) => step.key === 'write')) return null;
      let next = steps;
      if (elapsedSec >= ASSIST_ASK_CHOOSE_SEC) next = addProgressStep(next, 'model_started');
      if (elapsedSec >= ASSIST_ASK_TOOL_SEC) next = addProgressStep(next, 'tool_selected', {});
      return next.length !== steps.length || next.some((step, index) => step.tool !== steps[index]?.tool) ? next : null;
    });
    running = { messageId: pending.id, controller };
    emit();
    // #2641: delta가 오는 대로 pending 말풍선에 글자를 쌓아 보여 준다. 완성된 글은 아래에서 한 번 더 그린다.
    let streamedText = '';
    const slowTimer = setTimer(() => { store.update(pending.id, { slow: true }); emit(); }, ASSIST_ASK_SLOW_MS);
    const payload = await turn.request(controller.signal);
    const onText = (fragment) => {
      if (turn.changed()) { controller.abort(); return; }
      streamedText = (streamedText + fragment).slice(0, 8000);
      const steps = addProgressStep(store.get(pending.id)?.steps || [{ key: 'screen' }], 'writing');
      store.update(pending.id, { text: streamedText, stage: 'writing', steps });
      emit();
    };
    const onProgress = (stage, meta = {}) => {
      if (turn.changed() || controller.signal.aborted) return;
      const steps = addProgressStep(store.get(pending.id)?.steps || [{ key: 'screen' }], stage, meta);
      store.update(pending.id, { stage, steps });
      emit();
    };
    const outcome = !payload ? { status: 'tooLarge' }
      : turn.changed() || controller.signal.aborted ? { status: 'cancelled' }
      : await streamAiAssist({ ask: true, timeoutMs: null, payload, signal: controller.signal, onText, onProgress }, fetchImpl);
    clearTimer(slowTimer);
    const doneSec = finishProgress();
    let progressSteps = store.get(pending.id)?.steps || [{ key: 'screen' }];
    if (outcome.toolCall?.name) {
      const tool = stepTool(outcome.toolCall.name);
      const at = progressSteps.findIndex((step) => step.key === 'tool');
      if (at >= 0) {
        if (tool && !progressSteps[at].tool) progressSteps = progressSteps.map((step, i) => (i === at ? { ...step, tool } : step));
      } else progressSteps = addProgressStep(progressSteps, 'tool_selected', { tool: outcome.toolCall.name });
    }
    running = null;
    const current = getContext();
    if (turn.changed()) {
      store.remove(pending.id);
      emit();
      return { status: 'cancelled' };
    }
    if (controller.signal.aborted || (outcome.status !== 'ok' && outcome.status !== 'partial')) {
      // #2641: 오류·시간 초과·중지 때는 받은 글자까지 남기고 다시 묻기를 붙인다.
      // #2895: 받은 글자가 없어도 빈 대화로 지우지 않고, 짧은 안내와 다시 하기 단추를 남긴다(사용자가 그만둔 경우는 뺀다).
      const cancelledByUser = controller.signal.aborted && controller.signal.reason === 'cancel';
      if (streamedText.trim()) store.update(pending.id, { kind: 'text', state: 'notice', text: streamedText, retryQuestion: question });
      else if (cancelledByUser) store.remove(pending.id);
      else if (AI_FAILURE_STATUSES.has(outcome.status) || controller.signal.aborted) {
        store.update(pending.id, { kind: 'text', role: 'assistant', state: 'notice', text: t('assist.error.aiUnavailable'), retryQuestion: question, retryLabel: 'assist.error.retry' });
      } else store.remove(pending.id);
      emit();
      return { status: controller.signal.aborted ? 'cancelled' : outcome.status, partial: !!streamedText.trim() };
    }
    // #2709: 첫 글자 뒤 순위를 넘기지 못한 부분 답은 제안·이력을 버리고 받은 글만 남긴다.
    if (outcome.status === 'partial') {
      const partialText = (outcome.text || streamedText || '').trim();
      if (!partialText) {
        store.remove(pending.id);
        emit();
        return { status: 'partial', partial: false, endReason: outcome.endReason || null };
      }
      store.update(pending.id, {
        kind: 'text', state: 'partial', text: partialText, partial: true, doneSec, steps: progressSteps,
        endReason: outcome.endReason || null, timeoutKind: outcome.timeoutKind || null,
        retryQuestion: question, slow: false
      });
      emit();
      return { status: 'partial', partial: true, endReason: outcome.endReason || null };
    }
    store.remove(pending.id);
    const answered = !!outcome.text?.trim();
    // #2989: 자유 입력이 정리·태그 붙이기 뜻이거나 모델이 tree_tidy 도구를 부르면 추천 단추와 같은 정리 카드로 바로 잇는다.
    const tidyFeature = registry?.get?.('tree_tidy');
    const tidyWanted = outcome.status === 'ok' && (outcome.toolCall?.name === 'tree_tidy' || isTidyRequest(question));
    const tidyReady = tidyWanted && !!tidyFeature && tidyFeature.available?.(current)?.ok === true;
    // #2932: 첫 화면 추천 질문은 도구 카드만 띄우지 않고, 먼저 글로 추천을 남긴 뒤 화면이 '순간 추가' 단추를 붙인다.
    // 모델이 도구만 고르고 글을 비우면 문맥의 가수·태그·최근 근거로 화면이 짧은 추천 글을 채운다.
    const recommendationAsk = !tidyReady && isHomeRecommendationQuestion(ctx, question);
    const recommendationToolOnly = recommendationAsk && outcome.status === 'ok' && !answered && !!outcome.toolCall;
    const recommendationReply = recommendationAsk && outcome.status === 'ok' && (answered || recommendationToolOnly);
    const fallbackText = recommendationReply && !answered ? recommendationTextForContext(current) : '';
    // #2862: 글 없이 도구 호출만 온 완료도 확인 카드로 이어 간다(예전에는 '답을 받을 수 없어요'로 끝났다).
    const toolOnly = !answered && outcome.status === 'ok' && !!outcome.toolCall && !recommendationReply && outcome.toolCall.name !== 'tree_tidy';
    if (!answered && !toolOnly && !recommendationReply && !tidyReady) {
      emit();
      return { status: 'unavailable', partial: !!streamedText.trim() };
    }
    store.add({ role: 'user', kind: 'text', text: question, featureId: 'ask' });
    const replyText = answered ? outcome.text : recommendationReply ? fallbackText : toolOnly ? t('assist.tool.offer') : '';
    if (replyText) progressSteps = addProgressStep(progressSteps, 'writing');
    const reply = replyText || !tidyReady
      ? store.add({ role: 'assistant', kind: 'text', text: replyText, featureId: 'ask', doneSec, steps: progressSteps, ...(recommendationReply ? { recommendation: true } : {}) })
      : null;
    if (tidyReady) {
      turn.remember(outcome);
      await run('tree_tidy', {}, { fromAsk: true });
      emit();
      return { status: 'ok', nextAction: null };
    }
    if (recommendationReply) {
      // 추천 질문에는 옛 도구 확인 카드 대신 화면이 '순간 추가' 단추를 직접 붙인다.
    } else if (toolOnly) {
      if (!propose(turn, outcome, stamp, reply.id, true)) store.update(reply.id, { text: t('assist.tool.stale') });
    } else if (outcome.status === 'ok' && !outcome.toolCall && !outcome.invalidTool) {
      // #2862: 답이 단추·도구를 말했는데 호출이 없으면 질문이 가리키는 쓰기 도구 하나를 확인 카드로 띄운다.
      // #2872: 모델이 실행을 tool_call 대신 "열어 드릴까요?" 같은 물음말로 답해도, 사용자가 분명히 실행을
      // 요청했으면 질문 낱말로 고른 도구를 확인 카드로 띄운다(모델 문장 표현에 덜 기댄다).
      // 고를 수 없으면 단추가 없다고 바로 알린다(없는 단추를 있는 척 두지 않는다).
      const claim = claimsTool(outcome.text);
      const asks = typeof outcome.text === 'string' && /(?:[?？]|(?:까요|나요|실래요|할까요)\s*[.!]?)\s*$/.test(outcome.text.normalize('NFKC').trim());
      const call = turn.intent(question);
      // #2912: 첫 화면 답에는 화면이 트리 고르기 단추를 직접 붙이므로, 모델이 그 단추를 말해도 없는 단추 안내를 덧붙이지 않는다.
      const homePick = ['src064-orbit.html', 'home.html'].includes(ctx.current) && Array.isArray(ctx.myTrees) && ctx.myTrees.length > 0;
      const homePickClaim = homePick && /(?:트리|tree)[^.!?\n]{0,24}(?:고르|열|선택|pick|open)/i.test(outcome.text || '');
      // #2961: '트리 만들고 싶어/새 트리'는 모델이 화면에 없다고 답해도 도구 확인 카드를 먼저 띄운다.
      if (call && (claim || asks || call.name === 'create_tree')) {
        if (!propose(turn, { toolCall: call }, stamp, reply.id, true) && claim) {
          store.add({ role: 'assistant', kind: 'text', state: 'notice', text: t('assist.tool.missing'), featureId: 'ask' });
        }
      } else if (claim && !homePickClaim) {
        store.add({ role: 'assistant', kind: 'text', state: 'notice', text: t('assist.tool.missing'), featureId: 'ask' });
      }
    } else if (outcome.status === 'ok') propose(turn, outcome, stamp, reply.id);
    // #2688: 다음 제안은 단추로만 보인다. 자동으로 기능을 부르지 않는다(누를 때만 엔진이 시작한다).
    if (outcome.nextAction) store.add({ role: 'assistant', kind: 'next-action', nextAction: outcome.nextAction });
    turn.remember(recommendationReply && !answered ? { ...outcome, text: replyText } : outcome);
    // 카드의 컴포넌트·동작은 기존 소개글 기능이 만든다. 응답이 임의 동작이나 저장 대상을 지정할 수 없다.
    if (outcome.card?.kind === 'intro' && current.owned && current.writable && current.treeId && current.treeId === ctx.treeId && (!item || (item.type === 'tree' && item.id === current.treeId))) {
      const raw = Array.isArray(outcome.card.proposals) ? outcome.card.proposals : [];
      const proposals = BLURB_ORDER.flatMap((kind) => {
        const match = raw.find((proposal) => proposal?.kind === kind && typeof proposal.text === 'string' && proposal.text.trim());
        return match ? [{ kind, text: match.text.trim().slice(0, TREE_BLURB_LIMITS[BLURB_FIELD[kind]]) }] : [];
      });
      const feature = registry.get('intro');
      const card = feature?.card({ data: { proposals } }, current, ++surfaceSerial);
      if (card) {
        const message = store.add({ role: 'assistant', kind: 'pending' });
        putCard(message, 'intro', card, outcome.status === 'partial', doneSec);
      }
    }
    emit();
    return { status: 'ok', nextAction: outcome.nextAction || null };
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
    if (action.name === 'close') { finish(t('assist.card.closed'), 'closed'); return { ok: true, closed: true }; }
    // #2521 점검 카드 단추: 다른 기능 시작(tree_tidy 길)이나 기존 길(옮기기·정리 판·순간 열기)로 넘긴다.
    if (action.name === 'runFeature') {
      const target = registry.get(String(action.context?.featureId || ''));
      if (!target) return { ok: false };
      const availability = target.available ? await target.available(getContext()) : { ok: true };
      if (!availability.ok) return { ok: false };
      void run(target.id);
      return { ok: true };
    }
    if (['openMoment', 'openMove', 'openCleanup'].includes(action.name)) {
      const momentId = String(action.context?.momentId || '');
      const ctx = getContext();
      const tree = ctx.treeId ? ctx.treeOf?.(ctx.treeId) : null;
      if (!momentId || !tree?.moments?.some((moment) => moment.id === momentId)) return { ok: false };
      if (typeof ctx[action.name] !== 'function') return { ok: false };
      ctx[action.name]({ momentId });
      return { ok: true };
    }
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
    run, ask, cancel, act, suggestions, ensureSurface, dismissTool,
    proposal: () => proposal?.current() ? proposal : null,
    resetConversation() {
      dismissTool();
      conversation.reset();
    },
    isRunning: () => running !== null,
    runningMessageId: () => running?.messageId || null,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
}

function structuredCloneSafe(value) { try { return structuredClone(value); } catch { return undefined; } }
