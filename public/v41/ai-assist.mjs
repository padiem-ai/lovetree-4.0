// #2380: AI 도우미 화면 쪽 한 벌 — 서버 길(/api/ai-assist/ask 등)만 부르고 SSE를 읽는다.
// 글자 조각은 오는 대로 호출자(onText)에 넘긴다. ': ping' 주석 줄은 무시한다.
// 완료 이벤트(status·proposals)가 오면 그 값을 돌려준다. 대화 본문은 서버에 저장하지 않는다(화면 기억만).
import { VIDEO_ID_RE, safeYoutubeThumb } from './youtube-id.mjs';
export const AI_ASSIST_CLIENT_TIMEOUT_MS = 45_000;
const DONE_STATUSES = new Set(['ok', 'partial', 'unavailable', 'limited']);

export async function fetchAiAssistStatus(fetchImpl = (...args) => globalThis.fetch(...args)) {
  try {
    const res = await fetchImpl('/api/ai-assist/status', { headers: { accept: 'application/json' } });
    if (!res?.ok) return { enabled: false, findEnabled: false, reviewEnabled: false };
    const data = await res.json();
    return { enabled: data?.enabled === true, findEnabled: data?.findEnabled === true || data?.find === true, reviewEnabled: data?.reviewEnabled === true,
      ...(data?.screenContextEnabled === true ? { screenContextEnabled: true } : {}),
      ...(data?.enabled === true && data.screenContextEnabled === true && data.toolExecutionEnabled === true ? { toolExecutionEnabled: true } : {}) };
  } catch {
    return { enabled: false, findEnabled: false, reviewEnabled: false };
  }
}

// #2502: 말로 찾기 — 서버 길(/api/ai-assist/find)만 부른다. 서버가 문맥·제외 목록·oEmbed 검사를 맡는다.
function cleanFindItem(raw) {
  const videoId = typeof raw?.videoId === 'string' ? raw.videoId.trim() : '';
  if (!VIDEO_ID_RE.test(videoId)) return null;
  return {
    videoId,
    url: typeof raw?.url === 'string' && raw.url.trim() ? raw.url.trim().slice(0, 2048) : `https://www.youtube.com/watch?v=${videoId}`,
    title: typeof raw?.title === 'string' ? raw.title.trim().slice(0, 200) : '',
    channel: typeof raw?.channel === 'string' ? raw.channel.trim().slice(0, 120) : '',
    thumbnail: safeYoutubeThumb(raw?.thumbnail),
    why: typeof raw?.why === 'string' ? raw.why.trim().slice(0, 80) : '',
    // #2957: 결과 카드의 짧은 표시(무대·직캠·쇼츠·클립)와 길이 — 서버가 판단한 값을 그대로 싣는다.
    durationSeconds: Number.isSafeInteger(raw?.durationSeconds) && raw.durationSeconds >= 0 ? raw.durationSeconds : null,
    kind: FIND_RESULT_KINDS.includes(raw?.kind) ? raw.kind : ''
  };
}

// #2957: 말로 찾기 결과 카드 이름표 — 화면(도우미 판·쉬운 추가)이 같은 i18n 이름을 쓴다. 같은 뜻은 같은 이름 하나만 둔다.
export const FIND_RESULT_KINDS = Object.freeze(['shorts', 'stage', 'fancam', 'clip']);
export const FIND_RESULT_KIND_KEYS = Object.freeze({
  shorts: 'assist.find.kindShorts',
  stage: 'assist.find.kindStage',
  fancam: 'assist.find.kindFancam',
  clip: 'assist.find.kindClip'
});
export function findResultKindLabel(item, t) {
  const key = FIND_RESULT_KIND_KEYS[String(item?.kind || '')] || '';
  if (!key || typeof t !== 'function') return '';
  const text = t(key);
  return text && text !== key ? text : '';
}
export function findResultDuration(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) return '';
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
/** 결과 카드 아래 줄: [무대·직캠·쇼츠·클립] · 길이 · 채널 (없는 것은 빼고 ' · '로 잇는다). */
export function findResultSubText(item, t) {
  const channel = item?.channel || item?.channelTitle || '';
  return [findResultKindLabel(item, t), findResultDuration(item?.durationSeconds), channel].filter(Boolean).join(' · ');
}

