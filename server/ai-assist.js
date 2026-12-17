import { createHmac } from 'node:crypto';
import { prepareScreenAsk } from './assist-screen-context.js';
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { subjectHash } from './account-service.js';
import { B14_USER_TIER_FIELD, createUserTierSupport, rejectsUserTier } from './b14-user-tier.js';
import { retryAfterHeaders } from './rate-limit.js';

// #2380 1단계: 담을 때 상담 — 브라우저 → 러브트리 API 서버 → 공용 AI 창구(lovetree_assistant).
// 브라우저가 창구를 직접 부르지 않는다. 주소와 키는 환경값 이름으로만 읽고 값은 다루지 않는다.
// 응답은 SSE 본문 스트림을 그대로 흘려보낸다(다 모아서 넘기지 않는다). 대화 본문은 서버에 저장하지 않고 로그에도 남기지 않는다.
export const ASSIST_TIMEOUT_MS = 45_000;
export const ASSIST_MAX_MESSAGES = 8;
export const ASSIST_MESSAGE_MAX_CHARS = 2_000;
export const ASSIST_MAX_TREES = 20;
export const ASSIST_TREE_TAGS = 5;
export const ASSIST_PATH = '/api/ai-assist';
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
function assistYoutubeReason(error) {
  const raw = String(error?.details?.reason ?? error?.code ?? error?.name ?? '');
  return /^[a-z0-9_-]{1,32}$/.test(raw) ? raw : 'unknown';
}

