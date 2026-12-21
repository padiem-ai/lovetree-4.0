import { sanitizeScoutDraft, toB14TagCandidates } from './scout-draft.js';
import { genericTaskEndpoint } from './generic-endpoint.js';

export const SCOUT_GENERIC_TIMEOUT_MS = 60_000;
// #3057: 첫 글자 대기 30초 → 12초(전체 제한 60초). 숫자를 본문에 박지 않고 이 상수 하나를 쓴다.
export const SCOUT_GENERIC_FIRST_CONTENT_MS = 12_000;
export const SCOUT_GENERIC_MAX_BYTES = 64 * 1024;
export const SCOUT_GENERIC_SYSTEM = 'Return only a JSON object with title, tags, new_tag_suggestions and emotions. No explanation before or after the JSON. Example: {"title":"...","tags":[{"key":"...","confidence":"high"}],"new_tag_suggestions":["..."],"emotions":["..."]}. Each tag has key and confidence (high, medium or low). Use only supplied tag keys. Suggest at most three new tags and at most two supplied emotions. Draft only.';
export const SCOUT_GENERIC_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    title: { type: 'string' },
    tags: { type: 'array', items: { type: 'object', additionalProperties: false,
      properties: { key: { type: 'string' }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] } }, required: ['key', 'confidence'] } },
    new_tag_suggestions: { type: 'array', items: { type: 'string' } },
    emotions: { type: 'array', items: { type: 'string' } }
  }, required: ['title', 'tags', 'new_tag_suggestions', 'emotions']
};
const empty = (status) => ({ title: '', tags: [], new_tag_suggestions: [], emotions: [], status });
const text = (value, max) => typeof value === 'string' ? Array.from(value.trim()).slice(0, max).join('') : '';

async function boundedText(response, signal) {
  const length = Number(response.headers?.get?.('content-length'));
  if (length > SCOUT_GENERIC_MAX_BYTES) throw new Error('response_too_large');
  if (!response.body?.getReader) {
    const raw = await response.text();
    if (Buffer.byteLength(raw, 'utf8') > SCOUT_GENERIC_MAX_BYTES) throw new Error('response_too_large');
    return raw;
  }
  const reader = response.body.getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > SCOUT_GENERIC_MAX_BYTES) {
        void reader.cancel().catch(() => {});
        throw new Error('response_too_large');
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8');
}

function validAnswer(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (Object.keys(data).sort().join(',') !== ['emotions', 'new_tag_suggestions', 'tags', 'title'].join(',')) return false;
  return typeof data.title === 'string' && Array.isArray(data.tags) && data.tags.every((tag) => tag && typeof tag === 'object' && !Array.isArray(tag)
    && Object.keys(tag).sort().join(',') === 'confidence,key' && typeof tag.key === 'string' && ['high', 'medium', 'low'].includes(tag.confidence))
    && Array.isArray(data.new_tag_suggestions) && data.new_tag_suggestions.every((v) => typeof v === 'string')
    && Array.isArray(data.emotions) && data.emotions.every((v) => typeof v === 'string');
}