// #2685: 서버 find 예산(30초)+결과 확인 여유. 기한을 넘기면 timeout 안내로 끝낸다(무한 대기·빈칸 방지).
export const FIND_CLIENT_TIMEOUT_MS = 75_000;
// #2903: 말로 찾기가 10초를 넘기면 화면이 중간 안내를 바꿀 수 있게 onSlow를 한 번 부른다.
export const FIND_SLOW_NOTICE_MS = 10_000;
export async function findVideosBySpeech(payload = {}, { fetchImpl = (...args) => globalThis.fetch(...args), signal = null, timeoutMs = FIND_CLIENT_TIMEOUT_MS, onSlow = null, slowAfterMs = FIND_SLOW_NOTICE_MS } = {}) {
  // #2368 2단계: 이 순간의 영상과 1단계 카드처럼 '빼 줘' 영상 id는 서버가 받는 이름 그대로 exclude_video_ids로 보낸다.
  const exclude = [...new Set((Array.isArray(payload.exclude_video_ids) ? payload.exclude_video_ids : [])
    .filter(id => typeof id === 'string' && VIDEO_ID_RE.test(id)))].slice(0, 50);
  const body = {
    query: typeof payload.query === 'string' ? payload.query.slice(0, 300) : '',
    locale: ['en', 'ja', 'es', 'pt', 'th'].includes(payload.locale) ? payload.locale : 'ko',
    ...(payload.tree_id ? { tree_id: String(payload.tree_id) } : {}),
    ...(payload.moment_id ? { moment_id: String(payload.moment_id) } : {}),
    ...(exclude.length ? { exclude_video_ids: exclude } : {})
  };
  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener?.('abort', abortFromCaller, { once: true });
  }
  const timer = Number.isFinite(timeoutMs) && timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : null;
  // #2903: 응답을 기다리는 동안 10초가 지나면 한 번만 알린다(화면은 '찾는 중…' → 조금 더 걸린다는 안내).
  let slowNotified = false;
  const slowTimer = typeof onSlow === 'function' && Number.isFinite(slowAfterMs) && slowAfterMs > 0
    ? setTimeout(() => { if (!slowNotified) { slowNotified = true; try { onSlow(); } catch { /* 안내 실패가 찾기를 막지 않는다 */ } } }, slowAfterMs)
    : null;
  let res;
  try {
    res = await fetchImpl('/api/ai-assist/find', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch {
    return { ok: false, reason: timedOut ? 'timeout' : signal?.aborted || controller.signal.aborted ? 'cancelled' : 'unavailable', items: [] };
  } finally {
    if (timer) clearTimeout(timer);
    if (slowTimer) clearTimeout(slowTimer);
    signal?.removeEventListener?.('abort', abortFromCaller);
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (res.status === 401) return { ok: false, reason: 'login', items: [] };
  const code = data?.error?.code;
  if (code === 'find_invalid_request') return { ok: false, reason: 'invalid', items: [] };
  if (res.status === 429) return { ok: false, reason: 'limit', items: [] };
  if (res.status === 504) return { ok: false, reason: 'timeout', items: [] };
  if (!res.ok) return { ok: false, reason: 'unavailable', items: [] };
  // #2936: 가수·곡 단서가 없거나 결과가 요청 낱말과 거의 안 맞으면 결과 대신 더 자세히 묻는 안내를 돌려준다.
  if (data?.clarify === true || data?.status === 'clarify') {
    return { ok: true, reason: '', clarify: true, example: typeof data?.example === 'string' ? data.example.trim().slice(0, 80) : '', items: [], partial: false, dropped: 0 };
  }
  const seen = new Set();
  const items = (Array.isArray(data?.items) ? data.items : [])
    .map(cleanFindItem)
    .filter(Boolean)
    .filter((item) => {
      if (seen.has(item.videoId)) return false;
      seen.add(item.videoId);
      return true;
    })
    .slice(0, 8);
  return { ok: true, reason: '', items, partial: data?.partial === true, dropped: Number.isSafeInteger(data?.dropped) ? data.dropped : 0 };
}

function sanitizeProposals(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
  const tags = (Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === 'string').map((t) => t.trim().slice(0, 24)).filter(Boolean) : []).slice(0, 20);
  const memo = typeof raw.memo === 'string' ? raw.memo.slice(0, 500) : '';
  const treeId = typeof raw.tree_id === 'string' ? raw.tree_id.trim().slice(0, 128) : '';
  const proposals = {
    ...(title ? { title } : {}),
    ...(tags.length ? { tags } : {}),
    ...(memo ? { memo } : {}),
    ...(treeId ? { tree_id: treeId } : {})
  };
  return Object.keys(proposals).length ? proposals : null;
}

function fragmentText(eventName, data) {
  if (eventName === 'error') return '';
  try {
    const json = JSON.parse(data);
    const content = json?.choices?.[0]?.delta?.content;
    if (typeof content === 'string') return content;
    if (typeof json?.text === 'string') return json.text;
    if (typeof json?.content === 'string') return json.content;
    // #2380: Chat 창구는 event delta에 {delta:"…"} 조각을 보낸다 — 기존 형식과 함께 읽는다.
    if (typeof json?.delta === 'string') return json.delta;
    return '';
  } catch {
    return eventName === 'done' || eventName === 'complete' ? '' : data;
  }
}

// #2688: ask 완료 이벤트의 next_action은 러브트리가 아는 mode·scope만 받는다(모르는 값은 버린다).
const NEXT_ACTION_MODES = new Set(['tree_tidy', 'tree_review', 'find']);
const NEXT_ACTION_SCOPES = new Set(['tree', 'collected']);
export function sanitizeNextAction(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!NEXT_ACTION_MODES.has(raw.mode) || !NEXT_ACTION_SCOPES.has(raw.scope)) return null;
  return { mode: raw.mode, scope: raw.scope };
}