// 시작·끝 칸("1:30" 같은 표기)과 초(숫자)를 모두 초 단위 숫자로 바꾼다. 못 읽으면 null이다.
export function assistSegmentSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.floor(value);
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.floor(Number(text));
  const parts = text.split(':');
  if (parts.length > 3 || parts.some((part) => !/^\d{1,2}$/.test(part))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

// Chat 계약(#2380 후속): messages 항목은 role·content만 쓴다 — 빈 글은 빼고 2000자로 자른다.
function assistMessages(raw) {
  const turns = (Array.isArray(raw) ? raw : [])
    .filter((turn) => turn && typeof turn === 'object' && (turn.role === 'user' || turn.role === 'assistant'))
    .map((turn) => ({ role: turn.role, content: String(turn.content ?? turn.text ?? '').slice(0, ASSIST_MESSAGE_MAX_CHARS) }))
    .filter((turn) => turn.content.trim());
  return turns.slice(-ASSIST_MAX_MESSAGES);
}

// 거절된 JSON에는 사용자 입력이 있을 수 있다. 경로와 사유도 계약에서 아는 이름만 기록한다.
const BAD_FIELDS = [
  /^(?:mode|profile|user_hash|user_tier|locale|question|item(?:\.(?:type|id|title|text))?)$/,
  /^(?:history|messages)(?:\[\d{1,2}\](?:\.(?:role|content))?)?$/,
  /^screen_context(?:\.(?:screen|view|total|truncated|selected_id|filters(?:\[\d{1,2}\])?))?$/,
  /^screen_context\.items(?:\[\d{1,2}\](?:\.(?:type|id|title|count|tags(?:\[\d{1,2}\])?))?)?$/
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

// #2807: 운영 B14가 아직 모르는 새 화면 이름을 400으로 거절하면, 공개 계약에 있는 일반 화면 이름으로 바꿔 한 번만 다시 보낸다.
export const ASSIST_FALLBACK_SCREEN = 'moment';
export function rejectsScreenName(status, raw) {
  if (status !== 400) return false;
  try {
    const details = JSON.parse(raw)?.error?.details;
    return Array.isArray(details) && details.some((entry) =>
      entry?.field === 'screen_context.screen' && (entry?.reason === 'invalid_value' || entry?.reason === 'unknown_field'));
  } catch { return false; }
}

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
  return {
    mode: 'ask',
    user_hash: assistUserHash(subjectId, userHashSecret),
    ...(item ? { item } : {}),
    ...(locale ? { locale } : {}),
    question,
    history
  };
}

const ASSIST_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;

/** user_hash: 서버 비밀값 HMAC-SHA256 16진수(없으면 기존 subjectHash). 원본 id는 보내지 않는다. */
export function assistUserHash(subjectId, secret = '') {
  const id = String(subjectId ?? '');
  const key = typeof secret === 'string' ? secret : '';
  return key ? createHmac('sha256', key).update(id, 'utf8').digest('hex') : subjectHash(id);
}

function assistTags(raw, max) {
  const seen = new Set();
  const out = [];
  for (const tag of Array.isArray(raw) ? raw : []) {
    if (typeof tag !== 'string') continue;
    const value = tag.trim().slice(0, 100);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

/** 내 트리 요약 최대 20개 — 이름·자주 쓴 태그 상위 5개·순간 수. 다른 사람 자료는 오지 않는다(서버가 본인 문서에서 만든다). */
export function assistTreeSummaries(trees) {
  const list = Array.isArray(trees) ? trees : [];
  const out = [];
  for (const tree of list) {
    if (!tree || typeof tree !== 'object' || !tree.id) continue;
    const id = String(tree.id);
    if (!ASSIST_ID_RE.test(id)) continue;
    const moments = Array.isArray(tree.moments) ? tree.moments : [];
    const counts = new Map();
    for (const moment of moments) {
      for (const tag of Array.isArray(moment?.keywords) ? moment.keywords : []) {
        const key = typeof tag === 'string' ? tag.trim() : '';
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    const topTags = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag.slice(0, 100))
      .filter(Boolean)
      .slice(0, ASSIST_TREE_TAGS);
    out.push({
      id,
      name: cleanText(tree.title || tree.subject || '트리', 200) || '트리',
      tags: topTags,
      moment_count: Math.min(moments.length, 1_000_000)
    });
    if (out.length >= ASSIST_MAX_TREES) break;
  }
  return out;
}

function readBody(request) {
  const raw = typeof request?.body === 'string' ? request.body : '';
  try { return JSON.parse(raw || '{}'); } catch { throw new ApiError(400, 'invalid_body', '요청 형식을 확인해 주세요.'); }
}

function assistVideoUrl(value) {
  const url = typeof value === 'string' ? value.trim() : '';
  return url.length >= 1 && url.length <= 2048 && /^https?:\/\/\S+$/.test(url) ? url : '';
}

// #2380 답 언어 순서: ① 마지막 user 메시지의 글자, ② 회원 설정 나라, ③ 한국어. 브라우저 locale은 쓰지 않는다.
function assistScriptLocale(text) {
  if (typeof text !== 'string' || !text) return '';
  const counts = { ko: 0, ja: 0, th: 0, en: 0 };
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if ((cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x3130 && cp <= 0x318f)) counts.ko++;
    else if ((cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x31f0 && cp <= 0x31ff)) counts.ja++;
    else if (cp >= 0x0e00 && cp <= 0x0e7f) counts.th++;
    else if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) counts.en++;
  }
  let best = '';
  let bestCount = 0;
  for (const loc of ['ko', 'ja', 'th', 'en']) {
    if (counts[loc] > bestCount) { best = loc; bestCount = counts[loc]; }
  }
  return best;
}

// #2709: ask 답 언어는 화면 언어로 클라이언트가 보낸 값(ko|en)만 쓴다. 없거나 다른 값이면 보내지 않고
// 창구가 질문과 같은 언어로 답하게 둔다.
export function assistAskLocale(raw) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return value === 'ko' || value === 'en' ? value : '';
}

export function assistReplyLocale(messages, country) {
  const list = Array.isArray(messages) ? messages : [];
  let lastUser = '';
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i]?.role === 'user') { lastUser = typeof list[i].content === 'string' ? list[i].content : ''; break; }
  }
  const byScript = assistScriptLocale(lastUser);
  if (byScript) return byScript;
  const code = typeof country === 'string' ? country.trim().toLowerCase() : '';
  if (!code) return 'ko';
  if (code === 'kr') return 'ko';
  if (code === 'jp') return 'ja';
  if (code === 'th') return 'th';
  return 'en';
}

