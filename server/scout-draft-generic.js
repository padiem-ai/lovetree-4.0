import { sanitizeScoutDraft, toB14TagCandidates } from './scout-draft.js';

export const SCOUT_GENERIC_TIMEOUT_MS = 60_000;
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

export async function requestGenericScoutDraft({ url, key, userHash, timeoutMs = SCOUT_GENERIC_TIMEOUT_MS, fetchImpl = (...args) => fetch(...args), payload = {} } = {}) {
  if (!url || !key || !/^[0-9a-f]{32,128}$/.test(String(userHash ?? ''))) return empty('unavailable');
  let endpoint;
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) return empty('unavailable');
    endpoint = parsed.href.replace(/\/+$/, '');
  } catch { return empty('unavailable'); }
  const originals = Array.isArray(payload.tag_candidates) ? payload.tag_candidates : [];
  const { wire, byWireKey } = toB14TagCandidates(originals);
  const context = { video: { title: text(payload.video?.title, 200), channel: text(payload.video?.channel, 200) },
    tag_candidates: wire, emotion_choices: Array.isArray(payload.emotion_choices) ? payload.emotion_choices.slice(0, 50).map(v => text(v, 200)) : [], locale: text(payload.locale, 16) || 'ko' };
  const body = { system: SCOUT_GENERIC_SYSTEM, messages: [{ role: 'user', content: '' }], response_schema: SCOUT_GENERIC_SCHEMA, first_content_ms: 30_000, user_hash: userHash };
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
  if (Buffer.byteLength(serialized, 'utf8') > SCOUT_GENERIC_MAX_BYTES) return empty('unavailable');
  const sentKeys = new Set(context.tag_candidates.map(item => item.key));
  const controller = new AbortController();
  let timedOut = false;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => { timedOut = true; controller.abort(); reject(new Error('timeout')); }, Math.max(1, timeoutMs));
  });
  try {
    const exchange = async () => {
      const res = await fetchImpl(endpoint.endsWith('/v1/tasks/generic') ? endpoint : endpoint + '/v1/tasks/generic', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-padiem-app-id': 'lovetree', 'x-padiem-app-key': String(key) },
        body: serialized, signal: controller.signal, redirect: 'error'
      });
      if (!res?.ok) return null;
      return boundedText(res, controller.signal);
    };
    const raw = await Promise.race([exchange(), deadline]);
    if (timedOut) return empty('timeout');
    if (typeof raw !== 'string') return empty('unavailable');
    if (Buffer.byteLength(raw, 'utf8') > SCOUT_GENERIC_MAX_BYTES) return empty('unavailable');
    const envelope = JSON.parse(raw);
    if (!envelope || envelope.status !== 'ok' || typeof envelope.text !== 'string') return empty('unavailable');
    const data = JSON.parse(envelope.text);
    if (!validAnswer(data)) return empty('unavailable');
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
  } catch {
    return empty(timedOut ? 'timeout' : 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}