// #2709: B14가 실제로 도달한 단계만 판의 진행 줄에 넘긴다. 모르는 단계·깨진 알림은 버린다.
// #2961: 일반 창구 중간 이벤트의 도구 이름(tool)도 함께 넘겨 '<도구> 확인 중' 줄에 쓴다.
const PROGRESS_STAGES = new Set(['accepted', 'model_started', 'rank_fallback', 'tool_selected', 'writing']);
const END_REASON_RE = /^[a-z0-9_-]{1,64}$/i;
function cleanReason(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return END_REASON_RE.test(text) ? text : null;
}
function reasonFields(json) {
  const endReason = cleanReason(json?.end_reason);
  const timeoutKind = cleanReason(json?.timeout_kind);
  return {
    ...(endReason ? { endReason } : {}),
    ...(timeoutKind ? { timeoutKind } : {})
  };
}

function toolResult(json) {
  const call = json.tool_call;
  const supported = json.tools_supported === true ? true : json.tools_supported === false ? false : null;
  const available = json.status === 'ok' && json.profile_version === 'lovetree.assist.v1' &&
    json.tools_supported === true && !Object.hasOwn(json, 'tool_calls');
  const single = call && typeof call === 'object' && !Array.isArray(call);
  return { toolCall: available && single ? call : null, nextAction: null,
    toolsSupported: supported,
    invalidTool: call != null && (!available || !single) };
}

function donePayloadOf(eventName, data, ask, tools) {
  if (eventName === 'error') return { status: 'unavailable' };
  try {
    const json = JSON.parse(data);
    if (!json || typeof json !== 'object') return null;
    const status = DONE_STATUSES.has(json.status) ? json.status : null;
    const named = ['done', 'complete', 'completed', 'final', 'result'].includes(eventName);
    if (!status && !named) return null;
    const finalStatus = status || 'ok';
    if (tools && (Object.hasOwn(json, 'tool_call') || Object.hasOwn(json, 'tool_calls'))) {
      const result = toolResult(json);
      if (eventName !== 'complete') result.toolCall = null;
      return { status: finalStatus, ...result, ...reasonFields(json) };
    }
    return ask
      ? {
          status: finalStatus,
          card: json.card,
          nextAction: finalStatus === 'ok' ? sanitizeNextAction(json.next_action) : null,
          ...reasonFields(json)
        }
      : { status: finalStatus, proposals: sanitizeProposals(json.proposals) };
  } catch {
    return null;
  }
}