/** 브라우저가 보낸 부분과 서버가 본인 문서에서 만든 트리 요약을 합쳐 Chat 계약 본문을 만든다. locale은 스위치가 켜졌을 때만 맨 위에 넣고 서버가 정한다. */
export function buildAssistPayload({ subjectId, body = {}, trees = [], userHashSecret = '', localeEnabled = false, country = '', userTier = null } = {}) {
  const video = body?.video && typeof body.video === 'object' ? body.video : {};
  const draft = body?.draft && typeof body.draft === 'object' ? body.draft : {};
  const start = assistSegmentSeconds(video.startSeconds ?? video.start_seconds ?? video.start ?? draft.start) ?? 0;
  const parsedEnd = assistSegmentSeconds(video.endSeconds ?? video.end_seconds ?? video.end ?? draft.end) ?? 0;
  const end = Math.max(start, parsedEnd);
  const treeIdRaw = typeof draft.tree_id === 'string' ? draft.tree_id.trim() : (typeof draft.treeId === 'string' ? draft.treeId.trim() : '');
  const messages = assistMessages(body?.messages);
  const locale = localeEnabled ? assistReplyLocale(messages, country) : '';
  const payload = {
    mode: 'capture',
    user_hash: assistUserHash(subjectId, userHashSecret),
    messages,
    capture: {
      video: {
        url: assistVideoUrl(video.url),
        id: cleanText(video.id, 200),
        title: cleanText(video.title, 200),
        channel: cleanText(video.channel, 200),
        start_seconds: start,
        end_seconds: end
      },
      draft: {
        title: cleanText(draft.title, 80),
        tags: assistTags(draft.tags, 50),
        memo: typeof draft.memo === 'string' ? draft.memo.slice(0, 4000) : '',
        tree_id: treeIdRaw && ASSIST_ID_RE.test(treeIdRaw) ? treeIdRaw : null
      },
      trees: assistTreeSummaries(trees)
    }
  };
  if (locale) payload.locale = locale;
  // #2528: 등급은 서버가 회원 정보로 정한 값만 싣는다(브라우저가 보낸 값은 읽지 않는다).
  if (userTier) payload[B14_USER_TIER_FIELD] = userTier;
  return payload;
}

