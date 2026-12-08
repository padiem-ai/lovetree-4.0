import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { subjectHash } from './account-service.js';

// #2380 1단계: 담을 때 상담 — 브라우저 → 러브트리 API 서버 → 공용 AI 창구(lovetree_assistant).
// 브라우저가 창구를 직접 부르지 않는다. 주소와 키는 환경값 이름으로만 읽고 값은 다루지 않는다.
// 응답은 SSE 본문 스트림을 그대로 흘려보낸다(다 모아서 넘기지 않는다). 대화 본문은 서버에 저장하지 않고 로그에도 남기지 않는다.
export const ASSIST_TIMEOUT_MS = 45_000;
export const ASSIST_MAX_MESSAGES = 8;
export const ASSIST_MESSAGE_MAX_CHARS = 2_000;
export const ASSIST_MAX_TREES = 20;
export const ASSIST_TREE_TAGS = 5;
export const ASSIST_PATH = '/api/ai-assist';
export const ASSIST_STATUS_PATH = '/api/ai-assist/status';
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

function assistMessages(raw) {
  const turns = (Array.isArray(raw) ? raw : [])
    .filter((turn) => turn && typeof turn === 'object' && (turn.role === 'user' || turn.role === 'assistant'))
    .map((turn) => ({ role: turn.role, text: String(turn.text ?? turn.content ?? '').slice(0, ASSIST_MESSAGE_MAX_CHARS) }))
    .filter((turn) => turn.text.trim());
  return turns.slice(-ASSIST_MAX_MESSAGES);
}

/** 내 트리 요약 최대 20개 — 이름·자주 쓴 태그 상위 5개·순간 수. 다른 사람 자료는 오지 않는다(서버가 본인 문서에서 만든다). */
export function assistTreeSummaries(trees) {
  const list = Array.isArray(trees) ? trees : [];
  const out = [];
  for (const tree of list) {
    if (!tree || typeof tree !== 'object' || !tree.id) continue;
    const moments = Array.isArray(tree.moments) ? tree.moments : [];
    const counts = new Map();
    for (const moment of moments) {
      for (const tag of Array.isArray(moment?.keywords) ? moment.keywords : []) {
        const key = typeof tag === 'string' ? tag.trim() : '';
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    const topTags = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, ASSIST_TREE_TAGS).map(([tag]) => tag.slice(0, 24));
    out.push({
      id: String(tree.id).slice(0, 128),
      name: cleanText(tree.title || tree.subject || '트리', 120) || '트리',
      tags: topTags,
      moment_count: moments.length
    });
    if (out.length >= ASSIST_MAX_TREES) break;
  }
  return out;
}

function readBody(request) {
  const raw = typeof request?.body === 'string' ? request.body : '';
  try { return JSON.parse(raw || '{}'); } catch { throw new ApiError(400, 'invalid_body', '요청 형식을 확인해 주세요.'); }
}

/** 브라우저가 보낸 부분과 서버가 본인 문서에서 만든 트리 요약을 합쳐 창구에 보낼 본문을 만든다. */
export function buildAssistPayload({ subjectId, body = {}, trees = [] } = {}) {
  const video = body?.video && typeof body.video === 'object' ? body.video : {};
  const draft = body?.draft && typeof body.draft === 'object' ? body.draft : {};
  const url = cleanText(video.url, 2048);
  const startSeconds = assistSegmentSeconds(video.startSeconds ?? video.start ?? draft.start);
  const endSeconds = assistSegmentSeconds(video.endSeconds ?? video.end ?? draft.end);
  return {
    mode: 'capture',
    user_id: subjectId ? subjectHash(subjectId) : '',
    messages: assistMessages(body?.messages),
    video: {
      ...(url ? { url } : {}),
      id: cleanText(video.id, 32),
      title: cleanText(video.title, 300),
      channel: cleanText(video.channel, 120),
      ...(startSeconds !== null ? { start_seconds: startSeconds } : {}),
      ...(endSeconds !== null ? { end_seconds: endSeconds } : {})
    },
    draft: {
      title: cleanText(draft.title, 300),
      tags: (Array.isArray(draft.tags) ? draft.tags : []).filter((tag) => typeof tag === 'string').map((tag) => tag.trim().slice(0, 24)).filter(Boolean).slice(0, 20),
      memo: typeof draft.memo === 'string' ? draft.memo.slice(0, 2000) : '',
      ...(draft.emotion ? { emotion: cleanText(draft.emotion, 24) } : {}),
      ...(draft.tree_id ? { tree_id: cleanText(draft.tree_id, 128) } : {})
    },
    trees: assistTreeSummaries(trees),
    locale: typeof body?.locale === 'string' && body.locale.trim() ? body.locale.trim().slice(0, 16) : 'ko'
  };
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
  timeoutMs = ASSIST_TIMEOUT_MS,
  fetchImpl = (...args) => fetch(...args),
  loadTrees = null
} = {}) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  const isEnabled = () => enabled === true && Boolean(assistUrl) && Boolean(assistKey);
  const assistOff = () => ({
    status: 503,
    body: { error: { code: 'assist_off', message: 'AI에게 묻기는 지금 켜져 있지 않아요.' } },
    headers
  });
  return async function request(req) {
    try {
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      const path = String(req?.path ?? '');
      if (path === ASSIST_STATUS_PATH) {
        if ((req?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
        return { status: 200, body: { ok: true, enabled: isEnabled() }, headers };
      }
      if (path !== ASSIST_PATH) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      if (!isEnabled()) return assistOff();
      const body = readBody(req);
      let trees = [];
      if (typeof loadTrees === 'function') {
        try { trees = await loadTrees({ productId, subjectId: principal.subjectId }); }
        catch (error) { logServerError(error, 'lovetree-assist'); trees = []; }
      }
      const payload = buildAssistPayload({ subjectId: principal.subjectId, body, trees });
      const controller = new AbortController();
      const timer = setTimeout(() => { try { controller.abort(); } catch { /* 무시 */ } }, Math.max(1, timeoutMs));
      timer.unref?.();
      let upstream;
      try {
        upstream = await fetchImpl(assistUrl, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            'x-padiem-app-id': 'lovetree',
            'x-padiem-app-key': String(assistKey)
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
          redirect: 'error'
        });
      } catch {
        clearTimeout(timer);
        return { status: 502, body: { error: { code: 'assist_unreachable', message: '지금은 답할 수 없어요.' } }, headers };
      }
      if (!upstream?.ok || !upstream.body) {
        clearTimeout(timer);
        try { await upstream?.body?.cancel?.(); } catch { /* 무시 */ }
        return { status: 502, body: { error: { code: 'assist_unreachable', message: '지금은 답할 수 없어요.' } }, headers };
      }
      const stream = assistStreamThrough(upstream.body, { signal: controller, timeoutMs });
      clearTimeout(timer);
      return { status: 200, headers: { ...headers, ...STREAM_HEADERS }, stream };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers };
      logServerError(error, 'lovetree-assist');
      return { status: 502, body: { error: { code: 'assist_unreachable', message: '지금은 답할 수 없어요.' } }, headers };
    }
  };
}