export async function requestGenericScoutDraft({ url, key, userHash, timeoutMs = SCOUT_GENERIC_TIMEOUT_MS, fetchImpl = (...args) => fetch(...args), payload = {}, onFailure = null } = {}) {
  const reportFailure = (reason) => { try { onFailure?.(reason); } catch { /* 무시 */ } };
  if (!url || !key || !/^[0-9a-f]{32,128}$/.test(String(userHash ?? ''))) { reportFailure('config'); return empty('unavailable'); }
  // 주소 규칙은 일반 창구 넷이 같이 쓴다(https 또는 루프백 http).
  const endpoint = genericTaskEndpoint(url, '/v1/tasks/generic');
  if (!endpoint) { reportFailure('config'); return empty('unavailable'); }
  const originals = Array.isArray(payload.tag_candidates) ? payload.tag_candidates : [];
  const { wire, byWireKey } = toB14TagCandidates(originals);
  const context = { video: { title: text(payload.video?.title, 200), channel: text(payload.video?.channel, 200) },
    tag_candidates: wire, emotion_choices: Array.isArray(payload.emotion_choices) ? payload.emotion_choices.slice(0, 50).map(v => text(v, 200)) : [], locale: text(payload.locale, 16) || 'ko' };
  const body = { system: SCOUT_GENERIC_SYSTEM, messages: [{ role: 'user', content: '' }], response_schema: SCOUT_GENERIC_SCHEMA, first_content_ms: SCOUT_GENERIC_FIRST_CONTENT_MS, user_hash: userHash };
  const encoded = () => { body.messages[0].content = JSON.stringify(context); return JSON.stringify(body); };
  let serialized = encoded();
  while (Buffer.byteLength(serialized, 'utf8') > SCOUT_GENERIC_MAX_BYTES && context.tag_candidates.length) {
    context.tag_candidates.pop();
    serialized = encoded();
  }
  while (Buffer.byteLength(serialized, 'utf8') > SCOUT_GENERIC_MAX_BYTES && context.emotion_choices.length) {
    context.emotion_choices.pop();
    serialized = encoded();
  }
  if (Buffer.byteLength(serialized, 'utf8') > SCOUT_GENERIC_MAX_BYTES) { reportFailure('invalid_request'); return empty('unavailable'); }
  const sentKeys = new Set(context.tag_candidates.map(item => item.key));
  const controller = new AbortController();
  let timedOut = false;
  let failureReason = '';
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => { timedOut = true; controller.abort(); reject(new Error('timeout')); }, Math.max(1, timeoutMs));
  });
  try {
    const exchange = async () => {
      const res = await fetchImpl(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-padiem-app-id': 'lovetree', 'x-padiem-app-key': String(key) },
        body: serialized, signal: controller.signal, redirect: 'error'
      });
      if (!res?.ok) {
        const status = Number(res?.status);
        failureReason = Number.isInteger(status) && status >= 400 ? `http_${status}` : 'unavailable';
        return null;
      }
      return boundedText(res, controller.signal);
    };
    const raw = await Promise.race([exchange(), deadline]);
    if (timedOut) { reportFailure('timeout'); return empty('timeout'); }
    if (typeof raw !== 'string') { reportFailure(failureReason || 'unavailable'); return empty('unavailable'); }
    if (Buffer.byteLength(raw, 'utf8') > SCOUT_GENERIC_MAX_BYTES) { reportFailure('invalid_response'); return empty('unavailable'); }
    let envelope;
    try { envelope = JSON.parse(raw); } catch { reportFailure('invalid_response'); return empty('unavailable'); }
    if (!envelope || envelope.status !== 'ok' || typeof envelope.text !== 'string') {
      reportFailure(envelope?.status === 'limited' ? 'limited' : 'upstream_unavailable');
      return empty('unavailable');
    }
    let data;
    try { data = JSON.parse(envelope.text); } catch { reportFailure('invalid_response'); return empty('unavailable'); }
    if (!validAnswer(data)) { reportFailure('invalid_response'); return empty('unavailable'); }
    let partial = false;
    const seen = new Set();
    const tags = [];
    for (const tag of data.tags) {
      if (!sentKeys.has(tag.key) || seen.has(tag.key)) { partial = true; continue; }
      seen.add(tag.key);
      tags.push(byWireKey.get(tag.key));
    }
    if (!data.title.trim()) { data.title = context.video.title.slice(0, 80); partial = true; }
    const output = sanitizeScoutDraft({ ...data, tags, status: partial ? 'partial' : 'ok' }, originals);
    return output;
  } catch (error) {
    const reason = timedOut ? 'timeout' : String(error?.message) === 'response_too_large' ? 'invalid_response' : (failureReason || 'unreachable');
    reportFailure(reason);
    return empty(timedOut ? 'timeout' : 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}