export async function streamAiAssist({ payload, signal: callerSignal = null, onText = null, onProgress = null, timeoutMs = AI_ASSIST_CLIENT_TIMEOUT_MS, ask = false }, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  let cancelled = false;
  const forwardAbort = () => { cancelled = true; controller?.abort(); };
  if (callerSignal) {
    if (callerSignal.aborted) forwardAbort();
    else callerSignal.addEventListener?.('abort', forwardAbort, { once: true });
  }
  const timer = controller && timeoutMs !== null ? setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(1, timeoutMs)) : null;
  let text = '';
  let done = null;
  try {
    // #2880: 옛 상담 길(/api/ai-assist)은 걷어 냈다 — 도우미 서버 길은 대화(/api/ai-assist/ask) 하나뿐이다.
    const res = await fetchImpl('/api/ai-assist/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : (callerSignal ? { signal: callerSignal } : {}))
    });
    if (res?.status === 400 || res?.status === 502) {
      const code = (await res.json?.().catch(() => null))?.error?.code;
      if (code === 'assist_bad_request') return { status: 'badRequest', text: '' };
      if (ask && code === 'assist_needs_moment') return { status: 'needsMoment', text: '' };
      if (ask && code === 'ask_too_large') return { status: 'tooLarge', text: '' };
    }
    if (ask && res?.status === 401) return { status: 'login', text: '' };
    if (ask && res?.status === 429) {
      const code = (await res.json().catch(() => null))?.error?.code;
      return { status: code === 'rate_limited' ? 'failed' : 'limited', text: '' };
    }
    if (ask && res?.status === 504) return { status: 'timeout', text: '' };
    if (res?.status === 503) {
      let off = false;
      try { const data = await res.json(); off = data?.error?.code === 'assist_off'; } catch { /* 무시 */ }
      if (off) return { status: 'off', proposals: null, text: '' };
    }
    if (!res?.ok || !res.body) return { status: timedOut ? 'timeout' : 'unavailable', proposals: null, text: '' };
    const tools = ask && payload.tool_names?.length && res.headers?.get?.('x-lt-assist-tools') === '1';
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let lastProgress = '';
    const handleBlock = (block, terminated = true) => {
      let eventName = '';
      const dataLines = [];
      for (const line of block.split('\n')) {
        if (line.startsWith(':')) continue; // ': ping' 주석 줄 무시
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
      }
      const data = dataLines.join('\n');
      if (ask && done) {
        const proof = block.match(/^event: history_proof\ndata: ([a-f0-9]{64})$/);
        if (proof) done.historyProof = proof[1];
        else if (tools && (/^event: *(?:complete|done|final|result|completed|error)\s*$/m.test(block) ||
            (data && donePayloadOf(eventName, data, ask, tools)))) {
          done = { status: done.status, toolCall: null, nextAction: null, invalidTool: true, toolsSupported: done.toolsSupported ?? null };
        }
        return;
      }
      if (!dataLines.length || data === '[DONE]') return;
      if (ask && eventName === 'progress') {
        if (text) return;
        try {
          const json = JSON.parse(data);
          const stage = json?.stage;
          if (PROGRESS_STAGES.has(stage) && stage !== lastProgress) {
            lastProgress = stage;
            const tool = typeof json?.tool === 'string' ? json.tool : (typeof json?.tool_name === 'string' ? json.tool_name : (typeof json?.name === 'string' ? json.name : ''));
            onProgress?.(stage, tool ? { tool } : {});
          }
        } catch { /* 깨진 알림은 무시 */ }
        return;
      }
      const payloadDone = donePayloadOf(eventName, data, ask, tools);
      if (!terminated && payloadDone?.toolCall) return;
      if (payloadDone && !done) { done = payloadDone; return; }
      const fragment = fragmentText(eventName, data);
      if (fragment) { text = ask ? (text + fragment).slice(0, 8000) : text + fragment; onText?.(fragment); }
    };
    for (;;) {
      const { done: streamDone, value } = await reader.read();
      if (streamDone) break;
      buffer += decoder.decode(value, { stream: true });
      let at;
      while ((at = buffer.indexOf('\n\n')) >= 0) {
        handleBlock(buffer.slice(0, at));
        buffer = buffer.slice(at + 2);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleBlock(buffer, false);
    if (ask) return cancelled ? { status: 'cancelled', text: '' } : { ...done, status: done?.status || 'unavailable', text };
    if (done) return { status: done.status, proposals: done.proposals, text };
    return { status: timedOut ? 'timeout' : (text ? 'ok' : 'unavailable'), proposals: null, text };
  } catch {
    if (cancelled) return { status: 'cancelled', proposals: null, text };
    return { status: timedOut ? 'timeout' : 'unavailable', proposals: null, text };
  } finally {
    if (timer) clearTimeout(timer);
    if (callerSignal) callerSignal.removeEventListener?.('abort', forwardAbort);
  }
}
