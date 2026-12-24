import { createHmac } from 'node:crypto';
import { prepareScreenAsk } from './assist-screen-context.js';
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { subjectHash } from './account-service.js';
import { B14_USER_TIER_FIELD, createUserTierSupport, rejectsUserTier } from './b14-user-tier.js';
import { rateRequest, REQUEST_RATE_LIMITS, retryAfterHeaders } from './rate-limit.js';
import { genericAssistEndpoint } from './ai-assist-json-generic.js';
import { logGenericFailure } from './generic-endpoint.js';
import { buildGenericAskBody, envelopeToGenericSse, genericAskStream, ASK_ENVELOPE_MAX_BYTES } from './ai-assist-ask-generic.js';

// #2380 1단계: 도우미 대화(ask) — 브라우저 → 러브트리 API 서버 → 일반 창구(POST /v1/tasks/generic, SSE 스트림).
// 브라우저가 창구를 직접 부르지 않는다. 주소와 키는 환경값 이름으로만 읽고 값은 다루지 않는다.
// 응답은 SSE 본문 스트림을 그대로 흘려보낸다(다 모아서 넘기지 않는다). 대화 본문은 서버에 저장하지 않고 로그에도 남기지 않는다.
// #2880: 옛 B14 도우미 창구(lovetree_assistant) 길과 되돌림은 걷어 냈다 — 창구가 실패하면 화면의 실패 안내로 끝난다.
export const ASSIST_ASK_PATH = '/api/ai-assist/ask';
export const ASSIST_STATUS_PATH = '/api/ai-assist/status';
export const ASSIST_ASK_TIMEOUT_MS = 62_000;
export const ASSIST_PANEL_RATE_PER_MINUTE = 10;
export const assistPanelRateKey = (productId, subjectId) => [productId, 'assist-json', subjectId].join('\0');
const STREAM_HEADERS = Object.freeze({
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-cache, no-transform',
  'x-accel-buffering': 'no',
  'x-content-type-options': 'nosniff'
});

function cleanText(value, max) {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return text ? text.slice(0, max) : '';
}

// #2380: 유튜브로 채널을 채우지 못한 사유는 짧은 코드만 남긴다(키·본문은 싣지 않는다).
const BAD_FIELDS = [
  /^(?:mode|profile|user_hash|user_tier|locale|question|item(?:\.(?:type|id|title|text))?)$/,
  /^(?:history|messages)(?:\[\d{1,2}\](?:\.(?:role|content))?)?$/,
  /^screen_context(?:\.(?:screen|view|total|totalScope|truncated|selected_id|entryCount|treeCount|momentCount|publicTreeCount|filters(?:\[\d{1,2}\])?))?$/,
  /^screen_context\.totals(?:\.(?:treeCount|momentCount|publicTreeCount))?$/,
  /^screen_context\.recommendation(?:\.(?:artists|tags|recent)(?:\[\d{1,2}\])?)?$/,
  /^screen_context\.items(?:\[\d{1,2}\](?:\.(?:type|id|title|count|public|tags(?:\[\d{1,2}\])?))?)?$/
];
const BAD_REASONS = new Set(['invalid_type', 'invalid_value', 'missing', 'private_field', 'too_long', 'too_many', 'unknown_field']);
function logBadRequest(raw, log) {
  try {
    const parsed = JSON.parse(raw);
    const details = parsed?.error?.details ?? parsed?.details;
    if (!Array.isArray(details)) return;
    for (const entry of details.slice(0, 10)) {
      const field = entry?.field, reason = entry?.reason;
      if (typeof field === 'string' && BAD_FIELDS.some(pattern => pattern.test(field)) && BAD_REASONS.has(reason)) log({ field, reason });
    }
  } catch { /* 본문 해석·기록 실패가 거절 사유를 바꾸지 않는다. */ }
}

// #3184: 내 취향 카드 — 회원이 AI 창에서 켰을 때만 화면이 보낸다. 고른 이름과 말투뿐이고, 그 밖의 칸은 버린다.
const TASTE_TONES = new Set(['chat', 'sweet', 'chic']);
function cleanTaste(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const names = value => [...new Set((Array.isArray(value) ? value : []).map(name => cleanText(name, 40)).filter(Boolean))].slice(0, 8);
  const taste = {};
  for (const key of ['people', 'fields', 'feels']) { const list = names(raw[key]); if (list.length) taste[key] = list; }
  if (TASTE_TONES.has(raw.tone)) taste.tone = raw.tone;
  return Object.keys(taste).length ? taste : null;
}

