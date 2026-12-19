// #2895: 일반 창구(AI) 다섯 기능을 짧은 입력으로 한 번씩 불러 상태만 출력하는 스모크 시험.
// 서버 환경변수가 이미 들어 있는 셸에서 실행한다(이 스크립트는 .env 파일을 열지 않는다).
// 출력은 기능별 {"feature","ok","ms"} 이고, 실패하면 "reason" 한 칸(시간 초과·HTTP 코드·검증 실패)과
// assist_json 이면 버린 이유별 개수 "dropped" 를 한 줄에 덧붙인다.
// 키·주소·요청/응답 본문·오류 원문은 출력하지 않는다.
import { pathToFileURL } from 'node:url';
import { EMOTIONS } from '../public/v41/domain.mjs';
import { assistUserHash, createAiAssistHandler, ASSIST_ASK_PATH } from '../server/ai-assist.js';
import { createAssistJsonHandler, TIDY_PATH } from '../server/ai-assist-json.js';
import { buildAiModerationPayload, createModerationJudgeWithFallback } from '../server/ai-auto-moderation.js';
import { requestScoutDraftWithFallback, SCOUT_CATALOG_VERSION } from '../server/scout-draft.js';
import { createTranslationRequester } from '../server/text-translation.js';

const PRODUCT = () => String(process.env.LOVETREE_PRODUCT_ID || 'lovetree').trim();
const SECRET = () => String(process.env.LOVETREE_PROXY_SECRET || '');
const hashFor = (subjectId) => assistUserHash(subjectId, SECRET());

const cleanReason = (value, fallback = 'failed') => {
  const text = String(value ?? '').trim().replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 80);
  return text || fallback;
};

const fail = (reason, extra = null) => {
  const error = new Error('smoke_failed');
  error.smokeReason = cleanReason(reason);
  if (extra && typeof extra === 'object') error.smokeExtra = extra;
  throw error;
};

// #2983: 버린 제안의 이유별 개수만 남긴다(태그·id·글 내용은 담지 않는다).
const droppedCounts = (record) => {
  const raw = record?.droppedByReason ?? record?.drop_reasons ?? record?.dropped;
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const name = cleanReason(key, '');
    const count = Number(value);
    if (name && Number.isFinite(count) && count > 0) out[name] = Math.round(count);
  }
  return out;
};

const normalizeReason = (value) => {
  const text = cleanReason(value, '');
  if (!text) return '';
  if (text.includes('format_failure') || text === 'shape' || text === 'invalid_response') return 'invalid_response';
  if (text.includes('invalid_request')) return 'invalid_request';
  if (text.includes('timeout')) return 'timeout';
  return text;
};

// 가짜 시험에서도 실제 호출의 마지막 HTTP 코드와 시간 초과(중단)만 골라 낸다 — 주소·키·본문은 담지 않는다.
function trackingFetch(fetchImpl = (...args) => fetch(...args)) {
  const state = { status: null, aborted: false };
  const tracked = (url, init) => {
    state.status = null;
    state.aborted = false;
    const signal = init?.signal;
    if (signal) {
      if (signal.aborted) state.aborted = true;
      else signal.addEventListener?.('abort', () => { state.aborted = true; }, { once: true });
    }
    return Promise.resolve(fetchImpl(url, init)).then((response) => {
      if (Number.isInteger(response?.status)) state.status = response.status;
      return response;
    });
  };
  return { state, fetchImpl: tracked };
}

function trackerReason(tracker) {
  if (tracker.state.aborted) return 'timeout';
  if (Number.isInteger(tracker.state.status) && tracker.state.status >= 400) return `http_${tracker.state.status}`;
  return '';
}

function errorReason(error, tracker) {
  const code = normalizeReason(error?.code);
  const reason = normalizeReason(error?.reason);
  if (tracker.state.aborted || code === 'timeout' || reason === 'timeout') return 'timeout';
  if (Number.isInteger(error?.httpStatus)) return `http_${error.httpStatus}`;
  const tracked = trackerReason(tracker);
  if (tracked) return tracked;
  if (code) return code;
  if (reason) return reason;
  return 'unreachable';
}