// 업스트림 본문 스트림을 그대로 감싼다. 기한이 지나면 업스트림을 끊고 우리 스트림도 조용히 닫는다.
export function assistStreamThrough(upstreamBody, { signal, timeoutMs = ASSIST_TIMEOUT_MS } = {}) {
  const reader = upstreamBody?.getReader ? upstreamBody.getReader() : null;
  let finished = false;
  const timer = setTimeout(() => {
    if (finished) return;
    finished = true;
    try { signal?.abort?.(); } catch { /* 무시 */ }
    reader?.cancel?.().catch(() => {});
  }, Math.max(1, timeoutMs));
  timer.unref?.();
  const stream = new ReadableStream({
    async pull(controller) {
      if (!reader) { controller.close(); return; }
      try {
        const { done, value } = await reader.read();
        if (done) {
          finished = true;
          clearTimeout(timer);
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch {
        finished = true;
        clearTimeout(timer);
        try { controller.close(); } catch { /* 이미 닫혔다 */ }
      }
    },
    cancel() {
      finished = true;
      clearTimeout(timer);
      try { signal?.abort?.(); } catch { /* 무시 */ }
      reader?.cancel?.().catch(() => {});
    }
  });
  return stream;
}

export function createAiAssistHandler({
  authenticate,
  productId,
  assistUrl = '',
  assistKey = '',
  enabled = false,
  // #2502: 말로 찾기 스위치(LT_ASSIST_FIND_ENABLED) — 상태 읽기에만 실린다. 기본 꺼짐.
  findEnabled = false,
  // #2521 2단계 A: 분류 점검 스위치(LT_ASSIST_REVIEW_ENABLED) — 상태 읽기에만 실린다. 기본 꺼짐.
  reviewEnabled = false,
  screenContextEnabled = false,
  toolExecutionEnabled = false,
  readPublicTree = null,
  log = record => console.warn('[lovetree-assist]', JSON.stringify(record)),
  timeoutMs = ASSIST_TIMEOUT_MS,
  askTimeoutMs = ASSIST_ASK_TIMEOUT_MS,
  fetchImpl = (...args) => fetch(...args),
  loadTrees = null,
  loadCountry = null,
  youtubeClient = null,
  userHashSecret = '',
  localeEnabled = false,
  // #2407 3단계: 호출 결과 개수만 넘긴다(대화 본문·user_hash는 넘기지 않는다). 실패해도 흐름을 막지 않는다.
  onUsage = null,
  rateLimiter = null,
  unlimited = null,
  userTierSupport = createUserTierSupport()
} = {}) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  const emitUsage = (metric) => { try { onUsage?.(metric); } catch { /* 무시 */ } };
  // #2846: 스위치와 창구 설정은 기동 때 정해진다. 상태 응답을 요청마다 다시 만들지 않고 한 벌 쓴다.
  const hasUpstream = Boolean(assistUrl) && Boolean(assistKey);
  const assistReady = enabled === true && hasUpstream;
  const isEnabled = () => assistReady;
  const statusBody = Object.freeze({
    ok: true,
    enabled: assistReady,
    findEnabled: findEnabled === true && hasUpstream,
    reviewEnabled: reviewEnabled === true && hasUpstream,
    ...(screenContextEnabled === true && assistReady ? { screenContextEnabled: true } : {}),
    ...(screenContextEnabled === true && toolExecutionEnabled === true && assistReady ? { toolExecutionEnabled: true } : {})
  });
  const statusResponse = Object.freeze({ status: 200, body: statusBody, headers });
  const assistOff = () => ({
    status: 503,
    body: { error: { code: 'assist_off', message: 'AI에게 묻기는 지금 켜져 있지 않아요.' } },
    headers
  });

  async function capturePayload(body, subjectId) {
    let trees = [];
    if (typeof loadTrees === 'function') {
      try { trees = await loadTrees({ productId, subjectId }); }
      catch (error) { logServerError(error, 'lovetree-assist'); trees = []; }
    }
    let country = '';
    if (localeEnabled && typeof loadCountry === 'function') {
      try { country = await loadCountry({ productId, subjectId }); }
      catch (error) { logServerError(error, 'lovetree-assist'); country = ''; }
    }
    // Chat 계약: 채널이 비면 공용 유튜브 클라이언트로 한 번만 채운다 — 그래도 비면 보내지 않는다.
    const videoIn = body?.video && typeof body.video === 'object' ? body.video : {};
    let channel = cleanText(videoIn.channel, 200);
    let channelReason = channel ? '' : 'no_client';
    if (!channel && youtubeClient && typeof youtubeClient.videos === 'function') {
      try {
        const metas = await youtubeClient.videos([String(videoIn.id ?? '')]);
        channel = cleanText(metas?.[0]?.channelTitle, 200);
        if (!channel) channelReason = 'empty';
      } catch (error) { channelReason = assistYoutubeReason(error); /* 채우지 못해도 아래에서 끝낸다 */ }
    }
    if (!channel) {
      const missing = new Error(`assist channel missing youtube failure ${channelReason || 'unknown'}`);
      missing.code = 'channel_missing';
      logServerError(missing, 'lovetree-assist');
      emitUsage('ai_assist_unavailable');
      throw new ApiError(503, 'assist_unavailable', '지금은 쓸 수 없어요');
    }
    const filledBody = { ...body, video: { ...videoIn, channel } };
    return buildAssistPayload({ subjectId, body: filledBody, trees, userHashSecret, localeEnabled, country });
  }

  return async function request(req) {
    try {
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      const path = String(req?.path ?? '');
      if (path === ASSIST_STATUS_PATH) {
        if ((req?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
        return statusResponse;
      }
      const ask = path === ASSIST_ASK_PATH;
      if (path !== ASSIST_PATH && !ask) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!isEnabled()) { emitUsage('ai_assist_unavailable'); return assistOff(); }
      const body = readBody(req);
      const withScreen = ask && screenContextEnabled === true;
      // 보안 점검 2026-12-18: 대화(캡처)도 질문·정리·더 보기와 같은 한 계정 분당 한도를 쓴다 — 예전에는 질문(ask)에만 걸려 있었다.
      // 질문은 본문 검사(400)를 먼저 지나간 뒤에 센다(기존 동작). 대화는 창구로 보내기 전 영상 정보 조회도 막도록 앞에서 센다.
      if (!ask) await rateLimiter?.rate(assistPanelRateKey(productId, principal.subjectId), ASSIST_PANEL_RATE_PER_MINUTE);
      const payload = ask
        ? buildAskPayload(body, principal.subjectId, userHashSecret, withScreen)
        : await capturePayload(body, principal.subjectId);
      if (ask) await rateLimiter?.rate(assistPanelRateKey(productId, principal.subjectId), ASSIST_PANEL_RATE_PER_MINUTE);
      // item이 없는 질문도 같은 인증과 요청 검증을 거쳐 전송한다.
      // #2528: 창구에 보내는 등급은 서버 판정 하나에서 온다. 읽지 못하면 free로 닫는다.
      let userTier = null;
      if (unlimited) {
        try { userTier = await unlimited.userTier(principal.subjectId); } catch { userTier = 'free'; }
      }
      const withTier = userTier && userTierSupport.shouldSend();
      if (withTier) payload[B14_USER_TIER_FIELD] = userTier;
      const addProof = withScreen
        ? await prepareScreenAsk(payload, body, principal.subjectId, readPublicTree, userHashSecret, toolExecutionEnabled === true)
        : null;
      const controller = new AbortController();
      const budget = ask ? askTimeoutMs : timeoutMs;
      const started = Date.now();
      const timer = setTimeout(() => { try { controller.abort(); } catch { /* 무시 */ } }, Math.max(1, budget));
      timer.unref?.();
      const post = (body) => fetchImpl(assistUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'text/event-stream',
          'x-padiem-app-id': 'lovetree',
          'x-padiem-app-key': String(assistKey)
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error'
      });
      let upstream, rejected;
      let outgoing = payload;
      let tierRetried = false, screenRetried = false;
      try {
        upstream = await post(outgoing);
        // 아직 모르는 필드는 400으로 거절된다 — 한 번만 고쳐 다시 보낸다(user_tier, 그리고 #2807 새 화면 이름).
        while (upstream?.status === 400) {
          rejected = await upstream.text().catch(() => '');
          let retryBody;
          if (withTier && !tierRetried && rejectsUserTier(400, rejected)) {
            tierRetried = true;
            userTierSupport.markUnsupported();
            const { [B14_USER_TIER_FIELD]: ignored, ...plain } = outgoing;
            retryBody = plain;
          } else if (withScreen && !screenRetried && outgoing.screen_context?.screen &&
              rejectsScreenName(400, rejected)) {
            screenRetried = true;
            retryBody = { ...outgoing, screen_context: { ...outgoing.screen_context, screen: ASSIST_FALLBACK_SCREEN } };
          } else break;
          outgoing = retryBody;
          rejected = undefined;
          upstream = await post(outgoing);
        }
        if (withTier && upstream?.ok && Object.hasOwn(outgoing, B14_USER_TIER_FIELD)) userTierSupport.markSupported();
        if (upstream?.status === 400) {
          rejected ??= await upstream.text().catch(() => '');
          clearTimeout(timer);
          emitUsage('ai_assist_failed');
          logBadRequest(rejected, log);
          return { status: ask ? 400 : 502, body: { error: { code: 'assist_bad_request', message: '질문을 보낼 수 없었어요. 화면을 다시 열고 물어봐 주세요.' } }, headers };
        }
      } catch {
        clearTimeout(timer);
        emitUsage('ai_assist_failed');
        if (ask && controller.signal.aborted) return { status: 504, body: { error: { code: 'assist_timeout' } }, headers };
        return { status: 502, body: { error: { code: 'assist_unreachable', message: '지금은 답할 수 없어요.' } }, headers };
      }
      if (!upstream?.ok || !upstream.body) {
        clearTimeout(timer);
        try { await upstream?.body?.cancel?.(); } catch { /* 무시 */ }
        if (ask && upstream?.status === 429) return { status: 429, body: { error: { code: 'assist_limited' } }, headers };
        emitUsage('ai_assist_failed');
        return { status: 502, body: { error: { code: 'assist_unreachable', message: '지금은 답할 수 없어요.' } }, headers };
      }
      emitUsage('ai_assist');
      const stream = assistStreamThrough(upstream.body, { signal: controller, timeoutMs: ask ? budget - (Date.now() - started) : budget });
      clearTimeout(timer);
      const streamHeaders = { ...headers, ...STREAM_HEADERS };
      if (ask && payload.tools) streamHeaders['x-lt-assist-tools'] = '1';
      return { status: 200, headers: streamHeaders, stream: addProof ? addProof(stream) : stream };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(headers, error) };
      logServerError(error, 'lovetree-assist');
      return { status: 502, body: { error: { code: 'assist_unreachable', message: '지금은 답할 수 없어요.' } }, headers };
    }
  };
}