// #2807: 운영 B14가 아직 모르는 새 화면 이름을 400으로 거절하면, 공개 계약에 있는 일반 화면 이름으로 바꿔 한 번만 다시 보낸다.
function buildAskPayload(body, subjectId, userHashSecret, withScreen) {
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 500) throw new ApiError(400, 'invalid_question', '질문을 500자 이내로 써 주세요.');
  // 대상이 없으면 item을 만들지 않고, 명시한 옛 대상은 기존 기본값을 유지한다.
  const item = withScreen || body?.item == null ? undefined : {
    type: cleanText(body.item?.type, 32) || 'screen',
    id: cleanText(body.item?.id, 128) || 'assistant',
    title: cleanText(body.item?.title, 200) || 'LoveTree',
    text: typeof body.item?.text === 'string' ? body.item.text.slice(0, 2000) : ''
  };
  const history = (Array.isArray(body.history) ? body.history.slice(-10) : [])
    .filter((turn) => (turn?.role === 'user' || turn?.role === 'assistant') && typeof turn.content === 'string' && turn.content.trim())
    .map(({ role, content }) => ({ role, content: content.slice(0, 1000) }));
  // #2709: ask 답 언어는 클라이언트가 보낸 화면 언어(ko|en)만 싣는다. 없거나 다른 값이면 보내지 않는다.
  const locale = assistAskLocale(body?.locale);
  const taste = cleanTaste(body?.taste);
  return {
    mode: 'ask',
    user_hash: assistUserHash(subjectId, userHashSecret),
    ...(item ? { item } : {}),
    ...(locale ? { locale } : {}),
    ...(taste ? { taste } : {}),
    question,
    history
  };
}

export function assistUserHash(subjectId, secret = '') {
  const id = String(subjectId ?? '');
  const key = typeof secret === 'string' ? secret : '';
  return key ? createHmac('sha256', key).update(id, 'utf8').digest('hex') : subjectHash(id);
}

function readBody(request) {
  const raw = typeof request?.body === 'string' ? request.body : '';
  try { return JSON.parse(raw || '{}'); } catch { throw new ApiError(400, 'invalid_body', '요청 형식을 확인해 주세요.'); }
}

export function assistAskLocale(raw) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return value === 'ko' || value === 'en' || value === 'ja' || value === 'es' || value === 'pt' || value === 'th' ? value : '';
}