async function runFeature(feature, check) {
  const started = performance.now();
  let ok = false;
  let reason = '';
  let extra = null;
  try {
    const result = await check();
    ok = result === true;
    if (!ok) reason = typeof result === 'string' && result ? cleanReason(result) : 'failed';
  } catch (error) {
    ok = false;
    reason = error?.smokeReason ? cleanReason(error.smokeReason) : 'failed';
    if (error?.smokeExtra && typeof error.smokeExtra === 'object') extra = error.smokeExtra;
  }
  const row = { feature, ok, ms: Math.max(0, Math.round(performance.now() - started)) };
  if (!ok) {
    row.reason = reason || 'failed';
    if (extra) Object.assign(row, extra);
  }
  console.log(JSON.stringify(row));
  return ok;
}

async function smokeTranslate() {
  const tracker = trackingFetch();
  const requester = createTranslationRequester({
    enabled: process.env.LT_AI_TRANSLATE_ENABLED === '1',
    url: process.env.LT_AI_TRANSLATE_URL || '',
    key: process.env.LT_AI_TRANSLATE_KEY || '',
    genericEnabled: process.env.LT_TRANSLATE_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_TRANSLATE_GENERIC_URL || '',
    genericKey: process.env.LT_TRANSLATE_GENERIC_KEY || '',
    userHashSecret: SECRET(),
    fetchImpl: tracker.fetchImpl,
    genericFetchImpl: tracker.fetchImpl
  });
  try {
    const answer = await requester.request({
      userHash: hashFor('generic-smoke'),
      contentType: 'comment',
      text: '안녕하세요',
      targetLanguage: 'en'
    });
    return typeof answer?.translatedText === 'string' && answer.translatedText.trim().length > 0 ? true : fail('invalid_response');
  } catch (error) {
    if (error?.smokeReason) throw error;
    fail(errorReason(error, tracker));
  }
}

async function smokeScoutDraft() {
  const tracker = trackingFetch();
  // #2964: 화면이 부르는 서버 핸들러와 같은 모양이다. 옛 길로 넘어갈 때도 tag_catalog_version·emotion_choices 가 빠지면 안 된다.
  const answer = await requestScoutDraftWithFallback({
    genericEnabled: process.env.LT_SCOUT_DRAFT_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_SCOUT_DRAFT_GENERIC_URL || '',
    genericKey: process.env.LT_SCOUT_DRAFT_GENERIC_KEY || '',
    userHash: hashFor('generic-smoke'),
    payload: {
      video: { id: 'dQw4w9WgXcQ', title: '시험 영상', channel: '시험 채널' },
      tag_candidates: [{ key: '가수:시험', type: '가수', label: '시험' }],
      tag_catalog_version: SCOUT_CATALOG_VERSION,
      emotion_choices: [...EMOTIONS],
      locale: 'ko'
    },
    draftUrl: process.env.LT_AI_DRAFT_URL || '',
    draftKey: process.env.LT_AI_DRAFT_KEY || '',
    timeoutMs: 15_000,
    genericTimeoutMs: 15_000,
    fetchImpl: tracker.fetchImpl
  });
  if (answer?.status === 'ok' || answer?.status === 'partial') return true;
  const reason = answer?.status === 'timeout' ? 'timeout' : (trackerReason(tracker) || answer?.status || 'invalid_response');
  return fail(reason);
}

async function smokeModeration() {
  const tracker = trackingFetch();
  let lastReason = '';
  const decide = createModerationJudgeWithFallback({
    genericEnabled: process.env.LT_MODERATION_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_MODERATION_GENERIC_URL || '',
    genericKey: process.env.LT_MODERATION_GENERIC_KEY || '',
    productId: PRODUCT(),
    userHashSecret: SECRET(),
    url: process.env.LT_AI_MODERATION_URL || '',
    key: process.env.LT_AI_MODERATION_KEY || '',
    timeoutMs: 15_000,
    genericTimeoutMs: 15_000,
    fetchImpl: tracker.fetchImpl,
    onFailure: (reason) => { lastReason = reason; }
  });
  const payload = buildAiModerationPayload({
    target_id: 'smoke-check-1',
    target_type: 'comment',
    title: '시험',
    text: '오늘 공연 정말 좋았어요.',
    url: '',
    video_title: '',
    video_channel: '',
    tags: []
  });
  const answer = await decide(payload);
  if (answer?.status === 'ok' && ['hide', 'review', 'allow'].includes(answer?.decision?.verdict)) return true;
  if (answer?.status === 'limited') return fail('limited');
  return fail(trackerReason(tracker) || normalizeReason(lastReason) || answer?.status || 'invalid_response');
}