async function readLimitedText(body, maxBytes) {
  const reader = body?.getReader ? body.getReader() : null;
  if (!reader) throw new Error('no body');
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value?.byteLength ?? 0;
    if (size > maxBytes) { reader.cancel().catch(() => {}); throw new Error('too large'); }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export function createAiAssistHandler({
  authenticate,
  productId,
  enabled = false,
  // #2502: 말로 찾기 스위치(LT_ASSIST_FIND_ENABLED) — 상태 읽기에만 실린다. 기본 꺼짐.
  findEnabled = false,
  // #2521 2단계 A: 분류 점검 스위치(LT_ASSIST_REVIEW_ENABLED) — 상태 읽기에만 실린다. 기본 꺼짐.
  reviewEnabled = false,
  screenContextEnabled = false,
  toolExecutionEnabled = false,
  readPublicTree = null,
  log = record => console.warn('[lovetree-assist]', JSON.stringify(record)),
  askTimeoutMs = ASSIST_ASK_TIMEOUT_MS,
  fetchImpl = (...args) => fetch(...args),
  loadTrees = null,
  userHashSecret = '',
  // #2407 3단계: 호출 결과 개수만 넘긴다(대화 본문·user_hash는 넘기지 않는다). 실패해도 흐름을 막지 않는다.
  onUsage = null,
  rateLimiter = null,
  unlimited = null,
  // #2861: 도우미 대화(ask)는 일반 창구 스트리밍으로 보낸다 — 지시문·화면 문맥·도구 선언은 이 서버가 만들고 모델 호출만 맡긴다.
  // #2880: 옛 B14 도우미 길(lovetree_assistant, askLegacy·ASSIST_PATH)과 스위치(LT_ASSIST_ASK_GENERIC_ENABLED)는 걷어 냈다.
  askGenericUrl = '',
  askGenericKey = '',
  askGenericReasoningEffort = '',
  askGenericFirstContentMs = '',
  askGenericTierSupport = createUserTierSupport()
} = {}) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  const emitUsage = (metric) => { try { onUsage?.(metric); } catch { /* 무시 */ } };
  // #2861: 일반 창구 주소는 https 또는 내부 루프백 http만 받는다(generic-endpoint.js 규칙). 키가 없으면 켜지 않는다.
  const askGenericEndpoint = askGenericKey ? genericAssistEndpoint(askGenericUrl) : null;
  const assistReady = enabled === true && Boolean(askGenericEndpoint);
  const isEnabled = () => assistReady;
  const statusBody = Object.freeze({
    ok: true,
    enabled: isEnabled(),
    findEnabled: findEnabled === true && assistReady,
    reviewEnabled: reviewEnabled === true && assistReady,
    ...(screenContextEnabled === true && isEnabled() ? { screenContextEnabled: true } : {}),
    ...(screenContextEnabled === true && toolExecutionEnabled === true && isEnabled() ? { toolExecutionEnabled: true } : {})
  });
  const statusResponse = Object.freeze({ status: 200, body: statusBody, headers });
  const assistOff = () => ({
    status: 503,
    body: { error: { code: 'assist_off', message: 'AI에게 묻기는 지금 켜져 있지 않아요.' } },
    headers
  });

  // #2861: 준비된 질문(payload)을 일반 창구 스트리밍으로 보내고, 화면이 받던 SSE 모양으로 바꿔 흘려보낸다.
  async function askThroughGeneric({ payload, userTier, withScreen, addProof }) {
    const { [B14_USER_TIER_FIELD]: ignoredTier, ...plain } = payload;
    const withTier = Boolean(userTier) && askGenericTierSupport.shouldSend();
    const options = { reasoningEffort: askGenericReasoningEffort, firstContentMs: askGenericFirstContentMs };
    let outgoing = buildGenericAskBody(withTier ? { ...plain, [B14_USER_TIER_FIELD]: userTier } : plain, options);
    const controller = new AbortController();
    const started = Date.now();
    const timer = setTimeout(() => { try { controller.abort(); } catch { /* 무시 */ } }, Math.max(1, askTimeoutMs));
    timer.unref?.();
    const fail = (status, code, message, reason = 'unavailable') => {
      clearTimeout(timer);
      // #2880: 옛 길 되돌림이 없어졌으니 일반 창구 실패만 한 줄로 남긴다.
      if (reason !== 'http_400') logGenericFailure({ feature: 'assist_ask', reason });
      return { response: { status, body: { error: { code, ...(message ? { message } : {}) } }, headers }, failure: { reason } };
    };
    const badRequest = (raw) => {
      logBadRequest(raw, log);
      return fail(400, 'assist_bad_request', '질문을 보낼 수 없었어요. 화면을 다시 열고 물어봐 주세요.', 'http_400');
    };
    const post = (body) => fetchImpl(askGenericEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        'x-padiem-app-id': 'lovetree',
        'x-padiem-app-key': String(askGenericKey)
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: 'error'
    });
    let upstream;
    try {
      upstream = await post(outgoing);
      if (upstream?.status === 400) {
        const rejected = await upstream.text().catch(() => '');
        // 아직 등급(user_tier)을 모르는 창구면 한 번만 빼고 다시 보낸다.
        if (!(withTier && rejectsUserTier(400, rejected))) return badRequest(rejected);
        askGenericTierSupport.markUnsupported();
        const { [B14_USER_TIER_FIELD]: dropped, ...rest } = outgoing;
        outgoing = rest;
        upstream = await post(outgoing);
        if (upstream?.status === 400) return badRequest(await upstream.text().catch(() => ''));
      }
      if (withTier && upstream?.ok && Object.hasOwn(outgoing, B14_USER_TIER_FIELD)) askGenericTierSupport.markSupported();
    } catch {
      if (controller.signal.aborted) return fail(504, 'assist_timeout', undefined, 'timeout');
      return fail(502, 'assist_unreachable', '지금은 답할 수 없어요.', 'unreachable');
    }
    if (!upstream?.ok || !upstream.body) {
      try { await upstream?.body?.cancel?.(); } catch { /* 무시 */ }
      if (upstream?.status === 429) {
        clearTimeout(timer);
        return { response: { status: 429, body: { error: { code: 'assist_limited' } }, headers } };
      }
      const status = Number(upstream?.status);
      const reason = Number.isInteger(status) && status >= 400 ? `http_${status}` : (!upstream?.body ? 'invalid_response' : 'unreachable');
      return fail(502, 'assist_unreachable', '지금은 답할 수 없어요.', reason);
    }
    let source = upstream.body;
    const type = String(upstream.headers?.get?.('content-type') ?? '');
    if (!/text\/event-stream/i.test(type)) {
      // 첫 글자 전에 끝난 답은 JSON 봉투로 온다(한도 limited, 또는 짧은 ok 답). 그 밖은 창구 실패로 본다.
      let envelope = null;
      try { envelope = JSON.parse(await readLimitedText(upstream.body, ASK_ENVELOPE_MAX_BYTES)); } catch { envelope = null; }
      source = envelopeToGenericSse(envelope);
      if (!source) {
        const reason = envelope?.status === 'unavailable' || envelope?.status === 'error'
          ? 'upstream_unavailable'
          : controller.signal.aborted ? 'timeout' : 'invalid_response';
        return fail(502, 'assist_unreachable', '지금은 답할 수 없어요.', reason);
      }
    }
    // #2977: 첫 글자 전 진행 이벤트(start·first_content·tool_call…)도 그대로 흘려보낸다(genericAskStream 이 진행 단계로 바꾼다).
    // #2880: 옛 길 되돌림이 없어졌으므로 첫 글자·완료를 기다리지 않고 받는 즉시 넘긴다(끊기면 받은 데까지 partial·없으면 unavailable).
    emitUsage('ai_assist');
    const stream = genericAskStream(source, {
      tools: Array.isArray(payload.tools) && payload.tools.length > 0,
      profile: Boolean(payload.profile),
      progress: withScreen,
      signal: controller,
      timeoutMs: askTimeoutMs - (Date.now() - started),
      started
    });
    clearTimeout(timer);
    const streamHeaders = { ...headers, ...STREAM_HEADERS };
    if (payload.tools) streamHeaders['x-lt-assist-tools'] = '1';
    return { response: { status: 200, headers: streamHeaders, stream: addProof ? addProof(stream) : stream } };
  }

  return async function request(req) {
    try {
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      const path = String(req?.path ?? '');
      if (path === ASSIST_STATUS_PATH) {
        if ((req?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
        await rateRequest(rateLimiter, { productId, scope: 'ai-assist-status', subjectId: principal.subjectId, ...REQUEST_RATE_LIMITS.aiAssistStatus });
        return statusResponse;
      }
      if (path !== ASSIST_ASK_PATH) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!isEnabled()) { emitUsage('ai_assist_unavailable'); return assistOff(); }
      const body = readBody(req);
      const withScreen = screenContextEnabled === true;
      const payload = buildAskPayload(body, principal.subjectId, userHashSecret, withScreen);
      // 질문은 본문 검사(400)를 먼저 지나간 뒤에 센다(기존 동작).
      await rateLimiter?.rate(assistPanelRateKey(productId, principal.subjectId), ASSIST_PANEL_RATE_PER_MINUTE);
      // item이 없는 질문도 같은 인증과 요청 검증을 거쳐 전송한다.
      // #2528: 창구에 보내는 등급은 서버 판정 하나에서 온다. 읽지 못하면 free로 닫는다.
      let userTier = null;
      if (unlimited) {
        try { userTier = await unlimited.userTier(principal.subjectId); } catch { userTier = 'free'; }
      }
      const ownTreeLoader = typeof loadTrees === 'function'
        ? () => loadTrees({ productId, subjectId: principal.subjectId }) : null;
      const addProof = withScreen
        ? await prepareScreenAsk(payload, body, principal.subjectId, readPublicTree, userHashSecret, toolExecutionEnabled === true, ownTreeLoader)
        : null;
      // #2880: 일반 창구 하나뿐이다 — 창구가 실패하면 지금 화면의 실패 안내(assist_unreachable·assist_timeout)로 끝난다.
      const settled = await askThroughGeneric({ payload, userTier, withScreen, addProof });
      if (settled?.failure) emitUsage('ai_assist_failed');
      return settled.response;
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(headers, error) };
      logServerError(error, 'lovetree-assist');
      return { status: 502, body: { error: { code: 'assist_unreachable', message: '지금은 답할 수 없어요.' } }, headers };
    }
  };
}