async function smokeAssistJson() {
  const productId = PRODUCT();
  // #2983: 실제 사용자 트리처럼 가수·곡 이름이 든 태그 없는 순간 6개 — 순간이 하나뿐이면 붙일 태그가 없어 늘 0개가 된다.
  const tidyMoments = [
    ['m1', 'aespa - Supernova 무대', '카리나·윈터 직캠이 인상적인 무대'],
    ['m2', 'ILLIT - Magnetic 직캠', '아이돌 직캠 표정이 귀여운 순간'],
    ['m3', 'NewJeans - Hype Boy 무대', '첫 무대에서 큰 함성이 터진 순간'],
    ['m4', 'LE SSERAFIM - EASY 안무', '칼군무 안무 연습 영상'],
    ['m5', 'IVE - HEYA 컴백', '컴백 쇼케이스 첫 무대'],
    ['m6', 'ITZY - UNTOUCHABLE 무대', '라이브 가창이 좋았던 무대']
  ].map(([id, title, note], index) => ({
    id, parentId: index ? 'm1' : null, title, note, keywords: [], date: '2026-01-0' + (index + 1),
    createdOrder: index + 1, url: 'https://www.youtube.com/watch?v=' + 'smoke' + String(index + 1).padStart(6, '0'),
    mediaMetadata: { title, channel: '시험 채널' }
  }));
  const tree = { id: 'smoke-tree-1', title: '시험 트리', subject: '시험', moments: tidyMoments };
  const tracker = trackingFetch();
  let lastReason = '';
  let lastRecord = null;
  const handler = createAssistJsonHandler({
    authenticate: async () => ({ productId, subjectId: 'smoke-check' }),
    productId,
    assistUrl: process.env.LT_AI_ASSIST_URL || '',
    assistKey: process.env.LT_AI_ASSIST_KEY || '',
    enabled: process.env.LT_AI_ASSIST_ENABLED === '1',
    genericEnabled: process.env.LT_ASSIST_JSON_GENERIC_ENABLED === '1',
    genericUrl: process.env.LT_ASSIST_JSON_GENERIC_URL || '',
    genericKey: process.env.LT_ASSIST_JSON_GENERIC_KEY || '',
    genericReasoningEffort: process.env.LT_ASSIST_JSON_GENERIC_REASONING_EFFORT || '',
    genericFirstContentMs: process.env.LT_ASSIST_JSON_GENERIC_FIRST_CONTENT_MS || '',
    userHashSecret: SECRET(),
    loadTrees: async () => [tree],
    timeoutMs: 15_000,
    genericTimeoutMs: 15_000,
    fetchImpl: tracker.fetchImpl,
    log: (record) => {
      if (record && typeof record === 'object') lastRecord = record;
      if (typeof record?.reason === 'string' && record.reason) lastReason = record.reason;
    }
  });
  // 실패 줄에는 버린 이유별 개수(dropped)를 함께 싣는다 — 한 기능이 한 줄이다.
  const failTidy = (reason) => fail(reason, { dropped: droppedCounts(lastRecord) });
  try {
    const response = await handler({ path: TIDY_PATH, method: 'POST', body: JSON.stringify({ tree_id: tree.id }) });
    if (response?.status === 200 && ['ok', 'partial'].includes(response?.body?.status)) return true;
    // #2983: 정리할 곳 없음(nothing)은 성공이 아니다 — 별도 이유로 알린다(버린 이유별 개수는 함께 출력).
    if (response?.status === 200 && response?.body?.status === 'nothing') return failTidy('nothing');
    const code = typeof response?.body?.error?.code === 'string' ? response.body.error.code : '';
    if (response?.body?.status === 'limited' || code === 'assist_limited') return failTidy('limited');
    if (normalizeReason(code) === 'timeout' || tracker.state.aborted) return failTidy('timeout');
    const reason = trackerReason(tracker) || normalizeReason(code) || normalizeReason(lastReason);
    if (reason) return failTidy(reason);
    if (Number.isInteger(response?.status) && response.status >= 400) return failTidy(`http_${response.status}`);
    if (response?.body?.status) return failTidy(`status_${cleanReason(response.body.status)}`);
    return failTidy('invalid_response');
  } catch (error) {
    if (error?.smokeReason) throw error;
    return failTidy(errorReason(error, tracker));
  }
}

function completeEvent(text) {
  for (const block of String(text || '').split(/\r?\n\r?\n/)) {
    if (!/^event: *complete\s*$/m.test(block)) continue;
    const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).replace(/^ /, '')).join('\n');
    try { return JSON.parse(data) || null; } catch { return null; }
  }
  return null;
}

async function smokeAssistAsk() {
  const productId = PRODUCT();
  const tracker = trackingFetch();
  let lastReason = '';
  const handler = createAiAssistHandler({
    authenticate: async () => ({ productId, subjectId: 'smoke-check' }),
    productId,
    assistUrl: process.env.LT_AI_ASSIST_URL || '',
    assistKey: process.env.LT_AI_ASSIST_KEY || '',
    enabled: process.env.LT_AI_ASSIST_ENABLED === '1',
    askGenericEnabled: process.env.LT_ASSIST_ASK_GENERIC_ENABLED === '1',
    askGenericUrl: process.env.LT_ASSIST_JSON_GENERIC_URL || '',
    askGenericKey: process.env.LT_ASSIST_JSON_GENERIC_KEY || '',
    askGenericReasoningEffort: process.env.LT_ASSIST_JSON_GENERIC_REASONING_EFFORT || '',
    askGenericFirstContentMs: process.env.LT_ASSIST_JSON_GENERIC_FIRST_CONTENT_MS || '',
    userHashSecret: SECRET(),
    askTimeoutMs: 20_000,
    timeoutMs: 20_000,
    fetchImpl: tracker.fetchImpl,
    log: (record) => { if (typeof record?.reason === 'string' && record.reason) lastReason = record.reason; }
  });
  try {
    const response = await handler({
      path: ASSIST_ASK_PATH, method: 'POST',
      body: JSON.stringify({ question: '안녕하세요? 짧게 한 문장으로 인사해 주세요.', locale: 'ko' })
    });
    if (response?.status !== 200 || !response.stream) {
      const code = typeof response?.body?.error?.code === 'string' ? response.body.error.code : '';
      if (normalizeReason(code) === 'timeout' || tracker.state.aborted) return fail('timeout');
      if (Number.isInteger(response?.status) && response.status >= 400) return fail(`http_${response.status}`);
      return fail(normalizeReason(code) || normalizeReason(lastReason) || 'unavailable');
    }
    const text = await new Response(response.stream).text();
    const complete = completeEvent(text);
    if (complete?.end_reason === 'timeout' || complete?.timeout_kind === 'budget') return fail('timeout');
    if (complete && ['ok', 'partial'].includes(complete.status)) return true;
    const reason = trackerReason(tracker) || normalizeReason(complete?.end_reason) || (complete?.status === 'limited' ? 'limited' : '') || normalizeReason(lastReason);
    if (reason) return fail(reason);
    if (complete?.status) return fail(`status_${cleanReason(complete.status)}`);
    return fail('invalid_response');
  } catch (error) {
    if (error?.smokeReason) throw error;
    return fail(errorReason(error, tracker));
  }
}

export async function main() {
  const results = [];
  for (const [feature, check] of [
    ['translate', smokeTranslate],
    ['scout_draft', smokeScoutDraft],
    ['moderation', smokeModeration],
    ['assist_json', smokeAssistJson],
    ['assist_ask', smokeAssistAsk]
  ]) results.push(await runFeature(feature, check));
  if (results.some((ok) => !ok)) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(() => { process.exitCode = 1; });
}
